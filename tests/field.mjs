import {testHost} from './host.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
const h=await testHost({port:39658})
let timer
try{
 const file=path.join(h.home,'crown_state.tsv')
 const command=path.join(h.home,'crown_command.tsv')
 let seq=0,sid='561-7',leased=false
 function tick(){
   const lines=[
    ['CC1','battle',sid,'-','wh2_main_hef_eataine',0,++seq,1,'-','-'],
    ['Q','conflict',1,'-','议会接口隔离测试',0],
    ['U','1002','elf_inf',0,1,100,0,1,0,0,0,0,0,0,-20,7,0,120,33,'-',20,'grass'],
    ['U','1007','elf_cav_horse',0,1,60,leased?60:0,1,0,0,0,0,0,12,24,7,1,60,33,leased?'1007':'-',92,'grass'],
    ['E','1016','other',420,200,40,1,0,0,1,119,'mud'],
    ['S',6,'ok'],['END',seq]]
   fs.writeFileSync(file,lines.map(x=>x.join('\t')).join('\n')+'\n')
 }
 tick()
 timer=setInterval(tick,500)
 const initial=await h.state()
 await h.post({op:'configure',prefs:{...initial.settings,provider:'offline'}})
 await h.post({op:'attach'})
 const p=await h.page(),errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 const click=(name,ctx=p)=>ctx.getByRole('button',{name,exact:true}).first().click()
 const send=async text=>{await p.locator('.composeBox textarea').fill(text);await click('发送')}
 await click('只讨论')
 await send('@副官 让骑兵在外围机动。')
 await p.locator('.callReceipt').filter({hasText:'只讨论'}).waitFor()
 await p.locator('.thinking').waitFor({state:'hidden'})
 assert.equal(await p.locator('.requestField').count(),0)
 assert.equal((await h.state()).c.orders.length,0)
 assert(!fs.existsSync(command))
 await send('@副官 让骑兵在外围机动。')
 await p.locator('.requestField').waitFor()
 assert(!fs.existsSync(command))
 await click('核对并授权 1 队')
 const modal=p.getByRole('dialog')
 assert.equal(await modal.getByLabel('指挥方针').inputValue(),'flank')
 assert.equal(await modal.locator('.unitGrid :checked').count(),1)
 assert(await modal.getByLabel(/#1007/).isChecked())
 assert(await modal.getByRole('button',{name:'授权并开始'}).isDisabled())
 await click('关闭',modal)
 await send('别让 #1002 移动到 (40, 120)')
 await p.locator('.speech .body').filter({hasText:'先按兵不动'}).waitFor()
 await send('#1002 攻击敌军 #2012')
 await p.getByText(/目标已不可见/).first().waitFor()
 assert(!fs.existsSync(command))
 await send('#1002 在 (30, 60) 与 (180, 60) 之间往返巡逻。')
 const card=p.locator('.card.pending')
 await card.waitFor()
 assert(!fs.existsSync(command))
 let s=await h.state()
 assert.equal(s.c.orders[0].target,'30,60,180,60')
 assert.equal(s.c.orders[0].session,sid)
 assert.equal(s.c.orders[0].status,'pending')
 await click('批准并执行',card)
 const check=async fn=>{for(let i=0;i<50;i++){if(fn())return;await delay(130)}throw Error('未收到对应指令')}
 const wire=()=>fs.existsSync(command)?fs.readFileSync(command,'utf8').trim().split('\t'):[]
 await check(()=>wire()[8]==='patrol')
 assert.equal(wire()[9],'30,60,180,60,1002')
 fs.writeFileSync(path.join(h.home,'crown_ack.tsv'),['CC1',sid,wire()[7],'verified',seq+1].join('\t')+'\n')
 await p.locator('.card.confirmed').first().waitFor()
 leased=true;tick()
 await p.locator('.recall').waitFor()
 await p.locator('.composeBox textarea').fill('立即收回全部指挥权')
 await p.locator('.composeBox .send').click()
 await check(()=>wire()[8]==='delegate'&&wire()[10]==='0')
 assert.equal(wire()[9],'1007')
 await click("议事录")
 await click("战场回看")
 await modal.locator('.trackMap').waitFor()
 const log=await (await fetch(h.url+'/api/track?id='+s.c.id)).json()
 assert(log.frames.length>0)
 assert.equal(log.frames[0].allies.length,2)
 assert(!JSON.stringify(log).includes('骑兵在外围机动'))
 assert((await fetch(h.url+'/api/track?id='+initial.c.id)).status===400)
 await modal.getByLabel('追踪本方编队').selectOption("1007")
 await modal.getByText(/坐标 \(12, 24\)/).waitFor()
 const sent=wire()[7]
 await modal.getByRole('button',{name:'连续回看'}).click()
 await p.setViewportSize({width:375,height:800})
 assert(await modal.evaluate(el=>el.scrollWidth<=el.clientWidth+1))
 assert.equal(wire()[7],sent)
 assert.deepEqual(errors,[])
 console.log('战术对话、单骑兵预选、授权勾选、否定和视野、巡逻审批、文字收回通过')
}finally{clearInterval(timer);await h.close()}
