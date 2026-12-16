import type {Campaign,Terrain,Tile} from '../shared/model.ts'
export function decodeGround(text:string,session:string):Terrain|undefined{
 const lines=text.trim().split(/\r?\n/)
 const [ver,sid,span,total]=lines.shift()!.split('\t')
 const count=Number(total),step=Number(span)
 if(ver!=='G1'||sid!==session||!Number.isSafeInteger(count)||count<=0||count>2600||step!==32||lines.pop()!=='END\t'+total||lines.length!==count)return
 const cells:Tile[]=[],used=new Set<string>()
 for(const line of lines){
   const parts=line.split('\t')
   const [a,b,h,k,c]=parts
   if(parts.length!==5||![a,b].every(x=>/^-?\d+$/.test(x)&&Math.abs(+x)<=8192&&+x%step===0)||!(h==='-'||/^-?\d{1,6}$/.test(h))||!/^[-\w]{1,90}$/.test(k)||!['0','1','-'].includes(c)||used.has(a+','+b))return
   cells.push([+a,+b,h==='-'?null:+h,k==='-'?'':k,c==='-'?null:c==='1'])
   used.add(a+','+b)
 }
 return {step,cells}
}
export function groundBrief(c:Campaign,q:string){
 const g=c.terrain
 if(!g?.cells.length)return '当前没有地形栅格，不推断地形。'
 const kinds:Record<string,number>=Object.create(null)
 let lowest:Tile|undefined,highest:Tile|undefined,limited=0,read=0
 for(const row of g.cells){
   const [,,h,k,clear]=row
   if(k)kinds[k]=(kinds[k]||0)+1
   if(h!=null){
     if(!lowest||h<lowest[2]!)lowest=row
     if(!highest||h>highest[2]!)highest=row
   }
   if(clear!=null)read++
   if(clear===false)limited++
 }
 const lookups=Array.from(q.matchAll(/(-?\d{1,4})\s*[,，]\s*(-?\d{1,4})/g)).slice(0,6).map(([,x,z])=>{
   const a=Math.round(+x/g.step)*g.step,b=Math.round(+z/g.step)*g.step
   return [x,z,g.cells.find(t=>t[0]===a&&t[1]===b)||'未采样']
 })
 return {采样间距米:g.step,采样点:g.cells.length,字段顺序:['X','Z','高度米','地表键','10米方块无通行限制'],最低样点:lowest,最高样点:highest,地表样点数:kinds,通行已测点:read,通行受限点:limited,询问坐标附近:lookups}
}

