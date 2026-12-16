import {useState} from 'react'
import {UsersRound,PenLine,MessageCircle,Search,ChevronRight,ChevronDown,ScrollText,UserRoundCog,Check,Landmark,FilePenLine,CornerDownRight,Crown} from 'lucide-react'
import {organizationSheet,mood,scopeName,activeRole,statusText,postNames,type Role} from '../shared/model'
import {realm,regime,regimeNames} from '../shared/realms'
import {directory,personnelSecretary} from '../shared/hierarchy'
import {Face,Modal,Empty,useC,type Dialog} from './context'
import './organization.css'

export function Organization({d}:{d:Dialog}){
 const {c,dm,open,busy}=useC()
 const [kind,switchKind]=useState<Role['kind']>(d.role?.kind||'strategy')
 const [reserve,standby]=useState(d.role?!activeRole(c,d.role):false)
 const [q,search]=useState('')
 const [hidden,fold]=useState<string[]>([])
 const org=directory(c,kind),sec=personnelSecretary(c)
 const start=d.role?.id||org.people.find(a=>d.key&&(a.scope===d.key||a.dept===d.key))?.id
 const [choice,select]=useState(start||'')
 const nodes=reserve?org.waiting.filter(a=>org.find(a,q)).map(role=>({role,matched:true,level:0})):
  org.tree(q).filter(({role})=>q.trim()||!org.path(role).some(a=>hidden.includes(a.id)))
 const focus=nodes.find(n=>n.role.id===choice)?.role||nodes.find(n=>n.matched)?.role
 const kit=realm(c.race),isArmy=kind==='battle'
 const names=(a:Role)=>[org.office(a)?.name,a.scope&&scopeName(c,a.scope)].filter(Boolean).join(' · ')
 const links=focus?org.direct(focus.id):[]
 const chain=focus?org.path(focus):[]
 const jump=(a:Role)=>{
   select(a.id);standby(false);search('');fold([])
   requestAnimationFrame(()=>document.querySelector('.orgLine [aria-pressed="true"]')?.scrollIntoView({block:'nearest'}))
 }
 const invite=(members:Role[],title:string)=>{
   open({kind:'room',mode:isArmy?'battle':'team',topic:(title+' · '+(isArmy?'分工与战况':'本回合要事')).slice(0,80),title:(title+'专题会').slice(0,80),members:members.map(m=>m.id).slice(0,40)})
 }
 const admin=c.depth!=='off'&&!!sec&&!isArmy
 const roomTitle=focus&&(/^[rp]:/.test(focus.scope)?scopeName(c,focus.scope):org.office(focus)?.name||focus.name)
 const replacement=focus&&/^[rp]:/.test(focus.scope)&&postNames(focus.scope,c).includes(focus.title)
 return <Modal wide title="组织架构" caption={kit.assembly+' · '+regimeNames[regime(c)]+' · 按个人汇报关系查看。部门归属见各人履历。'}>
 <div className="line wrap orgTools">
  <div className="line wrap">{(['strategy','battle'] as const).map(k=><button key={k} aria-pressed={!reserve&&kind===k} className={!reserve&&kind===k?'chosen':''} onClick={()=>{standby(false);switchKind(k);select('');fold([]);search('')}}>{k==='battle'?'随军指挥':'政务班子'}</button>)}
    <button className={reserve?'chosen':''} aria-pressed={reserve} onClick={()=>{standby(!reserve);search('');select('')}}>待命与暂停 · {org.waiting.length}</button>
  </div>
  <div className="grow"/>
  {admin&&<button disabled={!!busy} onClick={()=>dm(sec)}><UserRoundCog/>找秘书组阁</button>}
 </div>
 <div className="orgGrid">
  <div className="orgRail">
   <label className="search"><Search/><input type="search" placeholder="姓名、职位、部门、辖区或军团" aria-label="查找组织成员" value={q} onChange={e=>{search(e.target.value);select('')}}/></label>
   <div className="orgTree scroll">
    {!reserve&&<div className="sovereign"><Crown/>{kit.leader} <small>在任 {org.people.length} 人</small>
     <button disabled={!org.direct('').length||c.depth==='off'||!!busy} className="bare" onClick={()=>invite(org.direct(''),kit.assembly)}>召集直属</button>
    </div>}
    {nodes.map(({role:a,level,matched})=>{
      const count=org.direct(a.id).length,collapsed=hidden.includes(a.id)
      return <div key={a.id} className={'orgLine'+(!matched?' branch':'')} style={{paddingLeft:Math.min(level,4)*13}}>
       {count&&!q.trim()?<button aria-label={(collapsed?'展开':'收起')+a.name+'的下属'} aria-expanded={!collapsed} className="icon" onClick={()=>fold(collapsed?hidden.filter(id=>id!==a.id):[...hidden,a.id])}>{collapsed?<ChevronRight/>:<ChevronDown/>}</button>:<span>{level>0&&<CornerDownRight/>}</span>}
       <button type="button" className="orgMember" aria-pressed={a===focus} onClick={()=>select(a.id)}>
        <Face a={a} size={35}/><span><b>{a.name}</b><small>{a.title}{/^[rp]:/.test(a.scope)?' · '+scopeName(c,a.scope):''}</small></span>
        {!!count&&<em>{count}</em>}
       </button>
      </div>
    })}
    {!nodes.length&&<Empty>{q?'未找到匹配的成员。':reserve?'这一组没有待命或暂停履职的成员。':'当前没有在任成员。'}</Empty>}
   </div>
  </div>
  {focus?<article className="orgDetail" aria-label="当前人选">
    <div className="line"><Face a={focus} size={68}/><div><h3>{focus.name}</h3>
    <p>{focus.title}</p><small>{names(focus)||'直辖'} · {reserve?focus.scope==='待命'?'待命':'辖区暂停':mood(c,focus)}</small></div></div>
    {!reserve&&<div className="chain"><Crown/>{kit.leader}{chain.map(a=><button className="bare" key={a.id} onClick={()=>jump(a)}><ChevronRight/>{a.name}</button>)}<span><ChevronRight/>{focus.name}</span></div>}
    {org.issues.has(focus.id)&&<p className="warn">{org.issues.get(focus.id)}</p>}
    <p>{focus.job}</p>
    {focus.voice&&<blockquote>{focus.voice}</blockquote>}
    {org.assignment(focus).map(t=><div className="box" key={t.key}>{t.forceName} #{t.key} · {({manual:'手动',watch:'预警',request:'请示'})[t.policy]}<p>{t.job}</p></div>)}
    {isArmy&&c.groups.filter(g=>g.owner===focus.id).map(g=><p key={g.name}>{g.name} · {g.units.length} 队</p>)}
    <div className="line wrap">
     {!reserve&&<button disabled={!!busy||c.depth==='off'} onClick={()=>dm(focus)}><MessageCircle/>私聊</button>}
     <button onClick={()=>open({kind:'profile',role:focus})}><ScrollText/>人事履历</button>
     <button onClick={()=>open({kind:'role',role:focus})}><PenLine/>编辑或调任</button>
    </div>
    {!reserve&&<>
     <div className="orgSubs">直接下属 · {links.length}</div>
     <div className="line wrap">{links.map(a=><button className="linkPerson" key={a.id} onClick={()=>jump(a)}><Face a={a} size={28}/>{a.name}<small>{a.title}</small></button>)}</div>
     {!links.length&&<small>没有直接下属。</small>}
     <div className="line wrap orgActions">
      {!!links.length&&<button className="gold" disabled={!!busy||c.depth==='off'} onClick={()=>invite([focus,...links],roomTitle!)}><UsersRound/>召集这套班子</button>}
      {admin&&sec!==focus&&<button disabled={!!busy} onClick={()=>dm(sec,replacement?
       '给'+scopeName(c,focus.scope)+'换一位敢直言的'+focus.title+'，请先呈报人选。':
       '请将'+focus.name+'调回人才库待命，保留履历，先给我看任免单。')}><FilePenLine/>{replacement?'请秘书拟换任':'拟调回人才库'}</button>}
     </div>
     {(links.length>=40||org.direct('').length>40)&&<small>一次最多自动勾选 40 人，可在会议名单里调整。</small>}
    </>}
    {admin&&<small>找秘书拟案会打开私聊草稿。发送后仍需审批。</small>}
  </article>:<Empty>在左侧选择成员以查看这套班子。</Empty>}
 </div>
 </Modal>
}

export function AppointmentSheet({id}:{id:string}){
 const {c,open,run,busy}=useC()
 const o=c.orders.find(t=>t.id===id)
 if(!o?.slate)return <Modal title="任免单"><Empty>当前分支没有这份任免单。</Empty></Modal>
 const s=o.slate,pending=o.status==='pending',signed=o.status==='passed'
 const org=organizationSheet(s),meeting=s.actions.find(a=>a.kind==='meeting')
 const posts=s.actions.filter(a=>a.kind==='post')
 const approve=()=>run({op:signed?'issue':'decide',order:o.id,pass:true,execute:true},{close:true})
 return <Modal title={org?'组织方案':'任免单'} caption={'第 '+o.turn+' 回合 · '+statusText[o.status]+' · '+s.rows.length+' 项 · '+posts.length+' 项任命'} wide>
  <p>{s.summary}</p>
  <div className="slateGrid">
   {s.rows.map((row,i)=>{
    const nominee=posts.find(t=>t.person.name===row.who&&row.title.endsWith(' · '+t.title))?.person
    return <article key={i}>
     {row.avatar!=null?<Face idx={row.avatar} portrait={row.portrait} size={58}/>:<div className="seal"><Landmark/></div>}
     <div><h3>{row.title}</h3><p>{row.detail}</p>
     {meeting&&row.title==='召集 · '+meeting.title&&<div className="line wrap">{meeting.members.map(key=>{
       const member=posts.find(p=>p.person.id===key)?.person||c.roles.find(a=>a.id===key)
       return member&&<span key={key} title={member.name+' · '+member.title}><Face a={member} size={36}/></span>
     })}</div>}
     {nominee?.voice&&<small>{nominee.name} · {nominee.voice}</small>}</div>
    </article>
   })}
  </div>
  {o.result&&<p>{o.result}</p>}
  <p className="observed">{org?'只在本档办理，不扣游戏金币。'+(meeting?'批准后进入专题会，参会人只会看见公开议题和新会场的发言。不会自动调用模型。':''):'仅调整本档议会职位、汇报关系或委任设置。建设和军团行动另行呈报。'}</p>
  {(pending||signed)&&<div className="line wrap sheetActions">
   {pending&&<><button disabled={!!busy} onClick={()=>run({op:'decide',order:o.id,pass:false},{close:true})}>驳回整单</button>
   <button disabled={!!busy} onClick={()=>open({kind:'return',order:o})}>批示并退回修改</button></>}
   <div className="grow"/><button className="gold" disabled={!!busy||c.depth==='off'||c.turn!==o.turn} onClick={approve}><Check/>{signed?org?'执行方案':'执行任免':'批准整单'}</button>
  </div>}
 </Modal>
}
