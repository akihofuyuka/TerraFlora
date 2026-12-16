param(
    [Parameter(Mandatory = $true)]
    [string]$GameDir,
    [string[]]$Cultures = @("en-US"),
    [switch]$All,
    [string]$OutDir = ""
)

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
if ([string]::IsNullOrWhiteSpace($OutDir)) {
    $OutDir = Join-Path $repoRoot "public\data\locales"
}
$materialsJsonPath = Join-Path $repoRoot "public\data\materials.json"

if ($All) {
    $Cultures = @("zh-Hans", "en-US", "de-DE", "it-IT", "fr-FR", "es-ES", "ru-RU", "pt-BR", "pl-PL")
}

if ([IntPtr]::Size -ne 4) {
    $ps32 = Join-Path $env:SystemRoot "SysWOW64\WindowsPowerShell\v1.0\powershell.exe"
    $argList = @(
        "-NoProfile", "-ExecutionPolicy", "Bypass",
        "-File", $PSCommandPath,
        "-GameDir", $GameDir,
        "-OutDir", $OutDir,
        "-Cultures", ($Cultures -join ",")
    )
    & $ps32 @argList
    exit $LASTEXITCODE
}

$ErrorActionPreference = "Stop"

# Support comma-separated list passed from 64-bit wrapper
$cultureList = New-Object System.Collections.Generic.List[string]
foreach ($c in $Cultures) {
    foreach ($part in ($c -split ",")) {
        $t = $part.Trim()
        if ($t.Length -gt 0 -and -not $cultureList.Contains($t)) {
            $cultureList.Add($t)
        }
    }
}

# Read material tile/wall -> item_id list from existing materials.json so names align 1:1
$tileItemPairs = New-Object System.Collections.Generic.List[string]
$wallItemPairs = New-Object System.Collections.Generic.List[string]
if (Test-Path $materialsJsonPath) {
    $matDoc = Get-Content -Raw -Encoding UTF8 $materialsJsonPath | ConvertFrom-Json
    foreach ($m in $matDoc.materials) {
        if ($m.kind -eq "tile") {
            $tileItemPairs.Add("$($m.id):$($m.item_id)")
        } elseif ($m.kind -eq "wall") {
            $wallItemPairs.Add("$($m.id):$($m.item_id)")
        }
    }
}

$csharp = @'
using System;
using System.Collections.Generic;
using System.IO;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Text;

public static class LocaleOverlayExtractor
{
    private static Assembly _asm;
    private static string _gameDir;

    public static Dictionary<string, string> Run(
        string gameDir,
        string[] cultures,
        string[] tileItemPairs,
        string[] wallItemPairs)
    {
        string prevCwd = Environment.CurrentDirectory;
        _gameDir = gameDir;
        Environment.CurrentDirectory = gameDir;
        try
        {
            _asm = Assembly.LoadFrom(Path.Combine(gameDir, "Terraria.exe"));
            AppDomain.CurrentDomain.AssemblyResolve += ResolveTerrariaAssembly;

            var staticFlags = BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Static;
            var instFlags = BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Instance;

            _asm.GetType("Terraria.Program").GetField("SavePath").SetValue(null, Path.GetTempPath());

            var mainType = _asm.GetType("Terraria.Main");
            RuntimeHelpers.RunClassConstructor(mainType.TypeHandle);

            var randType = _asm.GetType("Terraria.Utilities.UnifiedRandom");
            mainType.GetField("rand", staticFlags).SetValue(null, Activator.CreateInstance(randType));
            mainType.GetMethod("Initialize_TileAndNPCData1", staticFlags).Invoke(null, null);
            mainType.GetMethod("Initialize_TileAndNPCData2", staticFlags).Invoke(null, null);

            var lmType = _asm.GetType("Terraria.Localization.LanguageManager");
            var lm = lmType.GetField("Instance", staticFlags).GetValue(null);
            var setLangMethod = lmType.GetMethod("SetLanguage", new[] { typeof(string) });
            var getTextValueMethod = lmType.GetMethod("GetTextValue", new[] { typeof(string) });

            var langType = _asm.GetType("Terraria.Lang");
            var initLegacyLoc = langType.GetMethod("InitializeLegacyLocalization", staticFlags);
            var buildMapAtlas = langType.GetMethod("BuildMapAtlas", staticFlags);
            var getItemNameValue = langType.GetMethod("GetItemNameValue", staticFlags);
            var getNpcNameValue = langType.GetMethod("GetNPCNameValue", staticFlags);
            var getBuffName = langType.GetMethod("GetBuffName", staticFlags);
            var getBuffDescription = langType.GetMethod("GetBuffDescription", staticFlags);
            var getMapObjectName = langType.GetMethod("GetMapObjectName", staticFlags);
            var prefixField = langType.GetField("prefix", staticFlags);

            // Initial language load before initializing ContentSamples / MapHelper / Bestiary
            setLangMethod.Invoke(lm, new object[] { "en-US" });
            initLegacyLoc.Invoke(null, null);

            var mhType = _asm.GetType("Terraria.Map.MapHelper");
            mhType.GetMethod("Initialize", staticFlags).Invoke(null, null);
            buildMapAtlas.Invoke(null, null);

            var csType = _asm.GetType("Terraria.ID.ContentSamples");
            try { csType.GetMethod("Initialize", staticFlags).Invoke(null, null); } catch { }
            try { csType.GetMethod("FillNpcRarities", staticFlags).Invoke(null, null); } catch { }

            var idb = Activator.CreateInstance(_asm.GetType("Terraria.GameContent.ItemDropRules.ItemDropDatabase"));
            idb.GetType().GetMethod("Populate", instFlags).Invoke(idb, null);
            mainType.GetField("ItemDropsDB", staticFlags).SetValue(null, idb);

            var bd = Activator.CreateInstance(_asm.GetType("Terraria.GameContent.Bestiary.BestiaryDatabase"));
            var pop = Activator.CreateInstance(_asm.GetType("Terraria.GameContent.Bestiary.BestiaryDatabaseNPCsPopulator"));
            pop.GetType().GetMethod("Populate", instFlags).Invoke(pop, new[] { bd });

            var itemIdType = _asm.GetType("Terraria.ID.ItemID");
            var npcIdType = _asm.GetType("Terraria.ID.NPCID");
            var buffIdType = _asm.GetType("Terraria.ID.BuffID");
            var prefixIdType = _asm.GetType("Terraria.ID.PrefixID");
            var tileIdType = _asm.GetType("Terraria.ID.TileID");
            var paintIdType = _asm.GetType("Terraria.ID.PaintID");
            var bannerSystemType = _asm.GetType("Terraria.GameContent.BannerSystem");

            int itemCount = Convert.ToInt32(itemIdType.GetField("Count", staticFlags).GetValue(null));
            int npcCount = Convert.ToInt32(npcIdType.GetField("Count", staticFlags).GetValue(null));
            int buffCount = Convert.ToInt32(buffIdType.GetField("Count", staticFlags).GetValue(null));
            var prefixCountField = prefixIdType != null ? prefixIdType.GetField("Count", staticFlags) : null;
            var prefixArrInit = prefixField != null ? (Array)prefixField.GetValue(null) : null;
            int prefixCount = prefixCountField != null
                ? Convert.ToInt32(prefixCountField.GetValue(null))
                : (prefixArrInit != null ? prefixArrInit.Length : 100);
            int maxBanners = Convert.ToInt32(bannerSystemType.GetField("MaxBannerTypes", staticFlags).GetValue(null));
            var bannerToItem = bannerSystemType.GetMethod("BannerToItem", staticFlags);
            var bannerToNpc = bannerSystemType.GetMethod("BannerToNPC", staticFlags);

            var versionNumber = (string)mainType.GetField("versionNumber", staticFlags).GetValue(null) ?? "";

            var colorLookup = (Array)mhType.GetField("colorLookup", staticFlags).GetValue(null);
            var tileLookup = (ushort[])mhType.GetField("tileLookup", staticFlags).GetValue(null);
            var wallLookup = (ushort[])mhType.GetField("wallLookup", staticFlags).GetValue(null);
            var tileOptionCounts = (int[])mhType.GetField("tileOptionCounts", staticFlags).GetValue(null);
            var tileToLookup = mhType.GetMethod("TileToLookup", staticFlags);

            // Static tile -> createTile itemId mapping (culture-independent!)
            var tileToItemId = new Dictionary<int, int>();
            var itemsByType = csType.GetField("ItemsByType", staticFlags).GetValue(null);
            if (itemsByType != null)
            {
                foreach (var kvObj in (System.Collections.IEnumerable)itemsByType)
                {
                    var kvType = kvObj.GetType();
                    int iid = Convert.ToInt32(kvType.GetProperty("Key").GetValue(kvObj, null));
                    object it = kvType.GetProperty("Value").GetValue(kvObj, null);
                    int ct = Convert.ToInt32(it.GetType().GetField("createTile").GetValue(it));
                    if (ct >= 0 && !tileToItemId.ContainsKey(ct))
                    {
                        tileToItemId[ct] = iid;
                    }
                }
            }

            // Internal TileID constant fallback names
            var internalTileNames = new Dictionary<int, string>();
            foreach (var f in tileIdType.GetFields(BindingFlags.Public | BindingFlags.Static))
            {
                if (!f.IsLiteral) continue;
                var tn = f.FieldType.Name;
                if (tn == "Int16" || tn == "UInt16" || tn == "Int32" || tn == "Byte")
                {
                    int tid = Convert.ToInt32(f.GetRawConstantValue());
                    if (tid >= 0 && !internalTileNames.ContainsKey(tid))
                    {
                        internalTileNames[tid] = f.Name;
                    }
                }
            }

            // PaintID -> ItemID map
            var itemIdsByField = new Dictionary<string, int>();
            foreach (var f in itemIdType.GetFields(BindingFlags.Public | BindingFlags.Static))
            {
                if (f.IsLiteral) itemIdsByField[f.Name] = Convert.ToInt32(f.GetValue(null));
            }
            var paintToItemId = new SortedDictionary<int, int>();
            int illuminantPaintId = Convert.ToInt32(paintIdType.GetField("IlluminantPaint").GetValue(null));
            foreach (var f in paintIdType.GetFields(BindingFlags.Public | BindingFlags.Static))
            {
                if (!f.IsLiteral) continue;
                int pid = Convert.ToInt32(f.GetValue(null));
                if (pid <= 0 || pid == illuminantPaintId) continue;
                int iid;
                if (itemIdsByField.TryGetValue(f.Name, out iid))
                {
                    paintToItemId[pid] = iid;
                }
            }

            // Pre-extract Bestiary entry metadata (key, npcId, namePlateKey) once
            var netIdsByPersistent = (System.Collections.IDictionary)csType.GetField("NpcNetIdsByPersistentIds", staticFlags).GetValue(null);
            var bestiaryMeta = new List<Tuple<string, int, string>>();
            var seenBestiary = new HashSet<string>();
            var entriesObj = GetMemberValue(bd, "Entries");
            foreach (object entry in (System.Collections.IEnumerable)entriesObj)
            {
                object prov = GetMemberValue(entry, "UIInfoProvider");
                if (prov == null) continue;
                if (prov.GetType().Name == "HighestOfMultipleUICollectionInfoProvider")
                {
                    var arr = (Array)prov.GetType().GetField("_providers", instFlags).GetValue(prov);
                    int mainIdx = Convert.ToInt32(prov.GetType().GetField("_mainProviderIndex", instFlags).GetValue(prov));
                    if (arr != null && mainIdx >= 0 && mainIdx < arr.Length)
                    {
                        prov = arr.GetValue(mainIdx);
                    }
                }
                var pt = prov.GetType();
                var keyField = pt.GetField("_persistentIdentifierToCheck", instFlags)
                    ?? pt.GetField("_goldCritterPersistentId", instFlags);
                string key = keyField != null ? (string)keyField.GetValue(prov) ?? "" : "";
                if (string.IsNullOrWhiteSpace(key) || !seenBestiary.Add(key)) continue;

                int npcId = 0;
                string namePlateKey = "";
                var infoList = GetMemberValue(entry, "Info");
                foreach (object info in (System.Collections.IEnumerable)infoList)
                {
                    string inName = info.GetType().Name;
                    if (inName == "NPCNetIdBestiaryInfoElement" && npcId == 0)
                    {
                        var val = GetMemberValue(info, "NetId");
                        if (val != null) npcId = Convert.ToInt32(val);
                    }
                    else if (inName == "NamePlateInfoElement")
                    {
                        var kf = info.GetType().GetField("_key", instFlags);
                        if (kf != null) namePlateKey = (string)kf.GetValue(info) ?? "";
                        if (npcId == 0)
                        {
                            var nf = info.GetType().GetField("_npcNetId", instFlags);
                            if (nf != null) npcId = Convert.ToInt32(nf.GetValue(info));
                        }
                    }
                }
                if (npcId == 0 && netIdsByPersistent != null && netIdsByPersistent.Contains(key))
                {
                    npcId = Convert.ToInt32(netIdsByPersistent[key]);
                }
                bestiaryMeta.Add(Tuple.Create(key, npcId, namePlateKey));
            }

            // Parse material tile/wall id -> item_id pairs
            var matTiles = ParsePairs(tileItemPairs);
            var matWalls = ParsePairs(wallItemPairs);

            var outputs = new Dictionary<string, string>();
            foreach (string culture in cultures)
            {
                setLangMethod.Invoke(lm, new object[] { culture });
                initLegacyLoc.Invoke(null, null);
                buildMapAtlas.Invoke(null, null);

                var sb = new StringBuilder(262144);
                sb.Append("{\"culture\":\"").Append(EscapeJson(culture)).Append('"');
                sb.Append(",\"gameVersion\":\"").Append(EscapeJson(versionNumber)).Append('"');

                // 1. items
                sb.Append(",\"items\":{");
                bool first = true;
                for (int id = 1; id < itemCount; id++)
                {
                    string nm = (string)getItemNameValue.Invoke(null, new object[] { id }) ?? "";
                    if (string.IsNullOrWhiteSpace(nm)) continue;
                    if (!first) sb.Append(',');
                    first = false;
                    sb.Append('"').Append(id).Append("\":\"").Append(EscapeJson(nm)).Append('"');
                }

                // 2. prefixes
                sb.Append("},\"prefixes\":{");
                first = true;
                var prefixArr = (Array)prefixField.GetValue(null);
                if (prefixArr != null)
                {
                    int maxP = Math.Min(prefixCount, prefixArr.Length);
                    for (int id = 1; id < maxP; id++)
                    {
                        object lt = prefixArr.GetValue(id);
                        if (lt == null) continue;
                        var valProp = lt.GetType().GetProperty("Value");
                        string nm = valProp != null ? ((string)valProp.GetValue(lt, null) ?? "") : lt.ToString();
                        if (string.IsNullOrWhiteSpace(nm)) continue;
                        if (!first) sb.Append(',');
                        first = false;
                        sb.Append('"').Append(id).Append("\":\"").Append(EscapeJson(nm)).Append('"');
                    }
                }

                // 3. buffs: [name, description]
                sb.Append("},\"buffs\":{");
                first = true;
                for (int id = 1; id < buffCount; id++)
                {
                    string nm = "";
                    string tip = "";
                    try { nm = (string)getBuffName.Invoke(null, new object[] { id }) ?? ""; } catch { }
                    try { tip = (string)getBuffDescription.Invoke(null, new object[] { id }) ?? ""; } catch { }
                    if (string.IsNullOrWhiteSpace(nm) && string.IsNullOrWhiteSpace(tip)) continue;
                    if (!first) sb.Append(',');
                    first = false;
                    sb.Append('"').Append(id).Append("\":[\"").Append(EscapeJson(nm)).Append("\",\"")
                      .Append(EscapeJson(tip)).Append("\"]");
                }

                // 4. banners
                sb.Append("},\"banners\":{");
                first = true;
                for (int b = 1; b < maxBanners; b++)
                {
                    int iid = Convert.ToInt32(bannerToItem.Invoke(null, new object[] { b }));
                    int nid = Convert.ToInt32(bannerToNpc.Invoke(null, new object[] { b }));
                    if (iid <= 0 && nid <= 0) continue;
                    string nm = (string)getNpcNameValue.Invoke(null, new object[] { nid }) ?? "";
                    if (string.IsNullOrWhiteSpace(nm)) continue;
                    if (!first) sb.Append(',');
                    first = false;
                    sb.Append('"').Append(b).Append("\":\"").Append(EscapeJson(nm)).Append('"');
                }

                // 5. bestiary
                sb.Append("},\"bestiary\":{");
                first = true;
                foreach (var bm in bestiaryMeta)
                {
                    string key = bm.Item1;
                    int nid = bm.Item2;
                    string plateKey = bm.Item3;
                    string nm = nid != 0 ? ((string)getNpcNameValue.Invoke(null, new object[] { nid }) ?? "") : "";
                    if (string.IsNullOrWhiteSpace(nm) && !string.IsNullOrWhiteSpace(plateKey))
                    {
                        nm = (string)getTextValueMethod.Invoke(lm, new object[] { plateKey }) ?? "";
                    }
                    if (string.IsNullOrWhiteSpace(nm) || nm == plateKey) nm = key;
                    if (!first) sb.Append(',');
                    first = false;
                    sb.Append('"').Append(EscapeJson(key)).Append("\":\"").Append(EscapeJson(nm)).Append('"');
                }

                // 6. npcs
                sb.Append("},\"npcs\":{");
                first = true;
                for (int id = 1; id < npcCount; id++)
                {
                    string nm = (string)getNpcNameValue.Invoke(null, new object[] { id }) ?? "";
                    if (string.IsNullOrWhiteSpace(nm)) continue;
                    if (!first) sb.Append(',');
                    first = false;
                    sb.Append('"').Append(id).Append("\":\"").Append(EscapeJson(nm)).Append('"');
                }

                // 7. paints
                sb.Append("},\"paints\":{");
                first = true;
                foreach (var kv in paintToItemId)
                {
                    string nm = (string)getItemNameValue.Invoke(null, new object[] { kv.Value }) ?? "";
                    if (string.IsNullOrWhiteSpace(nm)) continue;
                    if (!first) sb.Append(',');
                    first = false;
                    sb.Append('"').Append(kv.Key).Append("\":\"").Append(EscapeJson(nm)).Append('"');
                }

                // 8. materials tiles
                sb.Append("},\"tiles\":{");
                first = true;
                foreach (var kv in matTiles)
                {
                    int tid = kv.Key;
                    int iid = kv.Value;
                    int lookup = -1;
                    if (tileOptionCounts == null || (tid < tileOptionCounts.Length && tileOptionCounts[tid] > 0))
                    {
                        try { lookup = Convert.ToInt32(tileToLookup.Invoke(null, new object[] { tid, 0 })); } catch { lookup = -1; }
                    }
                    string nm = ResolveMaterialName(getMapObjectName, getItemNameValue, iid, lookup);
                    if (string.IsNullOrWhiteSpace(nm)) continue;
                    if (!first) sb.Append(',');
                    first = false;
                    sb.Append('"').Append(tid).Append("\":\"").Append(EscapeJson(nm)).Append('"');
                }

                // 9. materials walls
                sb.Append("},\"walls\":{");
                first = true;
                foreach (var kv in matWalls)
                {
                    int wid = kv.Key;
                    int iid = kv.Value;
                    int lookup = -1;
                    try { if (wid < wallLookup.Length) lookup = colorLookup.Length + wallLookup[wid]; } catch { lookup = -1; }
                    string nm = ResolveMaterialName(getMapObjectName, getItemNameValue, iid, lookup);
                    if (string.IsNullOrWhiteSpace(nm)) continue;
                    if (!first) sb.Append(',');
                    first = false;
                    sb.Append('"').Append(wid).Append("\":\"").Append(EscapeJson(nm)).Append('"');
                }

                // 10. mapTiles (for map-palette.min.json tn)
                sb.Append("},\"mapTiles\":{");
                first = true;
                for (int i = 0; i < tileLookup.Length; i++)
                {
                    int ci = tileLookup[i];
                    string nm = "";
                    if (ci > 0 && getMapObjectName != null)
                    {
                        try { nm = (string)getMapObjectName.Invoke(null, new object[] { ci }) ?? ""; } catch { nm = ""; }
                    }
                    if (string.IsNullOrWhiteSpace(nm) && tileToItemId.ContainsKey(i))
                    {
                        try { nm = (string)getItemNameValue.Invoke(null, new object[] { tileToItemId[i] }) ?? ""; } catch { nm = ""; }
                    }
                    if (string.IsNullOrWhiteSpace(nm) && internalTileNames.ContainsKey(i))
                    {
                        nm = internalTileNames[i];
                    }
                    if (string.IsNullOrWhiteSpace(nm)) continue;
                    if (!first) sb.Append(',');
                    first = false;
                    sb.Append('"').Append(i).Append("\":\"").Append(EscapeJson(nm)).Append('"');
                }

                sb.Append("}}");
                outputs[culture] = sb.ToString();
            }

            return outputs;
        }
        finally
        {
            Environment.CurrentDirectory = prevCwd;
        }
    }

    private static object GetMemberValue(object obj, string name)
    {
        if (obj == null) return null;
        var flags = BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Instance;
        var p = obj.GetType().GetProperty(name, flags);
        if (p != null) return p.GetValue(obj, null);
        var f = obj.GetType().GetField(name, flags);
        if (f != null) return f.GetValue(obj);
        return null;
    }

    private static SortedDictionary<int, int> ParsePairs(string[] pairs)
    {
        var map = new SortedDictionary<int, int>();
        if (pairs == null) return map;
        foreach (string s in pairs)
        {
            if (string.IsNullOrEmpty(s)) continue;
            int idx = s.IndexOf(':');
            if (idx <= 0) continue;
            int k, v;
            if (int.TryParse(s.Substring(0, idx), out k) && int.TryParse(s.Substring(idx + 1), out v))
            {
                map[k] = v;
            }
        }
        return map;
    }

    private static string ResolveMaterialName(MethodInfo getMapObjectName, MethodInfo getItemNameValue, int itemId, int lookup)
    {
        string name = "";
        if (lookup >= 0)
        {
            try { name = (string)getMapObjectName.Invoke(null, new object[] { lookup }) ?? ""; } catch { name = ""; }
        }
        if (string.IsNullOrEmpty(name))
        {
            try { name = (string)getItemNameValue.Invoke(null, new object[] { itemId }) ?? ""; } catch { name = ""; }
        }
        return name;
    }

    private static string EscapeJson(string s)
    {
        if (string.IsNullOrEmpty(s)) return "";
        var sb = new StringBuilder(s.Length);
        foreach (char c in s)
        {
            if (c == '"') sb.Append("\\\"");
            else if (c == '\\') sb.Append("\\\\");
            else if (c == '\b') sb.Append("\\b");
            else if (c == '\f') sb.Append("\\f");
            else if (c == '\n') sb.Append("\\n");
            else if (c == '\r') sb.Append("\\r");
            else if (c == '\t') sb.Append("\\t");
            else if (c < 32) sb.AppendFormat("\\u{0:x4}", (int)c);
            else sb.Append(c);
        }
        return sb.ToString();
    }

    private static Assembly ResolveTerrariaAssembly(object sender, ResolveEventArgs args)
    {
        string shortName = args.Name.Split(',')[0];
        if (shortName.EndsWith(".resources", StringComparison.OrdinalIgnoreCase)) return null;
        foreach (string rn in _asm.GetManifestResourceNames())
        {
            if (rn.EndsWith(shortName + ".dll", StringComparison.OrdinalIgnoreCase))
            {
                using (var st = _asm.GetManifestResourceStream(rn))
                {
                    byte[] buf = new byte[st.Length];
                    st.Read(buf, 0, buf.Length);
                    return Assembly.Load(buf);
                }
            }
        }
        string cand = Path.Combine(_gameDir, shortName + ".dll");
        return File.Exists(cand) ? Assembly.LoadFrom(cand) : null;
    }
}
'@

Add-Type -TypeDefinition $csharp -Language CSharp
$results = [LocaleOverlayExtractor]::Run(
    $GameDir,
    $cultureList.ToArray(),
    $tileItemPairs.ToArray(),
    $wallItemPairs.ToArray()
)

if (-not (Test-Path $OutDir)) { New-Item -ItemType Directory -Force -Path $OutDir | Out-Null }
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
foreach ($kv in $results.GetEnumerator()) {
    $outPath = Join-Path $OutDir "$($kv.Key).min.json"
    [System.IO.File]::WriteAllText($outPath, $kv.Value, $utf8NoBom)
    Write-Output "Exported $($kv.Key).min.json -> $outPath ($($kv.Value.Length) chars)"
}
