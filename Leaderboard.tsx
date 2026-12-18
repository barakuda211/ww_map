import {useEffect,useRef,useState} from 'react'
import {Trophy,X} from 'lucide-react'
import {bots,cores,home,leaders,me,multiplayer,names,nodeName,type Score,type Unit} from './game'

const points=(n:number)=>n.toLocaleString('ru')
const score=(p:Unit):Score=>({id:p.id,team:p.team,damage:p.damage??0})

const countryScore=(c:Unit,includeBots:boolean)=>({...score(c),damage:(c.damage??0)-(includeBots?0:c.botDamage??0)})
function ranking(countries:boolean,includeBots:boolean){
 const rows=countries?cores.map(c=>countryScore(c,includeBots)):multiplayer?[...leaders]:[score(me)]
 if(!countries&&includeBots)rows.push(...bots.filter(p=>!p.human).map(score))
 return rows.filter(p=>p.damage>0).sort((a,b)=>b.damage-a.damage||a.id-b.id).slice(0,10)
}

export function MiniBoard({open}:{open:()=>void}){
 return <button className="mini-board" onClick={open} aria-label="Открыть полный рейтинг урона">
  <b><Trophy/>Лидеры по урону <span>›</span></b>
  {[false,true].map(countries=>{
   const top=ranking(countries,true).slice(0,3)
   return <span className="mini-group" key={Number(countries)}>
    <small>{countries?'Страны':'Ноды'}</small>
    {!top.length&&<span>Пока нет урона</span>}
    {top.map((p,i)=><span className={p.id===(countries?home.id:me.id)?'own':''} key={p.id}>
     <span>{i+1}</span><span>{countries?names[p.team]:nodeName(p.id)}</span><strong>{points(p.damage)}</strong>
    </span>)}
   </span>
  })}
 </button>
}

export default function Leaderboard({close}:{close:()=>void}){
 const ref=useRef<HTMLDialogElement>(null)
 const [countries,tab]=useState(false)
 const [includeBots,toggle]=useState(true)
 useEffect(()=>{const dialog=ref.current!;dialog.showModal();return()=>dialog.close()},[])
 const top=ranking(countries,includeBots)
 const own=countries?countryScore(home,includeBots):score(me)
 return <dialog ref={ref} className="board" aria-labelledby="board-title" onCancel={close} onClick={e=>{if(e.target===ref.current)close()}}>
  <section>
   <div className="line"><h2 id="board-title"><Trophy/> Рейтинг урона</h2><button aria-label="Закрыть" onClick={close}><X/></button></div>
   <div className="board-tabs">
    <button aria-pressed={!countries} onClick={()=>tab(false)}>Ноды</button>
    <button aria-pressed={countries} onClick={()=>tab(true)}>Страны</button>
   </div>
   <div className="line"><small>Топ-10 за раунд</small><label><input type="checkbox" checked={includeBots} onChange={e=>toggle(e.target.checked)}/>Учитывать ботов</label></div>
   <ol>{top.map((p,i)=><li key={p.id} className={p.id===own.id?'mine':''}>
    <span>{i+1}</span>
    <div>{countries?names[p.team]:nodeName(p.id)}
     {!countries&&<small>{names[p.team]}{p.id===me.id?' · Вы':p.id<4821?' · Бот':''}</small>}
    </div>
    <strong>{points(p.damage)}</strong>
   </li>)}</ol>
   {!top.length&&<p>Пока никто не нанёс урон.</p>}
   <footer className="line"><b>{countries?names[me.team]:nodeName(me.id)} · {countries?'Ваша страна':'Вы'}</b><strong>{points(own.damage)}</strong></footer>
   <small>{countries?'Урон остаётся у страны, за которую играла нода в момент удара.':'Сумма HP, снятых у нод и серверов за этот раунд.'}</small>
  </section>
 </dialog>
}
