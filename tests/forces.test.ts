import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {headcount,optionDraft} from '../shared/forces.ts'
import type {Campaign,Live,Force} from '../shared/model.ts'
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cc-forces-'))
process.env.COUNCIL_HOME=dir;process.env.WH3_ROOT=dir;process.env.WH3_SAVES=dir
const {createCampaign,addOrder,privateRoom}=await import('../server/council.ts')
const {armyBrief,forceLines,forceTarget}=await import('../server/forces.ts')
const {speechOrder}=await import('../server/theatre.ts')
const {liveState,publish}=await import('../server/bridge.ts')

function world(panel=true){
 const a:Force={key:'29',name:'野战军团 #29',character:'52',count:2,movement:100}
 const session='414-2',faction='wh2_main_hef_eataine',t=11
 const data=['LEADER 29 52 泰瑞昂 5 4 0 1015 83 mode0 0 0 0',
   'REG 29 0 lord 泰瑞昂 1 1 90 100 400 0 1 0',
   'REG 29 1 spear 长矛兵 80 120 69 81 63 6 0 0',
   'SKILL 29 attack 技能甲 0 3 速度提升 说明',
   'STANCE 29 mode0 普通 1 0 当前',
   'STANCE 29 mode1 急行军 0 1 禁止进攻',
   ...(panel?['PANEL 29 52 0','RATE 29 local spear 500 63 1 2','RATE 29 global spear 929 63 2 3']:[])]
 const input=['CC1 campaign '+session+' - '+faction+' '+t+' 111 1 25874 2760',
  ...data.slice(6),'A 29 2 - - 0 52 228 526 100','ARMIES ok',...data.slice(0,6),'T warn 3 SKILLS 未分配技能','END 111'].map(x=>x.replaceAll(' ','\t')).join('\n')
 fs.writeFileSync(path.join(dir,'crown_state.tsv'),input)
 const l=liveState()!
 assert(l);assert.equal(l.armies?.length,1)
 for(const row of data)forceLines([a],row.split(' '))
 const c=createCampaign({source:'live',turn:t,race:'高等精灵',gold:l.gold,faction,session,token:'-',armies:[a]})
 const sec=c.roles.find(p=>p.id==='scribe')!,r=privateRoom(c,sec.id)
 return {c,a,l,r,sec}
}

test('军团名册拒绝未知人物和异常读数，当前实体数量与预计生命值分开',()=>{
 const {c,a,l}=world()
 assert.deepEqual(l.armies?.[0].staff,a.staff)
 assert.deepEqual(headcount(a),{current:81,max:121})
 assert.equal(a.staff?.soldiers[1].next,81)
 assert.equal(armyBrief(c,[],'查询财政').some(v=>'在册部队' in v&&v.在册部队),false)
 assert(JSON.stringify(armyBrief(c,[],'第一军团编制')).includes('长矛兵'))
 const b:Force={...a,staff:undefined}
 forceLines([b],['LEADER','29','53','错人'])
 assert.equal(b.staff,undefined)
 forceLines([b],'LEADER 29 52 领主 - - - - 200 - - 1 -'.split(' '))
 forceLines([b],'CAMP 29 3 40 25 2 5 camp01,camp02'.split(' '))
 assert.equal((b as Force).staff?.health,undefined)
 assert.equal((b as Force).staff?.camp?.surplus,3)
 assert.equal((b as Force).staff?.camp?.buildings.length,2)
 assert.equal(headcount(b),undefined)
})

test('军团可报技能、姿态，但在预览或点数改变、上级变更时不能批准',()=>{
 const {c,a,l,r,sec}=world(false)
 const q=speechOrder(c,r,'请给第一军团领主学习技能甲。')!
 const o=addOrder(c,r,q.draft,undefined,sec)
 assert.equal(o.type,'skill')
 assert.equal(forceTarget(c,l,o),'29,52,attack,0,4')
 const army=l.armies![0]
 army.staff!.points=3
 assert.throws(()=>forceTarget(c,l,o),/变化/)
 army.staff!.points=4;army.staff!.preview=true
 assert.throws(()=>forceTarget(c,l,o),/变化/)
 const s=speechOrder(c,r,'让第一军团切换到急行军姿态。')!
 const order=addOrder(c,r,s.draft,undefined,sec)
 assert.equal(forceTarget(c,l,order),'29,52,mode1,mode0,100')
 army.movement=50
 assert.throws(()=>forceTarget(c,l,order),/变化/)
 army.movement=100;army.staff!.pending=1
 assert.throws(()=>forceTarget(c,l,order),/变化/)
 assert(!speechOrder(c,r,'先不要让第一军团学习技能甲'))
 assert(!speechOrder(c,r,'让第一军团学习技能甲吗？'))
 const actor=c.roles.find(a=>a.id===order.owner)!
 actor.duty='内政'
 assert.throws(()=>forceTarget(c,l,order),/将军/)
})

test('本地与全局报价不可互换，同名不猜，招募只按当下价格和军团状态写入',async()=>{
 const {c,a,l,r,sec}=world()
 const unit=a.staff!.muster!.rates[0].name
 const q=speechOrder(c,r,'请给第一军团本地招募一队'+unit+'。')!
 assert.equal(q.draft.type,'recruit')
 assert.equal(q.draft.amount,500)
 assert.equal(speechOrder(c,r,'给第一军团招募一队'+unit+'。'),undefined)
 const global=speechOrder(c,r,'请让第一军团全局招募1队'+unit+'。')!
 assert.equal(global.draft.amount,929)
 const o=addOrder(c,r,q.draft,undefined,sec)
 assert.equal(forceTarget(c,l,o),'29,52,local,spear,500,63,1,0,2')
 assert.throws(()=>forceTarget(c,l,{...o,amount:1}),/报价/)
 assert.throws(()=>forceTarget(c,{...l,gold:499},o),/保留金/)
 assert.throws(()=>forceTarget(c,l,{...o,delegated:true}),/亲自/)
 const panel=l.armies![0].staff!.muster!
 panel.count=1
 assert.throws(()=>forceTarget(c,l,o),/队列/)
 panel.count=0;panel.rates[0].slots=1
 assert.throws(()=>forceTarget(c,l,o),/报价/)
 panel.rates[0].slots=2
 const copy=structuredClone(o)
 copy.status='passed'
 const {delivery}=await import('../shared/delivery.ts')
 const permit=delivery(copy,l)!.permit
 assert(permit)
 assert.throws(()=>publish(c,copy,l.session),/单独授权/)
 assert.throws(()=>publish(c,copy,l.session,'unrelated'),/单独授权/)
 publish(c,copy,l.session,permit)
 assert.equal(copy.status,'sent')
 assert(fs.readFileSync(path.join(dir,'crown_command.tsv'),'utf8').includes('\tpanelRecruit\t29,52,local,spear,500,63,1,0,2\t1\tEND'))
})
test('缺少报价仅允许提出查看面板的请求，审批不扣费也不会自动订购',()=>{
 const {c,a,l,r,sec}=world(false)
 for(const msg of ['查一下第一军团招募报价。','请给第一军团本地招募长矛兵。']){
   const q=speechOrder(c,r,msg)!
   const o=addOrder(c,r,q.draft,undefined,sec)
   assert.equal(o.type,'muster');assert.equal(o.amount,0)
   assert.equal(forceTarget(c,l,o),'29,52')
   assert.equal(optionDraft(a,'marshal','recruit','fake','global'),undefined)
 }
})
test('存档中单体生命值不算人数，未知表、多人血池和无效读数不猜人数',async()=>{
 const {measuredStrength,readMeasures}=await import('../server/unit-counts.ts')
 const rule={men:1,land:'general',hitpoints:true}
 assert.deepEqual(measuredStrength(rule,1184,4288),{health:28,entities:1,max:1})
 assert.deepEqual(measuredStrength({...rule,men:6},123,246),{health:50})
 assert.deepEqual(measuredStrength({...rule,men:120,hitpoints:false},99,120),{entities:99,max:120})
 assert.deepEqual(measuredStrength({...rule,men:120,hitpoints:false},501,900),{})
 assert.deepEqual(measuredStrength(undefined,123,456),{})
 assert.deepEqual(measuredStrength(rule,14,13),{})
 assert.equal(readMeasures(Buffer.alloc(90)).size,0)
 const wagon={land:'chariot',men:8,vehicles:4,hitpoints:false}
 assert.deepEqual(measuredStrength(wagon,8,8),{entities:4,max:4})
 assert.deepEqual(measuredStrength(wagon,2,4),{entities:1,max:2})
 assert.deepEqual(measuredStrength(wagon,5,8),{})
 assert.deepEqual(measuredStrength({...wagon,vehicles:undefined,crew:true},8,8),{})
})
test('同档军册只补足可靠统计，换将、同数量异兵和过期报价都不可继承',async()=>{
 const {supplementArmy}=await import('../server/save-forces.ts')
 const {a,c}=world()
 const archive=structuredClone(c);archive.source='save'
 const unit=archive.armies[0]
 unit.snapshot=true
 unit.staff={soldiers:structuredClone(a.staff!.soldiers),skills:[],choices:[]}
 const current=a.staff!
 current.pending=0
 const prior=structuredClone(archive)
 for(const mismatch of ['character','slot','count','gold','owner','hp']){
   const change=structuredClone(c),army=change.armies[0]
   if(mismatch==='character')army.character='912'
   if(mismatch==='slot')army.staff!.soldiers[0].key='other'
   if(mismatch==='count')army.count=3
   if(mismatch==='gold')change.gold=12
   if(mismatch==='owner')change.faction='unrelated'
   if(mismatch==='hp')army.staff!.soldiers[1].entities=33
   supplementArmy(archive,change)
   assert.deepEqual(archive,prior)
 }
 supplementArmy(archive,c)
 assert.equal(unit.staff.upkeep,1015)
 assert.equal(unit.staff.pending,0)
 assert.equal(unit.staff.skills.length,0)
 assert.equal(unit.staff.muster,undefined)
 assert.equal(unit.staff.choices.length,1);assert(!unit.staff.choices[0].allowed)
 assert(!optionDraft(unit,'marshal','muster',unit.key))
 const brief=armyBrief(archive,[archive.roles[0]],'查看军团')
 assert.match(JSON.stringify(brief),/长矛兵缺 40 人/)
 assert(!JSON.stringify(brief).includes('500金'))
})

test('随军营建核对领军者、实际扎营、唯一槽位、报价和发展点，拒绝过期或自动批准',async()=>{
 const {c,a,l,r,sec}=world(false)
 const rows=['CAMP 29 0 0 4 5 10 camp01,camp02 20 1','CAMPOFFER 29 2 shrine 1000 2 0',
    'CAMPOFFER 29 2 tower 1000 1 1','CAMPOFFER 29 10 outOfRange 300 1 0','CAMPOFFER 29 3 bad 0 3 0','CAMPOFFER 29 2 missing',
    'STANCE 29 MILITARY_FORCE_ACTIVE_STANCE_TYPE_SETTLE 精心隐蔽营地 0 1 姿态']
 for(const army of [a,l.armies![0]]){
   army.staff!.horde=true
   for(const row of rows)forceLines([army],row.split(' '))
   assert.equal(army.staff!.camp?.projects?.length,1)
   assert(!optionDraft(army,'marshal','stance','MILITARY_FORCE_ACTIVE_STANCE_TYPE_SETTLE'))
 }
 const x=a.staff!.camp!.projects![0],subject='请让第一军团在营地建造「'+x.name+'」。'
 const q=speechOrder(c,r,subject)!
 assert.equal(q.draft.type,'campBuild')
 assert.equal(q.draft.amount,1000)
 assert(!speechOrder(c,r,'请让第一军团营建'+x.name+'吗？'))
 const o=addOrder(c,r,q.draft,undefined,sec)
 assert.equal(forceTarget(c,l,o),'29,52,2,shrine,1000,2,0,0,mode0')
 assert.throws(()=>forceTarget(c,l,{...o,delegated:true}),/亲自/)
 assert.throws(()=>forceTarget(c,l,{...o,amount:880}),/报价/)
 assert.throws(()=>forceTarget(c,{...l,gold:999},o),/保留金/)
 const f=l.armies![0]
 for(const patch of [{stance:'mode1'},{horde:false},{camp:{...f.staff!.camp,camped:false}},{camp:{...f.staff!.camp,surplus:1}}]){
    const next={...f,staff:{...f.staff!,...patch}} as Force
    assert.throws(()=>forceTarget(c,{...l,armies:[next]},o),/营地/)
 }
 assert.throws(()=>forceTarget(c,{...l,armies:[{...f,character:'19'}]},o),/营地/)
 forceLines([f],'CAMPQUEUE 29 2 tower 1'.split(' '))
 assert.throws(()=>forceTarget(c,l,o),/营地/)
 const camp=armyBrief(c,[q.owner],'建设营地')[0],simple=armyBrief(c,[q.owner],'军团人数')[0]
 assert('随军营地'in camp&&'随军营地'in simple)
 assert.deepEqual(camp.随军营地?.可营建,[[x.name,'第3槽','支出1000','2回合','0发展点']])
 assert(!simple.随军营地?.可营建)
 forceLines([a],'CAMPOFFER 29 3 shrine 1000 2 0'.split(' '))
 assert(!speechOrder(c,r,subject))
 assert(!optionDraft({...a,snapshot:true},q.owner.id,'campBuild',x.key,'2'))
 const {departmentAccount}=await import('../shared/accounts.ts')
 const dep=c.offices.find(x=>x.id===q.owner.dept)!
 assert(dep)
 o.status='confirmed';dep.budget=2000
 assert.equal(departmentAccount(c,dep).remaining,1000)
})

test('游牧群同一项目只展示第一个同价空槽，不合并不同条件的工程',async()=>{
 const {campOffers}=await import('../server/forces.ts')
 const {a}=world(false)
 a.staff!.horde=true
 for(const row of ['CAMP 29 0 0 4 5 10 camp01,camp02 20 1','CAMPOFFER 29 3 shrine 4000 1 0',
    'CAMPOFFER 29 2 shrine 4000 1 0','CAMPOFFER 29 6 shrine 5000 1 0',
    'CAMPOFFER 29 4 shrine 4000 1 0','CAMPOFFER 29 5 shrine 4000 2 0','CAMPQUEUE 29 5 tower 1']){
    forceLines([a],row.split(' '))
 }
 campOffers([a],'神恩')
 const rows=a.staff!.camp!.projects!
 assert.deepEqual(rows.map(t=>t.slot),[2,6])
 assert.match(optionDraft(a,'marshal','campBuild','shrine','2')!.detail,/4000 神恩/)
 assert(!optionDraft(a,'marshal','campBuild','shrine','4'))
})

test('后台兵源核对可脱离面板，报价必须来自本军团原生兵牌，零费要单独确认',async()=>{
 const {campOffers}=await import('../server/forces.ts')
 const {a,c,sec}=world(false)
 forceLines([a],'ELIGIBLE 29 77 3 spear,archer'.split(' '))
 forceLines([a],'ELIGIBLE 29 52 3 spear,spear'.split(' '))
 assert.equal(a.staff!.eligible,undefined)
 forceLines([a],'ELIGIBLE 29 52 36 spear,archer'.split(' '))
 assert.deepEqual(a.staff!.eligible!.units.map(x=>x.key),['spear','archer'])
 assert(!a.staff!.muster)
 assert(!optionDraft(a,'marshal','recruit','spear','local'))
 const about=armyBrief(c,[sec],'查查第一军团可用的兵源')[0]
 assert('后台兵源'in about&&about.后台兵源?.核查项数===36)
 const {a:b}=world(false)
 b.staff!.horde=true;b.staff!.pending=1
 for(const row of ['CAMP 29 0 0 4 5 10 one,two 20 1','ENLISTING 29 52 1 wh_dlc03_bst_free','PANEL 29 52 0',
    'RATE 29 local wh_dlc03_bst_free 0 0 1 2','RATE 29 global wh_dlc03_bst_free 0 0 1 2 1','RATE 29 local wh_dlc03_bst_free 0 15 1 2 1','RATE 29 local spears 0 0 1 2 1'])forceLines([b],row.split(' '))
 assert.equal(b.staff!.enlisting?.length,1)
 assert.equal(b.staff!.muster!.rates.length,0)
 forceLines([b],'RATE 29 local wh_dlc03_bst_free 0 0 1 2 1'.split(' '))
 assert(!optionDraft(b,'marshal','recruit','wh_dlc03_bst_free','local'))
 campOffers([b],'神恩')
 const free=optionDraft(b,'marshal','recruit','wh_dlc03_bst_free','local')
 assert.equal(free!.amount,0);assert.match(free!.detail,/0 神恩/)
})

test('切换选中对象逐卡许可，已打开的招募面板可只读，旧许可不能转给新卡或其他回合',async()=>{
 const {delivery,commandName}=await import('../shared/delivery.ts')
 const {c,a,l,r,sec}=world(false)
 const draft=optionDraft(a,'marshal','muster',a.key)!
 const o=addOrder(c,r,draft,undefined,sec)
 const permit=delivery(o,l)!.permit
 assert(permit)
 assert.throws(()=>commandName(o,l),/单独授权/)
 assert.throws(()=>commandName({...o,id:'another'},l,permit),/单独授权/)
 assert.throws(()=>commandName({...o,delegated:true},l,permit),/单独授权/)
 assert.throws(()=>commandName(o,{...l,turn:l.turn+1},permit),/单独授权/)
 assert.equal(commandName(o,l,permit),'panelMuster')
 for(const t of ['build','campBuild','skill','tax','manage','research','stance'] as const){
    assert.equal(delivery({...o,type:t},l)?.mode,'direct')
 }
 const edict={...o,type:'edict' as const}
 assert.throws(()=>commandName(edict,l,permit),/单独授权/)
 assert.equal(commandName(edict,l,delivery(edict,l)?.permit),'panelEdict')
 const frame=world(true).l
 assert.equal(commandName(o,frame),'readMuster')
 assert.equal(forceTarget(c,frame,o),'29,52')
 const copy=structuredClone(o)
 copy.status='passed';publish(c,copy,frame.session)
 assert(fs.readFileSync(path.join(dir,'crown_command.tsv'),'utf8').includes('\treadMuster\t29,52\t1\tEND'))
 frame.armies![0].character='97'
 assert.throws(()=>commandName(o,frame),/单独授权/)
})
