import {execFileSync,spawn} from 'node:child_process'
import {once} from 'node:events'
import fs from 'node:fs'
import path from 'node:path'
import {randomUUID} from 'node:crypto'
import {gameDir,whData} from './paths.ts'
import {customLaunchAllowed,soloName,steamClient} from './installation.ts'

// One local Steam launch entry only. No paths, process names, URLs, flags or
// save names from the browser are ever passed to the operating system.
const app='1142710'
const library=path.resolve(gameDir,'../..')
const steam=path.join(steamClient()||path.resolve(library,'..'),'steam.exe')
function configured(){
 if(process.platform!=='win32'||path.basename(library).toLowerCase()!=='steamapps'||path.basename(path.dirname(gameDir)).toLowerCase()!=='common')return false
 try{
   const manifest=fs.readFileSync(path.join(library,'appmanifest_'+app+'.acf'),'utf8')
   return /"appid"\s+"1142710"/.test(manifest)&&manifest.match(/"installdir"\s+"([^"]+)"/)?.[1]===path.basename(gameDir)&&
     [steam,path.join(gameDir,'Warhammer3.exe')].every(f=>fs.lstatSync(f).isFile())
 }catch{return false}
}
const enabled=configured()
// A stock installation can play several minutes of opening cinematics before
// the first frontend heartbeat. Keep a small margin over the browser timer.
const pendingMs=420000
let starting=false,running=false
type Attempt={id:string,key:string,digest:string,book:string,expires:number}
let last:Attempt|undefined
export function canBoot(){
 return enabled&&!starting&&!running&&customLaunchAllowed(gameDir,whData)&&(!last||Date.now()>=last.expires)
}
export function bootAttempt(key:string,digest:string,book:string){
 return {key,digest,book,id:randomUUID(),expires:Date.now()+pendingMs}
}
export function matchesBoot(attempt:Attempt|undefined,id:unknown,key:string,digest:string,book:string){
 return !!attempt&&attempt.expires>Date.now()&&attempt.id===id&&attempt.key===key&&attempt.digest===digest&&attempt.book===book
}
export function verifyBoot(id:unknown,key:string,digest:string,book:string){
 if(!matchesBoot(last,id,key,digest,book))throw Error('启动确认已失效或存档已变化，请从主菜单重新选择')
 last=undefined
}
export async function boot(key:string,digest:string,book:string){
 if(!canBoot()||!configured())throw Error('请确认 Steam 与游戏目录，或等待上一轮启动结束')
 starting=true
 try{
    const system=path.resolve(process.env.SystemRoot||'C:/Windows','System32')
    const tasks=execFileSync(path.join(system,'tasklist.exe'),['/FO','CSV','/NH'],{windowsHide:true,encoding:'utf8',timeout:5000,maxBuffer:8*1024*1024})
    if(/"Warhammer3\.exe"/i.test(tasks))throw Error('战锤 3 已经在运行，请等待主菜单或连接当前游戏')
    if(!/"steam\.exe"/i.test(tasks))throw Error('请先打开并登录 Steam')
    // Fast start uses a fixed single-mod list only after the official
    // manager has explicitly enabled this mod. Never edit its own list.
    if(!customLaunchAllowed(gameDir,whData))throw Error('议会模组已停用或未核实，请先在模组管理器启用。')
    const proc=spawn(path.join(gameDir,'Warhammer3.exe'),[soloName+';'],{shell:false,cwd:gameDir,detached:true,stdio:'ignore'})
    await once(proc,'spawn')
    running=true
    proc.once('exit',()=>{running=false;last=undefined})
    proc.unref()
    last=bootAttempt(key,digest,book)
    return last.id
 }finally{starting=false}
}
