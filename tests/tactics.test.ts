import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {seedDraft,strength,type Campaign,type Live,type Unit} from '../shared/model.ts'
import {decodeGround,groundBrief} from '../server/terrain.ts'
import {validateMission,requireFullLease} from '../server/missions.ts'
import {updateBattle} from '../server/battle.ts'
const home=fs.mkdtempSync(path.join(os.tmpdir(),'cc-test-tactics-'))
process.env.COUNCIL_HOME=home;process.env.WH3_ROOT=home;process.env.WH3_SAVES=home
const {command}=await import('../server/commands.ts')
const {put,read,attach,poll,current,list}=await import('../server/db.ts')
const {field}=await import('../server/director.ts')
const {here,liveState}=await import('../server/bridge.ts')
const {liveCampaign}=await import('../server/council.ts')
let seq=1
const pack=(sid='559-8',speed=1,lease=false,seen=true,end=false)=>{
 const lines=[
 ['CC1','battle',sid,'-','wh2_main_hef_eataine',0,seq,end?0:1,'-','-'],
 ['Q',end?'done':'conflict',speed,'-','试验',0],
 ['U','1001','elf_a',0,1,77,lease?72:0,1,lease?1:0,0,0,0,0,12,24,7,1,100,33,lease?'1001':'-',92,'grass'],
 ['U','1002','elf_b',0,1,50,0,1,0,0,0,0,0,32,64,12,0,60,30,'-',127,'forest'],
 ...(seen?[['E','2011','other',100,200,40,1,0,0,1,119,'mud']]:[]),
 ...(end?[['F','outcome','win',160,127,200,130,'00:10:11']]:[]),
 ['S',5,'ok'],['END',seq++]]
 fs.writeFileSync(here('state'),lines.map(row=>row.join('\t')).join('\n'))
}
const ack=(sid:string,oid:string,code='verified')=>fs.writeFileSync(here('ack'),['CC1',sid,oid,code,seq].join('\t'))
const action=async(c:Campaign,d:Record<string,unknown>)=>command({id:c.id,rev:c.rev,room:c.rooms.find(r=>r.mode==='battle')!.id,session:c.session,...d},new AbortController().signal)
test('地形按场次读取，保留高差、植被与未知值，忽略半写入和越界报文',()=>{
 const raw='G1\t559-8\t32\t2\n0\t0\t92\tgrass\t1\n32\t-32\t127\tforest\t-\nEND\t2\n'
 assert.equal(decodeGround(raw,'559-7'),undefined)
 assert.equal(decodeGround(raw.slice(0,-6),'559-8'),undefined)
 assert.equal(decodeGround(raw.replace('32\t-32','99999\t-32'),'559-8'),undefined)
 fs.writeFileSync(here('ground'),raw);pack()
 const a=liveState()!
 assert.equal(a.battle?.version,5)
 assert.equal(a.units[0].ammo,33);assert.equal(a.units[0].exposed,true)
 assert.equal(a.units[1].height,127);assert.equal(a.units[1].surface,'forest')
 assert.equal(a.battle?.enemies?.[0].surface,'mud')
 assert.equal(a.terrain?.cells[1][4],null)
 const c=liveCampaign(a);updateBattle(c,a)
 const b=groundBrief(c,'(32,-32)');assert.ok(typeof b!=='string'&&b.最高样点?.[2]===127&&b.通行已测点===1)
})
test('只可对目前可见的编号接敌，禁止拆分归还同一指挥器',()=>{
 pack()
 const a=liveState()!,d={...seedDraft('engage','adj','试验'),units:['1001'],target:'2011'}
 validateMission(a,d)
 assert.throws(()=>validateMission(a,{...d,type:'move',target:'9,9,12'}))
 assert.throws(()=>validateMission(a,{...d,type:'patrol',target:'8,8,8,7'}))
 pack('559-8',1,false,false)
 assert.throws(()=>validateMission(liveState()!,d),/可见/)
 a.units.forEach(u=>{u.leased=true;u.leaseKey='1001'})
 assert.throws(()=>requireFullLease(a,['1001']),/整组/)
 requireFullLease(a,['1002','1001'])
})
test('战报区分增援、回升、减员、失联、结算与失去视野',()=>{
 pack()
 const a=liveState()!,c=liveCampaign(a)
 updateBattle(c,a)
 const u=a.units[0]
 const sample=(units:Unit[],t:number)=>updateBattle(c,{...a,seq:a.seq+t,at:a.at+t*1100,battle:{...a.battle!,enemies:[]},units})
 sample([{...u,men:56}],1)
 assert.equal(strength(c.report).missing,1);assert.equal(strength(c.report).losses,21)
 assert.equal(c.lostContacts?.[0].key,'2011')
 sample([{...u,men:60},{...u,key:'1003',men:9}],2)
 const totals=strength(c.report)
 assert.equal(totals.net,17);assert.equal(totals.gains,4);assert.equal(totals.joined,9)
 pack('559-8',1,false,true,true)
 const done=liveState()!
 updateBattle(c,done)
 assert.ok(c.report?.finished);assert.equal(c.battle?.result?.verdict,'win')
 assert.equal(c.battle?.result?.remaining,127);assert.equal(c.lostContacts?.length,0)
})
test('持续委任要明示范围，暂停期间不发包，游戏接管后可停止、收回和对账',async()=>{
 pack('559-9',0)
 poll()
 const c=attach()
 put('last',c.id)
 const d={op:'field',owner:'adj',units:['1001'],accept:true,policy:'engage'}
 await assert.rejects(action(c,{...d,accept:false}))
 await assert.rejects(action(c,{...d,units:['777']}))
 await action(c,d)
 assert.ok(field(c.id))
 poll();assert.equal(fs.existsSync(here('command')),false)
 pack('559-9',1);poll()
 const ord=read(c.id).orders[0]
 assert.equal(ord.status,'sent');assert.equal(ord.type,'engage');assert.deepEqual(ord.units,['1001'])
 assert.equal(fs.readFileSync(here('command'),'utf8').split('\t')[9],'2011,1001')
 const rev=read(c.id).rev
 ack(c.session!,ord.id);pack('559-9',1,true);poll()
 assert.equal(read(c.id).rev,rev)
 assert.equal(read(c.id).orders[0].status,'confirmed')
 await action(read(c.id),{op:'stopField'})
 poll()
 const release=read(c.id).orders[0]
 assert.equal(release.enable,false);assert.deepEqual(release.units,['1001'])
 ack(c.session!,release.id);pack('559-9',1,false);poll()
 assert.ok(!field(c.id));assert.equal(read(c.id).orders[0].status,'confirmed')
})
test('临近到期时不拆队续令，收回前重读状态并且不重发已交付的指令',async()=>{
 const {decideWing,tickField}=await import('../server/director.ts')
 const {orderReceipt}=await import('../server/hall.ts')
 const {watchSummary}=await import('../server/native.ts')
 const sid='559-10'
 pack(sid,1);poll()
 const c=attach()
 put('last',c.id)
 await action(c,{op:'field',owner:'adj',units:['1001','1002'],accept:true,policy:'defend'})
 const plan=field(c.id)!,wing=plan.wings[0]
 assert.deepEqual(wing.units,['1001','1002'])
 const next=liveState()!
 next.units[0].auto=true
 assert.equal(decideWing(plan,wing,next),undefined)
 next.units[0].auto=false
 assert.deepEqual(decideWing(plan,wing,next)?.units,wing.units)
 await action(read(c.id),{op:'stopField'})
 const cc=read(c.id)
 // Snapshot A still showed both wings. Snapshot B, read by publish,
 // only shows the first lease. No stale command may be submitted.
 for(const u of next.units){u.leased=true;u.leaseKey=u.key}
 pack(sid,1,true)
 assert.equal(tickField(cc,next,false),false)
 assert(!fs.existsSync(here('command')))
 assert.equal(field(c.id)?.phase,'stopping')
 poll()
 const release=read(c.id).orders[0]
 assert.equal(release.enable,false)
 assert.deepEqual(release.units,['1001'])
 const wire=fs.readFileSync(here('command'),'utf8')
 poll()
 assert.equal(fs.readFileSync(here('command'),'utf8'),wire)
 ack(sid,release.id);pack(sid,1,false);poll()
 assert.equal(watchSummary(orderReceipt(read(c.id).orders[0])),'游戏已确认交还 1 队。')
 assert(!field(c.id));assert(!fs.existsSync(here('command')))
})
test('切换实机场次后停止原授予，后台另建记录且不改当前选择',async()=>{
 pack('560-1',0);poll()
 const c=attach();put('last',c.id)
 await action(c,{op:'field',owner:'adj',units:['1002'],accept:true,policy:'defend'})
 pack('560-2',1);poll()
 assert.ok(!field(c.id))
 assert.equal(current(),c.id)
 assert.equal(list().filter(x=>x.session==='560-2').length,1)
 assert.equal(fs.existsSync(here('command')),false)
})


test('战术聊天核对编组、队长辖权、否定、重复号、交战阶段和局部委任',async()=>{
 const {fieldSpeech}=await import('../server/field-chat.ts')
 pack('611-4')
 const c=liveCampaign(liveState()!),r=c.rooms.find(r=>r.mode==='battle')!
 const say=(text:string,who='adj')=>fieldSpeech(c,r,text,who)
 c.units[0].name='银盔骑士（持盾） · 77 人'
 c.groups=[{id:'g1',name:'机动组',owner:'rider',units:['1001'],job:'外侧机动'}]
 const horse=say('让骑兵在外围机动。')
 assert.equal(horse?.request?.policy,'flank')
 assert.deepEqual(horse?.request?.units,['1001'])
 assert.equal(horse?.request?.session,'611-4')
 const original=c.units[1]
 c.units[1]={...original,name:'艾里昂掠夺者 · 60 人',rosterKey:'wh2_main_hef_cav_ellyrian_reavers_0'}
 assert.deepEqual(say('让骑兵在外围机动')?.request?.units,['1001','1002'])
 c.units[1]={...original,name:'步行骑士 · 80 人',rosterKey:'wh_main_brt_inf_foot_squires_0'}
 assert.deepEqual(say('让骑兵在外围机动')?.request?.units,['1001'])
 c.units[1]=original
 const targets=c.battle!.enemies!
 const testTarget={...targets.find(e=>e.key==='2011')!,name:'鹰爪弩炮',x:c.units[0].x!+13,z:c.units[0].z!,men:7}
 c.battle!.enemies=[testTarget,{...testTarget,key:'2012',valid:false}]
 const shot=(q:string)=>fieldSpeech(c,r,q,'adj',true)
 assert.equal(shot('让骑兵攻击鹰爪弩炮')?.draft?.target,'2011')
 assert.match(shot('让骑兵攻击敌军鹰爪弩炮')!.body,/银盔骑士.*鹰爪弩炮/)
 assert.doesNotMatch(shot('让骑兵在外围机动')!.body,/#1001/)
 c.battle!.enemies.push({...testTarget,key:'2013',x:c.units[0].x!+1})
 assert(!shot('让骑兵攻击鹰爪弩炮')?.draft)
 assert.equal(shot('让骑兵攻击最近的鹰爪弩炮')?.draft?.target,'2013')
 assert(!shot('让骑兵攻击最近的弓箭手')?.draft)
 c.battle!.enemies=targets
 assert.equal(say('机动组攻击敌军 #2011','rider')?.draft?.target,'2011')
 assert.match(say('#1002 攻击敌军 #2011','rider')!.body,/指挥范围/)
 assert.deepEqual(say('本队前往（-30，75）','rider')?.draft?.units,['1001'])
 assert.equal(say('#1001 #1002 立即守点')?.draft?.type,'delegate')
 assert.equal(say('全部部队主动接敌')?.request?.units.length,2)
 assert.equal(say('#1001 及 #1002 持续守点')?.request?.policy,'defend')
 for(const text of ['如果#1001接敌','#1001可以进攻吗？','不要让骑兵在外围机动','#1001、#1001 移动到 (22,44)',
   '#1001 前往 (30,50)再进攻#2011','#1001 向(1,2)巡逻','#1001和#2000 进攻 #2011','骑兵外围机动然后追击']){
   const res=say(text)
   assert(!res?.request&&!res?.draft,text)
 }
 c.units[1].routing=true
 assert(!say('全部部队主动接敌')?.request)
 c.groups.push({...c.groups[0],id:'g2'})
 assert.match(say('机动组守点')!.body,/同名/)
 c.battle!.phase='deployment'
 assert.match(say('骑兵在外围机动')!.body,/交战阶段/)
 r.stage='休会'
 assert(!say('骑兵在外围机动'))
})
