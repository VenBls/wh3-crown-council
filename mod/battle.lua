-- Explicit short leases. No camera, selection or OS input changes.
local leases,released={},{}
-- Only contacts the human alliance can currently see leave the engine.
local function readable_contact(u,player)
    return u:is_visible_to_alliance(player) and not u:is_hidden() and
        u:number_of_men_alive()>0 and u:is_deployed()
end
local function integer(n)
    if type(n)~="number" or n~=n or math.abs(n)>10000000 then return "-" end
    return string.format("%.0f",n)
end
local function where(u)
    local p=optional(function() return u:position() end)
    local x=optional(function() return p:get_x() end)
    local z=optional(function() return p:get_z() end)
    return integer(x),integer(z)
end
local terrain_at
local function contacts(player,other,lines)
    local visible,rows={},{}
    local ok=pcall(function()
        local armies=other:armies()
        for i=1,armies:count() do
            local units=armies:item(i):units()
            for j=1,units:count() do
                local u=units:item(j)
                if readable_contact(u,player) then
                    local k=integer(u:unique_ui_id())
                    local x,z=where(u)
                    if k~="-" and x~="-" and z~="-" and not visible[k] then
                        visible[k]=u
                        rows[#rows+1]=row("E",k,u:type(),x,z,u:number_of_men_alive(),bit(u:is_moving()),bit(u:is_routing()),bit(u:is_in_melee()),bit(u:is_valid_target()),terrain_at(u))
                    end
                end
            end
        end
    end)
    if not ok then return nil end
    for _,line in ipairs(rows) do lines[#lines+1]=line end
    return visible
end
local function point(x,z)
    x,z=tonumber(x),tonumber(z)
    if not x or not z or math.abs(x)>8192 or math.abs(z)>8192 then return end
    if type(v)=="function" then return v(x,z) end
    local p=battle_vector:new()
    p:set(x,0,z)
    return p
end
-- Terrain telemetry is sampled once per grid point and streamed apart from the
-- command channel. No camera, field of view, fog or game state changes.
local terrain={cells={},seen={},queue={},tail=0,head=1,step=32,dirty=false}
local function ground_key(pos)
    local k=optional(function() return bm:ground_type(pos) end)
    if type(k)=="string" and #k<90 and k:match("^[%w_%-]+$") then return k end
    return "-"
end
terrain_at=function(u)
    local p=optional(function() return u:position() end)
    if not p then return "-","-" end
    local height=optional(function() return bm:get_terrain_height(p:get_x(),p:get_z()) end)
    return integer(height),ground_key(p)
end
local function queue_ground(x,z)
    if terrain.tail>=2600 then return end
    if math.abs(x)>8192 or math.abs(z)>8192 then return end
    local k=integer(x)..","..integer(z)
    if terrain.seen[k] then return end
    terrain.seen[k]=true
    terrain.tail=terrain.tail+1
    terrain.queue[terrain.tail]={x,z}
end
local function sample_ground(own,visible)
    local step=terrain.step
    if seq%8==0 and terrain.tail<2600 then
        local x1,x2,z1,z2
        local function include(t)
            for _,u in pairs(t) do
                local sx,sz=where(u)
                local x,z=tonumber(sx),tonumber(sz)
                if x and z then
                    x,z=math.floor((x+step/2)/step)*step,math.floor((z+step/2)/step)*step
                    queue_ground(x,z)
                    x1=math.min(x1 or x,x);x2=math.max(x2 or x,x)
                    z1=math.min(z1 or z,z);z2=math.max(z2 or z,z)
                end
            end
        end
        include(own);include(visible or {})
        if x1 and x2-x1<=3072 and z2-z1<=3072 then
            for z=z1-step*2,z2+step*2,step do
                for x=x1-step*2,x2+step*2,step do queue_ground(x,z) end
            end
        end
    end
    for _=1,18 do
        local t=terrain.queue[terrain.head]
        if not t then break end
        terrain.queue[terrain.head]=nil;terrain.head=terrain.head+1
        local x,z=t[1],t[2]
        local p=point(x,z)
        local h=optional(function() return bm:get_terrain_height(x,z) end)
        local clear=optional(function() return bm:is_area_clear(p,0,10,10) end)
        local kind=ground_key(p)
        if h or clear~=nil or kind~="-" then
            terrain.cells[#terrain.cells+1]=row(integer(x),integer(z),integer(h),kind,bit(clear))
            terrain.dirty=true
        end
    end
    if terrain.dirty and (seq%4==0 or terrain.head>terrain.tail) then
        local n=#terrain.cells
        local ok=write("crown_ground.tsv",row("G1",session,step,n).."\n"..table.concat(terrain.cells,"\n").."\n"..row("END",n).."\n")
        terrain.dirty=not ok
    end
end
local function parse_mission(op,k,visible,player)
    if op=="engage" then
        local id,tail=k:match("^(%d+),([%d,]+)$")
        local u=id and visible and visible[id]
        if not u or not readable_contact(u,player) or not u:is_valid_target() then return end
        return tail,{enemy=u,key=id}
    elseif op=="move" then
        local x,z,tail=k:match("^(%-?%d+),(%-?%d+),([%d,]+)$")
        local p=point(x,z)
        if not tail or not p then return end
        return tail,{points={p},current=1}
    elseif op=="patrol" then
        local x,z,a,b,tail=k:match("^(%-?%d+),(%-?%d+),(%-?%d+),(%-?%d+),([%d,]+)$")
        local p,q=point(x,z),point(a,b)
        if not tail or not p or not q or p:distance_xz(q)<50 then return end
        return tail,{points={p,q},current=1}
    end
end
local function stop_lease(lease)
    if lease.released then return end
    for i,u in ipairs(lease.units) do
        if leases[lease.keys[i]]==lease then
            lease.planner:remove_units(u)
            leases[lease.keys[i]]=nil
            released[lease.keys[i]]={keys=lease.keys,seq=seq}
        end
    end
    lease.released=true
end
local function lease_order(keys,group,enable,mission)
    if not enable then
        -- A planner owns a whole group. A partial release must never affect an unlisted unit.
        local selected={}
        for _,key in ipairs(keys) do selected[key]=true end
        for _,key in ipairs(keys) do
            -- The timer can expire between the command snapshot and this
            -- tick, including during pause. Accept only our own recent,
            -- complete release and still verify control on the next tick.
            local record=leases[key] or released[key]
            if not record then return end
            -- remove_units may leave is_ai_controlled true for a few frames.
            -- Never remove a released unit again. Check the actual ownership
            -- of every wing in the verifier below, after removing live leases.
            if not leases[key] and seq-record.seq>10 then return end
            for _,k in ipairs(record.keys) do if not selected[k] then return end end
        end
        for _,key in ipairs(keys) do
            if leases[key] then stop_lease(leases[key]) end
        end
        return function()
            for i,key in ipairs(keys) do if leases[key] or group[i]:is_ai_controlled() or group[i]:is_script_controlled() then return false end end
            return true
        end
    end
    for i,key in ipairs(keys) do
       if leases[key] or group[i]:is_ai_controlled() or group[i]:is_script_controlled() then return end
    end
    if mission and mission.points then
        for _,p in ipairs(mission.points) do
            for _,u in ipairs(group) do if not u:can_reach_position(p) then return end end
        end
    end
    local ap=bm:get_player_alliance():create_ai_unit_planner()
    if not ap then return end
    local lease={planner=ap,units=group,keys=keys,until_seq=seq+90,mission=mission}
    local ok=pcall(function()
        for i,u in ipairs(group) do ap:add_units(u);leases[keys[i]]=lease;released[keys[i]]=nil end
        if mission and mission.enemy then ap:attack_unit(mission.enemy)
        elseif mission and mission.points then ap:move_to_position(mission.points[1])
        else ap:defend_position(group[1]:position(),50) end
    end)
    if not ok then stop_lease(lease);return end
    local called=seq
    return function()
        for i,key in ipairs(keys) do
            local u=group[i]
            if leases[key]~=lease or not (u:is_ai_controlled() or u:is_script_controlled()) then
                if seq-called>=4 then stop_lease(lease) end
                return false
            end
        end
        return true
    end
end
local function report(key)
    return optional(function() return common.get_context_value("CcoBattleRoot","",key) end)
end
local function local_player()
    local index=optional(function() return bm:local_army() end)
    if type(index)=="number" and index>=1 then
        local army=optional(function() return bm:get_player_alliance():armies():item(index) end)
        if army then return army end
    end
    return bm:get_player_army()
end
local function clean(x)
    if type(x)~="string" or x=="" then return "-" end
    return (x:gsub("[\t\n\r]"," "):sub(1,160))
end
local function campaign_origin(faction)
    if not bm:is_from_campaign() then return end
    local ticket=optional(function() return core:svr_load_string("crown_council_engagement_v1") end)
    if type(ticket)~="string" then return end
    local id,turn,name,attacker,defender=ticket:match("^(%d+%-%d+%-%d+)\t(%d+)\t([%w_%-]+)\t([%w_%-]+)\t([%w_%-]+)$")
    local first=core:svr_load_string("primary_attacker_faction_name")
    local second=core:svr_load_string("primary_defender_faction_name")
    if seq==0 then log("campaign ticket "..tostring(id).." "..tostring(name).." "..tostring(first).." "..tostring(second)) end
    if not id or name~=faction or first~=attacker or second~=defender then return end
    return row("ORIGIN",id,turn,name,attacker,defender)
end
-- Only these native transitions are exposed. A surrender/withdrawal control
-- is never an alternative to a missing victory or results button.
local step_requested,last_step={},nil
local function live_phase()
    return report("IsResultsPhase") and "done" or (report("IsDeploymentPhase") and "deployment" or (report("IsConflictPhase") and "conflict" or "intro"))
end
local function phase_button(phase)
    local action,button
    local function get(key) return bm:ui_component(key) end
    local function nested(parent,name)
        if not parent then return end
        local btn=find_uicomponent(parent,name)
        if btn and btn:Visible(true) then return btn end
    end
    if phase=="deployment" then
        action="start"
        button=nested(get("deployment_end_sp"),"button_battle_start")
    elseif phase=="done" then
        action="return"
        button=nested(get("in_battle_results_popup"),"button_dismiss_results") or get("button_dismiss_results")
    elseif phase=="conflict" or phase=="intro" then
        action="finish"
        button=nested(get("battle_won_frame"),"button_end_battle")
            or nested(get("battle_victory_decision_frame"),"button_decision_end_battle")
    end
    local shown=button and button:Visible(true)
    local state=shown and button:CurrentState() or "-"
    local tag=row(phase,button and button:Id() or "-",state or "-")
    if tag~=last_step then log("battle control "..tag);last_step=tag end
    if shown and not step_requested[action] and (state=="active" or state=="hover" or state=="selected") then return action,button end
end
local function battle_tick()
    crown_entry(true)
    if bm:is_multiplayer() or bm:is_benchmarking_mode() then return end
    if optional(function() return bm:is_spectator() or bm:is_replay() end) then return end
    local a=local_player()
    if not a or not a:is_player_controlled() then return end
    local player=bm:get_player_alliance()
    local other=optional(function() return bm:get_non_player_alliance() end)
    local unique={}
    for _,lease in pairs(leases) do unique[lease]=true end
    for lease,_ in pairs(unique) do
       local m=lease.mission
       if seq>=lease.until_seq or report("IsResultsPhase")==true then stop_lease(lease)
       elseif m and m.enemy and not optional(function() return readable_contact(m.enemy,player) and m.enemy:is_valid_target() end) then
          stop_lease(lease)
       elseif m and m.points and #m.points==2 then
          local ok=pcall(function()
             local lead=lease.units[1]
             if lead:position():distance_xz(m.points[m.current])<=20 and not lead:is_in_melee() then
                 m.current=3-m.current
                 lease.planner:move_to_position(m.points[m.current])
             end
          end)
          if not ok then stop_lease(lease) end
       end
    end
    local units=a:units()
    local lines,own={},{}
    local speed=report("TimeControlContext.CurrentSpeed")
    local phase=live_phase()
    lines[#lines+1]=row("Q",phase,speed or "-",clean(report("QuestKey")),clean(report("BattleNameText")),bit(optional(function() return bm:is_quest_battle() end)))
    if phase=="done" then
        local outcome="-"
        local victor=optional(function() return bm:victorious_alliance() end)
        local own_index=optional(function() return bm:get_player_alliance_num() end)
        if victor==-1 or report("ResultContext.IsDraw")==true then outcome="draw"
        elseif type(victor)=="number" and victor>0 and type(own_index)=="number" and own_index>0 then
            outcome=victor==own_index and "win" or "loss"
        elseif report("ResultContext.IsLocalPlayerWinner")==true then outcome="win" end
        local function totals(side)
            local root="ResultContext."..side.."ResultAllianceContext.ArmyList"
            if side=="Local" then root="ResultContext.LocalResultPlayerAllianceContext.ArmyList" end
            local n=report(root..".Size")
            if type(n)~="number" or n<1 or n>50 then return "-","-" end
            local initial,alive=0,0
            for i=0,n-1 do
                local army=root..".At("..i..")."
                local before,after=report(army.."NumEntitiesInitial"),report(army.."NumEntities")
                if type(before)~="number" or type(after)~="number" then return "-","-" end
                initial=initial+before;alive=alive+after
            end
            return integer(initial),integer(alive)
        end
        local oi,oe=totals("Local")
        local ti,te=totals("Other")
        lines[#lines+1]=row("F","outcome",outcome,oi,oe,ti,te,clean(report("ResultContext.Duration")))
    end
    local faction=clean(a:faction_key())
    if faction=="-" then faction="player_army" end
    local from_campaign=bm:is_from_campaign()
    local origin=optional(function() return campaign_origin(faction) end)
    if from_campaign then lines[#lines+1]=origin or row("ORIGIN","unknown","0") end
    local step
    if origin then
        local ok,key=pcall(phase_button,phase)
        if ok then step=key elseif seq==0 then log("phase probe "..tostring(key)) end
        if step then lines[#lines+1]=row("STEP",step,"ok") end
    end
    local entrusted,engaged=0,0
    for i=1,units:count() do
        local u=units:item(i)
        local key=string.format('%.0f',u:unique_ui_id())
        if own[key] then return end
        local can=u:is_controllable() and u:number_of_men_alive()>0
        own[key]=u
        local x,z=where(u)
        local exposed=optional(function() return not u:is_hidden() and u:is_visible_to_alliance(other) end)
        local kills=optional(function() return u:number_of_enemies_killed() end)
        local initial=optional(function() return u:initial_number_of_men() end)
        local ammo=optional(function() return u:ammo_left() end)
        local melee=optional(function() return u:is_in_melee() end)
        if melee and u:number_of_men_alive()>0 then engaged=engaged+1 end
        if leases[key] then entrusted=entrusted+1 end
        lines[#lines+1]=row("U",key,u:type(),bit(u:is_behaviour_active("defend")),bit(can),u:number_of_men_alive(),leases[key] and (leases[key].until_seq-seq) or 0,bit(u:can_use_behaviour("defend")),bit(u:is_ai_controlled()),bit(u:is_script_controlled()),bit(optional(function() return u:is_moving() end)),bit(optional(function() return u:is_routing() end)),bit(melee),x,z,integer(kills),bit(exposed),integer(initial),integer(ammo),leases[key] and leases[key].keys[1] or "-",terrain_at(u))
    end
    local visible=contacts(player,other,lines)
    local sight
    if visible then
        sight=0
        for _,u in pairs(visible) do
            if optional(function() return u:is_valid_target() end) then sight=sight+1 end
        end
    end
    native_chat.stats(sight,engaged,entrusted)
    lines[#lines+1]=row("S","6",visible and "ok" or "unknown")
    if phase~="done" then
        local collected,err=pcall(sample_ground,own,visible)
        if not collected and not terrain.warned then log("terrain "..tostring(err));terrain.warned=true end
    end
    if seq==0 then log("v6.2: sight "..(visible and "ok" or "unknown").." army "..faction.." units "..units:count().." phase "..phase.." "..(origin or (from_campaign and "unlinked" or "standalone"))) end
    emit(faction,0,"-",#lines>1 and phase~="done" and (not from_campaign or origin~=nil),"-","-",lines,function(op,k,v)
        if op=="battleStep" then
            if not v or not origin or not step or step~=k or next(leases)~=nil then return end
            local action,b=phase_button(live_phase())
            if action~=k or not b then return end
            step_requested[k]=true
            log("phase request "..k.." "..b:Id())
            b:SimulateLClick()
            return function()
                return (k=="start" and live_phase()=="conflict") or (k=="finish" and live_phase()=="done")
            end
        end
        if phase=="done" then return end
        local mission
        if op~="guard" and op~="delegate" then
           if phase~="conflict" or not v then return end
           k,mission=parse_mission(op,k,visible,player)
           if not mission then return end
        end
        local group,keys,seenkeys={},{},{}
        for key in string.gmatch(k,"[^,]+") do
            local u=own[key]
            if not u or seenkeys[key] then return end
            if op=="guard" and (leases[key] or u:is_script_controlled() or u:is_ai_controlled() or not u:can_use_behaviour("defend")) then return end
            if (op=="guard" or v) and (not u:is_controllable() or u:number_of_men_alive()==0) then return end
            keys[#keys+1]=key;seenkeys[key]=true
            group[#group+1]=u
        end
        if #group<1 or #group>80 then return end
        if op=="delegate" or mission then return lease_order(keys,group,v,mission) end
        local uc=a:create_unit_controller()
        for _,u in ipairs(group) do uc:add_units(u) end
        local ok,err=pcall(function() uc:take_control();uc:change_behaviour_active("defend",v,false) end)
        uc:release_control()
        if not ok then error(err) end
        return function()
            for _,u in ipairs(group) do if u:is_behaviour_active("defend")~=v then return false end end
            return true
        end
    end,step=="return")
end
if not bm:is_multiplayer() and not bm:is_benchmarking_mode() then
    bm:repeat_real_callback(safe(battle_tick),500,"crown_battle_v1")
end

