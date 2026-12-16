import {execFileSync} from 'node:child_process'
import fs from 'node:fs'
import {createHash} from 'node:crypto'
import path from 'node:path'

const root=path.resolve(import.meta.dirname,'..')
if(process.platform==='win32'){
 const csc=path.join(process.env.SystemRoot||'C:/Windows','Microsoft.NET','Framework64','v4.0.30319','csc.exe')
 const output=path.join(root,'artifacts'),icon=path.join(output,'CrownCouncil.ico')
 const memo=path.join(root,'.local','binaries')
 for(const location of [output,memo])fs.mkdirSync(location,{recursive:true})
 for(const name of ['CrownCouncil','CouncilSetup']){
    const target=path.join(output,name+'.exe'),input=path.join(root,'tools',name+'.cs')
    const record=path.join(memo,name+'.sha256')
    const hash=(...files)=>files.reduce((h,f)=>h.update(fs.readFileSync(f)),createHash('sha256')).digest('hex')
    const sig=hash(input,icon,csc)
    if(!fs.existsSync(target)||!fs.existsSync(record)||fs.readFileSync(record,'utf8')!==sig+' '+hash(target)){
       execFileSync(csc,['/nologo','/codepage:65001','/target:winexe','/optimize+','/win32icon:'+icon,'/out:'+target,input],{cwd:root,windowsHide:true,stdio:'inherit'})
       fs.writeFileSync(record,sig+' '+hash(target))
    }
    console.log('Windows 本机伴侣',target)
 }
}
