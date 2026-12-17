local loaded="-"
local function tax(r)
    local v=optional(function() return common.get_context_value("CcoCampaignSettlement",r:cqi(),"FactionProvinceManagerContext.IsTaxExempt") end)
    if type(v)=="boolean" then return v end
    local b=optional(function() return common.get_context_value("CcoCampaignProvince",r:province_name(),"LocalPlayerProvinceManagerContext.IsTaxExempt") end)
    if type(b)=="boolean" then return b end
end
local diplomatic_cache={}
local detail_cache={}
local detail_round=nil
-- Compare only the two samples. Do not persist camera coordinates, unselect
-- anything or try to restore a view that the player may have changed.
local function read_view(f,owned)
    local x,y,d,b,h=cm:get_camera_position()
    if not (x and y and d and b and h) then return end
    local selected={}
    local chars=f:character_list()
    for i=0,chars:num_items()-1 do
        local ch=chars:item_at(i)
        if not ch:is_null_interface() and ch:has_region() then
            local id=ch:command_queue_index()
            local value=common.get_context_value("CcoCampaignCharacter",id,"IsSelected")
            if type(value)~="boolean" then return end
            if value then selected[#selected+1]="c"..id end
        end
    end
    for k,r in pairs(owned) do
        local value=prop(r,"IsSelected")
        if type(value)~="boolean" then return end
        if value then selected[#selected+1]="r"..k end
    end
    table.sort(selected)
    local u=find_uicomponent(core:get_ui_root(),"units_panel","main_units_panel","recruitment_docker","recruitment_options")
    return {x=x,y=y,d=d,b=b,h=h,sel=table.concat(selected,","),panel=u and u:Visible(true) or false}
end
local function witnessed(handler,f,owned)
    local inspect={build=true,campBuild=true,tax=true,manage=true,skill=true,stance=true,research=true}
    return function(op,k,v,id)
        if not inspect[op] then return handler(op,k,v,id) end
        local before=optional(function() return read_view(f,owned) end)
        local acted=handler(op,k,v,id)
        if type(acted)~="function" or not before then return acted end
        return function()
            if not acted() then return false end
            local after=optional(function() return read_view(f,owned) end)
            if not after then return true end
            local same=before.x==after.x and before.y==after.y and before.d==after.d and before.b==after.b and before.h==after.h
            local stable=same and before.sel==after.sel and before.panel==after.panel
            log(row("view check",op,bit(same),bit(before.sel==after.sel),bit(before.panel==after.panel)))
            return true,stable and "view-stable" or "view-changed"
        end
    end
end
local function command_handler(capture,contested,active,notice,f,owned,visit)
    return function(op,k,v)
        if capture then
            if (op=="occupy" or op=="cityResult") and v then return occupy_site(op,k) end
            return
        end
        if op=="resolve" or op=="fight" or op=="prize" then
            if contested and v then return choose_battle(op,k) end
            return
        end
        if visit and not active and not contested and op=="treaty" then return reply_envoy(k,v) end
        if contested or not active or visit then return end
        if notice then
            if op=="notice" and v then return accept_notice(k) end
            if op=="ruling" and v then return choose_ruling(k) end
            return
        end
        if (op=="march" or op=="assault" or op=="siege") and v then return issue_march(f,op,k) end
        if op=="campBuild" and v then return camp_build(f,k) end
        if (op=="readMuster" or op=="panelMuster") and v then return muster_panel(f,k,op=="readMuster") end
        if op=="panelRecruit" and v then return muster_order(f,k) end
        if (op=="skill" or op=="stance") and v then return commission_force(f,op,k) end
        if op=="research" and v then return enact_research(f,k) end
        if op=="endTurn" then return enact_turn(k,v) end
        local parts={}
        for key in k:gmatch("[^,]+") do parts[#parts+1]=key end
        local r=owned[parts[1]]
        if not r or r:owning_faction():name()~=f:name() then return end
        if op=="manage" then return enact_auto(r,v) end
        if op=="build" and (#parts==5 or (#parts==6 and parts[6]:match("^[1-9]%d?$"))) then
           detail_cache[parts[1]]=nil
           return enact_build(r,parts[2],tonumber(parts[3]),tonumber(parts[4]),tonumber(parts[5]),tonumber(parts[6] or "0"))
        end
        if op=="panelEdict" and v and #parts==4 then return enact_edict(f,r,parts[2],parts[3],parts[4]) end
        if op~="tax" or tax(r)==nil then return end
        if tax(r)~=v then cm:exempt_region_from_tax(k,v) end
        return function() return tax(r)==v end
    end
end
local public_pools={} --[[public_pools]]
local function report_resources(f,lines)
    local list=f:pooled_resource_manager():resources()
    local size=list:num_items()
    if type(size)~="number" or size>512 then return end
    for i=0,size-1 do
        local item=list:item_at(i)
        local key=item:key()
        if public_pools[key] then
            local amount=item:value()
            if type(amount)=="number" then
                lines[#lines+1]=row("POOL",key,amount)
                if seq==0 then log(lines[#lines]) end
            end
        end
    end
end
local function report_influence(f,lines)
    -- Use a single pattern match. The retail Lua build stops returning valid
    -- values from UI calls after string.find with a fourth, boolean parameter.
    local name=f:name()
    if not name:match("_hef_") then return end
    local score=faction_value(f,"InfluenceAmount")
    if type(score)=="number" then lines[#lines+1]=row("INFLUENCE",score) end
end
local function campaign_tick()
    if cm:is_multiplayer() then return end
    local m=cm:model()
    local f=cm:get_local_faction(true)
    if not f or f:is_null_interface() then return end
    local regs,lines,owned=f:region_list(),{},{}
    local active=m:is_player_turn()
    local map=optional(function() return m:campaign_name_key() end)
    if type(map)=="string" then lines[#lines+1]=row("MAP",col(map)) end
    if active and detail_round~=m:turn_number() then detail_cache={};detail_round=m:turn_number() end
    for i=0,regs:num_items()-1 do
        local r=regs:item_at(i)
        local k=r:name()
        owned[k]=r
        local level=optional(function() return r:settlement():primary_slot():building():building_level() end)
        lines[#lines+1]=row("R",k,r:province_name(),bit(tax(r)),level or "-")
        local ok,detail=pcall(region_info,r,f)
        if ok then lines[#lines+1]=detail elseif seq==0 then log(detail) end
        if active and (not detail_cache[k] or (seq+i)%8==0) then
            local extra={}
            optional(function() work_in_progress(r,extra) end)
            optional(function() report_edicts(r,f,extra) end)
            local ok,msg=pcall(projects,r,extra)
            if not ok and seq==0 then log(msg) end
            detail_cache[k]=extra
        end
        if active and detail_cache[k] then for _,l in ipairs(detail_cache[k]) do lines[#lines+1]=l end end
    end
    local ok,err=pcall(armies,f,lines)
    if not ok and seq==0 then log(err) end
    if active then
        local yes,problem=pcall(report_lords,f,lines)
        if not yes and seq==0 then log("lord register "..tostring(problem)) end
        report_targets(f,lines)
        report_academy(f,lines)
        if ok then
            local list=f:military_force_list(true)
            for i=0,list:num_items()-1 do
               local mf=list:item_at(i)
               if mf:has_general() and not mf:is_armed_citizenry() then
                   local yes,err=pcall(force_detail,mf,mf:general_character(),lines,i)
                   if not yes and seq==0 then log("staff unavailable "..tostring(err)) end
               end
            end
        end
        local read,panel_error=pcall(muster_report,f,lines)
        if not read and seq%10==0 then log("recruitment "..tostring(panel_error)) end
    end
    if seq%10==0 then
        local history={}
        local good,msg=pcall(diplomacy,f,history)
        if good then diplomatic_cache=history elseif seq==0 then log(msg) end
    end
    for _,l in ipairs(diplomatic_cache) do lines[#lines+1]=l end
    for i=math.max(1,#victories-15),#victories do lines[#lines+1]=victories[i] end
    local contested=report_war(lines)
    local capture=report_occupation(lines)
    if capture then contested=true end
    local visit=optional(function() return report_envoy(lines,active,contested) end)
    local notice=active and not contested and report_notice(lines)
    report_influence(f,lines)
    local got,why=pcall(report_resources,f,lines)
    if not got and seq==0 then log("pools "..tostring(why)) end
    local phase,count,notification,title=turn_state()
    if contested or notice or visit then phase="blocked" end
    lines[#lines+1]=row("T",phase,count,notification,title)
    if seq==0 then log("campaign "..f:name().." regions "..#lines.." token "..loaded) end
    local gold,net=f:treasury(),f:net_income()
    native_chat.stats(tostring(gold),(net>0 and "+" or "")..tostring(net))
    emit(f:name(),m:turn_number(),loaded,active,gold,net,lines,
        witnessed(command_handler(capture,contested,active,notice,f,owned,visit),f,owned),contested or visit)
end
cm:add_loading_game_callback(function(ctx)
    if cm:is_multiplayer() then return end
    local s=cm:load_named_value("crown_snapshot_v1","-",ctx)
    if type(s)=="string" and s:match("^ccsave%d+%-%d+%-%d+$") then loaded=s end
    log("load "..loaded)
end)
cm:add_saving_game_callback(function(ctx)
    if cm:is_multiplayer() then return end
    serial=serial+1
    local token="ccsave"..session.."-"..serial
    cm:save_named_value("crown_snapshot_v1",token,ctx)
    log("saved "..token)
    optional(function()
       write("crown_save.tsv",row("CC1",session,token,cm:get_local_faction(true):name(),cm:model():turn_number(),"END").."\n")
    end)
    -- A save operation does not load the new file. The current session keeps its original token.
end)
local function pulse()
    if cm:is_multiplayer() then return end
    local root=core and core.get_ui_root and core:get_ui_root()
    if root and root.ChildCount and type(root:ChildCount())~="number" then return end
    crown_entry(true)
    campaign_tick()
end
cm:add_first_tick_callback(function()
    if cm:is_multiplayer() then return end
    log("first tick v10.0")
    optional(watch_lords)
    optional(watch_encounters)
    optional(watch_rulings)
    optional(watch_envoy)
    optional(observe_battles)
    optional(watch_turn)
    safe(pulse)()
    cm:repeat_real_callback(safe(pulse),1000,"crown_campaign_v1")
end)

