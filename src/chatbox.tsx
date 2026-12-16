import {useEffect,useRef,useState} from 'react'
import {AtSign,Check,ChevronDown,Feather,FilePenLine,Send,UsersRound} from 'lucide-react'
import {regime} from '../shared/realms'
import {displayTag,mentions,nicknames,immediateRecall,discussionOnly,agendaOnly} from '../shared/chat'
import {postNames,activeRole} from '../shared/model'
import type {Role,Room} from '../shared/model'
import {useC,Face} from './context'

export function ChatBox({members,r}:{members:Role[],r:Room}){
 const {run,open,busy,c,notify,drafts,outbox,stream,bridge,field,settings}=useC()
 const canQueue=busy==='say'&&stream?.room===r.id
 const waiting=outbox.items
 const key=c.id+'|'+r.id,priv=r.mode==='private'
 const clerk=priv&&members.length===1&&members[0].kind==='strategy'&&['秘书','组织'].includes(members[0].duty)
 const mobile=regime(c)==='mobile'
 const capital=(c.towns.find(t=>t.capital)||c.towns[0])?.name
 const central=c.roles.filter(a=>a.kind==='strategy'&&activeRole(c,a)&&!/^([rp]):/.test(a.scope))
 const fiscal=central.find(r=>r.duty==='内政'),other=central.find(r=>r.duty==='军事'||r.duty==='科技')
 const department=fiscal&&c.offices.find(d=>d.id===fiscal.dept)
 const samples=[
   mobile?'替我安排整套组织架构，采用随军制，保留现任。'+(c.armies.length?'每支军团各派一名将军，遇敌先请示。':'先补齐中央各部。'):
   '替我组阁，保留现任，'+(capital?'只管到行省，'+capital+'单独配一套班子。':'先只设中央。'),
   mobile?'设立随军补给处，派一位敢直言的主管，负责核算各营需求。':'增设海关总署，直属财政部，任命一名敢直言的署长，负责核算通商收益。',
   ...(fiscal&&other?['召集'+fiscal.name+'和'+other.name+'开专题会，议题是本回合的收支与军费。']:[]),
   ...(department?['把'+department.name+'每回合建设预算上限设为 2500 金。']:[]),
   ...(capital&&fiscal&&!mobile?['给'+capital+'单独配班子，保留现任。召集'+capital+'班子和'+fiscal.name+'开会，讨论建设优先级。']:[]),
   ...(c.armies.length?['给第一军团派一名将军，遇敌先请示，我保留指挥权。']:[]),
   ...(capital?[mobile?'只在'+capital+'设一套驻地班子。':'给'+capital+'换个敢反驳我的'+postNames('r:',c)[0]+'。']:[])
 ]
 const [text,edit]=useState(()=>drafts.get(key)?.text||''),[chosen,pick]=useState<string[]>(()=>drafts.get(key)?.speakers||[])
 const [oral,only]=useState(()=>!!drafts.get(key)?.discuss)
 const [individual,separate]=useState(()=>!!drafts.get(key)?.individual)
 const [popup,show]=useState<'pick'|'type'|'staff'|''>(''),[at,position]=useState({start:0,end:0}),[hover,highlight]=useState(0)
 const ref=useRef<HTMLTextAreaElement>(null),wrap=useRef<HTMLDivElement>(null)
 const focus=(at?:number)=>requestAnimationFrame(()=>{ref.current?.focus();if(at!=null)ref.current?.setSelectionRange(at,at)})
 useEffect(()=>{
   if(text||chosen.length||oral||individual)drafts.set(key,{text,speakers:chosen,discuss:oral,individual})
   else drafts.delete(key)
 },[key,text,chosen,oral,individual,drafts])
 function clear(){drafts.delete(key);edit('');pick([]);only(false);separate(false);show('');focus()}
 const tags=priv?{ids:[],all:false,error:''}:mentions(text,members)
 const implied=discussionOnly(text)&&!(clerk&&agendaOnly(text)),discuss=oral||implied||individual
 const recall=!discuss&&r.mode==='battle'&&c.source==='encounter'&&bridge.match&&bridge.live?.session===c.session&&
   !tags.error&&immediateRecall(mentions(text,members).body)&&!!(field||bridge.live?.units.some(u=>u.leased))
 const requested=tags.ids.length?tags.ids:chosen.filter(k=>members.some(a=>a.id===k))
 const available=!priv&&r.mode!=='battle'&&settings.provider!=='offline'&&requested.length>1&&!tags.error
 const upcoming=r.queue.find(id=>members.some(a=>a.id===id))
 const next=members.find(a=>a.id===upcoming)||members[0]
 const multiple=!!requested.length&&requested.length===members.length
 const title=multiple?'全员发言':requested.length===1?members.find(a=>a.id===requested[0])?.name:requested.length?'已点名 '+requested.length+' 人':'按席次发言'
 const suffix=popup==='type'?text.slice(at.start+1,at.end).toLocaleLowerCase():''
 const options=[{id:'*',name:'全体成员',title:'按席次依次回应'},...members]
   .filter(a=>(a.name+' '+a.title+' '+nicknames(a).join(' ')).toLocaleLowerCase().includes(suffix)||a.id==='*'&&['全员','所有人','全体'].some(x=>x.includes(suffix)))
 function checkAt(v:string,i:number){
   const match=!priv&&v.slice(0,i).match(/[@＠][^@＠\s，。！？、：:,!?]{0,42}$/)
   if(match&&match.index!=null){
     position({start:match.index,end:i});highlight(0);show('type')
   }else if(popup==='type')show('')
 }
 function select(id:string){
   if(popup==='pick'){
      if(id==='*')pick(multiple?[]:members.map(a=>a.id))
      else pick(prev=>prev.includes(id)?prev.filter(x=>x!==id):[...prev,id])
      return
   }
   const label=id==='*'?'全体成员':displayTag(members.find(a=>a.id===id)!,members)
   const before=text.slice(0,at.start)+'@'+label+' ',v=before+text.slice(at.end)
   if(v.length>4000){notify('消息已满，请精简后再点名');return}
   edit(v);pick([]);show('');focus(before.length)
 }
 useEffect(()=>{
   if(!popup)return
   const close=(e:PointerEvent)=>{if(!wrap.current?.contains(e.target as Node))show('')}
   const esc=(e:KeyboardEvent)=>{if(e.key==='Escape')show('')}
   document.addEventListener('pointerdown',close)
   document.addEventListener('keydown',esc)
   return ()=>{document.removeEventListener('pointerdown',close);document.removeEventListener('keydown',esc)}
 },[popup])
 useEffect(()=>{if(popup==='type')wrap.current?.querySelector('.mentionMenu .hover')?.scrollIntoView({block:'nearest'})},[hover,popup])
 async function send(mode:'next'|'round'|'message'){
   if(recall&&mode==='message'&&(!busy||busy==='say')){
      const reply=await run({op:field?'stopField':'recall',room:r.id,session:c.session})
      if(reply)clear()
      return
   }
   if(busy&&(!canQueue||mode!=='message'))return
   const q=mode==='message'?text.trim():''
   if(mode==='message'&&(!q||tags.error)){if(tags.error)notify(tags.error);return}
   if(q&&!tags.ids.length&&requested.length!==chosen.length){pick([]);notify('发言名单已变化，请重新点名');return}
   const selected=mode==='message'?requested:[]
   if(individual&&mode==='message'&&!available){notify('逐席辩论需要连接模型并至少点名两位，请核对发言名单');return}
   const requests=individual&&mode==='message'?selected.length:undefined
   show('')
   if(canQueue||waiting.length){
      if(!q)return
      if(outbox.append(q,selected,discuss,requests))clear()
      return
   }
   if(q)clear()
   const response=await run({op:'say',room:r.id,text:q,discuss,requests,round:mode==='round',speakers:selected.length?selected:undefined})
   if(!response&&q&&!drafts.has(key)){
      drafts.set(key,{text:q,speakers:chosen,discuss:oral,individual})
      edit(q);pick(chosen);only(oral);separate(individual)
   }
 }
 return <div className="composer" ref={wrap}>
  {waiting.length>0&&<div className="waitingLines" aria-label="待发消息">
   <div className="line"><strong>{waiting[0].paused?'已暂停发送':'本轮结束后依次发送'} · {waiting.length}</strong>
   <div className="grow"/>{waiting[0].paused&&<button className="bare" disabled={!!busy} onClick={outbox.resume}>继续发送</button>}</div>
   <div className="scroll">{waiting.map(item=><div className="line" key={item.id}>
    <small title={item.text}>{item.requests?<b>逐席辩论 · {item.requests} 次　</b>:item.discuss&&<b>只讨论　</b>}{item.text}</small><div className="grow"/>
    <button className="bare" disabled={!!text} onClick={()=>{outbox.remove(item.id);edit(item.text);pick(item.speakers);only(item.discuss&&!item.requests);separate(!!item.requests);focus()}}>取回</button>
    <button className="bare" onClick={()=>outbox.remove(item.id)}>撤回</button>
   </div>)}</div>
  </div>}
  {clerk&&popup==='staff'&&<section className="mentionMenu staffMenu" aria-label="安排人事">
   <div className="line">人事、预算与会务<div className="grow"/><small>可编辑后发送</small></div>
   <div className="scroll">{samples.map(v=><button key={v} onClick={()=>{edit((text?text+'\n':'')+v);show('');focus()}}>{v}</button>)}</div>
  </section>}
  <div className="floor">
    {clerk&&<button className="bare" title="安排人事、部门预算和会务" aria-expanded={popup==='staff'} onClick={()=>show(popup==='staff'?'':'staff')}><UsersRound/>安排人事<ChevronDown/></button>}
    {!priv&&<><button className="bare" title="请下一位发言" onClick={()=>send('next')} disabled={!!busy||!!waiting.length}><Feather/>{next?.name||'下一位'}发言</button><span className="vline"/>
    <button className="bare" title="按当前议题听取尚未发言的成员" disabled={!!busy||!!waiting.length} onClick={()=>send('round')}><UsersRound/>听取一轮</button></>}
    <div className="grow"/><button className="bare" disabled={!!busy} onClick={()=>open({kind:'draft',room:r})}><FilePenLine/>{r.mode==='battle'&&c.source==='encounter'?'拟指令':'拟政务卡'}</button>
  </div>
  {!priv&&popup&&<section className="mentionMenu" aria-label="在席成员">
    {popup==='pick'&&<div className="line"><strong>请谁回应</strong><div className="grow"/><button className="bare" onClick={()=>pick([])}>清空</button><button className="bare" onClick={()=>{show('');focus()}}>完成</button></div>}
    <div className="scroll">
     {options.map((a,i)=>{
        const on=a.id==='*'?multiple:requested.includes(a.id)
        return <button key={a.id} aria-pressed={on} className={(popup==='type'&&hover===i?'hover ':'')+(on?'on':'')}
           onMouseDown={e=>e.preventDefault()} onClick={()=>select(a.id)}>
          {a.id==='*'?<span className="allMark"><UsersRound/></span>:<Face a={members.find(x=>x.id===a.id)} size={29}/>}
          <span>{a.name}</span><small>{a.title}</small><div className="grow"/>{on&&<Check/>}
        </button>
     })}
     {!options.length&&<small>没有匹配的在席成员</small>}
    </div>
  </section>}
  <div className="composeBox">
    {(available||individual)&&<div className="seatChoice">
     <button type="button" aria-pressed={individual} className="bare discuss" title="只听取意见。每人分开请求，后席能看到前席原话，可随时停止。" onClick={()=>{separate(!individual);focus()}}>
       <i>{individual&&<Check/>}</i>逐席辩论</button>
     <small>{individual?(available?requested.length+' 次模型请求 · 后席回应前席，只讨论':'请连接模型并点名至少两位'):'默认一起生成，勾选后分 '+requested.length+' 次询问'}</small>
    </div>}
    <textarea aria-label={priv?'私聊消息':'会议消息'} maxLength={4000} rows={2} value={text} ref={ref}
     onChange={e=>{const v=e.target.value;edit(v);checkAt(v,e.target.selectionStart)}}
     onClick={e=>{show('');checkAt(text,e.currentTarget.selectionStart)}}
     placeholder={priv?'私下询问或交办给'+members[0]?.name+'…':r.mode==='battle'?'向副官下令，输入 @ 指定队长…':'说说本回合的安排，输入 @ 请一位或多位成员回应…'}
     onKeyDown={e=>{
       if(e.nativeEvent.isComposing)return
       if(popup==='type'&&options.length){
         if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();highlight(v=>(v+(e.key==='ArrowDown'?1:-1)+options.length)%options.length);return}
         if((e.key==='Tab'||e.key==='Enter'&&!e.shiftKey)&&(tags.error||e.key==='Tab')){e.preventDefault();select(options[hover]?.id||options[0].id);return}
       }
       if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();if(text.trim())send('message')}
     }}/>
    <footer>
     {!priv&&<button type="button" className="bare rollCall" aria-label="点名发言" aria-expanded={!!popup}
       title={tags.ids.length?'正文里的 @ 决定发言名单':requested.map(k=>members.find(a=>a.id===k)?.name).join('、')||'选择参与本轮的成员'}
       onClick={()=>{
         if(tags.ids.length){show('');focus(text.length);notify('请在正文里增删 @ 成员，或使用 @全体成员');return}
         show(popup==='pick'?'':'pick')
       }}><AtSign/><span>{title}</span><ChevronDown/></button>}
     <button type="button" className="bare discuss" aria-pressed={discuss}
       title={individual?'逐席辩论只讨论，结束后可单独交办。':implied?'已识别为口头讨论。修改正文可恢复正常议事。':'这条消息只听取意见，不生成政务卡或战场委任。不会停止已有托管。'}
       onClick={()=>{if(individual)notify('逐席辩论只讨论，需要办事时请单独交办');else if(implied)notify('正文要求只讨论，修改正文后可恢复正常议事');else only(!oral);focus()}}>
       <i>{discuss&&<Check/>}</i>只讨论</button>
     <div className="grow"/>
     <small className="keyHint">{canQueue?'本轮结束后发送':busy==='say'?'可先写下一条':'Shift + Enter 换行'}</small>
     <button className={recall?'danger send':'gold send'} disabled={recall?!!busy&&busy!=='say':!text.trim()||individual&&!available||!!busy&&!canQueue||!!waiting[0]?.paused} onClick={()=>send('message')}>{recall?'立即收回':canQueue||waiting.length?'排队发送':'发送'}<Send/></button>
    </footer>
  </div>
 </div>
}
