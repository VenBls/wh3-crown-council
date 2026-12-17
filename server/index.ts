import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import {createHash,randomBytes} from 'node:crypto'
import {ZodError} from 'zod'
import {current,list,read,seed,settings,templates,poll,put,resumeBookmark} from './db.ts'
import {root,storeDir} from './paths.ts'
import {command,fromFile} from './commands.ts'
import {auth} from './codex.ts'
import {apiKey,cli,compatKey,illustrate} from './ai.ts'
import {applyLive,status,liveState} from './bridge.ts'
import {loadPending} from './menu.ts'
import {nativeMailbox} from './native.ts'
import {terminalListener} from './terminal-link.ts'
import {restoreService} from './providers.ts'
import {enter,watchWorkshop} from './portal.ts'
import {decode,digest,maxSave,previewSaves,scan} from './saves.ts'
import {folioIndex} from './folios.ts'
import {field} from './director.ts'
import {roleSchema} from '../shared/model.ts'
import {ensure} from './council.ts'
const port=Number(process.env.PORT||37831),dir=path.join(root,'dist')
const bookDir=path.join(root,'docs','验收','伊泰恩')
const hasReview=fs.existsSync(path.join(bookDir,'index.html'))
const csrf=randomBytes(24).toString('hex')
const managed=process.argv.includes('--managed')
const identity=createHash('sha256').update(JSON.stringify([root,storeDir])).digest('hex')
const admin=managed?randomBytes(32).toString('hex'):''
const instance=randomBytes(16).toString('hex')
const controlFile=path.join(storeDir,'service-'+port+'.json')
import {traces} from './db.ts'
function view(key:string){
 const c=read(key),bridge=status(c)
 if(bridge.live)applyLive(c,bridge.live)
 return {c,bridge,hasTrack:c.source==='encounter'&&traces.has(c.id),field:field(c.id),settings:settings(),hasKey:!!apiKey,hasCompat:!!compatKey,hasCodex:!!cli,codexAuth:auth(),list:list().map(x=>{
  if(x.source!=='encounter')return x
  const a=x.id===c.id?c:read(x.id)
  return {...x,date:a.report?.since||a.created,ended:!!a.report?.finished,outcome:a.battle?.result?.verdict}
 }),templates:templates()}
}
async function body(req:http.IncomingMessage,limit=100000){
 const buffers:Buffer[]=[];let n=0
 for await (const data of req){n+=data.length;ensure(n<=limit,'文件或请求过大');buffers.push(data)}
 return Buffer.concat(buffers)
}
const formats:Record<string,string>={'.css':'text/css','.html':'text/html','.js':'text/javascript','.webp':'image/webp','.svg':'image/svg+xml','.woff2':'font/woff2','.png':'image/png'}
const avatarDir=path.join(storeDir,'portraits')
fs.mkdirSync(avatarDir,{recursive:true})
restoreService()
seed()
const checkWorkshop=watchWorkshop(managed,port)
setInterval(()=>{try{poll();checkWorkshop?.()}catch(e){console.warn('轮询暂缓',String(e).slice(0,120))}},850).unref()
const inFlight=new Set<string>()
let stopDesktop:(()=>void)|undefined
if(port===37831||process.env.WH3_ROOT&&process.env.COUNCIL_HOME){
 const tick=nativeMailbox(inFlight)
 const desktop=process.platform==='win32'?terminalListener(inFlight):undefined
 stopDesktop=desktop?.stop
 if(desktop)setInterval(()=>{try{desktop()}catch{/* loading screen or locked heartbeat */}},250).unref()
 setInterval(()=>{try{tick()}catch{/* a scene transition or a shared mailbox may be in flight */}},240).unref()
}
const server=http.createServer(async(req,res)=>{
 res.setHeader('Content-Security-Policy',"default-src 'self'; connect-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'")
 res.setHeader('X-Content-Type-Options','nosniff')
 res.setHeader('Cache-Control','no-store')
 function json(obj:unknown){res.setHeader('Content-Type','application/json; charset=utf-8');res.end(JSON.stringify(obj))}
 const signal=new AbortController()
 res.on('close',()=>{if(!res.writableEnded)signal.abort()})
 try{
   ensure(req.headers.host==='127.0.0.1:'+port||req.headers.host==='localhost:'+port,'不接受该主机')
   const url=new URL(req.url||'/','http://127.0.0.1')
   const p=url.pathname
   // A link clicked in a messenger can navigate to a document, never the API.
   const pageLink=req.method==='GET'&&req.headers['sec-fetch-mode']==='navigate'&&req.headers['sec-fetch-dest']==='document'&&
     ['/','/atlas.html','/annals.html','/embers.html','/lysean.html','/review/','/review/index.html','/review/field.html','/review/branches.html'].includes(p)
   if(!pageLink){
     ensure(!req.headers.origin||req.headers.origin==='http://'+req.headers.host,'只支持同源访问')
     ensure(!req.headers['sec-fetch-site']||['same-origin','none'].includes(String(req.headers['sec-fetch-site'])),'禁止跨站访问')
   }
   if(p==='/api/service'){
     if(req.method==='GET')return json({product:'crown-council',identity,managed,instance})
     ensure(req.method==='POST'&&managed&&!!admin&&req.headers['x-council-control']===admin,'本机服务控制凭据不匹配')
     ensure(!inFlight.size&&!loadPending()&&!liveState()&&!list().some(r=>field(r.id)||read(r.id).orders.some(o=>o.status==='sent')),'仍连接游戏、发言中或有未完成的操作，请稍后再停服')
     json({stopped:true})
     stopDesktop?.()
     server.close()
     return
   }
   if(req.method==='GET'){
     const key=url.searchParams.get('id')||current()
     if(p==='/api/state')return json({...view(key),csrf,hasReview})
     if(p==='/api/track'){
       const c=read(key)
       ensure(c.source==='encounter'&&!c.multi,'请选择单机战报')
       return json(traces.get(c.id))
     }
     if(p==='/api/pulse'){const c=read(key);return json({field:field(c.id),rev:c.rev,telemetry:c.telemetry,bridge:status(c),service:csrf.slice(0,10)})}
     if(p==='/api/files'){
       const resume=url.searchParams.get('resume')
       if(resume)ensure(resume===current(),'请在当前档案中继续战役')
       return json(url.searchParams.has('preview')?await previewSaves(signal.signal,folioIndex(),resume?{campaign:read(resume),bookmark:resumeBookmark}:undefined):scan())
     }
     if(hasReview&&p.startsWith('/review/')){
       const page=p.slice('/review/'.length)||'index.html'
       ensure(/^(?:(?:index|field|branches)\.html|book\.css|view\.js|(?:chronicle|checksums)\.txt|[a-z0-9-]+\.(?:png|webp))$/.test(page),'复盘路径无效')
       const source=path.join(bookDir,page)
       if(!fs.existsSync(source)||!fs.lstatSync(source).isFile()){res.statusCode=404;return res.end('404')}
       res.setHeader('Content-Type',formats[path.extname(source)]||'text/plain; charset=utf-8')
       return fs.createReadStream(source).pipe(res)
     }
     const icon=/^\/portrait\/([a-f0-9]{64})$/.exec(p)
     let file=icon?path.join(avatarDir,icon[1]):path.resolve(dir,p==='/'?'index.html':'.'+p)
     ensure(icon||file.startsWith(dir+path.sep),'路径无效')
     if(!fs.existsSync(file)||!fs.statSync(file).isFile()){res.statusCode=404;return res.end('404')}
     res.setHeader('Content-Type',icon?'image/webp':formats[path.extname(file)]||'application/octet-stream')
     if(icon||p.startsWith('/assets/')||p.startsWith('/art/'))res.setHeader('Cache-Control','private, max-age=86400')
     return fs.createReadStream(file).pipe(res)
   }
   ensure(req.method==='POST'&&req.headers['x-council']===csrf,'本地服务已重启，请刷新网页')
   if(p==='/api/entry'){
     const incoming=JSON.parse((await body(req,320)).toString('utf8'))
     return json(enter(incoming.nonce))
   }
   if(p==='/api/import'){
     const name=path.basename(url.searchParams.get('name')||'')
     ensure(/\.save(_multiplayer)?$/i.test(name)&&name.length<=240,'仅支持 .save 和 .save_multiplayer')
     let data
     try{data=await decode(await body(req,maxSave),name)}catch{throw Error('无法解析该存档，请使用完整的《战锤 3》战役存档。')}
     const c=fromFile(data);put('last',c.id);return json({id:c.id})
   }
   if(p==='/api/illustrate'){
      const v=JSON.parse((await body(req)).toString('utf8'))
      const c=read(v.id)
      ensure(c.depth!=='off'&&c.rev===v.rev&&!inFlight.has(c.id),'战役有变化或已有请求，请重试')
      inFlight.add(c.id)
      try{
        const image=await illustrate(settings(),c,roleSchema.partial().parse({...v.role,name:v.role?.name||undefined,title:v.role?.title||undefined}),String(v.idea||'').slice(0,500),signal.signal)
        const key=digest(image);fs.writeFileSync(path.join(avatarDir,key),image);return json({key})
      }finally{inFlight.delete(c.id)}
   }
   if(p==='/api/avatar'){
     const image=await body(req,3*1024*1024)
     ensure(image.toString('ascii',0,4)==='RIFF'&&image.toString('ascii',8,12)==='WEBP','图片转码失败')
     const key=digest(image)
     fs.writeFileSync(path.join(avatarDir,key),image)
     return json({key})
   }
   ensure(p==='/api/do','没有这个接口')
   const b=JSON.parse((await body(req)).toString('utf8'))
   if(b.op==='loadGame'||b.op==='joinLoad'||b.op==='bootGame'||b.op==='decideVersion'){
     ensure(!inFlight.size,'尚有操作未完成，请稍后再试')
     inFlight.add(b.id)
     try{return json(await command(b,signal.signal))}finally{inFlight.delete(b.id)}
   }
   if(b.op==='say'||b.op==='stewardStep'&&b.action==='consult'){
     ensure(!inFlight.has(b.id),'本档已有一轮发言，稍后再试')
     inFlight.add(b.id)
     try{
       if(req.headers.accept!=='application/x-ndjson')return json(await command(b,signal.signal))
       res.setHeader('Content-Type','application/x-ndjson; charset=utf-8')
       res.flushHeaders()
       const emit=(v:unknown)=>{if(!res.destroyed&&!res.writableEnded)res.write(JSON.stringify(v)+'\n')}
       const result=await command(b,signal.signal,emit)
       emit({type:'done',result});return res.end()
     }finally{inFlight.delete(b.id)}
   }
   return json(await command(b,signal.signal))
 }catch(e){
   if(res.destroyed)return
   const message=e instanceof ZodError?'请检查填写的名称、角色、金额或内容长度':e instanceof Error&&!('code' in e)?e.message:'本机服务暂时无法完成请求，请检查文件权限和配置'
   if(res.headersSent)return res.end(JSON.stringify({type:'error',error:message.slice(0,300)})+'\n')
   res.statusCode=400
   json({error:message.slice(0,300)})
 }
})
server.listen(port,'127.0.0.1',()=>{
  if(managed)fs.writeFileSync(controlFile,JSON.stringify({instance,admin}),{mode:0o600})
  console.log('王冠议会 · http://127.0.0.1:'+port)
})
server.on('close',()=>{
 if(!managed)return
 try{
   if(JSON.parse(fs.readFileSync(controlFile,'utf8')).instance===instance)fs.unlinkSync(controlFile)
 }catch{/* Another process may already own the port. */}
})

