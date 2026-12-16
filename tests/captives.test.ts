import test from 'node:test'
import assert from 'node:assert/strict'
import {captiveName,type CaptiveContext,type CaptiveOption} from '../server/captives.ts'

const base:CaptiveContext={local:'our_faction',enemy:'opposing',culture:'wanderers',enemyCulture:'woods',settlement:false,subtype:'chief'}
const button='button_captive_option_release'
const rows:CaptiveOption[]=[
 {action:'release',label:'战后献礼',button:'releasewh_default',groups:[[['culture','wanderers'],['settlement',false]]]},
 {action:'release',label:'押送回城',button:'releasewh_siege',groups:[[['culture','wanderers'],['settlement',true]]]},
 {action:'release',label:'同族归还',button:'releasewh_home',groups:[[['culture','wanderers'],['enemyCulture','wanderers']]]},
 {action:'release',label:'专属结算',button:'releasewh_special',groups:[[['subtype','other']]]},
 {action:'kill',label:'另一按钮',button:'killwh_other',groups:[[['local','our_faction']]]}
]
test('通用战后按钮须核对双方文化、是否涉及据点及领主，无依据不开放',()=>{
 assert.equal(captiveName(rows,button,base),'战后献礼')
 assert.equal(captiveName(rows,button,{...base,settlement:true}),'押送回城')
 for(const diff of [{settlement:undefined},{enemyCulture:undefined},{enemyCulture:'wanderers'},{subtype:undefined},{culture:'other'},{culture:undefined}]){
    assert.equal(captiveName(rows,button,{...base,...diff}),undefined)
 }
 assert.equal(captiveName(rows,button,base,'未知的自定义名称'),undefined)
 assert.equal(captiveName(rows,'releasewh_siege',base),'押送回城')
 assert.equal(captiveName(rows,button,base,'-','同族归还\n提示文字'),'同族归还')
 assert.equal(captiveName([...rows,{...rows[0],label:undefined}],button,base),undefined)
 assert.equal(captiveName([...rows,{...rows[0],label:'未知规则',groups:[undefined]}],button,base),undefined)
 assert.equal(captiveName(rows,'unrelated',base),undefined)
})
