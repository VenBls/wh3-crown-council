import {publicPools,type Resource} from '../shared/resources.ts'
import {loc} from './paths.ts'
import type {esf,Item} from './esf.ts'

// An unrelated faction can own bookkeeping keys belonging to several DLCs.
// Require the owning culture AND a real value. Zero and "not read" differ.
export function resources(faction:string,entries:[unknown,unknown][]):Resource[]|undefined{
 const group=faction.split('_').find(k=>Object.hasOwn(publicPools,k))
 if(!group||!entries.length||entries.length>512)return
 const items:Resource[]=[]
 for(const key of publicPools[group]){
   const r=entries.filter(([k])=>k===key)
   if(r.length!==1)continue
   const value=r[0][1]
   if(typeof value!=='number'||!Number.isSafeInteger(value)||Math.abs(value)>2147483647)continue
   const name=loc(key,'resource')
   if(!name||name===key||/[{}\[\]\r\n]/.test(name)||name.length>50||items.some(i=>i.name===name))continue
   items.push({key,name,value})
 }
 return items.length?items:undefined
}
export function savedResources(e:ReturnType<typeof esf>,player:Item,faction:string){
 try{
    const q=e.child(player,'POOLED_RESOURCE_MANAGER','POOLED_RESOURCE')
    if(q&&q.n&&q.n<=512)return resources(faction,e.parts(q).map(z=>{
      const [key,value,factors]=e.parts(z)
      return [key?.v,factors?.key==='POOLED_RESOURCE_FACTOR'?value?.v:undefined]
    }))
 }catch{/* Some overhaul campaigns have different record layouts. */}
}
