/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Вычислительный движок курсового проекта по дисциплине «Теплогенерирующие установки» (ТГУ)
 * по методическому пособию БНТУ:
 * Н. Б. Карницкий, Б. М. Руденков, В. А. Чиж (Минск, БНТУ, 2005).
 */

import {
  TguFuelVariant,
  FuelEnthalpyRow,
  getTguFuelByCode,
  computeFuelEnthalpyTable,
  getAirEnthalpyHv0,
  getFlueGasEnthalpyHg0,
  getAshCtAtTemp,
  getAshEnthalpyHzl,
  getGasFuelDensityKgM3,
  getFuelPhysicalHeatKj,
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

export interface QCurvePoint {
  tempC: number;
  QbKj: number;
  QtKj: number;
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
  /** Детализация промежуточных параметров для листов и отчёта */
  crossSectionM2: number;
  gasVolFlowM3s: number;
  tGasAvgC: number;
  psiEff: number;
  hColdLeakKj: number;
  qCurvePoints: QCurvePoint[];
}

export interface FormulaStep {
  sectionNumber: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;
  section: string;
  number: string;
  title: string;
  symbolic: string;
  substituted: string;
  result: string;
  unit: string;
}

export interface HThetaChartRow {
  tempC: number;
  hAlpha10: number;
  hAlpha11: number;
  hAlpha12: number;
  hAlpha14: number;
  hAlpha16: number;
}

export interface TguAerodynamicsResult {
  boilerGasResistancePa: number;
  superheaterResistancePa: number;
  turn90ResistancePa: number;
  bundle1ResistancePa: number;
  turn180ResistancePa: number;
  bundle2ResistancePa: number;
  economizerResistancePa: number;
  steelFlueResistancePa: number;
  brickFlueResistancePa: number;
  chimneyHeightM: number;
  chimneyTopDiameterM: number;
  chimneyResistancePa: number;
  selfDraftPa: number;
  furnaceDraftPa: number;
  totalGasTractHeadPa: number;
  smokeGasTempC: number;
  smokeCalcHeadPa: number;
  smokeCalcFlowM3h: number;
  smokeCalcPowerKw: number;
  selectedSmokeModel: string;
  smokeMotorPowerKw: number;
  chimneyVelocityMs: number;
  flueVelocityMs: number;
  airDuctVelocityMs: number;
  operatingBoilersCount: number;
  airDuctResistancePa: number;
  burnerOrGrateResistancePa: number;
  totalAirTractHeadPa: number;
  fanCalcHeadPa: number;
  fanCalcFlowM3h: number;
  fanCalcPowerKw: number;
  selectedFanModel: string;
  fanMotorPowerKw: number;
}

export interface TguHeatSchemeResult {
  operatingBoilersCount: number;
  totalInstalledBoilersCount: number;
  totalThermalCapacityMW: number;
  totalThermalCapacityGcalH: number;
  steamProductionFlowTh: number;
  condensateReturnRatio: number;
  condensateReturnTh: number;
  heatingNetworkLoadMW: number;
  heatingNetworkFlowTh: number;
  psvStage1LoadMW: number;
  psvStage2LoadMW: number;
  psvCondensateTh: number;
  psvMakeUpFlowTh: number;
  rnpPressureMPa: number;
  rnpConcentrationTh: number;
  rawWaterHeaterLoadMW: number;
  blowdownFlashSteamTh: number;
  blowdownDrainTh: number;
  deaeratorPressureMPa: number;
  deaeratorTempC: number;
  deaeratorVentSteamTh: number;
  deaeratorHeatingSteamTh: number;
  totalFeedWaterTh: number;
  selectedDeaeratorModel: string;
  selectedFeedPumpModel: string;
  feedPumpFlowM3h: number;
  feedPumpHeadM: number;
  feedPumpMotorKw: number;
  networkPumpModel: string;
  networkPumpFlowM3h: number;
  networkPumpHeadM: number;
  networkPumpMotorKw: number;
  makeUpPumpModel: string;
  makeUpPumpFlowM3h: number;
  makeUpPumpHeadM: number;
  makeUpPumpMotorKw: number;
}

export interface TguWpuResult {
  netMakeUpWaterTh: number;
  rawWaterDemandTh: number;
  rawWaterHardnessMgEqL: number;
  stage1FiltersOperating: number;
  stage1FiltersTotal: number;
  stage1Model: string;
  stage1DiameterM: number;
  stage1AreaEachM2: number;
  stage1FiltrationVelocityMh: number;
  stage1CationVolumeEachM3: number;
  stage1CycleHours: number;
  stage1RegenPerDay: number;
  stage1SaltPerRegenKg: number;
  stage1SaltDailyKg: number;
  stage2FiltersCount: number;
  stage2Model: string;
  stage2DiameterM: number;
  stage2AreaEachM2: number;
  stage2FiltrationVelocityMh: number;
  stage2CationVolumeEachM3: number;
  stage2CycleHours: number;
  stage2SaltDailyKg: number;
  saltTankVolumeM3: number;
  saltRegenTankVolumeM3: number;
  saltWetStorageVolumeM3: number;
}

export interface TguTepResult {
  annualHoursFull: number;
  annualHeatGeneratedGJ: number;
  annualHeatDeliveredGJ: number;
  annualFuelFlow: number;
  annualRefFuelTons: number;
  specificRefFuelKgPerGJ: number;
  specificRefFuelKgPerGcal: number;
  capitalInvestmentThousandRub: number;
  annualAmortizationThousandRub: number;
  annualMaintenanceThousandRub: number;
  annualPayrollThousandRub: number;
  annualFuelCostThousandRub: number;
  annualElectricityCostThousandRub: number;
  annualWaterCostThousandRub: number;
  annualOtherCostThousandRub: number;
  totalAnnualCostThousandRub: number;
  heatCostPerGJ: number;
  heatCostPerGcal: number;
}

export interface TguCourseworkCalculation {
  input: TguCourseworkInput;
  fuel: TguFuelVariant;
  boiler: TguBoilerSpec;
  economizerPipe: VtiEconomizerPipeSpec;
  fuelUnitDenom: 'кг' | 'м³';
  fuelRateUnit: 'кг/с' | 'м³/с';
  fuelRateHourUnit: 'т/ч' | 'м³/ч';
  /** Раздел 2: Объёмы и энтальпии */
  volumes: {
    V0: number;
    VRO2: number;
    VN2_0: number;
    VH2O_0: number;
    Vg0: number;
    checkV0: number;
    checkVRO2: number;
    gasDensityKgM3: number;
    gasPassTable3: GasPassCharacteristicsRow[];
    enthalpyTable6: FuelEnthalpyRow[];
    hThetaSeries: HThetaChartRow[];
  };
  /** Раздел 3: Тепловой баланс и расход топлива */
  heatBalance: {
    Qrp: number;
    fuelPhysicalHeatKj: number;
    Hux: number;
    Hxv: number;
    alphaUx: number;
    q2: number;
    q3: number;
    q4: number;
    q5: number;
    q6: number;
    etaGross: number;
    phi: number;
    steamTempC: number;
    steamEnthalpyKjKg: number;
    boilingWaterEnthalpyKjKg: number;
    feedWaterEnthalpyKjKg: number;
    D_kgs: number;
    D_blowdown_kgs: number;
    Qka_kW: number;
    Qka_GcalH: number;
    B_unitPerSec: number;
    B_unitPerHour: number;
    Bp_unitPerSec: number;
    Bp_unitPerHour: number;
  };
  /** Раздел 4: Поверочный расчёт топки */
  furnace: {
    alphaT: number;
    deltaAlphaFurnace: number;
    HhotAir: number;
    QT: number;
    Qair: number;
    adiabaticTempC: number;
    adiabaticTempK: number;
    furnaceExitTempC: number;
    furnaceExitTempK: number;
    Vccp: number;
    psiMean: number;
    paramM: number;
    effectiveLayerM: number;
    boltzmannBo: number;
    kGas: number;
    kSoot: number;
    kTotal: number;
    flameEmissivity: number;
    furnaceEmissivity: number;
    hExitKj: number;
    radiantHeatQl: number;
    furnaceThermalTensionAreaKWm2: number;
    furnaceVolumeHeatLoadKWm3: number;
    grateHeatLoadKWm2: number | null;
    discrepancyPercent: number;
    converged: boolean;
  };
  /** Раздел 5: Конвективные поверхности и пароперегреватель */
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
    hGasInKj: number;
    hGasOutKj: number;
    QeconomizerKjPerFuel: number;
    QeconomizerKW: number;
    pipesPerRowN1: number;
    waterParallelBranches: number;
    waterVelocityMs: number;
    gasVelocityMs: number;
    gasLiveSectionM2: number;
    gasVolFlowM3s: number;
    logMeanDeltaTC: number;
    heatCoeffKE: number;
    requiredSurfaceM2: number;
    rowCountZ2: number;
    totalPipesCount: number;
    installedSurfaceM2: number;
    totalMassKg: number;
    waterMassFlowKgs: number;
    econQtKj: number;
    discrepancyPercent: number;
    converged: boolean;
  };
  /** Краткая сводка по расходу ТДМ и воды (для совместимости) */
  auxiliaries: {
    flueGasFlowM3s: number;
    airFlowM3s: number;
    recommendedFanMarginFlowM3h: number;
    recommendedSmokeMarginFlowM3h: number;
    blowdownWaterKgs: number;
    rawWaterDemandKgs: number;
  };
  /** Раздел 7: Полный аэродинамический расчёт и подбор ТДМ */
  aerodynamics: TguAerodynamicsResult;
  /** Раздел 8: Принципиальная тепловая схема котельной */
  heatScheme: TguHeatSchemeResult;
  /** Раздел 9: Водоподготовительная установка (ВПУ) */
  wpu: TguWpuResult;
  /** Раздел 10: Технико-экономические показатели (ТЭП) */
  tep: TguTepResult;
  /** Полный структурированный перечень формул с подставленными числами */
  formulas: FormulaStep[];
  /** Итоговая сходимость всего проекта */
  overallConverged: boolean;
  summaryNotes: string[];
}

const CP_WATER_KJKGK = 4.21;

/** Температура насыщения и энтальпии воды/пара по давлению (0.2..3.5 МПа) */
function getSteamTableProperties(pressureMPa: number, outletTempC: number, isHotWater: boolean) {
  const p = Math.max(0.2, Math.min(3.5, pressureMPa));
  const tsC = 100 * Math.pow(p / 0.101325, 0.2545);
  const hWaterSat = CP_WATER_KJKGK * tsC + 8.0;
  const latent = 2501 - 2.38 * tsC - 0.0018 * tsC * tsC;
  const hSteamSat = hWaterSat + latent;
  if (isHotWater) {
    return {
      tsC,
      hWaterSat,
      hSteamSat,
      hOutlet: CP_WATER_KJKGK * outletTempC,
    };
  }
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

function computeStoichiometricCheck(fuel: TguFuelVariant): { checkV0: number; checkVRO2: number } {
  if (fuel.gas) {
    const g = fuel.gas;
    const checkV0 =
      0.0476 * (2 * g.CH4 + 3.5 * g.C2H6 + 5 * g.C3H8 + 6.5 * g.C4H10 + 8 * g.C5H12);
    const checkVRO2 =
      0.01 * (g.CO2 + g.CH4 + 2 * g.C2H6 + 3 * g.C3H8 + 4 * g.C4H10 + 5 * g.C5H12);
    return { checkV0, checkVRO2 };
  }
  const sl = fuel.solidLiquid!;
  const checkV0 = 0.0889 * (sl.Cp + 0.375 * sl.Sp) + 0.265 * sl.Hp - 0.0333 * sl.Op;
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
  const gasDensityKgM3 = getGasFuelDensityKgM3(fuel);
  const fuelMassBase =
    fuel.category === 'gas'
      ? gasDensityKgM3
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
  coldAirTempC: number;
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
    coldAirTempC,
    steamSideAlpha2,
  } = params;

  const alphaAvg = alphaIn + deltaAlpha / 2;
  const alphaOut = alphaIn + deltaAlpha;
  const hIn = getActualFlueGasEnthalpy(fuel, gasTempInC, alphaIn, ashCarryoverRatio);
  const hColdLeak = deltaAlpha * getAirEnthalpyHv0(fuel, coldAirTempC);

  const evalHeatTransfer = (tGasOut: number) => {
    const tGasAvg = (gasTempInC + tGasOut) / 2;
    const tMedAvg = (mediumTempInC + mediumTempOutC) / 2;
    const Vg = fuel.Vg0 + 1.0161 * (alphaAvg - 1) * fuel.V0;
    const gasVolFlow = (Bp * Vg * (tGasAvg + 273.15)) / 273.15;
    const wGas = gasVolFlow / Math.max(0.25, crossSectionM2);

    const nuFactor = fuel.category === 'coal' ? 0.24 : 0.27;
    const alphaK =
      nuFactor *
      (22 + 0.028 * tGasAvg) *
      Math.pow(Math.max(1.2, wGas), 0.65) *
      Math.pow(0.05 / tubeDiameterM, 0.35) *
      Math.min(1.15, Math.max(0.88, 1.05 - 0.04 * (pitchS1d - 2.0)));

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
    const dt1 = Math.max(5, gasTempInC - mediumTempOutC);
    const dt2 = Math.max(5, tGasOut - mediumTempInC);
    const deltaT = logMeanDeltaT(Math.max(dt1, dt2), Math.min(dt1, dt2));

    const Qt = ((kOverall / 1000) * surfaceAreaM2 * deltaT) / Math.max(1e-6, Bp);
    return { wGas, gasVolFlow, tGasAvg, alphaK, alphaL, kOverall, deltaT, Qt };
  };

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

  // Кривая Q_б(ϑ″) и Q_т(ϑ″) для графического контроля на листе 3
  const qCurvePoints: QCurvePoint[] = [];
  const spanMin = Math.max(mediumTempInC + 25, Math.round((tOut - 75) / 10) * 10);
  const spanMax = Math.min(gasTempInC - 15, Math.round((tOut + 75) / 10) * 10);
  for (let k = 0; k < 5; k++) {
    const tempSample = Math.round(spanMin + ((spanMax - spanMin) * k) / 4);
    const hSample = getActualFlueGasEnthalpy(fuel, tempSample, alphaOut, ashCarryoverRatio);
    const qbSample = phi * (hIn - hSample + hColdLeak);
    const qtSample = evalHeatTransfer(tempSample).Qt;
    qCurvePoints.push({ tempC: tempSample, QbKj: qbSample, QtKj: qtSample });
  }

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
    crossSectionM2,
    gasVolFlowM3s: ht.gasVolFlow,
    tGasAvgC: ht.tGasAvg,
    psiEff,
    hColdLeakKj: hColdLeak,
    qCurvePoints,
  };
}

function pickStandardMotorKw(requiredKw: number): number {
  const motors = [2.2, 3.0, 4.0, 5.5, 7.5, 11.0, 15.0, 18.5, 22.0, 30.0, 37.0, 45.0, 55.0, 75.0, 90.0, 110.0];
  const withMargin = requiredKw * 1.15;
  return motors.find((m) => m >= withMargin) ?? 110.0;
}

function selectSmokeExhausterModel(flowM3h: number, headPa: number): string {
  if (flowM3h <= 8500 && headPa <= 1800) return 'ДН-6,3 (n = 1500 об/мин)';
  if (flowM3h <= 15500 && headPa <= 2200) return 'ДН-8 (n = 1500 об/мин)';
  if (flowM3h <= 22000 && headPa <= 2600) return 'ДН-9 (n = 1500 об/мин)';
  if (flowM3h <= 32000 && headPa <= 3100) return 'ДН-10 (n = 1500 об/мин)';
  if (flowM3h <= 48000 && headPa <= 3500) return 'ДН-11,2 (n = 1000 об/мин)';
  return 'ДН-12,5 (n = 1000 об/мин)';
}

function selectForcedFanModel(flowM3h: number, headPa: number): string {
  if (flowM3h <= 7000 && headPa <= 1600) return 'ВД-6 (n = 1500 об/мин)';
  if (flowM3h <= 14000 && headPa <= 2100) return 'ВД-8 (n = 1500 об/мин)';
  if (flowM3h <= 21000 && headPa <= 2600) return 'ВДН-9 (n = 1500 об/мин)';
  if (flowM3h <= 30000 && headPa <= 3000) return 'ВДН-10 (n = 1500 об/мин)';
  return 'ВДН-11,2 (n = 1000 об/мин)';
}

/**
 * Основная функция теплового и аэродинамического расчёта котлоагрегата по методике БНТУ (2005)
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

  // --- Раздел 2: Объёмы, газовый тракт (Таблица 3) и энтальпии (Табл. 6–7) ---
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

  gasPassTable3.push(
    computePassRow('furnace', 'Топка', curAlpha - deltaAlphaFurnace, deltaAlphaFurnace, fuel, furnacePreset.ashCarryoverRatio)
  );

  let alphaSuperIn = curAlpha;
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
  }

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
  const hThetaSeries: HThetaChartRow[] = enthalpyTable6.map((row) => ({
    tempC: row.tempC,
    hAlpha10: Math.round(getActualFlueGasEnthalpy(fuel, row.tempC, 1.0, furnacePreset.ashCarryoverRatio)),
    hAlpha11: Math.round(getActualFlueGasEnthalpy(fuel, row.tempC, 1.1, furnacePreset.ashCarryoverRatio)),
    hAlpha12: Math.round(getActualFlueGasEnthalpy(fuel, row.tempC, 1.2, furnacePreset.ashCarryoverRatio)),
    hAlpha14: Math.round(getActualFlueGasEnthalpy(fuel, row.tempC, 1.4, furnacePreset.ashCarryoverRatio)),
    hAlpha16: Math.round(getActualFlueGasEnthalpy(fuel, row.tempC, 1.6, furnacePreset.ashCarryoverRatio)),
  }));

  const gasDensityKgM3 = getGasFuelDensityKgM3(fuel);

  // --- Раздел 3: Тепловой баланс котлоагрегата ---
  const fuelPhysicalHeatKj = getFuelPhysicalHeatKj(fuel, 90);
  const Qrp = fuel.Qnp + fuelPhysicalHeatKj;
  const Hux = getActualFlueGasEnthalpy(fuel, input.exitGasTempC, alphaUx, furnacePreset.ashCarryoverRatio);
  const Hxv = getAirEnthalpyHv0(fuel, input.coldAirTempC);
  const q3 = furnacePreset.q3Percent;
  const q4 = furnacePreset.q4Percent;
  const q2 = ((Hux - alphaUx * Hxv) / Qrp) * (100 - q4);

  const nominalSteamEquivTh =
    boiler.type === 'steam'
      ? boiler.nominalCapacity
      : boiler.nominalCapacity / 0.68;
  const q5Nom = interpolateQ5(nominalSteamEquivTh);
  const q5 = q5Nom / Math.max(0.3, input.loadRatio);
  const q6 =
    fuel.category === 'coal' && fuel.solidLiquid
      ? (furnacePreset.slagRatio * getAshCtAtTemp(600) * fuel.solidLiquid.Ap) / Qrp
      : 0;

  const etaGross = Math.max(50, 100 - (q2 + q3 + q4 + q5 + q6));
  const phi = 1 - q5 / (etaGross + q5);

  const steamProps = getSteamTableProperties(
    boiler.pressureMPa,
    boiler.outletTempC,
    boiler.type === 'hot_water'
  );
  const feedWaterEnthalpy = CP_WATER_KJKGK * input.feedWaterTempC;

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
    D_kgs = Qka_kW / (CP_WATER_KJKGK * dTWater);
  }

  const Qka_GcalH = Qka_kW * 0.00086;
  const B_unitPerSec = Qka_kW / (Qrp * (etaGross / 100));
  const Bp_unitPerSec = B_unitPerSec * (1 - q4 / 100);
  const B_unitPerHour = isGas ? B_unitPerSec * 3600 : B_unitPerSec * 3.6;
  const Bp_unitPerHour = isGas ? Bp_unitPerSec * 3600 : Bp_unitPerSec * 3.6;

  // --- Раздел 4: Поверочный расчёт топки ---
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

  const calcFurnaceIteration = (tExitC: number) => {
    const tExitK = tExitC + 273.15;
    const hExit = getActualFlueGasEnthalpy(
      fuel,
      tExitC,
      alphaFurnace,
      furnacePreset.ashCarryoverRatio
    );
    const Vccp = (QT - hExit) / Math.max(10, adiabaticTempC - tExitC);

    const kGas =
      ((0.78 + 1.6 * furnacePass.rH2O) /
        Math.sqrt(Math.max(0.01, furnacePass.rp * pGasMPa * sLayer)) -
        0.1) *
      (1 - 0.37 * (tExitK / 1000));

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

    const sigma0 = 5.67e-11;
    const boltzmannBo =
      (phi * Bp_unitPerSec * Vccp) /
      Math.max(1e-12, sigma0 * boiler.furnaceWallsAreaM2 * psiMean * Math.pow(adiabaticTempK, 3));

    const ratio = Math.max(0.01, furnaceEmissivity / Math.max(1e-6, boltzmannBo));
    const calcTempK = adiabaticTempK / (paramM * Math.pow(ratio, 0.6) + 1);
    const calcTempC = calcTempK - 273.15;

    return { calcTempC, calcTempK, Vccp, kGas, kSoot, kTotal, flameEmissivity, furnaceEmissivity, boltzmannBo, hExit };
  };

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

  // --- Раздел 5: Пароперегреватель и I, II конвективные пучки ---
  const psiTable = TABLE_17_CONVECTIVE_PSI[fuel.category];
  let curGasTempC = furnaceExitTempC;
  let superheaterResult: ConvectiveSurfaceResult | undefined;

  if (boiler.superheaterM2 > 0) {
    const steamSideAlpha2 = Math.min(
      1800,
      Math.max(850, 750 + 180 * Math.pow(Math.max(0.5, D_kgs), 0.45) + 80 * boiler.pressureMPa)
    );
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
      coldAirTempC: input.coldAirTempC,
      steamSideAlpha2,
    });
    curGasTempC = superheaterResult.gasTempOutC;
  }

  const isHotWater = boiler.type === 'hot_water';
  const kwMidTempC = input.feedWaterTempC + 0.45 * (boiler.outletTempC - input.feedWaterTempC);
  const b1MedInC = isHotWater ? kwMidTempC : steamProps.tsC;
  const b1MedOutC = isHotWater ? boiler.outletTempC : steamProps.tsC;
  const b2MedInC = isHotWater ? input.feedWaterTempC : steamProps.tsC;
  const b2MedOutC = isHotWater ? kwMidTempC : steamProps.tsC;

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
    mediumTempInC: b1MedInC,
    mediumTempOutC: b1MedOutC,
    crossSectionM2: boiler.gasCrossSection1M2,
    tubeDiameterM: boiler.tubeDiameterM,
    pitchS1d: boiler.pitchS1d,
    psiEff: psiTable.bundle1,
    Bp: Bp_unitPerSec,
    coldAirTempC: input.coldAirTempC,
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
    mediumTempInC: b2MedInC,
    mediumTempOutC: b2MedOutC,
    crossSectionM2: boiler.gasCrossSection2M2,
    tubeDiameterM: boiler.tubeDiameterM,
    pitchS1d: boiler.pitchS1d,
    psiEff: psiTable.bundle2,
    Bp: Bp_unitPerSec,
    coldAirTempC: input.coldAirTempC,
  });

  // --- Раздел 6: Чугунный водяной экономайзер ВТИ ---
  const econGasTempInC = bundle2Result.gasTempOutC;
  const econGasTempOutC = Math.min(econGasTempInC - 15, input.exitGasTempC);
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
  const econWaterTempOutC = waterEnthalpyOutKjKg / CP_WATER_KJKGK;
  const boilingTempC = steamProps.tsC;
  const subcoolingMarginC = boilingTempC - econWaterTempOutC;
  const isNonBoilingSafe = subcoolingMarginC >= 20;

  const n1 = input.economizerPipesPerRow;
  const waterFlowM3s = waterMassFlowKgs / 940;
  // Подбор числа параллельных ходов воды по скорости в пределах 0.25..1.2 м/с
  let waterParallelBranches = Math.max(1, Math.min(4, Math.round(waterFlowM3s / (0.55 * economizerPipe.waterCrossSectionM2))));
  let waterVelocityMs = waterFlowM3s / (waterParallelBranches * economizerPipe.waterCrossSectionM2);
  while (waterVelocityMs < 0.25 && waterParallelBranches > 1) {
    waterParallelBranches -= 1;
    waterVelocityMs = waterFlowM3s / (waterParallelBranches * economizerPipe.waterCrossSectionM2);
  }
  const econPass = gasPassTable3[gasPassTable3.length - 1];
  const econGasAvgC = (econGasTempInC + econGasTempOutC) / 2;
  const gasVolFlowEcon = (Bp_unitPerSec * econPass.Vg * (econGasAvgC + 273.15)) / 273.15;
  const gasLiveSectionM2 = n1 * economizerPipe.gasCrossSectionPerPipeM2;
  const econGasVelocityMs = gasVolFlowEcon / Math.max(0.2, gasLiveSectionM2);

  const alphaGasEcon =
    11.5 * Math.pow(Math.max(1.5, econGasVelocityMs), 0.65) * psiTable.economizer;
  const heatCoeffKE = Math.max(12, Math.min(48, alphaGasEcon));

  const econDt1 = Math.max(10, econGasTempInC - econWaterTempOutC);
  const econDt2 = Math.max(10, econGasTempOutC - input.feedWaterTempC);
  const econLogMeanDeltaT = logMeanDeltaT(Math.max(econDt1, econDt2), Math.min(econDt1, econDt2));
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

  // --- Раздел 7: Аэродинамический расчёт трактов и выбор тягодутьевых машин ---
  const operatingBoilersCount = 2;
  const totalInstalledBoilersCount = 3; // 2 рабочих + 1 резервный
  const flueGasFlowM3s =
    (Bp_unitPerSec * econPass.Vg * (econGasTempOutC + 273.15)) / 273.15;
  const airFlowM3s =
    (B_unitPerSec * alphaFurnace * fuel.V0 * (input.coldAirTempC + 273.15)) / 273.15;

  const recommendedFanMarginFlowM3h = airFlowM3s * 3600 * 1.1;
  const recommendedSmokeMarginFlowM3h = flueGasFlowM3s * 3600 * 1.1;

  const rhoGasNormal = 1.31;
  const rhoAirNormal = 1.293;
  const calcDynPressure = (tempC: number, velocityMs: number, rho0 = rhoGasNormal) =>
    0.5 * (rho0 * (273.15 / (tempC + 273.15))) * velocityMs * velocityMs;

  const furnaceDraftPa = 50; // разрежение в верхней части топки Δh_т = 50 Па
  const superheaterResistancePa = superheaterResult
    ? 4.2 * calcDynPressure(superheaterResult.tGasAvgC, superheaterResult.gasVelocityMs)
    : 0;
  const turn90ResistancePa = 1.5 * calcDynPressure(bundle1Result.gasTempInC, bundle1Result.gasVelocityMs);
  const bundle1ResistancePa =
    11.5 * calcDynPressure(bundle1Result.tGasAvgC, bundle1Result.gasVelocityMs);
  const turn180ResistancePa = 2.0 * calcDynPressure(bundle1Result.gasTempOutC, bundle1Result.gasVelocityMs);
  const bundle2ResistancePa =
    10.2 * calcDynPressure(bundle2Result.tGasAvgC, bundle2Result.gasVelocityMs);
  const boilerGasResistancePa =
    superheaterResistancePa + turn90ResistancePa + bundle1ResistancePa + turn180ResistancePa + bundle2ResistancePa;

  const economizerResistancePa =
    rowCountZ2 * 1.15 * calcDynPressure(econGasAvgC, econGasVelocityMs);

  const flueVelocityMs = Math.max(8, Math.min(14, 9.5 + 0.08 * boiler.nominalCapacity));
  const steelFlueResistancePa =
    (1.8 + 0.025 * 12) * calcDynPressure(econGasTempOutC, flueVelocityMs);
  const brickFlueResistancePa =
    (1.2 + 0.03 * 10) * calcDynPressure(econGasTempOutC - 5, flueVelocityMs * 0.85);

  const chimneyHeightM = boiler.nominalCapacity >= 20 ? 45 : boiler.nominalCapacity >= 10 ? 35 : 30;
  const chimneyTopDiameterM = Number(
    Math.max(0.8, Math.sqrt((4 * flueGasFlowM3s * operatingBoilersCount) / (Math.PI * 14))).toFixed(2)
  );
  const chimneyVelocityMs =
    (flueGasFlowM3s * operatingBoilersCount) / ((Math.PI * chimneyTopDiameterM * chimneyTopDiameterM) / 4);
  const chimneyResistancePa =
    (0.025 * (chimneyHeightM / chimneyTopDiameterM) + 1.0) *
    calcDynPressure(econGasTempOutC - 8, chimneyVelocityMs);
  const rhoAirAmbient = rhoAirNormal * (273.15 / (273.15 + 20));
  const rhoChimneyGas = rhoGasNormal * (273.15 / (273.15 + econGasTempOutC - 8));
  const selfDraftPa = Math.max(15, chimneyHeightM * (rhoAirAmbient - rhoChimneyGas) * 9.81);

  const totalGasTractHeadPa = Math.max(
    180,
    furnaceDraftPa +
      boilerGasResistancePa +
      economizerResistancePa +
      steelFlueResistancePa +
      brickFlueResistancePa +
      chimneyResistancePa -
      selfDraftPa
  );
  const smokeCalcFlowM3h = recommendedSmokeMarginFlowM3h;
  const smokeCalcHeadPa =
    totalGasTractHeadPa * 1.18 * ((273.15 + 200) / (273.15 + econGasTempOutC));
  const smokeCalcPowerKw = ((smokeCalcFlowM3h / 3600) * totalGasTractHeadPa * 1.18) / (1000 * 0.68);
  const selectedSmokeModel = selectSmokeExhausterModel(smokeCalcFlowM3h, smokeCalcHeadPa);
  const smokeMotorPowerKw = pickStandardMotorKw(smokeCalcPowerKw);

  const airDuctVelocityMs = 10.5;
  const airDuctResistancePa =
    4.5 * calcDynPressure(input.coldAirTempC, airDuctVelocityMs, rhoAirNormal);
  const burnerOrGrateResistancePa =
    fuel.category === 'coal' && boiler.grateAreaM2 > 0 ? 920 : 720;
  const totalAirTractHeadPa = airDuctResistancePa + burnerOrGrateResistancePa;
  const fanCalcFlowM3h = recommendedFanMarginFlowM3h;
  const fanCalcHeadPa = totalAirTractHeadPa * 1.2;
  const fanCalcPowerKw = ((fanCalcFlowM3h / 3600) * fanCalcHeadPa) / (1000 * 0.72);
  const selectedFanModel = selectForcedFanModel(fanCalcFlowM3h, fanCalcHeadPa);
  const fanMotorPowerKw = pickStandardMotorKw(fanCalcPowerKw);

  const aerodynamics: TguAerodynamicsResult = {
    boilerGasResistancePa,
    superheaterResistancePa,
    turn90ResistancePa,
    bundle1ResistancePa,
    turn180ResistancePa,
    bundle2ResistancePa,
    economizerResistancePa,
    steelFlueResistancePa,
    brickFlueResistancePa,
    chimneyHeightM,
    chimneyTopDiameterM,
    chimneyResistancePa,
    selfDraftPa,
    furnaceDraftPa,
    totalGasTractHeadPa,
    smokeGasTempC: econGasTempOutC,
    smokeCalcHeadPa,
    smokeCalcFlowM3h,
    smokeCalcPowerKw,
    selectedSmokeModel,
    smokeMotorPowerKw,
    chimneyVelocityMs,
    flueVelocityMs,
    airDuctVelocityMs,
    operatingBoilersCount,
    airDuctResistancePa,
    burnerOrGrateResistancePa,
    totalAirTractHeadPa,
    fanCalcHeadPa,
    fanCalcFlowM3h,
    fanCalcPowerKw,
    selectedFanModel,
    fanMotorPowerKw,
  };

  // --- Раздел 8: Принципиальная тепловая схема котельной ---
  const totalThermalCapacityMW = heatBalance_QkaMW(Qka_kW) * operatingBoilersCount;
  const totalThermalCapacityGcalH = totalThermalCapacityMW * 0.86;
  const nominalSteamThPerBoiler =
    boiler.type === 'steam' ? boiler.nominalCapacity * input.loadRatio : 0;
  const steamProductionFlowTh = nominalSteamThPerBoiler * 0.45 * operatingBoilersCount;
  const condensateReturnRatio = boiler.type === 'steam' ? 0.75 : 0;
  const condensateReturnTh = steamProductionFlowTh * condensateReturnRatio;
  const heatingNetworkLoadMW = totalThermalCapacityMW * (boiler.type === 'steam' ? 0.55 : 1.0);
  const heatingNetworkFlowTh = (heatingNetworkLoadMW * 1000) / (CP_WATER_KJKGK * 25); // t1=95, t2=70 °C -> Δt=25 °C
  const psvStage1LoadMW = heatingNetworkLoadMW * 0.42;
  const psvStage2LoadMW = heatingNetworkLoadMW * 0.58;
  const psvCondensateTh =
    boiler.type === 'steam' ? (heatingNetworkLoadMW * 3600) / 2200 : 0;
  const psvMakeUpFlowTh = heatingNetworkFlowTh * 0.008;
  const rnpPressureMPa = 0.15;
  const rnpConcentrationTh = blowdownAllBoilersThHelper(D_blowdown_kgs, operatingBoilersCount);
  const blowdownAllBoilersTh = rnpConcentrationTh;
  const deaeratorPressureMPa = 0.12;
  const deaeratorTempC = 104.3;
  const blowdownFlashFraction =
    boiler.type === 'steam'
      ? Math.max(0.05, (steamProps.hWaterSat - 439.4) / 2245)
      : 0;
  const blowdownFlashSteamTh = blowdownAllBoilersTh * blowdownFlashFraction;
  const blowdownDrainTh = blowdownAllBoilersTh - blowdownFlashSteamTh;
  const totalBoilerFeedSteamTh =
    (boiler.type === 'steam' ? D_kgs * 3.6 : 0) * operatingBoilersCount + blowdownAllBoilersTh;
  const totalFeedWaterTh =
    boiler.type === 'steam'
      ? totalBoilerFeedSteamTh
      : heatingNetworkFlowTh * 0.008 + D_kgs * 3.6 * operatingBoilersCount;
  const deaeratorVentSteamTh = Math.max(0.03, totalFeedWaterTh * 0.002);
  const deaeratorHeatingSteamTh = Math.max(
    0.1,
    ((totalFeedWaterTh * (437 - CP_WATER_KJKGK * 55)) / 2245) * 1.02 - blowdownFlashSteamTh
  );
  const selectedDeaeratorModel =
    totalFeedWaterTh <= 15
      ? 'ДА-15/4'
      : totalFeedWaterTh <= 25
      ? 'ДА-25/8'
      : totalFeedWaterTh <= 50
      ? 'ДА-50/15'
      : 'ДА-100/25';
  const feedPumpFlowM3h = Math.max(8, totalFeedWaterTh * 1.15);
  const feedPumpHeadM = Math.round(boiler.pressureMPa * 102 * 1.28);
  const feedPumpMotorKw = pickStandardMotorKw(
    ((feedPumpFlowM3h / 3600) * feedPumpHeadM * 9.81) / 0.7
  );
  const selectedFeedPumpModel =
    feedPumpFlowM3h <= 16
      ? 'ЦНС 13-175'
      : feedPumpFlowM3h <= 42
      ? 'ЦНС 38-176'
      : feedPumpFlowM3h <= 65
      ? 'ЦНС 60-165'
      : 'ЦНС 105-196';

  const networkPumpFlowM3h = Math.max(40, heatingNetworkFlowTh * 1.05);
  const networkPumpHeadM = 50;
  const networkPumpMotorKw = pickStandardMotorKw(
    ((networkPumpFlowM3h / 3600) * networkPumpHeadM * 9.81) / 0.74
  );
  const networkPumpModel =
    networkPumpFlowM3h <= 110
      ? 'Д 100-65 (К 100-65-200)'
      : networkPumpFlowM3h <= 220
      ? 'Д 200-36 (1Д 200-90)'
      : networkPumpFlowM3h <= 360
      ? 'Д 320-50'
      : '1Д 500-63';

  // --- Раздел 9: Водоподготовительная установка (двухступенчатое Na-катионирование) ---
  const netMakeUpWaterTh =
    boiler.type === 'steam'
      ? Math.max(
          0.5,
          steamProductionFlowTh -
            condensateReturnTh +
            blowdownAllBoilersTh +
            deaeratorVentSteamTh +
            psvMakeUpFlowTh
        )
      : Math.max(0.5, heatingNetworkFlowTh * 0.012);
  const rawWaterDemandTh = netMakeUpWaterTh * 1.08;
  const rawWaterHeaterLoadMW = (rawWaterDemandTh * CP_WATER_KJKGK * (30 - 5)) / 3600;
  const makeUpPumpFlowM3h = Math.max(2.5, netMakeUpWaterTh * 1.1);
  const makeUpPumpHeadM = 45;
  const makeUpPumpMotorKw = pickStandardMotorKw(
    ((makeUpPumpFlowM3h / 3600) * makeUpPumpHeadM * 9.81) / 0.65
  );
  const makeUpPumpModel =
    makeUpPumpFlowM3h <= 12
      ? 'К 50-32-125'
      : makeUpPumpFlowM3h <= 30
      ? 'К 80-65-160'
      : 'К 100-80-160';

  const heatScheme: TguHeatSchemeResult = {
    operatingBoilersCount,
    totalInstalledBoilersCount,
    totalThermalCapacityMW,
    totalThermalCapacityGcalH,
    steamProductionFlowTh,
    condensateReturnRatio,
    condensateReturnTh,
    heatingNetworkLoadMW,
    heatingNetworkFlowTh,
    psvStage1LoadMW,
    psvStage2LoadMW,
    psvCondensateTh,
    psvMakeUpFlowTh,
    rnpPressureMPa,
    rnpConcentrationTh,
    rawWaterHeaterLoadMW,
    blowdownFlashSteamTh,
    blowdownDrainTh,
    deaeratorPressureMPa,
    deaeratorTempC,
    deaeratorVentSteamTh,
    deaeratorHeatingSteamTh,
    totalFeedWaterTh,
    selectedDeaeratorModel,
    selectedFeedPumpModel,
    feedPumpFlowM3h,
    feedPumpHeadM,
    feedPumpMotorKw,
    networkPumpModel,
    networkPumpFlowM3h,
    networkPumpHeadM,
    networkPumpMotorKw,
    makeUpPumpModel,
    makeUpPumpFlowM3h,
    makeUpPumpHeadM,
    makeUpPumpMotorKw,
  };

  const rawWaterHardnessMgEqL = 4.5;
  const stage1FiltersOperating = 2;
  const stage1FiltersTotal = 3;
  const stage1DiameterM =
    rawWaterDemandTh <= 12 ? 0.7 : rawWaterDemandTh <= 28 ? 1.0 : rawWaterDemandTh <= 50 ? 1.4 : 2.0;
  const stage1Model =
    stage1DiameterM === 0.7
      ? 'ФИПа I-0,7-0,6'
      : stage1DiameterM === 1.0
      ? 'ФИПа I-1,0-0,6'
      : stage1DiameterM === 1.4
      ? 'ФИПа I-1,4-0,6'
      : 'ФИПа I-2,0-0,6';
  const stage1AreaEachM2 = (Math.PI * stage1DiameterM * stage1DiameterM) / 4;
  const stage1FiltrationVelocityMh = rawWaterDemandTh / (stage1FiltersOperating * stage1AreaEachM2);
  const stage1CationVolumeEachM3 = stage1AreaEachM2 * 2.0;
  const stage1CycleHours = Math.max(
    6,
    (stage1CationVolumeEachM3 * 600) /
      Math.max(1, (rawWaterDemandTh / stage1FiltersOperating) * rawWaterHardnessMgEqL)
  );
  const stage1RegenPerDay = (24 / stage1CycleHours) * stage1FiltersOperating;
  const stage1SaltPerRegenKg = stage1CationVolumeEachM3 * 85;
  const stage1SaltDailyKg = stage1SaltPerRegenKg * stage1RegenPerDay;
  const saltRegenTankVolumeM3 = Number(Math.max(1.5, (stage1SaltPerRegenKg * 4) / 310).toFixed(2));
  const saltWetStorageVolumeM3 = Number(
    Math.max(4.0, (stage1SaltDailyKg * 30) / 850).toFixed(2)
  );
  const saltTankVolumeM3 = saltRegenTankVolumeM3;
  const stage2DiameterM = stage1DiameterM <= 1.0 ? 0.7 : stage1DiameterM <= 1.4 ? 1.0 : 1.4;
  const stage2Model =
    stage1DiameterM <= 1.0
      ? 'ФИПа II-0,7-0,6'
      : stage1DiameterM <= 1.4
      ? 'ФИПа II-1,0-0,6'
      : 'ФИПа II-1,4-0,6';
  const stage2AreaEachM2 = (Math.PI * stage2DiameterM * stage2DiameterM) / 4;
  const stage2FiltrationVelocityMh = rawWaterDemandTh / (2 * stage2AreaEachM2);
  const stage2CationVolumeEachM3 = stage2AreaEachM2 * 1.5;
  const stage2CycleHours = Math.max(
    24,
    (stage2CationVolumeEachM3 * 550) / Math.max(0.2, (rawWaterDemandTh / 2) * 0.15)
  );
  const stage2SaltDailyKg = (24 / stage2CycleHours) * 2 * stage2CationVolumeEachM3 * 70;

  const wpu: TguWpuResult = {
    netMakeUpWaterTh,
    rawWaterDemandTh,
    rawWaterHardnessMgEqL,
    stage1FiltersOperating,
    stage1FiltersTotal,
    stage1Model,
    stage1DiameterM,
    stage1AreaEachM2,
    stage1FiltrationVelocityMh,
    stage1CationVolumeEachM3,
    stage1CycleHours,
    stage1RegenPerDay,
    stage1SaltPerRegenKg,
    stage1SaltDailyKg,
    stage2FiltersCount: 2,
    stage2Model,
    stage2DiameterM,
    stage2AreaEachM2,
    stage2FiltrationVelocityMh,
    stage2CationVolumeEachM3,
    stage2CycleHours,
    stage2SaltDailyKg,
    saltTankVolumeM3,
    saltRegenTankVolumeM3,
    saltWetStorageVolumeM3,
  };

  // --- Раздел 10: Технико-экономические показатели котельной (ТЭП) ---
  const annualHoursFull = 4200;
  const annualHeatGeneratedGJ = totalThermalCapacityMW * 3.6 * annualHoursFull;
  const annualHeatDeliveredGJ = annualHeatGeneratedGJ * 0.94;
  const totalBoilerHouseFuelPerHour = B_unitPerHour * operatingBoilersCount;
  const annualFuelFlow = isGas
    ? (totalBoilerHouseFuelPerHour * annualHoursFull) / 1000 // тыс. м³/год
    : totalBoilerHouseFuelPerHour * annualHoursFull; // т/год
  const coalEquivFactor = fuel.Qnp / 29308;
  const annualRefFuelTons = isGas
    ? annualFuelFlow * coalEquivFactor // тыс.м³ * Qnp/29308 = т у.т.
    : annualFuelFlow * coalEquivFactor;
  const specificRefFuelKgPerGJ = (annualRefFuelTons * 1000) / Math.max(1, annualHeatDeliveredGJ);
  const specificRefFuelKgPerGcal = specificRefFuelKgPerGJ * 4.1868;

  const capitalInvestmentThousandRub = totalThermalCapacityMW * 48 + 380;
  const annualAmortizationThousandRub = capitalInvestmentThousandRub * 0.065;
  const annualMaintenanceThousandRub = annualAmortizationThousandRub * 0.25;
  const annualPayrollThousandRub = 14 * 8.4; // 14 чел. персонала
  const annualFuelCostThousandRub = annualRefFuelTons * 0.145; // тыс. у.е. / руб. масштабированная база
  const installedElecPowerKw =
    (smokeMotorPowerKw + fanMotorPowerKw + feedPumpMotorKw) * operatingBoilersCount + 25;
  const annualElectricityCostThousandRub = installedElecPowerKw * annualHoursFull * 0.72 * 0.0001;
  const annualWaterCostThousandRub = rawWaterDemandTh * annualHoursFull * 0.0009;
  const annualOtherCostThousandRub =
    (annualAmortizationThousandRub + annualMaintenanceThousandRub + annualPayrollThousandRub) * 0.12;
  const totalAnnualCostThousandRub =
    annualAmortizationThousandRub +
    annualMaintenanceThousandRub +
    annualPayrollThousandRub +
    annualFuelCostThousandRub +
    annualElectricityCostThousandRub +
    annualWaterCostThousandRub +
    annualOtherCostThousandRub;
  const heatCostPerGJ = (totalAnnualCostThousandRub * 1000) / Math.max(1, annualHeatDeliveredGJ);
  const heatCostPerGcal = heatCostPerGJ * 4.1868;

  const tep: TguTepResult = {
    annualHoursFull,
    annualHeatGeneratedGJ,
    annualHeatDeliveredGJ,
    annualFuelFlow,
    annualRefFuelTons,
    specificRefFuelKgPerGJ,
    specificRefFuelKgPerGcal,
    capitalInvestmentThousandRub,
    annualAmortizationThousandRub,
    annualMaintenanceThousandRub,
    annualPayrollThousandRub,
    annualFuelCostThousandRub,
    annualElectricityCostThousandRub,
    annualWaterCostThousandRub,
    annualOtherCostThousandRub,
    totalAnnualCostThousandRub,
    heatCostPerGJ,
    heatCostPerGcal,
  };

  const furnaceDiscrepancy = Math.abs(furnIter.calcTempC - furnaceExitTempC);

  // --- Полный структурированный список формул по Разделам 2–10 ---
  const hColdGas0 = getFlueGasEnthalpyHg0(fuel, input.exitGasTempC);
  const hColdAirExit0 = getAirEnthalpyHv0(fuel, input.exitGasTempC);
  const hAshExit0 = getAshEnthalpyHzl(fuel, input.exitGasTempC, furnacePreset.ashCarryoverRatio);

  const formulas: FormulaStep[] = [
    // Раздел 2
    {
      sectionNumber: 2,
      section: '2. Объёмы и энтальпии продуктов сгорания',
      number: '(2.1)',
      title: 'Теоретический объём сухого воздуха V⁰',
      symbolic: isGas
        ? '0,0476·[2·CH₄ + 3,5·C₂H₆ + 5·C₃H₈ + 6,5·C₄H₁₀ + 8·C₅H₁₂]'
        : '0,0889·(Cᵖ + 0,375·Sᵖ) + 0,265·Hᵖ − 0,0333·Oᵖ',
      substituted: `Табл. ${isGas ? '2' : '1'} (шифр ${fuel.code} «${fuel.name}»), расчёт по составу = ${checkV0.toFixed(3)}`,
      result: fuel.V0.toFixed(2),
      unit: `м³/${fuelUnitDenom}`,
    },
    {
      sectionNumber: 2,
      section: '2. Объёмы и энтальпии продуктов сгорания',
      number: '(2.2)',
      title: 'Теоретический объём трёхатомных газов V_RO₂ и водяных паров V_H₂O⁰',
      symbolic: isGas
        ? 'V_RO₂ = 0,01·Σ(m·CₘHₙ + CO₂); V_г⁰ = V_RO₂ + V_N₂⁰ + V_H₂O⁰'
        : 'V_RO₂ = 0,01866·(Cᵖ + 0,375·Sᵖ); V_г⁰ = V_RO₂ + V_N₂⁰ + V_H₂O⁰',
      substituted: `V_RO₂=${fuel.VRO2.toFixed(2)} (проверка ${checkVRO2.toFixed(2)}), V_N₂⁰=${fuel.VN2_0.toFixed(2)}, V_H₂O⁰=${fuel.VH2O_0.toFixed(2)}`,
      result: fuel.Vg0.toFixed(2),
      unit: `м³/${fuelUnitDenom}`,
    },
    {
      sectionNumber: 2,
      section: '2. Объёмы и энтальпии продуктов сгорания',
      number: '(2.3)',
      title: 'Действительный объём дымовых газов за топкой V_г и водяных паров V_H₂O',
      symbolic: 'V_г = V_г⁰ + 1,0161·(α_т − 1)·V⁰; V_H₂O = V_H₂O⁰ + 0,0161·(α_т − 1)·V⁰',
      substituted: `${fuel.Vg0.toFixed(2)} + 1,0161·(${alphaFurnace.toFixed(2)} − 1)·${fuel.V0.toFixed(2)}; V_H₂O = ${furnacePass.VH2O.toFixed(3)}`,
      result: furnacePass.Vg.toFixed(2),
      unit: `м³/${fuelUnitDenom}`,
    },
    {
      sectionNumber: 2,
      section: '2. Объёмы и энтальпии продуктов сгорания',
      number: '(2.4)',
      title: 'Объёмные доли трёхатомных газов r_RO₂, r_H₂O и суммарная r_п за топкой',
      symbolic: 'r_RO₂ = V_RO₂ / V_г; r_H₂O = V_H₂O / V_г; r_п = r_RO₂ + r_H₂O',
      substituted: `${fuel.VRO2.toFixed(2)} / ${furnacePass.Vg.toFixed(2)} = ${furnacePass.rRO2.toFixed(4)}; ${furnacePass.VH2O.toFixed(3)} / ${furnacePass.Vg.toFixed(2)} = ${furnacePass.rH2O.toFixed(4)}`,
      result: furnacePass.rp.toFixed(4),
      unit: '—',
    },
    {
      sectionNumber: 2,
      section: '2. Объёмы и энтальпии продуктов сгорания',
      number: '(2.5)',
      title: 'Плотность газа и масса дымовых газов за топкой G_г',
      symbolic: isGas ? 'ρ_т = Σ(Mᵢ·yᵢ)/22,414; G_г = ρ_т + 1,306·α_т·V⁰' : 'G_г = (1 − Aᵖ/100) + 1,306·α_т·V⁰',
      substituted: `${isGas ? `ρ_т = ${gasDensityKgM3.toFixed(3)}` : (1 - (fuel.solidLiquid?.Ap ?? 0) / 100).toFixed(3)} + 1,306·${alphaFurnace.toFixed(2)}·${fuel.V0.toFixed(2)}`,
      result: furnacePass.Gg.toFixed(2),
      unit: `кг/${fuelUnitDenom}`,
    },
    {
      sectionNumber: 2,
      section: '2. Объёмы и энтальпии продуктов сгорания',
      number: '(2.6)',
      title: 'Энтальпия уходящих газов H_ух',
      symbolic: 'H_г⁰(ϑ_ух) + (α_ух − 1)·H_в⁰(ϑ_ух) + H_зл(ϑ_ух)',
      substituted: `${Math.round(hColdGas0)} + (${alphaUx.toFixed(2)} − 1)·${Math.round(hColdAirExit0)} + ${Math.round(hAshExit0)}`,
      result: Math.round(Hux).toLocaleString('ru-RU'),
      unit: `кДж/${fuelUnitDenom}`,
    },

    // Раздел 3
    {
      sectionNumber: 3,
      section: '3. Тепловой баланс котлоагрегата',
      number: '(3.1)',
      title: 'Располагаемая теплота топлива Q_р^р',
      symbolic: fuel.category === 'mazut' ? 'Q_р^р = Q_н^р + c_тл·t_тл' : 'Q_р^р = Q_н^р',
      substituted: fuel.category === 'mazut' ? `${fuel.Qnp} + ${fuelPhysicalHeatKj.toFixed(1)} (t_тл = 90 °C)` : `${fuel.Qnp}`,
      result: Math.round(Qrp).toLocaleString('ru-RU'),
      unit: `кДж/${fuelUnitDenom}`,
    },
    {
      sectionNumber: 3,
      section: '3. Тепловой баланс котлоагрегата',
      number: '(3.2)',
      title: 'Энтальпия холодного воздуха H_х.в.⁰ и тепло воздуха Q_х.в.',
      symbolic: 'Q_х.в. = α_ух · H_в⁰(t_х.в.)',
      substituted: `${alphaUx.toFixed(2)} · H_в⁰(${input.coldAirTempC} °C) = ${alphaUx.toFixed(2)} · ${Math.round(Hxv)}`,
      result: Math.round(alphaUx * Hxv).toLocaleString('ru-RU'),
      unit: `кДж/${fuelUnitDenom}`,
    },
    {
      sectionNumber: 3,
      section: '3. Тепловой баланс котлоагрегата',
      number: '(3.3)',
      title: 'Потери теплоты с уходящими газами q₂',
      symbolic: '[(H_ух − α_ух·H_х.в.⁰) / Q_р^р]·(100 − q₄)',
      substituted: `[(${Math.round(Hux)} − ${alphaUx.toFixed(2)}·${Math.round(Hxv)}) / ${Math.round(Qrp)}]·(100 − ${q4.toFixed(1)})`,
      result: q2.toFixed(2),
      unit: '%',
    },
    {
      sectionNumber: 3,
      section: '3. Тепловой баланс котлоагрегата',
      number: '(3.4)',
      title: 'Потери в окружающую среду q₅ и физическая теплота шлака q₆',
      symbolic: 'q₅ = q₅^ном / β; q₆ = a_шл · (c·ϑ)_шл · Aᵖ / Q_р^р',
      substituted: `q₅ = ${q5Nom.toFixed(2)} / ${input.loadRatio.toFixed(2)} = ${q5.toFixed(2)}%; q₆ = ${q6.toFixed(2)}% (q₃=${q3.toFixed(1)}%, q₄=${q4.toFixed(1)}%)`,
      result: `q₅=${q5.toFixed(2)} / q₆=${q6.toFixed(2)}`,
      unit: '%',
    },
    {
      sectionNumber: 3,
      section: '3. Тепловой баланс котлоагрегата',
      number: '(3.5)',
      title: 'КПД котлоагрегата брутто η_к.а.^бр',
      symbolic: '100 − (q₂ + q₃ + q₄ + q₅ + q₆)',
      substituted: `100 − (${q2.toFixed(2)} + ${q3.toFixed(2)} + ${q4.toFixed(2)} + ${q5.toFixed(2)} + ${q6.toFixed(2)})`,
      result: etaGross.toFixed(2),
      unit: '%',
    },
    {
      sectionNumber: 3,
      section: '3. Тепловой баланс котлоагрегата',
      number: '(3.6)',
      title: 'Коэффициент сохранения теплоты φ',
      symbolic: '1 − q₅ / (η_к.а.^бр + q₅)',
      substituted: `1 − ${q5.toFixed(2)} / (${etaGross.toFixed(2)} + ${q5.toFixed(2)})`,
      result: phi.toFixed(4),
      unit: '—',
    },
    {
      sectionNumber: 3,
      section: '3. Тепловой баланс котлоагрегата',
      number: '(3.7)',
      title: 'Полезно использованная теплота котлоагрегата Q_к.а.',
      symbolic:
        boiler.type === 'steam'
          ? 'D·(h_п − h_п.в.) + D_пр·(h_к.в. − h_п.в.)'
          : 'G_в·c_в·(t_в″ − t_в′)',
      substituted:
        boiler.type === 'steam'
          ? `${D_kgs.toFixed(3)}·(${steamProps.hOutlet.toFixed(1)} − ${feedWaterEnthalpy.toFixed(1)}) + ${D_blowdown_kgs.toFixed(4)}·(${steamProps.hWaterSat.toFixed(1)} − ${feedWaterEnthalpy.toFixed(1)})`
          : `${D_kgs.toFixed(2)}·${CP_WATER_KJKGK}·(${boiler.outletTempC} − ${input.feedWaterTempC})`,
      result: Qka_kW.toFixed(1),
      unit: 'кВт',
    },
    {
      sectionNumber: 3,
      section: '3. Тепловой баланс котлоагрегата',
      number: '(3.8)',
      title: 'Полный и расчётный расходы топлива B и B_p',
      symbolic: 'B = Q_к.а. / (Q_р^р · η_к.а.^бр); B_p = B·(1 − q₄/100)',
      substituted: `B = ${Qka_kW.toFixed(1)} / (${Math.round(Qrp)} · ${(etaGross / 100).toFixed(4)}) = ${B_unitPerSec.toFixed(4)}; B_p = ${Bp_unitPerSec.toFixed(4)}`,
      result: `${B_unitPerSec.toFixed(4)} (${B_unitPerHour.toFixed(isGas ? 1 : 3)} ${fuelRateHourUnit})`,
      unit: fuelRateUnit,
    },

    // Раздел 4
    {
      sectionNumber: 4,
      section: '4. Поверочный расчёт топки',
      number: '(4.1)',
      title: 'Тепло, вносимое с воздухом Q_в, и полезное тепловыделение в топке Q_т',
      symbolic: 'Q_в = (α_т − Δα_т)·H_г.в.⁰ + Δα_т·H_х.в.⁰; Q_т = Q_р^р·(100−q₃−q₄−q₆)/(100−q₄) + Q_в',
      substituted: `Q_в = (${alphaFurnace.toFixed(2)}−${deltaAlphaFurnace.toFixed(2)})·${Math.round(HhotAir)} + ${deltaAlphaFurnace.toFixed(2)}·${Math.round(Hxv)} = ${Math.round(Qair)}; Q_т = ${Math.round(Qrp)}·${((100 - q3 - q4 - q6) / (100 - q4)).toFixed(4)} + ${Math.round(Qair)}`,
      result: Math.round(QT).toLocaleString('ru-RU'),
      unit: `кДж/${fuelUnitDenom}`,
    },
    {
      sectionNumber: 4,
      section: '4. Поверочный расчёт топки',
      number: '(4.2)',
      title: 'Адиабатическая температура горения ϑ_а и теплоёмкость газов Vc_ср',
      symbolic: 'H_г(ϑ_а, α_т) = Q_т; Vc_ср = (Q_т − H_т″) / (ϑ_а − ϑ_т″)',
      substituted: `T_а = ${adiabaticTempK.toFixed(1)} К (ϑ_а = ${adiabaticTempC.toFixed(1)} °C); Vc_ср = (${Math.round(QT)} − ${Math.round(furnIter.hExit)}) / (${adiabaticTempC.toFixed(1)} − ${furnaceExitTempC.toFixed(1)})`,
      result: furnIter.Vccp.toFixed(3),
      unit: `кДж/(${fuelUnitDenom}·К)`,
    },
    {
      sectionNumber: 4,
      section: '4. Поверочный расчёт топки',
      number: '(4.3)',
      title: 'Оптическая плотность факела k·p·s, степень черноты факела a_ф и топки a_т',
      symbolic: 'k = k_г·r_п + k_з; a_ф = 1 − exp(−k·p·s); a_т = a_ф / [a_ф + (1 − a_ф)·Ψ_ср]',
      substituted: `k_г=${furnIter.kGas.toFixed(3)}, k_з=${furnIter.kSoot.toFixed(3)}, k_Σ=${furnIter.kTotal.toFixed(3)}, s=${sLayer} м, a_ф=${furnIter.flameEmissivity.toFixed(3)}, Ψ_ср=${psiMean.toFixed(2)}`,
      result: `a_т = ${furnIter.furnaceEmissivity.toFixed(3)}`,
      unit: '—',
    },
    {
      sectionNumber: 4,
      section: '4. Поверочный расчёт топки',
      number: '(4.4)',
      title: 'Критерий Больцмана Bo',
      symbolic: 'Bo = φ·B_p·Vc_ср / (σ₀·F_ст·Ψ_ср·T_а³)',
      substituted: `${phi.toFixed(4)}·${Bp_unitPerSec.toFixed(4)}·${furnIter.Vccp.toFixed(3)} / (5,67·10⁻¹¹·${boiler.furnaceWallsAreaM2}·${psiMean.toFixed(2)}·${adiabaticTempK.toFixed(0)}³)`,
      result: furnIter.boltzmannBo.toFixed(4),
      unit: '—',
    },
    {
      sectionNumber: 4,
      section: '4. Поверочный расчёт топки',
      number: '(4.5)',
      title: 'Температура газов на выходе из топки ϑ_т″',
      symbolic: 'T_т″ = T_а / [M·(a_т / Bo)^0,6 + 1]; ϑ_т″ = T_т″ − 273,15',
      substituted: `${adiabaticTempK.toFixed(0)} / [${paramM.toFixed(2)}·(${furnIter.furnaceEmissivity.toFixed(3)} / ${furnIter.boltzmannBo.toFixed(4)})^0,6 + 1] − 273,15`,
      result: furnaceExitTempC.toFixed(1),
      unit: '°C',
    },
    {
      sectionNumber: 4,
      section: '4. Поверочный расчёт топки',
      number: '(4.6)',
      title: 'Лучистое тепловосприятие Q_л и тепловые напряжения q_V, q_л',
      symbolic: 'Q_л = φ·(Q_т − H_т″); q_V = B_p·Q_р^р / V_т; q_л = B_p·Q_л / H_л',
      substituted: `${phi.toFixed(4)}·(${Math.round(QT)} − ${Math.round(furnIter.hExit)}); q_V=${furnaceVolumeHeatLoadKWm3.toFixed(1)} кВт/м³; q_л=${furnaceThermalTensionAreaKWm2.toFixed(1)} кВт/м²`,
      result: Math.round(radiantHeatQl).toLocaleString('ru-RU'),
      unit: `кДж/${fuelUnitDenom}`,
    },

    // Раздел 5
    ...(superheaterResult
      ? [
          {
            sectionNumber: 5 as const,
            section: '5. Конвективные поверхности нагрева',
            number: '(5.0)',
            title: `Пароперегреватель (H_пе = ${superheaterResult.surfaceAreaM2} м²)`,
            symbolic: 'Q_б = φ·(H′ − H″ + Δα·H_х.в.⁰) ≈ Q_т = k·H_пе·Δt / B_p',
            substituted: `ϑ: ${superheaterResult.gasTempInC.toFixed(0)}→${superheaterResult.gasTempOutC.toFixed(0)} °C; w=${superheaterResult.gasVelocityMs.toFixed(2)} м/с; α_к=${superheaterResult.convectionCoeffAlphaK.toFixed(1)}, α_л=${superheaterResult.radiationCoeffAlphaL.toFixed(1)}, k=${superheaterResult.overallHeatCoeffK.toFixed(1)} Вт/(м²·К); Δt=${superheaterResult.logMeanDeltaTC.toFixed(1)} °C`,
            result: `${Math.round(superheaterResult.heatBalanceQbKj)} (Q_т=${Math.round(superheaterResult.heatTransferQtKj)}, Δ=${superheaterResult.discrepancyPercent.toFixed(2)}%)`,
            unit: `кДж/${fuelUnitDenom}`,
          },
        ]
      : []),
    {
      sectionNumber: 5,
      section: '5. Конвективные поверхности нагрева',
      number: '(5.1)',
      title: `I конвективный пучок: баланс и теплопередача (H₁ = ${boiler.convectiveBundle1M2} м²)`,
      symbolic: 'Q_б1 = φ·(H′₁ − H″₁ + Δα₁·H_х.в.⁰); w₁ = B_p·V_г·(ϑ_ср+273)/(273·F₁)',
      substituted: `ϑ₁: ${bundle1Result.gasTempInC.toFixed(1)}→${bundle1Result.gasTempOutC.toFixed(1)} °C; t_ср: ${bundle1Result.mediumTempInC.toFixed(1)}→${bundle1Result.mediumTempOutC.toFixed(1)} °C; V_г1=${bundle1Result.gasVolFlowM3s.toFixed(2)} м³/с; w₁=${bundle1Result.gasVelocityMs.toFixed(2)} м/с`,
      result: `Q_б1 = ${Math.round(bundle1Result.heatBalanceQbKj)}`,
      unit: `кДж/${fuelUnitDenom}`,
    },
    {
      sectionNumber: 5,
      section: '5. Конвективные поверхности нагрева',
      number: '(5.2)',
      title: 'I конвективный пучок: коэффициенты α_к, α_л, k₁, Δt₁ и невязка',
      symbolic: 'k₁ = ψ₁·(α_к1 + α_л1); Q_т1 = k₁·H₁·Δt₁ / (1000·B_p)',
      substituted: `α_к1=${bundle1Result.convectionCoeffAlphaK.toFixed(1)}, α_л1=${bundle1Result.radiationCoeffAlphaL.toFixed(1)}, ψ₁=${bundle1Result.psiEff.toFixed(2)} → k₁=${bundle1Result.overallHeatCoeffK.toFixed(1)} Вт/(м²·К); Δt₁=${bundle1Result.logMeanDeltaTC.toFixed(1)} °C`,
      result: `Q_т1 = ${Math.round(bundle1Result.heatTransferQtKj)} (Δ=${bundle1Result.discrepancyPercent.toFixed(2)}%)`,
      unit: `кДж/${fuelUnitDenom}`,
    },
    {
      sectionNumber: 5,
      section: '5. Конвективные поверхности нагрева',
      number: '(5.3)',
      title: `II конвективный пучок: баланс и теплопередача (H₂ = ${boiler.convectiveBundle2M2} м²)`,
      symbolic: 'Q_б2 = φ·(H′₂ − H″₂ + Δα₂·H_х.в.⁰); w₂ = B_p·V_г·(ϑ_ср+273)/(273·F₂)',
      substituted: `ϑ₂: ${bundle2Result.gasTempInC.toFixed(1)}→${bundle2Result.gasTempOutC.toFixed(1)} °C; t_ср: ${bundle2Result.mediumTempInC.toFixed(1)}→${bundle2Result.mediumTempOutC.toFixed(1)} °C; V_г2=${bundle2Result.gasVolFlowM3s.toFixed(2)} м³/с; w₂=${bundle2Result.gasVelocityMs.toFixed(2)} м/с`,
      result: `Q_б2 = ${Math.round(bundle2Result.heatBalanceQbKj)}`,
      unit: `кДж/${fuelUnitDenom}`,
    },
    {
      sectionNumber: 5,
      section: '5. Конвективные поверхности нагрева',
      number: '(5.4)',
      title: 'II конвективный пучок: коэффициенты α_к, α_л, k₂, Δt₂ и невязка',
      symbolic: 'k₂ = ψ₂·(α_к2 + α_л2); Q_т2 = k₂·H₂·Δt₂ / (1000·B_p)',
      substituted: `α_к2=${bundle2Result.convectionCoeffAlphaK.toFixed(1)}, α_л2=${bundle2Result.radiationCoeffAlphaL.toFixed(1)}, ψ₂=${bundle2Result.psiEff.toFixed(2)} → k₂=${bundle2Result.overallHeatCoeffK.toFixed(1)} Вт/(м²·К); Δt₂=${bundle2Result.logMeanDeltaTC.toFixed(1)} °C`,
      result: `Q_т2 = ${Math.round(bundle2Result.heatTransferQtKj)} (Δ=${bundle2Result.discrepancyPercent.toFixed(2)}%)`,
      unit: `кДж/${fuelUnitDenom}`,
    },

    // Раздел 6
    {
      sectionNumber: 6,
      section: '6. Водяной экономайзер ВТИ',
      number: '(6.1)',
      title: 'Тепловосприятие водяного экономайзера Q_э и подогрев воды t_в″',
      symbolic: 'Q_э = φ·(H′_э − H″_э + Δα_э·H_х.в.⁰); h_в″ = h_в′ + B_p·Q_э / G_в; t_в″ = h_в″ / 4,21',
      substituted: `${phi.toFixed(4)}·(${Math.round(hEconGasIn)} − ${Math.round(hEconGasOut)} + ${Math.round(TABLE_4_AIR_LEAKS.economizerCastCased * Hxv)}); Q_э = ${QeconKW.toFixed(1)} кВт; G_в = ${waterMassFlowKgs.toFixed(2)} кг/с`,
      result: `t_в″ = ${econWaterTempOutC.toFixed(1)} (запас ${subcoolingMarginC.toFixed(1)} °C)`,
      unit: '°C',
    },
    {
      sectionNumber: 6,
      section: '6. Водяной экономайзер ВТИ',
      number: '(6.2)',
      title: 'Скорости воды w_в, дымовых газов w_г и коэффициент теплопередачи k_э',
      symbolic: 'w_в = G_в/(940·m_х·f_в); w_г = B_p·V_г·(ϑ_ср+273)/(273·n₁·f_г); k_э = 11,5·w_г^0,65·ψ_э',
      substituted: `m_х=${waterParallelBranches}, w_в=${waterVelocityMs.toFixed(2)} м/с; F_г=${gasLiveSectionM2.toFixed(3)} м², w_г=${econGasVelocityMs.toFixed(2)} м/с; Δt_э=${econLogMeanDeltaT.toFixed(1)} °C`,
      result: `k_э = ${heatCoeffKE.toFixed(1)}`,
      unit: 'Вт/(м²·К)',
    },
    {
      sectionNumber: 6,
      section: '6. Водяной экономайзер ВТИ',
      number: '(6.3)',
      title: `Расчётная и принятая поверхность ВЭ ВТИ (труба L=${economizerPipe.lengthMm} мм)`,
      symbolic: 'H_э^расч = 1000·Q_э / (k_э · Δt_э); z₂ = ⌈H_э^расч / (n₁·f_э)⌉; H_э^прин = n₁·z₂·f_э',
      substituted: `${QeconKW.toFixed(1)}·1000 / (${heatCoeffKE.toFixed(1)}·${econLogMeanDeltaT.toFixed(1)}) = ${requiredSurfaceM2.toFixed(1)} м²; n₁=${n1}, z₂=${rowCountZ2}, N=${totalPipesCount} шт`,
      result: `H_прин = ${installedSurfaceM2.toFixed(1)} м² (масса ${Math.round(totalMassKg)} кг)`,
      unit: 'м²',
    },

    // Раздел 7
    {
      sectionNumber: 7,
      section: '7. Аэродинамика и подбор тягодутьевых машин',
      number: '(7.1)',
      title: 'Сопротивления газохода котла и экономайзера ВТИ',
      symbolic: 'Δh_к = Δh_пе + Δh_90 + Δh_п1 + Δh_180 + Δh_п2; Δh_вэ = z₂·1,15·p_д',
      substituted: `Δh_т=${furnaceDraftPa} Па; Δh_к=${Math.round(boilerGasResistancePa)} Па (I п.=${Math.round(bundle1ResistancePa)}, II п.=${Math.round(bundle2ResistancePa)}); Δh_вэ=${Math.round(economizerResistancePa)} Па`,
      result: Math.round(boilerGasResistancePa + economizerResistancePa).toLocaleString('ru-RU'),
      unit: 'Па',
    },
    {
      sectionNumber: 7,
      section: '7. Аэродинамика и подбор тягодутьевых машин',
      number: '(7.2)',
      title: 'Борова, дымовая труба и самотяга Δh_сам',
      symbolic: 'D_у = √[4·n·V_г.ух/(π·w_у)]; Δh_сам = H_дт·(ρ_н − ρ_г)·g',
      substituted: `Δh_сг=${Math.round(steelFlueResistancePa)} Па, Δh_кк=${Math.round(brickFlueResistancePa)} Па; H_дт=${chimneyHeightM} м, D_у=${chimneyTopDiameterM} м (w_у=${chimneyVelocityMs.toFixed(1)} м/с), Δh_дт=${Math.round(chimneyResistancePa)} Па, Δh_сам=${Math.round(selfDraftPa)} Па`,
      result: Math.round(totalGasTractHeadPa).toLocaleString('ru-RU'),
      unit: 'Па',
    },
    {
      sectionNumber: 7,
      section: '7. Аэродинамика и подбор тягодутьевых машин',
      number: '(7.3)',
      title: `Выбор дымососа: ${selectedSmokeModel}`,
      symbolic: 'V_д.р = 1,1·B_p·V_г·(273 + ϑ_ух)/273; H_д.р = 1,18·H_п^гт·(473/(273+ϑ_ух)); N_э = V_д.р·H/(3600·1000·η)',
      substituted: `V_д.р=${Math.round(smokeCalcFlowM3h)} м³/ч; H_д.р=${Math.round(smokeCalcHeadPa)} Па; N_э.д=${smokeCalcPowerKw.toFixed(2)} кВт`,
      result: `${selectedSmokeModel}, N_дв=${smokeMotorPowerKw} кВт`,
      unit: 'кВт',
    },
    {
      sectionNumber: 7,
      section: '7. Аэродинамика и подбор тягодутьевых машин',
      number: '(7.4)',
      title: `Воздушный тракт и выбор дутьевого вентилятора: ${selectedFanModel}`,
      symbolic: 'V_в.р = 1,1·B·α_т·V⁰·(273 + t_х.в.)/273; H_в.р = 1,2·(Δh_возд + Δh_гор)',
      substituted: `Δh_возд=${Math.round(airDuctResistancePa)} Па, Δh_гор=${Math.round(burnerOrGrateResistancePa)} Па; V_в.р=${Math.round(fanCalcFlowM3h)} м³/ч; H_в.р=${Math.round(fanCalcHeadPa)} Па`,
      result: `${selectedFanModel}, N_дв=${fanMotorPowerKw} кВт`,
      unit: 'кВт',
    },

    // Раздел 8
    {
      sectionNumber: 8,
      section: '8. Принципиальная тепловая схема котельной',
      number: '(8.1)',
      title: `Суммарная мощность котельной (${operatingBoilersCount}+1 котлов) и сетевые подогреватели`,
      symbolic: 'Q_кот = n · Q_к.а.; G_сет = Q_отп / (4,21·Δt_сет)',
      substituted: `${operatingBoilersCount} × ${(Qka_kW / 1000).toFixed(2)} МВт; Q_отп=${heatingNetworkLoadMW.toFixed(2)} МВт; G_сет=${heatingNetworkFlowTh.toFixed(1)} т/ч (ПСВ I: ${psvStage1LoadMW.toFixed(2)} МВт, ПСВ II: ${psvStage2LoadMW.toFixed(2)} МВт)`,
      result: `${totalThermalCapacityMW.toFixed(2)} МВт (${totalThermalCapacityGcalH.toFixed(2)} Гкал/ч)`,
      unit: 'МВт',
    },
    {
      sectionNumber: 8,
      section: '8. Принципиальная тепловая схема котельной',
      number: '(8.2)',
      title: `Расширитель продувки РНП и деаэратор ${selectedDeaeratorModel}`,
      symbolic: 'D_вып = G_пр·(h′ − h_рнп)/r; D_д = [G_п.в.·(h_д − h_х.в.)·1,02 / r] − D_вып',
      substituted: `G_пр=${blowdownAllBoilersTh.toFixed(2)} т/ч; D_вып=${blowdownFlashSteamTh.toFixed(2)} т/ч; G_п.в.=${totalFeedWaterTh.toFixed(1)} т/ч; D_д=${deaeratorHeatingSteamTh.toFixed(2)} т/ч`,
      result: `${selectedDeaeratorModel} (p=${deaeratorPressureMPa} МПа, t=${deaeratorTempC} °C)`,
      unit: 'т/ч',
    },
    {
      sectionNumber: 8,
      section: '8. Принципиальная тепловая схема котельной',
      number: '(8.3)',
      title: 'Выбор насосного оборудования (питательные, сетевые, подпиточные)',
      symbolic: 'Q_н = 1,15·G; N_дв ≥ Q_н·H·g / (3600·η_н)',
      substituted: `Пит.: ${selectedFeedPumpModel} (${feedPumpFlowM3h.toFixed(1)} м³/ч, H=${feedPumpHeadM} м, ${feedPumpMotorKw} кВт); Сет.: ${networkPumpModel} (${networkPumpFlowM3h.toFixed(0)} м³/ч, ${networkPumpMotorKw} кВт)`,
      result: `Подп.: ${makeUpPumpModel} (${makeUpPumpFlowM3h.toFixed(1)} м³/ч, ${makeUpPumpMotorKw} кВт)`,
      unit: 'кВт',
    },

    // Раздел 9
    {
      sectionNumber: 9,
      section: '9. Водоподготовительная установка (ВПУ)',
      number: '(9.1)',
      title: `Баланс подпитки и производительность ВПУ (2-ст. Na-катионирование)`,
      symbolic: 'G_хим.оч = G_пар·(1 − K_в) + G_пр + D_вып + G_подп; Q_ВПУ = 1,08·G_хим.оч',
      substituted: `G_хим.оч = ${netMakeUpWaterTh.toFixed(2)} т/ч; Q_ВПУ = 1,08·${netMakeUpWaterTh.toFixed(2)} = ${rawWaterDemandTh.toFixed(2)} т/ч; Q_п.с.в. = ${(rawWaterHeaterLoadMW * 1000).toFixed(1)} кВт`,
      result: `${rawWaterDemandTh.toFixed(2)}`,
      unit: 'т/ч',
    },
    {
      sectionNumber: 9,
      section: '9. Водоподготовительная установка (ВПУ)',
      number: '(9.2)',
      title: `Фильтры I ступени (${stage1FiltersOperating}+1 шт. ${stage1Model}) и II ступени (${stage2Model})`,
      symbolic: 'w_фI = Q_ВПУ/(2·f_I); T_I = V_кат·E_Na / (q_ф·Ж_исх)',
      substituted: `f_I=${stage1AreaEachM2.toFixed(2)} м², w_фI=${stage1FiltrationVelocityMh.toFixed(1)} м/ч, T_I=${stage1CycleHours.toFixed(1)} ч (${stage1RegenPerDay.toFixed(1)} рег/сут); II ст.: ${stage2Model}, w_фII=${stage2FiltrationVelocityMh.toFixed(1)} м/ч`,
      result: `T_I = ${stage1CycleHours.toFixed(1)} ч`,
      unit: 'ч',
    },
    {
      sectionNumber: 9,
      section: '9. Водоподготовительная установка (ВПУ)',
      number: '(9.3)',
      title: 'Расход соли NaCl и ёмкости солевого хозяйства (30 суток)',
      symbolic: 'G_соли^сут = m_рег·V_кат·b_NaCl; V_скл = 30·G_соли^сут / 850',
      substituted: `На регенерацию ${stage1SaltPerRegenKg.toFixed(0)} кг, за сутки ${stage1SaltDailyKg.toFixed(0)} кг/сут; бак раствора ${saltRegenTankVolumeM3} м³; мокрый склад (30 сут) = ${saltWetStorageVolumeM3} м³`,
      result: `${stage1SaltDailyKg.toFixed(0)} кг/сут (склад ${saltWetStorageVolumeM3} м³)`,
      unit: 'м³',
    },

    // Раздел 10
    {
      sectionNumber: 10,
      section: '10. Технико-экономические показатели (ТЭП)',
      number: '(10.1)',
      title: 'Годовая выработка, отпуск теплоты и расход условного топлива B_у.т.',
      symbolic: 'Q_год^выр = Q_кот·3,6·τ_исп; B_у.т. = B_год·(Q_н^р / 29308)',
      substituted: `τ_исп=${annualHoursFull} ч; Q_выр=${Math.round(annualHeatGeneratedGJ).toLocaleString('ru-RU')} ГДж; Q_отп=${Math.round(annualHeatDeliveredGJ).toLocaleString('ru-RU')} ГДж; B_у.т.=${Math.round(annualRefFuelTons)} т у.т.`,
      result: `${specificRefFuelKgPerGJ.toFixed(2)} (${specificRefFuelKgPerGcal.toFixed(1)} кг у.т./Гкал)`,
      unit: 'кг у.т./ГДж',
    },
    {
      sectionNumber: 10,
      section: '10. Технико-экономические показатели (ТЭП)',
      number: '(10.2)',
      title: 'Капитальные вложения, годовые затраты ΣC_год и себестоимость теплоты a_т',
      symbolic: 'ΣC_год = C_ам + C_рем + C_зп + C_топл + C_эл + C_в + C_пр; a_т = 1000·ΣC_год / Q_год^отп',
      substituted: `K=${capitalInvestmentThousandRub.toFixed(1)} тыс. руб.; C_топл=${annualFuelCostThousandRub.toFixed(1)}, C_ам=${annualAmortizationThousandRub.toFixed(1)}, C_зп=${annualPayrollThousandRub.toFixed(1)} → ΣC=${totalAnnualCostThousandRub.toFixed(1)} тыс. руб./год`,
      result: `${heatCostPerGJ.toFixed(2)} (${heatCostPerGcal.toFixed(2)} руб./Гкал)`,
      unit: 'руб./ГДж',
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
      gasDensityKgM3,
      gasPassTable3,
      enthalpyTable6,
      hThetaSeries,
    },
    heatBalance: {
      Qrp,
      fuelPhysicalHeatKj,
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
      Qka_GcalH,
      B_unitPerSec,
      B_unitPerHour,
      Bp_unitPerSec,
      Bp_unitPerHour,
    },
    furnace: {
      alphaT: alphaFurnace,
      deltaAlphaFurnace,
      HhotAir,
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
      kSoot: furnIter.kSoot,
      kTotal: furnIter.kTotal,
      flameEmissivity: furnIter.flameEmissivity,
      furnaceEmissivity: furnIter.furnaceEmissivity,
      hExitKj: furnIter.hExit,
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
      hGasInKj: hEconGasIn,
      hGasOutKj: hEconGasOut,
      QeconomizerKjPerFuel: QeconKjPerFuel,
      QeconomizerKW: QeconKW,
      pipesPerRowN1: n1,
      waterParallelBranches,
      waterVelocityMs,
      gasVelocityMs: econGasVelocityMs,
      gasLiveSectionM2,
      gasVolFlowM3s: gasVolFlowEcon,
      logMeanDeltaTC: econLogMeanDeltaT,
      heatCoeffKE,
      requiredSurfaceM2,
      rowCountZ2,
      totalPipesCount,
      installedSurfaceM2,
      totalMassKg,
      waterMassFlowKgs,
      econQtKj,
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
    aerodynamics,
    heatScheme,
    wpu,
    tep,
    formulas,
    overallConverged,
    summaryNotes,
  };
}

function heatBalance_QkaMW(Qka_kW: number): number {
  return Qka_kW / 1000;
}

function blowdownAllBoilersThHelper(D_blowdown_kgs: number, count: number): number {
  return D_blowdown_kgs * 3.6 * count;
}
