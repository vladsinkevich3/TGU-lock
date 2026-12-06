/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Рабочая область курсового проекта по дисциплине «Теплогенерирующие установки» (ТГУ, БНТУ 2005)
 */

import React, { useMemo, useState } from 'react';
import {
  Flame,
  CheckCircle2,
  AlertTriangle,
  Lock,
  ShieldCheck,
  Crown,
  KeyRound,
  RotateCcw,
  Calculator,
  FolderOpen,
} from 'lucide-react';
import { TGU_FUEL_VARIANTS } from '../data/tguFuels';
import {
  TGU_BOILERS_CATALOG,
  VTI_ECONOMIZER_PIPES,
  TABLE_4_AIR_LEAKS,
  TABLE_9_RECOMMENDED_TEMPS,
  TABLE_10_Q5_POINTS,
} from '../data/tguBoilers';
import {
  TguCourseworkInput,
  TguCourseworkCalculation,
  DEFAULT_TGU_SARATOV_MOSCOW_INPUT,
} from '../logic/tguCalculations';
import { TguReportView } from './TguReportView';
import type { TguNavTab } from './Header';

interface TguCalculatorProps {
  input: TguCourseworkInput;
  calc: TguCourseworkCalculation;
  activeSection: TguNavTab;
  onChangeSection: (tab: TguNavTab) => void;
  onChangeInput: (next: TguCourseworkInput) => void;
  isLicensed: boolean;
  isMaster: boolean;
  onRequireLicense: (message?: string) => void;
  onOpenLicenseModal: () => void;
  onOpenProjects: () => void;
  onPrintReport: () => void;
}

export const TguCalculator: React.FC<TguCalculatorProps> = ({
  input,
  calc,
  activeSection,
  onChangeInput,
  isLicensed,
  isMaster,
  onRequireLicense,
  onOpenLicenseModal,
  onOpenProjects,
  onPrintReport,
}) => {
  const [refFilter, setRefFilter] = useState<'all' | 'coal' | 'mazut' | 'gas'>('all');

  const { fuel, boiler, heatBalance, volumes, furnace, convective, economizer, auxiliaries } = calc;

  const coalFuels = useMemo(() => TGU_FUEL_VARIANTS.filter((f) => f.category === 'coal'), []);
  const mazutFuels = useMemo(() => TGU_FUEL_VARIANTS.filter((f) => f.category === 'mazut'), []);
  const gasFuels = useMemo(() => TGU_FUEL_VARIANTS.filter((f) => f.category === 'gas'), []);

  const compatibleBoilers = useMemo(() => {
    const filtered = TGU_BOILERS_CATALOG.filter((b) => b.allowedFuels.includes(fuel.category));
    return filtered.length > 0 ? filtered : TGU_BOILERS_CATALOG;
  }, [fuel.category]);

  const filteredRefFuels = useMemo(() => {
    if (refFilter === 'all') return TGU_FUEL_VARIANTS;
    return TGU_FUEL_VARIANTS.filter((f) => f.category === refFilter);
  }, [refFilter]);

  const recTemps = TABLE_9_RECOMMENDED_TEMPS[fuel.category];

  const guardEdit = (updater: () => TguCourseworkInput) => {
    if (!isLicensed && !isMaster) {
      onRequireLicense('Для смены варианта топлива, котла и параметров активируйте ключ предмета «ТГУ».');
      return;
    }
    onChangeInput(updater());
  };

  const handleFuelChange = (nextCode: string) => {
    guardEdit(() => {
      const nextFuel = TGU_FUEL_VARIANTS.find((f) => f.code === nextCode) ?? fuel;
      const validBoiler =
        TGU_BOILERS_CATALOG.find(
          (b) => b.id === input.boilerId && b.allowedFuels.includes(nextFuel.category)
        ) ??
        TGU_BOILERS_CATALOG.find((b) => b.allowedFuels.includes(nextFuel.category)) ??
        boiler;

      const defaultExitT =
        nextFuel.category === 'gas' ? 140 : nextFuel.category === 'mazut' ? 160 : 155;

      return {
        ...input,
        fuelCode: nextFuel.code,
        boilerId: validBoiler.id,
        exitGasTempC: defaultExitT,
      };
    });
  };

  const handleBoilerChange = (nextId: string) => {
    guardEdit(() => ({
      ...input,
      boilerId: nextId,
    }));
  };

  const handlePresetSaratovMoscow = () => {
    onChangeInput(DEFAULT_TGU_SARATOV_MOSCOW_INPUT);
  };

  return (
    <div className="space-y-5" data-testid="tgu-calculator-root">
      {/* Верхний баннер объекта расчёта (скрывается при печати ГОСТ-отчёта) */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 print:hidden">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span className="font-medium text-orange-300">
              Методическое пособие БНТУ (2005)
            </span>
            <span aria-hidden="true">·</span>
            {isMaster ? (
              <span className="inline-flex items-center gap-1 font-semibold text-amber-300">
                <Crown className="w-3.5 h-3.5" />
                Мастер-доступ ТГУ
              </span>
            ) : isLicensed ? (
              <span className="inline-flex items-center gap-1 font-semibold text-emerald-300">
                <ShieldCheck className="w-3.5 h-3.5" />
                Ключ ТГУ активен
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 font-semibold text-amber-300">
                <Lock className="w-3.5 h-3.5" />
                Демо-пример (Вариант 31)
              </span>
            )}
          </div>
          <h2 className="text-base sm:text-xl font-bold text-white leading-snug text-balance">
            Тепловой расчёт котлоагрегата {boiler.name} · Шифр {fuel.code} «{fuel.name}»
          </h2>
          <p className="text-xs text-slate-400">
            47 вариантов топлив (Табл. 1–2) · {TGU_BOILERS_CATALOG.length} котлоагрегата (Табл. 11–15) · экономайзеры ВТИ (Табл. 17)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenProjects}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5 text-amber-400" />
            <span>Сохранённые</span>
          </button>

          <button
            type="button"
            onClick={handlePresetSaratovMoscow}
            data-testid="tgu-preset-dkvr31-btn"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition cursor-pointer"
            title="Сбросить на эталонный Вариант 31: ДКВР-10-13, газ «Саратов — Москва»"
          >
            <RotateCcw className="w-3.5 h-3.5 text-orange-400" />
            <span>Вариант 31</span>
          </button>

          <button
            type="button"
            onClick={onOpenLicenseModal}
            data-testid="tgu-license-btn"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-orange-600 hover:bg-orange-500 text-white shadow-sm transition cursor-pointer"
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>{isLicensed ? 'Ключ ТГУ' : 'Активировать ключ'}</span>
          </button>
        </div>
      </div>

      {/* Панель выбора варианта топлива, котла и режимных параметров */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4 print:hidden">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="lg:col-span-2">
            <label
              htmlFor="tgu-fuel-select"
              className="block text-xs font-semibold text-slate-300 mb-1.5"
            >
              Вариант топлива (Табл. 1–2 методички, шифры 00–46)
            </label>
            <select
              id="tgu-fuel-select"
              data-testid="tgu-fuel-select"
              value={input.fuelCode}
              onChange={(e) => handleFuelChange(e.target.value)}
              className="w-full rounded-xl bg-slate-950 border border-slate-700 pl-3 pr-8 py-2 text-xs sm:text-sm text-white text-ellipsis outline-none focus:border-orange-500"
            >
              <optgroup label="Природные газы (Табл. 2, шифры 31–46)">
                {gasFuels.map((f) => (
                  <option key={f.code} value={f.code}>
                    {f.code} — {f.name} (Q_н^р = {f.Qnp.toLocaleString('ru-RU')} кДж/м³)
                  </option>
                ))}
              </optgroup>
              <optgroup label="Мазуты (Табл. 1, шифры 28–30)">
                {mazutFuels.map((f) => (
                  <option key={f.code} value={f.code}>
                    {f.code} — {f.name} (Q_н^р = {f.Qnp.toLocaleString('ru-RU')} кДж/кг)
                  </option>
                ))}
              </optgroup>
              <optgroup label="Твёрдые топлива / угли (Табл. 1, шифры 00–27)">
                {coalFuels.map((f) => (
                  <option key={f.code} value={f.code}>
                    {f.code} — {f.name} (Q_н^р = {f.Qnp.toLocaleString('ru-RU')} кДж/кг)
                  </option>
                ))}
              </optgroup>
            </select>
          </div>

          <div>
            <label
              htmlFor="tgu-boiler-select"
              className="block text-xs font-semibold text-slate-300 mb-1.5"
            >
              Котлоагрегат (Табл. 11–15)
            </label>
            <select
              id="tgu-boiler-select"
              data-testid="tgu-boiler-select"
              value={boiler.id}
              onChange={(e) => handleBoilerChange(e.target.value)}
              className="w-full rounded-xl bg-slate-950 border border-slate-700 pl-3 pr-8 py-2 text-xs sm:text-sm text-white text-ellipsis outline-none focus:border-orange-500"
            >
              {compatibleBoilers.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.nominalCapacity} {b.capacityUnit})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="tgu-vti-pipe-select"
              className="block text-xs font-semibold text-slate-300 mb-1.5"
            >
              Труба экономайзера ВТИ (Табл. 17)
            </label>
            <select
              id="tgu-vti-pipe-select"
              data-testid="tgu-vti-pipe-select"
              value={input.economizerPipeLengthMm}
              onChange={(e) =>
                guardEdit(() => ({
                  ...input,
                  economizerPipeLengthMm: Number(e.target.value) as 1500 | 2000 | 2500 | 3000,
                }))
              }
              className="w-full rounded-xl bg-slate-950 border border-slate-700 pl-3 pr-8 py-2 text-xs sm:text-sm text-white text-ellipsis outline-none focus:border-orange-500"
            >
              {VTI_ECONOMIZER_PIPES.map((p) => (
                <option key={p.lengthMm} value={p.lengthMm}>
                  L = {p.lengthMm} мм (f_э = {p.heatingSurfaceM2} м², {p.finCount} рёбер)
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Режимные числовые параметры */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-1">
          <div>
            <label htmlFor="tgu-load-input" className="block text-[11px] text-slate-400 mb-1">
              Нагрузка β (0,5–1,1)
            </label>
            <input
              id="tgu-load-input"
              type="number"
              step="0.05"
              min="0.3"
              max="1.2"
              value={input.loadRatio}
              onChange={(e) =>
                guardEdit(() => ({ ...input, loadRatio: parseFloat(e.target.value) || 1.0 }))
              }
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-white font-mono tabular-nums outline-none focus:border-orange-500"
            />
          </div>

          <div>
            <label htmlFor="tgu-tux-input" className="block text-[11px] text-slate-400 mb-1">
              ϑ_ух, °C ({recTemps.tuxMinC}–{recTemps.tuxMaxC})
            </label>
            <input
              id="tgu-tux-input"
              type="number"
              step="1"
              min="95"
              max="260"
              value={input.exitGasTempC}
              onChange={(e) =>
                guardEdit(() => ({ ...input, exitGasTempC: parseFloat(e.target.value) || 140 }))
              }
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-white font-mono tabular-nums outline-none focus:border-orange-500"
            />
          </div>

          <div>
            <label htmlFor="tgu-tfw-input" className="block text-[11px] text-slate-400 mb-1">
              t′_п.в. (до ВЭ), °C
            </label>
            <input
              id="tgu-tfw-input"
              type="number"
              step="1"
              min="20"
              max="180"
              value={input.feedWaterTempC}
              onChange={(e) =>
                guardEdit(() => ({ ...input, feedWaterTempC: parseFloat(e.target.value) || 100 }))
              }
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-white font-mono tabular-nums outline-none focus:border-orange-500"
            />
          </div>

          <div>
            <label htmlFor="tgu-thotair-input" className="block text-[11px] text-slate-400 mb-1">
              t_г.в. (воздух), °C
            </label>
            <input
              id="tgu-thotair-input"
              type="number"
              step="5"
              min="20"
              max="350"
              value={input.hotAirTempC}
              onChange={(e) =>
                guardEdit(() => ({ ...input, hotAirTempC: parseFloat(e.target.value) || 30 }))
              }
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-white font-mono tabular-nums outline-none focus:border-orange-500"
            />
          </div>

          <div>
            <label htmlFor="tgu-blowdown-input" className="block text-[11px] text-slate-400 mb-1">
              Продувка p_пр, %
            </label>
            <input
              id="tgu-blowdown-input"
              type="number"
              step="0.5"
              min="0"
              max="10"
              value={input.blowdownPercent}
              onChange={(e) =>
                guardEdit(() => ({
                  ...input,
                  blowdownPercent: parseFloat(e.target.value) || 0,
                }))
              }
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-white font-mono tabular-nums outline-none focus:border-orange-500"
            />
          </div>

          <div>
            <label htmlFor="tgu-n1-input" className="block text-[11px] text-slate-400 mb-1">
              Труб в ряду n₁, шт
            </label>
            <input
              id="tgu-n1-input"
              type="number"
              step="1"
              min="4"
              max="30"
              value={input.economizerPipesPerRow}
              onChange={(e) =>
                guardEdit(() => ({
                  ...input,
                  economizerPipesPerRow: parseInt(e.target.value, 10) || 10,
                }))
              }
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-white font-mono tabular-nums outline-none focus:border-orange-500"
            />
          </div>
        </div>
      </div>

      {/* Предупреждения по расчёту */}
      {calc.summaryNotes.length > 0 && (
        <div className="bg-amber-950/35 border border-amber-500/40 rounded-xl p-3.5 text-xs text-amber-200 space-y-1 print:hidden">
          {calc.summaryNotes.map((note, idx) => (
            <div key={idx} className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>{note}</span>
            </div>
          ))}
        </div>
      )}

      {/* Ключевые показатели расчёта */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 print:hidden">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5">
          <div className="text-[11px] text-slate-400">КПД брутто η_к.а.^бр</div>
          <div className="text-lg font-bold text-emerald-400 font-mono tabular-nums mt-0.5">
            {heatBalance.etaGross.toFixed(2)}%
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5 font-mono tabular-nums">
            φ = {heatBalance.phi.toFixed(4)}
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5">
          <div className="text-[11px] text-slate-400">Теплопроизвод. Q_к.а.</div>
          <div className="text-lg font-bold text-white font-mono tabular-nums mt-0.5">
            {heatBalance.Qka_kW.toFixed(0)} кВт
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5 font-mono tabular-nums">
            {(heatBalance.Qka_kW / 1000).toFixed(2)} МВт
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5">
          <div className="text-[11px] text-slate-400">Расход топлива B</div>
          <div className="text-lg font-bold text-sky-400 font-mono tabular-nums mt-0.5">
            {heatBalance.B_unitPerHour.toFixed(fuel.category === 'gas' ? 1 : 3)} {calc.fuelRateHourUnit}
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5 font-mono tabular-nums">
            B = {heatBalance.B_unitPerSec.toFixed(4)} {calc.fuelRateUnit}
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5">
          <div className="text-[11px] text-slate-400">На выходе из топки ϑ_т″</div>
          <div className="text-lg font-bold text-orange-400 font-mono tabular-nums mt-0.5">
            {furnace.furnaceExitTempC.toFixed(1)} °C
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5 font-mono tabular-nums">
            T_а = {furnace.adiabaticTempC.toFixed(0)} °C
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5">
          <div className="text-[11px] text-slate-400">Вода за ВЭ t_в″</div>
          <div className="text-lg font-bold text-cyan-400 font-mono tabular-nums mt-0.5">
            {economizer.waterTempOutC.toFixed(1)} °C
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5 font-mono tabular-nums">
            Запас до кип.: {economizer.subcoolingMarginC.toFixed(1)} °C
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5">
          <div className="text-[11px] text-slate-400">Сходимость расчёта</div>
          <div className="mt-1 flex items-center gap-1.5">
            {calc.overallConverged ? (
              <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-400">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                В норме (&le; 5%)
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-400">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                Проверить невязку
              </span>
            )}
          </div>
          <div className="text-[10px] text-slate-500 mt-1 font-mono tabular-nums">
            I пучок: {convective.bundle1.discrepancyPercent.toFixed(2)}% · II: {convective.bundle2.discrepancyPercent.toFixed(2)}%
          </div>
        </div>
      </div>

      {/* Раздел 1: Тепловой баланс и состав топлива */}
      {activeSection === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
            <h3 className="text-sm font-bold text-white flex flex-wrap items-center justify-between gap-2">
              <span>Характеристика топлива (шифр {fuel.code} · {fuel.name})</span>
              <span className="text-xs font-mono tabular-nums text-orange-300">
                Q_н^р = {fuel.Qnp.toLocaleString('ru-RU')} кДж/{calc.fuelUnitDenom}
              </span>
            </h3>

            {fuel.gas ? (
              <div className="grid grid-cols-4 sm:grid-cols-7 gap-2 text-center text-xs">
                {[
                  ['CH₄', fuel.gas.CH4],
                  ['C₂H₆', fuel.gas.C2H6],
                  ['C₃H₈', fuel.gas.C3H8],
                  ['C₄H₁₀', fuel.gas.C4H10],
                  ['C₅H₁₂', fuel.gas.C5H12],
                  ['N₂', fuel.gas.N2],
                  ['CO₂', fuel.gas.CO2],
                ].map(([k, v]) => (
                  <div key={String(k)} className="bg-slate-950 border border-slate-800 rounded-lg p-2">
                    <div className="text-[10px] text-slate-400">{k}</div>
                    <div className="font-mono tabular-nums font-bold text-white mt-0.5">{v}%</div>
                  </div>
                ))}
              </div>
            ) : (
              fuel.solidLiquid && (
                <div className="grid grid-cols-4 sm:grid-cols-7 gap-2 text-center text-xs">
                  {[
                    ['Wᵖ', fuel.solidLiquid.Wp],
                    ['Aᵖ', fuel.solidLiquid.Ap],
                    ['Sᵖ', fuel.solidLiquid.Sp],
                    ['Cᵖ', fuel.solidLiquid.Cp],
                    ['Hᵖ', fuel.solidLiquid.Hp],
                    ['Nᵖ', fuel.solidLiquid.Np],
                    ['Oᵖ', fuel.solidLiquid.Op],
                  ].map(([k, v]) => (
                    <div key={String(k)} className="bg-slate-950 border border-slate-800 rounded-lg p-2">
                      <div className="text-[10px] text-slate-400">{k}</div>
                      <div className="font-mono tabular-nums font-bold text-white mt-0.5">{v}%</div>
                    </div>
                  ))}
                </div>
              )
            )}

            <div className="pt-2 border-t border-slate-800 text-xs space-y-2">
              <div className="font-semibold text-slate-300">Паспортные данные котла {boiler.name}:</div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[11px] text-slate-400 tabular-nums">
                <span>Производительность: <b className="text-white">{boiler.nominalCapacity} {boiler.capacityUnit}</b></span>
                <span>Рабочее давление: <b className="text-white">{boiler.pressureMPa} МПа</b></span>
                <span>Объём топки V_т: <b className="text-white">{boiler.furnaceVolumeM3} м³</b></span>
                <span>Стены топки F_ст: <b className="text-white">{boiler.furnaceWallsAreaM2} м²</b></span>
                <span>Лучев. пов-ть H_л: <b className="text-white">{boiler.radiantSurfaceM2} м²</b></span>
                <span>I / II пучки: <b className="text-white">{boiler.convectiveBundle1M2} / {boiler.convectiveBundle2M2} м²</b></span>
              </div>
            </div>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
            <h3 className="text-sm font-bold text-white">
              Тепловой баланс котлоагрегата (Раздел 2)
            </h3>
            <div className="space-y-1.5 text-xs tabular-nums">
              {[
                ['Располагаемая теплота топлива Q_р^р', `${heatBalance.Qrp.toLocaleString('ru-RU')} кДж/${calc.fuelUnitDenom}`],
                ['Потери с уходящими газами q₂', `${heatBalance.q2.toFixed(2)} %`],
                ['Потери от химической неполноты сгорания q₃', `${heatBalance.q3.toFixed(2)} %`],
                ['Потери от механической неполноты сгорания q₄', `${heatBalance.q4.toFixed(2)} %`],
                ['Потери в окружающую среду q₅ (Табл. 10)', `${heatBalance.q5.toFixed(2)} %`],
                ['Потери с физическим теплом шлака q₆', `${heatBalance.q6.toFixed(2)} %`],
                ['КПД котлоагрегата брутто η_к.а.^бр', `${heatBalance.etaGross.toFixed(2)} %`],
                ['Коэффициент сохранения теплоты φ', `${heatBalance.phi.toFixed(4)}`],
                ['Полезная теплота котла Q_к.а.', `${heatBalance.Qka_kW.toFixed(1)} кВт`],
                ['Полный расход топлива B', `${heatBalance.B_unitPerSec.toFixed(4)} ${calc.fuelRateUnit} (${heatBalance.B_unitPerHour.toFixed(fuel.category === 'gas' ? 1 : 3)} ${calc.fuelRateHourUnit})`],
                ['Расчётный расход топлива B_p', `${heatBalance.Bp_unitPerSec.toFixed(4)} ${calc.fuelRateUnit} (${heatBalance.Bp_unitPerHour.toFixed(fuel.category === 'gas' ? 1 : 3)} ${calc.fuelRateHourUnit})`],
              ].map(([label, val]) => (
                <div key={label} className="flex items-center justify-between py-1 border-b border-slate-800/70 gap-3">
                  <span className="text-slate-300">{label}</span>
                  <span className="font-mono font-semibold text-white text-right">{val}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Раздел 2: Объёмы (Табл. 3) и энтальпии (Табл. 6–7) */}
      {activeSection === 'volumes' && (
        <div className="space-y-5">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3 overflow-x-auto">
            <h3 className="text-sm font-bold text-white">
              Таблица 3. Объёмы и характеристики продуктов сгорания по газоходам
            </h3>
            <table className="w-full text-xs text-left border-collapse tabular-nums">
              <thead>
                <tr className="border-b border-slate-700 text-slate-400">
                  <th className="py-2 pr-3">Газоход</th>
                  <th className="py-2 px-2 font-mono text-right">α′</th>
                  <th className="py-2 px-2 font-mono text-right">Δα</th>
                  <th className="py-2 px-2 font-mono text-right">α″</th>
                  <th className="py-2 px-2 font-mono text-right">α_ср</th>
                  <th className="py-2 px-2 font-mono text-right">V_H₂O</th>
                  <th className="py-2 px-2 font-mono text-right">V_г</th>
                  <th className="py-2 px-2 font-mono text-right">r_RO₂</th>
                  <th className="py-2 px-2 font-mono text-right">r_H₂O</th>
                  <th className="py-2 pl-2 font-mono text-right">G_г</th>
                </tr>
              </thead>
              <tbody>
                {volumes.gasPassTable3.map((row) => (
                  <tr key={row.sectionId} className="border-b border-slate-800/70 text-slate-200 hover:bg-slate-800/30">
                    <td className="py-2 pr-3 font-medium text-white">{row.sectionName}</td>
                    <td className="py-2 px-2 font-mono text-right">{row.alphaIn.toFixed(2)}</td>
                    <td className="py-2 px-2 font-mono text-right text-amber-300">{row.deltaAlpha.toFixed(2)}</td>
                    <td className="py-2 px-2 font-mono text-right">{row.alphaOut.toFixed(2)}</td>
                    <td className="py-2 px-2 font-mono text-right font-semibold">{row.alphaAvg.toFixed(3)}</td>
                    <td className="py-2 px-2 font-mono text-right">{row.VH2O.toFixed(2)}</td>
                    <td className="py-2 px-2 font-mono text-right">{row.Vg.toFixed(2)}</td>
                    <td className="py-2 px-2 font-mono text-right">{row.rRO2.toFixed(4)}</td>
                    <td className="py-2 px-2 font-mono text-right">{row.rH2O.toFixed(4)}</td>
                    <td className="py-2 pl-2 font-mono text-right">{row.Gg.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3 overflow-x-auto">
            <h3 className="text-sm font-bold text-white">
              Таблицы 6 и 7. Теоретические энтальпии газов H_г⁰, воздуха H_в⁰ и золы (c·ϑ)_зл (шифр {fuel.code})
            </h3>
            <table className="w-full text-xs text-left border-collapse tabular-nums">
              <thead>
                <tr className="border-b border-slate-700 text-slate-400">
                  <th className="py-2 pr-3">ϑ, °C</th>
                  {volumes.enthalpyTable6.map((r) => (
                    <th key={r.tempC} className="py-2 px-2 font-mono text-right">{r.tempC}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr className="border-b border-slate-800 text-white">
                  <td className="py-2 pr-3 font-semibold">H_г⁰, кДж/{calc.fuelUnitDenom}</td>
                  {volumes.enthalpyTable6.map((r) => (
                    <td key={r.tempC} className="py-2 px-2 font-mono text-right">{r.Hg0.toLocaleString('ru-RU')}</td>
                  ))}
                </tr>
                <tr className="border-b border-slate-800 text-sky-300">
                  <td className="py-2 pr-3 font-semibold">H_в⁰, кДж/{calc.fuelUnitDenom}</td>
                  {volumes.enthalpyTable6.map((r) => (
                    <td key={r.tempC} className="py-2 px-2 font-mono text-right">{r.Hv0.toLocaleString('ru-RU')}</td>
                  ))}
                </tr>
                <tr className="text-slate-400">
                  <td className="py-2 pr-3 font-semibold">(c·ϑ)_зл, кДж/кг</td>
                  {volumes.enthalpyTable6.map((r) => (
                    <td key={r.tempC} className="py-2 px-2 font-mono text-right">{r.ashCt}</td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Раздел 3: Топка и конвективные пучки */}
      {activeSection === 'furnace' && (
        <div className="space-y-5">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Flame className="w-4 h-4 text-orange-400" />
              <span>Поверочный тепловой расчёт топки (Раздел 3)</span>
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 text-xs tabular-nums">
              {[
                ['Избыток воздуха α_т″', furnace.alphaT.toFixed(2)],
                ['Полезное тепловыделение Q_т', `${Math.round(furnace.QT).toLocaleString('ru-RU')} кДж/${calc.fuelUnitDenom}`],
                ['Адиабатическая темп. ϑ_а', `${furnace.adiabaticTempC.toFixed(1)} °C (${furnace.adiabaticTempK.toFixed(0)} К)`],
                ['Темп. выхода из топки ϑ_т″', `${furnace.furnaceExitTempC.toFixed(1)} °C (${furnace.furnaceExitTempK.toFixed(0)} К)`],
                ['Теплоёмкость Vc_ср', `${furnace.Vccp.toFixed(2)} кДж/(${calc.fuelUnitDenom}·К)`],
                ['Критерий Больцмана Bo', furnace.boltzmannBo.toFixed(4)],
                ['Степень черноты топки a_т', `${furnace.furnaceEmissivity.toFixed(3)} (a_ф=${furnace.flameEmissivity.toFixed(3)})`],
                ['Лучистое тепло Q_л', `${Math.round(furnace.radiantHeatQl).toLocaleString('ru-RU')} кДж/${calc.fuelUnitDenom}`],
                ['Напряжение объёма q_V', `${furnace.furnaceVolumeHeatLoadKWm3.toFixed(1)} кВт/м³`],
                ['Напряжение пов-ти H_л (q_л)', `${furnace.furnaceThermalTensionAreaKWm2.toFixed(1)} кВт/м²`],
                ['Эффективная толщина s', `${furnace.effectiveLayerM.toFixed(2)} м (Ψ_ср=${furnace.psiMean.toFixed(2)}, M=${furnace.paramM.toFixed(2)})`],
                ['Погрешность итерации ϑ_т″', `${furnace.discrepancyPercent.toFixed(3)} °C (${furnace.converged ? 'OK' : '>1 °C'})`],
              ].map(([k, v]) => (
                <div key={k} className="bg-slate-950/70 border border-slate-800 rounded-xl p-2.5">
                  <div className="text-[11px] text-slate-400">{k}</div>
                  <div className="font-mono font-bold text-white mt-0.5">{v}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3 overflow-x-auto">
            <h3 className="text-sm font-bold text-white">
              Конвективные поверхности нагрева котла (Разделы 4–5)
            </h3>
            <table className="w-full text-xs text-left border-collapse tabular-nums">
              <thead>
                <tr className="border-b border-slate-700 text-slate-400">
                  <th className="py-2 pr-3">Поверхность</th>
                  <th className="py-2 px-2 font-mono text-right">H, м²</th>
                  <th className="py-2 px-2 font-mono text-right">ϑ′ → ϑ″, °C</th>
                  <th className="py-2 px-2 font-mono text-right">w_г, м/с</th>
                  <th className="py-2 px-2 font-mono text-right">k, Вт/(м²·К)</th>
                  <th className="py-2 px-2 font-mono text-right">Δt, °C</th>
                  <th className="py-2 px-2 font-mono text-right">Q_б, кДж</th>
                  <th className="py-2 px-2 font-mono text-right">Q_т, кДж</th>
                  <th className="py-2 pl-2 font-mono text-right">Невязка</th>
                </tr>
              </thead>
              <tbody>
                {[
                  ...(convective.superheater ? [convective.superheater] : []),
                  convective.bundle1,
                  convective.bundle2,
                ].map((s) => (
                  <tr key={s.id} className="border-b border-slate-800 text-slate-200 hover:bg-slate-800/30">
                    <td className="py-2.5 pr-3 font-semibold text-white">{s.name}</td>
                    <td className="py-2.5 px-2 font-mono text-right">{s.surfaceAreaM2.toFixed(1)}</td>
                    <td className="py-2.5 px-2 font-mono text-right text-orange-300">
                      {s.gasTempInC.toFixed(0)} → {s.gasTempOutC.toFixed(0)}
                    </td>
                    <td className="py-2.5 px-2 font-mono text-right">{s.gasVelocityMs.toFixed(2)}</td>
                    <td className="py-2.5 px-2 font-mono text-right">{s.overallHeatCoeffK.toFixed(1)}</td>
                    <td className="py-2.5 px-2 font-mono text-right">{s.logMeanDeltaTC.toFixed(1)}</td>
                    <td className="py-2.5 px-2 font-mono text-right">{Math.round(s.heatBalanceQbKj).toLocaleString('ru-RU')}</td>
                    <td className="py-2.5 px-2 font-mono text-right">{Math.round(s.heatTransferQtKj).toLocaleString('ru-RU')}</td>
                    <td className="py-2.5 pl-2 font-mono text-right">
                      <span className={s.converged ? 'text-emerald-400 font-bold' : 'text-amber-400 font-bold'}>
                        {s.discrepancyPercent.toFixed(2)}%
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Раздел 4: Водяной экономайзер ВТИ и ТДМ */}
      {activeSection === 'economizer' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
            <h3 className="text-sm font-bold text-white">
              Чугунный ребристый экономайзер ВТИ (Раздел 6, Табл. 17)
            </h3>
            <div className="space-y-1.5 text-xs tabular-nums">
              {[
                ['Длина ребристой трубы L (Табл. 17)', `${calc.economizerPipe.lengthMm} мм (${calc.economizerPipe.finCount} рёбер, f_э = ${calc.economizerPipe.heatingSurfaceM2} м²)`],
                ['Температура газов (вход → выход)', `${economizer.gasTempInC.toFixed(1)} → ${economizer.gasTempOutC.toFixed(1)} °C`],
                ['Температура воды (вход → выход)', `${economizer.waterTempInC.toFixed(1)} → ${economizer.waterTempOutC.toFixed(1)} °C`],
                ['Запас до кипения (t_кип = ' + economizer.boilingTempC.toFixed(1) + ' °C)', `${economizer.subcoolingMarginC.toFixed(1)} °C (${economizer.isNonBoilingSafe ? 'Некипящий — норма ≥ 20 °C' : 'Предупреждение'})`],
                ['Тепловосприятие экономайзера Q_э', `${economizer.QeconomizerKW.toFixed(1)} кВт (${Math.round(economizer.QeconomizerKjPerFuel)} кДж/${calc.fuelUnitDenom})`],
                ['Скорость воды w_в / газов w_г', `${economizer.waterVelocityMs.toFixed(2)} м/с / ${economizer.gasVelocityMs.toFixed(2)} м/с`],
                ['Коэффициент теплопередачи k_э', `${economizer.heatCoeffKE.toFixed(1)} Вт/(м²·К) (Δt = ${economizer.logMeanDeltaTC.toFixed(1)} °C)`],
                ['Расчётная поверхность H_э.расч', `${economizer.requiredSurfaceM2.toFixed(1)} м²`],
                ['Компоновка (n₁ × z₂)', `${economizer.pipesPerRowN1} × ${economizer.rowCountZ2} = ${economizer.totalPipesCount} труб`],
                ['Принятая поверхность H_э.прин', `${economizer.installedSurfaceM2.toFixed(1)} м² (масса ${economizer.totalMassKg.toLocaleString('ru-RU')} кг)`],
              ].map(([k, v]) => (
                <div key={k} className="flex items-center justify-between py-1 border-b border-slate-800/70 gap-3">
                  <span className="text-slate-300">{k}</span>
                  <span className="font-mono font-semibold text-white text-right">{v}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
            <h3 className="text-sm font-bold text-white">
              Тягодутьевые машины и водный режим (Разделы 7–8)
            </h3>
            <div className="space-y-1.5 text-xs tabular-nums">
              {[
                ['Расход воздуха дутьевого вентилятора V_в', `${auxiliaries.airFlowM3s.toFixed(2)} м³/с (${(auxiliaries.airFlowM3s * 3600).toFixed(0)} м³/ч)`],
                ['Расчётная подача ВД с запасом (+10%)', `${auxiliaries.recommendedFanMarginFlowM3h.toFixed(0)} м³/ч`],
                ['Объём уходящих дымовых газов V_ух', `${auxiliaries.flueGasFlowM3s.toFixed(2)} м³/с (${(auxiliaries.flueGasFlowM3s * 3600).toFixed(0)} м³/ч)`],
                ['Расчётная подача дымососа с запасом (+10%)', `${auxiliaries.recommendedSmokeMarginFlowM3h.toFixed(0)} м³/ч`],
                ['Непрерывная продувка котла D_пр', `${auxiliaries.blowdownWaterKgs.toFixed(4)} кг/с (${(auxiliaries.blowdownWaterKgs * 3.6).toFixed(3)} т/ч)`],
                ['Расчётная нагрузка ВПУ (подпитка котельной)', `${auxiliaries.rawWaterDemandKgs.toFixed(3)} кг/с (${(auxiliaries.rawWaterDemandKgs * 3.6).toFixed(2)} т/ч)`],
              ].map(([k, v]) => (
                <div key={k} className="flex items-center justify-between py-1 border-b border-slate-800/70 gap-3">
                  <span className="text-slate-300">{k}</span>
                  <span className="font-mono font-semibold text-white text-right">{v}</span>
                </div>
              ))}
            </div>

            <div className="pt-3 border-t border-slate-800 text-[11px] text-slate-400 space-y-1">
              <div className="font-semibold text-slate-300">Справка методички БНТУ по Табл. 4 и Табл. 10:</div>
              <div>Присосы: топка газомазутная Δα={TABLE_4_AIR_LEAKS.furnaceGasMazutTight}, I пучок={TABLE_4_AIR_LEAKS.bundle1}, II пучок={TABLE_4_AIR_LEAKS.bundle2}, ВЭ в обшивке={TABLE_4_AIR_LEAKS.economizerCastCased}.</div>
              <div>
                Табл. 10 (q₅): {TABLE_10_Q5_POINTS.slice(0, 7).map((p) => `${p.D_th} т/ч → ${p.q5}%`).join(' · ')}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Раздел 5: ВПУ, ТЭП и Итоговый отчёт ГОСТ */}
      {activeSection === 'report' && <TguReportView calc={calc} onPrint={onPrintReport} />}

      {/* Раздел 6: Все формулы с числами + каталог 47 вариантов */}
      {activeSection === 'reference' && (
        <div className="space-y-5">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3 overflow-x-auto">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Calculator className="w-4 h-4 text-orange-400" />
              <span>Ключевые формулы методички БНТУ с подстановкой чисел ({boiler.name}, шифр {fuel.code})</span>
            </h3>
            <table className="w-full text-xs text-left border-collapse tabular-nums">
              <thead>
                <tr className="border-b border-slate-700 text-slate-400">
                  <th className="py-2 pr-2">№</th>
                  <th className="py-2 px-2">Величина</th>
                  <th className="py-2 px-2">Расчётная формула</th>
                  <th className="py-2 px-2">Подстановка чисел</th>
                  <th className="py-2 pl-2 text-right">Итог</th>
                </tr>
              </thead>
              <tbody>
                {calc.formulas.map((f) => (
                  <tr key={f.number + f.title} className="border-b border-slate-800/70 text-slate-200 align-top">
                    <td className="py-2 pr-2 font-mono text-orange-300 whitespace-nowrap">{f.number}</td>
                    <td className="py-2 px-2 font-medium text-white">{f.title}</td>
                    <td className="py-2 px-2 font-mono text-[11px] text-slate-300">{f.symbolic}</td>
                    <td className="py-2 px-2 font-mono text-[11px] text-slate-400">{f.substituted}</td>
                    <td className="py-2 pl-2 font-mono font-bold text-emerald-300 text-right whitespace-nowrap">
                      {f.result} {f.unit !== '—' ? f.unit : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3 overflow-x-auto">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-white">
                Полный каталог топливных вариантов методички (Табл. 1–2: шифры 00–46)
              </h3>
              <div className="flex items-center gap-1.5 text-xs">
                {[
                  ['all', `Все (${TGU_FUEL_VARIANTS.length})`],
                  ['gas', `Газы (${gasFuels.length})`],
                  ['mazut', `Мазуты (${mazutFuels.length})`],
                  ['coal', `Угли (${coalFuels.length})`],
                ].map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setRefFilter(k as 'all' | 'coal' | 'mazut' | 'gas')}
                    className={`px-2.5 py-1 rounded-lg font-medium transition cursor-pointer ${
                      refFilter === k
                        ? 'bg-orange-600 text-white'
                        : 'bg-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <table className="w-full text-xs text-left border-collapse tabular-nums">
              <thead>
                <tr className="border-b border-slate-700 text-slate-400">
                  <th className="py-2 pr-2">Шифр</th>
                  <th className="py-2 px-2">Наименование</th>
                  <th className="py-2 px-2 font-mono text-right">Q_н^р</th>
                  <th className="py-2 px-2 font-mono text-right">V⁰</th>
                  <th className="py-2 px-2 font-mono text-right">V_RO₂</th>
                  <th className="py-2 px-2 font-mono text-right">V_N₂⁰</th>
                  <th className="py-2 px-2 font-mono text-right">V_H₂O⁰</th>
                  <th className="py-2 px-2 font-mono text-right">V_г⁰</th>
                  <th className="py-2 pl-2 text-right">Действие</th>
                </tr>
              </thead>
              <tbody>
                {filteredRefFuels.map((f) => {
                  const selected = f.code === input.fuelCode;
                  return (
                    <tr
                      key={f.code}
                      className={`border-b border-slate-800/70 ${
                        selected ? 'bg-orange-950/30 text-white' : 'text-slate-300'
                      }`}
                    >
                      <td className="py-1.5 pr-2 font-mono font-bold text-orange-300">{f.code}</td>
                      <td className="py-1.5 px-2">{f.name}</td>
                      <td className="py-1.5 px-2 font-mono text-right">{f.Qnp.toLocaleString('ru-RU')}</td>
                      <td className="py-1.5 px-2 font-mono text-right">{f.V0.toFixed(2)}</td>
                      <td className="py-1.5 px-2 font-mono text-right">{f.VRO2.toFixed(2)}</td>
                      <td className="py-1.5 px-2 font-mono text-right">{f.VN2_0.toFixed(2)}</td>
                      <td className="py-1.5 px-2 font-mono text-right">{f.VH2O_0.toFixed(2)}</td>
                      <td className="py-1.5 px-2 font-mono text-right">{f.Vg0.toFixed(2)}</td>
                      <td className="py-1.5 pl-2 text-right">
                        <button
                          type="button"
                          onClick={() => handleFuelChange(f.code)}
                          className={`px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer ${
                            selected
                              ? 'bg-emerald-600 text-white'
                              : 'bg-slate-800 hover:bg-orange-600 text-slate-200'
                          }`}
                        >
                          {selected ? 'Выбран' : 'Выбрать'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
