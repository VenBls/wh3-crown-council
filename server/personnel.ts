import {defaultSeat,scopeName,postNames,provinces,activeRole,type Role,type Campaign,type Office,type Town} from '../shared/model.ts'
import {uid,ensure,addMsg,privateRoom} from './council.ts'
import {randomInt} from 'node:crypto'
export function usable(c:Campaign,scope:string){
 return scope.startsWith('r:')?c.towns.some(t=>t.key===scope.slice(2)):scope.startsWith('p:')?c.towns.some(t=>t.province===scope.slice(2)):true
}
export function scopeOf(c:Campaign,a:Role){
 const dep=c.offices.find(d=>d.id===a.dept)
 return dep&&/^[rp]:/.test(dep.scope)?dep.scope:a.scope
}
export function authority(c:Campaign,a:Role,key?:string){
 ensure(activeRole(c,a),'该官员已离任、待命或失去辖区，请重新指定')
 const scopes=[a.scope,scopeOf(c,a)]
 for(const s of scopes){
  ensure(usable(c,s),'辖区已丢失，该岗位权限已冻结')
  if(key&&s.startsWith('r:'))ensure(s==='r:'+key,'负责人不能跨城办理')
  if(key&&s.startsWith('p:'))ensure(s==='p:'+c.towns.find(t=>t.key===key)?.province,'负责人不能跨省办理')
 }
}
import {portraitCount} from '../shared/local-portraits.ts'
import {localRoster,localTraits} from '../shared/reserve.ts'
import {parsePost,postJob} from '../shared/posts.ts'
import {realm,regime} from '../shared/realms.ts'
function givenName(c:Campaign){
 const choices=realm(c.race).names,used=new Set(c.roles.map(a=>a.name))
 const draw=()=>choices[randomInt(choices.length)]
 for(let i=0;i<72;i++){
   const a=draw(),b=draw(),short=a.slice(0,1)+b.slice(1)
   const name=i<40?short:a+'·'+b
   if(!used.has(name)&&name.length>=2&&!/(.)\1\1/.test(name))return name
 }
 return draw()+'·'+c.roles.length
}
export function nominee(c:Campaign,office:Office,post:string):Role{
 const kit=realm(c.race),mobile=regime(c)==='mobile'
 // Prefer new local portraits to sharing one with a core officer. Never
 // replace an existing personal portrait when a person moves to a new post.
 const existing=c.roles.filter(a=>!a.archived).concat(c.orders.filter(o=>['pending','passed'].includes(o.status)).flatMap(o=>[
   ...(o.candidate?[o.candidate]:[]),...(o.slate?.actions.filter(x=>x.kind==='post').map(x=>x.person)||[])
 ]))
 const ranks=Array.from({length:portraitCount(kit.key)},(_,i)=>{
    const people=existing.filter(a=>!a.portrait&&a.avatar===i)
    const count=people.length+people.filter(a=>a.dept===office.id).length*100
    return {i,score:count*100+(i<10?10:0)+randomInt(10)}
 })
 const avatar=ranks.sort((x,y)=>x.score-y.score)[0].i
 const preferred=localRoster[kit.key]?.[avatar-10]
 let name=preferred&&!c.roles.some(a=>a.name===preferred)&&!existing.some(a=>a.name===preferred)?preferred:givenName(c)
 for(let n=0;n<5&&existing.some(a=>a.name===name);n++)name=givenName(c)
 const trait=localTraits[avatar-10]
 const choices=localTraits.filter(t=>!existing.some(a=>a.dept===office.id&&a.voice===t))
 const voice=trait&&choices.includes(trait)?trait:choices.length?choices[randomInt(choices.length)]:localTraits[randomInt(localTraits.length)]
 return {...defaultSeat('strategy'),id:uid(),name,title:post,dept:office.id,duty:/^[rp]:/.test(office.scope)?'地方':'自定义',
  avatar,scope:office.scope,job:office.job,voice,bio:kit.offices[6]+'提名，'+(mobile?'随军任职。':'来自'+scopeName(c,office.scope)+'。')}
}
// A short-lived, in-world nominee is prepared before the speaker replies.
// Nothing is entered into the roll or assigned a seat until the chair signs.
export function prepareNominee(c:Campaign,ask:string):Role|undefined{
 const q=ask.replace(/\s+/g,'')
 if(!/(提名|举荐|推荐|物色|选派|挑选|换个|换一|找个|找一|新任|新人|新面孔|安排一|换掉)/.test(q)||
   /(平调|调任|提拔|升任|指定|叫做|名叫|不要提名|不任命|不换|不提名)/.test(q))return
 const targetPost=parsePost(c,q)
 if(!targetPost)return
 const post=targetPost.title,prov=targetPost.level==='province'
 const towns=c.towns.filter(t=>q.includes(t.name)||(t.capital&&/首都|帝都/.test(q)))
 const scopes=prov?[...new Set(c.towns.filter(t=>t.province&&(q.includes(t.province)||towns.includes(t))).map(t=>'p:'+t.province))]:towns.map(t=>'r:'+t.key)
 if(scopes.length!==1)return
 const scope=scopes[0]
 const office=c.offices.find(o=>o.scope===scope)||{id:'',name:scopeName(c,scope),scope,job:tasks[post]||'专掌本镇建设、预算与居民事务。',notes:'',parent:'',budget:0}
 const candidate=nominee(c,office,post)
 candidate.dept=''
 candidate.job=postJob(c,scope,post)||tasks[post]||office.job
 if(/敢|直言|反驳|强硬|谏诤/.test(q))candidate.voice='敢于当面反驳上级。先列地方的实账，再提出替代办法，忌讳空口许诺。'
 else if(/省钱|节俭|保守|谨慎/.test(q))candidate.voice='节俭谨慎，先算最坏的代价。听到追加开支会追问钱从何来。'
 else if(/民生|爱民|亲民/.test(q))candidate.voice='说话直白，凡事从街市与百姓的生计开头，不轻言加税。'
 return candidate
}
export function endPost(c:Campaign,a:Role,reason:string){
 for(const t of c.tenures)if(t.person===a.id&&t.until==null){t.until=c.turn;t.reason=reason}
 a.dept='';a.scope='待命';a.boss=''
 for(const x of c.commissions)if(x.who===a.id&&!x.until)x.until=c.turn
 for(const r of c.roles)if(r.boss===a.id)r.boss=''
 for(const o of c.orders)if(o.owner===a.id&&['pending','passed'].includes(o.status)){o.status='failed';o.result='承办人已离任，请重新交办'}
}
export function assign(c:Campaign,a:Role,office:string,title:string,reason:string){
 const dep=c.offices.find(d=>d.id===office)
 ensure(dep&&usable(c,dep.scope),'辖区不可用')
 ensure(!a.archived,'此人已离开名册')
 ensure(!a.legend||!a.legend.silenced&&a.legend.state!=='missing','传奇领主已暂停参政或去向待核')
 const prev=c.roles.find(x=>x.dept===office&&x.title===title&&!x.archived&&x.id!==a.id)
 const direct=prev?.boss
 const reports=prev?c.roles.filter(x=>x.boss===prev.id&&x.id!==a.id):[]
 if(prev)endPost(c,prev,'换任')
 if(a.dept)endPost(c,a,'调任')
 a.dept=office;a.title=title;a.scope=dep.scope
 if(/^[rp]:/.test(dep.scope)){
   const parent=c.roles.find(m=>m.dept===dep.parent&&m.title===postNames('p:',c)[0]&&activeRole(c,m))
   const lead=c.roles.find(m=>m!==a&&m.dept===office&&m.title===postNames(dep.scope,c)[0]&&activeRole(c,m))
   const proposed=direct??lead?.id??parent?.id??c.roles.find(m=>m!==a&&m.duty==='内政'&&activeRole(c,m)&&!/^[rp]:/.test(m.scope))?.id??''
   const seen=new Set([a.id,...reports.map(x=>x.id)])
   let cycle=false
   for(let id=proposed;id;id=c.roles.find(x=>x.id===id)?.boss||''){
      if(seen.has(id)){cycle=true;break}
      seen.add(id)
   }
   a.boss=cycle?'':proposed
   a.duty='地方'
   a.job=prev?.job||postJob(c,dep.scope,title)||a.job
 }else if(direct&&direct!==a.id&&c.roles.some(m=>m.id===direct&&activeRole(c,m)))a.boss=direct
 if(prev){
   for(const x of reports)if(!x.archived)x.boss=a.id
   for(const r of c.rooms)if(r.mode!=='private'&&r.stage!=='休会'&&r.members.includes(prev.id)){
     r.members=Array.from(new Set(r.members.map(i=>i===prev.id?a.id:i)))
     r.queue=Array.from(new Set(r.queue.map(i=>i===prev.id?a.id:i)))
   }
 }
 c.tenures.push({id:uid(),office,post:title,person:a.id,from:c.turn,reason})
 dep.notes=(dep.notes+'\n第'+c.turn+'回合 '+a.name+' 接任'+title+(prev?'，前任为'+prev.name:'')).slice(-800)
 return a.name+'出任'+dep.name+' · '+title+(prev?'，'+prev.name+'转为待命。':'。')
}
export function appoint(c:Campaign,office:string,nameOrId:string,post:string,random=false){
 const d=c.offices.find(x=>x.id===office)
 ensure(d,'机构不存在')
 let a=c.roles.find(a=>(a.id===nameOrId||a.name===nameOrId)&&!a.archived)
 if(!a){
   a=nominee(c,d,post)
   if(nameOrId&&!random)a.name=nameOrId.slice(0,80)
   a.dept=''
   c.roles.push(a)
 }
 ensure(a.kind==='strategy','人事任命仅限政务官员')
 return assign(c,a,office,post,'任命')
}
export function localOffice(c:Campaign,scope:string):Office{
 ensure(/^[rp]:/.test(scope)&&usable(c,scope),'辖区不可用')
 let d=c.offices.find(x=>x.scope===scope)
 if(!d){
   const p=scope.startsWith('p:')
   const prov=c.towns.find(x=>'r:'+x.key===scope)?.province
   const mobile=regime(c)==='mobile'
   const parent=prov&&!mobile?localOffice(c,'p:'+prov).id:''
   const suffix=mobile?'驻地':realm(c.race).style==='城邦'?(p?'政府':'市政厅'):(p?'辖区':'据点')
   d={id:uid(),name:scopeName(c,scope)+suffix,scope,parent,notes:'',budget:0,job:mobile?'管理已确认的营地与据点，向随军首领汇报，不推定有税收或城建。':p?'统筹行省税务与属地预算，汇总各市报告。':'管理城镇发展、产出与建设请求，向行省报告。'}
   c.offices.push(d)
 }
 return d
}
export function reconcile(c:Campaign,towns:Town[]){
 const lost=c.towns.filter(x=>!towns.some(t=>t.key===x.key))
 const gained=towns.filter(t=>!c.towns.some(x=>x.key===t.key))
 c.lost=[...c.lost.filter(x=>!towns.some(t=>t.key===x.key)),...lost]
 c.towns=towns
 for(const t of lost){
   const events=['失去对'+t.name+'的管理权，相关权限已冻结。']
   for(const a of c.roles)if(!a.archived&&!a.legend&&scopeOf(c,a)==='r:'+t.key){
     const roll=c.personaEvents?randomInt(100):100
     if(roll<30){
       const result=roll<10?'阵亡':'失踪'
       endPost(c,a,'剧情 · '+result);a.archived=true
       events.push('〔虚构剧情〕'+a.name+result)
     }
   }
   c.news.push(events.join(' '))
 }
 for(const t of gained)c.news.push('纳入本方辖区：'+t.name+'。')
 if(gained.length)staffByDepth(c)
 if((lost.length||gained.length)&&c.roles.some(a=>a.id==='staff'&&!a.archived)){
   const r=privateRoom(c,'staff')
   addMsg(c,r,'staff',c.news.slice(-lost.length-gained.length).join('\n'),'辖区变化','领地对照');r.unread++
 }
 c.news=c.news.slice(-100)
}


export const tasks:Record<string,string>={
 '省长':'汇总属城需求，核对行省范围、人口盈余与戒律资格，呈交一份综合简报。',
 '财税官':'比较行省税收和免税代价，核算控制力风险，报财政部复核。',
 '治安官':'对照控制力、腐蚀与瘟疫，区分治安问题与驻军情况。',
 '市长':'统筹本城建设与开支，向省长报告。不得替全省更改税制。',
 '营造官':'审核建筑槽、城镇等级、工期、建设成本与资源，向市长呈报。',
 '守备官':'清点当地驻军，报告防务建筑与治安缺口。驻军数不能替代控制力。'
}
export function establish(c:Campaign,scope:string){
 const d=localOffice(c,scope)
 const parent=c.roles.find(a=>a.dept===d.parent&&a.title===postNames('p:',c)[0]&&activeRole(c,a))
 let boss=parent?.id||c.roles.find(m=>m.duty==='内政'&&activeRole(c,m)&&!/^[rp]:/.test(m.scope))?.id||''
 for(const [i,post] of postNames(scope,c).entries()){
   let a=c.roles.find(a=>a.dept===d.id&&a.title===post&&!a.archived)
   if(!a){
     a=nominee(c,d,post)
     a.dept=''
     a.job=postJob(c,scope,post)||tasks[post]||d.job+' 具体职责为'+post+'。'
     c.roles.push(a)
     assign(c,a,d.id,post,'组建班子')
     a.boss=boss
   }
   if(i===0)boss=a.id
 }
 return d
}
export function staffByDepth(c:Campaign){
 if(regime(c)==='mobile')return
 if(['town','province'].includes(c.depth))for(const p of provinces(c))establish(c,'p:'+p)
 if(c.depth==='town')for(const t of c.towns)establish(c,'r:'+t.key)
}

export function armyNotice(c:Campaign,key:string){
 const f=c.armies.find(a=>a.key===key),x=c.commissions.find(a=>a.key===key&&!a.until)
 if(!x||x.policy==='manual'||!f?.threats||c.depth==='off')return
 const a=c.roles.find(a=>a.id===x.who&&activeRole(c,a))
 if(!a)return
 const r=privateRoom(c,a.id)
 const note=f.name+'报来敌情，附近已知敌方军团 '+f.threats+' 支。'+(x.policy==='request'?'请裁示是否调整任务，当前仍由您指挥。':'暂按原任务观察。')
 if(r.messages.some(m=>m.turn===c.turn&&m.body===note))return
 addMsg(c,r,a.id,note,'敌情预警',c.source==='demo'?'演示推演':'实机观测');r.unread++
}
