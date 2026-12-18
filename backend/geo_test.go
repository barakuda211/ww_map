package main

import "testing"

func TestGeoIP(t *testing.T) {
	// Anycast IP assignments can change between database releases.
	if code := countryFor("[2001:4860:4860::8888]:443"); len(regions[code]) == 0 {
		t.Fatal("IPv6 lookup failed")
	}
	for addr, want := range map[string]string{"8.8.8.8:443": "US", "[::ffff:8.8.8.8]:123": "US", "127.0.0.1:42": "", "10.0.0.2:3": "", "[::1]:23": "", "garbage": ""} {
		if got := countryFor(addr); got != want {
			t.Errorf("%s got %q want %q", addr, got, want)
		}
	}
}
func TestLocations(t *testing.T) {
	for _, team := range teams {
		for range 64 {
			p := *randomPoint(team)
			inside := false
			for _, part := range regions[team] {
				for _, dx := range []float64{0, 360, -360} {
					if part.rings.contains(point{p[0] + dx, p[1]}) {
						inside = true
					}
				}
			}
			if !inside || p[0] < -180 || p[0] > 180 || p[1] < -90 || p[1] > 90 {
				t.Fatalf("%s: %v", team, p)
			}
		}
	}
	hole := polygon{{{0, 0}, {0, 10}, {10, 10}, {10, 0}}, {{2, 2}, {2, 4}, {4, 4}, {4, 2}}}
	if hole.contains(point{3, 3}) || !hole.contains(point{5, 5}) {
		t.Fatal("interior ring")
	}
}
func TestStableProfile(t *testing.T) {
	w := newWorld()
	p := w.joinCountry("one", "DE")
	id, name, pos := p.ID, p.Name, *p.Coords
	if name == "" || p.Team != "DE" || pos == *w.joinCountry("two", "DE").Coords {
		t.Fatal("generation")
	}
	check := func() {
		p = w.joinCountry("one", "DE")
		if p.Team != "DE" || p.ID != id || p.Name != name || *p.Coords != pos {
			t.Fatalf("profile changed %+v", p)
		}
	}
	reload := func() {
		data, err := w.snapshot()
		if err != nil {
			t.Fatal(err)
		}
		w, err = restore(data)
		if err != nil {
			t.Fatal(err)
		}
	}
	reload()
	check()
	p.expires = 1
	w.step()
	if w.Units[id] != nil {
		t.Fatal("expired player still active")
	}
	reload()
	check()
	p.Online = true
	w.Tick = 86399
	w.step()
	check()
	p.Coords = nil
	p.Damage = 42
	reload()
	if u := w.joinCountry("one", "IT"); u.Team != "IT" || u.Coords == nil || u.Damage != 42 {
		t.Fatal("legacy migration")
	}
}
