import {happenings,type LordRead,type LordSheet,type LifeEvent} from '../shared/legends.ts'
import type {Campaign,Live} from '../shared/model.ts'
import {loc} from './paths.ts'
import {dossier} from './lord-voices.ts'
import type {esf,Item} from './esf.ts'

const code=(v:string)=>!!v&&/^[a-zA-Z][\w-]{1,178}$/.test(v)
const number=(v:unknown)=>/^[1-9]\d{0,9}$/.test(String(v))&&Number(v)<2147483647
const plain=(v:string)=>!v||v==='-'?'':v.replace(/\[\[.*?\]\]|\{\{.+?\}\}/g,'').replace(/\s+/g,' ').trim().slice(0,76)
const bool=(v:string)=>v==='1'?true:v==='0'?false:undefined
const general=(k:string,title='',unique=false)=>{
 const label=loc(k,'subtype')
 if(/hero|英雄|事务官|champion|colonel/i.test(title))return false
 if(label===k&&dossier(k)||/^(传奇领主|傳奇領主|legendary lord)$/i.test(label)||/^(传奇领主|傳奇領主|legendary lord)$/i.test(plain(title)))return true
 // Modded named generals may be absent from the local language pack.
 return unique&&label===k
}
const startingSkill=(key:string,visible='')=>{
 const name=plain(visible)
 if(name&&!/^wh[23]?_/.test(name))return name
 if(!code(key))return
 const v=plain(loc(key,'skill'))
 return v&&v!==key?v:undefined
}
const poolName=(first:string,last:string)=>{
 const name=(v:string)=>{
   if(!v||v==='-')return ''
   if(!/^names_name_\d+$/.test(v))return /^[\p{Script=Han}·\p{Zs}]{2,50}$/u.test(v)?plain(v):''
   const key=v.slice(11),n=plain(loc(key,'name'))
   return n!==key?n:''
 }
 const start=name(first)
 return start?[start,name(last)].filter(Boolean).join('·').slice(0,76):''
}
export function readLords(l:Live,rows:string[][]):LordSheet|undefined{
 const stamps=rows.filter(x=>x[0]==='LORDS')
 if(l.kind!=='campaign'||!l.active||stamps.length!==1||stamps[0][2]!==l.faction||stamps[0][3]!==String(l.turn)||rows.length>1300)return
 const sheet:LordSheet={complete:stamps[0][1]==='ok',events:[],members:[]}
 const seen=new Set<string>(),ids=new Set<string>()
 for(const [tag,id,family,key,raw,rank,unique,leader,wounded,limbo,title,origin,skill,visible] of rows){
   if(tag!=='LORD')continue
   const name=plain(raw)
   if(!number(id)||!number(family)||!code(key)||!name||seen.has(family)||ids.has(id)){sheet.complete=false;continue}
   seen.add(family);ids.add(id)
   if(!general(key,title,unique==='1'))continue
   const f=l.armies?.find(a=>a.character===id)
   const state=wounded==='1'?'wounded':limbo==='1'?'reserve':f?'army':'present'
   const aspect=rows.find(q=>q[0]==='ASPECTS'&&q[1]===id)
   const traits=aspect?.[2]?.split('|').map(plain).filter(Boolean)
   sheet.members.push({subtype:key,character:id,family,name,leader:bool(leader),rank:number(rank)&&+rank<=300?+rank:f?.staff?.rank,
     state,force:state==='army'?f?.key:undefined,former:code(origin)&&origin!==l.faction?origin:undefined,
     background:startingSkill(skill,visible),traits:traits?[...new Set(traits)].slice(0,64):undefined,traitsComplete:bool(aspect?.[3]||'-')})
 }
 const refs=new Set<string>()
 for(const [t,id,turn,type,subtype,family,former,extra,origin,skill,owner,army] of rows){
   if(t!=='LIFE'||!id?.startsWith(l.session+'-l-')||!number(id.slice(l.session.length+3))||!number(turn)||+turn>l.turn||
      !(happenings as readonly string[]).includes(type)||refs.has(id))continue
   if(type==='union'&&(!code(former)||former===l.faction||extra!==l.faction))continue
   if(type!=='union'&&(!code(subtype)||!number(family)))continue
   if((type==='skill'||type==='ancillary')&&!code(former))continue
   if(type==='skill'&&/_scaling$/.test(former))continue
   refs.add(id)
   if(type==='pool'&&owner&&owner!=='-'&&owner!==l.faction)continue
   const name=type==='pool'&&general(subtype)?poolName(former,extra):''
   const candidate:LordRead|undefined=name?{family,subtype,name,state:'reserve',former:code(origin)&&origin!==l.faction?origin:undefined,background:startingSkill(skill)}:undefined
   sheet.events.push({id,candidate,poolOwner:candidate&&owner===l.faction?owner:undefined,turn:+turn,type:type as LifeEvent['type'],subtype:code(subtype)?subtype:undefined,family:number(family)?family:undefined,
     force:(type==='win'||type==='loss')&&number(army)?army:undefined,
     detail:type==='skill'||type==='ancillary'?former:undefined,former:type==='union'?former:undefined,character:type!=='pool'&&number(extra)?extra:undefined})
 }
 return sheet
}

// CAMPAIGN_SKILLS stores ranks gained (0 at rank 1) and unspent
// points separately. Never infer either from experience or skill count.
// Skip unrecognised layouts and internal scaling entries, not the person.
export function saveTraining(fields:unknown[],rows:unknown[][],label=(key:string)=>startingSkill(key)):Pick<LordRead,'rank'|'training'|'background'>{
 const [tree,,points,gained,xp]=fields
 const valid=(x:unknown,max:number):x is number=>typeof x==='number'&&Number.isInteger(x)&&x>=0&&x<=max
 if(fields.length!==5||typeof tree!=='string'||!code(tree)||!tree.includes('skill_node_set')||
   !valid(gained,299)||!valid(points,500)||!valid(xp,2147483647)||rows.length>512)return {}
 const innate=new Set<string>(),known=new Map<string,number>()
 for(const [key,level] of rows){
   if(typeof key!=='string'||!code(key)||!valid(level,60)||!level||/_scaling$/.test(key))continue
   const name=label(key)
   if(!name)continue
   if(/_skill_innate_/.test(key))innate.add(name)
   else known.set(name,Math.max(known.get(name)||0,level))
 }
 return {rank:gained+1,training:{points,learned:[...known].map(([name,level])=>({name,level}))},
   background:innate.size===1?[...innate][0]:undefined}
}
function trainingAt(e:ReturnType<typeof esf>,details:Item){
 try{
   const skills=e.child(details,'CAMPAIGN_SKILLS')
   if(!skills)return {}
   const fields=e.parts(skills),block=fields[5]
   if(fields.length!==6||block?.key!=='CAMPAIGN_SKILLS_BLOCK'||block.n==null||block.n>512)return {}
   const rows=e.parts(block).map(row=>e.parts(row).map(i=>i.v))
   return saveTraining(fields.slice(0,5).map(i=>i.v),rows)
 }catch{return {}}
}

// A save is a historical snapshot. Require the player character, the family
// member, and the owner in the details record to agree, then join by CQI.
// Never scan names to decide who is a lord. Empty pools do not imply a death.
export function savedLords(e:ReturnType<typeof esf>,w:Item,player:Item,data:Partial<Campaign>){
 if(data.multi||!data.faction)return
 const familyTree=e.child(w,'FAMILY_TREE'),actors=e.child(player,'CHARACTER_ARRAY')
 if(!familyTree||!actors)return
 const tree=e.parts(familyTree),out:LordRead[]=[]
 // Only the ordinary player-owned general pool counts. In a POOL_ENTRY the
 // first value is the pool slot id. The second is the family member id.
 // Neither unlocked options nor foreign agent databases grant membership.
 const own:{fm:number,id?:string,force?:string}[]=[]
 for(const row of e.parts(actors)){
   const ch=e.child(row,'CHARACTER')
   if(!ch)continue
   const q=e.parts(ch),id=q[1]?.v,fm=q[3]?.v
   if(q[2]?.v!=='general'||typeof fm!=='number'||!number(fm)||!number(id))continue
   own.push({fm,id:String(id),force:String(q[4]?.v)})
 }
 try{
    const block=e.child(player,'CHARACTER_RECRUITMENT_POOL_MANAGER','CHARACTER_RECRUITMENT_POOL_BLOCK')
    const group=block&&e.parts(block).find(row=>e.parts(row)[0]?.v==='general')
    const pool=group&&e.child(group,'CHARACTER_RECRUITMENT_POOL','CHARACTER_RECRUITMENT_POOL_BLOCK')
    if(pool&&pool.n&&pool.n<=600)for(const entry of e.parts(pool)){
      const row=e.child(entry,'CHARACTER_POOL_ENTRY')
      if(!row)continue
      const parts=e.parts(row),fm=parts[1]?.v
      if(parts.length!==6||typeof fm!=='number'||!number(fm)||!number(parts[0]?.v)||parts[2]?.v!==1||own.some(q=>q.fm===fm))continue
      own.push({fm})
    }
 }catch{/* A different pool schema never weakens checks on map characters. */}
 for(const {fm,id,force} of own){
   const hasId=(x:Item)=>x?.key==='FAMILY_MEMBER'&&e.parts(x)[0]?.v===fm
   const rel=hasId(tree[fm])?tree[fm]:tree.find(hasId)
   if(!rel||e.parts(rel)[1]?.v!==data.faction)continue
   const d=e.child(rel,'CHARACTER_DETAILS'),names=e.child(d,'CHARACTER_NAME','CHARACTER_NAME_ELEMENT')
   if(!d||!names)continue
   const details=e.parts(d),subtype=details[13]?.v
   if(details[3]?.v!==data.faction||details[12]?.v!=='general'||typeof subtype!=='string'||!code(subtype)||!general(subtype))continue
   const parts=new Map<string,string>()
   for(const item of e.parts(names)){
     const field=e.parts(item)[1]?.v,token=e.child(item,'CAMPAIGN_LOCALISATION')
     if(!token||typeof field!=='string'||!['forename','family_name'].includes(field))continue
     const label=e.parts(token)[0]?.v
     if(typeof label!=='string'||!/^names_name_\d+$/.test(label))continue
     const key=label.slice(11),v=plain(loc(key,'name'))
     if(v&&v!==key)parts.set(field,v)
   }
   const name=[parts.get('forename'),parts.get('family_name')].filter(Boolean).join('·').slice(0,76)
   if(!name||out.some(x=>x.family===String(fm)))continue
   if(!id&&out.some(x=>x.subtype===subtype))continue
   const f=id?data.armies?.find(a=>a.key===force&&a.character===id):undefined
   if(f)f.general=name
   out.push({subtype,family:String(fm),character:id,name,state:!id?'reserve':f?'army':'present',force:f?.key,...trainingAt(e,d)})
 }
 if(out.length)data.savedLords=out
}
