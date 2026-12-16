-- The player may choose only a current, visible, labelled branch. No component
-- paths or expressions come from the network. A native choice event, including
-- the local faction and the actual key, is the sole proof of a decision.
local crown_choices,crown_ruling,crown_receipts,watch_rulings
do
    local cases,recorded,reports={},{},{}
    local inspected
    local function get(obj,expr)
        if obj then return optional(function() return obj:Call(expr) end) end
    end
    local function context(item,name)
        if item then return optional(function() return item:GetContextObject(name) end) end
    end
    local function usable(s)
        return type(s)=="string" and #s>0 and #s<=90 and s:match("^[%w_]+$")~=nil
    end
    local function visible_text(item)
        if item then return optional(function() return item:GetStateText() end) end
    end
    local function field(a,b)
        if type(a)=="string" and a~="" and a~="-" then return a end
        if type(b)=="string" and b~="" and b~="-" then return b end
    end
    local function item_title(ctx,expr)
        local title=field(ctx(expr.."Title"))
        if not title then return end
        local turns=tonumber(ctx(expr.."TurnsRemaining"))
        return col(title)..(turns and turns>0 and turns<1000 and "（"..turns.." 回合）" or "")
    end
    local function payload(item,key,ctx,debug)
        local path='PayloadOfChoice("'..key..'").Entries'
        local count=tonumber(ctx(path..".Size"))
        local panel=find_uicomponent(item,"payload_list")
        local shown={}
        if panel and panel:Visible(true) then
            for j=0,math.min(15,panel:ChildCount()-1) do
                local part=UIComponent(panel:Find(j))
                if part:Visible(true) then
                    local entry=context(part,"CcoCampaignPayloadInfoEntry")
                    local title=item_title(function(v) return get(entry,v) end,"") or field(visible_text(part))
                    if debug then log(row("payload",col(part:Id()),col(title),col(get(entry,"NumericValue")),col(get(entry,"State")))) end
                    shown[#shown+1]=col(title)
                end
            end
        end
        local list={}
        if count and count>0 and count<=16 then
            for j=0,count-1 do
                local title=item_title(ctx,path..".At("..j..").")
                -- Visible payloads contain the translated treasury label that
                -- the context API sometimes returns as an unresolved macro.
                if #shown==count and shown[j+1]~="-" then title=shown[j+1] end
                list[#list+1]=title or "-"
            end
        else list=shown end
        local full=#list>0 and #list<=16 and (not count or #list==count) and #shown<=#list
        for _,s in ipairs(list) do if s=="-" or #s>=1024 or s:match("{{") then full=false end end
        local detail=table.concat(list," · ")
        return col(detail),full and #detail<1024
    end
    crown_choices=function(panel,value,label,detail,event,clickable)
        local layout=find_uicomponent(panel,"event_layouts","dilemma") or find_uicomponent(panel,"dilemma")
        if not layout or not layout:Visible(true) then return end
        local group=find_uicomponent(layout,"dilemma_list")
        if not group or not group:Visible(true) then return end
        local base=context(layout,"CcoCampaignEventDilemma") or context(group,"CcoCampaignEventDilemma")
        local function ctx(expr)
            local v=get(base,expr)
            if v==nil then v=value("CustomContext."..expr) end
            return v
        end
        local id=ctx("DilemmaContext.Key")
        local count=tonumber(ctx("ChoiceDetailList.Size")) or tonumber(ctx("NumberOfChoices"))
        local made=ctx("HasMadeChoice")
        local description=field(ctx("Description"),detail)
        local seen,options={},{}
        local debug=event~=inspected
        local signature={row("dilemma",col(id),event,col(count),bit(made))}
        if debug then log(signature[1]..row(" items ",group:ChildCount(),col(label))) end
        for i=0,math.min(group:ChildCount()-1,15) do
            local item=UIComponent(group:Find(i))
            local b=find_uicomponent(item,"choice_button")
            if b and b:Visible(true) then
                local rec=context(item,"CcoCdirEventsDilemmaChoiceDetailRecord") or context(b,"CcoCdirEventsDilemmaChoiceDetailRecord")
                local text=field(visible_text(find_uicomponent(b,"button_txt")),visible_text(b))
                local key=get(rec,"ChoiceKey")
                local key_id=get(rec,"DilemmaKey")
                if not id and usable(key_id) then id=key_id end
                -- On WH3 the label is the actual button caption. The choice title
                -- is a longer description shown in the tooltip. Keep both.
                local title=field(get(rec,"LocalisedChoiceLabel"))
                local reason=field(get(rec,"LocalisedChoiceTitle"))
                -- In some builds the context is stored only on the list.
                -- Resolve by a unique displayed label, never by child index.
                if not usable(key) and text and count and count<=16 then
                    for j=0,count-1 do
                        local prefix="ChoiceDetailList.At("..j..")."
                        local caption=ctx(prefix.."LocalisedChoiceLabel")
                        if caption==text then
                            if key then key=nil;break end
                            key=ctx(prefix.."ChoiceKey");title=caption;reason=ctx(prefix.."LocalisedChoiceTitle")
                        end
                    end
                end
                local matches=text and text==title
                title=field(text,title)
                if debug then log(row("option",col(item:Id()),col(key),col(key_id),col(text),col(title),col(reason),col(b:CurrentState()))) end
                if not usable(key) or not title or seen[key] or (usable(key_id) and key_id~=id) then return end
                seen[key]=true
                local effect,complete=payload(item,key,ctx,debug)
                local can=ctx('CanMakeChoice("'..key..'")')
                local enabled=can==true and clickable(b) and complete and matches
                local option={key=key,title=col(title),reason=col(reason),effect=effect,button=enabled and b or nil}
                options[#options+1]=option
                signature[#signature+1]=row(key,option.title,option.reason,effect,bit(enabled))
                if debug then log("option detail "..signature[#signature].." can "..bit(can)) end
            end
        end
        if #options<2 or #options>12 or not usable(id) or label=="-" then return end
        inspected=event
        if count~=#options or made~=false then for _,a in ipairs(options) do a.button=nil end end
        return {kind="dilemma",title=label,text=col(description),case=id,options=options,code=table.concat(signature,"|")}
    end
    crown_ruling=function(n,info,target)
        if not n or not info or n.sent or n.resolved or info.kind~="dilemma" then return end
        local key
        for _,o in ipairs(info.options) do
            if o.button and target==n.id..","..o.key then
                key=o.key
                n.sent=true
                o.button:SimulateLClick()
                return function() return n.resolved==key end
            end
        end
    end
    crown_receipts=function(lines,n,info)
        if n and info and info.options then
            if cases[1]~=n then
                table.insert(cases,1,n)
                n.info={case=info.case,title=info.title,options={}}
                for _,a in ipairs(info.options) do
                    n.info.options[#n.info.options+1]={key=a.key,title=a.title,effect=a.effect}
                end
                if #cases>4 then table.remove(cases,5) end
            end
            for _,o in ipairs(info.options) do
                lines[#lines+1]=row("OPTION",n.id,o.key,o.title,bit(o.button~=nil and not n.sent and not n.resolved),o.effect,o.reason)
            end
        end
        for _,line in ipairs(reports) do lines[#lines+1]=line end
    end
    watch_rulings=function()
        core:add_listener("CrownCouncilRuling","DilemmaChoiceMadeEvent",true,safe(function(ctx)
            if ctx:faction():name()~=cm:get_local_faction_name(true) then return end
            local id,key=ctx:dilemma(),ctx:choice_key()
            log(row("ruling",col(id),col(key),col(ctx:choice())))
            local n=cases[1]
            if not n or recorded[n.id] or n.info.case~=id or n.turn~=cm:model():turn_number() then return end
            for _,a in ipairs(n.info.options) do
                if a.key==key then
                    n.resolved=key
                    recorded[n.id]=true
                    reports[#reports+1]=row("RULING",n.id,key,n.turn,n.info.title,a.title,a.effect)
                    if #reports>8 then table.remove(reports,1) end
                    return
                end
            end
        end),true)
    end
end
