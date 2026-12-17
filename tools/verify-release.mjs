// Exercise the exact archive in a clean user profile, outside the checkout.
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
import {work,join,exec,npm,release,stem,tar,checkFiles,verifyManifest,sha,write} from './release-utils.mjs'
import {packName} from '../server/installation.ts'
import {assertGameClosed} from './deploy.ts'

const {tmp,finish}=work()
const profile=join(tmp,'独立 用户')
const app=join(profile,'App data'),local=join(profile,'local'),game=join(profile,'Steam 模拟/WH III'),saves=join(app,'The Creative Assembly/Warhammer3')
const env={...process.env,APPDATA:app,LOCALAPPDATA:local,WH3_SAVES:saves,WH3_ROOT:game,COUNCIL_HOME:join(profile,'council'),COUNCIL_FOLIOS:join(profile,'folios'),PORT:'39873'}
for(const name of ['NODE_OPTIONS','NODE_PATH','OPENAI_API_KEY','CODEX_API_KEY','CODEX_HOME','CROWN_COUNCIL_KEY'])delete env[name]
const h='http://127.0.0.1:'+env.PORT
const clean=(exe,args,cwd,opts={})=>exec(exe,args,cwd,{env,stdio:'pipe',encoding:'utf8',...opts}).trim()
async function smoke(dir){
 const exe=join(dir,'runtime/node.exe')
 env.COUNCIL_HOME=join(dir,'.local/council')
 env.COUNCIL_FOLIOS=join(dir,'.local/folios')
 const run=(...args)=>clean(exe,args,dir)
 const install=x=>run('tools/deploy.ts',x)
 const service=x=>run('tools/service.mjs',x)
 for(const d of [saves,app,local,game])fs.mkdirSync(d,{recursive:true})
 write(game,'Warhammer3.exe','')
 write(game,'data/keep.pack','keep')
 write(saves,'save_games/user.save','untouched')
 // Load the WPF XAML and bind its controls. EOF must close the dispatcher
 // without activating any window, connecting a provider or reading real data.
 assert.equal(clean(join(dir,'artifacts/CrownTerminal.exe'),['--pipe'],dir,{input:'',timeout:15000}),'')
 console.log('独立单机包的 WPF 政务终端已完成无窗口启动及退出。')
 const marker=join(game,'data/'+packName)
 assert.equal(install('--path'),game)
 assert.equal(install('--status'),'missing')
 install('--install')
 assert.equal(sha(marker),sha(join(dir,'artifacts/'+packName)))
 assert.equal(sha(join(game,'crown_council/CrownCouncil.exe')),sha(join(dir,'artifacts/CrownCouncil.exe')))
 assert.match(install('--install'),/更新 0 项/)
 const launcher='The Creative Assembly/Launcher/20190104-moddata.dat'
 const row={uuid:packName,game:'warhammer3',packfile:marker,active:true}
 write(app,launcher,JSON.stringify([row]))
 assert.equal(install('--status'),'enabled')
 // No real data.pack in the fixture. The missing roster must not look like an invalid install.
 assert.match(install('--inspect'),/^enabled\s+本机兵种数据版本未知/)

 fs.writeFileSync(join(app,launcher),JSON.stringify([{...row,active:false}]))
 assert.equal(install('--status'),'disabled')
 const lib=run('--input-type=module','-e',[
    'import sharp from "sharp";import {lzma} from "@napi-rs/lzma";import OpenAI from "openai";',
    'const b=Buffer.from("council"), c=await lzma.compress(b);',
    'if(!(await lzma.decompress(c)).equals(b))throw Error("lzma");',
    'const p=await sharp({create:{width:32,height:32,channels:3,background:"#b3936b"}}).webp().toBuffer();',
    'if((await sharp(p).metadata()).format!=="webp"||typeof OpenAI!=="function")throw Error();console.log("passed")'
 ].join('\n'))
 assert.equal(lib,'passed')
 let browser,started=false,client
 try{
   service('start');started=true
   service('start')
   const r=await fetch(h+'/api/state')
   assert.equal(r.status,200)
   const s=await r.json()
   assert(!s.hasReview&&!s.hasKey&&!s.bridge.live&&!s.bridge.canBoot)
   assert.equal(s.bridge.mod,'disabled')
   assert(s.c.source==='demo')
   // Simulate the game mailbox only inside this temporary offline fixture.
   // Validate the server shipped in the ZIP, independently of the checkout.
   const native=async(id,token='-',text='-',op='say')=>{
     const line=(...values)=>values.join('\t')+'\n'
     fs.writeFileSync(join(game,'crown_menu.tsv'),line('CCM3','771-1',12,1,'-','idle','END'))
     fs.writeFileSync(join(game,'crown_chat.tsv'),line('CCN1','frontend','771-1',10,0,id,token==='-'?'hello':op,'offline',token,text,'END'))
     const dest=join(game,'crown_chat_reply.tsv')
     let last='无回信'
     for(let count=0;count<40;count++){
       await new Promise(resolve=>setTimeout(resolve,100))
       if(!fs.existsSync(dest))continue
       const row=fs.readFileSync(dest,'utf8').trimEnd().split('\t')
       if(/^\d+$/.test(row[2])&&/^[a-z]+$/.test(row[3]))last='第 '+row[2]+' 条 '+row[3]
       if(row[2]===String(id)&&!['busy','stream','issued'].includes(row[3]))return row
     }
     throw Error('单机包原生聊天第 '+id+' 条超时，最后状态为 '+last)
   }
   const welcome=await native(1)
   assert.equal(welcome[3],'ready')
   const chat=await native(2,welcome[4],'请介绍如何开始一场战役。')
   assert.equal(chat[3],'done')
   assert.equal(chat[6],'离线')
   assert.match(chat[7],/主菜单/)
   const card=await native(3,chat[4],'card','nav')
   assert.equal(card[3],'view')
   assert.match(card[8],/^card\|/)
   const config=await native(4,card[4],'setup','nav')
   assert.match(config[8],/内政 全自动\|战场 全自动/)
   const next=await native(5,config[4],'two','nav')
   assert.match(next[8],/内政 全自动\|战场 仅重大/)
   const tuning=await native(6,next[4],'profile','nav')
   assert.match(tuning[8],/^profile\|.*当前离线/)
   const back=await native(7,tuning[4],'one','nav')
   assert.match(back[8],/^setup\|.*战场 仅重大/)
   const meeting=await native(8,back[4],'hall','nav')
   assert.match(meeting[8],/^hall\|.*全员发言/)
   const round=await native(9,meeting[4],'one','nav')
   assert.equal(round[3],'view')
   assert.match(round[8],/^hall\|/)
   assert(round[7].length>10)
   assert(!fs.existsSync(join(game,'crown_command.tsv')))
   for(const f of ['crown_chat_reply.tsv','crown_chat.tsv','crown_menu.tsv'])fs.unlinkSync(join(game,f))
   console.log('单机包原生中文会谈、人物、模型、审批、全员发言通过，未产生指令。')
   const exePath=process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe'
   browser=await chromium.launch({executablePath:exePath,headless:true})
   const page=await browser.newPage({viewport:{width:1440,height:900}})
   const errors=[]
   page.on('pageerror',e=>errors.push(e.message))
   page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url())})
   await page.goto(h)
   await page.locator('.brand').waitFor({timeout:10000})
   await page.getByRole('button',{name:'角色库',exact:true}).first().click()
   await page.getByRole('button',{name:'传奇领主',exact:true}).first().waitFor({timeout:6000})
   await page.goto(h+'/atlas.html#hef')
   await page.locator('.cast').first().waitFor({timeout:7500})
   const images=await page.locator('img').evaluateAll(async imgs=>{await Promise.all(imgs.map(i=>i.decode()));return imgs.length})
   assert(images>=10)
   assert.deepEqual(errors,[])
   const expected=(await fetch(h+'/api/service').then(r=>r.json())).instance
   assert(expected)
   client=new Client({name:'verify',version:'1'})
   await client.connect(new StdioClientTransport({command:exe,args:['server/mcp.ts'],cwd:dir,env}))
   assert.equal((await client.listTools()).tools.length,4)
   const archives=await client.callTool({name:'council_archives',arguments:{}})
   assert(!archives.isError)
   assert.equal(JSON.parse(archives.content[0].text).selected,s.c.id)
   console.log('独立运行、无私档、中文路径、原生压缩、头像转码、图鉴、网页和 MCP 已核验。')
 }finally{
    await client?.close()
    await browser?.close()
    if(started)service('stop')
 }
 // Check the distributed archive CLI against a running, WAL-backed database.
 const archive=join(tmp,'档案 目录/王冠议会.ccarchive')
 fs.mkdirSync(path.dirname(archive))
 const migrated=join(tmp,'新伴侣')
 fs.mkdirSync(join(migrated,'tools'),{recursive:true})
 fs.copyFileSync(join(dir,'tools/archive.ts'),join(migrated,'tools/archive.ts'))
 const transfer=(base,...args)=>clean(exe,['tools/archive.ts',...args],base,{env:{...env,COUNCIL_ARCHIVE:archive}})
 let active=false
 try{
   service('start');active=true
   assert.match(transfer(dir,'--backup'),/已备份并校验/)
   const checked=transfer(dir,'--check').split(/\r?\n/)
   const fresh=transfer(migrated,'--check').split(/\r?\n/)
   assert.equal(checked[1],'used');assert.equal(fresh[1],'empty');assert.equal(checked[0],fresh[0])
   assert.match(transfer(migrated,'--restore',checked[0]),/已导入/)
   assert.equal(transfer(migrated,'--check').split(/\r?\n/)[1],'used')
   const original=await fetch(h+'/api/state').then(r=>r.json())
   service('stop');active=false
   env.COUNCIL_HOME=join(migrated,'.local/council')
   env.COUNCIL_FOLIOS=join(migrated,'.local/folios')
   service('start');active=true
   const state=await fetch(h+'/api/state').then(r=>r.json())
   assert.equal(state.c.id,original.c.id)
   assert.equal(state.list.length,original.list.length)
   assert(!state.hasKey&&!state.hasCompat&&!state.bridge.live&&!state.c.session)
   assert(!state.c.orders.some(x=>['pending','sent','passed'].includes(x.status)))
   console.log('在单机包内备份、校验、导入新目录及重新打开网页已核验。')
 }finally{if(active)service('stop')}
 install('--link')
 assert.equal(install('--status'),'companion')
 assert(!fs.existsSync(marker))
 assert.equal(JSON.parse(fs.readFileSync(join(game,'crown_council/installation.json'),'utf8')).mode,'workshop')
 install('--install')
 install('--remove')
 assert.equal(install('--status'),'missing')
 assert.equal(fs.readFileSync(join(game,'data/keep.pack'),'utf8'),'keep')
 assert.equal(fs.readFileSync(join(saves,'save_games/user.save'),'utf8'),'untouched')
 assert(!fs.existsSync(join(local,'CrownCouncil/companion.txt')))
 console.log('模拟安装、重复安装、启停状态、切换工坊伴侣、更新和卸载已核验。')
}
try{
 assertGameClosed()
 const sums=fs.readFileSync(join(release,stem+'-SHA256SUMS.txt'),'utf8').trim().split('\n')
 for(const flavor of ['workshop','win-x64','source']){
    const file=stem+'-'+flavor+'.zip'
    const archive=join(release,file),dir=join(tmp,'解压 测试 '+flavor)
    assert(sums.includes(sha(archive)+'  '+file))
    fs.mkdirSync(dir)
    exec(tar,['-xf',archive,'-C',dir],tmp)
    if(flavor==='workshop'){checkFiles(dir,flavor);console.log('工坊包仅含普通 Mod 与封面。');continue}
    console.log(flavor,verifyManifest(dir,flavor),'个文件完整。')
    if(flavor==='win-x64')await smoke(dir)
    if(flavor==='source'&&!process.argv.includes('--skip-rebuild')){
       const cmd=(...argv)=>exec(process.execPath,[npm,...argv],dir,{env:{...process.env,WH3_ROOT:game,WH3_SAVES:saves},timeout:600000})
       cmd('ci','--no-audit','--no-fund','--prefer-offline')
       cmd('run','verify')
    }
 }
 console.log('分发包检查完成。')
}finally{finish()}
