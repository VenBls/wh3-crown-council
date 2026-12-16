import fs from 'node:fs'
import path from 'node:path'
import {zstdDecompressSync} from 'node:zlib'

// Only validated, versioned PFH5 records from the local installation.
export function records<T>(buf:Buffer,version:number,format:string,unpack:(row:(string|boolean|number)[])=>[string,T]|undefined){
 const entries=new Map<string,T>()
 if(buf.length<83||buf.readUInt32LE(0)!==0xfffcfefd||buf.readUInt16LE(4)!==36||
    (version===0?buf[78]!==1:buf.length<91||buf.readUInt32LE(78)!==0xfffefdfc||buf.readUInt32LE(82)!==version||buf[86]!==1))return entries
 let at=version===0?83:91
 const count=buf.readUInt32LE(at-4)
 if(count<1||count>50000)return entries
 const flag=()=>{
   const v=buf[at++]
   if(v!==0&&v!==1)throw Error('游戏表布尔字段异常')
   return v===1
 }
 function name(){
   const size=buf.readUInt16LE(at)
   at+=2
   if(at+size>buf.length)throw Error('游戏表字段越界')
   const raw=buf.toString('utf8',at,at+size);at+=size;return raw
 }
 // s = string, ? = optional string, b = boolean, i/f = four bytes.
 function field(type:string){
   if(type==='b')return flag()
   if(type==='?')return flag()?name():''
   if(type==='s')return name()
   const value=type==='f'?buf.readFloatLE(at):buf.readInt32LE(at);at+=4
   return value
 }
 try{
   for(let i=0;i<count;i++){
     const entry=unpack(Array.from(format,field))
     if(!entry)continue
     const [key,value]=entry
     if(entries.has(key))return new Map<string,T>()
     entries.set(key,value)
   }
   if(at===buf.length)return entries
 }catch{/* Treat incomplete or overridden records as unknown. */}
 return new Map<string,T>()
}

export function readTables(gameDir:string,keys:string[],extra?:RegExp){
 const tables=new Map<string,Buffer>()
 const fd=fs.openSync(path.join(gameDir,'data','db.pack'),'r')
 try{
   const block=(position:number,size:number)=>{
      if(!Number.isSafeInteger(size)||size<1||size>32*1024*1024)throw Error('游戏表大小异常')
      const buf=Buffer.alloc(size)
      if(fs.readSync(fd,buf,0,size,position)!==size)throw Error('游戏表不完整')
      return buf
   }
   const hdr=block(0,28)
   if(hdr.toString('ascii',0,4)!=='PFH5')return
   const start=28+hdr.readUInt32LE(12),idx=block(start,hdr.readUInt32LE(20))
   let i=0,offset=start+idx.length
   for(let n=0;n<hdr.readUInt32LE(16);n++){
       const size=idx.readUInt32LE(i),end=idx.indexOf(0,i+5)
       if(end<0)return
       const name=idx.toString('utf8',i+5,end).replaceAll('\\','/')
       const key=/^db\/([a-z0-9_]+)_tables\/data__$/.exec(name)?.[1]
       if(key&&(keys.includes(key)||extra?.test(key))){
          if(tables.has(key))throw Error('重复游戏表')
          const raw=block(offset,size)
          const buf=idx[i+4]?zstdDecompressSync(raw.subarray(4),{maxOutputLength:8*1024*1024}):raw
          tables.set(key,buf)
       }
       i=end+1;offset+=size
   }
   return tables
 }finally{fs.closeSync(fd)}
}
