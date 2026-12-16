import type {Town,Edict} from './model.ts'

export function edictDetail(t:Town,item:Edict){
 const replace=t.selectedEdict&&t.selectedEdictKey!==t.edictKey?'将替换已选「'+t.selectedEdict+'」。':''
 const base=item.effects?.length?'基础效果 · '+item.effects.join('、'):'暂无可核实的基础效果说明'
 const detail=base.length<=850?base:base.slice(0,848)+'…'
 return '在'+t.province+'选择「'+item.name+'」。'+replace+'游戏内会选中'+t.name+'并打开行省面板。实际数值和生效时间以游戏为准。\n'+detail
}
