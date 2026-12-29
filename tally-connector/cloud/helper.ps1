# Tally cloud helper. Runs inside the cloud session, next to TallyPrime. It needs no installation and no open port.
# It takes questions from the MIS tool out of this folder, asks Tally, and puts the answers back here.
# Read only: anything that is not a plain Export request is refused, and it talks only to Tally of this same session.
param([string]$Link = $PSScriptRoot, [int]$TestPort = 0)
$ErrorActionPreference = 'Stop'
$utf8 = New-Object Text.UTF8Encoding $false
$me = [Guid]::NewGuid().ToString('N'); $n = 0; $port = 0; $state = 'notally'; $checked = [DateTime]::MinValue; $beat = [DateTime]::MinValue; $shown = ''
$session = (Get-Process -Id $PID).SessionId
[Net.ServicePointManager]::Expect100Continue = $false
try { $Host.UI.RawUI.WindowTitle = 'Tally cloud helper - keep this window open' } catch { }

function Join-Link([string]$f) { [IO.Path]::Combine($Link, $f) }
function Invoke-Http([int]$p, [byte[]]$body, [int]$ms) {
  $q = [Net.HttpWebRequest][Net.WebRequest]::Create("http://127.0.0.1:$p/"); $q.Proxy = $null; $q.KeepAlive = $false; $q.Timeout = $ms; $q.ReadWriteTimeout = $ms
  if ($body) { $q.Method = 'POST'; $q.ContentType = 'text/xml;charset=utf-8'; $q.ContentLength = $body.Length; $o = $q.GetRequestStream(); $o.Write($body, 0, $body.Length); $o.Close() }
  $r = $q.GetResponse(); try { $m = New-Object IO.MemoryStream; $r.GetResponseStream().CopyTo($m); return , $m.ToArray() } finally { $r.Close() }
}
# A cloud server can be shared. Only the Tally started in this session is ever used, whatever else listens on port 9000.
function Find-Tally {
  if ($TestPort) { $script:port = $TestPort; $script:state = 'ready'; return }
  $ids = @(Get-Process | Where-Object { $_.ProcessName -match '^tally' -and $_.SessionId -eq $session } | ForEach-Object { "$($_.Id)" })
  if (-not $ids.Count) { $script:port = 0; $script:state = 'notally'; return }
  $ports = @(netstat -ano -p TCP | ForEach-Object { $c = $_.Trim() -split '\s+'; if ($c.Count -ge 5 -and $c[3] -eq 'LISTENING' -and $ids -contains $c[4]) { [int]($c[1] -replace '^.*:', '') } } | Select-Object -Unique)
  if ($script:port -and $ports -contains $script:port) { $script:state = 'ready'; return }
  $script:port = 0; $script:state = 'noport'
  foreach ($p in $ports) { try { if ([Text.Encoding]::ASCII.GetString((Invoke-Http $p $null 4000)) -match 'Tally[\s\S]*Running') { $script:port = $p; $script:state = 'ready'; return } } catch { } }
}
function Send-Beat([string]$busy) {
  $script:n++; $j = @{ v = 1; id = $me; n = $script:n; state = $script:state; busy = $busy } | ConvertTo-Json -Compress
  [IO.File]::WriteAllText((Join-Link 'alive.json'), $j, $utf8); $script:beat = [DateTime]::Now
}
function Show-State([string]$t) { if ($t -ne $script:shown) { $script:shown = $t; Write-Host ("  {0:HH:mm}  {1}" -f (Get-Date), $t) } }
function Write-Answer([string]$id, [byte[]]$b, [string]$ext) { $t = Join-Link "t-$id.tmp"; [IO.File]::WriteAllBytes($t, $b); [IO.File]::Move($t, (Join-Link "r-$id.$ext")) }
function Invoke-Question([string]$file) {
  $id = [IO.Path]::GetFileNameWithoutExtension($file).Substring(2); $x = [IO.File]::ReadAllBytes($file); [IO.File]::Delete($file)
  $out = $null; $ext = 'gz'
  try {
    $s = [Text.Encoding]::UTF8.GetString($x); $kinds = [regex]::Matches($s, '(?i)<TALLYREQUEST[^>]*>\s*([^<]*?)\s*</TALLYREQUEST>')
    if ($kinds.Count -ne 1 -or $kinds[0].Groups[1].Value -ne 'Export' -or $s -match '(?i)<(IMPORTDATA|ACTION)\b') { throw 'refused|Only reading is allowed.' }
    Find-Tally; $script:checked = [DateTime]::Now; if ($script:state -ne 'ready') { throw "$($script:state)|" }
    Send-Beat $id
    try { $a = Invoke-Http $script:port $x 290000 } catch { $script:checked = [DateTime]::MinValue; throw "tally|Tally did not answer: $($_.Exception.GetBaseException().Message)" }
    $m = New-Object IO.MemoryStream; $z = New-Object IO.Compression.GZipStream($m, [IO.Compression.CompressionMode]::Compress); $z.Write($a, 0, $a.Length); $z.Close()
    $out = $m.ToArray()
  } catch { $ext = 'err'; $out = $utf8.GetBytes([string]$_.Exception.Message) }
  Write-Answer $id $out $ext
  Send-Beat ''
}

Write-Host ''; Write-Host '  Tally cloud helper'; Write-Host '  Keep this window open while you use the MIS tool. Close it to stop.'; Write-Host '  It only reads from Tally. If you click inside this window it pauses: press Esc to go on.'; Write-Host ''
$started = $false
while ($true) {
  try {
    if (-not $started) { [IO.File]::WriteAllText((Join-Link 'owner.txt'), $me, $utf8); $started = $true }
    if (([DateTime]::Now - $checked).TotalSeconds -gt 10) { $checked = [DateTime]::Now; Find-Tally }
    if (([DateTime]::Now - $beat).TotalSeconds -gt 4) {
      if ([IO.File]::ReadAllText((Join-Link 'owner.txt')).Trim() -ne $me) { Write-Host '  The helper was started again in another window, so this one has stopped.'; break }
      Send-Beat ''
    }
    if ($state -eq 'ready') { Show-State 'Connected to Tally. Waiting for the MIS tool.' }
    elseif ($state -eq 'notally') { Show-State 'Tally is not open in this cloud session. Open it, and open the company.' }
    else { Show-State 'Tally is open but its connection is off. In Tally: F1 (Help) > Settings > Connectivity > Client/Server configuration: acts as Both, port 9000 (if that is taken, 9005). Then restart Tally.' }
    foreach ($f in @([IO.Directory]::GetFiles($Link, 'q-*.xml'))) { Invoke-Question $f }
    Start-Sleep -Milliseconds 250
  } catch { Show-State 'The folder on your own computer cannot be reached. Waiting for it to come back.'; Start-Sleep -Seconds 3 }
}
