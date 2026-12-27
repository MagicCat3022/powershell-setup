--!strict

-- Without the Ctrl watcher, presses closer together than this continue one cycle.
local CYCLE_MS = 1000

-- Tab ids, most recently focused first.
local recent: { number } = {}
-- The order frozen at the first press of a cycle, and the position reached in it.
local cycle: { number }? = nil
local position = 1
local last_press = -math.huge

-- Plugins get no key-release event, so a helper process reads the Ctrl key state.
-- Each "watch" line gets one "up" reply once Ctrl is released, which ends the cycle.
local watcher: Child? = nil
do
	local ok, child = pcall(tern.process.spawn, {
		"powershell.exe",
		"-NoProfile",
		"-NonInteractive",
		"-ExecutionPolicy",
		"Bypass",
		"-File",
		"ctrl-watch.ps1",
	}, {
		stdout = function(line, _cx)
			if line == "up" then
				cycle = nil
			end
		end,
		exit = function(_result, _cx)
			watcher = nil
		end,
	})
	if ok then
		watcher = child
	else
		tern.log.warn("Ctrl watcher did not start; cycles end after a pause", child)
	end
end

local function cycling(): boolean
	if cycle == nil then
		return false
	end
	return watcher ~= nil or tern.now() - last_press <= CYCLE_MS
end

local function remove(list: { number }, tab: number)
	local i = table.find(list, tab)
	if i then
		table.remove(list, i)
	end
end

tern.on("focus", function(ev, _cx)
	if cycling() then
		-- Only the tab the cycle lands on moves to the front; the tabs it passed keep their places.
		local order = table.clone(cycle :: { number })
		remove(order, ev.tab)
		table.insert(order, 1, ev.tab)
		recent = order
		return
	end
	cycle = nil
	remove(recent, ev.tab)
	table.insert(recent, 1, ev.tab)
end)

tern.on("tab_closed", function(ev, _cx)
	remove(recent, ev.tab)
	if cycle then
		remove(cycle, ev.tab)
	end
end)

tern.command({
	id = "move_to_new_tab",
	title = "Move pane to new tab",
	icon = "terminal",
	run = function(cx)
		local pane = cx.session:focused()
		if pane == nil then
			return
		end
		local tab = cx.session:tab_of(pane)
		for _, info in cx.session:tabs() do
			if info.id == tab and info.panes < 2 then
				return
			end
		end
		local _, err = cx.layout:move_to_new_tab(pane, nil, { focus = true })
		if err then
			error(err)
		end
	end,
})

tern.command({
	id = "recent_tab",
	title = "Switch to recent tab",
	icon = "terminal",
	run = function(cx)
		local pane_of: { [number]: number } = {}
		for _, tab in cx.session:tabs() do
			pane_of[tab.id] = tab.pane
		end

		if not cycling() then
			local order: { number } = {}
			for _, id in recent do
				if pane_of[id] then
					table.insert(order, id)
				end
			end
			-- Tabs not focused since the plugin loaded follow, in tab bar order.
			for _, tab in cx.session:tabs() do
				if tab.pane and not table.find(order, tab.id) then
					table.insert(order, tab.id)
				end
			end
			local focused = cx.session:focused()
			local current = focused and cx.session:tab_of(focused)
			if current then
				remove(order, current)
				table.insert(order, 1, current)
			end
			cycle = order
			position = 1
			if watcher and not pcall(watcher.write, watcher, "watch\n") then
				watcher = nil
			end
		end
		last_press = tern.now()

		local order = cycle :: { number }
		if #order < 2 then
			return
		end
		position = position % #order + 1
		local tab = order[position]
		cx.layout:focus(pane_of[tab])
	end,
})
