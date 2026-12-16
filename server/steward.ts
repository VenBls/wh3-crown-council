import {mandate,nextStep,type Term} from '../shared/steward.ts'
import {activeRole,comma,seedDraft,type Campaign,type Live,type Order} from '../shared/model.ts'
import {ensure,addMsg,addOrder,role,uid} from './council.ts'
import {authority} from './personnel.ts'

// The browser initiates each step. This process never advances a game by timer
// and never rehydrates a live grant from a saved campaign, database or tab.
let grant:Term|undefined
export function revoke(token?:unknown){
 if(token===undefined||token===grant?.token)grant=undefined
}
export function supervise(l:Live|null,current:string){
 if(!grant)return
 if(current!==grant.id||!l||l.session!==grant.session||l.kind!=='campaign'||l.capture||l.encounters?.some(e=>e.stage!=='closed')||Date.now()>grant.until)revoke()
}
export function activeGrant(m:Term,c:Campaign,l:Live|null,current:string){
 supervise(l,current)
 return grant===m&&c.id===current&&l?.active&&l.turn===c.turn&&l.faction===c.faction&&l.session===c.session
}
export function authorize(c:Campaign,l:Live|null,b:Record<string,unknown>){
 ensure(c.source==='live'&&l?.kind==='campaign'&&l.active&&c.session===l.session&&l.session===b.session&&c.turn===l.turn&&b.turn===l.turn&&c.faction===l.faction&&
  !l.capture&&!l.encounters?.some(e=>e.stage!=='closed')&&!c.multi&&c.depth!=='off'&&b.confirm===true,'请在当前单人战役的玩家回合授权')
 const m=mandate.parse(b.mandate)
 ensure(m.personal.every(k=>l.towns.some(t=>t.key===k)),'亲批名单包含非本方城镇')
 const r=c.rooms.find(r=>r.mode==='council'&&r.turn===c.turn)
 ensure(r,'缺少本回合常务会议')
 const seats=c.roles.filter(a=>activeRole(c,a)&&r.members.includes(a.id)&&a.kind==='strategy')
 ensure(!m.propose||seats.some(a=>a.duty==='内政')&&r.stage!=='休会','需要内政官在常务会议中呈报')
 ensure(!m.advance&&!m.delegate&&!m.notices&&!m.tutorials||seats.some(a=>a.duty==='秘书'),'代收、代批或代为过回合需要在席秘书')
 ensure(!m.consult?.length||m.consult.every(k=>seats.some(a=>a.id===k)),'请选择本届常务会议的在职成员')
 grant={...m,token:uid(),id:c.id,from:l.turn,session:l.session,until:Date.now()+60*60*1000}
 return grant
}
export function verifyStep(c:Campaign,l:Live|null,b:Record<string,unknown>){
 const m=grant
 ensure(m&&m.id===c.id&&m.token===b.token&&m.session===b.session&&l&&l.turn===b.turn,'该次授权已停止或回合已变更')
 const step=nextStep(c,l,m)
 ensure(step.key&&step.key===b.key&&step.type===b.action,'待办或授权范围已变化，已暂停')
 return {m,step}
}
export function runStep(c:Campaign,l:Live|null,b:Record<string,unknown>,issue:(c:Campaign,o:Order,session:string)=>void,advance:(owner:string,target:string)=>void){
 ensure(l,'授权已停止，实机断开')
 const {m,step}=verifyStep(c,l,b)
 const r=c.rooms.find(r=>r.mode==='council'&&r.turn===c.turn)
 ensure(r,'当前会议已变化')
 if(step.type==='propose'&&step.owner&&step.units&&step.target&&step.amount){
   const d=seedDraft('build',step.owner,'经济建设','按本回合实机报价呈报。开工后预计国库余 '+comma(l.gold!-step.amount)+'，保留金 '+comma(c.reserve)+'。')
   const o=addOrder(c,r,{...d,target:step.target,units:step.units,amount:step.amount})
   o.steward=m.token;o.session=m.session
   addMsg(c,r,o.owner,(c.race==='绿皮'?'老大，俺看这买卖划算。':c.race.includes('精灵')?'殿下，请核准这项营造。':'请核准本回合的建设申请。')+step.message+'。'+o.detail,'呈报','实机报价')
   r.unread++
   return '财政建设折子已呈报'
 }
 const clerk=c.roles.find(a=>r.members.includes(a.id)&&a.duty==='秘书'&&a.kind==='strategy'&&activeRole(c,a))
 ensure(clerk,'秘书已离席，授权暂停')
 authority(c,clerk)
 if(step.type==='build'){
   const o=c.orders.find(x=>x.id===step.order)
   ensure(o&&o.type==='build'&&o.steward===m.token&&o.status==='pending'&&o.room===r.id&&o.session===m.session,'原件已变化')
   authority(c,clerk,o.target)
   o.status='passed';o.delegated=true
   issue(c,o,m.session)
   addMsg(c,r,clerk.id,'按您的限额代批「'+o.title+'」，金额 '+comma(o.amount)+'。等待游戏核实开工。','代批','秘书授权')
   return '已代批，等待实机建设回执'
 }
 ensure(step.type==='endTurn'&&step.target&&step.owner===clerk.id,'授权不包含此操作')
 advance(role(c,step.owner).id,step.target)
 addMsg(c,r,clerk.id,'本回合没有待裁决的折子，已按授权请求结束回合。','代办','秘书授权')
 return '已按授权请求结束游戏回合'
}
