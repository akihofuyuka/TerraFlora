import { BinaryReader, BinaryWriter } from "../binary";
import { AppError } from "../errors";
import type { EditionType } from "../plr";
import {
  CREATIVE_POWER_IDS,
  SIG_CHINA_BYTES,
  SIG_GLOBAL_BYTES,
  createEmptyProperties,
  type WldCreativePowerEntry,
  type WldHeaderInfo,
  type WldWorldProperties,
} from "./types";
import {
  getWorldSizeKind,
  indexOfSequence,
  matchSequenceAt,
  toFloat,
  toInt,
} from "./helpers";

export function parseHeaderFlagsSection(
  sectionBytes: Uint8Array,
  version: number
): WldWorldProperties {
  const r = new BinaryReader(sectionBytes);
  const p = createEmptyProperties();

  p.worldName = r.readString();
  if (version >= 179) {
    p.seed = version === 179 ? String(r.readInt32()) : r.readString();
    p.worldGenVersion = r.readUInt64();
  }
  if (version >= 181) {
    p.uuid = r.readBytes(16);
  }
  p.worldId = r.readInt32();
  p.leftWorld = r.readInt32();
  p.rightWorld = r.readInt32();
  p.topWorld = r.readInt32();
  p.bottomWorld = r.readInt32();
  p.maxTilesY = r.readInt32();
  p.maxTilesX = r.readInt32();

  if (version >= 209) {
    p.gameMode = r.readInt32();
    if (version >= 222) p.drunkWorld = r.readBoolean();
    if (version >= 227) p.getGoodWorld = r.readBoolean();
    if (version >= 238) p.tenthAnniversaryWorld = r.readBoolean();
    if (version >= 239) p.dontStarveWorld = r.readBoolean();
    if (version >= 241) p.notTheBeesWorld = r.readBoolean();
    if (version >= 249) p.remixWorld = r.readBoolean();
    if (version >= 266) p.noTrapsWorld = r.readBoolean();
    if (version >= 267) {
      p.zenithWorld = r.readBoolean();
    } else {
      p.zenithWorld = p.remixWorld && p.drunkWorld;
    }
    if (version >= 302) p.skyblockWorld = r.readBoolean();
  } else if (version === 208) {
    p.gameMode = r.readBoolean() ? 2 : 0;
  } else if (version >= 112) {
    p.gameMode = r.readBoolean() ? 1 : 0;
  } else {
    p.gameMode = 0;
  }

  if (version >= 141) p.creationTime = r.readInt64();
  if (version >= 284) p.lastPlayed = r.readInt64();

  p.moonType = r.readUInt8();
  p.treeX = [r.readInt32(), r.readInt32(), r.readInt32()];
  p.treeStyle = [r.readInt32(), r.readInt32(), r.readInt32(), r.readInt32()];
  p.caveBackX = [r.readInt32(), r.readInt32(), r.readInt32()];
  p.caveBackStyle = [r.readInt32(), r.readInt32(), r.readInt32(), r.readInt32()];
  p.iceBackStyle = r.readInt32();
  p.jungleBackStyle = r.readInt32();
  p.hellBackStyle = r.readInt32();

  p.spawnX = r.readInt32();
  p.spawnY = r.readInt32();
  p.surfaceLayer = r.readDouble();
  p.rockLayer = r.readDouble();
  p.time = r.readDouble();
  p.dayTime = r.readBoolean();
  p.moonPhase = r.readInt32();
  p.bloodMoon = r.readBoolean();
  p.eclipse = r.readBoolean();
  p.dungeonX = r.readInt32();
  p.dungeonY = r.readInt32();
  p.isCrimson = r.readBoolean();

  p.downedBoss1 = r.readBoolean();
  p.downedBoss2 = r.readBoolean();
  p.downedBoss3 = r.readBoolean();
  p.downedQueenBee = r.readBoolean();
  p.downedMechBoss1 = r.readBoolean();
  p.downedMechBoss2 = r.readBoolean();
  p.downedMechBoss3 = r.readBoolean();
  p.downedMechBossAny = r.readBoolean();
  p.downedPlantBoss = r.readBoolean();
  p.downedGolemBoss = r.readBoolean();
  if (version >= 118) p.downedSlimeKing = r.readBoolean();

  p.savedGoblin = r.readBoolean();
  p.savedWizard = r.readBoolean();
  p.savedMech = r.readBoolean();
  p.downedGoblins = r.readBoolean();
  p.downedClown = r.readBoolean();
  p.downedFrost = r.readBoolean();
  p.downedPirates = r.readBoolean();
  p.shadowOrbSmashed = r.readBoolean();
  p.spawnMeteor = r.readBoolean();
  p.shadowOrbCount = r.readUInt8();
  p.altarCount = r.readInt32();
  p.hardMode = r.readBoolean();
  if (version >= 257) p.afterPartyOfDoom = r.readBoolean();

  p.invasionDelay = r.readInt32();
  p.invasionSize = r.readInt32();
  p.invasionType = r.readInt32();
  p.invasionX = r.readDouble();
  if (version >= 118) p.slimeRainTime = r.readDouble();
  if (version >= 113) p.sundialCooldown = r.readUInt8();

  p.raining = r.readBoolean();
  p.rainTime = r.readInt32();
  p.maxRain = r.readFloat();
  p.savedOreTiersCobalt = r.readInt32();
  p.savedOreTiersMythril = r.readInt32();
  p.savedOreTiersAdamantite = r.readInt32();

  p.bgStyles = [
    r.readUInt8(),
    r.readUInt8(),
    r.readUInt8(),
    r.readUInt8(),
    r.readUInt8(),
    r.readUInt8(),
    r.readUInt8(),
    r.readUInt8(),
  ];
  p.cloudBgActive = r.readInt32();
  p.numClouds = r.readInt16();
  p.windSpeedTarget = r.readFloat();

  if (version < 95) {
    p.unknownHeaderTail = r.remainingBytes();
    return p;
  }

  const anglerCount = r.readInt32();
  for (let i = 0; i < anglerCount; i++) {
    p.anglerWhoFinishedToday.push(r.readString());
  }

  if (version < 99) {
    p.unknownHeaderTail = r.remainingBytes();
    return p;
  }
  p.savedAngler = r.readBoolean();

  if (version < 101) {
    p.unknownHeaderTail = r.remainingBytes();
    return p;
  }
  p.anglerQuest = r.readInt32();

  if (version < 104) {
    p.unknownHeaderTail = r.remainingBytes();
    return p;
  }
  if (version > 104) p.savedStylist = r.readBoolean();
  if (version >= 129) p.savedTaxCollector = r.readBoolean();
  if (version >= 201) p.savedGolfer = r.readBoolean();
  if (version >= 107) p.invasionSizeStart = r.readInt32();
  if (version >= 108) p.cultistDelay = r.readInt32();

  if (version < 109) {
    p.unknownHeaderTail = r.remainingBytes();
    return p;
  }

  const mobCount = r.readInt16();
  for (let i = 0; i < mobCount; i++) {
    p.killCount.push(r.readInt32());
  }
  if (version >= 289) {
    const bannerCount = r.readInt16();
    for (let i = 0; i < bannerCount; i++) {
      p.claimableBanners.push(r.readUInt16());
    }
  }

  if (version < 128) {
    p.unknownHeaderTail = r.remainingBytes();
    return p;
  }
  if (version >= 140) p.fastForwardTimeToDawn = r.readBoolean();

  if (version < 131) {
    p.unknownHeaderTail = r.remainingBytes();
    return p;
  }
  p.downedFishron = r.readBoolean();
  if (version >= 140) {
    p.downedMartians = r.readBoolean();
    p.downedAncientCultist = r.readBoolean();
    p.downedMoonlord = r.readBoolean();
  }
  p.downedHalloweenKing = r.readBoolean();
  p.downedHalloweenTree = r.readBoolean();
  p.downedChristmasIceQueen = r.readBoolean();

  if (version < 140) {
    p.unknownHeaderTail = r.remainingBytes();
    return p;
  }
  p.downedChristmasSantank = r.readBoolean();
  p.downedChristmasTree = r.readBoolean();

  p.downedTowerSolar = r.readBoolean();
  p.downedTowerVortex = r.readBoolean();
  p.downedTowerNebula = r.readBoolean();
  p.downedTowerStardust = r.readBoolean();
  p.towerActiveSolar = r.readBoolean();
  p.towerActiveVortex = r.readBoolean();
  p.towerActiveNebula = r.readBoolean();
  p.towerActiveStardust = r.readBoolean();
  p.lunarApocalypseIsUp = r.readBoolean();

  if (version >= 170) {
    p.partyManual = r.readBoolean();
    p.partyGenuine = r.readBoolean();
    p.partyCooldown = r.readInt32();
    const partyCount = r.readInt32();
    for (let i = 0; i < partyCount; i++) {
      p.partyingNpcs.push(r.readInt32());
    }
  }

  if (version >= 174) {
    p.sandstormHappening = r.readBoolean();
    p.sandstormTimeLeft = r.readInt32();
    p.sandstormSeverity = r.readFloat();
    p.sandstormIntendedSeverity = r.readFloat();
  }

  if (version >= 178) {
    p.savedBartender = r.readBoolean();
    p.downedDD2InvasionT1 = r.readBoolean();
    p.downedDD2InvasionT2 = r.readBoolean();
    p.downedDD2InvasionT3 = r.readBoolean();
  }

  if (version > 194) p.mushroomBg = r.readUInt8();
  if (version >= 215) p.underworldBg = r.readUInt8();
  if (version >= 195) {
    p.bgTree2 = r.readUInt8();
    p.bgTree3 = r.readUInt8();
    p.bgTree4 = r.readUInt8();
  }
  if (version >= 204) p.combatBookWasUsed = r.readBoolean();
  if (version >= 207) {
    p.lanternNightCooldown = r.readInt32();
    p.lanternNightGenuine = r.readBoolean();
    p.lanternNightManual = r.readBoolean();
    p.lanternNightNextNightIsGenuine = r.readBoolean();
  }
  if (version >= 211) {
    const treeTopCount = r.readInt32();
    for (let i = 0; i < treeTopCount; i++) {
      p.treeTopVariations.push(r.readInt32());
    }
  }
  if (version >= 212) {
    p.forceHalloweenForToday = r.readBoolean();
    p.forceXMasForToday = r.readBoolean();
  }
  if (version >= 216) {
    p.savedOreTiersCopper = r.readInt32();
    p.savedOreTiersIron = r.readInt32();
    p.savedOreTiersSilver = r.readInt32();
    p.savedOreTiersGold = r.readInt32();
  }
  if (version >= 217) {
    p.boughtCat = r.readBoolean();
    p.boughtDog = r.readBoolean();
    p.boughtBunny = r.readBoolean();
  }
  if (version >= 223) {
    p.downedEmpressOfLight = r.readBoolean();
    p.downedQueenSlime = r.readBoolean();
  }
  if (version >= 240) {
    p.downedDeerclops = r.readBoolean();
  }
  if (version >= 250) {
    p.unlockedSlimeBlueSpawn = r.readBoolean();
  }
  if (version >= 251) {
    p.unlockedMerchantSpawn = r.readBoolean();
    p.unlockedDemolitionistSpawn = r.readBoolean();
    p.unlockedPartyGirlSpawn = r.readBoolean();
    p.unlockedDyeTraderSpawn = r.readBoolean();
    p.unlockedTruffleSpawn = r.readBoolean();
    p.unlockedArmsDealerSpawn = r.readBoolean();
    p.unlockedNurseSpawn = r.readBoolean();
    p.unlockedPrincessSpawn = r.readBoolean();
  }
  if (version >= 259) {
    p.combatBookVolumeTwoWasUsed = r.readBoolean();
  }
  if (version >= 260) {
    p.peddlersSatchelWasUsed = r.readBoolean();
  }
  if (version >= 261) {
    p.unlockedSlimeGreenSpawn = r.readBoolean();
    p.unlockedSlimeOldSpawn = r.readBoolean();
    p.unlockedSlimePurpleSpawn = r.readBoolean();
    p.unlockedSlimeRainbowSpawn = r.readBoolean();
    p.unlockedSlimeRedSpawn = r.readBoolean();
    p.unlockedSlimeYellowSpawn = r.readBoolean();
    p.unlockedSlimeCopperSpawn = r.readBoolean();
  }
  if (version >= 264) {
    p.fastForwardTimeToDusk = r.readBoolean();
    p.moondialCooldown = r.readUInt8();
  }
  if (version >= 287) {
    p.forceHalloweenForever = r.readBoolean();
    p.forceXMasForever = r.readBoolean();
  }
  if (version >= 288) {
    p.vampireSeed = r.readBoolean();
  }
  if (version >= 296) {
    p.infectedSeed = r.readBoolean();
  }
  if (version >= 291) {
    p.tempMeteorShowerCount = r.readInt32();
    p.tempCoinRain = r.readInt32();
  }
  if (version >= 297) {
    p.teamBasedSpawnsSeed = r.readBoolean();
    const spawnCount = r.readUInt8();
    for (let i = 0; i < spawnCount; i++) {
      p.teamSpawns.push({ x: r.readInt16(), y: r.readInt16() });
    }
  }
  if (version >= 304) {
    p.dualDungeonsSeed = r.readBoolean();
  }
  if (version >= 323) {
    p.moreLightningSeed = r.readBoolean();
    p.noLightningSeed = r.readBoolean();
  }
  if (version >= 328) {
    p.noSpidersSeed = r.readBoolean();
  }
  if (version >= 299 && version < 313) {
    p.deprecatedManifestUint = r.readUInt32();
  }
  if (version >= 299) {
    p.worldManifestData = r.readString();
  }

  p.unknownHeaderTail = r.remainingBytes();
  return p;
}

export function serializeHeaderFlagsSection(
  p: WldWorldProperties,
  version: number
): Uint8Array {
  const w = new BinaryWriter();

  w.writeString(p.worldName);
  if (version >= 179) {
    if (version === 179) {
      w.writeInt32(parseInt(p.seed, 10) || 0);
    } else {
      w.writeString(p.seed ?? "");
    }
    w.writeUInt64(p.worldGenVersion);
  }
  if (version >= 181) {
    const uuid = p.uuid.length === 16 ? p.uuid : new Uint8Array(16);
    w.writeBytes(uuid);
  }
  w.writeInt32(toInt(p.worldId));
  w.writeInt32(toInt(p.leftWorld));
  w.writeInt32(toInt(p.rightWorld));
  w.writeInt32(toInt(p.topWorld));
  w.writeInt32(toInt(p.bottomWorld));
  w.writeInt32(toInt(p.maxTilesY));
  w.writeInt32(toInt(p.maxTilesX));

  if (version >= 209) {
    w.writeInt32(toInt(p.gameMode));
    if (version >= 222) w.writeBoolean(p.drunkWorld);
    if (version >= 227) w.writeBoolean(p.getGoodWorld);
    if (version >= 238) w.writeBoolean(p.tenthAnniversaryWorld);
    if (version >= 239) w.writeBoolean(p.dontStarveWorld);
    if (version >= 241) w.writeBoolean(p.notTheBeesWorld);
    if (version >= 249) w.writeBoolean(p.remixWorld);
    if (version >= 266) w.writeBoolean(p.noTrapsWorld);
    if (version >= 267) w.writeBoolean(p.zenithWorld);
    if (version >= 302) w.writeBoolean(p.skyblockWorld);
  } else if (version === 208) {
    w.writeBoolean(p.gameMode === 2);
  } else if (version >= 112) {
    w.writeBoolean(p.gameMode === 1);
  }

  if (version >= 141) w.writeInt64(p.creationTime);
  if (version >= 284) w.writeInt64(p.lastPlayed);

  w.writeUInt8(toInt(p.moonType, 0, 255));
  for (let i = 0; i < 3; i++) w.writeInt32(toInt(p.treeX[i]));
  for (let i = 0; i < 4; i++) w.writeInt32(toInt(p.treeStyle[i]));
  for (let i = 0; i < 3; i++) w.writeInt32(toInt(p.caveBackX[i]));
  for (let i = 0; i < 4; i++) w.writeInt32(toInt(p.caveBackStyle[i]));
  w.writeInt32(toInt(p.iceBackStyle));
  w.writeInt32(toInt(p.jungleBackStyle));
  w.writeInt32(toInt(p.hellBackStyle));

  w.writeInt32(toInt(p.spawnX));
  w.writeInt32(toInt(p.spawnY));
  w.writeDouble(toFloat(p.surfaceLayer));
  w.writeDouble(toFloat(p.rockLayer));
  w.writeDouble(toFloat(p.time));
  w.writeBoolean(p.dayTime);
  w.writeInt32(toInt(p.moonPhase));
  w.writeBoolean(p.bloodMoon);
  w.writeBoolean(p.eclipse);
  w.writeInt32(toInt(p.dungeonX));
  w.writeInt32(toInt(p.dungeonY));
  w.writeBoolean(p.isCrimson);

  w.writeBoolean(p.downedBoss1);
  w.writeBoolean(p.downedBoss2);
  w.writeBoolean(p.downedBoss3);
  w.writeBoolean(p.downedQueenBee);
  w.writeBoolean(p.downedMechBoss1);
  w.writeBoolean(p.downedMechBoss2);
  w.writeBoolean(p.downedMechBoss3);
  w.writeBoolean(p.downedMechBossAny);
  w.writeBoolean(p.downedPlantBoss);
  w.writeBoolean(p.downedGolemBoss);
  if (version >= 118) w.writeBoolean(p.downedSlimeKing);

  w.writeBoolean(p.savedGoblin);
  w.writeBoolean(p.savedWizard);
  w.writeBoolean(p.savedMech);
  w.writeBoolean(p.downedGoblins);
  w.writeBoolean(p.downedClown);
  w.writeBoolean(p.downedFrost);
  w.writeBoolean(p.downedPirates);
  w.writeBoolean(p.shadowOrbSmashed);
  w.writeBoolean(p.spawnMeteor);
  w.writeUInt8(toInt(p.shadowOrbCount, 0, 255));
  w.writeInt32(toInt(p.altarCount));
  w.writeBoolean(p.hardMode);
  if (version >= 257) w.writeBoolean(p.afterPartyOfDoom);

  w.writeInt32(toInt(p.invasionDelay));
  w.writeInt32(toInt(p.invasionSize));
  w.writeInt32(toInt(p.invasionType));
  w.writeDouble(toFloat(p.invasionX));
  if (version >= 118) w.writeDouble(toFloat(p.slimeRainTime));
  if (version >= 113) w.writeUInt8(toInt(p.sundialCooldown, 0, 255));

  w.writeBoolean(p.raining);
  w.writeInt32(toInt(p.rainTime));
  w.writeFloat(toFloat(p.maxRain));
  w.writeInt32(toInt(p.savedOreTiersCobalt));
  w.writeInt32(toInt(p.savedOreTiersMythril));
  w.writeInt32(toInt(p.savedOreTiersAdamantite));

  for (let i = 0; i < 8; i++) w.writeUInt8(toInt(p.bgStyles[i], 0, 255));
  w.writeInt32(toInt(p.cloudBgActive));
  w.writeInt16(toInt(p.numClouds, -32768, 32767));
  w.writeFloat(toFloat(p.windSpeedTarget));

  if (version < 95) {
    if (p.unknownHeaderTail.length > 0) w.writeBytes(p.unknownHeaderTail);
    return w.toUint8Array();
  }

  w.writeInt32(p.anglerWhoFinishedToday.length);
  for (const name of p.anglerWhoFinishedToday) {
    w.writeString(name);
  }

  if (version < 99) {
    if (p.unknownHeaderTail.length > 0) w.writeBytes(p.unknownHeaderTail);
    return w.toUint8Array();
  }
  w.writeBoolean(p.savedAngler);

  if (version < 101) {
    if (p.unknownHeaderTail.length > 0) w.writeBytes(p.unknownHeaderTail);
    return w.toUint8Array();
  }
  w.writeInt32(toInt(p.anglerQuest));

  if (version < 104) {
    if (p.unknownHeaderTail.length > 0) w.writeBytes(p.unknownHeaderTail);
    return w.toUint8Array();
  }
  if (version > 104) w.writeBoolean(p.savedStylist);
  if (version >= 129) w.writeBoolean(p.savedTaxCollector);
  if (version >= 201) w.writeBoolean(p.savedGolfer);
  if (version >= 107) w.writeInt32(toInt(p.invasionSizeStart));
  if (version >= 108) w.writeInt32(toInt(p.cultistDelay));

  if (version < 109) {
    if (p.unknownHeaderTail.length > 0) w.writeBytes(p.unknownHeaderTail);
    return w.toUint8Array();
  }

  w.writeInt16(p.killCount.length);
  for (const c of p.killCount) {
    w.writeInt32(c);
  }
  if (version >= 289) {
    w.writeInt16(p.claimableBanners.length);
    for (const b of p.claimableBanners) {
      w.writeUInt16(b);
    }
  }

  if (version < 128) {
    if (p.unknownHeaderTail.length > 0) w.writeBytes(p.unknownHeaderTail);
    return w.toUint8Array();
  }
  if (version >= 140) w.writeBoolean(p.fastForwardTimeToDawn);

  if (version < 131) {
    if (p.unknownHeaderTail.length > 0) w.writeBytes(p.unknownHeaderTail);
    return w.toUint8Array();
  }
  w.writeBoolean(p.downedFishron);
  if (version >= 140) {
    w.writeBoolean(p.downedMartians);
    w.writeBoolean(p.downedAncientCultist);
    w.writeBoolean(p.downedMoonlord);
  }
  w.writeBoolean(p.downedHalloweenKing);
  w.writeBoolean(p.downedHalloweenTree);
  w.writeBoolean(p.downedChristmasIceQueen);

  if (version < 140) {
    if (p.unknownHeaderTail.length > 0) w.writeBytes(p.unknownHeaderTail);
    return w.toUint8Array();
  }
  w.writeBoolean(p.downedChristmasSantank);
  w.writeBoolean(p.downedChristmasTree);

  w.writeBoolean(p.downedTowerSolar);
  w.writeBoolean(p.downedTowerVortex);
  w.writeBoolean(p.downedTowerNebula);
  w.writeBoolean(p.downedTowerStardust);
  w.writeBoolean(p.towerActiveSolar);
  w.writeBoolean(p.towerActiveVortex);
  w.writeBoolean(p.towerActiveNebula);
  w.writeBoolean(p.towerActiveStardust);
  w.writeBoolean(p.lunarApocalypseIsUp);

  if (version >= 170) {
    w.writeBoolean(p.partyManual);
    w.writeBoolean(p.partyGenuine);
    w.writeInt32(p.partyCooldown);
    w.writeInt32(p.partyingNpcs.length);
    for (const id of p.partyingNpcs) {
      w.writeInt32(id);
    }
  }

  if (version >= 174) {
    w.writeBoolean(p.sandstormHappening);
    w.writeInt32(p.sandstormTimeLeft);
    w.writeFloat(p.sandstormSeverity);
    w.writeFloat(p.sandstormIntendedSeverity);
  }

  if (version >= 178) {
    w.writeBoolean(p.savedBartender);
    w.writeBoolean(p.downedDD2InvasionT1);
    w.writeBoolean(p.downedDD2InvasionT2);
    w.writeBoolean(p.downedDD2InvasionT3);
  }

  if (version > 194) w.writeUInt8(p.mushroomBg);
  if (version >= 215) w.writeUInt8(p.underworldBg);
  if (version >= 195) {
    w.writeUInt8(p.bgTree2);
    w.writeUInt8(p.bgTree3);
    w.writeUInt8(p.bgTree4);
  }
  if (version >= 204) w.writeBoolean(p.combatBookWasUsed);
  if (version >= 207) {
    w.writeInt32(toInt(p.lanternNightCooldown));
    w.writeBoolean(p.lanternNightGenuine);
    w.writeBoolean(p.lanternNightManual);
    w.writeBoolean(p.lanternNightNextNightIsGenuine);
  }
  if (version >= 211) {
    w.writeInt32(p.treeTopVariations.length);
    for (const v of p.treeTopVariations) {
      w.writeInt32(toInt(v));
    }
  }
  if (version >= 212) {
    w.writeBoolean(p.forceHalloweenForToday);
    w.writeBoolean(p.forceXMasForToday);
  }
  if (version >= 216) {
    w.writeInt32(toInt(p.savedOreTiersCopper));
    w.writeInt32(toInt(p.savedOreTiersIron));
    w.writeInt32(toInt(p.savedOreTiersSilver));
    w.writeInt32(toInt(p.savedOreTiersGold));
  }
  if (version >= 217) {
    w.writeBoolean(p.boughtCat);
    w.writeBoolean(p.boughtDog);
    w.writeBoolean(p.boughtBunny);
  }
  if (version >= 223) {
    w.writeBoolean(p.downedEmpressOfLight);
    w.writeBoolean(p.downedQueenSlime);
  }
  if (version >= 240) w.writeBoolean(p.downedDeerclops);
  if (version >= 250) w.writeBoolean(p.unlockedSlimeBlueSpawn);
  if (version >= 251) {
    w.writeBoolean(p.unlockedMerchantSpawn);
    w.writeBoolean(p.unlockedDemolitionistSpawn);
    w.writeBoolean(p.unlockedPartyGirlSpawn);
    w.writeBoolean(p.unlockedDyeTraderSpawn);
    w.writeBoolean(p.unlockedTruffleSpawn);
    w.writeBoolean(p.unlockedArmsDealerSpawn);
    w.writeBoolean(p.unlockedNurseSpawn);
    w.writeBoolean(p.unlockedPrincessSpawn);
  }
  if (version >= 259) w.writeBoolean(p.combatBookVolumeTwoWasUsed);
  if (version >= 260) w.writeBoolean(p.peddlersSatchelWasUsed);
  if (version >= 261) {
    w.writeBoolean(p.unlockedSlimeGreenSpawn);
    w.writeBoolean(p.unlockedSlimeOldSpawn);
    w.writeBoolean(p.unlockedSlimePurpleSpawn);
    w.writeBoolean(p.unlockedSlimeRainbowSpawn);
    w.writeBoolean(p.unlockedSlimeRedSpawn);
    w.writeBoolean(p.unlockedSlimeYellowSpawn);
    w.writeBoolean(p.unlockedSlimeCopperSpawn);
  }
  if (version >= 264) {
    w.writeBoolean(p.fastForwardTimeToDusk);
    w.writeUInt8(toInt(p.moondialCooldown, 0, 255));
  }
  if (version >= 287) {
    w.writeBoolean(p.forceHalloweenForever);
    w.writeBoolean(p.forceXMasForever);
  }
  if (version >= 288) w.writeBoolean(p.vampireSeed);
  if (version >= 296) w.writeBoolean(p.infectedSeed);
  if (version >= 291) {
    w.writeInt32(p.tempMeteorShowerCount);
    w.writeInt32(p.tempCoinRain);
  }
  if (version >= 297) {
    w.writeBoolean(p.teamBasedSpawnsSeed);
    w.writeUInt8(p.teamSpawns.length);
    for (const sp of p.teamSpawns) {
      w.writeInt16(sp.x);
      w.writeInt16(sp.y);
    }
  }
  if (version >= 304) w.writeBoolean(p.dualDungeonsSeed);
  if (version >= 323) {
    w.writeBoolean(p.moreLightningSeed);
    w.writeBoolean(p.noLightningSeed);
  }
  if (version >= 328) w.writeBoolean(p.noSpidersSeed);
  if (version >= 299 && version < 313) {
    w.writeUInt32(p.deprecatedManifestUint ?? 0);
  }
  if (version >= 299) {
    w.writeString(p.worldManifestData ?? "");
  }

  if (p.unknownHeaderTail.length > 0) {
    w.writeBytes(p.unknownHeaderTail);
  }

  return w.toUint8Array();
}

export function parseCreativePowersSection(
  sectionBytes: Uint8Array
): { ok: boolean; entries: WldCreativePowerEntry[] } {
  const r = new BinaryReader(sectionBytes);
  const entries: WldCreativePowerEntry[] = [];
  try {
    while (!r.isEOF()) {
      const hasNext = r.readBoolean();
      if (!hasNext) {
        return { ok: r.pos === sectionBytes.length, entries };
      }
      const id = r.readUInt16();
      if (
        id === CREATIVE_POWER_IDS.time_setspeed ||
        id === CREATIVE_POWER_IDS.setdifficulty ||
        id === CREATIVE_POWER_IDS.setspawnrate
      ) {
        entries.push({ id, kind: "float", value: r.readFloat() });
      } else if (
        id === CREATIVE_POWER_IDS.time_setfrozen ||
        id === CREATIVE_POWER_IDS.godmode ||
        id === CREATIVE_POWER_IDS.rain_setfrozen ||
        id === CREATIVE_POWER_IDS.wind_setfrozen ||
        id === CREATIVE_POWER_IDS.increaseplacementrange ||
        id === CREATIVE_POWER_IDS.biomespread_setfrozen
      ) {
        entries.push({ id, kind: "bool", value: r.readBoolean() });
      } else {
        return { ok: false, entries: [] };
      }
    }
  } catch {
    return { ok: false, entries: [] };
  }
  return { ok: false, entries: [] };
}

export function serializeCreativePowersSection(entries: WldCreativePowerEntry[]): Uint8Array {
  const w = new BinaryWriter();
  for (const item of entries) {
    w.writeBoolean(true);
    w.writeUInt16(item.id);
    if (item.kind === "float") {
      const num = typeof item.value === "number" ? item.value : 0;
      w.writeFloat(toFloat(num));
    } else {
      w.writeBoolean(Boolean(item.value));
    }
  }
  w.writeBoolean(false);
  return w.toUint8Array();
}

export function serializeSectionHeaderBytes(
  version: number,
  edition: EditionType,
  fileType: number,
  revision: number,
  rawFlags: bigint,
  isFavorite: boolean,
  sectionPointers: number[],
  rawTileFrameImportant: Uint8Array
): Uint8Array {
  const w = new BinaryWriter();
  w.writeInt32(version);
  w.writeBytes(edition === "xindong" ? SIG_CHINA_BYTES : SIG_GLOBAL_BYTES);
  w.writeUInt8(fileType);
  w.writeUInt32(revision);
  const nextFlags = isFavorite ? rawFlags | 1n : rawFlags & ~1n;
  w.writeUInt64(nextFlags);
  w.writeInt16(sectionPointers.length);
  for (const ptr of sectionPointers) {
    w.writeInt32(ptr);
  }
  w.writeBytes(rawTileFrameImportant);
  return w.toUint8Array();
}

export function serializeFooterBytes(worldName: string, worldId: number): Uint8Array {
  const w = new BinaryWriter();
  w.writeBoolean(true);
  w.writeString(worldName);
  w.writeInt32(worldId);
  return w.toUint8Array();
}

/**
 * 解析 .wld 地图文件头部与基础世界元数据（仅需文件前 64KB 切片）
 */
export function parseWldHeader(
  bytes: Uint8Array,
  fileName: string,
  fileSize: number
): WldHeaderInfo {
  if (bytes.length < 16) {
    throw new AppError("FILE_FORMAT", "[TF_ERR:CORE_WLD_TOO_SMALL]", {
      context: { fileName, fileSize, headerBytes: bytes.length },
    });
  }

  let magicOffset = -1;
  let edition: EditionType | "unknown" = "unknown";
  let rawMagic = "";

  if (matchSequenceAt(bytes, SIG_GLOBAL_BYTES, 4)) {
    magicOffset = 4;
    edition = "relogic";
    rawMagic = "relogic";
  } else if (matchSequenceAt(bytes, SIG_CHINA_BYTES, 4)) {
    magicOffset = 4;
    edition = "xindong";
    rawMagic = "xindong";
  } else {
    const glIdx = indexOfSequence(bytes, SIG_GLOBAL_BYTES, 64);
    const chIdx = indexOfSequence(bytes, SIG_CHINA_BYTES, 64);
    if (glIdx >= 0 && (chIdx < 0 || glIdx < chIdx)) {
      magicOffset = glIdx;
      edition = "relogic";
      rawMagic = "relogic";
    } else if (chIdx >= 0) {
      magicOffset = chIdx;
      edition = "xindong";
      rawMagic = "xindong";
    }
  }

  if (magicOffset < 0) {
    throw new AppError("FILE_FORMAT", "[TF_ERR:CORE_WLD_NO_MAGIC_TITLE]", {
      suggestion: "[TF_ERR:CORE_WLD_NO_MAGIC_SUGGESTION]",
      context: { fileName, fileSize },
    });
  }

  const reader = new BinaryReader(bytes);
  const version = magicOffset === 4 ? reader.readInt32() : 0;
  const fileType = magicOffset + 7 < bytes.length ? bytes[magicOffset + 7] : 0;

  if (fileType === 3) {
    throw new AppError("FILE_FORMAT", "[TF_ERR:CORE_WLD_IS_PLR_TITLE]", {
      suggestion: "[TF_ERR:CORE_WLD_IS_PLR_SUGGESTION]",
      context: { fileName, fileSize, rawMagic, fileType },
    });
  }

  let revision = 0;
  let isFavorite = false;
  let sectionCount = 0;
  let worldName: string | null = null;
  let seed: string | null = null;
  let worldId: number | null = null;
  let maxTilesX: number | null = null;
  let maxTilesY: number | null = null;
  let gameMode: number | null = null;
  let worldFlags: Partial<WldHeaderInfo> = {};

  if (magicOffset === 4 && bytes.length >= 26) {
    reader.pos = 12;
    revision = reader.readUInt32();
    const flags = reader.readUInt64();
    isFavorite = (flags & 1n) !== 0n;
    sectionCount = reader.readInt16();

    try {
      if (sectionCount >= 1 && sectionCount <= 64 && 26 + sectionCount * 4 <= bytes.length) {
        reader.pos = 26;
        const headerSectionOffset = reader.readInt32();
        const section1Offset = sectionCount >= 2 ? reader.readInt32() : 0;
        if (headerSectionOffset > 0 && headerSectionOffset < bytes.length) {
          reader.pos = headerSectionOffset;
          worldName = reader.readString();
          if (version >= 179) {
            seed = version === 179 ? String(reader.readInt32()) : reader.readString();
            reader.readUInt64(); // generatorVersion
          }
          if (version >= 181) {
            reader.readBytes(16); // UUID
          }
          worldId = reader.readInt32();
          reader.readInt32();
          reader.readInt32();
          reader.readInt32();
          reader.readInt32();
          maxTilesY = reader.readInt32();
          maxTilesX = reader.readInt32();

          if (version >= 209) {
            gameMode = reader.readInt32();
          } else if (version === 208) {
            gameMode = reader.readBoolean() ? 2 : 0;
          } else if (version >= 112) {
            gameMode = reader.readBoolean() ? 1 : 0;
          }

          if (section1Offset > headerSectionOffset && section1Offset <= bytes.length) {
            try {
              const p = parseHeaderFlagsSection(
                bytes.subarray(headerSectionOffset, section1Offset),
                version
              );
              worldFlags = {
                isCrimson: p.isCrimson,
                hardMode: p.hardMode,
                drunkWorld: p.drunkWorld,
                getGoodWorld: p.getGoodWorld,
                tenthAnniversaryWorld: p.tenthAnniversaryWorld,
                dontStarveWorld: p.dontStarveWorld,
                notTheBeesWorld: p.notTheBeesWorld,
                remixWorld: p.remixWorld,
                noTrapsWorld: p.noTrapsWorld,
                zenithWorld: p.zenithWorld,
              };
            } catch {
              // 头部部分字段缺失时保留已解析的基础信息
            }
          }
        }
      }
    } catch {
      // 非常规或未来版本头字段变化时不阻断签名互转
    }
  }

  return {
    fileName,
    fileSize,
    version,
    edition,
    magicOffset,
    rawMagic,
    fileType,
    revision,
    isFavorite,
    sectionCount,
    worldName,
    seed,
    worldId,
    maxTilesX,
    maxTilesY,
    sizeKind: getWorldSizeKind(maxTilesX, maxTilesY),
    gameMode,
    ...worldFlags,
  };
}
