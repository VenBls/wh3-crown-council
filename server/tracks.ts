import {deflateRawSync,inflateRawSync} from 'node:zlib'
import type {DatabaseSync} from 'node:sqlite'
import type {Campaign,Live} from '../shared/model.ts'
import {snapshot,type Sample,type Track} from '../shared/tracks.ts'

// Independent rows keep large matches out of normal chat, polling and model
// payloads. Frames are actual observations. A missing contact stays missing.
const limit=2000
const stop=60*1024
export function makeRecorder(db:DatabaseSync,readOnly=false){
 if(!readOnly)db.exec('CREATE TABLE IF NOT EXISTS tracks (book TEXT NOT NULL, seq INTEGER NOT NULL, at INTEGER NOT NULL, stage TEXT NOT NULL, sample BLOB NOT NULL, PRIMARY KEY (book, seq)) WITHOUT ROWID')
 const insert=readOnly?null:db.prepare('INSERT OR IGNORE INTO tracks VALUES (?,?,?,?,?)')
 const head=db.prepare('SELECT seq,at,stage FROM tracks WHERE book=? ORDER BY seq DESC LIMIT 1')
 const count=db.prepare('SELECT COUNT(*) AS total FROM tracks WHERE book=?')
 const frames=db.prepare('SELECT sample FROM tracks WHERE book=? ORDER BY seq LIMIT ?')
 let last:{id:string,at:number,stage:string,seq:number,total:number}|undefined
 const has=(id:string)=>!!head.get(id)
 function put(id:string,r:Sample){
    const stage=[r.phase,r.step||'',r.speed===0?'paused':'live'].join('/')
    if(last?.id!==id){
      const saved=head.get(id)
      last={id,at:Number(saved?.at||0),stage:String(saved?.stage||''),seq:Number(saved?.seq??-1),total:Number(count.get(id)?.total||0)}
    }
    if(last.seq>=r.seq||last.at>r.at||last.total>=limit)return false
    if(last.stage===stage&&(r.at-last.at<4000||r.speed===0||r.phase==='done'||r.step==='finish'))return false
    if(last.total>=limit-2&&!['finish','return'].includes(r.step||'')&&r.phase!=='done')return false
    const buf=deflateRawSync(JSON.stringify(r),{level:2})
    if(buf.length>stop)return false
    if(!insert?.run(id,r.seq,r.at,stage,buf).changes)return false
    last={id,at:r.at,seq:r.seq,stage,total:last.total+1}
    return true
 }
 function record(c:Campaign,l:Live){
   if(c.source!=='encounter'||!c.session||c.session!==l.session||l.kind!=='battle'||l.unlinked||c.multi||c.depth==='off'||!l.battle||!l.units.length)return
   if(last?.id===c.id&&last.seq>=l.seq)return
   put(c.id,snapshot(l))
 }
 function get(id:string):Track{
    const out:Sample[]=[]
    let omitted=0
    for(const row of frames.iterate(id,limit)){
      try{
        out.push(JSON.parse(inflateRawSync(row.sample as Uint8Array,{maxOutputLength:256*1024}).toString()))
      }catch{omitted++}
    }
    return {frames:out,capped:out.length+omitted>=limit-2,omitted}
 }
 return {put,record,has,get}
}
