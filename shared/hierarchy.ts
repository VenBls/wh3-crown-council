import {activeRole,scopeName,type Campaign,type Role} from './model.ts'

// Appointments and institutions are independent. A department's parent
// doesn't grant that parent the right to speak for a subordinate.
export function directory(c:Campaign,kind:Role['kind']='strategy'){
 const staff=c.roles.filter(r=>r.kind===kind&&!r.archived)
 const people=staff.filter(r=>activeRole(c,r))
 const waiting=staff.filter(r=>!activeRole(c,r))
 const byId=new Map(people.map(a=>[a.id,a]))
 const parent=new Map<string,string>(),issues=new Map<string,string>()
 const reports=new Map<string,Role[]>()
 for(const a of people){
   let boss=a.boss
   if(boss&&!byId.has(boss)){issues.set(a.id,'原上级不在当前岗位');boss=''}
   for(let b=boss;b;b=parent.get(b)||''){
     if(b===a.id){issues.set(a.id,'汇报关系存在循环，需重新指定上级');boss='';break}
   }
   parent.set(a.id,boss)
   if(!reports.has(boss))reports.set(boss,[])
   reports.get(boss)!.push(a)
 }
 const path=(a:Role)=>{
   const chain:Role[]=[]
   for(let id=parent.get(a.id);id;id=parent.get(id))chain.unshift(byId.get(id)!)
   return chain
 }
 const direct=(id:string)=>reports.get(id)||[]
 const office=(a:Role)=>c.offices.find(d=>d.id===a.dept)
 const assignment=(a:Role)=>c.commissions.filter(s=>s.who===a.id&&s.until==null)
 const find=(a:Role,q:string)=>[a.name,a.title,a.duty,office(a)?.name,scopeName(c,a.scope),...assignment(a).map(s=>s.forceName+' #'+s.key)].join(' ').toLowerCase().includes(q.trim().toLowerCase())
 const tree=(q='')=>{
   const nodes:{role:Role,level:number,matched:boolean}[]=[]
   const pending=direct('').map(a=>({role:a,level:0})).reverse()
   while(pending.length){
     const {role,level}=pending.pop()!
     nodes.push({role,level,matched:find(role,q)})
     for(const r of direct(role.id).slice().reverse())pending.push({role:r,level:level+1})
   }
   if(!q.trim())return nodes
   const kept=new Set(nodes.filter(x=>x.matched).map(x=>x.role.id))
   for(let i=nodes.length-1;i>=0;i--){
     const id=nodes[i].role.id
     if(kept.has(id))kept.add(parent.get(id)!)
   }
   return nodes.filter(x=>kept.has(x.role.id))
 }
 return {people,waiting,parent,issues,path,direct,office,assignment,tree,find}
}
export function personnelSecretary(c:Campaign){
 const allowed=c.roles.filter(a=>a.kind==='strategy'&&activeRole(c,a)&&
   !/^[rp]:/.test(a.scope)&&!c.offices.some(d=>d.id===a.dept&&/^[rp]:/.test(d.scope)))
 return allowed.find(a=>a.duty==='秘书')||allowed.find(a=>a.duty==='组织')
}
