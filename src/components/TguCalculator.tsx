/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Рабочая область курсового проекта по дисциплине «Теплогенерирующие установки» (ТГУ, БНТУ 2005)
 */

import React, { useMemo } from 'react';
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
  Wind,
  Droplets,
  Gauge,
  TrendingUp,
  MessageSquarePlus,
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
  FormulaStep,
  DEFAULT_TGU_SARATOV_MOSCOW_INPUT,
} from '../logic/tguCalculations';
import { TguReportView } from './TguReportView';
import { HThetaChartSvg, BundleIntersectionSvg } from './TguCharts';
import type { TguNavTab } from './Header';

interface TguCalculatorProps {
  input: TguCourseworkInput;
  calc: TguCourseworkCalculation;
  activeSection: TguNavTab;
  onChangeSection: (tab: TguNavTab) => void;
  onChangeInput: (next: TguCourseworkInput) => void;
  onCalculate: () => void;
  isDirty: boolean;
  isVariantLocked: boolean;
  isLicensed: boolean;
  isMaster: boolean;
  onRequireLicense: (message?: string) => void;
  onOpenLicenseModal: () => void;
  onOpenChangeRequest?: () => void;
  onOpenProjects: () => void;
  onPrintReport: () => void;
}

const SectionFormulaCards: React.FC<{
  title: string;
  steps: FormulaStep[];
}> = ({ title, steps }) => {
  if (steps.length === 0) return null;
  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
      <h4 className="text-xs sm:text-sm font-bold text-white flex items-center gap-2">
        <Calculator className="w-4 h-4 text-orange-400 shrink-0" />
        <span>{title}</span>
      </h4>
      <div className="space-y-2.5">
        {steps.map((f) => (
          <div
            key={f.number + f.title}
            className="bg-slate-950/75 border border-slate-800 rounded-xl p-3 space-y-1.5 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-semibold text-white">
                <span className="font-mono text-orange-300 mr-2">{f.number}</span>
                <span>{f.title}</span>
              </div>
              <span className="font-mono font-bold text-emerald-300 tabular-nums">
                = {f.result} {f.unit !== '—' ? f.unit : ''}
              </span>
            </div>
            <div className="font-mono text-[11px] text-sky-300/90 break-words">
              Формула: {f.symbolic}
            </div>
            <div className="font-mono text-[11px] text-slate-400 break-words">
              Расчёт: {f.substituted}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export const TguCalculator: React.FC<TguCalculatorProps> = ({
  input,
  calc,
  activeSection,
  onChangeInput,
  onCalculate,
  isDirty,
  isVariantLocked,
  isLicensed,
  isMaster,
  onRequireLicense,
  onOpenLicenseModal,
  onOpenChangeRequest,
  onOpenProjects,
  onPrintReport,
}) => {
  const {
    boiler,
    heatBalance,
    volumes,
    furnace,
    convective,
    economizer,
    aerodynamics,
    heatScheme,
    wpu,
    tep,
    formulas,
  } = calc;

  const draftFuel = useMemo(
    () => TGU_FUEL_VARIANTS.find((f) => f.code === input.fuelCode) ?? calc.fuel,
    [input.fuelCode, calc.fuel]
  );
  const draftBoiler = useMemo(
    () => TGU_BOILERS_CATALOG.find((b) => b.id === input.boilerId) ?? calc.boiler,
    [input.boilerId, calc.boiler]
  );

  const coalFuels = useMemo(() => TGU_FUEL_VARIANTS.filter((f) => f.category === 'coal'), []);
  const mazutFuels = useMemo(() => TGU_FUEL_VARIANTS.filter((f) => f.category === 'mazut'), []);
  const gasFuels = useMemo(() => TGU_FUEL_VARIANTS.filter((f) => f.category === 'gas'), []);

  const compatibleBoilers = useMemo(() => {
    const filtered = TGU_BOILERS_CATALOG.filter((b) => b.allowedFuels.includes(draftFuel.category));
    return filtered.length > 0 ? filtered : TGU_BOILERS_CATALOG;
  }, [draftFuel.category]);

  const formulasBySec = (secNum: FormulaStep['sectionNumber']) =>
    formulas.filter((f) => f.sectionNumber === secNum);

  const recTemps = TABLE_9_RECOMMENDED_TEMPS[draftFuel.category];
  const fuel = calc.fuel;

  const guardEdit = (updater: () => TguCourseworkInput, isMetadataOnly = false) => {
    if (isMetadataOnly) {
      onChangeInput(updater());
      return;
    }
    if (!isLicensed && !isMaster) {
      onRequireLicense('Для смены варианта топлива, котла и параметров активируйте единый ключ «ТГУ».');
      return;
    }
    if (isVariantLocked && !isMaster) {
      return;
    }
    onChangeInput(updater());
  };

  const handleFuelChange = (nextCode: string) => {
    guardEdit(() => {
      const nextFuel = TGU_FUEL_VARIANTS.find((f) => f.code === nextCode) ?? draftFuel;
      const validBoiler =
        TGU_BOILERS_CATALOG.find(
          (b) => b.id === input.boilerId && b.allowedFuels.includes(nextFuel.category)
        ) ??
        TGU_BOILERS_CATALOG.find((b) => b.allowedFuels.includes(nextFuel.category)) ??
        draftBoiler;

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
    if (isVariantLocked && !isMaster) return;
    onChangeInput(DEFAULT_TGU_SARATOV_MOSCOW_INPUT);
  };

  const showCompactParamsBar = activeSection !== 'overview' && activeSection !== 'report';

  return (
    <div className="space-y-5" data-testid="tgu-calculator-root">
      {/* Верхний баннер объекта расчёта */}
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
            disabled={isVariantLocked && !isMaster}
            data-testid="tgu-preset-dkvr31-btn"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            title={
              isVariantLocked && !isMaster
                ? 'Вариант зафиксирован за вашим ключом после нажатия «Рассчитать»'
                : 'Сбросить на эталонный Вариант 31: ДКВР-10-13, газ «Саратов — Москва»'
            }
          >
            <RotateCcw className="w-3.5 h-3.5 text-orange-400" />
            <span>Вариант 31</span>
          </button>

          <button
            type="button"
            onClick={onCalculate}
            disabled={isVariantLocked && !isMaster}
            data-testid="tgu-calculate-btn"
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold shadow-sm transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
              isVariantLocked && !isMaster
                ? 'bg-emerald-900/60 text-emerald-200 border border-emerald-500/40'
                : isDirty
                ? 'bg-emerald-600 hover:bg-emerald-500 text-white ring-2 ring-emerald-400/50 animate-pulse'
                : 'bg-emerald-600 hover:bg-emerald-500 text-white'
            }`}
            title={
              isVariantLocked && !isMaster
                ? 'Расчёт выполнен, вариант заблокирован для изменения'
                : 'Выполнить полный расчёт по выбранному варианту и зафиксировать вариант'
            }
          >
            <Calculator className="w-3.5 h-3.5" />
            <span>{isVariantLocked && !isMaster ? 'Рассчитано (зафиксировано)' : 'Рассчитать'}</span>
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

      {/* Плашка фиксации варианта или нерассчитанных изменений */}
      {isVariantLocked && !isMaster && (
        <div
          data-testid="tgu-variant-locked-banner"
          className="bg-amber-950/35 border border-amber-500/40 rounded-xl px-4 py-2.5 text-xs text-amber-200 flex flex-wrap items-center justify-between gap-3 print:hidden"
        >
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              <b>Вариант расчёта зафиксирован после нажатия «Рассчитать»</b> (шифр {calc.fuel.code}, {calc.boiler.name}). Изменение шифра топлива, котла и расчётных параметров заблокировано.
            </span>
          </div>
          {onOpenChangeRequest && (
            <button
              type="button"
              onClick={onOpenChangeRequest}
              data-testid="tgu-locked-change-request-btn"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600/25 hover:bg-sky-600/40 text-sky-200 border border-sky-500/40 font-semibold shrink-0 cursor-pointer transition"
            >
              <MessageSquarePlus className="w-3.5 h-3.5" />
              <span>Запросить изменение</span>
            </button>
          )}
        </div>
      )}
      {!isVariantLocked && isDirty && (
        <div
          data-testid="tgu-dirty-banner"
          className="bg-emerald-950/35 border border-emerald-500/40 rounded-xl px-4 py-2.5 text-xs text-emerald-200 flex items-center justify-between gap-3 print:hidden"
        >
          <div className="flex items-center gap-2">
            <Calculator className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>
              Исходные данные изменены ({draftFuel.code} · {draftBoiler.name}). Нажмите кнопку <b>«Рассчитать»</b> для пересчёта всех разделов и фиксации варианта.
            </span>
          </div>
          <button
            type="button"
            onClick={onCalculate}
            className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold shrink-0 cursor-pointer"
          >
            Рассчитать
          </button>
        </div>
      )}

      {/* Ввод исходных данных (на 1-м листе развёрнут полностью; на расчётных вкладках 2–7 — компактно) */}
      {(activeSection === 'overview' || showCompactParamsBar) && (
        <div
          data-testid="tgu-input-panel"
          className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4 print:hidden"
        >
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
                disabled={isVariantLocked && !isMaster}
                onChange={(e) => handleFuelChange(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-700 pl-3 pr-8 py-2 text-xs sm:text-sm text-white text-ellipsis outline-none focus:border-orange-500 disabled:opacity-55 disabled:cursor-not-allowed"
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
                value={draftBoiler.id}
                disabled={isVariantLocked && !isMaster}
                onChange={(e) => handleBoilerChange(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-700 pl-3 pr-8 py-2 text-xs sm:text-sm text-white text-ellipsis outline-none focus:border-orange-500 disabled:opacity-55 disabled:cursor-not-allowed"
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
                disabled={isVariantLocked && !isMaster}
                onChange={(e) =>
                  guardEdit(() => ({
                    ...input,
                    economizerPipeLengthMm: Number(e.target.value) as 1500 | 2000 | 2500 | 3000,
                  }))
                }
                className="w-full rounded-xl bg-slate-950 border border-slate-700 pl-3 pr-8 py-2 text-xs sm:text-sm text-white text-ellipsis outline-none focus:border-orange-500 disabled:opacity-55 disabled:cursor-not-allowed"
              >
                {VTI_ECONOMIZER_PIPES.map((p) => (
                  <option key={p.lengthMm} value={p.lengthMm}>
                    L = {p.lengthMm} мм (f_э = {p.heatingSurfaceM2} м², {p.finCount} рёбер)
                  </option>
                ))}
              </select>
            </div>
          </div>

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
                disabled={isVariantLocked && !isMaster}
                onChange={(e) =>
                  guardEdit(() => ({ ...input, loadRatio: parseFloat(e.target.value) || 1.0 }))
                }
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-white font-mono tabular-nums outline-none focus:border-orange-500 disabled:opacity-55 disabled:cursor-not-allowed"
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
                disabled={isVariantLocked && !isMaster}
                onChange={(e) =>
                  guardEdit(() => ({ ...input, exitGasTempC: parseFloat(e.target.value) || 140 }))
                }
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-white font-mono tabular-nums outline-none focus:border-orange-500 disabled:opacity-55 disabled:cursor-not-allowed"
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
                disabled={isVariantLocked && !isMaster}
                onChange={(e) =>
                  guardEdit(() => ({ ...input, feedWaterTempC: parseFloat(e.target.value) || 100 }))
                }
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-white font-mono tabular-nums outline-none focus:border-orange-500 disabled:opacity-55 disabled:cursor-not-allowed"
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
                disabled={isVariantLocked && !isMaster}
                onChange={(e) =>
                  guardEdit(() => ({ ...input, hotAirTempC: parseFloat(e.target.value) || 30 }))
                }
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-white font-mono tabular-nums outline-none focus:border-orange-500 disabled:opacity-55 disabled:cursor-not-allowed"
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
                disabled={isVariantLocked && !isMaster}
                onChange={(e) =>
                  guardEdit(() => ({
                    ...input,
                    blowdownPercent: parseFloat(e.target.value) || 0,
                  }))
                }
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-white font-mono tabular-nums outline-none focus:border-orange-500 disabled:opacity-55 disabled:cursor-not-allowed"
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
                disabled={isVariantLocked && !isMaster}
                onChange={(e) =>
                  guardEdit(() => ({
                    ...input,
                    economizerPipesPerRow: parseInt(e.target.value, 10) || 10,
                  }))
                }
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-white font-mono tabular-nums outline-none focus:border-orange-500 disabled:opacity-55 disabled:cursor-not-allowed"
              />
            </div>
          </div>

          {activeSection === 'overview' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-800/80">
              <div>
                <label htmlFor="tgu-student-name" className="block text-[11px] text-slate-400 mb-1">
                  Студент (для отчёта ГОСТ)
                </label>
                <input
                  id="tgu-student-name"
                  type="text"
                  placeholder="Иванов И. И."
                  value={input.studentName ?? ''}
                  onChange={(e) => guardEdit(() => ({ ...input, studentName: e.target.value }), true)}
                  className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-white outline-none focus:border-orange-500"
                />
              </div>
              <div>
                <label htmlFor="tgu-group-name" className="block text-[11px] text-slate-400 mb-1">
                  Учебная группа
                </label>
                <input
                  id="tgu-group-name"
                  type="text"
                  placeholder="гр. 11004224"
                  value={input.groupName ?? ''}
                  onChange={(e) => guardEdit(() => ({ ...input, groupName: e.target.value }), true)}
                  className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-white outline-none focus:border-orange-500"
                />
              </div>
              <div>
                <label htmlFor="tgu-coldair-input" className="block text-[11px] text-slate-400 mb-1">
                  Температура холодного воздуха t_х.в., °C
                </label>
                <input
                  id="tgu-coldair-input"
                  type="number"
                  step="5"
                  min="-20"
                  max="50"
                  value={input.coldAirTempC}
                  disabled={isVariantLocked && !isMaster}
                  onChange={(e) =>
                    guardEdit(() => ({
                      ...input,
                      coldAirTempC: parseFloat(e.target.value) || 30,
                    }))
                  }
                  className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-white font-mono tabular-nums outline-none focus:border-orange-500 disabled:opacity-55 disabled:cursor-not-allowed"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Предупреждения по расчёту (только на расчётных вкладках 2–7) */}
      {activeSection !== 'overview' && activeSection !== 'report' && calc.summaryNotes.length > 0 && (
        <div className="bg-amber-950/35 border border-amber-500/40 rounded-xl p-3.5 text-xs text-amber-200 space-y-1 print:hidden">
          {calc.summaryNotes.map((note, idx) => (
            <div key={idx} className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>{note}</span>
            </div>
          ))}
        </div>
      )}

      {/* Ключевые показатели расчёта — убраны с 1-го листа по требованию («с первого листа убери баланс») */}
      {activeSection !== 'overview' && activeSection !== 'report' && (
        <div
          data-testid="tgu-kpi-strip"
          className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 print:hidden"
        >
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
      )}

      {/* =================================================================== */}
      {/* ВКЛАДКА 1: ТОЛЬКО ИСХОДНЫЕ ДАННЫЕ (БЕЗ ТЕПЛОВОГО БАЛАНСА!)           */}
      {/* =================================================================== */}
      {activeSection === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5" data-testid="tgu-section-overview">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
            <h3 className="text-sm font-bold text-white flex flex-wrap items-center justify-between gap-2">
              <span>Таблица 1.1. Состав и характеристики топлива (шифр {fuel.code} · {fuel.name})</span>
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

            <div className="pt-2 border-t border-slate-800 text-xs space-y-1.5 tabular-nums">
              <div className="font-semibold text-slate-300 mb-1">Табличные стехиометрические величины топлива:</div>
              {[
                ['Теоретический объём воздуха V⁰', `${fuel.V0.toFixed(2)} м³/${calc.fuelUnitDenom}`],
                ['Объём трёхатомных газов V_RO₂', `${fuel.VRO2.toFixed(2)} м³/${calc.fuelUnitDenom}`],
                ['Объём азота V_N₂⁰', `${fuel.VN2_0.toFixed(2)} м³/${calc.fuelUnitDenom}`],
                ['Объём водяных паров V_H₂O⁰', `${fuel.VH2O_0.toFixed(2)} м³/${calc.fuelUnitDenom}`],
                ['Теоретический объём дымовых газов V_г⁰', `${fuel.Vg0.toFixed(2)} м³/${calc.fuelUnitDenom}`],
              ].map(([k, v]) => (
                <div key={k} className="flex items-center justify-between py-1 border-b border-slate-800/60">
                  <span className="text-slate-400">{k}</span>
                  <span className="font-mono text-white font-semibold">{v}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
            <h3 className="text-sm font-bold text-white">
              Таблица 1.2. Конструктивные и режимные параметры котла {boiler.name}
            </h3>
            <div className="space-y-1.5 text-xs tabular-nums">
              {[
                ['Номинальная производительность', `${boiler.nominalCapacity} ${boiler.capacityUnit} (режим β = ${input.loadRatio.toFixed(2)})`],
                ['Рабочее давление пара / воды', `${boiler.pressureMPa.toFixed(2)} МПа`],
                ['Температура перегретого / насыщ. пара', `${boiler.outletTempC} °C`],
                ['Температура питательной воды (до ВЭ) t′_п.в.', `${input.feedWaterTempC} °C`],
                ['Принятая температура уходящих газов ϑ_ух', `${input.exitGasTempC} °C`],
                ['Температура холодного / горячего воздуха', `${input.coldAirTempC} °C / ${input.hotAirTempC} °C`],
                ['Непрерывная продувка котла p_пр', `${input.blowdownPercent.toFixed(1)} %`],
                ['Объём топочной камеры V_т', `${boiler.furnaceVolumeM3} м³`],
                ['Площадь стен топки F_ст / лучевоспр. H_л', `${boiler.furnaceWallsAreaM2} м² / ${boiler.radiantSurfaceM2} м²`],
                ['Эффективная толщина излучающего слоя s', `${boiler.effectiveLayerM} м`],
                ['Поверхности I и II конвективных пучков', `${boiler.convectiveBundle1M2} м² / ${boiler.convectiveBundle2M2} м²`],
                ['Пароперегреватель H_пе', boiler.superheaterM2 > 0 ? `${boiler.superheaterM2} м²` : 'Отсутствует (насыщенный пар)'],
                ['Экономайзер ВТИ (выбранная труба)', `L = ${calc.economizerPipe.lengthMm} мм (f_э = ${calc.economizerPipe.heatingSurfaceM2} м², n₁ = ${input.economizerPipesPerRow})`],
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

      {/* =================================================================== */}
      {/* ВКЛАДКА 2: ОБЪЁМЫ, ТАБЛ. 6–7, H-ϑ ДИАГРАММА И ТЕПЛОВОЙ БАЛАНС         */}
      {/* =================================================================== */}
      {activeSection === 'volumes' && (
        <div className="space-y-5" data-testid="tgu-section-volumes">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3 overflow-x-auto">
            <h3 className="text-sm font-bold text-white">
              Таблица 2.1 (Табл. 3). Объёмы и характеристики продуктов сгорания по газоходам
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
              Таблица 2.2 (Табл. 6–7). Теоретические энтальпии газов H_г⁰, воздуха H_в⁰ и золы (c·ϑ)_зл (шифр {fuel.code})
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

          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-2">
            <h3 className="text-sm font-bold text-white">
              H-ϑ диаграмма энтальпий продуктов сгорания H_г(ϑ, α)
            </h3>
            <HThetaChartSvg series={volumes.hThetaSeries} unitDenom={calc.fuelUnitDenom} variant="dark" />
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
            <h3 className="text-sm font-bold text-white">
              Раздел 3. Тепловой баланс котлоагрегата и расход топлива
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs tabular-nums">
              {[
                ['Располагаемая теплота топлива Q_р^р', `${heatBalance.Qrp.toLocaleString('ru-RU')} кДж/${calc.fuelUnitDenom}`],
                ['Энтальпия уходящих газов H_ух (ϑ_ух = ' + input.exitGasTempC + ' °C, α_ух = ' + heatBalance.alphaUx.toFixed(2) + ')', `${Math.round(heatBalance.Hux).toLocaleString('ru-RU')} кДж/${calc.fuelUnitDenom}`],
                ['Потери тепла с уходящими газами q₂', `${heatBalance.q2.toFixed(2)} %`],
                ['Потери от химической неполноты сгорания q₃', `${heatBalance.q3.toFixed(2)} %`],
                ['Потери от механической неполноты сгорания q₄', `${heatBalance.q4.toFixed(2)} %`],
                ['Потери в окружающую среду q₅ (Табл. 10)', `${heatBalance.q5.toFixed(2)} %`],
                ['Потери с физическим теплом шлака q₆', `${heatBalance.q6.toFixed(2)} %`],
                ['КПД котлоагрегата брутто η_к.а.^бр', `${heatBalance.etaGross.toFixed(2)} %`],
                ['Коэффициент сохранения теплоты φ', `${heatBalance.phi.toFixed(4)}`],
                ['Энтальпия пара h_п / питательной воды h_п.в.', `${heatBalance.steamEnthalpyKjKg.toFixed(1)} / ${heatBalance.feedWaterEnthalpyKjKg.toFixed(1)} кДж/кг`],
                ['Полезная тепловая мощность Q_к.а.', `${heatBalance.Qka_kW.toFixed(1)} кВт (${heatBalance.Qka_GcalH.toFixed(2)} Гкал/ч)`],
                ['Полный / расчётный расход топлива B / B_p', `${heatBalance.B_unitPerHour.toFixed(fuel.category === 'gas' ? 1 : 3)} / ${heatBalance.Bp_unitPerHour.toFixed(fuel.category === 'gas' ? 1 : 3)} ${calc.fuelRateHourUnit}`],
              ].map(([label, val]) => (
                <div key={label} className="flex items-center justify-between py-1.5 px-3 bg-slate-950/60 border border-slate-800/80 rounded-lg gap-3">
                  <span className="text-slate-300">{label}</span>
                  <span className="font-mono font-semibold text-white text-right">{val}</span>
                </div>
              ))}
            </div>
          </div>

          <SectionFormulaCards
            title="Подробный ход расчёта разделов 2–3 с подстановкой чисел"
            steps={[...formulasBySec(2), ...formulasBySec(3)]}
          />
        </div>
      )}

      {/* =================================================================== */}
      {/* ВКЛАДКА 3: ПОВЕРОЧНЫЙ РАСЧЁТ ТОПКИ И КОНВЕКТИВНЫХ ПУЧКОВ I И II     */}
      {/* =================================================================== */}
      {activeSection === 'furnace' && (
        <div className="space-y-5" data-testid="tgu-section-furnace">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Flame className="w-4 h-4 text-orange-400" />
              <span>Раздел 4. Поверочный тепловой расчёт топочной камеры</span>
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 text-xs tabular-nums">
              {[
                ['Избыток воздуха α_т″ (Δα_т=' + furnace.deltaAlphaFurnace.toFixed(2) + ')', furnace.alphaT.toFixed(2)],
                ['Тепло воздуха Q_в (t_г.в.=' + input.hotAirTempC + ' °C)', `${Math.round(furnace.Qair).toLocaleString('ru-RU')} кДж/${calc.fuelUnitDenom}`],
                ['Полезное тепловыделение Q_т', `${Math.round(furnace.QT).toLocaleString('ru-RU')} кДж/${calc.fuelUnitDenom}`],
                ['Адиабатическая температура ϑ_а', `${furnace.adiabaticTempC.toFixed(1)} °C (${furnace.adiabaticTempK.toFixed(0)} К)`],
                ['Температура на выходе из топки ϑ_т″', `${furnace.furnaceExitTempC.toFixed(1)} °C (${furnace.furnaceExitTempK.toFixed(0)} К)`],
                ['Средняя теплоёмкость газов Vc_ср', `${furnace.Vccp.toFixed(2)} кДж/(${calc.fuelUnitDenom}·К)`],
                ['Коэф. ослабления k_г / k_total', `${furnace.kGas.toFixed(3)} / ${furnace.kTotal.toFixed(3)}`],
                ['Степень черноты факела a_ф / топки a_т', `${furnace.flameEmissivity.toFixed(3)} / ${furnace.furnaceEmissivity.toFixed(3)}`],
                ['Критерий Больцмана Bo', furnace.boltzmannBo.toFixed(4)],
                ['Энтальпия газов на выходе H_т″', `${Math.round(furnace.hExitKj).toLocaleString('ru-RU')} кДж/${calc.fuelUnitDenom}`],
                ['Лучистое тепловосприятие Q_л', `${Math.round(furnace.radiantHeatQl).toLocaleString('ru-RU')} кДж/${calc.fuelUnitDenom}`],
                ['Тепловое напряжение q_V / q_л', `${furnace.furnaceVolumeHeatLoadKWm3.toFixed(1)} кВт/м³ · ${furnace.furnaceThermalTensionAreaKWm2.toFixed(1)} кВт/м²`],
              ].map(([k, v]) => (
                <div key={k} className="bg-slate-950/70 border border-slate-800 rounded-xl p-2.5">
                  <div className="text-[11px] text-slate-400">{k}</div>
                  <div className="font-mono font-bold text-white mt-0.5">{v}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4 overflow-x-auto">
            <h3 className="text-sm font-bold text-white">
              Раздел 5. Раздельный тепловой расчёт I и II конвективных пучков (и пароперегревателя)
            </h3>
            <table className="w-full text-xs text-left border-collapse tabular-nums">
              <thead>
                <tr className="border-b border-slate-700 text-slate-400">
                  <th className="py-2 pr-3">Поверхность</th>
                  <th className="py-2 px-2 font-mono text-right">H, м²</th>
                  <th className="py-2 px-2 font-mono text-right">ϑ′ → ϑ″, °C</th>
                  <th className="py-2 px-2 font-mono text-right">w_г, м/с</th>
                  <th className="py-2 px-2 font-mono text-right">α_к / α_л</th>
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
                    <td className="py-2.5 px-2 font-mono text-right">
                      {s.convectionCoeffAlphaK.toFixed(1)} / {s.radiationCoeffAlphaL.toFixed(1)}
                    </td>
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

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
              <BundleIntersectionSvg
                title="I конвективный пучок: пересечение Q_б(ϑ″) и Q_т(ϑ″)"
                points={convective.bundle1.qCurvePoints}
                solvedTempC={convective.bundle1.gasTempOutC}
                solvedQKj={convective.bundle1.heatBalanceQbKj}
                unitDenom={calc.fuelUnitDenom}
              />
              <BundleIntersectionSvg
                title="II конвективный пучок: пересечение Q_б(ϑ″) и Q_т(ϑ″)"
                points={convective.bundle2.qCurvePoints}
                solvedTempC={convective.bundle2.gasTempOutC}
                solvedQKj={convective.bundle2.heatBalanceQbKj}
                unitDenom={calc.fuelUnitDenom}
              />
            </div>
          </div>

          <SectionFormulaCards
            title="Подробный расчёт топки и конвективных поверхностей (Разделы 4–5)"
            steps={[...formulasBySec(4), ...formulasBySec(5)]}
          />
        </div>
      )}

      {/* =================================================================== */}
      {/* ВКЛАДКА 4: ВОДЯНОЙ ЭКОНОМАЙЗЕР ВТИ (РАЗДЕЛ 6)                        */}
      {/* =================================================================== */}
      {activeSection === 'economizer' && (
        <div className="space-y-5" data-testid="tgu-section-economizer">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
            <h3 className="text-sm font-bold text-white">
              Раздел 6. Расчёт чугунного ребристого водяного экономайзера ВТИ (Табл. 17)
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs tabular-nums">
              {[
                ['Длина ребристой трубы L (Табл. 17)', `${calc.economizerPipe.lengthMm} мм (${calc.economizerPipe.finCount} рёбер, f_э = ${calc.economizerPipe.heatingSurfaceM2} м²)`],
                ['Температура газов на входе и выходе (ϑ′_э → ϑ″_э)', `${economizer.gasTempInC.toFixed(1)} → ${economizer.gasTempOutC.toFixed(1)} °C`],
                ['Энтальпия газов (H′_э → H″_э)', `${Math.round(economizer.hGasInKj).toLocaleString('ru-RU')} → ${Math.round(economizer.hGasOutKj).toLocaleString('ru-RU')} кДж/${calc.fuelUnitDenom}`],
                ['Расход питательной воды через ВЭ G_п.в.', `${economizer.waterMassFlowKgs.toFixed(3)} кг/с (${(economizer.waterMassFlowKgs * 3.6).toFixed(2)} т/ч)`],
                ['Энтальпия и температура воды на выходе (t_в′ → t_в″)', `${economizer.waterTempInC.toFixed(1)} → ${economizer.waterTempOutC.toFixed(1)} °C (h_в″ = ${economizer.waterEnthalpyOutKjKg.toFixed(1)} кДж/кг)`],
                ['Запас до кипения (t_кип = ' + economizer.boilingTempC.toFixed(1) + ' °C)', `${economizer.subcoolingMarginC.toFixed(1)} °C (${economizer.isNonBoilingSafe ? 'Некипящий — норма ≥ 20 °C' : 'Предупреждение'})`],
                ['Тепловосприятие экономайзера Q_э', `${economizer.QeconomizerKW.toFixed(1)} кВт (${Math.round(economizer.QeconomizerKjPerFuel)} кДж/${calc.fuelUnitDenom})`],
                ['Живое сечение для газов F_г / объём газов V_г.ср', `${economizer.gasLiveSectionM2.toFixed(3)} м² / ${economizer.gasVolFlowM3s.toFixed(2)} м³/с`],
                ['Скорость воды w_в (ходов ' + economizer.waterParallelBranches + ') / газов w_г', `${economizer.waterVelocityMs.toFixed(2)} м/с / ${economizer.gasVelocityMs.toFixed(2)} м/с`],
                ['Коэффициент теплопередачи k_э / Δt_э', `${economizer.heatCoeffKE.toFixed(1)} Вт/(м²·К) / ${economizer.logMeanDeltaTC.toFixed(1)} °C`],
                ['Расчётная поверхность нагрева H_э.расч', `${economizer.requiredSurfaceM2.toFixed(1)} м²`],
                ['Принятая компоновка n₁ × z₂ / поверхность H_э.прин', `${economizer.pipesPerRowN1} × ${economizer.rowCountZ2} = ${economizer.totalPipesCount} труб · ${economizer.installedSurfaceM2.toFixed(1)} м² (${economizer.totalMassKg.toLocaleString('ru-RU')} кг)`],
              ].map(([k, v]) => (
                <div key={k} className="flex items-center justify-between py-1.5 px-3 bg-slate-950/60 border border-slate-800/80 rounded-lg gap-3">
                  <span className="text-slate-300">{k}</span>
                  <span className="font-mono font-semibold text-white text-right">{v}</span>
                </div>
              ))}
            </div>
          </div>

          <SectionFormulaCards
            title="Подробный расчёт водяного экономайзера ВТИ с подстановкой чисел (Раздел 6)"
            steps={formulasBySec(6)}
          />
        </div>
      )}

      {/* =================================================================== */}
      {/* ВКЛАДКА 5: АЭРОДИНАМИЧЕСКИЙ РАСЧЁТ И ВЫБОР ТЯГОДУТЬЕВЫХ МАШИН (РАЗД.7)*/}
      {/* =================================================================== */}
      {activeSection === 'aerodynamics' && (
        <div className="space-y-5" data-testid="tgu-section-aerodynamics">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Wind className="w-4 h-4 text-orange-400" />
                <span>Поучастковое сопротивление газового тракта</span>
              </h3>
              <div className="space-y-1.5 text-xs tabular-nums">
                {[
                  ['Разрежение в верхней части топки Δh_т', `${aerodynamics.furnaceDraftPa.toFixed(0)} Па`],
                  ...(aerodynamics.superheaterResistancePa > 0
                    ? [['Пароперегреватель Δh_пе', `${aerodynamics.superheaterResistancePa.toFixed(0)} Па`]]
                    : []),
                  ['Поворот 90° перед I пучком Δh_90°', `${aerodynamics.turn90ResistancePa.toFixed(0)} Па`],
                  ['I конвективный пучок Δh_I.кп', `${aerodynamics.bundle1ResistancePa.toFixed(0)} Па`],
                  ['Поворот 180° между пучками Δh_180°', `${aerodynamics.turn180ResistancePa.toFixed(0)} Па`],
                  ['II конвективный пучок Δh_II.кп', `${aerodynamics.bundle2ResistancePa.toFixed(0)} Па`],
                  ['Суммарное сопротивление котла Δh_кп', `${aerodynamics.boilerGasResistancePa.toFixed(0)} Па`],
                  ['Чугунный экономайзер ВТИ Δh_вэ (' + economizer.rowCountZ2 + ' рядов)', `${aerodynamics.economizerResistancePa.toFixed(0)} Па`],
                  ['Стальной газоход и шибер Δh_сг', `${aerodynamics.steelFlueResistancePa.toFixed(0)} Па`],
                  ['Кирпичный боров Δh_кк', `${aerodynamics.brickFlueResistancePa.toFixed(0)} Па`],
                  [`Дымовая труба (H=${aerodynamics.chimneyHeightM} м, D_у=${aerodynamics.chimneyTopDiameterM} м) Δh_дт`, `${aerodynamics.chimneyResistancePa.toFixed(0)} Па`],
                  ['Самотяга дымовой трубы Δh_сам (вычитается)', `−${aerodynamics.selfDraftPa.toFixed(0)} Па`],
                  ['Полный расчётный напор газового тракта H_п^гт', `${aerodynamics.totalGasTractHeadPa.toFixed(0)} Па`],
                ].map(([k, v]) => (
                  <div key={k} className="flex items-center justify-between py-1 border-b border-slate-800/70 gap-3">
                    <span className="text-slate-300">{k}</span>
                    <span className="font-mono font-semibold text-white text-right">{v}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Gauge className="w-4 h-4 text-sky-400" />
                <span>Подбор дымососа и дутьевого вентилятора</span>
              </h3>
              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 space-y-1.5 text-xs tabular-nums">
                <div className="font-bold text-orange-300">Дымосос: {aerodynamics.selectedSmokeModel}</div>
                <div className="flex justify-between"><span className="text-slate-400">Расчётная подача (+10%) V_д.р:</span><span className="font-mono text-white">{Math.round(aerodynamics.smokeCalcFlowM3h).toLocaleString('ru-RU')} м³/ч</span></div>
                <div className="flex justify-between"><span className="text-slate-400">Полный напор (приведён к 200 °C) H_д.р:</span><span className="font-mono text-white">{Math.round(aerodynamics.smokeCalcHeadPa)} Па</span></div>
                <div className="flex justify-between"><span className="text-slate-400">Расчётная мощность / электродвигатель:</span><span className="font-mono text-emerald-300">{aerodynamics.smokeCalcPowerKw.toFixed(2)} кВт → {aerodynamics.smokeMotorPowerKw} кВт</span></div>
              </div>

              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 space-y-1.5 text-xs tabular-nums">
                <div className="font-bold text-sky-300">Дутьевой вентилятор: {aerodynamics.selectedFanModel}</div>
                <div className="flex justify-between"><span className="text-slate-400">Сопротивление возд. тракта и горелок:</span><span className="font-mono text-white">{aerodynamics.airDuctResistancePa.toFixed(0)} + {aerodynamics.burnerOrGrateResistancePa.toFixed(0)} = {aerodynamics.totalAirTractHeadPa.toFixed(0)} Па</span></div>
                <div className="flex justify-between"><span className="text-slate-400">Расчётная подача (+10%) V_в.р:</span><span className="font-mono text-white">{Math.round(aerodynamics.fanCalcFlowM3h).toLocaleString('ru-RU')} м³/ч</span></div>
                <div className="flex justify-between"><span className="text-slate-400">Полный напор с запасом (+20%) H_в.р:</span><span className="font-mono text-white">{Math.round(aerodynamics.fanCalcHeadPa)} Па</span></div>
                <div className="flex justify-between"><span className="text-slate-400">Расчётная мощность / электродвигатель:</span><span className="font-mono text-emerald-300">{aerodynamics.fanCalcPowerKw.toFixed(2)} кВт → {aerodynamics.fanMotorPowerKw} кВт</span></div>
              </div>
            </div>
          </div>

          <SectionFormulaCards
            title="Подробный аэродинамический расчёт и выбор ТДМ с числами (Раздел 7)"
            steps={formulasBySec(7)}
          />
        </div>
      )}

      {/* =================================================================== */}
      {/* ВКЛАДКА 6: ПРИНЦИПИАЛЬНАЯ ТЕПЛОВАЯ СХЕМА И ВПУ (БЕЗ 47 ВАРИАНТОВ!)   */}
      {/* =================================================================== */}
      {activeSection === 'scheme' && (
        <div className="space-y-5" data-testid="tgu-section-scheme">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Flame className="w-4 h-4 text-orange-400" />
                <span>Раздел 8. Принципиальная тепловая схема котельной</span>
              </h3>
              <div className="space-y-1.5 text-xs tabular-nums">
                {[
                  ['Количество котлов в котельной', `${heatScheme.operatingBoilersCount} рабочих + 1 резервный (всего ${heatScheme.totalInstalledBoilersCount})`],
                  ['Установленная мощность в расч. режиме ΣQ_кот', `${heatScheme.totalThermalCapacityMW.toFixed(2)} МВт (${heatScheme.totalThermalCapacityGcalH.toFixed(2)} Гкал/ч)`],
                  ['Пар на технологию / возврат конденсата (α=' + heatScheme.condensateReturnRatio.toFixed(2) + ')', `${heatScheme.steamProductionFlowTh.toFixed(2)} т/ч / ${heatScheme.condensateReturnTh.toFixed(2)} т/ч`],
                  ['Отопительная нагрузка / расход сетевой воды', `${heatScheme.heatingNetworkLoadMW.toFixed(2)} МВт / ${heatScheme.heatingNetworkFlowTh.toFixed(1)} т/ч`],
                  ['Вторичный пар расширителя продувки D_сп', `${heatScheme.blowdownFlashSteamTh.toFixed(3)} т/ч (дренаж ${heatScheme.blowdownDrainTh.toFixed(3)} т/ч)`],
                  ['Суммарный расход питательной воды G_п.в.', `${heatScheme.totalFeedWaterTh.toFixed(2)} т/ч`],
                  ['Расход греющего пара на деаэратор D_д / выпар', `${heatScheme.deaeratorHeatingSteamTh.toFixed(2)} т/ч / ${heatScheme.deaeratorVentSteamTh.toFixed(3)} т/ч`],
                  ['Выбранный деаэратор (p=' + heatScheme.deaeratorPressureMPa + ' МПа, t=' + heatScheme.deaeratorTempC + ' °C)', heatScheme.selectedDeaeratorModel],
                  ['Питательные насосы (подача ' + heatScheme.feedPumpFlowM3h.toFixed(1) + ' м³/ч, H=' + heatScheme.feedPumpHeadM + ' м)', `${heatScheme.selectedFeedPumpModel} (N_дв = ${heatScheme.feedPumpMotorKw} кВт)`],
                ].map(([k, v]) => (
                  <div key={k} className="flex items-center justify-between py-1 border-b border-slate-800/70 gap-3">
                    <span className="text-slate-300">{k}</span>
                    <span className="font-mono font-semibold text-white text-right">{v}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Droplets className="w-4 h-4 text-cyan-400" />
                <span>Раздел 9. Водоподготовительная установка (2-ступенчатое Na-катионирование)</span>
              </h3>
              <div className="space-y-1.5 text-xs tabular-nums">
                {[
                  ['Потребность в химочищенной воде G_хим.оч', `${wpu.netMakeUpWaterTh.toFixed(2)} т/ч`],
                  ['Расход сырой воды на ВПУ (+8% с.н.) Q_ВПУ', `${wpu.rawWaterDemandTh.toFixed(2)} т/ч`],
                  ['Исходная жёсткость воды Ж_о', `${wpu.rawWaterHardnessMgEqL.toFixed(1)} ммоль/дм³`],
                  ['Фильтры I ступени (2 раб. + 1 рег.)', `${wpu.stage1Model} (d=${wpu.stage1DiameterM} м, f=${wpu.stage1AreaEachM2.toFixed(2)} м²)`],
                  ['Скорость фильтрования I ступ. w_ф', `${wpu.stage1FiltrationVelocityMh.toFixed(2)} м/ч`],
                  ['Объём катионита в фильтре V_кат', `${wpu.stage1CationVolumeEachM3.toFixed(2)} м³`],
                  ['Длительность фильтроцикла T_I / число реген.', `${wpu.stage1CycleHours.toFixed(1)} ч / ${wpu.stage1RegenPerDay.toFixed(1)} рег/сут`],
                  ['Расход соли на 1 реген. / суточный расход', `${wpu.stage1SaltPerRegenKg.toFixed(0)} кг / ${wpu.stage1SaltDailyKg.toFixed(0)} кг/сут (бак ${wpu.saltTankVolumeM3} м³)`],
                  ['Фильтры II ступени (барьерная ступень)', `${wpu.stage2FiltersCount} шт. ${wpu.stage2Model} (w_ф = ${wpu.stage2FiltrationVelocityMh.toFixed(1)} м/ч)`],
                ].map(([k, v]) => (
                  <div key={k} className="flex items-center justify-between py-1 border-b border-slate-800/70 gap-3">
                    <span className="text-slate-300">{k}</span>
                    <span className="font-mono font-semibold text-white text-right">{v}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <SectionFormulaCards
            title="Подробный расчёт тепловой схемы и ВПУ с числами (Разделы 8–9)"
            steps={[...formulasBySec(8), ...formulasBySec(9)]}
          />
        </div>
      )}

      {/* =================================================================== */}
      {/* ВКЛАДКА 7: ТЭП И СВОДНЫЙ ЖУРНАЛ ФОРМУЛ (БЕЗ 47 ВАРИАНТОВ!)           */}
      {/* =================================================================== */}
      {activeSection === 'tep' && (
        <div className="space-y-5" data-testid="tgu-section-tep">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-emerald-400" />
              <span>Раздел 10. Технико-экономические показатели (ТЭП) котельной</span>
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs tabular-nums">
              {[
                ['Годовая выработка теплоты ΣQ_год^выр (' + tep.annualHoursFull + ' ч/год)', `${Math.round(tep.annualHeatGeneratedGJ).toLocaleString('ru-RU')} ГДж/год`],
                ['Годовой отпуск теплоты потребителям ΣQ_год^отп', `${Math.round(tep.annualHeatDeliveredGJ).toLocaleString('ru-RU')} ГДж/год`],
                ['Годовой расход натурального топлива B_год', `${tep.annualFuelFlow.toFixed(1)} ${fuel.category === 'gas' ? 'тыс. м³/год' : 'т/год'}`],
                ['Годовой расход условного топлива B_у.т.', `${Math.round(tep.annualRefFuelTons).toLocaleString('ru-RU')} т у.т./год`],
                ['Удельный расход усл. топлива на отпуск b_отп^у', `${tep.specificRefFuelKgPerGJ.toFixed(2)} кг у.т./ГДж (${tep.specificRefFuelKgPerGcal.toFixed(1)} кг у.т./Гкал)`],
                ['Суммарные капитальные вложения K', `${tep.capitalInvestmentThousandRub.toFixed(1)} тыс. руб.`],
                ['Годовые затраты на топливо C_топ / электроэнергию C_ээ', `${tep.annualFuelCostThousandRub.toFixed(1)} / ${tep.annualElectricityCostThousandRub.toFixed(1)} тыс. руб.`],
                ['Амортизация, ремонт, зарплата и прочие (C_ам+C_тр+C_зп+C_пр)', `${(tep.annualAmortizationThousandRub + tep.annualMaintenanceThousandRub + tep.annualPayrollThousandRub + tep.annualOtherCostThousandRub).toFixed(1)} тыс. руб.`],
                ['Итоговые годовые эксплуатационные затраты ΣC_год', `${tep.totalAnnualCostThousandRub.toFixed(1)} тыс. руб./год`],
                ['Себестоимость отпущенной тепловой энергии a_т', `${tep.heatCostPerGJ.toFixed(2)} руб./ГДж (${tep.heatCostPerGcal.toFixed(2)} руб./Гкал)`],
              ].map(([k, v]) => (
                <div key={k} className="flex items-center justify-between py-1.5 px-3 bg-slate-950/60 border border-slate-800/80 rounded-lg gap-3">
                  <span className="text-slate-300">{k}</span>
                  <span className="font-mono font-semibold text-white text-right">{v}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3 overflow-x-auto">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Calculator className="w-4 h-4 text-orange-400" />
              <span>Полный сводный журнал формул курсового проекта ({boiler.name}, шифр {fuel.code})</span>
            </h3>
            <table className="w-full text-xs text-left border-collapse tabular-nums">
              <thead>
                <tr className="border-b border-slate-700 text-slate-400">
                  <th className="py-2 pr-2">№</th>
                  <th className="py-2 px-2">Раздел / Величина</th>
                  <th className="py-2 px-2">Расчётная формула</th>
                  <th className="py-2 px-2">Подстановка чисел</th>
                  <th className="py-2 pl-2 text-right">Итог</th>
                </tr>
              </thead>
              <tbody>
                {formulas.map((f) => (
                  <tr key={f.number + f.title} className="border-b border-slate-800/70 text-slate-200 align-top">
                    <td className="py-2 pr-2 font-mono text-orange-300 whitespace-nowrap">{f.number}</td>
                    <td className="py-2 px-2 font-medium text-white">
                      <div className="text-[10px] text-slate-400">{f.section}</div>
                      {f.title}
                    </td>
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

          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 text-[11px] text-slate-400 space-y-1">
            <div className="font-semibold text-slate-300">Справка нормативных значений методички БНТУ (Табл. 4 и Табл. 10):</div>
            <div>Присосы воздуха Δα: топка={TABLE_4_AIR_LEAKS.furnaceGasMazutTight}, I пучок={TABLE_4_AIR_LEAKS.bundle1}, II пучок={TABLE_4_AIR_LEAKS.bundle2}, ВЭ в обшивке={TABLE_4_AIR_LEAKS.economizerCastCased}.</div>
            <div>
              Табл. 10 (q₅): {TABLE_10_Q5_POINTS.slice(0, 8).map((p) => `${p.D_th} т/ч → ${p.q5}%`).join(' · ')}
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* ВКЛАДКА 8: ОТДЕЛЬНЫЙ ПОЛНЫЙ ОТЧЁТ (ГОСТ)                             */}
      {/* =================================================================== */}
      {activeSection === 'report' && (
        <TguReportView
          calc={calc}
          isLicensed={isLicensed || isMaster}
          onRequireLicense={onRequireLicense}
          onPrint={onPrintReport}
        />
      )}
    </div>
  );
};
