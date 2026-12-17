import {z} from 'zod'
import {activeRole,id,policies,seedDraft,type Campaign,type Draft,type FieldPlan,type Live,type Order,type Room,type Unit,type Wing} from '../shared/model.ts'
import {addMsg,addOrder,ensure,member,uid} from './council.ts'
import {match,publish} from './bridge.ts'
import {authority} from './personnel.ts'
import {rosterSummary,troopName} from './roster.ts'

// Explicit in-memory grant only. No resumption on service restart or on another battle.
type Active=FieldPlan&{archive:string,gameSeat?:boolean,lastAction?:string,wait:number,cursor:number,releaseMiss?:number}
let active:Active|undefined
const scope=z.object({session:z.string(),owner:id,units:z.array(z.string().regex(/^\d{1,18}$/)).min(1).max(80),policy:z.enum(['defend','engage','flank']),accept:z.literal(true)})
export function field(id:string){return active?.archive===id?active:undefined}
// Localisation loses the class in names such as 艾里昂掠夺者. A translated
// "knight" can also be a foot unit. Only issue a rider order to cavalry.
export function rider(u:Unit){
 const key=u.rosterKey||''
 if(/_(?:inf|art|cha|chariot|veh|war_machine)_/.test(key))return false
 return /_(?:cav|cavalry)_/.test(key)||/骑兵|骑士|骑手|骑卫|骑队|骑军|马队|艾[里利]昂掠夺者|_cav_/.test(u.name)
}
export const cavalry=(u:Unit)=>rider(u)||/战车|_chariot/.test(u.name)
function category(u:Unit){
 if(cavalry(u))return '骑兵'
 if(/弓|远程|射手|枪手|_missile/.test(u.name))return '远程'
 if(/弩炮|投石|炮兵|火炮|_art_/.test(u.name))return '后方'
 return '本阵'
}
function form(c:Campaign,r:Room,units:string[],owner:string){
 const all=c.units.filter(u=>units.includes(u.key))
 const buckets=new Map<string,Wing>()
 for(const u of all){
   const group=c.groups.find(g=>g.units.includes(u.key))
   const leader=group&&r.members.includes(group.owner)&&c.roles.some(a=>a.id===group.owner&&activeRole(c,a))?group.owner:owner
   const label=group?.name||category(u)
   const key=group?.id||label
   const wing=buckets.get(key)||{units:[],name:label,owner:leader,mobile:cavalry(u)}
   wing.mobile=wing.mobile&&cavalry(u)
   wing.units.push(u.key);buckets.set(key,wing)
 }
 const out:Wing[]=[]
 for(const [k,w] of buckets){
   if(c.groups.some(g=>g.id===k)){out.push(w);continue}
   const sorted=all.filter(u=>w.units.includes(u.key)).sort((a,b)=>(a.x??0)-(b.x??0))
   const n=w.mobile?2:5
   for(let i=0;i<sorted.length;i+=n){
     const group=sorted.slice(i,i+n)
     if(!w.mobile&&group.length>2)group.unshift(...group.splice(Math.floor(group.length/2),1))
     out.push({...w,name:w.name+(sorted.length>n?' '+(1+i/n):''),units:group.map(u=>u.key)})
   }
 }
 return out
}
function valid(u:Unit){return u.active&&u.leased===false&&!u.auto&&!u.script&&!u.routing&&(u.men??0)>0}
export function startField(c:Campaign,r:Room,l:Live|null,b:unknown,gameSeat=false){
 const {session,owner,units,policy}=scope.parse(b)
 ensure(!active,'已有持续委任，请先收回')
 ensure(c.source==='encounter'&&l?.kind==='battle'&&l.active&&l.session===session&&match(c,l)&&l.battle?.phase==='conflict'&&!c.report?.finished,'当前战斗不允许持续指挥')
 ensure((l.battle?.version||0)>=4&&l.battle.enemies!==undefined,'需要实机视野接口')
 const a=member(c,r,owner)
 ensure(r.mode==='battle'&&r.stage!=='休会'&&a.kind==='battle'&&a.duty==='副官'&&activeRole(c,a),'需要在场的随军副官')
 authority(c,a)
 ensure(!c.orders.some(o=>o.status==='sent')&&new Set(units).size===units.length&&units.every(k=>l.units.some(u=>u.key===k&&valid(u))),'有部队不可控、已被接管或回执未到，请刷新后选择')
 const wings=form(c,r,units,owner)
 active={id:uid(),archive:c.id,gameSeat,room:r.id,session,owner,policy,units,wings,started:Date.now(),phase:'on',notice:'已授权，等待游戏运行',failed:[],wait:0,cursor:0}
 addMsg(c,r,'chair','持续委任'+a.name+'指挥 '+units.length+' 队，方针为'+policies[policy]+'。只限本场。','授权')
 const detachments=wings.map(w=>{
    const troops=gameSeat?rosterSummary(c.units.filter(u=>w.units.includes(u.key))):w.units.map(k=>'#'+k).join('、')
    return w.name+'（'+troops+'）'
 })
 addMsg(c,r,a.id,'领命。由我协调'+detachments.join('、')+'。','编组','本地指挥')
}
export function stopField(c:Campaign){
 const f=field(c.id)
 ensure(f,'当前没有持续委任')
 f.phase='stopping'
 f.notice='已停止续令，等待收回'
 const r=c.rooms.find(r=>r.id===f.room)
 if(r)addMsg(c,r,'chair','停止持续指挥，收回本次授权范围内的部队。','收回')
}
export function resetIfDisconnected(l:Live|null,selected:string){
 if(!active)return
 if(!l){if(Date.now()-(active.wait||active.started)>8000)active=undefined;return}
 if(l.kind!=='battle'||l.session!==active.session||!l.active){active=undefined;return}
 active.wait=Date.now()
 if(!active.gameSeat&&active.archive!==selected)active.phase='stopping'
}
export function decideWing(plan:FieldPlan,w:Wing,l:Live):Draft|undefined{
 const rows=w.units.map(k=>l.units.find(a=>a.key===k)).filter((x):x is Unit=>!!x)
 // On expiry the planner flag and script control can clear on different
 // frames. Never renew just half a wing during this handoff.
 if(rows.some(u=>u.leased||u.active&&!u.routing&&u.men&&(u.auto||u.script)))return
 const us=rows.filter(valid)
 const a=us[0]
 if(!a)return
 const group=us.map(u=>u.key)
 if(plan.policy==='defend')return {...seedDraft('delegate',w.owner,w.name+' · 阵位守点','以 '+troopName(a.name)+' 当前所在位置为中心。'),units:group}
 if(a.x==null||a.z==null)return
 const x=a.x,z=a.z
 const targets=l.battle?.enemies?.filter(e=>e.valid&&!e.routing).map(e=>({...e,d:Math.hypot(e.x-x,e.z-z)})).sort((a,b)=>a.d-b.d)||[]
 const e=targets[0]
 if(!e)return
 if(w.mobile&&plan.policy==='flank'&&!us.some(u=>u.melee)&&e.d>180&&us.every(u=>u.men!>=.5*(u.initial??u.men!))){
   // Use the game's X/Z plane, independent of camera angle. Only issue short,
   // reachable orders, verified by the game for every member.
   const side=x<(l.units.reduce((n,u)=>n+(u.x||0),0)/l.units.length)?-1:1
   const dx=(e.x-x)/e.d,dz=(e.z-z)/e.d
   const tx=Math.round(x+dx*110+side*dz*65),tz=Math.round(z+dz*110-side*dx*65)
   return {...seedDraft('move',w.owner,w.name+' · 外侧机动','靠近可见的'+troopName(e.name)+' 所在方向，保持独立编队。'),units:group,target:tx+','+tz}
 }
 const choice=w.mobile&&plan.policy==='flank'?targets.find(v=>/弓箭手|弩炮|射手/.test(v.name)&&v.d<e.d+120)||e:e
 return {...seedDraft('engage',w.owner,w.name+' · 接敌 · '+troopName(choice.name),'实机可见的'+troopName(choice.name)+'，发令时相距约 '+Math.round(choice.d)+' 米。'),units:group,target:choice.key}
}


function finish(c:Campaign,f:Active,message:string){
 const r=c.rooms.find(a=>a.id===f.room)
 if(r)addMsg(c,r,f.owner,message,'委任结束','本地指挥')
 active=undefined
 return true
}
// The Lua mailbox accepts a single command at a time. Each wing may be under
// game AI control concurrently, but we wait for a receipt before sending more.
export function tickField(c:Campaign,l:Live,busy:boolean){
 const f=field(c.id)
 if(!f||!match(c,l)||!l.active||f.session!==l.session)return false
 if(busy||c.orders.some(o=>o.status==='sent'))return false
 const r=c.rooms.find(r=>r.id===f.room)
 if(!r)return finish(c,f,'原战术会议已失效。停止续令，现有委任会自动到期。')
 const commander=c.roles.find(a=>a.id===f.owner)
 if(l.battle?.step==='finish'||!commander||!activeRole(c,commander)||commander.duty!=='副官'||!r.members.includes(f.owner)||c.depth==='off'||r.stage==='休会')f.phase='stopping'
 const p=c.orders.find(o=>o.id===f.lastAction)
 if(p?.automation===f.id&&p.type==='delegate'&&!p.enable){
   return finish(c,f,p.status==='confirmed'?'游戏已确认交还控制权。':'已停止续令，游戏未确认立即交还，请留意到期状态。')
 }
 if(f.phase==='stopping'){
   const keys=l.units.filter(u=>f.units.includes(u.key)&&u.leased).map(u=>u.key)
   if(!keys.length)return finish(c,f,'持续指挥已停止，当前没有本次委任的部队。')
   const order:Order={...seedDraft('delegate',f.owner,'停止持续指挥'),units:keys,enable:false,id:uid(),at:Date.now(),turn:c.turn,status:'passed',room:r.id,automation:f.id,result:''}
   try{publish(c,order,l.session)}catch{
     // publish checks a second snapshot. A wing can expire between reads.
     // No command was written. Recompute the still-leased subset from a
     // newer frame, without ever resending a published or refused order.
     f.releaseMiss??=l.seq
     if(l.seq-f.releaseMiss<3)return false
     return finish(c,f,'已停止续令，当前不能立即收回，请等游戏解除接管。')
   }
   f.lastAction=order.id;c.orders.unshift(order);return true
 }
 if(!l.battle?.speed||l.battle.phase!=='conflict'){f.notice='等待游戏继续';return false}
 if(l.battle.enemies===undefined){f.notice='视野数据缺失，暂停续令';return false}
 for(let i=0;i<f.wings.length;i++){
   const wing=f.wings[f.cursor++%f.wings.length]
   const tag=wing.units.join(',')
   if(f.failed.includes(tag))continue
   const prior=c.orders.find(o=>o.automation===f.id&&o.units.some(k=>wing.units.includes(k)))
   if(prior&&['unknown','failed'].includes(prior.status)){
      f.failed.push(tag);f.notice=wing.name+' 指令未确认，停止该组续令';continue
   }
   if(prior&&Date.now()-(prior.doneAt||prior.at)<3500)continue
   let draft=decideWing(f,wing,l)
   if(!draft)continue
   if(!r.members.includes(wing.owner)||!c.roles.some(a=>a.id===wing.owner&&activeRole(c,a)))draft={...draft,owner:f.owner}
   let order:Order|undefined
   try{
     order=addOrder(c,r,draft)
     order.automation=f.id
     order.status='passed'
     publish(c,order,l.session)
     f.lastAction=order.id
     f.notice=order.title
   }catch(e){
     f.failed.push(tag)
     f.notice=wing.name+' 已停止续令，请重新核对部队与目标'
     if(order){order.status='failed';order.doneAt=Date.now();order.result=e instanceof Error?e.message:'无法核实当前指令'}
   }
   return true
 }
 if(f.failed.length===f.wings.length)return finish(c,f,'所有分队均无法续令，请重新核实当前战场。')
 if(f.policy!=='defend'&&!l.battle.enemies.some(e=>e.valid&&!e.routing))f.notice='没有合适的可见目标，等待接触'
 return false
}
