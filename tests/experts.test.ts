import assert from 'node:assert/strict'
import test from 'node:test'
import {expertRequest} from '../server/experts.ts'
import {folio,library,localReading,references,searchLore} from '../server/almanac.ts'
import type {Campaign,Room} from '../shared/model.ts'

test('明确请秘书寻访智囊才进入聘请，不把引语、疑问或其他人事当命令',()=>{
 for(const q of ['给朕找一个全中古战锤的智囊，能当人形数据库或者人形知识库，我以后有些东西问他。',
 '秘书，给朕在全世界找一个通晓《中古战锤》的智囊','你去全球给朕找一位人型知识库','秘书，去全中古战锤找一个活史书',
 '秘书，给我找个博学者','请给我找个万事通','去请一位熟悉世界史的顾问','请创建一张人形百科的角色卡','@秘书 给朕找个活字典'])
   assert.equal(expertRequest(q)?.field,'lore',q)
 assert.equal(expertRequest('请替我找一位军费专家')?.field,'custom')
 assert.equal(expertRequest('秘书，另找一位博学者')?.another,true)
 for(const q of ['智囊是谁','举例：给我找一个学者','那就别给我找智囊了','给朕找一个智囊可以吗？','如果找个顾问会怎样','给朕找一位学者是否合适','先别给我找个军师',
 '给我找个学者，只讨论','去全球给我找个学者可以吗','给我找一位《假如要招聘智囊》里的角色','请给我找一位博学的省长','请找一位市长或一位学者','给朕找一位学者并结束回合','不要创建一张人物卡','去问顾问谁在边界打仗','给朕找一位叫“智囊”的领主','让副官率领部队冲锋','找个城镇建造军营','请教我如何创建人物卡'])
   assert(!expertRequest(q),q)
})
test('本地典籍按资料类别匹配，去重、清标记、缺项不猜，接着问只用当前会话',()=>{
 const rows=library(new Map([
   ['cultures_name_alpha','星港人'],
   ['cultures_frontend_description_alpha','星港人善于观测夜空，是群岛上最早造船的族群。'],
   ['unit_description_historical_texts_text_a','[[col:gold]]蓝湾与红湾[[/col]]是双胞胎兄弟。两人一同勘探了雾岛以东的水道。'],
   ['unit_description_historical_texts_text_b','蓝湾与红湾是双胞胎兄弟。两人一同勘探了雾岛以东的水道。'],
   ['battle_set_pieces_localised_description_x','蓝湾与红湾都曾为此物夜渡海峡。那是一次艰险的远行。'],
   ['battle_set_pieces_localised_name_x','蓝湾宝刀'],
   ['unrelated_key','国库丰盈，已经有了很多可以分配给各城的金币。']
 ]))
 assert.equal(rows.length,3)
 assert.equal(searchLore('蓝湾和红湾是什么关系？',rows)[0].section,'兵种与人物志')
 assert.equal(searchLore('蓝湾宝刀',rows)[0].section,'任务战斗')
 assert(!searchLore('蓝湾宝刀',rows)[0].body.includes('[['))
 assert.deepEqual(searchLore('外星飞行器',rows),[])
 const c={race:'星港人',roles:[],turn:3,towns:[]} as unknown as Campaign
 const r={messages:[{role:'chair',body:'蓝湾和红湾是什么关系？'},{role:'guest',body:'另一句话'}]} as Room
 assert.equal(references(c,r,'我族的来历',rows)[0].section,'种族介绍')
 const ask='查阅上一问的本地典籍。'
 const evidence=references(c,r,ask,rows)
 assert.match(localReading(c,r,ask,evidence),/双胞胎兄弟/)
 assert.match(localReading(c,r,'本局有什么大事？',evidence),/第 3 回合/)
 assert.deepEqual(references(c,{...r,messages:[]},ask,rows),[])
})

test('地方志、领主长传和神器任务一同检索，优先完整名称，排除未发生的普通任务',()=>{
 const rows=library(new Map([
  ['cultures_name_1','海族'],['cultures_frontend_description_1','海族习惯在岛屿之间驾驶帆舟，也常去商港交易。'],
  ['campaign_areas_of_interest_title_stone','银色漩涡'],['campaign_areas_of_interest_description_stone','银色漩涡是远海海族用来平息狂风的魔法奇观。'],
  ['frontend_faction_leaders_localised_description_1','红海族的先知住在悬崖上。他曾独自造船前去北方的废城。'],
  ['ancillaries_onscreen_name_1','断浪锤'],['ancillaries_colour_text_1','由银色的坠星锻打而成，可以借海浪之力击碎门扉。'],
  ['missions_localised_title_wh3_main_ie_qb_silver','月影剑'],['missions_localised_description_wh3_main_ie_qb_silver','蓝湾王子独自渡海，捡到了月影剑。'],
  ['missions_localised_description_wh3_main_mis_silver','蓝湾王子下令攻击远处的王城。']
 ]))
 assert.equal(rows.length,5)
 assert.equal(searchLore('红海族的先知是谁？',rows)[0].section,'领主传记')
 assert.equal(searchLore('海族的银色漩涡是什么？',rows)[0].name,'银色漩涡')
 assert.equal(searchLore('断浪锤是什么神器？',rows)[0].name,'断浪锤')
 assert.equal(searchLore('蓝湾王子有什么神器？',rows)[0].name,'月影剑')
 assert.deepEqual(searchLore('灰海族',rows),[])
})
test('连续追问沿用同一私聊的主题，神器只查该人物，换话题后不借用旧问题',()=>{
 const rows=library(new Map([
   ['battle_set_pieces_localised_description_1','风岬领主得到了一件神器，并一直随身携带。'],
   ['battle_set_pieces_localised_description_2','蓝湾王子为了寻回祖传武器，独自渡海。'],
   ['battle_set_pieces_localised_name_2','落星弓'],
   ['cultures_frontend_description_1','海族在风暴海有许多强大的舰队和一支商船队。'],
   ['cultures_name_1','海族']
 ]))
 const c={race:'海族',roles:[]} as unknown as Campaign
 const ask=(...qs:string[])=>references(c,{messages:qs.slice(0,-1).flatMap(body=>[{role:'chair',body},{role:'guest',body:'风岬领主得到了一件神器。'}])} as Room,qs.at(-1)!,rows)
 assert.deepEqual(ask('蓝湾王子','他有什么神器？').map(e=>e.name),['落星弓'])
 assert.deepEqual(ask('蓝湾王子','他有什么神器？','这件神器的来历是什么？','接着讲').map(e=>e.name),['落星弓'])
 assert.equal(ask('我族的来历','接着讲','继续','查阅上一问的本地典籍。')[0].name,'海族')
 assert.equal(ask('蓝湾王子','风岬领主','继续')[0].body.includes('风岬领主'),true)
 assert.deepEqual(ask('蓝湾王子','紫湾王子','继续'),[])
 assert.deepEqual(ask('他有什么神器？'),[])
})
test('同名路过的领主不会抢走神器任务，原文重复时保留任务名，不暴露底层编号',()=>{
 const rows=library(new Map([
    ['land_units_onscreen_name_wh2_main_elf_cha_sea_prince_0','蓝湾王子'],
    ['land_units_onscreen_name_wh2_main_elf_cha_witch_1','风岬巫师'],
    ['loading_screen_quotes_description_a','蓝湾王子独自渡海，捡到了月影剑。'],
    ['missions_localised_description_wh3_main_ie_qb_elf_witch_shield','蓝湾王子渡海时，风岬巫师找回了烈日盾。'],
    ['missions_localised_title_wh3_main_ie_qb_elf_witch_shield','烈日盾'],
    ['missions_localised_description_wh3_main_ie_qb_elf_sea_prince_sword','蓝湾王子独自渡海，捡到了月影剑。'],
    ['missions_localised_title_wh3_main_ie_qb_elf_sea_prince_sword','月影剑']
 ]))
 assert.equal(rows.length,2)
 assert.deepEqual(searchLore('蓝湾王子有什么神器？',rows),[{section:'任务缘起',name:'月影剑',body:'蓝湾王子独自渡海，捡到了月影剑。'}])
 assert.equal(searchLore('风岬巫师有什么神器？',rows)[0].name,'烈日盾')
})
test('查典籍优先展示顾问点名的原文，不采信虚构书名，也不改变下次查阅顺序',()=>{
 const rows=[{section:'领主介绍',name:'',body:'第一段'},{section:'兵种与人物志',name:'',body:'第二段'},{section:'任务缘起',name:'月影剑',body:'第三段'}]
 const raw=folio(rows)
 assert.match(folio(rows,'《月影剑》任务缘起里还有一桩旧事。'),/^B1:任务缘起 · 月影剑,第三段;/)
 assert.match(folio(rows,'见兵种与人物志'),/^B1:兵种与人物志,第二段;/)
 assert.equal(folio(rows,'这句话在《虚构书目》第十页。'),raw)
 assert.equal(folio(rows),raw)
 assert.equal(folio([],'据某书所载'), 'B1:')
})
