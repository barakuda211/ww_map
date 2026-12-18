package main

import (
	"cmp"
	"slices"
)

// Store team totals on cores so ordinary world deltas carry score changes.
func (w *world) credit(p *unit, hit int) {
	core := w.cores[p.Team]
	core.Damage += hit
	if p.ID < humanStart {
		core.BotDamage += hit
	}
}

type score struct {
	ID     int    `json:"id"`
	Team   string `json:"team"`
	Damage int    `json:"damage"`
}

// Only public fields are sent, including for players no longer on the map.
func (w *world) leaders() []score {
	rows := make([]score, 0, 10)
	for _, p := range w.sessions {
		if p.Damage > 0 {
			rows = append(rows, score{p.ID, p.Team, p.Damage})
		}
	}
	for _, p := range w.dormant {
		if p.Damage > 0 {
			rows = append(rows, score{p.ID, p.Team, p.Damage})
		}
	}
	slices.SortFunc(rows, func(a, b score) int {
		if a.Damage != b.Damage {
			return cmp.Compare(b.Damage, a.Damage)
		}
		return cmp.Compare(a.ID, b.ID)
	})
	return rows[:min(10, len(rows))]
}
