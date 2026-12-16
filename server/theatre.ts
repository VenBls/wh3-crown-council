import {projectUnits,quoteText} from '../shared/construction.ts'
import {treaties,activeRole, seedDraft, type Campaign, type Draft, type Order, type Encounter, type Live, type Role, type Room} from '../shared/model.ts'
import { loc, prizeName } from './paths.ts'
import {plainTitle} from '../shared/brief.ts'
import {provinceChanges} from './provinces.ts'

const natural = (v:string)=>/^[1-9]\d{0,9}$/.test(v)
const faction = (v:string)=>/^[a-zA-Z0-9_-]{2,120}$/.test(v)
const coord = (v:string)=>/^\d{1,4}$/.test(v)&&Number(v)<=4096
const count = (v:string)=>/^\d{1,9}$/.test(v)?Number(v):undefined
const ticket = (v:string)=>/^\d+-\d+-\d+$/.test(v)
const clean=(s:string,cap=700)=>plainTitle(s&&s!=='-'?s.replace(/\[\[.*?\]\]/g,'').replace(/\\n/g,' ').replace(/\s+/g,' ').slice(0,cap):'')
const choiceId=(v:string)=>/^[a-zA-Z0-9_]{1,90}$/.test(v||'')
const decision=(l:Live,id:string)=>/^\d+-\d+-n-\d+$/.test(id)&&id.startsWith(l.session+'-')
const offerTypes:Record<string,string>={
 nonaggression_pact:treaties.nap,trade_agreement:treaties.trade,military_alliance:treaties.military,
 defensive_alliance:treaties.defensive,vassal:treaties.vassal,peace:treaties.peace,payment:'金钱支付',
 hard_access:'通行权',soft_access:'军事通行权',trade_regions:'交换城镇',join_war:'加入战争',confederation:'合邦'
}
function offerLabels(s:string){
 if(!s||s==='-'||s==='empty'||s.length>1200)return []
 return s.split(',').slice(0,12).map(x=>{
    const payment=x.match(/^diplomatic_option_payment_(\d{1,9})$/)
    if(payment)return '礼金 '+Number(payment[1])+' 金币'
    const code=x.replace(/^diplomatic_option_/,'')
    return x.startsWith('diplomatic_option_')&&Object.hasOwn(offerTypes,code)?offerTypes[code]:'其他条款待核'
 })
}
export function readTheatre(l: Live, parts: string[]){
  const [tag,key,a,b,x,y]=parts
  if(tag==='ORIGIN'&&l.kind==='battle'){
    if(ticket(key)&&natural(a)&&b===l.faction&&faction(x)&&faction(y))l.origin={id:key,turn:+a,attacker:x,defender:y}
    else {l.unlinked=true;l.active=false}
  }
  if(l.kind!=='campaign')return
  const visitId=(s:string)=>/^\d+-\d+-v-[1-9]\d{0,7}$/.test(s)&&s.startsWith(l.session+'-')
  if(tag==='VISIT'&&!l.active&&visitId(key)){
    if(l.visit){l.visit.simple=false;return}
    const nation=a!=='-'&&faction(a)&&a!==l.faction?a:''
    const actual=nation&&loc(nation,'faction'),label=clean(b,90)
    const name=actual&&actual!==nation?actual:label
    const terms=[...new Set([x,y].flatMap(s=>offerLabels(s)))]
    const leader=clean(parts[7],100)
    const simple=parts.length===10&&!!nation&&!!name&&!!leader&&name===label&&parts[6]==='1'&&parts[8]==='nap'&&parts[9]==='1'&&
       x==='diplomatic_option_nonaggression_pact'&&y===x
    l.visit={id:key,party:nation,name,terms,ours:offerLabels(x),theirs:offerLabels(y),responding:parts[6]==='1',leader,simple}
    return
  }
  if(tag==='DECLINED'&&visitId(key)&&natural(a)&&+a<=l.turn&&b!==l.faction&&faction(b)&&x==='nap'&&parts.length===5){
    const list=l.rejections??=[]
    if(list.length<8&&!list.some(s=>s.id===key))list.push({id:key,turn:+a,party:b})
    return
  }
  if(tag==='TREATY'&&/^\d+-\d+-d-[1-9]\d{0,7}$/.test(key)&&key.startsWith(l.session+'-')&&
     natural(a)&&+a<=l.turn&&faction(b)&&b!==l.faction&&Object.hasOwn(treaties,x)&&(y==='agreed'||y==='ended')&&
     (parts[6]==='in'||parts[6]==='out')&&(parts.length===7||parts.length===8&&x==='nap'&&y==='agreed'&&parts[6]==='in'&&visitId(parts[7]))){
    const all=l.treaties??=[]
    if(all.length<32&&!all.some(t=>t.id===key))all.push({id:key,turn:+a,party:b,name:loc(b,'faction'),key:x as keyof typeof treaties,
      state:y,offered:parts[6]==='in'?'them':'us',visit:parts[7]})
    return
  }
  if(tag==='SCI'&&(key==='idle'||key==='busy')){
    l.research={busy:key==='busy',available:[]}
    if(key==='busy'&&faction(a)&&natural(x))l.research.current={key:a,name:b&&b!=='-'?b:loc(a,'tech'),turns:+x}
    return
  }
  if(tag==='TECH'&&l.research&&!l.research.busy&&faction(key)&&natural(b)&&+b<=500&&!l.research.available.some(t=>t.key===key)){
    l.research.available.push({key,name:a&&a!=='-'?a:loc(key,'tech'),turns:+b})
    return
  }
  if(tag==='CITY'&&faction(key)&&faction(a)&&a!==l.faction&&coord(b)&&coord(x)){
    (l.targets??=[]).push({key,name:loc(key,'region'),owner:a,faction:loc(a,'faction'),x:+b,y:+x})
    return
  }
  if(tag==='OCC'&&ticket(key)&&key.startsWith(l.session+'-')&&faction(a)){
    const war=l.encounters?.find(e=>e.id===key&&e.region===a&&e.side==='attack'&&e.result==='win')
    l.capture={id:key,region:a,name:loc(a,'region'),review:!!war&&war.stage==='post'&&b==='review',option:war&&/^\d{1,12}$/.test(b)?b:undefined}
    return
  }
  if(tag==='INFLUENCE'&&l.faction.includes('_hef_')&&count(key)!=null){l.influence=+key;return}
  if(tag==='OPTION'&&decision(l,key)&&l.notice?.kind==='dilemma'&&key===l.notice.id&&choiceId(a)&&clean(b)){
    const list=l.notice.options??=[]
    const effect=clean(y,1024),title=clean(b)
    if(list.length>=12||list.some(o=>o.key===a||o.title===title)){
      list.forEach(o=>o.enabled=false)
      return
    }
    list.push({key:a,title,effect,reason:clean(parts[6]),enabled:x==='1'&&!!effect})
    return
  }
  if(tag==='RULING'&&decision(l,key)&&choiceId(a)&&natural(b)&&+b<=l.turn&&clean(x)&&clean(y)){
    const log=l.rulings??=[]
    if(!log.some(r=>r.id===key))log.push({id:key,key:a,turn:+b,title:clean(x),selection:clean(y),effect:clean(parts[6],1024)})
    return
  }
  if(tag==='NOTICE'&&/^\d+-\d+-(?:n-)?\d+$/.test(key)&&key.startsWith(l.session+'-')&&(a==='advice'||a==='event'||a==='tutorial'||a==='dilemma')){
    l.notice={id:key,kind:a,title:plainTitle(clean(b))||(a==='advice'?'顾问提示':'事件待处理'),text:plainTitle(clean(x)),ready:y==='1'&&a!=='dilemma'&&(a!=='tutorial'||b==='诸国度恩主')}
    return
  }
  if(tag==='AFTER'&&/^(?:(release|kill|enslave)wh\w{2,140}|button_captive_option_(release|kill|enslave))$/.test(a)){
    const e=l.encounters?.find(item=>item.id===key&&item.stage==='post'&&item.mode&&item.mode!=='none')
    const [,,,,,ours,theirs,settlement,campaign,subtype]=parts
    const valid=(k:string)=>k&&/^wh\w{2,136}$/.test(k)?k:undefined
    const own=e&&(e.side==='attack'?e.attacker:e.defender)===l.faction
    const scope=own?{culture:valid(ours),enemyCulture:valid(theirs),campaign:valid(campaign),subtype:valid(subtype),
      settlement:settlement==='1'?true:settlement==='0'&&!e.region?false:undefined}:{}
    const name=e&&prizeName(a,own?l.faction:'',e.side==='attack'?e.defender:e.attacker,b,x,scope)
    if(e&&name&&!e.options?.some(x=>x.key===a))(e.options??=[]).push({key:a,name})
    return
  }
  if(tag==='HOSTILE'&&natural(key)&&natural(a)&&faction(b)&&b!==l.faction&&coord(x)&&coord(y)){
    (l.hostiles??=[]).push({key,character:a,faction:b,name:loc(b,'faction'),x:+x,y:+y})
  }
  if(tag!=='WAR'||!ticket(key)||!key.startsWith(l.session+'-')||!natural(a)||Number(a)>l.turn||!(b==='attack'||b==='defend')||!faction(x)||!faction(y))return
  const [,,,,,,attackForce,defendForce,kind,stage,auto,manual,mode,result,lost,enemy]=parts
  if(stage!=='closed'&&stage!=='pending'&&stage!=='post')return
  const e:Encounter={id:key,turn:+a,side:b,attacker:x,defender:y,attackForce,defendForce,kind,stage,
    opponent:loc(b==='attack'?y:x,'faction'),auto:stage==='pending'&&auto==='1',manual:stage==='pending'&&manual==='1'}
  if(faction(parts[16]||'')){e.region=parts[16];e.city=loc(parts[16],'region')}
  if(stage!=='pending'){
    if(mode==='auto'||mode==='real'||mode==='none')e.mode=mode
    if(result==='win'||result==='loss'||result==='draw')e.result=result
    e.losses=count(lost);e.opposing=count(enemy)
  }
  ;(l.encounters??=[]).push(e)
}

export function route(state:Pick<Campaign,'armies'|'hostiles'|'targets'>|Live,o:Draft|Order){
  const army=state.armies?.find(a=>a.key===o.units[0]&&!a.snapshot)
  if(!o.enable||o.amount!==0||o.units.length!==1||!army||!army.character||army.x==null||army.y==null||!army.movement||army.movement<=0)throw Error('找不到有剩余行动力的本方实机军团')
  const actor=[army.key,army.character,army.x,army.y]
  if(o.type==='march'){
    if(!/^[1-9]\d{0,3},[1-9]\d{0,3}$/.test(o.target)||!o.target.split(',').every(coord)||o.target===army.x+','+army.y)throw Error('请指定不同的有效大地图坐标')
    return [...actor,o.target].join(',')
  }
  if(o.type==='siege'){
    const t=state.targets?.find(t=>t.key===o.target)
    if(!t)throw Error('只能进攻当前可见的交战势力城镇')
    return [...actor,t.key,t.owner,t.x,t.y].join(',')
  }
  const enemy=state.hostiles?.find(x=>x.key===o.target)
  if(o.type!=='assault'||!enemy)throw Error('目标不在当前可见的交战军团中')
  return [...actor,enemy.key,enemy.character,enemy.faction,enemy.x,enemy.y].join(',')
}
import {commandsForce,lords,lordNames} from '../shared/legends.ts'
export function checkCommander(c:Campaign,role:Role,o:Draft|Order){
  if(c.source!=='live'||!c.session||c.multi)throw Error('大地图军令仅支持已连接的单人战役')
  if(role.legend){
   if(!activeRole(c,role)||!c.armies.some(f=>f.key===o.units[0]&&commandsForce(role,f)))throw Error('该传奇领主当前没有统率这支军团')
   return
  }
  const assigned=c.commissions.find(x=>x.key===o.units[0]&&x.until==null)
  if(role.duty!=='军事'&&!(role.duty==='将军'&&assigned?.who===role.id))throw Error('请交由军务主管或该军团的现任将军拟令')
}

// Resolve only complete, unambiguous instructions. The result is a proposal,
// routed through the same approval and position checks as a handwritten one.
import {optionSpeech} from './forces.ts'
export function speechOrder(c:Campaign,room:Room,text:string,speaker?:string){
 if(c.source!=='live'||c.multi||room.mode==='battle'||room.stage==='休会'||!text)return
 const words=text.replace(/\s+/g,'').replace(/，/g,',')
 const named=room.mode==='private'?room.members[0]:speaker
 if(named&&!room.members.includes(named))return
 const handler=c.roles.find(a=>a.id===named&&activeRole(c,a)&&a.kind==='strategy')
 const envoy=handler?.duty==='秘书'&&!/^[rp]:/.test(handler.scope)&&!c.offices.some(f=>f.id===handler.dept&&/^[rp]:/.test(f.scope))
 // A personal order binds the named lord AND the present force. Never fall
 // back to another general, even if the character is recovering or absent.
 const directNames=lords(c).flatMap(a=>{
   const label=lordNames(a).find(n=>n&&words.includes(n))
   return label?[{a,label}]:[]
 })
 const mention=directNames.length===1?directNames[0]:undefined
 const address=mention?.label||''
 const personal=!directNames.length&&handler?.legend&&(room.mode==='private'||speaker===handler.id)
 const person=mention?.a||(personal?handler:undefined)
 let military=words
 if(person&&activeRole(c,person)&&(!named||named===person.id||envoy)){
   const f=c.armies.find(x=>commandsForce(person,x))
   const distinct=!address||c.roles.filter(a=>!a.archived&&lordNames(a).includes(address)).length===1
   if(f&&distinct){
     const p=address?words.indexOf(address):0
     const before=words.slice(0,p),after=words.slice(p+address.length)
     if(/^(?:(?:秘书)[,、]?)?(?:请|你|为|让|给|命令|令|派|下令|将|把){0,4}$/.test(before)){
       const action=after.replace(/^[,、]?(?:请)?(?:你?(?:把|将|让))?(?:(?:你|自己|本人|贵|本)?(?:麾下|统领|率领)?的?(?:军团|军队|部队)|率军|率部|你)?(?:请|立即)?/,'')
       if(/^(?:在营地(?:建造|营建|修建)|营建|建造|修建|学习|升级|加点|点选|点出|加一|切换|改为|改成|解除|恢复|进入|采取|本地招募|全局招募|查看招募|招募|进攻|攻击|迎击|打击|移动到|行军至|前往|开往|移至|姿态)/.test(action))military='#'+f.key+action
     }
   }
 }
 const selected=military!==words?person?.id:named
 const option=optionSpeech(c,room,military,selected,military===words&&envoy)
 if(option)return option
 const accepts=(a:Role)=>!named||a.id===named||!!envoy
 const clerk=(duty:string,region?:string,provinceOnly=false)=>{
   const staff=c.roles.filter(a=>a.kind==='strategy'&&activeRole(c,a)&&accepts(a)&&
     (a.duty===duty||!!region&&a.id===named&&a.duty==='地方'&&/^[rp]:/.test(a.scope))&&
     (!region||!a.scope||!/^[rp]:/.test(a.scope)||!provinceOnly&&a.scope==='r:'+region||
       a.scope==='p:'+c.towns.find(t=>t.key===region)?.province))
   return staff.find(a=>a.id===named)||staff.find(a=>room.members.includes(a.id))||staff[0]
 }
 const cmd=words.replace(/^(?:(?:秘书|财政大臣|财政部长|内政官)[,、]?)?(?:请|下令)?/,'')
 const policy=/^(?:给|让|把|为|在)?(.+?)(?:行省|全省)?(?:实行|实施|开始|改为|设置为)?(恢复征税|取消免税|免税|开启自动建设|关闭自动建设)[。！!]*$/.exec(cmd)
 const edict=/^(?:给|为|在|让)?(.+?)(?:行省|全省)?(?:颁布|发布|实行)(?:行省)?(?:敕令|法令|戒律)[「“]?([^」”!?？。！]+?)[」”]?[。！!]*$/.exec(cmd)
 if(policy||edict){
   const label=(policy||edict)![1]
   const names=new Set(c.towns.filter(t=>!t.snapshot&&t.province&&
     (label===t.province||label===t.name+'所在'||label===t.name+'所在的')).map(t=>t.province!))
   if(names.size!==1)return
   const [name]=names
   const group=c.towns.filter(t=>!t.snapshot&&t.province===name)
   const town=group.find(t=>t.major)||group[0]
   const owner=clerk('内政',town.key,true)
   if(!owner)return
   const scope=name+'行省，影响我方 '+group.length+' 座城镇。'
   if(policy){
     const action=policy[2],managed=action.endsWith('自动建设')
     const enable=action==='免税'||action==='开启自动建设'
     const state=group.map(t=>managed?t.managed:t.exempt)
     if(state.some(x=>x==null||x===enable))return
     return {owner,draft:{...seedDraft(managed?'manage':'tax',owner.id,name+' · '+action,action+'，涉及'+scope),target:town.key,enable}}
   }
   const options=group.flatMap(t=>t.full&&t.edicts?t.edicts.filter(e=>e.name.replace(/\s/g,'')===edict![2]).map(e=>({e,t})):[])
   if(new Set(options.map(x=>x.e.key)).size!==1)return
   const {e,t}=options.find(x=>x.t.major)||options[0]
   if(t.selectedEdict===e.name||t.edict===e.name)return
   return {owner,draft:{...seedDraft('edict',owner.id,name+' · '+e.name,'颁布「'+e.name+'」，涉及'+scope),target:t.key,units:[e.key]}}
 }
 const research=/^(?:(?:秘书|科技官|学士)[、,]?)?(?:请|下令|让科技官)?(?:开始|立即)?(?:研究|研发)(?:科技)?[「“]?([^」”!?？。！]+?)[」”]?[。！!]*$/.exec(words)
 if(research){
   const t=c.research?.available.filter(item=>item.name.replace(/\s/g,'')===research[1])
   const owner=clerk('科技')
   if(!owner||c.research?.busy||t?.length!==1)return
   const item=t[0]
   return {owner,draft:{...seedDraft('research',owner.id,item.name,'研究「'+item.name+'」，预计 '+item.turns+' 回合，无额外费用。'),target:item.key,units:[String(item.turns)]}}
 }
 const build=/^(?:(?:秘书|财政大臣|内政官|财政部长)[、,]?)?(?:请|下令)?(?:在|把|将)(.+?)(?:升级为|升级成|扩建为|修建|建造|建设|兴建|建一座|盖一座|盖|建)[「“]?([^」”!?？。！]+?)[」”]?[。！!]*$/.exec(words)
 if(build){
   const places=c.towns.filter(t=>!t.snapshot&&t.siege===false&&(t.name===build[1]||(['首都','帝都'].includes(build[1])&&t.capital)))
   if(places.length!==1)return
   const t=places[0],owner=clerk('内政',t.key)
   const eligible=t.projects?.filter(p=>p.name===build[2]&&p.cost>0&&p.turns>0)
   if(!owner||!eligible?.length||eligible.some(p=>p.key!==eligible[0].key||p.cost!==eligible[0].cost||p.turns!==eligible[0].turns||p.development!==eligible[0].development))return
   const p=eligible.slice().sort((a,b)=>a.slot-b.slot)[0]
   return {owner,draft:{...seedDraft('build',owner.id,p.name,'在'+t.name+'建造'+p.name+'，需 '+quoteText(p)+'。'),target:t.key,units:projectUnits(p),amount:p.cost}}
 }
 const match=/^(?:(?:秘书|参谋长|军务大臣|元帅)[,、]?)?(?:(?:下令|请|命令|让|调|派|令|给)){0,2}(?:第([一二三四五六七八九十]|\d{1,2})(?:支)?(?:军团|部队|军队)|(?:我方|本方)?(?:野战)?(?:军团|部队|军队)?[#＃](\d+))(?:去|向|立即)?(进攻|攻击|打击|迎击|行军至|移动到|前往|开往|移至)(?:对方的|可见的)?(.+?)[。！!]*$/.exec(military)
 if(!match)return
 const [,ordinal,number,action,goal]=match
 const i=ordinal&&(+ordinal||'一二三四五六七八九十'.indexOf(ordinal)+1)
 const army=number?c.armies.find(a=>a.key===number):c.armies[Number(i)-1]
 if(!army||army.snapshot||army.x==null||army.y==null||!army.movement)return
 const charge=c.commissions.find(q=>q.key===army.key&&q.until==null)
 const eligible=c.roles.filter(a=>a.kind==='strategy'&&activeRole(c,a)&&accepts(a)&&
  (a.legend?commandsForce(a,army):a.duty==='军事'||a.duty==='将军'&&charge?.who===a.id))
 const owner=eligible.find(a=>a.id===selected)||eligible.find(a=>a.id===charge?.who)||eligible.find(a=>a.legend)||eligible.find(a=>room.members.includes(a.id))||eligible[0]
 if(!owner)return
 const place=c.targets?.filter(t=>t.name===goal.replace(/^(?:城镇|城市)/,''))||[]
 if(place.length>1)return
 const type=/^(进攻|攻击|打击|迎击)$/.test(action)?(place.length?'siege':'assault'):'march'
 let target='',description=''
 if(type==='march'){
   const point=/^(?:坐标)?[(（]?(\d{1,4}),(\d{1,4})[)）]?$/.exec(goal)
   if(!point)return
   target=point.slice(1).join(',')
   description='行军至大地图 ('+target+')。途经阻碍时按游戏实际寻路。'
 }else if(type==='siege'){
   target=place[0].key
   description='进攻'+place[0].faction+'的'+place[0].name+'。战前与战后处置分别请示。'
 }else{
   const targets=c.hostiles||[]
   const distance=(h:typeof targets[number])=>(army.x!-h.x)**2+(army.y!-h.y)**2
   const named=/^(?:敌方|对方|敌军|敌人|军团|部队|敌方军团|敌军军团)?[#＃]?(\d+)$/.exec(goal)
   let enemy=named?targets.find(h=>h.key===named[1]):undefined
   if(/^(?:距离)?最近的?(?:可见的?)?(?:敌军|敌人|敌方军团|敌方部队)$/.test(goal)){
      const sorted=targets.slice().sort((a,b)=>distance(a)-distance(b))
      if(sorted.length>1&&distance(sorted[0])===distance(sorted[1]))return
      enemy=sorted[0]
   }
   if(!enemy)return
   target=enemy.key
   description='进攻'+enemy.name+' #'+target+'，位置 ('+enemy.x+', '+enemy.y+')。接战后另行请示。'
 }
 const draft={...seedDraft(type,owner.id,'军团调令',description),target,units:[army.key]}
 try{route(c,draft)}catch{return}
 return {draft,owner}
}
export function recordEncounters(c:Campaign,l:Live){
  if(c.source!=='live'||l.kind!=='campaign'||c.session!==l.session||c.faction!==l.faction||!l.encounters?.length)return false
  const log=c.encounters??=[]
  let changed=false
  for(const row of l.encounters){
    const i=log.findIndex(x=>x.id===row.id)
    const e=i>=0&&log[i].origin?{...row,origin:log[i].origin}:row
    if(i>=0&& (log[i].stage==='closed'||JSON.stringify(log[i])===JSON.stringify(e)))continue
    if(i>=0)log[i]=e
    else log.push(e)
    if(e.stage==='closed'){
      const name=e.mode==='auto'?'自动结算':e.mode==='real'?'实时战斗':e.mode==='none'?'未交战':'待核对'
      const result=e.result==='win'?'胜利':e.result==='loss'?'失利':e.result==='draw'?'平局':''
      c.news.push('第'+e.turn+'回合 · '+e.opponent+' · '+name+' '+result)
    }
    changed=true
  }
  return changed
}
export function recordTerritory(c:Campaign,l:Live){
  if(c.source!=='live'||l.kind!=='campaign'||c.faction!==l.faction||c.session!==l.session||c.turn>l.turn)return false
  const events=c.events??=[]
  const before=events.length
  for(const tx of l.treaties||[]){
    if(events.some(e=>e.ref===tx.id))continue
    const term=treaties[tx.key],result=tx.state==='agreed'?'达成':'终止'
    events.push({turn:tx.turn,kind:'外交',title:'与'+tx.name+result+term,body:(tx.offered==='us'?'我方':'对方')+'发起。游戏已确认'+term+(tx.state==='agreed'?'成立。':'终止。'),ref:tx.id,
      orderRef:tx.visit&&c.orders.some(o=>o.type==='treaty'&&o.enable&&o.target===tx.visit&&o.units[0]===tx.party&&o.turn===tx.turn)?tx.visit:undefined})
    c.news.push('第'+tx.turn+'回合 · 与'+tx.name+result+term+'。')
  }
  if(!l.active)return events.length!==before
  provinceChanges(c,l)
  for(const result of l.rulings||[]){
    if(!events.some(e=>e.ref===result.id))events.push({turn:result.turn,kind:'政令',title:result.title+' · '+result.selection,body:'实机已作出选择。'+(result.effect?'面板所列影响为 '+result.effect:'未列出具体影响。'),ref:result.id})
  }
  const n=l.notice
  // An ordinary notification can be dismissed in the game as well as on the web.
  // Record it at observation time. A choice or a mere click is not an outcome.
  if((n?.kind==='event'||n?.kind==='tutorial')&&n.ready&&n.title&&n.text&&!events.some(e=>e.ref===n.id)){
    events.push({turn:l.turn,kind:'见闻',title:plainTitle(n.title),body:plainTitle(n.text),ref:n.id})
  }
  const add=(kind:'疆域'|'政令',title:string,body:string)=>events.push({turn:l.turn,kind,title,body})
  for(const old of c.towns)if(!l.towns.some(t=>t.key===old.key))add('疆域',old.name+' 离开辖区','原有管辖权限已冻结。')
  for(const town of l.towns){
    const old=c.towns.find(t=>t.key===town.key)
    if(!old){add('疆域',town.name+' 纳入辖区',town.province||'新领地');continue}
    if(old.snapshot||!old.buildings||!town.buildings)continue
    const existing=old.buildings.slice()
    for(const [slot,name] of town.buildings.entries()){
      const index=existing.indexOf(name)
      if(index!==-1){existing.splice(index,1);continue}
      if(/^wh\d?_/.test(name)||old.buildings.length===town.buildings.length&&/^wh\d?_/.test(old.buildings[slot]))continue
      add('政令',town.name+' · '+name,'在本回合的建筑名册中首次读到这座建筑。')
    }
  }
  return events.length!==before
}
export function linkedCampaign(c:Campaign,l:Live){
  const origin=l.origin
  return l.kind==='battle'&&!l.unlinked&&origin&&c.source==='live'&&l.faction===c.faction&&origin.turn===c.turn&&origin.id.startsWith(c.session+'-')&&
    c.encounters?.some(e=>e.id===origin.id&&e.turn===origin.turn&&e.stage==='pending'&&e.attacker===origin.attacker&&e.defender===origin.defender)
}

// WH3 saves the map before opening the battle and creates a new Lua session
// when loading it again. The pre-battle bookmark, both armies and the linked
// tactical report must agree before a campaign record can be rebound.
export function returnMatch(base:Campaign,snapshot:Campaign,tactical:Campaign,l:Live){
 const origin=tactical.origin
 if(!origin||tactical.source!=='encounter'||!tactical.report?.finished||tactical.parent!==base.id||
   l.kind!=='campaign'||base.source!=='live'||base.multi||base.session===l.session||!base.session||
   snapshot.id!==base.id||snapshot.session!==base.session||snapshot.turn!==base.turn||base.turn!==l.turn||
   origin.turn!==l.turn||tactical.faction!==l.faction||base.faction!==l.faction||snapshot.faction!==l.faction||
   !origin.id.startsWith(base.session+'-')||!l.token.startsWith('ccsave'+base.session+'-'))return
 const pending=base.encounters?.find(x=>x.id===origin.id&&x.stage==='pending')
 const prior=snapshot.encounters?.find(x=>x.id===origin.id&&x.stage==='pending')
 const next=l.encounters?.find(e=>e.id===l.session+'-1'&&e.mode==='real'&&e.stage!=='pending'&&e.turn===l.turn)
 if(!pending||!prior||!next||!natural(next.attackForce)||!natural(next.defendForce)||
   origin.attacker!==next.attacker||origin.defender!==next.defender)return
 if(![prior,pending].every(x=>x.turn===next.turn&&x.side===next.side&&x.attacker===next.attacker&&x.defender===next.defender&&
   x.attackForce===next.attackForce&&x.defendForce===next.defendForce&&x.kind===next.kind))return
 const result=tactical.battle?.result
 if(result?.verdict&&next.result&&next.result!==result.verdict)return
 if(result?.initial!=null&&result.remaining!=null&&next.losses!=null&&result.initial-result.remaining!==next.losses)return
 if(result?.opposingInitial!=null&&result.opposingRemaining!=null&&next.opposing!=null&&result.opposingInitial-result.opposingRemaining!==next.opposing)return
 return {pending,next}
}
