import fs from 'node:fs'
import path from 'node:path'
import {execFileSync} from 'node:child_process'

export const packName='crown_council_v1.pack'
export const soloName='crown_council/solo.txt'
export const soloList='mod "'+packName+'";\r\n'
export const gameTitle='Total War WARHAMMER III'
export const appDir=path.resolve(import.meta.dirname,'..')
export const appConfig=path.join(appDir,'.local','game-dir.txt')
export function small(file:string,max=65536){
 try{
    const st=fs.lstatSync(file)
    if(st.isFile()&&st.size<max)return fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'')
 }catch{/* Configuration is optional. */}
 return ''
}
export function regular(file:string){
 try{return fs.lstatSync(file).isFile()}catch{return false}
}
export function steamClient(){
 const choices:string[]=[]
 if(process.platform==='win32'){
    try{
       const reg=path.join(process.env.SystemRoot||'C:/Windows','System32','reg.exe')
       const text=execFileSync(reg,['query','HKCU\\Software\\Valve\\Steam','/v','SteamPath'],{encoding:'utf8',windowsHide:true,timeout:2200})
       const value=text.match(/SteamPath\s+REG_SZ\s+([^\r\n]+)/i)?.[1].trim()
       if(value)choices.push(value)
    }catch{/* No Steam entry for this user. */}
    for(const p of [process.env['ProgramFiles(x86)'],process.env.ProgramFiles])if(p)choices.push(path.join(p,'Steam'))
 }
 const install=choices.find(x=>regular(path.join(x,'steam.exe')))
 return install?path.resolve(install):''
}
export function gameAt(dir:string){return path.isAbsolute(dir)&&regular(path.join(dir,'Warhammer3.exe'))&&fs.existsSync(path.join(dir,'data'))}
export function discoverGame(){
 if(process.env.WH3_ROOT)return path.resolve(process.env.WH3_ROOT)
 const prior=small(appConfig,1600).trim()
 if(prior&&gameAt(prior))return prior
 const steam=steamClient()
 if(steam){
    const library=small(path.join(steam,'steamapps','libraryfolders.vdf'),2e6)
    const folders=[steam,...Array.from(library.matchAll(/"path"\s+"([^"\r\n]+)"/gi),m=>m[1].replaceAll('\\\\','\\'))]
    for(const p of new Set(folders)){
       const root=path.resolve(p,'steamapps','common',gameTitle)
       if(gameAt(root))return root
    }
 }
 // A nonexistent fallback leaves the standalone web interface usable.
 return path.join(steam||path.join(appDir,'.local','offline'),'steamapps','common',gameTitle)
}

export type ModState='companion'|'missing'|'other'|'legacy'|'disabled'|'enabled'|'unknown'
export function packType(file:string){
 let fd
 try{
    if(!regular(file))return 'missing'
    fd=fs.openSync(file,'r')
    const b=Buffer.alloc(28)
    if(fs.readSync(fd,b)!==28||b.toString('ascii',0,4)!=='PFH5')return 'other'
    const kind=b.readUInt32LE(4)&15
    if(kind===4)return 'legacy'
    return kind===3?'mod':'other'
 }catch{return 'other'}finally{if(fd!==undefined)fs.closeSync(fd)}
}
export function managerFlag(text:string,dir:string):'enabled'|'disabled'|'unknown'{
 try{
   const rows=JSON.parse(text)
   if(!Array.isArray(rows))return 'unknown'
   const found=rows.filter(o=>o&&o.game==='warhammer3'&&typeof o.uuid==='string'&&o.uuid.toLowerCase()===packName)
   if(found.length!==1)return 'unknown'
   const row=found[0]
   if(typeof row.packfile!=='string'||path.resolve(row.packfile).toLowerCase()!==path.join(dir,'data',packName).toLowerCase())return 'unknown'
   return row.active===true?'enabled':row.active===false?'disabled':'unknown'
 }catch{return 'unknown'}
}
export function companionMode(dir:string){
 try{
   const cfg=JSON.parse(small(path.join(dir,'crown_council','installation.json'),4096))
   return cfg.product==='crown-council'&&cfg.mode==='workshop'&&cfg.format===1&&!fs.existsSync(path.join(dir,'data',packName))
 }catch{return false}
}
export function modState(dir:string,whData:string):ModState{
 const type=packType(path.join(dir,'data',packName))
 if(type==='missing'&&companionMode(dir))return 'companion'
 if(type!=='mod')return type
 const meta=path.join(path.dirname(whData),'Launcher','20190104-moddata.dat')
 return managerFlag(small(meta,8e6),dir)
}
export function customLaunchAllowed(dir:string,whData:string){
 return modState(dir,whData)==='enabled'&&small(path.join(dir,soloName),100)===soloList
}
