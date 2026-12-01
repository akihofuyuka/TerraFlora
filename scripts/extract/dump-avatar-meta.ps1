param(
    [Parameter(Mandatory = $true)]
    [string]$GameDir,
    [string]$DumpDir = (Join-Path (Resolve-Path "$PSScriptRoot\..\..").Path "dump"),
    [string]$MetaOut = (Join-Path (Resolve-Path "$PSScriptRoot\..\..").Path "dump\avatar-meta.json"),
    [string]$DyesOut = (Join-Path (Resolve-Path "$PSScriptRoot\..\..").Path "public\data\dyes.json")
)

if ([IntPtr]::Size -ne 4) {
    $ps32 = Join-Path $env:SystemRoot "SysWOW64\WindowsPowerShell\v1.0\powershell.exe"
    & $ps32 -NoProfile -ExecutionPolicy Bypass -File $PSCommandPath -GameDir $GameDir -DumpDir $DumpDir -MetaOut $MetaOut -DyesOut $DyesOut
    exit $LASTEXITCODE
}

$ErrorActionPreference = "Stop"

$csharp = @'
using System;
using System.Collections;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Runtime.Remoting.Messaging;
using System.Runtime.Remoting.Proxies;
using System.Runtime.Serialization;
using System.Text;
using System.Web.Script.Serialization;

public class FullBrightLightProxy : RealProxy
{
    private readonly object _one;
    public FullBrightLightProxy(Type iface, object vec3One) : base(iface) { _one = vec3One; }
    public override IMessage Invoke(IMessage msg)
    {
        var mcm = (IMethodCallMessage)msg;
        var mi = (MethodInfo)mcm.MethodBase;
        if (mi.Name == "GetColor") return new ReturnMessage(_one, null, 0, mcm.LogicalCallContext, mcm);
        object def = mi.ReturnType.IsValueType && mi.ReturnType != typeof(void) ? Activator.CreateInstance(mi.ReturnType) : null;
        return new ReturnMessage(def, null, 0, mcm.LogicalCallContext, mcm);
    }
}

public class DummyRepoProxy : RealProxy
{
    public DummyRepoProxy(Type iface) : base(iface) {}
    public override IMessage Invoke(IMessage msg)
    {
        var mcm = (IMethodCallMessage)msg;
        var mi = (MethodInfo)mcm.MethodBase;
        if (mi.Name == "Request" && mi.ReturnType.IsGenericType)
        {
            string assetName = mcm.Args[0] as string;
            var asset = FormatterServices.GetUninitializedObject(mi.ReturnType);
            var fName = mi.ReturnType.GetField("<Name>k__BackingField", BindingFlags.NonPublic | BindingFlags.Instance)
                     ?? mi.ReturnType.GetField("_name", BindingFlags.NonPublic | BindingFlags.Instance);
            if (fName != null) fName.SetValue(asset, assetName);
            return new ReturnMessage(asset, null, 0, mcm.LogicalCallContext, mcm);
        }
        object def = mi.ReturnType.IsValueType && mi.ReturnType != typeof(void) ? Activator.CreateInstance(mi.ReturnType) : null;
        return new ReturnMessage(def, null, 0, mcm.LogicalCallContext, mcm);
    }
}

public static class AvatarMetaExtractor
{
    private static Assembly _asm;
    private static string _gameDir;
    private static bool _inResolve;

    private static Assembly Resolve(object s, ResolveEventArgs e)
    {
        string shortName = e.Name.Split(',')[0];
        if (shortName.EndsWith(".resources") || _inResolve) return null;
        _inResolve = true;
        try
        {
            foreach (string rn in _asm.GetManifestResourceNames())
            {
                if (rn.EndsWith(shortName + ".dll", StringComparison.OrdinalIgnoreCase))
                {
                    using (var st = _asm.GetManifestResourceStream(rn))
                    {
                        var buf = new byte[st.Length];
                        st.Read(buf, 0, buf.Length);
                        return Assembly.Load(buf);
                    }
                }
            }
            string cand = Path.Combine(_gameDir, shortName + ".dll");
            if (File.Exists(cand)) return Assembly.LoadFrom(cand);
            return null;
        }
        finally { _inResolve = false; }
    }

    private static FieldInfo GetFieldDeep(Type cur, string name)
    {
        while (cur != null)
        {
            var fi = cur.GetField(name, BindingFlags.NonPublic | BindingFlags.Public | BindingFlags.Instance);
            if (fi != null) return fi;
            cur = cur.BaseType;
        }
        return null;
    }

    private static void ReadPngSize(string file, out int w, out int h)
    {
        w = 40;
        h = 56;
        if (!File.Exists(file)) return;
        using (var fs = File.OpenRead(file))
        {
            var buf = new byte[24];
            if (fs.Read(buf, 0, 24) == 24)
            {
                w = (buf[16] << 24) | (buf[17] << 16) | (buf[18] << 8) | buf[19];
                h = (buf[20] << 24) | (buf[21] << 16) | (buf[22] << 8) | buf[23];
            }
        }
    }

    private static double R3(double v)
    {
        return Math.Round(v, 3);
    }

    private static double[] Vec3Arr(object v, FieldInfo fX, FieldInfo fY, FieldInfo fZ)
    {
        return new[] {
            R3(Convert.ToDouble(fX.GetValue(v))),
            R3(Convert.ToDouble(fY.GetValue(v))),
            R3(Convert.ToDouble(fZ.GetValue(v)))
        };
    }

    private static int[] ColorArr(object c, PropertyInfo pR, PropertyInfo pG, PropertyInfo pB, PropertyInfo pA)
    {
        return new[] {
            Convert.ToInt32(pR.GetValue(c, null)),
            Convert.ToInt32(pG.GetValue(c, null)),
            Convert.ToInt32(pB.GetValue(c, null)),
            Convert.ToInt32(pA.GetValue(c, null))
        };
    }

    private static List<int> TrueIndices(Type setsType, string fieldName)
    {
        var list = new List<int>();
        var fi = setsType.GetField(fieldName, BindingFlags.Public | BindingFlags.Static);
        if (fi == null) return list;
        var arr = fi.GetValue(null) as bool[];
        if (arr == null) return list;
        for (int i = 0; i < arr.Length; i++)
        {
            if (arr[i]) list.Add(i);
        }
        return list;
    }

    private static Dictionary<string, int> NonNegMap(Type setsType, string fieldName)
    {
        var dict = new Dictionary<string, int>();
        var fi = setsType.GetField(fieldName, BindingFlags.Public | BindingFlags.Static);
        if (fi == null) return dict;
        var arr = fi.GetValue(null) as int[];
        if (arr == null) return dict;
        for (int i = 0; i < arr.Length; i++)
        {
            if (arr[i] >= 0) dict[i.ToString(CultureInfo.InvariantCulture)] = arr[i];
        }
        return dict;
    }

    private static void SetFieldConv(FieldInfo fi, object target, int val)
    {
        if (fi == null) return;
        fi.SetValue(target, Convert.ChangeType(val, fi.FieldType));
    }

    public static void Run(string gameDir, string dumpDir, string metaOut, string dyesOut)
    {
        string prevCwd = Environment.CurrentDirectory;
        _gameDir = gameDir;
        Environment.CurrentDirectory = gameDir;
        try
        {
            _asm = Assembly.LoadFrom(Path.Combine(gameDir, "Terraria.exe"));
            AppDomain.CurrentDomain.AssemblyResolve += Resolve;

            _asm.GetType("Terraria.Program").GetField("SavePath").SetValue(null, Path.GetTempPath());
            var mainType = _asm.GetType("Terraria.Main");
            RuntimeHelpers.RunClassConstructor(mainType.TypeHandle);

            var randType = _asm.GetType("Terraria.Utilities.UnifiedRandom");
            mainType.GetField("rand", BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Static)
                .SetValue(null, Activator.CreateInstance(randType));
            mainType.GetMethod("Initialize_TileAndNPCData1", BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Static).Invoke(null, null);
            mainType.GetMethod("Initialize_TileAndNPCData2", BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Static).Invoke(null, null);

            mainType.GetField("instance", BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Static)
                .SetValue(null, FormatterServices.GetUninitializedObject(mainType));
            mainType.GetField("gameMenu", BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Static)
                .SetValue(null, true);

            var fAssets = mainType.GetField("Assets", BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Static);
            fAssets.SetValue(null, new DummyRepoProxy(fAssets.FieldType).GetTransparentProxy());

            var lightingType = _asm.GetType("Terraria.Lighting");
            var fEng = lightingType.GetField("_activeEngine", BindingFlags.NonPublic | BindingFlags.Static);
            var vec3Type = fEng.FieldType.GetMethods().First(m => m.Name == "GetColor").ReturnType;
            var vec3One = Activator.CreateInstance(vec3Type, new object[] { 1f, 1f, 1f });
            fEng.SetValue(null, new FullBrightLightProxy(fEng.FieldType, vec3One).GetTransparentProxy());

            // Populate TextureAssets with tagged stub Texture2Ds containing real PNG dimensions
            string dumpAvatarDir = Path.Combine(dumpDir, "avatar");
            string dumpGlowDir = Path.Combine(dumpDir, "glow");
            var taType = _asm.GetType("Terraria.GameContent.TextureAssets");
            RuntimeHelpers.RunClassConstructor(taType.TypeHandle);

            var texMap = new Dictionary<object, KeyValuePair<string, int>>();
            var wingsField = taType.GetField("Wings");
            var assetType = wingsField.FieldType.GetElementType();
            var tex2DType = assetType.GetGenericArguments()[0];
            var fAssetVal = assetType.GetField("<Value>k__BackingField", BindingFlags.NonPublic | BindingFlags.Instance);
            var fState = assetType.GetField("<State>k__BackingField", BindingFlags.NonPublic | BindingFlags.Instance);
            var fTexW = tex2DType.GetField("_width", BindingFlags.NonPublic | BindingFlags.Instance);
            var fTexH = tex2DType.GetField("_height", BindingFlags.NonPublic | BindingFlags.Instance);

            foreach (var f in taType.GetFields(BindingFlags.Public | BindingFlags.Static))
            {
                if (f.FieldType == assetType)
                {
                    var tex = FormatterServices.GetUninitializedObject(tex2DType);
                    fTexW.SetValue(tex, 40);
                    fTexH.SetValue(tex, 56);
                    texMap[tex] = new KeyValuePair<string, int>(f.Name, 0);
                    var asset = FormatterServices.GetUninitializedObject(assetType);
                    fAssetVal.SetValue(asset, tex);
                    fState.SetValue(asset, Enum.ToObject(fState.FieldType, 2));
                    f.SetValue(null, asset);
                }
                else if (f.FieldType.IsArray && f.FieldType.GetElementType() == assetType)
                {
                    var arr = (Array)f.GetValue(null);
                    if (arr == null) continue;
                    for (int i = 0; i < arr.Length; i++)
                    {
                        var tex = FormatterServices.GetUninitializedObject(tex2DType);
                        int w = 40, h = 56;
                        if (f.Name == "Wings") ReadPngSize(Path.Combine(dumpAvatarDir, "Wings_" + i + ".png"), out w, out h);
                        else if (f.Name == "AccBalloon") ReadPngSize(Path.Combine(dumpAvatarDir, "Acc_Balloon_" + i + ".png"), out w, out h);
                        else if (f.Name == "AccBack") ReadPngSize(Path.Combine(dumpAvatarDir, "Acc_Back_" + i + ".png"), out w, out h);
                        else if (f.Name == "GlowMask") ReadPngSize(Path.Combine(dumpGlowDir, "Glow_" + i + ".png"), out w, out h);
                        else if (f.Name == "Flame") ReadPngSize(Path.Combine(dumpGlowDir, "Flame_" + i + ".png"), out w, out h);
                        else if (f.Name == "Flames") ReadPngSize(Path.Combine(dumpGlowDir, "Flame_" + i + ".png"), out w, out h);

                        fTexW.SetValue(tex, w);
                        fTexH.SetValue(tex, h);
                        texMap[tex] = new KeyValuePair<string, int>(f.Name, i);
                        var asset = FormatterServices.GetUninitializedObject(assetType);
                        fAssetVal.SetValue(asset, tex);
                        fState.SetValue(asset, Enum.ToObject(fState.FieldType, 2));
                        arr.SetValue(asset, i);
                    }
                }
            }

            // ------------------------------------------------------------------
            // 1. Extract public/data/dyes.json
            // ------------------------------------------------------------------
            var dyeInit = _asm.GetType("Terraria.Initializers.DyeInitializer");
            dyeInit.GetMethod("LoadBasicColorDyes", BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Static).Invoke(null, null);
            dyeInit.GetMethod("LoadArmorDyes", BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Static).Invoke(null, null);

            var gsType = _asm.GetType("Terraria.Graphics.Shaders.GameShaders");
            var armorSet = gsType.GetField("Armor", BindingFlags.Public | BindingFlags.Static).GetValue(null);
            var setType = armorSet.GetType();
            var lookup = (IDictionary)setType.GetField("_shaderLookupDictionary", BindingFlags.NonPublic | BindingFlags.Instance).GetValue(armorSet);
            var dataList = (IList)setType.GetField("_shaderData", BindingFlags.NonPublic | BindingFlags.Instance).GetValue(armorSet);

            var fVecX = vec3Type.GetField("X");
            var fVecY = vec3Type.GetField("Y");
            var fVecZ = vec3Type.GetField("Z");

            var dyesDict = new Dictionary<string, object>();
            foreach (DictionaryEntry de in lookup)
            {
                int itemId = Convert.ToInt32(de.Key);
                int shaderId = Convert.ToInt32(de.Value);
                object sd = dataList[shaderId - 1];
                var sdType = sd.GetType();

                var fPass = GetFieldDeep(sdType, "_passName");
                var fC1 = GetFieldDeep(sdType, "_uColor");
                var fC2 = GetFieldDeep(sdType, "_uSecondaryColor");
                var fSat = GetFieldDeep(sdType, "_uSaturation");
                var fOp = GetFieldDeep(sdType, "_uOpacity");
                var fImg = GetFieldDeep(sdType, "_uImage");

                string pass = fPass != null ? (string)fPass.GetValue(sd) : "ArmorColored";
                double[] c1 = fC1 != null ? Vec3Arr(fC1.GetValue(sd), fVecX, fVecY, fVecZ) : new[] { 1.0, 1.0, 1.0 };
                double[] c2 = fC2 != null ? Vec3Arr(fC2.GetValue(sd), fVecX, fVecY, fVecZ) : new[] { 1.0, 1.0, 1.0 };
                double sat = fSat != null ? R3(Convert.ToDouble(fSat.GetValue(sd))) : 1.0;
                double op = fOp != null ? R3(Convert.ToDouble(fOp.GetValue(sd))) : 1.0;

                string imgTag = null;
                object imgObj = fImg != null ? fImg.GetValue(sd) : null;
                if (imgObj != null)
                {
                    var pName = imgObj.GetType().GetProperty("Name");
                    string imgName = pName != null ? Convert.ToString(pName.GetValue(imgObj, null)) : "";
                    if (imgName.IndexOf("Extra_156", StringComparison.OrdinalIgnoreCase) >= 0) imgTag = "prismatic";
                    else if (imgName.IndexOf("noise", StringComparison.OrdinalIgnoreCase) >= 0) imgTag = "noise";
                }

                var entry = new Dictionary<string, object>();
                entry["pass"] = pass;
                entry["c1"] = c1;
                if (Math.Abs(c2[0] - 1.0) > 0.001 || Math.Abs(c2[1] - 1.0) > 0.001 || Math.Abs(c2[2] - 1.0) > 0.001)
                    entry["c2"] = c2;
                if (Math.Abs(sat - 1.0) > 0.001) entry["sat"] = sat;
                if (Math.Abs(op - 1.0) > 0.001) entry["op"] = op;
                if (imgTag != null) entry["img"] = imgTag;

                dyesDict[itemId.ToString(CultureInfo.InvariantCulture)] = entry;
            }

            // ------------------------------------------------------------------
            // 2. Extract items & accItems
            // ------------------------------------------------------------------
            int itemCount = Convert.ToInt32(_asm.GetType("Terraria.ID.ItemID").GetField("Count").GetValue(null));
            var itemType = _asm.GetType("Terraria.Item");
            MethodInfo setDefaults = null;
            int setDefaultsArgCount = 1;
            foreach (var m in itemType.GetMethods(BindingFlags.Public | BindingFlags.Instance))
            {
                if (m.Name != "SetDefaults") continue;
                var ps = m.GetParameters();
                if (ps.Length >= 1 && ps[0].ParameterType == typeof(int))
                {
                    bool restOptional = true;
                    for (int k = 1; k < ps.Length; k++)
                    {
                        if (!ps[k].IsOptional) { restOptional = false; break; }
                    }
                    if (restOptional && (setDefaults == null || ps.Length < setDefaultsArgCount))
                    {
                        setDefaults = m;
                        setDefaultsArgCount = ps.Length;
                    }
                }
            }
            var setDefaultsArgs = new object[setDefaultsArgCount];
            for (int k = 1; k < setDefaultsArgCount; k++) setDefaultsArgs[k] = Type.Missing;

            var fHeadSlot = itemType.GetField("headSlot");
            var fBodySlot = itemType.GetField("bodySlot");
            var fLegSlot = itemType.GetField("legSlot");
            var fWingSlot = itemType.GetField("wingSlot");
            var fShoeSlot = itemType.GetField("shoeSlot");
            var fBackSlot = itemType.GetField("backSlot");
            var fFrontSlot = itemType.GetField("frontSlot");
            var fWaistSlot = itemType.GetField("waistSlot");
            var fNeckSlot = itemType.GetField("neckSlot");
            var fFaceSlot = itemType.GetField("faceSlot");
            var fHandOnSlot = itemType.GetField("handOnSlot");
            var fHandOffSlot = itemType.GetField("handOffSlot");
            var fShieldSlot = itemType.GetField("shieldSlot");
            var fBalloonSlot = itemType.GetField("balloonSlot");
            var fBeardSlot = itemType.GetField("beardSlot");

            var armorItems = new Dictionary<string, object>();
            var accItems = new Dictionary<string, object>();
            for (int id = 1; id < itemCount; id++)
            {
                object it = Activator.CreateInstance(itemType);
                setDefaultsArgs[0] = id;
                try { setDefaults.Invoke(it, setDefaultsArgs); } catch { continue; }

                int hs = Convert.ToInt32(fHeadSlot.GetValue(it));
                int bs = Convert.ToInt32(fBodySlot.GetValue(it));
                int ls = Convert.ToInt32(fLegSlot.GetValue(it));
                if (hs > 0 || bs > 0 || ls > 0)
                {
                    var slots = new Dictionary<string, int>();
                    if (hs > 0) slots["head"] = hs;
                    if (bs > 0) slots["body"] = bs;
                    if (ls > 0) slots["leg"] = ls;
                    armorItems[id.ToString(CultureInfo.InvariantCulture)] = slots;
                }

                var acc = new Dictionary<string, int>();
                int v;
                if ((v = Convert.ToInt32(fWingSlot.GetValue(it))) > 0) acc["wings"] = v;
                if ((v = Convert.ToInt32(fShoeSlot.GetValue(it))) > 0) acc["shoe"] = v;
                if ((v = Convert.ToInt32(fBackSlot.GetValue(it))) > 0) acc["back"] = v;
                if ((v = Convert.ToInt32(fFrontSlot.GetValue(it))) > 0) acc["front"] = v;
                if ((v = Convert.ToInt32(fWaistSlot.GetValue(it))) > 0) acc["waist"] = v;
                if ((v = Convert.ToInt32(fNeckSlot.GetValue(it))) > 0) acc["neck"] = v;
                if ((v = Convert.ToInt32(fFaceSlot.GetValue(it))) > 0) acc["face"] = v;
                if ((v = Convert.ToInt32(fHandOnSlot.GetValue(it))) > 0) acc["handOn"] = v;
                if ((v = Convert.ToInt32(fHandOffSlot.GetValue(it))) > 0) acc["handOff"] = v;
                if ((v = Convert.ToInt32(fShieldSlot.GetValue(it))) > 0) acc["shield"] = v;
                if ((v = Convert.ToInt32(fBalloonSlot.GetValue(it))) > 0) acc["balloon"] = v;
                if (fBeardSlot != null && (v = Convert.ToInt32(fBeardSlot.GetValue(it))) > 0) acc["beard"] = v;
                if (acc.Count > 0) accItems[id.ToString(CultureInfo.InvariantCulture)] = acc;
            }

            // ------------------------------------------------------------------
            // 3. Extract ArmorIDs.*.Sets + Hair Settings
            // ------------------------------------------------------------------
            var tHeadSets = _asm.GetType("Terraria.ID.ArmorIDs+Head+Sets");
            var tBodySets = _asm.GetType("Terraria.ID.ArmorIDs+Body+Sets");
            var tBackSets = _asm.GetType("Terraria.ID.ArmorIDs+Back+Sets");
            var tFrontSets = _asm.GetType("Terraria.ID.ArmorIDs+Front+Sets");
            var tShoeSets = _asm.GetType("Terraria.ID.ArmorIDs+Shoe+Sets");
            var tHandOnSets = _asm.GetType("Terraria.ID.ArmorIDs+HandOn+Sets");
            var tHandOffSets = _asm.GetType("Terraria.ID.ArmorIDs+HandOff+Sets");
            var tNeckSets = _asm.GetType("Terraria.ID.ArmorIDs+Neck+Sets");
            var tFaceSets = _asm.GetType("Terraria.ID.ArmorIDs+Face+Sets");
            var tBalloonSets = _asm.GetType("Terraria.ID.ArmorIDs+Balloon+Sets");
            var tBeardSets = _asm.GetType("Terraria.ID.ArmorIDs+Beard+Sets");
            var tWaistSets = _asm.GetType("Terraria.ID.ArmorIDs+Waist+Sets");

            var playerType = _asm.GetType("Terraria.Player");
            var p = Activator.CreateInstance(playerType);
            var fLast = playerType.GetField("lastVisualizedSelectedItem", BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Instance);
            if (fLast != null) fLast.SetValue(p, Activator.CreateInstance(itemType));
            var inv = (Array)playerType.GetField("inventory").GetValue(p);
            for (int i = 0; i < inv.Length; i++) inv.SetValue(Activator.CreateInstance(itemType), i);
            var armorArr = (Array)playerType.GetField("armor").GetValue(p);
            for (int i = 0; i < armorArr.Length; i++) armorArr.SetValue(Activator.CreateInstance(itemType), i);
            var miscArr = (Array)playerType.GetField("miscEquips").GetValue(p);
            for (int i = 0; i < miscArr.Length; i++) miscArr.SetValue(Activator.CreateInstance(itemType), i);
            ((Array)mainType.GetField("player").GetValue(null)).SetValue(p, 0);

            var rectType = playerType.GetField("bodyFrame").FieldType;
            var rect40x56 = Activator.CreateInstance(rectType, new object[] { 0, 0, 40, 56 });
            playerType.GetField("bodyFrame").SetValue(p, rect40x56);
            playerType.GetField("headFrame").SetValue(p, rect40x56);
            playerType.GetField("legFrame").SetValue(p, rect40x56);
            playerType.GetField("direction").SetValue(p, 1);
            playerType.GetField("gravDir").SetValue(p, 1f);
            playerType.GetField("width").SetValue(p, 20);
            playerType.GetField("height").SetValue(p, 42);

            int headCount = Convert.ToInt32(_asm.GetType("Terraria.ID.ArmorIDs+Head").GetField("Count").GetValue(null));
            int bodyCount = Convert.ToInt32(_asm.GetType("Terraria.ID.ArmorIDs+Body").GetField("Count").GetValue(null));
            int legCount = Convert.ToInt32(_asm.GetType("Terraria.ID.ArmorIDs+Legs").GetField("Count").GetValue(null));
            int wingCount = Convert.ToInt32(_asm.GetType("Terraria.ID.ArmorIDs+Wing").GetField("Count").GetValue(null));
            int balloonCount = Convert.ToInt32(_asm.GetType("Terraria.ID.ArmorIDs+Balloon").GetField("Count").GetValue(null));
            int backCount = Convert.ToInt32(_asm.GetType("Terraria.ID.ArmorIDs+Back").GetField("Count").GetValue(null));

            var getHairSettings = playerType.GetMethod("GetHairSettings");
            var fullHairHeads = new List<int>();
            var hatHairHeads = new List<int>();
            var hideHairHeads = new List<int>();
            for (int h = 0; h < headCount; h++)
            {
                playerType.GetField("head").SetValue(p, h);
                object[] hArgs = new object[] { false, false, false, false, false };
                getHairSettings.Invoke(p, hArgs);
                if ((bool)hArgs[0]) fullHairHeads.Add(h);
                if ((bool)hArgs[1]) hatHairHeads.Add(h);
                if ((bool)hArgs[2]) hideHairHeads.Add(h);
            }
            playerType.GetField("head").SetValue(p, 0);

            // IncludeCapeFrontAndBack struct array
            var includeBothMap = new Dictionary<string, object>();
            var fBoth = tBodySets.GetField("IncludeCapeFrontAndBack", BindingFlags.Public | BindingFlags.Static);
            if (fBoth != null)
            {
                var bothArr = (Array)fBoth.GetValue(null);
                var elemType = bothArr.GetType().GetElementType();
                var fBackCape = elemType.GetField("backCape", BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Instance)
                             ?? elemType.GetField("back", BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Instance);
                var fFrontCape = elemType.GetField("frontCape", BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Instance)
                              ?? elemType.GetField("front", BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Instance);
                for (int i = 0; i < bothArr.Length; i++)
                {
                    object elem = bothArr.GetValue(i);
                    int bc = fBackCape != null ? Convert.ToInt32(fBackCape.GetValue(elem)) : -1;
                    int fc = fFrontCape != null ? Convert.ToInt32(fFrontCape.GetValue(elem)) : -1;
                    if (bc > 0 && fc > 0)
                    {
                        var pair = new Dictionary<string, int>();
                        pair["back"] = bc;
                        pair["front"] = fc;
                        includeBothMap[i.ToString(CultureInfo.InvariantCulture)] = pair;
                    }
                }
            }

            // ------------------------------------------------------------------
            // 4. Player.SetMatch
            // ------------------------------------------------------------------
            var smrType = _asm.GetType("Terraria.Player+SetMatchRequest");
            var setMatch = playerType.GetMethod("SetMatch", BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Instance | BindingFlags.Static);
            var fSmrPlayer = smrType.GetField("Player");
            var fSmrHead = smrType.GetField("Head");
            var fSmrBody = smrType.GetField("Body");
            var fSmrLegs = smrType.GetField("Legs");
            var fSmrSlot = smrType.GetField("ArmorSlotRequested");
            var fSmrMale = smrType.GetField("Male");
            var fSkinVar = playerType.GetField("skinVariant");

            var bodyToLeg = new Dictionary<string, object>();
            for (int b = 1; b < bodyCount; b++)
            {
                fSkinVar.SetValue(p, 0);
                object reqM = Activator.CreateInstance(smrType);
                fSmrPlayer.SetValue(reqM, p); fSmrBody.SetValue(reqM, b); fSmrLegs.SetValue(reqM, 0); fSmrSlot.SetValue(reqM, 1); fSmrMale.SetValue(reqM, true);
                object[] aM = new object[] { reqM, false };
                int resM = (int)setMatch.Invoke(setMatch.IsStatic ? null : p, aM);
                bool specM = (bool)aM[1];

                fSkinVar.SetValue(p, 4);
                object reqF = Activator.CreateInstance(smrType);
                fSmrPlayer.SetValue(reqF, p); fSmrBody.SetValue(reqF, b); fSmrLegs.SetValue(reqF, 0); fSmrSlot.SetValue(reqF, 1); fSmrMale.SetValue(reqF, false);
                object[] aF = new object[] { reqF, false };
                int resF = (int)setMatch.Invoke(setMatch.IsStatic ? null : p, aF);
                bool specF = (bool)aF[1];

                if (resM >= 0 || resF >= 0)
                {
                    object reqWithLeg = Activator.CreateInstance(smrType);
                    fSmrPlayer.SetValue(reqWithLeg, p); fSmrBody.SetValue(reqWithLeg, b); fSmrLegs.SetValue(reqWithLeg, 1); fSmrSlot.SetValue(reqWithLeg, 1); fSmrMale.SetValue(reqWithLeg, true);
                    object[] aWL = new object[] { reqWithLeg, false };
                    int resWL = (int)setMatch.Invoke(setMatch.IsStatic ? null : p, aWL);

                    var rec = new Dictionary<string, object>();
                    rec["male"] = resM;
                    rec["female"] = resF;
                    rec["wearsRobe"] = specM || specF;
                    if (resWL < 0) rec["onlyWhenBareLegs"] = true;
                    bodyToLeg[b.ToString(CultureInfo.InvariantCulture)] = rec;
                }
            }

            var legGender = new Dictionary<string, object>();
            for (int l = 1; l < legCount; l++)
            {
                fSkinVar.SetValue(p, 0);
                object reqM = Activator.CreateInstance(smrType);
                fSmrPlayer.SetValue(reqM, p); fSmrLegs.SetValue(reqM, l); fSmrSlot.SetValue(reqM, 2); fSmrMale.SetValue(reqM, true);
                object[] aM = new object[] { reqM, false };
                int resM = (int)setMatch.Invoke(setMatch.IsStatic ? null : p, aM);

                fSkinVar.SetValue(p, 4);
                object reqF = Activator.CreateInstance(smrType);
                fSmrPlayer.SetValue(reqF, p); fSmrLegs.SetValue(reqF, l); fSmrSlot.SetValue(reqF, 2); fSmrMale.SetValue(reqF, false);
                object[] aF = new object[] { reqF, false };
                int resF = (int)setMatch.Invoke(setMatch.IsStatic ? null : p, aF);

                if ((resM >= 0 && resM != l) || (resF >= 0 && resF != l))
                {
                    var rec = new Dictionary<string, int>();
                    if (resM >= 0 && resM != l) rec["male"] = resM;
                    if (resF >= 0 && resF != l) rec["female"] = resF;
                    legGender[l.ToString(CultureInfo.InvariantCulture)] = rec;
                }
            }

            var headGender = new Dictionary<string, object>();
            for (int h = 1; h < headCount; h++)
            {
                fSkinVar.SetValue(p, 0);
                object reqM = Activator.CreateInstance(smrType);
                fSmrPlayer.SetValue(reqM, p); fSmrHead.SetValue(reqM, h); fSmrSlot.SetValue(reqM, 0); fSmrMale.SetValue(reqM, true);
                object[] aM = new object[] { reqM, false };
                int resM = (int)setMatch.Invoke(setMatch.IsStatic ? null : p, aM);

                fSkinVar.SetValue(p, 4);
                object reqF = Activator.CreateInstance(smrType);
                fSmrPlayer.SetValue(reqF, p); fSmrHead.SetValue(reqF, h); fSmrSlot.SetValue(reqF, 0); fSmrMale.SetValue(reqF, false);
                object[] aF = new object[] { reqF, false };
                int resF = (int)setMatch.Invoke(setMatch.IsStatic ? null : p, aF);

                if ((resM >= 0 && resM != h) || (resF >= 0 && resF != h))
                {
                    var rec = new Dictionary<string, int>();
                    if (resM >= 0 && resM != h) rec["male"] = resM;
                    if (resF >= 0 && resF != h) rec["female"] = resF;
                    headGender[h.ToString(CultureInfo.InvariantCulture)] = rec;
                }
            }

            // ------------------------------------------------------------------
            // 5. BoringSetup GlowMasks + SkinHiding + PantsOverrideLegs
            // ------------------------------------------------------------------
            var pdsType = _asm.GetType("Terraria.DataStructures.PlayerDrawSet");
            var bsMethod = pdsType.GetMethod("BoringSetup");
            var pdlType = _asm.GetType("Terraria.DataStructures.PlayerDrawLayers");
            var mCheckPants = pdlType.GetMethod("ShouldOverrideLegs_CheckPants", BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Static);
            var ddType = _asm.GetType("Terraria.DataStructures.DrawData");
            var vec2Type = bsMethod.GetParameters()[4].ParameterType;
            var vec0 = Activator.CreateInstance(vec2Type);
            var colorType = pdsType.GetField("headGlowColor").FieldType;
            var pR = colorType.GetProperty("R");
            var pG = colorType.GetProperty("G");
            var pB = colorType.GetProperty("B");
            var pA = colorType.GetProperty("A");
            var rectType2 = ddType.GetField("sourceRect").FieldType;
            var pRectX = rectType2.GetProperty("X");
            var pRectY = rectType2.GetProperty("Y");
            var pRectW = rectType2.GetProperty("Width");
            var pRectH = rectType2.GetProperty("Height");
            var rectValProp = ddType.GetField("sourceRect").FieldType;
            var fDdPos = ddType.GetField("position");
            var fDdOrig = ddType.GetField("origin");
            var fDdSrc = ddType.GetField("sourceRect");
            var fDdTex = ddType.GetField("texture");
            var fDdCol = ddType.GetField("color");
            var fV2X = vec2Type.GetField("X");
            var fV2Y = vec2Type.GetField("Y");

            var fHeadGM = pdsType.GetField("headGlowMask");
            var fBodyGM = pdsType.GetField("bodyGlowMask");
            var fArmGM = pdsType.GetField("armGlowMask");
            var fLegsGM = pdsType.GetField("legsGlowMask");
            var fHeadGC = pdsType.GetField("headGlowColor");
            var fBodyGC = pdsType.GetField("bodyGlowColor");
            var fArmGC = pdsType.GetField("armGlowColor");
            var fLegsGC = pdsType.GetField("legsGlowColor");
            var fHidesTop = pdsType.GetField("hidesTopSkin");
            var fHidesBot = pdsType.GetField("hidesBottomSkin");

            var fPHead = playerType.GetField("head");
            var fPBody = playerType.GetField("body");
            var fPLegs = playerType.GetField("legs");

            var headGlow = new Dictionary<string, object>();
            var bodyGlow = new Dictionary<string, object>();
            var legsGlow = new Dictionary<string, object>();
            var hidesTopSkinBodies = new List<int>();
            var hidesBottomSkinBodies = new List<int>();
            var hidesBottomSkinLegs = new List<int>();
            var pantsOverrideLegs = new List<int>();

            var ddEmpty = Activator.CreateInstance(typeof(List<>).MakeGenericType(ddType));
            var intEmpty = new List<int>();

            fSkinVar.SetValue(p, 0);
            fPBody.SetValue(p, 0);
            fPLegs.SetValue(p, 0);
            for (int h = 1; h < headCount; h++)
            {
                fPHead.SetValue(p, h);
                object s = Activator.CreateInstance(pdsType);
                bsMethod.Invoke(s, new object[] { p, ddEmpty, intEmpty, intEmpty, vec0, 0f, 0f, vec0, null });
                int gm = (int)fHeadGM.GetValue(s);
                if (gm >= 0)
                {
                    var rec = new Dictionary<string, object>();
                    rec["id"] = gm;
                    rec["color"] = ColorArr(fHeadGC.GetValue(s), pR, pG, pB, pA);
                    headGlow[h.ToString(CultureInfo.InvariantCulture)] = rec;
                }
            }

            fPHead.SetValue(p, 0);
            for (int b = 1; b < bodyCount; b++)
            {
                fPBody.SetValue(p, b);
                fSkinVar.SetValue(p, 0);
                object sM = Activator.CreateInstance(pdsType);
                bsMethod.Invoke(sM, new object[] { p, ddEmpty, intEmpty, intEmpty, vec0, 0f, 0f, vec0, null });

                if ((bool)fHidesTop.GetValue(sM)) hidesTopSkinBodies.Add(b);
                if ((bool)fHidesBot.GetValue(sM)) hidesBottomSkinBodies.Add(b);

                fSkinVar.SetValue(p, 4);
                object sF = Activator.CreateInstance(pdsType);
                bsMethod.Invoke(sF, new object[] { p, ddEmpty, intEmpty, intEmpty, vec0, 0f, 0f, vec0, null });

                int bgM = (int)fBodyGM.GetValue(sM);
                int bgF = (int)fBodyGM.GetValue(sF);
                int ag = (int)fArmGM.GetValue(sM);
                if (bgM >= 0 || bgF >= 0 || ag >= 0)
                {
                    var rec = new Dictionary<string, object>();
                    if (bgM >= 0) rec["male"] = bgM;
                    if (bgF >= 0) rec["female"] = bgF;
                    if (ag >= 0) rec["arm"] = ag;
                    rec["color"] = ColorArr(fBodyGC.GetValue(sM), pR, pG, pB, pA);
                    rec["armColor"] = ColorArr(fArmGC.GetValue(sM), pR, pG, pB, pA);
                    bodyGlow[b.ToString(CultureInfo.InvariantCulture)] = rec;
                }
            }

            fPBody.SetValue(p, 0);
            fSkinVar.SetValue(p, 0);
            for (int l = 1; l < legCount; l++)
            {
                fPLegs.SetValue(p, l);
                object s = Activator.CreateInstance(pdsType);
                bsMethod.Invoke(s, new object[] { p, ddEmpty, intEmpty, intEmpty, vec0, 0f, 0f, vec0, null });
                int lg = (int)fLegsGM.GetValue(s);
                if (lg >= 0)
                {
                    var rec = new Dictionary<string, object>();
                    rec["id"] = lg;
                    rec["color"] = ColorArr(fLegsGC.GetValue(s), pR, pG, pB, pA);
                    legsGlow[l.ToString(CultureInfo.InvariantCulture)] = rec;
                }
                if ((bool)fHidesBot.GetValue(s)) hidesBottomSkinLegs.Add(l);
                if (mCheckPants != null)
                {
                    object[] cpArgs = new object[] { s };
                    if ((bool)mCheckPants.Invoke(null, cpArgs)) pantsOverrideLegs.Add(l);
                }
            }
            fPLegs.SetValue(p, 0);

            // ------------------------------------------------------------------
            // 6. PlayerDrawLayers: Standing Wings, Balloons, and BackAcc Glows
            // ------------------------------------------------------------------
            var mWings = pdlType.GetMethod("DrawPlayer_09_Wings", BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Static);
            var mBack = pdlType.GetMethod("DrawPlayer_10_BackAcc", BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Static);
            var mBalloon = pdlType.GetMethod("DrawPlayer_11_Balloons", BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Static);
            var mBalloonFront = pdlType.GetMethod("DrawPlayer_12_1_BalloonFronts", BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Static);

            var fPWings = playerType.GetField("wings");
            var fPWingFrame = playerType.GetField("wingFrame");
            var fPBalloon = playerType.GetField("balloon");
            var fPBalloonFront = playerType.GetField("balloonFront");
            var fPBack = playerType.GetField("back");

            var wingsLayers = new Dictionary<string, object>();
            for (int w = 1; w < wingCount; w++)
            {
                SetFieldConv(fPWings, p, w);
                SetFieldConv(fPWingFrame, p, 0);
                var ddList = (IList)Activator.CreateInstance(typeof(List<>).MakeGenericType(ddType));
                var intList = new List<int>();
                object s = Activator.CreateInstance(pdsType);
                bsMethod.Invoke(s, new object[] { p, ddList, intList, intList, vec0, 0f, 0f, vec0, null });

                var layers = new List<object>();
                try
                {
                    mWings.Invoke(null, new object[] { s });
                    foreach (var dd in ddList)
                    {
                        var texObj = fDdTex.GetValue(dd);
                        KeyValuePair<string, int> tag;
                        if (!texMap.TryGetValue(texObj, out tag)) continue;
                        int[] col = ColorArr(fDdCol.GetValue(dd), pR, pG, pB, pA);
                        int maxRgb = Math.Max(col[0], Math.Max(col[1], col[2]));
                        // Filter faint trail spam (e.g. Arkhalis Wings_38 trail copies)
                        if (col[3] == 0 && maxRgb < 24) continue;

                        object srObj = fDdSrc.GetValue(dd);
                        var pos = fDdPos.GetValue(dd);
                        var orig = fDdOrig.GetValue(dd);
                        int rx = (int)Math.Round((float)fV2X.GetValue(pos) - (float)fV2X.GetValue(orig) + 10f);
                        int ry = (int)Math.Round((float)fV2Y.GetValue(pos) - (float)fV2Y.GetValue(orig) + 10f);

                        int sx = 0, sy = 0, sw = 86, sh = 62;
                        if (srObj != null)
                        {
                            var srVal = srObj;
                            var pHasVal = srVal.GetType().GetProperty("HasValue");
                            if (pHasVal != null && !(bool)pHasVal.GetValue(srVal, null)) srVal = null;
                            if (srVal != null)
                            {
                                var sr = srVal.GetType().GetProperty("Value") != null
                                    ? srVal.GetType().GetProperty("Value").GetValue(srVal, null)
                                    : srVal;
                                var tSr = sr.GetType();
                                sx = Convert.ToInt32(tSr.GetField("X").GetValue(sr));
                                sy = Convert.ToInt32(tSr.GetField("Y").GetValue(sr));
                                sw = Convert.ToInt32(tSr.GetField("Width").GetValue(sr));
                                sh = Convert.ToInt32(tSr.GetField("Height").GetValue(sr));
                            }
                        }

                        var layer = new Dictionary<string, object>();
                        layer["tex"] = tag.Key;
                        layer["id"] = tag.Value;
                        layer["sx"] = sx;
                        layer["sy"] = sy;
                        layer["sw"] = sw;
                        layer["sh"] = sh;
                        layer["rx"] = rx;
                        layer["ry"] = ry;
                        layer["color"] = col;
                        layers.Add(layer);
                        if (layers.Count >= 6) break;
                    }
                }
                catch
                {
                    if (w == 44)
                    {
                        var fb = new Dictionary<string, object>();
                        fb["tex"] = "Wings";
                        fb["id"] = 44;
                        fb["sx"] = 0;
                        fb["sy"] = 0;
                        fb["sw"] = 86;
                        fb["sh"] = 62;
                        fb["rx"] = -32;
                        fb["ry"] = 2;
                        fb["color"] = new[] { 255, 255, 255, 255 };
                        layers.Add(fb);
                    }
                }
                if (layers.Count > 0) wingsLayers[w.ToString(CultureInfo.InvariantCulture)] = layers;
            }
            SetFieldConv(fPWings, p, 0);

            var balloonFrontArr = tBalloonSets.GetField("DrawInFrontOfBackArmLayer", BindingFlags.Public | BindingFlags.Static).GetValue(null) as bool[];
            var balloonTorsoArr = tBalloonSets.GetField("UsesTorsoFraming", BindingFlags.Public | BindingFlags.Static).GetValue(null) as bool[];
            var balloonsMap = new Dictionary<string, object>();
            for (int b = 1; b < balloonCount; b++)
            {
                bool isFront = balloonFrontArr != null && b < balloonFrontArr.Length && balloonFrontArr[b];
                bool isTorso = balloonTorsoArr != null && b < balloonTorsoArr.Length && balloonTorsoArr[b];
                SetFieldConv(fPBalloon, p, isFront ? 0 : b);
                SetFieldConv(fPBalloonFront, p, isFront ? b : 0);

                var ddList = (IList)Activator.CreateInstance(typeof(List<>).MakeGenericType(ddType));
                var intList = new List<int>();
                object s = Activator.CreateInstance(pdsType);
                bsMethod.Invoke(s, new object[] { p, ddList, intList, intList, vec0, 0f, 0f, vec0, null });
                (isFront ? mBalloonFront : mBalloon).Invoke(null, new object[] { s });

                if (ddList.Count > 0)
                {
                    var dd = ddList[0];
                    var pos = fDdPos.GetValue(dd);
                    var orig = fDdOrig.GetValue(dd);
                    int rx = (int)Math.Round((float)fV2X.GetValue(pos) - (float)fV2X.GetValue(orig) + 10f);
                    int ry = (int)Math.Round((float)fV2Y.GetValue(pos) - (float)fV2Y.GetValue(orig) + 10f);
                    object srObj = fDdSrc.GetValue(dd);
                    var sr = srObj.GetType().GetProperty("Value") != null
                        ? srObj.GetType().GetProperty("Value").GetValue(srObj, null)
                        : srObj;
                    var tSr = sr.GetType();
                    var rec = new Dictionary<string, object>();
                    rec["sx"] = Convert.ToInt32(tSr.GetField("X").GetValue(sr));
                    rec["sy"] = Convert.ToInt32(tSr.GetField("Y").GetValue(sr));
                    rec["sw"] = Convert.ToInt32(tSr.GetField("Width").GetValue(sr));
                    rec["sh"] = Convert.ToInt32(tSr.GetField("Height").GetValue(sr));
                    rec["rx"] = rx;
                    rec["ry"] = ry;
                    rec["front"] = isFront;
                    rec["torso"] = isTorso;
                    balloonsMap[b.ToString(CultureInfo.InvariantCulture)] = rec;
                }
            }
            SetFieldConv(fPBalloon, p, 0);
            SetFieldConv(fPBalloonFront, p, 0);

            var backGlow = new Dictionary<string, object>();
            for (int bk = 1; bk < backCount; bk++)
            {
                SetFieldConv(fPBack, p, bk);
                var ddList = (IList)Activator.CreateInstance(typeof(List<>).MakeGenericType(ddType));
                var intList = new List<int>();
                object s = Activator.CreateInstance(pdsType);
                bsMethod.Invoke(s, new object[] { p, ddList, intList, intList, vec0, 0f, 0f, vec0, null });
                mBack.Invoke(null, new object[] { s });
                if (ddList.Count > 1)
                {
                    var extras = new List<object>();
                    for (int di = 1; di < ddList.Count; di++)
                    {
                        var dd = ddList[di];
                        var texObj = fDdTex.GetValue(dd);
                        KeyValuePair<string, int> tag;
                        if (!texMap.TryGetValue(texObj, out tag)) continue;
                        if (tag.Key != "GlowMask") continue;
                        var pos = fDdPos.GetValue(dd);
                        var orig = fDdOrig.GetValue(dd);
                        int rx = (int)Math.Round((float)fV2X.GetValue(pos) - (float)fV2X.GetValue(orig) + 10f);
                        int ry = (int)Math.Round((float)fV2Y.GetValue(pos) - (float)fV2Y.GetValue(orig) + 10f);
                        var g = new Dictionary<string, object>();
                        g["id"] = tag.Value;
                        g["rx"] = rx;
                        g["ry"] = ry;
                        g["color"] = ColorArr(fDdCol.GetValue(dd), pR, pG, pB, pA);
                        extras.Add(g);
                    }
                    if (extras.Count > 0) backGlow[bk.ToString(CultureInfo.InvariantCulture)] = extras;
                }
            }
            SetFieldConv(fPBack, p, 0);

            // ------------------------------------------------------------------
            // 7. Assemble & write JSON outputs
            // ------------------------------------------------------------------
            var sets = new Dictionary<string, object>
            {
                { "head", new Dictionary<string, object> {
                    { "frontToBack", NonNegMap(tHeadSets, "FrontToBackID") },
                    { "useSkinColor", TrueIndices(tHeadSets, "UseSkinColor") },
                    { "hidesHead", TrueIndices(tHeadSets, "HidesHead") },
                    { "drawFaceMaskUnderHead", TrueIndices(tHeadSets, "DrawFaceMaskUnderHeadLayer") },
                    { "preventFaceFlower", TrueIndices(tHeadSets, "PreventFaceFlowerDraw") },
                    { "preventFaceMask", TrueIndices(tHeadSets, "PreventFaceMaskDraw") },
                    { "preventBeard", TrueIndices(tHeadSets, "PreventBeardDraw") },
                    { "useAltFaceHead", TrueIndices(tHeadSets, "UseAltFaceHeadDraw") },
                    { "tallHats", new[] { 14, 56, 114, 158, 69, 180 } },
                }},
                { "body", new Dictionary<string, object> {
                    { "includedCapeBack", NonNegMap(tBodySets, "IncludedCapeBack") },
                    { "includedCapeBackFemale", NonNegMap(tBodySets, "IncludedCapeBackFemale") },
                    { "includedCapeFront", NonNegMap(tBodySets, "IncludedCapeFront") },
                    { "includeCapeFrontAndBack", includeBothMap },
                    { "hidesShouldersAsCoat", TrueIndices(tBodySets, "HidesShouldersAsCoat") },
                    { "disableHandAcc", TrueIndices(tBodySets, "DisableHandOnAndOffAccDraw") },
                    { "disableBeltAcc", TrueIndices(tBodySets, "DisableBeltAccDraw") },
                    { "hidesTopSkin", hidesTopSkinBodies },
                    { "hidesBottomSkin", hidesBottomSkinBodies },
                }},
                { "legs", new Dictionary<string, object> {
                    { "hidesBottomSkin", hidesBottomSkinLegs },
                    { "pantsOverrideLegs", pantsOverrideLegs },
                }},
                { "back", new Dictionary<string, object> {
                    { "backpack", TrueIndices(tBackSets, "DrawInBackpackLayer") },
                    { "tail", TrueIndices(tBackSets, "DrawInTailLayer") },
                    { "cape", TrueIndices(tBackSets, "IsACape") },
                }},
                { "front", new Dictionary<string, object> {
                    { "drawsInNeck", TrueIndices(tFrontSets, "DrawsInNeckLayerRegardlessOfPlayerFrame") },
                    { "dontDrawIfScarfOrCape", TrueIndices(tFrontSets, "DontDrawIfWearingAScarfOrCape") },
                    { "cape", TrueIndices(tFrontSets, "IsACape") },
                    { "hidesCompositeShoulders", TrueIndices(tFrontSets, "HidesCompositeShoulders") },
                }},
                { "shoe", new Dictionary<string, object> {
                    { "maleToFemale", NonNegMap(tShoeSets, "MaleToFemaleID") },
                }},
                { "handOn", new Dictionary<string, object> {
                    { "composite", TrueIndices(tHandOnSets, "UsesNewFramingCode") },
                }},
                { "handOff", new Dictionary<string, object> {
                    { "composite", TrueIndices(tHandOffSets, "UsesNewFramingCode") },
                }},
                { "neck", new Dictionary<string, object> {
                    { "isScarf", TrueIndices(tNeckSets, "IsAScarf") },
                }},
                { "face", new Dictionary<string, object> {
                    { "preventHair", TrueIndices(tFaceSets, "PreventHairDraw") },
                    { "overrideHelmet", TrueIndices(tFaceSets, "OverrideHelmet") },
                    { "underHair", TrueIndices(tFaceSets, "DrawInFaceUnderHairLayer") },
                    { "mask", TrueIndices(tFaceSets, "DrawInFaceMaskLayer") },
                    { "flower", TrueIndices(tFaceSets, "DrawInFaceFlowerLayer") },
                    { "head", TrueIndices(tFaceSets, "DrawInFaceHeadLayer") },
                    { "altFaceHead", NonNegMap(tFaceSets, "AltFaceHead") },
                }},
                { "balloon", new Dictionary<string, object> {
                    { "front", TrueIndices(tBalloonSets, "DrawInFrontOfBackArmLayer") },
                    { "usesTorsoFraming", TrueIndices(tBalloonSets, "UsesTorsoFraming") },
                }},
                { "beard", new Dictionary<string, object> {
                    { "useHairColor", TrueIndices(tBeardSets, "UseHairColor") },
                }},
                { "waist", new Dictionary<string, object> {
                    { "isBelt", TrueIndices(tWaistSets, "IsABelt") },
                    { "usesTorsoFraming", TrueIndices(tWaistSets, "UsesTorsoFraming") },
                }},
            };

            var setMatchObj = new Dictionary<string, object>
            {
                { "bodyToLeg", bodyToLeg },
                { "legGender", legGender },
                { "headGender", headGender },
            };

            var glowMasksObj = new Dictionary<string, object>
            {
                { "head", headGlow },
                { "body", bodyGlow },
                { "legs", legsGlow },
                { "back", backGlow },
            };

            var metaObj = new Dictionary<string, object>
            {
                { "items", armorItems },
                { "accItems", accItems },
                { "fullHairHeads", fullHairHeads },
                { "hatHairHeads", hatHairHeads },
                { "hideHairHeads", hideHairHeads },
                { "sets", sets },
                { "setMatch", setMatchObj },
                { "glowMasks", glowMasksObj },
                { "wingsLayers", wingsLayers },
                { "balloons", balloonsMap },
            };

            var ser = new JavaScriptSerializer();
            ser.MaxJsonLength = int.MaxValue;

            Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(metaOut)));
            File.WriteAllText(metaOut, ser.Serialize(metaObj), new UTF8Encoding(false));

            Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(dyesOut)));
            File.WriteAllText(dyesOut, ser.Serialize(dyesDict), new UTF8Encoding(false));

            Console.WriteLine(string.Format(
                "Extracted dyes={0}, items={1}, accItems={2}, glow(h={3},b={4},l={5},bk={6}), wings={7}, balloons={8}",
                dyesDict.Count, armorItems.Count, accItems.Count,
                headGlow.Count, bodyGlow.Count, legsGlow.Count, backGlow.Count,
                wingsLayers.Count, balloonsMap.Count));
        }
        finally
        {
            Environment.CurrentDirectory = prevCwd;
        }
    }
}
'@

Add-Type -TypeDefinition $csharp -ReferencedAssemblies "System.Web.Extensions"
[AvatarMetaExtractor]::Run($GameDir, $DumpDir, $MetaOut, $DyesOut)
