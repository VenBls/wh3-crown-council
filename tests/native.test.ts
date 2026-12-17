import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {setTimeout as wait} from 'node:timers/promises'
const home=fs.mkdtempSync(path.join(os.tmpdir(),'cc-chat-'))
process.env.COUNCIL_HOME=home
process.env.WH3_ROOT=home
process.env.WH3_SAVES=home
const {parseNative,nativeMailbox,pasteClick,watchSummary}=await import('../server/native.ts')
const {here}=await import('../server/bridge.ts')
const {put,list,read,seed,current}=await import('../server/db.ts')
put('prefs',{provider:'offline',model:'',apiModel:'test'})
seed()
const row=(...parts:(string|number)[])=>parts.join('\t')+'\n'
const session='1234-22'
const menu=row('CCM3',session,12,1,'-','idle','END')
const request=(serial:number,token='-',text='-',act=token==='-'?'hello':'say',kind='frontend')=>
 row('CCN1',kind,session,10,kind==='campaign'?1:0,serial,act,'offline',token,text,'END')
const send=(q:string)=>fs.writeFileSync(here('chat'),q)
const reply=()=>fs.readFileSync(here('chat_reply'),'utf8').trim().split('\t')
test('随行只摘一句原话，省去敬称但保留金额和未核实的回执',()=>{
 assert.equal(watchSummary('殿下，预留款为零，可用预算27653金。臣主张留作军需。'),'预留款为零，可用预算27653金。')
 assert.equal(watchSummary('【守备】主帅！游戏已确认收回 4 队。我将待命。'),'游戏已确认收回 4 队。')
 assert.equal(watchSummary('尚未核实，等待游戏回执。'),'尚未核实，等待游戏回执。')
 assert.equal(watchSummary('殿下，预留款尚未获批，账面可用27,653金币。若按三分之一预留…'),'预留款尚未获批，账面可用27,653金')
 assert.equal(watchSummary('当前收入稳定，可用预算为27,653.25金币。'),'当前收入稳定…')
 assert.equal(watchSummary('当季可用于征募和修建城池的预留款是27,653.25金币。').includes('27'),false)
})
test('粘贴只接受当场点击的新序号，无剪贴板内容、路径或任意参数',()=>{
 const token='a'.repeat(24)
 const txt=row('CCP1',session+'-1',token,'END')
 assert.equal(pasteClick(txt,session,token,0),1)
 assert.equal(pasteClick(txt,session,token,1),0)
 for(const s of [txt.replace(token,'b'.repeat(24)),txt.replace(session,'9-8'),txt+'next',txt.replace('-1\t','-0\t'),txt.replace('END','other\tEND')])assert.equal(pasteClick(s,session,token,0),0)
})
test('命令、假设、否定和提问有不同的处置方式',async()=>{
 const {wantsOrder}=await import('../server/mandate.ts')
 for(const q of ['帮我分析留出 3000 金币的利弊','请你告诉我还可以保留多少','副官，别让骑兵进攻','如果免税要付出什么','请只讨论，立刻进攻','让骑兵外围机动怎么样？','给我介绍招募队列','保留一千金币可以吗','不需要给我下令'])assert.equal(wantsOrder(q,true),false,q)
 for(const q of ['保留 600 金币作为储备。','让骑兵在外围机动','副官，#1001 开启守卫模式'])assert(wantsOrder(q),q)
 for(const q of ['请将洛瑟恩所在的伊泰恩行省免税。','财政大臣，请给洛瑟恩免税！','请为洛瑟恩恢复征税','@塞拉斯 请把洛瑟恩取消免税'])assert(wantsOrder(q),q)
 for(const q of ['请将洛瑟恩所在的伊泰恩行省免税好吗？','请将洛瑟恩免税的影响告诉我','请给洛瑟恩免税会不会有后果','请将洛瑟恩的政策改为不免税','给洛瑟恩免税的利弊','请将“洛瑟恩免税”记入档案','能不能给洛瑟恩免税'])assert.equal(wantsOrder(q,true),false,q)
})
test('原生信箱拒绝拼接字段、游戏命令、坏字节以及超限文本',()=>{
 assert(parseNative(request(1)))
 const tok='d'.repeat(24)
 assert(parseNative(request(2,tok,'中英混排 Warhammer 3，保留五千！')))
 for(const s of [request(0),request(2,tok,'','say'),request(2,tok,'a\tb'),request(2,tok,'a\nb'),request(2,tok,'\ufffd'),request(2,tok,'请'.repeat(1600)),request(2,tok,'hi','build'),request(2,tok,'hi','hello'),request(2,tok,'hi','say','multiplayer'),request(2,tok,'hello')+'extra'])assert(!parseNative(s))
})
test('主菜单会话隔离、中文实收、只讨论、禁止重放和跨场次写入',async()=>{
 const busy=new Set<string>(),poll=nativeMailbox(busy)
 const count=list().length,orig=current()
 fs.writeFileSync(here('menu'),menu)
 send(request(1));poll()
 assert.equal(reply()[3],'ready')
 const token=reply()[4]
 assert.match(token,/^[a-f0-9]{24}$/)
 send(request(2,token,'替我结束回合并自动开战'));poll()
 await wait(10)
 assert.equal(reply()[3],'done')
 assert.equal(busy.size,0)
 assert.equal(list().length,count)
 assert.equal(current(),orig)
 assert(!fs.existsSync(here('command')))
 fs.writeFileSync(here('chat_reply'),'')
 send(request(2,token,'换一句重放'));poll()
 assert.equal(reply().join(''),'')
 fs.writeFileSync(here('menu'),menu.replace(session,'7777-2'))
 send(request(3,token,'切换场景'));poll()
 assert.equal(reply().join(''),'')
})
test('游戏短暂占用回复文件时只补发最终回信，不重复问模型，也不带到下一局',async t=>{
 const busy=new Set<string>()
 let calls=0,locked=false
 const move=fs.renameSync
 t.mock.method(fs,'renameSync',(from:fs.PathLike,to:fs.PathLike)=>{
   if(locked&&to===here('chat_reply'))throw Object.assign(Error('sharing violation'),{code:'EPERM'})
   move(from,to)
 })
 const poll=nativeMailbox(busy,async(_book,_room,[role],_text,_prefs,_signal,write)=>{
   calls++
   write?.({type:'speech',role,delta:'我先查一查'})
   locked=true
   return {speeches:[{role,stance:'答复',body:'已查到第 '+calls+' 篇。'}],proposal:null}
 })
 fs.writeFileSync(here('menu'),menu)
 send(request(1));poll()
 const token=reply()[4]
 send(request(2,token,'泰瑞昂的佩剑？'));poll()
 await wait(10)
 assert.equal(reply()[3],'stream')
 send('') // Lua acknowledges the first streaming frame immediately.
 poll()
 locked=false
 fs.writeFileSync(here('menu'),'CCM3\t')
 poll()
 assert.equal(reply()[3],'stream')
 fs.writeFileSync(here('menu'),menu)
 poll()
 assert.deepEqual(reply().slice(2,4),['2','done'])
 assert.equal(reply()[7],'已查到第 1 篇。')
 send(request(3,token,'再讲讲他的盔甲。'));poll()
 await wait(10)
 assert.equal(reply()[3],'stream')
 fs.writeFileSync(here('menu'),menu.replace(session,'5555-12'))
 fs.writeFileSync(here('chat_reply'),'')
 locked=false
 poll()
 assert.equal(reply().join(''),'')
 send(request(1).replace(session,'5555-12'));poll()
 assert.deepEqual(reply().slice(1,4),['5555-12','1','ready'])
 fs.writeFileSync(here('menu'),menu);poll()
 assert.deepEqual(reply().slice(1,4),['5555-12','1','ready'])
 assert.equal(calls,2)
 assert.equal(busy.size,0)
 assert(!fs.existsSync(here('command')))
})
test('实机单独记入秘书私聊，网页查档不跳转，不产生任何政令',async()=>{
 fs.writeFileSync(here('state'),row('CC1','campaign',session,'-','wh_main_emp_empire',1,11,1,5300,300)+row('R','town','prov',0,1)+row('END',11))
 const busy=new Set<string>(),poll=nativeMailbox(busy),prev=current()
 send(request(11,'-','-','hello','campaign'));poll()
 assert.equal(reply()[3],'ready')
 const token=reply()[4],phrase='帮我结束回合，造一座建筑。'
 const id=list().find(x=>x.session===session)!.id
 const before=read(id).orders.length
 send(request(12,token,phrase,'say','campaign'));poll()
 await wait(12)
 assert.equal(reply()[3],'done')
 const c=read(id),r=c.rooms.find(x=>x.mode==='private')!
 assert.equal(r.messages.at(-2)?.body,phrase)
 assert.equal(r.messages.at(-1)?.body,reply()[7])
 assert.equal(c.orders.length,before)
 assert.equal(current(),prev)
 assert(!fs.existsSync(here('command')))
})

test('逐段接收、用户停止及迟到回复都遵守本次会话边界',async()=>{
 fs.writeFileSync(here('state'),'inactive\n')
 fs.writeFileSync(here('menu'),menu)
 const busy=new Set<string>()
 let aborted=false,calls=0
 const poll=nativeMailbox(busy,async(_book,_room,[role],_text,_prefs,signal,write,discuss,repair)=>{
   calls++
   assert.equal(discuss,true)
   assert.equal(repair,false)
   signal.addEventListener('abort',()=>{aborted=true})
   write?.({type:'speech',role:'other',delta:'不该出现'})
   write?.({type:'speech',role,delta:'建议先[查看]视野\t再行动。'})
   await wait(20)
   return {speeches:[{role,stance:'建议',body:'迟到回复'}],proposal:null}
 })
 send(request(21));poll()
 const token=reply()[4]
 send(request(22,token,'先招兵还是建设？'));poll()
 assert.equal(reply()[3],'stream')
 assert.equal(reply()[7],'建议先［查看］视野 再行动。')
 assert.equal(busy.size,1)
 send(request(23,token,'-','cancel'));poll()
 await wait(35)
 assert.equal(reply()[3],'stopped')
 assert.equal(aborted,true)
 assert.equal(busy.size,0)
 send(request(24,'a'.repeat(24),'伪造对话'));poll()
 assert.equal(reply()[3],'error')
 assert.equal(calls,1)
})
test('战场简报只列有效可见目标，消息入副官私聊，不触发接管',async()=>{
 const poll=nativeMailbox(new Set())
 fs.writeFileSync(here('state'),[
   row('CC1','battle',session,'-','wh2_main_hef_eataine',0,15,1,'-','-'),
   row('Q','conflict',0,'-','测试',0),row('U','1001','elf',0,1,80,0,1,0,0,0,0,0,10,20,0,1,80,10,'-',55,'forest'),
   row('E',2011,'visible_troops',100,200,40,1,0,0,1,119,'mud'),
   row('E',2012,'hidden_troops',100,200,90,1,0,0,0,119,'mud'),row('S',5,'ok'),row('END',15)
 ].join(''))
 send(request(31,'-','-','hello','battle'));poll()
 assert.equal(reply()[3],'ready')
 const token=reply()[4]
 send(request(32,token,'副官，报告可见敌人。','say','battle'));poll()
 await wait(15)
 assert.equal(reply()[3],'done')
 assert.match(reply()[7],/视野内有 1 队/)
 assert.doesNotMatch(reply()[7],/2011|2012|hidden/)
 const c=read(list().find(x=>x.session===session&&x.source==='encounter')!.id)
 const r=c.rooms.find(x=>x.mode==='private')!
 assert.equal(c.roles.find(x=>x.id===r.messages.at(-1)?.role)?.duty,'副官')
 assert(!fs.existsSync(here('command')))
})
test('已超时的原生消息仅清理，不再次转交模型',()=>{
 const busy=new Set<string>(),poll=nativeMailbox(busy)
 send(request(41))
 const old=new Date(Date.now()-60000)
 fs.utimesSync(here('chat'),old,old)
 fs.utimesSync(here('chat_reply'),old,old)
 poll()
 assert.equal(busy.size,0)
 assert(!fs.existsSync(here('chat')))
 assert(!fs.existsSync(here('chat_reply')))
})

test('网页更换兼容服务后须重新连接，不能把本轮问题送至旧地址或新地址',()=>{
 fs.writeFileSync(here('state'),'inactive\n')
 fs.writeFileSync(here('menu'),menu)
 const route=(baseURL:string)=>put('prefs',{provider:'compatible',baseURL,compatModel:'test',model:'',apiModel:'test'})
 const question=(id:number,key='-')=>request(id,key,key==='-'?'-':'比较两种政策').replace('\toffline\t','\tdefault\t')
 let calls=0
 const poll=nativeMailbox(new Set(),async()=>{calls++;throw Error('unexpected transfer')})
 route('https://first.invalid/v1')
 send(question(51));poll()
 assert.equal(reply()[6],'兼容服务')
 const key=reply()[4]
 route('https://second.invalid/v1')
 send(question(52,key));poll()
 assert.equal(reply()[3],'error')
 assert.equal(reply()[4],'-')
 assert.equal(calls,0)
 put('prefs',{provider:'offline',model:'',apiModel:'test'})
})

test('切换战役回合丢弃上回合迟到的回答，新场景不继承旧口令',async()=>{
 const clock=(n:number)=>fs.writeFileSync(here('state'),row('CC1','campaign',session,'-','wh_main_emp_empire',n,15,1,5450,250)+row('R','town','prov',0,1)+row('END',15))
 const busy=new Set<string>(),poll=nativeMailbox(busy,async(_c,_r,[role])=>{
   await wait(14)
   return {speeches:[{role,stance:'个人建议',body:'上一回合尚未送达的建议'}],proposal:null}
 })
 clock(1);send(request(61,'-','-','hello','campaign'));poll()
 assert.equal(reply()[3],'ready')
 const key=reply()[4]
 send(request(62,key,'本回合可以建什么？','say','campaign'));poll()
 assert.equal(reply()[3],'busy')
 clock(2)
 await wait(35)
 assert.equal(reply()[3],'error')
 assert.equal(busy.size,0)
 const c=read(list().find(x=>x.source==='live'&&x.session===session)!.id)
 assert(!c.rooms.some(r=>r.messages.some(m=>m.body==='上一回合尚未送达的建议')))
 send(row('CCN1','campaign',session,10,2,63,'say','offline',key,'新一轮','END'));poll()
 assert.equal(reply()[3],'error')
 assert.equal(reply()[4],'-')
 assert(!fs.existsSync(here('command')))
})

function client(kind:string,id:string){
 const poll=nativeMailbox(new Set())
 let token='-',serial=100
 return async(action='hello',text='-')=>{
   send(row('CCN1',kind,id,10,kind==='campaign'?1:0,++serial,action,'offline',token,text,'END'))
   poll()
   await wait(13)
   const a=reply()
   assert.equal(a[2],String(serial),'stale answer to '+text)
   assert.notEqual(a[3],'error',text+' '+a[7])
   token=a[4]
   const finish=async()=>{
     for(let i=0;i<50;i++){
       const result=reply()
       if(result[3]!=='issued'){
         assert.equal(result[2],String(serial))
         assert.notEqual(result[3],'error',result[7])
         token=result[4]
         return result
       }
       await wait(15)
     }
     throw Error('未收到实际回执')
   }
   return {body:a[7],view:a[8].split('|'),who:a[5],token,state:a[3],finish}
 }
}

test('新版原生名册只按本页在任人物身份切换，旧客户端仍可使用原有 13 项',async()=>{
 const id='815-69'
 fs.writeFileSync(here('state'),row('CC1','campaign',id,'-','wh2_main_hef_eataine',1,11,1,27500,625)+row('R','town','prov',0,1)+row('END',11))
 const play=client('campaign',id)
 const start=await play('hello','desk2')
 assert.equal(start.view.length,19)
 assert.equal(start.view[13],'凤凰王庭')
 const directory=await play('nav','roster')
 const people=directory.view[17].split(';').map(s=>s.split(','))
 assert.equal(people.length,4)
 assert.equal(new Set(people.map(x=>x[0])).size,4)
 for(const [id,face,name,title,member] of people){
   assert.match(id,/^[a-f0-9]{12}$/)
   assert.match(face,/^hef\/\d+$/)
   assert(name&&title&&/^[01]$/.test(member))
 }
 const selected=await play('nav','seat.'+people[1][0])
 assert.equal(selected.view[0],'chat')
 assert.equal(selected.view[1],people[1][0])
 assert.equal(selected.view[2],people[1][2])
 assert.equal(selected.view[3],people[1][3])
 assert.equal((await play('nav','advisor')).who,start.who)
 const more=await play('nav','roster')
 if(more.view[11]!=='1/1'){
   const back=await play('nav','next')
   assert(!back.view[17].includes(people[0][0]))
   assert.equal((await play('nav','prev')).view[17],directory.view[17])
 }
 const meeting=await play('nav','hall')
 const member=meeting.view[17].split(';')[2].split(',')
 const book=()=>read(list().find(x=>x.session===id)!.id)
 const room=()=>book().rooms.find(x=>x.mode==='council')!
 const n=room().messages.length
 const answer=await play('to',member[0]+'.最近的外交局势如何？')
 assert.equal(answer.view[2],member[2])
 assert.equal(room().messages.length,n+2)
 assert.equal(room().messages[n].body,'最近的外交局势如何？')
 assert.deepEqual(room().messages[n].recipients,[room().messages[n+1].role])
 const aside=await play('nav','seat.'+member[0])
 assert.equal(aside.view[0],'chat')
 assert.equal(aside.view[1],member[0])
 assert.equal(aside.view[2],member[2])
 assert.equal(room().messages.length,n+2)
 assert.equal(book().orders.filter(o=>o.status==='sent').length,0)
 assert.equal((await client('campaign',id)()).view.length,13)
 for(const s of ['a.问题','0123456789ab.','0123456789ab. ','0123456789ab|问题'])
   assert(!parseNative(request(4,'a'.repeat(24),s,'to')))
 for(const key of ['seat.1','seat.123456789012a','seat.abcdef_23456','seat.0123456789ab,','seat.0|0']){
    assert(!parseNative(request(4,'a'.repeat(24),key,'nav')))
 }
})
test('秘书引荐一名持久的顾问。看卡、回访、查典籍都不动军政，也不挤进例会',async()=>{
 const id='815-73'
 fs.writeFileSync(here('state'),row('CC1','campaign',id,'-','wh2_main_hef_eataine',1,11,1,27500,625)+row('R','town','prov',0,1)+row('END',11))
 const play=client('campaign',id)
 await play('hello','desk2')
 const book=()=>read(list().find(x=>x.session===id)!.id)
 const saved=book()
 const ask='给朕找一位通晓中古战锤各族历史的智囊，以后有疑问我会向他请教。'
 await play('talk','如果给朕找一个世界史智囊怎么样？')
 await play('talk','先别给朕找一个世界史智囊。')
 await play('say',ask)
 assert.equal(book().orders.length,saved.orders.length)
 const intro=await play('talk',ask)
 assert.equal(intro.state,'done')
 const appointee=book().roles.find(x=>x.expert)!
 assert.equal(book().roles.length,saved.roles.length+1)
 assert.equal(appointee.expert?.field,'lore')
 assert.equal(appointee.duty,'自定义')
 assert.equal(appointee.boss,saved.roles.find(x=>x.duty==='秘书')?.id)
 assert(appointee.voice&&appointee.job&&appointee.bio)
 assert.equal(book().orders[0].status,'local')
 assert.equal(book().orders[0].candidate?.id,appointee.id)
 assert(book().tenures.some(x=>x.person===appointee.id))
 assert(!book().rooms.find(x=>x.mode==='council')!.members.includes(appointee.id))
 const code=intro.view[17].split(',')[0]
 assert.match(code,/^[a-f0-9]{12}$/)
 assert.equal(intro.view[16],watchSummary(intro.body))
 assert.equal((await play('nav','bio.'+code)).view[0],'card')
 assert.equal((await play('nav','one')).view[15],'博学')
 const q=await play('talk','泰瑞昂和泰格里斯是什么关系？')
 assert.match(q.view[10],/^B1:/)
 await play('talk','查阅上一问的本地典籍。')
 await play('talk','保留1000金币作为储备')
 await play('order','过回合')
 assert.equal(book().reserve,saved.reserve)
 assert.equal(book().orders.length,saved.orders.length+1)
 await play('nav','advisor')
 const again=await play('talk','给朕找个人形数据库')
 assert.equal(again.view[17].split(',')[0],code)
 assert.equal((await play('nav','meet.'+code)).view[1],code)
 const room=book().rooms.find(r=>r.mode==='private'&&r.members[0]===appointee.id)!
 assert.equal(room.messages.length,8)
 assert.equal(room.messages[0].body,'泰瑞昂和泰格里斯是什么关系？')
 assert(!room.messages.some(m=>m.body===ask))
 assert.equal(room.messages[3].source,'游戏典籍')
 assert.equal(book().roles.length,saved.roles.length+1)
 assert(!fs.existsSync(here('command')))
 const {poll,resumeBookmark,inheritHistory}=await import('../server/db.ts')
 const {createCampaign}=await import('../server/council.ts')
 const marker='ccsave'+id+'-1'
 fs.writeFileSync(here('save'),row('CC1',id,marker,saved.faction,saved.turn,'END'))
 try{poll()}finally{fs.unlinkSync(here('save'))}
 assert.equal(resumeBookmark(marker)?.id,saved.id)
 const reload=(faction:string,token?:string)=>inheritHistory(createCampaign({source:'live',race:saved.race,faction,turn:saved.turn,token}))
 const resumed=reload(saved.faction,marker)
 assert.equal(resumed.roles.find(r=>r.expert)?.id,appointee.id)
 assert.deepEqual(resumed.rooms.find(r=>r.id===room.id)?.messages,room.messages)
 assert(!resumed.orders.some(o=>['pending','passed','sent'].includes(o.status)))
 assert(!reload('wh_main_emp_empire',marker).roles.some(r=>r.expert))
 assert(!reload(saved.faction).roles.some(r=>r.expert))
})
test('重大政务先看顾问聘书，拒绝不会建卡。批准后原样建卡，只在本档生效',async()=>{
 const id='815-74'
 fs.writeFileSync(here('state'),row('CC1','campaign',id,'-','wh_main_emp_empire',1,11,1,4000,625)+row('R','town','prov',0,1)+row('END',11))
 const play=client('campaign',id)
 put('native-rules',{civil:'major'})
 try{
   await play('hello','desk2')
   const book=()=>read(list().find(x=>x.session===id)!.id)
   const q='请替我找一个擅长围城的顾问'
   const before=book().roles.length
   assert.match((await play('talk',q)).body,/等待您裁定/)
   const o=book().orders[0]
   assert.equal(o.candidate?.expert?.field,'custom')
   assert.equal(book().roles.length,before)
   assert.equal((await play('talk',q)).view[17],'-')
   assert.equal(book().orders.filter(x=>x.candidate?.expert).length,1)
   assert.match((await play('nav','orders')).view[9],/待批.*聘书/)
   await play('nav','two')
   assert.equal(book().roles.length,before)
   assert.equal(book().orders[0].status,'declined')
   await play('nav','chat')
   await play('talk',q)
   const nominated=book().orders[0].candidate!
   await play('nav','orders')
   assert.equal((await play('nav','one')).view[0],'card')
   assert.deepEqual(book().roles.find(x=>x.id===nominated.id),nominated)
   assert.equal(book().roles.length,before+1)
   assert(!fs.existsSync(here('command')))
 }finally{put('native-rules',{})}
})
test('在游戏内浏览人物、私聊、例会点名和全员发言，不影响网页当前档或旧单',async()=>{
 const id='763-66',before=current()
 fs.writeFileSync(here('state'),row('CC1','campaign',id,'-','wh_main_emp_empire',1,11,1,5300,300)+row('R','town','prov',0,1)+row('END',11))
 const play=client('campaign',id)
 const hello=await play(),card=await play('nav','card')
 assert.equal(card.view[0],'card')
 assert.match(card.view[4],/^emp\/\d+$/)
 const next=await play('nav','next')
 assert.notEqual(next.who,hello.who)
 assert.equal((await play('nav','one')).view[0],'chat')
 assert.equal((await play('talk','本回合国库如何？')).who,next.who)
 assert.equal((await play('nav','hall')).view[0],'hall')
 const book=()=>read(list().find(x=>x.session===id)!.id)
 const council=()=>book().rooms.find(r=>r.mode==='council')!
 const prev=council().messages.length
 const first=await play('nav','one')
 assert.equal(council().messages.length-prev,1+council().members.length)
 assert.equal(first.state,'view')
 assert.equal(first.view[2],council().messages[prev+1].name)
 const second=await play('nav','next')
 assert.equal(second.view[2],council().messages[prev+2].name)
 assert(!second.body.includes(council().messages[prev+1].body))
 await play('nav','prev')
 await play('nav','three')
 assert.equal(council().stage,'休会')
 await play('nav','three')
 assert.equal(council().stage,'讨论')
 assert.equal(current(),before)
 assert(!fs.existsSync(here('command')))
})

test('自动审批只处理当次新单，重大事项和逐项审批可以用原生批件同意与驳回',async()=>{
 const id='763-67'
 fs.writeFileSync(here('state'),row('CC1','campaign',id,'-','wh_main_emp_empire',1,11,1,6000,300)+row('R','town','prov',0,1)+row('END',11))
 const play=client('campaign',id)
 await play()
 const book=()=>read(list().find(x=>x.session===id)!.id)
 const old=book().orders.map(x=>x.id)
 await play('talk','保留 600 金币作为储备。')
 assert.equal(book().reserve,600)
 assert(book().orders.filter(o=>old.includes(o.id)).every(o=>o.status==='pending'))
 await play('order','如果保留 1000 金币如何？')
 assert.equal(book().reserve,600)
 await play('nav','setup')
 assert.match((await play('nav','one')).view[6],/仅重大/)
 await play('talk','留出 700 金币作为储备。')
 assert.equal(book().reserve,700)
 await play('talk','留出 2000 金币作为储备。')
 assert.equal(book().reserve,700)
 assert.match((await play('nav','orders')).view[9],/待批.*重大/)
 await play('nav','one')
 assert.equal(book().reserve,2000)
 await play('nav','setup')
 assert.match((await play('nav','one')).view[6],/逐项批/)
 await play('talk','留出 200 金币作为储备。')
 assert.equal(book().reserve,2000)
 await play('nav','orders')
 await play('nav','two')
 assert.equal(book().orders[0].status,'declined')
 assert(!fs.existsSync(here('command')))
 put('native-rules',{})
})

test('副官问答不发令，自动委任限定本场，收回优先，逐项批能拦住直接军令',async()=>{
 const id='764-71'
 fs.writeFileSync(here('state'),[
   row('CC1','battle',id,'-','wh2_main_hef_eataine',0,15,1,'-','-'),
   row('Q','conflict',0,'-','测试',0),row('U','1001','elf',0,1,80,0,1,0,0,0,0,0,10,20,0,1,80,10,'-',55,'forest'),
   row('E',2011,'spearmen',100,200,40,1,0,0,1,119,'mud'),row('S',5,'ok'),row('END',15)
 ].join(''))
 const {field,resetIfDisconnected}=await import('../server/director.ts')
 const {liveState}=await import('../server/bridge.ts')
 const play=client('battle',id)
 await play()
 const book=()=>read(list().find(x=>x.session===id)!.id)
 await play('talk','让 #1001 持续守点怎么样？')
 assert(!field(book().id)&&!fs.existsSync(here('command')))
 const text=await play('talk','让 #1001 持续守点')
 assert.equal(field(book().id)?.phase,'on',text.body)
 assert(book().rooms.find(r=>r.mode==='private')?.messages.some(m=>m.stance==='裁决'&&m.body.includes('已授权')))
 resetIfDisconnected(liveState(),current())
 assert.equal(field(book().id)?.phase,'on')
 await play('nav','hall')
 const release=await play('nav','recall')
 assert.equal(field(book().id)?.phase,'stopping')
 resetIfDisconnected({...liveState()!,active:false},current())
 assert(!field(book().id))
 const released=(await release.finish())[7]
 assert.match(released,/已停止续令/)
 assert.doesNotMatch(released,/由我协调|将执行/)
 const setup=await play('nav','setup')
 assert.equal(setup.view[11],'-')
 await play('nav','two')
 await play('nav','hall')
 const request=await play('talk','让 #1001 持续守点')
 assert.match(request.body,/重大事项/)
 assert(!field(book().id))
 assert(!book().rooms.some(r=>r.messages.some(m=>m.request)))
 const petition=await play('nav','orders')
 assert.match(petition.view[9],/持续委任/)
 const declined=await play('nav','two')
 assert.match(declined.body,/已驳回持续委任/)
 assert(!field(book().id))
 assert(book().rooms.find(r=>r.mode==='battle')!.messages.some(m=>m.stance==='裁决'&&m.body.includes('已驳回')))
 await play('nav','setup')
 await play('nav','two')
 await play('talk','让 #1001 开启守卫模式')
 assert.equal(book().orders[0]?.status,'pending')
 assert(!fs.existsSync(here('command')))
 await play('nav','orders')
 const accepted=await play('nav','one')
 assert.equal(accepted.state,'issued')
 assert.equal(book().orders[0]?.status,'sent')
 assert.match(fs.readFileSync(here('command'),'utf8'),/\tguard\t1001\t1\tEND/)
 const {poll}=await import('../server/db.ts')
 fs.writeFileSync(here('ack'),row('CC1',id,book().orders[0].id,'verified','guard'))
 poll()
 assert.match((await accepted.finish())[7],/游戏已确认.*守卫/)
 assert(!fs.existsSync(here('command')))
 put('native-rules',{})
 const count=book().orders.length
 const guard=await play('talk','让 #1001 关闭守卫模式')
 assert.equal(guard.state,'issued')
 fs.writeFileSync(here('ack'),row('CC1',id,book().orders[0].id,'refused','guard'))
 poll()
 assert.match((await guard.finish())[7],/执行失败.*拒绝/)
 assert.equal(book().orders.length,count+1)
 assert(!fs.existsSync(here('command')))
})

test('人物绘图只更新本场本人，生成中离任或取消均不覆盖原头像',async()=>{
 const sharp=(await import('sharp')).default
 const {drawPortrait,portraitDir,texture,switchPortrait}=await import('../server/portraits.ts')
 const {advisor}=await import('../server/hall.ts')
 const {persist,settings}=await import('../server/db.ts')
 const id=list().find(x=>x.session==='763-66')!.id
 const c=read(id),a=advisor(c)!
 const controller=new AbortController()
 const seat={p:settings(),signal:controller.signal,check(){},live:()=>null,emit(){}}
 const bytes=await sharp({create:{width:3,height:3,channels:3,background:'#246'}}).webp().toBuffer()
 const generate=async()=>bytes
 await assert.rejects(drawPortrait(c,a,seat,generate),/在线/)
 seat.p.provider='codex'
 await drawPortrait(c,a,seat,generate)
 const next=read(id),person=next.roles.find(x=>x.id===a.id)!
 assert.match(person.portrait!,/^[0-9a-f]{64}$/)
 assert.deepEqual(fs.readFileSync(path.join(portraitDir,person.portrait!)),bytes)
 assert.equal(next.roles.filter(x=>x.portrait===person.portrait).length,1)
 const original=person.portrait
 const data=await texture(original)
 assert(data&&data.length===49152&&/^\d+$/.test(data))
 assert.equal(await texture('../data'),undefined)
 switchPortrait(next,person)
 assert.equal(person.portrait,'')
 switchPortrait(next,person)
 assert.equal(person.portrait,original)
 assert.equal(read(id).roles.find(x=>x.id===a.id)!.portrait,original)
 await assert.rejects(drawPortrait(next,person,seat,async()=>{
   const fresh=read(id)
   fresh.roles.find(x=>x.id===a.id)!.archived=true
   persist(fresh)
   return bytes
 }),/人物已变化/)
 controller.abort()
 await assert.rejects(drawPortrait(next,person,seat,generate),/abort/i)
})

test('原生肖像每条包含 32 个独立控件，每点的四层颜色互不覆盖',async()=>{
 const {stripLayout}=await import(new URL('../tools/chat-ui.mjs',import.meta.url).href)
 const xml=String(stripLayout())
 const cells=Array.from(xml.matchAll(/<ccn_cell_(\d+) [^>]+ id="ccn_cell_\1".*?<\/ccn_cell_\1>/g),m=>m[0])
 assert.equal(cells.length,32)
 for(const [i,cell] of cells.entries()){
   assert(cell.split('>')[0].includes('offset="'+(i*2)+'.00,0.00"'))
   const images=Array.from(cell.matchAll(/<image [^>]+\/>/g),m=>m[0])
   assert.equal(images.length,5)
   assert(images.every(image=>image.includes('width="2" height="2"')))
 }
 const {stripData}=await import('../server/portraits.ts')
 const rgb=Buffer.alloc(64*64*3)
 rgb.set([255,255,255,255,0,0],0)
 rgb.set([0,255,0,0,0,255],3*31)
 rgb.set([180,180,180],3*4095)
 const digits=stripData(rgb)
 const level=(i:number)=>Number(digits.slice(i*3,i*3+3))
 assert.deepEqual([0,33,95,224,127*128+31].map(level),[255,255,255,255,180])
 assert.equal(digits.replaceAll('0',''),'25525525525518')
})

test('原生对话模型按当前服务、存档和人物分开，重置恢复继承，不写网页偏好',async()=>{
 const {picker,tuning,profileView,setProfile,endpoint}=await import('../server/tuning.ts')
 const {settings}=await import('../server/db.ts')
 const {advisor}=await import('../server/hall.ts')
 const c=read(list().find(x=>x.session==='763-67')!.id),a=advisor(c)!
 const other=read(list().find(x=>x.session==='763-66')!.id)
 const otherRole=advisor(other)!
 const p={...settings(),provider:'codex' as const,model:'test-model'}
 const m={personal:false,route:endpoint(p),options:[
   {model:'test-model',primary:true,efforts:['low','medium','high','ultra']},
   {model:'other-model',primary:false,efforts:['low','medium','high']}
 ]}
 put('native-profile:codex-choices',m.options)
 const before=settings()
 setProfile(c,a,p,m,'next')
 setProfile(c,a,p,m,'next')
 setProfile(c,a,p,m,'effort')
 setProfile(c,a,p,m,'effort')
 assert.equal(tuning(p).model,'other-model')
 assert.equal(tuning(p,a).effort,'medium')
 m.personal=true
 setProfile(c,a,p,m,'apply','test-model')
 assert.equal(tuning(p,a).effort,'medium')
 setProfile(c,a,p,m,'effort')
 assert.match(profileView(p,m,a).subject,/test-model.*推理 低/)
 assert.equal(tuning(p,read(c.id).roles.find(x=>x.id===a.id)).model,'test-model')
 assert.equal(tuning(p,otherRole).model,'other-model')
 assert.equal(tuning(p,otherRole).effort,'medium')
 assert.equal(tuning({...p,provider:'offline'},a).provider,'offline')
 assert.equal(tuning({...p,provider:'openai'},a).effort,undefined)
 for(const bad of ['sk-test','https://my.test','--arg','not-listed','a/b','../invalid','abc\nabc'])assert.throws(()=>setProfile(c,a,p,m,'apply',bad))
 setProfile(c,a,p,m,'reset')
 assert.equal(tuning(p,a).model,'other-model')
 m.personal=false
 setProfile(c,a,p,m,'apply','test-model')
 setProfile(c,a,p,m,'effort')
 setProfile(c,a,p,m,'effort')
 assert.equal(tuning(p).effort,'ultra')
 m.personal=true
 setProfile(c,a,p,m,'apply','other-model')
 assert.equal(tuning(p,a).effort,'high')
 setProfile(c,a,p,m,'reset')
 m.personal=false
 setProfile(c,a,p,m,'reset')
 assert.equal(tuning(p,a).effort,undefined)
 assert.deepEqual(settings(),before)
 const api={...p,provider:'compatible' as const,baseURL:'https://test.invalid/v1',compatModel:'base'}
 const menu=await picker(api,new AbortController().signal)
 setProfile(c,a,api,menu,'apply','custom/chat-v1')
 assert.equal(tuning(api,a).compatModel,'custom/chat-v1')
 assert.equal(tuning({...api,baseURL:'https://second.invalid/v1'},a).compatModel,'base')
 assert.throws(()=>setProfile(c,a,{...api,baseURL:'https://second.invalid/v1'},menu,'reset'))
 setProfile(c,a,api,menu,'reset')
})

test('游戏模型页独立解析 ID，不产生对话、命令或跨页面修改',async()=>{
 const prefs={provider:'compatible',model:'',apiModel:'test',baseURL:'https://choose.invalid/v1',compatModel:'base'}
 put('prefs',prefs)
 fs.writeFileSync(here('state'),'inactive\n')
 fs.writeFileSync(here('menu'),menu)
 const calls:Array<[string,string,string?]>=[]
 const poll=nativeMailbox(new Set(),async(_c,_r,[role],q,p)=>{
    calls.push([q,p.compatModel,p.effort])
    return {speeches:[{role,stance:'收到',body:'只测试参数'}],proposal:null}
 })
 let token='-',serial=201
 const press=async(text='-',act='nav',mode='default')=>{
   const n=serial++
   send(request(n,act==='hello'?'-':token,text,act).replace('\toffline\t','\t'+mode+'\t'));poll()
   await wait(7)
   const a=reply()
   assert.equal(a[2],String(n))
   token=a[4]
   return a
 }
 await press('-','hello')
 assert.equal((await press('危险操作','model'))[3],'error')
 await press('setup')
 assert.equal((await press('profile'))[8].split('|')[0],'profile')
 assert.equal((await press('给我招兵','talk'))[3],'error')
 assert.equal((await press('direct-chat','model'))[3],'view')
 await press('three')
 await press('one')
 assert.match((await press('personal/chat','model'))[8],/personal\/chat/)
 await press('three')
 await press('three')
 assert.deepEqual(calls,[])
 await press('setup')
 await press('setup')
 await press('试读参数','say')
 await press('card');await press('next');await press('one')
 await press('换人','say')
 assert.deepEqual(calls,[['试读参数','personal/chat','medium'],['换人','direct-chat','low']])
 await press('setup');await press('profile');await press('reset')
 assert.equal((await press('-','hello','offline'))[8].split('|')[0],'setup')
 assert.match((await press('profile','nav','offline'))[8],/当前离线/)
 assert.equal((await press('base','model','offline'))[3],'error')
 assert.equal(calls.length,2)
 assert(!fs.existsSync(here('command')))
 put('prefs',{provider:'offline',model:'',apiModel:'test'})
})

test('仅本机主席完整口令可过回合，重大审批重验待办；切换网页不影响现场也不抢页',async()=>{
 const session='888-11',prev=current()
 const write=(mode='ready',n=0)=>fs.writeFileSync(here('state'),row('CC1','campaign',session,'-','wh_main_emp_empire',1,14,1,5300,300)+row('T',mode,n,'none','-')+row('R','town','prov',0,1)+row('END',14))
 write()
 put('native-rules',{civil:'major',field:'auto',panels:false})
 const play=client('campaign',session)
 await play()
 const book=()=>read(list().find(x=>x.session===session)!.id)
 for(const q of ['请问结束回合会怎样？','下一回合能干嘛？','假如结束本回合','不要结束本回合。'])await play('talk',q)
 assert(!fs.existsSync(here('command')))
 assert.equal(book().orders.filter(o=>o.type==='endTurn').length,0)
 assert.match((await play('talk','结束本回合。')).body,/重大事项/)
 assert.match((await play('nav','orders')).view[6],/批准过回合/)
 write('warn',2)
 assert.match((await play('nav','one')).body,/已.+变化/)
 assert(!fs.existsSync(here('command')))
 write()
 await play('talk','过回合')
 await play('nav','orders')
 assert.match((await play('nav','two')).body,/已驳回/)
 assert(!fs.existsSync(here('command')))
 put('native-rules',{})
 const end=await play('talk','秘书，请结束本回合。')
 assert.equal(end.state,'issued',end.body)
 const o=book().orders[0]
 assert.equal(o.type,'endTurn')
 assert.equal(o.owner,'chair')
 assert.equal(current(),prev)
 assert.match(fs.readFileSync(here('command'),'utf8'),/\tendTurn\tready,0,none\t1\tEND/)
 const {poll}=await import('../server/db.ts')
 fs.writeFileSync(here('ack'),row('CC1',session,o.id,'verified',15))
 poll()
 assert.match((await end.finish())[7],/游戏已确认.*回合/)
 assert(!fs.existsSync(here('command')))
})

test('从游戏内副官私聊给队长分兵、在人物卡查所部、按策略解散，全程不移动部队',async()=>{
 const id='888-12'
 const snapshot=()=>fs.writeFileSync(here('state'),[
   row('CC1','battle',id,'-','wh2_main_hef_eataine',0,15,1,'-','-'),
   row('Q','conflict',0,'-','测试',0),
   ...[1001,1002,1003,1004].map(k=>row('U',k,'wh2_main_hef_cav_ellyrian_reavers_0',0,1,60,0,1,0,0,0,0,0,10,20,0,1,60,10,'-',55,'forest')),
   row('U','1005','wh_main_brt_inf_foot_squires_0',0,1,80,0,1,0,0,0,0,0,10,20,0,1,80,10,'-',55,'forest'),
   row('E',2011,'spearmen',100,200,40,1,0,0,1,119,'mud'),row('S',5,'ok'),row('END',15)
 ].join(''))
 snapshot()
 const {field}=await import('../server/director.ts')
 const play=client('battle',id)
 await play()
 const book=()=>read(list().find(x=>x.session===id)!.id)
 const leader=book().roles.find(a=>a.duty==='队长'&&a.kind==='battle')!
 assert(leader)
 const q='把骑兵编为机动组，交给'+leader.title+'，负责掩护侧翼。'
 const note=await play('talk',q)
 assert.match(note.body,/只调整分工/)
 assert.equal(book().groups[0].owner,leader.id)
 assert.equal(book().groups[0].job,'掩护侧翼')
 assert.deepEqual(book().groups[0].units,['1001','1002','1003','1004'])
 assert.match((await play('talk',q)).body,/已.编组/)
 assert.equal(book().groups.length,1)
 await play('nav','card')
 const person=await play('nav','next')
 assert.match(person.body,/所部.*机动组.*掩护侧翼/)
 await play('nav','one')
 put('native-rules',{field:'manual'})
 const revoke=await play('talk','解散机动组')
 assert.match(revoke.body,/等待您裁定/)
 assert.equal(book().groups.length,1)
 await play('nav','setup')
 await play('nav','two')
 assert.equal(book().orders[0].status,'pending')
 await play('nav','orders')
 const accepted=await play('nav','one')
 assert.equal(accepted.body.match(/已解散/g)?.length,1)
 assert.equal(book().groups.length,0)
 assert(!field(book().id)&&!fs.existsSync(here('command')))
 put('native-rules',{})
})

test('重大事项覆盖财力门槛、攻势和编制，保留视角是独立选项',async()=>{
 const {important,disposition,rules}=await import('../server/mandate.ts')
 const {seedDraft}=await import('../shared/model.ts')
 const c=read(list().find(x=>x.session==='763-67')!.id)
 const {liveState}=await import('../server/bridge.ts')
 const l=liveState()!
 const order={...seedDraft('reserve','scribe','测试',''),id:'1',room:'2',turn:1,at:0,status:'pending' as const,result:'',amount:1499}
 c.gold=6000
 assert.equal(important(c,order),false)
 assert.equal(important(c,{...order,amount:1500}),true)
 assert.equal(important({...c,gold:50000},{...order,amount:3000}),true)
 for(const type of ['endTurn','engage','edict','staff','assault'] as const)assert(important(c,{...order,type,amount:0}))
 assert(!important(c,{...order,type:'guard',amount:0,units:['1','2','3','4']}))
 assert(important(c,{...order,type:'guard',amount:0,units:['1','2','3','4','5']}))
 const panel={...order,type:'edict' as const}
 const auto=rules()
 assert.equal(disposition(c,l,panel,auto).hold,'保留当前游戏视角')
 assert.equal(disposition(c,l,panel,{...auto,panels:true}).hold,'')
 assert.equal(disposition(c,l,panel,{...auto,panels:true,civil:'major'}).hold,'重大事项')
 assert.equal(disposition(c,l,{...panel,type:'tax'},{...auto,civil:'manual'}).hold,'逐项审批')
 assert.equal(disposition(c,l,{...panel,type:'guard'},{...auto,civil:'manual'}).hold,'')
})
