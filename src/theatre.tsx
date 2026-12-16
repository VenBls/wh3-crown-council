import {useEffect,useRef,useState} from 'react'
import {Castle,ChevronRight,Flag,MapPin,ScrollText,Swords,Shield,Check,ChevronUp,ChevronDown} from 'lucide-react'
import {activeRole,battleSteps,seedDraft,type Force,type Hostile} from '../shared/model'
import {useC} from './context'
import {Deliberation,Envoy} from './ruling'
import {encounterSummary} from '../shared/chronicle'

export function ArmyDispatch({army}:{army:Force}){
 const {c,bridge,run,busy,choose,open}=useC()
 const [target,pick]=useState(''),[point,change]=useState(''),[action,set]=useState<'assault'|'march'>('assault')
 if(c.source!=='live'||army.snapshot||army.x==null||army.y==null)return null
 const l=bridge.live
 const meeting=c.rooms.find(r=>r.turn===c.turn&&r.mode==='council'&&r.stage!=='休会')||c.rooms.find(r=>r.turn===c.turn&&r.mode==='team'&&r.stage!=='休会')
 const commission=c.commissions.find(a=>a.key===army.key&&a.until==null)
 const owner=c.roles.find(a=>activeRole(c,a)&&a.id===commission?.who&&a.duty==='将军')||c.roles.find(a=>activeRole(c,a)&&a.duty==='军事')
 const dist=(h:Hostile)=>Math.hypot(h.x-army.x!,h.y-army.y!)
 const enemies=(c.hostiles||[]).slice().sort((a,b)=>dist(a)-dist(b))
 const foe=enemies.find(h=>h.key===target)||(!target?enemies[0]:undefined)
 const dest=action==='assault'?foe?.key:point.trim().replace('，',',').replace(/\s/g,'')
 const ready=bridge.match&&l?.kind==='campaign'&&l.turn===c.turn&&l.active&&!l.notice&&!l.encounters?.some(x=>x.stage!=='closed')&&l.control&&l.control.state!=='blocked'&&(army.movement||0)>0
 const propose=async()=>{
   if(!meeting||!owner||!dest||!ready)return
   const draft={...seedDraft(action,owner.id,'军团调令',action==='assault'?'接战后另请裁定战斗方式。':'按游戏寻路行军，遇阻停下。'),units:[army.key],target:dest}
   if(await run({op:'draft',room:meeting.id,draft}))choose(meeting)
 }
 return <div className="dispatch">
   <div className="line wrap"><MapPin/>大地图 ({army.x}, {army.y})　行动力 {army.movement==null?'待核':Math.round(army.movement)+'%'}<div className="grow"/>
   <button className={action==='assault'?'chosen':''} onClick={()=>set('assault')}><Swords/>进攻</button><button className={action==='march'?'chosen':''} onClick={()=>set('march')}><Flag/>行军</button></div>
   <div className="line wrap">
   {action==='assault'?<select aria-label="可见交战目标" value={foe?.key||''} onChange={e=>pick(e.target.value)}>
   {!foe&&<option value="">{enemies.length?'重新选择目标':'没有可见的交战军团'}</option>}
   {enemies.map(h=><option key={h.key} value={h.key}>{h.name} #{h.key} · ({h.x}, {h.y}) · 直线 {Math.round(dist(h))}</option>)}</select>
   :<input aria-label="大地图坐标" value={point} onChange={e=>change(e.target.value)} placeholder="目的地 X, Y"/>}
   <button className="gold" disabled={!!busy||!ready||!dest||!meeting||!owner} onClick={propose}><ScrollText/>拟军令</button></div>
   {!!c.targets?.length&&meeting&&owner&&<div className="line wrap"><Castle/>可见敌方城镇
    {c.targets.map(t=><button key={t.key} disabled={!!busy||!ready} onClick={()=>open({kind:'draft',room:meeting,draft:{...seedDraft('siege',owner.id,'进攻 '+t.name,'按本回合行动力与寻路结果执行。接战后另请裁定。'),target:t.key,units:[army.key]}})}>{t.name} · {t.faction} ({t.x}, {t.y})</button>)}</div>}
   {!meeting?<button onClick={()=>open({kind:'room',mode:'team'})}>召集军务会议</button>:<small>{!ready?(l?.notice||l?.control?.state==='blocked'?'请先处理游戏提示。':bridge.match?'等待有行动力的玩家回合。':bridge.reason):!owner?'请先任命军事主管。':owner.name+' 呈请批准。'+(action==='assault'?'仅列可见且已交战的派系，直线距离不代表可达。':'仅适用于空地，行程以实际寻路为准。')}</small>}
 </div>
}


function returned(c:import('../shared/model').Campaign,l:import('../shared/model').Live){
 if(c.source!=='encounter'||!c.parent||!c.origin||l.kind!=='campaign'||l.faction!==c.faction||l.turn!==c.origin.turn)return false
 const {id,attacker,defender}=c.origin
 return l.encounters?.some(x=>x.id===id||(l.token.startsWith('ccsave'+id.slice(0,id.lastIndexOf('-'))+'-')&&x.mode==='real'&&x.attacker===attacker&&x.defender===defender))
}
export function GameDesk({dialog}:{dialog:boolean}){
 const {c,bridge,run,busy,notify,field}=useC(),l=bridge.live
 const [fold,hide]=useState(''),[proposal,pick]=useState('')
 const follow=useRef(''),last=useRef('')
 // Only follow transitions we witnessed from this exact live session. Opening a
 // historical record deliberately is always respected, even during another battle.
 useEffect(()=>{
   if(last.current!==c.id){last.current=c.id;follow.current=''}
   if(!l||c.depth==='off')return
   if(bridge.match){follow.current=l.session;return}
   if(dialog||busy||!c.session||follow.current!==c.session)return
   const enter=c.source==='live'&&l.kind==='battle'&&l.origin&&l.active&&c.encounters?.some(x=>x.id===l.origin!.id&&x.stage==='pending')
   const exit=returned(c,l)
   if(!enter&&!exit)return
   follow.current=''
   run({op:'follow',session:l.session,encounter:enter?l.origin!.id:c.origin!.id}).then(r=>{if(r)notify(enter?'已随本场战斗转入战术厅，部队仍由你指挥。':'已返回原战役。')})
 },[l?.session,l?.seq,c.id,c.rev,busy,dialog])
 if(dialog||c.depth==='off')return null
 if(!bridge.match&&l&&returned(c,l))
    return <button className="liveLink" onClick={()=>run({op:'choose',id:c.parent})}>返回本次战役<ChevronRight/></button>
 if(bridge.match&&l?.kind==='battle'&&c.source==='encounter'&&c.parent&&c.origin&&l.origin?.id===c.origin.id&&!l.unlinked&&l.battle?.step){
   const step=l.battle.step,title=battleSteps[step],key=l.session+'-'+step
   const held=field||l.units.some(u=>u.leased)
   const sent=c.orders.find(o=>o.type==='battleStep'&&o.target===step&&o.status!=='failed')
   if(fold===key)return <button className="liveLink" onClick={()=>hide('')}><ChevronUp/>{title}</button>
   return <aside className="gameDesk panel" aria-label={title}>
    <div className="line"><Flag/><h3>{step==='start'?'部署就绪':step==='finish'?'胜负已定':'战报已生成'}</h3><div className="grow"/><button className="icon" aria-label="暂时收起" onClick={()=>hide(key)}><ChevronDown/></button></div>
    {sent?<small>{sent.result}</small>:held?<p>请等部队交还后再继续。{field?'副官正在停止续令。':'可以在战术厅收回委任。'}</p>:proposal===key?<><p>{step==='start'?'按当前阵形开战。开始后可委任副官。':step==='finish'?'按当前战况结算，停止追击。':'离开战场，返回本次战役核对处置与战损。'}</p>
    <div className="line wrap"><button className="gold" disabled={!!busy||c.orders.some(o=>o.status==='sent')} onClick={()=>run({op:'battleStep',step,session:l.session,encounter:l.origin!.id,confirm:true})}><Check/>确认{title}</button><button onClick={()=>pick('')}>返回</button></div></>:<button className="gold" onClick={()=>pick(key)}>{title}</button>}
   </aside>
 }
 if(!l||!bridge.match||l.kind!=='campaign'||c.source!=='live'||c.turn!==l.turn)return null
 if(l.visit){
   const {name,id}=l.visit,key='visit-'+id,title='外交来访'+(name?' · '+name:'')
   if(fold===key)return <button className="liveLink" onClick={()=>hide('')}><ChevronUp/>{title}</button>
   return <aside className="gameDesk panel" aria-label="外交来访">
    <div className="line"><Flag/><h3>{title}</h3><div className="grow"/><button className="icon" aria-label="暂时收起" onClick={()=>hide(key)}><ChevronDown/></button></div>
    <Envoy key={id} visit={l.visit} locked={!!busy||c.orders.some(o=>o.status==='sent')} fold={()=>hide(key)}/>
   </aside>
 }
 const site=l.capture
 if(site){
   const name=site.name,key='占领-'+site.id+'-'+site.option
   const report=l.encounters?.find(e=>e.id===site.id)
   if(site.review&&report){
     const viewed=c.orders.find(o=>o.type==='cityResult'&&o.target===site.id&&o.status!=='failed')
     return <aside className="gameDesk panel" aria-label="城战战损">
       <div className="line"><Shield/><h3>战后呈报 · {name}</h3></div>
       <p>{encounterSummary(report)}</p>
       {viewed?<p>{viewed.result}</p>:<><small>仅确认伤亡。城镇处置需另行批示。</small>
       <button className="gold" disabled={!!busy||c.orders.some(o=>o.status==='sent')} onClick={()=>run({op:'cityResult',session:l.session,encounter:site.id,region:site.region,confirm:true})}>确认战损，查看处置</button></>}
     </aside>
   }
   const confirmed=c.orders.find(o=>o.type==='occupy'&&o.target===site.id&&o.status!=='failed')
   return <aside className="gameDesk panel" aria-label="城镇处置">
    <div className="line"><Castle/><h3>城镇处置 · {name}</h3></div>
    {confirmed?<p>{confirmed.result}</p>:!site.option?<p>尚未核实普通占领选项，请在游戏中裁定。</p>:proposal===key?<><p>按游戏原有规则占领{name}，待领土名册更新后再任命官员。</p>
    <div className="line wrap"><button className="gold" disabled={!!busy||c.orders.some(o=>o.status==='sent')} onClick={()=>run({op:'occupy',session:l.session,encounter:site.id,region:site.region,option:site.option,confirm:true})}>确认占领</button><button onClick={()=>pick('')}>返回</button></div></>:<button className="gold" onClick={()=>pick(key)}>占领{name}</button>}
   </aside>
 }
 const e=l.encounters?.find(x=>x.stage!=='closed'),n=l.notice
 if(!e&&!n)return null
 const key=e?e.id+'-'+e.stage:'notice-'+n!.id
 const title=e?(e.stage==='post'?'战后呈报':'军情急报')+' · '+(e.city?e.city+' · ':'')+e.opponent:n!.title
 if(fold===key)return <button className="liveLink" onClick={()=>hide('')}><ChevronUp/>{n?.kind==='dilemma'?'待裁决 · ':''}{title}</button>
 const locked=!!busy||c.orders.some(o=>o.status==='sent')
 const choose=(choice:string)=>run({op:'battleChoice',choice:choice==='resolve'||choice==='fight'?choice:'prize',option:choice,session:l.session,encounter:e!.id,confirm:true})
 const choices=e?.stage==='post'?e.options||[]:e?[...(e.auto?[{key:'resolve',name:'自动结算'}]:[]),...(e.manual?[{key:'fight',name:'进入实时战斗'}]:[])]:[]
 const selected=choices.find(x=>key+':'+x.key===proposal)
 const submitted=e&&c.orders.find(o=>o.target===e.id&&(e.stage==='post'?o.type==='prize':['resolve','fight'].includes(o.type))&&o.status!=='failed')
 return <aside className="gameDesk panel" aria-label={title}>
   <div className="line">{e?<Shield/>:<ScrollText/>}<h3>{title}</h3><div className="grow"/><button className="icon" aria-label="暂时收起" onClick={()=>hide(key)}><ChevronDown/></button></div>
   {e?<><p>{e.side==='attack'?'我方进攻':'我方防守'} · 军团 #{e.attackForce} 对阵 #{e.defendForce}</p>
   {e.stage==='post'&&<p>{encounterSummary(e)}</p>}
   {submitted?<small>{submitted.result||'等待游戏回读'}</small>:selected?<><p>{selected.key==='fight'?'载入战场并切换到战术厅。':selected.key==='resolve'?'由游戏计算伤亡，跳过实时战斗。':'按游戏当前选项执行战后处置。'}</p>
   <div className="line wrap"><button className="gold" disabled={locked} onClick={()=>choose(selected.key)}><Check/>确认{selected.name}</button><button onClick={()=>pick('')}>返回</button></div></>:choices.length?<div className="line wrap">{choices.map(x=><button key={x.key} disabled={locked} onClick={()=>pick(key+':'+x.key)}>{x.name}</button>)}</div>:<small>等待战况更新。若没有可核对的选项，请在游戏中处理。</small>}</>
   :n?.kind==='dilemma'?<Deliberation key={n.id} notice={n} locked={locked} close={()=>hide(key)}/>:n&&<>{!!n.text&&<p>{n.text}</p>}{n.ready?<button className="gold" disabled={locked} onClick={()=>run({op:'notice',notice:n.id,session:l.session,confirm:true})}>{n.kind==='advice'?'收起顾问':n.kind==='tutorial'?'已读，收起教学':'查收通知'}</button>:<small>请在游戏中处理此事件，自动推进已暂停。</small>}</>}
 </aside>
}
