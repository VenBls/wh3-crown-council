import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {type Live,type Force,activeRole} from '../shared/model.ts'
import {lords,lordTraining,lordMemory,commandsForce,personalEvents} from '../shared/legends.ts'
const home=fs.mkdtempSync(path.join(os.tmpdir(),'cc-legend-'))
process.env.COUNCIL_HOME=home;process.env.WH3_ROOT=home;process.env.WH3_SAVES=home
const {readLords,saveTraining}=await import('../server/legend-source.ts')
const {syncLords}=await import('../server/legends.ts')
const {createCampaign,privateRoom,addMsg}=await import('../server/council.ts')
const {speechOrder,checkCommander}=await import('../server/theatre.ts')
const {forceLines}=await import('../server/forces.ts')
const {inheritHistory}=await import('../server/db.ts')
const faction='wh2_main_hef_eataine',session='1098-1',stamp='LORDS ok '+faction+' 11'
const tyrion='LORD 52 52 wh2_main_hef_tyrion 泰瑞昂 5 1 1 0 0 传奇领主'
const ally='LORD 59 36 wh2_dlc15_hef_eltharion 艾萨里昂 12 1 0 0 0 传奇领主'
const union='LIFE 1098-1-l-1 11 union wh2_dlc15_hef_eltharion 36 wh2_main_hef_yvresse '+faction
const fake=(extra:Partial<Live>={})=>{
 const army:Force={key:'29',count:7,character:'52',name:'第一军团'}
 for(const row of ['LEADER 29 52 泰瑞昂 5 4 0 1015 87 mode0 0 0 0','SKILL 29 march 赶路人 0 1 速度提升 说明'])forceLines([army],row.split(' '))
 const l:Live={kind:'campaign',session,turn:11,seq:1,token:'-',at:0,active:true,faction,gold:25874,income:2760,units:[],towns:[],armies:[army],...extra}
 const c=createCampaign({source:'live',race:'高等精灵',faction,name:'伊泰恩',turn:11,session,armies:l.armies})
 const sheet=(...str:string[])=>readLords(l,str.map(x=>x.split(' ')))
 return {c,l,sheet,army}
}
test('仅收本方已核对的传奇领主，普通将领、事务官、重复帧和错误的势力不建卡',()=>{
 const {c,sheet}=fake()
 const data=sheet(tyrion,'LORD 53 53 custom_wizard 同名 17 1 0 0 0 传奇英雄','LORD 54 54 custom_lord 泰瑞昂 40 0 0 0 0 普通领主','ASPECTS 52 韧性|名将',stamp)!
 assert.ok(!sheet(tyrion,stamp.replace(faction,'foreign'))&&!sheet(tyrion)&&!sheet(tyrion,stamp,stamp))
 assert.equal(readLords(fake({active:false}).l,[tyrion.split(' '),stamp.split(' ')]),undefined)
 assert.ok(syncLords(c,data));assert.equal(lords(c).length,1)
 assert.equal(syncLords(c,data),false)
 assert.equal(syncLords(JSON.parse(JSON.stringify(c)),data),false)
 assert.deepEqual(lords(c)[0].legend.traits,['韧性','名将'])
 assert.equal(lords(c)[0].legend.force,'29')
 assert(!c.rooms[0].members.includes(lords(c)[0].id))
 const paused=fake().c;paused.depth='off';assert(!syncLords(paused,data));assert.equal(lords(paused).length,0)
})

test('合邦后分批归附，受伤、改编与重新分配编号不丢失人设、会话或证据',()=>{
 const {c,sheet}=fake()
 syncLords(c,sheet(tyrion,union,stamp))
 assert.equal(lords(c).length,1)
 assert(!lords(c)[0].legend.origin)
 syncLords(c,sheet(tyrion,ally,union,stamp))
 const a=lords(c).find(a=>a.name==='艾萨里昂')!
 assert.equal(a.legend.origin,'wh2_main_hef_yvresse')
 assert.equal(a.legend.joinedBy,'1098-1-l-1')
 const id=a.id,r=privateRoom(c,id)
 a.voice='只说自己的意见';a.portrait='c'.repeat(64)
 addMsg(c,r,'chair','密谈测试')
 const hurt=ally.replace(' 1 0 0 0 传奇',' 1 0 1 0 传奇')
 const casualty='LIFE 1098-1-l-2 11 casualty wh2_dlc15_hef_eltharion 36 - 59'
 syncLords(c,sheet(tyrion,hurt,union,casualty,stamp))
 assert.equal(a.legend.state,'wounded')
 syncLords(c,sheet(tyrion,union,casualty,stamp))
 assert.equal(a.legend.state,'wounded')
 const back=ally.replace('59 36','901 36').replace(' 12 ',' 13 ')
 c.armies.push({key:'126',name:'第二军团',count:8,character:'901'})
 syncLords(c,sheet(tyrion,back,union,casualty,stamp))
 assert.equal(a.legend.state,'army');assert.equal(a.legend.force,'126')
 assert.equal(a.voice,'只说自己的意见');assert.equal(a.portrait,'c'.repeat(64))
 assert.equal(lords(c).length,2);assert.equal(privateRoom(c,a.id).id,r.id)
 const rows=personalEvents(c,id)
 assert.equal(rows.filter(e=>e.title.includes('合邦归附')).length,1)
 assert.equal(rows.filter(e=>e.title.includes('晋升')).length,1)
 assert.equal(rows.filter(e=>e.ref==='1098-1-l-2').length,1)
 assert(!JSON.stringify(rows).includes('密谈测试'));assert(!lordMemory(c,a).includes('密谈测试'))
 const snapshot=inheritHistory(createCampaign({source:'save',turn:11,faction,savedLords:sheet(tyrion,back,stamp)?.members}),c)
 assert.equal(lords(snapshot).length,2)
 const person=lords(snapshot).find(x=>x.id===id)!
 assert.equal(person.legend.rank,13);assert.equal(person.voice,a.voice)
 assert.notEqual(person,a)
})
test('去向不明不标记阵亡，错误派系与普通官员不会继承传奇领主的身份',()=>{
 const {c,sheet,army}=fake()
 syncLords(c,sheet(tyrion,stamp))
 const a=lords(c)[0]
 assert(commandsForce(a,army))
 c.armies=[]
 syncLords(c,sheet(stamp.replace('ok','partial')))
 assert(activeRole(c,a))
 syncLords(c,sheet(stamp))
 assert.equal(a.legend.state,'missing')
 assert(!activeRole(c,a))
 assert(!personalEvents(c,a.id).some(e=>e.title.includes('阵亡')))
 const other=createCampaign({source:'live',turn:11,faction:'wh2_main_hef_yvresse'})
 inheritHistory(other,c)
 assert.equal(lords(other).length,0)
})
test('直呼领主本名可呈报所部的单点升级，改任、疑问句、其他军团和同名都不能错派',()=>{
 const {c,sheet,army}=fake()
 syncLords(c,sheet(tyrion,stamp))
 const a=lords(c)[0],dm=privateRoom(c,a.id),clerk=privateRoom(c,'scribe')
 for(const [room,text] of [[dm,'学习赶路人。'],[clerk,'请让泰瑞昂学习赶路人。'],[dm,'泰瑞昂，学习赶路人！']] as const){
   const result=speechOrder(c,room,text)
   assert.equal(result?.owner.id,a.id)
   assert.equal(result?.draft.units[0],army.key)
 }
 assert(!speechOrder(c,dm,'你认为该学习赶路人吗？'))
 c.roles.push({...c.roles[0],name:a.name,id:'other'})
 assert(!speechOrder(c,clerk,'请让泰瑞昂学习赶路人。'))
 c.roles.pop()
 const draft=speechOrder(c,dm,'学习赶路人。')!.draft
 army.character='123'
 assert.throws(()=>checkCommander(c,a,draft),/统率/)
 assert(!speechOrder(c,dm,'学习赶路人。'))
})

test('原生加点、获得物品与同次审批只留一份个人记录，重复心跳和旧会话无效',()=>{
 const {c,sheet}=fake()
 const applied='LIFE 1098-1-l-2 11 skill wh2_main_hef_tyrion 52 march 52'
 const item='LIFE 1098-1-l-3 11 ancillary wh2_main_hef_tyrion 52 sunfang 52'
 const data=sheet(tyrion,stamp,applied,applied,item,item.replace('1098-1','789-1'))
 assert.equal(data?.events.length,2)
 syncLords(c,data)
 const a=lords(c)[0]
 const draft=speechOrder(c,privateRoom(c,a.id),'学习赶路人。')!.draft
 c.orders.push({...draft,id:'test-order',room:privateRoom(c,a.id).id,status:'confirmed',at:11,result:'私密勿传',turn:11,session})
 assert.equal(syncLords(c,data),false)
 assert.equal(personalEvents(c,a.id).length,3)
 assert(!JSON.stringify(personalEvents(c,a.id)).includes('私密勿传'))
 assert.equal(c.events?.filter(x=>x.skill==='march').length,1)
})

test('合邦领主能用简称和“你的军团”，暂停、重名、其他部队不得错发。归附合并重复事件',async()=>{
 const {c,sheet}=fake()
 const {mentions}=await import('../shared/chat.ts')
 const {notable}=await import('../shared/legends.ts')
 const f:Force={key:'33',count:20,character:'59',name:'第二军团',movement:100}
 c.armies.push(f)
 const normal='MILITARY_FORCE_ACTIVE_STANCE_TYPE_DEFAULT'
 const march='MILITARY_FORCE_ACTIVE_STANCE_TYPE_MARCH'
 for(const row of ['LEADER 33 59 艾萨里昂·无情者 10 0 0 2230 100 '+normal+' 0 0 0',
 'STANCE 33 '+normal+' 状态：无 1 0 常规行军','STANCE 33 '+march+' 状态：强行军 0 1 强行军'])forceLines([f],row.split(' '))
 const transfer='LIFE 1098-1-l-3 11 transfer wh2_dlc15_hef_eltharion 36 - 59'
 syncLords(c,sheet(tyrion,ally.replace('艾萨里昂','艾萨里昂·无情者'),union,transfer,stamp))
 const a=lords(c).find(b=>b.legend.force==='33')!,dm=privateRoom(c,a.id),clerk=privateRoom(c,'scribe')
 assert(a)
 const tag=mentions('@艾萨里昂 进入强行军。',lords(c))
 assert.deepEqual(tag.ids,[a.id])
 c.events!.push({title:'合邦',body:'伊泰恩 wh2_main_hef_yvresse',kind:'见闻',turn:11})
 assert.equal(personalEvents(c,a.id).length,1)
 assert.equal(notable(c).filter(x=>/合邦/.test(x.title)).length,1)
 for(const [r,q] of [[dm,'请将你的军团切换为强行军。'],[dm,'请你切换为强行军。'],[clerk,'请让艾萨里昂的军团切换为强行军。'],[clerk,'请让艾萨里昂·无情者进入强行军。']] as const){
   const result=speechOrder(c,r,q)
   assert(result,q)
   assert.equal(result.owner.id,a.id);assert.equal(result.draft.target,march)
   assert.equal(result.draft.units[0],'33')
 }
 for(const q of ['请让第一军团切换为强行军。','不许强行军。','请将你的军团切换为强行军吗？','请解除强行军。'])assert(!speechOrder(c,dm,q),q)
 c.roles.push({...c.roles[0],name:'艾萨里昂',id:'other'})
 assert(!speechOrder(c,clerk,'请让艾萨里昂进入强行军。'))
 c.roles.pop()
 f.staff!.stance=march
 for(const x of f.staff!.choices){x.active=x.key===march;x.allowed=!x.active}
 for(const q of ['请恢复正常姿态。','解除强行军。'])assert.equal(speechOrder(c,dm,q)?.draft.target,normal)
 a.legend.silenced=true
 assert(!speechOrder(c,dm,'解除强行军。'))
})

test('承办大臣与领军者分开，军团改编、换档、改名不丢原领主的记忆',async()=>{
 const {attachCommander}=await import('../server/legends.ts')
 const {c,sheet}=fake()
 syncLords(c,sheet(tyrion,stamp))
 const a=lords(c)[0]
 const draft=speechOrder(c,privateRoom(c,a.id),'学习赶路人。')!.draft
 const issued={...draft,owner:'marshal',id:'proof-1',room:'private',status:'confirmed' as const,at:1,result:'不得引用私聊',turn:c.turn,session}
 attachCommander(c,issued,c.armies)
 c.orders.push(issued)
 assert.equal(c.orders[0].commandedBy?.person,a.id)
 c.orders.unshift({...issued,id:'proof-2',units:['29','52','1','3']})
 c.orders.push({...issued,id:'other',commandedBy:{person:'unrelated',name:'泰瑞昂'}})
 syncLords(c,sheet(tyrion,stamp,'LIFE 1098-1-l-4 11 skill wh2_main_hef_tyrion 52 march 52'))
 a.name='新称谓';a.legend.character='210';a.legend.force='67';c.session=undefined;c.source='save'
 const rows=personalEvents(c,a.id)
 assert.equal(rows.length,3)
 assert(rows.some(r=>r.title==='新称谓 · 赶路人'&&r.body.includes('2 级')))
 assert(!JSON.stringify(rows).includes('不得引用私聊'))
})

test('副领主凭原属派系入列，背景技能与后天特性分开，池中待召者不能接管部队',()=>{
 const {c,sheet}=fake()
 const herald='LORD 66 75 wh2_main_hef_teclis 泰格里斯 7 1 0 0 0 传奇领主 wh2_main_hef_yvresse scholarship 博学'
 const reserve='LIFE 1098-1-l-2 11 pool wh2_dlc15_hef_imrik 81 伊姆瑞克 - wh2_main_hef_yvresse dragon'
 const other='LIFE 1098-1-l-3 11 pool wh2_dlc10_hef_alarielle 93 艾拉瑞丽 - wh2_main_hef_avelorn blessed'
 const hero='LIFE 1098-1-l-4 11 pool ordinary_champion 95 事务官 - wh2_main_hef_yvresse champion'
 const initial=sheet(tyrion,ally,herald,stamp,'ASPECTS 66 名将|战士 1',union,reserve,other,hero)
 assert(syncLords(c,initial))
 assert.equal(lords(c).length,4)
 assert.equal(lords(c).filter(a=>a.legend.joinedBy).length,3)
 const wizard=lords(c).find(a=>a.name==='泰格里斯')!,prince=lords(c).find(a=>a.name==='伊姆瑞克')!
 assert.equal(prince.legend.state,'reserve')
 assert(!prince.legend.character&&!prince.legend.force)
 assert(!commandsForce(prince,c.armies[0]))
 assert.equal(prince.legend.origin,'wh2_main_hef_yvresse')
 assert.equal(wizard.legend.background,'博学')
 assert(!wizard.legend.traits!.includes('博学'))
 assert(lordMemory(c,wizard).includes('背景技能 博学'))
 assert(!syncLords(c,initial))
 const updated=sheet(tyrion,ally,herald,stamp,'ASPECTS 66 名将 0',union,reserve)
 syncLords(c,updated)
 assert(wizard.legend.traits?.includes('战士'))
 const current=sheet(tyrion,ally,herald,stamp,'ASPECTS 66 - 1',union,reserve)
 assert(syncLords(c,current));assert.deepEqual(wizard.legend.traits,[])
 assert(personalEvents(c,wizard.id).some(e=>e.title.includes('不再列出')))
 const active='LORD 102 81 wh2_dlc15_hef_imrik 伊姆瑞克 8 1 0 0 0 传奇领主'
 syncLords(c,sheet(tyrion,ally,herald,active,stamp,union,reserve))
 assert.equal(lords(c).length,4)
 assert.equal(prince.legend.state,'present')
 assert.equal(prince.legend.character,'102')
 assert.equal(personalEvents(c,prince.id).filter(e=>e.title.includes('合邦归附')).length,1)
})
test('已覆盖的传奇领主使用独立议事偏好，变体只共享说话方向，名单不靠人设授权',async()=>{
 const {accounts,variants,dossier}=await import('../server/lord-voices.ts')
 const entries=Object.values(accounts)
 assert.equal(entries.length,118)
 assert.equal(new Set(entries.map(x=>x.voice)).size,entries.length)
 assert.equal(Object.keys(variants).length,17)
 for(const [k,value] of Object.entries(variants))assert(dossier(k)&&dossier(k)===dossier(value))
 assert(!dossier('toString'))
 assert.match(dossier('wh2_main_hef_tyrion')!.voice,/奥苏安/)
 assert.match(dossier('wh2_dlc15_hef_eltharion')!.voice,/伊瑞斯/)
 assert.match(dossier('wh3_dlc29_skv_thanquol')!.voice,/替罪者/)
 const {c,sheet}=fake()
 const simple=sheet(tyrion.replace('传奇领主','传奇英雄'),stamp)
 assert.equal(simple!.members.length,0)
 syncLords(c,simple)
 assert.equal(lords(c).length,0)
})
test('只从可识别的存档技能块恢复等级、未用点数、背景和已学技能',()=>{
 const shape=['wh2_main_skill_node_set_hef_tyrion',1,3,4,5750]
 const names:Record<string,string>={wh2_main_skill_innate_tyrion:'勇猛战士',wh_main_skill_speed:'赶路人',wh_main_skill_fight:'战斗',wh2_main_skill_innate_other:'博学',wh3_main_skill_agent_action_success_scaling:'隐藏缩放'}
 const rows=[['wh2_main_skill_innate_tyrion',1],['wh_main_skill_speed',1],['wh_main_skill_fight',2],['wh_main_skill_fight',1],['wrong',1],['wh3_main_skill_agent_action_success_scaling',4]]
 const read=(fields=shape,src=rows)=>saveTraining(fields,src,x=>names[x])
 assert.deepEqual(read(),{rank:5,background:'勇猛战士',training:{points:3,learned:[{name:'赶路人',level:1},{name:'战斗',level:2}]}})
 assert.equal(read([shape[0],1,0,0,0]).rank,1)
 assert.equal(read(shape,[...rows,['wh2_main_skill_innate_other',1]]).background,undefined)
 for(const f of [[],['bad',1,2,4,4],[shape[0],1,0,4.2,4],[shape[0],1,-1,4,4],[shape[0],1,2,4,4,0]])assert.deepEqual(read(f),{})
 assert.deepEqual(read(shape,Array(513).fill(rows[0])),{})
})
test('旧档可补录已学技能且不写入虚假晋升，实机不使用存档点数或预览',()=>{
 const {c,sheet}=fake()
 syncLords(c,sheet(tyrion,stamp))
 const before=lords(c)[0]
 const skill={name:'商人领主',level:1}
 const m={...sheet(tyrion,stamp)!.members[0],background:'勇猛战士',training:{points:3,learned:[skill]}}
 const snap=inheritHistory(createCampaign({source:'save',faction,turn:11,savedLords:[m]}),c)
 const a=lords(snap)[0]
 assert.equal(a.id,before.id);assert.equal(a.legend.background,'勇猛战士')
 assert.deepEqual(snap.events,c.events);assert.equal(before.legend.training,undefined)
 assert.match(lordMemory(snap,a),/剩余技能点 3。存档确认的已学技能包括商人领主/)
 const mismatch=inheritHistory(createCampaign({source:'save',faction,turn:11,savedLords:[{...m,character:'99'}]}),c)
 assert.equal(lords(mismatch)[0].legend.training,undefined)
 before.legend.training=m.training
 assert.deepEqual(lordTraining(c,before.legend),{points:4,learned:[]})
 assert(!lordMemory(c,before).includes(skill.name));assert(!lordMemory(c,before).includes('赶路人'))
 c.armies[0].staff!.preview=true
 assert.equal(lordTraining(c,before.legend),undefined)
 assert(!lordMemory(c,before).includes('剩余技能点'))
})

test('无合邦时只有本方招募池明确接纳的传奇领主可待召，后续实授沿用人物卡',()=>{
 const local='wh_dlc03_bst_beastmen'
 const {c,sheet,l}=fake({faction:local,armies:[]})
 c.faction=local;c.race='野兽人'
 const seal='LORDS ok '+local+' 11'
 const pool='LIFE 1098-1-l-77 11 pool wh2_dlc17_bst_taurox 811 陶诺斯 - wh2_dlc17_bst_taurox - '
 const visitor=sheet(seal,pool+'wh_dlc03_bst_other',pool.replace('77','78').replace('taurox','ordinary_champion')+local)
 syncLords(c,visitor)
 assert.equal(lords(c).length,0)
 const own=sheet(seal,pool+local)
 assert(syncLords(c,own))
 const a=lords(c)[0]
 assert.equal(a.name,'陶诺斯')
 assert(!a.legend.joinedBy&&!a.legend.force&&!a.legend.character)
 assert.equal(a.legend.state,'reserve')
 assert(!syncLords(c,own))
 const dm=privateRoom(c,a.id)
 addMsg(c,dm,'chair','等你出任军团长。')
 l.armies=[{key:'95',character:'91',count:4,name:'野战军团'}];c.armies=l.armies
 assert(!commandsForce(a,c.armies[0]))
 const read=sheet(seal,'LORD 91 811 wh2_dlc17_bst_taurox 陶诺斯 3 1 0 0 0 传奇领主',pool+local)
 assert(syncLords(c,read))
 assert.equal(lords(c).length,1)
 assert.equal(a.legend.state,'army')
 assert(commandsForce(a,c.armies[0]))
 assert.equal(privateRoom(c,a.id).id,dm.id)
 assert.equal(personalEvents(c,a.id).filter(e=>/合邦/.test(e.title)).length,0)
})

test('人物事件回溯到实际回合，按题取回随从与战果，不串军团或把自动成长记作加点',()=>{
 const {c,sheet}=fake()
 syncLords(c,sheet(tyrion,stamp))
 const general=lords(c)[0]
 const logs=['win - 52 - - - 29','rank - 52','ancillary follower_1 52','skill wh3_main_skill_agent_action_success_scaling 52']
   .map((row,i)=>'LIFE '+session+'-l-'+(i+1)+' 11 '+row.replace(' ',' wh2_main_hef_tyrion 52 '))
 const next=sheet(tyrion.replace(' 5 1 1',' 6 1 1'),...logs,stamp)!
 assert.equal(next.events.length,3)
 c.turn=12
 syncLords(c,next)
 assert.equal(general.legend.rank,6)
 assert.equal(c.events?.find(e=>e.title.includes('晋升'))?.turn,11)
 const prize=c.events!.find(e=>e.title.includes('随从'))!
 prize.body='新获得「狂信徒」。'
 c.events!.push({...prize,person:'other',body:'新获得「假随从」。'}, {...prize,skill:'dummy_scaling',body:'隐藏成长'})
 c.encounters=[{id:session+'-1',turn:11,attacker:faction,defender:'test_enemy',side:'attack',attackForce:'29',defendForce:'926',
    opponent:'劳伦洛伦',kind:'land_ambush',stage:'closed',auto:false,manual:false,mode:'auto',result:'win',losses:393,opposing:521}]
 for(let i=0;i<20;i++)c.events!.push({turn:12,kind:'人物',person:general.id,title:'获得技能',body:'投入技能 '+i})
 assert.doesNotMatch(lordMemory(c,general),/狂信徒/)
 const answer=lordMemory(c,general,'刚才的战果如何，得了什么随从，多少级？')
 assert.match(answer,/第11回合.*狂信徒/)
 assert.match(answer,/劳伦洛伦.*393.*521/)
 assert.match(answer,/晋升/)
 assert.doesNotMatch(answer,/隐藏成长|假随从/)
 assert.ok((answer.match(/第\d+回合/g)||[]).length<=10)
 c.encounters.push({...c.encounters[0],id:session+'-2'})
 assert.doesNotMatch(lordMemory(c,general,'战斗损失'),/劳伦洛伦/)
 c.encounters[0].attackForce='99';c.encounters[1].attacker='ally'
 assert.doesNotMatch(lordMemory(c,general,'战斗损失'),/劳伦洛伦/)
})
test('移动中的随军工程不接受新报价，核实同一军团同一槽位后仅记一次完工',async()=>{
 const {c,sheet,army}=fake()
 const {campCompletions}=await import('../server/legends.ts')
 const {optionDraft}=await import('../shared/forces.ts')
 const {addOrder}=await import('../server/council.ts')
 syncLords(c,sheet(tyrion,stamp))
 const a=lords(c)[0]
 army.staff!.horde=true
 for(const row of ['CAMP 29 0 0 4 5 10 first,second 20 1','CAMPOFFER 29 2 shrine 4000 1 0'])forceLines([army],row.split(' '))
 c.gold=7000;c.reserve=0
 const o=addOrder(c,privateRoom(c,a.id),optionDraft(army,a.id,'campBuild','shrine','2')!)
 o.commandedBy={person:a.id,name:a.name};o.session=session;o.status='confirmed'
 c.turn=12
 delete army.staff!.camp
 for(const row of ['CAMP 29 0 0 4 5 10 first,second 20 0','CAMPOFFER 29 3 chapel 4000 1 0','CAMPQUEUE 29 2 shrine 1 1','CAMPITEM 29 3 shrine'])forceLines([army],row.split(' '))
 const camp=army.staff!.camp!
 assert(!camp.projects);assert.equal(camp.queue![0].paused,true)
 assert(!campCompletions(c,[army]))
 camp.queue=[]
 assert(!campCompletions(c,[army]))
 forceLines([army],'CAMPITEM 29 2 shrine'.split(' '))
 assert(!campCompletions(c,[{...army,character:'33'}]))
 assert(campCompletions(c,[army]))
 assert(!campCompletions(c,[army]))
 assert.equal(personalEvents(c,a.id).filter(e=>e.title.includes('营地完工')).length,1)
})
