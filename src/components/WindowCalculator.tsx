/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Раздел 5: Теплотехнический расчет оконного заполнения и поэтажной воздухопроницаемости
 * Методика А. С. Шибеко (2018, разд. 6: Таблицы 6.1, 6.2, 6.3, 6.4; Приложение М; СТБ 939-2013)
 */

import React from 'react';
import { FullCourseworkCalculation } from '../logic/calculations';
import { DecodedCipher } from '../logic/decodeCipher';
import { WINDOW_AIR_PERMEABILITY_CLASSES, WindTerrainType } from '../data/normative';
import { CheckCircle2, AlertTriangle, Wind, Table2, Shield, Compass } from 'lucide-react';
import { NormativeWarningBanner } from './NormativeWarningBanner';
import { NumericInput } from './NumericInput';

interface WindowCalculatorProps {
  calc: FullCourseworkCalculation;
  cipher: DecodedCipher;
  onChangeCipher: (newCipher: DecodedCipher) => void;
  onOpenOverridesEditor?: () => void;
}

export const WindowCalculator: React.FC<WindowCalculatorProps> = ({
  calc,
  cipher,
  onChangeCipher,
  onOpenOverridesEditor,
}) => {
  const { window: win, basement, climate, internalConditions } = calc;
  const windowCheck = calc.normativeChecks.find((c) => c.id === 'window');
  const winOverride = cipher.overrides?.windowOverride;
  const basementPlinthH = basement.thermalBalance.h_plinth_avg;
  const basementDepthB = basement.thermalBalance.shortSide;

  const updateWindowOverride = (
    patch: Partial<NonNullable<NonNullable<DecodedCipher['overrides']>['windowOverride']>>
  ) => {
    const nextWindow = {
      ...cipher.overrides?.windowOverride,
      ...patch,
    };
    onChangeCipher({
      ...cipher,
      overrides: {
        ...cipher.overrides,
        windowOverride: nextWindow,
      },
    });
  };

  const handleTerrainChange = (terrain?: WindTerrainType) => {
    onChangeCipher({
      ...cipher,
      overrides: {
        ...cipher.overrides,
        windowTerrainType: terrain,
      },
    });
  };

  const TERRAIN_DESCRIPTIONS: Record<WindTerrainType, string> = {
    A: 'А (прибрежья)',
    B: 'В (городские тер. с препятствиями > 10 м)',
    C: 'С (городские районы с застройкой > 25 м)',
  };

  const firstFloor = win.floors[0];
  const firstGravityTerm = firstFloor
    ? +((firstFloor.H_building - firstFloor.height) * 9.81 * win.delta_rho).toFixed(2)
    : 0;
  const firstWindTerm = firstFloor
    ? +(0.5 * win.rho_n * win.v_sr * win.v_sr * win.delta_c * firstFloor.k_i).toFixed(2)
    : 0;

  return (
    <div className="space-y-6">
      {/* Карточка окна и общих показателей */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <div className="flex items-center space-x-2">
              <span className="px-2.5 py-1 rounded bg-sky-600/20 text-sky-400 font-mono font-bold text-sm border border-sky-500/30">
                {win.windowDef.id}
              </span>
              <h2 className="text-lg font-bold text-white">
                Расчет оконного заполнения и воздухопроницаемости (методика А. С. Шибеко)
              </h2>
            </div>
            <p className="text-xs text-slate-400 mt-1">
              Профиль: {win.windowDef.profileSystem} | Стеклопакет: {win.windowDef.glazingType} (Вариант {win.windowDef.typeScheme})
            </p>
          </div>

          <div
            className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center space-x-2 border ${
              win.isCompliant
                ? 'bg-emerald-950/60 text-emerald-300 border-emerald-800/60'
                : 'bg-rose-950/60 text-rose-300 border-rose-800/60'
            }`}
          >
            {win.isCompliant ? (
              <>
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>Требование СН 2.04.02 (Rт.ок ≥ {win.R_norm.toFixed(1)} м²·°С/Вт) ВЫПОЛНЕНО</span>
              </>
            ) : (
              <>
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>Rт.ок ниже норматива ({win.R_norm.toFixed(1)} м²·°С/Вт)</span>
              </>
            )}
          </div>
        </div>

        {/* Геометрические и теплотехнические показатели окна */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-5">
          <div
            className={`p-4 rounded-xl border ${
              win.isCompliant
                ? 'bg-slate-950/60 border-slate-800/80'
                : 'bg-rose-950/40 border-rose-500/50'
            }`}
          >
            <span className="text-xs text-slate-400 block">Приведенное Rт.ок</span>
            <div
              className={`text-xl font-bold font-mono mt-1 ${
                win.isCompliant ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {win.R_actual} <span className="text-xs font-sans text-slate-400">м²·°С/Вт</span>
            </div>
            <span
              className={`text-[11px] block mt-1 ${
                win.isCompliant ? 'text-emerald-500/80' : 'text-rose-300'
              }`}
            >
              {win.isCompliant
                ? `Норматив: ≥ ${win.R_norm.toFixed(1)} (ΣF/R = ${win.sum_F_over_R})`
                : `Ниже нормы ${win.R_norm.toFixed(1)} на ${(win.R_norm - win.R_actual).toFixed(2)} м²·°С/Вт`}
            </span>
          </div>

          <div className="bg-slate-950/60 p-4 rounded-xl border border-slate-800/80">
            <span className="text-xs text-slate-400 block">Размеры H × B</span>
            <div className="text-xl font-bold font-mono text-white mt-1">
              {win.windowDef.dim.H} × {win.windowDef.dim.B} <span className="text-xs font-sans text-slate-400">мм</span>
            </div>
            <span className="text-[11px] text-slate-500 block mt-1">
              Площадь Fок = {win.area_total} м²
            </span>
          </div>

          <div className="bg-slate-950/60 p-4 rounded-xl border border-slate-800/80">
            <span className="text-xs text-slate-400 block">Светопрозрачная часть Fсв</span>
            <div className="text-xl font-bold font-mono text-sky-400 mt-1">
              {win.area_transparent} <span className="text-xs font-sans text-slate-400">м²</span>
            </div>
            <span className="text-[11px] text-slate-500 block mt-1">
              Rсв = {win.R_transparent} ({((win.area_transparent / win.area_total) * 100).toFixed(1)}%)
            </span>
          </div>

          <div className="bg-slate-950/60 p-4 rounded-xl border border-slate-800/80">
            <span className="text-xs text-slate-400 block">Непрозрачная часть Fнепр</span>
            <div className="text-xl font-bold font-mono text-slate-300 mt-1">
              {win.area_opaque} <span className="text-xs font-sans text-slate-400">м²</span>
            </div>
            <span className="text-[11px] text-slate-500 block mt-1">
              Rнепр = {win.R_opaque} м²·°С/Вт
            </span>
          </div>
        </div>
      </div>

      <NormativeWarningBanner
        variant="section"
        check={windowCheck}
        onOpenOverridesEditor={onOpenOverridesEditor}
      />

      {/* ТАБЛИЦА 6.2 (Шибеко): Поучастковый расчет приведенного R_т.ок */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <h3 className="text-base font-semibold text-white flex items-center space-x-2">
            <Table2 className="w-5 h-5 text-sky-400" />
            <span>Таблица 6.2 — Расчет приведенного сопротивления теплопередаче окна {win.windowDef.id} (Вариант {win.windowDef.typeScheme})</span>
          </h3>
          <span className="text-xs font-mono text-sky-300 bg-sky-950/60 border border-sky-800/50 px-2.5 py-1 rounded-lg shrink-0 whitespace-nowrap">
            Rт.ок = ΣF / Σ(F/R) = {win.area_total} / {win.sum_F_over_R} = {win.R_actual} м²·°С/Вт
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 bg-slate-950/60 font-semibold">
                <th className="py-2.5 px-3">Участок</th>
                <th className="py-2.5 px-3">Наименование элемента</th>
                <th className="py-2.5 px-3">Тип</th>
                <th className="py-2.5 px-3 text-right">Ширина, мм</th>
                <th className="py-2.5 px-3 text-right">Высота, мм</th>
                <th className="py-2.5 px-3">Формула площади</th>
                <th className="py-2.5 px-3 text-right">Площадь Fᵢ, м²</th>
                <th className="py-2.5 px-3 text-right">Rᵢ, м²·°С/Вт</th>
                <th className="py-2.5 px-3 text-right">Fᵢ / Rᵢ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-mono">
              {win.zones.map((z) => (
                <tr
                  key={z.code}
                  className={`hover:bg-slate-800/30 transition ${
                    z.kind === 'glazing' ? 'bg-sky-950/20' : ''
                  }`}
                >
                  <td className="py-2 px-3 font-bold text-white">{z.code}</td>
                  <td className="py-2 px-3 font-sans text-slate-200">{z.name}</td>
                  <td className="py-2 px-3 font-sans">
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                        z.kind === 'glazing'
                          ? 'bg-sky-900/50 text-sky-300 border border-sky-700/40'
                          : 'bg-slate-800 text-slate-300 border border-slate-700'
                      }`}
                    >
                      {z.kind === 'glazing' ? 'Стеклопакет' : 'Профиль'}
                    </span>
                  </td>
                  <td className="py-2 px-3 text-right text-slate-300">{z.widthMm}</td>
                  <td className="py-2 px-3 text-right text-slate-300">{z.heightMm}</td>
                  <td className="py-2 px-3 text-slate-400 text-[11px]">{z.formulaText}</td>
                  <td className="py-2 px-3 text-right text-white font-semibold">{Number(z.area_m2.toFixed(5))}</td>
                  <td className="py-2 px-3 text-right text-slate-300">{z.R_zone.toFixed(2)}</td>
                  <td className="py-2 px-3 text-right text-emerald-400">{z.F_over_R.toFixed(4)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t-2 border-slate-700 bg-slate-950 font-mono text-white">
              <tr className="border-b border-slate-800/80 text-slate-300">
                <td colSpan={6} className="py-2 px-3 font-sans text-right">
                  Итого по непрозрачной части (Fнепр, Rт.непр, Fнепр/Rт.непр):
                </td>
                <td className="py-2 px-3 text-right font-semibold">{Number(win.area_opaque.toFixed(5))}</td>
                <td className="py-2 px-3 text-right">{win.R_opaque.toFixed(2)}</td>
                <td className="py-2 px-3 text-right text-emerald-400">{win.F_over_R_opaque.toFixed(4)}</td>
              </tr>
              <tr className="border-b border-slate-800/80 text-sky-300">
                <td colSpan={6} className="py-2 px-3 font-sans text-right">
                  Итого по светопрозрачной части (Fсв, Rт.св, Fсв/Rт.св):
                </td>
                <td className="py-2 px-3 text-right font-semibold">{Number(win.area_transparent.toFixed(5))}</td>
                <td className="py-2 px-3 text-right">{win.R_transparent.toFixed(2)}</td>
                <td className="py-2 px-3 text-right text-emerald-400">{win.F_over_R_transparent.toFixed(4)}</td>
              </tr>
              <tr className="font-bold">
                <td colSpan={6} className="py-2.5 px-3 font-sans text-right text-slate-200">
                  Итого по окну (Fок / Σ(Fᵢ/Rᵢ) → Rт.ок = {win.R_actual} м²·°С/Вт):
                </td>
                <td className="py-2.5 px-3 text-right text-white">{Number(win.area_total.toFixed(5))}</td>
                <td className="py-2.5 px-3 text-right text-sky-400">{win.R_actual.toFixed(2)}</td>
                <td className="py-2.5 px-3 text-right text-emerald-400">{win.sum_F_over_R.toFixed(4)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* ТАБЛИЦА 6.1 (Шибеко / СТБ 939-2013): Классификация окон по воздухопроницаемости */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <h3 className="text-base font-semibold text-white flex items-center space-x-2">
            <Shield className="w-5 h-5 text-indigo-400" />
            <span>Таблица 6.1 — Классификация окон по воздухопроницаемости (СТБ 939-2013, Шибеко стр. 46)</span>
          </h3>
          <span className="text-xs text-slate-400">При разности давлений Δp₀ = 10 Па</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 bg-slate-950/60 font-semibold">
                <th className="py-2.5 px-3">Класс воздухопроницаемости</th>
                <th className="py-2.5 px-3">Объемная воздухопроницаемость, м³/(ч·м²)</th>
                <th className="py-2.5 px-3">Сопротивление воздухопроницанию Rв, м²·ч/кг</th>
                <th className="py-2.5 px-3">Характеристика</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {WINDOW_AIR_PERMEABILITY_CLASSES.map((cls) => (
                <tr key={cls.classLetter} className="hover:bg-slate-800/30 transition">
                  <td className="py-2 px-3 font-bold text-indigo-300">Класс {cls.classLetter}</td>
                  <td className="py-2 px-3 font-mono text-slate-300">{cls.volumePermeabilityRange}</td>
                  <td className="py-2 px-3 font-mono text-emerald-400 font-semibold">{cls.rvRangeText}</td>
                  <td className="py-2 px-3 text-slate-400">{cls.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Выбор типа местности (Приложение М), учет высоты цоколя hцок и коэффициента cп по H/d */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Compass className="w-4 h-4 text-blue-400" />
              <span className="text-xs font-semibold text-white uppercase tracking-wider">
                Исходные параметры расчета воздухопроницаемости (СН 2.01.05-2019 и Приложение М)
              </span>
              <span className="text-[10px] font-medium px-2 py-0.5 rounded bg-emerald-950/60 text-emerald-300 border border-emerald-700/50">
                Доступно для правки всегда
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono text-slate-300 pt-1">
              <span data-testid="window-building-height-formula">
                H = {win.h_plinth.toFixed(2)} + {win.floors.length}·{win.floorHeight.toFixed(2)}
                {win.hasAttic ? ' + 2,0' : ''} + {win.shaftHeight.toFixed(1).replace('.', ',')} ={' '}
                <b className="text-white" data-testid="window-building-height-value">
                  {win.H_building.toFixed(2)} м
                </b>
              </span>
              <span>
                H/d = {win.H_building.toFixed(2)}/{win.buildingDepth.toFixed(2)} = <b className="text-cyan-300">{win.H_over_d.toFixed(2)}</b>
              </span>
              <span>
                cн − cп = {win.c_n} − ({win.c_p}) = <b className="text-white">{Number(win.delta_c.toFixed(4))}</b>
              </span>
              <span>ρн = <b className="text-white">{win.rho_n.toFixed(2)}</b></span>
              <span>ρв = <b className="text-white">{win.rho_v.toFixed(2)}</b></span>
              <span>ρн−ρв = <b className="text-sky-300">{win.delta_rho.toFixed(2)}</b> кг/м³</span>
              <span>vср = <b className="text-white">{win.v_sr}</b> м/с</span>
              <span>Gнорм = <b className="text-emerald-400">{win.G_norm.toFixed(1)}</b> кг/(м²·ч)</span>
            </div>
          </div>

          {/* Переключатель типа местности A / B / C (авто по городу + ручное изменение) */}
          <div className="flex flex-col items-start lg:items-end gap-1.5 self-start lg:self-center shrink-0">
            <div className="flex flex-wrap items-center gap-1.5 bg-slate-950 p-1.5 rounded-xl border border-slate-800">
              <span className="text-[11px] text-slate-400 px-2 font-medium">Тип местности (Прил. М):</span>
              {(['A', 'B', 'C'] as WindTerrainType[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  data-testid={`window-terrain-${t}`}
                  onClick={() => handleTerrainChange(t)}
                  title={TERRAIN_DESCRIPTIONS[t]}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    win.terrainType === t
                      ? 'bg-blue-600 text-white shadow'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {TERRAIN_DESCRIPTIONS[t]}
                </button>
              ))}
              {win.isTerrainManual && (
                <button
                  type="button"
                  data-testid="window-terrain-reset-auto"
                  onClick={() => handleTerrainChange(undefined)}
                  className="px-2 py-1 rounded-lg text-[11px] font-medium bg-emerald-950/70 hover:bg-emerald-900 text-emerald-300 border border-emerald-500/40 transition cursor-pointer"
                  title={`Вернуть автовыбор по г. ${calc.climate.name} (Тип ${win.recommendedTerrainType})`}
                >
                  Авто ({win.recommendedTerrainType})
                </button>
              )}
            </div>
            <div className="text-[11px] text-slate-400 px-1" data-testid="window-terrain-status">
              {win.isTerrainManual ? (
                <span>
                  Выбрано вручную: <b className="text-amber-300">Тип {win.terrainType}</b> (по г. {calc.climate.name} авто — Тип {win.recommendedTerrainType})
                </span>
              ) : (
                <span>
                  Авто по г. <b className="text-emerald-300">{calc.climate.name}</b>: <b className="text-white">{win.terrainReason}</b>
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Интерактивная связь с высотой цоколя подвала, высотой этажа H_эт, наличием чердака, глубиной d, режимом cп и своим cн-cп */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 pt-3 border-t border-slate-800/80 text-xs">
          <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[11px] text-slate-400 font-medium">
                Высота цоколя hцок, м:
              </label>
              {winOverride?.plinthHeightOverride !== undefined ? (
                <button
                  type="button"
                  onClick={() => updateWindowOverride({ plinthHeightOverride: undefined })}
                  className="text-[10px] text-cyan-300 hover:text-cyan-200 underline cursor-pointer"
                >
                  Из подвала ({basementPlinthH.toFixed(2)})
                </button>
              ) : (
                <span className="text-[10px] text-emerald-400 font-mono">из подвала</span>
              )}
            </div>
            <NumericInput
              allowEmpty
              min={0}
              max={5}
              placeholder={`${basementPlinthH}`}
              aria-label="Высота цоколя для расчета окон"
              data-testid="window-plinth-height-input"
              value={winOverride?.plinthHeightOverride ?? win.h_plinth}
              onChange={(v) => {
                updateWindowOverride({ plinthHeightOverride: v === undefined ? undefined : Math.max(0, v) });
              }}
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-white font-mono text-xs outline-none focus:border-sky-500"
            />
            <p className="text-[10px] text-slate-500">
              hᵢ = hцок + {(win.floorHeight / 2).toFixed(2).replace('.', ',')} + {win.floorHeight.toFixed(2).replace('.', ',')}·(i−1).
            </p>
          </div>

          <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[11px] text-slate-400 font-medium">
                Высота этажа Hэт, м:
              </label>
              {winOverride?.floorHeight !== undefined && winOverride.floorHeight !== 3.0 ? (
                <button
                  type="button"
                  onClick={() => updateWindowOverride({ floorHeight: undefined })}
                  className="text-[10px] text-cyan-300 hover:text-cyan-200 underline cursor-pointer"
                >
                  Сброс (3,0 м)
                </button>
              ) : (
                <span className="text-[10px] text-slate-400 font-mono">N = {win.floors.length} эт.</span>
              )}
            </div>
            <NumericInput
              allowEmpty
              min={2}
              max={8}
              placeholder="3.0"
              aria-label="Высота этажа H"
              data-testid="window-floor-height-input"
              value={winOverride?.floorHeight ?? win.floorHeight}
              onChange={(v) => {
                updateWindowOverride({
                  floorHeight: v === undefined ? undefined : Math.max(1.5, v),
                });
              }}
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-white font-mono text-xs outline-none focus:border-sky-500"
            />
            <p className="text-[10px] text-slate-500">
              N · Hэт = {win.floors.length} · {win.floorHeight.toFixed(2).replace('.', ',')} = {(win.floors.length * win.floorHeight).toFixed(2).replace('.', ',')} м.
            </p>
          </div>

          <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 space-y-1.5">
            <span className="text-[11px] text-slate-400 font-medium block">
              Наличие чердака (+2,0 м):
            </span>
            <div className="grid grid-cols-2 gap-1.5" data-testid="window-attic-toggle">
              <button
                type="button"
                data-testid="window-attic-yes"
                onClick={() => updateWindowOverride({ hasAttic: true, atticShaftHeight: undefined })}
                className={`px-2 py-1.5 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
                  win.hasAttic
                    ? 'bg-sky-600/25 border-sky-500/60 text-sky-200'
                    : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                Есть (+2,0)
              </button>
              <button
                type="button"
                data-testid="window-attic-no"
                onClick={() => updateWindowOverride({ hasAttic: false, atticShaftHeight: undefined })}
                className={`px-2 py-1.5 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
                  !win.hasAttic
                    ? 'bg-amber-600/25 border-amber-500/60 text-amber-200'
                    : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                Нет (0 м)
              </button>
            </div>
            <p className="text-[10px] text-slate-500">
              + вентшахта {win.shaftHeight.toFixed(1).replace('.', ',')} м → итог +{win.atticShaftHeight.toFixed(1).replace('.', ',')} м.
            </p>
          </div>

          <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[11px] text-slate-400 font-medium">
                Глубина здания d (B), м:
              </label>
              {winOverride?.buildingDepth !== undefined ? (
                <button
                  type="button"
                  onClick={() => updateWindowOverride({ buildingDepth: undefined })}
                  className="text-[10px] text-cyan-300 hover:text-cyan-200 underline cursor-pointer"
                >
                  Из подвала ({basementDepthB.toFixed(2)})
                </button>
              ) : (
                <span className="text-[10px] text-emerald-400 font-mono">из подвала B</span>
              )}
            </div>
            <NumericInput
              allowEmpty
              min={1}
              max={100}
              placeholder={`${basementDepthB}`}
              aria-label="Глубина здания d"
              value={winOverride?.buildingDepth ?? win.buildingDepth}
              onChange={(v) => {
                updateWindowOverride({ buildingDepth: v === undefined ? undefined : Math.max(1, v) });
              }}
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-white font-mono text-xs outline-none focus:border-sky-500"
            />
            <p className="text-[10px] text-slate-500">
              H/d = {win.H_over_d.toFixed(2)} (СН 2.01.05-2019).
            </p>
          </div>

          <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 space-y-1.5">
            <span className="text-[11px] text-slate-400 font-medium block">
              Коэффициент cп:
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => updateWindowOverride({ autoAerodynamicByHd: true, c_p: undefined, delta_c_override: undefined })}
                className={`px-2 py-1.5 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
                  win.autoAerodynamicByHd && !win.isManualDeltaC
                    ? 'bg-sky-600/25 border-sky-500/60 text-sky-200'
                    : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                По H/d ({win.c_p})
              </button>
              <button
                type="button"
                onClick={() => updateWindowOverride({ autoAerodynamicByHd: false, c_p: -0.6, delta_c_override: undefined })}
                className={`px-2 py-1.5 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
                  !win.autoAerodynamicByHd && !win.isManualDeltaC
                    ? 'bg-amber-600/25 border-amber-500/60 text-amber-200'
                    : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                −0,6 (Δc=1,4)
              </button>
            </div>
            <p className="text-[10px] text-slate-500">
              H/d≤0,25→−0,3; 1→−0,5; ≥5→−0,7.
            </p>
          </div>

          <div className="bg-slate-950/70 border border-sky-500/30 rounded-xl p-3 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[11px] text-sky-300 font-medium">
                Свой cн − cп (Δc):
              </label>
              {win.isManualDeltaC ? (
                <button
                  type="button"
                  data-testid="window-delta-c-reset"
                  onClick={() => updateWindowOverride({ delta_c_override: undefined })}
                  className="text-[10px] text-cyan-300 hover:text-cyan-200 underline cursor-pointer"
                >
                  Сброс (авто)
                </button>
              ) : (
                <span className="text-[10px] text-slate-400 font-mono">
                  авто = {Number(win.delta_c.toFixed(4))}
                </span>
              )}
            </div>
            <NumericInput
              allowEmpty
              min={0.1}
              max={5}
              placeholder={`${Number(win.delta_c.toFixed(4))}`}
              aria-label="Свой аэродинамический перепад cн - cп"
              data-testid="window-delta-c-input"
              value={winOverride?.delta_c_override ?? win.delta_c}
              onChange={(v) => {
                updateWindowOverride({
                  delta_c_override: v === undefined ? undefined : Math.max(0.05, v),
                });
              }}
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-white font-mono text-xs outline-none focus:border-sky-500"
            />
            <p className="text-[10px] text-slate-500">
              {win.isManualDeltaC
                ? `Задано вручную: cн − cп = ${Number(win.delta_c.toFixed(4))}`
                : `cн=${win.c_n}, cп=${win.c_p} → Δc=${Number(win.delta_c.toFixed(4))}`}
            </p>
          </div>
        </div>
      </div>

      {/* ТАБЛИЦА 6.3 (Шибеко): Поэтажный расчет требуемого сопротивления воздухопроницанию R_в.тр */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4">
        <div className="border-b border-slate-800 pb-3">
          <h3 className="text-base font-semibold text-white flex items-center space-x-2">
            <Wind className="w-5 h-5 text-blue-400" />
            <span>Таблица 6.3 — Поэтажный расчет требуемого сопротивления воздухопроницанию Rв.тр</span>
          </h3>
          <p className="text-xs text-slate-400 mt-1">
            Δpᵢ = (H − hᵢ)·g·(ρн − ρв) + 0,5·ρн·vср²·(cн − cп)·kᵢ (ф. 6.2 Шибеко); Rв.тр = (1 / Gнорм)·(Δpᵢ / Δp₀)^(2/3), Δp₀ = 10 Па.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 bg-slate-950/60 font-semibold">
                <th className="py-2.5 px-2.5">Этаж</th>
                <th className="py-2.5 px-2.5 text-right">H, м</th>
                <th className="py-2.5 px-2.5 text-right">hᵢ, м</th>
                <th className="py-2.5 px-2.5 text-right">ρн−ρв</th>
                <th className="py-2.5 px-2.5 text-right">ρн</th>
                <th className="py-2.5 px-2.5 text-right">vср, м/с</th>
                <th className="py-2.5 px-2.5 text-right">cн−cп</th>
                <th className="py-2.5 px-2.5 text-right">kᵢ (Тип {win.terrainType})</th>
                <th className="py-2.5 px-2.5 text-right">Δpᵢ, Па</th>
                <th className="py-2.5 px-2.5 text-right">Gнорм</th>
                <th className="py-2.5 px-2.5 text-right">Rв.тр, м²·ч/кг</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-mono">
              {win.floors.map((f) => (
                <tr key={f.floor} className="hover:bg-slate-800/30 transition">
                  <td className="py-2 px-2.5 text-white font-bold">{f.floor}</td>
                  <td className="py-2 px-2.5 text-right text-slate-400">{f.H_building.toFixed(2)}</td>
                  <td className="py-2 px-2.5 text-right text-slate-300">{f.height.toFixed(2)}</td>
                  <td className="py-2 px-2.5 text-right text-slate-400">{win.delta_rho.toFixed(2)}</td>
                  <td className="py-2 px-2.5 text-right text-slate-400">{win.rho_n.toFixed(2)}</td>
                  <td className="py-2 px-2.5 text-right text-slate-400">{win.v_sr.toFixed(1)}</td>
                  <td className="py-2 px-2.5 text-right text-slate-400">{Number(win.delta_c.toFixed(4))}</td>
                  <td className="py-2 px-2.5 text-right text-sky-300">{f.k_i.toFixed(3)}</td>
                  <td className="py-2 px-2.5 text-right text-blue-300 font-semibold">{f.delta_p.toFixed(2)}</td>
                  <td className="py-2 px-2.5 text-right text-slate-400">{f.G_v_required.toFixed(1)}</td>
                  <td className="py-2 px-2.5 text-right text-emerald-400 font-bold">{f.R_v_required.toFixed(3)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* ТАБЛИЦА 6.4 (Шибеко): Назначение класса оконных блоков по этажам */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4">
        <div className="border-b border-slate-800 pb-3">
          <h3 className="text-base font-semibold text-white flex items-center space-x-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-400" />
            <span>Таблица 6.4 — Назначение требуемого класса оконных блоков по этажам здания</span>
          </h3>
          <p className="text-xs text-slate-400 mt-1">
            Принимаемый диапазон сопротивления воздухопроницанию Rв.ок = (1,0–1,2)·Rв.тр по табл. 6.1 (СТБ 939-2013).
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 bg-slate-950/60 font-semibold">
                <th className="py-2.5 px-3">Этаж</th>
                <th className="py-2.5 px-3 text-right">Rв.тр, м²·ч/кг</th>
                <th className="py-2.5 px-3 text-right">Rв.ок = (1,0–1,2)·Rв.тр, м²·ч/кг</th>
                <th className="py-2.5 px-3">Требуемый класс окна по СТБ 939-2013</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-mono">
              {win.floors.map((f) => (
                <tr key={f.floor} className="hover:bg-slate-800/30 transition">
                  <td className="py-2 px-3 text-white font-bold">{f.floor} этаж</td>
                  <td className="py-2 px-3 text-right text-slate-300">{f.R_v_required.toFixed(3)}</td>
                  <td className="py-2 px-3 text-right text-blue-300 font-semibold">
                    {f.R_v_required.toFixed(3)} – {f.R_v_max.toFixed(3)}
                  </td>
                  <td className="py-2 px-3 font-sans">
                    <span className="px-2.5 py-0.5 rounded bg-blue-950/80 text-blue-200 font-semibold border border-blue-800/60">
                      Класс {f.windowClassRangeText}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Формулы расчета светопрозрачных конструкций с полной подстановкой чисел */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4">
        <div className="border-b border-slate-800 pb-3">
          <h3 className="text-base font-bold text-white">
            Формулы теплотехнического и аэродинамического расчета окон с подстановкой значений
          </h3>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs font-mono">
          <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-1.5">
            <span className="text-slate-400 font-sans block font-semibold">
              1. Приведенное сопротивление теплопередаче окна Rт.ок:
            </span>
            <div className="text-slate-300">
              Fок = H·B = {(win.windowDef.dim.H / 1000).toFixed(3)}·{(win.windowDef.dim.B / 1000).toFixed(3)} = <b className="text-white">{Number(win.area_total.toFixed(4))} м²</b> (Fсв = {Number(win.area_transparent.toFixed(4))}, Fнепр = {Number(win.area_opaque.toFixed(4))})
            </div>
            <div className="text-blue-300 break-words">
              Rт.ок = Fок / (Fсв/Rсв + Fнепр/Rнепр) = {Number(win.area_total.toFixed(4))} / ({Number(win.area_transparent.toFixed(4))}/{win.R_transparent.toFixed(2)} + {Number(win.area_opaque.toFixed(4))}/{win.R_opaque.toFixed(2)}) = {Number(win.area_total.toFixed(4))} / {win.sum_F_over_R.toFixed(4)} ={' '}
              <span className="font-bold text-white">{win.R_actual.toFixed(2)} м²·°С/Вт</span> ≥ {win.R_norm.toFixed(2)}
            </div>
          </div>

          <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-1.5">
            <span className="text-slate-400 font-sans block font-semibold">
              2. Высота здания H, отношение H/d, cн−cп и плотности воздуха:
            </span>
            <div className="text-blue-300">
              H = hцок + N·Hэт{win.hasAttic ? ' + 2,0' : ''} + {win.shaftHeight.toFixed(1).replace('.', ',')} = {win.h_plinth.toFixed(2)} + {win.floors.length}·{win.floorHeight.toFixed(2)}{win.hasAttic ? ' + 2,0' : ''} + {win.shaftHeight.toFixed(1).replace('.', ',')} ={' '}
              <span className="font-bold text-white">{win.H_building.toFixed(2)} м</span>
            </div>
            <div className="text-cyan-300">
              H/d = {win.H_building.toFixed(2)} / {win.buildingDepth.toFixed(2)} = {win.H_over_d.toFixed(2)} → cн = {win.c_n}, cп = {win.c_p}, Δc = {win.c_n} − ({win.c_p}) ={' '}
              <span className="font-bold text-white">{Number(win.delta_c.toFixed(4))}</span>
            </div>
            <div className="text-slate-300">
              ρн = 353/(273 + ({climate.t_coldest_5days_092})) = <b className="text-white">{win.rho_n.toFixed(2)}</b>; ρв = 353/(273 + {internalConditions.t_v}) = <b className="text-white">{win.rho_v.toFixed(2)}</b> кг/м³ (Δρ = {win.delta_rho.toFixed(2)})
            </div>
          </div>

          <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-1.5">
            <span className="text-slate-400 font-sans block font-semibold">
              3. Расчетная разность давлений Δpᵢ (пример для 1-го этажа):
            </span>
            <div className="text-slate-300">
              h₁ = hцок + Hэт/2 = {win.h_plinth.toFixed(2)} + {(win.floorHeight / 2).toFixed(2)} = <b className="text-white">{firstFloor?.height.toFixed(2)} м</b>, k₁ = <b className="text-sky-300">{firstFloor?.k_i.toFixed(3)}</b> (Тип {win.terrainType})
            </div>
            <div className="text-blue-300 break-words">
              Δp₁ = ({win.H_building.toFixed(2)} − {firstFloor?.height.toFixed(2)})·9,81·{win.delta_rho.toFixed(2)} + 0,5·{win.rho_n.toFixed(2)}·{win.v_sr}²·{Number(win.delta_c.toFixed(4))}·{firstFloor?.k_i.toFixed(3)} = {firstGravityTerm.toFixed(2)} + {firstWindTerm.toFixed(2)} ={' '}
              <span className="text-white font-bold">{firstFloor?.delta_p.toFixed(2)} Па</span>
            </div>
          </div>

          <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-1.5">
            <span className="text-slate-400 font-sans block font-semibold">
              4. Требуемое сопротивление воздухопроницанию Rв.тр (1-й этаж):
            </span>
            <div className="text-emerald-300 break-words">
              Rв.тр = (1 / {win.G_norm.toFixed(1)}) · ({firstFloor?.delta_p.toFixed(2)} / 10)^(2/3) ={' '}
              <span className="text-emerald-400 font-bold">{firstFloor?.R_v_required.toFixed(3)} м²·ч/кг</span>
            </div>
            <div className="text-slate-300">
              Верхняя граница: 1,2 · Rв.тр = 1,2 · {firstFloor?.R_v_required.toFixed(3)} = <b className="text-white">{firstFloor?.R_v_max.toFixed(3)} м²·ч/кг</b> →{' '}
              <span className="text-blue-300 font-semibold">Класс {firstFloor?.windowClassRangeText}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
