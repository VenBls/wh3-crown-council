import {useState} from 'react'
import {ChevronDown} from 'lucide-react'
import {Modal,useC,Empty} from './context'
import {roomUsage,type ModelCall,type TokenUse} from '../shared/usage'
import {comma} from '../shared/model'
import './usage.css'

const labels:Record<ModelCall['kind'],string>={joint:'合写',single:'发言',seat:'逐席发言',repair:'补齐发言',staff:'人事安排'}
const channels={codex:'Codex',openai:'OpenAI',compatible:'兼容服务'}
function Split({t}:{t:TokenUse}){
 return <div className="usageSplit">
   <div><span>输入 {comma(t.input)}</span><span>输出 {comma(t.output)}</span></div>
   <div className="usageTrack" aria-hidden><i style={{width:t.input/(t.input+t.output)*100+'%'}}/></div>
   {(t.cached!=null||t.reasoning!=null)&&<div><small>{t.cached!=null&&'含缓存 '+comma(t.cached)}</small><small>{t.reasoning!=null&&'含推理 '+comma(t.reasoning)}</small></div>}
 </div>
}
export function Usage({id}:{id:string}){
 const {c}=useC()
 const [current,toggle]=useState(false)
 const [limit,show]=useState(12)
 const r=c.rooms.find(t=>t.id===id)
 if(!r)return <Modal title="会场用量"><Empty>当前存档中没有这间会场</Empty></Modal>
 const u=roomUsage(r,current?c.turn:undefined)
 const multiple=r.messages.some(m=>m.calls?.length&&m.turn!==c.turn)
 return <Modal title="会场用量" caption={(r.mode==='private'?'私聊 · '+r.title:r.topic||r.title)}>
   <div className="usage">
   {multiple&&<div className="usagePeriod">{['本会场全部','第 '+c.turn+' 回合'].map((label,i)=><button key={i} aria-pressed={+current===i} onClick={()=>{toggle(!!i);show(12)}}>{label}</button>)}</div>}
   {!u.calls.length?<Empty>这个回合还没有模型记录</Empty>:<>
    <div className="usageTotals">
      <div><small>已知 token</small><strong>{comma(u.reported?u.total:null)}</strong></div>
      <div><small>模型请求</small><strong>{comma(u.calls.length)}</strong></div>
      <div><small>用量回执</small><strong>{comma(u.reported)} / {comma(u.calls.length)}</strong></div>
    </div>
    {!!u.reported&&<Split t={u}/>}
    {!!u.missing&&<p>有 {u.missing} 次请求未回传用量，已从 token 合计中排除。</p>}
    <h3>请求明细</h3>
    {u.calls.slice(-limit).reverse().map(({kind,channel,seats,turn,at,by,ms,tokens},i)=><details key={u.calls.length-i+'-'+at}>
     <summary><span>{kind==='joint'?seats+' 人':by+' · '}{labels[kind]}<small>第 {turn} 回合 · {channels[channel]} · {(ms/1000).toFixed(1)} 秒</small></span>
     <b>{tokens?comma(tokens.total):'未回传'}</b><ChevronDown/></summary>
     <small>{new Date(at).toLocaleString('zh-CN')} · {seats} 席</small>
     {tokens?<Split t={tokens}/>:<small>服务没有提供有效的 token 明细</small>}
    </details>)}
    {u.calls.length>limit&&<button className="usageMore" onClick={()=>show(limit+20)}>再看 {Math.min(20,u.calls.length-limit)} 条</button>}
   </>}
   <small className="usageNote">仅统计本会场有记录的发言。多人合写计一次，补答单独计。未提交的请求、画像和人物生成不计入。实际额度与费用以服务商为准。</small>
   </div>
 </Modal>
}
