import {useEffect,useReducer,useState} from 'react'
import {createRoot} from 'react-dom/client'
import {Activity,CircleHelp,Globe2,Timer,Pause,Play,Shield,Scan,Radio,TowerControl,X,Crosshair,RotateCcw} from 'lucide-react'
import '@fontsource-variable/manrope/index.css'
import './style.css'
import World from './World'
import {state,step,players,me,home,label,attackers,command,cores,rogue} from './game'
const clock=(s:number)=>new Date(s*1000).toISOString().slice(11,19)
function App(){
 const [,refresh]=useReducer(x=>x+1,0)
 const [speed,rate]=useState(1),[paused,pause]=useState(false),[help,show]=useState(false)
 const alive=cores.filter(c=>c.hp)
 const remaining=alive.length>1?86400-state.tick:0
 const running=paused||help||remaining<=0?0:speed
 useEffect(()=>{if(!running)return
 const id=setInterval(()=>{step();refresh()},1000/running)
 return()=>clearInterval(id)},[running])
 const target=me.target,independent=rogue(me)
 return <><header>
 <strong className="brand"><svg width="35" height="36" viewBox="0 0 36 36" fill="none" stroke="currentColor" strokeWidth="4"><path d="M4 26V10L18 2l14 8v16l-14 8-7-4V15l14 8V8"/></svg>NODE<span>WAR</span></strong>
 <div className="stats">
 <div><Globe2/>{cores.filter(x=>x.hp).length} <small>стран</small></div>
 <div><Radio/>{players.filter(x=>x.hp).length.toLocaleString('ru')} <small>нод</small></div>
 <div title="Время матча"><Timer/>{clock(state.tick)}</div></div>
 <nav><i/> <small>Симуляция</small>
 <button title="Скорость симуляции" onClick={()=>rate(speed===1?2:speed===2?5:1)}>{speed}×</button>
 <button title={paused?'Продолжить':'Пауза'} onClick={()=>pause(!paused)}>{paused?<Play/>:<Pause/>}</button>
 <button title="Правила" onClick={()=>show(true)}><CircleHelp/></button></nav>
 </header>
 <main>
 <World refresh={refresh} speed={running}/>
 <aside><span>Свои</span><span>Враги</span><span>Независимые</span><span>Сервер</span></aside>
 <section className="panel">
 <div className="line"><b><Scan/> Моя нода <small>#{me.id}</small></b><em>{independent?'Независимая':'Россия'}</em></div>
 <div className="line hp"><strong>{me.hp} <small>/ 100 HP</small></strong><div><div style={{width:me.hp+'%'}}/></div></div>
 <div className="line target"><b><Crosshair/>{target?label(target):state.defend?'На страже':'Выберите цель'}</b><small>{target?target.hp.toLocaleString('ru')+' HP':''}</small></div>
 <div className="line numbers"><span>Урон <strong>{state.damage}</strong></span><span>Уничтожено <strong>{state.kills}</strong></span></div>
 {!me.hp?<button disabled={me.revive>state.tick} onClick={()=>{me.hp=100;command();refresh()}}>Возродиться {Math.max(0,me.revive-state.tick)||''}</button>:
 !independent?<button onClick={()=>{command();refresh()}}><Shield/>{state.defend?'Защищаю сервер':'Защищать сервер'} · {attackers().length}</button>:<small>Выберите вражескую ноду</small>}
 </section>
 <section className="feed"><b><Activity/> События</b>{state.events.slice(0,3).map((e,i)=><div key={i}><time>{clock(e.time)}</time><i className={e.kind}/>{e.msg}</div>)}</section>
 <div className="server"><TowerControl/>Сервер России <strong>{home.hp.toLocaleString('ru')} HP</strong></div>
 </main>
 {(help||!remaining)&&<div className="shade" onClick={()=>show(false)}><article onClick={e=>e.stopPropagation()}>
 {remaining>0&&<button onClick={()=>show(false)}><X/></button>}<h2>{remaining?'Как играть':alive.length===1?'Победитель — '+label(alive[0]):'Симуляция завершена'}</h2>
 <p>Вы — белая точка с голубым кольцом. Нажмите на страну или её сервер, чтобы наносить 1 урон в секунду. Атака продолжается автоматически.</p>
 <p>Выберите красную точку для атаки на игрока (5 HP/с). Кнопка защиты сама находит нападающих на вас или ваш сервер. Чтобы сменить режим, выберите новую цель.</p>
 <p>После гибели ноды можно вернуться через 60 секунд. Если сервер пал, независимые ноды могут атаковать только игроков.</p>
 <p>Локальная демоверсия. Все участники, кроме вас, — боты. Координаты условные. Перезагрузка сбрасывает мир.</p>
 <button onClick={()=>location.reload()}><RotateCcw/>Начать заново</button>
 </article></div>}
 </>
}
createRoot(document.getElementById('root')!).render(<App/>)
