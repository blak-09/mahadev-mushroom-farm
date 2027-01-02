# Interactive Windows setup. Only fixed, non-sensitive progress labels go to disk.
param([switch]$CheckLayout)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()
$root = Split-Path $PSScriptRoot -Parent
$node = (Get-Command node.exe -CommandType Application | Select-Object -First 1).Source
$logDir = Join-Path $env:LOCALAPPDATA 'MahadevFarm\winter-night-07353211'
[void][IO.Directory]::CreateDirectory($logDir)
$statusPath = Join-Path $logDir 'setup-stage.txt'
function Set-FarmStage([string]$stage) {
  if (!$CheckLayout) { [IO.File]::WriteAllText($statusPath,$stage) }
}
$form = New-Object Windows.Forms.Form
$form.Text = 'Mahadev Farm | Private login setup'
$form.StartPosition = 'CenterScreen'
$form.ClientSize = New-Object Drawing.Size(690,620)
$form.AutoScroll = $true
$form.Font = New-Object Drawing.Font('Segoe UI',10)
$form.BackColor = [Drawing.Color]::White
function New-FarmLabel($message,$x,$y,$w,$h) {
  $label = New-Object Windows.Forms.Label
  $label.Text = $message
  $label.SetBounds($x,$y,$w,$h)
  $form.Controls.Add($label)
  return $label
}
$title = New-FarmLabel 'Mahadev Farm   /   Neon production' 20 14 640 34
$title.Font = New-Object Drawing.Font('Segoe UI',15,[Drawing.FontStyle]::Bold)
$title.ForeColor = [Drawing.Color]::DarkGreen
$note = New-FarmLabel "Use the same saved passwords from the last attempt. Never paste a connection URL." 20 51 650 37
$labels = @('1    Neon owner password','2    farm_app password (40-100)','      Repeat farm_app password','3    Administrator username','      Admin password (16-128)','      Repeat admin password','4    Accountant username','      Staff password (16-128)','      Repeat staff password')
$boxes = @()
for ($i=0; $i -lt 9; $i++) {
  $y = 94 + 43*$i
  $null = New-FarmLabel $labels[$i] 20 $y 267 30
  $b = New-Object Windows.Forms.TextBox
  $b.SetBounds(291,$y,374,30)
  $b.UseSystemPasswordChar = ($i -notin @(3,6))
  $b.TabIndex = $i
  $form.Controls.Add($b)
  $boxes += $b
}
$message = New-FarmLabel 'Use 40-100 letters, digits, _ or - for farm_app. Use two different private login passwords.' 20 490 646 60
$button = New-Object Windows.Forms.Button
$button.Text = 'Create and verify both accounts'
$button.SetBounds(20,555,645,45)
$button.BackColor = [Drawing.Color]::DarkGreen
$button.ForeColor = [Drawing.Color]::White
$button.TabIndex = 9
$form.Controls.Add($button)
$button.Add_Click({
  $message.ForeColor = [Drawing.Color]::DarkRed
  $a = @($boxes | ForEach-Object { $_.Text })
  if ($a[0].Length -lt 10 -or $a[0].Contains('://')) { $message.Text = 'Enter just the Neon owner password.'; return }
  if ($a[1] -cnotmatch '^[a-zA-Z0-9_-]{40,100}$' -or $a[1] -cne $a[2]) { $message.Text = 'Check the farm_app password format and repeated password.'; return }
  if (!$a[3].Trim() -or !$a[6].Trim() -or $a[3].Trim() -eq $a[6].Trim() -or $a[3].Length -gt 60 -or $a[6].Length -gt 60) { $message.Text = 'Enter two different usernames of up to 60 characters.'; return }
  foreach ($i in @(4,7)) {
    if ($a[$i].Trim().Length -lt 16 -or $a[$i].Length -gt 128 -or $a[$i] -cne $a[$i+1]) { $message.Text = 'Check both login password lengths and their repeats.'; return }
  }
  if (($a[0,1,4,7] | Sort-Object -Unique).Count -ne 4) { $message.Text = 'Use separate passwords for all four purposes.'; return }
  $button.Enabled = $false
  $message.Text = 'Checking Neon and creating both accounts. Please wait...'
  $form.Refresh()
  try {
    Set-FarmStage 'checking'
    $p = New-Object Diagnostics.Process
    $p.StartInfo.FileName = $node
    $p.StartInfo.Arguments = 'scripts/farm-neon.cjs --new-farm --form'
    $p.StartInfo.WorkingDirectory = $root
    $p.StartInfo.UseShellExecute = $false
    $p.StartInfo.CreateNoWindow = $true
    $p.StartInfo.RedirectStandardInput = $true
    $p.StartInfo.RedirectStandardOutput = $true
    $p.StartInfo.RedirectStandardError = $true
    [void]$p.Start()
    $stdout = $p.StandardOutput.ReadToEndAsync()
    $stderr = $p.StandardError.ReadToEndAsync()
    $bytes = [Text.Encoding]::UTF8.GetBytes((ConvertTo-Json -InputObject $a -Compress))
    $p.StandardInput.BaseStream.Write($bytes,0,$bytes.Length)
    $p.StandardInput.Close()
    $p.WaitForExit()
    if ($p.ExitCode -eq 0 -and $stdout.Result.Contains('COMPLETE:')) {
      foreach ($b in $boxes) { $b.Clear(); $b.Enabled = $false }
      $message.ForeColor = [Drawing.Color]::DarkGreen
      $message.Text = 'SUCCESS - Both accounts and restricted database login verified. You may close this window.'
      $button.Text = 'Both accounts verified'
      Set-FarmStage 'success'
    } else {
      $stage = 'setup'
      if ($stderr.Result -match 'Stopped at (schema|preflight|Neon owner|owner reconnect|app password|private accounts|new accounts and permissions|post-commit verification)( P\d{4})?') { $stage = $Matches[1] + $Matches[2] }
      Set-FarmStage $stage
      $message.Text = 'Stopped at ' + $stage + '. Keep this window open and tell Codex only this step.'
      $button.Enabled = !$stage.StartsWith('post-commit')
    }
  } catch {
    Set-FarmStage 'local error'
    $message.Text = 'Local setup error. Keep this window open and tell Codex.'
    $button.Enabled = $true
  }
})
if ($CheckLayout) { $form.Dispose(); exit 0 }
Set-FarmStage 'waiting'
$form.Add_Shown({ $form.Activate(); [void]$boxes[0].Focus() })
[void]$form.ShowDialog()
$form.Dispose()
