import {parse} from 'partial-json'
import type {ChatWriter} from '../shared/chat.ts'

// Only stream the visible body of a recognized speaker, in seat order.
// This parse is a preview. Only the strict, complete response may create a proposal.
export function dialogue(ids:string[],write:ChatWriter){
 let text='',last=0
 const seen=new Map<string,string>()
 return (delta:string,flush=false)=>{
   text+=delta
   if(text.length>160000)throw Error('本轮回复过长，已停止接收')
   if(!flush&&Date.now()-last<24)return
   let doc
   try{doc=parse(text.trimStart().replace(/^\x60{3}(?:json)?\s*/i,''))}catch{return}
   if(!doc||!Array.isArray(doc.speeches))return
   for(let i=0;i<ids.length;i++){
     const row=doc.speeches[i],role=ids[i]
     if(!row||row.role!==role||typeof row.body!=='string')break
     const old=seen.get(role)||''
     const body=row.body.slice(0,2600).replace(/[\ud800-\udbff]$/,'')
     if(!body.startsWith(old))break
     if(body.length>old.length){
       seen.set(role,body)
       write({type:'speech',role,delta:body.slice(old.length)})
       last=Date.now()
     }
   }
 }
}
export async function completionsStream(body:ReadableStream<Uint8Array>,delta:(s:string)=>void,usage?:(raw:unknown)=>void){
 let buffer='',payload:string[]=[],answer='',complete=false,stopped=false,total=0
 function event(){
    const line=payload.join('\n').trim();payload=[]
    if(!line)return
    if(line==='[DONE]'){complete=true;return}
    let data
    try{data=JSON.parse(line)}catch{throw Error('兼容服务的流式响应格式有误')}
    if(data.error)throw Error('兼容服务中止了生成')
    if(data.usage)usage?.(data.usage)
    const choice=data.choices?.find((v:{index?:number})=>!v.index)
    if(!choice)return
    if(choice.finish_reason&&choice.finish_reason!=='stop')throw Error('兼容服务未完成发言，请缩短议题或检查模型设置')
    if(choice.finish_reason==='stop')stopped=true
    const token=choice.delta?.content
    if(typeof token==='string'&&token){answer+=token;delta(token)}
 }
 const reader=body.getReader(),decoder=new TextDecoder()
 try{
   for(;;){
     const {value,done}=await reader.read()
     buffer+=decoder.decode(value,{stream:!done})
     total+=value?.length||0
     if(total>2_000_000)throw Error('兼容服务回复过长')
     if(done)buffer+='\n\n'
     const lines=buffer.split(/\r?\n/);buffer=lines.pop()||''
     for(const line of lines){
       if(line.startsWith('data:'))payload.push(line.slice(5).replace(/^ /,''))
       else if(!line)event()
       if(complete)break
     }
     if(complete||done)break
   }
 }finally{await reader.cancel().catch(()=>{});reader.releaseLock()}
 if(!(complete||stopped)||!answer)throw Error('兼容服务的流式回复中断，未生成提案')
 return answer.trim().replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/gi,'')
}
