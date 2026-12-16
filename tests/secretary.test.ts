import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {realm,regime,sheets,artwork,voiceOf,portraitPrompt} from '../shared/realms.ts'
import {seedDraft,activeRole,type Campaign,type Room} from '../shared/model.ts'
import type {ChatEvent} from '../shared/chat.ts'
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cc-secretary-'))
process.env.COUNCIL_HOME=dir;process.env.WH3_ROOT=dir;process.env.WH3_SAVES=dir
const {command}=await import('../server/commands.ts')
const {read,persist,settings,put}=await import('../server/db.ts')
const {cabinet,createCampaign,privateRoom}=await import('../server/council.ts')
const {raceOf}=await import('../server/saves.ts')
const {localArrangement,planStaff,approveSlate,wantsStaff}=await import('../server/secretary.ts')
const {armyNotice,reconcile}=await import('../server/personnel.ts')
put('prefs',{...settings(),provider:'offline'})
const setup=(race='帝国')=>persist(createCampaign({race}))
const ask=async(c:Campaign,b:Record<string,unknown>,r?:Room,wire?:ChatEvent[])=>{
 const res=await command({id:c.id,rev:c.rev,room:r?.id||c.rooms.find(x=>x.mode==='council')!.id,...b},new AbortController().signal,e=>wire?.push(e))
 Object.assign(c,read(c.id));return res
}
const say=(c:Campaign,text:string)=>ask(c,{op:'say',text})
const approve=(c:Campaign)=>ask(c,{op:'decide',order:c.orders[0].id,pass:true,execute:true})
const inspect=(c:Campaign,query:string,owner='scribe')=>planStaff(c,owner,query,localArrangement(c,query))
test('本机文化表的 25 套种族和流浪军团各有封面、称呼、原画及十张不同人物卡',()=>{
 assert.equal(sheets.length,26)
 const seen=new Set<string>()
 for(const s of sheets){
   const {roles,offices}=cabinet(s.race)
   assert.equal(roles.length,10)
   assert.equal(new Set(roles.map(a=>a.voice)).size,10)
   assert(roles.every(a=>a.bio.includes('习惯')&&a.scope&&a.job))
   for(const values of [s.posts,s.names,roles.map(a=>a.avatar),s.offices])assert.equal(new Set<string|number>(values).size,values.length,s.race)
   assert.equal(offices.length,7)
   assert.equal(roles.find(a=>a.duty==='组织')!.title,s.posts[9])
   assert.ok(voiceOf(s.race).includes(s.leader))
   assert.ok(portraitPrompt(s.race,roles[0]).includes(s.portrait))
   assert.equal(s.race,raceOf('wh3_main_'+s.key+'_unit'))
   for(const idx of ['cover' as const,...roles.map(a=>a.avatar)]){
     const file=fs.readFileSync(path.join('public',artwork(s,idx)))
     assert.equal(file.toString('ascii',8,12),'WEBP');assert.ok(file.length>2200)
     const key=createHash('sha256').update(file).digest('hex')
     assert.equal(seen.has(key),false,s.race);seen.add(key)
   }
 }
 assert.equal(seen.size,286)
 assert.equal(raceOf('wh3_dlc29_nag_undead_legions'),'亡灵军团')
 assert.equal(realm('鼠人').assembly,'十三议会')
 assert.equal(regime({race:'蜥蜴人',faction:'wh2_dlc13_lzd_spirit_of_the_jungle'}),'mobile')
 assert.equal(regime({race:'奸奇',faction:'wh3_dlc24_tze_the_changeling'}),'mobile')
 assert.equal(regime({race:'野兽人',regime:'territory'}),'territory')
})
test('首都特设、行省、部门、军团一次拟案并原样执行，先发言再办事',async()=>{
 const c=setup(),count=c.roles.length,wire:ChatEvent[]=[]
 const text='@秘书 替我安排组织架构，只管到行省，阿尔道夫单独配一套班子，保留现任。增设海关总署，直属财政部，任命一名敢直言的署长，负责核算通商收益。给第一军团派一名将军，遇敌先请示。'
 await ask(c,{op:'say',text},undefined,wire)
 assert.equal(wire[0].type,'accepted');assert.equal(wire[1].type,'speech')
 const o=c.orders[0]
 assert.equal(o.owner,'scribe');assert.equal(o.status,'pending')
 assert.ok(o.slate);assert.equal(c.roles.length,count)
 assert.equal(o.slate.actions.filter(x=>x.kind==='post').length,11)
 await approve(c)
 assert.equal(c.orders[0].status,'local')
 assert.equal(c.depth,'province')
 assert.equal(c.roles.length,count+11)
 assert.equal(c.roles.filter(a=>a.title==='省长').length,2)
 const governor=c.roles.find(a=>a.title==='省长'&&a.scope==='p:瑞克领')!
 const mayors=c.roles.filter(a=>a.title==='市长')
 assert.equal(mayors.length,1);assert.equal(mayors[0].boss,governor.id)
 assert.equal(c.roles.filter(a=>a.boss===mayors[0].id).length,2)
 assert.equal(c.commissions[0].policy,'request');assert.equal(c.commissions[0].key,'army1')
 const agency=c.offices.find(a=>a.name==='海关总署')
 assert.equal(agency?.parent,'dept-coin')
 const agent=c.roles.find(a=>a.dept===agency!.id)!
 assert.equal(agent.title,'署长');assert.equal(agent.boss,'coin');assert.match(agent.voice,/质疑/)
 assert.deepEqual(c.roles.slice(count).map(a=>a.name),o.slate.actions.flatMap(a=>a.kind==='post'?[a.person.name]:[]))
 assert.throws(()=>inspect(c,'替我安排组织架构，只管到行省，阿尔道夫单独配班子，保留现任'),/均已有人/)
 await assert.rejects(approve(c),/已处理/)
})
test('私聊、只讨论、退回和驳回都不修改名册，退回批示优先，单职换人仍走提名卡',async()=>{
 const c=setup(),n=c.orders.length,roles=JSON.stringify(c.roles)
 const {focus}=await ask(c,{op:'dm',role:'scribe'})
 const dm=c.rooms.find(x=>x.id===focus)!
 await ask(c,{op:'say',text:'组建所有城镇班子',discuss:true},dm)
 assert.equal(c.orders.length,n)
 await ask(c,{op:'say',text:'请配齐所有城镇班子'},dm)
 const first=c.orders[0]
 assert.ok(first.slate);assert.equal(first.room,focus)
 await ask(c,{op:'return',order:first.id,note:'只管到行省，首都单独配班子'})
 await ask(c,{op:'say',text:'请按批示重拟',revisionOf:first.id},dm)
 assert.equal(c.orders[0].revisionOf,first.id)
 assert.equal(c.orders[0].slate?.actions.filter(x=>x.kind==='post').length,9)
 await ask(c,{op:'decide',order:c.orders[0].id,pass:false})
 assert.equal(JSON.stringify(c.roles),roles)
 assert.equal(c.orders[1].status,'returned')
 assert.equal(wantsStaff('请给阿尔道夫换个敢反驳我的市长'),false)
 assert.equal(wantsStaff('看看组织架构'),false)
 await ask(c,{op:'say',text:'请给阿尔道夫换个市长'},dm)
 assert.ok(c.orders[0].candidate)
})
test('人事预审按本档案与实况校验，计划过时、跨档、非组织人员和循环上级均拦截',async()=>{
 const c=setup()
 const q='请为首都组建班子'
 await say(c,q)
 const o=c.orders[0]
 assert.ok(o.slate)
 const other=setup()
 assert.throws(()=>approveSlate(other,o),/有变/)
 assert.throws(()=>inspect(c,q,'coin'),/仅秘书/)
 assert.throws(()=>inspect(c,'阿尔道夫和赫姆加特，提拔新省长'),/写明/)
 const changed=structuredClone(c)
 reconcile(changed,changed.towns.slice(1))
 assert.throws(()=>approveSlate(changed,o),/有变/)
 c.roles[1].voice='有变';persist(c)
 await assert.rejects(approve(c),/有变/)
 assert.equal(read(c.id).orders[0].status,'pending')
 const bad=localArrangement(c,'让'+c.roles[1].name+'直接向'+c.roles[5].name+'汇报')
 assert.throws(()=>planStaff(c,'scribe','调整分工',bad),/循环/)
 await ask(c,{op:'draft',draft:{...seedDraft('plan','scribe','普通备忘'),slate:o.slate}})
 assert.equal(c.orders[0].slate,undefined)
})
test('随军势力不凭空设市，所有将军分别委任，收回和退职不删除私聊历史',async()=>{
 const c=setup('野兽人')
 assert.deepEqual(c.towns,[]);assert.ok(c.roles.find(a=>a.scope==='随军营地'))
 await say(c,'@秘书 请帮我组阁，随军制，不设省长市长，每支军团各派一名将军，遇敌请示。')
 assert.ok(c.orders[0].slate)
 await approve(c)
 assert.equal(c.commissions.length,3)
 assert.equal(new Set(c.commissions.map(a=>a.who)).size,3)
 assert.ok(!c.offices.some(a=>/^[pr]:/.test(a.scope)))
 assert.ok(!c.roles.some(a=>['省长','市长'].includes(a.title)))
 const x=c.commissions.find(a=>a.key==='army2')!,officer=c.roles.find(a=>a.id===x.who)!
 armyNotice(c,x.key);const r=privateRoom(c,x.who)
 assert.match(r.messages.at(-1)!.body,/请裁示/)
 persist(c)
 await say(c,'@秘书 请把'+officer.name+'调回人才库')
 await approve(c)
 assert.equal(activeRole(c,c.roles.find(a=>a.id===x.who)!),false)
 assert.equal(c.commissions.find(a=>a.who===x.who)?.until,c.turn)
 assert.match(privateRoom(c,x.who).messages.at(-1)!.body,/请裁示/)
 assert.ok(c.tenures.some(t=>t.person===x.who&&t.until===c.turn))
})

import {directory} from '../shared/hierarchy.ts'
import {postNames} from '../shared/model.ts'
import {parsePost} from '../shared/posts.ts'
import {localRoster} from '../shared/reserve.ts'
import {portraitCount} from '../shared/local-portraits.ts'
import {seatCards} from '../shared/seats.ts'
test('各族地方职名、通称与头像资源一致，十个固定席位有不同习惯',()=>{
 const portraits=new Set<string>()
 for(const s of sheets){
    const c=setup(s.race)
    const cards=seatCards(s.race)
    assert.equal(new Set(cards.map(a=>a.bio.split('习惯').at(-1))).size,10,s.race)
    assert.equal(new Set([...s.names,...localRoster[s.key]]).size,22,s.key)
    assert.equal(portraitCount(s.key),22,s.key)
    for(let i=0;i<22;i++){
      const hash=createHash('sha256').update(fs.readFileSync(path.resolve('public',artwork(s,i).slice(1)))).digest('hex')
      assert(!portraits.has(hash),s.key+'头像重复 '+i);portraits.add(hash)
    }
    for(const level of ['p:','r:']){
       if(level==='p:'&&regime(c)==='mobile')continue
       const jobs=postNames(level,c)
       for(const title of jobs){
         const post=parsePost(c,'给本地换一位'+title)
         assert.equal(post?.title,title,s.race+' · '+title)
         assert.equal(post?.level,level==='p:'?'province':'town')
       }
       assert.equal(parsePost(c,level==='p:'?'给当地换省长':'给当地换市长')?.title,jobs[0])
    }
 }
 assert.equal(portraits.size,572)
})
test('地方与中央的职名按派系对齐，汇报链继承且任免不扩大军团范围',async()=>{
 const c=setup('震旦天朝')
 c.towns=[{name:'南皋',key:'ng',province:'长垣',capital:true}]
 persist(c)
 const spec=localArrangement(c,'请组阁，所有城镇各配一套班子，给第一军团派一名将军，遇敌请示')
 assert.deepEqual(spec.steps.filter(s=>s.action==='army').map(x=>x.target),['第一军团'])
 await say(c,'@秘书 请帮我组阁，所有城镇配班子，给第一军团派一名将军，遇敌请示')
 await approve(c)
 const people=directory(c)
 const chief=c.roles.find(a=>a.title==='知府'&&a.scope==='r:ng')!
 assert.ok(chief)
 assert.equal(c.commissions.filter(x=>!x.until).length,1)
 assert.equal(people.direct(chief.id).length,2)
 assert.equal(people.path(chief).at(-1)?.title,'巡抚')
 assert.equal(people.tree('南皋').filter(t=>t.matched).length,3)
 assert.equal(new Set(c.roles.map(r=>r.avatar)).size,c.roles.length)
 const dm=privateRoom(c,'scribe')
 persist(c)
 await ask(c,{op:'say',text:'给南皋换一位敢直言的知府，请先呈报人选。'},dm)
 assert(c.orders[0].slate)
 await approve(c)
 const after=directory(c),next=after.people.find(a=>a.title==='知府'&&a.scope==='r:ng')!
 assert.notEqual(chief.id,next.id)
 assert.equal(after.waiting.find(a=>a.id===chief.id)?.scope,'待命')
 assert.equal(next.boss,chief.boss)
 assert.equal(after.direct(next.id).length,2)
 assert.equal(after.path(next).at(-1)?.title,'巡抚')
 assert.equal(after.issues.size,0)
 const bad=structuredClone(c)
 const a=bad.roles.find(r=>r.id===next.id)!
 a.boss=after.direct(a.id)[0].id
 const tree=directory(bad)
 assert(tree.issues.size>0);assert.equal(new Set(tree.tree().map(t=>t.role.id)).size,tree.people.length)
})
test('指定随军据点可换守岩者，全境不补省市和税令',async()=>{
 const c=setup('野兽人')
 c.towns=[{key:'rock',name:'风岩',province:'北境'}]
 persist(c)
 await say(c,'@秘书 只在风岩配班子')
 await approve(c)
 assert.equal(c.roles.filter(a=>a.scope==='r:rock').length,3)
 const old=c.roles.find(r=>r.title==='守岩者'&&r.scope==='r:rock')!
 assert(old)
 await say(c,'@秘书 给风岩换一位敢直言的守岩者')
 await approve(c)
 assert.equal(c.roles.find(a=>a.id===old.id)?.scope,'待命')
 assert(!c.offices.some(d=>d.scope.startsWith('p:')))
})

import {accountsForModel,departmentAccount} from '../shared/accounts.ts'
test('未设上限不能解释成没有拨款，已发生的建设开支留在原部门并按回合归零',async()=>{
 const c=setup('高等精灵')
 const office=c.offices.find(d=>d.id==='dept-coin')!
 const coin=c.roles.find(r=>r.id==='coin')!
 assert.equal(office.budget,0)
 const room=c.rooms.find(r=>r.mode==='council')!
 const before=accountsForModel(c,[office])[0]
 assert.equal(before.本回合建设支出上限,'未设上限');assert(!('budget' in before))
 assert.match(before.剩余可批额度 as string,/国库/)
 const {context}=await import('../server/ai.ts')
 assert(context(c,room,['coin'],'账目').本部记录.some(o=>o.id===office.id&&!('budget' in o)))
 office.budget=2500
 const item={...seedDraft('build','coin','集合场'),id:'test',turn:c.turn,room:room.id,result:'',at:1,budgetOffice:office.id,amount:2000}
 c.orders.push({...item,status:'pending'})
 assert.equal(departmentAccount(c,office).remaining,2500)
 c.orders.push({...item,status:'unknown'})
 assert.equal(departmentAccount(c,office).committed,2000)
 c.orders.at(-1)!.status='confirmed'
 coin.dept='another'
 assert.deepEqual(departmentAccount(c,office),{cap:2500,spent:2000,remaining:500,committed:0})
 c.turn++
 assert.deepEqual(departmentAccount(c,office),{cap:2500,spent:0,remaining:2500,committed:0})
})
test('私聊秘书一次组建重点城市、核定限额和邀请三官一席，审批前无人入场，批准后不传入私聊',async()=>{
 const c=setup()
 const sec=c.roles.find(a=>a.duty==='秘书')!,coin=c.roles.find(a=>a.duty==='内政')!
 const dm=privateRoom(c,sec.id)
 persist(c)
 const before=c.rooms.length
 const text='内部标记鹿角，请替我给阿尔道夫单独配班子。把阿尔道夫每回合建设预算上限设为2,500金。召集阿尔道夫班子和'+coin.name+'开会，议题是今冬的粮食储备。'
 await ask(c,{op:'say',text},dm)
 const o=c.orders[0]
 assert(o.slate,o.title)
 const a=o.slate.actions.find(a=>a.kind==='meeting')!
 assert.equal(a.members.length,4)
 assert(a.members.includes(coin.id));assert.equal(a.topic,'今冬的粮食储备')
 assert.equal(c.rooms.length,before)
 assert.equal(c.offices.find(d=>d.scope.startsWith('r:')),undefined)
 assert.equal(o.slate.actions.find(x=>x.kind==='budget')?.cap,2500)
 const beforeGold=c.gold,res=await approve(c)
 const room=c.rooms.find(r=>r.id===res.focus)!
 assert.equal(c.gold,beforeGold)
 assert.equal(room.id,a.key)
 assert.deepEqual(room.members,a.members);assert.equal(room.mode,'team')
 assert.equal(room.messages.length,0);assert.equal(room.stage,'汇报')
 assert.equal(c.offices.find(d=>d.scope.startsWith('r:'))?.budget,2500)
 const {context}=await import('../server/ai.ts')
 assert(!JSON.stringify(context(c,room,a.members,'情况如何')).includes('鹿角'))
 assert.equal(c.orders[0].status,'local')
 assert.throws(()=>inspect(c,'召集阿尔道夫班子和'+coin.name+'开会，议题是今冬的粮食储备。'),/已有相同/)
 assert.equal(c.rooms.length,before+1)
})
test('部门每回合建设上限需明示，只允许明确取消，不改变国库，复核在途支出',async()=>{
 const c=setup()
 const f=c.offices.find(a=>a.id==='dept-coin')!
 const q='把财政部每回合建设预算上限设为两千五百金。'
 const gold=c.gold
 assert(wantsStaff(q,c))
 await say(c,'@秘书 '+q)
 assert(c.orders[0].slate)
 const o=c.orders[0],adjustment=o.slate!.actions.find(x=>x.kind==='budget')!
 assert.equal(adjustment.cap,2500)
 assert.equal(f.budget,0)
 const altered=structuredClone(c)
 altered.orders.unshift({...seedDraft('build','coin','修建耕地'),id:'local-test',room:o.room,turn:c.turn,at:1,status:'sent',amount:100,result:''})
 assert.throws(()=>approveSlate(altered,o),/在途/)
 assert.equal(altered.offices.find(a=>a.id===f.id)!.budget,0)
 await approve(c)
 const cap=()=>c.offices.find(a=>a.id===f.id)!.budget
 assert.equal(cap(),2500)
 assert.throws(()=>inspect(c,'财政部预算上限设为0金'),/上限/)
 const spec=localArrangement(c,'财政部预算上限为3000金')
 spec.steps[0].cap=99999
 assert.throws(()=>planStaff(c,'scribe','财政部预算上限为3000金',spec),/确切金额/)
 spec.steps[0].action='unlimit'
 assert.throws(()=>planStaff(c,'scribe','财政部预算上限为3000金',spec),/取消限额/)
 await say(c,'@秘书 取消财政部的预算上限。')
 assert.equal(c.orders[0].slate?.actions.find(a=>a.kind==='budget')?.cap,0)
 await approve(c)
 assert.equal(cap(),0);assert.equal(gold,c.gold)
})
test('机构改隶不自动调整人员，禁止自我隶属、循环、无效会务和召集空班子时意外扩编',async()=>{
 const c=setup(),people=c.roles.map(a=>[a.id,a.boss])
 await say(c,'@秘书 把科技部划归财政部。')
 const a=c.orders[0].slate?.actions[0]
 assert(a?.kind==='attach')
 assert.equal(a.office,'dept-scholar');assert.equal(a.parent,'dept-coin')
 await approve(c)
 assert.deepEqual(c.roles.map(a=>[a.id,a.boss]),people)
 assert.throws(()=>inspect(c,'把财政部改隶科技部'),/循环/)
 const roles=c.roles.length
 assert.throws(()=>inspect(c,'召集阿尔道夫的班子到会，讨论防务'),/在任/)
 assert.equal(c.roles.length,roles)
 assert.throws(()=>inspect(c,'召集第一军团将军开会，议题是补给'),/在任/)
 const q='召集财政大臣和科技官开会，议题是预算与科研。'
 const {members}=inspect(c,q).actions.find(a=>a.kind==='meeting')!
 assert.deepEqual(members,['coin','scholar'])
 const spec=localArrangement(c,q)
 assert.throws(()=>planStaff(c,'scribe','组阁',spec),/召集会议/)
 assert(!wantsStaff('请不要召集会议',c))
 assert(!wantsStaff('查看目前的组织架构',c))
 assert(!wantsStaff('财政部目前预算还有多少',c))
})

test('秘书能召集只讨论指定议题的会议，显式只讨论、否定召集和禁止立案均优先',async()=>{
 const c=setup('野兽人'),n=c.orders.length
 const chief=c.roles.find(a=>a.duty==='秘书')!
 const dm=privateRoom(c,chief.id)
 const seats=c.roles.filter(a=>['内政','军事','外交'].includes(a.duty)).slice(0,3)
 assert.equal(seats.length,3)
 persist(c)
 const text='请召集'+seats.map(a=>a.name).join('、')+'，开一次「黑暗深渊兽群议事」专题会，只讨论营地和下一回合的补给，不调兵，不设地方官。'
 const {agendaOnly}=await import('../shared/chat.ts')
 assert(agendaOnly(text))
 await ask(c,{op:'say',text,discuss:true},dm)
 for(const word of [text.replace('请召集','请不要召集'),text+'不用呈报。',text+'可以吗？']){
    assert(!agendaOnly(word))
    await ask(c,{op:'say',text:word},dm)
 }
 assert.equal(c.orders.length,n)
 await ask(c,{op:'say',text},dm)
 assert.equal(c.orders.length,n+1)
 const steps=c.orders[0].slate!.actions
 assert.equal(steps.length,1)
 const m=steps[0];assert(m.kind==='meeting')
 assert.deepEqual(m.members.slice().sort(),seats.map(a=>a.id).sort())
 assert.equal(m.title,'黑暗深渊兽群议事')
 assert.match(m.topic,/营地和下一回合的补给/)
 assert(!c.rooms.some(r=>r.id===m.key))
})
