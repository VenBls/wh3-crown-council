-- Crown Council / protocol 1. One fixed mailbox, no evaluated strings or desktop input.
local serial = 0
local seq, pending, seen = 0, nil, {}
local function now()
    if os and os.time then return os.time() end
    return 0
end
local function read(path,limit)
    local f = io.open(path, "r")
    if not f then return "" end
    local s = f:read(limit or 4096)
    f:close()
    return s or ""
end
local function write(path, text, mode)
    local f = io.open(path, mode or "w")
    if not f then return false end
    f:write(text)
    f:close()
    return true
end
local previous = tonumber(read("crown_counter.txt")) or 0
local started = now()
local session = tostring(started) .. "-" .. tostring(previous + 1)
local registered = write("crown_counter.txt", tostring(previous + 1))
local function log(msg) write("crown_debug.txt", session.." "..channel.." "..tostring(msg).."\n", "a") end
local function bit(v) if v==nil then return "-" end if v then return "1" end return "0" end
local function row(...) return table.concat({...}, "\t") end
local function optional(cb)
    local ok, v = pcall(cb)
    if ok then return v end
    return nil
end
local function receipt(id,code,view)
    local info=(view=="view-stable" or view=="view-changed" or view=="queue-by-force") and ("\t"..view) or ""
    write("crown_ack.tsv",row("CC1",session,id,code,seq)..info.."\n")
    log("ack "..id.." "..code)
end
local function check_command(faction,turn,token,active,apply)
    if pending then
        local ok, matched, view = pcall(pending.verify)
        if ok and matched then receipt(pending.id,"verified",view); pending=nil
        elseif seq-pending.at>=5 then receipt(pending.id,"unverified"); pending=nil end
        return
    end
    if not registered or not active then return end
    local line=read("crown_command.tsv")
    if line=="" then return end
    local fields={}
    for s in string.gmatch(line,"[^\t\r\n]+") do fields[#fields+1]=s end
    local ver,sid,tok,side,round,tick,expiry,id,op,target,arg,finish=unpack(fields)
    if #fields~=12 or ver~="CC1" or sid~=session or tok~=token or side~=faction or round~=tostring(turn)
        or finish~="END" or seen[id] or not string.match(id,"^[a-f0-9%-]+$") or not tonumber(tick)
        or not tonumber(expiry) or (arg~="0" and arg~="1") then return end
    -- The desktop may observe our new frame before this function starts.
    -- Leave same-frame messages for the next tick instead of burning the ID.
    if seq==tonumber(tick) then return end
    seen[id]=true
    if seq-tonumber(tick)>7 or seq<tonumber(tick) or now()<1 or now()>tonumber(expiry) or tonumber(expiry)-now()>12 then
        receipt(id,"expired"); return
    end
    local ok, verify=pcall(apply,op,target,arg=="1",id)
    if not ok then log(verify); receipt(id,"unverified")
    elseif type(verify)=="function" then pending={id=id,verify=verify,at=seq}
    else receipt(id,"refused") end
end
local function emit(faction,turn,token,active,gold,income,lines,apply,battle_choice)
    seq=seq+1
    active=active and registered and now()>0
    local h=row("CC1",channel,session,token,faction,turn,seq,bit(active),gold,income)
    lines[#lines+1]=row("END",seq)
    write("crown_state.tsv", h.."\n"..table.concat(lines,"\n").."\n")
    check_command(faction, turn, token,active or (battle_choice and registered and now()>0),apply)
end
local last_error
local function safe(fn)
    return function(...)
        local ok,err=pcall(fn,...)
        if not ok and last_error~=tostring(err) then log(err);last_error=tostring(err) end
    end
end
log("loaded")
write("crown_state.tsv", "inactive\n")

