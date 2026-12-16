import {records,readTables} from './db-records.ts'
import {gameDir} from './paths.ts'

// Read only the keys and count semantics from this install. main_units v7 and
// land_units v54 layouts were checked against RPFM schema_wh3.ron and local
// WH3 saves. Never treat an HP pool or the crew of a chariot as its models.
export type UnitMeasure={hitpoints:boolean,men:number,land:string,vehicles?:number,crew?:boolean}
let cache:Map<string,UnitMeasure>|undefined

export function readVehicles(buf:Buffer){
 return records<number>(buf,54,'isisisss?siiii?is?issss??bff?iiisssf?iiiiiiiisbbbbsss???ffbb',row=>{
   const key=row[7],art=row[24],count=row[41]
   if(typeof key!=='string'||!key||row[5]!=='chariot'||!art||typeof count!=='number'||count<1||count>160)return
   return [key,count]
 })
}
export function readMeasures(buf:Buffer,vehicles?:Map<string,number>){
 return records<UnitMeasure>(buf,7,'?isibsiii?iiiisi??ibssibs?b?ffbsbsibbibb?fbib',row=>{
   const land=row[5],men=row[6],key=row[14],hitpoints=row[26]
   if(row[4]||typeof land!=='string'||!land||typeof key!=='string'||!key||typeof men!=='number'||men<1||typeof hitpoints!=='boolean')return
   const n=vehicles?.get(land)
   if(n)return [key,{land,men,hitpoints,vehicles:n}]
   if(row[2]==='chariot'||row[2]==='warmachine')return [key,{land,men,hitpoints,crew:true}]
   return [key,{land,men,hitpoints}]
 })
}

function installedMeasures(){
 const tables=readTables(gameDir,['main_units','land_units'])
 const main=tables?.get('main_units'),land=tables?.get('land_units')
 if(main)return readMeasures(main,land?readVehicles(land):undefined)
}
export function unitMeasure(key:string){
 if(!cache){
    cache=new Map()
    try{cache=installedMeasures()||cache}catch{/* Roster will still contain unit names. */}
 }
 return cache.get(key)
}

export function measuredStrength(def:UnitMeasure|undefined,current:unknown,maximum:unknown){
 if(!def||typeof current!=='number'||typeof maximum!=='number'||!Number.isInteger(current)||!Number.isInteger(maximum)||
    maximum<=0||current<0||current>maximum)return {}
 if(def.hitpoints){
    const health=Math.round(100*current/maximum)
    return def.men===1?{entities:current?1:0,max:1,health}:{health}
 }
 if(maximum>def.men||maximum<Math.max(1,Math.floor(def.men/4)))return {}
 if(def.vehicles){
   // UNIT counts crew. Only convert when intact vehicles are recoverable,
   // including a smaller unit scale. Never round partial crew to a new vehicle.
   const ratio=def.men/def.vehicles
   if(!Number.isInteger(ratio)||ratio<1||maximum%ratio||current%ratio)return {}
   return {entities:current/ratio,max:maximum/ratio}
 }
 if(def.crew)return {}
 return {entities:current,max:maximum}
}
