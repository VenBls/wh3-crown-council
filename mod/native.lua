-- Single-player TWUI. Only the companion can validate and publish a game order.
local native_chat={}
do
    local frame,input,opened,focused,hooked,web,terminal
    local mode,serial,who,service="default",0,"议会秘书","连接中"
    local request,token,phase,started,last_reply,warning,bound_turn
    local topic,last_draft,streamed=0,nil,false
    local wake,notice_until,tip=false,0,""
    local view,card,portrait,screen,key,last_nav,loading={},nil,nil,"chat","",nil,false
    local paste_click,poll_paste,reset_paste
    local saved_draft,model_draft
    local beat=channel=="campaign" and 1 or channel=="battle" and 0.5 or 0.55
    local function notice(text)
        tip=text;notice_until=seq+math.ceil(2.9/beat)
    end
    --[[local_paste]]
    local examples={
        frontend={"高等精灵开局，先扩军还是先发展港口？","说说你刚才建议的风险和备选方案。","举个例子，说明前三回合怎么安排。"},
        campaign={"当前国库和每回合收支如何？先办哪件事？","哪些边境值得留意？只说已知的事实。","如果保留一笔应急金，哪些建设可以等？"},
        battle={"可见敌军有哪些兵种？该怎么部署？","我军两翼有什么风险？骑兵该如何机动？","现在战况怎样？哪些部队需要轮换？","让骑兵在外围机动","让骑兵开启守卫模式","把骑兵编为机动组，负责掩护侧翼","解散机动组"}
    }
    local history,at,page={},0,1
    local labels={}
    local title={frontend="王冠议会",campaign="御前议事",battle="战场传令"}
    -- Each scene declares its visible controls. Hidden controls are also
    -- excluded from hit handling, including during a mailbox round trip.
    local ui={nodes="" --[[native_nodes]]
        ,buttons={} --[[native_buttons]]
        ,cache={},xy={},assets={},visible={},roll={},stats={},threads={}}
    local function child(key)
        if not ui.cache[key] then ui.cache[key]=find_uicomponent(frame,"ccn_"..key) end
        return ui.cache[key]
    end
    native_chat.stats=function(a,b,c)
        -- Short-lived, client-side observations. A change in the number of
        -- visible units is not evidence that a hidden enemy spawned or died.
        if channel=="battle" and opened and ui.watch and ui.sample and seq-ui.sample<=3 then
            local old=ui.stats
            local text
            if c==0 and (old[3] or 0)>0 then text="当前无受托部队"
            elseif b and b>0 and old[2]==0 then text="我军开始接战"
            elseif a and old[1] and a>old[1] then text="视野内敌军增加 "..(a-old[1]).." 队"
            elseif b and old[2] and b-old[2]>=2 then text="我军接战增至 "..b.." 队" end
            if text and seq>=(ui.flashUntil or 0) then
                ui.flash=text;ui.flashUntil=seq+8
            end
        end
        ui.stats={a,b,c}
        ui.sample=seq
    end
    local function texture(id,path)
        if ui.assets[id]==path then return end
        local image=child(id)
        if image and image.SetImagePath then
            pcall(function()image:SetImagePath("ui/crown_council/"..path..".png",0,false) end)
        end
        ui.assets[id]=path
    end
    local function glow(id,on)
        if not id or not ui.buttons[id] then return end
        texture(id,"desk/"..ui.buttons[id][on and 2 or 1])
    end
    local function hover(id)
        if id==ui.hover then return end
        if ui.hover then glow(ui.hover,false) end
        ui.hover=nil
        if id and ui.visible[id] and ui.buttons[id] then ui.hover=id;glow(id,true) end
    end
    local quick={
        campaign={"查看收支","边境军情","建设取舍","议定优先级"},
        battle={"辨认敌军","两翼风险","战况速报","骑兵机动"},
        frontend={"开局方针","反对意见","三回合计划","认识顾问"}
    }
    examples.campaign[4]="只讨论。按当前局势，列出今天最该优先处理的一件事和原因。"
    examples.frontend[4]="说说你的职责和判断事情的方式。"
    local extra={"外围机动","开启守卫","编为一组","解散编组"}
    local icons={
        campaign={"coins","shield","castle","flag"},
        frontend={"flag","speak","scroll","people"},
        battle={"eye","shield","swords","arrow"},
        orders={"arrow","shield","people","flag"},
        ["秘书"]={"coins","shield","castle","book"},
        ["博学"]={"book","swords","people","scroll"},
        ["顾问"]={"quill","eye","speak","scroll"},
        ["内政"]={"coins","shield","castle","scroll"},
        ["外交"]={"mail","swords","people","quill"},
        ["军事"]={"swords","eye","arrow","shield"},
        ["将军"]={"flag","eye","people","arrow"},
        ["科技"]={"book","swords","star","coins"},
        ["组织"]={"people","eye","quill","scroll"},
        ["地方"]={"globe","shield","castle","coins"}
    }
    local follow={"请结合刚才的答复，说出最大的风险和应对办法。","只讨论，请给出眼下最值得做的一步和理由。"}
    local special={
        ["秘书"]={{"查看收支",examples.campaign[1]},{"边境军情",examples.campaign[2]},{"建设取舍",examples.campaign[3]},{"寻访智囊","给朕找个通晓中古战锤各族历史的智囊。"}},
        ["博学"]={{"我族起源","讲讲我族的来历，挑一件最值得记住的事。"},{"诸族旧怨","我族与哪一族有旧怨？这段历史因何而起？"},{"名将轶事","挑一位我族的传奇领主，讲一段他的往事。"},{"本局大事","本局有哪些已核实的大事？请别和传说混在一起。"}},
        ["顾问"]={{"擅长什么","你擅长什么，有何独到的见解？"},{"眼下局势","从你的专长看，当前最重要的问题是什么？"},{"唱个反调","从你的专长出发，说一条容易被我们忽略的反面意见。"},{"实际建议","只作咨询。给一个我今天就能采用的建议。"}},
        ["内政"]={{"收支余量","算算扣除预留款后的可用预算，给一个取舍。"},{"城防缺口","只讨论，哪座城市最缺防御？理由是什么？"},{"先建哪里","先建什么最值得？只给一项和预算依据。"},{"预留多少","当前保留多少应急金合理？"}},
        ["外交"]={{"最近变局","最近哪条外交消息最影响我们？"},{"谁会翻脸","相邻势力中，谁最可能与我们交恶？"},{"潜在盟友","眼下最适合拉拢谁，为什么？"},{"谈判底线","下一场谈判，有什么条件不能轻易让步？"}},
        ["军事"]={{"兵力对比","哪条战线最吃紧？只按已经掌握的情报判断。"},{"边境威胁","目前看得见的敌军中，谁最危险？"},{"援军去向","哪支部队最值得增援，为什么？"},{"补给休整","哪些部队应先休整？"}},
        ["将军"]={{"军团现状","你麾下哪支部队最需要照顾？"},{"前线敌情","你周围有确认的威胁吗？"},{"补员建议","如果给你招募预算，你最想补什么？"},{"行军建议","只讨论，你建议下回合往哪里去？"}},
        ["科技"]={{"研究进度","当前研究进展如何？"},{"军备短板","下一项能改善军备的研究是什么？"},{"优先课题","只讨论，你建议优先哪项科技？"},{"民生收益","什么研究最能缓解当前的经济压力？"}},
        ["组织"]={{"人员编制","现有班子里，哪个职责最缺人？"},{"用人风险","现在哪些职责可能互相冲突？"},{"举荐人选","只讨论，你最想举荐谁？有什么理由？"},{"精简议席","如果精简议席，你认为谁应当列席？"}},
        ["地方"]={{"辖区近况","你辖区的当务之急是什么？"},{"当地风险","辖区内最值得警惕的事是什么？"},{"建设规划","只讨论，你想优先修建什么？"},{"预算缺口","你的辖区最缺哪一笔钱？"}}
    }
    local function speciality()
        if channel=="campaign" and screen=="chat" then return special[view[16]] end
    end
    local function draftFor(i)
        if ui.orders then return examples.battle[i+3] end
        local set=speciality()
        return set and set[i][2] or examples[channel][i]
    end
    local function hint(id,text)
        if id=="slim" then return "缩成随行小窗" end
        if id=="menu" then return text=="更多 ·" and "有事项待批。也可在这里查看记录或调整模型。" or "批件、设置与会谈记录" end
        if id=="recall" then return "立即收回受托部队" end
        if id=="tools" then return "草稿、话题与交办" end
        if id=="portrait" then return "切换内置与个人肖像" end
        if id=="rotate" then return "下一组列席者" end
        if id=="aside" then return "在私聊中接着谈。不会发送例会草稿。" end
        if text=="寻访智囊" then return "先拟一句委托。可改成想找的专长，发送后按内政策略聘任。" end
        if text=="查典籍" then return "查看本次答复附带的相关条目，不发消息。" end
    end
    local function action_tip(id,text)
        if id=="send" then
            if text=="应用" then return "只应用当前范围的模型 ID。请勿粘贴密钥。" end
            if text=="回执中" then return "指令已经发出，正在等候实机核验。" end
            return nil
        end
        if id=="order" then
            if text=="重置" then return "清除此范围的模型和推理档位。不会重置审批策略。" end
            return "明确交办草稿中的任务，按审批策略执行。主菜单只咨询。"
        end
        if id=="topic" then return "浏览可选话题，只填入草稿。" end
        if id=="model" then return "设置全局或当前人物的对话模型与推理强度。" end
        if id=="one" or id=="two" then
            if text=="全自动" or text=="仅重大" or text=="逐项批" then return "循环切换审批策略，立即应用到新指令。" end
        end
        if id~="one" and id~="two" and id~="three" then return nil end
        if text=="下个模型" then return "切换本机 Codex 模型，立即保存。列表末尾回到继承。" end
        if text=="填写模型名" then return "在输入框填写模型 ID 后点应用。不要输入地址和密钥。" end
        if text:match("^范围 ") then return "选择全局或此人，不改变已保存的设置。" end
        if text:match("^推理 ") then return "切换推理档位，立即保存。更高档位可能增加用时和消耗。" end
        if text=="绘制头像" then return "为此人单独绘制肖像。使用当前在线服务，可能消耗额度。" end
        if text=="批准过回合" then return "按刚才的游戏提醒和未结事项结束本回合。若有变化会停止执行。" end
        if text=="批准切换" then return "仅允许本次使用原生面板。可能切换镜头或选中目标。" end
        if text=="立即收回" then return "中止副官的持续指挥，归还受托部队。" end
        if text=="允许切面板" then return "点击后保持当前视角。需要打开游戏面板的指令将留待处理。" end
        if text=="保持视角" then return "点击后允许为指令切换原生面板，可能改变游戏视角。" end
        if text:match("^内政 ") or text:match("^战场 ") then return "循环切换此类新指令的审批方式。全自动、仅重大、逐项批。" end
        if text=="全员发言" then return "请当前会议的所有成员依次汇报。只听取意见。" end
        if text=="下位发言" then return "只请下一位成员发言。" end
        return nil
    end
    local function put(id,value)
        if labels[id]==value then return end
        local box=child(id)
        if not box then return end
        local label=find_uicomponent(box,"button_txt") or box
        label:SetStateText(value,"")
        local hint=hint(id,value) or action_tip(id,value)
        if hint or ui.buttons[id] then box:SetTooltipText(hint or "","",true) end
        labels[id]=value
    end
    local function focus(on)
        if input then pcall(function() input:StealInputFocus(on) end) end
        focused=on
    end
    local function hide()
        focus(false)
        opened=false;wake=false
        if reset_paste then reset_paste() end
        if phase=="hello" then
            phase=nil;request=nil;token=nil
            write("crown_chat.tsv","")
        end
        if frame then pcall(function() frame:SetVisible(false) end) end
    end
    local function literal(s)
        return (s:gsub("[%c]"," "):gsub("%[","［"):gsub("%]","］"))
    end
    -- The retail Lua runtime has no utf8 library. Never cut through a glyph.
    local function wrap(text,limit)
        local lines,line,width,digits={},"",0,""
        local function part(glyph,w)
            local tail=glyph=="，" or glyph=="。" or glyph=="；" or glyph=="：" or glyph=="？" or glyph=="！" or glyph=="、" or glyph=="」" or glyph=="）"
            if width>0 and width+w>limit and not (tail and width<=limit) then
                table.insert(lines,line)
                line="";width=0
            end
            line=line..glyph
            width=width+w
        end
        -- Keep short numbers intact, including treasury and unit counts.
        for pos,glyph in string.gmatch(text,"()(.[\128-\191]*)") do
            local nextByte=text:byte(pos+1)
            local joined=#digits>0 and (glyph=="," or glyph==".") and nextByte and nextByte>=48 and nextByte<=57
            if (joined or glyph:match("^%d$")) and #digits<16 then digits=digits..glyph
            else
                if #digits>0 then part(digits,#digits);digits="" end
                part(glyph,#glyph>1 and 2 or 1)
            end
        end
        if #digits>0 then part(digits,#digits) end
        table.insert(lines,line)
        return lines
    end
    -- Native image metrics can change opacity at runtime even when the game
    -- cannot mount a new PNG. Materialise only on first use, then reuse.
    local strips,cells,pixels,painted,awaiting,retries={},{},nil,nil,nil,0
    local function strip_visibility(on)
        for i=1,#strips do strips[i]:SetVisible(on) end
    end
    local function draw_face(key,body)
        local left,top=frame:Position()
        for row=1,128 do
            local part=strips[row]
            if not part then
                part=core:get_or_create_component("ccn_strip_"..row,"ui/templates/crown_strip.twui.xml",frame)
                if not part then error("no strip") end
                part:SetVisible(false)
                part:SetInteractive(false)
                local dots={}
                for col=1,32 do
                    local dot=find_uicomponent(part,"ccn_cell_"..col)
                    if not dot or dot:NumCurrentStateImages()~=5 then error("invalid cell") end
                    dots[col]=dot
                end
                part:PropagatePriority(181)
                strips[row]=part;cells[row]=dots
            end
            part:MoveTo(left+28+((row-1)%2)*64,top+83+math.floor((row-1)/2)*2)
            local dots=cells[row]
            local slice=string.sub(body,(row-1)*384+1,row*384)
            local i=0
            for alpha in string.gmatch(slice,"%d%d%d") do
                i=i+1
                local n=tonumber(alpha)
                if not n or n>255 then error("invalid colour") end
                dots[(i-1)%32+1]:SetCurrentStateImageOpacity(math.floor((i-1)/32)+1,n)
            end
            if i~=128 then error("missing colour") end
        end
        strip_visibility(ui.visible.face==true)
        ui.stripOn=ui.visible.face==true
        painted=key;pixels=body
        log("native portrait applied")
    end
    local function preview_face()
        if not awaiting or not opened then return end
        retries=retries+1
        if retries>12 then
            awaiting=nil
            notice("本次无法显示肖像，已保留原画")
            log("native portrait timeout")
            return
        end
        local found,data
        if painted==awaiting and pixels then found=awaiting;data=pixels
        else
            local f=io.open("crown_face.tsv","rb")
            if not f then return end
            local payload=f:read(50000) or ""
            f:close()
            found,data=payload:match("^CCF1\t([a-f0-9]+)\t(%d+)\tEND\r?\n$")
            if found~=awaiting or not data or #data~=49152 then return end
        end
        awaiting=nil
        local ok=pcall(draw_face,found,data)
        if not ok then
            pcall(strip_visibility,false)
            notice("肖像已存档，本次显示原画")
            log("native portrait unavailable "..#strips)
        end
    end
    local function render_face(seat)
        local path=seat and seat[2] or view[5] or "emp/0"
        if not path:match("^[a-z]+/%d%d?$") then path="emp/0" end
        local custom=seat and "" or view[6] or ""
        local tag=path..custom
        if portrait==tag then return end
        awaiting=nil
        pcall(strip_visibility,false)
        local image=child("face")
        if image and image.SetImagePath then
            pcall(function()image:SetImagePath("ui/crown_council/"..path..".png",0,false) end)
        end
        if #custom==64 and custom:match("^[a-f0-9]+$") then
            awaiting=custom;retries=0
        end
        portrait=tag
    end
    local modes={roster="名册",chat="私谈",card="人物",hall="例会",orders="批件",log="记录",setup="设置",profile="模型"}
    local function busy()
        return phase=="issued" or phase=="busy" or phase=="stream" or phase=="sending"
    end
    local function pages(item)
        return math.max(1,math.ceil(#item.lines/6),math.ceil(#item.ask/2))
    end
    local function trim(text,n)
        local t=text or ""
        local parts=wrap(t,n)
        if #parts==1 then return parts[1] end
        -- Reserve a full glyph for the ellipsis before measuring. Trimming
        -- afterwards can turn the last digit of a sum into a different sum.
        local head=wrap(t,n-2)[1]:gsub("%s+$","")
        for _,p in ipairs({"，","。","、","；","：","！","？"}) do
            if head:sub(-#p)==p then return head:sub(1,-#p-1).."…" end
        end
        return head.."…"
    end
    local function val(n,default)
        return view[n] and view[n]~="-" and view[n] or default or ""
    end
    local function place(id,x,y,text)
        local box=child(id)
        if not box then return end
        local pos=x*1024+y
        if ui.xy[id]~=pos then
            box:MoveTo(ui.x+x,ui.y+y)
            ui.xy[id]=pos
        end
        if text then put(id,text) end
        if not ui.visible[id] then box:SetVisible(true) end
        ui.next[id]=true
    end
    local function complete()
        for id in pairs(ui.visible) do
            if not ui.next[id] then
                if id==ui.hover then hover(nil) end
                child(id):SetVisible(false)
            end
        end
        if not ui.next.input and focused then focus(false) end
        local paintedHere=ui.next.face and portrait and painted and painted==val(6) and not awaiting
        if ui.stripOn~=paintedHere then strip_visibility(paintedHere==true);ui.stripOn=paintedHere end
        ui.visible=ui.next
    end
    local function facepath(path)
        if path and path:match("^[a-z]+/%d%d?$") then return path end
        return "emp/0"
    end
    local function floorSeat()
        if screen~="hall" or ui.overlay or ui.detail then return end
        local target=ui.point or ((phase=="sending" or phase=="busy") and ui.calling)
        if target then
            for _,seat in ipairs(ui.roll) do if seat[1]==target then return seat end end
        end
    end
    local function paintMain()
        local seat=floorSeat()
        local waiting=screen=="hall" and (phase=="sending" or phase=="busy") and not loading
        local chair=not seat and not ui.overlay and ((screen=="hall" or screen=="log") and val(19)=="1" or waiting)
        place("rim",17,72)
        if chair or phase=="hello" and not view[5] then place("seal",28,83)
        else
            place("face",28,83)
            render_face(seat)
        end
        place("person",12,225,trim(seat and seat[3] or chair and "你" or val(3,"议会"),16))
        place("office",12,250,trim(seat and seat[4] or chair and (channel=="battle" and "主帅" or "主持人") or val(4,"正在连接"),17))
        if seat or waiting then return end
        if (screen~="hall" or ui.overlay or ui.detail or val(12)=="" or val(12)=="1/1") and phase~="hello" then
            place("mode",28,279,service=="-" and "会谈服务" or service.." · 切换")
        end
    end
    local function facts()
        local values=ui.sample and seq-ui.sample<=3 and ui.stats or {}
        if channel=="campaign" then
            return {"国库  "..(values[1] or "—"),"净入  "..(values[2] or "—"),"第 "..cm:model():turn_number().." 回合"}
        end
        if channel=="battle" then
            return {"可见敌军  "..(values[1] or "—"),"接战  "..(values[2] or "—"),"受托  "..(values[3] or "—")}
        end
        return {"主菜单","独立会谈","仅咨询"}
    end
    local function busyText()
        if phase=="issued" then return "已传令，等待游戏确认" end
        if phase=="hello" then return "正在连接本机伴侣" end
        if phase=="nav" then return "正在读取" end
        if phase=="sending" then return "已送达" end
        if phase=="stream" then return val(3,"对方").." 正在回复" end
        if phase=="stopping" then return "正在停止" end
        if phase=="busy" then
            if loading and screen=="card" and last_nav=="two" then return "正在绘制肖像" end
            if screen=="hall" and not loading then
                local seat=floorSeat()
                return seat and (seat[3].." 正在思考") or "等待列席者发言"
            end
            return loading and "正在处理" or val(3,"对方").." 正在思考"
        end
        if phase=="error" then return warning or "请重新连接" end
    end
    local function monitor(item)
        place("watch",0,0)
        texture("watch","desk/watch_"..facepath(view[5]):match("^([a-z]+)/"))
        place("tiny",22,58);texture("tiny",facepath(view[5]))
        local name=val(3,"议会")
        local title=name.." · "..val(4,"随行")
        place("watchTitle",25,10,#wrap(title,18)==1 and title or trim(name,16))
        if channel=="battle" then place("recall",195,10,"收回") end
        place("restore",268,10,"展开")
        place("hide",358,10,"")
        local t=facts()
        local stats=table.concat(t,"  ")
        if channel=="campaign" then
            local budget=(t[1].."    "..t[2]):gsub("  "," ")
            local full=budget.."   "..cm:model():turn_number().."回合"
            stats=#wrap(full,32)==1 and full or budget
        elseif channel=="battle" then
            stats=stats:gsub("可见敌军","敌军")
            if #wrap(stats,32)>1 then stats=stats:gsub("  "," ") end
        end
        place("watchStats",99,60,trim(stats,32))
        local line=busyText() or (item and item.lines[1]) or (channel=="battle" and "等候军令" or "随时听候吩咐")
        if item and item.summary and not busyText() then
            line=item.summary
        elseif item and not busyText() then
            line=table.concat(item.lines,"",1,math.min(2,#item.lines))
            for _,title in ipairs({"殿下，","陛下，","主帅，","大人，","阁下，"}) do
                if line:sub(1,#title)==title then line=line:sub(#title+1);break end
            end
            local short=line:match("^(.-。)")
            if short and #wrap(short,32)==1 then line=short end
        end
        if ui.flash and seq<ui.flashUntil and seq>=(ui.protectedUntil or 0) and not busyText() then line=ui.flash end
        place("watchLine",99,90,trim(line,32))
    end
    local function top()
        place("deck",0,0)
        texture("deck","desk/desk_"..facepath(view[5]):match("^([a-z]+)/"))
        local section={card="人物卡",log="会谈记录",roster="人物名册",setup="议会设置",profile="对话模型",orders="批件与回执",hall=channel=="battle" and "临阵军议" or "本回合例会"}
        local name=channel=="battle" and "战术厅" or val(14,title[channel])
        place("title",64,15,trim(ui.overlay=="menu" and "议会事务" or ui.overlay=="service" and "会谈服务" or ui.overlay=="sources" and "本地典籍" or section[screen] or name,14))
        if ui.overlay=="prompts" then place("switch",228,17,"返回")
        elseif not ui.overlay and not ui.detail and screen~="chat" and screen~="card" and screen~="log" and screen~="orders" then place("chat",228,17,"私聊")
        elseif not ui.overlay and not ui.detail and screen=="chat" and channel~="frontend" then place("slim",228,17,"随行") end
        if channel=="battle" then place("recall",301,17,"收回") end
        if screen~="roster" or ui.overlay then place("roster",371,17,"人物") end
        if screen~="hall" or ui.overlay then place("hall",445,17,channel=="battle" and "军议" or "例会") end
        if ui.overlay~="menu" then place("menu",519,17,val(15,"0")=="0" and "更多" or "更多 ·") end
        place("hide",596,17,"")
    end
    local function info(text)
        local status=notice_until>seq and tip or busyText() or text
        if status and status~="" then place("progress",26,322,trim(status,66)) end
    end
    local function compose()
        place("input",21,347)
        place("tools",443,347,"")
        if paste_click then place("paste",487,347,"粘贴") end
        place("send",549,347,phase=="issued" and "回执中" or busy() and "停止" or not token and phase=="error" and "重连" or screen=="profile" and "应用" or "发送")
    end
    local function editing()
        place("erase",183,274,"删字")
        place("clear",289,274,"清空")
        if screen~="profile" then place("topic",395,274,"话题") end
        if screen=="profile" or channel~="frontend" and not ui.point then
            place("order",503,274,screen=="profile" and "重置" or channel=="battle" and "下令" or "交办")
        end
    end
    local function privateInfo()
        if ui.tools then return "编辑草稿 · 再点加号返回" end
        if channel=="campaign" and val(16)=="秘书" and topic==4 and last_draft then return "可改专长 · 发送后按内政策略聘任" end
        if val(16)=="博学" or val(16)=="顾问" then
            return service=="离线" and "本地查阅   ·   切换模型可深入交谈" or "仅咨询   ·   私聊记录随本档保存"
        end
        if ui.orders or channel=="battle" and topic==4 and last_draft then return "命令草稿 · 发送后按审批策略执行，机动可能接敌" end
        if channel=="frontend" then return focused and "仅咨询" or "" end
        return val(13,"会谈")..(focused and "   ·   提问只讨论" or "")
    end
    local function choices()
        local labels=ui.orders and extra or quick[channel]
        local set=speciality()
        local symbols=ui.orders and icons.orders or set and icons[view[16]] or icons[channel]
        for i=1,4 do
            local id="quick"..i
            ui.buttons[id]=ui.buttons["topic_"..symbols[i]] or ui.buttons[id]
            glow(id,ui.hover==id)
            place(id,187+(i-1)%2*222,155+math.floor((i-1)/2)*62,set and set[i][1] or labels[i])
        end
        if ui.tools then editing()
        elseif ui.orders then place("topic",517,274,"问军情")
        elseif channel=="battle" then place("topic",517,274,"骑兵令")
        end
        if not ui.tools and channel=="battle" then place("meta",189,278,ui.orders and "起草骑兵命令" or "可直接下令或先询问") end
    end
    local function brief(item,y,n)
        if not item then return end
        for i=1,n do
            local line=item.lines[i]
            if not line then break end
            if i==n and #item.lines>n then line=trim(line.."……",44) end
            place("line"..i,186,y+(i-1)*25,line)
        end
    end
    local function private(item)
        local scholar=val(16)=="博学" or val(16)=="顾问"
        if channel=="frontend" then
            place("sender",187,76,"主菜单  ·  仅咨询")
            place("rule1",185,114)
        else
            place("stats",184,75)
            for i,t in ipairs(facts()) do place("stat"..i,187+(i-1)*146,77,t) end
        end
        if not item or ui.overlay=="prompts" then
            place("ask1",188,121,ui.orders and "让骑兵做什么？" or channel=="battle" and "主帅，先看哪一处？" or val(16)=="博学" and "想听哪一段往事？" or scholar and "今天想问什么？" or "今天先议哪件事？")
            if channel=="frontend" and service=="离线" and not ui.tools then place("meta",189,278,"点左侧切换到 Codex 聊开局") end
            choices()
        else
            place("quote",185,127)
            place("ask1",197,131,trim("你   "..table.concat(item.ask),45))
            local visitor=item.visitor
            if visitor then
                place("tiny",189,173);texture("tiny",facepath(visitor[2]))
                place("setting1",270,169,trim(visitor[3].." · "..visitor[4],30))
                place("help1",270,201,"特聘顾问   ·   随时可请教")
                place("ask2",187,239,trim(visitor[5] or item.lines[1] or "",44))
            else brief(item,168,4) end
            if ui.tools then editing()
            elseif not busy() then
                place("follow1",185,275,visitor and "单独请教" or scholar and "接着讲" or "再谈风险")
                place("follow2",319,275,visitor and "看人物卡" or scholar and "查典籍" or "下一步呢")
                if visitor or #item.lines>4 or #item.ask>1 or #history>1 then place("read",527,275,"展开")
                else place("topic",527,275,"换话题") end
            end
        end
        info(privateInfo())
        compose()
    end
    local function menu()
        place("sender",186,76,"要处理什么？")
        local t=tonumber(view[15]) or 0
        place("orders",187,125,"批件"..(t>0 and "  ·  "..t or "与回执"))
        place("setup",409,125,"审批与模型")
        place("archive",187,189,"私谈记录")
        place("advisor",409,189,channel=="battle" and "找副官" or "找秘书")
        place("prompts",187,253,"快捷话题")
        if channel~="battle" then place("web",409,253,"网页全览") end
        info("")
        place("back",269,350,"返回")
    end
    local function serviceMenu()
        place("sender",186,78,"选择本场的会谈服务")
        place("one",186,138,"默认服务")
        place("two",332,138,"Codex")
        place("three",478,138,"离线简报")
        place("orders",186,201,"OpenAI API")
        place("setup",408,201,"兼容 API")
        place("line1",186,264,"在政务终端设置模型、档位与密钥。")
        info("当前使用 "..service)
        place("back",269,350,"返回")
    end
    local function roster()
        place("rosterHeading",20,67,"点选人物私谈")
        for i,person in ipairs(ui.roll) do
            local x=27+(4-#ui.roll)*76+(i-1)*152
            place("seat"..i,x,100,"")
            place("photo"..i,x+14,113);texture("photo"..i,facepath(person[2]))
            place("name"..i,x+2,232,trim(person[3],14))
            place("role"..i,x+2,259,trim(person[4],16))
            local mark=person[1]==key and "当前" or person[5]=="1" and "列席" or ""
            place("tag"..i,x+2,280,mark)
        end
        local counts=val(12,"1/1")
        if not ui.roll[1] then place("rosterHeading",20,153,"名册暂不可用，请重连。") end
        if counts~="1/1" then
            place("prev",42,350,"上页")
            place("page",121,352,counts)
            place("next",240,350,"下页")
        end
        place("card",504,350,"人物卡")
        info("")
    end
    local function browse(y,before,after)
        local pos=val(12)
        local i,n=pos:match("^(%d+)/(%d+)$")
        if not n or n=="1" then return end
        place("prev",26,y,before)
        place("page",102,y+2,i.." / "..n)
        place("next",217,y,after)
    end
    local function details(item)
        local count=item and pages(item) or 1
        page=math.max(1,math.min(page,count))
        place("sender",185,71,trim(card and val(10) or item and item.speaker or who,40))
        if item then
            local ix=math.min(page-1,math.floor((#item.ask-1)/2))*2
            for i=1,2 do place("ask"..i,188,107+(i-1)*24,item.ask[ix+i] or "") end
            place("rule1",185,158)
            for i=1,6 do place("line"..i,185,162+(i-1)*25,item.lines[(page-1)*6+i] or "") end
        end
        local before=page>1 or not card and at>1
        local after=page<count or not card and at<#history
        if before then place("prev",29,350,page>1 and "上页" or "上轮") end
        place("page",104,352,page.."/"..count.." 页")
        if after then place("next",220,350,page<count and "下页" or "下轮") end
        place("back",508,350,"返回")
        if not card then info(at.."/"..#history.." 轮") else info(val(12)) end
    end
    local function rolecard(item)
        place("sender",186,74,trim(val(11,val(4)),39))
        place("rule1",185,114)
        local job=val(16)
        if job~="" then
            brief({lines=wrap(job,46)},132,3)
        else brief(item,132,3) end
        place("read",185,219,"看履历")
        if channel~="frontend" then
            place("portrait",308,219,"换像")
            place("two",467,218,val(8,"绘制头像"))
        end
        if channel=="frontend" then place("two",469,218,val(8,"看记录")) end
        place("three",467,271,val(9,"加入例会"))
        place("meta",186,277,view[9]=="退出例会" and "已列席" or "未列席")
        browse(350,"上位","下位")
        place("one",486,349,"与其私聊")
        info(val(17))
    end
    local function library(item)
        local sheets=item and item.sources or {}
        page=math.max(1,math.min(page,#sheets))
        local leaf=sheets[page]
        place("sender",186,74,leaf and trim(leaf.title,42) or "没有匹配的原文")
        place("rule1",185,114)
        if leaf then
            for i=1,6 do
                local line=leaf.lines[leaf.offset+i]
                if line then place("line"..i,186,136+(i-1)*25,line) end
            end
            place("meta",186,286,leaf.title:match("^本档见闻") and "本档记录" or "游戏原文节选   ·   供核对")
        else
            place("line1",186,142,"本地典籍未收录或没有找到相关条目。")
            place("line2",186,174,"可以换用人物、地名或神器的中文全名。")
        end
        if page>1 then place("prev",29,350,"上页") end
        if #sheets>0 then place("page",104,352,page.." / "..#sheets) end
        if page<#sheets then place("next",220,350,"下页") end
        place("back",508,350,"回到答复")
    end
    local function meetingPanel(item)
        local slides=math.max(1,math.ceil(#ui.roll/5))
        local named=floorSeat()
        local waiting=phase=="sending" or phase=="busy"
        ui.rollPage=math.min(slides,ui.rollPage or 1)
        local start=(ui.rollPage-1)*5
        for i=1,5 do
            local seat=ui.roll[start+i]
            local x=188+(i-1)*55
            if seat then
                local id="member"..i
                place(id,x,79)
                texture(id,facepath(seat[2]))
                if ui.titles[id]~=seat[1] then
                    child(id):SetTooltipText(seat[3].." · "..seat[4],"",true)
                    ui.titles[id]=seat[1]
                end
                if named and named[1]==seat[1] then place("halo",x-4,75)
                elseif not named and not waiting and seat[5]=="1" then place("speaking",x-4,75) end
            end
        end
        if slides>1 then place("rotate",461,78,"") end
        if not busy() and not named then place("read",527,81,"详情") end
        place("rule1",185,131)
        if waiting and item and item.pending then
            place("quote",185,153)
            place("ask1",197,157,trim("你   "..table.concat(item.ask),45))
        elseif named then
            place("sender",186,152,trim("请"..named[3].."发言",42))
            place("line1",186,196,"听取简报，或在下方直接提问。")
        else brief(item,146,4) end
        if ui.tools then editing()
        elseif not busy() then
            if named then
                place("two",186,267,"点名汇报")
                place("aside",332,267,"单独谈谈")
                place("three",478,267,"取消点名")
            elseif val(16):match("休会") and channel~="battle" then place("three",478,267,"复会")
            else
                place("two",186,267,"下位发言")
                place("one",332,267,"全员发言")
                if channel~="battle" then place("three",478,267,"散会") end
            end
        end
        local pos=val(12)
        if pos~="" and pos~="1/1" and not busy() and not named then
            place("older",20,279,"上")
            place("place",58,279,pos)
            place("newer",126,279,"下")
        end
        info(named and "只请这一位回答" or val(16,"议事")..(val(16):match("休会") and "" or "   ·   点头像请一人发言"))
        compose()
    end
    local function decision(item)
        local logbook=screen=="log"
        place("sender",186,74,trim(val(10,logbook and "会谈记录" or "批件"),40))
        place("ask1",187,109,trim(val(11),46))
        place("rule1",185,139)
        brief(item,149,4)
        if logbook or item and (#item.lines>4 or #item.ask>1) then place("read",186,271,"全文") end
        if not logbook then
            place("two",332,270,val(8,"例会"))
            place("one",478,270,val(7,"刷新回执"))
        end
        browse(350,"上一条","下一条")
        place("back",506,350,"去私聊")
        info(val(17))
    end
    local function settings()
        local tags={"内政审批","战场审批","游戏视角"}
        local help={"预算、建设与过回合","调动、接敌与持续委任","需要切换面板时如何处理"}
        for i,id in ipairs({"one","two","three"}) do
            local y=80+(i-1)*77
            place("setting"..i,190,y,tags[i])
            place("help"..i,190,y+29,help[i])
            place(i==1 and "civil" or id,475,y+7,(val(6+i):gsub("^内政 ",""):gsub("^战场 ","")))
            if i<3 then place("rule"..i,185,y+62) end
        end
        info("本机保存 · 仅影响新指令")
        place("rules",35,349,"审批细则")
        place("model",480,349,"模型档位")
    end
    local function profile()
        place("sender",186,76,trim(val(10,"对话模型"),41))
        place("rule1",185,113)
        local desc=wrap(val(11),46)
        for i=1,3 do place("line"..i,186,126+(i-1)*24,desc[i] or "") end
        if view[7]=="返回设置" then
            place("line3",186,231,"点击肖像下方的服务键切换。")
            info("离线简报不调用模型")
            place("back",504,350,"返回设置")
            return
        end
        place("one",186,211,val(7,"范围"))
        place("two",332,211,val(8,"下个模型"))
        place("three",478,211,val(9,"推理"))
        if ui.tools then editing()
        else
            place("read",185,274,"说明")
            place("order",319,274,"重置")
            place("back",507,274,"返回设置")
        end
        info("仅填模型 ID，请勿输入密钥")
        compose()
    end
    local function show()
        if not opened then return end
        local item=card or history[at]
        ui.next={}
        if ui.watch then
            monitor(item)
        else
            top()
            if screen~="roster" or ui.overlay then paintMain() end
            if ui.overlay=="menu" then menu()
            elseif ui.overlay=="service" then serviceMenu()
            elseif ui.overlay=="sources" then library(item)
            elseif ui.detail then details(item)
            elseif screen=="roster" then roster()
            elseif screen=="setup" then settings()
            elseif screen=="profile" then profile()
            elseif screen=="orders" or screen=="log" then decision(item)
            elseif screen=="card" then rolecard(item)
            elseif screen=="hall" then meetingPanel(item)
            else private(item) end
            if phase=="error" and not token then
                if not ui.next.send then place("focus",527,271,"重连") end
                info(warning)
            end
        end
        complete()
    end
    local function post(action,text)
        serial=serial+1
        local turn=channel=="campaign" and cm:model():turn_number() or 0
        local data=row("CCN1",channel,session,seq,turn,serial,action,mode,token or "-",text or "-","END").."\n"
        if #data>3500 or not write("crown_chat.tsv",data) then
            phase="error";warning="消息过长或写入失败，请缩短后重试。"
            return false
        end
        request=tostring(serial)
        last_reply=nil
        started=seq
        return true
    end
    local function connect(start)
        token=nil
        bound_turn=channel=="campaign" and cm:model():turn_number() or 0
        warning=nil
        service="连接中";phase="hello"
        wake=post("hello","desk2") and start or false
    end
    local function update_view(meta,state,answer)
        if meta then
            local fields={}
            for text in string.gmatch(meta,"[^|]+") do fields[#fields+1]=text end
            if (#fields==13 or #fields==19) and modes[fields[1]] then
                local changed=key~=fields[2]
                if fields[1]=="profile" and screen~="profile" then
                    saved_draft=input:GetStateText() or ""
                    input:SetStateText("","")
                elseif fields[1]~="profile" and screen=="profile" then
                    input:SetStateText(saved_draft or "","")
                    saved_draft=nil;model_draft=nil
                elseif state=="view" and screen=="profile" and model_draft then
                    if model_draft==(input:GetStateText() or "") then input:SetStateText("","") end
                    model_draft=nil
                end
                if changed and key~="" then
                    ui.drafts=ui.drafts or {}
                    ui.threads[key]={messages=history,at=at}
                    ui.drafts[key]=fields[1]=="profile" and saved_draft or (input:GetStateText() or "")
                    if fields[1]~="profile" then input:SetStateText(ui.drafts[fields[2]] or "","") end
                    topic=0;last_draft=nil
                end
                view=fields;screen=fields[1];key=fields[2]
                if screen=="roster" or screen=="hall" then
                    ui.roll={}
                    for entry in val(18):gmatch("[^;]+") do
                        local a,b,c,d,e=entry:match("^([a-f0-9]+),([a-z]+/%d%d?),([^,]+),([^,]+),([01])$")
                        if a and #a==12 and #ui.roll<(screen=="hall" and 40 or 4) then ui.roll[#ui.roll+1]={a,b,c,d,e} end
                    end
                end
                if screen~="hall" then ui.point=nil;ui.rollPage=1 end
                if state=="view" or state=="ready" then
                    if ui.openPrompts and screen=="chat" then ui.overlay="prompts" end
                    ui.openPrompts=false
                    if val(17)~="" and state=="view" and last_nav and last_nav~="recall" then notice(val(17)) end
                end
                if state=="ready" then card=nil end
                if changed then
                    local last=history[#history]
                    if last and last.pending then history={last};at=1
                    elseif ui.threads[key] then
                        history=ui.threads[key].messages;at=ui.threads[key].at
                    else history={};at=0 end
                    page=1
                end
                if state=="view" then
                    page=1
                    if screen=="chat" then
                        card=nil
                        if last_nav=="recall" then
                            history[#history+1]={ask={"收回指挥权"},speaker="战场回执",lines=wrap(literal(answer),46),summary=val(17)~="" and literal(val(17)) or nil}
                            if #history>32 then table.remove(history,1) end
                            at=#history
                        end
                    else
                        local subject=view[11]=="-" and " " or view[11]
                        card={lines=wrap(literal(answer),46),ask=wrap(literal(subject),46)}
                    end
                end
            end
        end
    end
    local function poll_reply()
        if not request then return end
        local s=read("crown_chat_reply.tsv",24576)
        local state
        if s~="" and s~=last_reply then
            local v,sid,id,next_state,link,person,source,answer,ending=s:match("^([^\t]+)\t([^\t]+)\t([^\t]+)\t([^\t]+)\t([^\t]+)\t([^\t]+)\t([^\t]+)\t([^\t]+)\t([^\r\n]+)\r?\n$")
            local meta=ending and ending:match("^([^\t]+)\tEND$")
            if v=="CCN1" and sid==session and id==request and (ending=="END" or meta) then
                last_reply=s
                state=next_state
                phase=state
                if state=="stream" then streamed=true end
                token=link~="-" and link or nil
                service=source
                who=person
                update_view(meta,state,answer)
                if state=="ready" or state=="error" or state=="view" then warning=answer else warning=nil end
                if not busy() then loading=false;ui.calling=nil end
                if state=="error" then
                    ui.openPrompts=false
                    model_draft=nil
                    if card then notice(answer) end
                end
                local item=history[#history]
                if item and item.pending and state~="ready" then
                    item.lines=wrap(literal(answer),46)
                    if state=="done" and meta and screen=="chat" and val(17)~="" then item.summary=literal(val(17)) end
                    if state=="done" and meta and screen=="chat" then
                        local code,face,name,post=val(18):match("^([a-f0-9]+),([a-z]+/%d%d?),([^,;]+),([^,;]+),[01]$")
                        if code and #code==12 then item.visitor={code,face,name,post,val(11)~="" and literal(val(11)) or nil} end
                        local book=val(11):match("^B1:(.*)$")
                        if book and (val(16)=="博学" or val(16)=="顾问") then
                            item.sources={}
                            for entry in book:gmatch("[^;]+") do
                                local heading,body=entry:match("^([^,]+),(.+)$")
                                if body then
                                    local lines=wrap(literal(body),46)
                                    for first=1,#lines,6 do
                                        table.insert(item.sources,{title=literal(heading),lines=lines,offset=first-1})
                                    end
                                end
                            end
                        end
                    end
                    item.speaker=person.."   ·   "..source
                    item.pending=busy()
                end
                if not busy() then
                    if channel=="battle" then
                        ui.flash=nil
                        ui.protectedUntil=(state=="done" or state=="view" and last_nav=="recall") and seq+12 or 0
                    end
                    request=nil
                    write("crown_chat_reply.tsv","")
                end
                write("crown_chat.tsv","")
                if state=="done" or state=="ready" or state=="error" then
                    log("native "..state.." "..serial.." bytes "..#answer.." lines "..(item and #item.lines or 0).." stream "..bit(streamed))
                end
            end
        end
        -- Let the existing companion answer first. The panel can draw
        -- before the optional cold start and never needs the browser.
        if opened and wake and request and phase=="hello" and seq-started>=2 then
            wake=false
            --[[native_companion]]
        end
        if request and (seq-started)*beat>(busy() and (loading and 225 or 130) or 18) then
            request=nil;token=nil;phase="error";service="-";warning="伴侣未响应，请重连。"
            write("crown_chat.tsv","")
            local item=history[#history]
            if item and item.pending then item.pending=false;item.lines={warning} end
        end
    end
    local function send(force,speech)
        focus(false)
        if phase=="issued" then notice("已传令，等待回执");return end
        if busy() then
            if token and post("cancel") then phase="stopping" end
            return
        end
        if not token then if not request then connect(true) end;return end
        if request then return end
        local text=speech or input:GetStateText() or ""
        text=text:gsub("[%c]"," "):gsub("^%s+",""):gsub("%s+$","")
        local lower=text:lower()
        if lower:find("%f[%w_]sk%-[%w_%-]+") or lower:find("bearer%s+%S+") or lower:find("github_pat_") or lower:find("gh[pousr]_") or lower:find("api[_ %-]?key%s*[:=]") or (#text>=44 and text:match("^[%w_%.%+%=%-]+$")) then
            if not speech then input:SetStateText("","") end
            notice("密钥请填入政务终端的服务设置");return
        end
        if screen=="profile" then
            if reset_paste then reset_paste() end
            if force then
                if post("nav","reset") then loading=true;phase="nav";last_nav="reset" end
            elseif text=="" then focus(true)
            elseif #text>119 or not text:match("^[%w][%w%:%._/%-]*$") or text:lower():match("^sk%-") or text:match("//") or text:lower():match("^https?:") or text:lower():match("^gh[pousr]_") or text:lower():match("^github_pat_") or text:match("%.%.") then
                notice("仅可填模型 ID，不能填密钥和地址")
            elseif post("model",text) then
                loading=true;phase="nav";last_nav="model"
                model_draft=input:GetStateText() or ""
            end
            return
        end
        if text=="" then focus(true);return end
        if #text>2000 then phase="error";warning="消息过长，请缩短后重试。";return end
        if screen=="hall" and ui.point then
            if force then notice("点名时请直接发送，或先取消点名");return end
            if text:match("@") or text:match("＠") then notice("请保留一种点名方式");return end
            if not post("to",ui.point.."."..text) then return end
            ui.calling=ui.point
            ui.point=nil
        elseif not post(channel=="frontend" and "say" or force and "order" or "talk",text) then return end
        card=nil;loading=false
        if reset_paste then reset_paste() end
        history[#history+1]={ask=wrap(literal(text),46),speaker=who,lines={"……"},pending=true}
        if #history>32 then table.remove(history,1) end
        at=#history;page=1
        phase="sending"
        last_draft=nil;streamed=false;topic=0
        if not speech then input:SetStateText("","") end
        log("native sent "..serial.." bytes "..#text)
    end
    local function navigate(action)
        local recall=action=="recall" or action=="three" and (view[9]=="立即收回")
        if recall then action="recall" end
        if request and not recall then notice("请稍候，或停止本次回复");return end
        if not token then connect(true);return end
        if reset_paste then reset_paste() end
        if not post("nav",action) then return end
        if recall then
            local item=history[#history]
            if item and item.pending then item.pending=false;item.lines={"已停止，优先收回指挥权。"} end
        end
        last_nav=action
        loading=true;phase="nav"
        if screen=="hall" and (action=="one" or action=="two") then
            card=nil;loading=false
            local q=action=="one" and "请全员依次汇报本轮要务。" or "请下一位汇报。"
            history[#history+1]={ask={q},speaker="例会",lines={"……"},pending=true}
            if #history>32 then table.remove(history,1) end
            at=#history;page=1;phase="sending"
        end
    end
    local function reset_view()
        ui.overlay=nil;ui.tools=false;ui.detail=false;ui.orders=false;page=1
    end
    local function draft(text,index)
        local old=input:GetStateText() or ""
        if old~="" and old~=last_draft then notice("草稿已保留，清空后再选话题");return end
        if reset_paste then reset_paste() end
        input:SetStateText(text,"")
        topic=index or 0;last_draft=text
        ui.tools=false;ui.overlay=nil;ui.orders=false
        if channel=="battle" and topic>=4 then
            notice(topic==4 and "机动草稿，接近后可能主动接敌" or "指令草稿，发送后按策略办理")
        end
    end
    local function click(id)
        if not opened then return end
        local k=id:match("^ccn_(.+)$")
        if not k then if focused then focus(false);show() end;return end
        if not ui.visible[k] then return end
        notice_until=0
        local overlay=ui.overlay
        local pos=tonumber(k:match("^seat(%d)$"))
        local member=tonumber(k:match("^member(%d)$"))
        local choice=tonumber(k:match("^quick(%d)$"))
        if k~="input" then focus(false) end
        if k=="input" then focus(true)
        elseif k=="hide" then hide();return
        elseif k=="slim" then ui.watch=true;ui.flash=nil;ui.flashUntil=nil
        elseif k=="restore" then ui.watch=false
        elseif k=="recall" then
            reset_view()
            if last_nav~="recall" or not request then navigate("recall") end
        elseif k=="focus" then if not request then reset_view();connect(true) end
        elseif k=="web" then hide();web();return
        elseif k=="send" or k=="order" then
            if k=="order" and busy() then notice("请等本次回复结束")
            else reset_view();send(k=="order") end
        elseif k=="menu" then
            reset_view()
            if overlay~="menu" then ui.overlay="menu" end
        elseif k=="back" or k=="switch" then
            if ui.detail or overlay then reset_view()
            elseif screen=="profile" then navigate("setup")
            else navigate("chat") end
        elseif k=="mode" then
            if request then notice("请稍候，或停止本次回复")
            else reset_view();if overlay~="service" then ui.overlay="service" end end
        elseif overlay=="service" and (k=="orders" or k=="setup") then
            if terminal then terminal(k=="orders" and "openai" or "compatible",key);return end
        elseif overlay=="service" and (k=="one" or k=="two" or k=="three") then
            local next_mode=k=="one" and "default" or k=="two" and "codex" or "offline"
            reset_view()
            if not request then mode=next_mode;connect(false) end
        elseif member and screen=="hall" then
            local seat=ui.roll[(ui.rollPage-1)*5+member]
            if val(16):match("休会") then notice("先复会再点名")
            elseif seat and not request then
                if ui.point==seat[1] then ui.point=nil else ui.point=seat[1] end
                ui.tools=false
            end
        elseif k=="rotate" then ui.rollPage=ui.rollPage%math.ceil(#ui.roll/5)+1
        elseif k=="two" and screen=="hall" and ui.point then
            if not request then send(false,"请简要汇报当前局势与下一步建议。") end
        elseif k=="three" and screen=="hall" and ui.point then
            ui.point=nil;ui.tools=false
        elseif (k=="aside" or k=="face" or k=="chat") and screen=="hall" and ui.point and not overlay then
            reset_view()
            navigate("seat."..ui.point)
        elseif k=="older" or k=="newer" then navigate(k=="older" and "prev" or "next")
        elseif k=="civil" then navigate("one")
        elseif k=="tools" then
            ui.tools=not ui.tools
            if ui.tools then ui.overlay=nil;ui.orders=false end
        elseif k=="paste" and paste_click then paste_click()
        elseif k=="erase" or k=="clear" then
            if reset_paste then reset_paste() end
            local old=input:GetStateText() or ""
            local shorter=old:gsub(".[\128-\191]*$","")
            input:SetStateText(k=="clear" and "" or shorter,"")
            last_draft=nil;topic=0
        elseif k=="follow1" or k=="follow2" then
            local item=history[at]
            if item and item.visitor then
                reset_view()
                navigate((k=="follow1" and "meet." or "bio.")..item.visitor[1])
            elseif val(16)=="博学" or val(16)=="顾问" then
                if k=="follow1" then draft("请接着刚才的话题，补充一个具体细节和出处。")
                elseif not request then reset_view();ui.overlay="sources" end
            else draft(follow[tonumber(k:sub(-1))]) end
        elseif choice then draft(draftFor(choice),choice+(ui.orders and 3 or 0))
        elseif k=="topic" or k=="prompts" then
            local tactical=channel=="battle" and not ui.tools and not ui.orders and k=="topic" and labels[k]=="骑兵令"
            reset_view()
            if screen=="chat" then ui.overlay="prompts";ui.orders=tactical
            elseif screen=="hall" then draft(examples[channel][1],1)
            else ui.openPrompts=true;navigate("chat") end
        elseif k=="read" or k=="rules" then
            reset_view();ui.detail=true
        elseif k=="prev" or k=="next" then
            if overlay=="sources" then
                page=page+(k=="prev" and -1 or 1)
            elseif ui.detail then
                local item=card or history[at]
                local count=item and pages(item) or 1
                if k=="prev" and page>1 then page=page-1
                elseif k=="next" and page<count then page=page+1
                elseif not card and k=="prev" and at>1 then at=at-1;page=pages(history[at])
                elseif not card and k=="next" and at<#history then at=at+1;page=1 end
            else navigate(k) end
        elseif pos and ui.roll[pos] then
            navigate("seat."..ui.roll[pos][1])
        elseif k=="face" or k=="card" or k=="hall" or k=="setup" or k=="roster" or k=="orders" or k=="one" or k=="two" or k=="three" or k=="chat" or k=="archive" or k=="model" or k=="advisor" or k=="portrait" then
            reset_view()
            if k=="face" and screen=="card" then ui.detail=true
            elseif k=="roster" and screen=="roster" then navigate("chat")
            elseif k=="two" and screen=="profile" and view[8]=="填写模型名" then focus(true)
            else navigate(k=="archive" and "log" or k=="model" and "profile" or k=="face" and "card" or k) end
        end
        show()
    end
    local function guard(fn)
        local ok=pcall(fn)
        if not ok then
            hide()
            request=nil;token=nil;phase="error"
            warning="面板异常，请重新打开。"
            log("native ui error "..serial)
        end
    end
    local function open(root,launch)
        if opened then hide();return end
        web=launch
        frame=core:get_or_create_component("crown_dialog","ui/templates/crown_chat.twui.xml",root)
        if not frame then error("cannot create chat panel") end
        frame:SetVisible(true)
        frame:PropagatePriority(180)
        local w,h=core:get_screen_resolution()
        ui.x=channel=="frontend" and math.floor((w-650)/2) or 12
        ui.y=math.max(8,math.floor((h-410)/2))
        frame:MoveTo(ui.x,ui.y)
        reset_view()
        labels={};portrait=nil
        ui.watch=false;ui.hover=nil;ui.titles={}
        ui.xy={};ui.cache={};ui.visible={};ui.assets={};ui.stripOn=nil
        for id in ui.nodes:gmatch("%S+") do
            local part=child(id)
            if part then
                part:SetVisible(false)
                local low=id=="deck" or id=="watch"
                local image=id=="rim" or id=="stats" or id=="quote" or id:match("^rule%d$")
                local high=id=="halo" or id=="speaking" or id:match("^role%d$") or id:match("^name%d$") or id:match("^photo%d$") or id:match("^tag%d$")
                part:PropagatePriority(low and 179 or image and 180 or high and 183 or id=="face" and 180 or 182)
                if ui.buttons[id] then
                    part:SetInteractive(true)
                    glow(id,false)
                end
                if id=="face" or id:match("^member%d$") then part:SetInteractive(true) end
            end
        end
        strip_visibility(false)
        input=child("input")
        if not input or not child("line1") then error("missing chat layout children") end
        input:PropagatePriority(182);input:SetInteractive(true)
        if not hooked then
            core:add_listener("crown_chat_click","ComponentLClickUp",function(ctx)
                return opened and ctx.string~="crown_council_entry"
            end,function(ctx) guard(function() click(ctx.string) end) end,true)
            core:add_listener("crown_chat_hover","ComponentMouseOn",function(ctx)
                return opened and (ui.hover~=nil or ctx.string:match("^ccn_"))
            end,function(ctx) pcall(hover,ctx.string:match("^ccn_(.+)$")) end,true)
            hooked=true
        end
        opened=true;focus(false)
        if not request then connect(true) end
        show()
        log("native visible "..row(frame:Position()).." input "..row(input:Position()))
    end
    native_chat.open=function(root,launch,desk)terminal=desk;guard(function() open(root,launch) end)end
    native_chat.dismiss=function()mode="default";hide()end
    native_chat.update=function(allow)
        if not opened and not request then return end
        guard(function()
            if opened and (not allow or not frame:Visible(true)) then hide() end
            if opened and channel=="campaign" and bound_turn~=cm:model():turn_number() then
                local item=history[#history]
                if item and item.pending then item.pending=false;item.lines={"战役已进入下一回合，本轮交谈已中止。"} end
                request=nil
                connect(false)
            end
            poll_reply()
            if poll_paste then poll_paste() end
            show()
            if awaiting and ui.visible.face then pcall(preview_face) end
        end)
    end
end
