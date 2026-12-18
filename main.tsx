import {useEffect,useReducer,useState} from 'react'
import {createRoot} from 'react-dom/client'
import Leaderboard,{MiniBoard} from './Leaderboard'
import {Zap,Square,Trophy,Activity,CircleHelp,Globe2,Timer,Pause,Play,Shield,Scan,Radio,TowerControl,X,Crosshair,RotateCcw} from 'lucide-react'
import '@fontsource-variable/manrope/index.css'
import './style.css'
import World from './World'
import {DeathNotice,Inspector} from './Inspector'
import type {Unit} from './game'
import {state,step,players,me,home,label,nodeName,attackers,command,cores,rogue,multiplayer,network,connect,respawn,names,enemy,active,stopAttack,boost,boostLeft,boostWait,incomingDamage,ticksLeft} from './game'
const clock=(s:number)=>new Date(s*1000).toISOString().slice(11,19)
function Duel({target}:{target:Unit}){
 const mine=ticksLeft(me),theirs=ticksLeft(target)
 const status=mine===Infinity?'Без ответа':mine===theirs?'Равный бой':mine>theirs?'Вы впереди':'Вы уступаете'
 return <div className="duel" title="Шкала показывает оставшиеся HP. Прогноз учитывает всех нападающих и время действия бустов.">
  <div className="line"><strong>Вы · {me.hp}</strong><span>{status}</span><strong>{target.hp} · Цель</strong></div>
  <div className="split"><div style={{width:100*me.hp/(me.hp+target.hp)+'%'}}/></div>
 </div>
}
function App(){
 const [,refresh]=useReducer(x=>x+1,0)
 const [board,setBoard]=useState(false)
 const [selectedID,setSelected]=useState<number>()
 const select=(u?:Unit)=>setSelected(u?.id)
 const selected=[...cores,...players].find(u=>u.id===selectedID)
 useEffect(()=>{const esc=(e:KeyboardEvent)=>{if(e.key==='Escape'){setSelected(undefined);show(false);setBoard(false)}};window.addEventListener('keydown',esc);return()=>window.removeEventListener('keydown',esc)},[])
 const [speed,rate]=useState(1),[paused,pause]=useState(false),[help,show]=useState(false)
 const alive=cores.filter(c=>c.hp)
 const remaining=multiplayer?1:alive.length>1?86400-state.tick:0
 const running=multiplayer?Number(network.connected):paused||help||remaining<=0?0:speed
 useEffect(()=>{if(multiplayer)return connect(refresh)},[])
 useEffect(()=>{if(multiplayer||!running)return
 const id=setInterval(()=>{step();refresh()},1000/running)
 return()=>clearInterval(id)},[running])
 const target=me.target,independent=rogue(me)
 const incoming=incomingDamage(me)
 const remainingBoost=boostLeft(me),waitBoost=boostWait(me)
 const humans=players.filter(p=>p.human&&p.online)
 const rivals=humans.filter(p=>p!==me).sort((a,b)=>Number(b.target===me)-Number(a.target===me))
 if(multiplayer&&!network.ready)return <div className="shade"><article><h2>Подключение к миру…</h2><p>Ожидаем ответ игрового сервера. Подключение повторяется автоматически.</p><a href="?demo">Открыть автономную демоверсию</a></article></div>
 return <><header>
 <strong className="brand"><svg width="35" height="36" viewBox="0 0 36 36" fill="none" stroke="currentColor" strokeWidth="4"><path d="M4 26V10L18 2l14 8v16l-14 8-7-4V15l14 8V8"/></svg>NODE<span>WAR</span></strong>
 <div className="stats">
 <div><Globe2/>{cores.filter(x=>x.hp).length} <small>стран</small></div>
 <div><Radio/>{players.filter(x=>x.hp).length.toLocaleString('ru')} <small>нод</small></div>
 <div title="Время матча"><Timer/>{clock(state.tick)}</div></div>
 <nav>{multiplayer?<b className="connection"><i/>{network.connected?'Онлайн · '+humans.length:'Переподключение…'}</b>:<><i/> <small>Симуляция</small>
 <button title="Скорость симуляции" onClick={()=>rate(speed===1?2:speed===2?5:1)}>{speed}×</button>
 <button title={paused?'Продолжить':'Пауза'} onClick={()=>pause(!paused)}>{paused?<Play/>:<Pause/>}</button></>}
 <button className="cup" title="Рейтинг урона" aria-label="Рейтинг урона" onClick={()=>setBoard(true)}><Trophy/><span>Рейтинг</span></button>
 <button title="Правила" onClick={()=>show(true)}><CircleHelp/></button></nav>
 </header>
 <main>
 <World select={select} selected={selected} speed={running}/>
 {selected&&<Inspector unit={selected} select={select} refresh={refresh}/>}
 {!me.hp&&<DeathNotice refresh={refresh}/>}
 <MiniBoard open={()=>setBoard(true)}/>
 <aside><span>Свои</span><span>Враги</span><span>Независимые</span><span>Сервер</span><span>Защита</span></aside>
 {multiplayer&&<a className="geo-credit" href="https://db-ip.com" target="_blank" rel="noopener noreferrer">IP Geolocation by DB-IP</a>}
 <section className={'panel'+(incoming?' danger':'')}>
 {multiplayer&&<div className="rivals">
 {rivals.length===0?<small>Других игроков в сети пока нет</small>:rivals.map(p=><button key={p.id} disabled={!me.hp||!enemy(p)||!network.connected} onClick={()=>command(p)}>
 <span>{p.target===me?'⚠ ':''}{label(p)}</span><span>{p.hp} HP · {!p.hp?'Выбыл':!active(p)?'Защита':!enemy(p)?'Свой':p===target?'Цель':'Атака'}</span>
 </button>)}</div>}
 <div className="line"><b title={`Моя нода #${me.id}`}><Scan/>{me.name??nodeName(me.id)}</b><em>{independent?'Независимая':names[me.team]}</em></div>
 <div className="vitals">
 <div className="line"><strong>{me.hp} / 100 HP</strong><b>{!me.hp?'Отключена':incoming?'Под атакой · −'+incoming+' HP/с':target?'В бою':me.hp<100?'Защита · +1 HP/с':'Под защитой'}</b></div>
 <div role="meter" aria-label="Здоровье ноды" aria-valuenow={me.hp} aria-valuemin={0} aria-valuemax={100}><div style={{width:me.hp+'%'}}/></div>
 </div>
 <div className="line target"><b><Crosshair/>{target?label(target):state.defend?'На страже':'Выберите цель'}</b><small>{target?target.hp.toLocaleString('ru')+' HP':''}</small></div>
 {target&&!target.core&&me.hp>0&&<Duel target={target}/>}
 <div className="line numbers"><span>Урон <strong>{state.damage}</strong></span><span>Уничтожено <strong>{state.kills}</strong></span></div>
 <div className="combat-actions">
 {!me.hp?<button disabled={me.revive>state.tick} onClick={()=>{respawn();refresh()}}>Возродиться {Math.max(0,me.revive-state.tick)||''}</button>:
 target||state.defend?<button className="stop" onClick={()=>{stopAttack();refresh()}}><Square fill="currentColor"/>{target?'Остановить атаку':'Отключить автозащиту'}</button>:
 !independent?<button onClick={()=>{command();refresh()}}><Shield/>Автозащита сервера · {attackers().length}</button>:<small>Выберите вражескую ноду</small>}
 {me.hp>0&&<button className={'boost'+(remainingBoost?' boosted':'')} title="Двойной урон на 5 секунд. Перезарядка 30 секунд" disabled={!!waitBoost||!target||multiplayer&&!network.connected} onClick={()=>{boost();refresh()}}>
 <Zap/>{remainingBoost?'×2 · '+remainingBoost+'с':waitBoost?clock(waitBoost).slice(3):'Буст ×2'}</button>}
 </div>
 </section>
 <section className="feed"><b><Activity/> События</b>{state.events.slice(0,3).map((e,i)=><div key={i}><time>{clock(e.time)}</time><i className={e.kind}/>{e.msg}</div>)}</section>
 <button className="server" onClick={()=>select(home)}><TowerControl/>Сервер · {names[me.team]} <strong>{home.hp.toLocaleString('ru')} HP</strong></button>
 </main>
 {board&&<Leaderboard close={()=>setBoard(false)}/>}
 {(help||!remaining)&&<div className="shade" onClick={()=>show(false)}><article onClick={e=>e.stopPropagation()}>
 {remaining>0&&<button onClick={()=>show(false)}><X/></button>}<h2>{remaining?'Как играть':alive.length===1?'Победитель — '+label(alive[0]):'Симуляция завершена'}</h2>
 <p>Кубок открывает топ-10 нод и стран по урону за раунд. Можно исключить ботов из обоих списков.</p>
 <p>Вы — белая точка с голубым кольцом. Нажмите на страну или точку и подтвердите атаку в карточке. Сервер теряет 1 HP в секунду. Атака продолжается автоматически.</p>
 <p>Яркие точки атакуют, пустые кольца под защитой. Урон по ноде составляет 5 HP/с. Остановите атаку, чтобы сбросить нападающих и восстанавливать 1 HP/с. Автозащита сама отвечает на атаки. Во время ответа ваша нода уязвима.</p>
 <p>Буст удваивает урон на 5 секунд, затем перезаряжается 30 секунд. В дуэли бирюзовая часть шкалы показывает вашу долю общих HP, красная — долю цели. Прогноз учитывает всех нападающих и оставшееся время бустов.</p>
 <p>Боты реагируют через 1–4 секунды, могут отступить или ответить и тоже используют буст. Они охотятся на другие ноды и добивают ослабленные серверы. Последний удар по серверу тоже засчитывается как убийство. Затемнённые страны уже выбыли.</p>
 <p>После гибели ноды можно вернуться через 60 секунд. Если сервер пал, независимые ноды могут атаковать только игроков.</p>
 {multiplayer?<p>Все участники играют на одной карте. Игроки в сети показаны в списке над вашей нодой. Нажмите на соперника, чтобы атаковать. Остальные точки — боты или отключившиеся игроки. После выхода нода остаётся в мире до 6 часов. При смене страны IP обновите страницу. Имя и личный урон сохранятся, новый урон пойдёт новой стране.</p>:<>
 <p>Локальная демоверсия. Все участники, кроме вас, — боты. Координаты условные. Перезагрузка сбрасывает мир.</p>
 <button onClick={()=>location.reload()}><RotateCcw/>Начать заново</button></>}
 </article></div>}
 </>
}
createRoot(document.getElementById('root')!).render(<App/>)
