-- Shows a tab-separated list from the helper. The first line holds the header cells.
-- History is a panel that the player opens. The other lists show a few rows and expand upward.
function Initialize()
	file = SKIN:GetVariable('Data') .. '\\' .. SELF:GetOption('File')
	kind = SELF:GetOption('Kind')
	rows = SELF:GetNumberOption('Rows')
	collapsed = SELF:GetNumberOption('Collapsed')
	lines = {}
	open = false
	offset = 0
	hovered = nil
	inside = false
	Load()
end

local function split(line)
	local cells = {}
	for cell in (line .. '\t'):gmatch('([^\t]*)\t') do cells[#cells + 1] = cell end
	return cells
end

local function set(meter, option, value)
	SKIN:Bang('!SetOption', meter, option, value)
end

local function item(i) return lines[i + offset + 1] end

function Load()
	local f = io.open(file, 'r')
	if not f then return end
	lines = {}
	for line in f:lines() do lines[#lines + 1] = split(line) end
	f:close()
	set('Header', 'Text', (lines[1] or {})[1] or '')
	if kind == 'history' then ShowHistory() else ShowList() end
	SKIN:Bang('!UpdateMeter', '*')
	SKIN:Bang('!Redraw')
end

function ShowHistory()
	-- The panel keeps its bottom edge on the player, so missing rows push its top down.
	SKIN:Bang('!SetVariable', 'Shift', 48 * (rows - math.max(1, math.min(rows, #lines - 1))))
	for i = 1, rows do
		local row = item(i)
		if row then
			set('Cover' .. i, 'ImageName', row[1] ~= '' and row[1] or SKIN:GetVariable('NoCover'))
			set('Title' .. i, 'Text', row[2])
			set('Status' .. i, 'Text', row[3])
		end
		if open then SKIN:Bang(row and '!ShowMeterGroup' or '!HideMeterGroup', 'Row' .. i) end
	end
end

function ShowList()
	local total = math.max(0, #lines - 1)
	if total <= collapsed then open = false end
	local shown = math.min(total, open and rows or collapsed)
	offset = math.max(0, math.min(offset, total - shown))
	local shift = 28 * (rows - math.max(collapsed, shown))
	SKIN:Bang('!SetVariable', 'Shift', shift)
	SKIN:Bang('!SetVariable', 'TileAlpha', SKIN:GetVariable('opacity2') + (open and 147 or 0))

	local more = total > collapsed
	set('Count', 'Text', (lines[1] or {})[2] or '')
	set('Count', 'X', more and 320 or 335)
	set('More', 'Arrow', open and '36,12.5 | LineTo 40.5,17 | LineTo 45,12.5' or '36,17 | LineTo 40.5,12.5 | LineTo 45,17')
	SKIN:Bang(more and '!ShowMeter' or '!HideMeter', 'More')

	local scrolls = open and total > shown
	if scrolls then
		local track = 28 * shown
		set('Thumb', 'Shape', string.format('Rectangle 346.5,%.1f,3,%.1f,1.5 | StrokeWidth 0 | Fill Color %s,110',
			48 + shift + track * offset / total, track * shown / total, SKIN:GetVariable('textcolor2')))
	end
	SKIN:Bang(scrolls and '!ShowMeter' or '!HideMeter', 'Thumb')

	for i = 1, rows do
		local row = i <= shown and item(i)
		if row then
			set('Dot' .. i, 'Colour', 'Fill Color ' .. row[1])
			set('Title' .. i, 'Text', row[2])
			set('Status' .. i, 'Text', i == hovered and '' or row[3])
		end
		-- The row under the cursor gives its title the full width.
		set('Title' .. i, 'W', i == hovered and 289 or 200)
		set('Cell' .. i, 'Colour', 'Fill Color 255,255,255,' .. (i == hovered and 30 or 1))
		SKIN:Bang(row and '!ShowMeterGroup' or '!HideMeterGroup', 'Row' .. i)
	end
end

local function redraw()
	ShowList()
	SKIN:Bang('!UpdateMeter', '*')
	SKIN:Bang('!Redraw')
end

function Hover(i)
	hovered = i
	redraw()
end

function Leave(i)
	if hovered == i then
		hovered = nil
		redraw()
	end
end

function Scroll(step)
	if open then
		offset = offset + step
		redraw()
	end
end

function Collapse()
	if open then
		open, offset, hovered = false, 0, nil
		redraw()
	end
end

function Click(i)
	local row = item(i)
	if row then
		SKIN:Bang('["' .. SKIN:GetVariable('Python') .. '" "' .. SKIN:GetVariable('@') .. 'feed.py" open ' .. kind .. ' ' .. row[4] .. ']')
	end
	if kind == 'history' then Close() else Collapse() end
end

function Toggle()
	if kind ~= 'history' then
		if open then Collapse() else
			open = true
			redraw()
		end
	elseif open then Close() else
		-- The player's button opens this panel, so it has no focus of its own until a click lands in it.
		open = true
		SKIN:Bang('!ZPos', '0')
		SKIN:Bang('!ShowMeterGroup', 'Panel')
		Load()
	end
end

function Close()
	open = false
	SKIN:Bang('!HideMeterGroup', 'Panel')
	for i = 1, rows do SKIN:Bang('!HideMeterGroup', 'Row' .. i) end
	SKIN:Bang('!ZPos', '-2')
	SKIN:Bang('!Redraw')
end

function Inside(value) inside = value end

function PlayerLostFocus()
	if not inside then Close() end
end
