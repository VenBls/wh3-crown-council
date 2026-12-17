import fs from 'node:fs'
import {setTimeout as wait} from 'node:timers/promises'
import {randomBytes} from 'node:crypto'
import {spawn} from 'node:child_process'
import path from 'node:path'
import {root,gameDir} from './paths.ts'
import {apiKey,speak} from './ai.ts'
import {looksSecret} from './providers.ts'
import {auth} from './codex.ts'
import {readMenu} from './menu.ts'
import {here,liveState,match,applyLive} from './bridge.ts'
import {addMsg,createCampaign,privateRoom} from './council.ts'
import {attach,persist,read,settings} from './db.ts'
import {type Campaign,type Prefs} from '../shared/model.ts'
import {advisor,applyModel,convene,describe,meeting,isNavigation,orderReceipt,roundAction,selected,shouldDispatch,visit,floorMember,type Hall,type Seat,type View} from './hall.ts'
import {fieldReport} from './roster.ts'
import {field} from './director.ts'
import {tuning} from './tuning.ts'
import {texture} from './portraits.ts'
import {folio,type Entry} from './almanac.ts'

// Native panels issue a closed set of interactions, bound to the current
// session. Model text, filenames and arbitrary payloads are never executable.
const pattern=/^CCN1\t(frontend|battle|campaign)\t(\d{1,15}-\d{1,12})\t([1-9]\d{0,9})\t(\d{1,7})\t([1-9]\d{0,8})\t(hello|say|cancel|nav|talk|order|model|to)\t(default|codex|offline)\t(-|[a-f0-9]{24})\t([^\u0000-\u001f\u007f\ufffd]{1,2013})\tEND\r?\n$/u
export function parseNative(raw:string){
 const m=pattern.exec(raw)
 if(!m||Buffer.byteLength(raw)>3600||!m[9].trim())return
 const [,channel,session,tick,turn,serial,action,mode,token,text]=m
 if(action==='hello'?(token!=='-'||!['-','desk2'].includes(text)):token==='-'||action==='cancel'&&text!=='-')return
 if(['model','say','talk','to','order'].includes(action)&&looksSecret(text))return
 if(action==='model'&&(text.length>120||/^sk-|:\/\//i.test(text.trim())))return
 if(channel!=='campaign'&&turn!=='0'||action==='nav'&&!isNavigation(text))return
 const named=action==='to'?/^([a-f0-9]{12})\.(.+)$/u.exec(text):null
 if(action==='to'&&(!named||!named[2].trim())||!named&&Array.from(text).length>2000)return
 return {channel,session,tick:+tick,turn:+turn,serial:+serial,action,mode,token,text:(named?.[2]||text).trim(),point:named?.[1]}
}
type Request=NonNullable<ReturnType<typeof parseNative>>
const stamp=(q:Request)=>[q.channel,q.session,q.turn,q.mode].join(':')
function display(s:string,n:number){
 const chars=Array.from(s.replace(/[\u0000-\u001f\u007f]/g,' ').replaceAll('[','［').replaceAll(']','］').trim())
 return chars.length>n?chars.slice(0,n-1).join('')+'…':chars.join('')||'-'
}
const services={codex:'Codex',openai:'OpenAI',compatible:'兼容服务',offline:'离线'}
// Watch mode has room for one small sentence. Only quote the original
// answer. Avoid slicing a number, a percentage or a partial receipt.
export function watchSummary(body:string){
 const line=body.replace(/\s+/gu,' ').trim().replace(/^(?:【[^】]{1,20}】\s*)?(?:殿下|陛下|主帅|大人|阁下|将军|老大|吾王|王上)[，,、！!：:]\s*/u,'')
 const fits=(s:string)=>Array.from(s).reduce((n,c)=>n+(c.charCodeAt(0)>127?2:1),0)<=32
 const first=(line.match(/^.*?[。！？!?]/u)?.[0]||line).trim()
 if(fits(first))return first
 const condensed=first.replace(/(\d)金币/gu,'$1金').replace(/。$/u,'')
 if(fits(condensed))return condensed
 const parts=first.split(/(?<=[，；、;]|,(?!\d))\s*/u)
 let head=''
 for(const p of parts){
   if(!fits(head+p))break
   head+=p
 }
 if(head)return head.replace(/[，；、;,]$/u,'…')
 const words=first.match(/[+−-]?\d+(?:[.,]\d+)*(?:[%％万千亿金队])?|./gu)??[]
 for(const word of words){
   if(!fits(head+word+'…'))break
   head+=word
 }
 return head.trimEnd()+'…'
}
export function select(mode:string){
 const p:Prefs=settings()
 if(mode==='codex'||mode==='offline')p.provider=mode
 const missing=p.provider==='openai'&&!apiKey||p.provider==='codex'&&auth()!=='chatgpt'
 // Never switch an offline or third-party conversation to a different cloud.
 if(missing||p.provider==='compatible'&&(!p.baseURL||!p.compatModel))p.provider='offline'
 return p
}
function scene(q:Request){
 if(q.channel==='frontend'){
   const menu=readMenu()
   return menu?.session===q.session&&Number(menu.tick)>=q.tick&&menu.result!=='loading'&&!liveState()?true:null
 }
 const live=liveState()
 return live&&live.kind===q.channel&&live.session===q.session&&live.turn===q.turn&&live.seq>=q.tick?live:null
}
function voice(c:Campaign,h:Hall){
 const a=c.roles.find(a=>a.id===h.role)||advisor(c)
 return a?a.title+' · '+a.name:'暂无当值顾问'
}
function info(v?:View,desk=false){
 if(!v)return ''
 const parts=[v.panel,v.key,v.person,v.title,v.face,v.custom,v.first,v.second,v.third,v.caption,v.subject,v.position,v.policy]
 const clean=(s:string,n:number)=>display(s,n).replaceAll('|','｜')
 const fields=parts.map((p,i)=>clean(p,i===5?64:i===10?(desk?v.panel==='chat'&&p.startsWith('B1:')?580:175:56):i===9?(desk?64:24):16))
 if(desk){
   const cell=(s:string)=>clean(s,9).replaceAll(',','，').replaceAll(';','；')
   const cast=v.cast?.map(x=>[x.id,x.face,cell(x.person),cell(x.title),Number(x.here)].join(',')).join(';')
   fields.push(clean(v.assembly,12),String(v.pending),clean(v.headline||'',70),clean(v.aside||'',56),cast||'-',v.chair?'1':'0')
 }
 return fields.join('|')
}
function frame(q:Request,state:string,token:string,person:string,service:string,body:string,v?:View,desk=false){
 const data=['CCN1',q.session,q.serial,state,token,display(person,36),display(service,16),display(body,desk?3000:Buffer.byteLength(body)>2550?580:790),...(v?[info(v,desk)]:[]),'END'].join('\t')+'\n'
 return {q,data,until:Date.now()+4000}
}
function publish(data:string){
 const dest=here('chat_reply'),temp=here('chat_reply_'+randomBytes(8).toString('hex'))
 try{
   fs.writeFileSync(temp,data,{flag:'wx'})
   fs.renameSync(temp,dest)
   return true
 }catch(e){
   if(['EBUSY','EPERM','EACCES'].includes((e as NodeJS.ErrnoException).code||''))return false
   throw e
 }finally{try{fs.unlinkSync(temp)}catch{/* already transferred */}}
}
// Even without a model, report only the current player's own balance and
// visible contacts. Never turn an offline answer into a proposed action.
export const nativeSpeaker:typeof speak=async(c,r,ids,text,p,signal,write)=>{
 if(p.provider!=='offline'||r.mode==='council'||r.mode==='battle'||c.roles.some(a=>ids.includes(a.id)&&a.expert))return speak(c,r,ids,text,p,signal,write,true,false,undefined,true)
 let body=''
 if(c.source==='encounter'){
   body=fieldReport(c,text)
 }else if(c.source==='live'){
   const funds=c.gold==null?'国库尚待核实':'国库 '+c.gold+' 金币'
   const income=c.income==null?'收支尚待核实':'每回合净收入 '+c.income+' 金币'
   const budget=c.gold==null?'':'预留 '+c.reserve+' 后可用 '+Math.max(0,c.gold-c.reserve)+' 金币。'
   const visible=c.hostiles?.length
   body='第 '+c.turn+' 回合，'+funds+'，'+income+'。'+budget+
     '目前辖有 '+c.towns.length+' 座城镇。'+(visible===undefined?'':visible?'当前可见敌军目标 '+visible+' 个。':'目前未发现可见敌军，仍需侦察。')
 }else{
   body='当前是主菜单，尚未读取战役。离线模式可以在战役中核对收支，在战场上清点可见敌军。想讨论开局，可点肖像下的服务键切换到 Codex。'
 }
 return {speeches:[{role:ids[0],stance:'本地简报',body}],proposal:null}
}
// Only the local, hash-matched helper can answer a single fresh paste click.
// The helper writes directly into a short-lived pipe, never over HTTP/SQLite.
export function pasteClick(raw:string,session:string,token:string,last:number){
 const m=/^CCP1\t(\d{1,15}-\d{1,12})-([1-9]\d{0,8})\t([a-f0-9]{24})\tEND\r?\n$/.exec(raw)
 return m&&m[1]===session&&m[3]===token&&+m[2]>last?+m[2]:0
}
function runPaste(){
 const helper=path.join(gameDir,'crown_council','CrownCouncil.exe')
 const packaged=path.join(root,'artifacts','CrownCouncil.exe')
 for(const exe of [packaged,helper]){
    const st=fs.lstatSync(exe,{throwIfNoEntry:false})
    if(!st?.isFile()||!st.size||st.size>4*1024*1024)return
 }
 if(!fs.readFileSync(helper).equals(fs.readFileSync(packaged)))return
 const proc=spawn(helper,['--paste'],{cwd:gameDir,windowsHide:true,shell:false,stdio:'ignore'})
 proc.on('error',()=>console.warn('Native paste unavailable'))
 proc.on('exit',code=>{if(code)console.warn('Native paste interrupted',code)})
 proc.unref()
}
type RecordState={desk:boolean,key:string,token:string,book:Campaign,h:Hall,p:Prefs}
export function nativeMailbox(inFlight:Set<string>,ask:typeof speak=nativeSpeaker){
 let link:RecordState|undefined,front:Campaign|undefined
 let active:{ctl:AbortController,q:Request}|undefined
 let seen='',session='',serial=0,lastCheck=0,expires=0,missingSince=0
 const file=here('chat'),pasteFile=here('paste'),faceFile=here('face')
 // Windows can deny replacement while Lua is reading a streaming frame.
 // Retain only the latest encoded reply. Lua clears the original request on
 // the first frame and a retry must never repeat a model turn or game order.
 let unsent:ReturnType<typeof frame>|undefined
 function answer(...args:Parameters<typeof frame>){
   unsent=undefined
   const next=frame(...args)
   if(!publish(next.data))unsent=next
 }
 let painting='',drawId=0,clearAt=1
 function previewFace(key:string,force=false){
    if(!force&&key===painting)return
    painting=key
    const run=++drawId
    if(!key)return
    void texture(key).then(layers=>{
       if(run!==drawId||!layers)return
       const temp=here('face_'+randomBytes(8).toString('hex'))
       try{
         fs.writeFileSync(temp,'CCF1\t'+key+'\t'+layers+'\tEND\n',{flag:'wx'})
         fs.renameSync(temp,faceFile)
         clearAt=Date.now()+20000
       }finally{try{fs.unlinkSync(temp)}catch{/* already transferred */}}
    }).catch(()=>{/* a missing preview never prevents a conversation */})
 }
 let pasted=0
 function paste(now:number){
   if(!link)return
   const st=fs.lstatSync(pasteFile,{throwIfNoEntry:false})
   if(!st?.isFile()||st.size<36||st.size>128||Math.abs(now-st.mtimeMs)>4500)return
   const click=pasteClick(fs.readFileSync(pasteFile,'utf8'),session,link.token,pasted)
   if(!click)return
   const [channel,,turn]=link.key.split(':')
   const current=channel==='frontend'?readMenu():liveState()
   if(current?.session!==session||channel!=='frontend'&&(!('turn' in current)||current.turn!==+turn))return
   pasted=click
   runPaste()
 }
 function reply(q:Request,state:string,body:string,streamRole?:string,readings?:Entry[]){
   const a=link
   let view:View|undefined
   if(a)try{view=describe(a.book,a.h,streamRole,a.p)}catch{/* allow the user to reconnect */}
   if(a?.desk&&view?.panel==='chat'&&(state==='done'||state==='view'&&q.action==='nav'&&q.text==='recall'))view.aside=watchSummary(body)
   if(readings&&a?.desk&&state==='done'&&view?.panel==='chat')view.subject=folio(readings,body)
   const author=view&&['hall','log','orders'].includes(view.panel)?state==='view'&&view.chair?'你的发言':view.title+' · '+view.person:a?voice(a.book,a.h):'议会'
   previewFace(view?.custom||'',q.action==='hello'||state==='view')
   answer(q,state,a?.token||'-',author,a?services[a.p.provider]:'-',body,view,a?.desk)
   expires=Date.now()+30000
 }
 function cancel(){
   active?.ctl.abort()
   active=undefined
 }
 async function converse(q:Request,a:RecordState){
   const ctl=new AbortController()
   active={ctl,q}
   missingSince=0
   const key=a.book.id
   const h=a.h,who=h.role
   const control=q.action==='model'||q.action==='nav'&&!roundAction(h,q.action,q.text)
   const check=()=>{
     if(active?.ctl!==ctl||ctl.signal.aborted)throw Error('cancel')
     const live=scene(q)
     if(!live||live!==true&&!match(a.book,live))throw Error('changed')
   }
   inFlight.add(key)
   try{
     const c=q.channel==='frontend'?a.book:read(a.book.id)
     const l=scene(q)
     if(!l||l!==true&&(!match(c,l)||c.turn!==q.turn)||c.depth==='off'||!c.roles.some(r=>r.id===who&&!r.archived))throw Error('changed')
     // Changes to cloud routing require a new greeting so the visible service
     // always agrees with the destination of the next message.
     if(a.p.provider!=='offline'){
       const p=select(q.mode)
       if(p.provider!==a.p.provider||p.provider==='compatible'&&(p.baseURL!==a.p.baseURL||p.compatModel!==a.p.compatModel))throw Error('changed')
       a.p=p
     }
     if(l!==true)applyLive(c,l)
     a.book=c
     let preview='',last=0,turnRole=''
     // Poll the same durable record that the bridge settles. Never re-issue
     // a command or involve the model while waiting for a game receipt.
     let pending:{id:string,recall?:boolean}|undefined
     const receipt=async(fallback:string)=>{
       if(!pending)return fallback
       const {id,recall}=pending
       const end=Date.now()+4100
       let submitted=false
       while(true){
         check()
         a.book=read(key)
         const o=a.book.orders.find(x=>recall?x.automation===id&&x.type==='delegate'&&!x.enable:x.id===id)
         if(o&&o.status!=='sent')return orderReceipt(o)
         if(recall&&!field(key)&&!o)return '已停止续令。'+(s.live()?.units.some(u=>u.leased)?'请在批件中核对还在接管的队伍。':'当前没有受托部队。')
         if(Date.now()>=end)return o?orderReceipt(o):fallback
         if(!submitted){
           submitted=true
           reply(q,'issued',recall?'已停止续令，正在核对部队控制权。':'指令已发出，正在等待游戏确认。')
         }
         await wait(185,undefined,{signal:ctl.signal})
       }
     }
     const s:Seat={p:a.p,signal:ctl.signal,check,pending:(id,recall)=>{pending={id,recall}},live:()=>{const l=scene(q);return !l||l===true?null:l},emit:(chunk,speaker)=>{
       if(active?.ctl!==ctl)return
       if(h.mode==='hall'&&speaker&&turnRole!==speaker){
         turnRole=speaker
         preview=''
         last=0
       }
       preview+=chunk
       if(Date.now()-last<220||!preview.trim())return
       last=Date.now()
       try{reply(q,'stream',preview,turnRole||undefined)}catch{/* retry on the next fragment */}
     }}
     if(control){
       const art=q.action==='nav'&&h.mode==='card'&&q.text==='two'&&l!==true
       if(art)reply(q,'busy','正在绘制人物肖像……')
       if(q.action==='model')applyModel(c,h,s,q.text)
       else await visit(c,h,q.text,s)
       check()
       a.book=l===true?c:read(key)
       if(pending)h.note=await receipt(h.note||'已传令。')
       check()
       // A receipt replaces the previous speech. In particular, showing a
       // flank proposal after a successful recall implies it is still live.
       const recall=q.text==='recall'
       if(recall&&h.mode==='hall')h.at=meeting(a.book)?.messages.at(-1)?.id||h.at
       const v=describe(a.book,h,undefined,a.p)
       a.token=randomBytes(12).toString('hex')
       const result=h.note&&(pending||recall||h.mode==='orders')?h.note:[h.note,v.body].filter(Boolean).join(' · ')
       reply(q,'view',result||'您可以在这里和我私谈。')
       return
     }
     if(h.mode==='profile')throw Error('请先退出模型页再发送消息。')
     // A selected avatar applies to this message only. It cannot silently
     // change addressee after a roster update, or override an explicit @.
     if(q.point&&/[@＠]/u.test(q.text))throw Error('已点选发言人，请取消头像点名后再手写点名。')
     const point=q.point?floorMember(c,h,q.point):undefined
     const round=roundAction(h,q.action,q.text)
     const questionText=round?'请简要汇报当前局势与下一步建议。':q.text
     const dispatch=q.action!=='say'&&!round&&shouldDispatch(c,h,questionText,q.action==='order')
      if(!dispatch)h.introduction=undefined
     if(h.mode!=='hall')h.mode='chat'
     if(l!==true&&(h.mode==='hall'||dispatch)){
       reply(q,'busy','正在办理……',point)
       const draft=await convene(c,h,questionText,s,round&&q.text==='one',dispatch,point)
       const result=await receipt(draft)
       check()
       a.book=read(key)
       if(h.mode==='hall'&&!dispatch&&h.at){
         // One speaker per view. Prev/next walks the committed minutes, so
         // the avatar always matches and even long meetings stay readable.
         reply(q,'view',describe(a.book,h).body||result)
       }else reply(q,'done',result)
       return
     }
     const group=h.mode==='hall'?meeting(c):undefined
     const speakers=group?(round&&q.text==='one'?group.members:[point||group.queue[0]||group.members[0]]):[who]
     if(group?.stage==='休会')throw Error('会议已休会，请先复会。')
     const r=group||privateRoom(c,who)
     const before={...r,messages:r.messages.slice()}
     const question=addMsg(c,r,'chair',questionText,'','游戏内私聊')
     question.discuss=true
     question.recipients=speakers
     if(l!==true)persist(c)
     reply(q,'busy','正在听取意见……',point)
     const profile=tuning(a.p,speakers.length===1?c.roles.find(x=>x.id===speakers[0]):undefined)
     const result=await ask(c,before,speakers,questionText,profile,ctl.signal,event=>{
       if(event.type==='speech'&&speakers.includes(event.role))s.emit(event.delta,event.role)
     },true,false)
     if(active?.ctl!==ctl||ctl.signal.aborted)return
     const speeches=result.speeches.filter(v=>speakers.includes(v.role)&&v.body.trim())
     if(!speeches.length)throw Error('empty')
     // Re-read on completion so telemetry and simultaneous web conversations
     // cannot be rolled back by a slow model. Never create orders here.
     const fresh=l===true?c:read(c.id)
     const room=fresh.rooms.find(x=>x.id===r.id)
     if(!scene(q)||!room||selected(fresh,h).id!==who||room.messages.at(-1)?.id!==question.id||fresh.turn!==q.turn&&l!==true)throw Error('changed')
     const lines=speeches.map((v,i)=>{
        const line=addMsg(fresh,room,v.role,Array.from(v.body).slice(0,2600).join(''),v.stance,v.stance==='查阅典籍'&&!result.calls?.length?'游戏典籍':services[a.p.provider])
       if(!i&&result.calls)line.calls=result.calls
       if(group){
          if(!i)h.at=line.id
          group.queue=group.queue.filter(k=>k!==v.role)
          if(!group.queue.length)group.queue=group.members.slice()
       }
       return (group?(line.name||'议员')+' · ':'')+line.body
     })
     if(l!==true)persist(fresh)
     a.book=fresh
     if(group)reply(q,'view',describe(a.book,h).body)
      else reply(q,'done',lines.join(' · '),undefined,result.readings)
   }catch(err){
     if(active?.ctl===ctl&&!ctl.signal.aborted){
       const changed=err instanceof Error&&err.message==='changed'
       if(changed)link=undefined
       const msg=err instanceof Error&&/^[\u3400-\u9fff]/.test(err.message)&&err.message.length<114&&!/(https?:|[\\/]|sk-)/.test(err.message)?err.message:''
       try{reply(q,'error',changed?'场景、角色或设置已变更，请重连。':msg||'未取得完整回复。请检查连接或切换至离线模式。')}catch{/* never log message content */}
     }
   }finally{
     if(!active||active.ctl===ctl||active.q.session!==q.session)inFlight.delete(key)
     if(active?.ctl===ctl)active=undefined
   }
 }
 return function tick(){
   const now=Date.now()
   if(unsent){
     const {q,data,until}=unsent
     // A partial heartbeat is inconclusive. Wait for this exact scene, a new
     // reply (which supersedes this one), or the short expiry above.
     if(now>=until||scene(q)&&publish(data))unsent=undefined
   }
   if(clearAt&&now>clearAt){
     clearAt=0
     const st=fs.lstatSync(faceFile,{throwIfNoEntry:false})
     if(st?.isFile()&&st.size<=50000){
       if(st.mtimeMs+20000>now)clearAt=st.mtimeMs+21000
       else if(!st.size||fs.readFileSync(faceFile,'utf8').startsWith('CCF1\t'))try{fs.unlinkSync(faceFile)}catch{/* game just read the preview */}
     }
   }
   if(active&&now-lastCheck>1800){
     lastCheck=now
     if(scene(active.q))missingSince=0
     else if(!missingSince)missingSince=now
     else if(now-missingSince>3400){cancel();link=undefined}
   }
   if(!active&&!expires){
     // Wipe abandoned replies left across a stop/start, even if the game
     // exited between completion and receipt.
     const old=fs.lstatSync(here('chat_reply'),{throwIfNoEntry:false})
     if(old?.isFile()&&old.size>0&&old.size<=24576)expires=old.mtimeMs+30000
   }
   if(expires&&now>expires&&!active){
     expires=0
     try{fs.unlinkSync(here('chat_reply'))}catch{/* no retained response */}
   }
   try{paste(now)}catch{/* transient game ticket or application change */}
   const st=fs.lstatSync(file,{throwIfNoEntry:false})
   if(!st?.isFile()||st.size<30||st.size>3600||now-st.mtimeMs< -1500)return
   if(now-st.mtimeMs>20000){
     if(now-st.mtimeMs>30000&&parseNative(fs.readFileSync(file,'utf8'))&&fs.lstatSync(file,{throwIfNoEntry:false})?.mtimeMs===st.mtimeMs)fs.unlinkSync(file)
     return
   }
   const marker=st.mtimeMs+'/'+st.size
   if(marker===seen)return
   const q=parseNative(fs.readFileSync(file,'utf8'))
   if(!q)return
   if(q.session===session&&q.serial<=serial){seen=marker;return}
   const live=scene(q)
   if(!live)return
   const id=stamp(q)
   if(q.action!=='hello'&&(!link||link.token!==q.token||link.key!==id)){
     seen=marker;answer(q,'error','-','议会','-','连接已过期，请重新打开窗口。');expires=now+20000;return
   }
   if(q.action==='hello'){
     cancel()
     if(q.session!==session){front=undefined;pasted=0}
     const book=live===true?(front??=createCampaign({source:'manual',name:'主菜单 · 尚未进入战役',map:'主菜单',turn:0})):attach()
     if(live!==true&&(!match(book,live)||book.turn!==q.turn))return
     const prior=link?.book.id===book.id&&link.book.turn===book.turn&&book.roles.some(x=>x.id===link?.h.role&&!x.archived)?link.h:undefined
     const role=advisor(book)
     link=undefined
     if(!role){reply(q,'error',book.depth==='off'?'本档已关闭建模，请先启用议会。':'尚无当值顾问，请检查议会角色。');seen=marker;return}
     const p=select(q.mode)
     const h:Hall=prior||{mode:'chat',role:role.id,at:''}
     if(h.mode==='profile'){h.mode='setup';h.picker=undefined}
     link={desk:q.text==='desk2',key:id,token:randomBytes(12).toString('hex'),book,h,p}
     const v=describe(book,h,undefined,p)
     const hint=live===true?'主菜单会谈独立于所有存档。您可以问我如何筹划开局。':
       live.kind==='battle'?'已连接本场战斗。可以询问可见敌情、战况与部署建议。':'已连接第 '+live.turn+' 回合。可以向我询问财政、建设或军情。'
     const fallback=q.mode==='codex'?'未检测到 Codex 登录，当前为离线简报。':q.mode==='default'&&settings().provider!=='offline'?'默认服务未就绪，当前为离线简报。':'当前为离线简报。'
     reply(q,h.mode==='chat'?'ready':'view',v.body||hint+(p.provider==='offline'?fallback:''))
   }else if(q.action==='cancel'){
     cancel();reply(q,'stopped','已停止本次回复。')
   }else if(link&&q.action==='nav'&&q.text==='recall'&&q.channel==='battle'){
     cancel()
     void converse(q,link)
   }else if(link&&!active){
     if(inFlight.has(link.book.id))reply(q,'error','本档还有一轮对话，请稍后再试。')
     else void converse(q,link)
   }else return
   session=q.session;serial=q.serial;seen=marker
 }
}
