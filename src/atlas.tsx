import {useEffect,useState,useRef} from 'react'
import {createRoot} from 'react-dom/client'
import {ArrowLeft,ArrowRight,BookOpen,Check,ChevronRight,Copy,Feather,Landmark,ScrollText,Search,Shield,Users} from 'lucide-react'
import {sheets,realm,artwork,localNames,court,portraitPrompt,regime,regimeHint,regimeNames,type Sheet} from '../shared/realms'
import {localRoster,localTraits} from '../shared/reserve'
import {portraitCount} from '../shared/local-portraits'
import {seatCards} from '../shared/seats'
import {Crest,palette} from './crest'
import './atlas.css'

const archive=(window as unknown as {councilGallery?:Record<string,string>}).councilGallery
function picture(s:Sheet,slot:'cover'|number='cover'){
 const url=artwork(s,slot)
 return archive?.[url]||url
}
function current(){
 const [key,who]=location.hash.slice(1).split('/')
 const s=sheets.find(s=>s.key===key)||sheets[0]
 const i=Number(who)
 return {s,at:Number.isInteger(i)&&i>=0&&i<portraitCount(s.key)?i:0}
}
const count=(i:number)=>('0'+i).slice(-2)
function CopyText({text,label}:{text:string,label:string}){
 const [status,set]=useState('')
 const ref=useRef<HTMLTextAreaElement>(null)
 async function copy(){
   try{await navigator.clipboard.writeText(text);set('已复制')}
   catch{set('请复制下方文字');requestAnimationFrame(()=>{ref.current?.focus();ref.current?.select()})}
 }
 return <><button className="copy" onClick={copy}>{status==='已复制'?<Check/>:<Copy/>}{status||label}</button>
   {status.startsWith('请')&&<textarea aria-label={label} rows={3} ref={ref} value={text} readOnly/>}</>
}
function localCast(s:Sheet){
 const rule=regime({race:s.race}),mobile=rule==='mobile'
 const jobs=mobile?['记录随军所见，汇总营地需求。','核对实有物资，提示补给压力。','复核各支军团尚未确认的动向。']:
  ['汇总已知属地的事务，核对辖区与可用戒律。','复核收支和税令影响范围。','区分控制力、腐蚀与瘟疫，报告异常。']
 const posts=[...(mobile?['随军书记','补给主管','巡营官']:localNames(s.race,'p:',rule)),...localNames(s.race,'r:',rule)]
 const tasks=[...jobs,'汇总这一处据点的请求，按轻重缓急呈报。','核算当地可行的扩建及维护开支。','对照驻军记录和周边消息，说明哪些情报尚待核实。']
 return (localRoster[s.key]||[]).slice(0,portraitCount(s.key)-10).map((name,i)=>({
  name,title:posts[i%6],avatar:i+10,job:tasks[i%6],voice:localTraits[i],bio:'',office:5,kind:'strategy'
 }))
}
function Gallery(){
 const [{s,at},change]=useState(current)
 const [q,filter]=useState('')
 const scroll=useRef<HTMLElement>(null)
 const race=s.race, pos=sheets.indexOf(s)
 const shortlist=sheets.filter(a=>[a.race,a.key,a.assembly,a.registry,...a.posts,...a.names,...localCast(a).flatMap(p=>[p.name,p.title])].some(t=>t.includes(q.trim().toLowerCase()))||q.trim()&&realm(q).key===a.key)
 const select=(next:Sheet,slot=0)=>{
   const hash='#'+next.key+(slot?'/'+slot:'')
   if(location.hash!==hash)location.hash=hash
 }
 const reserve=at>=10,slots=localCast(s)
 const cards=reserve?slots:seatCards(race),person=cards[reserve?at-10:at],tone=court(race),rule=regime({race})
 const prompt=portraitPrompt(race,person)
 const ask=rule==='mobile'?'按随军制组阁，不设省市班子。给每支军团配一位遇敌先请示的将军，保留现任。':
 rule==='mixed'?'按据点与军团并行组阁，只给实际控制的行省配班子。派将军随军，遇敌先请示。':'保留现任，给每个自有行省配一套班子。首都另设一套地方班子，其他城镇暂不设岗。'
 useEffect(()=>{
  const update=()=>change(current())
  window.addEventListener('hashchange',update)
  return ()=>window.removeEventListener('hashchange',update)
 },[])
 useEffect(()=>{
   document.title=s.assembly+' · 万族议事图鉴'
   const row=scroll.current?.querySelector<HTMLElement>('[aria-current="true"]')
   if(row&&scroll.current?.clientHeight)row.scrollIntoView({block:'nearest'})
 },[s])
 return <div id="atlas" style={palette(s)} data-race={s.key}>
 <aside><div className="edition"><BookOpen/><div><b>万族议事图鉴</b><small>25 个种族与流浪军团</small></div></div>
  <label className="search"><Search/><input type="search" placeholder="查种族、议会或人物" aria-label="查找模板" value={q} onChange={e=>filter(e.target.value)}/></label>
  <nav ref={scroll} aria-label="种族名册">{shortlist.map(a=>
   <button key={a.key} style={palette(a)} aria-label={a.race} aria-current={s.key===a.key} onClick={()=>{
    const i=[...seatCards(a.race),...localCast(a)].findIndex(row=>q.trim()&&(row.name.includes(q.trim())||row.title.includes(q.trim())))
    select(a,i<0?0:i)
   }}><Crest kit={a} mini/><span>{a.race}</span>{s===a&&<ChevronRight/>}</button>)}
   {!shortlist.length&&<p>没有匹配的种族。<button onClick={()=>filter('')}>查看全部</button></p>}</nav>
  <select aria-label="切换种族" value={s.key} onChange={e=>select(realm(e.target.value))}>{sheets.map(a=><option key={a.key} value={a.key}>{a.race}</option>)}</select>
 </aside>
 <main>
  <header style={{backgroundImage:'linear-gradient(90deg,#060b10ed,#0a111777 48%,transparent 78%),linear-gradient(0deg,#070e14c9,transparent 60%),url("'+picture(s)+'")'}}>
    <div className="pager"><button aria-label="上一种族" onClick={()=>select(sheets[(pos+sheets.length-1)%sheets.length],at)}><ArrowLeft/></button>
     <span>{count(pos+1)} / {sheets.length}</span><button aria-label="下一种族" onClick={()=>select(sheets[(pos+1)%sheets.length],at)}><ArrowRight/></button></div>
    <div className="blazon"><Crest kit={s}/><div><div className="clan">{race}　·　{regimeNames[rule]}</div><h1>{s.assembly}</h1></div></div>
    <p>「{s.greeting}」</p>
    <div className="index"><span><BookOpen/>{s.registry}</span><span><ScrollText/>{tone.box}</span><span><Landmark/>{tone.vault}</span></div>
  </header>
  <div className="pad">
   <div className="ribbon"><Users/><h2>议席与人物</h2><i></i>
    <div className="rosterTabs"><button aria-pressed={!reserve} onClick={()=>select(s)}>核心 10 席</button>
    {!!slots.length&&<button aria-pressed={reserve} onClick={()=>select(s,10)}>候选 {slots.length} 人</button>}</div>
   </div>
   <div className={reserve?'cast extraCast':'cast'} role="group" aria-label={reserve?'地方及随军人选':'十位初始成员'}>
   {cards.map(a=><button aria-pressed={a.avatar===at} aria-label={a.name+' · '+a.title} onClick={()=>select(s,a.avatar)} key={a.avatar}>
    <img src={picture(s,a.avatar)} alt={a.name}/><span>{reserve?a.name:a.title}</span></button>)}
   </div>
   <div className="leaves">
    <article key={s.key+'-'+at}>
     <figure><img src={picture(s,at)} alt={person.name+'的肖像'}/></figure>
     <div className="record">
      <small>{person.kind==='battle'?<Shield/>:<Feather/>}{reserve?'候选人 · 职务可调整':s.offices[person.office]+'　·　'+(person.kind==='battle'?'战术':'战略')}</small>
      <h2>{person.name}<span>{person.title}</span></h2>
      <p>{person.job}</p><p>{person.voice}{person.bio&&person.bio.slice(person.bio.indexOf('习惯'))}</p>
      <details><summary>绘画提示词</summary><p>{prompt}</p></details>
      <CopyText text={prompt} label="复制肖像提示词"/>
     </div>
    </article>
    <section className="custom" key={s.key}>
     <h3><Crest mini kit={s}/>{tone.meet}</h3>
     <p>称你为「{s.leader}」。{s.voice}</p><p className="priority">关切　{s.priority}</p>
     <h4>交给{s.posts[0]}的第一件事</h4>
     <p>{ask}</p>
     <CopyText text={'@秘书 '+ask} label="复制组阁委托"/>
    </section>
   </div>
   <footer><div>{reserve?'候选人像供秘书提名和角色卡选择。未任命时不参加会议。':regimeHint({race})}</div>称谓、人物和组织为角色扮演模板，可在议会中修改。预览不会改变存档或使用模型额度。</footer>
  </div>
 </main></div>
}
createRoot(document.getElementById('root')!).render(<Gallery/>)
