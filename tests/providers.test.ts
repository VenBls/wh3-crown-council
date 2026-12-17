import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash,randomBytes} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cc-keys-'))
for(const name of ['COUNCIL_HOME','WH3_SAVES','WH3_ROOT'])process.env[name]=dir
delete process.env.OPENAI_API_KEY
const {settings,put,protectedKeys}=await import('../server/db.ts')
const {configureWeb,restoreService,saveService,looksSecret,publicServices}=await import('../server/providers.ts')
const ai=await import('../server/ai.ts')
const {tuning}=await import('../server/tuning.ts')

const fake=()=>randomBytes(28).toString('hex')
const first='https://gateway.invalid/v1',second='http://127.0.0.1:1234/v1',official='https://api.openai.com/v1'
const init=()=>{put('prefs',{provider:'offline',apiModel:'test',model:''});put('protected-api-v1',{});restoreService()}
const noLeaks=(...tokens:string[])=>{
 for(const f of fs.readdirSync(dir)){
    const p=path.join(dir,f)
    if(!fs.lstatSync(p).isFile())continue
    const data=fs.readFileSync(p)
    for(const key of tokens)assert(!data.includes(key),'secret in '+f)
 }
}
const form=(provider:string,base:string)=>({provider,base,revision:publicServices().revision,id:'test',policy:'keep',effort:'auto'})
test('密钥误贴、越权修改官方地址和不完整的设置包被拦截',()=>{
 init()
 for(const s of ['sk-'+fake(),'Bearer '+fake(),fake(),'api_key='+fake()])assert(looksSecret(s))
 for(const s of ['给朕找个顾问','保留 5000 金币','谈一谈艾瑞安的生平'])assert(!looksSecret(s))
 const current=form('openai',official)
 for(const item of [{...current,key:'unexpected'},{...current,id:'sk-'+fake()},{...current,policy:'new'},{}])assert.throws(()=>saveService(item))
 assert.throws(()=>saveService({...current,base:first}),/官方地址/)
 assert.throws(()=>saveService({...current,policy:'none'}),/需要密钥/)
 for(const url of ['http://gateway.invalid','https://user:token@server.invalid','https://invalid/?q=test',first+'/chat/completions']){
    assert.throws(()=>saveService({...form('compatible',url),policy:'none'}))
 }
 assert.equal(settings().provider,'offline')
})
test('本地兼容服务可免密。切换不会误用另一地址的模型档位',()=>{
 init()
 assert.throws(()=>saveService(form('compatible',second)),/无需密钥/)
 const save={...form('compatible',second),id:'team/model:beta',effort:'high',policy:'none'}
 assert.throws(()=>saveService({...save,revision:''}))
 saveService(save)
 assert.equal(settings().baseURL,second)
 assert.equal(tuning(settings()).effort,'high')
 assert.equal(tuning({...settings(),baseURL:first}).effort,undefined)
 assert.throws(()=>saveService(save),/已更新/)
})
test('Windows 密钥按账户、服务和兼容地址加密，重启复用，不写入明文', {skip:process.platform!=='win32'},()=>{
 init()
 const a=fake(),b=fake()
 configureWeb({prefs:{...settings(),provider:'openai',baseURL:first,compatModel:'local'},key:a,compat:b})
 assert(ai.apiKey===a&&ai.compatKey===b)
 const encrypted=protectedKeys() as {openai:string,compatible:string}
 assert(encrypted.openai&&encrypted.compatible)
 assert(!JSON.stringify(encrypted).includes(a)&&!JSON.stringify(encrypted).includes(b))
 const restarted=spawnSync(process.execPath,['--input-type=module','-e',
   'import {restoreService} from "./server/providers.ts";import * as ai from "./server/ai.ts";import {createHash} from "node:crypto";restoreService();process.stdout.write(createHash("sha256").update(ai.apiKey+"|"+ai.compatKey).digest("hex"))'
 ],{encoding:'utf8',windowsHide:true,timeout:12000})
 assert.equal(restarted.status,0,restarted.stderr)
 assert.equal(restarted.stdout,createHash('sha256').update(a+'|'+b).digest('hex'))
 noLeaks(a,b)
 put('prefs',{...settings(),baseURL:second});restoreService()
 assert(ai.apiKey===a&&!ai.compatKey)
 put('protected-api-v1',{openai:encrypted.compatible,compatible:encrypted.openai});restoreService()
 assert(!ai.apiKey&&!ai.compatKey)
 put('prefs',{...settings(),baseURL:first});put('protected-api-v1',encrypted);restoreService()
 configureWeb({prefs:{...settings(),baseURL:second}})
 restoreService()
 assert(ai.apiKey===a&&!ai.compatKey)
 saveService({...form('openai',official),policy:'forget'});restoreService()
 assert(!ai.apiKey&&!ai.compatKey)
})
test('终端专用密码密文绑定设置版本和目标地址，不能替换或回显', {skip:process.platform!=='win32'},()=>{
 init()
 const secret=fake()
 const save={...form('compatible',first),id:'alpha-mini',policy:'new',effort:'medium',sealed:''}
 const entropy=createHash('sha256').update(['CrownCouncil/terminal/v1',save.revision,save.provider,first].join('\0')).digest()
 const seal=spawnSync(path.resolve('artifacts/CrownCouncil.exe'),['--vault'],{input:Buffer.concat([Buffer.from([1]),entropy,Buffer.from(secret)]),windowsHide:true})
 assert.equal(seal.status,0)
 save.sealed=seal.stdout.toString('base64')
 assert.throws(()=>saveService({...save,base:second}),/解密/)
 assert(!ai.compatKey)
 saveService(save);restoreService()
 assert(ai.compatKey===secret)
 assert.equal(tuning(settings()).compatModel,'alpha-mini')
 assert.equal(tuning(settings()).effort,'medium')
 const after=publicServices()
 assert.deepEqual(after.compatible,{id:save.id,base:first,effort:'medium',key:'saved'})
 for(const v of [secret,save.sealed,(protectedKeys() as {compatible:string}).compatible])assert(!JSON.stringify(after).includes(v))
 assert.throws(()=>saveService(form('compatible',second)),/免密/)
 assert.throws(()=>saveService(save),/已更新/)
 noLeaks(secret)
})
