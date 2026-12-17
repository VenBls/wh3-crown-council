import fs from 'node:fs'
import path from 'node:path'
import {randomUUID} from 'node:crypto'
import {spawn,type ChildProcessWithoutNullStreams} from 'node:child_process'
import {createInterface} from 'node:readline'
import {here} from './bridge.ts'
import {root} from './paths.ts'
import {portraitDir} from './portraits.ts'
import {parseTerminal,terminalScene,TerminalSession,type Outgoing,type Entry} from './terminal.ts'

const request=here('terminal'),answer=here('terminal_ack')
function acknowledge(nonce:string,status:'opened'|'failed'){
 const tmp=here('terminal_'+randomUUID())
 try{
    fs.writeFileSync(tmp,['CCT1',nonce,status,'END'].join('\t')+'\n',{flag:'wx'})
    fs.renameSync(tmp,answer)
 }finally{try{fs.unlinkSync(tmp)}catch{/* already renamed */}}
}
function previous(){
 try{
   const st=fs.lstatSync(answer)
   if(st.isFile()&&st.size<150)return fs.readFileSync(answer,'utf8').split('\t')[1]
 }catch{/* first launch */}
}
async function thumbnail(key:string){
 // Only portrait identifiers from the server's own view model are accepted.
 let src=''
 if(/^[a-z]+\/\d{1,2}$/.test(key)){
   src=path.join(root,'dist','art','realms',key+'.webp')
   if(!fs.existsSync(src))src=path.join(root,'public','art','realms',key+'.webp')
 }else if(/^[a-f0-9]{64}$/.test(key))src=path.join(portraitDir,key)
 if(!src)return
 const st=fs.lstatSync(src)
 if(!st.isFile()||st.size>12*1024*1024)return
 const sharp=(await import('sharp')).default
 const bytes=await sharp(src,{limitInputPixels:16000000}).resize(144,144).jpeg({quality:89}).toBuffer()
 return bytes.toString('base64')
}
function faces(out:Outgoing){
 if(out.type!=='state')return []
 return [...new Set(['members','messages','roster'].flatMap(k=>(out[k] as {face:string}[]).map(x=>x.face)))]
}
// A single anonymous duplex connection, no local HTTP endpoint for executing
// game commands or opening desktop apps. A cold click may start the companion.
export function terminalListener(inFlight:Set<string>){
 let last=previous(),seen='',pollAt=0,lastClick=0
 let child:ChildProcessWithoutNullStreams|undefined,session:TerminalSession|undefined
 let known=new Set<string>(),waiting:Entry|undefined
 const write=(out:Outgoing)=>{
    const pipe=child?.stdin
    if(!pipe||pipe.destroyed||!pipe.writable)return
    pipe.write(JSON.stringify(out)+'\n')
    for(const face of faces(out)){
       if(!face||face==='group'||known.has(face))continue
       known.add(face)
       const current=child
       void thumbnail(face).then(bytes=>{
          if(bytes&&child===current)write({type:'face',key:face,bytes})
       }).catch(()=>{/* A missing thumbnail falls back to a monogram. */})
    }
 }
 function show(e:Entry){
    if(!terminalScene(e))throw Error('stale')
    if(!session?.same(e)){
       session?.close()
       session=new TerminalSession(e,inFlight,write)
    }
    session.show(e)
    waiting=e
 }
 function fail(){
    if(waiting)try{acknowledge(waiting.nonce,'failed')}catch{/* no game */}
    waiting=undefined
 }
 function open(e:Entry){
    if(!child||child.exitCode!==null||child.stdin.destroyed){
       session?.close();session=undefined
       known=new Set()
       const app=spawn(path.join(root,'artifacts','CrownTerminal.exe'),['--pipe'],{
          cwd:root,stdio:'pipe',windowsHide:false,shell:false,
          env:Object.fromEntries(['SystemRoot','windir','TEMP','TMP','APPDATA','LOCALAPPDATA','USERPROFILE','ProgramData','ProgramFiles','CommonProgramFiles','SystemDrive'].map(k=>[k,process.env[k]]))
       })
       child=app
       const close=()=>{
          if(child!==app)return
          fail()
          session?.close()
          child=undefined;session=undefined
       }
       app.once('error',close);app.once('exit',close)
       app.stdin.on('error',close);app.stderr.resume()
       const reader=createInterface({input:app.stdout,crlfDelay:Infinity})
       reader.on('line',line=>{
           if(child!==app||line.length>48000||!session)return
           try{
             const q:unknown=JSON.parse(line)
             if((q as {op?:string})?.op==='shown'){
                if(waiting)acknowledge(waiting.nonce,'opened')
                waiting=undefined
             }else void session.handle(q).catch(()=>write({type:'error',text:'无法处理本次会谈。'}))
           }catch{/* A partial line is never an action. */}
       })
    }
    show(e)
 }
 let stopped=false
 const tick=()=>{
    if(stopped)return
    const now=Date.now()
    if(session&&now-pollAt>680){
       pollAt=now;session.refresh()
    }
    const st=fs.lstatSync(request,{throwIfNoEntry:false})
    if(!st?.isFile()||st.size>180||st.size<32||now-lastClick<550)return
    const marker=st.mtimeMs+'-'+st.size
    if(marker===seen)return
    const e=parseTerminal(fs.readFileSync(request,'utf8'),st.mtimeMs,now)
    if(!e||e.nonce===last||!terminalScene(e))return
    seen=marker;last=e.nonce;lastClick=now
    try{open(e)}catch{acknowledge(e.nonce,'failed')}
 }
 return Object.assign(tick,{stop(){
    stopped=true
    waiting=undefined
    session?.close()
    session=undefined
    // End the pipe as well as the HTTP listener. Otherwise a minimized
    // terminal keeps Node alive and can consume a subsequent game's ticket.
    child?.stdin.end()
 }})
}
