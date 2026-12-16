import type {BattleInfo,Unit,Draft} from '../shared/model.ts'
export const advanced=(type:string)=>['move','patrol','engage'].includes(type)
type Observed={battle?:BattleInfo,units:Unit[]}
export function requireFullLease(view:Observed,keys:string[]){
 const groups=new Set(view.units.filter(u=>keys.includes(u.key)&&u.leased&&u.leaseKey).map(u=>u.leaseKey))
 if(view.units.some(u=>u.leased&&u.leaseKey&&groups.has(u.leaseKey)&&!keys.includes(u.key)))throw Error('这些部队正在执行同一份委任，请整组收回')
}
export function validateMission(view:Observed,d:Draft){
 if(!advanced(d.type))return
 const b=view.battle
 if(!b?.version||b.version<4||b.phase!=='conflict')throw Error('机动和接敌需要新版游戏接口，并进入交战阶段')
 if(!d.enable||!d.units.length||new Set(d.units).size!==d.units.length||d.units.some(k=>!view.units.some(u=>u.key===k&&u.active&&u.leased===false&&!u.auto&&!u.script&&!u.routing)))throw Error('部队不可用、已被接管或正在溃逃')
 if(d.type==='engage'){
   if(!/^\d+$/.test(d.target)||!b.enemies?.some(e=>e.key===d.target&&e.valid))throw Error('目标已不可见或不可接敌，请按最新视野重选')
   return
 }
 const points=d.target.split(',')
 if(points.length!==(d.type==='move'?2:4)||points.some(s=>! /^-?\d{1,4}$/.test(s)||Math.abs(Number(s))>8192))throw Error('战场坐标无效')
 const [x,z,a,y]=points.map(Number)
 if(d.type==='patrol'&&Math.hypot(a-x,y-z)<50)throw Error('两处巡逻点至少相隔 50 个地图单位')
}

