-- Read only the current player's forces. The military force and general have
-- different IDs. Validate both again before spending a point or changing stance.
local force_detail,commission_force,refresh_force,force_access,force_owner
local camp_mode,camp_report,camp_build
local free_beasts={} --[[beast_prices]]
do
    local cache={}
    local function field(t,id)
        return function(expr)
            return optional(function() return common.get_context_value(t,id,expr) end)
        end
    end
    local function slug(s)
        return type(s)=="string" and #s>0 and #s<180 and s:match("^[%w_%-]+$")~=nil
    end
    local function valid_count(n,top)
        return type(n)=="number" and n>=0 and n<=top and n==math.floor(n)
    end
    local function valid_amount(n)
        if type(n)=="number" and n>=0 and n<10000000 then return n end
        return "-"
    end
    local function percent(n)
        if type(n)=="number" and n>=0 and n<=1 then return math.floor(n*100+0.5) end
        return "-"
    end
    local function pair(force,cqi)
        local lord=field("CcoCampaignCharacter",cqi)
        if lord("IsPlayerCharacter")~=true or (lord("CQI") and lord("CQI")~=cqi) then return end
        -- Retail 9.0 does not register a direct military-force lookup by CQI.
        -- Resolve the general through the engine force list and follow its own
        -- MilitaryForceContext, never a foreign force supplied by the caller.
        local function mf(key) return lord("MilitaryForceContext."..key) end
        if mf("CQI") and mf("CQI")~=force then return end
        return mf,lord
    end
    force_access=pair
    -- Background recruitment is read-only. The keys are generated from the
    -- installed faction's building permissions and checked on the real force.
    local enlist_groups,enlist_types={},{}
    local function roster_keys()
        local file=io.open("crown_council/roster.tsv","r")
        if not file then return end
        local data=file:read(500001)
        file:close()
        if type(data)~="string" or #data>500000 or not data:match("^CCROSTER1\n") or not data:match("\nEND\n$") then return end
        local sides,groups,zero={},{},{}
        for line in data:gmatch("([^\n]+)") do
            if line~="CCROSTER1" and line~="END" then
                local t,key,v=line:match("^([FGB])\t([%w_%-]+)\t([%w_,%-]+)$")
                if not t or not slug(key) then return end
                if t=="F" and slug(v) then sides[key]=v
                elseif t=="G" and #v<=30000 then groups[key]=v
                elseif t=="B" and key:match("_bst_") and v:match("^[1-9]%d*$") and #v<=8 then zero[key]=tonumber(v)
                else return end
            end
        end
        enlist_groups,enlist_types,free_beasts=sides,groups,zero
    end
    optional(roster_keys)
    local function recruiting(force,ch,lines)
        local army=ch:military_force()
        local side=ch:faction():name()
        local set=enlist_types[enlist_groups[side]]
        if not set or army:is_null_interface() or army:command_queue_index()~=force then return end
        local allowed,checked,seen={},0,0
        for key in set:gmatch("([^,]+)") do
            seen=seen+1
            if seen>160 then break end
            local can=optional(function() return army:can_recruit_unit(key) end)
            if type(can)=="boolean" then
                checked=checked+1
                if can then allowed[#allowed+1]=key end
            end
        end
        if checked>0 then
            lines[#lines+1]=row("ELIGIBLE",force,ch:command_queue_index(),checked,#allowed>0 and table.concat(allowed,",") or "-")
        end
        if seq==0 then log(row("eligibility",force,checked,#allowed)) end
        -- The force interface also lists pending unit keys with no need to
        -- open UI. Do not infer queue contents when it disagrees on count.
        local pending=optional(function() return army:recruitment_item_count() end)
        if valid_count(pending,20) and pending>0 then
            local items=optional(function() return army:recruitment_items() end)
            if type(items)=="table" and #items==pending then
                for _,k in ipairs(items) do if not slug(k) then return end end
                lines[#lines+1]=row("ENLISTING",force,ch:command_queue_index(),pending,table.concat(items,","))
            end
        end
    end
    local function roster(force,mf,lines,lord,ch)
        local units=type(mf("UnitList.Size"))=="number" and mf or lord
        local size=units("UnitList.Size")
        if not valid_count(size,60) then return end
        for i=0,size-1 do
            local prefix="UnitList.At("..i..")."
            local function u(key) return units(prefix..key) end
            local name=u("Name")
            local key=u("UnitRecordContext.Key")
            if slug(key) and type(name)=="string" and name~="" and u("IsUnknown")~=true then
                lines[#lines+1]=row("REG",force,i,key,col(name),valid_amount(u("NumEntities")),valid_amount(u("NumEntitiesInitial")),
                    percent(u("HealthPercent")),percent(u("HealthPercentNextTurn")),valid_amount(u("UpkeepCost")),
                    valid_amount(u("ExperienceLevel")),yn(u("IsCharacter")),yn(u("WillSufferAttrition")))
            end
        end
        if mf("IsHorde")==true then
            local function camp(k) return mf("HordeContext."..k) end
            local buildings={}
            local n=camp("BuildingSlotList.Size")
            if valid_count(n,60) then
               for i=0,n-1 do
                  local base="BuildingSlotList.At("..i..")."
                  local key=camp(base.."BuildingContext.BuildingLevelRecordContext.Key")
                  if slug(key) then
                      buildings[#buildings+1]=key
                      lines[#lines+1]=row("CAMPITEM",force,i,key)
                  end
                  -- Construction may be suspended while the horde is moving.
                  -- Inspect queues even when the current stance bars new work.
                  local job=base.."ConstructionItemContext."
                  local pending=camp(job.."BuildingLevelRecordContext.Key")
                  if slug(pending) then
                     lines[#lines+1]=row("CAMPQUEUE",force,i,pending,col(camp(job.."TurnsToCompletion")),yn(camp(job.."IsPaused")))
                  end
               end
            end
            local set=camp_mode(mf,ch)
            lines[#lines+1]=row("CAMP",force,col(camp("DevelopmentPoints")),col(camp("AccumulatedGrowth")),col(camp("GrowthPerTurn")),
                col(camp("TurnsUntilNextGrowthPoint")),col(n),col(table.concat(buildings,",")),col(camp("GrowthThresholdForPoint")),yn(set))
            if seq==0 then log(lines[#lines]) end
            if set then camp_report(force,mf,ch,lines) end
        end
    end
    local function previewing(mf)
        -- In 9.0.6 IsPreviewingStance also returns true on idle, unselected
        -- armies. A stance input should never overwrite a manual preview.
        return mf("IsSelected")==true and mf("IsPreviewingStance")==true and mf("CanSwitchToPreviewStance")==true
    end
    local function stances(force,mf,lines,target)
        local size=mf("StanceList.Size")
        if not valid_count(size,40) then return end
        local selected
        for i=0,size-1 do
            local prefix="StanceList.At("..i..")."
            local function s(k) return mf(prefix..k) end
            local key=s("Key")
            local name=s("Name")
            local ok,afford,terrain,active=s("CanBeActivated"),s("CanAfford"),s("CanBeActivatedOnTerrain"),s("IsActive")
            local allowed=ok==true and afford==true and terrain==true and active==false and
                key~="MILITARY_FORCE_ACTIVE_STANCE_TYPE_MUSTER" and key~="MILITARY_FORCE_ACTIVE_STANCE_TYPE_ASSEMBLE_FLEET"
            if slug(key) and type(name)=="string" and name~="" then
                if lines then
                    lines[#lines+1]=row("STANCE",force,key,col(name),yn(active),bit(allowed),col(s("Description")),yn(afford),yn(terrain),yn(ok))
                end
                if allowed and key==target then
                    if selected then return end
                    selected=prefix
                end
            end
        end
        return selected
    end
    local function skill_list(force,lord,lines,target,prior)
        local size=lord("SkillList.Size")
        local points=lord("SkillPointsAvailable")
        if not valid_count(size,600) or not valid_count(points,200) or points<1 or lord("HasUncommitedSkills")~=false then return end
        local selected,stats={},{}
        for i=0,size-1 do
           local prefix="SkillList.At("..i..")."
           local function s(k) return lord(prefix..k) end
           local key,status=s("Key"),s("Status")
           if type(status)=="string" then stats[status]=(stats[status] or 0)+1 end
           if slug(key) and (status=="available" or status=="active") and s("IsBackgroundSkill")==false then
              local level,top,locked=s("Level"),s("TotalLevels"),s("NextLevelContext.IsLocked")
              local name=s("Name")
              if valid_count(level,60) and valid_count(top,60) and top>level and locked==false and type(name)=="string" and name~="" then
                 if lines then
                     local effects={}
                     local n=s("NextLevelContext.EffectList.Size")
                     if valid_count(n,60) then
                         for j=0,math.min(n-1,5) do
                            local effect=s("NextLevelContext.EffectList.At("..j..").LocalisedText")
                            if type(effect)=="string" and effect~="" then effects[#effects+1]=effect end
                         end
                     end
                     lines[#lines+1]=row("SKILL",force,key,col(name),level,top,col(table.concat(effects," / ")),col(s("Description")))
                 end
                 if key==target and level==prior then selected[#selected+1]=prefix end
              end
           end
        end
        if seq==0 then
           for label,n in pairs(stats) do log(row("skills",force,col(label),n)) end
        end
        if #selected==1 then return selected[1] end
    end
    refresh_force=function(id) cache[tostring(id)]=nil end
    force_detail=function(mf,ch,lines,i)
        local force,cqi=mf:command_queue_index(),ch:command_queue_index()
        local id=tostring(force)
        local m,lord=pair(force,cqi)
        if not m then
            if seq==0 then
               log(row("force context",force,cqi,col(field("CcoCampaignMilitaryForce",force)("CQI")),yn(field("CcoCampaignCharacter",cqi)("IsPlayerCharacter"))))
            end
            return
        end
        local turn=cm:model():turn_number()
        local active=m("ActiveStanceContext.Key")
        local skillpoints=lord("SkillPointsAvailable")
        local preview=lord("HasUncommitedSkills")
        local n=m("PendingRecruitmentUnitList.Size")
        local general=lord("Name")
        local rank=lord("Rank")
        if seq==0 then
            log(row("preview",force,yn(m("IsSelected")),yn(m("IsPreviewingStance")),yn(m("CanSwitchToPreviewStance")),col(m("StancePreviewPercentCost"))))
            log(row("context",force,col(m("CQI")),col(lord("CQI")),col(m("UnitList.Size")),col(lord("UnitList.Size")),col(lord("Upkeep")),col(lord("SkillList.Size")),col(m("StanceList.Size")),col(m("UnitList.At(0).Name")),col(m("UnitList.At(0).UnitRecordContext.Key"))))
            for j=0,math.min(10,(tonumber(lord("SkillList.Size")) or 0)-1) do
               local function s(k) return lord("SkillList.At("..j..")."..k) end
               log(row("rank",col(s("Name")),col(s("Key")),col(s("Status")),col(s("Level")),yn(s("IsBackgroundSkill")),yn(s("NextLevelContext.IsLocked"))))
            end
        end
        local signature=row(turn,force,cqi,yn(preview),col(active),col(skillpoints),col(rank),col(n),col(m("HealthPercent")),col(m("Upkeep")),col(m("UnitCount")),col(ch:logical_position_x()),col(ch:logical_position_y()),col(ch:action_points_remaining_percent()))
        local existing=cache[id]
        if not existing or signature~=existing.sign or (seq+i)%10==0 and existing.at<seq-2 then
            local extra={}
            roster(force,m,extra,lord,ch)
            optional(function() recruiting(force,ch,extra) end)
            stances(force,m,extra)
            skill_list(force,lord,extra)
            cache[id]={lines=extra,at=seq,sign=signature}
            if seq==0 then log(row("staff",force,cqi,col(general),col(rank),col(skillpoints),yn(preview),col(active),col(n),#extra)) end
        end
        lines[#lines+1]=row("LEADER",force,cqi,col(general),col(rank),col(skillpoints),yn(preview),valid_amount(m("Upkeep") or lord("Upkeep")),
          percent(m("HealthPercent")),col(active),col(n),yn(m("IsHorde")),yn(previewing(m)))
        for _,l in ipairs(cache[id].lines) do lines[#lines+1]=l end
    end

    local function find_actor(f,force,cqi)
        local list=f:military_force_list(true)
        for i=0,list:num_items()-1 do
           local mf=list:item_at(i)
           if mf:command_queue_index()==force and mf:has_general() and not mf:is_armed_citizenry() then
              local lord=mf:general_character()
              if not lord:is_null_interface() and lord:command_queue_index()==cqi and lord:faction():name()==f:name() then return lord end
           end
        end
    end
    force_owner=find_actor
    commission_force=function(f,op,encoded)
        if turn_state()=="blocked" or cm:model():pending_battle():is_active() then return end
        local unit,ch,which,old,total=encoded:match("^(%d+),(%d+),([%w_%-]+),([%w_%-]+),(%d+)$")
        local id,cqi=tonumber(unit),tonumber(ch)
        if not id or not cqi or not slug(which) then return end
        local lord=find_actor(f,id,cqi)
        if not lord then return end
        local mf,p=pair(id,cqi)
        if not mf then return end
        if op=="skill" then
            local points,level=tonumber(total),tonumber(old)
            if not level or not points or points~=p("SkillPointsAvailable") or p("HasUncommitedSkills")~=false then return end
            local slot=skill_list(id,p,nil,which,level)
            if not slot then return end
            refresh_force(id)
            common.call_context_command("CcoCampaignCharacter",cqi,slot.."AddPoint()")
            -- CCO updates the preview on a later frame. The command mailbox
            -- serialises requests, so the next verification can commit exactly
            -- the one authorised preview, never an independent player edit.
            local sent,closed=false,false
            local at=cm:model():turn_number()
            return function()
                if closed then return false end
                refresh_force(id)
                if cm:model():turn_number()~=at or not find_actor(f,id,cqi) or p("IsPlayerCharacter")~=true or p(slot.."Key")~=which then
                    closed=true
                    return false
                end
                local preview,current,left=p("HasUncommitedSkills"),p(slot.."Level"),p("SkillPointsAvailable")
                if not sent then
                    if preview==false and current==level and left==points then return false end
                    if preview~=true or current~=level+1 or p(slot.."CanRemovePoint")~=true or left~=points-1 or cm:model():pending_battle():is_active() or turn_state()=="blocked" then
                        log(row("skill preview",id,which,col(current),yn(p(slot.."CanRemovePoint")),yn(preview),col(left)))
                        closed=true
                        return false
                    end
                    local size=p("SkillList.Size")
                    if not valid_count(size,600) then closed=true;return false end
                    for i=0,size-1 do
                        local k="SkillList.At("..i..")."
                        if k~=slot and p(k.."CanRemovePoint")~=false then closed=true;return false end
                    end
                    sent=true
                    common.call_context_command("CcoCampaignCharacter",cqi,"CommitSkillChoices()")
                end
                return p(slot.."Key")==which and p(slot.."Level")==level+1 and p("HasUncommitedSkills")==false and p("SkillPointsAvailable")==points-1
            end
        end
        if op=="stance" then
            if mf("ActiveStanceContext.Key")~=old or lord:action_points_remaining_percent()~=tonumber(total)
                or previewing(mf) or mf("PendingRecruitmentUnitList.Size")~=0 then return end
            local settle=which=="MILITARY_FORCE_ACTIVE_STANCE_TYPE_SETTLE" and mf("IsHorde")==true
            if settle and camp_mode(mf,lord) then return end
            local slot=stances(id,mf,nil,which)
            if not slot then return end
            refresh_force(id)
            common.call_context_command("CcoCampaignCharacter",cqi,"MilitaryForceContext."..slot.."Activate()")
            return function()
                refresh_force(id)
                local owner=find_actor(f,id,cqi)
                if not owner then return false end
                local current=mf("ActiveStanceContext.Key")
                if settle and current~=old then return camp_mode(mf,owner,true) end
                return current==which and mf(slot.."IsActive")==true
            end
        end
    end
end
