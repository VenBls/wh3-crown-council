import {test} from 'node:test'
import assert from 'node:assert/strict'
import {classify,checkFile,eligible,prioritize} from '../server/resume.ts'
import type {Campaign,SaveRow} from '../shared/model.ts'

const c={id:'session-a',source:'live',faction:'realm-a',turn:9,file:'old.save',gold:900} as Campaign
const a={turn:9,faction:'realm-a',multi:false,digest:'123'}
const mark={turn:9,faction:'realm-a',id:c.id,gold:900}

test('继续战役只认同一记录的书签，旧起始文件、同派系同回合与同额金库不能替代身份',()=>{
 assert.equal(classify(c,a,mark),'bookmark')
 assert.equal(classify(c,a,{...mark,id:'session-b'}),'similar')
 assert.equal(classify(c,a,{...mark,turn:8}),'similar')
 assert.equal(classify(c,a),'similar')
 assert.equal(classify(c,{...a,turn:8},mark),undefined)
 assert.equal(classify(c,{...a,faction:'realm-b'},mark),undefined)
 assert.equal(classify(c,{...a,multi:true},mark),undefined)
 assert.equal(classify({...c,multi:true},a,mark),undefined)
 assert.equal(classify({...c,warning:'incomplete'},a,mark),undefined)
 assert.equal(classify({...c,source:'demo'},a,mark),undefined)
 assert(!eligible({file:'user.save',location:'云端'}))
 assert(!eligible({file:'user.save_multiplayer',location:'本地'}))
 assert(eligible({file:'user.save',location:'本地'}))
})

test('存档快照按实际文件摘要核对，多份相同文件保留供选择',()=>{
 const snap={...c,source:'save' as const,digest:a.digest}
 assert.equal(classify(snap,a),'snapshot')
 assert.equal(classify(snap,{...a,digest:'234'},mark),'similar')
 const items=[{key:'x'},{key:'b',resume:'similar'},{key:'1',resume:'snapshot'},{key:'2',resume:'snapshot'}] as SaveRow[]
 assert.deepEqual(prioritize(items).map(x=>x.key),['1','2','b','x'])
})

test('继续战役确认绑定档案、回合、实际文件和摘要，任何一处变动都需要重新确认',()=>{
 const check=checkFile(c,'k','a')
 for(const other of [checkFile(c,'k','b'),checkFile(c,'new','a'),checkFile({...c,id:'other'},'k','a'),checkFile({...c,turn:10},'k','a')])assert.notEqual(check,other)
 assert.equal(check,checkFile(c,'k','a'))
})
