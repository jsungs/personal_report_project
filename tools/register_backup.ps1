# Run manually once from the intended Docker Desktop user's Windows session.
[CmdletBinding(SupportsShouldProcess)]
param([ValidateRange(0,23)][int]$Hour = 3)
$ErrorActionPreference = 'Stop'
$Python = (Get-Command python.exe -CommandType Application | Select-Object -First 1).Source
$Script = Join-Path $PSScriptRoot 'backup_active_db.py'
$Root = Split-Path $PSScriptRoot -Parent
$Task = 'MEWS daily database backup'
$Action = New-ScheduledTaskAction -Execute $Python -Argument ('-B "' + $Script + '"') -WorkingDirectory $Root
$Trigger = New-ScheduledTaskTrigger -Daily -At ([datetime]::Today.AddHours($Hour))
$Settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 20) -MultipleInstances IgnoreNew
if ($PSCmdlet.ShouldProcess($Task,'Register daily local backup')) {
    Register-ScheduledTask -TaskName $Task -Action $Action -Trigger $Trigger -Settings $Settings -Force
}
