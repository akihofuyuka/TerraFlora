export interface SecretSeedCatalogItem {
  id: string;
  label: string;
  code: string;
  desc: string;
  itemId: number;
  editableInSave: boolean;
}

export interface SecretSeedCategory {
  id: string;
  title: string;
  summary: string;
  items: SecretSeedCatalogItem[];
}

export const SECRET_SEED_CATALOG: SecretSeedCategory[] = [
  {
    id: "paint",
    title: "世界刷漆",
    summary: "生成时刷遍世界的油漆，后续手动放置的物块不受影响",
    items: [
      { id: "coatEverythingEcho", label: "回声世界", code: "invisible plane", desc: "明明就在眼前，却无人察觉。（世界覆上了回声涂层）", itemId: 5344, editableInSave: false },
      { id: "paintEverythingGray", label: "灰度世界", code: "monochrome", desc: "回到那个更简单的时代，摆脱那些烦人的颜色！（世界被涂成灰色）", itemId: 1094, editableInSave: false },
      { id: "paintEverythingNegative", label: "反色世界", code: "negative infinity", desc: "算了，反过来吧。（世界被涂成反色）", itemId: 1097, editableInSave: false },
      { id: "coatEverythingIlluminant", label: "夜明世界", code: "x-ray vision", desc: "这里怎么这么亮？（世界覆上了发光涂层）", itemId: 4668, editableInSave: false },
    ],
  },
  {
    id: "worldgen",
    title: "世界生成",
    summary: "改变地形、地表高度与液体分布的世界生成规则",
    items: [
      { id: "digExtraHoles", label: "多洞世界", code: "jagged rocks", desc: "小心脚下！（世界有额外的裂隙和深坑）", itemId: 3, editableInSave: false },
      { id: "noSurface", label: "无地表", code: "mole people", desc: "地表什么的，过誉了……（世界没有地表层）", itemId: 12, editableInSave: false },
      { id: "roundLandmasses", label: "圆形地块", code: "planetoids", desc: "哎呀，它们看起来就像一颗颗星球宝宝！（世界由小型星体组成）", itemId: 4956, editableInSave: false },
      { id: "surfaceIsInSpace", label: "太空地表", code: "such great heights", desc: "在太空，没人能听到你的尖叫。（地表层位置更高）", itemId: 575, editableInSave: false },
      { id: "extraLiquid", label: "多液世界", code: "waterpark", desc: "寻找亚特兰蒂斯之旅开始了！（世界被水淹没）", itemId: 205, editableInSave: false },
    ],
  },
  {
    id: "biome",
    title: "生物群系生成",
    summary: "改写开局各生物群系的分布，部分带有持久标记",
    items: [
      { id: "noSpiderCaves", label: "无蜘蛛窝", code: "arachnophobia", desc: "八条腿实在太多了。（世界没有蜘蛛洞）", itemId: 4766, editableInSave: true },
      { id: "hallowOnTheSurface", label: "地表神圣", code: "does that sparkle", desc: "彩虹、小猫和死亡。（世界拥有神圣地表）", itemId: 369, editableInSave: false },
      { id: "noInfection", label: "无感染", code: "fish mox", desc: "终于，我们找到了解药！（世界开局没有腐化或猩红）", itemId: 27, editableInSave: false },
      { id: "worldIsInfected", label: "世界被感染", code: "purify this", desc: "伙计，我们现在可真是摊上大麻烦了！（整个世界被腐化或猩红侵蚀）", itemId: 59, editableInSave: true },
      { id: "surfaceIsDesert", label: "沙漠地表", code: "sandy britches", desc: "就像海滩，但水少得多。（世界拥有沙漠地表）", itemId: 169, editableInSave: false },
      { id: "surfaceIsMushrooms", label: "蘑菇地表", code: "toadstool", desc: "听说松露人是个真菌子。（世界拥有蘑菇地表）", itemId: 183, editableInSave: false },
      { id: "worldIsFrozen", label: "冰封世界", code: "winter is coming", desc: "有些人总想逆坡滑冰……（世界由冰雪组成）", itemId: 593, editableInSave: false },
    ],
  },
  {
    id: "structure",
    title: "结构生成",
    summary: "修改地下小屋、生命树、漂浮岛、陷阱与宝箱内容",
    items: [
      { id: "biggerAbandonedHouses", label: "巨大废屋", code: "abandoned manors", desc: "是哪个失落的文明建造了这一切？（世界拥有更大的地下小屋）", itemId: 9, editableInSave: false },
      { id: "addTeleporters", label: "添加传送机", code: "beam me up", desc: "走路是弱者的行为。（世界各地散布着传送机）", itemId: 1430, editableInSave: false },
      { id: "actuallyNoTraps", label: "真没陷阱", code: "more traps please", desc: "不，说真的。这次我们是认真的，保证！（世界没有陷阱）", itemId: 5776, editableInSave: false },
      { id: "halloweenGen", label: "万圣节生成", code: "pumpkin season", desc: "现在就差个玉米迷宫了。（世界开局自带南瓜）", itemId: 1725, editableInSave: false },
      { id: "rainbowStuff", label: "彩虹要素", code: "rainbow road", desc: "红橙黄绿蓝靛紫到此一游。（世界包含各类彩虹色物块及更多内容）", itemId: 662, editableInSave: false },
      { id: "extraLivingTrees", label: "多生命树", code: "save the rainforest", desc: "还有什么比一棵快乐小树更棒的呢？一大片巨大的生命树！（世界拥有更多、更大的生命树）", itemId: 832, editableInSave: false },
      { id: "extraFloatingIslands", label: "多漂浮岛", code: "the care bears movie", desc: "你总是爱做白日梦，想入云端。（世界拥有更多漂浮岛）", itemId: 751, editableInSave: false },
      { id: "pooEverywhere", label: "处处臭臭", code: "truck stop", desc: "6号过道需要清理！（世界遍布臭臭块）", itemId: 5395, editableInSave: false },
      { id: "portalGunInChests", label: "宝箱传送枪", code: "we don't even test for that", desc: "测试结果出来了：“你是个可怕的人。”（传送枪可在任何宝箱中生成）", itemId: 3384, editableInSave: false },
    ],
  },
  {
    id: "passive",
    title: "被动效果",
    summary: "永久启用原本临时性的天气、节日与雷击环境效果",
    items: [
      { id: "rainsForAYear", label: "雨下整年", code: "bring a towel", desc: "你恐怕需要一艘更大的船。（世界永无休止地下着雨）", itemId: 765, editableInSave: true },
      { id: "endlessHalloween", label: "无尽万圣", code: "hocus pocus", desc: "不给糖就捣蛋！（万圣节事件始终开启）", itemId: 1844, editableInSave: true },
      { id: "endlessChristmas", label: "无尽圣诞", code: "jingle all the way", desc: "看看树下有什么……（圣诞节事件始终开启）", itemId: 1958, editableInSave: true },
      { id: "moreLightning", label: "More lightning", code: "electric boogaloo", desc: "宙斯不悦（更多雷击）", itemId: 765, editableInSave: true },
      { id: "noLightning", label: "No lightning", code: "calm before the storm", desc: "宙斯息怒了（禁用雷击）", itemId: 751, editableInSave: true },
    ],
  },
  {
    id: "spawn",
    title: "生成点",
    summary: "修改玩家在世界中的初始生成位置",
    items: [
      { id: "randomSpawn", label: "随机生成点", code: "how did I get here", desc: "我们到底在哪儿？（初始生成点随机）", itemId: 50, editableInSave: false },
      { id: "teamBasedSpawns", label: "团队生成点", code: "royale with cheese", desc: "离我们的地盘远点！（玩家生成点按队伍颜色区分）", itemId: 224, editableInSave: true },
    ],
  },
  {
    id: "misc",
    title: "其他效果",
    summary: "双地牢、混乱融合、开局血月墓地、开局困难与吸血鬼规则",
    items: [
      { id: "dualDungeons", label: "对偶地牢", code: "double daring dangers", desc: "买一送一，地牢大放送！（双地牢探索体验）", itemId: 1307, editableInSave: true },
      { id: "errorWorld", label: "错误世界", code: "I am error", desc: "猫狗同屋，天下大乱！（错误世界）", itemId: 149, editableInSave: false },
      { id: "graveyardBloodmoonStart", label: "开局血月墓地", code: "night of the living dead", desc: "天灵灵，地灵灵……打个领带行不行？（世界遍布墓地，开局就是血月）", itemId: 4271, editableInSave: false },
      { id: "startInHardmode", label: "开局困难模式", code: "too easy", desc: "看来，你选择了痛苦之路……（世界开局即为困难模式）", itemId: 267, editableInSave: true },
      { id: "vampirism", label: "吸血鬼症", code: "what a horrible night to have a curse", desc: "你需要一支SPF9000的防晒霜。（玩家是吸血鬼——不惜一切代价避开阳光）", itemId: 1801, editableInSave: true },
    ],
  },
];
