// Run from the repository root with a local copy of
// https://ourworldindata.org/grapher/number-of-internet-users.csv
import fs from 'node:fs'
import iso from 'i18n-iso-countries'
const teams=fs.readFileSync('backend/teams.txt','utf8').trim().split(/\s+/)
const latest=new Map()
for(const line of fs.readFileSync(process.argv[2],'utf8').trim().split(/\r?\n/)){
 const [count,year,code]=line.split(',').reverse()
 const team=iso.alpha3ToAlpha2(code)
 if(teams.includes(team)&&+year<=2025&&+year>(latest.get(team)?.year??0)&&+count>0)
  latest.set(team,{year:+year,count:+count})
}
if(latest.size<160)throw Error('Insufficient coverage')
const total=[...latest.values()].reduce((s,c)=>s+c.count,0)
const size=96
const quotas=teams.map(team=>{
 const q=size*(latest.get(team)?.count??0)/total
 return {team,n:Math.floor(q),remainder:q%1}
}).sort((a,b)=>b.remainder-a.remainder)
const remaining=size-quotas.reduce((s,c)=>s+c.n,0)
for(const entry of quotas.slice(0,remaining))entry.n++
const bots=quotas.flatMap(({team,n})=>Array(n).fill(team)).sort()
fs.writeFileSync('backend/bots.json',JSON.stringify(bots)+'\n')
