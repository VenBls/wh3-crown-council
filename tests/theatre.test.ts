import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {seedDraft,type Live,type Encounter,type Campaign} from '../shared/model.ts'
import {chronicle,chronicleText} from '../shared/chronicle.ts'
import {defaults,nextStep} from '../shared/steward.ts'
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cc-theatre-'))
process.env.COUNCIL_HOME=dir;process.env.WH3_ROOT=dir;process.env.WH3_SAVES=dir
const {liveState,here,publish}=await import('../server/bridge.ts')
const {addOrder,liveCampaign}=await import('../server/council.ts')
const {returnMatch,speechOrder,recordEncounters,recordTerritory}=await import('../server/theatre.ts')
const {command}=await import('../server/commands.ts')
const {persist,settings,put,poll,read,list}=await import('../server/db.ts')
const {authorize,runStep,supervise}=await import('../server/steward.ts')
put('prefs',{...settings(),provider:'offline'})
const faction='wh2_main_hef_eataine',enemy='wh2_main_def_cult_of_excess'
function send(session:string,lines:string[],kind='campaign',token='-',turn=2){
 fs.writeFileSync(here('state'),['CC1 '+kind+' '+session+' '+token+' '+faction+' '+turn+' 19 1 7907 1849',...lines,'END 19'].map(l=>l.replaceAll(' ','\t')).join('\n')+'\n')
 return liveState()!
}
const army=['ARMIES ok','A 29 8 city - 0 52 245 518 100','HOSTILE 204 222 '+enemy+' 242 520','CITY lys '+enemy+' 228 526','R city province 0 2','T ready 0 none -']
function war(id:string,phase:string,mode='-',res='-',own='-',others='-',city='-'){
 return 'WAR '+id+' 2 attack '+faction+' '+enemy+' 29 204 land_normal '+phase+' 1 1 '+mode+' '+res+' '+own+' '+others+' '+city
}
function council(c:Campaign){return c.rooms.find(x=>x.mode==='council')!}
const go=(c:Campaign,data:Record<string,unknown>)=>command({id:c.id,rev:read(c.id).rev,session:c.session,room:c.rooms[0].id,...data},new AbortController().signal)
test('自然语言识别军团、地名与科技，拒绝并列目标及过时位置',()=>{
 const l=send('100-1',[...army,'SCI idle - - -','TECH tech1 无尽征召 1'])
 const c=liveCampaign(l);c.targets=l.targets;c.targets![0].name='莱森之塔';c.research=l.research
 const r=council(c),say=(q:string)=>speechOrder(c,r,q)?.draft
 assert.equal(say('让第一军团进攻莱森之塔')?.type,'siege')
 assert.equal(say('请研究「无尽征召」')?.target,'tech1')
 assert.equal(say('别研究无尽征召'),undefined)
 assert.equal(say('派第1部队开往坐标（235，519）')?.target,'235,519')
 assert.equal(say('第一军团进攻最近的敌军')?.target,'204')
 c.hostiles!.push({...c.hostiles![0],key:'203'})
 assert.equal(say('第一军团进攻最近的敌军'),undefined)
 const attack=addOrder(c,r,say('让第一军团进攻敌军 #204')!)
 send('100-1',army.map(x=>x.replace('242 520','241 520')))
 assert.throws(()=>publish(c,attack,l.session),/变化/)
 assert(!fs.existsSync(here('command')))
 const tech=addOrder(c,r,say('科技官，请研发无尽征召！')!)
 send('100-1',[...army,'SCI busy tech2 other 2'])
 assert.throws(()=>publish(c,tech,l.session),/工期/)
 const first=c.towns[0]
 first.siege=false;first.capital=true;first.projects=[{key:'industry_1',slot:3,cost:1000,turns:1,name:'精灵工匠坊'}]
 assert.equal(say('财政大臣，在首都建造精灵工匠坊。')?.amount,1000)
 first.projects.push({...first.projects[0],slot:4,cost:1400})
 assert.equal(say('在首都建造精灵工匠坊'),undefined)
})
test('城战战损、普通占领分开核实，不允许跳步、错城、越权和重放',async()=>{
 const id='201-5-1',base=[...army,war(id,'post','auto','win','141','570','lys')]
 const l=send('201-5',[...base,'OCC '+id+' lys review'])
 const c=persist(liveCampaign(l));put('last',c.id)
 const args={encounter:id,region:'lys',confirm:true}
 await assert.rejects(go(c,{op:'occupy',option:'1063',...args}),/变化/)
 await assert.rejects(go(c,{op:'cityResult',...args,region:'other'}),/变化/)
 await assert.rejects(go(c,{op:'draft',room:council(c).id,draft:seedDraft('cityResult','marshal','请求')}),/主席/)
 await go(c,{op:'cityResult',...args})
 assert(fs.readFileSync(here('command'),'utf8').includes('cityResult\t201-5-1,lys,review\t1'))
 const request=read(c.id).orders[0]
 fs.writeFileSync(here('ack'),'CC1\t201-5\t'+request.id+'\tverified\t20\n')
 send('201-5',[...base,'OCC '+id+' lys 1063']);poll()
 assert.equal(read(c.id).orders[0].status,'confirmed')
 await assert.rejects(go(c,{op:'cityResult',...args}),/变化/)
 await assert.rejects(go(c,{op:'occupy',...args,option:'1064'}),/变化/)
 await go(c,{op:'occupy',...args,option:'1063'})
 await assert.rejects(go(c,{op:'occupy',...args,option:'1063'}),/已提交/)
 assert(fs.readFileSync(here('command'),'utf8').includes('occupy\t201-5-1,lys,1063\t1'))
 fs.writeFileSync(here('ack'),'CC1\t201-5\t'+read(c.id).orders[0].id+'\tverified\t21\n')
 const after=send('201-5',[...army,war(id,'closed','auto','win','141','570','lys'),'R lys province 0 1'])
 poll();poll()
 const latest=read(c.id)
 assert.equal(recordEncounters(latest,after),false)
 assert.equal(recordTerritory(latest,after),false)
 assert.equal(chronicle(latest).filter(x=>x.kind==='战役').length,1)
 assert.match(chronicleText(latest),/我方损失 141 · 敌方损失 570/)
 assert(!chronicleText(latest).includes('设立国库保留金'))
 assert.equal(chronicle(latest).filter(x=>x.kind==='疆域').length,1)
})
test('战役进实战再返回，严格核验原书签、部队、战损和归属，旧批文停用',async()=>{
 const id='301-5-1',key='ccsave301-5-3'
 const l=send('301-5',[...army,war(id,'pending')])
 const c=liveCampaign(l);recordEncounters(c,l)
 const old=addOrder(c,council(c),{...seedDraft('march','marshal','移防'),target:'240,520',units:['29']})
 persist(c);put('last',c.id);put('bookmark:'+key,c)
 const orig='ORIGIN '+id+' 2 '+faction+' '+faction+' '+enemy
 const units=['U 1001 spears 0 1 25 0 1 0 0 0 0 0 90 45 0 0 25']
 send('302-6',[orig,'Q deployment 1 - - 0','S 6 ok','STEP start ok',...units],'battle','-',0)
 poll()
 const child=read(list().find(x=>x.session==='302-6')!.id)
 assert.equal(child.parent,c.id)
 await assert.rejects(go(c,{op:'follow',session:'302-6',encounter:'301-5-9'}),/本战役/)
 assert.equal((await go(c,{op:'follow',session:'302-6',encounter:id})).id,child.id)
 await assert.rejects(go(child,{op:'battleStep',encounter:id,step:'finish',confirm:true}),/阶段/)
 send('302-6',[orig,'Q done 1 - - 0','S 6 ok','F outcome win 602 574 451 151 3:47','STEP return ok',...units],'battle','-',0)
 poll()
 const battle=read(child.id)
 assert(battle.report?.finished)
 const result=send('303-7',[...army,war('303-7-1','post','real','win','28','300')],'campaign',key)
 const change=(p:Partial<Encounter>):Live=>({...result,encounters:result.encounters!.map(e=>({...e,...p}))})
 for(const attempt of [change({losses:27}),change({defendForce:'211'}),change({mode:'auto'}),change({side:'defend'}),{...result,token:'ccsave999-9-2'}])assert(!returnMatch(c,c,battle,attempt))
 assert(returnMatch(c,c,battle,result))
 poll()
 const restored=read(c.id)
 assert.equal(restored.session,result.session)
 assert.equal(restored.encounters?.length,1)
 assert.equal(restored.encounters?.[0].origin,id)
 assert.equal(restored.orders.find(o=>o.id===old.id)?.status,'failed')
 assert.equal((await go(battle,{op:'follow',session:result.session,encounter:id})).id,c.id)
})
test('秘书授权遵守首都亲批、单回合上限、期限、原始报价及战时撤销',()=>{
 const l=send('400-1',army)
 Object.assign(l.towns[0],{managed:false,siege:false,capital:true,projects:[{key:'hef_industry_1',name:'工匠坊',cost:1000,slot:3,turns:1}]})
 const c=liveCampaign(l);c.orders=[]
 const m=authorize(c,l,{confirm:true,session:l.session,turn:l.turn,mandate:{...defaults,delegate:true,advance:true}})
 const step=nextStep(c,l,m)
 assert.equal(step.type,'propose')
 const run=()=>runStep(c,l,{key:step.key,action:'propose',token:m.token,turn:l.turn,session:l.session},()=>assert.fail(),()=>assert.fail())
 run()
 assert.equal(nextStep(c,l,{...m,personal:['city']}).type,'hold')
 assert.equal(nextStep(c,l,{...m,cap:990}).type,'hold')
 assert.equal(nextStep(c,l,m).type,'build')
 assert.equal(nextStep(c,l,{...m,until:Date.now()-2}).type,'stop')
 const city={id:'400-1-1',region:'lys',name:'lys',review:true}
 assert.equal(nextStep(c,{...l,capture:city},m).type,'stop')
 assert.equal(nextStep(c,{...l,notice:{id:'n',kind:'event',title:'请选择',text:'',ready:false}},m).type,'hold')
 l.towns[0].projects![0].cost=999
 assert.equal(nextStep(c,l,m).type,'stop')
 c.orders[0].status='confirmed'
 assert.equal(nextStep(c,l,m).type,'endTurn')
 assert.equal(nextStep(c,{...l,control:{state:'warn',count:1,notification:'a',title:'未分配'}},m).type,'hold')
 supervise({...l,capture:city},c.id)
 assert.throws(run,/停止/)
})
test('过回合后代收一次普通通知，定向开会只请求一次，不允许代为审批会议草案',async()=>{
 const sid='456-1',l=send(sid,army)
 const c=liveCampaign(l);c.orders=[]
 persist(c);put('last',c.id)
 const mandate={...defaults,propose:false,consult:['coin','marshal'],notices:true,advance:true}
 const m=(await go(c,{op:'authorizeSteward',mandate,turn:2,confirm:true})).term!
 assert.equal(nextStep(c,l,m).type,'endTurn')
 const notice='NOTICE 456-1-n-1 event 任务完成 占领一座城镇 '
 const pending=send(sid,[...army,notice+'0'],'campaign','-',3);poll()
 assert.equal(read(c.id).events?.some(e=>e.ref===sid+'-n-1'),false)
 assert.equal(nextStep(read(c.id),pending,m).type,'hold')
 const l3=send(sid,[...army,notice+'1'],'campaign','-',3);poll()
 poll()
 assert.equal(chronicle(read(c.id)).filter(x=>x.title==='任务完成').length,1)
 const step=nextStep(read(c.id),l3,m)
 assert.equal(step.type,'notice')
 const data={op:'stewardStep',turn:3,token:m.token,action:'notice',key:step.key}
 await go(c,data)
 const o=read(c.id).orders[0]
 assert(o.delegated&&o.owner==='scribe'&&o.type==='notice')
 fs.writeFileSync(here('ack'),'CC1\t456-1\t'+o.id+'\tverified\t20\n')
 const ready=send(sid,army,'campaign','-',3);poll()
 const request=nextStep(read(c.id),ready,m)
 assert.equal(request.type,'consult')
 assert.deepEqual(request.units,['coin','marshal'])
 const chat={...data,key:request.key,action:'consult'}
 await assert.rejects(go(c,{...chat,token:crypto.randomUUID()}),/停止/)
 await go(c,chat)
 const updated=read(c.id),r=council(updated)
 assert.equal(r.consulted,'done')
 assert.deepEqual(r.messages.slice(-2).map(m=>m.role),['coin','marshal'])
 assert.equal(updated.orders.filter(o=>o.delegated).length,1)
 assert.deepEqual(chronicle(updated).filter(x=>x.title==='任务完成').map(x=>x.source),['秘书代收'])
 assert.deepEqual(updated.orders.filter(o=>o.turn===3&&o.status==='pending').map(o=>o.type),['reserve'])
 assert.equal(nextStep(updated,ready,m).type,'stop')
 await assert.rejects(go(c,chat),/变化/)
})

test('真实存档回合与控制力的字段需要重复回合值和明确上下界',async()=>{
 const {headerTurn,provinceOrder}=await import('../server/saves.ts')
 assert.equal(headerTurn(['a',1,4,4,'b']),4)
 for(const header of [[0,1,2,3],[0,1,0,0],[0,1,2.5,2.5],[0,1,'4',4],[0,5]])assert.throws(()=>headerTurn(header),/回合/)
 assert.equal(provinceOrder(['a','b',45,-11,100,-100]),-11)
 for(const fields of [[0,1,2,-3,99,-100],[0,1,2,3,100,100],[0,1,2,-101,100,-100],[0,1,2]])assert.equal(provinceOrder(fields),undefined)
})

test('行省重复读数只计一次，区分实际变化、预测和缺失值，队列去重并限制地块',async()=>{
 const {readProvinces,provinceBrief,digestTurn}=await import('../shared/brief.ts')
 const line=(id:string)=>'D '+id+' 0 0 -11 5 202 4 - 25 1 - 0 - 0 0 - 654 0 - 1'
 const c=liveCampaign(send('505-6',[...army,'R small province 0 1',line('city'),line('small'),
  'WORK city 3 workshop 2 0','WORK city 3 later 10 1','WORK city 4 outside 7 1','WORK missing 0 outside 1 0','WORK small 1 farm - 1']))
 assert.deepEqual(c.towns[0].works,[{key:'workshop',name:'workshop',slot:3,turns:2,paused:false}])
 assert.equal(c.towns[1].works![0].turns,undefined)
 const [p]=readProvinces(c.towns)
 assert.deepEqual([p.name,p.order,p.income,p.forecast,p.owned],['province',-11,654,1,2])
 c.ledger=[{turn:1,gold:0,income:0,at:1,reserve:0,count:2,provinces:[{...p,order:-6}]}]
 assert.equal(provinceBrief(c)[0].change,-5)
 const actions=digestTurn(c)
 assert.equal(actions.find(a=>a.kind==='急务')!.body,'province行省控制力为 -11，较上回合下降 5，游戏预计每回合增加 1。')
 assert.equal(actions.find(a=>a.kind==='在建')!.body,'city的workshop还需 2 回合，small的farm已暂停。')
 Object.assign(c.towns[1],{order:-10,provinceIncome:655,forecast:-2})
 const [conflict]=provinceBrief(c)
 assert.deepEqual([conflict.order,conflict.change,conflict.income,conflict.forecast],[undefined,undefined,undefined,undefined])
 assert(!digestTurn(c).some(a=>a.kind==='急务'))
})

test('复盘资料按存档指纹或实机标记核对，拒绝错档、错回合、多人和错误辖区',async()=>{
 const {canResume}=await import('../server/folios.ts')
 const book=liveCampaign(send('506-2',army))
 const token='ccsave506-2-1',digest='b'.repeat(64)
 const folio={format:1 as const,digest,token,book,battles:[]}
 const live={...book,session:'507-1',token}
 const save={...live,source:'save' as const,digest}
 assert(canResume(save,folio));assert(canResume(live,folio))
 for(const different of [{...save,digest:'a'.repeat(64)},{...save,token:'ccsave506-2-2'},{...live,turn:3},
   {...live,multi:true},{...live,gold:10},{...live,towns:[]},{...live,faction:enemy}])assert(!canResume(different,folio))
 assert(!canResume(live,{...folio,book:{...book,session:'507-1'}}))
})
test('公开编年史不披露私聊原话、未通过批示或已办事项的私密标题与回执',()=>{
 const c=liveCampaign(send('507-3',army))
 const r={...council(c),id:'private',mode:'private' as const}
 c.rooms.push(r)
 const o={...seedDraft('reserve','coin','隐私标题','隐私详情'),result:'隐私回执',id:'prv',at:0,turn:2,room:r.id,status:'returned' as const}
 c.orders.push(o)
 assert(!chronicleText(c,chronicle(c)).includes('隐私'))
 c.orders.push({...o,id:'done',status:'local'})
 const record=chronicleText(c,chronicle(c))
 assert(record.includes('私下交办'))
 assert(!record.includes('隐私'))
})

test('裁决从当次面板读取，禁止代选或改价，真实选择只记一次，事后可辨别异议',async()=>{
 const sid='726-14',id=sid+'-n-8'
 const open=[...army,'INFLUENCE 48','NOTICE '+id+' dilemma 年少无知 宫廷纷争 1','OPTION '+id+' FIRST 不予理会 1 影响力+10 -','OPTION '+id+' SECOND 补偿 1 金币-1500，影响力+20 -','OPTION '+id+' THIRD 不可选 0 - -']
 const l=send(sid,open)
 assert(!l.notice?.ready);assert.equal(l.influence,48)
 assert.equal(l.notice?.options?.length,3)
 const c=liveCampaign(l);persist(c);put('last',c.id)
 assert.throws(()=>addOrder(c,council(c),seedDraft('ruling','coin','选择','擅自决定')),/主席/)
 await assert.rejects(go(c,{op:'notice',notice:id,confirm:true}))
 const opt={op:'ruling',notice:id,option:'SECOND',title:'补偿',effect:'金币-1500，影响力+20',confirm:true}
 for(const bad of [{option:'THIRD'},{notice:id+'1'},{confirm:false},{action:'notice'},{effect:'金币-500'},{session:'100-1'}])await assert.rejects(go(c,{...opt,...bad}))
 await go(c,opt)
 assert(fs.readFileSync(here('command'),'utf8').includes('\truling\t'+id+',SECOND\t1\tEND'))
 await assert.rejects(go(c,opt))
 const item='RULING '+id+' SECOND 2 年少无知 补偿 金币-1500，影响力+20'
 send(sid,[...army,item,item,'INFLUENCE 68']);poll();poll()
 const done=read(c.id)
 assert.equal(done.orders[0].status,'confirmed')
 assert.equal(done.influence,68);assert.equal(done.events?.filter(e=>e.ref===id).length,1)
 assert.equal(chronicle(done).filter(e=>e.title==='年少无知 · 补偿').length,1)
 assert.equal(done.events?.some(e=>e.title.includes('不可选')),false)
})
test('教学说明与普通收件分开授权，未知提示必须交回主席',()=>{
 const id='727-15-n-9',l=send('727-15',[...army,'NOTICE '+id+' tutorial 诸国度恩主 关于奥苏安 1'])
 const c=liveCampaign(l),m={...defaults,id:c.id,session:l.session,from:c.turn,token:'test',until:Date.now()+30000,advance:true,notices:true}
 assert.equal(nextStep(c,l,m).type,'hold')
 assert.equal(nextStep(c,l,{...m,tutorials:true}).type,'notice')
 const next=send('727-15',[...army,'NOTICE '+id+' tutorial 未知 关于奥苏安 1'])
 assert.equal(next.notice?.ready,false)
 assert.equal(nextStep(c,next,{...m,tutorials:true}).type,'hold')
})
test('外交来访不抢答，跨回合先记本方条约、后更新辖区，事件选择不会记成新建筑',async()=>{
 const {digestTurn}=await import('../shared/brief.ts')
 const normal=send('901-19',army)
 const c=liveCampaign(normal)
 send('901-19',['VISIT 901-19-v-1 elf 精灵 diplomatic_option_nonaggression_pact empty 1',
 'TREATY 901-19-d-1 2 elf nap agreed in','TREATY 901-19-d-1 2 elf nap agreed in',
 'TREATY 902-20-d-1 2 elf nap agreed in','TREATY 901-19-d-2 2 elf unknown agreed in',
 'TREATY 901-19-d-3 3 elf military ended out'])
 fs.writeFileSync(here('state'),fs.readFileSync(here('state'),'utf8').replace('19\t1\t7907','19\t0\t7907'))
 const latest=liveState()!
 assert.deepEqual(latest.visit?.terms,['互不侵犯协议'])
 assert.equal(latest.treaties?.length,1)
 assert.match(nextStep(c,latest,{...defaults,advance:true,notices:true,id:c.id,session:latest.session,from:2,token:'a',until:Date.now()+5500}).message,/外交/)
 assert.ok(recordTerritory(c,latest));assert.ok(!recordTerritory(c,latest))
 assert.equal(c.events!.length,1)
 assert.equal(c.towns.length,1);assert.equal(c.events![0].kind,'外交')
 assert.ok(chronicle(c).some(x=>x.title.includes('互不侵犯协议')))
 c.turn++
 c.events!.push({kind:'政令',title:'年少无知',turn:c.turn,body:'选择赔偿',ref:'901-19-n-2'})
 assert.ok(digestTurn(c).some(x=>x.kind==='外交'))
 assert.ok(digestTurn(c).some(x=>x.kind==='裁决'))
 assert.ok(!digestTurn(c).some(x=>x.kind==='营造'))
})
test('使节答复只认同一会话、对方、双向纯互不侵犯及游戏的最终结果',async()=>{
 for(const accept of [true,false]){
  const sid=accept?'946-5':'946-6',visit=sid+'-v-1',term='diplomatic_option_nonaggression_pact'
  const c=liveCampaign(send(sid,army));persist(c);put('last',c.id)
  function arrive(rows:string[]){
   send(sid,rows)
   fs.writeFileSync(here('state'),fs.readFileSync(here('state'),'utf8').replace('19\t1\t7907','19\t0\t7907'))
   return liveState()!
  }
  const line=['VISIT',visit,'elf','精灵',term,term,'1','使者','nap','1'].join(' ')
  const answer={op:'treaty',party:'elf',leader:'使者',name:'精灵',confirm:true,visit,term:'nap',accept}
  for(const broken of [[line+' x'],[line,line],[line.replace(' '+term,' '+term+',diplomatic_option_payment_780')],[line.replace(' 使者 ',' - ')],[line.replace(' elf ',' - ')],[line.replace('nap 1','nap 0')]]){
   assert(!arrive(broken).visit?.simple)
   await assert.rejects(go(c,answer))
  }
  assert(arrive([line]).visit?.simple)
  for(const wrong of [{term:'trade'},{action:'yes'},{party:'other'},{leader:'甲'},{confirm:false},{visit:visit+'1'},{accept:1},{session:'000-3'}])await assert.rejects(go(c,{...answer,...wrong}))
  await go(c,answer)
  assert(fs.readFileSync(here('command'),'utf8').includes('\ttreaty\t'+visit+',elf,nap\t'+(accept?1:0)+'\tEND'))
  await assert.rejects(go(c,answer))
  arrive(['TREATY '+sid+'-d-2 2 other nap agreed in '+visit]);poll()
  assert.equal(read(c.id).orders[0].status,'sent')
  const event=accept?'TREATY '+sid+'-d-1 2 elf nap agreed in '+visit:'DECLINED '+visit+' 2 elf nap'
  send(sid,[...army,event,event]);poll();poll()
  const book=read(c.id)
  assert.equal(book.orders[0].status,'confirmed')
  assert.equal(chronicle(book).filter(e=>e.kind==='外交'&&e.title.includes('互不侵犯')&&!e.title.includes('other')).length,1)
 }
})

test('秘书私聊按实际承办人转交事务并在原会话回执，原话不进入承办人历史',async()=>{
 const l=send('10243-1',[...army,'SCI idle - - -','TECH tech1 无尽征召 1'])
 const c=liveCampaign(l)
 c.research=l.research
 c.towns=[{key:'city',name:'洛瑟恩',major:true,province:'伊泰恩',full:true,exempt:false,managed:false,edicts:[{name:'征募',key:'recruit'}],siege:false,projects:[{name:'谷仓',key:'grain',slot:2,cost:850,turns:2}]},{key:'port',name:'安格瑞尔',province:'伊泰恩',exempt:false,managed:false}]
 const {privateRoom,receiptMessage}=await import('../server/council.ts')
 const r=privateRoom(c,'scribe'),p=privateRoom(c,'coin'),scholar=privateRoom(c,'scholar')
 const check=(query:string)=>speechOrder(c,r,query,'scribe')
 assert.equal(check('请研究无尽征召')?.owner.id,'scholar')
 assert.equal(check('给伊泰恩行省免税')?.draft.type,'tax')
 assert.equal(check('为洛瑟恩所在的行省免税')?.draft.type,'tax')
 assert.equal(check('给洛瑟恩免税'),undefined)
 assert.equal(check('请伊泰恩开启自动建设')?.draft.type,'manage')
 assert.equal(check('请在伊泰恩行省颁布敕令「征募」')?.draft.type,'edict')
 assert.equal(check('现在不要给伊泰恩免税'),undefined)
 assert.equal(check('请在洛瑟恩建造谷仓')?.draft.amount,850)
 assert.equal(check('第一军团前往(222,553)')?.owner.id,'marshal')
 assert.equal(speechOrder(c,p,'请研究无尽征召'),undefined)
 assert.equal(speechOrder(c,council(c),'请研究无尽征召','envoy'),undefined)
 assert.equal(speechOrder(c,p,'第一军团前往(222,553)'),undefined)
 c.towns[0].full=false
 assert.equal(check('请在伊泰恩行省颁布敕令「征募」'),undefined)
 const draft=check('请研究无尽征召')!.draft
 assert.throws(()=>addOrder(c,r,draft),/私聊/)
 const before=structuredClone(scholar.messages)
 persist(c)
 await assert.rejects(go(c,{op:'draft',room:r.id,draft,via:'scribe',forwardedBy:'scribe'}),/私聊/)
 await go(c,{op:'say',room:r.id,text:'请研究无尽征召'})
 const x=read(c.id),o=x.orders[0]
 assert.equal(o.forwardedBy,'scribe');assert.equal(o.owner,'scholar');assert.equal(o.status,'pending')
 assert.equal(o.type,'research');assert.equal(o.room,r.id)
 const origin=x.rooms.find(t=>t.id===r.id)!
 assert(origin.messages.at(-1)?.body.includes('承办'))
 o.status='confirmed';o.result='已在队列中'
 receiptMessage(x,o)
 assert.equal(origin.messages.at(-1)?.role,'scribe')
 assert.match(origin.messages.at(-1)!.body,/已在队列中/)
 assert.deepEqual(x.rooms.find(t=>t.id===scholar.id)!.messages,before)
 assert(!chronicleText(x).includes('请研究无尽征召'))
})

test('行省戒律、税制、自动建设在编年史按省去重，区分选中与生效，也能读回游戏内手改',()=>{
 const l=send('309-24',army)
 const cities=['north','north2','south'].map((key,i)=>({key,name:key,province:i===2?'南伊瑞斯':'北伊瑞斯',full:true,managed:false,exempt:false}))
 const c=liveCampaign({...l,towns:cities})
 const changed={...l,seq:l.seq+1,towns:cities.map(t=>t.key==='south'?t:{...t,exempt:true,managed:true,selectedEdictKey:'income',selectedEdict:'凤凰王贡品'})}
 const receipt={...seedDraft('edict','coin','北伊瑞斯 · 凤凰王贡品','仅在私聊说明'),units:['income','-','-'],target:'north2',room:'private',session:c.session,id:'decree',turn:c.turn,status:'confirmed' as const,at:12,result:'私聊细节'}
 c.orders.push(receipt)
 assert.equal(recordTerritory(c,changed),true)
 assert.equal(recordTerritory(c,changed),false)
 assert.equal(c.events!.filter(x=>x.kind==='政令').length,3)
 const first=chronicle(c).filter(x=>x.kind==='政令')
 assert.equal(first.length,3)
 assert.equal(first.filter(e=>e.title.includes('已选戒律')&&e.title.includes('凤凰王贡品')).length,1)
 assert(!first.some(e=>e.title.includes('生效')||e.title.includes('南伊瑞斯')||e.body.includes('私聊')))
 c.towns=structuredClone(changed.towns)
 const manual={...changed,seq:changed.seq+1,towns:changed.towns.map(t=>t.key==='south'?t:{...t,selectedEdictKey:'militia',selectedEdict:'整肃城市民兵'})}
 assert(!recordTerritory(c,{...manual,session:'different'}))
 assert(!recordTerritory(c,{...manual,active:false}))
 const partial=structuredClone(c)
 assert(recordTerritory(partial,{...manual,towns:manual.towns.slice(1)}))
 assert.equal(partial.events!.at(-1)!.kind,'疆域')
 assert.equal(partial.events!.length,c.events!.length+1)
 assert(!recordTerritory(c,{...manual,towns:[manual.towns[0],...changed.towns.slice(1)]}))
 assert(recordTerritory(c,manual))
 assert.match(c.events!.at(-1)!.body,/取代「凤凰王贡品」/)
 c.towns=manual.towns
 const active={...manual,turn:l.turn+1,seq:manual.seq+1,towns:manual.towns.map(t=>t.key==='south'?t:{...t,selectedEdict:undefined,selectedEdictKey:undefined,edict:'整肃城市民兵',edictKey:'militia'})}
 assert(recordTerritory(c,active))
 assert.equal(c.events!.at(-1)!.title,'北伊瑞斯 · 戒律生效 · 整肃城市民兵')
 assert.equal(c.events!.at(-1)!.turn,l.turn+1)
 assert.equal(chronicle(c).filter(x=>x.kind==='政令').length,5)
})

test('戒律效果只信本省完整控制的首府与候选，重复条目和过期报价不执行',async()=>{
 const {edictDetail}=await import('../shared/edicts.ts')
 const rows=['R tower north 0 3','D tower 1 0 0 11 70 0 - 2 0 - 0 - 0 1 guard,wealth 120 0 - -4',
  'R town north 0 1','D town 0 0 0 5 50 0 - 2 0 - 0 - 0 1 guard,wealth 120 0 - -4',
  'EDICT_INFO tower guard [[col:green]]掌控力+4[[/col]]','EDICT_INFO tower guard 掌控力+4',
  'EDICT_INFO town guard 普通城镇数据','EDICT_INFO tower other 其他选项','T ready 0 none -']
 const l=send('901-23',rows)
 const c=liveCampaign(l),t=l.towns[1]
 assert.equal(t.edicts?.length,2)
 assert.deepEqual(t.edicts![0].effects,['掌控力+4'])
 assert.equal(t.edicts![1].effects,undefined)
 const card={...seedDraft('edict','coin','北省 · 治安',edictDetail(t,t.edicts![0])),id:'deca1',turn:c.turn,at:1,room:council(c).id,target:t.key,units:['guard','-','-'],status:'passed' as const,result:'',enable:true}
 send(l.session,rows.map(s=>s.replaceAll('+4','+2')))
 assert.throws(()=>publish(c,card,l.session),/行省戒律已变化/)
})
