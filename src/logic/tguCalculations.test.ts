/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Модульные тесты расчётов ТГУ по методичке БНТУ (Карницкий, Руденков, Чиж, 2005)
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TGU_FUEL_VARIANTS,
  getTguFuelByCode,
  computeFuelEnthalpyTable,
} from '../data/tguFuels';
import {
  TGU_BOILERS_CATALOG,
  VTI_ECONOMIZER_PIPES,
  interpolateQ5,
} from '../data/tguBoilers';
import {
  DEFAULT_TGU_SARATOV_MOSCOW_INPUT,
  calculateTguCoursework,
} from './tguCalculations';
import JSZip from 'jszip';
import { getAllTguDrawings, THERMAL_SCHEME_LEGEND_29 } from '../utils/tguDrawings';
import { buildTguCourseworkDocxBuffer } from '../export/tguWordExport';
import { buildTguCourseworkXlsmBuffer } from '../export/tguExcelExport';

test('Загружены все 47 вариантов топлив методички БНТУ (Табл. 1: 00–30, Табл. 2: 31–46)', () => {
  assert.equal(TGU_FUEL_VARIANTS.length, 47);
  for (let i = 0; i <= 46; i++) {
    const code = String(i).padStart(2, '0');
    const fuel = TGU_FUEL_VARIANTS.find((f) => f.code === code);
    assert.ok(fuel, `Отсутствует вариант топлива с шифром ${code}`);
    assert.ok(fuel.Qnp > 5000, `Некорректная Q_н^р для ${code}`);
    assert.ok(fuel.V0 > 2.0 && fuel.Vg0 > 3.0, `Некорректные объёмы сгорания для ${code}`);
  }

  // Проверка исправления опечатки Таблицы 2 в шифре 38 Гоголево-Полтава
  const f38 = getTguFuelByCode('38');
  assert.equal(f38.VRO2, 0.87);
  assert.ok(Math.abs(f38.VRO2 + f38.VN2_0 + f38.VH2O_0 - f38.Vg0) <= 0.02);
});

test('Контрольные точки Таблицы 6 (энтальпии воздуха H_в^0) совпадают с методичкой БНТУ', () => {
  const f08 = computeFuelEnthalpyTable(getTguFuelByCode('08'));
  const f11 = computeFuelEnthalpyTable(getTguFuelByCode('11'));
  const f00 = computeFuelEnthalpyTable(getTguFuelByCode('00'));

  const row08_1300 = f08.find((r) => r.tempC === 1300)!;
  const row11_1700 = f11.find((r) => r.tempC === 1700)!;
  const row00_1900 = f00.find((r) => r.tempC === 1900)!;

  assert.equal(row08_1300.Hv0, 12569);
  assert.equal(row11_1700.Hv0, 11382);
  assert.equal(row00_1900.Hv0, 15000);
});

test('Расчёт эталонного Варианта 31 (ДКВР-10-13, газ «Саратов — Москва», Q_н^р = 35830 кДж/м³)', () => {
  const res = calculateTguCoursework(DEFAULT_TGU_SARATOV_MOSCOW_INPUT);

  assert.equal(res.fuel.code, '31');
  assert.equal(res.fuel.Qnp, 35830);
  assert.equal(res.boiler.id, 'dkvr-10-13');
  assert.equal(res.fuelUnitDenom, 'м³');

  // Проверка теплового баланса
  assert.ok(res.heatBalance.q2 > 4.0 && res.heatBalance.q2 < 9.0, `q2=${res.heatBalance.q2}`);
  assert.equal(res.heatBalance.q3, 0);
  assert.equal(res.heatBalance.q4, 0);
  assert.equal(res.heatBalance.q5, 1.5);
  assert.ok(
    res.heatBalance.etaGross > 90 && res.heatBalance.etaGross < 95,
    `etaGross=${res.heatBalance.etaGross}`
  );
  assert.ok(res.heatBalance.Qka_kW > 6400 && res.heatBalance.Qka_kW < 6800);
  assert.ok(res.heatBalance.B_unitPerHour > 650 && res.heatBalance.B_unitPerHour < 780);

  // Проверка топки и конвективных поверхностей (невязка <= 5%)
  assert.ok(
    res.furnace.furnaceExitTempC > 850 && res.furnace.furnaceExitTempC < 1250,
    `t_T''=${res.furnace.furnaceExitTempC}`
  );
  assert.equal(res.furnace.converged, true);
  assert.equal(res.convective.bundle1.converged, true);
  assert.equal(res.convective.bundle2.converged, true);
  assert.ok(res.convective.bundle1.gasTempOutC < res.furnace.furnaceExitTempC);
  assert.ok(res.convective.bundle2.gasTempOutC < res.convective.bundle1.gasTempOutC);

  // Водяной экономайзер ВТИ: некипящий запас >= 20°C
  assert.equal(res.economizer.isNonBoilingSafe, true);
  assert.ok(res.economizer.installedSurfaceM2 >= res.economizer.requiredSurfaceM2);

  // Аэродинамика (раздел 7), Теплосхема (8), ВПУ (9), ТЭП (10)
  assert.ok(res.aerodynamics.totalGasTractHeadPa > 300);
  assert.ok(res.aerodynamics.smokeMotorPowerKw >= 3);
  assert.ok(res.aerodynamics.fanMotorPowerKw >= 3);
  assert.ok(res.heatScheme.totalThermalCapacityMW > 12);
  assert.ok(res.wpu.rawWaterDemandTh > 1.0);
  assert.ok(res.tep.specificRefFuelKgPerGJ > 32 && res.tep.specificRefFuelKgPerGJ < 45);
  assert.ok(res.volumes.hThetaSeries.length >= 10);
  assert.ok(res.convective.bundle1.qCurvePoints.length >= 4);
  assert.ok(res.formulas.length >= 18);
});

test('Расчёт твёрдого топлива (00 Донецкий Д, КЕ-10-14), мазута (28), перегревателя (ДКВР-10-13-250) и КВ-ГМ-10', () => {
  const coalRes = calculateTguCoursework({
    ...DEFAULT_TGU_SARATOV_MOSCOW_INPUT,
    fuelCode: '00',
    boilerId: 'ke-10-14',
    exitGasTempC: 155,
  });
  assert.equal(coalRes.fuelUnitDenom, 'кг');
  assert.ok(coalRes.heatBalance.q4 > 0 && coalRes.heatBalance.q6 > 0);
  assert.ok(coalRes.furnace.grateHeatLoadKWm2 !== null && coalRes.furnace.grateHeatLoadKWm2 > 0);
  assert.equal(coalRes.overallConverged, true);

  const superheatRes = calculateTguCoursework({
    ...DEFAULT_TGU_SARATOV_MOSCOW_INPUT,
    fuelCode: '28',
    boilerId: 'dkvr-10-13-250',
    exitGasTempC: 160,
  });
  assert.ok(superheatRes.convective.superheater);
  assert.equal(superheatRes.convective.superheater!.converged, true);
  assert.ok(superheatRes.heatBalance.steamEnthalpyKjKg > 2880);

  const hotWaterRes = calculateTguCoursework({
    ...DEFAULT_TGU_SARATOV_MOSCOW_INPUT,
    fuelCode: '31',
    boilerId: 'kv-gm-10',
    feedWaterTempC: 70,
    exitGasTempC: 135,
  });
  assert.equal(hotWaterRes.boiler.type, 'hot_water');
  assert.ok(hotWaterRes.heatBalance.Qka_kW > 11500 && hotWaterRes.heatBalance.Qka_kW < 11800);
  assert.equal(hotWaterRes.overallConverged, true);
});



test('Справочник котлов, Таблица 10 (q5) и трубы ВТИ (Табл. 17) заполнены корректно', () => {
  assert.ok(TGU_BOILERS_CATALOG.length >= 22);
  assert.ok(TGU_BOILERS_CATALOG.some((b) => b.id === 'kv-gm-30'));
  assert.ok(TGU_BOILERS_CATALOG.some((b) => b.id === 'kv-ts-30'));
  assert.equal(VTI_ECONOMIZER_PIPES.length, 4);
  assert.equal(interpolateQ5(10), 1.5);
  assert.equal(interpolateQ5(25), 0.95);
});

test('Проверка исправлений: частичная нагрузка q5, потери q6 и котёл КВ-ГМ-30', () => {
  const halfLoad = calculateTguCoursework({
    ...DEFAULT_TGU_SARATOV_MOSCOW_INPUT,
    loadRatio: 0.5,
  });
  const fullLoad = calculateTguCoursework(DEFAULT_TGU_SARATOV_MOSCOW_INPUT);
  assert.ok(
    Math.abs(halfLoad.heatBalance.q5 - fullLoad.heatBalance.q5 * 2) < 0.05,
    `q5 при 50% нагрузке (${halfLoad.heatBalance.q5}) должен удваиваться по сравнению со 100% (${fullLoad.heatBalance.q5})`
  );

  const coalRes = calculateTguCoursework({
    ...DEFAULT_TGU_SARATOV_MOSCOW_INPUT,
    fuelCode: '00',
    boilerId: 'ke-10-14',
    exitGasTempC: 155,
  });
  assert.ok(coalRes.heatBalance.q6 > 0 && coalRes.heatBalance.q6 < 1.0, `q6=${coalRes.heatBalance.q6}`);

  const kv30 = calculateTguCoursework({
    ...DEFAULT_TGU_SARATOV_MOSCOW_INPUT,
    boilerId: 'kv-gm-30',
    feedWaterTempC: 70,
    exitGasTempC: 135,
  });
  assert.equal(kv30.boiler.name, 'КВ-ГМ-30');
  assert.equal(kv30.overallConverged, true);
});

test('Генерация 8 инженерных чертежей, таблицы 29 позиций, Word (.docx) и Excel (.xlsm)', async () => {
  const calc = calculateTguCoursework({
    ...DEFAULT_TGU_SARATOV_MOSCOW_INPUT,
    studentName: 'Иванов И. И.',
    groupName: '11004225',
  });

  assert.equal(THERMAL_SCHEME_LEGEND_29.length, 29);
  const drawings = getAllTguDrawings(calc);
  assert.equal(drawings.length, 8);
  for (const d of drawings) {
    assert.ok(d.svg.startsWith('<svg'), `${d.id} должен быть валидным SVG`);
    assert.ok(d.svg.includes(calc.boiler.name), `${d.id} должен содержать марку котла`);
    assert.ok(d.svg.includes(calc.fuel.code), `${d.id} должен содержать шифр топлива`);
  }

  // Проверка DOCX
  const docxBuf = await buildTguCourseworkDocxBuffer(calc);
  const docxZip = await JSZip.loadAsync(docxBuf);
  const docXml = await docxZip.file('word/document.xml')!.async('string');
  assert.ok(docXml.includes('ПОЯСНИТЕЛЬНАЯ ЗАПИСКА'));
  assert.ok(docXml.includes('ДКВР-10-13'));
  assert.ok(docXml.includes('Условные обозначения элементов принципиальной тепловой схемы'));

  // Проверка XLSM
  const xlsmBuf = await buildTguCourseworkXlsmBuffer(calc);
  const xlsmZip = await JSZip.loadAsync(xlsmBuf);
  const contentTypes = await xlsmZip.file('[Content_Types].xml')!.async('string');
  assert.ok(
    contentTypes.includes('application/vnd.ms-excel.sheet.macroEnabled.main+xml'),
    'XLSM должен содержать macroEnabled.main+xml в [Content_Types].xml'
  );
  assert.ok(xlsmZip.file('xl/charts/chart1.xml'), 'XLSM должен содержать нативную диаграмму chart1.xml');
});

