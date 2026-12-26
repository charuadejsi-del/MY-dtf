# Essai sur un vrai Windows : une fausse fenetre PrintExp (memes identifiants) lue visible, couverte, reduite puis cachee.
param([string[]]$Probe = @("$PSScriptRoot\..\..\collector\printexp-probe.ps1"), [switch]$Report)
$ErrorActionPreference = 'Stop'
$dir = Join-Path $env:TEMP ('px' + [guid]::NewGuid().ToString('N')); New-Item -ItemType Directory $dir | Out-Null
$exe = Join-Path $dir 'PrintExpFake.exe'
Add-Type -OutputAssembly $exe -OutputType WindowsApplication -ReferencedAssemblies System.Windows.Forms, System.Drawing -TypeDefinition @"
using System; using System.IO; using System.Windows.Forms; using System.Runtime.InteropServices;
public class F : Form {
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern IntPtr CreateWindowExW(int ex, string c, string t, int st, int x, int y, int w, int h, IntPtr p, IntPtr id, IntPtr i, IntPtr z);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern bool SetWindowTextW(IntPtr h, string t);
  int n = 0; IntPtr prog; string cmd;
  void Add(string c, int id, string t, bool on) { var h = CreateWindowExW(0, c, t, 0x50000000 | (on ? 0 : 0x08000000), 10, 10 + 22 * n++, 260, 20, Handle, (IntPtr)id, IntPtr.Zero, IntPtr.Zero); if (id == 1091) prog = h; }
  public F(string f) { cmd = f; Text = "PrintExp"; Width = 400; Height = 420; ShowInTaskbar = true;
    Load += (s, e) => { Add("STATIC",1091,"10.0%",true); Add("STATIC",1096,"0.24 m",true); Add("STATIC",1095,"0.48 m X 0.79 m",true); Add("STATIC",1094,"0/1",true);
      Add("STATIC",31028,"Printing...",true); Add("BUTTON",1124,"Mode",false); Add("STATIC",1280,"MD999 - test.prt",true); Add("BUTTON",11027,"Pause",true); Add("BUTTON",11028,"Cancel",true); Add("BUTTON",4,"Print",false); Add("BUTTON",5,"OpenFiles",false); };
    var t = new Timer { Interval = 100 }; int k = 0; t.Tick += (s, e) => { k++; SetWindowTextW(prog, (10 + k * 0.1).ToString("0.0", System.Globalization.CultureInfo.InvariantCulture) + "%");
      string c = ""; try { c = File.ReadAllText(cmd).Trim(); } catch {} if (c == "min") WindowState = FormWindowState.Minimized; else if (c == "hide") Hide(); else if (c == "show") { Show(); WindowState = FormWindowState.Normal; } else if (c == "quit") Application.Exit(); };
    t.Start(); }
  [STAThread] static void Main(string[] a) { Application.Run(new F(a[0])); }
}
"@
$cmd = Join-Path $dir 'cmd.txt'; Set-Content $cmd 'show'
$app = Start-Process $exe -ArgumentList "`"$cmd`"" -PassThru; Start-Sleep 3
$bad = 0; $cover = $null
try {
  foreach ($state in 'show', 'cover', 'min', 'hide', 'back') {
    if ($state -eq 'cover') { $cover = Start-Process notepad.exe -WindowStyle Maximized -PassThru } else { Set-Content $cmd ($state -replace 'back', 'show') }
    Start-Sleep 2
    foreach ($p in $Probe) {
      $r = @(1..2 | ForEach-Object { $sw = [Diagnostics.Stopwatch]::StartNew(); $els = (powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $p -Process PrintExpFake -Json | Out-String | ConvertFrom-Json); $ms = $sw.ElapsedMilliseconds
        [pscustomobject]@{ p = ($els | Where-Object id -eq '1091' | Select-Object -First 1).name; st = ($els | Where-Object id -eq '31028' | Select-Object -First 1).name; job = ($els | Where-Object id -eq '1280' | Select-Object -First 1).name; cancel = ($els | Where-Object id -eq '11028' | Select-Object -First 1).enabled; print = ($els | Where-Object id -eq '4' | Select-Object -First 1).enabled; n = @($els).Count; ms = $ms } })
      $ok = $r[0].p -and $r[1].p -and $r[0].p -ne $r[1].p -and $r[1].st -eq 'Printing...' -and $r[1].job -like 'MD999*' -and $r[1].cancel -eq $true -and $r[1].print -eq $false
      Write-Host ("{0,-6} {1,-20} ok={2} {3}" -f $state, (Split-Path $p -Leaf), [bool]$ok, ($r[1] | ConvertTo-Json -Compress))
      if (-not $ok) { $bad++ }
      if ($Report -and $state -in 'show','min') { Write-Host ('ids ' + (@($els | ForEach-Object { "$($_.type -replace 'ControlType.','')/$($_.id)/$($_.name)" }) -join ' ; '))
        $lf = Join-Path $dir 'loop.txt'; $lp = Start-Process powershell.exe -ArgumentList '-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',"`"$p`"",'-Process','PrintExpFake','-Loop','-IntervalMs','10' -RedirectStandardOutput $lf -PassThru -NoNewWindow; Start-Sleep 8; Stop-Process -Id $lp.Id -Force; Start-Sleep 1; Write-Host "boucle 8 s : $((Get-Content $lf | Measure-Object -Line).Lines) lectures" }
    }
  }
} finally { Set-Content $cmd 'quit'; if ($cover) { Stop-Process -Id $cover.Id -ErrorAction SilentlyContinue }; Start-Sleep 1; Stop-Process -Id $app.Id -ErrorAction SilentlyContinue }
if ($bad -and -not $Report) { throw "$bad etat(s) sans lecture" }
