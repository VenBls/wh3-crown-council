import {useState} from 'react'
import {UsersRound,BookOpen,Flag,ListPlus,ScrollText} from 'lucide-react'
import {comma,type Force,type Draft} from '../shared/model'
import {lordOf,lordTraining,studied} from '../shared/legends'
import {stanceTitle,mayAct,headcount,optionDraft,readiness,type Mode} from '../shared/forces'
import {currency} from '../shared/resources'
import {useC} from './context'
import './forces.css'

const pct=(n?:number)=>n==null?'—':n+'%'
const channel={local:'本地',global:'全局'}

export default function ArmyBook({a}:{a:Force}){
 const {c,bridge,busy,run,choose,dm}=useC()
 const money=(n?:number)=>n==null?'—':comma(n)+(c.race==='野兽人'?' 神恩':' 金')
 const s=a.staff
 const [tab,show]=useState(0),[prefer,mode]=useState<Mode>('local')
 if(!s)return null
 const l=bridge.live,head=headcount(a),lord=lordOf(c,a)
 const learned=lord&&lordTraining(c,lord.legend)?.learned
 const actor=c.roles.find(r=>r.duty==='将军'&&mayAct(c,r,a))||c.roles.find(r=>mayAct(c,r,a))
 const where=c.rooms.find(r=>r.mode==='council'&&r.turn===c.turn&&r.stage!=='休会')||c.rooms.find(r=>r.mode==='team'&&r.turn===c.turn&&r.stage!=='休会')
 const active=bridge.match&&c.source==='live'&&!a.snapshot&&l?.kind==='campaign'&&l.active&&l.turn===c.turn
 const ready=active&&l.control&&l.control.state!=='blocked'&&!l.notice&&!l.visit&&!l.capture&&!l.encounters?.some(e=>e.stage!=='closed')
 const front=s.choices.find(x=>x.active)?.name,panel=s.muster
 const order=(v?:Draft,name='呈报')=>{
    if(!v||!active||!actor)return null
    const prior=c.orders.find(o=>o.turn===c.turn&&o.type===v.type&&o.units[0]===a.key&&['pending','passed','sent'].includes(o.status))
    const pay=!!v.amount&&(c.gold==null||v.amount>c.gold-c.reserve)
    return <button className="gold" type="button" disabled={!ready||!!busy||!!prior||!where||pay} onClick={async()=>{
      if(where&&await run({op:'draft',room:where.id,draft:v}))choose(where)
    }}><ScrollText/>{prior?'已有待办':pay?'可用金不足':name}</button>
 }
 const mixed=s.soldiers.some(u=>u.vehicle)
 const rates=panel?.rates.filter(x=>x.mode===prefer)||[]
 const id=actor?.id||''
 return <section className="armyBook" aria-label={a.name+'实况'}>
  <div className="forceTotals">
   <div><small>领主等级</small><strong>{s.rank??'—'}</strong></div>
   <div><small>{mixed?'在册兵力':'在册人数'}</small><strong>{head?<>{comma(head.current)} <i>/ {comma(head.max)}</i></>:'—'}</strong></div>
   <div><small>军团维护费</small><strong>{money(s.upkeep)}</strong></div>
   <div><small>当前姿态</small><strong>{front?stanceTitle(front):'待核实'}</strong></div>
  </div>
  {s.horde&&<div className="forceCamp">
    <b>随军营地{s.camp?.camped?' · 已扎营':''}</b>　发展点 {s.camp?.surplus??'—'}　增长 {s.camp?.growth??'—'}{s.camp?.threshold?' / '+s.camp.threshold:''}
    {s.camp?.perTurn!=null&&<>　每回合 {s.camp.perTurn>0?'+':''}{s.camp.perTurn}</>}
    {s.camp?.until!=null&&s.camp.until>0&&<>　预计 {s.camp.until} 回合后获得发展点</>}
    <p>建筑槽 {s.camp?.slots??'—'}　{s.camp?.buildings.join('、')||'暂未取得营地建筑名册'}</p>
    {s.camp?.queue?.map(x=><p key={x.slot}>第 {x.slot+1} 槽 · {x.name} · {x.paused?'施工暂停':x.paused===false?'正在营建':'已排队'}{x.turns!=null?'，还需 '+x.turns+' 回合':''}</p>)}
    {active&&!!s.camp?.projects?.length&&<details className="campProjects">
      <summary>可营建项目 · {s.camp.projects.length} 项</summary>
      {s.camp.projects.map((x,i)=><div className="line wrap" key={i}>
        <strong>{x.name}</strong><small>第 {x.slot+1} 槽 · {money(x.cost)} · {x.development} 发展点 · {x.turns} 回合</small>
        <div className="grow"/>{order(optionDraft(a,id,'campBuild',x.key,String(x.slot)),'申请营建')}
      </div>)}
    </details>}
  </div>}
  <div className="forceTabs" role="group" aria-label="军团详情">{['编制','技能'+(s.points!=null?' · '+s.points:''),'姿态','招募'+(s.pending?' · '+s.pending:'')].map((t,i)=>
    <button type="button" key={i} aria-pressed={i===tab} onClick={()=>show(i)}>{[<UsersRound/>,<BookOpen/>,<Flag/>,<ListPlus/>][i]}{t}</button>
  )}</div>
  {tab===0&&<>
   <p className="rollStatus"><strong>{a.snapshot?'存档军册':'野战军册'}</strong>　{readiness(a)}</p>
   {s.soldiers.length>0&&<div className="forceRoster">
    <div><span>编制</span><span>{mixed?'数量':'人数'}</span><span>生命值</span><span>预计下回合</span><span>维护</span></div>
    {s.soldiers.map(u=><div key={u.slot}>
     <span><i>{u.slot+1}</i> {u.name}{u.rank!=null&&!u.hero&&<small>经验 {u.rank}</small>}</span>
     <span>{u.entities??'—'} <i>/ {u.max??'—'}{u.vehicle?' 辆':''}</i></span>
     <span>{pct(u.health)}<b><i style={{width:pct(u.health??0)}}/></b></span>
     <span className={u.attrition?'loss':''}>{pct(u.next)}{u.attrition?' 损耗':''}</span>
     <span>{u.upkeep??'—'}</span>
    </div>)}
   </div>}
   <small>{head?mixed?'合计按游戏兵牌数量，战车按辆计算，不另计乘员。':'人数按在册单位实体计，生命值单独统计。':'分队数据不全，兵力暂不合计。'}预计值会随行军与补员条件变化。</small>
  </>}
  {tab===1&&a.snapshot&&<>
    <p>剩余技能点 {s.points??'待核实'}。{learned?.length?'已学技能包括'+learned.map(studied).join('、')+'。':'没有其他能核实名称的已学技能。'}</p>
  </>}
  {tab===1&&!a.snapshot&&<>
    <p>{s.preview?'游戏里有未确认的技能点，请先处理。':s.points==null?'本次未读到领主点数。':s.points===0?'本回合没有可用点数。':s.skills.length?'可用 '+s.points+' 点。一次审批使用 1 点，批准后在游戏内直接提交。':'有剩余点数，暂未取得可选技能。'}</p>
    <div className="optionList">{s.skills.map(q=><article key={q.key}>
     <div className="line wrap"><strong>{q.name}</strong><small>{q.level} → {q.level+1} 级</small><div className="grow"/>{order(optionDraft(a,id,'skill',q.key))}</div>
     <p>{q.effect||q.description||'暂无效果明细'}</p>
    </article>)}</div>
  </>}
  {tab===2&&<>
    <p>{a.snapshot?'仅显示存档时已核实的姿态。':s.pending?'招募队列非空，请先处理招募。':s.planning?'游戏正在预览姿态。':!s.choices.length?'暂未取得姿态详情。':'可用选项随行动力和所在地变化，批准后在游戏里立即切换。'}</p>
    <div className="optionList">{s.choices.map(q=><article key={q.key}>
      <div className="line wrap"><strong>{stanceTitle(q.name)}</strong><small>{q.active?'当前':q.allowed?'可选':q.restriction||'不可用'}</small><div className="grow"/>{order(optionDraft(a,id,'stance',q.key))}</div>
      {q.why&&<p>{q.why}</p>}
    </article>)}</div>
  </>}
  {tab===3&&a.snapshot&&<p>{s.pending==null?'没有可核实的招募队列。':'存档时有 '+s.pending+' 队正在招募。'}先前的招募凭据只记录下单时的进度。新报价需在实机获取。</p>}
  {tab===3&&!a.snapshot&&<>{panel?<div className="rateCard">
    <div className="line wrap">
     {(['local','global'] as const).map(m=><button key={m} aria-pressed={prefer===m} onClick={()=>mode(m)}>{channel[m]}招募</button>)}
     <span>{rates[0]?rates[0].slots+' 个空位':'暂无可用报价'}</span>
    </div>
    <p>当前排队 {panel.count} 队 · {currency(c.race)} {comma(c.gold)} · 保留 {money(c.reserve)}。招募期间可能无法行军，批准前请保持招募面板打开。</p>
    {panel.queue.map((u,i)=><p key={i}>{channel[u.mode]} · {u.name}　还需 {u.turns} 回合</p>)}
    <div className="optionList">{rates.map(x=><article key={x.mode+x.key}>
     <div className="line wrap"><strong>{x.name}</strong><div className="grow"/>{order(optionDraft(a,id,'recruit',x.key,x.mode),'申请招募')}</div>
     <p>{money(x.cost)} · {x.turns} 回合 · 维护 {money(x.upkeep)} / 回合</p>
    </article>)}</div>
   </div>:null}
    {(!panel||!panel.rates.length)&&<div className="quietRoster">
     <strong>后台查看 · 不切换游戏界面</strong>
     <p>已知排队 {s.pending??'—'} 队{s.enlisting?.length?' · '+s.enlisting.join('、'):''}</p>
     {s.eligible&&!a.snapshot?<><p>兵源候选 {s.eligible.units.length} 种 · 已核查 {s.eligible.checked} 种常规兵源</p>
       <div className="quietUnits">{s.eligible.units.map(u=><span key={u.key}>{u.name}</span>)}</div>
       <small>候选可能已达兵种上限。费用、名额和等待时间以游戏当前兵牌为准。</small></>:<small>暂未收到可核实的兵源清单。</small>}
    </div>}
    {!panel&&<><p>在游戏里自行打开本军团的招募面板，网页会自动读取报价。也可申请临时切换，招募需另批。</p>
    {order(optionDraft(a,id,'muster',a.key),'申请打开招募面板')}
   </>}</>}
   {tab>0&&<small className="forceNote">{!active?'仅供查阅，须在同一场玩家回合中办理。':!actor?'缺少在任军事主管或本军团将军。':!ready?'请先处理游戏提示或战斗。':!where?'请先召集本回合的会议。':'承办人 '+actor.name+' · 批准前仅呈报，不执行。'}</small>}
   {actor&&<button className="bare" onClick={()=>dm(actor,'请只讨论'+a.name+'的'+['编制和补员','领主技能','军团姿态','可选招募与军费'][tab]+'。给我一个建议，再说最大顾虑。')}>听听{actor.name}的意见</button>}
 </section>
}
