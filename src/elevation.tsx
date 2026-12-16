import {memo} from 'react'
import type {Terrain,Tile} from '../shared/model'
export function sample(g:Terrain|undefined,x:number,z:number){
 if(!g)return
 const a=Math.round(x/g.step)*g.step,b=Math.round(z/g.step)*g.step
 return g.cells.find(p=>p[0]===a&&p[1]===b)
}
const surfaceNames:Record<string,string>={grass:'草地',forest:'森林',dirt:'泥地',rock:'岩地',water:'水面',mud:'泥沼',sand:'沙地',snow:'雪地',road:'道路',scrub:'灌丛',stone:'石地'}
export function describe(t?:Tile){
 if(!t)return '此处未采样'
 return '附近样点 ('+t[0]+', '+t[1]+') · '+(t[2]!=null?'高度 '+t[2]+' 米':'高度未知')+' · '+(t[3]?surfaceNames[t[3]]||t[3]:'地表未知')+' · '+(t[4]==null?'通行性未知':t[4]?'10 米区域无寻路限制':'10 米区域存在寻路限制')
}
function surface(k:string){
 if(/forest|tree|wood|jungle|scrub/i.test(k))return 150
 if(/water|river|stream|sea|lake/i.test(k))return 208
 if(/swamp|marsh|bog|mud/i.test(k))return 180
 if(/road|sand|path|rock|dirt|gravel/i.test(k))return 40
 if(/snow|ice/i.test(k))return 222
 if(/grass|meadow/i.test(k))return 107
 return 198
}
export const Elevation=memo(function Elevation({g,scale,w,h}:{g:Terrain,scale:number,w:number,h:number}){
 const heights=g.cells.flatMap(t=>t[2]==null?[]:[t[2]])
 const low=Math.min(...heights),high=Math.max(...heights)
 const size=g.step*scale
 return <g pointerEvents="none">
 {g.cells.map(([x,z,y,k,clear])=>{
   const level=y==null?.2:(y-low)/Math.max(1,high-low)
   const left=w/2+x*scale-size/2,top=h/2-z*scale-size/2
   if(left+size<0||top+size<0||left>w||top>h)return null
   return <g key={x+':'+z}>
   <rect x={left} y={top} width={size+.4} height={size+.4} fill={'hsl('+surface(k)+' '+(k?'32':'12')+'% '+(15+level*28)+'%)'}/>
   {clear===false&&<path d={'M'+left+' '+(top+size)+'l'+size+' -'+size} stroke="#c09f76" strokeWidth="1.2" opacity=".7"/>}
   </g>
 })}
 </g>
},(a,b)=>a.g.cells.length===b.g.cells.length&&a.w===b.w&&a.h===b.h&&a.scale===b.scale)

