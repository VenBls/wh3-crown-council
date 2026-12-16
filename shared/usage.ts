import type {Room} from './model.ts'
export type TextChannel='codex'|'compatible'|'openai'
export type TokenUse={input:number,output:number,total:number,cached?:number,reasoning?:number}
export type ModelCall={channel:TextChannel,kind:'joint'|'single'|'seat'|'repair'|'staff',seats:number,ms:number,tokens?:TokenUse}
export function roomUsage(room:Room,turn?:number){
 const calls=room.messages.flatMap(m=>turn!==undefined&&m.turn!==turn?[]:(m.calls||[]).map(x=>({...x,at:m.at,turn:m.turn,by:m.name||m.title||'议员'})))
 const known=calls.flatMap(c=>c.tokens?[c.tokens]:[])
 const sum=(field:keyof TokenUse)=>known.reduce((n,u)=>n+(u[field]??0),0)
 return {calls,reported:known.length,missing:calls.length-known.length,
   input:sum('input'),output:sum('output'),total:sum('total'),
   cached:known.some(t=>t.cached!=null)?sum('cached'):undefined,
   reasoning:known.some(t=>t.reasoning!=null)?sum('reasoning'):undefined}
}
