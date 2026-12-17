import type {Campaign,Room} from '../shared/model.ts'
import {labels} from './paths.ts'
import {loreKey,sections} from './lore-sources.ts'

export type Entry={section:string,name:string,body:string,questLord?:string}
const plain=(s:string)=>s.replace(/\[\[[^\]]{0,300}\]\]|\{\{[^}]{0,300}\}\}|<[^>]{0,120}>/gu,'').replace(/\\n|\s+/gu,' ').trim()
export function library(source:ReadonlyMap<string,string>){
 // Prefer a named, full entry over a loading-screen repeat. Keep the
 // localized lord associated with a quest only when the keys agree.
 const cast=new Map<string,string>(),unique=new Map<string,Entry>()
 for(const [key,value] of source){
   const m=/^land_units_onscreen_name_wh[23]?_[^_]+_([a-z]{3})_cha_(.+?)(?:_\d+)?$/.exec(key)
   if(!m||!value||!/\p{Script=Han}/u.test(value))continue
   const id=m[1]+'_'+m[2]
   const name=plain(value).slice(0,48),previous=cast.get(id)
   cast.set(id,previous===undefined||previous===name?name:'')
 }
 const priority=new Map<string,number>(sections.map(([,section],i)=>[section,i]))
 function lord(key:string){
   let tail=key.split(/_qb_(?:ie_)?/)[1]
   while(tail?.includes('_')){
     tail=tail.slice(0,tail.lastIndexOf('_'))
     if(cast.has(tail))return cast.get(tail)
   }
 }
 for(const [key,value] of source){
   if(!loreKey(key))continue
   const pair=sections.find(s=>key.startsWith(s[0]))
   if(!pair)continue
   const [prefix,section,names]=pair
   const body=plain(value.slice(0,6000))
   if(body.length<10||!/\p{Script=Han}/u.test(body))continue
   const prior=unique.get(body)
   if(prior&&priority.get(prior.section)! <= priority.get(section)!)continue
   const title=names&&plain(source.get(names+key.slice(prefix.length))||'')
   const name=(title&&/\p{Script=Han}/u.test(title)?title:'').slice(0,32)
   const questLord=section.startsWith('任务')?lord(key):undefined
   unique.set(body,{section,name,body,...(questLord?{questLord}:{})})
 }
 return [...unique.values()]
}
let entries:Entry[]|undefined
const open=()=>entries??=library(labels())
// Search only the texts the player has installed. Aliases affect lookup,
// never the text shown in the source viewer.
const canonical=(s:string)=>s.normalize('NFKC').replaceAll('十三人议会','十三议会').replaceAll('胡须之战','长须之战').replaceAll('马勒基斯','马雷基斯')
const more=/^(?:继续|再讲|接着|再说|按刚才|请接着|刚才|这件事|此事|他(?:[和与跟的们呢是有在还为叫]|$)|她(?:[和与跟的们呢是有在还为叫]|$)|那[他她它]|[这那]件|[这那]位|那个|承接|然后呢|详细点|展开说)/u
const strip=(s:string)=>s.replace(/^(?:只讨论|请问|听说|据说|请你|帮我|请查一下|给我讲讲|我想知道|给朕讲讲)/u,'').replace(/(接着讲|接着|继续|再讲|再说|详细|展开说|说说|告诉我|记载|查证|查阅|出处|提到|讲讲|能否|为什么|怎么|什么|介绍|有关|关于|为何|到底|哪里|时候|一个|上一问|如何|又是|之间|有何|是否|曾经|有没有|哪些|有什么|来历|背景|故事|历史|传说|关系|由来|究竟|这位|那位|这件|那件|那个|这个|我们|现在|当时|那场|因此|里面|只讨论|战锤|世界|游戏|本局|本档|已经|发生|事情|可以|还有|最近|了解|神器|叫什么|名字|回事|然后呢|详细点|他们|她们|那他|那她|那它|谁|换个话题|挑一位|一位|种族|传奇领主|请教|原文|刚才|话题|补充|具体细节|他的往事|讲一段|一件|最值得记住|这段|因何而起)/gu,' ')
function terms(query:string){
 const tokens=strip(query).split(/[^\p{Script=Han}a-zA-Z0-9·]+|[是的为与和在有去或从及哪个请下]/u)
 const exact=new Set(tokens.filter(t=>t.length>1))
 const result=new Set<string>()
 for(const token of exact){
   // Keep a name intact wherever possible. A substring of a long word
   // (e.g. "矮人" in "白矮人") cannot identify a different person.
   result.add(token)
   for(let i=0;i<token.length-1&&result.size<80;i++){
     for(let j=3;j<token.length-i+1&&j<=10;j++){
       const part=token.slice(i,i+j)
       if(token.length>part.length&&/王子|国王|领主|先知|将军|女王|皇帝|法师|巫师|大帝|公主|王后|神殿|之战|议会|骑士|祭司|神官|矮人|精灵|鼠人|兽人|勇士|权杖|之剑/u.test(part.slice(-2)))continue
       result.add(part)
     }
   }
 }
 return {exact,needles:[...result].sort((a,b)=>b.length-a.length)}
}
function excerpt(body:string,match:string,second?:string){
 const sentences=body.split(/(?<=[。！？])/u)
 let hit=sentences.findIndex(s=>s.includes(match)&&(!second||s.includes(second)))
 if(hit<0)hit=Math.max(0,sentences.findIndex(s=>s.includes(match)))
 let quote=sentences[hit]
 // A pronoun at the beginning of a sentence may refer to the person
 // named in the preceding sentence. Include it when it fits.
 if(hit&&/^(?:[『「“]?\s*)?(?:他|她|它|这位|该)/.test(quote)&&sentences[hit-1].length+quote.length<=138)quote=sentences[hit-1]+quote
 if(quote.length<46&&sentences[hit+1])quote+=sentences[hit+1]
 if(quote.length>144){
    const start=Math.max(0,quote.indexOf(match)-38)
    quote=(start?'…':'')+quote.slice(start,start+138)+(quote.length>start+138?'…':'')
 }
 return quote.trim().replace(/^[』」”]+\s*/u,'')
}
export function searchLore(query:string,rows:Entry[]=open()){
 const q=canonical(query.slice(0,180))
 const {exact,needles}=terms(q)
 if(!needles.length)return []
 const item=/神器|武器|装备|法宝|宝物|佩剑|铠甲|盔甲|佩戴|护甲|拿的剑/u.test(q)
 const person=/领主|名将|人物|王子|谁|身世|生平|事迹/u.test(q)
 const family=/关系|兄弟|家族|亲属|姐妹|血缘|身世/u.test(q)
 const good:{score:number,match:string,row:Entry,second?:string}[]=[]
 for(const row of rows){
   const quote=row.section==='载入引文'
   const name=quote?'':row.name
   const match=needles.find(t=>name.includes(t)||row.body.includes(t))
   if(!match)continue
   const titled=exact.has(name)
   const early=row.body.indexOf(match)
   let score=Math.min(match.length,8)*9+(exact.has(match)?14:0)+(titled?25:name.includes(match)?6:0)
   if(early>=0&&early<34)score+=5
   if(quote)score-=7
   if(early===0&&row.section==='领主传记')score+=8
   if(titled&&row.section==='地标志')score+=38
   if(/来历|起源|由来|渊源/.test(q)&&/种族/.test(q)&&row.section==='领主传记'&&early>=0&&early<120)score+=15
   if(/宿敌|恩怨|旧怨|反目/.test(q)&&/^(?:领主传记|种族介绍|派系源流)$/.test(row.section)&&
      /同属一个种族|分裂|世仇|宿敌|深仇|宿怨|不共戴天/.test(row.body))score+=28
   if(person||exact.size===1&&!item){
     if(row.section==='领主介绍'||row.section==='领主传记'&&early>=0&&early<140)score+=12
     if(early>=0&&early<12&&row.section==='兵种与人物志')score+=10
   }
   if(family){
     if(row.section==='兵种与人物志')score+=14
     if(/双胞胎|兄弟|姐妹|孪生|后裔|之子|之女|血亲|父亲|母亲|家族/.test(row.body))score+=12
   }
   if(/种族|我族|族人/.test(q)&&row.section==='种族介绍'&&titled)score+=16
   if(/宿敌|恩怨|旧怨|仇|战争|反目/.test(q)&&/宿敌|恩怨|旧怨|仇|战争|交战|之战|世仇/.test(row.body))score+=12
   if(/任务/.test(q)&&/^任务/.test(row.section))score+=12
   if(item){
     if(row.section==='任务缘起'||row.section==='任务战斗')score+=18
     if(row.section==='物品与随从')score+=10
     if(name&&row.body.includes(name))score+=10
     if(row.questLord?.includes(match))score+=60
   }
   const second=needles.find(t=>!match.includes(t)&&exact.has(t)&&(row.body.includes(t)||name.includes(t)))
   if(second)score+=18+Math.min(5,second.length)*6
   if(second&&row.body.slice(0,66).includes(match)&&row.body.slice(0,66).includes(second))score+=10
   good.push({row,score,match,second})
 }
 const results:Entry[]=[],seen=new Set<string>()
 for(const {row,match,second,score} of good.sort((a,b)=>b.score-a.score)){
    if(results.length===3||score<good[0].score*0.65)break
    const body=excerpt(row.body,match,second)
    if(seen.has(body)||item&&row.name&&results.some(e=>e.name===row.name))continue
    seen.add(body)
    results.push({name:row.name,section:row.section,body})
 }
 return results
}
export const referenceRequest=(s:string)=>/^查阅上一问的本地典籍[。!！]?$/u.test(s.trim())
export function references(c:Campaign,r:Room,ask:string,rows?:Entry[]){
 const questions=r.messages.filter(x=>x.role==='chair'&&!referenceRequest(x.body))
 const reading=referenceRequest(ask)
 let q=reading?questions.pop()?.body||'':ask
 if(!q)return []
 // Resolve short follow-ups within this room only. Don't treat the model's
 // own suggestions or page-turn requests as sources of a new subject.
 if(more.test(q)){
    const chain=[q.slice(0,64)]
    for(const item of questions.slice(-12).reverse()){
       const last=item.body.trim()
       if(!more.test(last)){chain.unshift(last.slice(0,100));break}
       if(chain.length<3&&!/^(?:继续|接着讲|再讲|再说|然后呢)[。！？]*$/.test(last))chain.unshift(last.slice(0,48))
    }
    q=chain.join(' ')
 }
 if(/^(?:本局|本档|这局|这一局)/.test(q)&&/大事|已核实|战役记录/.test(q)){
    return (c.events||[]).filter(e=>['疆域','外交','见闻'].includes(e.kind)).slice(-3).reverse().map(e=>({
       section:'本档见闻',name:'第 '+e.turn+' 回合',body:e.title.slice(0,124)
    }))
 }
 if(/我族|本族|我们的族人|我方种族|我们一族/u.test(q)){
    const lord=c.roles.find(a=>a.legend&&!a.archived&&a.legend.state!=='missing')
    if(lord&&/领主|名将|人物/.test(q))q=lord.name+' '+q
    else q=c.race+' '+q.replace(/本族|我族/gu,'种族')
 }
 return searchLore(q,rows)
}
// An optional field of the chat reply, scoped to this one question. The
// game can page through it without sending another message or spending tokens.
export function folio(entries:Entry[],answer=''){
 const clean=(text:string,max:number)=>Array.from(text.replace(/[;\u0000-\u001f|]/g,' ').trim()).slice(0,max).join('')
 // Reorder the existing evidence only. A book title invented in a reply
 // cannot create a new entry or replace text from the installed pack.
 const rank=(e:Entry)=>{
   if(e.section==='本档见闻')return 0
   const title=e.name.length>1&&answer.includes(e.name)
   return (title?answer.includes('《'+e.name+'》')?4:2:0)+Number(answer.includes(e.section))
 }
 const pages=entries.slice(0,3).sort((a,b)=>rank(b)-rank(a))
 return 'B1:'+pages.map(e=>clean([e.section,e.name].filter(Boolean).join(' · '),36).replaceAll(',','，')+','+clean(e.body,150)).join(';')
}
export function localReading(c:Campaign,r:Room,ask:string,items:Entry[]){
 const again=referenceRequest(ask)
 if(!again&&/本局|本档|实机|档案|战役记录|这局|大事|这一局/.test(ask)){
   const events=c.events?.filter(e=>['疆域','外交','见闻'].includes(e.kind)).slice(-2)||[]
   return '本档第 '+c.turn+' 回合，辖有 '+c.towns.length+' 座城镇。'+(events.length?events.map(e=>'第'+e.turn+'回合 · '+e.title).join('。'):'尚无可核实的公开大事。')
 }
 if(again&&!r.messages.some(x=>x.role==='chair'&&!referenceRequest(x.body)))return '请先问一个人物、种族或神器的名字。'
 if(!items.length)return '本地典籍中没有查到对应条目。可用中文全名再问，或切换在线模型请教。'
 const head=again?'同题检索 · 游戏原文片段。':''
 return head+items.slice(0,again?2:1).map(x=>'《'+x.section+'》'+(x.name?' '+x.name:'')+' · '+x.body).join('　')
}
