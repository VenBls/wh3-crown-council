import {lordNames} from './legends.ts'
import type {Message,Role,Room} from './model.ts'

export type ChatLine={role:string,body:string}
export type ChatEvent=
 | {type:'accepted',message?:Message,speakers:string[],rev:number}
 | {type:'speech',role:string,delta:string}
 | {type:'status',text:string,seat?:number}
export type ChatWriter=(event:ChatEvent)=>void
export type Transcript={id:string,room:string,client:string,text:string,at:number,ack?:Message,accepted?:boolean,lines:ChatLine[],speakers:string[],status:string,seat?:number}
export const everyone=['全体成员','所有人','全员','全体','大家']
export type ChatDraft={text:string,speakers:string[],discuss:boolean,individual?:boolean}
// A round can resume only while its verified replies form the tail of this
// exact room. No crossing the turn boundary, agenda edit or a new question.
export function interruptedDebate(room:Room,turn:number){
 const list=room.messages,last=list.at(-1)
 if(!last?.debate||last.turn!==turn||room.mode==='battle'||room.mode==='private')return
 const start=list.findLastIndex(m=>m.id===last.debate&&m.role==='chair')
 if(start<0)return
 const question=list[start],ids=question.recipients
 if(question.turn!==turn||!question.discuss||question.debate!==question.id||!ids||ids.length<2||
   question.debateAgenda!==agenda(room)||!ids.every(id=>room.members.includes(id)))return
 const replies=list.slice(start+1)
 if(replies.length>=ids.length||!replies.every((m,i)=>m.debate===question.id&&m.role===ids[i]&&m.turn===turn))return
 return {question,replies,remaining:ids.slice(replies.length)}
}
export function agenda(r:Room){return JSON.stringify([r.stage,r.topic,r.members])}
// This recognition can remove an action path, never grant one. The explicit
// switch remains available even when a phrase has not been recognized.
export function discussionOnly(text:string){
 const q=text.replace(/\s+/g,'')
 return /(?:只|仅)(?:需|要|想|是|作|做)?(?:口头|简单|先)?(?:讨论|探讨|复盘|聊聊|聊天|交流|分析|听取?意见|听听|汇报)|(?:不(?:要|用|必|需要)?|别|无需)(?:给我|再|先|自动|另行|为我)?(?:立案|拟案|提案|呈报|发起审批|下令|执行|建卡|(?:提|生成|创建|出|发)(?:任何)?(?:政务卡|申请|命令|指令|提案))/.test(q)
}
// In a private request to the secretary the restriction can describe the
// meeting agenda, e.g. “召集甲和乙开会，只讨论补给”. The only possible draft
// is then the invitation. Explicit discussion mode always takes precedence.
export function agendaOnly(text:string){
 const s=text.replace(/\s+/g,'')
 const m=s.match(/(?:只|仅)(?:讨论|探讨|商议|分析|聊聊|复盘)(?=[^，。,！!；;？?])/)
 if(!m||!m.index||/[?？]|不(?:要|用|必|许|需要)?(?:再|帮我|替我)?(?:召集|组织|安排|开会|发单|下令|立案|拟案|提案|呈报|提交|审批)|暂缓|先别|别开|不许|取消会议/.test(s))return false
 const before=s.slice(0,m.index)
 if(!/^(?:秘书[,，、]?)?(?:请|帮我|替我|给我|马上|安排|你|劳烦){0,4}(?:召集|拉个?群|把.{1,60}叫来|请.{1,60}来|开个?专题会)/.test(before))return false
 if(!/(?:专题会|开会|会议|到会|请来|列席|来开会|议事|拉个?群)/.test(before))return false
 return !discussionOnly(before+s.slice(m.index+m[0].length))
}
type Person=Pick<Role,'id'|'name'|'title'>&Partial<Pick<Role,'duty'|'legend'>>
const aliases:Partial<Record<Role['duty'],string[]>>={
 秘书:['秘书'],内政:['财政部长','财政大臣','内政官'],军事:['元帅','军事参谋'],外交:['外交部长','外交官'],科技:['科技官'],组织:['组织部长'],副官:['副官']
}
export const nicknames=(p:Person)=>p.legend?lordNames(p).slice(1):p.duty?aliases[p.duty]||[]:[]
export const immediateRecall=(s:string)=>/^(?:请)?(?:立即|马上)?(?:收回(?:全部|所有)?(?:部队|队伍)?(?:指挥权|控制权|委任)|停止(?:持续)?(?:指挥|委任)并收回|立即收回)[！!。]*$/.test(s.replace(/\s/g,''))
export function displayTag(p:Person,members:Person[]){
 const same=members.filter(a=>a.name===p.name)
 const collides=members.some(q=>q.id!==p.id&&(q.title===p.name||q.legend&&nicknames(q).includes(p.name)))
 if(same.length===1&&!collides&&!everyone.includes(p.name))return p.name
 const qualified=p.name+'·'+p.title
 return same.filter(a=>a.title===p.title).length===1?qualified:qualified+'#'+p.id
}
// A single resolver on both sides. Never send an unrecognized @ to a random seat.
export function mentions(text:string,members:Person[]){
 const tags=members.flatMap(m=>[m.name,m.title,displayTag(m,members)].filter(Boolean).map(label=>({label,id:m.id})))
 const explicit=new Set(tags.map(t=>t.label))
 for(const m of members)for(const label of nicknames(m))if(m.legend||!explicit.has(label))tags.push({label,id:m.id})
 tags.push(...everyone.map(label=>({label,id:'*'})))
 tags.sort((a,b)=>b.label.length-a.label.length)
 const selected:string[]=[],errors:string[]=[]
 let everyoneCalled=false,body='',end=0
 for(const match of text.matchAll(/[@＠]/g)){
   const at=match.index
   if(at<end||at&&/[a-zA-Z0-9_.+-]/.test(text[at-1])&&/^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/.test(text.slice(at+1)))continue
   const suffix=text.slice(at+1)
   const target=tags.find(v=>suffix.startsWith(v.label))
   if(!target){errors.push('没有匹配到在席成员，请从 @ 列表中选择');continue}
   const hits=[...new Set(tags.filter(t=>t.label===target.label).map(t=>t.id))]
   if(hits.length>1){errors.push('“'+target.label+'”对应多位成员，请从 @ 列表中点名');continue}
   if(target.id==='*')everyoneCalled=true
   else if(!selected.includes(target.id))selected.push(target.id)
   body+=text.slice(end,at)
   end=at+1+target.label.length
 }
 body=(body+text.slice(end)).trim().replace(/^[，、,：:\s]+/,'').trim()
 return {ids:everyoneCalled?members.map(m=>m.id):selected,all:everyoneCalled,body,error:errors[0]}
}
export function appendEvent(t:Transcript,e:ChatEvent):Transcript{
 if(e.type==='accepted')return {...t,ack:e.message,accepted:true,speakers:e.speakers,status:''}
 if(e.type==='status')return {...t,status:e.text,seat:e.seat}
 if(!t.speakers.includes(e.role)||!e.delta)return t
 const lines=t.lines.slice(),i=lines.findIndex(l=>l.role===e.role)
 if(i===-1)lines.push({role:e.role,body:e.delta})
 else lines[i]={role:e.role,body:lines[i].body+e.delta}
 return {...t,lines,status:''}
}
