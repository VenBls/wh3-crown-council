import {discussionOnly} from '../shared/chat.ts'
import {activeRole,roleSchema,seedDraft,type Campaign,type Expertise,type Role,type Room} from '../shared/model.ts'
import {realm} from '../shared/realms.ts'
import {addOrder,ensure} from './council.ts'
import {nominee} from './personnel.ts'

type Search=Expertise&{another:boolean}
const bookish=/人形(?:数据库|百科|知识库)|活(?:字典|百科|图书馆)|万事通|博物学家|博学者|历史学家|史官|编年史家|典籍官|学者|说书人|百科全书|智囊|百事通|活史书|万卷贤者/u
const specialist=/顾问|谋士|参谋|军师|专家|智库|研究员|策士|分析师|翻译官|顾问官|顾问卡|人物卡|角色卡|智者/u
export function expertRequest(text:string):Search|undefined{
 const q=text.normalize('NFKC').trim().replace(/\s+/gu,'')
   .replace(/《((?:中古)?战锤(?:世界|[123])?|全面战争:?战锤[123]?)》/gu,'$1')
   .replace(/人型(?=百科|数据库|知识库)/gu,'人形')
 if(!q||q.length>480||discussionOnly(q)||/[?“”「」『』"《》]|别(?:给|找|去|帮|替|再|请|招|叫|让|派|创|建)|不要|不必|不用|不想|不许|不需要|不准|没让|先不|暂不|暂缓|取消|禁止|如果|假如|假设|能不能|能否|可否|是否|要不要|举例|怎么|请问|想问一下|讨论|推荐一下|提名但|只(?:要|给)?(?:推荐|提名|列出)|[吗么呢][.!。]*$/u.test(q)||/^别/u.test(q))return
 const m=/^(?:@[^,:]{1,20}[,:]?)?(?:(?:请|让)?(?:议会秘书|首席秘书|秘书官?|组织部长?|组织官)[,:、]?)?(?:(?:你|赶紧|请你|请|给朕|替朕|为朕|帮朕|给我|替我|为我|帮我|去|来|再|另|立即|现在|安排|专门|直接|先|(?:到|在|从)?(?:全世界|全球|全中古战锤(?:世界)?|整个中古战锤世界|整个旧世界|世界各地))){0,8}(?:物色|寻访|寻觅|搜罗|网罗|寻找|找来|找|招募|延揽|招揽|聘请|聘用|聘|雇用|招来|请来|请一(?=[位个名])|新建|创建|建一(?=[张个名位])|生成|招一个|招一位|设立|委任|任命|配一(?=[位个名]))(.+)$/u.exec(q)
 if(!m||(!bookish.test(m[1])&&!specialist.test(m[1])))return
 const desc=m[1].replace(/^(?:(?:一|1)?[位名张个]|个|一名叫|一位叫|一个叫)/u,'')
 if(/(兵牌|省长|镇长|市长|总督|率领军团|财政大臣|新秘书|城镇建设排队|过回合|结束回合|并(?:且)?(?:下令|命令|攻击|执行|建造|拨款))/.test(desc))return
 const lore=/人形(?:数据库|知识库|百科)|史官|历史|世界史|中古|全战战锤|战锤世界|各族|万事通|百科|博学|旧世界|编年史|传说|设定|典籍|活字典|图书馆|百事通|活史书|学者|万卷贤者/u.test(desc)||/^(?:智囊|智者)[。!]*$/u.test(desc)
 const subject=lore?'中古战锤世界史':desc.split(/[,。;!]/u)[0].slice(0,90)||'专门咨询'
 return {field:lore?'lore':'custom',subject,another:/再(?:给我|给朕)?(?:找|招|请|创建|建|聘)|另一|另[找聘招请]|第二[个位名张]|新的一[个位名张]/u.test(q)}
}

export function canIntroduce(c:Campaign,a:Role){
 return activeRole(c,a)&&a.kind==='strategy'&&!a.expert&&['秘书','组织'].includes(a.duty)&&
  !/^[rp]:/.test(a.scope)&&!c.offices.some(x=>x.id===a.dept&&/^[rp]:/.test(x.scope))
}
export function acquaintance(c:Campaign,request:Search){
 if(request.another)return {}
 const fits=(a:Role)=>a.expert?.field===request.field&&a.expert.subject===request.subject
 const hired=c.roles.find(x=>activeRole(c,x)&&fits(x))
 const waiting=c.orders.find(o=>o.type==='hire'&&o.turn===c.turn&&['pending','passed'].includes(o.status)&&o.candidate&&fits(o.candidate))
 return {hired,waiting}
}
const titles:Record<string,string>={hef:'白塔博学士',dwf:'长须记史官',grn:'故事大只佬',skv:'秘闻抄写员',emp:'宫廷史官',cth:'龙庭史官',bst:'兽群传说者',vmp:'夜廷掌故官',def:'秘卷保管者'}
export function applicant(c:Campaign,owner:Role,request:Search){
 ensure(canIntroduce(c,owner),'请交给本方秘书或组织官物色人选。')
 const kit=realm(c.race),lore=request.field==='lore'
 const post=lore?(titles[kit.key]||'万卷贤者'):'特聘顾问'
 const office=c.offices.find(x=>x.id===owner.dept)||{id:'',scope:'全境',name:kit.offices[0],job:'',notes:'',parent:'',budget:0}
 const a=nominee(c,office,post)
 a.expert={field:request.field,subject:request.subject}
 a.job=lore?'通晓诸族兴衰、人物与地理。考据时辨明史书记载、战役见闻和推测。只作咨询。':'专研'+request.subject+'。先给结论与依据，存疑时直说。仅供咨询。'
 a.voice=(lore?'常用简短典故回答，以出处驳斥道听途说。':'')+a.voice
 a.bio='由'+owner.name+'引荐，受邀在'+kit.assembly+'答疑。'
 a.boss=owner.id
 return a
}
type Design=Pick<Role,'name'|'title'|'job'|'voice'|'bio'>
export function introduce(c:Campaign,r:Room,owner:Role,a:Role,design?:Design){
 ensure(a.expert&&canIntroduce(c,owner),'请重新核对本次引荐。')
 const clean=(s:string,n:number)=>Array.from(s.replace(/[\p{Cc}\p{Cf}<>[\]|]/gu,'').trim()).slice(0,n).join('')
 if(design){
   const name=clean(design.name,16),title=clean(design.title,12)
   if(name.length>=2&&!/[@＠/,，:：。]/.test(name)&&!c.roles.some(x=>x.name===name)&&!c.orders.some(o=>o.candidate?.name===name))a.name=name
   if(a.expert.field!=='lore'&&title&&!/秘书|将军|司令|领主|主席|部长|总督/.test(title))a.title=title
   a.job=clean(design.job,140)||a.job
   a.bio=clean(design.bio,140)||a.bio
   a.voice=clean(design.voice,140)||a.voice
 }
 const base=a.title
 let i=1
 while(c.roles.some(x=>!x.archived&&x.dept===a.dept&&x.title===a.title)||c.orders.some(o=>['pending','passed'].includes(o.status)&&o.candidate?.title===a.title))a.title=base+'·'+(++i)
 roleSchema.parse(a)
 const d=seedDraft('hire',owner.id,a.title,a.job)
 d.target=a.name
 const o=addOrder(c,r,d)
 o.candidate=a
 return o
}
