import {supplementArmy} from './save-forces.ts'
import {readSavedLords} from './legends.ts'
import {linkedCampaign,recordEncounters,recordTerritory,returnMatch} from './theatre.ts'
import {field,resetIfDisconnected,tickField} from './director.ts'
import {supervise} from './steward.ts'
import {readSamples} from './trackfiles.ts'
import {folioDir,findFolio} from './folios.ts'
import {readProvinces} from '../shared/brief.ts'
import {makeRecorder} from './tracks.ts'
import {updateBattle} from './battle.ts'
import {DatabaseSync} from 'node:sqlite'
import fs from 'node:fs'
import path from 'node:path'
import {storeDir} from './paths.ts'
import {engineAction,seedDraft,prefs} from '../shared/model.ts'
import type {Campaign,Prefs,Role,Summary} from '../shared/model.ts'
import {applyLive,liveState,match,settle,observe,enriched,saveMarker} from './bridge.ts'
import {cabinet,addOrder,createCampaign,ensure,liveCampaign,newTurn,receiptMessage} from './council.ts'
import {cli} from './ai.ts'
import {reconcile} from './personnel.ts'
fs.mkdirSync(storeDir,{recursive:true})
const db=new DatabaseSync(path.join(storeDir,'council.sqlite'))
db.exec('PRAGMA journal_mode=WAL;PRAGMA busy_timeout=3000; CREATE TABLE IF NOT EXISTS records(key TEXT PRIMARY KEY, value TEXT NOT NULL)')
export const traces=makeRecorder(db)
function get<T>(key:string,def:T):T{
 const row=db.prepare('SELECT value FROM records WHERE key=?').get(key)
 return row?JSON.parse(String(row.value)):def
}
export function put(key:string,data:unknown){
 db.prepare('INSERT INTO records VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key,JSON.stringify(data))
}
export const nativeProfile=(route:string)=>get<unknown>('native-profile:'+route,{})
// Keys have their own row, excluded from campaign archives. Persist credentials
// and the endpoint together so an interrupted update cannot swap destinations.
export const protectedKeys=()=>get<unknown>('protected-api-v1',{})
export function commitService(p:Prefs,locked:unknown,profile?:{route:string,effort?:string}){
 db.exec('BEGIN IMMEDIATE')
 try{
    put('prefs',p)
    put('protected-api-v1',locked)
    if(profile)put('native-profile:'+profile.route,{effort:profile.effort})
    db.exec('COMMIT')
 }catch(e){db.exec('ROLLBACK');throw e}
}
export const nativeRules=()=>get<unknown>('native-rules',{})
export const settings=()=>prefs.parse(get('prefs',{provider:cli?'codex':'offline',model:'',apiModel:'gpt-6.3-astra'}))
export const templates=()=>get<Role[]>('templates',cabinet('帝国').roles.map(x=>({...x,dept:'',boss:''})))
export const list=()=>get<Summary[]>('index',[])
export function read(id:string){
 const c=get<Campaign|null>('c:'+id,null)
 ensure(c,'没有找到该战役')
 c.armies??=[];c.commissions??=[];c.depth??='central';c.ledger??=[];c.outcomes??=[]
 return c
}
export function persist(c:Campaign){
 const {id,name,source,turn,race,map,file,faction,session,gold,income,reserve}=c
 if(gold!=null||income!=null){
   const provinces=c.source==='save'||c.source==='live'?readProvinces(c.towns):undefined
   const f={turn,gold,income,reserve,resources:c.resources,influence:c.influence,count:c.towns.length,at:Date.now(),provinces}
   const last=c.ledger.at(-1)
   if(!last||last.turn!==turn)c.ledger.push(f)
   else if(last.gold!==gold||last.income!==income||last.reserve!==reserve||last.count!==f.count||last.influence!==f.influence||JSON.stringify(last.resources)!==JSON.stringify(f.resources)||JSON.stringify(last.provinces)!==JSON.stringify(provinces))c.ledger[c.ledger.length-1]=f
 }
 const index=list(),summary={id,name,source,turn,race,map,file,faction,session,origin:c.origin,parent:c.parent}
 const i=index.findIndex(x=>x.id===id)
 if(i===-1)index.unshift(summary);else index[i]=summary
 c.rev++
 if(c.source==='encounter')put('waiting:'+id,c.orders.some(o=>o.status==='sent'))
 db.exec('BEGIN IMMEDIATE')
 try{put('index',index);put('c:'+id,c);db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}
 return c
}
export const all=()=>list().map(s=>read(s.id))
// A save marker is emitted by the game's saving callback. Only a simultaneous
// snapshot can become the source of history for a new timeline.
function remember(){
 const m=saveMarker()
 if(!m||Math.abs(Date.now()-m.at)>30000||get('lastMarker','')===m.token)return
 const item=list().find(x=>x.session===m.session&&x.turn===m.turn&&x.faction===m.faction&&x.source==='live')
 if(!item)return
 const c=read(item.id)
 if(m.at+1500<c.created)return
 put('bookmark:'+m.token,c)
 put('lastMarker',m.token)
}
export function resumeBookmark(token:string){
 if(!/^ccsave\d{1,15}-\d{1,12}-\d{1,12}$/.test(token))return
 const book=get<Campaign|null>('bookmark:'+token,null)
 if(!book||book.multi||book.source!=='live')return
 const {id,turn,gold,faction,encounters}=book
 return {id,turn,gold,faction,encounters}
}
export function updateSavedArmies(next:Campaign,fresh:Campaign['armies']|undefined){
 if(!fresh?.length||next.source!=='save'||next.multi)return false
 const revised={...next,armies:fresh}
 const local=next.token?get<Campaign|null>('bookmark:'+next.token,null):null
 supplementArmy(revised,local||findFolio(next)?.book)
 if(JSON.stringify(revised.armies)===JSON.stringify(next.armies))return false
 next.armies=revised.armies
 return true
}
export function inheritHistory(next:Campaign,base?:Campaign){
 const local=base||(next.token?get<Campaign|null>('bookmark:'+next.token,null):null)
 const folio=!local?findFolio(next):undefined
 const src=local||folio?.book
 if(!src||src.faction!==next.faction||src.turn!==next.turn||src.multi||next.multi||next.source==='encounter')return next
 const copy=structuredClone(src)
 for(const report of folio?.battles||[]){
   if(!traces.has(report.id)){
     for(const x of readSamples(folioDir,report))traces.put(report.id,x)
   }
   if(list().some(s=>s.id===report.id||s.origin?.id===report.origin!.id))continue
   // A completed report is for reading only. Never recover a battle write channel.
   persist({...report,session:undefined,token:undefined,parent:next.id})
 }
 Object.assign(next,{roles:copy.roles,rooms:copy.rooms,offices:copy.offices,tenures:copy.tenures,news:copy.news,ledger:copy.ledger,depth:copy.depth,regime:copy.regime,
   note:copy.note,lost:copy.lost,reserve:copy.reserve,personaEvents:copy.personaEvents,outcomes:copy.outcomes,parent:copy.id,
   lifeSeen:copy.lifeSeen,unions:copy.unions,events:copy.events,commissions:copy.commissions,orders:copy.orders,encounters:copy.encounters?.filter(x=>x.stage==='closed')})
 readSavedLords(next)
 if(next.source==='save'&&src.source==='live'){
   supplementArmy(next,src)
   next.income=src.income
   next.research=copy.research
   next.relations=copy.relations
   for(const t of next.towns){
     const actual=copy.towns.find(x=>x.key===t.key)
     if(!actual)continue
     const {projects,edicts,...snapshot}=actual
     Object.assign(t,{...snapshot,...t, snapshot:true})
   }
 }
 for(const o of next.orders)if(['pending','passed','sent'].includes(o.status)){
   o.status='failed';o.result='存档分支已变化，原指令停用。请在本分支重新审议。'
 }
 return next
}
function linkBattle(fresh:Campaign,l:NonNullable<ReturnType<typeof liveState>>){
 if(!l.origin)return
 const parent=list().find(s=>s.source==='live'&&s.session&&l.origin!.id.startsWith(s.session+'-'))
 if(!parent)return
 const base=read(parent.id)
 if(!linkedCampaign(base,l))return
 fresh.parent=parent.id
 fresh.map='战役 · 第 '+l.origin.turn+' 回合'
 const battleRoles=base.roles.filter(a=>a.kind==='battle'&&!a.archived)
 if(battleRoles.length){
   fresh.roles=[...fresh.roles.filter(a=>a.kind!=='battle'),...structuredClone(battleRoles)]
   const r=fresh.rooms.find(x=>x.mode==='battle')
   if(r){r.members=battleRoles.map(a=>a.id);r.queue=[...r.members]}
 }
}
export function attach(){
 const l=liveState();ensure(l,'未收到实机心跳，请进入单机战役或自定义遭遇战')
 const candidates=all().filter(x=>match(x,l))
 const old=candidates.find(x=>x.source==='live'||x.source==='encounter')
 if(old)return old
 const resumed=resumeAfterBattle(l)
 if(resumed)return resumed
 const file=candidates.find(x=>x.source==='save')
 const live=liveCampaign(l)
 if(l.token!=='-')live.token=l.token
 if(file){live.file=file.file;if(!l.map&&file.map)live.map=file.map}
 inheritHistory(live,file)
 if(l.kind==='campaign'){observe(live,l);recordEncounters(live,l)}
 else {linkBattle(live,l);updateBattle(live,l)}
 return persist(live)
}
export function seed(){
 if(!get('v2-ledger',false)){
   for(const c of all()){
    if(c.race==='绿皮'&&c.source==='demo'&&c.rev===1){
      c.roles.slice(0,9).forEach((a,i)=>a.avatar=i)
      for(const r of c.rooms)for(const m of r.messages)m.avatar=c.roles.find(x=>x.id===m.role)?.avatar
    }
    const r=c.rooms.find(x=>x.mode==='council'&&x.turn===c.turn&&x.stage!=='休会')
    if(r&&!c.orders.length&&c.gold&&c.gold>=300&&r.members.includes('coin'))addOrder(c,r,{...seedDraft('reserve','coin','设立国库保留金','留出约三分之一国库作为应急储备，避免建设挤占周转资金。'),amount:Math.min(5000,Math.floor(c.gold/300)*100)})
    persist(c)
   }
   put('v2-ledger',true)
 }
 if(!list().length){
   persist(createCampaign({}))
   persist(createCampaign({name:'黑岩部落',race:'绿皮',turn:7,faction:'wh_main_grn_greenskins'}))
   if(liveState())attach()
   put('last',list().find(x=>x.source!=='demo')?.id||list().at(-1)!.id)
 }
}
export function current(){return get('last',list()[0]?.id)}
function resumeAfterBattle(l:NonNullable<ReturnType<typeof liveState>>){
 if(l.kind!=='campaign'||l.token==='-'||!l.encounters?.length)return
 const saved=get<Campaign|null>('bookmark:'+l.token,null)
 if(!saved||!saved.session||!l.token.startsWith('ccsave'+saved.session+'-'))return
 const previous=read(saved.id)
 const child=list().find(x=>x.source==='encounter'&&x.parent===saved.id&&x.origin&&saved.encounters?.some(e=>e.id===x.origin!.id&&e.stage==='pending'))
 if(!child)return
 const tactical=read(child.id)
 const result=returnMatch(previous,saved,tactical,l)
 if(!result)return
 const {pending,next}=result
 const request=tactical.orders.find(o=>o.type==='battleStep'&&o.target==='return'&&o.session===tactical.session)
 if(request&&settle(tactical,request,true)){
   receiptMessage(tactical,request)
   persist(tactical)
 }
 // Re-key the one engagement. Preserve the original reference used by the
 // tactical archive and the signed decision. Old executable drafts do not follow.
 pending.origin=pending.id
 pending.id=next.id
 previous.session=l.session
 previous.token=l.token
 delete previous.supplement
 for(const order of previous.orders)if(engineAction(order.type)&&['pending','passed'].includes(order.status)){
   order.status='failed';order.result='战场返回后已换场，请按最新态势重新拟案。'
 }
 recordEncounters(previous,l)
 recordTerritory(previous,l)
 if(l.active){reconcile(previous,l.towns);applyLive(previous,l);observe(previous,l)}
 return persist(previous)
}
export function poll(){
 remember()
 const l=liveState()
 // Capture the next single-player battle even if the user is still reading a campaign.
 // Opening it and issuing commands always require an explicit switch.
 resetIfDisconnected(l,current())
 supervise(l,current())
 let index=list()
 if(l?.kind==='campaign'&&l.encounters?.length&&!index.some(s=>s.source==='live'&&s.session===l.session)){
   const back=resumeAfterBattle(l)
   if(!back){
     // A pre-battle save may briefly report a pending engagement before the result.
     const saved=l.token!=='-'&&get<Campaign|null>('bookmark:'+l.token,null)
     const returning=saved&&saved.encounters?.some(e=>e.stage==='pending')&&index.some(x=>x.source==='encounter'&&x.parent===saved.id)
     if(!returning||l.seq>9||l.encounters.some(e=>e.mode==='real')){
       const fresh=inheritHistory({...liveCampaign(l),token:l.token==='-'?undefined:l.token});observe(fresh,l);recordEncounters(fresh,l);persist(fresh)
     }
   }
   index=list()
 }
 if(l?.kind==='battle'&&l.units.length&&!index.some(s=>s.source==='encounter'&&s.session===l.session)){
   const fresh=liveCampaign(l);linkBattle(fresh,l);updateBattle(fresh,l);persist(fresh)
 }
 for(const item of index){
   if(item.source==='demo'||item.source==='manual'||item.source==='save')continue
   if(item.source==='encounter'&&item.session!==l?.session&&!get('waiting:'+item.id,false))continue
   const c=read(item.id)
   let changed=l?recordEncounters(c,l):false,automatic=false
   if(l&&recordTerritory(c,l))changed=true
   const telemetry=l?.kind==='battle'&&match(c,l)&&updateBattle(c,l)
   if(telemetry||l?.kind==='battle'&&match(c,l)){
     if(telemetry)c.telemetry=l!.seq
     // A full disk or a damaged optional sample must not block an order receipt.
     if(l?.kind==='battle')try{traces.record(c,l)}catch{/* the battle report remains independent */}
   }
   for(const o of c.orders)if(settle(c,o)){
     if(o.automation)automatic=true
     else {receiptMessage(c,o);changed=true}
   }
   if(l?.kind==='battle'&&field(c.id)&&match(c,l)){
     const busy=index.some(x=>x.id!==c.id&&(x.source!=='encounter'||get('waiting:'+x.id,false))&&read(x.id).orders.some(y=>y.status==='sent'))
     if(tickField(c,l,busy))automatic=true
   }
   if(automatic){
     c.telemetry=l?.seq
     put('waiting:'+c.id,c.orders.some(x=>x.status==='sent'))
   }
   if(l&&match(c,l)&&l.active){
     if(c.source==='live'&&c.turn<l.turn){
       if(c.supplement){delete c.supplement;if(!l.armies){c.armies=[];c.armyCount=null}}
       reconcile(c,l.towns)
       c.gold=l.gold;c.income=l.income;c.influence=l.influence;c.resources=l.resources;c.research=l.research;c.targets=l.targets||[];c.hostiles=l.hostiles||[]
       if(l.armies)c.armyCount=l.armies.length
       newTurn(c,l.turn);changed=true
     }else if(l.kind==='campaign'&&l.turn===c.turn){
       if(c.gold!==l.gold||c.income!==l.income||c.influence!==l.influence||JSON.stringify(c.resources)!==JSON.stringify(l.resources)||JSON.stringify(c.towns)!==JSON.stringify(enriched(c,l))){
         reconcile(c,enriched(c,l));applyLive(c,l);changed=true
       }
     }
   }
   if(l?.kind==='campaign'&&l.active&&l.turn===c.turn&&match(c,l)&&observe(c,l))changed=true
   if(changed)persist(c)
   else if(telemetry||automatic)put('c:'+c.id,c)
 }
}

