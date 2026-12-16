import type {ChatEvent} from '../shared/chat'
import type {Result} from './context'

export async function streamChat(request:RequestInit,show:(event:ChatEvent)=>void){
 const response=await fetch('/api/do',{...request,headers:{...request.headers,Accept:'application/x-ndjson'}})
 if(!response.ok||!response.headers.get('Content-Type')?.includes('application/x-ndjson')){
    const data=await response.json().catch(()=>null)
    throw Error(data?.error||'服务版本已变化，请刷新议会页面')
 }
 if(!response.body)throw Error('没有收到发言数据')
 const reader=response.body.pipeThrough(new TextDecoderStream()).getReader()
 let buffer=''
 try{
  while(true){
    const {value,done}=await reader.read()
    if(done)throw Error('发言中断，请查看已送达的消息')
    buffer+=value
    const lines=buffer.split('\n')
    buffer=lines.pop()||''
    for(const line of lines){
      if(!line.trim())continue
      const event=JSON.parse(line) as ChatEvent|{type:'error',error:string}|{type:'done',result:Result}
      if(event.type==='error')throw Error(event.error)
      if(event.type==='done')return event.result
      show(event)
    }
  }
 }finally{reader.releaseLock()}
}
