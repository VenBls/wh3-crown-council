import {BookOpen,Feather,Crown,MessagesSquare,MessageCircle,ShieldCheck,Users} from 'lucide-react'
import {lordOf,lords,whereabouts,notable,rankLine,personalEvents,lordTraining,studied,type LordEntry} from '../shared/legends'
import {type Role,type Force,activeRole} from '../shared/model'
import {readiness} from '../shared/forces'
import {realm,artwork} from '../shared/realms'
import {useC,Face,Empty} from './context'

type Person=Role&{legend:LordEntry}
function Counsel({a}:{a:Person}){
 const {c,open,dm}=useC()
 const clerk=c.roles.find(p=>activeRole(c,p)&&p.duty==='秘书')
 const enabled=activeRole(c,a)
 return <div className="line wrap lordTools">
   <button className="gold" disabled={!enabled} onClick={()=>dm(a)}><MessageCircle/>私聊</button>
   <button onClick={()=>open({kind:'profile',role:a})}><BookOpen/>人物志</button>
   {clerk&&enabled&&<button onClick={()=>dm(clerk,'请召集'+a.name+'和军事主管开专题会议，讨论下一回合的部署与补给。')}><Users/>请秘书召集</button>}
 </div>
}
export function Commander({army}:{army:Force}){
 const {c,open,dm}=useC(),a=lordOf(c,army)
 if(!a)return null
 return <div className="lordStrip line wrap"><Face a={a} size={44}/><div className="grow"><strong>{a.name}</strong><small>传奇领主 {a.legend.leader?' · 派系领袖':''}{a.legend.origin?' · 原属'+a.legend.origin:''}</small></div>
 <button onClick={()=>open({kind:'profile',role:a})}>人物志</button>
 <button disabled={!activeRole(c,a)} onClick={()=>dm(a)}>与{a.name}私聊</button></div>
}
export function Gallery({query}:{query:string}){
 const {c,open}=useC()
 const kit=realm(c.race),rows=lords(c)
 const filtered=rows.filter(a=>[a.name,a.title,a.legend.origin,a.legend.background,...a.legend.traits||[],...lordTraining(c,a.legend)?.learned.map(studied)||[],rankLine(c,a.legend)].join(' ').includes(query))
 const recent=notable(c).filter(e=>!query||(e.person?filtered.some(a=>a.id===e.person):(e.title+e.body).includes(query)))
 return <section className="dynasty">
 <div className="line wrap"><Crown/><strong>传奇领主　{rows.length}</strong>
 <small>{c.source==='save'?'按本存档的己方名册整理':'只收录已核实归属的本方人物'} · 按需邀请，不会自动发言或绘图</small></div>
 <div className="lordColumns"><div className="lordGrid">{filtered.map(a=>{
    const z=a.legend,train=lordTraining(c,z)
    const last=personalEvents(c,a.id).at(-1)
    return <article key={a.id} className="panel lordCard">
      <div className="lordBanner" style={{backgroundImage:'linear-gradient(90deg,#090f16e8 10%,#10172299 70%),linear-gradient(0deg,#121c28,transparent 50%),url("'+artwork(kit)+'")'}}>
        <Face a={a} size={82}/>
        <div><small>{z.leader?'派系领袖':'传奇领主'} · {z.silenced?'暂停参政':whereabouts[z.state]}</small>
        <h3>{a.name}</h3><div>{[z.rank?'等级 '+z.rank:'',z.force?'军团 #'+z.force:'',z.origin?'原属'+z.origin:c.name].filter(Boolean).join('　')}</div></div>
      </div>
      <div className="lordBody"><p>{a.bio||a.voice}</p>
      <div className="line wrap">{z.background&&<span className="rank birth">初始 · {z.background}</span>}{train&&<span className="rank">剩余技能点 · {train.points}</span>}{z.traits?.slice(0,4).map(s=><span className="rank" key={s}>{s}</span>)}</div>
      {last&&<div className="lordLatest"><Feather/><div><small>第 {last.turn} 回合 · {last.title.replace(a.name+' · ','')}</small>{last.body}</div></div>}
      <Counsel a={a}/></div>
    </article>
 })}
 {!filtered.length&&<Empty>{rows.length?'没有符合搜索条件的领主。':'目前没有核实到本方传奇领主。打开有名册的存档，或在单机战役中进入己方回合。普通事务官不会自动生成角色。'}</Empty>}</div>
 <aside className="lordHistory panel"><header className="line"><Feather/><h3>人物大事记</h3><span className="grow"/><small>{recent.length} 条</small></header>
 {recent.length?<ol>{recent.map((e,i)=>{
  const a=rows.find(a=>a.id===e.person)
  return <li key={e.ref||i}><div className="line"><time>第 {e.turn} 回合</time><small>{e.category||(!a?'派系消息':'个人经历')}</small></div>
  {a?<button className="bare" onClick={()=>open({kind:'profile',role:a})}>{e.title}</button>:<strong>{e.title}</strong>}<p>{e.body}</p></li>
 })}</ol>:<p>有合邦、晋升、调军或人物通知时，将在这里留下记录。</p>}
 </aside></div>
 </section>
}
export function Life({a}:{a:Person}){
 const {c,run}=useC()
 const z=a.legend,events=personalEvents(c,a.id).slice().reverse()
 const paused=!!z.silenced,train=lordTraining(c,z)
 const army=z.state==='army'?c.armies.find(v=>v.key===z.force&&v.character===z.character):undefined
 return <div className="lifeBook">
   <div className="line wrap"><ShieldCheck/><strong>{rankLine(c,z)}</strong></div>
   <small>{c.source==='save'?'存档快照':'实机名册'} · 首见于第 {z.joined} 回合 · 上次核对为第 {z.last} 回合</small>
   {army?.staff&&<div className="line wrap"><small>第 {c.turn} 回合 · 所部</small>{readiness(army)}</div>}
   {z.background&&<div className="line wrap"><small>背景技能</small><span className="rank birth">{z.background}</span></div>}
   {train&&<div className="line wrap"><small>剩余技能点</small><strong>{train.points}</strong>
     {train.learned.length>0&&<><small>存档已学</small>{train.learned.map(x=><span className="rank" key={x.name}>{studied(x)}</span>)}</>}
   </div>}
   {z.traits?.length?<div className="line wrap"><small>{z.traitsComplete===false?'已知特性':'人物特性'}</small>{z.traits.map(t=><span className="rank" key={t}>{t}</span>)}</div>:null}
   {z.state==='missing'&&<small className="warn">本轮未在名册中核实，去向待查。历史消息与议事记录均已保留。</small>}
   <div className="line wrap"><button onClick={()=>run({op:'legendSeat',role:a.id,pause:!paused},{close:true})}><MessagesSquare/>{paused?'恢复参政':'暂停参政'}</button>
   <small>仅改变议会参与资格。游戏中的军团和人物不变。</small></div>
   <details open><summary>人物大事记 · {events.length}</summary>
   {events.map((e,i)=><div className="lifeLine" key={e.ref||i}><time>第 {e.turn} 回合</time><div><strong>{e.title.replace(a.name+' · ','')}</strong><p>{e.body}</p></div></div>)}</details>
 </div>
}
