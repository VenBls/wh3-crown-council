import type {BattleInfo,BattleLine,Unit,Campaign,Live} from '../shared/model.ts'
export const phases:Record<string,string>={deployment:'部署',intro:'开场',conflict:'交战',done:'战斗结束'}
export function battleDiff(previous:{units:Unit[],battle?:BattleInfo}|undefined,l:Live,at=Date.now()){
 const out:BattleLine[]=[]
 const before=new Map(previous?.units.map(u=>[u.key,u])||[])
 const info=l.battle
 const add=(kind:string,body:string,keys:string[]=[])=>out.push({at,kind,body,keys})
 if(!previous)add('接入',(info?.title||'单机战斗')+' · 已核对本方 '+l.units.length+' 支部队')
 if(info?.phase&&info.phase!==previous?.battle?.phase)add('阶段',phases[info.phase]||info.phase)
 if(info?.speed!=null&&info.speed!==previous?.battle?.speed)add('时间',info.speed===0?'游戏已暂停':'游戏速度 '+info.speed+' 倍')
 const earlier=previous?.battle?.enemies
 if(info?.enemies){
   for(const e of info.enemies)if(!earlier?.some(x=>x.key===e.key))add('侦察','发现敌军 #'+e.key+' '+e.name+' · '+e.men+' 人，坐标 ('+e.x+', '+e.z+')')
   for(const e of earlier||[])if(!info.enemies.some(x=>x.key===e.key))add('失联','敌军 #'+e.key+' '+e.name+' 离开视野，末次坐标 ('+e.x+', '+e.z+')')
 }else if(earlier)add('侦察','视野读取中断，停止更新敌军位置')
 const labels=new Map<string,string[]>()
 function note(k:string,body:string){const list=labels.get(body)||[];list.push(k);labels.set(body,list)}
 for(const u of l.units){
    const old=before.get(u.key)
    if(!old){if(previous)note(u.key,'加入本方名单');continue}
    if(u.exposed!==undefined&&old.exposed!==undefined&&u.exposed!==old.exposed)note(u.key,u.exposed?'已暴露在对方视野内':'离开对方视野')
    if(u.guard!==old.guard)note(u.key,u.guard?'开启守卫模式':'解除守卫模式')
    if(u.leased!==old.leased||u.auto!==old.auto||u.script!==old.script){
      if(u.auto&&u.leased)note(u.key,'游戏 AI 已接管')
      else if(u.auto)note(u.key,'转为游戏 AI 控制')
      else if(u.script)note(u.key,'任务脚本控制')
      else if(!u.leased)note(u.key,'已解除 AI 或脚本控制')
    }
    if(u.routing!==old.routing)note(u.key,u.routing?'开始溃逃':'不再溃逃')
    if(u.melee!==old.melee)note(u.key,u.melee?'进入近战':'脱离近战')
    if(u.moving!==old.moving)note(u.key,u.moving?'开始移动':'停止移动')
    if(u.men!=null&&old.men!=null&&u.men!==old.men&&u.men===0)note(u.key,'存活人数为零')
    else if(u.men&&old.men&&Math.floor((u.men-1)/10)<Math.floor((old.men-1)/10))note(u.key,'剩余 '+u.men+' 人')
    before.delete(u.key)
 }
 for(const k of before.keys())note(k,'离开本方可读名单')
 for(const [body,keys] of labels)add('实机',body,keys)
 return out
}
// Totals are changes in observed living models. Reinforcements, healing and
// missing rows are accounted for separately. Never infer deaths from absence.
function recordStrength(c:Campaign,l:Live,rows:BattleLine[]){
 const at=l.at
 const r=c.report??={since:at,last:at,from:l.battle?.phase||'unknown',roster:[],gaps:0,seq:l.seq}
 if(r.finished)return false
 const first=!r.roster.length
 let dirty=first||at-r.last>=6000
 if(at-r.last>14000&&l.seq-r.seq>20){
   rows.unshift({at,kind:'同步',body:'采集中断后恢复，期间变化按前后两次读数计算。',keys:[]})
   r.gaps++
 }
 const seen=new Set<string>()
 for(const u of l.units){
   if(u.men==null||!Number.isSafeInteger(u.men)||u.men<0||seen.has(u.key))continue
   seen.add(u.key)
   const saved=r.roster.find(x=>x.key===u.key)
   if(!saved){
     r.roster.push({key:u.key,name:u.name.replace(/ · [0-9]+ 人$/,''),first:u.men,last:u.men,kills:u.kills,initial:u.initial,min:u.men,losses:0,gains:0,entered:at,seen:at,present:true,joined:!first})
     dirty=true
     continue
   }
   const diff=u.men-saved.last
   if(u.kills!=null)saved.kills=u.kills
   if(diff||!saved.present)dirty=true
   if(diff<0)saved.losses-=diff
   if(diff>0)saved.gains+=diff
   saved.last=u.men;saved.min=Math.min(saved.min,u.men);saved.seen=at;saved.present=true
 }
 for(const u of r.roster)if(u.present&&!seen.has(u.key)){u.present=false;dirty=true}
 r.last=at;r.seq=l.seq
 if(l.battle?.phase==='done'){
   r.finished=at;dirty=true
   rows.push({at,kind:'归档',body:'游戏已进入结算。已保存最后一次可读兵力。',keys:[]})
 }
 return dirty
}
export function updateBattle(c:Campaign,l:Live){
 const rows=battleDiff(c.journal?c:undefined,l,l.at)
 const changed=recordStrength(c,l,rows)
 const terrainChanged=l.terrain&&l.terrain.cells.length!==c.terrain?.cells.length
 if(l.terrain)c.terrain=l.terrain
 const seen=l.battle?.enemies
 if(seen){
   const lost=(c.lostContacts||[]).filter(u=>!seen.some(e=>e.key===u.key))
   for(const u of c.battle?.enemies||[])if(!seen.some(e=>e.key===u.key))lost.push({...u,seen:l.at})
   c.lostContacts=lost.slice(-100)
 }
 const prev=JSON.stringify([c.units,c.battle]);c.units=l.units;c.battle=l.battle
 if(rows.length)c.journal=[...(c.journal||[]),...rows].slice(-5000)
 return !!terrainChanged||changed||rows.length>0||prev!==JSON.stringify([c.units,c.battle])
}

