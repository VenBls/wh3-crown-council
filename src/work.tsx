import {projectUnits,quoteText} from '../shared/construction.ts'
import {useState,Suspense,lazy,type ReactNode} from 'react'
import {realm,regime,regimeHint,roomName} from '../shared/realms'
import {Commander,Gallery} from './legends'
import {ArmyDispatch} from './theatre'
const ArmyBook=lazy(()=>import('./forces'))
import {Chronicle} from './chronicle'
import {Landmark,UsersRound,ScrollText,UserRoundPlus,MapPin,BookOpen,Plus,MessagesSquare,Castle,Feather,Check,ChevronDown,ChevronRight,Coins,MessageCircle,Shield,Flag,Layers,PenLine,UserRoundCog,Settings2,Search,Archive as Box,Map,ArrowRight,Swords,FolderOpen,NotebookPen,FilePenLine,FileText,History,ArrowUpRight,RotateCcw} from 'lucide-react'
import {activeRole,comma,depths,scopeName,provinces,covers,statusText,postNames,mood,type Town,type Office,type Role,type Room} from '../shared/model'
import {useC,Empty,Face,PanelTitle} from './context'
import {SightView} from './sight'
import {BattleReport} from './journal'
import {Card,Conversation,Ledger,Roster} from './hall'
export function WorkTitle({title,sub,children}:{title:string,sub:string,children?:ReactNode}){
 return <div className="worktitle"><div><h2>{title}</h2><small>{sub}</small></div><div className="grow"/>{children}</div>
}
import {provinceBrief,controlText} from '../shared/brief'
function TownInfo({t}:{t:Town}){
 const {c,open}=useC()
 const officer=c.roles.find(x=>activeRole(c,x)&&x.scope==='r:'+t.key&&x.title==='营造官')||c.roles.find(x=>activeRole(c,x)&&x.duty==='内政')
 return <article className="district">
 <div className="line"><Castle/><h3>{t.name}</h3>{t.capital&&<span className="rank">首都</span>}{t.major!==undefined&&<span className="rank">{t.major?'省会':'次级城镇'}</span>}<div className="grow"/>{t.level?'城镇 '+t.level+' 级':'等级未核实'}</div>
 <div className="metrics">{[['所在行省',t.province],['征税',t.exempt==null?null:t.exempt?'免税':'征税中'],['行省控制力',t.order],['驻军',t.garrison==null?null:t.garrison+' 队'],['城镇收入',t.wealth==null?null:comma(t.wealth)],['建筑槽',t.buildings?t.buildings.length+(t.capacity?'/'+t.capacity:''):null],['腐蚀',t.corruption],['瘟疫',t.plague==null?null:t.plague?'有':'无']].map(([label,value])=><div key={label}><small>{label}</small><strong>{value??'—'}</strong></div>)}</div>
 {t.snapshot&&<small className="over">{c.source==='save'?'保存时点的议会与游戏快照 · '+c.file:'缺失指标由同场快照补充 · '+c.supplement?.file}</small>}
 {t.buildings&&<div className="tagline">{t.buildings.map((s,i)=><span key={i}>{s}</span>)}</div>}
 {t.works?.map(w=><div className="constructionRow" key={w.slot}>
 <span>{w.paused?'暂停':'在建'}</span><strong>{w.name}</strong>
 <small>第 {w.slot+1} 格　{w.turns==null?'工期待核':w.turns===0?'等待结算':'剩余 '+w.turns+' 回合'}</small></div>)}
 {officer&&t.projects?.length?<details><summary>可申请建设 · {t.projects.length} 项</summary>
 {t.projects.map(p=><div className="record" key={p.key+p.slot}><strong>{p.name}</strong><span>槽 {p.slot+1} · {quoteText(p)}</span><button onClick={()=>open({kind:'draft',draft:{type:'build',owner:officer.id,title:t.name+' · '+p.name,amount:p.cost,units:projectUnits(p),target:t.key,enable:true,detail:'按游戏正常价格和工期排入建设队列。'},room:c.rooms.find(x=>x.mode==='council')})}>拟建设申请</button></div>)}</details>:<small>未取得具备资格和报价的建设选项。</small>}
 </article>
}
function Posts({d}:{d:Office}){
 const {c,open,dm,run}=useC()
 const roles=c.roles.filter(x=>x.dept===d.id&&!x.archived)
 const tenures=c.tenures.filter(x=>x.office===d.id)
 const lost=/^[rp]:/.test(d.scope)&&!covers(c,d.scope).length
 return <article className="department">
 <PanelTitle title={d.name} icon={<Landmark/>} actions={<>{!lost&&<button className="icon" aria-label="编辑机构" title="编辑机构" onClick={()=>open({kind:'office',office:d})}><PenLine/></button>}</>}/>
 <div className="deptInfo">
 <p>{d.job}</p>
 <small>管辖 · {scopeName(c,d.scope)}　上级 · {c.offices.find(x=>x.id===d.parent)?.name||realm(c.race).assembly}　议会预算 · {d.budget?comma(d.budget):'未设上限'}</small>
 {d.notes&&<details><summary>机构备忘</summary><p>{d.notes}</p></details>}
 {!roles.length&&<div className="note">暂未任命人员</div>}
 {roles.map(a=><div className="postRow" key={a.id}>
 <button className="bare" onClick={()=>open({kind:'profile',role:a})}><Face a={a}/><div className="textL"><strong>{a.name}</strong><small>{a.title}</small></div></button>
 <small>第 {tenures.filter(x=>x.person===a.id).at(-1)?.from??'—'} 回合起</small>
 <div className="grow"/><button title="私聊" aria-label={'私聊'+a.name} className="icon" onClick={()=>dm(a)}><MessageCircle/></button>
 {!lost&&a.kind==='strategy'&&<button onClick={()=>open({kind:'appoint',office:d,role:a})}>换任</button>}
 </div>)}
 {!lost&&<div className="line wrap"><button onClick={()=>open({kind:'appoint',office:d})}><UserRoundPlus/>新增职位</button><button onClick={()=>open({kind:'role',office:d})}>自定义角色</button></div>}
 <details><summary><History/>任免履历 · {tenures.length}</summary>
 {tenures.length?tenures.slice().reverse().map(x=><div key={x.id} className="record"><b>{c.roles.find(a=>a.id===x.person)?.name} · {x.post}</b><span>第 {x.from} 回合 — {x.until==null?'在任':'第 '+x.until+' 回合'}　{ x.reason }</span></div>):<small>暂无任职记录</small>}</details>
 </div></article>
}
function Military(){
 const {c,open,run,dm}=useC()
 return <>
 <WorkTitle title="外派军团" sub="将军负责报告与请示。原生领主和部队控制权仍归玩家。"><button onClick={()=>open({kind:'role',mode:'general'})}><Plus/>新建将军</button></WorkTitle>
 {!c.armies.length&&<Empty><Flag/><h3>暂无军团明细</h3><p>{c.armyCount==null?'当前数据源未报告军团名册。':'存档统计为 '+c.armyCount+' 支军队，尚无可核对的军团编号。'}</p></Empty>}
 {c.armies.map(a=>{
 const x=c.commissions.find(q=>q.key===a.key&&q.until==null)
 const who=c.roles.find(p=>p.id===x?.who)
 return <div className="department" key={a.key}><PanelTitle title={a.name} icon={<Flag/>} actions={<button onClick={()=>open({kind:'commission',key:a.key})}>{x?'调整委任':'委任将军'}</button>}/>
 <div className="deptInfo">
 <div className="line wrap">{a.snapshot&&<small>同场快照</small>}{a.count} 支部队 <span className="rank">{a.region||'位置未核实'}</span>{a.general&&<span>游戏领主 · {a.general}</span>}</div>
 <Commander army={a}/>
 {x&&who?<><div className="postRow"><Face a={who}/><strong>{who.name} · {who.title}</strong><span className="rank">{({manual:'手动指挥',watch:'敌情预警',request:'遇敌请示'})[x.policy]}</span><div className="grow"/><button onClick={()=>dm(who)}>私聊</button><button onClick={()=>run({op:'revoke',key:a.key})}>收回</button></div><p>{x.job}</p></>:<p>由你亲自统领</p>}
 <small>{a.threats==null?'本次未取得可靠的邻近敌情。':'报告范围内可见敌军 '+a.threats+' 支。'}</small>
 {a.staff&&<Suspense fallback={<small>正在展开军团名册…</small>}><ArmyBook a={a}/></Suspense>}
 <ArmyDispatch army={a}/>
 </div></div>
 })}
 <details><summary>委任记录</summary>{c.commissions.slice().reverse().map((x,i)=><div key={i} className="record">{x.forceName} · {c.roles.find(p=>p.id===x.who)?.name}<small>{x.from} 回合至 {x.until??'现在'} · {x.job}</small></div>)}</details>
 </>
}
function Academy(){
 const {c,open,bridge}=useC(),sci=c.research
 const adviser=c.roles.find(x=>x.duty==='科技'&&activeRole(c,x)&&x.kind==='strategy')
 const meeting=c.rooms.find(x=>x.turn===c.turn&&x.mode==='council'&&x.stage!=='休会')
 const busy=sci?.busy
 return <>
 <WorkTitle title="科技研究" sub={busy?'研究进行中 · 已有队列不会被替换':sci?'研究队列空闲 · 仅列当前可选的无额外消耗项目':'尚无可核对的研究队列'}/>
 {sci?.current&&<div className="record"><BookOpen/><strong>{sci.current.name}</strong><span>预计还需 {sci.current.turns} 回合</span></div>}
 {!busy&&(!adviser||!meeting)&&<p className="warn">需要一位在职科技官和本回合议事会。</p>}
 {sci?.available.map(t=><div className="record" key={t.key}><strong>{t.name}</strong><span>预计 {t.turns} 回合</span>
 <button disabled={!adviser||!meeting||!bridge.match||!bridge.live?.active} onClick={()=>open({kind:'draft',room:meeting,draft:{type:'research',title:t.name,owner:adviser!.id,units:[String(t.turns)],target:t.key,amount:0,enable:true,detail:'使用当前空闲的研究队列，按游戏原定工期研究。'}})}>呈报研究</button></div>)}
 {!busy&&!sci?.available.length&&<Empty>没有可直接呈报的科技项目。</Empty>}
 </>
}
import {personnelSecretary} from '../shared/hierarchy'
export function Administration(){
 const {c,open,run,dm}=useC()
 const ps=provinces(c)
 const [key,pick]=useState('central')
 const [q,filter]=useState('')
 const current=c.offices.find(x=>x.id===key)
 const local=/^[rp]:/.test(key)
 const lost=local&&!covers(c,key).length
 const districts=local?(lost?c.lost.filter(t=>'r:'+t.key===key):covers(c,key)):[]
 const offices=local?c.offices.filter(x=>x.scope===key):current?[current]:c.offices.filter(d=>!d.parent&&!/^[rp]:/.test(d.scope))
 const sec=personnelSecretary(c)
 const mobile=regime(c)==='mobile'
 const kit=realm(c.race)
 const t=districts.find(a=>a.major)||districts[0]
 const officeList=(scope:string)=>c.roles.filter(x=>!x.archived&&c.offices.some(d=>d.scope===scope&&d.id===x.dept))
 const item=(k:string,label:string,icon:ReactNode,indent=0)=>{
   const lead=officeList(k).find(a=>a.title===postNames(k,c)[0])
   return <button className={'treeItem '+(key===k?'chosen':'')} key={k} style={{paddingLeft:12+indent*18}} onClick={()=>pick(k)}>{icon}<span>{label}</span><div className="grow"/>{lead?<small>{lead.name}</small>:<ChevronRight/>}</button>
 }
 function department(x:Office,i=0):ReactNode{
   return <div key={x.id}>{item(x.id,x.name,<Landmark/>,Math.min(i,3))}{c.offices.filter(a=>a.parent===x.id&&!/^[rp]:/.test(a.scope)).map(a=>department(a,i+1))}</div>
 }
 const gov=c.roles.find(x=>activeRole(c,x)&&x.duty==='内政')
 return <section className="work">
 <WorkTitle title={kit.offices[6]+' · 行政院'} sub={mobile?'随军制 · '+c.armies.length+' 支军团，'+c.towns.length+' 处已知据点':'建模范围 · '+depths[c.depth]+'　全境 '+ps.length+' 行省，'+c.towns.length+' 座城镇'}>
 <button onClick={()=>open({kind:'organization',key:current?.id||(local?key:undefined)})}><Layers/>组织架构</button>
 {sec&&c.depth!=='off'&&<button className="gold" onClick={()=>dm(sec)}><MessageCircle/>找秘书组阁</button>}
 <button onClick={()=>open({kind:'policy'})}><Settings2/>建模范围</button><button onClick={()=>open({kind:'finance'})}><Coins/>财政报表</button>
 <button onClick={()=>open({kind:'office',key:local?key:''})}><Plus/>设立机构</button></WorkTitle>
 <div className="adminGrid"><aside className="panel tree">
 <label className="search"><Search/><input placeholder="搜索辖区或负责人" value={q} onChange={e=>filter(e.target.value)}/></label>
 {item('central','中央各部',<Landmark/>)}
 {item('army','外派军团',<Flag/>)}
 {c.source==='live'&&item('academy','科技研究',<BookOpen/>)}
 <div className="sepLabel">本方辖区</div>
 {ps.map(p=>{
   const here=covers(c,'p:'+p)
   if(q&&![p,...here.flatMap(t=>[t.name,...officeList('r:'+t.key).map(x=>x.name)]),...officeList('p:'+p).map(x=>x.name)].join(' ').includes(q))return null
   return <div key={p}>{item('p:'+p,p+'行省',<Map/>)}{here.map(t=>item('r:'+t.key,t.name,<Castle/>,1))}</div>
 })}
 {c.towns.filter(t=>!t.province).map(t=>item('r:'+t.key,t.name,<Castle/>))}
 {!c.towns.length&&<p className="note">尚无本方城镇明细</p>}
 {c.lost.length>0&&<><div className="sepLabel">失去的辖区</div>{c.lost.map(t=>item('r:'+t.key,t.name,<Castle/>))}</>}
 <div className="sepLabel">中央机构</div>
 {c.offices.filter(d=>!d.parent&&!/^[rp]:/.test(d.scope)&&(!q||d.name.includes(q)||c.roles.some(a=>a.dept===d.id&&a.name.includes(q)))).map(d=>department(d))}
 </aside>
 <section className="panel interior" key={key}>
 {key==='army'?<Military/>:key==='academy'?<Academy/>:<>
 <WorkTitle title={local?scopeName(c,key):current?.name||'中央各部'} sub={lost?'已失守 · 属地职权冻结':local?'本方辖区 · 未核实的指标显示为 —':kit.assembly+'统筹 · 官员与部门仅在本档案任职'}>
 {sec&&local&&<button onClick={()=>dm(sec)}><MessageCircle/>找秘书</button>}
 {local&&!lost&&(!mobile||key.startsWith('r:'))&&<button className="gold" onClick={()=>run({op:'establish',scope:key})}><UsersRound/>{offices.length?'补齐班子':'组建班子'}</button>}
 </WorkTitle>
 {local&&t&&!lost&&<>
 {key.startsWith('p:')&&<div className="box"><div className="line wrap"><Map/><h3>行省事务</h3><div className="grow"/>
 {gov&&t.exempt!=null&&<button onClick={()=>open({kind:'draft',draft:{type:'tax',owner:gov.id,target:t.key,amount:0,enable:!t.exempt,title:t.province+(t.exempt?'行省恢复征税':'行省免税'),units:[],detail:'行省税制调整，须由主席批准。'},room:c.rooms.find(x=>x.mode==='council')})}><FilePenLine/>拟税令</button>}
 </div><div className="metrics">{[['本方城镇',districts.length+' / '+(t.provinceSize??'?')],['发展',t.growth],['人口盈余',t.surplus],['生效中戒律',t.edict]].map(([k,v])=><div key={k}><small>{k}</small><strong>{v??'—'}</strong></div>)}</div>
 {provinceBrief(c).filter(p=>p.name===t.province).map(p=><p key={p.name}>{controlText(p)}{p.change==null?'':'（按两次实际读数比较）'}</p>)}
 {t.provinceMembers&&<p>省内地理名称 · {t.provinceMembers.join('、')}</p>}
 <small>我方省级总收入 {comma(t.provinceIncome??null)}　{t.full===true?'完整控制':t.full===false?'部分控制':'戒律需核实行省控制情况与种族条件'}。{t.selectedEdict&&t.selectedEdict!==t.edict?'已选待生效 · '+t.selectedEdict:''}</small>
 <div className="line wrap">
 {gov&&t.managed!=null&&<button onClick={()=>open({kind:'draft',room:c.rooms.find(x=>x.mode==='council'),draft:{type:'manage',owner:gov.id,title:t.province+'自动建设',enable:!t.managed,detail:t.managed?'关闭本省的游戏自动建设，后续工程由玩家或议会另行安排。':'启用本省的游戏自动建设，游戏会自行支配建设费用，不受秘书审批限额约束。',amount:0,units:[],target:t.key}})}>{t.managed?'停用':'启用'}游戏自动建设</button>}
 </div>
 {!!t.edicts?.length&&<div className="provEdicts">
 {t.edicts.map(e=><div key={e.key} className={t.selectedEdictKey===e.key||t.edictKey===e.key?'currentPolicy':''}>
  <section className="grow"><strong>{e.name}</strong>
  {e.effects?.map((line,i)=><small key={i}>{line}</small>)}
  {!e.effects?.length&&<small>效果请在游戏里核对</small>}</section>
  {e.key===t.edictKey?<span className="rank">生效中</span>:e.key===t.selectedEdictKey?<span className="rank">已选</span>:gov&&<button aria-label={'拟戒律 · '+e.name} onClick={()=>open({kind:'draft',room:c.rooms.find(x=>x.mode==='council'),draft:{type:'edict',owner:gov.id,title:e.name,enable:true,detail:'',amount:0,units:[e.key],target:t.key}})}>拟戒律</button>}
 </div>)}
 <small>列出游戏提供的基础效果。实际数值可能受本行省状态影响。</small>
 </div>}
 </div>}
 {districts.map(x=><TownInfo t={x} key={x.key}/>)}
 {!offices.length&&(!mobile||key.startsWith('r:'))&&<div className="box"><h3>由上级代管</h3><p>按需单独设立{postNames(key,c).join('、')}。生成名册无需模型，未邀请的人员不会消耗发言额度。</p><button onClick={()=>run({op:'local',scope:key})}>只建机构</button></div>}</>}
 {key==='central'?<><div className="cabinetGrid">{offices.map(d=>{
   const heads=c.roles.filter(x=>x.dept===d.id&&!x.archived)
   const head=heads[0]
   return <button key={d.id} className="officeTile" onClick={()=>pick(d.id)}>
   {head?<Face a={head} size={52}/>:<Landmark/>}
   <div><h3>{d.name}</h3><small>{head?head.name+' · '+head.title:'职位空缺'}</small></div>
   <div className="grow"/><ChevronRight/>
   </button>
 })}</div>
 <div className="subheader"><Map/><h3>{mobile?'驻地与军团':'地方主官'}</h3></div>
 {!ps.length&&<p>{mobile?'可直接按军团配置人手，无需先占领城镇。':'尚未取得本方行省信息。'}</p>}
 {ps.map(p=>{
  const assigned=officeList('p:'+p),mayor=assigned.find(a=>a.title===postNames('p:',c)[0])
  const towns=covers(c,'p:'+p)
  return <div key={p} className="department">
   <button className="areaHeading" onClick={()=>pick('p:'+p)}><Landmark/>{p}行省 <span className="rank">{towns.length} / {towns[0]?.provinceSize??'—'} 城镇</span><div className="grow"/>{mayor?mayor.title+' · '+mayor.name:mobile?'地理分区':'中央代管'}<ChevronRight/></button>
   {towns.map(t=>{
     const lead=officeList('r:'+t.key).find(x=>[postNames('r:',c)[0],'市长','镇长'].includes(x.title))
     return <button key={t.key} className="areaHeading child" onClick={()=>pick('r:'+t.key)}><Castle/>{t.name} <small>{t.major?'省会':''} {t.capital?'首都':''}</small><div className="grow"/>{lead?lead.title+' · '+lead.name:'上级代管'}<ChevronRight/></button>
   })}
  </div>
 })}</>:offices.map(d=><Posts d={d} key={d.id}/>)} 
 {key==='central'&&<p className="note">{regimeHint(c)} 可直接告诉秘书怎么分工，核对一份任免单即可。</p>}
 </>}
 </section></div></section>
}


export function People(){
 const {c,templates,open,dm,run}=useC()
 const [page,pick]=useState('政务官'),[q,search]=useState('')
 const temp=page==='全局模板'
 const clerk=c.roles.find(a=>activeRole(c,a)&&a.duty==='秘书')||c.roles.find(a=>activeRole(c,a)&&a.duty==='组织')
 const list=(temp?templates:c.roles.filter(a=>page==='人才库'?a.scope==='待命'&&!a.archived:page==='已离任'?a.archived:!a.archived&&(!a.legend||q.trim()!=='')&&a.scope!=='待命'&&a.kind===(page==='战术官'?'battle':'strategy'))).filter(x=>[x.name,x.title,x.duty,scopeName(c,x.scope),c.offices.find(d=>d.id===x.dept)?.name].join(' ').includes(q))
 return <section className="work">
 <WorkTitle title="角色库" sub="每张卡独立保留说话习惯和履历。全局模板可以复制到其他战役。">
 {clerk&&c.depth!=='off'&&!temp&&c.source!=='encounter'&&<button onClick={()=>dm(clerk)}><MessageCircle/>委托秘书</button>}
 <button className="gold" onClick={()=>open({kind:'role',mode:temp?'template':page==='战术官'?'battle':'strategy'})}><Plus/>{temp?'新建模板':'新建角色'}</button></WorkTitle>
 <div className="tabs line wrap">{['政务官',...(c.source==='encounter'?[]:['传奇领主']),'战术官','人才库','已离任','全局模板'].map(x=><button key={x} onClick={()=>pick(x)} className={x===page?'chosen':''}>{x}</button>)}<div className="grow"/><label className="search"><Search/><input placeholder="姓名、职位、辖区" value={q} onChange={e=>search(e.target.value)}/></label></div>
 {page==='传奇领主'?<Gallery query={q}/>:<><div className="peopleGrid">
 {list.map(a=>{
 const d=c.offices.find(x=>x.id===a.dept)
 return <article className="panel personCard" key={a.id}>
 <div className="line"><Face a={a} size={74}/><div className="des"><h3>{a.name}</h3><small>{a.title}</small><span className={'rank tone'+a.avatar}>{a.exit||a.duty}</span></div><div className="grow"/>{!temp&&!a.archived&&<small className="feeling">{mood(c,a)}</small>}</div>
 <p>{a.voice||a.job||'尚未设定性格'}</p>
 <div className="line where"><MapPin/>{temp?'全局 · 可跨战役复用':(d?.name||scopeName(c,a.scope))+(d?.scope&&d.scope!=='全境'?' · '+scopeName(c,d.scope):'')}</div>
 <div className="grow"/>
 <div className="line">
 {temp?<><button onClick={()=>open({kind:'role',role:a,mode:'template'})}>编辑模板</button><button className="gold" onClick={()=>open({kind:'role',role:a,mode:'copy'})}>加入本档</button></>:<>
 <button onClick={()=>open({kind:'profile',role:a})}><BookOpen/>履历</button>
 {!a.archived&&<><button onClick={()=>open({kind:'role',role:a})}>{page==='人才库'?'任用':'编辑'}</button><div className="grow"/><button className="gold" onClick={()=>dm(a)}><MessageCircle/>私聊</button></>}
 </>}
 </div>
 </article>})}</div>
 {!list.length&&<Empty>{page==='人才库'?'离职待命的人会保留记忆，随时可以重新任用。':'此处暂无符合条件的角色'}</Empty>}</>}
 </section>
}
export function Archive(){
 const {c,open,run,choose,reportParent}=useC()
 const [page,pick]=useState(c.source==='encounter'?'战报':'政务卡'),[q,search]=useState(''),[filter,set]=useState('')
 const [sel,select]=useState('')
 const rooms=c.rooms.filter(r=>(page==='私聊记录'?r.mode==='private':r.mode!=='private')&&(r.title+r.topic+r.messages.map(m=>m.name+m.body).join('')).includes(q))
 const current=rooms.find(x=>x.id===sel)||rooms[0]
 const orders=c.orders.filter(o=>(!filter||filter===o.status)&&(o.title+o.detail+o.result+o.comment).includes(q))
 return <section className="work">
 <WorkTitle title="议事录" sub={c.source==='encounter'?'本场兵力、发令记录和实机回执':'当前战役的原始记录、批示与执行结果'}>{c.source==='encounter'?<button onClick={()=>open({kind:'saves'})}><FolderOpen/>查看其他场次</button>:<button onClick={()=>open({kind:'brief'})}><ScrollText/>回合简报</button>}{c.source==='encounter'&&(reportParent||c.parent)&&<button onClick={()=>run({op:'choose',id:reportParent||c.parent})}>返回原战役</button>}{['manual','demo'].includes(c.source)&&<button className="gold" onClick={()=>open({kind:'advance'})}>推进本地回合<ChevronRight/></button>}</WorkTitle>
 <div className="tabs line wrap">{(c.source==='encounter'?['战报','政务卡','会议记录','私聊记录']:['政务卡','编年史','会议记录','私聊记录','任免记录','战报']).map(x=><button key={x} onClick={()=>{pick(x);select('')}} className={x===page?'chosen':''}>{c.source==='encounter'&&x==='政务卡'?'指令回执':x}</button>)}
 <div className="grow"/>{page==='政务卡'&&<select aria-label="按状态" value={filter} onChange={e=>set(e.target.value)}><option value="">全部状态</option>{Object.entries(statusText).map(([k,n])=><option key={k} value={k}>{n}</option>)}</select>}
 <label className="search"><Search/><input value={q} onChange={e=>search(e.target.value)} placeholder="查找记录"/></label></div>
 {page==='编年史'?<Chronicle q={q}/>:page==='政务卡'?<div className="cardGrid">{orders.map(o=><Card key={o.id} o={o} full/>)}{!orders.length&&<Empty>未找到相关提案</Empty>}</div>:page==='战报'&&c.source==='encounter'?<BattleReport q={q}/>:page==='战报'?<div className="panel interior">
 <WorkTitle title="战局通报" sub="主席补录胜负将改变官员的近期心态，与游戏数据分开标注。"><button onClick={()=>open({kind:'outcome'})}><Plus/>记一场胜负</button></WorkTitle>
 <Chronicle q={q} battles/><h3>各部通报</h3>
 {c.news.slice().reverse().filter(x=>x.includes(q)).map((x,i)=><p className="record" key={i}>{x}</p>)}{!c.news.length&&<Empty>暂无通报</Empty>}</div>:page==='任免记录'?<div className="panel interior">
 {c.tenures.slice().reverse().map(x=>{
  const a=c.roles.find(a=>a.id===x.person),dep=c.offices.find(d=>d.id===x.office)
  return (a?.name+x.post+dep?.name).includes(q)&&<div className="postRow" key={x.id}><Face a={a} size={36}/><strong>{a?.name}</strong><span>{dep?.name} · {x.post}</span><div className="grow"/><small>第 {x.from} 回合 — {x.until!=null?'第 '+x.until+' 回合':'在任'}</small><span className="rank">{x.reason}</span></div>
 })}</div>:<div className="adminGrid">
 <aside className="panel tree">{rooms.map(r=><button key={r.id} className={'treeItem '+(r.id===current?.id?'chosen':'')} onClick={()=>select(r.id)}>{r.turn?'第 '+r.turn+' 回合':'本场'} · {roomName(c.race,r)}</button>)}{!rooms.length&&<Empty>暂无记录</Empty>}</aside>
 <section className="panel interior">
 {current&&<><WorkTitle title={current.topic} sub={current.title+' · '+current.messages.length+' 条记录'}><button onClick={()=>choose(current)}>进入会场<ArrowUpRight/></button></WorkTitle>
 {current.memory&&<details><summary>压缩记忆</summary><p>{current.memory}</p></details>}
 {current.messages.map(m=><div key={m.id} className="archiveMessage"><div className="line">{m.role!=='chair'&&<Face a={m} size={30}/>}<strong>{m.name||'我'} {m.title}</strong><small>{m.turn?'第 '+m.turn+' 回合':'本场'} · {m.source}</small></div><p>{m.body}</p></div>)}</>}
 </section></div>}
 </section>
}
export function Tactics(){
 const {c,active:r,run,open,choose,bridge}=useC()
 const [p,sel]=useState((c.battle?.version||0)>=4?'态势':'编组')
 const info=bridge.match&&c.source==='encounter'?bridge.live?.battle:c.battle
 const units=c.source==='encounter'&&bridge.match?bridge.live?.units||c.units:c.units
 if(!r||r.mode!=='battle')return <div className="panel welcome"><Swords/><h2>单机遭遇战</h2><p>进入单机自定义战斗后连接本场。战役与遭遇战的名单、授权和回执分开保存。</p><div className="line wrap"><button className="gold" onClick={()=>open({kind:'saves'})}><FolderOpen/>连接或切换档案</button><button onClick={()=>open({kind:'room',mode:'battle'})}>先开战术会议</button></div></div>
 const draft=(type:'group'|'guard'|'delegate',ids:string[]=[],owner?:string)=>open({kind:'draft',room:r,draft:{type,title:type==='group'?'临时编组':type==='delegate'?'临时委任游戏 AI 守点':'调整守卫模式',units:ids,owner:owner||r.members.find(x=>c.roles.find(a=>a.id===x)?.duty==='队长')||r.members[0],target:'',detail:'',amount:0,enable:true}})
 return <div className="columns hall">
 <div className="stack rosterShell"><div className="tabs line">{((info?.version||0)>=4?['态势','编组','会议']:['编组','会议']).map(n=><button key={n} className={n===p?'chosen':''} onClick={()=>sel(n)}>{n}</button>)}</div>
 {p==='态势'?<SightView/>:p==='会议'?<Roster battle/>:<aside className="panel stack">
 <PanelTitle title="本方部队" count={units.length} actions={<button aria-label="新编组" title="新编组" className="icon" onClick={()=>draft('group')}><Plus/></button>}/>
 <div className="scroll units">
 {info&&<div className="note battleInfo">{info.title||'本场'} · {({deployment:'部署',conflict:'交战',intro:'开场',done:'已结束'} as Record<string,string>)[info.phase]||info.phase} {info.speed===0?'· 已暂停':info.speed?'· '+Number(info.speed.toFixed(2))+' 倍速':''}</div>}
 {units.some(u=>u.leased)&&<button className="gold" onClick={()=>run({op:'recall',session:bridge.live?.session,room:r.id})}>立即收回指挥权</button>}
 {c.groups.map(g=><article key={g.id} className="box"><h3>{g.name}</h3><p>{c.roles.find(a=>a.id===g.owner)?.name} · {g.job}</p><small>#{g.units.join('、#')}</small><div className="line wrap"><button onClick={()=>draft('guard',g.units,g.owner)}>守卫模式</button>{units.some(u=>u.leased!==undefined)&&<button onClick={()=>draft('delegate',g.units,g.owner)}>委任守点</button>}<button onClick={()=>run({op:'release',group:g.id})}>收回</button></div></article>)}
 {units.map(u=><div className="line unit" key={u.key}><b>#{u.key}</b><div>{u.name}<small>{c.groups.find(g=>g.units.includes(u.key))?.name||'玩家直辖'} {u.guard?' · 守卫':''}{u.leased?' · AI 接管 '+(u.leaseSeconds??'')+' 秒':''}{u.routing?' · 溃逃':u.melee?' · 交战':u.moving?' · 移动':''}{u.active===false?' · 不可用':''}</small></div></div>)}
 {!units.length&&<Empty>尚未接入本场部队。可以先讨论战术。</Empty>}
 </div>
 <button className="footLink" disabled={!units.length} onClick={()=>draft('guard')}><Shield/>调整守卫模式</button>
 </aside>}</div><Conversation key={r.id}/><Ledger battle/>
 </div>
}
