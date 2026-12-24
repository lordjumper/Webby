param([int]$Root,[int]$Sec=6)
$all=Get-CimInstance Win32_Process | Select ProcessId,ParentProcessId
$ids=@($Root); do { $n=$ids.Count; $ids=@($ids + ($all | ? { $ids -contains $_.ParentProcessId } | % ProcessId) | Select -Unique) } while($ids.Count -ne $n)
$cpu={ $t=0; foreach($i in $ids){ $p=Get-Process -Id $i -EA SilentlyContinue; if($p){ $t+=$p.TotalProcessorTime.TotalMilliseconds } }; $t }
$a=& $cpu; $sw=[Diagnostics.Stopwatch]::StartNew()
$g=0;$vm=0
try { $c=Get-Counter '\GPU Engine(*)\Utilization Percentage' -SampleInterval $Sec -MaxSamples 1 -EA Stop; foreach($s in $c.CounterSamples){ if($s.InstanceName -match '^pid_(\d+)_.*engtype_3d' -and $ids -contains [int]$Matches[1]){ $g+=$s.CookedValue } } } catch { $g=-1; Start-Sleep $Sec }
$b=& $cpu; $ms=$sw.ElapsedMilliseconds
try { foreach($s in (Get-Counter '\GPU Process Memory(*)\Dedicated Usage' -EA Stop).CounterSamples){ if($s.InstanceName -match '^pid_(\d+)_' -and $ids -contains [int]$Matches[1]){ $vm+=$s.CookedValue } } } catch { $vm=-1 }
$ram=0; Get-CimInstance Win32_PerfFormattedData_PerfProc_Process | ? { $ids -contains $_.IDProcess } | % { $ram+=$_.WorkingSetPrivate }
[pscustomobject]@{procs=$ids.Count;ramMB=[math]::Round($ram/1MB);cpuPct=[math]::Round(($b-$a)/$ms/[Environment]::ProcessorCount*100,1);gpuPct=[math]::Round($g,1);vramMB=[math]::Round($vm/1MB)} | ConvertTo-Json -Compress
