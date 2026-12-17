import {createHash} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import path from 'node:path'
import {z} from 'zod'
import {root} from './paths.ts'
import {apiKey,compatKey,safeBase,setKey,setCompat} from './ai.ts'
import {commitService,protectedKeys,settings} from './db.ts'
import {endpoint,tuning} from './tuning.ts'
import {prefs,type Prefs,type Reasoning} from '../shared/model.ts'
import {ensure} from './council.ts'
import {auth} from './codex.ts'
import {revoke} from './steward.ts'

const baseOfficial='https://api.openai.com/v1'
type Provider='openai'|'compatible'
const piece=z.string().regex(/^[a-zA-Z0-9+/=]{24,5000}$/)
const protectedShape=z.object({openai:piece.optional(),compatible:piece.optional()})
type Locked=z.infer<typeof protectedShape>
function stored():Locked{
 const l=protectedShape.safeParse(protectedKeys())
 ensure(l.success,'无法读取本机加密配置。请先检查本机伴侣数据。')
 return l.data
}
function vault(action:1|2,provider:Provider,base:string,value:string,transport?:string){
 const official=provider==='openai'
 const entropy=createHash('sha256').update(transport||'CrownCouncil/key/v1\0'+provider+'\0'+(official?baseOfficial:safeBase(base))).digest()
 const raw=Buffer.from(value||'',action===2?'base64':'utf8')
 const packet=Buffer.concat([Buffer.from([action]),entropy,raw])
 raw.fill(0)
 // This helper runs from the companion, never from a name supplied by a mod.

 const result=spawnSync(path.join(root,'artifacts','CrownCouncil.exe'),['--vault'],{
   cwd:root,windowsHide:true,shell:false,timeout:4500,maxBuffer:8192,
   stdio:['pipe','pipe','ignore'],input:packet,
   env:{SystemRoot:process.env.SystemRoot,LOCALAPPDATA:process.env.LOCALAPPDATA,TEMP:process.env.TEMP,USERPROFILE:process.env.USERPROFILE}
 })
 packet.fill(0)

 ensure(!result.error&&result.status===0&&result.stdout?.length,
    action===2?'原密钥无法解密，请用原 Windows 用户或重新填写。':'本机加密不可用，密钥未保存。请检查 Windows 伴侣。')
 const answer=result.stdout.toString(action===2?'utf8':'base64')
 result.stdout.fill(0)
 return answer
}
export function restoreService(){
 const p=settings()
 setKey(process.env.OPENAI_API_KEY||'');setCompat('')
 let l:Locked
 try{l=stored()}catch{console.warn('本机加密配置不可用。');return}
 if(l.openai)try{setKey(vault(2,'openai','',l.openai))}catch{console.warn('无法解密官方服务密钥，请重新设置。')}
 if(l.compatible&&p.baseURL)try{setCompat(vault(2,'compatible',p.baseURL,l.compatible),safeBase(p.baseURL))}catch{console.warn('无法解密兼容服务密钥，请重新设置。')}
}
export function looksSecret(v:string){
 return /(?:\bsk-[\w-]{8,}|\bbearer\s+\S{8,}|\b(?:github_pat_|gh[pousr]_|AIza)[\w-]{12,}|\b(?:api[_ -]?key|access[_ -]?token)\s*[:=]\s*\S{8,}|^[a-zA-Z0-9_.+=-]{44,}$)/i.test(v.trim())
}
const model=(id:string,official:boolean)=>{
 ensure(!looksSecret(id)&&/^[a-z0-9][a-z0-9:._/-]{0,119}$/i.test(id)&&!id.includes('..')&&!id.includes('//')&&(!official||(!id.includes('/')&&id.length<=90)),'请填写有效的模型 ID，密钥请用专用按钮。')
 return id
}
function address(v:string){
 ensure(v.length<=280&&!v.includes('|')&&!looksSecret(v)&&!/[\s\x00-\x1f\\]/.test(v),'请检查服务地址，勿在其中填写密钥。')
 const value=safeBase(v)
 ensure(!/\/(?:chat\/completions|responses|images\/generations)$/i.test(value),'请填 Base URL，去掉接口末尾的具体方法。')
 ensure(value.length<=280,'地址过长。')
 return value
}
function typedKey(value:unknown,provider:Provider,base:string){
 if(value===undefined||value==='')return
 ensure(typeof value==='string'&&/^[!-~]{1,1200}$/.test(value.trim())&&!value.includes('://')&&(provider!=='openai'||value.trim().length>=10),'请检查密钥格式。')
 return vault(1,provider,base,value.trim())
}
type Edit={openai?:string|null,compatible?:string|null}
function commit(p:Prefs,edit:Edit,profile?:{route:string,effort?:Reasoning}){
 const locked=stored()
 const changed=p.baseURL!==settings().baseURL
 let first=apiKey,second=compatKey
 if(edit.openai!==undefined){
    first=edit.openai?vault(2,'openai','',edit.openai):''
    locked.openai=edit.openai||undefined
 }
 if(changed||edit.compatible!==undefined){
    second=edit.compatible?vault(2,'compatible',p.baseURL,edit.compatible):''
    locked.compatible=edit.compatible||undefined
 }
 // No change to the running connection if validation, encryption or commit fails.
 commitService(p,locked,profile)
 setKey(first);setCompat(second,p.baseURL)
 revoke()
}
export function configureWeb(b:Record<string,unknown>){
 const p=prefs.parse(b.prefs)
 if(p.baseURL||p.provider==='compatible'||p.imageHost==='compatible')p.baseURL=address(p.baseURL)
 ensure(p.provider!=='compatible'||p.compatModel,'请指定兼容服务的文本模型')
 for(const field of [p.model,p.apiModel,p.compatModel,p.imageModel])ensure(!looksSecret(field),'请勿将密钥写入模型名。')
 const openai=typedKey(b.key,'openai','')
 const compatible=typedKey(b.compat,'compatible',p.baseURL)
 commit(p,{openai:openai??(b.clear===true?null:undefined),compatible:compatible??(b.clearCompat===true?null:undefined)})
}
// The terminal is a child process with private, inherited pipes. A password
// field is sealed *before* transmission for the particular settings snapshot.
// Rebind to the normalized endpoint before committing to disk.
const revision=()=>createHash('sha256').update(JSON.stringify([settings(),protectedKeys()])).digest('hex')
export function publicServices(){
 const p=settings()
 const codex=tuning({...p,provider:'codex'}),locked=stored()
 const status=(which:Provider,key:string)=>key?locked[which]?'saved':'memory':locked[which]?'locked':'none'
 function details(which:Provider){
   const active=tuning({...p,provider:which}),official=which==='openai'
   const id=official?active.apiModel:active.compatModel,base=official?baseOfficial:p.baseURL
   return {base:looksSecret(base)?'':base,id:looksSecret(id)?'':id,effort:active.effort||'auto',key:status(which,official?apiKey:compatKey)}
 }
 return {revision:revision(),current:p.provider,openai:details('openai'),compatible:details('compatible'),
    codex:{id:codex.model,effort:codex.effort||'auto',ready:auth()==='chatgpt'}}
}
const input=z.object({
 revision:z.string().regex(/^[a-f0-9]{64}$/), provider:z.enum(['openai','compatible','codex','offline']),
 id:z.string().max(120).default(''),base:z.string().max(280).default(''),
 effort:z.enum(['auto','low','medium','high','xhigh','max','ultra']).default('auto'),
 policy:z.enum(['keep','new','none','forget']).default('keep'),sealed:piece.optional()
}).strict()
export function saveService(data:unknown){
 const parsed=input.safeParse(data)
 ensure(parsed.success,'请检查模型、服务地址和推理档位。')
 const b=parsed.data,which=b.provider,p=settings(),official=which==='openai'
 ensure(revision()===b.revision,'服务设置已更新，请重新打开。')
 const effort=b.effort==='auto'?undefined:b.effort
 const edits:Edit={}
 if(which==='openai'||which==='compatible'){
    if(b.policy==='forget'){
       commit(p,{[which]:null})
       return '已清除本机保存的密钥。'
    }
    ensure((!official||b.base===baseOfficial),'官方地址不可更改。')
    const base=official?baseOfficial:address(b.base),same=official||base===p.baseURL
    const text=model(b.id.trim(),official)
    ensure(effort!=='ultra'&&(official||effort!=='max'),'请重新选择推理档位。')
    ensure((b.policy==='new')===!!b.sealed,'密钥输入有误，请重新填写。')
    if(b.policy==='new'){
       const scope=['CrownCouncil/terminal/v1',b.revision,which,b.base].join('\0')
       const plain=vault(2,which,base,b.sealed!,scope)
       edits[which]=typedKey(plain,which,base)
       ensure(edits[which],'请填写新密钥。')
    }else if(b.policy==='none'){
       ensure(!official,'官方 API 需要密钥。')
       edits.compatible=null
    }else{
       ensure(same||!compatKey&&!stored().compatible,'服务地址已改变，请重新粘贴密钥或选择免密。')
       if(official)ensure(apiKey,'请先粘贴官方密钥。')
       else ensure(compatKey,stored().compatible?'原密钥无法解密。请重新粘贴或选择免密。':'请粘贴密钥，或明确选择此服务无需密钥。')
    }
    if(official)p.apiModel=text
    else{p.baseURL=base;p.compatModel=text;if(!same)p.requestUsage=false}
 }else{
    ensure(b.policy==='keep'&&!b.sealed,'此服务无需 API 密钥。')
    if(which==='codex')p.model=b.id.trim()?model(b.id.trim(),true):''
 }
 p.provider=which
 const valid=prefs.safeParse(p)
 ensure(valid.success,'模型名格式不正确。')
 commit(valid.data,edits,which==='offline'?undefined:{route:endpoint(p),effort})
 return '已保存。新消息将使用所选服务。'
}
