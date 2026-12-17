    -- Only present in local builds. No clipboard data is passed to a shell,
    -- browser, chat service, file or debug log. The button fills the draft.
    local click_no,paste_key,paste_start,paste_before,paste_token=0,nil,0,nil,nil
    reset_paste=function()
        if paste_key then write("crown_paste.tsv","") end
        paste_key=nil;paste_before=nil;paste_token=nil
    end
    paste_click=function()
        if paste_key then return end
        if not token or request then notice("请等本次操作完成再粘贴");return end
        click_no=click_no+1
        paste_token=token
        paste_key=session.."-"..click_no
        paste_start=seq
        paste_before=input:GetStateText() or ""
        if not write("crown_paste.tsv",row("CCP1",paste_key,paste_token,"END").."\n") then
            reset_paste();notice("本地伴侣不可用");return
        end
        notice("正在读取粘贴内容")
    end
    poll_paste=function()
        if not paste_key or not opened then return end
        if token~=paste_token then reset_paste();return end
        if (seq-paste_start)*beat>6 then log("native paste timeout");reset_paste();notice("粘贴超时，请重试");return end
        local f=io.open("\\\\.\\pipe\\CrownCouncil.Paste."..paste_key.."."..paste_token,"rb")
        if not f then return end
        local line=f:read(4096) or ""
        f:close()
        local key,status,draft=line:match("^CCP1\t([%d%-]+)\t(%a+)\t([^\t\r\n]+)\tEND\r?\n$")
        local before=paste_before
        local valid=key==paste_key
        reset_paste()
        if not valid or status=="busy" then notice("粘贴失败，请重试");return end
        if status=="sensitive" then notice("密钥请填入政务终端的服务设置");return end
        if status=="empty" then notice("没有可粘贴的文字");return end
        if status~="ok" or #before+#draft>2000 then notice("文字过长，请分段粘贴");return end
        if before~=(input:GetStateText() or "") then notice("已保留新草稿，请重新粘贴");return end
        input:SetStateText(before..draft,"")
        last_draft=nil
        log("native paste delivered")
        notice("已粘贴，尚未发送")
    end
