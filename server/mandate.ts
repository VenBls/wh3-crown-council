import {z} from 'zod'
import {delivery} from '../shared/delivery.ts'
import {discussionOnly} from '../shared/chat.ts'
import {inBattle,type Campaign,type Order,type Live} from '../shared/model.ts'
import {nativeRules,put} from './db.ts'

const modes=['auto','major','manual'] as const
const mode=z.enum(modes).catch('manual')
const rule=z.object({civil:mode.default('auto'),field:mode.default('auto'),panels:z.boolean().catch(false)})
export type Rules=z.infer<typeof rule>
export const ruleNames={auto:'全自动',major:'仅重大',manual:'逐项批'}
export function rules():Rules{
 const value=rule.safeParse(nativeRules())
 return value.success?value.data:{civil:'manual',field:'manual',panels:false}
}
export function changeRule(key:keyof Rules){
 const r=rules()
 if(key==='panels')r.panels=!r.panels
 else r[key]=modes[(modes.indexOf(r[key])+1)%modes.length]
 put('native-rules',r)
 return r
}
export function setRules(value:unknown){
 const next=z.object({civil:z.enum(modes),field:z.enum(modes),panels:z.boolean()}).strict().parse(value)
 put('native-rules',next)
}
export const majorTypes=new Set(['staff','hire','treaty','ruling','resolve','fight','occupy','cityResult','battleStep','prize','endTurn','assault','siege','skill','manage','edict'])
export function important(c:Campaign,o:Order){
 if(majorTypes.has(o.type)||o.slate||o.type==='build'&&o.units[3])return true
 if(inBattle(o.type))return o.type==='engage'||o.units.length>=5
 return o.amount>=3000||o.amount>0&&(c.gold==null||o.amount*4>=c.gold)
}
export function disposition(c:Campaign,l:Live,o:Order,r:Rules){
 const mode=inBattle(o.type)?r.field:r.civil
 const major=!!important(c,o),method=delivery(o,l)
 const hold=mode==='manual'?'逐项审批':mode==='major'&&major?'重大事项':method?.permit&&!r.panels?'保留当前游戏视角':''
 return {major,hold,permit:method?.permit}
}
// Questions, hypothetical orders, quotes and negative instructions are
// consultation even if a provider would have produced an actionable draft.
export function wantsOrder(text:string,forced=false){
 const q=text.normalize('NFKC').trim().replace(/\s+/g,'')
 if(!q||discussionOnly(q)||/[?？“”「」]|不要|别再|先别|别(?:给|让|去|建|修|动|攻|开|关|帮|招|下|派|射|交|执行|保留|研究|颁布|征|免|把|升|打|任)|不许|禁止|不准|不必|不需要|暂缓|暂不|先不|取消(?!免税)|停止(?!征税)|如果|假如|假设|能否|可否|是否|要不要|怎么样|怎么|如何|请问|为什么|什么|告诉我|介绍|请教|说说|觉得|看看|可行|有何|建议|风险|分析|讨论|举例|解释|汇报|报告|吗[。!]*$/.test(q)||/^别/.test(q))return false
 if(/["『』《》]|请勿|无需|不应|不想|不打算|(?:别|不|勿)(?:再|继续|给|将|把|恢复|取消|开始|现在|立即)?(?:免税|征税|收税|招募|进攻|建设|开战|出兵|移动|调动|建造|守点|巡逻)|能不能|可不可以|会不会|想知道|意味着|影响如何|有何影响|利弊|后果|请示|之前说过|只是举例/.test(q))return false
 if(forced)return true
 // A polite, explicit instruction such as “请将洛瑟恩所在的伊泰恩行省免税”。
 if(/^(?:@[^,:]{1,16}[,:]?)?(?:(?:财政大臣|秘书|内政官|副官)[,:]?)?请(?:给|把|将|为).{1,60}(?:免税|恢复征税|恢复收税|取消免税)[。!]*$/.test(q))return true
 return /^(?:@[^,，:]{1,16}[,，:]?)?(?:(?:秘书|副官|随军副官|财政大臣|内政官|各位)[,，:]?)?(?:交办|下令|解散|执行|请立即|请你|请帮我|请安排|命令|派遣|让|帮我|替我|给我|把|立刻|立即|安排|保留|留出|设立|任命|招募|建造|修建|升级|研究|颁布|开启|关闭|停止征税|恢复征税|免税|(?:在|为|给).+(?:免税|恢复征税|建造|修建)|设为|组建|召集)/.test(q)||
    /^(?:副官[,，:]?)?(?:#?\d+|骑兵|全部骑兵|所有骑兵|所有部队|全部部队|第.{1,4}军团|第.{1,4}部队).*(?:移动到|前往|接敌|守点|巡逻|进攻|攻击|外围机动|外侧机动|外围游弋|守卫模式|收回指挥权)/.test(q)
}
