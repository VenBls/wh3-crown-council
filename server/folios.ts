import fs from 'node:fs'
import path from 'node:path'
import {root,storeDir} from './paths.ts'
import type {Campaign} from '../shared/model.ts'

// No uploaded JSON is ever accepted. A folio is written locally by the export
// utility, alongside the service storage, outside all static/portrait routes.
export type Folio={format:1,digest:string,token:string,book:Campaign,battles:Campaign[]}
const tokenPattern=/^ccsave\d{1,15}-\d{1,12}-\d{1,12}$/
const main=path.join(root,'.local','council')
export const folioDir=path.resolve(process.env.COUNCIL_FOLIOS||(storeDir===main?path.join(root,'.local','folios'):path.join(storeDir,'folios')))
export function canResume(next:Campaign,folio:Folio){
 const {book:b,token,digest}=folio
 if(folio.format!==1||!tokenPattern.test(token)||!b.session||!token.startsWith('ccsave'+b.session+'-')||
    next.token!==token||b.source!=='live'||next.multi||b.multi||next.turn!==b.turn||next.faction!==b.faction||
    !/^[a-f0-9]{64}$/.test(digest)||!Array.isArray(folio.battles)||!b.rooms?.some(r=>r.mode==='council'&&r.turn===b.turn))return false
 if(next.source==='save')return digest===next.digest
 // The game reports a save marker only after the map has actually loaded.
 // Its gold and list of owned towns must also match for cross-profile continuity.
 return next.source==='live'&&next.gold!=null&&b.gold===next.gold&&next.towns.length===b.towns.length&&
    next.towns.every(t=>b.towns.some(p=>p.key===t.key))
}
export function linkedReport(book:Campaign,t:Campaign){
 return t.source==='encounter'&&!t.multi&&t.faction===book.faction&&t.report?.finished&&
    !!t.origin&&book.encounters?.some(e=>e.stage==='closed'&&e.mode==='real'&&e.turn===t.origin?.turn&&
       (e.origin||e.id)===t.origin?.id&&e.attacker===t.origin?.attacker&&e.defender===t.origin?.defender)&&
    !t.orders.some(o=>o.status==='sent')&&!!t.id&&/^[a-f0-9-]{36}$/.test(t.id)
}
export function findFolio(next:Campaign){
 if(!next.token||!tokenPattern.test(next.token))return
 const file=path.join(folioDir,next.token+'.json')
 try{
   const stat=fs.lstatSync(file)
   if(!stat.isFile()||stat.size>32*1024*1024)return
   const folio=JSON.parse(fs.readFileSync(file,'utf8')) as Folio
   if(canResume(next,folio)&&folio.battles.every(t=>linkedReport(folio.book,t)))return folio
 }catch{/* An absent or unfinished local export must never prevent normal play. */}
}

// Only use the verified saved snapshot for the file picker. No messages,
// private text, file digests or local folder paths go into the API reply.
export function folioIndex(){
 const out=new Map<string,import('./resume.ts').BriefBook>()
 if(!fs.existsSync(folioDir))return out
 let budget=32*1024*1024
 try{
   for(const name of fs.readdirSync(folioDir)){
     if(!name.endsWith('.json')||!tokenPattern.test(name.slice(0,-5)))continue
     try{
       const file=path.join(folioDir,name),stat=fs.lstatSync(file)
       if(!stat.isFile()||stat.size>budget)continue
       budget-=stat.size
       const entry=JSON.parse(fs.readFileSync(file,'utf8')) as Folio
       const {book:b,digest,token}=entry
       if(token+'.json'!==name||!canResume({...b,source:'save',digest,token},entry)||!entry.battles.every(t=>linkedReport(b,t)))continue
       const {id,gold,turn,faction,encounters}=b
       out.set(digest,{id,gold,turn,faction,encounters})
     }catch{/* A single invalid file does not block other summaries. */}
   }
 }catch{/* The directory may be unavailable during a backup. */}
 return out
}
