import words from './backend/words.json'
import atlas from 'world-atlas/countries-110m.json'
import botTeams from './backend/bots.json'
import {feature} from 'topojson-client'
import type {Topology,GeometryCollection} from 'topojson-specification'
import iso from 'i18n-iso-countries'
import ru from 'i18n-iso-countries/langs/ru.json'
iso.registerLocale(ru)
type XY=[number,number]
export type Unit={boostReady?:number,damage?:number,botDamage?:number,id:number,name?:string,team:string,pos:XY,hp:number,max:number,core:boolean,target?:Unit,revive:number,human?:boolean,online?:boolean,killer?:number,killerTeam?:string,pressure?:number}
export const multiplayer=location.hostname!=='barakuda211.github.io' && !new URLSearchParams(location.search).has('demo')
const topo=atlas as unknown as Topology<{countries:GeometryCollection}>
const raw=feature(topo,topo.objects.countries).features
export const names:Record<string,string>={US:'США',RU:'Россия',GB:'Британия',CN:'Китай'}
export const land:{code:string,polygon:XY[]}[]=[]
export const cores:Unit[]=[], bots:Unit[]=[]
const positions=new Map<string,XY[]>()
let seed=716
const random=()=> (seed=seed*16807%2147483647)/2147483647
function pick<T>(a:T[]){return a[Math.floor(random()*a.length)]}
const project=(x:number,y:number):XY=>[x,-y*1.22]
function inside([x,y]:XY,p:XY[]){
 let ok=false
 for(let i=0,j=p.length-1;i<p.length;j=i++){
  const [a,b]=p[i],[c,d]=p[j]
  if((b>y)!=(d>y)&&x<(c-a)*(y-b)/(d-b)+a)ok=!ok
 }
 return ok
}
const fixed:Record<string,XY>={US:[-97,38],RU:[38,56],BR:[-49,-15],CA:[-105,54],AU:[135,-26],CN:[108,34],IN:[78,22],JP:[139,36],ZA:[25,-29],DE:[10,51],EG:[31,27]}
for(const f of raw){
 const g=f.geometry
 if(!g||!(g.type==='Polygon'||g.type==='MultiPolygon')||f.id==='010')continue
 const code=iso.numericToAlpha2(String(f.id))||String((f.properties as {name:string})?.name)
 // Unwrap rings that cross the date line, then clip each copy at the map edge.
 const rings=(g.type==='Polygon'?[g.coordinates]:g.coordinates).flatMap(p=>{
  let prev=p[0][0][0]
  const ring=p[0].map(([x,y])=>{
   prev=x+360*Math.round((prev-x)/360)
   return project(prev,y)
  })
  return [-360,0,360].map(offset=>ring.map(([x,y]):XY=>[Math.max(-180,Math.min(180,x+offset)),y]))
   .filter(r=>r.some(([x])=>Math.abs(x)<180))
 })
 for(const polygon of rings)land.push({code,polygon})
 if(!f.id)continue
 names[code]??=iso.getName(code,'ru')||String((f.properties as {name:string})?.name)
 const pieces=rings.map(p=>{
  const xs=p.map(a=>a[0]),ys=p.map(a=>a[1])
  const x=Math.min(...xs),y=Math.min(...ys),w=Math.max(...xs)-x,h=Math.max(...ys)-y
  return {x,y,w,h,p,area:w*h}
 }).sort((a,b)=>b.area-a.area)
 const {x,y,w,h,p}=pieces[0]
 function point():XY{
  for(let i=0;i<200;i++){
   const a:XY=[x+w*random(),y+h*random()]
   if(inside(a,p))return a
  }
  return p[0]
 }
 const pos=fixed[code]?project(...fixed[code]):point()
 const hp=code==='RU'?10000:Math.floor(3500+random()*6500)
 cores.push({id:-cores.length-1,team:code,pos,hp,max:10000,core:true,revive:0})
 const pool:XY[]=[]
 for(let i=0;i<32;i++){
  let a=point()
  for(let n=0;n<12&&[pos,...pool].some(b=>Math.hypot(a[0]-b[0],a[1]-b[1])<4);n++)a=point()
  pool.push(a)
 }
 positions.set(code,pool)
}
function position(team:string,id:number){
 const pool=positions.get(team)!
 return pool[id>=4821?22+id%10:botTeams.slice(0,id-1000).filter(t=>t===team).length%22]
}
botTeams.forEach((team,i)=>bots.push({id:1000+i,team,pos:position(team,1000+i),hp:100,max:100,core:false,revive:0}))
export let home=cores.find(c=>c.team==='RU')!
export const me:Unit={id:4821,pos:project(65,57),team:'RU',hp:100,max:100,core:false,target:cores.find(c=>c.team==='US'),revive:0}
export const players=[me,...bots]
export const coreOf=new Map(cores.map(c=>[c.team,c]))
export const rogue=(u:Unit)=>!coreOf.get(u.team)?.hp
export const active=(u:Unit)=>!!(u.hp&&u.target?.hp)
export const enemy=(u:Unit)=>!!u.hp&&(u.core||active(u))&&u!==me&&(rogue(me)?!u.core:u.team!==me.team)
export const nodeName=(id:number)=>words[id%words.length]+'-'+String(id%10000).padStart(4,'0')
export const label=(u:Unit)=>u.core?names[u.team]:(u.name??nodeName(u.id))+' · '+names[u.team]
export const state={tick:0,defend:false,damage:0,kills:0,events:[] as {time:number,msg:string,kind:string}[]}
function log(msg:string,kind='hit'){
 state.events.unshift({time:state.tick,msg,kind})
 state.events.length=Math.min(4,state.events.length)
}
function choose(b:Unit){
 if(rogue(b)||random()<.12){
  for(let i=0;i<10;i++){
   const t=pick(players)
   if(active(t)&&t!==b&&(rogue(b)||t.team!==b.team))return t
  }
  if(rogue(b))return undefined
 }
 return pick(cores.filter(c=>c.team!==b.team&&c.hp))
}
for(const b of bots)b.target=choose(b)
export function attackers(){return bots.filter(b=>b.hp&&(b.target===home||b.target===me))}
function guard(){me.target=attackers().sort((a,b)=>Number(b.target===me)-Number(a.target===me)||a.hp-b.hp)[0]}
export const outages:{pos:XY,core:boolean,start:number}[]=[]
function outage(u:Unit){
 outages.push({pos:u.pos,core:u.core,start:performance.now()})
 if(outages.length>128)outages.shift()
}
function prune(){
 let changed
 do{
  changed=false
  for(const p of players){
   const t=p.target
   if(t&&(!p.hp||!t.hp||(t.core?rogue(p):!active(t)))){
    p.target=undefined;p.pressure=0;changed=true
   }
  }
 }while(changed)
}
const duration=5,recharge=30
export const boostWait=(p:Unit)=>Math.max(0,(p.boostReady??0)-state.tick)
export const boostLeft=(p:Unit)=>Math.max(0,boostWait(p)-recharge)
export const incomingDamage=(target:Unit)=>players.reduce((sum,p)=>sum+(p.hp&&p.target===target?(target.core?1:5)*(boostLeft(p)?2:1):0),0)
// Forecast with current attackers, allowing each boost to expire independently.
export function ticksLeft(target:Unit){
 const sources=players.filter(p=>p.hp&&p.target===target)
 if(!sources.length)return Infinity
 let hp=target.hp
 for(let tick=1;;tick++){
  for(const p of sources)hp-=boostLeft(p)>=tick?10:5
  if(hp<=0)return tick
 }
}
export function boost(){
 if(!active(me)||boostWait(me))return
 if(multiplayer)send('boost')
 else me.boostReady=state.tick+duration+recharge
}

type Plan={attacker?:Unit,victim?:Unit,reactAt:number,retreat?:boolean}
const plans=new Map<Unit,Plan>()
function raid(b:Unit,load:Map<Unit,number>){
 const roll=Math.random()
 const servers=rogue(b)?[]:cores.filter(c=>c.hp&&c.team!==b.team)
 const weak=servers.filter(c=>c.hp<=c.max/10&&(load.get(c)??0)<4).sort((a,c)=>a.hp-c.hp)
 if(roll<.3&&weak.length)return weak[0]
 if(roll>=.5||!servers.length){
  const prey=bots.filter(p=>p.team!==b.team&&active(p)&&(load.get(p)??0)<2)
  if(prey.length)return pick(prey)
 }
 if(b.target?.core&&b.target.hp&&!rogue(b))return b.target
 return servers.length?pick(servers):undefined
}
function botTurns(){
 const victims=new Map(players.filter(active).map(p=>[p,p.target!]))
 const load=new Map<Unit,number>()
 for(const t of victims.values())load.set(t,(load.get(t)??0)+1)
 const assigned=new Map<Unit,number>()
 for(const [a,t] of victims)if(!t.core&&t!==me)assigned.set(a,1)
 for(const b of bots){
  if(!b.hp){plans.delete(b);if(b.revive>state.tick)continue;b.hp=100;b.revive=0}
  const prev=b.target
  let plan=plans.get(b)
  if(plan&&!plan.attacker&&state.tick<plan.reactAt)continue
  let threat:Unit|undefined,priority=-1
  for(const [a,t] of victims){
   if(a===b||a.team===b.team||t.team!==b.team||(t!==b&&(assigned.get(a)??0)>=2))continue
   const rank=Number(!t.core)+2*Number(a===me)+4*Number(t===b)
   if(!threat||rank>priority||rank===priority&&a.hp<threat.hp){threat=a;priority=rank}
  }
  if(threat){
   const victim=victims.get(threat)!
   if(victim!==b)assigned.set(threat,(assigned.get(threat)??0)+1)
   if(plan?.attacker!==threat||plan.victim!==victim){
    plan={attacker:threat,victim,reactAt:state.tick+1+Math.floor(Math.random()*4),retreat:victim===b&&Math.random()<.5}
    plans.set(b,plan)
   }
   if(state.tick>=plan.reactAt){
    if(plan.retreat){
     b.target=undefined
     plans.set(b,{reactAt:state.tick+5+Math.floor(Math.random()*6)})
    }else b.target=threat
   }else if(!prev?.hp&&!rogue(b))b.target=pick(cores.filter(c=>c.hp&&c.team!==b.team))
  }else{
   plans.delete(b)
   if(!prev?.hp||prev.core&&(rogue(b)||(state.tick+b.id)%12===0)||!prev.core&&!active(prev)){
    if(prev)load.set(prev,(load.get(prev)??0)-1)
    b.target=raid(b,load)
    if(b.target)load.set(b.target,(load.get(b.target)??0)+1)
   }
  }
  if(prev!==b.target)b.pressure=0
 }
}
export function stopAttack(){
 if(multiplayer){send('stop');return}
 state.defend=false;me.target=undefined;me.pressure=0
 prune()
 log('Атака остановлена','own')
}
export function command(t?:Unit){
 if(!me.hp||t&&!enemy(t))return
 if(multiplayer){send(t?'attack':'defend',t?.id);return}
 state.defend=!t
 if(t){if(me.target!==t)me.pressure=0;me.target=t}
 else guard()
 prune()
 log(t?'Ваша цель — '+label(t):'Включена защита','own')
}
for(const b of bots.filter(b=>['US','BR','JP'].includes(b.team)&&b.target!==home).slice(0,2))b.target=home
log('Сервер России под атакой','hit')
log('Ваша цель — США','own')
export function step(){
 state.tick++
 if(state.defend)guard()
 botTurns()
 prune()
 const hits=new Map<Unit,Unit[]>()
 for(const b of players){
  if(!b.hp)continue
  const t=b.target
  if(!t?.hp){b.hp=Math.min(b.max,b.hp+1);continue}
  if(!hits.has(t))hits.set(t,[])
  hits.get(t)!.push(b)
 }
 for(const [t,group] of hits){
  const dmg=t.core?1:5
  let killer=group[0]
  for(const a of group.sort((a,b)=>a.id-b.id)){
   const hit=Math.min(t.hp,dmg*(boostWait(a)>=recharge?2:1))
   a.pressure=(a.pressure??0)+hit
   a.damage=(a.damage??0)+hit
   const country=coreOf.get(a.team)!
   country.damage=(country.damage??0)+hit
   if(a!==me)country.botDamage=(country.botDamage??0)+hit
   if(a===me)state.damage+=hit
   t.hp-=hit
   killer=a
   if(!t.hp)break
  }
  if(t.hp)continue
  outage(t)
  t.killer=killer.id;t.killerTeam=killer.team
  if(killer===me)state.kills++
  if(t.core)log(names[t.team]+' — сервер отключён',killer===me?'own':'hit')
  else {
   t.target=undefined;t.revive=state.tick+60
   if(killer===me){log('Вы уничтожили ноду '+nodeName(t.id),'own')}
   if(t===me)log('Ваша нода уничтожена')
  }
 }
 if(rogue(me)){state.defend=false;if(me.target?.core)me.target=undefined}
 prune()
 for(const b of bots)if(active(b)&&!boostWait(b)&&Math.random()<(b.target?.core ? .01 : .2))b.boostReady=state.tick+duration+recharge
 if(state.tick%8===0){
  const b=pick(bots.filter(b=>b.hp&&b.target?.core&&b.target.hp))
  if(b)log(names[b.team]+' → '+names[b.target!.team])
 }
}

type RemoteUnit={boostReady?:number,botDamage?:number,id:number,coords?:XY,name?:string,team:string,hp:number,target?:number,revive?:number,online?:boolean,defend?:boolean,damage?:number,kills?:number,killer?:number,killerTeam?:string,pressure?:number}
export type Score={id:number,team:string,damage:number}
export let leaders:Score[]=[]
type Frame={leaders:Score[],tick:number,you?:number,units:RemoteUnit[],removed?:number[]}
export const network={connected:false,ready:false}
const byId=new Map<number,Unit>()
let socket:WebSocket|undefined

function receive(frame:Frame){
 const first=!!frame.you
 if(first){
  byId.clear()
  me.id=frame.you!
  bots.length=0
  state.events=[]
  network.connected=network.ready=true
  log('Связь с сервером установлена','own')
 }
 if(frame.tick<state.tick&&!first)log('Начался новый раунд','own')
 state.tick=frame.tick
 leaders=frame.leaders??[]
 for(const id of frame.removed??[])byId.delete(id)
 for(const d of frame.units){
  const human=d.id>=4821
  const core=coreOf.get(d.team)!
  const unit=byId.get(d.id)??(d.id<0?core:d.id===me.id?me:{
   id:d.id,team:d.team,pos:position(d.team,d.id),
   hp:100,max:100,core:false,revive:0
  } as Unit)
  if(!first){
   if(unit.hp&&!d.hp&&frame.tick>0)outage(unit)
   if(unit.hp&&!d.hp&&unit.core)log(names[d.team]+' — сервер отключён')
   if(unit.hp&&!d.hp&&unit===me)log('Ваша нода уничтожена')
   if(d.target===me.id&&unit.target!==me)log('Вас атакует '+nodeName(d.id))
   if(human&&unit!==me&&d.online&&!unit.online)log('В сети '+nodeName(d.id)+' · '+names[d.team],'own')
  }
  if(d.coords)unit.pos=project(...d.coords)
  if(unit===me&&network.ready&&unit.team!==d.team&&(!first||unit.name===d.name))log('Новая страна — '+names[d.team],'own')
  Object.assign(unit,{id:d.id,boostReady:d.boostReady??0,damage:d.damage??0,botDamage:d.botDamage??0,name:d.name,hp:d.hp,team:d.team,human,online:!!d.online,revive:d.revive??0,killer:d.killer,killerTeam:d.killerTeam,pressure:d.pressure??0})
  if(unit===me){
   home=core
   if(!d.coords)unit.pos=position(d.team,d.id)
   if(!first&&(d.kills??0)>state.kills)log('Противник уничтожен','own')
   state.defend=!!d.defend
   state.damage=d.damage??0
   state.kills=d.kills??0
  }
  byId.set(d.id,unit)
 }
 for(const d of frame.units){
  const u=byId.get(d.id)!
  const target=byId.get(d.target??0)
  if(u===me&&target&&target!==u.target)log('Ваша цель — '+label(target),'own')
  u.target=target
 }
 bots.splice(0,bots.length,...[...byId.values()].filter(u=>!u.core&&u!==me))
 players.splice(0,players.length,me,...bots)
}
function send(action:string,target?:number){
 if(socket?.readyState===WebSocket.OPEN&&network.connected)socket.send(JSON.stringify({action,target}))
}
export function respawn(revenge?:Unit){
 if(me.hp||me.revive>state.tick)return
 if(multiplayer)send('respawn',revenge?.id)
 else {me.hp=100;me.killer=undefined;me.revive=0;command(revenge)}
}
export function connect(refresh:()=>void){
 let closed=false,retry=0,timer=0
 function open(){
  const ws=new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host+'/ws')
  socket=ws
  ws.onmessage=e=>{
   if(closed)return
   receive(JSON.parse(e.data))
   retry=0
   refresh()
  }
  ws.onclose=()=>{
   if(closed)return
   network.connected=false
   refresh()
   timer=window.setTimeout(open,Math.min(10000,500*2**retry++))
  }
 }
 open()
 return ()=>{closed=true;clearTimeout(timer);socket?.close()}
}
