import {useEffect,useRef,useState} from 'react'
import type {AppState,Room} from '../shared/model'
import type {Context,Tab} from './context'

export type FollowUp={id:string,campaign:string,room:string,scope:string,text:string,speakers:string[],discuss:boolean,requests?:number,paused?:boolean,title:string,turn:number,recipients:string[]}
export type Outbox={held:FollowUp[],items:FollowUp[],append:(s:string,ids:string[],discuss:boolean,requests?:number)=>boolean,remove:(id:string)=>void,resume:()=>void,hold:()=>void,waiting:boolean}

// Only queue in memory. Do not silently send a draft to a new provider, council,
// roster or turn. Paused messages stay visible in their original room.
function scope(s:AppState,r:Room){
 const p=s.settings
 return JSON.stringify([s.c.id,s.c.turn,s.c.session,s.bridge.match?s.bridge.live?.session:null,
   r.id,r.members,p.provider,p.model,p.apiModel,p.compatModel,p.baseURL])
}
export function useOutbox(state:AppState|undefined,room:Room|undefined,tab:Tab,busy:string,modal:boolean,run:Context['run'],notify:Context['notify']):Outbox{
 const [all,set]=useState<FollowUp[]>([])
 const current=state&&room?scope(state,room):''
 const visible=tab==='议事厅'||tab==='战术厅'
 const items=all.filter(x=>x.campaign===state?.c.id&&x.room===room?.id)
 const first=items[0]
 const latest=useRef(run),sending=useRef('')
 latest.current=run
 function hold(){
   set(old=>old.every(x=>x.paused)?old:old.map(x=>({...x,paused:true})))
 }
 function remove(id:string){set(old=>old.filter(x=>x.id!==id))}
 function append(text:string,speakers:string[],discuss:boolean,requests?:number){
   if(!state||!room||!current||!visible)return false
   if(first?.paused){notify('先处理暂存的消息，再继续发送');return false}
   if(items.length>=5){notify('已有五条待发消息，可先撤回其中一条');return false}
   const names=speakers.map(id=>state.c.roles.find(a=>a.id===id)?.name||'原成员')
   const row={id:crypto.randomUUID(),campaign:state.c.id,room:room.id,scope:current,text,speakers,discuss,requests,
     title:room.title,turn:state.c.turn,recipients:names}
   set(old=>[...old,row])
   return true
 }
 function resume(){
   if(!first||busy)return
   if(items.some(x=>x.scope!==current)){notify('回合、成员或模型已变化，请取回后重新核对');return}
   set(old=>old.map(x=>x.scope===current?{...x,paused:false}:x))
 }
 useEffect(()=>{
   if(all.some(x=>!x.paused&&(!visible||x.scope!==current||room?.stage==='休会')))hold()
 },[current,visible,room?.stage,all])
 useEffect(()=>{
   if(!first||!visible||modal||busy||first.paused||sending.current||first.scope!==current||room?.stage==='休会')return
   const timer=setTimeout(async()=>{
     if(sending.current)return
     sending.current=first.id
     remove(first.id)
     try{
       const res=await latest.current({op:'say',room:first.room,text:first.text,discuss:first.discuss,requests:first.requests,speakers:first.speakers.length?first.speakers:undefined})
       if(!res)set(old=>[{...first,paused:true},...old.map(x=>({...x,paused:true}))])
     }finally{sending.current=''}
   },350)
   return ()=>clearTimeout(timer)
 },[first,visible,modal,busy,current,room?.stage])
 const held=all.filter(x=>x.campaign===state?.c.id&&x.paused)
 return {items,held,append,remove,resume,hold,waiting:all.some(x=>x.campaign===state?.c.id)}
}
