import {applyOrganization,accountDecision,amounts,changeCap,removeCap,changeParent,convene,invitation,invitationList,type Invitation} from './assembly.ts'
import {organizationSheet} from '../shared/model.ts'
import {nicknames} from '../shared/chat.ts'
import {parsePost,exactPost,postTitle,postJob} from '../shared/posts.ts'
import {createHash} from 'node:crypto'
import {activeRole,depths,postNames,provinces,scopeName,seedDraft,type Campaign,type Depth,type Role,type Office,type Charge,type Slate,type SlateRow,type Order,type PersonnelAction,type Room} from '../shared/model.ts'
import {realm,regime,regimeNames,type Regime} from '../shared/realms.ts'
import {assign,authority,endPost,nominee,usable} from './personnel.ts'
import {ensure,role,uid} from './council.ts'

// A signature covers people, jurisdictions and commissions. Speech or an
// unrelated tax receipt should not invalidate a pending personnel decision.
import {commandsForce,lordNames} from '../shared/legends.ts'
function signature(c:Campaign){
 const state=[c.id,c.faction,c.turn,c.session,c.race,c.depth,c.regime,c.roles,
   c.offices.map(({notes,...rest})=>rest),c.commissions,
   c.towns.map(t=>[t.key,t.province,t.name,t.capital]).sort(),c.armies.map(f=>[f.key,f.name,f.character]).sort()]
 return createHash('sha256').update(JSON.stringify(state)).digest('hex')
}
function bossOf(c:Campaign,a:Role,boss:string){
 const visited=new Set([a.id])
 let id=boss
 while(id){
  ensure(!visited.has(id),'这项任命会形成循环汇报，请换一位上级')
  const b=role(c,id)
  ensure(b.kind==='strategy'&&activeRole(c,b),'上级未在任')
  visited.add(id)
  id=b.boss
 }
 a.boss=boss
}
function perform(c:Campaign,a:PersonnelAction){
 switch(a.kind){
  case 'meeting':case 'budget':case 'attach':applyOrganization(c,a);break
  case 'policy':c.regime=a.regime;c.depth=a.depth;break
  case 'office':{
   const d=a.office
   ensure(usable(c,d.scope)&&!c.offices.some(x=>x.id===d.id)&&(!d.parent||c.offices.some(x=>x.id===d.parent)),'组织或所属辖区已变动')
   c.offices.push({...d})
   break
  }
  case 'post':{
   let member=c.roles.find(r=>r.id===a.person.id)
   if(!member){
    ensure(!c.roles.some(r=>r.name===a.person.name),'拟任人选重名，请重拟')
    member={...a.person,dept:'',boss:''};c.roles.push(member)
   }
   ensure(!member.archived&&member.kind==='strategy','该人选已离任或属于战术层')
   assign(c,member,a.office,a.title,a.reason)
   member.duty=a.person.duty;member.job=a.person.job
   bossOf(c,member,a.boss)
   break
  }
  case 'release':{
   const member=role(c,a.who)
   endPost(c,member,'调回人才库')
   for(const r of c.rooms){
     if(r.mode==='private'||r.stage==='休会'||!r.members.includes(member.id))continue
     r.members=r.members.filter(id=>id!==member.id)
     r.queue=r.queue.filter(id=>id!==member.id)
     if(!r.members.length)r.stage='休会'
   }
   break
  }
  case 'reportTo':bossOf(c,role(c,a.who),a.boss);break
  case 'army':
  case 'revoke':{
    const key=a.kind==='army'?a.assignment.key:a.key
    const old=c.commissions.find(x=>x.key===key&&!x.until)
    if(old)old.until=c.turn
    if(a.kind==='army'){
      ensure(c.armies.some(f=>f.key===key),'该军团已离开名册')
      const officer=role(c,a.assignment.who)
      authority(c,officer)
      ensure(!officer.expert,'特聘顾问只答疑，不带兵。')
      ensure(!officer.legend||c.armies.some(f=>f.key===key&&commandsForce(officer,f)),'传奇领主只能受托于本人统率的军团')
      c.commissions.push({...a.assignment})
    }
    break
  }
 }
}
export function approveSlate(c:Campaign,o:Order){
 const s=o.slate,owner=role(c,o.owner)
 ensure(s&&s.signature===signature(c),'名册、辖区或军团有变，请让秘书重新拟案')
 ensure(['秘书','组织'].includes(owner.duty)&&owner.kind==='strategy'&&activeRole(c,owner),'承办人已无组织职权')
 // The public API only accepts an order id. Never ingest a browser-provided
 // patch. Preflight every action on a clone before changing the working copy.
 const trial=structuredClone(c)
 for(const a of s.actions)perform(trial,a)
 for(const a of s.actions)perform(c,a)
 return '已照批示办理。'+s.summary+(s.actions.some(a=>a.kind==='meeting')?'专题会已就席，尚未请人发言。':organizationSheet(s)?'议会设置已更新，国库余额不变。':'可在名册和任免履历中核对。')
}

// All model output is a request for local planning. Identifiers are resolved in
// this campaign only. The planner has no general tools or route to the game.
import {z} from 'zod'
import {localOffice,tasks} from './personnel.ts'
import {office,roleSchema} from '../shared/model.ts'
const stepKinds=['cabinet','town','province','office','post','release','army','revoke','reportTo','attach','budget','unlimit','meeting'] as const
export const intent=z.object({
 action:z.enum(stepKinds),target:z.string(),who:z.string(),post:z.string(),boss:z.string(),
 job:z.string(),voice:z.string(),name:z.string(),cap:z.number().int(),invite:z.array(invitation),policy:z.enum(['manual','watch','request'])
}).strict()
export const instructions=z.object({
 depth:z.enum(['keep','central','province','town']),regime:z.enum(['keep','auto','territory','mobile','mixed']),
 steps:z.array(intent),question:z.string()
}).strict()
export type Arrangement=z.infer<typeof instructions>
type Step=z.infer<typeof intent>
function step(action:Step['action'],target='',fields:Partial<Step>={}):Step{
 return {action,target,who:'',post:'',boss:'',job:'',voice:'',name:'',cap:0,invite:[],policy:'manual',...fields}
}
export const commissionTask='记录本军团的已知规模、驻地与敌情。行动需另行呈请。'
const aliases:Record<string,string>={'秘书处':'dept-scribe','财政部':'dept-coin','外交部':'dept-envoy','军事部':'dept-marshal','军务部':'dept-marshal','科技部':'dept-scholar','组织部':'dept-staff','吏部':'dept-staff','户部':'dept-coin'}
function personByName(c:Campaign,v:string){
 const rows=c.roles.filter(a=>!a.archived&&a.kind==='strategy'&&(lordNames(a).includes(v)||a.id===v||a.title===v||a.name+'·'+a.title===v))
 ensure(v&&rows.length===1,'“'+v+'”没有唯一对应的在册人选，请写姓名')
 return rows[0]
}
function dept(c:Campaign,v:string){
 const names=c.offices.filter(o=>o.name===v||o.id===v)
 ensure(names.length<=1,'存在同名机构，请明确机构')
 return names[0]||c.offices.find(o=>o.id===aliases[v])
}
function site(c:Campaign,raw:string,level?:'province'|'town'){
 const key=raw.trim()
 const cities=c.towns.filter(t=>key===t.name||key==='r:'+t.key||(['首都','帝都'].includes(key)&&t.capital))
 const ps=provinces(c).filter(p=>p===key||'p:'+p===key)
 const townLevel=level==='town'||!level&&cities.length>0&&ps.length===0
 if(townLevel&&cities.length===1)return 'r:'+cities[0].key
 if(level!=='town'&&ps.length===1&&(!cities.length||level==='province'))return 'p:'+ps[0]
 if(level==='province'&&cities.length===1&&cities[0].province)return 'p:'+cities[0].province
 throw Error('无法在本方辖区中唯一确认“'+key+'”，请改用已知地名')
}
function lookupForce(c:Campaign,text:string){
 const key=text.trim()
 const seq=/^第([一二三四五六七八九十]|[1-9]\d?)(?:军团|军|支军团|支部队|部队)$/.exec(key)?.[1]
 const rows=seq?[c.armies[(Number(seq)||'零一二三四五六七八九十'.indexOf(seq))-1]].filter(Boolean):c.armies.filter(a=>a.key===key||'#'+a.key===key||a.name===key)
 ensure(rows.length===1,'不能唯一确定军团，请核对军团名称或编号')
 return rows[0]
}
function acting(c:Campaign,id:string){return c.roles.find(r=>r.id===id&&activeRole(c,r))}
function visiblePost(c:Campaign,officeId:string,title:string){return c.roles.find(a=>a.dept===officeId&&a.title===title&&activeRole(c,a))}
function validName(v:string){return z.string().trim().min(1).max(80).parse(v)}
const responsible=(a:Role)=>['秘书','组织'].includes(a.duty)&&a.kind==='strategy'

export function planStaff(source:Campaign,ownerId:string,request:string,input:Arrangement):Slate{
 const owner=role(source,ownerId)
 ensure(responsible(owner),'仅秘书或组织官可以拟整批任免')
 authority(source,owner)
 ensure(!/^[rp]:/.test(owner.scope)&&!source.offices.some(d=>d.id===owner.dept&&/^[rp]:/.test(d.scope)),'地方官缺少全境组织权限')
 ensure(!input.question,input.question)
 ensure(input.steps.length<=60,'事项较多，请分批呈报')
 const c=structuredClone(source),kit=realm(c.race)
 const actions:PersonnelAction[]=[],rows:SlateRow[]=[]
 const line=(title:string,detail:string,p?:Role)=>rows.push({title,detail,...(p?{who:p.name,avatar:p.avatar,portrait:p.portrait}:{})})
 const write=(action:PersonnelAction)=>{perform(c,action);actions.push(action)}
 const type=input.regime==='keep'?c.regime||'auto':input.regime
 const nextDepth=input.depth==='keep'?c.depth:input.depth
 if(type!==(c.regime||'auto')||nextDepth!==c.depth){
   ensure(regime({...c,regime:type})!=='mobile'||!['town','province'].includes(nextDepth)||input.depth==='keep','随军制不会批量分设省市班子。可以指定单个驻地或改为并行管理')
   write({kind:'policy',regime:type,depth:nextDepth})
   line('建模范围',regimeNames[type]+' · '+depths[nextDepth]+'。降低范围会保留现任人员。')
 }
 const mobile=regime(c)==='mobile'
 function local(scope:string){
   ensure(!mobile||!scope.startsWith('p:'),'当前随军制不设行省，请指定具体驻地')
   const begin=c.offices.length
   const d=localOffice(c,scope)
   for(const added of c.offices.slice(begin)){
     actions.push({kind:'office',office:{...added}})
     line('设立 '+added.name,added.job)
   }
   return d
 }
 function createOffice(name:string,scope:string,job:string,parent:string,id:string=uid()){
   ensure(!c.offices.some(d=>d.name===name||d.id===id),'机构已存在或名称重复')
   const d={id,...office.parse({name,scope,job,parent,budget:0,notes:''})}
   write({kind:'office',office:d})
   line('设立 '+d.name,(parent?'隶属'+c.offices.find(x=>x.id===parent)?.name+'。':'')+d.job)
   return d
 }
 function person(d:Office,title:string,s:Step,fallbackBoss:string,duty?:Role['duty'],assignment?:string){
   const post=validName(title)
   const original=visiblePost(c,d.id,post)
   const from=s.who?personByName(c,s.who):undefined
   if(original&&original.id===from?.id)return original
   ensure(original?.id!==owner.id&&from?.id!==owner.id,'承办人不能任免自己，请换另一位秘书或组织官拟案')
   ensure(!from||!actions.some(a=>a.kind==='post'&&a.person.id===from.id),'同一人不能同时调任多个岗位')
   ensure(!original||!actions.some(a=>a.kind==='post'&&a.office===d.id&&a.title===post),'同一岗位出现多次任命，请重新安排')
   const base=from||nominee(c,d,post)
   const name=!from&&s.name?validName(s.name):base.name
   const job=s.job||assignment||original?.job||postJob(c,d.scope,post)||tasks[post]||d.job
   const bio=base.bio
   const candidate:Role={...roleSchema.parse({...base,name,title:post,job,bio,voice:(!from&&s.voice)||base.voice,
      dept:d.id,scope:d.scope,duty:duty||original?.duty||(/^[rp]:/.test(d.scope)?'地方':'自定义')}),id:base.id}
   const boss=s.boss==='主席'?'':s.boss?personByName(c,s.boss).id:original?.boss||fallbackBoss
   const reason=from?.dept?(from.title===post?'平调':/提拔|升任/.test(request)?'提拔':'调任'):'任命'
   const others=original?'，接替'+original.name+'（转待命）':''
   const old=from?.dept?'，卸任原职'+from.title:''
   const to=boss?'，向'+role(c,boss).name+'汇报':''
   const a={kind:'post' as const,person:candidate,title:post,boss,office:d.id,reason}
   write(a)
   line(d.name+' · '+post,reason+name+old+others+to+'。'+job,candidate)
   return role(c,candidate.id)
 }
 const lead=(d:Office,title:string)=>visiblePost(c,d.id,title)?.id||''
 function installTeam(scope:string){
   if(scope.startsWith('r:')&&!mobile&&['town','province'].includes(input.depth)){
     const p=c.towns.find(t=>'r:'+t.key===scope)?.province
     if(p&&!input.steps.some(s=>s.action==='post'&&s.target===p))installTeam('p:'+p)
   }
   const d=local(scope)
   const upper=d.parent&&c.offices.find(x=>x.id===d.parent)
   let boss=(upper&&lead(upper,postNames('p:',c)[0]))||acting(c,'coin')?.id||''
   for(const [i,title] of postNames(scope,c).entries()){
     const seated=visiblePost(c,d.id,title)
     const next=seated||person(d,title,step('post'),boss,'地方',postJob(c,scope,title)||tasks[title]||d.job+' 具体负责'+title+'事务。')
     if(seated&&boss&&!seated.boss&&seated.id!==boss){
       write({kind:'reportTo',who:seated.id,boss})
       line(seated.name+' · '+title,'保留原职，向'+role(c,boss).name+'汇报。',seated)
     }
     if(i===0)boss=next.id
   }
 }
 function cabinet(){
   const seats=['scribe','coin','envoy','marshal','scholar','staff']
   const duties:Role['duty'][]=['秘书','内政','外交','军事','科技','组织']
   for(let i=0;i<seats.length;i++){
     const id='dept-'+seats[i],j=i===5?6:i
     const d=dept(c,id)||createOffice(kit.offices[j],'全境',duties[i]+'事务，向'+kit.assembly+'呈报。','',id)
     const serving=c.roles.some(a=>a.kind==='strategy'&&a.duty===duties[i]&&activeRole(c,a)&&!a.scope.startsWith('r:')&&!a.scope.startsWith('p:'))
     if(!serving)person(d,kit.posts[i===5?9:i],step('post'),'',duties[i])
   }
 }
 const targets=new Set<string>()
 const mark=(key:string)=>{ensure(!targets.has(key),'同一事项出现矛盾安排，请分别明确');targets.add(key)}
 for(const s of input.steps){
   if(['meeting','attach','budget','unlimit'].includes(s.action))continue
   if(s.action==='cabinet'){cabinet();continue}
   if(s.action==='town'||s.action==='province'){
      if(s.target==='全部'){
        ensure(!mobile,'随军制须点名具体据点')
        const list=s.action==='town'?c.towns.map(t=>'r:'+t.key):provinces(c).map(p=>'p:'+p)
        ensure(list.length>0,'没有查到可委任的辖区')
        for(const key of list)installTeam(key)
      }else installTeam(site(c,s.target,s.action))
      continue
   }
   if(s.action==='release'||s.action==='reportTo'){
     const a=personByName(c,s.who)
     ensure(a.id!==ownerId,'请由另一位组织官办理承办人的调动')
     ensure(a.scope!=='待命','该人选已在人才库')
     if(s.action==='reportTo'){
       const boss=s.boss==='主席'?'':personByName(c,s.boss).id
       mark('boss:'+a.id)
       if(boss!==a.boss){
        write({kind:'reportTo',who:a.id,boss})
        line(a.name+' · '+a.title,'改为向'+(boss?role(c,boss).name:'主席')+'直接汇报。',a)
       }
     }else{
       mark('post:'+a.id)
       const old=a.title
       const sub=c.roles.filter(r=>r.boss===a.id&&activeRole(c,r))
       const tasks=c.orders.filter(o=>o.owner===a.id&&['pending','passed'].includes(o.status))
       write({kind:'release',who:a.id})
       line(a.name+' · 调回人才库','解除'+old+'及军团委任，保留私聊与履历。'+(sub.length?'下属暂归主席。':'')+(tasks.length?'中止 '+tasks.length+' 件待办。':''),a)
     }
     continue
   }
   if(s.action==='office'){
     const existing=dept(c,s.target)
     const upper=s.boss?dept(c,s.boss):undefined
     if(s.boss&&!upper)ensure(s.boss==='主席'||!!personByName(c,s.boss),'未找到上级')
     const d=existing||createOffice(validName(s.target),'全境',s.job||'协调'+s.target+'日常事务，向议会汇报。',upper?.id||'')
     if(!s.post&&!s.who&&c.roles.some(r=>r.dept===d.id&&activeRole(c,r)))continue
     const title=s.post||(/部$/.test(d.name)?'部长':/局$/.test(d.name)?'局长':/署$/.test(d.name)?'署长':'主管')
     const old=visiblePost(c,d.id,title)
     if(!old||s.who){
       const boss=upper?c.roles.find(x=>x.dept===upper.id&&activeRole(c,x))?.id||'':''
       person(d,title,{...s,boss:upper?'':s.boss},boss)
     }
     continue
   }
   if(s.action==='post'){
     const known=dept(c,s.target)
     const town=postNames('r:',c),province=postNames('p:',c)
     const match=exactPost(c,s.post)?.level
     const d=known||local(site(c,s.target,match))
     ensure(!mobile||!['省长','市长','镇长'].includes(s.post),'随军班子请用驻地职衔，或先改用领地制')
     const localPost=/^[rp]:/.test(d.scope),first=localPost?postNames(d.scope,c)[0]:''
     const post=postTitle(c,d.scope,s.post)||first||'主管'
     const upper=d.parent&&c.offices.find(x=>x.id===d.parent)
     const boss=post===first?(upper&&lead(upper,province[0]))||acting(c,'coin')?.id||'':lead(d,first)
     const defaultDuty:Record<string,Role['duty']>={'dept-envoy':'外交','dept-staff':'组织','dept-coin':'内政','dept-scholar':'科技','dept-marshal':'军事','dept-scribe':'秘书'}
     person(d,post,s,boss,defaultDuty[d.id])
     continue
   }
   if(s.action==='army'||s.action==='revoke'){
     const forces=s.target==='全部'?c.armies:[lookupForce(c,s.target)]
     ensure(forces.length,'当前没有可核对的野战军团')
     for(const f of forces){
       mark('army:'+f.key)
       const old=c.commissions.find(x=>x.key===f.key&&!x.until)
       if(s.action==='revoke'){
         if(old){write({kind:'revoke',key:f.key});line(f.name,'收回议会委任，交还主席。')}
         continue
       }
       if(old&&s.target==='全部'&&!s.who)continue
       const d=dept(c,'dept-marshal');ensure(d,'请先恢复中央军事部门')
       const post=(f.name+' · '+(s.post||'随军将军')).slice(0,80)
       const job=s.job||commissionTask
       const who=s.who?personByName(c,s.who):visiblePost(c,d.id,post)||person(d,post,{...s,name:s.target==='全部'?'':s.name},acting(c,'marshal')?.id||'','将军',job)
       ensure(!/^[rp]:/.test(who.scope)&&!c.offices.find(o=>o.id===who.dept&&/^[rp]:/.test(o.scope)),'地方官请先调离辖区再委任军团')
       const assignment:Charge={who:who.id,key:f.key,forceName:f.name,from:c.turn,policy:s.policy,job}
       write({kind:'army',assignment})
       line(f.name+' · '+who.name,({manual:'仅登记',watch:'敌情预警',request:'遇敌请示'})[s.policy]+'。'+job+' 不会自动接管游戏。',who)
     }
   }
 }
 // Fill defaults last so an individually named officer gets their requested seat.
 if(!mobile&&input.depth!=='keep'&&['province','town'].includes(nextDepth)){
   for(const p of provinces(c))installTeam('p:'+p)
   if(nextDepth==='town')for(const t of c.towns)installTeam('r:'+t.key)
   // Reconnect an exceptional town created before its provincial seat.
   for(const d of c.offices.filter(d=>d.scope.startsWith('r:')&&d.parent)){
     const top=visiblePost(c,d.id,postNames(d.scope,c)[0])
     const supervisor=visiblePost(c,d.parent,postNames('p:',c)[0])
     if(top&&supervisor&&(!top.boss||top.boss==='coin')){
       write({kind:'reportTo',who:top.id,boss:supervisor.id})
       line(top.name+' · '+top.title,'向'+supervisor.name+'汇报。',top)
     }
   }
 }
 const resolveOffice=(v:string)=>{
   const existing=dept(c,v)
   if(existing)return existing
   const scope=site(c,v)
   const locals=c.offices.filter(d=>d.scope===scope)
   ensure(locals.length===1,'请指定“'+v+'”的具体在职部门')
   return locals[0]
 }
 // Evaluate requests for new departments and their members against the final
 // roster, even if the chair mentioned the meeting first.
 const capText=(amount:number)=>amount?amount.toLocaleString('zh-CN')+' 金':'未设上限'
 for(const s of input.steps){
   if(s.action==='attach'){
     ensure(changeParent.test(request),'请明确部门隶属关系')
     const d=resolveOffice(s.target),parent=s.boss==='主席'?'':resolveOffice(s.boss).id
     mark('attach:'+d.id)
     if(parent===d.parent)continue
     const name=(key:string)=>c.offices.find(x=>x.id===key)?.name||'主席'
     const from=name(d.parent)
     write({kind:'attach',office:d.id,parent})
     line(d.name+' · 调整隶属',from+' → '+name(parent)+'。人员汇报线和辖区保持不变，另有批示的按清单办理。')
   }
   if(s.action==='budget'||s.action==='unlimit'){
     const d=resolveOffice(s.target)
     mark('budget:'+d.id)
     const a=accountDecision(c,d,s.cap,request,s.action==='unlimit')
     if(a.cap===d.budget)continue
     const from=capText(d.budget)
     write(a)
     line(d.name+' · 每回合建设上限',from+' → '+capText(a.cap)+'。已用 '+a.spent+' 金，在途或待核实 '+a.committed+' 金。只限制本部门的议会建设申请，不从国库划款。')
   }
 }
 for(const s of input.steps)if(s.action==='meeting'){
   mark('meeting')
   const {meeting,attendees}=invitationList(c,request,s.invite,s.name,s.job,{
    office:v=>dept(c,v),site:(v,level)=>site(c,v,level),army:v=>lookupForce(c,v).key
   })
   write(meeting)
   line('召集 · '+meeting.title,meeting.topic.replace(/[。！!?？]+$/,'')+'。共 '+meeting.members.length+' 席，'+attendees+'。批准后再由您主持发言。')
 }
 ensure(c.roles.some(a=>a.kind==='strategy'&&activeRole(c,a)),'至少保留一位在任政务官')
 ensure(actions.length,'所列岗位均已有人负责，没有需要你批复的变动')
 const count=(kind:PersonnelAction['kind'])=>actions.filter(a=>a.kind===kind).length
 const totals=(['office','post','release','army','revoke','reportTo','attach','budget','meeting'] as const).map((kind,i)=>{
   const n=count(kind)
   return n?['新设 '+n+' 个机构','任调 '+n+' 人','调回 '+n+' 人','委任 '+n+' 支军团','收回 '+n+' 项委任','调整 '+n+' 条汇报关系','调整 '+n+' 个部门的隶属','调整 '+n+' 项限额','召集专题会'][i]:''
 }).filter(Boolean)
 if(count('policy'))totals.unshift(regimeNames[type]+' · '+depths[nextDepth])
 return {signature:signature(source),request,actions,rows,summary:totals.join('，')+'。'}
}

// Explicit requests can be handled offline. Unknown names and ambiguous
// jurisdiction are held for clarification instead of inferring a target.
export function wantsStaff(text:string,c?:Campaign){
 const q=text.replace(/\s/g,'')
 if(!q||/(?:只是|只想|我想)?(?:了解|介绍|看看|查询|查询一下|列出|查看|盘点)(?:一下)?(?:目前的|现在的|现有的)?(?:组织架构|人事|名册|各地)|(?:谁是|是谁|有哪些|分析一下|谈谈|有什么建议|不要改|暂不调整)/.test(q))return false
 if(/(处决|斩首|永久离任|永远删除|删除档案)/.test(q))return false
 const whole=/(组阁|组班|搭班|建班|配齐|组建班子|配班子|班子|组织架构|人事安排|机构设置|全境任命|重新分工|全权管理组织|随军制|领地制|按行省管理|管到行省|管理到城镇|建立部门)/
 if(/暂不|先别|先不|不用|不必|无需|不要|别再/.test(q)&&/(召集|开会|调整预算|取消上限|组织会议)/.test(q)&&!/(但|只需|改为)/.test(q))return false
 if(convene.test(q)||removeCap.test(q)||changeCap.test(q)&&amounts(q).length>0||changeParent.test(q)&&/(部|署|院|厅|局|司|机构|部门)/.test(q))return true
 if(whole.test(q))return true
 if(/换个|换一|换掉|选派|安排一|提名|推荐|挑选/.test(q)&&/市长|省长|镇长|守备官|财税官|营造官|治安官/.test(q)&&!/(提拔|升任|调任|平调|任命|下设|部门|汇报|调回|军团)/.test(q))return false
 if(c&&parsePost(c,q)&&/提名|换一|替换|换个|安排|选派|任命|更换|调任|换掉|接任/.test(q))return true
 const hr=/(新设|增设|成立|设立|新建|组建|任命|选派|派个|派一|各派|安排|分配|委任|委派|调任|调到|调去|平调|调回|担任|接任|出任|提拔|换掉|换个|撤换|撤职|收回|改派|分管|直属|直接汇报|直接向|归.*管|让.+管|晋升|升任|解职|辞职|撤回|招募)/
 if(hr.test(q)&&/(部门|办事处|司$|厅|署|团长|派个将军|负责人|军团|将军|省长|市长|镇长|人才库|人才池|部长|总督|官员|局长|人选|主管|[\u4e00-\u9fff]{2,}(部|局|院|处|司)|汇报|管辖|手下|调任|提拔|撤职|换掉|解职)/.test(q))return true
 return false
}

export function localArrangement(c:Campaign,ask:string):Arrangement{
 const raw=ask.replace(/\s+/g,'')
 // A request to convene a town's council must never staff an empty town.
 // Parse the invitations separately from clauses that change the roster.
 let q=raw
 const spec:Arrangement={depth:'keep',regime:'keep',steps:[],question:''}
 const add=(s:Step)=>spec.steps.push(s)
 const references=(text:string)=>{
   const refs=[...c.offices.map(x=>x.name),...Object.keys(aliases),...c.towns.map(t=>t.name),...provinces(c)]
    .filter(x=>x&&text.includes(x)).sort((a,b)=>b.length-a.length)
   return Array.from(new Set(refs)).filter(v=>!refs.some(other=>v!==other&&other.includes(v))).sort((a,b)=>text.indexOf(a)-text.indexOf(b))
 }
 const chunks=raw.replace(/(\d)[,，](?=\d{3}(?!\d))/g,'$1').split(/[，,。；;！!]/).filter(Boolean)
 const orgOnly=new Set<string>()
 const meeting=chunks.find(v=>convene.test(v))
 if(meeting){
   orgOnly.add(meeting)
   const agenda=chunks.find(v=>/^(?:只|仅)?(?:议题|主题|讨论|探讨|分析|聊聊|复盘|商量|商议|议一议|研究一下)/.test(v))
   if(agenda)orgOnly.add(agenda)
   const topic=(agenda||meeting.match(/(?:议题|主题|讨论|商量|商议|议一议).+$/)?.[0]||'').replace(/^(?:议题|主题)(?:为|是)?[：:]?/,'')
   const meetingTitle=raw.match(/(?:开|举行|召集)(?:一次|一场|个|一场名为|名为)?[「“]([^」”]{2,32})[」”](?:专题会|会议|会)/)?.[1]
   const group=meeting.split(/议题|主题|讨论|商量|商议|议一议/)[0].replace(/^.*?(?:召集|把|请|安排)/,'')
   const invite:Invitation[]=[]
   const push=(kind:Invitation['kind'],target:string)=>{if(!invite.some(i=>i.target===target&&i.kind===kind))invite.push({kind,target})}
   const addSet=(text:string)=>{
     const force=text.match(/第(?:[一二三四五六七八九十]|\d+)(?:军团|军|支军团|支部队|部队)|#\d+/)?.[0]
     if(force)push('army',force)
     const names=c.roles.filter(a=>a.kind==='strategy'&&!a.archived&&lordNames(a).some(v=>text.includes(v)))
     for(const a of names)if(!text.includes(a.name)){
       const alias=lordNames(a)[1]
       ensure(c.roles.filter(b=>!b.archived&&lordNames(b).includes(alias)).length===1,'称谓不唯一，请用全名称呼领主')
     }
     for(const a of names)push(/直属|下属|下级/.test(text)?'reports':'person',a.name)
     if(!names.length){
       const titles=c.roles.filter(a=>a.kind==='strategy'&&!a.archived).flatMap(a=>[a.title,...nicknames(a)])
          .filter(x=>x&&text.includes(x)).sort((a,b)=>b.length-a.length)
       for(const name of titles)if(!titles.some(v=>v!==name&&v.includes(name))){
         push(/直属|下属|下级/.test(text)?'reports':'person',name)
       }
       if(titles.length)return
     }
     if(/首都|帝都/.test(text))push('town','首都')
     for(const name of references(text)){
       if(dept(c,name))push('office',name)
       else if(c.towns.some(t=>t.name===name))push('town',name)
       else push('province',name)
     }
   }
   for(const s of group.split(/、|和|以及|与|加上|还有|再加/))if(s)addSet(s)
   if(!invite.length)spec.question='请说明要请哪些在任人员、部门或地方班子到会。'
   else add(step('meeting','',{invite,name:meetingTitle||(topic?topic.slice(0,24)+' · 专题会':'第 '+c.turn+' 回合专题会'),job:topic}))
 }
 for(const chunk of chunks){
   if(orgOnly.has(chunk))continue
   const refs=references(chunk)
   if(changeCap.test(chunk)||removeCap.test(chunk)){
      const numbers=amounts(chunk)
      if(refs.length!==1||!removeCap.test(chunk)&&numbers.length!==1)spec.question='请每句指定一个部门和一个确切的每回合建设上限，解除请写“取消预算上限”。'
      else {add(step(removeCap.test(chunk)?'unlimit':'budget',refs[0],{cap:numbers[0]||0}));orgOnly.add(chunk)}
      continue
   }
   if(changeParent.test(chunk)&&!/(?:下设|新设|增设|设立|成立|开设|组建|新建|汇报)/.test(chunk)&&
      (refs.length===2||refs.length===1&&chunk.includes('主席'))){
      add(step('attach',refs[0],{boss:refs[1]||'主席'}))
      orgOnly.add(chunk)
   }
 }
 q=chunks.filter(v=>!orgOnly.has(v)).join('，')
 const mentioned=c.roles.filter(a=>a.kind==='strategy'&&!a.archived&&q.includes(a.name))
 const active=mentioned.filter(a=>a.scope!=='待命')
 const mobile=/随军制|随群制|只随军|不设省|不要市长|不设市长|游牧|跟着兽群|跟着军团/.test(q)
 if(mobile){spec.regime='mobile';spec.depth='central'}
 else if(/据点与军团并行|并行管理|混合制/.test(q))spec.regime='mixed'
 else if(/领地制/.test(q))spec.regime='territory'
 const full=/(组阁|组织架构|搭一套班子|全境班子|补齐各部|全权组|全权安排|帮我组班|全权管理)/.test(q)
 if(full)add(step('cabinet'))
 if(!mobile){
   if(/(只|仅)(?:保留|设|管|到|管到)?(最高|中央)|仅开会/.test(q))spec.depth='central'
   else if(/(所有|每个|每座|全部|按|到|各)(?:本方)?(?:城镇|城市|市镇)|城镇级/.test(q))spec.depth='town'
   else if(/(所有|每个|全部|按|到|各)(?:本方)?(?:行省|省份|省)|行省级/.test(q))spec.depth='province'
   else if(full&&regime(c)!=='mobile'&&provinces(c).length&&!/只|仅/.test(q))spec.depth=c.depth==='town'?'town':'province'
 }
 const off=/调回人才|人才库待命|回到人才|撤职|解职|辞职|撤回.*人才/.test(q)
 if(off){
   if(!active.length)spec.question='请点明需要调回人才库的现任人员姓名。'
   for(const a of active)add(step('release','',{who:a.id}))
 }
 const cfg=/强硬|反驳|敢|直言/.test(q)?'敢当面质疑上级，说话先列证据，再给出备选。':/节俭|保守|省钱/.test(q)?'凡事先算最坏的一笔账，不接受没有回报的支出。':''
 const towns=c.towns.filter(t=>q.includes(t.name)||(t.capital&&/首都|帝都/.test(q)))
 const match=parsePost(c,q),wantPost=match?.title||''
 if(!off&&!mobile&&wantPost&&!/(班子|每个|各省|各市|所有|每座)/.test(q)){
   const province=match?.level==='province'
   const target=province?[...new Set([...provinces(c).filter(p=>q.includes(p)),...towns.map(t=>t.province).filter(Boolean)])]:towns.map(t=>t.name)
   if(target.length!==1)spec.question='请写明人选要去的本方行省或城镇。'
   else add(step('post',target[0],{post:wantPost,voice:cfg,who:mentioned[0]?.id||''}))
 }else if(/班子|组班|配齐|单独设|单独管|特别管理/.test(q)){
   for(const t of towns)if(spec.depth!=='town')add(step('town',t.name))
   if(!towns.length&&spec.depth==='keep')for(const p of provinces(c))if(q.includes(p))add(step('province',p))
 }
 for(const m of q.matchAll(/(?:新设|增设|设立|成立|开设|组建|新建|下设)(?:一个|一家|一所|独立)?[“「]?([\u4e00-\u9fff]{2,12}?(?:办事处|总署|部|局|厅|署|院|司|处))(?=[，,。；;、!！“”「」并由让给和下负再任指安配归需]|$)/g)){
   const name=m[1]
   const part=q.slice(m.index!+m[0].length).replace(/(再|另|并)?(新设|增设|下设|成立).*/,'')
   const parent=c.offices.find(o=>part.includes(o.name)&&/(隶属|下属|归|直属)/.test(part))?.name||
       (m[0].startsWith('下设')?spec.steps.findLast(v=>v.action==='office')?.target:'')||''
   const post=part.match(/部长|局长|署长|总管|总督|主管|关长/)?.[0]||''
   const job=part.match(/负责[^。；;，,]{1,120}/)?.[0]||''
   const who=mentioned.find(a=>part.includes(a.name))?.id||''
   add(step('office',name,{post,job,who,boss:parent,voice:cfg}))
 }
 if(!off&&/(军团|部队|军队|随军将军)/.test(q)&&/(将军|委任|派人|军团长|收回|管|指挥|负责)/.test(q)){
   const all=/(全部|所有|各|每一?)(?:本方|外派|现有|在外|可用)?(?:支|个)?(?:军团|部队|军队)|全军(?:各|每|派|委任)/.test(q)
   const army=all?'全部':q.match(/第(?:[一二三四五六七八九十]|\d+)(?:军团|军|支军团|支部队|部队)|#\d+/)?.[0]||c.armies.find(f=>q.includes(f.name))?.name||''
   if(!army)spec.question='请告诉我由哪支军团接受委任。'
   else add(step(/收回|撤回/.test(q)?'revoke':'army',army,{who:mentioned.find(a=>q.split(/[，。；,;]/).some(s=>s.includes(a.name)&&/军团|军队|将军|派往|委任/.test(s)))?.id||'',policy:/请示|先问|申请/.test(q)?'request':/预警|警戒|提醒|报告|留意/.test(q)?'watch':'manual'}))
 }
 if(!off&&active.length>1&&/汇报|直属|上级|归.+管/.test(q)){
   const [subject,boss]=active.sort((a,b)=>q.indexOf(a.name)-q.indexOf(b.name))
   add(step('reportTo','',{who:subject.id,boss:boss.id}))
 }
 if(!spec.question&&!spec.steps.length&&spec.depth==='keep'&&spec.regime==='keep')spec.question='请告诉我需要调整的岗位、驻地或军团。例如“只管到行省，首都单独配班子”。'
 return spec
}

export function offer(c:Campaign,r:Room,ownerId:string,request:string,arrangement:Arrangement,revisionOf?:string){
 const slate=planStaff(c,ownerId,request,arrangement)
 ensure(r.members.includes(ownerId)&&r.stage!=='休会','请先邀请秘书或组织官')
 const title=slate.rows.length===1?slate.rows[0].title.slice(0,80):realm(c.race).assembly+(organizationSheet(slate)?' · 组织安排':' · 组阁与任免')
 const o:Order={...seedDraft('staff',ownerId,title,slate.summary),target:'dept-staff',id:uid(),room:r.id,turn:c.turn,at:Date.now(),status:'pending',result:'',slate,revisionOf}
 c.orders.unshift(o)
 return o
}

