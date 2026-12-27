"""Ctrl+Win+Down minimises the current window. Ctrl+Win+Up restores the last one it minimised.

Win+/ shows or hides the hotkey table.
"""
import ctypes
import os
import subprocess
from ctypes import wintypes

user32 = ctypes.WinDLL("user32", use_last_error=True)
for function in (user32.GetForegroundWindow, user32.GetAncestor):
    function.restype = wintypes.HWND
user32.GetAncestor.argtypes = [wintypes.HWND, wintypes.UINT]
user32.ShowWindowAsync.argtypes = [wintypes.HWND, ctypes.c_int]
user32.GetClassNameW.argtypes = [wintypes.HWND, wintypes.LPWSTR, ctypes.c_int]
for function in (user32.IsIconic, user32.IsWindowVisible, user32.SetForegroundWindow):
    function.argtypes = [wintypes.HWND]

CONTROL, WIN, NO_REPEAT = 0x2, 0x8, 0x4000
DOWN, UP, SLASH = 0x28, 0x26, 0xBF
WM_HOTKEY = 0x312
ROOT, ROOT_OWNER = 2, 3
MINIMISE, RESTORE = 6, 9
# The desktop, the taskbars, the widgets, and the Start menu and search.
SHELL = {"Progman", "WorkerW", "Shell_TrayWnd", "Shell_SecondaryTrayWnd", "RainmeterMeterWindow",
         "Windows.UI.Core.CoreWindow"}

minimised = []


def minimise():
    window = user32.GetForegroundWindow()
    if not window:
        return
    # A dialog cannot be minimised without the window that owns it.
    owner = user32.GetAncestor(window, ROOT_OWNER)
    window = owner if user32.IsWindowVisible(owner) else user32.GetAncestor(window, ROOT)
    name = ctypes.create_unicode_buffer(256)
    user32.GetClassNameW(window, name, 256)
    if name.value not in SHELL:
        user32.ShowWindowAsync(window, MINIMISE)
        minimised.append(window)


def restore():
    while minimised:
        window = minimised.pop()
        # Skips a window that was closed or already brought back by hand.
        if user32.IsIconic(window):
            user32.ShowWindowAsync(window, RESTORE)
            user32.SetForegroundWindow(window)
            return


def toggle_table():
    rainmeter = os.path.join(os.environ["ProgramFiles"], "Rainmeter", "Rainmeter.exe")
    subprocess.Popen([rainmeter, "!ToggleConfig", r"DesktopFeed\Hotkeys", "Hotkeys.ini"])


def loop():
    actions = {1: minimise, 2: restore, 3: toggle_table}
    try:
        for number, modifiers, key in ((1, CONTROL | WIN, DOWN), (2, CONTROL | WIN, UP), (3, WIN, SLASH)):
            if not user32.RegisterHotKey(None, number, modifiers | NO_REPEAT, key):
                raise ctypes.WinError(ctypes.get_last_error())
        message = wintypes.MSG()
        while user32.GetMessageW(ctypes.byref(message), None, 0, 0) > 0:
            if message.message == WM_HOTKEY:
                actions[message.wParam]()
    finally:
        for number in actions:
            user32.UnregisterHotKey(None, number)
