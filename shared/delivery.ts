import type {Live,Order} from './model.ts'

type Delivery={mode:'direct'|'select'|'button'|'read',wire:string,label:string,explain:string,permit?:string}
const direct=new Set(['tax','manage','campBuild','build','skill','stance','research'])
// Consent never belongs to a draft, a model or a standing mandate. This is
// the effect of the next single issue on the current game view.
export function delivery(o:Order,live?:Live):Delivery|undefined{
 if(direct.has(o.type))return {mode:'direct',wire:o.type,label:'后台执行',explain:'直接调用游戏接口，不选中单位、切换面板或移动镜头。'}
 if(!['muster','recruit','edict'].includes(o.type))return
 const permit=[o.id,o.type,o.turn,o.session].join('/')
 if(o.type==='edict')return {mode:'select',wire:'panelEdict',permit,label:'切换城镇',
    explain:'本次会在游戏内选中对应城镇，展开戒律列表并选择指定项。'}
 const [army,ch]=o.units
 if(o.type==='muster'){
    const open=live?.kind==='campaign'&&live.session===o.session&&live.turn===o.turn&&live.armies?.some(f=>f.key===army&&f.character===ch&&f.staff?.muster)
    if(open)return {mode:'read',wire:'readMuster',label:'只读当前面板',explain:'已识别军团 #'+army+' 的招募面板。仅核对当前报价，不改变选择。'}
    return {mode:'select',wire:'panelMuster',permit,label:'切换军团',
       explain:'可先在游戏中自行打开军团 #'+army+' 的招募面板。允许切换会选中这支军团并打开面板，不会直接招兵。'}
 }
 return {mode:'button',wire:'panelRecruit',permit,label:'使用当前面板',
    explain:'只点已打开的军团 #'+army+' 的招募兵牌。换人、关面板或报价变化都会停止，不重新选择军团。'}
}

export function commandName(o:Order,live:Live,permit?:unknown){
 const method=delivery(o,live)
 if(method?.permit&&(permit!==method.permit||o.delegated||live.session!==o.session||live.turn!==o.turn))
    throw Error('已保留游戏视角。本案需要使用游戏界面，请在本张政务卡单独授权。')
 return method?.wire||o.type
}
