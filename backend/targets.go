package main

import "math/rand/v2"

// Stored with the world but never exposed in public frames.
type botPlan struct {
	Attacker, Victim, ReactAt, RestUntil int
	Retreat                              bool
}

func (w *world) botBoosts() {
	for i := range botTeams {
		p := w.Units[1000+i]
		if p == nil || p.Target == 0 || p.BoostReady > w.Tick {
			continue
		}
		chance := 5
		if p.Target < 0 {
			chance = 100
		}
		if rand.IntN(chance) == 0 {
			w.apply(p, command{Action: "boost"})
		}
	}
}

// Clear the entire chain when an attacker stops. Mutual attacks remain valid.
func (w *world) pruneTargets() {
	incoming := make(map[int][]*unit)
	var queue []*unit
	for _, p := range w.Units {
		if p.Target == 0 {
			continue
		}
		incoming[p.Target] = append(incoming[p.Target], p)
		if !w.valid(p, w.Units[p.Target]) {
			queue = append(queue, p)
		}
	}
	for len(queue) > 0 {
		p := queue[0]
		queue = queue[1:]
		if p.Target == 0 {
			continue
		}
		p.Target = 0
		p.Pressure = 0
		queue = append(queue, incoming[p.ID]...)
	}
}

// Use the same threat snapshot for every bot so decisions are independent of map iteration.
func (w *world) bots() {
	threats := map[string][]*unit{}
	victims := map[int]int{}
	load := map[int]int{}
	for _, a := range w.Units {
		if t := w.Units[a.Target]; w.valid(a, t) {
			load[t.ID]++
			threats[t.Team] = append(threats[t.Team], a)
			victims[a.ID] = t.ID
		}
	}
	assigned := map[int]int{}
	// Reserve a slot for a directly attacked bot before assigning teammates.
	for id, v := range victims {
		if v >= 1000 && v < humanStart {
			assigned[id] = 1
		}
	}
	for i := range botTeams {
		p := w.Units[1000+i]
		if p == nil {
			continue
		}
		if p.HP == 0 {
			delete(w.plans, p.ID)
			if p.Revive > w.Tick {
				continue
			}
			p.HP = maxHP
			p.Revive = 0
			p.Killer = 0
			p.KillerTeam = ""
		}
		plan := w.plans[p.ID]
		if plan.RestUntil > w.Tick {
			p.Target = 0
			continue
		}
		var best *unit
		priority := -1
		for _, a := range threats[p.Team] {
			if !w.valid(p, a) || (victims[a.ID] != p.ID && assigned[a.ID] >= 2) {
				continue
			}
			rank := 0
			if victims[a.ID] > 0 {
				rank = 1
			}
			if a.ID >= humanStart {
				rank += 2
			}
			if victims[a.ID] == p.ID {
				rank += 4
			}
			if best == nil || rank > priority || rank == priority && (a.HP < best.HP || a.HP == best.HP && a.ID < best.ID) {
				best = a
				priority = rank
			}
		}
		if best != nil {
			victim := victims[best.ID]
			if victim != p.ID {
				assigned[best.ID]++
			}
			if plan.Attacker != best.ID || plan.Victim != victim {
				plan = botPlan{Attacker: best.ID, Victim: victim, ReactAt: w.Tick + 1 + rand.IntN(4), Retreat: victim == p.ID && rand.IntN(2) == 0}
				w.plans[p.ID] = plan
			}
			if w.Tick >= plan.ReactAt {
				if plan.Retreat {
					w.plans[p.ID] = botPlan{RestUntil: w.Tick + 5 + rand.IntN(6)}
					p.Target = 0
				} else {
					p.Target = best.ID
				}
				continue
			}
			if w.valid(p, w.Units[p.Target]) {
				continue
			}
		} else {
			delete(w.plans, p.ID)
		}
		// Stagger decisions so an uneventful siege doesn't last the whole round.
		if w.valid(p, w.Units[p.Target]) && (p.Target > 0 || (w.Tick+p.ID)%12 != 0) {
			continue
		}
		load[p.Target]--
		p.Target = w.raid(p, load, rand.IntN(100))
		load[p.Target]++
	}
}

// Local defense takes priority. Otherwise look for a finish, a duel, or a siege.
func (w *world) raid(p *unit, load map[int]int, roll int) int {
	var weak *unit
	var servers []int
	if w.cores[p.Team].HP > 0 {
		for _, c := range w.cores {
			if !w.valid(p, c) {
				continue
			}
			servers = append(servers, c.ID)
			if load[c.ID] < 4 && c.HP <= coreHP/10 && (weak == nil || c.HP < weak.HP) {
				weak = c
			}
		}
	}
	if weak != nil && roll < 30 {
		return weak.ID
	}
	if roll >= 50 || len(servers) == 0 {
		var prey []int
		for i := range botTeams {
			b := w.Units[1000+i]
			if b != nil && b.Team != p.Team && load[b.ID] < 2 && w.valid(p, b) {
				prey = append(prey, b.ID)
			}
		}
		if len(prey) > 0 {
			return prey[rand.IntN(len(prey))]
		}
	}
	if current := w.Units[p.Target]; p.Target < 0 && w.valid(p, current) {
		return p.Target
	}
	if len(servers) > 0 {
		return servers[rand.IntN(len(servers))]
	}
	return 0
}
