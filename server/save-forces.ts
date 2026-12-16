import {loc} from './paths.ts'
import {measuredStrength,unitMeasure} from './unit-counts.ts'
import type {Item,esf} from './esf.ts'
import type {Campaign,Force} from '../shared/model.ts'
import type {Camp,Regiment} from '../shared/forces.ts'

type Reader=ReturnType<typeof esf>
const small=(n:unknown,max:number):n is number=>typeof n==='number'&&Number.isInteger(n)&&n>=0&&n<=max

// A FIELD army has its own roster. The settlement garrison and other
// participants in the same battle must never be counted here.
export function unitList(e:Reader,units:Item){
 if(!units.n||units.n>160)return
 const list:Regiment[]=[]
 try{
   for(const [slot,row] of e.parts(units).entries()){
     const unit=e.child(row,'UNIT')
     if(!unit)return
     const data=e.parts(unit)
     if(data[1]?.key!=='UNIT_RECORD_KEY'||data[2]?.key!=='UNIT_HISTORY'||data[3]?.key!=='COMMANDER_DETAILS')return
     const key=e.parts(data[1])[0]?.v
     if(typeof key!=='string'||!/^[-\w]{1,220}$/.test(key))return
     const def=unitMeasure(key),land=def?.land||key
     const title=loc(land,'unit'),xp=data[8]?.v,hero=data[6]?.v
     list.push({slot,key,vehicle:def?.vehicles?true:undefined,name:title===land?loc(key,'unit'):title,
       rank:small(xp,9)?xp:undefined,hero:small(hero,2147483647)?hero>0:undefined,
       ...measuredStrength(def,data[4]?.v,data[5]?.v)})
   }
   if(list.length===units.n)return list
 }catch{/* Keep force-level information for incompatible records. */}
}
export function emptyQueue(e:Reader,faction:Item){
 try{return e.child(faction,'RECRUITMENT_MANAGER','RECRUITMENT_ITEM_ARRAY')?.n===0?0:undefined}
 catch{return undefined}
}
// The save's horde development fields do not identify which number is an
// accumulated point. Preserve only confirmed slots and their built records.
export function savedCamp(e:Reader,force:Item):Camp|undefined{
 try{
   const arr=e.child(force,'MILITARY_FORCE_HORDE_DETAILS','MILITARY_FORCE_SLOT_MANAGER','SLOT_BLOCK')
   if(!arr||!arr.n||!small(arr.n,60))return
   const sites=e.parts(arr),buildings:string[]=[]
   if(sites.length!==arr.n)return
   for(const row of sites){
      const manager=e.child(row,'MILITARY_FORCE_SLOT','MILITARY_FORCE_BUILDING_MANAGER')
      if(!manager)return
      const building=e.child(manager,'BUILDING_BASE')
      if(!building)continue
      const key=e.parts(building)[1]?.v
      if(typeof key!=='string'||!/^[\w-]{1,179}$/.test(key))return
      const name=loc(key,'building')
      buildings.push(name===key?'名称未核实':name)
   }
   return {slots:sites.length,buildings}
 }catch{return}
}
export function rosterFor(army:Force,people:Campaign['savedLords']){
 const p=people?.find(p=>p.force===army.key&&p.character===army.character)
 if(!army.staff||!p)return
 army.staff.name=p.name;army.staff.rank=p.rank;army.staff.points=p.training?.points
}
// A matching same-turn bookmark can confirm upkeep, readiness and precise
// unit health. Never import actionable choices, recruitment offers or a
// pending command. Even a correct id cannot override a conflicting roster.
export function supplementArmy(next:Campaign,src?:Campaign){
 if(!src||next.source!=='save'||src.source!=='live'||next.multi||src.multi||src.faction!==next.faction||
    src.turn!==next.turn||src.gold!==next.gold||src.towns.length!==next.towns.length||!next.towns.every(t=>src.towns.some(u=>u.key===t.key)))return
 for(const a of next.armies){
   if(!a.snapshot||!a.character||!a.staff?.soldiers.length)continue
   const ref=src.armies.find(r=>!r.snapshot&&r.character===a.character&&r.key===a.key&&r.count===a.count)
   const s=ref?.staff
   if(!ref||!s||s.soldiers.length!==a.count||a.staff.soldiers.length!==a.count)continue
   const matches=a.staff.soldiers.map(x=>s.soldiers.find(u=>u.slot===x.slot&&u.key===x.key))
   if(!matches.every((u,i)=>u&&(u.entities==null||a.staff!.soldiers[i].entities==null||a.staff!.soldiers[i].entities===u.entities)&&
     (u.max==null||a.staff!.soldiers[i].max==null||a.staff!.soldiers[i].max===u.max)))continue
   if(!a.region)a.region=ref.region
   if(!a.general)a.general=ref.general
   const roster=a.staff
   roster.rank??=s.rank
   if(s.preview===false)roster.points??=s.points
   roster.name??=s.name;roster.health=s.health;roster.upkeep=s.upkeep
   roster.pending=s.pending??roster.pending
   roster.horde??=s.horde
   if(s.camp&&s.horde){
      const {projects,queue,camped,...fixed}=s.camp
      if(!roster.camp)roster.camp=fixed
      else if(roster.camp.slots===fixed.slots&&JSON.stringify(roster.camp.buildings)===JSON.stringify(fixed.buildings))
          roster.camp={...fixed,...roster.camp}
   }
   roster.choices=s.choices.filter(x=>x.active&&!s.planning).map(x=>({...x,allowed:false}))
   roster.soldiers=roster.soldiers.map((x,i)=>{
     const seen=matches[i]!
     return {...x,health:seen.health??x.health,upkeep:seen.upkeep,hero:seen.hero??x.hero,entities:seen.entities??x.entities,max:seen.max??x.max,
       rank:seen.rank??x.rank,next:seen.next,attrition:seen.attrition}
   })
 }
}
