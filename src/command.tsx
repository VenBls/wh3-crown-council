import {useState} from 'react'
import {Flag,Shield,Hand,Radio,ChevronRight,Timer,Check,Swords} from 'lucide-react'
import {useC,Modal,Field,Submit,Empty} from './context'
import {activeRole,policies} from '../shared/model'
export function DutyBar(){
 const {bridge,c,field,run,open,nav,active}=useC()
 const l=bridge.match?bridge.live:null
 const on=l?.active&&l.kind==='battle'&&l.battle?.phase==='conflict'
 const leased=l?.units.filter(u=>u.leased)||[]
 const n=leased.length
 const ready=on&&l.battle?.enemies!==undefined
 const speed=l?.battle?.speed
 if(c.report?.finished)return <div className="dutyBar"><Flag/>本场已结算<div className="grow"/><button className="bare" onClick={()=>nav('议事录')}>战斗详报<ChevronRight/></button></div>
 return <div className="dutyBar">
 <span className="dutyText" title={field?.notice||bridge.reason}><Radio/>{field?policies[field.policy]+' · 授权 '+field.units.length+' 队':!l?'离线复盘':speed===0?'已暂停':on?'实机 '+(speed||1)+' 倍速':'等待交战'}</span>
 <div className="grow"/>
 {!!n&&<span className="dutyCount">接管 {n} 队</span>}
 {!field&&ready&&<button className="bare" onClick={()=>open({kind:'field',room:active})}><Shield/>持续委任</button>}
 {field&&<button className="bare" onClick={()=>open({kind:'field',room:active})}>查看授权</button>}
 {(field||!!n)&&<button className="danger recall" disabled={field?.phase==='stopping'} onClick={()=>run({op:field?'stopField':'recall',session:field?.session||l?.session,room:active?.id})}><Hand/>{field?.phase==='stopping'?'正在收回':'立即收回'}</button>}
 </div>
}
export function FieldForm({request}:{request?:import('../shared/model').FieldRequest}){
 const {c,bridge,field,active:r,run}=useC()
 const l=bridge.match?bridge.live:null
 const adj=c.roles.filter(a=>r?.members.includes(a.id)&&a.kind==='battle'&&a.duty==='副官'&&activeRole(c,a))
 const [selected,set]=useState<string[]>(request?.units||[]),[owner,assign]=useState(request?.owner||adj[0]?.id||''),[accept,consent]=useState(false)
 const [policy,choose]=useState<keyof typeof policies>(request?.policy||'defend')
 const available=(l?.units||[]).filter(u=>u.active&&!u.leased&&!u.auto&&!u.script&&!u.routing)
 const valid=(!request||request.session===l?.session)&&adj.some(a=>a.id===owner)&&selected.every(k=>available.some(u=>u.key===k))
 if(field)return <Modal title="持续指挥中" caption={policies[field.policy]+' · '+field.notice}>
 {field.wings.map(w=><div className="record" key={w.units.join()}><strong>{w.name} · {c.roles.find(a=>a.id===w.owner)?.name}</strong><p>{w.units.map(k=>'#'+k).join('、')}{field.failed.includes(w.units.join())?' · 已停止续令':''}</p></div>)}
 <footer className="formBtns"><button className="danger" onClick={()=>run({op:'stopField',session:field.session},{close:true})}><Hand/>停止并收回本次委任</button></footer></Modal>
 return <Modal title="持续委任副官" caption="只对当前单机场次生效。暂停期间不发新命令。关闭网页后本机服务仍会执行，服务重启或切换场次后失效。" wide>
 {!adj.length?<Empty>先将一位职责为「副官」的战术角色加入会议。</Empty>:<form onSubmit={e=>{e.preventDefault();run({op:'field',session:l?.session,room:r?.id,units:selected,owner,policy,accept},{close:true})}}>
 {request&&<p className={valid?'notice':'warn'}>{valid?'已按聊天指令预选，请核对实际队名和方针。':'原名单已变化，请重新核对并选择可用队伍。'}原定 {request.units.map(k=>'#'+k).join('、')}</p>}
 <div className="pair"><Field label="总负责人"><select value={owner} onChange={e=>assign(e.target.value)}>{adj.map(a=><option value={a.id} key={a.id}>{a.name} · {a.title}</option>)}</select></Field>
 <Field label="指挥方针"><select value={policy} onChange={e=>choose(e.target.value as typeof policy)}>{Object.entries(policies).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></Field></div>
 <div className="note">{policy==='defend'?'以分队首队当时的位置为中心交给游戏 AI 守点。':policy==='engage'?'按各分队所处位置，从当前可见且未溃逃的敌军中选择接敌目标。':'骑兵在较远时沿外侧机动，接近后优先选择附近可见远程部队，其他组就近接敌。'} 已有编组优先，未编组者按兵种与位置临时分组。</div>
 <div className="line wrap"><h3>授权 {selected.length} 队</h3><button type="button" onClick={()=>set(available.map(u=>u.key))}>全选可用</button><button type="button" onClick={()=>set([])}>清空</button>
 {c.groups.map(g=><button type="button" key={g.id} onClick={()=>set(g.units.filter(k=>available.some(u=>u.key===k)))}>{g.name}</button>)}</div>
 <div className="unitGrid">{available.map(u=><label key={u.key} className="line"><input type="checkbox" checked={selected.includes(u.key)} onChange={e=>set(e.target.checked?[...selected,u.key]:selected.filter(k=>k!==u.key))}/>#{u.key} {u.name}</label>)}</div>
 {!valid&&<span className="warn">所选部队有变化，请清空重选。</span>}
 <label className="line"><input required type="checkbox" checked={accept} onChange={e=>consent(e.target.checked)}/>允许本机按方针持续向游戏下令，不再逐条审批。单次接管约 45 秒，到期可续令。随时可以停止。</label>
 <Submit disabled={!accept||!valid||!l?.active||!selected.length}>授权并开始</Submit>
 </form>}</Modal>
}

