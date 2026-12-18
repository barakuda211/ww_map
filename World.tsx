import {useEffect,useRef,useState} from 'react'
import {DeckGL} from '@deck.gl/react'
import {OrthographicView,type Color} from '@deck.gl/core'
import {SolidPolygonLayer,PathLayer,ScatterplotLayer} from '@deck.gl/layers'
import {Focus,Plus,Minus,LocateFixed} from 'lucide-react'
import {land,players,bots,me,home,cores,coreOf,rogue,label,state,active,boostLeft,outages,type Unit} from './game'
const view=new OrthographicView({id:'world'})
const fit=()=>Math.log2(Math.min(innerWidth/365,(innerHeight-132)/181))
const initial=()=>({target:[3,-18,0] as [number,number,number],zoom:fit()})
const green:Color=[39,242,174],red:Color=[255,79,98],purple:Color=[178,117,255]
const tint=(d:Unit)=>rogue(d)?purple:d.team===me.team?green:red
const main='RU US BR CA MX AU DE ZA EG IN JP CN AR ID TR GB ES NG IR KZ SA KR'.split(' ')
const outline=land.map(l=>l.polygon.filter(([x])=>Math.abs(x)<180)).filter(p=>p.length>1)
const borders=new PathLayer({id:'borders',data:outline,getPath:p=>p,getColor:[64,107,143,175],getWidth:1,widthUnits:'pixels'})
const zones=()=>new SolidPolygonLayer({id:'world-land',data:land,updateTriggers:{getFillColor:[me.team,...cores.filter(c=>!c.hp).map(c=>c.id)]},getPolygon:d=>d.polygon,getFillColor:d=>coreOf.get(d.code)?.hp===0?[11,22,34]:d.code===me.team?[18,68,70]:[21,43,65],pickable:true})
function beams(canvas:HTMLCanvasElement,v:ReturnType<typeof initial>,speed:number){
 const ctx=canvas.getContext('2d')!
 let frame=0,prev=performance.now(),time=state.tick
 const w=canvas.clientWidth,h=canvas.clientHeight,k=2**v.zoom,r=Math.min(devicePixelRatio,2)
 canvas.width=w*r;canvas.height=h*r;ctx.scale(r,r)
 const xy=(u:Pick<Unit,"pos">)=>[(u.pos[0]-v.target[0])*k+w/2,(u.pos[1]-v.target[1])*k+h/2]
 const motion=!matchMedia('(prefers-reduced-motion: reduce)').matches
 function draw(now:number){
  time+=(now-prev)*speed/1000;prev=now
  ctx.clearRect(0,0,w,h)
  const focus=me.target
  const lines=bots.filter((b,i)=>b.hp&&b.target?.hp&&(b.human||b.target===home||b.target===me||i%Math.max(1,Math.floor(22/k))===0))
  if(me.hp&&focus?.hp)lines.push(me)
  for(const b of lines){
   const t=b.target!,[x,y]=xy(b),[a,c]=xy(t),len=Math.hypot(a-x,c-y)
   if(len<5||Math.min(x,a)>w||Math.max(x,a)<0||Math.min(y,c)>h+200||Math.max(y,c)<0)continue
   const own=b===me,col=own?'#59efff':b.team===me.team?'#38efaf':rogue(b)?'#bb77ff':'#ff5169'
   const priority=own||t===me||t===home
   const boosted=boostLeft(b)>0
   ctx.save()
   ctx.translate(x,y);ctx.rotate(Math.atan2(c-y,a-x))
   ctx.strokeStyle=col;ctx.globalAlpha=priority?.52:.19
   ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(len,0);ctx.lineWidth=own?2:1;ctx.stroke()
   // Timed bursts of rectangular packets, with no parabolic trail.
   ctx.setLineDash(priority?[8,4,3,4,3,34]:[4,4,2,52])
   ctx.lineDashOffset=-(time*(priority?95:58)+b.id*13)
   ctx.globalAlpha=priority?1:.75;ctx.lineWidth=priority?3:2
   if(boosted){ctx.strokeStyle='#ffda65';ctx.lineWidth+=1}
   ctx.shadowBlur=priority?7:2;ctx.shadowColor=col;ctx.stroke()
   ctx.restore()
  }
  ctx.globalAlpha=1
  for(let i=outages.length-1;i>=0;i--){
   const e=outages[i],t=(now-e.start)/(e.core?1550:880)
   if(t>=1){outages.splice(i,1);continue}
   if(t<0)continue
   const [x,y]=xy(e),size=e.core?48:20
   ctx.save();ctx.translate(x,y)
   ctx.strokeStyle=ctx.fillStyle=e.core?'#ffc763':'#ff657e'
   ctx.globalAlpha=1-t
   ctx.lineWidth=e.core?3:1.6
   if(motion){
    const radius=5+size*(1-(1-t)**3)
    ctx.beginPath();ctx.arc(0,0,radius,0,Math.PI*2);ctx.stroke()
    for(let n=0;n<(e.core?16:8);n++){
     ctx.rotate(Math.PI/(e.core?8:4))
     ctx.fillRect(radius*(.6+n%3*.22),-1,(1-t)*(e.core?9:5),2)
    }
   }
   ctx.beginPath();ctx.moveTo(-5,-5);ctx.lineTo(5,5);ctx.moveTo(-5,5);ctx.lineTo(5,-5);ctx.stroke()
   if(e.core){ctx.font='bold 11px Arial';ctx.textAlign='center';ctx.fillText('СЕРВЕР ОТКЛЮЧЁН',0,-16)}
   ctx.restore()
  }
  // Draw each target once. The player's target sits above nearby health bars.
  const targets=new Set<Unit>()
  for(const p of players)if(p.target&&p.hp&&p.target.hp&&p.target!==me&&p.target!==focus)targets.add(p.target)
  if(focus?.hp)targets.add(focus)
  for(const t of targets){
   const [x,y]=xy(t)
   const primary=t===focus,large=primary||t===home||k>10
   const width=primary?48:large?32:t.core?23:16,height=large?5:3
   const left=Math.round(x-width/2),top=Math.round(y-(t.core?16:12)-height)
   ctx.fillStyle=primary?'#87efff':'#06121e'
   ctx.fillRect(left-1,top-1,width+2,height+2)
   ctx.fillStyle='#28313f';ctx.fillRect(left,top,width,height)
   ctx.fillStyle=t.hp/t.max<=.25?'#ff536b':t.core?'#ffcb65':t.team===me.team?'#41edb7':'#ff8294'
   ctx.fillRect(left,top,Math.max(1,Math.round(width*t.hp/t.max)),height)
   if(primary){
    ctx.fillStyle='#061320';ctx.fillRect(left-6,top-15,width+12,14)
    ctx.fillStyle='#effaff';ctx.font='bold 10px Arial';ctx.textAlign='center'
    ctx.fillText(t.hp.toLocaleString('ru')+' HP',x,top-4)
   }
  }
  if(me.hp){
   const [x,y]=xy(me)
   const hit=bots.some(b=>b.hp&&b.target===me)
   const color=hit?'#ff536b':me.hp<=30?'#ffbf57':'#50efb4'
   ctx.fillStyle='#061320';ctx.fillRect(x-25,y+18,50,7)
   ctx.fillStyle=color;ctx.fillRect(x-24,y+19,48*me.hp/100,5)
   ctx.strokeStyle=hit?color:'#66f2ff';ctx.lineWidth=hit?2.5:1.5
   ctx.beginPath();ctx.arc(x,y,11+time%1*4,0,7);ctx.stroke()
   ctx.fillStyle='#73f4ff';ctx.fillRect(x-19,y-40,38,19)
   ctx.fillStyle='#061320';ctx.font='bold 11px Arial';ctx.textAlign='center';ctx.fillText('ВЫ',x,y-26)
  }
  frame=requestAnimationFrame(draw)
 }
 draw(prev)
 return ()=>cancelAnimationFrame(frame)
}
export default function World({speed,select,selected}:{speed:number,select:(u?:Unit)=>void,selected?:Unit}){
 const [v,set]=useState(initial),canvas=useRef<HTMLCanvasElement>(null)
 useEffect(()=>{const resize=()=>set(initial());window.addEventListener('resize',resize);return()=>window.removeEventListener('resize',resize)},[])
 useEffect(()=>beams(canvas.current!,v,speed),[v,speed])
 const zoom=(n:number)=>set({...v,zoom:Math.min(fit()+6,Math.max(fit()-.5,v.zoom+n))})
 const live=players.filter(p=>p.hp)
 const fighting=live.filter(active),safe=live.filter(p=>!active(p))
 const attacked=new Set(fighting.map(p=>p.target))
 const servers=cores.filter(c=>c.hp&&(attacked.has(c)||main.includes(c.team)||v.zoom>fit()+1.5||c===home||c===me.target||c===selected))
 const dots=(id:string,data:Unit[],radius:number,opacity:number,stroke=false)=>new ScatterplotLayer<Unit>({
  id,data,getPosition:d=>d.pos,getRadius:d=>d===me?radius*1.6:radius,radiusUnits:'pixels',
  getFillColor:d=>stroke?[5,17,31]:d===me?[255,255,255]:tint(d),
  stroked:stroke,getLineColor:d=>!d.core?(d===me?[119,235,255]:tint(d)):d===me.target?[115,241,255]:[255,208,110],getLineWidth:1.7,lineWidthUnits:'pixels',opacity,pickable:opacity===1
 })
 function resolve(x:number,y:number,object?:Unit|{code:string}){
  const k=2**v.zoom,canvasEl=canvas.current!
  const distance=(u:Unit)=>Math.hypot((u.pos[0]-v.target[0])*k+canvasEl.clientWidth/2-x,(u.pos[1]-v.target[1])*k+canvasEl.clientHeight/2-y)
  let best:Unit|undefined,limit=window.matchMedia('(pointer:coarse)').matches?21:13
  for(const u of [...live,...servers]){
   const d=distance(u)
   if(d<limit){best=u;limit=d}
  }
  return best??(object&&'code' in object?coreOf.get(object.code):object)
 }
 return <>
 <DeckGL views={view} viewState={{...v,minZoom:fit()-.5,maxZoom:fit()+6}} controller={{doubleClickZoom:false}}
 onViewStateChange={({viewState:s})=>set({zoom:s.zoom as number,target:s.target as [number,number,number]})}
 layers={[zones(),borders,dots('halo',fighting,9,.12),dots('nodes',fighting,4.5,1),dots('protected',safe,5,1,true),dots('rings',servers,8,1,true),dots('centers',servers,3,1),dots('humans',fighting.filter(u=>u.human&&u!==me),6,1),dots('me',me.hp?[me]:[],3,1,!active(me)),
 new ScatterplotLayer<Unit>({id:'selected',data:selected?.hp?[selected]:[],getPosition:d=>d.pos,getRadius:15,radiusUnits:'pixels',stroked:true,filled:false,getLineColor:selected?.core?[255,206,95]:[120,229,255],getLineWidth:2,lineWidthUnits:'pixels'})]}
 pickingRadius={6} getCursor={({isHovering,isDragging})=>isDragging?'grabbing':isHovering?'pointer':'grab'}
 getTooltip={({x,y,object})=>{const u=resolve(x,y,object);return u?{text:(u.core?'Сервер · ':u.human?'Игрок ':'Бот ')+label(u)+'  ·  '+u.hp+' HP'+(boostLeft(u)?' · Буст ×2':'')+(!u.core&&u.hp?(active(u)?' · Атакует':' · Под защитой'):''),style:{backgroundColor:'#091824',color:'#e4faff',fontSize:'13px',border:'1px solid #33516b',borderRadius:'6px'}}:null}}
 onClick={({x,y,object})=>select(resolve(x,y,object))}/>
 <canvas className="beams" ref={canvas}/>
 <div className="tools">
 <button title="Приблизить" onClick={()=>zoom(.65)}><Plus/></button>
 <button title="Отдалить" onClick={()=>zoom(-.65)}><Minus/></button>
 <button title="Весь мир" onClick={()=>set(initial())}><Focus/></button>
 <button title="Моя нода" onClick={()=>set({target:[...me.pos,0],zoom:fit()+1.8})}><LocateFixed/></button>
 </div></>
}
