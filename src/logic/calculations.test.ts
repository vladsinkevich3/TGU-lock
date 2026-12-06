/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Модульные тесты чистого математического расчета, линейной интерполяции E(t),
 * выбираемой пароизоляции, методики окон Шибеко (табл. 6.1–6.4) и 14-листной книги Excel (.xlsx).
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import {
  calculateCoursework,
  calculateSurfaceHeatAssimilation,
  calculateShibekoMinSurfaceTemp,
  selectDesignWinterTemp,
} from './calculations';
import { DEFAULT_CIPHER, PDF_REFERENCE_CIPHER, parseTaskCipher } from './decodeCipher';
import { CITIES_DATA } from '../data/climate';
import { BUILDING_TYPES } from '../data/buildingTypes';
import { MATERIALS, MATERIAL_CATEGORY_ORDER } from '../data/materials';
import { WALL_CONSTRUCTIONS } from '../data/constructions';
import { getSaturatedVaporPressure, getWindPressureHeightCoeff } from '../data/normative';
import { calculateVaporBarrierRp } from '../data/vaporBarriers';
import { buildCourseworkWorkbook, buildCourseworkXlsxBuffer } from '../export/excelExport';
import { buildCourseworkDocxBuffer } from '../export/wordExport';
import { verifyExcelPassword, verifyWordPassword } from './excelPassword';
import {
  generateWallDrawingSvg,
  generateRoofDrawingSvg,
  generateBasementSlabDrawingSvg,
  generateBasementPlanZonesSvg,
  generateWindowDrawingSvg,
  generateBuildingAirflowDrawingSvg,
  generateMoistureRegimeGraphSvg,
} from '../utils/shibekoDrawings';
import { PRESET_PROJECTS } from '../db/projectsDb';
import {
  buildAutoCadCoordinates,
  extractSurfaceProfilePoints,
  DEFAULT_PTP_AUTOCAD_SETTINGS,
} from './autocadExport';

test('Парсер шифра корректно извлекает компоненты из строки', () => {
  const cipherStr = 'Жилое – Г27 – 12 – С11 – П3 – ПТП10 – У11 – О5';
  const parsed = parseTaskCipher(cipherStr);

  assert.equal(parsed.buildingType, 'Жилое');
  assert.equal(parsed.cityCode, 'Г27');
  assert.equal(parsed.floorsCount, 12);
  assert.equal(parsed.wallCode, 'С11');
  assert.equal(parsed.roofCode, 'П3');
  assert.equal(parsed.basementCode, 'ПТП10');
  assert.equal(parsed.insulationCode, 'У11');
  assert.equal(parsed.windowCode, 'О5');
});

test('Точная линейная интерполяция E(t) по Приложению Е (шаг 0.1°C, без округления t)', () => {
  // Опорные точки Приложения Е (Шибеко стр. 97-99)
  assert.equal(getSaturatedVaporPressure(0), 611.2);
  assert.equal(getSaturatedVaporPressure(-1), 562.7);
  assert.equal(getSaturatedVaporPressure(17.6), 2012.9);
  assert.equal(getSaturatedVaporPressure(17.7), 2025.7);
  assert.equal(getSaturatedVaporPressure(-0.2), 601.2);
  assert.equal(getSaturatedVaporPressure(-0.3), 596.2);

  // Точная линейная интерполяция между узлами 0.1°C:
  // E(17.69) = 2012.9 + 0.9 * (2025.7 - 2012.9) = 2024.42 -> 2024.4 (НЕ округление к 17.7 -> 2025.7!)
  assert.equal(getSaturatedVaporPressure(17.69), 2024.4);
  assert.notEqual(getSaturatedVaporPressure(17.69), getSaturatedVaporPressure(17.7));

  // E(-0.24) = 596.2 + 0.6 * (601.2 - 596.2) = 599.2 (НЕ округление к -0.2 -> 601.2!)
  assert.equal(getSaturatedVaporPressure(-0.24), 599.2);
  assert.notEqual(getSaturatedVaporPressure(-0.24), getSaturatedVaporPressure(-0.2));

  // Строгая монотонность на шаге 0.1°C
  for (let i = -250; i < 250; i++) {
    const t0 = +(i / 10).toFixed(1);
    const t1 = +((i + 1) / 10).toFixed(1);
    assert.ok(
      getSaturatedVaporPressure(t0) < getSaturatedVaporPressure(t1),
      `E(${t0}) должно быть меньше E(${t1})`
    );
  }
});

test('Расчет эталонного варианта (Гродно, С11-П3-ПТП10-У11-О5) без раздела дверей', () => {
  const result = calculateCoursework(DEFAULT_CIPHER);

  // 1. Климат
  assert.equal(result.climate.id, 'Г27');
  assert.equal(result.climate.t_coldest_5days_092, -22);
  assert.equal(result.climate.wind_speed_winter, 5.7);

  // 2. Внутренний климат (линейная интерполяция по полному Приложению Е Шибеко: e_v=1135.37 Па -> t_р = 8.83°C)
  assert.equal(result.internalConditions.t_v, 18);
  assert.equal(result.internalConditions.dew_point, 8.83);

  // 3. Стена С11
  assert.equal(result.wall.construction.id, 'С11');
  assert.equal(result.wall.construction.increasingFactor_n, 1.84);
  assert.equal(result.wall.R_required, 5.89);
  assert.equal(result.wall.delta_insulation_adopted, 0.23);
  assert.ok(result.wall.R_total >= 5.89);
  assert.ok(result.wall.thermalInertia_D > 7);
  assert.equal(result.wall.design_t_out, -22);
  assert.ok(result.wall.tau_v_min > result.wall.dew_point);
  assert.equal(result.wall.isCompliant, true);

  // 4. Покрытие П3 (пароизоляция НЕ добавляется автоматически — пользователь вводит её сам)
  assert.equal(result.roof.hollowCore.R_slab, 0.175);
  assert.equal(result.roof.R_required, 6.6);
  assert.equal(result.roof.delta_insulation_adopted, 0.27);
  assert.ok(result.roof.R_total >= 6.6);
  assert.equal(result.roof.vaporBarrierAdded, false);
  assert.equal(result.roof.moistureCondensationRisk, true);
  const roofWithManualVb = calculateCoursework({
    ...DEFAULT_CIPHER,
    overrides: {
      roofVaporBarrier: {
        materialId: 'custom',
        thicknessMm: 0.2,
        placement: 'before_insulation',
        custom: {
          name: 'Своя пароизоляция',
          thicknessMm: 0.2,
          inputMode: 'rp',
          R_p: 25,
          mu: 0.000008,
          lambda: 0.17,
          s: 3.5,
          density: 920,
        },
      },
    },
  });
  assert.equal(roofWithManualVb.roof.vaporBarrierAdded, true);
  assert.equal(roofWithManualVb.roof.moistureCondensationRisk, false);
  assert.equal(roofWithManualVb.roof.isCompliant, true);

  // 5. Подполье ПТП10
  assert.equal(result.basement.delta_insulation_adopted, 0);
  assert.equal(result.basement.alpha_n, 17.0);
  assert.equal(result.basement.alpha_v_plinth, 17.0);
  assert.equal(result.basement.alpha_n_plinth, 23.0);
  assert.equal(result.basement.R_required, 0.75);
  assert.ok(result.basement.R_ptp >= 0.75);
  assert.ok(result.basement.delta_t_floor <= 2.0);
  assert.ok(result.basement.tau_v_basement_wall > result.basement.dew_point_basement);
  assert.ok(result.basement.tau_v_plinth_below > result.basement.dew_point_basement);
  assert.equal(result.basement.isCompliant, true);

  // 6. Окна О5 (методика Шибеко)
  assert.equal(result.window.windowDef.id, 'О5');
  assert.equal(result.window.R_actual, 1.35);
  assert.ok(result.window.R_actual >= 1.0);
  assert.equal(result.window.isCompliant, true);
  assert.equal(result.window.floors.length, 12);
  assert.ok(result.window.zones.length >= 10);

  // Раздел дверей удален
  assert.equal('door' in result, false);

  // Общее соответствие
  assert.equal(result.summary.totalCompliance, true);
});

test('Выбираемая пароизоляция (материал + толщина) корректно работает и для стены, и для покрытия', () => {
  // Пропорциональный пересчет R_p по толщине
  assert.equal(calculateVaporBarrierRp('pe_film_1', 0.16), 7.3);
  assert.equal(calculateVaporBarrierRp('pe_film_1', 0.32), 14.6);
  assert.equal(calculateVaporBarrierRp('ruberoid', 3.0), 2.2);
  assert.equal(calculateVaporBarrierRp('none', 5.0), 0);

  // Без пароизоляции в стене vs с ПЭ пленкой 0.32 мм в стене
  const base = calculateCoursework(PDF_REFERENCE_CIPHER);
  assert.equal(base.wall.vaporBarrier, null);

  const withWallVb = calculateCoursework({
    ...PDF_REFERENCE_CIPHER,
    overrides: {
      ...PDF_REFERENCE_CIPHER.overrides,
      wallVaporBarrier: { materialId: 'pe_film_1', thicknessMm: 0.32 },
    },
  });
  assert.ok(withWallVb.wall.vaporBarrier);
  assert.equal(withWallVb.wall.vaporBarrier.R_p, 14.6);
  assert.equal(withWallVb.wall.vaporBarrier.thicknessMm, 0.32);
  assert.ok(withWallVb.wall.total_R_p > base.wall.total_R_p + 14.0);
  assert.ok(withWallVb.wall.layers.some((l) => l.name.includes('Пароизоляция')));

  // Ручная пароизоляция в покрытии (Рубероид 3.0 мм -> Rп = 2.2)
  const withRoofVb = calculateCoursework({
    ...PDF_REFERENCE_CIPHER,
    overrides: {
      ...PDF_REFERENCE_CIPHER.overrides,
      roofVaporBarrier: { materialId: 'ruberoid', thicknessMm: 3.0 },
    },
  });
  assert.ok(withRoofVb.roof.vaporBarrier);
  assert.equal(withRoofVb.roof.vaporBarrier.R_p, 2.2);
  assert.equal(withRoofVb.roof.vaporBarrier.isAuto, false);
  assert.equal(withRoofVb.roof.vaporBarrierAdded, true);
  assert.ok(withRoofVb.roof.total_R_p > base.roof.total_R_p + 2.0);
});

test('Методика расчета окон по А. С. Шибеко (табл. 6.1–6.4, H=3.7+3N, интерполяция k_i по Прил. М)', () => {
  const res = calculateCoursework(PDF_REFERENCE_CIPHER);
  const win = res.window;

  // Высота здания: 1.0 + 3.0 * 9 + 2.7 = 30.7 м
  assert.equal(win.H_building, 30.7);
  assert.equal(win.terrainType, 'B');
  assert.equal(win.G_norm, 10.0);
  // По умолчанию c_п вычисляется по H/d (СН 2.01.05-2019), а в классическом режиме Шибеко Δc = 1.4
  assert.ok(win.delta_c > 1.3 && win.delta_c < 1.5);
  const winClassic = calculateCoursework({
    ...PDF_REFERENCE_CIPHER,
    overrides: {
      ...PDF_REFERENCE_CIPHER.overrides,
      windowOverride: { autoAerodynamicByHd: false, c_p: -0.6 },
    },
  }).window;
  assert.equal(winClassic.delta_c, 1.4);

  // Таблица 6.2: сумма площадей зон совпадает с общей площадью окна О18 (2.2925 м²)
  const zoneSumArea = +win.zones.reduce((acc, z) => acc + z.area_m2, 0).toFixed(4);
  assert.equal(zoneSumArea, win.area_total);
  assert.equal(win.area_total, 2.2925);

  // Точная линейная интерполяция k_i для 9 этажей (h_i = 2.5, 5.5, 8.5, 11.5, 14.5, 17.5, 20.5, 23.5, 26.5) Тип B
  const expectedK = [0.5, 0.515, 0.605, 0.68, 0.74, 0.8, 0.856, 0.894, 0.931];
  const actualK = win.floors.map((f) => f.k_i);
  assert.deepEqual(actualK, expectedK);
  assert.equal(getWindPressureHeightCoeff(5.5, 'B'), 0.515);
  assert.equal(getWindPressureHeightCoeff(26.5, 'B'), 0.931);

  // Таблица 6.4: проверка расщепления пограничного класса на 1 этаже (R_v_req .. 1.2*R_v_req)
  const floor1 = win.floors[0];
  assert.ok(floor1.R_v_max > floor1.R_v_required);
  assert.ok(floor1.windowClassRangeText.length >= 1);
});

test('Парсер шифра распознает названия городов (Минск, Брест, Гродно) и номера городов', () => {
  const p1 = parseTaskCipher('Жилое – Минск – 9 – С1 – П1 – ПТП1 – У1 – О1');
  assert.equal(p1.cityCode, 'Г69');

  const p2 = parseTaskCipher('Жилое – Брест – 5 – С5 – П2 – ПТП5 – У5 – О3');
  assert.equal(p2.cityCode, 'Г12');

  const p3 = parseTaskCipher('Жилое – Гродно – 12 – С11 – П3 – ПТП10 – У11 – О5');
  assert.equal(p3.cityCode, 'Г27');

  const p4 = parseTaskCipher('Жилое – 27 – 12 – С11 – П3 – ПТП10 – У11 – О5');
  assert.equal(p4.cityCode, 'Г27');

  const p5 = parseTaskCipher('Жилое – Г-69 – 9 – С1 – П1 – ПТП1 – У1 – О1');
  assert.equal(p5.cityCode, 'Г69');
});

test('Расчет содержит худшее сечение и контрольную точку в середине утеплителя', () => {
  const result = calculateCoursework(DEFAULT_CIPHER);

  assert.equal(result.roof.hollowCore.R_rib_worst, 0.127);
  assert.equal(result.roof.worstSection.type, 'worst');
  assert.equal(result.roof.voidSection.type, 'void');
  assert.ok(result.roof.worstSection.R_slab_section < result.roof.voidSection.R_slab_section);
  assert.ok(result.roof.worstSection.tau_v_steady <= result.roof.voidSection.tau_v_steady);
  assert.ok(result.roof.worstSection.tau_v_winter <= result.roof.worstSection.tau_v_steady);
  assert.ok(result.roof.voidSection.tau_v_winter <= result.roof.voidSection.tau_v_steady);

  const wallMidpoint = result.wall.crossSectionProfile.find((p) => p.isInsulationMidpoint);
  assert.ok(wallMidpoint);
  assert.equal(wallMidpoint.coord_x_mm, Math.round(10 + 380 + 230 / 2));

  const roofMidpoint = result.roof.crossSectionProfile.find((p) => p.isInsulationMidpoint);
  assert.ok(roofMidpoint);

  const basementMidpoint = result.basement.crossSectionProfile.find((p) => p.isInsulationMidpoint);
  assert.ok(basementMidpoint);
});

test('Поддержка всех 9 типов зданий (СП 2.04.01-2020 табл. 5.1/6.5) и условий эксплуатации А/Б', () => {
  assert.equal(Object.keys(BUILDING_TYPES).length, 9);
  assert.ok(BUILDING_TYPES['school'], 'Должен присутствовать тип здания school (Школа / Поликлиника)');
  assert.equal(BUILDING_TYPES['residential'].delta_t_norm_wall, 6.0);
  assert.equal(BUILDING_TYPES['residential'].delta_t_norm_roof, 4.0);
  assert.equal(BUILDING_TYPES['residential'].delta_t_norm_floor, 2.0);
  assert.equal(BUILDING_TYPES['kindergarten'].default_t_v, 21);
  assert.equal(BUILDING_TYPES['hospital'].default_t_v, 21);
  assert.equal(Object.keys(CITIES_DATA).length, 129);
  assert.equal(CITIES_DATA['Г118']?.name, 'Новополоцк');
  assert.equal(CITIES_DATA['Г28']?.name, 'Дзержинск');

  const resAdmin = calculateCoursework(PDF_REFERENCE_CIPHER);
  assert.equal(resAdmin.internalConditions.humidityRegime, 'dry');
  assert.equal(resAdmin.internalConditions.exploitationConditions, 'А');
  assert.equal(resAdmin.wall.R_required, 5.89);
  assert.equal(resAdmin.wall.delta_insulation_adopted, 0.15);
  assert.equal(resAdmin.roof.delta_insulation_adopted, 0.19);
  assert.equal(resAdmin.roof.vaporBarrierAdded, false);
  assert.equal(resAdmin.summary.totalCompliance, true);

  // Принудительный режим Б при сухом помещении
  const resOverrideB = calculateCoursework({
    ...DEFAULT_CIPHER,
    overrides: { t_indoor: 20, phi_indoor: 30, operatingConditionMode: 'B' },
  });
  assert.equal(resOverrideB.internalConditions.exploitationConditions, 'Б');
});

test('Генератор автономной книги Excel (.xlsx) создает 16 листов без листов сравнения, с живыми формулами без TEXT(), нативными графиками Шибеко и AutoCAD_Графики', async () => {
  const calc = calculateCoursework(PDF_REFERENCE_CIPHER);
  const wb = await buildCourseworkWorkbook(calc);

  // 1. Проверяем количество и точные имена всех 16 листов (без Стены_Все_Схемы и Покрытия_Все_Схемы)
  const expectedSheets = [
    'Ввод_и_Итоги',
    'В_отчет',
    'Формулы_расчета',
    'Стена_Расчет',
    'Покрытие_Расчет',
    'Подполье_ПТП',
    'Окна_Расчет',
    'Графики_Шибеко',
    'AutoCAD_Графики',
    'Справ_Города',
    'Справ_ТипыЗданий',
    'Справ_Утеплители',
    'Справ_Материалы',
    'Справ_Пароизоляция',
    'Справ_Конструкции',
    'Справ_Таблица_Е1',
  ];
  const actualNames = wb.worksheets.map((w) => w.name);
  assert.deepEqual(actualNames, expectedSheets);
  assert.equal(wb.getWorksheet('Стены_Все_Схемы'), undefined);
  assert.equal(wb.getWorksheet('Покрытия_Все_Схемы'), undefined);

  // 2. Сериализуем через buildCourseworkXlsxBuffer (включая внедрение 4 нативных графиков Шибеко)
  const buffer = await buildCourseworkXlsxBuffer(calc);
  assert.ok(buffer.byteLength > 30000, `Размер .xlsx буфера должен быть > 30 КБ, получено ${buffer.byteLength}`);

  const reloaded = new ExcelJS.Workbook();
  await reloaded.xlsx.load(Buffer.from(buffer) as unknown as ExcelJS.Buffer);
  assert.equal(reloaded.worksheets.length, expectedSheets.length);

  // 3. Проверяем справочники: 129 городов, 9 типов зданий, 16 пароизоляций + 3 пользовательских слота, 531 точка E(t)
  assert.equal(reloaded.getWorksheet('Справ_Города')!.rowCount, 130);
  assert.equal(reloaded.getWorksheet('Справ_ТипыЗданий')!.rowCount, 10);
  assert.equal(reloaded.getWorksheet('Справ_Пароизоляция')!.rowCount, 20);
  assert.equal(reloaded.getWorksheet('Справ_Таблица_Е1')!.rowCount, 532); // 1 заголовок + 531 строка

  // 4. Проверяем Data Validation (выпадающие списки) на Ввод_и_Итоги (включая C24 — режим выбора t_н)
  const inputWs = reloaded.getWorksheet('Ввод_и_Итоги')!;
  for (const addr of ['C5', 'C6', 'C8', 'C9', 'C10', 'C11', 'C12', 'C13', 'C14', 'C17', 'C19', 'C24']) {
    assert.equal(
      inputWs.getCell(addr).dataValidation?.type,
      'list',
      `Ячейка Ввод_и_Итоги!${addr} должна иметь выпадающий список`
    );
  }
  assert.equal(
    reloaded.getWorksheet('Справ_Материалы')!.rowCount,
    Object.keys(MATERIALS).length + 1,
    'Справ_Материалы должен содержать все материалы СП 2.04.01-2020'
  );

  // 5. Проверяем, что на листе Стена_Расчет нет коэффициента неравномерности m (формула C20 без H17/H18)
  const wallWs = reloaded.getWorksheet('Стена_Расчет')!;
  const wallTauFormula = (wallWs.getCell('C20').value as { formula?: string })?.formula || '';
  assert.ok(!wallTauFormula.includes('H17'), `Формула τв стены не должна содержать коэффициент m: ${wallTauFormula}`);
  assert.ok(wallTauFormula.includes('C18') && wallTauFormula.includes("'Ввод_и_Итоги'!$C$34"));

  // 6. Проверяем формулы линейной интерполяции E(t), AutoCAD SUBSTITUTE, отсутствие TEXT() и ошибок
  let totalFormulas = 0;
  let interpolationFormulaCount = 0;
  let autocadSubstituteCount = 0;
  for (const ws of reloaded.worksheets) {
    ws.eachRow((row) => {
      row.eachCell((cell) => {
        const val = cell.value as { formula?: string } | null;
        if (val && typeof val === 'object' && typeof val.formula === 'string') {
          totalFormulas++;
          assert.ok(!val.formula.startsWith('='), `Лист ${ws.name} ${cell.address}: лишний знак '='`);
          assert.ok(!val.formula.includes('#REF!'), `Лист ${ws.name} ${cell.address}: битая ссылка #REF!`);
          assert.ok(!val.formula.includes('#VALUE!'), `Лист ${ws.name} ${cell.address}: ошибка #VALUE!`);
          assert.ok(!val.formula.includes('#NAME?'), `Лист ${ws.name} ${cell.address}: ошибка #NAME?`);
          assert.ok(!val.formula.includes('TEXT('), `Лист ${ws.name} ${cell.address}: локалезависимая функция TEXT() вызывает #ЗНАЧ!: ${val.formula}`);
          assert.ok(!val.formula.includes('XLOOKUP'), `Лист ${ws.name} ${cell.address}: несовместимая XLOOKUP`);
          assert.ok(!val.formula.includes('Окна_и_Двери'), `Лист ${ws.name} ${cell.address}: устаревшая ссылка на двери`);
          if (val.formula.includes("MATCH(") && val.formula.includes("'Справ_Таблица_Е1'!$A$2:$A$532,1)")) {
            interpolationFormulaCount++;
          }
          if (ws.name === 'AutoCAD_Графики' && val.formula.includes('SUBSTITUTE(ROUND(')) {
            autocadSubstituteCount++;
          }
        }
      });
    });
  }
  assert.ok(totalFormulas > 500, `Ожидалось > 500 живых формул, найдено ${totalFormulas}`);
  assert.ok(
    interpolationFormulaCount >= 20,
    `Ожидалось >= 20 формул линейной интерполяции E(t), найдено ${interpolationFormulaCount}`
  );
  assert.ok(
    autocadSubstituteCount >= 60,
    `Ожидалось >= 60 формул AutoCAD SUBSTITUTE(ROUND(...)), найдено ${autocadSubstituteCount}`
  );

  // 7. Проверяем наличие 4 нативных графиков Шибеко в OOXML архиве (.xlsx)
  const zip = await JSZip.loadAsync(buffer);
  assert.ok(zip.file('xl/drawings/drawing1.xml'), 'Отсутствует xl/drawings/drawing1.xml');
  assert.ok(zip.file('xl/drawings/_rels/drawing1.xml.rels'), 'Отсутствует xl/drawings/_rels/drawing1.xml.rels');
  for (let i = 1; i <= 4; i++) {
    const chartFile = zip.file(`xl/charts/chart${i}.xml`);
    assert.ok(chartFile, `Отсутствует нативный график xl/charts/chart${i}.xml`);
    const chartXml = await chartFile.async('string');
    assert.ok(chartXml.includes('<c:scatterChart>'), `chart${i}.xml должен содержать scatterChart`);
    assert.ok(chartXml.includes("'Графики_Шибеко'!"), `chart${i}.xml должен ссылаться на лист Графики_Шибеко`);
  }
  const contentTypes = await zip.file('[Content_Types].xml')!.async('string');
  assert.ok(contentTypes.includes('/xl/drawings/drawing1.xml'));
  assert.ok(contentTypes.includes('/xl/charts/chart1.xml'));
  assert.ok(contentTypes.includes('/xl/charts/chart4.xml'));
});

test('Точные табличные значения Приложения Е (Шибеко 2018, стр. 97–99) без формульной погрешности', () => {
  assert.equal(getSaturatedVaporPressure(15.5), 1761.1);
  assert.equal(getSaturatedVaporPressure(17.5), 2000.2);
  assert.equal(getSaturatedVaporPressure(18.0), 2064.3);
  assert.equal(getSaturatedVaporPressure(7.6), 1044.0);
  assert.equal(getSaturatedVaporPressure(-0.4), 591.3);
  // Интерполяция между 17.1 (1950.2) и 17.2 (1962.7): 1950.2 + 0.9 * 12.5 = 1961.45 -> 1961.5
  assert.equal(getSaturatedVaporPressure(17.19), 1961.5);
});

test('Стационарный расчет температуры внутренней поверхности τв без коэффициента неравномерности m', () => {
  // Эталонный пример из отчета пользователя (С13, Административное, Гродно):
  // Стационарная температура без m: τв = 18 - (18 - (-22)) / (5.975 * 8.7) = 17.23 °C
  const pdfCalc = calculateCoursework(PDF_REFERENCE_CIPHER);
  assert.equal(pdfCalc.wall.heatingIrregularity_m, 0);
  assert.equal(pdfCalc.wall.tau_v_steady, 17.23);
  assert.equal(pdfCalc.wall.tau_v_min, 17.23);

  // Покрытие П9 в Верхнедвинске (D_пуст = 3.05 -> t_н = t_х.с(0.92) = -26°C по табл. 6.3 и стр. 18 PDF):
  // τв по пустоте = 17.26 °C, по ребру (худшему сечению) = 17.25 °C (строго холоднее пустоты!)
  assert.equal(pdfCalc.roof.thermalInertia_D, 3.05);
  assert.equal(pdfCalc.roof.design_t_out, -26);
  assert.equal(pdfCalc.roof.voidSection.tau_v_steady, 17.26);
  assert.equal(pdfCalc.roof.worstSection.tau_v_steady, 17.25);
  assert.ok(pdfCalc.roof.worstSection.tau_v_steady <= pdfCalc.roof.voidSection.tau_v_steady);

  // Отдельный хелпер с явным m=0.1 сохраняет корректную математику формулы 5.1 при вызове напрямую
  const yInfo = calculateSurfaceHeatAssimilation([
    { R_exact: 1.93 / 19.7, s: 19.7, D_exact: 1.93 },
  ]);
  assert.equal(yInfo.caseUsed, 'a');
  assert.equal(yInfo.Y_v, 19.7);
  const shibekoTemp = calculateShibekoMinSurfaceTemp(18, -30, 3.34, 8.7, yInfo.Y_v, 0.1);
  assert.equal(shibekoTemp.tau_v_min, 16.28);
});

test('Точный расчет парциальных давлений e(x) по слоям с учетом R_п.возд = 0 (СП 2.04.01-2020 п. 10.5)', () => {
  const pdfCalc = calculateCoursework({
    ...PDF_REFERENCE_CIPHER,
    overrides: {
      ...PDF_REFERENCE_CIPHER.overrides,
      hollowCoreSlab: {
        ...PDF_REFERENCE_CIPHER.overrides?.hollowCoreSlab,
        airGapMuMode: 'sp_zero',
      },
    },
  });
  // e_в = 0.50 * 2064.3 = 1032.15 Па
  assert.equal(pdfCalc.internalConditions.E_v, 2064.3);
  assert.equal(pdfCalc.internalConditions.e_v, 1032.15);

  // Точки по пустоте покрытия П9 (от внутренней до наружной поверхности, 8 точек)
  const roofVoidSurface = extractSurfaceProfilePoints(pdfCalc.roof.voidSection.crossSectionProfile);
  assert.equal(roofVoidSurface.length, 8);
  const actualPartials = roofVoidSurface.map((p) => p.e);
  // Через замкнутую воздушную прослойку пустотной плиты (между инд. 2 и 3) R_п.возд = 0 => падение e = 0
  assert.equal(
    actualPartials[2],
    actualPartials[3],
    'По СП 2.04.01-2020 п. 10.5 сопротивление паропроницанию воздушной прослойки равно 0 (e не падает)'
  );
  for (let i = 1; i < actualPartials.length; i++) {
    assert.ok(
      actualPartials[i] <= actualPartials[i - 1],
      `Точка ${i + 1}: парциальное давление e(x) должно не возрастать (${actualPartials[i]} <= ${actualPartials[i - 1]})`
    );
  }
  assert.ok(actualPartials[0] < pdfCalc.internalConditions.e_v);
  assert.ok(actualPartials[actualPartials.length - 1] > 490 && actualPartials[actualPartials.length - 1] < 495);

  // Внутренний и наружный воздух присутствуют в полном профиле стены и покрытия
  const wallFull = pdfCalc.wall.crossSectionProfile;
  assert.equal(wallFull[0].temp_winter, pdfCalc.internalConditions.t_v);
  assert.equal(wallFull[0].E_sat, pdfCalc.internalConditions.E_v);
  assert.equal(wallFull[0].e_partial, pdfCalc.internalConditions.e_v);
  assert.equal(wallFull[wallFull.length - 1].temp_winter, pdfCalc.wall.design_t_out);
  assert.equal(wallFull[wallFull.length - 1].temp_heating, pdfCalc.climate.t_heating_period);

  // В стене С13 также сохраняется точность до сотых и монотонное убывание e(x)
  const wallSurface = extractSurfaceProfilePoints(pdfCalc.wall.crossSectionProfile);
  assert.ok(wallSurface.length >= 6);
  for (let i = 1; i < wallSurface.length; i++) {
    assert.ok(wallSurface[i].e <= wallSurface[i - 1].e, 'Парциальное давление e(x) должно убывать к наружной поверхности');
  }
});

test('Калькулятор координат AutoCAD (ПОЛИЛИНИЯ и МАССИВПРЯМОУГ) совпадает с проверочными значениями методики', () => {
  // Проверочный пример из гр в авт.pdf (Покрытие П9, H=500, t:-2..19, E:300..2200)
  const pdfPoints = [
    { index: 1, planeName: 'Внутренняя поверхность', xMm: 0, t: 17.69, E: 2025.7, e: 1031.71 },
    { index: 8, planeName: 'Наружная поверхность', xMm: 470, t: -0.28, E: 596.2, e: 491.01 },
  ];
  const ac = buildAutoCadCoordinates(pdfPoints, {
    frameHeightMm: 500,
    tMin: -2,
    tMax: 19,
    eMin: 300,
    eMax: 2200,
  });

  assert.equal(ac.frameWidthMm, 470);
  assert.equal(ac.rows[0].coordT, '0,468.81');
  assert.equal(ac.rows[0].coordE, '0,454.13');
  assert.equal(ac.rows[0].coord_e, '0,192.56');
  assert.equal(ac.rows[1].coordT, '470,40.95');
  assert.equal(ac.rows[1].coordE, '470,77.95');
  assert.equal(ac.rows[1].coord_e, '470,50.27');

  // Шаг засечек МАССИВПРЯМОУГ: 500 / 21 = 23.81 мм (22 строки), 500 / 19 = 26.32 мм (20 строк)
  assert.equal(ac.tTickSpacingMm, 23.81);
  assert.equal(ac.tTickCount, 22);
  assert.equal(ac.eTickSpacingMm, 26.32);
  assert.equal(ac.eTickCount, 20);

  // Пресет H = 210 мм (1 см = 1°C, 1 см = 100 Па)
  const compact = buildAutoCadCoordinates(pdfPoints, {
    frameHeightMm: 210,
    tMin: -2,
    tMax: 19,
    eMin: 300,
    eMax: 2400,
  });
  assert.equal(compact.tTickSpacingMm, 10);
  assert.equal(compact.eTickSpacingMm, 10);
});

test('Проверка соответствия требуемому Rт по последним нормам (СН 2.04.02-2020 табл. 7.1) и генерация предупреждений', () => {
  // 1. Для исправных вариантов предупреждений быть не должно
  const okPdf = calculateCoursework(PDF_REFERENCE_CIPHER);
  assert.equal(okPdf.normativeChecks.length, 4);
  assert.equal(okPdf.normativeWarnings.length, 0);
  assert.equal(okPdf.summary.totalCompliance, true);

  // 2. Заниженная толщина утеплителя стены, покрытия, ПТП и слабое окно О35 вызывают 4 предупреждения
  const failing = calculateCoursework({
    ...PDF_REFERENCE_CIPHER,
    windowCode: 'О35', // R_actual = 0.95 < 1.00 для административного здания
    overrides: {
      ...PDF_REFERENCE_CIPHER.overrides,
      wallInsulationThickness: 0.08,
      roofInsulationThickness: 0.08,
      basementInsulationThickness: 0.0,
    },
  });
  assert.equal(failing.summary.totalCompliance, false);
  assert.equal(failing.wall.isRCompliant, false);
  assert.equal(failing.roof.isRCompliant, false);
  assert.equal(failing.basement.isRCompliant, false);
  assert.equal(failing.window.isCompliant, false);
  assert.equal(failing.normativeWarnings.length, 4);
  for (const warn of failing.normativeWarnings) {
    assert.equal(warn.isRCompliant, false);
    assert.ok(warn.deficit > 0, `Ожидался положительный дефицит Rт для ${warn.id}`);
    assert.ok(warn.warningMessage && warn.warningMessage.length > 10);
    assert.ok(warn.recommendation && warn.recommendation.length > 10);
  }

  // 3. Для производственного здания (СН 2.04.02-2020 табл. 7.1: Rнорм.стена = 2.0, Rнорм.покр = 3.0, Rнорм.окно = 0.6)
  // окно О35 (R = 0.95) проходит норматив!
  const industrial = calculateCoursework({
    ...DEFAULT_CIPHER,
    buildingType: 'Производственное',
    buildingTypeId: 'industrial',
    windowCode: 'О35',
  });
  assert.equal(industrial.wall.R_norm_latest, 2.0);
  assert.equal(industrial.roof.R_norm_latest, 3.0);
  assert.equal(industrial.window.R_norm, 0.6);
  assert.equal(industrial.window.isCompliant, true);
  assert.equal(industrial.normativeWarnings.length, 0);
});

test('Полный справочник материалов СП 2.04.01-2020 (Табл. Д.1) и проверка всех 8 категорий', () => {
  const allMaterials = Object.values(MATERIALS);
  assert.ok(
    allMaterials.length >= 120,
    `Ожидалось >= 120 материалов СП 2.04.01-2020, найдено ${allMaterials.length}`
  );
  for (const cat of MATERIAL_CATEGORY_ORDER) {
    const count = allMaterials.filter((m) => m.category === cat).length;
    assert.ok(count >= 4, `В категории ${cat} должно быть минимум 4 материала, найдено ${count}`);
  }
  for (const m of allMaterials) {
    assert.ok(m.lambda_A > 0 && m.lambda_B > 0, `Нулевая λ для ${m.id}`);
    assert.ok(m.s_A > 0 && m.s_B > 0, `Нулевая s для ${m.id}`);
    assert.ok(m.density > 0 && m.heatCapacity > 0, `Некорректная ρ/c для ${m.id}`);
  }
});

test('Исправление слоев наружных стен С6–С10 (схема «б»: 4-1-2-3-4 с двумя слоями штукатурки) и экспорт С8 в Excel', async () => {
  for (const code of ['С6', 'С7', 'С8', 'С9', 'С10']) {
    const def = WALL_CONSTRUCTIONS[code];
    assert.equal(def.type, 'б', `${code} должна иметь схему «б»`);
    assert.equal(def.layers.length, 5, `${code} должна содержать 5 слоев (2 штукатурки + 2 кладки + утеплитель)`);
    assert.equal(def.layers[0].materialId, 'cement_sand_mortar_1800', `${code}: 1-й слой — внутр. штукатурка`);
    assert.equal(def.layers[0].thickness, 0.01);
    assert.equal(def.layers[2].isInsulation, true, `${code}: 3-й слой — утеплитель`);
    assert.equal(def.layers[4].materialId, 'cement_sand_mortar_1800', `${code}: 5-й слой — нар. штукатурка`);
    assert.equal(def.layers[4].thickness, 0.01);
  }

  // Полный расчет и экспорт Excel для С8 (5 слоев + точка в середине утеплителя = 7 активных точек)
  const calcC8 = calculateCoursework({
    ...PDF_REFERENCE_CIPHER,
    wallCode: 'С8',
  });
  assert.equal(calcC8.wall.layers.length, 5);
  assert.equal(calcC8.wall.layers[0].thickness, 0.01);
  assert.equal(calcC8.wall.layers[4].thickness, 0.01);
  const surfacePts = extractSurfaceProfilePoints(calcC8.wall.crossSectionProfile);
  assert.equal(surfacePts.length, 7);

  const buf = await buildCourseworkXlsxBuffer(calcC8);
  assert.ok(buf.byteLength > 30000);
});

test('Выбор расчетной зимней температуры t_н по Таблице 6.3 СП 2.04.01-2020 (все 4 интервала D + ручные режимы)', () => {
  const g15 = CITIES_DATA['Г15']; // Верхнедвинск: t_х.с(0.98)=-28, t_х.с(0.92)=-26, t_х.5(0.92)=-22 -> t_х.3(0.92)=-24
  assert.equal(g15.t_coldest_day_098, -28);
  assert.equal(g15.t_coldest_day_092, -26);
  assert.equal(g15.t_coldest_5days_092, -22);

  assert.equal(selectDesignWinterTemp(1.2, g15).t_n, -28);
  assert.equal(selectDesignWinterTemp(1.5, g15).t_n, -28);
  assert.equal(selectDesignWinterTemp(3.05, g15).t_n, -26);
  assert.equal(selectDesignWinterTemp(4.0, g15).t_n, -26);
  assert.equal(selectDesignWinterTemp(5.5, g15).t_n, -24);
  assert.equal(selectDesignWinterTemp(7.0, g15).t_n, -24);
  assert.equal(selectDesignWinterTemp(7.67, g15).t_n, -22);

  // Ручные режимы
  assert.equal(selectDesignWinterTemp(8.0, g15, 't_coldest_day_098').t_n, -28);
  assert.equal(selectDesignWinterTemp(8.0, g15, 't_coldest_day_092').t_n, -26);
  assert.equal(selectDesignWinterTemp(8.0, g15, 't_coldest_3days').t_n, -24);
  assert.equal(selectDesignWinterTemp(1.0, g15, 't_coldest_5days').t_n, -22);
  assert.equal(selectDesignWinterTemp(8.0, g15, 'custom', -28.5).t_n, -28.5);
});

test('Динамический расчет Eв(tв) по температуре помещения и пароизоляция ILMAX (ilmax 4630, ilmax tezer V)', async () => {
  // 1. Расчет Eв по температуре помещения (18°C, 21°C, 27°C)
  const c18 = calculateCoursework({ ...DEFAULT_CIPHER, overrides: { t_indoor: 18, phi_indoor: 55 } });
  assert.equal(c18.internalConditions.E_v, 2064.3);
  assert.equal(c18.internalConditions.e_v, +(2064.3 * 0.55).toFixed(2));

  const c21 = calculateCoursework({ ...DEFAULT_CIPHER, buildingType: 'Детский сад', buildingTypeId: 'kindergarten', overrides: {} });
  assert.equal(c21.internalConditions.t_v, 21);
  assert.equal(c21.internalConditions.E_v, 2487.7);
  assert.equal(c21.internalConditions.e_v, +(2487.7 * (c21.internalConditions.phi_v / 100)).toFixed(2));

  const c27 = calculateCoursework({ ...DEFAULT_CIPHER, buildingType: 'Влажное / Бассейн', buildingTypeId: 'wet_industrial', overrides: {} });
  assert.equal(c27.internalConditions.t_v, 27);
  assert.equal(c27.internalConditions.E_v, 3564.9);

  // 2. Пароизоляция ILMAX
  assert.equal(calculateVaporBarrierRp('ilmax_4630', 1.0), 3.0);
  assert.equal(calculateVaporBarrierRp('ilmax_4630', 1.5), 4.5);
  assert.equal(calculateVaporBarrierRp('ilmax_tezer_v', 3.0), 2.0);
  assert.ok(MATERIALS['ilmax_4630'], 'ilmax_4630 должен присутствовать в MATERIALS');
  assert.ok(MATERIALS['ilmax_tezer_v'], 'ilmax_tezer_v должен присутствовать в MATERIALS');

  const withIlmaxWall = calculateCoursework({
    ...PDF_REFERENCE_CIPHER,
    overrides: {
      ...PDF_REFERENCE_CIPHER.overrides,
      wallVaporBarrier: { materialId: 'ilmax_4630', thicknessMm: 1.0 },
    },
  });
  assert.equal(withIlmaxWall.wall.vaporBarrier?.R_p, 3.0);

  // 3. Проверка Excel: строки Воздух вн./нар., пояснение t_зима/t_от.пер, R_п.возд = 0, наличие ILMAX и валидность AutoCAD_Графики
  const wb = await buildCourseworkWorkbook(withIlmaxWall);
  const wallWs = wb.getWorksheet('Стена_Расчет')!;
  assert.ok(String(wallWs.getCell('A25').value).includes('t_зима') && String(wallWs.getCell('A25').value).includes('t_от.пер'));
  assert.equal(wallWs.getCell('A27').value, 'Воздух вн.');
  assert.equal(wallWs.getCell('A45').value, 'Воздух нар.');

  const roofWs = wb.getWorksheet('Покрытие_Расчет')!;
  assert.ok(String(roofWs.getCell('A31').value).includes('t_зима') && String(roofWs.getCell('A31').value).includes('t_от.пер'));
  assert.equal(roofWs.getCell('A33').value, 'Воздух вн.');
  assert.equal(roofWs.getCell('A47').value, 'Воздух нар.');
  // Таблица 4 (сечение по ребру) удалена — в покрытии осталось только сечение по пустоте
  assert.equal(roofWs.getCell('A49').value, null);
  assert.equal(roofWs.getCell('A51').value, null);
  const roofRpTotalFormula = (roofWs.getCell('C24').value as { formula?: string })?.formula || '';
  assert.ok(!roofRpTotalFormula.includes('$C$7'), `R_п не должно содержать ошибочный +$C$7: ${roofRpTotalFormula}`);
  assert.ok(
    roofRpTotalFormula.includes('$J$7') && roofRpTotalFormula.includes('$J$13') && roofRpTotalFormula.includes('$K$15'),
    `R_п покрытия должно учитывать полки плиты K15 и слои J7..J13: ${roofRpTotalFormula}`
  );
  const roofAirGapRpFormula = (roofWs.getCell('C25').value as { formula?: string })?.formula || '';
  assert.ok(
    roofAirGapRpFormula.includes('$C$48') && roofAirGapRpFormula.includes('$H$16'),
    `C25 должно вычислять R_п.возд по выбору Ввод_и_Итоги!$C$48 и диаметру пустоты $H$16: ${roofAirGapRpFormula}`
  );

  const vbWs = wb.getWorksheet('Справ_Пароизоляция')!;
  const vbNames: string[] = [];
  vbWs.eachRow((row, idx) => {
    if (idx >= 2) vbNames.push(String(row.getCell(1).value));
  });
  assert.ok(vbNames.some((n) => n.includes('ilmax 4630')), 'В Справ_Пароизоляция должна быть ilmax 4630');
  assert.ok(vbNames.some((n) => n.includes('ilmax tezer V')), 'В Справ_Пароизоляция должна быть ilmax tezer V');

  const acWs = wb.getWorksheet('AutoCAD_Графики')!;
  assert.ok(String(acWs.getCell('A55').value).includes('ПОШАГОВАЯ ИНСТРУКЦИЯ'));
  assert.ok(String(acWs.getCell('A56').value).includes('Шаг 1'));
  assert.ok(String(acWs.getCell('A61').value).includes('Шаг 6'));
});

test('Редактирование параметров любой выбранной пароизоляции (стена, покрытие, подполье) немедленно пересчитывает Rп и корректно экспортируется в Excel', async () => {
  const edited = calculateCoursework({
    ...PDF_REFERENCE_CIPHER,
    overrides: {
      ...PDF_REFERENCE_CIPHER.overrides,
      wallVaporBarrier: {
        materialId: 'pe_film_1',
        thicknessMm: 0.2,
        custom: {
          name: 'ПЭ пленка (усиленная)',
          thicknessMm: 0.2,
          inputMode: 'rp',
          R_p: 9.5,
          lambda: 0.25,
          s: 3.1,
          density: 950,
        },
      },
      roofVaporBarrier: {
        materialId: 'ilmax_4630',
        thicknessMm: 2.0,
        custom: {
          name: 'ilmax 4630 (пароизоляционный клей)',
          thicknessMm: 2.0,
          inputMode: 'mu',
          R_p: 4.0,
          mu: 0.0005, // Rп = (2.0 / 1000) / 0.0005 = 4.0
        },
      },
      basementVaporBarrier: {
        materialId: 'ruberoid',
        thicknessMm: 3.0,
        custom: {
          name: 'Рубероид (усиленный)',
          thicknessMm: 3.0,
          inputMode: 'rp',
          R_p: 3.5,
        },
      },
    },
  });

  // 1. Стена: пользовательское Rп = 9.5, флаг isCustom = true
  assert.ok(edited.wall.vaporBarrier);
  assert.equal(edited.wall.vaporBarrier.isCustom, true);
  assert.equal(edited.wall.vaporBarrier.R_p, 9.5);
  assert.equal(edited.wall.vaporBarrier.name, 'ПЭ пленка (усиленная)');
  assert.equal(edited.wall.vaporBarrier.lambda, 0.25);

  // 2. Покрытие: расчет через custom.mu -> Rп = 0.002 / 0.0005 = 4.0
  assert.ok(edited.roof.vaporBarrier);
  assert.equal(edited.roof.vaporBarrier.isCustom, true);
  assert.equal(edited.roof.vaporBarrier.R_p, 4.0);
  assert.equal(edited.roof.vaporBarrier.mu, 0.0005);

  // 3. Подполье: опциональная пароизоляция увеличивает Rп перекрытия
  const withoutBasementVb = calculateCoursework(PDF_REFERENCE_CIPHER);
  assert.equal(withoutBasementVb.basement.vaporBarrier, null);
  assert.ok(edited.basement.vaporBarrier);
  assert.equal(edited.basement.vaporBarrier.isCustom, true);
  assert.equal(edited.basement.vaporBarrier.R_p, 3.5);
  assert.ok(
    edited.basement.total_R_p >= withoutBasementVb.basement.total_R_p + 3.45,
    `R_п подполья должно вырасти на ~3.5 (${edited.basement.total_R_p} vs ${withoutBasementVb.basement.total_R_p})`
  );

  // 4. Экспорт в Excel: в Справ_Пароизоляция нет коллизий имен с каталогом
  const wb = await buildCourseworkWorkbook(edited);
  const vbWs = wb.getWorksheet('Справ_Пароизоляция')!;
  const inputWs = wb.getWorksheet('Ввод_и_Итоги')!;
  const names: string[] = [];
  for (let r = 2; r <= 20; r++) {
    names.push(String(vbWs.getCell(`A${r}`).value));
  }
  assert.equal(new Set(names).size, names.length, 'Имена в Справ_Пароизоляция должны быть уникальны без коллизий');
  const wallVbSelected = String(inputWs.getCell('C17').value);
  const roofVbSelected = String(inputWs.getCell('C19').value);
  assert.ok(names.includes(wallVbSelected), `Выбранная ПИ стены (${wallVbSelected}) должна присутствовать в Справ_Пароизоляция`);
  assert.ok(names.includes(roofVbSelected), `Выбранная ПИ покрытия (${roofVbSelected}) должна присутствовать в Справ_Пароизоляция`);
});

test('Rп покрытия (пустота vs ребро), Rп подполья, точное E_п(t_п) и синхронизация листов Excel Покрытие_Расчет / Подполье_ПТП', async () => {
  const calc = calculateCoursework(DEFAULT_CIPHER);

  // 1. Покрытие: всегда используется сечение по пустоте; по умолчанию μвозд = 1 (R_п.возд = d / 1)
  assert.equal(calc.roof.activeSectionType, 'void');
  assert.equal(calc.roof.hollowCore.airGapMuMode, 'mu_1');
  assert.equal(calc.roof.total_R_p, calc.roof.total_R_p_void);
  const slabLayerVoid = calc.roof.layers.find((l) => l.name.includes('Многопустотная ж/б плита'));
  assert.ok(slabLayerVoid);
  const flangeActualM = (calc.roof.hollowCore.height - calc.roof.hollowCore.voidDiameter) / 2 / 1000;
  const voidDiamM = calc.roof.hollowCore.voidDiameter / 1000;
  const expectedVoidSlabRpMu1 = +((2 * flangeActualM) / slabLayerVoid.mu + voidDiamM).toFixed(3);
  assert.equal(slabLayerVoid.R_p, expectedVoidSlabRpMu1);

  const calcSpZero = calculateCoursework({
    ...DEFAULT_CIPHER,
    overrides: {
      ...DEFAULT_CIPHER.overrides,
      hollowCoreSlab: {
        ...DEFAULT_CIPHER.overrides?.hollowCoreSlab,
        airGapMuMode: 'sp_zero',
      },
    },
  });
  const slabLayerSpZero = calcSpZero.roof.layers.find((l) => l.name.includes('Многопустотная ж/б плита'));
  assert.ok(slabLayerSpZero);
  const expectedVoidSlabRpZero = +((2 * flangeActualM) / slabLayerSpZero.mu).toFixed(3);
  assert.equal(slabLayerSpZero.R_p, expectedVoidSlabRpZero);
  assert.equal(calcSpZero.roof.total_R_p, calcSpZero.roof.total_R_p_void);

  // 2. Подполье: R_п.ПТП > 0, E_p вычисляется точно через getSaturatedVaporPressure(t_p), без хардкода 1127 Па
  assert.ok(calc.basement.total_R_p > 0.5);
  assert.equal(calc.basement.E_p, getSaturatedVaporPressure(calc.basement.crawlSpaceTemp_t_p));
  assert.equal(calc.basement.e_p, +(calc.basement.E_p * (calc.basement.crawlSpaceRH / 100)).toFixed(2));
  // Точка середины утеплителя должна иметь координату внутри слоя утеплителя, а не бетонной плиты
  const midPt = calc.basement.crossSectionProfile.find((p) => p.isInsulationMidpoint);
  assert.ok(midPt);
  assert.ok(midPt.planeName.includes('утепл'));

  // 3. Проверка единого формата таблицы слоев Покрытие_Расчет (как Стена_Расчет) и R_п.ПТП в Подполье_ПТП
  const wb = await buildCourseworkWorkbook(calc);
  const wallWs = wb.getWorksheet('Стена_Расчет')!;
  const roofWs = wb.getWorksheet('Покрытие_Расчет')!;
  for (let col = 1; col <= 11; col++) {
    assert.equal(
      roofWs.getCell(6, col).value,
      wallWs.getCell(6, col).value,
      `Заголовок столбца ${col} в Покрытие_Расчет должен совпадать со Стена_Расчет`
    );
  }
  assert.equal(roofWs.getCell('C9').value, 'ПЛИТА');
  assert.equal(roofWs.getCell('C10').value, 'INSULATION');

  const baseWs = wb.getWorksheet('Подполье_ПТП')!;
  assert.equal(baseWs.getCell('I6').value, 'R_п.i');
  const baseRpFormula = (baseWs.getCell('C17').value as { formula?: string })?.formula || '';
  assert.ok(baseRpFormula.includes('SUM(I7:I12)'), `Подполье_ПТП!C17 должна считать R_п.ПТП: ${baseRpFormula}`);
});

test('Изменение μ любого слоя не меняет фактическое Rт и не дублирует слои; плита берется с λ ж/б 1.92 (А) / 2.04 (Б)', () => {
  // 1. Условия А (сухой/нормальный, например Ж с фи<=50%) vs Б (обычные жилые с фи=55%)
  const baseB = calculateCoursework(DEFAULT_CIPHER);
  const slabB = baseB.roof.layers.find((l) => l.isHollowSlab);
  assert.ok(slabB, 'В покрытии должна быть многопустотная ж/б плита');
  assert.equal(slabB.lambda, 2.04, 'В условиях Б λ плиты должна быть λ ж/б = 2.04, а не 1.429');
  assert.equal(baseB.roof.hollowCore.concreteS, 19.7, 'В условиях Б s ж/б = 19.7');

  const baseA = calculateCoursework({
    ...DEFAULT_CIPHER,
    overrides: {
      ...DEFAULT_CIPHER.overrides,
      operatingConditionMode: 'A',
    },
  });
  const slabA = baseA.roof.layers.find((l) => l.isHollowSlab);
  assert.ok(slabA);
  assert.equal(slabA.lambda, 1.92, 'В условиях А λ плиты должна быть λ ж/б = 1.92');

  // 2. Редактирование μ слоя (в т.ч. ж/б плиты и утеплителя) через CustomLayerOverride
  //    НЕ должно менять Rт и НЕ должно дублировать ни плиту, ни пароизоляцию!
  const withVb = calculateCoursework({
    ...DEFAULT_CIPHER,
    overrides: {
      ...DEFAULT_CIPHER.overrides,
      roofVaporBarrier: { materialId: 'pe_film_1', thicknessMm: 0.16 },
    },
  });
  const origLayerCount = withVb.roof.layers.length;
  const origRtotal = withVb.roof.R_total;
  const origRslab = withVb.roof.hollowCore.R_slab;

  // Эмулируем сохранение таблицы слоев с измененным μ (даже если по ошибке туда попадет флаг isVaporBarrier)
  const editedRoofLayers = withVb.roof.layers.map((l, idx) => ({
    id: `roof-layer-${idx + 1}`,
    name: l.name,
    materialName: l.materialName,
    materialId: l.materialId,
    thickness: l.thickness,
    lambda: l.lambda,
    s: l.s,
    mu: l.isHollowSlab ? 0.05 : l.mu * 1.5,
    isInsulation: !l.isHollowSlab && l.name.toLowerCase().includes('утепл'),
    isHollowSlab: l.isHollowSlab,
    isVaporBarrier: l.isVaporBarrier,
  }));

  const afterMuEdit = calculateCoursework({
    ...DEFAULT_CIPHER,
    overrides: {
      ...DEFAULT_CIPHER.overrides,
      roofVaporBarrier: { materialId: 'pe_film_1', thicknessMm: 0.16 },
      roofCustomLayers: editedRoofLayers,
    },
  });

  assert.equal(
    afterMuEdit.roof.layers.length,
    origLayerCount,
    `Количество слоев покрытия не должно увеличиваться (${afterMuEdit.roof.layers.length} vs ${origLayerCount})`
  );
  assert.equal(
    afterMuEdit.roof.layers.filter((l) => l.isHollowSlab).length,
    1,
    'Ж/б плита не должна дублироваться'
  );
  assert.equal(
    afterMuEdit.roof.layers.filter((l) => l.isVaporBarrier).length,
    1,
    'Пароизоляция не должна дублироваться'
  );
  assert.equal(
    afterMuEdit.roof.R_total,
    origRtotal,
    `Изменение μ не должно менять фактическое Rт (${afterMuEdit.roof.R_total} vs ${origRtotal})`
  );
  assert.equal(afterMuEdit.roof.hollowCore.R_slab, origRslab);

  // 3. Проверка толщины воздушной прослойки из задания (П9: d=180 мм) и режима μ_возд = 1
  const p9Cipher = parseTaskCipher('Ж – Г27 – 9 – С1 – П9 – ПТП1 – У1 – О1');
  const p9Zero = calculateCoursework(p9Cipher);
  assert.equal(p9Zero.roof.hollowCore.voidDiameter, 180);
  const p9Mu1 = calculateCoursework({
    ...p9Cipher,
    overrides: {
      roofCrossSectionMode: 'void',
      hollowCoreSlab: { airGapMuMode: 'mu_1' },
    },
  });
  const p9ZeroVoid = calculateCoursework({
    ...p9Cipher,
    overrides: {
      roofCrossSectionMode: 'void',
      hollowCoreSlab: { airGapMuMode: 'sp_zero' },
    },
  });
  assert.ok(
    Math.abs((p9Mu1.roof.total_R_p_void - p9ZeroVoid.roof.total_R_p_void) - 0.18) <= 0.02,
    `При μ_возд=1 R_п по пустоте должно вырасти на d=0.18 (${p9Mu1.roof.total_R_p_void} vs ${p9ZeroVoid.roof.total_R_p_void})`
  );
});

test('Тепловой баланс подвала по СП 2.04.01 Прил. К.1 (сверка с 0000.pdf: прямоугольник, углы, несущие стены, зоны пола, сети, Rцок)', () => {
  // Данные из эталонного примера 0000.pdf:
  // F_пол = 336.4 м², L = 25.3 м -> B = 13.3 м, H_под = 1.8 м
  // Отметки цоколя (средняя 1.22 м на активных стенах), 3 активные наружные стены (одна торцевая не несущая)
  // t_в = 20°C, t_н = -21°C, R_ПТП ≈ 2.60, R_цок = 2.5
  const baseCipher = parseTaskCipher('Ж – Г27 – 9 – С1 – П3 – ПТП1 – У1 – О1');
  const refCalc = calculateCoursework({
    ...baseCipher,
    overrides: {
      t_indoor: 20,
      t_coldest_5days_092: -21,
      basementPlan: {
        balanceMode: 'sp_k1',
        floorArea: 336.4,
        longSide: 25.3,
        basementHeight: 1.8,
        activeWalls: { top: true, bottom: true, left: true, right: false },
        cornerHeights: { tl: 1.22, tr: 1.22, br: 1.22, bl: 1.22 },
        R_plinth: 2.5,
        airExchangeRate: 0.5,
      },
    },
  });

  const tb = refCalc.basement.thermalBalance;
  assert.equal(tb.shortSide, 13.3);
  assert.equal(tb.h_plinth_avg, 1.22);
  assert.equal(tb.h_buried, 0.58);
  // Активный периметр (3 стены: 25.3 + 25.3 + 13.3 = 63.9 м) -> F_цок = 1.22 * 63.9 = 77.96 м²
  assert.ok(Math.abs(tb.area_plinth - 77.96) <= 0.1, `F_цок ожидалось ~77.96, получено ${tb.area_plinth}`);
  // Зоны пола (1-я зона начинается на цоколе 0.58 м, по полу w1 = 2 - 0.58 = 1.42 м)
  assert.equal(tb.zones[0].wallBandHeight, 0.58);
  assert.equal(tb.zones[0].floorStripWidth, 1.42);
  // Сверка площадей зон с 0000.pdf стр. 5 (F2 ≈ 108.44, F3 ≈ 92.44, F4 ≈ 48.90)
  assert.ok(Math.abs(tb.zones[1].area_total - 108.44) <= 0.25, `F2=${tb.zones[1].area_total}`);
  assert.ok(Math.abs(tb.zones[2].area_total - 92.44) <= 0.25, `F3=${tb.zones[2].area_total}`);
  assert.ok(Math.abs(tb.zones[3].area_total - 48.9) <= 0.25, `F4=${tb.zones[3].area_total}`);
  // Проверка t_п ≈ 8.7°C (от +7 до +10°C в зависимости от точного R_ПТП)
  assert.ok(tb.t_p_calculated > 7.0 && tb.t_p_calculated < 11.0, `t_п=${tb.t_p_calculated}`);

  // Проверка 1: Исключение ненесущей стены меняет и h_цок.ср (при разных углах), и зоны пола
  const diffCorners4Walls = calculateCoursework({
    ...baseCipher,
    overrides: {
      basementPlan: {
        floorArea: 336.4,
        longSide: 25.3,
        basementHeight: 1.8,
        activeWalls: { top: true, bottom: true, left: true, right: true },
        cornerHeights: { tl: 1.0, tr: 1.6, br: 1.6, bl: 1.0 },
      },
    },
  }).basement.thermalBalance;
  const diffCornersNoRight = calculateCoursework({
    ...baseCipher,
    overrides: {
      basementPlan: {
        floorArea: 336.4,
        longSide: 25.3,
        basementHeight: 1.8,
        activeWalls: { top: true, bottom: true, left: true, right: false },
        cornerHeights: { tl: 1.0, tr: 1.6, br: 1.6, bl: 1.0 },
      },
    },
  }).basement.thermalBalance;
  assert.ok(
    diffCornersNoRight.h_plinth_avg < diffCorners4Walls.h_plinth_avg,
    `Снятие правой высокой стены должно снизить h_цок.ср (${diffCornersNoRight.h_plinth_avg} vs ${diffCorners4Walls.h_plinth_avg})`
  );
  assert.ok(diffCornersNoRight.zones[0].area_total < diffCorners4Walls.zones[0].area_total);

  // Проверка 2: Смена R_цок с 2.5 на 1.5 снижает t_п и τ_в^НС
  const lowRPlinth = calculateCoursework({
    ...baseCipher,
    overrides: {
      t_indoor: 20,
      t_coldest_5days_092: -21,
      basementPlan: {
        floorArea: 336.4,
        longSide: 25.3,
        basementHeight: 1.8,
        R_plinth: 1.5,
      },
    },
  }).basement.thermalBalance;
  const highRPlinth = calculateCoursework({
    ...baseCipher,
    overrides: {
      t_indoor: 20,
      t_coldest_5days_092: -21,
      basementPlan: {
        floorArea: 336.4,
        longSide: 25.3,
        basementHeight: 1.8,
        R_plinth: 2.5,
      },
    },
  }).basement.thermalBalance;
  assert.ok(lowRPlinth.t_p_calculated < highRPlinth.t_p_calculated);
  assert.ok(lowRPlinth.tau_v_plinth_above < highRPlinth.tau_v_plinth_above);

  // Проверка 3: Отключение сети ТС и переключение контура СО на одиночный меняет t_п
  const refPlanBase = {
    balanceMode: 'sp_k1' as const,
    floorArea: 336.4,
    longSide: 25.3,
    basementHeight: 1.8,
    activeWalls: { top: true, bottom: true, left: true, right: false },
    cornerHeights: { tl: 1.22, tr: 1.22, br: 1.22, bl: 1.22 },
    R_plinth: 2.5,
    airExchangeRate: 0.5,
  };
  const noHeatNet = calculateCoursework({
    ...baseCipher,
    overrides: {
      t_indoor: 20,
      t_coldest_5days_092: -21,
      basementPlan: {
        ...refPlanBase,
        networks: refCalc.basement.thermalBalance.networks.map((n) =>
          n.config.id === 'heatNetwork' ? { ...n.config, enabled: false } : { ...n.config }
        ),
      },
    },
  }).basement.thermalBalance;
  assert.ok(noHeatNet.t_p_calculated < refCalc.basement.thermalBalance.t_p_calculated);

  const singleContour = calculateCoursework({
    ...baseCipher,
    overrides: {
      t_indoor: 20,
      t_coldest_5days_092: -21,
      basementPlan: {
        ...refPlanBase,
        networks: refCalc.basement.thermalBalance.networks.map((n) =>
          n.config.id === 'heating'
            ? { ...n.config, contourMode: 'single' as const, t_supply: 95, t_return: 95 }
            : { ...n.config }
        ),
      },
    },
  }).basement.thermalBalance;
  assert.ok(
    singleContour.t_p_calculated > refCalc.basement.thermalBalance.t_p_calculated,
    'Одиночный контур СО с t=95°C на всю длину дает больше тепла, чем разделенный 95/70°C'
  );
});

test('Окна: учет h_цок из подвала, интерполяция c_п по H/d (СН 2.01.05-2019) и сверка с 1212.pdf', () => {
  // Данные 1212.pdf стр. 15: 9 этажей, h_цок = 1.0 м -> H = 30.7 м, d = 13.67 м -> H/d = 2.25
  // c_н = 0.8, c_п = -0.5625, Δc = 1.3625; t_н = -21°C, t_в = 20°C, v_ср = 3.5 м/с, Тип B
  const baseCipher = parseTaskCipher('Ж – Г27 – 9 – С1 – П3 – ПТП1 – У1 – О18');
  const calc1212 = calculateCoursework({
    ...baseCipher,
    overrides: {
      t_indoor: 20,
      t_coldest_5days_092: -21,
      wind_speed_winter: 3.5,
      windowTerrainType: 'B',
      basementPlan: {
        floorArea: 345.85,
        longSide: 25.3, // B = 13.67 м
        cornerHeights: { tl: 1.0, tr: 1.0, br: 1.0, bl: 1.0 },
      },
    },
  });

  const win = calc1212.window;
  assert.equal(win.h_plinth, 1.0);
  assert.equal(win.H_building, 30.7);
  assert.equal(win.buildingDepth, 13.67);
  assert.ok(Math.abs(win.H_over_d - 2.25) <= 0.01, `H/d=${win.H_over_d}`);
  assert.ok(Math.abs(win.c_p - -0.5625) <= 0.002, `c_п=${win.c_p}`);
  assert.ok(Math.abs(win.delta_c - 1.3625) <= 0.002, `Δc=${win.delta_c}`);
  assert.ok(Math.abs(win.floors[0].delta_p - 61.21) <= 0.6, `Δp_1=${win.floors[0].delta_p}`);
  assert.ok(Math.abs(win.floors[0].R_v_required - 0.335) <= 0.005, `R_в.тр=${win.floors[0].R_v_required}`);
  assert.ok(Math.abs(win.floors[0].R_v_max - 0.402) <= 0.005, `1.2·R_в.тр=${win.floors[0].R_v_max}`);

  // Изменение высоты цоколя в подвале автоматически обновляет H и h_i окон!
  const calcTallPlinth = calculateCoursework({
    ...baseCipher,
    overrides: {
      basementPlan: {
        cornerHeights: { tl: 1.8, tr: 1.8, br: 1.8, bl: 1.8 },
      },
    },
  });
  assert.equal(calcTallPlinth.window.h_plinth, 1.8);
  assert.equal(calcTallPlinth.window.H_building, 31.5);
  assert.equal(calcTallPlinth.window.floors[0].height, 3.3);
});

test('Выбор высоты 1-й зоны по стене (w₁ = 2,0 − h₁.ст): plinth 1.3м -> 0.7м, buried, none, custom', () => {
  const baseCipher = parseTaskCipher('Ж – Г27 – 9 – С1 – П3 – ПТП1 – У1 – О1');

  // 1. По высоте цоколя (h_цок = 1.3 м -> h1.ст = 1.30 м -> w1 = 0.70 м)
  const plinthMode = calculateCoursework({
    ...baseCipher,
    overrides: {
      basementPlan: {
        floorArea: 336.4,
        longSide: 25.3,
        basementHeight: 1.8,
        cornerHeights: { tl: 1.3, tr: 1.3, br: 1.3, bl: 1.3 },
        zone1WallHeightMode: 'plinth',
      },
    },
  }).basement.thermalBalance;
  assert.equal(plinthMode.zone1WallHeight, 1.3);
  assert.equal(plinthMode.zones[0].wallBandHeight, 1.3);
  assert.equal(plinthMode.zones[0].floorStripWidth, 0.7);
  assert.equal(plinthMode.zones[1].floorStripWidth, 2.0);
  assert.equal(plinthMode.zones[2].floorStripWidth, 2.0);

  // 2. Без начала на стене (h1.ст = 0 -> w1 = 2.0 м)
  const noneMode = calculateCoursework({
    ...baseCipher,
    overrides: {
      basementPlan: {
        floorArea: 336.4,
        longSide: 25.3,
        basementHeight: 1.8,
        cornerHeights: { tl: 1.3, tr: 1.3, br: 1.3, bl: 1.3 },
        zone1WallHeightMode: 'none',
      },
    },
  }).basement.thermalBalance;
  assert.equal(noneMode.zone1WallHeight, 0);
  assert.equal(noneMode.zones[0].floorStripWidth, 2.0);
  assert.equal(noneMode.zones[0].area_wall, 0);

  // 3. Вручную h1.ст = 1.3 м и h1.ст = 2.2 м (клип w1 = 0 м, зона 2 начинается с 0.2 м стены)
  const custom13 = calculateCoursework({
    ...baseCipher,
    overrides: {
      basementPlan: {
        floorArea: 336.4,
        longSide: 25.3,
        basementHeight: 2.5,
        zone1WallHeightMode: 'custom',
        zone1WallHeightCustom: 1.3,
      },
    },
  }).basement.thermalBalance;
  assert.equal(custom13.zone1WallHeight, 1.3);
  assert.equal(custom13.zones[0].floorStripWidth, 0.7);

  const custom22 = calculateCoursework({
    ...baseCipher,
    overrides: {
      basementPlan: {
        floorArea: 336.4,
        longSide: 25.3,
        basementHeight: 2.5,
        zone1WallHeightMode: 'custom',
        zone1WallHeightCustom: 2.2,
      },
    },
  }).basement.thermalBalance;
  assert.equal(custom22.zones[0].wallBandHeight, 2.0);
  assert.equal(custom22.zones[0].floorStripWidth, 0);
  assert.equal(custom22.zones[1].wallBandHeight, 0.2);
  assert.equal(custom22.zones[1].floorStripWidth, 1.8);
});

test('Внутренний диаметр сетей d_вн (r_вн = d_вн/2, r_нар = d_вн/2 + δ_из) и полное уравнение баланса по СП 2.04.01-2020 (Прил. К.1)', () => {
  const baseCipher = parseTaskCipher('Ж – Г27 – 9 – С1 – П3 – ПТП1 – У1 – О1');

  // Проверка радиусов r_вн и r_нар для эталонных сетей СО (Ø20+30), ГВС (Ø25+30), ТС (Ø80+60)
  const calcSp = calculateCoursework({
    ...baseCipher,
    overrides: {
      basementPlan: {
        balanceMode: 'sp_k1',
        networks: [
          {
            id: 'heating',
            name: 'СО',
            shortName: 'СО',
            enabled: true,
            contourMode: 'split',
            totalLength: 89.2,
            diameterMm: 20,
            insulationThicknessMm: 30,
            insulationLambda: 0.036,
            t_supply: 95,
            t_return: 70,
          },
          {
            id: 'hotWater',
            name: 'ГВС',
            shortName: 'ГВС',
            enabled: true,
            contourMode: 'single',
            totalLength: 57.5,
            diameterMm: 25,
            insulationThicknessMm: 30,
            insulationLambda: 0.042,
            t_supply: 55,
            t_return: 55,
          },
          {
            id: 'heatNetwork',
            name: 'ТС',
            shortName: 'ТС',
            enabled: true,
            contourMode: 'split',
            totalLength: 91.4,
            diameterMm: 80,
            insulationThicknessMm: 60,
            insulationLambda: 0.038,
            t_supply: 105,
            t_return: 70,
          },
        ],
      },
    },
  });
  const tbSp = calcSp.basement.thermalBalance;
  const so = tbSp.networks.find((n) => n.config.id === 'heating')!;
  const gvs = tbSp.networks.find((n) => n.config.id === 'hotWater')!;
  const ts = tbSp.networks.find((n) => n.config.id === 'heatNetwork')!;
  assert.equal(so.branches[0].d_inner_mm, 20);
  assert.equal(so.branches[0].r_inner, 0.01);
  assert.equal(so.branches[0].r_outer, 0.04);
  assert.equal(gvs.branches[0].d_inner_mm, 25);
  assert.equal(gvs.branches[0].r_inner, 0.0125);
  assert.equal(gvs.branches[0].r_outer, 0.0425);
  assert.equal(ts.branches[0].d_inner_mm, 80);
  assert.equal(ts.branches[0].r_inner, 0.04);
  assert.equal(ts.branches[0].r_outer, 0.1);

  // Полное уравнение баланса в режиме СП 2.04.01 (Прил. К.1)
  assert.equal(tbSp.balanceMode, 'sp_k1');
  assert.ok(Math.abs(tbSp.G_vent - 0.28 * tbSp.volume * tbSp.airExchangeRate * 1.0 * tbSp.rho_out) < 0.05);
  assert.ok(tbSp.balanceEquationSymbolic.includes('Fпол') && tbSp.balanceEquationSymbolic.includes('Rиз'));
  assert.ok(tbSp.balanceLinearSubstituted.includes('tп') && tbSp.balanceLinearSubstituted.includes('='));
  assert.ok(tbSp.balanceNumeratorSubstituted.length > 20);
  assert.ok(tbSp.balanceDenominatorSubstituted.length > 20);
  assert.ok(tbSp.balanceReducedEquation.includes('tп ='));
  assert.ok(tbSp.tau_v_plinth_above_symbolic.includes('τ_в^НС'));
  assert.ok(tbSp.tau_v_plinth_below_symbolic.includes('τ_в^НСП'));
});

test('Генерация 6 чертежей Шибеко (SVG) и экспорт Word (.docx) для СП 2.04.01 (Прил. К.1) с проверками τв^НС и τв^НСП', async () => {
  const baseCipher = parseTaskCipher('Ж – Г27 – 9 – С1 – П3 – ПТП1 – У1 – О1');
  const calcSp = calculateCoursework({
    ...baseCipher,
    overrides: { basementPlan: { balanceMode: 'sp_k1' } },
  });

  // 1. Все 6 чертежей возвращают корректный SVG с подписями
  const wallSvg = generateWallDrawingSvg(calcSp);
  const roofSvg = generateRoofDrawingSvg(calcSp);
  const slabSvg = generateBasementSlabDrawingSvg(calcSp);
  const planSvg = generateBasementPlanZonesSvg(calcSp);
  const winSvg = generateWindowDrawingSvg(calcSp);
  const bldgSvg = generateBuildingAirflowDrawingSvg(calcSp);

  for (const [label, svg] of [
    ['wall', wallSvg],
    ['roof', roofSvg],
    ['slab', slabSvg],
    ['plan', planSvg],
    ['window', winSvg],
    ['building', bldgSvg],
  ] as const) {
    assert.ok(svg.startsWith('<svg') && svg.endsWith('</svg>'), `${label} должен быть валидным SVG`);
  }
  assert.ok(wallSvg.includes(calcSp.wall.construction.id));
  assert.ok(roofSvg.includes(calcSp.roof.construction.id) && roofSvg.includes('шаг'));
  assert.ok(slabSvg.includes(calcSp.basement.construction.id));
  assert.ok(planSvg.includes('h₁.ст') && planSvg.includes('w₁'));
  assert.ok(winSvg.includes(calcSp.window.windowDef.id));
  assert.ok(bldgSvg.includes('H ='));

  // 2. Word (.docx) содержит таблицы СП К.1, формулы (4.2а), (4.9а), (4.9б), R_без.ут, τ_в^НС, τ_в^НСП и НЕ содержит Приложение О Шибеко
  const docxSp = await buildCourseworkDocxBuffer(calcSp);
  assert.ok(docxSp.byteLength > 10000);
  const zipSp = await JSZip.loadAsync(docxSp);
  const xmlSp = await zipSp.file('word/document.xml')!.async('string');
  assert.ok(xmlSp.includes('СП 2.04.01-2020'), 'Word должен ссылаться на СП 2.04.01-2020');
  assert.ok(xmlSp.includes('4 зонам'), 'Word должен содержать таблицу 4 зон пола');
  assert.ok(xmlSp.includes('инженерных сетей'), 'Word должен содержать таблицу инженерных сетей');
  assert.ok(xmlSp.includes('Полное уравнение теплового баланса'), 'Word должен содержать полное уравнение баланса');
  assert.ok(xmlSp.includes('R_без.ут') || xmlSp.includes('без ут'), 'Word должен содержать R_без.ут');
  assert.ok(xmlSp.includes('(4.2а)'), 'Word должен содержать нумерацию формулы (4.2а)');
  assert.ok(xmlSp.includes('(4.9а)') && xmlSp.includes('(4.9б)'), 'Word должен содержать проверки цоколя (4.9а) и (4.9б)');
  assert.ok(xmlSp.includes('τ_в^НС') || (xmlSp.includes('НС') && xmlSp.includes('НСП')), 'Word должен содержать проверки τ_в^НС и τ_в^НСП');
  assert.ok(!xmlSp.includes('Приложение О Шибеко'), 'Word НЕ должен содержать таблицу Приложения О Шибеко');
});

test('Высота здания H = h_цок + N·H_эт + (2,0 при наличии чердака) + 0,7 и влияние на h_i, H/d, c_п и SVG', () => {
  const baseCipher = parseTaskCipher('Ж – Г27 – 9 – С1 – П3 – ПТП1 – У1 – О18');

  // 1. С чердаком (по умолчанию): h_цок = 1.0, N = 9, H_эт = 3.0 -> 1.0 + 27.0 + 2.0 + 0.7 = 30.7 м
  const withAttic = calculateCoursework({
    ...baseCipher,
    overrides: {
      basementPlan: { cornerHeights: { tl: 1.0, tr: 1.0, br: 1.0, bl: 1.0 } },
    },
  });
  assert.equal(withAttic.window.hasAttic, true);
  assert.equal(withAttic.window.atticHeight, 2.0);
  assert.equal(withAttic.window.shaftHeight, 0.7);
  assert.equal(withAttic.window.H_building, 30.7);
  assert.equal(withAttic.window.floors[0].height, 2.5);
  assert.equal(withAttic.window.floors[1].height, 5.5);

  // 2. Без чердака (hasAttic: false): H уменьшается ровно на 2.0 м -> 28.7 м
  const withoutAttic = calculateCoursework({
    ...baseCipher,
    overrides: {
      basementPlan: { cornerHeights: { tl: 1.0, tr: 1.0, br: 1.0, bl: 1.0 } },
      windowOverride: { hasAttic: false },
    },
  });
  assert.equal(withoutAttic.window.hasAttic, false);
  assert.equal(withoutAttic.window.atticHeight, 0);
  assert.equal(withoutAttic.window.shaftHeight, 0.7);
  assert.equal(withoutAttic.window.H_building, 28.7);
  assert.ok(
    withoutAttic.window.floors[0].delta_p < withAttic.window.floors[0].delta_p,
    'Без чердака высота H меньше -> разность давлений Δp₁ ниже'
  );
  const svgNoAttic = generateBuildingAirflowDrawingSvg(withoutAttic);
  assert.ok(svgNoAttic.includes('Без чердака (0 м)'), 'Рис. 5.2 должен отражать отсутствие чердака');
  assert.ok(!svgNoAttic.includes('Чердак 2,0 м'), 'Рис. 5.2 не должен рисовать подпись Чердак 2,0 м при hasAttic=false');

  // 3. Пользовательская высота этажа H_эт = 3.3 м, h_цок = 1.2 м, без чердака: 1.2 + 9*3.3 + 0.7 = 31.6 м
  const customFloorH = calculateCoursework({
    ...baseCipher,
    overrides: {
      basementPlan: { cornerHeights: { tl: 1.2, tr: 1.2, br: 1.2, bl: 1.2 } },
      windowOverride: { floorHeight: 3.3, hasAttic: false },
    },
  });
  assert.equal(customFloorH.window.floorHeight, 3.3);
  assert.equal(customFloorH.window.H_building, 31.6);
  assert.equal(customFloorH.window.floors[0].height, 2.85); // 1.2 + 3.3/2
  assert.equal(customFloorH.window.floors[1].height, 6.15); // 1.2 + 1.65 + 3.3
});

test('Обновленный Excel (.xlsx): живые формулы подвала СП 2.04.01 (Прил. К.1), высота H с чердаком и H_эт, H/d->c_п и синхронизация В_отчет/Формулы_расчета', async () => {
  const baseCipher = parseTaskCipher('Ж – Г27 – 9 – С1 – П3 – ПТП1 – У1 – О18');
  const calcSp = calculateCoursework({
    ...baseCipher,
    overrides: {
      basementPlan: {
        balanceMode: 'sp_k1',
        floorArea: 336.4,
        longSide: 25.3,
        basementHeight: 1.8,
        cornerHeights: { tl: 1.3, tr: 1.3, br: 1.3, bl: 1.3 },
        zone1WallHeightMode: 'custom',
        zone1WallHeightCustom: 1.3,
        R_plinth: 2.5,
      },
      windowOverride: {
        floorHeight: 3.2,
        hasAttic: false,
      },
    },
  });

  const wbSp = await buildCourseworkWorkbook(calcSp);

  // 1. Ввод_и_Итоги!F7 ссылается на Окна_Расчет!$F$15
  const wsInput = wbSp.getWorksheet('Ввод_и_Итоги')!;
  const f7Formula = (wsInput.getCell('F7').value as { formula?: string })?.formula ?? '';
  assert.equal(f7Formula, "'Окна_Расчет'!$F$15");

  // 2. Окна_Расчет: живая формула H = h_цок + N*H_эт + IF(чердак="Да",2,0) + 0.7 и аэродинамика c_п по H/d
  const wsWin = wbSp.getWorksheet('Окна_Расчет')!;
  const hFormula = (wsWin.getCell('F15').value as { formula?: string })?.formula ?? '';
  assert.ok(hFormula.includes('$E$26') && hFormula.includes('$G$26') && hFormula.includes('IF($I$26="Да",2,0)') && hFormula.includes('$K$26'), `Неверная формула H: ${hFormula}`);
  assert.equal(wsWin.getCell('G26').value, 3.2);
  assert.equal(wsWin.getCell('I26').value, 'Нет');
  assert.equal(wsWin.getCell('K26').value, 0.7);
  const cpFormula = (wsWin.getCell('C28').value as { formula?: string })?.formula ?? '';
  assert.ok(cpFormula.includes('G27<=0.25') && cpFormula.includes('G27<5'), `Нет интерполяции c_п по H/d: ${cpFormula}`);
  const h1Formula = (wsWin.getCell('C49').value as { formula?: string })?.formula ?? '';
  assert.ok(h1Formula.includes('$E$26+$G$26/2+$G$26'), `h_i должна учитывать h_цок и H_эт: ${h1Formula}`);
  const dcFormula = (wsWin.getCell('G49').value as { formula?: string })?.formula ?? '';
  assert.ok(dcFormula.includes('$E$28'), `c_н - c_п в Табл. 6.3 должна ссылаться на $E$28: ${dcFormula}`);

  // 3. Подполье_ПТП: секция СП 2.04.01 (Прил. К.1), живой баланс в C18 и τ_в^НС в C23
  const wsBase = wbSp.getWorksheet('Подполье_ПТП')!;
  const tpFormula = (wsBase.getCell('C18').value as { formula?: string })?.formula ?? '';
  assert.ok(tpFormula.startsWith('IF('), `Подполье_ПТП!C18 должна быть живой формулой из баланса: ${tpFormula}`);
  const tauPlinthFormula = (wsBase.getCell('C23').value as { formula?: string })?.formula ?? '';
  assert.ok(/^C\d+$/.test(tauPlinthFormula), `Подполье_ПТП!C23 должна ссылаться на τ_в^НС: ${tauPlinthFormula}`);

  const baseFormulas: string[] = [];
  const baseTexts: string[] = [];
  wsBase.eachRow((row) => {
    row.eachCell((cell) => {
      const v = cell.value as { formula?: string } | string | number | null;
      if (v && typeof v === 'object' && 'formula' in v && v.formula) baseFormulas.push(v.formula);
      if (typeof v === 'string') baseTexts.push(v);
    });
  });
  assert.ok(baseTexts.some((t) => t.includes('СП 2.04.01 (Прил. К.1)')));
  assert.ok(baseTexts.some((t) => t.includes('d_вн, мм')));
  assert.ok(baseFormulas.some((f) => f.includes('2*PI()') && f.includes('/2+F')), 'Должна быть формула цилиндрических труб с d_вн/2 + δ_из');
  assert.ok(baseFormulas.some((f) => f.includes('0.28*')), 'Должна быть формула вентиляционной проводимости G_вент');

  // 4. В_отчет: в режиме sp_k1 содержит таблицы 4 зон и сетей СО/ГВС/ТС, и НЕ содержит Прил. О Шибеко
  const wsRepSp = wbSp.getWorksheet('В_отчет')!;
  const repSpTexts: string[] = [];
  wsRepSp.eachRow((row) => {
    row.eachCell((cell) => {
      if (typeof cell.value === 'string') repSpTexts.push(cell.value);
    });
  });
  assert.ok(repSpTexts.some((t) => t.includes('по 4 зонам')), 'В_отчет (СП К.1) должен включать таблицу 4 зон пола');
  assert.ok(repSpTexts.some((t) => t.includes('СО, ГВС, ТС')), 'В_отчет (СП К.1) должен включать таблицу сетей СО/ГВС/ТС');
  assert.ok(!repSpTexts.some((t) => t.includes('Приложение О Шибеко')), 'В_отчет (СП К.1) НЕ должен включать Прил. О Шибеко');

  // 5. Формулы_расчета: содержит новую формулу (1.1) и полный баланс (4.3)
  const wsFormSp = wbSp.getWorksheet('Формулы_расчета')!;
  const formSpTexts: string[] = [];
  wsFormSp.eachRow((row) => {
    row.eachCell((cell) => {
      if (typeof cell.value === 'string') formSpTexts.push(cell.value);
    });
  });
  assert.ok(formSpTexts.some((t) => t.includes('H = h_цок + N · H_эт + (2,0 при наличии чердака) + 0,7')));
  assert.ok(formSpTexts.some((t) => t.includes('τ_в^НС') && t.includes('τ_в^НСП')));

  // 6. Запрещенные функции TEXT() / XLOOKUP / ошибки формул отсутствуют на ВСЕХ листах
  wbSp.worksheets.forEach((ws) => {
    ws.eachRow((row) => {
      row.eachCell((cell) => {
        const v = cell.value as { formula?: string } | null;
        if (v && typeof v === 'object' && 'formula' in v && v.formula) {
          assert.ok(!/\bTEXT\s*\(/i.test(v.formula), `Найдена TEXT() на листе ${ws.name}: ${v.formula}`);
          assert.ok(!/\bXLOOKUP\s*\(/i.test(v.formula), `Найдена XLOOKUP() на листе ${ws.name}: ${v.formula}`);
          assert.ok(!/#REF!|#VALUE!|#NAME\?/.test(v.formula), `Найдена ошибка на листе ${ws.name}: ${v.formula}`);
        }
      });
    });
  });

  // 7. Проверка отдельного режима эксплуатации ПТП (Ввод_и_Итоги!C51) и t_п.мин (Подполье_ПТП!F15)
  const c51Formula = (wsInput.getCell('C51').value as { formula?: string })?.formula ?? '';
  assert.ok(c51Formula.includes('$C$50') && c51Formula.includes('Нормальный'), `C51 должна вычислять условия А/Б для ПТП по Табл. 5.2 Прим.: ${c51Formula}`);
  assert.equal(wsBase.getCell('F15').value, 5, 'Подполье_ПТП!F15 должна содержать t_п.мин = 5 °C');
});

test('Word (.docx): все расчетные формулы формируются через нативные Уравнения OMML (<m:oMath>)', async () => {
  const baseCipher = parseTaskCipher('Ж – Г27 – 9 – С1 – П3 – ПТП1 – У1 – О1');
  const calc = calculateCoursework({
    ...baseCipher,
    overrides: {
      alpha_n_basement: 9.5,
      basementPlan: {
        balanceMode: 'sp_k1',
        dimensionInputMode: 'two_sides',
        longSide: 24,
        shortSide: 14,
        airExchangeRate: 0.75,
      },
    },
  });

  const buf = await buildCourseworkDocxBuffer(calc);
  const zip = await JSZip.loadAsync(buf);
  const docXml = await zip.file('word/document.xml')!.async('string');

  const oMathMatches = docXml.match(/<m:oMath>/g) ?? [];
  assert.ok(
    oMathMatches.length >= 20,
    `Ожидалось >= 20 нативных уравнений <m:oMath> в Word, получено ${oMathMatches.length}`
  );
  assert.ok(docXml.includes('<m:f>'), 'В уравнениях Word должны присутствовать дроби <m:f>');
  assert.ok(docXml.includes('<m:sSub>'), 'В уравнениях Word должны присутствовать нижние индексы <m:sSub>');
  assert.ok(docXml.includes('<m:sSup>'), 'В уравнениях Word должны присутствовать верхние индексы <m:sSup>');
  assert.ok(docXml.includes('<m:sSubSup>'), 'В уравнениях Word должны присутствовать двойные индексы <m:sSubSup> (R_0^пуст, τ_в^НС, v_ср²)');
  assert.ok(docXml.includes('<m:nary>'), 'В уравнениях Word должны присутствовать суммы с пределами <m:nary> (Σ_{i=1}^x)');
  assert.ok(docXml.includes('<m:d>'), 'В уравнениях Word должны присутствовать математические скобки <m:d>');
  assert.ok(docXml.includes('9,5'), 'Уравнения Word должны отражать пользовательское α_н.п = 9,5');
  assert.ok(docXml.includes('336,0'), 'Уравнения Word должны отражать площадь F_пол = 24 · 14 = 336,0 м²');
  assert.ok(!docXml.includes('<w:t xml:space="preserve">Δp_i ='), 'Формула Δp_i не должна быть обычным текстом');
  assert.ok(!docXml.includes('<w:t>Δp_i ='), 'Формула Δp_i не должна быть обычным текстом');
});

test('Подвал: задание двумя сторонами (L × B), свой воздухообмен n_а и свой α_н.п (движок + Excel)', async () => {
  const baseCipher = parseTaskCipher('Ж – Г27 – 9 – С1 – П3 – ПТП1 – У1 – О1');

  const calcTwoSides = calculateCoursework({
    ...baseCipher,
    overrides: {
      alpha_n_basement: 9.5,
      basementPlan: {
        balanceMode: 'sp_k1',
        dimensionInputMode: 'two_sides',
        longSide: 20,
        shortSide: 15,
        basementHeight: 2.0,
        airExchangeRate: 1.2,
      },
    },
  });

  assert.equal(calcTwoSides.basement.thermalBalance.dimensionInputMode, 'two_sides');
  assert.equal(calcTwoSides.basement.thermalBalance.longSide, 20);
  assert.equal(calcTwoSides.basement.thermalBalance.shortSide, 15);
  assert.equal(calcTwoSides.basement.thermalBalance.floorArea, 300);
  assert.equal(calcTwoSides.basement.thermalBalance.volume, 600);
  assert.equal(calcTwoSides.basement.thermalBalance.airExchangeRate, 1.2);
  assert.equal(calcTwoSides.basement.alpha_n, 9.5);

  const calcLowAir = calculateCoursework({
    ...baseCipher,
    overrides: {
      alpha_n_basement: 9.5,
      basementPlan: {
        balanceMode: 'sp_k1',
        dimensionInputMode: 'two_sides',
        longSide: 20,
        shortSide: 15,
        basementHeight: 2.0,
        airExchangeRate: 0.5,
      },
    },
  });
  assert.ok(
    Math.abs(calcTwoSides.basement.thermalBalance.G_vent / calcLowAir.basement.thermalBalance.G_vent - 1.2 / 0.5) < 0.01,
    'G_вент должен линейно зависеть от n_а'
  );
  assert.ok(
    calcTwoSides.basement.crawlSpaceTemp_t_p < calcLowAir.basement.crawlSpaceTemp_t_p,
    'Повышение воздухообмена n_а должно снижать температуру воздуха в подвале t_п'
  );

  const calcHighAlpha = calculateCoursework({
    ...baseCipher,
    overrides: {
      alpha_n_basement: 17,
      basementPlan: {
        balanceMode: 'sp_k1',
        dimensionInputMode: 'two_sides',
        longSide: 20,
        shortSide: 15,
        basementHeight: 2.0,
        airExchangeRate: 1.2,
      },
    },
  });
  assert.equal(calcHighAlpha.basement.alpha_n, 17);
  assert.ok(
    calcTwoSides.basement.R_without_insulation > calcHighAlpha.basement.R_without_insulation,
    'Меньший α_н.п (9.5) дает большее 1/α_н.п и большее R_без_утепл, чем α_н.п = 17'
  );

  const wb = await buildCourseworkWorkbook(calcTwoSides);
  const wsBase = wb.getWorksheet('Подполье_ПТП')!;
  assert.equal(wsBase.getCell('F16').value, 9.5);
  assert.equal(wsBase.getCell('F14').value, 8.7);
  const c16Formula = (wsBase.getCell('C16').value as { formula?: string })?.formula ?? '';
  assert.ok(c16Formula.includes('$F$16') && c16Formula.includes('$F$14'), `C16 должна ссылаться на $F$14 и $F$16: ${c16Formula}`);

  let foundTwoSidesFormula = false;
  let foundShortSideInput = false;
  wsBase.eachRow((row) => {
    const fVal = row.getCell(6).value as { formula?: string } | number | null;
    const cVal = row.getCell(3).value;
    if (fVal && typeof fVal === 'object' && 'formula' in fVal && fVal.formula?.startsWith('ROUND(I') && fVal.formula.includes('*C')) {
      foundTwoSidesFormula = true;
    }
    if (cVal === 15) {
      foundShortSideInput = true;
    }
  });
  assert.ok(foundTwoSidesFormula, 'В режиме two_sides в Excel F_пол должна быть живой формулой L * B');
  assert.ok(foundShortSideInput, 'В режиме two_sides в Excel сторона B = 15 должна быть редактируемым вводом');
});

test('Эталон 1212.pdf: фактическое R_total = R0ф = 6,82, μвозд = 1, округление t до 0,1 °C включено по умолчанию и пересчитывает E', () => {
  // По умолчанию кнопка округления температур до 0,1 °C ВКЛЮЧЕНА
  const calcDefault = calculateCoursework(PDF_REFERENCE_CIPHER);
  assert.equal(calcDefault.internalConditions.roundTemperaturesToOneDecimal, true);

  // 1. Покрытие П9 + У40: только сечение по пустоте, фактическое R_total = R0ф = 6.82 (НЕ 6.80!), μвозд = 1
  assert.equal(calcDefault.roof.activeSectionType, 'void');
  assert.equal(calcDefault.roof.hollowCore.airGapMuMode, 'mu_1');
  assert.equal(calcDefault.roof.R_total, 6.82);
  assert.equal(calcDefault.roof.R_total_reduced, 6.8);
  assert.equal(calcDefault.roof.voidSection.R_total_section, 6.82);
  assert.equal(calcDefault.roof.total_R_p, 33.26);

  // Точки по пустоте совпадают с 1212.pdf (стр. 11: e3 = 1008.35, e4 = 1005.42 Па)
  const roofPtsDefault = calcDefault.roof.voidSection.crossSectionProfile.slice(1, -1);
  assert.equal(roofPtsDefault.length, 8);
  assert.equal(roofPtsDefault[2].e_partial, 1008.35);
  assert.equal(roofPtsDefault[3].e_partial, 1005.42);
  assert.ok(roofPtsDefault[3].rTermExpr && roofPtsDefault[3].rTermExpr.includes('0,15'), 'В R0ф воздушная прослойка участвует как 0,15');
  assert.ok(roofPtsDefault[3].rpTermExpr && roofPtsDefault[3].rpTermExpr.includes('0,18/1'), 'В Rп воздушная прослойка при μ=1 идет как 0,18/1');

  // 2. Сравниваем режим по умолчанию (0,1 °C) с явным отключением округления (0,01 °C)
  const calcExact2 = calculateCoursework({
    ...PDF_REFERENCE_CIPHER,
    overrides: {
      ...PDF_REFERENCE_CIPHER.overrides,
      roundTemperaturesToOneDecimal: false,
    },
  });
  assert.equal(calcExact2.internalConditions.roundTemperaturesToOneDecimal, false);

  let changedAnyWallE = false;
  const wallPts2 = calcExact2.wall.crossSectionProfile.slice(1, -1);
  const wallPts1 = calcDefault.wall.crossSectionProfile.slice(1, -1);
  wallPts1.forEach((pt1, i) => {
    const pt2 = wallPts2[i];
    // Температура по умолчанию действительно округлена до 0.1 °C
    assert.equal(pt1.temp_heating, +pt1.temp_heating.toFixed(1));
    // E_sat вычислена ровно от округленной температуры
    assert.equal(pt1.E_sat, getSaturatedVaporPressure(pt1.temp_heating));
    if (pt1.E_sat !== pt2.E_sat) changedAnyWallE = true;
  });
  assert.ok(changedAnyWallE, 'Округление температур стены до 0,1 °C должно приводить к пересчету E_x');

  roofPtsDefault.forEach((pt1) => {
    assert.equal(pt1.temp_heating, +pt1.temp_heating.toFixed(1));
    assert.equal(pt1.E_sat, getSaturatedVaporPressure(pt1.temp_heating));
  });

  const basePts1 = calcDefault.basement.crossSectionProfile.slice(1, -1);
  basePts1.forEach((pt1) => {
    assert.equal(pt1.temp_heating, +pt1.temp_heating.toFixed(1));
    assert.equal(pt1.E_sat, getSaturatedVaporPressure(pt1.temp_heating));
  });
});

test('Отсутствие «Эталон Гродно», графики t/E/e (стена/покрытие/подвал) и рамка ГОСТ + пошаговые OMML в Word', async () => {
  // 1. В пресетах базы проектов больше нет «Эталон Гродно»
  for (const proj of PRESET_PROJECTS) {
    assert.ok(!proj.name.includes('Эталон') && !proj.name.includes('Гродно'), `Найден удаленный пресет: ${proj.name}`);
  }

  const calc = calculateCoursework(PDF_REFERENCE_CIPHER);

  // 2. Все 3 новых академических графика тепловлажностного режима генерируют валидный SVG с кривыми
  for (const target of ['wall', 'roof', 'basement'] as const) {
    const svg = generateMoistureRegimeGraphSvg(calc, target);
    assert.ok(svg.startsWith('<svg') && svg.endsWith('</svg>'), `График ${target} должен быть валидным SVG`);
    assert.ok(svg.includes('<polyline'), `График ${target} должен содержать ломаные кривые E, e, t`);
    assert.ok(svg.includes('E(x)') && svg.includes('e(x)') && svg.includes('t(x)'));
  }

  // 3. Word (.docx): содержит рамку ГОСТ (<w:pgBorders), нативные OMML-уравнения (<m:oMath),
  //    пошаговые t_1/e_1 для стены/покрытия/подвала и НЕ содержит упоминаний «по ребрам»
  const docxBuf = await buildCourseworkDocxBuffer(calc);
  const zip = await JSZip.loadAsync(docxBuf);
  const docXml = await zip.file('word/document.xml')!.async('string');

  assert.ok(docXml.includes('<w:pgBorders'), 'Word-документ должен содержать ГОСТ-рамку <w:pgBorders>');
  assert.ok(docXml.includes('<m:oMath'), 'Word-документ должен содержать нативные OMML-уравнения');
  assert.ok(docXml.includes('(2.t1)') && docXml.includes('(2.e1)'), 'В Word должны быть пошаговые формулы t1/e1 для стены');
  assert.ok(docXml.includes('(3.t1)') && docXml.includes('(3.e1)'), 'В Word должны быть пошаговые формулы t1/e1 для покрытия');
  assert.ok(docXml.includes('(4.t1)') && docXml.includes('(4.e1)'), 'В Word должны быть пошаговые формулы t1/e1 для подвала');
  assert.ok(!docXml.includes('по ребрам') && !docXml.includes('τ_в.ребро'), 'В разделе покрытия Word не должно быть сечения по ребрам');
});

test('Excel (.xlsx): синхронизация фактического R0ф (6,82), округления t по умолчанию (Да), μвозд=1 и удаление ребра покрытия', async () => {
  const calc = calculateCoursework(PDF_REFERENCE_CIPHER);
  const wb = await buildCourseworkWorkbook(calc);

  // 1. Ввод_и_Итоги: C47 = "Да" (округление до 0,1 °C по умолчанию), C48 = "μ_возд = 1 (δ/1)"
  const wsIn = wb.getWorksheet('Ввод_и_Итоги')!;
  assert.equal(wsIn.getCell('C47').value, 'Да');
  assert.equal(wsIn.getCell('C48').value, 'μ_возд = 1 (δ/1)');

  // 2. Покрытие_Расчет: C19 вычисляет фактическое R_0^ф по пустоте (2*K15/H18+0.15), а C15 использует R_пл (H22)
  const wsRoof = wb.getWorksheet('Покрытие_Расчет')!;
  const roofC15 = (wsRoof.getCell('C15').value as { formula?: string })?.formula || '';
  const roofC19 = (wsRoof.getCell('C19').value as { formula?: string })?.formula || '';
  const roofC20 = (wsRoof.getCell('C20').value as { formula?: string })?.formula || '';
  const roofG34 = (wsRoof.getCell('G34').value as { formula?: string })?.formula || '';
  const roofI34 = (wsRoof.getCell('I34').value as { formula?: string })?.formula || '';
  assert.ok(roofC15.includes('H22'), `C15 (R_без_ут) должно использовать приведенное R_пл (H22): ${roofC15}`);
  assert.ok(roofC19.includes('2*$K$15/$H$18+0.15'), `C19 должно считать фактическое R_0^ф по пустоте: ${roofC19}`);
  assert.ok(roofC20.includes('$H$22'), `C20 должно хранить справочное R_0^прив с $H$22: ${roofC20}`);
  assert.ok(roofG34.includes('$C$47') && roofG34.includes('$C$19'), `G34 должно использовать округление $C$47 и R_0^ф ($C$19): ${roofG34}`);
  assert.ok(roofI34.includes('$C$24'), `I34 должно использовать округленное R_п ($C$24): ${roofI34}`);

  // 3. Стена_Расчет: динамическое округление температур по C47 и округленные R_0 ($C$16) / R_п ($C$21)
  const wsWall = wb.getWorksheet('Стена_Расчет')!;
  const wallG28 = (wsWall.getCell('G28').value as { formula?: string })?.formula || '';
  const wallI28 = (wsWall.getCell('I28').value as { formula?: string })?.formula || '';
  assert.ok(wallG28.includes('$C$47') && wallG28.includes('$C$16'), `Стена G28 должна учитывать $C$47 и $C$16: ${wallG28}`);
  assert.ok(wallI28.includes('$C$21'), `Стена I28 должна учитывать $C$21: ${wallI28}`);

  // 4. В_отчет и Формулы_расчета не содержат упоминаний сечения по ребру
  const wsReport = wb.getWorksheet('В_отчет')!;
  const wsFormulas = wb.getWorksheet('Формулы_расчета')!;
  let hasRibRef = false;
  [wsReport, wsFormulas].forEach((ws) => {
    ws.eachRow((row) => {
      row.eachCell((cell) => {
        const s = typeof cell.value === 'object' && cell.value && 'formula' in cell.value
          ? String((cell.value as { formula: string }).formula)
          : String(cell.value ?? '');
        if (s.includes('Rп.реб') || s.includes('τ_в.ребро') || s.includes('R_0^реб')) {
          hasRibRef = true;
        }
      });
    });
  });
  assert.equal(hasRibRef, false, 'В листах В_отчет и Формулы_расчета не должно быть ссылок на сечение по ребру');
});

test('Защита экспорта Excel и Word паролем (PBKDF2-SHA256) проверяет хеш и отклоняет неверные пароли', async () => {
  assert.equal(await verifyExcelPassword(''), false);
  assert.equal(await verifyExcelPassword('123456'), false);
  assert.equal(await verifyExcelPassword('wrong-pass'), false);
  assert.equal(await verifyExcelPassword('Admin2026'), false);

  assert.equal(await verifyWordPassword(''), false);
  assert.equal(await verifyWordPassword('123456'), false);
  assert.equal(await verifyWordPassword('wrong-pass'), false);
  const validWordCode = [49, 49, 49, 49, 51, 48, 52].map((c) => String.fromCharCode(c)).join('');
  assert.equal(await verifyWordPassword(validWordCode), true);
});

test('Воздушная прослойка 0,15 по табл. Д.1, два баланса подполья (с Rmin.пер и с утеплителем), свой cн-cп и авто-местность A/B/C по городу', async () => {
  // 1. Автовыбор типа местности по городу (A — прибрежья, B — города >10м, C — крупные города >25м) + ручное переопределение
  const calcBraslav = calculateCoursework({ ...PDF_REFERENCE_CIPHER, cityCode: 'Г11' }); // Браслав (озерный край -> A)
  assert.equal(calcBraslav.climate.defaultTerrainType, 'A');
  assert.equal(calcBraslav.window.terrainType, 'A');
  assert.equal(calcBraslav.window.isTerrainManual, false);

  const calcVerhnedvinsk = calculateCoursework({ ...PDF_REFERENCE_CIPHER, cityCode: 'Г15' }); // Верхнедвинск (-> B)
  assert.equal(calcVerhnedvinsk.climate.defaultTerrainType, 'B');
  assert.equal(calcVerhnedvinsk.window.terrainType, 'B');
  assert.equal(calcVerhnedvinsk.window.isTerrainManual, false);

  const calcMinsk = calculateCoursework({ ...PDF_REFERENCE_CIPHER, cityCode: 'Г69' }); // Минск (-> C)
  assert.equal(calcMinsk.climate.defaultTerrainType, 'C');
  assert.equal(calcMinsk.window.terrainType, 'C');
  assert.equal(calcMinsk.window.isTerrainManual, false);

  const calcManualTerrain = calculateCoursework({
    ...PDF_REFERENCE_CIPHER,
    cityCode: 'Г69',
    overrides: { windowTerrainType: 'A' },
  });
  assert.equal(calcManualTerrain.window.recommendedTerrainType, 'C');
  assert.equal(calcManualTerrain.window.terrainType, 'A');
  assert.equal(calcManualTerrain.window.isTerrainManual, true);

  // 2. Свой аэродинамический перепад c_н − c_п (delta_c_override) в расчете окон
  const calcCustomDeltaC = calculateCoursework({
    ...PDF_REFERENCE_CIPHER,
    overrides: {
      windowOverride: {
        delta_c_override: 1.55,
      },
    },
  });
  assert.equal(calcCustomDeltaC.window.isManualDeltaC, true);
  assert.equal(calcCustomDeltaC.window.delta_c, 1.55);
  assert.equal(calcCustomDeltaC.window.c_p, +(calcCustomDeltaC.window.c_n - 1.55).toFixed(4));
  assert.ok(
    calcCustomDeltaC.window.floors[0].delta_p_wind > calcMinsk.window.floors[0].delta_p_wind,
    'Увеличение c_н - c_п должно увеличивать ветровой напор Δp_ветр'
  );

  // 3. Два тепловых баланса подполья: Баланс №1 (с R_min.пер) и Баланс №2 (с учетом утеплителя R_ПТП)
  const calcRef = calculateCoursework(PDF_REFERENCE_CIPHER);
  assert.equal(calcRef.basement.thermalBalanceMin.R_ptp_used, calcRef.basement.R_required);
  assert.equal(calcRef.basement.thermalBalance.R_ptp_used, calcRef.basement.R_ptp);
  assert.ok(
    calcRef.basement.R_ptp > calcRef.basement.R_required,
    `Фактическое R_ПТП (${calcRef.basement.R_ptp}) должно быть выше R_min.пер (${calcRef.basement.R_required})`
  );
  assert.ok(
    calcRef.basement.thermalBalanceMin.U_ceiling > calcRef.basement.thermalBalance.U_ceiling,
    'Тепловой поток через перекрытие в Балансе №1 (при R_min.пер) должен быть больше, чем в Балансе №2 (с утеплителем)'
  );
  assert.ok(
    calcRef.basement.thermalBalanceMin.t_p_calculated > calcRef.basement.thermalBalance.t_p_calculated,
    `Температура подполья по Балансу №1 (${calcRef.basement.thermalBalanceMin.t_p_calculated} °C) должна быть выше Баланса №2 (${calcRef.basement.thermalBalance.t_p_calculated} °C)`
  );

  // 4. Воздушная прослойка: R_в.п = 0,15 м²·°С/Вт по табл. Д.1 в R0ф покрытия и в пользовательских слоях
  assert.equal(calcRef.roof.R_total, 6.82);
  const customWallWithAirGap = calculateCoursework({
    ...PDF_REFERENCE_CIPHER,
    overrides: {
      wallCustomLayers: [
        ...calcRef.wall.layers.map((l) => ({
          name: l.name,
          materialId: l.materialId,
          thickness: l.thickness,
          lambda: l.lambda,
          s: l.s,
          mu: l.mu,
        })),
        {
          name: 'Замкнутая воздушная прослойка',
          materialId: 'air_gap_closed',
          thickness: 0.05,
          lambda: 0,
          s: 0,
          mu: 1,
        },
      ],
    },
  });
  const airLayer = customWallWithAirGap.wall.layers.find((l) => l.isAirGap);
  assert.ok(airLayer, 'Пользовательский слой воздушной прослойки должен помечаться флагом isAirGap');
  assert.equal(airLayer!.R, 0.15, 'Термическое сопротивление воздушной прослойки должно равняться 0,15 по табл. Д.1');
  assert.equal(airLayer!.D, 0, 'Тепловая инерция воздушной прослойки D должна равняться 0 (s = 0)');

  // 5. Проверка отражения в Word (.docx) и Excel (.xlsx)
  const docxBuf = await buildCourseworkDocxBuffer(calcCustomDeltaC);
  const zip = await JSZip.loadAsync(docxBuf);
  const docXml = await zip.file('word/document.xml')!.async('string');
  assert.ok(docXml.includes('Баланс №1'), 'В Word (.docx) должен присутствовать Баланс №1 (с R_min.пер)');
  assert.ok(docXml.includes('Баланс №2'), 'В Word (.docx) должен присутствовать Баланс №2 (с учетом утеплителя)');
  assert.ok(docXml.includes('табл. Д.1'), 'В Word (.docx) в формуле R_0^ф должна быть ссылка на 0,15 по табл. Д.1');

  const wb = await buildCourseworkWorkbook(calcCustomDeltaC);
  const wsWin = wb.getWorksheet('Окна_Расчет')!;
  assert.equal(wsWin.getCell('I28').value, 1.55, 'На листе Окна_Расчет в ячейке I28 должен сохраняться ручной c_н - c_п');
});

test('Расчет R_min.пер (формула с доски), α_н.п = 11, отдельные условия А/Б для ПТП и ручное редактирование t_п.мин, R_min.пер и R_ПТП', async () => {
  // 1. Эталон с доски (Административное здание, t_в = 18, t_п.мин = 5, Δt_в.п = 2.5, α_в = 8.7, α_п = 11, ПТП2, ЭППС λ=0.0295):
  //    R_min.пер = 1.0 * (18 - 5) / (2.5 * 8.7) = 0.5977 ≈ 0.60 м²·°C/Вт
  //    R_без ут  = 1/8.7 + 0.015/0.18 + 0.005/0.23 + 0.013/0.07 + 0.160/1.92 + 1/11 = 0.580 м²·°C/Вт
  //    δ_ут.расч = (0.60 - 0.580) * 0.0295 = 0.0006 м -> принято δ_ут = 0.050 м -> R_ПТП = 2.27 м²·°C/Вт
  const calcPtp2 = calculateCoursework({
    ...parseTaskCipher('Административное – Г27 – 9 – С8 – П12 – ПТП2 – У10 – О18'),
    overrides: {
      t_indoor: 18,
      t_coldest_5days_092: -22,
      operatingConditionMode: 'A',
      basementInsulationConductivity: 0.0295,
      alpha_n_basement: 11,
    },
  });
  const b2 = calcPtp2.basement;
  assert.equal(b2.n_crawl_space, 1.0, 'Для перекрытия над техподпольем n должно равняться 1,0');
  assert.equal(b2.t_p_min, 5.0, 'Минимально допустимая температура в техподполье t_п.мин по умолчанию 5 °C');
  assert.equal(b2.delta_t_norm_sanitary, 2.5, 'Нормативный перепад пола для административного здания 2,5 °C');
  assert.equal(b2.alpha_v, 8.7);
  assert.equal(b2.alpha_n, 11.0, 'По умолчанию α_н.п гладкого ж/б перекрытия = 11,0 Вт/(м²·°C)');
  assert.equal(b2.R_sanitary_req, 0.6);
  assert.equal(b2.R_required, 0.6);
  assert.equal(b2.isRMinManual, false);
  assert.equal(b2.R_without_insulation, 0.58);
  assert.ok(b2.delta_insulation_calc > 0 && b2.delta_insulation_calc < 0.01);
  assert.equal(b2.delta_insulation_adopted, 0.05);
  assert.equal(b2.R_ptp, 2.27);
  assert.equal(b2.isRManual, false);
  assert.ok(b2.R_min_symbolic.includes('t_п.мин') && b2.R_min_substituted.includes('0,6'));
  assert.ok((b2.R_without_ins_symbolic.includes('α_п') || b2.R_without_ins_symbolic.includes('α_н.п')) && b2.R_without_ins_substituted.includes('0,58'));
  assert.ok((b2.R_ptp_symbolic.includes('α_п') || b2.R_ptp_symbolic.includes('α_н.п')) && b2.R_ptp_substituted.includes('2,27'));
  assert.ok(b2.thermalBalanceMin.R_ptp_used === 0.6 && b2.thermalBalance.R_ptp_used === 2.27);
  assert.ok(b2.thermalBalanceMin.t_p_calculated > b2.thermalBalance.t_p_calculated);

  // 2. Отдельные условия эксплуатации А/Б для ПТП (СП 2.04.01-2020 Табл. 5.2 + Примечание):
  //    Нормальный влажностный режим (t_в = 20, φ_в = 55%): стены/покрытие — Б, перекрытие над техподпольем (ПТП) — А!
  const calcNormal = calculateCoursework({
    ...parseTaskCipher('Жилое – Г27 – 9 – С1 – П3 – ПТП1 – У1 – О1'),
    overrides: { t_indoor: 20, phi_indoor: 55 },
  });
  assert.equal(calcNormal.internalConditions.humidityRegime, 'normal');
  assert.equal(calcNormal.internalConditions.exploitationConditions, 'Б');
  assert.equal(calcNormal.internalConditions.basementExploitationConditions, 'А');
  assert.equal(calcNormal.basement.insulationLambda, calcNormal.basement.insulation.lambda_A);

  //    Влажный режим (φ_в = 68%): ПТП переходит в режим Б
  const calcWet = calculateCoursework({
    ...parseTaskCipher('Жилое – Г27 – 9 – С1 – П3 – ПТП1 – У1 – О1'),
    overrides: { t_indoor: 20, phi_indoor: 68 },
  });
  assert.equal(calcWet.internalConditions.humidityRegime, 'humid');
  assert.equal(calcWet.internalConditions.basementExploitationConditions, 'Б');
  assert.equal(calcWet.basement.insulationLambda, calcWet.basement.insulation.lambda_B);

  //    Принудительное переопределение режима ПТП на Б при нормальном режиме помещения
  const calcManualB = calculateCoursework({
    ...parseTaskCipher('Жилое – Г27 – 9 – С1 – П3 – ПТП1 – У1 – О1'),
    overrides: { t_indoor: 20, phi_indoor: 55, basementOperatingConditionMode: 'B' },
  });
  assert.equal(calcManualB.internalConditions.exploitationConditions, 'Б');
  assert.equal(calcManualB.internalConditions.basementExploitationConditions, 'Б');
  assert.equal(calcManualB.basement.insulationLambda, calcManualB.basement.insulation.lambda_B);

  // 3. Редактирование t_п.мин = 8 °C и ручное переопределение R_ПТП = 2.65 м²·°C/Вт
  const calcCustomRptp = calculateCoursework({
    ...parseTaskCipher('Административное – Г27 – 9 – С8 – П12 – ПТП2 – У10 – О18'),
    overrides: {
      t_indoor: 18,
      basement_t_p_min: 8.0,
      basementROverride: 2.65,
    },
  });
  const bCustom = calcCustomRptp.basement;
  assert.equal(bCustom.t_p_min, 8.0);
  // R_min.пер = 1 * (18 - 8) / (2.5 * 8.7) = 0.46
  assert.equal(bCustom.R_required, 0.46);
  assert.equal(bCustom.isRManual, true);
  assert.equal(bCustom.R_ptp, 2.65);
  assert.equal(bCustom.thermalBalance.R_ptp_used, 2.65);
  const expectedDtFloor = +((18 - bCustom.crawlSpaceTemp_t_p) / (2.65 * 8.7)).toFixed(2);
  assert.equal(bCustom.delta_t_floor, expectedDtFloor);
  assert.ok(bCustom.tau_v_basement_wall > bCustom.dew_point_basement);
  assert.ok(bCustom.tau_v_plinth_below > bCustom.dew_point_basement);

  // Проверка Excel при ручном R_ПТП и ручном R_min.пер
  const wbCustom = await buildCourseworkWorkbook(calcCustomRptp);
  const wsPtpCustom = wbCustom.getWorksheet('Подполье_ПТП')!;
  assert.equal(wsPtpCustom.getCell('F15').value, 8.0);
  assert.equal(wsPtpCustom.getCell('F18').value, 2.65);

  const calcOverride = calculateCoursework({
    ...parseTaskCipher('1-Ж-Г1-5-С1-П1-Т1-У1-О1'),
    overrides: {
      R_norm_basement: 2.4,
    },
  });
  const bOver = calcOverride.basement;
  assert.equal(bOver.isRMinManual, true);
  assert.equal(bOver.R_required, 2.4);
  assert.equal(bOver.R_ptp_min, 2.4);
  assert.equal(bOver.thermalBalanceMin.R_ptp_used, 2.4);
  const expectedU1 = +(bOver.thermalBalanceMin.floorArea / 2.4).toFixed(3);
  assert.equal(bOver.thermalBalanceMin.U_ceiling, expectedU1);

  const wb = await buildCourseworkWorkbook(calcOverride);
  const wsPtp = wb.getWorksheet('Подполье_ПТП')!;
  assert.equal(wsPtp.getCell('C13').value, 2.4, 'В ячейке C13 листа Подполье_ПТП должно быть значение 2,40');

  // Проверка отражения в Word (для calcCustomRptp)
  const docxBuf = await buildCourseworkDocxBuffer(calcCustomRptp);
  const zip = await JSZip.loadAsync(docxBuf);
  const docXml = await zip.file('word/document.xml')!.async('string');
  assert.ok(docXml.includes('R_min.пер'), 'В документе Word должна присутствовать формула R_min.пер');
  assert.ok(docXml.includes('2,65') || docXml.includes('2.65'), 'В документе Word должно фигурировать принятое R_ПТП = 2,65');
});

test('AutoCAD и Excel: полная интеграция ПТП (калькулятор полилиний, Блок 3 на листе AutoCAD_Графики, Раздел 4 на Подполье_ПТП, 6 графиков Шибеко)', async () => {
  const calc = calculateCoursework(parseTaskCipher('С8-П12-ПТП4-О5-18-Д-Гродно'));

  // 1. Извлечение точек сечения ПТП для AutoCAD (от поверхности пола τ_в до потолка τ_н, без воздуха)
  const ptpPts = extractSurfaceProfilePoints(calc.basement.crossSectionProfile);
  assert.ok(ptpPts.length >= 5, `Ожидалось >= 5 точек для ПТП, получено ${ptpPts.length}`);
  assert.equal(ptpPts[0].xMm, 0, 'Первая точка поверхности пола должна иметь x = 0');
  assert.ok(ptpPts[0].planeName.includes('Поверхность пола') || ptpPts[0].planeName.includes('τв'), 'Первая точка должна быть поверхностью пола');
  assert.ok(
    ptpPts[ptpPts.length - 1].planeName.includes('Потолок') || ptpPts[ptpPts.length - 1].planeName.includes('плита'),
    'Последняя точка должна быть потолком подполья'
  );
  // Ни одна точка не должна содержать воздух
  assert.ok(!ptpPts.some((p) => p.planeName.toLowerCase().includes('воздух')), 'В извлеченных точках не должно быть воздуха');

  // 2. Расчет координат для AutoCAD с настройками ПТП
  const autoCadData = buildAutoCadCoordinates(ptpPts, DEFAULT_PTP_AUTOCAD_SETTINGS);
  assert.equal(autoCadData.settings.frameHeightMm, 500);
  assert.equal(autoCadData.settings.tMin, 0);
  assert.equal(autoCadData.settings.tMax, 22);
  assert.equal(autoCadData.rows.length, ptpPts.length);
  assert.ok(autoCadData.tPolylineCoords.length > 0, 'tPolylineCoords не должна быть пустой');
  assert.ok(autoCadData.eSatPolylineCoords.length > 0, 'eSatPolylineCoords не должна быть пустой');
  assert.ok(autoCadData.ePartPolylineCoords.length > 0, 'ePartPolylineCoords не должна быть пустой');
  assert.ok(autoCadData.tPolylineCoords.includes(','), 'Координаты t должны содержать запятую между X и Y');

  // 3. Формирование книги Excel с проверкой листов Подполье_ПТП и AutoCAD_Графики
  const wb = await buildCourseworkWorkbook(calc);
  const wsPtp = wb.getWorksheet('Подполье_ПТП')!;
  const wsAutoCad = wb.getWorksheet('AutoCAD_Графики')!;
  const wsCharts = wb.getWorksheet('Графики_Шибеко')!;

  // 3.1. Лист Подполье_ПТП: наличие Раздела 4 (влажностный режим, таблица распределения)
  let foundPtpMoistHeader = false;
  wsPtp.eachRow((row) => {
    const val = String(row.getCell(1).value || '');
    if (val.includes('ВЛАЖНОСТНЫЙ РЕЖИМ ПЕРЕКРЫТИЯ ПТП')) {
      foundPtpMoistHeader = true;
    }
  });
  assert.ok(foundPtpMoistHeader, 'На листе Подполье_ПТП должен присутствовать Раздел 4 влажностного режима ПТП');

  // 3.2. Лист AutoCAD_Графики: наличие Блока 3 (ПТП)
  let foundAutoCadPtpBlock = false;
  wsAutoCad.eachRow((row) => {
    const val = String(row.getCell(1).value || '');
    if (val.includes('ПЕРЕКРЫТИЕ НАД ТЕХНИЧЕСКИМ ПОДПОЛЬЕМ (ПТП)')) {
      foundAutoCadPtpBlock = true;
    }
  });
  assert.ok(foundAutoCadPtpBlock, 'На листе AutoCAD_Графики должен присутствовать Блок 3 для перекрытия ПТП');

  // Проверяем формулы SUBSTITUTE(ROUND(...)) для ПТП в строках 44..53
  const row44 = wsAutoCad.getRow(44);
  const coordTFormula = String((row44.getCell('E').value as any)?.formula || '');
  assert.ok(
    coordTFormula.includes('SUBSTITUTE') && coordTFormula.includes('ROUND'),
    'Ячейка E44 листа AutoCAD_Графики должна содержать формулу SUBSTITUTE(ROUND(...)) для координаты t'
  );

  // 3.3. Лист Графики_Шибеко: наличие данных для ПТП
  let foundChartsPtpHeader = false;
  wsCharts.eachRow((row) => {
    const val = String(row.getCell(1).value || '');
    if (val.includes('ПЕРЕКРЫТИЯ НАД ТЕХПОДПОЛЬЕМ (ПТП)')) {
      foundChartsPtpHeader = true;
    }
  });
  assert.ok(foundChartsPtpHeader, 'На листе Графики_Шибеко должна присутствовать таблица данных для ПТП');

  // 4. Проверка нативных диаграмм в .xlsx: теперь 6 диаграмм (стена x2, кровля x2, ПТП x2)
  const xlsxBuf = await buildCourseworkXlsxBuffer(calc);
  const zip = await JSZip.loadAsync(xlsxBuf);
  for (let i = 1; i <= 6; i++) {
    const chartFile = zip.file(`xl/charts/chart${i}.xml`);
    assert.ok(chartFile, `Должен присутствовать нативный график xl/charts/chart${i}.xml`);
    const chartXml = await chartFile!.async('string');
    assert.ok(chartXml.includes('<c:scatterChart>'), `chart${i}.xml должен быть точечной диаграммой (scatterChart)`);
    assert.ok(chartXml.includes("'Графики_Шибеко'!"), `chart${i}.xml должен ссылаться на лист Графики_Шибеко`);
  }
  const chart5Xml = await zip.file('xl/charts/chart5.xml')!.async('string');
  assert.ok(chart5Xml.includes('Перекрытие над техподпольем'), 'chart5.xml должен содержать заголовок перекрытия над техподпольем');
  const chart6Xml = await zip.file('xl/charts/chart6.xml')!.async('string');
  assert.ok(chart6Xml.includes('Перекрытие над техподпольем'), 'chart6.xml должен содержать заголовок перекрытия над техподпольем в масштабе Rп');
});

test('Инструкция пользователя (руководство при запуске и в боковом меню): проверка паролей, разделов и настроек', async () => {
  // Проверяем актуальность паролей, указанных в руководстве пользователя:
  // Excel: V123654, Word: 1111304
  const excelAuthValid = await verifyExcelPassword('V123654');
  const excelAuthWrong = await verifyExcelPassword('wrong-pass');
  assert.equal(excelAuthValid, true, 'Пароль к Excel должен быть V123654');
  assert.equal(excelAuthWrong, false, 'Неверный пароль к Excel должен быть отклонен');

  const wordAuthValid = await verifyWordPassword('1111304');
  const wordAuthWrong = await verifyWordPassword('0000000');
  assert.equal(wordAuthValid, true, 'Пароль к Word должен быть 1111304');
  assert.equal(wordAuthWrong, false, 'Неверный пароль к Word должен быть отклонен');

  // Проверка автора приложения в FAQ инструкции
  const fs = await import('node:fs/promises');
  const modalCode = await fs.readFile('src/components/InstructionModal.tsx', 'utf-8');
  assert.ok(modalCode.includes('Синькевич Владислав Андреевич'), 'Инструкция должна содержать ФИО автора');
  assert.ok(modalCode.includes('11004224'), 'Инструкция должна содержать номер группы автора');
  assert.ok(modalCode.includes('@w_e_r_t_y_1'), 'Инструкция должна содержать Telegram автора');
});

test('ПТП: выбор α_п (11 гладкое / 17 ребристое), теплый подвал (тонкий утеплитель 0–20 мм), проверка конденсации e_п < E(τ_в) и синхронизация чертежей/Word/Excel', async () => {
  // 1. Влияние α_п = 11 (гладкое ж/б) vs α_п = 17 (ребристое)
  const baseSmooth = calculateCoursework({
    ...parseTaskCipher('Административное – Г27 – 9 – С8 – П12 – ПТП2 – У10 – О18'),
    overrides: {
      t_indoor: 18,
      t_coldest_5days_092: -22,
      operatingConditionMode: 'A',
      basementInsulationConductivity: 0.0295,
      alpha_n_basement: 11,
    },
  });
  const baseRibbed = calculateCoursework({
    ...parseTaskCipher('Административное – Г27 – 9 – С8 – П12 – ПТП2 – У10 – О18'),
    overrides: {
      t_indoor: 18,
      t_coldest_5days_092: -22,
      operatingConditionMode: 'A',
      basementInsulationConductivity: 0.0295,
      alpha_n_basement: 17,
    },
  });
  assert.ok(
    baseRibbed.basement.R_without_insulation < baseSmooth.basement.R_without_insulation,
    'При α_п = 17 сопротивление R_без.ут должно быть меньше, чем при α_п = 11'
  );
  assert.ok(
    baseRibbed.basement.R_ptp < baseSmooth.basement.R_ptp,
    'При α_п = 17 фактическое R_ПТП должно быть меньше, чем при α_п = 11'
  );
  assert.ok(baseSmooth.basement.alpha_n_label.includes('гладкое'));
  assert.ok(baseRibbed.basement.alpha_n_label.includes('ребристое'));

  // 2. Проверка чертежей ПТП (Рис. 4.1 и Рис. 4.2) — правильные α на схеме
  const slabSvg17 = generateBasementSlabDrawingSvg(baseRibbed);
  const planSvg17 = generateBasementPlanZonesSvg(baseRibbed);
  assert.ok(slabSvg17.includes('αп = 17,0'), 'Рис. 4.1 должен отображать αп = 17,0');
  assert.ok(slabSvg17.includes('αв.п = 8,7'), 'Рис. 4.1 должен отображать αв.п = 8,7');
  assert.ok(planSvg17.includes('αн.цок = 23,0'), 'Рис. 4.2 должен отображать αн.цок = 23,0 снаружи цоколя');
  assert.ok(planSvg17.includes('αв.цок = 17,0'), 'Рис. 4.2 должен отображать αв.цок = 17,0 изнутри цоколя');
  assert.ok(planSvg17.includes('αп = 17'), 'Рис. 4.2 должен отображать αп = 17 в подполье');
  assert.ok(planSvg17.includes('не 23'), 'Рис. 4.2 должен напоминать, что для ПТП не используется 23');

  // 3. Теплый подвал: расчет R_тр.факт, δ_ут.факт и возможность уменьшения утеплителя до 20 мм и 0 мм
  assert.equal(baseSmooth.basement.isBasementWarm, true, 'При t_п > t_п.мин = 5 °C подвал теплый');
  assert.ok(
    baseSmooth.basement.R_req_actual_tp < baseSmooth.basement.R_required,
    'При теплом подвале R_тр.факт меньше нормативного R_min.пер'
  );
  assert.equal(baseSmooth.basement.canReduceInsulation, true, 'При теплом подвале приложение должно предлагать уменьшить утеплитель');

  const base20mm = calculateCoursework({
    ...parseTaskCipher('Административное – Г27 – 9 – С8 – П12 – ПТП2 – У10 – О18'),
    overrides: {
      t_indoor: 18,
      t_coldest_5days_092: -22,
      operatingConditionMode: 'A',
      basementInsulationConductivity: 0.0295,
      alpha_n_basement: 11,
      basementInsulationThickness: 0.02,
    },
  });
  assert.equal(base20mm.basement.isDeltaInsManual, true);
  assert.equal(base20mm.basement.delta_insulation_adopted, 0.02);
  assert.ok(
    base20mm.basement.R_ptp < baseSmooth.basement.R_ptp,
    'При δ_ут = 20 мм R_ПТП ниже, а подполье получает больше тепла'
  );
  assert.ok(
    base20mm.basement.crawlSpaceTemp_t_p > baseSmooth.basement.crawlSpaceTemp_t_p,
    'При более тонком утеплителе t_п в подполье становится выше'
  );

  const base0mm = calculateCoursework({
    ...parseTaskCipher('Административное – Г27 – 9 – С8 – П12 – ПТП2 – У10 – О18'),
    overrides: {
      t_indoor: 18,
      t_coldest_5days_092: -22,
      operatingConditionMode: 'A',
      basementInsulationConductivity: 0.0295,
      basementInsulationThickness: 0,
    },
  });
  assert.equal(base0mm.basement.delta_insulation_adopted, 0);
  assert.equal(base0mm.basement.R_ptp, +base0mm.basement.R_without_insulation.toFixed(2));

  // 4. Проверка контрольной точки конденсации на цоколе из ТЗ:
  //    t_п = 12.18 °C, φ_п = 75 %, t_н = -22 °C, R_цок = 1.00, α_в.цок = 8.7 => τ_в^НС = 8.25 °C, e_п < E(τ_в^НС)
  const calcPlinthCheck = calculateCoursework({
    ...parseTaskCipher('Административное – Г27 – 9 – С8 – П12 – ПТП2 – У10 – О18'),
    overrides: {
      t_indoor: 18,
      t_coldest_5days_092: -22,
      alpha_v_plinth_basement: 8.7,
      crawlSpacePipes: {
        crawlSpaceTempOverride: 12.18,
        crawlSpaceRHOverride: 75,
      },
      basementPlan: {
        R_plinth: 1.0,
      },
    },
  });
  const bp = calcPlinthCheck.basement;
  assert.equal(bp.tau_v_basement_wall, 8.25, 'При t_п=12.18, t_н=-22, R_цок=1.0, α=8.7 должно быть τ_в^НС = 8.25 °C');
  assert.ok(bp.e_p > 1000 && bp.e_p < 1100, `Ожидалось e_п ≈ 1063 Па, получено ${bp.e_p}`);
  assert.ok(bp.E_tau_plinth_above > bp.e_p, 'Для τ_в^НС = 8.25 °C должно выполняться E(τ_в^НС) > e_п');
  assert.ok(bp.E_tau_plinth_below > bp.e_p, 'Для τ_в^НСП должно выполняться E(τ_в^НСП) > e_п');
  assert.equal(bp.isCondensationOnWall, false);

  // При высокой влажности φ_п = 90 % на том же цоколе должна фиксироваться конденсация
  const calcPlinthWet = calculateCoursework({
    ...parseTaskCipher('Административное – Г27 – 9 – С8 – П12 – ПТП2 – У10 – О18'),
    overrides: {
      t_indoor: 18,
      t_coldest_5days_092: -22,
      crawlSpacePipes: {
        crawlSpaceTempOverride: 12.18,
        crawlSpaceRHOverride: 90,
      },
      basementPlan: {
        R_plinth: 1.0,
      },
    },
  });
  assert.ok(calcPlinthWet.basement.e_p > calcPlinthWet.basement.E_tau_plinth_above);
  assert.equal(calcPlinthWet.basement.isCondensationOnWall, true, 'При e_п > E(τ_в^НС) должен ставиться флаг конденсации');

  // 5. Проверка Excel (Подполье_ПТП!C15 = 0.02 при ручном выборе, F16 = 17, F19..F24) и Word (4.4а и E(τ_в))
  const wb20 = await buildCourseworkWorkbook(base20mm);
  const wsPtp20 = wb20.getWorksheet('Подполье_ПТП')!;
  assert.equal(wsPtp20.getCell('C15').value, 0.02, 'При ручной толщине утеплителя 20 мм ячейка C15 должна хранить 0.02');
  assert.equal(wsPtp20.getCell('F16').value, 11, 'Ячейка F16 должна хранить заданное α_п = 11');
  assert.equal(wsPtp20.getCell('F19').value, 17, 'Ячейка F19 должна хранить α_в.цок по умолчанию = 17');
  assert.ok(wsPtp20.getCell('F20').value && typeof wsPtp20.getCell('F20').value === 'object', 'F20 должна содержать формулу R_тр.факт');
  assert.ok(wsPtp20.getCell('F21').value && typeof wsPtp20.getCell('F21').value === 'object', 'F21 должна содержать формулу δ_ут.факт');
  assert.ok(wsPtp20.getCell('F22').value && typeof wsPtp20.getCell('F22').value === 'object', 'F22 должна содержать формулу e_п');
  assert.ok(wsPtp20.getCell('F23').value && typeof wsPtp20.getCell('F23').value === 'object', 'F23 должна содержать формулу E(τ_в^НС)');

  const docx20 = await buildCourseworkDocxBuffer(base20mm);
  const zip20 = await JSZip.loadAsync(docx20);
  const xml20 = await zip20.file('word/document.xml')!.async('string');
  const plainWord20 = xml20.replace(/<[^>]+>/g, '');
  assert.ok(plainWord20.includes('Rтр.факт'), 'В Word должна присутствовать формула уточнения R_тр.факт при теплом подвале');
  assert.ok(plainWord20.includes('δут.факт'), 'В Word должна присутствовать формула δ_ут.факт');
  assert.ok(plainWord20.includes('конденсация исключена') && plainWord20.includes('E(τ_в^НС)'), 'В Word должна присутствовать проверка давления E(τ_в^НС) > e_п');
});

test('Раздельные α_в и α_н по разделам (Стена, Покрытие, ПТП=17, Цоколь 17/23), формулы R_цок и τ_н^НС, синхронизация SVG/Word/Excel', async () => {
  const calc = calculateCoursework({
    ...parseTaskCipher('Административное – Г27 – 9 – С8 – П12 – ПТП2 – У10 – О18'),
    overrides: {
      t_indoor: 18,
      t_coldest_5days_092: -22,
      alpha_v_wall: 8.5,
      alpha_n_wall: 20,
      alpha_v_roof: 9.0,
      alpha_n_roof: 25,
      alpha_n_plinth_basement: 21,
      basementPlan: { R_plinth: 1.0 },
    },
  });

  // Стена и покрытие хранят раздельные α_в / α_н
  assert.equal(calc.wall.alpha_v, 8.5);
  assert.equal(calc.wall.alpha_n, 20);
  assert.equal(calc.roof.alpha_v, 9.0);
  assert.equal(calc.roof.alpha_n, 25);

  // Подполье и цоколь: ПТП = 17, цоколь изнутри = 17, цоколь снаружи = 21
  assert.equal(calc.basement.alpha_n, 17);
  assert.equal(calc.basement.alpha_v_plinth, 17);
  assert.equal(calc.basement.alpha_n_plinth, 21);
  assert.ok(calc.basement.thermalBalance.R_plinth_symbolic.includes('α_в.цок') && calc.basement.thermalBalance.R_plinth_symbolic.includes('α_н.цок'));
  assert.ok(calc.basement.thermalBalance.R_plinth_substituted.includes('1/17') && calc.basement.thermalBalance.R_plinth_substituted.includes('1/21'));
  assert.ok(calc.basement.thermalBalance.tau_n_plinth_above_symbolic.includes('α_н.цок'));

  // Проверка SVG (стена, покрытие, план цоколя)
  const wallSvg = generateWallDrawingSvg(calc);
  const roofSvg = generateRoofDrawingSvg(calc);
  const planSvg = generateBasementPlanZonesSvg(calc);
  assert.ok(wallSvg.includes('αв = 8,5') && wallSvg.includes('αн = 20,0'));
  assert.ok(roofSvg.includes('αв = 9,0') && roofSvg.includes('αн = 25,0'));
  assert.ok(planSvg.includes('αв.цок = 17,0') && planSvg.includes('αн.цок = 21,0'));

  // Проверка Excel
  const wb = await buildCourseworkWorkbook(calc);
  const wsSummary = wb.getWorksheet('Ввод_и_Итоги')!;
  const wsRoof = wb.getWorksheet('Покрытие_Расчет')!;
  const wsPtp = wb.getWorksheet('Подполье_ПТП')!;
  assert.equal(wsSummary.getCell('C34').value, 8.5, 'Ввод_и_Итоги!C34 должна отражать alpha_v_wall = 8.5');
  assert.equal(wsSummary.getCell('C35').value, 20, 'Ввод_и_Итоги!C35 должна отражать alpha_n_wall = 20');
  assert.equal(wsRoof.getCell('L5').value, 9.0, 'Покрытие_Расчет!L5 должна отражать alpha_v_roof = 9.0');
  assert.equal(wsRoof.getCell('L6').value, 25, 'Покрытие_Расчет!L6 должна отражать alpha_n_roof = 25');
  assert.equal(wsPtp.getCell('F16').value, 17, 'Подполье_ПТП!F16 по умолчанию = 17');
  assert.equal(wsPtp.getCell('F19').value, 17, 'Подполье_ПТП!F19 по умолчанию = 17');

  // Проверка Word
  const docxBuf = await buildCourseworkDocxBuffer(calc);
  const zip = await JSZip.loadAsync(docxBuf);
  const docXml = await zip.file('word/document.xml')!.async('string');
  const plainWord = docXml.replace(/<[^>]+>/g, '');
  assert.ok(plainWord.includes('Rцок') && plainWord.includes('τнНС'), 'В Word должны выводиться формулы R_цок и τ_н^НС');
  assert.ok(plainWord.includes('α_в.цок = 17') && plainWord.includes('α_н.цок = 21'), 'В Word должны выводиться α_в.цок = 17 и α_н.цок = 21');
});

test('Исправление толщины утеплителя: обнуление отрицательной δ_ут (Стена/Покрытие/ПТП), удаление F13 из R_без_ут покрытия и λ_ут в режиме влажности стены', async () => {
  // 1. При малом R_тр (например R_norm = 0.2) расчетная δ_ут отрицательная -> принятая δ_ут строго = 0 (не 0.01 и не 0.05)
  const calcNoIns = calculateCoursework({
    ...DEFAULT_CIPHER,
    overrides: {
      ...DEFAULT_CIPHER.overrides,
      R_norm_wall: 0.2,
      R_norm_roof: 0.2,
      R_norm_basement: 0.2,
      wallInsulationConductivity: 0.032,
    },
  });
  assert.ok(calcNoIns.wall.delta_insulation_calc < 0);
  assert.equal(calcNoIns.wall.delta_insulation_adopted, 0, 'Отрицательная δ_ут стены должна обнуляться');
  assert.ok(calcNoIns.roof.delta_insulation_calc < 0);
  assert.equal(calcNoIns.roof.delta_insulation_adopted, 0, 'Отрицательная δ_ут покрытия должна обнуляться');
  assert.ok(calcNoIns.basement.delta_insulation_calc < 0);
  assert.equal(calcNoIns.basement.delta_insulation_adopted, 0, 'Отрицательная δ_ут ПТП должна обнуляться');

  // 2. Переопределенная теплопроводность λ_ут стены должна попадать во влажностные варианты (защищенный/незащищенный)
  const calcWallLam = calculateCoursework({
    ...DEFAULT_CIPHER,
    overrides: {
      ...DEFAULT_CIPHER.overrides,
      wallInsulationConductivity: 0.031,
      wallVaporBarrier: { materialId: 'pe_film_1', thicknessMm: 0.16 },
    },
  });
  const wallInsInMain = calcWallLam.wall.layers.find(
    (l) => !l.isVaporBarrier && Math.abs(l.thickness - calcWallLam.wall.delta_insulation_adopted) < 0.001 && l.lambda < 0.1
  );
  const wallInsInProtected = calcWallLam.wall.protectedVariant?.layers.find(
    (l) => !l.isVaporBarrier && Math.abs(l.thickness - calcWallLam.wall.delta_insulation_adopted) < 0.001 && l.lambda < 0.1
  );
  assert.equal(wallInsInMain?.lambda, 0.031, 'В основном расчете стены должна использоваться актуальная λ_ут');
  assert.equal(wallInsInProtected?.lambda, 0.031, 'В защищенном влажностном варианте стены должна использоваться актуальная λ_ут');

  // 3. Проверка Excel: Покрытие_Расчет!C15 не содержит +F13, а C15 (стена), C18 (покрытие), C15 (ПТП) имеют защиту C<=0, 0
  const wb = await buildCourseworkWorkbook(calcNoIns);
  const wsWall = wb.getWorksheet('Стена_Расчет')!;
  const wsRoof = wb.getWorksheet('Покрытие_Расчет')!;
  const wsPtp = wb.getWorksheet('Подполье_ПТП')!;
  const wallC15Formula = String((wsWall.getCell('C15').value as any)?.formula || '');
  const roofC15Formula = String((wsRoof.getCell('C15').value as any)?.formula || '');
  const roofC18Formula = String((wsRoof.getCell('C18').value as any)?.formula || '');
  const ptpC15Formula = String((wsPtp.getCell('C15').value as any)?.formula || '');
  assert.ok(wallC15Formula.includes('C14<=0,0'), 'Стена_Расчет!C15 должна обнуляться при C14<=0');
  assert.ok(!roofC15Formula.includes('F13'), 'Покрытие_Расчет!C15 (R_без_ут) не должна включать пароизоляцию F13');
  assert.ok(roofC18Formula.includes('C17<=0,0'), 'Покрытие_Расчет!C18 должна обнуляться при C17<=0');
  assert.ok(ptpC15Formula.includes('C14<=0,0'), 'Подполье_ПТП!C15 должна обнуляться при C14<=0');
});




