import {useEffect,useRef,useState} from 'react'
import {Gauge,ArrowRight,Check,ChevronDown,ChevronRight,ClipboardCheck,Coins,Crown,Feather,Gavel,Landmark,LoaderCircle,MessageCircle,MessagesSquare,MoreHorizontal,PenLine,Plus,ScrollText,Send,Settings2,Square,TrendingUp,UsersRound,X,FilePenLine,BookOpen,RotateCcw,Castle,Map,ShieldCheck,Mail,CalendarDays,Timer,ChevronsRight} from 'lucide-react'
import Stock from './stock'
import {delivery} from '../shared/delivery'
import {currency} from '../shared/resources'
import {realm,court,regime,roomName} from '../shared/realms'
import {interruptedDebate} from '../shared/chat'
import {ChatBox} from './chatbox'
import {DutyBar} from './command'
import {Journal} from './journal'
import {useC,PanelTitle,Empty,Face} from './context'
import {organizationSheet,type Room,type Order,type Role,comma,types,phaseLabel,scopeName,statusText,stages,impact,activeRole,provinces,engineAction,inBattle} from '../shared/model'

export function Hall(){
 const {c,open,active}=useC()
 if(c.depth==='off'||!active||active.mode==='battle')return <div className="panel welcome"><Landmark/><h2>{c.depth==='off'?'政务已关闭':'没有可用的战略会场'}</h2><p>{c.depth==='off'?'保留本战役的会议档案，不会召集官员或发送指令。':'请切换到战役档案，在遭遇战中可进入战术厅。'}</p><button className="gold" onClick={()=>open({kind:c.depth==='off'?'policy':'saves'})}>{c.depth==='off'?'调整建模范围':'切换战役'}</button></div>
 return <div className="columns hall"><Roster/><Conversation key={active.id}/><Ledger/></div>
}
export function Roster({battle=false}:{battle?:boolean}){
 const {c,active:r,choose,open,dm,nav}=useC()
 const meetings=c.rooms.filter(x=>x.turn===c.turn&&(battle?x.mode==='battle':x.mode==='council'||x.mode==='team'))
 const privateRooms=c.rooms.filter(x=>x.mode==='private'&&c.roles.find(a=>a.id===x.members[0])?.kind===(battle?'battle':'strategy'))
 const group=r?.mode==='private'?meetings[0]:r
 const members=group?.members.map(k=>c.roles.find(a=>a.id===k)).filter((a):a is Role=>!!a)||[]
 const other=privateRooms.filter(room=>!members.some(x=>room.members.includes(x.id)))
 const row=(a:Role)=>{
   const chat=privateRooms.find(x=>x.members[0]===a.id)
   return <button className={'person '+(chat&&r?.id===chat.id?'chosen':'')} onClick={()=>chat?choose(chat):dm(a)} key={a.id} title={'与'+a.name+'私聊'}><Face a={a} size={43}/><span><strong>{a.name}</strong><small>{a.archived?'已离任':a.scope==='待命'?'待命':a.title}</small></span>
   {chat?.unread?<em className="badge">{chat.unread}</em>:<MessageCircle/>}</button>
 }
 return <aside className="panel roster stack">
 <PanelTitle title={battle?'战术会场':court(c.race).meet} icon={<MessagesSquare/>} actions={<button title="召集新会议" aria-label="召集新会议" className="icon add" onClick={()=>open({kind:'room',mode:battle?'battle':'team'})}><Plus/></button>}/>
 <div className="scroll">
 <div className="meetings">{meetings.map(m=><button className={r?.id===m.id?'chosen':''} key={m.id} onClick={()=>choose(m)}>
 {m.mode==='council'?<Landmark/>:<UsersRound/>}<span>{roomName(c.race,m)}</span>{m.unread&&m.id!==r?.id?<em className="badge">{m.unread}</em>:<ChevronRight/>}</button>)}</div>
 <div className="sepLabel">列席成员 <b>{members.length}</b><div className="grow"/><button title="调整出席人员" className="bare" onClick={()=>group&&open({kind:'room',room:group})}><Settings2/></button></div>
 {members.map(row)}
 {!!other.length&&<div className="sepLabel">其他私聊</div>}
 {other.map(room=>c.roles.find(x=>x.id===room.members[0])!).filter(Boolean).map(row)}
 </div>
 <button className="footLink" onClick={()=>nav('角色库')}><UsersRound/>全部角色与私聊<ChevronRight/></button>
 </aside>
}
export function Conversation(){
 const {active:r,c,run,open,busy,stop,stream,choose,bridge,field}=useC()
 const [limit,more]=useState(60)
 const list=useRef<HTMLDivElement>(null),pin=useRef(true)
 const draft=stream&&stream.room===r?.id?stream:undefined
 const messages=r?.messages.slice(-limit)||[]
 const last=messages.at(-1),paused=r?interruptedDebate(r,c.turn):undefined
 if(draft&&r){
   const mine=draft.ack||(draft.text?{id:draft.client,role:'chair',body:draft.text,at:draft.at,turn:c.turn,source:'发送中'}:undefined)
   if(mine&&!messages.some(m=>m.id===mine.id||m.client===draft.client))messages.push(mine)
   for(const line of draft.lines){
     const person=c.roles.find(a=>a.id===line.role)
     if(!person)continue
     messages.push({id:'draft-'+line.role,role:line.role,body:line.body,at:draft.at,turn:c.turn,name:person.name,title:person.title,avatar:person.avatar,portrait:person.portrait,source:line===draft.lines.at(-1)?'正在发言':'等待本轮结束'})
   }
 }
 useEffect(()=>{pin.current=true},[r?.id,draft?.client])
 useEffect(()=>{const pane=list.current;if(pane&&pin.current)pane.scrollTop=pane.scrollHeight},[messages.at(-1)?.id,draft?.lines,busy,r?.stage])
 if(!r)return null
 const priv=r.mode==='private'
 const members=r.members.map(k=>c.roles.find(a=>a.id===k)).filter((a):a is Role=>!!a&&!a.archived&&(!a.legend||activeRole(c,a)))
 const closed=r.stage==='休会'||!members.length
 const responding=draft?.lines.at(-1)?.role||draft?.speakers[0]
 const next=members.find(a=>a.id===responding)
 const ordinal=Math.max(draft?.seat||1,draft?.lines.length||0)
 const following=draft&&members.find(a=>a.id===draft.speakers[ordinal])
 const other=c.rooms.find(x=>x.mode===(members[0]?.kind==='battle'?'battle':'council'))
 return <section className="panel conversation stack">
 <div className="conHeader">
 <div><span className="over">{priv?'私密会谈':roomName(c.race,r)}<b>·</b>{priv?'仅双方可见':(members.length+1)+' 人在席'}</span>
 <h2>{priv?(members[0]?.name||r.title)+' · '+(members[0]?.title||'历史记录'):r.topic}</h2></div>
 <div className="grow"/>{r.messages.some(m=>m.calls?.length)&&<button className="icon" title="本会场模型用量" aria-label="查看会场用量" onClick={()=>open({kind:'usage',key:r.id})}><Gauge/></button>}{priv?<button className="bare keyBtn" onClick={()=>other&&choose(other)}>回到会议<ChevronRight/></button>:<>
 <button className="icon" disabled={closed} title="修改议题与席次" aria-label="修改议题与席次" onClick={()=>open({kind:'room',room:r})}><PenLine/></button>
 {r.mode==='battle'?<button className="outline keyBtn" onClick={()=>open({kind:(c.battle?.version||0)>=4?'sight':'journal'})}><Map/>{(c.battle?.version||0)>=4?'态势图':'战斗日志'}</button>:<button className="outline keyBtn" onClick={()=>open({kind:'brief'})}><ScrollText/>回合简报</button>}</>}
 </div>
 {r.mode==='battle'&&c.source==='encounter'?<DutyBar/>:!priv&&<div className="stages">{stages.map((s,i)=><button key={s} className={(s===r.stage?'now':i<stages.indexOf(r.stage)?'past':'')} onClick={()=>run({op:'stage',stage:s})} disabled={!!busy||r.turn!==c.turn} title={'切换到'+s}><i/>{s}</button>)}</div>}
 <div className="scroll talk" ref={list} aria-live="polite" onScroll={e=>{const t=e.currentTarget;pin.current=t.scrollHeight-t.clientHeight-t.scrollTop<85}}>
 {(r.messages.length>limit)&&<button className="bare seeMore" onClick={()=>more(limit+60)}>更早的记录</button>}
 {!messages.length&&<Empty><Feather/><h3>{priv?'开始私聊':'请主席主持会议'}</h3><p>{priv?'这段对话单独保存，其他角色不会收到。':'可以点名发言，也可以请全体依次汇报。'}</p></Empty>}
 {messages.map((m,i)=>{
   const receipt=m.role==='chair'&&m.stance==='回执',me=m.role==='chair'&&!receipt,a=c.roles.find(x=>x.id===m.role)
   return <div key={m.id}>
   {(i===0||messages[i-1]?.turn!==m.turn)&&<div className="divider"><i/>{m.turn?'第 '+m.turn+' 回合':'本场'} · {priv?'私聊记录':r.mode==='council'?realm(c.race).assembly:phaseLabel[r.mode]}<i/></div>}
   {receipt?<div className="gameReceipt"><ClipboardCheck/><span><strong>{m.source}</strong>　{m.body}</span></div>:<article className={'speech '+(me?'me':'')}><button title={me?realm(c.race).leader:'查看角色卡'} className="bare" disabled={me||!a} onClick={()=>a&&open({kind:'profile',role:a})}>{me?<span className="chair"><Crown/></span>:<Face a={m} size={48}/>}</button>
   <div><div className="who"><strong>{me?'我':m.name||a?.name}</strong>{!me&&<span className={'rank tone'+(m.avatar??0)}>{m.title}</span>}<time title={m.source}>{new Date(m.at).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false})}</time></div>
   <div className={'body'+(m.id==='draft-'+draft?.lines.at(-1)?.role?' receiving':'')} title={m.source}>{m.body}</div>
   {me&&m.id===draft?.client&&!draft.ack&&<small className="callReceipt">发送中</small>}
   {me&&m.client&&m.id!==draft?.client&&<small className="callReceipt" title={m.recipientNames?.join('、')}>
     {[m.client===draft?.client?'已送达':'',m.debate?'逐席辩论 · 只讨论':m.discuss?'只讨论':'',!priv&&m.recipientNames?.length?'请 '+m.recipientNames.slice(0,3).join('、')+(m.recipientNames.length>3?' 等 '+m.recipientNames.length+' 人':'')+' 回应':''].filter(Boolean).join(' · ')}
   </small>}
   {m.request&&r.mode==='battle'&&bridge.match&&!field&&m.request.session===bridge.live?.session&&bridge.live.active&&c.battle?.phase==='conflict'&&<button className="outline requestField" disabled={!!busy} onClick={()=>open({kind:'field',room:r,request:m.request})}>核对并授权 {m.request.units.length} 队<ChevronRight/></button>}
   {m.stance&&!['主持','财政汇报','召集','裁决'].includes(m.stance)&&<small className="stance">◇ {m.stance} · {m.source}</small>}
   </div></article>}</div>
 })}
 {draft&&<div className="thinking" role="status"><LoaderCircle className="spin"/>{draft.status||((next?.name||'与会者')+(draft.lines.length?' 正在发言':' 正在整理意见'))}
 {draft.speakers.length>1&&<small>{ordinal} / {draft.speakers.length}</small>}
 {following&&<small className="nextUp">下一位 · {following.name}</small>}
 <button onClick={stop} className="bare"><Square/>停止</button></div>}
 {!busy&&!closed&&paused?<div className="retrySpeech"><small>逐席辩论暂停，已保留 {paused.replies.length} 席。继续需 {paused.remaining.length} 次请求。</small>
   <button onClick={()=>run({op:'say',room:r.id,retry:paused.question.id,requests:paused.remaining.length})}><RotateCcw/>接着辩论</button></div>:
   !busy&&!closed&&!last?.debate&&last?.role==='chair'&&last.recipients?.length&&last.turn===c.turn?<div className="retrySpeech"><small>消息已送达，本轮未收到完整回复。</small><button onClick={()=>run({op:'say',room:r.id,retry:last.id})}><RotateCcw/>重新请求回复</button></div>:null}
 </div>
 {closed?<div className="resume"><BookOpen/>本次会谈已结束{r.turn===c.turn&&members.length>0&&<button onClick={()=>run({op:'stage',stage:'讨论'})}>复会</button>}</div>:<ChatBox key={r.id} r={r} members={members}/>}
 </section>
}

export function Card({o,full=false}:{o:Order,full?:boolean}){
 const {c,open,run,busy,bridge,choose}=useC()
 const org=organizationSheet(o.slate),meeting=o.slate?.actions.find(a=>a.kind==='meeting')
 const called=meeting&&c.rooms.find(x=>x.id===meeting.key)
 const a=c.roles.find(x=>x.id===o.owner)
 const prior=c.roles.find(x=>x.id===o.prior)
 const real=c.source!=='demo'&&engineAction(o.type)
 const actionable=['pending','passed'].includes(o.status)
 const l=bridge.live
 const blocked=bridge.match&&l?.kind==='campaign'&&(l.capture||l.notice||l.control?.state==='blocked'||l.encounters?.some(x=>x.stage!=='closed'))
 const ok=!real||bridge.match&&l?.active&&l.turn===o.turn&&(!o.session||o.session===l.session)&&!blocked
 const session=bridge.live?.session||''
 const effect=impact(c,o),status=statusText[o.status]
 const r=c.rooms.find(x=>x.id===o.room)
 const action=real?delivery(o,bridge.match?l??undefined:undefined):undefined
 const [allowed,allow]=useState<string>()
 const scope=action?.permit
 const canProceed=!scope||allowed===scope
 useEffect(()=>{allow(undefined)},[scope,ok,o.id])
 const approve=()=>{
    if(!canProceed)return
    allow(undefined)
    return run({op:o.status==='passed'?'issue':'decide',order:o.id,pass:true,execute:true,session,panelPermit:scope})
 }
 return <div className={'card '+(actionable?'paper':'')+' '+o.status}>
 <div className="line"><span className="over">{org?'组织方案':types[o.type]} · {real?'写入游戏':c.source==='demo'&&['invest','guard','tax'].includes(o.type)?'本地推演':'议会事务'}</span><div className="grow"/><span className="state">{status}</span></div>
 <h3>{o.type==='staff'&&!org?'人事任免 · ':''}{o.title}</h3>
 <p>{effect}</p>
   {o.slate&&<button className="seeSlate" onClick={()=>open({kind:'slate',key:o.id})}>{org?'查看组织方案':'查看整份任免单'}</button>}
   {called&&<button className="seeSlate" onClick={()=>choose(called)}>进入专题会 · {called.title}</button>}
   {o.slate&&<details className="staffSheet">
    <summary>{org?'核对办理内容':'核对任免清单'} · {o.slate.rows.length} 项</summary>
    <div className="scroll" tabIndex={0} aria-label={org?'组织安排明细':'任免明细'}>
     {o.slate.rows.map((row,i)=><div className="slateRow" key={i}>
      {row.avatar!==undefined?<Face idx={row.avatar} portrait={row.portrait} size={32}/>:<Landmark/>}
      <div><strong>{row.title}</strong><small>{row.detail}</small></div>
     </div>)}
    </div>
   </details>}
 {o.candidate&&<div className="candidate"><Face a={o.candidate} size={38}/><small>{prior?'接替'+prior.name+'，前任待命。':''}{o.candidate.dept?'从'+o.candidate.title+'调任。':'新提名。'}{o.candidate.voice}</small></div>}
 {o.type!=='staff'&&o.detail&&effect!==o.detail&&(full||o.type!=='reserve'&&!o.steward)&&<small style={{whiteSpace:'pre-line'}}>{o.detail}</small>}
 <div className="byline">{o.owner==='chair'?<><Crown/>{realm(c.race).leader}</>:<><Face a={a} size={23}/>{a?.name} · {a?.title}</>}<div className="grow"/>{o.turn?'第 '+o.turn+' 回合':'本场'}</div>
 {o.forwardedBy&&<small>由{c.roles.find(x=>x.id===o.forwardedBy)?.name||'秘书'}转办 · 回执送回原私聊</small>}
 {o.delegated&&<small>秘书代批</small>}
 {o.result&&<p className="result">{o.result}</p>}
 {actionable&&<>
 {action&&<div className={'delivery '+action.mode}>
   <strong>{action.label}</strong><span>{action.explain}</span>
   {scope&&<label><input type="checkbox" checked={allowed===scope} disabled={!ok||!!busy} onChange={e=>allow(e.target.checked?scope:undefined)}/>{action.mode==='button'?'仅允许本次点击兵牌':'仅允许本次切换游戏界面'}</label>}
 </div>}
 {real&&(!ok||full||o.type==='tax')&&<small className={ok?'notice':'warn'}>{ok?'批准后立即执行，以实机回读为准。':blocked?'请先处理当前战斗或游戏提示。':o.session&&l&&o.session!==l.session?'本案针对其他场次，请重拟。':bridge.reason}</small>}
 <div className="approve">
 <button className="gold" disabled={!!busy||!ok||!canProceed||c.depth==='off'} onClick={approve}><Check/>{o.status==='passed'?'执行':real?'批准并执行':'批准办理'}</button>
 {o.status==='pending'&&<button disabled={!!busy} onClick={()=>run({op:'decide',order:o.id,pass:false})}><X/>驳回</button>}
 </div>{o.status==='pending'&&<button disabled={!!busy} className="bare return" onClick={()=>open({kind:'return',order:o})}><RotateCcw/>批示并退回修改</button>}</>}
 {o.status==='returned'&&r&&o.turn===c.turn&&!c.orders.some(x=>x.revisionOf===o.id)&&<div className="line">{!o.slate&&<button onClick={()=>open({kind:'draft',draft:o,room:r,order:o})}>亲自改稿</button>}<button disabled={!!busy||r.stage==='休会'} className="gold" onClick={()=>run({op:'say',room:o.room,revisionOf:o.id,speaker:r.members.includes(o.owner)?o.owner:'',text:'请按我的批示重拟「'+o.title+'」并重新申请。原案为'+effect+'。批示为'+o.comment})}>请重拟</button></div>}
 </div>
}
export function Ledger({battle=false}:{battle?:boolean}){
 const {c,open,nav,active:r,run}=useC()
 const visible=c.orders.filter(x=>x.turn===c.turn&&(r?.mode==='private'?x.room===r.id:c.rooms.find(m=>m.id===x.room)?.mode!=='private'&&(battle?x.room===r?.id:!inBattle(x.type))))
 const needs=(o:Order)=>['pending','passed','sent'].includes(o.status)
 const pending=visible.filter(needs)
 const latest=visible.filter(x=>!needs(x)).slice(0,2)
 return <aside className={'stack ledger '+(battle?'battleLedger '+(pending.length?'hasPending':''):'')}>
 {!battle&&<section className="panel figures">
 <PanelTitle title={court(c.race).vault} icon={<Coins/>} actions={<button className="bare" onClick={()=>open({kind:'finance'})}>财政报表<ChevronRight/></button>}/>
 <div className="values">
 <div><small>{currency(c.race)}余额</small><strong><Coins/>{comma(c.gold)}</strong></div><i/><div><small>预计净收入</small><strong className={(c.income||0)>0?'rising':(c.income||0)<0?'falling':''}><TrendingUp/>{(c.income||0)>0?'+':''}{comma(c.income)}</strong></div>
 </div>
 <Stock c={c}/>
 <button className="bare territory" onClick={()=>nav('行政院')}>{regime(c)==='mobile'?<><ShieldCheck/>{c.armyCount??'—'} 军团 <b>·</b><Castle/>{c.towns.length} 据点</>:<><Map/>{provinces(c).length||'—'} 行省 <b>·</b><Castle/>{c.towns.length} 城镇</>}<div className="grow"/><ChevronRight/></button>
 </section>}
 {battle&&<Journal/>}
 <section className="panel stack votes">
 <PanelTitle title={battle?'指令审批':court(c.race).box} icon={<ClipboardCheck/>} count={pending.length} actions={<button title="新拟政务卡" aria-label="新拟政务卡" className="icon add" onClick={()=>open({kind:'draft',room:r})}><Plus/></button>}/>
 <div className="scroll ticketList">
 {pending.length===0&&<div className="done"><ShieldCheck/>暂无待裁决事项</div>}
 {pending.map(x=><Card o={x} key={x.id}/>)}
 {!!latest.length&&<div className="sepLabel">最近办理</div>}
 {latest.slice(0,battle?1:2).map(o=><Card o={o} key={o.id}/>)}
 </div>
 <button className="footLink" onClick={()=>nav('议事录')}><ScrollText/>全部提案与回执<ChevronRight/></button>
 </section>
 </aside>
}
