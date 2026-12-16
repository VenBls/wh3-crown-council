import assert from 'node:assert/strict'
import path from 'node:path'
import fs from 'node:fs'
import {spawnSync} from 'node:child_process'
import {setTimeout as delay} from 'node:timers/promises'
const home=fs.mkdtempSync(path.resolve('.local/launch-'))
const port='39653',base='http://127.0.0.1:'+port
const env={...process.env,PORT:port,COUNCIL_HOME:home,WH3_ROOT:home,WH3_SAVES:home}
delete env.OPENAI_API_KEY
delete env.CODEX_API_KEY
const run=action=>spawnSync(process.execPath,['tools/service.mjs',action],{env,windowsHide:true,encoding:'utf8',timeout:20000})
const live=path.join(home,'crown_state.tsv')
const service=()=>fetch(base+'/api/service').then(r=>r.json())
let started=false
try{
 const first=run('start')
 assert.equal(first.status,0,first.stderr)
 started=true
 const a=await service()
 assert.equal(a.product,'crown-council');assert(a.managed&&!a.admin)
 assert.equal(run('start').status,0)
 assert.equal((await service()).instance,a.instance)
 const get=(path,headers={})=>fetch(base+path,{headers})
 const link={'sec-fetch-site':'cross-site','sec-fetch-mode':'navigate','sec-fetch-dest':'document'}
 // Node fetch overrides Sec-Fetch-Mode. Test a real browser navigation in review.mjs.
 assert(!(await get('/api/files',link)).ok)
 assert(!(await get('/api/service',link)).ok)
 assert(!(await get('/api/state',{origin:'https://example.org'})).ok)
 assert(!(await fetch(base+'/api/service',{method:'POST',headers:{'x-council-control':'wrong'}})).ok)
 fs.writeFileSync(live,'CC1\tcampaign\t105-3\t-\twh2_main_hef_eataine\t1\t2\t1\t6000\t1747\nEND\t2\n')
 assert.equal(run('stop').status,1)
 assert.equal((await service()).instance,a.instance)
 fs.unlinkSync(live)
 assert.equal(run('stop').status,0)
 started=false
 await delay(80)
 assert(!fs.existsSync(path.join(home,'service-'+port+'.json')))
 console.log('后台服务重复启动、访问边界、游戏在线停服保护和正常退出通过')
}finally{
 if(started){if(fs.existsSync(live))fs.unlinkSync(live);run('stop')}
}
