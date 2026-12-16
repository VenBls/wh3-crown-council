-- Single-player campaign engagements. No fog overrides or changes to movement points.
local watch_encounters,report_war,report_occupation,choose_battle,occupy_site,report_notice,accept_notice,choose_ruling,issue_march
local last_site
do
local engagement, encounter_no=nil,0
local dispatches={}
local theatre_key="crown_council_engagement_v1"
local function battle_control(op)
    local panel=find_uicomponent(core:get_ui_root(),"popup_pre_battle")
    if not panel or not panel:Visible(true) then return end
    local chosen
    for _,set in ipairs({"button_set_attack","button_set_siege"}) do
        local b=find_uicomponent(panel,set,op=="resolve" and "button_autoresolve" or "button_attack")
        if b and b:Visible(true) then
            local s=b:CurrentState()
            if engagement and engagement[op]~=s then
                log("battle control "..set.." "..op.." "..tostring(s))
                engagement[op]=s
            end
            if chosen then return end
            if s=="active" or s=="hover" or s=="selected" then chosen=b end
        end
    end
    return chosen
end
local function encounter_line(e,stage,allow_auto,allow_manual)
    return row("WAR",e.id,e.turn,e.side,e.attacker,e.defender,e.attack_force,e.defend_force,e.kind,
        stage,bit(allow_auto),bit(allow_manual),col(e.mode),col(e.result),col(e.losses),col(e.opposing),col(e.region))
end
local function side_data(side,faction)
    local n=cm["pending_battle_cache_num_"..side.."s"](cm)
    local member=false
    local key,force="-","-"
    for i=1,n do
        local _,army,owner=cm["pending_battle_cache_get_"..side](cm,i)
        if owner==faction then member=true end
        if i==1 then key=col(owner);force=col(army) end
    end
    return member,key,force
end
local function begin_encounter()
    local name=cm:get_local_faction_name(true)
    local pb=cm:model():pending_battle()
    if not pb:is_active() or pb:has_been_fought() then return end
    local a,ak,af=side_data("attacker",name)
    local d,dk,df=side_data("defender",name)
    if a==d then return end
    if engagement and engagement.attack_force==af and engagement.defend_force==df then return end
    encounter_no=encounter_no+1
    local id=session.."-"..encounter_no
    last_site=nil
    local turn=cm:model():turn_number()
    engagement={id=id,turn=turn,attacker=ak,defender=dk,side=a and "attack" or "defend",attack_force=af,defend_force=df,kind=col(pb:battle_type())}
    engagement.settlement=optional(function() return pb:has_contested_garrison() end)
    engagement.region=optional(function() if pb:has_contested_garrison() then return pb:contested_garrison():region():name() end end)
    if (a and ak or dk)==name then
        local e=engagement
        e.culture=optional(function() return cm:get_local_faction(true):culture() end)
        e.enemy_culture=optional(function() return cm:get_faction(a and dk or ak):culture() end)
        e.map=optional(function() return cm:model():campaign_name_key() end)
        e.commander=optional(function()
            local list=cm:get_local_faction(true):military_force_list(true)
            for i=0,list:num_items()-1 do
                local mf=list:item_at(i)
                if not mf:is_null_interface() and col(mf:command_queue_index())==(a and af or df) then
                    return mf:general_character():character_subtype_key()
                end
            end
        end)
    end
    core:svr_save_string(theatre_key,row(id,turn,name,ak,dk))
    log("engagement "..id.." "..ak.." "..dk.." "..af.." "..df)
end
local function collect_results(e,pb)
    if pb:has_been_fought() then
        e.mode=pb:is_auto_resolved() and "auto" or "real"
        local winner=pb:attacker_won() and "attack" or (pb:defender_won() and "defend" or nil)
        e.result=pb:is_draw() and "draw" or (winner and (winner==e.side and "win" or "loss") or nil)
        local al=optional(function() return pb:attacker_casulaties() end)
        local dl=optional(function() return pb:defender_casulaties() end)
        if e.side=="attack" then e.losses=al;e.opposing=dl else e.losses=dl;e.opposing=al end
        if e.region and e.side=="attack" and e.result=="win" then last_site=e end
    elseif not e.mode then
        e.mode="none"
    end
end
local function close_encounter()
    local e=engagement
    if not e then return end
    collect_results(e,cm:model():pending_battle())
    local line=encounter_line(e,"closed",false,false)
    dispatches[#dispatches+1]=line
    if #dispatches>20 then table.remove(dispatches,1) end
    log(line)
    engagement=nil
    core:svr_save_string(theatre_key,"-")
end

local function clickable(button)
    if not button or not button:Visible(true) then return false end
    local state=button:CurrentState()
    return state=="active" or state=="hover" or state=="selected"
end

-- Occupation is a separate, mandatory campaign decision in some builds.
-- Offer only a single, ordinary occupy action with the actual visible label.
local function occupation_panel()
    local root=core:get_ui_root()
    local e=last_site or engagement
    if not e or not e.region or e.side~="attack" then return end
    local group=find_uicomponent(root,"settlement_captured","button_parent")
    if not group or not group:Visible(true) then
        group=find_uicomponent(root,"popup_battle_results","button_set_settlement_captured")
        if not group or not group:Visible(true) then return end
        local accept=find_uicomponent(group,"button_accept")
        if e.result=="win" and not e.reviewed and not e.applied and group:ChildCount()==1 and clickable(accept) then
            return {event=e,button=accept,key="review"}
        end
        return {event=e}
    end
    local count=0
    local found,key
    for i=0,math.min(31,group:ChildCount()-1) do
        local item=UIComponent(group:Find(i))
        if item:Visible(true) then
            local id=item:Id()
            local btn=find_uicomponent(item,"option_button")
            local ctx=optional(function() return item:GetContextObject("CcoCultureSettlementOccupationOptionRecord") end)
            local title=col(optional(function() return find_uicomponent(btn,"dy_option"):GetStateText() end))
            local name=col(optional(function() return ctx:Call("OccupationName") end))
            if not e.site_checked then log(row("occupation",col(id),title,name,bit(clickable(btn)))) end
            if clickable(btn) and id:match("^%d+$") and #id<=12 and (title=="占领" or title=="Occupy" or title=="-" and (name=="占领" or name=="Occupy")) then
                count=count+1;found=btn;key=id
            end
        end
    end
    if group:ChildCount()>0 then e.site_checked=true end
    if count~=1 or e.applied or e.result~="win" then found=nil;key=nil end
    return {event=e,button=found,key=key}
end
report_occupation=function(lines)
    local panel=optional(occupation_panel)
    if not panel then return false end
    lines[#lines+1]=row("OCC",panel.event.id,panel.event.region,col(panel.key))
    return true
end
occupy_site=function(op,target)
    local panel=occupation_panel()
    if not panel or not panel.button or not panel.key then return end
    local e=panel.event
    if target~=e.id..","..e.region..","..panel.key then return end
    if op=="cityResult" and panel.key=="review" then
        e.reviewed=true
        panel.button:SimulateLClick()
        return function()
            local group=find_uicomponent(core:get_ui_root(),"settlement_captured","button_parent")
            return group and group:Visible(true) and (last_site or engagement)==e
        end
    end
    if op~="occupy" or panel.key=="review" then return end
    e.applied=true
    panel.button:SimulateLClick()
    return function()
        local r=cm:get_region(e.region)
        return r and not r:is_null_interface() and not r:is_abandoned() and r:owning_faction():name()==cm:get_local_faction_name(true)
    end
end

-- This is deliberately restricted to the native results panel's captive options.
-- No command from the desktop can name a UI path, callback, or arbitrary component.
local function post_buttons(e,lines,desired)
    local group=find_uicomponent(core:get_ui_root(),"popup_battle_results","button_set_win")
    if not group or not group:Visible(true) then return end
    local found
    for i=0,math.min(15,group:ChildCount()-1) do
        local b=UIComponent(group:Find(i))
        local id=b:Id()
        if type(id)=="string" and #id<=150 and (id:match("^releasewh[%w_]+$") or id:match("^enslavewh[%w_]+$") or id:match("^killwh[%w_]+$")
            or id=="button_captive_option_release" or id=="button_captive_option_kill" or id=="button_captive_option_enslave") and clickable(b) then
            local tooltip=col(optional(function() return b:GetTooltipText() end))
            local title=col(optional(function() return b:GetStateText() end))
            if not e.inspected then log("result item "..id.." "..title.." "..tooltip) end
            if lines then lines[#lines+1]=row("AFTER",e.id,id,title,tooltip,col(e.culture),col(e.enemy_culture),yn(e.settlement),col(e.map),col(e.commander)) end
            if desired==id then
                if found then return end
                found=b
            end
        end
    end
    if group:ChildCount()>0 and lines then e.inspected=true end
    return found
end
local panel_event=0
watch_encounters=function()
    for _,kind in ipairs({"PanelOpenedCampaign","PanelClosedCampaign"}) do
        local event=kind
        core:add_listener("Crown"..event,event,true,safe(function(ctx)
            local name=col(ctx.string)
            if name=="events" then panel_event=panel_event+1 end
            if name=="events" or name=="popup_pre_battle" then log(event.." "..name) end
        end),true)
    end
    core:add_listener("CrownPending","ScriptEventPendingBattle",true,safe(begin_encounter),true)
    core:add_listener("CrownBattlePanel","ScriptEventPreBattlePanelOpened",true,safe(begin_encounter),true)
    core:add_listener("CrownClosed","BattleCompleted",true,safe(close_encounter),true)
    core:svr_save_string(theatre_key,"-")
end

report_war=function(lines)
    for _,message in ipairs(dispatches) do lines[#lines+1]=message end
    local pb=optional(function() return cm:model():pending_battle() end)
    if not pb then return false end
    if not engagement and pb:is_active() and not pb:has_been_fought() then optional(begin_encounter) end
    local e=engagement
    if e and (pb:has_been_fought() or optional(function()
        local panel=find_uicomponent(core:get_ui_root(),"popup_battle_results")
        return panel and panel:Visible(true)
    end)) then
        if pb:has_been_fought() then collect_results(e,pb) end
        lines[#lines+1]=encounter_line(e,"post",false,false)
        if not e.prize then optional(function() post_buttons(e,lines) end) end
        return true
    end
    if not pb:is_active() then return false end
    if e then
        local auto=not e.submitted and optional(function() return battle_control("resolve") end)
        local manual=not e.submitted and optional(function() return battle_control("fight") end)
        lines[#lines+1]=encounter_line(e,"pending",not not auto,not not manual)
    end
    return true
end

-- Choice is specific to a battle, never a generic click or a forced result.
choose_battle=function(op,target)
    local e=engagement
    if not e then return end
    local pb=cm:model():pending_battle()
    if op=="prize" then
        local id,key=target:match("^(%d+%-%d+%-%d+),([%w_]+)$")
        if e.id~=id or e.prize or not pb:has_been_fought() then return end
        local b=post_buttons(e,nil,key)
        if not b then return end
        e.prize=key
        log("after "..id.." "..key)
        b:SimulateLClick()
        return function() return e~=engagement end
    end
    if e.id~=target or e.submitted then return end
    if not pb:is_active() or pb:has_been_fought() then return end
    local b=battle_control(op)
    if not b then return end
    e.submitted=op
    log("choice "..target.." "..op)
    b:SimulateLClick()
    return function()
        return e.mode==(op=="resolve" and "auto" or "real")
    end
end

-- A native dilemma has its own mandatory player decision. It cannot be
-- dismissed through ordinary notices, even under a delegation.
local open_notice,notice_number,notice_error=nil,0,nil
-- Some faction tutorials lock the whole UI without setting any blocking
-- notification. Only the documented single dismiss button is actionable.
local function tutorial_notice(root)
    local parent=find_uicomponent(root,"text_pointer_parent")
    if not parent or not parent:Visible(true) then return end
    local tip=find_uicomponent(parent,"text_pointer_tp_patrons_of_ulthuan")
    if tip and tip:Visible(true) then
        local text=optional(function() return find_uicomponent(tip,"text"):GetStateText() end)
        if not text or text=="" then
            text=optional(function() return common.get_localised_string("ui_text_replacements_localised_text_wh3_dlc27_text_pointer_hef_patrons_of_ulthuan_text_pointer") end)
        end
        local close=find_uicomponent(tip,"button_close")
        return {kind="tutorial",title="诸国度恩主",text=col(text),button=clickable(close) and close or nil,code="patrons_of_ulthuan"}
    end
    for i=0,math.min(parent:ChildCount()-1,31) do
        local u=UIComponent(parent:Find(i))
        if u and u:Visible(true) and u:Id():match("^text_pointer_") and clickable(find_uicomponent(u,"button_close")) then
            local text=optional(function() return find_uicomponent(u,"text"):GetStateText() end)
            return {kind="tutorial",title="游戏教学",text=col(text),code=u:Id()}
        end
    end
end
local function notice_panel()
    local root=core:get_ui_root()
    local tip=optional(function() return tutorial_notice(root) end)
    if tip then return tip end
    local panel=find_uicomponent(root,"events")
    if not panel or not panel:Visible(true) then panel=find_uicomponent(root,"panel_manager","events") end
    if panel and panel:Visible(true) then
        local yes=find_uicomponent(panel,"button_set","accept_holder","button_accept")
        local choice=find_uicomponent(panel,"button_set","accept_decline")
        local completed=find_uicomponent(panel,"event_layouts","mission_active","mission_complete","footer","button_accept")
        if clickable(completed) then yes=completed end
        local function context(name)
            return optional(function() return panel:GetContextObject(name) end) or optional(function() return yes:GetContextObject(name) end)
        end
        local ctx,opened=context("CcoCampaignEventFeedMessageDetails"),context("CcoCampaignEventFeedOpenEvent")
        local function value(expr)
            local v=optional(function() return ctx:Call(expr) end)
            if v==nil then v=optional(function() return opened:Call("EventContext."..expr) end) end
            return v
        end
        local label=col(value("Title"))
        local detail=col(value("PrimaryDetail"))
        if detail=="-" then detail=col(value("SecondaryDetail")) end
        local layout=col(value("Layout"))
        local response=value("RequiresResponse")
        if layout=="dilemma" and response==true then
            local ok,option=pcall(crown_choices,panel,value,label,detail,panel_event,clickable)
            if ok and option then return option end
            if not ok and notice_error~=tostring(option) then notice_error=tostring(option);log("dilemma "..notice_error) end
        end
        local can=label~="-" and response==false and clickable(yes) and not (choice and choice:Visible(true)) and layout~="dilemma"
        return {kind="event",title=label,text=detail,button=can and yes or nil,code=row(layout,bit(response),bit(clickable(yes)),panel_event)}
    end
    local advice=find_uicomponent(root,"advice_interface","button_close")
    if clickable(advice) then
        local text=optional(function()
            return find_uicomponent(root,"advice_interface","text_parent","advice_text_panel","textview","text"):GetStateText()
        end)
        if not text or text=="" then
            text=optional(function() return find_uicomponent(root,"advice_interface","text_parent","dy_text"):GetStateText() end)
        end
        return {kind="advice",title="-",text=col(text),button=advice}
    end
    if turn_locked() then
        return {kind="tutorial",title="游戏暂时锁定了回合",text="请在游戏中完成教学或当前引导，解锁后可继续议政。",code="end_turn_locked"}
    end
end
local function notice_tag(info)
    return row(info.kind,info.title,info.text,info.code or "-")
end
report_notice=function(lines)
    local ok,info=pcall(notice_panel)
    if not ok then
        if notice_error~=tostring(info) then notice_error=tostring(info);log("notice error "..notice_error) end
        info=nil
    end
    if not info then open_notice=nil;crown_receipts(lines);return false end
    local tag=notice_tag(info)
    if not open_notice or tag~=open_notice.tag then
        notice_number=notice_number+1
        open_notice={tag=tag,id=session.."-n-"..notice_number,turn=cm:model():turn_number()}
        log("notice "..info.kind.." "..info.title.." "..bit(not not info.button).." "..(info.kind=="dilemma" and info.case or info.code or "-"))
    end
    lines[#lines+1]=row("NOTICE",open_notice.id,info.kind,info.title,info.text,bit(not not info.button and not open_notice.sent))
    crown_receipts(lines,open_notice,info)
    return true
end
choose_ruling=function(target)
    local n=open_notice
    if not n or n.sent or n.turn~=cm:model():turn_number() then return end
    local info=optional(notice_panel)
    if not info or notice_tag(info)~=n.tag then return end
    return crown_ruling(n,info,target)
end
accept_notice=function(target)
    local n=open_notice
    if not n or n.sent or target~=n.id then return end
    local info=optional(notice_panel)
    if not info or not info.button or notice_tag(info)~=n.tag then return end
    n.sent=true
    info.button:SimulateLClick()
    return function() return n~=open_notice end
end

issue_march=function(f,op,target)
    if not cm:model():is_player_turn() or cm:model():pending_battle():is_active() or turn_state()=="blocked" then return end
    local values={}
    for item in target:gmatch("[^,]+") do values[#values+1]=item end
    if #values~=(op=="assault" and 9 or (op=="siege" and 8 or 6)) or table.concat(values,",")~=target then return end
    local own=f:military_force_list(true)
    local actor
    for i=0,own:num_items()-1 do
        local mf=own:item_at(i)
        if tostring(mf:command_queue_index())==values[1] and mf:has_general() and not mf:is_armed_citizenry() then
            actor=mf:general_character()
        end
    end
    if not actor or actor:faction():name()~=f:name() or tostring(actor:command_queue_index())~=values[2]
        or actor:action_points_remaining_percent()<=0 then return end
    local x,y=actor:logical_position_x(),actor:logical_position_y()
    if x~=tonumber(values[3]) or y~=tonumber(values[4]) then return end
    local lookup=cm:char_lookup_str(actor:command_queue_index())
    if op=="siege" then
        local mark
        for _,town in ipairs(hostile_settlements(f) or {}) do
            if town.key==values[5] and town.owner==values[6] and town.x==tonumber(values[7]) and town.y==tonumber(values[8]) then mark=town end
        end
        if not mark or actor:is_besieging() then return end
        cm.game_interface:attack_region(lookup,mark.key)
    elseif op=="assault" then
        local mark
        for _,e in ipairs(visible_enemies(f)) do
            if tostring(e.key)==values[5] and tostring(e.character)==values[6] and e.side==values[7]
               and e[1]==tonumber(values[8]) and e[2]==tonumber(values[9]) then mark=e end
        end
        if not mark then return end
        -- campaign_manager:attack also enables movement. Use the underlying order directly.
        cm.game_interface:attack(lookup,cm:char_lookup_str(mark.character),false,false)
    else
        local tx,ty=tonumber(values[5]),tonumber(values[6])
        if not tx or not ty or tx<1 or ty<1 or tx>4096 or ty>4096 or tx%1~=0 or ty%1~=0 or (tx==x and ty==y) then return end
        cm.game_interface:move_to(lookup,tx,ty)
    end
    return function()
        if op=="assault" and engagement and engagement.attack_force==values[1] and engagement.defend_force==values[5] then return true end
        if op=="siege" and engagement and engagement.attack_force==values[1] and engagement.region==values[5] then return true end
        return not actor:is_null_interface() and (actor:logical_position_x()~=x or actor:logical_position_y()~=y)
    end
end
end
