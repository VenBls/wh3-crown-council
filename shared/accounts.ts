import type {Campaign,Office} from './model.ts'

// Budgets are local ceilings on council spending. They are never balances
// or transfers from the game's treasury. A zero cap means no local ceiling.
export function departmentAccount(c:Campaign,d:Office){
 let spent=0,committed=0
 for(const o of c.orders){
   if(o.turn!==c.turn||(o.type!=='invest'&&o.type!=='build'&&o.type!=='campBuild'))continue
   if((o.budgetOffice??c.roles.find(a=>a.id===o.owner)?.dept)!==d.id)continue
   if(o.status==='confirmed'||o.status==='simulated')spent+=o.amount
   if(o.status==='sent'||o.status==='unknown')committed+=o.amount
 }
 const remaining=d.budget>0?Math.max(0,d.budget-spent-committed):null
 return {spent,committed,remaining,cap:d.budget>0?d.budget:null}
}
export function accountsForModel(c:Campaign,offices:Office[]){
 return offices.map(({budget,...d})=>{
    const a=departmentAccount(c,{...d,budget})
    return {...d,本回合建设支出上限:a.cap??'未设上限',执行期限:a.cap?'每回合沿用，直至另行批改或撤销。每回合支出重新计算，余额不结转。':undefined,已确认支出:a.spent,在途或待核实:a.committed,
      剩余可批额度:a.remaining??'无部门限额，仍受国库和保留金约束'}
 })
}
