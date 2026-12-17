// The local installation is the source. No pack contents or private archive
// are copied into the mod. This subset contains background, never live state.
export const sections=[
 ['cultures_frontend_description_','种族介绍','cultures_name_'],
 ['frontend_faction_leaders_frontend_description_','领主介绍',''],
 ['unit_description_historical_texts_text_','兵种与人物志',''],
 ['battle_set_pieces_localised_description_','任务战斗','battle_set_pieces_localised_name_'],
 ['building_chains_encyclopedia_description_','建筑资料','building_chains_encyclopedia_name_'],
 ['technologies_long_description_','科技资料','technologies_onscreen_name_'],
 ['encyclopedia_blocks_content_','游戏指南',''],
 ['pooled_resources_description_','资源说明','pooled_resources_display_name_'],
 ['frontend_faction_leaders_localised_description_','领主传记',''],
 ['start_pos_factions_long_description_','派系源流',''],
 ['campaign_areas_of_interest_description_','地标志','campaign_areas_of_interest_title_'],
 ['missions_localised_description_','任务缘起','missions_localised_title_'],
 ['ancillaries_colour_text_','物品与随从','ancillaries_onscreen_name_'],
 ['building_flavour_texts_flavour_','建筑掌故',''],
 ['quotes_quote_onscreen_','游戏引文',''],
 ['loading_screen_quotes_description_','载入引文','loading_screen_quotes_title_']
] as const

// Keep this allowlist together with the sources. Narrative quests are
// background. Ordinary campaign objectives must not read like history.
const keys=new RegExp('^(?:'+sections.flatMap(([body,,title])=>[body,title]).filter(Boolean).join('|')+')')
export function loreKey(key:string){
 return keys.test(key)&&(!key.startsWith('missions_')||key.includes('_qb_'))
}
