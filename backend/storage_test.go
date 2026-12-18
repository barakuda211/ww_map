package main

import (
	"database/sql"
	"os"
	"testing"
)

func TestSnapshot(t *testing.T) {
	w := quietWorld()
	a, b := w.join("A"), w.join("B")
	a.Online = true
	b.Online = true
	w.apply(b, command{"attack", w.cores["DE"].ID})
	w.apply(a, command{"attack", b.ID})
	for range 20 {
		w.step()
	}
	if b.Killer != a.ID || b.KillerTeam != a.Team {
		t.Fatal("missing kill attribution")
	}
	w.apply(a, command{"attack", w.cores[b.Team].ID})
	w.step()
	data, err := w.snapshot()
	if err != nil {
		t.Fatal(err)
	}
	restored, err := restore(data)
	if err != nil {
		t.Fatal(err)
	}
	x, y := restored.join("A"), restored.join("B")
	if x.Online || x.ID != a.ID || x.Target != a.Target || x.Kills != 1 || y.HP != 0 || y.Killer != x.ID || y.Revive != b.Revive || restored.Tick != w.Tick || restored.cores[b.Team].HP != w.cores[b.Team].HP {
		t.Fatal("changed state")
	}
	if restored.apply(y, command{"respawn", x.ID}) {
		t.Fatal("respawn too soon")
	}
	for range cooldown {
		restored.step()
	}
	if !restored.apply(y, command{"respawn", x.ID}) || y.Target != x.ID {
		t.Fatal("revenge")
	}
	if _, err := restore([]byte("{}")); err == nil {
		t.Fatal("bad snapshot accepted")
	}
}
func TestPostgres(t *testing.T) {
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("requires PostgreSQL")
	}
	db, err := sql.Open("pgx", url)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	db.SetMaxOpenConns(1)
	if _, err = db.Exec("CREATE TEMP TABLE world_state(id smallint PRIMARY KEY,payload bytea NOT NULL,saved_at timestamptz DEFAULT now())"); err != nil {
		t.Fatal(err)
	}
	h := newHub()
	if err = h.load(db); err != nil {
		t.Fatal(err)
	}
	p := h.game.join("test")
	p.HP = 65
	h.game.step()
	if err = h.save(db); err != nil {
		t.Fatal(err)
	}
	other := newHub()
	if err = other.load(db); err != nil {
		t.Fatal(err)
	}
	if other.game.Tick != 1 || other.game.join("test").HP != 66 {
		t.Fatal("lost world")
	}
}
