import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type {Campaign,Room,Role,Draft,Order} from '../shared/model.ts'
import {seedDraft,defaultSeat,activeRole,mood} from '../shared/model.ts'
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cc-test-'))
process.env.COUNCIL_HOME=dir;process.env.WH3_ROOT=dir;process.env.WH3_SAVES=dir
const {command}=await import('../server/commands.ts')
const {read,persist,settings,put,poll}=await import('../server/db.ts')
const {createCampaign,addMsg,makeRoom,addOrder,newTurn,privateRoom}=await import('../server/council.ts')
const {reconcile,establish,authority}=await import('../server/personnel.ts')
const {context,safeBase}=await import('../server/ai.ts')
const {liveState,match,here,publish,settle}=await import('../server/bridge.ts')
put('prefs',{...settings(),provider:'offline'})
const mock=()=>persist(createCampaign({}))
const ask=async(c:Campaign,b:Record<string,unknown>,r?:Room)=>{
  const res=await command({id:c.id,rev:c.rev,room:r?.id||c.rooms.find(x=>x.mode==='council')!.id,...b},new AbortController().signal)
  Object.assign(c,read(c.id))
  return res
}
const decide=(c:Campaign,o=c.orders[0])=>ask(c,{op:'decide',pass:true,execute:true,order:o.id,session:c.session})
test('发言轮次、一次审批、重复请求、超额投资和旧回合冻结',async()=>{
 const c=mock(),opening=c.rooms.find(x=>x.mode==='council')!
 assert.equal(opening.queue.length,3)
 const reply=await ask(c,{op:'say',round:true,text:'讨论一下预算'})
 assert.equal(reply.added?.length,3)
 assert.equal(c.rooms.find(r=>r.id===opening.id)?.stage,'讨论')
 await ask(c,{op:'say',speaker:'coin',text:'请保留 5000 金币作为预算底线'})
 assert.equal(c.orders[0].amount,5000)
 await decide(c);assert.equal(c.reserve,5000);assert.equal(c.orders[0].status,'local')
 await assert.rejects(decide(c))
 await ask(c,{op:'draft',draft:{...seedDraft('invest','coin','超额'),amount:18000,target:'t0'}})
 await assert.rejects(decide(c),/预算/)
 assert.equal(read(c.id).orders[0].status,'pending')
 await ask(c,{op:'turn'});assert.equal(c.turn,29)
 assert.equal(c.ledger.length,2)
 assert.equal(c.orders[0].status,'failed')
 await assert.rejects(decide(c))
})
test('私聊隔离、逐会话压缩和回合继承',async()=>{
 const c=mock(),r=privateRoom(c,'scribe'),hall=c.rooms.find(x=>x.mode==='council')!
 for(let i=0;i<58;i++)addMsg(c,r,'chair','私聊保密测试'+i)
 assert.ok(r.compressed>0);assert.equal(r.messages.length,58)
 assert.ok(!JSON.stringify(context(c,hall,['scribe'],'')).includes('私聊保密测试'))
 assert.ok(!JSON.stringify(context(c,privateRoom(c,'coin'),['coin'],'')).includes('私聊保密测试'))
 assert.match(JSON.stringify(context(c,r,['scribe'],'')),/私聊保密测试/)
 persist(c)
 await ask(c,{op:'turn'})
 assert.equal(privateRoom(c,'scribe').messages.length,58)
 assert.equal(mock().rooms.some(x=>x.id===r.id),false)
})
test('省市建模、少量特设班子、任免履历、待命与失守冻结',async()=>{
 const c=mock(),mode=(depth:string)=>ask(c,{op:'policy',depth,note:'',events:false})
 await mode('province')
 assert.equal(c.roles.filter(a=>a.title==='省长').length,2)
 assert.equal(c.roles.filter(a=>a.title==='市长').length,0)
 await ask(c,{op:'establish',scope:'r:t0'})
 const mayor=c.roles.find(a=>a.title==='市长')!
 assert.equal(c.roles.filter(a=>a.scope==='r:t0').length,3)
 await ask(c,{op:'establish',scope:'r:t0'})
 assert.equal(c.roles.filter(a=>a.scope==='r:t0').length,3)
 const {focus}=await ask(c,{op:'dm',role:'scribe'})
 await ask(c,{op:'say',text:'请给阿尔道夫换个市长'},c.rooms.find(r=>r.id===focus))
 const planned=c.orders[0]
 assert.equal(planned.type,'staff');assert.equal(planned.prior,mayor.id)
 assert.ok(planned.candidate?.name)
 await decide(c)
 const successor=c.roles.find(a=>a.id===planned.candidate?.id)!
 assert.equal(successor.dept,mayor.dept);assert.ok(successor.name)
 assert.equal(c.roles.find(a=>a.id===mayor.id)?.scope,'待命')
 assert.ok(c.tenures.some(x=>x.person===mayor.id&&x.until===c.turn))
 assert.throws(()=>authority(c,successor,'t1'))
 await ask(c,{op:'retire',role:successor.id,method:'辞职待命'})
 const idle=c.roles.find(a=>a.id===successor.id)!
 assert.equal(idle.scope,'待命');assert.ok(!idle.archived)
 await ask(c,{op:'role',key:idle.id,role:{...idle,scope:'r:t0',dept:mayor.dept}})
 assert.ok(activeRole(c,c.roles.find(a=>a.id===idle.id)!))
 reconcile(c,c.towns.slice(1))
 assert.throws(()=>authority(c,c.roles.find(a=>a.id===idle.id)!,'t0'))
 assert.equal(c.lost[0].key,'t0')
 assert.ok(c.rooms.some(r=>r.mode==='private'&&r.members.includes('staff')&&r.unread))
})
test('自主设定、层级循环禁止、批示重报、战报影响心态、关闭与恢复',async()=>{
 const c=mock()
 await assert.rejects(ask(c,{op:'role',key:'adj',role:{...c.roles.find(a=>a.id==='adj'),boss:'rider'}}))
 await ask(c,{op:'return',order:c.orders[0].id,note:'保留金改成 1200'})
 assert.equal(c.orders[0].status,'returned')
 await ask(c,{op:'draft',draft:{...c.orders[0],amount:1200},revisionOf:c.orders[0].id})
 assert.equal(c.orders[0].revisionOf,c.orders[1].id)
 await decide(c);assert.equal(c.reserve,1200)
 await ask(c,{op:'outcome',text:'测试胜利',win:true})
 assert.equal(mood(c,c.roles.find(a=>a.id==='marshal')!),'意气风发')
 await ask(c,{op:'policy',depth:'off',note:''})
 await assert.rejects(ask(c,{op:'say',text:'请汇报'}),/关闭/)
 await ask(c,{op:'policy',depth:'central',note:''})
 assert.ok(c.depth==='central')
})
test('军团委任、敌情提醒与撤回、队长编组冲突',async()=>{
 const c=mock()
 await ask(c,{op:'commission',key:'army2',who:'marshal',policy:'request',job:'守住本地'})
 assert.ok(c.rooms.some(r=>r.mode==='private'&&r.members[0]==='marshal'&&r.unread))
 await ask(c,{op:'revoke',key:'army2'})
 assert.equal(c.commissions[0].until,c.turn)
 const battle=c.rooms.find(r=>r.mode==='battle')!
 const group={...seedDraft('group','captain','第一编组'),units:['1','2']}
 await ask(c,{op:'draft',draft:group},battle);await decide(c)
 await ask(c,{op:'draft',draft:{...group,owner:'rider'}},battle)
 await assert.rejects(decide(c),/编组/)
 await assert.rejects(ask(c,{op:'draft',draft:{...group,type:'guard',owner:'rider'}},battle),/队长/)
 assert.equal(c.groups.length,1)
})
test('兼容 API 只接收 HTTPS 或显式本机服务地址',()=>{
 assert.equal(safeBase('https://example.com/v1/'),'https://example.com/v1')
 assert.equal(safeBase('http://127.0.0.1:13000/v1'),'http://127.0.0.1:13000/v1')
 for(const u of ['file:///key','http://remote.local/v1','https://secret@example.org/v1','https://example.org?api=key'])assert.throws(()=>safeBase(u))
})


function pulse(opts:{sid?:string,token?:string,turn?:number,kind?:'campaign'|'battle',tax?:number,cost?:number,active?:number}={}){
 const {sid='10100-2',token='-',turn=1,kind='campaign',tax=0,cost=800,active=1}=opts
 const rows=kind==='campaign'?
 ['R\tt0\ttest\t'+tax+'\t2','D\tt0\t1\t1\t12\t8\t620\t8\tb1,b2\t40\t2\tnurgle:7,chaos:10\t0\tedict_1\t0\t1\te1,e2\t1200\t0\t-','A\t29\t8\tt0\t-\t2','ARMIES\tok','B\tt0\t2\tproject_1\t'+cost+'\t3','P\tking\tneighbour\twar','POLITICS\tok','V\t1\t1\t1\t-']:
 ['U\t4\tunit_red\t0\t1\t45\t0\t1\t0','U\t8\tunit_old\t0\t0\t0\t0\t0\t0']
 fs.writeFileSync(here('state'),[['CC1',kind,sid,token,'king',turn,50,active,2400,400].join('\t'),...rows,'END\t50'].join('\n'))
 const x=liveState()
 assert.ok(x)
 return x
}
const liveBoard=(s='10100-2')=>{
 const l=pulse({sid:s})
 return persist(createCampaign({source:'live',faction:l.faction,turn:l.turn,session:l.session,towns:l.towns,gold:l.gold,income:l.income}))
}
test('游戏心跳、场次、回合、存档凭据、多人和非本人回合均校验',async()=>{
 const c=liveBoard()
 assert.equal(c.towns[0].projects?.[0].cost,800)
 assert.equal(c.towns[0].corruption,'纳垢 7 · 混沌 10')
 assert.ok(match(c,liveState()))
 assert.ok(!match(c,pulse({sid:'10100-3'})))
 const file={...c,source:'save' as const,token:'ccsave10100-2-1'}
 assert.ok(!match(file,pulse()))
 assert.ok(match(file,pulse({token:file.token})))
 assert.ok(!match(file,pulse({token:file.token,turn:2})))
 assert.ok(!match({...file,multi:true},pulse({token:file.token})))
 const x=addOrder(c,c.rooms[0],{...seedDraft('tax','coin','免税'),target:'t0'})
 x.status='passed'
 assert.throws(()=>publish(c,x,'10100-3'))
 pulse({active:0});assert.throws(()=>publish(c,x,'10100-2'))
 pulse({turn:2});assert.throws(()=>publish(c,x,'10100-2'))
 const date=new Date(Date.now()-60000);fs.utimesSync(here('state'),date,date)
 assert.equal(liveState(),null)
 assert.equal(fs.existsSync(here('command')),false)
})
test('实机模拟回执、无回执不自动重发、真实报价变动拒绝、主动战报不重复',async()=>{
 const c=liveBoard('2211-1')
 await ask(c,{op:'draft',draft:{...seedDraft('tax','coin','征税测试'),target:'t0'}})
 await decide(c)
 assert.equal(c.orders[0].status,'sent')
 const sent=fs.readFileSync(here('command'),'utf8').trim().split('\t')
 assert.equal(sent[7],c.orders[0].id)
 assert.deepEqual(sent.slice(8),['tax','t0','1','END'])
 fs.writeFileSync(here('ack'),['CC1','wrong',sent[7],'verified','52'].join('\t'))
 assert.equal(settle(c,c.orders[0]),false)
 pulse({sid:c.session,tax:1})
 fs.writeFileSync(here('ack'),['CC1',c.session,sent[7],'verified','52'].join('\t'))
 poll();poll()
 Object.assign(c,read(c.id));assert.equal(c.orders[0].status,'confirmed')
 assert.equal(c.outcomes.length,1);assert.equal(c.armies.length,1);assert.equal(c.relations?.length,1)
 assert.equal(fs.existsSync(here('command')),false)
 await ask(c,{op:'draft',draft:{...seedDraft('build','coin','发展'),target:'t0',units:['project_1','2','3'],amount:800}})
 pulse({sid:c.session,tax:1,cost:900});await assert.rejects(decide(c),/报价/)
 assert.equal(fs.existsSync(here('command')),false)
 pulse({sid:c.session,tax:1});await decide(c)
 assert.equal(fs.readFileSync(here('command'),'utf8').split('\t')[9],'t0,project_1,2,800,3')
 c.orders[0].deadline=Date.now()-1;persist(c);poll();poll();Object.assign(c,read(c.id))
 assert.equal(c.orders[0].status,'unknown')
 assert.equal(fs.existsSync(here('command')),false)
 pulse({sid:c.session,turn:2});poll();Object.assign(c,read(c.id));assert.equal(c.turn,2)
 assert.equal(c.rooms.filter(x=>x.mode==='council'&&x.turn===2).length,1)
})
test('遭遇战模拟只对已授权本方队伍发包，不可用单位和切换场次拦截',async()=>{
 const l=pulse({kind:'battle',sid:'700-1',turn:0})
 const c=persist(createCampaign({faction:'king',source:'encounter',session:l.session,units:l.units,turn:0}))
 const r=c.rooms[0]
 const d={...seedDraft('delegate','adj','守点'),units:['8']}
 await ask(c,{op:'draft',draft:d},r)
 await assert.rejects(ask(c,{op:'decide',order:c.orders[0].id,pass:true,execute:true,session:c.session},r))
 await ask(c,{op:'draft',draft:{...d,units:['4']}},r)
 pulse({kind:'battle',sid:'700-2',turn:0})
 await assert.rejects(ask(c,{op:'decide',order:c.orders[0].id,pass:true,execute:true,session:c.session},r))
 assert.equal(fs.existsSync(here('command')),false)
})

test('回合审批必须经主席确认，不接受 AI 拟案或变动后的提示',async()=>{
 const c=liveBoard('400-2')
 const send=()=>ask(c,{op:'endTurn',turn:1,session:c.session,confirm:true,target:'warn,3,ARMY_AP_AVAILABLE',noted:true})
 await assert.rejects(ask(c,{op:'draft',draft:seedDraft('endTurn','scribe','过回合')}),/主席/)
 await assert.rejects(send())
 const set=(n:number)=>{pulse({sid:c.session});fs.writeFileSync(here('state'),fs.readFileSync(here('state'),'utf8').replace('END\t50','T\twarn\t'+n+'\tARMY_AP_AVAILABLE\t未移动领主\nEND\t50'))}
 set(2);await assert.rejects(send());set(3)
 await assert.rejects(ask(c,{op:'endTurn',turn:1,session:c.session,confirm:true,target:'warn,3,ARMY_AP_AVAILABLE'}))
 await send()
 assert.equal(c.turn,1);assert.equal(c.orders[0].status,'sent')
 pulse({sid:c.session,turn:2,active:0});poll();Object.assign(c,read(c.id))
 assert.equal(c.turn,1)
 pulse({sid:c.session,turn:2,active:1});poll();poll();Object.assign(c,read(c.id))
 assert.equal(c.turn,2);assert.equal(c.orders[0].status,'confirmed')
 assert.equal(c.rooms.filter(x=>x.turn===2&&x.mode==='council').length,1)
})
test('读档继承只使用对应保存时点的履历，未来任免和待执行命令隔离',async()=>{
 const c=liveBoard('505-2')
 await ask(c,{op:'establish',scope:'r:t0'})
 const savedMayor=c.roles.find(a=>a.title==='市长')!.id
 fs.writeFileSync(here('save'),'CC1\t505-2\tccsave505-2-4\tking\t1\tEND\n')
 poll();Object.assign(c,read(c.id))
 await ask(c,{op:'retire',role:savedMayor,method:'永久离任'})
 pulse({sid:'600-1',token:'ccsave505-2-4'})
 const next=read((await command({op:'attach'},new AbortController().signal)).id)
 assert.equal(next.parent,c.id);assert.ok(next.roles.some(x=>x.id===savedMayor&&!x.archived))
 assert.equal(next.orders.filter(o=>['pending','passed','sent'].includes(o.status)).length,0)
 assert.ok(!match(c,liveState())&&match(next,liveState()))
 pulse({sid:'600-2',token:'ccsave505-2-5'})
 const other=read((await command({op:'attach'},new AbortController().signal)).id)
 assert.ok(!other.roles.some(x=>x.id===savedMayor))
})
