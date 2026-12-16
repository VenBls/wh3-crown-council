        local helper=io.open("crown_council/CrownCouncil.exe","rb")
        if helper then helper:close() end
        if helper and os and type(os.execute)=="function" then
            local ok,code=pcall(os.execute,[[start "" /b ".\crown_council\CrownCouncil.exe" --game]])
            log("entry launch "..tostring(ok).." "..tostring(code))
        end
