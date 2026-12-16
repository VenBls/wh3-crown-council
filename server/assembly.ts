import {z} from 'zod'
import {activeRole,short,type Campaign,type Role,type Office,type PersonnelAction} from '../shared/model.ts'
import {displayTag,nicknames} from '../shared/chat.ts'
import {departmentAccount} from '../shared/accounts.ts'
import {ensure,makeRoom,role,uid} from './council.ts'
import {authority,scopeOf,usable} from './personnel.ts'

export const invitation=z.object({
 kind:z.enum(['person','office','town','province','reports','army']),target:z.string()
}).strict()
export type Invitation=z.infer<typeof invitation>
export const convene=/召集|拉个?群|拉进(?:来|会)|开个?专题会|请.{1,70}(?:到会|参会|来开会|列席)|安排.{1,40}(?:会议|开会)|把.{1,70}叫来开会/
export const changeCap=/(?:预算|开支|支出|建设经费)(?:的|每回合|每轮|每回合的|每轮的|设|控制|改|调|定|总|每季|最高|限|不|超|得|单回合|费用|增长|调整|建设|控制在|拨款){0,4}(?:限额|上限|不超过|封顶|不得超过|控制在|设为|改为|调为|调到|降到|定为|限定为)|(?:设置?|调[整高低]|规定|取消|解除|提高|降低|撤销|去掉|不设|改|给|把|分配).{1,28}(?:预算|开支上限|建设限额|支出限额)/
export const removeCap=/(取消|解除|去掉|不设|撤销|移除).{0,30}(?:限额|上限|预算封顶)|(?:限额|上限|预算).{0,6}(?:不设限|不限|取消|解禁)/
export const changeParent=/(?:隶属|改隶|划归|并入|划入|转归|改由|改归|归到|归入|归属|直属)/

function integerWord(value:string){
 const digits='零一二三四五六七八九',scale:Record<string,number>={十:10,百:100,千:1000}
 const s=value.replaceAll('两','二').replaceAll('〇','零')
 if(!/[十百千万亿]/.test(s))return Number(Array.from(s,x=>digits.indexOf(x)).join(''))
 let total=0,part=0,mult=0,last=0
 for(const ch of s){
   if(ch==='亿'||ch==='万'){
     total+=(part+mult)*(ch==='亿'?100000000:10000)
     part=mult=last=0
   }else if(ch in scale){
     if(!mult&&ch!=='十')return NaN
     last=scale[ch];part+=(mult||1)*last;mult=0
   }else{
     if(mult)return NaN
     mult=digits.indexOf(ch)
     if(!mult)last=0
   }
 }
 // "两千五" might mean 2005 or 2500. Require an unambiguous amount.
 return last>10&&mult?NaN:total+part+mult
}
export function amounts(text:string){
 const s=text.normalize('NFKC').replace(/(?<=\d),(?=\d{3}(?!\d))/g,'')
 const values:number[]=[]
 for(const m of s.matchAll(/-?\d+(?:\.\d+)?(?:万|千|亿)?|[零〇一二两三四五六七八九十百千万亿]+/g)){
   const raw=m[0],coef:Record<string,number>={'万':10000,'千':1000,'亿':100000000}
   const n=/\d/.test(raw)?parseFloat(raw)*(coef[raw.slice(-1)]||1):integerWord(raw)
   if(n>0&&Number.isSafeInteger(n)&&n<=999999999)values.push(n)
 }
 return values
}
export function accountDecision(c:Campaign,d:Office,amount:number,ask:string,unlimited:boolean){
 const latest=ask.split('\n最新批示为').at(-1)!
 ensure(changeCap.test(ask)||removeCap.test(ask),'请明确要设置哪个部门的每回合建设支出上限')
 if(unlimited)ensure(removeCap.test(latest),'取消限额需要明确指示，金额为零不会自动解除限制')
 else {
   ensure(Number.isSafeInteger(amount)&&amount>0&&amount<=999999999,'支出上限请填写正整数。解除限制请明确写“取消预算上限”')
   ensure(amounts(ask).includes(amount),'批示中没有这笔确切金额，请写清每回合的建设上限')
 }
 const {spent,committed}=departmentAccount(c,d)
 return {kind:'budget' as const,office:d.id,cap:unlimited?0:amount,spent,committed}
}
export function reparent(c:Campaign,id:string,parent:string){
 const d=c.offices.find(x=>x.id===id)
 ensure(d&&usable(c,d.scope),'机构或辖区发生了变化')
 const path=new Set([id])
 for(let key=parent;key;){
   ensure(!path.has(key),'隶属关系会形成循环，请另选上级部门')
   path.add(key)
   const next=c.offices.find(x=>x.id===key)
   ensure(next&&usable(c,next.scope),'上级机构不在当前辖区')
   key=next.parent
 }
 d.parent=parent
}
export function applyOrganization(c:Campaign,a:Extract<PersonnelAction,{kind:'meeting'|'attach'|'budget'}>){
 if(a.kind==='attach')return reparent(c,a.office,a.parent)
 if(a.kind==='budget'){
   const d=c.offices.find(x=>x.id===a.office)
   ensure(d&&usable(c,d.scope),'预算所属机构或辖区已经变化')
   const {spent,committed}=departmentAccount(c,d)
   ensure(spent===a.spent&&committed===a.committed,'该部门的已用或在途支出发生变化，请重新核算')
   ensure(!a.cap||a.cap>=spent+committed,'新上限低于本回合已用与在途支出的合计')
   d.budget=a.cap
   return
 }
 ensure(a.members.length>0&&a.members.length<=40,'每场专题会可邀请 1 至 40 人')
 for(const id of a.members)authority(c,role(c,id))
 ensure(!c.rooms.some(r=>r.mode==='team'&&r.turn===c.turn&&r.stage!=='休会'&&
   r.title===a.title&&r.topic===a.topic&&r.members.length===a.members.length&&r.members.every(k=>a.members.includes(k))),
   '本回合已有相同的专题会，请回到原会场')
 makeRoom(c,'team',[...a.members],a.title,a.topic,a.key)
}
type Lookup={
 office:(v:string)=>Office|undefined,
 site:(v:string,level:'town'|'province')=>string,
 army:(v:string)=>string
}
export function invitationList(c:Campaign,ask:string,invites:Invitation[],name:string,job:string,lookup:Lookup){
 ensure(convene.test(ask),'未收到召集会议的指示')
 const roles=c.roles.filter(a=>a.kind==='strategy'&&activeRole(c,a)&&usable(c,scopeOf(c,a)))
 const people=new Map<string,Role>()
 function single(v:string){
   const named=roles.filter(a=>a.name===v||a.id===v||displayTag(a,roles)===v||a.legend&&nicknames(a).includes(v))
   const candidates=named.length?named:roles.filter(a=>a.title===v||a.name+'·'+a.title===v||nicknames(a).includes(v))
   ensure(v&&candidates.length===1,'无法唯一确认参会人“'+v+'”，请提供在任者姓名或点明当地班子')
   return candidates[0]
 }
 for(const item of invites){
   const v=item.target.trim()
   let rows:Role[]=[]
   switch(item.kind){
    case 'person':rows=[single(v)];break
    case 'office':{
      const d=lookup.office(v)
      ensure(d,'未找到受邀部门“'+v+'”')
      rows=roles.filter(a=>a.dept===d.id);break
    }
    case 'town':
    case 'province':{
      const scope=lookup.site(v,item.kind)
      rows=roles.filter(a=>scopeOf(c,a)===scope);break
    }
    case 'army':{
      const key=lookup.army(v),charge=c.commissions.find(x=>x.key===key&&!x.until)
      rows=roles.filter(a=>a.id===charge?.who||a.legend?.force===key);break
    }
    case 'reports':{
      const leader=single(v)
      rows=[leader,...roles.filter(a=>a.boss===leader.id)];break
    }
   }
   ensure(rows.length,'“'+v+'”没有可列席的在任人员，请核对或先组班')
   for(const a of rows)people.set(a.id,a)
 }
 ensure(people.size>0&&people.size<=40,'请明确每场会议的参会人，限 1 至 40 人')
 // Only the reviewed title, agenda and seated members enter the new room.
 // Neither the source room nor the original instruction is copied across.
 const title=short.parse(name.trim()||'第 '+c.turn+' 回合专题会'),topic=short.parse(job.trim()||'听取各席意见，议题由主席补充')
 const meeting={kind:'meeting' as const,key:uid(),title,topic,members:[...people.keys()]}
 return {meeting,attendees:Array.from(people.values(),a=>a.name+'（'+a.title+'）').join('、')}
}
