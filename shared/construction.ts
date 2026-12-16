import type {Project,Town} from './model.ts'

export function projectUnits(p:Project){
 return [p.key,String(p.slot),String(p.turns),...(p.development?[String(p.development)]:[])]
}
export const quoteText=(p:Project)=>p.cost+' 金币'+(p.development?' + '+p.development+' 行省人口盈余':'')+' · '+p.turns+' 回合'
export function validCost(t:Town,p:Project){
 const d=p.development??0
 return [p.cost,p.slot,p.turns,d].every(Number.isSafeInteger)&&p.cost>0&&p.slot>=0&&p.slot<40&&p.turns>=1&&
  (d===0||d>0&&d<=10&&p.slot===0&&Number.isSafeInteger(t.surplus)&&t.surplus!>=d)
}
export function projectFor(t:Town,units:string[],cost:number){
 const quotes=t.projects?.filter(p=>p.key===units[0]&&String(p.slot)===units[1])
 if(quotes?.length!==1||t.siege||t.snapshot)return
 const p=quotes[0],fields=projectUnits(p)
 if(validCost(t,p)&&p.cost===cost&&fields.length===units.length&&fields.every((x,i)=>x===units[i]))return p
}
