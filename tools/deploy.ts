import fs from 'node:fs'
import path from 'node:path'
import {createHash,randomUUID} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {execFileSync} from 'node:child_process'
import {appDir,packName,packType,gameAt,discoverGame,small,soloName,soloList,modState} from '../server/installation.ts'
import {recruitmentCatalog} from '../server/recruitment.ts'

const digest=(data:Buffer)=>createHash('sha256').update(data).digest('hex')
const managed=['data/'+packName,'data/'+packName.replace('.pack','.png'),'crown_council/CrownCouncil.exe',soloName,'crown_council/roster.tsv'] as const
const metadata='crown_council/installation.json'
type Action='--install'|'--remove'|'--link'
type Assets={root:string,game:string,local:string}
type Change={file:string,old?:Buffer,data?:Buffer}
function existing(file:string){
 try{
   const st=fs.lstatSync(file)
   if(!st.isFile()||st.size>(path.extname(file)==='.pack'?32e6:4e6))throw Error('发现未知文件，已保留 '+file)
   return fs.readFileSync(file)
 }catch(err){if((err as NodeJS.ErrnoException).code!=='ENOENT')throw err}
}
function write(file:string,data:Buffer|undefined){
 if(!data){if(fs.existsSync(file))fs.unlinkSync(file);return}
 const tmp=file+'.'+randomUUID()+'.tmp'
 fs.mkdirSync(path.dirname(file),{recursive:true})
 try{fs.writeFileSync(tmp,data,{flag:'wx'});fs.renameSync(tmp,file)}
 finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp)}
}
function ensureFolder(dir:string){
 if(!fs.existsSync(dir))return
 if(!fs.lstatSync(dir).isDirectory())throw Error('目录是重解析点或其他文件，请核对 '+dir)
}
export function transaction(changes:Change[]){
 const done:Change[]=[]
 try{
  for(const x of changes){
    const found=existing(x.file)
    if((found?!x.old||!found.equals(x.old):x.old))throw Error('安装过程中目标文件发生改变，已停止')
    write(x.file,x.data)
    done.push(x)
    if(x.data&&!existing(x.file)?.equals(x.data))throw Error('安装写入核实失败')
  }
 }catch(e){
   for(const x of done.reverse())write(x.file,x.old)
   throw e
 }
}

// Every path is fixed by the installer. Untrusted manifests can never
// nominate file paths. Only a prior recorded hash permits replacing a file.
export function deploy(a:Assets,action:Action,catalog:(game:string)=>string=game=>recruitmentCatalog(game).data){
 const {root,game,local}=a
 if(!gameAt(game)||!path.isAbsolute(root)||!path.isAbsolute(local)||root.includes('\n')||game.includes('\n'))throw Error('请选择含有 Warhammer3.exe 和 data 的游戏目录。')
 const meta=path.join(game,metadata)
 const home=path.join(local,'CrownCouncil')
 const link=path.join(home,'companion.txt')
 const localDir=path.join(root,'.local')
 const prevHash=small(path.join(localDir,'installed.sha256'),100).trim()
 for(const dir of [home,localDir,path.join(game,'data'),path.dirname(meta)])ensureFolder(dir)
 const prior=existing(meta)
 const previous:Record<string,string>=Object.create(null)
 if(prior){
    const record=JSON.parse(prior.toString())
    if(record.product!=='crown-council'||record.format!==1||!record.files||typeof record.files!=='object')throw Error('旧版安装记录不完整，未覆盖任何文件。')
    for(const key of managed)if(/^[a-f0-9]{64}$/.test(record.files[key]))previous[key]=record.files[key]
 }
 const assets=path.join(root,'artifacts')
 const changes:Change[]=[]
 const next=new Map<string,Buffer>()
 const hashes:Record<string,string>={}
 let warning=''
 if(action!=='--remove'){
    if(action==='--install'){
       if(!existing(path.join(assets,'CrownTerminal.exe'))?.length)throw Error('缺少 CrownTerminal.exe。请完整解压单机版，或从源码重新构建政务终端。')
       const pack=path.join(assets,packName)
       if(packType(pack)!=='mod')throw Error('安装包不是可开关的普通 Mod。')
       next.set(managed[0],fs.readFileSync(pack))
       for(const file of [managed[1],managed[2]])next.set(file,fs.readFileSync(path.join(assets,path.basename(file))))
       next.set(soloName,Buffer.from(soloList))
    }
    try{next.set(managed[4],Buffer.from(catalog(game)))}
    catch{warning='本机兵种数据版本未知，已停用后台兵源查询。'}
 }
 const plan=(file:string,data?:Buffer,old=existing(file))=>{
   if(data?old?.equals(data):!old)return
   changes.push({file,data,old})
 }
 for(const name of managed){
    const file=path.join(game,name),old=existing(file),data=next.get(name)
    if(old){
       const hash=digest(old)
       const migrating=!prior&&name===managed[0]&&prevHash===hash
       if(hash!==previous[name]&&!migrating&&(!data||!data.equals(old))){
          if(!data&&!previous[name]&&name!==managed[0])continue
          throw Error('存在未登记或改动过的同名文件，已原样保留 '+file)
       }
    }
    if(data)hashes[name]=digest(data)
    plan(file,data,old)
 }
 const version=JSON.parse(small(path.join(root,'package.json'))).version
 if(action==='--remove'&&!prior&&!changes.length)throw Error('没有发现本安装器管理的文件。')
 plan(meta,action==='--remove'?undefined:Buffer.from(JSON.stringify({product:'crown-council',format:1,mode:action==='--install'?'local':'workshop',version,files:hashes},null,2)))
 const bound=Buffer.from(game+'\n'+root+'\n')
 const oldLink=existing(link)
 if(action==='--install'){
    if(oldLink&&!oldLink.equals(bound)&&oldLink.toString().split(/\r?\n/)[0].toLowerCase()!==game.toLowerCase())throw Error('已有另一份游戏在使用伴侣。请先移除那份安装。')
    plan(link,bound,oldLink)
 }else if(oldLink?.equals(bound))plan(link,undefined,oldLink)
 if(action!=='--remove')plan(path.join(localDir,'game-dir.txt'),Buffer.from(game+'\n'))
 if(action==='--install')plan(path.join(localDir,'installed.sha256'),Buffer.from(hashes[managed[0]]))
 const previousPack=changes.find(row=>row.file===path.join(game,managed[0]))?.old
 if(previousPack){
    const backup=path.join(localDir,'backup','mod-'+digest(previousPack).slice(0,20)+'.pack')
    if(!fs.existsSync(backup))write(backup,previousPack)
    if(!existing(backup)?.equals(previousPack))throw Error('旧包备份未通过核验，已停止。')
 }
 transaction(changes)
 if(action==='--remove'){
    try{fs.rmdirSync(path.dirname(meta))}catch{/* Never remove other files. */}
 }
 return {files:changes.length,version,warning,hashes}
}

// Distinguish the launcher's switch from an intact, correctly linked local copy.
// The receipt supplies hashes only. All paths come from the fixed list above.
export function inspectInstallation(a:Assets){
 const {root,game,local}=a
 if(!gameAt(game))return '请选择含 Warhammer3.exe 和 data 的游戏目录。'
 try{
   const meta=existing(path.join(game,metadata))
   if(!meta)return fs.existsSync(path.join(game,managed[0]))?'发现同名包，但没有本工具的安装记录。请核对来源后再安装。':'尚未安装。请关闭游戏，选择「安装 / 更新」。'
   const record=JSON.parse(meta.toString())
   const workshop=record.mode==='workshop'
   if(record.product!=='crown-council'||record.format!==1||!record.files||typeof record.files!=='object'||(!workshop&&record.mode!=='local'))return '安装记录不完整，请核对游戏目录。'
   if(workshop&&fs.existsSync(path.join(game,managed[0])))return '发现同名本地包。请勿同时启用本地与工坊两份游戏脚本。'
   const hasRoster=Object.hasOwn(record.files,managed[4])
   for(const name of managed){
     if(name===managed[4]&&!hasRoster||name!==managed[4]&&workshop)continue
     const actual=existing(path.join(game,name))
     if(!actual)return '缺少 '+path.basename(name)+'。退出游戏后重新安装当前模式。'
     if(digest(actual)!==record.files[name])return path.basename(name)+' 已被外部修改。已保留文件，请先核对冲突。'
   }
   if(!workshop){
     const assigned=small(path.join(local,'CrownCouncil','companion.txt'),4096).trim().split(/\r?\n/)
     if(assigned.length!==2||[game,root].some((v,i)=>path.resolve(v).toLowerCase()!==path.resolve(assigned[i]).toLowerCase()))return '这份游戏尚未关联当前伴侣目录。若刚移动了文件，请退出游戏后点「安装 / 更新」。'
      if(!existing(path.join(root,'artifacts','CrownTerminal.exe'))?.length)return '缺少 CrownTerminal.exe。请完整解压单机版，或从源码重新构建政务终端。'
     for(const name of managed.slice(0,3)){
       const artifact=existing(path.join(root,'artifacts',path.basename(name)))
       if(!artifact)return '伴侣文件缺失，请完整解压后重试。'
       if(digest(artifact)!==record.files[name])return '游戏和当前伴侣版本不一致。请退出游戏后点「安装 / 更新」。'
     }
     if(record.files[soloName]!==digest(Buffer.from(soloList)))return '快速启动清单需要更新。请退出游戏后点「安装 / 更新」。'
   }
   if(!hasRoster)return '本机兵种数据版本未知。后台兵源查询已停用，仍可查阅实机面板。'
   return ''
 }catch{return '无法核对安装文件。请确认目录可读、安装记录有效。'}
}

export function assertGameClosed(){
 if(process.platform!=='win32')throw Error('本机安装器只支持 Windows。')
 const running=execFileSync(path.join(process.env.SystemRoot||'C:/Windows','System32','tasklist.exe'),['/FI','IMAGENAME eq Warhammer3.exe','/FO','CSV','/NH'],{encoding:'utf8',windowsHide:true,timeout:6000})
 if(/"Warhammer3\.exe"/i.test(running))throw Error('游戏正在运行，请正常退出后再更新模组。')
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
   const action=process.argv[2],game=discoverGame()
   if(action==='--path')console.log(gameAt(game)?game:'')
   else if(action==='--status'||action==='--inspect'){
      console.log(gameAt(game)?modState(game,path.join(process.env.APPDATA||'.','The Creative Assembly','Warhammer3')):'invalid')
      if(action==='--inspect')console.log(inspectInstallation({root:appDir,game,local:process.env.LOCALAPPDATA||'.'}))
   }
   else{
     if(!process.env.LOCALAPPDATA||!['--install','--remove','--link'].includes(action))throw Error('安装参数无效')
     assertGameClosed()
     const {warning,files}=deploy({root:appDir,game,local:process.env.LOCALAPPDATA},action as Action)
     console.log((action==='--remove'?'已移除本地模组，个人档案与游戏存档已保留。':action==='--link'?'已切换为工坊伴侣模式，游戏包由订阅管理。':'已安装普通 Mod。请在模组管理器中勾选 '+packName+'。')+warning+' 更新 '+files+' 项。')
   }
 }catch(err){console.error(err instanceof Error?err.message:'安装失败');process.exitCode=1}
}
