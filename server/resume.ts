import {createHash} from 'node:crypto'
import type {Campaign,SaveRow} from '../shared/model.ts'

type FileHeader={turn:number,faction:string,digest:string,multi:boolean}
export type BriefBook=Pick<Campaign,'id'|'turn'|'faction'|'gold'|'encounters'>
export type ResumeContext={campaign:Campaign,bookmark:(token:string)=>BriefBook|undefined}
export function checkFile(c:Pick<Campaign,'id'|'turn'>,key:string,hash:string){
 return createHash('sha256').update(JSON.stringify(['continue-1',c.id,c.turn,key,hash])).digest('hex')
}
// A live book retains the filename and marker it was initially loaded from.
// Never infer subsequent saves by these fields, treasury, faction or turn alone.
export function classify(c:Campaign,f:FileHeader,book?:BriefBook):SaveRow['resume']{
 if(c.multi||c.warning||f.multi||c.faction!==f.faction||c.turn!==f.turn||!f.digest)return
 if(c.source==='save')return c.digest===f.digest?'snapshot':'similar'
 if(c.source!=='live')return
 return book&&book.id===c.id&&book.faction===c.faction&&book.turn===c.turn?'bookmark':'similar'
}
export function eligible(r:Pick<SaveRow,'location'|'file'>){
 return r.location==='本地'&&r.file.endsWith('.save')
}
export function prioritize(rows:SaveRow[]){
 const rank=(x:SaveRow)=>x.resume==='snapshot'||x.resume==='bookmark'?0:x.resume==='similar'?1:2
 return rows.sort((a,b)=>rank(a)-rank(b))
}
