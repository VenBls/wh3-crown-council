import {createContext,useContext,type ReactNode} from 'react'
import {Crown,ChevronDown,X,LoaderCircle,Check,HelpCircle} from 'lucide-react'
import type {AppState,Role,Room,Order,Office,Draft,Message} from '../shared/model'
import type {Transcript,ChatDraft} from '../shared/chat'
export type Tab='议事厅'|'行政院'|'战术厅'|'角色库'|'议事录'
export type Result={id:string,request?:string,launch?:string,term?:import('../shared/steward').Term,key?:string,focus?:string,hint?:string,who?:string,candidate?:Role,added?:string[]}
export type Dialog={members?:string[],title?:string,request?:import('../shared/model').FieldRequest,kind:string,key?:string,mode?:string,role?:Role,office?:Office,draft?:Draft,order?:Order,room?:Room,topic?:string}
export type Context=AppState&{
 csrf:string,reportParent?:string,hasReview?:boolean,outbox:import('./outbox').Outbox,
 tab:Tab,nav:(t:Tab)=>void,active?:Room,choose:(r:Room,mark?:boolean)=>void,
 open:(d:Dialog|null)=>void,run:(d:Record<string,unknown>,options?:{close?:boolean,raw?:Blob,url?:string,compose?:string})=>Promise<Result|undefined>,
 dm:(a:Role,prompt?:string)=>void,notify:(s:string)=>void,busy:string,stop:()=>void,stream?:Transcript,drafts:Map<string,ChatDraft>,
}
export const Council=createContext<Context>(null!)
export const useC=()=>useContext(Council)
import {artwork,realm} from '../shared/realms'
export function Face({a,size=42,kind='',idx,portrait}:{a?:Pick<Role,'avatar'|'portrait'|'seal'>|Message,size?:number,kind?:string,idx?:number,portrait?:string}){
 const {c}=useC()
 const file=portrait||a?.portrait
 const owner=a&&('role' in a?c.roles.find(x=>x.id===a.role):'id' in a?c.roles.find(x=>x.id===a.id):undefined)
 if(owner?.legend&&!file&&a?.avatar===3&&a.seal!==false&&idx==null){
   const hue=[...owner.legend.subtype].reduce((h,x)=>(h*31+x.charCodeAt(0))%360,0)
   return <span aria-hidden="true" className={'face lordSeal '+kind} style={{width:size,height:size,fontSize:Math.round(size*.44),background:'radial-gradient(ellipse at 35% 20%,hsl('+hue+' 35% 39%),var(--hue,#263445) 48%,#0b111c 92%)'}}>{[...owner.name][0]}</span>
 }
 const legacyMinister=a&&(('role' in a&&a.role==='staff')||('id' in a&&a.id==='staff'))&&a.avatar===8&&'title' in a&&a.title==='组织大臣'
 const tile=idx??(legacyMinister?9:a?.avatar)??0
 return <span className={'face '+kind} style={{width:size,height:size}}><img alt="" src={file?'/portrait/'+file:artwork(realm(c.race),tile)}/></span>
}
export function Modal({title,caption,children,wide=false}:{title:string,caption?:string,children:ReactNode,wide?:boolean}){
 const {open}=useC()
 return <div className="shade" onMouseDown={e=>{if(e.target===e.currentTarget)open(null)}}><section className={'modal panel '+(wide?'wide':'')} role="dialog" aria-label={title} aria-modal="true">
 <header className="modalTitle"><div><h2>{title}</h2>{caption&&<small>{caption}</small>}</div><button className="icon" aria-label="关闭" onClick={()=>open(null)}><X/></button></header>{children}</section></div>
}
export function Field({label,children,tip}:{label:string,children:ReactNode,tip?:string}){return <label className="field"><span>{label}</span>{children}{tip&&<small>{tip}</small>}</label>}
export function Submit({children='保存',disabled=false}:{children?:ReactNode,disabled?:boolean}){
 const {busy,open}=useC()
 return <footer className="formBtns"><button type="button" onClick={()=>open(null)}>取消</button><button type="submit" className="gold" disabled={!!busy||disabled}>{busy?<LoaderCircle className="spin"/>:<Check/>}{children}</button></footer>
}
export function Empty({children}:{children:ReactNode}){return <div className="empty">{children}</div>}
export function PanelTitle({title,actions,count,icon}:{title:string,actions?:ReactNode,count?:number,icon?:ReactNode}){
 return <div className="pTitle"><h3>{icon}{title}{count!=null&&<em>{count}</em>}</h3>{actions}</div>
}
