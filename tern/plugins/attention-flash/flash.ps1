# Flashes Tern's taskbar button until a Tern window comes to the foreground.
$ErrorActionPreference = 'Stop'

Add-Type -Namespace AttentionFlash -Name User32 -MemberDefinition @'
[StructLayout(LayoutKind.Sequential)]
public struct FLASHWINFO {
	public uint cbSize;
	public IntPtr hwnd;
	public uint dwFlags;
	public uint uCount;
	public uint dwTimeout;
}
[DllImport("user32.dll")] public static extern bool FlashWindowEx(ref FLASHWINFO info);
[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
'@

$FLASHW_TRAY = 0x2
$FLASHW_TIMERNOFG = 0xC

$windows = @(Get-Process -Name tern | Where-Object MainWindowHandle -ne 0)

$foregroundPid = [uint32]0
$foreground = [AttentionFlash.User32]::GetForegroundWindow()
[void][AttentionFlash.User32]::GetWindowThreadProcessId($foreground, [ref]$foregroundPid)
if ($windows.Id -contains $foregroundPid) { exit 0 }

foreach ($window in $windows) {
	$info = New-Object AttentionFlash.User32+FLASHWINFO
	$info.cbSize = [Runtime.InteropServices.Marshal]::SizeOf($info)
	$info.hwnd = $window.MainWindowHandle
	$info.dwFlags = $FLASHW_TRAY -bor $FLASHW_TIMERNOFG
	[void][AttentionFlash.User32]::FlashWindowEx([ref]$info)
}
