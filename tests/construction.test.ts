import {test} from 'node:test'
import assert from 'node:assert/strict'
import {validCost,projectFor,projectUnits,quoteText} from '../shared/construction.ts'
import type {Town,Project} from '../shared/model.ts'

const upgrade:Project={key:'town_2',name:'庇护地',slot:0,turns:4,cost:2500,development:1}
const town={key:'port',name:'港区',province:'行省',surplus:2,siege:false,projects:[upgrade]} as Town

test('城镇升级把人口盈余作为独立成本，拒绝漏报、复用旧报价、超额和重复槽位',()=>{
 const units=projectUnits(upgrade)
 assert.deepEqual(units,['town_2','0','4','1'])
 assert.match(quoteText(upgrade),/1 行省人口盈余/)
 assert.equal(projectFor(town,units,2500),upgrade)
 for(const other of [units.slice(0,3),[...units,'0'],['town_2','0','4','2'],['town_2','01','4','1']])
    assert.equal(projectFor(town,other,2500),undefined)
 assert.equal(projectFor(town,units,2400),undefined)
 for(const change of [{surplus:0},{surplus:undefined},{snapshot:true},{siege:true},{projects:[upgrade,upgrade]}])
   assert.equal(projectFor({...town,...change},units,2500),undefined)
 for(const diff of [{cost:0},{turns:0},{slot:1},{slot:-1},{development:-1},{development:11},{development:1.1}])
   assert(!validCost(town,{...upgrade,...diff}))
})

test('不需要人口盈余的旧报价仍能在缺少人口读数时申请',()=>{
 const p={...upgrade,slot:2,development:undefined}
 assert.equal(projectFor({...town,surplus:undefined,projects:[p]},['town_2','2','4'],2500),p)
 assert.doesNotMatch(quoteText(p),/人口/)
})
