import {strength,type Unit,type Campaign} from '../shared/model.ts'

// Both live reports and archived orders should identify regiments by name.
export function troopName(name:string){
 const label=name.split(' · ')[0].trim()
 return !label||/^#?\d+$/.test(label)||label.includes('_')?'未识别兵种':label
}
export function rosterSummary(units:{name:string}[],limit=8){
 const kinds=new Map<string,number>()
 for(const {name} of units){
    const key=troopName(name)
    kinds.set(key,(kinds.get(key)||0)+1)
 }
 const list=[...kinds].slice(0,limit).map(([name,n])=>name+' × '+n).join('、')
 return list+(kinds.size>limit?' 等 '+kinds.size+' 种':'')
}

// Only offer whole, unambiguous sets that fieldSpeech could actually address.
// The draft is still validated against the live roster when it is sent.
export function rosterRows(units:Unit[],own:boolean){
 const groups=new Map<string,Unit[]>()
 for(const u of units){
    const key=troopName(u.name)
    if(!groups.has(key))groups.set(key,[])
    groups.get(key)!.push(u)
 }
 return Array.from(groups,([name,set])=>{
    const stacks=set.length
    const men=set.every(u=>u.men!==undefined)?set.reduce((n,u)=>n+u.men!,0):undefined
    const free=own&&set.every(u=>u.active&&u.leased===false&&!u.auto&&!u.script&&!u.routing&&u.men!==0)
    const addressable=name!=='未识别兵种'
    const actions:string[]=[]
    if(addressable&&free){
       if(set.every(u=>u.canGuard!==false)){
          if(!set.every(u=>u.guard))actions.push('开启守卫模式')
          if(set.some(u=>u.guard))actions.push('关闭守卫模式')
       }
       actions.push('持续守点','主动接敌')
    }
    const status:string[]=[]
    const mark=(flag:'leased'|'routing'|'melee'|'moving'|'guard',label:string)=>{
       const n=set.filter(u=>u[flag]).length
       if(n)status.push(n===stacks?label:n+' 队'+label)
    }
    if(own)mark('leased','受托')
    mark('routing','溃退');mark('melee','接战');mark('moving','移动')
    if(own)mark('guard','守卫')
    return {name,stacks,men,status:status.join(' · ')||(own?free?'待命':'不可调动':'未见接战'),
       subject:addressable?((own?(stacks>1?'全部':''):(stacks>1?'最近的':''))+name):'',actions}
 })
}

export function fieldReport(c:Campaign,text:string){
 const engaged=c.units.filter(u=>u.melee),routing=c.units.filter(u=>u.routing)
 if(/战损|减员|伤亡|损失|战果|击杀/.test(text)){
    if(!c.report?.roster.length)return '还没有足够的兵力记录，暂时无法核算战损。'
    const d=strength(c.report)
    return '首次点验 '+d.initial+' 人'+(d.joined?'，增援 '+d.joined+' 人':'')+'，现有名册 '+d.onList+' 人。'+
      (d.missing?'另有 '+d.missing+' 队失联，暂不计作全灭。':'')+'已记录减员 '+d.losses+' 人'+
      (d.gains?'、补回 '+d.gains+' 人':'')+'。'+(d.kills==null?'':'本方累计击杀 '+d.kills+'。')
 }
 if(/哪些.*接战|谁.*接战|谁.*溃退|哪.*溃退/.test(text)){
    return (engaged.length?'正在接战的有'+rosterSummary(engaged)+'。':'目前没有本方部队接战。')+
       (routing.length?'正在溃退的有'+rosterSummary(routing)+'。':'本方没有部队溃退。')
 }
 const enemies=c.battle?.enemies?.filter(e=>e.valid&&e.men>0)??[]
 return '我方名册 '+c.units.length+' 队，接战 '+engaged.length+' 队，溃退 '+routing.length+' 队。'+
    (enemies.length?'视野内有 '+enemies.length+' 队敌军，'+rosterSummary(enemies)+'。':'当前没有可确认的敌军目标，视野外的动向不明。')
}
