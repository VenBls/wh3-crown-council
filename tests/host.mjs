import {spawn} from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import {chromium} from 'playwright-core'
import {once} from 'node:events'
export async function testHost({game=false,port=39651}={}){
 const url='http://127.0.0.1:'+port
 const home=fs.mkdtempSync(path.resolve('.local/test-'))
 const env={...process.env,COUNCIL_HOME:home,PORT:''+port}
 if(!game){env.WH3_ROOT=home;env.WH3_SAVES=home}
 delete env.OPENAI_API_KEY;delete env.CODEX_API_KEY
 const child=spawn(process.execPath,['server/index.ts'],{env,windowsHide:true,stdio:['ignore','pipe','pipe']})
 child.stderr.on('data',b=>console.error(b.toString().slice(0,300)))
 let browser
 async function close(){
   await browser?.close()
   if(child.exitCode==null){
     const done=once(child,'exit').catch(()=>{})
     child.kill()
     await done
   }
 }
 try{
  for(let i=0;i<120;i++){
   if(child.exitCode!=null)throw Error('host not started')
   if(await fetch(url+'/api/state').then(s=>s.ok).catch(()=>false))break
   await delay(120)
  }
  const state=async(id='')=>fetch(url+'/api/state'+(id?'?id='+id:'')).then(r=>r.json())
  const post=async(data,s,endpoint='/api/do')=>{
    s=s||await state()
    const response=await fetch(url+endpoint,{method:'POST',headers:{'Content-Type':'application/json','X-Council':s.csrf},body:JSON.stringify({id:s.c.id,rev:s.c.rev,room:s.c.rooms.find(r=>r.mode==='council')?.id,...data})})
    const x=await response.json()
    if(!response.ok)throw Error(x.error||'request failed');return x
  }
  const page=async()=>{
    if(!browser)browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true})
    const p=await browser.newPage({viewport:{width:1440,height:900}})
    p.setDefaultTimeout(6500)
    await p.goto(url)
    await p.waitForSelector('.brand')
    return p
  }
  return {state,post,page,home,url,close}
 }catch(e){await close();throw e}
}

