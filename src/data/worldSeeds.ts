export type EditableSecretSeedProp =
  | 'forceHalloweenForever'
  | 'forceXMasForever'
  | 'vampireSeed'
  | 'infectedSeed'
  | 'teamBasedSpawnsSeed'
  | 'dualDungeonsSeed'
  | 'moreLightningSeed'
  | 'noLightningSeed'
  | 'noSpidersSeed'
  | 'hardMode';

export interface SecretSeedSaveBinding {
  kind: 'prop' | 'rain';
  prop?: EditableSecretSeedProp;
  minVersion: number;
  minGameVersion: string;
}

export interface SecretSeedCatalogItem {
  id: string;
  labelKey: string;
  code: string;
  descKey: string;
  itemId: number;
  editableInSave: boolean;
  saveBinding?: SecretSeedSaveBinding;
}

export interface SecretSeedCategory {
  id: string;
  titleKey: string;
  summaryKey: string;
  items: SecretSeedCatalogItem[];
}

export const SECRET_SEED_CATALOG: SecretSeedCategory[] = [
  {
    id: "paint",
    titleKey: "world.seeds.categories.paint.title",
    summaryKey: "world.seeds.categories.paint.summary",
    items: [
      { id: "coatEverythingEcho", labelKey: "world.seeds.items.coatEverythingEcho.label", code: "invisible plane", descKey: "world.seeds.items.coatEverythingEcho.desc", itemId: 5344, editableInSave: false },
      { id: "paintEverythingGray", labelKey: "world.seeds.items.paintEverythingGray.label", code: "monochrome", descKey: "world.seeds.items.paintEverythingGray.desc", itemId: 1094, editableInSave: false },
      { id: "paintEverythingNegative", labelKey: "world.seeds.items.paintEverythingNegative.label", code: "negative infinity", descKey: "world.seeds.items.paintEverythingNegative.desc", itemId: 1097, editableInSave: false },
      { id: "coatEverythingIlluminant", labelKey: "world.seeds.items.coatEverythingIlluminant.label", code: "x-ray vision", descKey: "world.seeds.items.coatEverythingIlluminant.desc", itemId: 4668, editableInSave: false },
    ],
  },
  {
    id: "worldgen",
    titleKey: "world.seeds.categories.worldgen.title",
    summaryKey: "world.seeds.categories.worldgen.summary",
    items: [
      { id: "digExtraHoles", labelKey: "world.seeds.items.digExtraHoles.label", code: "jagged rocks", descKey: "world.seeds.items.digExtraHoles.desc", itemId: 3, editableInSave: false },
      { id: "noSurface", labelKey: "world.seeds.items.noSurface.label", code: "mole people", descKey: "world.seeds.items.noSurface.desc", itemId: 12, editableInSave: false },
      { id: "roundLandmasses", labelKey: "world.seeds.items.roundLandmasses.label", code: "planetoids", descKey: "world.seeds.items.roundLandmasses.desc", itemId: 4956, editableInSave: false },
      { id: "surfaceIsInSpace", labelKey: "world.seeds.items.surfaceIsInSpace.label", code: "such great heights", descKey: "world.seeds.items.surfaceIsInSpace.desc", itemId: 575, editableInSave: false },
      { id: "extraLiquid", labelKey: "world.seeds.items.extraLiquid.label", code: "waterpark", descKey: "world.seeds.items.extraLiquid.desc", itemId: 205, editableInSave: false },
    ],
  },
  {
    id: "biome",
    titleKey: "world.seeds.categories.biome.title",
    summaryKey: "world.seeds.categories.biome.summary",
    items: [
      { id: "noSpiderCaves", labelKey: "world.seeds.items.noSpiderCaves.label", code: "arachnophobia", descKey: "world.seeds.items.noSpiderCaves.desc", itemId: 4766, editableInSave: true, saveBinding: { kind: "prop", prop: "noSpidersSeed", minVersion: 328, minGameVersion: "1.4.6+" } },
      { id: "hallowOnTheSurface", labelKey: "world.seeds.items.hallowOnTheSurface.label", code: "does that sparkle", descKey: "world.seeds.items.hallowOnTheSurface.desc", itemId: 369, editableInSave: false },
      { id: "noInfection", labelKey: "world.seeds.items.noInfection.label", code: "fish mox", descKey: "world.seeds.items.noInfection.desc", itemId: 27, editableInSave: false },
      { id: "worldIsInfected", labelKey: "world.seeds.items.worldIsInfected.label", code: "purify this", descKey: "world.seeds.items.worldIsInfected.desc", itemId: 59, editableInSave: true, saveBinding: { kind: "prop", prop: "infectedSeed", minVersion: 296, minGameVersion: "1.4.5+" } },
      { id: "surfaceIsDesert", labelKey: "world.seeds.items.surfaceIsDesert.label", code: "sandy britches", descKey: "world.seeds.items.surfaceIsDesert.desc", itemId: 169, editableInSave: false },
      { id: "surfaceIsMushrooms", labelKey: "world.seeds.items.surfaceIsMushrooms.label", code: "toadstool", descKey: "world.seeds.items.surfaceIsMushrooms.desc", itemId: 183, editableInSave: false },
      { id: "worldIsFrozen", labelKey: "world.seeds.items.worldIsFrozen.label", code: "winter is coming", descKey: "world.seeds.items.worldIsFrozen.desc", itemId: 593, editableInSave: false },
    ],
  },
  {
    id: "structure",
    titleKey: "world.seeds.categories.structure.title",
    summaryKey: "world.seeds.categories.structure.summary",
    items: [
      { id: "biggerAbandonedHouses", labelKey: "world.seeds.items.biggerAbandonedHouses.label", code: "abandoned manors", descKey: "world.seeds.items.biggerAbandonedHouses.desc", itemId: 9, editableInSave: false },
      { id: "addTeleporters", labelKey: "world.seeds.items.addTeleporters.label", code: "beam me up", descKey: "world.seeds.items.addTeleporters.desc", itemId: 1430, editableInSave: false },
      { id: "actuallyNoTraps", labelKey: "world.seeds.items.actuallyNoTraps.label", code: "more traps please", descKey: "world.seeds.items.actuallyNoTraps.desc", itemId: 5776, editableInSave: false },
      { id: "halloweenGen", labelKey: "world.seeds.items.halloweenGen.label", code: "pumpkin season", descKey: "world.seeds.items.halloweenGen.desc", itemId: 1725, editableInSave: false },
      { id: "rainbowStuff", labelKey: "world.seeds.items.rainbowStuff.label", code: "rainbow road", descKey: "world.seeds.items.rainbowStuff.desc", itemId: 662, editableInSave: false },
      { id: "extraLivingTrees", labelKey: "world.seeds.items.extraLivingTrees.label", code: "save the rainforest", descKey: "world.seeds.items.extraLivingTrees.desc", itemId: 832, editableInSave: false },
      { id: "extraFloatingIslands", labelKey: "world.seeds.items.extraFloatingIslands.label", code: "the care bears movie", descKey: "world.seeds.items.extraFloatingIslands.desc", itemId: 751, editableInSave: false },
      { id: "pooEverywhere", labelKey: "world.seeds.items.pooEverywhere.label", code: "truck stop", descKey: "world.seeds.items.pooEverywhere.desc", itemId: 5395, editableInSave: false },
      { id: "portalGunInChests", labelKey: "world.seeds.items.portalGunInChests.label", code: "we don't even test for that", descKey: "world.seeds.items.portalGunInChests.desc", itemId: 3384, editableInSave: false },
    ],
  },
  {
    id: "passive",
    titleKey: "world.seeds.categories.passive.title",
    summaryKey: "world.seeds.categories.passive.summary",
    items: [
      { id: "rainsForAYear", labelKey: "world.seeds.items.rainsForAYear.label", code: "bring a towel", descKey: "world.seeds.items.rainsForAYear.desc", itemId: 765, editableInSave: true, saveBinding: { kind: "rain", minVersion: 0, minGameVersion: "1.0+" } },
      { id: "endlessHalloween", labelKey: "world.seeds.items.endlessHalloween.label", code: "hocus pocus", descKey: "world.seeds.items.endlessHalloween.desc", itemId: 1844, editableInSave: true, saveBinding: { kind: "prop", prop: "forceHalloweenForever", minVersion: 287, minGameVersion: "1.4.5+" } },
      { id: "endlessChristmas", labelKey: "world.seeds.items.endlessChristmas.label", code: "jingle all the way", descKey: "world.seeds.items.endlessChristmas.desc", itemId: 1958, editableInSave: true, saveBinding: { kind: "prop", prop: "forceXMasForever", minVersion: 287, minGameVersion: "1.4.5+" } },
      { id: "moreLightning", labelKey: "world.seeds.items.moreLightning.label", code: "electric boogaloo", descKey: "world.seeds.items.moreLightning.desc", itemId: 765, editableInSave: true, saveBinding: { kind: "prop", prop: "moreLightningSeed", minVersion: 323, minGameVersion: "1.4.5.7+" } },
      { id: "noLightning", labelKey: "world.seeds.items.noLightning.label", code: "calm before the storm", descKey: "world.seeds.items.noLightning.desc", itemId: 751, editableInSave: true, saveBinding: { kind: "prop", prop: "noLightningSeed", minVersion: 323, minGameVersion: "1.4.5.7+" } },
    ],
  },
  {
    id: "spawn",
    titleKey: "world.seeds.categories.spawn.title",
    summaryKey: "world.seeds.categories.spawn.summary",
    items: [
      { id: "randomSpawn", labelKey: "world.seeds.items.randomSpawn.label", code: "how did I get here", descKey: "world.seeds.items.randomSpawn.desc", itemId: 50, editableInSave: false },
      { id: "teamBasedSpawns", labelKey: "world.seeds.items.teamBasedSpawns.label", code: "royale with cheese", descKey: "world.seeds.items.teamBasedSpawns.desc", itemId: 224, editableInSave: true, saveBinding: { kind: "prop", prop: "teamBasedSpawnsSeed", minVersion: 297, minGameVersion: "1.4.5+" } },
    ],
  },
  {
    id: "misc",
    titleKey: "world.seeds.categories.misc.title",
    summaryKey: "world.seeds.categories.misc.summary",
    items: [
      { id: "dualDungeons", labelKey: "world.seeds.items.dualDungeons.label", code: "double daring dangers", descKey: "world.seeds.items.dualDungeons.desc", itemId: 1307, editableInSave: true, saveBinding: { kind: "prop", prop: "dualDungeonsSeed", minVersion: 304, minGameVersion: "1.4.5+" } },
      { id: "errorWorld", labelKey: "world.seeds.items.errorWorld.label", code: "I am error", descKey: "world.seeds.items.errorWorld.desc", itemId: 149, editableInSave: false },
      { id: "graveyardBloodmoonStart", labelKey: "world.seeds.items.graveyardBloodmoonStart.label", code: "night of the living dead", descKey: "world.seeds.items.graveyardBloodmoonStart.desc", itemId: 4271, editableInSave: false },
      { id: "startInHardmode", labelKey: "world.seeds.items.startInHardmode.label", code: "too easy", descKey: "world.seeds.items.startInHardmode.desc", itemId: 267, editableInSave: true, saveBinding: { kind: "prop", prop: "hardMode", minVersion: 0, minGameVersion: "1.1+" } },
      { id: "vampirism", labelKey: "world.seeds.items.vampirism.label", code: "what a horrible night to have a curse", descKey: "world.seeds.items.vampirism.desc", itemId: 1801, editableInSave: true, saveBinding: { kind: "prop", prop: "vampireSeed", minVersion: 288, minGameVersion: "1.4.5+" } },
    ],
  },
];
