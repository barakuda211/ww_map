package main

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
	for _, a := range w.Units {
		if t := w.Units[a.Target]; w.valid(a, t) {
			threats[t.Team] = append(threats[t.Team], a)
		}
	}
	assigned := map[int]int{}
	for i := range botTeams {
		p := w.Units[1000+i]
		if p == nil {
			continue
		}
		if p.HP == 0 {
			if p.Revive > w.Tick {
				continue
			}
			p.HP = maxHP
			p.Revive = 0
			p.Killer = 0
			p.KillerTeam = ""
		}
		// Some bots retreat and repair, others fight to the last HP.
		if p.ID%3 == 0 && (p.HP <= 20 || p.Target == 0 && p.HP < 60) {
			p.Target = 0
			continue
		}
		var best *unit
		priority := -1
		for _, a := range threats[p.Team] {
			if !w.valid(p, a) || assigned[a.ID] >= 2 {
				continue
			}
			rank := 0
			if a.Target > 0 {
				rank = 1
			}
			if a.ID >= humanStart {
				rank += 2
			}
			if a.Target == p.ID {
				rank += 4
			}
			if best == nil || rank > priority || rank == priority && (a.HP < best.HP || a.HP == best.HP && a.ID < best.ID) {
				best = a
				priority = rank
			}
		}
		if best != nil {
			p.Target = best.ID
			assigned[best.ID]++
			continue
		}
		if p.Target < 0 && w.valid(p, w.Units[p.Target]) {
			continue
		}
		p.Target = 0
		if w.cores[p.Team].HP > 0 {
			for i := range len(teams) {
				t := w.cores[teams[(p.ID+w.Tick+i)%len(teams)]]
				if w.valid(p, t) {
					p.Target = t.ID
					break
				}
			}
		}
	}
}
