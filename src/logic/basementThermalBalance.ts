/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Чистый расчетный модуль теплового баланса технического подполья / подвала
 * по СП 2.04.01-2020 (Прил. К.1) и СН 2.04.02-2020:
 *  - Приведение плана здания к эквивалентному прямоугольнику (L × B, B = F_пол / L)
 *  - Выбор наружных несущих стен (исключение ненесущих / смежных стен из зон пола и h_цок.ср)
 *  - Ввод отметок высот углов -> средневзвешенная высота цоколя h_цок.ср и площадь цоколя F_цок
 *  - Расчет 4 зон пола по грунту (F_1..F_4) с учетом начала 1-й зоны на заглубленной стене цоколя (h_загл)
 *  - Выбор R_цок (1.5 — мало труб, 2.5 — много труб, или произвольное значение)
 *  - Выбор инженерных сетей (СО, ГВС, ТС), одиночный контур или раздельный (подача + обратка),
 *    ввод температур подачи и обратки, полный тепловой баланс для нахождения t_п
 *  - Проверка отсутствия конденсации на надземной (τ_в^НС) и подземной (τ_в^НСП) частях цоколя.
 */

import {
  BasementActiveWalls,
  BasementCornerHeights,
  BasementNetworkConfig,
  BasementPlanOverride,
  Zone1WallHeightMode,
} from './decodeCipher';
import { getSaturatedVaporPressure } from '../data/normative';

export const DEFAULT_BASEMENT_ACTIVE_WALLS: BasementActiveWalls = {
  top: true,
  bottom: true,
  left: true,
  right: true,
};

export const DEFAULT_BASEMENT_CORNER_HEIGHTS: BasementCornerHeights = {
  tl: 1.0,
  tr: 1.0,
  br: 1.0,
  bl: 1.0,
};

export const DEFAULT_BASEMENT_NETWORKS: BasementNetworkConfig[] = [
  {
    id: 'heating',
    name: 'Система отопления (СО)',
    shortName: 'СО',
    enabled: true,
    contourMode: 'split',
    totalLength: 89.2,
    diameterMm: 50,
    insulationThicknessMm: 25,
    insulationLambda: 0.036,
    t_supply: 95,
    t_return: 70,
  },
  {
    id: 'hotWater',
    name: 'Горячее водоснабжение (ГВС)',
    shortName: 'ГВС',
    enabled: true,
    contourMode: 'single',
    totalLength: 57.5,
    diameterMm: 40,
    insulationThicknessMm: 30,
    insulationLambda: 0.042,
    t_supply: 55,
    t_return: 55,
  },
  {
    id: 'heatNetwork',
    name: 'Тепловая сеть (ТС)',
    shortName: 'ТС',
    enabled: true,
    contourMode: 'split',
    totalLength: 91.4,
    diameterMm: 80,
    insulationThicknessMm: 50,
    insulationLambda: 0.038,
    t_supply: 105,
    t_return: 70,
  },
];

export const FLOOR_ZONE_RESISTANCES = [2.1, 4.3, 8.6, 14.2] as const;

export interface BasementWallSideResult {
  key: 'top' | 'right' | 'bottom' | 'left';
  label: string;
  active: boolean;
  length: number; // м (L или B)
  h_start: number; // м (отметка 1-го угла)
  h_end: number; // м (отметка 2-го угла)
  h_avg: number; // м (средняя высота цоколя по стороне)
  area_plinth: number; // м² (если active, иначе 0)
}

export interface BasementFloorZoneResult {
  zoneIndex: 1 | 2 | 3 | 4;
  R_zone: number; // 2.1, 4.3, 8.6, 14.2
  wallBandHeight: number; // доля высоты заглубленной стены в этой зоне, м
  floorStripWidth: number; // ширина полосы по полу в этой зоне, м
  area_wall: number; // площадь заглубленной части стены в зоне, м²
  area_floor: number; // площадь горизонтальной части пола в зоне, м²
  area_total: number; // суммарная площадь зоны F_i, м²
  F_over_R: number; // F_i / R_i, Вт/°C
  formulaSummary: string;
}

export interface BasementNetworkBranchResult {
  networkId: BasementNetworkConfig['id'];
  label: string; // e.g. 'СО (подача)', 'СО (обратка)', 'ГВС (одиночный)'
  branchKind: 'supply' | 'return' | 'single';
  length: number; // м
  temp: number; // °C
  d_inner_mm: number; // внутренний диаметр трубы d_вн, мм
  r_inner: number; // внутренний радиус r_вн = d_вн / 2, м
  r_outer: number; // наружный радиус с изоляцией r_нар = d_вн/2 + δ_из, м
  R_ins: number; // термическое сопротивление изоляции с 1/6, м²·°C/Вт
  area: number; // F_i = 2π·r_нар·l, м²
  U_branch: number; // F_i / R_из, Вт/°C
  Q_num: number; // t_i · F_i / R_из, Вт
}

export interface BasementNetworkCalcResult {
  config: BasementNetworkConfig;
  r_inner: number;
  r_outer: number;
  R_ins: number;
  l_supply: number;
  l_return: number;
  branches: BasementNetworkBranchResult[];
  totalArea: number;
  totalU: number;
  totalQNum: number;
}

export interface BasementThermalBalanceResult {
  balanceMode: 'sp_k1';
  dimensionInputMode: 'area_long' | 'two_sides';
  floorArea: number; // F_пол, м²
  longSide: number; // L, м
  shortSide: number; // B = F_пол / L, м
  basementHeight: number; // H_под, м
  volume: number; // V_п = F_пол · H_под, м³
  activeWalls: BasementActiveWalls;
  cornerHeights: BasementCornerHeights;
  walls: BasementWallSideResult[];
  activePerimeter: number; // P_акт, м
  h_plinth_calc: number; // расчетная h_цок.ср по активным стенам, м
  h_plinth_avg: number; // принятая высота цоколя (расчетная или ручная), м
  isPlinthHeightManual: boolean;
  h_buried: number; // глубина заглубления стены h_загл = max(0, H_под - h_цок.ср), м
  zone1WallHeightMode: Zone1WallHeightMode; // режим выбора высоты 1-й зоны по стене
  zone1WallHeight: number; // принятая высота 1-й зоны по стене h_1.ст, м (ширина по полу w_1 = max(0, 2 - h_1.ст))
  zone1WallHeightLabel: string; // текстовое пояснение режима
  area_plinth: number; // F_цок = h_цок.ср · P_акт, м²
  R_plinth: number; // R_цок (1.5 / 2.5 / свое), м²·°C/Вт
  R_plinth_label: string;
  zones: BasementFloorZoneResult[];
  totalFloorGroundArea: number; // ΣF_i = F_1 + F_2 + F_3 + F_4, м²
  sum_F_over_R_floor: number; // Σ(F_i / R_i), Вт/°C
  R_floor_eq: number; // R_пол = ΣF_i / Σ(F_i / R_i), м²·°C/Вт
  airExchangeRate: number; // n_а, 1/ч
  t_out_design: number; // t_н = t_х.5(0.92), °C
  rho_out: number; // ρ_н = 353 / (273 + t_н), кг/м³
  G_vent: number; // 0.28 · V_п · n_а · c_в · ρ_н, Вт/°C
  U_plinth: number; // F_цок / R_цок, Вт/°C
  U_floor: number; // F_пол_грунт / R_пол = Σ(F_i/R_i), Вт/°C
  R_ptp_used: number; // Использованное в данном балансе R перекрытия над подпольем (R_min.пер или R_пер.ф), м²·°C/Вт
  U_ceiling: number; // F_пол / R_ПТП, Вт/°C
  networks: BasementNetworkCalcResult[];
  activeBranches: BasementNetworkBranchResult[];
  sum_U_pipes: number; // Σ(F_труб / R_из), Вт/°C
  sum_Q_pipes_num: number; // Σ(t_i · F_труб / R_из), Вт
  balanceNumerator: number; // числитель формулы t_п
  balanceDenominator: number; // знаменатель формулы t_п
  balanceEquationSymbolic: string; // Полное символьное уравнение баланса (Q_приход = Q_расход)
  balanceNumeratorSubstituted: string; // Числитель с подстановкой всех чисел
  balanceDenominatorSubstituted: string; // Знаменатель с подстановкой всех чисел
  balanceLinearSubstituted: string; // Полное развернутое уравнение баланса с неизвестной t_п
  balanceReducedEquation: string; // Приведенное уравнение A·t_п = B → t_п = B / A
  t_p_calculated: number; // вычисленная температура воздуха в подвале t_п, °C
  alpha_v_plinth: number; // α_в.цок (по умолч. 17,0 Вт/(м²·°C) по схеме техподполья)
  alpha_n_plinth: number; // α_н.цок (по умолч. 23,0 Вт/(м²·°C))
  R_plinth_wall: number; // R_ст.цок = R_цок − 1/α_в.цок − 1/α_н.цок, м²·°C/Вт
  R_plinth_symbolic: string;
  R_plinth_substituted: string;
  tau_v_plinth_above: number; // τ_в^НС (внутренняя поверхность надземной части цоколя), °C
  tau_n_plinth_above: number; // τ_н^НС (наружная поверхность надземной части цоколя), °C
  tau_v_plinth_below: number; // τ_в^НСП (подземная заглубленная часть цоколя, R_1=2.1), °C
  E_tau_plinth_above: number; // E(τ_в^НС), Па
  E_tau_plinth_below: number; // E(τ_в^НСП), Па
  tau_v_plinth_above_symbolic: string;
  tau_v_plinth_above_substituted: string;
  tau_n_plinth_above_symbolic: string;
  tau_n_plinth_above_substituted: string;
  tau_v_plinth_below_symbolic: string;
  tau_v_plinth_below_substituted: string;
}

export function normalizeBasementNetworks(
  overrideNetworks?: BasementNetworkConfig[]
): BasementNetworkConfig[] {
  if (!overrideNetworks || overrideNetworks.length === 0) {
    return DEFAULT_BASEMENT_NETWORKS.map((n) => ({ ...n }));
  }
  return overrideNetworks.map((n) => ({
    ...n,
    totalLength: Math.max(0, Number(n.totalLength) || 0),
    diameterMm: Math.max(5, Number(n.diameterMm) || 50),
    insulationThicknessMm: Math.max(1, Number(n.insulationThicknessMm) || 25),
    insulationLambda: Math.max(0.01, Number(n.insulationLambda) || 0.04),
    t_supply: Number.isFinite(Number(n.t_supply)) ? Number(n.t_supply) : 95,
    t_return: Number.isFinite(Number(n.t_return)) ? Number(n.t_return) : 70,
  }));
}

export function calculateBasementThermalBalance(params: {
  plan?: BasementPlanOverride;
  t_v: number;
  t_out_design: number; // t_х.5(0.92)
  R_ptp: number;
  alpha_v_plinth?: number;
  alpha_n_plinth?: number;
}): BasementThermalBalanceResult {
  const { plan, t_v, t_out_design, R_ptp } = params;

  const balanceMode = 'sp_k1' as const;
  const longSide = Math.max(2, Number(plan?.longSide ?? 25.3));
  const useTwoSides =
    plan?.dimensionInputMode === 'two_sides' &&
    plan?.shortSide !== undefined &&
    Number.isFinite(Number(plan.shortSide)) &&
    Number(plan.shortSide) > 0;
  const dimensionInputMode: 'area_long' | 'two_sides' = useTwoSides ? 'two_sides' : 'area_long';

  let floorArea: number;
  let shortSide: number;
  if (useTwoSides) {
    const shortSideExact = Math.max(2, Number(plan!.shortSide));
    shortSide = +shortSideExact.toFixed(2);
    floorArea = +(longSide * shortSideExact).toFixed(2);
  } else {
    floorArea = Math.max(10, Number(plan?.floorArea ?? 336.4));
    const shortSideExact = floorArea / longSide;
    shortSide = +shortSideExact.toFixed(2);
  }
  const basementHeight = Math.max(0.5, Number(plan?.basementHeight ?? 1.8));
  const volumeExact = floorArea * basementHeight;
  const volume = +volumeExact.toFixed(2);

  const activeWalls: BasementActiveWalls = {
    top: plan?.activeWalls?.top ?? DEFAULT_BASEMENT_ACTIVE_WALLS.top,
    bottom: plan?.activeWalls?.bottom ?? DEFAULT_BASEMENT_ACTIVE_WALLS.bottom,
    left: plan?.activeWalls?.left ?? DEFAULT_BASEMENT_ACTIVE_WALLS.left,
    right: plan?.activeWalls?.right ?? DEFAULT_BASEMENT_ACTIVE_WALLS.right,
  };

  const cornerHeights: BasementCornerHeights = {
    tl: Math.max(0, Number(plan?.cornerHeights?.tl ?? DEFAULT_BASEMENT_CORNER_HEIGHTS.tl)),
    tr: Math.max(0, Number(plan?.cornerHeights?.tr ?? DEFAULT_BASEMENT_CORNER_HEIGHTS.tr)),
    br: Math.max(0, Number(plan?.cornerHeights?.br ?? DEFAULT_BASEMENT_CORNER_HEIGHTS.br)),
    bl: Math.max(0, Number(plan?.cornerHeights?.bl ?? DEFAULT_BASEMENT_CORNER_HEIGHTS.bl)),
  };

  // 4 стороны эквивалентного прямоугольника
  const wallDefs: {
    key: 'top' | 'right' | 'bottom' | 'left';
    label: string;
    active: boolean;
    length: number;
    h_start: number;
    h_end: number;
  }[] = [
    {
      key: 'top',
      label: 'Верхняя стена (L)',
      active: activeWalls.top,
      length: longSide,
      h_start: cornerHeights.tl,
      h_end: cornerHeights.tr,
    },
    {
      key: 'right',
      label: 'Правая стена (B)',
      active: activeWalls.right,
      length: shortSide,
      h_start: cornerHeights.tr,
      h_end: cornerHeights.br,
    },
    {
      key: 'bottom',
      label: 'Нижняя стена (L)',
      active: activeWalls.bottom,
      length: longSide,
      h_start: cornerHeights.bl,
      h_end: cornerHeights.br,
    },
    {
      key: 'left',
      label: 'Левая стена (B)',
      active: activeWalls.left,
      length: shortSide,
      h_start: cornerHeights.tl,
      h_end: cornerHeights.bl,
    },
  ];

  const walls: BasementWallSideResult[] = wallDefs.map((w) => {
    const h_avg = +((w.h_start + w.h_end) / 2).toFixed(3);
    const area_plinth = w.active ? +(h_avg * w.length).toFixed(2) : 0;
    return {
      ...w,
      h_avg,
      area_plinth,
    };
  });

  const activePerimeterExact = walls.reduce((sum, w) => sum + (w.active ? w.length : 0), 0);
  const activePerimeter = +activePerimeterExact.toFixed(2);
  const weightedPlinthSum = walls.reduce((sum, w) => sum + (w.active ? w.h_avg * w.length : 0), 0);

  const h_plinth_calc_exact =
    activePerimeterExact > 0
      ? weightedPlinthSum / activePerimeterExact
      : (cornerHeights.tl + cornerHeights.tr + cornerHeights.br + cornerHeights.bl) / 4;
  const h_plinth_calc = +h_plinth_calc_exact.toFixed(2);

  const isPlinthHeightManual =
    plan?.plinthHeightOverride !== undefined &&
    !isNaN(plan.plinthHeightOverride) &&
    plan.plinthHeightOverride >= 0;
  const h_plinth_avg_exact = isPlinthHeightManual
    ? Number(plan!.plinthHeightOverride)
    : h_plinth_calc_exact;
  const h_plinth_avg = +h_plinth_avg_exact.toFixed(2);

  // Заглубление подвала ниже уровня земли (H_под - h_цок.ср)
  const h_buried_exact = Math.max(0, basementHeight - h_plinth_avg);
  const h_buried = +h_buried_exact.toFixed(2);

  // Выбор высоты 1-й зоны по стене / цоколю (ширина зоны 2,0 м -> w_1 = max(0, 2,0 - h_1.ст))
  const zone1WallHeightMode: Zone1WallHeightMode = plan?.zone1WallHeightMode ?? 'buried';
  let zone1WallHeightExact = h_buried_exact;
  let zone1WallHeightLabel = `По заглублению (Hпод − hцок = ${h_buried} м)`;
  if (zone1WallHeightMode === 'plinth') {
    zone1WallHeightExact = h_plinth_avg;
    zone1WallHeightLabel = `По высоте цоколя (hцок.ср = ${h_plinth_avg} м)`;
  } else if (zone1WallHeightMode === 'none') {
    zone1WallHeightExact = 0;
    zone1WallHeightLabel = 'Только по полу (h1.ст = 0 м → w1 = 2,0 м)';
  } else if (zone1WallHeightMode === 'custom') {
    zone1WallHeightExact = Math.max(0, Number(plan?.zone1WallHeightCustom ?? h_buried));
    zone1WallHeightLabel = `Задано вручную (h1.ст = ${+zone1WallHeightExact.toFixed(2)} м)`;
  }
  const zone1WallHeight = +zone1WallHeightExact.toFixed(2);

  // Площадь надземного цоколя (только по активным наружным несущим стенам!)
  const area_plinth_exact = h_plinth_avg * activePerimeterExact;
  const area_plinth = +area_plinth_exact.toFixed(2);

  // Сопротивление цоколя R_цок (1.5 — мало труб, 2.5 — много труб, или ручное)
  const R_plinth = Math.max(0.2, Number(plan?.R_plinth ?? 2.5));
  const R_plinth_label =
    Math.abs(R_plinth - 2.5) < 0.01
      ? 'Много труб (Rц = 2,5)'
      : Math.abs(R_plinth - 1.5) < 0.01
      ? 'Мало труб (Rц = 1,5)'
      : `Свое значение (Rц = ${R_plinth})`;

  // Расчет 4 зон пола по грунту (ширина каждой зоны 2,0 м) с учетом активных наружных стен и высоты 1-й зоны по стене h_1.ст
  const nL = (activeWalls.top ? 1 : 0) + (activeWalls.bottom ? 1 : 0);
  const nB = (activeWalls.left ? 1 : 0) + (activeWalls.right ? 1 : 0);

  const floorRemainingArea = (offset: number): number => {
    const remL = Math.max(0, longSide - nB * offset);
    const remB = Math.max(0, shortSide - nL * offset);
    return remL * remB;
  };

  const zones: BasementFloorZoneResult[] = [];
  for (let z = 1; z <= 4; z++) {
    const R_zone = FLOOR_ZONE_RESISTANCES[z - 1];
    let wallBandHeight = 0;
    let floorStripWidth = 0;
    let area_wall = 0;
    let area_floor = 0;
    let formulaSummary = '';

    if (z <= 3) {
      const sStart = 2 * (z - 1);
      const sEnd = 2 * z;
      wallBandHeight = Math.max(0, Math.min(sEnd, zone1WallHeight) - Math.min(sStart, zone1WallHeight));
      area_wall = wallBandHeight * activePerimeter;
      const offStart = Math.max(0, sStart - zone1WallHeight);
      const offEnd = Math.max(0, sEnd - zone1WallHeight);
      floorStripWidth = Math.max(0, offEnd - offStart);
      const remStart = floorRemainingArea(offStart);
      const remEnd = floorRemainingArea(offEnd);
      area_floor = Math.max(0, remStart - remEnd);

      const remL0 = Math.max(0, longSide - nB * offStart);
      const remB0 = Math.max(0, shortSide - nL * offStart);
      const remL1 = Math.max(0, longSide - nB * offEnd);
      const remB1 = Math.max(0, shortSide - nL * offEnd);
      if (wallBandHeight > 0 && area_floor > 0) {
        formulaSummary = `${wallBandHeight.toFixed(2)}·${activePerimeter.toFixed(2)} + (${remL0.toFixed(2)}·${remB0.toFixed(2)} − ${remL1.toFixed(2)}·${remB1.toFixed(2)})`;
      } else if (wallBandHeight > 0) {
        formulaSummary = `${wallBandHeight.toFixed(2)}·${activePerimeter.toFixed(2)} (полностью на стене)`;
      } else if (area_floor > 0) {
        formulaSummary = `${remL0.toFixed(2)}·${remB0.toFixed(2)} − ${remL1.toFixed(2)}·${remB1.toFixed(2)}`;
      } else {
        formulaSummary = '0 (неактивные стены / зона вырождена)';
      }
    } else {
      wallBandHeight = Math.max(0, zone1WallHeight - 6);
      area_wall = wallBandHeight * activePerimeter;
      const off4 = Math.max(0, 6 - zone1WallHeight);
      const remL4 = Math.max(0, longSide - nB * off4);
      const remB4 = Math.max(0, shortSide - nL * off4);
      floorStripWidth = Math.min(remL4, remB4);
      area_floor = remL4 * remB4;
      formulaSummary =
        wallBandHeight > 0
          ? `${wallBandHeight.toFixed(2)}·${activePerimeter.toFixed(2)} + ${remL4.toFixed(2)}·${remB4.toFixed(2)}`
          : `${remL4.toFixed(2)}·${remB4.toFixed(2)}`;
    }

    const area_total_exact = area_wall + area_floor;
    zones.push({
      zoneIndex: z as 1 | 2 | 3 | 4,
      R_zone,
      wallBandHeight: +wallBandHeight.toFixed(2),
      floorStripWidth: +floorStripWidth.toFixed(2),
      area_wall: +area_wall.toFixed(2),
      area_floor: +area_floor.toFixed(2),
      area_total: +area_total_exact.toFixed(2),
      F_over_R: +(area_total_exact / R_zone).toFixed(3),
      formulaSummary,
    });
  }

  const totalFloorGroundAreaExact = zones.reduce((s, z) => s + z.area_total, 0);
  const totalFloorGroundArea = +totalFloorGroundAreaExact.toFixed(2);
  const sum_F_over_R_floor_exact = zones.reduce((s, z) => s + z.area_total / z.R_zone, 0);
  const sum_F_over_R_floor = +sum_F_over_R_floor_exact.toFixed(3);
  const R_floor_eq_exact =
    sum_F_over_R_floor_exact > 0 ? totalFloorGroundAreaExact / sum_F_over_R_floor_exact : 14.2;
  const R_floor_eq = +R_floor_eq_exact.toFixed(2);

  // Инженерные сети в подполье (СО, ГВС, ТС): диаметр задается ВНУТРЕННИЙ d_вн, r_нар = d_вн/2 + δ_из
  const netConfigs = normalizeBasementNetworks(plan?.networks);
  const networks: BasementNetworkCalcResult[] = netConfigs.map((cfg) => {
    const r_inner_exact = cfg.diameterMm / 2 / 1000;
    const r_inner = +r_inner_exact.toFixed(4);
    const r_outer_exact = (cfg.diameterMm / 2 + cfg.insulationThicknessMm) / 1000;
    const r_outer = +r_outer_exact.toFixed(4);
    const R_ins_exact = cfg.insulationThicknessMm / 1000 / cfg.insulationLambda + 1 / 6;
    const R_ins = +R_ins_exact.toFixed(2);

    let l_supply = cfg.totalLength;
    let l_return = 0;
    const branches: BasementNetworkBranchResult[] = [];

    if (cfg.contourMode === 'split') {
      l_supply =
        cfg.supplyLength !== undefined && !isNaN(cfg.supplyLength)
          ? Math.max(0, cfg.supplyLength)
          : +(cfg.totalLength / 2).toFixed(2);
      l_return =
        cfg.returnLength !== undefined && !isNaN(cfg.returnLength)
          ? Math.max(0, cfg.returnLength)
          : +(cfg.totalLength / 2).toFixed(2);

      const areaSup = 2 * Math.PI * r_outer_exact * l_supply;
      const uSup = areaSup / R_ins_exact;
      const areaRet = 2 * Math.PI * r_outer_exact * l_return;
      const uRet = areaRet / R_ins_exact;

      branches.push({
        networkId: cfg.id,
        label: `${cfg.shortName} (подача)`,
        branchKind: 'supply',
        length: l_supply,
        temp: cfg.t_supply,
        d_inner_mm: cfg.diameterMm,
        r_inner,
        r_outer,
        R_ins,
        area: +areaSup.toFixed(2),
        U_branch: +uSup.toFixed(3),
        Q_num: +(cfg.t_supply * uSup).toFixed(2),
      });
      branches.push({
        networkId: cfg.id,
        label: `${cfg.shortName} (обратка)`,
        branchKind: 'return',
        length: l_return,
        temp: cfg.t_return,
        d_inner_mm: cfg.diameterMm,
        r_inner,
        r_outer,
        R_ins,
        area: +areaRet.toFixed(2),
        U_branch: +uRet.toFixed(3),
        Q_num: +(cfg.t_return * uRet).toFixed(2),
      });
    } else {
      l_supply = cfg.totalLength;
      l_return = 0;
      const areaSingle = 2 * Math.PI * r_outer_exact * l_supply;
      const uSingle = areaSingle / R_ins_exact;
      branches.push({
        networkId: cfg.id,
        label: `${cfg.shortName} (одиночный)`,
        branchKind: 'single',
        length: l_supply,
        temp: cfg.t_supply,
        d_inner_mm: cfg.diameterMm,
        r_inner,
        r_outer,
        R_ins,
        area: +areaSingle.toFixed(2),
        U_branch: +uSingle.toFixed(3),
        Q_num: +(cfg.t_supply * uSingle).toFixed(2),
      });
    }

    const totalArea = +branches.reduce((s, b) => s + b.area, 0).toFixed(2);
    const totalU = +branches.reduce((s, b) => s + b.U_branch, 0).toFixed(3);
    const totalQNum = +branches.reduce((s, b) => s + b.Q_num, 0).toFixed(2);

    return {
      config: cfg,
      r_inner,
      r_outer,
      R_ins,
      l_supply,
      l_return,
      branches,
      totalArea,
      totalU,
      totalQNum,
    };
  });

  const activeBranches = networks
    .filter((n) => n.config.enabled)
    .flatMap((n) => n.branches);

  const sum_U_pipes_exact = activeBranches.reduce((s, b) => s + b.U_branch, 0);
  const sum_Q_pipes_num_exact = activeBranches.reduce((s, b) => s + b.Q_num, 0);

  // Вентиляционные и трансмиссионные составляющие теплового баланса (СП 2.04.01-2020 Прил. К.1)
  const airExchangeRate = Math.max(0, Number(plan?.airExchangeRate ?? 0.5));
  const rho_out_exact = 353 / (273 + t_out_design);
  const rho_out = +rho_out_exact.toFixed(2);
  const c_air = 1.0; // кДж/(кг·°C)
  const G_vent_exact = 0.28 * volumeExact * airExchangeRate * c_air * rho_out;

  const U_plinth_exact = area_plinth_exact / R_plinth;
  const U_floor_exact = sum_F_over_R_floor_exact;
  const U_ceiling_exact = floorArea / Math.max(0.1, R_ptp);

  // Методика СП 2.04.01-2020 Прил. К.1: через площади и сопротивления изоляции сетей СО, ГВС, ТС
  const balanceNumeratorExact =
    t_out_design * (U_plinth_exact + U_floor_exact + G_vent_exact) +
    t_v * U_ceiling_exact +
    sum_Q_pipes_num_exact;
  const balanceDenominatorExact =
    U_plinth_exact + U_floor_exact + G_vent_exact + U_ceiling_exact + sum_U_pipes_exact;

  const t_p_calculated =
    balanceDenominatorExact > 0
      ? +(balanceNumeratorExact / balanceDenominatorExact).toFixed(2)
      : 8.7;

  // Формирование полного уравнения теплового баланса с подстановкой всех чисел
  const fN = (v: number, d = 2) => v.toFixed(d).replace('.', ',');
  const fT = (t: number) => (t < 0 ? `(${fN(t, 1)})` : fN(t, 1));
  const fTp = (t: number) => (t < 0 ? `(${fN(t, 2)})` : fN(t, 2));
  const rPtpShow = fN(Math.max(0.1, R_ptp), 2);
  const ventCoeffExpr = `0,28·${fN(volume, 2)}·${fN(airExchangeRate, 2)}·1,0·${fN(rho_out, 2)}`;

  const pipeSymTerms = activeBranches.length > 0
    ? activeBranches.map((b) => `(t[${b.label}] − tп)·F/Rиз`).join(' + ')
    : '0';
  const pipeNumTerms = activeBranches.length > 0
    ? activeBranches.map((b) => `(${fN(b.temp, 0)}·${fN(b.area, 2)})/${fN(b.R_ins, 2)}`).join(' + ')
    : '0';
  const pipeDenTerms = activeBranches.length > 0
    ? activeBranches.map((b) => `${fN(b.area, 2)}/${fN(b.R_ins, 2)}`).join(' + ')
    : '0';
  const pipeLinearTerms = activeBranches.length > 0
    ? activeBranches.map((b) => `(${fN(b.temp, 0)} − tп)·(${fN(b.area, 2)}/${fN(b.R_ins, 2)})`).join(' + ')
    : '0';

  const balanceEquationSymbolic =
    `Qпер + ΣQтруб = Qцок + Qпол + Qинф  ⇔  (tв − tп)·Fпер/Rпер + ${pipeSymTerms} = (tп − tн)·Fцок/Rцок + (tп − tн)·Fпол/Rпол + 0,28·Vп·nа·cв·ρн·(tп − tн)`;
  const balanceNumeratorSubstituted =
    `(${fT(t_out_design)}·${fN(area_plinth, 2)})/${fN(R_plinth, 2)} + (${fT(t_out_design)}·${fN(totalFloorGroundArea, 2)})/${fN(R_floor_eq, 2)} + (${ventCoeffExpr}·${fT(t_out_design)}) + (${fN(t_v, 1)}·${fN(floorArea, 1)})/${rPtpShow} + ${pipeNumTerms}`;
  const balanceDenominatorSubstituted =
    `${fN(area_plinth, 2)}/${fN(R_plinth, 2)} + ${fN(totalFloorGroundArea, 2)}/${fN(R_floor_eq, 2)} + (${ventCoeffExpr}) + ${fN(floorArea, 1)}/${rPtpShow} + ${pipeDenTerms}`;
  const balanceLinearSubstituted =
    `(${fN(t_v, 1)} − tп)·(${fN(floorArea, 1)}/${rPtpShow}) + ${pipeLinearTerms} = (tп − ${fT(t_out_design)})·(${fN(area_plinth, 2)}/${fN(R_plinth, 2)}) + (tп − ${fT(t_out_design)})·(${fN(totalFloorGroundArea, 2)}/${fN(R_floor_eq, 2)}) + ${ventCoeffExpr}·(tп − ${fT(t_out_design)})`;
  const balanceReducedEquation = `${fN(balanceDenominatorExact, 2)} · tп = ${fN(balanceNumeratorExact, 2)}  ⇒  tп = ${fN(balanceNumeratorExact, 2)} / ${fN(balanceDenominatorExact, 2)} = ${fN(t_p_calculated, 2)} °C`;

  // Проверка конденсации на внутренней поверхности надземной (τ_в^НС) и подземной (τ_в^НСП) частей цоколя
  // По схеме техподполья: α_в.цок = 17,0 Вт/(м²·°C), α_н.цок = 23,0 Вт/(м²·°C)
  const alpha_v_plinth = Math.max(1, Number(params.alpha_v_plinth ?? 17.0));
  const alpha_n_plinth = Math.max(1, Number(params.alpha_n_plinth ?? 23.0));
  const R_plinth_wall = +Math.max(0, R_plinth - 1 / alpha_v_plinth - 1 / alpha_n_plinth).toFixed(3);
  const R_plinth_symbolic = 'R_цок = 1/α_в.цок + R_ст.цок + 1/α_н.цок';
  const R_plinth_substituted = `1/${fN(alpha_v_plinth, 1)} + ${fN(R_plinth_wall, 3)} + 1/${fN(alpha_n_plinth, 1)} = ${fN(R_plinth, 2)} м²·°C/Вт`;

  const tau_v_plinth_above = +(
    t_p_calculated -
    (t_p_calculated - t_out_design) / (alpha_v_plinth * R_plinth)
  ).toFixed(2);
  const tau_n_plinth_above = +(
    t_out_design +
    (t_p_calculated - t_out_design) / (alpha_n_plinth * R_plinth)
  ).toFixed(2);
  const tau_v_plinth_below = +(
    t_p_calculated -
    (t_p_calculated - t_out_design) / (alpha_v_plinth * FLOOR_ZONE_RESISTANCES[0])
  ).toFixed(2);
  const E_tau_plinth_above = getSaturatedVaporPressure(tau_v_plinth_above);
  const E_tau_plinth_below = getSaturatedVaporPressure(tau_v_plinth_below);

  const tau_v_plinth_above_symbolic = 'τ_в^НС = tп − (tп − tн) / (α_в.цок · R_цок)';
  const tau_v_plinth_above_substituted = `${fTp(t_p_calculated)} − (${fTp(t_p_calculated)} − ${fT(t_out_design)}) / (${fN(alpha_v_plinth, 1)} · ${fN(R_plinth, 2)}) = ${fN(tau_v_plinth_above, 2)} °C`;
  const tau_n_plinth_above_symbolic = 'τ_н^НС = tн + (tп − tн) / (α_н.цок · R_цок)';
  const tau_n_plinth_above_substituted = `${fT(t_out_design)} + (${fTp(t_p_calculated)} − ${fT(t_out_design)}) / (${fN(alpha_n_plinth, 1)} · ${fN(R_plinth, 2)}) = ${fN(tau_n_plinth_above, 2)} °C`;
  const tau_v_plinth_below_symbolic = 'τ_в^НСП = tп − (tп − tн) / (α_в.цок · R_1)';
  const tau_v_plinth_below_substituted = `${fTp(t_p_calculated)} − (${fTp(t_p_calculated)} − ${fT(t_out_design)}) / (${fN(alpha_v_plinth, 1)} · ${fN(FLOOR_ZONE_RESISTANCES[0], 1)}) = ${fN(tau_v_plinth_below, 2)} °C`;

  return {
    balanceMode,
    dimensionInputMode,
    floorArea,
    longSide,
    shortSide,
    basementHeight,
    volume,
    activeWalls,
    cornerHeights,
    walls,
    activePerimeter,
    h_plinth_calc,
    h_plinth_avg,
    isPlinthHeightManual,
    h_buried,
    zone1WallHeightMode,
    zone1WallHeight,
    zone1WallHeightLabel,
    area_plinth,
    R_plinth,
    R_plinth_label,
    zones,
    totalFloorGroundArea,
    sum_F_over_R_floor,
    R_floor_eq,
    airExchangeRate,
    t_out_design,
    rho_out,
    G_vent: +G_vent_exact.toFixed(2),
    U_plinth: +U_plinth_exact.toFixed(3),
    U_floor: +U_floor_exact.toFixed(3),
    R_ptp_used: +Math.max(0.1, R_ptp).toFixed(2),
    U_ceiling: +U_ceiling_exact.toFixed(3),
    networks,
    activeBranches,
    sum_U_pipes: +sum_U_pipes_exact.toFixed(3),
    sum_Q_pipes_num: +sum_Q_pipes_num_exact.toFixed(2),
    balanceNumerator: +balanceNumeratorExact.toFixed(2),
    balanceDenominator: +balanceDenominatorExact.toFixed(3),
    balanceEquationSymbolic,
    balanceNumeratorSubstituted,
    balanceDenominatorSubstituted,
    balanceLinearSubstituted,
    balanceReducedEquation,
    t_p_calculated,
    alpha_v_plinth,
    alpha_n_plinth,
    R_plinth_wall,
    R_plinth_symbolic,
    R_plinth_substituted,
    tau_v_plinth_above,
    tau_n_plinth_above,
    tau_v_plinth_below,
    E_tau_plinth_above,
    E_tau_plinth_below,
    tau_v_plinth_above_symbolic,
    tau_v_plinth_above_substituted,
    tau_n_plinth_above_symbolic,
    tau_n_plinth_above_substituted,
    tau_v_plinth_below_symbolic,
    tau_v_plinth_below_substituted,
  };
}
