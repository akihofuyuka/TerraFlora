param(
    [Parameter(Mandatory = $true)]
    [string]$GameDir,
    [string]$OutFile = ""
)

if ([string]::IsNullOrWhiteSpace($OutFile)) {
    $repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
    $OutFile = Join-Path $repoRoot "public\data\map-palette.min.json"
}

if ([IntPtr]::Size -ne 4) {
    $ps32 = Join-Path $env:SystemRoot "SysWOW64\WindowsPowerShell\v1.0\powershell.exe"
    & $ps32 -NoProfile -ExecutionPolicy Bypass -File $PSCommandPath -GameDir $GameDir -OutFile $OutFile
    exit $LASTEXITCODE
}

$ErrorActionPreference = "Stop"

[Environment]::CurrentDirectory = $GameDir
$asm = [System.Reflection.Assembly]::LoadFrom((Join-Path $GameDir "Terraria.exe"))
$script:inResolve = $false
[AppDomain]::CurrentDomain.add_AssemblyResolve({
    param($s, $e)
    $short = ($e.Name -split ",")[0]
    if ($short.EndsWith(".resources") -or $script:inResolve) { return $null }
    $script:inResolve = $true
    try {
        foreach ($rn in $asm.GetManifestResourceNames()) {
            if ($rn.EndsWith("$short.dll", [StringComparison]::OrdinalIgnoreCase)) {
                $st = $asm.GetManifestResourceStream($rn)
                $buf = New-Object byte[] $st.Length
                $null = $st.Read($buf, 0, $buf.Length)
                return [System.Reflection.Assembly]::Load($buf)
            }
        }
        $cand = Join-Path $GameDir "$short.dll"
        if (Test-Path $cand) { return [System.Reflection.Assembly]::LoadFrom($cand) }
        return $null
    } finally {
        $script:inResolve = $false
    }
})

$asm.GetType("Terraria.Program").GetField("SavePath").SetValue($null, $env:TEMP)

$main = $asm.GetType("Terraria.Main")
[System.Runtime.CompilerServices.RuntimeHelpers]::RunClassConstructor($main.TypeHandle)
$staticFlags = [System.Reflection.BindingFlags]"Public,NonPublic,Static"

$main.GetField("rand", $staticFlags).SetValue($null, [Activator]::CreateInstance($asm.GetType("Terraria.Utilities.UnifiedRandom")))
$main.GetMethod("Initialize_TileAndNPCData1", $staticFlags).Invoke($null, $null)
$main.GetMethod("Initialize_TileAndNPCData2", $staticFlags).Invoke($null, $null)

$lmType = $asm.GetType("Terraria.Localization.LanguageManager")
$lm = $lmType.GetField("Instance", $staticFlags).GetValue($null)
$lmType.GetMethod("SetLanguage", [Type[]]@([string])).Invoke($lm, @("zh-Hans"))
$lang = $asm.GetType("Terraria.Lang")
$lang.GetMethod("InitializeLegacyLocalization", $staticFlags).Invoke($null, $null)

$mh = $asm.GetType("Terraria.Map.MapHelper")
$mh.GetMethod("Initialize", $staticFlags).Invoke($null, $null)

$colorLookup = $mh.GetField("colorLookup", $staticFlags).GetValue($null)
$tileLookup = $mh.GetField("tileLookup", $staticFlags).GetValue($null)
$wallLookup = $mh.GetField("wallLookup", $staticFlags).GetValue($null)
$liqPos = [int]$mh.GetField("liquidPosition", $staticFlags).GetValue($null)
$skyPos = [int]$mh.GetField("skyPosition", $staticFlags).GetValue($null)
$dirtPos = [int]$mh.GetField("dirtPosition", $staticFlags).GetValue($null)
$rockPos = [int]$mh.GetField("rockPosition", $staticFlags).GetValue($null)
$hellPos = [int]$mh.GetField("hellPosition", $staticFlags).GetValue($null)

function ColorToRgb([object]$c) {
    return (([int]$c.R) -shl 16) -bor (([int]$c.G) -shl 8) -bor ([int]$c.B)
}

$tColors = New-Object int[] $tileLookup.Length
for ($i = 0; $i -lt $tileLookup.Length; $i++) {
    $ci = [int]$tileLookup[$i]
    if ($ci -gt 0 -and $ci -lt $colorLookup.Length) {
        $tColors[$i] = ColorToRgb $colorLookup[$ci]
    } else {
        $tColors[$i] = 0
    }
}

$wColors = New-Object int[] $wallLookup.Length
for ($i = 0; $i -lt $wallLookup.Length; $i++) {
    $ci = [int]$wallLookup[$i]
    if ($ci -gt 0 -and $ci -lt $colorLookup.Length) {
        $wColors[$i] = ColorToRgb $colorLookup[$ci]
    } else {
        $wColors[$i] = 0
    }
}

$lColors = @(
    (ColorToRgb $colorLookup[$liqPos + 0]),
    (ColorToRgb $colorLookup[$liqPos + 1]),
    (ColorToRgb $colorLookup[$liqPos + 2]),
    (ColorToRgb $colorLookup[$liqPos + 3])
)

$bgColors = @(
    (ColorToRgb $colorLookup[$skyPos]),
    (ColorToRgb $colorLookup[$skyPos + 255]),
    (ColorToRgb $colorLookup[$dirtPos]),
    (ColorToRgb $colorLookup[$dirtPos + 255]),
    (ColorToRgb $colorLookup[$rockPos]),
    (ColorToRgb $colorLookup[$rockPos + 255]),
    (ColorToRgb $colorLookup[$hellPos])
)

# Extract Chinese display names for tiles (MapObjectName + fallback from ContentSamples item createTile + internal name)
$getMapObjName = $lang.GetMethod("GetMapObjectName", $staticFlags)
$tileNameByTileId = @{}

$cs = $asm.GetType("Terraria.ID.ContentSamples")
try { $cs.GetMethod("Initialize", $staticFlags).Invoke($null, $null) } catch {}
$itemsByType = $cs.GetField("ItemsByType", $staticFlags).GetValue($null)
$itemTileName = @{}
if ($null -ne $itemsByType) {
    foreach ($kv in $itemsByType.GetEnumerator()) {
        $it = $kv.Value
        $ct = [int]$it.createTile
        if ($ct -ge 0 -and -not $itemTileName.ContainsKey($ct)) {
            $nm = [string]$it.Name
            if (-not [string]::IsNullOrWhiteSpace($nm)) {
                $itemTileName[$ct] = $nm
            }
        }
    }
}

$tileIdType = $asm.GetType("Terraria.ID.TileID")
$internalTileNames = @{}
foreach ($f in $tileIdType.GetFields([System.Reflection.BindingFlags]"Public,Static")) {
    if ($f.IsLiteral -and ($f.FieldType.Name -in @("Int16", "UInt16", "Int32", "Byte"))) {
        $tid = [int]$f.GetRawConstantValue()
        if ($tid -ge 0 -and -not $internalTileNames.ContainsKey($tid)) {
            $internalTileNames[$tid] = $f.Name
        }
    }
}

for ($i = 0; $i -lt $tileLookup.Length; $i++) {
    $ci = [int]$tileLookup[$i]
    $nm = ""
    if ($ci -gt 0 -and $null -ne $getMapObjName) {
        try {
            $nm = [string]$getMapObjName.Invoke($null, @([int]$ci))
        } catch {
            $nm = ""
        }
    }
    if ([string]::IsNullOrWhiteSpace($nm) -and $itemTileName.ContainsKey($i)) {
        $nm = $itemTileName[$i]
    }
    if ([string]::IsNullOrWhiteSpace($nm) -and $internalTileNames.ContainsKey($i)) {
        $nm = $internalTileNames[$i]
    }
    if (-not [string]::IsNullOrWhiteSpace($nm)) {
        $tileNameByTileId[[string]$i] = $nm
    }
}

$outParent = Split-Path -Parent $OutFile
if (-not [string]::IsNullOrWhiteSpace($outParent)) {
    New-Item -ItemType Directory -Force -Path $outParent | Out-Null
}

$tnJson = $tileNameByTileId | ConvertTo-Json -Compress
$json = "{`"t`":[$($tColors -join ',')],`"w`":[$($wColors -join ',')],`"l`":[$($lColors -join ',')],`"bg`":[$($bgColors -join ',')],`"tn`":$tnJson}"
[System.IO.File]::WriteAllText($OutFile, $json, [System.Text.UTF8Encoding]::new($false))
Write-Output ("Generated map-palette.min.json: tiles=$($tColors.Length), walls=$($wColors.Length), named=$($tileNameByTileId.Count), bytes=$($json.Length)")
