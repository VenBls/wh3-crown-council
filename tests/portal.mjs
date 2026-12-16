import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {testHost} from './host.mjs'
const h=await testHost({port:39662})
try{
 const box=k=>path.join(h.home,'crown_'+k+'.tsv')
 const write=(k,...rows)=>fs.writeFileSync(box(k),rows.map(r=>r.split(' ').join('\t')).join('\n')+'\n')
 const s=await h.state()
 await h.post({op:'configure',prefs:{...s.settings,provider:'offline'}})
 const p=await h.page(),errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 const send=nonce=>h.post({nonce},undefined,'/api/entry')
 function ticket(kind,sid,k=1,at=Date.now()){
   const nonce=sid+'-'+k
   write('open',['CCE1',kind,sid,6,Math.floor(at/1000),nonce,'END'].join(' '))
   return nonce
 }
 async function open(nonce){
   await p.goto('about:blank')
   const response=p.waitForResponse(r=>r.url().endsWith('/api/entry'))
   await p.goto(h.url+'/#game='+nonce)
   const r=await response
   assert.equal(r.status(),200)
   assert(!p.url().includes(nonce))
   assert.equal(fs.readFileSync(box('open_ack'),'utf8').trim(),'CCE1\t'+nonce+'\topened\tEND')
   await assert.rejects(send(nonce),/过期/)
   return r.json()
 }
 write('menu','CCM3 12345-9 7 1 - idle END')
 const front=await open(ticket('frontend','12345-9'))
 assert.equal(front.kind,'frontend')
 await p.getByRole('dialog').getByText('主菜单已就绪').waitFor()
 write('state','CC1 campaign 12345-10 - wh2_main_hef_eataine 2 19 1 7907 1849','R city province 0 2','T ready 0 none -','END 19')
 await assert.rejects(send(ticket('frontend','12345-9',2)),/离开/)
 await assert.rejects(send(ticket('campaign','12345-11')),/切换/)
 await assert.rejects(send(ticket('campaign','12345-10',1,Date.now()-200000)),/过期/)
 await assert.rejects(send(ticket('campaign','12345-10',2)+'9'),/过期/)
 const camp=await open(ticket('campaign','12345-10',3))
 assert.equal(camp.turn,2);assert.equal(camp.session,'12345-10')
 await p.getByText('已接回'+camp.name+' · 第 2 回合').waitFor()
 const ready=await h.state()
 assert(ready.bridge.match&&ready.c.id===camp.id&&ready.c.source==='live')
 write('state','CC1 battle 12345-12 - wh2_main_hef_eataine 0 19 1 - -','Q deployment 1 - 守城演练 0',
  'U 1002 elf_inf 0 1 100 0 1 0 0 0 0 0 0 -20 7 0 120 33 - 20 grass','S 6 ok','END 19')
 await assert.rejects(send(ticket('campaign','12345-10',4)),/切换/)
 const bat=await open(ticket('battle','12345-12'))
 assert.equal(bat.kind,'battle')
 await p.getByText('已连接本场战术厅，部队仍由原指挥方控制').waitFor()
 const field=await h.state()
 assert(field.bridge.match&&field.c.source==='encounter'&&field.c.id!==camp.id)
 assert(!(await h.state(camp.id)).bridge.match)
 assert(!fs.existsSync(box('command'))&&!fs.existsSync(box('load')))
 assert.deepEqual(errors,[])
 console.log('游戏按钮唤起主菜单、战役、战术厅，错档、过期及重复票据均被拒绝。全程无游戏指令。')
}finally{await h.close()}
