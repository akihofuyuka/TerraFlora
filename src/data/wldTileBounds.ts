/**
 * Terraria 1.4.6.1 官方国际服标准家具/容器/画作/装饰物图格的贴图像素尺寸上限 [width, height]
 * 用途：将心动国服存档（xindong）转为国际服（relogic）时，识别并清理复用原版 TileID、
 * 但 frameX / frameY 超出国际服贴图范围的国服专属家具样式（例如快餐吧台、传说法师八音盒/梳妆台、联动画等）。
 * 注意：仅收录在原版地图上严格落在贴图网格范围内的家具类 TileID（排除矿车轨道、堆叠小装饰等特殊编码图格）。
 */
export const VANILLA_1461_TILE_FRAME_BOUNDS: Readonly<Record<number, readonly [number, number]>> = {
  14: [1928, 74],   // Tables 桌子
  15: [72, 2038],   // Chairs 椅子
  18: [2048, 40],   // WorkBenches 工作台
  21: [2000, 114],  // Containers 宝箱
  33: [36, 1412],   // Candles 蜡烛
  34: [214, 2000],  // Chandeliers 吊灯
  35: [72, 324],    // Candelabras 烛台
  42: [70, 2016],   // HangingLanterns 吊灯笼
  49: [36, 22],     // WaterCandle 水蜡烛
  79: [288, 2016],  // Beds 床
  88: [1996, 72],   // Dressers 梳妆台
  89: [1996, 72],   // Benches 长椅
  90: [286, 2048],  // Bathtubs 浴缸
  93: [70, 2048],   // Lamps 落地灯
  100: [142, 2016], // Candela / LampPosts / Campfires
  101: [1996, 142], // Bookcases 书架
  102: [52, 70],    // Throne 宝座
  104: [2016, 180], // GrandfatherClocks 落地大摆钟
  105: [1980, 272], // Statues 雕像
  139: [144, 2016], // MusicBoxes 八音盒
  172: [72, 2014],  // Sinks 水槽
  240: [1944, 162], // Painting3X3
  242: [324, 1944], // Painting6X4
  245: [1152, 54],  // Painting2X3
  246: [54, 1332],  // Painting3X2
  354: [54, 432],   // BewitchingTable / Bowl
  467: [1368, 114], // Containers2 宝箱 2
  469: [1728, 38],  // Tables2 桌子 2
  470: [288, 52],   // DisplayDoll 人体模型
  475: [108, 72],   // HatRack 帽架
  497: [72, 2038],  // Toilets 马桶/椅子扩展
  597: [594, 72],   // TeleportationPylon 晶塔
};
