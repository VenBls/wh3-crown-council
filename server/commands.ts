import {checkCommander,linkedCampaign,speechOrder,recordTerritory} from './theatre.ts'
import {discussionOnly,agendaOnly,mentions,interruptedDebate,agenda,type ChatWriter} from '../shared/chat.ts'
import {tuning} from './tuning.ts'
import {fieldSpeech} from './field-chat.ts'
import {field,startField,stopField} from './director.ts'
import {updateBattle} from './battle.ts'
import {z} from 'zod'
import {battleSteps,brief,id,short,impact,activeRole,engineAction,inBattle,localAction,roleSchema,office,stages,type Campaign,type Role,type Room,type Order,type Prefs,type FieldRequest} from '../shared/model.ts'
import {addMsg,addOrder,createCampaign,ensure,executeLocal,makeRoom,member,newTurn,openTurn,privateRoom,receiptMessage,role,room,uid} from './council.ts'
import {armyNotice,authority,assign,endPost,localOffice,nominee,usable,establish,staffByDepth,reconcile} from './personnel.ts'
import {attach,all,current,persist,put,read,settings,templates,inheritHistory,updateSavedArmies} from './db.ts'
import {liveState,applyLive,publish,match} from './bridge.ts'
import {realm} from '../shared/realms.ts'
import {departmentAccount} from '../shared/accounts.ts'
import {armyOption} from '../shared/forces.ts'
import {organizationSheet} from '../shared/model.ts'
import {offer,wantsStaff} from './secretary.ts'
import {acquaintance,applicant,canIntroduce,expertRequest,introduce} from './experts.ts'
import type {ModelCall} from '../shared/usage.ts'
import {speak,organize,designRole} from './ai.ts'
import {configureWeb,looksSecret} from './providers.ts'
import {localSave,scan} from './saves.ts'
import {checkFile} from './resume.ts'
import {acceptArrival,loadFromMenu,menuState,warningTicket,decideVersion} from './menu.ts'
import {boot,canBoot,verifyBoot} from './launch.ts'
import {authorize,revoke,runStep,verifyStep,activeGrant} from './steward.ts'
import {readSavedLords} from './legends.ts'
import {commandsForce} from '../shared/legends.ts'
export function fromFile(data:Partial<Campaign>){
 const old=all().find(x=>x.source==='save'&&x.digest===data.digest&&x.turn===data.turn&&x.faction===data.faction)
 if(old&&data.digest){
   // Upgrade an existing read-only book of this exact digest in place. Keep
   // edited portraits, messages and the identity of the commander intact.
   let changed=updateSavedArmies(old,data.armies)
   if(data.resources&&JSON.stringify(old.resources)!==JSON.stringify(data.resources)){old.resources=data.resources;changed=true}
   for(const item of data.savedLords||[]){
     const prior=old.savedLords?.find(z=>z.family===item.family&&z.subtype===item.subtype)
     if(!prior){(old.savedLords??=[]).push(item);changed=true;continue}
     if(!prior.training&&item.training||!prior.background&&item.background){
       Object.assign(prior,{training:prior.training??item.training,background:prior.background??item.background,rank:prior.rank??item.rank})
       changed=true
     }
   }
   if(changed){
     readSavedLords(old);persist(old)
   }
 }
 const snapshot=old||persist(inheritHistory(createCampaign({...data,source:'save'})))
 return match(snapshot,liveState())?attach():snapshot
}
function unique(seq:string[]){return Array.from(new Set(seq))}
function chain(start:string,lookup:(s:string)=>string|undefined,invalid:string){
 const seen=new Set([invalid])
 while(start){ensure(!seen.has(start),'上级不能指回下级');seen.add(start);const parent=lookup(start);ensure(parent!==undefined,'未找到上级');start=parent}
}
function reserveSlots(r:Room,ids:string[]){
 // Older rooms may have exhausted their discussion queue already. Advance
 // against the same effective seats used to select the next speaker.
 const seats=r.queue.length?r.queue:r.members
 r.queue=seats.filter(x=>!ids.includes(x))
 if(!r.queue.length&&r.mode!=='private'&&r.stage!=='休会'){
   if(r.stage==='汇报')r.stage='讨论'
   r.queue=[...r.members]
 }
}
function order(c:Campaign,key:string){
 const o=c.orders.find(x=>x.id===key);ensure(o,'找不到提案');return o
}
function issue(c:Campaign,o:Order,session:string,panelPermit?:unknown){
 ensure(o.status==='passed'&&o.turn===c.turn,'该决议未获批准或回合已经变化')
 const a=role(c,o.owner)
 authority(c,a,localAction(o.type)?o.target:undefined)
 if(o.type==='group'&&c.source==='encounter'){
   const now=liveState()
   ensure(now?.kind==='battle'&&match(c,now)&&now.active&&o.session===c.session,'原战场已结束或编组场次变化')
   ensure(!field(c.id)?.units.some(k=>o.units.includes(k))&&o.units.every(k=>now.units.some(u=>u.key===k&&!u.leased)),'请先收回当前委任并核对编组')
 }
 if(c.source!=='demo'&&engineAction(o.type)){
   ensure(!o.session||o.session===session,'提案所针对的实机场次已结束，请核对后重新拟案')
   if(o.type==='research')ensure(a.duty==='科技','本案承办人已不再担任科技官')
   if(o.type==='march'||o.type==='assault'||o.type==='siege')checkCommander(c,a,o)
   if(o.type==='build'||o.type==='campBuild'){
      const dep=c.offices.find(x=>x.id===a.dept)
      ensure(o.budgetOffice===undefined||o.budgetOffice===a.dept,'承办人部门已变更，请按新职责重新拟案')
      const remaining=dep?departmentAccount(c,dep).remaining:null
      ensure(remaining===null||o.amount<=remaining,'会超过该部门本回合预算，请重新核定')
      o.budgetOffice=a.dept
   }
   if(inBattle(o.type)&&o.enable)ensure(!field(c.id)?.units.some(k=>o.units.includes(k)),'这组部队正在持续委任，请先停止持续指挥')
   if(inBattle(o.type)&&o.enable)ensure(a.duty==='副官'||o.units.every(k=>!c.groups.some(g=>g.units.includes(k)&&g.owner!==a.id)),'编组授权已变化')
   ensure(!all().some(x=>x.orders.some(y=>y.status==='sent')),'已有指令等待回执')
   publish(c,o,session,panelPermit)
 }else{
   executeLocal(c,o)
   receiptMessage(c,o)
 }
}
const ids=z.array(id).min(1).max(40)
// Only the in-process game adapter can supply this option. No HTTP or
// model-supplied parameter can change the provider or grant a game seat.
type GameSeat={prefs:Prefs,check:()=>void}
export async function command(input:unknown,abort:AbortSignal,write?:ChatWriter,seat?:GameSeat){
 seat?.check()
 const b=z.record(z.string(),z.unknown()).parse(input)
 const op=short.parse(b.op)
 let focus='',hint='',who='',added:string[]=[]
 let nativeGrant:{key:string,room:string,request:FieldRequest}|undefined
 if(op==='stopSteward'){
   revoke(id.parse(b.token))
   return {id:id.parse(b.id)}
 }
 if(op==='configure'){
   const book=id.parse(b.id)
   configureWeb(b)
   return {id:book}
 }
 if(op==='loadGame'||op==='joinLoad'||op==='bootGame'||op==='decideVersion'){
    const original=read(id.parse(b.id)),check=()=>{
      ensure(!abort.aborted&&current()===original.id&&read(original.id).rev===b.rev,'当前档案已经改变')
      ensure(!all().some(x=>field(x.id)||x.orders.some(o=>o.status==='sent')),'有操作仍在执行，请稍候')
    }
    check()
    const l=liveState()
    if(op==='decideVersion'){
       const request=id.parse(b.request),accept=z.boolean().parse(b.accept)
       const ticket=warningTicket(original,l,request)
       if(accept){
          const data=await localSave(ticket.key)
          ensure(!data.multi&&!data.warning&&data.digest===ticket.digest,'存档已更改，请返回主菜单重新选择')
          check()
       }
       decideVersion(original,liveState(),request,accept)
       return {id:original.id,hint:accept?'已仅为此档确认旧版提示，等待游戏复核。':'已取消载入。'}
    }
    if(op==='joinLoad'){
       acceptArrival(original,l,id.parse(b.request))
       const connected=attach()
       ensure(connected.source==='live'&&connected.session===l?.session&&connected.token===original.token,'存档已切换，请核对游戏')
       revoke();put('last',connected.id)
       return {id:connected.id,hint:'已核实战役与存档标记，接回第 '+connected.turn+' 回合'}
    }
    const m=menuState(original,l),key=id.parse(b.key)
    ensure(b.confirm===true&&!l,'请选择单机存档并确认')
    if(op==='bootGame')ensure(!m&&canBoot(),'游戏已经打开或刚刚启动，请等待主菜单')
    else ensure(m?.ready&&b.session===m.session,'仅可在单机主菜单确认读档')
    const candidate=scan().find(x=>x.key===key)
    ensure(candidate?.location==='本地'&&candidate.file.endsWith('.save')&&candidate.file===b.file,'请选择当前列表中的本机单人存档')
    const data=await localSave(key)
    check()
    ensure(!data.multi&&data.digest&&!data.warning&&data.gold!=null&&!liveState(),'无法核实该档案或游戏已进入战役')
    if(b.fileCheck!==undefined)ensure(b.fileCheck===checkFile(original,key,data.digest),'确认后文件或战役已更换，请重新选择')
    if(op==='bootGame'){
      ensure(!menuState(original,null),'主菜单已打开，请直接载入游戏')
      const launch=await boot(key,data.digest,original.id)
      return {id:original.id,launch}
    }
    ensure(m?.ready,'主菜单已变化，请重新选择')
    if(b.launch!==undefined)verifyBoot(b.launch,key,data.digest,original.id)
    const snapshot=fromFile(data)
    ensure(snapshot.source==='save'&&snapshot.digest===data.digest,'存档快照已经变化')
    const request=loadFromMenu({...snapshot,file:candidate.file},liveState(),key,m.session)
    revoke();put('last',snapshot.id)
    return {id:snapshot.id,request,hint:'已请求游戏载入，等待战役读回'}
 }
 if(['attach','manual','file','choose'].includes(op)){
   const c=op==='attach'?attach():op==='manual'?persist(createCampaign({source:'manual',name:short.parse(b.name),map:short.parse(b.map),race:short.parse(b.race),faction:'manual',turn:z.number().int().positive().max(99999).parse(b.turn)})):op==='file'?fromFile(await localSave(id.parse(b.key))):read(id.parse(b.id))
   const record=c.source==='save'&&match(c,liveState())?attach():c
   revoke()
   put('last',record.id);return {id:record.id}
 }
 const c=read(id.parse(b.id||current()))
 ensure(b.rev===c.rev||op==='recall'||op==='stopField','战役已更新，请检查最新状态后重试')
 const l=liveState()
 if(c.depth==='off')ensure(['policy','seen','recall','stopField'].includes(op),'本战役已关闭政务，请在议会设置中启用')
 if(l&&l.session===c.session&&l.kind==='campaign'&&l.active&&l.turn===c.turn&&match(c,l)){
   recordTerritory(c,l)
   reconcile(c,l.towns)
 }
 if(l?.kind==='battle'&&match(c,l))updateBattle(c,l)
 else if(l)applyLive(c,l)
 const currentRoom=()=>room(c,id.parse(b.room))
 const end=(owner:string,target:string)=>{
    ensure(l&&(c.id===current()||seat&&op==='endTurn'&&owner==='chair'&&c.source==='live')&&l.kind==='campaign'&&match(c,l)&&l.active&&l.turn===c.turn&&l.session===b.session&&b.turn===c.turn,'当前实机或回合已更换')
    ensure(!all().some(x=>x.orders.some(y=>y.status==='sent')),'尚有其他指令等待游戏回执')
    ensure(!c.orders.some(o=>o.type==='endTurn'&&o.turn===c.turn&&o.status==='confirmed'&&o.session===l.session),'本回合已结束')
    const r=c.rooms.find(x=>x.mode==='council'&&x.turn===c.turn)
    ensure(r,'未找到本回合议会')
    const delegated=owner!=='chair'
    const o:Order={id:uid(),type:'endTurn',owner,delegated,room:r.id,title:'结束第 '+c.turn+' 回合',detail:delegated?'秘书按授权请求结束回合':'主席确认结束本回合',turn:c.turn,amount:0,units:[],target,enable:true,at:Date.now(),result:'',status:'passed'}
    publish(c,o,l.session);c.orders.unshift(o)
 }
 switch(op){
  case 'authorizeSteward':{
    ensure(c.id===current(),'只能委托当前档案')
    return {id:c.id,term:authorize(c,l,b)}
  }
  case 'stewardStep':{
    ensure(c.id===current(),'已切换议会，原授权终止')
    if(b.action==='consult'||b.action==='notice'){
      const {step}=verifyStep(c,l,b)
      if(b.action==='consult')return command({...b,op:'say',room:step.target},abort,write)
      return command({...b,op:'notice',notice:step.target},abort,write)
    }
    try{hint=runStep(c,l,b,issue,end)}catch(err){revoke(b.token);throw err}
    break
  }
  case 'follow':{
    ensure(c.id===current()&&l?.session===b.session&&l&&c.faction===l.faction,'当前窗口与游戏来源不符')
    if(l.kind==='battle'){
      ensure(l.active&&l.origin?.id===b.encounter&&linkedCampaign(c,l),'不是来自本战役的战斗')
      const target=attach()
      ensure(target.parent===c.id&&target.session===l.session&&target.origin?.id===b.encounter,'战场来源未核实')
      put('last',target.id);return {id:target.id}
    }
    ensure(c.source==='encounter'&&c.parent&&c.origin&&c.origin.id===b.encounter&&l.encounters?.length,'没有对应的战后战役')
    const back=read(c.parent)
    ensure(match(back,l)&&back.source==='live'&&back.encounters?.some(e=>(e.id===b.encounter||e.origin===b.encounter)&&l.encounters?.some(x=>x.id===e.id)),'原战役已更换')
    put('last',back.id);return {id:back.id}
  }
  case 'supplement':{
   ensure(l?.kind==='campaign'&&c.source==='live'&&match(c,l)&&c.turn===l.turn,'仅限当前实机战役')
   const save=await localSave(id.parse(b.key))
   ensure((save.token?.startsWith('ccsave'+l.session+'-')||save.token===l.token)&&!save.multi&&save.turn===l.turn&&save.faction===l.faction&&save.towns?.length,'此存档无法确认为本场本回合的存档')
   const now=liveState()
   ensure(now&&match(c,now)&&c.turn===now.turn&&read(c.id).rev===c.rev,'期间游戏已变化，请重试')
   c.supplement={file:save.file!,token:save.token!,turn:l.turn,at:Date.now(),towns:save.towns!,armies:save.armies||[]}
   if(!now.armies&&save.armies){c.armies=save.armies.map(a=>({...a,snapshot:true}));c.armyCount=c.armies.length}
   applyLive(c,now)
   hint='已核对存档来源，缺失的地区资料已补充';break
  }
  case 'council':{
   const m=z.enum(['team','battle','council']).parse(b.mode)
   if(m==='council')ensure(!c.rooms.some(x=>x.mode==='council'&&x.turn===c.turn),'本回合已有常务会议，请另开专题会')
   const r=makeRoom(c,m,ids.parse(b.members),short.parse(b.title),short.parse(b.topic))
   focus=r.id;break
  }
  case 'dm':focus=privateRoom(c,id.parse(b.role)).id;break
  case 'seen':currentRoom().unread=0;break
  case 'agenda':{
   const r=currentRoom();ensure(r.mode!=='private'&&r.stage!=='休会','本会议已结束')
   const members=ids.parse(b.members)
   for(const k of members)ensure(role(c,k).kind===(r.mode==='battle'?'battle':'strategy'),'成员层级不符')
   r.title=short.parse(b.title);r.topic=short.parse(b.topic)
   r.members=unique(members);r.queue=[...r.members]
   addMsg(c,r,'chair','本次议题：'+r.topic+'。出席：'+r.members.map(i=>role(c,i).name).join('、')+'。','召集')
   break
  }
  case 'stage':{
   const r=currentRoom();ensure(r.mode!=='private'&&r.turn===c.turn,'只能主持本回合会议')
   r.stage=z.enum(stages).parse(b.stage);r.queue=r.stage==='休会'?[]:r.members.filter(k=>c.roles.some(a=>a.id===k&&!a.archived))
   if(r.stage==='休会')addMsg(c,r,'chair','本次会议结束。决议交各部门办理，办理结果记入会议档案。','散会')
   break
  }
  case 'battleStep':{
    const step=z.enum(['start','finish','return']).parse(b.step)
    ensure(c.id===current()&&c.source==='encounter'&&l?.kind==='battle'&&l.session===b.session&&match(c,l)&&b.confirm===true,'请在当前战场确认本次操作')
    ensure(c.parent&&c.origin&&l.origin?.id===c.origin.id&&b.encounter===c.origin.id&&l.battle?.step===step&&!l.unlinked,'该场战斗没有可用的阶段操作')
    ensure(!field(c.id)&&!l.units.some(x=>x.leased),'请先收回委任，等待游戏交还部队')
    ensure(!all().some(x=>x.orders.some(o=>o.status==='sent')),'请先等待上一项回执')
    ensure(!c.orders.some(o=>o.type==='battleStep'&&o.target===step&&o.status!=='failed'),'本阶段已提交，请在游戏中核实')
    const r=c.rooms.find(x=>x.mode==='battle')
    ensure(r,'未找到战术会议')
    const o:Order={id:uid(),type:'battleStep',owner:'chair',room:r.id,title:battleSteps[step],detail:'主席确认'+battleSteps[step],turn:c.turn,amount:0,units:[],target:step,enable:true,at:Date.now(),status:'passed',result:''}
    publish(c,o,l.session);c.orders.unshift(o)
    hint='已请求'+battleSteps[step]+'，等待实机回读';break
  }
  case 'treaty':{
    ensure(c.source==='live'&&!c.multi&&c.id===current()&&l?.kind==='campaign'&&!l.active&&l.session===b.session&&l.turn===c.turn&&match(c,l)&&!b.action&&b.confirm===true,'请由主席在本次外交来访中确认答复')
    const v=l.visit
    ensure(v?.simple&&v.id===b.visit&&v.name===b.name&&v.party===b.party&&v.leader===b.leader&&b.term==='nap'&&typeof b.accept==='boolean','当前来访方或条款变化，请在游戏中核对')
    ensure(!l.notice&&!l.capture&&!l.encounters?.some(e=>e.stage!=='closed'),'请先处理战役事件')
    ensure(!all().some(x=>x.orders.some(o=>o.status==='sent'))&&!c.orders.some(o=>o.type==='treaty'&&o.target===v.id),'已提交答复，请等待游戏结果')
    const r=c.rooms.find(x=>x.mode==='council'&&x.turn===c.turn)
    ensure(r,'未找到本回合的会议')
    const o:Order={id:uid(),type:'treaty',owner:'chair',room:r.id,title:(b.accept?'接受':'拒绝')+v.name+'的互不侵犯协议',
      detail:'双方只提出互不侵犯协议。答复以本次来访为限，未授权其他协议或款项。',turn:c.turn,amount:0,units:[v.party,'nap'],
      target:v.id,enable:b.accept,at:Date.now(),status:'passed',result:''}
    publish(c,o,l.session);c.orders.unshift(o)
    hint='答复已送出，等待核对外交结果';break
  }
  case 'ruling':{
    ensure(c.source==='live'&&c.id===current()&&l?.kind==='campaign'&&l.active&&match(c,l)&&l.session===b.session&&l.turn===c.turn&&b.confirm===true&&!b.action,'请由主席在当前回合确认该事件')
    const n=l.notice
    ensure(n?.kind==='dilemma'&&n.id===b.notice&&!l.encounters?.some(e=>e.stage!=='closed')&&!l.capture,'事件已变化，请重新核对')
    const option=n.options?.find(x=>x.key===b.option&&x.enabled)
    ensure(option&&n.options&&n.options.length>=2&&option.title===b.title&&option.effect===b.effect,'选项、代价或可用状态已经变化')
    ensure(!all().some(x=>x.orders.some(o=>o.status==='sent')),'上一项操作尚未回读')
    ensure(!c.orders.some(o=>o.type==='ruling'&&o.target===n.id)&&!l.rulings?.some(x=>x.id===n.id),'已提交，请在游戏中核实选择')
    const r=c.rooms.find(x=>x.mode==='council'&&x.turn===c.turn)
    ensure(r,'未找到本回合常务会议')
    const o:Order={id:uid(),type:'ruling',owner:'chair',room:r.id,title:(n.title+' · '+option.title).slice(0,80),detail:option.effect,turn:c.turn,amount:0,units:[option.key],target:n.id,enable:true,at:Date.now(),status:'passed',result:''}
    publish(c,o,l.session);c.orders.unshift(o)
    hint='等待游戏确认所选分支';break
  }
  case 'notice':{
    const delegated=b.action==='notice'&&verifyStep(c,l,b).step.target===b.notice
    ensure(c.source==='live'&&c.id===current()&&l?.kind==='campaign'&&l.active&&match(c,l)&&l.session===b.session&&l.turn===c.turn&&(b.confirm===true||delegated),'请在当前回合查收通知')
    const n=l.notice
    ensure(n?.ready&&n.id===b.notice&&!l.encounters?.some(e=>e.stage!=='closed'),'消息已变化或需要在游戏中选择')
    ensure(!all().some(x=>x.orders.some(o=>o.status==='sent')),'上一项操作尚未回读')
    ensure(!c.orders.some(o=>o.type==='notice'&&o.target===n.id&&o.status!=='failed'),'已经查收，请在游戏中核实')
    const r=c.rooms.find(x=>x.mode==='council'&&x.turn===c.turn)
    ensure(r,'未找到本回合常务会议')
    const owner=delegated?c.roles.find(a=>a.duty==='秘书'&&activeRole(c,a)&&r.members.includes(a.id))?.id:'chair'
    ensure(owner,'秘书已离席')
    const o:Order={id:uid(),type:'notice',owner,delegated,room:r.id,title:n.title.slice(0,80),detail:n.text||n.title,turn:c.turn,amount:0,units:[],target:n.id,enable:true,at:Date.now(),status:'passed',result:''}
    publish(c,o,l.session);c.orders.unshift(o)
    hint='等待游戏收起通知';break
  }
  case 'cityResult':case 'occupy':{
    ensure(c.source==='live'&&c.id===current()&&l?.kind==='campaign'&&l.session===b.session&&match(c,l)&&l.turn===c.turn&&b.confirm===true,'请在本次单人战役中确认')
    const site=l.capture,review=b.op==='cityResult'
    const option=review?site?.review?'review':undefined:site?.option
    ensure(site&&site.id===b.encounter&&site.region===b.region&&option&&(review?b.option===undefined:b.option===option),'战损确认或城镇处置选项已变化，请核实')
    ensure(!all().some(x=>x.orders.some(o=>o.status==='sent'))&&!c.orders.some(o=>o.type===b.op&&o.target===site.id&&o.status!=='failed'),'已提交，请核对回执')
    const r=c.rooms.find(x=>x.mode==='council'&&x.turn===c.turn)
    ensure(r,'未找到本回合常务会议')
    const o:Order={id:uid(),type:review?'cityResult':'occupy',owner:'chair',room:r.id,title:(review?'核阅战损 · ':'占领 ')+site.name,detail:(review?'仅查阅处置选项 · ':'主席批准正常占领 ')+site.name,turn:c.turn,amount:0,units:[site.region,option],target:site.id,enable:true,at:Date.now(),result:'',status:'passed'}
    publish(c,o,l.session);c.orders.unshift(o);hint=review?'等待游戏提供处置选项':'已请求占领，等待实机确认归属';break
  }
  case 'battleChoice':{
    ensure(c.source==='live'&&c.id===current()&&l?.kind==='campaign'&&match(c,l)&&l.session===b.session&&l.turn===c.turn&&b.confirm===true,'请选择当前战役并确认战斗方式')
    const type=z.enum(['fight','resolve','prize']).parse(b.choice)
    const e=l.encounters?.find(x=>x.stage===(type==='prize'?'post':'pending')&&x.id===b.encounter)
    const selected=type==='prize'?e?.options?.find(x=>x.key===b.option):undefined
    ensure(e&&(type==='prize'?!!selected:type==='fight'?e.manual:e.auto),'当前战况不支持这项选择')
    ensure(!all().some(x=>x.orders.some(o=>o.status==='sent')),'上一项指令尚未回读')
    ensure(!c.orders.some(o=>o.target===e.id&&(type==='prize'?o.type==='prize':o.type==='fight'||o.type==='resolve')&&o.status!=='failed'),'选择已提交，请在游戏中核实，避免重复')
    const r=c.rooms.find(x=>x.mode==='council'&&x.turn===c.turn)
    ensure(r,'未找到本回合常务会议')
    const o:Order={id:uid(),type,owner:'chair',room:r.id,title:(selected?.name||(type==='fight'?'实时作战':'自动结算'))+' · '+e.opponent,detail:selected?'战后处置 · '+selected.name:'主席指定本场处理方式',turn:c.turn,amount:0,units:selected?[selected.key]:[],target:e.id,enable:true,at:Date.now(),status:'passed',result:''}
    publish(c,o,l.session);c.orders.unshift(o)
    hint='已提交本场选择，等待游戏加载或结算';break
  }
  case 'endTurn':{
    ensure((c.source==='live'||c.source==='save')&&l&&match(c,l)&&l.active&&l.session===b.session&&l.turn===c.turn&&b.turn===c.turn&&!c.multi,'当前游戏、回合或档案不匹配')
    const t=l.control
    ensure(t&&t.state!=='blocked'&&b.confirm===true,'请先在游戏内处理当前提示')
    const target=[t.state,t.count,t.notification].join(',')
    ensure(b.target===target,'待办事项已变化，请重新检查')
    ensure(b.noted===true||t.state==='ready'&&!c.orders.some(o=>o.turn===c.turn&&['pending','passed'].includes(o.status)),'请先确认未结事项')
    end('chair',target)
    hint='已请求结束回合，以游戏回读为准';break
  }
  case 'turn':{
   ensure(c.source==='demo'||c.source==='manual','实机回合由游戏推进，离线快照请另载新档')
   if(c.source==='demo')c.gold=(c.gold||0)+(c.income||0)
   focus=newTurn(c,c.turn+1).id
   break
  }
  case 'say':{
   const r=currentRoom()
   ensure(r.stage!=='休会','会议已休会，请另开会议或继续讨论')
   const scheduled=b.action==='consult'?verifyStep(c,l,b):undefined
   if(scheduled)ensure(c.id===current()&&scheduled.step.target===r.id&&!r.consulted&&!b.text&&!b.retry&&!b.revisionOf,'授权或发言名单已变化')
   const retry=b.retry?id.parse(b.retry):''
   const resume=retry?interruptedDebate(r,c.turn):undefined
   const prior=retry?(resume?.question||r.messages.at(-1)):undefined
   if(retry)ensure(prior?.id===retry&&prior.role==='chair'&&prior.turn===c.turn&&prior.recipients?.length&&
     (!prior.debate||resume),'仅可重试本会场最后一条未获答复的消息或继续当前辩论')
   const q=prior?.body||z.string().trim().max(4000).parse(b.text||'')
   ensure(!looksSecret(q),'请在服务设置中输入密钥，不能发送到聊天。')
   const canSpeak=(id:string)=>{const a=c.roles.find(x=>x.id===id);return !!a&&!a.archived&&(!a.legend||activeRole(c,a))}
   const seated=r.members.filter(canSpeak),waiting=r.queue.filter(canSpeak)
   const tag=r.mode==='private'?{ids:[],body:q,all:false,error:''}:mentions(q,seated.map(k=>member(c,r,k)))
   ensure(!tag.error,tag.error||'点名有误')
   const cycle=waiting.length?waiting:seated
   const selected=scheduled?.step.units||resume?.remaining||prior?.recipients||(tag.ids.length?tag.ids:b.speakers?ids.parse(b.speakers):b.speaker?[id.parse(b.speaker)]:[])
   const speakers=selected.length?selected:b.everyone===true?seated:b.round===true?cycle.slice():cycle.slice(0,1)
   ensure(speakers.length&&speakers.length<=40&&unique(speakers).length===speakers.length&&
     (r.mode!=='private'||speakers.length===1),'请核对发言名单')
   for(const k of speakers){member(c,r,k);ensure(canSpeak(k),'该领主已暂停参政或去向待核，可在角色库查看档案')}
   ensure(!abort.aborted,'本轮已停止')
   const client=b.client?z.uuid().parse(b.client):undefined
   ensure(!client||!r.messages.some(x=>x.client===client),'此消息已送达，请勿重复提交')
   const individual=b.requests!==undefined||!!resume
   if(individual){
     ensure(!scheduled&&!b.action&&!b.round&&!b.revisionOf&&q&&(!retry||resume)&&
       (r.mode==='team'||r.mode==='council')&&(speakers.length>=2||resume),'请在战略群聊中点名至少两位进行逐席辩论')
     ensure(b.requests===speakers.length&&(!resume||resume.replies.every(m=>canSpeak(m.role))),'发言名单或请求次数已变，请重新核对')
     ensure(settings().provider!=='offline','逐席辩论需要连接模型，本地规则无需逐人请求')
   }
   const callOnly=!prior&&!b.discuss&&!b.revisionOf&&!b.round&&!b.everyone&&r.mode==='private'&&speakers.length===1&&
     ['秘书','组织'].includes(member(c,r,speakers[0]).duty)&&agendaOnly(tag.body)&&wantsStaff(tag.body,c)
   const discuss=individual||!!prior?.discuss||b.discuss===true||discussionOnly(tag.body)||speakers.some(k=>!!member(c,r,k).expert)||
     (!q&&!scheduled&&!!r.messages.findLast(m=>m.role==='chair'&&m.turn===c.turn)?.discuss)
   const search=!discuss&&!scheduled&&!b.everyone&&!b.round&&!b.revisionOf&&speakers.length===1&&r.mode!=='battle'&&c.source!=='encounter'&&expertRequest(tag.body)
   if(search&&!selected.length&&r.mode!=='private'){
     const contact=r.members.map(k=>member(c,r,k)).filter(a=>canIntroduce(c,a)).sort((a,b)=>Number(b.duty==='秘书')-Number(a.duty==='秘书'))[0]
     if(contact)speakers[0]=contact.id
   }
   const direct=!search&&!discuss&&speakers.length===1&&!b.round&&!b.revisionOf&&l?.active&&match(c,l)&&l.turn===c.turn
   const tactical=direct&&fieldSpeech(c,r,tag.body,selected.length?speakers[0]:undefined,!!seat)
   if(tactical)speakers[0]=tactical.owner.id
   const dispatch=direct&&!tactical&&speechOrder(c,r,tag.body,selected.length?speakers[0]:undefined)
   if(dispatch&&!selected.length&&r.members.includes(dispatch.owner.id))speakers[0]=dispatch.owner.id
   const revision=b.revisionOf?c.orders.find(o=>o.id===b.revisionOf&&o.room===r.id&&o.status==='returned'&&o.turn===c.turn&&o.slate):undefined
   const staffing=!!(q&&!search&&!tactical&&!dispatch&&!scheduled&&(!discuss||callOnly)&&!b.everyone&&!b.round&&speakers.length===1&&c.source!=='encounter'&&r.mode!=='battle'&&(revision||wantsStaff(tag.body,c)))
   const allowed=(a:Role)=>a.kind==='strategy'&&['秘书','组织'].includes(a.duty)&&activeRole(c,a)
   if(staffing&&!selected.length&&r.mode!=='private'){
     const seats=r.members.map(k=>member(c,r,k)).filter(allowed)
     const who=seats.find(a=>a.id===revision?.owner)||seats.find(a=>a.duty==='秘书')||seats[0]
     if(who)speakers[0]=who.id
   }
   const executive=staffing&&allowed(member(c,r,speakers[0]))?member(c,r,speakers[0]):undefined
   let message=prior
   if(scheduled){
     r.consulted='started'
     persist(c)
   }
   if(q&&!message){
     message=addMsg(c,r,'chair',q)
     message.recipients=speakers.slice();message.client=client
     if(discuss&&!callOnly)message.discuss=true
     if(individual){message.debate=message.id;message.debateAgenda=agenda(r)}
     if(r.mode!=='private')message.recipientNames=speakers.map(k=>member(c,r,k).name)
     persist(c)
   }
   write?.({type:'accepted',speakers,message,rev:c.rev})
   if(tactical){
     let {body,draft,request,owner}=tactical
     if(draft){
       try{
         const relay=r.mode==='private'&&draft.type==='group'&&owner.id!==draft.owner?owner:undefined
         const o=addOrder(c,r,draft,undefined,relay)
         if(tactical.releaseGroup)o.releaseGroup=tactical.releaseGroup
         o.session=c.session;hint='战术指令待批准'
       }
       catch(e){body=e instanceof Error?e.message:'指令需要重新核对';draft=undefined}
     }
     if(seat&&(draft||request))body=body.replace(/(?:请您裁定|请核对队伍并授权，确认前仍由您指挥)。$/,'')
     const line=addMsg(c,r,owner.id,body,seat&&(draft||request)?'拟令':draft?'请示':request?'请授权':'核对','本地副官')
     // A native grant lives in the current seat until decided. A past
     // speech must never re-open its authorization button on the website.
     if(request&&seat)nativeGrant={key:line.id,room:r.id,request}
     else if(request)line.request=request
     write?.({type:'speech',role:owner.id,delta:line.body})
     added.push(line.id);reserveSlots(r,[owner.id]);break
   }
   if(dispatch){
     const {draft}=dispatch
     const who=speakers[0]
     const via=r.mode==='private'&&who!==draft.owner?member(c,r,who):undefined
     const o=addOrder(c,r,draft,undefined,via)
     const forward=who!==draft.owner?'拟交'+dispatch.owner.name+'（'+dispatch.owner.title+'）承办。':''
     const civil=draft.type==='research'||localAction(draft.type)
     const intro=c.race==='绿皮'?'老大，俺把命令写好了。':c.race==='野兽人'?'兽王，兽群等你的话。':c.race==='高等精灵'?'殿下，已核对'+(civil?'可办事项。':'军团与地图。'):civil?'已按实情拟案。':'已按当前军情拟令。'
     const line=addMsg(c,r,who,intro+forward+(civil||armyOption(draft.type)?'':'军团 #'+o.units[0]+' 将')+draft.detail.replace(/([^。！？…])$/,'$1。')+(seat?'':c.race==='绿皮'?'干不干，老大？':c.race==='野兽人'?'你点头，我就去办。':'请您裁定。'),seat?'拟令':'请示',civil?'本地政令':'本地军令')
     write?.({type:'speech',role:who,delta:line.body})
     added.push(line.id);reserveSlots(r,[who]);hint=(civil?'政令':'军令')+'已呈报，待你批准';break
   }
   const p=seat?tuning(seat.prefs,speakers.length===1?member(c,r,speakers[0]):undefined):settings()
   if(search){
      const by=member(c,r,speakers[0]),{hired,waiting}=acquaintance(c,search)
      const calls:ModelCall[]=[]
      let body='',stance='引荐',source='本地名册'
      if(!canIntroduce(c,by))body='这件事请交给秘书或组织官，我只管本职。'
      else if(hired){
        who=hired.id
        body=hired.title+' '+hired.name+' 已经在任，可直接请教。'
      }else if(waiting){
        body=waiting.target+' 的聘书还在批件里，暂不另拟。'
        stance='待办'
      }else{
        const a=applicant(c,by,search)
        const idea='物色一位专门答疑的原创顾问。使用本族称谓和口吻，称呼玩家为'+realm(c.race).leader+'。不要出现主席、模型、数据、读数等现代术语。不授军政实权，不虚构本局经历。姓名不超过八字。job 用一两句话写最拿手的本事，40字以内。'+(search.field==='lore'?'熟悉中古战锤各族和历史，严分传说与本局，引用资料要诚实。':'请按专长拟一个有本族特色的顾问称号。')+'招贤原话：'+tag.body
        write?.({type:'status',text:'正在物色人选'})
        const design=p.provider==='offline'?undefined:await designRole(p,c,a,idea,abort,calls)
        abort.throwIfAborted()
        seat?.check()
        ensure(read(c.id).rev===c.rev,'期间名册已更新，未增聘人选。')
        const o=introduce(c,r,by,a,design)
        body=realm(c.race).leader+'，我举荐'+a.name+'担任'+o.title+'。'+a.job
        stance='荐贤'
        source={codex:'Codex',openai:'OpenAI API',compatible:'兼容 API',offline:'本地秘书'}[p.provider]
        hint='已拟聘书'
      }
      const line=addMsg(c,r,by.id,body,stance,source)
      if(calls.length)line.calls=calls
      write?.({type:'speech',role:by.id,delta:body})
      added.push(line.id);reserveSlots(r,[by.id]);break
   }
   if(individual&&message){
     const speakerSource={codex:'Codex',openai:'OpenAI API',compatible:'兼容 API',offline:'本地规则'}[p.provider]
     const start=r.messages.indexOf(message),book=current()
     const total=message.recipients!.length
     const stillCurrent=()=>{
       abort.throwIfAborted()
       ensure(read(c.id).rev===c.rev&&current()===book&&JSON.stringify(settings())===JSON.stringify(p),
         '战役或模型已变化，已停止辩论。已完成的发言仍保留在原会议')
     }
     for(const [index,k] of speakers.entries()){
       stillCurrent()
       const previous=r.messages.slice(start+1).map(m=>({name:m.name,title:m.title,stance:m.stance,body:m.body.slice(0,480)}))
       const position=previous.length+1
       write?.({type:'status',seat:index+1,text:member(c,r,k).name+(previous.length?' 正在听取前席意见':' 正在斟酌开场意见')})
       // Give each seat a fresh request with only its role, this room's
       // authorised history and the actual preceding, committed statements.
       const before={...r,messages:r.messages.slice(0,start)}
       const a=await speak(c,before,[k],q,p,abort,write,true,false,{previous,position,total})
       stillCurrent()
       const speech=a.speeches[0]
       const m=addMsg(c,r,k,speech.body.slice(0,2600),speech.stance.slice(0,10),speakerSource)
       m.debate=message.id
       if(a.calls?.length)m.calls=a.calls
       added.push(m.id)
       reserveSlots(r,[k])
       message.debateAgenda=agenda(r)
       // Commit only this verified seat. A cancelled or malformed later
       // response cannot replay earlier speakers or generate a game command.
       if(index<speakers.length-1)persist(c)
     }
     hint='逐席辩论已结束。需要办理时请单独交办'
     break
   }
   const before=message?{...r,messages:r.messages.slice(0,-1)}:r
   if(executive){
     const changed=revision?.slate?{request:revision.slate.request,comment:revision.comment||''}:undefined
     const request=changed?(changed.request+'\n最新批示为'+changed.comment).slice(-4000):tag.body
     const advice=await organize(c,before,executive,tag.body,p,abort,write,changed)
     ensure(!abort.aborted,'本轮已停止')
     seat?.check()
     ensure(read(c.id).rev===c.rev,'期间战役已更新，请按最新名册重拟')
     let tail='',made=false
     try{
       if(callOnly){
          const {depth,regime,steps,question}=advice.arrangement
          ensure(depth==='keep'&&regime==='keep'&&steps.length===1&&steps[0].action==='meeting',question||'本次只办召集，请核对参会者和议题。')
       }
       const o=offer(c,r,executive.id,request,advice.arrangement,revision?.id)
       tail=o.slate!.summary+(seat?'':'请您过目，批复后再办理。')
       hint=organizationSheet(o.slate)?'组织方案已呈报':'任免清单已呈报';made=true
     }catch(e){
       tail=e instanceof z.ZodError?'姓名、职务或职责太长，请简化后再议。':e instanceof Error?e.message:'人事安排需进一步核实。'
       hint='已核对名册，未生成任免案'
     }
     if(!advice.body)tail=realm(c.race).leader+'，'+tail
     else tail='\n'+tail
     const line=addMsg(c,r,executive.id,advice.body+tail,made?'拟任':'核对',{codex:'Codex',openai:'OpenAI API',compatible:'兼容 API',offline:'本地秘书'}[p.provider])
     if(advice.calls?.length)line.calls=advice.calls
     write?.({type:'speech',role:executive.id,delta:tail})
     added.push(line.id);reserveSlots(r,[executive.id]);break
   }
   const subject=!scheduled?q:p.provider==='offline'?'本回合有哪些变化与要务？':'按已授权的新回合例会议程，请各自汇报自上回合起的变化和要务，彼此回应。若有必要，合议一项可获批准的非军事政务卡。没有合适项目则只汇报。'
   const answer=await speak(c,before,speakers,subject,p,abort,write,discuss,!scheduled,undefined,!!seat)
   ensure(!abort.aborted,'本轮已停止')
   seat?.check()
   const latest=read(c.id)
   ensure(latest.rev===c.rev,'期间战役已更新，已放弃旧回复，请重试')
   if(scheduled){
      ensure(activeGrant(scheduled.m,c,liveState(),current()),'托管授权结束，未写入过期意见')
      r.consulted='done'
      r.unread+=answer.speeches.length
   }
   if(c.source==='encounter'){
     c.orders=latest.orders
     const liveRoom=latest.rooms.find(x=>x.id===r.id)
     if(liveRoom)Object.assign(r,liveRoom)
     for(const other of c.rooms)if(other.id!==r.id)Object.assign(other,latest.rooms.find(x=>x.id===other.id)||{})
     c.terrain=latest.terrain;c.lostContacts=latest.lostContacts;c.report=latest.report;c.telemetry=latest.telemetry;c.units=latest.units;c.journal=latest.journal;c.battle=latest.battle
   }
   if(answer.speeches.length<speakers.length)hint=speakers.filter(k=>!answer.speeches.some(m=>m.role===k)).map(k=>member(c,r,k).name).join('、')+'尚未发言，本轮未生成提案'
   else if(answer.repaired&&!discuss)hint='本轮已补齐发言，如需拟案请另行交办'
   for(const line of answer.speeches){
     const m=addMsg(c,r,line.role,line.body.slice(0,2600),line.stance.slice(0,10),{codex:'Codex',openai:'OpenAI API',compatible:'兼容 API',offline:'本地规则'}[p.provider])
     if(line===answer.speeches[0]&&answer.calls?.length)m.calls=answer.calls
     added.push(m.id)
   }
   if(!discuss&&answer.proposal){
    try{const d=brief.parse(answer.proposal)
     if(scheduled)ensure(['reserve','tax','manage','build','edict','research','plan'].includes(d.type),'本轮例会仅收非军事政务卡')
     if(answer.nomination&&d.type==='staff'&&!d.detail.trim()&&d.title===answer.nomination.title&&d.target===answer.nomination.scope)d.detail=answer.nomination.name
     const o=addOrder(c,r,d,answer.nomination)
     if(b.revisionOf&&c.orders.some(x=>x.id===b.revisionOf&&x.status==='returned'&&x.room===r.id))o.revisionOf=String(b.revisionOf)
     hint='新提案待裁决'}catch{hint='发言已记录，建议未通过权限或格式检查，请手动拟案'}
   }
   reserveSlots(r,answer.speeches.map(s=>s.role))
   break
  }
  case 'draft':{
   const o=addOrder(c,currentRoom(),brief.parse(b.draft))
   if(b.revisionOf){
     const prior=order(c,id.parse(b.revisionOf))
     ensure(prior.status==='returned'&&prior.room===o.room,'原件未退回或会议不符')
     o.revisionOf=prior.id
   }
   hint='已提交，等候裁决';break
  }
  case 'return':{
    const o=order(c,id.parse(b.order))
    ensure(o.status==='pending'&&o.turn===c.turn,'提案已处理或回合已变更')
    o.status='returned';o.comment=z.string().trim().min(1).max(600).parse(b.note)
    o.result='退回意见 · '+o.comment
    const r=room(c,o.room)
    addMsg(c,r,'chair','退回「'+o.title+'」，请根据批示修改后重报。'+o.comment,'批示')
    if(r.stage==='休会'){r.stage='讨论';r.queue=[...r.members]}
    if(r.members.includes(o.owner))r.queue=[o.owner,...r.queue.filter(x=>x!==o.owner)]
    focus=r.id;hint=o.slate?'原件已退回，可请承办人重拟':'原件已退回，可请承办人重拟或亲自改稿';break
  }
  case 'decide':{
   const o=order(c,id.parse(b.order))
   ensure(o.status==='pending'&&o.turn===c.turn,'提案已处理或回合已变更')
   o.status=b.pass===true?'passed':'declined'
   addMsg(c,room(c,o.room),'chair',(o.status==='passed'?'批准':'驳回')+'「'+o.title+'」'+(b.note?'。批示：'+short.parse(b.note):''),'裁决')
   if(o.status==='passed'&&b.execute===true){
     issue(c,o,String(b.session||''),b.panelPermit)
     const call=o.slate?.actions.find(a=>a.kind==='meeting')
     if(call)focus=call.key
     hint=call?'已召集专题会，等您主持':String(o.status)==='sent'?'已交给游戏，等待实机核对':'已批准并办理'
   }
   break
  }
  case 'issue':{
    const o=order(c,id.parse(b.order))
    issue(c,o,String(b.session||''),b.panelPermit)
    const call=o.slate?.actions.find(a=>a.kind==='meeting')
    if(call)focus=call.key
    break
  }
  case 'batch':{
   const r=currentRoom()
   const approved=c.orders.filter(o=>o.status==='passed'&&o.room===r.id&&!engineAction(o.type)&&o.type!=='invest').reverse()
   ensure(approved.length,'本会议没有可批量办理的议会事务')
   for(const o of approved)issue(c,o,'')
   hint='已办理 '+approved.length+' 项议会事务';break
  }
  case 'field':{
   ensure(seat||c.id===current(),'仅能对当前选中的实机场次持续委任')
   startField(c,currentRoom(),l,b,!!seat)
   hint='持续指挥已启用，限本场已选部队';break
  }
  case 'stopField':{
   ensure(field(c.id)?.session===b.session,'委任场次不符')
   stopField(c);hint='已停止续令，等待交还控制权';break
  }
  case 'recall':{
   if(field(c.id)){
     ensure(field(c.id)?.session===b.session,'委任场次不符')
     stopField(c);hint='已停止续令，将先收回持续委任的部队';break
   }
   ensure(c.source==='encounter'&&l?.session===c.session&&l?.session===b.session,'遭遇战会话不符')
   const r=currentRoom(),a=c.roles.find(x=>x.kind==='battle'&&activeRole(c,x))
   ensure(r.mode==='battle'&&a,'战术会场已失效')
   const keys=c.units.filter(x=>x.leased===true).map(x=>x.key)
   ensure(keys.length>0,'未发现仍在接管的单位')
   const o:Order={id:uid(),type:'delegate',owner:a.id,room:r.id,turn:c.turn,at:Date.now(),status:'passed',title:'收回临时指挥权',target:'',amount:0,enable:false,units:keys,detail:'主席手动收回临时指挥权',result:''}
   c.orders.unshift(o);issue(c,o,String(b.session));hint='正在收回指挥权';break
  }
  case 'release':{
   const i=c.groups.findIndex(g=>g.id===b.group);ensure(i>=0,'编组不存在')
   ensure(c.groups[i].units.every(k=>!c.units.some(u=>u.key===k&&u.leased)),'请先解除本组委任')
   c.groups.splice(i,1);hint='已收回编组授权';break
  }
  case 'policy':{
   c.note=z.string().max(2000).parse(b.note);c.personaEvents=b.events===true
   if(b.regime!==undefined)c.regime=z.enum(['auto','territory','mobile','mixed']).parse(b.regime)
   c.depth=z.enum(['off','central','province','town']).parse(b.depth??c.depth)
   staffByDepth(c)
   if(c.depth!=='off'&&c.source==='save')readSavedLords(c)
   if(c.depth!=='off'&&c.source!=='encounter'&&!c.rooms.some(r=>r.mode==='council'&&r.turn===c.turn))openTurn(c)
   hint=c.depth==='off'?'政务已关闭，保留档案':'议会设置已保存';break
  }
  case 'outcome':{
    const win=z.boolean().parse(b.win),text=short.parse(b.text)
    c.outcomes.push({turn:c.turn,win,text,source:'chair'})
    c.news.push('第'+c.turn+'回合 · 主席通报'+(win?'胜利':'失利')+' · '+text)
    hint='已记入战报，将影响最近四个回合的发言心态';break
  }
  case 'establish':{
    const d=establish(c,short.parse(b.scope))
    who=d.id;hint=d.name+'已配齐班子，未调用模型';break
  }
  case 'local':{
   const d=localOffice(c,short.parse(b.scope));who=d.id
   hint=d.name+'已设立';break
  }
  case 'office':{
   const v=office.parse(b.office),key=b.key?id.parse(b.key):uid()
   ensure(usable(c,v.scope),'不在本方辖区')
   chain(v.parent,s=>c.offices.find(a=>a.id===s)?.parent,key)
   const existing=c.offices.find(x=>x.id===key)
   if(existing)Object.assign(existing,v);else c.offices.push({...v,id:key})
   who=key;break
  }
  case 'generate':{
    const x=roleSchema.partial().parse({...b.role as object,name:undefined,title:undefined})
    const title=String((b.role as Role)?.title||'').trim().slice(0,80)||(x.duty==='自定义'?'议员':x.duty||'参议')
    const d=c.offices.find(a=>a.id===x.dept)||{id:'',name:'议会',scope:x.scope||'全境',parent:'',budget:0,job:x.job||'参加议事，提出独立意见并说明依据。',notes:''}
    let candidate=nominee(c,d,title)
    if(b.ai===true){
     const result=await designRole(settings(),c,{...x,title},String(b.idea||'').slice(0,500),abort)
     if(c.roles.some(a=>a.name===result.name))result.name=candidate.name
     candidate={...roleSchema.parse({...candidate,...result}),id:candidate.id}
    }
    return {id:c.id,candidate}
  }
  case 'commission':
  case 'revoke':{
    const f=c.armies.find(x=>x.key===b.key)
    ensure(f,'未找到该军团')
    const prev=c.commissions.find(x=>x.key===b.key&&!x.until)
    if(prev)prev.until=c.turn
    if(op==='commission'){
      const a=role(c,id.parse(b.who));authority(c,a)
      ensure(!a.expert,'特聘顾问只答疑，不带兵。')
      ensure(a.kind==='strategy','请选择战略官员')
      ensure(!a.legend||commandsForce(a,f),'传奇领主只能指挥本人实机所领的军团')
      const policy=z.enum(['manual','watch','request']).parse(b.policy)
      c.commissions.push({who:a.id,key:f.key,forceName:f.name,job:z.string().trim().min(1).max(500).parse(b.job),policy,from:c.turn})
      if(policy!=='manual'&&f.threats)armyNotice(c,f.key)
      hint='委任已登记，仍由你控制游戏'
    }else hint='已收回委任'
    break
  }
  case 'nominate':{
   const d=c.offices.find(x=>x.id===b.key);ensure(d,'请选择机构')
   return {id:c.id,candidate:nominee(c,d,short.parse(b.title))}
  }
  case 'role':{
   const v=roleSchema.parse(b.role)
   const key=b.key?id.parse(b.key):uid()
   const a=c.roles.find(x=>x.id===key)
   ensure(!a||a.kind===v.kind,'在任人员不能跨层级转换，请复制为新角色')
   ensure(!a?.legend||v.name===a.name&&v.kind==='strategy'&&v.duty===a.duty&&a.scope===v.scope&&a.title===v.title&&a.dept===v.dept,'本人的姓名、派系与职务由名册和任命决定，可编辑人设与画像')
   ensure(!a?.archived&&usable(c,v.scope),'人员或辖区不可用')
   chain(v.boss,s=>c.roles.find(a=>a.id===s&&!a.archived)?.boss,key)
   if(v.dept){
     const office=c.offices.find(d=>d.id===v.dept)
     ensure(office,'机构不存在')
     const prior=c.roles.find(x=>x.dept===v.dept&&x.title===v.title&&!x.archived&&x.id!==key)
     ensure(!prior||prior.id===b.replace&&prior.kind===v.kind,'该职位已有任职者，请确认换任')
     ensure(!prior||prior.id!==v.boss,'上级不能是将卸任的人员')
     if(/^[rp]:/.test(office.scope))v.scope=office.scope
   }
   if(a){
     if(v.dept!==a.dept||v.title!==a.title){
       if(v.dept)assign(c,a,v.dept,v.title,v.title===a.title?'平调':'调任');else endPost(c,a,'离任')
     }
     Object.assign(a,v)
   }else{
    const newRole:Role={...v,id:key};c.roles.push(newRole)
    if(v.dept){
      newRole.dept='';assign(c,newRole,v.dept,v.title,'新任')
      newRole.scope=v.scope;newRole.boss=v.boss
    }
   }
   if(b.saveTemplate===true&&!a?.legend)put('templates',[{...v,id:uid(),dept:'',boss:'',scope:''},...templates()])
   who=key;hint='角色卡已保存';break
  }
  case 'template':{
   const t=templates(),key=b.key?id.parse(b.key):uid()
   const v=roleSchema.parse(b.role)
   put('templates',[{...v,id:key,dept:'',boss:''},...t.filter(x=>x.id!==key)])
   hint='全局模板已保存';break
  }
  case 'removeTemplate':put('templates',templates().filter(x=>x.id!==b.key));break
  case 'legendSeat':{
   const a=role(c,id.parse(b.role))
   ensure(a.legend,'只调整本档核对过的传奇领主')
   const paused=z.boolean().parse(b.pause)
   a.legend.silenced=paused||undefined
   if(paused){
     for(const r of c.rooms)if(r.mode!=='private'&&r.stage!=='休会')r.queue=r.queue.filter(x=>x!==a.id)
     for(const o of c.orders)if(o.owner===a.id&&['pending','passed'].includes(o.status)){o.status='failed';o.result='本人已暂停参政，请重新交办。'}
   }
   hint=paused?'已暂停参政，保留传记与私聊记录':'已恢复参政，可另行邀请'
   break
  }
  case 'retire':{
   const a=role(c,id.parse(b.role))
   ensure(!a.legend,'传奇领主由游戏名册维护。可以暂停参政，保留本人和经历。')
   const method=z.enum(['辞职待命','永久离任','处决']).parse(b.method||'永久离任')
   ensure(c.roles.some(x=>x.kind===a.kind&&x.id!==a.id&&activeRole(c,x)),'至少保留一名该层级的在任人员')
   endPost(c,a,method)
   if(method!=='辞职待命'){a.archived=true;a.exit=method}
   c.groups=c.groups.filter(g=>g.owner!==a.id)
   for(const r of c.rooms)if(r.mode!=='private'&&r.stage!=='休会'){r.members=r.members.filter(k=>k!==a.id);r.queue=r.queue.filter(k=>k!==a.id);if(!r.members.length)r.stage='休会'}
   hint=method==='辞职待命'?'已回到人才库，保留记忆':'已永久离任，历史记录保留';break
  }
  default:throw Error('未知操作')
 }
 persist(c)
 return {id:c.id,focus,hint,who,added,nativeGrant}
}

