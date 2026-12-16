import fs from 'node:fs'
import path from 'node:path'
import {gzipSync,gunzipSync} from 'node:zlib'
import type {Campaign} from '../shared/model.ts'
import type {Sample} from '../shared/tracks.ts'
import {z} from 'zod'

const safe=/^[a-f0-9-]{36}$/
const maxSize=32*1024**2
const id=z.string().regex(/^\d{1,16}$/)
const unit=z.object({
 key:id,x:z.number(),z:z.number(),men:z.number().optional(),kills:z.number().optional(),
 held:z.boolean().optional(),moving:z.boolean().optional(),routing:z.boolean().optional(),melee:z.boolean().optional()
})
const samples=z.array(z.object({
 at:z.number(),seq:z.int().nonnegative(),phase:z.string().max(36),speed:z.number().optional(),step:z.string().max(40).optional(),
 allies:z.array(unit).max(512),enemies:z.array(unit).max(512).optional(),names:z.record(id,z.string().max(256))
})).min(1).max(2000)
function ref(t:Campaign){
 if(!safe.test(t.id)||t.source!=='encounter'||t.multi||!t.report?.finished||!t.origin?.id)throw Error('仅支持已经结算的单人战斗')
 return [1,t.id,t.origin.id,t.faction,t.report.since,t.report.finished]
}
// One read-only sidecar per battle, even if several later turns reference
// the same engagement. There is no path from the web upload route here.
export function exportSamples(dir:string,t:Campaign,data:Sample[]){
 if(!data.length)return
 const header=ref(t)
 const payload=Buffer.from(JSON.stringify({header,frames:samples.parse(data)}))
 if(payload.length>maxSize)throw Error('战斗轨迹超过便携卷宗上限，原始记录留在本机')
 const file=path.join(dir,t.id+'.track')
 if(fs.existsSync(file)){
   if(!gunzipSync(fs.readFileSync(file),{maxOutputLength:maxSize}).equals(payload))throw Error('已有不同的同名战斗轨迹，已保留原件')
   return
 }
 fs.writeFileSync(file,gzipSync(payload),{flag:'wx'})
}
export function readSamples(dir:string,t:Campaign):Sample[]{
 try{
   const header=ref(t),file=path.join(dir,t.id+'.track'),stat=fs.lstatSync(file)
   if(!stat.isFile()||stat.size>maxSize)return []
   const p=JSON.parse(gunzipSync(fs.readFileSync(file),{maxOutputLength:maxSize}).toString())
   if(JSON.stringify(header)!==JSON.stringify(p.header))return []
   const rows=samples.parse(p.frames)
   if(rows.some((x,i)=>x.at<t.report!.since-1||x.at>t.report!.finished!+1||(i&&(x.seq<=rows[i-1].seq||x.at<rows[i-1].at))))return []
   return rows
 }catch{return []}
}
