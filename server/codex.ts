import {execFileSync,spawn} from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {randomUUID} from 'node:crypto'
import {storeDir} from './paths.ts'
import type {Reasoning} from '../shared/model.ts'
import {codexDialogue,availableModels} from './codex-stream.ts'
// Steam starts the game with its own inherited PATH, which often lacks
// the Codex desktop CLI. Ask Windows for this user's installed package,
// not the currently open applications or the contents of the auth store.
export function cliPath(){
 const opts={encoding:'utf8',windowsHide:true,timeout:4500,stdio:'pipe'} as const
 if(process.platform!=='win32'){
   try{return execFileSync('which',['codex'],opts).trim().split(/\r?\n/)[0]}catch{return ''}
 }
 const sys=path.resolve(process.env.SystemRoot||'C:/Windows','System32')
 try{
   const names=execFileSync(path.join(sys,'where.exe'),['$PATH:codex.exe'],opts).trim().split(/\r?\n/)
   const cli=names.find(n=>path.isAbsolute(n)&&path.basename(n).toLowerCase()==='codex.exe'&&fs.existsSync(n))
   if(cli)return cli
 }catch{/* The Store application need not be on PATH. */}
 try{
   const app=execFileSync(path.join(sys,'WindowsPowerShell','v1.0','powershell.exe'),
      ['-NoProfile','-NonInteractive','-Command','[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-AppxPackage -Name OpenAI.Codex | Select-Object -First 1 -ExpandProperty InstallLocation'],opts).trim().replace(/^\uFEFF/,'')
   if(!path.isAbsolute(app)||!/^OpenAI\.Codex_[\d.]+_[^\\/\r\n]+$/i.test(path.basename(app)))return ''
   const bin=path.join(app,'app','resources','codex.exe')
   return fs.statSync(bin).isFile()?bin:''
 }catch{return ''}
}
export const cli=cliPath()
function env(){
 const result={...process.env}
 for(const k of Object.keys(result))if(/^(OPENAI_|CODEX_API_KEY|CODEX_THREAD_ID|CODEX_INTERNAL_ORIGINATOR_OVERRIDE|CODEX_APPROVAL_POLICY|CODEX_SANDBOX|CODEX_CI|CODEX_MANAGED_BY_NPM)/i.test(k))delete result[k]
 return result
}
let checked=0,status:'none'|'key'|'chatgpt'='none'
export function auth(recheck=false):typeof status{
 if(!cli)return 'none'
 if(!recheck&&checked>Date.now()-60000)return status
 checked=Date.now();status='none'
 const p=spawnStatus()
 if(/logged in using chatgpt/i.test(p))status='chatgpt'
 else if(/api key/i.test(p))status='key'
 return status
}
import {spawnSync} from 'node:child_process'
function spawnStatus(){
 const q=spawnSync(cli,['login','status'],{windowsHide:true,encoding:'utf8',env:env(),timeout:5000})
 return q.status===0?String(q.stdout)+String(q.stderr):''
}
export async function codexModels(abort:AbortSignal){
 if(!cli||auth()!=='chatgpt')return []
 return availableModels(cli,env(),storeDir,AbortSignal.any([abort,AbortSignal.timeout(6500)]))
}
// Never handle OAuth tokens. Run the installed CLI with the same user's ChatGPT login.
export async function codexRequest(question:string,model:string,signal:AbortSignal,schema?:Record<string,unknown>,stream?:{rules:string,delta:(text:string)=>void},usage?:(raw:unknown)=>void,effort:Reasoning='low'){
 if(!cli)throw Error('找不到 Codex CLI，请安装后重启议会服务')
 if(auth(true)!=='chatgpt')throw Error('未检测到 ChatGPT 登录。请在本机 Codex 中使用 ChatGPT 登录，或手动切换服务。不会改用付费 API。')
 const dir=path.join(storeDir,'inference',randomUUID())
 fs.mkdirSync(dir,{recursive:true})
 try{
   if(stream&&schema)return await codexDialogue(cli,env(),dir,stream.rules,question,model,schema,signal,stream.delta,usage,effort)
   const args=['exec','--ignore-user-config','--skip-git-repo-check','--ephemeral','--sandbox','read-only','--disable','shell_tool','--disable','plugins','--disable','multi_agent','--disable','unified_exec','-c','web_search="disabled"','-c','model_reasoning_effort='+JSON.stringify(effort),'--color','never','--json']
   if(schema){
     fs.writeFileSync(path.join(dir,'format.json'),JSON.stringify(schema))
     args.push('--disable','image_generation','--output-schema','format.json','-o','answer.json')
   }else args.push('--enable','image_generation')
   if(model)args.push('-m',model)
   args.push('-')
   let thread='',ok=false,generated=false,limited=false
   await new Promise<void>((resolve,reject)=>{
     if(signal.aborted)return reject(Error('请求已取消'))
     const child=spawn(cli,args,{cwd:dir,env:env(),windowsHide:true,stdio:['pipe','pipe','ignore'],signal})
     let buf='',aborted=false
     child.on('error',()=>{aborted=true})
     child.stdin.on('error',()=>{})
     child.stdout.setEncoding('utf8')
     child.stdout.on('data',(data:string)=>{
        buf+=data
        const lines=buf.split('\n');buf=lines.pop()||''
        if(buf.length>2e6)buf=''
        for(const l of lines)try{
           const ev=JSON.parse(l)
           if(ev.type==='thread.started')thread=ev.thread_id
           if(ev.type==='turn.completed'){ok=true;usage?.(ev.usage)}
           if(ev.type==='item.completed'&&ev.item?.tool==='image_generation')generated=true
           if(['error','turn.failed'].includes(ev.type)&&/usage limit|rate limit|quota|credits/i.test(l))limited=true
        }catch{}
     })
     child.on('close',code=>{
       if(signal.aborted||aborted)return reject(Error('Codex 已停止或超时'))
       if(limited)return reject(Error('Codex 额度或速率受限，请稍后再试。未切换到付费 API。'))
       if(code||!ok)return reject(Error('Codex 未完成回复，请检查当前登录、模型权限、网络或剩余额度。未改用 API。'))
       resolve()
     })
     child.stdin.end(question)
   })
   if(schema){
      const file=path.join(dir,'answer.json')
      if(!fs.existsSync(file))throw Error('未收到 Codex 结构化数据')
      return fs.readFileSync(file,'utf8')
   }
   if(!generated||!/^[a-f0-9-]{36}$/.test(thread))throw Error('该 Codex 会话未返回绘图结果，未调用 API')
   const images=path.join(process.env.CODEX_HOME||path.join(os.homedir(),'.codex'),'generated_images',thread)
   const files=fs.existsSync(images)?fs.readdirSync(images,{withFileTypes:true}).filter(f=>f.isFile()&&/^[a-z0-9_-]+\.(png|webp|jpe?g)$/i.test(f.name)):[]
   if(files.length!==1)throw Error('当前绘图请求未取得唯一的人物头像，请检查 Codex 图像生成权限')
   const file=path.join(images,files[0].name)
   if(fs.statSync(file).size>25000000)throw Error('生成图片过大')
   return fs.readFileSync(file).toString('base64')
 }finally{fs.rmSync(dir,{recursive:true,force:true,maxRetries:2})}
}

