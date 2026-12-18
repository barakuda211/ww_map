package main

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"
	"github.com/coder/websocket/wsjson"
)

func TestCombat(t *testing.T) {
	w := newWorld()
	a, b := w.join("a"), w.join("b")
	a.Online = true
	b.Online = true
	if a.Team == b.Team || w.apply(a, command{"attack", a.ID}) || w.apply(a, command{"attack", w.cores[a.Team].ID}) || w.apply(a, command{"attack", 1234567}) {
		t.Fatal("target validation")
	}
	if !w.apply(a, command{"attack", b.ID}) || !w.apply(b, command{"defend", 0}) || b.Target != a.ID {
		t.Fatal("defender missed incoming attacker")
	}
	for range 20 {
		w.step()
	}
	if a.HP != 0 || b.HP != 0 || a.Kills != 1 || b.Kills != 1 || a.Damage != 100 || a.Target != 0 || w.apply(a, command{"respawn", 0}) {
		t.Fatal("mutual kill or cooldown")
	}
	for range cooldown {
		w.step()
	}
	if !w.apply(a, command{"respawn", 0}) || a.HP != 100 {
		t.Fatal("respawn")
	}
	w.cores[a.Team].HP = 0
	if w.apply(a, command{"attack", w.cores[b.Team].ID}) || w.apply(a, command{"defend", 0}) || !w.apply(a, command{"attack", 1001}) {
		t.Fatal("independent rules")
	}
}

func TestExpiryAndReset(t *testing.T) {
	w := newWorld()
	p := w.join("a")
	p.expires = 2
	w.apply(p, command{"attack", w.cores["US"].ID})
	w.step()
	if p.Damage != 1 {
		t.Fatal("offline attack")
	}
	w.step()
	if w.sessions["a"] != nil || w.Units[p.ID] != nil {
		t.Fatal("expired session")
	}
	q := w.join("b")
	q.Online = true
	q.HP = 10
	w.Tick = 86399
	w.step()
	if w.Tick != 0 || w.join("b") != q || q.HP != 100 || !q.Online {
		t.Fatal("season reset")
	}
}

func TestWebSocket(t *testing.T) {
	h := newHub()
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// Simulate a connection from another country on the return visit.
		if _, err := r.Cookie("nodewar_session"); err == nil {
			r.RemoteAddr = "8.8.8.8:443"
		}
		h.socket(w, r)
	}))
	defer s.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 8*time.Second)
	defer cancel()
	go h.run(ctx)
	dial := func(cookie string) (*websocket.Conn, *http.Cookie, int) {
		hdr := http.Header{}
		if cookie != "" {
			hdr.Set("Cookie", cookie)
		}
		c, res, err := websocket.Dial(ctx, "ws"+strings.TrimPrefix(s.URL, "http")+"/ws", &websocket.DialOptions{HTTPHeader: hdr})
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { c.CloseNow() })
		var f frame
		if err := wsjson.Read(ctx, c, &f); err != nil || len(f.Units) < len(teams)+len(botTeams)+1 || f.You < humanStart {
			t.Fatal("bad welcome", err)
		}
		if cookie != "" {
			if len(f.Leaders) != 1 || f.Leaders[0].ID != f.You || f.Leaders[0].Damage < 5 || f.Leaders[0].Team != "US" {
				t.Fatal("missing score after move", f.Leaders)
			}
			for _, p := range f.Units {
				if p.ID == f.You && (p.Team != "US" || p.Target != 0) {
					t.Fatal("invalid target after move")
				}
			}
		}
		return c, res.Cookies()[0], f.You
	}
	a, cookie, id := dial("")
	b, _, opponent := dial("")
	if id == opponent {
		t.Fatal("identity collision")
	}
	if err := wsjson.Write(ctx, a, map[string]any{"action": "attack", "target": opponent, "hp": 999, "damage": 500}); err != nil {
		t.Fatal(err)
	}
	for _, client := range []*websocket.Conn{a, b} {
		seen := false
		for !seen {
			var f frame
			if err := wsjson.Read(ctx, client, &f); err != nil {
				t.Fatal(err)
			}
			for _, u := range f.Units {
				if u.ID == opponent && u.HP == 95 {
					seen = true
				}
			}
		}
	}
	a.CloseNow()
	_, _, again := dial(cookie.Name + "=" + cookie.Value)
	if again != id {
		t.Fatal("session lost")
	}
}
