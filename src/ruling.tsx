import {useState} from 'react'
import {activeRole,comma,type GameNotice} from '../shared/model'
import {useC} from './context'

export function Deliberation({notice:n,locked,close}:{notice:GameNotice,locked:boolean,close:()=>void}){
 const {c,bridge,choose,run}=useC()
 const l=bridge.live!,options=n.options||[]
 const r=c.rooms.find(x=>x.mode==='council'&&x.turn===c.turn&&x.stage!=='休会')
 const members=r?.members.map(id=>c.roles.find(a=>a.id===id&&activeRole(c,a)&&a.kind==='strategy')!).filter(Boolean)||[]
 const [invited,invite]=useState(()=>members.filter(a=>['外交','内政'].includes(a.duty)).slice(0,2).map(a=>a.id))
 const [review,setReview]=useState(''),[hearing,setHearing]=useState(false)
 const choice=options.find(a=>a.key===review&&a.enabled)
 const pending=c.orders.find(o=>o.type==='ruling'&&o.target===n.id)
 const guests=invited.filter(id=>members.some(a=>a.id===id))
 const discuss=()=>{
   if(!r||!guests.length)return
   const names=options.map((o,i)=>(i+1)+'．'+o.title+(o.enabled?'':'（当前不可代选）')+'　'+(o.effect||'影响待核对')).join('\n')
   const text=('请议「'+n.title+'」。'+(n.text?n.text+'\n':'')+'国库 '+comma(l.gold)+(l.influence!=null?'，影响力 '+l.influence:'')+'。游戏当前列出以下选项。\n'+names+'\n请各自表态，讲清眼前的代价和不同意见，等我裁决。').replaceAll('@','＠')
   choose(r,false);close()
   void run({op:'say',room:r.id,text,discuss:true,speakers:guests})
 }
 return <div className="ruling">
  <small>待你裁决　·　国库 {comma(l.gold)}{l.influence!=null?'　影响力 '+l.influence:''}</small>
  {pending?<p role="status">{pending.result||'已提请游戏确认'}</p>:hearing?<><p>在本回合会议按点名顺序发言。只讨论，暂缓执行。</p>
    <div className="line wrap">{members.map(a=><button key={a.id} aria-pressed={guests.includes(a.id)} onClick={()=>invite(ids=>ids.includes(a.id)?ids.filter(k=>k!==a.id):[...ids,a.id])}>{guests.includes(a.id)?guests.indexOf(a.id)+1+' · ':''}{a.title}</button>)}</div>
    <div className="line wrap"><button className="gold" disabled={locked||!guests.length} onClick={discuss}>请 {guests.length} 人议一议</button><button onClick={()=>setHearing(false)}>返回</button></div></>:choice?<><h4>{choice.title}</h4>
   {!!choice.reason&&choice.reason!==choice.title&&<p>{choice.reason}</p>}
   <p>{choice.effect}</p><small>按游戏当前选项立即办理，不能在议会撤回。</small>
   <div className="line wrap"><button className="gold" disabled={locked} onClick={()=>run({op:'ruling',session:l.session,notice:n.id,option:choice.key,title:choice.title,effect:choice.effect,confirm:true})}>确认裁决</button><button onClick={()=>setReview('')}>返回</button></div></>:<>
    {!!n.text&&n.text!==n.title&&<details><summary>事件缘由</summary><p>{n.text}</p></details>}
    {options.map(o=><button className="branch" disabled={locked||!o.enabled||options.length<2} key={o.key} onClick={()=>setReview(o.key)}>
      <b>{o.title}</b><small>{o.effect||'影响待核对'}{!o.enabled?' · 需在游戏核对':''}</small>
    </button>)}
    {!!members.length&&<button disabled={locked} onClick={()=>setHearing(true)}>征询议会意见</button>}
    <small>选择后还需确认，秘书不会代选。</small>
   </>}
 </div>
}
import type {Visit} from '../shared/model'
export function Envoy({visit:v,locked,fold}:{visit:Visit,locked:boolean,fold:()=>void}){
 const {c,bridge,choose,run}=useC()
 const [review,pick]=useState<'accept'|'decline'|''>('')
 const asked=c.orders.find(o=>o.type==='treaty'&&o.target===v.id)
 const r=c.rooms.find(x=>x.mode==='council'&&x.turn===c.turn&&x.stage!=='休会')
 const council=r?.members.map(id=>c.roles.find(a=>a.id===id&&activeRole(c,a)&&['外交','军事','内政'].includes(a.duty))).filter(a=>!!a)||[]
 const people=council.filter(a=>a.duty==='外交'||a.duty===(v.simple?'军事':'内政')).slice(0,2)
 const side=(terms?:string[])=>terms?.length?terms.join('、'):'未读到条款'
 const ask=()=>{
   if(!r||!people.length)return
   const text=('外交来访。'+(v.name||'对方')+(v.leader?'的'+v.leader:'')+'请求答复。对方要求我方给出 '+side(v.ours)+'，对方愿给 '+side(v.theirs)+'。'+(v.simple?'仅此一项。':'条款可能不完整。')+'只讨论得失，请逐人说清意见，不要代我签约。').replace(/[@＠]/g,'')
   choose(r,false);fold()
   void run({op:'say',room:r.id,text,discuss:true,speakers:people.map(a=>a.id)})
 }
 if(asked)return <p role="status">{asked.result||'答复已递交，等候游戏核实。'}</p>
 return <div className="ruling envoy">
  {v.leader&&<small>来使　{v.leader}</small>}
  <div className="envoyTerms"><div><small>对方要求我方提供</small><b>{side(v.ours)}</b></div><div><small>对方愿意提供</small><b>{side(v.theirs)}</b></div></div>
  {v.simple&&review?<><p>{review==='accept'?'接受':'拒绝'}{v.name}提出的互不侵犯协议。已核实双方各一项，无附带付款。</p>
   <div className="line wrap"><button className="gold" disabled={locked} onClick={()=>run({op:'treaty',visit:v.id,party:v.party,name:v.name,leader:v.leader,term:'nap',session:bridge.live?.session,accept:review==='accept',confirm:true})}>{review==='accept'?'确认接受协议':'确认拒绝协议'}</button><button onClick={()=>pick('')}>返回</button></div></>:
   <>{!v.simple&&<p>请在游戏内核对全部条件并答复。含附加条款或尚未核实的提议只供查阅。</p>}
   <div className="line wrap">
    {v.simple&&<><button className="gold" disabled={locked} onClick={()=>pick('accept')}>接受协议</button><button disabled={locked} onClick={()=>pick('decline')}>拒绝协议</button></>}
    {!!people.length&&<button disabled={locked} onClick={ask}>征询意见 · {people.length} 人</button>}
   </div><small>自动推进已暂停。签约须有游戏确认，秘书不会代签。</small></>}
 </div>
}

