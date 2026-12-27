"""Gives the headset's battery level to the Windhawk clock on the taskbar.

Razer Synapse logs each change of the battery, the charger and the wireless link. The clock mod can only
read a web page, so this serves one line of text to this PC.
"""
import ctypes
import os
import re
import time
from ctypes import wintypes
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

LOGS = Path(os.environ["LOCALAPPDATA"]) / "Razer/RazerAppEngine/User Data/Logs"
# 1390 is Synapse's product number for the BlackShark V2 HyperSpeed.
LOG_NAMES = "products_1390_mw*.log"
SYNAPSE = "RazerAppEngine.exe"
PORT = 47613

# Synapse logs events as records, and the answers to its own questions when it starts.
EVENT = re.compile(
    r'^\[(?P<time>\d{4}/\d\d/\d\d \d\d:\d\d:\d\d).*?(?:'
    r'"BATTERY_STATUS","data":\{"level":(?P<level>\d+)|getBatteryStatus r->.*?"level":(?P<first_level>\d+)|'
    r'"CHARGING_STATUS","data":\{"eventId":(?P<charging>\d)|'
    r'getDeviceChargingStatus r->.*?"chargingStatus":(?P<first_charging>\d)|'
    r'"WIRELESS_CONNECTION_STATUS","data":\{"eventId":(?P<connected>\d))', re.M)

SNAP_PROCESSES = 2
QUERY_LIMITED_INFORMATION = 0x1000
FILETIME_AT_1970 = 116444736000000000


class ProcessEntry(ctypes.Structure):
    _fields_ = [("size", wintypes.DWORD), ("usage", wintypes.DWORD), ("pid", wintypes.DWORD),
                ("heap", ctypes.c_size_t), ("module", wintypes.DWORD), ("threads", wintypes.DWORD),
                ("parent", wintypes.DWORD), ("priority", wintypes.LONG), ("flags", wintypes.DWORD),
                ("name", wintypes.WCHAR * 260)]


kernel32 = ctypes.WinDLL("kernel32")
kernel32.CreateToolhelp32Snapshot.restype = kernel32.OpenProcess.restype = wintypes.HANDLE
kernel32.Process32FirstW.argtypes = kernel32.Process32NextW.argtypes = [wintypes.HANDLE, ctypes.POINTER(ProcessEntry)]
kernel32.GetProcessTimes.argtypes = [wintypes.HANDLE] + [ctypes.POINTER(wintypes.FILETIME)] * 4
kernel32.CloseHandle.argtypes = [wintypes.HANDLE]


def synapse_started():
    """When Synapse started, in the form its log uses, or None when it is not running.

    Synapse runs as several processes, and the oldest one is the app itself.
    """
    starts = []
    snapshot = kernel32.CreateToolhelp32Snapshot(SNAP_PROCESSES, 0)
    entry = ProcessEntry(size=ctypes.sizeof(ProcessEntry))
    more = kernel32.Process32FirstW(snapshot, ctypes.byref(entry))
    while more:
        if entry.name == SYNAPSE:
            process = kernel32.OpenProcess(QUERY_LIMITED_INFORMATION, False, entry.pid)
            start, *others = (wintypes.FILETIME() for _ in range(4))
            if process and kernel32.GetProcessTimes(process, start, *others):
                starts.append(start.dwHighDateTime << 32 | start.dwLowDateTime)
            kernel32.CloseHandle(process)
        more = kernel32.Process32NextW(snapshot, ctypes.byref(entry))
    kernel32.CloseHandle(snapshot)
    if not starts:
        return None
    return time.strftime("%Y/%m/%d %H:%M:%S", time.localtime((min(starts) - FILETIME_AT_1970) / 10_000_000))


def battery(folder=LOGS, since=None):
    """The text for the clock, or "" when the headset is off or its level is not known.

    Synapse logs nothing while it is closed, so a reading from before it started can be wrong.
    """
    since = since or synapse_started()
    if not since:
        return ""
    # Synapse starts a new file at 5 MB, so the last reading can be in the file before the newest.
    files = sorted(folder.glob(LOG_NAMES), key=lambda path: path.stat().st_mtime)[-2:]
    level, charging, connected = 0, False, True
    for path in files:
        for event in EVENT.finditer(path.read_text(encoding="utf-8", errors="replace")):
            if event["time"] < since:
                continue
            if event["connected"]:
                connected = event["connected"] == "1"
            elif event["level"] or event["first_level"]:
                level = int(event["level"] or event["first_level"])
            else:
                charging = (event["charging"] or event["first_charging"]) == "1"
    if not connected or not level:
        return ""
    return f"\N{HEADPHONE} {level}%{' \N{HIGH VOLTAGE SIGN}' if charging else ''}"


class Page(BaseHTTPRequestHandler):
    def do_GET(self):
        text = battery()
        # The spaces keep the text apart from the time, and go away with it.
        body = f"<p>{text + '    ' if text else ''}</p>".encode()
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        """The helper runs without a console, so the default log line has nowhere to go."""


def loop():
    with HTTPServer(("127.0.0.1", PORT), Page) as server:
        server.serve_forever()
