import {readdirSync,statSync,existsSync} from 'node:fs'
import {readFile} from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'
import {loc,gameDir,whData,geography,regionMeta,corruptionLabel} from './paths.ts'
import {savedResources} from './resources.ts'
import {unitList,emptyQueue,rosterFor,savedCamp} from './save-forces.ts'
import {savedLords} from './legend-source.ts'
import {esf,type Item} from './esf.ts'
import {raceKeys,mapNames,type SaveRow,type Campaign,type Town,type SaveInfo} from '../shared/model.ts'
export const digest=(b:string|Buffer)=>crypto.createHash('sha256').update(b).digest('hex')
export const maxSave=96*1024*1024
export function raceOf(k:string){return raceKeys[k.split('_').find(x=>Object.hasOwn(raceKeys,x))||'']||'未知种族'}
function dirs(){
 const locations:[string,string][]=[['本地',path.join(whData,'save_games')],['多人',path.join(whData,'save_games_multiplayer')]]
 const steam=path.resolve(gameDir,'../../../userdata')
 if(!process.env.WH3_SAVES&&existsSync(steam)){
   for(const u of readdirSync(steam).filter(s=>/^\d+$/.test(s))){
     const d=path.join(steam,u,'1142710','remote')
     for(const f of ['','save_games','save_games_multiplayer'])locations.push(['Steam 云缓存',path.join(d,f)])
   }
 }
 return locations
}
function files(){
 const items:(SaveRow&{path:string})[]=[]
 for(const [location,dir] of dirs()){
  if(!existsSync(dir))continue
  try{for(const e of readdirSync(dir,{withFileTypes:true})){
    if(!e.isFile()||!/\.save(?:_multiplayer)?$/i.test(e.name))continue
    const p=path.join(dir,e.name),s=statSync(p)
    if(s.size<24)continue
    items.push({key:digest(p+'|'+s.mtimeMs+'|'+s.size),file:e.name,location,path:p,modified:s.mtimeMs,size:s.size})
  }}catch{/* Steam can be renaming an autosave. */}
 }
 return items.sort((a,b)=>b.modified-a.modified)
}
export const scan=()=>files().map(({path:_,...f})=>f)
export async function localSave(key:string){
 const meta=files().find(e=>e.key===key)
 if(!meta||meta.size>maxSave)throw Error('文件已变更或大于 96 MB，请刷新存档目录')
 const b=await readFile(meta.path)
 if(meta.modified!==statSync(meta.path).mtimeMs||b.length!==meta.size)throw Error('正在保存，请稍后再试')
 return decode(b,meta.file)
}
// WH3 9.0.6 stores the two campaign counters in the header. WORLD[1]
// is the world id and SAVE_GAME_HEADER[9] is not the turn either.
export function headerTurn(fields:unknown[]){
 const turn=fields[2],second=fields[3]
 if(typeof turn!=='number'||!Number.isSafeInteger(turn)||turn<1||turn>999999||second!==turn)
    throw Error('无法可靠识别战役回合，未载入该存档')
 return turn
}
export function provinceOrder(fields:unknown[]){
 const v=fields[3]
 return fields[4]===100&&fields[5]===-100&&typeof v==='number'&&Number.isInteger(v)&&Math.abs(v)<=100?v:undefined
}
// Slots are saved individually. An upgrade keeps the standing building in
// BUILDING_BASE until completion. Only recognize the two verified queue shapes.
function queuedWork(e:ReturnType<typeof esf>,manager:Item,fields:Item[],key:string,capacity:number){
 const i=fields[6]?.v
 if(typeof i!=='number'||!Number.isSafeInteger(i)||i<0||i>=capacity||fields[2]?.v!==key+':'+i)return
 const records=e.parts(manager)
 const works=records.filter(x=>x.key==='BUILDING_CONSTRUCTION_ITEM')
 const bases=records.filter(x=>/^BUILDING_CONSTRUCTION_ITEM_(?:UPGRADE|NEW)_BASE$/.test(x.key))
 if(works.length!==1||bases.length!==1)return
 const k=e.parts(bases[0])[0]?.v,job=e.parts(works[0]),turns=job[2]?.v
 if(typeof k!=='string'||!/^\w{1,180}$/.test(k)||job[3]?.key!=='BUILDING_COSTS'||job[4]?.key!=='BUILDING_COSTS')return
 return {key:k,slot:i,name:loc(k,'building'),turns:typeof turns==='number'&&Number.isSafeInteger(turns)&&turns>=0&&turns<1000?turns:undefined}
}
function header(b:Buffer,file:string){
 if(b.length<32||b.length>maxSave)throw Error('存档大小不受支持')
 const outer=esf(b)
 const multi=outer.root.key==='MULTIPLAYER_CAMPAIGN_SAVE_GAME'
 const h=outer.child(outer.root,'SAVE_GAME_HEADER')
 if((!multi&&outer.root.key!=='CAMPAIGN_SAVE_GAME')||!h)throw Error('没有找到战锤 3 战役存档头')
 const fields=outer.parts(h).map(a=>a.v)
 const faction=String(fields[0]||'')
 if(!/^wh\d?_[a-z0-9_]+$/i.test(faction)&&!multi)throw Error('无法确认战锤派系')
 const map=String(fields.find(a=>typeof a==='string'&&/^wh3_main_/.test(a))||fields[12]||'战役')
 const data:Partial<Campaign>={file,digest:digest(b),multi,name:(loc(faction,'faction')!==faction?loc(faction,'faction'):String(fields[7]||file)).slice(0,72),
   map:mapNames[map]||map,race:raceOf(faction),faction,turn:headerTurn(fields),
   version:String(fields.find(s=>typeof s==='string'&&s.includes('Build '))||'').slice(0,80)}
 return {outer,data,fields,faction,multi}
}
// Listing a save must not load its world, create a council or change the
// selected book. Use bounded reads and keep only the small header summaries.
import {checkFile,classify,eligible,prioritize,type BriefBook,type ResumeContext} from './resume.ts'
type MenuInfo=Pick<SaveInfo,'turn'|'race'|'name'|'map'|'season'>&{digest:string,faction:string,multi:boolean}
const summaries=new Map<string,MenuInfo>()
export async function previewSaves(signal:AbortSignal,history:Map<string,BriefBook>,resume?:ResumeContext){
 let probes=0,probeBytes=96*1024*1024
 const rows=files()
 const display:SaveRow[]=[]
 let remaining=256*1024*1024,reads=0
 for(const {path:full,...item} of rows){
   if(signal.aborted)break
   const row:SaveRow=item
   display.push(row)
   let info=summaries.get(item.key)
   if(!info&&item.size<=maxSave&&item.size<=remaining&&reads<25){
     remaining-=item.size;reads++
     try{
       const b=await readFile(full,{signal})
       if(statSync(full).mtimeMs!==item.modified||b.length!==item.size)continue
       const {data,fields,faction,multi}=header(b,item.file)
       info={turn:data.turn!,name:data.name!,map:data.map!,race:data.race!,faction,multi,digest:data.digest!,
         season:typeof fields[4]==='string'&&fields[4].length<=12?fields[4]:undefined}
       if(summaries.size>=500)summaries.delete(summaries.keys().next().value!)
       summaries.set(item.key,info)
     }catch{/* Keep unusual, locked and mid-write files visible without inventing a turn. */}
   }
   if(!info)continue
   const {digest:hash,faction,multi,...fields}=info
   row.info=fields
   let book=history.get(hash)
   if(resume&&eligible(item)){
      const c=resume.campaign
      row.resume=classify(c,info,book)
      row.check=checkFile(c,item.key,hash)
      // Only the explicit Continue action inspects worlds. Ordinary browsing
      // stays header-only. Avoid spending an unbounded time on many autosaves.
      if(!book&&row.resume==='similar'&&c.source==='live'&&probes<3&&item.size<=probeBytes&&!signal.aborted){
         probeBytes-=item.size;probes++
         try{
            const save=await localSave(item.key)
            if(save.token&&!save.warning&&!save.multi&&save.digest===hash&&save.gold!=null){
               const mark=resume.bookmark(save.token)
               if(mark&&mark.turn===save.turn&&mark.faction===save.faction&&mark.gold===save.gold){
                 book=mark;row.resume=classify(c,info,book)
               }
            }
         }catch{/* A locked file is never marked as a match. */}
      }
   }
   if(!multi&&book&&faction===book.faction&&book.turn===info.turn){
     const engagements=book.encounters?.filter(e=>e.stage==='closed'&&(e.mode==='real'||e.mode==='auto'))||[]
     row.info.history=engagements.length?engagements.slice(-2).map(e=>e.mode==='real'?'实时战斗':'自动结算').join(' → '):'有议会记录'
     if(book.gold!=null)row.info.gold=book.gold
   }
 }
 return resume?prioritize(display):display
}
export async function decode(b:Buffer,file:string){
 const {outer,data,faction,multi}=header(b,file)
 try{
 const e=await outer.inner()||outer
 const w=e.child(e.root,'CAMPAIGN_ENV','CAMPAIGN_MODEL','WORLD')
 const fl=e.child(w,'FACTION_ARRAY'),rl=e.child(w,'REGION_MANAGER','REGIONS_ARRAY')
 if(!w||!fl||!rl)throw Error()
 let player
 for(const ent of e.parts(fl)){
   const f=e.child(ent,'FACTION')
   if(f&&e.parts(f)[1]?.v===faction){player=f;break}
 }
 if(!player)throw Error()
 const fq=e.parts(player)[0].v,eco=e.child(player,'FACTION_ECONOMICS')
 const gold=eco&&e.parts(eco)[1]?.v
 if(typeof gold==='number')data.gold=gold
 data.resources=savedResources(e,player,faction)
 data.armyCount=e.child(player,'ARMY_ARRAY')?.n??null
 const towns:Town[]=[]
 const garrisons=new Map<string,Town>()
 const campaignHome=e.parts(player)[18]?.v
 for(const entry of e.parts(rl)){
  const r=e.child(entry,'REGION')
  if(!r)continue
  const a=e.parts(r),key=a[1]?.v
  if(typeof fq!=='number'||a[8]?.v!==fq||typeof key!=='string'||!key.includes('region_'))continue
  const s=e.child(r,'SETTLEMENT')
  const building=s&&e.parts(s).find(x=>typeof x.v==='string'&&x.v.includes('settlement_')&&/_[1-5]$/.test(x.v))?.v
  const town:Town={key,name:loc(key,'region'),level:building?Number(String(building).slice(-1)):undefined,...geography(key)}
  const wealth=a[7]?.v
  if(a[5]?.key==='SETTLEMENT'&&a[9]?.key==='LINE_OF_SIGHT'&&typeof wealth==='number'&&Number.isSafeInteger(wealth)&&wealth>=0&&wealth<=100000000)town.wealth=wealth
  if(campaignHome===a[0].v)town.capital=true
  towns.push(town)
  try{
   const res=e.child(s,'GARRISON_RESIDENCE')
   const forceId=res&&e.parts(res)[8]?.v
   if(typeof forceId==='number'&&forceId>0)garrisons.set(String(forceId),town)
   const slots=e.child(r,'REGION_SLOT_MANAGER','REGION_SLOT_ARRAY')
   if(slots){
     const names:string[]=[]
     for(const slot of e.parts(slots)){
       const base=e.child(slot,'REGION_SLOT'),manager=e.child(base,'REGION_BUILDING_MANAGER')
       if(!base||!manager)continue
       const b=e.child(manager,'BUILDING_BASE')
       const k=b&&e.parts(b)[1]?.v
       if(typeof k==='string'&&k)names.push(loc(k,'building'))
       const work=queuedWork(e,manager,e.parts(base),key,slots.n||0)
       if(work&&!town.works?.some(x=>x.slot===work.slot))(town.works??=[]).push(work)
     }
     town.buildings=names;town.capacity=slots.n
   }
  }catch{/* A modded settlement can have a different slot schema. */}
 }
 data.towns=towns
 try{
   const array=e.child(player,'ARMY_ARRAY')
   if(array){
     const armies:NonNullable<Campaign['armies']>=[],pending=emptyQueue(e,player)
     for(const row of e.parts(array)){
       const mf=e.child(row,'MILITARY_FORCE');if(!mf)continue
       const parts=e.parts(mf),units=e.child(mf,'UNIT_CONTAINER','UNITS_ARRAY')
       if(!units||!units.n||typeof parts[0]?.v!=='number')continue
       const key=String(parts[0].v),town=garrisons.get(key)
       if(town){town.garrison=units.n;continue}
       if(parts[14]?.v!==0)continue
       const soldiers=unitList(e,units),camp=savedCamp(e,mf)
       armies.push({key,count:units.n,staff:soldiers||camp?{soldiers:soldiers||[],pending,horde:camp?true:undefined,camp,choices:[],skills:[]}:undefined,character:typeof parts[1]?.v==='number'&&parts[1].v>0?String(parts[1].v):undefined,snapshot:true,name:'野战军团 #'+key})
     }
     data.armies=armies;data.armyCount=armies.length
   }
 }catch{data.armyCount=null}
 try{savedLords(e,w,player,data);for(const a of data.armies||[])rosterFor(a,data.savedLords)}catch{/* Only join supported family records. */}
 try{
   const pm=e.child(w,'PROVINCE_MANAGER','PROVINCE_ARRAY')
   if(pm)for(const row of e.parts(pm)){
     const key=e.parts(row)[0]?.v
     const owned=towns.filter(t=>regionMeta(t.key)?.key===key)
     if(!owned.length||typeof key!=='string')continue
     const p=e.child(row,'PROVINCE')
     const table=e.child(p,'POOLED_RESOURCE_MANAGER','POOLED_RESOURCE')
     if(table){
       const values:Record<string,number>={}
       for(const item of e.parts(table)){
         const [k,v]=e.parts(item)
         if(typeof k?.v==='string'&&k.v.startsWith('wh3_main_corruption_')&&typeof v?.v==='number')values[k.v.replace('wh3_main_corruption_','')]=v.v
       }
       for(const t of owned)t.corruption=corruptionLabel(values)
     }
     const managers=e.child(p,'FACTION_PROVINCE_MANAGER_ARRAY')
     if(managers)for(const m of e.parts(managers)){
       const f=e.child(m,'FACTION_PROVINCE_MANAGER')
       if(!f||e.parts(f)[1]?.v!==fq)continue
       const order=e.child(f,'FACTION_PROVINCE_PUBLIC_ORDER','FACTION_PROVINCE_PUBLIC_ORDER_INFO')
       const v=order&&provinceOrder(e.parts(order).map(x=>x.v))
       if(v!=null)for(const t of owned)t.order=v
     }
   }
 }catch{/* Unknown version: omit optional province indicators. */}
 const tokens=new Set<string>()
 for(const table of e.strings)for(const v of table.values())if(/^ccsave\d+-\d+-\d+$/.test(v))tokens.add(v)
 if(tokens.size===1&&!multi)data.token=[...tokens][0]
 }catch{data.warning='只解析到存档头。此版本的战役内部数据无法可靠识别。'}
 return data
}

