import {z} from 'zod'
import type {Role,Campaign,Prefs,Reasoning,DialogueProfile} from '../shared/model.ts'
import {nativeProfile,put,persist} from './db.ts'
import {digest} from './saves.ts'
import {ensure} from './council.ts'
import {codexModels} from './codex.ts'
import type {ModelChoice} from './codex-stream.ts'

const levels=['low','medium','high','xhigh','max','ultra'] as const
const labels:Record<Reasoning,string>={low:'低',medium:'中',high:'高',xhigh:'极高',max:'最大',ultra:'超高'}
const shape=z.object({
 model:z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9:._/-]{0,119}$/).refine(v=>!v.includes('..')&&!v.includes('//')&&!/^(?:sk-|gh[pousr]_|github_pat_|https?:)/i.test(v)).optional(),
 effort:z.enum(levels).optional()
})
export type Picker={personal:boolean,options:ModelChoice[],route:string}
export const endpoint=(p:Prefs)=>p.provider==='compatible'?'compatible-'+digest(p.baseURL).slice(0,24):p.provider
const capabilities=z.array(z.object({model:z.string(),primary:z.boolean(),efforts:z.array(z.enum(levels))})).max(80)
function supported(model:string,effort?:Reasoning){
 if(!effort)return
 const choices=capabilities.safeParse(nativeProfile('codex-choices'))
 const allowed=choices.success?choices.data.find(x=>model?x.model===model:x.primary)?.efforts:undefined
 if(!allowed?.length||allowed.includes(effort))return effort
 // A personal model may support fewer levels than the global model.
 return levels.slice(0,levels.indexOf(effort)).reverse().find(x=>allowed.includes(x))||allowed[0]
}
const modelId=(p:Prefs)=>p.provider==='codex'?p.model:p.provider==='openai'?p.apiModel:p.provider==='compatible'?p.compatModel:''
export function readProfile(p:Prefs,a?:Role):DialogueProfile{
 const id=endpoint(p)
 const raw=a?a.dialogueProfiles?.[id]:nativeProfile(id)
 const entry=shape.safeParse(raw)
 if(!entry.success)return {}
 const {model,effort}=entry.data
 if(p.provider!=='compatible'&&model?.includes('/'))return {}
 return {model,effort:effort==='ultra'&&p.provider!=='codex'?undefined:effort}
}
// The current provider and endpoint always come from the active greeting.
// Inheritance only changes the model and effort fields of a text request.
export function tuning(p:Prefs,a?:Role):Prefs{
 if(p.provider==='offline')return p
 const common=readProfile(p),role=a?readProfile(p,a):{}
 const model=role.model||common.model||modelId(p)
 const effort=role.effort??common.effort??p.effort
 return {...p,[p.provider==='codex'?'model':p.provider==='openai'?'apiModel':'compatModel']:model,effort:p.provider==='codex'?supported(model,effort):effort}
}
export async function picker(p:Prefs,signal:AbortSignal,personal=false):Promise<Picker>{
 const options=p.provider==='codex'?await codexModels(signal):[]
 if(options.length&&!signal.aborted)put('native-profile:codex-choices',options)
 return {personal,options,route:endpoint(p)}
}
function available(p:Prefs,m:Picker,a:Role){
 const active=tuning(p,m.personal?a:undefined)
 const id=modelId(active)
 const choice=m.options.find(i=>id?i.model===id:i.primary)
 const efforts=choice?.efforts??(p.provider==='codex'?['low','medium','high']:['low','medium','high','xhigh',...(p.provider==='openai'?['max']:[])])
 return {model:choice?.model||id||'服务默认',effort:active.effort||(p.provider==='codex'?'low':undefined),efforts}
}
export function profileView(p:Prefs,m:Picker|undefined,a:Role,preview=false){
 if(!m||m.route!==endpoint(p)||p.provider==='offline')return {
   caption:'对话模型 · 当前离线',subject:'点肖像下的服务键，选择 Codex 或已配置的默认服务。',
   first:'返回设置',second:'人物卡',third:'回到私聊',body:'离线模式使用本地规则。在线聊天才会调用模型。请勿在游戏里填写密钥。'}
 const local=readProfile(p,m.personal?a:undefined)
 const {model,effort}=available(p,m,a)
 const source=m.personal?'全局':'服务'
 const what=m.personal?a.name+(preview?'（预览）':''):'本机全部人物'
 const current=effort?labels[effort]:'服务默认'
 const description=p.provider==='codex'&&m.options.length?'点「下个模型」轮换本机可用列表。':'输入模型 ID 后点「应用」。'
 return {caption:'对话模型 · '+what,subject:(local.model?'已指定 ':'沿用'+source+' ')+model+' · 推理 '+current+(local.effort?'':'（继承）'),
   first:m.personal?'范围 此人':'范围 全局',second:m.options.length?'下个模型':'填写模型名',third:'推理 '+current,
   body:'点「范围」切换全局或此人。'+description+'点「推理」切换强度。「重置」恢复继承。私聊和单人发言按人物设置，全员合议共用全局档位。'+(preview?'主菜单个人设置只供预览，全局设置会保存。':'绘图和审批不受影响。')}
}
function record(c:Campaign,a:Role,route:string,next:DialogueProfile){
 a.dialogueProfiles??={}
 if(next.model||next.effort)a.dialogueProfiles[route]=next
 else delete a.dialogueProfiles[route]
 if(c.source!=='manual')persist(c)
}
export function setPersonal(c:Campaign,a:Role,p:Prefs,id:string,level:string){
 ensure(p.provider!=='offline','请先连接在线服务。')
 const parsed=shape.safeParse({model:id.trim()||undefined,effort:level==='auto'?undefined:level})
 ensure(parsed.success,'请核对模型 ID 和档位。')
 const {model,effort}=parsed.data
 ensure(p.provider==='compatible'||!model||(!model.includes('/')&&model.length<=90),'此服务不支持该模型 ID。')
 ensure(!effort||p.provider==='codex'||effort!=='ultra'&&(effort!=='max'||p.provider==='openai'),'此服务不支持该档位。')
 record(c,a,endpoint(p),parsed.data)
}
export function setProfile(c:Campaign,a:Role,p:Prefs,m:Picker,action:'next'|'effort'|'reset'|'apply',input=''){
 ensure(p.provider!=='offline'&&m.route===endpoint(p),'请先连接在线服务。')
 const next=action==='reset'?{}:readProfile(p,m.personal?a:undefined)
 const {efforts}=available(p,m,a)
 if(action==='next'){
    const choices=['',...m.options.map(x=>x.model)]
    ensure(m.options.length,'请填写模型 ID 后点应用。')
    next.model=choices[(choices.indexOf(next.model||'')+1)%choices.length]||undefined
 }
 if(action==='apply'){
    const id=input.trim()
    const valid=shape.safeParse({model:id})
    ensure(valid.success&&(p.provider==='compatible'||(!id.includes('/')&&id.length<=90)),'请只填模型 ID，不要输入密钥、地址或命令。')
    ensure(p.provider!=='codex'||!m.options.length||m.options.some(x=>x.model===id),'此模型不在本机 Codex 的可选列表里。')
    next.model=id
 }
 if(action==='effort'){
    const choices=[undefined,...levels.filter(x=>efforts.includes(x))]
    ensure(choices.length>1,'此模型不提供可选推理档位。')
    next.effort=choices[(choices.indexOf(next.effort)+1)%choices.length]
 }
 if(next.effort&&(action==='next'||action==='apply')){
    const chosen=m.options.find(o=>o.model===next.model)
    if(chosen&&!chosen.efforts.includes(next.effort))delete next.effort
 }
 if(m.personal)record(c,a,m.route,next)
 else put('native-profile:'+m.route,next)
}
