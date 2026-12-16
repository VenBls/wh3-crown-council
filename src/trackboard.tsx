import {useState,useEffect,useMemo} from 'react'
import {ChevronLeft,ChevronRight,Play,Pause,MapPin,Eye,Users,Flag} from 'lucide-react'
import type {Terrain} from '../shared/model'
import {elapsed,series,type Track,type Dot} from '../shared/tracks'
import {Elevation,describe,sample} from './elevation'
import './trackboard.css'
function landmarkIndices(frames:Track['frames']){
 const peak=Math.max(0,...frames.map(f=>f.enemies?.length||0))
 const items:[string,number][]=[
  ['首次采集',0],['开始交战',frames.findIndex(f=>f.phase==='conflict')],
  ['副官接管',frames.findIndex(f=>f.allies.some(u=>u.held))],
  ['首次近战',frames.findIndex(f=>f.allies.some(u=>u.melee))],
  ['可见敌军最多',peak?frames.findIndex(f=>f.enemies?.length===peak):-1],
  ['结束委任',frames.findIndex((f,i)=>i>0&&!f.allies.some(u=>u.held)&&frames[i-1].allies.some(u=>u.held))],
  ['最后采集',frames.length-1]]
 return items.filter(([,i],j)=>i>=0&&items.findIndex(([,p])=>p===i)===j).sort((a,b)=>a[1]-b[1])
}
const titles:Record<string,string>={deployment:'部署',conflict:'交战',intro:'开场',done:'结算'}
type Info={frames:Track['frames'],ground?:Terrain,initial?:string}
const scaleFor=(a:Track['frames'])=>{
 let x=100,z=100
 for(const r of a)for(const u of r.allies.concat(r.enemies||[])){
  x=Math.max(x,Math.abs(u.x));z=Math.max(z,Math.abs(u.z))
 }
 return Math.min(300/(x+10),174/(z+10))
}
const describeUnit=(u:Dot)=>u.routing?'溃逃':u.melee?'交战':u.moving?'移动':'停留'
export function TrackBoard({frames,ground,initial}:Info){
 const [index,seek]=useState(0),[playing,play]=useState(false),[focus,select]=useState(initial||''),[show,toggle]=useState(true)
 const [rate,changeRate]=useState(1)
 const landmarks=useMemo(()=>landmarkIndices(frames),[frames])
 const pos=Math.min(index,frames.length-1),last=frames.length-1
 const f=frames[pos]
 const {names,k,stats}=useMemo(()=>{
  const names=new Map<string,string>()
  for(const t of frames)for(const u of t.allies)names.set(u.key,t.names[u.key]||'#'+u.key)
  return {names,stats:frames.map(series),k:scaleFor(frames)}
 },[frames])
 useEffect(()=>{
  if(!playing)return
  if(index>=last){play(false);return}
  const timer=setTimeout(()=>seek(x=>x+1),450/rate)
  return ()=>clearTimeout(timer)
 },[index,playing,last,rate])
 if(!f)return <p>没有可读取的位置记录。</p>
 const name=focus||names.keys().next().value||'',dot=f.allies.find(a=>a.key===name)
 const x=(u:Dot)=>330+k*u.x,z=(u:Dot)=>202-k*u.z
 const recent=frames.slice(Math.max(0,pos-12),pos+1)
 const path=recent.map((t,i)=>{
   const d=t.allies.find(u=>u.key===name)
   if(!d)return ''
   return ((i===0||t.at-recent[i-1].at>14000||!recent[i-1].allies.some(u=>u.key===name))?'M':'L')+x(d)+' '+z(d)
 }).join('')
 const now=stats[pos],relative=(at:number)=>elapsed(at-frames[0].at)
 const set=(i:number)=>{play(false);seek(Math.max(0,Math.min(last,i)))}
 const mark=(u:Dot,foe=false)=>{
  const selected=u.key===name&&!foe
  const text='#'+u.key+' '+(f.names[u.key]||'')+' · '+(u.men??'—')+' 人 · '+describeUnit(u)
  return <g key={u.key} transform={'translate('+x(u)+','+z(u)+')'} className={foe?'opposing':'friendly'} onClick={()=>{if(!foe)select(u.key)}} opacity={u.routing ? .54 : 1}>
   <title>{text}</title>
   {selected&&<circle r="13" fill="none" stroke="#ffdc86" strokeWidth="2"/>}
   {foe?<path d="M0 -7L7 0 0 7 -7 0Z" fill="#e97359" stroke="#ffceaf"/>:<circle r={selected?7:5} fill={selected?'#ffdc86':'#4dbcb8'} stroke="#e3fffa" strokeWidth="1.2"/>}
   {selected&&<text x={u.x>0?-16:16} y="-10" textAnchor={u.x>0?'end':'start'}>{'#'+u.key}</text>}
  </g>
 }
 return <div className="trackBoard">
  <div className="trackStats"><span><Flag/>{f.step==='finish'?'等待结算':titles[f.phase]||f.phase}{f.speed===0?' · 暂停':''}</span><span><Users/>本方在列 {now.men??'—'} 人</span><span><Eye/>可见敌军 {now.sight??'未知'} 队</span><span>受控 {now.held} 队</span></div>
  <div className="plotGrid">
   <svg viewBox="0 0 660 404" className="trackMap" role="img" aria-label="战场观测图，青色圆点为我方，红色菱形为当时可见敌军">
    {show&&ground&&<Elevation w={660} h={404} scale={k} g={ground}/>}
    <g stroke="#ade4ff20">{Array.from({length:11},(_,i)=><path key={i} d={'M'+(30+60*i)+' 0V404 M0 '+(22+36*i)+'H660'}/>)}</g>
    <path d="M330 0V404 M0 202H660" stroke="#e0e7d84d" strokeDasharray="4 3"/>
    <text x="318" y="18">+Z</text><text x="635" y="196">+X</text>
    <path d={path} fill="none" stroke="#ffda78" strokeDasharray="4 3" strokeWidth="2"/>
    {(f.enemies||[]).map(u=>mark(u,true))}
    {f.allies.filter(u=>u!==dot).map(u=>mark(u))}
    {dot&&mark(dot)}
   </svg>
   <div className="spot">
    <strong><MapPin/>追踪本方编队</strong>
    <select aria-label="追踪本方编队" value={name} onChange={e=>select(e.target.value)}>
    {[...names].map(([id,n])=><option value={id} key={id}>#{id} {n}</option>)}</select>
    {dot?<><b>{dot.men??'—'} 人　{describeUnit(dot)}</b>
     <span>坐标 ({dot.x}, {dot.z})</span>
     <span>{dot.held?'副官委任中':'未见副官接管'}{dot.kills!=null?'　击败 '+dot.kills:''}</span>
     {show&&ground&&<small>{describe(sample(ground,dot.x,dot.z))}</small>}
    </>:<p>此刻未获得这支编队的位置。</p>}
    <div className="trackKey"><i/>本方　<em/>可见敌军</div>
    {ground&&<label><input type="checkbox" checked={show} onChange={()=>toggle(!show)}/> 叠加地形样点</label>}
   </div>
  </div>
  <div className="trackNav"><button aria-label="上个观测点" onClick={()=>set(pos-1)} disabled={!pos}><ChevronLeft/></button>
   <button aria-label={playing?'暂停回看':'连续回看'} onClick={()=>{if(!playing&&pos===last)seek(0);play(!playing)}}>{playing?<Pause/>:<Play/>}</button>
   <button aria-label="下个观测点" onClick={()=>set(pos+1)} disabled={pos===last}><ChevronRight/></button>
   <select aria-label="回看速度" onChange={e=>changeRate(Number(e.target.value))} value={rate}>{[0.5,1,2,4].map(n=><option key={n} value={n}>{n}×</option>)}</select>
   <input aria-label="战场时间线" type="range" min={0} max={last} step={1} value={pos} onChange={e=>set(Number(e.target.value))}/>
   <span>{relative(f.at)} / {relative(frames[last].at)}</span>
  </div>
  {last>2&&<div className="trackJumps">{landmarks.map(([label,i])=><button key={label} aria-pressed={pos===i} onClick={()=>set(i)}>{label} <time>{relative(frames[i].at)}</time></button>)}</div>}
  <small>第 {pos+1} / {frames.length} 个观测点。时间从首次采集算起，含暂停。逐点回看，虚线连接所选队伍的近期位置。没有读数的敌军不显示。{ground?'地形取整场采样的并集。':''}</small>
 </div>
}
