import fs from 'node:fs'
import path from 'node:path'
import {randomUUID} from 'node:crypto'
import {spawn} from 'node:child_process'
import {gameDir,root} from './paths.ts'
import {small,companionMode} from './installation.ts'
import {attach,current,put,read} from './db.ts'
import {ensure} from './council.ts'
import {here,liveState,match} from './bridge.ts'
import {readMenu} from './menu.ts'
import {revoke} from './steward.ts'

// A launch ticket can select only the current session. It is never a mandate,
// a gameplay command, a path to open or a request to call the model.
export function parseEntry(text:string,at:number,nonce:unknown,now=Date.now()){
 if(now-at>45000||now-at< -1500||!Number.isFinite(at))return
 const m=/^CCE1\t(frontend|campaign|battle)\t(\d{1,15}-\d{1,12})\t(\d{1,10})\t(\d{1,15})\t(\d{1,15}-\d{1,12}-[1-9]\d{0,7})\tEND\r?\n$/.exec(text)
 if(!m||m[5]!==nonce||!m[5].startsWith(m[2]+'-')||Number(m[3])<1)return
 // The game's os.time() only has float precision. File mtime is authoritative.
 if(Math.abs(Number(m[4])-at/1000)>130)return
 return {kind:m[1],session:m[2],tick:Number(m[3]),nonce:m[5]}
}
function ticket(nonce:unknown){
 try{
   const p=here('open'),st=fs.lstatSync(p)
   if(st.isFile()&&st.size<190)return parseEntry(fs.readFileSync(p,'utf8'),st.mtimeMs,nonce)
 }catch{/* may be updating */}
}
function opened(nonce:string){
 try{
   const file=here('open_ack'),meta=fs.lstatSync(file)
   return meta.isFile()&&meta.size<180&&fs.readFileSync(file,'utf8').trimEnd()===['CCE1',nonce,'opened','END'].join('\t')
 }catch{return false}
}
// The Workshop build contains no external-program launcher. A companion
// explicitly started by its owner may respond to fresh in-game clicks.
// It will never launch Steam, enumerate saves, or invoke a game action here.
export function workshopListener(show:(nonce:string)=>void){
 let sent='',at=0
 return ()=>{
    const current=Date.now()
    if(current-at<2600)return
    const raw=small(here('open'),190),nonce=raw.split('\t')[5]
    if(!nonce||nonce===sent||nonce===last||opened(nonce))return
    const entry=ticket(nonce)
    if(!entry)return
    const live=liveState(),menu=readMenu()
    if(entry.kind==='frontend'){
       if(live||!menu||menu.session!==entry.session||Number(menu.tick)<entry.tick)return
    }else if(!live||live.session!==entry.session||live.kind!==entry.kind||live.seq<entry.tick)return
    sent=nonce;at=current;show(nonce)
 }
}
export function watchWorkshop(managed:boolean,port:number){
 if(!managed||port!==37831||process.platform!=='win32')return
 // Check the registered mode for each click so the user can switch without
 // leaving the old listener active on this installation.
 const show=workshopListener(nonce=>{
    if(!companionMode(gameDir))return
    const task=spawn(path.join(root,'artifacts','CrownCouncil.exe'),['--workshop',nonce],{
       cwd:root,stdio:'ignore',windowsHide:true,shell:false
    })
    task.on('error',()=>console.warn('无法打开工坊伴侣页面，请检查安装器。'))
    task.unref()
 })
 return show
}
let last=''
export function enter(nonce:unknown){
 const entry=ticket(nonce)
 ensure(entry&&entry.nonce!==last&&!opened(entry.nonce),'本次唤起已过期，请在游戏中再点一次议会。')
 const live=liveState()
 let id=current()
 if(entry.kind==='frontend'){
   const menu=readMenu()
   ensure(!live&&menu&&menu.session===entry.session&&Number(menu.tick)>=entry.tick,'已离开原来的主菜单，请在游戏中重新打开议会。')
 }else{
   ensure(live&&live.kind===entry.kind&&live.session===entry.session&&live.seq>=entry.tick,'游戏已切换，未连接其他存档。请在当前场景重新打开。')
   const c=attach()
   ensure(c.session===entry.session&&match(c,live)&&match(c,liveState())&&ticket(nonce),'实机场景已经变化，请重新打开。')
   if(c.id!==id){
     revoke()
     put('last',c.id)
     id=c.id
   }
 }
 last=entry.nonce
 const tmp=path.join(path.dirname(here('open_ack')),'crown_open_ack_'+randomUUID()+'.tmp')
 try{
   fs.writeFileSync(tmp,['CCE1',last,'opened','END'].join('\t')+'\n',{flag:'wx'})
   fs.renameSync(tmp,here('open_ack'))
 }catch{/* The game will time out the visual acknowledgement. */}
 const c=read(id)
 return {id,kind:entry.kind,session:entry.session,name:c.name,turn:c.turn}
}
