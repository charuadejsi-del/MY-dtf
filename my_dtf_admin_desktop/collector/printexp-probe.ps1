# My DTF - lecture seule de la fenetre PrintExp (Windows UI Automation) et rapport de diagnostic.
# Ne clique sur rien, ne tape rien, n'envoie aucune commande : lit seulement les proprietes des elements.
#   -Json            : liste des elements (nom, id, type, valeur) en JSON pour le collecteur
#   -Report <dossier>: rapport complet (version de PrintExp, dossiers de journaux, arbre de la fenetre)
param([string]$Process = 'PrintExp', [switch]$Json, [switch]$Loop, [int]$IntervalMs = 3000, [int]$ParentPid = 0, [string]$Report)
$ErrorActionPreference = 'SilentlyContinue'
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch {}
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes

# Lecture de secours par les fenetres Win32 : reste possible quand PrintExp est reduit, cache ou couvert.
# GetWindowText/WM_GETTEXT avec delai court : lecture seule, aucun clic, aucune commande.
Add-Type -TypeDefinition @"
using System; using System.Text; using System.Collections.Generic; using System.Runtime.InteropServices;
public class PxRow { public string window, name, id, type, cls, value; public bool offscreen, enabled; }
public static class PxWin {
  delegate bool Cb(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(Cb cb, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr p, Cb cb, IntPtr l);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern int GetDlgCtrlID(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsWindowEnabled(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h, uint f);
  [DllImport("user32.dll", EntryPoint="GetWindowLongW")] static extern int GetWindowLong(IntPtr h, int i);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet=CharSet.Unicode, EntryPoint="SendMessageTimeoutW")] static extern IntPtr SendText(IntPtr h, uint m, IntPtr w, StringBuilder s, uint f, uint ms, out IntPtr r);
  static bool Text(IntPtr h, out string t) { var b = new StringBuilder(512); IntPtr r; bool ok = SendText(h, 0x000D, (IntPtr)512, b, 2, 300, out r) != IntPtr.Zero; t = b.ToString(); return ok; }
  public static List<PxRow> Read(int pid) {
    var rows = new List<PxRow>(); var tops = new List<IntPtr>();
    EnumWindows((h, l) => { uint p; GetWindowThreadProcessId(h, out p); if (p == (uint)pid) tops.Add(h); return true; }, IntPtr.Zero);
    foreach (var top in tops) {
      string title; if (!Text(top, out title)) continue;      // fenetre bloquee : on ne l'attend pas
      EnumChildWindows(top, (h, l) => {
        int id = GetDlgCtrlID(h); if (id <= 0 || id >= 65535) return true;
        string t; if (!Text(h, out t)) return true;
        bool shown = true;
        for (var w = h; w != IntPtr.Zero && w != top; w = GetAncestor(w, 1)) if ((GetWindowLong(w, -16) & 0x10000000) == 0) { shown = false; break; }
        var c = new StringBuilder(128); GetClassName(h, c, 128);
        rows.Add(new PxRow { window = title, name = t, id = id.ToString(), type = "Win32", cls = c.ToString(), value = null, offscreen = !shown, enabled = IsWindowEnabled(h) });
        return true;
      }, IntPtr.Zero);
    }
    return rows;
  }
}
"@

# Toutes les proprietes sont lues en un seul appel (cache) au lieu d'un appel par propriete.
$AE = [System.Windows.Automation.AutomationElement]
$VP = [System.Windows.Automation.ValuePattern]::ValueProperty
$cache = New-Object System.Windows.Automation.CacheRequest
foreach ($pr in @($AE::NameProperty, $AE::AutomationIdProperty, $AE::ControlTypeProperty, $AE::ClassNameProperty, $AE::IsOffscreenProperty, $AE::IsEnabledProperty, $VP)) { $cache.Add($pr) }

function Get-Uia($procs) {
  $out = New-Object System.Collections.ArrayList
  foreach ($p in $procs) {
    $cond = New-Object System.Windows.Automation.PropertyCondition($AE::ProcessIdProperty, $p.Id)
    $wins = $AE::RootElement.FindAll([System.Windows.Automation.TreeScope]::Children, $cond)
    foreach ($w in $wins) {
      $title = $w.Current.Name; $all = $null
      $scope = $cache.Activate()
      try { $all = $w.FindAll([System.Windows.Automation.TreeScope]::Subtree, [System.Windows.Automation.Condition]::TrueCondition) } catch {} finally { $scope.Dispose() }
      foreach ($e in $all) {
        $c = $e.Cached; $val = $null
        try { $val = $e.GetCachedPropertyValue($VP, $true); if ($val -isnot [string]) { $val = $null } } catch {}
        [void]$out.Add([pscustomobject]@{ window = $title; name = $c.Name; id = $c.AutomationId; type = $c.ControlType.ProgrammaticName; cls = $c.ClassName; value = $val; offscreen = $c.IsOffscreen; enabled = $c.IsEnabled })
      }
    }
  }
  return $out
}

# Champs indispensables : avancement (1091) et etat (31028).
function Test-Fields($els) {
  $ids = @{}; foreach ($e in $els) { if ($e.name -or $e.value) { $ids[[string]$e.id] = 1 } }
  return ($ids.ContainsKey('1091') -and $ids.ContainsKey('31028'))
}

function Get-Elements($procs) {
  $els = @(Get-Uia $procs)
  if (Test-Fields $els) { return $els }
  # Fenetre reduite ou cachee : on ajoute seulement les champs que la premiere lecture n'a pas vus.
  $seen = @{}; foreach ($e in $els) { if ($e.name -or $e.value) { $seen[[string]$e.id] = 1 } }
  $more = @(); foreach ($p in $procs) { try { $more += @([PxWin]::Read($p.Id) | Where-Object { -not $seen.ContainsKey($_.id) }) } catch {} }
  return @($els) + $more
}

$procs = Get-Process | Where-Object { $_.ProcessName -like "*$Process*" }

# -Loop : un seul processus qui relit la fenetre toutes les IntervalMs et ecrit une ligne JSON par lecture
# (evite de relancer PowerShell toutes les 3 s). S'arrete quand le programme My DTF ferme son entree.
if ($Loop) {
  while ($true) {
    $procs = Get-Process | Where-Object { $_.ProcessName -like "*$Process*" }
    $els = @(Get-Elements $procs | Where-Object { $_.name -or $_.value -or $_.id } | Select-Object name, id, type, value, enabled, offscreen)
    if ($els.Count -gt 0) { $line = ConvertTo-Json -InputObject $els -Compress -Depth 3 } else { $line = '[]' }
    try { [Console]::Out.WriteLine($line); [Console]::Out.Flush() } catch { exit 0 }
    if ($ParentPid -gt 0 -and -not (Get-Process -Id $ParentPid -ErrorAction SilentlyContinue)) { exit 0 }
    Start-Sleep -Milliseconds $IntervalMs
  }
}

if ($Json) {
  $els = Get-Elements $procs | Where-Object { $_.name -or $_.value -or $_.id } | Select-Object name, id, type, value, enabled, offscreen
  if ($els) { $els | ConvertTo-Json -Compress -Depth 3 } else { '[]' }
  exit 0
}

if ($Report) {
  New-Item -ItemType Directory -Force -Path $Report | Out-Null
  $f = Join-Path $Report 'printexp-rapport.txt'
  $lines = New-Object System.Collections.ArrayList
  [void]$lines.Add("My DTF - diagnostic PrintExp  $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')")
  [void]$lines.Add("Windows : $([Environment]::OSVersion.VersionString)")
  [void]$lines.Add('')
  [void]$lines.Add('== Processus ==')
  foreach ($p in $procs) {
    $path = $p.Path; $ver = (Get-Item $path).VersionInfo
    [void]$lines.Add("$($p.ProcessName) pid=$($p.Id) fenetre='$($p.MainWindowTitle)' minimisee? voir arbre")
    [void]$lines.Add("  exe=$path")
    [void]$lines.Add("  version fichier=$($ver.FileVersion) produit=$($ver.ProductName) $($ver.ProductVersion) societe=$($ver.CompanyName)")
  }
  if (-not $procs) { [void]$lines.Add("PrintExp n'est pas ouvert. Ouvrez-le puis relancez le diagnostic.") }

  [void]$lines.Add(''); [void]$lines.Add('== Dossiers candidats (journaux, historique, rapports) ==')
  $roots = @()
  foreach ($p in $procs) { if ($p.Path) { $roots += Split-Path $p.Path } }
  $roots += @("$env:ProgramFiles", "${env:ProgramFiles(x86)}", "$env:ProgramData", "$env:APPDATA", "$env:LOCALAPPDATA", 'C:\', 'D:\') | ForEach-Object { Get-ChildItem $_ -Directory -ErrorAction SilentlyContinue | Where-Object { $_.Name -match 'hoson|printexp|audley|print' } | ForEach-Object FullName }
  foreach ($r in ($roots | Sort-Object -Unique)) {
    [void]$lines.Add("[$r]")
    Get-ChildItem $r -Recurse -File -ErrorAction SilentlyContinue | Where-Object { $_.Extension -match '\.(log|txt|csv|xml|ini|json|db|mdb|sqlite|dat|his|rec)$' } |
      Sort-Object LastWriteTime -Descending | Select-Object -First 60 |
      ForEach-Object { [void]$lines.Add(("  {0:yyyy-MM-dd HH:mm}  {1,10} o  {2}" -f $_.LastWriteTime, $_.Length, $_.FullName)) }
  }

  [void]$lines.Add(''); [void]$lines.Add('== Arbre UI Automation de la fenetre PrintExp ==')
  foreach ($e in (Get-Elements $procs)) {
    [void]$lines.Add(("{0} | {1} | id={2} | cls={3} | nom='{4}' | valeur='{5}' | horsEcran={6} | actif={7}" -f $e.window, $e.type, $e.id, $e.cls, $e.name, $e.value, $e.offscreen, $e.enabled))
  }
  $lines | Set-Content -Path $f -Encoding UTF8
  # Copie des 3 journaux les plus recents (s'ils existent) pour ecrire les regles de lecture.
  $copy = Join-Path $Report 'journaux'; New-Item -ItemType Directory -Force -Path $copy | Out-Null
  foreach ($r in ($roots | Sort-Object -Unique)) {
    Get-ChildItem $r -Recurse -File -ErrorAction SilentlyContinue | Where-Object { $_.Extension -match '\.(log|txt|csv|xml|his|rec)$' -and $_.Length -lt 20MB } |
      Sort-Object LastWriteTime -Descending | Select-Object -First 3 | ForEach-Object { Copy-Item $_.FullName (Join-Path $copy ($_.Directory.Name + '__' + $_.Name)) -ErrorAction SilentlyContinue }
  }
  Write-Output $f
}
