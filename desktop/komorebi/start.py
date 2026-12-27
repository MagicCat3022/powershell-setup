"""Starts Komorebi and its keys with every open window left floating where it is.

Komorebi tiles windows that are open when it starts, and skips minimised ones. Windows that appear
later float. So the open windows are minimised first and put back once Komorebi runs.

PowerToys Grab And Move holds back the Win key until another key is pressed. whkd recognises Win only
when Grab And Move starts after it. Otherwise the first Win shortcut goes to Windows, which snaps the
window. So Grab And Move is restarted last.
"""
import ctypes
import os
import subprocess
import sys
import time
from ctypes import wintypes
from pathlib import Path

HERE = Path(__file__).resolve().parent
PROGRAMS = Path(os.environ["LOCALAPPDATA"]) / "Programs/Komorebi"
NO_WINDOW = 0x08000000
SHELL = {"Progman", "WorkerW", "Shell_TrayWnd", "Shell_SecondaryTrayWnd", "RainmeterMeterWindow",
         "GlassBlurWindow", "Windows.UI.Core.CoreWindow"}
MINIMISED, MINIMISE_QUIETLY, MINIMISE = 2, 7, 6

user32 = ctypes.WinDLL("user32")
user32.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4))
user32.GetForegroundWindow.restype = wintypes.HWND
for name in ("IsWindow", "IsWindowVisible", "IsIconic", "GetWindowTextLengthW", "SetForegroundWindow"):
    getattr(user32, name).argtypes = [wintypes.HWND]
user32.GetWindowLongW.argtypes = [wintypes.HWND, ctypes.c_int]
user32.GetClassNameW.argtypes = [wintypes.HWND, wintypes.LPWSTR, ctypes.c_int]
user32.ShowWindowAsync.argtypes = [wintypes.HWND, ctypes.c_int]


class Placement(ctypes.Structure):
    _fields_ = [("length", wintypes.UINT), ("flags", wintypes.UINT), ("show", wintypes.UINT),
                ("minimised", wintypes.POINT), ("maximised", wintypes.POINT), ("normal", wintypes.RECT)]


user32.GetWindowPlacement.argtypes = user32.SetWindowPlacement.argtypes = [wintypes.HWND, ctypes.POINTER(Placement)]


def open_windows():
    """Open windows from front to back, each with its placement."""
    found = []

    @ctypes.WINFUNCTYPE(ctypes.c_bool, wintypes.HWND, wintypes.LPARAM)
    def visit(window, _):
        if not user32.IsWindowVisible(window) or user32.IsIconic(window) or not user32.GetWindowTextLengthW(window):
            return True
        tool_window = user32.GetWindowLongW(window, -20) & 0x80
        cloaked = ctypes.c_int()
        ctypes.windll.dwmapi.DwmGetWindowAttribute(wintypes.HWND(window), 14, ctypes.byref(cloaked), 4)
        name = ctypes.create_unicode_buffer(256)
        user32.GetClassNameW(window, name, 256)
        if not tool_window and not cloaked.value and name.value not in SHELL:
            placement = Placement(length=ctypes.sizeof(Placement))
            user32.GetWindowPlacement(window, ctypes.byref(placement))
            found.append((window, placement))
        return True

    user32.EnumWindows(visit, 0)
    return found


def run(*args):
    return subprocess.run([str(PROGRAMS / "komorebic.exe"), *args], env=environment, capture_output=True,
                          text=True, creationflags=NO_WINDOW, timeout=30)


def restart_grab_and_move():
    found = subprocess.run(
        ["powershell", "-NoProfile", "-Command",
         "Get-CimInstance Win32_Process -Filter \"Name='PowerToys.GrabAndMove.exe'\" | "
         "ForEach-Object { \"$($_.ProcessId)|$($_.CommandLine)\" }"],
        capture_output=True, text=True, creationflags=NO_WINDOW, timeout=30).stdout.split("\n")[0].strip()
    if found:
        process, command = found.split("|", 1)
        subprocess.run(["taskkill", "/PID", process, "/F"], capture_output=True, creationflags=NO_WINDOW)
        time.sleep(0.5)
        subprocess.Popen(command, creationflags=NO_WINDOW)


environment = dict(os.environ, KOMOREBI_CONFIG_HOME=str(HERE), WHKD_CONFIG_HOME=str(HERE),
                   PATH=str(PROGRAMS) + os.pathsep + os.environ["PATH"])

if run("state").returncode == 0:
    sys.exit("Komorebi is already running.")

front = user32.GetForegroundWindow()
windows = open_windows()
try:
    for window, _ in windows:
        user32.ShowWindowAsync(window, MINIMISE_QUIETLY)
    time.sleep(1)
    run("start", "--clean-state", "--config", str(HERE / "komorebi.json"))
    for _ in range(40):
        if run("state").returncode == 0:
            break
        time.sleep(0.25)
    else:
        sys.exit("Komorebi did not start.")
    time.sleep(1)
finally:
    for window, placement in reversed(windows):
        if user32.IsWindow(window):
            user32.SetWindowPlacement(window, ctypes.byref(placement))
            time.sleep(0.15)
    user32.SetForegroundWindow(front)
subprocess.Popen([str(PROGRAMS / "whkd.exe")], env=environment, creationflags=NO_WINDOW, cwd=str(HERE))
time.sleep(2)
restart_grab_and_move()
