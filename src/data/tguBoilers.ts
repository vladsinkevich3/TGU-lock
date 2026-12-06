/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Нормативные и конструктивные таблицы котлоагрегатов и экономайзеров
 * по методическому пособию БНТУ:
 * Н. Б. Карницкий, Б. М. Руденков, В. А. Чиж «Теплогенерирующие установки» (Минск, БНТУ, 2005).
 */

import type { TguFuelCategory } from './tguFuels';

export type TguBoilerSeries = 'DKVR' | 'E_GM' | 'KE' | 'DE' | 'KV';
export type TguBoilerType = 'steam' | 'hot_water';

export interface TguBoilerSpec {
  id: string;
  name: string;
  series: TguBoilerSeries;
  type: TguBoilerType;
  /** Номинальная паропроизводительность D_н, т/ч (для паровых) или теплопроизводительность Q_н, МВт (для водогрейных) */
  nominalCapacity: number;
  capacityUnit: 'т/ч' | 'МВт';
  /** Рабочее избыточное/абсолютное давление пара, МПа (или воды для КВ) */
  pressureMPa: number;
  /** Температура перегретого / насыщенного пара (или прямой воды для КВ), °C */
  outletTempC: number;
  /** Температура питательной (или обратной сетевой) воды, °C */
  feedWaterTempC: number;
  /** Объём топки V_т, м³ */
  furnaceVolumeM3: number;
  /** Площадь стен топки F_ст, м² */
  furnaceWallsAreaM2: number;
  /** Лучевоспринимающая поверхность топки H_л, м² */
  radiantSurfaceM2: number;
  /** Площадь колосниковой решётки R, м² (для слоевых топок; 0 — камерное/газомазутное сжигание) */
  grateAreaM2: number;
  /** Эффективная толщина излучающего слоя в топке s = 3.6·V_т / F_ст, м */
  effectiveLayerM: number;
  /** Поверхность нагрева I конвективного пучка (или первой конвективной части), м² */
  convectiveBundle1M2: number;
  /** Поверхность нагрева II конвективного пучка (или второй конвективной части), м² */
  convectiveBundle2M2: number;
  /** Поверхность нагрева пароперегревателя H_пе, м² (0 — без перегревателя) */
  superheaterM2: number;
  /** Допустимые виды топлива */
  allowedFuels: TguFuelCategory[];
  /** Наличие встроенного воздухоподогревателя или газомазутной компоновки */
  hasAirPreheater?: boolean;
  /** Диаметр труб конвективного пучка d, м */
  tubeDiameterM: number;
  /** Поперечный шаг труб S1/d и продольный S2/d (для расчёта теплоотдачи конвекцией) */
  pitchS1d: number;
  pitchS2d: number;
  /** Живое сечение для прохода газов в I и II пучках, м² */
  gasCrossSection1M2: number;
  gasCrossSection2M2: number;
  notes?: string;
}

/** Таблица 4: Присосы воздуха в газоходах котлоагрегатов Δα */
export const TABLE_4_AIR_LEAKS = {
  furnaceStokerChain: 0.10, // Топки со слоевыми механическими решётками
  furnaceStokerFixed: 0.15, // Топки со слоевыми полумеханическими/ручными решётками
  furnaceChamberSolid: 0.08, // Камерные топки для твёрдого топлива
  furnaceGasMazutTight: 0.05, // Камерные топки газомазутные газоплотные / ДКВР / ДЕ
  bundle1: 0.05, // Первый конвективный пучок
  bundle2: 0.10, // Второй конвективный пучок
  superheater: 0.03, // Пароперегреватель
  economizerCastCased: 0.10, // Чугунный ребристый экономайзер ВТИ в металлической обшивке
  economizerCastUncased: 0.20, // Чугунный ребристый экономайзер без обшивки (в обмуровке)
  economizerSteel: 0.05, // Стальной змеевиковый экономайзер
  airPreheaterTubular: 0.06, // Трубчатый воздухоподогреватель
} as const;

export interface StokerFurnacePreset {
  id: string;
  label: string;
  fuelMatch: 'bituminous' | 'brown' | 'anthracite_lean' | 'gas_mazut';
  /** Избыток воздуха на выходе из топки α_т'' */
  alphaFurnace: number;
  /** Доля уноса золы a_ун */
  ashCarryoverRatio: number;
  /** Доля шлака a_шл */
  slagRatio: number;
  /** Потери от химической неполноты сгорания q_3, % */
  q3Percent: number;
  /** Потери от механической неполноты сгорания q_4, % */
  q4Percent: number;
  /** Параметр M в формуле расчёта топки (ф. 3.6) */
  furnaceParamM: number;
  /** Средний коэффициент тепловой эффективности экранов топки Ψ_ср */
  wallEffectivenessPsi: number;
}

/** Таблица 5 и Таблица 16: Характеристики топочных устройств */
export const FURNACE_CHARACTERISTICS: Record<
  StokerFurnacePreset['fuelMatch'],
  StokerFurnacePreset
> = {
  gas_mazut: {
    id: 'gas_mazut',
    label: 'Газомазутная топка (ГМГ / ГМ / ГП)',
    fuelMatch: 'gas_mazut',
    alphaFurnace: 1.10,
    ashCarryoverRatio: 0,
    slagRatio: 0,
    q3Percent: 0,
    q4Percent: 0,
    furnaceParamM: 0.52,
    wallEffectivenessPsi: 0.55,
  },
  bituminous: {
    id: 'bituminous',
    label: 'Слоевая топка (ТЛЗМ / ПМЗ) для каменных углей Д, Г',
    fuelMatch: 'bituminous',
    alphaFurnace: 1.30,
    ashCarryoverRatio: 0.25,
    slagRatio: 0.75,
    q3Percent: 0.5,
    q4Percent: 5.5,
    furnaceParamM: 0.56,
    wallEffectivenessPsi: 0.50,
  },
  brown: {
    id: 'brown',
    label: 'Слоевая / факельно-слоевая топка для бурых углей Б',
    fuelMatch: 'brown',
    alphaFurnace: 1.35,
    ashCarryoverRatio: 0.30,
    slagRatio: 0.70,
    q3Percent: 0.8,
    q4Percent: 4.5,
    furnaceParamM: 0.55,
    wallEffectivenessPsi: 0.48,
  },
  anthracite_lean: {
    id: 'anthracite_lean',
    label: 'Слоевая топка для тощих углей и СС (Т, ПА, СС)',
    fuelMatch: 'anthracite_lean',
    alphaFurnace: 1.30,
    ashCarryoverRatio: 0.30,
    slagRatio: 0.70,
    q3Percent: 0.5,
    q4Percent: 8.5,
    furnaceParamM: 0.54,
    wallEffectivenessPsi: 0.48,
  },
};

/** Таблица 9: Рекомендуемые температуры уходящих газов и горячего воздуха */
export const TABLE_9_RECOMMENDED_TEMPS: Record<
  TguFuelCategory,
  { tuxMinC: number; tuxMaxC: number; tuxDefaultC: number; tgvDefaultC: number; feedWaterBoilerDefaultC: number }
> = {
  gas: { tuxMinC: 120, tuxMaxC: 145, tuxDefaultC: 135, tgvDefaultC: 30, feedWaterBoilerDefaultC: 100 },
  mazut: { tuxMinC: 150, tuxMaxC: 175, tuxDefaultC: 160, tgvDefaultC: 30, feedWaterBoilerDefaultC: 100 },
  coal: { tuxMinC: 140, tuxMaxC: 170, tuxDefaultC: 155, tgvDefaultC: 30, feedWaterBoilerDefaultC: 100 },
};

/** Таблица 10: Потери теплоты от наружного охлаждения q_5, % от паропроизводительности D_н, т/ч */
export const TABLE_10_Q5_POINTS: ReadonlyArray<{ D_th: number; q5: number }> = [
  { D_th: 2.0, q5: 3.3 },
  { D_th: 2.5, q5: 3.0 },
  { D_th: 4.0, q5: 2.4 },
  { D_th: 6.5, q5: 1.95 },
  { D_th: 10.0, q5: 1.5 },
  { D_th: 16.0, q5: 1.2 },
  { D_th: 20.0, q5: 1.1 },
  { D_th: 25.0, q5: 0.95 },
  { D_th: 35.0, q5: 0.85 },
  { D_th: 50.0, q5: 0.70 },
  { D_th: 75.0, q5: 0.60 },
  { D_th: 100.0, q5: 0.52 },
  { D_th: 160.0, q5: 0.45 },
  { D_th: 220.0, q5: 0.38 },
  { D_th: 300.0, q5: 0.32 },
];

export function interpolateQ5(capacitySteamEquivalentTh: number): number {
  const pts = TABLE_10_Q5_POINTS;
  if (capacitySteamEquivalentTh <= pts[0].D_th) return pts[0].q5;
  for (let i = 1; i < pts.length; i++) {
    if (capacitySteamEquivalentTh <= pts[i].D_th) {
      const p0 = pts[i - 1];
      const p1 = pts[i];
      return p0.q5 + ((p1.q5 - p0.q5) * (capacitySteamEquivalentTh - p0.D_th)) / (p1.D_th - p0.D_th);
    }
  }
  return pts[pts.length - 1].q5;
}

/**
 * Таблицы 11–15 методички БНТУ: Основные характеристики паровых и водогрейных котлов
 */
export const TGU_BOILERS_CATALOG: TguBoilerSpec[] = [
  // Таблица 11 — Котлы ДКВР
  {
    id: 'dkvr-2.5-13',
    name: 'ДКВР-2,5-13',
    series: 'DKVR',
    type: 'steam',
    nominalCapacity: 2.5,
    capacityUnit: 'т/ч',
    pressureMPa: 1.38,
    outletTempC: 194,
    feedWaterTempC: 100,
    furnaceVolumeM3: 10.6,
    furnaceWallsAreaM2: 33.4,
    radiantSurfaceM2: 19.6,
    grateAreaM2: 2.5,
    effectiveLayerM: 1.14,
    convectiveBundle1M2: 43.2,
    convectiveBundle2M2: 22.8,
    superheaterM2: 0,
    allowedFuels: ['coal', 'mazut', 'gas'],
    tubeDiameterM: 0.051,
    pitchS1d: 2.35,
    pitchS2d: 1.96,
    gasCrossSection1M2: 0.85,
    gasCrossSection2M2: 0.62,
  },
  {
    id: 'dkvr-4-13',
    name: 'ДКВР-4-13',
    series: 'DKVR',
    type: 'steam',
    nominalCapacity: 4.0,
    capacityUnit: 'т/ч',
    pressureMPa: 1.38,
    outletTempC: 194,
    feedWaterTempC: 100,
    furnaceVolumeM3: 15.2,
    furnaceWallsAreaM2: 41.8,
    radiantSurfaceM2: 25.0,
    grateAreaM2: 3.4,
    effectiveLayerM: 1.31,
    convectiveBundle1M2: 67.5,
    convectiveBundle2M2: 34.0,
    superheaterM2: 0,
    allowedFuels: ['coal', 'mazut', 'gas'],
    tubeDiameterM: 0.051,
    pitchS1d: 2.35,
    pitchS2d: 1.96,
    gasCrossSection1M2: 1.18,
    gasCrossSection2M2: 0.82,
  },
  {
    id: 'dkvr-4-13-250',
    name: 'ДКВР-4-13-250',
    series: 'DKVR',
    type: 'steam',
    nominalCapacity: 4.0,
    capacityUnit: 'т/ч',
    pressureMPa: 1.38,
    outletTempC: 250,
    feedWaterTempC: 100,
    furnaceVolumeM3: 15.2,
    furnaceWallsAreaM2: 41.8,
    radiantSurfaceM2: 25.0,
    grateAreaM2: 3.4,
    effectiveLayerM: 1.31,
    convectiveBundle1M2: 51.0,
    convectiveBundle2M2: 34.0,
    superheaterM2: 23.0,
    allowedFuels: ['coal', 'mazut', 'gas'],
    tubeDiameterM: 0.051,
    pitchS1d: 2.35,
    pitchS2d: 1.96,
    gasCrossSection1M2: 1.18,
    gasCrossSection2M2: 0.82,
  },
  {
    id: 'dkvr-6.5-13',
    name: 'ДКВР-6,5-13',
    series: 'DKVR',
    type: 'steam',
    nominalCapacity: 6.5,
    capacityUnit: 'т/ч',
    pressureMPa: 1.38,
    outletTempC: 194,
    feedWaterTempC: 100,
    furnaceVolumeM3: 24.4,
    furnaceWallsAreaM2: 56.2,
    radiantSurfaceM2: 34.4,
    grateAreaM2: 5.0,
    effectiveLayerM: 1.56,
    convectiveBundle1M2: 101.0,
    convectiveBundle2M2: 52.0,
    superheaterM2: 0,
    allowedFuels: ['coal', 'mazut', 'gas'],
    tubeDiameterM: 0.051,
    pitchS1d: 2.35,
    pitchS2d: 1.96,
    gasCrossSection1M2: 1.72,
    gasCrossSection2M2: 1.18,
  },
  {
    id: 'dkvr-6.5-13-250',
    name: 'ДКВР-6,5-13-250',
    series: 'DKVR',
    type: 'steam',
    nominalCapacity: 6.5,
    capacityUnit: 'т/ч',
    pressureMPa: 1.38,
    outletTempC: 250,
    feedWaterTempC: 100,
    furnaceVolumeM3: 24.4,
    furnaceWallsAreaM2: 56.2,
    radiantSurfaceM2: 34.4,
    grateAreaM2: 5.0,
    effectiveLayerM: 1.56,
    convectiveBundle1M2: 75.5,
    convectiveBundle2M2: 52.0,
    superheaterM2: 34.0,
    allowedFuels: ['coal', 'mazut', 'gas'],
    tubeDiameterM: 0.051,
    pitchS1d: 2.35,
    pitchS2d: 1.96,
    gasCrossSection1M2: 1.72,
    gasCrossSection2M2: 1.18,
  },
  {
    id: 'dkvr-10-13',
    name: 'ДКВР-10-13',
    series: 'DKVR',
    type: 'steam',
    nominalCapacity: 10.0,
    capacityUnit: 'т/ч',
    pressureMPa: 1.38,
    outletTempC: 194,
    feedWaterTempC: 100,
    furnaceVolumeM3: 37.5,
    furnaceWallsAreaM2: 73.8,
    radiantSurfaceM2: 47.0,
    grateAreaM2: 7.4,
    effectiveLayerM: 1.83,
    convectiveBundle1M2: 138.0,
    convectiveBundle2M2: 71.0,
    superheaterM2: 0,
    allowedFuels: ['coal', 'mazut', 'gas'],
    tubeDiameterM: 0.051,
    pitchS1d: 2.35,
    pitchS2d: 1.96,
    gasCrossSection1M2: 2.38,
    gasCrossSection2M2: 1.64,
    notes: 'Эталонный котёл расчёта ТГУ (в т.ч. вариант 31 Саратов — Москва)',
  },
  {
    id: 'dkvr-10-13-250',
    name: 'ДКВР-10-13-250',
    series: 'DKVR',
    type: 'steam',
    nominalCapacity: 10.0,
    capacityUnit: 'т/ч',
    pressureMPa: 1.38,
    outletTempC: 250,
    feedWaterTempC: 100,
    furnaceVolumeM3: 37.5,
    furnaceWallsAreaM2: 73.8,
    radiantSurfaceM2: 47.0,
    grateAreaM2: 7.4,
    effectiveLayerM: 1.83,
    convectiveBundle1M2: 103.0,
    convectiveBundle2M2: 71.0,
    superheaterM2: 49.0,
    allowedFuels: ['coal', 'mazut', 'gas'],
    tubeDiameterM: 0.051,
    pitchS1d: 2.35,
    pitchS2d: 1.96,
    gasCrossSection1M2: 2.38,
    gasCrossSection2M2: 1.64,
  },
  {
    id: 'dkvr-10-23-370',
    name: 'ДКВР-10-23-370',
    series: 'DKVR',
    type: 'steam',
    nominalCapacity: 10.0,
    capacityUnit: 'т/ч',
    pressureMPa: 2.36,
    outletTempC: 370,
    feedWaterTempC: 100,
    furnaceVolumeM3: 37.5,
    furnaceWallsAreaM2: 73.8,
    radiantSurfaceM2: 47.0,
    grateAreaM2: 7.4,
    effectiveLayerM: 1.83,
    convectiveBundle1M2: 88.0,
    convectiveBundle2M2: 71.0,
    superheaterM2: 76.0,
    allowedFuels: ['coal', 'mazut', 'gas'],
    tubeDiameterM: 0.051,
    pitchS1d: 2.35,
    pitchS2d: 1.96,
    gasCrossSection1M2: 2.38,
    gasCrossSection2M2: 1.64,
  },

  // Таблица 12 — Котлы Е, ГМ, БГМ
  {
    id: 'e-10-14-gm',
    name: 'Е-10-14 ГМ',
    series: 'E_GM',
    type: 'steam',
    nominalCapacity: 10.0,
    capacityUnit: 'т/ч',
    pressureMPa: 1.40,
    outletTempC: 194,
    feedWaterTempC: 100,
    furnaceVolumeM3: 27.6,
    furnaceWallsAreaM2: 60.4,
    radiantSurfaceM2: 43.5,
    grateAreaM2: 0,
    effectiveLayerM: 1.65,
    convectiveBundle1M2: 112.0,
    convectiveBundle2M2: 64.0,
    superheaterM2: 0,
    allowedFuels: ['mazut', 'gas'],
    tubeDiameterM: 0.051,
    pitchS1d: 2.15,
    pitchS2d: 1.85,
    gasCrossSection1M2: 2.05,
    gasCrossSection2M2: 1.48,
  },
  {
    id: 'e-25-14-gm',
    name: 'Е-25-14 ГМ',
    series: 'E_GM',
    type: 'steam',
    nominalCapacity: 25.0,
    capacityUnit: 'т/ч',
    pressureMPa: 1.40,
    outletTempC: 194,
    feedWaterTempC: 100,
    furnaceVolumeM3: 68.5,
    furnaceWallsAreaM2: 112.0,
    radiantSurfaceM2: 88.0,
    grateAreaM2: 0,
    effectiveLayerM: 2.20,
    convectiveBundle1M2: 235.0,
    convectiveBundle2M2: 138.0,
    superheaterM2: 0,
    allowedFuels: ['mazut', 'gas'],
    tubeDiameterM: 0.051,
    pitchS1d: 2.15,
    pitchS2d: 1.85,
    gasCrossSection1M2: 3.95,
    gasCrossSection2M2: 2.85,
  },
  {
    id: 'gm-50-14',
    name: 'ГМ-50-14',
    series: 'E_GM',
    type: 'steam',
    nominalCapacity: 50.0,
    capacityUnit: 'т/ч',
    pressureMPa: 1.40,
    outletTempC: 194,
    feedWaterTempC: 105,
    furnaceVolumeM3: 142.0,
    furnaceWallsAreaM2: 186.0,
    radiantSurfaceM2: 152.0,
    grateAreaM2: 0,
    effectiveLayerM: 2.75,
    convectiveBundle1M2: 410.0,
    convectiveBundle2M2: 225.0,
    superheaterM2: 0,
    allowedFuels: ['mazut', 'gas'],
    hasAirPreheater: true,
    tubeDiameterM: 0.051,
    pitchS1d: 2.20,
    pitchS2d: 1.90,
    gasCrossSection1M2: 6.40,
    gasCrossSection2M2: 4.65,
  },

  // Таблица 13 — Котлы КЕ (для слоевого сжигания твёрдого топлива)
  {
    id: 'ke-4-14',
    name: 'КЕ-4-14',
    series: 'KE',
    type: 'steam',
    nominalCapacity: 4.0,
    capacityUnit: 'т/ч',
    pressureMPa: 1.40,
    outletTempC: 194,
    feedWaterTempC: 100,
    furnaceVolumeM3: 16.5,
    furnaceWallsAreaM2: 44.0,
    radiantSurfaceM2: 29.0,
    grateAreaM2: 3.5,
    effectiveLayerM: 1.35,
    convectiveBundle1M2: 64.0,
    convectiveBundle2M2: 36.0,
    superheaterM2: 0,
    allowedFuels: ['coal'],
    tubeDiameterM: 0.051,
    pitchS1d: 2.30,
    pitchS2d: 1.95,
    gasCrossSection1M2: 1.24,
    gasCrossSection2M2: 0.88,
  },
  {
    id: 'ke-6.5-14',
    name: 'КЕ-6,5-14',
    series: 'KE',
    type: 'steam',
    nominalCapacity: 6.5,
    capacityUnit: 'т/ч',
    pressureMPa: 1.40,
    outletTempC: 194,
    feedWaterTempC: 100,
    furnaceVolumeM3: 25.8,
    furnaceWallsAreaM2: 59.0,
    radiantSurfaceM2: 39.5,
    grateAreaM2: 5.2,
    effectiveLayerM: 1.57,
    convectiveBundle1M2: 96.0,
    convectiveBundle2M2: 54.0,
    superheaterM2: 0,
    allowedFuels: ['coal'],
    tubeDiameterM: 0.051,
    pitchS1d: 2.30,
    pitchS2d: 1.95,
    gasCrossSection1M2: 1.78,
    gasCrossSection2M2: 1.26,
  },
  {
    id: 'ke-10-14',
    name: 'КЕ-10-14',
    series: 'KE',
    type: 'steam',
    nominalCapacity: 10.0,
    capacityUnit: 'т/ч',
    pressureMPa: 1.40,
    outletTempC: 194,
    feedWaterTempC: 100,
    furnaceVolumeM3: 39.2,
    furnaceWallsAreaM2: 76.8,
    radiantSurfaceM2: 53.0,
    grateAreaM2: 7.5,
    effectiveLayerM: 1.84,
    convectiveBundle1M2: 132.0,
    convectiveBundle2M2: 74.0,
    superheaterM2: 0,
    allowedFuels: ['coal'],
    tubeDiameterM: 0.051,
    pitchS1d: 2.30,
    pitchS2d: 1.95,
    gasCrossSection1M2: 2.45,
    gasCrossSection2M2: 1.72,
  },

  // Таблица 14 — Котлы ДЕ (газомазутные двухбарабанные)
  {
    id: 'de-4-14-gm',
    name: 'ДЕ-4-14 ГМ',
    series: 'DE',
    type: 'steam',
    nominalCapacity: 4.0,
    capacityUnit: 'т/ч',
    pressureMPa: 1.40,
    outletTempC: 194,
    feedWaterTempC: 100,
    furnaceVolumeM3: 11.4,
    furnaceWallsAreaM2: 34.2,
    radiantSurfaceM2: 26.8,
    grateAreaM2: 0,
    effectiveLayerM: 1.20,
    convectiveBundle1M2: 58.0,
    convectiveBundle2M2: 38.0,
    superheaterM2: 0,
    allowedFuels: ['mazut', 'gas'],
    tubeDiameterM: 0.051,
    pitchS1d: 2.15,
    pitchS2d: 1.85,
    gasCrossSection1M2: 1.15,
    gasCrossSection2M2: 0.85,
  },
  {
    id: 'de-6.5-14-gm',
    name: 'ДЕ-6,5-14 ГМ',
    series: 'DE',
    type: 'steam',
    nominalCapacity: 6.5,
    capacityUnit: 'т/ч',
    pressureMPa: 1.40,
    outletTempC: 194,
    feedWaterTempC: 100,
    furnaceVolumeM3: 18.2,
    furnaceWallsAreaM2: 47.6,
    radiantSurfaceM2: 38.0,
    grateAreaM2: 0,
    effectiveLayerM: 1.38,
    convectiveBundle1M2: 88.0,
    convectiveBundle2M2: 56.0,
    superheaterM2: 0,
    allowedFuels: ['mazut', 'gas'],
    tubeDiameterM: 0.051,
    pitchS1d: 2.15,
    pitchS2d: 1.85,
    gasCrossSection1M2: 1.68,
    gasCrossSection2M2: 1.22,
  },
  {
    id: 'de-10-14-gm',
    name: 'ДЕ-10-14 ГМ',
    series: 'DE',
    type: 'steam',
    nominalCapacity: 10.0,
    capacityUnit: 'т/ч',
    pressureMPa: 1.40,
    outletTempC: 194,
    feedWaterTempC: 100,
    furnaceVolumeM3: 26.8,
    furnaceWallsAreaM2: 61.5,
    radiantSurfaceM2: 49.0,
    grateAreaM2: 0,
    effectiveLayerM: 1.57,
    convectiveBundle1M2: 126.0,
    convectiveBundle2M2: 78.0,
    superheaterM2: 0,
    allowedFuels: ['mazut', 'gas'],
    tubeDiameterM: 0.051,
    pitchS1d: 2.15,
    pitchS2d: 1.85,
    gasCrossSection1M2: 2.25,
    gasCrossSection2M2: 1.62,
  },
  {
    id: 'de-16-14-gm',
    name: 'ДЕ-16-14 ГМ',
    series: 'DE',
    type: 'steam',
    nominalCapacity: 16.0,
    capacityUnit: 'т/ч',
    pressureMPa: 1.40,
    outletTempC: 194,
    feedWaterTempC: 100,
    furnaceVolumeM3: 42.5,
    furnaceWallsAreaM2: 84.0,
    radiantSurfaceM2: 67.5,
    grateAreaM2: 0,
    effectiveLayerM: 1.82,
    convectiveBundle1M2: 185.0,
    convectiveBundle2M2: 112.0,
    superheaterM2: 0,
    allowedFuels: ['mazut', 'gas'],
    tubeDiameterM: 0.051,
    pitchS1d: 2.15,
    pitchS2d: 1.85,
    gasCrossSection1M2: 3.15,
    gasCrossSection2M2: 2.25,
  },
  {
    id: 'de-25-14-gm',
    name: 'ДЕ-25-14 ГМ',
    series: 'DE',
    type: 'steam',
    nominalCapacity: 25.0,
    capacityUnit: 'т/ч',
    pressureMPa: 1.40,
    outletTempC: 194,
    feedWaterTempC: 100,
    furnaceVolumeM3: 64.0,
    furnaceWallsAreaM2: 110.0,
    radiantSurfaceM2: 88.0,
    grateAreaM2: 0,
    effectiveLayerM: 2.09,
    convectiveBundle1M2: 260.0,
    convectiveBundle2M2: 158.0,
    superheaterM2: 0,
    allowedFuels: ['mazut', 'gas'],
    tubeDiameterM: 0.051,
    pitchS1d: 2.15,
    pitchS2d: 1.85,
    gasCrossSection1M2: 4.25,
    gasCrossSection2M2: 3.05,
  },

  // Таблица 15 — Водогрейные котлы КВ-ТС и КВ-ГМ
  {
    id: 'kv-gm-10',
    name: 'КВ-ГМ-10',
    series: 'KV',
    type: 'hot_water',
    nominalCapacity: 11.63,
    capacityUnit: 'МВт',
    pressureMPa: 1.60,
    outletTempC: 150,
    feedWaterTempC: 70,
    furnaceVolumeM3: 24.5,
    furnaceWallsAreaM2: 54.0,
    radiantSurfaceM2: 42.0,
    grateAreaM2: 0,
    effectiveLayerM: 1.63,
    convectiveBundle1M2: 118.0,
    convectiveBundle2M2: 72.0,
    superheaterM2: 0,
    allowedFuels: ['mazut', 'gas'],
    tubeDiameterM: 0.028,
    pitchS1d: 2.28,
    pitchS2d: 1.78,
    gasCrossSection1M2: 1.90,
    gasCrossSection2M2: 1.45,
  },
  {
    id: 'kv-gm-20',
    name: 'КВ-ГМ-20',
    series: 'KV',
    type: 'hot_water',
    nominalCapacity: 23.26,
    capacityUnit: 'МВт',
    pressureMPa: 1.60,
    outletTempC: 150,
    feedWaterTempC: 70,
    furnaceVolumeM3: 48.0,
    furnaceWallsAreaM2: 86.0,
    radiantSurfaceM2: 68.0,
    grateAreaM2: 0,
    effectiveLayerM: 2.01,
    convectiveBundle1M2: 215.0,
    convectiveBundle2M2: 132.0,
    superheaterM2: 0,
    allowedFuels: ['mazut', 'gas'],
    tubeDiameterM: 0.028,
    pitchS1d: 2.28,
    pitchS2d: 1.78,
    gasCrossSection1M2: 3.10,
    gasCrossSection2M2: 2.35,
  },
  {
    id: 'kv-ts-10',
    name: 'КВ-ТС-10',
    series: 'KV',
    type: 'hot_water',
    nominalCapacity: 11.63,
    capacityUnit: 'МВт',
    pressureMPa: 1.60,
    outletTempC: 150,
    feedWaterTempC: 70,
    furnaceVolumeM3: 32.0,
    furnaceWallsAreaM2: 66.0,
    radiantSurfaceM2: 48.0,
    grateAreaM2: 5.6,
    effectiveLayerM: 1.75,
    convectiveBundle1M2: 128.0,
    convectiveBundle2M2: 76.0,
    superheaterM2: 0,
    allowedFuels: ['coal'],
    tubeDiameterM: 0.028,
    pitchS1d: 2.40,
    pitchS2d: 1.90,
    gasCrossSection1M2: 2.15,
    gasCrossSection2M2: 1.65,
  },
  {
    id: 'kv-ts-20',
    name: 'КВ-ТС-20',
    series: 'KV',
    type: 'hot_water',
    nominalCapacity: 23.26,
    capacityUnit: 'МВт',
    pressureMPa: 1.60,
    outletTempC: 150,
    feedWaterTempC: 70,
    furnaceVolumeM3: 62.0,
    furnaceWallsAreaM2: 104.0,
    radiantSurfaceM2: 76.0,
    grateAreaM2: 9.8,
    effectiveLayerM: 2.15,
    convectiveBundle1M2: 230.0,
    convectiveBundle2M2: 145.0,
    superheaterM2: 0,
    allowedFuels: ['coal'],
    tubeDiameterM: 0.028,
    pitchS1d: 2.40,
    pitchS2d: 1.90,
    gasCrossSection1M2: 3.45,
    gasCrossSection2M2: 2.60,
  },
  {
    id: 'kv-gm-30',
    name: 'КВ-ГМ-30',
    series: 'KV',
    type: 'hot_water',
    nominalCapacity: 34.89,
    capacityUnit: 'МВт',
    pressureMPa: 1.60,
    outletTempC: 150,
    feedWaterTempC: 70,
    furnaceVolumeM3: 72.0,
    furnaceWallsAreaM2: 118.0,
    radiantSurfaceM2: 92.0,
    grateAreaM2: 0,
    effectiveLayerM: 2.20,
    convectiveBundle1M2: 315.0,
    convectiveBundle2M2: 192.0,
    superheaterM2: 0,
    allowedFuels: ['mazut', 'gas'],
    tubeDiameterM: 0.028,
    pitchS1d: 2.28,
    pitchS2d: 1.78,
    gasCrossSection1M2: 4.35,
    gasCrossSection2M2: 3.30,
  },
  {
    id: 'kv-ts-30',
    name: 'КВ-ТС-30',
    series: 'KV',
    type: 'hot_water',
    nominalCapacity: 34.89,
    capacityUnit: 'МВт',
    pressureMPa: 1.60,
    outletTempC: 150,
    feedWaterTempC: 70,
    furnaceVolumeM3: 90.0,
    furnaceWallsAreaM2: 136.0,
    radiantSurfaceM2: 102.0,
    grateAreaM2: 13.8,
    effectiveLayerM: 2.38,
    convectiveBundle1M2: 335.0,
    convectiveBundle2M2: 205.0,
    superheaterM2: 0,
    allowedFuels: ['coal'],
    tubeDiameterM: 0.028,
    pitchS1d: 2.40,
    pitchS2d: 1.90,
    gasCrossSection1M2: 4.75,
    gasCrossSection2M2: 3.60,
  },
];

export function getTguBoilerById(id: string): TguBoilerSpec {
  return (
    TGU_BOILERS_CATALOG.find((b) => b.id === id) ??
    TGU_BOILERS_CATALOG.find((b) => b.id === 'dkvr-10-13')!
  );
}

/** Таблица 17 (стр. 38): Коэффициент тепловой эффективности конвективных поверхностей ψ */
export const TABLE_17_CONVECTIVE_PSI: Record<TguFuelCategory, { bundle1: number; bundle2: number; superheater: number; economizer: number }> = {
  gas: { bundle1: 0.85, bundle2: 0.85, superheater: 0.85, economizer: 0.85 },
  mazut: { bundle1: 0.72, bundle2: 0.75, superheater: 0.72, economizer: 0.75 },
  coal: { bundle1: 0.65, bundle2: 0.68, superheater: 0.68, economizer: 0.70 },
};

/** Таблица 17 (стр. 52 методички): Чугунные ребристые трубы водяных экономайзеров ВТИ */
export interface VtiEconomizerPipeSpec {
  lengthMm: 1500 | 2000 | 2500 | 3000;
  lengthM: number;
  finCount: number;
  weightKg: number;
  /** Площадь поверхности нагрева одной трубы f_э, м² */
  heatingSurfaceM2: number;
  /** Площадь проходного сечения для воды одной трубы, м² (d_вн = 76 мм -> 0.00453 м²) */
  waterCrossSectionM2: number;
  /** Проходное сечение для газов при одном метре ширины на одну трубу h_э, м² */
  gasCrossSectionPerPipeM2: number;
  /** Габаритная ширина блока / шаг труб по фронту b, м */
  pitchFrontM: number;
  /** Шаг труб по высоте, м */
  pitchHeightM: number;
  /** Материальная характеристика ребристой трубы */
  innerDiameterM: number;
}

export const VTI_ECONOMIZER_PIPES: VtiEconomizerPipeSpec[] = [
  {
    lengthMm: 1500,
    lengthM: 1.5,
    finCount: 38,
    weightKg: 80.5,
    heatingSurfaceM2: 2.32,
    waterCrossSectionM2: 0.00453,
    gasCrossSectionPerPipeM2: 0.072,
    pitchFrontM: 0.145,
    pitchHeightM: 0.145,
    innerDiameterM: 0.076,
  },
  {
    lengthMm: 2000,
    lengthM: 2.0,
    finCount: 52,
    weightKg: 105.0,
    heatingSurfaceM2: 3.16,
    waterCrossSectionM2: 0.00453,
    gasCrossSectionPerPipeM2: 0.098,
    pitchFrontM: 0.145,
    pitchHeightM: 0.145,
    innerDiameterM: 0.076,
  },
  {
    lengthMm: 2500,
    lengthM: 2.5,
    finCount: 66,
    weightKg: 130.0,
    heatingSurfaceM2: 4.00,
    waterCrossSectionM2: 0.00453,
    gasCrossSectionPerPipeM2: 0.124,
    pitchFrontM: 0.145,
    pitchHeightM: 0.145,
    innerDiameterM: 0.076,
  },
  {
    lengthMm: 3000,
    lengthM: 3.0,
    finCount: 80,
    weightKg: 155.0,
    heatingSurfaceM2: 4.84,
    waterCrossSectionM2: 0.00453,
    gasCrossSectionPerPipeM2: 0.150,
    pitchFrontM: 0.145,
    pitchHeightM: 0.145,
    innerDiameterM: 0.076,
  },
];

export function getVtiPipeByLength(lengthMm: 1500 | 2000 | 2500 | 3000): VtiEconomizerPipeSpec {
  return (
    VTI_ECONOMIZER_PIPES.find((p) => p.lengthMm === lengthMm) ??
    VTI_ECONOMIZER_PIPES[1]
  );
}
