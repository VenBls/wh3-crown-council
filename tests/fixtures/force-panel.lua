-- Read-only opt-in component audit for the single-player recruitment test.
-- Omitted from normal builds. An observation requires the exact test session.
local last_observation
local function audit_forces()
    local prompt=read("crown_force_test.tsv")
    local sid,n=prompt:match("^CC1\t(%d+%-%d+)\t(%d+)")
    if sid~=session or n==last_observation or not cm:model():is_player_turn() then return end
    last_observation=n
    local lines={row("CC1",session,n)}
    local function walk(u,depth)
        if #lines>5200 or depth>28 or not u then return end
        if depth>0 and not u:Visible(true) then return end
        local name=col(u:Id())
        local mode=col(optional(function() return u:CurrentState() end))
        local text=col(optional(function() return u:GetStateText() end))
        local extra="-"
        if depth>0 and (name:match("recruit") or name:match("unit") or name:match("card") or name:match("skill")) then
           local details={}
           for _,kind in ipairs({"CcoMainUnitRecord","CcoUnitDetails","CcoCampaignUnit","CcoCampaignCharacterSkill"}) do
              local obj=optional(function() return u:GetContextObject(kind) end)
              if obj then
                  local function field(k) return col(optional(function() return obj:Call(k) end)) end
                  local key=kind=="CcoMainUnitRecord" and "Key" or kind=="CcoCampaignCharacterSkill" and "Key" or "Name"
                  local detail=kind=="CcoUnitDetails" and field("RecruitCost") or ""
                  details[#details+1]=kind..":"..field(key).." "..detail
              end
           end
           details[#details+1]=col(optional(function() return u:GetTooltipText() end))
           extra=table.concat(details," ")
        end
        lines[#lines+1]=row(string.rep(" ",depth)..name,mode,text,extra)
        for i=0,math.min(260,u:ChildCount()-1) do
           local item=UIComponent(u:Find(i))
           if item then walk(item,depth+1) end
        end
    end
    walk(core:get_ui_root(),0)
    write("crown_army_test_report.tsv",table.concat(lines,"\n").."\n")
end
cm:add_first_tick_callback(function()
    if not cm:is_multiplayer() then cm:repeat_real_callback(safe(audit_forces),1700,"crown_test_army_panel") end
end)
