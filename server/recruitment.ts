import {records,readTables} from './db-records.ts'

// The install's unit/building junction and military permissions give a
// candidate set only. The live script asks the selected force's model for
// eligibility without opening any panel, including when nothing is selected.
export function recruitmentCatalog(root:string){
 const required=['factions','units_to_groupings_military_permissions','building_units_allowed','main_units']
 const tables=readTables(root,required)
 if(!tables||tables.size!==required.length)throw Error('招募候选表不全')
 const rows=(name:string,version:number,format:string)=>{
    let index=0
    const rows=records(tables.get(name)!,version,format,row=>[String(index++),row])
    if(!rows.size)throw Error('版本未知 '+name)
    return rows.values()
 }
 const code=(s:unknown):s is string=>typeof s==='string'&&/^[a-zA-Z][\w-]{1,164}$/.test(s)
 const units=new Set<string>(),viaBuildings=new Set<string>(),noFee=new Map<string,number>()
 for(const row of rows('main_units',7,'?isibsiii?iiiisi??ibssibs?b?ffbsbsibbibb?fbib')){
   if(row[4]||row[44]||!code(row[14]))continue
   units.add(row[14])
   // v7 fields 13/15/34 are campaign recruitment, upkeep and food cost.
   // The active Beastmen card still returns field 8 (multiplayer cost)
   // from CcoMainUnitRecord.Cost. Require the same record in both sources.
   if(row[14].includes('_bst_')&&row[13]===0&&row[15]===0&&row[34]===0&&typeof row[8]==='number'&&Number.isSafeInteger(row[8])&&row[8]>0)
      noFee.set(row[14],row[8])
 }
 for(const [,unit] of rows('building_units_allowed',4,'ssiii?b')){
    if(code(unit)&&units.has(unit))viaBuildings.add(unit)
 }
 const pools=new Map<string,Set<string>>()
 for(const [unit,group] of rows('units_to_groupings_military_permissions',0,'ss')){
    if(!code(unit)||!code(group)||!viaBuildings.has(unit))continue
    const set=pools.get(group)||new Set<string>()
    set.add(unit);pools.set(group,set)
 }
 const factions=new Map<string,string>()
 // Factions v6. The 64-bit database index occupies two four-byte fields.
 for(const row of rows('factions',6,'siissss?bsfffffffffffffffffffffs?sssfffsss???bsss?sbiiiiiiibss')){
   const key=row[0],group=row[31]
   if(code(key)&&code(group)&&pools.has(group))factions.set(key,group)
 }
 // The game side reads a bounded, data-only sidecar. Distributing the mod
 // does not redistribute an extraction of the author's game database.
 const lines=['CCROSTER1']
 for(const [k,g] of factions)lines.push(['F',k,g].join('\t'))
 for(const [g,items] of pools)lines.push(['G',g,[...items].sort().join(',')].join('\t'))
 for(const [k,v] of noFee)if(viaBuildings.has(k))lines.push(['B',k,v].join('\t'))
 const data=lines.join('\n')+'\nEND\n'
 if(data.length>500000)throw Error('兵源目录异常')
 return {pools,factions,data}

}
