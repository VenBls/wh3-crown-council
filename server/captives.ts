import {readTables,records} from './db-records.ts'

// Native post-battle buttons may all share the same three IDs. The meaning
// depends on the winning faction, its adversary, the commander and the map.
// Only resolve a generic ID if every possible matching entry agrees.
export type CaptiveContext={
 local:string,enemy:string,culture?:string,enemyCulture?:string,settlement?:boolean,campaign?:string,subtype?:string
}
type Clause=[keyof CaptiveContext,string|boolean]
export type CaptiveOption={button:string,action:string,label?:string,groups:(Clause[]|undefined)[]}
const prefix='campaign_group_member_criteria_'

export function readCaptives(root:string,labels:Map<string,string>){
 const tables=readTables(root,['campaign_group_members','campaign_post_battle_captive_options'],/^campaign_group_member_criteria_/)
 const read=(name:string,version:number,format:string)=>{
    const bytes=tables?.get(name)
    if(!bytes)throw Error('缺少战后选项表')
    let index=0
    const rows=records(bytes,version,format,row=>[String(index++),row])
    if(!rows.size)throw Error('未识别的战后选项表')
    return rows.values()
 }
 const entries:CaptiveOption[]=[],groups=new Map<string,CaptiveOption[]>()
 for(const [id,,action,key] of read('campaign_post_battle_captive_options',6,'siss?is??iiii?')){
   if(typeof key!=='string'||typeof action!=='string'||!/^wh\w{2,136}$/.test(key)||!/^(release|enslave|kill)$/.test(action))continue
   const name=labels.get('campaign_post_battle_captive_options_onscreen_name_'+id)
   const item:CaptiveOption={button:action+key,action,label:name&&!name.includes('{{')?name:undefined,groups:[]}
   entries.push(item)
   const items=groups.get(key)||[]
   items.push(item);groups.set(key,items)
 }
 const members=new Map<string,Clip>()
 type Clip={items:CaptiveOption[],checks:Clause[],unsupported?:boolean}
 for(const [group,id] of read('campaign_group_members',1,'ssf')){
    const items=groups.get(String(group))
    if(!items)continue
    if(members.has(String(id)))throw Error('重复战后条件')
    members.set(String(id),{items,checks:[]})
 }
 const recognized=new Set<string>()
 for(const [key,version,format] of [['cultures',1,'sss'],['factions',1,'sss'],['booleans',0,'ssb'],['agent_subtypes',0,'ss'],['campaigns',0,'ss']] as const){
   recognized.add(prefix+key)
   for(const [value,id,context] of read(prefix+key,version,format)){
     const member=members.get(String(id))
     if(!member)continue
     if(key==='booleans'){
       if(value==='INVOLVES_SETTLEMENT'&&typeof context==='boolean')member.checks.push(['settlement',context])
       else member.unsupported=true
     }else if(typeof value!=='string'||!value)member.unsupported=true
     else if(key==='agent_subtypes')member.checks.push(['subtype',value])
     else if(key==='campaigns')member.checks.push(['campaign',value])
     else if(context==='ACTOR'||context==='ORIGINATOR'){
       const origin=context==='ORIGINATOR'
       member.checks.push([key==='cultures'?origin?'culture':'enemyCulture':origin?'local':'enemy',value])
     }else member.unsupported=true
   }
 }
 // Guard against future patches adding a criterion that we don't understand.
 const rest=[...tables||[]].filter(([t])=>t.startsWith(prefix)&&!recognized.has(t))
 for(const [id,m] of members){
    const name=Buffer.from(id,'utf8')
    const bytes=Buffer.alloc(2+name.length)
    bytes.writeUInt16LE(name.length);name.copy(bytes,2)
    if(!m.checks.length||rest.some(([,buf])=>buf.includes(bytes)))m.unsupported=true
    for(const item of m.items)item.groups.push(m.unsupported?undefined:m.checks)
 }
 return entries
}

export function captiveName(entries:CaptiveOption[],button:string,facts:CaptiveContext,label='',tooltip=''){
 const action=/^button_captive_option_(release|kill|enslave)$/.exec(button)?.[1]
 const single=(options:CaptiveOption[])=>{
    const names=new Set(options.map(o=>o.label))
    return names.size===1?options[0]?.label:undefined
 }
 if(!action)return single(entries.filter(t=>t.button===button))
 const options=entries.filter(o=>o.action===action)
 const plain=(s:string)=>s.replace(/\[\[.*?\]\]/g,'').trim()
 const native=[label,tooltip].filter(t=>t&&t!=='-').map(t=>plain(t).split(/\\n|\r?\n/)[0]?.trim())
 const visible=options.filter(o=>o.label&&native.includes(plain(o.label)))
 if(visible.length)return single(visible)
 if(label&&label!=='-'||tooltip&&tooltip!=='-')return
 if(!facts.culture){
    // Legacy bridges supplied no campaign context for this confirmed matchup.
    if(facts.local==='wh2_main_hef_eataine'&&facts.enemy==='wh2_main_def_cult_of_excess')
        return single(options.filter(o=>o.button===action+'wh2_main_captive_option_'+action+'_high_elves'))
    return
 }
 let verified=false
 const possible=options.filter(item=>!item.groups.length||item.groups.some(checks=>{
    if(!checks)return true
    if(checks.some(([k,v])=>facts[k]!=null&&facts[k]!==v))return false
    if(checks.every(([k,v])=>facts[k]===v))verified=true
    return true
 }))
 if(verified)return single(possible)
}
