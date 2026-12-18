package main

import (
	"bytes"
	"compress/gzip"
	_ "embed"
	"encoding/json"
	"fmt"
	"io"
	"math"
	"math/rand/v2"
	"net/netip"

	"github.com/oschwald/maxminddb-golang/v2"
)

// DB-IP Country Lite, December 2026. CC BY 4.0, https://db-ip.com/
//
//go:embed dbip.mmdb.gz
var countryData []byte

//go:embed borders.json.gz
var bordersData []byte

//go:embed words.json
var wordsData []byte

type point [2]float64 // longitude, latitude in the game atlas
type polygon [][]point
type region struct {
	rings  polygon
	lo, hi point
	weight float64
}

var regions = map[string][]region{}
var countryDB *maxminddb.Reader
var words []string

func unpack(b []byte) []byte {
	r, err := gzip.NewReader(bytes.NewReader(b))
	if err != nil {
		panic(err)
	}
	defer r.Close()
	data, err := io.ReadAll(r)
	if err != nil {
		panic(err)
	}
	return data
}

func init() {
	var err error
	countryDB, err = maxminddb.OpenBytes(unpack(countryData))
	if err != nil {
		panic(err)
	}
	if err = json.Unmarshal(wordsData, &words); err != nil {
		panic(err)
	}
	var borders map[string][]polygon
	if err = json.Unmarshal(unpack(bordersData), &borders); err != nil {
		panic(err)
	}
	for _, team := range teams {
		total := 0.0
		for _, rings := range borders[team] {
			r := region{rings: rings, lo: rings[0][0], hi: rings[0][0]}
			for _, p := range rings[0] {
				for i := range 2 {
					r.lo[i] = min(r.lo[i], p[i])
					r.hi[i] = max(r.hi[i], p[i])
				}
			}
			total += (r.hi[0] - r.lo[0]) * (r.hi[1] - r.lo[1])
			r.weight = total
			regions[team] = append(regions[team], r)
		}
		if total <= 0 {
			panic("missing geometry for " + team)
		}
	}
}

// Production accepts connections directly through Docker. Ignore client-supplied forwarding headers.
func countryFor(remote string) string {
	addr, err := netip.ParseAddrPort(remote)
	if err != nil {
		return ""
	}
	ip := addr.Addr().Unmap()
	if !ip.IsGlobalUnicast() || ip.IsPrivate() {
		return ""
	}
	var code string
	if countryDB.Lookup(ip).DecodePath(&code, "country", "iso_code") != nil || len(regions[code]) == 0 {
		return ""
	}
	return code
}

func (poly polygon) contains(p point) bool {
	for i, ring := range poly {
		inside := false
		a := ring[len(ring)-1]
		for _, b := range ring {
			if (a[1] > p[1]) != (b[1] > p[1]) && p[0] < (b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0] {
				inside = !inside
			}
			a = b
		}
		if (i == 0) != inside {
			return false
		}
	}
	return true
}

// Rejection sampling over area-weighted bounding boxes, excluding interior holes.
func randomPoint(team string) *point {
	parts := regions[team]
	for {
		pick := rand.Float64() * parts[len(parts)-1].weight
		for _, r := range parts {
			if pick >= r.weight {
				continue
			}
			var p point
			for i := range 2 {
				p[i] = r.lo[i] + rand.Float64()*(r.hi[i]-r.lo[i])
			}
			if r.rings.contains(p) {
				p[0] = math.Mod(p[0]+540, 360) - 180
				return &p
			}
			break
		}
	}
}
func nodeName(id int) string {
	return fmt.Sprintf("%s-%04d", words[id%len(words)], id%10000)
}
