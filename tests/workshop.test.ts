import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import test from 'node:test'
import assert from 'node:assert/strict'

const temp=fs.mkdtempSync(path.join(os.tmpdir(),'cc-workshop-'))
process.env.WH3_ROOT=temp
process.env.WH3_SAVES=temp
process.env.COUNCIL_HOME=temp
const {workshopListener,watchWorkshop}=await import('../server/portal.ts')
const {here}=await import('../server/bridge.ts')
const row=(...items:(string|number)[])=>items.join('\t')+'\n'
function ticket(kind:string,id:string,seq:number,n=1){
  fs.writeFileSync(here('open'),row('CCE1',kind,id,seq,Math.floor(Date.now()/1000),id+'-'+n,'END'))
}
test('工坊入口仅响应当次场景内点击，忽略重放、过期和错配，不下达游戏指令',()=>{
 const list:string[]=[]
 const scan=()=>workshopListener(n=>list.push(n))
 assert(!watchWorkshop(false,37831))
 assert(!watchWorkshop(true,39999))
 if(process.platform==='win32')assert.equal(typeof watchWorkshop(true,37831),'function')
 fs.writeFileSync(here('menu'),row('CCM3','98765-1',8,1,'-','idle','END'))
 ticket('frontend','98765-2',1)
 scan()()
 ticket('frontend','98765-1',9)
 scan()()
 assert.deepEqual(list,[])
 ticket('frontend','98765-1',8)
 const first=scan()
 first();first()
 fs.writeFileSync(here('open_ack'),row('CCE1','98765-1-1','opened','END'))
 scan()()
 assert.deepEqual(list,['98765-1-1'])
 fs.writeFileSync(here('state'),row('CC1','campaign','98765-3','ccsave1111-1-1','elf',1,6,1,1200,180)+row('R','port','prov',0,2)+row('END',6))
 ticket('frontend','98765-1',7,2);scan()()
 ticket('battle','98765-3',1);scan()()
 ticket('campaign','98765-3',1)
 fs.utimesSync(here('open'),new Date(),new Date(Date.now()-46000));scan()()
 ticket('campaign','98765-3',7);scan()()
 ticket('campaign','98765-3',6);scan()()
 assert.deepEqual(list,['98765-1-1','98765-3-1'])
 assert(!fs.existsSync(here('command')))
 assert(!fs.existsSync(here('load')))
})
