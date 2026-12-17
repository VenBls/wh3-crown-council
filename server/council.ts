import {projectFor,quoteText} from '../shared/construction.ts'
import {balances} from '../shared/resources.ts'
import {realm,regime} from '../shared/realms.ts'
import {route,checkCommander} from './theatre.ts'
import {digestTurn} from '../shared/brief.ts'
import {appoint,assign,authority,localOffice,nominee} from './personnel.ts'
import {randomUUID} from 'node:crypto'
import {comma,defaultSeat,seedDraft,localAction,engineAction,inBattle,activeRole,impact,scopeName, type Role,type Room,type Campaign,type Message,type Office,type Draft,type Order,type Live} from '../shared/model.ts'
import {raceOf} from './saves.ts'
import {loc} from './paths.ts'
export const uid=()=>randomUUID()
export function ensure(test:unknown,msg:string):asserts test{if(!test)throw Error(msg)}
export function role(c:Campaign,id:string){const r=c.roles.find(x=>x.id===id&&!x.archived);ensure(r,'请先任命或更换负责人');return r}
export function room(c:Campaign,id:string){const r=c.rooms.find(x=>x.id===id);ensure(r,'会议不在当前档案');return r}
export function member(c:Campaign,r:Room,id:string){ensure(r.members.includes(id),'该角色未出席');return role(c,id)}
import {seatCards} from '../shared/seats.ts'
export function cabinet(race:string,capital?:string,faction=''){
 const kit=realm(race),mobile=regime({race,faction})==='mobile'
 const base=mobile?'随军营地':capital||'待定据点'
 const offices:Office[]=[]
 const roles:Role[]=seatCards(race,faction).map(({office,...card},i)=>{
   const scope=i===5?base:card.kind==='battle'?'指定编组':'全境'
   const dept=card.kind==='battle'?'dept-marshal':'dept-'+card.id
   if(card.kind==='strategy')offices.push({id:dept,name:kit.offices[office],job:card.job,scope,parent:'',budget:0,notes:''})
   return {...defaultSeat(card.kind),...card,dept,boss:i===5?'coin':card.kind==='battle'&&i>6?'adj':'',scope}
 })
 return {offices,roles}
}
export function addMsg(c:Campaign,r:Room,id:string,body:string,stance='',source='议会记录'){
 const a=c.roles.find(a=>a.id===id)
 const m:Message={id:uid(),role:id,body,turn:c.turn,at:Date.now(),stance,source,name:a?.name,title:a?.title,avatar:a?.avatar,portrait:a?.portrait,seal:a?.seal}
 r.messages.push(m)
 // Compact old context per conversation, retaining all original messages separately.
 if(r.messages.length-r.compressed>26){
   const chunk=r.messages.slice(r.compressed,r.compressed+14).map(x=>(x.name||'主席')+'·'+x.body.slice(0,74))
   r.memory=(r.memory+'\n'+chunk.join('\n')).slice(-2300);r.compressed+=14
 }
 return m
}
export function makeRoom(c:Campaign,mode:Room['mode'],members:string[],title:string,topic:string,key:string=uid()){
 ensure(members.length&&new Set(members).size===members.length,'请选择至少一个不同的席位')
 const isBattle=mode==='battle'
 for(const id of members)ensure(mode==='private'||role(c,id).kind===(isBattle?'battle':'strategy'),'席位与会场不匹配')
 ensure(!c.rooms.some(r=>r.id===key),'会场已存在，请刷新后查看')
 const r:Room={id:key,mode,members,title,topic,queue:[...members],stage:mode==='private'?'讨论':'汇报',turn:c.turn,messages:[],memory:'',compressed:0,unread:0}
 c.rooms.unshift(r)
 return r
}
export function privateRoom(c:Campaign,id:string){
 const a=role(c,id)
 return c.rooms.find(x=>x.mode==='private'&&x.members[0]===id)||makeRoom(c,'private',[id],a.name+' · 私聊','私人会谈')
}
import {departmentAccount} from '../shared/accounts.ts'
import {postTitle} from '../shared/posts.ts'
import {edictDetail} from '../shared/edicts.ts'
import {advanced,validateMission} from './missions.ts'
export function addOrder(c:Campaign,r:Room,d:Draft,nomination?:Role,via?:Role){
 ensure(!['treaty','cityResult','occupy','battleStep','prize','notice','ruling','resolve','fight'].includes(d.type),'战斗与事件选择须由主席在当前实机窗口确认')
 ensure(d.type!=='endTurn','结束回合只能由主席在专用入口确认')
 const a=role(c,d.owner)
 ensure(!a.expert,'特聘顾问只答疑，军政事务请交给秘书。')
 authority(c,a,localAction(d.type)?d.target:undefined)
 ensure(r.stage!=='休会','该会议已归档')
 if(via&&d.type==='group'){
   ensure(c.source==='encounter'&&!c.multi&&c.session&&r.mode==='private'&&r.members.length===1&&
     via===role(c,r.members[0])&&via.kind==='battle'&&via.duty==='副官'&&a.kind==='battle'&&a.duty==='队长'&&
     c.rooms.some(x=>x.mode==='battle'&&x.turn===c.turn&&x.members.includes(a.id)),'只能由随军副官向当前军议队长分兵')
   authority(c,via)
 }else if(via){
   ensure(c.source==='live'&&!c.multi&&c.session&&r.mode==='private'&&r.members.length===1&&
     via===role(c,r.members[0])&&via.duty==='秘书'&&via.kind==='strategy'&&a!==via&&a.kind==='strategy'&&
     !/^[rp]:/.test(via.scope)&&!c.offices.some(x=>x.id===via.dept&&/^[rp]:/.test(x.scope)),'转办人须为当前会话的全境秘书')
   authority(c,via)
   ensure((['tax','manage','build','edict'].includes(d.type)&&a.duty==='内政')||
     (d.type==='research'&&a.duty==='科技')||
     (['march','assault','siege','skill','stance','muster','recruit','campBuild'].includes(d.type)&&['军事','将军'].includes(a.duty)),'承办人与转办事项不符')
 }else ensure(r.mode!=='private'||d.owner===r.members[0],'私聊只能交办给当前角色')
 const tactical=inBattle(d.type)
 ensure(['plan','report','hire'].includes(d.type)||(a.kind==='battle')===tactical,'负责人职责层级不匹配')
 ensure(r.mode==='private'||(r.mode==='battle')===(a.kind==='battle'),'请选择同层级的负责人')
 if(tactical)ensure(d.units.length>0&&new Set(d.units).size===d.units.length&&d.units.every(k=>c.units.some(u=>u.key===k)),'请指定当前名单中的部队')
 if(localAction(d.type)){
   const town=c.towns.find(t=>t.key===d.target);ensure(town,'请选择本方城镇')
   if(d.type==='build'){
     const project=projectFor(town,d.units,d.amount)
     ensure(project,'未找到同一槽位、报价、人口盈余和工期的可建项目')
     if(project.development)d.detail='将'+town.name+'升级为「'+project.name+'」。'+quoteText(project)+'。全省共用此项盈余，当前剩余 '+town.surplus+'，批准后预计余 '+(town.surplus!-project.development)+'。须亲批。'
     d.title=town.name+' · '+project.name
   }
   if(d.type==='edict'){
     const record=town.edicts?.find(x=>x.key===d.units[0])
     ensure(town.full&&record,'本方尚未完整控制该省或没有可用戒律')
     const active=town.edictKey||'-',selected=town.selectedEdictKey||'-'
     ensure(!town.snapshot&&record.key!==selected&&record.key!==active,'这项戒律已经选中或生效，若需更换请选择另一条')
     d.units=[record.key,active,selected];d.enable=true;d.amount=0
     d.title=town.province+' · '+record.name
     d.detail=edictDetail(town,record)
   }
 }
 if(d.type==='delegate')ensure(d.units.every(k=>c.units.some(u=>u.key===k&&u.leased!==undefined)),'该场次尚未支持委任游戏 AI')
 if(advanced(d.type))validateMission(c,d)
 if(d.type==='guard'||d.type==='delegate'||advanced(d.type))ensure(d.units.every(k=>!c.groups.some(g=>g.units.includes(k)&&g.owner!==a.id))||a.duty==='副官','该部队已经委任其他人，须交给对应队长或副官')
 if(d.type==='staff')ensure(c.offices.some(x=>x.id===d.target)||c.towns.some(t=>'r:'+t.key===d.target||'p:'+t.province===d.target),'请选择任职机构')
 if(d.type==='hire')ensure(d.target.trim()&&d.target.length<=80,'请填写下属姓名')
 if(d.type==='invest')ensure(c.source==='demo'&&d.amount>0,'投资目前仅供演示，请使用规划备忘提交真实项目')
 if(d.type==='manage')ensure(c.towns.some(t=>t.key===d.target&&t.managed!=null),'未接入该省的自动建设开关')
 if(d.type==='tax')ensure(c.towns.some(t=>t.key===d.target&&t.exempt!==undefined&&t.exempt!==d.enable),'税制未核实或已经处于该状态')
 const o:Order={...d,id:uid(),room:r.id,turn:c.turn,at:Date.now(),status:'pending',result:''}
 if(via)o.forwardedBy=via.id
 if(d.type==='group'&&c.source==='encounter')o.session=c.session
 if(d.type==='build'||d.type==='campBuild'||d.type==='invest')o.budgetOffice=a.dept
 if(c.source==='live'&&localAction(d.type))o.session=c.session
 if(armyOption(d.type)){
   const exact=checkedOption(c,a,d)
   Object.assign(o,exact,{session:c.session})
 }
 if(d.type==='research'){
   const t=c.research?.available.find(t=>t.key===d.target)
   ensure(c.source==='live'&&c.session&&!c.multi&&a.duty==='科技'&&!c.research?.busy&&t&&d.units.length===1&&String(t.turns)===d.units[0]&&d.enable&&!d.amount,'请由科技官根据空闲研究队列重新选题')
   o.title=t.name.slice(0,80);o.session=c.session
 }
 if(d.type==='assault'||d.type==='march'||d.type==='siege'){
   checkCommander(c,a,d)
   o.route=route(c,d);o.session=c.session
   const who=c.hostiles?.find(x=>x.key===o.target)
   o.title='军团 #'+o.units[0]+(o.type==='siege'?' 进攻 '+c.targets?.find(t=>t.key===o.target)?.name:o.type==='assault'?' 进攻 '+who?.name+' #'+o.target:' 前往 '+o.target)
 }
 if(d.type==='staff'){
   const byScope=/^[rp]:/.test(o.target)
   const dep=c.offices.find(x=>byScope?x.scope===o.target:x.id===o.target)
   o.title=postTitle(c,dep?.scope||o.target,o.title)
   const prior=dep&&c.roles.find(x=>x.dept===dep.id&&x.title===o.title&&!x.archived)
   ensure(!prior||prior.kind==='strategy','请在战术厅调整战术岗位')
   o.prior=prior?.id||''
   const wanted=o.detail.trim()
   ensure(wanted.length<=80,'候选人姓名过长')
   const found=wanted?c.roles.filter(x=>!x.archived&&(x.id===wanted||x.name===wanted)):[]
   ensure(found.length<=1,'有同名人员，请按角色卡指定')
   ensure(!found.length||found[0].kind==='strategy'&&found[0]!==prior,'该人已在任或属于战术层')
   const post=dep||{id:'',scope:o.target,name:scopeName(c,o.target),job:'负责属地的建设、财政与公共事务，向上级汇报。',budget:0,parent:'',notes:''}
   if(found.length)o.candidate={...found[0]}
   else{
     const fresh=nomination&&nomination.name===wanted&&nomination.scope===post.scope&&nomination.title===o.title?{...nomination}:nominee(c,post,o.title)
     if(wanted)fresh.name=wanted
     if(prior){fresh.duty=prior.duty;fresh.job=prior.job}
     fresh.dept=''
     o.candidate=fresh
   }
   o.detail=o.candidate.name
 }
 c.orders.unshift(o)
 return o
}
export function openTurn(c:Campaign,selection?:string[]){
 const participants=selection?.filter(k=>c.roles.some(a=>a.id===k&&activeRole(c,a)))||[]
 const people=participants.length?participants:c.roles.filter(a=>a.kind==='strategy'&&activeRole(c,a)).slice(0,5).map(a=>a.id)
 const seat=c.towns.find(t=>t.capital)||c.towns[0],city=seat?.name
 const kit=realm(c.race),mobile=regime(c)==='mobile'
 const brief=c.source==='live'?digestTurn(c):[]
 const topic=brief.length?brief.slice(0,3).map(x=>x.kind).join('、')+'与本回合安排':mobile?'驻营、补给和军团动向':city?city+'的税收与发展':'本回合施政重点'
 const r=makeRoom(c,'council',people,kit.assembly,topic)
 const clerk=people.find(k=>role(c,k).duty==='秘书')
 if(clerk){
   const body=brief.length?brief.slice(0,3).map(x=>x.body).join('')+'请定今日要务。':mobile?'请定本次驻营和随军人选。':city?'首项议题是'+city+'的税收与发展。':'请为本回合定下议题，或听取各部汇报。'
   addMsg(c,r,clerk,kit.greeting+body,'主持','开场简报')
   r.queue=r.queue.filter(k=>k!==clerk)
 }
 const coin=r.queue.find(k=>role(c,k).duty==='内政')
 if(coin&&c.gold!=null&&(city||mobile)){
  const avail=Math.max(0,c.gold-c.reserve)
  const last=c.ledger.find(x=>x.turn===c.turn-1)
  const change=last?.gold!=null?c.gold-last.gold:null
  const comparison=change==null?'':'较上回合末'+(change===0?'持平':change>0?'增加 '+comma(change):'减少 '+comma(-change))+'。'
  const idea=c.gold<c.reserve?'尚缺 '+comma(c.reserve-c.gold)+' 才能补足保留金，请暂缓开工。':(c.income??0)<0?'预计本回合入不敷出，请优先稳定收支。':'扣除保留金，可议预算 '+comma(avail)+'。'
  const funds=c.race==='野兽人'?'神恩 '+comma(c.gold)+(balances(c).length?'，'+balances(c).map(t=>t.name+' '+comma(t.value)).join('，'):''):
    (c.race==='绿皮'?'俺刚把钱袋数过一遍！':'')+'国库现有 '+comma(c.gold)+' 金币'
  addMsg(c,r,coin,funds+(c.income!=null?'，预计每回合净收入 '+comma(c.income):'')+'。'+comparison+idea,'财政汇报','账本简报')
  r.queue=r.queue.filter(k=>k!==coin)
  if(!c.reserve&&!c.orders.some(x=>x.type==='reserve')&&avail>=300)addOrder(c,r,{...seedDraft('reserve',coin,'设立国库保留金','留出约三分之一国库作为应急储备，避免建设挤占周转资金。'),amount:Math.min(5000,Math.floor(avail/300)*100)})
 }
 if(!r.queue.length){r.stage='讨论';r.queue=[...people]}
 return r
}
import {readSavedLords} from './legends.ts'
export function createCampaign(part:Partial<Campaign>):Campaign{
 const c:Campaign={id:uid(),name:'瑞克领',race:'帝国',faction:'wh_main_emp_empire',turn:28,map:'超凡帝国',source:'demo',rev:0,created:Date.now(),
 armies:[],commissions:[],depth:'central',outcomes:[],ledger:[],tenures:[],lost:[],personaEvents:false,gold:null,income:null,armyCount:null,towns:[],reserve:0,units:[],groups:[],news:[],note:'',orders:[],roles:[],offices:[],rooms:[],...part}
 if(c.source==='demo'){
   Object.assign(c,{gold:18640,income:2375,armyCount:3,news:['海关请示是否免征一期地方税。','相邻领地送来续约意向，条件尚未确认。'],
     towns:(c.race==='绿皮'?['铁岩堡','黑岩堡','八峰山']:['阿尔道夫','格伦堡','赫姆加特','艾尔哈特']).map((name,i)=>({name,key:'t'+i,level:i===0?4:2,major:i%2===0,capital:i===0,order:i<2?72:16,garrison:i%2?6:10,growth:i<2?45:25,surplus:i<2?2:1,provinceSize:2,wealth:[670,310,320,220][i],buildings:i%2?['农庄','市集']:['城墙','军营','市集'],exempt:false,province:i<2?c.name:'边境行省'})),
     armies:[{key:'army1',name:'第一军团',count:18,threats:0},{key:'army2',name:'第二军团',count:11,threats:1},{key:'army3',name:'第三军团',count:8}],units:Array.from({length:20},(_,i)=>({key:String(i+1),name:['近卫队','长戟兵','骑兵','火枪手','游侠'][Math.floor(i/4)]+' '+(i%4+1)+' 队',guard:false,active:true}))})
 }
 if(c.source==='demo'&&regime(c)==='mobile')c.towns=[]
 Object.assign(c,cabinet(c.race,(c.towns.find(t=>t.capital)||c.towns[0])?.name,c.faction))
 for(const a of c.roles)if(a.dept)c.tenures.push({id:uid(),post:a.title,person:a.id,office:a.dept,from:c.turn,reason:'初任'})
 readSavedLords(c)
 if(c.source!=='encounter')openTurn(c)
 if(c.source==='demo'||c.source==='encounter')makeRoom(c,'battle',['adj','captain','rider'],'战术会议','编组与授权')
 return c
}
export function liveCampaign(l:Live){
 return createCampaign({name:l.battle?.title||loc(l.faction,'faction'),battle:l.battle,origin:l.origin,hostiles:l.hostiles,faction:l.faction,source:l.kind==='battle'?'encounter':'live',race:raceOf(l.faction)==='未知种族'&&l.battle?.quest?raceOf(l.battle.quest):raceOf(l.faction),turn:l.turn,session:l.session,
   armies:l.armies||[],armyCount:l.armies?.length??null,map:l.kind==='battle'?(l.battle?.isQuest?'单人任务战斗':'单机遭遇战'):l.map?l.map:l.towns[0]?.key.startsWith('wh3_main_combi_')?'超凡帝国':l.towns[0]?.key.startsWith('wh3_main_chaos_')?'混沌魔域':'战役地图',gold:l.gold,income:l.income,resources:l.resources,influence:l.influence,towns:l.towns,units:l.units})
}


import {armyOption} from '../shared/forces.ts'
import {checkedOption} from './forces.ts'
import {approveSlate} from './secretary.ts'
export function executeLocal(c:Campaign,o:Order){
 const person=role(c,o.owner)
 const target=c.towns.find(t=>t.key===o.target)
 const dep=c.offices.find(d=>d.id===person.dept)
 let result=''
 o.status='local'
 authority(c,person,localAction(o.type)?o.target:undefined)
 if(o.type==='staff'&&o.slate)result=approveSlate(c,o)
 else if(o.type==='staff'){
   const office=/^[rp]:/.test(o.target)?localOffice(c,o.target).id:o.target
   const next=o.candidate
   ensure(next,'请重新提名并审核候选人')
   const prior=c.roles.find(x=>x.dept===office&&x.title===o.title&&!x.archived)
   ensure((prior?.id||'')===o.prior,'该岗位已发生人事变化，请重新拟案')
   let candidate=c.roles.find(a=>a.id===next.id)
   if(candidate)ensure(!candidate.archived&&candidate.name===next.name&&candidate.dept===next.dept&&candidate.title===next.title,'候选人任职情况已变化')
   else{
     ensure(!c.roles.some(a=>!a.archived&&a.name===next.name),'已有同名人员，请重新提名')
     candidate={...next};c.roles.push(candidate)
   }
   const why=candidate.dept?(candidate.title===o.title?'平调':'调任'):'任命'
   result=assign(c,candidate,office,o.title,why)
   o.status='local'
 }else if(o.type==='reserve'){
   c.reserve=o.amount;result='议会保留金调整为 '+comma(c.reserve)+' 金币。该政策约束议会预算，不锁定游戏资金。'
 }else if(o.type==='hire'&&o.candidate?.expert){
   const a=o.candidate
   ensure(['秘书','组织'].includes(person.duty)&&person.kind==='strategy'&&!person.expert&&person.dept===a.dept&&
     !/^[rp]:/.test(person.scope)&&!dep?.scope.match(/^[rp]:/)&&a.kind==='strategy'&&a.duty==='自定义'&&
     a.boss===person.id&&a.title===o.title&&a.name===o.target&&!c.roles.some(x=>x.id===a.id||!x.archived&&(x.name===a.name||x.dept===a.dept&&x.title===a.title)),
     '承办人或人选已有变动，请重新引荐。')
   const hired=structuredClone(a)
   c.roles.push(hired)
   if(a.dept)c.tenures.push({id:uid(),office:a.dept,person:a.id,post:a.title,from:c.turn,reason:'特聘'})
   privateRoom(c,a.id)
   result='已延请'+a.name+'担任'+a.title+'。可单独请教。'
 }else if(o.type==='hire'){
   ensure(!c.roles.some(a=>!a.archived&&a.name===o.target),'同名人员已在任')
   const title=o.title.replace(/^任命/,'').replace(o.target,'').replace(/^[为作· ]+/,'').slice(0,60)||(person.kind==='battle'?'队长':'地方官')
   c.roles.push({...defaultSeat(person.kind),name:o.target,boss:o.owner,title,id:uid(),job:o.detail,scope:o.detail.slice(0,95)||person.scope,dept:person.dept,duty:person.kind==='battle'?'队长':'地方',voice:'向直属上级负责，发言务实，遇到越权指令先说明疑虑。'})
   result='议会已任命'+o.target+'担任'+title+'，向'+person.name+'汇报。'
 }else if(o.type==='group'&&o.releaseGroup){
   const g=c.groups.find(g=>g.id===o.releaseGroup)
   ensure(g&&g.owner===o.owner&&g.units.join(',')===o.units.join(',')&&!g.units.some(k=>c.units.some(u=>u.key===k&&u.leased)),'编组已经变化或仍有部队在执行委任。')
   c.groups=c.groups.filter(x=>x.id!==g.id)
   result='已解散「'+g.name+'」，原编组职责已解除。'
 }else if(o.type==='group'){
   ensure(o.units.every(k=>c.units.some(u=>u.key===k)),'部队已离场')
   ensure(!c.groups.some(g=>g.units.some(k=>o.units.includes(k))),'部队已交给其他编组，请先在战术厅收回')
   c.groups.push({id:uid(),name:o.title,owner:o.owner,units:o.units,job:o.detail})
   result='已向'+person.name+'分配 '+o.units.length+' 支部队的议会职责，未更改游戏控制权。'
 }else if(o.type==='report'){
   const funds=c.gold==null?'国库待核实':'国库 '+comma(c.gold)+'，政策预留 '+comma(c.reserve)+'，可议预算 '+comma(Math.max(0,c.gold-c.reserve))
   const reports={外交:[...c.news.slice(-5),...(c.relations||[]).filter(x=>[x.a,x.b].includes(c.name)).map(x=>x.a+'与'+x.b+(x.state==='ally'?'同盟':'交战'))].slice(-12).join('；')||'尚无经核实的外交通报，未接入外交事件时无法断言盟约或战事。',军事:c.armyCount!=null?'快照登记军队 '+c.armyCount+' 支。':'当前未获得军团清单。',科技:'未连接研究队列，请提供科技候选项。',副官:'本场名单 '+c.units.length+' 支，已编 '+c.groups.length+' 组。',队长:'获授 '+c.groups.filter(g=>g.owner===person.id).flatMap(g=>g.units).length+' 支部队。'}
   result=person.name+'呈报：'+(reports[person.duty as keyof typeof reports]||funds+'。'+c.towns.slice(0,10).map(x=>x.name+(x.level?' '+x.level+' 级':'')+(x.exempt==null?'':x.exempt?' 免税':' 征税')).join('、'))
 }else if(o.type==='plan'){
   result='规划已登记，承办人：'+person.name+'。仅保存在议会，未改动游戏。'
 }else{
   ensure(c.source==='demo','此操作须通过实机执行，城镇投资目前仅支持推演')
   o.status='simulated'
   if(o.type==='tax'&&target){
     const diff=target.exempt===o.enable?0:o.enable?-350:350
     c.towns.filter(t=>t.province===target.province).forEach(t=>t.exempt=o.enable)
     c.income=(c.income||0)+diff;result='推演：'+target.province+(o.enable?'免税':'恢复征税')+'，净收入 '+comma(c.income)
   }else if(o.type==='invest'&&target){
     ensure(c.gold!=null&&c.gold-o.amount>=c.reserve,'超出国库可用预算，未执行')
     ensure(o.budgetOffice===undefined||o.budgetOffice===person.dept,'承办人部门已变更，请重新拟案')
     const remaining=dep?departmentAccount(c,dep).remaining:null
     ensure(remaining===null||o.amount<=remaining,'超出部门本回合预算')
     o.budgetOffice=person.dept
     c.gold-=o.amount;c.income=(c.income||0)+Math.floor(o.amount/10)
     result='推演：'+target.name+'获得 '+comma(o.amount)+' 投资，按演示规则净收入增加 '+comma(Math.floor(o.amount/10))
   }else if(o.type==='guard'){
     for(const u of c.units)if(o.units.includes(u.key))u.guard=o.enable
     result='推演：已更新 '+o.units.length+' 支部队的守卫模式。'
   }else throw Error('操作无效')
 }
 o.result=result;o.doneAt=Date.now()
}
export function receiptMessage(c:Campaign,o:Order){
 const r=room(c,o.room)
 const relay=o.forwardedBy&&r.mode==='private'&&r.members[0]===o.forwardedBy
 const prefix=relay?'转达'+(c.roles.find(a=>a.id===o.owner)?.name||'承办人')+'的回执。':o.owner==='chair'?o.title+' · ':''
 addMsg(c,r,relay?o.forwardedBy!:o.owner,prefix+o.result,'回执',o.status==='confirmed'?'实机回读':'办理记录')
 r.unread++
}
export function newTurn(c:Campaign,turn:number){
 ensure(turn>c.turn,'没有检测到新回合')
 const cur=c.rooms.find(r=>r.mode==='council')
 for(const r of c.rooms)if(r.mode!=='private'&&r.mode!=='battle'){r.stage='休会';r.queue=[]}
 for(const o of c.orders)if(['passed','pending'].includes(o.status)){o.status='failed';o.result='上一回合未办结，已停止执行。'}
 c.turn=turn
 if(c.depth==='off')return cur!
 const r=openTurn(c,cur?.members)
 const finance=c.roles.find(a=>a.duty==='内政'&&!a.archived)
 if(finance&&c.gold!=null&&c.gold<c.reserve){
   const dm=privateRoom(c,finance.id)
   addMsg(c,dm,finance.id,'国库比您要求的保留金少 '+comma(c.reserve-c.gold)+'。请在本回合暂缓新增支出。','主动提醒','预算核对')
   dm.unread++
 }
 return r
}
