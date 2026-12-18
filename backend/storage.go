package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"time"

	_ "github.com/jackc/pgx/v5/stdlib"
)

// Session keys here are hashes of the browser cookie. Never include these in a frame.
type sessionState struct {
	ID      int
	Expires int
}
type snapshot struct {
	BoostCooldown int
	Plans         map[int]botPlan
	Version       int
	Tick          int
	Next          int
	Units         map[int]*unit
	Sessions      map[string]sessionState
	Dormant       map[string]profile
}

func (w *world) snapshot() ([]byte, error) {
	s := snapshot{BoostCooldown: boostCooldown, Plans: w.plans, Version: 2, Tick: w.Tick, Next: w.next, Units: w.Units, Sessions: make(map[string]sessionState, len(w.sessions)), Dormant: w.dormant}
	for key, u := range w.sessions {
		expires := u.expires
		if u.Online {
			expires = w.Tick + offlineLifetime
		}
		s.Sessions[key] = sessionState{u.ID, expires}
	}
	return json.Marshal(s)
}
func restore(data []byte) (*world, error) {
	var s snapshot
	if err := json.Unmarshal(data, &s); err != nil {
		return nil, err
	}
	if (s.Version != 1 && s.Version != 2) || s.Next < humanStart || s.Tick < 0 || s.Tick >= 86400 {
		return nil, errors.New("unsupported or invalid snapshot")
	}
	w := newWorld()
	if s.BoostCooldown == 0 {
		s.BoostCooldown = 120
	} // snapshots before the cooldown change
	for id, u := range s.Units {
		if u == nil || id != u.ID || w.cores[u.Team] == nil || u.HP < 0 || u.HP > coreHP {
			return nil, fmt.Errorf("invalid unit %d", id)
		}
		u.Online = false
		if u.BoostReady > s.Tick {
			u.BoostReady = max(s.Tick, u.BoostReady-s.BoostCooldown+boostCooldown)
		}
		if id > 0 {
			u.Name = nodeName(id)
		}
		u.lastTarget = u.Target
	}
	for team, c := range w.cores {
		saved := s.Units[c.ID]
		if saved == nil || saved.Team != team {
			return nil, fmt.Errorf("missing core %s", team)
		}
		w.cores[team] = saved
	}
	w.Units = s.Units
	if s.Version == 1 {
		// Existing rounds stored individual totals only.
		for _, p := range w.Units {
			if p.ID > 0 {
				w.credit(p, p.Damage)
			}
		}
	}
	w.Tick = s.Tick
	if s.Plans != nil {
		w.plans = s.Plans
	}
	w.next = s.Next
	for key, p := range s.Dormant {
		if p.Until <= time.Now().Unix() {
			continue
		}
		if p.ID < humanStart || p.ID >= w.next || p.Coords == nil || w.cores[p.Team] == nil || w.Units[p.ID] != nil {
			return nil, errors.New("invalid profile")
		}
		w.dormant[key] = p
	}
	for key, session := range s.Sessions {
		p := w.Units[session.ID]
		if p == nil || p.ID < humanStart || p.ID >= w.next {
			return nil, errors.New("invalid session")
		}
		p.expires = session.Expires
		w.sessions[key] = p
	}
	w.pruneTargets()
	return w, nil
}
func (h *hub) load(db *sql.DB) error {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	var data []byte
	err := db.QueryRowContext(ctx, "SELECT payload FROM world_state WHERE id=1").Scan(&data)
	if errors.Is(err, sql.ErrNoRows) {
		return h.save(db)
	}
	if err != nil {
		return err
	}
	w, err := restore(data)
	if err != nil {
		return err
	}
	h.game = w
	log.Printf("restored tick %d, %d sessions", w.Tick, len(w.sessions))
	return nil
}
func (h *hub) save(db *sql.DB) error {
	h.Lock()
	data, err := h.game.snapshot()
	h.Unlock()
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	_, err = db.ExecContext(ctx, "INSERT INTO world_state(id,payload) VALUES(1,$1) ON CONFLICT(id) DO UPDATE SET payload=EXCLUDED.payload,saved_at=now()", data)
	return err
}
func (h *hub) checkpoints(ctx context.Context, db *sql.DB, done chan struct{}) {
	defer close(done)
	ticker := time.NewTicker(5 * time.Second)
	defer ticker.Stop()
	previous := -1
	var nextCleanup time.Time
	for {
		select {
		case <-ctx.Done():
			return
		case at := <-ticker.C:
			h.Lock()
			tick := h.game.Tick
			if !at.Before(nextCleanup) {
				nextCleanup = at.Add(time.Minute)
				now := time.Now().Unix()
				for key, p := range h.game.dormant {
					if p.Until <= now {
						delete(h.game.dormant, key)
						previous = -1
					}
				}
			}
			h.Unlock()
			if tick == previous {
				continue
			}
			if err := h.save(db); err != nil {
				log.Print("checkpoint failed, will retry")
				continue
			}
			previous = tick
		}
	}
}
