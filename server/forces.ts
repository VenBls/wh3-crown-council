import {type Campaign,type Draft,type Force,type Live,type Role,type Room,type Order} from '../shared/model.ts'
import {armyOption,headcount,readiness,mayAct,optionDraft} from '../shared/forces.ts'
import {lordOf,lordTraining,studied} from '../shared/legends.ts'
import {loc} from './paths.ts'
import {unitMeasure} from './unit-counts.ts'

const numeric=(v:string,n=10000000)=>v&&/^\d{1,9}$/.test(v)&&+v<=n?+v:undefined
const bool=(v:string)=>v==='1'?true:v==='0'?false:undefined
const key=(v:string)=>!!v&&v!=='-'&&/^[\w-]{1,179}$/.test(v)?v:undefined
const label=(s:string,n=80)=>!s||s==='-'?'':s.replace(/\[\[.*?\]\]/g,'').replace(/\s+/g,' ').trim().slice(0,n)
export function forceLines(forces:Force[],line:string[]){
 const [kind,id,x,y,z,a,b,d,e,f,g,h,i]=line
 const army=forces.find(t=>t.key===id)
 if(!army||!army.character)return
 if(kind==='LEADER'&&x===army.character&&!army.staff){
   army.staff={name:label(y)||undefined,rank:numeric(z,300),points:numeric(a,200),preview:bool(b),upkeep:numeric(d),health:numeric(e,100),
     stance:key(f),pending:numeric(g,60),horde:bool(h),planning:bool(i),soldiers:[],skills:[],choices:[]}
   if(label(y))army.general=label(y)
   return
 }
 const v=army.staff
 if(!v)return
 if((kind==='ELIGIBLE'||kind==='ENLISTING')&&army.character===x&&numeric(y,160)&&z){
    const units=z==='-'?[]:z.split(',')
    if(units.length>+y||units.some(k=>!key(k)))return
    if(kind==='ELIGIBLE'&&!v.eligible&&new Set(units).size===units.length){
       v.eligible={checked:+y,units:units.map(key=>({key,name:loc(key,'unit')}))}
    }
    if(kind==='ENLISTING'&&!v.enlisting&&+y===v.pending&&+y===units.length)v.enlisting=units.map(k=>loc(k,'unit'))
 }
 if(kind==='PANEL'&&army.character===x&&numeric(y,20)!=null&&!v.muster){
   v.muster={count:+y,rates:[],queue:[]}
 }
 if(kind==='PENDING'&&v.muster&&numeric(x,20)===v.muster.queue.length+1&&+x<=v.muster.count&&key(y)&&(z==='local'||z==='global')&&numeric(a,99)!=null){
    v.muster.queue.push({mode:z,key:y,name:loc(y,'unit'),turns:+a})
 }
 if(kind==='RATE'&&v.muster&&(x==='local'||x==='global')&&key(y)&&v.muster.rates.length<250&&numeric(a)!=null&&numeric(b,50)&&numeric(d,40)){
    const free=v.horde===true&&x==='local'&&y.includes('_bst_')&&z==='0'&&a==='0'&&e==='1'
    if(!numeric(z)&&!free)return
    v.muster.rates.push({mode:x,key:y,name:loc(y,'unit'),cost:+z,upkeep:+a,turns:+b,slots:+d,...(free?{free:true}:{})})
 }
 if(kind==='REG'&&numeric(x,59)!=null&&+x<army.count&&key(y)&&label(z)&&!v.soldiers.some(t=>t.slot===+x)){
    v.soldiers.push({slot:+x,key:y,vehicle:unitMeasure(y)?.vehicles?true:undefined,name:label(z),entities:numeric(a),max:numeric(b),health:numeric(d,100),next:numeric(e,100),upkeep:numeric(f),rank:numeric(g,30),hero:bool(h),attrition:bool(i)})
 }
 if(kind==='CAMP'&&v.horde&&!v.camp){
    v.camp={surplus:numeric(x),growth:numeric(y),perTurn:z&&/^-?\d{1,7}$/.test(z)?+z:undefined,until:numeric(a,200),slots:numeric(b,60),threshold:numeric(e)||undefined,camped:bool(f),
       buildings:(d||'').split(',').filter(k=>key(k)).slice(0,60).map(k=>{const name=loc(k,'building');return name===k?'名称未核实':name})}
 }
 if((kind==='CAMPOFFER'||kind==='CAMPQUEUE'||kind==='CAMPITEM')&&v.horde&&v.camp?.slots&&numeric(x,59)!=null&&+x<v.camp.slots&&key(y)){
    const name=loc(y,'building'),camp=v.camp
    if(kind==='CAMPITEM'){
      const q=camp.built??=[]
      if(q.length<120)q.push({slot:+x,key:y,name})
    }else if(kind==='CAMPQUEUE'){
      const q=camp.queue??=[]
      if(!q.some(t=>t.slot===+x))q.push({slot:+x,key:y,name,turns:numeric(z,99),paused:bool(a)})
    }else if(camp.camped&&numeric(z)&&numeric(a,80)&&numeric(b,1000)!=null&&camp.surplus!=null&&+b<=camp.surplus){
      const q=camp.projects??=[]
      if(q.length<240)q.push({slot:+x,key:y,name,cost:+z,turns:+a,development:+b})
    }
 }
 if(kind==='STANCE'&&key(x)&&label(y)&&v.choices.length<40){
   const allowed=a==='1'&&z==='0'
    const restriction=allowed||z==='1'?undefined:e==='0'?'当前地形不允许':d==='0'?'行动力不足':f==='0'?'尚未满足切换条件':undefined
    v.choices.push({key:x,name:label(y),active:bool(z),allowed,restriction,why:label(b,360)})
 }
 if(kind==='SKILL'&&v.points&&v.preview===false&&key(x)&&label(y)&&numeric(z,60)!=null&&numeric(a,60)!=null&&+z<+a&&v.skills.length<200){
   v.skills.push({key:x,name:label(y),level:+z,max:+a,effect:label(b,500),description:label(d,350)})
 }
}
// All empty horde tiles can refer to the same build. The native panel
// opens the leftmost empty tile. Fold identical quotes only. A duplicate
// quote on the *same* slot is invalid, distinct terms stay ambiguous.
export function campOffers(forces:Force[],currency:string){
 for(const army of forces){
   const camp=army.staff?.camp
   if(!camp)continue
   camp.currency=currency
   if(!camp.projects?.length)continue
   const rows=camp.projects
   camp.projects=rows.filter(x=>!camp.queue?.some(t=>t.slot===x.slot)&&
      rows.filter(t=>t.slot===x.slot&&t.key===x.key).length===1&&!rows.some(y=>
        y.slot<x.slot&&y.key===x.key&&y.cost===x.cost&&y.turns===x.turns&&y.development===x.development))
 }
}
export function checkedOption(c:Campaign,actor:Role,o:Draft,live?:Live){
 const army=(live?live.armies:c.armies)?.find(a=>a.key===o.units[0])
 if(!armyOption(o.type)||c.source!=='live'||c.multi||!c.session||!army||!mayAct(c,actor,army)||!o.enable)
   throw Error('请由本方军事主管或当前受委任的将军呈报')
 // A player can open the exact panel after the application was written.
 // Revalidate that application, and only transmit a non-selecting read.
 const base=live&&o.type==='muster'&&army.staff?.muster?{...army,staff:{...army.staff,muster:undefined}}:army
 const required=optionDraft(base,actor.id,o.type,o.target,o.units[2])
 if(o.type==='recruit'||o.type==='campBuild'){
   const funds=(live||c).gold
   if(funds==null||o.amount>0&&funds-o.amount<c.reserve)throw Error((o.type==='campBuild'?'营建':'招募')+'会动用国库保留金，请先调整预算')
 }
 if(!required||o.amount!==required.amount||required.units.length!==o.units.length||required.units.some((item,i)=>item!==o.units[i]))
    throw Error(o.type==='campBuild'?'营地、工期、报价或发展点已变，请核对后重新呈报':o.type==='recruit'?'招募队列、领主或报价有变，请按最新面板重新呈报':'军团、领主、可用点数或当前姿态已发生变化，请按最新军情重新呈报')
 return required
}
export function forceTarget(c:Campaign,live:Live,o:Order){
 const actor=c.roles.find(a=>a.id===o.owner)
 if(!actor||live.kind!=='campaign'||o.session!==live.session||live.control?.state==='blocked'||!live.control||o.delegated)
    throw Error('军团命令仅限当前战役，且须亲自批准')
 const draft=checkedOption(c,actor,o,live)
 if(draft.title!==o.title||draft.detail!==o.detail)throw Error('本案内容已改变，请重新核对')
 const [id,char,old,left]=draft.units
 if(draft.type==='muster')return [id,char].join(',')
 if(draft.type==='recruit'||draft.type==='campBuild')return [id,char,old,draft.target,draft.amount,...draft.units.slice(3)].join(',')
 return [id,char,draft.target,old,left].join(',')
}
export function optionSpeech(c:Campaign,room:Room,q:string,named?:string,relay?:boolean){
 const recruiting=/^(?:(?:秘书|军务大臣|元帅)[,、]?)?(?:(?:请|为|下令|命令|让|给|把|看下|看看|打开|查一下|查看)){0,3}(?:第([一二三四五六七八九十]|\d{1,2})(?:支)?(?:军团|部队|军队)|(?:军团|部队|军队)?[#＃](\d+))的?(?:请|在|从|打开|查看|查|刷新)?(本地招募|全局招募|招募|征募|募兵)(?:一队|1队)?[「“]?([^」”!?？。！]*?)[」”]?[。！!]*$/.exec(q)
 const m=recruiting||/^(?:(?:秘书|军务大臣|元帅)[,、]?)?(?:(?:请|为|下令|命令|让|给|把)){0,3}(?:第([一二三四五六七八九十]|\d{1,2})(?:支)?(?:军团|部队|军队)|(?:军团|部队|军队)?[#＃](\d+))的?(?:领主|将领|将军)?(?:把)?(?:姿态)?((?:在营地)?(?:营建|建造|修建)|学习|升级|加点|点出|点选|点|加一[级点]|切换[到为至]?|改[为成]|进入|采取|恢复|解除)(?:技能|姿态)?[「“]?([^」”!?？。！]+?)[」”]?(?:姿态)?[。！!]*$/.exec(q)
 if(!m)return
 const [,index,id,verb,name]=m
 const army=id?c.armies.find(a=>a.key===id):c.armies[(Number(index)||'零一二三四五六七八九十'.indexOf(index))-1]
 const report=army?.staff
 if(!army||!report)return
 const options=c.roles.filter(a=>mayAct(c,a,army)&&(!named||named===a.id||relay))
 const owner=options.find(a=>a.id===named)||options.find(a=>a.duty==='将军'&&!a.legend)||options.find(a=>a.legend)||options.find(a=>room.members.includes(a.id))||options[0]
 if(!owner)return
 if(recruiting){
   const quote=/^(面板|列表|选项|报价|价格|费用|名册|清单|界面|信息)$/.test(name)
   const panel=report.muster
   if(quote||name&&!panel){
      const draft=optionDraft(army,owner.id,'muster',army.key)
      return draft?{owner,draft}:undefined
   }
   if(!name||!panel)return
   const mode=verb.includes('全局')?'global':verb.includes('本地')?'local':undefined
   const norm=(s:string)=>s.normalize('NFKC').replace(/\s+/g,'')
   const rates=panel.rates.filter(x=>norm(x.name)===norm(name)&&(!mode||mode===x.mode))
   if(rates.length!==1)return
   const x=rates[0],draft=optionDraft(army,owner.id,'recruit',x.key,x.mode)
   if(draft)return {owner,draft}
   return
 }
 if(/营建|建造|修建/.test(verb)){
   const clean=(s:string)=>s.normalize('NFKC').replace(/\s/g,'')
   const rows=report.camp?.projects?.filter(t=>clean(t.name)===clean(name))
   if(rows?.length!==1)return
   const draft=optionDraft(army,owner.id,'campBuild',rows[0].key,String(rows[0].slot))
   return draft?{owner,draft}:undefined
 }
 const type=/切换|改[为成]|进入|采取|恢复|解除/.test(verb)?'stance':'skill'
 const simple=(s:string)=>s.replace(/\s/g,'').replace(/^(?:姿态|状态|态势)[:：]/,'').replace(/姿态$/,'')
 const normal=/^(?:无|默认|正常|普通|常规|标准)(?:状态|行军|行军状态)?$/.test(simple(name))
 const clear=verb==='解除'
 if(clear&&!report.choices.some(x=>x.active&&simple(x.name)===simple(name)))return
 if(verb==='恢复'&&!normal)return
 let target:string
 if(type==='skill'){
   const skills=report.skills.filter(x=>simple(x.name)===simple(name)||simple(x.name)==='技能'+simple(name))
   if(skills.length!==1)return
   target=skills[0].key
 }else{
   const camp=report.horde&&/^(?:扎营|隐蔽营地)$/.test(simple(name))
   const matches=report.choices.filter(x=>normal||clear?x.key==='MILITARY_FORCE_ACTIVE_STANCE_TYPE_DEFAULT':
       camp?x.key==='MILITARY_FORCE_ACTIVE_STANCE_TYPE_SETTLE':simple(x.name)===simple(name))
   // Some localisations reuse the same title for SETTLE and AMBUSH.
   // Keep only one verified actionable match. Never change a named active stance.
   if(matches.some(x=>x.active!==false))return
   const allowed=matches.filter(x=>x.allowed)
   if(allowed.length!==1)return
   target=allowed[0].key
 }
 const draft=optionDraft(army,owner.id,type,target)
 if(draft)return {owner,draft}
}
export function armyBrief(c:Campaign,people:Role[],about:string){
 const focus=new Set(c.commissions.filter(x=>!x.until&&people.some(a=>a.id===x.who)).map(x=>x.key))
 for(const a of people)if(a.legend?.force)focus.add(a.legend.force)
 const match=about.match(/第([一二三四五六七八九十]|\d{1,2})(?:支)?(?:军团|军队|部队)/)?.[1]
 const chosen=match?c.armies[(Number(match)||'零一二三四五六七八九十'.indexOf(match))-1]:undefined
 if(chosen)focus.add(chosen.key)
 for(const f of c.armies)if(about.includes('#'+f.key)||f.general&&about.includes(f.general))focus.add(f.key)
 if(!focus.size&&c.armies.length===1)focus.add(c.armies[0].key)
 return c.armies.map(({staff:s,...a},i)=>{
   if(!s)return {...a,序号:i+1}
   const show=focus.has(a.key)
   const stance=s.choices.find(q=>q.active)?.name
   const lord=show?lordOf(c,a):undefined
   const levy=show&&!a.snapshot&&/兵源|招|募兵|征募|补员|扩[兵充编]|添兵|再来一队/.test(about)
   const ledger=lord&&lordTraining(c,lord.legend)
   const training=ledger?.learned.filter(x=>about.includes(x.name)||/加点|技能|天赋|学习/.test(about)).slice(0,18).map(studied)
   return {...a,序号:i+1,本回合野战军册:readiness({...a,staff:s}),已核实的已学技能:training?.length?training:undefined,等级:s.rank,可用点:s.preview?undefined:s.points,姿态:stance,招募中队数:s.pending,已排队:show?s.enlisting:undefined,
    后台兵源:levy&&s.eligible?{核查项数:s.eligible.checked,兵源候选:s.eligible.units.map(x=>x.name).slice(0,80),
      限制:'候选可能已达到兵种上限。费用、名额、工期须按当前兵牌核实。面板未开时不能实际入队。须先由玩家打开或单独许可切换。'}:undefined,军团维护费:s.upkeep,全军生命百分比:s.health,实体数:headcount({...a,staff:s}),
    随军营地:s.camp?{已扎营:s.camp.camped,现有建筑:s.camp.buildings,发展点:s.camp.surplus,增长:s.camp.growth,阈值:s.camp.threshold,每回合:s.camp.perTurn,下次获得需回合:s.camp.until,总槽位:s.camp.slots,
      工程队列:s.camp.queue?.map(x=>[x.name,x.turns,x.paused?'已暂停':x.paused===false?'施工中':'进度状态待核']),可营建:show&&!a.snapshot&&/营地|发展点|扎营|建筑|建造|修建|营建|升级/.test(about)?s.camp.projects?.slice(0,20).map(t=>[t.name,'第'+(t.slot+1)+'槽','支出'+t.cost,t.turns+'回合',t.development+'发展点']):undefined}:undefined,招募报价:levy?s.muster?.rates.slice(0,40).map(t=>[t.mode==='local'?'本地':'全局',t.name,t.cost+(s.camp?.currency||'金'),t.turns+'回合',t.upkeep+'维护费',t.slots+'空位']):undefined,
    在册部队:show&&/兵|军团|部队|军费|驻军|编制|补给|补员|损失|名册|整编|态势|军队|伤亡|扩军|缺员|招募/.test(about)?
      s.soldiers.map(u=>({名称:u.name,当前数量:u.entities,单位:u.vehicle?'辆':'个体',满编:u.max,当前生命百分比:u.health,预计下回合生命百分比:u.next,维护费:u.upkeep,经验级别:u.rank})):undefined,
    可选技能:show&&/技[能术]|加点|升[级阶]|天赋/.test(about)?s.skills.slice(0,22).map(t=>[t.name,t.level,t.max,t.effect]):undefined,
    可切换姿态:show&&/姿态|行[军动]|扎营|营地|驻扎|急行/.test(about)?s.choices.filter(t=>t.allowed&&(!s.camp?.camped||t.key!=='MILITARY_FORCE_ACTIVE_STANCE_TYPE_SETTLE')).map(t=>[t.name,t.why]):undefined}
 }).filter((t,i)=>i<12||focus.has(t.key)).slice(0,18)
}
