/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Генератор расчётной книги курсового проекта ТГУ в формате Excel (.xlsm)
 * с живыми формулами, выпадающими списками (Data Validation), нативными OOXML-диаграммами
 * и макросовместимым типом содержимого (application/vnd.ms-excel.sheet.macroEnabled.main+xml).
 */

import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import { TGU_BOILERS_CATALOG } from '../data/tguBoilers';
import { TGU_FUEL_VARIANTS } from '../data/tguFuels';
import type { TguCourseworkCalculation } from '../logic/tguCalculations';
import { THERMAL_SCHEME_LEGEND_29 } from '../utils/tguDrawings';
import { ExcelChartSpec, injectChartsIntoXlsx } from './excelCharts';

const COLORS = {
  navyHeader: 'FF1E3A5F',
  slateSubHeader: 'FF334155',
  sectionBg: 'FFE2E8F0',
  inputFill: 'FFFFF9C4',
  inputFont: 'FF0D47A1',
  formulaFill: 'FFF8FAFC',
  accentFill: 'FFDBEAFE',
  okFill: 'FFDCFCE7',
  okFont: 'FF166534',
  warnFill: 'FFFEE2E2',
  warnFont: 'FF991B1B',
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

function styleBanner(
  ws: ExcelJS.Worksheet,
  colCount: number,
  title: string,
  subtitle?: string
): void {
  const range = `A1:${colLetter(colCount)}1`;
  ws.mergeCells(range);
  const cell = ws.getCell('A1');
  cell.value = subtitle ? `${title} — ${subtitle}` : title;
  cell.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.navyHeader } };
  cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1, wrapText: true };
  ws.getRow(1).height = 30;
}

function styleSection(
  ws: ExcelJS.Worksheet,
  rowNum: number,
  colCount: number,
  title: string
): void {
  ws.mergeCells(`A${rowNum}:${colLetter(colCount)}${rowNum}`);
  const cell = ws.getCell(rowNum, 1);
  cell.value = title;
  cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF0F172A' } };
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.sectionBg } };
  cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(rowNum).height = 22;
  for (let c = 1; c <= colCount; c++) {
    ws.getCell(rowNum, c).border = HEADER_BORDER;
  }
}

function styleHeaderRow(ws: ExcelJS.Worksheet, rowNum: number, headers: string[]): void {
  const row = ws.getRow(rowNum);
  row.height = 24;
  headers.forEach((h, idx) => {
    const cell = row.getCell(idx + 1);
    cell.value = h;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.slateSubHeader } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = HEADER_BORDER;
  });
}

function addDataRow(
  ws: ExcelJS.Worksheet,
  rowNum: number,
  values: (string | number | { formula: string; result?: number | string })[],
  opts?: { isInput?: boolean; numFmt?: string; bold?: boolean }
): void {
  const row = ws.getRow(rowNum);
  row.height = 20;
  values.forEach((v, idx) => {
    const cell = row.getCell(idx + 1);
    cell.value = v as ExcelJS.CellValue;
    cell.border = THIN_BORDER;
    const isNum =
      typeof v === 'number' || (typeof v === 'object' && v !== null && 'formula' in v);
    cell.alignment = {
      vertical: 'middle',
      horizontal: idx === 0 ? 'left' : isNum ? 'right' : 'center',
      wrapText: true,
    };
    cell.font = {
      name: 'Calibri',
      size: 10,
      bold: opts?.bold,
      color: { argb: opts?.isInput ? COLORS.inputFont : 'FF0F172A' },
    };
    if (opts?.isInput && idx === 2) {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.inputFill } };
    } else if (typeof v === 'object' && v !== null && 'formula' in v) {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.formulaFill } };
    }
    if (opts?.numFmt && isNum) {
      cell.numFmt = opts.numFmt;
    }
  });
}

export async function buildTguCourseworkXlsmBuffer(
  calc: TguCourseworkCalculation
): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'БНТУ ТГУ-Калькулятор';
  wb.created = new Date();
  wb.calcProperties.fullCalcOnLoad = true;

  const {
    input,
    fuel,
    boiler,
    economizerPipe,
    volumes,
    heatBalance,
    furnace,
    convective,
    economizer,
    aerodynamics,
    heatScheme,
    wpu,
    tep,
    formulas,
  } = calc;

  // =========================================================================
  // 1. ЛИСТ «Исходные_данные»
  // =========================================================================
  const wsInput = wb.addWorksheet('Исходные_данные');
  wsInput.columns = [{ width: 44 }, { width: 16 }, { width: 24 }, { width: 18 }, { width: 34 }];
  styleBanner(
    wsInput,
    5,
    'Курсовой проект ТГУ — Исходные данные',
    `Котёл ${boiler.name} | Топливо шифр ${fuel.code} (${fuel.name})`
  );

  styleSection(wsInput, 3, 5, '1. Параметры задания (желтые ячейки — редактируемые)');
  styleHeaderRow(wsInput, 4, ['Параметр', 'Обозначение', 'Значение', 'Ед. изм.', 'Примечание']);

  const inputRows: Array<[string, string, string | number, string, string, boolean]> = [
    ['Шифр топлива (Табл. 1–2)', 'Шифр', fuel.code, '—', fuel.name, true],
    ['Марка котлоагрегата', 'Котёл', boiler.name, '—', `${boiler.nominalCapacity} ${boiler.capacityUnit}`, true],
    ['Относительная нагрузка котла', 'β', input.loadRatio, 'доли ед.', 'Номинал = 1,00', true],
    ['Температура холодного воздуха', 't_х.в.', input.coldAirTempC, '°C', 'Расчётная в котельной', true],
    ['Температура горячего воздуха', 't_г.в.', input.hotAirTempC, '°C', 'Без ВП = t_х.в.', true],
    ['Принятая температура уходящих газов', 'ϑ_ух', input.exitGasTempC, '°C', 'За ВЭ ВТИ', true],
    ['Температура питательной воды перед ВЭ', 't′_п.в.', input.feedWaterTempC, '°C', 'После деаэратора / ПСВ', true],
    ['Непрерывная продувка котла', 'p_пр', input.blowdownPercent, '%', 'Норма 2–5%', true],
    ['Длина трубы ВЭ ВТИ', 'L_тр', input.economizerPipeLengthMm, 'мм', '1500 / 2000 / 2500 / 3000', true],
    ['Число труб ВЭ ВТИ в одном ряду', 'n_1', input.economizerPipesPerRow, 'шт.', 'По ширине блока', true],
    ['Студент', 'ФИО', input.studentName || '—', '—', `Группа: ${input.groupName || '—'}`, false],
  ];

  inputRows.forEach((r, idx) => {
    addDataRow(wsInput, 5 + idx, [r[0], r[1], r[2], r[3], r[4]], { isInput: r[5] });
  });

  // Выпадающие списки для шифра, котла и длины труб ВЭ
  wsInput.getCell('C5').dataValidation = {
    type: 'list',
    allowBlank: false,
    formulae: [`"${TGU_FUEL_VARIANTS.map((f) => f.code).slice(0, 35).join(',')}"`],
  };
  wsInput.getCell('C6').dataValidation = {
    type: 'list',
    allowBlank: false,
    formulae: [`"${TGU_BOILERS_CATALOG.map((b) => b.name).join(',')}"`],
  };
  wsInput.getCell('C13').dataValidation = {
    type: 'list',
    allowBlank: false,
    formulae: ['"1500,2000,2500,3000"'],
  };

  styleSection(wsInput, 17, 5, '2. Конструктивные характеристики котла и характеристики топлива');
  styleHeaderRow(wsInput, 18, ['Характеристика', 'Символ', 'Значение', 'Ед. изм.', 'Источник']);
  const boilerRefRows: Array<[string, string, number, string, string]> = [
    ['Низшая теплота сгорания топлива', 'Q_н^р', fuel.Qnp, `кДж/${calc.fuelUnitDenom}`, 'Табл. 1–2'],
    ['Номинальная производительность котла', boiler.type === 'steam' ? 'D_н' : 'Q_н', boiler.nominalCapacity, boiler.capacityUnit, 'Табл. 11–15'],
    ['Рабочее давление в барабане/коллекторе', 'P', boiler.pressureMPa, 'МПа', 'Табл. 11–15'],
    ['Температура среды на выходе котла', 't_п (t_1)', boiler.outletTempC, '°C', 'Табл. 11–15'],
    ['Объём топочной камеры', 'V_т', boiler.furnaceVolumeM3, 'м³', 'Паспорт котла'],
    ['Лучевоспринимающая поверхность топки', 'H_л', boiler.radiantSurfaceM2, 'м²', 'Паспорт котла'],
    ['Поверхность I конвективного пучка', 'H_к1', boiler.convectiveBundle1M2, 'м²', 'Паспорт котла'],
    ['Поверхность II конвективного пучка', 'H_к2', boiler.convectiveBundle2M2, 'м²', 'Паспорт котла'],
    ['Поверхность пароперегревателя', 'H_пе', boiler.superheaterM2, 'м²', 'Паспорт котла'],
  ];
  boilerRefRows.forEach((r, idx) => {
    addDataRow(wsInput, 19 + idx, r, { numFmt: '0.00' });
  });

  // =========================================================================
  // 2. ЛИСТ «Объёмы_и_H_theta» + нативные диаграммы
  // =========================================================================
  const wsVol = wb.addWorksheet('Объёмы_и_H_theta');
  wsVol.columns = [
    { width: 24 },
    { width: 12 },
    { width: 12 },
    { width: 12 },
    { width: 13 },
    { width: 13 },
    { width: 13 },
    { width: 13 },
    { width: 14 },
  ];
  styleBanner(wsVol, 9, 'Раздел 2. Объёмы продуктов сгорания и H-ϑ диаграмма');

  styleSection(wsVol, 3, 9, 'Таблица 3. Характеристика газоходов котлоагрегата');
  styleHeaderRow(wsVol, 4, ['Газоход', 'α′', 'Δα', 'α″', 'V_H2O', 'V_г', 'r_RO2', 'r_H2O', 'G_г']);
  volumes.gasPassTable3.forEach((r, idx) => {
    const rn = 5 + idx;
    addDataRow(
      wsVol,
      rn,
      [
        r.sectionName,
        r.alphaIn,
        r.deltaAlpha,
        { formula: `B${rn}+C${rn}`, result: r.alphaOut },
        r.VH2O,
        r.Vg,
        r.rRO2,
        r.rH2O,
        r.Gg,
      ],
      { numFmt: '0.000' }
    );
  });

  const hTableStart = 12;
  styleSection(wsVol, hTableStart, 9, `Таблица 6. Энтальпии дымовых газов H(ϑ), кДж/${calc.fuelUnitDenom}`);
  styleHeaderRow(wsVol, hTableStart + 1, [
    'ϑ, °C',
    'H_г (α=1,0)',
    'H_г (α=1,1)',
    'H_г (α=1,2)',
    'H_г (α=1,4)',
    'H_г (α=1,6)',
    'H_в⁰',
    '—',
    '—',
  ]);
  const hFirstDataRow = hTableStart + 2;
  volumes.hThetaSeries.forEach((r, idx) => {
    const row6 = volumes.enthalpyTable6.find((x) => Math.abs(x.tempC - r.tempC) < 1);
    addDataRow(
      wsVol,
      hFirstDataRow + idx,
      [r.tempC, r.hAlpha10, r.hAlpha11, r.hAlpha12, r.hAlpha14, r.hAlpha16, row6?.Hv0 ?? 0, '', ''],
      { numFmt: '0.0' }
    );
  });
  const hLastDataRow = hFirstDataRow + volumes.hThetaSeries.length - 1;

  // =========================================================================
  // 3. ЛИСТ «Тепловой_баланс»
  // =========================================================================
  const wsBal = wb.addWorksheet('Тепловой_баланс');
  wsBal.columns = [{ width: 46 }, { width: 16 }, { width: 18 }, { width: 18 }];
  styleBanner(wsBal, 4, 'Раздел 3. Тепловой баланс и расход топлива');
  styleHeaderRow(wsBal, 3, ['Показатель теплового баланса', 'Обозначение', 'Значение', 'Ед. изм.']);

  addDataRow(wsBal, 4, ['Располагаемая теплота топлива', 'Q_р^р', heatBalance.Qrp, `кДж/${calc.fuelUnitDenom}`], { numFmt: '0.0' });
  addDataRow(wsBal, 5, ['Потери теплоты с уходящими газами', 'q_2', heatBalance.q2, '%'], { numFmt: '0.00' });
  addDataRow(wsBal, 6, ['Потери от химической неполноты сгорания', 'q_3', heatBalance.q3, '%'], { numFmt: '0.00' });
  addDataRow(wsBal, 7, ['Потери от механической неполноты сгорания', 'q_4', heatBalance.q4, '%'], { numFmt: '0.00' });
  addDataRow(wsBal, 8, ['Потери теплоты в окружающую среду', 'q_5', heatBalance.q5, '%'], { numFmt: '0.00' });
  addDataRow(wsBal, 9, ['Потери с физическим теплом шлаков', 'q_6', heatBalance.q6, '%'], { numFmt: '0.00' });
  addDataRow(
    wsBal,
    10,
    ['Сумма потерь теплоты', 'Σq_i', { formula: 'SUM(C5:C9)', result: heatBalance.q2 + heatBalance.q3 + heatBalance.q4 + heatBalance.q5 + heatBalance.q6 }, '%'],
    { numFmt: '0.00', bold: true }
  );
  addDataRow(
    wsBal,
    11,
    ['КПД котлоагрегата брутто', 'η_к.а.^бр', { formula: '100-C10', result: heatBalance.etaGross }, '%'],
    { numFmt: '0.00', bold: true }
  );
  addDataRow(
    wsBal,
    12,
    ['Коэффициент сохранения теплоты', 'φ', { formula: '1-C8/(C11+C8)', result: heatBalance.phi }, '—'],
    { numFmt: '0.0000' }
  );
  addDataRow(wsBal, 13, ['Теплопроизводительность котла', 'Q_к.а.', heatBalance.Qka_kW, 'кВт'], { numFmt: '0.0' });
  addDataRow(
    wsBal,
    14,
    ['Полный расход топлива (секундный)', 'B', { formula: 'C13/(C4*C11/100)', result: heatBalance.B_unitPerSec }, calc.fuelRateUnit],
    { numFmt: '0.0000' }
  );
  addDataRow(wsBal, 15, ['Полный расход топлива (часовой)', 'B_ч', heatBalance.B_unitPerHour, calc.fuelRateHourUnit], { numFmt: '0.000', bold: true });
  addDataRow(wsBal, 16, ['Расчётный расход топлива', 'B_р', heatBalance.Bp_unitPerHour, calc.fuelRateHourUnit], { numFmt: '0.000', bold: true });

  // =========================================================================
  // 4. ЛИСТ «Топка_и_пучки»
  // =========================================================================
  const wsFurn = wb.addWorksheet('Топка_и_пучки');
  wsFurn.columns = [{ width: 34 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 }];
  styleBanner(wsFurn, 7, 'Разделы 4–5. Расчёт топки и конвективных поверхностей нагрева');

  styleSection(wsFurn, 3, 7, 'Раздел 4. Поверочный расчёт топочной камеры');
  styleHeaderRow(wsFurn, 4, ['Параметр топки', 'Символ', 'Значение', 'Ед. изм.', 'Дополнительно', '—', '—']);
  const fRows: Array<[string, string, number, string, string]> = [
    ['Адиабатическая температура сгорания', 'ϑ_а', furnace.adiabaticTempC, '°C', `T_а = ${furnace.adiabaticTempK.toFixed(0)} К`],
    ['Температура газов на выходе из топки', 'ϑ_т″', furnace.furnaceExitTempC, '°C', `Невязка ${furnace.discrepancyPercent.toFixed(2)} °C`],
    ['Степень черноты факела / топки', 'a_ф / a_т', furnace.furnaceEmissivity, '—', `a_ф = ${furnace.flameEmissivity.toFixed(3)}`],
    ['Критерий Больцмана', 'Bo', furnace.boltzmannBo, '—', `M = ${furnace.paramM.toFixed(2)}`],
    ['Тепловосприятие экранов топки', 'Q_л', furnace.radiantHeatQl, `кДж/${calc.fuelUnitDenom}`, 'Лучистый теплообмен'],
    ['Тепловое напряжение объёма топки', 'q_V', furnace.furnaceVolumeHeatLoadKWm3, 'кВт/м³', 'Оценка шлакования'],
  ];
  fRows.forEach((r, idx) => addDataRow(wsFurn, 5 + idx, [r[0], r[1], r[2], r[3], r[4], '', ''], { numFmt: '0.000' }));

  styleSection(wsFurn, 12, 7, 'Раздел 5. Конвективные поверхности нагрева');
  styleHeaderRow(wsFurn, 13, ['Поверхность', 'H, м²', 'ϑ′ → ϑ″, °C', 'w_г, м/с', 'k, Вт/(м²·К)', 'Q_б, кДж', 'Невязка, %']);
  const convList = [...(convective.superheater ? [convective.superheater] : []), convective.bundle1, convective.bundle2];
  convList.forEach((s, idx) => {
    addDataRow(
      wsFurn,
      14 + idx,
      [s.name, s.surfaceAreaM2, `${s.gasTempInC.toFixed(0)} → ${s.gasTempOutC.toFixed(0)}`, s.gasVelocityMs, s.overallHeatCoeffK, s.heatBalanceQbKj, s.discrepancyPercent],
      { numFmt: '0.00' }
    );
  });

  // Таблица точек Q_б и Q_т первого пучка для графика
  const qCurveHeaderRow = 19;
  styleSection(wsFurn, qCurveHeaderRow, 7, 'Графическая проверка баланса I конвективного пучка Q_б(ϑ″) и Q_т(ϑ″)');
  styleHeaderRow(wsFurn, qCurveHeaderRow + 1, ['ϑ″, °C', 'Q_б, кДж', 'Q_т, кДж', 'ΔQ = Q_б - Q_т', '', '', '']);
  const qFirstRow = qCurveHeaderRow + 2;
  convective.bundle1.qCurvePoints.forEach((pt, idx) => {
    const rn = qFirstRow + idx;
    addDataRow(
      wsFurn,
      rn,
      [pt.tempC, pt.QbKj, pt.QtKj, { formula: `B${rn}-C${rn}`, result: pt.QbKj - pt.QtKj }, '', '', ''],
      { numFmt: '0.0' }
    );
  });
  const qLastRow = qFirstRow + Math.max(0, convective.bundle1.qCurvePoints.length - 1);

  // =========================================================================
  // 5. ЛИСТ «Экономайзер_ВТИ»
  // =========================================================================
  const wsEcon = wb.addWorksheet('Экономайзер_ВТИ');
  wsEcon.columns = [{ width: 44 }, { width: 16 }, { width: 18 }, { width: 18 }];
  styleBanner(wsEcon, 4, 'Раздел 6. Расчёт чугунного ребристого экономайзера ВТИ');
  styleHeaderRow(wsEcon, 3, ['Параметр экономайзера ВТИ', 'Символ', 'Значение', 'Ед. изм.']);
  const econRows: Array<[string, string, number | string, string]> = [
    ['Длина ребристой трубы ВТИ', 'L', economizerPipe.lengthMm, 'мм'],
    ['Число труб в ряду / число рядов по высоте', 'n_1 × z_2', `${economizer.pipesPerRowN1} × ${economizer.rowCountZ2}`, 'шт.'],
    ['Общее число труб в пакете', 'N_тр', economizer.pipesPerRowN1 * economizer.rowCountZ2, 'шт.'],
    ['Требуемая поверхность нагрева', 'H_расч', economizer.requiredSurfaceM2, 'м²'],
    ['Установленная поверхность нагрева', 'H_уст', economizer.installedSurfaceM2, 'м²'],
    ['Температура газов на входе / выходе', 'ϑ′_э / ϑ″_э', `${economizer.gasTempInC.toFixed(1)} → ${economizer.gasTempOutC.toFixed(1)}`, '°C'],
    ['Температура воды на входе / выходе', 't′_в / t″_в', `${economizer.waterTempInC.toFixed(1)} → ${economizer.waterTempOutC.toFixed(1)}`, '°C'],
    ['Температура кипения при давлении котла', 't_s', economizer.boilingTempC, '°C'],
    ['Запас до кипения (норма ≥ 20 °C)', 'Δt_кип', economizer.subcoolingMarginC, '°C'],
    ['Скорость газов / скорость воды', 'w_г / w_в', `${economizer.gasVelocityMs.toFixed(2)} / ${economizer.waterVelocityMs.toFixed(2)}`, 'м/с'],
    ['Коэффициент теплопередачи экономайзера', 'k_э', economizer.heatCoeffKE, 'Вт/(м²·К)'],
    ['Тепловая мощность экономайзера', 'Q_э', economizer.QeconomizerKW, 'кВт'],
    ['Полная масса пакета труб', 'M_э', economizer.totalMassKg, 'кг'],
  ];
  econRows.forEach((r, idx) => addDataRow(wsEcon, 4 + idx, r, { numFmt: '0.00' }));

  // =========================================================================
  // 6. ЛИСТ «Аэродинамика_и_ТДМ»
  // =========================================================================
  const wsAero = wb.addWorksheet('Аэродинамика_и_ТДМ');
  wsAero.columns = [{ width: 48 }, { width: 16 }, { width: 18 }, { width: 18 }];
  styleBanner(wsAero, 4, 'Раздел 7. Аэродинамический расчёт тракта и выбор ТДМ');
  styleHeaderRow(wsAero, 3, ['Участок / характеристика', 'Обозначение', 'Значение', 'Ед. изм.']);
  addDataRow(wsAero, 4, ['Сопротивление газоходов котла', 'Δh_к', aerodynamics.boilerGasResistancePa, 'Па'], { numFmt: '0.0' });
  addDataRow(wsAero, 5, ['Сопротивление водяного экономайзера ВТИ', 'Δh_вэ', aerodynamics.economizerResistancePa, 'Па'], { numFmt: '0.0' });
  addDataRow(wsAero, 6, ['Сопротивление боровов (стального и кирпичного)', 'Δh_бор', aerodynamics.steelFlueResistancePa + aerodynamics.brickFlueResistancePa, 'Па'], { numFmt: '0.0' });
  addDataRow(wsAero, 7, ['Сопротивление дымовой трубы', 'Δh_тр', aerodynamics.chimneyResistancePa, 'Па'], { numFmt: '0.0' });
  addDataRow(wsAero, 8, ['Разрежение в верхней части топки', 'Δh_т', aerodynamics.furnaceDraftPa, 'Па'], { numFmt: '0.0' });
  addDataRow(wsAero, 9, ['Самотяга дымовой трубы (со знаком −)', 'Δh_сам', aerodynamics.selfDraftPa, 'Па'], { numFmt: '0.0' });
  addDataRow(
    wsAero,
    10,
    ['Полный расчётный напор дымососа H_д (с запасом 1,2)', 'H_д', { formula: '1.2*(SUM(C4:C8)-C9)', result: aerodynamics.smokeCalcHeadPa }, 'Па'],
    { numFmt: '0.0', bold: true }
  );
  addDataRow(wsAero, 11, ['Высота / диаметр устья дымовой трубы', 'H / D_у', `${aerodynamics.chimneyHeightM} м / ${aerodynamics.chimneyTopDiameterM} м`, '—']);
  addDataRow(wsAero, 12, ['Выбранный дымосос', 'Марка Д', aerodynamics.selectedSmokeModel, `${aerodynamics.smokeMotorPowerKw} кВт`], { bold: true });
  addDataRow(wsAero, 13, ['Сопротивление воздушного тракта', 'Δh_в.т.', aerodynamics.totalAirTractHeadPa, 'Па'], { numFmt: '0.0' });
  addDataRow(wsAero, 14, ['Полный расчётный напор вентилятора H_в', 'H_в', aerodynamics.fanCalcHeadPa, 'Па'], { numFmt: '0.0', bold: true });
  addDataRow(wsAero, 15, ['Выбранный дутьевой вентилятор', 'Марка ДВ', aerodynamics.selectedFanModel, `${aerodynamics.fanMotorPowerKw} кВт`], { bold: true });

  // =========================================================================
  // 7. ЛИСТ «Теплосхема_и_ВПУ» + таблица 29 позиций
  // =========================================================================
  const wsScheme = wb.addWorksheet('Теплосхема_и_ВПУ');
  wsScheme.columns = [{ width: 10 }, { width: 42 }, { width: 22 }, { width: 38 }];
  styleBanner(wsScheme, 4, 'Разделы 8–9. Тепловая схема, оборудование ВПУ и перечень элементов 1–29');
  styleHeaderRow(wsScheme, 3, ['Раздел', 'Наименование параметра / узла', 'Значение', 'Ед. изм. / марка']);
  const scRows: Array<[string, string, number | string, string]> = [
    ['8.1', 'Число котлов (рабочие + резервный)', `${heatScheme.operatingBoilersCount} + 1 = ${heatScheme.totalInstalledBoilersCount}`, 'шт.'],
    ['8.2', 'Суммарная тепловая мощность котельной', heatScheme.totalThermalCapacityMW, `МВт (${heatScheme.totalThermalCapacityGcalH.toFixed(2)} Гкал/ч)`],
    ['8.3', 'Деаэратор атмосферный', heatScheme.selectedDeaeratorModel, `G_пв = ${heatScheme.totalFeedWaterTh.toFixed(1)} т/ч`],
    ['8.4', 'Питательные насосы', heatScheme.selectedFeedPumpModel, `N = ${heatScheme.feedPumpMotorKw.toFixed(1)} кВт`],
    ['8.5', 'Сетевые насосы', heatScheme.networkPumpModel, `G = ${heatScheme.networkPumpFlowM3h.toFixed(1)} м³/ч`],
    ['8.6', 'Подпиточные насосы', heatScheme.makeUpPumpModel, `G = ${heatScheme.makeUpPumpFlowM3h.toFixed(1)} м³/ч`],
    ['9.1', 'Расчётный расход сырой воды на ВПУ', wpu.rawWaterDemandTh, 'т/ч'],
    ['9.2', 'Фильтры I ступени Na1', wpu.stage1Model, `${wpu.stage1FiltersOperating}+1 шт., цикл ${wpu.stage1CycleHours.toFixed(1)} ч`],
    ['9.3', 'Фильтры II ступени Na2', wpu.stage2Model, `${wpu.stage2FiltersCount} шт., цикл ${wpu.stage2CycleHours.toFixed(1)} ч`],
    ['9.4', 'Суточный расход соли на регенерацию', wpu.stage1SaltDailyKg + wpu.stage2SaltDailyKg, 'кг/сут'],
  ];
  scRows.forEach((r, idx) => addDataRow(wsScheme, 4 + idx, r, { numFmt: '0.00' }));

  styleSection(wsScheme, 15, 4, 'Условные обозначения элементов принципиальной тепловой схемы (позиции 1–29)');
  styleHeaderRow(wsScheme, 16, ['Поз.', 'Наименование элемента', 'Категория', 'Назначение']);
  THERMAL_SCHEME_LEGEND_29.forEach((item, idx) => {
    addDataRow(wsScheme, 17 + idx, [item.pos, item.name, 'Тепловая схема', item.details]);
  });

  // =========================================================================
  // 8. ЛИСТ «ТЭП_и_Отчёт»
  // =========================================================================
  const wsTep = wb.addWorksheet('ТЭП_и_Отчёт');
  wsTep.columns = [{ width: 46 }, { width: 16 }, { width: 18 }, { width: 22 }];
  styleBanner(wsTep, 4, 'Раздел 10. Сводные технико-экономические показатели (ТЭП)');
  styleHeaderRow(wsTep, 3, ['Технико-экономический показатель', 'Обозначение', 'Значение', 'Ед. изм.']);
  addDataRow(wsTep, 4, ['Годовое число часов использования максимума', 'T_макс', tep.annualHoursFull, 'ч/год'], { numFmt: '0' });
  addDataRow(wsTep, 5, ['Годовой отпуск тепловой энергии потребителям', 'ΣQ_год^отп', tep.annualHeatDeliveredGJ, 'ГДж/год'], { numFmt: '0' });
  addDataRow(wsTep, 6, ['Годовой расход условного топлива', 'B_у.т.', tep.annualRefFuelTons, 'т у.т./год'], { numFmt: '0.0' });
  addDataRow(wsTep, 7, ['Удельный расход условного топлива', 'b_отп^у', tep.specificRefFuelKgPerGJ, 'кг у.т./ГДж'], { numFmt: '0.00' });
  addDataRow(wsTep, 8, ['Капитальные вложения в котельную', 'К', tep.capitalInvestmentThousandRub, 'тыс. руб.'], { numFmt: '0.0' });
  addDataRow(wsTep, 9, ['Амортизационные отчисления', 'С_ам', tep.annualAmortizationThousandRub, 'тыс. руб./год'], { numFmt: '0.0' });
  addDataRow(wsTep, 10, ['Текущий ремонт и обслуживание', 'С_рем', tep.annualMaintenanceThousandRub, 'тыс. руб./год'], { numFmt: '0.0' });
  addDataRow(wsTep, 11, ['Фонд оплаты труда персонала', 'С_зп', tep.annualPayrollThousandRub, 'тыс. руб./год'], { numFmt: '0.0' });
  addDataRow(wsTep, 12, ['Затраты на топливо', 'С_топ', tep.annualFuelCostThousandRub, 'тыс. руб./год'], { numFmt: '0.0' });
  addDataRow(wsTep, 13, ['Затраты на электроэнергию', 'С_эл', tep.annualElectricityCostThousandRub, 'тыс. руб./год'], { numFmt: '0.0' });
  addDataRow(wsTep, 14, ['Затраты на воду и реагенты', 'С_вод', tep.annualWaterCostThousandRub, 'тыс. руб./год'], { numFmt: '0.0' });
  addDataRow(wsTep, 15, ['Прочие общестанционные расходы', 'С_пр', tep.annualOtherCostThousandRub, 'тыс. руб./год'], { numFmt: '0.0' });
  addDataRow(
    wsTep,
    16,
    ['Суммарные годовые эксплуатационные затраты', 'ΣC_год', { formula: 'SUM(C9:C15)', result: tep.totalAnnualCostThousandRub }, 'тыс. руб./год'],
    { numFmt: '0.0', bold: true }
  );
  addDataRow(
    wsTep,
    17,
    ['Себестоимость отпущенной тепловой энергии', 'a_т', { formula: '(C16*1000)/C5', result: tep.heatCostPerGJ }, 'руб./ГДж'],
    { numFmt: '0.00', bold: true }
  );

  // =========================================================================
  // 9. ЛИСТ «Формулы»
  // =========================================================================
  const wsForm = wb.addWorksheet('Формулы');
  wsForm.columns = [{ width: 8 }, { width: 10 }, { width: 32 }, { width: 34 }, { width: 34 }, { width: 16 }, { width: 14 }];
  styleBanner(wsForm, 7, 'Полный перечень расчётных формул (Разделы 1–10)');
  styleHeaderRow(wsForm, 3, ['Разд.', '№', 'Наименование расчёта', 'Символьная формула', 'Подстановка чисел', 'Результат', 'Ед. изм.']);
  formulas.forEach((f, idx) => {
    addDataRow(wsForm, 4 + idx, [
      f.sectionNumber,
      f.number,
      f.title,
      f.symbolic,
      f.substituted,
      f.result,
      f.unit,
    ]);
  });

  // Записываем промежуточный .xlsx в память и добавляем нативные диаграммы
  const rawXlsxBuf = await wb.xlsx.writeBuffer();
  const charts: ExcelChartSpec[] = [
    {
      title: `H-ϑ диаграмма дымовых газов (шифр ${fuel.code})`,
      xAxisTitle: 'Температура газов ϑ, °C',
      yAxisTitle: `Энтальпия H, кДж/${calc.fuelUnitDenom}`,
      primarySeries: [
        {
          name: 'H(ϑ) при α = 1,0',
          xFormula: `'Объёмы_и_H_theta'!$A$${hFirstDataRow}:$A$${hLastDataRow}`,
          yFormula: `'Объёмы_и_H_theta'!$B$${hFirstDataRow}:$B$${hLastDataRow}`,
          xValues: volumes.hThetaSeries.map((r) => r.tempC),
          yValues: volumes.hThetaSeries.map((r) => r.hAlpha10),
          colorHex: '1D4ED8',
          smooth: true,
        },
        {
          name: 'H(ϑ) при α = 1,2',
          xFormula: `'Объёмы_и_H_theta'!$A$${hFirstDataRow}:$A$${hLastDataRow}`,
          yFormula: `'Объёмы_и_H_theta'!$D$${hFirstDataRow}:$D$${hLastDataRow}`,
          xValues: volumes.hThetaSeries.map((r) => r.tempC),
          yValues: volumes.hThetaSeries.map((r) => r.hAlpha12),
          colorHex: '059669',
          smooth: true,
        },
        {
          name: 'H(ϑ) при α = 1,6',
          xFormula: `'Объёмы_и_H_theta'!$A$${hFirstDataRow}:$A$${hLastDataRow}`,
          yFormula: `'Объёмы_и_H_theta'!$F$${hFirstDataRow}:$F$${hLastDataRow}`,
          xValues: volumes.hThetaSeries.map((r) => r.tempC),
          yValues: volumes.hThetaSeries.map((r) => r.hAlpha16),
          colorHex: 'DC2626',
          smooth: true,
        },
      ],
      fromCol: 9,
      fromRow: 3,
      toCol: 17,
      toRow: 20,
    },
  ];

  if (convective.bundle1.qCurvePoints.length > 0) {
    charts.push({
      title: 'Графическое решение I конвективного пучка Q_б(ϑ″) и Q_т(ϑ″)',
      xAxisTitle: 'Температура газов на выходе ϑ″, °C',
      yAxisTitle: `Тепловосприятие Q, кДж/${calc.fuelUnitDenom}`,
      primarySeries: [
        {
          name: 'Балансовое тепло Q_б(ϑ″)',
          xFormula: `'Топка_и_пучки'!$A$${qFirstRow}:$A$${qLastRow}`,
          yFormula: `'Топка_и_пучки'!$B$${qFirstRow}:$B$${qLastRow}`,
          xValues: convective.bundle1.qCurvePoints.map((p) => p.tempC),
          yValues: convective.bundle1.qCurvePoints.map((p) => p.QbKj),
          colorHex: '2563EB',
          smooth: true,
        },
        {
          name: 'Теплопередача Q_т(ϑ″)',
          xFormula: `'Топка_и_пучки'!$A$${qFirstRow}:$A$${qLastRow}`,
          yFormula: `'Топка_и_пучки'!$C$${qFirstRow}:$C$${qLastRow}`,
          xValues: convective.bundle1.qCurvePoints.map((p) => p.tempC),
          yValues: convective.bundle1.qCurvePoints.map((p) => p.QtKj),
          colorHex: 'EA580C',
          dash: 'dash',
          smooth: true,
        },
      ],
      fromCol: 9,
      fromRow: 21,
      toCol: 17,
      toRow: 38,
    });
  }

  const withCharts = await injectChartsIntoXlsx(rawXlsxBuf, 'Объёмы_и_H_theta', charts);

  // Преобразуем пакет в формат .xlsm (Macro-Enabled OOXML Workbook)
  const zip = await JSZip.loadAsync(withCharts);
  const contentTypesXml = await zip.file('[Content_Types].xml')?.async('string');
  if (contentTypesXml) {
    const patchedTypes = contentTypesXml.replace(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml',
      'application/vnd.ms-excel.sheet.macroEnabled.main+xml'
    );
    zip.file('[Content_Types].xml', patchedTypes);
  }

  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

export async function exportTguCourseworkToXlsm(
  calc: TguCourseworkCalculation
): Promise<void> {
  const bytes = await buildTguCourseworkXlsmBuffer(calc);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], {
    type: 'application/vnd.ms-excel.sheet.macroEnabled.12',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const safeBoiler = calc.boiler.id.replace(/[^\wа-яА-ЯёЁ-]+/g, '_');
  link.href = url;
  link.download = `Расчёт_ТГУ_БНТУ_${safeBoiler}_вариант_${calc.fuel.code}.xlsm`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
