-- A family member persists while the character and army CQIs may change.
-- Only owned generals are enumerated. Never take ownership from a diplomatic
-- portrait, an enemy army, the campaign menu or a character's display name.
local watch_lords,report_lords
do
    local diary,serial_no={},0
    local function family(d)
        return optional(function() return d:family_member():command_queue_index() end)
    end
    local function previous(d)
        return optional(function()
            local old=d:family_member():previous_faction()
            if old and not old:is_null_interface() and old:name()~=cm:get_local_faction(true):name() then return old:name() end
        end)
    end
    local function general(d)
        return d and not d:is_null_interface() and d:character_type("general")
    end
    local function add(what,kind,fm,other,extra,origin,background,pool_owner,army)
        serial_no=serial_no+1
        diary[#diary+1]=row("LIFE",session.."-l-"..serial_no,cm:model():turn_number(),what,col(kind),col(fm),col(other),col(extra),col(origin),col(background),col(pool_owner),col(army))
        if #diary>80 then table.remove(diary,1) end
    end
    local function mine(f)
        return f and not f:is_null_interface() and f:name()==cm:get_local_faction(true):name()
    end
    local function change(ctx,what)
        local ch=ctx:character()
        if not ch or ch:is_null_interface() or not ch:character_type("general") or not mine(ch:faction()) then return end
        local d=ch:character_details()
        if not general(d) then return end
        local fm=family(d)
        local k=d:character_subtype_key()
        local army
        if what=="battle" then
            what=ch:won_battle() and "win" or "loss"
            army=optional(function()
                local f=ch:military_force()
                if not f:is_null_interface() and f:general_character():command_queue_index()==ch:command_queue_index() then
                    return f:command_queue_index()
                end
            end)
        end
        local detail
        if what=="skill" then detail=ctx:skill_point_spent_on()
        elseif what=="ancillary" then detail=ctx:ancillary() end
        if what=="skill" and type(detail)=="string" and detail:match("_scaling$") then return end
        add(what,k,fm,detail,ch:command_queue_index(),nil,nil,nil,army)
    end
    local function listen(event,callback)
        optional(function()
           core:add_listener("CrownLife"..event,event,true,function(ctx)
               if not cm:is_multiplayer() then optional(function() callback(ctx) end) end
           end,true)
        end)
    end
    watch_lords=function()
        listen("FactionJoinsConfederation",function(ctx)
            local side,former=ctx:confederation(),ctx:faction()
            if not mine(side) or not former or former:is_null_interface() or side:name()==former:name() then return end
            local origin=former:name()
            local member=optional(function() return former:original_faction_leader_family_member() end)
            local fm=optional(function() return member:command_queue_index() end)
            local subtype=optional(function() return member:character_details():character_subtype_key() end)
            add("union",subtype,fm,origin,side:name())
        end)
        listen("NewCharacterEnteredRecruitmentPool",function(ctx)
            local d=ctx:character_details()
            if general(d) and mine(d:faction()) and d:is_unique() then
                -- A direct reward may put a unique general in the recruitment
                -- pool without a confederation. Check the persistent record too.
                local owner=optional(function()
                    local copy=d:family_member():character_details()
                    if general(copy) and copy:is_unique() and mine(copy:faction()) and
                        copy:character_subtype_key()==d:character_subtype_key() and family(copy)==family(d) then
                        return copy:faction():name()
                    end
                end)
                add("pool",d:character_subtype_key(),family(d),
                    optional(function() return d:get_forename() end),optional(function() return d:get_surname() end),
                    previous(d),optional(function() return d:background_skill() end),owner)
            end
        end)
        for e,action in pairs({CharacterRecruited="recruit",CharacterCompletedBattle="battle",
            CharacterConvalescedOrKilled="casualty",CharacterEntersLimboEvent="limbo",CharacterExitsLimboEvent="return",
            CharacterFactionChangeEvent="transfer",CharacterRankUp="rank",
            CharacterSkillPointAllocated="skill",CharacterAncillaryGained="ancillary"}) do
            local name=action
            listen(e,function(ctx) change(ctx,name) end)
        end
    end
    local function entry(ch,f,lines)
        if ch:is_null_interface() or not ch:character_type("general") or ch:faction():name()~=f:name() then return end
        local id=ch:command_queue_index()
        local function cc(k)
            return optional(function() return common.get_context_value("CcoCampaignCharacter",id,k) end)
        end
        local d=optional(function() return ch:character_details() end)
        local fm=family(d) or cc("FamilyMemberCQI")
        local subtype=optional(function() return ch:character_subtype_key() end) or cc("AgentSubtypeRecordContext.Key")
        local unique=optional(function() return d:is_unique() end)
        local leader=optional(function() return ch:is_faction_leader() end)
        if leader==nil then leader=cc("IsFactionLeader") end
        local wounded=optional(function() return ch:is_wounded() end)
        if wounded==nil then wounded=cc("IsWounded") end
        local limbo=optional(function() return ch:is_in_limbo() end)
        local rank=optional(function() return ch:rank() end) or cc("Rank")
        local name=cc("Name") or optional(function() return ch:forename() end)
        local title=cc("AgentSubtypeRecordContext.OnscreenNameOverride")
        if not subtype or not fm or not id or not name then error("incomplete lord identity") end
        local starting=optional(function() return d:background_skill() end)
        local starting_name=cc("BackgroundSkillContext.Name")
        local former=previous(d)
        local line=row("LORD",id,col(fm),col(subtype),col(name),col(rank),yn(unique),yn(leader),yn(wounded),yn(limbo),col(title),col(former),col(starting),col(starting_name))
        if seq==0 then log(line) end
        lines[#lines+1]=line

        if unique or leader or title=="传奇领主" or title=="Legendary Lord" then
            local size=cc("TraitsList.Size")
            if type(size)=="number" and size>=0 and size<=500 then
                local names={}
                for j=0,math.min(size,64)-1 do
                   local p="TraitsList.At("..j..")."
                   local label=cc(p.."Name")
                   if type(label)=="string" and #label>=1 and #label<100 and not label:match("[|]") then
                       names[#names+1]=label
                   end
                end
                if seq==0 then log(row("aspects",id,size,#names,col(table.concat(names,"|")))) end
                if #names>0 or size==0 then lines[#lines+1]=row("ASPECTS",id,col(table.concat(names,"|")),yn(size==#names)) end
            end
        end
    end
    local last,turn,noted
    report_lords=function(f,lines)
        local current=cm:model():turn_number()
        if turn~=current or noted~=serial_no or not last or seq%3==0 then
            local list=f:character_list()
            local records={}
            local complete=true
            for i=0,list:num_items()-1 do
                local ok,why=pcall(entry,list:item_at(i),f,records)
                if not ok then
                    complete=false
                    if seq==0 then log("lord "..tostring(why)) end
                end
            end
            records[#records+1]=row("LORDS",complete and "ok" or "partial",f:name(),current)
            last,turn,noted=records,current,serial_no
        end
        for _,l in ipairs(last) do lines[#lines+1]=l end
        for _,l in ipairs(diary) do lines[#lines+1]=l end
    end
end
