import {useState,useEffect} from 'react'
import {Activity,ChevronRight,FileDown,Search,ScrollText} from 'lucide-react'
import {useC,Empty,Modal,PanelTitle} from './context'
import {strength,comma,impact,statusText,type BattleLine,type Campaign} from '../shared/model'
export function fullLog(c:Campaign){
 const out:BattleLine[]=[...(c.journal||[])]
 const rooms=new Set(c.rooms.filter(r=>r.mode==='battle').map(x=>x.id))
 for(const r of c.rooms)if(rooms.has(r.id))for(const m of r.messages){
   if(m.stance==='回执')continue
   out.push({at:m.at,kind:m.role==='chair'?'我':m.name||'副官',keys:[],body:m.body})
 }
 for(const o of c.orders)if(rooms.has(o.room)){
    out.push({at:o.at,kind:'申请',keys:[],body:impact(c,o)})
    if(o.doneAt)out.push({at:o.doneAt,kind:statusText[o.status],keys:[],body:o.result})
 }
 return out.sort((a,b)=>b.at-a.at)
}
export function Journal({full=false}:{full?:boolean}){
 const {c,open,bridge,nav}=useC()
 const stats=strength(c.report)
 const [q,set]=useState('')
 const info=(bridge.match&&bridge.live?.battle)||c.battle
 const rows=fullLog(c).filter(x=>!q||[x.kind,x.body,...x.keys].join(' ').includes(q))
 const body=<>
 {full&&<label className="search"><Search/><input value={q} placeholder="搜索指令、队号、接管、移动或交战" onChange={e=>set(e.target.value)}/></label>}
 <div className="journal scroll">
 {!rows.length&&<Empty>记录从接入本场时开始。实机状态变化和审批回执会出现在这里。</Empty>}
 {rows.slice(0,full?rows.length:64).map((entry,i)=><div key={entry.at+'-'+i} className="entry"><div className="line">
 <time>{new Date(entry.at).toLocaleTimeString('zh-CN',{hour12:false})}</time><span className={'mark '+(entry.kind==='实机'?'notice':'')}>{entry.kind}</span></div>
 <p>{entry.keys.length>0&&<b>{entry.keys.map(k=>'#'+k).join('、')}　</b>}{entry.body}</p></div>)}
 </div></>
 return full?<Modal title="战斗日志" caption={c.name+' · 最新在前 · 记录已观测的状态变化，移动不表示已经到达目的地。'} wide>{body}</Modal>:
 <section className="panel stack journalPane"><PanelTitle title="战斗日志" icon={<Activity/>} actions={<button onClick={()=>open({kind:'journal'})} className="bare">展开</button>}/>
 <div className="liveCaption"><i className={'dot '+(bridge.match?'good':'')}/>{bridge.match?info?.speed===0?'已暂停 · 持续同步':'实机同步中':c.source==='demo'?'本地推演':'本场记录'}<div className="grow"/>本方 {c.units.length} 队</div>
 {c.report&&<button className="quickReport" onClick={()=>nav('议事录')}><ScrollText/>战报 <strong>{comma(stats.onList)}</strong> 人 <span className={stats.net>0?'falling':''}>{netText(stats.net)}</span><div className="grow"/><ChevronRight/></button>}
 {body}</section>
}


const when=(at:number)=>new Date(at).toLocaleString('zh-CN',{hour12:false})
export function downloadFile(name:string,text:string,type='text/plain'){
 const link=document.createElement('a')
 link.href=URL.createObjectURL(new Blob(['\ufeff'+text],{type:type+';charset=utf-8'}))
 link.download=name.replace(/[\\/:*?"<>|]/g,'_')
 link.click()
 setTimeout(()=>URL.revokeObjectURL(link.href),3000)
}
const netText=(n:number)=>n<0?'净增 '+comma(-n):'净减 '+comma(n)
import type {Track} from '../shared/tracks'
import {TrackBoard} from './trackboard'
export function TrackViewer(){
 const {c}=useC()
 const [trace,set]=useState<Track>()
 const [error,fail]=useState(false)
 useEffect(()=>{
   const ctrl=new AbortController()
   fetch('/api/track?id='+encodeURIComponent(c.id),{signal:ctrl.signal}).then(async r=>{
     if(!r.ok)throw Error()
     const body=await r.json()
     if(!ctrl.signal.aborted)set(body)
   }).catch(()=>{if(!ctrl.signal.aborted)fail(true)})
   return ()=>ctrl.abort()
 },[c.id])
 return <Modal title="战场回看" caption={c.name+' · 只读快照，拖动时间线不会向游戏下令'} wide>
 {error?<Empty>没有读到本场的观测点，请稍后重试。</Empty>:trace?<><TrackBoard frames={trace.frames} ground={c.terrain}/>
 {trace.capped&&<small>已达到地图库的存储上限，最后阶段只保留结算点。</small>}
 {!!trace.omitted&&<small>跳过 {trace.omitted} 个无法读取的样点。</small>}</>:<p>正在读取本场观测…</p>}</Modal>
}
export function BattleReport({q=''}:{q?:string}){
 const {c,open,bridge,hasTrack}=useC(),r=c.report
 if(!r)return <Empty>暂无兵力记录。接入单机战斗后将自动记录。</Empty>
 const s=strength(r),live=bridge.match&&bridge.live?.kind==='battle'
 const result=c.battle?.result
 const verdict=result?.verdict?{win:'胜利',loss:'战败',draw:'平局'}[result.verdict]:'未取得胜负'
 const state=r.finished?'已结算 · '+verdict:live?bridge.live?.battle?.speed===0?'暂停中':'记录中':'最后可读快照'
 const label='接入 '+when(r.since)+' · '+(r.finished?'结算 ':'最近采样 ')+when(r.last)
 const ordered=r.roster.slice().sort((x,y)=>(y.first-y.last)-(x.first-x.last)||x.key.localeCompare(y.key))
 const group=(key:string)=>c.groups.find(g=>g.units.includes(key))?.name||'直辖'
 const rows=ordered.filter(u=>[u.key,'#'+u.key,u.name,group(u.key)].join(' ').includes(q))
 const other=result?.opposingInitial!=null&&result.opposingRemaining!=null?'对方联盟 '+result.opposingInitial+' → '+result.opposingRemaining+' 人':''
 const own=result?.initial!=null&&result.remaining!=null?'我方联盟 '+result.initial+' → '+result.remaining+' 人':''
 const numbers=[result?.duration,own,other].filter(Boolean).join(' · ')
 const reconciliation=result?.initial!=null&&result.remaining!=null?
  '结算减员 '+comma(result.initial-result.remaining)+' 人。'+(s.missing||s.last!==result.remaining?
   '本方各队末次读数合计 '+comma(s.last)+' 人，'+(s.missing?'其中 '+(s.last-s.onList)+' 人来自已离开名单的 '+s.missing+' 队。':'')+
   '结算与观测的统计时点、范围可能不同，胜负和总战损以游戏结算为准。':''):''
 const note='按首次观测和末次读数统计人数变化。恢复、召唤、离场等可能影响读数，净减员不能直接当作阵亡。未读到结算时不推断胜负。'
 function save(){
   const log=fullLog(c).reverse().map(x=>when(x.at)+'  '+x.kind+'  '+x.keys.map(k=>'#'+k).join('、')+' '+x.body)
   downloadFile(c.name+'-'+(c.session||c.id.slice(0,8))+'-战报.txt',[c.name+' · '+state,c.race+' · '+c.map,label,
    numbers,'击败 '+(s.kills??'无读数')+'，仍在名单 '+s.onList+'，离开名单 '+s.missing+' 队，离开前末次读数合计 '+(s.last-s.onList),'接入 '+s.initial+'，后入 '+s.joined+'，最近 '+s.last+'，'+netText(s.net)+'，累计下降 '+s.losses+'，累计回升 '+s.gains,
    reconciliation,note,'','编号\t部队\t编组\t来源\t首次\t末次\t累计下降\t累计回升\t击败\t状态',
    ...ordered.map(u=>[u.key,u.name,group(u.key),u.joined?'后入':'接入',u.first,u.last,u.losses,u.gains,u.kills??'—',u.present?'已观测':'不在名单'].join('\t')),
    '','战斗日志（不含私聊）',...log].join('\r\n'))
 }
 return <section className="panel interior reportSheet">
 <div className="line wrap"><h2>{c.name} · 战斗详报</h2><span className="mark">{state}</span><div className="grow"/>{hasTrack&&<button onClick={()=>open({kind:'track'})}>战场回看</button>}<button onClick={()=>open({kind:'journal'})}>战斗日志</button><button onClick={save}><FileDown/>导出战报</button></div>
 <p className="observed">{label}</p>
 {numbers&&<p className="result">游戏结算 · {numbers}</p>}
 {reconciliation&&<p className="observed">{reconciliation}</p>}
 <div className="line wrap tallyLine"><span>在册 {comma(s.onList)} 人</span><span>击败 {comma(s.kills)} 人</span><span>实机确认 {c.orders.filter(o=>o.status==='confirmed').length} 次</span>{s.missing>0&&<span>离开名单 {s.missing} 队 · 末次 {s.last-s.onList} 人</span>}</div>
 <div className="musterStats">{[['接入兵力',s.initial],['中途加入',s.joined],['末次兵力',s.last],[s.net<0?'净增员':'净减员',Math.abs(s.net)],['累计下降',s.losses],['累计回升',s.gains]].map(([n,v])=><div key={n}><small>{n}</small><strong className={n==='净减员'&&v?'falling':''}>{comma(Number(v))}</strong></div>)}</div>
 <p className="observed">{note}{r.gaps>0?' 记录期间断开 '+r.gaps+' 次。':''}{s.missing>0?' 有 '+s.missing+' 支部队离开可读名单，保留其末次数字。':''}</p>
 <div className="tableRail"><table className="muster"><thead><tr>{['本方部队','编组','首次','末次','净减','下降','回升','击败','状态'].map(n=><th key={n}>{n}</th>)}</tr></thead><tbody>
 {rows.map(u=>{const x=c.units.find(v=>v.key===u.key),loss=u.first-u.last
 return <tr key={u.key}><td><small>#{u.key}</small> {u.name}{u.joined?' · 后入':''}</td><td>{group(u.key)}</td><td>{u.first}</td><td>{u.last}</td><td className={loss>0?'falling':loss<0?'rising':''}>{loss}</td><td>{u.losses}</td><td>{u.gains}</td><td>{u.kills??'—'}</td><td>{!u.present?'失去读数':u.last===0?'零员':x?.routing?'溃逃':x?.melee?'近战':x?.moving?'移动':'静止'}</td></tr>})}
 </tbody></table></div>{!rows.length&&<Empty>没有符合条件的部队</Empty>}
 </section>
}
