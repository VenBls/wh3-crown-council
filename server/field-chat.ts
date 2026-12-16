import {activeRole,policies,seedDraft,type Campaign,type Draft,type FieldRequest,type Role,type Room} from '../shared/model.ts'
import {immediateRecall} from '../shared/chat.ts'
import {requireFullLease,validateMission} from './missions.ts'
import {field} from './director.ts'

type Reply={owner:Role,body:string,request?:FieldRequest,draft?:Draft}
const ids=/^#?\d+(?:[,、和与及]#?\d+)*$/
const numbers=(s:string)=>s.split(/[,、和与及]/).map(k=>k.replace(/^#/,''))
const tag=(keys:string[])=>keys.map(k=>'#'+k).join('、')
const negation=/不要|别|不许|不准|暂缓|禁止|取消|停止|不能|无需|先不|暂不|如果|假如|等等/
const punctuation=/[？?]/
const act=/移动到|移动至|前往|开往|去往|巡逻|进攻|攻击|接敌|守点|原地待命|守卫模式|外围机动|外侧机动|外围游弋|外围巡弋|收回/
const mobile=/骑兵|骑士|骑手|骑卫|马队|_cav_/
const serial=/^(?:副官|随军副官|队长)[,、:]?/
function parsePoint(v:string){
 const pos=v.replaceAll('−','-').replace(/^(?:坐标)?/,'').match(/^\(?(-?\d{1,4}),(-?\d{1,4})\)?$/)
 if(!pos||v.includes('(')!==v.includes(')')||Math.max(Math.abs(+pos[1]),Math.abs(+pos[2]))>8192)return
 return [+pos[1],+pos[2]].join(',')
}

// Fast, closed grammar for one-off tactical orders. Never run an LLM on the
// execution path or create executable content from a partial sentence.
export function fieldSpeech(c:Campaign,r:Room,text:string,speaker?:string):Reply|undefined{
 if(c.source!=='encounter'||!c.session||r.mode!=='battle'&&r.mode!=='private'||r.stage==='休会'||!text.trim())return
 const people=r.members.map(k=>c.roles.find(a=>a.id===k)).filter((a):a is Role=>!!a&&a.kind==='battle'&&activeRole(c,a))
 const adj=people.find(a=>a.duty==='副官')
 const owner=people.find(a=>a.id===speaker)||adj||people[0]
 if(!owner)return
 const say=(body:string):Reply=>({owner,body})
 const words=text.normalize('NFKC').trim().replace(/(\d)\s+(?=#\d)/g,'$1、').replace(/\s/g,'').replace(serial,'').replace(/[。!]+$/,'')
 const phrase=words.replace(/^(?:请|请让|让|命令|派|指挥|调动|给|指派){0,3}/,'')
 if(!act.test(phrase))return
 if(punctuation.test(phrase)||/是否|可否|怎么|如何|能否|可以吗|建议|风险|为什么|汇报/.test(phrase))return
 if(negation.test(phrase))return say('我先按兵不动。若要交还当前委任，可在战术厅点「立即收回」。')
 if(immediateRecall(phrase))return say('请在本场战术厅使用「立即收回」，以便把已委任部队交还给您。')
 if(c.battle?.phase!=='conflict'||c.report?.finished)return say('尚未处于交战阶段，暂不拟令。')
 const question='请指定一个编组或本方队号，给我一项明确任务。例如「#1002、#1003 移动到 (80, 120)」。'
 const match=/^(.+?)(?:,|:)?(?:去|在|立即|立刻|负责|开始|执行|进行)*?(持续|保持)?(移动到|移动至|前往|开往|去往|往返巡逻|巡逻|主动接敌|进攻|攻击|接敌|原地守点|守点|原地待命|开启守卫模式|关闭守卫模式|外围机动|外侧机动|外围游弋|外围巡弋|收回指挥权|收回委任)(.*)$/.exec(phrase)
 const recalling=/^收回(.+?)(?:的)?(?:委任|指挥权|控制权)$/.exec(phrase)
 const pointPatrol=/^(.+?)(?:在|从)(\(?-?\d{1,4},-?\d{1,4}\)?)(?:和|与|到|至)(\(?-?\d{1,4},-?\d{1,4}\)?)(?:之间|间)?(?:往返)?巡逻$/.exec(phrase)
 if(!match&&!recalling&&!pointPatrol)return /#\d|骑兵|收回|移动到|巡逻/.test(phrase)?say(question):undefined
 const subject=pointPatrol?.[1]||recalling?.[1]||match![1]
 const op=pointPatrol?'巡逻':recalling?'收回指挥权':match![3]
 const body=pointPatrol?pointPatrol.slice(2,4).join('到'):recalling?'':match![4].replace(/^[:,]/,'')
 const named=c.groups.filter(g=>g.name.replace(/\s/g,'').normalize('NFKC')===subject)
 let keys:string[]=[]
 if(ids.test(subject))keys=numbers(subject)
 else if(named.length===1)keys=named[0].units
 else if(named.length>1)return say('编组同名，请按本方队号点名。')
 else if(/^(?:我队|本队|所部|你的队伍|你的人)$/.test(subject)){
   const mine=c.groups.filter(g=>g.owner===owner.id)
   if(mine.length!==1)return say('请明确是我的哪个编组，或直接说队号。')
   keys=mine[0].units
 }else if(/^(?:全部|所有)?骑兵(?:队)?$/.test(subject))keys=c.units.filter(u=>mobile.test(u.name)).map(u=>u.key)
 else if(/^(?:全部|所有)(?:部队|队伍|可用部队)$/.test(subject))keys=c.units.map(u=>u.key)
 else{
   const exact=c.units.filter(u=>u.name.split(' · ')[0].normalize('NFKC').replace(/\s/g,'')===subject)
   if(exact.length!==1)return say(exact.length?'有多队同名部队，请用队号区分。':question)
   keys=exact.map(u=>u.key)
 }
 if(!keys.length||new Set(keys).size!==keys.length||keys.some(k=>!c.units.some(u=>u.key===k)))return say('当前名册里找不到全部队号，或有重复。请核对后再发。')
 if(owner.duty!=='副官'&&keys.some(k=>!c.groups.some(g=>g.owner===owner.id&&g.units.includes(k))))return say('这些部队没有全部编入我的指挥范围。请点名随军副官或先调整编组。')
 if(field(c.id)?.units.some(k=>keys.includes(k)))return say('这些队伍已有持续委任。请先停止并收回，再改派任务。')
 const units=c.units.filter(u=>keys.includes(u.key)),release=/^收回/.test(op)
 if(release){
    if(units.some(u=>!u.leased))return say('请只选已被接管的部队。')
    try{requireFullLease(c,keys)}catch{return say('需要把同一批委任的部队一起收回。')}
 }else if(units.some(u=>!u.active||u.leased!==false||u.routing||u.auto||u.script||u.men===0))return say('有队伍已被接管、溃逃或无法控制。我没有擅自缩小范围，请重新点名。')
 const policy=/^外/.test(op)?'flank':op==='主动接敌'&&!body?'engage':match?.[2]&&/守点|原地待命/.test(op)?'defend':undefined
 if(policy){
   if(body)return say(question)
   if(!adj||owner.id!==adj.id&&owner.duty!=='副官'||r.mode!=='battle')return say('持续委任需由战术厅的随军副官领命。')
   if(policy==='flank'&&units.some(u=>!mobile.test(u.name)))return say('点名的队伍中有无法确认为骑兵的单位，请先核对。')
   if(!c.battle.enemies||(c.battle.version||0)<4)return say('还未接通本场视野，不能持续委任。')
   return {owner,request:{policy,units:[...keys],owner:owner.id,session:c.session},body:tag(keys)+' 将执行「'+policies[policy]+'」。请核对队伍并授权，确认前仍由您指挥。'}
 }
 if(match?.[2])return say('这项任务当前只能逐次委任，请确认一次性的目标。')
 let kind:Draft['type'],target='',enable=true,title:string
 if(!body&&/守点|原地待命|收回/.test(op)){
    kind='delegate';enable=!release;title=release?'交还指挥权':'以 #'+keys[0]+' 的现位置为中心共同守点'
 }else if(!body&&op.includes('守卫模式')){
    if(units.some(u=>u.canGuard===false))return say('有部队不支持守卫模式，请重新点名。')
    kind='guard';enable=op.startsWith('开启');title=op
 }else if(/移动到|移动至|前往|开往|去往/.test(op)){
    const point=parsePoint(body)
    if(!point)return say('请只指定一个 X、Z 坐标，例如「移动到 (80, 120)」。')
    target=point;kind='move';title='移动到 ('+point+')'
 }else if(op.includes('巡逻')){
    const parts=body.replace(/^从/,'').split(/到|至|与|和|、|→|;/).map(parsePoint)
    if(parts.length!==2||!parts.every(Boolean))return say('巡逻需要两个明确坐标，例如「巡逻 (100, 30) 到 (220, 30)」。')
    kind='patrol';target=parts.join(',');title='往返巡逻 ('+parts[0]+') 至 ('+parts[1]+')'
 }else if(/攻击|进攻|接敌/.test(op)){
    const what=body.replace(/^(?:敌方|敌军)/,'')
    if(!/^#?\d+$/.test(what))return say('请给出一个当前可见的敌方队号，例如「攻击敌军 #2011」。')
    kind='engage';target=what.replace(/^#/,'');title='接敌 #'+target
 }else return say(question)
 const detail=tag(keys)+' · '+title+(enable&&kind!=='guard'?'，本次委任最多约 45 秒。':'。')
 const draft={...seedDraft(kind,owner.id,title,detail),enable,target,units:[...keys]}
 try{validateMission(c,draft)}catch(err){return say(err instanceof Error?err.message:'请核对目标。')}
 return {owner,draft,body:(c.race==='绿皮'?'老大，':'领命。')+detail+'请您裁定。'}
}
