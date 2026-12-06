/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Математическое ядро теплофизических расчетов курсовой работы
 * Источники: СП 2.04.01-2020, СН 2.04.02-2020, СП 2.04.04-2026,
 * Шибеко А.С. (2018), эталонный пример "Теплофизика курсач".
 */

import { MATERIALS, MaterialProperties } from '../data/materials';
import { INSULATION_VARIANTS, InsulationDef } from '../data/insulation';
import {
  WALL_CONSTRUCTIONS,
  ROOF_CONSTRUCTIONS,
  BASEMENT_CONSTRUCTIONS,
  WallConstructionDef,
  RoofConstructionDef,
  BasementConstructionDef,
  ConstructionLayer,
} from '../data/constructions';
import { WINDOW_VARIANTS, WindowVariantDef } from '../data/windows';
import { getCityClimate, ClimateCity } from '../data/climate';
import {
  getSaturatedVaporPressure,
  getDewPoint,
  ALPHA_V,
  ALPHA_N,
  DELTA_T_NORM,
  R_NORM,
  HEATING_IRREGULARITY_M,
  getWindPressureHeightCoeff,
  getWindowClassRangeByRv,
  WINDOW_AIR_PERMEABILITY_CLASSES,
  C_N_AERODYNAMIC,
  C_P_AERODYNAMIC,
  DELTA_C_AERODYNAMIC,
  getLeewardAerodynamicCoeff,
  WindTerrainType,
  T_P_MIN_CRAWL_SPACE,
} from '../data/normative';
import {
  resolveVaporBarrier,
  getWallPlacementOption,
  getRoofPlacementOption,
  getBasementPlacementOption,
  RoofVaporBarrierPlacement,
  BasementVaporBarrierPlacement,
} from '../data/vaporBarriers';
import { DecodedCipher, DEFAULT_CIPHER, VaporBarrierConfig } from './decodeCipher';
import {
  calculateBasementThermalBalance,
  BasementThermalBalanceResult,
} from './basementThermalBalance';
import {
  BuildingTypeId,
  BUILDING_TYPES,
  HumidityRegime,
  OperatingCondition,
  determineHumidityRegime,
  getHumidityRegimeName,
  determineOperatingCondition,
  determineBasementOperatingCondition,
} from '../data/buildingTypes';

export interface CalculatedLayer {
  name: string;
  materialId?: string;
  materialName: string;
  density?: number; // плотность ρ, кг/м³
  thickness: number; // м
  lambda: number; // Вт/(м·°С)
  R: number; // м²·°С/Вт
  s: number; // Вт/(м²·°С)
  D: number; // тепловая инерция слоя
  mu: number; // мг/(м·ч·Па)
  R_p: number; // м²·ч·Па/мг (сопротивление паропроницанию)
  tempInside: number; // °C на внутренней границе слоя
  tempOutside: number; // °C на наружной границе слоя
  E_inside: number; // Па
  E_outside: number; // Па
  e_inside: number; // Па
  e_outside: number; // Па
  isVaporBarrier?: boolean;
  isHollowSlab?: boolean;
  isAirGap?: boolean;
}

export interface CrossSectionTemperaturePoint {
  index: number;
  planeName: string;
  layerName?: string;
  coord_x_mm: number;
  thickness_mm: number;
  R_layer: number;
  R_cumulative: number;
  R_p_cumulative?: number;
  temp_winter: number; // tсеч при расчетной tн, °C
  temp_heating: number; // tсеч при tн.от, °C
  E_sat: number; // E(temp_heating), Па
  e_partial: number; // e(x), Па
  delta_margin: number; // E - e, Па (запас до конденсации)
  isInsulationMidpoint?: boolean;
  isVaporBarrier?: boolean;
  rTermExpr?: string; // Пошаговая сумма термических сопротивлений до сечения, напр. "1/8,7 + 0,02/0,7 + ..."
  rpTermExpr?: string; // Пошаговая сумма сопротивлений паропроницанию до сечения, напр. "1/37 + 0,02/0,098 + ..."
}

export interface RoofSectionProfileData {
  name: string;
  type: 'worst' | 'void';
  description: string;
  R_slab_section: number;
  R_total_section: number;
  thermalInertia_D: number; // тепловая инерция данного сечения
  design_t_out: number; // расчетная зимняя температура tн, °C
  heatAssimilation_Yv: number; // Y_в по Шибеко (5.2)-(5.6), Вт/(м²·°С)
  heatAssimilationCase: 'a' | 'b' | 'v' | 'g';
  tau_v_steady: number; // стационарная τ_в без учета m/Y_в, °C
  tau_v_winter: number; // минимальная τ_в^min по Шибеко (5.1), °C
  tau_v_heating: number;
  delta_t_winter: number;
  crossSectionProfile: CrossSectionTemperaturePoint[];
  moisturePoints: {
    x: number;
    name: string;
    temp: number;
    E: number;
    e: number;
    isMidpoint?: boolean;
    isInsulationMidpoint?: boolean;
  }[];
  condensationRisk: boolean;
  total_Rp: number;
}

export interface DesignWinterTempSelection {
  t_n: number;
  ruleLabel: string;
  parameterName: string;
  t_coldest_3days_092: number;
}

/**
 * Выбор расчетной зимней температуры наружного воздуха t_н
 * в зависимости от тепловой инерции ограждения D по Таблице 6.3 СП 2.04.01-2020:
 *   D <= 1.5       -> t_х.с (0.98)
 *   1.5 < D <= 4.0 -> t_х.с (0.92)
 *   4.0 < D <= 7.0 -> t_х.3 (0.92) = 0.5 * (t_х.с(0.92) + t_х.5(0.92))
 *   D > 7.0        -> t_х.5 (0.92)
 */
export function selectDesignWinterTemp(
  D_val: number,
  climate: Pick<
    ClimateCity,
    't_coldest_day_098' | 't_coldest_day_092' | 't_coldest_5days_092'
  >,
  mode?:
    | 'auto'
    | 't_coldest_5days'
    | 't_coldest_3days'
    | 't_coldest_day_092'
    | 't_coldest_day_098'
    | 'custom',
  customDesignTemp?: number
): DesignWinterTempSelection {
  const t_3days = +((climate.t_coldest_day_092 + climate.t_coldest_5days_092) / 2).toFixed(1);

  if (mode === 't_coldest_day_098') {
    return {
      t_n: climate.t_coldest_day_098,
      ruleLabel: 'Ручной выбор: tх.с (0.98)',
      parameterName: 'tх.с (0.98)',
      t_coldest_3days_092: t_3days,
    };
  }
  if (mode === 't_coldest_day_092') {
    return {
      t_n: climate.t_coldest_day_092,
      ruleLabel: 'Ручной выбор: tх.с (0.92)',
      parameterName: 'tх.с (0.92)',
      t_coldest_3days_092: t_3days,
    };
  }
  if (mode === 't_coldest_3days') {
    return {
      t_n: t_3days,
      ruleLabel: 'Ручной выбор: tх.3 (0.92)',
      parameterName: 'tх.3 (0.92)',
      t_coldest_3days_092: t_3days,
    };
  }
  if (mode === 't_coldest_5days') {
    return {
      t_n: climate.t_coldest_5days_092,
      ruleLabel: 'Ручной выбор: tх.5 (0.92)',
      parameterName: 'tх.5 (0.92)',
      t_coldest_3days_092: t_3days,
    };
  }
  if (mode === 'custom' && customDesignTemp !== undefined && !isNaN(customDesignTemp)) {
    return {
      t_n: customDesignTemp,
      ruleLabel: 'Ручной ввод tн',
      parameterName: 'Ручная tн',
      t_coldest_3days_092: t_3days,
    };
  }

  if (D_val <= 1.5) {
    return {
      t_n: climate.t_coldest_day_098,
      ruleLabel: 'D ≤ 1.5 → tх.с (0.98)',
      parameterName: 'tх.с (0.98)',
      t_coldest_3days_092: t_3days,
    };
  }
  if (D_val <= 4.0) {
    return {
      t_n: climate.t_coldest_day_092,
      ruleLabel: '1.5 < D ≤ 4.0 → tх.с (0.92)',
      parameterName: 'tх.с (0.92)',
      t_coldest_3days_092: t_3days,
    };
  }
  if (D_val <= 7.0) {
    return {
      t_n: t_3days,
      ruleLabel: '4.0 < D ≤ 7.0 → tх.3 (0.92)',
      parameterName: 'tх.3 (0.92)',
      t_coldest_3days_092: t_3days,
    };
  }
  return {
    t_n: climate.t_coldest_5days_092,
    ruleLabel: 'D > 7.0 → tх.5 (0.92)',
    parameterName: 'tх.5 (0.92)',
    t_coldest_3days_092: t_3days,
  };
}

export interface AppliedVaporBarrierInfo {
  materialId: string;
  name: string;
  shortName: string;
  thicknessMm: number;
  R_p: number;
  mu?: number;
  lambda?: number;
  s?: number;
  density?: number;
  placement: string;
  placementLabel: string;
  isNormativePlacement: boolean;
  isAuto?: boolean;
  isCustom?: boolean;
}

export interface WallMoistureVariantData {
  vaporBarrier: AppliedVaporBarrierInfo | null;
  layers: CalculatedLayer[];
  R_total: number;
  total_R_p: number;
  condensationRisk: boolean;
  moisturePoints: {
    x: number;
    name: string;
    temp: number;
    E: number;
    e: number;
    isMidpoint?: boolean;
    isInsulationMidpoint?: boolean;
  }[];
  crossSectionProfile: CrossSectionTemperaturePoint[];
}

export interface WallCalculationResult {
  construction: WallConstructionDef;
  insulation: InsulationDef;
  alpha_v: number;
  alpha_n: number;
  layers: CalculatedLayer[];
  R_without_insulation: number;
  R_without_ins_symbolic: string;
  R_without_ins_substituted: string;
  delta_insulation_calc: number; // расчетная толщина, м
  delta_ins_symbolic: string;
  delta_ins_substituted: string;
  delta_insulation_adopted: number; // принятая толщина, м
  R_total: number; // фактически принятое термическое сопротивление
  R_total_symbolic: string;
  R_total_substituted: string;
  delta_t_symbolic: string;
  delta_t_substituted: string;
  tau_v_symbolic: string;
  tau_v_substituted: string;
  R_required: number; // требуемое с учетом n
  R_norm_latest: number; // базовое R_т.норм по СН 2.04.02-2020 табл. 7.1
  thermalInertia_D: number;
  heatAssimilation_Yv: number; // коэффициент теплоусвоения внутренней поверхности Y_в, Вт/(м²·°С)
  heatAssimilationCase: 'a' | 'b' | 'v' | 'g'; // случай расчета по Шибеко (5.2)-(5.6)
  heatingIrregularity_m: number; // коэффициент неравномерности теплоотдачи m (табл. 7.1 СП 2.04.01)
  design_t_out: number; // принятая расчетная температура tн (°C)
  designTempRule: string; // правило выбора tн по табл. 6.3 СП 2.04.01-2020
  delta_t_actual: number; // фактический температурный перепад Δtв (стационарный)
  delta_t_norm: number; // нормативный перепад
  tau_v_steady: number; // стационарная τ_в = t_в - Δt_в, °C
  tau_v_min: number; // минимальная температура внутренней поверхности по Шибеко (5.1), °C
  dew_point: number; // точка росы tр
  condensationRisk: boolean;
  needsVaporBarrier: boolean;
  isRCompliant: boolean; // R_т >= R_т.тр (с учетом последних норм СН 2.04.02-2020)
  isCompliant: boolean;
  total_R_p: number; // суммарное сопротивление паропроницанию стены Rп (с учетом 1/37 и 1/77)
  vaporBarrier: AppliedVaporBarrierInfo | null;
  moisturePoints: {
    x: number; // расстояние от внутренней поверхности, м
    name: string;
    temp: number;
    E: number; // упругость насыщения
    e: number; // фактическое парциальное давление
    isMidpoint?: boolean;
    isInsulationMidpoint?: boolean;
  }[];
  crossSectionProfile: CrossSectionTemperaturePoint[];
  unprotectedVariant: WallMoistureVariantData;
  protectedVariant: WallMoistureVariantData | null;
}

export interface RoofCalculationResult {
  construction: RoofConstructionDef;
  insulation: InsulationDef;
  alpha_v: number;
  alpha_n: number;
  hollowCore: {
    height: number;
    voidDiameter: number;
    spacing: number;
    concreteLambda: number; // λ_б по условиям эксплуатации (1.92 А / 2.04 Б)
    concreteS: number; // s_б по условиям эксплуатации (17.98 А / 19.70 Б)
    concreteMu: number; // μ_б (0.03)
    delta_flange_actual: number; // фактическая толщина полки (h - d)/2, м
    airGapMuMode: 'sp_zero' | 'mu_1';
    a_eq: number; // сторона эквивалентного квадрата пустоты, м
    b_rib: number; // ширина ребра, м
    delta_flange_eq: number; // приведенная толщина полки, м
    R_1_rib: number; // сопротивление по сплошному участку R1
    R_2_void: number; // сопротивление по участку с пустотой R2
    R_parallel: number;
    R_perpendicular: number;
    R_slab: number; // приведенное сопротивление многопустотной плиты
    R_rib_worst: number; // сопротивление по сплошному ребру плиты (худшее сечение)
    R_void_section: number; // сопротивление по пустоте плиты
  };
  layers: CalculatedLayer[];
  R_without_insulation: number;
  R_without_ins_symbolic: string;
  R_without_ins_substituted: string;
  delta_insulation_calc: number;
  delta_ins_symbolic: string;
  delta_ins_substituted: string;
  delta_insulation_adopted: number;
  R_total: number; // фактическое сопротивление теплопередаче по пустоте R_0^ф (окр. до 0.01)
  R_total_symbolic: string;
  R_total_substituted: string;
  delta_t_symbolic: string;
  delta_t_substituted: string;
  tau_v_symbolic: string;
  tau_v_substituted: string;
  R_total_reduced?: number; // справочное приведенное сопротивление R_0^прив (с R_пл)
  R_required: number;
  R_norm_latest: number;
  thermalInertia_D: number; // расчетная инерция D_покрытия (минимальная, по пустоте s_возд=0)
  thermalInertia_D_void: number; // D в сечении по пустоте
  thermalInertia_D_rib: number; // D в сечении по ребру
  heatAssimilation_Yv: number; // Y_в активного сечения по Шибеко (5.2)-(5.6)
  heatAssimilationCase: 'a' | 'b' | 'v' | 'g';
  heatingIrregularity_m: number;
  design_t_out: number;
  designTempRule: string; // правило выбора tн по табл. 6.3 СП 2.04.01-2020
  total_R_p: number;
  total_R_p_void: number;
  total_R_p_rib: number;
  needsVaporBarrier: boolean;
  vaporBarrierAdded: boolean;
  vaporBarrier: AppliedVaporBarrierInfo | null;
  delta_t_actual: number;
  delta_t_norm: number;
  tau_v_steady: number;
  tau_v_min: number; // по Шибеко (5.1)
  dew_point: number;
  isRCompliant: boolean;
  isCompliant: boolean;
  moistureCondensationRisk: boolean;
  worstSection: RoofSectionProfileData;
  voidSection: RoofSectionProfileData;
  unprotectedWorstSection: RoofSectionProfileData;
  unprotectedVoidSection: RoofSectionProfileData;
  protectedWorstSection: RoofSectionProfileData;
  protectedVoidSection: RoofSectionProfileData;
  protectedVaporBarrier: AppliedVaporBarrierInfo | null;
  activeSectionType: 'worst' | 'void';
  moisturePoints: {
    x: number;
    name: string;
    temp: number;
    E: number;
    e: number;
    isMidpoint?: boolean;
    isInsulationMidpoint?: boolean;
  }[];
  crossSectionProfile: CrossSectionTemperaturePoint[];
}

export interface BasementCalculationResult {
  construction: BasementConstructionDef;
  insulation: InsulationDef;
  insulationLambda: number; // λ_ут с учетом условий эксплуатации ПТП (А/Б) и ручных правок
  insulationS: number; // s_ут с учетом условий эксплуатации ПТП (А/Б)
  layers: CalculatedLayer[];
  R_without_insulation: number;
  R_without_ins_symbolic: string;
  R_without_ins_substituted: string;
  delta_insulation_calc: number;
  delta_ins_symbolic: string;
  delta_ins_substituted: string;
  delta_insulation_adopted: number;
  R_ptp_calculated: number; // Расчетное по слоям 1/α_в + Σδ/λ + 1/α_н
  R_ptp: number; // Итоговое принятое R_пер (R_ПТП) — расчетное или отредактированное пользователем
  isRManual: boolean; // Флаг ручного редактирования R_ПТП
  R_ptp_symbolic: string;
  R_ptp_substituted: string;
  R_required: number;
  R_ptp_min: number; // Минимальное требуемое сопротивление перекрытия R_min.пер
  R_sanitary_req: number; // Расчетное R_min.пер = [n·(tв − tп.мин)]/(Δt·αв)
  R_norm_table: number; // Справочное значение из таблицы 7.1 СН 2.04.02-2020 (для справки)
  n_crawl_space: number; // Коэффициент положения n = 1,0 (внутреннее ограждение при tп.мин = +5 °C)
  t_p_min: number; // Минимально допустимая температура воздуха в техподполье t_п.мин, °C (по умолч. 5.0)
  delta_t_norm_sanitary: number; // Нормативный перепад Δt_в.п^норм
  isRMinManual: boolean; // Флаг ручного задания пользователем
  R_min_symbolic: string; // Общая символьная формула R_min.пер
  R_min_substituted: string; // Подстановка чисел в формулу R_min.пер
  R_min_formula_expr: string; // Формула и подстановка для R_min.пер
  R_min_sanitary_formula: string; // Полная формула + подстановка для R_min.пер
  alpha_v: number; // α_в.п (по умолч. 8.7 Вт/(м²·°C))
  alpha_n: number; // α_н.п / α_п (по умолч. 17.0 по схеме техподполья, 11 гладкое ж/б, 12 по СП)
  alpha_n_label: string; // Пояснение выбора α_п
  alpha_v_plinth: number; // α_в.цок (по умолч. 17.0 Вт/(м²·°C) по схеме техподполья)
  alpha_n_plinth: number; // α_н.цок (по умолч. 23.0 Вт/(м²·°C))
  isDeltaInsManual: boolean; // Флаг ручного выбора δ_ут
  R_req_actual_tp: number; // Требуемое R_тр.факт при фактической t_п из баланса
  R_req_actual_tp_exact: number;
  R_req_actual_tp_symbolic: string;
  R_req_actual_tp_substituted: string;
  delta_insulation_warm_calc: number; // Расчетная δ_ут.факт при теплом подвале, м (может быть <= 0)
  delta_insulation_warm_recommended: number; // Рекомендуемая δ_ут при теплом подвале (0 или шаг 10 мм), м
  delta_ins_warm_symbolic: string;
  delta_ins_warm_substituted: string;
  isBasementWarm: boolean; // true если t_п > t_п.мин
  canReduceInsulation: boolean; // true если теплый подвал позволяет взять утеплитель тоньше
  total_R_p: number; // суммарное сопротивление паропроницанию перекрытия Rп (1/37 + ΣRпi + 1/77)
  vaporBarrier: AppliedVaporBarrierInfo | null;
  crawlSpaceTemp_t_p: number; // температура воздуха в подполье, °C
  crawlSpaceRH: number; // влажность в подполье, %
  E_p: number; // максимальная упругость пара в подполье E(tп), Па
  e_p: number; // действительная упругость пара в подполье eп, Па
  delta_t_floor: number; // перепад на полу первого этажа
  delta_t_floor_symbolic: string;
  delta_t_floor_substituted: string;
  delta_t_floor_norm: number; // Δt_в.п^норм (2.5 / 2.0 °C)
  tau_v_floor: number;
  tau_v_basement_wall: number; // τ_в^НС (внутренняя поверхность надземной части цоколя)
  tau_n_basement_wall: number; // τ_н^НС (наружная поверхность надземной части цоколя)
  tau_v_plinth_below: number; // τ_в^НСП (подземная часть цоколя, R_1 = 2.1)
  E_tau_plinth_above: number; // E(τ_в^НС), Па
  E_tau_plinth_below: number; // E(τ_в^НСП), Па
  R_plinth_symbolic: string;
  R_plinth_substituted: string;
  tau_v_plinth_above_symbolic: string;
  tau_v_plinth_above_substituted: string;
  tau_n_plinth_above_symbolic: string;
  tau_n_plinth_above_substituted: string;
  tau_v_plinth_below_symbolic: string;
  tau_v_plinth_below_substituted: string;
  dew_point_basement: number;
  isCondensationOnWall: boolean;
  isRCompliant: boolean;
  isCompliant: boolean;
  moistureCondensationRisk: boolean;
  moisturePoints: {
    x: number;
    name: string;
    temp: number;
    E: number;
    e: number;
    isMidpoint?: boolean;
    isInsulationMidpoint?: boolean;
  }[];
  crossSectionProfile: CrossSectionTemperaturePoint[];
  thermalBalanceMin: BasementThermalBalanceResult; // Баланс №1 (предварительный с R_min.пер)
  thermalBalance: BasementThermalBalanceResult; // Баланс №2 (окончательный с учетом утеплителя R_ПТП)
}

export interface WindowZoneRow {
  code: string; // "1'", "1''", ..., "9", "I", "II"
  name: string;
  kind: 'opaque' | 'glazing';
  widthMm: number;
  heightMm: number;
  formulaText: string;
  area_m2: number;
  R_zone: number;
  F_over_R: number;
}

export interface FloorWindowPermeability {
  floor: number;
  H_building: number; // высота здания H, м (рис. 6.4 Шибеко)
  height: number; // высота центра окна h_i, м
  k_i: number; // ветровой коэффициент (Приложение М, интерполяция)
  delta_p_grav: number; // гравитационная составляющая, Па
  delta_p_wind: number; // ветровая составляющая, Па
  delta_p: number; // суммарная разность давлений Δp_i, Па
  G_v_required: number; // нормативная воздухопроницаемость G_норм = 10.0 кг/(м²·ч)
  R_v_required: number; // требуемое сопротивление воздухопроницанию R_в.тр, м²·ч/кг
  R_v_max: number; // верхняя граница 1.2 * R_в.тр, м²·ч/кг
  windowClass: 'А' | 'Б' | 'В' | 'Г' | 'Д';
  windowClassRangeText: string; // точное назначение класса по табл. 6.4 Шибеко
}

export interface WindowCalculationResult {
  windowDef: WindowVariantDef;
  area_total: number; // м²
  area_transparent: number; // м²
  area_opaque: number; // м²
  R_opaque: number;
  R_transparent: number;
  F_over_R_opaque: number;
  F_over_R_transparent: number;
  sum_F_over_R: number;
  R_actual: number;
  R_norm: number;
  isCompliant: boolean;
  zones: WindowZoneRow[]; // Таблица 6.2 (Шибеко)
  terrainType: WindTerrainType;
  recommendedTerrainType: WindTerrainType; // Автоматический тип местности по городу строительства
  terrainReason: string; // Пояснение к выбору типа местности по городу
  isTerrainManual: boolean; // Был ли тип местности изменен вручную
  h_plinth: number; // высота цоколя h_цок, м (связана с разделом подвала)
  buildingDepth: number; // глубина здания d (= B из подвала), м
  H_over_d: number; // отношение H / d для интерполяции c_п
  floorHeight: number; // высота этажа H_эт (по умолч. 3.0 м)
  hasAttic: boolean; // наличие чердака (+2.0 м)
  atticHeight: number; // высота чердака (2.0 м или 0 м)
  shaftHeight: number; // высота вытяжной шахты (по умолч. 0.7 м)
  atticShaftHeight: number; // чердак + шахта (2.7 м с чердаком или 0.7 м без чердака)
  H_building: number; // H = h_цок + N·H_эт + (2.0 при наличии чердака) + 0.7
  rho_n: number;
  rho_v: number;
  delta_rho: number;
  v_sr: number;
  c_n: number; // +0.8
  c_p: number; // по СН 2.01.05-2019 (-0.3..-0.7) или -0.6
  autoAerodynamicByHd: boolean;
  delta_c: number; // c_н - c_п
  isManualDeltaC: boolean; // Задан ли свой c_н - c_п вручную
  G_norm: number; // 10.0 кг/(м²·ч)
  floors: FloorWindowPermeability[]; // Таблицы 6.3 и 6.4 (Шибеко)
}

export interface NormativeRCheck {
  id: 'wall' | 'roof' | 'basement' | 'window';
  tabId: 'wall' | 'roof' | 'basement' | 'windows';
  title: string;
  constructionCode: string;
  R_actual: number;
  R_required: number;
  R_norm_base: number; // базовое R_т.норм по СН 2.04.02-2020 табл. 7.1
  deficit: number; // max(0, R_required - R_actual), м²·°С/Вт
  isRCompliant: boolean;
  isSurfaceTempCompliant: boolean;
  isFullyCompliant: boolean;
  normReference: string;
  warningMessage: string | null;
  recommendation: string | null;
}

export interface FullCourseworkCalculation {
  cipher: DecodedCipher;
  climate: ClimateCity;
  internalConditions: {
    t_v: number;
    phi_v: number;
    e_v: number;
    E_v: number;
    dew_point: number;
    zone: string;
    humidityRegime: HumidityRegime;
    humidityRegimeName: string;
    exploitationConditions: 'А' | 'Б';
    operatingConditionMode: 'auto' | 'A' | 'B';
    basementExploitationConditions: 'А' | 'Б'; // Условия эксплуатации ПТП по Примечанию к табл. 5.2 СП 2.04.01-2020
    basementOperatingConditionMode: 'auto' | 'A' | 'B';
    buildingTypeId: BuildingTypeId;
    buildingTypeName: string;
    roundTemperaturesToOneDecimal: boolean;
  };
  wall: WallCalculationResult;
  roof: RoofCalculationResult;
  basement: BasementCalculationResult;
  window: WindowCalculationResult;
  normativeChecks: NormativeRCheck[];
  normativeWarnings: NormativeRCheck[];
  summary: {
    totalCompliance: boolean;
    gradePoints: number;
  };
}

// -------------------------------------------------------------
// ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ ПО МЕТОДИКЕ А. С. ШИБЕКО (2018, разд. 5)
// И СП 2.04.01-2020 (п. 7.5, п. 7.9, формулы 5.1–5.6 / 7.9)
// -------------------------------------------------------------

/**
 * Расчет коэффициента теплоусвоения внутренней поверхности многослойного ограждения Y_в, Вт/(м²·°С)
 * по формулам (5.2)–(5.6) пособия А. С. Шибеко (2018, стр. 40–41) и п. 7.5 СП 2.04.01-2020.
 * Слои должны передаваться строго от ВНУТРЕННЕЙ поверхности к НАРУЖНОЙ.
 */
export function calculateSurfaceHeatAssimilation(
  layers: { R_exact: number; s: number; D_exact: number }[],
  alpha_n: number = ALPHA_N.exterior
): { Y_v: number; caseUsed: 'a' | 'b' | 'v' | 'g'; nLayers: number } {
  const activeLayers = layers.filter((l) => l.R_exact > 0);
  if (activeLayers.length === 0) {
    return { Y_v: +alpha_n.toFixed(2), caseUsed: 'g', nLayers: 0 };
  }

  let cumD = 0;
  let cutIndex = -1;
  for (let i = 0; i < activeLayers.length; i++) {
    cumD += activeLayers[i].D_exact;
    if (cumD >= 1.0) {
      cutIndex = i;
      break;
    }
  }

  // Случай а): D_1 >= 1 -> Y_в = s_1 (ф. 5.2)
  if (cutIndex === 0) {
    return {
      Y_v: +activeLayers[0].s.toFixed(2),
      caseUsed: 'a',
      nLayers: 1,
    };
  }

  // Случаи б) и в): D_1 + ... + D_n >= 1 (ф. 5.3–5.5)
  if (cutIndex > 0) {
    let Y = activeLayers[cutIndex].s;
    for (let j = cutIndex - 1; j >= 0; j--) {
      const { R_exact, s } = activeLayers[j];
      Y = (R_exact * s * s + Y) / (1 + R_exact * Y);
    }
    return {
      Y_v: +Y.toFixed(2),
      caseUsed: cutIndex === 1 ? 'b' : 'v',
      nLayers: cutIndex + 1,
    };
  }

  // Случай г): суммарная тепловая инерция D < 1 (ф. 5.6 и обратная рекурсия 5.5)
  let Y = alpha_n;
  for (let j = activeLayers.length - 1; j >= 0; j--) {
    const { R_exact, s } = activeLayers[j];
    Y = (R_exact * s * s + Y) / (1 + R_exact * Y);
  }
  return {
    Y_v: +Y.toFixed(2),
    caseUsed: 'g',
    nLayers: activeLayers.length,
  };
}

/**
 * Расчет температуры внутренней поверхности ограждающей конструкции τ_в, °C.
 * При стационарной теплопередаче (без коэффициента неравномерности отопления m = 0):
 *   τ_в = t_в - (t_в - t_н) / (R_0 · α_в)
 * При явном задании m > 0 учитывает слагаемое m / Y_в по формуле (5.1) А. С. Шибеко.
 */
export function calculateShibekoMinSurfaceTemp(
  t_v: number,
  t_n: number,
  R_0_exact: number,
  alpha_v: number,
  Y_v: number,
  m: number = 0
): { tau_v_min: number; tau_v_steady: number; delta_t_steady: number; delta_t_shibeko: number } {
  const safeR = Math.max(0.01, R_0_exact);
  const safeYv = Math.max(0.1, Y_v);
  const dtSteadyExact = (t_v - t_n) / (safeR * alpha_v);
  const dtShibekoExact = m > 0 ? ((1 / alpha_v + m / safeYv) * (t_v - t_n)) / safeR : dtSteadyExact;
  return {
    delta_t_steady: +dtSteadyExact.toFixed(2),
    delta_t_shibeko: +dtShibekoExact.toFixed(2),
    tau_v_steady: +(t_v - dtSteadyExact).toFixed(2),
    tau_v_min: +(t_v - dtShibekoExact).toFixed(2),
  };
}

// -------------------------------------------------------------
// РАСЧЕТ ТЕПЛОФИЗИКИ КУРСОВОЙ РАБОТЫ
// -------------------------------------------------------------

export function calculateCoursework(inputCipher: DecodedCipher | Partial<DecodedCipher>): FullCourseworkCalculation {
  const cipher: DecodedCipher = {
    ...DEFAULT_CIPHER,
    ...inputCipher,
    rawCipher: inputCipher.rawCipher || DEFAULT_CIPHER.rawCipher,
  };
  const baseClimate = getCityClimate(cipher.cityCode || 'Г27');
  const ov = cipher.overrides || {};
  const roundTempToOne = ov.roundTemperaturesToOneDecimal ?? true;
  const roundT = (t: number): number => (roundTempToOne ? +t.toFixed(1) : +t.toFixed(2));
  const fmtF = (val: number, maxDec = 4): string =>
    Number(val.toFixed(maxDec)).toString().replace('.', ',');

  // Определение нормативного типа здания
  const bTypeLower = cipher.buildingType?.toLowerCase() || '';
  const bTypeKey: BuildingTypeId =
    ov.buildingTypeId ||
    cipher.buildingTypeId ||
    (bTypeLower.includes('детск') || bTypeLower.includes('сад') || bTypeLower.includes('ясли')
      ? 'kindergarten'
      : bTypeLower.includes('школ') || bTypeLower.includes('поликлиник') || bTypeLower.includes('диспансер')
      ? 'school'
      : bTypeLower.includes('больниц') || bTypeLower.includes('стационар') || bTypeLower.includes('лечебн')
      ? 'hospital'
      : bTypeLower.includes('влажн') || bTypeLower.includes('мокр') || bTypeLower.includes('бассейн') || bTypeLower.includes('баня')
      ? 'wet_industrial'
      : bTypeLower.includes('склад') || bTypeLower.includes('сельхоз') || bTypeLower.includes('с-х')
      ? 'warehouse'
      : bTypeLower.includes('производств') || bTypeLower.includes('цех')
      ? 'industrial'
      : bTypeLower.includes('адм') || bTypeLower.includes('офис')
      ? 'administrative'
      : bTypeLower.includes('общественн') || bTypeLower.includes('учебн')
      ? 'public'
      : 'residential');
  const bTypeDef = BUILDING_TYPES[bTypeKey] || BUILDING_TYPES.residential;

  // Эффективные климатические параметры (с поддержкой переопределения по СП 2.04.04-2026 или Шибеко)
  const climate: ClimateCity = {
    ...baseClimate,
    t_coldest_5days_092: ov.t_coldest_5days_092 ?? baseClimate.t_coldest_5days_092,
    t_coldest_day_098: ov.t_coldest_day_098 ?? baseClimate.t_coldest_day_098,
    t_coldest_day_092: ov.t_coldest_day_092 ?? baseClimate.t_coldest_day_092,
    wind_speed_winter: ov.wind_speed_winter ?? baseClimate.wind_speed_winter,
    t_heating_period: ov.t_heating_period ?? baseClimate.t_heating_period,
    duration_heating_period: ov.duration_heating_period ?? baseClimate.duration_heating_period,
    rh_heating_period: ov.rh_heating_period ?? baseClimate.rh_heating_period,
  };

  // 1. Внутренние параметры (СП 2.04.01-2020)
  const t_v = ov.t_indoor ?? bTypeDef.default_t_v;
  const phi_v = ov.phi_indoor ?? bTypeDef.default_phi_v;
  const E_v = getSaturatedVaporPressure(t_v);
  const e_v_exact = (phi_v / 100) * E_v;
  const e_v = +e_v_exact.toFixed(2);
  const dew_point_internal = getDewPoint(e_v_exact);

  // Определение влажностного режима помещения по таблице 5.1 СП 2.04.01-2020
  const humidityRegime = determineHumidityRegime(t_v, phi_v);

  // Определение условий эксплуатации по таблице 5.2 СП 2.04.01-2020 (Беларусь - зона 2 / нормальная)
  const autoCondition = determineOperatingCondition(humidityRegime, 'normal');
  const opMode: 'auto' | 'A' | 'B' = ov.operatingConditionMode || 'auto';
  const expCond: 'А' | 'Б' = 
    opMode === 'A' 
      ? 'А' 
      : opMode === 'B' 
        ? 'Б' 
        : ov.operatingConditionOverride === 'A'
          ? 'А'
          : ov.operatingConditionOverride === 'B'
            ? 'Б'
            : (autoCondition === 'A' ? 'А' : 'Б');

  // Примечание к таблице 5.2 СП 2.04.01-2020 для перекрытий над техподпольями и подвалами (ПТП):
  // при сухом И нормальном влажностных режимах принимаются условия эксплуатации А
  const autoBasementCondition = determineBasementOperatingCondition(humidityRegime);
  const basementOpMode: 'auto' | 'A' | 'B' = ov.basementOperatingConditionMode || 'auto';
  const basementExpCond: 'А' | 'Б' =
    basementOpMode === 'A'
      ? 'А'
      : basementOpMode === 'B'
        ? 'Б'
        : (autoBasementCondition === 'A' ? 'А' : 'Б');

  // Коэффициенты теплоотдачи (с раздельным переопределением по конструкциям)
  const alpha_v_wall = ov.alpha_v_wall ?? ov.alpha_v ?? bTypeDef.alpha_v;
  const alpha_n_wall = ov.alpha_n_wall ?? ov.alpha_n_ext ?? ov.alpha_n ?? ALPHA_N.exterior;
  const alpha_v_roof = ov.alpha_v_roof ?? ov.alpha_v ?? bTypeDef.alpha_v;
  const alpha_n_roof = ov.alpha_n_roof ?? ov.alpha_n_ext ?? ov.alpha_n ?? ALPHA_N.exterior;

  // Утеплитель с учетом условий эксплуатации А/Б
  const insDef = INSULATION_VARIANTS[cipher.insulationCode] || INSULATION_VARIANTS['У11'];
  const insLambda = ov.wallInsulationConductivity ?? (expCond === 'А' ? insDef.lambda_A : insDef.lambda_B);
  const insS = expCond === 'А' ? insDef.s_A : insDef.s_B;

  // Вспомогательная функция получения теплопроводности λ, плотности ρ и паропроницаемости μ
  const getMaterialData = (matId?: string, isInsulation?: boolean, cond: 'А' | 'Б' = expCond) => {
    if (isInsulation || matId === 'insulation') {
      return {
        name: insDef.name,
        density: insDef.density,
        lambda: cond === expCond ? insLambda : (cond === 'А' ? insDef.lambda_A : insDef.lambda_B),
        s: cond === 'А' ? insDef.s_A : insDef.s_B,
        mu: insDef.mu,
      };
    }
    if (matId && MATERIALS[matId]) {
      const mat = MATERIALS[matId];
      return {
        name: mat.name,
        density: mat.density,
        lambda: cond === 'А' ? mat.lambda_A : mat.lambda_B,
        s: cond === 'А' ? mat.s_A : mat.s_B,
        mu: mat.mu,
      };
    }
    return {
      name: 'Материал слоя',
      density: 1800,
      lambda: 0.81,
      s: 9.9,
      mu: 0.11,
    };
  };

  // -------------------------------------------------------------
  // 2. РАСЧЕТ НАРУЖНОЙ СТЕНЫ
  // -------------------------------------------------------------
  const wallDef = WALL_CONSTRUCTIONS[cipher.wallCode] || WALL_CONSTRUCTIONS['С11'];

  // Исходные слои стены: либо кастомные от пользователя, либо стандартные из справочника
  // Исключаем случайно попавшие слои пароизоляции — пароизоляция управляется строго через wallVaporBarrier
  const filteredWallCustomLayers = (ov.wallCustomLayers || []).filter(
    (cl) => !cl.isVaporBarrier && !cl.name.toLowerCase().startsWith('пароизоляция')
  );
  const wallLayersConfig = (filteredWallCustomLayers.length > 0)
    ? filteredWallCustomLayers.map((cl, i) => ({
        name: cl.name,
        materialName: cl.materialName,
        thickness: cl.thickness,
        isInsulation: Boolean(cl.isInsulation || cl.name.toLowerCase().includes('утепл')),
        materialId: cl.isInsulation ? 'insulation' : (cl.materialId || `custom_${i}`),
        customLambda: cl.lambda,
        customS: cl.s,
        customMu: cl.mu,
      }))
    : wallDef.layers.map((l) => ({
        ...l,
        materialName: undefined as string | undefined,
        customLambda: undefined as number | undefined,
        customS: undefined as number | undefined,
        customMu: undefined as number | undefined,
      }));

  const wallInsLayers = wallLayersConfig.filter((l) => l.isInsulation || l.materialId === 'insulation');

  // Вспомогательная проверка: является ли пользовательский слой замкнутой воздушной прослойкой (R_в.п = 0,15 по табл. Д.1 СП 2.04.01-2020)
  const isAirGapLayerEntry = (l: { name?: string; materialName?: string; materialId?: string }) => {
    const nm = `${l.name || ''} ${l.materialName || ''} ${l.materialId || ''}`.toLowerCase();
    return nm.includes('воздушн') && (nm.includes('прослойк') || nm.includes('пустот'));
  };
  const R_air_gap_table = ov.hollowCoreSlab?.R_zvp ?? 0.15;

  // Вычисляем сопротивление без утеплителя
  let R_without_ins = 1 / alpha_v_wall + 1 / alpha_n_wall;
  const wallWithoutInsTerms: string[] = [`1/${fmtF(alpha_v_wall, 1)}`];
  for (const l of wallLayersConfig) {
    if (!l.isInsulation && l.materialId !== 'insulation') {
      if (isAirGapLayerEntry(l)) {
        R_without_ins += R_air_gap_table;
        wallWithoutInsTerms.push(fmtF(R_air_gap_table, 2));
      } else {
        const lambda = l.customLambda ?? getMaterialData(l.materialId).lambda;
        R_without_ins += l.thickness / lambda;
        wallWithoutInsTerms.push(`${fmtF(l.thickness, 4)}/${fmtF(lambda, 4)}`);
      }
    }
  }
  wallWithoutInsTerms.push(`1/${fmtF(alpha_n_wall, 1)}`);
  const wall_R_without_ins_symbolic = 'R_без ут = 1/α_в + Σ(δ_i / λ_i) + 1/α_н';
  const wall_R_without_ins_substituted = `${wallWithoutInsTerms.join(' + ')} = ${fmtF(R_without_ins, 3)} м²·°C/Вт`;

  // Требуемое сопротивление с учетом повышающего коэффициента n
  const n_wall = ov.n_wall ?? wallDef.increasingFactor_n;
  const R_norm_wall = ov.R_norm_wall ?? bTypeDef.R_norm_wall;
  const R_wall_req = +(R_norm_wall * n_wall).toFixed(2);

  // Если пользователь задал кастомные слои стены с утеплителем, учитываем и толщину, и λ утеплителя
  const customWallInsLayer =
    filteredWallCustomLayers.length > 0
      ? filteredWallCustomLayers.find(
          (cl) => cl.isInsulation || cl.name.toLowerCase().includes('утепл')
        )
      : undefined;
  const customWallInsTotalThickness =
    wallInsLayers.length > 0 && filteredWallCustomLayers.length > 0
      ? wallInsLayers.reduce((sum, l) => sum + (l.thickness > 0 ? l.thickness : 0), 0)
      : 0;
  const effectiveWallInsLambda =
    ov.wallInsulationConductivity ??
    (customWallInsLayer && customWallInsLayer.lambda > 0 ? customWallInsLayer.lambda : insLambda);

  // Требуемая толщина утеплителя
  const delta_wall_ins_calc = (R_wall_req - R_without_ins) * effectiveWallInsLambda;
  const wall_delta_ins_symbolic = 'δ_ут.расч = (R_т.тр − R_без ут) · λ_ут';
  const wall_delta_ins_substituted = `(${fmtF(R_wall_req, 2)} − ${fmtF(R_without_ins, 3)}) · ${fmtF(effectiveWallInsLambda, 4)} = ${fmtF(delta_wall_ins_calc, 4)} м (${fmtF(delta_wall_ins_calc * 1000, 1)} мм)`;

  // Округляем до 1 см вверх (кратно 0.01 м) без отрицательных значений либо берем переопределение
  const delta_wall_ins_adopted =
    ov.wallInsulationThickness !== undefined
      ? Math.max(0, ov.wallInsulationThickness)
      : customWallInsTotalThickness > 0
      ? +customWallInsTotalThickness.toFixed(3)
      : delta_wall_ins_calc <= 0
      ? 0
      : +(Math.ceil(delta_wall_ins_calc * 100) / 100).toFixed(2);

  // Фактическое термическое сопротивление (точное и округленное)
  // Учет выбираемого или пользовательского слоя пароизоляции для наружной стены
  // (по нормам СП 2.04.01-2020 п. 10.6 по умолчанию укладывается с теплой стороны перед утеплителем,
  // но пользователь может изменить расположение)
  let wallVaporBarrierInfo: AppliedVaporBarrierInfo | null = null;
  let wallVbLayer: CalculatedLayer | null = null;
  let wallVbRExact = 0;
  let wallVbRpExact = 0;
  const wallVbPlacementOpt = getWallPlacementOption(ov.wallVaporBarrier?.placement);
  const resolvedWallVb = resolveVaporBarrier(ov.wallVaporBarrier);
  if (resolvedWallVb) {
    const thkM = resolvedWallVb.thicknessMm / 1000;
    wallVbRExact = thkM / resolvedWallVb.lambda;
    wallVbRpExact = resolvedWallVb.R_p;
    const rVb = +wallVbRExact.toFixed(4);
    const dVb = +(wallVbRExact * resolvedWallVb.s).toFixed(3);
    wallVbLayer = {
      name: `Пароизоляция (${resolvedWallVb.shortName}, δ=${resolvedWallVb.thicknessMm} мм)`,
      materialName: resolvedWallVb.name,
      density: resolvedWallVb.density,
      thickness: thkM,
      lambda: resolvedWallVb.lambda,
      R: rVb,
      s: resolvedWallVb.s,
      D: dVb,
      mu: resolvedWallVb.mu,
      R_p: resolvedWallVb.R_p,
      tempInside: 0,
      tempOutside: 0,
      E_inside: 0,
      E_outside: 0,
      e_inside: 0,
      e_outside: 0,
      isVaporBarrier: true,
    };
    wallVaporBarrierInfo = {
      materialId: resolvedWallVb.materialId,
      name: resolvedWallVb.name,
      shortName: resolvedWallVb.shortName,
      thicknessMm: resolvedWallVb.thicknessMm,
      R_p: resolvedWallVb.R_p,
      mu: resolvedWallVb.mu,
      lambda: resolvedWallVb.lambda,
      s: resolvedWallVb.s,
      density: resolvedWallVb.density,
      placement: wallVbPlacementOpt.id,
      placementLabel: wallVbPlacementOpt.label,
      isNormativePlacement: wallVbPlacementOpt.isNormative,
      isAuto: false,
      isCustom: resolvedWallVb.isCustom,
    };
  }

  const R_wall_ins_sum_exact =
    wallInsLayers.length > 1
      ? wallInsLayers.reduce((acc, l) => {
          const d = l.thickness > 0 ? l.thickness : delta_wall_ins_adopted;
          const lam = l.customLambda ?? effectiveWallInsLambda;
          return acc + d / lam;
        }, 0)
      : delta_wall_ins_adopted / effectiveWallInsLambda;

  const R_wall_total_exact = R_without_ins + R_wall_ins_sum_exact + wallVbRExact;
  const R_wall_total = +R_wall_total_exact.toFixed(2);

  // Определяем индекс вставки слоя пароизоляции стены по выбранному расположению
  const firstWallInsIdx = wallLayersConfig.findIndex(
    (l) => l.isInsulation || l.materialId === 'insulation'
  );
  let wallVbInsertIndex = firstWallInsIdx >= 0 ? firstWallInsIdx : wallLayersConfig.length;
  if (wallVbPlacementOpt.id === 'inner_surface') {
    wallVbInsertIndex = 0;
  } else if (wallVbPlacementOpt.id === 'after_layer_1') {
    wallVbInsertIndex = Math.min(1, wallLayersConfig.length);
  } else if (wallVbPlacementOpt.id === 'after_layer_2') {
    wallVbInsertIndex = Math.min(2, wallLayersConfig.length);
  } else if (wallVbPlacementOpt.id === 'after_layer_3') {
    wallVbInsertIndex = Math.min(3, wallLayersConfig.length);
  } else if (wallVbPlacementOpt.id === 'after_layer_4') {
    wallVbInsertIndex = Math.min(4, wallLayersConfig.length);
  }

  // Расчет слоев для тепловой инерции D (храним также точные некругленные R_exact, D_exact, Rp_exact)
  let D_wall_exact = 0;
  const wallLayersCalculated: CalculatedLayer[] = [];
  const wallLayersExactMeta: { R_exact: number; s: number; D_exact: number; Rp_exact: number }[] = [];

  const pushWallVbLayer = () => {
    if (!wallVbLayer) return;
    const dVbExact = wallVbRExact * wallVbLayer.s;
    D_wall_exact += dVbExact;
    wallLayersCalculated.push(wallVbLayer);
    wallLayersExactMeta.push({
      R_exact: wallVbRExact,
      s: wallVbLayer.s,
      D_exact: dVbExact,
      Rp_exact: wallVbRpExact,
    });
  };

  wallLayersConfig.forEach((l, idx) => {
    if (wallVbLayer && idx === wallVbInsertIndex) {
      pushWallVbLayer();
    }

    const isIns = l.isInsulation || l.materialId === 'insulation';
    const d = isIns
      ? (wallInsLayers.length === 1 || l.thickness <= 0 ? delta_wall_ins_adopted : l.thickness)
      : l.thickness;
    const baseMat = getMaterialData(l.materialId, isIns);
    const lambda = isIns ? (l.customLambda ?? effectiveWallInsLambda) : (l.customLambda ?? baseMat.lambda);
    const s = l.customS ?? baseMat.s;
    const mu = l.customMu ?? baseMat.mu;

    const isAirGapWall = !isIns && isAirGapLayerEntry(l);
    const R_exact = isAirGapWall ? R_air_gap_table : d / lambda;
    const D_exact = isAirGapWall ? 0 : R_exact * s;
    const Rp_exact = isAirGapWall ? d : mu > 0 ? d / mu : 0;

    const R_layer = +R_exact.toFixed(4);
    const D_layer = +D_exact.toFixed(3);
    const R_p_layer = +Rp_exact.toFixed(4);
    D_wall_exact += D_exact;

    wallLayersCalculated.push({
      name: l.name,
      materialId: l.materialId,
      materialName: l.materialName || (isIns ? insDef.name : baseMat.name),
      density: isAirGapWall ? 0 : baseMat.density,
      thickness: d,
      lambda: isAirGapWall ? +(d / R_air_gap_table).toFixed(3) : lambda,
      R: R_layer,
      s: isAirGapWall ? 0 : s,
      D: D_layer,
      mu: isAirGapWall ? 1 : mu,
      R_p: R_p_layer,
      tempInside: 0,
      tempOutside: 0,
      E_inside: 0,
      E_outside: 0,
      e_inside: 0,
      e_outside: 0,
      isAirGap: isAirGapWall || undefined,
    });
    wallLayersExactMeta.push({
      R_exact,
      s,
      D_exact,
      Rp_exact,
    });
  });

  if (wallVbLayer && wallVbInsertIndex >= wallLayersConfig.length) {
    pushWallVbLayer();
  }
  const D_wall = +D_wall_exact.toFixed(2);

  // Выбор расчетной зимней температуры tн по тепловой инерции D (табл. 6.3 СП 2.04.01-2020)
  const getDesignOutTempInfo = (D_val: number) =>
    selectDesignWinterTemp(D_val, climate, ov.designTemperatureMode, ov.customDesignTemp);

  const wallDesignTempInfo = getDesignOutTempInfo(D_wall);
  const t_n_design = wallDesignTempInfo.t_n;

  // Расчет температуры внутренней поверхности без коэффициента неравномерности отопления m (m = 0):
  //   τ_в = t_в - (t_в - t_н) / (R_0 · α_в), используя округленное до 0,01 R_0
  const heatingM = 0;
  const wallYvInfo = calculateSurfaceHeatAssimilation(wallLayersExactMeta, alpha_n_wall);
  const wallTempCalc = calculateShibekoMinSurfaceTemp(
    t_v,
    t_n_design,
    R_wall_total,
    alpha_v_wall,
    wallYvInfo.Y_v,
    heatingM
  );
  const delta_t_wall = wallTempCalc.delta_t_steady;
  const tau_v_wall_steady = wallTempCalc.tau_v_steady;
  const tau_v_wall = wallTempCalc.tau_v_steady;

  // Температуры и парциальные давления по слоям стены (метод К. Ф. Фокина / Шибеко ф. 7.1–7.7)
  // Используем округленные до 0,01 значения R_0 и R_п, а E_x вычисляем строго по округленной температуре t_x
  const R_pv = 1 / 37;
  const R_pn = 1 / 77;
  const t_n_moisture = climate.t_heating_period;
  const q_wall_heat = (t_v - t_n_moisture) / R_wall_total;
  const q_wall_winter = (t_v - t_n_design) / R_wall_total;

  const total_R_p_wall_exact = R_pv + wallLayersExactMeta.reduce((sum, m) => sum + m.Rp_exact, 0) + R_pn;
  const total_R_p_wall = +total_R_p_wall_exact.toFixed(2);
  const e_n_exact = (climate.rh_heating_period / 100) * getSaturatedVaporPressure(t_n_moisture);
  const e_n = +e_n_exact.toFixed(2);

  const tau_v_h_exact = t_v - q_wall_heat * (1 / alpha_v_wall);
  let currentTemp = roundT(tau_v_h_exact);
  let current_e = +(e_v_exact - ((e_v_exact - e_n_exact) / total_R_p_wall) * R_pv).toFixed(2);
  const wallMoisturePoints: {
    x: number;
    name: string;
    temp: number;
    E: number;
    e: number;
    isMidpoint?: boolean;
  }[] = [
    {
      x: 0,
      name: 'Внутренняя поверхность',
      temp: currentTemp,
      E: getSaturatedVaporPressure(currentTemp),
      e: current_e,
    },
  ];

  let cumulativeX = 0;
  let cumR_m = 1 / alpha_v_wall;
  let cumRp_m = R_pv;
  wallLayersCalculated.forEach((l, idx) => {
    const meta = wallLayersExactMeta[idx];
    l.tempInside = currentTemp;
    l.e_inside = current_e;
    l.E_inside = getSaturatedVaporPressure(currentTemp);

    const isIns = Boolean(
      l.name.toLowerCase().includes('утепл') ||
      l.materialName.toLowerCase().includes('утепл') ||
      l.materialName.toLowerCase().includes('вата') ||
      l.materialName.toLowerCase().includes('пенополистирол') ||
      (l.lambda <= 0.08 && l.thickness >= 0.03)
    );

    // Если это утеплитель, вставляем точку в середине утеплителя
    if (isIns) {
      const halfR = meta.R_exact / 2;
      const halfRp = meta.Rp_exact / 2;
      const midTempExact = t_v - q_wall_heat * (cumR_m + halfR);
      const midTemp = roundT(midTempExact);
      const mid_e = +(e_v_exact - ((e_v_exact - e_n_exact) / total_R_p_wall) * (cumRp_m + halfRp)).toFixed(2);
      const mid_E = getSaturatedVaporPressure(midTemp);
      wallMoisturePoints.push({
        x: +(cumulativeX + l.thickness / 2).toFixed(3),
        name: `Середина утеплителя (${Math.round((l.thickness * 1000) / 2)} мм)`,
        temp: midTemp,
        E: mid_E,
        e: mid_e,
        isMidpoint: true,
      });
    }

    cumR_m += meta.R_exact;
    cumRp_m += meta.Rp_exact;
    const nextTempExact = t_v - q_wall_heat * cumR_m;
    currentTemp = roundT(nextTempExact);
    current_e = +(e_v_exact - ((e_v_exact - e_n_exact) / total_R_p_wall) * cumRp_m).toFixed(2);

    l.tempOutside = currentTemp;
    l.e_outside = current_e;
    l.E_outside = getSaturatedVaporPressure(currentTemp);

    cumulativeX += l.thickness;
    wallMoisturePoints.push({
      x: +cumulativeX.toFixed(3),
      name: `Граница слоя: ${l.name}`,
      temp: currentTemp,
      E: l.E_outside,
      e: l.e_outside,
    });
  });

  const wallCondensation = wallMoisturePoints.some((p) => p.e >= p.E);

  // Таблица температур по расчетному сечению наружной стены (с формульными разложениями ΣR и ΣRп)
  const wallCrossSection: CrossSectionTemperaturePoint[] = [];

  // Сечение 0: Внутренний воздух
  wallCrossSection.push({
    index: 0,
    planeName: 'Внутренний воздух tв',
    layerName: 'Воздушная среда помещения',
    coord_x_mm: 0,
    thickness_mm: 0,
    R_layer: 0,
    R_cumulative: 0,
    R_p_cumulative: 0,
    temp_winter: t_v,
    temp_heating: t_v,
    E_sat: getSaturatedVaporPressure(t_v),
    e_partial: e_v,
    delta_margin: +(getSaturatedVaporPressure(t_v) - e_v).toFixed(1),
  });

  // Сечение 1: Внутренняя поверхность (пограничный слой 1/alpha_v)
  const R_alpha_v_val = +(1 / alpha_v_wall).toFixed(4);
  const tau_v_w = roundT(t_v - q_wall_winter * (1 / alpha_v_wall));
  const tau_v_h = roundT(tau_v_h_exact);
  const E_tau_v = getSaturatedVaporPressure(tau_v_h);
  const e_tau_v = +(e_v_exact - ((e_v_exact - e_n_exact) / total_R_p_wall) * R_pv).toFixed(2);
  const wallRTerms: string[] = [`1/${fmtF(alpha_v_wall, 1)}`];
  const wallRpTerms: string[] = ['1/37'];
  wallCrossSection.push({
    index: 1,
    planeName: 'Внутренняя поверхность τв',
    layerName: 'Пограничный слой теплоотдачи (1/αв)',
    coord_x_mm: 0,
    thickness_mm: 0,
    R_layer: R_alpha_v_val,
    R_cumulative: R_alpha_v_val,
    R_p_cumulative: +R_pv.toFixed(3),
    temp_winter: tau_v_w,
    temp_heating: tau_v_h,
    E_sat: E_tau_v,
    e_partial: e_tau_v,
    delta_margin: +(E_tau_v - e_tau_v).toFixed(1),
    rTermExpr: wallRTerms.join(' + '),
    rpTermExpr: wallRpTerms.join(' + '),
  });

  let cumWallX = 0;
  let cumWallR = 1 / alpha_v_wall;
  let cumWallRp = R_pv;
  let sectionIndex = 2;

  wallLayersCalculated.forEach((layer, idx) => {
    const meta = wallLayersExactMeta[idx];
    const isLastLayer = idx === wallLayersCalculated.length - 1;
    const isIns = Boolean(
      layer.name.toLowerCase().includes('утепл') ||
      layer.materialName.toLowerCase().includes('утепл') ||
      layer.materialName.toLowerCase().includes('вата') ||
      layer.materialName.toLowerCase().includes('пенополистирол') ||
      (layer.lambda <= 0.08 && layer.thickness >= 0.03)
    );

    // Если это утеплитель, вставляем точку в середине слоя
    if (isIns) {
      const halfX_mm = (layer.thickness * 1000) / 2;
      const halfR = meta.R_exact / 2;
      const halfRp = meta.Rp_exact / 2;
      const midCumX = cumWallX + halfX_mm;
      const midCumR = cumWallR + halfR;
      const midCumRp = cumWallRp + halfRp;

      const t_w_mid = roundT(t_v - q_wall_winter * midCumR);
      const t_h_mid = roundT(t_v - q_wall_heat * midCumR);
      const E_h_mid = getSaturatedVaporPressure(t_h_mid);
      const e_h_mid = +(e_v_exact - ((e_v_exact - e_n_exact) / total_R_p_wall) * midCumRp).toFixed(2);
      const halfRTerm = `0,5·${fmtF(layer.thickness, 4)}/${fmtF(layer.lambda, 4)}`;
      const halfRpTerm = layer.mu > 0 ? `0,5·${fmtF(layer.thickness, 4)}/${fmtF(layer.mu, 4)}` : '0';

      wallCrossSection.push({
        index: sectionIndex++,
        planeName: 'Середина утеплителя (середина слоя)',
        layerName: `${layer.name} (контрольная точка x = ${Math.round(midCumX)} мм)`,
        coord_x_mm: Math.round(midCumX),
        thickness_mm: Math.round(halfX_mm),
        R_layer: +halfR.toFixed(3),
        R_cumulative: +midCumR.toFixed(3),
        R_p_cumulative: +midCumRp.toFixed(3),
        temp_winter: t_w_mid,
        temp_heating: t_h_mid,
        E_sat: E_h_mid,
        e_partial: e_h_mid,
        delta_margin: +(E_h_mid - e_h_mid).toFixed(1),
        isInsulationMidpoint: true,
        rTermExpr: [...wallRTerms, halfRTerm].join(' + '),
        rpTermExpr: [...wallRpTerms, halfRpTerm].join(' + '),
      });
    }

    cumWallX += layer.thickness * 1000;
    cumWallR += meta.R_exact;
    cumWallRp += meta.Rp_exact;
    wallRTerms.push(layer.isAirGap ? fmtF(R_air_gap_table, 2) : `${fmtF(layer.thickness, 4)}/${fmtF(layer.lambda, 4)}`);
    wallRpTerms.push(
      layer.isVaporBarrier
        ? fmtF(layer.R_p, 3)
        : layer.isAirGap
        ? `${fmtF(layer.thickness, 3)}/1`
        : layer.mu > 0
        ? `${fmtF(layer.thickness, 4)}/${fmtF(layer.mu, 4)}`
        : '0'
    );

    const t_w = roundT(t_v - q_wall_winter * cumWallR);
    const t_h = roundT(t_v - q_wall_heat * cumWallR);
    const E_h = getSaturatedVaporPressure(t_h);
    const e_h = +(e_v_exact - ((e_v_exact - e_n_exact) / total_R_p_wall) * cumWallRp).toFixed(2);

    const thkMmVal = layer.thickness * 1000;
    const formattedThkMm = thkMmVal < 10 ? +thkMmVal.toFixed(2) : Math.round(thkMmVal);
    const formattedCoordX =
      Math.abs(cumWallX - Math.round(cumWallX)) < 0.001
        ? Math.round(cumWallX)
        : +cumWallX.toFixed(2);

    wallCrossSection.push({
      index: sectionIndex++,
      planeName: isLastLayer
        ? `Наружная поверхность τн (${layer.name})`
        : layer.isVaporBarrier
        ? `Граница пароизоляции: ${layer.name}`
        : `Граница слоя: ${layer.name}`,
      layerName: layer.name,
      coord_x_mm: formattedCoordX,
      thickness_mm: formattedThkMm,
      R_layer: layer.R,
      R_cumulative: +cumWallR.toFixed(3),
      R_p_cumulative: +cumWallRp.toFixed(3),
      temp_winter: t_w,
      temp_heating: t_h,
      E_sat: E_h,
      e_partial: e_h,
      delta_margin: +(E_h - e_h).toFixed(1),
      isVaporBarrier: Boolean(layer.isVaporBarrier),
      rTermExpr: wallRTerms.join(' + '),
      rpTermExpr: wallRpTerms.join(' + '),
    });
  });

  // Наружный воздух (через наружный пограничный слой 1/αн)
  wallCrossSection.push({
    index: sectionIndex++,
    planeName: 'Наружный воздух tн',
    layerName: 'Наружный пограничный слой (1/αн) и наружная среда',
    coord_x_mm: Math.round(cumWallX),
    thickness_mm: 0,
    R_layer: +(1 / alpha_n_wall).toFixed(4),
    R_cumulative: R_wall_total,
    R_p_cumulative: total_R_p_wall,
    temp_winter: t_n_design,
    temp_heating: t_n_moisture,
    E_sat: getSaturatedVaporPressure(t_n_moisture),
    e_partial: e_n,
    delta_margin: +(getSaturatedVaporPressure(t_n_moisture) - e_n).toFixed(1),
  });

  // Вспомогательная функция для расчета варианта влажностного режима стены (без пароизоляции / с пароизоляцией)
  const buildWallMoistureVariant = (
    vbCfg?: VaporBarrierConfig | null,
    isAutoVb = false
  ): WallMoistureVariantData => {
    const resolvedVb = vbCfg ? resolveVaporBarrier(vbCfg) : null;
    const plOpt = getWallPlacementOption(vbCfg?.placement);
    let vLayer: CalculatedLayer | null = null;
    let vInfo: AppliedVaporBarrierInfo | null = null;
    let vRExact = 0;
    let vRpExact = 0;

    if (resolvedVb) {
      const thkM = resolvedVb.thicknessMm / 1000;
      vRExact = thkM / resolvedVb.lambda;
      vRpExact = resolvedVb.R_p;
      vLayer = {
        name: `Пароизоляция (${resolvedVb.shortName}, δ=${resolvedVb.thicknessMm} мм)`,
        materialName: resolvedVb.name,
        density: resolvedVb.density,
        thickness: thkM,
        lambda: resolvedVb.lambda,
        R: +vRExact.toFixed(4),
        s: resolvedVb.s,
        D: +(vRExact * resolvedVb.s).toFixed(3),
        mu: resolvedVb.mu,
        R_p: resolvedVb.R_p,
        tempInside: 0,
        tempOutside: 0,
        E_inside: 0,
        E_outside: 0,
        e_inside: 0,
        e_outside: 0,
        isVaporBarrier: true,
      };
      vInfo = {
        materialId: resolvedVb.materialId,
        name: resolvedVb.name,
        shortName: resolvedVb.shortName,
        thicknessMm: resolvedVb.thicknessMm,
        R_p: resolvedVb.R_p,
        mu: resolvedVb.mu,
        lambda: resolvedVb.lambda,
        s: resolvedVb.s,
        density: resolvedVb.density,
        placement: plOpt.id,
        placementLabel: plOpt.label,
        isNormativePlacement: plOpt.isNormative,
        isAuto: isAutoVb,
        isCustom: resolvedVb.isCustom,
      };
    }

    let insIdx = firstWallInsIdx >= 0 ? firstWallInsIdx : wallLayersConfig.length;
    if (plOpt.id === 'inner_surface') insIdx = 0;
    else if (plOpt.id === 'after_layer_1') insIdx = Math.min(1, wallLayersConfig.length);
    else if (plOpt.id === 'after_layer_2') insIdx = Math.min(2, wallLayersConfig.length);
    else if (plOpt.id === 'after_layer_3') insIdx = Math.min(3, wallLayersConfig.length);
    else if (plOpt.id === 'after_layer_4') insIdx = Math.min(4, wallLayersConfig.length);

    const vLayers: CalculatedLayer[] = [];
    const vMeta: { R_exact: number; s: number; D_exact: number; Rp_exact: number }[] = [];

    const pushVb = () => {
      if (!vLayer) return;
      const dExact = vRExact * vLayer.s;
      vLayers.push({ ...vLayer });
      vMeta.push({ R_exact: vRExact, s: vLayer.s, D_exact: dExact, Rp_exact: vRpExact });
    };

    wallLayersConfig.forEach((l, idx) => {
      if (vLayer && idx === insIdx) pushVb();
      const isIns = l.isInsulation || l.materialId === 'insulation';
      const d = isIns
        ? (wallInsLayers.length === 1 || l.thickness <= 0 ? delta_wall_ins_adopted : l.thickness)
        : l.thickness;
      const isAirGapVar = !isIns && isAirGapLayerEntry(l);
      const baseMat = getMaterialData(l.materialId, isIns);
      const lambda = isIns ? (l.customLambda ?? effectiveWallInsLambda) : (l.customLambda ?? baseMat.lambda);
      const s = isAirGapVar ? 0 : (l.customS ?? baseMat.s);
      const mu = isAirGapVar ? 1 : (l.customMu ?? baseMat.mu);
      const rEx = isAirGapVar ? R_air_gap_table : d / lambda;
      const dEx = isAirGapVar ? 0 : rEx * s;
      const rpEx = isAirGapVar ? d : mu > 0 ? d / mu : 0;
      vLayers.push({
        name: l.name,
        materialName: isIns ? insDef.name : baseMat.name,
        density: isAirGapVar ? 0 : baseMat.density,
        thickness: d,
        lambda: isAirGapVar ? +(d / R_air_gap_table).toFixed(3) : lambda,
        R: +rEx.toFixed(4),
        s,
        D: +dEx.toFixed(3),
        mu,
        R_p: +rpEx.toFixed(4),
        tempInside: 0,
        tempOutside: 0,
        E_inside: 0,
        E_outside: 0,
        e_inside: 0,
        e_outside: 0,
        isAirGap: isAirGapVar || undefined,
      });
      vMeta.push({ R_exact: rEx, s, D_exact: dEx, Rp_exact: rpEx });
    });
    if (vLayer && insIdx >= wallLayersConfig.length) pushVb();

    const rTotExact = R_without_ins + R_wall_ins_sum_exact + vRExact;
    const rTot = +rTotExact.toFixed(2);
    const rpTotExact = R_pv + vMeta.reduce((sum, m) => sum + m.Rp_exact, 0) + R_pn;
    const rpTot = +rpTotExact.toFixed(2);

    const qHeat = (t_v - t_n_moisture) / rTot;
    const qWin = (t_v - t_n_design) / rTot;
    const tauVHEx = t_v - qHeat * (1 / alpha_v_wall);

    let curT = roundT(tauVHEx);
    let curE = +(e_v_exact - ((e_v_exact - e_n_exact) / rpTot) * R_pv).toFixed(2);

    const mPts: WallMoistureVariantData['moisturePoints'] = [
      {
        x: 0,
        name: 'Внутренняя поверхность',
        temp: curT,
        E: getSaturatedVaporPressure(curT),
        e: curE,
      },
    ];

    let cX = 0;
    let cR = 1 / alpha_v_wall;
    let cRp = R_pv;

    vLayers.forEach((l, idx) => {
      const m = vMeta[idx];
      l.tempInside = curT;
      l.e_inside = curE;
      l.E_inside = getSaturatedVaporPressure(curT);

      const isIns = Boolean(
        l.name.toLowerCase().includes('утепл') ||
          l.materialName.toLowerCase().includes('утепл') ||
          l.materialName.toLowerCase().includes('вата') ||
          l.materialName.toLowerCase().includes('пенополистирол') ||
          (l.lambda <= 0.08 && l.thickness >= 0.03)
      );

      if (isIns) {
        const halfR = m.R_exact / 2;
        const halfRp = m.Rp_exact / 2;
        const midT = roundT(t_v - qHeat * (cR + halfR));
        const midE = +(e_v_exact - ((e_v_exact - e_n_exact) / rpTot) * (cRp + halfRp)).toFixed(2);
        mPts.push({
          x: +(cX + l.thickness / 2).toFixed(3),
          name: `Середина утеплителя (${Math.round((l.thickness * 1000) / 2)} мм)`,
          temp: midT,
          E: getSaturatedVaporPressure(midT),
          e: midE,
          isMidpoint: true,
        });
      }

      cR += m.R_exact;
      cRp += m.Rp_exact;
      curT = roundT(t_v - qHeat * cR);
      curE = +(e_v_exact - ((e_v_exact - e_n_exact) / rpTot) * cRp).toFixed(2);

      l.tempOutside = curT;
      l.e_outside = curE;
      l.E_outside = getSaturatedVaporPressure(curT);

      cX += l.thickness;
      mPts.push({
        x: +cX.toFixed(3),
        name: `Граница слоя: ${l.name}`,
        temp: curT,
        E: l.E_outside,
        e: l.e_outside,
      });
    });

    const cs: CrossSectionTemperaturePoint[] = [];
    cs.push({
      index: 0,
      planeName: 'Внутренний воздух tв',
      layerName: 'Воздушная среда помещения',
      coord_x_mm: 0,
      thickness_mm: 0,
      R_layer: 0,
      R_cumulative: 0,
      R_p_cumulative: 0,
      temp_winter: t_v,
      temp_heating: t_v,
      E_sat: getSaturatedVaporPressure(t_v),
      e_partial: e_v,
      delta_margin: +(getSaturatedVaporPressure(t_v) - e_v).toFixed(1),
    });

    const rAlphaV = +(1 / alpha_v_wall).toFixed(4);
    const tauVW = roundT(t_v - qWin * (1 / alpha_v_wall));
    const tauVH = roundT(tauVHEx);
    const eTauV = +(e_v_exact - ((e_v_exact - e_n_exact) / rpTot) * R_pv).toFixed(2);
    const ETauV = getSaturatedVaporPressure(tauVH);
    const vRTerms: string[] = [`1/${fmtF(alpha_v_wall, 1)}`];
    const vRpTerms: string[] = ['1/37'];
    cs.push({
      index: 1,
      planeName: 'Внутренняя поверхность τв',
      layerName: 'Пограничный слой теплоотдачи (1/αв)',
      coord_x_mm: 0,
      thickness_mm: 0,
      R_layer: rAlphaV,
      R_cumulative: rAlphaV,
      R_p_cumulative: +R_pv.toFixed(3),
      temp_winter: tauVW,
      temp_heating: tauVH,
      E_sat: ETauV,
      e_partial: eTauV,
      delta_margin: +(ETauV - eTauV).toFixed(1),
      rTermExpr: vRTerms.join(' + '),
      rpTermExpr: vRpTerms.join(' + '),
    });

    let cwX = 0;
    let cwR = 1 / alpha_v_wall;
    let cwRp = R_pv;
    let sIdx = 2;

    vLayers.forEach((layer, idx) => {
      const m = vMeta[idx];
      const isLast = idx === vLayers.length - 1;
      const isIns = Boolean(
        layer.name.toLowerCase().includes('утепл') ||
          layer.materialName.toLowerCase().includes('утепл') ||
          layer.materialName.toLowerCase().includes('вата') ||
          layer.materialName.toLowerCase().includes('пенополистирол') ||
          (layer.lambda <= 0.08 && layer.thickness >= 0.03)
      );

      if (isIns) {
        const halfX = (layer.thickness * 1000) / 2;
        const halfR = m.R_exact / 2;
        const halfRp = m.Rp_exact / 2;
        const midX = cwX + halfX;
        const midR = cwR + halfR;
        const midRp = cwRp + halfRp;
        const twMid = roundT(t_v - qWin * midR);
        const thMid = roundT(t_v - qHeat * midR);
        const EhMid = getSaturatedVaporPressure(thMid);
        const ehMid = +(e_v_exact - ((e_v_exact - e_n_exact) / rpTot) * midRp).toFixed(2);
        const halfRTerm = `0,5·${fmtF(layer.thickness, 4)}/${fmtF(layer.lambda, 4)}`;
        const halfRpTerm = layer.mu > 0 ? `0,5·${fmtF(layer.thickness, 4)}/${fmtF(layer.mu, 4)}` : '0';
        cs.push({
          index: sIdx++,
          planeName: 'Середина утеплителя (середина слоя)',
          layerName: `${layer.name} (контрольная точка x = ${Math.round(midX)} мм)`,
          coord_x_mm: Math.round(midX),
          thickness_mm: Math.round(halfX),
          R_layer: +halfR.toFixed(3),
          R_cumulative: +midR.toFixed(3),
          R_p_cumulative: +midRp.toFixed(3),
          temp_winter: twMid,
          temp_heating: thMid,
          E_sat: EhMid,
          e_partial: ehMid,
          delta_margin: +(EhMid - ehMid).toFixed(1),
          isInsulationMidpoint: true,
          rTermExpr: [...vRTerms, halfRTerm].join(' + '),
          rpTermExpr: [...vRpTerms, halfRpTerm].join(' + '),
        });
      }

      cwX += layer.thickness * 1000;
      cwR += m.R_exact;
      cwRp += m.Rp_exact;
      vRTerms.push(`${fmtF(layer.thickness, 4)}/${fmtF(layer.lambda, 4)}`);
      vRpTerms.push(
        layer.isVaporBarrier
          ? fmtF(layer.R_p, 3)
          : layer.mu > 0
          ? `${fmtF(layer.thickness, 4)}/${fmtF(layer.mu, 4)}`
          : '0'
      );

      const tw = roundT(t_v - qWin * cwR);
      const th = roundT(t_v - qHeat * cwR);
      const Eh = getSaturatedVaporPressure(th);
      const eh = +(e_v_exact - ((e_v_exact - e_n_exact) / rpTot) * cwRp).toFixed(2);

      const thkMmVal = layer.thickness * 1000;
      const formattedThkMm = thkMmVal < 10 ? +thkMmVal.toFixed(2) : Math.round(thkMmVal);
      const formattedCoordX =
        Math.abs(cwX - Math.round(cwX)) < 0.001 ? Math.round(cwX) : +cwX.toFixed(2);

      cs.push({
        index: sIdx++,
        planeName: isLast
          ? `Наружная поверхность τн (${layer.name})`
          : layer.isVaporBarrier
          ? `Граница пароизоляции: ${layer.name}`
          : `Граница слоя: ${layer.name}`,
        layerName: layer.name,
        coord_x_mm: formattedCoordX,
        thickness_mm: formattedThkMm,
        R_layer: layer.R,
        R_cumulative: +cwR.toFixed(3),
        R_p_cumulative: +cwRp.toFixed(3),
        temp_winter: tw,
        temp_heating: th,
        E_sat: Eh,
        e_partial: eh,
        delta_margin: +(Eh - eh).toFixed(1),
        isVaporBarrier: Boolean(layer.isVaporBarrier),
        rTermExpr: vRTerms.join(' + '),
        rpTermExpr: vRpTerms.join(' + '),
      });
    });

    cs.push({
      index: sIdx++,
      planeName: 'Наружный воздух tн',
      layerName: 'Наружный пограничный слой (1/αн) и наружная среда',
      coord_x_mm: Math.round(cwX),
      thickness_mm: 0,
      R_layer: +(1 / alpha_n_wall).toFixed(4),
      R_cumulative: rTot,
      R_p_cumulative: rpTot,
      temp_winter: t_n_design,
      temp_heating: t_n_moisture,
      E_sat: getSaturatedVaporPressure(t_n_moisture),
      e_partial: e_n,
      delta_margin: +(getSaturatedVaporPressure(t_n_moisture) - e_n).toFixed(1),
    });

    const condRisk = mPts.some((p) => p.e >= p.E);
    return {
      vaporBarrier: vInfo,
      layers: vLayers,
      R_total: rTot,
      total_R_p: rpTot,
      condensationRisk: condRisk,
      moisturePoints: mPts,
      crossSectionProfile: cs,
    };
  };

  // Вариант 1 (без пароизоляции) и Вариант 2 (с пароизоляцией — только при явном выборе пользователем)
  const unprotectedWallVariant = buildWallMoistureVariant(null, false);
  const wallNeedsVaporBarrier = unprotectedWallVariant.condensationRisk;
  let protectedWallVariant: WallMoistureVariantData | null = null;
  if (wallVaporBarrierInfo) {
    protectedWallVariant = {
      vaporBarrier: wallVaporBarrierInfo,
      layers: wallLayersCalculated,
      R_total: R_wall_total,
      total_R_p: total_R_p_wall,
      condensationRisk: wallCondensation,
      moisturePoints: wallMoisturePoints,
      crossSectionProfile: wallCrossSection,
    };
  }

  const delta_t_norm_wall = ov.delta_t_norm_wall ?? bTypeDef.delta_t_norm_wall;
  const R_wall_norm_latest_req = +(bTypeDef.R_norm_wall * n_wall).toFixed(2);
  const wallRCompliant = R_wall_total >= R_wall_req && R_wall_total >= R_wall_norm_latest_req;

  const wallTotalTerms = [
    `1/${fmtF(alpha_v_wall, 1)}`,
    ...wallLayersCalculated.map((l) =>
      l.isAirGap ? fmtF(l.R, 3) : `${fmtF(l.thickness, 4)}/${fmtF(l.lambda, 4)}`
    ),
    `1/${fmtF(alpha_n_wall, 1)}`,
  ];
  const wall_R_total_symbolic = 'R_0 = 1/α_в + Σ(δ_i / λ_i) + 1/α_н';
  const wall_R_total_substituted = `${wallTotalTerms.join(' + ')} = ${fmtF(R_wall_total_exact, 3)} ≈ ${fmtF(R_wall_total, 2)} м²·°C/Вт`;
  const wall_delta_t_symbolic = 'Δt_в = (t_в − t_н) / (R_0 · α_в)';
  const wall_delta_t_substituted = `(${fmtF(t_v, 1)} − (${fmtF(t_n_design, 1)})) / (${fmtF(R_wall_total, 2)} · ${fmtF(alpha_v_wall, 1)}) = ${fmtF(delta_t_wall, 2)} °C`;
  const wall_tau_v_symbolic = 'τ_в = t_в − Δt_в';
  const wall_tau_v_substituted = `${fmtF(t_v, 1)} − ${fmtF(delta_t_wall, 2)} = ${fmtF(tau_v_wall, 2)} °C`;

  const wallResult: WallCalculationResult = {
    construction: wallDef,
    insulation: insDef,
    alpha_v: alpha_v_wall,
    alpha_n: alpha_n_wall,
    layers: wallLayersCalculated,
    R_without_insulation: +R_without_ins.toFixed(3),
    R_without_ins_symbolic: wall_R_without_ins_symbolic,
    R_without_ins_substituted: wall_R_without_ins_substituted,
    delta_insulation_calc: +delta_wall_ins_calc.toFixed(3),
    delta_ins_symbolic: wall_delta_ins_symbolic,
    delta_ins_substituted: wall_delta_ins_substituted,
    delta_insulation_adopted: delta_wall_ins_adopted,
    R_total: R_wall_total,
    R_total_symbolic: wall_R_total_symbolic,
    R_total_substituted: wall_R_total_substituted,
    delta_t_symbolic: wall_delta_t_symbolic,
    delta_t_substituted: wall_delta_t_substituted,
    tau_v_symbolic: wall_tau_v_symbolic,
    tau_v_substituted: wall_tau_v_substituted,
    R_required: R_wall_req,
    R_norm_latest: bTypeDef.R_norm_wall,
    thermalInertia_D: D_wall,
    heatAssimilation_Yv: wallYvInfo.Y_v,
    heatAssimilationCase: wallYvInfo.caseUsed,
    heatingIrregularity_m: heatingM,
    design_t_out: t_n_design,
    designTempRule: wallDesignTempInfo.ruleLabel,
    delta_t_actual: delta_t_wall,
    delta_t_norm: delta_t_norm_wall,
    tau_v_steady: tau_v_wall_steady,
    tau_v_min: tau_v_wall,
    dew_point: dew_point_internal,
    condensationRisk: wallCondensation,
    needsVaporBarrier: wallNeedsVaporBarrier,
    isRCompliant: wallRCompliant,
    isCompliant: wallRCompliant && tau_v_wall > dew_point_internal && delta_t_wall <= delta_t_norm_wall,
    total_R_p: total_R_p_wall,
    vaporBarrier: wallVaporBarrierInfo,
    moisturePoints: wallMoisturePoints,
    crossSectionProfile: wallCrossSection,
    unprotectedVariant: unprotectedWallVariant,
    protectedVariant: protectedWallVariant,
  };


  // -------------------------------------------------------------
  // 3. РАСЧЕТ ПОКРЫТИЯ / ЧЕРДАЧНОГО ПЕРЕКРЫТИЯ (ПЛИТА С КРУГЛЫМИ ПУСТОТАМИ)
  // -------------------------------------------------------------
  const roofDef = ROOF_CONSTRUCTIONS[cipher.roofCode] || ROOF_CONSTRUCTIONS['П3'];
  const slab = roofDef.slab;

  // Идентификация слоя многопустотной плиты (чтобы не считать и не дублировать его дважды!)
  const isHollowSlabLayer = (l: {
    name: string;
    materialName?: string;
    materialId?: string;
    isHollowSlab?: boolean;
  }) => {
    if (l.isHollowSlab) return true;
    const lowerName = (l.name || '').toLowerCase();
    const lowerMat = (l.materialName || '').toLowerCase();
    return (
      l.materialId === 'reinforced_concrete' ||
      lowerName.includes('плита') ||
      lowerName.includes('многопустот') ||
      lowerName.includes('железобетон с пустот') ||
      lowerMat.includes('железобетон с пустот')
    );
  };

  // Фильтруем случайно попавшие слои пароизоляции из roofCustomLayers
  const filteredRoofCustomLayers = (ov.roofCustomLayers || []).filter(
    (cl) => !cl.isVaporBarrier && !cl.name.toLowerCase().startsWith('пароизоляция')
  );
  const customSlabLayer = filteredRoofCustomLayers.find((cl) => isHollowSlabLayer(cl));

  // Параметры многопустотной плиты с возможностью переопределения (λ и s строго по условиям эксплуатации А / Б)
  const slabH =
    ov.hollowCoreSlab?.height ??
    (customSlabLayer && customSlabLayer.thickness > 0
      ? Math.round(customSlabLayer.thickness * 1000)
      : slab.height);
  const slabVoidD = ov.hollowCoreSlab?.voidDiameter ?? slab.voidDiameter;
  const slabSpacing = slab.spacing;
  // Бетон плиты берется как материал железобетон: λ = 1.92 (А) / 2.04 (Б), s = 17.98 (А) / 19.70 (Б), μ = 0.03
  const concreteLambda =
    ov.hollowCoreSlab?.concreteLambda ??
    (customSlabLayer && customSlabLayer.lambda > 0
      ? customSlabLayer.lambda
      : expCond === 'А'
      ? 1.92
      : 2.04);
  const concreteS =
    customSlabLayer && customSlabLayer.s > 0
      ? customSlabLayer.s
      : expCond === 'А'
      ? 17.98
      : 19.7;
  const concreteMu =
    customSlabLayer && customSlabLayer.mu > 0 ? customSlabLayer.mu : 0.03;
  const R_zvp = ov.hollowCoreSlab?.R_zvp ?? 0.15; // сопротивление замкнутой воздушной прослойки
  const airGapMuMode: 'sp_zero' | 'mu_1' = ov.hollowCoreSlab?.airGapMuMode ?? 'mu_1';

  const h_m = slabH / 1000;
  const d_m = slabVoidD / 1000;
  const spacing_m = slabSpacing / 1000;
  const airGapRpExact = airGapMuMode === 'mu_1' ? d_m / 1.0 : 0;

  // Точный аналитический расчет многопустотной плиты (СП 2.04.01 / Шибеко / PDF ф. 3.1–3.4):
  // Сторона эквивалентного квадрата пустоты a = sqrt(π * d² / 4)
  const a_eq = +(Math.sqrt((Math.PI * d_m * d_m) / 4)).toFixed(4);
  const b_rib = +(Math.max(0.02, spacing_m - a_eq)).toFixed(4);
  const delta_flange_eq = +(Math.max(0.02, (h_m - a_eq) / 2)).toFixed(4);
  const R_1_rib = +(h_m / concreteLambda).toFixed(4);
  const R_2_void = +((2 * delta_flange_eq) / concreteLambda + R_zvp).toFixed(4);
  // Сопротивление при рассечении плоскостями, параллельными тепловому потоку (R_|| / R_пл):
  const R_parallel_calc = +((b_rib + a_eq) / (b_rib / R_1_rib + a_eq / R_2_void)).toFixed(3);
  // Сопротивление при рассечении плоскостями, перпендикулярными тепловому потоку (R_⊥):
  const lambda_eq_mid = (b_rib * concreteLambda + a_eq * (a_eq / R_zvp)) / (b_rib + a_eq);
  const R_perpendicular_calc = +((2 * delta_flange_eq) / concreteLambda + a_eq / lambda_eq_mid).toFixed(3);

  const R_parallel = ov.hollowCoreSlab?.R_parallel ?? R_parallel_calc;
  const R_perpendicular = ov.hollowCoreSlab?.R_perpendicular ?? R_perpendicular_calc;
  const R_slab = ov.hollowCoreSlab?.R_slab_override ?? R_parallel;

  // Сопротивления двух расчетных сечений плиты:
  // 1) Худшее сечение (сечение II по сплошному бетонному ребру плиты):
  const R_rib_worst = +(h_m / concreteLambda).toFixed(3);
  // 2) Сечение I (по центру круглой пустоты d): фактическая толщина полки (h - d)/2
  const delta_flange_actual = Math.max(0.02, (h_m - d_m) / 2);
  const R_void_section = +((2 * delta_flange_actual) / concreteLambda + R_zvp).toFixed(3);

  const n_roof = ov.n_roof ?? roofDef.increasingFactor_n;
  const R_norm_roof = ov.R_norm_roof ?? bTypeDef.R_norm_roof;
  const R_roof_req = +(R_norm_roof * n_roof).toFixed(2);

  // Слои покрытия: кастомные либо стандартные из справочника
  const roofLayersConfig = (filteredRoofCustomLayers.length > 0)
    ? filteredRoofCustomLayers.map((cl, i) => ({
        name: cl.name,
        materialName: cl.materialName,
        thickness: cl.thickness,
        isInsulation: Boolean(cl.isInsulation || cl.name.toLowerCase().includes('утепл')),
        isHollowSlab: isHollowSlabLayer(cl),
        materialId: cl.isInsulation
          ? 'insulation'
          : isHollowSlabLayer(cl)
          ? 'reinforced_concrete'
          : cl.materialId || `custom_roof_${i}`,
        customLambda: cl.lambda,
        customS: cl.s,
        customMu: cl.mu,
      }))
    : roofDef.layers.map((l) => ({
        ...l,
        materialName: undefined as string | undefined,
        isHollowSlab: isHollowSlabLayer(l),
        customLambda: undefined as number | undefined,
        customS: undefined as number | undefined,
        customMu: undefined as number | undefined,
      }));

  // Разделяем слои на: ниже плиты (внутри), сама плита, утеплитель, выше утеплителя (снаружи)
  const layersBeforeSlab: CalculatedLayer[] = [];
  const layersBetweenSlabAndIns: CalculatedLayer[] = [];
  const layersAfterIns: CalculatedLayer[] = [];

  let seenSlab = false;
  let seenIns = false;
  let R_roof_without_ins = 1 / alpha_v_roof + 1 / alpha_n_roof + R_slab;
  const roofWithoutInsTerms: string[] = [`1/${fmtF(alpha_v_roof, 1)}`, fmtF(R_slab, 3)];

  for (const l of roofLayersConfig) {
    if (l.isInsulation || l.materialId === 'insulation') {
      seenIns = true;
      continue;
    }
    if (l.isHollowSlab || isHollowSlabLayer(l)) {
      seenSlab = true;
      continue;
    }
    const isAirGapRoof = isAirGapLayerEntry(l);
    const baseMat = getMaterialData(l.materialId);
    const lambda = l.customLambda ?? baseMat.lambda;
    const s = isAirGapRoof ? 0 : (l.customS ?? baseMat.s);
    const mu = isAirGapRoof ? 1 : (l.customMu ?? baseMat.mu);
    const rExact = isAirGapRoof ? R_air_gap_table : l.thickness / lambda;
    R_roof_without_ins += rExact;
    roofWithoutInsTerms.push(
      isAirGapRoof ? fmtF(R_air_gap_table, 2) : `${fmtF(l.thickness, 4)}/${fmtF(lambda, 4)}`
    );

    const calcLayer: CalculatedLayer = {
      name: l.name,
      materialId: l.materialId,
      materialName: l.materialName || baseMat.name,
      density: isAirGapRoof ? 0 : baseMat.density,
      thickness: l.thickness,
      lambda: isAirGapRoof ? +(l.thickness / R_air_gap_table).toFixed(3) : lambda,
      R: +rExact.toFixed(4),
      s,
      D: isAirGapRoof ? 0 : +(rExact * s).toFixed(3),
      mu,
      R_p: isAirGapRoof ? +l.thickness.toFixed(4) : mu > 0 ? +(l.thickness / mu).toFixed(4) : 0,
      tempInside: 0,
      tempOutside: 0,
      E_inside: 0,
      E_outside: 0,
      e_inside: 0,
      e_outside: 0,
      isAirGap: isAirGapRoof || undefined,
    };

    if (!seenSlab && !seenIns) {
      layersBeforeSlab.push(calcLayer);
    } else if (seenSlab && !seenIns) {
      layersBetweenSlabAndIns.push(calcLayer);
    } else {
      layersAfterIns.push(calcLayer);
    }
  }
  roofWithoutInsTerms.push(`1/${fmtF(alpha_n_roof, 1)}`);
  const roof_R_without_ins_symbolic = 'R_без ут = 1/α_в + R_пл + Σ(δ_i / λ_i) + 1/α_н';
  const roof_R_without_ins_substituted = `${roofWithoutInsTerms.join(' + ')} = ${fmtF(R_roof_without_ins, 3)} м²·°C/Вт`;

  const customRoofInsLayer =
    filteredRoofCustomLayers.length > 0
      ? filteredRoofCustomLayers.find(
          (cl) => cl.isInsulation || cl.name.toLowerCase().includes('утепл')
        )
      : undefined;
  const roofInsLambda =
    ov.roofInsulationConductivity ??
    (customRoofInsLayer && customRoofInsLayer.lambda > 0
      ? customRoofInsLayer.lambda
      : expCond === 'А'
      ? insDef.lambda_A
      : insDef.lambda_B);
  const roofInsS =
    customRoofInsLayer && customRoofInsLayer.s > 0
      ? customRoofInsLayer.s
      : expCond === 'А'
      ? insDef.s_A
      : insDef.s_B;
  const roofInsMu =
    customRoofInsLayer && customRoofInsLayer.mu > 0
      ? customRoofInsLayer.mu
      : insDef.mu;
  const delta_roof_ins_calc = (R_roof_req - R_roof_without_ins) * roofInsLambda;
  const roof_delta_ins_symbolic = 'δ_ут.расч = (R_т.тр − R_без ут) · λ_ут';
  const roof_delta_ins_substituted = `(${fmtF(R_roof_req, 2)} − ${fmtF(R_roof_without_ins, 3)}) · ${fmtF(roofInsLambda, 4)} = ${fmtF(delta_roof_ins_calc, 4)} м (${fmtF(delta_roof_ins_calc * 1000, 1)} мм)`;

  const delta_roof_ins_adopted =
    ov.roofInsulationThickness !== undefined
      ? Math.max(0, ov.roofInsulationThickness)
      : customRoofInsLayer && customRoofInsLayer.thickness > 0
      ? customRoofInsLayer.thickness
      : delta_roof_ins_calc <= 0
      ? 0
      : +(Math.ceil(delta_roof_ins_calc * 100) / 100).toFixed(2);
  const R_roof_total_exact = R_roof_without_ins + delta_roof_ins_adopted / roofInsLambda;
  const R_roof_total = +R_roof_total_exact.toFixed(2);

  // Слой утеплителя покрытия (учитывает отредактированные μ, λ, s!)
  const roofInsLayer: CalculatedLayer = {
    name: customRoofInsLayer?.name || ('Утеплитель ' + insDef.id),
    materialId: 'insulation',
    materialName: customRoofInsLayer?.materialName || insDef.name,
    density: insDef.density,
    thickness: delta_roof_ins_adopted,
    lambda: roofInsLambda,
    R: +(delta_roof_ins_adopted / roofInsLambda).toFixed(4),
    s: roofInsS,
    D: +((delta_roof_ins_adopted / roofInsLambda) * roofInsS).toFixed(3),
    mu: roofInsMu,
    R_p: roofInsMu > 0 ? +(delta_roof_ins_adopted / roofInsMu).toFixed(4) : 0,
    tempInside: 0,
    tempOutside: 0,
    E_inside: 0,
    E_outside: 0,
    e_inside: 0,
    e_outside: 0,
  };

  // Построитель слоя пароизоляции покрытия (поддерживает каталог Прил. Н, свою пароизоляцию и выбор расположения)
  const roofPlacementOpt = getRoofPlacementOption(ov.roofVaporBarrier?.placement);
  const makeRoofVaporBarrier = (
    cfg: VaporBarrierConfig,
    isAuto = false
  ): { layer: CalculatedLayer; info: AppliedVaporBarrierInfo } | null => {
    const resolved = resolveVaporBarrier(cfg);
    if (!resolved) return null;
    const thkM = resolved.thicknessMm / 1000;
    const rVb = +(thkM / resolved.lambda).toFixed(4);
    const dVb = +(rVb * resolved.s).toFixed(3);
    const plOpt = getRoofPlacementOption(cfg.placement ?? roofPlacementOpt.id);
    return {
      layer: {
        name: `Пароизоляция (${resolved.shortName}, δ=${resolved.thicknessMm} мм, Rп=${resolved.R_p})`,
        materialName: resolved.name,
        density: resolved.density,
        thickness: thkM,
        lambda: resolved.lambda,
        R: rVb,
        s: resolved.s,
        D: dVb,
        mu: resolved.mu,
        R_p: resolved.R_p,
        tempInside: 0,
        tempOutside: 0,
        E_inside: 0,
        E_outside: 0,
        e_inside: 0,
        e_outside: 0,
        isVaporBarrier: true,
      },
      info: {
        materialId: resolved.materialId,
        name: resolved.name,
        shortName: resolved.shortName,
        thicknessMm: resolved.thicknessMm,
        R_p: resolved.R_p,
        mu: resolved.mu,
        lambda: resolved.lambda,
        s: resolved.s,
        density: resolved.density,
        placement: plOpt.id,
        placementLabel: plOpt.label,
        isNormativePlacement: plOpt.isNormative,
        isAuto,
        isCustom: resolved.isCustom,
      },
    };
  };

  // Сборка слоев покрытия с учетом выбранного положения пароизоляции (по нормам СП 2.04.01: 'before_insulation')
  const assembleRoofLayers = (
    slabLayers: CalculatedLayer[],
    vbLayer: CalculatedLayer | null,
    placement: RoofVaporBarrierPlacement
  ): CalculatedLayer[] => {
    if (!vbLayer) {
      return [
        ...layersBeforeSlab,
        ...slabLayers,
        ...layersBetweenSlabAndIns,
        roofInsLayer,
        ...layersAfterIns,
      ];
    }
    if (placement === 'inner_surface') {
      return [
        vbLayer,
        ...layersBeforeSlab,
        ...slabLayers,
        ...layersBetweenSlabAndIns,
        roofInsLayer,
        ...layersAfterIns,
      ];
    }
    if (placement === 'after_plaster') {
      return [
        ...layersBeforeSlab,
        vbLayer,
        ...slabLayers,
        ...layersBetweenSlabAndIns,
        roofInsLayer,
        ...layersAfterIns,
      ];
    }
    if (placement === 'after_insulation') {
      return [
        ...layersBeforeSlab,
        ...slabLayers,
        ...layersBetweenSlabAndIns,
        roofInsLayer,
        vbLayer,
        ...layersAfterIns,
      ];
    }
    // 'before_insulation' (нормативное расположение по СП 2.04.01-2020 п. 10.6)
    return [
      ...layersBeforeSlab,
      ...slabLayers,
      ...layersBetweenSlabAndIns,
      vbLayer,
      roofInsLayer,
      ...layersAfterIns,
    ];
  };

  // Слои плиты для двух расчетных сечений:
  // 1) Худшее сечение (сечение II по сплошному бетонному ребру плиты)
  const ribLayers: CalculatedLayer[] = [
    {
      name: `Железобетонное ребро плиты h=${slabH}мм (сплошной бетон)`,
      materialId: 'reinforced_concrete',
      materialName: 'Железобетон сплошной ГОСТ 26633-2015',
      density: 2500,
      thickness: h_m,
      lambda: concreteLambda,
      R: +(h_m / concreteLambda).toFixed(4),
      s: concreteS,
      D: +((h_m / concreteLambda) * concreteS).toFixed(3),
      mu: concreteMu,
      R_p: +(h_m / concreteMu).toFixed(4),
      tempInside: 0,
      tempOutside: 0,
      E_inside: 0,
      E_outside: 0,
      e_inside: 0,
      e_outside: 0,
    },
  ];

  // 2) Сечение I (по центру круглой пустоты d из задания с воздушной прослойкой)
  const flangeR = +(delta_flange_actual / concreteLambda).toFixed(4);
  const voidLayers: CalculatedLayer[] = [
    {
      name: `Нижняя полка ж/б плиты δ=${Math.round(delta_flange_actual * 1000)}мм`,
      materialId: 'reinforced_concrete',
      materialName: 'Железобетон',
      density: 2500,
      thickness: +delta_flange_actual.toFixed(4),
      lambda: concreteLambda,
      R: flangeR,
      s: concreteS,
      D: +(flangeR * concreteS).toFixed(3),
      mu: concreteMu,
      R_p: +(delta_flange_actual / concreteMu).toFixed(4),
      tempInside: 0,
      tempOutside: 0,
      E_inside: 0,
      E_outside: 0,
      e_inside: 0,
      e_outside: 0,
    },
    {
      name: `Воздушная прослойка (пустота плиты d=${slabVoidD}мм)`,
      materialName: 'Замкнутая воздушная прослойка',
      density: 0,
      thickness: d_m,
      lambda: +(d_m / R_zvp).toFixed(3),
      R: R_zvp,
      s: 0.0,
      D: 0.0,
      mu: airGapMuMode === 'mu_1' ? 1.0 : 0,
      R_p: +airGapRpExact.toFixed(4),
      tempInside: 0,
      tempOutside: 0,
      E_inside: 0,
      E_outside: 0,
      e_inside: 0,
      e_outside: 0,
      isAirGap: true,
    },
    {
      name: `Верхняя полка ж/б плиты δ=${Math.round(delta_flange_actual * 1000)}мм`,
      materialId: 'reinforced_concrete',
      materialName: 'Железобетон',
      density: 2500,
      thickness: +delta_flange_actual.toFixed(4),
      lambda: concreteLambda,
      R: flangeR,
      s: concreteS,
      D: +(flangeR * concreteS).toFixed(3),
      mu: concreteMu,
      R_p: +(delta_flange_actual / concreteMu).toFixed(4),
      tempInside: 0,
      tempOutside: 0,
      E_inside: 0,
      E_outside: 0,
      e_inside: 0,
      e_outside: 0,
    },
  ];

  // Тепловая инерция покрытия D_покрытия (в сечении по пустоте воздушная прослойка имеет s = 0)
  const D_roof_void = +(
    layersBeforeSlab.reduce((s, l) => s + l.D, 0) +
    voidLayers.reduce((s, l) => s + l.D, 0) +
    layersBetweenSlabAndIns.reduce((s, l) => s + l.D, 0) +
    roofInsLayer.D +
    layersAfterIns.reduce((s, l) => s + l.D, 0)
  ).toFixed(2);
  const D_roof_rib = +(
    layersBeforeSlab.reduce((s, l) => s + l.D, 0) +
    ribLayers.reduce((s, l) => s + l.D, 0) +
    layersBetweenSlabAndIns.reduce((s, l) => s + l.D, 0) +
    roofInsLayer.D +
    layersAfterIns.reduce((s, l) => s + l.D, 0)
  ).toFixed(2);

  // В покрытии используем ТОЛЬКО сечение по пустоте ('void') с R_0^ф (округленным до 0,01: 6,818 → 6,82)
  const activeSectionType: 'worst' | 'void' = 'void';
  const D_roof = D_roof_void;
  const roofDesignTempInfo = getDesignOutTempInfo(D_roof);
  const t_n_roof = roofDesignTempInfo.t_n;

  // Вспомогательная функция построения профиля температур и влажности по сечению покрытия
  const buildRoofSectionData = (
    type: 'worst' | 'void',
    sectionName: string,
    description: string,
    slabLayerR: number,
    slabLayers: CalculatedLayer[],
    vbLayer: CalculatedLayer | null,
    t_n_sec: number,
    d_sec: number,
    vbPlacement: RoofVaporBarrierPlacement = 'before_insulation'
  ): RoofSectionProfileData & { total_Rp: number } => {
    const fullLayers = assembleRoofLayers(slabLayers, vbLayer, vbPlacement);
    const R_alpha_v_exact = 1 / alpha_v_roof;
    const R_alpha_n_exact = 1 / alpha_n_roof;
    const R_alpha_v = +R_alpha_v_exact.toFixed(4);
    const R_alpha_n = +R_alpha_n_exact.toFixed(4);

    // Используем точные некругленные R_exact и Rp_exact для каждого слоя
    const layerExactR = (l: CalculatedLayer) =>
      l.isAirGap || l.name.toLowerCase().includes('воздушная прослойка') ? R_zvp : l.thickness / l.lambda;
    const layerExactRp = (l: CalculatedLayer) => {
      const lower = l.name.toLowerCase();
      if (l.isAirGap || lower.includes('воздушная прослойка')) return airGapRpExact;
      if (l.isVaporBarrier || lower.includes('пароизоляция')) return l.R_p;
      return l.mu > 0 ? l.thickness / l.mu : 0;
    };

    const fullLayersMeta = fullLayers.map((l) => {
      const rEx = layerExactR(l);
      return {
        R_exact: rEx,
        s: l.s,
        D_exact: rEx * l.s,
        Rp_exact: layerExactRp(l),
      };
    });

    const sumLayersR = fullLayersMeta.reduce((sum, m) => sum + m.R_exact, 0);
    const R_total_sec_exact = R_alpha_v_exact + sumLayersR + R_alpha_n_exact;
    // Округляем R_0^ф до 2 знаков (напр. 6,818 → 6,82) и используем далее во всех формулах!
    const R_total_sec = +R_total_sec_exact.toFixed(2);
    const total_Rp_sec_exact = R_pv + fullLayersMeta.reduce((sum, m) => sum + m.Rp_exact, 0) + R_pn;
    const total_Rp_sec = +total_Rp_sec_exact.toFixed(2);

    // Расчет температуры внутренней поверхности потолка τ_в по округленному R_0^ф (m = 0)
    const secYvInfo = calculateSurfaceHeatAssimilation(fullLayersMeta, alpha_n_roof);
    const secTempCalc = calculateShibekoMinSurfaceTemp(
      t_v,
      t_n_sec,
      R_total_sec,
      alpha_v_roof,
      secYvInfo.Y_v,
      0
    );
    const delta_t_sec_winter = secTempCalc.delta_t_steady;
    const tau_v_sec_steady = secTempCalc.tau_v_steady;
    const tau_v_sec_winter = secTempCalc.tau_v_steady;

    const q_heat = (t_v - t_n_moisture) / R_total_sec;
    const q_winter = (t_v - t_n_sec) / R_total_sec;
    const tau_v_sec_heat_exact = t_v - q_heat * R_alpha_v_exact;
    const tau_v_sec_heat = roundT(tau_v_sec_heat_exact);

    const crossSection: CrossSectionTemperaturePoint[] = [];
    const moisturePoints: {
      x: number;
      name: string;
      temp: number;
      E: number;
      e: number;
      isMidpoint?: boolean;
    }[] = [];

    // Точка 0: Внутренний воздух
    crossSection.push({
      index: 0,
      planeName: 'Внутренний воздух (под потолком) tв',
      layerName: 'Воздушная среда помещения',
      coord_x_mm: 0,
      thickness_mm: 0,
      R_layer: 0,
      R_cumulative: 0,
      R_p_cumulative: 0,
      temp_winter: t_v,
      temp_heating: t_v,
      E_sat: getSaturatedVaporPressure(t_v),
      e_partial: e_v,
      delta_margin: +(getSaturatedVaporPressure(t_v) - e_v).toFixed(1),
    });

    // Точка 1: Внутренняя поверхность потолка
    const E_tau_v = getSaturatedVaporPressure(tau_v_sec_heat);
    const e_tau_v_roof = +(e_v_exact - ((e_v_exact - e_n_exact) / total_Rp_sec) * R_pv).toFixed(2);
    const secRTerms: string[] = [`1/${fmtF(alpha_v_roof, 1)}`];
    const secRpTerms: string[] = ['1/37'];
    crossSection.push({
      index: 1,
      planeName: 'Внутренняя поверхность потолка τв',
      layerName: `Пограничный слой теплоотдачи (1/αв) — ${sectionName}`,
      coord_x_mm: 0,
      thickness_mm: 0,
      R_layer: R_alpha_v,
      R_cumulative: R_alpha_v,
      R_p_cumulative: +R_pv.toFixed(3),
      temp_winter: roundT(t_v - q_winter * R_alpha_v_exact),
      temp_heating: tau_v_sec_heat,
      E_sat: E_tau_v,
      e_partial: e_tau_v_roof,
      delta_margin: +(E_tau_v - e_tau_v_roof).toFixed(1),
      rTermExpr: secRTerms.join(' + '),
      rpTermExpr: secRpTerms.join(' + '),
    });

    moisturePoints.push({
      x: 0,
      name: 'Внутренняя поверхность потолка',
      temp: tau_v_sec_heat,
      E: E_tau_v,
      e: e_tau_v_roof,
    });

    let cumX_mm = 0;
    let cumR = R_alpha_v_exact;
    let cumRp = R_pv;
    let ptIndex = 2;

    fullLayers.forEach((layer, idx) => {
      const meta = fullLayersMeta[idx];
      const isLastLayer = idx === fullLayers.length - 1;
      const isAirGapLayer = Boolean(layer.isAirGap || layer.name.toLowerCase().includes('воздушная прослойка'));
      const isIns = Boolean(
        layer.name.toLowerCase().includes('утепл') ||
        layer.materialName.toLowerCase().includes('утепл') ||
        layer.materialName.toLowerCase().includes('вата') ||
        layer.materialName.toLowerCase().includes('пенополистирол') ||
        (layer.lambda <= 0.08 && layer.thickness >= 0.03)
      );

      // Если это слой утеплителя, вставляем контрольную точку в середине утеплителя
      if (isIns) {
        const halfX_mm = (layer.thickness * 1000) / 2;
        const halfR = meta.R_exact / 2;
        const halfRp = meta.Rp_exact / 2;
        const midCumX_mm = cumX_mm + halfX_mm;
        const midCumR = cumR + halfR;
        const midCumRp = cumRp + halfRp;

        const t_w_mid = roundT(t_v - q_winter * midCumR);
        const t_h_mid = roundT(t_v - q_heat * midCumR);
        const E_h_mid = getSaturatedVaporPressure(t_h_mid);
        const e_h_mid = +(e_v_exact - ((e_v_exact - e_n_exact) / total_Rp_sec) * midCumRp).toFixed(2);
        const halfRTerm = `0,5·${fmtF(layer.thickness, 4)}/${fmtF(layer.lambda, 4)}`;
        const halfRpTerm = layer.mu > 0 ? `0,5·${fmtF(layer.thickness, 4)}/${fmtF(layer.mu, 4)}` : '0';

        crossSection.push({
          index: ptIndex++,
          planeName: 'Середина утеплителя (середина слоя)',
          layerName: `${layer.name} (контрольная точка x = ${Math.round(midCumX_mm)} мм)`,
          coord_x_mm: Math.round(midCumX_mm),
          thickness_mm: Math.round(halfX_mm),
          R_layer: +halfR.toFixed(3),
          R_cumulative: +midCumR.toFixed(3),
          R_p_cumulative: +midCumRp.toFixed(3),
          temp_winter: t_w_mid,
          temp_heating: t_h_mid,
          E_sat: E_h_mid,
          e_partial: e_h_mid,
          delta_margin: +(E_h_mid - e_h_mid).toFixed(1),
          isInsulationMidpoint: true,
          rTermExpr: [...secRTerms, halfRTerm].join(' + '),
          rpTermExpr: [...secRpTerms, halfRpTerm].join(' + '),
        });

        moisturePoints.push({
          x: +(midCumX_mm / 1000).toFixed(3),
          name: `Середина утеплителя (${Math.round(halfX_mm)} мм)`,
          temp: t_h_mid,
          E: E_h_mid,
          e: e_h_mid,
          isMidpoint: true,
        });
      }

      cumX_mm += layer.thickness * 1000;
      cumR += meta.R_exact;
      cumRp += meta.Rp_exact;

      if (isAirGapLayer) {
        secRTerms.push(fmtF(R_zvp, 2));
        if (airGapMuMode === 'mu_1') {
          secRpTerms.push(`${fmtF(layer.thickness, 3)}/1`);
        }
      } else {
        secRTerms.push(`${fmtF(layer.thickness, 4)}/${fmtF(layer.lambda, 4)}`);
        secRpTerms.push(
          layer.isVaporBarrier
            ? fmtF(layer.R_p, 3)
            : layer.mu > 0
            ? `${fmtF(layer.thickness, 4)}/${fmtF(layer.mu, 4)}`
            : '0'
        );
      }

      const t_w = roundT(t_v - q_winter * cumR);
      const t_h = roundT(t_v - q_heat * cumR);
      const E_h = getSaturatedVaporPressure(t_h);
      const e_h = +(e_v_exact - ((e_v_exact - e_n_exact) / total_Rp_sec) * cumRp).toFixed(2);

      const thkMmVal = layer.thickness * 1000;
      const formattedThkMm = thkMmVal < 10 ? +thkMmVal.toFixed(2) : Math.round(thkMmVal);
      const formattedCoordX =
        Math.abs(cumX_mm - Math.round(cumX_mm)) < 0.001
          ? Math.round(cumX_mm)
          : +cumX_mm.toFixed(2);

      crossSection.push({
        index: ptIndex++,
        planeName: isLastLayer
          ? `Наружная поверхность покрытия τн (${layer.name})`
          : layer.isVaporBarrier
          ? `Граница пароизоляции: ${layer.name}`
          : `Граница: ${layer.name}`,
        layerName: layer.name,
        coord_x_mm: formattedCoordX,
        thickness_mm: formattedThkMm,
        R_layer: layer.R,
        R_cumulative: +cumR.toFixed(3),
        R_p_cumulative: +cumRp.toFixed(3),
        temp_winter: t_w,
        temp_heating: t_h,
        E_sat: E_h,
        e_partial: e_h,
        delta_margin: +(E_h - e_h).toFixed(1),
        isVaporBarrier: Boolean(layer.isVaporBarrier),
        rTermExpr: secRTerms.join(' + '),
        rpTermExpr: secRpTerms.join(' + '),
      });

      moisturePoints.push({
        x: +(cumX_mm / 1000).toFixed(3),
        name: `Граница: ${layer.name}`,
        temp: t_h,
        E: E_h,
        e: e_h,
      });
    });

    // Наружный воздух (через наружный пограничный слой 1/αн)
    crossSection.push({
      index: ptIndex++,
      planeName: 'Наружный воздух tн',
      layerName: 'Наружный пограничный слой (1/αн) и наружная среда',
      coord_x_mm: Math.round(cumX_mm),
      thickness_mm: 0,
      R_layer: R_alpha_n,
      R_cumulative: R_total_sec,
      R_p_cumulative: total_Rp_sec,
      temp_winter: t_n_sec,
      temp_heating: t_n_moisture,
      E_sat: getSaturatedVaporPressure(t_n_moisture),
      e_partial: e_n,
      delta_margin: +(getSaturatedVaporPressure(t_n_moisture) - e_n).toFixed(1),
    });

    const condensationRisk = moisturePoints.some((p) => p.e >= p.E);

    return {
      name: sectionName,
      type,
      description,
      R_slab_section: slabLayerR,
      R_total_section: R_total_sec,
      thermalInertia_D: d_sec,
      design_t_out: t_n_sec,
      heatAssimilation_Yv: secYvInfo.Y_v,
      heatAssimilationCase: secYvInfo.caseUsed,
      tau_v_steady: tau_v_sec_steady,
      tau_v_winter: tau_v_sec_winter,
      tau_v_heating: tau_v_sec_heat,
      delta_t_winter: delta_t_sec_winter,
      crossSectionProfile: crossSection,
      moisturePoints,
      condensationRisk,
      total_Rp: total_Rp_sec,
    };
  };

  // Сначала проверяем влажностный режим БЕЗ пароизоляции (как в СП 2.04.01 / PDF стр. 21-22).
  // Оба сечения покрытия рассчитываются при единой расчетной зимней температуре t_n_roof (по D_min = D_пуст).
  const worstCheckNoVB = buildRoofSectionData(
    'worst',
    'Худшее сечение (по ребру плиты)',
    `Сечение II через сплошное бетонное ребро h=${slabH}мм без воздушной прослойки (минимальное термическое сопротивление Rпл = ${R_rib_worst} м²·°С/Вт)`,
    R_rib_worst,
    ribLayers,
    null,
    t_n_roof,
    D_roof_rib
  );
  const voidCheckNoVB = buildRoofSectionData(
    'void',
    'Сечение по пустоте плиты',
    `Сечение I через круглую пустоту плиты с замкнутой воздушной прослойкой (Rпл = ${R_void_section} м²·°С/Вт)`,
    R_void_section,
    voidLayers,
    null,
    t_n_roof,
    D_roof_void
  );

  // Пароизоляция НЕ добавляется автоматически при выявлении конденсации —
  // пользователь задаёт её самостоятельно (предпочтительно свою пароизоляцию) в ov.roofVaporBarrier.
  const needsVaporBarrier = voidCheckNoVB.condensationRisk || worstCheckNoVB.condensationRisk;
  let chosenVbLayer: CalculatedLayer | null = null;
  let roofVaporBarrierInfo: AppliedVaporBarrierInfo | null = null;
  let worstSectionData = worstCheckNoVB;
  let voidSectionData = voidCheckNoVB;

  if (ov.roofVaporBarrier !== undefined) {
    const manualVb = makeRoofVaporBarrier(ov.roofVaporBarrier, false);
    if (manualVb) {
      chosenVbLayer = manualVb.layer;
      roofVaporBarrierInfo = manualVb.info;
      const chosenPlacement = roofPlacementOpt.id;
      worstSectionData = buildRoofSectionData(
        'worst',
        'Худшее сечение (по ребру плиты)',
        `Сечение II через сплошное бетонное ребро h=${slabH}мм с пароизоляцией (${manualVb.info.shortName}, Rпл = ${R_rib_worst} м²·°С/Вт)`,
        R_rib_worst,
        ribLayers,
        manualVb.layer,
        t_n_roof,
        D_roof_rib,
        chosenPlacement
      );
      voidSectionData = buildRoofSectionData(
        'void',
        'Сечение по пустоте плиты',
        `Сечение I через круглую пустоту плиты с пароизоляцией (${manualVb.info.shortName}, Rпл = ${R_void_section} м²·°С/Вт)`,
        R_void_section,
        voidLayers,
        manualVb.layer,
        t_n_roof,
        D_roof_void,
        chosenPlacement
      );
    }
  }

  const vaporBarrierAdded = Boolean(chosenVbLayer);
  const activeSection = voidSectionData;
  const activeRoofVbPlacement: RoofVaporBarrierPlacement =
    (roofVaporBarrierInfo?.placement as RoofVaporBarrierPlacement) || 'before_insulation';

  // Расчет слоев для сводной таблицы покрытия (без дублирования плиты, с учетом расположения пароизоляции!)
  // Для многопустотной плиты в столбце λ указывается λ материала (железобетон 1.92 А / 2.04 Б),
  // а фактическое термическое сопротивление в расчетном сечении по пустоте R = R_пуст = 2·δ_ф/λ_б + R_звп!
  const roofVbRExact = chosenVbLayer ? chosenVbLayer.thickness / chosenVbLayer.lambda : 0;
  const R_roof_total_with_vb = +(R_roof_total_exact + roofVbRExact).toFixed(2);
  const R_roof_fact = voidSectionData.R_total_section;
  const hollowSlabRpForTable = +((2 * delta_flange_actual) / concreteMu + airGapRpExact).toFixed(3);
  const hollowSlabSummaryLayer: CalculatedLayer = {
    name: `Многопустотная ж/б плита h=${slabH}мм`,
    materialId: 'reinforced_concrete',
    materialName: `Железобетон (λ=${concreteLambda}, пустоты d=${slabVoidD}мм, 2 полки по ${Math.round(delta_flange_actual * 1000)} мм${airGapMuMode === 'mu_1' ? ', μвозд=1' : ', Rп.возд=0'})`,
    density: 2500,
    thickness: h_m,
    lambda: concreteLambda,
    R: R_void_section,
    s: concreteS,
    D: +(((2 * delta_flange_actual) / concreteLambda) * concreteS).toFixed(2),
    mu: concreteMu,
    R_p: hollowSlabRpForTable,
    tempInside: 0,
    tempOutside: 0,
    E_inside: 0,
    E_outside: 0,
    e_inside: 0,
    e_outside: 0,
    isHollowSlab: true,
  };
  const roofLayersCalculated: CalculatedLayer[] = assembleRoofLayers(
    [hollowSlabSummaryLayer],
    chosenVbLayer,
    activeRoofVbPlacement
  );

  const delta_t_norm_roof = ov.delta_t_norm_roof ?? bTypeDef.delta_t_norm_roof;
  const R_roof_norm_latest_req = +(bTypeDef.R_norm_roof * n_roof).toFixed(2);
  const roofRCompliant = R_roof_fact >= R_roof_req && R_roof_fact >= R_roof_norm_latest_req;

  // Защищённый вариант формируется только из явно выбранной пользователем пароизоляции (без автодобавления)
  const protectedWorstSection = worstSectionData;
  const protectedVoidSection = voidSectionData;
  const protectedRoofVaporBarrier = roofVaporBarrierInfo;

  const roofTotalTerms = [
    `1/${fmtF(alpha_v_roof, 1)}`,
    ...roofLayersCalculated.map((l) =>
      l.isHollowSlab ? `${fmtF(l.R, 3)} (R_пуст)` : l.isAirGap ? fmtF(l.R, 3) : `${fmtF(l.thickness, 4)}/${fmtF(l.lambda, 4)}`
    ),
    `1/${fmtF(alpha_n_roof, 1)}`,
  ];
  const roof_R_total_symbolic = 'R_0^ф = 1/α_в + R_пуст + Σ(δ_i / λ_i) + 1/α_н';
  const roof_R_total_substituted = `${roofTotalTerms.join(' + ')} = ${fmtF(R_roof_fact, 2)} м²·°C/Вт`;
  const roof_delta_t_symbolic = 'Δt_в = (t_в − t_н) / (R_0^ф · α_в)';
  const roof_delta_t_substituted = `(${fmtF(t_v, 1)} − (${fmtF(t_n_roof, 1)})) / (${fmtF(R_roof_fact, 2)} · ${fmtF(alpha_v_roof, 1)}) = ${fmtF(activeSection.delta_t_winter, 2)} °C`;
  const roof_tau_v_symbolic = 'τ_в = t_в − Δt_в';
  const roof_tau_v_substituted = `${fmtF(t_v, 1)} − ${fmtF(activeSection.delta_t_winter, 2)} = ${fmtF(activeSection.tau_v_winter, 2)} °C`;

  const roofResult: RoofCalculationResult = {
    construction: roofDef,
    insulation: insDef,
    alpha_v: alpha_v_roof,
    alpha_n: alpha_n_roof,
    hollowCore: {
      height: slabH,
      voidDiameter: slabVoidD,
      spacing: slabSpacing,
      concreteLambda,
      concreteS,
      concreteMu,
      delta_flange_actual: +delta_flange_actual.toFixed(4),
      airGapMuMode,
      a_eq,
      b_rib,
      delta_flange_eq,
      R_1_rib,
      R_2_void,
      R_parallel,
      R_perpendicular,
      R_slab,
      R_rib_worst,
      R_void_section,
    },
    layers: roofLayersCalculated,
    R_without_insulation: +R_roof_without_ins.toFixed(3),
    R_without_ins_symbolic: roof_R_without_ins_symbolic,
    R_without_ins_substituted: roof_R_without_ins_substituted,
    delta_insulation_calc: +delta_roof_ins_calc.toFixed(3),
    delta_ins_symbolic: roof_delta_ins_symbolic,
    delta_ins_substituted: roof_delta_ins_substituted,
    delta_insulation_adopted: delta_roof_ins_adopted,
    R_total: R_roof_fact,
    R_total_symbolic: roof_R_total_symbolic,
    R_total_substituted: roof_R_total_substituted,
    delta_t_symbolic: roof_delta_t_symbolic,
    delta_t_substituted: roof_delta_t_substituted,
    tau_v_symbolic: roof_tau_v_symbolic,
    tau_v_substituted: roof_tau_v_substituted,
    R_total_reduced: R_roof_total_with_vb,
    R_required: R_roof_req,
    R_norm_latest: bTypeDef.R_norm_roof,
    thermalInertia_D: D_roof,
    thermalInertia_D_void: D_roof_void,
    thermalInertia_D_rib: D_roof_rib,
    heatAssimilation_Yv: activeSection.heatAssimilation_Yv,
    heatAssimilationCase: activeSection.heatAssimilationCase,
    heatingIrregularity_m: heatingM,
    design_t_out: t_n_roof,
    designTempRule: roofDesignTempInfo.ruleLabel,
    total_R_p: activeSection.total_Rp,
    total_R_p_void: voidSectionData.total_Rp,
    total_R_p_rib: worstSectionData.total_Rp,
    needsVaporBarrier,
    vaporBarrierAdded,
    vaporBarrier: roofVaporBarrierInfo,
    delta_t_actual: activeSection.delta_t_winter,
    delta_t_norm: delta_t_norm_roof,
    tau_v_steady: activeSection.tau_v_steady,
    tau_v_min: activeSection.tau_v_winter,
    dew_point: dew_point_internal,
    isRCompliant: roofRCompliant,
    isCompliant:
      roofRCompliant &&
      activeSection.tau_v_winter > dew_point_internal &&
      activeSection.delta_t_winter <= delta_t_norm_roof,
    moistureCondensationRisk: activeSection.condensationRisk,
    worstSection: worstSectionData,
    voidSection: voidSectionData,
    unprotectedWorstSection: worstCheckNoVB,
    unprotectedVoidSection: voidCheckNoVB,
    protectedWorstSection,
    protectedVoidSection,
    protectedVaporBarrier: protectedRoofVaporBarrier,
    activeSectionType,
    moisturePoints: activeSection.moisturePoints,
    crossSectionProfile: activeSection.crossSectionProfile,
  };

  // -------------------------------------------------------------
  // 4. РАСЧЕТ ТЕХНИЧЕСКОГО ПОДПОЛЬЯ (ПТП)
  // -------------------------------------------------------------
  const baseDef = BASEMENT_CONSTRUCTIONS[cipher.basementCode] || BASEMENT_CONSTRUCTIONS['ПТП10'];

  // Исходные слои перекрытия: кастомные либо стандартные (исключаем случайно попавшие слои пароизоляции)
  const filteredBaseCustomLayers = (ov.basementCustomLayers || []).filter(
    (cl) => !cl.isVaporBarrier && !cl.name.toLowerCase().startsWith('пароизоляция')
  );
  const baseLayersConfig = (filteredBaseCustomLayers.length > 0)
    ? filteredBaseCustomLayers.map((cl, i) => ({
        name: cl.name,
        materialName: cl.materialName,
        thickness: cl.thickness,
        isInsulation: Boolean(cl.isInsulation || cl.name.toLowerCase().includes('утепл')),
        materialId: cl.isInsulation ? 'insulation' : (cl.materialId || `custom_base_${i}`),
        customLambda: cl.lambda,
        customS: cl.s,
        customMu: cl.mu,
      }))
    : baseDef.layers.map((l) => ({
        ...l,
        materialName: undefined as string | undefined,
        customLambda: undefined as number | undefined,
        customS: undefined as number | undefined,
        customMu: undefined as number | undefined,
      }));

  // Термическое сопротивление перекрытия без утеплителя (используются условия эксплуатации ПТП по Прим. к табл. 5.2)
  const alpha_v_floor = ov.alpha_v_basement ?? ALPHA_V.floor_crawl_space;
  const alpha_n_crawl = ov.alpha_n_basement ?? ALPHA_N.crawl_space_interior;
  const alpha_v_plinth = ov.alpha_v_plinth_basement ?? ALPHA_V.plinth_crawl_space;
  const alpha_n_plinth = ov.alpha_n_plinth_basement ?? ALPHA_N.plinth_exterior;
  const alpha_n_label =
    Math.abs(alpha_n_crawl - 17.0) < 0.05
      ? '17,0 Вт/(м²·°C) — ребристое перекрытие / схема техподполья (по умолч., не 23!)'
      : Math.abs(alpha_n_crawl - 11.0) < 0.05
      ? '11,0 Вт/(м²·°C) — гладкое ж/б перекрытие (не 23!)'
      : Math.abs(alpha_n_crawl - 12.0) < 0.05
      ? '12,0 Вт/(м²·°C) — гладкое по табл. 6.4 СП 2.04.01-2020'
      : `${fmtF(alpha_n_crawl, 1)} Вт/(м²·°C) — задано пользователем`;
  let R_ptp_without_ins = 1 / alpha_v_floor + 1 / alpha_n_crawl;
  const rWithoutInsTerms: string[] = [`1/${fmtF(alpha_v_floor, 1)}`];
  for (const l of baseLayersConfig) {
    if (!l.isInsulation && l.materialId !== 'insulation') {
      const lambda = l.customLambda ?? getMaterialData(l.materialId, false, basementExpCond).lambda;
      R_ptp_without_ins += l.thickness / lambda;
      rWithoutInsTerms.push(`${fmtF(l.thickness, 4)}/${fmtF(lambda, 4)}`);
    }
  }
  rWithoutInsTerms.push(`1/${fmtF(alpha_n_crawl, 1)}`);

  const R_without_ins_symbolic = 'R_без ут = 1/α_в.п + Σ(δ_i / λ_i) + 1/α_п';
  const R_without_ins_substituted = `${rWithoutInsTerms.join(' + ')} = ${fmtF(R_ptp_without_ins, 3)} м²·°C/Вт`;

  // Расчет минимального требуемого сопротивления перекрытия над техподпольем R_min.пер:
  // Перекрытие моделируется как внутреннее ограждение (n = 1) между 1-м этажом (t_в) и техподпольем
  // с минимально допустимой температурой t_п.мин = +5 °C:
  //   R_min.пер = [n · (t_в - t_п.мин)] / (Δt_в.п^норм · α_в)
  const n_crawl_space = ov.n_basement ?? 1.0;
  const t_p_min = ov.basement_t_p_min ?? T_P_MIN_CRAWL_SPACE;
  const delta_t_norm_sanitary = ov.delta_t_norm_basement ?? bTypeDef.delta_t_norm_floor;
  const R_sanitary_req_calc =
    (n_crawl_space * (t_v - t_p_min)) / (delta_t_norm_sanitary * alpha_v_floor);
  const R_sanitary_req = +R_sanitary_req_calc.toFixed(2);

  const R_norm_table = bTypeDef.R_norm_basement;
  const R_min_auto = R_sanitary_req;
  const isRMinManual = ov.R_norm_basement !== undefined;
  const R_ptp_min = isRMinManual ? ov.R_norm_basement! : R_min_auto;

  const R_min_symbolic = 'R_min.пер = [n · (t_в − t_п.мин)] / (Δt_в.п^норм · α_в.п)';
  const R_min_substituted = `[${fmtF(n_crawl_space, 1)} · (${fmtF(t_v, 1)} − ${fmtF(t_p_min, 1)})] / (${fmtF(delta_t_norm_sanitary, 1)} · ${fmtF(alpha_v_floor, 1)}) = ${fmtF(R_sanitary_req_calc, 4)} ≈ ${fmtF(R_sanitary_req, 2)} м²·°C/Вт`;
  const R_min_sanitary_formula = `${R_min_symbolic} = ${R_min_substituted}`;
  const R_min_formula_expr = isRMinManual
    ? `${R_min_substituted} → принято вручную: ${fmtF(R_ptp_min, 2)} м²·°C/Вт`
    : R_min_substituted;

  const customBaseInsLayer =
    filteredBaseCustomLayers.length > 0
      ? filteredBaseCustomLayers.find(
          (cl) => cl.isInsulation || cl.name.toLowerCase().includes('утепл')
        )
      : undefined;
  const baseInsLambda =
    ov.basementInsulationConductivity ??
    (customBaseInsLayer && customBaseInsLayer.lambda > 0
      ? customBaseInsLayer.lambda
      : basementExpCond === 'А'
      ? insDef.lambda_A
      : insDef.lambda_B);
  const baseInsS = basementExpCond === 'А' ? insDef.s_A : insDef.s_B;

  const delta_base_ins_calc = (R_ptp_min - R_ptp_without_ins) * baseInsLambda;
  const delta_ins_symbolic = 'δ_ут.расч = (R_min.пер − R_без ут) · λ_ут';
  const delta_ins_substituted = `(${fmtF(R_ptp_min, 2)} − ${fmtF(R_ptp_without_ins, 3)}) · ${fmtF(baseInsLambda, 4)} = ${fmtF(delta_base_ins_calc, 4)} м (${fmtF(delta_base_ins_calc * 1000, 1)} мм)`;

  const isDeltaInsManual = ov.basementInsulationThickness !== undefined;
  const delta_base_ins_adopted =
    ov.basementInsulationThickness !== undefined
      ? Math.max(0, ov.basementInsulationThickness)
      : customBaseInsLayer && customBaseInsLayer.thickness >= 0
      ? customBaseInsLayer.thickness
      : delta_base_ins_calc <= 0
      ? 0
      : +(Math.max(0.05, Math.ceil(delta_base_ins_calc * 100) / 100)).toFixed(2);

  // Пароизоляция перекрытия над техподпольем (опциональная, с редактированием всех параметров)
  let baseVaporBarrierLayer: CalculatedLayer | null = null;
  let baseVaporBarrierInfo: AppliedVaporBarrierInfo | null = null;
  let baseVbRExact = 0;
  let baseVbRpExact = 0;
  const baseVbPlacementOpt = getBasementPlacementOption(ov.basementVaporBarrier?.placement);
  const resolvedBaseVb = resolveVaporBarrier(ov.basementVaporBarrier);
  if (resolvedBaseVb) {
    const thkM = resolvedBaseVb.thicknessMm / 1000;
    baseVbRExact = thkM / resolvedBaseVb.lambda;
    baseVbRpExact = resolvedBaseVb.R_p;
    baseVaporBarrierLayer = {
      name: `Пароизоляция (${resolvedBaseVb.shortName}, δ=${resolvedBaseVb.thicknessMm} мм, Rп=${resolvedBaseVb.R_p})`,
      materialName: resolvedBaseVb.name,
      density: resolvedBaseVb.density,
      thickness: thkM,
      lambda: resolvedBaseVb.lambda,
      R: +baseVbRExact.toFixed(4),
      s: resolvedBaseVb.s,
      D: +(baseVbRExact * resolvedBaseVb.s).toFixed(3),
      mu: resolvedBaseVb.mu,
      R_p: resolvedBaseVb.R_p,
      tempInside: 0,
      tempOutside: 0,
      E_inside: 0,
      E_outside: 0,
      e_inside: 0,
      e_outside: 0,
      isVaporBarrier: true,
    };
    baseVaporBarrierInfo = {
      materialId: resolvedBaseVb.materialId,
      name: resolvedBaseVb.name,
      shortName: resolvedBaseVb.shortName,
      thicknessMm: resolvedBaseVb.thicknessMm,
      R_p: resolvedBaseVb.R_p,
      mu: resolvedBaseVb.mu,
      lambda: resolvedBaseVb.lambda,
      s: resolvedBaseVb.s,
      density: resolvedBaseVb.density,
      placement: baseVbPlacementOpt.id,
      placementLabel: baseVbPlacementOpt.label,
      isNormativePlacement: baseVbPlacementOpt.isNormative,
      isAuto: false,
      isCustom: resolvedBaseVb.isCustom,
    };
  }

  const R_ptp_calculated_exact =
    R_ptp_without_ins + delta_base_ins_adopted / baseInsLambda + baseVbRExact;
  const R_ptp_calculated = +R_ptp_calculated_exact.toFixed(2);
  const isRManual =
    ov.basementROverride !== undefined &&
    Number.isFinite(ov.basementROverride) &&
    ov.basementROverride > 0;
  const R_ptp_total = isRManual ? +ov.basementROverride!.toFixed(2) : R_ptp_calculated;

  const rPtpTerms: string[] = [`1/${fmtF(alpha_v_floor, 1)}`];
  for (const l of baseLayersConfig) {
    const isIns = Boolean(l.isInsulation || l.materialId === 'insulation');
    const d = isIns ? delta_base_ins_adopted : l.thickness;
    const lambda = isIns
      ? (l.customLambda ?? baseInsLambda)
      : (l.customLambda ?? getMaterialData(l.materialId, false, basementExpCond).lambda);
    rPtpTerms.push(`${fmtF(d, 4)}/${fmtF(lambda, 4)}`);
  }
  if (baseVbRExact > 0 && baseVaporBarrierLayer) {
    rPtpTerms.push(`${fmtF(baseVaporBarrierLayer.thickness, 4)}/${fmtF(baseVaporBarrierLayer.lambda, 4)}`);
  }
  rPtpTerms.push(`1/${fmtF(alpha_n_crawl, 1)}`);

  const R_ptp_symbolic = 'R_ПТП = 1/α_в.п + Σ(δ_i / λ_i) + 1/α_п';
  const R_ptp_substituted = isRManual
    ? `${rPtpTerms.join(' + ')} = ${fmtF(R_ptp_calculated_exact, 3)} ≈ ${fmtF(R_ptp_calculated, 2)} → принято вручную: ${fmtF(R_ptp_total, 2)} м²·°C/Вт`
    : `${rPtpTerms.join(' + ')} = ${fmtF(R_ptp_calculated_exact, 3)} ≈ ${fmtF(R_ptp_total, 2)} м²·°C/Вт`;

  // Полный тепловой баланс технического подполья / подвала (СП 2.04.01-2020 Прил. К.1):
  // 1) Предварительный баланс №1 — с минимальным требуемым сопротивлением R_min.пер (R_ptp_min)
  const basementThermalBalanceMin = calculateBasementThermalBalance({
    plan: ov.basementPlan,
    t_v,
    t_out_design: climate.t_coldest_5days_092,
    R_ptp: R_ptp_min,
    alpha_v_plinth,
    alpha_n_plinth,
  });

  // 2) Окончательный баланс №2 — с фактическим сопротивлением перекрытия R_пер (R_ptp_total)
  const basementThermalBalanceRaw = calculateBasementThermalBalance({
    plan: ov.basementPlan,
    t_v,
    t_out_design: climate.t_coldest_5days_092,
    R_ptp: R_ptp_total,
    alpha_v_plinth,
    alpha_n_plinth,
  });

  const overrideP = ov.crawlSpacePipes;
  const t_p_crawl_space =
    overrideP?.crawlSpaceTempOverride ?? basementThermalBalanceRaw.t_p_calculated;
  const phi_p_crawl_space = overrideP?.crawlSpaceRHOverride ?? 75;
  const E_p = getSaturatedVaporPressure(t_p_crawl_space);
  const e_p_exact = (phi_p_crawl_space / 100) * E_p;
  const e_p = +e_p_exact.toFixed(2);
  const dew_point_basement = getDewPoint(e_p_exact);

  // Если t_п задана пользователем вручную — пересчитываем τ_в^НС, τ_н^НС, τ_в^НСП и E(τ_в) от фактической t_п
  const tau_v_basement_wall =
    overrideP?.crawlSpaceTempOverride !== undefined
      ? +(
          t_p_crawl_space -
          (t_p_crawl_space - climate.t_coldest_5days_092) /
            (alpha_v_plinth * basementThermalBalanceRaw.R_plinth)
        ).toFixed(2)
      : basementThermalBalanceRaw.tau_v_plinth_above;
  const tau_n_basement_wall =
    overrideP?.crawlSpaceTempOverride !== undefined
      ? +(
          climate.t_coldest_5days_092 +
          (t_p_crawl_space - climate.t_coldest_5days_092) /
            (alpha_n_plinth * basementThermalBalanceRaw.R_plinth)
        ).toFixed(2)
      : basementThermalBalanceRaw.tau_n_plinth_above;
  const tau_v_plinth_below =
    overrideP?.crawlSpaceTempOverride !== undefined
      ? +(
          t_p_crawl_space -
          (t_p_crawl_space - climate.t_coldest_5days_092) / (alpha_v_plinth * 2.1)
        ).toFixed(2)
      : basementThermalBalanceRaw.tau_v_plinth_below;
  const E_tau_plinth_above = getSaturatedVaporPressure(tau_v_basement_wall);
  const E_tau_plinth_below = getSaturatedVaporPressure(tau_v_plinth_below);

  const basementThermalBalance: BasementThermalBalanceResult =
    overrideP?.crawlSpaceTempOverride !== undefined
      ? {
          ...basementThermalBalanceRaw,
          tau_v_plinth_above: tau_v_basement_wall,
          tau_n_plinth_above: tau_n_basement_wall,
          tau_v_plinth_below,
          E_tau_plinth_above,
          E_tau_plinth_below,
          tau_v_plinth_above_substituted: `${fmtF(t_p_crawl_space, 2)} − (${fmtF(t_p_crawl_space, 2)} − (${fmtF(climate.t_coldest_5days_092, 1)})) / (${fmtF(alpha_v_plinth, 1)} · ${fmtF(basementThermalBalanceRaw.R_plinth, 2)}) = ${fmtF(tau_v_basement_wall, 2)} °C`,
          tau_n_plinth_above_substituted: `${fmtF(climate.t_coldest_5days_092, 1)} + (${fmtF(t_p_crawl_space, 2)} − (${fmtF(climate.t_coldest_5days_092, 1)})) / (${fmtF(alpha_n_plinth, 1)} · ${fmtF(basementThermalBalanceRaw.R_plinth, 2)}) = ${fmtF(tau_n_basement_wall, 2)} °C`,
          tau_v_plinth_below_substituted: `${fmtF(t_p_crawl_space, 2)} − (${fmtF(t_p_crawl_space, 2)} − (${fmtF(climate.t_coldest_5days_092, 1)})) / (${fmtF(alpha_v_plinth, 1)} · 2,1) = ${fmtF(tau_v_plinth_below, 2)} °C`,
        }
      : basementThermalBalanceRaw;

  // Уточнение толщины утеплителя при теплом подвале (когда фактическая t_п > t_п.мин, напр. t_п = +11,7 °C):
  //   R_тр.факт = [n · (t_в − t_п)] / (Δt_в.п^норм · α_в.п)
  //   δ_ут.факт = (R_тр.факт − R_без ут) · λ_ут
  const R_req_actual_tp_exact = Math.max(
    0,
    (n_crawl_space * (t_v - t_p_crawl_space)) / (delta_t_norm_sanitary * alpha_v_floor)
  );
  const R_req_actual_tp = +R_req_actual_tp_exact.toFixed(2);
  const R_req_actual_tp_symbolic = 'R_тр.факт = [n · (t_в − t_п)] / (Δt_в.п^норм · α_в.п)';
  const R_req_actual_tp_substituted = `[${fmtF(n_crawl_space, 1)} · (${fmtF(t_v, 1)} − ${fmtF(t_p_crawl_space, 2)})] / (${fmtF(delta_t_norm_sanitary, 1)} · ${fmtF(alpha_v_floor, 1)}) = ${fmtF(R_req_actual_tp_exact, 3)} ≈ ${fmtF(R_req_actual_tp, 2)} м²·°C/Вт`;

  const delta_ins_warm_exact = (R_req_actual_tp_exact - R_ptp_without_ins) * baseInsLambda;
  const delta_insulation_warm_calc = +delta_ins_warm_exact.toFixed(4);
  const delta_insulation_warm_recommended =
    delta_ins_warm_exact <= 0
      ? 0
      : +(Math.ceil(delta_ins_warm_exact * 100) / 100).toFixed(2);
  const delta_ins_warm_symbolic = 'δ_ут.факт = (R_тр.факт − R_без ут) · λ_ут';
  const delta_ins_warm_substituted = `(${fmtF(R_req_actual_tp_exact, 3)} − ${fmtF(R_ptp_without_ins, 3)}) · ${fmtF(baseInsLambda, 4)} = ${fmtF(delta_insulation_warm_calc, 4)} м (${fmtF(delta_insulation_warm_calc * 1000, 1)} мм)`;
  const isBasementWarm = t_p_crawl_space > t_p_min + 0.05;
  const canReduceInsulation =
    isBasementWarm && delta_insulation_warm_recommended < delta_base_ins_adopted - 1e-6;

  const delta_t_floor_exact = (t_v - t_p_crawl_space) / (R_ptp_total * alpha_v_floor);
  const delta_t_floor = +delta_t_floor_exact.toFixed(2);
  const delta_t_floor_symbolic = 'Δt_в.п = (t_в − t_п) / (R_ПТП · α_в.п)';
  const delta_t_floor_substituted = `(${fmtF(t_v, 1)} − ${fmtF(t_p_crawl_space, 2)}) / (${fmtF(R_ptp_total, 2)} · ${fmtF(alpha_v_floor, 1)}) = ${fmtF(delta_t_floor, 2)} °C`;
  const tau_v_floor = +(t_v - delta_t_floor).toFixed(2);

  const baseLayersExactR: number[] = [];
  const baseLayersExactRp: number[] = [];
  const baseLayersIsIns: boolean[] = [];
  const baseLayersCalculated: CalculatedLayer[] = [];

  const insIdxBase = baseLayersConfig.findIndex((l) => l.isInsulation || l.materialId === 'insulation');
  let baseVbInsertIndex = insIdxBase >= 0 ? insIdxBase : 0;
  const baseVbPlacementId: BasementVaporBarrierPlacement = baseVbPlacementOpt.id;
  if (baseVbPlacementId === 'inner_surface') {
    baseVbInsertIndex = 0;
  } else if (baseVbPlacementId === 'after_layer_1') {
    baseVbInsertIndex = Math.min(1, baseLayersConfig.length);
  } else if (baseVbPlacementId === 'after_insulation') {
    baseVbInsertIndex = insIdxBase >= 0 ? insIdxBase + 1 : baseLayersConfig.length;
  }

  const pushBaseVb = () => {
    if (!baseVaporBarrierLayer) return;
    baseLayersCalculated.push(baseVaporBarrierLayer);
    baseLayersExactR.push(baseVbRExact);
    baseLayersExactRp.push(baseVbRpExact);
    baseLayersIsIns.push(false);
  };

  baseLayersConfig.forEach((l, idx) => {
    if (baseVaporBarrierLayer && idx === baseVbInsertIndex) {
      pushBaseVb();
    }
    const isIns = Boolean(l.isInsulation || l.materialId === 'insulation');
    const d = isIns ? delta_base_ins_adopted : l.thickness;
    const baseMat = getMaterialData(l.materialId, isIns, basementExpCond);
    const lambda = isIns ? (l.customLambda ?? baseInsLambda) : (l.customLambda ?? baseMat.lambda);
    const s = isIns ? (l.customS ?? baseInsS) : (l.customS ?? baseMat.s);
    const mu = l.customMu ?? baseMat.mu;
    const rExact = d / lambda;
    const rpExact = mu > 0 ? d / mu : 0;
    baseLayersExactR.push(rExact);
    baseLayersExactRp.push(rpExact);
    baseLayersIsIns.push(isIns);
    const r = +rExact.toFixed(4);
    baseLayersCalculated.push({
      name: l.name,
      materialId: l.materialId,
      materialName: l.materialName || (isIns ? insDef.name : baseMat.name),
      thickness: d,
      lambda,
      R: r,
      s,
      D: +(rExact * s).toFixed(2),
      mu,
      R_p: +rpExact.toFixed(3),
      tempInside: 0,
      tempOutside: 0,
      E_inside: 0,
      E_outside: 0,
      e_inside: 0,
      e_outside: 0,
    });
  });
  if (baseVaporBarrierLayer && baseVbInsertIndex >= baseLayersConfig.length) {
    pushBaseVb();
  }

  // Расчет температурного профиля и влажности перекрытия над техподпольем (точные некругленные R)
  const basementCrossSection: CrossSectionTemperaturePoint[] = [];
  const basementMoisturePoints: {
    x: number;
    name: string;
    temp: number;
    E: number;
    e: number;
    isMidpoint?: boolean;
  }[] = [];

  const R_alpha_v_base_exact = 1 / alpha_v_floor;
  const R_alpha_n_base_exact = 1 / alpha_n_crawl;
  const R_alpha_v_base = +R_alpha_v_base_exact.toFixed(4);
  const R_alpha_n_base = +R_alpha_n_base_exact.toFixed(4);
  const total_R_base_exact = isRManual
    ? R_ptp_total
    : R_alpha_v_base_exact + baseLayersExactR.reduce((s, r) => s + r, 0) + R_alpha_n_base_exact;
  const total_R_base = +total_R_base_exact.toFixed(2);
  const total_Rp_base_exact =
    R_pv + baseLayersExactRp.reduce((s, rp) => s + rp, 0) + R_pn;
  const total_R_p_base = +total_Rp_base_exact.toFixed(2);

  const q_base_heat = (t_v - t_p_crawl_space) / total_R_base;

  // Точка 0: Воздух 1 этажа
  basementCrossSection.push({
    index: 0,
    planeName: 'Внутренний воздух 1 этажа tв',
    layerName: 'Воздушная среда помещения',
    coord_x_mm: 0,
    thickness_mm: 0,
    R_layer: 0,
    R_cumulative: 0,
    R_p_cumulative: 0,
    temp_winter: t_v,
    temp_heating: t_v,
    E_sat: getSaturatedVaporPressure(t_v),
    e_partial: e_v,
    delta_margin: +(getSaturatedVaporPressure(t_v) - e_v).toFixed(1),
  });

  // Точка 1: Поверхность пола
  const tau_floor_exact = t_v - q_base_heat * R_alpha_v_base_exact;
  const tau_floor = roundT(tau_floor_exact);
  const E_tau_floor = getSaturatedVaporPressure(tau_floor);
  const e_tau_floor = +(e_v_exact - ((e_v_exact - e_p_exact) / total_R_p_base) * R_pv).toFixed(2);
  const baseRTerms: string[] = [`1/${fmtF(alpha_v_floor, 1)}`];
  const baseRpTerms: string[] = ['1/37'];
  basementCrossSection.push({
    index: 1,
    planeName: 'Поверхность пола 1 этажа τв',
    layerName: 'Пограничный слой теплоотдачи пола (1/αв)',
    coord_x_mm: 0,
    thickness_mm: 0,
    R_layer: R_alpha_v_base,
    R_cumulative: R_alpha_v_base,
    R_p_cumulative: +R_pv.toFixed(3),
    temp_winter: tau_floor,
    temp_heating: tau_floor,
    E_sat: E_tau_floor,
    e_partial: e_tau_floor,
    delta_margin: +(E_tau_floor - e_tau_floor).toFixed(1),
    rTermExpr: baseRTerms.join(' + '),
    rpTermExpr: baseRpTerms.join(' + '),
  });

  basementMoisturePoints.push({
    x: 0,
    name: 'Поверхность пола',
    temp: tau_floor,
    E: E_tau_floor,
    e: e_tau_floor,
  });

  let cumBaseX_mm = 0;
  let cumBaseR = R_alpha_v_base_exact;
  let cumBaseRp = R_pv;
  let basePtIndex = 2;

  baseLayersCalculated.forEach((layer, idx) => {
    const rExact = baseLayersExactR[idx];
    const rpExact = baseLayersExactRp[idx];
    const isLastLayer = idx === baseLayersCalculated.length - 1;
    const isIns = Boolean(baseLayersIsIns[idx]);

    // Контрольная точка в середине утеплителя пола
    if (isIns) {
      const halfX_mm = (layer.thickness * 1000) / 2;
      const halfR = rExact / 2;
      const halfRp = rpExact / 2;
      const midCumX_mm = cumBaseX_mm + halfX_mm;
      const midCumR = cumBaseR + halfR;
      const midCumRp = cumBaseRp + halfRp;

      const t_mid = roundT(t_v - q_base_heat * midCumR);
      const E_mid = getSaturatedVaporPressure(t_mid);
      const e_mid = +(e_v_exact - ((e_v_exact - e_p_exact) / total_R_p_base) * midCumRp).toFixed(2);
      const halfRTerm = `0,5·${fmtF(layer.thickness, 4)}/${fmtF(layer.lambda, 4)}`;
      const halfRpTerm = layer.mu > 0 ? `0,5·${fmtF(layer.thickness, 4)}/${fmtF(layer.mu, 4)}` : '0';

      basementCrossSection.push({
        index: basePtIndex++,
        planeName: 'Середина утеплителя перекрытия (середина слоя)',
        layerName: `${layer.name} (контрольная точка x = ${Math.round(midCumX_mm)} мм)`,
        coord_x_mm: Math.round(midCumX_mm),
        thickness_mm: Math.round(halfX_mm),
        R_layer: +halfR.toFixed(3),
        R_cumulative: +midCumR.toFixed(3),
        R_p_cumulative: +midCumRp.toFixed(3),
        temp_winter: t_mid,
        temp_heating: t_mid,
        E_sat: E_mid,
        e_partial: e_mid,
        delta_margin: +(E_mid - e_mid).toFixed(1),
        isInsulationMidpoint: true,
        rTermExpr: [...baseRTerms, halfRTerm].join(' + '),
        rpTermExpr: [...baseRpTerms, halfRpTerm].join(' + '),
      });

      basementMoisturePoints.push({
        x: +(midCumX_mm / 1000).toFixed(3),
        name: `Середина утеплителя (${Math.round(halfX_mm)} мм)`,
        temp: t_mid,
        E: E_mid,
        e: e_mid,
        isMidpoint: true,
      });
    }

    cumBaseX_mm += layer.thickness * 1000;
    cumBaseR += rExact;
    cumBaseRp += rpExact;
    baseRTerms.push(`${fmtF(layer.thickness, 4)}/${fmtF(layer.lambda, 4)}`);
    baseRpTerms.push(
      layer.isVaporBarrier
        ? fmtF(layer.R_p, 3)
        : layer.mu > 0
        ? `${fmtF(layer.thickness, 4)}/${fmtF(layer.mu, 4)}`
        : '0'
    );

    const t_val = roundT(t_v - q_base_heat * cumBaseR);
    const E_val = getSaturatedVaporPressure(t_val);
    const e_val = +(e_v_exact - ((e_v_exact - e_p_exact) / total_R_p_base) * cumBaseRp).toFixed(2);

    const thkMmVal = layer.thickness * 1000;
    const formattedThkMm = thkMmVal < 10 ? +thkMmVal.toFixed(2) : Math.round(thkMmVal);
    const formattedCoordX =
      Math.abs(cumBaseX_mm - Math.round(cumBaseX_mm)) < 0.001
        ? Math.round(cumBaseX_mm)
        : +cumBaseX_mm.toFixed(2);

    basementCrossSection.push({
      index: basePtIndex++,
      planeName: isLastLayer
        ? `Потолок подполья τн (${layer.name})`
        : layer.isVaporBarrier
        ? `Граница пароизоляции: ${layer.name}`
        : `Граница: ${layer.name}`,
      layerName: layer.name,
      coord_x_mm: formattedCoordX,
      thickness_mm: formattedThkMm,
      R_layer: layer.R,
      R_cumulative: +cumBaseR.toFixed(3),
      R_p_cumulative: +cumBaseRp.toFixed(3),
      temp_winter: t_val,
      temp_heating: t_val,
      E_sat: E_val,
      e_partial: e_val,
      delta_margin: +(E_val - e_val).toFixed(1),
      isVaporBarrier: Boolean(layer.isVaporBarrier),
      rTermExpr: baseRTerms.join(' + '),
      rpTermExpr: baseRpTerms.join(' + '),
    });

    basementMoisturePoints.push({
      x: +(cumBaseX_mm / 1000).toFixed(3),
      name: `Граница: ${layer.name}`,
      temp: t_val,
      E: E_val,
      e: e_val,
    });
  });

  // Воздух техподполья (через пограничный слой 1/αн)
  basementCrossSection.push({
    index: basePtIndex++,
    planeName: 'Воздух технического подполья tп',
    layerName: 'Пограничный слой теплоотдачи подполья (1/αн) и среда подполья',
    coord_x_mm: Math.round(cumBaseX_mm),
    thickness_mm: 0,
    R_layer: R_alpha_n_base,
    R_cumulative: total_R_base,
    R_p_cumulative: total_R_p_base,
    temp_winter: t_p_crawl_space,
    temp_heating: t_p_crawl_space,
    E_sat: E_p,
    e_partial: e_p,
    delta_margin: +(E_p - e_p).toFixed(1),
  });

  const baseMoistureRisk = basementMoisturePoints.some((p) => p.e >= p.E);
  const delta_t_floor_norm = ov.delta_t_norm_basement ?? bTypeDef.delta_t_norm_floor;
  const baseRCompliant = R_ptp_total >= R_ptp_min;
  const isCondensationOnWall =
    tau_v_basement_wall <= dew_point_basement ||
    tau_v_plinth_below <= dew_point_basement ||
    e_p_exact >= E_tau_plinth_above ||
    e_p_exact >= E_tau_plinth_below;

  const baseResult: BasementCalculationResult = {
    construction: baseDef,
    insulation: insDef,
    insulationLambda: baseInsLambda,
    insulationS: baseInsS,
    layers: baseLayersCalculated,
    R_without_insulation: +R_ptp_without_ins.toFixed(3),
    R_without_ins_symbolic,
    R_without_ins_substituted,
    delta_insulation_calc: +delta_base_ins_calc.toFixed(4),
    delta_ins_symbolic,
    delta_ins_substituted,
    delta_insulation_adopted: delta_base_ins_adopted,
    R_ptp_calculated,
    R_ptp: R_ptp_total,
    isRManual,
    R_ptp_symbolic,
    R_ptp_substituted,
    R_required: R_ptp_min,
    R_ptp_min: R_ptp_min,
    R_sanitary_req: R_sanitary_req,
    R_norm_table: R_norm_table,
    n_crawl_space: n_crawl_space,
    t_p_min,
    delta_t_norm_sanitary: delta_t_norm_sanitary,
    isRMinManual: isRMinManual,
    R_min_symbolic,
    R_min_substituted,
    R_min_formula_expr: R_min_formula_expr,
    R_min_sanitary_formula: R_min_sanitary_formula,
    alpha_v: alpha_v_floor,
    alpha_n: alpha_n_crawl,
    alpha_n_label,
    alpha_v_plinth,
    alpha_n_plinth,
    isDeltaInsManual,
    R_req_actual_tp,
    R_req_actual_tp_exact,
    R_req_actual_tp_symbolic,
    R_req_actual_tp_substituted,
    delta_insulation_warm_calc,
    delta_insulation_warm_recommended,
    delta_ins_warm_symbolic,
    delta_ins_warm_substituted,
    isBasementWarm,
    canReduceInsulation,
    total_R_p: total_R_p_base,
    vaporBarrier: baseVaporBarrierInfo,
    crawlSpaceTemp_t_p: t_p_crawl_space,
    crawlSpaceRH: phi_p_crawl_space,
    E_p,
    e_p,
    delta_t_floor,
    delta_t_floor_symbolic,
    delta_t_floor_substituted,
    delta_t_floor_norm,
    tau_v_floor,
    tau_v_basement_wall,
    tau_n_basement_wall,
    tau_v_plinth_below,
    E_tau_plinth_above,
    E_tau_plinth_below,
    R_plinth_symbolic: basementThermalBalance.R_plinth_symbolic,
    R_plinth_substituted: basementThermalBalance.R_plinth_substituted,
    tau_v_plinth_above_symbolic: basementThermalBalance.tau_v_plinth_above_symbolic,
    tau_v_plinth_above_substituted: basementThermalBalance.tau_v_plinth_above_substituted,
    tau_n_plinth_above_symbolic: basementThermalBalance.tau_n_plinth_above_symbolic,
    tau_n_plinth_above_substituted: basementThermalBalance.tau_n_plinth_above_substituted,
    tau_v_plinth_below_symbolic: basementThermalBalance.tau_v_plinth_below_symbolic,
    tau_v_plinth_below_substituted: basementThermalBalance.tau_v_plinth_below_substituted,
    dew_point_basement,
    isCondensationOnWall,
    isRCompliant: baseRCompliant,
    isCompliant:
      baseRCompliant &&
      delta_t_floor <= delta_t_floor_norm &&
      t_p_crawl_space >= t_p_min &&
      !isCondensationOnWall,
    moistureCondensationRisk: baseMoistureRisk,
    moisturePoints: basementMoisturePoints,
    crossSectionProfile: basementCrossSection,
    thermalBalanceMin: basementThermalBalanceMin,
    thermalBalance: basementThermalBalance,
  };

  // -------------------------------------------------------------
  // 5. РАСЧЕТ ОКНА И ВОЗДУХОПРОНИЦАЕМОСТИ (Шибеко 2018 разд. 6 + СН 2.01.05-2019)
  //    Таблицы 6.1, 6.2 (по участкам), 6.3 (Δp и Rв.тр с учетом h_цок и c_п(H/d)), 6.4 (СТБ 939-2013)
  // -------------------------------------------------------------
  const winDefRaw = WINDOW_VARIANTS[cipher.windowCode] || WINDOW_VARIANTS['О5'];
  const H = ov.windowOverride?.windowHeight ?? winDefRaw.dim.H;
  const B = ov.windowOverride?.windowWidth ?? winDefRaw.dim.B;
  const b1 = winDefRaw.dim.b1;
  const b1_prime = winDefRaw.dim.b1_prime ?? b1;
  const b2 = winDefRaw.dim.b2;
  const b4 = winDefRaw.dim.b4;
  // Если ширина окна B изменена пользователем — пропорционально корректируем ширину остекления b3/b3'
  const origOpaqueWidth =
    winDefRaw.typeScheme === 'I'
      ? 2 * b1 + 4 * b2 + b4
      : b1 + b1_prime + 2 * b2 + b4;
  const origGlazingWidth = Math.max(100, winDefRaw.dim.b3 + winDefRaw.dim.b3_prime);
  const newGlazingWidth = Math.max(100, B - origOpaqueWidth);
  const b3 =
    ov.windowOverride?.windowWidth !== undefined
      ? Math.round((winDefRaw.dim.b3 / origGlazingWidth) * newGlazingWidth)
      : winDefRaw.dim.b3;
  const b3_prime =
    ov.windowOverride?.windowWidth !== undefined
      ? Math.max(50, newGlazingWidth - b3)
      : winDefRaw.dim.b3_prime;
  const winDef: WindowVariantDef = {
    ...winDefRaw,
    dim: { ...winDefRaw.dim, H, B, b3, b3_prime },
  };
  const R_win_trans = ov.windowOverride?.R_glazing ?? winDef.R_sv;
  const R_win_opaque = ov.windowOverride?.R_profile ?? winDef.R_neopr;

  // Таблица 6.2: Поучастковый расчет приведенного сопротивления теплопередаче окна
  const zones: WindowZoneRow[] = [];
  const pushZone = (
    code: string,
    name: string,
    kind: 'opaque' | 'glazing',
    widthMm: number,
    heightMm: number,
    formulaText: string
  ) => {
    const area_m2 = +((Math.max(0, widthMm) * Math.max(0, heightMm)) / 1e6).toFixed(5);
    const R_zone = kind === 'glazing' ? R_win_trans : R_win_opaque;
    const F_over_R = +(area_m2 / R_zone).toFixed(4);
    zones.push({
      code,
      name,
      kind,
      widthMm: Math.round(widthMm),
      heightMm: Math.round(heightMm),
      formulaText,
      area_m2,
      R_zone,
      F_over_R,
    });
  };

  if (winDef.typeScheme === 'I') {
    // Вариант I (рис. 1.4а): две открывающиеся створки
    const h_frame = H - 2 * b1;
    const h_glaz = H - 2 * b1 - 2 * b2;
    const w_sashes_horiz = b3 + b3_prime + 4 * b2;
    pushZone('1', 'Верхний брусок коробки', 'opaque', B, b1, `B × b₁ = ${B} × ${b1}`);
    pushZone('2', 'Нижний брусок коробки', 'opaque', B, b1, `B × b₁ = ${B} × ${b1}`);
    pushZone('3', 'Левый боковой брусок коробки', 'opaque', b1, h_frame, `b₁ × (H − 2b₁) = ${b1} × ${h_frame}`);
    pushZone('4', 'Правый боковой брусок коробки', 'opaque', b1, h_frame, `b₁ × (H − 2b₁) = ${b1} × ${h_frame}`);
    pushZone('5', 'Вертикальный импост', 'opaque', b4, h_frame, `b₄ × (H − 2b₁) = ${b4} × ${h_frame}`);
    pushZone('6', 'Верхние бруски створок', 'opaque', w_sashes_horiz, b2, `(b₃ + b₃' + 4b₂) × b₂ = ${w_sashes_horiz} × ${b2}`);
    pushZone('7', 'Нижние бруски створок', 'opaque', w_sashes_horiz, b2, `(b₃ + b₃' + 4b₂) × b₂ = ${w_sashes_horiz} × ${b2}`);
    pushZone('8', 'Левые вертикальные бруски створок', 'opaque', 2 * b2, h_glaz, `2b₂ × (H − 2b₁ − 2b₂) = ${2 * b2} × ${h_glaz}`);
    pushZone('9', 'Правые вертикальные бруски створок', 'opaque', 2 * b2, h_glaz, `2b₂ × (H − 2b₁ − 2b₂) = ${2 * b2} × ${h_glaz}`);
    pushZone('I', 'Остекление левой створки (Fсв I)', 'glazing', b3, h_glaz, `b₃ × (H − 2b₁ − 2b₂) = ${b3} × ${h_glaz}`);
    pushZone('II', 'Остекление правой створки (Fсв II)', 'glazing', b3_prime, h_glaz, `b₃' × (H − 2b₁ − 2b₂) = ${b3_prime} × ${h_glaz}`);
  } else {
    // Вариант II (рис. 1.4б): левая часть глухая + правая часть открывающаяся
    const b_R = b1 + 2 * b2 + b3;
    const b_L = Math.max(0, B - b_R);
    const h_fixed = H - 2 * b1_prime;
    const h_frame_R = H - 2 * b1;
    const h_glaz_R = H - 2 * b1 - 2 * b2;
    const w_sash_horiz = b3 + 2 * b2;
    pushZone("1'", 'Верхняя коробка глухой части', 'opaque', b_L, b1_prime, `(b₁' + b₃' + b₄) × b₁' = ${b_L} × ${b1_prime}`);
    pushZone("1''", 'Верхняя коробка открывающейся части', 'opaque', b_R, b1, `(b₁ + 2b₂ + b₃) × b₁ = ${b_R} × ${b1}`);
    pushZone("2'", 'Нижняя коробка глухой части', 'opaque', b_L, b1_prime, `(b₁' + b₃' + b₄) × b₁' = ${b_L} × ${b1_prime}`);
    pushZone("2''", 'Нижняя коробка открывающейся части', 'opaque', b_R, b1, `(b₁ + 2b₂ + b₃) × b₁ = ${b_R} × ${b1}`);
    pushZone('3', 'Боковая коробка глухой части', 'opaque', b1_prime, h_fixed, `b₁' × (H − 2b₁') = ${b1_prime} × ${h_fixed}`);
    pushZone('4', 'Боковая коробка открывающейся части', 'opaque', b1, h_frame_R, `b₁ × (H − 2b₁) = ${b1} × ${h_frame_R}`);
    pushZone('5', 'Импост', 'opaque', b4, h_fixed, `b₄ × (H − 2b₁') = ${b4} × ${h_fixed}`);
    pushZone('6', 'Верхний брусок створки', 'opaque', w_sash_horiz, b2, `(b₃ + 2b₂) × b₂ = ${w_sash_horiz} × ${b2}`);
    pushZone('7', 'Нижний брусок створки', 'opaque', w_sash_horiz, b2, `(b₃ + 2b₂) × b₂ = ${w_sash_horiz} × ${b2}`);
    pushZone('8', 'Левый вертикальный брусок створки', 'opaque', b2, h_glaz_R, `b₂ × (H − 2b₁ − 2b₂) = ${b2} × ${h_glaz_R}`);
    pushZone('9', 'Правый вертикальный брусок створки', 'opaque', b2, h_glaz_R, `b₂ × (H − 2b₁ − 2b₂) = ${b2} × ${h_glaz_R}`);
    pushZone('I', 'Остекление глухой части (Fсв I)', 'glazing', b3_prime, h_fixed, `b₃' × (H − 2b₁') = ${b3_prime} × ${h_fixed}`);
    pushZone('II', 'Остекление створки (Fсв II)', 'glazing', b3, h_glaz_R, `b₃ × (H − 2b₁ − 2b₂) = ${b3} × ${h_glaz_R}`);
  }

  const F_win_total = +((H * B) / 1e6).toFixed(5);
  const F_win_trans = +zones
    .filter((z) => z.kind === 'glazing')
    .reduce((sum, z) => sum + z.area_m2, 0)
    .toFixed(5);
  const F_win_opaque = +(F_win_total - F_win_trans).toFixed(5);
  const F_over_R_opaque = +(F_win_opaque / R_win_opaque).toFixed(4);
  const F_over_R_trans = +(F_win_trans / R_win_trans).toFixed(4);
  const sum_F_over_R = +(F_over_R_opaque + F_over_R_trans).toFixed(4);

  // Приведенное сопротивление теплопередаче окна: Rт.ок = ΣF_i / Σ(F_i / R_i)
  const R_win_actual = +(F_win_total / (F_win_trans / R_win_trans + F_win_opaque / R_win_opaque)).toFixed(2);

  // Поэтажный расчет воздухопроницаемости окон (Шибеко 2018 п. 6.2 + СН 2.01.05-2019 по H/d)
  // Тип местности по умолчанию определяется автоматически по городу строительства, но может быть изменен пользователем
  const recommendedTerrainType: WindTerrainType = climate.defaultTerrainType || 'B';
  const terrainReason =
    climate.terrainReason || 'Тип B — городские территории с препятствиями высотой более 10 м';
  const isTerrainManual = Boolean(ov.windowTerrainType);
  const terrainType: WindTerrainType = ov.windowTerrainType || recommendedTerrainType;
  const h_plinth =
    ov.windowOverride?.plinthHeightOverride !== undefined &&
    !isNaN(ov.windowOverride.plinthHeightOverride)
      ? Math.max(0, ov.windowOverride.plinthHeightOverride)
      : basementThermalBalance.h_plinth_avg;
  const floorHeight =
    ov.windowOverride?.floorHeight !== undefined &&
    !isNaN(ov.windowOverride.floorHeight) &&
    ov.windowOverride.floorHeight > 0
      ? ov.windowOverride.floorHeight
      : 3.0;
  const hasAttic = ov.windowOverride?.hasAttic ?? true;
  const atticHeight = hasAttic ? 2.0 : 0;
  const shaftHeight =
    ov.windowOverride?.shaftHeight !== undefined &&
    !isNaN(ov.windowOverride.shaftHeight) &&
    ov.windowOverride.shaftHeight >= 0
      ? ov.windowOverride.shaftHeight
      : 0.7;
  const atticShaftHeight =
    ov.windowOverride?.atticShaftHeight !== undefined && !isNaN(ov.windowOverride.atticShaftHeight)
      ? Math.max(0, ov.windowOverride.atticShaftHeight)
      : +(atticHeight + shaftHeight).toFixed(2);
  const H_building = +(h_plinth + cipher.floorsCount * floorHeight + atticShaftHeight).toFixed(2);
  const buildingDepth =
    ov.windowOverride?.buildingDepth !== undefined && ov.windowOverride.buildingDepth > 0
      ? ov.windowOverride.buildingDepth
      : basementThermalBalance.shortSide;
  const H_over_d = +(H_building / Math.max(0.1, buildingDepth)).toFixed(2);

  // Аэродинамические коэффициенты c_н и c_п (по СН 2.01.05-2019 с интерполяцией по H/d, константа Шибеко или свой c_н - c_п)
  const autoAerodynamicByHd = ov.windowOverride?.autoAerodynamicByHd ?? true;
  const c_n_aero = ov.windowOverride?.c_n ?? C_N_AERODYNAMIC;
  const isManualDeltaC =
    ov.windowOverride?.delta_c_override !== undefined &&
    !isNaN(ov.windowOverride.delta_c_override) &&
    ov.windowOverride.delta_c_override > 0;
  const c_p_base =
    ov.windowOverride?.c_p !== undefined && !isNaN(ov.windowOverride.c_p)
      ? ov.windowOverride.c_p
      : autoAerodynamicByHd
      ? getLeewardAerodynamicCoeff(H_building, buildingDepth)
      : C_P_AERODYNAMIC;
  const delta_c_aero = isManualDeltaC
    ? +Number(ov.windowOverride!.delta_c_override).toFixed(4)
    : +(c_n_aero - c_p_base).toFixed(4);
  const c_p_aero = isManualDeltaC ? +(c_n_aero - delta_c_aero).toFixed(4) : c_p_base;

  const rho_n = +(353 / (273 + climate.t_coldest_5days_092)).toFixed(2); // при t_х.5(0.92), кг/м³
  const rho_v = +(353 / (273 + t_v)).toFixed(2); // кг/м³
  const delta_rho = +(rho_n - rho_v).toFixed(2);
  const G_norm_window = 10.0; // кг/(м²·ч)

  const floorsPermeability: FloorWindowPermeability[] = [];
  for (let fl = 1; fl <= cipher.floorsCount; fl++) {
    // Высота центра окна i-го этажа от уровня земли: h_i = h_цок + h_эт/2 + h_эт·(i − 1)
    const h_floor = +(h_plinth + floorHeight / 2 + floorHeight * (fl - 1)).toFixed(2);
    const k_i = getWindPressureHeightCoeff(h_floor, terrainType);

    // Разность давлений Δp_i = (H − h_i)·9.81·(ρ_н − ρ_в) + 0.5·ρ_н·v_ср²·(c_н − c_п)·k_i
    const delta_p_grav_exact = (H_building - h_floor) * 9.81 * delta_rho;
    const delta_p_wind_exact = 0.5 * rho_n * climate.wind_speed_winter ** 2 * delta_c_aero * k_i;
    const delta_p_exact = delta_p_grav_exact + delta_p_wind_exact;
    const delta_p_grav = +delta_p_grav_exact.toFixed(2);
    const delta_p_wind = +delta_p_wind_exact.toFixed(2);
    const delta_p = +delta_p_exact.toFixed(2);

    // Требуемое сопротивление воздухопроницанию R_в.тр = (1 / G_норм) · (Δp_i / 10)^(2/3)
    const R_v_req_exact = (1 / G_norm_window) * Math.pow(Math.max(1, delta_p_exact) / 10, 2 / 3);
    const R_v_req = +R_v_req_exact.toFixed(3);
    const R_v_max = +(1.2 * R_v_req_exact).toFixed(3);
    const classRange = getWindowClassRangeByRv(R_v_req, R_v_max);

    floorsPermeability.push({
      floor: fl,
      H_building,
      height: h_floor,
      k_i,
      delta_p_grav,
      delta_p_wind,
      delta_p,
      G_v_required: G_norm_window,
      R_v_required: R_v_req,
      R_v_max,
      windowClass: classRange.primaryClass,
      windowClassRangeText: classRange.classText,
    });
  }

  const R_norm_window = ov.R_norm_window ?? bTypeDef.R_norm_window ?? R_NORM.window;
  const winRCompliant = R_win_actual >= R_norm_window && R_win_actual >= bTypeDef.R_norm_window;

  const winResult: WindowCalculationResult = {
    windowDef: winDef,
    area_total: F_win_total,
    area_transparent: F_win_trans,
    area_opaque: F_win_opaque,
    R_opaque: R_win_opaque,
    R_transparent: R_win_trans,
    F_over_R_opaque,
    F_over_R_transparent: F_over_R_trans,
    sum_F_over_R,
    R_actual: R_win_actual,
    R_norm: R_norm_window,
    isCompliant: winRCompliant,
    zones,
    terrainType,
    recommendedTerrainType,
    terrainReason,
    isTerrainManual,
    h_plinth,
    buildingDepth,
    H_over_d,
    floorHeight,
    hasAttic,
    atticHeight,
    shaftHeight,
    atticShaftHeight,
    H_building,
    rho_n,
    rho_v,
    delta_rho,
    v_sr: climate.wind_speed_winter,
    c_n: c_n_aero,
    c_p: c_p_aero,
    autoAerodynamicByHd,
    delta_c: delta_c_aero,
    isManualDeltaC,
    G_norm: G_norm_window,
    floors: floorsPermeability,
  };

  // -------------------------------------------------------------
  // 6. ПРОВЕРКА СООТВЕТСТВИЯ ТРЕБУЕМОМУ СОПРОТИВЛЕНИЮ ТЕПЛОПЕРЕДАЧЕ Rт
  //    ПО ПОСЛЕДНИМ НОРМАМ (СН 2.04.02-2020 ТАБЛ. 7.1, СП 2.04.01-2020)
  // -------------------------------------------------------------
  const wallReqEffective = Math.max(wallResult.R_required, R_wall_norm_latest_req);
  const wallDeficit = +Math.max(0, wallReqEffective - wallResult.R_total).toFixed(2);
  const wallMinDeltaMm = Math.max(0, Math.ceil(((wallReqEffective - wallResult.R_without_insulation) * effectiveWallInsLambda) * 100) * 10);
  const wallSurfaceOk = wallResult.tau_v_min > wallResult.dew_point && wallResult.delta_t_actual <= wallResult.delta_t_norm;

  const roofReqEffective = Math.max(roofResult.R_required, R_roof_norm_latest_req);
  const roofDeficit = +Math.max(0, roofReqEffective - roofResult.R_total).toFixed(2);
  const roofMinDeltaMm = Math.max(0, Math.ceil(((roofReqEffective - R_roof_without_ins) * roofInsLambda) * 100) * 10);
  const roofSurfaceOk = roofResult.tau_v_min > roofResult.dew_point && roofResult.delta_t_actual <= roofResult.delta_t_norm;

  const baseReqEffective = baseResult.R_required;
  const baseDeficit = +Math.max(0, baseReqEffective - baseResult.R_ptp).toFixed(2);
  const baseRawDeltaMm = (baseReqEffective - R_ptp_without_ins) * baseInsLambda * 1000;
  const baseMinDeltaMm = baseRawDeltaMm <= 0 ? 0 : Math.max(50, Math.ceil(baseRawDeltaMm / 10) * 10);
  const baseSurfaceOk =
    baseResult.delta_t_floor <= baseResult.delta_t_floor_norm &&
    baseResult.crawlSpaceTemp_t_p >= t_p_min &&
    !baseResult.isCondensationOnWall;

  const winReqEffective = Math.max(winResult.R_norm, bTypeDef.R_norm_window);
  const winDeficit = +Math.max(0, winReqEffective - winResult.R_actual).toFixed(2);

  const normativeChecks: NormativeRCheck[] = [
    {
      id: 'wall',
      tabId: 'wall',
      title: 'Наружная стена',
      constructionCode: wallResult.construction.id,
      R_actual: wallResult.R_total,
      R_required: wallReqEffective,
      R_norm_base: bTypeDef.R_norm_wall,
      deficit: wallDeficit,
      isRCompliant: wallResult.isRCompliant,
      isSurfaceTempCompliant: wallSurfaceOk,
      isFullyCompliant: wallResult.isCompliant,
      normReference: `СН 2.04.02-2020, табл. 7.1 (Rт.норм = ${bTypeDef.R_norm_wall} м²·°С/Вт, n = ${n_wall})`,
      warningMessage: !wallResult.isRCompliant
        ? `Фактическое сопротивление теплопередаче наружной стены Rт = ${wallResult.R_total} м²·°С/Вт ниже требуемого Rт.тр = ${wallReqEffective} м²·°С/Вт (дефицит ${wallDeficit} м²·°С/Вт).`
        : !wallSurfaceOk
        ? `Нарушено санитарно-гигиеническое условие для стены: τв.min = ${wallResult.tau_v_min} °C (tр = ${wallResult.dew_point} °C), Δtв = ${wallResult.delta_t_actual} °C (норма ≤ ${wallResult.delta_t_norm} °C).`
        : null,
      recommendation: !wallResult.isRCompliant
        ? `Увеличьте толщину утеплителя ${insDef.id} не менее чем до ${wallMinDeltaMm} мм (либо сбросьте ручное переопределение толщины/норматива).`
        : null,
    },
    {
      id: 'roof',
      tabId: 'roof',
      title: 'Покрытие / чердачное перекрытие',
      constructionCode: roofResult.construction.id,
      R_actual: roofResult.R_total,
      R_required: roofReqEffective,
      R_norm_base: bTypeDef.R_norm_roof,
      deficit: roofDeficit,
      isRCompliant: roofResult.isRCompliant,
      isSurfaceTempCompliant: roofSurfaceOk,
      isFullyCompliant: roofResult.isCompliant,
      normReference: `СН 2.04.02-2020, табл. 7.1 (Rт.норм = ${bTypeDef.R_norm_roof} м²·°С/Вт, n = ${n_roof})`,
      warningMessage: !roofResult.isRCompliant
        ? `Фактическое сопротивление теплопередаче покрытия Rт = ${roofResult.R_total} м²·°С/Вт ниже требуемого Rт.тр = ${roofReqEffective} м²·°С/Вт (дефицит ${roofDeficit} м²·°С/Вт).`
        : !roofSurfaceOk
        ? `Нарушено санитарно-гигиеническое условие для покрытия: τв.min = ${roofResult.tau_v_min} °C (tр = ${roofResult.dew_point} °C), Δtв = ${roofResult.delta_t_actual} °C (норма ≤ ${roofResult.delta_t_norm} °C).`
        : null,
      recommendation: !roofResult.isRCompliant
        ? `Увеличьте толщину утеплителя ${insDef.id} в покрытии не менее чем до ${roofMinDeltaMm} мм.`
        : null,
    },
    {
      id: 'basement',
      tabId: 'basement',
      title: 'Перекрытие над техподпольем',
      constructionCode: baseResult.construction.id,
      R_actual: baseResult.R_ptp,
      R_required: baseReqEffective,
      R_norm_base: baseReqEffective,
      deficit: baseDeficit,
      isRCompliant: baseResult.isRCompliant,
      isSurfaceTempCompliant: baseSurfaceOk,
      isFullyCompliant: baseResult.isCompliant,
      normReference: `СП 2.04.01-2020 (R_min.пер = ${baseReqEffective} м²·°С/Вт, Δt_в.п ≤ ${baseResult.delta_t_floor_norm} °C, t_п ≥ ${t_p_min} °C)`,
      warningMessage: !baseResult.isRCompliant
        ? `Сопротивление теплопередаче перекрытия над техподпольем R_ПТП = ${baseResult.R_ptp} м²·°С/Вт ниже требуемого R_min.пер = ${baseReqEffective} м²·°С/Вт (дефицит ${baseDeficit} м²·°С/Вт).`
        : !baseSurfaceOk
        ? `Нарушен тепловой режим техподполья: Δt_в.п = ${baseResult.delta_t_floor} °C (норма ≤ ${baseResult.delta_t_floor_norm} °C), t_п = ${baseResult.crawlSpaceTemp_t_p} °C (норма ≥ ${t_p_min} °C), τ_в^НС = ${baseResult.tau_v_basement_wall} °C, τ_в^НСП = ${baseResult.tau_v_plinth_below} °C (t_р.п = ${baseResult.dew_point_basement} °C).`
        : null,
      recommendation: !baseResult.isRCompliant
        ? `Увеличьте толщину утеплителя перекрытия над подпольем до ${baseMinDeltaMm} мм.`
        : null,
    },
    {
      id: 'window',
      tabId: 'windows',
      title: 'Оконное заполнение',
      constructionCode: winResult.windowDef.id,
      R_actual: winResult.R_actual,
      R_required: winReqEffective,
      R_norm_base: bTypeDef.R_norm_window,
      deficit: winDeficit,
      isRCompliant: winResult.isCompliant,
      isSurfaceTempCompliant: true,
      isFullyCompliant: winResult.isCompliant,
      normReference: `СН 2.04.02-2020, табл. 7.1 (Rт.норм = ${bTypeDef.R_norm_window.toFixed(1)} м²·°С/Вт)`,
      warningMessage: !winResult.isCompliant
        ? `Приведенное сопротивление теплопередаче окна ${winResult.windowDef.id} Rт.ок = ${winResult.R_actual} м²·°С/Вт ниже нормативного Rт.норм = ${winReqEffective.toFixed(1)} м²·°С/Вт (дефицит ${winDeficit} м²·°С/Вт).`
        : null,
      recommendation: !winResult.isCompliant
        ? `Замените оконный блок на вариант с более теплым двухкамерным стеклопакетом (Rсв ≥ 1.05 м²·°С/Вт) или более теплым ПВХ-профилем.`
        : null,
    },
  ];

  const normativeWarnings = normativeChecks.filter((c) => !c.isFullyCompliant);

  const totalCompliance =
    wallResult.isCompliant &&
    roofResult.isCompliant &&
    baseResult.isCompliant &&
    winResult.isCompliant;

  return {
    cipher,
    climate,
    internalConditions: {
      t_v,
      phi_v,
      e_v,
      E_v,
      dew_point: dew_point_internal,
      zone: 'Зона 2 (Нормальная)',
      humidityRegime,
      humidityRegimeName: getHumidityRegimeName(humidityRegime, t_v),
      exploitationConditions: expCond,
      operatingConditionMode: opMode,
      basementExploitationConditions: basementExpCond,
      basementOperatingConditionMode: basementOpMode,
      buildingTypeId: bTypeKey,
      buildingTypeName: bTypeDef.name,
      roundTemperaturesToOneDecimal: roundTempToOne,
    },
    wall: wallResult,
    roof: roofResult,
    basement: baseResult,
    window: winResult,
    normativeChecks,
    normativeWarnings,
    summary: {
      totalCompliance,
      gradePoints: totalCompliance ? 10 : 8,
    },
  };
}

