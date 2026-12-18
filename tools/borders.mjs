// Generate the server's land polygons from the same world-atlas file as World.tsx.
import {readFileSync,writeFileSync} from 'node:fs'
import {gzipSync} from 'node:zlib'
import {feature} from 'topojson-client'
import iso from 'i18n-iso-countries'
const atlas=JSON.parse(readFileSync('node_modules/world-atlas/countries-110m.json','utf8'))
const byCountry={}
for(const {id,geometry} of feature(atlas,atlas.objects.countries).features){
  if(!id||id==='010')continue
  const code=iso.numericToAlpha2(String(id))
  const parts=geometry.type==='Polygon'?[geometry.coordinates]:geometry.coordinates
  byCountry[code]=parts.map(poly=>poly.map(ring=>{
    let prev=ring[0][0]
    return ring.map(([x,y])=>{
      prev=x+360*Math.round((prev-x)/360)
      return [+prev.toFixed(7),+y.toFixed(7)]
    })
  }))
}
const teams=readFileSync('backend/teams.txt','utf8').trim().split(/\s+/)
if(teams.some(t=>!byCountry[t]))throw Error('Missing country polygon')
writeFileSync('backend/borders.json.gz',gzipSync(JSON.stringify(byCountry)))
