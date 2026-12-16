import type {Campaign,ProvinceReading,Town} from './model.ts'
import {comma} from './model.ts'
export const plainTitle=(s:string)=>s.replace(/\{\{tr:treasury\}\}/gi,'财政').replace(/\{\{tr:technology_researched\}\}/gi,'科技研发完成').replace(/\{\{tr:[^}]+\}\}/g,'游戏事件').trim()

// Control and gross province income appear on every owned settlement. They
// must not be summed. Ignore disagreements until another observation.
export function readProvinces(towns:Town[]){
 const grouped=new Map<string,Town[]>()
 for(const t of towns)if(t.province){
   const list=grouped.get(t.province)??[]
   list.push(t);grouped.set(t.province,list)
 }
 return [...grouped].map(([name,list]):ProvinceReading=>{
   const unique=(field:'order'|'provinceIncome'|'provinceSize'|'forecast')=>{
     const values=[...new Set(list.map(t=>t[field]).filter(n=>n!=null))]
     return values.length===1?values[0]:undefined
   }
   return {name,order:unique('order'),forecast:unique('forecast'),income:unique('provinceIncome'),owned:list.length,total:unique('provinceSize')}
 }).sort((a,b)=>a.name.localeCompare(b.name))
}
export function provinceBrief(c:Campaign){
 const prior=c.ledger.find(f=>f.turn===c.turn-1)?.provinces
 return readProvinces(c.towns).map(p=>{
   const last=prior?.find(x=>x.name===p.name)
   const delta=p.order!=null&&last?.order!=null?p.order-last.order:undefined
   return {...p,change:delta}
 })
}
export function controlText(p:ReturnType<typeof provinceBrief>[number]){
 if(p.order==null)return '控制力待核'
 return '控制力为 '+p.order+(p.change==null?'':p.change===0?'，与上回合持平':'，较上回合'+(p.change>0?'上升 ':'下降 ')+Math.abs(p.change))+
    (p.forecast==null?'':'，游戏预计每回合'+(p.forecast===0?'不变':(p.forecast>0?'增加 ':'减少 ')+Math.abs(p.forecast)))
}

// Compare the latest observations with the previous turn. Never infer a
// victory, a technology or a new building from an approval alone.
export function digestTurn(c:Campaign){
 const items:{kind:string,body:string}[]=[]
 const current=c.turn,prior=current-1
 const fights=c.encounters?.filter(e=>e.stage==='closed'&&e.turn===prior&&e.mode!=='none')||[]
 if(fights.length){
    const victory=fights.filter(e=>e.result==='win').length
    const locations=[...new Set(fights.map(e=>e.city||e.opponent))].slice(0,2)
    const losses=(side:'losses'|'opposing')=>fights.every(e=>e[side]!=null)?comma(fights.reduce((n,e)=>n+(e[side]||0),0)):'待核'
    const wins=fights.every(e=>e.result)?'，获胜 '+victory+' 场':''
    items.push({kind:'战况',body:'上回合在'+locations.join('、')+(fights.length>2?'等地':'')+'交战 '+fights.length+' 场'+wins+'。我方损失 '+losses('losses')+'，对方损失 '+losses('opposing')+'。'})
 }
 const changes=c.events?.filter(e=>e.turn===current||e.turn===prior&&['疆域','外交'].includes(e.kind))||[]
 const borders=changes.filter(e=>e.kind==='疆域').map(e=>e.title)
 if(borders.length)items.push({kind:'辖区',body:'近期辖区变化共 '+borders.length+' 项，'+borders.slice(-3).join('、')+'。'})
 const deals=changes.filter(e=>e.kind==='外交')
 if(deals.length)items.push({kind:'外交',body:deals.slice(-3).map(e=>e.title).join('，')+'。'})
 const rulings=changes.filter(e=>e.kind==='政令'&&e.ref?.includes('-n-'))
 if(rulings.length)items.push({kind:'裁决',body:rulings.slice(-2).map(e=>e.title).join('，')+'。'})
 const works=changes.filter(e=>e.kind==='政令'&&!e.ref&&e.turn===current).map(e=>e.title)
 if(works.length)items.push({kind:'营造',body:'本回合建筑名册新增 '+works.slice(-3).join('、')+(works.length>3?'等 '+works.length+' 项':'')+'。'})
 const queue=c.towns.flatMap(t=>(t.works||[]).map(w=>t.name+'的'+w.name+(w.paused?'已暂停':w.turns==null?'已排队':'还需 '+w.turns+' 回合')))
 if(queue.length)items.push({kind:'在建',body:queue.slice(0,3).join('，')+(queue.length>3?'等 '+queue.length+' 项':'')+'。'})
 const newest=changes.find(e=>e.kind==='见闻'&&plainTitle(e.title)==='科技研发完成')?.body||
    c.orders.find(o=>o.turn===current&&o.type==='notice'&&o.status==='confirmed'&&plainTitle(o.title)==='科技研发完成')?.detail
 const status=c.research?.current
 const science=[newest?'「'+newest+'」研究完成。':'',status?'在研「'+status.name+'」，预计还需 '+status.turns+' 回合。':c.research&&!c.research.busy&&c.research.available.length?'目前可呈报 '+c.research.available.length+' 项研究。':''].join('')
 if(science)items.push({kind:'科技',body:science})
 const emergencies=[
  ...c.towns.flatMap(t=>[t.siege?t.name+'被围':'',t.plague?t.name+'有瘟疫':'',
   !t.province&&t.order!=null&&t.order<0?t.name+'控制力为 '+t.order:''].filter(Boolean)),
  ...provinceBrief(c).filter(p=>p.order!=null&&p.order<0).sort((a,b)=>a.order!-b.order!).map(p=>p.name+'行省'+controlText(p))
 ]
 if(emergencies.length)items.unshift({kind:'急务',body:emergencies.slice(0,3).join('。')+'。'+(emergencies.length>3?'另有 '+(emergencies.length-3)+' 项急务。':'')})
 const threats=c.armies.filter(t=>!t.snapshot&&t.threats!=null&&t.threats>0)
 if(threats.length)items.push({kind:'军情',body:threats.slice(0,3).map(x=>x.name+' 周围有 '+x.threats+' 处威胁').join('、')+'。'})
 return items
}
