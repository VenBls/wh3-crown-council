import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'

// A short-lived stdio channel to the installed CLI. OAuth remains under CLI
// control. No listener, daemon, workspace access, or fallback to an API key.
export function codexDialogue(cli:string,env:NodeJS.ProcessEnv,cwd:string,rules:string,input:string,model:string,schema:Record<string,unknown>,signal:AbortSignal,delta:(s:string)=>void,usage?:(data:unknown)=>void){
 return new Promise<string>((resolve,reject)=>{
   signal.throwIfAborted()
   const denied=['shell_tool','plugins','multi_agent','unified_exec','image_generation','hooks','apps','computer_use','memories','code_mode']
   const args=['app-server','--listen','stdio://',...denied.flatMap(x=>['--disable',x]),'-c','web_search="disabled"','-c','mcp_servers={}','-c','project_doc_max_bytes=0']
   const child=spawn(cli,args,{env,cwd,stdio:['pipe','pipe','ignore'],windowsHide:true})
   const lines=createInterface({input:child.stdout,crlfDelay:Infinity})
   let thread='',turn='',done=false,requested=false,item='',text='',answer=''
   function finish(err?:Error){
     if(done)return
     done=true
     signal.removeEventListener('abort',abort)
     lines.close()
     child.stdin.end()
     if(child.exitCode===null&&!child.killed)child.kill()
     if(err)reject(err)
     else resolve(answer||text)
   }
   const abort=()=>finish(Error('Codex 已停止或超时'))
   signal.addEventListener('abort',abort,{once:true})
   function send(method:string,id?:number,params?:unknown){
     child.stdin.write(JSON.stringify({method,id,params})+'\n')
   }
   child.on('error',()=>finish(Error('无法启动 Codex 的本地对话服务')))
   child.stdin.on('error',()=>finish(Error('Codex 本地对话通道已关闭')))
   child.on('close',()=>finish(Error('Codex 服务意外退出，请检查本机 CLI 版本与登录')))
   lines.on('line',line=>{
     if(done)return
     try{
       const ev=JSON.parse(line),p=ev.params
       if(ev.method&&ev.id!=null){
         // An approval, tool, or credential request cannot be satisfied by the council.
         child.stdin.write(JSON.stringify({id:ev.id,error:{code:-32601,message:'Unavailable'}})+'\n')
         return
       }
       if(ev.error||ev.method==='error'&&!p?.willRetry){
         const limited=/usage limit|rate limit|quota|credits|usagelimit/i.test(line)
         return finish(Error(limited?'Codex 额度或速率受限，未切换到付费 API。':'Codex 未完成本轮回复，请检查模型、登录和网络。'))
       }
       if(ev.id===1){
         send('initialized')
         send('account/read',2,{refreshToken:false})
       }else if(ev.id===2){
         if(ev.result?.account?.type!=='chatgpt')return finish(Error('请使用 ChatGPT 登录 Codex，不会切换至 API 计费。'))
         send('thread/start',3,{cwd,modelProvider:'openai',model:model||null,ephemeral:true,approvalPolicy:'never',sandbox:'read-only',
           baseInstructions:rules,developerInstructions:'只按议会数据回复指定的 JSON。禁用所有工具。',config:{web_search:'disabled',mcp_servers:{}}})
       }else if(ev.id===3&&!requested){
         thread=ev.result?.thread?.id
         if(!thread||ev.result.modelProvider!=='openai')return finish(Error('未核实 Codex 的 OpenAI 对话渠道。'))
         requested=true
         send('turn/start',4,{threadId:thread,input:[{type:'text',text:input,text_elements:[]}],effort:'low',outputSchema:schema,approvalPolicy:'never',sandboxPolicy:{type:'readOnly',networkAccess:false}})
       }else if(ev.id===4)turn=ev.result?.turn?.id
       else if(requested&&thread===p?.threadId&&(!turn||!(p.turnId||p.turn?.id)||turn===(p.turnId||p.turn.id))){
         if(ev.method==='thread/tokenUsage/updated'&&turn&&p.turnId===turn){
           // Exactly one turn on this ephemeral thread. Multiple updates replace each other.
           usage?.(p.tokenUsage?.total??p.tokenUsage?.last)
         }else if(ev.method==='item/agentMessage/delta'&&typeof p.delta==='string'){
           if(item&&item!==p.itemId)return
           item=p.itemId
           text+=p.delta
           delta(p.delta)
         }else if(ev.method==='item/completed'&&p.item?.type==='agentMessage'&&typeof p.item.text==='string'){
           answer=p.item.text
         }else if(ev.method==='turn/completed'){
           if(p.turn?.status!=='completed'||!(answer||text))return finish(Error('本轮 Codex 发言未完成，请检查登录及可用额度。'))
           finish()
         }
       }
     }catch{return finish(Error('Codex 对话数据不完整，本轮未提交提案。'))}
   })
   send('initialize',1,{clientInfo:{name:'crown_council',title:'王冠议会',version:'1.0.0'},capabilities:{experimentalApi:false}})
 })
}
