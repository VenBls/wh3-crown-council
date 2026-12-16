-- Read-only local-player observations. Missing optional properties stay unknown.
local function col(x)
    if x==nil or x=="" or (type(x)~="string" and type(x)~="number") then return "-" end
    local s=string.gsub(tostring(x),"[\t\n\r]"," ")
    if #s>1024 then return string.sub(s,1,1024) end
    return s
end
local function yn(x) if type(x)=="boolean" then return bit(x) end return "-" end
local function prop(region,expr)
    return optional(function() return common.get_context_value("CcoCampaignSettlement",region:cqi(),expr) end)
end
local fp="FactionProvinceManagerContext."
local auto=fp.."AutoManagementContext."
local function manager(r)
    return prop(r,auto.."IsAutoManaging")
end
local function construction(r,i)
    local slot="BuildingSlotList.At("..i..")."
    return prop(r,slot.."ConstructionItemContext.BuildingLevelRecordContext.Key")
end
-- Read the queue independently of our own orders. A player can cancel work
-- or start a new project directly in the game at any time.
local function work_in_progress(r,lines)
    local n=prop(r,"BuildingSlotList.Size")
    if type(n)~="number" or n<1 or n>40 then return end
    for i=0,n-1 do
        local prefix="BuildingSlotList.At("..i..")."
        local key=construction(r,i)
        if type(key)=="string" and key:match("^[%w_%-]+$") and prop(r,prefix.."IsForeignSlot")==false then
            local item=prefix.."ConstructionItemContext."
            local turns=prop(r,item.."TurnsToCompletion")
            local paused=prop(r,item.."IsPaused")
            lines[#lines+1]=row("WORK",r:name(),i,key,col(turns),yn(paused))
        end
    end
end
local function strength(r)
    local count=prop(r,"GarrisonForceContext.UnitList.Size")
    if type(count)=="number" and count>0 then return count end
    local reported=prop(r,"GarrisonSize")
    if type(reported)=="number" and reported>0 and reported<=80 then return reported end
    local a=r:garrison_residence()
    if not a or a:is_null_interface() then return end
    if not a:has_army() then return end
    return a:army():unit_list():num_items()
end
local function bricks(r)
    local list=r:slot_list()
    local buildings={}
    for i=0,list:num_items()-1 do
        local s=list:item_at(i)
        if s:has_building() then buildings[#buildings+1]=s:building():name() end
    end
    return col(table.concat(buildings,",")),list:num_items()
end
local corruption_types={"slaanesh","skaven","nurgle","tzeentch","vampiric","chaos","khorne"}
local function corruption(r)
    local p=cm:model():world():province_by_key(r:province_name()):pooled_resource_manager()
    local values={}
    for _,k in ipairs(corruption_types) do
        local v=optional(function() return p:resource("wh3_main_corruption_"..k):value() end)
        if type(v)=="number" then values[#values+1]=k..":"..v end
    end
    return table.concat(values,",")
end
local function region_info(r,f)
    local ok,buildings,slots=pcall(bricks,r)
    if not ok then buildings='-';slots=nil end
    local seat=optional(function() return f:has_home_region() and f:home_region():name()==r:name() end)
    local full=optional(function() return f:holds_entire_province(r:province_name(),false) end)
    local edict=optional(function() return r:get_active_edict_key() end)
    local edicts={}
    -- CanSetInitiative needs an initiative component as its expression
    -- context. It is false on the province manager even for usable choices.
    if full then
        local n=prop(r,fp.."InitiativeList.Size")
        if type(n)=="number" and n>0 and n<=40 then
            for i=0,n-1 do
                local k=prop(r,fp.."InitiativeList.At("..i..").Key")
                if type(k)=="string" and k:match("^[%w_%-]+$") then edicts[#edicts+1]=k end
            end
        end
    end
    return row("D",r:name(),yn(r:is_province_capital()),yn(seat),
        col(optional(function() return r:public_order() end)),col(optional(function() return strength(r) end)),
        col(prop(r,"Income")),col(slots),buildings,col(optional(function() return r:faction_province_growth_per_turn() end)),
        col(prop(r,fp.."DevelopmentPoints")),col(optional(function() return corruption(r) end)),
        yn(prop(r,"HasPlague")),col(edict),yn(manager(r)),yn(full),col(table.concat(edicts,",")),col(prop(r,fp.."GrossIncome")),
        yn(prop(r,"IsUnderSiege")),col(optional(function() return r:get_selected_edict_key() end)),
        col(prop(r,fp.."PublicOrderContext.ChangePerTurn")))
end
-- The game repeats each choice on every town. Read the ordinary, visible
-- effects once at the provincial capital, then let the service share them.
local function report_edicts(r,f,lines)
    if not r:is_province_capital() or not f:holds_entire_province(r:province_name(),false) then return end
    local n=prop(r,fp.."InitiativeList.Size")
    if type(n)~="number" or n<1 or n>40 then return end
    for i=0,n-1 do
        local p=fp.."InitiativeList.At("..i..")."
        local key=prop(r,p.."Key")
        if type(key)=="string" and key:match("^[%w_%-]+$") then
            local prefix=p.."EffectBundleContext.EffectList."
            local m=prop(r,prefix.."Size")
            if type(m)=="number" and m>0 and m<=80 then
                for j=0,math.min(12,m)-1 do
                    local text=prop(r,prefix.."At("..j..").LocalisedText")
                    if type(text)=="string" and #text>0 and #text<=960 then
                        lines[#lines+1]=row("EDICT_INFO",r:name(),key,col(text))
                    end
                end
            end
        end
    end
end
local function visible_enemies(f)
    local enemies={}
    local wars=f:factions_at_war_with()
    for i=0,wars:num_items()-1 do
        local other=wars:item_at(i)
        local forces=other:military_force_list(true)
        for j=0,forces:num_items()-1 do
            local unit=forces:item_at(j)
            if unit:has_general() and not unit:is_armed_citizenry() then
                local a=unit:general_character()
                if a:is_visible_to_faction(f:name()) then
                    enemies[#enemies+1]={a:logical_position_x(),a:logical_position_y(),
                      key=unit:command_queue_index(),character=a:command_queue_index(),side=other:name()}
                end
            end
        end
    end
    return enemies
end
local function armies(f,lines)
    local a=f:military_force_list(true)
    local near=optional(function() return visible_enemies(f) end)
    if near then
        for _,e in ipairs(near) do
            lines[#lines+1]=row("HOSTILE",e.key,e.character,e.side,e[1],e[2])
        end
    end
    for i=0,a:num_items()-1 do
        local mf=a:item_at(i)
        if mf:has_general() and not mf:is_armed_citizenry() then
            local ch=mf:general_character()
            local key=mf:command_queue_index()
            local name=optional(function() return ch:forename() end)
            local loc=optional(function() return ch:has_region() and ch:region():name() or "" end)
            local threats
            if near then
                threats=0
                local x,y=ch:logical_position_x(),ch:logical_position_y()
                for _,e in ipairs(near) do
                    if (x-e[1])^2+(y-e[2])^2<=400 then threats=threats+1 end
                end
            end
            local x=optional(function() return ch:logical_position_x() end)
            local y=optional(function() return ch:logical_position_y() end)
            local points=optional(function() return ch:action_points_remaining_percent() end)
            lines[#lines+1]=row("A",key,mf:unit_list():num_items(),col(loc),col(name),col(threats),col(ch:command_queue_index()),col(x),col(y),col(points))
        end
    end
    lines[#lines+1]=row("ARMIES","ok")
end
local function diplomacy(f,lines)
    local factions=f:factions_met()
    local available={[f:name()]=f}
    for i=0,factions:num_items()-1 do
       local a=factions:item_at(i)
       if not a:is_dead() then available[a:name()]=a end
    end
    local links={}
    for k,a in pairs(available) do
        local function link(list,state)
            for i=0,list:num_items()-1 do
                local b=list:item_at(i):name()
                if available[b] and k<b then links[#links+1]=row("P",k,b,state) end
            end
        end
        link(a:factions_at_war_with(),"war")
        link(a:factions_allied_with(),"ally")
    end
    table.sort(links)
    for _,line in ipairs(links) do lines[#lines+1]=line end
    lines[#lines+1]=row("POLITICS","ok")
end
local victories={}
local function observe_battles()
    core:add_listener("CrownCouncilBattleNotice","CharacterCompletedBattle",true,function(ctx)
        optional(function()
            local ch=ctx:character()
            if ch:faction():name()==cm:get_local_faction_name(true) and ch:character_type("general") then
                local k=#victories+1
                victories[k]=row("V",k,cm:model():turn_number(),bit(ch:won_battle()),col(ch:forename()))
            end
        end)
    end,true)
end
local function enact_auto(r,flag)
    local before=manager(r)
    if type(before)~="boolean" or before==flag then return end
    common.call_context_command("CcoCampaignSettlement",r:cqi(),auto.."ToggleAutoManaging()")
    return function() return manager(r)==flag end
end


-- Only enumerate actual slots offered by the normal campaign component.
local quoted_slots={}
local function project(r,i,j)
    local pos="BuildingSlotList.At("..i..")"
    local slot=pos.."."
    local path=slot.."PossibleUpgradeList.At("..j..")"
    local key=prop(r,path..".Key")
    if type(key)~="string" or not key:match("^[%w_%-]+$") then return end
    -- WH3's building UI quotes against the settlement. Eligibility and time are slot-specific.
    local town=slot.."SettlementContext"
    local cost=prop(r,path..".CreateCost("..town..")")
    local tx=path..".ResourceCostContext("..pos..")."
    local actual=prop(r,tx.."AbsoluteTreasuryChange")
    local other=prop(r,tx.."PooledResourceTransactionList.Size")
    if cost==0 and type(actual)=="number" and actual>0 and other==0 then cost=actual end
    if type(other)=="number" and other>0 then return end
    local turns=prop(r,path..".CreateTime("..pos..")")
    local can=prop(r,path..".CanBuildInCurrentSlot("..pos..")")
    local met=prop(r,slot.."BuildingRequirementsMet("..path..")")
    local cash=prop(r,path..".CanAfford("..town..")")
    local index=prop(r,slot.."Index")
    local dev=prop(r,path..".DevelopmentPointCost("..town..")")
    if seq==0 and not quoted_slots[i] and (can or j==0) then
       log("quote "..i.." "..key.." index "..col(index).." cost "..col(cost).." treasury "..col(actual).." pool "..col(other).." turns "..col(turns).." dev "..col(dev).." eligible "..yn(can).." requires "..yn(met).." affordable "..yn(cash).." extras "..yn(prop(r,path..".HasResourceRequirements")).." food "..col(prop(r,path..".FoodCost")))
       quoted_slots[i]=can
    end
    if type(cost)~="number" or type(turns)~="number" or not can or met~=true or cash~=true or type(index)~="number" then return end
    if turns<1 or cost<=0 or cost>cm:get_local_faction(true):treasury() then return end
    if prop(r,path..".HasResourceRequirements")==true or (tonumber(prop(r,path..".FoodCost")) or 0)>0 then return end
    if type(dev)~="number" or dev~=math.floor(dev) or dev<0 or dev>10 or index~=i then return end
    if dev>0 then
        local available=prop(r,fp.."DevelopmentPoints")
        if i~=0 or type(available)~="number" or available<dev then return end
    end
    return {key=key,cost=cost,turns=turns,index=index,development=dev,option=j}
end
local function projects(r,lines,find)
    if prop(r,"IsUnderSiege")~=false then return end
    local n=prop(r,"BuildingSlotList.Size")
    if type(n)~="number" or n>40 then return end
    for i=0,n-1 do
        local slot="BuildingSlotList.At("..i..")."
        if (not find or i==find.i) and prop(r,slot.."IsActive")==true and prop(r,slot.."IsUpgrading")==false and prop(r,slot.."IsForeignSlot")==false then
            local options=prop(r,slot.."PossibleUpgradeList.Size")
            if seq==0 then log("slot "..i.." available "..tostring(options)) end
            if type(options)=="number" and options>0 and options<=120 then
                for j=0,options-1 do
                    local p=project(r,i,j)
                    if p and find and p.key==find.key and p.cost==find.cost and p.turns==find.turns and p.development==(find.development or 0) then return p end
                    if p and not find then
                        local quote=row("B",r:name(),i,p.key,p.cost,p.turns)
                        if p.development>0 then quote=quote.."\t"..p.development end
                        lines[#lines+1]=quote
                    end
                end
            end
        end
    end
end
local function enact_build(r,k,index,cost,turns,dev)
    if not index or not k or not cost or not turns or not dev then return end
    local p=projects(r,nil,{key=k,i=index,cost=cost,turns=turns,development=dev})
    local f=cm:get_local_faction(true)
    local treasury=f:treasury()
    if not p or p.index~=index or p.cost>treasury then return end
    local at=cm:model():turn_number()
    local points
    if dev>0 then
        points=prop(r,fp.."DevelopmentPoints")
        if type(points)~="number" or points<dev then return end
        -- Use the settlement's own building command for province-wide population costs.
        local slot="BuildingSlotList.At("..index..")"
        common.call_context_command("CcoCampaignSettlement",r:cqi(),slot..".Construct("..slot..".PossibleUpgradeList.At("..p.option.."))")
    elseif not cm:build_building_in_slot_in_region(r:name(),p.index,p.key,false,false) then return end
    return function()
        if cm:model():turn_number()~=at or r:owning_faction():name()~=f:name() then return false end
        local queued=construction(r,index)
        local left=dev>0 and prop(r,fp.."DevelopmentPoints") or nil
        if queued==k then log(row("build check",k,treasury-f:treasury(),col(left))) end
        return queued==k and f:treasury()==treasury-p.cost and (dev==0 or left==points-dev)
    end
end
-- EndTurn is a fixed action and never an LLM tool. Observe normal pending actions.
local function root_value(key)
    return optional(function() return common.get_context_value("CcoCampaignRoot","",key) end)
end
-- Tutorials can lock the HUD while NotificationQueue reports ready.
-- Read the same override as the native tour. Never change or clear the lock.
local function turn_locked()
    return optional(function()
        return cm:get_campaign_ui_manager():override("end_turn"):is_locked()
    end)==true
end
local function turn_state()
    local q="NotificationQueueContext."
    if turn_locked() then return "blocked",0,"UI_END_TURN_LOCKED","-" end
    local empty=root_value(q.."IsNotificationListEmpty")
    local n=tonumber(root_value(q.."NotificationsList.Size"))
    local blocking=false
    local count=tonumber(root_value(q.."PendingActionList.Size"))
    if count and count>0 then
        for i=0,math.min(63,count-1) do
            if root_value(q.."PendingActionList.At("..i..").IsBlockingLocalPlayer")==true then blocking=true end
        end
    end
    if root_value("IsCinematicModeEnabled")==true or root_value("IsPlayersTurn")==false then blocking=true end
    local code="blocked"
    if not blocking then
        if empty==true then code="ready";n=0
        elseif empty==false and n and n<=64 and n>0 then
            local all=true
            for i=0,n-1 do
                if root_value(q.."NotificationsList.At("..i..").IsSkippable")~=true then all=false;break end
            end
            if all then code="warn" end
        end
    end
    local msg,key="-","none"
    if empty==false then
        msg=col(root_value(q.."CurrentContext.Title"))
        local t=root_value(q.."CurrentContext.NotificationType")
        if type(t)=="string" and t:match("^[%w_%-]+$") then key=t end
    end
    return code,n or -1,key,msg
end
-- The HUD owns the action. Check the engine's current list, the complete
-- province, and the exact selected region before invoking one enabled entry.
-- Open a collapsed selector by its current edict. The requested choice is
-- invoked at most once. Never click by list position or screen coordinates.
local function enact_edict(f,r,k,old,choice)
    local model=cm:model()
    local turn=model:turn_number()
    local region,side=r:name(),f:name()
    local function current()
        if not cm:model():is_player_turn() or cm:model():turn_number()~=turn or
          cm:model():pending_battle():is_active() or cm:get_local_faction(true):name()~=side or
          r:is_null_interface() or r:name()~=region or r:owning_faction():name()~=side or
          not f:holds_entire_province(r:province_name(),false) then return false end
        return true
    end
    local function offered()
        if not current() or turn_state()=="blocked" or col(r:get_active_edict_key())~=old or
            col(r:get_selected_edict_key())~=choice or k==old or k==choice then return false end
        local n=prop(r,fp.."InitiativeList.Size")
        if type(n)~="number" or n<1 or n>40 then return false end
        for i=0,n-1 do
            if prop(r,fp.."InitiativeList.At("..i..").Key")==k then return true end
        end
        return false
    end
    if not k:match("^[%w_%-]+$") or not offered() then return end
    local function select_town()
        common.call_context_command("CcoCampaignSettlement",r:cqi(),"Select()")
    end
    if prop(r,"IsSelected")~=true then select_town() end
    local clicked,aborted,opened,refreshed=false,false,false,false
    local function usable(btn,id)
        if not btn or btn:Id()~=id or not btn:Visible(true) then return false end
        local state=btn:CurrentState()
        return state=="active" or state=="hover"
    end
    return function()
        if aborted or not current() then aborted=true;return false end
        if clicked then return r:get_selected_edict_key()==k or r:get_active_edict_key()==k end
        if prop(r,"IsSelected")~=true or not offered() then aborted=true;return false end
        local root=core:get_ui_root()
        local btn=find_uicomponent(root,"stack_incentives","clip_parent","stack_background","button_"..k)
        if not btn or btn:Id()~="button_"..k then return false end
        if not btn:Visible(true) then
            local stack=find_uicomponent(root,"stack_incentives")
            if not stack or not stack:Visible(true) then return false end
            local shown=choice~="-" and choice or old
            -- The current choice is a direct child. The other buttons move to
            -- clip_parent/stack_background. Do not mistake a nested row for it.
            if not opened and shown~="-" then
                local id="button_"..shown
                for i=0,stack:ChildCount()-1 do
                    local face=UIComponent(stack:Find(i))
                    if usable(face,id) then
                        opened=true
                        face:SimulateLClick()
                        return false
                    end
                end
            end
            -- Some UI skins keep the drop-down closed. A single refresh of
            -- this same settlement recreates the control without camera zoom.
            if not refreshed then
                refreshed=true
                common.call_context_command("CcoCampaignRoot","","ClearSelection()")
                select_town()
            end
            return false
        end
        if not usable(btn,"button_"..k) then aborted=true;return false end
        clicked=true
        btn:SimulateLClick()
        return false
    end
end
local ending_turn=-1
local function watch_turn()
    core:add_listener("CrownCouncilEndTurn","FactionTurnEnd",true,function(ctx)
        optional(function()
            if ctx:faction():name()==cm:get_local_faction_name(true) then ending_turn=cm:model():turn_number() end
        end)
    end,true)
end
local function enact_turn(target,accepted)
    local code,n,key=turn_state()
    if not accepted or code=="blocked" or target~=code..","..n..","..key then return end
    local before=cm:model():turn_number()
    if ending_turn==before or not cm:model():is_player_turn() then return end
    common.call_context_command("CcoCampaignRoot","","EndTurn()")
    return function()
       return ending_turn==before or cm:model():turn_number()>before or not cm:model():is_player_turn()
    end
end
