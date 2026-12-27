--!strict

local function flash()
	local ok, err = pcall(tern.process.run, {
		"powershell.exe",
		"-NoProfile",
		"-NonInteractive",
		"-ExecutionPolicy",
		"Bypass",
		"-File",
		"flash.ps1",
	}, function(result, _cx)
		if result.status ~= 0 then
			tern.log.warn("flash.ps1 failed", result.stderr)
		end
	end)
	if not ok then
		tern.log.warn("flash.ps1 did not start", err)
	end
end

-- An agent reports waiting_input for a tool approval, a confirm dialog and a question.
tern.on("agent_state", function(ev, _cx)
	if ev.new == "waiting_input" then
		flash()
	end
end)

tern.on("agent_finished", function(ev, _cx)
	if ev.result == "done" or ev.result == "failed" then
		flash()
	end
end)
