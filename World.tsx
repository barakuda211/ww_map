import {useEffect,useRef,useState} from 'react'
import {DeckGL} from '@deck.gl/react'
import {OrthographicView,type Color} from '@deck.gl/core'
import {SolidPolygonLayer,PathLayer,ScatterplotLayer} from '@deck.gl/layers'
import {Focus,Plus,Minus,LocateFixed} from 'lucide-react'
import {land,players,bots,me,home,cores,coreOf,rogue,enemy,label,command,state,type Unit} from './game'
const view=new OrthographicView({id:'world'})
const fit=()=>Math.log2(Math.min(innerWidth/365,(innerHeight-132)/181))
const initial=()=>({target:[3,-18,0] as [number,number,number],zoom:fit()})
const green:Color=[39,242,174],red:Color=[255,79,98],purple:Color=[178,117,255]
const tint=(d:Unit)=>rogue(d)?purple:d.team===me.team?green:red
const main='RU US BR CA MX AU DE ZA EG IN JP CN AR ID TR GB ES NG IR KZ SA KR'.split(' ')
const outline=land.map(l=>l.polygon.filter(([x])=>Math.abs(x)<180)).filter(p=>p.length>1)
const borders=new PathLayer({id:'borders',data:outline,getPath:p=>p,getColor:[64,107,143,175],getWidth:1,widthUnits:'pixels'})
const zones=()=>new SolidPolygonLayer({id:'world-land',data:land,updateTriggers:{getFillColor:me.team},getPolygon:d=>d.polygon,getFillColor:d=>d.code==='RU'?[18,68,70]:[21,43,65],pickable:true})
function beams(canvas:HTMLCanvasElement,v:ReturnType<typeof initial>,speed:number){
 const ctx=canvas.getContext('2d')!
 let frame=0,prev=performance.now(),time=state.tick
 const w=canvas.clientWidth,h=canvas.clientHeight,k=2**v.zoom,r=Math.min(devicePixelRatio,2)
 canvas.width=w*r;canvas.height=h*r;ctx.scale(r,r)
 const xy=(u:Unit)=>[(u.pos[0]-v.target[0])*k+w/2,(u.pos[1]-v.target[1])*k+h/2]
 function draw(now:number){
  time+=(now-prev)*speed/1000;prev=now
  ctx.clearRect(0,0,w,h)
  const focus=me.target
  const lines=bots.filter((b,i)=>b.hp&&b.target?.hp&&(b.human||b.target===home||b.target===me||i%Math.max(1,Math.floor(148/Math.min(k,5)*2))===0))
  if(me.hp&&focus?.hp)lines.push(me)
  for(const b of lines){
   const t=b.target!,[x,y]=xy(b),[a,c]=xy(t),len=Math.hypot(a-x,c-y)
   if(len<5||Math.min(x,a)>w||Math.max(x,a)<0||Math.min(y,c)>h+200||Math.max(y,c)<0)continue
   const own=b===me,col=own?'#59efff':b.team===me.team?'#38efaf':rogue(b)?'#bb77ff':'#ff5169'
   const mx=(x+a)/2,my=(y+c)/2-Math.min(len*.29,115)
   ctx.strokeStyle=col;ctx.lineWidth=own?2:1.15;ctx.globalAlpha=own?.98:t===home?.68:.48
   ctx.beginPath();ctx.moveTo(x,y);ctx.quadraticCurveTo(mx,my,a,c);ctx.stroke()
   const f=(time*.39+b.id*.317)%1
   ctx.globalAlpha=1
   for(let j=0;j<12;j++){
    const u=f-j*.006
    if(u<0)break
    ctx.fillStyle=j===0?'white':col;ctx.globalAlpha=1-j/12
    ctx.beginPath();ctx.arc(x+(a-x)*u,(1-u)**2*y+2*(1-u)*u*my+u*u*c,own?2.6:1.7,0,Math.PI*2);ctx.fill()
   }
  }
  ctx.globalAlpha=1
  if(me.hp){
   const [x,y]=xy(me)
   ctx.strokeStyle='#66f2ff';ctx.lineWidth=1.5
   ctx.beginPath();ctx.arc(x,y,11+time%1*4,0,7);ctx.stroke()
   ctx.fillStyle='#73f4ff';ctx.fillRect(x-19,y-40,38,19)
   ctx.fillStyle='#061320';ctx.font='bold 11px Arial';ctx.textAlign='center';ctx.fillText('ВЫ',x,y-26)
  }
  frame=requestAnimationFrame(draw)
 }
 draw(prev)
 return ()=>cancelAnimationFrame(frame)
}
export default function World({speed,refresh}:{speed:number,refresh:()=>void}){
 const [v,set]=useState(initial),canvas=useRef<HTMLCanvasElement>(null)
 useEffect(()=>{const resize=()=>set(initial());window.addEventListener('resize',resize);return()=>window.removeEventListener('resize',resize)},[])
 useEffect(()=>beams(canvas.current!,v,speed),[v,speed])
 const zoom=(n:number)=>set({...v,zoom:Math.min(fit()+6,Math.max(fit()-.5,v.zoom+n))})
 const live=players.filter(p=>p.hp)
 const servers=cores.filter(c=>c.hp&&(main.includes(c.team)||v.zoom>fit()+2||c===me.target))
 const dots=(id:string,data:Unit[],radius:number,opacity:number,stroke=false)=>new ScatterplotLayer<Unit>({
  id,data,getPosition:d=>d.pos,getRadius:d=>d===me?radius*1.6:radius,radiusUnits:'pixels',
  getFillColor:d=>stroke?[5,17,31]:d===me?[255,255,255]:tint(d),
  stroked:stroke,getLineColor:d=>d===me.target?[115,241,255]:[255,208,110],getLineWidth:1.7,lineWidthUnits:'pixels',opacity,pickable:opacity===1
 })
 const resolve=(o:any):Unit|undefined=>o?.code?coreOf.get(o.code):o
 return <>
 <DeckGL views={view} viewState={{...v,minZoom:fit()-.5,maxZoom:fit()+6}} controller={{doubleClickZoom:false}}
 onViewStateChange={({viewState:s})=>set({zoom:s.zoom as number,target:s.target as [number,number,number]})}
 layers={[zones(),borders,dots('halo',live,v.zoom>fit()+1?5:3.4,.065),dots('nodes',live,v.zoom>fit()+1?2.7:1.55,1),dots('rings',servers,6.2,1,true),dots('centers',servers,2.6,1),dots('humans',live.filter(u=>u.human&&u!==me),5,1),dots('me',me.hp?[me]:[],3,1)]}
 pickingRadius={2} getCursor={({isHovering,isDragging})=>isDragging?'grabbing':isHovering?'pointer':'grab'}
 getTooltip={({object})=>{const u=resolve(object);return u?{text:(u.human?'Игрок ':u.id>0?'Нода ':'')+label(u)+'  ·  '+u.hp+' HP'+(enemy(u)?'  ·  Атаковать':u===home?'  ·  Защищать':''),style:{backgroundColor:'#091824',color:'#e4faff',fontSize:'13px',border:'1px solid #33516b',borderRadius:'6px'}}:null}}
 onClick={({object})=>{const u=resolve(object);if(u===home&&!rogue(me))command();else if(u&&enemy(u))command(u);refresh()}}/>
 <canvas className="beams" ref={canvas}/>
 <div className="tools">
 <button title="Приблизить" onClick={()=>zoom(.65)}><Plus/></button>
 <button title="Отдалить" onClick={()=>zoom(-.65)}><Minus/></button>
 <button title="Весь мир" onClick={()=>set(initial())}><Focus/></button>
 <button title="Моя нода" onClick={()=>set({target:[...me.pos,0],zoom:fit()+1.8})}><LocateFixed/></button>
 </div></>
}
