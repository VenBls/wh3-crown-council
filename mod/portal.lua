-- A player click is the only source of launch requests. No paths, arguments
-- or web addresses are ever taken from a mailbox, savegame or other mod.
local crown_entry
do
    local key="crown_council_entry"
    local installed=false
    local shown,caption,logged,warning
    -- Game timestamps can advance in 128-second float steps. Use the real-time
    -- heartbeat for button timing, never the OS timestamp or simulation speed.
    local last_click,nonce,serial=-100,nil,0
    local beat=channel=="campaign" and 1 or channel=="battle" and 0.5 or 0.55
    local names={frontend="王冠议会",campaign="王冠议会",battle="战术厅"}
    local hints={
        frontend="打开本机王冠议会，选择战役或查阅编年史。",
        campaign="在网页召集本次战役的议会，批复政令，查阅编年史。",
        battle="在网页打开本场战术厅。委任副官需另行批准。"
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
    local function request()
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
    local function display(allow)
        if not registered or not core or not core:is_ui_created() then return end
        local root=holder()
        if not root or type(root:ChildCount())~="number" then shown=false;return end
        local button=find_uicomponent(root,key)
        if not allow or core:is_loading_screen_visible() then
            if button and shown then button:SetVisible(false) end
            shown=false
            return
        end
        if not button then
            button=core:get_or_create_component(key,"ui/templates/square_medium_text_button.twui.xml",root)
            if not button then return end
            shown=false
            caption=nil
        end
        if not installed then
            core:add_listener("crown_entry_listener","ComponentLClickUp",function(ctx)
                return ctx.string==key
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
            if channel=="frontend" then px,py=math.floor(x/2-66),y-62 end
            if channel=="battle" then px,py=12,92 end
            button:MoveTo(px,py)
            button:SetTooltipText(hints[channel].." 仅在点击时唤起。","",true)
            button:SetVisible(true)
            shown=true
            if logged~=size then
                local a,b=button:Position()
                local w,h=button:Dimensions()
                log("entry v9.7 "..row(x,y,a,b,w,h))
                logged=size
            end
        end
        local text=names[channel]
        if nonce then
            local age=(seq-last_click)*beat
            if age>22 or age<0 then nonce=nil
            elseif read("crown_open_ack.tsv")==row("CCE1",nonce,"opened","END").."\n" then
                if age<5 then text="议会已打开" else nonce=nil end
            elseif age<12 then text="正在唤起…"
            else text="请启动伴侣" end
        end
        if caption~=text then label(button,text) end
    end
    crown_entry=function(allow)
        local ok,err=pcall(display,allow)
        if not ok and warning~=tostring(err) then log("entry error "..tostring(err));warning=tostring(err) end
    end
end
