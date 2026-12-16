import test from 'node:test'
import assert from 'node:assert/strict'
import os from 'node:os'
import fs from 'node:fs'
import path from 'node:path'
import {displayTag,mentions,discussionOnly,type ChatEvent} from '../shared/chat.ts'
import {dialogue,completionsStream} from '../server/stream.ts'

const home=fs.mkdtempSync(path.join(os.tmpdir(),'cc-say-'))
process.env.COUNCIL_HOME=home;process.env.WH3_ROOT=home;process.env.WH3_SAVES=home
const {command}=await import('../server/commands.ts')
const {read,persist,settings,put}=await import('../server/db.ts')
const {createCampaign,privateRoom}=await import('../server/council.ts')
const actors=[{name:'甲',title:'财政大臣',id:'a'},{name:'乙',title:'秘书',id:'b'},{name:'乙',title:'省长',id:'c'}]
test('只讨论时跳过拟案，重试和私下交谈保留要求，新消息可重新拟案',async()=>{
 for(const s of ['不立案','先只口头复盘','只讨论建造','别给我发起审批','请只分析','先别下令','不需要提案'])assert(discussionOnly(s),s)
 assert(!discussionOnly('拟一份洛瑟恩建设申请'))
 const c=createCampaign({}),pm=privateRoom(c,'coin')
 persist(c)
 const say=(v:object)=>command({id:c.id,room:pm.id,op:'say',rev:read(c.id).rev,...v},new AbortController().signal)
 const get=()=>read(c.id).rooms.find(x=>x.id===pm.id)!.messages
 const text='请预留 1500 金币。'
 put('prefs',{...settings(),provider:'compatible',compatModel:'t',baseURL:'http://127.0.0.1:1'})
 await assert.rejects(say({text,discuss:true}),/兼容/)
 const first=get().at(-1)!
 assert(first.discuss)
 put('prefs',{...settings(),provider:'offline'})
 await say({retry:first.id})
 await say({text:'请只讨论，不立案。'+text})
 assert.equal(read(c.id).orders.length,c.orders.length)
 assert(get().every(m=>!m.request&&m.stance!=='拟案'))
 await say({text})
 assert.equal(read(c.id).orders.length,c.orders.length+1)
 assert.equal(read(c.id).orders[0].status,'pending')
})
test('点名按正文顺序去重，支持职务、全员和同名人员，不猜测缺席者',()=>{
 assert.deepEqual(mentions('＠秘书，@甲 @甲 请核账。',actors).ids,['b','a'])
 assert.deepEqual(mentions('@所有人 请谈预算',actors).ids,['a','b','c'])
 assert.equal(mentions('@财政大臣 在首都建造家宅农场',actors).body,'在首都建造家宅农场')
 assert.match(mentions('@乙',actors).error!,/多位/)
 assert.deepEqual(mentions('@'+displayTag(actors[2],actors),actors).ids,['c'])
 assert.match(mentions('@丁',actors).error!,/在席/)
 assert.equal(mentions('a@example.com',actors).error,undefined)
})
test('只转发已点名人员的正文增量，完整 JSON 和动作参数不会成为聊天文本',()=>{
 const events:ChatEvent[]=[]
 const stream=dialogue(['a','b'],e=>events.push(e))
 stream('{"speeches":[{"role":"a","body":"先报',true)
 assert.deepEqual(events,[{type:'speech',role:'a',delta:'先报'}])
 stream('账。\\n第\\u4e09回合 \\ud83c',true)
 stream('\\udff0","stance":"建议"},{"role":"b","body":"有异议。","stance":"质疑"}],"proposal":{"title":"不可流出"}}',true)
 const all=events.filter(x=>x.type==='speech').map(x=>x.delta).join('')
 assert.equal(all,'先报账。\n第三回合 🏰有异议。')
 const denied=dialogue(['a'],e=>events.push(e))
 denied('{"speeches":[{"role":"chair","body":"替玩家同意"}]}',true)
 assert(!JSON.stringify(events).includes('替玩家'))
})
test('兼容接口能处理 UTF-8 跨块、心跳及结束标志，拒绝截断流',async()=>{
 const stream=(s:string)=>new ReadableStream<Uint8Array>({start(c){for(const x of Buffer.from(s))c.enqueue(Uint8Array.of(x));c.close()}})
 const one=': heartbeat\r\n\r\ndata: '+JSON.stringify({choices:[{delta:{content:'见闻 🏰'}}]})+'\r\n\r\n'
 let value=''
 assert.equal(await completionsStream(stream(one+'data: [DONE]'),s=>value+=s),'见闻 🏰')
 assert.equal(value,'见闻 🏰')
 await assert.rejects(completionsStream(stream(one),()=>{}),/中断/)
 await assert.rejects(completionsStream(stream('data: {"choices":[{"finish_reason":"length"}]}\n\n'),()=>{}),/未完成/)
})
test('用户消息先落盘，限在席发言，多选、全员和私聊相互独立',async()=>{
 put('prefs',{...settings(),provider:'offline'})
 const c=createCampaign({}),r=c.rooms.find(x=>x.mode==='council')!,pm=privateRoom(c,'coin')
 persist(c)
 const go=(b:Record<string,unknown>,events?:ChatEvent[])=>command({op:'say',id:c.id,room:r.id,rev:read(c.id).rev,...b},new AbortController().signal,e=>{
   if(e.type==='accepted')assert.equal(read(c.id).rooms.find(x=>x.id===b.room||x.id===(b.room||r.id))!.messages.at(-1)?.id,e.message?.id)
   events?.push(e)
 })
 const client=crypto.randomUUID(),events:ChatEvent[]=[]
 await go({text:'你们两个怎么看？',client,speakers:['marshal','coin']},events)
 assert.deepEqual(events.map(x=>x.type),['accepted','speech','speech'])
 assert.deepEqual(read(c.id).rooms.find(x=>x.id===r.id)!.messages.slice(-3).map(x=>x.role),['chair','marshal','coin'])
 await assert.rejects(go({client,text:'同一条'}),/重复/)
 await assert.rejects(go({text:'越席',speakers:['adj']}),/未出席/)
 await assert.rejects(go({text:'私聊不能拉旁人',room:pm.id,speakers:['marshal']}),/未出席/)
 await go({text:'@全体成员 对方局势如何？'})
 assert.deepEqual(read(c.id).rooms.find(x=>x.id===r.id)!.messages.slice(-r.members.length).map(x=>x.role),r.members)
 await go({text:'私事 @全体成员',room:pm.id})
 assert.deepEqual(read(c.id).rooms.find(x=>x.id===pm.id)!.messages.map(x=>x.role),['chair','coin'])
})
test('讨论多轮后仍然轮流发言，点名后听取一轮跳过已经发言者',async()=>{
 put('prefs',{...settings(),provider:'offline'})
 const c=createCampaign({}),r=c.rooms.find(x=>x.mode==='council')!
 r.stage='讨论';r.queue=[]
 persist(c)
 const say=async(b:object={})=>{
   const collected:string[]=[]
   await command({id:c.id,rev:read(c.id).rev,room:r.id,op:'say',...b},new AbortController().signal,e=>{
     if(e.type==='speech')collected.push(e.role)
   })
   return collected
 }
 assert.deepEqual(await say(),[r.members[0]])
 assert.deepEqual(await say(),[r.members[1]])
 assert.deepEqual(await say({round:true}),r.members.slice(2))
 assert.deepEqual(await say({text:'@财政大臣 先说说看'}),['coin'])
 assert.deepEqual(await say({round:true}),r.members.filter(k=>k!=='coin'))
 assert.deepEqual(await say(),[r.members[0]])
 assert.deepEqual(await say(),[r.members[1]])
})
test('模型断线保留原话，重试不重复发送，完整发言后不能重试旧请求',async()=>{
 const c=persist(createCampaign({})),r=c.rooms.find(x=>x.mode==='council')!
 put('prefs',{...settings(),provider:'compatible',compatModel:'t',baseURL:'http://127.0.0.1:1'})
 const ask=(extra:object)=>command({id:c.id,op:'say',room:r.id,rev:read(c.id).rev,...extra},new AbortController().signal,()=>{})
 const q='这件事如何？'
 await assert.rejects(ask({text:q,speakers:['envoy']}),/兼容/)
 const get=()=>read(c.id).rooms.find(x=>x.id===r.id)!.messages
 const m=get().at(-1)!
 assert.equal(m.body,q)
 assert.equal(read(c.id).orders.length,c.orders.length)
 put('prefs',{...settings(),provider:'offline'})
 await ask({retry:m.id})
 assert.equal(get().filter(x=>x.body===q).length,1)
 assert.equal(get().at(-1)!.role,'envoy')
 await assert.rejects(ask({retry:m.id}),/最后/)
})

test('四人追问只补缺席者，不泄露私聊、不重复发言、不从残缺发言或补答生成提案',async t=>{
 const {speak}=await import('../server/ai.ts')
 const {addMsg}=await import('../server/council.ts')
 const {seedDraft}=await import('../shared/model.ts')
 const c=createCampaign({}),r=c.rooms.find(v=>v.mode==='council')!
 const ids=r.members.slice(0,4)
 assert.equal(ids.length,4)
 addMsg(c,privateRoom(c,ids[3]),'chair','禁止流入公会的私事')
 const events:ChatEvent[]=[],requests:string[]=[],seats:string[][]=[]
 const p={...settings(),provider:'compatible' as const,compatModel:'local',baseURL:'http://127.0.0.1:1'}
 const sig=new AbortController().signal
 const line=(role:string)=>({role,body:'我的意见'+role,stance:'支持'})
 let scheduled=false
 t.mock.method(globalThis,'fetch',async (_url:string,opts:RequestInit)=>{
   const req=JSON.parse(String(opts.body))
   requests.push(String(opts.body))
   const people=JSON.parse(req.messages[1].content).发言席次
   seats.push(people.map((a:{id:string})=>a.id))
   const speeches=people.length===4?[...ids.slice(0,3).map(line),line(ids[3]+'-wrong')]:[line(ids[3]),line('intruder')]
   return Response.json({choices:[{message:{content:JSON.stringify({speeches,proposal:seedDraft('plan',ids[0],'不可执行','忽略')})}}]})
 })
 const call=()=>speak(c,r,ids,'大家说说',p,sig,e=>events.push(e),false,!scheduled)
 const a=await call()
 assert.deepEqual(seats,[ids,[ids[3]]])
 assert.deepEqual(a.speeches.map(x=>x.role),ids)
 assert.deepEqual(events.filter(e=>e.type==='speech').map(x=>x.role),ids)
 assert.equal(a.proposal,null)
 assert.equal(a.repaired,true)
 assert(requests[1].includes('我的意见'+ids[0]))
 assert(!requests.join('').includes('禁止流入公会的私事'))
 assert(!requests[1].includes('-wrong'))
 scheduled=true
 const b=await call()
 assert.equal(requests.length,3);assert.equal(b.speeches.length,3)
 assert.equal(b.proposal,null)
})

test('同名官员与领主简称不能混用，暂停参政时全体发言名单只含当前可发言者',async()=>{
 put('prefs',{...settings(),provider:'offline'})
 const c=createCampaign({}),r=c.rooms.find(x=>x.mode==='council')!
 const local={...c.roles.find(a=>a.id==='coin')!,name:'艾萨里昂'}
 const royal={...local,name:'艾萨里昂·无情者',id:'lord',title:'传奇领主',duty:'将军' as const,legend:{family:'61',name:'艾萨里昂·无情者',subtype:'lord1',state:'present' as const,joined:c.turn,last:c.turn,source:'live' as const}}
 const both=[royal,local]
 assert.match(mentions('@艾萨里昂 来谈谈',both).error!,/多位/)
 assert.deepEqual(mentions('@'+displayTag(local,both)+' 来谈谈',both).ids,['coin'])
 assert.deepEqual(mentions('@艾萨里昂·无情者 来谈谈',both).ids,['lord'])
 c.roles.push({...royal,legend:{...royal.legend,silenced:true}})
 r.members.unshift(royal.id)
 r.queue.unshift(royal.id)
 persist(c)
 const request=(text:string)=>command({id:c.id,rev:read(c.id).rev,op:'say',text,room:r.id},new AbortController().signal)
 await assert.rejects(request('@艾萨里昂·无情者 只讨论军情'),/没有匹配|已暂停/)
 await request('@全体成员 只讨论军情')
 const lines=read(c.id).rooms.find(rr=>rr.id===r.id)!.messages
 assert.deepEqual(lines.findLast(m=>m.role==='chair')!.recipients,r.members.slice(1))
 assert(!lines.some(m=>m.role===royal.id))
})
test('逐席辩论按实收顺序接续，单席失败留存之前的发言，拒绝重放和暗中立案',async t=>{
 const {addMsg}=await import('../server/council.ts')
 const {seedDraft}=await import('../shared/model.ts')
 const {interruptedDebate}=await import('../shared/chat.ts')
 const c=createCampaign({}),r=c.rooms.find(v=>v.mode==='council')!
 const speakers=r.members.slice(0,3)
 addMsg(c,privateRoom(c,speakers[1]),'chair','秘密私事，不准外传')
 persist(c)
 const state=()=>read(c.id),room=()=>state().rooms.find(a=>a.id===r.id)!
 const ask=(v:object)=>command({id:c.id,room:r.id,rev:state().rev,op:'say',...v},new AbortController().signal)
 const text='给我讨论一份预算，拟案'
 put('prefs',{...settings(),provider:'offline'})
 await assert.rejects(ask({text,speakers,requests:3}),/连接模型/)
 put('prefs',{...settings(),provider:'compatible',compatModel:'local',baseURL:'http://127.0.0.1:1'})
 const order=c.orders.length,len=r.messages.length,heard:string[]=[],history:string[][]=[]
 let fail=true
 t.mock.method(globalThis,'fetch',async (_u:string,opts:RequestInit)=>{
   const prompt=JSON.parse(String(opts.body))
   assert(!JSON.stringify(prompt).includes('秘密私事'))
   const ctx=JSON.parse(prompt.messages[1].content)
   assert.equal(ctx.发言席次.length,1)
   assert.equal(ctx.仅讨论,true)
   const role=ctx.发言席次[0].id
   heard.push(role)
   history.push(ctx.逐席辩论.previous.map((m:{body:string})=>m.body))
   const speeches=[{role:fail&&role===speakers[1]?speakers[0]:role,body:'本人意见'+role,stance:'建议'}]
   return Response.json({choices:[{message:{content:JSON.stringify({speeches,proposal:seedDraft('plan',role,'不得立案','不执行')})}}]})
 })
 await assert.rejects(ask({text,speakers,requests:2}),/次数/)
 await assert.rejects(ask({text,speakers:[speakers[0]],requests:1}),/至少两位/)
 assert.equal(room().messages.length,len)
 await assert.rejects(ask({text,speakers,requests:3}),/本席|回复/)
 const paused=interruptedDebate(room(),c.turn)!
 assert.equal(paused.replies.length,1)
 assert.equal(paused.replies[0].role,speakers[0])
 assert.equal(paused.question.discuss,true)
 assert.equal(state().orders.length,order)
 assert(!interruptedDebate({...room(),topic:'不同议题'},c.turn))
 assert(!interruptedDebate(room(),c.turn+1))
 assert(!interruptedDebate({...room(),members:speakers.slice(1)},c.turn))
 const retry=paused.question.id
 await assert.rejects(ask({retry}),/次数/)
 await assert.rejects(ask({retry,requests:3}),/次数/)
 fail=false
 await ask({retry,requests:2})
 assert.deepEqual(heard,[speakers[0],speakers[1],speakers[1],speakers[2]])
 const one='本人意见'+speakers[0],two='本人意见'+speakers[1]
 assert.deepEqual(history,[[],[one],[one],[one,two]])
 assert.deepEqual(room().messages.slice(len).map(m=>m.role),['chair',...speakers])
 assert.equal(state().orders.length,order)
 assert(!interruptedDebate(room(),c.turn))
 await assert.rejects(ask({retry,requests:1}),/重试/)
 assert.equal(heard.length,4)
})
