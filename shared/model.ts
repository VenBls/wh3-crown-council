import {voiceOf,localNames,regime,type Regime} from './realms.ts'
export {raceKeys} from './realms.ts'
import {z} from 'zod'
export const stages=['汇报','讨论','裁决','休会'] as const
export const duties=['秘书','组织','将军','内政','外交','军事','科技','地方','副官','队长','自定义'] as const
export const battleSteps={start:'开始战斗',finish:'结束战斗',return:'返回大地图'} as const
import type {StaffReport} from './forces.ts'
export const types={campBuild:'营地建设',muster:'查看招募',recruit:'招募部队',skill:'领主技能',stance:'军团姿态',treaty:'外交答复',research:'科技研发',siege:'进攻城镇',cityResult:'确认城战战损',occupy:'占领城镇',battleStep:'战场阶段',notice:'查收通知',ruling:'事件裁决',prize:'战后处置',march:'军团行军',assault:'军团进攻',fight:'进入实时战斗',resolve:'自动结算',endTurn:'结束游戏回合',reserve:'保留金政策',build:'建设排队',edict:'行省戒律',invest:'城镇投资',tax:'行省税令',hire:'任命下属',staff:'组织任免',manage:'行省自动建设',report:'呈交报告',plan:'规划备忘',group:'部队编组',guard:'守卫模式',delegate:'游戏 AI 临时守点',move:'编队机动',patrol:'往返巡逻',engage:'接敌'} as const
export const id=z.string().regex(/^[a-z0-9-]{1,80}$/)
export const short=z.string().trim().min(1).max(80)
export const roleSchema=z.object({
 name:short,title:short,kind:z.enum(['strategy','battle']),duty:z.enum(duties),
 voice:z.string().max(700), job:z.string().max(1000),scope:z.string().max(100),boss:z.string().max(80),avatar:z.number().int().min(0).max(21),seal:z.boolean().optional(),
 dept:z.string().max(80).default(''),bio:z.string().max(800),portrait:z.string().regex(/^(?:|[a-f0-9]{64})$/).default('')
})
export type Expertise={field:'lore'|'custom',subject:string}
export type Role=z.infer<typeof roleSchema>&{expert?:Expertise,dialogueProfiles?:Record<string,DialogueProfile>,gallery?:string[],legend?:import('./legends.ts').LordEntry,id:string,archived?:boolean,exit?:string}
export const brief=z.object({
 type:z.enum(['campBuild','muster','recruit','skill','stance','treaty','ruling','research','siege','cityResult','occupy','battleStep','notice','prize','march','assault','resolve','fight','endTurn','reserve','build','edict','invest','tax','hire','staff','manage','report','plan','group','guard','delegate','move','patrol','engage']),
 title:short,owner:id,target:z.string().max(180),amount:z.number().int().min(0).max(999999999),
 detail:z.string().max(1200),units:z.array(z.string().min(1).max(90)).max(80),enable:z.boolean()
})
export type Draft=z.infer<typeof brief>
// The server freezes the exact nominees, posts and reports before the chair signs.
// These actions do not belong to the public order schema or game mailbox.
export type PersonnelAction=
 |{kind:'policy',regime:Regime,depth:Depth}
 |{kind:'office',office:Office}
 |{kind:'attach',office:string,parent:string}
 |{kind:'budget',office:string,cap:number,spent:number,committed:number}
 |{kind:'meeting',key:string,members:string[],title:string,topic:string}
 |{kind:'post',person:Role,office:string,title:string,boss:string,reason:string}
 |{kind:'release',who:string}
 |{kind:'reportTo',who:string,boss:string}
 |{kind:'army',assignment:Charge}
 |{kind:'revoke',key:string}
export type SlateRow={title:string,detail:string,who?:string,avatar?:number,portrait?:string}
export type Slate={signature:string,request:string,actions:PersonnelAction[],rows:SlateRow[],summary:string}
export function organizationSheet(slate?:Slate){return !!slate?.actions.some(a=>a.kind==='budget'||a.kind==='attach'||a.kind==='meeting')}
export type Order=Draft&{releaseGroup?:string,commandedBy?:{person:string,name:string},budgetOffice?:string,forwardedBy?:string,slate?:Slate,steward?:string,delegated?:boolean,route?:string,automation?:string,observation?:ActionObservation,id:string,room:string,turn:number,at:number,status:'pending'|'passed'|'declined'|'simulated'|'local'|'sent'|'confirmed'|'failed'|'unknown'|'returned',candidate?:Role,prior?:string,comment?:string,revisionOf?:string,result:string,session?:string,deadline?:number,doneAt?:number}
export type FieldRequest={session:string,owner:string,units:string[],policy:keyof typeof policies}
export type Message={calls?:import('./usage.ts').ModelCall[],request?:FieldRequest,id:string,client?:string,recipients?:string[],recipientNames?:string[],discuss?:boolean,debate?:string,debateAgenda?:string,role:string,body:string,at:number,turn:number,stance?:string,source?:string,name?:string,title?:string,avatar?:number,portrait?:string,seal?:boolean}
export type Room={id:string,consulted?:'started'|'done',mode:'council'|'private'|'team'|'battle',title:string,topic:string,members:string[],queue:string[],stage:typeof stages[number],turn:number,messages:Message[],memory:string,compressed:number,unread:number}
export type Project={key:string,name:string,slot:number,cost:number,turns:number,development?:number}
export type Edict={key:string,name:string,effects?:string[]}
export type Relation={a:string,b:string,state:'ally'|'war'}
export type Town={forecast?:number,works?:{key:string,name:string,slot:number,turns?:number,paused?:boolean}[],snapshot?:boolean,projects?:Project[],edicts?:Edict[],edictKey?:string,selectedEdictKey?:string,selectedEdict?:string,full?:boolean,provinceIncome?:number,siege?:boolean,major?:boolean,capital?:boolean,order?:number,garrison?:number,managed?:boolean,buildings?:string[],wealth?:number,capacity?:number,growth?:number,surplus?:number,corruption?:string,plague?:boolean,edict?:string,provinceSize?:number,provinceMembers?:string[],key:string,name:string,level?:number,province?:string,exempt?:boolean}
export type BattleLine={at:number,kind:string,body:string,keys:string[]}
export type Muster={kills?:number,initial?:number,key:string,name:string,first:number,last:number,min:number,losses:number,gains:number,entered:number,seen:number,present:boolean,joined:boolean}
export type BattleRecord={since:number,last:number,from:string,finished?:number,roster:Muster[],gaps:number,seq:number}
export type Tile=[number,number,number|null,string,boolean|null]
export type Terrain={step:number,cells:Tile[]}
export type Elevation={height?:number,surface?:string}
export type Sight=Elevation&{key:string,name:string,x:number,z:number,men:number,moving?:boolean,melee?:boolean,routing?:boolean,valid:boolean}
export type LastSeen=Sight&{seen:number}
export type BattleInfo={step?:keyof typeof battleSteps,result?:{verdict?:'win'|'loss'|'draw',initial?:number,remaining?:number,opposingInitial?:number,opposingRemaining?:number,duration?:string},version?:number,enemies?:Sight[],phase:string,speed?:number,quest?:string,title?:string,isQuest:boolean}
export type Unit=Elevation&{rosterKey?:string,x?:number,z?:number,initial?:number,kills?:number,ammo?:number,exposed?:boolean,leaseKey?:string,leaseSeconds?:number,men?:number,script?:boolean,moving?:boolean,routing?:boolean,melee?:boolean,key:string,name:string,guard?:boolean,active?:boolean,canGuard?:boolean,leased?:boolean,auto?:boolean}
export const office=z.object({name:short,scope:z.string().max(100),job:z.string().max(500),parent:z.string().max(80),budget:z.number().int().min(0).max(999999999),notes:z.string().max(800)})
export type Office=z.infer<typeof office>&{id:string}
export type Group={id:string,name:string,owner:string,units:string[],job:string}
export type Tenure={id:string,office:string,post:string,person:string,from:number,until?:number,reason:string}
export const depths={off:'关闭政务',central:'中央议会',province:'行省班子',town:'城镇班子'}
export type Depth=keyof typeof depths
export type ProvinceReading={name:string,forecast?:number,order?:number,income?:number,owned:number,total?:number}
export type Finance={resources?:import('./resources.ts').Resource[],influence?:number,provinces?:ProvinceReading[],turn:number,gold:number|null,income:number|null,reserve:number,count:number,at:number}
export type Discovery={key:string,name:string,turns:number}
export type Research={busy:boolean,current?:Discovery,available:Discovery[]}
export type RivalTown={key:string,name:string,owner:string,faction:string,x:number,y:number}
export type Hostile={key:string,character:string,faction:string,name:string,x:number,y:number}
export type Encounter={region?:string,city?:string,id:string,origin?:string,turn:number,side:'attack'|'defend',attacker:string,defender:string,attackForce:string,defendForce:string,opponent:string,kind:string,stage:'pending'|'post'|'closed',options?:{key:string,name:string}[],auto:boolean,manual:boolean,mode?:'auto'|'real'|'none',result?:'win'|'loss'|'draw',losses?:number,opposing?:number}
export type Origin={id:string,turn:number,attacker:string,defender:string}
export type Force={staff?:StaffReport,character?:string,x?:number,y?:number,movement?:number,snapshot?:boolean,key:string,name:string,general?:string,count:number,region?:string,threats?:number}
export type Charge={key:string,who:string,job:string,policy:'manual'|'watch'|'request',from:number,until?:number,forceName:string}
export type Campaign={resources?:import('./resources.ts').Resource[],lifeSeen?:string[],unions?:import('./legends.ts').LifeEvent[],savedLords?:import('./legends.ts').LordRead[],influence?:number,research?:Research,targets?:RivalTown[],events?:{turn:number,kind:'疆域'|'政令'|'见闻'|'外交'|'人物',person?:string,battle?:import('./legends.ts').BattleMark,skill?:string,title:string,body:string,ref?:string,orderRef?:string}[],encounters?:Encounter[],hostiles?:Hostile[],origin?:Origin,terrain?:Terrain,lostContacts?:LastSeen[],report?:BattleRecord,telemetry?:number,journal?:BattleLine[],battle?:BattleInfo,supplement?:{file:string,token:string,turn:number,at:number,towns:Town[],armies:Force[]},parent?:string,relations?:Relation[],seenEvents?:string[],armies:Force[],commissions:Charge[],regime?:Regime,depth:Depth,ledger:Finance[],outcomes:{turn:number,win:boolean,text:string,source?:'chair'|'game'}[],personaEvents:boolean,tenures:Tenure[],lost:Town[],
 id:string,name:string,race:string,faction:string,map:string,turn:number,source:'demo'|'save'|'manual'|'encounter'|'live',
 gold:number|null,income:number|null,armyCount:number|null,reserve:number,towns:Town[],units:Unit[],groups:Group[],news:string[],
 offices:Office[],roles:Role[],rooms:Room[],orders:Order[],note:string,
 file?:string,digest?:string,token?:string,multi?:boolean,version?:string,session?:string,warning?:string,
 rev:number,created:number
}
export type Summary={origin?:Origin,parent?:string,date?:number,ended?:boolean,outcome?:'win'|'loss'|'draw'}&Pick<Campaign,'id'|'name'|'race'|'source'|'turn'|'map'|'file'|'faction'|'session'>
export type TurnControl={state:'ready'|'warn'|'blocked',count:number,notification:string,title:string}
export type DilemmaOption={key:string,title:string,effect:string,reason:string,enabled:boolean}
export type Ruling={id:string,key:string,turn:number,title:string,selection:string,effect:string}
export type GameNotice={id:string,kind:'event'|'advice'|'tutorial'|'dilemma',title:string,text:string,ready:boolean,options?:DilemmaOption[]}
export const treaties={nap:'互不侵犯协议',trade:'贸易协定',military:'军事同盟',defensive:'防御同盟',vassal:'附庸关系',peace:'和平条约'}
export type Treaty={visit?:string,id:string,turn:number,party:string,name:string,key:keyof typeof treaties,state:'agreed'|'ended',offered:'them'|'us'}
export type Visit={ours?:string[],theirs?:string[],leader?:string,simple?:boolean,id:string,party:string,name:string,terms:string[],responding:boolean}
export type Live={map?:string,resources?:import('./resources.ts').Resource[],lords?:import('./legends.ts').LordSheet,rejections?:{id:string,turn:number,party:string}[],visit?:Visit,treaties?:Treaty[],influence?:number,rulings?:Ruling[],research?:Research,targets?:RivalTown[],capture?:{id:string,region:string,name:string,review?:boolean,option?:string},notice?:GameNotice,encounters?:Encounter[],hostiles?:Hostile[],origin?:Origin,unlinked?:boolean,terrain?:Terrain,battle?:BattleInfo,control?:TurnControl,kind:'campaign'|'battle',session:string,token:string,faction:string,turn:number,at:number,seq:number,active:boolean,gold:number|null,income:number|null,towns:Town[],units:Unit[],armies?:Force[],relations?:Relation[],victories?:{key:string,turn:number,win:boolean,name:string}[]}
export const prefs=z.object({requestUsage:z.boolean().optional(),provider:z.enum(['offline','codex','openai','compatible']),baseURL:z.string().trim().max(280).default(''),compatModel:z.string().trim().max(120).default(''),imageModel:z.string().trim().max(100).default('gpt-image-2.5-flare'),imageHost:z.enum(['codex','openai','compatible']).default('codex'),model:z.string().trim().regex(/^[A-Za-z0-9._:-]{0,90}$/),apiModel:z.string().trim().regex(/^[A-Za-z0-9._:-]{1,90}$/)})
export type Reasoning='low'|'medium'|'high'|'xhigh'|'max'|'ultra'
export type DialogueProfile={model?:string,effort?:Reasoning}
export type Prefs=z.infer<typeof prefs>&{effort?:Reasoning}
export type MenuState={session:string,ready:boolean,request?:{id:string,file:string,stage:'sent'|'selecting'|'loading'|'matched'|'unknown'|'unlinked'|'mismatch'|'refused'|'unavailable'|'incompatible'|'version'|'cancelled'}}
export type Status={menu?:MenuState,canBoot?:boolean,connected:boolean,match:boolean,reason:string,live:Live|null,gameDir:boolean,installed:boolean,mod?:'companion'|'missing'|'other'|'legacy'|'disabled'|'enabled'|'unknown'}
export type ActionObservation={acceptedAt?:number,moved?:boolean,stops?:number,melee?:boolean,routed?:boolean,finished?:number,holding?:boolean}
export type Wing={name:string,owner:string,units:string[],mobile:boolean}
export const policies={defend:'原地守点',engage:'主动接敌',flank:'骑兵外围机动'}
export type FieldPlan={id:string,session:string,room:string,owner:string,policy:keyof typeof policies,started:number,phase:'on'|'stopping',units:string[],wings:Wing[],failed:string[],notice:string}
export type AppState={hasTrack?:boolean,field?:FieldPlan,c:Campaign,list:Summary[],templates:Role[],settings:Prefs,hasKey:boolean,hasCompat:boolean,hasCodex:boolean,codexAuth:'chatgpt'|'key'|'none',bridge:Status}
export function seedDraft(type:Draft['type'],owner:string,title:string,detail=''):Draft{
 return {type,owner,title,detail,target:'',amount:0,units:[],enable:true}
}
export function defaultSeat(kind:Role['kind']):Omit<Role,'id'>{return {kind,name:'',title:'',voice:'',scope:'',boss:'',job:'',duty:kind==='battle'?'队长':'自定义',dept:'',bio:'',portrait:'',avatar:kind==='battle'?6:5}}
export const comma=(num:number|null)=>num==null?'—':num.toLocaleString('en-US')
export function scopeName(c:Campaign,s:string){
 if(s.startsWith('r:'))return [...c.towns,...c.lost].find(x=>x.key===s.slice(2))?.name||s.slice(2)
 return s.startsWith('p:')?s.slice(2)+'行省':s||'全境'
}
export const sourceNames={demo:'演示战役',manual:'手动战役',save:'存档快照',encounter:'独立遭遇战',live:'实机战役'}
export const mapNames:Record<string,string>={wh3_main_combi:'超凡帝国',wh3_main_chaos:'混沌魔域',wh3_main_prologue:'序章'}
export const phaseLabel:Record<Room['mode'],string>={private:'私聊',council:'常务会议',team:'专题会议',battle:'战术会议'}
export type SaveInfo={turn:number,race:string,name:string,map:string,season?:string,history?:string,gold?:number}
export type SaveRow={key:string,file:string,modified:number,size:number,location:string,info?:SaveInfo,resume?:'snapshot'|'bookmark'|'similar',check?:string}
export const statusText={pending:'待裁决',passed:'已批准',declined:'已驳回',local:'议会已办',simulated:'推演完成',sent:'等待回执',confirmed:'游戏已确认',failed:'未执行',unknown:'结果未确认',returned:'退回修改'}


export const postNames=(s:string,c?:Campaign)=>c?localNames(c.race,s,regime(c)):s.startsWith('p:')?['省长','财税官','治安官']:['市长','营造官','守备官']
export const provinces=(c:Campaign)=>[...new Set(c.towns.map(t=>t.province).filter((x):x is string=>!!x))]
export function covers(c:Campaign,s:string){
 if(s.startsWith('p:'))return c.towns.filter(t=>t.province===s.slice(2))
 if(s.startsWith('r:'))return c.towns.filter(t=>t.key===s.slice(2))
 return c.towns
}
export function activeRole(c:Campaign,a:Role){
 return !a.archived&&!a.legend?.silenced&&a.legend?.state!=='missing'&&a.scope!=='待命'&&(!/^[rp]:/.test(a.scope)||covers(c,a.scope).length>0)
}
export function mood(c:Campaign,a:Role){
 const recent=c.outcomes.filter(x=>c.turn-x.turn<=3).slice(-3)
 const last=c.orders.filter(x=>x.owner===a.id&&c.turn-x.turn<=2&&['returned','declined','confirmed','local'].includes(x.status)).slice(0,3)
 const score=recent.reduce((v,x)=>v+(x.win?1:-1)*(a.duty==='军事'?2:1),0)+last.reduce((v,x)=>v+(['returned','declined'].includes(x.status)?-1:1),0)
 return score>1?'意气风发':score>0?'振奋':score< -1?'忧心忡忡':score<0?'谨慎':'平静'
}
export function impact(c:Campaign,o:Draft&Partial<Order>){
 const city=c.towns.find(t=>t.key===o.target)
 const place=city?.province?city.province+'行省':city?.name||o.target
 const dep=c.offices.find(d=>d.id===o.target)
 switch(o.type){
 case 'treaty':case 'battleStep':case 'prize':case 'ruling':case 'notice':return o.detail||o.title
 case 'research':return o.title+' · 预计 '+o.units[0]+' 回合 · 空闲时开始研究'
 case 'cityResult':case 'occupy':return o.detail
 case 'campBuild':case 'muster':case 'recruit':case 'skill':case 'stance':return o.detail
 case 'siege':return '军团 #'+o.units[0]+' 进攻 '+(c.targets?.find(t=>t.key===o.target)?.name||o.target)+'，是否接战由游戏裁定。'
 case 'march':return '军团 #'+o.units[0]+' 行军至大地图 ('+o.target+')，实际行程取决于剩余行动力。'
 case 'assault':return '军团 #'+o.units[0]+' 进攻可见敌军 #'+o.target+'，抵达后另行决定战斗方式。'
 case 'fight':return '载入此战实时战场，保留玩家指挥权。'
 case 'resolve':return '交由游戏自动计算本场战果，跳过实时战场。'
 case 'endTurn':return '已请求游戏结束玩家回合，等候下次我方回合开始。'
 case 'build':return city?.name+' · '+(city?.projects?.find(x=>x.key===o.units[0])?.name||o.title)+' · 第 '+(Number(o.units[1])+1)+' 槽，'+comma(o.amount)+' 金币'+(o.units[3]?'，行省人口盈余 '+o.units[3]:'')+'，预计 '+o.units[2]+' 回合'
 case 'edict':return place+' · '+(city?.edicts?.find(x=>x.key===o.units[0])?.name||o.title)+'，以游戏生效回合为准'
 case 'tax':return place+' · '+(o.enable?'免征税款':'恢复征税')+'，涉及我方 '+(city?.province?c.towns.filter(t=>t.province===city.province).length:1)+' 座城镇'
 case 'manage':return place+(o.enable?' 开启':' 关闭')+'自动建设，涉及我方 '+(city?.province?c.towns.filter(t=>t.province===city.province).length:1)+' 座城镇'
 case 'staff':return o.slate?.summary||(dep?.name||scopeName(c,o.target))+' · '+(o.candidate?.name||c.roles.find(x=>x.id===o.detail)?.name||o.detail||'由组织部提名')+' 出任'+o.title
 case 'reserve':return '保留 '+comma(o.amount)+' 金币，'+(c.gold!=null?'可议预算 '+comma(Math.max(c.gold-o.amount,0))+'。':'')+'仅约束议会预算'
 case 'invest':return '向'+city?.name+'拨付 '+comma(o.amount)+' 金币'
 case 'move':case 'patrol':case 'engage':return (o.type==='engage'?'接敌 · 敌军 #'+o.target:o.type==='move'?'机动至 ('+o.target+')':'在 ('+o.target.split(',').slice(0,2).join(',')+') 与 ('+o.target.split(',').slice(2).join(',')+') 间巡逻')+' · 约 45 秒 · '+o.units.map(x=>'#'+x).join('、')
 case 'delegate':return (o.enable?'交给游戏 AI 以首队当前位置为中心守点，半径 50，约 45 秒后收回':'收回指定部队的临时指挥权')+' · '+o.units.map(x=>'#'+x).join('、')
 case 'guard':case 'group':return (o.type==='guard'?(o.enable?'开启':'关闭')+'守卫模式':o.releaseGroup?'解除编组':'分配编组')+' · '+o.units.map(x=>'#'+x).join('、')
 case 'hire':return '任命 '+o.target+' · '+o.title
 default:return o.detail||types[o.type]
 }
}
export const culture=voiceOf

export const engineAction=(s:string)=>['campBuild','muster','recruit','skill','stance','treaty','ruling','research','siege','cityResult','occupy','battleStep','notice','prize','march','assault','resolve','fight','guard','delegate','move','patrol','engage','tax','manage','build','edict','endTurn'].includes(s)
export const localAction=(s:string)=>['tax','manage','invest','build','edict'].includes(s)
export const inBattle=(s:string)=>['group','guard','delegate','move','patrol','engage'].includes(s)

export function strength(r?:BattleRecord){
 const rows=r?.roster||[]
 const sum=(f:(m:Muster)=>number)=>rows.reduce((s,m)=>s+f(m),0)
 const initial=sum(m=>m.joined?0:m.first),joined=sum(m=>m.joined?m.first:0),last=sum(m=>m.last)
 const missing=rows.filter(m=>!m.present&&m.last>0).length
 const kills=rows.some(m=>m.kills!=null)?sum(m=>m.kills??0):null
 const onList=sum(m=>m.present?m.last:0)
 return {initial,joined,last,onList,kills,losses:sum(m=>m.losses),gains:sum(m=>m.gains),net:initial+joined-last,missing}
}
