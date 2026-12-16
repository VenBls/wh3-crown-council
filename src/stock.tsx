import {balances} from '../shared/resources'
import {comma,type Campaign} from '../shared/model'

export default function Stock({c,detail=false}:{c:Campaign,detail?:boolean}){
 const data=balances(c)
 if(!data.length)return null
 const previous=c.ledger.filter(f=>f.turn<c.turn).at(-1)
 return <div className={'stock'+(detail?' fullStock':'')} aria-label="派系专属资源">
   {data.map(item=>{
     const old=previous&&balances(previous).find(x=>x.key===item.key)
     const delta=old?item.value-old.value:0
     return <span key={item.key}><small>{item.name}</small><strong>{comma(item.value)}</strong>
      {detail&&!!delta&&<small className={delta>0?'rising':'falling'}>较第 {previous?.turn} 回合 {delta>0?'+':''}{comma(delta)}</small>}</span>
   })}
 </div>
}
