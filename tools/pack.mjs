import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import {execFileSync} from 'node:child_process'
import fengari from 'fengari'
import sharp from 'sharp'
import {sheets} from '../shared/realms.ts'
import {portraitCount} from '../shared/local-portraits.ts'
import {packName} from '../server/installation.ts'
import {deskAssets} from './desk-art.mjs'
import {mountDesk,chatLayout,chatPath,stripLayout,stripPath,inks} from './chat-ui.mjs'
import {badge} from './badge.mjs'
import {publicPools} from '../shared/resources.ts'
const poolKeys=[...new Set(Object.values(publicPools).flat())]
if(poolKeys.some(k=>!/^[a-z0-9_]+$/.test(k)))throw Error('资源键无效')
const luaPools='{'+poolKeys.map(k=>k+'=true').join(',')+'}'
const workshop=process.argv.includes('--workshop')
if(workshop&&['--inspect-forces','--install','--remove'].some(x=>process.argv.includes(x)))throw Error('上传候选包不能与安装或诊断一起构建')
const folder=path.resolve('artifacts',workshop?'workshop':'.')
const out=path.join(folder,packName)
const localPortal=workshop?'':fs.readFileSync('tools/local-portal.lua','utf8')
const paths=[],parts=[]
for (const channel of ['battle','campaign','frontend']){
 const modules=['common','native','portal',...(channel==='campaign'?['civic','forces','camps','muster','legends','planning','dilemma','envoy','theatre']:[]),channel]
 const lua='local channel="'+channel+'"\n'+mountDesk(modules.map(x=>fs.readFileSync('mod/'+x+'.lua','utf8')).join('\n')).replace('{} --[[public_pools]]',luaPools)
     .replace('        --[[local_council_portal]]',localPortal)
     .replace('        --[[terminal_companion]]',localPortal.replace('--game','--terminal'))
     .replace('    --[[local_paste]]',workshop?'':fs.readFileSync('tools/local-paste.lua','utf8'))
     .replace('            --[[native_companion]]',localPortal.replace('--game','--native'))
 if(workshop&&/(?:os\.execute|io\.popen|\.exe\b|[a-z]:[\\/])/i.test(lua))throw Error('工坊候选包包含外部程序或本机路径')
 const vm=fengari.lauxlib.luaL_newstate()
 if(fengari.lauxlib.luaL_loadstring(vm,fengari.to_luastring(lua)))throw Error(fengari.lua.lua_tojsstring(vm,-1))
 const extra=channel==='campaign'&&process.argv.includes('--inspect-forces')?fs.readFileSync('tests/fixtures/force-panel.lua','utf8'):''
 if(extra&&fengari.lauxlib.luaL_loadstring(vm,fengari.to_luastring(lua+'\n'+extra)))throw Error(fengari.lua.lua_tojsstring(vm,-1))
 // The retail WH3 Lua branch has stopped producing UI observations after
 // the four-argument string.find overload. Fengari accepts that overload.
 if(/(?::|\bstring\.)find\s*\([^\n)]*,\s*(?:true|false)\s*\)/.test(lua+'\n'+extra))throw Error('游戏 Lua 不支持四参数 string.find，请使用 match')
 const data=Buffer.from(extra?lua+'\n'+extra:lua)
 const entry=Buffer.concat([Buffer.alloc(5),Buffer.from('script\\'+channel+'\\mod\\crown_'+channel+'_v1.lua\0')])
 entry.writeUInt32LE(data.length)
 paths.push(entry);parts.push(data)
}
function asset(file,bytes){
 const entry=Buffer.concat([Buffer.alloc(5),Buffer.from(file.replaceAll('/','\\')+'\0')])
 entry.writeUInt32LE(bytes.length)
 paths.push(entry);parts.push(bytes)
}
asset(chatPath,Buffer.from(chatLayout()))
for(const picture of deskAssets)asset(picture.path,await sharp(Buffer.from(picture.svg)).png().toBuffer())
asset(stripPath,Buffer.from(stripLayout()))
for(const [i,background] of inks.entries()){
 const bytes=await sharp({create:{width:128,height:128,channels:3,background}}).png().toBuffer()
 asset('ui/crown_council/pigment/'+i+'.png',bytes)
}
// Only the bundled, original web cards. No user-generated or game assets.
for(const {key} of sheets){
 if(!/^[a-z]+$/.test(key))throw Error('未知的角色图集')
 const portraits=await Promise.all(Array.from({length:portraitCount(key)},(_,i)=>
    sharp('public/art/realms/'+key+'/'+i+'.webp').resize(128,128,{position:'north'}).removeAlpha().png({compressionLevel:4}).toBuffer()))
 portraits.forEach((bytes,i)=>asset('ui/crown_council/'+key+'/'+i+'.png',bytes))
}
const header=Buffer.alloc(28)
header.write('PFH5');header.writeUInt32LE(3,4) // PFH5 Mod. Only loaded when enabled in a mod list.
header.writeUInt32LE(parts.length,16)
header.writeUInt32LE(Buffer.concat(paths).length,20)
fs.mkdirSync(folder,{recursive:true})
fs.writeFileSync(out,Buffer.concat([header,...paths,...parts]))
if(workshop){
 if(!fs.existsSync('artifacts/crown_council_v1.png'))await badge()
 fs.copyFileSync('artifacts/crown_council_v1.png',path.join(folder,'crown_council_v1.png'))
}else await badge()
console.log(out,crypto.createHash('sha256').update(fs.readFileSync(out)).digest('hex'))
if(process.argv.includes('--install')||process.argv.includes('--remove')){
 const action=process.argv.includes('--remove')?'--remove':'--install'
 if(action==='--install')execFileSync(process.execPath,['tools/portal.mjs'],{stdio:'inherit',windowsHide:true})
 execFileSync(process.execPath,['tools/deploy.ts',action],{stdio:'inherit',windowsHide:true})

}

