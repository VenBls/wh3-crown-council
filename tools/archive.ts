// Local data transfer only. This module has no HTTP routes and never reads a
// game directory. Logical SQLite rows include committed WAL data, not unused
// pages, credentials, provider settings, pending-service keys or diagnostic logs.
import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import {fileURLToPath} from 'node:url'
import {inflateRawSync} from 'node:zlib'
import type {Campaign,Summary} from '../shared/model.ts'

const signature=Buffer.from('CrownCouncil.Archive.1\n')
const maxItem=64*1024*1024,maxFile=8*1024*1024*1024
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/
const marker=/^ccsave\d{1,15}-\d{1,12}-\d{1,12}$/
const picture=/^[a-f0-9]{64}$/
function folio(k:string){
 return (k.endsWith('.json')&&marker.test(k.slice(0,-5)))||(k.endsWith('.track')&&uuid.test(k.slice(0,-6)))
}
function row(k:string){
 return ['index','last','templates','v2-ledger'].includes(k)||k.startsWith('c:')&&uuid.test(k.slice(2))||k.startsWith('bookmark:')&&marker.test(k.slice(9))
}
function requireOk(value:unknown,why='档案内容不符合当前格式，请换用原始备份。'):asserts value{
 if(!value)throw Error(why)
}
function folder(dir:string){
 const st=fs.lstatSync(dir)
 requireOk(st.isDirectory()&&!st.isSymbolicLink(),'档案目录含有链接，已停止。')
}
function regular(file:string,limit=maxItem){
 const s=fs.lstatSync(file)
 requireOk(s.isFile()&&s.size>0&&s.size<=limit,'文件为空、过大或不是普通文件。')
 return s.size
}
function target(file:string){
 requireOk(path.isAbsolute(file)&&file.toLowerCase().endsWith('.ccarchive')&&!/[\r\n\0]/.test(file)&&!file.slice(path.parse(file).root.length).includes(':'),'请使用完整的 .ccarchive 文件路径。')
 if(process.platform==='win32')requireOk(/^[a-zA-Z]:[\\/]/.test(file),'请选择本机磁盘。')
}
function readAll(fd:number,n:number){
 const buf=Buffer.allocUnsafe(n)
 let p=0
 while(p<n){
   const got=fs.readSync(fd,buf,p,n-p,null)
   requireOk(got,'文件不完整或已变更。')
   p+=got
 }
 return buf
}
function writeAll(fd:number,data:Buffer){
 let i=0
 while(i<data.length){
   const n=fs.writeSync(fd,data,i,data.length-i)
   requireOk(n,'未能写入档案，请检查磁盘空间。')
   i+=n
 }
}
function safeBook(c:Campaign,disconnect:boolean){
 requireOk(c&&uuid.test(c.id)&&Array.isArray(c.orders)&&Array.isArray(c.roles)&&Array.isArray(c.rooms)&&
   c.rooms.every(r=>r&&Array.isArray(r.messages))&&['demo','save','live','encounter','manual'].includes(c.source))
 if(disconnect)delete c.session
 for(const o of c.orders){
   requireOk(o&&typeof o==='object')
   if(['pending','passed','sent'].includes(o.status)){
      o.status='failed'
      o.result='此指令在迁移时停用。请先核对游戏进度，再按当前情况重新拟案。'
   }
   delete o.steward;delete o.deadline;delete o.session
 }
 return c
}
function cleanRow(key:string,data:Buffer){
 const obj=JSON.parse(data.toString())
 if(key.startsWith('c:')||key.startsWith('bookmark:')){
   const c=safeBook(obj,true)
   if(key.startsWith('c:'))requireOk(c.id===key.slice(2))
 }else if(key==='index'){
   requireOk(Array.isArray(obj)&&obj.length&&obj.every(s=>s&&uuid.test(s.id)))
   for(const item of obj)delete item.session
 }else if(key==='last')requireOk(typeof obj==='string'&&uuid.test(obj))
 else if(key==='v2-ledger')requireOk(obj===true)
 else if(key==='templates')requireOk(Array.isArray(obj))
 return obj
}
function cleanFolio(name:string,buf:Buffer){
 if(name.endsWith('.track'))return buf
 const f=JSON.parse(buf.toString())
 requireOk(f?.format===1&&f.token+'.json'===name&&picture.test(f.digest)&&Array.isArray(f.battles))
 // The saved session in the folio identifies the historical save marker.
 // The service never restores it as the current live campaign session.
 safeBook(f.book,false)
 for(const report of f.battles)safeBook(report,true)
 return Buffer.from(JSON.stringify(f))
}
type Sink={record:(key:string,value:string)=>void,sample:(id:string,seq:number,at:number,stage:string,sample:Buffer)=>void,file:(kind:'portrait'|'folio',name:string,data:Buffer)=>void}
export type Inventory={created:number,books:number,markers:number,frames:number,portraits:number,folios:number,digest:string}
export function inspectArchive(file:string,expected?:string,sink?:Sink):Inventory{
 target(file)
 const length=regular(file,maxFile)
 const fd=fs.openSync(file,'r')
 const hash=createHash('sha256'),keys=new Set<string>(),ids=new Set<string>(),samples=new Map<string,number>()
 const stats:Inventory={created:0,books:0,markers:0,frames:0,portraits:0,folios:0,digest:''}
 let left=length-32,last='',index:Summary[]=[]
 function read(len:number){
    requireOk(len>0&&Number.isSafeInteger(len)&&len<=maxItem&&len<=left,'档案不完整或超过单项上限。')
    const b=readAll(fd,len);left-=len;hash.update(b);return b
 }
 try{
    requireOk(read(signature.length).equals(signature),'请选择本工具生成的档案。')
    while(left>0){
       const info=JSON.parse(read(read(2).readUInt16LE()).toString())
       requireOk(Array.isArray(info)&&info.length===3)
       const [kind,k,n]=info
       requireOk(typeof k==='string'&&k.length<=256&&typeof kind==='string'&&['meta','record','sample','portrait','folio'].includes(kind))
       if(kind!=='sample'){
          requireOk(keys.size<250000&&!keys.has(kind+':'+k))
          keys.add(kind+':'+k)
       }
       const b=read(n)
       if(kind==='meta'){
          requireOk(k==='created')
          stats.created=JSON.parse(b.toString())
          requireOk(Number.isSafeInteger(stats.created)&&stats.created>0&&stats.created<8640000000000000)
       }else if(kind==='record'){
          requireOk(row(k))
          const value=cleanRow(k,b)
          if(k==='index')index=value
          if(k==='last')last=value
          if(k.startsWith('c:')){ids.add(k.slice(2));stats.books++}
          if(k.startsWith('bookmark:'))stats.markers++
          sink?.record(k,JSON.stringify(value))
       }else if(kind==='sample'){
          requireOk(uuid.test(k)&&ids.has(k)&&b.length<100000)
          const [seq,at,stage,encoded]=JSON.parse(b.toString())
          const prev=samples.get(k)??-1
          requireOk(Number.isSafeInteger(seq)&&seq>prev&&Number.isSafeInteger(at)&&typeof stage==='string'&&stage.length<=256&&typeof encoded==='string')
          const payload=Buffer.from(encoded,'base64')
          const data=JSON.parse(inflateRawSync(payload,{maxOutputLength:256*1024}).toString())
          requireOk(data.seq===seq&&data.at===at)
          samples.set(k,seq)
          sink?.sample(k,seq,at,stage,payload);stats.frames++
       }else if(kind==='portrait'){
          requireOk(picture.test(k)&&createHash('sha256').update(b).digest('hex')===k)
          sink?.file('portrait',k,b);stats.portraits++
       }else{
          requireOk(folio(k))
          const bytes=cleanFolio(k,b)
          sink?.file('folio',k,bytes);stats.folios++
       }
    }
    const digest=hash.digest()
    stats.digest=digest.toString('hex')
    requireOk(readAll(fd,32).equals(digest)&&(!expected||expected===stats.digest),'档案校验失败，文件可能已被改动。')
    requireOk(stats.created&&ids.size&&index.length===ids.size&&new Set(index.map(s=>s.id)).size===ids.size&&index.every(s=>ids.has(s.id))&&(!last||ids.has(last)))
    return stats
 }finally{fs.closeSync(fd)}
}

export function backupArchive(root:string,file:string){
 target(file)
 const store=path.join(root,'council'),source=path.join(store,'council.sqlite')
 requireOk(fs.existsSync(source),'此目录还没有议会档案。请先打开议会。')
 folder(root);folder(store);regular(source,maxFile)
 folder(path.dirname(file))
 requireOk(!fs.existsSync(file),'同名备份已存在，请换一个文件名。')
 const db=new DatabaseSync(source,{readOnly:true})
 const h=createHash('sha256')
 let fd:number|undefined,created=false
 try{
   db.exec('PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=3000; BEGIN')
   fd=fs.openSync(file,'wx',0o600)
   created=true
   const write=(b:Buffer)=>{writeAll(fd!,b);h.update(b)}
   const part=(kind:string,k:string,b:Buffer)=>{
     const text=Buffer.from(JSON.stringify([kind,k,b.length]))
     const len=Buffer.alloc(2);len.writeUInt16LE(text.length)
     requireOk(b.length>0&&b.length<=maxItem)
     write(len);write(text);write(b)
   }
   write(signature)
   part('meta','created',Buffer.from(String(Date.now())))
   for(const r of db.prepare('SELECT key,value FROM records ORDER BY key').iterate()){
      const key=String(r.key)
      if(row(key))part('record',key,Buffer.from(JSON.stringify(cleanRow(key,Buffer.from(String(r.value))))))
   }
   for(const r of db.prepare('SELECT book,seq,at,stage,sample FROM tracks ORDER BY book,seq').iterate()){
      part('sample',String(r.book),Buffer.from(JSON.stringify([r.seq,r.at,r.stage,Buffer.from(r.sample as Uint8Array).toString('base64')])))
   }
   db.exec('COMMIT')
   for(const kind of ['portrait','folio']){
      const dir=kind==='portrait'?path.join(store,'portraits'):path.join(root,'folios')
      if(!fs.existsSync(dir))continue
      folder(dir)
      for(const name of fs.readdirSync(dir)){
         if(kind==='portrait'?!picture.test(name):!folio(name))continue
         const f=path.join(dir,name);regular(f)
         const data=fs.readFileSync(f)
         part(kind,name,kind==='portrait'?data:cleanFolio(name,data))
      }
   }
   const digest=h.digest()
   writeAll(fd,digest);fs.fsyncSync(fd);fs.closeSync(fd);fd=undefined
   return inspectArchive(file,digest.toString('hex'))
 }catch(e){
   if(fd!==undefined)fs.closeSync(fd)
   if(created&&fs.existsSync(file))fs.unlinkSync(file)
   throw e
 }finally{db.close()}
}
export function available(root:string){
 if(!fs.existsSync(root))return true
 folder(root)
 return !['council','folios'].some(k=>fs.existsSync(path.join(root,k)))
}
export function restoreArchive(root:string,file:string,digest:string){
 requireOk(picture.test(digest),'请先检查档案。')
 const unused=()=>requireOk(available(root),'已有档案，未做覆盖。请在新解压的伴侣目录中导入，再首次打开议会。')
 unused()
 inspectArchive(file,digest)
 fs.mkdirSync(root,{recursive:true})
 folder(root)
 const stage=fs.mkdtempSync(path.join(root,'transfer-'))
 const council=path.join(stage,'council'),folios=path.join(stage,'folios'),dbFile=path.join(council,'council.sqlite')
 const dest=path.join(root,'council'),destFolios=path.join(root,'folios')
 const created:string[]=[]
 let placed=false,committed=false
 try{
   const portraits=path.join(council,'portraits')
   fs.mkdirSync(portraits,{recursive:true})
   fs.mkdirSync(folios)
   const db=new DatabaseSync(dbFile)
   let stats:Inventory
   try{
      db.exec('PRAGMA journal_mode=DELETE; BEGIN IMMEDIATE; CREATE TABLE records(key TEXT PRIMARY KEY, value TEXT NOT NULL); CREATE TABLE tracks (book TEXT NOT NULL, seq INTEGER NOT NULL, at INTEGER NOT NULL, stage TEXT NOT NULL, sample BLOB NOT NULL, PRIMARY KEY (book,seq)) WITHOUT ROWID')
      const record=db.prepare('INSERT INTO records VALUES (?,?)'),frame=db.prepare('INSERT INTO tracks VALUES (?,?,?,?,?)')
      stats=inspectArchive(file,digest,{
         record:(k,v)=>record.run(k,v),
         sample:(k,seq,at,state,buf)=>frame.run(k,seq,at,state,buf),
         file:(kind,name,b)=>{
            const f=path.join(kind==='portrait'?portraits:folios,name)
            fs.writeFileSync(f,b,{flag:'wx',mode:0o600})
            created.push(f)
         }
      })
      db.exec('COMMIT')
      requireOk(db.prepare('PRAGMA quick_check').get()?.quick_check==='ok','还原后的数据库未通过完整性检查。')
   }finally{db.close()}
   unused()
   if(stats.folios){
      fs.renameSync(folios,destFolios)
      placed=true
   }
   // The database becomes visible last, and is never moved over an existing profile.
   requireOk(!fs.existsSync(dest),'目标目录已经被使用，请重新选择空白伴侣。')
   fs.renameSync(council,dest)
   committed=true
   return stats
 }finally{
   if(!committed&&placed&&!fs.existsSync(folios))fs.renameSync(destFolios,folios)
   // Only remove our own incomplete files, never a user-supplied subtree.
   if(!committed)for(const f of [...created,dbFile,dbFile+'-journal']){
      try{if(fs.lstatSync(f).isFile())fs.unlinkSync(f)}catch{}
   }
   for(const d of [path.join(council,'portraits'),council,folios,stage]){
      try{fs.rmdirSync(d)}catch{}
   }
 }
}
function summary(x:Inventory){
 return x.books+' 份记录、'+x.markers+' 个书签、'+x.frames+' 帧战斗轨迹、'+x.portraits+' 张自定义头像、'+x.folios+' 个卷宗文件。'
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
   const root=path.resolve(import.meta.dirname,'..','.local')
   const file=process.env.COUNCIL_ARCHIVE||''
   const action=process.argv[2]
   if(action==='--backup'){
      const x=backupArchive(root,file)
      console.log('已备份并校验。'+summary(x)+'\n含私人对话，不含游戏原始存档及模型配置，请妥善保管。')
   }else if(action==='--check'){
      const x=inspectArchive(file)
      console.log(x.digest+'\n'+(available(root)?'empty':'used')+'\n'+new Date(x.created).toLocaleString('zh-CN')+'　'+summary(x))
   }else if(action==='--restore'){
      const x=restoreArchive(root,file,process.argv[3]||'')
      console.log('已导入。'+summary(x)+'\n未恢复旧的执行授权。请在游戏中确认进度，再重新交办。')
   }else throw Error('请选择备份或迁移。')
 }catch(e){
    console.error(e instanceof SyntaxError?'备份数据格式错误，未导入。':e instanceof Error?e.message:'档案操作失败。')
    process.exitCode=1
 }
}
