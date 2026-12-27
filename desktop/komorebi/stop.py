"""Stops Komorebi and its keys, and reveals every window Komorebi hid on another workspace.

Komorebi only reveals tiled windows when it stops. This also works after Komorebi has crashed.
"""
import ctypes
import json
import os
import subprocess
import uuid
from ctypes import wintypes
from pathlib import Path

LOCAL = Path(os.environ["LOCALAPPDATA"])
MANAGED = LOCAL / "komorebi/komorebi.hwnd.json"
NO_WINDOW = 0x08000000
CLOAKED = 14
LOCAL_SERVER = 4

ole32, dwmapi, user32 = ctypes.OleDLL("ole32"), ctypes.WinDLL("dwmapi"), ctypes.WinDLL("user32")
user32.IsWindow.argtypes = [wintypes.HWND]


def guid(text):
    return ctypes.create_string_buffer(uuid.UUID(text).bytes_le, 16)


def call(interface, index, *arguments):
    """Calls the COM method at `index` in the interface's method table."""
    table = ctypes.cast(interface, ctypes.POINTER(ctypes.POINTER(ctypes.c_void_p)))[0]
    types = [type(a) if isinstance(a, ctypes._SimpleCData) else ctypes.c_void_p for a in arguments]
    return ctypes.WINFUNCTYPE(ctypes.HRESULT, ctypes.c_void_p, *types)(table[index])(interface, *arguments)


def hidden(window):
    state = ctypes.c_int()
    dwmapi.DwmGetWindowAttribute(wintypes.HWND(window), CLOAKED, ctypes.byref(state), 4)
    return user32.IsWindow(window) and state.value


def reveal(windows):
    ole32.CoInitialize(None)
    shell, views = ctypes.c_void_p(), ctypes.c_void_p()
    ole32.CoCreateInstance(guid("C2F03A33-21F5-47FA-B4BB-156362A2F239"), None, LOCAL_SERVER,
                           guid("6D5140C1-7436-11CE-8034-00AA006009FA"), ctypes.byref(shell))
    collection = guid("1841C6D7-4F9D-42C0-AF41-8747538F10E5")
    call(shell, 3, collection, collection, ctypes.byref(views))  # QueryService
    for window in windows:
        view = ctypes.c_void_p()
        call(views, 6, wintypes.HWND(window), ctypes.byref(view))  # GetViewForHwnd
        call(view, 12, ctypes.c_uint(1), ctypes.c_int(0))  # SetCloak


managed = json.loads(MANAGED.read_text(encoding="utf-8")) if MANAGED.exists() else []
subprocess.run([str(LOCAL / "Programs/Komorebi/komorebic.exe"), "stop", "--whkd"],
               capture_output=True, creationflags=NO_WINDOW)
reveal([window for window in managed if hidden(window)])
