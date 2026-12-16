import {lazy,Suspense,useCallback,useEffect,useRef,useState} from 'react'
import {createRoot} from 'react-dom/client'
import {MessagesSquare,Landmark,Swords,ContactRound,ScrollText,ChevronDown,Settings2,FolderOpen,Radio,BookOpen,CircleHelp,Crown,PlugZap,ChevronRight,X,WifiOff,Coins,Castle,TrendingUp,Clock3,LoaderCircle} from 'lucide-react'
import {type AppState,type Room,type Role,comma,sourceNames} from '../shared/model'
import {Council,type Context,type Tab,type Dialog,type Result} from './context'
import {realm,artwork} from '../shared/realms'
import {Crest,palette} from './crest'
import {Hall,Ledger} from './hall'
import './legends.css'
import {GameDesk} from './theatre'
import {Steward,StewardButton} from './steward'
import './style.css'
import './campaign.css'
import {appendEvent,type Transcript,type ChatDraft} from '../shared/chat'
import {streamChat} from './chat'
import {useOutbox} from './outbox'
import './chat.css'
import './realms.css'
const Administration=lazy(()=>import('./work').then(m=>({default:m.Administration})))
const People=lazy(()=>import('./work').then(m=>({default:m.People})))
const Tactics=lazy(()=>import('./work').then(m=>({default:m.Tactics})))
const Archive=lazy(()=>import('./work').then(m=>({default:m.Archive})))
const Dialogs=lazy(()=>import('./forms').then(m=>({default:m.Dialogs})))
const loadStage={
   sent:'已发送，等待主菜单确认',selecting:'正在游戏列表中核对存档，请勿切换选择',loading:'游戏正在读档，等待战役数据',
   unavailable:'游戏列表中没有找到唯一匹配的存档，请核对名称、回合与时间',incompatible:'游戏标记该档不可用，已停止载入。请检查版本与模组',
   version:'游戏提示此档由旧版本创建。载入后可能出现异常，建议另存新档。',cancelled:'已取消读档。换档请先在游戏中返回主菜单。',
   matched:'存档核对通过',refused:'主菜单拒绝读档，请核对当前游戏状态',unknown:'读档未获确认，请查看游戏。不会自动重试',
   mismatch:'实机与请求不符，已停止连接',unlinked:'缺少唯一存档标记，请核对后手动连接当前实机'
}
const tabs=[['议事厅',MessagesSquare],['行政院',Landmark],['战术厅',Swords],['角色库',ContactRound],['议事录',ScrollText]] as const
type State=AppState&{csrf:string}
export async function req<T>(url:string,opt?:RequestInit):Promise<T>{
 const r=await fetch(url,opt)
 if(!r.headers.get('Content-Type')?.includes('json'))throw Error('本地议会服务不可用')
 const data=await r.json();if(!r.ok)throw Error(data.error);return data
}
function App(){
 const [state,setState]=useState<State>()
 const [tab,setTab]=useState<Tab>('议事厅'),[selected,setSelected]=useState('')
 const [dialog,open]=useState<Dialog|null>(null)
 const [toast,setToast]=useState(''),[busy,setBusy]=useState('')
 const [stream,setStream]=useState<Transcript>()
 const [ticket,track]=useState('')
 const [reportParent,rememberBook]=useState<string>()
 const drafts=useRef(new Map<string,ChatDraft>())
 const pending=useRef<AbortController|null>(null),timer=useRef<number>(0),version=useRef(0)
 const notify=useCallback((s:string)=>{setToast(s);clearTimeout(timer.current);timer.current=window.setTimeout(()=>setToast(''),4400)},[])
 const lastTurn=useRef<{id:string,turn:number}|null>(null)
 const load=useCallback(async(id='',init=false)=>{
   const v=++version.current
   const s=await req<State>('/api/state'+(id?'?id='+id:''))
   if(version.current!==v)return
   if(init){setSelected('');setTab(s.c.source==='encounter'?'战术厅':'议事厅')}
   if(!init&&lastTurn.current?.id===s.c.id&&lastTurn.current.turn<s.c.turn){
     setSelected('');open(null);notify('实机已进入第 '+s.c.turn+' 回合，财政与议程已更新')
   }
   lastTurn.current={id:s.c.id,turn:s.c.turn}
   setState(s)
   return s
 },[])
 useEffect(()=>{
   const nonce=location.hash.match(/^#game=(\d+-\d+-\d+)$/)?.[1]
   if(!nonce){load('',true).catch(e=>notify(e.message));return}
   history.replaceState(null,'',location.pathname)
   async function enter(){
     const token=await req<{csrf:string}>('/api/state')
     const target=await req<{kind:string,id:string,session:string}>('/api/entry',{method:'POST',
       headers:{'X-Council':token.csrf,'Content-Type':'application/json'},body:JSON.stringify({nonce})})
     const s=await load(target.id,true)
     if(target.kind==='frontend'){open({kind:'saves',mode:'game'});return}
     if(!s?.bridge.match||s.bridge.live?.session!==target.session)throw Error('实机已切换，请重新选择当前战役')
     notify(target.kind==='battle'?'已连接本场战术厅，部队仍由原指挥方控制':'已接回'+s.c.name+' · 第 '+s.c.turn+' 回合')
   }
   enter().catch(async e=>{await load('',true).catch(()=>{});open({kind:'saves'});notify(e.message)})
 },[])
 const c=state?.c,bridge=state?.bridge
 const active=c?.rooms.find(x=>x.id===selected)||c?.rooms.find(x=>x.mode===(c.source==='encounter'?'battle':'council'))
 useEffect(()=>{
  if(!c||busy&&!(busy==='say'&&c.source==='encounter'))return
  let active=true
  const task=setInterval(async()=>{
   try{
    const v=version.current
    const res=await req<{rev:number,field?:State['field'],telemetry?:number,service:string,bridge:State['bridge']}>('/api/pulse?id='+c.id)
    if(!active||version.current!==v)return
    if(state?.csrf.slice(0,10)!==res.service||res.rev!==c.rev||res.telemetry!==c.telemetry)await load(c.id)
    else setState(prev=>prev&&prev.c.id===c.id?{...prev,bridge:res.bridge,field:res.field}:prev)
   }catch{if(active)setState(s=>s?{...s,bridge:{...s.bridge,match:false,connected:false,live:null,reason:'服务离线，请重新启动'}}:s)}
  },1250)
  return ()=>{active=false;clearInterval(task)}
 },[c?.id,c?.rev,c?.telemetry,busy,state?.csrf])
 useEffect(()=>{const key=(e:KeyboardEvent)=>{if(e.key==='Escape')open(null)};window.addEventListener('keydown',key);return ()=>window.removeEventListener('keydown',key)},[])
 const run:Context['run']=async(d,opts={})=>{
   const urgent=d.op==='recall'||d.op==='stopField'
   if(urgent&&busy==='say'){outbox.hold();pending.current?.abort();setStream(undefined)}
   if(!state||pending.current&&!urgent){notify('正在办理上一项请求，可先停止发言');return}
   const chat=d.op==='say'||d.op==='stewardStep'&&d.action==='consult',client=chat?crypto.randomUUID():undefined,room=String(d.room||active?.id||'')
   const ctrl=new AbortController();pending.current=ctrl;setBusy(chat?'say':String(d.op))
   let delivered=false
   try{
    const init={method:'POST',signal:ctrl.signal,headers:{'X-Council':state.csrf,'Content-Type':opts.raw?'application/octet-stream':'application/json'},body:opts.raw||JSON.stringify({id:state.c.id,rev:state.c.rev,room,...d,client})}
    if(client)setStream({id:state.c.id,room,client,text:String(d.text||'').trim(),at:Date.now(),speakers:[],status:'发送中',lines:[]})
    const res=chat?await streamChat(init,e=>{if(e.type==='accepted')delivered=true;setStream(t=>t&&t.client===client?appendEvent(t,e):t)}):await req<Result>(opts.url||'/api/do',init)
    if(['/api/avatar','/api/illustrate'].includes(opts.url||'')||res.candidate)return res
    const switched=res.id!==state.c.id||['attach','choose','manual','file','upload','loadGame','joinLoad'].includes(String(d.op))
    if(switched)track(res.request||'')
    const s=await load(res.id,switched)
    if(chat&&pending.current===ctrl)setStream(undefined)
    if(opts.close||switched)open(null)
    if(res.focus){
      if(opts.compose)prefill(res.focus,opts.compose)
      setSelected(res.focus)
      const r=s?.c.rooms.find(x=>x.id===res.focus)
      setTab(r?.mode==='battle'?'战术厅':'议事厅')
    }
    if(switched)rememberBook(undefined)
    if(d.op==='choose'&&d.view==='report'&&s?.c.source==='encounter'){
       if(state.c.encounters?.some(e=>s.c.origin?.id===(e.origin||e.id)))rememberBook(state.c.id)
       setTab('议事录')
    }
    if(res.hint)notify(res.hint)
    return res
   }catch(err){
    if(pending.current!==ctrl)return
    if(chat)outbox.hold()
    notify(ctrl.signal.aborted?'已停止，已送达的消息会保留':(err as Error).message)
    const latest=await load(state.c.id).catch(()=>undefined)
    if(d.op==='say'&&client&&(delivered||latest?.c.rooms.find(x=>x.id===room)?.messages.some(x=>x.client===client)))return {id:state.c.id}
   }finally{if(pending.current===ctrl){pending.current=null;setStream(undefined);setBusy('')}}
 }
 const outbox=useOutbox(state,active,tab,busy,!!dialog,run,notify)
 const landing=bridge?.menu?.request
 useEffect(()=>{
   if(!ticket||landing?.id!==ticket||landing.stage!=='matched'||busy||dialog||!bridge?.live?.active||c?.source!=='save')return
   track('')
   run({op:'joinLoad',request:ticket})
 },[ticket,landing?.id,landing?.stage,busy,dialog,bridge?.live?.active,c?.source])
 if(!c||!bridge||!state)return <div className="loading">{toast||'正在翻阅议会档案…'}<button onClick={()=>location.reload()}>重新连接</button></div>
 const nav=(t:Tab)=>{setTab(t);if(t==='战术厅'&&active?.mode!=='battle')setSelected(c.rooms.find(x=>x.mode==='battle')?.id||'');if(t==='议事厅'&&active?.mode==='battle')setSelected('')}
 function choose(r:Room,mark=true){setTab(r.mode==='battle'?'战术厅':'议事厅');setSelected(r.id);open(null);if(mark&&r.unread&&!busy)run({op:'seen',room:r.id})}
 function prefill(room:string,prompt:string){
   if(!c)return
   const key=c.id+'|'+room
   if(drafts.current.has(key)){notify('已保留这场私聊的未发草稿，请先处理原文。');return}
   drafts.current.set(key,{text:prompt,speakers:[],discuss:false})
 }
 function dm(a:Role,prompt?:string){
   if(!c)return
   const room=c.rooms.find(r=>r.mode==='private'&&r.members[0]===a.id)
   if(room){if(prompt)prefill(room.id,prompt);choose(room)}
   else run({op:'dm',role:a.id},{close:true,compose:prompt})
 }
 const provider={offline:'本地规则',openai:'OpenAI API',compatible:'兼容 API',codex:'Codex'}[state.settings.provider]
 const ctx:Context={...state,tab,nav,active,choose,open,run,dm,notify,busy,reportParent,outbox,stop:()=>{outbox.hold();pending.current?.abort()},stream:stream?.id===c.id?stream:undefined,drafts:drafts.current}
 const connected=bridge.match&&bridge.live?.active&&c.turn===bridge.live.turn
 const endRequest=c.orders.find(o=>o.type==='endTurn'&&o.turn===c.turn&&o.session===bridge.live?.session&&['sent','confirmed'].includes(o.status))
 const awaitingReceipt=bridge.match&&bridge.live?.kind==='campaign'&&bridge.live.active&&endRequest?.status==='sent'
 const waitingForTurn=bridge.match&&bridge.live?.kind==='campaign'&&(!bridge.live.active||!!endRequest)
 const blocked=bridge.match&&bridge.live?.kind==='campaign'&&
   (!bridge.live.control||bridge.live.control.state==='blocked'||!!bridge.live.capture||!!bridge.live.notice||bridge.live.encounters?.some(e=>e.stage!=='closed'))
 const label=bridge.match&&bridge.live?.visit?'外交来访':awaitingReceipt?'结束回合待确认':waitingForTurn?'回合结算中':bridge.menu?.ready?'主菜单就绪':c.source==='demo'?'本地推演':connected&&c.source!=='save'?'实机同步':bridge.match?'只读同步':bridge.connected?'档案不符 · 只读':'离线规划'
 const needsConnection=c.source==='save'||c.source==='live'&&!bridge.match
 const canResume=!c.multi&&!c.warning&&!bridge.live&&(bridge.menu?.ready||bridge.canBoot)
 const kit=realm(c.race)
 return <Council.Provider value={ctx}><div className="app" data-race={kit.key} data-style={kit.style} style={palette(kit)}>
 <header className="top"><div className="wrapper navbar">
 <button className="brand" onClick={()=>nav('议事厅')}><Crest kit={kit} mini/><span>{kit.assembly}<small>CROWN COUNCIL</small></span></button>
 <nav>{tabs.map(([k,I])=><button key={k} className={tab===k?'current':''} onClick={()=>nav(k)}><I/>{k}</button>)}</nav>
 <div className="utils"><button className="model" onClick={()=>open({kind:'model'})}><i className="dot"/>{provider}<ChevronDown/></button>
 <button className="icon" title="连接与使用说明" aria-label="连接与使用说明" onClick={()=>open({kind:'bridge'})}><CircleHelp/></button>
 <button className="icon" aria-label="议会设置" title="议会设置" onClick={()=>open({kind:'policy'})}><Settings2/></button></div>
 </div></header>
 <div className="hero" style={{backgroundImage:'linear-gradient(90deg,#080e16e8 0%,#0b1422a0 23%,#060c1221 56%,#070d174d 72%,#090f16d1 100%),linear-gradient(0deg,#0b1118bb,transparent 60%),url('+artwork(kit)+')'}}>
 <div className="wrapper heroInside"><Crest kit={kit}/><div className="realm"><span>{c.race} <b>·</b> {c.map}</span>
 <button onClick={()=>open({kind:'saves'})} title="切换战役"><h1>{c.name}</h1><ChevronDown/></button>
 <div className="realmInfo"><button onClick={()=>open({kind:'bridge'})} className={connected?'connected':''} title={bridge.reason}><i className="dot"/>{label}</button><span>{c.origin?'战役内实战':c.source==='live'&&!bridge.match?'实机记录':sourceNames[c.source]}</span></div></div>
 <div className="grow"/><div className="turnBlock"><div>{c.source==='encounter'?(c.origin?'战役会战':'单机遭遇战'):<>第 <strong>{c.turn}</strong> 回合</>}</div>
 <div className="turnBtns">{outbox.held.length>0&&<button className="heldButton" onClick={()=>open({kind:'held'})} aria-label="暂存消息">暂存 {outbox.held.length}</button>}<StewardButton/><button onClick={()=>open({kind:'saves'})}><FolderOpen/>切换存档</button>
 {needsConnection?<button className="advance" disabled={!!busy} onClick={()=>open(canResume?{kind:'saves',mode:'resume'}:bridge.live?{kind:'saves'}:{kind:'bridge'})}>{canResume?'继续战役':bridge.live?'核对实机':'连接说明'}<ChevronRight/></button>:c.source!=='encounter'&&c.depth!=='off'&&<button className="advance" disabled={!!busy||!!waitingForTurn||!!blocked} title={blocked?bridge.live?.notice?.title||'请先处理本回合的强制事项':undefined} onClick={()=>open({kind:'advance'})}>{waitingForTurn?<><LoaderCircle className="spin"/>{awaitingReceipt?'等待游戏确认':'等待我方回合'}</>:<>{['demo','manual'].includes(c.source)?'下一回合':'结束游戏回合'}<ChevronRight/></>}</button>}</div></div></div>
 </div>
 {landing&&<div className="wrapper loadProgress" role="status">
  {['sent','selecting','loading'].includes(landing.stage)&&<LoaderCircle className="spin"/>}
  <span>{landing.file}　{loadStage[landing.stage]}</span>
  <div className="grow"/>{landing.stage==='matched'&&landing.id!==ticket&&<button disabled={!!busy} onClick={()=>run({op:'joinLoad',request:landing.id})}>连接本档</button>}
  {landing.stage==='version'&&<><button disabled={!!busy} onClick={()=>run({op:'decideVersion',request:landing.id,accept:false})}>取消载入</button>
   <button className="gold" disabled={!!busy} onClick={()=>run({op:'decideVersion',request:landing.id,accept:true})}>仅此次继续载入</button></>}
  {landing.stage==='unlinked'&&<button onClick={()=>open({kind:'saves'})}>核对实机</button>}</div>}
 <Steward key={'charter-'+c.id} dialog={dialog?.kind}/>
 <main className="wrapper workspace" key={'desk-'+c.id}>
 <Suspense fallback={<div role="status" className="box">正在打开{tab}…</div>}>
 {tab==='议事厅'?<Hall/>:tab==='行政院'?<Administration/>:tab==='角色库'?<People/>:tab==='战术厅'?<Tactics/>:<Archive key={c.id}/>}
 </Suspense>
 </main>
 {state.field&&(!active||active.mode!=='battle'||tab!=='战术厅')&&!dialog&&<button className="liveLink" onClick={()=>run({op:'stopField',session:state.field?.session})}>停止持续指挥 · 收回 {state.field.units.length} 队</button>}
 {bridge.live?.kind==='battle'&&!bridge.match&&bridge.live.active&&!dialog&&<button className="liveLink" disabled={!!busy} onClick={()=>run({op:'attach'})}><Swords/>进入{bridge.live.battle?.title||'当前战斗'}<ChevronRight/></button>}
 <GameDesk dialog={!!dialog}/>
 {dialog&&dialog.kind!=='steward'&&<Suspense fallback={<div role="status" className="toast">正在打开…</div>}><Dialogs key={dialog.kind+(dialog.key||'')} d={dialog}/></Suspense>}
 {toast&&<button role="status" className="toast" onClick={()=>setToast('')}>{toast}<X/></button>}
 </div></Council.Provider>
}
createRoot(document.getElementById('root')!).render(<App/>)

