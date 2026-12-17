import fs from 'node:fs'
import path from 'node:path'
import {root,project,release,stem,tar,join,exec,npm,work,write,copy,copyGroup,manifest,checkFiles,sha,load,list,digest} from './release-utils.mjs'
import assert from 'node:assert/strict'

if(process.platform!=='win32'||process.arch!=='x64')throw Error('须在 Windows x64 构建单机版。')
const nodeVersion='26.12.1'
const expectedNode='1c63f1417e2e26d83ca9a9ec1d548524ab1305bc7209d90ebca56257ff0d84ed'
if(process.versions.node!==nodeVersion||sha(process.execPath)!==expectedNode)throw Error('单机版要求已核验的 Node.js '+nodeVersion+' Windows x64。更新运行环境时请核实发行文件和许可。')
const notices=[
 ['node-v'+nodeVersion+'-LICENSE.txt','https://raw.githubusercontent.com/nodejs/node/v'+nodeVersion+'/LICENSE','8e603aa87c70d36e497004f0dec63111511cb61b7d65ace12e10ea791599286c'],
 ...[
    ['GPL-3.0','fb981668c18a279e285fc4d83fba1e836cc84dd4daa73c9697d3cfd2d8aca6e0'],
    ['LGPL-3.0','996af0513df21f7496288951c41428a03c174e9e4a9d63665c57d670f845ccb1'],
    ['MIT','b05785f9f18e6716bab63424b11454513b9943a222595b70411009202fc592b5']
 ].map(([key,hash])=>[key+'.txt','https://raw.githubusercontent.com/spdx/license-list-data/main/text/'+key+(key==='MIT'?'':'-only')+'.txt',hash])
]
async function license(dir,[name,url,hash]){
 const local=join(root,'.local/licenses/'+name)
 if(!fs.existsSync(local)){
   const res=await fetch(url,{signal:AbortSignal.timeout(30000)})
   if(!res.ok)throw Error(url+' '+res.status)
   const bytes=Buffer.from(await res.arrayBuffer())
   assert.equal(digest(bytes),hash,name)
   write(root,'.local/licenses/'+name,bytes)
 }
 assert.equal(sha(local),hash,name)
 const file=fs.readFileSync(local,'utf8')
 if(name.startsWith('node-'))write(dir,'runtime/LICENSE.txt',file)
 else if(name==='MIT.txt'){
   const attribution='@napi-rs/lzma and @napi-rs/lzma-win32-x64-msvc\nMIT as declared by the upstream npm packages. https://github.com/Brooooooklyn/lzma\nThe package does not supply a separate copyright notice. Standard license text follows.\n\n'
   write(dir,'licenses/napi-rs-lzma-MIT.txt',attribution+file.replace('Copyright (c) <year> <copyright holders>','Copyright (c) The @napi-rs/lzma contributors'))
 }else write(dir,'licenses/'+name,file)
}
const e2e=['service','browser','chat','field','portal','realms','mcp']
const common=dir=>{
 for(const folder of ['server','shared'])copyGroup(dir,folder,/^[a-z][\w-]*\.ts$/i)
 for(const file of ['tools/deploy.ts','tools/service.mjs','tools/archive.ts'])copy(dir,file)
}
function sources(dir){
 common(dir)
 for(const file of ['.gitignore','README.md','README.zh-CN.md','docs/atlas.png','index.html','package-lock.json','tsconfig.json','vite.config.ts','docs/发布检查.md','docs/单机版使用说明.md','启动议会.cmd','停止议会.cmd'])copy(dir,file)
 for(const file of ['atlas.mjs','badge.mjs','chat-ui.mjs','desk-art.mjs','pack.mjs','portal.mjs','local-portal.lua','local-paste.lua','CouncilSetup.cs','CrownCouncil.cs','CrownTerminal.cs','Terminal.xaml','TerminalPages.cs','TerminalChat.cs','release.mjs','release-utils.mjs','verify-release.mjs'])copy(dir,'tools/'+file)
 copyGroup(dir,'mod',/^[a-z][\w-]*\.lua$/i)
 copyGroup(dir,'src',/^(?!(?:lysean|annals|embers)\.)[a-z][\w-]*\.(?:tsx?|css)$/i)
 copyGroup(dir,'public',/^(?:seal\.svg|art\/[a-z0-9_/-]+\.webp)$/i)
 copyGroup(dir,'tests',/^(?:[a-z-]+\.test\.ts|fixtures\/force-panel\.lua)$/i)
 for(const name of ['host',...e2e])copy(dir,'tests/'+name+'.mjs')
 const pkg=structuredClone(project)
 delete pkg.scripts['test:history']
 pkg.scripts.e2e=e2e.map(x=>'node tests/'+x+'.mjs').join(' && ')
 write(dir,'package.json',JSON.stringify(pkg,null,2)+'\n')
}
async function standalone(dir,tmp){
 common(dir)
 copy(dir,'artifacts/CouncilSetup.exe','王冠议会.exe')
 for(const file of ['artifacts/CrownCouncil.exe','artifacts/CrownTerminal.exe','artifacts/crown_council_v1.pack','artifacts/crown_council_v1.png','dist/index.html','dist/seal.svg','dist/atlas.html','dist/atlas.js','dist/atlas.css'])copy(dir,file)
 copyGroup(dir,'dist/assets',/^[\w-]+\.(?:js|css)$/)
 copyGroup(dir,'dist/art',/^[a-z0-9_/-]+\.webp$/i)
 write(dir,'先读我.txt','\ufeff'+load('docs/单机版使用说明.md').toString().replace(/\r?\n/g,'\r\n'))
 write(dir,'package.json',JSON.stringify({name:project.name,version:project.version,type:'module',private:true,engines:project.engines},null,2)+'\n')
 write(dir,'runtime/node.exe',fs.readFileSync(process.execPath))
 await Promise.all(notices.map(entry=>license(dir,entry)))
 // Install a pristine lockfile dependency tree, never a user's working node_modules.
 const deps=join(tmp,'dependencies')
 for(const f of ['package.json','package-lock.json'])copy(deps,f)
 exec(process.execPath,[npm,'ci','--ignore-scripts','--omit=dev','--no-audit','--no-fund','--no-bin-links','--prefer-offline'],deps)
 const records=[],pkgs=JSON.parse(load('package-lock.json')).packages
 for(const [name,p] of Object.entries(pkgs)){
   if(!name||p.dev||!fs.existsSync(join(deps,name)))continue
   const meta=JSON.parse(fs.readFileSync(join(deps,name+'/package.json'),'utf8'))
   if(p.version!==meta.version)throw Error('依赖版本不符 '+name)
   records.push([meta.name,meta.version,meta.license,meta.repository?.url||meta.repository||p.resolved].join('\t'))
 }
 for(const f of list(join(deps,'node_modules'))){
    const file='node_modules/'+f,app=f.split('/')[0]
    if(f==='.package-lock.json'||/\.(?:map|tsx?|mts|cts)$/.test(f))continue
    if(['react','react-dom','lucide-react','scheduler'].includes(app)&&!/(?:\/(?:license|notice|copying|readme)[^/]*|\/package\.json)$/i.test(f))continue
    write(dir,file,fs.readFileSync(join(deps,file)))
 }
 write(dir,'licenses/DEPENDENCIES.txt','Node.js '+nodeVersion+' is supplied unmodified. See runtime/LICENSE.txt.\nSee also the LICENSE, NOTICE and README files in the respective node_modules directories.\nThe portable app loads unmodified sharp / libvips shared libraries. Components and licenses are listed in node_modules/@img/sharp-win32-x64/README.md. Source and build scripts: https://github.com/lovell/sharp-libvips and https://github.com/libvips/libvips . See licenses/LGPL-3.0.txt and GPL-3.0.txt.\n\n'+records.sort().join('\n')+'\n')
 for(const f of ['node_modules/@img/sharp-win32-x64/LICENSE','node_modules/lucide-react/LICENSE','node_modules/react/LICENSE','node_modules/react-dom/LICENSE','node_modules/openai/LICENSE'])assert(fs.existsSync(join(dir,f)),f)
}
exec(process.execPath,['tools/pack.mjs','--workshop'],root)
const workshop=path.join(root,'artifacts','workshop')
checkFiles(workshop,'workshop')
fs.mkdirSync(release,{recursive:true})
const {tmp,finish}=work()
try{
 const outputs=[]
 for(const flavor of ['source','win-x64','workshop']){
    const file=stem+'-'+flavor+'.zip'
    const zip=join(tmp,file),dir=flavor==='workshop'?workshop:join(tmp,flavor)
    if(flavor==='source')sources(dir)
    else if(flavor==='win-x64')await standalone(dir,tmp)
    const count=flavor==='workshop'?2:manifest(dir,flavor)
    // Windows bsdtar defaults to the local code page. Mark entry names as
    // UTF-8 so 王冠议会.exe and the Chinese manuals survive on other locales.
    exec(tar,['-a','-cf',zip,'--options','zip:hdrcharset=UTF-8','-C',dir,'.'],tmp)
    outputs.push({file,hash:sha(zip),count,size:fs.statSync(zip).size})
 }
 for(const {file} of outputs)fs.copyFileSync(join(tmp,file),join(release,file))
 fs.writeFileSync(join(release,stem+'-SHA256SUMS.txt'),outputs.map(x=>x.hash+'  '+x.file).join('\n')+'\n')
 console.table(outputs.map(({file,count,size})=>({file,count,MB:(size/1048576).toFixed(1)})))
}finally{finish()}
