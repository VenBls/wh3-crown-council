import {Life} from './legends'
import {commandsForce,rankLine} from '../shared/legends'
import {useRef,useState} from 'react'
import {ArrowUpRight,Dices,Feather,ImagePlus,MessageCircle,PenLine,Plus,RefreshCw,Sparkles,UserRoundPlus,UserRoundMinus,Archive,ScrollText,UsersRound} from 'lucide-react'
import {Modal,Field,Submit,Face,useC,PanelTitle,type Dialog} from './context'
import {portraitCount} from '../shared/local-portraits'
import {localRoster} from '../shared/reserve'
import {realm,portraitPrompt} from '../shared/realms'
import {defaultSeat,duties,scopeName,provinces,activeRole,postNames,mood,type Role,type Office} from '../shared/model'

function Scope({value,onChange}:{value:string,onChange:(s:string)=>void}){
 const {c}=useC()
 const items=['全境','指定编组',...provinces(c).map(x=>'p:'+x),...c.towns.map(t=>'r:'+t.key)]
 return <Field label="管辖地"><select value={value} onChange={e=>onChange(e.target.value)}><option value="">未指定</option>{value&&!items.includes(value)&&<option value={value}>{scopeName(c,value)}</option>}{items.map(s=><option key={s} value={s}>{scopeName(c,s)}</option>)}</select></Field>
}
export function RoleForm({d}:{d:Dialog}){
 const {c,open,run,notify,busy,settings,stop}=useC()
 const copy=d.mode==='copy',tpl=d.mode==='template',general=d.mode==='general'
 const key=copy?'':d.role?.id
 const tied=!!d.role?.legend
 const [v,set]=useState<Role>(d.role?{...d.role,scope:d.role.scope==='待命'?'全境':d.role.scope}:{...defaultSeat(d.mode==='battle'?'battle':'strategy'),id:'',dept:d.office?.id||'',scope:d.office?.scope||'全境',...(general?{title:'外派将军',duty:'将军',job:'统筹受委任军团，报告可核实的敌情，提出行动请求。',avatar:3}:{})})
 const [save,template]=useState(false),[draw,prompt]=useState(false),[idea,describe]=useState(''),[replace,confirm]=useState('')
 // A pending name or IME composition can start before React receives change.
 // Preserve fields focused or edited while the candidate was being generated.
 const protectedFields=useRef(new Set<string>())
 const patch=(p:Partial<Role>)=>{
   for(const field of Object.keys(p))protectedFields.current.add(field)
   set(old=>({...old,...p}))
 }
 const prior=!tpl&&v.dept?c.roles.find(a=>a.id!==key&&a.title===v.title&&a.dept===v.dept&&!a.archived):undefined
 const dep=c.offices.find(a=>a.id===v.dept)
 const avatar=async(f?:File)=>{
  if(!f)return
  try{
   if(f.size>15000000)throw Error()
   const pic=await createImageBitmap(f)
   const canvas=document.createElement('canvas');canvas.width=canvas.height=448
   const n=Math.min(pic.width,pic.height)
   canvas.getContext('2d')!.drawImage(pic,(pic.width-n)/2,(pic.height-n)/2,n,n,0,0,448,448)
   pic.close()
   const blob=await new Promise<Blob>((yes,no)=>canvas.toBlob(b=>b?yes(b):no(),'image/webp',.9))
   const data=await run({op:'avatar'},{url:'/api/avatar',raw:blob})
   if(data?.key)patch({portrait:data.key})
  }catch{notify('请使用 15 MB 以内的有效图片')}
 }
 const generate=async(ai:boolean)=>{
   const protectedNow=protectedFields.current=new Set<string>()
   const res=await run({op:'generate',ai,role:v,idea})
   if(res?.candidate){
     const a=res.candidate
     set(old=>({...old,...Object.fromEntries((['name','title','voice','bio','job','avatar'] as const).filter(k=>(!tied||['voice','bio','job'].includes(k))&&old[k]===v[k]&&!protectedNow.has(k)).map(k=>[k,a[k]]))}))
   }
 }
 return <Modal wide title={(key?'编辑':'创建')+(tpl?'全局模板':'角色卡')} caption={tpl?'全局模板不携带私聊和任职关系。':'人设、汇报对象、部门和任职记录仅限当前档案。'}>
 <form onFocusCapture={e=>{const el=e.target;if(el instanceof HTMLInputElement||el instanceof HTMLTextAreaElement)protectedFields.current.add(el.name)}} onSubmit={e=>{e.preventDefault();run({op:tpl?'template':'role',key,role:v,saveTemplate:save,replace},{close:true})}}>
 <div className="line wrap portraitEdit"><Face a={v} size={82}/><div className="grow">
 <div className="faces">{Array.from({length:portraitCount(realm(c.race).key)},(_,i)=><button className={'bare '+(!v.portrait&&v.avatar===i&&(!tied||v.seal===false||i!==3)?'picked':'')} type="button" aria-label={'头像 '+(i+1)} title={(i<10?realm(c.race).names[i]:localRoster[realm(c.race).key]?.[i-10])||'备用头像'} onClick={()=>patch({avatar:i,portrait:'',...(tied?{seal:false}:{})})} key={i}><Face idx={i} size={36}/></button>)}</div>
 <div className="line wrap"><label className="likeBtn"><ImagePlus/>上传头像<input type="file" hidden accept="image/*" onChange={e=>avatar(e.target.files?.[0])}/></label><button type="button" onClick={()=>prompt(!draw)}><Sparkles/>AI 绘图</button>{tied?<button type="button" onClick={()=>patch({avatar:3,portrait:'',seal:true})}>恢复本名印章</button>:<button type="button" onClick={()=>generate(false)} disabled={!!busy}><Dices/>随机人物</button>}</div></div></div>
 {draw&&<div className="box">{settings.imageHost==='codex'?<small>使用本机 Codex 登录与可用额度，发送人物描述生成头像。不会自动改用付费 API。</small>:<small>将姓名、职位、种族、性格和画面说明发给 {settings.imageHost==='openai'?'OpenAI':settings.baseURL} · {settings.imageModel}。每次单独计费。</small>}
 <details className="portraitPrompt"><summary>查看本族绘图提示词</summary><p>{portraitPrompt(c.race,v)} {idea}</p></details>
 <div className="line wrap"><button type="button" disabled={!!busy} className="gold" onClick={async()=>{const res=await run({op:'illustrate',role:v,idea},{url:'/api/illustrate'});if(res?.key)patch({portrait:res.key})}}>确认生成 1 张</button><button type="button" onClick={()=>open({kind:'model'})}>绘图设置</button></div></div>}
 <div className="line wrap"><input className="grow" aria-label="人物要求" maxLength={500} value={idea} onChange={e=>describe(e.target.value)} placeholder="人物或画面说明，例如一位精明挑剔的港务官"/><button type="button" disabled={!!busy||settings.provider==='offline'} onClick={()=>generate(true)}><Feather/>AI 拟人物</button>{busy&&<button type="button" onClick={stop}>停止</button>}</div>
 {tied&&v.legend?<small className="notice">{v.name} · {rankLine(c,v.legend)}。身份随游戏记录，议会职务可由秘书另行安排。</small>:<><div className="pair"><Field label="姓名"><input name="name" required maxLength={80} value={v.name} onChange={e=>patch({name:e.target.value})}/></Field><Field label="职务"><input name="title" maxLength={80} required value={v.title} onChange={e=>patch({title:e.target.value})}/></Field></div>
 <div className="pair"><Field label="层级"><select disabled={!!key&&!tpl} value={v.kind} onChange={e=>patch({kind:e.target.value as Role['kind'],boss:'',duty:e.target.value==='battle'?'队长':'自定义'})}><option value="strategy">战略政务</option><option value="battle">遭遇战</option></select></Field><Field label="职能"><select value={v.duty} onChange={e=>patch({duty:e.target.value as Role['duty']})}>{duties.map(n=><option key={n}>{n}</option>)}</select></Field></div>
 {!tpl&&<>
 <div className="pair"><Field label="机构"><select value={v.dept} onChange={e=>{const x=c.offices.find(a=>a.id===e.target.value);patch({dept:e.target.value,scope:x?.scope||'全境'})}}><option value="">直属主席</option>{c.offices.map(x=><option value={x.id} key={x.id}>{x.name}</option>)}</select></Field>
 <Field label="直接上级"><select value={v.boss} onChange={e=>patch({boss:e.target.value})}><option value="">{realm(c.race).leader}</option>{c.roles.filter(a=>a.id!==key&&activeRole(c,a)).map(a=><option key={a.id} value={a.id}>{a.name} · {a.title}</option>)}</select></Field></div>
 {dep&&/^[rp]:/.test(dep.scope)?<small>机构辖区 · {scopeName(c,dep.scope)}</small>:<Scope value={v.scope} onChange={s=>patch({scope:s})}/>}</>}</>}
 <Field label="职责与授权边界"><textarea name="job" rows={2} value={v.job} maxLength={1000} onChange={e=>patch({job:e.target.value})}/></Field>
 <Field label="性格、口头禅与立场"><textarea name="voice" rows={2} value={v.voice} maxLength={700} onChange={e=>patch({voice:e.target.value})}/></Field>
 <Field label="人物小传与长期记忆"><textarea name="bio" rows={2} maxLength={800} value={v.bio} onChange={e=>patch({bio:e.target.value})}/></Field>
 {!tpl&&!tied&&<label className="line"><input type="checkbox" checked={save} onChange={e=>template(e.target.checked)}/>同时存为全局模板</label>}
 {tpl&&key&&<button type="button" onClick={()=>run({op:'removeTemplate',key},{close:true})}>移除该模板</button>}
 {prior&&<label className="line warn"><input type="checkbox" checked={replace===prior.id} onChange={e=>confirm(e.target.checked?prior.id:'')}/>确认由此人接任，{prior.name} 转入人才库</label>}
 <Submit disabled={!!prior&&replace!==prior.id}>保存{tpl?'模板':'角色'}</Submit></form></Modal>
}
export function Profile({a}:{a:Role}){
 const {c,dm,run,open}=useC()
 const [retire,set]=useState('')
 const tenures=c.tenures.filter(x=>x.person===a.id).reverse()
 const since=c.rooms.filter(r=>r.members.includes(a.id)&&r.mode!=='private')
 return <Modal title={a.name+' · '+a.title} caption={a.exit||[scopeName(c,a.scope),c.offices.find(x=>x.id===a.dept)?.name].filter(Boolean).join(' · ')}>
 <div className="line"><Face a={a} size={82}/><div><h3>{a.archived?'已离任':a.scope==='待命'?'人才库 · 待命':mood(c,a)}</h3><p>{a.voice}</p></div></div>
 {a.legend&&<Life a={{...a,legend:a.legend}}/>}
 <p>{a.job}</p>{a.bio&&<p>{a.bio}</p>}
 {!a.archived&&<button onClick={()=>open({kind:'organization',role:a})}>查看汇报关系</button>}
 <div className="record">上级<span>{c.roles.find(x=>x.id===a.boss)?.name||realm(c.race).leader}</span></div>
 <div className="record">出席会议<span>{since.length} 次</span></div>
 {tenures.map(t=><div key={t.id} className="record">{c.offices.find(x=>x.id===t.office)?.name} · {t.post}<span>第 {t.from} 回合至 {t.until??'今'} · {t.reason}</span></div>)}
 {!a.archived&&<><div className="line wrap"><button disabled={!!a.legend&&!activeRole(c,a)} className="gold" onClick={()=>dm(a)}><MessageCircle/>私聊</button><button onClick={()=>open({kind:'role',role:a})}><PenLine/>{a.legend?'编辑人设与画像':'编辑或调任'}</button>
 {!a.legend&&<button onClick={()=>set('menu')}><UserRoundMinus/>人事处理</button>}</div>
 {retire&&<div className="box"><p>只改变议会人物的身份。游戏中的领主与英雄不会受到影响，档案均保留。</p>
 <div className="line wrap">{['辞职待命','永久离任','处决'].map(x=><button key={x} disabled={a.scope==='待命'&&x==='辞职待命'} className={retire===x?'chosen':''} onClick={()=>set(x)}>{x}</button>)}</div>
 {retire!=='menu'&&<><p className="warn">{retire==='辞职待命'?'解除职务，可从人才库重新任用。':'永久结束本档人物生涯，无法再调任。'}</p><button className="danger" onClick={()=>run({op:'retire',role:a.id,method:retire},{close:true})}>确认{retire} · {a.name}</button></>}</div>}</>}
 </Modal>
}


export function Appoint({d}:{d:Dialog}){
 const {c,run,open,busy}=useC()
 const office=d.office!
 const [title,set]=useState(d.role?.title||(/^[rp]:/.test(office.scope)?postNames(office.scope,c).find(n=>!c.roles.some(x=>x.dept===office.id&&x.title===n))||'':'')),[person,pick]=useState(''),[who,preview]=useState<Role>()
 const prior=c.roles.find(a=>a.dept===office.id&&a.title===title&&!a.archived)
 const next=person?c.roles.find(a=>a.id===person):who
 const fresh=async()=>{const x=await run({op:'nominate',key:office.id,title});if(x?.candidate){preview(x.candidate);pick('')}}
 const sec=c.roles.find(a=>a.duty==='组织'&&activeRole(c,a))||c.roles.find(a=>a.duty==='秘书'&&activeRole(c,a))
 return <Modal title={office.name+' · 选任'} caption="调任保留个人记忆。前任解除职务，进入人才库。">
 <form onSubmit={e=>{e.preventDefault();if(!next)return;run({op:'role',key:person,role:{...next,dept:office.id,scope:office.scope,title,boss:'',job:prior?.job||office.job,duty:prior?.duty||next.duty},replace:prior?.id},{close:true})}}>
 <Field label="职务"><input required maxLength={80} value={title} onChange={e=>{set(e.target.value);preview(undefined)}}/></Field>
 {prior&&<div className="line"><Face a={prior}/>现任 · {prior.name}</div>}
 <Field label="从人才库或在任人员中选任"><select value={person} onChange={e=>pick(e.target.value)}><option value="">新提名</option>{c.roles.filter(a=>!a.archived&&a.kind==='strategy'&&a.id!==prior?.id).map(a=><option value={a.id} key={a.id}>{a.name} · {a.title} · {scopeName(c,a.scope)}</option>)}</select></Field>
 <div className="line wrap"><button disabled={!!busy||!title} type="button" onClick={fresh}><Dices/>随机提名</button><button type="button" onClick={()=>open({kind:'role',office})}>自定义人选</button></div>
 {next&&<div className="box"><div className="line"><Face a={next}/><h3>{next.name}</h3><small>{next.dept&&person?'原任 '+next.title:'新提名'}</small></div><p>{next.voice}</p></div>}
 {sec&&<button type="button" disabled={!title} onClick={()=>open({kind:'draft',room:c.rooms.find(x=>x.mode==='council'),draft:{type:'staff',title,owner:sec.id,target:office.id,amount:0,units:[],detail:next?.name||'',enable:true}})}>交组织部走审批</button>}
 <Submit disabled={!next||!title||next.id===prior?.id}>直接任命</Submit></form></Modal>
}
export function OfficeForm({d}:{d:Dialog}){
 const {c,run}=useC()
 const [v,set]=useState<Office>(d.office||{id:'',name:'',scope:d.key||'全境',parent:'',job:'',notes:'',budget:0})
 return <Modal title={v.id?'编辑机构':'设立机构'}>
 <form onSubmit={e=>{e.preventDefault();run({op:'office',office:v,key:v.id},{close:true})}}>
 <Field label="机构名称"><input maxLength={80} value={v.name} required onChange={e=>set({...v,name:e.target.value})}/></Field>
 <Scope value={v.scope} onChange={scope=>set({...v,scope})}/>
 <Field label="上级机构"><select value={v.parent} onChange={e=>set({...v,parent:e.target.value})}><option value="">{realm(c.race).assembly}</option>{c.offices.filter(x=>x.id!==v.id).map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
 <Field label="部门每回合预算" tip="0 表示不设上限。限制本部门通过议会提交的本回合建设开支，无单独拨款。"><input type="number" min="0" max={999999999} value={v.budget} onChange={e=>set({...v,budget:+e.target.value})}/></Field>
 <Field label="职责"><textarea rows={3} maxLength={500} value={v.job} onChange={e=>set({...v,job:e.target.value})}/></Field>
 <Field label="部门备忘"><textarea rows={3} maxLength={800} value={v.notes} onChange={e=>set({...v,notes:e.target.value})}/></Field>
 <Submit>保存机构</Submit></form></Modal>
}
export function Commission({d}:{d:Dialog}){
 const {c,run}=useC()
 const x=c.commissions.find(q=>q.key===d.key&&q.until==null)
 return <Modal title="委任军团负责人" caption={c.armies.find(a=>a.key===d.key)?.name}>
 <form onSubmit={e=>{e.preventDefault();run({op:'commission',key:d.key,...Object.fromEntries(new FormData(e.currentTarget))},{close:true})}}>
 <Field label="负责人"><select name="who" required defaultValue={x?.who||''}><option value="">选择将军或其他政务官</option>{c.roles.filter(a=>activeRole(c,a)&&a.kind==='strategy'&&(!a.legend||c.armies.some(f=>f.key===d.key&&commandsForce(a,f)))).map(a=><option key={a.id} value={a.id}>{a.name} · {a.title}</option>)}</select></Field>
 <Field label="权限" tip="只有可靠的邻近敌军数据才触发通报或请示。不会自动行军、开战。"><select name="policy" defaultValue={x?.policy||'manual'}><option value="manual">手动指挥</option><option value="watch">敌情预警</option><option value="request">遇敌请示</option></select></Field>
 <Field label="常驻任务"><textarea name="job" maxLength={500} rows={3} required defaultValue={x?.job||'驻守本地，发现敌情立即报告。'}/></Field>
 <Submit>确认委任</Submit></form></Modal>
}
