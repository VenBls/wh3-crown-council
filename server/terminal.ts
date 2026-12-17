import {randomBytes} from 'node:crypto'
import {z} from 'zod'
import {displayTag,mentions,immediateRecall} from '../shared/chat.ts'
import {policies,type Campaign,type Role,type Room} from '../shared/model.ts'
import {advisor,people,seatCode,skin,meeting,conversations,convene,orderReceipt,visit,shouldDispatch,type Hall,type Seat} from './hall.ts'
import {addMsg,createCampaign,ensure,privateRoom,makeRoom} from './council.ts'
import {rules,setRules} from './mandate.ts'
import {looksSecret,publicServices,saveService} from './providers.ts'
import {nativeSpeaker,select} from './native.ts'
import {readProfile,setPersonal,tuning} from './tuning.ts'
import {attach,read} from './db.ts'
import {liveState,match} from './bridge.ts'
import {readMenu} from './menu.ts'
import {field} from './director.ts'
import {command} from './commands.ts'
import {rosterSummary,rosterRows} from './roster.ts'
import {parseEntry} from './portal.ts'
import {realm} from '../shared/realms.ts'

const code=z.string().regex(/^[a-f0-9]{12}$/)
const incoming=z.discriminatedUnion('op',[
 z.object({op:z.literal('select'),code}),
 z.object({op:z.literal('older'),code,before:z.string().max(80)}),
 z.object({op:z.literal('say'),code,text:z.string().trim().min(1).max(4000),style:z.enum(['smart','discuss','order']),all:z.boolean()}),
 z.object({op:z.literal('group'),title:z.string().trim().min(1).max(40),members:z.array(code).min(1).max(40)}),
 z.object({op:z.literal('stage'),code,stage:z.enum(['讨论','休会'])}),
 z.object({op:z.literal('decide'),key:z.string().min(1).max(100),pass:z.boolean()}),
 z.object({op:z.literal('portrait'),code,next:z.boolean()}),
 z.object({op:z.literal('profile'),code,id:z.string().max(120),effort:z.string().max(8),revision:z.string().length(64)}),
 z.object({op:z.literal('recall')}),
 z.object({op:z.literal('cancel')}),
 z.object({op:z.literal('services')}),
 z.object({op:z.literal('save'),form:z.unknown()}),
 z.object({op:z.literal('rules'),rules:z.unknown()}),
])
type Request=z.infer<typeof incoming>
export type Outgoing={type:string,[key:string]:unknown}
type Send=(data:Outgoing)=>void
export function parseTerminal(raw:string,at:number,now=Date.now()){
 const fields=raw.split('\t')
 if(fields.length!==9||fields[0]!=='CCT1'||!['chat','openai','compatible','settings'].includes(fields[6])||
    !/^(-|[a-f0-9]{12})$/.test(fields[7]))return
 const valid=parseEntry(['CCE1',...fields.slice(1,6),fields[8]].join('\t'),at,fields[5],now)
 if(valid)return {...valid,page:fields[6],target:fields[7]}
}
export type Entry=NonNullable<ReturnType<typeof parseTerminal>>
export function terminalScene(e:Entry){
 const l=liveState()
 if(e.kind==='frontend'){
    const m=readMenu()
    return !l&&m&&m.session===e.session&&+m.tick>=e.tick&&m.result!=='loading'?true:null
 }
 return l?.kind===e.kind&&l.session===e.session&&l.seq>=e.tick?l:null
}
function avatar(c:Campaign,a:Role){
 const {custom,face}=skin(c,a)
 return custom||face
}
const labels={openai:'OpenAI API',compatible:'兼容 API',offline:'离线简报',codex:'Codex'}
const short=(value:string)=>Array.from(value.replace(/\s+/g,' ')).slice(0,40).join('')
function card(c:Campaign,a:Role,members:Role[]){
 return {code:seatCode(c,a.id),name:a.name,title:a.title,job:a.job,voice:a.voice,bio:a.bio,
   face:avatar(c,a),tag:displayTag(a,members),gallery:!!a.gallery?.length}
}
function eventType(m:Room['messages'][number]){
 if(m.stance==='回执')return m.source==='实机回读'?'confirmed':'receipt'
 if(m.stance==='委任结束'&&m.source==='本地指挥')return m.body==='游戏已确认交还控制权。'?'confirmed':'receipt'
 if(m.role==='chair'&&m.stance==='裁决'&&m.body.endsWith('。批示：依游戏内审批策略自动办理'))return 'automatic'
 if(m.role==='chair'&&['授权','收回','召集','散会','裁决','批示'].includes(m.stance||''))return 'record'
}
function previewText(m:Room['messages'][number],direct:boolean){
 const kind=eventType(m)
 if(kind==='automatic')return '已按策略自动办理'
 if(kind==='record')return short(m.body)
 if(kind)return '回执：'+short(m.body)
 return (direct?'':(m.role==='chair'?'我':m.name||'议会')+'：')+short(m.body)
}
function transcript(c:Campaign,r:Room|undefined,start:number){
 const active=new Set(people(c).map(x=>x.id))
 return (r?.messages||[]).slice(start).map(m=>{
    const a=c.roles.find(x=>x.id===m.role)
    const event=eventType(m)
    return {id:m.id,event,contact:a&&active.has(a.id)?seatCode(c,a.id):undefined,
      self:m.role==='chair'&&!event,name:m.name||a?.name||'议会记录',title:m.title||a?.title||'',
      face:a?avatar(c,{...a,avatar:m.avatar??a.avatar,portrait:m.portrait??a.portrait}):'group',
      at:m.at,body:m.body,source:m.source,turn:m.turn}
 })
}
function docket(c:Campaign,h:Hall){
 const list=c.orders.filter(o=>o.turn===c.turn&&!o.automation).map(o=>({key:o.id,title:o.title,detail:o.detail,
     state:o.status,receipt:orderReceipt(o),pass:o.status==='pending'}))
 if(h.turnRequest)list.unshift({key:h.turnRequest.key,title:'结束本回合',detail:h.turnRequest.detail,state:'pending',receipt:'等待批准',pass:true})
 if(h.grant)list.unshift({key:h.grant.key,title:'持续委任 · '+policies[h.grant.request.policy],
    detail:rosterSummary(c.units.filter(u=>h.grant!.request.units.includes(u.key))),state:'pending',receipt:'等待批准',pass:true})
 return list.sort((a,b)=>Number(b.pass)-Number(a.pass)).slice(0,100)
}
function brief(c:Campaign){
 if(c.source==='manual')return {heading:'主菜单',detail:'独立会谈 · 未载入存档',info:'',battle:false,preview:true}
 if(c.source!=='encounter')return {heading:c.name,detail:'第 '+c.turn+' 回合'+(c.gold!=null?'    ·    国库 '+c.gold.toLocaleString('zh-CN'):''),
    info:c.income!=null?'净收入 '+(c.income>=0?'+':'')+c.income:'',battle:false,preview:false}
 const enemies=c.battle?.enemies?.filter(e=>e.valid&&e.men>0)||[]
 const plan=field(c.id)
 return {heading:'临阵指挥',detail:'我方 '+c.units.length+' 队    ·    可见敌军 '+enemies.length+' 队',
    info:plan?'副官指挥中':c.units.filter(x=>x.leased).length+' 队受托',battle:true,preview:false,
    friendly:rosterSummary(c.units,14),enemy:rosterSummary(enemies,4)||'当前视野内未确认敌军',
    friendlyRows:rosterRows(c.units,true),enemyRows:rosterRows(enemies,false),phase:c.battle?.phase,
    report:'接战 '+c.units.filter(u=>u.melee).length+'    溃退 '+c.units.filter(u=>u.routing).length+'    受托 '+c.units.filter(u=>u.leased).length,
    plan:plan?.notice}
}
function safeNotice(e:unknown){
 const msg=e instanceof Error?e.message:''
 // Never serialize request data, stack traces or upstream response bodies.
 return msg.length<180&&/^[\u4e00-\u9fff]/.test(msg)&&!looksSecret(msg)&&!/https?:|[{<]/i.test(msg)?msg:'未能完成本次请求，请检查连接和服务设置。'
}
const changed='场景、回合或收件人已改变，未向其他存档发送。请在游戏中重新打开政务终端。'
// One process, one bound single-player scene. No game-side text can name a
// process, set credentials, change providers or issue an action via a ticket.
export class TerminalSession{
 private entry:Entry
 private book:Campaign
 private h:Hall
 private emit:Send
 private shared:Set<string>
 private ask:typeof nativeSpeaker
 private epoch=randomBytes(12).toString('hex')
 private last=''
 private cutoff=new Map<string,string>()
 private lastHealthy=Date.now()
 private online=true
 private active?:{ctl:AbortController,thread:string}
 private services=publicServices()
 private provider=select('default')
 private closed=false
 constructor(e:Entry,inFlight:Set<string>,send:Send,ask= nativeSpeaker){
    const live=terminalScene(e)
    ensure(live,changed)
    this.entry=e;this.shared=inFlight;this.emit=send;this.ask=ask
    this.book=live===true?createCampaign({source:'manual',name:'主菜单',map:'主菜单',turn:0}):attach()
    ensure(live===true||match(this.book,live)&&this.book.turn===live.turn,changed)
    this.h=this.reset(this.book)
 }
 private reset(c:Campaign):Hall{
    this.epoch=randomBytes(12).toString('hex')
    this.cutoff.clear()
    return {mode:meeting(c)?'hall':'chat',role:advisor(c)?.id||'',at:''}
 }
 same(e:Entry){return !this.closed&&e.kind===this.entry.kind&&e.session===this.entry.session}
 show(e:Entry){
    ensure(this.same(e)&&terminalScene(e),changed)
    this.entry=e
    this.refresh()
    if(e.target!=='-')this.pick(e.target)
    this.config()
    this.push(true)
    this.emit({type:'show',page:e.page})
 }
 private config(message?:string){
    this.provider=select('default')
    this.services=publicServices()
    this.emit({type:'services',data:this.services,rules:rules(),message})
 }
 private fresh(){return this.entry.kind==='frontend'?this.book:read(this.book.id)}
 private thread(){return seatCode(this.book,this.h.mode==='hall'?meeting(this.book,this.h)?.id||'':this.h.role)}
 private pick(key:string){
    const c=this.book,choices=conversations(c,this.h).filter(x=>x.code===key)
    ensure(choices.length===1,changed)
    const item=choices[0]
    if(item.kind==='person')Object.assign(this.h,{role:item.id,mode:'chat'})
    else Object.assign(this.h,{group:item.id===meeting(c)?.id?undefined:item.id,mode:'hall'})
 }
 private room(){
    const c=this.book,h=this.h
    return h.mode==='hall'?meeting(c,h):c.rooms.find(x=>x.mode==='private'&&x.members[0]===h.role)
 }
 private push(force=false){
    if(this.closed)return
    const c=this.book,h=this.h,r=this.room(),thread=this.thread(),all=people(c)
    const seats=(h.mode==='hall'?r?.members||[]:[h.role]).flatMap(id=>all.filter(a=>a.id===id))
    const roster=conversations(c,h).map(x=>{
       const a=x.kind==='person'?all.find(y=>y.id===x.id):undefined
       return {code:x.code,name:x.name,title:x.title,person:!!a,face:a?avatar(c,a):'group',last:x.last?.id,at:x.last?.at,
         preview:x.last?previewText(x.last,!!a):x.title}
    })
    const total=r?.messages.length||0,cutoff=this.cutoff.get(thread)
    const start=Math.max(0,cutoff?r?.messages.findIndex(x=>x.id===cutoff)??0:total-46)
    if(total&&!cutoff)this.cutoff.set(thread,r!.messages[start].id)
    const selected=roster.find(x=>x.code===thread)
    const state={type:'state',epoch:this.epoch,thread,online:this.online,turn:c.turn,scene:brief(c),group:h.mode==='hall',
       heading:selected?.name||'议会未启用',subtitle:selected?.title||'',roster,stage:r?.stage,
       available:!!selected&&!!seats.length&&c.depth!=='off',members:seats.map(a=>card(c,a,seats)),
       profile:h.mode==='chat'&&seats[0]&&this.provider.provider!=='offline'?readProfile(this.provider,seats[0]):undefined,
       messages:transcript(c,r,start),older:start>0,orders:docket(c,h),rules:rules(),
       waiting:!!r&&c.orders.some(o=>o.room===r.id&&o.status==='sent'&&!o.automation),
       activity:this.active?.thread||'',provider:labels[this.provider.provider],race:c.race,assembly:c.source==='manual'?'王冠议会':realm(c.race).assembly}
    const stamp=JSON.stringify(state)
    if(!force&&stamp===this.last)return
    this.last=stamp
    this.emit(state)
 }
 refresh(){
    if(this.closed)return
    const l=terminalScene(this.entry)
    if(!l){
       if(Date.now()-this.lastHealthy>1800&&this.online){
          this.online=false;this.active?.ctl.abort();this.push()
       }
       return
    }
    const fresh=this.fresh()
    if(l!==true&&(!match(fresh,l)||fresh.turn!==l.turn))return
    this.online=true;this.lastHealthy=Date.now()
    if(fresh.turn!==this.book.turn||!people(fresh).some(a=>a.id===this.h.role)&&this.h.role){
       this.active?.ctl.abort()
       this.h=this.reset(fresh)
    }
    this.book=fresh
    this.push()
 }
 close(){this.closed=true;this.active?.ctl.abort()}
 private async preview(c:Campaign,h:Hall,q:Extract<Request,{op:'say'}>,seat:Seat){
    ensure(q.style!=='order','主菜单仅能咨询，进入单人战役或遭遇战后才能发令。')
    const r=h.mode==='hall'?meeting(c,h):privateRoom(c,h.role)
    ensure(r&&r.stage!=='休会','请先恢复会议。')
    const seats=r.members.map(id=>c.roles.find(a=>a.id===id)!)
    const tag=h.mode==='hall'?mentions(q.text,seats):undefined
    ensure(!tag?.error,tag?.error||'请核对点名。')
    const speakers=tag?.ids.length?tag.ids:q.all?r.members:[r.queue[0]||r.members[0]]
    const before={...r,messages:r.messages.slice()}
    const question=addMsg(c,r,'chair',q.text)
    question.discuss=true;question.recipients=speakers
    this.push()
    const p=tuning(seat.p,speakers.length===1?seats.find(a=>a.id===speakers[0]):undefined)
    const result=await this.ask(c,before,speakers,q.text,p,seat.signal,event=>{
       if(event.type==='speech'&&speakers.includes(event.role))seat.emit(event.delta,event.role)
    },true,false)
    seat.check()
    ensure(result.speeches.some(v=>speakers.includes(v.role)&&v.body.trim()),'没有收到回复。')
    for(const v of result.speeches){
       if(!speakers.includes(v.role)||!v.body.trim())continue
       addMsg(c,r,v.role,v.body.slice(0,4000),v.stance,labels[p.provider])
       r.queue=r.queue.filter(k=>k!==v.role)
       if(!r.queue.length)r.queue=r.members.slice()
    }
 }
 private async operate(q:Request,h:Hall,s:Seat){
    const c=this.book,preview=c.source==='manual'
    if(q.op==='profile'){
       const person=people(c).find(a=>a.id===h.role)
       ensure(h.mode==='chat'&&person&&seatCode(c,person.id)===q.code&&q.revision===this.services.revision,changed)
       ensure(!looksSecret(q.id),'请在服务设置中填写密钥，人物卡只能填写模型 ID。')
       setPersonal(c,person,s.p,q.id,q.effort)
       return preview?'本次主菜单会谈已更新，不会写入存档。':'已更新此人物的对话设置。'
    }
    if(q.op==='group'){
       ensure(!looksSecret(q.title),'请勿在群名中填写密钥。')
       const members=q.members.map(key=>{
          const candidates=people(c).filter(x=>seatCode(c,x.id)===key)
          ensure(candidates.length===1,changed)
          return candidates[0].id
       })
       const mode=c.source==='encounter'?'battle':'team'
       const group=preview?makeRoom(c,mode,members,q.title,q.title).id:(await command({
         id:c.id,op:'council',rev:c.rev,mode,members,title:q.title,topic:q.title
       },s.signal,undefined,{prefs:s.p,check:s.check})).focus
       s.check()
       if(group)Object.assign(this.h,{mode:'hall',group})
       return
    }
    if(q.op==='stage'){
       ensure(h.mode==='hall'&&meeting(c,h)&&q.stage!==meeting(c,h)?.stage,changed)
       await visit(c,h,'three',s)
       return
    }
    if(q.op==='say'){
       ensure(!looksSecret(q.text),'密钥请填入服务设置，不可发送到聊天。')
       if(preview)return this.preview(c,h,q,s)
       const execute=q.style!=='discuss'&&shouldDispatch(c,h,q.text,q.style==='order')
       const result=await convene(c,h,q.text,s,q.all,execute)
       if(execute&&result&&(/^(未执行|已启动|已请来|已列入|持续委任|过回合|已请求|已停止|已撤销)/.test(result)||h.grant||h.turnRequest))return result.split(' · 【')[0].slice(0,180)
       return
    }
    ensure(!preview,'请先进入单人战役或遭遇战。')
    if(q.op==='portrait'){
       const person=people(c).find(a=>seatCode(c,a.id)===q.code)
       ensure(person,changed)
       h.role=person.id;h.mode='card'
       await visit(c,h,q.next?'portrait':'two',s)
    }else if(q.op==='recall')await visit(c,h,'recall',s)
    else if(q.op==='decide'){
       ensure(docket(c,h).some(o=>o.key===q.key&&o.pass),'该申请已变化，请打开最新批件。')
       h.mode='orders';h.at=q.key
       await visit(c,h,q.pass?'one':'two',s)
    }
    return h.note
 }
 async handle(input:unknown){
    if(this.closed)return
    const obj=input as {epoch?:string,op?:unknown}
    try{
       const parsed=incoming.safeParse(obj)
       ensure(parsed.success,'请核对输入内容和消息长度。')
       const q=parsed.data
       if(q.op==='services'){this.config();return}
       if(q.op==='cancel'){this.active?.ctl.abort();return}
       ensure(obj.epoch===this.epoch,changed)
       if(q.op==='select'){this.pick(q.code);this.push(true);return}
       if('code' in q)ensure(q.code===this.thread(),changed)
       if(q.op==='older'){
          const messages=this.room()?.messages||[],before=messages.findIndex(m=>m.id===q.before)
          if(before>0)this.cutoff.set(q.code,messages[Math.max(0,before-46)].id)
          this.push(true);return
       }
       const recall=q.op==='recall'||q.op==='say'&&this.book.source==='encounter'&&immediateRecall(q.text)
       if(recall&&this.active){
          this.active.ctl.abort()
          // Preempt a slow model, but never release the global lock twice.
          this.active=undefined
          this.shared.delete(this.book.id)
       }
       ensure(!this.active&&!this.shared.has(this.book.id),'本档正在处理上一条消息。可以先编辑草稿，或停止回复。')
       if(q.op==='save'){
          const message=saveService(q.form)
          this.config(message);this.push();return
       }
       if(q.op==='rules'){
          setRules(q.rules)
          this.config('审批策略已保存。');this.push();return
       }
       const epoch=this.epoch,ctl=new AbortController(),thread=this.thread(),key=this.book.id
       const live=()=>terminalScene(this.entry)
       const check=()=>{
          ctl.signal.throwIfAborted()
          const l=live()
          ensure(!this.closed&&epoch===this.epoch&&l&&(l===true||match(this.book,l)&&l.turn===this.book.turn),changed)
       }
       check()
       const fresh=this.fresh()
       ensure(fresh.turn===this.book.turn,changed)
       this.book=fresh
       check()
       const latest=select('default')
       if(latest.provider!==this.provider.provider||latest.baseURL!==this.provider.baseURL||this.services.revision!==publicServices().revision){
          this.config();this.push(true)
          throw Error('会谈服务已变更，请打开设置核对后再发送。')
       }
       ensure(people(this.book).length&&conversations(this.book,this.h).some(x=>x.code===thread),changed)
       this.active={ctl,thread};this.shared.add(key)
       const h:Hall={...this.h,note:undefined}
       const s:Seat={p:latest,signal:ctl.signal,check,live:()=>{const l=live();return l===true?null:l},
          pending:()=>{if(!ctl.signal.aborted&&epoch===this.epoch)this.refresh()},
          emit:(text,role)=>{
            if(ctl.signal.aborted||epoch!==this.epoch||!text)return
            const a=this.book.roles.find(x=>x.id===(role||h.role))
            this.emit({type:'delta',thread,text,name:a?.name||'议会',face:a?avatar(this.book,a):'group',role})
          }}
       try{
          this.emit({type:'start',thread})
          const operation=this.operate(q,h,s)
          const result=await operation
          if(!ctl.signal.aborted&&epoch===this.epoch){
             this.h.grant=h.grant;this.h.turnRequest=h.turnRequest
             if(result)this.emit({type:'notice',text:result,thread})
          }
       }catch(e){
          if(this.active?.ctl===ctl)this.emit({type:'error',text:ctl.signal.aborted?'已停止回复。已发出的指令请查阅回执。':safeNotice(e),thread})
       }finally{
          if(this.active?.ctl===ctl){
             this.active=undefined;this.shared.delete(key)
             if(!this.closed){
                this.book=this.fresh()
                this.emit({type:'end',thread})
                this.push(true)
             }
          }
       }
    }catch(e){
       this.emit({type:'error',text:safeNotice(e),rejected:true,op:obj?.op})
    }
 }
}
