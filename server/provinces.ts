import type {Campaign,Live,Order,Town} from '../shared/model.ts'

// All towns in a province repeat a single setting. Compare complete, coherent
// pairs of observations only. Never infer a repeal from an empty or stale row.
const provinces=(towns:Town[])=>{
 const groups=new Map<string,Town[]>()
 for(const t of towns){
   if(!t.province)continue
   const rows=groups.get(t.province)||[]
   rows.push(t)
   groups.set(t.province,rows)
 }
 return groups
}

export function provinceChanges(c:Campaign,l:Live){
 if(!l.active||c.source!=='live'||c.multi||l.kind!=='campaign'||!c.session||c.session!==l.session||
    c.faction!==l.faction||c.turn>l.turn)return false
 const previous=provinces(c.towns)
 const events=c.events??=[]
 const before=events.length
 for(const [province,group] of provinces(l.towns)){
   const prior=previous.get(province)
   if(!prior||prior.length!==group.length||prior.some(t=>t.snapshot)||group.some(t=>t.snapshot))continue
   const keys=new Set(group.map(t=>t.key))
   if(keys.size!==group.length||prior.some(t=>!keys.has(t.key)))continue
   const was=prior[0],now=group[0]
   const log=(kind:'selected'|'active'|'tax'|'manage',title:string,body:string,check?:(o:Order)=>boolean)=>{
     const ref=[l.session,'province',l.seq,group.map(t=>t.key).sort()[0],kind].join('/')
     if(events.some(e=>e.ref===ref))return
     const receipt=check&&c.orders.find(o=>o.session===l.session&&o.turn===l.turn&&keys.has(o.target)&&
       (o.status==='sent'||o.status==='confirmed')&&check(o)&&!events.some(e=>e.orderRef===o.id))
     events.push({turn:l.turn,kind:'政令',ref,orderRef:receipt?.id,title:province+' · '+title,body})
   }
   for(const action of ['tax','manage'] as const){
     const k=action==='tax'?'exempt':'managed'
     if(was[k]==null||now[k]==null||was[k]===now[k]||prior.some(t=>t[k]!==was[k])||group.some(t=>t[k]!==now[k]))continue
     const change=action==='tax'?(now.exempt?'免税':'恢复征税'):(now.managed?'开启自动建设':'关闭自动建设')
     log(action,change,'游戏已确认该行省的设置变化。辖内我方城镇 '+group.length+' 座。',o=>o.type===action&&o.enable===now[k])
   }
   const coherent=(rows:Town[])=>rows.every(t=>t.full===true&&t.edictKey===rows[0].edictKey&&t.selectedEdictKey===rows[0].selectedEdictKey)
   if(!coherent(group)||!coherent(prior))continue
   const selected=now.selectedEdictKey
   const replaces=(title?:string)=>title?'取代「'+title+'」。':''
   const picked=(o:Order)=>o.type==='edict'&&o.units[1]===(was.edictKey||'-')&&o.units[2]===(was.selectedEdictKey||'-')
   if(now.edictKey&&now.edict&&now.edictKey!==was.edictKey){
     log('active','戒律生效 · '+now.edict,replaces(was.edict)+'已从行省的生效栏核实。',o=>picked(o)&&o.units[0]===now.edictKey)
   }
   if(selected&&now.selectedEdict&&selected!==was.selectedEdictKey&&selected!==now.edictKey){
     const priorChoice=was.selectedEdictKey!==now.edictKey?was.selectedEdict:undefined
     log('selected','已选戒律 · '+now.selectedEdict,replaces(priorChoice)+'游戏已选中，尚未在生效栏核实。',o=>picked(o)&&o.units[0]===selected)
   }
 }
 return events.length!==before
}
