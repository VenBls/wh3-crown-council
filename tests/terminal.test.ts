import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import {once} from 'node:events'
import type {Entry,Outgoing} from '../server/terminal.ts'
import type {nativeSpeaker} from '../server/native.ts'

const home=fs.mkdtempSync(path.join(os.tmpdir(),'cc-desktop-'))
for(const k of ['WH3_ROOT','WH3_SAVES','COUNCIL_HOME','COUNCIL_FOLIOS'])process.env[k]=home
delete process.env.OPENAI_API_KEY
const {TerminalSession,parseTerminal,terminalScene}=await import('../server/terminal.ts')
const {here,liveState}=await import('../server/bridge.ts')
const {read,put,list,seed,current,persist,poll}=await import('../server/db.ts')
const {field,resetIfDisconnected}=await import('../server/director.ts')
const {meeting}=await import('../server/hall.ts')
const {addMsg}=await import('../server/council.ts')
const {rosterRows}=await import('../server/roster.ts')
const {publicServices}=await import('../server/providers.ts')
put('prefs',{provider:'offline',apiModel:'sample',model:''})
seed()
const row=(...parts:(string|number)[])=>parts.join('\t')+'\n'
const open=(session:string,kind='frontend'):Entry=>({session,kind,nonce:session+'-1',tick:10,page:'chat',target:'-'})
function heartbeat(e:Entry,turn=1){
 const {session:id,kind}=e
 if(kind==='frontend'){
   fs.rmSync(here('state'),{force:true})
   fs.writeFileSync(here('menu'),row('CCM3',id,14,1,'-','idle','END'))
 }else if(kind==='campaign'){
   fs.writeFileSync(here('state'),row('CC1','campaign',id,'-','wh_main_emp_empire',turn,14,1,6000,300)+row('T','ready',0,'none','-')+row('R','town','prov',0,1)+row('END',14))
 }else{
   fs.writeFileSync(here('state'),row('CC1','battle',id,'-','wh2_main_hef_eataine',0,15,1,'-','-')+
    row('Q','conflict',0,'-','测试',0)+row('U','1001','elf',0,1,80,0,1,0,0,0,0,0,10,20,0,1,80,10,'-',55,'forest')+
    row('E',2011,'spearmen',100,200,40,1,0,0,1,119,'mud')+row('S',5,'ok')+row('END',15))
 }
}
type Line={id:string,code:string,title:string,body:string,self:boolean,person:boolean,name:string,tag:string,key:string,state:string,pass:boolean,event?:string}
type State={epoch:string,thread:string,group:boolean,members:Line[],roster:Line[],messages:Line[],orders:Line[],scene:{battle:boolean,enemy:string},older:boolean}
function client(e:Entry,ask?:typeof nativeSpeaker){
 heartbeat(e)
 put('native-rules',{})
 const log:Outgoing[]=[],busy=new Set<string>()
 const host=new TerminalSession(e,busy,m=>log.push(m),ask)
 host.show(e)
 const state=()=>log.findLast(f=>f.type==='state') as unknown as State
 const send=(op:string,fields:Record<string,unknown>={})=>host.handle({op,epoch:state().epoch,code:state().thread,...fields})
 const say=(text:string,style='smart',all=false)=>send('say',{text,style,all})
 const book=()=>read(list().find(x=>x.session===e.session)!.id)
 const errors=()=>log.filter(f=>f.type==='error').map(m=>m.text)
 return {host,log,busy,state,send,say,book,errors}
}
test('只有单机场景的短期点击可打开窗口，票据不能携带命令、密钥或地址',()=>{
 const now=Date.now(),e=open('214-80')
 const body=row('CCT1',e.kind,e.session,e.tick,Math.floor(now/1000),e.nonce,'chat','-','END')
 assert.deepEqual(parseTerminal(body,now,now),e)
 assert(!parseTerminal(body,now-46000,now))
 assert(!parseTerminal(body,now+1600,now))
 for(const txt of [body+'bad',body.replace('chat','endTurn'),body.replace('chat','https://invalid'),body.replace('frontend','multi'),body.replace(e.nonce,'200-80-1'),body.replace('\t-\t','\tkey\t')])assert(!parseTerminal(txt,now,now))
 heartbeat(e);assert(terminalScene(e))
 heartbeat(open('214-81','battle'));assert(!terminalScene(e))
 assert.throws(()=>new TerminalSession(e,new Set(),()=>{}))
})
test('主菜单群聊、点名、创建专题群、私聊隔离，未选择的席位不收到私聊',async()=>{
 const n=list().length,before=current(),d=client(open('215-1'))
 const all=d.state().members,main=d.state().thread
 await d.say('各位谈谈开局','smart',true)
 assert.deepEqual(d.state().messages.slice(-all.length).map(m=>m.name),all.map(a=>a.name))
 await d.say('@'+all[2].tag+' @'+all[0].tag+' 请分别发言。')
 assert.deepEqual(d.state().messages.slice(-2).map(m=>m.name),[all[2].name,all[0].name])
 const mark='单独一封手札'
 await d.send('select',{code:all[0].code})
 await d.say(mark)
 assert(d.state().messages.some(m=>m.body===mark))
 await d.send('group',{members:[all[0].code,all[1].code],title:'新议题'})
 assert.equal(d.state().members.length,2)
 assert(!d.state().messages.length)
 await d.send('select',{code:main})
 assert(!d.state().messages.some(m=>m.body===mark))
 assert.deepEqual(d.errors(),[])
 const count=d.state().messages.length
 await d.say('直接下令','order')
 await d.say('sk-'+'a'.repeat(12))
 assert.equal(d.errors().length,2)
 assert.equal(d.state().messages.length,count)
 assert(!JSON.stringify(d.log).includes('sk-'+'a'.repeat(12)))
 assert(!fs.existsSync(here('command'))&&list().length===n&&before===current())
})
test('慢回复期间可切换会话，消息先显示，分角色增量不会写进私聊',async()=>{
 let resume!:()=>void
 const blocked=new Promise<void>(r=>{resume=r})
 const d=client(open('215-2'),async(c,r,ids,t,p,s,write)=>{
    write?.({type:'speech',role:ids[0],delta:'已收到'})
    await blocked
    return {speeches:[{role:ids[0],body:'已收到问题。',stance:'讨论'}],proposal:null}
 })
 const before=d.state(),first=before.members[0]
 const answering=d.say('给出意见')
 assert(d.busy.size===1&&d.state().messages.at(-1)?.self)
 assert(d.log.some(x=>x.type==='delta'&&x.text==='已收到'))
 await d.send('select',{code:first.code})
 assert(!d.state().group&&!d.state().messages.length)
 resume();await answering
 assert(!d.busy.size&&!d.state().messages.length)
 await d.send('select',{code:before.thread})
 assert.equal(d.state().messages.at(-1)?.body,'已收到问题。')
})
test('战役终端按审批策略交办、复批、重读换回合，不改网页选中的历史存档',async()=>{
 const e=open('216-1','campaign'),before=current(),d=client(e)
 const start=d.state(),clerk=start.roster.find(x=>x.person)!
 await d.send('select',{code:clerk.code})
 await d.say('保留 600 金币作为储备。')
 assert.equal(d.book().reserve,600,JSON.stringify(d.errors()))
 assert.equal(d.state().messages.filter(m=>m.self).length,1)
 assert(d.state().messages.some(m=>m.event==='automatic'&&!m.self))
 assert(d.state().messages.some(m=>m.event==='receipt'&&!m.self))
 await d.send('rules',{rules:{civil:'major',field:'auto',panels:false}})
 await d.say('留出 2000 金币作为储备。')
 assert.equal(d.book().reserve,600)
 const key=d.book().orders[0].id
 assert(d.state().orders.some(x=>x.key===key&&x.pass))
 await d.send('decide',{key,pass:true})
 assert.equal(d.book().reserve,2000)
 await d.say('留出 700 金币作为储备。','discuss')
 assert.equal(d.book().reserve,2000)
 assert.deepEqual(d.errors(),[])
 assert(!fs.existsSync(here('command'))&&current()===before)
 heartbeat(e,2);poll();d.host.refresh()
 assert.notEqual(start.epoch,d.state().epoch)
 assert(d.state().group)
 await d.send('say',{epoch:start.epoch,text:'结束本回合',style:'smart',all:false})
 assert(!fs.existsSync(here('command'))&&d.errors().length===1)
})
test('财政私聊能区分免税咨询与明确指令，只有游戏读回才显示确认',async()=>{
 const e=open('216-9','campaign'),d=client(e)
 try{
   const finance=d.state().roster.find(x=>x.person&&x.title.includes('财政'))!
   await d.send('select',{code:finance.code})
   const baseline=d.book().orders
   await d.say('请问给 town 所在的行省免税有什么影响？')
   assert.deepEqual(d.book().orders,baseline)
   assert(!fs.existsSync(here('command')))
   await d.say('请将 town 所在的行省免税。','discuss')
   assert.deepEqual(d.book().orders,baseline)
   assert(!fs.existsSync(here('command')))
   await d.say('请将 town 所在的行省免税。')
   const o=d.book().orders[0]
   assert.equal(o?.status,'sent',JSON.stringify(d.errors()))
   assert.match(fs.readFileSync(here('command'),'utf8'),/\ttax\ttown\t1\tEND/)
   assert(!d.state().messages.some(m=>m.event==='confirmed'))
   fs.writeFileSync(here('state'),row('CC1','campaign',e.session,'-','wh_main_emp_empire',1,15,1,6000,174)+row('T','ready',0,'none','-')+row('R','town','prov',1,1)+row('END',15))
   fs.writeFileSync(here('ack'),row('CC1',e.session,o.id,'verified',15,'view-stable'))
   poll();d.host.refresh()
   assert.equal(d.book().orders[0].status,'confirmed')
   assert(d.state().messages.some(m=>m.event==='confirmed'&&!m.self&&m.body.includes('174')))
   assert.deepEqual(d.errors(),[])
 }finally{for(const name of ['command','ack'])fs.rmSync(here(name),{force:true})}
})
test('向上加载保留原始记录；失联、离场、旧群和旧存档都不能借用窗口发令',async()=>{
 const d=client(open('216-2','campaign')),c=d.book()
 const r=meeting(c)!
 for(let i=0;i<133;i++)addMsg(c,r,'chair','历史消息 '+i)
 persist(c)
 const t=client(open('216-2','campaign'))
 assert.equal(t.state().messages.length,46);assert(t.state().older)
 const old=t.state().messages[0]
 await t.send('older',{before:old.id})
 assert.equal(t.state().messages.length,92)
 assert.equal(t.state().messages[46].id,old.id)
 await t.send('older',{before:t.state().messages[0].id})
 assert.equal(t.state().messages.length,r.messages.length)
 assert(!t.state().older)
 await t.send('select',{code:'f'.repeat(12)})
 heartbeat(open('216-3','campaign'))
 await t.say('结束本回合')
 assert(!fs.existsSync(here('command'))&&t.errors().length===2)
})
test('临阵军议和队长私聊共享真实战场入口，收回优先，默认不接管',async()=>{
 const d=client(open('217-1','battle'))
 assert(d.state().scene.battle)
 assert(!d.state().scene.enemy.includes('2011'))
 assert(!field(d.book().id))
 await d.say('汇报敌情','discuss',true)
 assert(d.state().messages.some(m=>!m.self&&m.body.includes('视野内有 1 队敌军')))
 await d.say('我军战损如何？','discuss')
 assert(d.state().messages.at(-1)?.body.includes('减员'))
 assert(!d.book().orders.length)
 const group=d.state().thread
 await d.send('group',{members:d.state().members.map(m=>m.code).slice(0,2),title:'翼侧小组'})
 assert.notEqual(d.state().thread,group)
 assert.equal(meeting(d.book())?.title,'战术会议')
 await d.send('select',{code:d.state().roster.find(x=>x.person)!.code})
 await d.say('让 #1001 持续守点怎么样？')
 assert(!field(d.book().id))
 await d.say('让 #1001 持续守点')
 assert.equal(field(d.book().id)?.phase,'on',JSON.stringify(d.errors()))
 assert(!d.state().messages.some(m=>m.self&&m.body.includes('持续委任')))
 await d.send('recall')
 assert.equal(field(d.book().id)?.phase,'stopping')
 assert.deepEqual(d.errors(),[])
 resetIfDisconnected({...liveState()!,active:false},current())
})
test('点兵只生成可核对的兵种和整组草稿，混编受托、阵亡或未识别时不直接拟令',()=>{
 const a={key:'1001',name:'长矛兵 · 甲',leased:false,men:60,active:true,guard:false}
 const b={...a,key:'1002',men:40,name:'长矛兵 · 乙',guard:true}
 const rows=rosterRows([a,b],true)
 assert.equal(rows.length,1)
 assert.equal(rows[0].subject,'全部长矛兵')
 assert.equal(rows[0].men,100)
 assert(rows[0].actions.includes('开启守卫模式')&&rows[0].actions.includes('关闭守卫模式'))
 assert.equal(rosterRows([a,b],false)[0].subject,'最近的长矛兵')
 for(const change of [{leased:true},{active:false},{men:0},{routing:true},{script:true}]){
   assert.equal(rosterRows([a,{...b,...change}],true)[0].actions.length,0)
 }
 const hidden=rosterRows([{...a,name:'wh2_main_test_unit'}],false)[0]
 assert(!hidden.subject&&!JSON.stringify(hidden).includes('wh2_main'))
})
test('兼容 API 的分段合议、私聊模型覆盖、恢复继承与版本校验',async()=>{
 const requests:{stream:boolean,model:string,effort:string,count:number}[]=[]
 const server=http.createServer(async(req,res)=>{
   if(req.url!=='/v1/chat/completions')return res.writeHead(404).end()
   const chunks=[]
   for await(const part of req)chunks.push(part)
   const body=JSON.parse(Buffer.concat(chunks).toString())
   const seats=JSON.parse(body.messages.at(-1).content).发言席次 as {id:string}[]
   requests.push({stream:body.stream,model:body.model,effort:body.reasoning_effort,count:seats.length})
   res.writeHead(200,{'Content-Type':'text/event-stream'})
   const send=(v:string)=>res.write('data: '+JSON.stringify({choices:[{delta:{content:v}}]})+'\n\n')
   send('{"speeches":[')
   for(const [i,seat] of seats.entries()){
      send((i?',':'')+'{"role":"'+seat.id+'","body":"收到')
      send('了。","stance":"讨论"}')
   }
   send('],"proposal":null}')
   res.end('data: [DONE]\n\n')
 })
 server.listen(0,'127.0.0.1')
 try{
    await once(server,'listening')
    const addr=server.address()
    assert(addr&&typeof addr!=='string')
    const d=client(open('218-5'))
    const form={provider:'compatible',base:'http://127.0.0.1:'+addr.port+'/v1',id:'common',effort:'medium',
       revision:publicServices().revision,policy:'none'}
    await d.send('save',{form})
    const revision=publicServices().revision
    const first=d.state().members[0],room=d.state().thread
    await d.send('select',{code:first.code})
    await d.send('profile',{revision,id:'private',effort:'high'})
    await d.say('向本席报告。','discuss')
    assert.equal(d.state().messages.at(-1)?.body,'收到了。',JSON.stringify(d.errors()))
    assert(d.log.some(m=>m.type==='delta'&&m.thread===first.code))
    await d.send('select',{code:room})
    const names=d.state().members.slice(0,2).map(x=>'@'+x.tag).join(' ')
    await d.say(names+' 分别介绍。','discuss')
    await d.say('@'+first.tag+' 请回答。','discuss')
    await d.send('select',{code:first.code})
    await d.send('profile',{revision,id:'',effort:'auto'})
    await d.say('恢复了吗？','discuss')
    assert.deepEqual(d.errors(),[])
    assert.deepEqual(requests,[
       {stream:true,model:'private',effort:'high',count:1},
       {stream:true,model:'common',effort:'medium',count:2},
       {stream:true,model:'private',effort:'high',count:1},
       {stream:true,model:'common',effort:'medium',count:1}
    ])
    await d.send('profile',{revision:form.revision,id:'stale',effort:'medium'})
    await d.send('profile',{revision,id:'sk-'+'a'.repeat(15),effort:'auto'})
    assert.equal(d.errors().length,2)
    d.host.close()
 }finally{
    server.close()
    put('prefs',{provider:'offline',apiModel:'sample',model:''})
 }
})
