import {projectFor,validCost} from '../shared/construction.ts'
import {menuState,verifyArrival} from './menu.ts'
import {canBoot} from './launch.ts'
import {modState} from './installation.ts'
import {readTheatre, route} from './theatre.ts'
import {validateMission,requireFullLease} from './missions.ts'
import fs from 'node:fs'
import path from 'node:path'
import {gameDir,whData,loc,geography,corruptionLabel} from './paths.ts'
import {mapNames} from '../shared/model.ts'
import {resources} from './resources.ts'
import {campOffers,forceLines,forceTarget} from './forces.ts'
import {commandName} from '../shared/delivery.ts'
import {armyOption} from '../shared/forces.ts'
import {armyNotice} from './personnel.ts'
import {decodeGround} from './terrain.ts'
import {readLords} from './legend-source.ts'
import {syncLords,attachCommander,campCompletions} from './legends.ts'
import {provinceChanges} from './provinces.ts'
import {edictDetail} from '../shared/edicts.ts'
import type {Campaign,Live,Order,Status,Terrain} from '../shared/model.ts'
export const here=(key:string)=>path.join(gameDir,'crown_'+key+'.tsv')
function read(k:string){
 try{
 const file=here(k),st=fs.lstatSync(file)
 if(st.isFile()&&st.size<400000)return {text:fs.readFileSync(file,'utf8').trim(),at:st.mtimeMs}
 }catch{/* Not running, or the game is replacing its report. */}
}
export function saveMarker(){
 const stamp=read('save')
 if(!stamp)return
 const [v,session,token,faction,turn,end]=stamp.text.split('\t')
 if(v!=='CC1'||end!=='END'||!/^\d+-\d+$/.test(session)||!/^ccsave\d+-\d+-\d+$/.test(token)||!token.startsWith('ccsave'+session+'-')||!/^\d+$/.test(turn))return
 return {session,token,faction,turn:Number(turn),at:stamp.at}
}
let terrainCache:{session:string,at:number,data:Terrain}|undefined
function terrainData(session:string){
 const old=terrainCache?.session===session?terrainCache:undefined
 try{
   if(old&&fs.statSync(here('ground')).mtimeMs===old.at)return old.data
   const file=read('ground')
   const data=file&&decodeGround(file.text,session)
   if(file&&data)terrainCache={session,at:file.at,data}
   return data||old?.data
 }catch{return old?.data}
}
export function liveState():Live|null{
 const snapshot=read('state')
 if(!snapshot||Math.abs(Date.now()-snapshot.at)>4000)return null
 const lines=snapshot.text.split(/\r?\n/).map(l=>l.split('\t'))
 const [protocol,kind,session,token,faction,turn,tick,active,gold,income]=lines.shift()!
 const last=lines.pop()
 if(protocol!=='CC1'||(kind!=='battle'&&kind!=='campaign')||last?.[0]!=='END'||last[1]!==tick||!/^\d+-\d+$/.test(session)||!/^(-|ccsave\d+-\d+-\d+)$/.test(token)||!/^[a-z0-9_-]+$/i.test(faction)||!/^\d+$/.test(turn)||!/^\d+$/.test(tick))return null
 const live:Live={kind,session,token,faction,turn:Number(turn),seq:Number(tick),at:snapshot.at,active:active==='1',gold:Number.isFinite(+gold)?+gold:null,income:Number.isFinite(+income)?+income:null,towns:[],units:[]}
 const num=(s:string)=>s&&s!=='-'&&Number.isFinite(+s)?Number(s):undefined
 const bool=(s:string)=>s==='1'?true:s==='0'?false:undefined
 const valid=(s:string)=>s&&s!=='-'&&/^[\w-]+$/.test(s)
 const enemies:NonNullable<NonNullable<Live['battle']>['enemies']>=[]
 const descriptions:string[][]=[]
 const poolData:[string,number][]=[]
 const lordData:string[][]=[]
 const armyData:string[][]=[]
 const forces:NonNullable<Live['armies']>=[],relations:NonNullable<Live['relations']>=[]
 for(const line of lines){
   const [t,key,label,flag,n,men]=line
   if(kind==='campaign'&&t==='MAP'&&Object.hasOwn(mapNames,key)){live.map=mapNames[key];continue}
   if(kind==='campaign'&&t==='POOL'){if(/^-?\d{1,10}$/.test(label))poolData.push([key,Number(label)]);continue}
   if(kind==='campaign'&&['LORDS','LORD','ASPECTS','LIFE'].includes(t)){lordData.push(line);continue}
   if(t==='VISIT'||t==='DECLINED'||t==='TREATY'||t==='OCC'||t==='SCI'||t==='TECH'||t==='CITY'||t==='WAR'||t==='ORIGIN'||t==='HOSTILE'||t==='AFTER'||t==='NOTICE'||t==='INFLUENCE'||t==='OPTION'||t==='RULING'){readTheatre(live,line);continue}
   if(kind==='campaign'&&(t==='PANEL'||t==='PENDING'||t==='RATE'||t==='LEADER'||t==='REG'||t==='ELIGIBLE'||t==='ENLISTING'||t==='SKILL'||t==='STANCE'||t==='CAMP'||t==='CAMPOFFER'||t==='CAMPQUEUE'||t==='CAMPITEM')){armyData.push(line);continue}
   if(t==='ARMIES'&&key==='ok'){live.armies=forces;continue}
   if(t==='POLITICS'&&key==='ok'){live.relations=relations;continue}
   if(!valid(key)||!label)continue
   if(t==='STEP'&&live.battle&&live.origin&&!live.unlinked&&label==='ok'&&(
    key==='start'&&live.battle.phase==='deployment'||key==='finish'&&['intro','conflict'].includes(live.battle.phase)||key==='return'&&live.battle.phase==='done'
   ))live.battle.step=key
   if(t==='Q'&&kind==='battle'){
     const quest=valid(flag)?flag:undefined
     const title=n&&n!=='-'?n.replace(/\[\[.*?\]\]/g,'').slice(0,75):quest?loc(quest,'quest'):undefined
     live.battle={phase:key,speed:num(label)==null?undefined:Math.round(Number(label)*100)/100,quest,title,isQuest:men==='1'}
   }
   if(t==='T'&&(key==='ready'||key==='warn'||key==='blocked')&&num(label)!=null&&valid(flag)){
     live.control={state:key,count:Number(label),notification:flag,title:n&&n!=='-'?n.replace(/\[\[.*?\]\]/g,'').slice(0,120):''}
   }
   if(t==='EDICT_INFO'&&kind==='campaign'&&valid(label)&&flag){descriptions.push(line);continue}
   if(t==='D'){
      const town=live.towns.find(x=>x.key===key);if(!town)continue
      const [,,,,,,income,count,bricks,growth,surplus,corrupt,plague,order,manage,full,edicts,total,siege,selected,perTurn]=line
      // Reject an invalid native snapshot as a whole. A malformed settlement
      // must never turn into a lost province, dubious revenue or a quote.
      if(num(count)!=null&&(!Number.isInteger(+count)||+count<0||+count>100)||
         num(n)!=null&&Math.abs(+n)>100||num(men)!=null&&(+men<0||+men>200))return null
      const change=num(perTurn)
      if(change!=null&&Number.isInteger(change)&&Math.abs(change)<=1000)town.forecast=change
      const values=Object.fromEntries((corrupt||'').split(',').map(x=>x.split(':')).filter(x=>x[0]&&x[1]).map(([k,v])=>[k,Number(v)]))
      Object.assign(town,{major:bool(label)??town.major,capital:bool(flag),order:num(n),garrison:num(men)===0?undefined:num(men),wealth:num(income),capacity:num(count),
        buildings:bricks&&bricks!=='-'?bricks.split(',').map(k=>loc(k,'building')):undefined,growth:num(growth),surplus:num(surplus),
        corruption:corruptionLabel(values),plague:bool(plague),edict:valid(order)?loc(order,'edict'):undefined,edictKey:valid(order)?order:undefined,selectedEdictKey:valid(selected)?selected:undefined,managed:bool(manage),full:bool(full),
        edicts:edicts&&edicts!=='-'?edicts.split(',').filter(valid).map(k=>({key:k,name:loc(k,'edict')})):undefined,provinceIncome:num(total),siege:bool(siege),selectedEdict:valid(selected)?loc(selected,'edict'):undefined})
   }
   if(t==='A'&&num(label)!=null&&Number(label)>0){
      if(num(line[9])!=null&&(+line[9]<0||+line[9]>1000))return null
      const g=n?.replace(/^names_name_/,'')
      forces.push({key,name:'野战军团 #'+key,count:Number(label),region:valid(flag)?loc(flag,'region'):undefined,general:valid(g)?loc(g,'name'):undefined,threats:num(men),character:valid(line[6])?line[6]:undefined,x:num(line[7]),y:num(line[8]),movement:num(line[9])})
   }
   if(t==='B'&&valid(flag)&&Number(n)>0&&[label,n,men].every(x=>num(x)!=null&&Number(x)>=0)){
     const town=live.towns.find(x=>x.key===key)
     if(town&&(line.length===6||line.length===7&&/^[1-9]\d?$/.test(line[6]))){
       const p={key:flag,slot:Number(label),cost:Number(n),turns:Number(men),name:loc(flag,'building'),...(line.length===7?{development:Number(line[6])}:{})}
       if(validCost(town,p))(town.projects??=[]).push(p)
     }
   }
   if(t==='WORK'&&kind==='campaign'&&valid(flag)&&/^\d{1,2}$/.test(label)&&Number(label)<40){
      const town=live.towns.find(x=>x.key===key),slot=Number(label),duration=num(n)
      if(town&&(town.capacity==null||slot<town.capacity)&&!town.works?.some(x=>x.slot===slot)){
        const turns=duration!=null&&Number.isSafeInteger(duration)&&duration>=0&&duration<=999?duration:undefined
        ;(town.works??=[]).push({key:flag,slot,name:loc(flag,'building'),turns,paused:bool(men)})
      }
   }
   if(t==='P'&&valid(label)&&(flag==='war'||flag==='ally'))relations.push({a:loc(key,'faction'),b:loc(label,'faction'),state:flag})
   if(t==='V'&&num(label)!=null&&bool(flag)!=null)(live.victories??=[]).push({key:session+'-'+key,turn:Number(label),win:flag==='1',name:valid(n)?loc(n.replace(/^names_name_/,''),'name'):'本方将领'})
   if(t==='R')live.towns.push({key,name:loc(key,'region'),...geography(key,label),exempt:flag==='-'?undefined:flag==='1',level:Number(n)||undefined})
   if(t==='F'&&live.battle?.phase==='done'&&key==='outcome'){
     live.battle.result={verdict:label==='win'||label==='loss'||label==='draw'?label:undefined,initial:num(flag),remaining:num(n),opposingInitial:num(men),opposingRemaining:num(line[6]),duration:line[7]&&line[7]!=='-'?line[7].slice(0,40):undefined}
   }
   if(t==='S'&&(key==='4'||key==='5'||key==='6')&&live.battle){
     live.battle.version=Number(key)
     if(key==='5'||key==='6')live.terrain=terrainData(session)
     if(label==='ok')live.battle.enemies=enemies
   }
   if(t==='E'&&/^\d+$/.test(key)&&[flag,n,men].every(x=>num(x)!=null)&&Number(men)>0){
     enemies.push({key,name:loc(label,'unit'),x:Number(flag),z:Number(n),men:Number(men),moving:bool(line[6]),routing:bool(line[7]),melee:bool(line[8]),valid:bool(line[9])===true,height:num(line[10]),surface:valid(line[11])?line[11]:undefined})
   }
   if(t==='U')live.units.push({key,rosterKey:valid(label)?label:undefined,men:num(men),x:num(line[13]),z:num(line[14]),kills:num(line[15]),exposed:bool(line[16]),initial:num(line[17]),ammo:num(line[18]),height:num(line[20]),surface:valid(line[21])?line[21]:undefined,leaseKey:valid(line[19])?line[19]:undefined,leaseSeconds:Number(line[6])>0?Math.ceil(Number(line[6])/2):undefined,name:loc(label,'unit')+' · '+men+' 人',guard:flag==='1',active:n==='1',leased:num(line[6])==null?undefined:Number(line[6])>0,canGuard:bool(line[7]),auto:bool(line[8]),script:bool(line[9]),moving:bool(line[10]),routing:bool(line[11]),melee:bool(line[12])})
 }
 // The selected panel, roster and force header are reported by independent
 // readers. Join them after the full frame, by force and character IDs.
 for(const kind of [0,1,2,3])for(const line of armyData){
    const step=line[0]==='LEADER'?0:line[0]==='PANEL'?1:line[0]==='CAMPOFFER'||line[0]==='CAMPQUEUE'||line[0]==='CAMPITEM'?3:2
    if(step===kind)forceLines(forces,line)
 }
 campOffers(forces,live.faction.includes('_bst_')?'神恩':'金')
 if(descriptions.length){
   const capitals=new Map(live.towns.filter(t=>t.full&&t.major&&t.province).map(t=>[t.key,t]))
   const data=new Map<string,string[]>()
   for(const [,city,key,label] of descriptions){
     const t=capitals.get(city)
     if(!t?.edicts?.some(z=>z.key===key))continue
     const line=label.replace(/\[\[.*?\]\]/g,'').replace(/\s+/g,' ').trim()
     if(!line||line==='-'||line.includes('{{')||line.length>350)continue
     const id=t.province+'|'+key,items=data.get(id)||[]
     if(items.length<12&&!items.includes(line)){items.push(line);data.set(id,items)}
   }
   for(const t of live.towns)if(t.full&&t.province)for(const edict of t.edicts||[]){
     const effects=data.get(t.province+'|'+edict.key)
     if(effects)edict.effects=effects
   }
 }
 if(poolData.length)live.resources=resources(faction,poolData)
 if(lordData.length)live.lords=readLords(live,lordData)
 return live
}
export function match(c:Campaign,live:Live|null){
 if(!live||c.multi||live.faction!==c.faction)return false
 if(c.source==='encounter')return live.kind==='battle'&&c.session===live.session
 if(live.kind!=='campaign')return false
 if(c.source==='live')return c.session===live.session
 return c.source==='save'&&!c.warning&&c.gold!=null&&verifyArrival(live,{...c,towns:c.towns.map(t=>t.key)})==='matched'
}
export function status(c:Campaign):Status{
 const live=liveState(),ok=c.source!=='save'&&match(c,live)
 const mod=modState(gameDir,whData),menu=menuState(c,live)
 const installed=mod==='companion'?!!(live||menu):mod!=='missing'&&mod!=='other'
 const reason=live?.unlinked?'无法关联此战的战役来源，仅作观察':c.source==='demo'?'演示推演，仅影响本地账本':c.multi?'多人存档仅供规划':!live?'未收到单机游戏心跳':!ok?'当前页面与游戏会话不一致':live.visit?'外交来访，等待答复':!live.active?'等待玩家回合':c.turn!==live.turn?'回合已变化，请同步新回合':'已核对会话与回合'
 return {live,menu,canBoot:!live&&!menu&&canBoot(),connected:!!live,match:ok,reason,installed,mod,gameDir:fs.existsSync(path.join(gameDir,'Warhammer3.exe'))}
}
export function publish(c:Campaign,order:Order,session:string,panelPermit?:unknown){
 const live=liveState()
 const step=order.type==='battleStep'
 const city=order.type==='occupy'||order.type==='cityResult'
 const choice=order.type==='treaty'||order.type==='resolve'||order.type==='fight'||order.type==='prize'||city||step
 if(!live||c.source==='save'||!match(c,live)||live.session!==session||(!live.active&&!choice)||c.turn!==live.turn||order.turn!==c.turn)throw Error('实机身份、回合或心跳不符，未发出指令')
 let target=''
 const battle=live.encounters?.find(e=>e.stage!=='closed')
 if(!choice&&battle)throw Error('战前或战后选择尚未处理，其他政令已暂停')
 if(live.visit&&order.type!=='treaty')throw Error('外交来访，等待处理')
 if(live.notice&&order.type!=='notice'&&order.type!=='ruling')throw Error('请先处理游戏里的事件或顾问提示')
 if(live.capture&&!city)throw Error('请先决定城镇的处置')
 if(city){
   const p=live.capture
   const option=order.type==='cityResult'?p?.review?'review':undefined:p?.option
   if(live.kind!=='campaign'||!p||!option||p.id!==order.target||p.region!==order.units[0]||option!==order.units[1])throw Error('战损确认或城镇处置已变化')
   target=[p.id,p.region,option].join(',')
 }else if(armyOption(order.type)){
   target=forceTarget(c,live,order)
   attachCommander(c,order,live.armies)
 }else if(order.type==='research'){
   const research=live.research
   if(live.kind!=='campaign'||!research||research.busy||order.session!==session||live.control?.state==='blocked'||!research.available.some(t=>t.key===order.target&&String(t.turns)===order.units[0]))throw Error('可研究项目或工期已变化，请重新核对')
   target=[order.target,order.units[0]].join(',')
 }else if(step){
   if(live.kind!=='battle'||!c.parent||!c.origin||c.origin.id!==live.origin?.id||live.unlinked||!order.enable||live.battle?.step!==order.target||
     live.units.some(u=>u.leased)||(!live.active&&order.target!=='return'))throw Error('战场阶段已变化或部队委任尚未收回')
   target=order.target
 }else if(order.type==='treaty'){
   const v=live.visit
   if(!v?.simple||!v.party||live.active||battle||live.kind!=='campaign'||order.target!==v.id||order.units.length!==2||v.party!==order.units[0]||order.units[1]!=='nap'||order.amount||order.owner!=='chair')throw Error('来访方或条款已变化，不能答复')
   target=[v.id,v.party,'nap'].join(',')
 }else if(order.type==='ruling'){
   const n=live.notice,option=n?.options?.find(x=>x.enabled&&x.key===order.units[0])
   if(live.kind!=='campaign'||order.owner!=='chair'||order.delegated||n?.kind!=='dilemma'||n.id!==order.target||!option||!n.options||n.options.length<2||
      order.title!==(n.title+' · '+option.title).slice(0,80)||order.detail!==option.effect||live.rulings?.some(x=>x.id===order.target))throw Error('无法核实当前事件和所选分支')
   target=n.id+','+option.key
 }else if(order.type==='notice'){
   if(live.kind!=='campaign'||!live.notice?.ready||order.target!==live.notice.id)throw Error('通知已变化或必须在游戏中处理')
   target=live.notice.id
 }else if(order.type==='prize'){
   if(!battle||battle.id!==order.target||battle.stage!=='post'||!battle.options?.some(x=>x.key===order.units[0]))throw Error('战后选项或场次已变化')
   target=battle.id+','+order.units[0]
 }else if(choice){
   if(live.kind!=='campaign'||!battle||battle.id!==order.target||!(order.type==='resolve'?battle.auto:battle.manual))throw Error('本场战斗不支持这个选项或场次已变更')
   target=battle.id
 }else if((order.type==='march'||order.type==='assault'||order.type==='siege')&&live.kind==='campaign'){
   if(live.control?.state==='blocked'||!live.control||order.session!==live.session||order.route!==route(live,order))throw Error('军团、位置或目标变化，请按当前态势重新拟令')
   target=order.route
 }else if(order.type==='endTurn'&&live.kind==='campaign'){
   const p=live.control
   if(!p||p.state==='blocked'||order.target!==[p.state,p.count,p.notification].join(','))throw Error('游戏里有待处理事项或回合提示已改变，未过回合')
   target=order.target
 }else if(order.type==='tax'&&live.kind==='campaign'){
   const town=live.towns.find(x=>x.key===order.target)
   if(!town||town.exempt===undefined)throw Error('领地不属于该派系，或无法核实税制')
   if(town.exempt===order.enable)throw Error('当前已经是此税制，无需重复执行')
   target=town.key
 }else if(['build','manage','edict'].includes(order.type)&&live.kind==='campaign'){
   const city=live.towns.find(t=>t.key===order.target)
   if(!city)throw Error('找不到本方城镇')
   if(order.type==='manage'){
      if(city.managed==null||city.managed===order.enable)throw Error('无法核实自动建设开关或该省已经处于目标状态')
      target=city.key
   }else if(order.type==='build'){
      const project=projectFor(city,order.units,order.amount)
      if(!project||live.gold==null||live.gold-order.amount<c.reserve)throw Error('报价、槽位、建设资格、行省人口盈余或国库可用预算发生变化，请重拟')
      if(project.development&&order.delegated)throw Error('消耗行省人口盈余的项目须亲自审批')
      target=[city.key,project.key,project.slot,project.cost,project.turns,...(project.development?[project.development]:[])].join(',')
   }else{
      const record=city.edicts?.find(x=>x.key===order.units[0])
      if(!city.full||!record)throw Error('行省不完整或不再具备颁布条件')
      const [candidate,old,selected]=order.units
      if(!order.enable||order.units.length!==3||old!==(city.edictKey||'-')||selected!==(city.selectedEdictKey||'-')||
        candidate===old||candidate===selected||order.detail!==edictDetail(city,record))throw Error('行省戒律已变化，请重新核对')
      target=[city.key,candidate,old,selected].join(',')
   }
 }else if(['move','patrol','engage'].includes(order.type)&&live.kind==='battle'){
   validateMission(live,order)
   target=[order.target,...order.units].join(',')
 }else if(order.type==='delegate'&&live.kind==='battle'){
   if(!order.units.length||order.units.some(k=>!live.units.some(u=>u.key===k&&u.leased!==undefined&&(order.enable?u.active&&!u.leased&&!u.auto&&!u.script:u.leased))))throw Error('请检查是否已连接新版、部队是否仍可委任或收回')
   if(!order.enable)requireFullLease(live,order.units)
   target=order.units.join(',')
 }else if(order.type==='guard'&&live.kind==='battle'){
   if(!order.units.length||order.units.some(k=>!live.units.some(u=>u.key===k&&u.active&&!u.leased&&!u.auto&&!u.script&&u.canGuard!==false)))throw Error('部队不存在或当前不可控制')
   target=order.units.join(',')
 }else throw Error('游戏接口不支持这项命令')
 if(!/^[\w,-]+$/.test(target)||!/^[a-f0-9-]+$/.test(order.id))throw Error('指令标识不合法')
 // WH3's Lua uses float32 for epoch seconds. Sequence, session, TTL and local cleanup enforce freshness.
 const wire=commandName(order,live,panelPermit)
 const line=['CC1',session,live.token,live.faction,live.turn,live.seq,Math.fround(Math.floor(Date.now()/1000)),order.id,wire,target,Number(order.enable),'END'].join('\t')
 const tmp=here('tmp_'+order.id)
 fs.writeFileSync(tmp,line+'\n',{flag:'wx'});fs.renameSync(tmp,here('command'))
 order.deadline=Date.now()+(order.type==='endTurn'||choice?120000:10000);order.session=session;order.status='sent';order.result='已写入本机信箱，等待游戏读回实际状态'
}
export function settle(c:Campaign,o:Order,returned=false){
 const step=o.type==='battleStep'
 const choice=o.type==='treaty'||o.type==='resolve'||o.type==='fight'||step||o.type==='prize'||o.type==='ruling'
 if(o.status!=='sent'&&!(o.status==='unknown'&&choice&&o.session===c.session))return false
 const ack=read('ack')?.text.split('\t')
 const live=liveState()
 const event=live?.session===o.session?live?.encounters?.find(e=>e.id===o.target):undefined
 const ruling=o.type==='ruling'&&live?.session===o.session&&live?.faction===c.faction&&live?.rulings?.find(x=>x.id===o.target&&x.turn===o.turn)
 const deal=o.type==='treaty'&&live?.session===o.session&&live?.faction===c.faction&&
    live?.treaties?.find(x=>x.visit===o.target&&x.turn===o.turn&&x.party===o.units[0]&&x.key==='nap'&&x.state==='agreed'&&x.offered==='them')
 const refused=o.type==='treaty'&&live?.session===o.session&&live?.faction===c.faction&&
    live?.rejections?.some(x=>x.id===o.target&&x.turn===o.turn&&x.party===o.units[0])
 if(deal||refused){
   o.status=o.enable===!!deal?'confirmed':'failed'
   o.result=deal?'游戏确认与'+deal.name+'达成互不侵犯协议。':'游戏已响应拒绝，来访窗口已关闭。'
 }else if(ruling){
   o.status=ruling.key===o.units[0]?'confirmed':'failed'
   o.result=(o.status==='confirmed'?'游戏确认选择「':'实机另选了「')+ruling.selection+'」。'
 }else if(step&&o.target==='return'&&returned&&o.session===c.session){
   o.status='confirmed';o.result='已核实返回原战役，战报已关联。'
 }else if(step&&live&&live.session===o.session&&live.kind==='battle'&&live.origin&&c.origin?.id===live.origin.id&&(
   o.target==='start'&&live.battle?.phase==='conflict'||o.target==='finish'&&live.battle?.phase==='done')){
   o.status='confirmed';o.result=o.target==='start'?'战斗已开始。':'已进入战斗结算。'
 }else if(o.type==='fight'&&live?.kind==='battle'&&live.origin?.id===o.target&&live.faction===c.faction&&live.active){
   o.status='confirmed';o.result='已读回本场实时战场，进入战术厅即可分配部队。'
 }else if((o.type==='resolve'||o.type==='fight')&&event&&event.stage!=='pending'&&event.mode){
   o.status=event.mode===(o.type==='fight'?'real':'auto')?'confirmed':'failed'
   o.result=o.status==='confirmed'?'已读回本场战役结算，详情见编年史。':'本场实际处理方式与原选择不同。'
 }else if(o.status==='unknown')return false
 else if(o.type==='endTurn'&&live?.session===o.session&&live?.faction===c.faction&&live.turn>o.turn){
   o.status='confirmed';o.result='已从游戏读回第 '+live.turn+' 回合。'
 }else if(ack?.[0]==='CC1'&&ack[1]===o.session&&ack[2]===o.id){
   if(choice&&ack[3]==='unverified'&&Date.now()<(o.deadline||0))return false
   if(o.type==='treaty'&&ack[3]==='verified'&&Date.now()<(o.deadline||0))return false
   const ok=ack[3]==='verified'&&o.type!=='treaty'
   o.status=ok?'confirmed':['refused','expired'].includes(ack[3])?'failed':'unknown'
   o.result=ok?(o.type==='campBuild'?'「'+o.title+'」已开工。已核实建造队列，扣除 '+o.amount+(c.race==='野兽人'?' 神恩':' 金')+' 和 '+o.units[4]+' 发展点。':o.type==='muster'?'已核实目标军团的招募面板，请查看可用兵牌与报价。':o.type==='recruit'?(o.amount?'游戏已扣 '+o.amount+(c.race==='野兽人'?' 神恩':' 金'):'已核实国库未扣款')+'，新增「'+o.title+'」的招募兵牌，尚未入伍。':o.type==='skill'?'实机确认「'+o.title+'」已升级，已扣 1 点。':o.type==='stance'?'实机已切换至「'+o.title+'」。':o.type==='cityResult'?'已经核实城镇处置面板，等候主席裁定。':o.type==='research'?'实机已开始研究「'+o.title+'」。':o.type==='occupy'?'已从实际领地名册核实城镇归属。':step?o.target==='start'?'战斗已开始。':'已进入战斗结算。':o.type==='ruling'?'已核实游戏的事件选择回调。':o.type==='notice'?'游戏已收起该通知。':o.type==='prize'?'该场战斗已结案，战报已收入编年史。':o.type==='march'||o.type==='assault'||o.type==='siege'?'已核实军团位置改变或进入战前阶段，抵达与胜负以实机为准。':o.type==='resolve'?'已核实自动结算。':o.type==='fight'?'已核实实时作战。':o.type==='endTurn'?'游戏确认玩家回合结束，等待下一次我方回合。':['move','patrol','engage'].includes(o.type)?'游戏已确认 AI 接管，行动进度以战场观察为准':o.type==='delegate'?(o.enable?'游戏读回 AI 已接管指定部队，本次守点最多约 45 秒':'游戏已确认交还 '+o.units.length+' 队的指挥权，已有移动可能继续，可直接改令。') :o.type==='build'?'游戏已读回对应的建设队列':o.type==='edict'?'已读回所选戒律，实际生效回合以游戏为准':o.type==='manage'?'游戏已读回自动建设状态，已'+(o.enable?'开启':'关闭'):o.type==='tax'?'游戏已读回行省税制，'+(o.enable?'已免税':'已恢复征税'):'游戏已读回 '+o.units.length+' 支部队的守卫状态'):(ack[3]==='expired'?'命令已过期':ack[3]==='refused'?'游戏拒绝了无效目标':'无法核实变更，请检查游戏')
   if(ok&&o.type==='build'&&o.units[3])o.result='「'+o.title+'」已排入建设队列。已核实国库扣除 '+o.amount+' 金币、行省人口盈余消耗 '+o.units[3]+'，原定工期 '+o.units[2]+' 回合。'
   if(ok&&o.type==='recruit'&&ack[5]==='queue-by-force')o.result='已从目标军团的招募队列核实新增一队。'+(o.amount?'国库扣除 '+o.amount+(c.race==='野兽人'?' 神恩。':' 金。'):'国库未扣款。')+'尚未入伍，未从面板复核剩余回合。'
   if(!ok&&o.type==='recruit'&&o.status==='unknown')o.result='尚未核实招募结果。请先在「行政院 → 外派军团 → 招募」检查排队记录，切勿重复下令。'
   if(ok&&ack[5]==='view-stable')o.result+=' 下令和回读时的镜头、本方选中对象及招募面板状态一致。'
   if(ok&&o.type!=='endTurn'&&live?.session===o.session&&live.turn===c.turn){
     if(o.type==='tax')o.result=o.result.replace(/。? 下令和回读/,'。下令和回读').replace(/。?$/,'。')+'当前净收入 '+(live.income??'未知')+'。'
     applyLive(c,live)
   }
 }else if(Date.now()>(o.deadline||0)){
   o.status='unknown';o.result='回执超时，请查看游戏中的实际状态。不会自动重发'
 }else return false
 if(read('command')?.text.split('\t')[7]===o.id)try{fs.unlinkSync(here('command'))}catch{/* Gameplay may hold a read handle; IDs are single-use. */}
 o.doneAt=Date.now()
 return true
}
export function applyLive(c:Campaign,l:Live){
 if(c.source==='save'||!match(c,l)||c.turn!==l.turn)return
 // During the world turn WH3 progressively updates control and income before
 // advancing its turn number. Keep the last actual player-turn balance intact.
 if(l.kind==='campaign'&&!l.active)return
 if(l.kind==='campaign'){provinceChanges(c,l);c.targets=l.targets||[];c.research=l.research;c.hostiles=l.hostiles||[];c.gold=l.gold;c.income=l.income;c.influence=l.influence;c.resources=l.resources;c.towns=enriched(c,l)}

 else {c.units=l.units;c.battle=l.battle;if(l.terrain)c.terrain=l.terrain}
}


export function enriched(c:Campaign,l:Live){
 const extra=c.supplement
 if(!extra||extra.turn!==l.turn||c.session!==l.session||!(extra.token.startsWith('ccsave'+l.session+'-')||extra.token===l.token))return l.towns
 return l.towns.map(t=>{
   const saved=extra.towns.find(x=>x.key===t.key)
   if(!saved||t.level!==saved.level)return t
   if(t.buildings!==undefined||t.capacity!==undefined)return t.garrison==null&&saved.garrison!=null?{...t,garrison:saved.garrison,snapshot:true}:t
   return {...t,buildings:saved.buildings,garrison:saved.garrison,capacity:saved.capacity,capital:saved.capital,corruption:saved.corruption,order:saved.order,snapshot:true}
 })
}
export function observe(c:Campaign,l:Live){
 let changed=false
 if(l.map&&c.map!==l.map){c.map=l.map;changed=true}
 if(JSON.stringify(c.targets||[])!==JSON.stringify(l.targets||[])){c.targets=l.targets||[];changed=true}
 if(l.active&&JSON.stringify(c.research)!==JSON.stringify(l.research)){c.research=l.research;changed=true}
 if(JSON.stringify(c.hostiles||[])!==JSON.stringify(l.hostiles||[])){c.hostiles=l.hostiles||[];changed=true}
 if(l.armies&&JSON.stringify(c.armies)!==JSON.stringify(l.armies)){
   c.armies=l.armies;c.armyCount=l.armies.length;changed=true
   for(const x of c.commissions)if(x.until==null){
     if(!c.armies.some(a=>a.key===x.key)){
       x.until=c.turn;c.news.push(x.forceName+'已离开本方名册，委任终止。')
     }else armyNotice(c,x.key)
   }
 }
 if(l.active&&l.turn===c.turn&&l.faction===c.faction&&c.session===l.session){
    if(syncLords(c,l.lords))changed=true
    if(l.armies&&campCompletions(c,l.armies))changed=true
 }
 if(l.relations&&JSON.stringify(l.relations)!==JSON.stringify(c.relations)){
    const same=(a:NonNullable<Live['relations']>[number],b:typeof a)=>a.a===b.a&&a.b===b.b&&a.state===b.state
    if(c.relations){
      for(const a of l.relations)if(!c.relations.some(b=>same(a,b)))c.news.push('第'+c.turn+'回合 · 发现'+a.a+'与'+a.b+(a.state==='war'?'处于战争状态':'结为盟友'))
      for(const a of c.relations)if(!l.relations.some(b=>same(a,b)))c.news.push('第'+c.turn+'回合 · '+a.a+'与'+a.b+'的'+(a.state==='war'?'交战':'同盟')+'关系不再出现，原因待核。')
    }
    c.relations=l.relations;changed=true
 }
 for(const v of l.victories||[]){
   if((c.seenEvents??=[]).includes(v.key))continue
   c.seenEvents.push(v.key);c.seenEvents=c.seenEvents.slice(-100)
   c.outcomes.push({turn:v.turn,win:v.win,source:'game',text:v.name+'战斗结束'})
   c.news.push('第'+v.turn+'回合 · 游戏战报 · '+v.name+(v.win?'获胜':'未获胜'));changed=true
 }
 c.news=c.news.slice(-100)
 return changed
}
