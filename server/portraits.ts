import fs from 'node:fs'
import path from 'node:path'
import {illustrate} from './ai.ts'
import {storeDir} from './paths.ts'
import {digest} from './saves.ts'
import {read,persist,list} from './db.ts'
import {ensure} from './council.ts'
import {activeRole,type Campaign,type Role} from '../shared/model.ts'
import type {Seat} from './hall.ts'

// Runtime artwork never enters a public pack or requires a loose texture.
// The game can colour an array of native images by varying their opacity.
// Encode 64x64 pixels as 128 strips, composited over black in W,R,G,B order.
export const portraitDir=path.join(storeDir,'portraits')
const keyOk=(s:string)=>/^[a-f0-9]{64}$/.test(s)
const cache=new Map<string,string>()
const digits=Array.from({length:256},(_,i)=>String(i).padStart(3,'0'))
export function stripData(rgb:Buffer){
 if(rgb.length!==64*64*3)throw Error('肖像预览尺寸不符')
 const out=new Array<string>(128*128)
 const alpha=(v:number,d=255)=>digits[d>0?Math.min(255,Math.round(v*255/d)):0]
 for(let i=0;i<4096;i++){
    const r=rgb[3*i],g=rgb[3*i+1],b=rgb[3*i+2]
    const w=Math.min(r,g,b)
    // Scale only colours outside the displayable RGBW tetrahedron.
    const scale=Math.min(1,(255-w)/Math.max(1,r+g+b-3*w))
    const red=(r-w)*scale,green=(g-w)*scale,blue=(b-w)*scale
    const x=(i>>5)*128+i%32
    out[x]=alpha(w,255-blue-green-red)
    out[x+32]=alpha(red,255-blue-green)
    out[x+64]=alpha(green,255-blue)
    out[x+96]=alpha(blue)
 }
 return out.join('')
}
export async function texture(key:string){
 if(!keyOk(key))return
 const from=path.join(portraitDir,key)
 const st=fs.lstatSync(from,{throwIfNoEntry:false})
 if(!st?.isFile()||st.size>3*1024*1024)return
 if(cache.has(key))return cache.get(key)
 const bytes=fs.readFileSync(from)
 if(digest(bytes)!==key)return
 const sharp=(await import('sharp')).default
 const rgb=await sharp(bytes,{limitInputPixels:16000000}).resize(64,64).removeAlpha().toColourspace('srgb').raw().toBuffer()
 const layers=stripData(rgb)
 if(cache.size>=12)cache.delete(cache.keys().next().value!)
 cache.set(key,layers)
 return layers
}
function remember(a:Role,images:string[]){
 a.gallery=[...new Set([...(a.gallery||[]),...images].filter(k=>keyOk(k)))].slice(-12)
}
// Same saved checkpoint and same office holder only. Reuse is opt-in.
export function switchPortrait(c:Campaign,a:Role){
 ensure(c.source==='live'||c.source==='encounter','请先进入本方战役或战斗。')
 const keys=[a.portrait]
 if(c.source==='live'&&c.token&&/^ccsave\d+-\d+-\d+$/.test(c.token)){
   for(const entry of list().filter(x=>x.id!==c.id&&x.source==='live'&&x.faction===c.faction&&x.turn===c.turn).slice(0,16)){
     const archive=read(entry.id)
     if(archive.token!==c.token||archive.race!==c.race)continue
     const role=archive.roles.find(p=>p.id===a.id&&p.name===a.name&&p.title===a.title)
     if(role)keys.push(...(role.gallery||[]),role.portrait)
   }
 }
 remember(a,keys)
 const options=['',...a.gallery!.filter(k=>fs.lstatSync(path.join(portraitDir,k),{throwIfNoEntry:false})?.isFile())]
 ensure(options.length>1,'此人尚无其他肖像，点「绘制头像」可生成。')
 a.portrait=options[(options.indexOf(a.portrait)+1)%options.length]
 persist(c)
 return a.portrait?'已换为此人的存档肖像。':'已换回内置头像。'
}
export async function drawPortrait(c:Campaign,a:Role,s:Seat,draw=illustrate){
 ensure(c.source==='live'||c.source==='encounter','请进入战役或战斗后再绘制。')
 ensure(s.p.provider!=='offline','请先切换到已配置的在线模型。')
 const prefs={...s.p,...(s.p.provider==='codex'?{imageHost:'codex' as const}:{})}
 const image=await draw(prefs,c,a,'',s.signal)
 s.signal.throwIfAborted()
 s.check()
 const current=read(c.id),person=current.roles.find(x=>x.id===a.id)
 ensure(person&&activeRole(current,person)&&person.name===a.name&&person.title===a.title&&person.portrait===a.portrait,'人物已变化，未改动头像。')
 const key=digest(image)
 fs.mkdirSync(portraitDir,{recursive:true})
 const dest=path.join(portraitDir,key)
 if(!fs.existsSync(dest))fs.writeFileSync(dest,image,{flag:'wx'})
 remember(person,[person.portrait,key])
 person.portrait=key
 persist(current)
}
