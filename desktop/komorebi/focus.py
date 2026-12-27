"""Goes to the window to the left, right, up or down of the current one.

A window beside the current one on the same monitor comes first. Otherwise it is the front window of
the next monitor. Komorebi's own command goes to the window it remembers there, which can be one that
is behind the others.
"""
import ctypes
import sys
from ctypes import wintypes

SHELL = {"Progman", "WorkerW", "Shell_TrayWnd", "Shell_SecondaryTrayWnd", "RainmeterMeterWindow",
         "GlassBlurWindow", "Windows.UI.Core.CoreWindow"}
TOOL_WINDOW, NO_ACTIVATE = 0x80, 0x08000000
CLOAKED, VISIBLE_FRAME = 14, 9
NEAREST = 2
KEY_UP, UNUSED_KEY = 2, 0xE8
SLACK = 24

user32 = ctypes.WinDLL("user32")
dwmapi = ctypes.WinDLL("dwmapi")
user32.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4))
user32.GetForegroundWindow.restype = wintypes.HWND
for name in ("IsWindowVisible", "IsIconic", "GetWindowTextLengthW", "SetForegroundWindow"):
    getattr(user32, name).argtypes = [wintypes.HWND]
user32.GetWindowLongW.argtypes = [wintypes.HWND, ctypes.c_int]
user32.GetClassNameW.argtypes = [wintypes.HWND, wintypes.LPWSTR, ctypes.c_int]
user32.MonitorFromWindow.argtypes = [wintypes.HWND, wintypes.DWORD]
user32.MonitorFromPoint.argtypes = [wintypes.POINT, wintypes.DWORD]
user32.MonitorFromWindow.restype = user32.MonitorFromPoint.restype = wintypes.HMONITOR
dwmapi.DwmGetWindowAttribute.argtypes = [wintypes.HWND, wintypes.DWORD, ctypes.c_void_p, wintypes.DWORD]

MonitorVisitor = ctypes.WINFUNCTYPE(ctypes.c_bool, wintypes.HMONITOR, wintypes.HDC,
                                    ctypes.POINTER(wintypes.RECT), wintypes.LPARAM)
WindowVisitor = ctypes.WINFUNCTYPE(ctypes.c_bool, wintypes.HWND, wintypes.LPARAM)


def edges(rect):
    return rect.left, rect.top, rect.right, rect.bottom


def monitors():
    found = {}

    @MonitorVisitor
    def visit(monitor, _, rect, __):
        found[monitor] = edges(rect.contents)
        return True

    user32.EnumDisplayMonitors(None, None, visit, 0)
    return found


def visible_windows():
    """Windows from front to back as (window, monitor, edges), without the ones another window covers."""
    found = []

    @WindowVisitor
    def visit(window, _):
        if not user32.IsWindowVisible(window) or user32.IsIconic(window) or not user32.GetWindowTextLengthW(window):
            return True
        if user32.GetWindowLongW(window, -20) & (TOOL_WINDOW | NO_ACTIVATE):
            return True
        cloaked = ctypes.c_int()
        dwmapi.DwmGetWindowAttribute(window, CLOAKED, ctypes.byref(cloaked), 4)
        class_name = ctypes.create_unicode_buffer(256)
        user32.GetClassNameW(window, class_name, 256)
        if cloaked.value or class_name.value in SHELL:
            return True
        frame = wintypes.RECT()
        dwmapi.DwmGetWindowAttribute(window, VISIBLE_FRAME, ctypes.byref(frame), ctypes.sizeof(frame))
        box = edges(frame)
        if not any(a[0] <= box[0] and a[1] <= box[1] and a[2] >= box[2] and a[3] >= box[3] for _, _, a in found):
            found.append((window, user32.MonitorFromWindow(window, NEAREST), box))
        return True

    user32.EnumWindows(visit, 0)
    return found


def gap(start, end, direction):
    """Distance from one box to another in the direction, or None when it does not lie that way."""
    axis = 0 if direction in ("left", "right") else 1
    across = 1 - axis
    if direction in ("right", "down"):
        distance = end[axis] - start[axis + 2]
    else:
        distance = start[axis] - end[axis + 2]
    overlaps = min(start[across + 2], end[across + 2]) > max(start[across], end[across])
    return distance if distance >= -SLACK and overlaps else None


def nearest(start, boxes, direction):
    gaps = [(distance, key) for key, box in boxes if (distance := gap(start, box, direction)) is not None]
    return min(gaps, key=lambda item: item[0])[1] if gaps else None


def target(direction):
    windows = visible_windows()
    front = user32.GetForegroundWindow()
    current = next((item for item in windows if item[0] == front), None)
    if current:
        monitor = current[1]
        beside = nearest(current[2], [(w, box) for w, m, box in windows if m == monitor and w != front], direction)
        if beside:
            return beside
    else:
        cursor = wintypes.POINT()
        user32.GetCursorPos(ctypes.byref(cursor))
        monitor = user32.MonitorFromPoint(cursor, NEAREST)
    screens = monitors()
    next_monitor = nearest(screens[monitor], [(m, box) for m, box in screens.items() if m != monitor], direction)
    return next((w for w, m, _ in windows if m == next_monitor), None)


window = target(sys.argv[1])
if window:
    # Windows lets a program change the front window only after it has sent input.
    user32.keybd_event(UNUSED_KEY, 0, KEY_UP, 0)
    user32.SetForegroundWindow(window)
