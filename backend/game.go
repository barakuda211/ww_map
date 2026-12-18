package main

import (
	_ "embed"
	"encoding/json"
	"slices"
	"strings"
	"time"
)

//go:embed teams.txt
var countries string
var teams = strings.Fields(countries)

//go:embed bots.json
var botData []byte
var botTeams []string

func init() {
	if err := json.Unmarshal(botData, &botTeams); err != nil {
		panic(err)
	}
}

const (
	boostDuration   = 5
	boostCooldown   = 120
	maxHP           = 100
	coreHP          = 10000
	cooldown        = 60
	offlineLifetime = 6 * 3600
	humanStart      = 4821
)

type unit struct {
	BoostReady       int    `json:"boostReady,omitempty"`
	ID               int    `json:"id"`
	Team             string `json:"team"`
	Name             string `json:"name,omitempty"`
	Coords           *point `json:"coords,omitempty"`
	HP               int    `json:"hp"`
	Target           int    `json:"target,omitempty"`
	Revive           int    `json:"revive,omitempty"`
	Defend           bool   `json:"defend,omitempty"`
	Damage           int    `json:"damage,omitempty"`
	BotDamage        int    `json:"botDamage,omitempty"`
	Kills            int    `json:"kills,omitempty"`
	Killer           int    `json:"killer,omitempty"`
	KillerTeam       string `json:"killerTeam,omitempty"`
	Pressure         int    `json:"pressure,omitempty"`
	lastTarget       int
	Online           bool `json:"online,omitempty"`
	sockets, expires int
}
type command struct {
	Action string `json:"action"`
	Target int    `json:"target"`
}
type world struct {
	plans    map[int]botPlan
	Tick     int           `json:"tick"`
	Units    map[int]*unit `json:"units"`
	cores    map[string]*unit
	sessions map[string]*unit
	dormant  map[string]profile
	next     int
}

const profileTTL = 30 * 24 * time.Hour

type profile struct {
	Damage int
	ID     int
	Team   string
	Coords *point
	Until  int64
}

func newWorld() *world {
	w := &world{plans: make(map[int]botPlan), Units: map[int]*unit{}, cores: map[string]*unit{}, sessions: map[string]*unit{}, next: humanStart}
	w.dormant = make(map[string]profile)
	for i, t := range teams {
		c := &unit{ID: -1 - i, Team: t, HP: coreHP}
		w.Units[c.ID] = c
		w.cores[t] = c
	}
	for i, t := range botTeams {
		target := (i * 37) % len(teams)
		if teams[target] == t {
			target = (target + 1) % len(teams)
		}
		b := &unit{ID: 1000 + i, Team: t, HP: maxHP, Target: -1 - target}
		b.Name = nodeName(b.ID)
		w.Units[b.ID] = b
	}
	return w
}
func (w *world) join(key string) *unit {
	return w.joinCountry(key, "")
}
func (w *world) joinCountry(key, country string) *unit {
	if p := w.sessions[key]; p != nil {
		if p.Coords == nil || (w.cores[country] != nil && country != p.Team) {
			if w.cores[country] != nil {
				p.Team = country
			}
			p.Coords = randomPoint(p.Team)
			w.pruneTargets()
			if w.cores[p.Team].HP == 0 {
				p.Defend = false
			} else if p.Defend {
				w.guard(p)
			}
		}
		return p
	}
	if len(w.sessions) >= 1000 {
		return nil
	}
	saved := w.dormant[key]
	delete(w.dormant, key)
	if saved.Until > time.Now().Unix() {
		if w.cores[country] != nil && country != saved.Team {
			saved.Team, saved.Coords = country, randomPoint(country)
		}
		p := &unit{ID: saved.ID, Name: nodeName(saved.ID), Team: saved.Team, Coords: saved.Coords, Damage: saved.Damage, HP: maxHP, expires: w.Tick + 30}
		w.sessions[key] = p
		w.Units[p.ID] = p
		return p
	}
	if w.cores[country] == nil {
		country = w.balancedCountry()
	}
	p := &unit{ID: w.next, Name: nodeName(w.next), Team: country, Coords: randomPoint(country), HP: maxHP, expires: w.Tick + 30}
	w.next++
	w.sessions[key] = p
	w.Units[p.ID] = p
	return p
}
func (w *world) balancedCountry() string {
	counts := map[string]int{}
	for _, p := range w.sessions {
		counts[p.Team]++
	}
	team := teams[0]
	best := len(w.sessions) + 1
	for _, t := range teams {
		if w.cores[t].HP > 0 && counts[t] < best {
			team = t
			best = counts[t]
		}
	}
	return team
}
func (w *world) valid(p, t *unit) bool {
	if p.HP == 0 || t == nil || t.HP == 0 || t == p || (t.ID > 0 && t.Target == 0) {
		return false
	}
	if w.cores[p.Team].HP == 0 {
		return t.ID > 0
	}
	return p.Team != t.Team
}
func (w *world) guard(p *unit) {
	p.Target = 0
	var best *unit
	for _, a := range w.Units {
		if !w.valid(p, a) || a.ID < 0 || (a.Target != p.ID && a.Target != w.cores[p.Team].ID) {
			continue
		}
		if best == nil || (a.Target == p.ID && best.Target != p.ID) || (a.Target == best.Target && (a.HP < best.HP || a.HP == best.HP && a.ID < best.ID)) {
			best = a
		}
	}
	if best != nil {
		p.Target = best.ID
	}
}
func (w *world) apply(p *unit, c command) bool {
	oldTarget := p.Target
	switch c.Action {
	case "boost":
		if p.BoostReady > w.Tick || !w.valid(p, w.Units[p.Target]) {
			return false
		}
		p.BoostReady = w.Tick + boostDuration + boostCooldown
	case "stop":
		if p.HP == 0 {
			return false
		}
		p.Defend = false
		p.Target = 0
	case "attack":
		if !w.valid(p, w.Units[c.Target]) {
			return false
		}
		p.Defend = false
		p.Target = c.Target
	case "defend":
		if p.HP == 0 || w.cores[p.Team].HP == 0 {
			return false
		}
		p.Defend = true
		w.guard(p)
	case "respawn":
		if p.HP > 0 || p.Revive > w.Tick {
			return false
		}
		p.HP = maxHP
		p.Revive = 0
		if c.Target == p.Killer && w.valid(p, w.Units[c.Target]) {
			p.Target = c.Target
		}
		p.Killer = 0
		p.KillerTeam = ""
	default:
		return false
	}
	if oldTarget != 0 && p.Target == 0 {
		w.pruneTargets()
	}
	if oldTarget != p.Target {
		p.Pressure = 0
	}
	return true
}

func (w *world) step() {
	w.Tick++
	for k, p := range w.sessions {
		if !p.Online && p.expires <= w.Tick {
			if p.Coords != nil {
				w.dormant[k] = profile{Damage: p.Damage, ID: p.ID, Team: p.Team, Coords: p.Coords, Until: time.Now().Add(profileTTL - offlineLifetime*time.Second).Unix()}
			}
			delete(w.Units, p.ID)
			delete(w.sessions, k)
		}
	}
	w.pruneTargets()
	w.bots()
	for _, p := range w.sessions {
		if p.Defend {
			w.guard(p)
		}
	}
	w.pruneTargets()
	hits := map[int][]int{}
	for _, p := range w.Units {
		if p.ID > 0 && p.Target == 0 && p.HP > 0 && p.HP < maxHP {
			p.HP++
		}
		if p.Target != p.lastTarget {
			p.Pressure = 0
			p.lastTarget = p.Target
		}
		if w.valid(p, w.Units[p.Target]) {
			hits[p.Target] = append(hits[p.Target], p.ID)
		}
	}
	// Freeze all hits before applying any death, including mutual kills.
	for id, ids := range hits {
		t := w.Units[id]
		dmg := 5
		if id < 0 {
			dmg = 1
		}
		slices.Sort(ids)
		for _, attacker := range ids {
			if t.HP == 0 {
				break
			}
			p := w.Units[attacker]
			power := dmg
			// Commands received at tick T affect hits T+1 through T+5.
			if w.Tick <= p.BoostReady-boostCooldown {
				power *= 2
			}
			hit := min(power, t.HP)
			p.Pressure += hit
			p.Damage += hit
			w.credit(p, hit)
			t.HP -= hit
			if t.HP == 0 {
				if id > 0 {
					p.Kills++
					t.Revive = w.Tick + cooldown
					t.Killer = attacker
					t.KillerTeam = p.Team
				}
				t.Defend = false
				t.Target = 0
			}
		}
	}
	alive := 0
	for _, c := range w.cores {
		if c.HP > 0 {
			alive++
		}
	}
	if alive <= 1 || w.Tick >= 86400 {
		fresh := newWorld()
		fresh.next = w.next
		fresh.sessions = w.sessions
		fresh.dormant = w.dormant
		for k, p := range fresh.dormant {
			p.Damage = 0
			fresh.dormant[k] = p
		}
		for _, p := range w.sessions {
			*p = unit{ID: p.ID, Name: p.Name, Coords: p.Coords, Team: p.Team, HP: maxHP, Online: p.Online, sockets: p.sockets, expires: max(0, p.expires-w.Tick)}
			fresh.Units[p.ID] = p
		}
		*w = *fresh
		return
	}
	for _, p := range w.Units {
		if w.cores[p.Team].HP == 0 {
			p.Defend = false
		}
	}
	w.pruneTargets()
	w.botBoosts()
}
