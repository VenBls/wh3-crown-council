import {testHost} from './host.mjs'
import assert from 'node:assert/strict'
import {setTimeout as pause} from 'node:timers/promises'
const h=await testHost()
const errors=[]
let page
try{
 const s=await h.state()
 await h.post({op:'configure',prefs:{...s.settings,provider:'offline'}})
 page=await h.page()
 page.on('pageerror',e=>errors.push(e.message))
 const p=page
 const button=(s,ctx=p)=>ctx.getByRole('button',{name:s,exact:true}).first()
 const click=(s,ctx=p)=>button(s,ctx).click()
 const dialog=p.getByRole('dialog')
 const submit=async (label)=>{
    await click(label,dialog)
    await dialog.waitFor({state:'hidden'})
 }
 const check=async(fn)=>{
   for(let i=0;i<30;i++){
     if(fn((await h.state()).c))return
     await pause(150)
   }
   throw Error('verification failed: '+String(fn))
 }
 const say=async text=>{await p.locator('.composeBox textarea').fill(text);await click('发送');await p.locator('.composeBox textarea').filter({visible:true}).waitFor();await check(c=>c.rooms.some(r=>r.messages.some(x=>x.body===text)))}
 assert.ok((await p.locator('h1').textContent()).includes('瑞克领'))
 await click('回合简报')
 await dialog.locator('h3').first().waitFor()
 await click('财政报表',dialog)
 await dialog.locator('table').waitFor()
 await click('关闭',dialog)
 await click('批示并退回修改')
 await dialog.locator('textarea').fill('改为 1350')
 await submit('退回承办人')
 await click('亲自改稿')
 await dialog.locator('input[type=number]').fill('1350')
 await submit('提交审批')
 await click('批准办理')
 await check(c=>c.reserve===1350)
 console.log('brief, ledger and revision flow OK')
 await click('召集新会议')
 await dialog.locator('[name=topic]').fill('拨款听证')
 await submit('召集会议')
 await p.locator('.conHeader h2').filter({hasText:'拨款听证'}).waitFor()
 await click('听取一轮')
 await check(c=>c.rooms[0].messages.length===3)
 await p.locator('.talk article.speech').nth(2).waitFor()
 await p.locator('.person').first().click()
 await p.getByText('私密会谈',{exact:false}).waitFor()
 await say('请给阿尔道夫换个市长')
 await click('批准办理')
 await check(c=>c.roles.some(a=>a.title==='市长'&&a.dept))
 const mayor=(await h.state()).c.roles.find(a=>a.title==='市长')
 await click('行政院')
 await p.locator('.treeItem').filter({hasText:'阿尔道夫'}).first().click()
 await click('补齐班子')
 await p.locator('.postRow').filter({hasText:'守备官'}).waitFor()
 await click('换任',p.locator('.postRow').filter({hasText:'市长'}))
 await click('随机提名',dialog)
 await submit('直接任命')
 await check(c=>c.roles.find(a=>a.id===mayor.id)?.scope==='待命')
 await click('角色库')
 await click('人才库')
 await p.getByText(mayor.name,{exact:true}).first().waitFor()
 await click('新建角色')
 // Hold the real nomination response until focus arrives, before the first
 // input event (e.g. composing Chinese with an IME).
 let complete
 const held=new Promise(resolve=>{complete=resolve})
 await p.route('**/api/do',async route=>{
   const response=await route.fetch()
   await held
   await route.fulfill({response})
 },{times:1})
 await click('随机人物',dialog)
 const nameField=dialog.locator('[name=name]')
 await nameField.focus()
 complete()
 await button('停止',dialog).waitFor({state:'hidden'})
 await p.waitForFunction(()=>document.querySelector('[role=dialog] input[name=title]')?.value)
 assert.equal(await nameField.inputValue(),'')
 await nameField.fill('灰港专员')
 assert.equal(await nameField.inputValue(),'灰港专员')
 await dialog.getByText('同时存为全局模板').click()
 await submit('保存角色')
 await click('全局模板')
 await p.getByText('灰港专员',{exact:true}).waitFor()
 console.log('custom meetings, secretary drafts, personnel, templates OK')
 await click('战术厅')
 await click('新编组')
 await dialog.locator('.unitGrid input').nth(0).check()
 await dialog.locator('.unitGrid input').nth(1).check()
 await submit('提交审批')
 await click('批准办理')
 await check(c=>c.groups[0]?.units.length===2)
 await click('守卫模式',p.locator('.units'))
 await submit('提交审批')
 await click('批准办理')
 await check(c=>c.units[0].guard&&c.units[1].guard&&!c.units[2].guard)
 await click('收回')
 await check(c=>!c.groups.length)
 console.log('tactical groups, demo guard state and revocation OK')
 await click('切换存档')
 await dialog.locator('.fileRow').filter({hasText:'黑岩部落'}).click()
 await dialog.waitFor({state:'hidden'})
 await p.locator('.realm h1').filter({hasText:'黑岩部落'}).waitFor()
 assert.equal((await h.state()).c.reserve,0)
 await click('议会设置')
 await dialog.getByText('关闭政务',{exact:true}).click()
 await submit('应用设置')
 await p.getByText('政务已关闭',{exact:true}).waitFor()
 await click('调整建模范围')
 await dialog.getByText('城镇班子',{exact:true}).click()
 await submit('应用设置')
 await check(c=>c.towns.length>0&&c.towns.every(t=>c.roles.some(a=>a.scope==='r:'+t.key&&a.title==='据点头领'))&&!c.roles.some(a=>a.title==='市长'))
 await click('议事录')
 await click('下一回合')
 // The green-skin campaign still has its opening treasury motion.
 assert.equal(await button('确认推进',dialog).isEnabled(),false)
 await dialog.getByRole('checkbox',{name:/我已核对未结事项/}).check()
 await submit('确认推进')
 await check(c=>c.turn===8)
 for(const w of [1920,1440,1280,1024,768,540,390,360]){
   await p.setViewportSize({width:w,height:w<900?810:900})
   for(const page of ['议事厅','行政院','战术厅','角色库','议事录']){
     await click(page,p.locator('nav'))
     const over=await p.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth)
     assert.ok(over<=1,page+' '+w+' overflow by '+over)
   }
 }
 assert.deepEqual(errors,[])
 console.log('save isolation, modeling levels, next turn and 40 viewport checks OK')
} catch(e){
  console.log('errors',errors,'toast',await page?.locator('.toast').allTextContents().catch(()=>[]))
  if(page)await page.screenshot({path:'.local/failure.png'}).catch(()=>{})
  throw e
}finally{await h.close()}

