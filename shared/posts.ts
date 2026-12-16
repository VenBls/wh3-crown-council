import {postNames,type Campaign} from './model.ts'
import {regime} from './realms.ts'

const standard=[['省长','财税官','治安官'],['市长','营造官','守备官']]
type LocalPost={title:string,level:'province'|'town',index:number,alias:string}
function terms(c:Campaign){
 const out:LocalPost[]=[]
 const keys=regime(c)==='mobile'?[1]:[0,1]
 for(const n of keys){
   const level=n?'town':'province'
   for(const [i,title] of postNames(n?'r:':'p:',c).entries()){
     const names=[title,standard[n][i]]
     if(n===1&&i===0)names.push('镇长')
     for(const alias of new Set(names))out.push({title,level,index:i,alias})
   }
 }
 return out.sort((a,b)=>b.alias.length-a.alias.length)
}
export function parsePost(c:Campaign,text:string){
 let q=text
 const found:LocalPost[]=[]
 for(const term of terms(c)){
    if(!q.includes(term.alias))continue
    q=q.replaceAll(term.alias,' ')
    if(!found.some(t=>t.title===term.title&&t.level===term.level))found.push(term)
 }
 return found.length===1?found[0]:undefined
}
export function exactPost(c:Campaign,title:string){
 return terms(c).find(t=>t.alias===title)
}
export function postTitle(c:Campaign,scope:string,title:string){
 const m=exactPost(c,title)
 if(!m||!(scope.startsWith(m.level==='town'?'r:':'p:')))return title
 // Keep the recorded title when an older save already has that post.
 const office=c.offices.find(d=>d.scope===scope)
 if(office&&c.roles.some(a=>a.dept===office.id&&a.title===title&&!a.archived))return title
 return m.title
}
export function postJob(c:Campaign,scope:string,title:string){
 const mobile=regime(c)==='mobile'
 const position=exactPost(c,title)
 if(!position)return ''
 const p=postNames('p:',c),t=postNames('r:',c)
 const jobs=position.level==='province'?[
  '汇总属地需求，核对行省范围、人口盈余与敕令资格，呈交一份综合简报。',
  '比较行省税收和免税代价，核算控制力风险，报上级复核。',
  '对照控制力、不同来源的腐蚀与瘟疫，区分治安问题与驻军情况。'
 ]:mobile?[
  '看管指定驻地，随时向随军首领汇报，不推定已有城镇行政权。',
  '核对当地资源和可办事项，向'+t[0]+'汇报。没有建设报价时不承诺支出。',
  '清点有记录的驻地守军，报告可见动向。失去据点即停止代管。'
 ]:[
  '统筹本地建设与开支，向'+(c.offices.some(d=>d.scope===scope&&d.parent)?p[0]:'上级')+'报告。不得代替全省改变税制。',
  '核对建筑槽、城镇等级、工期、资源与费用，向'+t[0]+'呈报。',
  '清点当地驻军，报告防务建筑与治安缺口。驻军数不能替代控制力。'
 ]
 return jobs[position.index]
}
