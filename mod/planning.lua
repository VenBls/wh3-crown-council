-- Fixed, player-facing CCO queries. Never substitute a key from the website in
-- an expression. Neither research nor recruitment is granted by script.
local academy={lines={},last=-100}
local function faction_value(f,expression)
    return optional(function() return common.get_context_value("CcoCampaignFaction",f:command_queue_index(),expression) end)
end
local function research_menu(f,lines,wanted,duration)
    local function field(path) return faction_value(f,path) end
    local n=field("TechnologyList.Size")
    local list="TechnologyList."
    if not n or n<=0 then
        list="TechnologyManagerContext.TechnologyList."
        n=field(list.."Size")
    end
    local running=field("TechnologyManagerContext.IsResearchingTech")
    if type(running)~="boolean" then running=field("IsResearchingTech") end
    if seq==0 then log("research "..col(n).." active "..yn(running).." "..list) end
    if type(n)~="number" or n<1 or n>1500 or type(running)~="boolean" then return end
    local current="TechnologyManagerContext.CurrentResearchingTechnologyContext."
    if running then
        if type(field(current.."RecordContext.Key"))~="string" then current="CurrentTechContext." end
        if type(field(current.."RecordContext.Key"))~="string" then
            for i=0,n-1 do
                local path=list.."At("..i..")."
                if field(path.."IsResearching")==true then current=path;break end
            end
        end
        if lines then lines[#lines+1]=row("SCI","busy",col(field(current.."RecordContext.Key")),col(field(current.."Name")),col(field(current.."Duration"))) end
        return
    end
    local choices={}
    local reported=0
    for i=0,n-1 do
        local prefix=list.."At("..i..")."
        if field(prefix.."IsQueued")==true then
            if lines then lines[#lines+1]=row("SCI","busy","-","-","-") end
            return
        end
        if field(prefix.."CanResearch")==true then
            local key=field(prefix.."RecordContext.Key")
            local turns=field(prefix.."Duration")
            local name=field(prefix.."Name")
            local cost=field(prefix.."Cost")
            local afford=field(prefix.."CanAfford")
            local tx=prefix.."ResourceTransactionContext."
            local pool,cash,trade=field(tx.."PooledResourceTransactionList.Size"),field(tx.."AbsoluteTreasuryChange"),field(tx.."TradeResourceList.Size")
            local valid=field("IsContextValid("..prefix.."ResourceTransactionContext)")
            local checked=pool==0 and cash==0 and trade==0
            -- 9.0.6 returns nil for all three when there is no transaction.
            -- Permit a missing context only with a definite negative check or
            -- the verified zero-cost Eataine opening tech. No paid/special-tech fallback.
            if pool==nil and cash==nil and trade==nil and valid~=true then
                checked=valid==false or (f:name()=="wh2_main_hef_eataine" and key=="wh2_main_tech_hef_0_00")
            end
            local done=field(prefix.."IsResearched")
            local working=field(prefix.."IsResearching")
            local queued=field(prefix.."IsQueued")
            if seq==0 and reported<4 then
                log(row("candidate",i,col(key),col(name),col(turns),col(cost),yn(afford),col(pool),col(cash),col(trade),yn(valid),yn(done),yn(working),yn(queued)))
                reported=reported+1
            end
            if type(key)=="string" and key:match("^[%w_%-]+$") and type(turns)=="number" and turns>0 and turns<=500 and
                cost==0 and afford==true and checked and done==false and working==false and queued==false then
                choices[#choices+1]={prefix=prefix,key=key,turns=turns,name=col(name)}
            end
        end
    end
    if lines then lines[#lines+1]=row("SCI","idle","-","-","-") end
    local selected
    for _,item in ipairs(choices) do
        if lines then lines[#lines+1]=row("TECH",item.key,item.name,item.turns) end
        if wanted==item.key and duration==item.turns then
            if selected then return end
            selected=item.prefix
        end
    end
    return selected
end
local function report_academy(f,lines)
    if seq-academy.last>=10 or academy.turn~=cm:model():turn_number() then
        academy={lines={},last=seq,turn=cm:model():turn_number()}
        local ok,err=pcall(research_menu,f,academy.lines)
        if not ok and seq==0 then log("research unavailable "..tostring(err)) end
    end
    for _,line in ipairs(academy.lines) do lines[#lines+1]=line end
end
local function enact_research(f,encoded)
    if turn_state()=="blocked" then return end
    local key,duration=encoded:match("^([%w_%-]+),(%d+)$")
    if not key then return end
    local prefix=research_menu(f,nil,key,tonumber(duration))
    if not prefix then return end
    academy.last=-100
    common.call_context_command("CcoCampaignFaction",f:command_queue_index(),prefix.."StartResearching()")
    return function()
        academy.last=-100
        local current=faction_value(f,"TechnologyManagerContext.CurrentResearchingTechnologyContext.RecordContext.Key")
        local busy=faction_value(f,"TechnologyManagerContext.IsResearchingTech")
        if type(busy)~="boolean" then busy=faction_value(f,"IsResearchingTech") end
        if type(current)~="string" then current=faction_value(f,"CurrentTechContext.RecordContext.Key") end
        if type(current)~="string" and faction_value(f,prefix.."IsResearching")==true then current=faction_value(f,prefix.."RecordContext.Key") end
        return current==key and busy==true
    end
end

-- Only settlements exposed by the engine's local-player visibility list.
local function hostile_settlements(f)
    local regions=optional(function() return f:get_foreign_visible_regions_for_player() end)
    if not regions then regions=optional(function() return f:regions_with_settlements_visible_to_player() end) end
    if not regions then return end
    local seen={}
    for i=0,regions:num_items()-1 do
        local region=regions:item_at(i)
        if not region:is_null_interface() and not region:is_abandoned() then
            local owner=region:owning_faction()
            if owner and not owner:is_null_interface() and owner:name()~=f:name() and f:at_war_with(owner) then
                local town=region:settlement()
                if town and not town:is_null_interface() then
                    local x,y=town:logical_position_x(),town:logical_position_y()
                    if x and y then
                        seen[#seen+1]={key=region:name(),owner=owner:name(),x=x,y=y}
                    end
                end
            end
        end
    end
    return seen
end
local function report_targets(f,lines)
    local ok,seen=pcall(hostile_settlements,f)
    if seq==0 then log("foreign settlements "..(ok and (seen and #seen or "unavailable") or tostring(seen))) end
    if ok and seen then
        for _,entry in ipairs(seen) do lines[#lines+1]=row("CITY",entry.key,entry.owner,entry.x,entry.y) end
    end
end
