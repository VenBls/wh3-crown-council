import {useEffect,useRef,useState} from 'react'
import {Pause,ScrollText,Timer,ShieldCheck} from 'lucide-react'
import {defaults,mandate,nextStep,type Mandate,type Term} from '../shared/steward'
import {useC,Modal,Field,Submit} from './context'
import {comma,activeRole} from '../shared/model'

function Charter({activate}:{activate:(term:Term)=>void}){
 const {c,bridge,run,open,settings}=useC(),l=bridge.live
 const [start]=useState({turn:c.turn,session:l?.session})
 const [m,set]=useState<Mandate>(()=>({...defaults,personal:c.towns.filter(t=>t.capital).map(t=>t.key)}))
 const update=(change:Partial<Mandate>)=>set({...m,...change})
 const can=bridge.match&&l?.active&&l.kind==='campaign'&&start.session===l.session&&start.turn===c.turn&&l.turn===c.turn&&!l.capture&&!l.encounters?.some(e=>e.stage!=='closed')&&mandate.safeParse(m).success
 const room=c.rooms.find(r=>r.mode==='council'&&r.turn===c.turn)
 const seats=room?.members.flatMap(k=>c.roles.filter(a=>a.id===k&&activeRole(c,a)))||[]
 const people=m.consult||[]
 const channel={codex:'Codex 登录额度',openai:'OpenAI API 额度',compatible:'兼容服务',offline:'本地规则'}[settings.provider]
 return <Modal title="本次战役托管" caption={c.name+' · 第 '+c.turn+' 回合 · 仅本次连接有效'} wide>
 <form className="mandate" onSubmit={async e=>{
    e.preventDefault();if(!can)return
    const res=await run({op:'authorizeSteward',...start,mandate:m,confirm:true})
    if(res?.term){activate(res.term);open(null)}
 }}>
 <fieldset><legend>财政部</legend>
 <label className="line"><input type="checkbox" checked={m.propose} onChange={e=>update({propose:e.target.checked,delegate:m.delegate&&e.target.checked})}/>每回合呈报一项经济建设</label>
 <small>按游戏显示的造价、地块与工期筛选，优先工商业。受围、瘟疫或已交给游戏自动建设的城镇除外。没有合适项目就不呈报。</small>
 <label className="line"><input type="checkbox" disabled={!m.propose} checked={m.delegate} onChange={e=>update({delegate:e.target.checked})}/>允许秘书代批本次新呈报的建设并开工</label>
 {m.delegate&&<>
 <Field label="每回合代批上限（金币）" tip={'同时保留国库底线 '+comma(c.reserve)+'，并遵守财政部预算。'}><input type="number" min="1" max="99999999" required value={m.cap||''} onChange={e=>update({cap:Number(e.target.value)})}/></Field>
 <p>以下城镇由我亲批</p>
 <div className="line wrap myTowns">{c.towns.map(t=><label className="line" key={t.key}><input type="checkbox" checked={m.personal.includes(t.key)} onChange={e=>update({personal:e.target.checked?[...m.personal,t.key]:m.personal.filter(k=>k!==t.key)})}/>{t.name}{t.capital?'（首都）':''}</label>)}</div>
 </>}
 </fieldset>
 <fieldset><legend>秘书处</legend>
 <label className="line"><input type="checkbox" checked={!!m.notices} onChange={e=>update({notices:e.target.checked})}/>代收无需选择的游戏通知，收入编年史</label>
 <small>仅处理游戏明确标记为无需答复的消息。顾问、两难事件、战斗和城镇处置仍由你决定。</small>
 <label className="line"><input type="checkbox" checked={!!m.tutorials} onChange={e=>update({tutorials:e.target.checked})}/>代收「诸国度恩主」教学说明，保留原文</label>
 <small>仅限高等精灵的这条单按钮教学。其他教学留给你在游戏内处理。</small>
 <label className="line"><input type="checkbox" checked={m.advance} onChange={e=>update({advance:e.target.checked,warnings:m.warnings&&e.target.checked})}/>折子办结后自动结束游戏回合</label>
 {m.advance&&<label className="line"><input type="checkbox" checked={m.warnings} onChange={e=>update({warnings:e.target.checked})}/>允许略过游戏的可选提醒，包括领主未移动、未选科技等</label>}
 <Field label={m.advance?'最多自动推进几回合':'授权到第 '+(c.turn+m.turns)+' 回合（从当前回合起）'}><select value={m.turns} onChange={e=>update({turns:Number(e.target.value)})}>{[1,2,3,5,10].map(n=><option value={n} key={n}>{n} 回合 · 至第 {c.turn+n} 回合</option>)}</select></Field>
 </fieldset>
 <fieldset><legend>新回合例会 · 可选</legend>
 <p>进入新的我方回合后，邀请以下成员依次发言</p>
 <div className="line wrap myTowns">{seats.map(a=><label className="line" key={a.id}><input type="checkbox" checked={people.includes(a.id)} onChange={e=>update({consult:e.target.checked?[...people,a.id]:people.filter(k=>k!==a.id)})}/>{a.name} · {a.title}</label>)}</div>
 <small>{people.length?'使用'+channel+'，按勾选顺序共 '+people.length+' 人，每个新回合合并请求一次，至多 '+m.turns+' 次。会议产生的提案由你亲批，中断不重试。':'无人被点名。只生成本地开场简报，不自动请求模型。'}</small>
 </fieldset>
 <div className="note">代批和过回合前有 8 秒倒计时。待裁决事项会暂停办理。进入战斗、断开、切档或满一小时即停止。开启自动推进时，到达指定回合只呈报，不会再代批。仅在本页打开时运行，刷新后须重新授权。军令、战后处置和事件选择始终由你决定。</div>
 {!can&&<small className="warn">请核对当前战役、玩家回合与授权范围。</small>}
 <Submit disabled={!can}>确认本次授权</Submit></form>
 </Modal>
}

export function Steward({dialog}:{dialog?:string}){
 const {c,bridge,busy,run,notify,stop,csrf,outbox}=useC()
 const [term,change]=useState<Term>(),[left,tick]=useState(0)
 const firing=useRef(false),latest=useRef(run)
 latest.current=run
 const plan=term?nextStep(c,bridge.live,term):null
 const paused=!!dialog||!!busy||outbox.waiting||!plan?.key
 const target=plan?.key
 const cancel=()=>{change(undefined);if(firing.current&&busy==='say')stop()}
 useEffect(()=>{
   if(!term)return
   let sent=false
   const release=()=>{
      if(sent)return
      sent=true
      void fetch('/api/do',{method:'POST',keepalive:true,headers:{'X-Council':csrf,'Content-Type':'application/json'},
        body:JSON.stringify({op:'stopSteward',id:term.id,token:term.token})}).catch(()=>{})
   }
   const leave=()=>{release();change(undefined)}
   window.addEventListener('pagehide',leave)
   return ()=>{window.removeEventListener('pagehide',leave);release()}
 },[term,csrf])
 useEffect(()=>{
   if(plan?.type==='stop'&&term){change(undefined);notify(plan.message)}
 },[term,plan?.type])
 useEffect(()=>{
   if(!term||!plan||paused||!target||firing.current){tick(0);return}
   const seconds=plan.type==='propose'?2:plan.type==='notice'?3:8
   const due=Date.now()+seconds*1000
   tick(seconds)
   const timer=setInterval(async()=>{
      const now=Date.now(),rest=Math.ceil((due-now)/1000)
      tick(Math.max(0,rest))
      if(rest>0||firing.current)return
      clearInterval(timer)
      if(now>due+4500){change(undefined);notify('网页暂停时间过长，本次授权已停止');return}
      firing.current=true
      try{
        const res=await latest.current({op:'stewardStep',action:plan.type,token:term.token,turn:c.turn,session:term.session,key:target,...(plan.type==='consult'?{room:plan.target}:{})})
        if(!res)change(undefined)
      }finally{firing.current=false}
   },250)
   return ()=>clearInterval(timer)
 },[term,paused,c.rev,target])
 if(dialog==='steward')return <Charter activate={change}/>
 if(!term||!plan||plan.type==='stop')return null
 return <div className="wrapper stewardBar" aria-label="秘书托管中">
   <div className="line"><ShieldCheck/><strong>秘书托管中</strong><span>至第 {term.from+term.turns} 回合</span></div>
   <div className="grow line">{!paused&&left>0&&<b><Timer/>{left} 秒</b>}{outbox.waiting?'等待待发消息处理完毕':busy==='say'?'正在听取发言':plan.message}</div>
   <button disabled={firing.current&&busy!=='say'} onClick={cancel}><Pause/>停止托管</button>
 </div>
}
export function StewardButton(){
 const {c,bridge,open,busy}=useC()
 if(c.source!=='live'||c.depth==='off'||!bridge.match||bridge.live?.kind!=='campaign')return null
 return <button className="mandateBtn" disabled={!!busy||!bridge.live.active||!!bridge.live.capture||!!bridge.live.encounters?.some(e=>e.stage!=='closed')} onClick={()=>open({kind:'steward'})}><ScrollText/>托管</button>
}
