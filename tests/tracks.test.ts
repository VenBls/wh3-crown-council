import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {makeRecorder} from '../server/tracks.ts'
import {series,snapshot} from '../shared/tracks.ts'
import type {Live,Campaign} from '../shared/model.ts'

function run(){
 const db=new DatabaseSync(':memory:'),store=makeRecorder(db)
 const a={id:'a',session:'771-2',source:'encounter',depth:'central'} as Campaign
 const l:Live={kind:'battle',session:'771-2',active:true,seq:1,token:'-',faction:'elf',turn:0,at:200000,gold:null,income:null,towns:[],
  units:[{key:'1001',name:'海卫 · 60 人',x:5,z:-2,men:60,leased:true},{key:'1003',name:'援军'}],
  battle:{phase:'conflict',isQuest:false,speed:1,enemies:[{key:'2060',name:'对方',x:9,z:12,men:35,valid:true}]}}
 return {db,store,a,l}
}
test('战场逐点存储，重复心跳不重记，暂停、阶段、失联与结算按实况区分',()=>{
 const {db,store,a,l}=run()
 store.record(a,l);store.record(a,l)
 const next=(dt:number)=>{l.seq++;l.at+=dt;store.record(a,l)}
 next(3900)
 assert.equal(store.get('a').frames.length,1)
 assert.deepEqual(series(store.get('a').frames[0]),{men:60,sight:1,held:1,moving:0})
 l.battle!.speed=0;next(90)
 next(23000)
 assert.equal(store.get('a').frames.length,2)
 l.battle!.speed=1;l.battle!.enemies=undefined;next(800)
 l.battle!.enemies=[];next(4010)
 l.battle!.step='finish';next(300)
 l.battle!.phase='done';l.battle!.step='return';next(1000);next(12000)
 const report=store.get(a.id)
 assert.equal(report.frames.length,6)
 assert.equal(report.frames[2].enemies,undefined)
 assert.deepEqual(report.frames[3].enemies,[])
 assert.equal(report.frames[0].names['1001'],'海卫')
 assert(!report.frames[3].names['2060'])
 assert(!makeRecorder(db).put(a.id,snapshot(l)))
 db.prepare('UPDATE tracks SET sample=? WHERE seq=1').run(Buffer.from('x'))
 assert.equal(store.get(a.id).omitted,1)
 db.close()
})
test('不录其他存档、禁用建模、多人或失配战斗，战场数据与聊天隔离',()=>{
 const {db,store,a,l}=run()
 for(const variant of [{multi:true},{session:'wrong'},{depth:'off'},{source:'save'}])store.record({...a,...variant} as Campaign,l)
 store.record(a,{...l,unlinked:true});store.record(a,{...l,kind:'campaign'})
 assert(!store.has(a.id))
 const book={...a,note:'私人消息'}
 store.record(book,l)
 assert(!JSON.stringify(store.get(a.id)).includes('私人消息'))
 assert(!store.has('b'))
 assert.deepEqual(store.get('b').frames,[])
 db.close()
})

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {exportSamples,readSamples} from '../server/trackfiles.ts'
test('卷宗只恢复已匹配战役的已结算观测点，受损的副本不会影响战报',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cc-portable-'))
 const {db,store,l,a}=run()
 const c={...a,id:'aaaa0000-0123-4567-8901-aaaaa1234567',faction:'elf',origin:{id:'first'},report:{since:l.at,finished:l.at+5000}} as Campaign
 store.record(c,l)
 const rows=makeRecorder(db,true).get(c.id).frames
 assert.equal(rows.length,1)
 exportSamples(dir,c,rows)
 exportSamples(dir,c,rows)
 assert.deepEqual(readSamples(dir,c),rows)
 for(const patch of [{id:'../a'},{origin:{id:'other'}},{faction:'other'},{multi:true},{report:{since:1}}])assert.deepEqual(readSamples(dir,{...c,...patch} as Campaign),[])
 const other=rows.map(s=>({...s,phase:'done'}))
 assert.throws(()=>exportSamples(dir,c,other))
 fs.writeFileSync(path.join(dir,c.id+'.track'),'partial')
 assert.deepEqual(readSamples(dir,c),[])
 assert.equal(store.get(c.id).frames.length,1)
 db.close()
})
