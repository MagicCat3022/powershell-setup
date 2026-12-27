-- Add to the end of ~/.config/hypr/hyprland.lua (Hyprland's Lua config) so the keys match Komorebi on Windows.
-- Hyprland's example config already has SUPER with the arrows, 1 to 9, C, V, Q, E, R and mouse dragging.

hl.bind("SUPER + SHIFT + left",  hl.dsp.window.move({ direction = "left" }))
hl.bind("SUPER + SHIFT + right", hl.dsp.window.move({ direction = "right" }))
hl.bind("SUPER + SHIFT + up",    hl.dsp.window.move({ direction = "up" }))
hl.bind("SUPER + SHIFT + down",  hl.dsp.window.move({ direction = "down" }))
hl.bind("SUPER + F",   hl.dsp.window.fullscreen({ mode = "maximized", action = "toggle" }))
hl.bind("SUPER + Tab", hl.dsp.window.cycle_next())

-- Workspaces 1 to 5 on the left monitor, 6 to 9 on the right.
-- `hyprctl monitors` lists the real names. With one monitor, delete this part.
local left, right = "DP-1", "DP-2"
for i = 1, 9 do
    hl.workspace_rule({ workspace = tostring(i), monitor = i <= 5 and left or right, default = i == 1 or i == 6 })
end
