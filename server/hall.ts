import {activeRole,impact,policies,scopeName,type Role,type Campaign,type Order,type FieldRequest,type Live,type Prefs} from '../shared/model.ts'
import {artwork,realm} from '../shared/realms.ts'
import {immediateRecall} from '../shared/chat.ts'
import {delivery} from '../shared/delivery.ts'
import {ensure,privateRoom,addMsg} from './council.ts'
import {rosterSummary} from './roster.ts'
import {field} from './director.ts'
import {command} from './commands.ts'
import {rules,ruleNames,changeRule,disposition,important,wantsOrder} from './mandate.ts'
import {read,persist} from './db.ts'
import {digest} from './saves.ts'
import {picker,profileView,setProfile,type Picker} from './tuning.ts'
import {drawPortrait,switchPortrait} from './portraits.ts'
import {canIntroduce,expertRequest} from './experts.ts'

export type Hall={
 mode:'chat'|'roster'|'card'|'hall'|'log'|'orders'|'setup'|'profile',role:string,at:string,picker?:Picker,group?:string,
 rosterPage?:number,grant?:{key:string,room:string,request:FieldRequest},turnRequest?:TurnRequest,note?:string,
 introduction?:{by:string,guest:string,turn:number}
}
export type View={
 assembly:string,pending:number,headline?:string,aside?:string,cast?:{id:string,person:string,title:string,face:string,here:boolean}[],
 panel:Hall['mode'],key:string,person:string,title:string,face:string,custom:string,chair?:boolean,
 first:string,second:string,third:string,caption:string,subject:string,position:string,body:string,policy:string
}
export type Seat={
 p:Prefs,signal:AbortSignal,check:()=>void,live:()=>Live|null,pending?:(id:string,recall?:boolean)=>void,emit:(s:string,role?:string)=>void
}
export function people(c:Campaign){
 const kind=c.source==='encounter'?'battle':'strategy'
 return c.depth==='off'?[]:c.roles.filter(x=>x.kind===kind&&activeRole(c,x))
}
export function advisor(c:Campaign){
 const cast=people(c)
 return cast.find(a=>a.duty===(c.source==='encounter'?'副官':'秘书'))||cast[0]
}
export function selected(c:Campaign,h:Hall){
 const a=people(c).find(a=>a.id===h.role)
 ensure(a,'该人物已离任，请重新打开议会')
 return a
}
export const meeting=(c:Campaign,h?:Hall)=>h?.group?groups(c).find(r=>r.id===h.group):c.rooms.findLast(r=>r.mode===(c.source==='encounter'?'battle':'council')&&r.turn===c.turn)
function groups(c:Campaign){
 const combat=c.source==='encounter'
 return c.rooms.filter(r=>r.turn===c.turn&&(combat?r.mode==='battle':r.mode==='council'||r.mode==='team'))
}
// A stable recent-chat list with no private text in the navigation rail.
// A stale row cannot select a similarly named person or an old campaign.
export function conversations(c:Campaign,h:Hall){
 const all=people(c),rooms=groups(c),clerk=advisor(c)
 const main=meeting(c),active=meeting(c,h)
 const privateRooms=new Map(c.rooms.filter(r=>r.mode==='private'&&r.members.length===1).map(r=>[r.members[0],r]))
 const shared=rooms.map(r=>({kind:'group',id:r.id,code:seatCode(c,r.id),face:'group',
   name:r===main?c.source==='encounter'?'临阵军议':'本回合例会':r.title,
   title:r.members.length+' 人 · '+r.stage,last:r.messages.at(-1),weight:r===main?5:r===active?4:2}))
 const direct=all.map(x=>({kind:'person',id:x.id,code:seatCode(c,x.id),face:skin(c,x).face,
   name:x.name,title:x.title,last:privateRooms.get(x.id)?.messages.at(-1),weight:x===clerk?3:x.id===h.role?1:0}))
 return [...shared,...direct].sort((a,b)=>b.weight-a.weight||(b.last?.at||0)-(a.last?.at||0))
}
// The roster is a read-only window into the current book. Resolve a click by
// identity in that window, never by a mutable list index supplied by the UI.
export const seatCode=(c:Campaign,id:string)=>digest(c.id+'|'+id).slice(0,12)
function recommended(c:Campaign,h:Hall){
 const offer=h.introduction
 if(!offer||h.mode!=='chat'||offer.by!==h.role||c.turn!==offer.turn||!canIntroduce(c,selected(c,h)))return
 return people(c).find(x=>x.id===offer.guest&&x.expert)
}
export function floorMember(c:Campaign,h:Hall,code:string){
 const r=meeting(c,h)
 const match=people(c).filter(x=>seatCode(c,x.id)===code&&r?.members.includes(x.id))
 ensure(h.mode==='hall'&&r&&r.stage!=='休会'&&match.length===1,'点名已失效，请重新核对在席人物。')
 return match[0].id
}
function seats(c:Campaign,h:Hall,move=0){
 const list=people(c),total=Math.ceil(list.length/4)||1
 const start=h.rosterPage??Math.max(0,Math.floor(list.findIndex(x=>x.id===h.role)/4))
 const page=(Math.min(start,total-1)+move+total)%total
 return {page,total,list:list.slice(page*4,page*4+4)}
}
const status:Record<Order['status'],string>={pending:'待批',passed:'已批准',declined:'已驳回',simulated:'推演',local:'议会已办',sent:'等待游戏回执',confirmed:'游戏已确认',failed:'执行失败',unknown:'尚未核实',returned:'已退回'}
const short=(s:string,n=12)=>Array.from(s).length>n?Array.from(s).slice(0,n-1).join('')+'…':s
function items(c:Campaign,h:Hall){
 if(h.mode==='setup'||h.mode==='profile'||h.mode==='chat')return [] as string[]
 if(h.mode==='card')return people(c).map(a=>a.id)
 if(h.mode==='orders'){
   const orders=c.orders.filter(o=>o.turn===c.turn)
   return [...(h.turnRequest?[h.turnRequest.key]:[]),...(h.grant?[h.grant.key]:[]),...orders.filter(o=>o.status==='pending'),...orders.filter(o=>o.status!=='pending')].map(x=>typeof x==='string'?x:x.id)
 }
 const r=h.mode==='hall'?meeting(c,h):c.rooms.find(r=>r.mode==='private'&&r.members[0]===h.role)
 return r?.messages.map(m=>m.id)??[]
}
function navigate(c:Campaign,h:Hall,mode:Hall['mode'],move=0){
 h.mode=mode
 const list=items(c,h)
 const i=list.indexOf(mode==='card'?h.role:h.at)
 const initial=mode==='orders'?0:list.length-1
 const n=move&&i>=0?(i+move+list.length)%list.length:mode==='card'&&i>=0?i:initial
 h.at=list[n]||''
 if(mode==='card'&&h.at)h.role=h.at
}
export function skin(c:Campaign,a:Role){
 const url=artwork(realm(c.race),a.avatar)
 const face=url.match(/\/realms\/([a-z]+\/\d+)\.webp$/)?.[1]||'emp/'+(a.avatar%10)
 return {face,custom:a.portrait&&/^[a-f0-9]{64}$/.test(a.portrait)?a.portrait:'',person:short(a.name,8),title:short(a.title,8)}
}
export function describe(c:Campaign,h:Hall,streamRole?:string,p?:Prefs):View{
 const a=selected(c,h),r=meeting(c,h),battle=c.source==='encounter',preview=c.source==='manual'
 const prefs=rules(),policy=ruleNames[battle?prefs.field:prefs.civil]
 const list=items(c,h),i=list.indexOf(h.at)
 const pos=i<0?'':(i+1)+'/'+list.length
 const pending=c.orders.filter(o=>o.turn===c.turn&&o.status==='pending').length+Number(!!h.grant)+Number(!!h.turnRequest)
 const v:View={panel:h.mode,key:seatCode(c,h.mode==='hall'?r?.id||'':a.id),...skin(c,a),
   assembly:preview?'王冠议会':realm(c.race).assembly,pending,headline:a.expert?(a.expert.field==='lore'?'博学':'顾问'):a.duty,aside:h.note,
   first:'人物卡',second:'看记录',third:battle?'立即收回':'参加例会',caption:'议事须知',subject:'',position:pos,body:'',policy:preview?'主菜单预览':policy}
 if(h.mode==='chat'){
   const guest=recommended(c,h)
   if(guest){
     v.cast=[{id:seatCode(c,guest.id),...skin(c,guest),here:false}]
     v.subject=guest.job
   }
   return v
 }
 if(h.mode==='roster'){
   const {page,total,list}=seats(c,h)
   return {...v,caption:battle?'随军班底':'议事名册',subject:'选择一位私谈',position:(page+1)+'/'+total,
     body:'点选人物开始私谈，点击谈话中的肖像查看人物卡。',
     cast:list.map(x=>({...skin(c,x),id:seatCode(c,x.id),here:!!r?.members.includes(x.id)}))}
 }
 if(h.mode==='profile'&&p)return {...v,...profileView(p,h.picker,a,preview),position:''}
 if(h.mode==='card'){
    const office=c.offices.find(x=>x.id===a.dept),boss=c.roles.find(p=>p.id===a.boss)
    const enrolled=r?.members.includes(a.id)
    const stories=c.events?.filter(e=>e.person===a.id).slice(-2).map(e=>e.title).join('、')
    const scope=scopeName(c,a.scope)||a.scope
    const groups=battle?c.groups.filter(g=>g.owner===a.id).map(g=>g.name+' · '+rosterSummary(c.units.filter(u=>g.units.includes(u.key)))+' · '+g.job).join('。'):''
    const commands=battle?(groups?'所部 · '+groups+'。视需要说「解散」加组名。':'私聊时可以说「把骑兵编为机动组，负责掩护侧翼」。'):''

    return {...v,headline:groups?'所部 · '+groups:a.job,first:'与其私聊',second:preview?'看记录':'绘制头像',third:enrolled?'退出例会':'加入例会',
      caption:a.name+' · '+a.title,subject:[office?.name,a.expert?'特聘答疑':scope,boss?'上级 '+boss.name:'',a.legend?'传奇领主':''].filter(Boolean).join(' · ')||a.duty,
      body:[commands,a.job,a.voice?'作风 · '+a.voice:'',a.bio,stories?'近况 · '+stories:''].filter(Boolean).join(' · ')||'还没有更多履历。'}
 }
 if(h.mode==='setup'){
    return {...v,first:'内政 '+ruleNames[prefs.civil],second:'战场 '+ruleNames[prefs.field],third:prefs.panels?'允许切面板':'保持视角',
      caption:'审批策略 · 仅适用于游戏内新交办',subject:'新指令按此办理，已有批件不变。',
      body:'全自动直接办理。仅重大会拦下过回合、人事、进攻、接敌、持续指挥、五队起的调动、城镇升阶、戒律、自动建设，及达到国库四分之一或三千的支出。逐项批到「批件」处理。保持视角会拦下需要操作游戏面板的事项。新设置本机保存，不追溯旧单。'}
 }

 if(h.mode==='orders'){
   const o=c.orders.find(o=>o.id===h.at&&o.turn===c.turn),f=field(c.id)
   const ask=h.grant?.key===h.at?h.grant.request:undefined
   const holder=c.roles.find(p=>p.id===(ask?.owner||o?.owner))
   const end=h.turnRequest?.key===h.at?h.turnRequest:undefined
   const pending=ask||end||o?.status==='pending'
   const last=battle?'立即收回':'回到私聊'
   const buttons={first:pending?o&&delivery(o)?.permit?'批准切换':'批准办理':'刷新回执',second:pending?'驳回':'例会',third:last}
   if(end)return {...v,...buttons,first:'批准过回合',caption:'待批 · 结束第 '+c.turn+' 回合',subject:'进入其他势力的回合',body:end.detail}
   if(ask)return {...v,...buttons,...(holder?skin(c,holder):{}),caption:'待批 · 持续委任',subject:policies[ask.policy]+' · '+ask.units.length+' 队',
     body:'交给随军副官持续指挥，限当前战场。'+rosterSummary(c.units.filter(x=>ask.units.includes(x.key)))+'。'+(ask.policy==='flank'?'接近时可能主动接敌。':'')+'可随时收回。'}
   if(!o)return {...v,...buttons,caption:'本回合暂无批件',subject:battle?'战术记录':'议会记录',body:f?f.notice:'明确交办后，可在这里查看进展。'}
   if(o.type==='hire'&&o.candidate?.expert){
      const guest=o.candidate
      return {...v,...buttons,...skin(c,guest),caption:status[o.status]+' · 顾问聘书',
       subject:guest.name+' · '+guest.title,body:[o.result,guest.job,guest.voice,guest.bio].filter(Boolean).join('　')}
   }
   const how=delivery(o)
   const effect=battle&&o.units.length?(o.type==='group'?o.detail+' · ':'')+rosterSummary(c.units.filter(u=>o.units.includes(u.key))):impact(c,o)
   return {...v,...buttons,...(holder?skin(c,holder):{}),caption:status[o.status]+' · '+(important(c,o)?'重大':'日常'),
     subject:o.title,body:[o.result,effect,o.status==='pending'&&how?.permit?how.explain:'',f?.notice].filter(Boolean).join(' · ')}
 }
 const together=h.mode==='hall'
 const room=together?r:c.rooms.find(k=>k.mode==='private'&&k.members[0]===a.id)
 const msg=room?.messages.find(x=>x.id===h.at)
 const voice=c.roles.find(p=>p.id===(streamRole||msg?.role))
 const name=voice&&msg&&!streamRole?{...voice,name:msg.name||voice.name,title:msg.title||voice.title,avatar:msg.avatar??voice.avatar,portrait:msg.portrait||''}:voice
 const names=room?.members.map(k=>c.roles.find(x=>x.id===k)?.name).filter(Boolean)
 const members=together?people(c):[]
 const cast=together?room?.members.map(k=>members.find(x=>x.id===k)).filter((x):x is Role=>!!x)
   .map(x=>({...skin(c,x),id:seatCode(c,x.id),here:x.id===name?.id})):undefined
 return {...v,...(name?skin(c,name):{}),
   cast,headline:together?(cast?.length||0)+' 人列席 · '+(room?.stage||'未召开'):msg?.role==='chair'?'我的发言':'私信',
   chair:msg?.role==='chair'&&!streamRole,first:together?'全员发言':'回到私聊',second:together?'下位发言':'人物卡',third:battle?'立即收回':together?'散会 / 复会':'例会',
   caption:together?(room?.title||'例会')+' · '+(room?.stage||'未召开'):a.name+' · 私聊记录',
   subject:together?[room?.topic,names?.length?'列席 '+names.join('、'):''].filter(Boolean).join(' · '):'仅此人与您的会谈 · 上下页翻阅',
   body:msg?[preview?'':battle?'本场':'第 '+msg.turn+' 回合',msg.role==='chair'?'你':msg.stance||'发言',msg.body].filter(Boolean).join(' · '):'尚无发言。可以发消息，也可以请下一位汇报。'}
}

const call=async(c:Campaign,s:Seat,action:Record<string,unknown>)=>{
 s.signal.throwIfAborted()
 s.check()
 return command({...action,id:c.id,rev:c.rev,session:c.session,turn:c.turn},s.signal,event=>{
    if(event.type==='speech')s.emit(event.delta,event.role)
 },{prefs:s.p,check:s.check})
}
function roomForOrders(c:Campaign,h?:Hall){
 const r=meeting(c,h)
 ensure(r,'尚未创建本场军议')
 return r
}
type Grant=NonNullable<Hall['grant']>
function recordGrant(c:Campaign,g:Grant,pass:boolean){
 // startField already records a successful grant in the battle room.
 // Also close the loop in its originating conversation after a private order.
 const r=c.rooms.find(r=>r.id===g.room&&r.messages.some(m=>m.id===g.key))
 if(!r||pass&&r.mode==='battle')return
 const what='「'+policies[g.request.policy]+'」持续委任（'+g.request.units.length+' 队）'
 addMsg(c,r,'chair',(pass?'已授权':'已驳回')+what+'。','裁决')
 persist(c)
}
async function release(c:Campaign,h:Hall,s:Seat){
 ensure(c.source==='encounter','只能在本场战斗收回')
 const active=field(c.id)
 if(h.grant){
   recordGrant(c,h.grant,false)
   h.grant=undefined
   if(!active&&!c.units.some(u=>u.leased))return '已撤销待批委任，当前没有受托部队。'
 }
 const result=await call(c,s,{op:'recall',room:roomForOrders(c).id})
 const current=read(c.id).orders[0]
 if(active)s.pending?.(active.id,true)
 else if(current?.type==='delegate'&&!current.enable&&current.status==='sent')s.pending?.(current.id)
 return result.hint||'已请求收回'
}
export function orderReceipt(o:Order){
 if(o.type==='delegate'&&!o.enable&&o.status==='confirmed')return '游戏已确认交还 '+o.units.length+' 队。先前的移动可能继续，可以直接改令。'
 const name=status[o.status]+' · '+o.title.replace(/[。！]+$/,'')
 return name+(o.status==='sent'?'。可在「批件」查看最终结果。':o.result?'。'+o.result:'。')
}
async function applyOrder(c:Campaign,h:Hall,s:Seat,o:Order,pass:boolean,automatic=false){
 const l=s.live()
 ensure(l&&o.turn===c.turn&&o.status==='pending','该批件已变化')
 const choice=disposition(c,l,o,rules())
 if(automatic&&choice.hold)return '已列入批件，等待您裁定。原因是'+choice.hold+'。'
 const data=await call(c,s,{op:'decide',order:o.id,execute:pass,pass,panelPermit:choice.permit,
   note:automatic?'依游戏内审批策略自动办理':'在游戏中裁定'})
 if(h.mode==='orders')h.at=o.id
 const updated=read(c.id).orders.find(x=>x.id===o.id)
 if(pass&&updated?.status==='sent')s.pending?.(updated.id)
 return pass?(updated?orderReceipt(updated):data.hint||'已送达。'):'已驳回。'
}
async function applyField(c:Campaign,h:Hall,s:Seat,grant:Grant){
 const {request}=grant
 ensure(c.source==='encounter'&&request.session===c.session,'委任已过期')
 await call(c,s,{op:'field',room:roomForOrders(c).id,owner:request.owner,units:request.units,policy:request.policy,accept:true})
 h.grant=undefined
 recordGrant(read(c.id),grant,true)
 return '已启动「'+policies[request.policy]+'」持续指挥，共 '+request.units.length+' 队。随时可收回。'
}

export const navigation=['profile','reset','portrait','card','roster','advisor','hall','orders','setup','chat','log','prev','next','one','two','three','recall']
export const isNavigation=(op:string)=>navigation.includes(op)||/^(?:seat|meet|bio|thread)\.[a-f0-9]{12}$/.test(op)
export function applyModel(c:Campaign,h:Hall,s:Seat,id:string){
 ensure(h.mode==='profile'&&h.picker,'请先进入设置中的模型页。')
 s.check()
 setProfile(c,selected(c,h),s.p,h.picker,'apply',id)
 h.note='已更新对话模型。'
}
export async function visit(c:Campaign,h:Hall,op:string,s:Seat){
 ensure(isNavigation(op),'没有这个入口')
 const a=selected(c,h),r=meeting(c,h)
 const preview=c.source==='manual',battle=c.source==='encounter'
 const was=h.mode
 h.note=undefined
 if(op.startsWith('thread.')){
   const choices=conversations(c,h).filter(x=>x.code===op.slice(7))
   ensure(choices.length===1,'会话已发生变化，请重新选择。')
   const pick=choices[0]
   if(pick.kind==='person'){
     h.role=pick.id
     navigate(c,h,'chat')
   }else{
     h.group=pick.id===meeting(c)?.id?undefined:pick.id
     navigate(c,h,'hall')
   }
   return
 }
 if(op.startsWith('meet.')||op.startsWith('bio.')){
   const guest=recommended(c,h)
   ensure(guest&&seatCode(c,guest.id)===op.split('.')[1],'本次引荐已过期，请重新向秘书询问。')
   h.role=guest.id
   navigate(c,h,op.startsWith('meet.')?'chat':'card')
   return
 }
 if(op==='recall'||op==='three'&&battle&&['chat','log','orders','hall'].includes(was)){
   h.note=await release(c,h,s)
   return
 }
 if(op==='roster'||was==='roster'&&(op==='prev'||op==='next')){
   if(op==='roster')h.rosterPage=undefined
   h.rosterPage=seats(c,h,op==='prev'?-1:op==='next'?1:0).page
   h.mode='roster';h.at=''
   return
 }
 if(op.startsWith('seat.')||op==='advisor'){
   const target=op==='advisor'?advisor(c):was==='hall'?{id:floorMember(c,h,op.slice(5))}:was==='roster'&&seats(c,h).list.find(x=>seatCode(c,x.id)===op.slice(5))
   ensure(target,'名册已经变更，请重新选择。')
   h.role=target.id
   navigate(c,h,'chat')
   return
 }
 ensure(was!=='roster'||!['one','two','three'].includes(op),'请选择名册中的人物。')
 if(op==='profile'){
   ensure(was==='setup','请先打开设置。')
   const options=await picker(s.p,s.signal)
   s.check()
   h.picker=options;h.mode='profile';h.at=''
   return
 }
 if(op==='reset')ensure(was==='profile','请先进入模型页。')
 if(was==='profile'&&['one','two','three','reset'].includes(op)){
   const m=h.picker
   if(!m||s.p.provider==='offline'){
     ensure(op!=='reset','离线模式无模型设置。')
     navigate(c,h,op==='one'?'setup':op==='two'?'card':'chat')
   }else if(op==='one')m.personal=!m.personal
   else{
     s.check()
     setProfile(c,a,s.p,m,op==='two'?'next':op==='three'?'effort':'reset')
     if(op==='reset')h.note='已恢复继承。'
   }
   return
 }
 if(op==='portrait'){
   ensure(was==='card','仅能在人物卡内更换肖像')
   h.note=switchPortrait(c,a)
   return
 }
 if(op==='prev'||op==='next'){ensure(was!=='profile'&&was!=='setup','当前没有其他页。');navigate(c,h,was,op==='prev'?-1:1);return}
 if(op!=='one'&&op!=='two'&&op!=='three'){
   if(was==='hall'&&(op==='card'||op==='setup')){
     const speaker=r?.messages.find(m=>m.id===h.at)?.role
     if(people(c).some(p=>p.id===speaker))h.role=speaker!
   }
   navigate(c,h,op===was?'chat':op as Hall['mode'])
   return
 }
 if(was==='setup'){changeRule(op==='one'?'civil':op==='two'?'field':'panels');return}
 if(was==='chat'||was==='log'){
   navigate(c,h,op==='three'?'hall':was==='chat'?(op==='one'?'card':'log'):(op==='one'?'chat':'card'));return
 }
 if(was==='card'){
   if(op==='one'){navigate(c,h,'chat');return}
   if(op==='two'){
     if(preview){navigate(c,h,'log');return}
     await drawPortrait(c,a,s)
     h.note='新头像已写入此人物卡。'
     return
   }
   ensure(r&&r.stage!=='休会','请先在例会中复会')
   const members=r.members.includes(a.id)?r.members.filter(k=>k!==a.id):[...r.members,a.id]
   ensure(members.length&&members.length<=40,'需保留一至四十名成员')
   ensure(!battle||!field(c.id),'请先收回当前委任')
   if(preview){r.members=members;r.queue=[...members]}
   else await call(c,s,{op:'agenda',room:r.id,title:r.title,topic:r.topic,members})
   h.note=members.includes(a.id)?'已加入当前会议。':'已退出当前会议。'
   return
 }
 if(was==='orders'){
   if(h.turnRequest?.key===h.at&&op!=='three'){
     const request=h.turnRequest
     h.turnRequest=undefined
     if(op==='one'){
       try{h.note=await endTurn(c,h,s,request)}catch(e){s.check();h.note=e instanceof Error?e.message:'请重新核对当前回合。'}
     }
     else{
       const r=c.rooms.find(x=>x.id===request.room)
       if(r){addMsg(c,r,'chair','驳回结束回合的请求。','裁决');persist(c)}
       h.note='已驳回，仍在当前回合。'
     }
     navigate(read(c.id),h,'orders')
     return
   }
   if(op==='three'){navigate(c,h,'chat');return}
   if(h.grant&&h.grant.key===h.at){
     if(op==='one')h.note=await applyField(c,h,s,h.grant)
     else {recordGrant(c,h.grant,false);h.grant=undefined;h.note='已驳回持续委任，部队仍由您指挥。'}
     navigate(read(c.id),h,'orders')
     return
   }
   const item=c.orders.find(o=>o.id===h.at&&o.turn===c.turn)
   if(item?.status==='pending'){
     ensure(!preview,'请先进入单人战役')
     h.note=await applyOrder(c,h,s,item,op==='one')
     if(op==='one'&&item.type==='hire'&&item.candidate?.expert){
        const book=read(c.id),guest=people(book).find(x=>x.id===item.candidate?.id&&x.expert)
        if(guest){
           h.role=guest.id
           navigate(book,h,'card')
        }
     }
   }else if(op==='two')navigate(c,h,'hall')
   else if(!item)navigate(c,h,'orders')
   return
 }
 if(was==='hall'){
   ensure(r,'本回合暂无会议')
   if(op==='three'){
      const stage=r.stage==='休会'?'讨论':'休会'
      if(preview){r.stage=stage;r.queue=stage==='休会'?[]:r.members.slice()}
      else await call(c,s,{op:'stage',room:r.id,stage})
      navigate(preview?c:read(c.id),h,'hall')
      return
   }
   throw Error('请用发言入口')
 }
}
export const roundAction=(h:Hall,action:string,text:string)=>action==='nav'&&h.mode==='hall'&&(text==='one'||text==='two')
export function roleForChat(c:Campaign,h:Hall){
 const a=selected(c,h)
 if(h.mode!=='hall')return a
 const r=roomForOrders(c,h)
 const people= r.queue.length?r.queue:r.members
 return c.roles.find(x=>people.includes(x.id)&&x.id===people[0])||a
}
const terse=(s:string)=>s.replace(/(?:请您裁定|请您过目，批复后再办理|请核对队伍并授权，确认前仍由您指挥|你点头，我就去办|干不干，老大)[。？]?$/,'').trim()
type TurnRequest={key:string,session:string,turn:number,room:string,target:string,pending:string,detail:string}
// Only a complete, explicit chair command can reach WH3's end-turn operation.
// Keep this out of model-produced proposals and normal meeting discussions.
const endIntent=(text:string)=>/^(?:(?:秘书|议会秘书)[,、:]?)?(?:请|请你|帮我|替我|现在|立即|直接){0,2}(?:结束(?:本|这|当前)?回合|过回合)[。!]*$/.test(text.normalize('NFKC').replace(/\s/g,''))
const unresolved=(c:Campaign)=>c.orders.filter(o=>o.turn===c.turn&&['pending','passed'].includes(o.status))
function turnRequest(c:Campaign,s:Seat,room:string):TurnRequest{
 const live=s.live(),control=live?.control
 ensure(c.source==='live'&&!c.multi&&c.session&&live?.kind==='campaign'&&live.active&&live.session===c.session&&live.turn===c.turn,'只能在当前单人战役的己方回合执行。')
 ensure(control&&control.state!=='blocked','请先处理游戏中阻止过回合的事项。')
 const open=unresolved(c)
 const detail=[control.state==='ready'?'游戏已就绪。':'游戏提醒 '+control.count+' 项。'+(control.title||''),open.length?'议会还有 '+open.length+' 件未办，过回合会停止这些事项。':'议会没有未结批件。'].join(' ')
 return {key:'turn-'+c.turn,session:c.session,room,turn:c.turn,target:[control.state,control.count,control.notification].join(','),
   pending:digest(JSON.stringify(open.map(o=>[o.id,o.status]))),detail}
}
async function endTurn(c:Campaign,h:Hall,s:Seat,request:TurnRequest){
 const fresh=turnRequest(c,s,request.room)
 ensure(JSON.stringify(fresh)===JSON.stringify(request),'待办或游戏提醒已经变化，请重新交办过回合。')
 await call(c,s,{op:'endTurn',target:request.target,noted:true,confirm:true})
 const item=read(c.id).orders.find(o=>o.type==='endTurn'&&o.turn===c.turn&&o.session===c.session)
 ensure(item,'未取得回合指令，请检查游戏状态。')
 h.turnRequest=undefined
 if(item.status==='sent')s.pending?.(item.id)
 return orderReceipt(item)
}
export function shouldDispatch(c:Campaign,h:Hall,text:string,force=false){
 if(c.source==='manual')return false
 if(c.source==='encounter'&&immediateRecall(text))return true
 if(c.source==='live'){
    if(h.mode!=='hall'&&selected(c,h).expert)return false
    if(expertRequest(text))return true
 }
 return c.source==='live'&&endIntent(text)||wantsOrder(text,force)
}
// Only the order resulting from THIS newly committed chair message can
// receive a standing approval. Never sweep old petitions or execute previews.
export async function convene(c:Campaign,h:Hall,text:string,s:Seat,all=false,execute=false,point?:string){
 const hall=h.mode==='hall',a=selected(c,h)
 h.introduction=undefined
 if(c.source==='encounter'&&immediateRecall(text))return release(c,h,s)
 ensure(c.source==='live'||c.source==='encounter','先进入本方战役')
 const r=hall?roomForOrders(c,h):privateRoom(c,a.id)
 ensure(r.stage!=='休会','会议已结束，请复会后再发言。')
 ensure(!execute||s.live()?.active,'请在己方回合或实际交战时发令。')
 if(execute&&c.source==='live'&&endIntent(text)){
    const request=turnRequest(c,s,r.id)
    ensure(!h.turnRequest,'已有一份结束回合的请求，请先到批件处理。')
    const auto=rules().civil==='auto'
    const body=auto?'已受命结束第 '+c.turn+' 回合。':'过回合属于重大事项，请到批件处理。'
    addMsg(c,r,'chair',text,'指令','本机议会')
    h.at=addMsg(c,r,hall?(r.members.find(id=>id===a.id)||r.members[0]):a.id,body+' '+request.detail,'过回合','本机议会').id
    persist(c)
    if(auto)return endTurn(c,h,s,request)
    h.turnRequest=request
    return body+' '+request.detail
 }
 if(!hall){h.mode='chat';persist(c)}
 const before=new Set(c.orders.map(o=>o.id))
 const result=await call(c,s,{op:'say',room:r.id,text,discuss:!execute,everyone:all,...(!hall?{speaker:a.id}:point?{speaker:point}:{})})
 s.check()
 const fresh=read(c.id)
 const room=fresh.rooms.find(x=>x.id===r.id)!
 const ids=new Set(result.added)
 const speeches=room.messages.filter(x=>ids.has(x.id))
 const order=execute&&fresh.orders.find(x=>x.room===r.id&&x.turn===c.turn&&!before.has(x.id)&&x.status==='pending')
 const grant=execute?result.nativeGrant:undefined
 if(hall)h.at=speeches[0]?.id||room.messages.at(-1)?.id||''
 const body=speeches.map(m=>(hall?'【'+(m.name||fresh.roles.find(x=>x.id===m.role)?.name||'议员')+'】':'')+(order||grant?terse(m.body):m.body)).join('　')
 if(execute&&result.who&&fresh.roles.some(x=>x.id===result.who&&x.expert&&activeRole(fresh,x))){
    h.introduction={by:a.id,guest:result.who,turn:c.turn}
 }
 if(!execute||!order&&!grant)return body||result.hint||'本轮未产生新决议。'
 try{
   let receipt=''
   if(grant?.request){
      ensure(!h.grant,'请先处理上一份持续指挥申请。')
      if(rules().field==='auto'){
        receipt=await applyField(fresh,h,s,grant)
        return receipt+rosterSummary(fresh.units.filter(u=>grant.request.units.includes(u.key)))+'。'+(grant.request.policy==='flank'?'接近时可能主动接敌。':'')
      }
      h.grant=grant
      receipt='持续委任属于重大事项，请到批件处理。'
   }else if(order){
      receipt=await applyOrder(fresh,h,s,order,true,true)
      if(order.type==='hire'&&order.candidate?.expert){
        const book=read(c.id),guest=book.roles.find(x=>x.id===order.candidate?.id&&x.expert&&activeRole(book,x))
        if(guest){
          h.introduction={by:a.id,guest:guest.id,turn:c.turn}
          return '已请来'+guest.name+'担任'+guest.title+'。'+guest.job
        }
      }
   }
   return receipt+(body?' · '+body:'')
 }catch(e){
    s.check()
    return '未执行。'+(e instanceof Error?e.message:'请核对批件。')+' · '+body
 }
}
