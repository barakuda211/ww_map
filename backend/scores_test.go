package main

import (
	"encoding/json"
	"fmt"
	"testing"
)

func TestMoveAndScores(t *testing.T) {
	w := quietWorld()
	a, b := w.joinCountry("one", "DE"), w.joinCountry("two", "FR")
	a.Target = b.ID
	b.Target = a.ID
	b.HP = 3
	w.step()
	if a.Damage != 3 || w.cores["DE"].Damage-w.cores["DE"].BotDamage != 3 {
		t.Fatal("overkill")
	}
	b.HP = 50
	b.Revive = 0
	a.Target = b.ID
	b.Target = a.ID
	pos := *a.Coords
	if w.joinCountry("one", "") != a || *a.Coords != pos {
		t.Fatal("unknown country")
	}
	if w.joinCountry("one", "FR") != a || a.Team != "FR" || *a.Coords == pos || a.HP != 95 || a.Damage != 3 || a.Target != 0 || b.Target != 0 {
		t.Fatal("move", a, b)
	}
	a.Target = w.cores["DE"].ID
	w.step()
	if a.Damage != 4 || w.cores["FR"].Damage-w.cores["FR"].BotDamage != 6 {
		t.Fatal("country credit")
	}
	a.expires = w.Tick + 1
	w.step()
	data, err := w.snapshot()
	if err != nil {
		t.Fatal(err)
	}
	w, err = restore(data)
	if err != nil {
		t.Fatal(err)
	}
	if len(w.leaders()) != 2 || w.leaders()[1].Damage != 4 || w.cores["DE"].Damage-w.cores["DE"].BotDamage != 3 {
		t.Fatal("lost history")
	}
	c := w.joinCountry("one", "IT")
	if c.ID != a.ID || c.Team != "IT" || c.Damage != 4 || len(w.leaders()) != 2 {
		t.Fatal("dormant move")
	}
	c.expires = w.Tick + 1
	w.Tick = 86399
	w.step()
	if len(w.leaders()) != 0 || w.cores["FR"].Damage != 0 || w.join("one").Damage != 0 {
		t.Fatal("round reset")
	}
}
func TestTopTen(t *testing.T) {
	w := quietWorld()
	for i := range 15 {
		p := w.join(fmt.Sprint(i))
		p.Damage = i / 2
	}
	top := w.leaders()
	if len(top) != 10 || top[0].Damage != 7 || top[1].ID != humanStart+12 || top[9].Damage != 2 {
		t.Fatal(top)
	}
}
func TestOldScores(t *testing.T) {
	w := quietWorld()
	w.joinCountry("one", "US").Damage = 17
	data, _ := w.snapshot()
	var s snapshot
	if err := json.Unmarshal(data, &s); err != nil {
		t.Fatal(err)
	}
	s.Version = 1
	data, _ = json.Marshal(s)
	r, err := restore(data)
	if err != nil || r.cores["US"].Damage != 17 {
		t.Fatal("migration", err)
	}
}

func TestLegacyBoostMigration(t *testing.T) {
	w := quietWorld()
	w.Tick = 200
	a, b := w.join("a"), w.join("b")
	a.BoostReady = 323 // three active seconds and 120 seconds of cooldown
	b.BoostReady = 290 // 30 seconds of cooldown already elapsed
	data, err := w.snapshot()
	if err != nil {
		t.Fatal(err)
	}
	var s snapshot
	if err = json.Unmarshal(data, &s); err != nil {
		t.Fatal(err)
	}
	s.BoostCooldown = 0
	data, err = json.Marshal(s)
	if err != nil {
		t.Fatal(err)
	}
	r, err := restore(data)
	if err != nil {
		t.Fatal(err)
	}
	if r.join("a").BoostReady != 233 || r.join("b").BoostReady != 200 {
		t.Fatal("wrong legacy boost conversion")
	}
}
