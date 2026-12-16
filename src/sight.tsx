import {useState} from 'react'
import {Elevation,sample,describe} from './elevation'
import {ScanEye,Maximize2,Crosshair,EyeOff} from 'lucide-react'
import {useC,Modal,PanelTitle,Empty} from './context'
import {seedDraft,types,type Unit,type Sight} from '../shared/model'
type Point={x:number,z:number}
const located=(p:Unit):p is Unit&Point=>p.x!=null&&p.z!=null
const range=(u:Point,v:Point)=>Math.round(Math.hypot(u.x-v.x,u.z-v.z))
const coords=(p:Point)=>'('+p.x+', '+p.z+')'
const name=(u:Unit|Sight)=>u.name.replace(/ · [0-9]+ 人$/,'')
const activity=(u:Unit|Sight)=>u.routing?'溃逃':u.melee?'近战':u.moving?'移动':'静止'
export function SightView({full=false}:{full?:boolean}){
 const {c,bridge,open,active}=useC()
 const [sel,pick]=useState(''),[point,aim]=useState<Point>(),[tab,go]=useState('敌军')
 const [first,save]=useState<Point>()
 const live=bridge.match&&bridge.live?.kind==='battle'?bridge.live:null
 const b=live?.battle||c.battle
 const ground=live?.terrain||c.terrain
 const us=(live?.units||c.units).filter(located)
 const es=b?.enemies
 const exposed=us.filter(u=>u.exposed).length
 const known=us.filter(u=>u.exposed!=null).length
 const clear=live?.active&&b?.phase==='conflict'
 const contacts=c.lostContacts||[]
 const markers=[...us.map(u=>({...u,id:'u'+u.key,side:'own'})),...(es||[]).map(e=>({...e,id:'e'+e.key,side:'foe'}))]
 const selected=markers.find(m=>m.id===sel)
 const pts=[...markers,...contacts]
 const [layer,change]=useState(true)
 const boundary=(f:(p:Point)=>number)=>Math.max(200,Math.ceil((Math.max(0,...pts.map(u=>Math.abs(f(u))))+25)/100)*100)
 const halfW=boundary(u=>u.x),halfH=boundary(u=>u.z)
 const h=full?420:224,w=full?600:224,scale=Math.min((w-24)/halfW,(h-24)/halfH)/2
 const xy=(p:Point)=>[w/2+p.x*scale,h/2-p.z*scale]
 const marks=(n:number)=>Array.from({length:n/50+1},(_,i)=>100*i-n)
 const choose=(id:string)=>{pick(id);aim(undefined)}
 function draft(type:'move'|'patrol'|'engage',target:string){
    const r=c.rooms.find(x=>x.id===active?.id&&x.mode==='battle')||c.rooms.find(x=>x.mode==='battle')
    if(!r)return
    const a=r.members.find(m=>c.roles.find(a=>a.id===m)?.duty==='副官')||r.members[0]
    open({kind:'draft',room:r,draft:{...seedDraft(type,a,types[type]+' · '+target),target}})
 }
 const grid=<svg className="fieldMap" viewBox={'0 0 '+w+' '+h} role="img" aria-label="敌我相对位置，横轴 X，纵轴 Z" onClick={e=>{
   if(!full){open({kind:'sight'});return}
   const p=e.currentTarget.createSVGPoint()
   p.x=e.clientX;p.y=e.clientY
   const pos=p.matrixTransform(e.currentTarget.getScreenCTM()!.inverse())
   pick('');aim({x:Math.round((pos.x-w/2)/scale),z:Math.round((h/2-pos.y)/scale)})
 }}>
 {ground&&layer&&<Elevation key={c.id} g={ground} scale={scale} w={w} h={h}/>}
 {marks(halfW).map(x=><g key={x}><path d={'M'+(w/2+x*scale)+' 0v'+h} stroke={x?'#263a4b':'#50657a'}/>{full&&<text x={w/2+x*scale} y={h-4} textAnchor="middle">{x}</text>}</g>)}
 {marks(halfH).map(z=><g key={z}><path d={'M0 '+(h/2-z*scale)+'h'+w} stroke={z?'#263a4b':'#50657a'}/>{full&&<text x="3" y={h/2-z*scale-3}>{z}</text>}</g>)}
 {full&&contacts.map(e=><g key={e.key} transform={'translate('+xy(e)+')'}><title>{'已失联 #'+e.key+' '+e.name}</title><path d="M-4 -4L4 4M-4 4L4 -4" stroke="#8996a6" strokeWidth="2"/></g>)}
 {markers.map(m=><g key={m.id} transform={'translate('+xy(m)+')'} className={m.side} onClick={e=>{e.stopPropagation();choose(m.id)}}><title>#{m.key} {name(m)} {coords(m)}</title>
 {m.id===sel&&<circle r={full?11:7} fill="none" stroke="#ffe4a1" strokeWidth="1.5"/>}
 {m.side==='own'?<circle r={full?5:3.3}/>:<path d={full?'M0 -6L6 0L0 6L-6 0Z':'M0 -4L4 0L0 4L-4 0Z'}/>}
 {m.melee&&<circle r={full?7:4} stroke="#ffca6b" fill="none"/>}</g>)}
 {first&&<circle cx={xy(first)[0]} cy={xy(first)[1]} r="6" fill="#f6d387"/>}
 {point&&<g transform={'translate('+xy(point)+')'}><path d="M-8 0H8M0 -8V8" stroke="#ffe6be" strokeWidth="2"/></g>}
 <text x={w-6} y="15" textAnchor="end">+ Z ↑</text>
 </svg>
 const stats=<div className="fieldStats"><b>我方 {us.length}</b><b>可见敌军 {es?.length??'未知'}</b><span>暴露 {known?exposed+'/'+known:'未知'}</span></div>
 const info=selected?<div className="spot"><strong>#{selected.key} {name(selected)}</strong> {coords(selected)} · {selected.men} 人 · {activity(selected)}
 {'exposed' in selected&&selected.exposed!=null&&(selected.exposed?' · 已暴露':' · 未暴露')}
 {selected.height!=null&&' · 高度 '+selected.height+' 米'}{selected.surface&&' · '+selected.surface}
 {'kills' in selected&&selected.kills!=null&&' · 击败 '+selected.kills}
 {clear&&'valid' in selected&&selected.valid&&<button onClick={()=>draft('engage',selected.key)}>拟接敌指令</button>}</div>:
 point?<div className="line wrap spot"><b>{coords(point)}</b>{ground&&<span>{describe(sample(ground,point.x,point.z))}</span>}{clear&&<><button onClick={()=>draft('move',[point.x,point.z].join(','))}>机动至此</button>
 {first?<><button disabled={range(first,point)<50} onClick={()=>draft('patrol',[first.x,first.z,point.x,point.z].join(','))}>往返巡逻</button><button onClick={()=>save(undefined)}>清除起点</button></>:<button onClick={()=>save(point)}>设为巡逻起点</button>}</>}</div>:
 <p className="spot">{full?'点选队标查看详情，点击地图空处拟机动或巡逻指令。':'点选队标查看详情，展开地图可选点下令。'}</p>
 const list=<div className="sightList">
 <div className="line sightTabs">{['敌军','我方','失联'].map(t=><button key={t} className={tab===t?'chosen':''} onClick={()=>go(t)}>{t}</button>)}</div>
 <div className="scroll">
 {tab==='失联'?contacts.length?contacts.slice().reverse().map(e=><div className="contactRow" key={e.key}><b><EyeOff/> #{e.key} {e.name}</b><small>{new Date(e.seen).toLocaleTimeString('zh-CN')} 最后出现于 {coords(e)}</small></div>):<Empty>暂无失联记录</Empty>:<>
 {tab==='敌军'&&!es?.length&&<Empty>{es?'当前没有可见敌军':'当前无法获取敌军视野'}</Empty>}
 {markers.filter(m=>m.side===(tab==='我方'?'own':'foe')).map(m=>{
    const others=m.side==='own'?es:us
    const near=others?.length?Math.min(...others.map(p=>range(m,p))):null
    return <button key={m.id} className={'contactRow '+(m.id===sel?'chosen':'')} onClick={()=>choose(m.id)}><b>#{m.key} {name(m)} · {m.men}</b>
    <small>{coords(m)} · {activity(m)}{'exposed' in m&&m.exposed!=null?' · '+(m.exposed?'暴露':'隐蔽'):''}</small>
    {near!=null&&<small>距最近{m.side==='own'?'可见敌军':'我军'} {near} 米</small>}</button>
 })}</>}
 </div></div>
 const body=us.length?<div className={'sightBody '+(full?'expanded':'compact')}><div>{stats}{grid}{info}<small className="mapLegend">网格间距 100 米 · 金圈近战{ground?' · 亮色较高，斜线标记局部通行受限，底色空白为未采样':' · 地形未采集'}</small>
 {ground&&<button className="bare" onClick={()=>change(!layer)}>{layer?'隐藏':'显示'}地形 · {ground.cells.length} 个样点</button>}</div>{list}</div>:<Empty>这份记录没有地图坐标。</Empty>
 const label=c.report?.finished?'结算快照':!live?'历史快照':b?.speed===0?'已暂停':'实机同步'
 return full?<Modal title={'战场态势 · '+c.name} caption={label+' · 蓝色圆点代表我方，红色菱形代表可见敌军。灰叉只标末次已知位置。'} wide>{body}</Modal>:
 <aside className="panel stack sightPane"><PanelTitle title="战场态势" icon={<ScanEye/>} actions={<button className="bare" onClick={()=>open({kind:'sight'})}><Maximize2/>展开</button>}/>{body}</aside>
}

