// Public files are allowlisted. No copy of the repo root, artifacts, .local or the game folder.
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {packName,packType} from '../server/installation.ts'
import {sheets} from '../shared/realms.ts'
import {portraitCount} from '../shared/local-portraits.ts'
import {deskAssets} from './desk-art.mjs'
import {chatLayout,stripLayout} from './chat-ui.mjs'

export const root=path.resolve(import.meta.dirname,'..')
export const project=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8'))
export const stem='CrownCouncil-'+project.version
export const release=path.join(root,'artifacts','releases')
export const tar=path.join(process.env.SystemRoot||'C:/Windows','System32','tar.exe')
export const npm=process.env.npm_execpath||path.join(path.dirname(process.execPath),'node_modules/npm/bin/npm-cli.js')
export const digest=b=>createHash('sha256').update(b).digest('hex')
export const sha=f=>digest(fs.readFileSync(f))
export const join=(base,relative)=>{
 const f=path.resolve(base,relative)
 if(!f.startsWith(path.resolve(base)+path.sep)||relative.includes('..')||/[\0\r\n]/.test(relative))throw Error('非法相对路径 '+relative)
 return f
}
export const exec=(exe,args,cwd,options={})=>execFileSync(exe,args,{cwd,windowsHide:true,timeout:240000,stdio:'inherit',...options})
export const work=()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'CrownRelease-'))
 return {tmp,finish(){
  if(path.dirname(tmp)!==path.resolve(os.tmpdir())||!/^CrownRelease-[a-z0-9]{6}$/i.test(path.basename(tmp))||!fs.lstatSync(tmp).isDirectory())throw Error('暂存路径异常')
  fs.rmSync(tmp,{recursive:true,force:false,maxRetries:3,retryDelay:250})
 }}
}
export function list(dir,base=''){
 const rows=[]
 for(const de of fs.readdirSync(dir,{withFileTypes:true})){
    const name=base+de.name
    if(!de.isDirectory()&&!de.isFile())throw Error('文件树内含链接或未知类型 '+name)
    if(de.isDirectory())rows.push(...list(path.join(dir,de.name),name+'/'))
    else rows.push(name)
 }
 return rows.sort()
}
export function write(dir,file,data){
 const target=join(dir,file)
 fs.mkdirSync(path.dirname(target),{recursive:true})
 fs.writeFileSync(target,data,{flag:'wx'})
}
export function load(file){
 const src=join(root,file)
 assert(fs.lstatSync(src).isFile()&&fs.realpathSync(src).toLowerCase()===src.toLowerCase(),file+' 不能为链接')
 return fs.readFileSync(src)
}
export const copy=(dir,file,to=file)=>write(dir,to,load(file))
export function copyGroup(dir,folder,allow){
 for(const name of list(join(root,folder))){
    if(allow.test(name))copy(dir,folder+'/'+name)
 }
}
function inspectCouncilPack(b){
 const total=b.readUInt32LE(16)
 assert(total>=264&&total<1000)
 const names=new Set()
 const pictures=new Set([...sheets.map(({key})=>[key,portraitCount(key)]),['pigment',5]]
    .flatMap(([key,count])=>Array.from({length:count},(_,i)=>'ui\\crown_council\\'+key+'\\'+i+'.png')))
 const artwork=new Map(deskAssets.map(a=>[a.path.replaceAll('/','\\'),a]))
 assert.equal(total,pictures.size+artwork.size+5,'公开模组只包含脚本、两个模板和内置图集')
 let entry=28,at=28+b.readUInt32LE(20),scripts=''
 for(let i=0;i<total;i++){
   const size=b.readUInt32LE(entry),end=b.indexOf(0,entry+5)
   assert(end>entry+5&&end<at&&at+size<=b.length&&size>0)
   const name=b.toString('utf8',entry+5,end)
   assert(!names.has(name));names.add(name)
   const icon=artwork.get(name)
   if(icon){
     assert.equal(b.readUInt32BE(at),0x89504e47)
     assert.equal(b.readUInt32BE(at+16),icon.w)
     assert.equal(b.readUInt32BE(at+20),icon.h)
     artwork.delete(name)
   }else if(pictures.delete(name)){
     assert.equal(b.readUInt32BE(at),0x89504e47)
     assert.equal(b.readUInt32BE(at+16),128)
     assert.equal(b.readUInt32BE(at+20),128)
   }else{
     assert(/^(?:script\\(battle|frontend|campaign)\\mod\\crown_\1_v1\.lua|ui\\templates\\crown_(?:chat|strip)\.twui\.xml)$/.test(name),name)
     const text=b.toString('utf8',at,at+size)
     if(name.endsWith('.xml')){
       const reference=name.endsWith('crown_strip.twui.xml')?stripLayout():chatLayout()
       assert.equal(digest(text),digest(reference),'游戏内模板与源码不一致')
     }
     scripts+=text+'\n'
   }
   entry=end+1;at+=size
 }
 assert.equal(entry,28+b.readUInt32LE(20));assert.equal(at,b.length)
 for(const template of ['chat','strip'])assert(names.has('ui\\templates\\crown_'+template+'.twui.xml'))
 assert.equal(artwork.size,0,'缺少议会界面装饰')
 assert.equal(pictures.size,0,'缺少内置头像或色板')
 for(const part of ['battle','frontend','campaign'])assert(names.has('script\\'+part+'\\mod\\crown_'+part+'_v1.lua'))
 return scripts
}
export function checkFiles(base,flavor){
 const rows=list(base),contains=s=>assert(rows.includes(s),flavor+' 缺少 '+s)
 const src=flavor==='source',workshop=flavor==='workshop'
 if(workshop){
    assert.deepEqual(rows,[packName,packName.replace('.pack','.png')])
    assert.equal(packType(join(base,packName)),'mod')
    const b=fs.readFileSync(join(base,packName))
    assert.doesNotMatch(inspectCouncilPack(b),/(os\.execute|io\.popen|\.exe\b|[a-z]:[\\/])/i)
    return rows
 }
 contains('package.json')
 contains('tools/archive.ts')
 for(const unit of ['native','hall','mandate','portraits','tuning','experts','almanac','lore-sources'])contains('server/'+unit+'.ts')
 if(src){
    for(const n of ['package-lock.json','src/main.tsx','server/index.ts','tools/release.mjs','tools/CouncilSetup.cs','tools/CrownTerminal.cs','tools/Terminal.xaml','tools/TerminalPages.cs','tools/TerminalChat.cs','mod/frontend.lua','mod/native.lua','tools/chat-ui.mjs','tools/local-paste.lua','tests/native.test.ts','tests/installation.test.ts'])contains(n)
 }else{
    for(const n of ['王冠议会.exe','artifacts/CrownCouncil.exe','artifacts/CrownTerminal.exe','artifacts/'+packName,'dist/index.html','dist/atlas.html','runtime/node.exe','runtime/LICENSE.txt','server/mcp.ts','tools/service.mjs'])contains(n)
    assert.equal(packType(join(base,'artifacts/'+packName)),'mod')
    const b=fs.readFileSync(join(base,'artifacts/'+packName))
    assert(inspectCouncilPack(b).includes('CrownCouncil.exe" --native'))
    assert(inspectCouncilPack(b).includes('CrownCouncil.exe" --terminal'))
 }
 for(const f of rows){
    if(/(^|\/)(?:\.git|\.local|\.codex|\.env[^/]*|验收|save_games|crown_[^/]*\.tsv|auth\.json|companion\.txt|roster\.tsv|game-dir\.txt)(?:\/|$)|\.(?:sqlite\w*|db|save(?:_multiplayer)?|replay|log|pem|key|bak|ccarchive|dmp|pdb)$/i.test(f))throw Error('禁止分发的文件 '+f)
    if(src)assert(!/^(?:dist|artifacts|node_modules|runtime)\/|\.(?:exe|dll|pack|node)$/i.test(f),f)
    if(/^node_modules\//.test(f))continue
    if(/\.(ts|tsx|js|cs|cmd|mjs|json|md|html|xaml|lua|pack)$/i.test(f)){
      const text=f.endsWith('.pack')?inspectCouncilPack(fs.readFileSync(join(base,f))):fs.readFileSync(join(base,f),'utf8')
      if(/(?:[A-Z]:[\\/]+Users[\\/]|[A-Z]:[\\/]+Steam[\\/]|sk-(?:proj-)?[a-z0-9_-]{25,}|gh[pousr]_[a-z0-9]{30,}|ccsave\d{10,}-\d+-\d+|-----BEGIN [A-Z ]*PRIVATE KEY-----)/i.test(text))throw Error('请检查本机信息 '+f)
    }
 }
 return rows
}
export function manifest(base,flavor){
 const files=checkFiles(base,flavor)
 const sums=files.map(f=>sha(join(base,f))+'  '+f).join('\n')+'\n'
 write(base,'SHA256SUMS.txt',sums)
 return files.length
}
export function verifyManifest(base,flavor){
 const files=checkFiles(base,flavor).filter(f=>f!=='SHA256SUMS.txt')
 const want=fs.readFileSync(join(base,'SHA256SUMS.txt'),'utf8')
 assert.equal(digest(files.map(f=>sha(join(base,f))+'  '+f).join('\n')+'\n'),digest(want),'解压后的清单或摘要不符')
 return files.length
}
