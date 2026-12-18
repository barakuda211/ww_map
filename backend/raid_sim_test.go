package main

import "testing"

func TestRaidSimulation(t *testing.T) {
	w := newWorld()
	w.cores["DE"].HP = 300
	w.cores["JP"].HP = 600
	count, duels, servers, defenders, kills := 0, 0, 0, 0, 0
	for range 1800 {
		w.step()
		for i := range botTeams {
			b := w.Units[1000+i]
			if b.Target == 0 {
				continue
			}
			target := w.Units[b.Target]
			if !w.valid(b, target) {
				t.Fatal("invalid target")
			}
			count++
			if target.ID < 0 {
				servers++
				continue
			}
			duels++
			if w.Units[target.Target].Team == b.Team {
				defenders++
			}
		}
	}
	for _, c := range w.cores {
		if c.Killer > 0 {
			kills++
		}
	}
	t.Logf("1800s: attacks %d, bot duels %d, defense %d, sieges %d, servers lost %d", count, duels, defenders, servers, kills)
}
