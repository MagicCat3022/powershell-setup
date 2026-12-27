"""Feeds the DesktopFeed skins: Tern agents, play history and GitHub pull requests.
It also runs the window shortcuts in window_keys.py.

`feed.py` with no arguments runs until Rainmeter exits. `feed.py open KIND KEY` handles a click.
`feed.py clear` empties the play history.
Each list is a UTF-8 file of tab-separated rows in %LOCALAPPDATA%\\DesktopFeed that feed.lua reads.
"""
import asyncio
import ctypes
import hashlib
import json
import os
import re
import shutil
import sqlite3
import subprocess
import sys
import threading
import time
import urllib.parse
from ctypes import wintypes
from pathlib import Path

import headset
import window_keys

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / "lib"))
LOCAL = Path(os.environ["LOCALAPPDATA"])
DATA = LOCAL / "DesktopFeed"
COVERS = DATA / "covers"
OMP = Path.home() / ".omp" / "agent"
TERN = LOCAL / "Programs/Tern/tern.com"
SPOTIFY = Path(os.environ["APPDATA"]) / "Spotify/spotify_cli.exe"
BRAVE_HISTORY = LOCAL / "BraveSoftware/Brave-Browser/User Data/Default/History"
RAINMETER = Path(os.environ["ProgramFiles"]) / "Rainmeter/Rainmeter.exe"
NO_WINDOW = 0x08000000

HARNESSES = {"omp", "claude", "codex", "pi", "opencode", "cursor-agent", "agent"}
GREEN, ORANGE, RED, GREY, BLUE = "48,209,88", "255,159,10", "255,69,58", "142,142,147", "100,180,255"
HISTORY_KEPT = 50
HISTORY_SHOWN = 6
# A song or video counts as played once it has been on for this long, so skipped songs stay out.
PLAYED_AFTER = 10
PR_INTERVAL = 300

user32 = ctypes.WinDLL("user32", use_last_error=True)
kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
kernel32.CreateMutexW.restype = kernel32.OpenProcess.restype = ctypes.c_void_p
user32.FindWindowW.restype = ctypes.c_void_p


def log(message):
    DATA.mkdir(parents=True, exist_ok=True)
    path = DATA / "feed.log"
    if path.exists() and path.stat().st_size > 200_000:
        path.unlink()
    with path.open("a", encoding="utf-8") as f:
        f.write(f"{time.strftime('%Y-%m-%d %H:%M:%S')} {message}\n")


def run(*args, timeout=30):
    return subprocess.run([str(a) for a in args], capture_output=True, text=True, encoding="utf-8",
                          errors="replace", timeout=timeout, creationflags=NO_WINDOW, check=True).stdout


def clean(text):
    """One line of plain text: no control characters, icon glyphs, or quotes that end a bang argument."""
    text = re.sub(r"[\x00-\x1f\ue000-\uf8ff\U000f0000-\U0010ffff]", " ", text or "")
    return re.sub(r"\s+", " ", text).strip().replace('"', "\u201d")


def write(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_suffix(".tmp")
    temp.write_text(text, encoding="utf-8")
    os.replace(temp, path)


def publish(name, skin, header, rows):
    text = "\n".join("\t".join(clean(str(c)) for c in row) for row in [header, *rows]) + "\n"
    path = DATA / f"{name}.tsv"
    if path.exists() and path.read_text(encoding="utf-8") == text:
        return
    write(path, text)
    subprocess.run([str(RAINMETER), "!CommandMeasure", "Feed", "Load()", f"DesktopFeed\\{skin}"],
                   creationflags=NO_WINDOW, timeout=15)


# Agents

class Agents:
    def __init__(self):
        self.states = {}
        self.watched = {}
        self.known = set()
        self.titles = {}
        self.dirty = threading.Event()

    def windows(self):
        clients = json.loads(run(TERN, "inspect", "--json"))["clients"]
        return sorted({c["window"] for c in clients if c["kind"] == "window"})

    def watch(self, window):
        """Follows one Tern window. `tern events` starts with the state of every pane."""
        process = subprocess.Popen([str(TERN), "events", "--window", window], stdout=subprocess.PIPE,
                                   stderr=subprocess.DEVNULL, text=True, encoding="utf-8",
                                   errors="replace", creationflags=NO_WINDOW)
        self.watched[window] = process
        for line in process.stdout:
            event = json.loads(line)
            if event["event"] == "status_changed":
                self.states[event["pane"]] = event["state"]
            self.dirty.set()
        self.watched.pop(window, None)
        self.dirty.set()

    def sessions(self):
        """Chat title to session id. omp keeps a chat's current title in the first line of its file."""
        recent = time.time() - 30 * 86400
        found = {}
        for path in (OMP / "sessions").glob("*/*.jsonl"):
            modified = path.stat().st_mtime
            if modified < recent:
                continue
            cached = self.titles.get(path)
            if not cached or cached[0] != modified:
                with path.open(encoding="utf-8", errors="replace") as f:
                    first = json.loads(f.readline() or "{}")
                cached = self.titles[path] = (modified, clean(first.get("title")))
            found.setdefault(cached[1], set()).add(path.stem.rsplit("_", 1)[-1])
        return found

    def waiting_sessions(self):
        path = OMP / "questions.json"
        if not path.exists():
            return set()
        questions = json.loads(path.read_text(encoding="utf-8"))["questions"]
        questions = questions if isinstance(questions, list) else questions.values()
        return {q["sessionId"] for q in questions if q["status"] == "open"}

    def is_agent(self, pane, window, title, sessions):
        if pane not in self.known:
            process = json.loads(run(TERN, "process", pane, "--json", "--window", window))
            name = ((process.get("foreground") or {}).get("name") or "").lower().removesuffix(".exe")
            if name in HARNESSES or title in sessions:
                self.known.add(pane)
        return pane in self.known

    def refresh(self):
        sessions, waiting, rows = self.sessions(), self.waiting_sessions(), []
        for window in list(self.watched):
            listing = json.loads(run(TERN, "ls", "--json", "--window", window))
            for block in (b for s in listing["sessions"] for t in s["tabs"] for b in t["blocks"]):
                pane, title = block["id"], clean(block["title"])
                if block["exited"] is not None or not self.is_agent(pane, window, title, sessions):
                    continue
                state = self.states.get(pane, "idle")
                asks = state == "waiting_input" or (state != "working" and sessions.get(title, set()) & waiting)
                rank, colour, label = ((0, ORANGE, "Needs you") if asks else (1, GREEN, "Working")
                                       if state == "working" else (2, RED, "Failed") if state == "failed"
                                       else (3, GREY, "Idle"))
                rows.append((rank, colour, title or "New chat", label, f"{window}.{pane}"))
        rows.sort(key=lambda r: r[0])
        publish("agents", "Agents", ("Agents", len(rows) or "None open"), [r[1:] for r in rows])

    def loop(self):
        looked = 0
        while True:
            if time.time() - looked > 15:
                looked = time.time()
                for window in self.windows():
                    if window not in self.watched:
                        threading.Thread(target=self.watch, args=(window,), daemon=True).start()
                        time.sleep(1)
            self.dirty.clear()
            self.refresh()
            # Questions have no event, so an unchanged Tern is still looked at every few seconds.
            self.dirty.wait(4)
            time.sleep(0.5)


def open_agent(key):
    window, pane = key.split(".")
    run(TERN, "focus", pane, "--window", window)
    listing = json.loads(run(TERN, "ls", "--json", "--window", window))
    title = next(b["title"] for s in listing["sessions"] for t in s["tabs"] for b in t["blocks"] if b["id"] == int(pane))
    handle = tern_window(title)
    if handle:
        if user32.IsIconic(ctypes.c_void_p(handle)):
            user32.ShowWindow(ctypes.c_void_p(handle), 9)
        user32.SetForegroundWindow(ctypes.c_void_p(handle))


def tern_window(title):
    """The window that shows this chat. Tern's window keys carry no handle, so accessibility names decide."""
    handles = []

    @ctypes.WINFUNCTYPE(ctypes.c_bool, ctypes.c_void_p, ctypes.c_void_p)
    def visit(handle, _):
        name = ctypes.create_unicode_buffer(64)
        user32.GetClassNameW(ctypes.c_void_p(handle), name, 64)
        if name.value == "StencilWindow" and user32.IsWindowVisible(ctypes.c_void_p(handle)):
            handles.append(handle)
        return True

    user32.EnumWindows(visit, None)
    if len(handles) < 2:
        return handles[0] if handles else None
    script = (
        "Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes;"
        "foreach($h in $env:FEED_WINDOWS.Split(',')){"
        "$e=[Windows.Automation.AutomationElement]::FromHandle([IntPtr][long]$h);"
        "$c=New-Object Windows.Automation.PropertyCondition([Windows.Automation.AutomationElement]::NameProperty,$env:FEED_TITLE);"
        "\"$h $($e.FindAll('Descendants',$c).Count)\"}")
    result = subprocess.run(["powershell", "-NoProfile", "-Command", script], capture_output=True, text=True,
                            timeout=15, creationflags=NO_WINDOW,
                            env={**os.environ, "FEED_WINDOWS": ",".join(map(str, handles)), "FEED_TITLE": title})
    counts = [tuple(map(int, line.split())) for line in result.stdout.splitlines() if line.strip()]
    best = max(counts, key=lambda c: c[1], default=(None, 0))
    return best[0] if best[1] else None


# Play history

def brave_link(title):
    """The newest page in Brave's history with this title."""
    uri = "file:" + urllib.parse.quote(BRAVE_HISTORY.as_posix()) + "?mode=ro&immutable=1"
    db = sqlite3.connect(uri, uri=True)
    try:
        like = title.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        # A tab title can add an unread count before the video's name and the site after it.
        row = db.execute(
            "select url from urls where title = ?1 or title like ?2 || ' - %' escape '\\' "
            "or title like '(%) ' || ?2 || '%' escape '\\' "
            "order by title = ?1 desc, last_visit_time desc limit 1", (title, like)).fetchone()
    finally:
        db.close()
    return row[0] if row and row[0].startswith(("http://", "https://")) else ""


def spotify_link(title):
    playing = json.loads(run(SPOTIFY, "now-playing", "--format", "json")).get("currently_playing") or {}
    return playing.get("uri", "") if playing.get("description", "").startswith(title) else ""


class History:
    """The saved file is the only copy, so clearing it also clears what the running helper shows."""
    path = DATA / "history.json"

    def items(self):
        return json.loads(self.path.read_text(encoding="utf-8")) if self.path.exists() else []

    def clear(self):
        self.path.unlink(missing_ok=True)
        shutil.rmtree(COVERS, ignore_errors=True)
        self.show()

    def show(self):
        rows = []
        for item in self.items()[:HISTORY_SHOWN]:
            host = urllib.parse.urlsplit(item["link"]).hostname if item["link"].startswith("http") else None
            source = item["artist"] or (host or "Video").removeprefix("www.")
            rows.append((item["cover"], item["title"], source, item["key"]))
        publish("history", "History", ("Played recently" if rows else "Nothing played yet",), rows)

    def add(self, app, title, artist, cover):
        key = hashlib.sha1(f"{app}|{title}|{artist}".encode()).hexdigest()[:16]
        link = ""
        try:
            link = spotify_link(title) if app == "spotify" else brave_link(title)
        except (OSError, ValueError, subprocess.SubprocessError, sqlite3.Error) as error:
            log(f"history link: {error!r}")
        file = ""
        COVERS.mkdir(parents=True, exist_ok=True)
        if cover:
            file = str(COVERS / f"{key}.img")
            Path(file).write_bytes(cover)
        items = [i for i in self.items() if i["key"] != key]
        items.insert(0, {"key": key, "app": app, "title": title, "artist": artist, "link": link,
                         "cover": file, "at": int(time.time())})
        del items[HISTORY_KEPT:]
        write(self.path, json.dumps(items, ensure_ascii=False, indent=1))
        kept = {i["cover"] for i in items}
        for old in COVERS.iterdir():
            if str(old) not in kept:
                old.unlink()
        self.show()

    def loop(self):
        asyncio.run(self.follow())

    async def follow(self):
        from winrt.windows.media.control import (
            GlobalSystemMediaTransportControlsSessionManager as Manager,
            GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status)
        self.show()
        manager = await Manager.request_async()
        current, played, recorded = None, 0, None
        while True:
            await asyncio.sleep(2)
            session = manager.get_current_session()
            if not session or session.get_playback_info().playback_status != Status.PLAYING:
                continue
            source = session.source_app_user_model_id.lower()
            app = "spotify" if "spotify" in source else "brave" if source.startswith("brave") else None
            media = await session.try_get_media_properties_async()
            if not app or not media.title:
                continue
            playing = (app, media.title, media.artist)
            if playing != current:
                current, played = playing, 0
            played += 2
            if played >= PLAYED_AFTER and recorded != playing:
                recorded = playing
                self.add(app, media.title, media.artist, await self.cover(media.thumbnail))

    @staticmethod
    async def cover(thumbnail):
        from winrt.windows.storage.streams import DataReader
        if not thumbnail:
            return b""
        stream = await thumbnail.open_read_async()
        reader = DataReader(stream.get_input_stream_at(0))
        await reader.load_async(stream.size)
        data = bytearray(stream.size)
        reader.read_bytes(data)
        return bytes(data)


def open_history(key):
    item = next(i for i in History().items() if i["key"] == key)
    if item["app"] == "spotify" and item["link"]:
        run(SPOTIFY, "play", item["link"])
        return
    # Brave writes a new page to its history with a delay, so a missing link is looked up again.
    link = item["link"] or brave_link(item["title"])
    if link:
        os.startfile(link)


# Pull requests

PR_QUERY = """{
 viewer { pullRequests(states: OPEN, first: 50, orderBy: {field: UPDATED_AT, direction: DESC}) {
  totalCount nodes { ...pr } } }
 search(query: "is:open is:pr review-requested:@me", type: ISSUE, first: 20) { nodes { ...pr } } }
fragment pr on PullRequest { title url isDraft mergeable reviewDecision updatedAt
 commits(last: 1) { nodes { commit { statusCheckRollup { state } } } } }"""


def pr_status(pr):
    commits = pr["commits"]["nodes"]
    checks = ((commits[0]["commit"]["statusCheckRollup"] if commits else None) or {}).get("state")
    if pr["mergeable"] == "CONFLICTING":
        return 1, RED, "Conflicts"
    if checks in ("FAILURE", "ERROR"):
        return 1, RED, "Checks failed"
    if pr["reviewDecision"] == "CHANGES_REQUESTED":
        return 1, ORANGE, "Changes asked"
    if pr["isDraft"]:
        return 4, GREY, "Draft"
    if pr["reviewDecision"] == "APPROVED":
        return 2, GREEN, "Approved"
    return 3, BLUE, "Open"


def pull_requests_loop():
    gh = shutil.which("gh")
    while True:
        data = json.loads(run(gh, "api", "graphql", "-f", f"query={PR_QUERY}", timeout=60))["data"]
        mine = data["viewer"]["pullRequests"]
        rows = [(0, ORANGE, "Review it", pr) for pr in data["search"]["nodes"]]
        rows += [(*pr_status(pr), pr) for pr in mine["nodes"]]
        month_ago = time.strftime("%Y-%m-%d", time.gmtime(time.time() - 30 * 86400))
        # Old pull requests go last, whatever their status. GitHub already sorts by the latest update.
        rows.sort(key=lambda r: (r[3]["updatedAt"] < month_ago, r[0]))
        write(DATA / "pull-requests.json", json.dumps({str(i): r[3]["url"] for i, r in enumerate(rows)}))
        publish("pull-requests", "PullRequests", ("Pull requests", mine["totalCount"]),
                [(colour, pr["title"], label, i) for i, (_, colour, label, pr) in enumerate(rows)])
        time.sleep(PR_INTERVAL)


def open_pull_request(key):
    url = "https://github.com/pulls"
    if key != "all":
        url = json.loads((DATA / "pull-requests.json").read_text(encoding="utf-8"))[key]
    os.startfile(url)


# Process lifetime

def keep(name, target):
    """Restarts a feed after an error, such as no network or Tern closed."""
    while True:
        try:
            target()
        except Exception as error:
            log(f"{name}: {error!r}")
        time.sleep(20)


def rainmeter_process():
    handle = user32.FindWindowW("DummyRainWClass", None)
    pid = wintypes.DWORD()
    user32.GetWindowThreadProcessId(ctypes.c_void_p(handle), ctypes.byref(pid))
    return kernel32.OpenProcess(0x00100000, False, pid.value) if pid.value else None


def main():
    mutex = kernel32.CreateMutexW(None, False, "DesktopFeedHelper")
    # The previous helper needs a moment to end when Rainmeter restarts.
    if kernel32.WaitForSingleObject(ctypes.c_void_p(mutex), 8000) not in (0, 0x80):
        return
    rainmeter = rainmeter_process()
    if not rainmeter:
        log("Rainmeter is not running")
        return
    agents = Agents()
    for name, target in (("agents", agents.loop), ("history", History().loop), ("pull requests", pull_requests_loop),
                         ("window keys", window_keys.loop), ("headset", headset.loop)):
        threading.Thread(target=keep, args=(name, target), daemon=True).start()
    kernel32.WaitForSingleObject(ctypes.c_void_p(rainmeter), 0xFFFFFFFF)
    for process in list(agents.watched.values()):
        process.kill()
    os._exit(0)


if __name__ == "__main__":
    if sys.argv[1:2] == ["open"]:
        {"agent": open_agent, "history": open_history, "pull-request": open_pull_request}[sys.argv[2]](sys.argv[3])
    elif sys.argv[1:2] == ["clear"]:
        History().clear()
    else:
        main()
