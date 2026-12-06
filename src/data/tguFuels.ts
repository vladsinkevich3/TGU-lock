/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Справочные данные топлив (Таблицы 1, 2, 6, 7) по методическому пособию БНТУ:
 * Н. Б. Карницкий, Б. М. Руденков, В. А. Чиж «Теплогенерирующие установки» (Минск, БНТУ, 2005).
 */

export type TguFuelCategory = 'coal' | 'mazut' | 'gas';

export interface TguSolidLiquidComposition {
  Wp: number; // Влажность на рабочую массу, %
  Ap: number; // Зольность на рабочую массу, %
  Sp: number; // Сера (органическая + колчеданная), %
  Cp: number; // Углерод, %
  Hp: number; // Водород, %
  Np: number; // Азот, %
  Op: number; // Кислород, %
}

export interface TguGasComposition {
  CH4: number; // Метан, %
  C2H6: number; // Этан, %
  C3H8: number; // Пропан, %
  C4H10: number; // Бутан, %
  C5H12: number; // Пентан, %
  N2: number; // Азот, %
  CO2: number; // Диоксид углерода, %
}

export interface TguFuelVariant {
  code: string; // '00'..'46'
  name: string;
  category: TguFuelCategory;
  /** Низшая теплота сгорания Q_н^р: кДж/кг (для тв./жид.) или кДж/м³ (для газа) */
  Qnp: number;
  /** Теоретический объём сухого воздуха V^0, м³/кг (м³/м³) */
  V0: number;
  /** Теоретический объём трёхатомных газов V_RO2, м³/кг (м³/м³) */
  VRO2: number;
  /** Теоретический объём азота V_N2^0, м³/кг (м³/м³) */
  VN2_0: number;
  /** Теоретический объём водяных паров V_H2O^0, м³/кг (м³/м³) */
  VH2O_0: number;
  /** Теоретический объём продуктов сгорания V_г^0, м³/кг (м³/м³) */
  Vg0: number;
  solidLiquid?: TguSolidLiquidComposition;
  gas?: TguGasComposition;
  /** Примечания методички / исправленные опечатки таблиц */
  tableNote?: string;
}

/** Температурные узлы Таблиц 6 и 7, °C */
export const ENTHALPY_TEMPS_C = [
  100, 300, 500, 700, 900, 1100, 1300, 1500, 1700, 1900,
] as const;

/**
 * Удельные энтальпии компонентов продуктов сгорания (c·ϑ)_i, кДж/м³,
 * по Нормативному методу теплового расчёта котлоагрегатов (основа Таблицы 6 БНТУ, ф. 1.9–1.10).
 */
export const COMPONENT_ENTHALPIES_KJ_M3 = {
  // CO2 (RO2)
  RO2: [168.7, 544.7, 958.8, 1401.3, 1865.6, 2346.3, 2839.9, 3343.2, 3854.8, 4373.1],
  // N2
  N2: [130.2, 394.8, 670.7, 960.0, 1261.1, 1571.3, 1888.7, 2211.5, 2538.0, 2868.0],
  // H2O
  H2O: [151.1, 467.7, 810.1, 1182.8, 1586.0, 2016.4, 2472.3, 2948.3, 3443.2, 3954.0],
  // Сухой воздух (сходится с Таблицей 6 методички БНТУ: e.g. 6.54*1922=12569, 4.42*2575=11382, 5.16*2907=15000)
  AIR: [130.6, 399.0, 681.6, 978.0, 1285.8, 1602.3, 1921.9, 2247.0, 2575.0, 2907.0],
} as const;

/** Таблица 7 методички: удельная энтальпия золы (c·ϑ)_зл, кДж/кг */
export const ASH_ENTHALPY_KJ_KG = [
  78.0, 253.0, 444.0, 646.0, 856.0, 1072.0, 1292.0, 1516.0, 1742.0, 1970.0,
] as const;

/** Таблица 1: Твёрдые и жидкие топлива (шифры 00–30) */
const SOLID_LIQUID_ROWS: Array<
  [
    code: string,
    name: string,
    category: 'coal' | 'mazut',
    Wp: number,
    Ap: number,
    Sp: number,
    Cp: number,
    Hp: number,
    Np: number,
    Op: number,
    Qnp: number,
    V0: number,
    VRO2: number,
    VN2_0: number,
    VH2O_0: number,
    Vg0: number
  ]
> = [
  ['00', 'Донецкий Д', 'coal', 13.0, 21.8, 3.0, 49.3, 3.6, 1.0, 8.3, 19610, 5.16, 0.94, 4.08, 0.64, 5.67],
  ['01', 'Донецкий (отсев)', 'coal', 14.0, 25.8, 3.9, 44.8, 3.4, 1.0, 7.1, 17766, 4.78, 0.86, 3.78, 0.63, 5.27],
  ['02', 'Донецкий Г', 'coal', 8.0, 23.0, 3.2, 55.2, 3.8, 1.0, 5.8, 22040, 5.83, 1.05, 4.61, 0.61, 6.28],
  ['03', 'Донецкий Т', 'coal', 5.0, 23.8, 2.8, 62.7, 3.1, 0.9, 1.7, 24218, 6.43, 1.19, 5.09, 0.51, 6.79],
  ['04', 'Кузнецкий Д', 'coal', 12.0, 13.2, 0.3, 58.7, 4.2, 1.9, 9.7, 22835, 6.02, 1.10, 4.77, 0.71, 6.58],
  ['05', 'Кузнецкий Г', 'coal', 8.5, 11.0, 0.5, 66.0, 4.7, 1.8, 7.5, 26146, 6.88, 1.24, 5.45, 0.74, 7.42],
  ['06', 'Грамотеинский Г', 'coal', 14.0, 9.5, 0.5, 59.5, 4.0, 1.5, 11.0, 22836, 6.00, 1.11, 4.75, 0.71, 6.58],
  ['07', 'Кедровский СС', 'coal', 10.0, 11.3, 0.5, 67.7, 3.6, 1.6, 5.3, 25894, 6.81, 1.27, 5.39, 0.63, 7.29],
  ['08', 'Краснобродский Т', 'coal', 10.0, 16.2, 0.3, 65.7, 3.0, 1.7, 3.1, 24721, 6.54, 1.23, 5.18, 0.56, 6.97],
  ['09', 'Томусинский СС', 'coal', 12.0, 18.9, 0.4, 59.1, 3.4, 1.7, 4.5, 22584, 6.02, 1.11, 4.77, 0.62, 6.50],
  ['10', 'Карагандинский К', 'coal', 8.0, 27.6, 0.8, 54.7, 3.3, 0.8, 4.8, 21327, 5.60, 1.03, 4.43, 0.56, 6.02],
  ['11', 'Экибастузский СС', 'coal', 7.0, 38.1, 0.8, 43.4, 2.9, 0.8, 7.0, 16760, 4.42, 0.81, 3.50, 0.48, 4.79],
  ['12', 'Ленгерский Б3', 'coal', 29.0, 11.4, 1.7, 45.0, 2.6, 0.4, 9.9, 16131, 4.42, 0.85, 3.49, 0.72, 5.06],
  ['13', 'Подмосковный Б2', 'coal', 32.0, 25.2, 2.7, 28.7, 2.2, 0.6, 8.6, 10433, 2.94, 0.55, 2.33, 0.69, 3.57],
  ['14', 'Воркутинский Ж', 'coal', 5.5, 23.6, 0.8, 59.6, 3.8, 1.3, 5.4, 23673, 6.15, 1.12, 4.97, 0.59, 6.58],
  ['15', 'Интинский Д', 'coal', 11.0, 25.4, 2.6, 47.7, 3.2, 1.3, 8.8, 18310, 4.88, 0.91, 3.87, 0.57, 5.35],
  ['16', 'Львовско-Волынский Г', 'coal', 10.0, 19.8, 2.6, 55.5, 3.7, 0.9, 7.5, 21998, 5.75, 1.05, 4.55, 0.63, 6.23],
  ['17', 'Бабаевский Б1', 'coal', 56.5, 7.0, 0.5, 25.4, 2.4, 0.2, 8.0, 8757, 2.69, 0.48, 2.09, 1.01, 3.58],
  ['18', 'Кизеловский Г', 'coal', 6.0, 31.0, 6.1, 48.5, 3.6, 0.8, 4.0, 19700, 5.33, 0.95, 4.22, 0.56, 5.73],
  ['19', 'Челябинский Б3', 'coal', 18.0, 29.5, 1.0, 37.3, 2.8, 0.9, 10.5, 13953, 3.74, 0.70, 2.96, 0.59, 4.26],
  ['20', 'Егоршинский ПА', 'coal', 8.0, 23.9, 0.4, 60.3, 2.5, 0.9, 4.0, 22416, 5.90, 1.13, 4.67, 0.47, 6.27],
  ['21', 'Волчанский Б3', 'coal', 22.0, 33.2, 0.2, 28.7, 2.3, 0.5, 13.1, 9972, 2.73, 0.54, 2.16, 0.57, 3.27],
  ['22', 'Веселовский Б3', 'coal', 24.0, 30.4, 0.4, 29.9, 2.3, 0.5, 12.5, 10391, 2.86, 0.56, 2.27, 0.60, 3.43],
  ['23', 'Ткибульский Г', 'coal', 13.0, 27.0, 1.3, 45.4, 3.5, 0.9, 8.9, 17933, 4.71, 0.86, 3.73, 0.63, 5.22],
  ['24', 'Ангренский Б2', 'coal', 34.5, 13.1, 1.3, 39.8, 2.0, 0.2, 9.1, 13827, 3.81, 0.75, 3.01, 0.71, 4.47],
  ['25', 'Кокянгакский Д', 'coal', 10.5, 17.9, 1.7, 55.8, 3.7, 0.6, 9.8, 21540, 5.67, 1.05, 4.49, 0.63, 6.17],
  ['26', 'Кызылкиянский Б3', 'coal', 28.0, 14.4, 0.9, 44.4, 2.4, 0.5, 9.4, 15796, 4.30, 0.83, 3.40, 0.68, 4.92],
  ['27', 'Шурабский Б3', 'coal', 21.5, 14.1, 1.2, 47.3, 3.0, 0.6, 12.3, 17263, 4.63, 0.89, 3.66, 0.67, 5.22],
  ['28', 'Мазут малосернистый', 'mazut', 3.0, 0.05, 0.3, 84.65, 11.7, 0, 0.3, 40308, 10.62, 1.58, 8.39, 1.51, 11.48],
  ['29', 'Мазут сернистый', 'mazut', 3.0, 0.1, 1.4, 83.8, 11.2, 0, 0.5, 39763, 10.45, 1.57, 8.25, 1.45, 11.28],
  ['30', 'Мазут высокосернистый', 'mazut', 3.0, 0.1, 2.8, 83.0, 10.4, 0, 0.7, 38800, 10.20, 1.57, 8.06, 1.36, 10.99],
];

/** Таблица 2: Природные газы (шифры 31–46) */
const GAS_ROWS: Array<
  [
    code: string,
    name: string,
    CH4: number,
    C2H6: number,
    C3H8: number,
    C4H10: number,
    C5H12: number,
    N2: number,
    CO2: number,
    Qnp: number,
    V0: number,
    VRO2: number,
    VN2_0: number,
    VH2O_0: number,
    Vg0: number,
    note?: string
  ]
> = [
  ['31', 'Саратов — Москва', 84.5, 3.8, 1.9, 0.9, 0.3, 7.8, 0.8, 35830, 9.52, 1.04, 7.60, 2.10, 10.73],
  ['32', 'Первомайск — Сторожовка', 62.4, 3.6, 2.6, 0.9, 0.2, 30.2, 0.1, 28325, 7.51, 0.82, 6.24, 1.64, 8.70],
  ['33', 'Саратов — Горький', 91.9, 2.1, 1.3, 0.4, 0.1, 3.0, 1.2, 36160, 9.57, 1.03, 7.59, 2.13, 10.75],
  ['34', 'Ставрополь — Москва (I нитка)', 93.8, 2.0, 0.8, 0.3, 0.1, 2.6, 0.4, 36119, 9.58, 1.02, 7.60, 2.14, 10.76],
  ['35', 'Ставрополь — Москва (II нитка)', 92.8, 2.8, 0.9, 0.4, 0.1, 2.5, 0.5, 36580, 9.68, 1.04, 7.67, 2.16, 10.86],
  ['36', 'Ставрополь — Москва (III нитка)', 91.2, 3.9, 1.2, 0.5, 0.1, 2.6, 0.5, 37040, 9.81, 1.06, 7.78, 2.18, 11.01],
  ['37', 'Серпухов — Ленинград', 89.7, 5.2, 1.7, 0.5, 0.1, 2.7, 0.1, 37460, 10.00, 1.08, 7.93, 2.21, 11.22],
  [
    '38',
    'Гоголево — Полтава',
    85.8,
    0.2,
    0.1,
    0.1,
    0,
    13.7,
    0.1,
    31000,
    8.26,
    0.87,
    6.66,
    1.86,
    9.39,
    'В Табл. 2 БНТУ опечатка V_RO2 = 0.37; по стехиометрии и балансу V_г^0 = 9.39 принято 0.87 м³/м³',
  ],
  ['39', 'Дашава — Киев', 98.9, 0.3, 0.1, 0.1, 0, 0.4, 0.2, 35910, 9.52, 1.00, 7.52, 2.15, 10.68],
  ['40', 'Рудки — Минск', 95.6, 0.7, 0.4, 0.2, 0.2, 2.8, 0.1, 35530, 9.45, 1.00, 7.49, 2.12, 10.62],
  ['41', 'Угерско — Киев', 98.5, 0.2, 0.1, 0, 0, 1.0, 0.2, 35530, 9.43, 0.99, 7.46, 2.13, 10.59],
  ['42', 'Брянск — Москва', 92.8, 3.9, 1.1, 0.4, 0.1, 1.6, 0.1, 37330, 9.91, 1.06, 7.84, 2.20, 11.11],
  ['43', 'Шебелинка — Харьков', 92.8, 3.9, 1.0, 0.4, 0.3, 1.5, 0.1, 37330, 9.96, 1.07, 7.88, 2.21, 11.16],
  ['44', 'Шебелинка — Москва', 94.1, 3.1, 0.6, 0.2, 0.8, 1.2, 0, 37900, 9.98, 1.07, 7.90, 2.22, 11.19],
  ['45', 'Кумертау — Магнитогорск', 81.7, 5.3, 2.9, 0.9, 0.3, 8.8, 0.1, 36830, 9.74, 1.06, 7.79, 2.13, 10.98],
  ['46', 'Промысловка — Астрахань', 97.1, 0.3, 0.1, 0, 0, 2.4, 0.1, 35070, 9.32, 0.98, 7.38, 2.11, 10.47],
];

export const TGU_FUEL_VARIANTS: TguFuelVariant[] = [
  ...SOLID_LIQUID_ROWS.map((r) => ({
    code: r[0],
    name: r[1],
    category: r[2],
    Qnp: r[10],
    V0: r[11],
    VRO2: r[12],
    VN2_0: r[13],
    VH2O_0: r[14],
    Vg0: r[15],
    solidLiquid: {
      Wp: r[3],
      Ap: r[4],
      Sp: r[5],
      Cp: r[6],
      Hp: r[7],
      Np: r[8],
      Op: r[9],
    },
  })),
  ...GAS_ROWS.map((r) => ({
    code: r[0],
    name: r[1],
    category: 'gas' as const,
    Qnp: r[9],
    V0: r[10],
    VRO2: r[11],
    VN2_0: r[12],
    VH2O_0: r[13],
    Vg0: r[14],
    gas: {
      CH4: r[2],
      C2H6: r[3],
      C3H8: r[4],
      C4H10: r[5],
      C5H12: r[6],
      N2: r[7],
      CO2: r[8],
    },
    ...(r[15] ? { tableNote: r[15] } : {}),
  })),
];

export function getTguFuelByCode(code: string): TguFuelVariant {
  return (
    TGU_FUEL_VARIANTS.find((f) => f.code === code) ??
    TGU_FUEL_VARIANTS.find((f) => f.code === '31')!
  );
}

/** Интерполяция по температурной сетке Таблиц 6 и 7 (0..2200 °C) */
function interpolateAtTemp(valuesAtGrid: readonly number[], tempC: number): number {
  const temps = ENTHALPY_TEMPS_C;
  if (tempC <= 0) return 0;
  if (tempC <= temps[0]) {
    return (valuesAtGrid[0] * tempC) / temps[0];
  }
  for (let i = 1; i < temps.length; i++) {
    if (tempC <= temps[i]) {
      const t0 = temps[i - 1];
      const t1 = temps[i];
      const v0 = valuesAtGrid[i - 1];
      const v1 = valuesAtGrid[i];
      return v0 + ((v1 - v0) * (tempC - t0)) / (t1 - t0);
    }
  }
  // Линейная экстраполяция выше 1900 °C по последнему шагу (для расчёта адиабатической температуры T_а)
  const lastIdx = temps.length - 1;
  const slope =
    (valuesAtGrid[lastIdx] - valuesAtGrid[lastIdx - 1]) /
    (temps[lastIdx] - temps[lastIdx - 1]);
  return valuesAtGrid[lastIdx] + slope * (tempC - temps[lastIdx]);
}

export interface FuelEnthalpyRow {
  tempC: number;
  Hg0: number; // H_г^0, кДж/кг (кДж/м³)
  Hv0: number; // H_в^0, кДж/кг (кДж/м³)
  ashCt: number; // (c·ϑ)_зл, кДж/кг
}

/** Таблица 6 (для выбранного топлива) на узлах 100..1900 °C (ф. 1.9–1.10) */
export function computeFuelEnthalpyTable(fuel: TguFuelVariant): FuelEnthalpyRow[] {
  return ENTHALPY_TEMPS_C.map((tempC, idx) => {
    const Hg0 =
      fuel.VRO2 * COMPONENT_ENTHALPIES_KJ_M3.RO2[idx] +
      fuel.VN2_0 * COMPONENT_ENTHALPIES_KJ_M3.N2[idx] +
      fuel.VH2O_0 * COMPONENT_ENTHALPIES_KJ_M3.H2O[idx];
    const Hv0 = fuel.V0 * COMPONENT_ENTHALPIES_KJ_M3.AIR[idx];
    return {
      tempC,
      Hg0: Math.round(Hg0),
      Hv0: Math.round(Hv0),
      ashCt: ASH_ENTHALPY_KJ_KG[idx],
    };
  });
}

/** Энтальпия воздуха H_в^0(t) [кДж/кг или кДж/м³], ф. (1.9) */
export function getAirEnthalpyHv0(fuel: TguFuelVariant, tempC: number): number {
  return fuel.V0 * interpolateAtTemp(COMPONENT_ENTHALPIES_KJ_M3.AIR, tempC);
}

/** Теоретическая энтальпия газов H_г^0(ϑ) [кДж/кг или кДж/м³], ф. (1.10) */
export function getFlueGasEnthalpyHg0(fuel: TguFuelVariant, tempC: number): number {
  const ctRO2 = interpolateAtTemp(COMPONENT_ENTHALPIES_KJ_M3.RO2, tempC);
  const ctN2 = interpolateAtTemp(COMPONENT_ENTHALPIES_KJ_M3.N2, tempC);
  const ctH2O = interpolateAtTemp(COMPONENT_ENTHALPIES_KJ_M3.H2O, tempC);
  return fuel.VRO2 * ctRO2 + fuel.VN2_0 * ctN2 + fuel.VH2O_0 * ctH2O;
}

/** Удельная энтальпия золы (c·ϑ)_зл [кДж/кг] по Таблице 7 */
export function getAshCtAtTemp(tempC: number): number {
  return interpolateAtTemp(ASH_ENTHALPY_KJ_KG, tempC);
}

/** Энтальпия золы H_зл(ϑ) [кДж/кг], Таблица 7 */
export function getAshEnthalpyHzl(
  fuel: TguFuelVariant,
  tempC: number,
  ashCarryoverRatio = 0
): number {
  if (fuel.category !== 'coal' || !fuel.solidLiquid) return 0;
  const ctAsh = interpolateAtTemp(ASH_ENTHALPY_KJ_KG, tempC);
  return (fuel.solidLiquid.Ap * ashCarryoverRatio * ctAsh) / 100;
}

/** Плотность газообразного топлива при нормальных условиях ρ_т, кг/м³ */
export function getGasFuelDensityKgM3(fuel: TguFuelVariant): number {
  if (fuel.category !== 'gas' || !fuel.gas) return 0.745;
  const g = fuel.gas;
  const molarAvg =
    (g.CH4 * 16.043 +
      g.C2H6 * 30.07 +
      g.C3H8 * 44.097 +
      g.C4H10 * 58.123 +
      g.C5H12 * 72.15 +
      g.N2 * 28.014 +
      g.CO2 * 44.01) /
    100;
  return molarAvg / 22.414;
}

/** Физическая теплота топлива Q_тл = c_тл · t_тл (для мазута при подогреве, кДж/кг), ф. (2.1) */
export function getFuelPhysicalHeatKj(fuel: TguFuelVariant, mazutTempC = 90): number {
  if (fuel.category !== 'mazut') return 0;
  const cFuel = 1.74 + 0.0025 * mazutTempC;
  return cFuel * mazutTempC;
}

/** Полная энтальпия продуктов сгорания H_г(ϑ, α) = H_г^0 + (α - 1)·H_в^0 + H_зл, ф. (1.11) */
export function getActualFlueGasEnthalpy(
  fuel: TguFuelVariant,
  tempC: number,
  alpha: number,
  ashCarryoverRatio = 0
): number {
  return (
    getFlueGasEnthalpyHg0(fuel, tempC) +
    (alpha - 1) * getAirEnthalpyHv0(fuel, tempC) +
    getAshEnthalpyHzl(fuel, tempC, ashCarryoverRatio)
  );
}

