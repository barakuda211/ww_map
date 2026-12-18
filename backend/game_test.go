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

func quietWorld() *world {
	w := newWorld()
	for i := range botTeams {
		delete(w.Units, 1000+i)
	}
	return w
}
func TestCombat(t *testing.T) {
	w := quietWorld()
	a, b := w.join("a"), w.join("b")
	a.Online = true
	b.Online = true
	if a.Team == b.Team || w.apply(a, command{"attack", a.ID}) || w.apply(a, command{"attack", w.cores[a.Team].ID}) || w.apply(a, command{"attack", 1234567}) {
		t.Fatal("target validation")
	}
	if w.apply(a, command{"attack", b.ID}) || !w.apply(b, command{"attack", w.cores[a.Team].ID}) {
		t.Fatal("idle protection")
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
	w.apply(b, command{"respawn", 0})
	w.apply(b, command{"attack", w.cores["DE"].ID})
	if w.apply(a, command{"attack", w.cores[b.Team].ID}) || w.apply(a, command{"defend", 0}) || !w.apply(a, command{"attack", b.ID}) {
		t.Fatal("independent rules")
	}
}

func TestExpiryAndReset(t *testing.T) {
	w := quietWorld()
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
	for i := range botTeams {
		p := h.game.Units[1000+i]
		p.HP = 0
		p.Revive = 500
		p.Target = 0
	}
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
			if len(f.Leaders) != 2 || f.Leaders[0].ID != f.You || f.Leaders[0].Damage < 5 || f.Leaders[0].Team != "US" {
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
	if err := wsjson.Write(ctx, b, command{"attack", h.game.cores["DE"].ID}); err != nil {
		t.Fatal(err)
	}
	for {
		var f frame
		if err := wsjson.Read(ctx, a, &f); err != nil {
			t.Fatal(err)
		}
		ready := false
		for _, u := range f.Units {
			if u.ID == opponent && u.Target != 0 {
				ready = true
			}
		}
		if ready {
			break
		}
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

func TestStopAndRegen(t *testing.T) {
	w := quietWorld()
	a, b, c := w.join("a"), w.join("b"), w.join("c")
	a.HP = 98
	b.HP = 70
	w.apply(a, command{"attack", w.cores[b.Team].ID})
	w.apply(b, command{"attack", a.ID})
	w.apply(c, command{"attack", b.ID})
	w.step()
	if a.HP != 93 || b.HP != 65 || c.Damage != 5 {
		t.Fatal("active")
	}
	a.Defend = true
	if !w.apply(a, command{"stop", 0}) || a.Defend || b.Target != 0 || c.Target != 0 || w.apply(c, command{"attack", a.ID}) {
		t.Fatal("stop cascade")
	}
	w.step()
	if a.HP != 94 || b.HP != 66 || c.HP != 100 {
		t.Fatal("repair")
	}
	a.HP = 0
	a.Revive = 100
	w.step()
	if a.HP != 0 {
		t.Fatal("regenerated dead node")
	}
}
func TestBotResponse(t *testing.T) {
	w := newWorld()
	bot := w.Units[1000]
	// Keep unrelated bots from making their own counterattacks during the delay.
	for i := 1; i < len(botTeams); i++ {
		delete(w.Units, 1000+i)
	}
	team := "US"
	if team == bot.Team {
		team = "DE"
	}
	a := w.joinCountry("attacker", team)
	friend := w.joinCountry("ally", bot.Team)
	friend.Target = w.cores[team].ID
	for _, id := range []int{w.cores[bot.Team].ID, friend.ID} {
		a.Target = id
		bot.Target = w.cores[team].ID
		w.bots()
		plan := w.plans[bot.ID]
		if bot.Target == a.ID || plan.ReactAt <= w.Tick || plan.ReactAt > w.Tick+4 {
			t.Fatal("missing delay", plan)
		}
		w.Tick = plan.ReactAt
		w.bots()
		if bot.Target != a.ID {
			t.Fatal("no retaliation", id)
		}
	}
}

func TestBoostWindow(t *testing.T) {
	w := quietWorld()
	a, b := w.join("a"), w.join("b")
	a.Online = true
	b.Online = true
	boost := command{Action: "boost"}
	if w.apply(a, boost) {
		t.Fatal("idle boost")
	}
	b.Target = w.cores[a.Team].ID
	a.Target = b.ID
	if !w.apply(a, boost) || !w.apply(b, boost) || w.apply(a, boost) {
		t.Fatal("activation")
	}
	for range 2 {
		w.step()
	}
	data, err := w.snapshot()
	if err != nil {
		t.Fatal(err)
	}
	w, err = restore(data)
	if err != nil {
		t.Fatal(err)
	}
	a, b = w.join("a"), w.join("b")
	for range 3 {
		w.step()
	}
	if a.Damage != 50 || b.HP != 50 || b.Damage != 10 {
		t.Fatal("five boosted hits", a, b)
	}
	w.step()
	if a.Damage != 55 || b.Damage != 11 {
		t.Fatal("boost overrun")
	}
	w.apply(a, command{Action: "stop"})
	a.Target = w.cores[b.Team].ID
	for w.Tick < 35 {
		if w.apply(a, boost) {
			t.Fatal("early reuse", w.Tick)
		}
		w.step()
	}
	if !w.apply(a, boost) {
		t.Fatal("cooldown")
	}
}
func TestDirectBotChoice(t *testing.T) {
	for _, retreat := range []bool{false, true} {
		w := newWorld()
		bot := w.Units[1000]
		team := "US"
		if bot.Team == team {
			team = "DE"
		}
		a := w.joinCountry("attacker", team)
		a.Target = bot.ID
		w.bots()
		plan := w.plans[bot.ID]
		if plan.Attacker != a.ID || plan.Victim != bot.ID || plan.ReactAt < 1 || plan.ReactAt > 4 {
			t.Fatal(plan)
		}
		plan.Retreat = retreat
		w.plans[bot.ID] = plan
		data, err := w.snapshot()
		if err != nil {
			t.Fatal(err)
		}
		w, err = restore(data)
		if err != nil {
			t.Fatal(err)
		}
		bot = w.Units[1000]
		a = w.join("attacker")
		if w.plans[bot.ID] != plan {
			t.Fatal("lost decision")
		}
		w.Tick = plan.ReactAt
		w.bots()
		w.pruneTargets()
		if retreat {
			if bot.Target != 0 || a.Target != 0 || w.plans[bot.ID].RestUntil <= w.Tick {
				t.Fatal("retreat")
			}
		} else if bot.Target != a.ID {
			t.Fatal("counterattack")
		}
	}
}

func TestBoostedLastHit(t *testing.T) {
	w := quietWorld()
	p, q := w.join("one"), w.join("two")
	q.Target = w.cores[p.Team].ID
	q.HP = 7
	p.Target = q.ID
	w.apply(p, command{Action: "boost"})
	w.step()
	if q.HP != 0 || p.Damage != 7 || p.Kills != 1 || w.cores[p.Team].Damage != 7 {
		t.Fatal("boost overkill")
	}
}

func TestBotCancelsPendingResponse(t *testing.T) {
	w := newWorld()
	bot := w.Units[1000]
	team := "US"
	if team == bot.Team {
		team = "DE"
	}
	a := w.joinCountry("attacker", team)
	a.Target = bot.ID
	w.bots()
	plan := w.plans[bot.ID]
	if plan.Attacker != a.ID {
		t.Fatal("no pending response")
	}
	w.apply(a, command{Action: "stop"})
	w.Tick = plan.ReactAt
	w.bots()
	if w.plans[bot.ID].Attacker == a.ID || w.plans[bot.ID].RestUntil > w.Tick || bot.Target == a.ID {
		t.Fatal("stale response")
	}
}

func TestRaidAndFinish(t *testing.T) {
	w := quietWorld()
	p := &unit{ID: 1000, Team: "RU", HP: 100}
	q := &unit{ID: 1001, Team: "DE", HP: 100, Target: w.cores["BR"].ID}
	w.Units[p.ID] = p
	w.Units[q.ID] = q
	weak := w.cores["JP"]
	weak.HP = 1
	load := map[int]int{}
	if w.raid(p, load, 50) != q.ID {
		t.Fatal("bot duel")
	}
	q.Target = 0
	if w.raid(p, load, 50) == q.ID {
		t.Fatal("protected bot")
	}
	p.Target = w.raid(p, load, 29)
	if p.Target != weak.ID {
		t.Fatal("did not target weak server")
	}
	w.step()
	if weak.HP != 0 || p.Kills != 1 || weak.Killer != p.ID || p.Damage != 1 {
		t.Fatal("server last hit", p, weak)
	}
}

func TestClientInfo(t *testing.T) {
	r := httptest.NewRequest("GET", "http://game/ws", nil)
	r.RemoteAddr = "172.18.0.1:1234"
	r.Header.Set("X-Real-IP", "8.8.8.8")
	r.Header.Set("X-Forwarded-Proto", "https")
	for _, peer := range []string{"", "172.18.0.2"} {
		t.Setenv("TRUSTED_PROXY", peer)
		if remote, secure := clientInfo(r); remote != r.RemoteAddr || secure {
			t.Fatal("untrusted proxy")
		}
	}
	t.Setenv("TRUSTED_PROXY", "172.18.0.1")
	if remote, secure := clientInfo(r); countryFor(remote) != "US" || !secure {
		t.Fatal("proxy forwarding")
	}
	r.Header.Set("X-Real-IP", "2001:4860:4860::8888")
	if remote, _ := clientInfo(r); remote != "[2001:4860:4860::8888]:0" {
		t.Fatal("IPv6")
	}
}
