-- Operate only the native single-player load panel. A load never falls back
-- to Continue or the first row. The campaign verifies the branch separately.
local request_id,status,stable="-","idle",0
local scheduled,job,submitted=false,nil,0
local function announce(ready)
    write("crown_menu.tsv",row("CCM3",session,seq,bit(ready),request_id,status,"END").."\n")
end
local function visible(b) return b and b:Visible(true) end
local function active(b)
    if not visible(b) then return false end
    local s=b:CurrentState()
    return s=="active" or s=="hover"
end
local gate
local function describe(state)
    if state~=gate then gate=state;log("menu state "..state) end
end
local function ui()
    if not registered or not core:is_frontend() or not core:is_ui_created() then describe("not created");return end
    local root=core:get_ui_root()
    local n=root and optional(function() return root:ChildCount() end)
    if type(n)~="number" then describe("root "..type(root).." children "..type(n));return end
    local loading=optional(function() return core:is_loading_screen_visible() end)
    if loading~=false then describe("loading "..tostring(loading):sub(1,32));return end
    if visible(find_uicomponent(root,"dialogue_box")) then describe("dialogue");return end
    describe("ready")
    return root
end
local function menu(root)
    if not root or not frontend.campaign_saves_exist() or visible(find_uicomponent(root,"load_save_game")) then return end
    local main=find_uicomponent(root,"main")
    if visible(main) and visible(find_uicomponent(main,"button_campaign")) and visible(find_uicomponent(main,"button_battle")) then return main end
end
local function report(phase)
    if job.last~=phase then log("load panel "..phase);job.last=phase end
end
local function stop(reason)
    log("load stopped "..reason)
    status=reason;job=nil;stable=0
end
local function press(btn,step)
    job.step=step;job.at=seq
    report(step)
    btn:SimulateLClick()
end
local function read_cell(item,k)
    local cell=find_uicomponent(item,k)
    if not cell then return "" end
    return cell:GetStateText() or "",cell:CurrentState()
end
local function normalized_date(value)
    local y,m,d,h,mm,s=value:match("^(%d%d%d%d)[/-](%d+)[/-](%d+)%s+(%d+):(%d+):(%d+)$")
    if y then return string.format("%s%02d%02d%02d%02d%02d",y,tonumber(m),tonumber(d),tonumber(h),tonumber(mm),tonumber(s)) end
end
local function check_list(panel)
    local list=find_uicomponent(panel,"savegames","listview","list_box")
    if not list or not visible(list) then report("wait for rows");return end
    local n=list:ChildCount()
    if n<1 then report("empty");return end
    if n>1000 then return stop("unavailable") end
    local found,count,selected,warning,pick=nil,0,0,false,-1
    local match_name,match_turn,match_date=0,0,0
    for i=0,n-1 do
        local item=UIComponent(list:Find(i))
        if visible(item) then
            local state=item:CurrentState()
            if state=="selected" or state=="selected_hover" then selected=selected+1;pick=i end
            local name,style=read_cell(item,"name")
            if name==job.title then
                match_name=match_name+1
                local turn=read_cell(item,"turn")
                local date=read_cell(item,"save_date")
                if tonumber(turn)==job.turn then
                    match_turn=match_turn+1
                    if normalized_date(date)==job.date then
                        match_date=match_date+1
                        if style=="invalid" or state=="invalid" then
                            log("load incompatible "..row(tostring(style),state))
                            return stop("incompatible")
                        end
                        warning=style=="invalid_build"
                        found=item;count=count+1
                    end
                end
                if not job.inspected then
                    log("load candidate "..row(tostring(style),state,tostring(turn),tostring(date):sub(1,32)))
                    job.inspected=true
                end
            end
        end
    end
    report(row("rows",n,match_name,match_turn,match_date,selected))
    if count>1 then return stop("unavailable") end
    if job.review and (not found or not warning or pick~=job.pick or selected~=job.selected) then return stop("refused") end
    if found and warning and not job.approved then
        if not job.review then
            job.review=seq;job.pick=pick;job.selected=selected
            status="version";log("load build warning "..request_id)
            return
        end
        local decision=read("crown_version.tsv")
        local sid,id,tick,answer=decision:match("^CCV1\t([%d%-]+)\t([a-f0-9%-]+)\t(%d+)\t([01])\tEND\n$")
        if sid~=session or id~=request_id or tonumber(tick)<job.review or tonumber(tick)>=seq or seq-tonumber(tick)>7 then return end
        if answer~="1" then return stop("cancelled") end
        job.approved=true;job.review=nil;job.start=seq;job.at=seq;status="selecting"
        log("load build acknowledged "..request_id)
    end
    if not found then
        if job.step=="verify" then return stop("refused") end
        if seq-job.at<3 then return end
        -- An older playthrough can be in a different group on the left.
        local groups=find_uicomponent(panel,"playthrough_list","list_box")
        if not groups or groups:ChildCount()>100 then return stop("unavailable") end
        for i=0,groups:ChildCount()-1 do
            local group=UIComponent(groups:Find(i))
            if active(group) and not job.visited[i] and read_cell(group,"dy_faction")==job.faction then
                job.visited[i]=true
                return press(group,"rows")
            end
        end
        return stop("unavailable")
    end
    local state=found:CurrentState()
    if state=="selected" or state=="selected_hover" then
        if selected~=1 then return stop("refused") end
        if job.step~="verify" then job.step="verify";job.at=seq;return end
        local load=find_uicomponent(panel,"button_confirm_load")
        if not active(load) then report("confirm disabled");return end
        -- Irreversible step: drop the job and announce before dispatching.
        log("load confirmed "..request_id)
        submitted=seq;job=nil;status="loading";announce(false)
        load:SimulateLClick()
    elseif job.step=="verify" then
        return stop("refused")
    elseif state=="unselected" or state=="hover" or state=="active" then
        return press(found,"verify")
    else
        return stop("incompatible")
    end
end
local function advance()
    if job.review then
        if seq-job.review>160 then return stop("cancelled") end
    elseif seq-job.start>25 or seq-job.at>9 then return stop("unavailable") end
    local root=ui()
    if not root then if job.review then return stop("refused") end;report("ui not ready");return end
    if job.step=="open" or job.step=="expand" then
        local main=menu(root)
        if not main then return stop("refused") end
        local load=find_uicomponent(main,"button_load_campaign")
        if active(load) then return press(load,"rows") end
        local campaign=find_uicomponent(main,"button_campaign")
        if job.step=="open" and active(campaign) then return press(campaign,"expand") end
        report("waiting for campaign")
        return
    end
    local panel=find_uicomponent(root,"load_save_game")
    if not visible(panel) then if job.review then return stop("refused") end;report("waiting for panel");return end
    check_list(panel)
end
local function menu_tick()
    seq=seq+1
    if status=="loading" then
        if seq-submitted<=45 then announce(false);return end
        status="unconfirmed";stable=0
    end
    if job then
        local ok,err=pcall(advance)
        if not ok then log(err);stop("refused") end
        announce(false);return
    end
    local root=ui()
    if menu(root) then stable=stable+1 else stable=0 end
    local ready=stable>=3
    local home=root and find_uicomponent(root,"main")
    crown_entry(visible(home) and visible(find_uicomponent(home,"button_campaign")) and visible(find_uicomponent(home,"button_battle")) and not visible(find_uicomponent(root,"load_save_game")))
    announce(ready)
    if not ready then return end
    local line=read("crown_load.tsv")
    if line=="" then return end
    local function check_ui(step)
        if type(optional(function() return root:ChildCount() end))~="number" then
            log("load interrupted at "..step)
            stop("refused");announce(false);return false
        end
        return true
    end
    if not check_ui("received") then return end
    local fields={}
    for value in string.gmatch(line,"[^\t\r\n]+") do fields[#fields+1]=value end
    if #fields~=10 or fields[10]~="END" or row(unpack(fields)).."\n"~=line then return end
    local v,sid,tick,stamp,id,name,turn,date,faction=unpack(fields)
    if v~="CCM3" or sid~=session or seen[id] or #id~=36 or not id:match("^[a-f0-9%-]+$") then return end
    seen[id]=true
    request_id=id
    if not check_ui("fields") then return end
    if not tick:match("^%d+$") or seq<=tonumber(tick) or seq-tonumber(tick)>5 then return end
    if not check_ui("heartbeat") then return end
    local issued=tonumber(stamp)
    local clock=now()
    if not check_ui("time") then return end
    if not issued or clock<1 or issued~=clock then return end
    if #name>600 or not name:match("^.+%.save$") or name:match("[/\\:%c%*%?%\"<>|]") or name:match("%.%.")
        or #turn>6 or not turn:match("^%d+$") or tonumber(turn)<1 or #date~=14 or not date:match("^%d+$") or #faction>300 then
        status="refused";announce(false);return
    end
    if not check_ui("validation") then return end
    local title=name:match("^(.+)%.%d+%.save$") or name:match("^(.+)%.save$")
    job={title=title,turn=tonumber(turn),date=date,faction=faction,visited={},step="open",at=seq,start=seq}
    status="selecting";stable=0
    log("load requested "..id)
    announce(false)
end
local function schedule()
    if scheduled then return end
    scheduled=true
    tm:repeat_real_callback(safe(menu_tick),550,"crown_frontend_load_v1")
end
log("menu v10.0")
if core.add_listener then
    core:add_listener("crown_load_screen","FrontendScreenTransition",true,safe(function(ctx)
        log("screen "..tostring(ctx.string):sub(1,65))
    end),true)
end
if core:is_ui_created() then safe(schedule)() else core:add_ui_created_callback(safe(schedule)) end

