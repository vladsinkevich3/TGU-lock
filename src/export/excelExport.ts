/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Генератор полноценной автономной расчетной книги Microsoft Excel (.xlsx)
 * с живыми формулами (16 листов), выпадающими списками (Data Validation),
 * готовым листом «В_отчет» (таблицы 1.1–5.2 по образцу отчета БНТУ),
 * листом «Формулы_Отчета» (все расчетные формулы с живой подстановкой чисел),
 * точной линейной интерполяцией E(t) по Таблице Е.1 (шаг 0,1 °C),
 * выбираемой и собственной пароизоляцией с управлением расположением по СП 2.04.01-2020,
 * сравнительными листами всех стен (С1–С30) и покрытий (П1–П30),
 * и полной методикой расчета окон по А. С. Шибеко (табл. 6.1–6.4, без раздела дверей).
 */

import ExcelJS from 'exceljs';
import { FullCourseworkCalculation, CrossSectionTemperaturePoint } from '../logic/calculations';
import { CITIES_DATA } from '../data/climate';
import { BUILDING_TYPES } from '../data/buildingTypes';
import { INSULATION_VARIANTS } from '../data/insulation';
import {
  MATERIALS,
  MATERIAL_CATEGORY_LABELS,
  getSortedMaterialsList,
} from '../data/materials';
import {
  WALL_CONSTRUCTIONS,
  ROOF_CONSTRUCTIONS,
  BASEMENT_CONSTRUCTIONS,
} from '../data/constructions';
import { WINDOW_VARIANTS } from '../data/windows';
import {
  SATURATED_VAPOR_PRESSURE_TABLE,
  WINDOW_AIR_PERMEABILITY_CLASSES,
  WIND_HEIGHT_COEFF_TABLE,
} from '../data/normative';
import {
  VAPOR_BARRIER_MATERIALS,
  WALL_VB_PLACEMENTS,
  ROOF_VB_PLACEMENTS,
  WallVaporBarrierPlacement,
  RoofVaporBarrierPlacement,
  getVaporBarrierById,
  getWallPlacementOption,
  getRoofPlacementOption,
} from '../data/vaporBarriers';
import { extractSurfaceProfilePoints } from '../logic/autocadExport';
import { ExcelChartSpec, injectChartsIntoXlsx } from './excelCharts';

// ---------------------------------------------------------------------------
// Стили оформления книги Excel
// ---------------------------------------------------------------------------

const COLORS = {
  navyHeader: 'FF1E3A5F',
  slateSubHeader: 'FF334155',
  sectionBg: 'FFE2E8F0',
  inputFill: 'FFFFF9C4', // Желтые ячейки ручного ввода / выпадающих списков
  inputFont: 'FF0D47A1',
  formulaFill: 'FFF8FAFC',
  accentFill: 'FFDBEAFE',
  okFill: 'FFDCFCE7',
  okFont: 'FF166534',
  warnFill: 'FFFEE2E2',
  warnFont: 'FF991B1B',
  midFill: 'FFFEF3C7',
  vbFill: 'FFCFFAFE',
  vbFont: 'FF155E75',
  border: 'FFCBD5E1',
  darkBorder: 'FF475569',
};

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: COLORS.border } },
  left: { style: 'thin', color: { argb: COLORS.border } },
  bottom: { style: 'thin', color: { argb: COLORS.border } },
  right: { style: 'thin', color: { argb: COLORS.border } },
};

const HEADER_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: COLORS.darkBorder } },
  left: { style: 'thin', color: { argb: COLORS.darkBorder } },
  bottom: { style: 'medium', color: { argb: COLORS.darkBorder } },
  right: { style: 'thin', color: { argb: COLORS.darkBorder } },
};

function colLetter(colIdx: number): string {
  let letter = '';
  let n = colIdx;
  while (n > 0) {
    const rem = (n - 1) % 26;
    letter = String.fromCharCode(65 + rem) + letter;
    n = Math.floor((n - 1) / 26);
  }
  return letter;
}

function styleTitleBanner(
  ws: ExcelJS.Worksheet,
  rangeOrCols: string | number,
  text: string,
  subtitle?: string
) {
  const range = typeof rangeOrCols === 'number' ? `A1:${colLetter(rangeOrCols)}2` : rangeOrCols;
  ws.mergeCells(range);
  const topLeft = range.split(':')[0];
  const cell = ws.getCell(topLeft);
  cell.value = subtitle ? `${text}\n${subtitle}` : text;
  cell.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.navyHeader } };
  cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true, indent: 1 };
  const rowNum = parseInt(topLeft.replace(/\D/g, ''), 10) || 1;
  ws.getRow(rowNum).height = subtitle ? 40 : 28;
}

function styleSectionRow(ws: ExcelJS.Worksheet, rowNum: number, colCount: number, title: string) {
  const endCol = colLetter(colCount);
  ws.mergeCells(`A${rowNum}:${endCol}${rowNum}`);
  const cell = ws.getCell(`A${rowNum}`);
  cell.value = title;
  cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF0F172A' } };
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.sectionBg } };
  cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(rowNum).height = 24;
  for (let c = 1; c <= colCount; c++) {
    ws.getCell(rowNum, c).border = HEADER_BORDER;
  }
}

function styleTableHeader(
  wsOrCell: ExcelJS.Worksheet | ExcelJS.Cell,
  rowNumOrHeaders?: number | string[],
  headersOrStartCol?: string[] | number,
  startCol = 1
) {
  if ('font' in wsOrCell && !('getRow' in wsOrCell)) {
    const cell = wsOrCell as ExcelJS.Cell;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.slateSubHeader } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = HEADER_BORDER;
    return;
  }
  const ws = wsOrCell as ExcelJS.Worksheet;
  const rowNum = rowNumOrHeaders as number;
  const headers = (headersOrStartCol as string[]) || (rowNumOrHeaders as unknown as string[]);
  const start = typeof headersOrStartCol === 'number' ? headersOrStartCol : startCol;
  const row = ws.getRow(rowNum);
  row.height = 28;
  headers.forEach((h, idx) => {
    const cell = row.getCell(start + idx);
    cell.value = h;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.slateSubHeader } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = HEADER_BORDER;
  });
}

function styleInputCell(cell: ExcelJS.Cell, numFmt?: string) {
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.inputFill } };
  cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLORS.inputFont } };
  cell.border = {
    top: { style: 'thin', color: { argb: 'FFD97706' } },
    left: { style: 'thin', color: { argb: 'FFD97706' } },
    bottom: { style: 'thin', color: { argb: 'FFD97706' } },
    right: { style: 'thin', color: { argb: 'FFD97706' } },
  };
  cell.alignment = { vertical: 'middle', horizontal: 'center' };
  if (numFmt) cell.numFmt = numFmt;
}

function styleFormulaCell(
  cell: ExcelJS.Cell,
  numFmt?: string,
  boldOrAlign: boolean | 'left' | 'center' | 'right' = false,
  accentOrBold = false
) {
  const isAlign = typeof boldOrAlign === 'string';
  const horizontal: 'left' | 'center' | 'right' = isAlign
    ? (boldOrAlign as 'left' | 'center' | 'right')
    : 'center';
  const bold = isAlign ? accentOrBold : Boolean(boldOrAlign);
  const accent = !isAlign && accentOrBold;
  cell.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: accent ? COLORS.accentFill : COLORS.formulaFill },
  };
  cell.font = { name: 'Calibri', size: 10, bold, color: { argb: 'FF0F172A' } };
  cell.border = THIN_BORDER;
  cell.alignment = { vertical: 'middle', horizontal };
  if (numFmt) cell.numFmt = numFmt;
}

function styleResultCell(
  cell: ExcelJS.Cell,
  numFmt?: string,
  align: 'left' | 'center' | 'right' = 'center'
) {
  cell.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: COLORS.accentFill },
  };
  cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0F172A' } };
  cell.border = THIN_BORDER;
  cell.alignment = { vertical: 'middle', horizontal: align, wrapText: true };
  if (numFmt) cell.numFmt = numFmt;
}

function styleLabelCell(cell: ExcelJS.Cell, bold = false) {
  cell.font = { name: 'Calibri', size: 10, bold, color: { argb: 'FF1E293B' } };
  cell.border = THIN_BORDER;
  cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
}

/**
 * Универсальная формула Excel для ТОЧНОЙ линейной интерполяции E(t) по Таблице Е.1 (шаг 0,1 °C)
 * без округления температуры! Совместима со всеми версиями Excel (INDEX + MATCH, без XLOOKUP/LET).
 */
function excelInterpE(tempRef: string, e1EndRow: number): string {
  const tRng = `'Справ_Таблица_Е1'!$A$2:$A$${e1EndRow}`;
  const eRng = `'Справ_Таблица_Е1'!$B$2:$B$${e1EndRow}`;
  const tc = `MIN(MAX(${tempRef},-35),39.9)`;
  const idx = `MATCH(${tc},${tRng},1)`;
  return `ROUND(INDEX(${eRng},${idx})+(${tc}-INDEX(${tRng},${idx}))/(INDEX(${tRng},${idx}+1)-INDEX(${tRng},${idx}))*(INDEX(${eRng},${idx}+1)-INDEX(${eRng},${idx})),1)`;
}

/**
 * Универсальная формула Excel для обратной линейной интерполяции точки росы t_р(e) по Таблице Е.1
 */
function excelInterpDewPoint(eRef: string, e1EndRow: number): string {
  const tRng = `'Справ_Таблица_Е1'!$A$2:$A$${e1EndRow}`;
  const eRng = `'Справ_Таблица_Е1'!$B$2:$B$${e1EndRow}`;
  const ec = `MIN(MAX(${eRef},22.5),7350)`;
  const idx = `MATCH(${ec},${eRng},1)`;
  return `ROUND(INDEX(${tRng},${idx})+(${ec}-INDEX(${eRng},${idx}))/(INDEX(${eRng},${idx}+1)-INDEX(${eRng},${idx}))*(INDEX(${tRng},${idx}+1)-INDEX(${tRng},${idx})),2)`;
}

/**
 * Формула Excel для выбора расчетной зимней температуры t_н по тепловой инерции D (табл. 6.3 СП 2.04.01-2020)
 * с поддержкой ручного переопределения в ячейке 'Ввод_и_Итоги'!$C$24.
 * Ввод_и_Итоги: F8 = t_х.с(0.98), F9 = t_х.с(0.92), F22 = t_х.3(0.92), F11 = t_х.5(0.92)
 */
function excelDesignTempByD(dRef: string): string {
  const autoExpr = `IF(${dRef}<=1.5,'Ввод_и_Итоги'!$F$8,IF(${dRef}<=4,'Ввод_и_Итоги'!$F$9,IF(${dRef}<=7,'Ввод_и_Итоги'!$F$22,'Ввод_и_Итоги'!$F$11)))`;
  return `IF('Ввод_и_Итоги'!$C$24="t_х.с (0.98)",'Ввод_и_Итоги'!$F$8,IF('Ввод_и_Итоги'!$C$24="t_х.с (0.92)",'Ввод_и_Итоги'!$F$9,IF('Ввод_и_Итоги'!$C$24="t_х.3 (0.92)",'Ввод_и_Итоги'!$F$22,IF('Ввод_и_Итоги'!$C$24="t_х.5 (0.92)",'Ввод_и_Итоги'!$F$11,${autoExpr}))))`;
}

/**
 * Поясняющая формула Excel для выбранного правила табл. 6.3 СП 2.04.01-2020
 */
function excelDesignTempRuleByD(dRef: string): string {
  return `IF('Ввод_и_Итоги'!$C$24<>"Авто (табл. 6.3)","Ручной выбор: "&'Ввод_и_Итоги'!$C$24,IF(${dRef}<=1.5,"D ≤ 1.5 → t_х.с(0.98)",IF(${dRef}<=4,"1.5 < D ≤ 4.0 → t_х.с(0.92)",IF(${dRef}<=7,"4.0 < D ≤ 7.0 → t_х.3(0.92)","D > 7.0 → t_х.5(0.92)"))))`;
}

/**
 * Формула Excel для определения буквы класса окна по одному значению R_в (табл. 6.1 СТБ 939-2013)
 */
function excelWindowClassLetter(rvRef: string): string {
  return `IF(${rvRef}>1.279,"А",IF(${rvRef}>0.426,"Б",IF(${rvRef}>0.226,"В",IF(${rvRef}>0.142,"Г","Д"))))`;
}

/**
 * Формула Excel для назначения класса окна по диапазону [rvMin, rvMax] (табл. 6.4 Шибеко),
 * с автоматическим указанием обоих классов при пересечении границы (1.279 / 0.426 / 0.226 / 0.142)
 */
function excelWindowClassRange(minRef: string, maxRef: string): string {
  const cHigh = excelWindowClassLetter(maxRef);
  const cLow = excelWindowClassLetter(minRef);
  const f = (expr: string) => `ROUND(${expr},3)`;
  // Граничные переходы: между А/Б = 1.279, Б/В = 0.426, В/Г = 0.226, Г/Д = 0.142
  return (
    `IF(${cHigh}=${cLow},${cHigh},` +
    `IF(AND(${maxRef}>1.279,${minRef}<=1.279),"А (при Rв.ок="&${f('1.279')}&"–"&${f(maxRef)}&"); Б (при Rв.ок="&${f(minRef)}&"–"&${f('1.279')}&")",` +
    `IF(AND(${maxRef}>0.426,${minRef}<=0.426),"Б (при Rв.ок="&${f('0.426')}&"–"&${f(maxRef)}&"); В (при Rв.ок="&${f(minRef)}&"–"&${f('0.426')}&")",` +
    `IF(AND(${maxRef}>0.226,${minRef}<=0.226),"В (при Rв.ок="&${f('0.226')}&"–"&${f(maxRef)}&"); Г (при Rв.ок="&${f(minRef)}&"–"&${f('0.226')}&")",` +
    `"Г (при Rв.ок="&${f('0.142')}&"–"&${f(maxRef)}&"); Д (при Rв.ок="&${f(minRef)}&"–"&${f('0.142')}&")"))))`
  );
}

// ---------------------------------------------------------------------------
// ГЛАВНЫЙ ПОСТРОИТЕЛЬ КНИГИ (14 листов, тестируется в Node.js)
// ---------------------------------------------------------------------------

export async function buildCourseworkWorkbook(
  calc: FullCourseworkCalculation
): Promise<ExcelJS.Workbook> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Теплофизика-Калькулятор (БНТУ)';
  wb.created = new Date();
  wb.modified = new Date();
  wb.calcProperties.fullCalcOnLoad = true;

  // 9 расчетных, отчетных и графических листов + 7 справочных листов = 16 листов
  const wsInput = wb.addWorksheet('Ввод_и_Итоги', { views: [{ state: 'frozen', ySplit: 2 }] });
  const wsReport = wb.addWorksheet('В_отчет', { views: [{ state: 'frozen', ySplit: 2 }] });
  const wsFormulas = wb.addWorksheet('Формулы_расчета', { views: [{ state: 'frozen', ySplit: 2 }] });
  const wsWallMain = wb.addWorksheet('Стена_Расчет', { views: [{ state: 'frozen', ySplit: 2 }] });
  const wsRoofMain = wb.addWorksheet('Покрытие_Расчет', { views: [{ state: 'frozen', ySplit: 2 }] });
  const wsBasement = wb.addWorksheet('Подполье_ПТП', { views: [{ state: 'frozen', ySplit: 2 }] });
  const wsWindows = wb.addWorksheet('Окна_Расчет', { views: [{ state: 'frozen', ySplit: 2 }] });
  const wsCharts = wb.addWorksheet('Графики_Шибеко', { views: [{ state: 'frozen', ySplit: 2 }] });
  const wsAutoCad = wb.addWorksheet('AutoCAD_Графики', { views: [{ state: 'frozen', ySplit: 2 }] });

  // Справочники
  const wsRefCities = wb.addWorksheet('Справ_Города', { views: [{ state: 'frozen', ySplit: 1 }] });
  const wsRefBuildings = wb.addWorksheet('Справ_ТипыЗданий', { views: [{ state: 'frozen', ySplit: 1 }] });
  const wsRefIns = wb.addWorksheet('Справ_Утеплители', { views: [{ state: 'frozen', ySplit: 1 }] });
  const wsRefMat = wb.addWorksheet('Справ_Материалы', { views: [{ state: 'frozen', ySplit: 1 }] });
  const wsRefVB = wb.addWorksheet('Справ_Пароизоляция', { views: [{ state: 'frozen', ySplit: 1 }] });
  const wsRefConstr = wb.addWorksheet('Справ_Конструкции', { views: [{ state: 'frozen', ySplit: 1 }] });
  const wsRefE1 = wb.addWorksheet('Справ_Таблица_Е1', { views: [{ state: 'frozen', ySplit: 1 }] });

  // =========================================================================
  // 1. СПРАВОЧНЫЕ ЛИСТЫ
  // =========================================================================

  // --- Справ_Города (129 городов) ---
  const citiesList = Object.values(CITIES_DATA);
  styleTableHeader(wsRefCities, 1, [
    'Шифр', 'Город', 'Область', 'Метеостанция',
    't_х.с(0.98), °C', 't_х.с(0.92), °C', 't_х.5(0.98), °C', 't_х.5(0.92), °C',
    'v_ср, м/с', 't_н.от, °C', 'z_от, сут', 'φ_н.от, %', 'P_бар, гПа',
  ]);
  citiesList.forEach((c, i) => {
    const r = wsRefCities.getRow(i + 2);
    r.values = [
      c.id, c.name, c.region, c.nearestStation,
      c.t_coldest_day_098, c.t_coldest_day_092, c.t_coldest_5days_098, c.t_coldest_5days_092,
      c.wind_speed_winter, c.t_heating_period, c.duration_heating_period, c.rh_heating_period,
      c.barometric_pressure_winter,
    ];
    r.eachCell((cell) => {
      cell.border = THIN_BORDER;
      cell.font = { name: 'Calibri', size: 10 };
    });
  });
  wsRefCities.columns = [
    { width: 8 }, { width: 18 }, { width: 18 }, { width: 18 },
    { width: 13 }, { width: 13 }, { width: 13 }, { width: 13 },
    { width: 11 }, { width: 11 }, { width: 11 }, { width: 11 }, { width: 12 },
  ];
  const citiesEndRow = citiesList.length + 1;

  // --- Справ_ТипыЗданий (8 типов) ---
  const bTypesList = Object.values(BUILDING_TYPES);
  styleTableHeader(wsRefBuildings, 1, [
    'ID', 'Тип здания', 'Полное наименование',
    't_в, °C', 'φ_в, %', 'α_в, Вт/(м²·°C)',
    'Δt_в стена, °C', 'Δt_в покрытие, °C', 'Δt_в пол, °C',
    'R_норм стена', 'R_норм покрытие', 'R_норм ПТП', 'R_норм окно',
  ]);
  bTypesList.forEach((b, i) => {
    const r = wsRefBuildings.getRow(i + 2);
    r.values = [
      b.id, b.codeName, b.name,
      b.default_t_v, b.default_phi_v, b.alpha_v,
      b.delta_t_norm_wall, b.delta_t_norm_roof, b.delta_t_norm_floor,
      b.R_norm_wall, b.R_norm_roof, b.R_norm_basement, b.R_norm_window,
    ];
    r.eachCell((cell) => {
      cell.border = THIN_BORDER;
      cell.font = { name: 'Calibri', size: 10 };
    });
  });
  wsRefBuildings.columns = [
    { width: 16 }, { width: 20 }, { width: 42 },
    { width: 9 }, { width: 9 }, { width: 13 },
    { width: 13 }, { width: 15 }, { width: 12 },
    { width: 13 }, { width: 14 }, { width: 12 }, { width: 12 },
  ];
  const bTypesEndRow = bTypesList.length + 1;

  // --- Справ_Утеплители (У1..У50) ---
  const insList = Object.values(INSULATION_VARIANTS);
  styleTableHeader(wsRefIns, 1, [
    'Шифр', 'Наименование утеплителя', 'ρ, кг/м³', 'c, кДж/(кг·°C)',
    'λ_А, Вт/(м·°C)', 'λ_Б, Вт/(м·°C)', 's_А, Вт/(м²·°C)', 's_Б, Вт/(м²·°C)', 'μ, мг/(м·ч·Па)',
  ]);
  insList.forEach((ins, i) => {
    const r = wsRefIns.getRow(i + 2);
    r.values = [
      ins.id, ins.name, ins.density, ins.heatCapacity,
      ins.lambda_A, ins.lambda_B, ins.s_A, ins.s_B, ins.mu,
    ];
    r.eachCell((cell) => {
      cell.border = THIN_BORDER;
      cell.font = { name: 'Calibri', size: 10 };
    });
  });
  wsRefIns.columns = [
    { width: 8 }, { width: 46 }, { width: 10 }, { width: 13 },
    { width: 13 }, { width: 13 }, { width: 13 }, { width: 13 }, { width: 14 },
  ];
  const insEndRow = insList.length + 1;

  // --- Справ_Материалы (полный каталог СП 2.04.01-2020 Прил. Д, табл. Д.1 + Шибеко Прил. В) ---
  const matList = getSortedMaterialsList();
  styleTableHeader(wsRefMat, 1, [
    'ID материала', 'Наименование материала (СП 2.04.01-2020, табл. Д.1)', 'ρ, кг/м³', 'c, кДж/(кг·°C)',
    'λ_А, Вт/(м·°C)', 'λ_Б, Вт/(м·°C)', 's_А, Вт/(м²·°C)', 's_Б, Вт/(м²·°C)', 'μ, мг/(м·ч·Па)',
    'Группа материалов (СП 2.04.01)', 'λ_0 сух., Вт/(м·°C)',
  ]);
  matList.forEach((m, i) => {
    const r = wsRefMat.getRow(i + 2);
    r.values = [
      m.id, m.name, m.density, m.heatCapacity,
      m.lambda_A, m.lambda_B, m.s_A, m.s_B, m.mu,
      MATERIAL_CATEGORY_LABELS[m.category], m.lambda_dry ?? '',
    ];
    r.eachCell((cell) => {
      cell.border = THIN_BORDER;
      cell.font = { name: 'Calibri', size: 10 };
    });
  });
  wsRefMat.columns = [
    { width: 28 }, { width: 54 }, { width: 10 }, { width: 13 },
    { width: 13 }, { width: 13 }, { width: 13 }, { width: 13 }, { width: 14 },
    { width: 34 }, { width: 15 },
  ];
  const matEndRow = matList.length + 1;

  // --- Справ_Пароизоляция (Приложение Н + мембраны + 3 редактируемых слота «Своя пароизоляция») ---
  styleTableHeader(wsRefVB, 1, [
    'Наименование пароизоляции', 'ID', 'δ_баз, мм', 'R_п.баз, м²·ч·Па/мг',
    'λ, Вт/(м·°C)', 's, Вт/(м²·°C)', 'ρ, кг/м³', 'Примечание (Приложение Н / Своя)',
  ]);
  VAPOR_BARRIER_MATERIALS.forEach((vb, i) => {
    const r = wsRefVB.getRow(i + 2);
    r.values = [vb.name, vb.id, vb.baseThicknessMm, vb.baseRp, vb.lambda, vb.s, vb.density, vb.note];
    r.eachCell((cell) => {
      cell.border = THIN_BORDER;
      cell.font = { name: 'Calibri', size: 10 };
    });
  });

  // 3 редактируемые желтые строки для собственной (пользовательской) пароизоляции (строки 18..20)
  const customVbSlots: [string, string, number, number, number, number, number, string][] = [
    ['Своя пароизоляция 1 (задайте параметры)', 'custom_1', 0.2, 5.0, 0.2, 4.0, 950, 'Редактируемый слот: измените название, δ, Rп, λ, s, ρ и выберите на «Ввод_и_Итоги»'],
    ['Своя пароизоляция 2 (задайте параметры)', 'custom_2', 1.0, 3.5, 0.17, 5.0, 1100, 'Редактируемый слот (обмазочная / битумная / своя мембрана)'],
    ['Своя пароизоляция 3 (задайте параметры)', 'custom_3', 2.0, 8.0, 0.17, 4.5, 1200, 'Редактируемый слот (рулонная / многослойная своя пароизоляция)'],
  ];

  const catalogVbNames = new Set(VAPOR_BARRIER_MATERIALS.map((m) => m.name));
  const ensureUniqueCustomVbName = (rawName: string, suffix: string): string =>
    catalogVbNames.has(rawName) ? `${rawName} (${suffix})` : rawName;

  let wallCustomSlotName: string | null = null;
  let roofCustomSlotName: string | null = null;
  let nextFreeCustomSlot = 0;

  if (calc.wall.vaporBarrier?.isCustom) {
    const wbVb = calc.wall.vaporBarrier;
    wallCustomSlotName = ensureUniqueCustomVbName(wbVb.name, 'изм. стена');
    customVbSlots[nextFreeCustomSlot] = [
      wallCustomSlotName,
      `custom_${nextFreeCustomSlot + 1}`,
      wbVb.thicknessMm,
      wbVb.R_p,
      wbVb.lambda ?? 0.2,
      wbVb.s ?? 4.0,
      wbVb.density ?? 950,
      'Задана пользователем для наружной стены (можно редактировать прямо в Excel)',
    ];
    nextFreeCustomSlot++;
  }
  if (calc.roof.vaporBarrier?.isCustom) {
    const rfVb = calc.roof.vaporBarrier;
    const candidateName = ensureUniqueCustomVbName(rfVb.name, 'изм. покр.');
    if (
      wallCustomSlotName &&
      calc.wall.vaporBarrier &&
      rfVb.name === calc.wall.vaporBarrier.name &&
      rfVb.thicknessMm === calc.wall.vaporBarrier.thicknessMm &&
      Math.abs(rfVb.R_p - calc.wall.vaporBarrier.R_p) < 1e-6
    ) {
      roofCustomSlotName = wallCustomSlotName;
    } else {
      roofCustomSlotName =
        candidateName === wallCustomSlotName ? `${candidateName} (покр.)` : candidateName;
      customVbSlots[nextFreeCustomSlot] = [
        roofCustomSlotName,
        `custom_${nextFreeCustomSlot + 1}`,
        rfVb.thicknessMm,
        rfVb.R_p,
        rfVb.lambda ?? 0.2,
        rfVb.s ?? 4.0,
        rfVb.density ?? 950,
        'Задана пользователем для покрытия (можно редактировать прямо в Excel)',
      ];
      nextFreeCustomSlot++;
    }
  }
  if (calc.basement.vaporBarrier?.isCustom && nextFreeCustomSlot < customVbSlots.length) {
    const bsVb = calc.basement.vaporBarrier;
    const baseName = ensureUniqueCustomVbName(bsVb.name, 'изм. ПТП');
    customVbSlots[nextFreeCustomSlot] = [
      baseName,
      `custom_${nextFreeCustomSlot + 1}`,
      bsVb.thicknessMm,
      bsVb.R_p,
      bsVb.lambda ?? 0.2,
      bsVb.s ?? 4.0,
      bsVb.density ?? 950,
      'Задана пользователем для перекрытия ПТП (можно редактировать прямо в Excel)',
    ];
  }

  customVbSlots.forEach((slotVals, idx) => {
    const rowIdx = VAPOR_BARRIER_MATERIALS.length + 2 + idx; // 18..20
    const r = wsRefVB.getRow(rowIdx);
    r.values = slotVals;
    r.eachCell((cell, colNum) => {
      if (colNum === 1 || (colNum >= 3 && colNum <= 7)) {
        styleInputCell(cell);
        if (colNum === 1) cell.alignment = { vertical: 'middle', horizontal: 'left' };
      } else {
        cell.border = THIN_BORDER;
        cell.font = { name: 'Calibri', size: 10, italic: colNum === 8 };
      }
    });
  });

  wsRefVB.columns = [
    { width: 48 }, { width: 22 }, { width: 12 }, { width: 20 },
    { width: 13 }, { width: 13 }, { width: 11 }, { width: 46 },
  ];
  const vbEndRow = VAPOR_BARRIER_MATERIALS.length + 1 + customVbSlots.length; // 20

  // --- Справ_Конструкции ---
  // Блок 1 (строки 2..31): Стены С1..С30
  styleTableHeader(wsRefConstr, 1, [
    'Шифр', 'Тип', 'Описание конструкции', 'Коэфф. n',
    'Слой1_Имя', 'Слой1_ID', 'Слой1_δ',
    'Слой2_Имя', 'Слой2_ID', 'Слой2_δ',
    'Слой3_Имя', 'Слой3_ID', 'Слой3_δ',
    'Слой4_Имя', 'Слой4_ID', 'Слой4_δ',
    'Слой5_Имя', 'Слой5_ID', 'Слой5_δ',
  ]);
  const wallList = Object.values(WALL_CONSTRUCTIONS);
  const wallStartRow = 2;
  wallList.forEach((w, i) => {
    const rowVals: (string | number)[] = [w.id, w.type, w.typeName, w.increasingFactor_n];
    const srcLayers =
      w.id === calc.cipher.wallCode && calc.cipher.overrides?.wallCustomLayers?.length
        ? calc.cipher.overrides.wallCustomLayers
        : w.layers;
    for (let s = 0; s < 5; s++) {
      const layer = srcLayers[s];
      if (layer) {
        const matId = 'materialId' in layer ? layer.materialId : undefined;
        const isIns = Boolean(layer.isInsulation || matId === 'insulation');
        rowVals.push(
          layer.name,
          isIns ? 'INSULATION' : (matId || 'cement_sand_mortar_1800'),
          isIns ? 0 : layer.thickness
        );
      } else {
        rowVals.push('', '', 0);
      }
    }
    const r = wsRefConstr.getRow(wallStartRow + i);
    r.values = rowVals;
    r.eachCell((cell) => {
      cell.border = THIN_BORDER;
      cell.font = { name: 'Calibri', size: 9 };
    });
  });
  const wallEndRow = wallStartRow + wallList.length - 1; // 31

  // Блок 2 (строки 35..64): Покрытия П1..П30
  const roofHeaderRow = wallEndRow + 3; // 34
  styleTableHeader(wsRefConstr, roofHeaderRow, [
    'Шифр', 'Тип', 'Описание покрытия', 'Коэфф. n', 'h_мм', 'd_мм', 'шаг_мм',
    'Внутр1_Имя', 'Внутр1_ID', 'Внутр1_δ',
    'Внутр2_Имя', 'Внутр2_ID', 'Внутр2_δ',
    'Нар1_Имя', 'Нар1_ID', 'Нар1_δ',
    'Нар2_Имя', 'Нар2_ID', 'Нар2_δ',
  ]);
  const roofList = Object.values(ROOF_CONSTRUCTIONS);
  const roofStartRow = roofHeaderRow + 1; // 35
  roofList.forEach((rf, i) => {
    const beforeSlab: typeof rf.layers = [];
    const afterIns: typeof rf.layers = [];
    let seenSlab = false;
    let seenIns = false;
    for (const l of rf.layers) {
      if (l.isInsulation) {
        seenIns = true;
        continue;
      }
      if (l.materialId === 'reinforced_concrete' || l.name.toLowerCase().includes('плита')) {
        seenSlab = true;
        continue;
      }
      if (!seenSlab && !seenIns) beforeSlab.push(l);
      else afterIns.push(l);
    }
    const vals: (string | number)[] = [
      rf.id, rf.type, rf.name, rf.increasingFactor_n,
      rf.slab.height, rf.slab.voidDiameter, rf.slab.spacing,
      beforeSlab[0]?.name || '', beforeSlab[0]?.materialId || '', beforeSlab[0]?.thickness || 0,
      beforeSlab[1]?.name || '', beforeSlab[1]?.materialId || '', beforeSlab[1]?.thickness || 0,
      afterIns[0]?.name || '', afterIns[0]?.materialId || '', afterIns[0]?.thickness || 0,
      afterIns[1]?.name || '', afterIns[1]?.materialId || '', afterIns[1]?.thickness || 0,
    ];
    const r = wsRefConstr.getRow(roofStartRow + i);
    r.values = vals;
    r.eachCell((cell) => {
      cell.border = THIN_BORDER;
      cell.font = { name: 'Calibri', size: 9 };
    });
  });
  const roofEndRow = roofStartRow + roofList.length - 1; // 64

  // Блок 3 (строки 68..87): Подполья ПТП1..ПТП20
  const baseHeaderRow = roofEndRow + 3; // 67
  styleTableHeader(wsRefConstr, baseHeaderRow, [
    'Шифр', 'Тип', 'Описание ПТП', 'R_норм',
    'Слой1_Имя', 'Слой1_ID', 'Слой1_δ',
    'Слой2_Имя', 'Слой2_ID', 'Слой2_δ',
    'Слой3_Имя', 'Слой3_ID', 'Слой3_δ',
    'Слой4_Имя', 'Слой4_ID', 'Слой4_δ',
    'Слой5_Имя', 'Слой5_ID', 'Слой5_δ',
  ]);
  const baseList = Object.values(BASEMENT_CONSTRUCTIONS);
  const baseStartRow = baseHeaderRow + 1; // 68
  baseList.forEach((b, i) => {
    const vals: (string | number)[] = [b.id, `вар. ${b.variantNum}`, b.name, 1.50];
    for (let s = 0; s < 5; s++) {
      const layer = b.layers[s];
      if (layer) {
        vals.push(
          layer.name,
          layer.isInsulation ? 'INSULATION' : (layer.materialId || 'cement_sand_mortar_1800'),
          layer.isInsulation ? 0 : layer.thickness
        );
      } else {
        vals.push('', '', 0);
      }
    }
    const r = wsRefConstr.getRow(baseStartRow + i);
    r.values = vals;
    r.eachCell((cell) => {
      cell.border = THIN_BORDER;
      cell.font = { name: 'Calibri', size: 9 };
    });
  });
  const baseEndRow = baseStartRow + baseList.length - 1; // 87

  // Блок 4 (строки 91..134): Окна О1..О44
  const winHeaderRow = baseEndRow + 3; // 90
  styleTableHeader(wsRefConstr, winHeaderRow, [
    'Шифр', 'Схема', 'Профильная система', 'Стеклопакет',
    'R_непр', 'R_св', 'H_мм', 'B_мм', 'b1_мм', 'b1_штрих_мм', 'b2_мм', 'b3_мм', 'b3_штрих_мм', 'b4_мм',
  ]);
  const winList = Object.values(WINDOW_VARIANTS);
  const winStartRow = winHeaderRow + 1; // 91
  winList.forEach((win, i) => {
    const r = wsRefConstr.getRow(winStartRow + i);
    r.values = [
      win.id, win.typeScheme, win.profileSystem, win.glazingType,
      win.R_neopr, win.R_sv, win.dim.H, win.dim.B,
      win.dim.b1, win.dim.b1_prime ?? win.dim.b1, win.dim.b2,
      win.dim.b3, win.dim.b3_prime, win.dim.b4,
    ];
    r.eachCell((cell) => {
      cell.border = THIN_BORDER;
      cell.font = { name: 'Calibri', size: 9 };
    });
  });
  const winEndRow = winStartRow + winList.length - 1; // 134

  wsRefConstr.columns = [
    { width: 9 }, { width: 7 }, { width: 42 }, { width: 10 },
    { width: 22 }, { width: 20 }, { width: 9 },
    { width: 22 }, { width: 20 }, { width: 9 },
    { width: 22 }, { width: 20 }, { width: 9 },
    { width: 22 }, { width: 20 }, { width: 9 },
    { width: 22 }, { width: 20 }, { width: 9 },
  ];

  // --- Справ_Таблица_Е1 (шаг 0,1 °C от -26,0 до +26,0 + хвосты -35..+40, строго по возрастанию) ---
  styleTableHeader(wsRefE1, 1, ['Температура t, °C', 'Давление насыщенного пара E(t), Па']);
  SATURATED_VAPOR_PRESSURE_TABLE.forEach((item, i) => {
    const r = wsRefE1.getRow(i + 2);
    r.values = [item.t, item.E];
    r.getCell(1).numFmt = '0.0';
    r.getCell(2).numFmt = '0.0';
    r.eachCell((cell) => {
      cell.border = THIN_BORDER;
      cell.font = { name: 'Calibri', size: 10 };
    });
  });
  wsRefE1.columns = [{ width: 20 }, { width: 34 }];
  const e1EndRow = SATURATED_VAPOR_PRESSURE_TABLE.length + 1;

  // =========================================================================
  // 2. ЛИСТ 1: «Ввод_и_Итоги»
  // =========================================================================
  styleTitleBanner(
    wsInput,
    'A1:G2',
    'КУРСОВАЯ РАБОТА ПО СТРОИТЕЛЬНОЙ ТЕПЛОФИЗИКЕ (БНТУ) — АВТОНОМНЫЙ КАЛЬКУЛЯТОР EXCEL',
    'Изменяйте желтые ячейки с выпадающими списками — все 16 листов, таблицы «В_отчет», «Формулы_расчета», графики Шибеко и AutoCAD пересчитываются автоматически'
  );

  wsInput.columns = [
    { width: 36 }, // A
    { width: 10 }, // B
    { width: 34 }, // C (Ввод / выпадающие списки)
    { width: 4 },  // D
    { width: 38 }, // E
    { width: 16 }, // F
    { width: 26 }, // G
  ];

  styleSectionRow(wsInput, 4, 3, '1. ИСХОДНЫЕ ДАННЫЕ ВАРИАНТА (ЖЕЛТЫЕ ЯЧЕЙКИ — ВЫПАДАЮЩИЕ СПИСКИ)');
  wsInput.mergeCells('E4:G4');
  const secRight = wsInput.getCell('E4');
  secRight.value = '2. КЛИМАТОЛОГИЯ СП 2.04.04-2026 И ПАРОИЗОЛЯЦИЯ (АВТОРАСЧЕТ)';
  secRight.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF0F172A' } };
  secRight.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.sectionBg } };
  secRight.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ['E4', 'F4', 'G4'].forEach((ref) => { wsInput.getCell(ref).border = HEADER_BORDER; });

  const currentBuildingCodeName =
    BUILDING_TYPES[calc.internalConditions.buildingTypeId]?.codeName || 'Административное';
  const opModeExcel =
    calc.internalConditions.operatingConditionMode === 'A'
      ? 'А'
      : calc.internalConditions.operatingConditionMode === 'B'
      ? 'Б'
      : 'Авто';

  const wallVbDefaultName = wallCustomSlotName
    ?? (calc.wall.vaporBarrier
      ? getVaporBarrierById(calc.wall.vaporBarrier.materialId).name
      : getVaporBarrierById('none').name);
  const wallVbDefaultThk = calc.wall.vaporBarrier ? calc.wall.vaporBarrier.thicknessMm : null;

  const roofVbDefaultName = roofCustomSlotName
    ?? (calc.roof.vaporBarrier
      ? getVaporBarrierById(calc.roof.vaporBarrier.materialId).name
      : getVaporBarrierById('none').name);
  const roofVbDefaultThk = calc.roof.vaporBarrier ? calc.roof.vaporBarrier.thicknessMm : null;

  const designTempModeExcel =
    calc.cipher.overrides?.designTemperatureMode === 't_coldest_day_098'
      ? 't_х.с (0.98)'
      : calc.cipher.overrides?.designTemperatureMode === 't_coldest_day_092'
      ? 't_х.с (0.92)'
      : calc.cipher.overrides?.designTemperatureMode === 't_coldest_3days'
      ? 't_х.3 (0.92)'
      : calc.cipher.overrides?.designTemperatureMode === 't_coldest_5days'
      ? 't_х.5 (0.92)'
      : 'Авто (табл. 6.3)';

  // Строки ввода 5..24 (сохраняем точные координаты C5:C23, добавляем C24 для режима t_н)
  const inputRows: [string, string, string | number | null, string | null, string?][] = [
    ['Тип здания (СН 2.04.02)', 'Тип', currentBuildingCodeName, `'Справ_ТипыЗданий'!$B$2:$B$${bTypesEndRow}`],
    ['Шифр города (Г1–Г129)', 'Город', calc.climate.id, `'Справ_Города'!$A$2:$A$${citiesEndRow}`],
    ['Количество этажей', 'N', calc.cipher.floorsCount, null, '0'],
    ['Конструкция наружной стены', 'Стена', calc.cipher.wallCode, `'Справ_Конструкции'!$A$${wallStartRow}:$A$${wallEndRow}`],
    ['Покрытие / чердачное перекрытие', 'Покр.', calc.cipher.roofCode, `'Справ_Конструкции'!$A$${roofStartRow}:$A$${roofEndRow}`],
    ['Перекрытие техподполья', 'ПТП', calc.cipher.basementCode, `'Справ_Конструкции'!$A$${baseStartRow}:$A$${baseEndRow}`],
    ['Вид утеплителя (У1–У50)', 'Утепл.', calc.cipher.insulationCode, `'Справ_Утеплители'!$A$2:$A$${insEndRow}`],
    ['Оконный блок (О1–О44)', 'Окно', calc.cipher.windowCode, `'Справ_Конструкции'!$A$${winStartRow}:$A$${winEndRow}`],
    ['Режим условий эксплуатации', 'А / Б', opModeExcel, '"Авто,А,Б"'],
    ['Тип местности (Прил. М для окон)', 'Местн.', calc.window.terrainType, '"A,B,C"'],
    ['Ручное t_в (пусто = авто по типу)', 't_в', calc.cipher.overrides?.t_indoor ?? null, null, '0.0'],
    ['Ручное φ_в (пусто = авто по типу)', 'φ_в', calc.cipher.overrides?.phi_indoor ?? null, null, '0'],
    ['Пароизоляция стены (материал)', 'ПИ ст.', wallVbDefaultName, `'Справ_Пароизоляция'!$A$2:$A$${vbEndRow}`],
    ['Пароизоляция стены: толщина, мм', 'δ_пи.с', wallVbDefaultThk, null, '0.00'],
    ['Пароизоляция покрытия (материал)', 'ПИ пк.', roofVbDefaultName, `'Справ_Пароизоляция'!$A$2:$A$${vbEndRow}`],
    ['Пароизоляция покрытия: толщина, мм', 'δ_пи.п', roofVbDefaultThk, null, '0.00'],
    ['Студент (ФИО)', 'ФИО', calc.cipher.studentName || 'Синькевич В. А.', null],
    ['Учебная группа', 'Группа', calc.cipher.groupName || '11004224', null],
    ['Преподаватель', 'Пров.', calc.cipher.reviewerName || 'доц. к.т.н. Крутилин А. Б.', null],
    ['Выбор зимней t_н (табл. 6.3 СП 2.04.01)', 't_н', designTempModeExcel, '"Авто (табл. 6.3),t_х.с (0.98),t_х.с (0.92),t_х.3 (0.92),t_х.5 (0.92)"'],
  ];

  inputRows.forEach(([label, sym, val, listFormula, numFmt], idx) => {
    const r = 5 + idx;
    wsInput.getRow(r).height = 21;
    wsInput.getCell(`A${r}`).value = label;
    styleLabelCell(wsInput.getCell(`A${r}`), idx < 10 || idx === 12 || idx === 14 || idx === 19);
    wsInput.getCell(`B${r}`).value = sym;
    styleLabelCell(wsInput.getCell(`B${r}`));
    wsInput.getCell(`B${r}`).alignment = { vertical: 'middle', horizontal: 'center' };
    const cCell = wsInput.getCell(`C${r}`);
    cCell.value = val;
    styleInputCell(cCell, numFmt);
    if (listFormula) {
      cCell.dataValidation = {
        type: 'list',
        allowBlank: false,
        formulae: [listFormula],
        showErrorMessage: true,
        errorTitle: 'Недопустимое значение',
        error: 'Выберите значение из выпадающего списка справочника.',
      };
    }
  });

  // Правая колонка (строки 5..24): Климатология + Расчет выбранной пароизоляции + t_х.3 и итоговые t_н
  const vbNameRng = `'Справ_Пароизоляция'!$A$2:$A$${vbEndRow}`;
  const vbThkRng = `'Справ_Пароизоляция'!$C$2:$C$${vbEndRow}`;
  const vbRpRng = `'Справ_Пароизоляция'!$D$2:$D$${vbEndRow}`;

  const climateFormulas: [string, string, string, string][] = [
    ['Населенный пункт', `INDEX('Справ_Города'!$B$2:$B$${citiesEndRow},MATCH($C$6,'Справ_Города'!$A$2:$A$${citiesEndRow},0))`, '@', 'Город РБ'],
    ['Область / Метеостанция', `INDEX('Справ_Города'!$C$2:$C$${citiesEndRow},MATCH($C$6,'Справ_Города'!$A$2:$A$${citiesEndRow},0))&" ("&INDEX('Справ_Города'!$D$2:$D$${citiesEndRow},MATCH($C$6,'Справ_Города'!$A$2:$A$${citiesEndRow},0))&")"`, '@', 'СП 2.04.04-2026'],
    ['Высота здания H = h_цок + N·H_эт + чердак + 0,7', "'Окна_Расчет'!$F$15", '0.00', 'м (рис. 6.4 Шибеко)'],
    ['Температура наиболее холодных суток (0.98)', `INDEX('Справ_Города'!$E$2:$E$${citiesEndRow},MATCH($C$6,'Справ_Города'!$A$2:$A$${citiesEndRow},0))`, '0.0', '°C (t_х.с 0.98)'],
    ['Температура наиболее холодных суток (0.92)', `INDEX('Справ_Города'!$F$2:$F$${citiesEndRow},MATCH($C$6,'Справ_Города'!$A$2:$A$${citiesEndRow},0))`, '0.0', '°C (t_х.с 0.92)'],
    ['Температура холодной пятидневки (0.98)', `INDEX('Справ_Города'!$G$2:$G$${citiesEndRow},MATCH($C$6,'Справ_Города'!$A$2:$A$${citiesEndRow},0))`, '0.0', '°C (t_х.5 0.98)'],
    ['Температура холодной пятидневки (0.92)', `INDEX('Справ_Города'!$H$2:$H$${citiesEndRow},MATCH($C$6,'Справ_Города'!$A$2:$A$${citiesEndRow},0))`, '0.0', '°C (t_х.5 0.92)'],
    ['Средняя скорость ветра за зиму v_ср', `INDEX('Справ_Города'!$I$2:$I$${citiesEndRow},MATCH($C$6,'Справ_Города'!$A$2:$A$${citiesEndRow},0))`, '0.0', 'м/с'],
    ['Средняя температура отопит. периода t_н.от', `INDEX('Справ_Города'!$J$2:$J$${citiesEndRow},MATCH($C$6,'Справ_Города'!$A$2:$A$${citiesEndRow},0))`, '0.0', '°C'],
    ['Продолжительность отопит. периода z_от', `INDEX('Справ_Города'!$K$2:$K$${citiesEndRow},MATCH($C$6,'Справ_Города'!$A$2:$A$${citiesEndRow},0))`, '0', 'сут'],
    ['Отн. влажность отопит. периода φ_н.от', `INDEX('Справ_Города'!$L$2:$L$${citiesEndRow},MATCH($C$6,'Справ_Города'!$A$2:$A$${citiesEndRow},0))`, '0', '%'],
    ['Насыщенное давление E_н.от (интерп. Е.1)', excelInterpE('F13', e1EndRow), '0.0', 'Па (интерполяция)'],
    ['Парциальное давление нар. воздуха e_н.от', '(F15/100)*F16', '0.00', 'Па'],
    ['Пароизоляция стены: расч. толщина δ_пи.с', `IF(INDEX(${vbThkRng},MATCH($C$17,${vbNameRng},0))=0,0,IF($C$18="",INDEX(${vbThkRng},MATCH($C$17,${vbNameRng},0)),$C$18))`, '0.00', 'мм (пусто = базовая)'],
    ['Пароизоляция стены: R_п.ст = Rп.баз·(δ/δбаз)', `IF(F18<=0,0,ROUND(INDEX(${vbRpRng},MATCH($C$17,${vbNameRng},0))*(F18/INDEX(${vbThkRng},MATCH($C$17,${vbNameRng},0))),3))`, '0.000', 'м²·ч·Па/мг'],
    ['Пароизоляция покрытия: расч. толщина δ_пи.п', `IF(INDEX(${vbThkRng},MATCH($C$19,${vbNameRng},0))=0,0,IF($C$20="",INDEX(${vbThkRng},MATCH($C$19,${vbNameRng},0)),$C$20))`, '0.00', 'мм (пусто = базовая)'],
    ['Пароизоляция покрытия: R_п.покр = Rп.баз·(δ/δбаз)', `IF(F20<=0,0,ROUND(INDEX(${vbRpRng},MATCH($C$19,${vbNameRng},0))*(F20/INDEX(${vbThkRng},MATCH($C$19,${vbNameRng},0))),3))`, '0.000', 'м²·ч·Па/мг'],
    ['Температура наиболее холодных 3 суток (0.92)', 'ROUND((F9+F11)/2,1)', '0.0', '°C (0.5·(t_х.с+t_х.5))'],
    ['Расчетная зимняя t_н стены (по D стены)', "'Стена_Расчет'!C18", '0.0', '°C (табл. 6.3 СП 2.04.01)'],
    ['Расчетная зимняя t_н покрытия (по D покр.)', "'Покрытие_Расчет'!C22", '0.0', '°C (табл. 6.3 СП 2.04.01)'],
  ];

  climateFormulas.forEach(([label, formula, fmt, unit], idx) => {
    const r = 5 + idx;
    wsInput.getCell(`E${r}`).value = label;
    styleLabelCell(wsInput.getCell(`E${r}`), idx === 14 || idx === 16 || idx >= 18);
    const fCell = wsInput.getCell(`F${r}`);
    fCell.value = { formula };
    styleFormulaCell(
      fCell,
      fmt,
      idx === 0 || idx === 6 || idx === 8 || idx === 14 || idx === 16 || idx >= 17,
      idx === 14 || idx === 16 || idx >= 18
    );
    wsInput.getCell(`G${r}`).value = unit;
    styleLabelCell(wsInput.getCell(`G${r}`));
  });

  // Секции 3 и 4 (строки 25..35): Внутренний микроклимат + Нормативы и Утеплитель
  styleSectionRow(wsInput, 25, 3, '3. ВНУТРЕННИЙ МИКРОКЛИМАТ И УСЛОВИЯ А/Б (СП 2.04.01)');
  wsInput.mergeCells('E25:G25');
  const secMatRight = wsInput.getCell('E25');
  secMatRight.value = '4. НОРМАТИВЫ ЗДАНИЯ И ВЫБРАННЫЙ УТЕПЛИТЕЛЬ';
  secMatRight.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF0F172A' } };
  secMatRight.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.sectionBg } };
  secMatRight.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ['E25', 'F25', 'G25'].forEach((ref) => { wsInput.getCell(ref).border = HEADER_BORDER; });

  const hasWallAlphaVOverride =
    calc.cipher.overrides?.alpha_v_wall !== undefined || calc.cipher.overrides?.alpha_v !== undefined;
  const hasWallAlphaNOverride =
    calc.cipher.overrides?.alpha_n_wall !== undefined ||
    calc.cipher.overrides?.alpha_n_ext !== undefined ||
    calc.cipher.overrides?.alpha_n !== undefined;

  const microRows: [string, string, string | number, string, boolean?][] = [
    ['Расчетная температура внутри t_в', 't_в, °C', `IF($C$15="",INDEX('Справ_ТипыЗданий'!$D$2:$D$${bTypesEndRow},MATCH($C$5,'Справ_ТипыЗданий'!$B$2:$B$${bTypesEndRow},0)),$C$15)`, '0.0'],
    ['Расчетная влажность внутри φ_в', 'φ_в, %', `IF($C$16="",INDEX('Справ_ТипыЗданий'!$E$2:$E$${bTypesEndRow},MATCH($C$5,'Справ_ТипыЗданий'!$B$2:$B$${bTypesEndRow},0)),$C$16)`, '0.0'],
    ['Давление насыщенного пара E_в по t_в (интерп. Е.1)', 'E_в, Па', excelInterpE('C26', e1EndRow), '0.0'],
    ['Парциальное давление e_в = (φ_в/100)·E_в', 'e_в, Па', '(C27/100)*C28', '0.00'],
    ['Температура точки росы t_р (интерп. Е.1)', 't_р, °C', excelInterpDewPoint('C29', e1EndRow), '0.00'],
    [
      'Влажностный режим (табл. 5.1)',
      'Режим',
      'IF(C26<=12,IF(C27<=60,"Сухой",IF(C27<=75,"Нормальный","Влажный")),IF(C26<=24,IF(C27<=50,"Сухой",IF(C27<=60,"Нормальный",IF(C27<=75,"Влажный","Мокрый"))),IF(C27<=40,"Сухой",IF(C27<=50,"Нормальный",IF(C27<=60,"Влажный","Мокрый")))))',
      '@',
    ],
    ['Зона влажности (Республика Беларусь)', 'Зона', '"Зона 2 (Нормальная)"', '@'],
    ['Условия эксплуатации (табл. 5.2)', 'А / Б', 'IF($C$13="Авто",IF(C31="Сухой","А","Б"),$C$13)', '@'],
    [
      'Коэффициент теплоотдачи внутри α_в',
      'α_в',
      hasWallAlphaVOverride
        ? calc.wall.alpha_v
        : `INDEX('Справ_ТипыЗданий'!$F$2:$F$${bTypesEndRow},MATCH($C$5,'Справ_ТипыЗданий'!$B$2:$B$${bTypesEndRow},0))`,
      '0.0',
      hasWallAlphaVOverride,
    ],
    ['Коэффициент теплоотдачи снаружи α_н', 'α_н', calc.wall.alpha_n, '0.0', true],
  ];

  microRows.forEach(([label, sym, formulaOrVal, fmt, isInputVal], idx) => {
    const r = 26 + idx;
    wsInput.getRow(r).height = 20;
    wsInput.getCell(`A${r}`).value = label;
    styleLabelCell(wsInput.getCell(`A${r}`), idx === 2 || idx === 3 || idx === 4 || idx === 7);
    wsInput.getCell(`B${r}`).value = sym;
    styleLabelCell(wsInput.getCell(`B${r}`));
    wsInput.getCell(`B${r}`).alignment = { vertical: 'middle', horizontal: 'center' };
    const cCell = wsInput.getCell(`C${r}`);
    if (typeof formulaOrVal === 'number' || isInputVal) {
      cCell.value = typeof formulaOrVal === 'number' ? formulaOrVal : Number(formulaOrVal);
      styleInputCell(cCell, fmt);
    } else {
      cCell.value = { formula: formulaOrVal };
      styleFormulaCell(cCell, fmt, idx === 2 || idx === 3 || idx === 4 || idx === 7, idx === 2 || idx === 7);
    }
  });
  void hasWallAlphaNOverride;

  const normInsRows: [string, string, string, string][] = [
    ['Нормативное R_т.норм наружной стены', `INDEX('Справ_ТипыЗданий'!$J$2:$J$${bTypesEndRow},MATCH($C$5,'Справ_ТипыЗданий'!$B$2:$B$${bTypesEndRow},0))`, '0.00', 'м²·°C/Вт'],
    ['Нормативное R_т.норм покрытия/чердака', `INDEX('Справ_ТипыЗданий'!$K$2:$K$${bTypesEndRow},MATCH($C$5,'Справ_ТипыЗданий'!$B$2:$B$${bTypesEndRow},0))`, '0.00', 'м²·°C/Вт'],
    ['Нормативное R_т.норм перекрытия ПТП', `INDEX('Справ_ТипыЗданий'!$L$2:$L$${bTypesEndRow},MATCH($C$5,'Справ_ТипыЗданий'!$B$2:$B$${bTypesEndRow},0))`, '0.00', 'м²·°C/Вт'],
    ['Допустимый Δt_в.норм стены', `INDEX('Справ_ТипыЗданий'!$G$2:$G$${bTypesEndRow},MATCH($C$5,'Справ_ТипыЗданий'!$B$2:$B$${bTypesEndRow},0))`, '0.0', '°C (стена)'],
    ['Допустимый Δt_в.норм покрытия', `INDEX('Справ_ТипыЗданий'!$H$2:$H$${bTypesEndRow},MATCH($C$5,'Справ_ТипыЗданий'!$B$2:$B$${bTypesEndRow},0))`, '0.0', '°C (покрытие)'],
    ['Утеплитель (наименование)', `INDEX('Справ_Утеплители'!$B$2:$B$${insEndRow},MATCH($C$11,'Справ_Утеплители'!$A$2:$A$${insEndRow},0))`, '@', 'У1–У50'],
    ['Плотность утеплителя ρ', `INDEX('Справ_Утеплители'!$C$2:$C$${insEndRow},MATCH($C$11,'Справ_Утеплители'!$A$2:$A$${insEndRow},0))`, '0', 'кг/м³'],
    ['Расчетная λ утеплителя (по А или Б)', `IF($C$33="А",INDEX('Справ_Утеплители'!$E$2:$E$${insEndRow},MATCH($C$11,'Справ_Утеплители'!$A$2:$A$${insEndRow},0)),INDEX('Справ_Утеплители'!$F$2:$F$${insEndRow},MATCH($C$11,'Справ_Утеплители'!$A$2:$A$${insEndRow},0)))`, '0.0000', 'Вт/(м·°C)'],
    ['Коэффициент теплоусвоения s утеплителя', `IF($C$33="А",INDEX('Справ_Утеплители'!$G$2:$G$${insEndRow},MATCH($C$11,'Справ_Утеплители'!$A$2:$A$${insEndRow},0)),INDEX('Справ_Утеплители'!$H$2:$H$${insEndRow},MATCH($C$11,'Справ_Утеплители'!$A$2:$A$${insEndRow},0)))`, '0.000', 'Вт/(м²·°C)'],
    ['Паропроницаемость утеплителя μ', `INDEX('Справ_Утеплители'!$I$2:$I$${insEndRow},MATCH($C$11,'Справ_Утеплители'!$A$2:$A$${insEndRow},0))`, '0.0000', 'мг/(м·ч·Па)'],
  ];

  normInsRows.forEach(([label, formula, fmt, unit], idx) => {
    const r = 26 + idx;
    wsInput.getCell(`E${r}`).value = label;
    styleLabelCell(wsInput.getCell(`E${r}`), idx === 7);
    const fCell = wsInput.getCell(`F${r}`);
    fCell.value = { formula };
    styleFormulaCell(fCell, fmt, idx === 7, idx === 7);
    wsInput.getCell(`G${r}`).value = unit;
    styleLabelCell(wsInput.getCell(`G${r}`));
  });

  // Секция 5: Сводная таблица результатов (4 раздела — БЕЗ дверей!)
  styleSectionRow(wsInput, 37, 7, '5. СВОДНАЯ ТАБЛИЦА РЕЗУЛЬТАТОВ РАСЧЕТА (АВТОМАТИЧЕСКАЯ ПРОВЕРКА НОРМАТИВОВ)');
  styleTableHeader(wsInput, 38, [
    'Конструкция / Раздел', 'Шифр', 'Толщина утепл., мм', 'R_факт', 'R_треб', 'τ_в / Класс', 'Статус соответствия',
  ]);

  const summaryRows: [string, string, string, string, string, string, string][] = [
    [
      'Наружная стена (лист «Стена_Расчет»)',
      '$C$8',
      "'Стена_Расчет'!C15*1000",
      "'Стена_Расчет'!C16",
      "'Стена_Расчет'!C13",
      "'Стена_Расчет'!C20",
      "'Стена_Расчет'!C22",
    ],
    [
      'Покрытие / чердак (лист «Покрытие_Расчет»)',
      '$C$9',
      "'Покрытие_Расчет'!C18*1000",
      "'Покрытие_Расчет'!C19",
      "'Покрытие_Расчет'!C16",
      "'Покрытие_Расчет'!C23",
      "'Покрытие_Расчет'!C26",
    ],
    [
      'Перекрытие техподполья (лист «Подполье_ПТП»)',
      '$C$10',
      "'Подполье_ПТП'!C15*1000",
      "'Подполье_ПТП'!C16",
      "'Подполье_ПТП'!C13",
      "'Подполье_ПТП'!C22",
      "'Подполье_ПТП'!C25",
    ],
    [
      'Оконный блок (лист «Окна_Расчет»)',
      '$C$12',
      '"—"',
      "'Окна_Расчет'!C14",
      "'Окна_Расчет'!C15",
      "'Окна_Расчет'!F87",
      "'Окна_Расчет'!C16",
    ],
  ];

  summaryRows.forEach((rowF, idx) => {
    const r = 39 + idx;
    wsInput.getRow(r).height = 22;
    wsInput.getCell(`A${r}`).value = rowF[0];
    styleLabelCell(wsInput.getCell(`A${r}`), true);
    wsInput.getCell(`B${r}`).value = { formula: rowF[1] };
    styleFormulaCell(wsInput.getCell(`B${r}`), '@', true);
    wsInput.getCell(`C${r}`).value = { formula: rowF[2] };
    styleFormulaCell(wsInput.getCell(`C${r}`), idx < 3 ? '0' : '@', true);
    wsInput.getCell(`D${r}`).value = { formula: rowF[3] };
    styleFormulaCell(wsInput.getCell(`D${r}`), '0.00', true, true);
    wsInput.getCell(`E${r}`).value = { formula: rowF[4] };
    styleFormulaCell(wsInput.getCell(`E${r}`), '0.00');
    wsInput.getCell(`F${r}`).value = { formula: rowF[5] };
    styleFormulaCell(wsInput.getCell(`F${r}`), idx < 3 ? '0.00' : '@');
    wsInput.getCell(`G${r}`).value = { formula: rowF[6] };
    styleFormulaCell(wsInput.getCell(`G${r}`), '@', true);
    wsInput.getCell(`G${r}`).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.okFill } };
    wsInput.getCell(`G${r}`).font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLORS.okFont } };
  });

  // Секция 6 (строки 44..47): Расположение пароизоляции по нормам СП 2.04.01-2020 п. 10.6 и своя пароизоляция
  styleSectionRow(wsInput, 44, 7, '6. РАСПОЛОЖЕНИЕ ПАРОИЗОЛЯЦИИ (СП 2.04.01-2020 П. 10.6) И ДОБАВЛЕНИЕ СВОЕЙ ПАРОИЗОЛЯЦИИ');

  const wallVbPlaceDefault = getWallPlacementOption(
    calc.wall.vaporBarrier?.placement as WallVaporBarrierPlacement | undefined
  ).excelLabel;
  const roofVbPlaceDefault = getRoofPlacementOption(
    calc.roof.vaporBarrier?.placement as RoofVaporBarrierPlacement | undefined
  ).excelLabel;
  const wallPlaceListFormula = `"${WALL_VB_PLACEMENTS.map((p) => p.excelLabel).join(',')}"`;
  const roofPlaceListFormula = `"${ROOF_VB_PLACEMENTS.map((p) => p.excelLabel).join(',')}"`;

  wsInput.getRow(45).height = 22;
  wsInput.getCell('A45').value = 'Расположение пароизоляции в стене';
  styleLabelCell(wsInput.getCell('A45'), true);
  wsInput.getCell('B45').value = 'Поз. ст.';
  styleLabelCell(wsInput.getCell('B45'));
  wsInput.getCell('B45').alignment = { vertical: 'middle', horizontal: 'center' };
  wsInput.getCell('C45').value = wallVbPlaceDefault;
  styleInputCell(wsInput.getCell('C45'));
  wsInput.getCell('C45').dataValidation = {
    type: 'list',
    allowBlank: false,
    formulae: [wallPlaceListFormula],
    showErrorMessage: true,
    errorTitle: 'Недопустимая позиция',
    error: 'Выберите расположение пароизоляции стены из списка.',
  };
  wsInput.mergeCells('E45:G45');
  wsInput.getCell('E45').value = {
    formula: 'IF(C45="Перед утеплителем (по нормам СП 2.04.01)","✓ По нормам СП 2.04.01-2020 п. 10.6 (с теплой стороны утеплителя)","⚠ Нестандартная позиция — проверьте влажностный режим на «Стена_Расчет»")',
  };
  styleFormulaCell(wsInput.getCell('E45'), '@', true);
  wsInput.getCell('E45').alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

  wsInput.getRow(46).height = 22;
  wsInput.getCell('A46').value = 'Расположение пароизоляции в покрытии';
  styleLabelCell(wsInput.getCell('A46'), true);
  wsInput.getCell('B46').value = 'Поз. пк.';
  styleLabelCell(wsInput.getCell('B46'));
  wsInput.getCell('B46').alignment = { vertical: 'middle', horizontal: 'center' };
  wsInput.getCell('C46').value = roofVbPlaceDefault;
  styleInputCell(wsInput.getCell('C46'));
  wsInput.getCell('C46').dataValidation = {
    type: 'list',
    allowBlank: false,
    formulae: [roofPlaceListFormula],
    showErrorMessage: true,
    errorTitle: 'Недопустимая позиция',
    error: 'Выберите расположение пароизоляции покрытия из списка.',
  };
  wsInput.mergeCells('E46:G46');
  wsInput.getCell('E46').value = {
    formula: 'IF(C46="Перед утеплителем (по нормам СП 2.04.01)","✓ По нормам СП 2.04.01-2020 п. 10.6 (поверх ж/б плиты перед утеплителем)",IF(C46="После утеплителя (ошибочное расположение)","✗ ОШИБКА! Пароизоляция за утеплителем запирает влагу в толще утеплителя!","⚠ Нестандартная позиция — проверьте конденсацию на «Покрытие_Расчет»"))',
  };
  styleFormulaCell(wsInput.getCell('E46'), '@', true);
  wsInput.getCell('E46').alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

  const tempRoundDefaultExcel = calc.internalConditions.roundTemperaturesToOneDecimal ? 'Да' : 'Нет';
  const airGapModeDefaultExcel =
    calc.roof.hollowCore.airGapMuMode === 'sp_zero' ? 'R_п.возд = 0 (СП)' : 'μ_возд = 1 (δ/1)';

  wsInput.getRow(47).height = 22;
  wsInput.getCell('A47').value = 'Округление температур t_x до 0,1 °C (пересчёт E_x)';
  styleLabelCell(wsInput.getCell('A47'), true);
  wsInput.getCell('B47').value = 'Окр. t';
  styleLabelCell(wsInput.getCell('B47'));
  wsInput.getCell('B47').alignment = { vertical: 'middle', horizontal: 'center' };
  wsInput.getCell('C47').value = tempRoundDefaultExcel;
  styleInputCell(wsInput.getCell('C47'));
  wsInput.getCell('C47').dataValidation = {
    type: 'list',
    allowBlank: false,
    formulae: ['"Да,Нет"'],
    showErrorMessage: true,
    errorTitle: 'Недопустимое значение',
    error: 'Выберите Да (округление до 0,1 °C с пересчетом E) или Нет (точность 0,01 °C).',
  };
  wsInput.mergeCells('E47:G47');
  wsInput.getCell('E47').value = {
    formula: 'IF(C47="Да","✓ Вкл: t_x округляется до 0,1 °C, давление насыщения E(t_x) пересчитывается от округленных t_x","Выкл: t_x вычисляется с точностью 0,01 °C")',
  };
  styleFormulaCell(wsInput.getCell('E47'), '@', true);
  wsInput.getCell('E47').alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

  wsInput.getRow(48).height = 22;
  wsInput.getCell('A48').value = 'Паропроницание возд. прослойки плиты покрытия';
  styleLabelCell(wsInput.getCell('A48'), true);
  wsInput.getCell('B48').value = 'μ_возд';
  styleLabelCell(wsInput.getCell('B48'));
  wsInput.getCell('B48').alignment = { vertical: 'middle', horizontal: 'center' };
  wsInput.getCell('C48').value = airGapModeDefaultExcel;
  styleInputCell(wsInput.getCell('C48'));
  wsInput.getCell('C48').dataValidation = {
    type: 'list',
    allowBlank: false,
    formulae: ['"μ_возд = 1 (δ/1),R_п.возд = 0 (СП)"'],
    showErrorMessage: true,
    errorTitle: 'Недопустимый режим',
    error: 'Выберите режим учета воздушной прослойки в R_п покрытия.',
  };
  wsInput.mergeCells('E48:G48');
  wsInput.getCell('E48').value = {
    formula: 'IF(C48="μ_возд = 1 (δ/1)","✓ Основной вариант: R_п.возд = d / 1 (как в примере расчета)","По СП 2.04.01-2020 п. 10.5: R_п.возд = 0")',
  };
  styleFormulaCell(wsInput.getCell('E48'), '@', true);
  wsInput.getCell('E48').alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

  wsInput.mergeCells('A49:G49');
  wsInput.getRow(49).height = 28;
  wsInput.getCell('A49').value =
    'СВОЯ ПАРОИЗОЛЯЦИЯ: Чтобы задать собственный материал, перейдите на лист «Справ_Пароизоляция» (желтые строки 18–20), введите наименование, базовую толщину δ (мм), R_п, λ, s, ρ и выберите его в выпадающем списке C17 (стена) или C19 (покрытие). При включении пароизоляции в таблицах t/E/e и на листе «В_отчет» автоматически появляется отдельный слой пароизоляции!';
  wsInput.getCell('A49').font = { name: 'Calibri', size: 9, bold: true, color: { argb: COLORS.vbFont } };
  wsInput.getCell('A49').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.vbFill } };
  wsInput.getCell('A49').alignment = { vertical: 'middle', horizontal: 'left', wrapText: true, indent: 1 };
  for (let c = 1; c <= 7; c++) wsInput.getCell(49, c).border = THIN_BORDER;

  // Строки 50–51: Отдельные условия эксплуатации перекрытия ПТП (СП 2.04.01-2020 табл. 5.2 + Примечание)
  const basementOpModeExcel =
    calc.internalConditions.basementOperatingConditionMode === 'A'
      ? 'А'
      : calc.internalConditions.basementOperatingConditionMode === 'B'
      ? 'Б'
      : 'Авто';

  wsInput.getRow(50).height = 22;
  wsInput.getCell('A50').value = 'Режим условий эксплуатации ПТП (табл. 5.2 Прим.)';
  styleLabelCell(wsInput.getCell('A50'), true);
  wsInput.getCell('B50').value = 'А/Б ПТП';
  styleLabelCell(wsInput.getCell('B50'));
  wsInput.getCell('B50').alignment = { vertical: 'middle', horizontal: 'center' };
  wsInput.getCell('C50').value = basementOpModeExcel;
  styleInputCell(wsInput.getCell('C50'));
  wsInput.getCell('C50').dataValidation = {
    type: 'list',
    allowBlank: false,
    formulae: ['"Авто,А,Б"'],
    showErrorMessage: true,
    errorTitle: 'Недопустимый режим ПТП',
    error: 'Выберите Авто (А для Сухой/Нормальный), А или Б.',
  };
  wsInput.getCell('E50').value = 'Расчетная λ утеплителя ПТП (по А/Б ПТП)';
  styleLabelCell(wsInput.getCell('E50'), true);
  const f50Cell = wsInput.getCell('F50');
  if (calc.cipher.overrides?.basementInsulationConductivity !== undefined) {
    f50Cell.value = calc.cipher.overrides.basementInsulationConductivity;
    styleInputCell(f50Cell, '0.0000');
  } else {
    f50Cell.value = {
      formula: `IF($C$51="А",INDEX('Справ_Утеплители'!$E$2:$E$${insEndRow},MATCH($C$11,'Справ_Утеплители'!$A$2:$A$${insEndRow},0)),INDEX('Справ_Утеплители'!$F$2:$F$${insEndRow},MATCH($C$11,'Справ_Утеплители'!$A$2:$A$${insEndRow},0)))`,
    };
    styleFormulaCell(f50Cell, '0.0000', true, true);
  }
  wsInput.getCell('G50').value = 'Вт/(м·°C)';
  styleLabelCell(wsInput.getCell('G50'));

  wsInput.getRow(51).height = 22;
  wsInput.getCell('A51').value = 'Условия эксплуатации ПТП (табл. 5.2 Прим.)';
  styleLabelCell(wsInput.getCell('A51'), true);
  wsInput.getCell('B51').value = 'Усл. ПТП';
  styleLabelCell(wsInput.getCell('B51'));
  wsInput.getCell('B51').alignment = { vertical: 'middle', horizontal: 'center' };
  wsInput.getCell('C51').value = {
    formula: 'IF($C$50="Авто",IF(OR($C$31="Сухой",$C$31="Нормальный"),"А","Б"),$C$50)',
  };
  styleFormulaCell(wsInput.getCell('C51'), '@', true, true);
  wsInput.getCell('E51').value = 'Коэффициент теплоусвоения s утеплителя ПТП';
  styleLabelCell(wsInput.getCell('E51'));
  wsInput.getCell('F51').value = {
    formula: `IF($C$51="А",INDEX('Справ_Утеплители'!$G$2:$G$${insEndRow},MATCH($C$11,'Справ_Утеплители'!$A$2:$A$${insEndRow},0)),INDEX('Справ_Утеплители'!$H$2:$H$${insEndRow},MATCH($C$11,'Справ_Утеплители'!$A$2:$A$${insEndRow},0)))`,
  };
  styleFormulaCell(wsInput.getCell('F51'), '0.000');
  wsInput.getCell('G51').value = 'Вт/(м²·°C)';
  styleLabelCell(wsInput.getCell('G51'));

  // =========================================================================
  // 3. ЛИСТ 2: «Стена_Расчет» (выбранный шифр С1–С30 + пароизоляция + интерп. Е.1)
  // =========================================================================
  styleTitleBanner(
    wsWallMain,
    'A1:K2',
    'РАСЧЕТ НАРУЖНОЙ СТЕНЫ (АВТОМАТИЧЕСКИ ПО ВЫБРАННОМУ ШИФРУ С1–С30)',
    'Все формулы связаны с листом «Ввод_и_Итоги». Поддержка выбора пароизоляции (материал и толщина), линейная интерполяция E(t) по табл. Е.1 и точка в середине утеплителя.'
  );
  wsWallMain.columns = [
    { width: 6 }, { width: 36 }, { width: 15 }, { width: 11 },
    { width: 11 }, { width: 11 }, { width: 11 }, { width: 10 },
    { width: 11 }, { width: 11 }, { width: 18 },
  ];

  styleSectionRow(wsWallMain, 4, 11, '1. ВЫБРАННАЯ КОНСТРУКЦИЯ СТЕНЫ И СОСТАВ СЛОЕВ (ВКЛЮЧАЯ ПАРОИЗОЛЯЦИЮ)');
  wsWallMain.mergeCells('A5:B5');
  wsWallMain.getCell('A5').value = 'Шифр наружной стены:';
  styleLabelCell(wsWallMain.getCell('A5'), true);
  wsWallMain.getCell('C5').value = { formula: "'Ввод_и_Итоги'!$C$8" };
  styleFormulaCell(wsWallMain.getCell('C5'), '@', true, true);
  wsWallMain.mergeCells('D5:H5');
  wsWallMain.getCell('D5').value = {
    formula: `INDEX('Справ_Конструкции'!$C$${wallStartRow}:$C$${wallEndRow},MATCH($C$5,'Справ_Конструкции'!$A$${wallStartRow}:$A$${wallEndRow},0))`,
  };
  styleFormulaCell(wsWallMain.getCell('D5'), '@', true);
  wsWallMain.getCell('D5').alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  wsWallMain.getCell('I5').value = 'Коэфф. n:';
  styleLabelCell(wsWallMain.getCell('I5'), true);
  wsWallMain.getCell('J5').value = {
    formula: `INDEX('Справ_Конструкции'!$D$${wallStartRow}:$D$${wallEndRow},MATCH($C$5,'Справ_Конструкции'!$A$${wallStartRow}:$A$${wallEndRow},0))`,
  };
  styleFormulaCell(wsWallMain.getCell('J5'), '0.00', true, true);
  wsWallMain.getCell('K5').value = { formula: '"Условия "&\'Ввод_и_Итоги\'!$C$33' };
  styleFormulaCell(wsWallMain.getCell('K5'), '@', true);

  styleTableHeader(wsWallMain, 6, [
    '№', 'Наименование слоя (изнутри → наружу)', 'Код мат.', 'δ, м',
    'λ, Вт/(м·°C)', 'R_i, м²·°C/Вт', 's_i, Вт/(м²·°C)', 'D_i = R·s',
    'μ, мг/(м·ч·Па)', 'R_п.i', 'Тип слоя',
  ]);

  const layerColTriplets: [string, string, string][] = [
    ['E', 'F', 'G'],
    ['H', 'I', 'J'],
    ['K', 'L', 'M'],
    ['N', 'O', 'P'],
    ['Q', 'R', 'S'],
  ];

  // Строки 7..11 — 5 слоев конструкции стены из справочника
  for (let s = 0; s < 5; s++) {
    const r = 7 + s;
    const [cName, cMat, cThk] = layerColTriplets[s];
    wsWallMain.getRow(r).height = 20;
    wsWallMain.getCell(`A${r}`).value = s + 1;
    styleFormulaCell(wsWallMain.getCell(`A${r}`), '0');

    const nameF = `INDEX('Справ_Конструкции'!$${cName}$${wallStartRow}:$${cName}$${wallEndRow},MATCH($C$5,'Справ_Конструкции'!$A$${wallStartRow}:$A$${wallEndRow},0))`;
    const matF = `INDEX('Справ_Конструкции'!$${cMat}$${wallStartRow}:$${cMat}$${wallEndRow},MATCH($C$5,'Справ_Конструкции'!$A$${wallStartRow}:$A$${wallEndRow},0))`;
    const thkF = `INDEX('Справ_Конструкции'!$${cThk}$${wallStartRow}:$${cThk}$${wallEndRow},MATCH($C$5,'Справ_Конструкции'!$A$${wallStartRow}:$A$${wallEndRow},0))`;

    wsWallMain.getCell(`B${r}`).value = {
      formula: `IF(${matF}="INSULATION","Утеплитель "&'Ввод_и_Итоги'!$C$11&" ("&'Ввод_и_Итоги'!$F$31&")",${nameF})`,
    };
    styleLabelCell(wsWallMain.getCell(`B${r}`));
    wsWallMain.getCell(`C${r}`).value = { formula: matF };
    styleFormulaCell(wsWallMain.getCell(`C${r}`), '@');
    // δ берется из $C$15 (принятая толщина утеплителя)
    wsWallMain.getCell(`D${r}`).value = { formula: `IF(C${r}="",0,IF(C${r}="INSULATION",$C$15,${thkF}))` };
    styleFormulaCell(wsWallMain.getCell(`D${r}`), '0.000');
    wsWallMain.getCell(`E${r}`).value = {
      formula: `IF(C${r}="",0,IF(C${r}="INSULATION",'Ввод_и_Итоги'!$F$33,IF('Ввод_и_Итоги'!$C$33="А",INDEX('Справ_Материалы'!$E$2:$E$${matEndRow},MATCH(C${r},'Справ_Материалы'!$A$2:$A$${matEndRow},0)),INDEX('Справ_Материалы'!$F$2:$F$${matEndRow},MATCH(C${r},'Справ_Материалы'!$A$2:$A$${matEndRow},0)))))`,
    };
    styleFormulaCell(wsWallMain.getCell(`E${r}`), '0.0000');
    wsWallMain.getCell(`F${r}`).value = { formula: `IF(E${r}>0,D${r}/E${r},0)` };
    styleFormulaCell(wsWallMain.getCell(`F${r}`), '0.0000');
    wsWallMain.getCell(`G${r}`).value = {
      formula: `IF(C${r}="",0,IF(C${r}="INSULATION",'Ввод_и_Итоги'!$F$34,IF('Ввод_и_Итоги'!$C$33="А",INDEX('Справ_Материалы'!$G$2:$G$${matEndRow},MATCH(C${r},'Справ_Материалы'!$A$2:$A$${matEndRow},0)),INDEX('Справ_Материалы'!$H$2:$H$${matEndRow},MATCH(C${r},'Справ_Материалы'!$A$2:$A$${matEndRow},0)))))`,
    };
    styleFormulaCell(wsWallMain.getCell(`G${r}`), '0.00');
    wsWallMain.getCell(`H${r}`).value = { formula: `ROUND(F${r}*G${r},3)` };
    styleFormulaCell(wsWallMain.getCell(`H${r}`), '0.000');
    wsWallMain.getCell(`I${r}`).value = {
      formula: `IF(C${r}="",0,IF(C${r}="INSULATION",'Ввод_и_Итоги'!$F$35,INDEX('Справ_Материалы'!$I$2:$I$${matEndRow},MATCH(C${r},'Справ_Материалы'!$A$2:$A$${matEndRow},0))))`,
    };
    styleFormulaCell(wsWallMain.getCell(`I${r}`), '0.0000');
    wsWallMain.getCell(`J${r}`).value = { formula: `IF(I${r}>0,D${r}/I${r},0)` };
    styleFormulaCell(wsWallMain.getCell(`J${r}`), '0.000');
    wsWallMain.getCell(`K${r}`).value = {
      formula: `IF(C${r}="","—",IF(C${r}="INSULATION","УТЕПЛИТЕЛЬ","Конструктивный"))`,
    };
    styleFormulaCell(wsWallMain.getCell(`K${r}`), '@');
  }

  // Строка 12: Выбираемый слой пароизоляции стены (перед утеплителем с теплой стороны)
  wsWallMain.getRow(12).height = 20;
  wsWallMain.getCell('A12').value = 'ПИ';
  styleFormulaCell(wsWallMain.getCell('A12'), '@', true);
  wsWallMain.getCell('B12').value = { formula: `"Пароизоляция: "&'Ввод_и_Итоги'!$C$17` };
  styleLabelCell(wsWallMain.getCell('B12'), true);
  wsWallMain.getCell('C12').value = {
    formula: `INDEX('Справ_Пароизоляция'!$B$2:$B$${vbEndRow},MATCH('Ввод_и_Итоги'!$C$17,'Справ_Пароизоляция'!$A$2:$A$${vbEndRow},0))`,
  };
  styleFormulaCell(wsWallMain.getCell('C12'), '@');
  wsWallMain.getCell('D12').value = { formula: `'Ввод_и_Итоги'!$F$18/1000` };
  styleFormulaCell(wsWallMain.getCell('D12'), '0.0000');
  wsWallMain.getCell('E12').value = {
    formula: `INDEX('Справ_Пароизоляция'!$E$2:$E$${vbEndRow},MATCH('Ввод_и_Итоги'!$C$17,'Справ_Пароизоляция'!$A$2:$A$${vbEndRow},0))`,
  };
  styleFormulaCell(wsWallMain.getCell('E12'), '0.00');
  wsWallMain.getCell('F12').value = { formula: `IF(D12>0,D12/E12,0)` };
  styleFormulaCell(wsWallMain.getCell('F12'), '0.0000');
  wsWallMain.getCell('G12').value = {
    formula: `INDEX('Справ_Пароизоляция'!$F$2:$F$${vbEndRow},MATCH('Ввод_и_Итоги'!$C$17,'Справ_Пароизоляция'!$A$2:$A$${vbEndRow},0))`,
  };
  styleFormulaCell(wsWallMain.getCell('G12'), '0.0');
  wsWallMain.getCell('H12').value = { formula: `ROUND(F12*G12,3)` };
  styleFormulaCell(wsWallMain.getCell('H12'), '0.000');
  wsWallMain.getCell('I12').value = { formula: `IF(J12>0,D12/J12,0)` };
  styleFormulaCell(wsWallMain.getCell('I12'), '0.00000');
  wsWallMain.getCell('J12').value = { formula: `'Ввод_и_Итоги'!$F$19` };
  styleFormulaCell(wsWallMain.getCell('J12'), '0.000', true, true);
  wsWallMain.getCell('K12').value = { formula: `IF(J12>0,"ПАРОИЗОЛЯЦИЯ","Не установлена")` };
  styleFormulaCell(wsWallMain.getCell('K12'), '@', true);

  // Ациклическая формула R_без_ут
  const wallNonInsRTerms = layerColTriplets
    .map(([, , cThk], s) => {
      const lr = 7 + s;
      const thkF = `INDEX('Справ_Конструкции'!$${cThk}$${wallStartRow}:$${cThk}$${wallEndRow},MATCH($C$5,'Справ_Конструкции'!$A$${wallStartRow}:$A$${wallEndRow},0))`;
      return `IF(OR(C${lr}="",C${lr}="INSULATION",E${lr}<=0),0,${thkF}/E${lr})`;
    })
    .join('+');

  // Строки 13..22: Основные теплотехнические результаты стены
  const wallCalcRows: [number, string, string, string, string, boolean, boolean][] = [
    [13, 'Требуемое сопротивление теплопередаче R_пр = R_норм · n', "ROUND('Ввод_и_Итоги'!$F$26*$J$5,2)", '0.00', 'м²·°C/Вт', true, false],
    [14, 'Расчетная толщина утеплителя δ_ут.расч = (R_пр - R_без_ут)·λ_ут', `ROUND((C13-(1/'Ввод_и_Итоги'!$C$34+1/'Ввод_и_Итоги'!$C$35+${wallNonInsRTerms}))*'Ввод_и_Итоги'!$F$33,3)`, '0.000', 'м', false, false],
    [15, 'Принятая толщина утеплителя δ_ут.прин (ручн. правка в ячейке E15)', 'IF(E15="",IF(C14<=0,0,ROUNDUP(C14,2)),E15)', '0.00', 'м', true, true],
    [16, 'Фактическое сопротивление теплопередаче R_0', "ROUND(1/'Ввод_и_Итоги'!$C$34+SUM(F7:F12)+1/'Ввод_и_Итоги'!$C$35,2)", '0.00', 'м²·°C/Вт', true, true],
    [17, 'Показатель тепловой инерции стены D = Σ(R_i · s_i)', 'ROUND(SUM(H7:H12),2)', '0.00', 'безразм.', false, false],
    [18, 'Расчетная зимняя температура наружного воздуха t_н (табл. 6.3 по D)', excelDesignTempByD('C17'), '0.0', '°C', true, false],
    [19, 'Фактический температурный перепад Δt_в = (t_в - t_н)/(R_0 · α_в)', "ROUND(('Ввод_и_Итоги'!$C$26-C18)/($C$16*'Ввод_и_Итоги'!$C$34),2)", '0.00', '°C', false, false],
    [20, 'Температура внутренней поверхности τ_в = t_в − (t_в − t_н)/(R_0·α_в)', "ROUND('Ввод_и_Итоги'!$C$26-('Ввод_и_Итоги'!$C$26-C18)/($C$16*'Ввод_и_Итоги'!$C$34),2)", '0.00', '°C', true, false],
    [21, 'Суммарное сопротивление паропроницанию R_п = 1/37 + ΣR_п.i + R_п.пи + 1/77', 'ROUND(1/37+SUM(J7:J12)+1/77,2)', '0.00', 'м²·ч·Па/мг', false, false],
    [22, 'Заключение по теплозащите и конденсации на поверхности', `IF(AND(C16>=C13,C20>'Ввод_и_Итоги'!$C$30,C19<='Ввод_и_Итоги'!$F$29),"СООТВЕТСТВУЕТ ✓","ТРЕБУЕТ ПРОВЕРКИ ✗")`, '@', 'СП 2.04.01-2020', true, true],
  ];

  wallCalcRows.forEach(([r, lbl, formula, fmt, unit, bold, accent]) => {
    wsWallMain.getRow(r).height = 20;
    wsWallMain.mergeCells(`A${r}:B${r}`);
    wsWallMain.getCell(`A${r}`).value = lbl;
    styleLabelCell(wsWallMain.getCell(`A${r}`), bold);
    const valCell = wsWallMain.getCell(`C${r}`);
    valCell.value = { formula };
    styleFormulaCell(valCell, fmt, bold, accent);
    wsWallMain.getCell(`D${r}`).value = unit;
    styleLabelCell(wsWallMain.getCell(`D${r}`));
  });

  wsWallMain.getCell('E14').value = 'Ручная δ_ут (м):';
  styleLabelCell(wsWallMain.getCell('E14'), true);
  wsWallMain.getCell('E15').value =
    calc.cipher.overrides?.wallInsulationThickness ??
    (calc.cipher.overrides?.wallCustomLayers || calc.cipher.overrides?.R_norm_wall !== undefined
      ? calc.wall.delta_insulation_adopted
      : null);
  styleInputCell(wsWallMain.getCell('E15'), '0.00');
  wsWallMain.mergeCells('F14:K15');
  wsWallMain.getCell('F14').value = 'Оставьте E15 пустой для автоподбора δ_ут вверх до 10 мм (0.01 м) или введите толщину вручную. Пароизоляция выбирается на листе «Ввод_и_Итоги» (C17:C18).';
  styleLabelCell(wsWallMain.getCell('F14'));

  // Расчет E_в по температуре помещения t_в и проверка запаса по температуре внутренней поверхности
  wsWallMain.mergeCells('E16:G16');
  wsWallMain.getCell('E16').value = 'Насыщенное давление пара внутри E_в(t_в):';
  styleLabelCell(wsWallMain.getCell('E16'), true);
  wsWallMain.getCell('H16').value = { formula: "'Ввод_и_Итоги'!$C$28" };
  styleFormulaCell(wsWallMain.getCell('H16'), '0.0', true, true);
  wsWallMain.mergeCells('I16:K16');
  wsWallMain.getCell('I16').value = {
    formula: '"Па (e_в = "&ROUND(\'Ввод_и_Итоги\'!$C$29,2)&" Па при φ_в="&\'Ввод_и_Итоги\'!$C$27&"%)"',
    result: `Па (e_в = ${calc.internalConditions.e_v.toFixed(2).replace('.', ',')} Па при φ_в=${calc.internalConditions.phi_v}%)`,
  };
  styleLabelCell(wsWallMain.getCell('I16'));

  wsWallMain.mergeCells('E17:G17');
  wsWallMain.getCell('E17').value = 'Точка росы внутреннего воздуха t_р:';
  styleLabelCell(wsWallMain.getCell('E17'));
  wsWallMain.getCell('H17').value = { formula: "'Ввод_и_Итоги'!$C$30" };
  styleFormulaCell(wsWallMain.getCell('H17'), '0.00', true);
  wsWallMain.mergeCells('I17:K17');
  wsWallMain.getCell('I17').value = '°C (интерполяция по табл. Е.1)';
  styleLabelCell(wsWallMain.getCell('I17'));

  wsWallMain.mergeCells('E18:G18');
  wsWallMain.getCell('E18').value = 'Запас до выпадения росы (τ_в − t_р):';
  styleLabelCell(wsWallMain.getCell('E18'), true);
  wsWallMain.getCell('H18').value = { formula: 'ROUND(C20-H17,2)' };
  styleFormulaCell(wsWallMain.getCell('H18'), '+0.00;-0.00;0.00', true, true);
  wsWallMain.mergeCells('I18:K18');
  wsWallMain.getCell('I18').value = '°C (стационарный расчет без коэфф. m)';
  styleLabelCell(wsWallMain.getCell('I18'));

  wsWallMain.mergeCells('E19:G19');
  wsWallMain.getCell('E19').value = 'Правило выбора t_н (табл. 6.3 СП 2.04.01):';
  styleLabelCell(wsWallMain.getCell('E19'));
  wsWallMain.mergeCells('H19:K19');
  wsWallMain.getCell('H19').value = { formula: excelDesignTempRuleByD('C17') };
  styleFormulaCell(wsWallMain.getCell('H19'), '@', true);

  wsWallMain.mergeCells('E20:G20');
  wsWallMain.getCell('E20').value = 'Позиция пароизоляции (перед слоем №):';
  styleLabelCell(wsWallMain.getCell('E20'), true);
  wsWallMain.getCell('H20').value = {
    formula:
      'IF(\'Ввод_и_Итоги\'!$C$45="На внутр. поверхности (перед слоем 1)",0,' +
      'IF(\'Ввод_и_Итоги\'!$C$45="После слоя 1",1,' +
      'IF(\'Ввод_и_Итоги\'!$C$45="После слоя 2",2,' +
      'IF(\'Ввод_и_Итоги\'!$C$45="После слоя 3",3,' +
      'IF(\'Ввод_и_Итоги\'!$C$45="После слоя 4",4,' +
      'IFERROR(MATCH("INSULATION",$C$7:$C$11,0)-1,5))))))',
  };
  styleFormulaCell(wsWallMain.getCell('H20'), '0', true, true);
  wsWallMain.mergeCells('I20:K20');
  wsWallMain.getCell('I20').value = { formula: "'Ввод_и_Итоги'!$C$45" };
  styleFormulaCell(wsWallMain.getCell('I20'), '@', true);

  // Блок 2 на Стена_Расчет: Метод Фокина с интерполяцией E(t) и ЯВНОЙ строкой пароизоляции в выбранной позиции ($H$20)
  styleSectionRow(wsWallMain, 24, 12, '2. ВЛАЖНОСТНЫЙ РЕЖИМ НАРУЖНОЙ СТЕНЫ (МЕТОД ФОКИНА, ЯВНЫЙ СЛОЙ ПАРОИЗОЛЯЦИИ, ИНТЕРПОЛЯЦИЯ E(t) ПО ТАБЛ. Е.1)');

  // Строка 25: Пояснение отличия столбцов t_зима и t_от.пер (какие значения куда брать)
  wsWallMain.mergeCells('A25:L25');
  const wallLegendCell = wsWallMain.getCell('A25');
  wallLegendCell.value =
    'ПОЯСНЕНИЕ К СТОЛБЦАМ t_зима И t_от.пер:  • t_зима (при расчетной зимней t_н) — берется для проверки τ_в > t_р, перепада Δt_в ≤ Δt_в.норм (разд. 2.2) и оценки промерзания;  • t_от.пер (при средней t_н.от за отоп. период) — берется для расчета E(t), e(x), проверки конденсации (метод Фокина), графиков Шибеко и AutoCAD (разд. 2.3). При выборе пароизоляции появляется отдельная строка «★ Пароизоляция» в позиции из Ввод_и_Итоги!C45.';
  wallLegendCell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FF1E3A5F' } };
  wallLegendCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFF6FF' } };
  wallLegendCell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true, indent: 1 };
  wsWallMain.getRow(25).height = 36;
  for (let c = 1; c <= 12; c++) wsWallMain.getCell(25, c).border = THIN_BORDER;

  styleTableHeader(wsWallMain, 26, [
    '№', 'Сечение / граница слоя', 'x, мм', 'R_накопл',
    'R_п.накопл', 't_зима, °C\n(при t_н — для τ_в)', 't_от.пер, °C\n(при t_н.от — для E, e)', 'E(t), Па\n(интерп. Е.1)',
    'e_x, Па', 'Δ = E - e, Па', 'Конденсация', '№ акт.',
  ]);
  wsWallMain.getRow(26).height = 34;
  wsWallMain.getColumn(12).width = 8;

  const R_wall_exact = `(1/'Ввод_и_Итоги'!$C$34+SUM($F$7:$F$12)+1/'Ввод_и_Итоги'!$C$35)`;
  const Rp_wall_exact = `(1/37+SUM($J$7:$J$12)+1/77)`;

  // Строка 27: Внутренний воздух помещения (t_в, φ_в, E_в, e_в) — справочная строка, не попадает на графики (L27 = "")
  wsWallMain.getRow(27).height = 21;
  wsWallMain.getCell('A27').value = 'Воздух вн.';
  styleFormulaCell(wsWallMain.getCell('A27'), '@', true);
  wsWallMain.getCell('B27').value = {
    formula: '"Внутренний воздух помещения (t_в = "&\'Ввод_и_Итоги\'!$C$26&"°C, φ_в = "&\'Ввод_и_Итоги\'!$C$27&"%)"',
  };
  styleLabelCell(wsWallMain.getCell('B27'), true);
  wsWallMain.getCell('C27').value = 0;
  styleFormulaCell(wsWallMain.getCell('C27'), '0');
  wsWallMain.getCell('D27').value = 0;
  styleFormulaCell(wsWallMain.getCell('D27'), '0.000');
  wsWallMain.getCell('E27').value = 0;
  styleFormulaCell(wsWallMain.getCell('E27'), '0.000');
  wsWallMain.getCell('F27').value = { formula: "'Ввод_и_Итоги'!$C$26" };
  styleFormulaCell(wsWallMain.getCell('F27'), '0.00', true);
  wsWallMain.getCell('G27').value = { formula: "'Ввод_и_Итоги'!$C$26" };
  styleFormulaCell(wsWallMain.getCell('G27'), '0.00', true);
  wsWallMain.getCell('H27').value = { formula: "'Ввод_и_Итоги'!$C$28" };
  styleFormulaCell(wsWallMain.getCell('H27'), '0.0', true);
  wsWallMain.getCell('I27').value = { formula: "ROUND('Ввод_и_Итоги'!$C$29,2)" };
  styleFormulaCell(wsWallMain.getCell('I27'), '0.00', true);
  wsWallMain.getCell('J27').value = { formula: 'ROUND(H27-I27,1)' };
  styleFormulaCell(wsWallMain.getCell('J27'), '0.0', true);
  wsWallMain.getCell('K27').value = 'Внутр. воздух';
  styleFormulaCell(wsWallMain.getCell('K27'), '@', true);
  wsWallMain.getCell('L27').value = '';
  styleFormulaCell(wsWallMain.getCell('L27'), '@');
  for (let c = 1; c <= 11; c++) {
    wsWallMain.getCell(27, c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE0F2FE' } };
  }

  // Строки 28..44: 17 слотов (τ_в + 5 слоев × [слот ПИ перед слоем, середина утеплителя, граница слоя] + хвостовой слот ПИ)
  const wallFokinRows: {
    row: number;
    idx: number | string;
    nameF: string;
    xF: string;
    rCumF: string;
    rpCumF: string;
    isMid?: boolean;
    isVb?: boolean;
  }[] = [
    {
      row: 28,
      idx: 1,
      nameF: '"Внутренняя поверхность стены τ_в"',
      xF: '0',
      rCumF: "1/'Ввод_и_Итоги'!$C$34",
      rpCumF: '1/37',
    },
  ];

  let curWRow = 29;
  for (let s = 0; s < 5; s++) {
    const lr = 7 + s;
    const prevX = s === 0 ? '0' : `SUM($D$7:$D$${lr - 1})*1000`;
    const prevR = s === 0 ? `1/'Ввод_и_Итоги'!$C$34` : `1/'Ввод_и_Итоги'!$C$34+SUM($F$7:$F$${lr - 1})`;
    const prevRp = s === 0 ? `1/37` : `1/37+SUM($J$7:$J$${lr - 1})`;
    const vbXHere = `IF(AND($J$12>0,$H$20<=${s}),$D$12*1000,0)`;
    const vbRHere = `IF(AND($J$12>0,$H$20<=${s}),$F$12,0)`;
    const vbRpHere = `IF(AND($J$12>0,$H$20<=${s}),$J$12,0)`;

    // 1) Явная строка пароизоляции ПЕРЕД слоем s (активна только когда $J$12>0 и $H$20=s)
    wallFokinRows.push({
      row: curWRow++,
      idx: `ПИ.${s}`,
      nameF: `IF(AND($J$12>0,$H$20=${s}),"★ Пароизоляция: "&'Ввод_и_Итоги'!$C$17&" (δ="&ROUND('Ввод_и_Итоги'!$F$18,2)&" мм)","(позиция ПИ не здесь — пропуск)")`,
      xF: `IF(AND($J$12>0,$H$20=${s}),ROUND(${prevX}+$D$12*1000,1),"")`,
      rCumF: `IF(AND($J$12>0,$H$20=${s}),${prevR}+$F$12,"")`,
      rpCumF: `IF(AND($J$12>0,$H$20=${s}),${prevRp}+$J$12,"")`,
      isVb: true,
    });

    // 2) Середина утеплителя (учитывает ПИ, если $H$20 <= s)
    wallFokinRows.push({
      row: curWRow++,
      idx: `${s + 1}.5`,
      nameF: `IF($C$${lr}="INSULATION","★ Середина утеплителя ("&ROUND($D$${lr}*500,0)&" мм)","(не утеплитель — пропуск)")`,
      xF: `IF($C$${lr}="INSULATION",ROUND(${prevX}+${vbXHere}+$D$${lr}*500,1),"")`,
      rCumF: `IF($C$${lr}="INSULATION",${prevR}+${vbRHere}+$F$${lr}/2,"")`,
      rpCumF: `IF($C$${lr}="INSULATION",${prevRp}+${vbRpHere}+$J$${lr}/2,"")`,
      isMid: true,
    });

    // 3) Граница слоя s (учитывает ПИ, если $H$20 <= s)
    wallFokinRows.push({
      row: curWRow++,
      idx: s + 2,
      nameF: `IF($C$${lr}="","(слой отсутствует)","Граница слоя: "&$B$${lr})`,
      xF: `IF($C$${lr}="","",ROUND(SUM($D$7:$D$${lr})*1000+${vbXHere},1))`,
      rCumF: `IF($C$${lr}="","",1/'Ввод_и_Итоги'!$C$34+SUM($F$7:$F$${lr})+${vbRHere})`,
      rpCumF: `IF($C$${lr}="","",1/37+SUM($J$7:$J$${lr})+${vbRpHere})`,
    });
  }

  // Строка 44: хвостовой слот ПИ (если $H$20 >= 5)
  wallFokinRows.push({
    row: curWRow++, // 44
    idx: 'ПИ.5',
    nameF: `IF(AND($J$12>0,$H$20>=5),"★ Пароизоляция: "&'Ввод_и_Итоги'!$C$17&" (δ="&ROUND('Ввод_и_Итоги'!$F$18,2)&" мм)","(позиция ПИ не здесь — пропуск)")`,
    xF: `IF(AND($J$12>0,$H$20>=5),ROUND(SUM($D$7:$D$12)*1000,1),"")`,
    rCumF: `IF(AND($J$12>0,$H$20>=5),1/'Ввод_и_Итоги'!$C$34+SUM($F$7:$F$12),"")`,
    rpCumF: `IF(AND($J$12>0,$H$20>=5),1/37+SUM($J$7:$J$12),"")`,
    isVb: true,
  });

  const excelTempFmt = calc.internalConditions.roundTemperaturesToOneDecimal ? '0.0' : '0.00';

  wallFokinRows.forEach((fr) => {
    const r = fr.row;
    wsWallMain.getRow(r).height = 20;
    wsWallMain.getCell(`A${r}`).value = fr.idx;
    styleFormulaCell(wsWallMain.getCell(`A${r}`), '@', Boolean(fr.isVb));
    wsWallMain.getCell(`B${r}`).value = { formula: fr.nameF };
    styleLabelCell(wsWallMain.getCell(`B${r}`), Boolean(fr.isMid || fr.isVb));
    wsWallMain.getCell(`C${r}`).value = { formula: fr.xF };
    styleFormulaCell(wsWallMain.getCell(`C${r}`), 'General');
    wsWallMain.getCell(`D${r}`).value = { formula: fr.rCumF };
    styleFormulaCell(wsWallMain.getCell(`D${r}`), '0.000');
    wsWallMain.getCell(`E${r}`).value = { formula: fr.rpCumF };
    styleFormulaCell(wsWallMain.getCell(`E${r}`), '0.000');
    wsWallMain.getCell(`F${r}`).value = {
      formula: `IF(D${r}="","",IF('Ввод_и_Итоги'!$C$47="Да",ROUND('Ввод_и_Итоги'!$C$26-(('Ввод_и_Итоги'!$C$26-$C$18)/$C$16)*D${r},1),ROUND('Ввод_и_Итоги'!$C$26-(('Ввод_и_Итоги'!$C$26-$C$18)/$C$16)*D${r},2)))`,
    };
    styleFormulaCell(wsWallMain.getCell(`F${r}`), excelTempFmt);
    wsWallMain.getCell(`G${r}`).value = {
      formula: `IF(D${r}="","",IF('Ввод_и_Итоги'!$C$47="Да",ROUND('Ввод_и_Итоги'!$C$26-(('Ввод_и_Итоги'!$C$26-'Ввод_и_Итоги'!$F$13)/$C$16)*D${r},1),ROUND('Ввод_и_Итоги'!$C$26-(('Ввод_и_Итоги'!$C$26-'Ввод_и_Итоги'!$F$13)/$C$16)*D${r},2)))`,
    };
    styleFormulaCell(wsWallMain.getCell(`G${r}`), excelTempFmt, true);
    // ЛИНЕЙНАЯ ИНТЕРПОЛЯЦИЯ E(t) ПО ТАБЛИЦЕ Е.1 (при C47="Да" — от округленного t_от.пер!)
    wsWallMain.getCell(`H${r}`).value = {
      formula: `IF(G${r}="","",${excelInterpE(`G${r}`, e1EndRow)})`,
    };
    styleFormulaCell(wsWallMain.getCell(`H${r}`), '0.0');
    wsWallMain.getCell(`I${r}`).value = {
      formula: `IF(E${r}="","",ROUND('Ввод_и_Итоги'!$C$29-(('Ввод_и_Итоги'!$C$29-'Ввод_и_Итоги'!$F$17)/$C$21)*E${r},2))`,
    };
    styleFormulaCell(wsWallMain.getCell(`I${r}`), '0.00');
    wsWallMain.getCell(`J${r}`).value = { formula: `IF(H${r}="","",ROUND(H${r}-I${r},1))` };
    styleFormulaCell(wsWallMain.getCell(`J${r}`), '0.0', true);
    wsWallMain.getCell(`K${r}`).value = {
      formula: `IF(J${r}="","",IF(J${r}>0,"Нет конденсата ✓","КОНДЕНСАТ ✗"))`,
    };
    styleFormulaCell(wsWallMain.getCell(`K${r}`), '@', true);
    // Порядковый номер активной точки (строки 28..44 — от τ_в до τ_н, без строк воздуха!)
    wsWallMain.getCell(`L${r}`).value =
      r === 28 ? 1 : { formula: `IF(C${r}="","",MAX($L$28:L${r - 1})+1)` };
    styleFormulaCell(wsWallMain.getCell(`L${r}`), '0');
    if (fr.isMid) {
      wsWallMain.getCell(`B${r}`).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.midFill } };
    }
    if (fr.isVb) {
      wsWallMain.getCell(`B${r}`).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.vbFill } };
      wsWallMain.getCell(`B${r}`).font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLORS.vbFont } };
    }
  });

  // Строка 45: Наружный воздух (t_н — зима / t_н.от — отоп. период, E_н.от, e_н.от)
  wsWallMain.getRow(45).height = 21;
  wsWallMain.getCell('A45').value = 'Воздух нар.';
  styleFormulaCell(wsWallMain.getCell('A45'), '@', true);
  wsWallMain.getCell('B45').value = {
    formula: '"Наружный воздух (зима t_н = "&$C$18&"°C / от. пер. t_н.от = "&\'Ввод_и_Итоги\'!$F$13&"°C)"',
  };
  styleLabelCell(wsWallMain.getCell('B45'), true);
  wsWallMain.getCell('C45').value = { formula: 'ROUND(SUM($D$7:$D$12)*1000,1)' };
  styleFormulaCell(wsWallMain.getCell('C45'), 'General');
  wsWallMain.getCell('D45').value = { formula: '$C$16' };
  styleFormulaCell(wsWallMain.getCell('D45'), '0.000');
  wsWallMain.getCell('E45').value = { formula: '$C$21' };
  styleFormulaCell(wsWallMain.getCell('E45'), '0.000');
  wsWallMain.getCell('F45').value = { formula: '$C$18' };
  styleFormulaCell(wsWallMain.getCell('F45'), excelTempFmt, true);
  wsWallMain.getCell('G45').value = { formula: "'Ввод_и_Итоги'!$F$13" };
  styleFormulaCell(wsWallMain.getCell('G45'), excelTempFmt, true);
  wsWallMain.getCell('H45').value = { formula: "'Ввод_и_Итоги'!$F$16" };
  styleFormulaCell(wsWallMain.getCell('H45'), '0.0', true);
  wsWallMain.getCell('I45').value = { formula: "ROUND('Ввод_и_Итоги'!$F$17,2)" };
  styleFormulaCell(wsWallMain.getCell('I45'), '0.00', true);
  wsWallMain.getCell('J45').value = { formula: 'ROUND(H45-I45,1)' };
  styleFormulaCell(wsWallMain.getCell('J45'), '0.0', true);
  wsWallMain.getCell('K45').value = 'Нар. воздух';
  styleFormulaCell(wsWallMain.getCell('K45'), '@', true);
  wsWallMain.getCell('L45').value = '';
  styleFormulaCell(wsWallMain.getCell('L45'), '@');
  for (let c = 1; c <= 11; c++) {
    wsWallMain.getCell(45, c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
  }

  // =========================================================================
  // 4. ЛИСТ: «Покрытие_Расчет» (выбранное П1–П30 + пароизоляция + интерп. Е.1)
  // =========================================================================
  styleTitleBanner(
    wsRoofMain,
    'A1:L2',
    'РАСЧЕТ ПОКРЫТИЯ / ЧЕРДАЧНОГО ПЕРЕКРЫТИЯ (МНОГОПУСТОТНАЯ Ж/Б ПЛИТА П1–П30)',
    'Структура аналогична «Стена_Расчет»: полная таблица всех слоев (вкл. ж/б плиту, утеплитель и пароизоляцию), точный расчет R_п по пустоте (R_п.возд = 0) и по ребру, интерполяция E(t) по табл. Е.1'
  );
  wsRoofMain.columns = [
    { width: 6 }, { width: 38 }, { width: 15 }, { width: 11 },
    { width: 11 }, { width: 11 }, { width: 11 }, { width: 11 },
    { width: 11 }, { width: 11 }, { width: 20 }, { width: 8 },
  ];

  // Блок 1: Полная таблица слоев покрытия (идентично «Стена_Расчет», 11 столбцов A..K)
  styleSectionRow(wsRoofMain, 4, 12, '1. КОНСТРУКЦИЯ ПОКРЫТИЯ И ХАРАКТЕРИСТИКИ ВСЕХ СЛОЕВ (СВЯЗАНО С «Ввод_и_Итоги»)');
  wsRoofMain.mergeCells('A5:B5');
  wsRoofMain.getCell('A5').value = 'Шифр покрытия:';
  styleLabelCell(wsRoofMain.getCell('A5'), true);
  wsRoofMain.getCell('C5').value = { formula: "'Ввод_и_Итоги'!$C$9" };
  styleFormulaCell(wsRoofMain.getCell('C5'), '@', true, true);
  wsRoofMain.mergeCells('D5:H5');
  wsRoofMain.getCell('D5').value = {
    formula: `INDEX('Справ_Конструкции'!$C$${roofStartRow}:$C$${roofEndRow},MATCH($C$5,'Справ_Конструкции'!$A$${roofStartRow}:$A$${roofEndRow},0))`,
  };
  styleFormulaCell(wsRoofMain.getCell('D5'), '@', true);
  wsRoofMain.getCell('D5').alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  wsRoofMain.getCell('I5').value = 'Коэфф. n:';
  styleLabelCell(wsRoofMain.getCell('I5'), true);
  wsRoofMain.getCell('J5').value = {
    formula: `INDEX('Справ_Конструкции'!$D$${roofStartRow}:$D$${roofEndRow},MATCH($C$5,'Справ_Конструкции'!$A$${roofStartRow}:$A$${roofEndRow},0))`,
  };
  styleFormulaCell(wsRoofMain.getCell('J5'), '0.00', true, true);
  wsRoofMain.getCell('K5').value = { formula: '"Условия "&\'Ввод_и_Итоги\'!$C$33' };
  styleFormulaCell(wsRoofMain.getCell('K5'), '@', true);
  // Ячейки L5 (α_в покрытия) и L6 (α_н покрытия): связаны с Ввод_и_Итоги или задаются раздельно при переопределении
  wsRoofMain.getCell('L5').value =
    calc.cipher.overrides?.alpha_v_roof !== undefined
      ? calc.roof.alpha_v
      : { formula: "'Ввод_и_Итоги'!$C$34" };
  styleFormulaCell(wsRoofMain.getCell('L5'), '0.0');
  wsRoofMain.getCell('L6').value =
    calc.cipher.overrides?.alpha_n_roof !== undefined
      ? calc.roof.alpha_n
      : { formula: "'Ввод_и_Итоги'!$C$35" };
  styleFormulaCell(wsRoofMain.getCell('L6'), '0.0');

  styleTableHeader(wsRoofMain, 6, [
    '№', 'Наименование слоя (изнутри → наружу)', 'Код мат.', 'δ, м',
    'λ, Вт/(м·°C)', 'R_i, м²·°C/Вт', 's_i, Вт/(м²·°C)', 'D_i = R·s',
    'μ, мг/(м·ч·Па)', 'R_п.i', 'Тип слоя',
  ]);

  // Помощник для заполнения конструктивного слоя покрытия (Внутр1, Внутр2, Нар1, Нар2) в формате «Стена_Расчет»
  const writeRoofLookupLayerRow = (
    r: number,
    numLabel: number,
    cN: string,
    cM: string,
    cD: string,
    roleLabel: string
  ) => {
    wsRoofMain.getRow(r).height = 20;
    const fName = `INDEX('Справ_Конструкции'!$${cN}$${roofStartRow}:$${cN}$${roofEndRow},MATCH($C$5,'Справ_Конструкции'!$A$${roofStartRow}:$A$${roofEndRow},0))`;
    const fMat = `INDEX('Справ_Конструкции'!$${cM}$${roofStartRow}:$${cM}$${roofEndRow},MATCH($C$5,'Справ_Конструкции'!$A$${roofStartRow}:$A$${roofEndRow},0))`;
    const fThk = `INDEX('Справ_Конструкции'!$${cD}$${roofStartRow}:$${cD}$${roofEndRow},MATCH($C$5,'Справ_Конструкции'!$A$${roofStartRow}:$A$${roofEndRow},0))`;
    wsRoofMain.getCell(`A${r}`).value = numLabel;
    styleFormulaCell(wsRoofMain.getCell(`A${r}`), '0');
    wsRoofMain.getCell(`B${r}`).value = { formula: `IF(C${r}="","(нет слоя)",${fName})` };
    styleLabelCell(wsRoofMain.getCell(`B${r}`));
    wsRoofMain.getCell(`C${r}`).value = { formula: fMat };
    styleFormulaCell(wsRoofMain.getCell(`C${r}`), '@');
    wsRoofMain.getCell(`D${r}`).value = { formula: `IF(C${r}="",0,${fThk})` };
    styleFormulaCell(wsRoofMain.getCell(`D${r}`), '0.000');
    wsRoofMain.getCell(`E${r}`).value = {
      formula: `IF(C${r}="",0,IF('Ввод_и_Итоги'!$C$33="А",INDEX('Справ_Материалы'!$E$2:$E$${matEndRow},MATCH(C${r},'Справ_Материалы'!$A$2:$A$${matEndRow},0)),INDEX('Справ_Материалы'!$F$2:$F$${matEndRow},MATCH(C${r},'Справ_Материалы'!$A$2:$A$${matEndRow},0))))`,
    };
    styleFormulaCell(wsRoofMain.getCell(`E${r}`), '0.0000');
    wsRoofMain.getCell(`F${r}`).value = { formula: `IF(E${r}>0,ROUND(D${r}/E${r},4),0)` };
    styleFormulaCell(wsRoofMain.getCell(`F${r}`), '0.000');
    wsRoofMain.getCell(`G${r}`).value = {
      formula: `IF(C${r}="",0,IF('Ввод_и_Итоги'!$C$33="А",INDEX('Справ_Материалы'!$G$2:$G$${matEndRow},MATCH(C${r},'Справ_Материалы'!$A$2:$A$${matEndRow},0)),INDEX('Справ_Материалы'!$H$2:$H$${matEndRow},MATCH(C${r},'Справ_Материалы'!$A$2:$A$${matEndRow},0))))`,
    };
    styleFormulaCell(wsRoofMain.getCell(`G${r}`), '0.00');
    wsRoofMain.getCell(`H${r}`).value = { formula: `ROUND(F${r}*G${r},3)` };
    styleFormulaCell(wsRoofMain.getCell(`H${r}`), '0.000');
    wsRoofMain.getCell(`I${r}`).value = {
      formula: `IF(C${r}="",0,INDEX('Справ_Материалы'!$I$2:$I$${matEndRow},MATCH(C${r},'Справ_Материалы'!$A$2:$A$${matEndRow},0)))`,
    };
    styleFormulaCell(wsRoofMain.getCell(`I${r}`), '0.000');
    wsRoofMain.getCell(`J${r}`).value = { formula: `IF(I${r}>0,ROUND(D${r}/I${r},3),0)` };
    styleFormulaCell(wsRoofMain.getCell(`J${r}`), '0.000');
    wsRoofMain.getCell(`K${r}`).value = { formula: `IF(C${r}="","(пустой слот)","${roleLabel}")` };
    styleFormulaCell(wsRoofMain.getCell(`K${r}`), '@');
  };

  // Строки 7..8: Внутренние слои (под плитой)
  writeRoofLookupLayerRow(7, 1, 'H', 'I', 'J', 'Внутренний слой');
  writeRoofLookupLayerRow(8, 2, 'K', 'L', 'M', 'Внутренний слой');

  // Формула сопротивления паропроницанию воздушной прослойки плиты (μ_возд = 1 ⇒ d/1, или 0 по СП)
  const airGapRpExcel = `IF('Ввод_и_Итоги'!$C$48="μ_возд = 1 (δ/1)",$H$16,0)`;

  // Строка 9: Многопустотная ж/б плита (фактическое R_пуст в F9, D_i и R_п.i по пустоте в H9/J9)
  wsRoofMain.getRow(9).height = 21;
  wsRoofMain.getCell('A9').value = 3;
  styleFormulaCell(wsRoofMain.getCell('A9'), '0', true);
  wsRoofMain.getCell('B9').value = {
    formula: '"Многопустотная ж/б плита (h="&ROUND(H15*1000,0)&" мм, пустота d="&ROUND(H16*1000,0)&" мм)"',
    result: `Многопустотная ж/б плита (h=${calc.roof.construction.slab.height} мм, пустота d=${calc.roof.construction.slab.voidDiameter} мм)`,
  };
  styleLabelCell(wsRoofMain.getCell('B9'), true);
  wsRoofMain.getCell('C9').value = 'ПЛИТА';
  styleFormulaCell(wsRoofMain.getCell('C9'), '@', true);
  wsRoofMain.getCell('D9').value = { formula: 'H15' };
  styleFormulaCell(wsRoofMain.getCell('D9'), '0.000', true);
  wsRoofMain.getCell('E9').value = { formula: 'H18' };
  styleFormulaCell(wsRoofMain.getCell('E9'), '0.0000');
  wsRoofMain.getCell('F9').value = { formula: 'ROUND(2*K15/H18+0.15,3)' };
  styleFormulaCell(wsRoofMain.getCell('F9'), '0.000', true);
  wsRoofMain.getCell('G9').value = { formula: 'K18' };
  styleFormulaCell(wsRoofMain.getCell('G9'), '0.00');
  wsRoofMain.getCell('H9').value = { formula: 'ROUND((2*K15/H18)*K18,3)' };
  styleFormulaCell(wsRoofMain.getCell('H9'), '0.000');
  wsRoofMain.getCell('I9').value = 0.03;
  styleFormulaCell(wsRoofMain.getCell('I9'), '0.000');
  wsRoofMain.getCell('J9').value = { formula: `ROUND((2*K15)/I9+${airGapRpExcel},3)` };
  styleFormulaCell(wsRoofMain.getCell('J9'), '0.000', true);
  wsRoofMain.getCell('K9').value = {
    formula: 'IF(\'Ввод_и_Итоги\'!$C$48="μ_возд = 1 (δ/1)","ПЛИТА (по пустоте, μ=1)","ПЛИТА (по пустоте, R_п=0)")',
  };
  styleFormulaCell(wsRoofMain.getCell('K9'), '@', true);

  // Строка 10: Утеплитель покрытия
  wsRoofMain.getRow(10).height = 21;
  wsRoofMain.getCell('A10').value = 4;
  styleFormulaCell(wsRoofMain.getCell('A10'), '0', true);
  wsRoofMain.getCell('B10').value = {
    formula: `"Утеплитель "&'Ввод_и_Итоги'!$C$11&" ("&'Ввод_и_Итоги'!$F$31&")"`,
    result: `Утеплитель ${calc.cipher.insulationCode} (${calc.roof.insulation.name})`,
  };
  styleLabelCell(wsRoofMain.getCell('B10'), true);
  wsRoofMain.getCell('C10').value = 'INSULATION';
  styleFormulaCell(wsRoofMain.getCell('C10'), '@', true);
  wsRoofMain.getCell('D10').value = { formula: '$C$18' };
  styleFormulaCell(wsRoofMain.getCell('D10'), '0.000', true, true);
  wsRoofMain.getCell('E10').value = { formula: "'Ввод_и_Итоги'!$F$33" };
  styleFormulaCell(wsRoofMain.getCell('E10'), '0.0000');
  wsRoofMain.getCell('F10').value = { formula: 'IF(E10>0,ROUND(D10/E10,4),0)' };
  styleFormulaCell(wsRoofMain.getCell('F10'), '0.000', true);
  wsRoofMain.getCell('G10').value = { formula: "'Ввод_и_Итоги'!$F$34" };
  styleFormulaCell(wsRoofMain.getCell('G10'), '0.00');
  wsRoofMain.getCell('H10').value = { formula: 'ROUND(F10*G10,3)' };
  styleFormulaCell(wsRoofMain.getCell('H10'), '0.000');
  wsRoofMain.getCell('I10').value = { formula: "'Ввод_и_Итоги'!$F$35" };
  styleFormulaCell(wsRoofMain.getCell('I10'), '0.000');
  wsRoofMain.getCell('J10').value = { formula: 'IF(I10>0,ROUND(D10/I10,3),0)' };
  styleFormulaCell(wsRoofMain.getCell('J10'), '0.000');
  wsRoofMain.getCell('K10').value = 'УТЕПЛИТЕЛЬ';
  styleFormulaCell(wsRoofMain.getCell('K10'), '@', true);

  // Строки 11..12: Наружные слои (стяжка, кровля и др.)
  writeRoofLookupLayerRow(11, 5, 'N', 'O', 'P', 'Наружный слой');
  writeRoofLookupLayerRow(12, 6, 'Q', 'R', 'S', 'Наружный слой');

  // Строка 13: Пароизоляция покрытия (идентично «Стена_Расчет» строка 12!)
  wsRoofMain.getRow(13).height = 21;
  wsRoofMain.getCell('A13').value = 'ПИ';
  styleFormulaCell(wsRoofMain.getCell('A13'), '@', true);
  wsRoofMain.getCell('B13').value = { formula: `"Пароизоляция: "&'Ввод_и_Итоги'!$C$19` };
  styleLabelCell(wsRoofMain.getCell('B13'), true);
  wsRoofMain.getCell('C13').value = {
    formula: `INDEX('Справ_Пароизоляция'!$B$2:$B$${vbEndRow},MATCH('Ввод_и_Итоги'!$C$19,'Справ_Пароизоляция'!$A$2:$A$${vbEndRow},0))`,
  };
  styleFormulaCell(wsRoofMain.getCell('C13'), '@');
  wsRoofMain.getCell('D13').value = { formula: `'Ввод_и_Итоги'!$F$20/1000` };
  styleFormulaCell(wsRoofMain.getCell('D13'), '0.0000');
  wsRoofMain.getCell('E13').value = {
    formula: `INDEX('Справ_Пароизоляция'!$E$2:$E$${vbEndRow},MATCH('Ввод_и_Итоги'!$C$19,'Справ_Пароизоляция'!$A$2:$A$${vbEndRow},0))`,
  };
  styleFormulaCell(wsRoofMain.getCell('E13'), '0.00');
  wsRoofMain.getCell('F13').value = { formula: `IF(AND(D13>0,E13>0),D13/E13,0)` };
  styleFormulaCell(wsRoofMain.getCell('F13'), '0.0000');
  wsRoofMain.getCell('G13').value = {
    formula: `INDEX('Справ_Пароизоляция'!$F$2:$F$${vbEndRow},MATCH('Ввод_и_Итоги'!$C$19,'Справ_Пароизоляция'!$A$2:$A$${vbEndRow},0))`,
  };
  styleFormulaCell(wsRoofMain.getCell('G13'), '0.0');
  wsRoofMain.getCell('H13').value = { formula: `ROUND(F13*G13,3)` };
  styleFormulaCell(wsRoofMain.getCell('H13'), '0.000');
  wsRoofMain.getCell('I13').value = { formula: `IF(J13>0,D13/J13,0)` };
  styleFormulaCell(wsRoofMain.getCell('I13'), '0.00000');
  wsRoofMain.getCell('J13').value = { formula: `'Ввод_и_Итоги'!$F$21` };
  styleFormulaCell(wsRoofMain.getCell('J13'), '0.000', true, true);
  wsRoofMain.getCell('K13').value = { formula: `IF(J13>0,"ПАРОИЗОЛЯЦИЯ","Не установлена")` };
  styleFormulaCell(wsRoofMain.getCell('K13'), '@', true);

  // Точные выражения сопротивлений теплопередаче и паропроницанию по пустоте (основное фактическое сечение)
  const R_roof_void_exact = `(1/$L$5+$F$7+$F$8+(2*$K$15/$H$18+0.15)+$F$10+$F$11+$F$12+$F$13+1/$L$6)`;
  const R_roof_reduced_exact = `(1/$L$5+$F$7+$F$8+$H$22+$F$10+$F$11+$F$12+$F$13+1/$L$6)`;
  const Rp_roof_void_exact = `(1/37+$J$7+$J$8+2*$K$15/0.03+${airGapRpExcel}+$J$10+$J$11+$J$12+$J$13+1/77)`;

  // Блок 2 (строки 14..26): Сводка расчета покрытия слева (A15:D26) + Геометрия плиты и параметры справа (E15:K26)
  styleSectionRow(wsRoofMain, 14, 12, '2. ПОДБОР УТЕПЛИТЕЛЯ, ФАКТИЧЕСКОЕ R_0^ф (ПО ПУСТОТЕ), R_п И ГЕОМЕТРИЯ МНОГОПУСТОТНОЙ ПЛИТЫ');

  const roofSummaryRows: [number, string, string, string, string, boolean, boolean][] = [
    [15, 'Сопротивление покрытия без утеплителя R_без_ут (с R_пл)', `ROUND(1/$L$5+F7+F8+H22+F11+F12+1/$L$6,4)`, '0.000', 'м²·°C/Вт', false, false],
    [16, 'Требуемое сопротивление теплопередаче R_пр = R_норм · n', `ROUND('Ввод_и_Итоги'!$F$27*$J$5,2)`, '0.00', 'м²·°C/Вт', true, false],
    [17, 'Расчетная толщина утеплителя δ_ут.расч = (R_пр - R_без_ут)·λ_ут', `ROUND((C16-C15)*'Ввод_и_Итоги'!$F$33,3)`, '0.000', 'м', false, false],
    [18, 'Принятая толщина утеплителя δ_ут.прин (ручн. правка в K19)', 'IF(K19="",IF(C17<=0,0,ROUNDUP(C17,2)),K19)', '0.00', 'м', true, true],
    [19, 'Фактическое сопротивление покрытия R_0^ф (по пустоте)', `ROUND(${R_roof_void_exact},2)`, '0.00', 'м²·°C/Вт', true, true],
    [20, 'Приведенное сопротивление R_0^прив (справочно, с R_пл)', `ROUND(${R_roof_reduced_exact},2)`, '0.00', 'м²·°C/Вт', false, false],
    [21, 'Тепловая инерция покрытия по пустоте D_покрытия (s_возд = 0)', 'ROUND(SUM(H7:H13),2)', '0.00', 'безразм.', false, false],
    [22, 'Расчетная зимняя температура t_н для покрытия (по D_покрытия)', excelDesignTempByD('C21'), '0.0', '°C', true, false],
    [23, 'Температура внутренней поверхности потолка τ_в (по пустоте)', `ROUND('Ввод_и_Итоги'!$C$26-('Ввод_и_Итоги'!$C$26-C22)/($C$19*$L$5),2)`, '0.00', '°C', true, false],
    [24, 'Суммарное сопротивление паропроницанию R_п (по пустоте)', `ROUND(${Rp_roof_void_exact},2)`, '0.00', 'м²·ч·Па/мг', true, true],
    [25, 'Сопротивление паропроницанию возд. прослойки R_п.возд', `ROUND(${airGapRpExcel},3)`, '0.000', 'м²·ч·Па/мг', false, false],
    [26, 'Заключение по покрытию / чердачному перекрытию', `IF(AND(C19>=C16,C23>'Ввод_и_Итоги'!$C$30),"СООТВЕТСТВУЕТ ✓","ТРЕБУЕТ ПРОВЕРКИ ✗")`, '@', 'СП 2.04.01-2020', true, true],
  ];
  roofSummaryRows.forEach(([r, lbl, formula, fmt, unit, bold, accent]) => {
    wsRoofMain.getRow(r).height = 20;
    wsRoofMain.mergeCells(`A${r}:B${r}`);
    wsRoofMain.getCell(`A${r}`).value = lbl;
    styleLabelCell(wsRoofMain.getCell(`A${r}`), bold);
    wsRoofMain.getCell(`C${r}`).value = { formula };
    styleFormulaCell(wsRoofMain.getCell(`C${r}`), fmt, bold, accent);
    wsRoofMain.getCell(`D${r}`).value = unit;
    styleLabelCell(wsRoofMain.getCell(`D${r}`));
  });

  // Справа E15:K26: Параметры многопустотной ж/б плиты (E:H) + Ввод ручной δ_ут, R_п ПИ, микроклимат и позиция ПИ (I:K)
  const slabRightRows: [number, string, string, string, boolean, boolean, string, string | number | null, string, boolean, boolean, boolean][] = [
    [
      15,
      'Высота плиты h, м',
      `INDEX('Справ_Конструкции'!$E$${roofStartRow}:$E$${roofEndRow},MATCH($C$5,'Справ_Конструкции'!$A$${roofStartRow}:$A$${roofEndRow},0))/1000`,
      '0.000', false, false,
      'Полка δ_ф = (h-d)/2, м', '(H15-H16)/2', '0.000', false, false, false,
    ],
    [
      16,
      'Диаметр пустоты d, м',
      `INDEX('Справ_Конструкции'!$F$${roofStartRow}:$F$${roofEndRow},MATCH($C$5,'Справ_Конструкции'!$A$${roofStartRow}:$A$${roofEndRow},0))/1000`,
      '0.000', false, false,
      'Сторона экв. кв. a, м', 'ROUND(SQRT(PI()*H16^2/4),4)', '0.0000', false, false, false,
    ],
    [
      17,
      'Шаг пустот b_шаг, м',
      `INDEX('Справ_Конструкции'!$G$${roofStartRow}:$G$${roofEndRow},MATCH($C$5,'Справ_Конструкции'!$A$${roofStartRow}:$A$${roofEndRow},0))/1000`,
      '0.000', false, false,
      'Ширина ребра b_1 = b-a, м', 'ROUND(H17-K16,4)', '0.0000', false, false, false,
    ],
    [
      18,
      'λ железобетона λ_б (А/Б)',
      `IF('Ввод_и_Итоги'!$C$33="А",1.92,2.04)`,
      '0.00', false, false,
      'Теплоусвоение s_бет', `IF('Ввод_и_Итоги'!$C$33="А",17.98,19.4)`, '0.00', false, false, false,
    ],
    [
      19,
      'Прив. полка δ_п = (h-a)/2, м',
      'ROUND((H15-K16)/2,4)',
      '0.0000', false, false,
      'Ручная δ_ут (м, пусто=авто):',
      calc.cipher.overrides?.roofInsulationThickness ??
        (calc.cipher.overrides?.roofCustomLayers || calc.cipher.overrides?.R_norm_roof !== undefined
          ? calc.roof.delta_insulation_adopted
          : null),
      '0.00', true, false, true,
    ],
    [
      20,
      'R_1 по ребру = h / λ_б',
      'H15/H18',
      '0.0000', false, false,
      'R_п пароизоляции (J13):', 'J13', '0.000', true, true, false,
    ],
    [
      21,
      'R_2 по пустоте = 2δ_п/λ_б+0.15',
      '(2*H19)/H18+0.15',
      '0.0000', false, false,
      'Насыщ. давление E_в, Па:', "'Ввод_и_Итоги'!$C$28", '0.0', true, false, false,
    ],
    [
      22,
      'Приведенное R_пл плиты',
      'ROUND((K17+K16)/(K17/H20+K16/H21),3)',
      '0.000', true, true,
      'Точка росы t_р, °C:', "'Ввод_и_Итоги'!$C$30", '0.00', true, false, false,
    ],
    [
      23,
      'R_пуст по пустоте = 2·δ_ф/λ_б + 0,15',
      'ROUND(2*K15/H18+0.15,3)',
      '0.000', true, true,
      'Перепад Δt_в (по пустоте), °C:', `ROUND(('Ввод_и_Итоги'!$C$26-C22)/($C$19*$L$5),2)`, '0.00', false, false, false,
    ],
  ];

  slabRightRows.forEach(([r, lbl1, f1, fmt1, b1, a1, lbl2, f2, fmt2, b2, a2, isInput2]) => {
    wsRoofMain.mergeCells(`E${r}:G${r}`);
    wsRoofMain.getCell(`E${r}`).value = lbl1;
    styleLabelCell(wsRoofMain.getCell(`E${r}`), b1);
    wsRoofMain.getCell(`H${r}`).value = { formula: f1 };
    styleFormulaCell(wsRoofMain.getCell(`H${r}`), fmt1, b1, a1);

    wsRoofMain.mergeCells(`I${r}:J${r}`);
    wsRoofMain.getCell(`I${r}`).value = lbl2;
    styleLabelCell(wsRoofMain.getCell(`I${r}`), b2);
    const kCell = wsRoofMain.getCell(`K${r}`);
    if (isInput2) {
      kCell.value = f2 as number | null;
      styleInputCell(kCell, fmt2);
    } else {
      kCell.value = { formula: f2 as string };
      styleFormulaCell(kCell, fmt2, b2, a2);
    }
  });

  wsRoofMain.mergeCells('E24:G24');
  wsRoofMain.getCell('E24').value = 'Правило выбора t_н (табл. 6.3 СП 2.04.01):';
  styleLabelCell(wsRoofMain.getCell('E24'));
  wsRoofMain.mergeCells('H24:K24');
  wsRoofMain.getCell('H24').value = { formula: excelDesignTempRuleByD('C21') };
  styleFormulaCell(wsRoofMain.getCell('H24'), '@', true);

  wsRoofMain.mergeCells('E25:G25');
  wsRoofMain.getCell('E25').value = 'Позиция пароизоляции (код 0..3):';
  styleLabelCell(wsRoofMain.getCell('E25'), true);
  wsRoofMain.getCell('H25').value = {
    formula:
      'IF(\'Ввод_и_Итоги\'!$C$46="На внутр. поверхности потолка",0,' +
      'IF(\'Ввод_и_Итоги\'!$C$46="После внутр. отделки (под плитой)",1,' +
      'IF(\'Ввод_и_Итоги\'!$C$46="После утеплителя (ошибочное расположение)",3,2)))',
  };
  styleFormulaCell(wsRoofMain.getCell('H25'), '0', true, true);
  wsRoofMain.mergeCells('I25:K25');
  wsRoofMain.getCell('I25').value = { formula: "'Ввод_и_Итоги'!$C$46" };
  styleFormulaCell(wsRoofMain.getCell('I25'), '@', true);

  wsRoofMain.mergeCells('E26:K26');
  wsRoofMain.getCell('E26').value = {
    formula: '"e_в = "&ROUND(\'Ввод_и_Итоги\'!$C$29,2)&" Па; выбор пароизоляции покрытия на «Ввод_и_Итоги» (C19:C20, C46)"',
    result: `e_в = ${calc.internalConditions.e_v.toFixed(2).replace('.', ',')} Па; выбор пароизоляции покрытия на «Ввод_и_Итоги» (C19:C20, C46)`,
  };
  styleLabelCell(wsRoofMain.getCell('E26'));

  // Таблица 3 (строки 30..47): Влажностный режим покрытия (ТОЛЬКО сечение по пустоте — с ЯВНЫМ слоем пароизоляции, интерполяцией E(t), μ_возд из C48 и округлением t_x из C47!)
  styleSectionRow(wsRoofMain, 30, 12, '3. ВЛАЖНОСТНЫЙ РЕЖИМ ПОКРЫТИЯ (СЕЧЕНИЕ ПО ПУСТОТЕ ПЛИТЫ, ЯВНЫЙ СЛОЙ ПАРОИЗОЛЯЦИИ, μ_возд ИЗ ВВОДА)');

  // Строка 31: Пояснение отличия столбцов t_зима и t_от.пер
  wsRoofMain.mergeCells('A31:L31');
  const roofLegendCell = wsRoofMain.getCell('A31');
  roofLegendCell.value =
    'ПОЯСНЕНИЕ К СТОЛБЦАМ t_зима И t_от.пер:  • t_зима (при расчетной зимней t_н) — берется для проверки τ_в > t_р и перепада Δt_в ≤ Δt_в.норм (разд. 3.2);  • t_от.пер (при средней t_н.от за отоп. период) — берется для расчета E(t), e(x), метода Фокина, графиков Шибеко и AutoCAD (разд. 3.3). Округление t_x до 0,1 °C (с пересчётом E_x) управляется в Ввод_и_Итоги!C47, а учёт возд. прослойки (μ_возд = 1 или R_п.возд = 0) — в Ввод_и_Итоги!C48.';
  roofLegendCell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FF1E3A5F' } };
  roofLegendCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFF6FF' } };
  roofLegendCell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true, indent: 1 };
  wsRoofMain.getRow(31).height = 36;
  for (let c = 1; c <= 12; c++) wsRoofMain.getCell(31, c).border = THIN_BORDER;

  styleTableHeader(wsRoofMain, 32, [
    '№', 'Сечение / граница слоя', 'x, мм', 'R_накопл',
    'R_п.накопл', 't_зима, °C\n(при t_н — для τ_в)', 't_от.пер, °C\n(при t_н.от — для E, e)', 'E(t), Па\n(интерп. Е.1)',
    'e_x, Па', 'Δ = E - e, Па', 'Конденсация', '№ акт.',
  ]);
  wsRoofMain.getRow(32).height = 34;

  // Строка 33: Внутренний воздух (под потолком) — справочная строка, не попадает в графики (L33 = "")
  wsRoofMain.getRow(33).height = 21;
  wsRoofMain.getCell('A33').value = 'Воздух вн.';
  styleFormulaCell(wsRoofMain.getCell('A33'), '@', true);
  wsRoofMain.getCell('B33').value = {
    formula: '"Внутренний воздух помещения (t_в = "&\'Ввод_и_Итоги\'!$C$26&"°C, φ_в = "&\'Ввод_и_Итоги\'!$C$27&"%)"',
  };
  styleLabelCell(wsRoofMain.getCell('B33'), true);
  wsRoofMain.getCell('C33').value = 0;
  styleFormulaCell(wsRoofMain.getCell('C33'), '0');
  wsRoofMain.getCell('D33').value = 0;
  styleFormulaCell(wsRoofMain.getCell('D33'), '0.000');
  wsRoofMain.getCell('E33').value = 0;
  styleFormulaCell(wsRoofMain.getCell('E33'), '0.000');
  wsRoofMain.getCell('F33').value = { formula: "'Ввод_и_Итоги'!$C$26" };
  styleFormulaCell(wsRoofMain.getCell('F33'), excelTempFmt, true);
  wsRoofMain.getCell('G33').value = { formula: "'Ввод_и_Итоги'!$C$26" };
  styleFormulaCell(wsRoofMain.getCell('G33'), excelTempFmt, true);
  wsRoofMain.getCell('H33').value = { formula: "'Ввод_и_Итоги'!$C$28" };
  styleFormulaCell(wsRoofMain.getCell('H33'), '0.0', true);
  wsRoofMain.getCell('I33').value = { formula: "ROUND('Ввод_и_Итоги'!$C$29,2)" };
  styleFormulaCell(wsRoofMain.getCell('I33'), '0.00', true);
  wsRoofMain.getCell('J33').value = { formula: 'ROUND(H33-I33,1)' };
  styleFormulaCell(wsRoofMain.getCell('J33'), '0.0', true);
  wsRoofMain.getCell('K33').value = 'Внутр. воздух';
  styleFormulaCell(wsRoofMain.getCell('K33'), '@', true);
  wsRoofMain.getCell('L33').value = '';
  styleFormulaCell(wsRoofMain.getCell('L33'), '@');
  for (let c = 1; c <= 11; c++) {
    wsRoofMain.getCell(33, c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE0F2FE' } };
  }

  // Хелперы: учтена ли пароизоляция к этапу k (0=поверхность, 1=после отделки, 2=перед утеплителем, 3=после утеплителя)
  const rVbX = (k: number) => `IF(AND($J$13>0,$H$25<=${k}),$D$13*1000,0)`;
  const rVbR = (k: number) => `IF(AND($J$13>0,$H$25<=${k}),$F$13,0)`;
  const rVbRp = (k: number) => `IF(AND($J$13>0,$H$25<=${k}),$J$13,0)`;
  const rVbLabel = `"★ Пароизоляция: "&'Ввод_и_Итоги'!$C$19&" (δ="&ROUND('Ввод_и_Итоги'!$F$20,2)&" мм)"`;

  // Строки 34..46 (13 слотов, до 10 активных): активные точки с автосжатием в столбце L и явной строкой пароизоляции!
  const roofVoidPts: [string | number, string, string, string, string, boolean?, boolean?][] = [
    [1, '"Внутренняя поверхность потолка τ_в"', '0', "1/$L$5", '1/37'],
    ['ПИ.0', `IF(AND($J$13>0,$H$25=0),${rVbLabel},"(позиция ПИ не здесь — пропуск)")`, `IF(AND($J$13>0,$H$25=0),ROUND($D$13*1000,1),"")`, `IF(AND($J$13>0,$H$25=0),1/$L$5+$F$13,"")`, `IF(AND($J$13>0,$H$25=0),1/37+$J$13,"")`, false, true],
    [2, 'IF($C$7="","(нет внутр. слоя — пропуск)","Граница: "&$B$7)', `IF($C$7="","",ROUND(($D$7+$D$8)*1000+${rVbX(0)},1))`, `IF($C$7="","",1/$L$5+$F$7+$F$8+${rVbR(0)})`, `IF($C$7="","",1/37+$J$7+$J$8+${rVbRp(0)})`],
    ['ПИ.1', `IF(AND($J$13>0,$H$25=1),${rVbLabel},"(позиция ПИ не здесь — пропуск)")`, `IF(AND($J$13>0,$H$25=1),ROUND(($D$7+$D$8+$D$13)*1000,1),"")`, `IF(AND($J$13>0,$H$25=1),1/$L$5+$F$7+$F$8+$F$13,"")`, `IF(AND($J$13>0,$H$25=1),1/37+$J$7+$J$8+$J$13,"")`, false, true],
    [3, '"Граница: Нижняя полка ж/б плиты"', `ROUND(($D$7+$D$8+$K$15)*1000+${rVbX(1)},1)`, `1/$L$5+$F$7+$F$8+$K$15/$H$18+${rVbR(1)}`, `1/37+$J$7+$J$8+$K$15/0.03+${rVbRp(1)}`],
    [4, 'IF(\'Ввод_и_Итоги\'!$C$48="μ_возд = 1 (δ/1)","Граница: Воздушная прослойка (пустота d, μ_возд=1)","Граница: Воздушная прослойка (пустота d, R_п=0)")', `ROUND(($D$7+$D$8+$K$15+$H$16)*1000+${rVbX(1)},1)`, `1/$L$5+$F$7+$F$8+$K$15/$H$18+0.15+${rVbR(1)}`, `1/37+$J$7+$J$8+$K$15/0.03+${airGapRpExcel}+${rVbRp(1)}`],
    [5, '"Граница: Верхняя полка ж/б плиты"', `ROUND(($D$7+$D$8+$H$15)*1000+${rVbX(1)},1)`, `1/$L$5+$F$7+$F$8+2*$K$15/$H$18+0.15+${rVbR(1)}`, `1/37+$J$7+$J$8+2*$K$15/0.03+${airGapRpExcel}+${rVbRp(1)}`],
    ['ПИ.2', `IF(AND($J$13>0,$H$25=2),${rVbLabel},"(позиция ПИ не здесь — пропуск)")`, `IF(AND($J$13>0,$H$25=2),ROUND(($D$7+$D$8+$H$15+$D$13)*1000,1),"")`, `IF(AND($J$13>0,$H$25=2),1/$L$5+$F$7+$F$8+2*$K$15/$H$18+0.15+$F$13,"")`, `IF(AND($J$13>0,$H$25=2),1/37+$J$7+$J$8+2*$K$15/0.03+${airGapRpExcel}+$J$13,"")`, false, true],
    [6, '"★ Середина утеплителя ("&ROUND($D$10*500,0)&" мм)"', `ROUND(($D$7+$D$8+$H$15+$D$10/2)*1000+${rVbX(2)},1)`, `1/$L$5+$F$7+$F$8+2*$K$15/$H$18+0.15+${rVbR(2)}+$F$10/2`, `1/37+$J$7+$J$8+2*$K$15/0.03+${airGapRpExcel}+${rVbRp(2)}+$J$10/2`, true, false],
    [7, '"Граница: Утеплитель "&\'Ввод_и_Итоги\'!$C$11', `ROUND(($D$7+$D$8+$H$15+$D$10)*1000+${rVbX(2)},1)`, `1/$L$5+$F$7+$F$8+2*$K$15/$H$18+0.15+${rVbR(2)}+$F$10`, `1/37+$J$7+$J$8+2*$K$15/0.03+${airGapRpExcel}+${rVbRp(2)}+$J$10`],
    ['ПИ.3', `IF(AND($J$13>0,$H$25=3),${rVbLabel},"(позиция ПИ не здесь — пропуск)")`, `IF(AND($J$13>0,$H$25=3),ROUND(($D$7+$D$8+$H$15+$D$10+$D$13)*1000,1),"")`, `IF(AND($J$13>0,$H$25=3),1/$L$5+$F$7+$F$8+2*$K$15/$H$18+0.15+$F$10+$F$13,"")`, `IF(AND($J$13>0,$H$25=3),1/37+$J$7+$J$8+2*$K$15/0.03+${airGapRpExcel}+$J$10+$J$13,"")`, false, true],
    [8, 'IF($C$12="","(1 нар. слой — пропуск)","Граница: "&$B$11&" (под кровлей)")', `IF($C$12="","",ROUND(($D$7+$D$8+$H$15+$D$10+$D$11)*1000+${rVbX(3)},1))`, `IF($C$12="","",1/$L$5+$F$7+$F$8+2*$K$15/$H$18+0.15+$F$10+$F$11+${rVbR(3)})`, `IF($C$12="","",1/37+$J$7+$J$8+2*$K$15/0.03+${airGapRpExcel}+$J$10+$J$11+${rVbRp(3)})`],
    [9, '"Наружная поверхность покрытия τ_н"', `ROUND(($D$7+$D$8+$H$15+$D$10+$D$11+$D$12)*1000+${rVbX(3)},1)`, `1/$L$5+$F$7+$F$8+2*$K$15/$H$18+0.15+$F$10+$F$11+$F$12+${rVbR(3)}`, `1/37+$J$7+$J$8+2*$K$15/0.03+${airGapRpExcel}+$J$10+$J$11+$J$12+${rVbRp(3)}`],
  ];

  roofVoidPts.forEach(([idx, nameF, xF, rF, rpF, isMid, isVb], i) => {
    const r = 34 + i; // 34..46
    wsRoofMain.getRow(r).height = 20;
    wsRoofMain.getCell(`A${r}`).value = idx;
    styleFormulaCell(wsRoofMain.getCell(`A${r}`), '@', Boolean(isVb));
    wsRoofMain.getCell(`B${r}`).value = { formula: nameF };
    styleLabelCell(wsRoofMain.getCell(`B${r}`), Boolean(isMid || isVb));
    wsRoofMain.getCell(`C${r}`).value = { formula: xF };
    styleFormulaCell(wsRoofMain.getCell(`C${r}`), 'General');
    wsRoofMain.getCell(`D${r}`).value = { formula: rF };
    styleFormulaCell(wsRoofMain.getCell(`D${r}`), '0.000');
    wsRoofMain.getCell(`E${r}`).value = { formula: rpF };
    styleFormulaCell(wsRoofMain.getCell(`E${r}`), '0.000');
    wsRoofMain.getCell(`F${r}`).value = {
      formula: `IF(D${r}="","",IF('Ввод_и_Итоги'!$C$47="Да",ROUND('Ввод_и_Итоги'!$C$26-(('Ввод_и_Итоги'!$C$26-$C$22)/$C$19)*D${r},1),ROUND('Ввод_и_Итоги'!$C$26-(('Ввод_и_Итоги'!$C$26-$C$22)/$C$19)*D${r},2)))`,
    };
    styleFormulaCell(wsRoofMain.getCell(`F${r}`), excelTempFmt);
    wsRoofMain.getCell(`G${r}`).value = {
      formula: `IF(D${r}="","",IF('Ввод_и_Итоги'!$C$47="Да",ROUND('Ввод_и_Итоги'!$C$26-(('Ввод_и_Итоги'!$C$26-'Ввод_и_Итоги'!$F$13)/$C$19)*D${r},1),ROUND('Ввод_и_Итоги'!$C$26-(('Ввод_и_Итоги'!$C$26-'Ввод_и_Итоги'!$F$13)/$C$19)*D${r},2)))`,
    };
    styleFormulaCell(wsRoofMain.getCell(`G${r}`), excelTempFmt, true);
    wsRoofMain.getCell(`H${r}`).value = { formula: `IF(G${r}="","",${excelInterpE(`G${r}`, e1EndRow)})` };
    styleFormulaCell(wsRoofMain.getCell(`H${r}`), '0.0');
    wsRoofMain.getCell(`I${r}`).value = {
      formula: `IF(E${r}="","",ROUND('Ввод_и_Итоги'!$C$29-(('Ввод_и_Итоги'!$C$29-'Ввод_и_Итоги'!$F$17)/$C$24)*E${r},2))`,
    };
    styleFormulaCell(wsRoofMain.getCell(`I${r}`), '0.00');
    wsRoofMain.getCell(`J${r}`).value = { formula: `IF(H${r}="","",ROUND(H${r}-I${r},1))` };
    styleFormulaCell(wsRoofMain.getCell(`J${r}`), '0.0', true);
    wsRoofMain.getCell(`K${r}`).value = { formula: `IF(J${r}="","",IF(J${r}>0,"Нет конденсата ✓","НУЖНА ПАРОИЗОЛЯЦИЯ ✗"))` };
    styleFormulaCell(wsRoofMain.getCell(`K${r}`), '@', true);
    wsRoofMain.getCell(`L${r}`).value =
      r === 34 ? 1 : { formula: `IF(C${r}="","",MAX($L$34:L${r - 1})+1)` };
    styleFormulaCell(wsRoofMain.getCell(`L${r}`), '0');
    if (isMid) {
      wsRoofMain.getCell(`B${r}`).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.midFill } };
    }
    if (isVb) {
      wsRoofMain.getCell(`B${r}`).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.vbFill } };
      wsRoofMain.getCell(`B${r}`).font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLORS.vbFont } };
    }
  });

  // Строка 47: Наружный воздух (t_н — зима / t_н.от — отоп. период, E_н.от, e_н.от)
  wsRoofMain.getRow(47).height = 21;
  wsRoofMain.getCell('A47').value = 'Воздух нар.';
  styleFormulaCell(wsRoofMain.getCell('A47'), '@', true);
  wsRoofMain.getCell('B47').value = {
    formula: '"Наружный воздух (зима t_н = "&$C$22&"°C / от. пер. t_н.от = "&\'Ввод_и_Итоги\'!$F$13&"°C)"',
  };
  styleLabelCell(wsRoofMain.getCell('B47'), true);
  wsRoofMain.getCell('C47').value = { formula: 'ROUND(SUM($D$7:$D$13)*1000,1)' };
  styleFormulaCell(wsRoofMain.getCell('C47'), 'General');
  wsRoofMain.getCell('D47').value = { formula: '$C$19' };
  styleFormulaCell(wsRoofMain.getCell('D47'), '0.000');
  wsRoofMain.getCell('E47').value = { formula: '$C$24' };
  styleFormulaCell(wsRoofMain.getCell('E47'), '0.000');
  wsRoofMain.getCell('F47').value = { formula: '$C$22' };
  styleFormulaCell(wsRoofMain.getCell('F47'), excelTempFmt, true);
  wsRoofMain.getCell('G47').value = { formula: "'Ввод_и_Итоги'!$F$13" };
  styleFormulaCell(wsRoofMain.getCell('G47'), excelTempFmt, true);
  wsRoofMain.getCell('H47').value = { formula: "'Ввод_и_Итоги'!$F$16" };
  styleFormulaCell(wsRoofMain.getCell('H47'), '0.0', true);
  wsRoofMain.getCell('I47').value = { formula: "ROUND('Ввод_и_Итоги'!$F$17,2)" };
  styleFormulaCell(wsRoofMain.getCell('I47'), '0.00', true);
  wsRoofMain.getCell('J47').value = { formula: 'ROUND(H47-I47,1)' };
  styleFormulaCell(wsRoofMain.getCell('J47'), '0.0', true);
  wsRoofMain.getCell('K47').value = 'Нар. воздух';
  styleFormulaCell(wsRoofMain.getCell('K47'), '@', true);
  wsRoofMain.getCell('L47').value = '';
  styleFormulaCell(wsRoofMain.getCell('L47'), '@');
  for (let c = 1; c <= 11; c++) {
    wsRoofMain.getCell(47, c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
  }

  // =========================================================================
  // 5. ЛИСТ: «Подполье_ПТП» (ТЕХНИЧЕСКОЕ ПОДПОЛЬЕ И ТРУБОПРОВОДЫ)
  // =========================================================================
  styleTitleBanner(
    wsBasement,
    'A1:I2',
    'РАСЧЕТ ПЕРЕКРЫТИЯ НАД ТЕХНИЧЕСКИМ ПОДПОЛЬЕМ И ТЕПЛОВОГО БАЛАНСА (ПТП1–ПТП20)',
    'Все 5 слоев перекрытия + пароизоляция, расчет R_min.пер, R_ПТП и R_п.ПТП, тепловой баланс (СП 2.04.01-2020, Прил. К.1), Δt_в.п и проверка цокольной стены'
  );
  wsBasement.columns = [
    { width: 38 }, { width: 15 }, { width: 11 }, { width: 11 },
    { width: 11 }, { width: 11 }, { width: 10 }, { width: 11 },
    { width: 12 }, { width: 3 },
  ];

  styleSectionRow(wsBasement, 4, 9, '1. СОСТАВ ПЕРЕКРЫТИЯ ПТП, РАСЧЕТ УТЕПЛИТЕЛЯ И ПАРОПРОНИЦАНИЯ R_п.ПТП');
  wsBasement.getCell('A5').value = 'Шифр ПТП:';
  styleLabelCell(wsBasement.getCell('A5'), true);
  wsBasement.getCell('B5').value = { formula: "'Ввод_и_Итоги'!$C$10" };
  styleFormulaCell(wsBasement.getCell('B5'), '@', true, true);
  wsBasement.mergeCells('C5:I5');
  wsBasement.getCell('C5').value = {
    formula: `INDEX('Справ_Конструкции'!$C$${baseStartRow}:$C$${baseEndRow},MATCH($B$5,'Справ_Конструкции'!$A$${baseStartRow}:$A$${baseEndRow},0))`,
  };
  styleFormulaCell(wsBasement.getCell('C5'), '@', true);
  wsBasement.getCell('C5').alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

  styleTableHeader(wsBasement, 6, ['Наименование слоя', 'Код мат.', 'δ, м', 'λ', 'R_i', 's_i', 'D_i', 'μ', 'R_п.i']);
  const baseColTriplets: [string, string, string][] = [
    ['E', 'F', 'G'], ['H', 'I', 'J'], ['K', 'L', 'M'], ['N', 'O', 'P'], ['Q', 'R', 'S'],
  ];
  baseColTriplets.forEach(([cN, cM, cD], idx) => {
    const r = 7 + idx; // 7..11 (все 5 слоев!)
    wsBasement.getRow(r).height = 20;
    const fName = `INDEX('Справ_Конструкции'!$${cN}$${baseStartRow}:$${cN}$${baseEndRow},MATCH($B$5,'Справ_Конструкции'!$A$${baseStartRow}:$A$${baseEndRow},0))`;
    const fMat = `INDEX('Справ_Конструкции'!$${cM}$${baseStartRow}:$${cM}$${baseEndRow},MATCH($B$5,'Справ_Конструкции'!$A$${baseStartRow}:$A$${baseEndRow},0))`;
    const fThk = `INDEX('Справ_Конструкции'!$${cD}$${baseStartRow}:$${cD}$${baseEndRow},MATCH($B$5,'Справ_Конструкции'!$A$${baseStartRow}:$A$${baseEndRow},0))`;
    wsBasement.getCell(`A${r}`).value = { formula: `IF(B${r}="","(нет слоя)",IF(B${r}="INSULATION","Утеплитель "&'Ввод_и_Итоги'!$C$11,${fName}))` };
    styleLabelCell(wsBasement.getCell(`A${r}`));
    wsBasement.getCell(`B${r}`).value = { formula: fMat };
    styleFormulaCell(wsBasement.getCell(`B${r}`), '@');
    wsBasement.getCell(`C${r}`).value = { formula: `IF(B${r}="",0,IF(B${r}="INSULATION",$C$15,${fThk}))` };
    styleFormulaCell(wsBasement.getCell(`C${r}`), '0.000');
    wsBasement.getCell(`D${r}`).value = {
      formula: `IF(B${r}="",0,IF(B${r}="INSULATION",'Ввод_и_Итоги'!$F$50,IF('Ввод_и_Итоги'!$C$51="А",INDEX('Справ_Материалы'!$E$2:$E$${matEndRow},MATCH(B${r},'Справ_Материалы'!$A$2:$A$${matEndRow},0)),INDEX('Справ_Материалы'!$F$2:$F$${matEndRow},MATCH(B${r},'Справ_Материалы'!$A$2:$A$${matEndRow},0)))))`,
    };
    styleFormulaCell(wsBasement.getCell(`D${r}`), '0.0000');
    wsBasement.getCell(`E${r}`).value = { formula: `IF(D${r}>0,ROUND(C${r}/D${r},4),0)` };
    styleFormulaCell(wsBasement.getCell(`E${r}`), '0.000');
    wsBasement.getCell(`F${r}`).value = {
      formula: `IF(B${r}="",0,IF(B${r}="INSULATION",'Ввод_и_Итоги'!$F$51,IF('Ввод_и_Итоги'!$C$51="А",INDEX('Справ_Материалы'!$G$2:$G$${matEndRow},MATCH(B${r},'Справ_Материалы'!$A$2:$A$${matEndRow},0)),INDEX('Справ_Материалы'!$H$2:$H$${matEndRow},MATCH(B${r},'Справ_Материалы'!$A$2:$A$${matEndRow},0)))))`,
    };
    styleFormulaCell(wsBasement.getCell(`F${r}`), '0.00');
    wsBasement.getCell(`G${r}`).value = { formula: `ROUND(E${r}*F${r},3)` };
    styleFormulaCell(wsBasement.getCell(`G${r}`), '0.000');
    wsBasement.getCell(`H${r}`).value = {
      formula: `IF(B${r}="",0,IF(B${r}="INSULATION",'Ввод_и_Итоги'!$F$35,INDEX('Справ_Материалы'!$I$2:$I$${matEndRow},MATCH(B${r},'Справ_Материалы'!$A$2:$A$${matEndRow},0))))`,
    };
    styleFormulaCell(wsBasement.getCell(`H${r}`), '0.000');
    wsBasement.getCell(`I${r}`).value = {
      formula: `IF(H${r}>0,ROUND(C${r}/H${r},3),0)`,
    };
    styleFormulaCell(wsBasement.getCell(`I${r}`), '0.000');
  });

  // Строка 12: Пароизоляция перекрытия ПТП (редактируемые параметры при наличии)
  const bVb = calc.basement.vaporBarrier;
  wsBasement.getRow(12).height = 20;
  wsBasement.getCell('A12').value = bVb
    ? `Пароизоляция: ${bVb.name}`
    : 'Пароизоляция ПТП (не задана — введите R_п в I12 при необходимости)';
  styleLabelCell(wsBasement.getCell('A12'), Boolean(bVb));
  wsBasement.getCell('B12').value = bVb ? 'ПАРОИЗОЛ.' : '';
  styleFormulaCell(wsBasement.getCell('B12'), '@', Boolean(bVb));
  wsBasement.getCell('C12').value = bVb ? +(bVb.thicknessMm / 1000).toFixed(4) : 0;
  styleInputCell(wsBasement.getCell('C12'), '0.0000');
  wsBasement.getCell('D12').value = bVb ? (bVb.lambda ?? 0.2) : 0;
  styleInputCell(wsBasement.getCell('D12'), '0.00');
  wsBasement.getCell('E12').value = { formula: 'IF(AND(C12>0,D12>0),ROUND(C12/D12,4),0)' };
  styleFormulaCell(wsBasement.getCell('E12'), '0.0000');
  wsBasement.getCell('F12').value = bVb ? (bVb.s ?? 4.0) : 0;
  styleInputCell(wsBasement.getCell('F12'), '0.0');
  wsBasement.getCell('G12').value = { formula: 'ROUND(E12*F12,3)' };
  styleFormulaCell(wsBasement.getCell('G12'), '0.000');
  wsBasement.getCell('H12').value = { formula: 'IF(I12>0,C12/I12,0)' };
  styleFormulaCell(wsBasement.getCell('H12'), '0.00000');
  wsBasement.getCell('I12').value = bVb ? bVb.R_p : 0;
  styleInputCell(wsBasement.getCell('I12'), '0.000');

  const baseNonInsRTerms = baseColTriplets
    .map(([, , cD], idx) => {
      const lr = 7 + idx;
      const fThk = `INDEX('Справ_Конструкции'!$${cD}$${baseStartRow}:$${cD}$${baseEndRow},MATCH($B$5,'Справ_Конструкции'!$A$${baseStartRow}:$A$${baseEndRow},0))`;
      return `IF(OR(B${lr}="",B${lr}="INSULATION",D${lr}<=0),0,${fThk}/D${lr})`;
    })
    .join('+');

  const tb = calc.basement.thermalBalance;
  const spBase = 27;
  const rGeo = spBase + 1;
  const rZonesSec = rGeo + 9;
  const rZonesHdr = rGeo + 10;
  const rZonesStart = rGeo + 11;
  const rZonesEnd = rGeo + 14;
  const rZonesTot = rGeo + 15;
  const rNetSec = rGeo + 17;
  const rNetHdr = rGeo + 18;
  const rNetStart = rGeo + 19;
  const rNetEnd = rGeo + 24;
  const rNetTot = rGeo + 25;
  const rBalSec = rGeo + 27;
  const rBalStart = rGeo + 28;

  const spRefs: BasementSpExcelRefs = {
    modeCell: `C${rGeo}`,
    areaFloorCell: `F${rGeo}`,
    longSideCell: `I${rGeo}`,
    shortSideCell: `C${rGeo + 1}`,
    hBaseCell: `F${rGeo + 1}`,
    volCell: `I${rGeo + 1}`,
    rPlinthCell: `C${rGeo + 2}`,
    nAirCell: `F${rGeo + 2}`,
    tOutCell: `I${rGeo + 2}`,
    pActCell: `I${rGeo + 3}`,
    hPlinthAvgCell: `F${rGeo + 5}`,
    areaPlinthCell: `I${rGeo + 5}`,
    z1ModeCell: `C${rGeo + 6}`,
    z1WallHCell: `I${rGeo + 6}`,
    hBuriedCell: `C${rGeo + 7}`,
    w1FloorCell: `I${rGeo + 7}`,
    rZonesStart,
    rZonesEnd,
    rZonesTot,
    rNetStart,
    rNetEnd,
    rNetTot,
    rhoOutCell: `C${rBalStart}`,
    gVentCell: `C${rBalStart + 1}`,
    uPlinthCell: `C${rBalStart + 2}`,
    uFloorCell: `C${rBalStart + 3}`,
    uCeilCell: `C${rBalStart + 4}`,
    balNumCell: `C${rBalStart + 5}`,
    balDenCell: `C${rBalStart + 6}`,
    balTpAutoCell: `C${rBalStart + 7}`,
    balTpManualCell: `F${rBalStart + 7}`,
    balTauAboveCell: `C${rBalStart + 8}`,
    balTauBelowCell: `C${rBalStart + 9}`,
    uCeilMinCell: `C${rBalStart + 10}`,
    balNumMinCell: `C${rBalStart + 11}`,
    balDenMinCell: `C${rBalStart + 12}`,
    balTpMinCell: `C${rBalStart + 13}`,
    rPtpMoistStart: rBalStart + 19,
    rPtpMoistEnd: rBalStart + 30,
  };

  const baseCalcRows: [number, string, string | number, string, string, boolean, boolean][] = [
    [
      13,
      'Минимальное требуемое сопротивление перекрытия R_min.пер = [n·(t_в−t_п.мин)]/(Δt_в.п^норм·α_в.п)',
      calc.cipher.overrides?.R_norm_basement !== undefined
        ? calc.cipher.overrides.R_norm_basement
        : `ROUND($F$17*('Ввод_и_Итоги'!$C$26-$F$15)/(INDEX('Справ_ТипыЗданий'!$I$2:$I$${bTypesEndRow},MATCH('Ввод_и_Итоги'!$C$5,'Справ_ТипыЗданий'!$B$2:$B$${bTypesEndRow},0))*$F$14),2)`,
      '0.00',
      'м²·°C/Вт',
      true,
      false,
    ],
    [14, 'Расчетная толщина утеплителя δ_ут.расч = (R_min.пер − R_без.ут)·λ_ут, м', `ROUND((C13-(1/$F$14+1/$F$16+${baseNonInsRTerms}+E12))*'Ввод_и_Итоги'!$F$50,3)`, '0.000', 'м', false, false],
    [15, 'Принятая толщина утеплителя δ_ут.прин, м', calc.cipher.overrides?.basementInsulationThickness !== undefined ? calc.basement.delta_insulation_adopted : 'IF(C14<=0,0,MAX(0.05,ROUNDUP(C14,2)))', '0.00', 'м', true, true],
    [16, 'Принятое сопротивление перекрытия R_ПТП, м²·°C/Вт', 'IF($F$18="",ROUND(1/$F$14+SUM(E7:E12)+1/$F$16,2),$F$18)', '0.00', 'м²·°C/Вт', true, true],
    [17, 'Суммарное сопротивление паропроницанию R_п.ПТП = 1/37 + ΣR_п.i + 1/77', 'ROUND(1/37+SUM(I7:I12)+1/77,2)', '0.00', 'м²·ч·Па/мг', true, true],
    [18, 'Температура воздуха в подполье t_п, °C (из теплового баланса)', `IF(${spRefs.balTpManualCell}="",${spRefs.balTpAutoCell},${spRefs.balTpManualCell})`, '0.00', '°C', true, true],
    [19, 'Относительная влажность в подполье φ_п, % (редактируемая)', calc.basement.crawlSpaceRH, '0', '%', false, false],
    [20, 'Точка росы в техподполье t_р.п, °C (интерп. Е.1)', excelInterpDewPoint(`(C19/100)*${excelInterpE('C18', e1EndRow)}`, e1EndRow), '0.00', '°C', false, false],
    [21, 'Температурный перепад на полу 1 этажа Δt_в.п, °C', `ROUND(('Ввод_и_Итоги'!$C$26-C18)/(C16*$F$14),2)`, '0.00', '°C', true, false],
    [22, 'Температура поверхности пола 1 этажа τ_в.пол, °C', `ROUND('Ввод_и_Итоги'!$C$26-C21,2)`, '0.00', '°C', true, false],
    [23, 'Температура внутренней поверхности надземного цоколя τ_в^НС, °C', `${spRefs.balTauAboveCell}`, '0.00', '°C', false, false],
    [24, 'Суммарное тепловыделение сетей Σ(t·F/R_из) (СП Прил. К.1), Вт', `ROUND(I${rNetTot},2)`, '0.00', 'Вт', true, false],
    [25, 'Заключение по техническому подполью', `IF(AND(C16>=C13,C18>=$F$15,C21<=INDEX('Справ_ТипыЗданий'!$I$2:$I$${bTypesEndRow},MATCH('Ввод_и_Итоги'!$C$5,'Справ_ТипыЗданий'!$B$2:$B$${bTypesEndRow},0)),C23>C20,${spRefs.balTauBelowCell}>C20,F23>F22,F24>F22),"СООТВЕТСТВУЕТ ✓","ПРОВЕРИТЬ ✗")`, '@', 'СП 2.04.01-2020', true, true],
  ];

  baseCalcRows.forEach(([r, lbl, valOrF, fmt, unit, bold, accent]) => {
    wsBasement.getRow(r).height = 20;
    wsBasement.mergeCells(`A${r}:B${r}`);
    wsBasement.getCell(`A${r}`).value = lbl;
    styleLabelCell(wsBasement.getCell(`A${r}`), bold);
    const cCell = wsBasement.getCell(`C${r}`);
    if (typeof valOrF === 'number') {
      cCell.value = valOrF;
      styleInputCell(cCell, fmt);
    } else {
      cCell.value = { formula: valOrF };
      styleFormulaCell(cCell, fmt, bold, accent);
    }
    wsBasement.mergeCells(`D${r}:E${r}`);
    wsBasement.getCell(`D${r}`).value = unit;
    styleLabelCell(wsBasement.getCell(`D${r}`));
  });

  // Редактируемые параметры ПТП (F14 = α_в.п, F15 = t_п.мин, F16 = α_п, F17 = n, F18 = ручное R_ПТП, F19 = α_в.цок)
  wsBasement.getCell('F14').value = calc.basement.alpha_v;
  styleInputCell(wsBasement.getCell('F14'), '0.0');
  wsBasement.mergeCells('G14:I14');
  wsBasement.getCell('G14').value = 'α_в.п, Вт/(м²·°C) (внутр. верх)';
  styleLabelCell(wsBasement.getCell('G14'));

  wsBasement.getCell('F15').value = calc.basement.t_p_min;
  styleInputCell(wsBasement.getCell('F15'), '0.0');
  wsBasement.mergeCells('G15:I15');
  wsBasement.getCell('G15').value = 't_п.мин, °C (мин. в подполье)';
  styleLabelCell(wsBasement.getCell('G15'));

  wsBasement.getCell('F16').value = calc.basement.alpha_n;
  styleInputCell(wsBasement.getCell('F16'), '0.0');
  wsBasement.mergeCells('G16:I16');
  wsBasement.getCell('G16').value = 'α_п, Вт/(м²·°C) (подполье: 17 схема/ребр., 11 гладк., НЕ 23!)';
  styleLabelCell(wsBasement.getCell('G16'));

  wsBasement.getCell('F17').value = calc.basement.n_crawl_space;
  styleInputCell(wsBasement.getCell('F17'), '0.0');
  wsBasement.mergeCells('G17:I17');
  wsBasement.getCell('G17').value = 'n (коэф. положения перекрытия)';
  styleLabelCell(wsBasement.getCell('G17'));

  wsBasement.getCell('F18').value = calc.cipher.overrides?.basementROverride ?? null;
  styleInputCell(wsBasement.getCell('F18'), '0.00');
  wsBasement.mergeCells('G18:I18');
  wsBasement.getCell('G18').value = 'Ручное R_ПТП, м²·°C/Вт (пусто = авто)';
  styleLabelCell(wsBasement.getCell('G18'));

  wsBasement.getCell('F19').value = calc.basement.alpha_v_plinth;
  styleInputCell(wsBasement.getCell('F19'), '0.0');
  wsBasement.mergeCells('G19:I19');
  wsBasement.getCell('G19').value = `α_в.цок, Вт/(м²·°C) (схема: 17; α_н.цок=${calc.basement.alpha_n_plinth})`;
  styleLabelCell(wsBasement.getCell('G19'));

  wsBasement.getCell('F20').value = {
    formula: `ROUND(MAX(0,$F$17*('Ввод_и_Итоги'!$C$26-C18)/(INDEX('Справ_ТипыЗданий'!$I$2:$I$${bTypesEndRow},MATCH('Ввод_и_Итоги'!$C$5,'Справ_ТипыЗданий'!$B$2:$B$${bTypesEndRow},0))*$F$14)),2)`,
  };
  styleFormulaCell(wsBasement.getCell('F20'), '0.00');
  wsBasement.mergeCells('G20:I20');
  wsBasement.getCell('G20').value = 'R_тр.факт при факт. t_п, м²·°C/Вт';
  styleLabelCell(wsBasement.getCell('G20'));

  wsBasement.getCell('F21').value = {
    formula: `ROUND((F20-(1/$F$14+1/$F$16+${baseNonInsRTerms}+E12))*'Ввод_и_Итоги'!$F$50,3)`,
  };
  styleFormulaCell(wsBasement.getCell('F21'), '0.000', true);
  wsBasement.mergeCells('G21:I21');
  wsBasement.getCell('G21').value = 'δ_ут.факт при теплом подвале, м (можно меньше!)';
  styleLabelCell(wsBasement.getCell('G21'));

  wsBasement.getCell('F22').value = {
    formula: `ROUND((C19/100)*${excelInterpE('C18', e1EndRow)},2)`,
  };
  styleFormulaCell(wsBasement.getCell('F22'), '0.00', true);
  wsBasement.mergeCells('G22:I22');
  wsBasement.getCell('G22').value = 'e_п — парц. давление пара в подвале, Па';
  styleLabelCell(wsBasement.getCell('G22'));

  wsBasement.getCell('F23').value = { formula: excelInterpE('C23', e1EndRow) };
  styleFormulaCell(wsBasement.getCell('F23'), '0.0', true);
  wsBasement.mergeCells('G23:I23');
  wsBasement.getCell('G23').value = 'E(τ_в^НС) — нас. давление надз. цоколя (> e_п), Па';
  styleLabelCell(wsBasement.getCell('G23'));

  wsBasement.getCell('F24').value = { formula: excelInterpE(spRefs.balTauBelowCell, e1EndRow) };
  styleFormulaCell(wsBasement.getCell('F24'), '0.0', true);
  wsBasement.mergeCells('G24:I24');
  wsBasement.getCell('G24').value = 'E(τ_в^НСП) — нас. давление подз. цоколя (> e_п), Па';
  styleLabelCell(wsBasement.getCell('G24'));

  wsBasement.mergeCells('F25:I25');
  wsBasement.getCell('F25').value = 'При теплом подполье (t_п > t_п.мин) δ_ут в C15 можно уменьшить!';
  styleLabelCell(wsBasement.getCell('F25'));

  // =========================================================================
  // 7.3. РАЗДЕЛ 2 НА ЛИСТЕ «Подполье_ПТП»: ПОЛНЫЙ РАСЧЕТ ПО СП 2.04.01-2020 (ПРИЛ. К.1)
  // Геометрия плана L×B, активные стены, отметки углов, высота 1-й зоны по стене,
  // 4 зоны пола по грунту, цилиндрические сети (СО/ГВС/ТС с d_вн), полный тепловой баланс и τ_в^НС/τ_в^НСП
  // =========================================================================
  styleSectionRow(
    wsBasement,
    spBase,
    9,
    '2. ТЕПЛОВОЙ БАЛАНС ПОДПОЛЬЯ ПО СП 2.04.01-2020 (ПРИЛ. К.1): ПЛАН L×B, ЦОКОЛЬ, 4 ЗОНЫ ПОЛА, СЕТИ СО/ГВС/ТС И БАЛАНС'
  );

  // Строки rGeo..rGeo+7: Геометрия, активные стены, отметки углов и параметры 1-й зоны
  const zone1ModeText =
    tb.zone1WallHeightMode === 'plinth'
      ? 'По цоколю'
      : tb.zone1WallHeightMode === 'none'
      ? 'Нет (0 м)'
      : tb.zone1WallHeightMode === 'custom'
      ? 'Вручную'
      : 'По заглублению';

  // rGeo + 0: Методика, F_пол, L
  wsBasement.getRow(rGeo).height = 20;
  wsBasement.mergeCells(`A${rGeo}:B${rGeo}`);
  wsBasement.getCell(`A${rGeo}`).value = 'Методика теплового баланса:';
  styleLabelCell(wsBasement.getCell(`A${rGeo}`), true);
  wsBasement.getCell(`C${rGeo}`).value = 'СП 2.04.01 (Прил. К.1)';
  styleFormulaCell(wsBasement.getCell(`C${rGeo}`), '@', true, true);
  wsBasement.mergeCells(`D${rGeo}:E${rGeo}`);
  wsBasement.getCell(`D${rGeo}`).value =
    tb.dimensionInputMode === 'two_sides'
      ? 'Площадь пола F_пол = L·B, м²:'
      : 'Площадь пола подвала F_пол, м²:';
  styleLabelCell(wsBasement.getCell(`D${rGeo}`));
  if (tb.dimensionInputMode === 'two_sides') {
    wsBasement.getCell(`F${rGeo}`).value = { formula: `ROUND(${spRefs.longSideCell}*${spRefs.shortSideCell},2)` };
    styleFormulaCell(wsBasement.getCell(`F${rGeo}`), '0.0', true);
  } else {
    wsBasement.getCell(`F${rGeo}`).value = tb.floorArea;
    styleInputCell(wsBasement.getCell(`F${rGeo}`), '0.0');
  }
  wsBasement.mergeCells(`G${rGeo}:H${rGeo}`);
  wsBasement.getCell(`G${rGeo}`).value = 'Сторона L, м:';
  styleLabelCell(wsBasement.getCell(`G${rGeo}`));
  wsBasement.getCell(`I${rGeo}`).value = tb.longSide;
  styleInputCell(wsBasement.getCell(`I${rGeo}`), '0.0');

  // rGeo + 1: B, H_под, V_п
  wsBasement.getRow(rGeo + 1).height = 20;
  wsBasement.mergeCells(`A${rGeo + 1}:B${rGeo + 1}`);
  wsBasement.getCell(`A${rGeo + 1}`).value =
    tb.dimensionInputMode === 'two_sides'
      ? 'Вторая сторона B, м (ввод):'
      : 'Вторая сторона B = F_пол / L, м:';
  styleLabelCell(wsBasement.getCell(`A${rGeo + 1}`), true);
  if (tb.dimensionInputMode === 'two_sides') {
    wsBasement.getCell(`C${rGeo + 1}`).value = tb.shortSide;
    styleInputCell(wsBasement.getCell(`C${rGeo + 1}`), '0.00');
  } else {
    wsBasement.getCell(`C${rGeo + 1}`).value = { formula: `ROUND(${spRefs.areaFloorCell}/MAX(0.1,${spRefs.longSideCell}),2)` };
    styleFormulaCell(wsBasement.getCell(`C${rGeo + 1}`), '0.00', true);
  }
  wsBasement.mergeCells(`D${rGeo + 1}:E${rGeo + 1}`);
  wsBasement.getCell(`D${rGeo + 1}`).value = 'Высота подвала H_под, м:';
  styleLabelCell(wsBasement.getCell(`D${rGeo + 1}`));
  wsBasement.getCell(`F${rGeo + 1}`).value = tb.basementHeight;
  styleInputCell(wsBasement.getCell(`F${rGeo + 1}`), '0.00');
  wsBasement.mergeCells(`G${rGeo + 1}:H${rGeo + 1}`);
  wsBasement.getCell(`G${rGeo + 1}`).value = 'Объем подвала V_п = F_пол·H_под, м³:';
  styleLabelCell(wsBasement.getCell(`G${rGeo + 1}`));
  wsBasement.getCell(`I${rGeo + 1}`).value = { formula: `ROUND(${spRefs.areaFloorCell}*${spRefs.hBaseCell},1)` };
  styleFormulaCell(wsBasement.getCell(`I${rGeo + 1}`), '0.0', true);

  // rGeo + 2: R_цок, n_а, t_н
  wsBasement.getRow(rGeo + 2).height = 20;
  wsBasement.mergeCells(`A${rGeo + 2}:B${rGeo + 2}`);
  wsBasement.getCell(`A${rGeo + 2}`).value = `R_цок (α_в.цок=${calc.basement.alpha_v_plinth}, α_н.цок=${calc.basement.alpha_n_plinth}), м²·°C/Вт:`;
  styleLabelCell(wsBasement.getCell(`A${rGeo + 2}`), true);
  wsBasement.getCell(`C${rGeo + 2}`).value = tb.R_plinth;
  styleInputCell(wsBasement.getCell(`C${rGeo + 2}`), '0.00');
  wsBasement.mergeCells(`D${rGeo + 2}:E${rGeo + 2}`);
  wsBasement.getCell(`D${rGeo + 2}`).value = 'Кратность воздухообмена n_а, 1/ч:';
  styleLabelCell(wsBasement.getCell(`D${rGeo + 2}`));
  wsBasement.getCell(`F${rGeo + 2}`).value = tb.airExchangeRate;
  styleInputCell(wsBasement.getCell(`F${rGeo + 2}`), '0.00');
  wsBasement.mergeCells(`G${rGeo + 2}:H${rGeo + 2}`);
  wsBasement.getCell(`G${rGeo + 2}`).value = 'Расчетная t_н (холодн. пятидневка 0,92), °C:';
  styleLabelCell(wsBasement.getCell(`G${rGeo + 2}`));
  wsBasement.getCell(`I${rGeo + 2}`).value = { formula: "'Ввод_и_Итоги'!$F$11" };
  styleFormulaCell(wsBasement.getCell(`I${rGeo + 2}`), '0.0', true);

  // rGeo + 3: Активные наружные несущие стены (1 = учитывать, 0 = смежная/ненесущая) и активный периметр P_акт
  const wTopCell = `B${rGeo + 3}`;
  const wBotCell = `D${rGeo + 3}`;
  const wLeftCell = `F${rGeo + 3}`;
  const wRightCell = `H${rGeo + 3}`;
  wsBasement.getRow(rGeo + 3).height = 20;
  wsBasement.getCell(`A${rGeo + 3}`).value = 'Несущие наруж. стены (1=да,0=нет): Верх (L)';
  styleLabelCell(wsBasement.getCell(`A${rGeo + 3}`));
  wsBasement.getCell(wTopCell).value = tb.activeWalls.top ? 1 : 0;
  styleInputCell(wsBasement.getCell(wTopCell), '0');
  wsBasement.getCell(`C${rGeo + 3}`).value = 'Низ (L):';
  styleLabelCell(wsBasement.getCell(`C${rGeo + 3}`));
  wsBasement.getCell(wBotCell).value = tb.activeWalls.bottom ? 1 : 0;
  styleInputCell(wsBasement.getCell(wBotCell), '0');
  wsBasement.getCell(`E${rGeo + 3}`).value = 'Лево (B):';
  styleLabelCell(wsBasement.getCell(`E${rGeo + 3}`));
  wsBasement.getCell(wLeftCell).value = tb.activeWalls.left ? 1 : 0;
  styleInputCell(wsBasement.getCell(wLeftCell), '0');
  wsBasement.getCell(`G${rGeo + 3}`).value = 'Право (B) / P_акт:';
  styleLabelCell(wsBasement.getCell(`G${rGeo + 3}`));
  wsBasement.getCell(wRightCell).value = tb.activeWalls.right ? 1 : 0;
  styleInputCell(wsBasement.getCell(wRightCell), '0');
  wsBasement.getCell(spRefs.pActCell).value = {
    formula: `ROUND((${wTopCell}+${wBotCell})*${spRefs.longSideCell}+(${wLeftCell}+${wRightCell})*${spRefs.shortSideCell},2)`,
  };
  styleFormulaCell(wsBasement.getCell(spRefs.pActCell), '0.00" м"', true);

  // rGeo + 4: Отметки углов цоколя h_1..h_4 и средневзвешенная высота цоколя по активным стенам
  const h1Cell = `B${rGeo + 4}`;
  const h2Cell = `D${rGeo + 4}`;
  const h3Cell = `F${rGeo + 4}`;
  const h4Cell = `H${rGeo + 4}`;
  const hPlinthCalcCell = `I${rGeo + 4}`;
  wsBasement.getRow(rGeo + 4).height = 20;
  wsBasement.getCell(`A${rGeo + 4}`).value = 'Отметки цоколя углов (м): Угол 1 (верх-лев) h₁';
  styleLabelCell(wsBasement.getCell(`A${rGeo + 4}`));
  wsBasement.getCell(h1Cell).value = tb.cornerHeights.tl;
  styleInputCell(wsBasement.getCell(h1Cell), '0.00');
  wsBasement.getCell(`C${rGeo + 4}`).value = 'Угол 2 h₂:';
  styleLabelCell(wsBasement.getCell(`C${rGeo + 4}`));
  wsBasement.getCell(h2Cell).value = tb.cornerHeights.tr;
  styleInputCell(wsBasement.getCell(h2Cell), '0.00');
  wsBasement.getCell(`E${rGeo + 4}`).value = 'Угол 3 h₃:';
  styleLabelCell(wsBasement.getCell(`E${rGeo + 4}`));
  wsBasement.getCell(h3Cell).value = tb.cornerHeights.br;
  styleInputCell(wsBasement.getCell(h3Cell), '0.00');
  wsBasement.getCell(`G${rGeo + 4}`).value = 'Угол 4 h₄ / h_расч:';
  styleLabelCell(wsBasement.getCell(`G${rGeo + 4}`));
  wsBasement.getCell(h4Cell).value = tb.cornerHeights.bl;
  styleInputCell(wsBasement.getCell(h4Cell), '0.00');
  wsBasement.getCell(hPlinthCalcCell).value = {
    formula: `IF(${spRefs.pActCell}>0,ROUND((${wTopCell}*${spRefs.longSideCell}*(${h1Cell}+${h2Cell})/2+${wRightCell}*${spRefs.shortSideCell}*(${h2Cell}+${h3Cell})/2+${wBotCell}*${spRefs.longSideCell}*(${h3Cell}+${h4Cell})/2+${wLeftCell}*${spRefs.shortSideCell}*(${h4Cell}+${h1Cell})/2)/${spRefs.pActCell},2),ROUND((${h1Cell}+${h2Cell}+${h3Cell}+${h4Cell})/4,2))`,
  };
  styleFormulaCell(wsBasement.getCell(hPlinthCalcCell), '0.00', true);

  // rGeo + 5: Ручная h_цок, принятая h_цок.ср, площадь надземного цоколя F_цок
  const hPlinthManualCell = `C${rGeo + 5}`;
  wsBasement.getRow(rGeo + 5).height = 20;
  wsBasement.mergeCells(`A${rGeo + 5}:B${rGeo + 5}`);
  wsBasement.getCell(`A${rGeo + 5}`).value = 'Ручная высота цоколя (пусто = по углам), м:';
  styleLabelCell(wsBasement.getCell(`A${rGeo + 5}`));
  wsBasement.getCell(hPlinthManualCell).value = tb.isPlinthHeightManual ? tb.h_plinth_avg : null;
  styleInputCell(wsBasement.getCell(hPlinthManualCell), '0.00');
  wsBasement.mergeCells(`D${rGeo + 5}:E${rGeo + 5}`);
  wsBasement.getCell(`D${rGeo + 5}`).value = 'Принятая высота цоколя h_цок.ср, м:';
  styleLabelCell(wsBasement.getCell(`D${rGeo + 5}`), true);
  wsBasement.getCell(spRefs.hPlinthAvgCell).value = {
    formula: `IF(${hPlinthManualCell}="",${hPlinthCalcCell},${hPlinthManualCell})`,
  };
  styleFormulaCell(wsBasement.getCell(spRefs.hPlinthAvgCell), '0.00', true, true);
  wsBasement.mergeCells(`G${rGeo + 5}:H${rGeo + 5}`);
  wsBasement.getCell(`G${rGeo + 5}`).value = 'Площадь надземного цоколя F_цок, м²:';
  styleLabelCell(wsBasement.getCell(`G${rGeo + 5}`), true);
  wsBasement.getCell(spRefs.areaPlinthCell).value = {
    formula: `ROUND(${spRefs.hPlinthAvgCell}*${spRefs.pActCell},2)`,
  };
  styleFormulaCell(wsBasement.getCell(spRefs.areaPlinthCell), '0.00', true);

  // rGeo + 6: Режим высоты 1-й зоны по стене, ручная h_1.ст и принятая h_1.ст
  const z1CustomCell = `F${rGeo + 6}`;
  wsBasement.getRow(rGeo + 6).height = 20;
  wsBasement.mergeCells(`A${rGeo + 6}:B${rGeo + 6}`);
  wsBasement.getCell(`A${rGeo + 6}`).value = 'Высота 1-й зоны по стене (режим):';
  styleLabelCell(wsBasement.getCell(`A${rGeo + 6}`), true);
  wsBasement.getCell(spRefs.z1ModeCell).value = zone1ModeText;
  styleInputCell(wsBasement.getCell(spRefs.z1ModeCell), '@');
  wsBasement.getCell(spRefs.z1ModeCell).dataValidation = {
    type: 'list',
    allowBlank: false,
    formulae: ['"По заглублению,По цоколю,Нет (0 м),Вручную"'],
  };
  wsBasement.mergeCells(`D${rGeo + 6}:E${rGeo + 6}`);
  wsBasement.getCell(`D${rGeo + 6}`).value = 'Ручная высота 1-й зоны по стене h_1.ст, м:';
  styleLabelCell(wsBasement.getCell(`D${rGeo + 6}`));
  wsBasement.getCell(z1CustomCell).value = tb.zone1WallHeightMode === 'custom' ? tb.zone1WallHeight : tb.h_buried;
  styleInputCell(wsBasement.getCell(z1CustomCell), '0.00');
  wsBasement.mergeCells(`G${rGeo + 6}:H${rGeo + 6}`);
  wsBasement.getCell(`G${rGeo + 6}`).value = 'Принятая h_1.ст (начало 1-й зоны), м:';
  styleLabelCell(wsBasement.getCell(`G${rGeo + 6}`), true);
  wsBasement.getCell(spRefs.z1WallHCell).value = {
    formula: `ROUND(IF(${spRefs.z1ModeCell}="По цоколю",${spRefs.hPlinthAvgCell},IF(${spRefs.z1ModeCell}="Нет (0 м)",0,IF(${spRefs.z1ModeCell}="Вручную",MAX(0,${z1CustomCell}),MAX(0,${spRefs.hBaseCell}-${spRefs.hPlinthAvgCell})))),2)`,
  };
  styleFormulaCell(wsBasement.getCell(spRefs.z1WallHCell), '0.00', true, true);

  // rGeo + 7: Заглубление h_загл, счетчики nL/nB и ширина 1-й зоны по полу w_1 = MAX(0, 2 - h_1.ст)
  const nLCell = `F${rGeo + 7}`;
  const nBCell = `G${rGeo + 7}`;
  wsBasement.getRow(rGeo + 7).height = 20;
  wsBasement.mergeCells(`A${rGeo + 7}:B${rGeo + 7}`);
  wsBasement.getCell(`A${rGeo + 7}`).value = 'Заглубление подвала h_загл = H_под − h_цок.ср, м:';
  styleLabelCell(wsBasement.getCell(`A${rGeo + 7}`));
  wsBasement.getCell(spRefs.hBuriedCell).value = {
    formula: `ROUND(MAX(0,${spRefs.hBaseCell}-${spRefs.hPlinthAvgCell}),2)`,
  };
  styleFormulaCell(wsBasement.getCell(spRefs.hBuriedCell), '0.00');
  wsBasement.mergeCells(`D${rGeo + 7}:E${rGeo + 7}`);
  wsBasement.getCell(`D${rGeo + 7}`).value = 'Активных длинных nL / коротких nB:';
  styleLabelCell(wsBasement.getCell(`D${rGeo + 7}`));
  wsBasement.getCell(nLCell).value = { formula: `${wTopCell}+${wBotCell}` };
  styleFormulaCell(wsBasement.getCell(nLCell), '0');
  wsBasement.getCell(nBCell).value = { formula: `${wLeftCell}+${wRightCell}` };
  styleFormulaCell(wsBasement.getCell(nBCell), '0');
  wsBasement.getCell(`H${rGeo + 7}`).value = 'Ширина w₁ по полу:';
  styleLabelCell(wsBasement.getCell(`H${rGeo + 7}`), true);
  wsBasement.getCell(spRefs.w1FloorCell).value = { formula: `ROUND(MAX(0,2-${spRefs.z1WallHCell}),2)` };
  styleFormulaCell(wsBasement.getCell(spRefs.w1FloorCell), '0.00" м"', true, true);

  // Блок 2.2: Таблица 4 зон пола по грунту (СП 2.04.01-2020)
  styleSectionRow(wsBasement, rZonesSec, 9, '2.2. РАСЧЕТ 4 ЗОН ПОЛА ПО ГРУНТУ (ШИРИНА КАЖДОЙ ЗОНЫ 2,0 М, С УЧЕТОМ h_1.ст И АКТИВНЫХ СТЕН)');
  styleTableHeader(wsBasement, rZonesHdr, [
    'Зона пола', 'R_i, м²·°C/Вт', 'h_ст, м', 'w_i (пол), м', 'F_стена, м²', 'F_пол, м²', 'F_i, м²', 'F_i / R_i, Вт/°C', 'Область зоны',
  ]);
  const zoneRValues = [2.1, 4.3, 8.6, 14.2];
  const zoneNotes = ['Полоса 0–2 м от наруж. стен', 'Полоса 2–4 м', 'Полоса 4–6 м', 'Оставшееся ядро > 6 м'];
  zoneRValues.forEach((rVal, idx) => {
    const z = idx + 1;
    const rr = rZonesStart + idx;
    wsBasement.getRow(rr).height = 20;
    wsBasement.getCell(`A${rr}`).value = `Зона ${z}`;
    styleLabelCell(wsBasement.getCell(`A${rr}`), true);
    wsBasement.getCell(`B${rr}`).value = rVal;
    styleFormulaCell(wsBasement.getCell(`B${rr}`), '0.0', true);

    if (z <= 3) {
      const sStart = 2 * (z - 1);
      const sEnd = 2 * z;
      const off0 = `MAX(0,${sStart}-${spRefs.z1WallHCell})`;
      const off1 = `MAX(0,${sEnd}-${spRefs.z1WallHCell})`;
      wsBasement.getCell(`C${rr}`).value = {
        formula: `ROUND(MAX(0,MIN(${sEnd},${spRefs.z1WallHCell})-MIN(${sStart},${spRefs.z1WallHCell})),2)`,
      };
      wsBasement.getCell(`D${rr}`).value = {
        formula: `ROUND(MAX(0,${off1}-${off0}),2)`,
      };
      wsBasement.getCell(`E${rr}`).value = { formula: `ROUND(C${rr}*${spRefs.pActCell},2)` };
      wsBasement.getCell(`F${rr}`).value = {
        formula: `ROUND(MAX(0,MAX(0,${spRefs.longSideCell}-${nBCell}*${off0})*MAX(0,${spRefs.shortSideCell}-${nLCell}*${off0})-MAX(0,${spRefs.longSideCell}-${nBCell}*${off1})*MAX(0,${spRefs.shortSideCell}-${nLCell}*${off1})),2)`,
      };
    } else {
      const off4 = `MAX(0,6-${spRefs.z1WallHCell})`;
      wsBasement.getCell(`C${rr}`).value = { formula: `ROUND(MAX(0,${spRefs.z1WallHCell}-6),2)` };
      wsBasement.getCell(`D${rr}`).value = {
        formula: `ROUND(MIN(MAX(0,${spRefs.longSideCell}-${nBCell}*${off4}),MAX(0,${spRefs.shortSideCell}-${nLCell}*${off4})),2)`,
      };
      wsBasement.getCell(`E${rr}`).value = { formula: `ROUND(C${rr}*${spRefs.pActCell},2)` };
      wsBasement.getCell(`F${rr}`).value = {
        formula: `ROUND(MAX(0,${spRefs.longSideCell}-${nBCell}*${off4})*MAX(0,${spRefs.shortSideCell}-${nLCell}*${off4}),2)`,
      };
    }
    styleFormulaCell(wsBasement.getCell(`C${rr}`), '0.00');
    styleFormulaCell(wsBasement.getCell(`D${rr}`), '0.00');
    styleFormulaCell(wsBasement.getCell(`E${rr}`), '0.00');
    styleFormulaCell(wsBasement.getCell(`F${rr}`), '0.00');
    wsBasement.getCell(`G${rr}`).value = { formula: `ROUND(E${rr}+F${rr},2)` };
    styleFormulaCell(wsBasement.getCell(`G${rr}`), '0.00', true);
    wsBasement.getCell(`H${rr}`).value = { formula: `ROUND(G${rr}/B${rr},3)` };
    styleFormulaCell(wsBasement.getCell(`H${rr}`), '0.000', true);
    wsBasement.getCell(`I${rr}`).value = zoneNotes[idx];
    styleLabelCell(wsBasement.getCell(`I${rr}`));
  });

  // Итого по 4 зонам пола
  wsBasement.getRow(rZonesTot).height = 22;
  wsBasement.mergeCells(`A${rZonesTot}:D${rZonesTot}`);
  wsBasement.getCell(`A${rZonesTot}`).value = 'ИТОГО ПО 4 ЗОНАМ (ΣF_i, Σ(F_i/R_i), приведенное R_пол = ΣF_i / Σ(F_i/R_i)):';
  styleLabelCell(wsBasement.getCell(`A${rZonesTot}`), true);
  wsBasement.getCell(`E${rZonesTot}`).value = { formula: `ROUND(SUM(E${rZonesStart}:E${rZonesEnd}),2)` };
  styleFormulaCell(wsBasement.getCell(`E${rZonesTot}`), '0.00', true);
  wsBasement.getCell(`F${rZonesTot}`).value = { formula: `ROUND(SUM(F${rZonesStart}:F${rZonesEnd}),2)` };
  styleFormulaCell(wsBasement.getCell(`F${rZonesTot}`), '0.00', true);
  wsBasement.getCell(`G${rZonesTot}`).value = { formula: `ROUND(SUM(G${rZonesStart}:G${rZonesEnd}),2)` };
  styleFormulaCell(wsBasement.getCell(`G${rZonesTot}`), '0.00', true, true);
  wsBasement.getCell(`H${rZonesTot}`).value = { formula: `ROUND(SUM(H${rZonesStart}:H${rZonesEnd}),3)` };
  styleFormulaCell(wsBasement.getCell(`H${rZonesTot}`), '0.000', true, true);
  wsBasement.getCell(`I${rZonesTot}`).value = { formula: `ROUND(IF(H${rZonesTot}>0,G${rZonesTot}/H${rZonesTot},14.2),2)` };
  styleFormulaCell(wsBasement.getCell(`I${rZonesTot}`), '0.00', true, true);

  // Блок 2.3: Инженерные сети СО, ГВС, ТС (СП 2.04.01 Прил. К.1, внутренний диаметр d_вн, r_нар = d_вн/2 + δ_из)
  styleSectionRow(wsBasement, rNetSec, 9, '2.3. ИНЖЕНЕРНЫЕ СЕТИ В ПОДПОЛЬЕ (СО, ГВС, ТС — СП 2.04.01 ПРИЛ. К.1, ВНУТР. ДИАМЕТР d_вн)');
  styleTableHeader(wsBasement, rNetHdr, [
    'Сеть / ветвь', 'Вкл (1/0)', 'Длина l, м', 't_т, °C', 'd_вн, мм', 'δ_из, мм', 'λ_из', 'F / R_из, Вт/°C', 't·(F/R_из), Вт',
  ]);
  styleTableHeader(wsBasement, rNetHdr, ['r_нар, м', 'R_из, м²·°C/Вт', 'F_тр, м²'], 11);

  interface ExcelNetBranchInit {
    label: string;
    enabled: number;
    length: number;
    temp: number;
    dInner: number;
    insThk: number;
    insLambda: number;
  }
  const netBranchInits: ExcelNetBranchInit[] = [];
  tb.networks.forEach((n) => {
    const cfg = n.config;
    if (cfg.contourMode === 'split') {
      netBranchInits.push({
        label: `${cfg.shortName} (подача)`,
        enabled: cfg.enabled ? 1 : 0,
        length: n.l_supply,
        temp: cfg.t_supply,
        dInner: cfg.diameterMm,
        insThk: cfg.insulationThicknessMm,
        insLambda: cfg.insulationLambda,
      });
      netBranchInits.push({
        label: `${cfg.shortName} (обратка)`,
        enabled: cfg.enabled ? 1 : 0,
        length: n.l_return,
        temp: cfg.t_return,
        dInner: cfg.diameterMm,
        insThk: cfg.insulationThicknessMm,
        insLambda: cfg.insulationLambda,
      });
    } else {
      netBranchInits.push({
        label: `${cfg.shortName} (одиночный контур)`,
        enabled: cfg.enabled ? 1 : 0,
        length: n.l_supply,
        temp: cfg.t_supply,
        dInner: cfg.diameterMm,
        insThk: cfg.insulationThicknessMm,
        insLambda: cfg.insulationLambda,
      });
      netBranchInits.push({
        label: `${cfg.shortName} (обратка — нет, один. контур)`,
        enabled: 0,
        length: 0,
        temp: cfg.t_return,
        dInner: cfg.diameterMm,
        insThk: cfg.insulationThicknessMm,
        insLambda: cfg.insulationLambda,
      });
    }
  });

  netBranchInits.slice(0, 6).forEach((br, idx) => {
    const rr = rNetStart + idx;
    wsBasement.getRow(rr).height = 20;
    wsBasement.getCell(`A${rr}`).value = br.label;
    styleLabelCell(wsBasement.getCell(`A${rr}`), br.enabled === 1 && br.length > 0);
    wsBasement.getCell(`B${rr}`).value = br.enabled;
    styleInputCell(wsBasement.getCell(`B${rr}`), '0');
    wsBasement.getCell(`C${rr}`).value = br.length;
    styleInputCell(wsBasement.getCell(`C${rr}`), '0.0');
    wsBasement.getCell(`D${rr}`).value = br.temp;
    styleInputCell(wsBasement.getCell(`D${rr}`), '0');
    wsBasement.getCell(`E${rr}`).value = br.dInner;
    styleInputCell(wsBasement.getCell(`E${rr}`), '0');
    wsBasement.getCell(`F${rr}`).value = br.insThk;
    styleInputCell(wsBasement.getCell(`F${rr}`), '0');
    wsBasement.getCell(`G${rr}`).value = br.insLambda;
    styleInputCell(wsBasement.getCell(`G${rr}`), '0.000');

    // Вспомогательные расчетные колонки K, L, M: r_нар = (d_вн/2 + δ_из)/1000, R_из = δ_из/λ_из + 1/6, F = 2π·r_нар·l
    wsBasement.getCell(`K${rr}`).value = { formula: `ROUND((E${rr}/2+F${rr})/1000,4)` };
    styleFormulaCell(wsBasement.getCell(`K${rr}`), '0.0000');
    wsBasement.getCell(`L${rr}`).value = { formula: `IF(G${rr}>0,ROUND((F${rr}/1000)/G${rr}+1/6,2),0)` };
    styleFormulaCell(wsBasement.getCell(`L${rr}`), '0.00');
    wsBasement.getCell(`M${rr}`).value = { formula: `IF(OR(B${rr}=0,C${rr}<=0),0,ROUND(2*PI()*K${rr}*C${rr},2))` };
    styleFormulaCell(wsBasement.getCell(`M${rr}`), '0.00');

    wsBasement.getCell(`H${rr}`).value = {
      formula: `IF(OR(B${rr}=0,C${rr}<=0,G${rr}<=0),0,ROUND((2*PI()*((E${rr}/2+F${rr})/1000)*C${rr})/((F${rr}/1000)/G${rr}+1/6),3))`,
    };
    styleFormulaCell(wsBasement.getCell(`H${rr}`), '0.000', true);
    wsBasement.getCell(`I${rr}`).value = { formula: `ROUND(D${rr}*H${rr},2)` };
    styleFormulaCell(wsBasement.getCell(`I${rr}`), '0.00', true);
  });

  wsBasement.getRow(rNetTot).height = 22;
  wsBasement.mergeCells(`A${rNetTot}:G${rNetTot}`);
  wsBasement.getCell(`A${rNetTot}`).value = 'ИТОГО ПО АКТИВНЫМ ИНЖЕНЕРНЫМ СЕТЯМ (Σ(F/R_из) и Σ(t·F/R_из)):';
  styleLabelCell(wsBasement.getCell(`A${rNetTot}`), true);
  wsBasement.getCell(`H${rNetTot}`).value = { formula: `ROUND(SUM(H${rNetStart}:H${rNetEnd}),3)` };
  styleFormulaCell(wsBasement.getCell(`H${rNetTot}`), '0.000', true, true);
  wsBasement.getCell(`I${rNetTot}`).value = { formula: `ROUND(SUM(I${rNetStart}:I${rNetEnd}),2)` };
  styleFormulaCell(wsBasement.getCell(`I${rNetTot}`), '0.00', true, true);
  wsBasement.getCell(`K${rNetTot}`).value = 'ΣF_тр =';
  styleLabelCell(wsBasement.getCell(`K${rNetTot}`), true);
  wsBasement.mergeCells(`L${rNetTot}:M${rNetTot}`);
  wsBasement.getCell(`L${rNetTot}`).value = { formula: `ROUND(SUM(M${rNetStart}:M${rNetEnd}),2)` };
  styleFormulaCell(wsBasement.getCell(`L${rNetTot}`), '0.00" м²"', true);

  // Блок 2.4: Полный тепловой баланс подполья (2 баланса: с R_min.пер и с учетом утеплителя R_ПТП) и проверка конденсации на цоколе
  styleSectionRow(wsBasement, rBalSec, 9, '2.4. ТЕПЛОВОЙ БАЛАНС ПОДПОЛЬЯ (2 БАЛАНСА: №1 С R_min.пер И №2 С УЧЕТОМ УТЕПЛИТЕЛЯ R_ПТП) И КОНДЕНСАЦИЯ НА ЦОКОЛЕ');
  const balRows: [number, string, string, string, string, boolean, boolean][] = [
    [rBalStart + 0, 'Плотность наружного воздуха ρ_н = 353 / (273 + t_н)', `ROUND(353/(273+${spRefs.tOutCell}),2)`, '0.00', 'кг/м³', false, false],
    [rBalStart + 1, 'Вентиляционная проводимость G_вент = 0,28·V_п·n_а·1,0·ρ_н', `ROUND(0.28*${spRefs.volCell}*${spRefs.nAirCell}*1*${spRefs.rhoOutCell},2)`, '0.00', 'Вт/°C', false, false],
    [rBalStart + 2, 'Проводимость надземного цоколя U_цок = F_цок / R_цок', `ROUND(${spRefs.areaPlinthCell}/${spRefs.rPlinthCell},3)`, '0.000', 'Вт/°C', false, false],
    [rBalStart + 3, 'Проводимость пола по грунту U_пол = Σ(F_i / R_i)', `H${rZonesTot}`, '0.000', 'Вт/°C', false, false],
    [rBalStart + 4, 'Баланс №2 (с утеплителем): проводимость перекрытия U_пер(2) = F_пол / R_ПТП', `ROUND(${spRefs.areaFloorCell}/MAX(0.1,C16),3)`, '0.000', 'Вт/°C', false, false],
    [
      rBalStart + 5,
      'Баланс №2 (с утеплителем): числитель уравнения теплового баланса Числ(2)',
      `ROUND(${spRefs.tOutCell}*(${spRefs.uPlinthCell}+${spRefs.uFloorCell}+${spRefs.gVentCell})+'Ввод_и_Итоги'!$C$26*${spRefs.uCeilCell}+I${rNetTot},2)`,
      '0.00',
      'Вт',
      true,
      false,
    ],
    [
      rBalStart + 6,
      'Баланс №2 (с утеплителем): знаменатель уравнения теплового баланса Знам(2)',
      `ROUND(${spRefs.uPlinthCell}+${spRefs.uFloorCell}+${spRefs.gVentCell}+${spRefs.uCeilCell}+H${rNetTot},3)`,
      '0.000',
      'Вт/°C',
      true,
      false,
    ],
    [
      rBalStart + 7,
      'Баланс №2 (окончательный с учетом утеплителя R_ПТП): t_п(2) = Числ(2) / Знам(2)',
      `IF(${spRefs.balDenCell}>0,ROUND(${spRefs.balNumCell}/${spRefs.balDenCell},2),5)`,
      '0.00',
      '°C (авто)',
      true,
      true,
    ],
    [
      rBalStart + 8,
      'Температура внутренней поверхности надземного цоколя τ_в^НС (α_в.цок=F19, R_цок)',
      `ROUND(C18-(C18-${spRefs.tOutCell})/($F$19*${spRefs.rPlinthCell}),2)`,
      '0.00',
      '°C (> t_р.п)',
      true,
      false,
    ],
    [
      rBalStart + 9,
      'Температура внутренней поверхности подземной части τ_в^НСП (α_в.цок=F19, R_1=2,1)',
      `ROUND(C18-(C18-${spRefs.tOutCell})/($F$19*2.1),2)`,
      '0.00',
      '°C (> t_р.п)',
      true,
      false,
    ],
    [
      rBalStart + 10,
      'Баланс №1 (предварительный с R_min.пер = C13): проводимость U_пер(1) = F_пол / R_min.пер',
      `ROUND(${spRefs.areaFloorCell}/MAX(0.1,C13),3)`,
      '0.000',
      'Вт/°C',
      false,
      false,
    ],
    [
      rBalStart + 11,
      'Баланс №1 (предварительный с R_min.пер): числитель уравнения баланса Числ(1)',
      `ROUND(${spRefs.tOutCell}*(${spRefs.uPlinthCell}+${spRefs.uFloorCell}+${spRefs.gVentCell})+'Ввод_и_Итоги'!$C$26*${spRefs.uCeilMinCell}+I${rNetTot},2)`,
      '0.00',
      'Вт',
      true,
      false,
    ],
    [
      rBalStart + 12,
      'Баланс №1 (предварительный с R_min.пер): знаменатель уравнения баланса Знам(1)',
      `ROUND(${spRefs.uPlinthCell}+${spRefs.uFloorCell}+${spRefs.gVentCell}+${spRefs.uCeilMinCell}+H${rNetTot},3)`,
      '0.000',
      'Вт/°C',
      true,
      false,
    ],
    [
      rBalStart + 13,
      'Баланс №1 (предварительный с R_min.пер): температура воздуха t_п(1) = Числ(1) / Знам(1)',
      `IF(${spRefs.balDenMinCell}>0,ROUND(${spRefs.balNumMinCell}/${spRefs.balDenMinCell},2),5)`,
      '0.00',
      '°C (при R_min)',
      true,
      true,
    ],
  ];

  balRows.forEach(([rr, lbl, formula, fmt, unit, bold, accent]) => {
    wsBasement.getRow(rr).height = 20;
    wsBasement.mergeCells(`A${rr}:B${rr}`);
    wsBasement.getCell(`A${rr}`).value = lbl;
    styleLabelCell(wsBasement.getCell(`A${rr}`), bold);
    wsBasement.getCell(`C${rr}`).value = { formula };
    styleFormulaCell(wsBasement.getCell(`C${rr}`), fmt, bold, accent);
    wsBasement.mergeCells(`D${rr}:E${rr}`);
    wsBasement.getCell(`D${rr}`).value = unit;
    styleLabelCell(wsBasement.getCell(`D${rr}`));
    if (rr === rBalStart + 7) {
      wsBasement.getCell(`F${rr}`).value = calc.cipher.overrides?.crawlSpacePipes?.crawlSpaceTempOverride ?? null;
      styleInputCell(wsBasement.getCell(`F${rr}`), '0.00');
      wsBasement.mergeCells(`G${rr}:I${rr}`);
      wsBasement.getCell(`G${rr}`).value = '← Ручная t_п (пусто = авто из баланса)';
      styleLabelCell(wsBasement.getCell(`G${rr}`));
    } else {
      wsBasement.mergeCells(`F${rr}:I${rr}`);
      wsBasement.getCell(`F${rr}`).value = rr === rBalStart + 8
        ? { formula: `IF(AND(C${rr}>C20,F23>F22),"Конденсат исключен ✓ (e_п="&ROUND(F22,1)&"<E="&ROUND(F23,1)&")","Риск конденсата ✗")` }
        : rr === rBalStart + 9
        ? { formula: `IF(AND(C${rr}>C20,F24>F22),"Конденсат исключен ✓ (e_п="&ROUND(F22,1)&"<E="&ROUND(F24,1)&")","Риск конденсата ✗")` }
        : '';
      styleLabelCell(wsBasement.getCell(`F${rr}`));
    }
  });

  // =========================================================================
  // 7.4. РАЗДЕЛ 3 НА ЛИСТЕ «Подполье_ПТП»: ВЛАЖНОСТНЫЙ РЕЖИМ ПЕРЕКРЫТИЯ (МЕТОД ФОКИНА)
  // Распределение температур t(x), максимального давления E(t) и парциального e(x)
  // по сечению перекрытия над техподпольем с автосжатием для графиков Шибеко и AutoCAD
  // =========================================================================
  const rPtpMoistSec = rBalStart + 15;
  styleSectionRow(
    wsBasement,
    rPtpMoistSec,
    12,
    '3. ВЛАЖНОСТНЫЙ РЕЖИМ ПЕРЕКРЫТИЯ ПТП (МЕТОД ФОКИНА, ИНТЕРПОЛЯЦИЯ E(t) ПО ТАБЛ. Е.1, РАСПРЕДЕЛЕНИЕ t, E, e)'
  );

  const rPtpMoistLeg = rBalStart + 16;
  wsBasement.mergeCells(`A${rPtpMoistLeg}:L${rPtpMoistLeg}`);
  const ptpLegendCell = wsBasement.getCell(`A${rPtpMoistLeg}`);
  ptpLegendCell.value =
    'ПОЯСНЕНИЕ К СТОЛБЦАМ t_зима И t_от.пер:  • t_зима (при t_п из баланса) — берется для проверки τ_в.пол > t_р.п и перепада Δt_п;  • t_от.пер — берется для расчета E(t), e(x), проверки конденсации (метод Фокина), графиков Шибеко и AutoCAD. В столбце L рассчитывается порядковый номер активного сечения для динамических связей с листами «Графики_Шибеко» и «AutoCAD_Графики».';
  ptpLegendCell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FF1E3A5F' } };
  ptpLegendCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFF6FF' } };
  ptpLegendCell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true, indent: 1 };
  wsBasement.getRow(rPtpMoistLeg).height = 36;
  for (let c = 1; c <= 12; c++) wsBasement.getCell(rPtpMoistLeg, c).border = THIN_BORDER;

  const rPtpMoistHdr = rBalStart + 17;
  styleTableHeader(wsBasement, rPtpMoistHdr, [
    '№', 'Сечение / граница слоя', 'x, мм', 'R_накопл',
    'R_п.накопл', 't_зима, °C\n(при t_п)', 't_от.пер, °C\n(для E, e)', 'E(t), Па\n(интерп. Е.1)',
    'e_x, Па', 'Δ = E - e, Па', 'Конденсация', '№ акт.',
  ]);
  wsBasement.getRow(rPtpMoistHdr).height = 34;
  wsBasement.getColumn(12).width = 8;

  // Строка воздуха 1 этажа (справочная, не на графики, L = "")
  const rPtpAirIn = rBalStart + 18;
  wsBasement.getRow(rPtpAirIn).height = 21;
  wsBasement.getCell(`A${rPtpAirIn}`).value = 'Воздух 1 эт.';
  styleFormulaCell(wsBasement.getCell(`A${rPtpAirIn}`), '@', true);
  wsBasement.getCell(`B${rPtpAirIn}`).value = {
    formula: '"Внутренний воздух 1 этажа (t_в = "&\'Ввод_и_Итоги\'!$C$26&"°C, φ_в = "&\'Ввод_и_Итоги\'!$C$27&"%)"',
  };
  styleLabelCell(wsBasement.getCell(`B${rPtpAirIn}`), true);
  wsBasement.getCell(`C${rPtpAirIn}`).value = 0;
  styleFormulaCell(wsBasement.getCell(`C${rPtpAirIn}`), '0');
  wsBasement.getCell(`D${rPtpAirIn}`).value = 0;
  styleFormulaCell(wsBasement.getCell(`D${rPtpAirIn}`), '0.000');
  wsBasement.getCell(`E${rPtpAirIn}`).value = 0;
  styleFormulaCell(wsBasement.getCell(`E${rPtpAirIn}`), '0.000');
  wsBasement.getCell(`F${rPtpAirIn}`).value = { formula: "'Ввод_и_Итоги'!$C$26" };
  styleFormulaCell(wsBasement.getCell(`F${rPtpAirIn}`), excelTempFmt, true);
  wsBasement.getCell(`G${rPtpAirIn}`).value = { formula: "'Ввод_и_Итоги'!$C$26" };
  styleFormulaCell(wsBasement.getCell(`G${rPtpAirIn}`), excelTempFmt, true);
  wsBasement.getCell(`H${rPtpAirIn}`).value = { formula: "'Ввод_и_Итоги'!$C$28" };
  styleFormulaCell(wsBasement.getCell(`H${rPtpAirIn}`), '0.0', true);
  wsBasement.getCell(`I${rPtpAirIn}`).value = { formula: "ROUND('Ввод_и_Итоги'!$C$29,2)" };
  styleFormulaCell(wsBasement.getCell(`I${rPtpAirIn}`), '0.00', true);
  wsBasement.getCell(`J${rPtpAirIn}`).value = { formula: `ROUND(H${rPtpAirIn}-I${rPtpAirIn},1)` };
  styleFormulaCell(wsBasement.getCell(`J${rPtpAirIn}`), '0.0', true);
  wsBasement.getCell(`K${rPtpAirIn}`).value = 'Воздух 1 эт.';
  styleFormulaCell(wsBasement.getCell(`K${rPtpAirIn}`), '@', true);
  wsBasement.getCell(`L${rPtpAirIn}`).value = '';
  styleFormulaCell(wsBasement.getCell(`L${rPtpAirIn}`), '@');
  for (let c = 1; c <= 11; c++) {
    wsBasement.getCell(rPtpAirIn, c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE0F2FE' } };
  }

  const bProf = calc.basement.crossSectionProfile;
  const innerPtpPts = bProf.slice(1);
  let activeRank = 0;

  for (let slot = 0; slot < 12; slot++) {
    const r = spRefs.rPtpMoistStart + slot;
    wsBasement.getRow(r).height = 20;
    const pt = innerPtpPts[slot];
    if (pt) {
      const isCrawlAir = slot === innerPtpPts.length - 1 && pt.planeName.toLowerCase().includes('воздух');
      if (!isCrawlAir) {
        activeRank++;
      }
      wsBasement.getCell(`A${r}`).value = isCrawlAir ? 'Подполье' : activeRank;
      styleFormulaCell(wsBasement.getCell(`A${r}`), '@', 'center', Boolean(pt.isInsulationMidpoint));

      wsBasement.getCell(`B${r}`).value = pt.planeName;
      styleLabelCell(wsBasement.getCell(`B${r}`), Boolean(pt.isInsulationMidpoint));

      wsBasement.getCell(`C${r}`).value = pt.coord_x_mm;
      styleFormulaCell(wsBasement.getCell(`C${r}`), '0', true);

      wsBasement.getCell(`D${r}`).value = pt.R_cumulative;
      styleFormulaCell(wsBasement.getCell(`D${r}`), '0.000');

      wsBasement.getCell(`E${r}`).value = pt.R_p_cumulative;
      styleFormulaCell(wsBasement.getCell(`E${r}`), '0.000');

      wsBasement.getCell(`F${r}`).value = {
        formula: `ROUND('Ввод_и_Итоги'!$C$26-('Ввод_и_Итоги'!$C$26-$C$18)/$C$16*D${r},2)`,
      };
      styleFormulaCell(wsBasement.getCell(`F${r}`), excelTempFmt, true);

      wsBasement.getCell(`G${r}`).value = {
        formula: `ROUND('Ввод_и_Итоги'!$C$26-('Ввод_и_Итоги'!$C$26-$C$18)/$C$16*D${r},2)`,
      };
      styleFormulaCell(wsBasement.getCell(`G${r}`), excelTempFmt, true);

      wsBasement.getCell(`H${r}`).value = {
        formula: excelInterpE(`G${r}`, e1EndRow),
      };
      styleFormulaCell(wsBasement.getCell(`H${r}`), '0.0', true);

      wsBasement.getCell(`I${r}`).value = {
        formula: `ROUND('Ввод_и_Итоги'!$C$29-('Ввод_и_Итоги'!$C$29-((C19/100)*${excelInterpE('C18', e1EndRow)}))/$C$17*E${r},2)`,
      };
      styleFormulaCell(wsBasement.getCell(`I${r}`), '0.00', true);

      wsBasement.getCell(`J${r}`).value = {
        formula: `ROUND(H${r}-I${r},1)`,
      };
      styleFormulaCell(wsBasement.getCell(`J${r}`), '0.0', true);

      wsBasement.getCell(`K${r}`).value = {
        formula: `IF(J${r}>=0,"Нет ✓","Конденсат ✗")`,
      };
      styleFormulaCell(wsBasement.getCell(`K${r}`), '@', true);

      wsBasement.getCell(`L${r}`).value = isCrawlAir ? '' : activeRank;
      styleFormulaCell(wsBasement.getCell(`L${r}`), '@', 'center');

      if (pt.isInsulationMidpoint) {
        for (let c = 1; c <= 11; c++) {
          wsBasement.getCell(r, c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFBEB' } };
        }
      }
    } else {
      wsBasement.getCell(`A${r}`).value = '';
      wsBasement.getCell(`B${r}`).value = '';
      wsBasement.getCell(`C${r}`).value = '';
      wsBasement.getCell(`D${r}`).value = '';
      wsBasement.getCell(`E${r}`).value = '';
      wsBasement.getCell(`F${r}`).value = '';
      wsBasement.getCell(`G${r}`).value = '';
      wsBasement.getCell(`H${r}`).value = '';
      wsBasement.getCell(`I${r}`).value = '';
      wsBasement.getCell(`J${r}`).value = '';
      wsBasement.getCell(`K${r}`).value = '';
      wsBasement.getCell(`L${r}`).value = '';
    }
  }

  // =========================================================================
  // 8. ЛИСТ 7: «Окна_Расчет» — ПОЛНАЯ МЕТОДИКА ШИБЕКО (ТАБЛ. 6.1–6.4, БЕЗ ДВЕРЕЙ!)
  // =========================================================================
  styleTitleBanner(
    wsWindows,
    'A1:K2',
    'ТЕПЛОТЕХНИЧЕСКИЙ РАСЧЕТ ОКОННЫХ ЗАПОЛНЕНИЙ ПО МЕТОДИКЕ А. С. ШИБЕКО (О1–О44)',
    'Таблицы 6.1 (классы СТБ 939-2013), 6.2 (поучастковый расчет R_т.ок), 6.3 (поэтажный расчет Δp и R_в.тр с интерполяцией k_i по Прил. М) и 6.4 (назначение классов по этажам)'
  );
  wsWindows.columns = [
    { width: 10 }, // A
    { width: 32 }, // B
    { width: 14 }, // C
    { width: 13 }, // D
    { width: 13 }, // E
    { width: 22 }, // F
    { width: 13 }, // G
    { width: 13 }, // H
    { width: 13 }, // I
    { width: 13 }, // J
    { width: 15 }, // K
  ];

  // Блок 1 (строки 4..16): Исходные данные и итоги теплопередачи окна (БЕЗ ДВЕРЕЙ!)
  styleSectionRow(wsWindows, 4, 11, '1. ИСХОДНЫЕ ДАННЫЕ ОКОННОГО БЛОКА И ИТОГИ РАСЧЕТА ТЕПЛОПЕРЕДАЧИ');

  const winMetaRows: [number, string, string, string, string, string, string][] = [
    [5, 'Шифр оконного блока', "'Ввод_и_Итоги'!$C$12", '@', 'Схема окна (Вариант I / II)', `INDEX('Справ_Конструкции'!$B$${winStartRow}:$B$${winEndRow},MATCH($C$5,'Справ_Конструкции'!$A$${winStartRow}:$A$${winEndRow},0))`, '@'],
    [6, 'Профильная система', `INDEX('Справ_Конструкции'!$C$${winStartRow}:$C$${winEndRow},MATCH($C$5,'Справ_Конструкции'!$A$${winStartRow}:$A$${winEndRow},0))`, '@', 'Стеклопакет', `INDEX('Справ_Конструкции'!$D$${winStartRow}:$D$${winEndRow},MATCH($C$5,'Справ_Конструкции'!$A$${winStartRow}:$A$${winEndRow},0))`, '@'],
    [7, 'Высота проема H, мм', `INDEX('Справ_Конструкции'!$G$${winStartRow}:$G$${winEndRow},MATCH($C$5,'Справ_Конструкции'!$A$${winStartRow}:$A$${winEndRow},0))`, '0', 'Ширина проема B, мм', `INDEX('Справ_Конструкции'!$H$${winStartRow}:$H$${winEndRow},MATCH($C$5,'Справ_Конструкции'!$A$${winStartRow}:$A$${winEndRow},0))`, '0'],
    [8, 'Коробка b1 (h1), мм', `INDEX('Справ_Конструкции'!$I$${winStartRow}:$I$${winEndRow},MATCH($C$5,'Справ_Конструкции'!$A$${winStartRow}:$A$${winEndRow},0))`, '0', "Коробка глух. b1' (h1'), мм", `INDEX('Справ_Конструкции'!$J$${winStartRow}:$J$${winEndRow},MATCH($C$5,'Справ_Конструкции'!$A$${winStartRow}:$A$${winEndRow},0))`, '0'],
    [9, 'Створка b2 (h2), мм', `INDEX('Справ_Конструкции'!$K$${winStartRow}:$K$${winEndRow},MATCH($C$5,'Справ_Конструкции'!$A$${winStartRow}:$A$${winEndRow},0))`, '0', 'Остекление b3, мм', `INDEX('Справ_Конструкции'!$L$${winStartRow}:$L$${winEndRow},MATCH($C$5,'Справ_Конструкции'!$A$${winStartRow}:$A$${winEndRow},0))`, '0'],
    [10, "Остекление глух. b3', мм", `INDEX('Справ_Конструкции'!$M$${winStartRow}:$M$${winEndRow},MATCH($C$5,'Справ_Конструкции'!$A$${winStartRow}:$A$${winEndRow},0))`, '0', 'Ширина импоста b4, мм', `INDEX('Справ_Конструкции'!$N$${winStartRow}:$N$${winEndRow},MATCH($C$5,'Справ_Конструкции'!$A$${winStartRow}:$A$${winEndRow},0))`, '0'],
    [11, 'R_непр профильной части, м²·°C/Вт', `INDEX('Справ_Конструкции'!$E$${winStartRow}:$E$${winEndRow},MATCH($C$5,'Справ_Конструкции'!$A$${winStartRow}:$A$${winEndRow},0))`, '0.00', 'R_св стеклопакета, м²·°C/Вт', `INDEX('Справ_Конструкции'!$F$${winStartRow}:$F$${winEndRow},MATCH($C$5,'Справ_Конструкции'!$A$${winStartRow}:$A$${winEndRow},0))`, '0.00'],
    [12, 'Общая площадь окна F_ок = ΣF_i, м²', 'ROUND(SUM(E31:E43),5)', '0.00000', 'Плотность нар. возд. ρ_н, кг/м³', `ROUND(353/(273+'Ввод_и_Итоги'!$F$11),2)`, '0.00'],
    [13, 'Светопрозрачная часть F_св (I+II), м²', 'ROUND(SUM(E42:E43),5)', '0.00000', 'Плотность внутр. возд. ρ_в, кг/м³', `ROUND(353/(273+'Ввод_и_Итоги'!$C$26),2)`, '0.00'],
    [14, 'Приведенное R_т.ок = ΣF_i / Σ(F_i/R_i)', 'ROUND(E44/G44,2)', '0.00', 'Разность плотностей ρ_н − ρ_в', 'ROUND(F12-F13,2)', '0.00'],
    [15, 'Нормативное R_т.норм (СН 2.04.02 табл. 7.1)', `INDEX('Справ_ТипыЗданий'!$M$2:$M$${bTypesEndRow},MATCH('Ввод_и_Итоги'!$C$5,'Справ_ТипыЗданий'!$B$2:$B$${bTypesEndRow},0))`, '0.00', 'Расчетная высота H (h_цок+N·H_эт+чердак+0,7), м', 'ROUND($E$26+\'Ввод_и_Итоги\'!$C$7*$G$26+IF($I$26="Да",2,0)+$K$26,2)', '0.00'],
    [16, 'Заключение по теплозащите окна', 'IF(C14>=C15,"СООТВЕТСТВУЕТ ✓","ТРЕБУЕТ ЗАМЕНЫ ✗")', '@', 'Тип местности (Прил. М) / G_норм', `'Ввод_и_Итоги'!$C$14&" / G_норм = 10,0 кг/(м²·ч)"`, '@'],
  ];

  winMetaRows.forEach(([r, l1, f1, fmt1, l2, f2, fmt2]) => {
    wsWindows.getRow(r).height = 20;
    wsWindows.mergeCells(`A${r}:B${r}`);
    wsWindows.getCell(`A${r}`).value = l1;
    styleLabelCell(wsWindows.getCell(`A${r}`), r === 14 || r === 16);
    wsWindows.getCell(`C${r}`).value = { formula: f1 };
    styleFormulaCell(wsWindows.getCell(`C${r}`), fmt1, r === 14 || r === 16, r === 14);

    wsWindows.mergeCells(`D${r}:E${r}`);
    wsWindows.getCell(`D${r}`).value = l2;
    styleLabelCell(wsWindows.getCell(`D${r}`), r === 14);
    wsWindows.mergeCells(`F${r}:G${r}`);
    wsWindows.getCell(`F${r}`).value = { formula: f2 };
    styleFormulaCell(wsWindows.getCell(`F${r}`), fmt2, r === 14 || r === 15);
  });

  // Справа на строках 5..12 (H5:K12): Справочная таблица Приложения М (коэффициенты k_i) для живой интерполяции в Таблице 6.3!
  wsWindows.mergeCells('H5:K5');
  wsWindows.getCell('H5').value = 'Приложение М (Шибеко): коэфф. k_i';
  wsWindows.getCell('H5').font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FFFFFFFF' } };
  wsWindows.getCell('H5').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.slateSubHeader } };
  wsWindows.getCell('H5').alignment = { vertical: 'middle', horizontal: 'center' };
  styleTableHeader(wsWindows, 6, ['z, м', 'Тип A', 'Тип B', 'Тип C'], 8);
  WIND_HEIGHT_COEFF_TABLE.forEach((rowK, idx) => {
    const r = 7 + idx; // 7..13
    wsWindows.getCell(`H${r}`).value = rowK.z;
    wsWindows.getCell(`I${r}`).value = rowK.A;
    wsWindows.getCell(`J${r}`).value = rowK.B;
    wsWindows.getCell(`K${r}`).value = rowK.C;
    ['H', 'I', 'J', 'K'].forEach((col, cIdx) => {
      styleFormulaCell(wsWindows.getCell(`${col}${r}`), cIdx === 0 ? '0' : '0.00');
    });
  });

  // ТАБЛИЦА 6.1 (строки 18..25): Классификация окон по воздухопроницаемости СТБ 939-2013
  styleSectionRow(wsWindows, 18, 11, '2. ТАБЛИЦА 6.1 — КЛАССИФИКАЦИЯ ОКОН ПО ВОЗДУХОПРОНИЦАЕМОСТИ (СТБ 939-2013, ШИБЕКО СТР. 46)');
  styleTableHeader(wsWindows, 19, [
    'Класс', 'Объемная воздухопроницаемость, м³/(ч·м²)', 'Нижн. R_в', 'Верхн. R_в',
    'Диапазон R_в, м²·ч/кг', 'Характеристика воздухонепроницаемости',
  ]);
  wsWindows.mergeCells('F19:K19');
  WINDOW_AIR_PERMEABILITY_CLASSES.forEach((cls, idx) => {
    const r = 20 + idx; // 20..24
    wsWindows.getRow(r).height = 19;
    wsWindows.getCell(`A${r}`).value = cls.classLetter;
    styleFormulaCell(wsWindows.getCell(`A${r}`), '@', true, true);
    wsWindows.getCell(`B${r}`).value = cls.volumePermeabilityRange;
    styleFormulaCell(wsWindows.getCell(`B${r}`), '@');
    wsWindows.getCell(`C${r}`).value = cls.rvMin;
    styleFormulaCell(wsWindows.getCell(`C${r}`), '0.000');
    wsWindows.getCell(`D${r}`).value = cls.rvMax ?? '∞';
    styleFormulaCell(wsWindows.getCell(`D${r}`), cls.rvMax ? '0.000' : '@');
    wsWindows.getCell(`E${r}`).value = cls.rvRangeText;
    styleFormulaCell(wsWindows.getCell(`E${r}`), '@', true);
    wsWindows.mergeCells(`F${r}:K${r}`);
    wsWindows.getCell(`F${r}`).value = cls.description;
    styleLabelCell(wsWindows.getCell(`F${r}`));
  });

  // Блок 2а (строки 25..28 — не сдвигает Таблицы 6.2–6.4!): Высота здания H = h_цок + N·H_эт + чердак + 0,7 и аэродинамика c_п по H/d
  styleSectionRow(wsWindows, 25, 11, '2а. РАСЧЕТНАЯ ВЫСОТА ЗДАНИЯ H = h_цок + N·H_эт + ЧЕРДАК (+2,0 м) + 0,7 И АЭРОДИНАМИКА (СН 2.01.05-2019)');

  // Строка 26: h_цок, H_эт, Чердак, Вентшахта
  wsWindows.getRow(26).height = 20;
  wsWindows.mergeCells('A26:B26');
  wsWindows.getCell('A26').value = 'Ручная h_цок (пусто = из подвала), м:';
  styleLabelCell(wsWindows.getCell('A26'));
  wsWindows.getCell('C26').value = calc.cipher.overrides?.windowOverride?.plinthHeightOverride ?? null;
  styleInputCell(wsWindows.getCell('C26'), '0.00');
  wsWindows.getCell('D26').value = 'Принят. h_цок:';
  styleLabelCell(wsWindows.getCell('D26'), true);
  wsWindows.getCell('E26').value = { formula: `IF(C26="",'Подполье_ПТП'!${spRefs.hPlinthAvgCell},C26)` };
  styleFormulaCell(wsWindows.getCell('E26'), '0.00', true);
  wsWindows.getCell('F26').value = 'Высота этажа H_эт, м:';
  styleLabelCell(wsWindows.getCell('F26'), true);
  wsWindows.getCell('G26').value = calc.window.floorHeight;
  styleInputCell(wsWindows.getCell('G26'), '0.00');
  wsWindows.getCell('H26').value = 'Чердак (+2,0):';
  styleLabelCell(wsWindows.getCell('H26'), true);
  wsWindows.getCell('I26').value = calc.window.hasAttic ? 'Да' : 'Нет';
  styleInputCell(wsWindows.getCell('I26'), '@');
  wsWindows.getCell('I26').dataValidation = {
    type: 'list',
    allowBlank: false,
    formulae: ['"Да,Нет"'],
  };
  wsWindows.getCell('J26').value = 'Вентшахта, м:';
  styleLabelCell(wsWindows.getCell('J26'));
  wsWindows.getCell('K26').value = calc.window.shaftHeight;
  styleInputCell(wsWindows.getCell('K26'), '0.0');

  // Строка 27: Глубина здания d, H/d, режим c_п, c_н
  wsWindows.getRow(27).height = 20;
  wsWindows.mergeCells('A27:B27');
  wsWindows.getCell('A27').value = 'Ручная глубина d (пусто = B из подвала), м:';
  styleLabelCell(wsWindows.getCell('A27'));
  wsWindows.getCell('C27').value = calc.cipher.overrides?.windowOverride?.buildingDepth ?? null;
  styleInputCell(wsWindows.getCell('C27'), '0.00');
  wsWindows.getCell('D27').value = 'Принят. d, м:';
  styleLabelCell(wsWindows.getCell('D27'), true);
  wsWindows.getCell('E27').value = { formula: `IF(C27="",'Подполье_ПТП'!${spRefs.shortSideCell},C27)` };
  styleFormulaCell(wsWindows.getCell('E27'), '0.00', true);
  wsWindows.getCell('F27').value = 'Отношение H / d:';
  styleLabelCell(wsWindows.getCell('F27'), true);
  wsWindows.getCell('G27').value = { formula: 'ROUND($F$15/MAX(0.1,E27),2)' };
  styleFormulaCell(wsWindows.getCell('G27'), '0.00', true);
  wsWindows.getCell('H27').value = 'Режим c_п:';
  styleLabelCell(wsWindows.getCell('H27'));
  wsWindows.getCell('I27').value = calc.window.autoAerodynamicByHd ? 'По H/d' : 'Константа -0.6';
  styleInputCell(wsWindows.getCell('I27'), '@');
  wsWindows.getCell('I27').dataValidation = {
    type: 'list',
    allowBlank: false,
    formulae: ['"По H/d,Константа -0.6"'],
  };
  wsWindows.getCell('J27').value = 'c_н (наветр.):';
  styleLabelCell(wsWindows.getCell('J27'));
  wsWindows.getCell('K27').value = calc.window.c_n;
  styleInputCell(wsWindows.getCell('K27'), '0.00');

  // Строка 28: Подветренный c_п (СН 2.01.05-2019 по H/d), перепад Δc = c_н − c_п (с возможностью ручного ввода в I28) и итоговая H
  wsWindows.getRow(28).height = 20;
  wsWindows.mergeCells('A28:B28');
  wsWindows.getCell('A28').value = 'Подветренный коэф. c_п (СН 2.01.05-2019):';
  styleLabelCell(wsWindows.getCell('A28'), true);
  wsWindows.getCell('C28').value = {
    formula: 'IF(I28<>"",ROUND(K27-I28,4),IF(I27="Константа -0.6",-0.6,IF(G27<=0.25,-0.3,IF(G27<=1,ROUND(-0.3+(G27-0.25)/0.75*(-0.2),4),IF(G27<5,ROUND(-0.5+(G27-1)/4*(-0.2),4),-0.7)))))',
  };
  styleFormulaCell(wsWindows.getCell('C28'), '0.0000', true);
  wsWindows.getCell('D28').value = 'Перепад Δc:';
  styleLabelCell(wsWindows.getCell('D28'), true);
  wsWindows.getCell('E28').value = { formula: 'IF(I28="",ROUND(K27-C28,4),ROUND(I28,4))' };
  styleFormulaCell(wsWindows.getCell('E28'), '0.0000', true, true);
  wsWindows.mergeCells('F28:H28');
  wsWindows.getCell('F28').value = 'Свой c_н−c_п (пусто = авто):';
  styleLabelCell(wsWindows.getCell('F28'), true);
  wsWindows.getCell('I28').value = calc.cipher.overrides?.windowOverride?.delta_c_override ?? null;
  styleInputCell(wsWindows.getCell('I28'), '0.0000');
  wsWindows.getCell('J28').value = 'Высота H:';
  styleLabelCell(wsWindows.getCell('J28'), true);
  wsWindows.getCell('K28').value = { formula: '$F$15' };
  styleFormulaCell(wsWindows.getCell('K28'), '0.00" м"', true, true);

  // ТАБЛИЦА 6.2 (строки 29..44): Поучастковый расчет приведенного сопротивления теплопередаче окна
  // Ссылки на размеры: H=C7, B=F7, b1=C8, b1'=F8, b2=C9, b3=F9, b3'=C10, b4=F10, R_непр=C11, R_св=F11, Схема=F5
  styleSectionRow(wsWindows, 29, 11, '3. ТАБЛИЦА 6.2 — РАСЧЕТ ПРИВЕДЕННОГО СОПРОТИВЛЕНИЯ ТЕПЛОПЕРЕДАЧЕ ОКНА ПО УЧАСТКАМ (ШИБЕКО СТР. 48)');
  styleTableHeader(wsWindows, 30, [
    'Участок', 'Наименование элемента окна', 'Ширина, мм', 'Высота, мм',
    'Площадь F_i, м²', 'R_i, м²·°C/Вт', 'F_i / R_i, Вт/°C', 'Доля, %',
  ]);
  wsWindows.mergeCells('I30:K30');
  wsWindows.getCell('I30').value = 'Тип элемента';
  wsWindows.getCell('I30').font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
  wsWindows.getCell('I30').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.slateSubHeader } };
  wsWindows.getCell('I30').alignment = { vertical: 'middle', horizontal: 'center' };
  ['I30', 'J30', 'K30'].forEach((ref) => { wsWindows.getCell(ref).border = HEADER_BORDER; });

  // 13 строк участков (31..43): 11 непрозрачных + 2 светопрозрачных (I, II)
  // Для Варианта I участки 1'' и 2'' обнуляются (их площадь объединена в 1 и 2), так что сумма ВСЕГДА равна B*H!
  const bR_expr = `($C$8+2*$C$9+$F$9)`;
  const bL_expr = `MAX(0,$F$7-${bR_expr})`;
  const zoneRowsDef: [string, string, string, string, boolean][] = [
    ["1 (1')", 'Верхняя коробка (глухая / вся для I)', `IF($F$5="I",$F$7,${bL_expr})`, `IF($F$5="I",$C$8,$F$8)`, false],
    ["1''", 'Верхняя коробка створки (только вар. II)', `IF($F$5="I",0,${bR_expr})`, `IF($F$5="I",0,$C$8)`, false],
    ["2 (2')", 'Нижняя коробка (глухая / вся для I)', `IF($F$5="I",$F$7,${bL_expr})`, `IF($F$5="I",$C$8,$F$8)`, false],
    ["2''", 'Нижняя коробка створки (только вар. II)', `IF($F$5="I",0,${bR_expr})`, `IF($F$5="I",0,$C$8)`, false],
    ['3', 'Боковая коробка левая (глухая)', `IF($F$5="I",$C$8,$F$8)`, `IF($F$5="I",$C$7-2*$C$8,$C$7-2*$F$8)`, false],
    ['4', 'Боковая коробка правая (створка)', '$C$8', '$C$7-2*$C$8', false],
    ['5', 'Вертикальный импост', '$F$10', `IF($F$5="I",$C$7-2*$C$8,$C$7-2*$F$8)`, false],
    ['6', 'Верхние бруски створок', `IF($F$5="I",$F$9+$C$10+4*$C$9,$F$9+2*$C$9)`, '$C$9', false],
    ['7', 'Нижние бруски створок', `IF($F$5="I",$F$9+$C$10+4*$C$9,$F$9+2*$C$9)`, '$C$9', false],
    ['8', 'Левые вертикальные бруски створок', `IF($F$5="I",2*$C$9,$C$9)`, '$C$7-2*$C$8-2*$C$9', false],
    ['9', 'Правые вертикальные бруски створок', `IF($F$5="I",2*$C$9,$C$9)`, '$C$7-2*$C$8-2*$C$9', false],
    ['I', 'Светопрозрачная часть I (левая / глухая)', `IF($F$5="I",$F$9,$C$10)`, `IF($F$5="I",$C$7-2*$C$8-2*$C$9,$C$7-2*$F$8)`, true],
    ['II', 'Светопрозрачная часть II (правая створка)', `IF($F$5="I",$C$10,$F$9)`, '$C$7-2*$C$8-2*$C$9', true],
  ];

  zoneRowsDef.forEach(([code, name, wF, hF, isGlaz], idx) => {
    const r = 31 + idx; // 31..43
    wsWindows.getRow(r).height = 19;
    wsWindows.getCell(`A${r}`).value = code;
    styleFormulaCell(wsWindows.getCell(`A${r}`), '@', true, isGlaz);
    wsWindows.getCell(`B${r}`).value = name;
    styleLabelCell(wsWindows.getCell(`B${r}`), isGlaz);
    wsWindows.getCell(`C${r}`).value = { formula: wF };
    styleFormulaCell(wsWindows.getCell(`C${r}`), '0');
    wsWindows.getCell(`D${r}`).value = { formula: hF };
    styleFormulaCell(wsWindows.getCell(`D${r}`), '0');
    wsWindows.getCell(`E${r}`).value = { formula: `ROUND((C${r}*D${r})/1000000,5)` };
    styleFormulaCell(wsWindows.getCell(`E${r}`), '0.00000', isGlaz);
    wsWindows.getCell(`F${r}`).value = { formula: isGlaz ? '$F$11' : '$C$11' };
    styleFormulaCell(wsWindows.getCell(`F${r}`), '0.00');
    wsWindows.getCell(`G${r}`).value = { formula: `IF(F${r}>0,ROUND(E${r}/F${r},4),0)` };
    styleFormulaCell(wsWindows.getCell(`G${r}`), '0.0000');
    wsWindows.getCell(`H${r}`).value = { formula: `IF($E$44>0,ROUND(E${r}/$E$44*100,1),0)` };
    styleFormulaCell(wsWindows.getCell(`H${r}`), '0.0');
    wsWindows.mergeCells(`I${r}:K${r}`);
    wsWindows.getCell(`I${r}`).value = isGlaz ? 'Светопрозрачная (стеклопакет)' : 'Непрозрачная (профиль)';
    styleLabelCell(wsWindows.getCell(`I${r}`));
  });

  // Итоговая строка Таблицы 6.2 (строка 44) + подитоги по непрозрачной и светопрозрачной частям (строки 45..46)
  wsWindows.getRow(44).height = 22;
  wsWindows.mergeCells('A44:D44');
  wsWindows.getCell('A44').value = 'ИТОГО ПО ОКОННОМУ БЛОКУ (F_ок = ΣF_i; R_т.ок = ΣF_i / Σ(F_i/R_i)):';
  styleLabelCell(wsWindows.getCell('A44'), true);
  wsWindows.getCell('E44').value = { formula: 'ROUND(SUM(E31:E43),5)' };
  styleFormulaCell(wsWindows.getCell('E44'), '0.00000', true, true);
  wsWindows.getCell('F44').value = { formula: 'ROUND(E44/G44,2)' };
  styleFormulaCell(wsWindows.getCell('F44'), '0.00', true, true);
  wsWindows.getCell('G44').value = { formula: 'ROUND(G45+G46,4)' };
  styleFormulaCell(wsWindows.getCell('G44'), '0.0000', true);
  wsWindows.getCell('H44').value = { formula: 'ROUND(SUM(H31:H43),1)' };
  styleFormulaCell(wsWindows.getCell('H44'), '0.0', true);
  wsWindows.mergeCells('I44:K44');
  wsWindows.getCell('I44').value = {
    formula: `"R_т.ок = "&ROUND(F44,2)&" м²·°C/Вт"`,
    result: `R_т.ок = ${calc.window.R_actual.toFixed(2).replace('.', ',')} м²·°C/Вт`,
  };
  styleFormulaCell(wsWindows.getCell('I44'), '@', true, true);

  wsWindows.getRow(45).height = 19;
  wsWindows.mergeCells('A45:D45');
  wsWindows.getCell('A45').value = 'В т.ч. Итого по непрозрачной части (F_непр, R_т.непр, F_непр / R_т.непр):';
  styleLabelCell(wsWindows.getCell('A45'));
  wsWindows.getCell('E45').value = { formula: 'ROUND(SUM(E31:E41),5)' };
  styleFormulaCell(wsWindows.getCell('E45'), '0.00000');
  wsWindows.getCell('F45').value = { formula: '$C$11' };
  styleFormulaCell(wsWindows.getCell('F45'), '0.00');
  wsWindows.getCell('G45').value = { formula: 'ROUND(E45/F45,4)' };
  styleFormulaCell(wsWindows.getCell('G45'), '0.0000');
  wsWindows.getCell('H45').value = { formula: 'IF($E$44>0,ROUND(E45/$E$44*100,1),0)' };
  styleFormulaCell(wsWindows.getCell('H45'), '0.0');
  wsWindows.mergeCells('I45:K45');
  wsWindows.getCell('I45').value = 'Непрозрачная часть (коробка, створка, импост)';
  styleLabelCell(wsWindows.getCell('I45'));

  wsWindows.getRow(46).height = 19;
  wsWindows.mergeCells('A46:D46');
  wsWindows.getCell('A46').value = 'В т.ч. Итого по светопрозрачной части (F_св, R_т.св, F_св / R_т.св):';
  styleLabelCell(wsWindows.getCell('A46'));
  wsWindows.getCell('E46').value = { formula: 'ROUND(SUM(E42:E43),5)' };
  styleFormulaCell(wsWindows.getCell('E46'), '0.00000');
  wsWindows.getCell('F46').value = { formula: '$F$11' };
  styleFormulaCell(wsWindows.getCell('F46'), '0.00');
  wsWindows.getCell('G46').value = { formula: 'ROUND(E46/F46,4)' };
  styleFormulaCell(wsWindows.getCell('G46'), '0.0000');
  wsWindows.getCell('H46').value = { formula: 'IF($E$44>0,ROUND(E46/$E$44*100,1),0)' };
  styleFormulaCell(wsWindows.getCell('H46'), '0.0');
  wsWindows.mergeCells('I46:K46');
  wsWindows.getCell('I46').value = 'Светопрозрачная часть (стеклопакеты I + II)';
  styleLabelCell(wsWindows.getCell('I46'));

  // ТАБЛИЦА 6.3 (строки 47..83): Поэтажный расчет требуемого сопротивления воздухопроницанию R_в.тр (этажи 1..35)
  styleSectionRow(wsWindows, 47, 11, '4. ТАБЛИЦА 6.3 — РАСЧЕТ ТРЕБУЕМОГО СОПРОТИВЛЕНИЯ ВОЗДУХОПРОНИЦАНИЮ ОКОН R_в.тр ПО ЭТАЖАМ (ШИБЕКО СТР. 50)');
  styleTableHeader(wsWindows, 48, [
    'Этаж', 'H, м', 'h_i, м', 'ρ_н − ρ_в', 'ρ_н, кг/м³',
    'v_ср, м/с', 'c_н − c_п', 'k_i (Прил. М)', 'Δp, Па',
    'G_норм', 'R_в.тр, м²·ч/кг',
  ]);

  // Формула линейной интерполяции k_i по таблице Приложения М (H7:K13) с выбором столбца по 'Ввод_и_Итоги'!$C$14 (A/B/C)
  const kColRef = `IF('Ввод_и_Итоги'!$C$14="A",$I$7:$I$13,IF('Ввод_и_Итоги'!$C$14="C",$K$7:$K$13,$J$7:$J$13))`;

  for (let fl = 1; fl <= 35; fl++) {
    const r = 48 + fl; // строки 49..83
    wsWindows.getRow(r).height = 19;
    const activeCond = `${fl}<='Ввод_и_Итоги'!$C$7`;
    const hCell = `C${r}`;
    const kInterp =
      `IF(${hCell}<=5,INDEX(${kColRef},1),` +
      `IF(${hCell}>=100,INDEX(${kColRef},7),` +
      `ROUND(INDEX(${kColRef},MATCH(${hCell},$H$7:$H$13,1))+(${hCell}-INDEX($H$7:$H$13,MATCH(${hCell},$H$7:$H$13,1)))/(INDEX($H$7:$H$13,MATCH(${hCell},$H$7:$H$13,1)+1)-INDEX($H$7:$H$13,MATCH(${hCell},$H$7:$H$13,1)))*(INDEX(${kColRef},MATCH(${hCell},$H$7:$H$13,1)+1)-INDEX(${kColRef},MATCH(${hCell},$H$7:$H$13,1))),3)))`;

    wsWindows.getCell(`A${r}`).value = { formula: `IF(${activeCond},${fl},"")` };
    styleFormulaCell(wsWindows.getCell(`A${r}`), '0', true);
    wsWindows.getCell(`B${r}`).value = { formula: `IF(A${r}="","",$F$15)` };
    styleFormulaCell(wsWindows.getCell(`B${r}`), '0.00');
    wsWindows.getCell(`C${r}`).value = { formula: `IF(A${r}="","",ROUND($E$26+$G$26/2+$G$26*(A${r}-1),2))` };
    styleFormulaCell(wsWindows.getCell(`C${r}`), '0.00');
    wsWindows.getCell(`D${r}`).value = { formula: `IF(A${r}="","",$F$14)` };
    styleFormulaCell(wsWindows.getCell(`D${r}`), '0.00');
    wsWindows.getCell(`E${r}`).value = { formula: `IF(A${r}="","",$F$12)` };
    styleFormulaCell(wsWindows.getCell(`E${r}`), '0.00');
    wsWindows.getCell(`F${r}`).value = { formula: `IF(A${r}="","",'Ввод_и_Итоги'!$F$12)` };
    styleFormulaCell(wsWindows.getCell(`F${r}`), '0.0');
    wsWindows.getCell(`G${r}`).value = { formula: `IF(A${r}="","",$E$28)` };
    styleFormulaCell(wsWindows.getCell(`G${r}`), '0.0000');
    wsWindows.getCell(`H${r}`).value = { formula: `IF(A${r}="","",${kInterp})` };
    styleFormulaCell(wsWindows.getCell(`H${r}`), '0.000');
    wsWindows.getCell(`I${r}`).value = {
      formula: `IF(A${r}="","",ROUND((B${r}-C${r})*9.81*D${r}+0.5*E${r}*F${r}^2*G${r}*H${r},2))`,
    };
    styleFormulaCell(wsWindows.getCell(`I${r}`), '0.00', true);
    wsWindows.getCell(`J${r}`).value = { formula: `IF(A${r}="","",10)` };
    styleFormulaCell(wsWindows.getCell(`J${r}`), '0.0');
    wsWindows.getCell(`K${r}`).value = {
      formula: `IF(A${r}="","",ROUND((1/J${r})*(MAX(1,I${r})/10)^(2/3),3))`,
    };
    styleFormulaCell(wsWindows.getCell(`K${r}`), '0.000', true, true);
  }

  // ТАБЛИЦА 6.4 (строки 85..121): Назначение класса окон по воздухопроницаемости по этажам (1..35)
  styleSectionRow(wsWindows, 85, 11, '5. ТАБЛИЦА 6.4 — НАЗНАЧЕНИЕ КЛАССА ОКОН ПО ВОЗДУХОПРОНИЦАЕМОСТИ (СТБ 939-2013, ШИБЕКО СТР. 50)');
  styleTableHeader(wsWindows, 86, [
    'Этаж', 'R_в.тр, м²·ч/кг', '1,0·R_в.тр', '1,2·R_в.тр',
    'Диапазон R_в.ок = (1,0–1,2)·R_в.тр', 'Требуемый класс оконного блока по СТБ 939-2013',
  ]);
  wsWindows.mergeCells('F86:K86');

  for (let fl = 1; fl <= 35; fl++) {
    const srcRow = 48 + fl; // строка в Таблице 6.3
    const r = 86 + fl; // строки 87..121
    wsWindows.getRow(r).height = 20;
    wsWindows.getCell(`A${r}`).value = { formula: `IF(A${srcRow}="","",A${srcRow})` };
    styleFormulaCell(wsWindows.getCell(`A${r}`), '0', true);
    wsWindows.getCell(`B${r}`).value = { formula: `IF(A${r}="","",K${srcRow})` };
    styleFormulaCell(wsWindows.getCell(`B${r}`), '0.000');
    wsWindows.getCell(`C${r}`).value = { formula: `IF(A${r}="","",B${r})` };
    styleFormulaCell(wsWindows.getCell(`C${r}`), '0.000');
    wsWindows.getCell(`D${r}`).value = { formula: `IF(A${r}="","",ROUND(1.2*B${r},3))` };
    styleFormulaCell(wsWindows.getCell(`D${r}`), '0.000');
    wsWindows.getCell(`E${r}`).value = {
      formula: `IF(A${r}="","",ROUND(C${r},3)&" – "&ROUND(D${r},3))`,
    };
    styleFormulaCell(wsWindows.getCell(`E${r}`), '@', true);
    wsWindows.mergeCells(`F${r}:K${r}`);
    wsWindows.getCell(`F${r}`).value = {
      formula: `IF(A${r}="","",${excelWindowClassRange(`C${r}`, `D${r}`)})`,
    };
    styleFormulaCell(wsWindows.getCell(`F${r}`), '@', true, fl === 1);
  }

  // =========================================================================
  // 9. ЛИСТ 8: «Графики_Шибеко» (4 ЖИВЫЕ ДИАГРАММЫ + БЕЗРАЗРЫВНЫЕ ТАБЛИЦЫ ДАННЫХ)
  // =========================================================================
  styleTitleBanner(
    wsCharts,
    'A1:U2',
    'ГРАФИКИ ТЕПЛОВЛАЖНОСТНОГО РЕЖИМА ПО МЕТОДИКЕ А. С. ШИБЕКО (РАЗДЕЛ 7)',
    'Все 6 диаграмм (стена, покрытие, перекрытие над техподпольем ПТП) автоматически перестраиваются при изменении шифра, города, толщины утеплителя или пароизоляции на листе «Ввод_и_Итоги». Слева — масштаб толщин x (мм, две оси Y: t °C и E/e Па), справа — масштаб R_п (п. 7.1.4).'
  );
  for (let c = 1; c <= 21; c++) {
    wsCharts.getColumn(c).width = c === 1 ? 7 : c === 2 ? 32 : 11;
  }

  // Зона размещения нативных диаграмм Excel и таблиц данных
  wsCharts.mergeCells('A3:U3');
  wsCharts.getCell('A3').value =
    'Диаграммы 1–2: Наружная стена • Диаграммы 3–4: Покрытие • Диаграммы 5–6: Перекрытие над техподпольем (ПТП). В строках 49–86 находятся живые безразрывные таблицы данных для графиков.';
  wsCharts.getCell('A3').font = { name: 'Calibri', size: 9, italic: true, color: { argb: 'FF475569' } };
  wsCharts.getCell('A3').alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  wsCharts.getRow(3).height = 18;

  // Живая безразрывная таблица данных для графиков Наружной стены (строки 51..60, NA() для пустых хвостовых слотов!)
  styleSectionRow(wsCharts, 49, 7, 'ДАННЫЕ ДЛЯ ГРАФИКОВ НАРУЖНОЙ СТЕНЫ (АВТОСЖАТИЕ АКТИВНЫХ СЕЧЕНИЙ С ЛИСТА «Стена_Расчет»)');
  styleTableHeader(wsCharts, 50, [
    '№', 'Сечение / граница слоя', 'x, мм', 'R_п.накопл', 't_от.пер, °C', 'E(t), Па', 'e_x, Па',
  ]);
  for (let slot = 1; slot <= 10; slot++) {
    const r = 50 + slot; // 51..60
    wsCharts.getRow(r).height = 19;
    const rankMax = `MAX('Стена_Расчет'!$L$28:$L$44)`;
    const matchSlot = `MATCH(${slot},'Стена_Расчет'!$L$28:$L$44,0)`;
    wsCharts.getCell(`A${r}`).value = slot;
    styleFormulaCell(wsCharts.getCell(`A${r}`), '0');
    wsCharts.getCell(`B${r}`).value = {
      formula: `IF(${slot}>${rankMax},"",INDEX('Стена_Расчет'!$B$28:$B$44,${matchSlot}))`,
    };
    styleLabelCell(wsCharts.getCell(`B${r}`));
    wsCharts.getCell(`C${r}`).value = {
      formula: `IF(${slot}>${rankMax},NA(),INDEX('Стена_Расчет'!$C$28:$C$44,${matchSlot}))`,
    };
    styleFormulaCell(wsCharts.getCell(`C${r}`), '0');
    wsCharts.getCell(`D${r}`).value = {
      formula: `IF(${slot}>${rankMax},NA(),ROUND(INDEX('Стена_Расчет'!$E$28:$E$44,${matchSlot}),3))`,
    };
    styleFormulaCell(wsCharts.getCell(`D${r}`), '0.000');
    wsCharts.getCell(`E${r}`).value = {
      formula: `IF(${slot}>${rankMax},NA(),INDEX('Стена_Расчет'!$G$28:$G$44,${matchSlot}))`,
    };
    styleFormulaCell(wsCharts.getCell(`E${r}`), excelTempFmt);
    wsCharts.getCell(`F${r}`).value = {
      formula: `IF(${slot}>${rankMax},NA(),INDEX('Стена_Расчет'!$H$28:$H$44,${matchSlot}))`,
    };
    styleFormulaCell(wsCharts.getCell(`F${r}`), '0.0');
    wsCharts.getCell(`G${r}`).value = {
      formula: `IF(${slot}>${rankMax},NA(),INDEX('Стена_Расчет'!$I$28:$I$44,${matchSlot}))`,
    };
    styleFormulaCell(wsCharts.getCell(`G${r}`), '0.00');
  }

  // Живая безразрывная таблица данных для графиков Покрытия (строки 64..73 — до 10 активных точек сечения по пустоте)
  styleSectionRow(wsCharts, 62, 7, 'ДАННЫЕ ДЛЯ ГРАФИКОВ ПОКРЫТИЯ / ПЕРЕКРЫТИЯ (АВТОСЖАТИЕ АКТИВНЫХ СЕЧЕНИЙ С ЛИСТА «Покрытие_Расчет»)');
  styleTableHeader(wsCharts, 63, [
    '№', 'Сечение / граница слоя', 'x, мм', 'R_п.накопл', 't_от.пер, °C', 'E(t), Па', 'e_x, Па',
  ]);
  for (let slot = 1; slot <= 10; slot++) {
    const r = 63 + slot; // 64..73
    wsCharts.getRow(r).height = 19;
    const rankMax = `MAX('Покрытие_Расчет'!$L$34:$L$46)`;
    const matchSlot = `MATCH(${slot},'Покрытие_Расчет'!$L$34:$L$46,0)`;
    wsCharts.getCell(`A${r}`).value = slot;
    styleFormulaCell(wsCharts.getCell(`A${r}`), '0');
    wsCharts.getCell(`B${r}`).value = {
      formula: `IF(${slot}>${rankMax},"",INDEX('Покрытие_Расчет'!$B$34:$B$46,${matchSlot}))`,
    };
    styleLabelCell(wsCharts.getCell(`B${r}`));
    wsCharts.getCell(`C${r}`).value = {
      formula: `IF(${slot}>${rankMax},NA(),INDEX('Покрытие_Расчет'!$C$34:$C$46,${matchSlot}))`,
    };
    styleFormulaCell(wsCharts.getCell(`C${r}`), '0');
    wsCharts.getCell(`D${r}`).value = {
      formula: `IF(${slot}>${rankMax},NA(),ROUND(INDEX('Покрытие_Расчет'!$E$34:$E$46,${matchSlot}),3))`,
    };
    styleFormulaCell(wsCharts.getCell(`D${r}`), '0.000');
    wsCharts.getCell(`E${r}`).value = {
      formula: `IF(${slot}>${rankMax},NA(),INDEX('Покрытие_Расчет'!$G$34:$G$46,${matchSlot}))`,
    };
    styleFormulaCell(wsCharts.getCell(`E${r}`), excelTempFmt);
    wsCharts.getCell(`F${r}`).value = {
      formula: `IF(${slot}>${rankMax},NA(),INDEX('Покрытие_Расчет'!$H$34:$H$46,${matchSlot}))`,
    };
    styleFormulaCell(wsCharts.getCell(`F${r}`), '0.0');
    wsCharts.getCell(`G${r}`).value = {
      formula: `IF(${slot}>${rankMax},NA(),INDEX('Покрытие_Расчет'!$I$34:$I$46,${matchSlot}))`,
    };
    styleFormulaCell(wsCharts.getCell(`G${r}`), '0.00');
  }

  // Живая безразрывная таблица данных для графиков Перекрытия над техподпольем (ПТП) (строки 77..86)
  styleSectionRow(wsCharts, 75, 7, 'ДАННЫЕ ДЛЯ ГРАФИКОВ ПЕРЕКРЫТИЯ НАД ТЕХПОДПОЛЬЕМ (ПТП) (С ЛИСТА «Подполье_ПТП»)');
  styleTableHeader(wsCharts, 76, [
    '№', 'Сечение / граница слоя', 'x, мм', 'R_п.накопл', 't_от.пер, °C', 'E(t), Па', 'e_x, Па',
  ]);
  for (let slot = 1; slot <= 10; slot++) {
    const r = 76 + slot; // 77..86
    wsCharts.getRow(r).height = 19;
    const rankMax = `MAX('Подполье_ПТП'!$L$${spRefs.rPtpMoistStart}:$L$${spRefs.rPtpMoistEnd})`;
    const matchSlot = `MATCH(${slot},'Подполье_ПТП'!$L$${spRefs.rPtpMoistStart}:$L$${spRefs.rPtpMoistEnd},0)`;
    wsCharts.getCell(`A${r}`).value = slot;
    styleFormulaCell(wsCharts.getCell(`A${r}`), '0');
    wsCharts.getCell(`B${r}`).value = {
      formula: `IF(${slot}>${rankMax},"",INDEX('Подполье_ПТП'!$B$${spRefs.rPtpMoistStart}:$B$${spRefs.rPtpMoistEnd},${matchSlot}))`,
    };
    styleLabelCell(wsCharts.getCell(`B${r}`));
    wsCharts.getCell(`C${r}`).value = {
      formula: `IF(${slot}>${rankMax},NA(),INDEX('Подполье_ПТП'!$C$${spRefs.rPtpMoistStart}:$C$${spRefs.rPtpMoistEnd},${matchSlot}))`,
    };
    styleFormulaCell(wsCharts.getCell(`C${r}`), '0');
    wsCharts.getCell(`D${r}`).value = {
      formula: `IF(${slot}>${rankMax},NA(),ROUND(INDEX('Подполье_ПТП'!$E$${spRefs.rPtpMoistStart}:$E$${spRefs.rPtpMoistEnd},${matchSlot}),3))`,
    };
    styleFormulaCell(wsCharts.getCell(`D${r}`), '0.000');
    wsCharts.getCell(`E${r}`).value = {
      formula: `IF(${slot}>${rankMax},NA(),INDEX('Подполье_ПТП'!$G$${spRefs.rPtpMoistStart}:$G$${spRefs.rPtpMoistEnd},${matchSlot}))`,
    };
    styleFormulaCell(wsCharts.getCell(`E${r}`), excelTempFmt);
    wsCharts.getCell(`F${r}`).value = {
      formula: `IF(${slot}>${rankMax},NA(),INDEX('Подполье_ПТП'!$H$${spRefs.rPtpMoistStart}:$H$${spRefs.rPtpMoistEnd},${matchSlot}))`,
    };
    styleFormulaCell(wsCharts.getCell(`F${r}`), '0.0');
    wsCharts.getCell(`G${r}`).value = {
      formula: `IF(${slot}>${rankMax},NA(),INDEX('Подполье_ПТП'!$I$${spRefs.rPtpMoistStart}:$I$${spRefs.rPtpMoistEnd},${matchSlot}))`,
    };
    styleFormulaCell(wsCharts.getCell(`G${r}`), '0.00');
  }

  // =========================================================================
  // 10. ЛИСТ 9: «AutoCAD_Графики» (КАЛЬКУЛЯТОР КООРДИНАТ ПОЛИЛИНИИ + ИНСТРУКЦИЯ)
  // =========================================================================
  styleTitleBanner(
    wsAutoCad,
    'A1:H2',
    'КАЛЬКУЛЯТОР ВВОДА ГРАФИКОВ В AUTOCAD (ПОЛИЛИНИЯ / PLINE) И ПОШАГОВАЯ ИНСТРУКЦИЯ',
    'Меняйте желтые ячейки высоты рамки H и пределов шкал — координаты X,Y пересчитываются автоматически. Скопируйте столбцы E, F, G и вставьте прямо в командную строку AutoCAD!'
  );
  wsAutoCad.columns = [
    { width: 22 }, // A: X (накопл.), мм / Параметр
    { width: 12 }, // B: t, °C / мин / H
    { width: 12 }, // C: E, Па / макс
    { width: 12 }, // D: e, Па
    { width: 22 }, // E: Коорд. для t
    { width: 22 }, // F: Коорд. для E
    { width: 22 }, // G: Коорд. для e
    { width: 32 }, // H: Плоскость / Примечание
  ];

  // --- БЛОК 1: НАРУЖНАЯ СТЕНА (строки 4..17) ---
  styleSectionRow(wsAutoCad, 4, 8, '1. НАРУЖНАЯ СТЕНА — ГЕНЕРАТОР КООРДИНАТ AUTOCAD (СВЯЗАН С «Стена_Расчет»)');

  // Настройки стены (строки 5..7)
  wsAutoCad.getRow(5).height = 20;
  wsAutoCad.getCell('A5').value = 'Высота рамки (H), мм';
  styleLabelCell(wsAutoCad.getCell('A5'), true);
  wsAutoCad.getCell('B5').value = 500;
  styleInputCell(wsAutoCad.getCell('B5'), '0');
  wsAutoCad.getCell('C5').value = 'мм (или 210)';
  styleLabelCell(wsAutoCad.getCell('C5'));
  wsAutoCad.getCell('D5').value = 'Ширина W:';
  styleLabelCell(wsAutoCad.getCell('D5'), true);
  wsAutoCad.getCell('E5').value = { formula: 'MAX(A10:A19)' };
  styleFormulaCell(wsAutoCad.getCell('E5'), '0" мм"', true, true);
  wsAutoCad.getCell('F5').value = 'Шаг оси t (1°C):';
  styleLabelCell(wsAutoCad.getCell('F5'));
  wsAutoCad.getCell('G5').value = { formula: 'ROUND(B5/(C6-B6),2)' };
  styleFormulaCell(wsAutoCad.getCell('G5'), '0.00" мм"', true);
  wsAutoCad.getCell('H5').value = { formula: '"ARRAYRECT: "&(C6-B6+1)&" строк (ось t)"' };
  styleFormulaCell(wsAutoCad.getCell('H5'), '@');

  wsAutoCad.getRow(6).height = 20;
  wsAutoCad.getCell('A6').value = 'Шкала t (мин / макс), °C';
  styleLabelCell(wsAutoCad.getCell('A6'), true);
  wsAutoCad.getCell('B6').value = -2;
  styleInputCell(wsAutoCad.getCell('B6'), '0');
  wsAutoCad.getCell('C6').value = 19;
  styleInputCell(wsAutoCad.getCell('C6'), '0');
  wsAutoCad.getCell('D6').value = 'Диапазон:';
  styleLabelCell(wsAutoCad.getCell('D6'));
  wsAutoCad.getCell('E6').value = { formula: 'C6-B6' };
  styleFormulaCell(wsAutoCad.getCell('E6'), '0" °C"');
  wsAutoCad.getCell('F6').value = 'Шаг оси E,e (100 Па):';
  styleLabelCell(wsAutoCad.getCell('F6'));
  wsAutoCad.getCell('G6').value = { formula: 'ROUND(B5/((C7-B7)/100),2)' };
  styleFormulaCell(wsAutoCad.getCell('G6'), '0.00" мм"', true);
  wsAutoCad.getCell('H6').value = { formula: '"ARRAYRECT: "&ROUND((C7-B7)/100+1,0)&" строк (ось E,e)"' };
  styleFormulaCell(wsAutoCad.getCell('H6'), '@');

  wsAutoCad.getRow(7).height = 20;
  wsAutoCad.getCell('A7').value = 'Шкала E, e (мин / макс), Па';
  styleLabelCell(wsAutoCad.getCell('A7'), true);
  wsAutoCad.getCell('B7').value = 300;
  styleInputCell(wsAutoCad.getCell('B7'), '0');
  wsAutoCad.getCell('C7').value = 2200;
  styleInputCell(wsAutoCad.getCell('C7'), '0');
  wsAutoCad.getCell('D7').value = 'Диапазон:';
  styleLabelCell(wsAutoCad.getCell('D7'));
  wsAutoCad.getCell('E7').value = { formula: 'C7-B7' };
  styleFormulaCell(wsAutoCad.getCell('E7'), '0" Па"');
  wsAutoCad.mergeCells('F7:H7');
  wsAutoCad.getCell('F7').value = 'Совет: для H=500 и ровного шага 25 мм задайте t: -2..18 (20°C) и E: 300..2300 (2000 Па)';
  styleLabelCell(wsAutoCad.getCell('F7'));

  styleTableHeader(wsAutoCad, 9, [
    'X (накопл.), мм', 't, °C', 'E, Па', 'e, Па',
    'Коорд. для t (PLINE)', 'Коорд. для E (PLINE)', 'Коорд. для e (PLINE)', 'Плоскость сечения стены',
  ]);

  for (let slot = 1; slot <= 10; slot++) {
    const r = 9 + slot; // строки 10..19
    wsAutoCad.getRow(r).height = 20;
    const rankMax = `MAX('Стена_Расчет'!$L$28:$L$44)`;
    const matchSlot = `MATCH(${slot},'Стена_Расчет'!$L$28:$L$44,0)`;

    wsAutoCad.getCell(`A${r}`).value = {
      formula: `IF(${slot}>${rankMax},"",INDEX('Стена_Расчет'!$C$28:$C$44,${matchSlot}))`,
    };
    styleFormulaCell(wsAutoCad.getCell(`A${r}`), '0', true);
    wsAutoCad.getCell(`B${r}`).value = {
      formula: `IF(A${r}="","",INDEX('Стена_Расчет'!$G$28:$G$44,${matchSlot}))`,
    };
    styleFormulaCell(wsAutoCad.getCell(`B${r}`), excelTempFmt);
    wsAutoCad.getCell(`C${r}`).value = {
      formula: `IF(A${r}="","",INDEX('Стена_Расчет'!$H$28:$H$44,${matchSlot}))`,
    };
    styleFormulaCell(wsAutoCad.getCell(`C${r}`), '0.0');
    wsAutoCad.getCell(`D${r}`).value = {
      formula: `IF(A${r}="","",INDEX('Стена_Расчет'!$I$28:$I$44,${matchSlot}))`,
    };
    styleFormulaCell(wsAutoCad.getCell(`D${r}`), '0.00');
    wsAutoCad.getCell(`E${r}`).value = {
      formula: `IF(A${r}="","",SUBSTITUTE(A${r},",",".")&","&SUBSTITUTE(ROUND((B${r}-$B$6)/($C$6-$B$6)*$B$5,2),",","."))`,
    };
    styleFormulaCell(wsAutoCad.getCell(`E${r}`), '@', true, true);
    wsAutoCad.getCell(`F${r}`).value = {
      formula: `IF(A${r}="","",SUBSTITUTE(A${r},",",".")&","&SUBSTITUTE(ROUND((C${r}-$B$7)/($C$7-$B$7)*$B$5,2),",","."))`,
    };
    styleFormulaCell(wsAutoCad.getCell(`F${r}`), '@', true, true);
    wsAutoCad.getCell(`G${r}`).value = {
      formula: `IF(A${r}="","",SUBSTITUTE(A${r},",",".")&","&SUBSTITUTE(ROUND((D${r}-$B$7)/($C$7-$B$7)*$B$5,2),",","."))`,
    };
    styleFormulaCell(wsAutoCad.getCell(`G${r}`), '@', true, true);
    wsAutoCad.getCell(`H${r}`).value = {
      formula: `IF(A${r}="","",INDEX('Стена_Расчет'!$B$28:$B$44,${matchSlot}))`,
    };
    styleLabelCell(wsAutoCad.getCell(`H${r}`));
  }

  // --- БЛОК 2: ПОКРЫТИЕ / ПЕРЕКРЫТИЕ (СЕЧЕНИЕ ПО ПУСТОТЕ, строки 21..36) ---
  styleSectionRow(wsAutoCad, 21, 8, '2. ПОКРЫТИЕ / ЧЕРДАЧНОЕ ПЕРЕКРЫТИЕ (СЕЧЕНИЕ ПО ПУСТОТЕ) — КООРДИНАТЫ AUTOCAD');

  wsAutoCad.getRow(22).height = 20;
  wsAutoCad.getCell('A22').value = 'Высота рамки (H), мм';
  styleLabelCell(wsAutoCad.getCell('A22'), true);
  wsAutoCad.getCell('B22').value = 500;
  styleInputCell(wsAutoCad.getCell('B22'), '0');
  wsAutoCad.getCell('C22').value = 'мм (или 210)';
  styleLabelCell(wsAutoCad.getCell('C22'));
  wsAutoCad.getCell('D22').value = 'Ширина W:';
  styleLabelCell(wsAutoCad.getCell('D22'), true);
  wsAutoCad.getCell('E22').value = { formula: 'MAX(A27:A36)' };
  styleFormulaCell(wsAutoCad.getCell('E22'), '0" мм"', true, true);
  wsAutoCad.getCell('F22').value = 'Шаг оси t (1°C):';
  styleLabelCell(wsAutoCad.getCell('F22'));
  wsAutoCad.getCell('G22').value = { formula: 'ROUND(B22/(C23-B23),2)' };
  styleFormulaCell(wsAutoCad.getCell('G22'), '0.00" мм"', true);
  wsAutoCad.getCell('H22').value = { formula: '"ARRAYRECT: "&(C23-B23+1)&" строк (ось t)"' };
  styleFormulaCell(wsAutoCad.getCell('H22'), '@');

  wsAutoCad.getRow(23).height = 20;
  wsAutoCad.getCell('A23').value = 'Шкала t (мин / макс), °C';
  styleLabelCell(wsAutoCad.getCell('A23'), true);
  wsAutoCad.getCell('B23').value = -2;
  styleInputCell(wsAutoCad.getCell('B23'), '0');
  wsAutoCad.getCell('C23').value = 19;
  styleInputCell(wsAutoCad.getCell('C23'), '0');
  wsAutoCad.getCell('D23').value = 'Диапазон:';
  styleLabelCell(wsAutoCad.getCell('D23'));
  wsAutoCad.getCell('E23').value = { formula: 'C23-B23' };
  styleFormulaCell(wsAutoCad.getCell('E23'), '0" °C"');
  wsAutoCad.getCell('F23').value = 'Шаг оси E,e (100 Па):';
  styleLabelCell(wsAutoCad.getCell('F23'));
  wsAutoCad.getCell('G23').value = { formula: 'ROUND(B22/((C24-B24)/100),2)' };
  styleFormulaCell(wsAutoCad.getCell('G23'), '0.00" мм"', true);
  wsAutoCad.getCell('H23').value = { formula: '"ARRAYRECT: "&ROUND((C24-B24)/100+1,0)&" строк (ось E,e)"' };
  styleFormulaCell(wsAutoCad.getCell('H23'), '@');

  wsAutoCad.getRow(24).height = 20;
  wsAutoCad.getCell('A24').value = 'Шкала E, e (мин / макс), Па';
  styleLabelCell(wsAutoCad.getCell('A24'), true);
  wsAutoCad.getCell('B24').value = 300;
  styleInputCell(wsAutoCad.getCell('B24'), '0');
  wsAutoCad.getCell('C24').value = 2200;
  styleInputCell(wsAutoCad.getCell('C24'), '0');
  wsAutoCad.getCell('D24').value = 'Диапазон:';
  styleLabelCell(wsAutoCad.getCell('D24'));
  wsAutoCad.getCell('E24').value = { formula: 'C24-B24' };
  styleFormulaCell(wsAutoCad.getCell('E24'), '0" Па"');
  wsAutoCad.mergeCells('F24:H24');
  wsAutoCad.getCell('F24').value = 'Все активные сечения покрытия (только по пустоте, с μ_возд из Ввод_и_Итоги!C48) связаны с «Покрытие_Расчет»';
  styleLabelCell(wsAutoCad.getCell('F24'));

  styleTableHeader(wsAutoCad, 26, [
    'X (накопл.), мм', 't, °C', 'E, Па', 'e, Па',
    'Коорд. для t (PLINE)', 'Коорд. для E (PLINE)', 'Коорд. для e (PLINE)', 'Плоскость сечения покрытия (пустота)',
  ]);

  for (let slot = 1; slot <= 10; slot++) {
    const r = 26 + slot; // строки 27..36
    wsAutoCad.getRow(r).height = 20;
    const rankMax = `MAX('Покрытие_Расчет'!$L$34:$L$46)`;
    const matchSlot = `MATCH(${slot},'Покрытие_Расчет'!$L$34:$L$46,0)`;

    wsAutoCad.getCell(`A${r}`).value = {
      formula: `IF(${slot}>${rankMax},"",INDEX('Покрытие_Расчет'!$C$34:$C$46,${matchSlot}))`,
    };
    styleFormulaCell(wsAutoCad.getCell(`A${r}`), '0', true);
    wsAutoCad.getCell(`B${r}`).value = {
      formula: `IF(A${r}="","",INDEX('Покрытие_Расчет'!$G$34:$G$46,${matchSlot}))`,
    };
    styleFormulaCell(wsAutoCad.getCell(`B${r}`), excelTempFmt);
    wsAutoCad.getCell(`C${r}`).value = {
      formula: `IF(A${r}="","",INDEX('Покрытие_Расчет'!$H$34:$H$46,${matchSlot}))`,
    };
    styleFormulaCell(wsAutoCad.getCell(`C${r}`), '0.0');
    wsAutoCad.getCell(`D${r}`).value = {
      formula: `IF(A${r}="","",INDEX('Покрытие_Расчет'!$I$34:$I$46,${matchSlot}))`,
    };
    styleFormulaCell(wsAutoCad.getCell(`D${r}`), '0.00');
    wsAutoCad.getCell(`E${r}`).value = {
      formula: `IF(A${r}="","",SUBSTITUTE(A${r},",",".")&","&SUBSTITUTE(ROUND((B${r}-$B$23)/($C$23-$B$23)*$B$22,2),",","."))`,
    };
    styleFormulaCell(wsAutoCad.getCell(`E${r}`), '@', true, true);
    wsAutoCad.getCell(`F${r}`).value = {
      formula: `IF(A${r}="","",SUBSTITUTE(A${r},",",".")&","&SUBSTITUTE(ROUND((C${r}-$B$24)/($C$24-$B$24)*$B$22,2),",","."))`,
    };
    styleFormulaCell(wsAutoCad.getCell(`F${r}`), '@', true, true);
    wsAutoCad.getCell(`G${r}`).value = {
      formula: `IF(A${r}="","",SUBSTITUTE(A${r},",",".")&","&SUBSTITUTE(ROUND((D${r}-$B$24)/($C$24-$B$24)*$B$22,2),",","."))`,
    };
    styleFormulaCell(wsAutoCad.getCell(`G${r}`), '@', true, true);
    wsAutoCad.getCell(`H${r}`).value = {
      formula: `IF(A${r}="","",INDEX('Покрытие_Расчет'!$B$34:$B$46,${matchSlot}))`,
    };
    styleLabelCell(wsAutoCad.getCell(`H${r}`));
  }

  // --- БЛОК 3: ПЕРЕКРЫТИЕ НАД ТЕХНИЧЕСКИМ ПОДПОЛЬЕМ (ПТП) — КООРДИНАТЫ AUTOCAD (строки 38..53) ---
  styleSectionRow(wsAutoCad, 38, 8, '3. ПЕРЕКРЫТИЕ НАД ТЕХНИЧЕСКИМ ПОДПОЛЬЕМ (ПТП) — КООРДИНАТЫ AUTOCAD');

  wsAutoCad.getRow(39).height = 20;
  wsAutoCad.getCell('A39').value = 'Высота рамки (H), мм';
  styleLabelCell(wsAutoCad.getCell('A39'), true);
  wsAutoCad.getCell('B39').value = 500;
  styleInputCell(wsAutoCad.getCell('B39'), '0');
  wsAutoCad.getCell('C39').value = 'мм (или 210)';
  styleLabelCell(wsAutoCad.getCell('C39'));
  wsAutoCad.getCell('D39').value = 'Ширина W:';
  styleLabelCell(wsAutoCad.getCell('D39'), true);
  wsAutoCad.getCell('E39').value = { formula: 'MAX(A44:A53)' };
  styleFormulaCell(wsAutoCad.getCell('E39'), '0" мм"', true, true);
  wsAutoCad.getCell('F39').value = 'Шаг оси t (1°C):';
  styleLabelCell(wsAutoCad.getCell('F39'));
  wsAutoCad.getCell('G39').value = { formula: 'ROUND(B39/(C40-B40),2)' };
  styleFormulaCell(wsAutoCad.getCell('G39'), '0.00" мм"', true);
  wsAutoCad.getCell('H39').value = { formula: '"ARRAYRECT: "&(C40-B40+1)&" строк (ось t)"' };
  styleFormulaCell(wsAutoCad.getCell('H39'), '@');

  wsAutoCad.getRow(40).height = 20;
  wsAutoCad.getCell('A40').value = 'Шкала t (мин / макс), °C';
  styleLabelCell(wsAutoCad.getCell('A40'), true);
  wsAutoCad.getCell('B40').value = 0;
  styleInputCell(wsAutoCad.getCell('B40'), '0');
  wsAutoCad.getCell('C40').value = 22;
  styleInputCell(wsAutoCad.getCell('C40'), '0');
  wsAutoCad.getCell('D40').value = 'Диапазон:';
  styleLabelCell(wsAutoCad.getCell('D40'));
  wsAutoCad.getCell('E40').value = { formula: 'C40-B40' };
  styleFormulaCell(wsAutoCad.getCell('E40'), '0" °C"');
  wsAutoCad.getCell('F40').value = 'Шаг оси E,e (100 Па):';
  styleLabelCell(wsAutoCad.getCell('F40'));
  wsAutoCad.getCell('G40').value = { formula: 'ROUND(B39/((C41-B41)/100),2)' };
  styleFormulaCell(wsAutoCad.getCell('G40'), '0.00" мм"', true);
  wsAutoCad.getCell('H40').value = { formula: '"ARRAYRECT: "&ROUND((C41-B41)/100+1,0)&" строк (ось E,e)"' };
  styleFormulaCell(wsAutoCad.getCell('H40'), '@');

  wsAutoCad.getRow(41).height = 20;
  wsAutoCad.getCell('A41').value = 'Шкала E, e (мин / макс), Па';
  styleLabelCell(wsAutoCad.getCell('A41'), true);
  wsAutoCad.getCell('B41').value = 400;
  styleInputCell(wsAutoCad.getCell('B41'), '0');
  wsAutoCad.getCell('C41').value = 2500;
  styleInputCell(wsAutoCad.getCell('C41'), '0');
  wsAutoCad.getCell('D41').value = 'Диапазон:';
  styleLabelCell(wsAutoCad.getCell('D41'));
  wsAutoCad.getCell('E41').value = { formula: 'C41-B41' };
  styleFormulaCell(wsAutoCad.getCell('E41'), '0" Па"');
  wsAutoCad.mergeCells('F41:H41');
  wsAutoCad.getCell('F41').value = 'Все активные сечения перекрытия ПТП связаны с «Подполье_ПТП»';
  styleLabelCell(wsAutoCad.getCell('F41'));

  styleTableHeader(wsAutoCad, 43, [
    'X (накопл.), мм', 't, °C', 'E, Па', 'e, Па',
    'Коорд. для t (PLINE)', 'Коорд. для E (PLINE)', 'Коорд. для e (PLINE)', 'Плоскость сечения перекрытия ПТП',
  ]);

  for (let slot = 1; slot <= 10; slot++) {
    const r = 43 + slot; // строки 44..53
    wsAutoCad.getRow(r).height = 20;
    const rankMax = `MAX('Подполье_ПТП'!$L$${spRefs.rPtpMoistStart}:$L$${spRefs.rPtpMoistEnd})`;
    const matchSlot = `MATCH(${slot},'Подполье_ПТП'!$L$${spRefs.rPtpMoistStart}:$L$${spRefs.rPtpMoistEnd},0)`;

    wsAutoCad.getCell(`A${r}`).value = {
      formula: `IF(${slot}>${rankMax},"",INDEX('Подполье_ПТП'!$C$${spRefs.rPtpMoistStart}:$C$${spRefs.rPtpMoistEnd},${matchSlot}))`,
    };
    styleFormulaCell(wsAutoCad.getCell(`A${r}`), '0', true);
    wsAutoCad.getCell(`B${r}`).value = {
      formula: `IF(A${r}="","",INDEX('Подполье_ПТП'!$G$${spRefs.rPtpMoistStart}:$G$${spRefs.rPtpMoistEnd},${matchSlot}))`,
    };
    styleFormulaCell(wsAutoCad.getCell(`B${r}`), excelTempFmt);
    wsAutoCad.getCell(`C${r}`).value = {
      formula: `IF(A${r}="","",INDEX('Подполье_ПТП'!$H$${spRefs.rPtpMoistStart}:$H$${spRefs.rPtpMoistEnd},${matchSlot}))`,
    };
    styleFormulaCell(wsAutoCad.getCell(`C${r}`), '0.0');
    wsAutoCad.getCell(`D${r}`).value = {
      formula: `IF(A${r}="","",INDEX('Подполье_ПТП'!$I$${spRefs.rPtpMoistStart}:$I$${spRefs.rPtpMoistEnd},${matchSlot}))`,
    };
    styleFormulaCell(wsAutoCad.getCell(`D${r}`), '0.00');
    wsAutoCad.getCell(`E${r}`).value = {
      formula: `IF(A${r}="","",SUBSTITUTE(A${r},",",".")&","&SUBSTITUTE(ROUND((B${r}-$B$40)/($C$40-$B$40)*$B$39,2),",","."))`,
    };
    styleFormulaCell(wsAutoCad.getCell(`E${r}`), '@', true, true);
    wsAutoCad.getCell(`F${r}`).value = {
      formula: `IF(A${r}="","",SUBSTITUTE(A${r},",",".")&","&SUBSTITUTE(ROUND((C${r}-$B$41)/($C$41-$B$41)*$B$39,2),",","."))`,
    };
    styleFormulaCell(wsAutoCad.getCell(`F${r}`), '@', true, true);
    wsAutoCad.getCell(`G${r}`).value = {
      formula: `IF(A${r}="","",SUBSTITUTE(A${r},",",".")&","&SUBSTITUTE(ROUND((D${r}-$B$41)/($C$41-$B$41)*$B$39,2),",","."))`,
    };
    styleFormulaCell(wsAutoCad.getCell(`G${r}`), '@', true, true);
    wsAutoCad.getCell(`H${r}`).value = {
      formula: `IF(A${r}="","",INDEX('Подполье_ПТП'!$B$${spRefs.rPtpMoistStart}:$B$${spRefs.rPtpMoistEnd},${matchSlot}))`,
    };
    styleLabelCell(wsAutoCad.getCell(`H${r}`));
  }

  // --- БЛОК 4: ПОЛНАЯ ПОШАГОВАЯ ИНСТРУКЦИЯ ПО ПОСТРОЕНИЮ В AUTOCAD (строки 55..61) ---
  styleSectionRow(wsAutoCad, 55, 8, '4. ПОШАГОВАЯ ИНСТРУКЦИЯ ПО АВТОМАТИЧЕСКОМУ ПОСТРОЕНИЮ ГРАФИКА В AUTOCAD');
  const autocadGuideSteps: [string, string][] = [
    [
      'Шаг 1. Подготовка чертежа, слоев и рамки (масштаб 1:1 в мм)',
      'Создайте слои в AutoCAD: «Конструкция» (черный, 0.30 мм), «Штриховка» (серый, 0.13 мм), «Оси» (темно-серый, 0.18 мм), «График_t» (красный, 0.35 мм), «График_E» (синий, 0.35 мм), «График_e» (зеленый/оранжевый, штриховой DASHED, 0.30 мм). Начертите прямоугольную рамку: ширина W = суммарная толщина конструкции (ячейка E5 для стены, E22 для покрытия или E39 для перекрытия ПТП), высота H = 500 мм (или 210 мм). Проведите вертикальные линии границ всех слоев на расстояниях X из столбца A и тонкую пунктирную линию середины утеплителя.',
    ],
    [
      'Шаг 2. Штриховка слоев конструкции (ШТРИХ / HATCH)',
      'Переключитесь на слой «Штриховка» и заштрихуйте материалы слоев (например, ANSI31 — кирпич/камень/штукатурка, ANSI37 — утеплитель, бетон — AR-CONC; воздушную прослойку пустотной плиты оставьте БЕЗ штриховки). Выделите все штриховки → Правая кнопка → Порядок прорисовки → «На задний план», чтобы линии графиков не перекрывались штриховкой.',
    ],
    [
      'Шаг 3. КРИТИЧЕСКИ ВАЖНО — Привязка начала координат в (0,0) и отключение F3 / F12',
      '1) Выделите всю рамку со слоями → введите ПЕРЕНЕСТИ (MOVE) → укажите базовой точкой НИЖНИЙ ЛЕВЫЙ угол рамки → введите #0,0 и нажмите Enter (символ # задает абсолютные координаты!).\n2) ПЕРЕД вставкой кривых ОБЯЗАТЕЛЬНО отключите Объектную привязку (клавиша F3 — должна быть выключена) и Динамический ввод (клавиша F12 — должна быть выключена), иначе AutoCAD будет притягивать точки к углам слоев и искажать график!',
    ],
    [
      'Шаг 4. Автоматическое построение кривых t, E, e вставкой из Excel (ПОЛИЛИНИЯ / PLINE)',
      '1) Сделайте текущим слой «График_t». Выделите в Excel непустые ячейки столбца E (для стены E10:E19, для покрытия E27:E36, для ПТП E44:E53) и нажмите Ctrl+C.\n2) В AutoCAD введите команду ПОЛИЛИНИЯ (или _PLINE) → нажмите Enter → кликните мышью ВНУТРЬ командной строки внизу экрана → нажмите Ctrl+V → затем Enter/Esc! Ломаная t(x) построится мгновенно с точностью до 0.01 мм!\n3) Повторите то же самое на слое «График_E» (столбец F) и на слое «График_e» (столбец G). Для плавного вида кривой E(x) можно выполнить ПОЛРЕД (PEDIT) → выбрать кривую E → «Сгладить» (Fit) или оставить точной полилинией.',
    ],
    [
      'Шаг 5. Построение двух осей Y (t °C и E, e Па) и авторазметка засечек (МАССИВПРЯМОУГ / ARRAYRECT)',
      'Слева от рамки проведите две вертикальные оси высотой H (например, на расстоянии 25 мм от рамки для t, °C и еще на 35 мм левее для E, e, Па). Внизу каждой оси начертите горизонтальную засечку длиной 4–6 мм.\nВыделите засечку оси t → введите МАССИВПРЯМОУГ (ARRAYRECT) → задайте: Столбцы = 1, Строки = значение из H5 (или H22 / H39), Между строками = точный шаг из ячейки G5 (или G22 / G39, мм)! Повторите для оси E, e с шагом из G6 (или G23 / G40) и числом строк из H6 (или H23 / H40). При необходимости расчлените массив (РАСЧЛЕНИТЬ / EXPLODE).',
    ],
    [
      'Шаг 6. Подписи значений, знак градуса (°C) и скрытие штриховки под текстом',
      'Подпишите значения шкал t (°C) и E, e (Па), а также проставьте значения в характерных точках графиков. Чтобы быстро набрать символ градуса ° в AutoCAD, введите %%d (например, 17,6%%dC → отобразится 17,6°C).\nЧтобы штриховка не мешала читать подписи и легенду поверх конструкции: при редактировании текста (МТЕКСТ / MTEXT) откройте на ленте «Маскировка фона» → включите галочки «Использовать маскировку фона» и «Использовать цвет фона чертежа» (отступ 1.15). Для рамки легенды можно также применить команду МАСКИРОВКА (WIPEOUT).',
    ],
  ];

  autocadGuideSteps.forEach(([title, body], idx) => {
    const r = 56 + idx;
    wsAutoCad.getRow(r).height = idx === 2 || idx === 3 ? 66 : 54;
    wsAutoCad.mergeCells(`A${r}:B${r}`);
    wsAutoCad.getCell(`A${r}`).value = title;
    styleLabelCell(wsAutoCad.getCell(`A${r}`), true);
    wsAutoCad.getCell(`A${r}`).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.accentFill } };
    wsAutoCad.mergeCells(`C${r}:H${r}`);
    wsAutoCad.getCell(`C${r}`).value = body;
    styleLabelCell(wsAutoCad.getCell(`C${r}`));
  });

  // =========================================================================
  // 11. ЛИСТ 2: «В_отчет» — ВСЕ ТАБЛИЦЫ В СТРУКТУРЕ ПОЯСНИТЕЛЬНОЙ ЗАПИСКИ (PDF)
  // =========================================================================
  populateReportTablesSheet(
    wsReport,
    {
      citiesEndRow,
      bTypesEndRow,
      matEndRow,
      vbEndRow,
      spRefs,
    },
    calc
  );

  // =========================================================================
  // 12. ЛИСТ 3: «Формулы_расчета» — ВСЕ ФОРМУЛЫ ОТЧЕТА И ПОДРОБНЫЕ ПОДСТАНОВКИ
  // =========================================================================
  populateFormulasSheet(wsFormulas, calc, spRefs);

  return wb;
}

interface BasementSpExcelRefs {
  modeCell: string;
  areaFloorCell: string;
  longSideCell: string;
  shortSideCell: string;
  hBaseCell: string;
  volCell: string;
  rPlinthCell: string;
  nAirCell: string;
  tOutCell: string;
  pActCell: string;
  hPlinthAvgCell: string;
  areaPlinthCell: string;
  z1ModeCell: string;
  z1WallHCell: string;
  hBuriedCell: string;
  w1FloorCell: string;
  rZonesStart: number;
  rZonesEnd: number;
  rZonesTot: number;
  rNetStart: number;
  rNetEnd: number;
  rNetTot: number;
  rhoOutCell: string;
  gVentCell: string;
  uPlinthCell: string;
  uFloorCell: string;
  uCeilCell: string;
  balNumCell: string;
  balDenCell: string;
  balTpAutoCell: string;
  balTpManualCell: string;
  balTauAboveCell: string;
  balTauBelowCell: string;
  uCeilMinCell: string;
  balNumMinCell: string;
  balDenMinCell: string;
  balTpMinCell: string;
  rPtpMoistStart: number;
  rPtpMoistEnd: number;
}

interface ReportSheetContext {
  citiesEndRow: number;
  bTypesEndRow: number;
  matEndRow: number;
  vbEndRow: number;
  spRefs: BasementSpExcelRefs;
}

/**
 * Заполняет лист «В_отчет» всеми таблицами курсовой работы в структуре пояснительной записки
 * (на основе динамических формул и ссылок на расчетные листы, чтобы при любом изменении
 * исходных данных или пароизоляции все таблицы автоматически обновлялись).
 */
function populateReportTablesSheet(
  ws: ExcelJS.Worksheet,
  ctx: ReportSheetContext,
  calc: FullCourseworkCalculation
) {
  ws.columns = [
    { width: 8 },  // A: № / поз.
    { width: 42 }, // B: Наименование / расчетная плоскость / параметр
    { width: 14 }, // C: δ / x / Значение
    { width: 14 }, // D: ρ / ΣR_i / Ед. изм.
    { width: 14 }, // E: λ / t_x зима
    { width: 14 }, // F: s / t_x отоп.
    { width: 14 }, // G: μ / e_x
    { width: 14 }, // H: R_i / E_x
    { width: 16 }, // I: R_п.i / Запас
    { width: 16 }, // J: Класс / Статус
    { width: 24 }, // K: Источник / Примечание
  ];

  styleTitleBanner(
    ws,
    11,
    'ТАБЛИЦЫ ДЛЯ ВСТАВКИ В ПОЯСНИТЕЛЬНУЮ ЗАПИСКУ (ЛИСТ «В_отчет»)',
    'Все таблицы полностью синхронизированы с пояснительной запиской в Word / PDF и расчетными листами Excel'
  );

  let r = 4;

  // =========================================================================
  // ТАБЛИЦА 1.1 — Климатические параметры пункта строительства
  // =========================================================================
  styleSectionRow(ws, r, 11, 'Таблица 1.1 – Климатические параметры пункта строительства (СН 2.04.02-2020 / СП 2.04.04-2026)');
  r++;
  ws.getRow(r).height = 28;
  ws.mergeCells(`A${r}:D${r}`);
  ws.getCell(`A${r}`).value = 'Параметры наружного климата';
  styleTableHeader(ws.getCell(`A${r}`));
  ws.getCell(`E${r}`).value = 'Обозначение';
  styleTableHeader(ws.getCell(`E${r}`));
  ws.getCell(`F${r}`).value = 'Ед. изм.';
  styleTableHeader(ws.getCell(`F${r}`));
  ws.getCell(`G${r}`).value = 'Числовые значения';
  styleTableHeader(ws.getCell(`G${r}`));
  ws.mergeCells(`H${r}:K${r}`);
  ws.getCell(`H${r}`).value = 'Нормативный источник (СП 2.04.04-2026 / СП 2.04.01-2020)';
  styleTableHeader(ws.getCell(`H${r}`));
  r++;

  const climateTableRows: [string, string, string, string, string, string][] = [
    ['Температура воздуха наиболее холодных суток обеспеченностью 0,98', 't_х.с^(0,98)', '°C', 'Ввод_и_Итоги!F8', '0.0', 'СП 2.04.04-2026, табл. 5.1, графа 3'],
    ['Температура воздуха наиболее холодных суток обеспеченностью 0,92', 't_х.с^(0,92)', '°C', 'Ввод_и_Итоги!F9', '0.0', 'СП 2.04.04-2026, табл. 5.1, графа 4'],
    ['Температура воздуха наиболее холодной пятидневки обеспеченностью 0,98', 't_х.п^(0,98)', '°C', 'Ввод_и_Итоги!F10', '0.0', 'СП 2.04.04-2026, табл. 5.1, графа 5'],
    ['Температура воздуха наиболее холодной пятидневки обеспеченностью 0,92', 't_х.п^(0,92)', '°C', 'Ввод_и_Итоги!F11', '0.0', 'СП 2.04.04-2026, табл. 5.1, графа 6'],
    ['Температура воздуха наиболее холодных трёх суток обеспеченностью 0,92', 't_х.тр.с^(0,92)', '°C', 'Ввод_и_Итоги!F22', '0.0', 'СП 2.04.01-2020, табл. 6.3 (расчетная)'],
    ['Средняя скорость ветра за отопительный период (три наиболее холодных месяца)', 'v_ср', 'м/с', 'Ввод_и_Итоги!F12', '0.0', 'СП 2.04.04-2026, табл. 5.1, графа 19'],
    ['Средняя температура воздуха за отопительный период', 't_н.от', '°C', 'Ввод_и_Итоги!F13', '0.0', 'СП 2.04.04-2026, табл. 5.1, графа 11'],
    ['Продолжительность отопительного периода', 'z_от', 'сут.', 'Ввод_и_Итоги!F14', '0', 'СП 2.04.04-2026, табл. 5.1, графа 12'],
    ['Средняя относительная влажность воздуха за отопительный период', 'φ_н.от', '%', 'Ввод_и_Итоги!F15', '0', 'СП 2.04.04-2026, табл. 5.1, графа 15'],
  ];

  for (const [label, sym, unit, formula, fmt, source] of climateTableRows) {
    ws.getRow(r).height = 20;
    ws.mergeCells(`A${r}:D${r}`);
    ws.getCell(`A${r}`).value = label;
    styleLabelCell(ws.getCell(`A${r}`));
    ws.getCell(`E${r}`).value = sym;
    styleFormulaCell(ws.getCell(`E${r}`), '@', 'center');
    ws.getCell(`F${r}`).value = unit;
    styleFormulaCell(ws.getCell(`F${r}`), '@', 'center');
    ws.getCell(`G${r}`).value = { formula };
    styleFormulaCell(ws.getCell(`G${r}`), fmt, 'center', true);
    ws.mergeCells(`H${r}:K${r}`);
    ws.getCell(`H${r}`).value = source;
    styleLabelCell(ws.getCell(`H${r}`));
    r++;
  }

  r++;

  // =========================================================================
  // ТАБЛИЦА 1.2 — Параметры микроклимата помещений и нормативные требования
  // =========================================================================
  styleSectionRow(ws, r, 11, 'Таблица 1.2 – Параметры микроклимата помещений и нормативные требования (СН 2.04.02-2020 / СП 2.04.01-2020)');
  r++;
  ws.getRow(r).height = 28;
  ws.mergeCells(`A${r}:D${r}`);
  ws.getCell(`A${r}`).value = 'Параметр внутреннего микроклимата и теплозащиты';
  styleTableHeader(ws.getCell(`A${r}`));
  ws.getCell(`E${r}`).value = 'Обозначение';
  styleTableHeader(ws.getCell(`E${r}`));
  ws.getCell(`F${r}`).value = 'Ед. изм.';
  styleTableHeader(ws.getCell(`F${r}`));
  ws.getCell(`G${r}`).value = 'Значение';
  styleTableHeader(ws.getCell(`G${r}`));
  ws.mergeCells(`H${r}:K${r}`);
  ws.getCell(`H${r}`).value = 'Нормативный источник';
  styleTableHeader(ws.getCell(`H${r}`));
  r++;

  const microclimateTableRows: [string, string, string, string | number, string, string][] = [
    ['Расчетная температура внутреннего воздуха', 't_в', '°C', 'Ввод_и_Итоги!C26', '0.0', 'ГОСТ 30494-2011 / СН 2.04.02-2020, табл. 7.1'],
    ['Расчетная относительная влажность внутреннего воздуха', 'φ_в', '%', 'Ввод_и_Итоги!C27', '0', 'ГОСТ 30494-2011 / СН 2.04.02-2020, табл. 7.1'],
    ['Минимально допустимая температура воздуха в техподполье', 't_п.мин', '°C', 'Подполье_ПТП!F15', '0.0', 'СП 2.04.01-2020, Прил. К.1'],
    ['Нормативное сопротивление теплопередаче наружной стены', 'R_т.норм.ст', 'м²·°C/Вт', 'Ввод_и_Итоги!F26', '0.00', 'СН 2.04.02-2020, табл. 5.1'],
    ['Нормативное сопротивление теплопередаче покрытия (чердака)', 'R_т.норм.пк', 'м²·°C/Вт', 'Ввод_и_Итоги!F27', '0.00', 'СН 2.04.02-2020, табл. 5.1'],
    ['Справочное сопротивление перекрытия ПТП (табл. 7.1 СН)', 'R_т.норм.птп', 'м²·°C/Вт', 'Ввод_и_Итоги!F28', '0.00', 'СН 2.04.02-2020, табл. 7.1'],
    ['Нормируемый температурный перепад для наружных стен', 'Δt_в.норм.ст', '°C', 'Ввод_и_Итоги!F29', '0.0', 'СП 2.04.01-2020, табл. 6.5'],
    ['Нормируемый температурный перепад для покрытия (чердака)', 'Δt_в.норм.пк', '°C', 'Ввод_и_Итоги!F30', '0.0', 'СП 2.04.01-2020, табл. 6.5'],
    ['Нормируемый температурный перепад для перекрытия ПТП', 'Δt_в.норм.птп', '°C', `INDEX('Справ_ТипыЗданий'!$I$2:$I$${ctx.bTypesEndRow},MATCH('Ввод_и_Итоги'!$C$5,'Справ_ТипыЗданий'!$B$2:$B$${ctx.bTypesEndRow},0))`, '0.0', 'СП 2.04.01-2020, табл. 6.5'],
  ];

  for (const [label, sym, unit, valOrF, fmt, source] of microclimateTableRows) {
    ws.getRow(r).height = 20;
    ws.mergeCells(`A${r}:D${r}`);
    ws.getCell(`A${r}`).value = label;
    styleLabelCell(ws.getCell(`A${r}`));
    ws.getCell(`E${r}`).value = sym;
    styleFormulaCell(ws.getCell(`E${r}`), '@', 'center');
    ws.getCell(`F${r}`).value = unit;
    styleFormulaCell(ws.getCell(`F${r}`), '@', 'center');
    if (typeof valOrF === 'number') {
      ws.getCell(`G${r}`).value = valOrF;
      styleFormulaCell(ws.getCell(`G${r}`), fmt, 'center', true);
    } else {
      ws.getCell(`G${r}`).value = { formula: valOrF };
      styleFormulaCell(ws.getCell(`G${r}`), fmt, 'center', true);
    }
    ws.mergeCells(`H${r}:K${r}`);
    ws.getCell(`H${r}`).value = source;
    styleLabelCell(ws.getCell(`H${r}`));
    r++;
  }

  r++;

  // =========================================================================
  // ТАБЛИЦА 2.1 — Теплотехнические характеристики материалов слоев наружной стены
  // =========================================================================
  styleSectionRow(ws, r, 11, 'Таблица 2.1 – Теплотехнические характеристики материалов слоев наружной стены');
  r++;
  ws.getRow(r).height = 36;
  const wallMatHeaders = [
    '№',
    'Наименование материала слоев (изнутри наружу)',
    'Толщина δ_i, м',
    'Плотность ρ_0, кг/м³',
    'λ, Вт/(м·°C)',
    's, Вт/(м²·°C)',
    'μ, мг/(м·ч·Па)',
    'R_i, м²·°C/Вт',
    'R_п.i, м²·ч·Па/мг',
  ];
  wallMatHeaders.forEach((h, idx) => {
    const colIdx = idx + 1;
    if (colIdx < 9) {
      const cell = ws.getRow(r).getCell(colIdx);
      cell.value = h;
      styleTableHeader(cell);
    } else {
      ws.mergeCells(`I${r}:K${r}`);
      ws.getCell(`I${r}`).value = h;
      styleTableHeader(ws.getCell(`I${r}`));
    }
  });
  r++;

  // Слои 1..5 наружной стены
  for (let i = 0; i < 5; i++) {
    const srcRow = 7 + i;
    ws.getRow(r).height = 20;
    ws.getCell(`A${r}`).value = { formula: `Стена_Расчет!A${srcRow}` };
    styleFormulaCell(ws.getCell(`A${r}`), '@', 'center');
    ws.getCell(`B${r}`).value = { formula: `Стена_Расчет!B${srcRow}` };
    styleFormulaCell(ws.getCell(`B${r}`), '@', 'left');
    ws.getCell(`C${r}`).value = { formula: `Стена_Расчет!D${srcRow}` };
    styleFormulaCell(ws.getCell(`C${r}`), '0.000', 'right', true);
    ws.getCell(`D${r}`).value = {
      formula: `IF(Стена_Расчет!C${srcRow}="INSULATION",'Ввод_и_Итоги'!$F$32,IFERROR(INDEX('Справ_Материалы'!$C$2:$C$${ctx.matEndRow},MATCH(Стена_Расчет!C${srcRow},'Справ_Материалы'!$A$2:$A$${ctx.matEndRow},0)),""))`,
    };
    styleFormulaCell(ws.getCell(`D${r}`), '0', 'right');
    ws.getCell(`E${r}`).value = { formula: `Стена_Расчет!E${srcRow}` };
    styleFormulaCell(ws.getCell(`E${r}`), '0.0000', 'right');
    ws.getCell(`F${r}`).value = { formula: `Стена_Расчет!G${srcRow}` };
    styleFormulaCell(ws.getCell(`F${r}`), '0.00', 'right');
    ws.getCell(`G${r}`).value = { formula: `Стена_Расчет!I${srcRow}` };
    styleFormulaCell(ws.getCell(`G${r}`), '0.0000', 'right');
    ws.getCell(`H${r}`).value = { formula: `Стена_Расчет!F${srcRow}` };
    styleFormulaCell(ws.getCell(`H${r}`), '0.0000', 'right');
    ws.mergeCells(`I${r}:K${r}`);
    ws.getCell(`I${r}`).value = { formula: `Стена_Расчет!J${srcRow}` };
    styleFormulaCell(ws.getCell(`I${r}`), '0.000', 'right');
    r++;
  }

  // Строка пароизоляции стены
  ws.getRow(r).height = 20;
  ws.getCell(`A${r}`).value = 'ПИ';
  styleFormulaCell(ws.getCell(`A${r}`), '@', 'center', true);
  ws.getCell(`B${r}`).value = { formula: `Стена_Расчет!B12` };
  styleFormulaCell(ws.getCell(`B${r}`), '@', 'left', true);
  ws.getCell(`C${r}`).value = { formula: `Стена_Расчет!D12` };
  styleFormulaCell(ws.getCell(`C${r}`), '0.000', 'right', true);
  ws.getCell(`D${r}`).value = '—';
  styleFormulaCell(ws.getCell(`D${r}`), '@', 'center');
  ws.getCell(`E${r}`).value = { formula: `Стена_Расчет!E12` };
  styleFormulaCell(ws.getCell(`E${r}`), '0.00', 'right');
  ws.getCell(`F${r}`).value = { formula: `Стена_Расчет!G12` };
  styleFormulaCell(ws.getCell(`F${r}`), '0.00', 'right');
  ws.getCell(`G${r}`).value = { formula: `Стена_Расчет!I12` };
  styleFormulaCell(ws.getCell(`G${r}`), '0.0000', 'right');
  ws.getCell(`H${r}`).value = { formula: `Стена_Расчет!F12` };
  styleFormulaCell(ws.getCell(`H${r}`), '0.0000', 'right');
  ws.mergeCells(`I${r}:K${r}`);
  ws.getCell(`I${r}`).value = { formula: `Стена_Расчет!J12` };
  styleFormulaCell(ws.getCell(`I${r}`), '0.000', 'right', true);
  r++;

  // Итого по стене
  ws.getRow(r).height = 24;
  ws.mergeCells(`A${r}:B${r}`);
  ws.getCell(`A${r}`).value = 'Итого по наружной стене (R_0, R_п, D):';
  styleResultCell(ws.getCell(`A${r}`), '@', 'right');
  ws.getCell(`C${r}`).value = { formula: 'SUM(Стена_Расчет!D7:D12)' };
  styleResultCell(ws.getCell(`C${r}`), '0.000');
  ws.getCell(`D${r}`).value = '—';
  styleResultCell(ws.getCell(`D${r}`), '@', 'center');
  ws.getCell(`E${r}`).value = '—';
  styleResultCell(ws.getCell(`E${r}`), '@', 'center');
  ws.getCell(`F${r}`).value = '—';
  styleResultCell(ws.getCell(`F${r}`), '@', 'center');
  ws.getCell(`G${r}`).value = '—';
  styleResultCell(ws.getCell(`G${r}`), '@', 'center');
  ws.getCell(`H${r}`).value = { formula: '"R₀ = "&ROUND(Стена_Расчет!C16,2)' };
  styleResultCell(ws.getCell(`H${r}`), '@', 'center');
  ws.mergeCells(`I${r}:K${r}`);
  ws.getCell(`I${r}`).value = { formula: '"Rп = "&ROUND(Стена_Расчет!C21,2)' };
  styleResultCell(ws.getCell(`I${r}`), '@', 'center');
  r += 2;

  // =========================================================================
  // ТАБЛИЦА 2.2 — Распределение температуры и упругости водяного пара в наружной стене
  // Если есть конденсация — выводим ДВА ВАРИАНТА (Вариант 1 без ПИ и Вариант 2 с ПИ)
  // =========================================================================
  const hasWallCondensation = Boolean(
    calc.wall.condensationRisk ||
    calc.wall.unprotectedVariant?.condensationRisk ||
    calc.wall.protectedVariant
  );

  const renderWallMoistureProfileTable = (
    subTitle: string,
    profilePts: CrossSectionTemperaturePoint[],
    isProtected: boolean
  ) => {
    styleSectionRow(ws, r, 11, subTitle);
    r++;
    ws.getRow(r).height = 36;
    [
      '№ пл.',
      'Расчетная плоскость / граница слоя',
      'x, мм',
      'ΣR_i, м²·°C/Вт',
      't_x (зима), °C',
      't_x (от. пер.), °C',
      'e_x, Па',
      'E_x, Па',
      'E_x − e_x, Па',
    ].forEach((h, idx) => {
      const cell = ws.getRow(r).getCell(idx + 1);
      cell.value = h;
      styleTableHeader(cell);
    });
    ws.mergeCells(`J${r}:K${r}`);
    ws.getCell(`J${r}`).value = 'Условие e_x ≤ E_x / Заключение';
    styleTableHeader(ws.getCell(`J${r}`));
    r++;

    profilePts.forEach((pt, pIdx) => {
      ws.getRow(r).height = 20;
      ws.getCell(`A${r}`).value =
        pIdx === 0
          ? 'вн.'
          : pIdx === profilePts.length - 1
          ? 'нар.'
          : `${pIdx}${pt.isVaporBarrier ? ' (ПИ)' : pt.isInsulationMidpoint ? ' (сер.)' : ''}`;
      styleFormulaCell(ws.getCell(`A${r}`), '@', 'center', Boolean(pt.isVaporBarrier || pt.isInsulationMidpoint));
      ws.getCell(`B${r}`).value = pt.planeName;
      styleFormulaCell(ws.getCell(`B${r}`), '@', 'left', Boolean(pt.isVaporBarrier || pt.isInsulationMidpoint));
      ws.getCell(`C${r}`).value = Math.round(pt.coord_x_mm);
      styleFormulaCell(ws.getCell(`C${r}`), '0', 'right');
      ws.getCell(`D${r}`).value = +pt.R_cumulative.toFixed(3);
      styleFormulaCell(ws.getCell(`D${r}`), '0.000', 'right');
      const reportTempDec = calc.internalConditions.roundTemperaturesToOneDecimal ? 1 : 2;
      const reportTempFmt = reportTempDec === 1 ? '0.0' : '0.00';
      ws.getCell(`E${r}`).value = +pt.temp_winter.toFixed(reportTempDec);
      styleFormulaCell(ws.getCell(`E${r}`), reportTempFmt, 'right');
      ws.getCell(`F${r}`).value = +pt.temp_heating.toFixed(reportTempDec);
      styleFormulaCell(ws.getCell(`F${r}`), reportTempFmt, 'right', true);
      ws.getCell(`G${r}`).value = +pt.e_partial.toFixed(2);
      styleFormulaCell(ws.getCell(`G${r}`), '0.00', 'right', true);
      ws.getCell(`H${r}`).value = +pt.E_sat.toFixed(1);
      styleFormulaCell(ws.getCell(`H${r}`), '0.0', 'right', true);
      ws.getCell(`I${r}`).value = +pt.delta_margin.toFixed(1);
      styleFormulaCell(ws.getCell(`I${r}`), '0.0', 'right', true);
      ws.mergeCells(`J${r}:K${r}`);
      const isCond = pt.delta_margin < 0 && pIdx > 0 && pIdx < profilePts.length - 1;
      ws.getCell(`J${r}`).value = isCond ? 'e_x > E_x — ЗОНА КОНДЕНСАЦИИ ✗' : 'e_x ≤ E_x — норма ✓';
      styleFormulaCell(ws.getCell(`J${r}`), '@', 'center', isCond);
      r++;
    });

    ws.getRow(r).height = 24;
    ws.mergeCells(`A${r}:K${r}`);
    ws.getCell(`A${r}`).value = isProtected
      ? 'Вывод по Варианту 2 (с пароизоляцией): При установке расчетного слоя пароизоляции во всех сечениях стены e_x < E_x — выпадение конденсата полностью исключено.'
      : 'Вывод по Варианту 1 (без пароизоляции): В толще стены возникает зона конденсации (e_x ≥ E_x) — требуется обязательное устройство пароизоляционного слоя с теплой стороны (СП 2.04.01-2020 п. 10.6).';
    styleResultCell(ws.getCell(`A${r}`), '@', 'left');
    r += 2;
  };

  if (hasWallCondensation && calc.wall.unprotectedVariant) {
    renderWallMoistureProfileTable(
      'Таблица 2.2а – Тепловлажностный режим наружной стены БЕЗ ПАРОИЗОЛЯЦИИ (Вариант 1)',
      calc.wall.unprotectedVariant.crossSectionProfile,
      false
    );
    renderWallMoistureProfileTable(
      'Таблица 2.2б – Тепловлажностный режим наружной стены С ПАРОИЗОЛЯЦИЕЙ (Вариант 2)',
      (calc.wall.protectedVariant ?? calc.wall).crossSectionProfile,
      true
    );
  } else {
    renderWallMoistureProfileTable(
      'Таблица 2.2 – Распределение температуры и парциального давления водяного пара в наружной стене',
      calc.wall.crossSectionProfile,
      true
    );
  }

  // =========================================================================
  // ТАБЛИЦА 3.1 — Характеристики материалов покрытия / чердачного перекрытия
  // =========================================================================
  styleSectionRow(
    ws,
    r,
    11,
    'Таблица 3.1 – Теплотехнические характеристики материалов слоев покрытия (чердачного перекрытия)'
  );
  r++;
  ws.getRow(r).height = 36;
  [
    '№',
    'Наименование материала слоев конструкции',
    'Толщина δ_i, м',
    'Плотность ρ_0, кг/м³',
    'λ, Вт/(м·°C)',
    's, Вт/(м²·°C)',
    'μ, мг/(м·ч·Па)',
    'R_i, м²·°C/Вт',
    'R_п.i, м²·ч·Па/мг',
  ].forEach((h, idx) => {
    const colIdx = idx + 1;
    if (colIdx < 9) {
      const cell = ws.getRow(r).getCell(colIdx);
      cell.value = h;
      styleTableHeader(cell);
    } else {
      ws.mergeCells(`I${r}:K${r}`);
      ws.getCell(`I${r}`).value = h;
      styleTableHeader(ws.getCell(`I${r}`));
    }
  });
  r++;

  // Слои 1..6 + ПИ покрытия из единой таблицы Покрытие_Расчет!A7:K13 (аналогично Стена_Расчет!)
  for (let srcRow = 7; srcRow <= 13; srcRow++) {
    const isSlab = srcRow === 9;
    const isIns = srcRow === 10;
    const isVb = srcRow === 13;
    const isBoldRow = isSlab || isIns || isVb;
    ws.getRow(r).height = 20;
    ws.getCell(`A${r}`).value = { formula: `Покрытие_Расчет!A${srcRow}` };
    styleFormulaCell(ws.getCell(`A${r}`), '@', 'center', isBoldRow);
    ws.getCell(`B${r}`).value = { formula: `Покрытие_Расчет!B${srcRow}` };
    styleFormulaCell(ws.getCell(`B${r}`), '@', 'left', isBoldRow);
    ws.getCell(`C${r}`).value = { formula: `Покрытие_Расчет!D${srcRow}` };
    styleFormulaCell(ws.getCell(`C${r}`), isVb ? '0.0000' : '0.000', 'right', isBoldRow);
    ws.getCell(`D${r}`).value = isSlab
      ? 2500
      : isIns
      ? { formula: "'Ввод_и_Итоги'!$F$32" }
      : isVb
      ? '—'
      : {
          formula: `IF(Покрытие_Расчет!C${srcRow}="","—",IFERROR(INDEX('Справ_Материалы'!$C$2:$C$${ctx.matEndRow},MATCH(Покрытие_Расчет!C${srcRow},'Справ_Материалы'!$A$2:$A$${ctx.matEndRow},0)),"—"))`,
        };
    styleFormulaCell(ws.getCell(`D${r}`), isVb ? '@' : '0', isVb ? 'center' : 'right');
    ws.getCell(`E${r}`).value = { formula: `Покрытие_Расчет!E${srcRow}` };
    styleFormulaCell(ws.getCell(`E${r}`), isIns ? '0.0000' : '0.00', 'right');
    ws.getCell(`F${r}`).value = { formula: `Покрытие_Расчет!G${srcRow}` };
    styleFormulaCell(ws.getCell(`F${r}`), '0.00', 'right');
    ws.getCell(`G${r}`).value = { formula: `Покрытие_Расчет!I${srcRow}` };
    styleFormulaCell(ws.getCell(`G${r}`), isVb ? '0.00000' : '0.0000', 'right');
    ws.getCell(`H${r}`).value = { formula: `Покрытие_Расчет!F${srcRow}` };
    styleFormulaCell(ws.getCell(`H${r}`), '0.0000', 'right', isBoldRow);
    ws.mergeCells(`I${r}:K${r}`);
    ws.getCell(`I${r}`).value = { formula: `Покрытие_Расчет!J${srcRow}` };
    styleFormulaCell(ws.getCell(`I${r}`), '0.000', 'right', isBoldRow);
    r++;
  }

  // Справочная строка воздушной прослойки многопустотной плиты (R_в.п = 0,15, μ_возд = 1 или R_п.возд = 0)
  ws.getRow(r).height = 20;
  ws.getCell(`A${r}`).value = '3.а';
  styleFormulaCell(ws.getCell(`A${r}`), '@', 'center');
  ws.getCell(`B${r}`).value = {
    formula: 'IF(\'Ввод_и_Итоги\'!$C$48="μ_возд = 1 (δ/1)","в т.ч. воздушная прослойка плиты (пустота d, R_в.п = 0,15, μ_возд = 1)","в т.ч. воздушная прослойка плиты (пустота d, R_в.п = 0,15, R_п.возд = 0)")',
  };
  styleFormulaCell(ws.getCell(`B${r}`), '@', 'left');
  ws.getCell(`C${r}`).value = { formula: 'Покрытие_Расчет!H16' };
  styleFormulaCell(ws.getCell(`C${r}`), '0.000', 'right');
  ws.getCell(`D${r}`).value = '—';
  styleFormulaCell(ws.getCell(`D${r}`), '@', 'center');
  ws.getCell(`E${r}`).value = '—';
  styleFormulaCell(ws.getCell(`E${r}`), '@', 'center');
  ws.getCell(`F${r}`).value = 0;
  styleFormulaCell(ws.getCell(`F${r}`), '0.00', 'right');
  ws.getCell(`G${r}`).value = {
    formula: 'IF(\'Ввод_и_Итоги\'!$C$48="μ_возд = 1 (δ/1)",1,"—")',
  };
  styleFormulaCell(ws.getCell(`G${r}`), '@', 'center');
  ws.getCell(`H${r}`).value = 0.15;
  styleFormulaCell(ws.getCell(`H${r}`), '0.0000', 'right');
  ws.mergeCells(`I${r}:K${r}`);
  ws.getCell(`I${r}`).value = { formula: 'Покрытие_Расчет!C25' };
  styleFormulaCell(ws.getCell(`I${r}`), '0.000', 'right');
  r++;

  // Итого по покрытию (только сечение по пустоте: фактическое R_0^ф, D_пуст, R_п.возд и R_п)
  ws.getRow(r).height = 24;
  ws.mergeCells(`A${r}:B${r}`);
  ws.getCell(`A${r}`).value = 'Итого по покрытию (фактическое R_0^ф, D_пуст, R_п по пустоте):';
  styleResultCell(ws.getCell(`A${r}`), '@', 'right');
  ws.getCell(`C${r}`).value = { formula: 'SUM(Покрытие_Расчет!D7:D13)' };
  styleResultCell(ws.getCell(`C${r}`), '0.000');
  ws.getCell(`D${r}`).value = '—';
  styleResultCell(ws.getCell(`D${r}`), '@', 'center');
  ws.getCell(`E${r}`).value = { formula: '"R₀ф = "&ROUND(Покрытие_Расчет!C19,2)' };
  styleResultCell(ws.getCell(`E${r}`), '@', 'center');
  ws.getCell(`F${r}`).value = { formula: '"R₀.прив = "&ROUND(Покрытие_Расчет!C20,2)' };
  styleResultCell(ws.getCell(`F${r}`), '@', 'center');
  ws.getCell(`G${r}`).value = { formula: '"Dпуст = "&ROUND(Покрытие_Расчет!C21,2)' };
  styleResultCell(ws.getCell(`G${r}`), '@', 'center');
  ws.getCell(`H${r}`).value = { formula: '"Rп.возд = "&ROUND(Покрытие_Расчет!C25,3)' };
  styleResultCell(ws.getCell(`H${r}`), '@', 'center');
  ws.mergeCells(`I${r}:K${r}`);
  ws.getCell(`I${r}`).value = { formula: '"Rп = "&ROUND(Покрытие_Расчет!C24,2)' };
  styleResultCell(ws.getCell(`I${r}`), '@', 'center');
  r += 2;

  // =========================================================================
  // ТАБЛИЦА 3.2 — Распределение t_x, E_x, e_x в покрытии (сечение по пустоте)
  // Если есть конденсация — выводим ДВА ВАРИАНТА (Вариант 1 без ПИ и Вариант 2 с ПИ)
  // =========================================================================
  const hasRoofCondensation = Boolean(
    calc.roof.moistureCondensationRisk ||
    calc.roof.voidSection?.condensationRisk ||
    calc.roof.unprotectedVoidSection?.condensationRisk ||
    calc.roof.protectedVoidSection
  );

  const renderRoofMoistureProfileTable = (
    subTitle: string,
    profilePts: CrossSectionTemperaturePoint[],
    isProtected: boolean
  ) => {
    styleSectionRow(ws, r, 11, subTitle);
    r++;
    ws.getRow(r).height = 36;
    [
      '№ пл.',
      'Расчетная плоскость / граница слоя',
      'x, мм',
      'ΣR_i, м²·°C/Вт',
      't_x (зима), °C',
      't_x (от. пер.), °C',
      'e_x, Па',
      'E_x, Па',
      'E_x − e_x, Па',
    ].forEach((h, idx) => {
      const cell = ws.getRow(r).getCell(idx + 1);
      cell.value = h;
      styleTableHeader(cell);
    });
    ws.mergeCells(`J${r}:K${r}`);
    ws.getCell(`J${r}`).value = 'Условие e_x ≤ E_x / Заключение';
    styleTableHeader(ws.getCell(`J${r}`));
    r++;

    profilePts.forEach((pt, pIdx) => {
      ws.getRow(r).height = 20;
      ws.getCell(`A${r}`).value =
        pIdx === 0
          ? 'вн.'
          : pIdx === profilePts.length - 1
          ? 'нар.'
          : `${pIdx}${pt.isVaporBarrier ? ' (ПИ)' : pt.isInsulationMidpoint ? ' (сер.)' : ''}`;
      styleFormulaCell(ws.getCell(`A${r}`), '@', 'center', Boolean(pt.isVaporBarrier || pt.isInsulationMidpoint));
      ws.getCell(`B${r}`).value = pt.planeName;
      styleFormulaCell(ws.getCell(`B${r}`), '@', 'left', Boolean(pt.isVaporBarrier || pt.isInsulationMidpoint));
      ws.getCell(`C${r}`).value = Math.round(pt.coord_x_mm);
      styleFormulaCell(ws.getCell(`C${r}`), '0', 'right');
      ws.getCell(`D${r}`).value = +pt.R_cumulative.toFixed(3);
      styleFormulaCell(ws.getCell(`D${r}`), '0.000', 'right');
      const reportRoofTempDec = calc.internalConditions.roundTemperaturesToOneDecimal ? 1 : 2;
      const reportRoofTempFmt = reportRoofTempDec === 1 ? '0.0' : '0.00';
      ws.getCell(`E${r}`).value = +pt.temp_winter.toFixed(reportRoofTempDec);
      styleFormulaCell(ws.getCell(`E${r}`), reportRoofTempFmt, 'right');
      ws.getCell(`F${r}`).value = +pt.temp_heating.toFixed(reportRoofTempDec);
      styleFormulaCell(ws.getCell(`F${r}`), reportRoofTempFmt, 'right', true);
      ws.getCell(`G${r}`).value = +pt.e_partial.toFixed(2);
      styleFormulaCell(ws.getCell(`G${r}`), '0.00', 'right', true);
      ws.getCell(`H${r}`).value = +pt.E_sat.toFixed(1);
      styleFormulaCell(ws.getCell(`H${r}`), '0.0', 'right', true);
      ws.getCell(`I${r}`).value = +pt.delta_margin.toFixed(1);
      styleFormulaCell(ws.getCell(`I${r}`), '0.0', 'right', true);
      ws.mergeCells(`J${r}:K${r}`);
      const isCond = pt.delta_margin < 0 && pIdx > 0 && pIdx < profilePts.length - 1;
      ws.getCell(`J${r}`).value = isCond ? 'e_x > E_x — ЗОНА КОНДЕНСАЦИИ ✗' : 'e_x ≤ E_x — норма ✓';
      styleFormulaCell(ws.getCell(`J${r}`), '@', 'center', isCond);
      r++;
    });

    ws.getRow(r).height = 24;
    ws.mergeCells(`A${r}:K${r}`);
    ws.getCell(`A${r}`).value = isProtected
      ? 'Вывод по Варианту 2 (с пароизоляцией): При установке расчетного слоя пароизоляции по плите во всех сечениях e_x < E_x — конденсат в покрытии исключен.'
      : 'Вывод по Варианту 1 (без пароизоляции): Без пароизоляции в толще покрытия возникает зона конденсации (e_x ≥ E_x) — требуется устройство пароизоляционного слоя по ж/б плите.';
    styleResultCell(ws.getCell(`A${r}`), '@', 'left');
    r += 2;
  };

  const roofVoidPts =
    calc.roof.voidSection?.crossSectionProfile ??
    calc.roof.worstSection?.crossSectionProfile ??
    [];

  if (hasRoofCondensation && calc.roof.unprotectedVoidSection) {
    renderRoofMoistureProfileTable(
      'Таблица 3.2а – Тепловлажностный режим покрытия БЕЗ ПАРОИЗОЛЯЦИИ (Вариант 1)',
      calc.roof.unprotectedVoidSection.crossSectionProfile,
      false
    );
    renderRoofMoistureProfileTable(
      'Таблица 3.2б – Тепловлажностный режим покрытия С ПАРОИЗОЛЯЦИЕЙ (Вариант 2)',
      (calc.roof.protectedVoidSection ?? calc.roof.voidSection).crossSectionProfile,
      true
    );
  } else {
    renderRoofMoistureProfileTable(
      'Таблица 3.2 – Распределение температуры и парциального давления водяного пара в покрытии (по пустоте)',
      roofVoidPts,
      true
    );
  }

  // =========================================================================
  // РАЗДЕЛ 4 В ОТЧЕТЕ: ТЕПЛОВОЙ БАЛАНС ПОДПОЛЬЯ (СП 2.04.01-2020, ПРИЛ. К.1) И ПТП
  // =========================================================================
  const sp = ctx.spRefs;

  // ТАБЛИЦА 4.1 — 4 зоны пола по грунту (СП 2.04.01-2020 Прил. К.1)
  styleSectionRow(
    ws,
    r,
    11,
    'Таблица 4.1 – Расчет приведенного сопротивления теплопередаче пола по грунту по 4 зонам (СП 2.04.01-2020, Прил. К.1)'
  );
  r++;
  ws.getRow(r).height = 30;
  [
    'Зона',
    'R_i, м²·°C/Вт',
    'h_ст, м',
    'w_i (пол), м',
    'F_стена, м²',
    'F_пол, м²',
    'F_i, м²',
    'F_i / R_i, Вт/°C',
  ].forEach((h, idx) => {
    const cell = ws.getRow(r).getCell(idx + 1);
    cell.value = h;
    styleTableHeader(cell);
  });
  ws.mergeCells(`I${r}:K${r}`);
  ws.getCell(`I${r}`).value = 'Область зоны (ширина полосы 2,0 м)';
  styleTableHeader(ws.getCell(`I${r}`));
  r++;

  for (let srcRow = sp.rZonesStart; srcRow <= sp.rZonesEnd; srcRow++) {
    ws.getRow(r).height = 20;
    ws.getCell(`A${r}`).value = { formula: `Подполье_ПТП!A${srcRow}` };
    styleFormulaCell(ws.getCell(`A${r}`), '@', 'center', true);
    ws.getCell(`B${r}`).value = { formula: `Подполье_ПТП!B${srcRow}` };
    styleFormulaCell(ws.getCell(`B${r}`), '0.0', 'right');
    ws.getCell(`C${r}`).value = { formula: `Подполье_ПТП!C${srcRow}` };
    styleFormulaCell(ws.getCell(`C${r}`), '0.00', 'right');
    ws.getCell(`D${r}`).value = { formula: `Подполье_ПТП!D${srcRow}` };
    styleFormulaCell(ws.getCell(`D${r}`), '0.00', 'right');
    ws.getCell(`E${r}`).value = { formula: `Подполье_ПТП!E${srcRow}` };
    styleFormulaCell(ws.getCell(`E${r}`), '0.00', 'right');
    ws.getCell(`F${r}`).value = { formula: `Подполье_ПТП!F${srcRow}` };
    styleFormulaCell(ws.getCell(`F${r}`), '0.00', 'right');
    ws.getCell(`G${r}`).value = { formula: `Подполье_ПТП!G${srcRow}` };
    styleFormulaCell(ws.getCell(`G${r}`), '0.00', 'right', true);
    ws.getCell(`H${r}`).value = { formula: `Подполье_ПТП!H${srcRow}` };
    styleFormulaCell(ws.getCell(`H${r}`), '0.000', 'right', true);
    ws.mergeCells(`I${r}:K${r}`);
    ws.getCell(`I${r}`).value = { formula: `Подполье_ПТП!I${srcRow}` };
    styleLabelCell(ws.getCell(`I${r}`));
    r++;
  }

  ws.getRow(r).height = 24;
  ws.mergeCells(`A${r}:F${r}`);
  ws.getCell(`A${r}`).value = 'Итого по 4 зонам пола (ΣF_i, Σ(F_i/R_i), R_пол = ΣF_i / Σ(F_i/R_i)):';
  styleResultCell(ws.getCell(`A${r}`), '@', 'right');
  ws.getCell(`G${r}`).value = { formula: `Подполье_ПТП!G${sp.rZonesTot}` };
  styleResultCell(ws.getCell(`G${r}`), '0.00');
  ws.getCell(`H${r}`).value = { formula: `Подполье_ПТП!H${sp.rZonesTot}` };
  styleResultCell(ws.getCell(`H${r}`), '0.000');
  ws.mergeCells(`I${r}:K${r}`);
  ws.getCell(`I${r}`).value = { formula: `"Rпол = "&ROUND(Подполье_ПТП!I${sp.rZonesTot},2)&" м²·°C/Вт"` };
  styleResultCell(ws.getCell(`I${r}`), '@', 'center');
  r += 2;

  // ТАБЛИЦА 4.2 — Инженерные сети СО, ГВС, ТС (СП 2.04.01-2020 Прил. К.1)
  styleSectionRow(
    ws,
    r,
    11,
    'Таблица 4.2 – Тепловыделения от инженерных сетей в подполье СО, ГВС, ТС (СП 2.04.01-2020, Прил. К.1, внутр. диаметр d_вн)'
  );
  r++;
  ws.getRow(r).height = 30;
  [
    'Сеть / ветвь',
    'Вкл',
    'l, м',
    't_т, °C',
    'd_вн, мм',
    'δ_из, мм',
    'r_нар, м',
    'R_из',
    'F_тр, м²',
    'F / R_из',
    't·(F/R_из)',
  ].forEach((h, idx) => {
    const cell = ws.getRow(r).getCell(idx + 1);
    cell.value = h;
    styleTableHeader(cell);
  });
  r++;

  for (let srcRow = sp.rNetStart; srcRow <= sp.rNetEnd; srcRow++) {
    ws.getRow(r).height = 20;
    ws.getCell(`A${r}`).value = { formula: `Подполье_ПТП!A${srcRow}` };
    styleFormulaCell(ws.getCell(`A${r}`), '@', 'left');
    ws.getCell(`B${r}`).value = { formula: `Подполье_ПТП!B${srcRow}` };
    styleFormulaCell(ws.getCell(`B${r}`), '0', 'center');
    ws.getCell(`C${r}`).value = { formula: `Подполье_ПТП!C${srcRow}` };
    styleFormulaCell(ws.getCell(`C${r}`), '0.0', 'right');
    ws.getCell(`D${r}`).value = { formula: `Подполье_ПТП!D${srcRow}` };
    styleFormulaCell(ws.getCell(`D${r}`), '0', 'right');
    ws.getCell(`E${r}`).value = { formula: `Подполье_ПТП!E${srcRow}` };
    styleFormulaCell(ws.getCell(`E${r}`), '0', 'right');
    ws.getCell(`F${r}`).value = { formula: `Подполье_ПТП!F${srcRow}` };
    styleFormulaCell(ws.getCell(`F${r}`), '0', 'right');
    ws.getCell(`G${r}`).value = { formula: `Подполье_ПТП!K${srcRow}` };
    styleFormulaCell(ws.getCell(`G${r}`), '0.0000', 'right');
    ws.getCell(`H${r}`).value = { formula: `Подполье_ПТП!L${srcRow}` };
    styleFormulaCell(ws.getCell(`H${r}`), '0.00', 'right');
    ws.getCell(`I${r}`).value = { formula: `Подполье_ПТП!M${srcRow}` };
    styleFormulaCell(ws.getCell(`I${r}`), '0.00', 'right');
    ws.getCell(`J${r}`).value = { formula: `Подполье_ПТП!H${srcRow}` };
    styleFormulaCell(ws.getCell(`J${r}`), '0.000', 'right', true);
    ws.getCell(`K${r}`).value = { formula: `Подполье_ПТП!I${srcRow}` };
    styleFormulaCell(ws.getCell(`K${r}`), '0.00', 'right', true);
    r++;
  }

  ws.getRow(r).height = 24;
  ws.mergeCells(`A${r}:H${r}`);
  ws.getCell(`A${r}`).value = 'Итого по активным инженерным сетям подполья (ΣF_тр, Σ(F/R_из), Σ(t·F/R_из)):';
  styleResultCell(ws.getCell(`A${r}`), '@', 'right');
  ws.getCell(`I${r}`).value = { formula: `Подполье_ПТП!L${sp.rNetTot}` };
  styleResultCell(ws.getCell(`I${r}`), '0.00');
  ws.getCell(`J${r}`).value = { formula: `Подполье_ПТП!H${sp.rNetTot}` };
  styleResultCell(ws.getCell(`J${r}`), '0.000');
  ws.getCell(`K${r}`).value = { formula: `Подполье_ПТП!I${sp.rNetTot}` };
  styleResultCell(ws.getCell(`K${r}`), '0.00');
  r += 2;

  // =========================================================================
  // ТАБЛИЦА 4.3 — Слои и результаты расчета перекрытия над техподпольем (ПТП)
  // =========================================================================
  styleSectionRow(
    ws,
    r,
    11,
    'Таблица 4.3 – Теплотехнические характеристики слоев перекрытия над техподпольем, R_п.ПТП и проверка конденсации'
  );
  r++;
  ws.getRow(r).height = 32;
  [
    '№',
    'Материал слоя перекрытия ПТП',
    'Толщина δ, м',
    'λ, Вт/(м·°C)',
    's, Вт/(м²·°C)',
    'μ, мг/(м·ч·Па)',
    'R_i, м²·°C/Вт',
    'R_п.i, м²·ч·Па/мг',
  ].forEach((h, idx) => {
    const colIdx = idx + 1;
    if (colIdx < 8) {
      const cell = ws.getRow(r).getCell(colIdx);
      cell.value = h;
      styleTableHeader(cell);
    } else {
      ws.mergeCells(`H${r}:K${r}`);
      ws.getCell(`H${r}`).value = h;
      styleTableHeader(ws.getCell(`H${r}`));
    }
  });
  r++;

  // Все 5 слоев ПТП (строки 7..11) + строка пароизоляции ПТП (строка 12)
  for (let srcRow = 7; srcRow <= 12; srcRow++) {
    const isVb = srcRow === 12;
    ws.getRow(r).height = 20;
    ws.getCell(`A${r}`).value = isVb ? 'ПИ' : srcRow - 6;
    styleFormulaCell(ws.getCell(`A${r}`), '@', 'center', isVb);
    ws.getCell(`B${r}`).value = { formula: `Подполье_ПТП!A${srcRow}` };
    styleFormulaCell(ws.getCell(`B${r}`), '@', 'left', isVb);
    ws.getCell(`C${r}`).value = { formula: `Подполье_ПТП!C${srcRow}` };
    styleFormulaCell(ws.getCell(`C${r}`), isVb ? '0.0000' : '0.000', 'right');
    ws.getCell(`D${r}`).value = { formula: `Подполье_ПТП!D${srcRow}` };
    styleFormulaCell(ws.getCell(`D${r}`), '0.0000', 'right');
    ws.getCell(`E${r}`).value = { formula: `Подполье_ПТП!F${srcRow}` };
    styleFormulaCell(ws.getCell(`E${r}`), '0.00', 'right');
    ws.getCell(`F${r}`).value = { formula: `Подполье_ПТП!H${srcRow}` };
    styleFormulaCell(ws.getCell(`F${r}`), isVb ? '0.00000' : '0.0000', 'right');
    ws.getCell(`G${r}`).value = { formula: `Подполье_ПТП!E${srcRow}` };
    styleFormulaCell(ws.getCell(`G${r}`), '0.0000', 'right', true);
    ws.mergeCells(`H${r}:K${r}`);
    ws.getCell(`H${r}`).value = { formula: `Подполье_ПТП!I${srcRow}` };
    styleFormulaCell(ws.getCell(`H${r}`), '0.000', 'right', isVb);
    r++;
  }

  // Итоговая строка ПТП с отображением R_ПТП, R_п.ПТП, t_п(1)/t_п(2), Δt_в.п, τ_в^НС и τ_в^НСП (без TEXT)
  ws.getRow(r).height = 24;
  ws.mergeCells(`A${r}:B${r}`);
  ws.getCell(`A${r}`).value = 'Итого по техподполью (R_ПТП, R_п.ПТП, t_п, Δt_в.п, τ_в^НС, τ_в^НСП):';
  styleResultCell(ws.getCell(`A${r}`), '@', 'right');
  ws.mergeCells(`C${r}:D${r}`);
  ws.getCell(`C${r}`).value = { formula: '"Rптп = "&ROUND(Подполье_ПТП!C16,2)' };
  styleResultCell(ws.getCell(`C${r}`), '@', 'center');
  ws.getCell(`E${r}`).value = { formula: '"Rп.ПТП = "&ROUND(Подполье_ПТП!C17,2)' };
  styleResultCell(ws.getCell(`E${r}`), '@', 'center');
  ws.getCell(`F${r}`).value = {
    formula: `"tп(1)="&ROUND(Подполье_ПТП!${ctx.spRefs.balTpMinCell},2)&"; tп(2)="&ROUND(Подполье_ПТП!C18,2)&" °C"`,
  };
  styleResultCell(ws.getCell(`F${r}`), '@', 'center');
  ws.mergeCells(`G${r}:H${r}`);
  ws.getCell(`G${r}`).value = { formula: '"Δtв.п = "&ROUND(Подполье_ПТП!C21,2)&" °C"' };
  styleResultCell(ws.getCell(`G${r}`), '@', 'center');
  ws.mergeCells(`I${r}:K${r}`);
  ws.getCell(`I${r}`).value = {
    formula: `"τв.НС="&ROUND(Подполье_ПТП!${ctx.spRefs.balTauAboveCell},2)&"; τв.НСП="&ROUND(Подполье_ПТП!${ctx.spRefs.balTauBelowCell},2)&" (>tр.п="&ROUND(Подполье_ПТП!C20,2)&"), eп="&ROUND(Подполье_ПТП!F22,1)&"<E="&ROUND(Подполье_ПТП!F23,1)`,
  };
  styleResultCell(ws.getCell(`I${r}`), '@', 'center');
  r += 2;

  // =========================================================================
  // ТАБЛИЦА 5.1 — Приведенное сопротивление теплопередаче окна по участкам
  // =========================================================================
  styleSectionRow(ws, r, 11, 'Таблица 5.1 (6.2) – Расчет приведенного сопротивления теплопередаче окна по участкам (Шибеко 2018)');
  r++;
  ws.getRow(r).height = 32;
  ['№ зоны', 'Тип участка', 'Ширина a_i, мм', 'Длина b_i, мм', 'Площадь F_i, м²', 'R_тi, м²·°C/Вт', 'F_i / R_тi, Вт/°C'].forEach(
    (h, idx) => {
      const cell = ws.getRow(r).getCell(idx + 1);
      cell.value = h;
      styleTableHeader(cell);
    }
  );
  ws.mergeCells(`H${r}:K${r}`);
  ws.getCell(`H${r}`).value = 'Категория участка окна';
  styleTableHeader(ws.getCell(`H${r}`));
  r++;

  for (let srcRow = 31; srcRow <= 43; srcRow++) {
    ws.getRow(r).height = 20;
    ws.getCell(`A${r}`).value = { formula: `Окна_Расчет!A${srcRow}` };
    styleFormulaCell(ws.getCell(`A${r}`), '@', 'center');
    ws.getCell(`B${r}`).value = { formula: `Окна_Расчет!B${srcRow}` };
    styleFormulaCell(ws.getCell(`B${r}`), '@', 'left');
    ws.getCell(`C${r}`).value = { formula: `Окна_Расчет!C${srcRow}` };
    styleFormulaCell(ws.getCell(`C${r}`), '0', 'right');
    ws.getCell(`D${r}`).value = { formula: `Окна_Расчет!D${srcRow}` };
    styleFormulaCell(ws.getCell(`D${r}`), '0', 'right');
    ws.getCell(`E${r}`).value = { formula: `Окна_Расчет!E${srcRow}` };
    styleFormulaCell(ws.getCell(`E${r}`), '0.00000', 'right');
    ws.getCell(`F${r}`).value = { formula: `Окна_Расчет!F${srcRow}` };
    styleFormulaCell(ws.getCell(`F${r}`), '0.00', 'right');
    ws.getCell(`G${r}`).value = { formula: `Окна_Расчет!G${srcRow}` };
    styleFormulaCell(ws.getCell(`G${r}`), '0.0000', 'right', true);
    ws.mergeCells(`H${r}:K${r}`);
    ws.getCell(`H${r}`).value = { formula: `Окна_Расчет!I${srcRow}` };
    styleLabelCell(ws.getCell(`H${r}`));
    r++;
  }

  // Подытоги окна
  for (const srcRow of [45, 46, 44]) {
    ws.getRow(r).height = 22;
    ws.mergeCells(`A${r}:D${r}`);
    ws.getCell(`A${r}`).value = { formula: `Окна_Расчет!A${srcRow}` };
    styleResultCell(ws.getCell(`A${r}`), '@', 'right');
    ws.getCell(`E${r}`).value = { formula: `Окна_Расчет!E${srcRow}` };
    styleResultCell(ws.getCell(`E${r}`), '0.00000');
    ws.getCell(`F${r}`).value = { formula: `Окна_Расчет!F${srcRow}` };
    styleResultCell(ws.getCell(`F${r}`), srcRow === 44 ? '0.00' : '@', 'center');
    ws.getCell(`G${r}`).value = { formula: `Окна_Расчет!G${srcRow}` };
    styleResultCell(ws.getCell(`G${r}`), '0.0000');
    ws.mergeCells(`H${r}:K${r}`);
    ws.getCell(`H${r}`).value =
      srcRow === 44 ? { formula: `Окна_Расчет!I44` } : srcRow === 45 ? 'Непрозрачная часть (профиль)' : 'Светопрозрачная часть (стеклопакет)';
    styleResultCell(ws.getCell(`H${r}`), '@', 'center');
    r++;
  }
  r++;

  // =========================================================================
  // ТАБЛИЦА 5.2 — Классификация окон по воздухопроницаемости (СТБ 939-2013)
  // =========================================================================
  styleSectionRow(ws, r, 11, 'Таблица 5.2 (6.1) – Классификация окон по воздухопроницаемости (СТБ 939-2013)');
  r++;
  ws.getRow(r).height = 28;
  ws.getCell(`A${r}`).value = 'Класс';
  styleTableHeader(ws.getCell(`A${r}`));
  ws.mergeCells(`B${r}:D${r}`);
  ws.getCell(`B${r}`).value = 'Объемная воздухопроницаемость Q, м³/(ч·м²)';
  styleTableHeader(ws.getCell(`B${r}`));
  ws.mergeCells(`E${r}:F${r}`);
  ws.getCell(`E${r}`).value = 'Диапазон R_в, (м²·ч)/кг';
  styleTableHeader(ws.getCell(`E${r}`));
  ws.mergeCells(`G${r}:K${r}`);
  ws.getCell(`G${r}`).value = 'Характеристика воздухопроницаемости';
  styleTableHeader(ws.getCell(`G${r}`));
  r++;

  for (let srcRow = 20; srcRow <= 24; srcRow++) {
    ws.getRow(r).height = 20;
    ws.getCell(`A${r}`).value = { formula: `Окна_Расчет!A${srcRow}` };
    styleFormulaCell(ws.getCell(`A${r}`), '@', 'center', true);
    ws.mergeCells(`B${r}:D${r}`);
    ws.getCell(`B${r}`).value = { formula: `Окна_Расчет!B${srcRow}` };
    styleFormulaCell(ws.getCell(`B${r}`), '@', 'center');
    ws.mergeCells(`E${r}:F${r}`);
    ws.getCell(`E${r}`).value = { formula: `Окна_Расчет!E${srcRow}` };
    styleFormulaCell(ws.getCell(`E${r}`), '@', 'center', true);
    ws.mergeCells(`G${r}:K${r}`);
    ws.getCell(`G${r}`).value = { formula: `Окна_Расчет!F${srcRow}` };
    styleLabelCell(ws.getCell(`G${r}`));
    r++;
  }
  r++;

  // =========================================================================
  // ТАБЛИЦА 5.3 — Поэтажный расчет Δp_i, R_в.тр и выбор класса окна
  // =========================================================================
  styleSectionRow(
    ws,
    r,
    11,
    'Таблица 5.3 (6.3 и 6.4) – Поэтажный расчет разности давлений Δp_i, требуемого сопротивления воздухопроницанию и класса окон'
  );
  r++;
  ws.getRow(r).height = 36;
  [
    'Этаж',
    'Высота h_i, м',
    'Коэф. ветра k_i',
    'ρ_н, кг/м³',
    'ρ_н − ρ_в, кг/м³',
    'v_ср, м/с',
    'Δp_i, Па',
    'R_в.тр (10 Па)',
    '1,2·R_в.тр',
  ].forEach((h, idx) => {
    const cell = ws.getRow(r).getCell(idx + 1);
    cell.value = h;
    styleTableHeader(cell);
  });
  ws.mergeCells(`J${r}:K${r}`);
  ws.getCell(`J${r}`).value = 'Класс окна (СТБ 939-2013)';
  styleTableHeader(ws.getCell(`J${r}`));
  r++;

  const floorsToOutput = Math.min(35, Math.max(1, calc.cipher.floorsCount));
  for (let fl = 1; fl <= floorsToOutput; fl++) {
    const srcRow = 48 + fl;
    const classRow = 86 + fl;
    ws.getRow(r).height = 20;
    ws.getCell(`A${r}`).value = { formula: `Окна_Расчет!A${srcRow}` };
    styleFormulaCell(ws.getCell(`A${r}`), '0', 'center', true);
    ws.getCell(`B${r}`).value = { formula: `Окна_Расчет!C${srcRow}` };
    styleFormulaCell(ws.getCell(`B${r}`), '0.0', 'right');
    ws.getCell(`C${r}`).value = { formula: `Окна_Расчет!H${srcRow}` };
    styleFormulaCell(ws.getCell(`C${r}`), '0.000', 'right');
    ws.getCell(`D${r}`).value = { formula: `Окна_Расчет!E${srcRow}` };
    styleFormulaCell(ws.getCell(`D${r}`), '0.00', 'right');
    ws.getCell(`E${r}`).value = { formula: `Окна_Расчет!D${srcRow}` };
    styleFormulaCell(ws.getCell(`E${r}`), '0.00', 'right');
    ws.getCell(`F${r}`).value = { formula: `Окна_Расчет!F${srcRow}` };
    styleFormulaCell(ws.getCell(`F${r}`), '0.0', 'right');
    ws.getCell(`G${r}`).value = { formula: `Окна_Расчет!I${srcRow}` };
    styleFormulaCell(ws.getCell(`G${r}`), '0.00', 'right', true);
    ws.getCell(`H${r}`).value = { formula: `Окна_Расчет!K${srcRow}` };
    styleFormulaCell(ws.getCell(`H${r}`), '0.000', 'right', true);
    ws.getCell(`I${r}`).value = { formula: `Окна_Расчет!D${classRow}` };
    styleFormulaCell(ws.getCell(`I${r}`), '0.000', 'right', true);
    ws.mergeCells(`J${r}:K${r}`);
    ws.getCell(`J${r}`).value = { formula: `Окна_Расчет!F${classRow}` };
    styleFormulaCell(ws.getCell(`J${r}`), '@', 'center', true);
    r++;
  }
}

/**
 * Заполняет лист «Формулы_расчета» всеми формулами в учебно-методической записи
 * (как в отчете/пояснительной записке, а не синтаксисом Excel) и подробными
 * пошаговыми числовыми подстановками, динамически связанными с расчетными листами.
 */
function populateFormulasSheet(
  ws: ExcelJS.Worksheet,
  calc: FullCourseworkCalculation,
  sp: BasementSpExcelRefs
) {
  const bTypesEndRow = Object.keys(BUILDING_TYPES).length + 1;
  ws.columns = [
    { width: 10 }, // A: № ф-лы
    { width: 34 }, // B: Раздел и наименование расчетной величины
    { width: 46 }, // C: Расчетная формула (как в пояснительной записке)
    { width: 64 }, // D: Подстановка численных значений и результат
    { width: 14 }, // E: Ед. изм.
    { width: 26 }, // F: Нормативный источник
  ];

  styleTitleBanner(
    ws,
    6,
    'СВОДНЫЙ СПРАВОЧНИК ВСЕХ ФОРМУЛ И ПОДРОБНЫХ ВЫЧИСЛЕНИЙ ДЛЯ ОТЧЕТА («Формулы_расчета»)',
    'Все формулы записаны в стандартной математической нотации ТКП 45-2.04-43-2006 / СП 2.04.01-2020 / Шибеко 2018 с живой подстановкой чисел вашего варианта'
  );

  ws.getRow(4).height = 30;
  [
    '№ ф-лы',
    'Раздел и наименование расчетной величины',
    'Расчетная формула (как в пояснительной записке)',
    'Подробная подстановка численных значений и результат',
    'Ед. изм.',
    'Нормативный источник / метод. указания',
  ].forEach((h, idx) => {
    const cell = ws.getRow(4).getCell(idx + 1);
    cell.value = h;
    styleTableHeader(cell);
  });

  let r = 5;

  const addSection = (title: string) => {
    styleSectionRow(ws, r, 6, title);
    r++;
  };

  const addFormulaRow = (
    num: string,
    name: string,
    mathFormula: string,
    substitutionExcelFormula: string,
    unit: string,
    source: string
  ) => {
    ws.getRow(r).height = 30;
    ws.getCell(`A${r}`).value = num;
    styleFormulaCell(ws.getCell(`A${r}`), '@', 'center', true);
    ws.getCell(`B${r}`).value = name;
    styleLabelCell(ws.getCell(`B${r}`), true);
    ws.getCell(`C${r}`).value = mathFormula;
    styleFormulaCell(ws.getCell(`C${r}`), '@', 'left', true);
    ws.getCell(`D${r}`).value = { formula: substitutionExcelFormula };
    styleFormulaCell(ws.getCell(`D${r}`), '@', 'left');
    ws.getCell(`E${r}`).value = unit;
    styleFormulaCell(ws.getCell(`E${r}`), '@', 'center');
    ws.getCell(`F${r}`).value = source;
    styleLabelCell(ws.getCell(`F${r}`));
    r++;
  };

  // =========================================================================
  // РАЗДЕЛ 1. ПАРАМЕТРЫ МИКРОКЛИМАТА И ТОЧКА РОСЫ
  // =========================================================================
  addSection('РАЗДЕЛ 1. ВНУТРЕННИЙ И НАРУЖНЫЙ ВОЗДУХ, УПРУГОСТЬ ПАРА И ТОЧКА РОСЫ');

  addFormulaRow(
    '(1.1)',
    'Высота здания H',
    'H = h_цок + N · H_эт + (2,0 при наличии чердака) + 0,7',
    `"H = "&ROUND(Окна_Расчет!E26,2)&" + "&Ввод_и_Итоги!C7&"·"&ROUND(Окна_Расчет!G26,2)&IF(Окна_Расчет!I26="Да"," + 2,0","")&" + "&ROUND(Окна_Расчет!K26,1)&" = "&ROUND(Окна_Расчет!F15,2)`,
    'м',
    'Шибеко 2018, рис. 6.4'
  );

  addFormulaRow(
    '(1.2)',
    'Максимальная упругость водяного пара внутреннего воздуха E_в при t_в ≥ 0 °C',
    'E_в = 610,5 · exp((17,269 · t_в) / (237,3 + t_в)) (по табл. Прил. К Шибеко)',
    `"При t_в = "&ROUND(Ввод_и_Итоги!C26,1)&" °C: E_в = "&ROUND(Ввод_и_Итоги!C28,1)`,
    'Па',
    'Шибеко 2018, Прил. К, с. 95'
  );

  addFormulaRow(
    '(1.3)',
    'Действительная упругость (парциальное давление) водяного пара внутреннего воздуха e_в',
    'e_в = (φ_в / 100) · E_в',
    `"e_в = ("&ROUND(Ввод_и_Итоги!C27,0)&" / 100) · "&ROUND(Ввод_и_Итоги!C28,1)&" = "&ROUND(Ввод_и_Итоги!C29,2)`,
    'Па',
    'ТКП 45-2.04-43-2006, п. 9.1'
  );

  addFormulaRow(
    '(1.4)',
    'Температура точки росы внутреннего воздуха t_р',
    't_р определяется интерполяцией по таблице E(t) Прил. К при E(t_р) = e_в',
    `"При e_в = "&ROUND(Ввод_и_Итоги!C29,2)&" Па: t_р = "&ROUND(Ввод_и_Итоги!C30,2)`,
    '°C',
    'Шибеко 2018, Прил. К'
  );

  addFormulaRow(
    '(1.5)',
    'Максимальная и действительная упругость пара наружного воздуха за отопительный период E_н.от, e_н.от',
    'E_н.от = E(t_н.от);   e_н.от = (φ_н.от / 100) · E_н.от',
    `"При t_н.от = "&ROUND(Ввод_и_Итоги!F13,1)&" °C и φ_н.от = "&ROUND(Ввод_и_Итоги!F15,0)&"%: E_н.от = "&ROUND(Ввод_и_Итоги!F16,1)&" Па; e_н.от = ("&ROUND(Ввод_и_Итоги!F15,0)&"/100)·"&ROUND(Ввод_и_Итоги!F16,1)&" = "&ROUND(Ввод_и_Итоги!F17,2)`,
    'Па',
    'СН 2.04.02-2019 / Прил. К'
  );

  // =========================================================================
  // РАЗДЕЛ 2. ТЕПЛОТЕХНИЧЕСКИЙ И ВЛАЖНОСТНЫЙ РАСЧЕТ НАРУЖНОЙ СТЕНЫ
  // =========================================================================
  addSection('РАЗДЕЛ 2. ТЕПЛОТЕХНИЧЕСКИЙ И ТЕПЛОВЛАЖНОСТНЫЙ РАСЧЕТ НАРУЖНОЙ СТЕНЫ');

  addFormulaRow(
    '(2.1)',
    'Термическое сопротивление отдельного слоя стены R_i',
    'R_i = δ_i / λ_i',
    `"R_1 = "&ROUND(Стена_Расчет!D7,3)&"/"&ROUND(Стена_Расчет!E7,3)&" = "&ROUND(Стена_Расчет!F7,3)&"; R_2 = "&ROUND(Стена_Расчет!D8,3)&"/"&ROUND(Стена_Расчет!E8,3)&" = "&ROUND(Стена_Расчет!F8,3)&"; R_4 = "&ROUND(Стена_Расчет!D10,3)&"/"&ROUND(Стена_Расчет!E10,3)&" = "&ROUND(Стена_Расчет!F10,3)`,
    'м²·°C/Вт',
    'ТКП 45-2.04-43-2006, ф-ла (5.1)'
  );

  addFormulaRow(
    '(2.2)',
    'Сопротивление теплопередаче слоев стены без утеплителя R_без_ут и требуемое R_пр',
    'R_пр = R_т.норм · n;   R_без_ут = 1/α_в + Σ R_i(без утепл.) + 1/α_н',
    `"R_пр = "&ROUND(Ввод_и_Итоги!F26,2)&" · "&ROUND(Стена_Расчет!J5,2)&" = "&ROUND(Стена_Расчет!C13,2)&" м²·°C/Вт; ΣR_слоев = "&ROUND(SUM(Стена_Расчет!F7:F12),3)`,
    'м²·°C/Вт',
    'Шибеко 2018, ф-ла (2.3)'
  );

  addFormulaRow(
    '(2.3)',
    'Расчетная и принятая толщина теплоизоляционного слоя стены δ_ут.ст',
    'δ_ут.расч = (R_пр − R_без_ут) · λ_ут;   δ_ут.прин кратно 10 мм в большую сторону',
    `"δ_ут.расч = "&ROUND(Стена_Расчет!C14,3)&" м → принято δ_ут = "&ROUND(Стена_Расчет!C15,3)&" м ("&ROUND(Стена_Расчет!C15*1000,0)&" мм)"`,
    'м',
    'Шибеко 2018, ф-ла (2.4)'
  );

  addFormulaRow(
    '(2.4)',
    'Общее (условное) сопротивление теплопередаче наружной стены R_0',
    'R_0 = 1/α_в + Σ(δ_i / λ_i) + 1/α_н',
    `"R_0 = 1/"&ROUND(Ввод_и_Итоги!C34,1)&" + "&ROUND(SUM(Стена_Расчет!F7:F12),3)&" + 1/"&ROUND(Ввод_и_Итоги!C35,0)&" = "&ROUND(Стена_Расчет!C16,2)&" ≥ R_пр = "&ROUND(Стена_Расчет!C13,2)`,
    'м²·°C/Вт',
    'ТКП 45-2.04-43-2006, ф-ла (5.2)'
  );

  addFormulaRow(
    '(2.5)',
    'Тепловая инерция слоев и всей наружной стены D',
    'D_i = R_i · s_i;   D = Σ D_i',
    `"D = "&ROUND(Стена_Расчет!H7,2)&" + "&ROUND(Стена_Расчет!H8,2)&" + "&ROUND(Стена_Расчет!H9,2)&" + "&ROUND(Стена_Расчет!H10,2)&" + "&ROUND(Стена_Расчет!H11,2)&" = "&ROUND(Стена_Расчет!C17,2)`,
    '—',
    'ТКП 45-2.04-43-2006, ф-ла (5.3)'
  );

  addFormulaRow(
    '(2.6)',
    'Расчетная зимняя температура наружного воздуха t_н в зависимости от тепловой инерции D',
    'При D ≤ 4: t_н = t_х.с; при 4 < D ≤ 7: t_н = (t_х.с + t_х.п)/2; при D > 7: t_н = t_х.п',
    `"При D = "&ROUND(Стена_Расчет!C17,2)&": t_н = "&ROUND(Стена_Расчет!C18,1)`,
    '°C',
    'ТКП 45-2.04-43-2006, табл. 5.2'
  );

  addFormulaRow(
    '(2.7)',
    'Расчетный температурный перепад Δt_в между внутренним воздухом и внутренней поверхностью стены',
    'Δt_в = (t_в − t_н) / (R_0 · α_в) ≤ Δt_в.норм',
    `"Δt_в = ("&ROUND(Ввод_и_Итоги!C26,1)&" − ("&ROUND(Стена_Расчет!C18,1)&")) / ("&ROUND(Стена_Расчет!C16,2)&" · "&ROUND(Ввод_и_Итоги!C34,1)&") = "&ROUND(Стена_Расчет!C19,2)&" °C ≤ Δt_в.норм = "&ROUND(Ввод_и_Итоги!F29,1)`,
    '°C',
    'ТКП 45-2.04-43-2006, ф-ла (6.2)'
  );

  addFormulaRow(
    '(2.8)',
    'Температура внутренней поверхности наружной стены τ_в',
    'τ_в = t_в − (t_в − t_н) / (R_0 · α_в) > t_р',
    `"τ_в = "&ROUND(Ввод_и_Итоги!C26,1)&" − "&ROUND(Стена_Расчет!C19,2)&" = "&ROUND(Стена_Расчет!C20,2)&" °C > t_р = "&ROUND(Ввод_и_Итоги!C30,2)`,
    '°C',
    'Шибеко 2018, ф-ла (2.8)'
  );

  addFormulaRow(
    '(2.9)',
    'Сопротивление паропроницанию слоя R_пi и общее сопротивление паропроницанию стены R_п',
    'R_пi = δ_i / μ_i;   R_п = R_п.в + Σ R_пi + R_п.пи + R_п.н (где R_п.в = 1/37 = 0,027; R_п.н = 1/77 = 0,013)',
    `"R_п = 0,027 + "&ROUND(SUM(Стена_Расчет!J7:J11),3)&" + "&ROUND(Стена_Расчет!J12,3)&" + 0,013 = "&ROUND(Стена_Расчет!C21,2)`,
    'м²·ч·Па/мг',
    'Шибеко 2018, п. 7.1, ф-ла (7.1)'
  );

  addFormulaRow(
    '(2.10)',
    'Температура t_x в произвольной плоскости x стены (метод К.Ф. Фокина за отопительный период)',
    't_x = t_в − ((t_в − t_н.от) / R_0) · (1/α_в + Σ_{i=1}^x R_i)',
    `"На вн. пов-ти (1/α_в = "&ROUND(1/Ввод_и_Итоги!C34,3)&"): t_1 = "&ROUND(Ввод_и_Итоги!C26,1)&" − (("&ROUND(Ввод_и_Итоги!C26,1)&" − ("&ROUND(Ввод_и_Итоги!F13,1)&")) / "&ROUND(Стена_Расчет!C16,2)&") · "&ROUND(1/Ввод_и_Итоги!C34,3)&" = "&ROUND(Стена_Расчет!G28,IF(Ввод_и_Итоги!$C$47="Да",1,2))`,
    '°C',
    'Шибеко 2018, ф-ла (7.2)'
  );

  addFormulaRow(
    '(2.11)',
    'Действительная упругость водяного пара e_x в плоскости x стены',
    'e_x = e_в − ((e_в − e_н.от) / R_п) · (R_п.в + Σ_{i=1}^x R_пi)',
    `"На вн. пов-ти: e_1 = "&ROUND(Ввод_и_Итоги!C29,2)&" − (("&ROUND(Ввод_и_Итоги!C29,2)&" − "&ROUND(Ввод_и_Итоги!F17,2)&") / "&ROUND(Стена_Расчет!C21,2)&") · 0,027 = "&ROUND(Стена_Расчет!I28,2)`,
    'Па',
    'Шибеко 2018, ф-ла (7.3)'
  );

  // Пошаговые вычисления t_x (G), E_x (H), e_x (I), Δ (J) по всем активным плоскостям стены (ранги 1..15)
  for (let rank = 1; rank <= 15; rank++) {
    const matchExpr = `MATCH(${rank},Стена_Расчет!$L$28:$L$44,0)`;
    addFormulaRow(
      `(2.11.${rank})`,
      `Стена — плоскость ${rank} таблицы тепловлажностного режима`,
      't_x = t_в − ((t_в − t_н.от)/R_0)·ΣR_i;   e_x = e_в − ((e_в − e_н.от)/R_п)·ΣR_пi;   проверка e_x ≤ E(t_x)',
      `IFERROR(INDEX(Стена_Расчет!$B$28:$B$44,${matchExpr})&": t_от = "&ROUND(INDEX(Стена_Расчет!$G$28:$G$44,${matchExpr}),IF(Ввод_и_Итоги!$C$47="Да",1,2))&" °C; ΣR_п = "&ROUND(INDEX(Стена_Расчет!$E$28:$E$44,${matchExpr}),3)&"; e_x = "&ROUND(INDEX(Стена_Расчет!$I$28:$I$44,${matchExpr}),2)&" Па; E_x = "&ROUND(INDEX(Стена_Расчет!$H$28:$H$44,${matchExpr}),1)&" Па ("&IF(INDEX(Стена_Расчет!$J$28:$J$44,${matchExpr})>=0,"e_x ≤ E_x — без конд.","e_x > E_x — ЗОНА КОНДЕНСАЦИИ")&")","—")`,
      '°C / Па',
      'Табл. 2.2 (Шибеко разд. 7)'
    );
  }

  // =========================================================================
  // РАЗДЕЛ 3. ТЕПЛОТЕХНИЧЕСКИЙ И ВЛАЖНОСТНЫЙ РАСЧЕТ ПОКРЫТИЯ (ПЕРЕКРЫТИЯ)
  // =========================================================================
  addSection('РАЗДЕЛ 3. ТЕПЛОТЕХНИЧЕСКИЙ И ТЕПЛОВЛАЖНОСТНЫЙ РАСЧЕТ ПОКРЫТИЯ (СЕЧЕНИЕ ПО ПУСТОТЕ)');

  addFormulaRow(
    '(3.1)',
    'Требуемое сопротивление R_пр.пк и сопротивление покрытия без утеплителя R_без_ут',
    'R_пр.пк = R_т.норм.пк · n;   R_без_ут = 1/α_в + R_внутр + R_пл + R_нар + 1/α_н',
    `"R_пр.пк = "&ROUND(Ввод_и_Итоги!F27,2)&" · "&ROUND(Покрытие_Расчет!J5,2)&" = "&ROUND(Покрытие_Расчет!C16,2)&" м²·°C/Вт (R_без_ут = "&ROUND(Покрытие_Расчет!C15,3)&" м²·°C/Вт; α_в="&ROUND(Покрытие_Расчет!$L$5,1)&", α_н="&ROUND(Покрытие_Расчет!$L$6,1)&")"`,
    'м²·°C/Вт',
    'Шибеко 2018, разд. 3'
  );

  addFormulaRow(
    '(3.2)',
    'Расчетная и принятая толщина утеплителя покрытия δ_ут.пк',
    'δ_ут.расч = (R_пр.пк − R_без_ут) · λ_ут;   δ_ут.прин кратно 10 мм в большую сторону',
    `"δ_ут.расч = ("&ROUND(Покрытие_Расчет!C16,2)&" − "&ROUND(Покрытие_Расчет!C15,3)&") · "&ROUND(Ввод_и_Итоги!$F$33,4)&" = "&ROUND(Покрытие_Расчет!C17,3)&" м → принято δ_ут = "&ROUND(Покрытие_Расчет!C18,2)&" м ("&ROUND(Покрытие_Расчет!C18*1000,0)&" мм)"`,
    'м',
    'Шибеко 2018, разд. 3'
  );

  addFormulaRow(
    '(3.3)',
    'Фактическое сопротивление теплопередаче покрытия R_0^ф (сечение по пустоте, возд. прослойка 0,15 по табл. Д.1)',
    'R_0^ф = 1/α_в + R_внутр + (2·δ_ф/λ_б + 0,15) + R_ут + R_нар + R_пи + 1/α_н',
    `"R_0^ф (по пустоте, R_в.п = 0,15 по табл. Д.1, R_пуст = "&ROUND(Покрытие_Расчет!H23,3)&") = "&ROUND(Покрытие_Расчет!C19,2)&" м²·°C/Вт ≥ R_пр = "&ROUND(Покрытие_Расчет!C16,2)&" (справочно R_0^прив с R_пл = "&ROUND(Покрытие_Расчет!C20,2)&")"`,
    'м²·°C/Вт',
    'СП 2.04.01-2020, табл. Д.1; Шибеко разд. 3, 7'
  );

  addFormulaRow(
    '(3.4)',
    'Тепловая инерция покрытия по пустоте D_пуст и выбор расчетной зимней температуры t_н',
    'D_пуст = Σ(R_i · s_i) (для воздушной прослойки s_в.п = 0)',
    `"D_пуст = "&ROUND(Покрытие_Расчет!C21,2)&" → расчетная температура зимы t_н = "&ROUND(Покрытие_Расчет!C22,1)&" °C"`,
    '— / °C',
    'ТКП 45-2.04-43-2006, табл. 5.2'
  );

  addFormulaRow(
    '(3.5)',
    'Температурный перепад Δt_в и температура внутренней поверхности покрытия τ_в (по пустоте)',
    'Δt_в = (t_в − t_н) / (R_0^ф · α_в);   τ_в = t_в − Δt_в > t_р',
    `"Δt_в = "&ROUND(Покрытие_Расчет!K23,2)&" °C; τ_в = "&ROUND(Покрытие_Расчет!C23,2)&" °C > t_р = "&ROUND(Ввод_и_Итоги!C30,2)&" °C"`,
    '°C',
    'ТКП 45-2.04-43-2006, п. 6.2'
  );

  addFormulaRow(
    '(3.5а)',
    'Общее сопротивление паропроницанию покрытия R_п (сечение по пустоте)',
    'R_п = 1/37 + ΣR_п.вн + 2·δ_ф/0,03 + R_п.возд + R_п.ут + R_п.нар + R_п.пи + 1/77',
    `"R_п (по пустоте) = "&ROUND(Покрытие_Расчет!C24,2)&" м²·ч·Па/мг (R_п.возд = "&ROUND(Покрытие_Расчет!C25,3)&"; R_п.пи = "&ROUND(Покрытие_Расчет!J13,3)&")"`,
    'м²·ч·Па/мг',
    'СП 2.04.01-2020 / Шибеко п. 7.1.3'
  );

  for (let rank = 1; rank <= 13; rank++) {
    const matchExpr = `MATCH(${rank},Покрытие_Расчет!$L$34:$L$46,0)`;
    addFormulaRow(
      `(3.6.${rank})`,
      `Покрытие (по пустоте) — плоскость ${rank} таблицы тепловлажностного режима`,
      't_x = t_в − ((t_в − t_н.от)/R_0^ф)·ΣR_i;   e_x = e_в − ((e_в − e_н.от)/R_п)·ΣR_пi',
      `IFERROR(INDEX(Покрытие_Расчет!$B$34:$B$46,${matchExpr})&": t_от = "&ROUND(INDEX(Покрытие_Расчет!$G$34:$G$46,${matchExpr}),IF(Ввод_и_Итоги!$C$47="Да",1,2))&" °C; ΣR_п = "&ROUND(INDEX(Покрытие_Расчет!$E$34:$E$46,${matchExpr}),3)&"; e_x = "&ROUND(INDEX(Покрытие_Расчет!$I$34:$I$46,${matchExpr}),2)&" Па; E_x = "&ROUND(INDEX(Покрытие_Расчет!$H$34:$H$46,${matchExpr}),1)&" Па ("&IF(INDEX(Покрытие_Расчет!$J$34:$J$46,${matchExpr})>=0,"e_x ≤ E_x — без конд.","e_x > E_x — ЗОНА КОНДЕНСАЦИИ")&")","—")`,
      '°C / Па',
      'Табл. 3.2 (Шибеко разд. 7)'
    );
  }

  // =========================================================================
  // РАЗДЕЛ 4. РАСЧЕТ ТЕПЛОВОГО БАЛАНСА И ВЛАЖНОСТНОГО РЕЖИМА ТЕХПОДПОЛЬЯ (ПТП)
  // =========================================================================
  addSection('РАЗДЕЛ 4. ТЕПЛОВОЙ БАЛАНС ПОДПОЛЬЯ ПО СП 2.04.01-2020 (ПРИЛ. К.1) И ВЛАЖНОСТНЫЙ РЕЖИМ ПТП');

  addFormulaRow(
    '(4.0)',
    'Минимальное требуемое сопротивление перекрытия R_min.пер (метод внутреннего ограждения)',
    'R_min.пер = [n · (t_в − t_п.мин)] / (Δt_в.п^норм · α_в.п)',
    `"R_min.пер = ["&ROUND(Подполье_ПТП!$F$17,1)&"·("&ROUND('Ввод_и_Итоги'!$C$26,1)&" − "&ROUND(Подполье_ПТП!$F$15,1)&")] / ("&ROUND(INDEX('Справ_ТипыЗданий'!$I$2:$I$${bTypesEndRow},MATCH('Ввод_и_Итоги'!$C$5,'Справ_ТипыЗданий'!$B$2:$B$${bTypesEndRow},0)),1)&"·"&ROUND(Подполье_ПТП!$F$14,1)&") = "&ROUND(Подполье_ПТП!C13,2)&" м²·°C/Вт"`,
    'м²·°C/Вт',
    'СП 2.04.01-2020 табл. 6.5 / Прил. К.1'
  );

  addFormulaRow(
    '(4.0а)',
    'Сопротивление без утеплителя R_без.ут и требуемая толщина утеплителя δ_ут.расч (при α_п из F16, НЕ 23)',
    'R_без.ут = 1/α_в.п + Σ(δ_i/λ_i) + 1/α_п;   δ_ут.расч = (R_min.пер − R_без.ут) · λ_ут',
    `"R_без.ут = "&ROUND(${calc.basement.R_without_insulation},3)&" м²·°C/Вт (α_п="&ROUND(Подполье_ПТП!$F$16,1)&", усл. "&'Ввод_и_Итоги'!$C$51&"); δ_ут.расч = ("&ROUND(Подполье_ПТП!C13,2)&" − "&ROUND(${calc.basement.R_without_insulation},3)&")·"&ROUND('Ввод_и_Итоги'!$F$50,4)&" = "&ROUND(Подполье_ПТП!C14,3)&" м → δ_ут.прин = "&ROUND(Подполье_ПТП!C15,2)&" м"`,
    'м²·°C/Вт / м',
    'СП 2.04.01-2020, табл. 5.2, 6.4'
  );

  addFormulaRow(
    '(4.0б)',
    'Уточнение толщины утеплителя при теплом подвале t_п > t_п.мин',
    'R_тр.факт = [n·(t_в − t_п)] / (Δt_в.п^норм·α_в.п);   δ_ут.факт = (R_тр.факт − R_без.ут)·λ_ут',
    `"R_тр.факт = "&ROUND(Подполье_ПТП!F20,2)&" м²·°C/Вт → δ_ут.факт = "&ROUND(Подполье_ПТП!F21,3)&" м (при t_п="&ROUND(Подполье_ПТП!C18,2)&"°C утеплитель можно брать тоньше)"`,
    'м²·°C/Вт / м',
    'СП 2.04.01-2020, табл. 6.5'
  );

  addFormulaRow(
    '(4.1)',
    'Сопротивление теплопередаче перекрытия над техподпольем R_ПТП',
    'R_ПТП = 1/α_в.п + Σ(δ_i / λ_i) + 1/α_п (α_п задается на листе Подполье_ПТП!F16: 17 схема/ребр. / 11 гладк.)',
    `"R_ПТП = 1/"&ROUND(Подполье_ПТП!$F$14,1)&" + "&ROUND(SUM(Подполье_ПТП!E7:E12),3)&" + 1/"&ROUND(Подполье_ПТП!$F$16,1)&" = "&ROUND(Подполье_ПТП!C16,2)&" ≥ R_min.пер = "&ROUND(Подполье_ПТП!C13,2)`,
    'м²·°C/Вт',
    'СП 2.04.01-2020, табл. 6.4'
  );

  addFormulaRow(
    '(4.1а)',
    'Сопротивление паропроницанию перекрытия над техподпольем R_п.ПТП',
    'R_п.ПТП = 1/37 + Σ(δ_i / μ_i) + R_п.пи + 1/77',
    `"R_п.ПТП = 0,027 + "&ROUND(SUM(Подполье_ПТП!I7:I11),3)&" + "&ROUND(Подполье_ПТП!I12,3)&" + 0,013 = "&ROUND(Подполье_ПТП!C17,2)`,
    'м²·ч·Па/мг',
    'СП 2.04.01-2020, п. 10.5'
  );

  addFormulaRow(
    '(4.2)',
    'Приведенный прямоугольник плана, цоколь и 1-я зона пола по грунту',
    'B = F_пол / L; V_п = F_пол · H_под; F_цок = h_цок.ср · P_акт; w_1 = max(0; 2,0 − h_1.ст)',
    `"B = "&ROUND(Подполье_ПТП!${sp.areaFloorCell},1)&"/"&ROUND(Подполье_ПТП!${sp.longSideCell},1)&" = "&ROUND(Подполье_ПТП!${sp.shortSideCell},2)&" м; V_п = "&ROUND(Подполье_ПТП!${sp.volCell},1)&" м³; h_цок.ср = "&ROUND(Подполье_ПТП!${sp.hPlinthAvgCell},2)&" м; F_цок = "&ROUND(Подполье_ПТП!${sp.areaPlinthCell},2)&" м²; h_1.ст = "&ROUND(Подполье_ПТП!${sp.z1WallHCell},2)&" м → w_1 = "&ROUND(Подполье_ПТП!${sp.w1FloorCell},2)&" м"`,
    'м / м² / м³',
    'СП 2.04.01-2020, Прил. К.1'
  );

  addFormulaRow(
    '(4.2а)',
    'Приведенное сопротивление пола по грунту R_пол (4 зоны) и инфильтрация G_вент',
    'R_пол = ΣF_i / Σ(F_i / R_i);   G_вент = 0,28 · V_п · n_а · c_в · ρ_н',
    `"R_пол = "&ROUND(Подполье_ПТП!G${sp.rZonesTot},2)&" / "&ROUND(Подполье_ПТП!H${sp.rZonesTot},3)&" = "&ROUND(Подполье_ПТП!I${sp.rZonesTot},2)&" м²·°C/Вт; G_вент = 0,28·"&ROUND(Подполье_ПТП!${sp.volCell},1)&"·"&ROUND(Подполье_ПТП!${sp.nAirCell},2)&"·1,0·"&ROUND(Подполье_ПТП!${sp.rhoOutCell},2)&" = "&ROUND(Подполье_ПТП!${sp.gVentCell},2)&" Вт/°C"`,
    'м²·°C/Вт; Вт/°C',
    'СП 2.04.01-2020, Прил. К.1'
  );

  addFormulaRow(
    '(4.2б)',
    'Теплопередача от инженерных сетей СО, ГВС, ТС (внутренний диаметр d_вн)',
    'r_нар = d_вн/2 + δ_из; R_из = δ_из/λ_из + 1/6; F = 2π·r_нар·l; Σ(F/R_из), Σ(t·F/R_из)',
    `"Активные сети СО/ГВС/ТС: ΣF_тр = "&ROUND(Подполье_ПТП!L${sp.rNetTot},2)&" м²; Σ(F/R_из) = "&ROUND(Подполье_ПТП!H${sp.rNetTot},3)&" Вт/°C; Σ(t·F/R_из) = "&ROUND(Подполье_ПТП!I${sp.rNetTot},2)&" Вт"`,
    'Вт/°C; Вт',
    'СП 2.04.01-2020, Прил. К.1'
  );

  addFormulaRow(
    '(4.3а)',
    'Баланс №1 (предварительный): тепловой баланс подполья при минимальном сопротивлении R_min.пер',
    'U_пер(1) = F_пол / R_min.пер ⇒ t_п(1) = Числ(1) / Знам(1)',
    `"Баланс №1 (при R_min.пер = "&ROUND(Подполье_ПТП!C13,2)&", U_пер(1) = "&ROUND(Подполье_ПТП!${sp.uCeilMinCell},2)&"): "&ROUND(Подполье_ПТП!${sp.balDenMinCell},2)&"·t_п(1) = "&ROUND(Подполье_ПТП!${sp.balNumMinCell},2)&" ⇒ t_п(1) = "&ROUND(Подполье_ПТП!${sp.balTpMinCell},2)&" °C"`,
    '°C',
    'СП 2.04.01-2020, Прил. К.1 (Баланс №1)'
  );

  addFormulaRow(
    '(4.3)',
    'Баланс №2 (окончательный с учетом утеплителя R_ПТП): тепловой баланс и температура в подполье t_п(2)',
    'Q_пер + Σ[(t_тр − t_п)·F/R_из] = (t_п − t_н)·(F_цок/R_цок + Σ(F_i/R_i) + G_вент) ⇒ t_п(2) = Числ(2) / Знам(2)',
    `"Баланс №2 (с утеплителем R_ПТП = "&ROUND(Подполье_ПТП!C16,2)&") → "&ROUND(Подполье_ПТП!${sp.balDenCell},2)&"·t_п(2) = "&ROUND(Подполье_ПТП!${sp.balNumCell},2)&" ⇒ t_п(2) = "&ROUND(Подполье_ПТП!${sp.balNumCell},2)&" / "&ROUND(Подполье_ПТП!${sp.balDenCell},2)&" = "&ROUND(Подполье_ПТП!C18,2)&" °C (t_р.п = "&ROUND(Подполье_ПТП!C20,2)&" °C)"`,
    '°C',
    'СП 2.04.01-2020, Прил. К.1 (Баланс №2)'
  );

  addFormulaRow(
    '(4.4)',
    'Проверка температурного перепада на полу первого этажа Δt_в.п',
    'Δt_в.п = (t_в − t_п) / (R_ПТП · α_в.п) ≤ Δt_в.п^норм',
    `"Δt_в.п = ("&ROUND(Ввод_и_Итоги!C26,1)&" − "&ROUND(Подполье_ПТП!C18,2)&") / ("&ROUND(Подполье_ПТП!C16,2)&" · "&ROUND(Подполье_ПТП!$F$14,1)&") = "&ROUND(Подполье_ПТП!C21,2)&" °C ≤ "&ROUND(INDEX('Справ_ТипыЗданий'!$I$2:$I$${bTypesEndRow},MATCH('Ввод_и_Итоги'!$C$5,'Справ_ТипыЗданий'!$B$2:$B$${bTypesEndRow},0)),1)&" °C"`,
    '°C',
    'СП 2.04.01-2020, табл. 6.5'
  );

  addFormulaRow(
    '(4.5)',
    'Проверка невыпадения конденсата на цоколе (τ_в^НС, τ_в^НСП > t_р.п и e_п < E(τ_в))',
    'R_цок = 1/α_в.цок + R_ст + 1/α_н.цок;   τ_в = t_п − (t_п − t_н)/(α_в.цок·R);   e_п = (φ_п/100)·E(t_п) < E(τ_в)',
    `"R_цок = "&ROUND(Подполье_ПТП!${sp.rPlinthCell},2)&" (α_в.цок="&ROUND(Подполье_ПТП!$F$19,1)&", α_н.цок=${calc.basement.alpha_n_plinth.toFixed(1).replace('.', ',')}); τ_в^НС = "&ROUND(Подполье_ПТП!C18,2)&" − ("&ROUND(Подполье_ПТП!C18,2)&" − ("&ROUND(Подполье_ПТП!${sp.tOutCell},1)&"))/("&ROUND(Подполье_ПТП!$F$19,1)&"·"&ROUND(Подполье_ПТП!${sp.rPlinthCell},2)&") = "&ROUND(Подполье_ПТП!${sp.balTauAboveCell},2)&" °C (E="&ROUND(Подполье_ПТП!F23,1)&" Па); τ_в^НСП = "&ROUND(Подполье_ПТП!${sp.balTauBelowCell},2)&" °C (E="&ROUND(Подполье_ПТП!F24,1)&" Па); e_п = "&ROUND(Подполье_ПТП!F22,2)&" Па; t_р.п = "&ROUND(Подполье_ПТП!C20,2)&" °C"`,
    '°C / Па',
    'СП 2.04.01-2020, табл. 6.4'
  );

  for (let rank = 1; rank <= 10; rank++) {
    const matchExpr = `MATCH(${rank},Подполье_ПТП!$L$${sp.rPtpMoistStart}:$L$${sp.rPtpMoistEnd},0)`;
    addFormulaRow(
      `(4.6.${rank})`,
      `ПТП — плоскость ${rank} таблицы тепловлажностного режима`,
      't_x = t_в − ((t_в − t_п)/R_ПТП)·ΣR_i;   e_x = e_в − ((e_в − e_п)/R_п.ПТП)·ΣR_пi',
      `IFERROR(INDEX(Подполье_ПТП!$B$${sp.rPtpMoistStart}:$B$${sp.rPtpMoistEnd},${matchExpr})&": t_x = "&ROUND(INDEX(Подполье_ПТП!$G$${sp.rPtpMoistStart}:$G$${sp.rPtpMoistEnd},${matchExpr}),2)&" °C; ΣR_п = "&ROUND(INDEX(Подполье_ПТП!$E$${sp.rPtpMoistStart}:$E$${sp.rPtpMoistEnd},${matchExpr}),3)&"; e_x = "&ROUND(INDEX(Подполье_ПТП!$I$${sp.rPtpMoistStart}:$I$${sp.rPtpMoistEnd},${matchExpr}),2)&" Па; E_x = "&ROUND(INDEX(Подполье_ПТП!$H$${sp.rPtpMoistStart}:$H$${sp.rPtpMoistEnd},${matchExpr}),1)&" Па ("&IF(INDEX(Подполье_ПТП!$J$${sp.rPtpMoistStart}:$J$${sp.rPtpMoistEnd},${matchExpr})>=0,"e_x ≤ E_x — без конд.","e_x > E_x — ЗОНА КОНДЕНСАЦИИ")&")","—")`,
      '°C / Па',
      'Табл. 4.4 (метод Фокина)'
    );
  }

  // =========================================================================
  // РАЗДЕЛ 5. ТЕПЛОТЕХНИЧЕСКИЙ РАСЧЕТ И ВОЗДУХОПРОНИЦАЕМОСТЬ ОКОН
  // =========================================================================
  addSection('РАЗДЕЛ 5. ТЕПЛОТЕХНИЧЕСКИЙ РАСЧЕТ И ВОЗДУХОПРОНИЦАЕМОСТЬ ОКОН (ШИБЕКО РАЗД. 6 / СН 2.01.05)');

  addFormulaRow(
    '(5.1)',
    'Приведенное сопротивление теплопередаче окна R_т.ок',
    'R_т.ок = Σ F_i / Σ(F_i / R_тi) = (Σ F_непр + Σ F_св) / (Σ(F_непр/R_т.непр) + Σ(F_св/R_т.св)) ≥ R_т.норм.ок',
    `"R_т.ок = "&ROUND(Окна_Расчет!E44,5)&" / ("&ROUND(Окна_Расчет!G45,4)&" + "&ROUND(Окна_Расчет!G46,4)&") = "&ROUND(Окна_Расчет!E44,5)&" / "&ROUND(Окна_Расчет!G44,4)&" = "&ROUND(Окна_Расчет!F44,2)&" м²·°C/Вт ≥ R_т.норм = "&ROUND(Окна_Расчет!C15,2)`,
    'м²·°C/Вт',
    'Шибеко 2018, ф-ла (6.1), табл. 6.2'
  );

  addFormulaRow(
    '(5.2)',
    'Высота здания H, отношение H/d, аэродинамика c_п и плотности воздуха ρ_н, ρ_в',
    'H = h_цок + N·H_эт + (2,0 чердак) + 0,7; H/d → c_п (СН 2.01.05); ρ = 353/(273+t)',
    `"H = "&ROUND(Окна_Расчет!E26,2)&"+"&Ввод_и_Итоги!C7&"·"&ROUND(Окна_Расчет!G26,2)&IF(Окна_Расчет!I26="Да","+2,0","")&"+"&ROUND(Окна_Расчет!K26,1)&" = "&ROUND(Окна_Расчет!F15,2)&" м; H/d = "&ROUND(Окна_Расчет!G27,2)&" → Δc = "&ROUND(Окна_Расчет!E28,4)&"; ρ_н = "&ROUND(Окна_Расчет!F12,2)&"; ρ_в = "&ROUND(Окна_Расчет!F13,2)&" кг/м³"`,
    'м / кг/м³',
    'Шибеко 2018, с. 48; СН 2.01.05-2019'
  );

  addFormulaRow(
    '(5.3 / 6.2)',
    'Разность давлений воздуха на наружной и внутренней поверхностях окна i-го этажа Δp_i',
    'Δp_i = (H − h_i) · g · (ρ_н − ρ_в) + 0,5 · ρ_н · v_ср² · (c_н − c_п) · k_i',
    `"Для 1-го этажа (h_1 = "&ROUND(Окна_Расчет!C49,2)&" м, k_1 = "&ROUND(Окна_Расчет!H49,3)&"): Δp_1 = ("&ROUND(Окна_Расчет!F15,2)&" − "&ROUND(Окна_Расчет!C49,2)&")·9,81·"&ROUND(Окна_Расчет!D49,2)&" + 0,5·"&ROUND(Окна_Расчет!E49,2)&"·"&ROUND(Ввод_и_Итоги!F12,1)&"²·"&ROUND(Окна_Расчет!G49,4)&"·"&ROUND(Окна_Расчет!H49,3)&" = "&ROUND(Окна_Расчет!I49,2)&" Па"`,
    'Па',
    'Шибеко 2018, ф-ла (6.2), с. 48'
  );

  addFormulaRow(
    '(5.4 / 6.3)',
    'Требуемое сопротивление воздухопроницанию окна R_в.тр (при Δp = 10 Па и при Δp = 100 Па)',
    'R_в.тр = (1 / G_н) · (Δp_i / 10)^(2/3);   1,2·R_в.тр — верхняя граница диапазона',
    `"Для 1-го этажа (Δp_1 = "&ROUND(Окна_Расчет!I49,2)&" Па, G_н = 10 кг/(м²·ч)): R_в.тр = (1/10)·("&ROUND(Окна_Расчет!I49,2)&"/10)^(2/3) = "&ROUND(Окна_Расчет!K49,3)&" (м²·ч)/кг → 1,2·R_в.тр = "&ROUND(Окна_Расчет!D87,3)&" → класс "&Окна_Расчет!F87`,
    '(м²·ч)/кг',
    'Шибеко 2018, ф-ла (6.3), СТБ 939-2013'
  );

  // Добавим сводку количества формул внизу
  ws.getRow(r).height = 24;
  ws.mergeCells(`A${r}:F${r}`);
  ws.getCell(`A${r}`).value = `Итого на листе приведено формул и пошаговых подстановок для пояснительной записки: ${r - 5} позиций (для варианта ${calc.cipher.rawCipher}, г. ${calc.climate.name}).`;
  styleResultCell(ws.getCell(`A${r}`), '@', 'left');
}

/**
 * Формирует спецификацию 4 нативных диаграмм Шибеко для листа «Графики_Шибеко»
 * с предвычисленным кэшем значений из calc и живыми ссылками на формулы Excel.
 */
function buildShibekoChartSpecs(calc: FullCourseworkCalculation): ExcelChartSpec[] {
  const wallPts = extractSurfaceProfilePoints(calc.wall.crossSectionProfile);
  const roofPts = extractSurfaceProfilePoints(calc.roof.voidSection.crossSectionProfile);
  const basementPts = extractSurfaceProfilePoints(calc.basement.crossSectionProfile);

  // Накопленное R_п для кэша графиков в масштабе сопротивлений паропроницанию
  const buildWallRpCache = () => {
    const res: number[] = [+(1 / 37).toFixed(3)];
    let cumRp = 1 / 37;
    for (const l of calc.wall.layers) {
      const isIns =
        l.name.toLowerCase().includes('утепл') ||
        l.materialName.toLowerCase().includes('утепл') ||
        (l.lambda <= 0.08 && l.thickness >= 0.03);
      if (isIns) {
        res.push(+(cumRp + l.R_p / 2).toFixed(3));
      }
      cumRp += l.R_p;
      res.push(+cumRp.toFixed(3));
    }
    return res.slice(0, wallPts.length);
  };

  const buildRoofVoidRpCache = () => {
    // Соответствует 8 точкам roofVoidPts (от 1/37 до наружной поверхности)
    const eV = calc.internalConditions.e_v;
    const eN = calc.roof.voidSection.crossSectionProfile[calc.roof.voidSection.crossSectionProfile.length - 1]?.e_partial ?? 490.78;
    const totalRp = calc.roof.total_R_p;
    const denom = Math.max(0.01, eV - eN);
    return roofPts.map((pt) => +(((eV - pt.e) / denom) * totalRp).toFixed(3));
  };

  const buildBasementRpCache = () => {
    const eV = calc.internalConditions.e_v;
    const eP = calc.basement.e_p;
    const totalRp = calc.basement.total_R_p;
    const denom = Math.max(0.01, eV - eP);
    return basementPts.map((pt) => +(((eV - pt.e) / denom) * totalRp).toFixed(3));
  };

  const wallRpVals = buildWallRpCache();
  const roofRpVals = buildRoofVoidRpCache();
  const basementRpVals = buildBasementRpCache();
  const wallMaxX = wallPts.length > 0 ? Math.max(...wallPts.map((p) => p.xMm)) : 550;
  const roofMaxX = roofPts.length > 0 ? Math.max(...roofPts.map((p) => p.xMm)) : 470;
  const basementMaxX = basementPts.length > 0 ? Math.max(...basementPts.map((p) => p.xMm)) : 300;

  return [
    // График 1: Стена в масштабе толщин x, мм (t на левой оси °C, E и e на правой оси Па)
    {
      title: `Наружная стена (${calc.wall.construction.id}): распределение t, E, e по толщине x`,
      xAxisTitle: 'Толщина конструкции x, мм',
      yAxisTitle: 'Температура t, °C',
      y2AxisTitle: 'Парциальное давление E, e, Па',
      xMaxHint: wallMaxX,
      primarySeries: [
        {
          name: 'Температура t(x), °C',
          xFormula: "'Графики_Шибеко'!$C$51:$C$60",
          yFormula: "'Графики_Шибеко'!$E$51:$E$60",
          xValues: wallPts.map((p) => p.xMm),
          yValues: wallPts.map((p) => p.t),
          colorHex: 'DC2626',
          dash: 'solid',
          smooth: false,
          markerSymbol: 'circle',
        },
      ],
      secondarySeries: [
        {
          name: 'Макс. давление E(x), Па',
          xFormula: "'Графики_Шибеко'!$C$51:$C$60",
          yFormula: "'Графики_Шибеко'!$F$51:$F$60",
          xValues: wallPts.map((p) => p.xMm),
          yValues: wallPts.map((p) => p.E),
          colorHex: '2563EB',
          dash: 'solid',
          smooth: true,
          markerSymbol: 'diamond',
        },
        {
          name: 'Парциальное давление e(x), Па',
          xFormula: "'Графики_Шибеко'!$C$51:$C$60",
          yFormula: "'Графики_Шибеко'!$G$51:$G$60",
          xValues: wallPts.map((p) => p.xMm),
          yValues: wallPts.map((p) => p.e),
          colorHex: 'EA580C',
          dash: 'dash',
          smooth: false,
          markerSymbol: 'square',
        },
      ],
      fromCol: 0,
      fromRow: 3,
      toCol: 10,
      toRow: 24,
    },
    // График 2: Стена в масштабе сопротивлений паропроницанию R_п (Шибеко п. 7.1.4)
    {
      title: `Наружная стена (${calc.wall.construction.id}): E и e в масштабе Rп (Шибеко п. 7.1.4)`,
      xAxisTitle: 'Сопротивление паропроницанию Rп, м²·ч·Па/мг',
      yAxisTitle: 'Парциальное давление E, e, Па',
      primarySeries: [
        {
          name: 'Макс. давление E(Rп), Па',
          xFormula: "'Графики_Шибеко'!$D$51:$D$60",
          yFormula: "'Графики_Шибеко'!$F$51:$F$60",
          xValues: wallRpVals,
          yValues: wallPts.map((p) => p.E),
          colorHex: '2563EB',
          dash: 'solid',
          smooth: true,
          markerSymbol: 'diamond',
        },
        {
          name: 'Факт. давление e(Rп), Па',
          xFormula: "'Графики_Шибеко'!$D$51:$D$60",
          yFormula: "'Графики_Шибеко'!$G$51:$G$60",
          xValues: wallRpVals,
          yValues: wallPts.map((p) => p.e),
          colorHex: 'EA580C',
          dash: 'dash',
          smooth: false,
          markerSymbol: 'square',
        },
      ],
      fromCol: 11,
      fromRow: 3,
      toCol: 21,
      toRow: 24,
    },
    // График 3: Покрытие (сечение по пустоте) в масштабе толщин x, мм
    {
      title: `Покрытие (${calc.roof.construction.id}, по пустоте): распределение t, E, e по толщине x`,
      xAxisTitle: 'Толщина конструкции x, мм',
      yAxisTitle: 'Температура t, °C',
      y2AxisTitle: 'Парциальное давление E, e, Па',
      xMaxHint: roofMaxX,
      primarySeries: [
        {
          name: 'Температура t(x), °C',
          xFormula: "'Графики_Шибеко'!$C$64:$C$73",
          yFormula: "'Графики_Шибеко'!$E$64:$E$73",
          xValues: roofPts.map((p) => p.xMm),
          yValues: roofPts.map((p) => p.t),
          colorHex: 'DC2626',
          dash: 'solid',
          smooth: false,
          markerSymbol: 'circle',
        },
      ],
      secondarySeries: [
        {
          name: 'Макс. давление E(x), Па',
          xFormula: "'Графики_Шибеко'!$C$64:$C$73",
          yFormula: "'Графики_Шибеко'!$F$64:$F$73",
          xValues: roofPts.map((p) => p.xMm),
          yValues: roofPts.map((p) => p.E),
          colorHex: '2563EB',
          dash: 'solid',
          smooth: true,
          markerSymbol: 'diamond',
        },
        {
          name: 'Парциальное давление e(x), Па',
          xFormula: "'Графики_Шибеко'!$C$64:$C$73",
          yFormula: "'Графики_Шибеко'!$G$64:$G$73",
          xValues: roofPts.map((p) => p.xMm),
          yValues: roofPts.map((p) => p.e),
          colorHex: 'EA580C',
          dash: 'dash',
          smooth: false,
          markerSymbol: 'square',
        },
      ],
      fromCol: 0,
      fromRow: 25,
      toCol: 10,
      toRow: 46,
    },
    // График 4: Покрытие (сечение по пустоте) в масштабе R_п (Шибеко п. 7.1.4)
    {
      title: `Покрытие (${calc.roof.construction.id}, по пустоте): E и e в масштабе Rп (Шибеко п. 7.1.4)`,
      xAxisTitle: 'Сопротивление паропроницанию Rп, м²·ч·Па/мг',
      yAxisTitle: 'Парциальное давление E, e, Па',
      primarySeries: [
        {
          name: 'Макс. давление E(Rп), Па',
          xFormula: "'Графики_Шибеко'!$D$64:$D$73",
          yFormula: "'Графики_Шибеко'!$F$64:$F$73",
          xValues: roofRpVals,
          yValues: roofPts.map((p) => p.E),
          colorHex: '2563EB',
          dash: 'solid',
          smooth: true,
          markerSymbol: 'diamond',
        },
        {
          name: 'Факт. давление e(Rп), Па',
          xFormula: "'Графики_Шибеко'!$D$64:$D$73",
          yFormula: "'Графики_Шибеко'!$G$64:$G$73",
          xValues: roofRpVals,
          yValues: roofPts.map((p) => p.e),
          colorHex: 'EA580C',
          dash: 'dash',
          smooth: false,
          markerSymbol: 'square',
        },
      ],
      fromCol: 11,
      fromRow: 25,
      toCol: 21,
      toRow: 46,
    },
    // График 5: Перекрытие над техподпольем (ПТП) в масштабе толщин x, мм
    {
      title: `Перекрытие над техподпольем (${calc.basement.construction.id}): распределение t, E, e по толщине x`,
      xAxisTitle: 'Толщина конструкции x, мм',
      yAxisTitle: 'Температура t, °C',
      y2AxisTitle: 'Парциальное давление E, e, Па',
      xMaxHint: basementMaxX,
      primarySeries: [
        {
          name: 'Температура t(x), °C',
          xFormula: "'Графики_Шибеко'!$C$77:$C$86",
          yFormula: "'Графики_Шибеко'!$E$77:$E$86",
          xValues: basementPts.map((p) => p.xMm),
          yValues: basementPts.map((p) => p.t),
          colorHex: 'DC2626',
          dash: 'solid',
          smooth: false,
          markerSymbol: 'circle',
        },
      ],
      secondarySeries: [
        {
          name: 'Макс. давление E(x), Па',
          xFormula: "'Графики_Шибеко'!$C$77:$C$86",
          yFormula: "'Графики_Шибеко'!$F$77:$F$86",
          xValues: basementPts.map((p) => p.xMm),
          yValues: basementPts.map((p) => p.E),
          colorHex: '2563EB',
          dash: 'solid',
          smooth: true,
          markerSymbol: 'diamond',
        },
        {
          name: 'Парциальное давление e(x), Па',
          xFormula: "'Графики_Шибеко'!$C$77:$C$86",
          yFormula: "'Графики_Шибеко'!$G$77:$G$86",
          xValues: basementPts.map((p) => p.xMm),
          yValues: basementPts.map((p) => p.e),
          colorHex: 'EA580C',
          dash: 'dash',
          smooth: false,
          markerSymbol: 'square',
        },
      ],
      fromCol: 0,
      fromRow: 88,
      toCol: 10,
      toRow: 109,
    },
    // График 6: Перекрытие над техподпольем (ПТП) в масштабе R_п (Шибеко п. 7.1.4)
    {
      title: `Перекрытие над техподпольем (${calc.basement.construction.id}): E и e в масштабе Rп (Шибеко п. 7.1.4)`,
      xAxisTitle: 'Сопротивление паропроницанию Rп, м²·ч·Па/мг',
      yAxisTitle: 'Парциальное давление E, e, Па',
      primarySeries: [
        {
          name: 'Макс. давление E(Rп), Па',
          xFormula: "'Графики_Шибеко'!$D$77:$D$86",
          yFormula: "'Графики_Шибеко'!$F$77:$F$86",
          xValues: basementRpVals,
          yValues: basementPts.map((p) => p.E),
          colorHex: '2563EB',
          dash: 'solid',
          smooth: true,
          markerSymbol: 'diamond',
        },
        {
          name: 'Факт. давление e(Rп), Па',
          xFormula: "'Графики_Шибеко'!$D$77:$D$86",
          yFormula: "'Графики_Шибеко'!$G$77:$G$86",
          xValues: basementRpVals,
          yValues: basementPts.map((p) => p.e),
          colorHex: 'EA580C',
          dash: 'dash',
          smooth: false,
          markerSymbol: 'square',
        },
      ],
      fromCol: 11,
      fromRow: 88,
      toCol: 21,
      toRow: 109,
    },
  ];
}

/**
 * Генерирует готовый бинарный буфер .xlsx (16 листов + 6 нативных диаграмм Шибеко + AutoCAD).
 */
export async function buildCourseworkXlsxBuffer(
  calc: FullCourseworkCalculation
): Promise<Uint8Array> {
  const wb = await buildCourseworkWorkbook(calc);
  const rawBuffer = await wb.xlsx.writeBuffer();
  const chartSpecs = buildShibekoChartSpecs(calc);
  return injectChartsIntoXlsx(rawBuffer as ArrayBuffer, 'Графики_Шибеко', chartSpecs);
}

// ---------------------------------------------------------------------------
// ЭКСПОРТ В БРАУЗЕРЕ (СКАЧИВАНИЕ .xlsx)
// ---------------------------------------------------------------------------

export async function exportCourseworkToExcel(calc: FullCourseworkCalculation): Promise<void> {
  const finalBytes = await buildCourseworkXlsxBuffer(calc);
  const blob = new Blob([finalBytes.buffer as ArrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const safeCity = calc.climate.name.replace(/[^\wа-яА-ЯёЁ-]+/g, '_');
  link.href = url;
  link.download = `Теплофизика_БНТУ_${safeCity}_${calc.cipher.wallCode}_${calc.cipher.roofCode}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
