import type {Live} from './model.ts'
export type Dot={
 key:string,x:number,z:number,men?:number,kills?:number,
 held?:boolean,moving?:boolean,routing?:boolean,melee?:boolean
}
export type Sample={at:number,seq:number,phase:string,speed?:number,step?:string,allies:Dot[],enemies?:Dot[],names:Record<string,string>}
export type Track={frames:Sample[],capped?:boolean,omitted?:number}
export function snapshot(l:Live):Sample{
 const b=l.battle,names:Record<string,string>={}
 const allies=l.units.flatMap(u=>{
   if(u.x==null||u.z==null)return []
   names[u.key]=u.name.replace(/ · [0-9]+ 人$/,'')
   return [{key:u.key,x:u.x,z:u.z,men:u.men,kills:u.kills,held:u.leased||undefined,moving:u.moving||undefined,routing:u.routing||undefined,melee:u.melee||undefined}]
 })
 const enemies=b?.enemies?.map(e=>{
   names[e.key]=e.name
   return {key:e.key,x:e.x,z:e.z,men:e.men,moving:e.moving||undefined,routing:e.routing||undefined,melee:e.melee||undefined}
 })
 return {at:l.at,seq:l.seq,phase:b?.phase||'unknown',step:b?.step,speed:b?.speed,allies,enemies,names}
}
export function elapsed(ms:number){
 const s=Math.max(0,Math.round(ms/1000))
 return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')
}
export function series(s:Sample){
 return {men:s.allies.length&&s.allies.every(a=>a.men!=null)?s.allies.reduce((n,a)=>n+a.men!,0):null,
   sight:s.enemies?.length,held:s.allies.filter(a=>a.held).length,moving:s.allies.filter(a=>a.moving).length}
}
