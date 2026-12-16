import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {createRequire} from 'node:module'
const fengari=createRequire(import.meta.url)('fengari')
const {lua,lauxlib,lualib,to_luastring}=fengari
function exercise(channel:string,mock:string,verify:string){
 const vm=lauxlib.luaL_newstate();lualib.luaL_openlibs(vm)
 const code=[
 'local channel="'+channel+'"',`
 unpack=table.unpack
 local data={}
 os.time=function() return 1111 end
 io.open=function(name,mode)
   if mode=="r" and not data[name] then return end
   return {read=function() return data[name] end,close=function() end,
     write=function(_,value) data[name]=(mode=="a" and data[name] or "")..value end}
 end
 local function list(arr)
   return {num_items=function() return #arr end,item_at=function(_,i) return arr[i+1] end,count=function() return #arr end,item=function(_,i) return arr[i] end}
 end
 local function want(v,msg) if not v then error(msg.."\\n"..(data["crown_debug.txt"] or "-").."\\n"..(data["crown_state.tsv"] or "-")) end end
 local function val(x)return function() return x end end
 local noop=function() end
 local cb,first
 `,mock,fs.readFileSync('mod/common.lua','utf8'),fs.readFileSync('mod/portal.lua','utf8'),channel==='campaign'?['civic','forces','muster','legends','planning','dilemma','envoy','theatre'].map(k=>fs.readFileSync('mod/'+k+'.lua','utf8')).join('\n'):'',fs.readFileSync('mod/'+channel+'.lua','utf8'),`
 local function send(id,op,target,arg,different)
   data["crown_command.tsv"]=row("CC1",different or session,"-","king",channel=="campaign" and 1 or 0,seq,now(),id,op,target,arg,"END")
   cb()
 end
 local function ack(id,state)
   local a=data["crown_ack.tsv"] or ""
   want(a:find(session.."\\t"..id.."\\t"..state,1,true),"receipt "..id.." not "..state.." got "..a)
 end
 `,verify].join('\n').replace('{} --[[beast_prices]]','{wh_dlc03_bst_free=325}')
 if(lauxlib.luaL_dostring(vm,to_luastring(code))!==lua.LUA_OK)throw Error(lua.lua_tojsstring(vm,-1))
}
test('Lua 战役端使用游戏回读、拒绝错场与失地、建设不跳过花费和工期',()=>{
 exercise('campaign',`
 local exempt,auto,edict,building=false,false,"",""
 local picked,clicks,enabled=false,0,true
 local expanded,opens=true,0
 UIComponent=function(x)return x end
 local f,r={},{}
 local treasury,dev,surplus=1000,0,2
 local forces=list({})
 local function scripts()return list({r})end
 f={name=val("king"),region_list=scripts,is_null_interface=val(false),has_home_region=val(true),home_region=val(r),
    holds_entire_province=val(true),treasury=function()return treasury end,net_income=function()return exempt and 100 or 200 end,
    military_force_list=val(forces),factions_at_war_with=val(forces),factions_met=val(forces),factions_allied_with=val(forces)}
 local slot={has_building=val(true),building=val({building_level=val(2),name=val("hall")})}
 r.is_null_interface=val(false);r.name=val("city");r.cqi=val(1);r.owning_faction=val(f);r.province_name=val("test");r.is_province_capital=val(true)
 r.settlement=val({primary_slot=val(slot)});r.slot_list=val(list({slot}));r.garrison_residence=val({is_null_interface=val(false),has_army=val(false)})
 r.get_active_edict_key=function()return edict end;r.get_selected_edict_key=r.get_active_edict_key;r.public_order=val(20);r.faction_province_growth_per_turn=val(30)
 local count=0
 local playing=true
 core={get_ui_root=val({})}
 find_uicomponent=function(_,a,b,c,d)
   if a=="stack_incentives" and not b then
     return {Visible=val(true),ChildCount=val(1),Find=val({Id=val("button_prior"),Visible=val(true),
       CurrentState=val("active"),SimulateLClick=function()expanded=true;opens=opens+1 end})}
   end
   if a=="stack_incentives" and b=="clip_parent" and c=="stack_background" and d=="button_edict1" then
     return {Id=val(d),Visible=val(expanded),CurrentState=val(enabled and "active" or "inactive"),
       SimulateLClick=function()clicks=clicks+1;edict="edict1" end}
   end
 end
 cm={model=val({pending_battle=val({is_active=val(false)}),turn_number=val(1),is_player_turn=function() return playing end}),is_multiplayer=val(false),get_local_faction=val(f),
  exempt_region_from_tax=function(_,k,v) count=count+1;exempt=v end,
  add_loading_game_callback=noop,add_saving_game_callback=noop,add_first_tick_callback=function(_,fn)first=fn end,
  repeat_real_callback=function(_,fn) cb=fn end,build_building_in_slot_in_region=function(_,k,i,b,nocharge,now)
     want(nocharge==false and now==false and k=="city" and i==0,"bad construction flags");building=b;treasury=treasury-500;return true
  end}
 common={get_context_value=function(t,i,e)
   if e:find('IsNotificationListEmpty') then return true end
   if e:find("IsTaxExempt") then return exempt end
   if e:find("IsAutoManaging") then return auto end
   if e:find("IsUnderSiege") or e:find("IsUpgrading") or e:find("IsForeignSlot") then return false end
   if e=="IsSelected" then return picked end
   if e:find("CanSetInitiative") then return false end
   if e:find("IsActive") or e:find("CanBuildInCurrentSlot") or e:find("BuildingRequirementsMet") or e:find("CanAfford") then return true end
   if e:find("CreateCost") then return 500 end
   if e:find("CreateTime") then return 2 end
   if e:find("Index") then return 0 end
   if e:find("DevelopmentPointCost") then return dev end
   if e:find("DevelopmentPoints") then return surplus end
   if e:find('PooledResourceTransactionList') then return 0 end
   if e:find('GarrisonForceContext') then return 16 end
   if e:find("Size") then return 1 end
   if e:find("ConstructionItemContext") then return building end
   if e:find("EffectList") then return "Treasury" end
   if e:find("InitiativeList") then return "edict1" end
   if e:find("PossibleUpgradeList") then return "port" end
 end,call_context_command=function(t,i,e)
   if e=='EndTurn()' then playing=false end
   if e=='BuildingSlotList.At(0).Construct(BuildingSlotList.At(0).PossibleUpgradeList.At(0))' then
      want(t=="CcoCampaignSettlement" and i==1 and dev==1,"wrong slot")
      building="port";surplus=surplus-dev;treasury=treasury-500
   end
   if e:find("ToggleAutoManaging") then auto=not auto end
   if e=="Select()" and i==1 then picked=true end
 end}
 `,`
 first()
 want(data["crown_state.tsv"]:find("D\\tcity\\t1\\t1\\t20\\t16"),"missing city")
 want(data["crown_state.tsv"]:find("B\\tcity\\t0\\tport\\t500\\t2"),"missing building offer")
 send("a","tax","city",1,"999-2")
 want(not exempt,"wrong session")
 send("b","tax","other",1);ack("b","refused")
 send("c","tax","city",1);cb();cb();ack("c","verified");want(exempt and count==1,"duplicate command")
 send("d","manage","city",1);cb();ack("d","verified");want(auto,"manager")
 want(data["crown_state.tsv"]:match("edict1"),"usable edict missing")
 send("d0","edict","city,edict1,-,-",1);ack("d0","refused")
 send("d1","muster","29,52",1);ack("d1","refused")
 send("d2","recruit","29,52,local,spears,500,63,1,0,1",1);ack("d2","refused")
 send("ed","panelEdict","city,edict1,old,-",1);ack("ed","refused")
 send("ee","panelEdict","city,edict1,-,-",1);picked=false
 for i=1,5 do cb() end
 ack("ee","unverified");want(clicks==0,"clicked another town")
 enabled=false;send("ea","panelEdict","city,edict1,-,-",1)
 for i=1,5 do cb() end
 ack("ea","unverified");want(clicks==0,"clicked inactive button")
 enabled=true;send("e","panelEdict","city,edict1,-,-",1);cb();cb();ack("e","verified")
 want(clicks==1,"not exactly once")
 want(data["crown_state.tsv"]:find("EDICT_INFO\\tcity\\tedict1\\tTreasury"),"no edict preview")
 edict="prior";expanded=false;send("ef","panelEdict","city,edict1,prior,prior",1)
 cb();want(opens==1 and clicks==1,"must expand once")
 edict="manual";for i=1,5 do cb() end
 ack("ef","unverified");want(clicks==1 and edict=="manual","overwrote manual selection")
 edict="prior";expanded=false;send("ed2","panelEdict","city,edict1,prior,prior",1)
 cb();cb();cb();ack("ed2","verified");want(opens==2 and clicks==2,"reopened panel not used once")
 send("f","build","city,port,0,420,2",1);ack("f","refused");want(building=="","repriced project")
 send("aa","build","city,port,0,500,2",1);cb();ack("aa","verified")
 building=""; dev=1; surplus=0
 send("abc","build","city,port,0,500,2,1",1);ack("abc","refused")
 surplus=2
 send("abd","build","city,port,0,500,2",1);ack("abd","refused")
 send("abe","build","city,port,0,500,2,2",1);ack("abe","refused")
 want(surplus==2 and treasury==500 and building=="","stale quote should not construct")
 send("abf","build","city,port,0,500,2,1",1);cb();ack("abf","verified")
 want(surplus==1 and treasury==0 and building=="port","wrong settlement upgrade costs")
 send("ab","endTurn","warn,1,other",1);ack("ab","refused");want(playing,"stale turn prompt")
 send("ac","endTurn","ready,0,none",1);cb();ack("ac","verified");want(not playing,"not ended")
 `)
})


test('Lua 单机遭遇战只委任指定部队，支持手动和超时归还',()=>{
 exercise('battle',`
 local a,units={},{}
 for i=1,3 do
   local state={guard=false,ai=false,selected=0}
   units[i]=state
   state.unique_ui_id=val(i)
   state.type=val("elf_"..i)
   state.number_of_men_alive=val(i==3 and 0 or 55)
   state.is_ai_controlled=function() return state.ai end
   state.is_script_controlled=val(false)
   state.can_use_behaviour=val(true)
   state.is_controllable=val(true)
   state.is_behaviour_active=function() return state.guard end
   state.position=val(24)
 end
 local ap={add_units=function(_,u) u.ai=true end,remove_units=function(_,u)u.ai=false end,defend_position=function(_,p,r)want(p==24 and r==50,"planner")end}
 local controller={group={},take_control=noop}
 controller.add_units=function(self,u)self.group[#self.group+1]=u end
 controller.change_behaviour_active=function(self,k,v)for _,u in ipairs(self.group) do u.guard=v end end
 controller.release_control=function(self) self.group={} end
 a.units=val(list(units));a.faction_key=val("king");a.is_player_controlled=val(true)
 a.create_unit_controller=val(controller)
 bm={is_multiplayer=val(false),is_benchmarking_mode=val(false),is_from_campaign=val(false),local_army=val(1),get_player_army=function()error("use the local numeric index")end,repeat_real_callback=function(_,fn)cb=fn end,get_player_alliance=val({armies=val(list({a})),create_ai_unit_planner=val(ap)})}
 `,`
 cb()
 send("a","guard","2,3",1);ack("a","refused");want(not units[2].guard,"inactive member")
 send("b","guard","2",1);cb();ack("b","verified");want(not units[1].guard and units[2].guard,"wrong team")
 send("c","delegate","2",1);cb();ack("c","verified");want(units[2].ai and not units[1].ai,"wrong group taken")
 send("d","delegate","2",0);cb();ack("d","verified");want(not units[2].ai,"release")
 send("e","delegate","1,2",1);cb();ack("e","verified")
 for i=1,95 do cb() end
 want(not units[1].ai and not units[2].ai,"timeout")
 `)
})

test('战役转入实战后只接受当前阶段的可见原生按钮，不能越过胜利判定',()=>{
 exercise('battle',`
 local phase,state,won,clicks="deployment","inactive",false,0
 local a={units=val(list({})),faction_key=val("king"),is_player_controlled=val(true)}
 local function control(name)
    return {Id=val(name),Visible=val(true),CurrentState=function() return state end,SimulateLClick=function()
       clicks=clicks+1
       if name=="button_battle_start" then phase="conflict"
       elseif name=="button_end_battle" then phase="done"
       else want(name=="button_dismiss_results","unexpected control") end
    end}
 end
 core={svr_load_string=function(_,k)
    if k=="primary_attacker_faction_name" then return "king" end
    if k=="primary_defender_faction_name" then return "other" end
    return "17-23-1\\t4\\tking\\tking\\tother"
 end}
 common={get_context_value=function(_,_,k)
    return k=="IsDeploymentPhase" and phase=="deployment" or k=="IsConflictPhase" and phase=="conflict" or k=="IsResultsPhase" and phase=="done"
 end}
 bm={is_multiplayer=val(false),is_benchmarking_mode=val(false),is_from_campaign=val(true),get_player_army=val(a),get_player_alliance=val({}),
  repeat_real_callback=function(_,fn)cb=fn end,ui_component=function(_,name)
     if name=="deployment_end_sp" or name=="battle_won_frame" and won or name=="in_battle_results_popup" then return name end
  end}
 function find_uicomponent(s,name) return control(name) end
 `,`
 cb()
 send("a","battleStep","start",1);ack("a","refused")
 state="active"
 send("b","battleStep","return",1);ack("b","refused")
 send("c","battleStep","start",1);cb();ack("c","verified")
 send("d","battleStep","finish",1);ack("d","refused")
 won=true
 send("e","battleStep","finish",1);cb();ack("e","verified")
 send("f","guard","1",1);ack("f","refused")
 send("aa","battleStep","return",1);cb()
 want(clicks==3 and phase=="done","transition count")
 `)
})

test('Lua 视野隔离，接敌前复核，机动、巡逻与完整编组收回',()=>{
 exercise('battle',`
 function v(x,z) return {get_x=val(x),get_z=val(z),distance_xz=function(_,p) return math.sqrt((x-p:get_x())^2+(z-p:get_z())^2) end} end
 local function make(i)
  local u={ai=false,visible=true,hidden=false,deployed=true,pos=v(0,0),reachable=true}
  u.type=val("unit_"..i);u.unique_ui_id=val(i)
  u.is_behaviour_active=val(false);u.can_use_behaviour=val(true)
  u.is_controllable=val(true);u.is_script_controlled=val(false)
  u.is_ai_controlled=function()return u.ai end
  u.is_routing=val(false);u.is_in_melee=val(false);u.is_moving=val(false)
  u.number_of_men_alive=val(90);u.initial_number_of_men=val(100);u.ammo_left=val(12)
  u.number_of_enemies_killed=val(8)
  u.position=function()return u.pos end
  u.can_reach_position=function()return u.reachable end
  u.is_visible_to_alliance=function()return u.visible end
  u.is_hidden=function()return u.hidden end
  u.is_valid_target=val(true);u.is_deployed=function()return u.deployed end
  return u
 end
 local a,b,e,h,f,off=make(1001),make(1002),make(2001),make(2002),make(2003),make(2004)
 b.visible=false;h.hidden=true;f.visible=false;off.deployed=false
 local army={units=val(list({a,b})),is_player_controlled=val(true),faction_key=val("king")}
 local opposition={units=val(list({e,h,f,off}))}
 local duties={}
 local planner={add_units=function(_,u)u.ai=true end,remove_units=function(_,u)u.ai=false end,
 attack_unit=function(_,u)duties[#duties+1]=u end, move_to_position=function(_,p)duties[#duties+1]=p:get_x() end,defend_position=noop}
 local phase="conflict"
 common={get_context_value=function(t,i,k)
   if k=="IsConflictPhase" then return phase=="conflict" end
   if k=="IsResultsPhase" then return phase=="done" end
   if k=="TimeControlContext.CurrentSpeed" then return 1 end
 end}
 bm={is_multiplayer=val(false),is_benchmarking_mode=val(false),is_from_campaign=val(false),local_army=val(1),get_player_army=val(army),
 get_non_player_alliance=val({armies=val(list({opposition}))}),get_player_alliance_num=val(1),victorious_alliance=val(2),
 get_terrain_height=function(_,x,z)return 101 end,ground_type=val("test_forest"),is_area_clear=val(true),
 repeat_real_callback=function(_,fn)cb=fn end,get_player_alliance=val({armies=val(list({army})),create_ai_unit_planner=val(planner)})}
 `,`
 cb()
 local src=data["crown_state.tsv"]
 want(src and src:find("E\\t2001\\tunit_2001") and src:find("S\\t6\\tok"),"visible contact missing")
 want(src:find("101\\ttest_forest") and data["crown_ground.tsv"]:find("101\\ttest_forest\\t1"),"ground samples")
 want(not src:find("unit_200[234]"),"hidden contact leaked")
 want(src:find("8\\t1\\t100\\t12") and src:find("8\\t0\\t100\\t12"),"exposure and statistics")
 send("a","engage","2002,1001",1);ack("a","refused")
 send("b","engage","2001,1001",1);cb();ack("b","verified");want(duties[1]==e and a.ai and not b.ai,"only selected unit")
 e.visible=false;cb();want(not a.ai and not data["crown_state.tsv"]:find("unit_2001"),"lost contact")
 send("c","engage","2001,1001",1);ack("c","refused")
 a.reachable=false;send("d","move","88,-75,1001",1);ack("d","refused")
 a.reachable=true;send("e","move","88,-75,1001,1002",1);cb();ack("e","verified");want(duties[2]==88,"move")
 send("f","delegate","1001",0);ack("f","refused");want(a.ai and b.ai,"partial release")
 send("aa","delegate","1001,1002",0);cb();ack("aa","verified")
 send("bb","patrol","1,2,3,4,1001",1);ack("bb","refused")
 send("cc","patrol","80,10,-20,10,1001",1);cb();ack("cc","verified");want(duties[3]==80,"first stop")
 a.pos=v(80,10);cb();want(duties[4]==-20,"second stop")
 phase="done";cb();want(not a.ai and data["crown_state.tsv"]:find("outcome\\tloss"),"final result")
 `)
})

const quietCampaign=String.raw`
 cm={is_multiplayer=val(false),add_loading_game_callback=noop,add_saving_game_callback=noop,
    add_first_tick_callback=noop,model=val({turn_number=val(2)})}
`
test('Lua 科技立项必须拥有当下零成本、时长与资格，按真实在研项目回读',()=>{
 exercise('campaign',quietCampaign+String.raw`
 local f={command_queue_index=val(20),name=val('elf')}
 local fields={['TechnologyList.Size']=1,['TechnologyManagerContext.IsResearchingTech']=false,
    ['NotificationQueueContext.IsNotificationListEmpty']=true}
 local p='TechnologyList.At(0).'
 local validity='IsContextValid('..p..'ResourceTransactionContext)'
 fields[validity]=false
 for k,v in pairs({CanResearch=true,IsQueued=false,IsResearched=false,IsResearching=false,CanAfford=true,
    Name='弓术造诣',Duration=4,Cost=0,['RecordContext.Key']='archery'}) do fields[p..k]=v end
 local research_calls=0
 common={get_context_value=function(c,k,expr)return fields[expr]end,
   call_context_command=function(c,k,expr)
    assert(c=='CcoCampaignFaction' and k==20 and expr==p..'StartResearching()')
    research_calls=research_calls+1
   end}
`,String.raw`
 local report={}
 want(research_menu(f,report,'archery',4)==p,'eligible archery')
 want(#report==2 and report[2]==row('TECH','archery','弓术造诣',4),'offer')
 want(not enact_research(f,'archery,3') and not enact_research(f,'archery(),4'),'invalid duration or key')
 for k,v in pairs({CanResearch=false,IsQueued=true,IsResearching=true,IsResearched=true,Cost=500,CanAfford=false,Duration=5}) do
    local saved=fields[p..k];fields[p..k]=v
    want(not enact_research(f,'archery,4'),'refuse '..k)
    fields[p..k]=saved
 end
 fields[validity]=nil
 want(not enact_research(f,'archery,4'),'unknown resource transaction')
 fields[validity]=true
 local tx=p..'ResourceTransactionContext.'
 fields[tx..'TradeResourceList.Size']=0;fields[tx..'PooledResourceTransactionList.Size']=1;fields[tx..'AbsoluteTreasuryChange']=0
 want(not enact_research(f,'archery,4'),'pooled cost')
 fields[tx..'PooledResourceTransactionList.Size']=0;fields[tx..'AbsoluteTreasuryChange']=400
 want(not enact_research(f,'archery,4'),'cash cost')
 fields[tx..'AbsoluteTreasuryChange']=0
 fields.IsPlayersTurn=false
 want(not enact_research(f,'archery,4') and research_calls==0,'not my turn')
 fields.IsPlayersTurn=true
 local confirm=enact_research(f,'archery,4')
 want(research_calls==1 and not confirm(),'start needs proof')
 fields['TechnologyManagerContext.IsResearchingTech']=true
 fields['CurrentTechContext.RecordContext.Key']='other'
 want(not confirm() and not enact_research(f,'archery,4'),'wrong technology')
 fields['CurrentTechContext.RecordContext.Key']='archery'
 want(confirm() and research_calls==1,'research confirmed')
`)
})


test('Lua 城战只能确认当前胜利战损和唯一可用的普通占领，必须回读归属',()=>{
 exercise('campaign',quietCampaign+String.raw`
  local review,chosen,ownership,count,title=0,0,false,1,'占领'
  local visible=true
  local open=false
  local function button(callback)
    return {Visible=function()return visible end,CurrentState=val("active"),SimulateLClick=callback}
  end
  local accept=button(function() review=review+1;open=true end)
  local occupy=button(function() chosen=chosen+1 end)
  local items={Visible=function()return open end,ChildCount=function()return count end,
      Find=function(_,i)return {Id=val(tostring(1063+i)),Visible=val(true)}end}
  local result={Visible=val(true),ChildCount=val(1)}
  core={get_ui_root=val({})}
  UIComponent=function(x)return x end
  find_uicomponent=function(_,key,sub)
    if key=='settlement_captured' then return items end
    if key=='popup_battle_results' then return result end
    if key=='button_accept' then return accept end
    if key=='option_button' then return occupy end
    if key=='dy_option' then return {GetStateText=function()return title end} end
  end
  cm.get_local_faction_name=val("elf")
  cm.get_region=function(_,k)
   assert(k=="lys")
   return {is_null_interface=val(false),is_abandoned=val(false),
           owning_faction=val({name=function()return ownership and "elf" or "other"end})}
  end
 `,String.raw`
  local e={id="101-5-1",region='lys',side='attack',result='win'}
  last_site=e
  local key=e.id..",lys,"
  want(not occupy_site('occupy',key..'review') and review==0,'cannot skip review')
  want(not occupy_site('cityResult','101-5-1,wrong,review'),'wrong region')
  local reviewed=occupy_site('cityResult',key..'review')
  want(reviewed and reviewed() and review==1,'review failed')
  want(not occupy_site('cityResult',key..'review'),'repeat review')
  local function claim()return occupy_site('occupy',key..'1063')end
  count=2;want(not claim(),'duplicate options')
  count=1;title="洗劫";want(not claim(),'sack')
  title="占领";visible=false;want(not claim(),'hidden')
  visible=true;e.result="loss";want(not claim(),'defeat')
  e.result="win";e.side="defend";want(not claim(),'not attacking')
  e.side="attack";want(not occupy_site('occupy',key..'1064') and chosen==0,'unexpected option')
  local done=claim()
  want(done and not done() and chosen==1 and not claim(),'must verify ownership, do not retry')
  ownership=true;want(done() and chosen==1,'ownership')
 `)
})


test('Lua 读档仅从当前单机主菜单选中唯一有效行，复核选中状态后只确认一次',()=>{
 exercise('frontend',String.raw`
  local at_menu,busy,dialog,expanded,open=true,false,false,false,false
  local called,picked=0,0
  local root={ChildCount=val(3)}
  core={is_frontend=val(true),is_ui_created=val(true),get_ui_root=val(root),is_loading_screen_visible=function()return busy end}
  tm={repeat_real_callback=function(_,fn)cb=fn end}
  frontend={campaign_saves_exist=val(true)}
  local function button(visible,click)
    return {Visible=visible,CurrentState=val("active"),SimulateLClick=click}
  end
  local function cell(text,style)return {GetStateText=val(text),CurrentState=val(style or "NewState")} end
  local function item(name,turn,date)
    local it={name=cell(name),turn=cell(turn),save_date=cell(date),state="unselected"}
    it.Visible=val(true);it.CurrentState=function()return it.state end
    return it
  end
  local exact=item("伊泰恩甲","2","2030/04/05 6:23:21")
  local other=item("伊泰恩乙","2","2030/04/05 6:10:01")
  local entries={other,exact}
  local function choose(it)
    picked=picked+1
    for _,e in ipairs(entries)do e.state=e==it and "selected" or "unselected" end
  end
  other.state="selected"
  other.SimulateLClick=function()error("incorrect file")end
  exact.SimulateLClick=function()choose(exact)end
  local rows={Visible=val(true),ChildCount=function()return #entries end,Find=function(_,i)return entries[i+1]end}
  root.dialogue_box=button(function()return dialog end)
  root.main=button(function()return at_menu end)
  root.main.button_campaign=button(function()return at_menu end,function()expanded=true end)
  root.main.button_battle=button(function()return at_menu end)
  root.main.button_load_campaign=button(function()return expanded end,function() open=true;at_menu=false end)
  root.load_save_game=button(function()return open end)
  root.load_save_game.savegames={listview={list_box=rows}}
  root.load_save_game.button_confirm_load=button(function()return open end,function()
    want(exact.state=="selected" and data["crown_menu.tsv"]:find("loading"),"wrong selection")
    called=called+1
  end)
  UIComponent=function(i)return i end
  find_uicomponent=function(r,...)
    for _,k in ipairs({...})do r=r and r[k] end
    return r
  end
 `,String.raw`
  local fname="伊泰恩甲.20000000001.save"
  local function ask(i,name,sid,offset,turn,date)
    local key="c1ead900-3333-44ff-9999-"..string.format("%012d",i)
    data["crown_load.tsv"]=row("CCM3",sid or session,seq-(offset or 0),now(),key,name,turn or 2,date or "20300405062321","伊泰恩","END").."\n"
    cb()
  end
  local function ticks(n)for i=1,n do cb()end end
  local function reset()
    at_menu=true;open=false;expanded=false;other.state="selected";exact.state="unselected"
    ticks(4)
  end
  ticks(3)
  ask(1,"../a.save");ask(2,"a.save_multiplayer");ask(3,"a\\f.save");ask(4,"D:other.save")
  ask(5,fname,"999-1");ask(6,fname,nil,6)
  dialog=true;ask(7,fname);ticks(6);dialog=false
  busy=true;ask(8,fname);ticks(6)
  at_menu=false;busy=false;ticks(7)
  reset()
  want(called==0 and picked==0 and not job,'invalid launch')
  ask(9,fname,nil,0,3);ticks(10)
  want(status=="unavailable" and picked==0,"turn")
  reset();ask(10,fname,nil,0,2,"20300405062322");ticks(10)
  want(status=="unavailable" and picked==0,"date")
  reset();exact.name=cell("伊泰恩甲","invalid_build")
  ask(11,fname);ticks(8)
  want(status=="version" and picked==0,"old build requires a decision")
  data["crown_version.tsv"]=row("CCV1",session,"000",seq,1,"END").."\n"
  ticks(2);want(status=="version" and picked==0,"wrong file permission")
  data["crown_version.tsv"]=row("CCV1",session,request_id,seq,0,"END").."\n"
  ticks(2);want(status=="cancelled" and picked==0,"declined")
  reset();exact.name=cell("伊泰恩甲","invalid")
  ask(111,fname);ticks(8)
  want(status=="incompatible" and picked==0,"incompatible")
  reset();exact.name=cell("伊泰恩甲");entries[3]=item("伊泰恩甲","2","2030/04/05 06:23:21")
  ask(12,fname);ticks(8)
  want(status=="unavailable" and picked==0,"duplicate")
  reset();entries[3]=nil;ask(13,fname);ticks(3)
  want(exact.state=="selected" and job.step=="verify" and called==0,"selection")
  other.state="selected";exact.state="unselected";ticks(5)
  want(status=="refused" and called==0,"interrupted")
  reset();ask(14,fname);ticks(4)
  want(called==1 and status=="loading" and not job,"loaded once")
  root.ChildCount=val(noop);ticks(52)
  want(called==1 and status=="unconfirmed" and not last_error,"no retries")
  root.ChildCount=val(3)
  reset();exact.name=cell("伊泰恩甲","invalid_build")
  ask(15,fname);ticks(8)
  data["crown_version.tsv"]=row("CCV1",session,request_id,seq,1,"END").."\n"
  ticks(3);want(called==2 and status=="loading" and not job,"confirmed exactly once")
 `)
})


test('Lua 敌方回合仅识别来访，签约和解约须有本方外交事件',()=>{
 exercise('campaign',quietCampaign+String.raw`
  local events={}
  local function obj(fields)
    fields=fields or {}
    fields.Visible=val(true)
    if not fields.ChildCount then fields.ChildCount=val(0) end
    return fields
  end
  local extra=false
  local row_item=obj({Id=val("diplomatic_option_nonaggression_pact"),diplomacy_button=obj({button_tx=obj({GetStateText=val("[[img:icon_non-aggression_pact]][[/img]]互不侵犯协议")})})})
  local gift=obj({Id=val("diplomatic_option_payment"),diplomacy_button=obj({amount=obj({GetStateText=val("780")})})})
  local rows=obj({list_clip=obj({list_box=obj({ChildCount=function()return extra and 2 or 1 end,
    Find=function(_,i) return i==0 and row_item or gift end})})})
  local faction={Call=val("elf")}
  local answer=""
  local buttons=obj({
    button_accept=obj({CurrentState=val("active"),SimulateLClick=function()answer="yes" end}),
    button_cancel=obj({CurrentState=val("active"),SimulateLClick=function()answer="no";events.ComponentLClickUp({string="button_cancel"});events.PanelClosedCampaign({})end})})
  local screen=obj({faction_right_status_panel=obj({GetContextObject=val(faction),dy_name=obj({GetStateText=val("使者")}),
     faction_holder=obj({faction_title=obj({GetStateText=val("精灵")})})}),
    offers_panel=obj({offers_list_panel=obj({your_offers_list=rows,their_offers_list=rows,button_set2=buttons})})})
  local root={diplomacy_dropdown=screen}
  core={get_ui_root=val(root),add_listener=function(_,k,name,check,callback) events[name]=callback end}
  UIComponent=function(x)return x end
  find_uicomponent=function(parent,key)return parent[key] end
  common={get_localised_string=val("精灵")}
  cm.get_local_faction=val({name=val("player"),factions_met=val(list({{name=val("elf"),is_dead=val(false)}}))})
  cm.model=val({turn_number=val(2),is_player_turn=val(false)})
 `,String.raw`
  watch_envoy()
  events.PanelOpenedCampaign({string="diplomacy_dropdown"})
  local lines={}
  want(not report_envoy(lines,true,false),"our own diplomacy screen is not an incoming offer")
  want(report_envoy(lines,false,false) and #lines==1 and lines[1]:match("^VISIT") and lines[1]:match("elf"),"incoming")
  local function change(a,b)
    return {proposer=val({name=val(a)}),recipient=val({name=val(b)}),is_non_aggression_pact=val(true),was_defensive_alliance=val(true)}
  end
  events.PositiveDiplomaticEvent(change("stranger","elf"))
  events.PanelClosedCampaign({})
  local history={}
  report_envoy(history,true,false)
  want(#history==0,"opening is not ratification")
  events.PositiveDiplomaticEvent(change("elf","player"))
  events.NegativeDiplomaticEvent(change("player","elf"))
  report_envoy(history,false,false)
  want(#history==2 and history[1]:match("nap\tagreed\tin") and history[2]:match("defensive\tended\tout"),"native treaty labels")
  events.PanelOpenedCampaign({})
  local book={}
  report_envoy(book,false,false)
  local id=session.."-v-2,elf,nap"
  want(not reply_envoy(id,true) and answer=="","must remain stable")
  report_envoy(book,false,false)
  want(not reply_envoy(id.."1",true) and answer=="","wrong target")
  extra=true
  want(not reply_envoy(id,true) and answer=="","no change of deal")
  report_envoy(book,false,false)
  want(book[#book]:match("payment_780"),"gift amount")
  extra=false
  report_envoy(book,false,false)
  report_envoy(book,false,false)
  id=session.."-v-4,elf,nap"
  local verify=reply_envoy(id,true)
  want(verify and not verify() and answer=="yes","accepted click alone not enough")
  want(not reply_envoy(id,true),"single submission")
  events.PositiveDiplomaticEvent(change("ork","player"))
  want(not verify(),"wrong faction")
  events.PositiveDiplomaticEvent(change("elf","player"))
  want(verify(),"no acknowledgement of agreement")
  local agreed={}
  report_envoy(agreed,true,false)
  want(agreed[#agreed]:match("nap\tagreed\tin\t") and agreed[#agreed]:sub(-4)=="-v-4","link event to visit")
  events.PanelClosedCampaign({})
  events.PanelOpenedCampaign({})
  report_envoy(book,false,false);report_envoy(book,false,false)
  local refuse=reply_envoy(session.."-v-5,elf,nap",false)
  want(refuse and refuse() and answer=="no","negative answer")
  report_envoy(book,true,false)
  want(book[#book]:match("DECLINED"),"refusal event")
 `)
})

test('Lua 只接受本方当前领主的单点升级和可用姿态，未提交的玩家选项保持原样',()=>{
 exercise('campaign',`
 local f={name=val("king")}
 local actor={logical_position_x=val(20),logical_position_y=val(28),command_queue_index=val(52),faction=val(f),is_null_interface=val(false),action_points_remaining_percent=val(100)}
 local mf={command_queue_index=val(29),general_character=val(actor),has_general=val(true),is_armed_citizenry=val(false)}
 f.military_force_list=val(list({mf}))
 cm={is_multiplayer=val(false),add_loading_game_callback=noop,add_saving_game_callback=noop,
     add_first_tick_callback=noop,model=val({turn_number=val(11),pending_battle=val({is_active=val(false)})})}
 local levels="SkillList.At(0)."
 local stance="MilitaryForceContext.StanceList.At(0)."
 local values={IsPlayerCharacter=true,CQI=52,SkillPointsAvailable=4,HasUncommitedSkills=false,
    ["MilitaryForceContext.CQI"]=29,["MilitaryForceContext.UnitList.Size"]=0,["SkillList.Size"]=1,
    ["MilitaryForceContext.ActiveStanceContext.Key"]="default",["MilitaryForceContext.StanceList.Size"]=1,
    ["MilitaryForceContext.PendingRecruitmentUnitList.Size"]=0}
 for k,v in pairs({Status="active",IsBackgroundSkill=false,Key="first",Name="first",Level=0,TotalLevels=2,["NextLevelContext.IsLocked"]=false}) do values[levels..k]=v end
 for k,v in pairs({Name="march",Key="march",IsActive=false,CanBeActivated=true,CanAfford=true,CanBeActivatedOnTerrain=true}) do values[stance..k]=v end
 local called={}
 common={
   get_context_value=function(t,id,expr)
     if t=="CcoCampaignRoot" and expr=="NotificationQueueContext.IsNotificationListEmpty" then return true end
     if t=="CcoCampaignCharacter" and id==52 then return values[expr] end
   end,
   call_context_command=function(t,id,expr)
      want(t=="CcoCampaignCharacter" and id==52,"context")
      called[#called+1]=expr
      if expr==levels.."AddPoint()" then
         values[levels.."Level"]=1;values[levels.."CanRemovePoint"]=true;values.HasUncommitedSkills=true;values.SkillPointsAvailable=3
      elseif expr=="CommitSkillChoices()" then
         values.HasUncommitedSkills=false;values.SkillPointsAvailable=3
      elseif expr==stance.."Activate()" then
         values["MilitaryForceContext.ActiveStanceContext.Key"]="march";values[stance.."IsActive"]=true
      else error("unexpected command") end
   end
 }
 `,`
 local out={};force_detail(mf,actor,out,0)
 want(table.concat(out):match("SKILL") and table.concat(out):match("STANCE"),"no report")
 local key="29,52,first,0,4"
 for _,target in ipairs({"30,52,first,0,4","29,51,first,0,4","29,52,first,0,3","29,52,first,1,4","29,52,another,0,4","29,52,a(),0,4"}) do
    want(not commission_force(f,"skill",target),"mismatch "..target)
 end
 values.HasUncommitedSkills=true
 want(not commission_force(f,"skill",key),"existing point ignored")
 values.HasUncommitedSkills=false;values[levels.."Status"]="inactive"
 want(not commission_force(f,"skill",key),"prerequisite ignored")
 values[levels.."Status"]="active";values[levels.."NextLevelContext.IsLocked"]=true
 want(not commission_force(f,"skill",key),"lock ignored")
 values[levels.."NextLevelContext.IsLocked"]=false
 local check=commission_force(f,"skill",key)
 values[levels.."Level"]=0;values[levels.."CanRemovePoint"]=false;values.HasUncommitedSkills=false;values.SkillPointsAvailable=4
 want(check and not check() and #called==1,"preview frame delay")
 values[levels.."Level"]=1;values[levels.."CanRemovePoint"]=true;values.HasUncommitedSkills=true;values.SkillPointsAvailable=3
 want(check() and #called==2 and not commission_force(f,"skill",key),"spend once")
 values.SkillPointsAvailable=4;want(not check(),"false spend")
 local next="29,52,march,default,100"
 values["MilitaryForceContext.PendingRecruitmentUnitList.Size"]=1
 want(not commission_force(f,"stance",next),"queued units")
 values["MilitaryForceContext.PendingRecruitmentUnitList.Size"]=0
 values[stance.."CanAfford"]=false
 want(not commission_force(f,"stance",next),"not enough movement")
 values[stance.."CanAfford"]=true
 local moved=commission_force(f,"stance",next)
 want(moved and moved() and #called==3,"stance change")
 values[levels.."Level"]=0;values[levels.."CanRemovePoint"]=false;values.HasUncommitedSkills=false
 local stale=commission_force(f,"skill",key)
 values["SkillList.Size"]=2;values["SkillList.At(1).CanRemovePoint"]=true
 want(stale and not stale() and #called==4,"do not commit another selected skill")
 values["SkillList.At(1).CanRemovePoint"]=false
 want(not stale() and #called==4,"do not retry after player changes")
 `)
})

test('Lua 招募只按当下选中军团和原生可见报价办理，扣款与新增兵牌必须同时成立',()=>{
 exercise('campaign',`
 local funds,selected,opened=25874,false,false
 local f={name=val("king"),treasury=function()return funds end}
 local actor={command_queue_index=val(52),faction=val(f),is_null_interface=val(false)}
 local mf={command_queue_index=val(29),general_character=val(actor),has_general=val(true),is_armed_citizenry=val(false)}
 f.military_force_list=val(list({mf}))
 cm={is_multiplayer=val(false),add_loading_game_callback=noop,add_saving_game_callback=noop,
    add_first_tick_callback=noop,model=val({is_player_turn=val(true),turn_number=val(11),pending_battle=val({is_active=val(false)})})}
 local function ui(id,state,text,child)
   local o={name=id,child=child or {},mode=state,visible=true,value=text}
   o.Visible=function()return o.visible end;o.Id=function()return id end
   o.CurrentState=function()return o.mode end;o.GetStateText=function()return o.value end
   o.ChildCount=function()return #o.child end;o.Find=function(_,i)return o.child[i+1] end
   o.GetContextObject=function(_,n)if n=="CcoMainUnitRecord" and o.key then return {Call=val(o.key)} end end
   return o
 end
 UIComponent=function(a)return a end
 local root,base,panel,open,units=ui("root"),ui("main_units_panel"),ui("recruitment_options"),ui("button_recruitment","active"),ui("units")
 core={get_ui_root=val(root)}
 local slot=ui("global_available_slot","available")
 local cap=ui("capacity_listview",nil,nil,{slot})
 local pool=ui("local1","local")
 local wrong=ui("local1","global")
 local top=ui("list_box",nil,nil,{wrong,pool})
 local unit=ui("spears_recruitable","active")
 local unitlist=ui("list_box",nil,nil,{unit})
 unit.key="spears"
 local record=ui("card_image_holder","queued")
 record.key="spears"
 local turns=ui("Turns","queued_local","1")
 local paths={}
 paths[root]={main_units_panel=base,button_recruitment=open}
 paths[base]={recruitment_options=panel,units=units}
 paths[panel]={list_box=top}
 paths[pool]={list_box=unitlist,capacity_listview=cap}
 paths[unit]={Turns=ui("Turns","general","1"),Cost=ui("Cost","normal","500"),Upkeep=ui("Upkeep","normal","63")}
 paths[record]={Turns=turns}
 panel.visible=false
 open.SimulateLClick=function()panel.visible=true end
 unit.SimulateLClick=function()
   local new=ui("QueuedLandUnit 0","queued")
   paths[new]={card_image_holder=record}
   units.child[#units.child+1]=new
   funds=funds-500
 end
 find_uicomponent=function(u,...)
    local p={...}
    return paths[u] and paths[u][p[#p]]
 end
 common={get_context_value=function(t,id,expr)
    if t=="CcoCampaignRoot" and expr=="NotificationQueueContext.IsNotificationListEmpty" then return true end
    if t=="CcoCampaignCharacter" and id==52 then
       return ({IsPlayerCharacter=true,CQI=52,IsSelected=selected,["MilitaryForceContext.CQI"]=29,["MilitaryForceContext.UnitCount"]=7})[expr]
    end
 end,call_context_command=function(t,id,expr)
    want(t=="CcoCampaignCharacter" and id==52 and expr=="Select(false)","unexpected selection")
    selected=true
 end}
 `,`
 local locked=true
 cm.get_campaign_ui_manager=val({override=function(_,key)
     want(key=="end_turn","wrong HUD override")
     return {is_locked=function()return locked end}
 end})
 local code,n,k=turn_state()
 want(code=="blocked" and k=="UI_END_TURN_LOCKED","tutorial bypassed")
 want(not enact_turn("ready,0,none",true),"locked turn")
 want(not muster_panel(f,"29,52"),"tutorial ignored")
 locked=false
 want(not muster_panel(f,"29,52",true) and not selected and not panel.visible,"read-only must not select")
 local ready=muster_panel(f,"29,52")
 want(ready and not ready() and ready() and funds==25874,"non-spending selector")
 local report={}
 muster_report(f,report)
 want(#report==2 and report[2]==row("RATE",29,"local","spears",500,63,1,1),"wrong prices")
 local reader=muster_panel(f,"29,52",true)
 want(reader and reader(),"should passively read panel")
 selected=false;want(not reader() and not selected,"must not reselect")
 selected=true
 local target="29,52,local,spears,500,63,1,0,1"
 for _,id in ipairs({"29,52,global,spears,500,63,1,0,1","29,52,local,spears,501,63,1,0,1","29,52,local,spears,500,64,1,0,1","29,52,local,spears,500,63,1,1,1","29,52,local,spears,500,63,2,0,1"}) do
   want(not muster_order(f,id),"incorrect enrolment "..id)
 end
 selected=false;want(not muster_order(f,target),"focus changed")
 selected=true;unit.mode="disabled";want(not muster_order(f,target),"disabled option")
 unit.mode="hover";unit.visible=false;want(not muster_order(f,target),"hidden option")
 unit.visible=true;slot.mode="unavailable";want(not muster_order(f,target),"full pool")
 slot.mode="available";want(funds==25874,"early charge")
 local queued=muster_order(f,target)
 want(queued and queued() and funds==25374 and not muster_order(f,target),"did not enrol exactly once")
 funds=25874;want(not queued(),"no charge");funds=25374
 record.key="other";want(not queued(),"wrong unit");record.key="spears"
 turns.mode="queued_global";want(not queued(),"wrong pool");turns.mode="queued_local"
 want(queued(),"proper match")
 units.child={}
 f.culture=val("wh_dlc03_bst_beastmen")
 local basecall=common.get_context_value
 common.get_context_value=function(t,id,expr)
   if expr=="MilitaryForceContext.IsHorde" then return true end
   return basecall(t,id,expr)
 end
 local tab,frame=ui("tab_army","active"),ui("horde_building_frame")
 paths[base].tab_army=tab;paths[base].horde_building_frame=frame
 panel.visible=false
 tab.SimulateLClick=function()frame.visible=false end
 local ask=muster_panel(f,"29,52")
 want(ask and not ask() and not frame.visible and not ask() and ask(),"did not open army tab")
 local zero=ui("wh_dlc03_bst_free_recruitable","active")
 local cost,maintain
 slot.mode="military_force"
 zero.GetContextObject=function()
    return {Call=function(_,field)if field=="Key" then return "wh_dlc03_bst_free" elseif field=="Upkeep" then return maintain else return cost end end}
 end
 paths[zero]={Turns=ui("Turns","general","1")}
 unitlist.child={zero}
 report={};muster_report(f,report)
 want(#report==1,"missing cost is not zero")
 cost=0;maintain=0;report={};muster_report(f,report)
 want(#report==1,"mismatched record not rejected")
 cost=325;maintain=10;report={};muster_report(f,report)
 want(#report==1,"upkeep mismatch not rejected")
 maintain=0;report={};muster_report(f,report)
 want(#report==2 and report[2]==row("RATE",29,"local","wh_dlc03_bst_free",0,0,1,1,1),"verified free enlistment")
 zero.mode="inactive";report={};muster_report(f,report)
 want(#report==1,"full unit cap allowed")
 zero.mode="active";paths[zero].Cost=ui("Cost","normal","250")
 report={};muster_report(f,report)
 want(#report==1,"price tag overridden with zero")
 paths[zero].Cost=nil
 local candidate,after,number={},0,0
 mf.recruitment_items=function()return candidate end
 mf.recruitment_item_count=function()return #candidate end
 mf.is_null_interface=val(false)
 actor.military_force=val(mf)
 local invoke=common.get_context_value
 common.get_context_value=function(t,id,expr)
    if expr=="MilitaryForceContext.PendingRecruitmentUnitList.Size" then return number end
    return invoke(t,id,expr)
 end
 zero.SimulateLClick=function()
    selected=false
    after=after+1
    candidate={"wh_dlc03_bst_free"}
 end
 local certify=muster_order(f,"29,52,local,wh_dlc03_bst_free,0,0,1,0,1")
 want(certify and after==1 and not certify(),"force count must match")
 number=1;candidate[1]="wrong_unit";want(not certify(),"wrong unit accepted after panel closed")
 candidate[1]="wh_dlc03_bst_free";funds=funds+10;want(not certify(),"incorrect funds accepted")
 funds=funds-10
 local ok,source=certify()
 want(ok and source=="queue-by-force" and not selected and after==1,"model confirmation must not touch UI")
 selected=true;slot.mode="available"
 local queued_herd=ui("QueuedLandUnit 1","queued")
 paths[queued_herd]={card_image_holder=record}
 record.key="wh_dlc03_bst_free";units.child={queued_herd}
 turns.mode="queued_horde"
 report={};muster_report(f,report)
 want(report[2]==row("PENDING",29,1,"wh_dlc03_bst_free","local",1),"herd queue differs from local")
 units.child={};turns.mode="queued_local"
 f.culture=val("foreign")
 report={};muster_report(f,report)
 want(#report==1,"free rules leaked to wrong culture")
 `)
})

test('Lua 只采本方领主，合邦归属按事件双方辨别，技能和物品带本人编号',()=>{
 exercise('campaign',`
 local listeners,f={},{}
 core={add_listener=function(_,name,event,condition,call) listeners[event]=call end}
 local fc={name=val("friends"),is_null_interface=val(false)}
 local d={background_skill=val("warrior"),family_member=val({command_queue_index=val(149),previous_faction=val(fc)}),faction=val(f),is_null_interface=val(false),
  is_unique=val(true),character_type=function(_,key)return key=="general" end,character_subtype_key=val("wh2_main_hef_tyrion")}
 local ch={is_null_interface=val(false),character_details=val(d),character_type=d.character_type,character_subtype_key=d.character_subtype_key,faction=val(f),rank=val(5),is_wounded=val(false),command_queue_index=val(52)}
 f.name=val("mine");f.is_null_interface=val(false)
 f.character_list=val(list({ch,{character_type=val(false),is_null_interface=val(false)},{character_type=val(true),is_null_interface=val(false),faction=val(fc)}}))
 fc.original_faction_leader_family_member=val({command_queue_index=val(711),character_details=val({character_subtype_key=val("wh2_dlc15_hef_eltharion")})})
 cm={is_multiplayer=val(false),get_local_faction=val(f),model=val({turn_number=val(12)}),
     add_first_tick_callback=noop,add_saving_game_callback=noop,add_loading_game_callback=noop}
 common={get_context_value=function(t,id,k)
    want(id==52,"other faction queried")
    return ({Name="泰瑞昂",["BackgroundSkillContext.Name"]="勇猛战士",["TraitsList.Size"]=1,["TraitsList.At(0).Name"]="英勇",["AgentSubtypeRecordContext.OnscreenNameOverride"]="传奇领主"})[k] end}
 `,`
 watch_lords()
 listeners.FactionJoinsConfederation({confederation=val(fc),faction=val(f)})
 listeners.FactionJoinsConfederation({confederation=val(f),faction=val(fc)})
 listeners.CharacterSkillPointAllocated({character=val(ch),skill_point_spent_on=val("marcher")})
 listeners.CharacterAncillaryGained({character=val(ch),ancillary=val("sunfang")})
 local rows={};report_lords(f,rows)
 local t=table.concat(rows," / ")
 want(#rows==6 and t:find("LORDS\\tok\\tmine",1,true) and t:find("ASPECTS\\t52\\t英勇",1,true),t)
 want(t:find("传奇领主\\tfriends\\twarrior\\t勇猛战士",1,true),t)
 want(t:find("union\\twh2_dlc15_hef_eltharion\\t711\\tfriends\\tmine",1,true),t)
 want(t:find("skill\\twh2_main_hef_tyrion\\t149\\tmarcher\\t52",1,true) and t:find("ancillary\\twh2_main_hef_tyrion\\t149\\tsunfang\\t52",1,true),t)
 `)
})
