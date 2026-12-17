-- A player click is the only source of launch requests. No paths, arguments
-- or web addresses are ever taken from a mailbox, savegame or other mod.
local crown_entry
do
    local key="crown_council_entry"
    local quick="crown_chat_entry"
    local terminal_nonce,last_terminal,quick_caption=nil,-100,nil
    local installed=false
    local shown,caption,logged,warning
    -- Game timestamps can advance in 128-second float steps. Use the real-time
    -- heartbeat for button timing, never the OS timestamp or simulation speed.
    local last_click,nonce,serial=-100,nil,0
    local beat=channel=="campaign" and 1 or channel=="battle" and 0.5 or 0.55
    local names={frontend="原生快聊",campaign="议会快聊",battle="战术快聊"}
    local hints={
        frontend="在游戏中与议会秘书私谈。",
        campaign="在游戏中向当前战役的秘书咨询。",
        battle="在游戏中向本场副官询问军情。"
    }
    -- The frontend routes pointer events to its active screen. A sibling of
    -- that screen may still be painted but will never receive a mouse event.
    local function holder()
        local root=core:get_ui_root()
        if channel=="frontend" then return find_uicomponent(root,"main") end
        return root
    end
    local function label(button,text)
        local item=find_uicomponent(button,"button_txt") or button
        item:SetText(text,"")
        caption=text
    end
    local function open_web()
        if not registered or not shown or now()<1 or seq<1 or (seq-last_click)*beat<2.5 then return end
        if channel=="campaign" and cm:is_multiplayer() then return end
        if channel=="battle" and (bm:is_multiplayer() or bm:is_benchmarking_mode()) then return end
        local root=holder()
        if not root then return end
        local button=find_uicomponent(root,key)
        if not button or not button:Visible(true) then return end
        log("entry hit "..button:CurrentState())
        last_click=seq
        serial=serial+1
        nonce=session.."-"..tostring(serial)
        if not write("crown_open.tsv",row("CCE1",channel,session,seq,now(),nonce,"END").."\n") then
            nonce=nil
            return
        end
        log("entry request "..nonce)
        -- Local builds add an optional, fixed launcher here. The Workshop
        -- build only signals an existing companion and never starts a program.
        --[[local_council_portal]]
        label(button,"正在唤起…")
    end
    local function available()
        if not shown or not registered or seq<1 or now()<1 then return end
        if channel=="campaign" and cm:is_multiplayer() then return end
        if channel=="battle" and (bm:is_multiplayer() or bm:is_benchmarking_mode() or optional(function() return bm:is_replay() or bm:is_spectator() end)) then return end
        return holder()
    end
    local function terminal(page,target)
        if not available() or (seq-last_terminal)*beat<0.75 then return end
        if page~="chat" and page~="openai" and page~="compatible" and page~="settings" then return end
        if channel=="frontend" or not target or #target~=12 or not target:match("^[a-f0-9]+$") then target="-" end
        serial=serial+1
        terminal_nonce=session.."-"..tostring(serial)
        last_terminal=seq
        if not write("crown_terminal.tsv",row("CCT1",channel,session,seq,now(),terminal_nonce,page,target,"END").."\n") then
            terminal_nonce=nil
            return
        end
        log("terminal request "..page)
        if native_chat and native_chat.dismiss then native_chat.dismiss() end
        --[[terminal_companion]]
    end
    local function request()
        local root=available()
        if root and native_chat then native_chat.open(root,open_web,terminal) end
    end
    local function display(allow)
        if native_chat then native_chat.update(allow and core and core:is_ui_created() and not core:is_loading_screen_visible()) end
        if not registered or not core or not core:is_ui_created() then return end
        local root=holder()
        if not root or type(root:ChildCount())~="number" then shown=false;return end
        local button=find_uicomponent(root,key)
        local extra=find_uicomponent(root,quick)
        if not allow or core:is_loading_screen_visible() then
            if button and shown then button:SetVisible(false) end
            if extra and shown then extra:SetVisible(false) end
            shown=false
            return
        end
        if not button then
            button=core:get_or_create_component(key,"ui/templates/square_medium_text_button.twui.xml",root)
            if not button then return end
            shown=false
            caption=nil
        end
        if not extra then
            extra=core:get_or_create_component(quick,"ui/templates/square_medium_text_button.twui.xml",root)
            if not extra then return end
            shown=false;quick_caption=nil
        end
        if not installed then
            core:add_listener("crown_entry_listener","ComponentLClickUp",function(ctx)
                return ctx.string==key
            end,safe(function() terminal("chat") end),true)
            core:add_listener("crown_quick_listener","ComponentLClickUp",function(ctx)
                return ctx.string==quick
            end,safe(request),true)
            installed=true
        end
        local x,y=core:get_screen_resolution()
        local offset=128
        if channel=="campaign" then
            -- Keep our small entry clear of the campaign advisor's portrait
            -- and dismissal button. Other channels have separate safe areas.
            local bottom=optional(function()
                local close=find_uicomponent(root,"advice_interface","button_close")
                if close and close:Visible(true) then
                    local _,top=close:Position()
                    local w,h=close:Dimensions()
                    return math.floor(math.max(top+h+16,0.43*y))
                end
            end)
            if bottom then offset=math.min(bottom,math.floor(y*0.66)) end
        end
        local size=row(x,y,offset)
        if not shown or logged~=size then
            if channel=="frontend" then button:PropagatePriority(105);button:SetInteractive(true) end
            button:SetCanResizeWidth(true)
            button:SetCanResizeHeight(true)
            button:Resize(132,36)
            local px,py=12,offset
            if channel=="frontend" then px,py=math.floor(x/2-127),y-62 end
            if channel=="battle" then px,py=12,92 end
            button:MoveTo(px,py)
            button:SetTooltipText("打开政务终端，进入当前场景的群聊、私聊与指挥。","",true)
            button:SetVisible(true)
            if channel=="frontend" then extra:PropagatePriority(105) end
            extra:SetInteractive(true)
            extra:SetCanResizeWidth(true)
            extra:SetCanResizeHeight(true)
            extra:Resize(116,34)
            if channel=="frontend" then extra:MoveTo(px+138,py+1) else extra:MoveTo(px+8,py+39) end
            extra:SetTooltipText(hints[channel].." 使用游戏内的小面板。","",true)
            extra:SetVisible(true)
            shown=true
            if logged~=size then
                local a,b=button:Position()
                local w,h=button:Dimensions()
                log("entry v10.0 "..row(x,y,a,b,w,h))
                logged=size
            end
        end
        local text="政务终端"
        if terminal_nonce then
            local age=(seq-last_terminal)*beat
            local reply=read("crown_terminal_ack.tsv")
            if age>18 or age<0 or reply==row("CCT1",terminal_nonce,"opened","END").."\n" then terminal_nonce=nil
            elseif age>9 or reply==row("CCT1",terminal_nonce,"failed","END").."\n" then text="检查伴侣"
            else text="正在唤起…" end
        end
        if caption~=text then label(button,text) end
        text=names[channel]
        if nonce then
            local age=(seq-last_click)*beat
            if age>22 or age<0 then nonce=nil
            elseif read("crown_open_ack.tsv")==row("CCE1",nonce,"opened","END").."\n" then
                if age<5 then text="议会已打开" else nonce=nil end
            elseif age<12 then text="正在唤起…"
            else text="请启动伴侣" end
        end
        if quick_caption~=text then
            local item=find_uicomponent(extra,"button_txt") or extra
            item:SetText(text,"")
            quick_caption=text
        end
    end
    crown_entry=function(allow)
        local ok,err=pcall(display,allow)
        if not ok and warning~=tostring(err) then log("entry error "..tostring(err));warning=tostring(err) end
    end
end
