package main

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"flag"
	"log"
	"net/http"
	"net/netip"
	"os"
	"os/signal"
	"sync"
	"syscall"
	"time"

	"github.com/coder/websocket"
)

type hub struct {
	sync.Mutex
	game     *world
	clients  map[chan []byte]context.CancelFunc
	previous map[int]unit
	dirty    bool
}

func newHub() *hub {
	return &hub{game: newWorld(), clients: make(map[chan []byte]context.CancelFunc), previous: map[int]unit{}}
}

type frame struct {
	Leaders []score `json:"leaders"`
	Tick    int     `json:"tick"`
	You     int     `json:"you,omitempty"`
	Units   []unit  `json:"units"`
	Removed []int   `json:"removed,omitempty"`
}

func encode(f frame) []byte { b, _ := json.Marshal(f); return b }

func (h *hub) publish() {
	f := frame{Tick: h.game.Tick, Units: []unit{}, Leaders: h.game.leaders()}
	for id, p := range h.game.Units {
		if h.previous[id] != *p {
			f.Units = append(f.Units, *p)
			h.previous[id] = *p
		}
	}
	for id := range h.previous {
		if h.game.Units[id] == nil {
			f.Removed = append(f.Removed, id)
			delete(h.previous, id)
		}
	}
	data := encode(f)
	for out, cancel := range h.clients {
		select {
		case out <- data:
		default:
			cancel()
		}
	}
	h.dirty = false
}
func (h *hub) run(ctx context.Context) {
	tick := time.NewTicker(time.Second)
	defer tick.Stop()
	flush := time.NewTicker(100 * time.Millisecond)
	defer flush.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
			h.Lock()
			if len(h.game.sessions) > 0 {
				h.game.step()
				h.publish()
			}
			h.Unlock()
		case <-flush.C:
			h.Lock()
			if h.dirty {
				h.publish()
			}
			h.Unlock()
		}
	}
}

func sessionKey(token string) string {
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}

// Only the explicitly configured proxy may supply the client IP and TLS status.
func clientInfo(r *http.Request) (string, bool) {
	peer, err := netip.ParseAddrPort(r.RemoteAddr)
	proxy, proxyErr := netip.ParseAddr(os.Getenv("TRUSTED_PROXY"))
	if err != nil || proxyErr != nil || peer.Addr().Unmap() != proxy.Unmap() {
		return r.RemoteAddr, r.TLS != nil
	}
	remote := r.RemoteAddr
	if ip, err := netip.ParseAddr(r.Header.Get("X-Real-IP")); err == nil && ip.Zone() == "" {
		remote = netip.AddrPortFrom(ip.Unmap(), 0).String()
	}
	return remote, r.TLS != nil || r.Header.Get("X-Forwarded-Proto") == "https"
}

func (h *hub) socket(w http.ResponseWriter, r *http.Request) {
	remote, secure := clientInfo(r)
	cookie, _ := r.Cookie("nodewar_session")
	var key string
	if cookie != nil {
		key = cookie.Value
	}
	h.Lock()
	hash := sessionKey(key)
	if h.game.sessions[hash] == nil && h.game.dormant[hash].Until <= time.Now().Unix() {
		key = rand.Text()
		hash = sessionKey(key)
	}
	h.Unlock()
	http.SetCookie(w, &http.Cookie{Name: "nodewar_session", Value: key, Path: "/ws", MaxAge: int(profileTTL.Seconds()), HttpOnly: true, SameSite: http.SameSiteStrictMode, Secure: secure})
	c, err := websocket.Accept(w, r, nil)
	if err != nil {
		return
	}
	defer c.CloseNow()
	c.SetReadLimit(512)
	ctx, cancel := context.WithCancel(r.Context())
	defer cancel()
	out := make(chan []byte, 8)
	h.Lock()
	p := h.game.joinCountry(hash, countryFor(remote))
	if p == nil || p.sockets >= 8 {
		h.Unlock()
		return
	}
	p.sockets++
	p.Online = true
	h.publish()
	f := frame{You: p.ID, Tick: h.game.Tick, Leaders: h.game.leaders()}
	for _, u := range h.game.Units {
		f.Units = append(f.Units, *u)
	}
	out <- encode(f)
	h.clients[out] = cancel
	h.Unlock()
	defer func() {
		h.Lock()
		defer h.Unlock()
		delete(h.clients, out)
		p.sockets--
		if p.sockets == 0 {
			p.Online = false
			p.expires = h.game.Tick + offlineLifetime
		}
		h.dirty = true
	}()
	go func() {
		defer cancel()
		ping := time.NewTicker(20 * time.Second)
		defer ping.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case data := <-out:
				timeout, stop := context.WithTimeout(ctx, 5*time.Second)
				err := c.Write(timeout, websocket.MessageText, data)
				stop()
				if err != nil {
					return
				}
			case <-ping.C:
				timeout, stop := context.WithTimeout(ctx, 5*time.Second)
				err := c.Ping(timeout)
				stop()
				if err != nil {
					return
				}
			}
		}
	}()
	var start time.Time
	var count int
	for {
		kind, b, err := c.Read(ctx)
		if err != nil {
			return
		}
		if time.Since(start) >= time.Second {
			start = time.Now()
			count = 0
		}
		count++
		var cmd command
		if count > 12 || kind != websocket.MessageText || json.Unmarshal(b, &cmd) != nil {
			return
		}
		h.Lock()
		if h.game.apply(p, cmd) {
			h.dirty = true
		}
		h.Unlock()
	}
}

var clientFiles = func(dir string) http.FileSystem { return http.Dir(dir) }

func main() {
	port := os.Getenv("PORT")
	addr := "127.0.0.1:8080"
	if port != "" {
		addr = ":" + port
	}
	flag.StringVar(&addr, "addr", addr, "HTTP listen address")
	dir := flag.String("static", "dist", "built client directory")
	flag.Parse()
	h := newHub()
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	var db *sql.DB
	saved := make(chan struct{})
	if url := os.Getenv("DATABASE_URL"); url != "" {
		var err error
		db, err = sql.Open("pgx", url)
		if err != nil {
			log.Fatal("invalid PostgreSQL configuration")
		}
		defer db.Close()
		db.SetMaxOpenConns(2)
		if err = h.load(db); err != nil {
			log.Fatal("cannot restore world from PostgreSQL; refusing to overwrite it")
		}
		go h.checkpoints(ctx, db, saved)
	}
	stopped := make(chan struct{})
	go func() { defer close(stopped); h.run(ctx) }()
	mux := http.NewServeMux()
	mux.HandleFunc("GET /ws", h.socket)
	mux.Handle("/", http.FileServer(clientFiles(*dir)))
	log.Printf("NODEWAR listening on %s", addr)
	srv := &http.Server{Addr: addr, Handler: mux, ReadHeaderTimeout: 5 * time.Second, IdleTimeout: 60 * time.Second}
	go func() {
		if err := srv.ListenAndServe(); err != http.ErrServerClosed {
			log.Fatal(err)
		}
	}()
	<-ctx.Done()
	srv.Close()
	<-stopped
	h.Lock()
	for _, cancel := range h.clients {
		cancel()
	}
	h.Unlock()
	if db != nil {
		<-saved
		if err := h.save(db); err != nil {
			log.Fatal("final PostgreSQL save failed")
		}
		log.Print("final checkpoint saved")
	}
}
