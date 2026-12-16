import {randomUUID} from 'node:crypto'
import type {Campaign,Role,Order,Force} from '../shared/model.ts'
import {lords,commandsForce,whereabouts,type LordEntry,type LordRead,type LordSheet,type LifeEvent} from '../shared/legends.ts'
import {realm} from '../shared/realms.ts'
import {loc} from './paths.ts'
import {dossier} from './lord-voices.ts'

// Unknown or modded lords get a stable temperament plus their culture.
const temper=['先报损耗，再问收获值不值得。','偏好主动出击，承认判断失误时不找借口。','先反问情报是否可靠，再给出明确的条件。','惜兵如命，反感凭名望定胜负。','看重盟友与旧日承诺，敢反对眼前的小利。','先算两回合的代价，语气锋利。','重荣誉，常以过往战例质疑他人的乐观。']
function named(c:Campaign,z:LordEntry):Role&{legend:LordEntry}{
 const k=realm(c.race),id=randomUUID()
 const seed=[...z.subtype].reduce((v,s)=>(v*31+s.charCodeAt(0))>>>0,7)
 const style=dossier(z.subtype)
 const key=style?.background||z.subtype.replace(/^(wh[23]?_[^_]+)_/,'$1_political_party_')
 const native=loc(key,'leader')
 const context=native!==key&&!native.startsWith('{{')?native.replace(/\[\[.*?\]\]/g,'').split(/[。\n]/)[0].trim().slice(0,104):''
 const voice=style?.voice||temper[seed%temper.length]
 return {id,kind:'strategy',duty:'将军',name:z.name,title:'传奇领主',legend:z,avatar:3,portrait:'',dept:'',scope:'全境',boss:'',
   voice:(voice+k.voice).slice(0,550),job:'以本人身份参与议事，报告所部与经历。有分歧时给出理由与替案。休养或待召期间只作顾问，不能代领其他军团。',
   bio:context?'生平背景 · '+context+'。':'来自'+c.race+'的传奇领主。过往战功以本战役的档案为准。'}
}
type Person=Role&{legend:LordEntry}
const same=(a:Person,m:{family?:string,subtype?:string})=>a.legend.family===m.family&&(!m.subtype||a.legend.subtype===m.subtype)
const chronicle:Partial<Record<LifeEvent['type'],[string,string]>>={
 recruit:['受召','游戏记录了本人受召。'],win:['战斗获胜','游戏记录了本人参加的胜仗。'],loss:['战斗未胜','游戏记录了本人参加的失利。'],
 casualty:['战后离场','游戏报告受伤或死亡。具体去向以人物名册为准。'],limbo:['暂离','本人暂时离开地图。'],return:['回归','游戏记录了本人重返地图。'],
 transfer:['归属变动','游戏记录了本人的派系归属发生变化。'],pool:['进入招募池','该人物进入了本方招募池。']
}

export function syncLords(c:Campaign,s:LordSheet|undefined,source:'live'|'save'='live'){
 if(!s||c.multi||c.depth==='off'||c.source!==source)return false
 let changed=false
 const roster=lords(c),present=new Set<string>()
 const write=(turn:number,title:string,body:string,a?:Person,ref?:string,skill?:string,battle?:import('../shared/legends.ts').BattleMark)=>{
   if(ref&&c.events?.some(e=>e.ref===ref))return
   ;(c.events??=[]).push({turn,kind:'人物',title:(a?a.name+' · ':'')+title,body,person:a?.id,ref,skill,battle})
   changed=true
 }
 const additions=s.events.filter(x=>!c.lifeSeen?.includes(x.id))
 for(const e of additions){
   if(e.type!=='union'||!e.former)continue
   const name=loc(e.former,'faction')
   write(e.turn,'与'+name+'合邦','游戏已确认该派系并入我方。归属经本方名册核对后，传奇领主才会入列。',undefined,e.id)
   ;(c.unions??=[]).push(e)
   c.news.push('第'+e.turn+'回合 · '+name+'加入我方。')
 }
 // Newer bridges re-check the pool entrant's own persistent family record.
 // A verified entry can happen without a confederation (a DLC reward).
 // Legacy events lacking the ownership field still require a matching union.
 const arrivals:LordRead[]=[]
 for(const e of additions){
   const m=e.candidate
   if(e.type!=='pool'||!m||e.turn!==c.turn||m.state!=='reserve'||
      s.members.some(x=>x.subtype===m.subtype||x.family===m.family)||
      roster.some(x=>same(x,m)||x.legend.subtype===m.subtype)||
      arrivals.some(x=>x.family===m.family||x.subtype===m.subtype))continue
   const joined=c.unions?.some(u=>u.former&&u.turn===e.turn&&(
     m.former?m.former===u.former:(m.family===u.family&&m.subtype===u.subtype)))
   if(joined||e.poolOwner===c.faction)arrivals.push(m)
 }
 const members=[...s.members,...arrivals]
 for(const m of members){
   let a=roster.find(x=>same(x,m))
   if(!a){
     // Some resurrections and confederations reissue both IDs. Relink only
     // unambiguous unique subtypes. Names and army numbers are never keys.
     const candidates=roster.filter(x=>x.legend.subtype===m.subtype)
     if(candidates.length===1&&members.filter(x=>x.subtype===m.subtype).length===1&&!members.some(x=>x.family===candidates[0].legend.family))a=candidates[0]
   }
   if(a&&present.has(a.id))continue
   const old=a?.legend
   const union=!old?.joinedBy&&c.unions?.findLast(e=>e.former&&e.turn<=c.turn&&(!old||e.turn>=old.joined)&&(
     m.former?m.former===e.former&&(
       e.turn===c.turn&&(!old||old.joined===c.turn||old.state==='missing')||
       e.family===m.family&&e.subtype===m.subtype
     ):(e.family===m.family&&(!e.subtype||e.subtype===m.subtype)||
       e.subtype===m.subtype&&members.filter(x=>x.subtype===m.subtype).length===1&&(!old||old.state==='missing'))
   ))||undefined
   const origin=union?.former||m.former
   const z:LordEntry={...m,source,joined:old?.joined??c.turn,last:c.turn,leader:m.leader??old?.leader,rank:m.rank??old?.rank,
      traits:m.traitsComplete===false&&old?.traits?[...new Set([...old.traits,...m.traits||[]])]:m.traits??old?.traits,
      background:m.background??old?.background,former:m.former??old?.former,origin:old?.origin||(origin?loc(origin,'faction'):undefined),
      joinedBy:old?.joinedBy||union?.id,silenced:old?.silenced}
   // Historical rows cannot roll back a more precise matching save bookmark.
   if(source==='save'&&old?.source==='live'&&old.last===c.turn&&old.family===m.family){
     // A matching older bookmark may lack the background and skill list.
     // Fill only blanks. A save is not a new turn, promotion or skill event.
     if(old.subtype===m.subtype&&old.character===m.character&&old.force===m.force){
       if(!old.background&&m.background){old.background=m.background;changed=true}
       if(!old.rank&&m.rank){old.rank=m.rank;changed=true}
       if(!old.training&&m.training&&m.rank===old.rank){old.training=m.training;changed=true}
     }
     present.add(a!.id);continue
   }
   if(!a){
     a=named(c,z);roster.push(a);c.roles.push(a)
     if(!union&&!arrivals.includes(m))write(c.turn,'首次入册',(source==='save'?'存档':'游戏')+'确认该传奇领主在本方名册。'+(m.force?'统领军团 #'+m.force+'。':'此时未核实军团。'),a)
     changed=true
   }else if(JSON.stringify(old)!==JSON.stringify(z)||a.name!==m.name){a.legend=z;a.name=m.name;changed=true}
   present.add(a.id)
   if(union)write(c.turn,'合邦归附','原属'+z.origin+'。第'+union.turn+'回合完成合邦，本方已核实其身份。',a,union.id+'-member-'+a.id)
   if(!old||source==='save')continue
   if(old.state!==z.state||old.force!==z.force){
     const title=z.state==='wounded'?'负伤休养':z.state==='army'?(old.state==='wounded'?'伤愈领军':old.force?'改领军团':'领军'):whereabouts[z.state]
     write(c.turn,title,(old.force?'原领军团 #'+old.force+'。':'')+(z.force?'现领军团 #'+z.force+'。':'现况为'+whereabouts[z.state]+'。'),a)
   }
   if(old.rank&&z.rank&&old.rank!==z.rank){
     const rank=z.rank>old.rank?additions.findLast(e=>e.type==='rank'&&same(a,e)&&e.turn>=old.last&&e.turn<=c.turn):undefined
     write(rank?.turn??c.turn,z.rank>old.rank?'晋升':'等级变动',old.rank+' 级 → '+z.rank+' 级。',a,rank?.id)
   }
   const traits=old.traits&&m.traits?.filter(t=>!old.traits!.includes(t))
   if(traits?.length)write(c.turn,'新见特性',traits.join('、'),a)
   if(m.traitsComplete&&m.traits&&old.traits){
     const gone=old.traits.filter(t=>!m.traits!.includes(t))
     if(gone.length)write(c.turn,'特性不再列出',gone.join('、'),a)
   }
 }
 for(const e of additions){
   if(e.type==='union')continue
   const a=roster.find(x=>same(x,e))
   if(!a)continue
   if((e.type==='ancillary'||e.type==='skill')&&e.detail){
     const name=loc(e.detail,e.type)
     const known=name!==e.detail&&!name.startsWith('{{')
     if(e.type==='skill')write(e.turn,'分配技能点',known?'已投入「'+name+'」。':'收到游戏加点记录，技能名称待核。',a,e.id,e.detail)
     else write(e.turn,'获得物品或随从',known?'新获得「'+name+'」。':'游戏记录了新的物品或随从，名称待核。',a,e.id)
     continue
   }
   if(e.type==='transfer'&&a.legend.joinedBy&&c.unions?.some(u=>u.id===a.legend.joinedBy&&u.turn===e.turn))continue
   const entry=chronicle[e.type]
   const battle=e.force&&c.session&&(e.type==='win'||e.type==='loss')?{session:c.session,force:e.force,result:e.type} as const:undefined
   if(entry)write(e.turn,entry[0],entry[1],a,e.id,undefined,battle)
 }
 if(additions.length){c.lifeSeen=[...c.lifeSeen||[],...additions.map(e=>e.id)].slice(-240);changed=true}
 if(s.complete)for(const a of roster){
   if(present.has(a.id)||c.armies.some(f=>commandsForce(a,f)))continue
   const z=a.legend
   const what=additions.findLast(e=>same(a,e)&&['pool','limbo','casualty'].includes(e.type))?.type
   const now=what==='pool'||what==='limbo'?'reserve':z.state==='wounded'||z.state==='reserve'?z.state:'missing'
   if(now===z.state)continue
   z.state=now;z.force=undefined;z.character=undefined
   write(c.turn,whereabouts[now],now==='missing'?'本轮名册未见本人，已暂停领军权限。未确认阵亡。':'当前未领军，等候新的在册记录。',a)
 }
 for(const a of roster){
    for(const x of c.commissions)if(!x.until&&x.who===a.id&&!c.armies.some(f=>f.key===x.key&&commandsForce(a,f))){x.until=c.turn;changed=true}
 }
 return changed
}
// Capture the in-game commander at the point of the verified handoff. A
// minister can sponsor an order. Only the actual general gets the life event.
export function attachCommander(c:Campaign,o:Order,armies?:Force[]){
 if(c.source!=='live'||c.multi||!c.session||c.turn!==o.turn||!['recruit','skill','stance','campBuild'].includes(o.type))return
 const [army,character]=o.units
 const force=armies?.find(f=>!f.snapshot&&f.key===army&&f.character===character)
 if(!force)return
 const matches=lords(c).filter(a=>commandsForce(a,force))
 if(matches.length!==1)return
 o.commandedBy={person:matches[0].id,name:force.staff?.name||force.general||'军团 #'+force.key}
}

// A successful Construct means queued. Confirm completion only when the
// same force and commander show that building in that exact slot.
export function campCompletions(c:Campaign,armies:Force[]){
 if(c.source!=='live'||!c.session||c.multi||c.depth==='off')return false
 const seen=new Set<string>()
 let changed=false
 for(const o of c.orders){
   if(o.type!=='campBuild'||o.status!=='confirmed'||o.session!==c.session||o.turn>c.turn||!o.commandedBy)continue
   const [army,ch,slot]=o.units,key=army+':'+slot
   if(seen.has(key))continue
   seen.add(key)
   if(c.events?.some(e=>e.ref==='camp-complete-'+o.id))continue
   const f=armies.find(x=>x.key===army&&x.character===ch&&!x.snapshot)
   const camp=f?.staff?.camp
   const a=lords(c).find(v=>v.id===o.commandedBy?.person)
   if(!a||!f||!commandsForce(a,f)||!camp||camp.queue?.some(q=>q.slot===+slot))continue
   const here=camp.built?.filter(x=>x.slot===+slot)
   if(here?.length!==1||here[0].key!==o.target)continue
   const name=here[0].name===o.target?'随军工程':here[0].name
   ;(c.events??=[]).push({turn:c.turn,kind:'人物',person:a.id,ref:'camp-complete-'+o.id,
     title:a.name+' · 营地完工 · '+name,body:'军团 #'+army+' 第 '+(+slot+1)+' 槽。第 '+o.turn+' 回合开工，本回合核实已建成「'+name+'」。'})
   changed=true
 }
 return changed
}

export function readSavedLords(c:Campaign){
 return !!c.savedLords?.length&&syncLords(c,{members:c.savedLords,events:[],complete:false},'save')
}
