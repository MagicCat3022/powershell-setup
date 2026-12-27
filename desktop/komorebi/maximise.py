"""Maximises the current window, or restores it. Komorebi's own command leaves a floating window tiled."""
import ctypes
from ctypes import wintypes

MAXIMISE, RESTORE = 3, 9
user32 = ctypes.WinDLL("user32")
user32.GetForegroundWindow.restype = wintypes.HWND
user32.IsZoomed.argtypes = [wintypes.HWND]
user32.GetClassNameW.argtypes = [wintypes.HWND, wintypes.LPWSTR, ctypes.c_int]
user32.ShowWindowAsync.argtypes = [wintypes.HWND, ctypes.c_int]

window = user32.GetForegroundWindow()
name = ctypes.create_unicode_buffer(256)
user32.GetClassNameW(window, name, 256)
if name.value not in {"", "Progman", "WorkerW", "Shell_TrayWnd", "Shell_SecondaryTrayWnd", "RainmeterMeterWindow"}:
    user32.ShowWindowAsync(window, RESTORE if user32.IsZoomed(window) else MAXIMISE)
