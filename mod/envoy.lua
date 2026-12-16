-- Incoming diplomacy is possible during another faction's turn. An open
-- window is only a visit. Only native treaty events can attest to an outcome.
local watch_envoy,report_envoy,reply_envoy
do
    local current,opening,serial,receipt=nil,false,0,0
    local records={}
    local waiting
    local signals={
        {"non_aggression_pact","nap"},{"trade_agreement","trade"},
        {"military_alliance","military"},{"defensive_alliance","defensive"},
        {"vassalage","vassal"},{"peace_treaty","peace"}
    }
    local function treaty(ctx,positive)
        local us=cm:get_local_faction(true):name()
        local source=ctx:proposer():name()
        local target=ctx:recipient():name()
        if source==target or (us~=source and us~=target) then return end
        local other=source==us and target or source
        local turn=cm:model():turn_number()
        for _,pair in ipairs(signals) do
            local method=(positive and "is_" or "was_")..pair[1]
            if optional(function() return ctx[method](ctx) end)==true then
                receipt=receipt+1
                local value=row("TREATY",session.."-d-"..receipt,turn,other,pair[2],positive and "agreed" or "ended",source==us and "out" or "in")
                if waiting and positive and pair[2]=="nap" and other==waiting.party and turn==waiting.turn and source==other and seq-waiting.at<=10 then
                    waiting.agreed=true
                    value=value.."\t"..waiting.id
                end
                records[#records+1]=value
                if #records>32 then table.remove(records,1) end
                log(value)
            end
        end
    end
    local function visible(obj) return obj and obj:Visible(true) end
    local function get(obj,key)
        if not obj then return end
        local item=find_uicomponent(obj,key)
        if visible(item) then return item end
    end
    local function text_of(obj)
        if not visible(obj) then return "-" end
        return col(optional(function() return obj:GetStateText() end))
    end
    local function faction_of(obj)
        if not obj then return end
        local key=optional(function()
            return obj:GetContextObject("CcoCampaignFaction"):Call("FactionRecordContext.Key")
        end)
        if type(key)=="string" and #key>2 and #key<=120 and key:match("^[%w_]+$") then return key end
    end
    local function tidy(s)
        return (col(s):gsub("%[%[.-%]%]",""):gsub("^%s+",""):gsub("%s+$",""))
    end
    local function identify(key,title)
        if title=="-" or title=="" then return end
        local f=cm:get_local_faction(true)
        local known=f:factions_met()
        local candidate
        for i=0,known:num_items()-1 do
            local other=known:item_at(i)
            if not other:is_dead() and other:name()~=f:name() then
                local k=other:name()
                local localised=optional(function()return common.get_localised_string("factions_screen_name_"..k)end)
                if tidy(localised)==title or tidy(faction_value(other,"Name"))==title then
                    if candidate then return end
                    candidate=k
                end
            end
        end
        if candidate and (not key or key==candidate) then return candidate end
    end
    local function items(wrap)
        if not visible(wrap) then return "-" end
        local clip=get(wrap,"list_clip")
        local box=clip and get(clip,"list_box")
        if not box then return "-" end
        local n=box:ChildCount()
        if type(n)~="number" or n>12 then return "unknown" end
        local list,strict={},false
        for i=0,n-1 do
            local u=UIComponent(box:Find(i))
            if visible(u) then
                local id=u:Id()
                if type(id)~="string" or not id:match("^[%w_]+$") or #id>90 then id="unknown" end
                if id=="diplomatic_option_payment" then
                    local amount=tidy(text_of(get(get(u,"diplomacy_button"),"amount"))):gsub(",","")
                    if amount:match("^%d+$") and #amount<=9 then id=id.."_"..amount end
                end
                list[#list+1]=id
                if n==1 and id=="diplomatic_option_nonaggression_pact" then
                    local label=tidy(text_of(get(get(u,"diplomacy_button"),"button_tx")))
                    strict=label=="互不侵犯协议" or label=="Non-Aggression Pact" or label=="Non-aggression Pact"
                end
            end
        end
        if #list==0 then return "empty" end
        return table.concat(list,","),strict
    end
    local function ready(button)
        if not visible(button) then return false end
        local state=button:CurrentState()
        return state=="active" or state=="hover"
    end
    local function detail(root)
        local side=get(root,"faction_right_status_panel")
        local label=get(side,"dy_name")
        local holder=get(side,"faction_holder")
        local name=tidy(text_of(get(holder,"faction_title")))
        local leader=tidy(text_of(label))
        local raw=faction_of(side) or faction_of(label) or faction_of(holder)
        local who=optional(function() return identify(raw,name) end)
        local box=get(root,"offers_panel")
        local offers=get(box,"offers_list_panel")
        local me,own=items(get(offers,"your_offers_list"))
        local them,theirs=items(get(offers,"their_offers_list"))
        local actions=get(offers,"button_set2")
        local yes,no=get(actions,"button_accept"),get(actions,"button_cancel")
        local ok=who and leader~="-" and leader~="" and own and theirs and ready(yes) and ready(no)
        local card=row(col(who),col(name),me,them,bit(actions~=nil),col(leader),ok and "nap" or "-")
        return card,who,ok and yes or nil,ok and no or nil
    end
    local replies={}
    local function on_close()
        if waiting and waiting.reject and waiting.clicked and not waiting.agreed then
            local r=waiting
            r.refused=true
            replies[#replies+1]=row("DECLINED",r.id,r.turn,r.party,"nap")
            if #replies>8 then table.remove(replies,1) end
        end
        opening=false
        current=nil
    end
    -- The command contains no button key, amount or other unchecked data.
    -- Both the original quote and a fresh inspection must prove an exact
    -- two-sided pact with no additional entries. Only the chair can reply.
    reply_envoy=function(target,accept)
        if not opening or not current or current.sent or cm:model():is_player_turn() then return end
        local root=get(core:get_ui_root(),"diplomacy_dropdown")
        if not root then return end
        local record,who,yes,no=detail(root)
        if not who or not yes or not no or current.card~=record or current.count<2 or target~=current.id..","..who..",nap" then return end
        if get(core:get_ui_root(),"dialogue_box") or get(core:get_ui_root(),"popup_pre_battle") then return end
        current.sent=true
        local proof={id=current.id,party=who,turn=cm:model():turn_number(),reject=not accept,at=seq}
        waiting=proof
        if accept then yes:SimulateLClick() else no:SimulateLClick() end
        return function()
            if accept then return proof.agreed==true end
            return proof.refused==true and not proof.agreed
        end
    end
    watch_envoy=function()
        core:add_listener("CrownPositiveTerms","PositiveDiplomaticEvent",true,safe(function(ctx) treaty(ctx,true) end),true)
        core:add_listener("CrownNegativeTerms","NegativeDiplomaticEvent",true,safe(function(ctx) treaty(ctx,false) end),true)
        core:add_listener("CrownVisitStart","PanelOpenedCampaign",function(ctx) return ctx.string=="diplomacy_dropdown" end,
            safe(function() opening=true;current=nil end),true)
        core:add_listener("CrownVisitDone","PanelClosedCampaign",function(ctx) return ctx.string=="diplomacy_dropdown" end,
            safe(on_close),true)
        core:add_listener("CrownVisitAnswer","ComponentLClickUp",function(ctx)
            return not not (current and waiting and waiting.id==current.id and waiting.reject and ctx.string=="button_cancel")
        end,safe(function()
            if current and waiting and opening and seq-waiting.at<=2 then waiting.clicked=true end
        end),true)
    end
    report_envoy=function(lines,active,contested)
        for _,item in ipairs(records) do lines[#lines+1]=item end
        for _,v in ipairs(replies) do lines[#lines+1]=v end
        if waiting and seq-waiting.at>10 then waiting=nil end
        if active or contested then current=nil;return false end
        local root=get(core:get_ui_root(),"diplomacy_dropdown")
        if not root then current=nil;return false end
        if not opening and not optional(function() return cm:get_campaign_ui_manager():is_panel_open("diplomacy_dropdown") end) then return false end
        if not current then
            serial=serial+1
            current={id=session.."-v-"..serial}
        end
        local ok,card,who,yes,no=pcall(detail,root)
        if not ok then
            if not current.warned then log("envoy read "..tostring(card));current.warned=true end
            card=row("-","-","-","-","-","-","-")
        end
        if current.card and current.card~=card and not current.sent then
            serial=serial+1
            current={id=session.."-v-"..serial}
        end
        if current.card~=card then
            current.card=card
            current.count=0
            log(row("VISIT",current.id,card))
        end
        current.count=current.count+1
        local ready=opening and ok and yes and no and current.count>=2 and not current.sent
        lines[#lines+1]=row("VISIT",current.id,card,bit(not not ready))
        return true
    end
end
