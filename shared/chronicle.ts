import {comma, statusText, types, type Campaign, type Encounter} from './model.ts'
import {plainTitle} from './brief.ts'

import {currency,balances} from './resources.ts'
import {realm,regime} from './realms.ts'
export const chronicleName=(race:string)=>realm(race).registry
export const sectionNames=['国库','政令','疆域','军务','战役','外交','任免','人物','见闻','批示'] as const
type Section=typeof sectionNames[number]
export type Entry={turn:number,kind:Section,title:string,body:string,source:string,ref?:string}
export function encounterSummary(e:Encounter){
 const mode=e.mode==='auto'?'自动结算':e.mode==='real'?'实时战斗':e.mode==='none'?'未交战':e.stage==='pending'?'战前待命':'等待战报'
 const result=e.result==='win'?'胜利':e.result==='loss'?'失利':e.result==='draw'?'平局':''
 return [mode,result,e.losses!=null?'我方损失 '+e.losses:'',e.opposing!=null?'敌方损失 '+e.opposing:''].filter(Boolean).join(' · ')
}
const money=(v:number|null)=>v==null?'待核':(v>0?'+':'')+comma(v)
export function chronicle(c:Campaign){
 const rows:Entry[]=[]
 const add=(turn:number,kind:Section,title:string,body:string,source:string,ref?:string)=>rows.push({turn,kind,title,body,source,ref})
 c.ledger.forEach((f,i)=>{
   const old=c.ledger[i-1]
   const delta=f.gold!=null&&old?.gold!=null?' · 较上次 '+money(f.gold-old.gold):''
   const stocks=balances(f).map(z=>' · '+z.name+' '+comma(z.value)).join('')
   add(f.turn,'国库',currency(c.race)+' '+comma(f.gold)+delta,'预计净收入 '+money(f.income)+' · 预留 '+comma(f.reserve)+(regime(c)==='mobile'?' · 据点 ':' · 城镇 ')+f.count+stocks,c.source==='live'?'实机账本':c.source==='save'?'存档快照':'本地账本')
 })
 const notices=new Map(c.orders.filter(o=>o.type==='notice'&&o.status==='confirmed').map(o=>[o.target,o]))
 const seen=new Set<string>()
 for(const event of c.events||[]){
   const receipt=event.ref&&notices.get(event.ref)
   if(event.ref)seen.add(event.ref)
   if(event.orderRef)seen.add(event.orderRef)
   add(event.turn,event.kind,event.title,event.body,receipt&&receipt.delegated?'秘书代收':event.kind==='见闻'?'游戏通知':event.kind==='外交'?'游戏外交事件':'实机变化')
 }
 for(const o of [...c.orders].reverse()){
   if(o.automation||o.type==='cityResult'||(o.status==='confirmed'&&seen.has(o.id))||((o.type==='ruling'||o.type==='treaty')&&o.status==='confirmed'&&seen.has(o.target)))continue
   if(o.type==='notice'&&o.status==='confirmed'){
     if(seen.has(o.target))continue
     if(o.detail&&o.detail!==o.title&&o.title!=='顾问提示')add(o.turn,'见闻',plainTitle(o.title),plainTitle(o.detail),o.delegated?'秘书代收':'游戏通知')
     continue
   }
   const done=['local','simulated','confirmed'].includes(o.status)
   const privateRoom=c.rooms.some(r=>r.id===o.room&&r.mode==='private')
   if(privateRoom&&!done)continue
   const military=['siege','occupy','battleStep','assault','march','fight','resolve','prize','guard','engage','patrol','move','group','delegate'].includes(o.type)
   const kind=done?(o.type==='treaty'?'外交':military?'军务':['staff','hire'].includes(o.type)?'任免':'政令'):'批示'
   const who=o.owner==='chair'?'主席':c.roles.find(a=>a.id===o.owner)?.name||'原承办人'
   const revised=o.revisionOf?' · 复呈':''
   const cost=o.type==='build'?' · 报价 '+comma(o.amount)+' 金币'+(o.units[3]?' · 行省人口盈余 '+o.units[3]:''):''
   const source=statusText[o.status]+(o.delegated?' · 秘书代批':'')
   add(o.turn,kind,privateRoom?types[o.type]+' · 私下交办':o.title,who+' · '+types[o.type]+revised+cost+(privateRoom?'。详情留在原会话。':'。'+(o.result||o.detail)),source)
 }
 for(const x of c.tenures){
    const title=(c.roles.find(a=>a.id===x.person)?.name||'原任')+' · '+x.post
    const org=c.offices.find(a=>a.id===x.office)?.name||'原机构'
    add(x.from,'任免',title,org+' · 就任','议会履历')
    if(x.until!=null)add(x.until,'任免',title,org+' · 离任 · '+x.reason,'议会履历')
 }
 for(const a of c.commissions){
    const who=c.roles.find(x=>x.id===a.who)?.name||'原任'
    add(a.from,'任免',who+' 受命督领'+a.forceName,a.job,'议会委任')
    if(a.until!=null)add(a.until,'任免',who+' 卸任',a.forceName,'议会委任')
 }
 for(const e of c.encounters||[]){
   const battle=e.side==='attack'?'进攻':'防守'
   add(e.turn,'战役',(e.city?e.city+' · ':'')+e.opponent+' · '+battle,encounterSummary(e),e.stage==='closed'?'游戏结算':e.stage==='post'?'战后待处理':'战前记录',e.origin||e.id)
 }
 for(const o of c.outcomes){
   if(o.source==='game'&&c.encounters?.some(e=>e.turn===o.turn&&e.stage==='closed'&&e.result===(o.win?'win':'loss')))continue
   add(o.turn,'战役',o.text,o.win?'胜利':'失利',o.source==='chair'?'主席补录':o.source==='game'?'游戏事件':'旧战报')
 }
 return rows.sort((a,b)=>b.turn-a.turn)
}
export function chronicleText(c:Campaign,entries=chronicle(c).filter(e=>e.kind!=='批示')){
 const lines=[chronicleName(c.race)+' · '+c.name,c.race+' · '+c.map]
 let last=-1
 for(const e of entries){
   if(e.turn!==last){last=e.turn;lines.push('','第 '+e.turn+' 回合')}
   lines.push('〔'+e.kind+'〕'+e.title+' 　'+e.source,e.body)
 }
 return lines.join('\n')
}
