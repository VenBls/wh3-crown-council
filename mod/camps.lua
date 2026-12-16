-- Own-force horde camps. Read native slot offers and pay through Construct;
-- neither the settlement builder nor any debug/development-spawn command applies.
do
    local settle="MILITARY_FORCE_ACTIVE_STANCE_TYPE_SETTLE"
    local ambush="MILITARY_FORCE_ACTIVE_STANCE_TYPE_AMBUSH"
    local hidden_probe={}
    local function count(n,max)
        return type(n)=="number" and n>=0 and n<=max and n==math.floor(n)
    end
    -- Some beastmen issue SETTLE but the active UI entry becomes AMBUSH.
    -- Require a live matching force, the native stance, a real horde, the
    -- active stance flag and both identical UI variants. Never use just text.
    camp_mode=function(m,ch,trace)
        if m("IsHorde")~=true or not ch or ch:is_null_interface() then return end
        local army=ch:military_force()
        if not army or army:is_null_interface() then return end
        local key=m("ActiveStanceContext.Key")
        if key~=settle and key~=ambush then return false end
        local own=army:command_queue_index()
        local model=optional(function() return army:active_stance() end)
        local laying=m("IsLayingAmbush")
        local slots=m("HordeContext.BuildingSlotList.Size")
        local primary=m("HordeContext.PrimarySlotContext.IsHordeSlot")
        local n=m("StanceList.Size")
        if not count(n,40) or not count(slots,60) or slots<1 then return end
        local displayed,a,b
        for i=0,n-1 do
            local p="StanceList.At("..i..")."
            local t=m(p.."Key")
            if t==key and m(p.."IsActive")==true then displayed=true end
            if t==settle then a=m(p.."Name") end
            if t==ambush then b=m(p.."Name") end
        end
        local beast=ch:faction():name():match("_bst_")~=nil
        local same=type(a)=="string" and #a>0 and a==b
        if (trace or not hidden_probe[own]) and hidden_probe[own]~=key then
            log(row("camp stance",own,col(key),col(model),yn(laying),yn(primary),yn(same),yn(displayed),yn(beast),slots))
            hidden_probe[own]=key
        end
        if primary~=true or not displayed then return end
        if key==settle and model==settle then return true end
        return beast and key==ambush and same and (model==settle or (model==ambush and laying==true))
    end
    local probed={}
    local prefix="MilitaryForceContext.HordeContext.BuildingSlotList.At("
    local function candidate(m,i,j,trace)
        local slot="HordeContext.BuildingSlotList.At("..i..")"
        local path=slot..".PossibleUpgradeList.At("..j..")"
        local key=m(path..".Key")
        if type(key)~="string" or #key>179 or not key:match("^[%w_%-]+$") then return end
        -- m() prefixes only the expression, not its nested arguments.
        -- All argument paths must start at CcoCampaignCharacter as well.
        local full="MilitaryForceContext."..slot
        local character=full..".CharacterContext"
        local function rec(k) return m(path.."."..k) end
        local price=rec("CreateCost("..character..")")
        local tx="ResourceCostContext("..full..")."
        local cash,other=rec(tx.."AbsoluteTreasuryChange"),rec(tx.."PooledResourceTransactionList.Size")
        local turns=rec("CreateTime("..full..")")
        local dev=rec("DevelopmentPointCost("..character..")")
        local room=rec("CanBuildInCurrentSlot("..full..")")
        local met=m(slot..".BuildingRequirementsMet(MilitaryForceContext."..path..")")
        local canpay=rec("CanAfford("..character..")")
        local resources=rec("HasResourceRequirements")
        local eligible=rec("CanPlayerBuildThis")
        local enough=rec("HasEnoughDevelopmentPoints("..character..")")
        if trace and (i<3 or i==3 and j==0) then
            log(row("camp offer",i,j,key,col(price),col(cash),col(other),col(turns),col(dev),yn(room),yn(met),yn(canpay),yn(resources),yn(eligible),yn(enough)))
        end
        if price==0 and count(cash,10000000) and cash>0 then price=cash end
        if not count(price,10000000) or price<1 or (cash~=price and cash~=0) or other~=0 then return end
        if not count(turns,80) or turns<1 or not count(dev,1000) or resources~=false or (tonumber(rec("FoodCost")) or 0)>0 then return end
        if room~=true or met~=true or canpay~=true or eligible~=true or enough~=true then return end
        return {i=i,j=j,key=key,cost=price,turns=turns,dev=dev}
    end
    local function catalog(force,m,ch,lines,want)
        local n=m("HordeContext.BuildingSlotList.Size")
        local surplus=m("HordeContext.DevelopmentPoints")
        local cqi=ch:command_queue_index()
        local trace=not probed[force]
        if not count(n,60) or n<1 or not count(surplus,1000) then return end
        local hit
        for i=0,n-1 do
            local slot="HordeContext.BuildingSlotList.At("..i..")."
            local function s(k) return m(slot..k) end
            local pending=s("ConstructionItemContext.BuildingLevelRecordContext.Key")
            if trace and i<4 then
                log(row("camp area",force,i,yn(s("IsActive")),yn(s("IsUpgrading")),yn(s("IsPlayerFaction")),yn(s("IsHordeSlot")),col(s("Index")),col(s("CharacterContext.CQI")),col(s("PossibleUpgradeList.Size")),col(pending),yn(s("ShouldShowSlot")),yn(s("ShouldShowCategoriesPopup"))))
            end
            if (not want or i==want.i) and s("IsActive")==true and s("IsUpgrading")==false and (not pending or pending=="") then
                local size=s("PossibleUpgradeList.Size")
                local index=s("Index")
                local owned=s("IsPlayerFaction")
                local horde=s("IsHordeSlot")
                local owner=s("CharacterContext.CQI")
                if trace and i<4 then log(row("camp slot",force,i,col(index),yn(owned),yn(horde),col(owner),col(size))) end
                if count(size,100) and size>0 and index==i and horde==true and owned==true and owner==cqi and s("ShouldShowSlot")==true then
                    for j=0,size-1 do
                        local item=candidate(m,i,j,trace)
                        if item and item.dev<=surplus and item.cost<=ch:faction():treasury() then
                            if lines then lines[#lines+1]=row("CAMPOFFER",force,i,item.key,item.cost,item.turns,item.dev) end
                            if want and item.key==want.key and item.cost==want.cost and item.turns==want.turns and item.dev==want.dev then
                               if hit then return end
                               hit=item
                            end
                        end
                    end
                end
            end
        end
        probed[force]=true
        return hit
    end
    camp_report=function(force,m,ch,lines)
        local ok,err=pcall(catalog,force,m,ch,lines)
        if not ok and not probed[force] then log("camp quote "..tostring(err));probed[force]=true end
    end
    camp_build=function(f,encoded)
        if turn_state()=="blocked" or cm:model():pending_battle():is_active() or not cm:model():is_player_turn() then return end
        local id,who,idx,key,price,turns,dev,old,stance=encoded:match("^(%d+),(%d+),(%d+),([%w_%-]+),(%d+),(%d+),(%d+),(%d+),([%w_]+)$")
        if not id or not who or not stance then return end
        local force,cqi=tonumber(id),tonumber(who)
        local general=force_owner(f,force,cqi)
        if not general then return end
        local m=force_access(force,cqi)
        if not m or m("ActiveStanceContext.Key")~=stance or not camp_mode(m,general) then return end
        local points=m("HordeContext.DevelopmentPoints")
        if type(points)~="number" or points~=tonumber(old) then return end
        local want={i=tonumber(idx),key=key,cost=tonumber(price),turns=tonumber(turns),dev=tonumber(dev)}
        local offer=catalog(force,m,general,nil,want)
        if not offer then return end
        local balance=f:treasury()
        local at=cm:model():turn_number()
        local p=prefix..offer.i..")"
        refresh_force(force)
        common.call_context_command("CcoCampaignCharacter",cqi,p..".Construct("..p..".PossibleUpgradeList.At("..offer.j.."))")
        return function()
            refresh_force(force)
            if cm:model():turn_number()~=at or not force_owner(f,force,cqi) then return false end
            local slot="HordeContext.BuildingSlotList.At("..offer.i..")."
            local result=m(slot.."ConstructionItemContext.BuildingLevelRecordContext.Key")
            local left=m("HordeContext.DevelopmentPoints")
            return result==offer.key and f:treasury()==balance-offer.cost and left==points-offer.dev
        end
    end
end
