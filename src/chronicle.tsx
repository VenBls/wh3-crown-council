import {useState} from 'react'
import {BookOpen,ChevronRight,Download,Swords,ScrollText,Coins,MapPin,Flag,UsersRound,Clock3} from 'lucide-react'
import {chronicle,chronicleName,chronicleText,sectionNames} from '../shared/chronicle'
import {useC,Empty} from './context'

const icons={'国库':Coins,'战役':Swords,'政令':ScrollText,'疆域':MapPin,'外交':Flag,'军务':Flag,'任免':UsersRound,'人物':UsersRound,'见闻':BookOpen,'批示':Clock3}
export function Chronicle({q,battles=false}:{q:string,battles?:boolean}){
 const {c,list,run}=useC()
 const [kind,set]=useState(''),[asc,flip]=useState(false)
 const book=chronicle(c)
 const included=book.filter(e=>(battles?e.kind==='战役':kind?kind===e.kind:e.kind!=='批示')&&
   ('第'+e.turn+'回合'+e.title+e.body+e.source).toLowerCase().includes(q.trim().toLowerCase()))
 const turns=Array.from(new Set(included.map(x=>x.turn)))
 if(asc)turns.reverse()
 const title=chronicleName(c.race)
 function download(){
   const file=new Blob(['\ufeff',chronicleText(c,turns.flatMap(turn=>included.filter(row=>row.turn===turn)))],{type:'text/plain;charset=UTF-8'})
   const a=document.createElement('a');a.href=URL.createObjectURL(file);a.download=c.name+'-'+title+'-第'+c.turn+'回合.txt';a.click()
   setTimeout(()=>URL.revokeObjectURL(a.href),1500)
 }
 return <div className={'chronicle '+(battles?'':'panel interior')}>
 {!battles&&<><div className="line wrap"><BookOpen/><h2>{title}</h2><div className="grow"/>
 <button onClick={()=>flip(!asc)}>{asc?'最早在前':'最近在前'}</button><button disabled={!included.length} onClick={download}><Download/>导出当前记录</button></div>
 <div className="line wrap bookFilters">{['',...sectionNames].map(k=><button key={k} className={k===kind?'chosen':''} onClick={()=>set(k)}>{k||'正卷'}</button>)}</div></>}
 {turns.length?turns.map(turn=><section key={turn} className="bookTurn">
 <h3>第 {turn} 回合</h3>
 <div className="bookRows">{included.filter(e=>e.turn===turn).map((e,i)=>{
   const Icon=icons[e.kind]
   const battle=e.ref&&list.find(x=>x.source==='encounter'&&x.faction===c.faction&&x.origin?.id===e.ref)
   return <article key={i} className={'bookRow '+(e.kind==='战役'?'warRow':'')}>
     <span className="bookMark"><Icon/>{e.kind}</span>
     <div><strong>{e.title}</strong><p>{e.body}</p></div>
     <span className="bookSrc">{e.source}{battle&&<button onClick={async()=>{await run({op:'choose',id:battle.id,view:'report'})}}>进入战报<ChevronRight/></button>}</span>
   </article>
 })}</div></section>):<Empty>{battles?'暂无战斗结算。自动战斗也会在这里归档。':'此处尚无相应记录。未执行的提案可在「批示」中查找。'}</Empty>}
 </div>
}
