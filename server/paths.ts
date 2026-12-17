import path from 'node:path'
import {loreKey} from './lore-sources.ts'
import {discoverGame} from './installation.ts'
import {readCaptives,captiveName,type CaptiveOption,type CaptiveContext} from './captives.ts'
import {existsSync,readFileSync} from 'node:fs'
import {zstdDecompressSync} from 'node:zlib'
export const root=path.resolve(import.meta.dirname,'..')
export const storeDir=path.resolve(process.env.COUNCIL_HOME||path.join(root,'.local','council'))
export const gameDir=discoverGame()
export const whData=path.resolve(process.env.WH3_SAVES||path.join(process.env.APPDATA||'.','The Creative Assembly','Warhammer3'))
let cache:Map<string,string>|undefined
// Culture variants concatenate a culture key directly to the building key.
// Use the short name only if all known variants have the same translation.
const buildingLabels=new Map<string,string>()
export function labels(){
 if(cache)return cache
 cache=new Map()
 const file=path.join(gameDir,'data','local_cn.pack')
 if(!existsSync(file))return cache
 try{
  const b=readFileSync(file)
  if(b.toString('ascii',0,4)!=='PFH5')return cache
  let i=28+b.readUInt32LE(12),offset=i+b.readUInt32LE(20)
  for(let n=0;n<b.readUInt32LE(16);n++){
   const size=b.readUInt32LE(i),end=b.indexOf(0,i+5)
   const key=b.toString('utf8',i+5,end)
   if(key.endsWith('.loc')){
    const raw=b.subarray(offset,offset+size)
    const data=b[i+4]?zstdDecompressSync(raw.subarray(4),{maxOutputLength:110000000}):raw
    let pos=14
    function read(){const len=data.readUInt16LE(pos)*2;pos+=2+len;return data.toString('utf16le',pos-len,pos)}
    for(let a=0;a<data.readUInt32LE(10);a++){const k=read(),v=read();pos++;if(/^(ancillaries_onscreen_name_|agent_subtypes_onscreen_name_override_|character_skills_localised_name_|regions_onscreen|factions_screen|land_units_onscreen|provinces_onscreen|main_units_onscreen|buildings_onscreen|technologies_onscreen|building_culture_variants_name|provincial_initiative_records_localised_name|names_name_|pooled_resources_display_name|technology_nodes_onscreen|battle_set_pieces_localised_name|campaign_post_battle_captive_options_onscreen_name_)/.test(k)||loreKey(k))cache.set(k,v)}
   }
   i=end+1;offset+=size
  }
 }catch{/* A modded or missing language pack does not prevent importing a save. */}
 for(const [key,label] of cache){
   const m=/^building_culture_variants_name_(.+?)wh[23]?_(?:main|dlc\d+|twa\d+|pro\d+)_\w+$/.exec(key)
   if(!m||!label)continue
   const old=buildingLabels.get(m[1])
   buildingLabels.set(m[1],old===undefined||old===label?label:'')
 }
 return cache
}
export function loc(k:string,type:'faction'|'region'|'unit'|'province'|'building'|'edict'|'name'|'tech'|'quest'|'subtype'|'skill'|'leader'|'ancillary'|'resource'){
 const prefix={resource:'pooled_resources_display_name_',ancillary:'ancillaries_onscreen_name_',subtype:'agent_subtypes_onscreen_name_override_',skill:'character_skills_localised_name_',leader:'frontend_faction_leaders_frontend_description_',region:'regions_onscreen_',unit:'land_units_onscreen_name_',faction:'factions_screen_name_',province:'provinces_onscreen_',building:'building_culture_variants_name_',edict:'provincial_initiative_records_localised_name_',name:'names_name_',tech:'technologies_onscreen_name_',quest:'battle_set_pieces_localised_name_'}
 const table=labels()
 let v=table.get(prefix[type]+k)
 for(let i=0;v&&i<5;i++){
   const link=/^\{\{tr:([\w-]+)\}\}$/.exec(v)
   if(!link)break
   v=table.get(link[1])
 }
 return v||(type==='building'&&buildingLabels.get(k))||k
}


let postNames:CaptiveOption[]|undefined
export function prizeName(button:string,local='',enemy='',label='',tooltip='',scope:Partial<Omit<CaptiveContext,'local'|'enemy'>>={}){
 if(!postNames){
   try{postNames=readCaptives(gameDir,labels())}catch{postNames=[]}
 }
 return captiveName(postNames,button,{...scope,local,enemy},label,tooltip)
}

let geo:Map<string,{key:string,major:boolean,size:number,neighbours:string[]}>|undefined
// Read only the vanilla geographical junctions. Never infer faction ownership from this table.
export function regionMeta(region:string){
 if(!geo){
   geo=new Map()
   try{
    const b=readFileSync(path.join(gameDir,'data','db.pack'))
    if(b.toString('ascii',0,4)!=='PFH5')return
    let i=28+b.readUInt32LE(12),offset=i+b.readUInt32LE(20)
    for(let n=0;n<b.readUInt32LE(16);n++){
     const size=b.readUInt32LE(i),end=b.indexOf(0,i+5)
     if(b.toString('utf8',i+5,end).replaceAll('\\','/')==='db/region_to_province_junctions_tables/data__'){
       const raw=b.subarray(offset,offset+size)
       const data=b[i+4]?zstdDecompressSync(raw.subarray(4),{maxOutputLength:4*1024*1024}):raw
       const group=new Map<string,string[]>()
       for(let j=0;j<data.length-12;j++){
         const len=data.readUInt16LE(j),stop=j+2+len
         if(len<3||len>180||stop+4>=data.length)continue
         const key=data.toString('latin1',j+2,stop)
         if(!/^[\w-]+_province_[\w-]+$/.test(key))continue
         const last=stop+2+data.readUInt16LE(stop),id=data.toString('latin1',stop+2,last)
         if(!/^[\w-]+_region_[\w-]+$/.test(id)||data[last]>1||last>=data.length)continue
         const neighbours=group.get(key)||[];neighbours.push(id);group.set(key,neighbours)
         geo.set(id,{key,major:data[last]===1,size:0,neighbours})
         j=last
       }
       for(const v of geo.values())v.size=v.neighbours.length
       break
     }
     i=end+1;offset+=size
    }
   }catch{/* Static map unavailable for custom campaigns. */}
 }
 return geo.get(region)
}
export function geography(k:string,province?:string){
 const m=regionMeta(k)
 if(!m||province&&m.key!==province)return {province:province?loc(province,'province'):undefined}
 return {province:loc(m.key,'province'),major:m.major,provinceSize:m.size,provinceMembers:m.neighbours.map(key=>loc(key,'region'))}
}
export function corruptionLabel(values:Record<string,number>){
 const keys:Record<string,string>={skaven:'鼠人',nurgle:'纳垢',tzeentch:'奸奇',vampiric:'吸血鬼',chaos:'混沌',slaanesh:'色孽',khorne:'恐虐'}
 const rows=Object.entries(values).filter(([k,v])=>keys[k]&&v>=0&&v<=100)
 return rows.length?rows.filter(([,v])=>v).map(([k,v])=>keys[k]+' '+v).join(' · ')||(rows.length===7?'无':'未检出'):undefined
}
