param(
    [Parameter(Mandatory = $true)]
    [string]$GameDir,
    [string]$OutFile = ""
)

if ([string]::IsNullOrWhiteSpace($OutFile)) {
    $repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
    $OutFile = Join-Path $repoRoot "public\data\world-meta.min.json"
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
$instFlags = [System.Reflection.BindingFlags]"Public,NonPublic,Instance"

$main.GetField("rand", $staticFlags).SetValue($null, [Activator]::CreateInstance($asm.GetType("Terraria.Utilities.UnifiedRandom")))
$main.GetMethod("Initialize_TileAndNPCData1", $staticFlags).Invoke($null, $null)
$main.GetMethod("Initialize_TileAndNPCData2", $staticFlags).Invoke($null, $null)

$lmType = $asm.GetType("Terraria.Localization.LanguageManager")
$lm = $lmType.GetField("Instance", $staticFlags).GetValue($null)
$lmType.GetMethod("SetLanguage", [Type[]]@([string])).Invoke($lm, @("zh-Hans"))
$asm.GetType("Terraria.Lang").GetMethod("InitializeLegacyLocalization", $staticFlags).Invoke($null, $null)

$cs = $asm.GetType("Terraria.ID.ContentSamples")
try { $cs.GetMethod("Initialize", $staticFlags).Invoke($null, $null) } catch {}
$cs.GetMethod("FillNpcRarities", $staticFlags).Invoke($null, $null)

$idb = [Activator]::CreateInstance($asm.GetType("Terraria.GameContent.ItemDropRules.ItemDropDatabase"))
$idb.Populate()
$main.GetField("ItemDropsDB", $staticFlags).SetValue($null, $idb)

$bd = [Activator]::CreateInstance($asm.GetType("Terraria.GameContent.Bestiary.BestiaryDatabase"))
$pop = [Activator]::CreateInstance($asm.GetType("Terraria.GameContent.Bestiary.BestiaryDatabaseNPCsPopulator"))
$pop.Populate($bd)
$cs.GetMethod("RebuildBestiarySortingIDsByBestiaryDatabaseContents", $staticFlags).Invoke($null, @($bd))

$lang = $asm.GetType("Terraria.Lang")
$getNpcName = $lang.GetMethod("GetNPCNameValue", $staticFlags)

# 1. Banners
$bs = $asm.GetType("Terraria.GameContent.BannerSystem")
$maxBanners = [int]$bs.GetField("MaxBannerTypes", $staticFlags).GetValue($null)
$b2i = $bs.GetMethod("BannerToItem", $staticFlags)
$b2n = $bs.GetMethod("BannerToNPC", $staticFlags)

$banners = New-Object System.Collections.Generic.List[object]
for ($b = 1; $b -lt $maxBanners; $b++) {
    $iid = [int]$b2i.Invoke($null, @($b))
    $nid = [int]$b2n.Invoke($null, @($b))
    if ($iid -le 0 -and $nid -le 0) { continue }
    $nm = [string]$getNpcName.Invoke($null, @($nid))
    if ([string]::IsNullOrWhiteSpace($nm)) { $nm = "Banner #$b" }
    $banners.Add([pscustomobject]@{
        b = $b
        n = $nid
        i = $iid
        name = $nm
    })
}

# 2. Bestiary
$npcsByNetId = $cs.GetField("NpcsByNetId", $staticFlags).GetValue($null)
$netIdsByPersistent = $cs.GetField("NpcNetIdsByPersistentIds", $staticFlags).GetValue($null)
$sortingDict = $cs.GetField("NpcBestiarySortingId", $staticFlags).GetValue($null)

$bestiaryRaw = New-Object System.Collections.Generic.List[object]
$seenKeys = New-Object System.Collections.Generic.HashSet[string]
$idx = 0
foreach ($entry in $bd.Entries) {
    $idx++
    $prov = $entry.UIInfoProvider
    if ($null -eq $prov) { continue }
    if ($prov.GetType().Name -eq "HighestOfMultipleUICollectionInfoProvider") {
        $arr = $prov.GetType().GetField("_providers", $instFlags).GetValue($prov)
        $mainIdx = [int]$prov.GetType().GetField("_mainProviderIndex", $instFlags).GetValue($prov)
        if ($null -ne $arr -and $mainIdx -ge 0 -and $mainIdx -lt $arr.Length) {
            $prov = $arr[$mainIdx]
        }
    }

    $pt = $prov.GetType()
    $pName = $pt.Name
    $keyField = $pt.GetField("_persistentIdentifierToCheck", $instFlags)
    if ($null -eq $keyField) {
        $keyField = $pt.GetField("_goldCritterPersistentId", $instFlags)
    }
    $key = if ($null -ne $keyField) { [string]$keyField.GetValue($prov) } else { "" }
    if ([string]::IsNullOrWhiteSpace($key) -or -not $seenKeys.Add($key)) { continue }

    $npcId = 0
    $namePlateKey = ""
    foreach ($info in $entry.Info) {
        $inName = $info.GetType().Name
        if ($inName -eq "NPCNetIdBestiaryInfoElement" -and $npcId -eq 0) {
            $prop = $info.GetType().GetProperty("NetId", $instFlags)
            if ($null -ne $prop) {
                $npcId = [int]$prop.GetValue($info, $null)
            }
        } elseif ($inName -eq "NamePlateInfoElement") {
            $kf = $info.GetType().GetField("_key", $instFlags)
            if ($null -ne $kf) { $namePlateKey = [string]$kf.GetValue($info) }
            if ($npcId -eq 0) {
                $nf = $info.GetType().GetField("_npcNetId", $instFlags)
                if ($null -ne $nf) { $npcId = [int]$nf.GetValue($info) }
            }
        }
    }
    if ($npcId -eq 0 -and $netIdsByPersistent.ContainsKey($key)) {
        $npcId = [int]$netIdsByPersistent[$key]
    }

    $nm = if ($npcId -ne 0) { [string]$getNpcName.Invoke($null, @($npcId)) } else { "" }
    if ([string]::IsNullOrWhiteSpace($nm) -and -not [string]::IsNullOrWhiteSpace($namePlateKey)) {
        $nm = [string]$lmType.GetMethod("GetTextValue", [Type[]]@([string])).Invoke($lm, @($namePlateKey))
    }
    if ([string]::IsNullOrWhiteSpace($nm) -or $nm -eq $namePlateKey) { $nm = $key }

    $isBoss = $false
    if ($npcId -ne 0 -and $npcsByNetId.ContainsKey($npcId)) {
        $isBoss = [bool]$npcsByNetId[$npcId].boss
    }

    $cat = "e"
    $maxKills = 50
    if ($pName -eq "TownNPCUICollectionInfoProvider") {
        $cat = "t"
        $maxKills = 0
    } elseif ($pName -eq "CritterUICollectionInfoProvider" -or $pName -eq "GoldCritterUICollectionInfoProvider") {
        $cat = "c"
        $maxKills = 0
    } else {
        $quickField = $pt.GetField("_quickUnlock", $instFlags)
        $quick = if ($null -ne $quickField) { [bool]$quickField.GetValue($prov) } else { $false }
        $killsField = $pt.GetField("_killCountNeededToFullyUnlock", $instFlags)
        if ($null -ne $killsField) {
            $maxKills = [int]$killsField.GetValue($prov)
        }
        if ($quick -or $isBoss) {
            $cat = "b"
            $maxKills = 1
        } else {
            $cat = "e"
            if ($maxKills -le 0) { $maxKills = 50 }
        }
    }

    $sortOrder = $idx
    if ($npcId -ne 0 -and $sortingDict.ContainsKey($npcId)) {
        $sortOrder = [int]$sortingDict[$npcId]
    }

    $bestiaryRaw.Add([pscustomobject]@{
        k = $key
        n = $npcId
        name = $nm
        t = $cat
        m = $maxKills
        s = $sortOrder
    })
}

$bestiary = $bestiaryRaw | Sort-Object -Property s, k

# 3. NPC ID -> CN Name dictionary
$npcIdType = $asm.GetType("Terraria.ID.NPCID")
$maxNpcId = [int]$npcIdType.GetField("Count", $staticFlags).GetValue($null)
$npcsDict = [ordered]@{}
for ($id = 1; $id -lt $maxNpcId; $id++) {
    $nm = [string]$getNpcName.Invoke($null, @($id))
    if (-not [string]::IsNullOrWhiteSpace($nm)) {
        $npcsDict["$id"] = $nm
    }
}

$payload = [ordered]@{
    banners = $banners
    bestiary = $bestiary
    npcs = $npcsDict
}

$outDir = Split-Path -Parent $OutFile
if (-not (Test-Path $outDir)) { New-Item -ItemType Directory -Force -Path $outDir | Out-Null }
$json = $payload | ConvertTo-Json -Depth 5 -Compress
[System.IO.File]::WriteAllText($OutFile, $json, [System.Text.UTF8Encoding]::new($false))
Write-Output "Exported banners=$($banners.Count), bestiary=$($bestiary.Count), npcs=$($npcsDict.Count) -> $OutFile"
