import {useState} from 'react'
import {Check,ChevronLeft,ChevronRight} from 'lucide-react'
import {artwork,realm,sheets,regime,regimeNames} from '../shared/realms'
import {Crest,palette} from './crest'

// Previewing a template never changes the current campaign.
export function RealmSelect({initial}:{initial:string}){
 const [race,choose]=useState(initial)
 const kit=realm(race)
 const at=sheets.indexOf(kit)
 const step=(n:number)=>choose(sheets[((at<0?0:at)+sheets.length+n)%sheets.length].race)
 return <section className="atlas" aria-label="种族图鉴" style={palette(kit)} data-race={kit.key}>
  <div className="atlasLine"><h3>种族与议会</h3>
  <div className="grow"/><a className="atlasLink" href={'/atlas.html#'+kit.key} target="_blank" rel="noreferrer">查看人物 ↗</a><small>{at<0?'自定义':at+1+' / '+sheets.length}</small>
  <button type="button" aria-label="上一种族" onClick={()=>step(-1)}><ChevronLeft/></button>
  <button type="button" aria-label="下一种族" onClick={()=>step(1)}><ChevronRight/></button></div>
  <div className="atlasHero" style={{backgroundImage:'linear-gradient(90deg, #070a12ef, #0b10167d 45%,#08101c0a),url('+artwork(kit)+')'}}>
   <Crest kit={kit}/><div><small>{race||'自定义'}　·　{regimeNames[regime({race})]}</small>
    <h2>{kit.assembly}</h2><span>{kit.registry}</span></div>
  </div>
  <div className="atlasStaff">{kit.names.map((name,i)=>
   <div key={i} title={name+' · '+kit.posts[i]}><img alt={name} src={artwork(kit,i)}/><span>{kit.posts[i]}</span></div>)}</div>
  <blockquote>{kit.names[0]}　「{kit.greeting}」</blockquote>
  <div className="atlasList">{sheets.map(s=>
   <button type="button" aria-label={s.race} key={s.key} aria-pressed={kit.key===s.key} onClick={()=>choose(s.race)}
    style={{backgroundImage:'linear-gradient(0deg,#040912eb 1%,#0407120d 90%),url('+artwork(s)+')'}}>
    {kit.key===s.key&&<Check/>}<span>{s.race}</span></button>)}
  </div>
  <label>种族<input name="race" required maxLength={80} value={race} onChange={e=>choose(e.target.value)} placeholder="选择上方模板或输入自定义种族"/></label>
  <small>模板中的议会、职衔和人物为角色扮演设定。建立后可以修改，预览不影响当前战役。</small>
 </section>
}
