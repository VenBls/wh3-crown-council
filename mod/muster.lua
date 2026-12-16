-- A request for quotes opens the own general's native panel; only a separately
-- approved, re-priced order can use a button there. No spawned units or gold.
local muster_report,muster_panel,muster_order
do
    local function component(parent,...)
        if not parent then return end
        local u=find_uicomponent(parent,...)
        if u and u:Visible(true) then return u end
    end
    local function base()
        return component(core:get_ui_root(),"units_panel","main_units_panel")
    end
    local function selection(mf,lord)
        return lord("IsSelected")==true and mf("IsSelected")~=false
    end
    local function panel()
        return component(base(),"recruitment_docker","recruitment_options")
    end
    local function key_of(u)
        local obj=optional(function() return u:GetContextObject("CcoMainUnitRecord") end)
        local key=optional(function() return obj:Call("Key") end)
        if type(key)=="string" and key:match("^[%w_%-]+$") and #key<=165 then return key end
    end
    local function text_of(u)
        if not u then return end
        local s=optional(function() return u:GetStateText() end)
        if type(s)=="string" and #s>0 then return s end
    end
    local function number_of(u)
        local s=text_of(u)
        if s and s:match("^%d+$") and #s<=8 then return tonumber(s) end
    end
    local unknown_mode
    local function queue(beasts)
        local list=component(base(),"units")
        if not list then return end
        local waiting={}
        local size=list:ChildCount()
        if size>120 then return end
        for i=0,size-1 do
           local item=UIComponent(list:Find(i))
           if item:Visible(true) and item:Id():match("^QueuedLandUnit ") then
              local card=component(item,"card_image_holder")
              local turns=component(card,"campaign","Turns")
              local key=card and key_of(card)
              local mode=turns and turns:CurrentState()
              if beasts and mode=="queued_horde" then mode="queued_local" end
              if not key or not number_of(turns) or (mode~="queued_local" and mode~="queued_global") then
                 if beasts and not unknown_mode then
                     log(row("camp queue",col(mode),col(key),col(number_of(turns))))
                     unknown_mode=true
                 end
                 return
              end
              waiting[#waiting+1]={key=key,turns=number_of(turns),kind=mode=="queued_local" and "local" or "global",item=item}
           end
        end
        return waiting
    end
    local function panel_for(f,force,cqi)
        if not force or not cqi or not force_owner(f,force,cqi) then return end
        local mf,lord=force_access(force,cqi)
        if not mf or not selection(mf,lord) or not base() then return end
        if mf("IsHorde")==true and not mf("CQI") then return end
        return mf,lord
    end
    local function list_data(pool,beasts)
        local where=pool:Id()
        local mode=pool:CurrentState()
        if not ((where=="local1" and mode=="local") or (where=="global" and mode=="global")) then return end
        local cap=component(pool,"recruitment_cap","capacity_listview")
        local list=component(pool,"unit_list","listview","list_clip","list_box")
        if not cap or not list or cap:ChildCount()>40 or list:ChildCount()>220 then return end
        local slots=0
        for i=0,cap:ChildCount()-1 do
           local u=UIComponent(cap:Find(i))
           if u:Visible(true) then
               local id,state=u:Id(),u:CurrentState()
               if id=="global_available_slot" and (state=="available" or
                   (beasts and mode=="local" and state=="military_force")) then
                   slots=slots+1
               end
           end
        end
        return mode,slots,list
    end
    local function query(card,horde)
        local state=card:CurrentState()
        if not card:Visible(true) or (state~="active" and state~="hover") then return end
        local key=key_of(card)
        if not key or key.."_recruitable"~=card:Id() then return end
        local turns=number_of(component(card,"unit_icon","Turns"))
        local cost=number_of(component(card,"external_holder","RecruitmentCost","Cost"))
        local upkeep=number_of(component(card,"external_holder","UpkeepCost","Upkeep"))
        -- On the retail Beastmen local panel, fees are hidden. Cost and
        -- BaseCost are MP prices there, not the amount of favour due.
        -- Match both against an independently verified, zero-cost campaign
        -- row from this install. Never treat a missing label alone as zero.
        local free=false
        if horde and key:match("_bst_") and (not cost or cost==0) and (not upkeep or upkeep==0) then
           local info=optional(function() return card:GetContextObject("CcoMainUnitRecord") end)
           local function field(k) return optional(function() return info:Call(k) end) end
           local base_cost,charge,maintain=field("BaseCost"),field("Cost"),field("Upkeep")
           local checked=free_beasts[key]
           free=checked~=nil and base_cost==checked and charge==checked and maintain==0
           if free then cost=0;upkeep=0 end
        end
        if not cost or (cost<1 and not free) or not turns or turns<1 or turns>50 or not upkeep then return end
        return {key=key,turns=turns,cost=cost,upkeep=upkeep,item=card,free=free}
    end
    local function rates(f,force,cqi,lines,wanted)
        local mf=panel_for(f,force,cqi)
        local window=panel()
        local active=component(window,"recruitment_listbox","recruitment_pool_list","list_clip","list_box")
        if not mf or not active then return end
        local beasts=mf("IsHorde")==true and optional(function() return f:culture() end)=="wh_dlc03_bst_beastmen"
        local waiting=queue(beasts)
        if not waiting then return end
        local count=mf("UnitCount") or mf("UnitList.Size")
        if not count then
            local ch=force_owner(f,force,cqi)
            if ch then count=ch:military_force():unit_list():num_items() end
        end
        if type(count)~="number" or count<1 or count+#waiting>20 then return end
        if lines then
            lines[#lines+1]=row("PANEL",force,cqi,#waiting)
            for j,v in ipairs(waiting) do lines[#lines+1]=row("PENDING",force,j,v.key,v.kind,v.turns) end
        end
        if count+#waiting>=20 then return end
        local hit
        for i=0,math.min(12,active:ChildCount()-1) do
            local pool=UIComponent(active:Find(i))
            if pool:Visible(true) then
                local mode,slots,list=list_data(pool,beasts)
                if mode and slots>0 then
                    for j=0,list:ChildCount()-1 do
                        local unit=query(UIComponent(list:Find(j)),beasts and mode=="local")
                        if unit then
                            if lines then
                                lines[#lines+1]=row("RATE",force,mode,unit.key,unit.cost,unit.upkeep,unit.turns,slots)..(unit.free and "\t1" or "")
                            elseif wanted and wanted.mode==mode and unit.key==wanted.key and wanted.cost==unit.cost and wanted.upkeep==unit.upkeep
                                and wanted.turns==unit.turns and wanted.queued==#waiting and wanted.slots==slots then
                                if hit then return end
                                hit=unit
                            end
                        end
                    end
                end
            end
        end
        return hit,waiting
    end
    local remembered
    muster_report=function(f,lines)
        if not base() then remembered=nil;return end
        local list=f:military_force_list(true)
        for i=0,list:num_items()-1 do
           local army=list:item_at(i)
           if army:has_general() and not army:is_armed_citizenry() then
              local force,cqi=army:command_queue_index(),army:general_character():command_queue_index()
              local mf,lord=force_access(force,cqi)
              if mf and selection(mf,lord) then
                  if panel() then
                     local before=#lines
                     rates(f,force,cqi,lines)
                     if remembered~=#lines-before then
                         log(row("recruit panel",force,cqi,#lines-before,col(mf("PendingRecruitmentUnitList.Size")),col(mf("UnitCount")),col(mf("PendingRecruitmentUnitList.At(0).First.Key")),col(mf("PendingRecruitmentUnitList.At(0).Second.Key"))))
                         remembered=#lines-before
                     end
                  end
                  return
              end
           end
        end
    end
    local function open_button()
        local ui=component(core:get_ui_root(),"hud_campaign","hud_center_docker","hud_center","small_bar","button_subpanel_parent","button_subpanel","button_group_army","button_recruitment")
        if ui and (ui:CurrentState()=="active" or ui:CurrentState()=="hover") then return ui end
    end
    muster_panel=function(f,encoded,read_only)
        if turn_state()=="blocked" or cm:model():pending_battle():is_active() then return end
        local one,two=encoded:match("^(%d+),(%d+)$")
        local force,cqi=tonumber(one),tonumber(two)
        if not force or not cqi or not force_owner(f,force,cqi) then return end
        local mf,lord=force_access(force,cqi)
        if not mf then return end
        if read_only then
            if not selection(mf,lord) or not panel() then return end
            return function()
                return panel_for(f,force,cqi) and panel()~=nil
            end
        end
        if not selection(mf,lord) then
           if panel() then return end
           common.call_context_command("CcoCampaignCharacter",cqi,"Select(false)")
        end
        local clicked,switched=false,false
        return function()
            if not cm:model():is_player_turn() or cm:model():pending_battle():is_active() or not panel_for(f,force,cqi) then return false end
            if panel() then return true end
            if clicked or turn_state()=="blocked" then return false end
            -- Selecting an encamped lord can open his construction tab.
            -- Switch the tab of this same, verified selection only once.
            if mf("IsHorde")==true and component(base(),"horde_building_frame") then
                local tab=component(base(),"tabgroup","tab_army")
                if tab and not switched and (tab:CurrentState()=="active" or tab:CurrentState()=="hover") then
                    switched=true
                    tab:SimulateLClick()
                    return false
                end
            end
            local button=open_button()
            if not button then return false end
            clicked=true
            button:SimulateLClick()
            return false
        end
    end
    local function same(a,b)
        return a and b and a.key==b.key and a.kind==b.kind and a.turns==b.turns
    end
    -- Retail 9.0 uses a distinct state for queued herd units. The model
    -- also exposes a per-force list of unit keys after the panel closes.
    -- Confirm only an exact multiset delta on the original army and lord.
    local function model_items(f,force,cqi)
        return optional(function()
           local ch=force_owner(f,force,cqi)
           if not ch then return end
           local army=ch:military_force()
           if army:is_null_interface() or army:command_queue_index()~=force then return end
           local n=army:recruitment_item_count()
           local mf=force_access(force,cqi)
           if type(n)~="number" or n<0 or n>20 or not mf or mf("PendingRecruitmentUnitList.Size")~=n then return end
           local keys=n==0 and {} or army:recruitment_items()
           if type(keys)~="table" or #keys~=n then return end
           local items={}
           for i=1,n do
               if type(keys[i])~="string" or not keys[i]:match("^[%w_%-]+$") then return end
               items[i]=keys[i]
           end
           table.sort(items)
           return items
        end)
    end
    local function expected_keys(f,force,cqi,prior,key)
        local keys=model_items(f,force,cqi)
        if not keys or #keys~=#prior then return end
        local sorted={}
        for i,old in ipairs(prior) do sorted[i]=old.key end
        table.sort(sorted)
        if table.concat(sorted,",")~=table.concat(keys,",") then return end
        keys[#keys+1]=key;table.sort(keys)
        return table.concat(keys,",")
    end
    muster_order=function(f,encoded)
        if turn_state()=="blocked" or cm:model():pending_battle():is_active() then return end
        local a,b,mode,key,price,pay,duration,n,capacity=encoded:match("^(%d+),(%d+),(%a+),([%w_%-]+),(%d+),(%d+),(%d+),(%d+),(%d+)$")
        if not a or not b or (mode~="local" and mode~="global") then return end
        local force,cqi,balance=tonumber(a),tonumber(b),f:treasury()
        local wanted={mode=mode,key=key,cost=tonumber(price),upkeep=tonumber(pay),turns=tonumber(duration),queued=tonumber(n),slots=tonumber(capacity)}
        local unit,prior=rates(f,force,cqi,nil,wanted)
        if not unit or unit.cost>balance then return end
        local expected=expected_keys(f,force,cqi,prior,key)
        refresh_force(force)
        unit.item:SimulateLClick()
        return function()
           refresh_force(force)
           if f:treasury()~=balance-unit.cost then return false end
           local current=panel_for(f,force,cqi)
           local new=current and queue(unit.free) or nil
           if not new and expected then
              local keys=model_items(f,force,cqi)
              if keys and table.concat(keys,",")==expected then return true,"queue-by-force" end
           end
           if not new or #new~=#prior+1 then return false end
           -- Queue order may change between local and global enlistments.
           local seen={}
           for _,old in ipairs(prior) do
              local matched
              for j,t in ipairs(new) do
                 if not seen[j] and same(t,old) then seen[j]=true;matched=true;break end
              end
              if not matched then return false end
           end
           for j,t in ipairs(new) do
              if not seen[j] then return t.key==key and t.kind==mode and t.turns==wanted.turns end
           end
           return false
        end
    end
end
