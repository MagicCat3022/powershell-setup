# Each line on stdin asks for one report: "up" once no Ctrl key is held.
# Exits when stdin closes.
$keys = Add-Type -PassThru -Name Keys -Namespace TabTools -MemberDefinition '
[DllImport("user32.dll")] public static extern short GetAsyncKeyState(int key);
'
$VK_CONTROL = 0x11
while ($null -ne [Console]::In.ReadLine()) {
	while ($keys::GetAsyncKeyState($VK_CONTROL) -band 0x8000) {
		Start-Sleep -Milliseconds 15
	}
	[Console]::Out.WriteLine('up')
	[Console]::Out.Flush()
}
