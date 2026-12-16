// Only include named, faction-level counters. Regional and army-specific
// resources (e.g. winds or meat) cannot be added up as a national balance.
export const publicPools:Record<string,string[]>={
 bst:['bst_dread','bst_herdstone_shard','bst_ruination'],
 emp:['emp_prestige','emp_imperial_authority_new','emp_imperial_authority','wh3_dlc25_emp_research','wh3_dlc25_emp_arcane_essays'],
 hef:['wh3_dlc27_hef_favour','wh3_dlc27_hef_scrolls_of_power','yvresse_defence','wardens_supply'],
 grn:['grn_salvage','grn_waaagh','wh3_dlc26_grn_yooreeka'],
 skv:['skaven_food','wh3_dlc29_skv_warpstone','skv_mutagen','skv_growth_vat'],
 dwf:['dwf_oathgold','wh3_dlc25_dwf_grudge_points','dwf_underdeeps'],
 cth:['wh3_dlc24_cth_mos_steel','wh3_dlc24_cth_mos_stone','wh3_cp1_cth_relics'],
 ksl:['wh3_main_ksl_devotion','wh3_main_ksl_followers','wh3_dlc24_ksl_spirit_essence'],
 brt:['brt_chivalry'],wef:['wef_amber','wef_forge_daiths_favour'],def:['def_slaves'],
 lzd:['lzd_sacrificial_offerings','lzd_old_ones_favour'],
 vmp:['vmp_blood_kiss','wh3_dlc29_vmp_corpses','wh3_dlc29_vmp_power'],
 cst:['cst_infamy'],tmb:['tmb_canopic_jars'],nag:['wh3_dlc29_nag_necromantic_energy'],
 nor:['wh3_dlc27_nor_spoils'],chs:['wh3_dlc20_chs_souls'],kho:['wh3_main_kho_skulls'],
 nur:['wh3_main_nur_infections'],tze:['wh3_main_tze_grimoires'],
 sla:['wh3_main_sla_devotees','wh3_dlc27_sla_thralls'],
 dae:['wh3_main_dae_undivided_points','wh3_main_dae_khorne_points','wh3_main_dae_nurgle_points','wh3_main_dae_slaanesh_points','wh3_main_dae_tzeentch_points'],
 chd:['wh3_dlc23_chd_raw_materials','wh3_dlc23_chd_armaments','wh3_dlc23_chd_conclave_influence']
}
export type Resource={key:string,name:string,value:number}
export const currency=(race:string)=>race==='野兽人'?'神恩':'国库'
export function balances(c:{resources?:Resource[],influence?:number}){
 return c.influence!=null?[{key:'influence',name:'影响力',value:c.influence},...c.resources||[]]:c.resources||[]
}
export const purse=(c:{resources?:Resource[],influence?:number})=>Object.fromEntries(balances(c).map(x=>[x.name,x.value]))
