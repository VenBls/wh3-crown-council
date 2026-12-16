import type {Campaign,Force,Role} from './model.ts'

export const whereabouts={army:'领军',present:'在册',wounded:'养伤',reserve:'待召',missing:'去向待核'} as const
export type Study={name:string,level:number}
export type LordRead={
 subtype:string,family:string,character?:string,name:string,rank?:number,training?:{points:number,learned:Study[]},
 force?:string,leader?:boolean,background?:string,former?:string,traits?:string[],traitsComplete?:boolean,state:keyof typeof whereabouts
}
export type LordEntry=LordRead&{
 joined:number,last:number,origin?:string,joinedBy?:string,source:'live'|'save',silenced?:boolean
}
export const happenings=['recruit','win','loss','casualty','limbo','return','transfer','rank','pool','union','skill','ancillary'] as const
export type LifeEvent={id:string,turn:number,force?:string,candidate?:LordRead,poolOwner?:string,type:typeof happenings[number],detail?:string,subtype?:string,family?:string,former?:string,character?:string}
export type LordSheet={members:LordRead[],complete:boolean,events:LifeEvent[]}
export function lords(c:Campaign){return c.roles.filter((a):a is Role&{legend:LordEntry}=>!!a.legend)}
// Only a delimiter in the actual name supplies a short form. Never use
// arbitrary substrings or transfer identity by a name match.
export function lordNames(a:Pick<Role,'name'|'legend'>){
 const whole=a.name.trim()
 if(!a.legend)return [whole]
 const first=whole.split(/[·•・]/,1)[0].trim()
 return first!==whole&&first.length>=2?[whole,first]:[whole]
}
export function commandsForce(a:Role,f:Force){
 const z=a.legend
 return !!z&&z.state==='army'&&z.force===f.key&&!!f.character&&z.character===f.character
}
export type BattleMark={force:string,result:'win'|'loss',session:string}
export type Memory={battle?:BattleMark,turn:number,title:string,body:string,ref?:string,person?:string,skill?:string,category?:string}
const rowsForBattle=(rows:Memory[],b:BattleMark,t:number)=>rows.filter(x=>x.turn===t&&x.battle?.session===b.session&&x.battle.force===b.force&&x.battle.result===b.result).length
// Private messages and order justifications remain private. Present only
// independently verified game changes, never a player's proposed wording.
export function personalEvents(c:Campaign,id:string):Memory[]{
 const a=c.roles.find(x=>x.id===id)
 const past:Memory[]=(c.events||[]).filter(e=>e.person===id)
 if(!a?.legend)return past
 const joins=new Set(past.filter(e=>e.title.endsWith(' · 合邦归附')).map(e=>e.turn))
 const rows=past.filter(e=>!e.skill?.endsWith('_scaling')&&(!joins.has(e.turn)||!e.title.endsWith(' · 归属变动'))).map(e=>{
   const b=e.battle
   if(!b)return e
   // Never assign losses from a different branch, ally or reinforcement.
   const candidates=c.encounters?.filter(x=>x.id.startsWith(b.session+'-')&&x.turn===e.turn&&x.result===b.result&&
     (x.side==='attack'?x.attacker===c.faction&&x.attackForce===b.force:x.defender===c.faction&&x.defendForce===b.force))
   if(candidates?.length!==1||candidates[0].stage!=='closed'||rowsForBattle(past,b,e.turn)!==1)return e
   const w=candidates[0]
   const loss=w.losses!==undefined&&w.opposing!==undefined?'，我方损失 '+w.losses+'，对方损失 '+w.opposing:''
   return {...e,body:'军团 #'+b.force+(w.opponent?' 对阵'+w.opponent:'')+(w.mode==='auto'?'，自动结算':'')+loss+'。'}
 })
 // A native skill callback and a confirmed approval can describe the same
 // point. Match them one-to-one so successive ranks survive partial reporting.
 const unpaired=[...rows.filter(x=>x.skill)]
 for(const o of c.orders.slice().reverse()){
   if(o.status!=='confirmed'||!['stance','skill','recruit','campBuild'].includes(o.type)||!o.session||
     !/^\d+$/.test(o.units[1])||rows.some(x=>x.ref===o.id))continue
   if(o.commandedBy?o.commandedBy.person!==id:
     !(o.owner===id||o.units[1]===a.legend.character&&o.units[0]===a.legend.force&&o.session===c.session&&o.turn>=a.legend.joined))continue
   const name=o.commandedBy?.name||a.name
   const raw=o.title.startsWith(name+' · ')?o.title.slice(name.length+3):''
   const detail=o.type==='stance'&&/^状态[：:]\s*无$/.test(raw)?'恢复常规行军':raw
   if(!detail||!/^[-\p{L}\p{N} ：（）()·，、]+$/u.test(detail))continue
   if(o.type==='skill'){
     const i=unpaired.findIndex(x=>x.turn===o.turn&&x.skill===o.target)
     if(i!==-1){unpaired.splice(i,1);continue}
   }
   const fact=o.type==='campBuild'?'军团 #'+o.units[0]+' 随军营地工程已开工，支出 '+o.amount+(c.race==='野兽人'?' 神恩':' 金')+'，消耗 '+o.units[4]+' 发展点。':o.type==='skill'?'升至 '+(Number(o.units[2])+1)+' 级，花费 1 点技能点。':o.type==='recruit'?'军团 #'+o.units[0]+' 招募排队，国库支出 '+o.amount+(c.race==='野兽人'?' 神恩。':' 金。'):'游戏已确认军团 #'+o.units[0]+' 的姿态。'
   rows.push({turn:o.turn,title:a.name+' · '+detail,body:fact,ref:o.id,person:id})
 }
 return rows.sort((a,b)=>a.turn-b.turn)
}
export function notable(c:Campaign):Memory[]{
 const rows:Memory[]=lords(c).flatMap(a=>personalEvents(c,a.id))
 const seen=new Set<string>()
 const records=c.events||[]
 const mergers=records.filter(e=>e.kind==='人物'&&!e.person&&/^与.+合邦$/.test(e.title))
 const arrived=lords(c).filter(a=>a.legend.joinedBy).map(a=>a.legend.joinedBy)
 for(const e of c.events||[]){
   if(e.kind==='人物'&&!e.person&&!arrived.includes(e.ref||''))rows.push(e)
   if(e.title==='合邦'&&mergers.some(x=>x.turn===e.turn&&e.body.includes(x.title.slice(1,-2))))continue
   if(e.kind==='见闻'&&!/^(任务发布|解锁精英部队)/.test(e.title)&&/领主|将领|人物|将军|事务官|随从|特性|英雄|受伤|伤愈|合邦|恩荣|任免|处决/.test(e.title+e.body)){
     const key=e.turn+'|'+e.title+'|'+e.body
     if(!seen.has(key))rows.push({...e,category:'游戏通知'})
     seen.add(key)
   }
 }
 return rows.reverse().sort((a,b)=>b.turn-a.turn)
}
export function rankLine(c:Campaign,z:LordEntry){
 const f=z.state==='army'?c.armies.find(a=>a.key===z.force&&a.character===z.character):undefined
 return [z.leader?'派系领袖':'传奇领主',z.rank?'等级 '+z.rank:'',f?'军团 #'+f.key+' · '+f.count+' 队'+(f.region?' · '+f.region:''):whereabouts[z.state],z.origin?'原属'+z.origin:''].filter(Boolean).join(' · ')
}
// Only an exact save can supply the historical skill list. Active armies have
// a separate list of purchasable skills which is never a list of learned ones.
export function lordTraining(c:Campaign,z:LordEntry){
 if(z.last!==c.turn)return
 if(c.source==='save')return z.training
 if(c.source!=='live'||z.state!=='army'||!z.force||!z.character)return
 const staff=c.armies.find(f=>!f.snapshot&&f.key===z.force&&f.character===z.character)?.staff
 return staff?.preview===false&&staff.points!=null?{points:staff.points,learned:[] as Study[]}:undefined
}
export function studied(x:Study){return x.name+(x.level>1?'（'+x.level+' 级）':'')}
// Start with four recent facts. For specific questions retrieve older evidence
// from this person's public ledger only, keeping a bound even on long campaigns.
const topics:[RegExp,RegExp][]=[
 [/随从|随员|装备|道具|物品|财宝|战利品|得到|获得|收获|捡到|奖励|得了/,/物品|随从/],
 [/战果|战况|战功|胜仗|战绩|损失|战损|作战|战斗|战败|打过|打赢|输给|败给|击败/,/战斗|损失|对阵|战后/],
 [/合邦|归附|归顺|投奔|加入|最初|原属|身世|历史|出身|来历/,/合邦|归附|归属|入册|受召|招募池/],
 [/等级|几级|多少级|升级|晋升/,/等级|晋升/],
 [/技能|加点|学会|学了/,/技能|升至/],
 [/营建|修建|建造|营地|工程|开工|完工|竣工|建好|施工/,/营地|工程|开工|完工/],
 [/养伤|受伤|脱离|复出|负伤|回归|归来|死了|复活|伤愈/,/养伤|受伤|负伤|回归|离场|伤愈|暂离|领军/],
 [/部队|招募|兵员|增兵|征募/,/招募|领军/],
 [/特性|天赋/,/特性/]
]
function recall(history:Memory[],about:string){
 const recent=history.slice(-4)
 if(!about||history.length<5)return recent
 const focus=new Set([...about.matchAll(/第\s*(\d+)\s*回合/g)].map(m=>Number(m[1])))
 const groups=topics.filter(([pattern])=>pattern.test(about)).map(([,lookup])=>lookup)
 const older=history.slice(0,-4).map((e,index)=>{
   const named=[...e.body.matchAll(/「([^」]{2,40})」/g)].some(m=>about.includes(m[1]))
   const hit=groups.findIndex(p=>p.test(e.title+' '+e.body))
   return {e,index,hit,score:(named?8:0)+(focus.has(e.turn)?4:0)+(hit>=0?2:0)}
 }).filter(x=>x.score).sort((a,b)=>b.score-a.score||b.index-a.index)
 const first=new Set<number>()
 const picked=new Set(recent)
 for(const row of older){
   if(picked.size>=10)break
   if(row.score<=2&&first.has(row.hit))continue
   picked.add(row.e);first.add(row.hit)
 }
 for(const row of older.slice(0,3))if(picked.size<10)picked.add(row.e)
 return history.filter(e=>picked.has(e))
}
export function lordMemory(c:Campaign,a:Role,about=''){
 const z=a.legend
 if(!z)return ''
 const recent=recall(personalEvents(c,a.id),about).map(q=>'第'+q.turn+'回合 '+q.title+' '+q.body).join('；')
 const train=lordTraining(c,z)
 return [(c.source==='save'?'存档人物，仅回顾本存档，不能操作游戏。':'实机人物，')+rankLine(c,z)+'。'+(z.background?'背景技能 '+z.background+'。':'')+(z.traits?.length?'当前特性 '+z.traits.slice(0,6).join('、')+'。':''),
   train?'剩余技能点 '+train.points+'。'+(train.learned.length?'存档确认的已学技能包括'+train.learned.slice(0,12).map(studied).join('、')+'。':''):'',recent,
   recent.includes('随从')?'“获得”是当时的记录，不证明当前仍持有或装备。':'',
   z.state!=='army'?'没有可核对的军团，不能指挥部队。':'只谈当前实际率领的军团。','不要替玩家拍板。'].filter(Boolean).join(' ')
}
export function lordOf(c:Campaign,f:Force){return lords(c).find(a=>commandsForce(a,f))}
export function legendTag(z:LordEntry){
 return [whereabouts[z.state],z.rank?'等级 '+z.rank:'',z.leader?'派系领袖':''].filter(Boolean).join(' · ')
}
