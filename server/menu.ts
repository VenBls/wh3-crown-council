import fs from 'node:fs'
import path from 'node:path'
import {randomUUID} from 'node:crypto'
import {gameDir} from './paths.ts'
import {scan} from './saves.ts'
import type {Campaign,Live,MenuState} from '../shared/model.ts'

const menuFile=path.join(gameDir,'crown_menu.tsv')
const loadFile=path.join(gameDir,'crown_load.tsv')
export function readMenu(){
 try{
  const stat=fs.lstatSync(menuFile)
  if(!stat.isFile()||stat.size>240||Math.abs(Date.now()-stat.mtimeMs)>3200)return
  const fields=fs.readFileSync(menuFile,'utf8').trimEnd().split('\t')
  const [version,session,tick,ready,request,result,end]=fields
  if(fields.length!==7||version!=='CCM3'||end!=='END'||!/^\d{1,15}-\d{1,12}$/.test(session)||
     !/^\d{1,10}$/.test(tick)||!/^[01]$/.test(ready)||!/^(-|[-0-9a-f]{36})$/.test(request)||
     !['idle','selecting','loading','unavailable','incompatible','refused','unconfirmed','version','cancelled'].includes(result))return
  return {session,tick,ready:ready==='1'&&result!=='loading'&&result!=='selecting'&&result!=='version',request,result}
 }catch{/* The frontend may be in the middle of a write. */}
}

type Request=NonNullable<MenuState['request']>
type Load=Request&{session:string,key:string,decided?:boolean,at:number,book:string,token?:string,faction:string,turn:number,gold:number|null,towns:string[],digest:string,live?:string}
let last:Load|undefined
function drop(id:string){
 try{
    const stat=fs.lstatSync(loadFile)
    if(stat.isFile()&&stat.size<1500&&fs.readFileSync(loadFile,'utf8').split('\t')[4]===id)fs.unlinkSync(loadFile)
 }catch{/* No pending file. */}
}
function pending(q:Load){return q.stage==='sent'||q.stage==='loading'||q.stage==='selecting'||q.stage==='version'}
export function loadPending(){return !!last&&pending(last)&&Date.now()-last.at<=150000}
export function verifyArrival(l:Live,save:Pick<Load,'faction'|'token'|'gold'|'turn'|'towns'>):Request['stage']{
 if(l.kind!=='campaign'||l.faction!==save.faction||l.turn!==save.turn||l.gold!==save.gold||
     l.towns.length!==save.towns.length||new Set(l.towns.map(t=>t.key)).size!==save.towns.length||
     !l.towns.every(t=>save.towns.includes(t.key)))return 'mismatch'
 if(!save.token||save.token==='-')return 'unlinked'
 return save.token===l.token?'matched':'mismatch'
}
export function menuState(c:Campaign,l:Live|null):MenuState|undefined{
 const m=readMenu(),q=last
 if(q){
   const age=Date.now()-q.at
   if(pending(q)){
     if(age>150000||m&&m.session!==q.session)q.stage='unknown'
     else if(l){
       q.stage=verifyArrival(l,q)
       q.live=l.session
     }else if(m?.request===q.id){
       const result=m.result
       if(result==='version')q.stage=q.decided?'selecting':'version'
       else q.stage=result==='refused'||result==='loading'||result==='selecting'||result==='unavailable'||result==='incompatible'||result==='cancelled'?result:'unknown'
     }else if(m&&age>7000)q.stage='unknown'
   }
   if(age>180000||q.live&&l&&q.live!==l.session||m&&m.session!==q.session)last=undefined
 }
 const request=last&&last.book===c.id&&last.digest===c.digest?{id:last.id,file:last.file,stage:last.stage}:undefined
 if((!m||l)&&!request)return
 return {session:m?.session||last?.session||'',ready:!!m?.ready&&!l&&(!last||!pending(last)),request}
}
export function loadFromMenu(c:Campaign,l:Live|null,key:string,session:string){
 const m=readMenu()
 if(!menuState(c,l)?.ready||!m?.ready||m.session!==session||l)throw Error('需要停在当前游戏的主菜单，且没有正在载入的战役')
 const entry=scan().find(x=>x.key===key&&x.location==='本地')
 const file=entry?.file
 if(c.source!=='save'||!c.digest||!file||file!==c.file||c.multi||c.warning||c.gold==null||
    !file.endsWith('.save')||file.includes('..')||/[\\/\x00-\x1f:*?"<>|]/.test(file)||Buffer.byteLength(file)>600)
    throw Error('请使用完整、可核验的本机单人存档')
 const id=randomUUID(),tmp=path.join(gameDir,'crown_load_'+id+'.tmp')
 const date=new Date(entry.modified)
 const when=[date.getFullYear(),date.getMonth()+1,date.getDate(),date.getHours(),date.getMinutes(),date.getSeconds()]
     .map(v=>String(v).padStart(2,'0')).join('')
 if(!c.name||/[\x00-\x1f]/.test(c.name)||Buffer.byteLength(c.name)>300)throw Error('无法确认存档所属势力')
 const parts=['CCM3',session,m.tick,Math.fround(Math.floor(Date.now()/1000)),id,file,c.turn,when,c.name,'END']
 fs.writeFileSync(tmp,parts.join('\t')+'\n',{flag:'wx'})
 fs.renameSync(tmp,loadFile)
 last={id,file,session,key,book:c.id,digest:c.digest,stage:'sent',at:Date.now(),token:c.token,
       faction:c.faction,turn:c.turn,gold:c.gold,towns:c.towns.map(t=>t.key)}
 setTimeout(()=>drop(id),4200).unref()
 return id
}
export function warningTicket(c:Campaign,l:Live|null,id:string){
 const q=menuState(c,l)?.request,m=readMenu()
 if(l||!last||!m||q?.id!==id||q.stage!=='version'||m.session!==last.session||m.request!==id||m.result!=='version'||last.decided||c.source!=='save'||c.file!==last.file||c.digest!==last.digest)
    throw Error('版本提示已失效。请从主菜单重新选择存档。')
 return {key:last.key,digest:last.digest,tick:m.tick,session:m.session}
}
export function decideVersion(c:Campaign,l:Live|null,id:string,accept:boolean){
 const check=warningTicket(c,l,id)
 if(!last)throw Error('找不到读档请求')
 const file=path.join(gameDir,'crown_version.tsv'),tmp=file+'.'+randomUUID()+'.tmp'
 const reply=['CCV1',check.session,id,check.tick,accept?'1':'0','END'].join('\t')+'\n'
 fs.writeFileSync(tmp,reply,{flag:'wx'})
 fs.renameSync(tmp,file)
 last.at=Date.now();last.decided=true;last.stage=accept?'selecting':'cancelled'
 setTimeout(()=>{
   try{if(fs.lstatSync(file).isFile()&&fs.statSync(file).size<200&&fs.readFileSync(file,'utf8')===reply)fs.unlinkSync(file)}catch{/* already gone */}
 },5000).unref()
}

export function acceptArrival(c:Campaign,l:Live|null,id:string){
 const r=menuState(c,l)?.request
 if(!l||!last||id!==r?.id||r.stage!=='matched'||last.live!==l.session||verifyArrival(l,last)!=='matched')throw Error('未核实所选分支，请从切换存档重新连接实机')
 last=undefined
}
