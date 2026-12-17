import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {createRequire} from 'node:module'
const fengari=createRequire(import.meta.url)('fengari')
const {lua,lauxlib,lualib,to_luastring}=fengari
function exercise(channel:string,mock:string,verify:string,layout?:(source:string)=>string){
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
 `,mock,fs.readFileSync('mod/common.lua','utf8'),fs.readFileSync('mod/native.lua','utf8').replace('    --[[local_paste]]',fs.readFileSync('tools/local-paste.lua','utf8')),fs.readFileSync('mod/portal.lua','utf8'),channel==='campaign'?['civic','forces','muster','legends','planning','dilemma','envoy','theatre'].map(k=>fs.readFileSync('mod/'+k+'.lua','utf8')).join('\n'):'',fs.readFileSync('mod/'+channel+'.lua','utf8'),`
 local function send(id,op,target,arg,different)
   data["crown_command.tsv"]=row("CC1",different or session,"-","king",channel=="campaign" and 1 or 0,seq,now(),id,op,target,arg,"END")
   cb()
 end
 local function ack(id,state)
   local a=data["crown_ack.tsv"] or ""
   want(a:find(session.."\\t"..id.."\\t"..state,1,true),"receipt "..id.." not "..state.." got "..a)
 end
 `,verify].join('\n').replace('{} --[[beast_prices]]','{wh_dlc03_bst_free=325}')
 if(lauxlib.luaL_dostring(vm,to_luastring(layout?layout(code):code))!==lua.LUA_OK)throw Error(lua.lua_tojsstring(vm,-1))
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
 send("f","delegate","1",0);ack("f","refused")
 send("aa","delegate","1,2",0);cb();ack("aa","verified")
 for i=1,10 do cb() end
 send("bb","delegate","1,2",0);ack("bb","refused")
 -- The game reports AI control for another tick after the planner
 -- releases a wing. A recall may reach Lua on that exact tick.
 local removed={}
 ap.remove_units=function(_,u) removed[u]=(removed[u] or 0)+1 end
 send("ca","delegate","1",1);cb();ack("ca","verified")
 send("cb","delegate","2",1);cb();ack("cb","verified")
 local edge=leases["1"].until_seq
 while seq<edge do cb() end
 send("cc","delegate","1,2",0)
 want(removed[units[1]]==1 and removed[units[2]]==1,"expiry must not prevent release of second wing")
 want(pending and pending.id=="cc","wait for real ownership change")
 units[1].ai=false;cb()
 want(pending and pending.id=="cc","do not confirm a partial return")
 units[2].ai=false;cb();ack("cc","verified")
 want(removed[units[1]]==1 and removed[units[2]]==1,"planner released twice")
 send("da","delegate","1",1);cb();ack("da","verified")
 while seq<leases["1"].until_seq do cb() end
 send("db","delegate","1",0)
 for i=1,5 do cb() end
 ack("db","unverified");want(units[1].ai,"foreign control remains untouched")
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

test('原生会谈中文粘贴、焦点、流式分段、翻页、人物和切场收起',()=>{
 exercise('frontend',String.raw`
  local fields,listen={},{}
  local function part(k)
    if fields[k] then return fields[k] end
    local o={text="",shown=true,SetCanResizeWidth=noop,SetCanResizeHeight=noop,Resize=noop,MoveTo=noop,
      Position=function()return 12,8 end,SetInteractive=noop,SetTooltipText=noop,PropagatePriority=noop}
    function o:SetStateText(t) self.text=t end
    function o:GetStateText()return self.text end
    function o:StealInputFocus(b)self.focus=b end
    function o:SetVisible(b)self.shown=b end
    function o:Visible()return self.shown end
    fields[k]=o;return o
  end
  core={is_ui_created=val(false),add_ui_created_callback=noop,get_screen_resolution=function() return 1920,1080 end}
  local marks=0
  function core:get_or_create_component(k)
    local p=part(k)
    if k:match("^ccn_cell_") then
      function p:NumCurrentStateImages()return 5 end
      function p:SetCurrentStateImageOpacity(i,n)
        want(n<=255 and n>=0 and i>=1 and i<=4,"opacity")
        marks=marks+1
      end
    end
    return p
  end
  function core:add_listener(k,_,cond,fn)listen[k]=function(id) local x={string=id};if cond(x)then fn(x)end end end
  function find_uicomponent(u,k)if k~="button_txt" then return core:get_or_create_component(k)end end
 `,String.raw`
  seq=5
  local root={}
  native_chat.open(root,function()error("browser")end)
  local function response(id,state,msg)
    data["crown_chat_reply.tsv"]=row("CCN1",session,id,state,string.rep("a",24),"秘书","离线",msg,"END").."\n"
    native_chat.update(true)
  end
  want(data["crown_chat.tsv"] and data["crown_chat.tsv"]:match("hello"),"no greeting")
  response(1,"ready","已连接")
  local click=listen.crown_chat_click
  click("ccn_input")
  local box=fields.ccn_input
  want(box.focus,"no focus")
  box.text="请问"
  click("ccn_paste")
  local token=string.rep("a",24)
  local pipe="\\\\.\\pipe\\CrownCouncil.Paste."..session.."-1."..token
  want(data["crown_paste.tsv"]==row("CCP1",session.."-1",token,"END").."\n","paste auth")
  data[pipe]=row("CCP1",session.."-1","ok","国库收入？","END").."\n"
  native_chat.update(true)
  want(box.text=="请问国库收入？" and data["crown_paste.tsv"]=="" and data["crown_chat.tsv"]=="","paste draft only")
  click("ccn_erase");click("ccn_one");click("ccn_order")
  want(box.text=="请问国库收入？" and data["crown_chat.tsv"]=="","hidden control acted")
  click("ccn_tools");click("ccn_erase")
  want(box.text=="请问国库收入","UTF-8 delete")
  click("ccn_paste");box.text="新草稿"
  data["\\\\.\\pipe\\CrownCouncil.Paste."..session.."-2."..token]=row("CCP1",session.."-2","ok","不应插入","END").."\n"
  native_chat.update(true)
  want(box.text=="新草稿","paste race")
  box.text=string.rep("战锤",30).." ABC"
  click("ccn_send")
  want(box.text=="" and not box.focus and data["crown_chat.tsv"]:match("ABC"),"message not sent")
  response(2,"stream","当前")
  want(fields.ccn_line1.text=="当前" and fields.ccn_send.text=="停止","stream")
  response(2,"done",string.rep("国",160))
  want(fields.ccn_line1.text==string.rep("国",23) and fields.ccn_send.text=="发送","UTF-8 or focus")
  want(fields.ccn_read.shown and not fields.ccn_erase.shown,"compact actions")
  click("ccn_read")
  want(not fields.ccn_input.shown and not fields.ccn_send.shown,"reading mode")
  click("ccn_next")
  want(fields.ccn_page.text:match("2/2"),"page")
  click("ccn_prev")
  want(fields.ccn_page.text:match("1/2"),"prev")
  click("ccn_back")
  box.text="我在写的草稿"
  click("ccn_tools");click("ccn_topic");click("ccn_quick1")
  native_chat.update(true)
  want(box.text=="我在写的草稿" and fields.ccn_progress.text:match("草稿已保留"),"lost draft")
  click("ccn_tools");click("ccn_clear");click("ccn_topic");click("ccn_quick1")
  want(box.text:match("高等精灵") and data["crown_chat.tsv"]=="","topic without send")
  click("ccn_mode");click("ccn_two")
  want(data["crown_chat.tsv"]:match("hello\tcodex") and box.text:match("高等精灵"),"mode change")
  click("ccn_hide")
  want(not fields.crown_dialog.shown and data["crown_chat.tsv"]=="","hidden hello")
  native_chat.open(root,function()error("browser")end)
  response(4,"ready","又见面了")
  click("ccn_send")
  response(5,"stream","请等候")
  click("ccn_send")
  want(data["crown_chat.tsv"]:match("cancel"),"cancel")
  response(6,"stopped","已停止本次回复。")
  want(fields.ccn_line1.text=="已停止本次回复。" and fields.ccn_send.text=="发送","stopped")
  click("ccn_face")
  want(data["crown_chat.tsv"]:match("nav\toffline") or data["crown_chat.tsv"]:match("nav\tcodex"),"navigate")
  local meta="card|new|奥托|财政大臣|emp/1|-|与其私聊|看记录|退出例会|财政|国库|2/7|全自动"
  data["crown_chat_reply.tsv"]=row("CCN1",session,7,"view",token,"财政大臣","离线","年表",meta,"END").."\n"
  native_chat.update(true)
  want(fields.ccn_person.text=="奥托" and fields.ccn_line1.text=="年表" and fields.ccn_next.text=="下位","role card")
  local id=string.rep("c",64)
  click("ccn_next")
  local custom=meta:gsub("emp/1|%-","emp/2|"..id)
  data["crown_face.tsv"]=row("CCF1",id,string.rep("128",16384),"END").."\n"
  data["crown_chat_reply.tsv"]=row("CCN1",session,8,"view",token,"财政大臣","离线","经历",custom,"END").."\n"
  native_chat.update(true)
  want(marks==16384 and fields.ccn_strip_128.shown,"native runtime thumbnail")
  native_chat.update(true)
  want(marks==16384,"must not rebuild a static picture per frame")
  click("ccn_prev")
  data["crown_chat_reply.tsv"]=row("CCN1",session,9,"view",token,"财政大臣","离线","经历",meta,"END").."\n"
  native_chat.update(true)
  want(not fields.ccn_strip_1.shown and not fields.ccn_strip_128.shown,"stale thumbnail")
  local function view(n,screen)
    local current=meta:gsub("^card|",screen.."|")
    data["crown_chat_reply.tsv"]=row("CCN1",session,n,"view",token,"财政大臣","Codex","说明",current,"END").."\n"
    native_chat.update(true)
  end
  box.text="待发送的提问"
  click("ccn_menu");click("ccn_setup");view(10,"setup")
  want(fields.ccn_model.shown and not fields.ccn_input.shown,"profile button")
  click("ccn_model");view(11,"profile")
  want(box.text=="" and fields.ccn_send.text=="应用" and fields.ccn_order.text=="重置","profile layout")
  box.text="sk-test"
  click("ccn_send")
  want(data["crown_chat.tsv"]=="","secret must stay local")
  box.text="custom/agent"
  click("ccn_send")
  want(data["crown_chat.tsv"]:match("\tmodel\t") and data["crown_chat.tsv"]:match("custom/agent"),"model action")
  view(12,"profile")
  want(box.text=="","model ID still present")
  click("ccn_order")
  want(data["crown_chat.tsv"]:match("\treset\t"),"reset not command")
  view(13,"profile")
  click("ccn_back");view(14,"setup")
  want(box.text=="待发送的提问" and not fields.ccn_order.shown,"draft not restored")
  click("ccn_chat");view(15,"chat")
  click("ccn_send")
  response(16,"issued","等待实机回执")
  want(fields.ccn_send.text=="回执中","issued state")
  click("ccn_send")
  want(data["crown_chat.tsv"]=="","no retry while reading receipt")
  response(16,"done",string.rep("金",22).."27653，收到。")
  want(fields.ccn_line2.text=="27653，收到。" and fields.ccn_send.text=="发送","split number or stale receipt")
  click("ccn_input")
  native_chat.update(false)
  want(not box.focus and not fields.crown_dialog.shown and not data["crown_command.tsv"] and not data["crown_open.tsv"],"close on switch")
 `)
})

test('战术厅打包布局从全窗到随行，军议头像点名、翻阅和撤回均不串键',async()=>{
 const {chatLayout,mountDesk}=await import(new URL('../tools/chat-ui.mjs',import.meta.url).href)
 const xml:string=chatLayout()
 const widgets=Array.from(xml.matchAll(/<(ccn_\w+) [^>]* id="\1"[^>]*>.*?<newstate [^>]*width="(\d+)" height="(\d+)"([^>]*)>/g),m=>[m[1],+m[2],+m[3],m[4].includes('interactive="true"')])
 assert(widgets.length>90)
 const defs=widgets.map(([id,w,h,hit])=>id+'={w='+w+',h='+h+',hit='+hit+'}').join(',')
 exercise('battle',`
 local dataFor={${defs}}
 local parts,events={},{}
 local obj={SetCanResizeWidth=noop,SetCanResizeHeight=noop,PropagatePriority=noop,SetTooltipText=noop}
 function obj:MoveTo(x,y) self.x=x;self.y=y end
 function obj:SetStateText(text) self.text=text end
 function obj:GetStateText()return self.text end
 function obj:Position()return self.x,self.y end
 function obj:SetInteractive(v)self.hit=v end
 function obj:StealInputFocus(v)self.focus=v end
 function obj:SetVisible(v)self.show=v end
 function obj:Visible()return self.show end
 function obj:SetImagePath(asset)self.path=asset end
 local function part(id)
    if not parts[id] then
        if id=="button_txt" then return end
        local p=dataFor[id] or (id=="crown_dialog" and {})
        want(p,"unknown widget "..id)
        parts[id]=setmetatable(p,{__index=obj})
    end
    return parts[id]
 end
 function find_uicomponent(parent,id)return part(id)end
 core={get_screen_resolution=function()return 1920,1080 end,get_or_create_component=function(_,id)return part(id)end}
 function core:add_listener(name,event,cond,fn)events[event]=function(id)local e={string=id};if cond(e) then fn(e) end end end
 bm={is_multiplayer=val(false),is_benchmarking_mode=val(false),repeat_real_callback=noop}
 local function check()
    local frame=parts.crown_dialog
    want(frame.show,"panel disappeared")
    local w,h=parts.ccn_watch and parts.ccn_watch.show and 406 or 650,parts.ccn_watch and parts.ccn_watch.show and 136 or 410
    for id,p in pairs(parts) do
        if p.show and p.hit and id~="ccn_watch" and id~="ccn_deck" then
            want(p.x>=frame.x and p.x+p.w<=frame.x+w and p.y>=frame.y and p.y+p.h<=frame.y+h,"outside "..id)
            for other,q in pairs(parts) do
                if q.show and q.hit and other>id and other~="ccn_watch" and other~="ccn_deck" then
                    want(p.x+p.w<=q.x or q.x+q.w<=p.x or p.y+p.h<=q.y or q.y+q.h<=p.y,"overlap "..id.." "..other)
                end
            end
        end
    end
 end
 `,String.raw`
 seq=1
 native_chat.stats(10,2,4)
 native_chat.open({},noop)
 local function click(k)
     want(parts["ccn_"..k] and parts["ccn_"..k].show,"not visible "..k)
     events.ComponentLClickUp("ccn_"..k)
     check()
 end
 local seats="a01234567890,hef/1,一号,弓手,1;b01234567890,hef/2,二号,骑兵,0"
 local function dispatch(serial,panel,state,text)
    local key=panel=="hall" and "bbb" or "aaa"
    local meta=panel.."|"..key.."|侍从|副官|hef/6|-|全员发言|下位发言|立即收回|军议|会场|2/5|全自动|凤凰王庭|0|2 人列席|".."-|"..seats.."|0"
    data["crown_chat_reply.tsv"]=row("CCN1",session,serial,state,string.rep("a",24),"副官","Codex",text,meta,"END").."\n"
    native_chat.update(true);check()
 end
 dispatch(1,"chat","ready","已连接")
 want(parts.ccn_stat1.text:match("10") and parts.ccn_stat3.text:match("4"),"stats")
 want(parts.ccn_quick3.path:match("swords_idle"),"topic icon")
 events.ComponentMouseOn("ccn_quick4")
 want(parts.ccn_quick4.path:match("arrow_on"),"topic hover")
 click("quick4")
 want(data["crown_chat.tsv"]=="" and parts.ccn_input.text=="让骑兵在外围机动","quick command dispatched")
 click("slim")
 want(not parts.ccn_input.show and not parts.ccn_face.show and parts.ccn_watchStats.text:match("受托  4"),"not compact")
 native_chat.stats(nil,3,2)
 native_chat.update(true)
 want(parts.ccn_watchStats.text:match("—") and parts.ccn_watchStats.text:match("受托  2"),"unknown sight or stale ownership")
 seq=9
 native_chat.stats(10,0,2)
 seq=10
 native_chat.stats(12,0,2)
 native_chat.update(true)
 want(parts.ccn_watchLine.text=="视野内敌军增加 2 队" and data["crown_chat.tsv"]=="","wrong passive sight update")
 seq=19
 native_chat.stats(12,0,2)
 seq=20
 native_chat.stats(12,4,2)
 native_chat.update(true)
 want(parts.ccn_watchLine.text=="我军开始接战","missed contact")
 click("restore")
 want(parts.ccn_input.text=="让骑兵在外围机动","lost draft")
 click("hall");dispatch(2,"hall","view","主帅，请点名。")
 want(parts.ccn_input.text=="" and parts.ccn_older.show,"leaked draft")
 click("member2")
 want(parts.ccn_halo.show and data["crown_chat.tsv"]=="" and not parts.ccn_one.show,"selection spent credit")
 want(parts.ccn_person.text=="二号" and parts.ccn_face.path:match("hef/2.png") and parts.ccn_aside.show,"awaiting another speaker")
 click("three")
 want(parts.ccn_person.text=="侍从" and not parts.ccn_aside.show and data["crown_chat.tsv"]=="","cancel ended meeting")
 click("member2")
 parts.ccn_input.text="骑兵目前在哪里？"
 click("send")
 want(data["crown_chat.tsv"]:match("\tto\t") and data["crown_chat.tsv"]:match("b01234567890%.骑兵目前在哪里？"),"pointing")
 dispatch(3,"hall","busy","正在办理……")
 want(parts.ccn_person.text=="二号" and parts.ccn_progress.text=="二号 正在思考","wrong speaker during wait")
 want(parts.ccn_ask1.show and parts.ccn_ask1.text:match("骑兵目前在哪里") and not parts.ccn_line1.show,"missing chair turn")
 dispatch(3,"hall","stream","我在右翼。")
 dispatch(3,"hall","view","我在右翼。")
 want(not parts.ccn_halo.show and parts.ccn_one.show,"selection persisted")
 click("read");click("back");click("chat")
 dispatch(4,"chat","view","等候军令")
 want(parts.ccn_input.text=="让骑兵在外围机动","wrong draft after council")
 click("tools");click("clear");click("tools");click("quick1");click("send")
 dispatch(5,"chat","stream","正在侦察")
 click("slim")
 click("recall")
 want(data["crown_chat.tsv"]:match("\trecall\t"),"no priority recall")
 dispatch(6,"chat","view","已收回四队。")
 want(parts.ccn_watchLine.text:match("已收回四队"),"wrong receipt")
 click("restore")
 click("menu");click("setup")
 dispatch(7,"setup","view","战场指令的审批规则")
 click("rules");click("back")
 click("model")
 dispatch(8,"profile","view","设置模型")
 click("tools");click("tools")
 click("back");dispatch(9,"setup","view","设置")
 click("roster");dispatch(10,"roster","view","选人")
 click("seat1");dispatch(11,"chat","view","选中")
 click("face");dispatch(12,"card","view","履历")
 click("menu");click("orders");dispatch(13,"orders","view","已收回四队。")
 click("hall");dispatch(14,"hall","view","正在讨论")
 parts.ccn_input.text="军议草稿"
 click("member2");click("aside")
 want(data["crown_chat.tsv"]:match("seat.b01234567890") and not data["crown_chat.tsv"]:match("草稿"),"private route sent a draft")
 dispatch(15,"chat","view","私聊")
 want(parts.ccn_input.text=="","carried meeting draft into private chat")
 click("tools");click("topic");click("quick1");click("send");dispatch(16,"chat","done","殿下，预留款为零，可用预算27653金。臣建议先拨2500金升级。")
 click("slim")
 want(parts.ccn_watchLine.text=="预留款为零，可用预算27653金。","truncated money in watch: "..parts.ccn_watchLine.text)
 click("restore");click("hall");dispatch(17,"hall","view","例会")
 want(parts.ccn_input.text=="军议草稿","did not restore meeting draft")
 click("chat");dispatch(18,"chat","view","回到秘书处")
 parts.ccn_input.text="寻访智囊";click("send")
 local function advisor(serial,state,person,duty,cast,body,aside,key)
    local subject=serial==21 and "B1:种族介绍 · 星港人,星港的往事。;人物志,昔日的领主。" or "熟悉古代史"
    local meta=table.concat({"chat",key,person,duty,"hef/1","-","人物卡","看记录","参加例会","议事须知",subject,"-","全自动","凤凰王庭","0",duty,aside,cast,"0"},"|")
    data["crown_chat_reply.tsv"]=row("CCN1",session,serial,state,string.rep("a",24),duty,"Codex",body,meta,"END").."\n"
    native_chat.update(true);check()
 end
 advisor(19,"done","秘书","秘书","c01234567890,hef/12,伯林,白塔博学士,0","已引荐。","引荐成功。","aaa")
 want(parts.ccn_tiny.show and parts.ccn_tiny.path:match("hef/12.png") and parts.ccn_follow1.text=="单独请教" and parts.ccn_follow2.text=="看人物卡","missing guest")
 click("slim");want(parts.ccn_watchLine.text=="引荐成功。","did not use reply summary");click("restore")
 click("follow1");want(data["crown_chat.tsv"]:match("meet%.c01234567890"),"wrong expert")
 advisor(20,"view","伯林","博学","-","请讲。","-","c01234567890")
 want(not parts.ccn_tiny.show and parts.ccn_input.text=="","carried introduction into guest thread")
 parts.ccn_input.text="家乡的历史";click("send")
 advisor(21,"done","伯林","博学","-","从第一任国王说起。","从第一任国王说起。","c01234567890")
 want(parts.ccn_follow2.text=="查典籍","missing local reference action")
 parts.ccn_input.text="待发草稿";click("follow2")
 want(data["crown_chat.tsv"]=="" and parts.ccn_line1.text=="星港的往事。" and not parts.ccn_send.show,"reading used network")
 click("next");want(parts.ccn_line1.text=="昔日的领主。","wrong article")
 click("back")
 want(data["crown_chat.tsv"]=="" and parts.ccn_input.text=="待发草稿" and parts.ccn_line1.text=="从第一任国王说起。","reference lost draft or answer")
 `,mountDesk)
})
