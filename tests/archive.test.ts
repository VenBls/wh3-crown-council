import assert from 'node:assert/strict'
import {test,type TestContext} from 'node:test'
import path from 'node:path'
import {createHash,randomUUID} from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import {DatabaseSync} from 'node:sqlite'
import {deflateRawSync} from 'node:zlib'
import {inspectArchive,restoreArchive,backupArchive,available} from '../tools/archive.ts'

function fixture(t:TestContext){
 const area=fs.mkdtempDisposableSync(path.join(os.tmpdir(),'crown-copy-'))
 const base=area.path
 const home=path.join(base,'来源'),dir=path.join(home,'council'),dest=path.join(base,'新 伴侣')
 const file=path.join(base,'私人 档案.ccarchive')
 const id=randomUUID(),marker='ccsave200-1-1'
 const picture=Buffer.from('private portrait'),key=createHash('sha256').update(picture).digest('hex')
 fs.mkdirSync(path.join(dir,'portraits'),{recursive:true})
 fs.writeFileSync(path.join(dir,'portraits',key),picture)
 fs.writeFileSync(path.join(dir,'service-37831.json'),'omit-service-control')
 fs.writeFileSync(path.join(dir,'service.log'),'omit-log-lines')
 fs.writeFileSync(path.join(dir,'campaign.save'),'omit-save-file')
 fs.mkdirSync(path.join(home,'folios'))
 const db=new DatabaseSync(path.join(dir,'council.sqlite'))
 t.after(()=>{db.close();area.remove()})
 db.exec('PRAGMA journal_mode=WAL; CREATE TABLE records(key TEXT PRIMARY KEY,value TEXT); CREATE TABLE tracks(book TEXT, seq INTEGER, at INTEGER, stage TEXT, sample BLOB)')
 const put=(k:string,v:unknown)=>db.prepare('INSERT INTO records VALUES (?,?)').run(k,JSON.stringify(v))
 const book={id,source:'live',name:'家乡',turn:2,session:'200',orders:['sent','pending','passed','confirmed'].map(status=>({status,session:'200',steward:'omit-grant',deadline:1})),roles:[{name:'书记',portrait:key}],rooms:[{mode:'private',messages:[{body:'保留本席意见'}]}]}
 const indexed=[{id,source:'live',name:'家乡',turn:2,session:'200'}]
 put('index',indexed);put('c:'+id,book);put('last',id);put('v2-ledger',true);put('prefs',{baseURL:'omit-provider'})
 put('waiting:'+id,true);put('templates',book.roles);put('bookmark:'+marker,book)
 const sample=deflateRawSync(JSON.stringify({at:20,seq:2,phase:'done'}))
 db.prepare('INSERT INTO tracks VALUES(?,?,?,?,?)').run(id,2,20,'done',sample)
 const folio=marker+'.json'
 fs.writeFileSync(path.join(home,'folios',folio),JSON.stringify({format:1,digest:'a'.repeat(64),token:marker,book,battles:[]}))
 return {home,file,dest,dir,id,key,folio,db,book,sample,picture,base}
}

test('导入在新目录重建会场、头像、书签和战斗帧。旧授权、密钥与待办停用',t=>{
 const f=fixture(t)
 const a=backupArchive(f.home,f.file)
 assert.equal(a.books,1);assert.equal(a.portraits,1);assert.equal(a.folios,1);assert.equal(a.markers,1);assert.equal(a.frames,1)
 assert.deepEqual(inspectArchive(f.file),a)
 assert.doesNotMatch(fs.readFileSync(f.file,'utf8'),/omit-/)
 assert(available(f.dest))
 assert.deepEqual(restoreArchive(f.dest,f.file,a.digest),a)
 assert(!available(f.dest))
 const copy=new DatabaseSync(path.join(f.dest,'council','council.sqlite'),{readOnly:true})
 try{
    const get=(k:string)=>JSON.parse(String(copy.prepare('SELECT value FROM records WHERE key=?').get(k)?.value??'null'))
    const book=get('c:'+f.id)
    assert.equal(book.session,undefined)
    assert.equal(get('index')[0].session,undefined)
    assert.equal(get('last'),f.id)
    assert.deepEqual(book.rooms,f.book.rooms)
    assert.deepEqual(book.orders.map((o:{status:string})=>o.status),['failed','failed','failed','confirmed'])
    assert.equal(get('prefs'),null);assert.equal(get('waiting:'+f.id),null)
    assert.deepEqual(get('templates'),f.book.roles)
    assert.deepEqual(Buffer.from(copy.prepare('SELECT sample FROM tracks').get()?.sample as Uint8Array),f.sample)
    const old=JSON.parse(String(f.db.prepare('SELECT value FROM records WHERE key=?').get('c:'+f.id)?.value))
    assert.deepEqual(old,f.book)
 }finally{copy.close()}
 assert.deepEqual(fs.readFileSync(path.join(f.dest,'council','portraits',f.key)),f.picture)
 const folio=JSON.parse(fs.readFileSync(path.join(f.dest,'folios',f.folio),'utf8'))
 assert.equal(folio.book.session,'200');assert.equal(folio.book.orders[0].status,'failed')
 assert.throws(()=>restoreArchive(f.dest,f.file,a.digest),/已有档案/)
})

test('导入和备份均拒绝覆盖已有资料，变动或残缺的文件不创建数据库',t=>{
 const f=fixture(t),a=backupArchive(f.home,f.file)
 assert.throws(()=>backupArchive(f.home,f.file),/已存在/)
 assert.throws(()=>restoreArchive(f.home,f.file,a.digest),/已有档案/)
 assert.throws(()=>restoreArchive(f.dest,f.file,'0'.repeat(64)),/校验失败/)
 const data=fs.readFileSync(f.file)
 data[data.length-1]^=1;fs.writeFileSync(f.file,data)
 assert.throws(()=>restoreArchive(f.dest,f.file,a.digest),/校验失败/)
 fs.truncateSync(f.file,13)
 assert.throws(()=>restoreArchive(f.dest,f.file,a.digest))
 assert(!fs.existsSync(f.dest))
 assert.equal(f.db.prepare('SELECT count(*) AS n FROM tracks').get()?.n,1)
})

test('只接受内置文件名和有效头像摘要，不能以改写归档清单改变还原位置',t=>{
 const f=fixture(t)
 fs.writeFileSync(path.join(f.dir,'portraits',f.key),'changed')
 assert.throws(()=>backupArchive(f.home,f.file))
 assert(!fs.existsSync(f.file))
 fs.writeFileSync(path.join(f.dir,'portraits',f.key),f.picture)
 backupArchive(f.home,f.file)
 const buf=fs.readFileSync(f.file),head=buf.subarray(0,-32)
 const pos=head.indexOf('["portrait","')
 assert(pos>0);head.write('../outside',pos+'["portrait","'.length)
 const digest=createHash('sha256').update(head).digest()
 fs.writeFileSync(f.file,Buffer.concat([head,digest]))
 assert.throws(()=>restoreArchive(f.dest,f.file,digest.toString('hex')))
 assert(!fs.existsSync(f.dest))
})
