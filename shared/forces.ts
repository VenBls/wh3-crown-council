import type {Force,Role,Campaign,Draft,Project} from './model.ts'
import {activeRole,seedDraft} from './model.ts'

export type Regiment={vehicle?:boolean,slot:number,key:string,name:string,entities?:number,max?:number,health?:number,next?:number,upkeep?:number,rank?:number,hero?:boolean,attrition?:boolean}
export type Camp={currency?:string,camped?:boolean,projects?:(Project&{development:number})[],built?:{slot:number,key:string,name:string}[],queue?:{slot:number,key:string,name:string,turns?:number,paused?:boolean}[],threshold?:number,surplus?:number,growth?:number,perTurn?:number,until?:number,slots?:number,buildings:string[]}
export type MarchStance={restriction?:string,key:string,name:string,active?:boolean,allowed:boolean,why:string}
export const stanceTitle=(s:string)=>/^(?:(?:状态|姿态)[:：]\s*)?无$/.test(s)?'常规行军':s.replace(/^(?:状态|姿态)[:：]\s*/,'')
export type Skill={key:string,name:string,level:number,max:number,effect:string,description:string}
export type Mode='local'|'global'
export type Price={free?:boolean,mode:Mode,key:string,name:string,cost:number,upkeep:number,turns:number,slots:number}
export type DraftOffice={count:number,queue:{mode:Mode,key:string,name:string,turns:number}[],rates:Price[]}
export type ArmyAction='campBuild'|'skill'|'stance'|'muster'|'recruit'
export type StaffReport={muster?:DraftOffice,name?:string,rank?:number,points?:number,preview?:boolean,upkeep?:number,health?:number,stance?:string,pending?:number,eligible?:{checked:number,units:{key:string,name:string}[]},enlisting?:string[],horde?:boolean,planning?:boolean,
 soldiers:Regiment[],camp?:Camp,choices:MarchStance[],skills:Skill[]}
export const armyOption=(t:string):t is ArmyAction=>t==='campBuild'||t==='skill'||t==='stance'||t==='muster'||t==='recruit'
import {commandsForce} from './legends.ts'
export function mayAct(c:Campaign,a:Role,army:Force){
 if(a.kind!=='strategy'||!activeRole(c,a)||/^[pr]:/.test(a.scope)||c.offices.some(d=>d.id===a.dept&&/^[pr]:/.test(d.scope)))return false
 if(a.legend)return commandsForce(a,army)
 return a.duty==='军事'||a.duty==='将军'&&c.commissions.some(m=>m.who===a.id&&m.key===army.key&&!m.until)
}
export function optionDraft(army:Force,owner:string,type:ArmyAction,key:string,mode?:string):Draft|undefined{
 const v=army.staff
 if(!v||!army.character||army.snapshot)return
 const label=v.name||army.general||'军团 #'+army.key
 if(type==='campBuild'){
    const camp=v.camp
    if(!v.horde||!camp?.camped||!v.stance||camp.surplus==null||!camp.slots||!Number.isSafeInteger(camp.surplus))return
    const rows=camp.projects?.filter(t=>t.key===key&&String(t.slot)===mode)
    if(rows?.length!==1)return
    const x=rows[0]
    if(camp.queue?.some(q=>q.slot===x.slot)||![x.slot,x.cost,x.turns,x.development].every(Number.isSafeInteger)||
        x.slot<0||x.slot>=camp.slots||x.cost<1||x.turns<1||x.development<0||x.development>camp.surplus)return
    const detail='军团 #'+army.key+' 随军营地第 '+(x.slot+1)+' 槽营建「'+x.name+'」，支出 '+x.cost+' '+(camp.currency||'金')+'，消耗 '+x.development+' 发展点，预计 '+x.turns+' 回合。'
    return {...seedDraft(type,owner,(label+' · 营建'+x.name).slice(0,80),detail),amount:x.cost,target:x.key,
      units:[army.key,army.character,String(x.slot),String(x.turns),String(x.development),String(camp.surplus),v.stance]}
 }
 if(type==='muster'){
    if(v.muster||key!==army.key)return
    return {...seedDraft(type,owner,'查招募报价 · '+label,'核对军团 #'+army.key+' 的招募报价。默认不改变选中对象。请自行打开对应面板，或单独允许本次切换。不扣费，招募需另批。'),
      target:key,units:[army.key,army.character]}
 }
 if(type==='recruit'){
    const panel=v.muster
    if(!panel||panel.count!==panel.queue.length||panel.count+army.count>=20)return
    const prices=panel.rates.filter(p=>p.mode===mode&&p.key===key)
    if(prices.length!==1)return
    const x=prices[0],regional=x.mode==='local'?'本地':'全局'
    const money=v.camp?.currency||'金'
    if(!Number.isSafeInteger(x.cost)||x.cost<0||x.cost===0&&!(v.horde&&x.free&&x.upkeep===0&&x.mode==='local'&&x.key.includes('_bst_')&&money==='神恩'))return
    const title=label+' · '+regional+'招募'+x.name
    const detail='军团 #'+army.key+' '+regional+'招募 1 队'+x.name+'，招募费 '+x.cost+' '+money+'，预计 '+x.turns+' 回合，入伍后每回合维护 '+x.upkeep+' '+money+'。招募会限制行军，当前行动力可能降至 0%。'
    return {...seedDraft(type,owner,title.slice(0,80),detail),amount:x.cost,target:key,
      units:[army.key,army.character,x.mode,String(x.upkeep),String(x.turns),String(panel.count),String(x.slots)]}
 }
 if(type==='skill'){
    const list=v.skills.filter(t=>t.key===key)
    if(list.length!==1||!v.points||v.preview!==false)return
    const x=list[0]
    return {...seedDraft('skill',owner,(label+' · '+x.name).slice(0,80),
      '军团 #'+army.key+' 的领主'+label+'花费 1 点，'+x.name+'由 '+x.level+' 级升至 '+(x.level+1)+' 级。'+(x.effect||x.description||'游戏没有给出效果明细。').replace(/([^。！？])$/,'$1。')),
      target:x.key,units:[army.key,army.character,String(x.level),String(v.points)]}
 }
 if(v.camp?.camped&&key==='MILITARY_FORCE_ACTIVE_STANCE_TYPE_SETTLE')return
 const states=v.choices.filter(t=>t.key===key&&t.allowed&&!t.active)
 if(states.length!==1||army.movement==null||v.pending!==0||!v.stance||v.planning!==false)return
 const current=v.choices.find(t=>t.key===v.stance&&t.active)
 if(!current)return
 const x=states[0]
 return {...seedDraft('stance',owner,(label+' · '+stanceTitle(x.name)).slice(0,80),
   '军团 #'+army.key+' 由「'+stanceTitle(current.name)+'」切换为「'+stanceTitle(x.name)+'」。当前行动力 '+army.movement+'%，切换可能消耗行动力。'+x.why.replace(/([^。！？])$/,'$1。')),
   target:x.key,units:[army.key,army.character,v.stance,String(army.movement)]}
}

export function headcount(a:Force){
 const v=a.staff
 if(!v||v.soldiers.length!==a.count||v.soldiers.some(u=>u.entities==null||u.max==null||u.max===0||u.max<u.entities))return
 return v.soldiers.reduce(({current,max},u)=>({current:current+u.entities!,max:max+u.max!}),{current:0,max:0})
}

export function readiness(a:Force){
 const s=a.staff,head=headcount(a)
 if(!s)return ''
 const fields=[a.count+' 队']
 if(head){
   const mixed=s.soldiers.some(x=>x.vehicle)
   fields.push(head.current+' / '+head.max+(mixed?' 个作战实体':' 人'))
   const vacancies=s.soldiers.filter(x=>x.max!>x.entities!)
   if(!vacancies.length)fields.push(mixed?'编制已满':'人数已满')
   else{
     const missing=new Map<string,number>()
     for(const u of vacancies)missing.set(u.name,(missing.get(u.name)||0)+u.max!-u.entities!)
     const names=[...missing].slice(0,4).map(([name,n])=>name+'缺 '+n+(vacancies.find(v=>v.name===name)?.vehicle?' 辆':' 人')).join('、')
     fields.push(missing.size===1?names:'共缺 '+(head.max-head.current)+(mixed?' 个作战实体，':' 人，')+names+(missing.size>4?'等':''))
   }
 }
 if(s.pending!=null)fields.push(s.pending?'招募排队 '+s.pending+' 队':'没有正在招募的部队')
 return fields.join(' · ')
}
