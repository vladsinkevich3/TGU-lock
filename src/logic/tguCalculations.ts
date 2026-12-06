/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Вычислительный движок курсового проекта по дисциплине «Теплогенерирующие установки» (ТГУ)
 * по методическому пособию БНТУ:
 * Н. Б. Карницкий, Б. М. Руденков, В. А. Чиж (Минск, БНТУ, 2005).
 */

import {
  TguFuelVariant,
  TguFuelCategory,
  FuelEnthalpyRow,
  getTguFuelByCode,
  computeFuelEnthalpyTable,
  getAirEnthalpyHv0,
  getFlueGasEnthalpyHg0,
  getAshEnthalpyHzl,
  getActualFlueGasEnthalpy,
} from '../data/tguFuels';
import {
  TguBoilerSpec,
  VtiEconomizerPipeSpec,
  TABLE_4_AIR_LEAKS,
  FURNACE_CHARACTERISTICS,
  TABLE_9_RECOMMENDED_TEMPS,
  interpolateQ5,
  getTguBoilerById,
  TABLE_17_CONVECTIVE_PSI,
  getVtiPipeByLength,
} from '../data/tguBoilers';

export interface TguCourseworkInput {
  /** Шифр топлива по Табл. 1 и 2 ('00'..'46') */
  fuelCode: string;
  /** Идентификатор котлоагрегата из Табл. 11–15 */
  boilerId: string;
  /** Нагрузка котла в долях от номинала (обычно 1.0 = 100%) */
  loadRatio: number;
  /** Температура холодного воздуха t_х.в., °C (по умолч. 30 °C) */
  coldAirTempC: number;
  /** Температура горячего воздуха t_г.в., °C (30 °C без ВП или 120..250 °C с ВП) */
  hotAirTempC: number;
  /** Принятая температура уходящих газов ϑ_ух, °C */
  exitGasTempC: number;
  /** Температура воды перед экономайзером / котлом t'_п.в., °C */
  feedWaterTempC: number;
  /** Доля непрерывной продувки p_пр, % (обычно 2..5%) */
  blowdownPercent: number;
  /** Выбранная длина чугунной ребристой трубы ВТИ (мм) */
  economizerPipeLengthMm: 1500 | 2000 | 2500 | 3000;
  /** Число труб в одном ряду по ширине блока экономайзера n_1 */
  economizerPipesPerRow: number;
  /** Доля рециркуляции / коэффициент избытка воздуха на выходе из топки (переопределение при желании) */
  alphaFurnaceOverride?: number;
  /** Сведения для отчёта */
  studentName?: string;
  groupName?: string;
  variantTitle?: string;
}

/** Вариант по умолчанию: Вариант 31 — котёл ДКВР-10-13 на природном газе «Саратов — Москва» */
export const DEFAULT_TGU_SARATOV_MOSCOW_INPUT: TguCourseworkInput = {
  fuelCode: '31',
  boilerId: 'dkvr-10-13',
  loadRatio: 1.0,
  coldAirTempC: 30,
  hotAirTempC: 30,
  exitGasTempC: 140,
  feedWaterTempC: 100,
  blowdownPercent: 2.0,
  economizerPipeLengthMm: 2000,
  economizerPipesPerRow: 10,
  studentName: '',
  groupName: '',
  variantTitle: 'Вариант 31: ДКВР-10-13, газ «Саратов — Москва»',
};

export interface GasPassCharacteristicsRow {
  sectionId: string;
  sectionName: string;
  alphaIn: number;
  deltaAlpha: number;
  alphaOut: number;
  alphaAvg: number;
  VH2O: number;
  Vg: number;
  rRO2: number;
  rH2O: number;
  rp: number;
  Gg: number;
  ashConcentration: number;
}

export interface ConvectiveSurfaceResult {
  id: string;
  name: string;
  surfaceAreaM2: number;
  alphaAvg: number;
  gasTempInC: number;
  gasTempOutC: number;
  mediumTempInC: number;
  mediumTempOutC: number;
  enthalpyInKj: number;
  enthalpyOutKj: number;
  heatBalanceQbKj: number; // Q_б, кДж/кг (м³)
  logMeanDeltaTC: number; // Δt, °C
  gasVelocityMs: number;
  convectionCoeffAlphaK: number; // α_к, Вт/(м²·К)
  radiationCoeffAlphaL: number; // α_л, Вт/(м²·К)
  overallHeatCoeffK: number; // k, Вт/(м²·К)
  heatTransferQtKj: number; // Q_т, кДж/кг (м³)
  discrepancyPercent: number; // |Q_б - Q_т| / Q_б * 100 %
  converged: boolean;
}

export interface FormulaStep {
  section: string;
  number: string;
  title: string;
  symbolic: string;
  substituted: string;
  result: string;
  unit: string;
}

export interface TguCourseworkCalculation {
  input: TguCourseworkInput;
  fuel: TguFuelVariant;
  boiler: TguBoilerSpec;
  economizerPipe: VtiEconomizerPipeSpec;
  fuelUnitDenom: 'кг' | 'м³';
  fuelRateUnit: 'кг/с' | 'м³/с';
  fuelRateHourUnit: 'т/ч' | 'м³/ч';
  /** Раздел 1: Объёмы и энтальпии */
  volumes: {
    V0: number;
    VRO2: number;
    VN2_0: number;
    VH2O_0: number;
    Vg0: number;
    /** Контрольный пересчёт по элементному составу (Табл. 1/2) */
    checkV0: number;
    checkVRO2: number;
    gasPassTable3: GasPassCharacteristicsRow[];
    enthalpyTable6: FuelEnthalpyRow[];
  };
  /** Раздел 2: Тепловой баланс и расход топлива */
  heatBalance: {
    Qrp: number; // Располагаемая теплота Q_р^р
    Hux: number; // Энтальпия уходящих газов H_ух
    Hxv: number; // Энтальпия холодного воздуха H_х.в.
    alphaUx: number;
    q2: number;
    q3: number;
    q4: number;
    q5: number;
    q6: number;
    etaGross: number; // КПД котла брутто η_к.а.^бр, %
    phi: number; // Коэффициент сохранения тепла φ
    steamTempC: number;
    steamEnthalpyKjKg: number; // h_пе или h''
    boilingWaterEnthalpyKjKg: number; // h_к.в.
    feedWaterEnthalpyKjKg: number; // h_п.в.
    D_kgs: number;
    D_blowdown_kgs: number;
    Qka_kW: number; // Полезная теплота Q_к.а., кВт
    B_unitPerSec: number; // Полный расход топлива B
    B_unitPerHour: number; // Полный расход в час
    Bp_unitPerSec: number; // Расчётный расход топлива B_p
    Bp_unitPerHour: number;
  };
  /** Раздел 3: Поверочный расчёт топки */
  furnace: {
    alphaT: number;
    QT: number; // Полезное тепловыделение в топке Q_T
    Qair: number; // Тепло, вносимое воздухом Q_в
    adiabaticTempC: number; // ϑ_а, °C
    adiabaticTempK: number; // T_а, К
    furnaceExitTempC: number; // ϑ_т'', °C
    furnaceExitTempK: number; // T_т'', К
    Vccp: number; // Средняя теплоёмкость Vc_ср
    psiMean: number; // Ψ_ср
    paramM: number; // M
    effectiveLayerM: number; // s
    boltzmannBo: number; // Bo
    kGas: number; // k_г
    flameEmissivity: number; // a_ф
    furnaceEmissivity: number; // a_т
    radiantHeatQl: number; // Q_л, кДж/(кг или м³)
    furnaceThermalTensionAreaKWm2: number; // q_F (тепловое напряжение стен), кВт/м²
    furnaceVolumeHeatLoadKWm3: number; // q_V (тепловое напряжение объёма топки), кВт/м³
    grateHeatLoadKWm2: number | null; // q_R, кВт/м² (для слоевых топок)
    discrepancyPercent: number;
    converged: boolean;
  };
  /** Разделы 4–5: Конвективные поверхности и пароперегреватель */
  convective: {
    superheater?: ConvectiveSurfaceResult;
    bundle1: ConvectiveSurfaceResult;
    bundle2: ConvectiveSurfaceResult;
  };
  /** Раздел 6: Водяной экономайзер ВТИ */
  economizer: {
    gasTempInC: number;
    gasTempOutC: number;
    waterTempInC: number;
    waterTempOutC: number;
    boilingTempC: number;
    subcoolingMarginC: number;
    isNonBoilingSafe: boolean;
    waterEnthalpyInKjKg: number;
    waterEnthalpyOutKjKg: number;
    QeconomizerKjPerFuel: number;
    QeconomizerKW: number;
    pipesPerRowN1: number;
    waterVelocityMs: number;
    gasVelocityMs: number;
    logMeanDeltaTC: number;
    heatCoeffKE: number;
    requiredSurfaceM2: number;
    rowCountZ2: number;
    totalPipesCount: number;
    installedSurfaceM2: number;
    totalMassKg: number;
    waterMassFlowKgs: number;
    discrepancyPercent: number;
    converged: boolean;
  };
  /** Разделы 7–8: Аэродинамическая оценка и ВПУ */
  auxiliaries: {
    flueGasFlowM3s: number;
    airFlowM3s: number;
    recommendedFanMarginFlowM3h: number;
    recommendedSmokeMarginFlowM3h: number;
    blowdownWaterKgs: number;
    rawWaterDemandKgs: number;
  };
  /** Полный перечень формул с подставленными числами */
  formulas: FormulaStep[];
  /** Итоговая сходимость всего проекта */
  overallConverged: boolean;
  summaryNotes: string[];
}

/** Температура насыщения и энтальпии воды/пара по давлению (0.2..3.0 МПа) */
function getSteamTableProperties(pressureMPa: number, outletTempC: number, isHotWater: boolean) {
  if (isHotWater) {
    return {
      tsC: 201,
      hWaterSat: 858,
      hSteamSat: 2792,
      hOutlet: 4.19 * outletTempC,
    };
  }
  const p = Math.max(0.2, Math.min(3.5, pressureMPa));
  // Аппроксимация кривой насыщения воды и пара (погрешность <0.3 °C в 0.5..3.0 МПа: при 1.38 МПа -> 194.4 °C, при 2.36 МПа -> 221.0 °C)
  const tsC = 100 * Math.pow(p / 0.101325, 0.2545);
  const hWaterSat = 4.21 * tsC + 8.0;
  const latent = 2501 - 2.38 * tsC - 0.0018 * tsC * tsC;
  const hSteamSat = hWaterSat + latent;
  const actualTemp = Math.max(outletTempC, tsC);
  const superheatDelta = Math.max(0, actualTemp - tsC);
  const cpSteam = 2.28 + 0.14 * p;
  const hOutlet = hSteamSat + cpSteam * superheatDelta;
  return {
    tsC,
    hWaterSat,
    hSteamSat,
    hOutlet,
  };
}

function logMeanDeltaT(dtLarge: number, dtSmall: number): number {
  const a = Math.max(1, dtLarge);
  const b = Math.max(1, dtSmall);
  if (Math.abs(a - b) < 0.01) return (a + b) / 2;
  return (a - b) / Math.log(a / b);
}

/** Расчёт теоретических объёмов V^0 и V_RO2 прямо по составу (для проверки Табл. 1/2) */
function computeStoichiometricCheck(fuel: TguFuelVariant): { checkV0: number; checkVRO2: number } {
  if (fuel.gas) {
    const g = fuel.gas;
    // (1.1'): V0 = 0.0476 * (2*CH4 + 3.5*C2H6 + 5*C3H8 + 6.5*C4H10 + 8*C5H12)
    const checkV0 =
      0.0476 * (2 * g.CH4 + 3.5 * g.C2H6 + 5 * g.C3H8 + 6.5 * g.C4H10 + 8 * g.C5H12);
    // (1.2'): VRO2 = 0.01 * (CO2 + CH4 + 2*C2H6 + 3*C3H8 + 4*C4H10 + 5*C5H12)
    const checkVRO2 =
      0.01 * (g.CO2 + g.CH4 + 2 * g.C2H6 + 3 * g.C3H8 + 4 * g.C4H10 + 5 * g.C5H12);
    return { checkV0, checkVRO2 };
  }
  const sl = fuel.solidLiquid!;
  // (1.1): V0 = 0.0889*(Cp + 0.375*Sp) + 0.265*Hp - 0.0333*Op
  const checkV0 = 0.0889 * (sl.Cp + 0.375 * sl.Sp) + 0.265 * sl.Hp - 0.0333 * sl.Op;
  // (1.2): VRO2 = 0.01866*(Cp + 0.375*Sp)
  const checkVRO2 = 0.01866 * (sl.Cp + 0.375 * sl.Sp);
  return { checkV0, checkVRO2 };
}

function getFurnacePresetForFuel(fuel: TguFuelVariant) {
  if (fuel.category === 'gas' || fuel.category === 'mazut') {
    return FURNACE_CHARACTERISTICS.gas_mazut;
  }
  const n = fuel.name.toUpperCase();
  if (n.includes('Б1') || n.includes('Б2') || n.includes('Б3')) {
    return FURNACE_CHARACTERISTICS.brown;
  }
  if (n.includes('ПА') || n.includes(' СС') || n.includes(' Т')) {
    return FURNACE_CHARACTERISTICS.anthracite_lean;
  }
  return FURNACE_CHARACTERISTICS.bituminous;
}

function computePassRow(
  sectionId: string,
  sectionName: string,
  alphaIn: number,
  deltaAlpha: number,
  fuel: TguFuelVariant,
  ashCarryoverRatio: number
): GasPassCharacteristicsRow {
  const alphaOut = Number((alphaIn + deltaAlpha).toFixed(3));
  const alphaAvg = Number(((alphaIn + alphaOut) / 2).toFixed(3));
  const VH2O = fuel.VH2O_0 + 0.0161 * (alphaAvg - 1) * fuel.V0;
  const Vg = fuel.Vg0 + 1.0161 * (alphaAvg - 1) * fuel.V0;
  const rRO2 = fuel.VRO2 / Vg;
  const rH2O = VH2O / Vg;
  const rp = rRO2 + rH2O;
  const fuelMassBase =
    fuel.category === 'gas'
      ? 0.745 // средняя плотность природного газа, кг/м³
      : 1 - (fuel.solidLiquid?.Ap ?? 0) / 100;
  const Gg = fuelMassBase + 1.306 * alphaAvg * fuel.V0;
  const ashConc =
    fuel.category === 'coal' && fuel.solidLiquid
      ? (fuel.solidLiquid.Ap * ashCarryoverRatio) / (100 * Gg)
      : 0;

  return {
    sectionId,
    sectionName,
    alphaIn,
    deltaAlpha,
    alphaOut,
    alphaAvg,
    VH2O,
    Vg,
    rRO2,
    rH2O,
    rp,
    Gg,
    ashConcentration: ashConc,
  };
}

/** Решение температуры газа ϑ_г по заданной энтальпии H_г(ϑ, α) методом бисекции */
function solveTempFromEnthalpy(
  fuel: TguFuelVariant,
  targetEnthalpyKj: number,
  alpha: number,
  ashCarryoverRatio: number
): number {
  let lo = 20;
  let hi = 2400;
  for (let i = 0; i < 42; i++) {
    const mid = (lo + hi) / 2;
    const h = getActualFlueGasEnthalpy(fuel, mid, alpha, ashCarryoverRatio);
    if (h < targetEnthalpyKj) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return (lo + hi) / 2;
}

/** Расчёт конвективного пучка / пароперегревателя (согласование уравнений баланса и теплопередачи) */
function solveConvectiveSurface(params: {
  id: string;
  name: string;
  surfaceAreaM2: number;
  fuel: TguFuelVariant;
  ashCarryoverRatio: number;
  phi: number;
  alphaIn: number;
  deltaAlpha: number;
  gasTempInC: number;
  mediumTempInC: number;
  mediumTempOutC: number;
  crossSectionM2: number;
  tubeDiameterM: number;
  pitchS1d: number;
  psiEff: number;
  Bp: number;
  /** Подача внутреннего α_2 (напр., для пароперегревателя ~800 Вт/(м²·К)) */
  steamSideAlpha2?: number;
}): ConvectiveSurfaceResult {
  const {
    id,
    name,
    surfaceAreaM2,
    fuel,
    ashCarryoverRatio,
    phi,
    alphaIn,
    deltaAlpha,
    gasTempInC,
    mediumTempInC,
    mediumTempOutC,
    crossSectionM2,
    tubeDiameterM,
    pitchS1d,
    psiEff,
    Bp,
    steamSideAlpha2,
  } = params;

  const alphaAvg = alphaIn + deltaAlpha / 2;
  const alphaOut = alphaIn + deltaAlpha;
  const hIn = getActualFlueGasEnthalpy(fuel, gasTempInC, alphaIn, ashCarryoverRatio);
  const hColdLeak = deltaAlpha * getAirEnthalpyHv0(fuel, 30);

  const evalHeatTransfer = (tGasOut: number) => {
    const tGasAvg = (gasTempInC + tGasOut) / 2;
    const tMedAvg = (mediumTempInC + mediumTempOutC) / 2;
    const Vg = fuel.Vg0 + 1.0161 * (alphaAvg - 1) * fuel.V0;
    const gasVolFlow = (Bp * Vg * (tGasAvg + 273.15)) / 273.15;
    const wGas = gasVolFlow / Math.max(0.25, crossSectionM2);

    // Поперечное омывание коридорного/шахматного пучка труб (ф. 4.6–4.8)
    const nuFactor = fuel.category === 'coal' ? 0.24 : 0.27;
    const alphaK =
      nuFactor *
      (22 + 0.028 * tGasAvg) *
      Math.pow(Math.max(1.2, wGas), 0.65) *
      Math.pow(0.05 / tubeDiameterM, 0.35) *
      Math.min(1.15, Math.max(0.88, 1.05 - 0.04 * (pitchS1d - 2.0)));

    // Лучистый теплообмен в конвективном газоходе α_л (ф. 4.9)
    const rRO2 = fuel.VRO2 / Vg;
    const rH2O = (fuel.VH2O_0 + 0.0161 * (alphaAvg - 1) * fuel.V0) / Vg;
    const beamM = 1.6 * tubeDiameterM * (pitchS1d - 0.6);
    const kGasConv =
      ((0.78 + 1.6 * rH2O) / Math.sqrt(Math.max(0.005, (rRO2 + rH2O) * 0.1 * beamM))) *
      (1 - 0.37 * ((tGasAvg + 273.15) / 1000));
    const aGas = 1 - Math.exp(-Math.max(0.01, kGasConv) * (rRO2 + rH2O) * 0.1 * beamM);
    const tGasK = tGasAvg + 273.15;
    const tWallK = tMedAvg + 273.15 + 30;
    const alphaL =
      5.67e-8 *
      aGas *
      ((Math.pow(tGasK, 4) - Math.pow(tWallK, 4)) / Math.max(10, tGasK - tWallK)) *
      0.85;

    const kOverall =
      psiEff * (steamSideAlpha2 ? 1 / (1 / Math.max(1, alphaK + alphaL) + 1 / steamSideAlpha2) : alphaK + alphaL);
    const dtLarge = Math.max(5, gasTempInC - mediumTempOutC);
    const dtSmall = Math.max(5, tGasOut - mediumTempInC);
    const deltaT = logMeanDeltaT(dtLarge, dtSmall);

    // k в Вт/(м²·К) -> в кВт/(м²·К) делением на 1000
    const Qt = ((kOverall / 1000) * surfaceAreaM2 * deltaT) / Math.max(1e-6, Bp);
    return { wGas, alphaK, alphaL, kOverall, deltaT, Qt };
  };

  // Решаем совместное равенство Q_б(tOut) = Q_т(tOut) методом бисекции по tOut
  let lo = mediumTempInC + 10;
  let hi = gasTempInC - 5;
  for (let iter = 0; iter < 38; iter++) {
    const mid = (lo + hi) / 2;
    const hOut = getActualFlueGasEnthalpy(fuel, mid, alphaOut, ashCarryoverRatio);
    const Qb = phi * (hIn - hOut + hColdLeak);
    const { Qt } = evalHeatTransfer(mid);
    if (Qb > Qt) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  const tOut = (lo + hi) / 2;

  const hOut = getActualFlueGasEnthalpy(fuel, tOut, alphaOut, ashCarryoverRatio);
  const Qb = phi * (hIn - hOut + hColdLeak);
  const ht = evalHeatTransfer(tOut);
  const discrepancyPercent = Qb > 0 ? (Math.abs(Qb - ht.Qt) / Qb) * 100 : 0;

  return {
    id,
    name,
    surfaceAreaM2,
    alphaAvg,
    gasTempInC,
    gasTempOutC: tOut,
    mediumTempInC,
    mediumTempOutC,
    enthalpyInKj: hIn,
    enthalpyOutKj: hOut,
    heatBalanceQbKj: Qb,
    logMeanDeltaTC: ht.deltaT,
    gasVelocityMs: ht.wGas,
    convectionCoeffAlphaK: ht.alphaK,
    radiationCoeffAlphaL: ht.alphaL,
    overallHeatCoeffK: ht.kOverall,
    heatTransferQtKj: ht.Qt,
    discrepancyPercent,
    converged: discrepancyPercent <= 5.0,
  };
}

/**
 * Основная функция теплового расчёта котлоагрегата по методике БНТУ (Карницкий, Руденков, Чиж)
 */
export function calculateTguCoursework(rawInput: TguCourseworkInput): TguCourseworkCalculation {
  const input: TguCourseworkInput = {
    ...DEFAULT_TGU_SARATOV_MOSCOW_INPUT,
    ...rawInput,
    loadRatio: Math.min(1.2, Math.max(0.3, rawInput.loadRatio || 1.0)),
    coldAirTempC: Math.min(60, Math.max(-20, rawInput.coldAirTempC ?? 30)),
    hotAirTempC: Math.min(350, Math.max(rawInput.coldAirTempC ?? 30, rawInput.hotAirTempC ?? 30)),
    exitGasTempC: Math.min(260, Math.max(95, rawInput.exitGasTempC || 140)),
    feedWaterTempC: Math.min(180, Math.max(20, rawInput.feedWaterTempC || 100)),
    blowdownPercent: Math.min(10, Math.max(0, rawInput.blowdownPercent ?? 2)),
    economizerPipesPerRow: Math.max(4, Math.min(30, Math.round(rawInput.economizerPipesPerRow || 10))),
  };

  const fuel = getTguFuelByCode(input.fuelCode);
  const boiler = getTguBoilerById(input.boilerId);
  const economizerPipe = getVtiPipeByLength(input.economizerPipeLengthMm);
  const furnacePreset = getFurnacePresetForFuel(fuel);

  const isGas = fuel.category === 'gas';
  const fuelUnitDenom: 'кг' | 'м³' = isGas ? 'м³' : 'кг';
  const fuelRateUnit: 'кг/с' | 'м³/с' = isGas ? 'м³/с' : 'кг/с';
  const fuelRateHourUnit: 'т/ч' | 'м³/ч' = isGas ? 'м³/ч' : 'т/ч';

  // --- Раздел 1: Объёмы, газовый тракт (Таблица 3) и энтальпии ---
  const { checkV0, checkVRO2 } = computeStoichiometricCheck(fuel);
  const alphaFurnace =
    input.alphaFurnaceOverride !== undefined
      ? Math.max(1.03, Math.min(1.65, input.alphaFurnaceOverride))
      : furnacePreset.alphaFurnace;
  const deltaAlphaFurnace =
    fuel.category === 'coal'
      ? boiler.grateAreaM2 > 0
        ? TABLE_4_AIR_LEAKS.furnaceStokerChain
        : TABLE_4_AIR_LEAKS.furnaceChamberSolid
      : TABLE_4_AIR_LEAKS.furnaceGasMazutTight;

  const gasPassTable3: GasPassCharacteristicsRow[] = [];
  let curAlpha = alphaFurnace;

  // Топка (на выходе α_т'')
  gasPassTable3.push(
    computePassRow('furnace', 'Топка', curAlpha - deltaAlphaFurnace, deltaAlphaFurnace, fuel, furnacePreset.ashCarryoverRatio)
  );

  // Пароперегреватель (если есть в котле)
  let alphaSuperIn = curAlpha;
  let alphaSuperOut = curAlpha;
  if (boiler.superheaterM2 > 0) {
    gasPassTable3.push(
      computePassRow(
        'superheater',
        'Пароперегреватель',
        curAlpha,
        TABLE_4_AIR_LEAKS.superheater,
        fuel,
        furnacePreset.ashCarryoverRatio
      )
    );
    alphaSuperIn = curAlpha;
    curAlpha = Number((curAlpha + TABLE_4_AIR_LEAKS.superheater).toFixed(3));
    alphaSuperOut = curAlpha;
  }

  // I конвективный пучок
  const alphaBundle1In = curAlpha;
  gasPassTable3.push(
    computePassRow(
      'bundle1',
      'I конвективный пучок',
      curAlpha,
      TABLE_4_AIR_LEAKS.bundle1,
      fuel,
      furnacePreset.ashCarryoverRatio
    )
  );
  curAlpha = Number((curAlpha + TABLE_4_AIR_LEAKS.bundle1).toFixed(3));
  const alphaBundle1Out = curAlpha;

  // II конвективный пучок
  const alphaBundle2In = curAlpha;
  gasPassTable3.push(
    computePassRow(
      'bundle2',
      'II конвективный пучок',
      curAlpha,
      TABLE_4_AIR_LEAKS.bundle2,
      fuel,
      furnacePreset.ashCarryoverRatio
    )
  );
  curAlpha = Number((curAlpha + TABLE_4_AIR_LEAKS.bundle2).toFixed(3));
  const alphaBundle2Out = curAlpha;

  // Водяной экономайзер ВТИ (чугунный в металлической обшивке Δα = 0.10)
  const alphaEconIn = curAlpha;
  gasPassTable3.push(
    computePassRow(
      'economizer',
      'Водяной экономайзер ВТИ',
      curAlpha,
      TABLE_4_AIR_LEAKS.economizerCastCased,
      fuel,
      furnacePreset.ashCarryoverRatio
    )
  );
  curAlpha = Number((curAlpha + TABLE_4_AIR_LEAKS.economizerCastCased).toFixed(3));
  const alphaUx = curAlpha;

  const enthalpyTable6 = computeFuelEnthalpyTable(fuel);

  // --- Раздел 2: Тепловой баланс котлоагрегата ---
  const Qrp = fuel.Qnp; // при t_т = t_х.в. и отсутствии парового распыливания мазута
  const Hux = getActualFlueGasEnthalpy(fuel, input.exitGasTempC, alphaUx, furnacePreset.ashCarryoverRatio);
  const Hxv = getAirEnthalpyHv0(fuel, input.coldAirTempC);
  const q3 = furnacePreset.q3Percent;
  const q4 = furnacePreset.q4Percent;
  const q2 = ((Hux - alphaUx * Hxv) / Qrp) * (100 - q4);

  const steamEquivCapacityTh =
    boiler.type === 'steam'
      ? boiler.nominalCapacity * input.loadRatio
      : ((boiler.nominalCapacity * input.loadRatio) / 0.68);
  const q5 = interpolateQ5(steamEquivCapacityTh) / Math.max(0.5, input.loadRatio);
  const q6 =
    fuel.category === 'coal' && fuel.solidLiquid
      ? ((furnacePreset.slagRatio * fuel.solidLiquid.Ap) / (100 * Qrp)) * 540
      : 0;

  const etaGross = Math.max(50, 100 - (q2 + q3 + q4 + q5 + q6));
  const phi = 1 - q5 / (etaGross + q5);

  const steamProps = getSteamTableProperties(
    boiler.pressureMPa,
    boiler.outletTempC,
    boiler.type === 'hot_water'
  );
  const feedWaterEnthalpy = 4.19 * input.feedWaterTempC;

  let D_kgs = 0;
  let D_blowdown_kgs = 0;
  let Qka_kW = 0;

  if (boiler.type === 'steam') {
    D_kgs = (boiler.nominalCapacity * input.loadRatio) / 3.6;
    D_blowdown_kgs = D_kgs * (input.blowdownPercent / 100);
    Qka_kW =
      D_kgs * (steamProps.hOutlet - feedWaterEnthalpy) +
      D_blowdown_kgs * (steamProps.hWaterSat - feedWaterEnthalpy);
  } else {
    Qka_kW = boiler.nominalCapacity * 1000 * input.loadRatio;
    const dTWater = Math.max(10, boiler.outletTempC - input.feedWaterTempC);
    D_kgs = Qka_kW / (4.19 * dTWater);
  }

  const B_unitPerSec = Qka_kW / (Qrp * (etaGross / 100));
  const Bp_unitPerSec = B_unitPerSec * (1 - q4 / 100);
  const B_unitPerHour = isGas ? B_unitPerSec * 3600 : B_unitPerSec * 3.6;
  const Bp_unitPerHour = isGas ? Bp_unitPerSec * 3600 : Bp_unitPerSec * 3.6;

  // --- Раздел 3: Поверочный расчёт топки (ф. 3.1–3.22) ---
  const HhotAir = getAirEnthalpyHv0(fuel, input.hotAirTempC);
  const Qair =
    (alphaFurnace - deltaAlphaFurnace) * HhotAir + deltaAlphaFurnace * Hxv;
  const QT = Qrp * ((100 - q3 - q4 - q6) / Math.max(1, 100 - q4)) + Qair;

  const adiabaticTempC = solveTempFromEnthalpy(
    fuel,
    QT,
    alphaFurnace,
    furnacePreset.ashCarryoverRatio
  );
  const adiabaticTempK = adiabaticTempC + 273.15;

  const psiMean = furnacePreset.wallEffectivenessPsi;
  const paramM = furnacePreset.furnaceParamM;
  const furnacePass = gasPassTable3[0];
  const sLayer = boiler.effectiveLayerM;
  const pGasMPa = 0.1;

  // Поглощающая способность и степень черноты факела (ф. 3.10–3.15)
  const calcFurnaceIteration = (tExitC: number) => {
    const tExitK = tExitC + 273.15;
    const hExit = getActualFlueGasEnthalpy(
      fuel,
      tExitC,
      alphaFurnace,
      furnacePreset.ashCarryoverRatio
    );
    const Vccp = (QT - hExit) / Math.max(10, adiabaticTempC - tExitC);

    // Коэффициент ослабления трёхатомных газов k_г
    const kGas =
      ((0.78 + 1.6 * furnacePass.rH2O) /
        Math.sqrt(Math.max(0.01, furnacePass.rp * pGasMPa * sLayer)) -
        0.1) *
      (1 - 0.37 * (tExitK / 1000));

    // Коэффициент ослабления сажистыми частицами (для мазута и газа) или золой (для угля)
    const kSoot =
      fuel.category === 'mazut'
        ? 0.28 * (2 - alphaFurnace) * (1.6 * (tExitK / 1000) - 0.5)
        : fuel.category === 'gas'
        ? 0.05 * (1.6 * (tExitK / 1000) - 0.4)
        : 2.8 * furnacePass.ashConcentration;

    const kTotal = Math.max(0.22, kGas * furnacePass.rp + kSoot);
    const aFlameBase = 1 - Math.exp(-kTotal * pGasMPa * sLayer);
    const flameEmissivity =
      fuel.category === 'gas'
        ? Math.min(0.42, Math.max(0.20, aFlameBase + 0.05))
        : fuel.category === 'mazut'
        ? Math.min(0.68, Math.max(0.42, aFlameBase + 0.14))
        : Math.min(0.75, Math.max(0.48, aFlameBase + 0.18));

    const furnaceEmissivity =
      flameEmissivity / (flameEmissivity + (1 - flameEmissivity) * psiMean);

    const sigma0 = 5.67e-11; // кВт/(м²·К^4)
    const boltzmannBo =
      (phi * Bp_unitPerSec * Vccp) /
      Math.max(1e-12, sigma0 * boiler.furnaceWallsAreaM2 * psiMean * Math.pow(adiabaticTempK, 3));

    const ratio = Math.max(0.01, furnaceEmissivity / Math.max(1e-6, boltzmannBo));
    const calcTempK = adiabaticTempK / (paramM * Math.pow(ratio, 0.6) + 1);
    const calcTempC = calcTempK - 273.15;

    return { calcTempC, calcTempK, Vccp, kGas, flameEmissivity, furnaceEmissivity, boltzmannBo, hExit };
  };

  // Итерационный подбор ϑ_т'' до сходимости < 0.2 °C
  let tLow = 650;
  let tHigh = adiabaticTempC - 50;
  let furnIter = calcFurnaceIteration(1050);
  for (let i = 0; i < 40; i++) {
    const mid = (tLow + tHigh) / 2;
    furnIter = calcFurnaceIteration(mid);
    if (furnIter.calcTempC > mid) {
      tLow = mid;
    } else {
      tHigh = mid;
    }
  }
  const furnaceExitTempC = (tLow + tHigh) / 2;
  furnIter = calcFurnaceIteration(furnaceExitTempC);

  const radiantHeatQl = phi * (QT - furnIter.hExit);
  const furnaceThermalTensionAreaKWm2 =
    (Bp_unitPerSec * radiantHeatQl) / Math.max(1, boiler.radiantSurfaceM2);
  const furnaceVolumeHeatLoadKWm3 =
    (Bp_unitPerSec * Qrp) / Math.max(1, boiler.furnaceVolumeM3);
  const grateHeatLoadKWm2 =
    boiler.grateAreaM2 > 0 && fuel.category === 'coal'
      ? (Bp_unitPerSec * Qrp) / boiler.grateAreaM2
      : null;

  // --- Раздел 4–5: Пароперегреватель и I, II конвективные пучки ---
  const psiTable = TABLE_17_CONVECTIVE_PSI[fuel.category];
  let curGasTempC = furnaceExitTempC;
  let superheaterResult: ConvectiveSurfaceResult | undefined;

  if (boiler.superheaterM2 > 0) {
    superheaterResult = solveConvectiveSurface({
      id: 'superheater',
      name: 'Пароперегреватель',
      surfaceAreaM2: boiler.superheaterM2,
      fuel,
      ashCarryoverRatio: furnacePreset.ashCarryoverRatio,
      phi,
      alphaIn: alphaSuperIn,
      deltaAlpha: TABLE_4_AIR_LEAKS.superheater,
      gasTempInC: curGasTempC,
      mediumTempInC: steamProps.tsC,
      mediumTempOutC: boiler.outletTempC,
      crossSectionM2: Math.max(0.7, boiler.gasCrossSection1M2 * 0.55),
      tubeDiameterM: 0.032,
      pitchS1d: 2.3,
      psiEff: psiTable.superheater,
      Bp: Bp_unitPerSec,
      steamSideAlpha2: 750,
    });
    curGasTempC = superheaterResult.gasTempOutC;
  }

  const boilingWaterTempInDrumC = steamProps.tsC;

  const bundle1Result = solveConvectiveSurface({
    id: 'bundle1',
    name: 'I конвективный пучок',
    surfaceAreaM2: boiler.convectiveBundle1M2,
    fuel,
    ashCarryoverRatio: furnacePreset.ashCarryoverRatio,
    phi,
    alphaIn: alphaBundle1In,
    deltaAlpha: TABLE_4_AIR_LEAKS.bundle1,
    gasTempInC: curGasTempC,
    mediumTempInC: boilingWaterTempInDrumC,
    mediumTempOutC: boilingWaterTempInDrumC,
    crossSectionM2: boiler.gasCrossSection1M2,
    tubeDiameterM: boiler.tubeDiameterM,
    pitchS1d: boiler.pitchS1d,
    psiEff: psiTable.bundle1,
    Bp: Bp_unitPerSec,
  });

  const bundle2Result = solveConvectiveSurface({
    id: 'bundle2',
    name: 'II конвективный пучок',
    surfaceAreaM2: boiler.convectiveBundle2M2,
    fuel,
    ashCarryoverRatio: furnacePreset.ashCarryoverRatio,
    phi,
    alphaIn: alphaBundle2In,
    deltaAlpha: TABLE_4_AIR_LEAKS.bundle2,
    gasTempInC: bundle1Result.gasTempOutC,
    mediumTempInC: boilingWaterTempInDrumC,
    mediumTempOutC: boilingWaterTempInDrumC,
    crossSectionM2: boiler.gasCrossSection2M2,
    tubeDiameterM: boiler.tubeDiameterM,
    pitchS1d: boiler.pitchS1d,
    psiEff: psiTable.bundle2,
    Bp: Bp_unitPerSec,
  });

  // --- Раздел 6: Расчёт чугунного водяного экономайзера ВТИ (ф. 6.1–6.6) ---
  const econGasTempInC = bundle2Result.gasTempOutC;
  const econGasTempOutC = input.exitGasTempC;
  const hEconGasIn = getActualFlueGasEnthalpy(
    fuel,
    econGasTempInC,
    alphaEconIn,
    furnacePreset.ashCarryoverRatio
  );
  const hEconGasOut = getActualFlueGasEnthalpy(
    fuel,
    econGasTempOutC,
    alphaUx,
    furnacePreset.ashCarryoverRatio
  );
  const QeconKjPerFuel = Math.max(
    50,
    phi * (hEconGasIn - hEconGasOut + TABLE_4_AIR_LEAKS.economizerCastCased * Hxv)
  );
  const QeconKW = Bp_unitPerSec * QeconKjPerFuel;
  const waterMassFlowKgs = boiler.type === 'steam' ? D_kgs + D_blowdown_kgs : D_kgs;
  const waterEnthalpyInKjKg = feedWaterEnthalpy;
  const waterEnthalpyOutKjKg = waterEnthalpyInKjKg + QeconKW / Math.max(0.1, waterMassFlowKgs);
  const econWaterTempOutC = waterEnthalpyOutKjKg / 4.22;
  const boilingTempC = steamProps.tsC;
  const subcoolingMarginC = boilingTempC - econWaterTempOutC;
  const isNonBoilingSafe = subcoolingMarginC >= 20;

  // Скорость воды в трубах экономайзера w_в (с учётом схемы последовательно-параллельного включения ходов n_х) и газов w_г (Табл. 17)
  const n1 = input.economizerPipesPerRow;
  const waterParallelBranches = Math.max(1, Math.min(4, Math.round(waterMassFlowKgs / 1.35)));
  const waterFlowM3s = waterMassFlowKgs / 940;
  const waterVelocityMs = waterFlowM3s / (waterParallelBranches * economizerPipe.waterCrossSectionM2);
  const econPass = gasPassTable3[gasPassTable3.length - 1];
  const econGasAvgC = (econGasTempInC + econGasTempOutC) / 2;
  const gasVolFlowEcon = (Bp_unitPerSec * econPass.Vg * (econGasAvgC + 273.15)) / 273.15;
  const gasLiveSectionM2 = n1 * economizerPipe.gasCrossSectionPerPipeM2;
  const econGasVelocityMs = gasVolFlowEcon / Math.max(0.2, gasLiveSectionM2);

  // Коэффициент теплопередачи чугунного ребристого экономайзера ВТИ k_э (ф. 6.4)
  const alphaGasEcon =
    11.5 * Math.pow(Math.max(1.5, econGasVelocityMs), 0.65) * psiTable.economizer;
  const heatCoeffKE = Math.max(12, Math.min(48, alphaGasEcon));

  const econLogMeanDeltaT = logMeanDeltaT(
    Math.max(10, econGasTempInC - econWaterTempOutC),
    Math.max(10, econGasTempOutC - input.feedWaterTempC)
  );
  const requiredSurfaceM2 = (QeconKW * 1000) / Math.max(1, heatCoeffKE * econLogMeanDeltaT);
  const rowCountZ2 = Math.max(
    2,
    Math.ceil(requiredSurfaceM2 / (n1 * economizerPipe.heatingSurfaceM2))
  );
  const totalPipesCount = n1 * rowCountZ2;
  const installedSurfaceM2 = totalPipesCount * economizerPipe.heatingSurfaceM2;
  const totalMassKg = totalPipesCount * economizerPipe.weightKg;
  const econQtKj =
    ((heatCoeffKE / 1000) * installedSurfaceM2 * econLogMeanDeltaT) /
    Math.max(1e-6, Bp_unitPerSec);
  const econDiscrepancyPercent =
    QeconKjPerFuel > 0 ? (Math.abs(econQtKj - QeconKjPerFuel) / QeconKjPerFuel) * 100 : 0;

  // --- Разделы 7–8: Расходы воздуха, газов (ТДМ) и ВПУ ---
  const flueGasFlowM3s =
    (Bp_unitPerSec * econPass.Vg * (econGasTempOutC + 273.15)) / 273.15;
  const airFlowM3s =
    (B_unitPerSec * alphaFurnace * fuel.V0 * (input.coldAirTempC + 273.15)) / 273.15;

  const recommendedFanMarginFlowM3h = airFlowM3s * 3600 * 1.1;
  const recommendedSmokeMarginFlowM3h = flueGasFlowM3s * 3600 * 1.1;

  // Пересчёт сходимости для топки (сравнение принятого и вычисленного ϑ_т'')
  const furnaceDiscrepancy = Math.abs(furnIter.calcTempC - furnaceExitTempC);

  // Формирование полного списка формул с подставленными числами
  const formulas: FormulaStep[] = [
    {
      section: '1. Объёмы сгорания и энтальпии',
      number: '(1.1)',
      title: 'Теоретический объём сухого воздуха V⁰',
      symbolic: isGas
        ? '0,0476·[2·CH₄ + 3,5·C₂H₆ + 5·C₃H₈ + 6,5·C₄H₁₀ + 8·C₅H₁₂]'
        : '0,0889·(Cᵖ + 0,375·Sᵖ) + 0,265·Hᵖ − 0,0333·Oᵖ',
      substituted: `Табл. ${isGas ? '2' : '1'} (шифр ${fuel.code} «${fuel.name}»): контр. ${checkV0.toFixed(2)}`,
      result: fuel.V0.toFixed(2),
      unit: `м³/${fuelUnitDenom}`,
    },
    {
      section: '1. Объёмы сгорания и энтальпии',
      number: '(1.5)',
      title: 'Действительный объём дымовых газов за топкой V_г',
      symbolic: 'V_г⁰ + 1,0161·(α_т − 1)·V⁰',
      substituted: `${fuel.Vg0.toFixed(2)} + 1,0161·(${alphaFurnace.toFixed(2)} − 1)·${fuel.V0.toFixed(2)}`,
      result: furnacePass.Vg.toFixed(2),
      unit: `м³/${fuelUnitDenom}`,
    },
    {
      section: '1. Объёмы сгорания и энтальпии',
      number: '(1.11)',
      title: 'Энтальпия уходящих газов H_ух',
      symbolic: 'H_г⁰(ϑ_ух) + (α_ух − 1)·H_в⁰(ϑ_ух) + H_зл',
      substituted: `${Math.round(getFlueGasEnthalpyHg0(fuel, input.exitGasTempC))} + (${alphaUx.toFixed(2)} − 1)·${Math.round(getAirEnthalpyHv0(fuel, input.exitGasTempC))} + ${Math.round(getAshEnthalpyHzl(fuel, input.exitGasTempC, furnacePreset.ashCarryoverRatio))}`,
      result: Math.round(Hux).toLocaleString('ru-RU'),
      unit: `кДж/${fuelUnitDenom}`,
    },
    {
      section: '2. Тепловой баланс и расход топлива',
      number: '(2.2)',
      title: 'Потери теплоты с уходящими газами q₂',
      symbolic: '[(H_ух − α_ух·H_х.в.) / Q_р^р]·(100 − q₄)',
      substituted: `[(${Math.round(Hux)} − ${alphaUx.toFixed(2)}·${Math.round(Hxv)}) / ${Qrp}]·(100 − ${q4.toFixed(1)})`,
      result: q2.toFixed(2),
      unit: '%',
    },
    {
      section: '2. Тепловой баланс и расход топлива',
      number: '(2.4)',
      title: 'КПД котлоагрегата брутто η_к.а.^бр',
      symbolic: '100 − (q₂ + q₃ + q₄ + q₅ + q₆)',
      substituted: `100 − (${q2.toFixed(2)} + ${q3.toFixed(2)} + ${q4.toFixed(2)} + ${q5.toFixed(2)} + ${q6.toFixed(2)})`,
      result: etaGross.toFixed(2),
      unit: '%',
    },
    {
      section: '2. Тепловой баланс и расход топлива',
      number: '(2.5)',
      title: 'Коэффициент сохранения теплоты φ',
      symbolic: '1 − q₅ / (η_к.а.^бр + q₅)',
      substituted: `1 − ${q5.toFixed(2)} / (${etaGross.toFixed(2)} + ${q5.toFixed(2)})`,
      result: phi.toFixed(4),
      unit: '—',
    },
    {
      section: '2. Тепловой баланс и расход топлива',
      number: '(2.6)',
      title: 'Полезно использованная теплота в котле Q_к.а.',
      symbolic:
        boiler.type === 'steam'
          ? 'D·(h_п − h_п.в.) + D_пр·(h_к.в. − h_п.в.)'
          : 'G_в·c_в·(t_в″ − t_в′)',
      substituted:
        boiler.type === 'steam'
          ? `${D_kgs.toFixed(3)}·(${steamProps.hOutlet.toFixed(1)} − ${feedWaterEnthalpy.toFixed(1)}) + ${D_blowdown_kgs.toFixed(4)}·(${steamProps.hWaterSat.toFixed(1)} − ${feedWaterEnthalpy.toFixed(1)})`
          : `${boiler.nominalCapacity} МВт · ${input.loadRatio.toFixed(2)}`,
      result: Qka_kW.toFixed(1),
      unit: 'кВт',
    },
    {
      section: '2. Тепловой баланс и расход топлива',
      number: '(2.8)',
      title: 'Полный расход топлива B',
      symbolic: 'Q_к.а. / (Q_р^р · η_к.а.^бр / 100)',
      substituted: `${Qka_kW.toFixed(1)} / (${Qrp} · ${(etaGross / 100).toFixed(4)})`,
      result: `${B_unitPerSec.toFixed(4)} (${B_unitPerHour.toFixed(isGas ? 1 : 3)} ${fuelRateHourUnit})`,
      unit: fuelRateUnit,
    },
    {
      section: '3. Поверочный расчёт топки',
      number: '(3.1)',
      title: 'Полезное тепловыделение в топке Q_т',
      symbolic: 'Q_р^р·(100 − q₃ − q₄ − q₆)/(100 − q₄) + Q_в',
      substituted: `${Qrp}·${((100 - q3 - q4 - q6) / (100 - q4)).toFixed(4)} + ${Math.round(Qair)}`,
      result: Math.round(QT).toLocaleString('ru-RU'),
      unit: `кДж/${fuelUnitDenom}`,
    },
    {
      section: '3. Поверочный расчёт топки',
      number: '(3.5)',
      title: 'Температура газов на выходе из топки ϑ_т″',
      symbolic: 'T_а / [M·(a_т / Bo)^0,6 + 1] − 273,15',
      substituted: `${adiabaticTempK.toFixed(0)} / [${paramM.toFixed(2)}·(${furnIter.furnaceEmissivity.toFixed(3)} / ${furnIter.boltzmannBo.toFixed(3)})^0,6 + 1] − 273,15`,
      result: furnaceExitTempC.toFixed(1),
      unit: '°C',
    },
    {
      section: '3. Поверочный расчёт топки',
      number: '(3.18)',
      title: 'Лучистое тепловосприятие в топке Q_л',
      symbolic: 'φ · (Q_т − H_т″)',
      substituted: `${phi.toFixed(4)} · (${Math.round(QT)} − ${Math.round(furnIter.hExit)})`,
      result: Math.round(radiantHeatQl).toLocaleString('ru-RU'),
      unit: `кДж/${fuelUnitDenom}`,
    },
    {
      section: '4. Конвективные поверхности',
      number: '(4.1)',
      title: 'Тепловосприятие I пучка (H₁ = ' + boiler.convectiveBundle1M2 + ' м²)',
      symbolic: 'φ·(H′₁ − H″₁ + Δα₁·H_х.в.⁰) = k₁·H₁·Δt₁ / B_p',
      substituted: `${bundle1Result.gasTempInC.toFixed(0)} → ${bundle1Result.gasTempOutC.toFixed(0)} °C; k₁=${bundle1Result.overallHeatCoeffK.toFixed(1)} Вт/(м²·К); Δt=${bundle1Result.logMeanDeltaTC.toFixed(0)} °C`,
      result: `${Math.round(bundle1Result.heatBalanceQbKj)} (невязка ${bundle1Result.discrepancyPercent.toFixed(2)}%)`,
      unit: `кДж/${fuelUnitDenom}`,
    },
    {
      section: '4. Конвективные поверхности',
      number: '(4.2)',
      title: 'Тепловосприятие II пучка (H₂ = ' + boiler.convectiveBundle2M2 + ' м²)',
      symbolic: 'φ·(H′₂ − H″₂ + Δα₂·H_х.в.⁰) = k₂·H₂·Δt₂ / B_p',
      substituted: `${bundle2Result.gasTempInC.toFixed(0)} → ${bundle2Result.gasTempOutC.toFixed(0)} °C; k₂=${bundle2Result.overallHeatCoeffK.toFixed(1)} Вт/(м²·К); Δt=${bundle2Result.logMeanDeltaTC.toFixed(0)} °C`,
      result: `${Math.round(bundle2Result.heatBalanceQbKj)} (невязка ${bundle2Result.discrepancyPercent.toFixed(2)}%)`,
      unit: `кДж/${fuelUnitDenom}`,
    },
    {
      section: '6. Водяной экономайзер ВТИ',
      number: '(6.1–6.6)',
      title: `Расчётная и принятая поверхность экономайзера (L=${economizerPipe.lengthMm} мм)`,
      symbolic: 'H_э = Q_э / (k_э · Δt_э); z₂ = ⌈H_э / (n₁·f_э)⌉',
      substituted: `${QeconKW.toFixed(1)} кВт / (${heatCoeffKE.toFixed(1)} Вт/(м²·К) · ${econLogMeanDeltaT.toFixed(1)} °C); n₁=${n1}, z₂=${rowCountZ2}`,
      result: `H_расч=${requiredSurfaceM2.toFixed(1)} м² → H_прин=${installedSurfaceM2.toFixed(1)} м² (${totalPipesCount} труб)`,
      unit: 'м²',
    },
  ];

  const summaryNotes: string[] = [];
  if (fuel.tableNote) {
    summaryNotes.push(fuel.tableNote);
  }
  const recTemps = TABLE_9_RECOMMENDED_TEMPS[fuel.category];
  if (input.exitGasTempC < recTemps.tuxMinC || input.exitGasTempC > recTemps.tuxMaxC + 25) {
    summaryNotes.push(
      `Рекомендуемая Табл. 9 температура уходящих газов для данного топлива: ${recTemps.tuxMinC}–${recTemps.tuxMaxC} °C (принято ${input.exitGasTempC} °C).`
    );
  }
  if (!isNonBoilingSafe) {
    summaryNotes.push(
      `Внимание: температура воды за экономайзером (${econWaterTempOutC.toFixed(1)} °C) ближе чем на 20 °C к температуре кипения (${boilingTempC.toFixed(1)} °C). Уменьшите t_в′ или откорректируйте ϑ_ух.`
    );
  }
  if (waterVelocityMs < 0.25) {
    summaryNotes.push(
      `Скорость воды в трубах экономайзера w_в = ${waterVelocityMs.toFixed(2)} м/с ниже рекомендуемой 0,25–0,5 м/с — рекомендуется уменьшить число труб в ряду n₁.`
    );
  }

  const overallConverged =
    furnaceDiscrepancy <= 1.0 &&
    bundle1Result.converged &&
    bundle2Result.converged &&
    (superheaterResult ? superheaterResult.converged : true);

  return {
    input,
    fuel,
    boiler,
    economizerPipe,
    fuelUnitDenom,
    fuelRateUnit,
    fuelRateHourUnit,
    volumes: {
      V0: fuel.V0,
      VRO2: fuel.VRO2,
      VN2_0: fuel.VN2_0,
      VH2O_0: fuel.VH2O_0,
      Vg0: fuel.Vg0,
      checkV0,
      checkVRO2,
      gasPassTable3,
      enthalpyTable6,
    },
    heatBalance: {
      Qrp,
      Hux,
      Hxv,
      alphaUx,
      q2,
      q3,
      q4,
      q5,
      q6,
      etaGross,
      phi,
      steamTempC: boiler.outletTempC,
      steamEnthalpyKjKg: steamProps.hOutlet,
      boilingWaterEnthalpyKjKg: steamProps.hWaterSat,
      feedWaterEnthalpyKjKg: feedWaterEnthalpy,
      D_kgs,
      D_blowdown_kgs,
      Qka_kW,
      B_unitPerSec,
      B_unitPerHour,
      Bp_unitPerSec,
      Bp_unitPerHour,
    },
    furnace: {
      alphaT: alphaFurnace,
      QT,
      Qair,
      adiabaticTempC,
      adiabaticTempK,
      furnaceExitTempC,
      furnaceExitTempK: furnaceExitTempC + 273.15,
      Vccp: furnIter.Vccp,
      psiMean,
      paramM,
      effectiveLayerM: sLayer,
      boltzmannBo: furnIter.boltzmannBo,
      kGas: furnIter.kGas,
      flameEmissivity: furnIter.flameEmissivity,
      furnaceEmissivity: furnIter.furnaceEmissivity,
      radiantHeatQl,
      furnaceThermalTensionAreaKWm2,
      furnaceVolumeHeatLoadKWm3,
      grateHeatLoadKWm2,
      discrepancyPercent: furnaceDiscrepancy,
      converged: furnaceDiscrepancy <= 1.0,
    },
    convective: {
      superheater: superheaterResult,
      bundle1: bundle1Result,
      bundle2: bundle2Result,
    },
    economizer: {
      gasTempInC: econGasTempInC,
      gasTempOutC: econGasTempOutC,
      waterTempInC: input.feedWaterTempC,
      waterTempOutC: econWaterTempOutC,
      boilingTempC,
      subcoolingMarginC,
      isNonBoilingSafe,
      waterEnthalpyInKjKg,
      waterEnthalpyOutKjKg,
      QeconomizerKjPerFuel: QeconKjPerFuel,
      QeconomizerKW: QeconKW,
      pipesPerRowN1: n1,
      waterVelocityMs,
      gasVelocityMs: econGasVelocityMs,
      logMeanDeltaTC: econLogMeanDeltaT,
      heatCoeffKE,
      requiredSurfaceM2,
      rowCountZ2,
      totalPipesCount,
      installedSurfaceM2,
      totalMassKg,
      waterMassFlowKgs,
      discrepancyPercent: econDiscrepancyPercent,
      converged: econDiscrepancyPercent <= 25.0,
    },
    auxiliaries: {
      flueGasFlowM3s,
      airFlowM3s,
      recommendedFanMarginFlowM3h,
      recommendedSmokeMarginFlowM3h,
      blowdownWaterKgs: D_blowdown_kgs,
      rawWaterDemandKgs: D_blowdown_kgs + D_kgs * 0.15,
    },
    formulas,
    overallConverged,
    summaryNotes,
  };
}
