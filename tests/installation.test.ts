import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {deploy,transaction,inspectInstallation} from '../tools/deploy.ts'
import {customLaunchAllowed,managerFlag,modState,packName,packType,soloName} from '../server/installation.ts'

function fixture(){
 const base=fs.mkdtempSync(path.join(os.tmpdir(),'cc-managed-'))
 const root=path.join(base,'伴侣 A'),game=path.join(base,'Game Folder'),local=path.join(base,'用户'),whData=path.join(base,'CA','Warhammer3')
 const cfg=path.join(base,'CA','Launcher','20190104-moddata.dat')
 const data=path.join(game,'data'),art=path.join(root,'artifacts')
 for(const d of [local,data,art,whData,path.dirname(cfg),path.join(root,'.local')])fs.mkdirSync(d,{recursive:true})
 const file=path.join(data,packName)
 const pack=(kind:number)=>{
    const b=Buffer.alloc(28)
    b.write('PFH5');b.writeUInt32LE(kind,4)
    return b
 }
 fs.writeFileSync(path.join(art,packName),pack(3));fs.writeFileSync(path.join(art,packName.replace('.pack','.png')),'preview')
 fs.writeFileSync(path.join(art,'CrownCouncil.exe'),'launcher')
 fs.writeFileSync(path.join(art,'CrownTerminal.exe'),'desktop')
 fs.writeFileSync(path.join(root,'package.json'),'{"version":"0.9"}')
 fs.writeFileSync(path.join(game,'Warhammer3.exe'),'')
 const row={uuid:packName,packfile:file,game:'warhammer3',active:true}
 const save=path.join(whData,'untouched.save')
 fs.writeFileSync(save,'keep save');fs.writeFileSync(path.join(root,'.local','council.sqlite'),'keep db')
 const other=path.join(data,'existing.pack')
 fs.writeFileSync(other,'keep mod')
 const report=(active:boolean)=>fs.writeFileSync(cfg,JSON.stringify([{...row,active}]))
 const keep=()=>{
    assert.equal(fs.readFileSync(save,'utf8'),'keep save');assert.equal(fs.readFileSync(other,'utf8'),'keep mod')
    assert.equal(fs.readFileSync(path.join(root,'.local','council.sqlite'),'utf8'),'keep db')
 }
 const run=(action:'--install'|'--remove'|'--link')=>deploy({root,game,local},action,()=>'CCROSTER1\nEND\n')
 return {base,run,game,root,row,file,pack,report,keep,cfg,whData,local}
}
test('普通 Mod 的安装、升级、移除不改启动器清单、历史或同目录其他文件',()=>{
 const f=fixture(),{file,root,run,game,whData,base}=f
 const old=f.pack(4)
 fs.writeFileSync(file,old);f.report(false)
 const cfg=fs.readFileSync(f.cfg)
 assert.equal(modState(game,whData),'legacy')
 assert.throws(()=>run('--install'),/同名/)
 assert.deepEqual(fs.readFileSync(file),old)
 fs.writeFileSync(path.join(root,'.local','installed.sha256'),createHash('sha256').update(old).digest('hex'))
 run('--install')
 assert.equal(packType(file),'mod')
 assert.equal(modState(game,whData),'disabled')
 assert(!customLaunchAllowed(game,whData))
 assert.equal(run('--install').files,0)
 assert.deepEqual(fs.readFileSync(f.cfg),cfg)
 f.report(true);assert(customLaunchAllowed(game,whData))
 const fixed=path.join(game,soloName),original=fs.readFileSync(fixed)
 fs.appendFileSync(fixed,'mod "another.pack";')
 assert(!customLaunchAllowed(game,whData));assert.throws(()=>run('--remove'),/同名/)
 assert.equal(packType(file),'mod')
 fs.writeFileSync(fixed,original)
 const marker=path.join(game,'crown_council','mine.txt')
 fs.writeFileSync(marker,'keep notes')
 run('--link')
 assert.equal(modState(game,whData),'companion')
 assert.equal(packType(file),'missing');assert(!customLaunchAllowed(game,whData))
 assert(!fs.existsSync(path.join(game,'crown_council','CrownCouncil.exe')))
 assert(fs.existsSync(path.join(game,'crown_council','roster.tsv')))
 run('--install')
 assert(customLaunchAllowed(game,whData))
 run('--remove')
 assert.equal(modState(game,whData),'missing')
 assert.equal(fs.readFileSync(marker,'utf8'),'keep notes');f.keep()
 assert(!fs.existsSync(path.join(f.local,'CrownCouncil','companion.txt')))
 assert(path.isAbsolute(base))
})
test('管理器开关与文件完整性分开反馈，迁移、失联、缺件和版本变化可区分',()=>{
 const f=fixture(),{game,root,local,run}=f
 const check=()=>inspectInstallation({game,root,local})
 assert.match(check(),/尚未安装/)
 run('--install')
 assert.equal(check(),'')
 const helper=path.join(root,'artifacts','CrownCouncil.exe')
 fs.appendFileSync(helper,' v2')
 assert.match(check(),/不一致/)
 run('--install');assert.equal(check(),'')
 assert.match(inspectInstallation({game,root:root+' new',local}),/关联/)
 const installed=path.join(game,'crown_council','CrownCouncil.exe')
 fs.unlinkSync(installed)
 assert.match(check(),/缺少/)
 run('--install')
 fs.appendFileSync(installed,' other')
 assert.match(check(),/外部修改/)
 assert.throws(()=>run('--install'),/同名/)
 fs.copyFileSync(helper,installed)
 run('--link')
 assert.equal(check(),'')
 fs.writeFileSync(f.file,f.pack(3))
 assert.match(check(),/同时启用/)
})
test('终端被移走时安装器能诊断，提前停止更新，并仍可干净移除',()=>{
 const f=fixture()
 try{
   f.run('--install')
   const terminal=path.join(f.root,'artifacts','CrownTerminal.exe')
   const before=fs.readFileSync(f.file)
   fs.unlinkSync(terminal)
   assert.match(inspectInstallation(f),/缺少 CrownTerminal/)
   assert.throws(()=>f.run('--install'),/缺少 CrownTerminal/)
   assert.deepEqual(fs.readFileSync(f.file),before)
   f.run('--remove')
   assert(!fs.existsSync(f.file))
   f.keep()
 }finally{fs.rmSync(f.base,{recursive:true,force:true})}
})
test('管理器的路径、游戏、开关与唯一条目必须同时匹配',()=>{
 const {row,game}=fixture()
 const parse=(a:unknown)=>managerFlag(JSON.stringify(a),game)
 assert.equal(parse([row]),'enabled')
 for(const obj of [[row,row],[{...row,game:'other'}],[{...row,active:'yes'}],[{...row,packfile:'other.pack'}],[],null])assert.equal(parse(obj),'unknown')
 assert.equal(managerFlag('...',game),'unknown')
})
test('安装后半程目标被改动时，恢复之前替换的文件，不碰外部修改',()=>{
 const f=fixture(),file=path.join(f.game,'data','existing.pack')
 assert.throws(()=>transaction([{file,old:Buffer.from('keep mod'),data:Buffer.from('edited')},{file:f.file,old:Buffer.from('missing')}]),/改变/)
 f.keep()
})
