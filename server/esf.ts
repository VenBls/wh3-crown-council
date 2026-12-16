// Read-only CA ESF cursor. Sizes are byte counts. Do not expand the whole campaign tree.
import {lzma} from '@napi-rs/lzma'
const sizes:Record<number,number>={1:1,2:1,3:2,4:4,5:8,6:1,7:2,8:4,9:8,10:4,11:8,12:8,13:12,14:4,15:4,16:2,18:0,19:0,20:0,21:0,22:1,23:2,24:3,25:0,26:1,27:2,28:3,29:0,33:4,35:1,36:2,37:4}
function check(ok:unknown):asserts ok {if(!ok)throw Error('存档结构不完整，或为暂不支持的 ESF 版本')}
export type Item={key:string,start:number,end:number,n?:number,v?:number|string,tag:number}
export function esf(b:Buffer){
  const magic=b.readUInt32LE(0),off=b.readUInt32LE(12)
  check((magic===0xabcb||magic===0xabca)&&off>20&&off<b.length)
  let p=off, total=0
  const u8=()=>b.readUInt8(p++),u16=()=>b.readUInt16LE((p+=2)-2),u32=()=>b.readUInt32LE((p+=4)-4)
  function variable(){let n=0;for(let j=0;j<6;j++){const c=u8();n=n*128+(c&127);if(c<128)return n}throw Error('非法 ESF 长度')}
  function str(n:number,wide=false){check(p+n<=b.length);const from=p;p+=n;return b.toString(wide?'utf16le':'utf8',from,p)}
  const names=Array.from({length:u16()},()=>str(u16()))
  const strings=[new Map<number,string>(),new Map<number,string>()]
  for(let t=0;t<2;t++){
    const count=u32();check(count<=1200000)
    for(let j=0;j<count;j++){let len=magic===0xabcb?u32():u16();let s=str(len*(2-t),t===0);strings[t].set(u32(),s)}
  }
  function parts(node:Item):Item[]{
    const result:Item[]=[]
    p=node.start
    while(p<node.end){
      check(++total<1500000 && result.length<150000)
      const h=p
      let key='',n:number|undefined,v:number|string|undefined,len:number,tag=0
      if(node.n!==undefined){len=variable();key='entry'}
      else if((tag=u8())&128){
        if(h===16||tag&32){key=names[u16()];u8()}else key=names[((tag&1)<<8)+u8()]
        check(key!==undefined)
        len=variable()
        if(tag&64){n=variable();check(n<=5000000)}
      }else if(tag&64)len=variable()
      else if(tag===38){let c=b.readUInt8(p);len=1+(c&&c%8===0?c:7);if(b[p+len]===156)len++}
      else {
        len=sizes[tag];check(len!==undefined)
        if(tag===14||tag===15)v=strings[tag-14].get(b.readUInt32LE(p))
        else if(len===0)v=Number(tag===21||tag===18)
        else if(len===3)v=tag===28?b.readIntBE(p,3):b.readUIntBE(p,3)
        else if(len<=4)v=[2,3,4,26,27].includes(tag)?b.readIntLE(p,len):b.readUIntLE(p,len)
      }
      check(p+len<=node.end)
      result.push({key,tag,start:p,end:p+len,n,v});p+=len
    }
    check(p===node.end && (node.n===undefined||result.length===node.n))
    return result
  }
  const root=parts({key:'',tag:0,start:16,end:off})[0];check(root?.key)
  const child=(node:Item|undefined,...path:string[])=>{for(const k of path)node=node&&parts(node).find(i=>i.key===k);return node}
  async function inner(){
    const data=child(root,'COMPRESSED_DATA')
    if(!data)return
    const raw=parts(data).find(x=>x.tag===70)
    const info=child(data,'COMPRESSED_DATA_INFO')
    check(raw&&info)
    const [size,props]=parts(info)
    check(typeof size.v==='number'&&size.v>16&&size.v<=256*1024*1024&&props.end-props.start===5&&b.readUInt32LE(props.start+1)<=64*1024*1024)
    const h=Buffer.alloc(13);b.copy(h,0,props.start,props.end);h.writeUInt32LE(size.v,5)
    const out=await lzma.decompress(Buffer.concat([h,b.subarray(raw.start,raw.end)]))
    check(out.length===size.v)
    return esf(out)
  }
  return {root,parts,child,inner,strings,names}
}

