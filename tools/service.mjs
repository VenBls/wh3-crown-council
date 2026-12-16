// Explicit, local start/stop only. Never register a login item or scheduled task.
import {spawn} from 'node:child_process'
import {createHash} from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
const root=path.resolve(import.meta.dirname,'..')
const home=path.resolve(process.env.COUNCIL_HOME||path.join(root,'.local','council'))
const action=process.argv[2]||'start'
const port=Number(process.env.PORT||37831)
const host='http://127.0.0.1:'+port
const api=host+'/api/service'
const id=createHash('sha256').update(JSON.stringify([root,home])).digest('hex')
async function check(){
 try{
   const r=await fetch(api,{signal:AbortSignal.timeout(3500),redirect:'error'})
   if(r.ok&&r.headers.get('content-type')?.includes('application/json')){
     const service=await r.json()
     if(service.product==='crown-council'&&service.identity===id&&service.instance)return service
   }
 }catch(e){
   if(e.cause?.code==='ECONNREFUSED')return null
 }
 throw Error('端口忙碌或被其他服务占用。没有启动新进程。')
}
async function main(){
 if(!Number.isInteger(port)||port<1||port>65535||!['start','stop','status'].includes(action))throw Error('启动参数无效')
 const live=await check()
 if(action==='stop'){
   if(!live)return console.log('议会服务已停止。')
   if(!live.managed)throw Error('这是前台启动的服务，请在原终端正常退出。')
   const key=JSON.parse(fs.readFileSync(path.join(home,'service-'+port+'.json'),'utf8'))
   if(key.instance!==live.instance||!key.admin)throw Error('本机服务实例已更换。')
   const res=await fetch(api,{method:'POST',redirect:'error',signal:AbortSignal.timeout(6000),headers:{'x-council-control':key.admin}})
   const result=await res.json()
   if(!res.ok||result.stopped!==true)throw Error(result.error||'停止失败。')
   for(let i=0;i<20;i++){
      await delay(150)
      if(!await check())return console.log('议会服务已停止。')
   }
   throw Error('服务仍然在线，请稍后再检查。')
 }
 if(live)return console.log('议会已运行。',host)
 if(action==='status')return console.log('议会服务未启动。')
 if(!fs.existsSync(path.join(root,'dist','index.html')))throw Error('请先运行 npm run build。')
 fs.mkdirSync(home,{recursive:true})
 const log=path.join(home,'service.log')
 const fd=fs.openSync(log,'a')
 let child
 try{
   child=spawn(process.execPath,['server/index.ts','--managed'],{cwd:root,windowsHide:true,detached:true,stdio:['ignore',fd,fd],env:{...process.env,COUNCIL_HOME:home,PORT:String(port)}})
 }finally{fs.closeSync(fd)}
 let failed=false
 child.on('error',()=>failed=true)
 child.unref()
 for(let i=0;i<75;i++){
   await delay(180)
   if(await check())return console.log('议会已启动。',host)
   if(failed||child.exitCode!=null)break
 }
 throw Error('未能启动，请查看 '+log)
}
main().catch(e=>{console.error(e.message);process.exitCode=1})
