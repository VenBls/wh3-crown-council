import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'
import {fileURLToPath} from 'node:url'

// Original vector emblem. Render the same mark for the manager, the
// desktop application, and the offline installer. No game UI files needed.
export async function badge(dir='artifacts'){
 const stars=Array.from({length:80},(_,i)=>{
   const r=i%5===0?3:1.3
   return '<circle transform="rotate('+i*4.5+' 256 204)" cx="256" cy="68" r="'+r+'"/>'
 }).join('')
 const crest=`<g transform="translate(256 206)">
 <g stroke="#926941" fill="none" stroke-width="2">
 <path d="M-211 0H211M-184 -8L-170 0 -184 8M184 -8L170 0 184 8"/>
 <circle r="152"/><circle r="145"/><circle r="123"/>
 <path d="M-157 0L0 -157 157 0 0 157Z"/>
 </g><path d="M-154-6L-148 0-154 6-160 0ZM154-6L160 0 154 6 148 0ZM0-161L6-155 0-149-6-155ZM0 161L6 155 0 149-6 155Z" fill="#ebbc69"/>
 <path d="M-100 -69L0-109 100-69 86 38 0 115-86 38Z" fill="#11222e" stroke="url(#gold)" stroke-width="5"/>
 <path d="M-90-63L0-99 90-63 77 33 0 101-77 33Z" fill="none" stroke="#845937" stroke-width="2"/>
 <g fill="url(#gold)"><path d="M-70-48 -29-21 0-72 29-21 70-48 49 17H-49Z"/>
 <path d="M-48 25H48L43 34H-43ZM-31 44H31L0 74Z"/></g>
 <path fill="#0c2431" d="M0-42L12-18 0 5-12-18Z"/>
 </g>`
 const svg=(icon=false)=>Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="${icon?'133 83 246 246':'0 0 512 512'}">
 <defs><linearGradient id="gold" x2="0" y2="1"><stop stop-color="#ffebb6"/><stop offset="0.58" stop-color="#d7a759"/><stop offset="1" stop-color="#9a602b"/></linearGradient>
 <radialGradient id="bg" cx="50%" cy="38%" r="64%"><stop stop-color="#244d5a"/><stop offset=".65" stop-color="#112634"/><stop offset="1" stop-color="#09141d"/></radialGradient></defs>
 <rect width="512" height="512" fill="url(#bg)"/>
 <path d="M14 14H498V498H14Z M30 10V42H10M482 10V42H502M30 502V470H10M482 502V470H502" fill="none" stroke="#ad8051" stroke-width="2"/>
 <g fill="#cf9e5f">${stars}</g>${crest}
 <text font-family="Microsoft YaHei,SimHei,sans-serif" font-size="63" font-weight="bold" text-anchor="middle" x="256" y="430" letter-spacing="7" fill="#f6d99f">王冠议会</text>
 <text font-family="Georgia,serif" text-anchor="middle" x="256" y="465" font-size="21" letter-spacing="5" fill="#d9b885">CROWN COUNCIL</text></svg>`)
 fs.mkdirSync(dir,{recursive:true})
 const png=await sharp(svg()).png({palette:true,colours:256}).toBuffer()
 if(png.length>=1000000)throw Error('封面超过上传预留大小')
 fs.writeFileSync(path.join(dir,'crown_council_v1.png'),png)
 const frames=await Promise.all([16,24,32,48,64,128,256].map(async n=>[n,await sharp(svg(true)).resize(n).png().toBuffer()]))
 const info=Buffer.alloc(6+16*frames.length)
 info.writeUInt16LE(1,2);info.writeUInt16LE(frames.length,4)
 let pos=info.length
 frames.forEach(([n,b],i)=>{
   const k=6+16*i
   info[k]=info[k+1]=n%256
   info.writeUInt16LE(1,k+4);info.writeUInt16LE(32,k+6);info.writeUInt32LE(b.length,k+8);info.writeUInt32LE(pos,k+12)
   pos+=b.length
 })
 fs.writeFileSync(path.join(dir,'CrownCouncil.ico'),Buffer.concat([info,...frames.map(x=>x[1])]))
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))await badge()
