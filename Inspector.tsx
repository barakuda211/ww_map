import {Crosshair,Server,Shield,Scan,Skull,X} from 'lucide-react'
import {players,me,home,label,nodeName,command,boostLeft,active,enemy,rogue,names,state,respawn,coreOf,type Unit} from './game'

export function DeathNotice({refresh}:{refresh:()=>void}){
 const wait=Math.max(0,me.revive-state.tick)
 const killer=players.find(p=>p.id===me.killer)
 const revenge=killer&&enemy(killer)
 return <section className="death" role="status">
  <b><Skull/>Нода уничтожена</b>
  {me.killer&&<p>Последний удар · {nodeName(me.killer)} · {names[me.killerTeam!]}</p>}
  {wait>0?<strong>До возрождения · 0{Math.floor(wait/60)}:{String(wait%60).padStart(2,'0')}</strong>:<strong>Возрождение доступно</strong>}
  <div className="line">
   <button disabled={wait>0} onClick={()=>{respawn();refresh()}}>Возродиться</button>
   {me.killer&&<button disabled={wait>0||!revenge} onClick={()=>{respawn(killer);refresh()}}>{revenge?'Отомстить':'Цель недоступна'}</button>}
  </div>
 </section>
}

export function Inspector({unit,select,refresh}:{unit:Unit,select:(unit?:Unit)=>void,refresh:()=>void}){
 const isCore=unit.core
 const inbound=players.filter(p=>p.hp&&p.target?.hp&&p.target.team===unit.team)
 function attack(target?:Unit){
  command(target)
  select()
  refresh()
 }
 function ranking(core:boolean){
  const attackers=inbound.filter(p=>p.target?.core===core)
   .sort((a,b)=>(b.pressure??0)-(a.pressure??0)||a.id-b.id).slice(0,5)
  return <div className="ranking">
   <div className="line"><strong>{core?'Атакуют сервер':'Атакуют ноды'} · Топ-5</strong><small>Урон</small></div>
   {!attackers.length&&<small>Нет активных атак</small>}
   {attackers.map(p=><button key={p.id} onClick={()=>select(p)}>
    <span>{p===me?'Вы':label(p)}</span><strong>{p.pressure??0} ›</strong>
   </button>)}
  </div>
 }
 return <section className={'inspector '+(isCore?'core':'node')} aria-label={isCore?'Сведения о сервере':'Сведения о ноде'}>
  <div className="line">
   <b>{isCore?<Server/>:<Scan/>}{isCore?'СЕРВЕР СТРАНЫ':unit===me?'ВАША НОДА':unit.human?'НОДА ИГРОКА':'НОДА БОТА'}</b>
   <button aria-label="Закрыть" onClick={()=>select()}><X/></button>
  </div>
  <h2>{label(unit)}</h2>
  <div className="line"><strong>{unit.hp.toLocaleString('ru')} / {unit.max.toLocaleString('ru')} HP</strong>
   <small>{!unit.hp?'Отключён':isCore?'Атакуют · '+inbound.filter(p=>p.target===unit).length:unit.human?(unit.online?'Онлайн':'Офлайн'):'Автоматическая'}</small>
  </div>
  <div className="meter"><div style={{width:100*unit.hp/unit.max+'%'}}/></div>
  {enemy(unit)&&<button className="action" disabled={!me.hp} onClick={()=>attack(unit)}><Crosshair/>Атаковать {isCore?'сервер':'ноду'}</button>}
  {unit===home&&!rogue(me)&&<button className="action" disabled={!me.hp} onClick={()=>attack()}><Shield/>Защищать сервер</button>}
  {isCore?<>{ranking(true)}{ranking(false)}<small>Урон с начала текущей атаки. Нажмите на противника, чтобы выбрать его.</small></>:<>
   {unit.hp>0&&boostLeft(unit)>0&&<p>Буст ×2 · {boostLeft(unit)} с</p>}
   {unit.hp>0&&!active(unit)&&<p>Под защитой · {unit.hp<100?'Восстановление +1 HP/с':'Нет активной атаки'}</p>}
   <p>Цель · {unit.target?label(unit.target):'Нет'}</p>
   <button className="owner" onClick={()=>select(coreOf.get(unit.team))}><Server/>Сервер · {names[unit.team]}</button>
  </>}
 </section>
}
