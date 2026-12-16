import {z} from 'zod'
import {activeRole,comma,type Campaign,type Live,type Order} from './model.ts'

// Only already-priced, ordinary economic construction can be delegated.
// No action name, owner, project price or slot is accepted from a model.
export const mandate=z.object({
 propose:z.boolean(),delegate:z.boolean(),cap:z.number().int().min(0).max(99999999),
 personal:z.array(z.string().regex(/^[\w-]{1,130}$/)).max(500),
 advance:z.boolean(),warnings:z.boolean(),turns:z.number().int().min(1).max(10),
 notices:z.boolean().optional(),tutorials:z.boolean().optional(),consult:z.array(z.string().regex(/^[a-z0-9-]{1,80}$/)).max(40).optional()
}).strict().refine(m=>(m.propose||m.advance||m.notices||m.tutorials||m.consult?.length)&&(!m.delegate||(m.propose&&m.cap>0))&&(!m.warnings||m.advance)&&
  new Set(m.consult||[]).size===(m.consult?.length||0),'请检查授权范围和限额')
export type Mandate=z.infer<typeof mandate>
export type Term=Mandate&{id:string,session:string,from:number,token:string,until:number}
export const defaults:Mandate={propose:true,delegate:false,cap:1000,personal:[],advance:false,warnings:false,turns:1}
export type Instruction={type:'consult'|'notice'|'propose'|'build'|'endTurn'|'hold'|'stop',message:string,key?:string,order?:string,target?:string,owner?:string,units?:string[],amount?:number}
const stop=(message:string):Instruction=>({type:'stop',message})
const hold=(message:string):Instruction=>({type:'hold',message})
const economic=/(?:^|_)(?:industry|farm|economy|market|trade|income)(?:_|$)/
function unresolved(o:Order,orders:Order[]){
 return ['pending','passed','sent'].includes(o.status)||o.status==='returned'&&!orders.some(p=>p.revisionOf===o.id)
}
function proposal(c:Campaign,l:Live,owner:string):Instruction|undefined{
 if(l.gold==null||!Number.isSafeInteger(l.gold)||l.gold<=c.reserve)return
 const available=l.gold-c.reserve
 const candidates=l.towns.flatMap(t=>{
   if(t.managed!==false||t.siege!==false||t.snapshot||t.plague)return []
   return (t.projects||[]).filter(p=>!p.development&&economic.test(p.key)&&p.name!==p.key&&p.cost>0&&p.turns>=1&&p.cost<=available&&
     [p.cost,p.slot,p.turns].every(Number.isSafeInteger)).map(p=>({t,p}))
 })
 const {t,p}=candidates.sort((a,b)=>Number(!a.p.key.includes('industry'))-Number(!b.p.key.includes('industry'))||
    a.p.cost-b.p.cost||a.p.turns-b.p.turns||a.t.key.localeCompare(b.t.key)||a.p.slot-b.p.slot)[0]||{}
 if(!p)return
 const units=[p.key,String(p.slot),String(p.turns)]
 return {type:'propose',message:t.name+' · '+p.name+'，报价 '+comma(p.cost)+'，工期 '+p.turns+' 回合',target:t.key,amount:p.cost,units,owner,
  key:['new',l.turn,t.key,...units,p.cost,owner].join(',')}
}
export function nextStep(c:Campaign,l:Live|null,m:Term):Instruction{
 if(!l||c.id!==m.id||c.session!==m.session||c.session!==l.session||c.faction!==l.faction||c.source!=='live'||c.multi||l.kind!=='campaign'||l.unlinked||c.depth==='off')return stop('实机连接或战役已切换，授权结束')
 if(l.turn<m.from||l.turn>m.from+m.turns||c.turn<m.from||Date.now()>m.until)return stop('已到授权期限')
 if(l.capture||l.encounters?.some(e=>e.stage!=='closed'))return stop('战斗需要你裁定，授权已停止')
 if(l.visit)return hold('外交来访，等候你亲自答复')
 if(!l.active||l.turn!==c.turn)return hold('正等待新回合')
 const turn=c.orders.filter(o=>o.turn===c.turn)
 if(turn.some(o=>o.status==='sent'))return hold('等待实机回读')
 if(turn.some(o=>o.status==='unknown'||o.status==='failed'&&o.session===m.session))return stop('本回合有未核实或失败的操作，请核对实机')
 if(turn.some(o=>o.type==='endTurn'&&o.session===l.session&&o.status==='confirmed'))return hold('正在结算本回合')
 const r=c.rooms.find(x=>x.mode==='council'&&x.turn===c.turn)
 if(!r)return stop('本回合没有常务会议')
 const people=c.roles.filter(a=>activeRole(c,a)&&a.kind==='strategy'&&r.members.includes(a.id))
 const clerk=people.find(a=>a.duty==='秘书'),coin=people.find(a=>a.duty==='内政')
 const n=l.notice
 if(n){
    if(!n.ready||!(n.kind==='event'&&m.notices||n.kind==='tutorial'&&n.title==='诸国度恩主'&&m.tutorials))return hold('等待你处理当前游戏提示')
    if(!clerk)return stop('秘书已离席，停止代收通知')
    if(turn.some(o=>o.type==='notice'&&o.target===n.id))return hold('等待上条通知关闭')
    return {type:'notice',message:'秘书将代收「'+n.title+'」'+(n.text?' · '+n.text.slice(0,48):''),target:n.id,key:'notice,'+c.turn+','+clerk.id+','+n.id}
 }
 const t=l.control
 if(!t||t.state==='blocked')return hold('游戏有强制待办，暂缓办理')
 if(m.consult?.length&&c.turn>m.from&&r.consulted!=='done'){
    if(r.consulted==='started')return stop('本回合已经请求过发言，不自动重试')
    if(r.stage==='休会'||m.consult.some(k=>!people.some(a=>a.id===k)))return stop('本回合发言名单已变化，请重新指定')
    return {type:'consult',message:'将听取 '+m.consult.map(k=>people.find(a=>a.id===k)!.name).join('、')+' 的意见',target:r.id,units:m.consult.slice(),key:['consult',c.turn,r.id,...m.consult].join(',')}
 }
 const current=turn.find(o=>o.steward&&o.type==='build')
 if(m.propose&&r.stage!=='休会'&&coin&&!current&&!turn.some(o=>o.type==='build'&&!['failed','declined'].includes(o.status))){
   const d=proposal(c,l,coin.id)
   if(d)return d
 }
 if(m.advance&&l.turn>=m.from+m.turns)return stop('已到指定回合，本回合只呈报，由你亲批')
 if(m.delegate&&current?.status==='pending'&&current.steward===m.token&&clerk&&coin&&current.owner===coin.id&&current.room===r.id&&current.session===l.session){
    if(m.personal.includes(current.target))return hold('这是你保留亲批的城镇，请裁决建设折子')
    if(turn.some(o=>o!==current&&unresolved(o,turn)))return hold('另有提案待你裁决')
    const proposed=proposal(c,l,coin.id)
    if(!proposed||proposed.target!==current.target||proposed.amount!==current.amount||proposed.units?.join(',')!==current.units.join(','))return stop('建设资格或报价已变化，请重新审议')
    const spent=turn.filter(o=>o.delegated&&o.type==='build'&&o.status==='confirmed').reduce((s,o)=>s+o.amount,0)
    if(spent+current.amount>m.cap)return hold('超过本回合代批限额，请亲自裁决')
    return {type:'build',message:clerk.name+' 将代批 '+proposed.message,order:current.id,key:'build,'+current.id+','+clerk.id+','+proposed.key}
 }
 if(turn.some(o=>unresolved(o,turn)))return hold('请处理待批、退回或待执行的折子')
 if(!m.advance)return hold(m.propose?'本回合无待呈报的经济建设':'等待下一项授权事务')
 if(t.state==='warn'&&!m.warnings)return hold('游戏有可略过的待办，等待你处理')
 if(!clerk)return hold('本次会议需要秘书在席才能代为结束回合')
 const target=[t.state,t.count,t.notification].join(',')
 return {type:'endTurn',message:'将结束第 '+l.turn+' 回合'+(t.state==='warn'?' · 略过 '+t.count+' 项提醒，含'+(t.title||'未处理事项'):''),key:'end,'+l.turn+','+clerk.id+','+target,target,owner:clerk.id}
}
