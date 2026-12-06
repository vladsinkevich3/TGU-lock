/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Раздел 3: Теплотехнический расчет совмещенного покрытия / чердачного перекрытия с многопустотной ж/б плитой
 */

import React from 'react';
import { FullCourseworkCalculation } from '../logic/calculations';
import { DecodedCipher } from '../logic/decodeCipher';
import { BUILDING_TYPES } from '../data/buildingTypes';
import { ROOF_VB_PLACEMENTS } from '../data/vaporBarriers';
import {
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  Layers,
  Sliders,
  Droplets,
  Thermometer,
  Calculator,
  RotateCcw,
} from 'lucide-react';
import { CrossSectionTable } from './CrossSectionTable';
import { NormativeWarningBanner } from './NormativeWarningBanner';
import { VaporBarrierEditor } from './VaporBarrierEditor';
import { NumericInput } from './NumericInput';

interface RoofCalculatorProps {
  calc: FullCourseworkCalculation;
  cipher: DecodedCipher;
  onChangeCipher: (newCipher: DecodedCipher) => void;
  onOpenOverridesEditor?: () => void;
  onViewMoistureChart?: () => void;
}

export const RoofCalculator: React.FC<RoofCalculatorProps> = ({
  calc,
  cipher,
  onChangeCipher,
  onOpenOverridesEditor,
  onViewMoistureChart,
}) => {
  const { roof, internalConditions, climate } = calc;
  const roofCheck = calc.normativeChecks.find((c) => c.id === 'roof');
  const hasCondensation = roof.moistureCondensationRisk;

  const currentSection = roof.voidSection;
  const currentProfile = currentSection?.crossSectionProfile || roof.crossSectionProfile;
  const currentR = currentSection?.R_total_section || roof.R_total;

  const rNormRoof =
    cipher.overrides?.R_norm_roof ??
    BUILDING_TYPES[internalConditions.buildingTypeId]?.R_norm_roof ??
    6.0;
  const activeInsLambda =
    cipher.overrides?.roofInsulationConductivity ??
    (internalConditions.exploitationConditions === 'А'
      ? roof.insulation.lambda_A
      : roof.insulation.lambda_B);
  const alphaV = roof.alpha_v;
  const alphaN = roof.alpha_n;
  const roofSumRpLayers = +roof.layers.reduce((sum, l) => sum + l.R_p, 0).toFixed(3);
  const roofSumRLayers = +roof.layers.reduce((sum, l) => sum + l.R, 0).toFixed(3);
  const roofEout =
    roof.crossSectionProfile[roof.crossSectionProfile.length - 1]?.e_partial ?? 0;
  const rZvp = cipher.overrides?.hollowCoreSlab?.R_zvp ?? 0.15;
  const slabH_m = +(roof.hollowCore.height / 1000).toFixed(3);
  const slabD_m = +(roof.hollowCore.voidDiameter / 1000).toFixed(3);
  const slabS_m = +(roof.hollowCore.spacing / 1000).toFixed(3);
  const rFlangeSingle = +(roof.hollowCore.delta_flange_actual / roof.hollowCore.concreteLambda).toFixed(3);
  const rLayersSumExpr = roof.layers
    .flatMap((l) => {
      if (l.isHollowSlab || l.name.toLowerCase().includes('плита')) {
        return [rFlangeSingle.toFixed(3), rZvp.toFixed(3), rFlangeSingle.toFixed(3)];
      }
      return [l.R.toFixed(3)];
    })
    .join(' + ');
  const rVoidExpandedExpr = roof.layers
    .flatMap((l) => {
      if (l.isHollowSlab || l.name.toLowerCase().includes('плита')) {
        const flExpr = `${Number(roof.hollowCore.delta_flange_actual.toFixed(4)).toString().replace('.', ',')}/${Number(roof.hollowCore.concreteLambda.toFixed(4)).toString().replace('.', ',')}`;
        return [flExpr, `${rZvp.toFixed(2).replace('.', ',')} (Rв.п по табл. Д.1)`, flExpr];
      }
      if (l.isAirGap || l.name.toLowerCase().includes('воздушная прослойка')) {
        return [`${rZvp.toFixed(2).replace('.', ',')} (Rв.п по табл. Д.1)`];
      }
      return [
        `${Number(l.thickness.toFixed(4)).toString().replace('.', ',')}/${Number(l.lambda.toFixed(4)).toString().replace('.', ',')}`,
      ];
    })
    .join(' + ');
  const dLayersSumExpr = roof.layers
    .map((l) => {
      if (l.name.toLowerCase().includes('многопустот') && l.lambda > 0) {
        const rFlanges = Math.max(0, slabH_m - slabD_m) / l.lambda;
        return `${rFlanges.toFixed(3)}·${l.s}`;
      }
      return `${l.R.toFixed(3)}·${l.s}`;
    })
    .join(' + ');
  const rpLayersSumExpr = roof.layers.map((l) => l.R_p.toFixed(3)).join(' + ');

  const handleToggleAirGapMuMode = (mode: 'sp_zero' | 'mu_1') => {
    onChangeCipher({
      ...cipher,
      overrides: {
        ...cipher.overrides,
        hollowCoreSlab: {
          ...cipher.overrides?.hollowCoreSlab,
          airGapMuMode: mode,
        },
      },
    });
  };

  const handleDeltaInsMmChange = (mmVal: number | undefined) => {
    const nextOverrides = { ...cipher.overrides };
    if (mmVal === undefined) {
      delete nextOverrides.roofInsulationThickness;
    } else {
      const meters = +(Math.max(0, mmVal) / 1000).toFixed(4);
      nextOverrides.roofInsulationThickness = meters;
      if (Array.isArray(nextOverrides.roofCustomLayers)) {
        nextOverrides.roofCustomLayers = nextOverrides.roofCustomLayers.map((l) =>
          l.isInsulation ? { ...l, thickness: meters } : l
        );
      }
    }
    onChangeCipher({ ...cipher, overrides: nextOverrides });
  };

  const handleInsLambdaChange = (val: number | undefined) => {
    const nextOverrides = { ...cipher.overrides };
    if (val === undefined || val <= 0) {
      delete nextOverrides.roofInsulationConductivity;
    } else {
      nextOverrides.roofInsulationConductivity = +Math.max(0.01, val).toFixed(4);
    }
    onChangeCipher({ ...cipher, overrides: nextOverrides });
  };

  return (
    <div className="space-y-6">
      {/* Карточка заголовка */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <div className="flex items-center space-x-2">
              <span className="px-2.5 py-1 rounded bg-indigo-600/20 text-indigo-400 font-mono font-bold text-sm border border-indigo-500/30">
                {roof.construction.id}
              </span>
              <h2 className="text-lg font-bold text-white">
                Расчет{' '}
                {roof.construction.kind === 'чердачное'
                  ? 'чердачного перекрытия'
                  : roof.construction.kind === 'над_проездом'
                  ? 'перекрытия над проездом'
                  : 'совмещенного покрытия'}{' '}
                с многопустотной плитой
              </h2>
            </div>
            <p className="text-xs text-slate-400 mt-1">
              {roof.construction.name} (схема «{roof.construction.type}», D = {roof.thermalInertia_D}, {roof.designTempRule} → tн = {roof.design_t_out}°C)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onOpenOverridesEditor && (
              <button
                onClick={onOpenOverridesEditor}
                className="px-3 py-1.5 rounded-xl text-xs font-medium bg-blue-600/20 hover:bg-blue-600/30 text-blue-300 border border-blue-500/30 transition flex items-center space-x-1.5 cursor-pointer shadow-sm"
                title="Ручная корректировка толщины утеплителя и расчетных параметров"
              >
                <Sliders className="w-3.5 h-3.5" />
                <span>Параметры и толщины</span>
              </button>
            )}

            <div
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center space-x-1.5 border ${
                roof.isCompliant
                  ? 'bg-emerald-950/60 text-emerald-300 border-emerald-800/60'
                  : 'bg-rose-950/60 text-rose-300 border-rose-800/60'
              }`}
            >
              {roof.isCompliant ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              )}
              <span>{roof.isCompliant ? 'Тепловая защита ВЫПОЛНЕНА' : 'Не соответствует нормам'}</span>
            </div>
          </div>
        </div>

        {/* 5 ключевых метрик покрытия (включая Rп) */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 mt-5">
          <div className="bg-slate-950/60 p-4 rounded-xl border border-slate-800/80">
            <span className="text-xs text-slate-400 block">Требуемое Rт.тр</span>
            <div className="text-xl font-bold font-mono text-white mt-1">
              {roof.R_required} <span className="text-xs font-sans text-slate-400">м²·°С/Вт</span>
            </div>
            <span className="text-[11px] text-slate-500 block mt-1">
              Rнорм({rNormRoof.toFixed(1)}) × n({roof.construction.increasingFactor_n})
            </span>
          </div>

          <div
            className={`p-4 rounded-xl border ${
              roof.isRCompliant
                ? 'bg-slate-950/60 border-slate-800/80'
                : 'bg-rose-950/40 border-rose-500/50'
            }`}
          >
            <span className="text-xs text-slate-400 block">Фактическое R₀ф</span>
            <div
              data-testid="roof-summary-r-total"
              className={`text-xl font-bold font-mono mt-1 ${
                roof.isRCompliant ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {roof.R_total.toFixed(2)} <span className="text-xs font-sans text-slate-400">м²·°С/Вт</span>
            </div>
            <span
              className={`text-[11px] block mt-1 ${
                roof.isRCompliant ? 'text-emerald-500/80' : 'text-rose-300'
              }`}
            >
              {roof.isRCompliant
                ? `Запас: +${(((roof.R_total - roof.R_required) / roof.R_required) * 100).toFixed(1)}% (по пустоте)`
                : `Дефицит: −${(roof.R_required - roof.R_total).toFixed(2)} м²·°С/Вт`}
            </span>
          </div>

          <div className="bg-slate-950/60 p-4 rounded-xl border border-slate-800/80">
            <span className="text-xs text-slate-400 block">Плита по пустоте Rпуст</span>
            <div className="text-xl font-bold font-mono text-indigo-400 mt-1">
              {roof.hollowCore.R_void_section} <span className="text-xs font-sans text-slate-400">м²·°С/Вт</span>
            </div>
            <span className="text-[11px] text-slate-500 block mt-1">
              Rпл.прив = {roof.hollowCore.R_slab} (h={roof.hollowCore.height}, d={roof.hollowCore.voidDiameter})
            </span>
          </div>

          <div className="bg-slate-950/60 p-4 rounded-xl border border-slate-800/80">
            <span className="text-xs text-slate-400 block">Толщина утеплителя δут</span>
            <div className="text-xl font-bold font-mono text-blue-400 mt-1">
              {Math.round(roof.delta_insulation_adopted * 1000)} <span className="text-xs font-sans text-slate-400">мм</span>
            </div>
            <span className="text-[11px] text-slate-500 block mt-1">
              Расчетная: {(roof.delta_insulation_calc * 1000).toFixed(1)} мм ({roof.insulation.id})
            </span>
          </div>

          <div className="bg-slate-950/60 p-4 rounded-xl border border-cyan-500/35 col-span-2 lg:col-span-1">
            <span className="text-xs text-slate-400 block">Паропроницание Rп</span>
            <div
              data-testid="roof-summary-rp"
              className="text-xl font-bold font-mono text-cyan-400 mt-1"
            >
              {roof.total_R_p.toFixed(2)} <span className="text-xs font-sans text-slate-400">м²·ч·Па/мг</span>
            </div>
            <span className="text-[11px] text-slate-400 font-mono block mt-1">
              сечение по пустоте (R₀ф = {currentR.toFixed(2)})
            </span>
          </div>
        </div>

        {/* Температура внутренней поверхности потолка τв (стационарный расчет без m) */}
        <div className="mt-4 bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-2 text-xs">
          <div className="font-mono text-slate-300">
            <span className="font-sans font-semibold text-slate-200 mr-2">
              Температура внутренней поверхности τв = tв − (tв − tн)/(R₀ф·αв):
            </span>
            <span className="text-white font-bold">{roof.tau_v_min} °C</span>
            <span className="text-slate-400 ml-2">
              (по пустоте, R₀ф = {currentR.toFixed(2)}; Δtв = {roof.delta_t_actual} ≤ {roof.delta_t_norm} °C)
            </span>
          </div>
          <span
            className={`font-mono font-semibold shrink-0 ${
              roof.tau_v_min > roof.dew_point ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {roof.tau_v_min > roof.dew_point
              ? `τв > tр (${roof.dew_point} °C) ✓`
              : `τв ≤ tр (${roof.dew_point} °C) — конденсат!`}
          </span>
        </div>

        {/* Редактируемые коэффициенты теплоотдачи αв и αн для покрытия */}
        <div className="mt-3 bg-slate-950/80 border border-slate-800 rounded-xl p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs">
          <div>
            <span className="font-semibold text-slate-200 block">
              Коэффициенты теплоотдачи покрытия (табл. 6.4 СП 2.04.01-2020):
            </span>
            <span className="text-[11px] text-slate-400">
              Пересчитывают R<sub>без ут</sub>, δ<sub>ут</sub>, R<sub>0</sub><sup>ф</sup>, Δt<sub>в</sub> и τ<sub>в</sub> (для наружного покрытия α<sub>н</sub> = 23, для чердака — 12).
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5 bg-slate-900 px-2.5 py-1.5 rounded-lg border border-slate-800">
              <label className="text-[11px] text-slate-300">α<sub>в</sub>:</label>
              <NumericInput
                aria-label="Коэффициент теплоотдачи внутренней поверхности покрытия αв"
                data-testid="roof-alpha-v-input"
                min={1}
                max={40}
                step={0.1}
                value={alphaV}
                onChange={(v) => {
                  const nextOverrides = { ...cipher.overrides };
                  if (v === undefined || v < 1) delete nextOverrides.alpha_v_roof;
                  else nextOverrides.alpha_v_roof = v;
                  onChangeCipher({ ...cipher, overrides: nextOverrides });
                }}
                className="w-16 bg-slate-950 border border-slate-700 rounded px-1.5 py-0.5 text-blue-300 font-mono text-xs text-center outline-none"
              />
              <button
                type="button"
                onClick={() =>
                  onChangeCipher({
                    ...cipher,
                    overrides: { ...cipher.overrides, alpha_v_roof: 8.7 },
                  })
                }
                className={`px-1.5 py-0.5 rounded text-[10px] border cursor-pointer ${
                  Math.abs(alphaV - 8.7) < 0.05
                    ? 'bg-blue-600 text-white border-blue-400'
                    : 'bg-slate-800 text-slate-300 border-slate-700'
                }`}
              >
                8,7
              </button>
              {cipher.overrides?.alpha_v_roof !== undefined && (
                <button
                  type="button"
                  data-testid="roof-alpha-v-reset"
                  onClick={() => {
                    const nextOverrides = { ...cipher.overrides };
                    delete nextOverrides.alpha_v_roof;
                    onChangeCipher({ ...cipher, overrides: nextOverrides });
                  }}
                  className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                  title="Сбросить αв покрытия"
                >
                  <RotateCcw className="w-3 h-3 text-blue-400" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5 bg-slate-900 px-2.5 py-1.5 rounded-lg border border-slate-800">
              <label className="text-[11px] text-slate-300">α<sub>н</sub>:</label>
              <NumericInput
                aria-label="Коэффициент теплоотдачи наружной поверхности покрытия αн"
                data-testid="roof-alpha-n-input"
                min={1}
                max={50}
                step={0.5}
                value={alphaN}
                onChange={(v) => {
                  const nextOverrides = { ...cipher.overrides };
                  if (v === undefined || v < 1) delete nextOverrides.alpha_n_roof;
                  else nextOverrides.alpha_n_roof = v;
                  onChangeCipher({ ...cipher, overrides: nextOverrides });
                }}
                className="w-16 bg-slate-950 border border-slate-700 rounded px-1.5 py-0.5 text-amber-300 font-mono text-xs text-center outline-none"
              />
              {[23, 12, 17].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() =>
                    onChangeCipher({
                      ...cipher,
                      overrides: { ...cipher.overrides, alpha_n_roof: preset },
                    })
                  }
                  className={`px-1.5 py-0.5 rounded text-[10px] border cursor-pointer ${
                    Math.abs(alphaN - preset) < 0.05
                      ? 'bg-blue-600 text-white border-blue-400'
                      : 'bg-slate-800 text-slate-300 border-slate-700'
                  }`}
                >
                  {preset}
                </button>
              ))}
              {cipher.overrides?.alpha_n_roof !== undefined && (
                <button
                  type="button"
                  data-testid="roof-alpha-n-reset"
                  onClick={() => {
                    const nextOverrides = { ...cipher.overrides };
                    delete nextOverrides.alpha_n_roof;
                    onChangeCipher({ ...cipher, overrides: nextOverrides });
                  }}
                  className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                  title="Сбросить αн покрытия"
                >
                  <RotateCcw className="w-3 h-3 text-amber-400" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Редактируемая толщина утеплителя δут и λут покрытия (как в расчете подвала) */}
        <div className="mt-3 bg-slate-950/90 p-3.5 rounded-xl border border-indigo-500/30 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-[11px] font-semibold text-indigo-300 block">
                Утеплитель покрытия δ<sub>ут</sub> и λ<sub>ут</sub> ({roof.insulation.id} — {roof.insulation.name})
              </span>
              <span className="text-[10px] text-slate-400 font-mono">
                Расчетная: {(roof.delta_insulation_calc * 1000).toFixed(1)} мм | Принятая: {Math.round(roof.delta_insulation_adopted * 1000)} мм
                {cipher.overrides?.roofInsulationThickness !== undefined ? ' (задано вручную)' : ' (автоокругление)'}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <NumericInput
                aria-label="Толщина утеплителя покрытия δут, мм"
                data-testid="roof-delta-ins-input"
                min={0}
                max={600}
                step={5}
                value={Math.round(roof.delta_insulation_adopted * 1000)}
                onChange={handleDeltaInsMmChange}
                className="w-20 bg-slate-900 border border-indigo-500/60 focus:border-indigo-400 rounded-lg px-2 py-1 text-indigo-200 font-mono font-bold text-sm outline-none text-center"
              />
              <span className="text-xs text-slate-400">мм</span>
              {cipher.overrides?.roofInsulationThickness !== undefined && (
                <button
                  type="button"
                  data-testid="roof-delta-ins-reset"
                  onClick={() => handleDeltaInsMmChange(undefined)}
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer"
                  title="Сбросить толщину утеплителя к авторасчету"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-indigo-400" />
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            {[80, 100, 120, 150, 180, 200, 220, 250, 300].map((mm) => (
              <button
                key={mm}
                type="button"
                data-testid={`roof-delta-preset-${mm}`}
                onClick={() => handleDeltaInsMmChange(mm)}
                className={`px-2 py-1 rounded-lg font-mono border transition cursor-pointer ${
                  Math.round(roof.delta_insulation_adopted * 1000) === mm
                    ? 'bg-indigo-600 text-white border-indigo-400'
                    : 'bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-800'
                }`}
              >
                {mm} мм
              </button>
            ))}

            <div className="flex items-center gap-1 ml-auto">
              <label className="text-[10px] text-slate-400">λ<sub>ут</sub>=</label>
              <NumericInput
                aria-label="Теплопроводность утеплителя покрытия λут"
                data-testid="roof-lambda-ins-input"
                min={0.01}
                max={2}
                step={0.001}
                value={activeInsLambda}
                onChange={handleInsLambdaChange}
                className="w-20 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white font-mono text-xs outline-none text-center"
              />
              {cipher.overrides?.roofInsulationConductivity !== undefined && (
                <button
                  type="button"
                  data-testid="roof-lambda-ins-reset"
                  onClick={() => handleInsLambdaChange(undefined)}
                  className="p-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 cursor-pointer"
                  title="Сбросить λут покрытия"
                >
                  <RotateCcw className="w-3 h-3 text-slate-300" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      <NormativeWarningBanner
        variant="section"
        check={roofCheck}
        onOpenOverridesEditor={onOpenOverridesEditor}
      />

      {/* Блок расчета приведенного сопротивления многопустотной ж/б плиты */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-white flex items-center space-x-2">
              <Layers className="w-5 h-5 text-indigo-400" />
              <span>Теплотехнический расчет многопустотной железобетонной плиты перекрытия</span>
            </h3>
            <p className="text-xs text-slate-300 mt-1">
              Железобетон (усл. <b className="text-white">{internalConditions.exploitationConditions}</b>):{' '}
              <span className="font-mono text-indigo-300">
                λб = {roof.hollowCore.concreteLambda} Вт/(м·°С), sб = {roof.hollowCore.concreteS}, μб = {roof.hollowCore.concreteMu}
              </span>
              ; толщина возд. прослойки из задания <span className="font-mono text-white">d = {roof.hollowCore.voidDiameter} мм</span> (h = {roof.hollowCore.height} мм, шаг {roof.hollowCore.spacing} мм).
            </p>
          </div>

          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-950 border border-slate-800 text-[11px] shrink-0 self-start">
            <span className="px-2 text-slate-400">Воздушная прослойка (Rп):</span>
            <button
              type="button"
              onClick={() => handleToggleAirGapMuMode('mu_1')}
              className={`px-2.5 py-1 rounded-lg font-medium transition cursor-pointer ${
                roof.hollowCore.airGapMuMode === 'mu_1'
                  ? 'bg-cyan-600 text-white shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              μвозд = 1 (d={slabD_m}м)
            </button>
            <button
              type="button"
              onClick={() => handleToggleAirGapMuMode('sp_zero')}
              className={`px-2.5 py-1 rounded-lg font-medium transition cursor-pointer ${
                roof.hollowCore.airGapMuMode === 'sp_zero'
                  ? 'bg-cyan-600 text-white shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Rп.возд = 0 (СП)
            </button>
          </div>
        </div>

        <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 text-xs font-mono text-slate-300 flex flex-wrap gap-x-5 gap-y-1">
          <span>
            a = √(π·d²/4) = √(3,1416·{slabD_m}²/4) = <b className="text-white">{roof.hollowCore.a_eq} м</b>
          </span>
          <span>
            b₁ = s − a = {slabS_m} − {roof.hollowCore.a_eq} = <b className="text-white">{roof.hollowCore.b_rib} м</b>
          </span>
          <span>
            δп = (h − a)/2 = ({slabH_m} − {roof.hollowCore.a_eq})/2 = <b className="text-white">{roof.hollowCore.delta_flange_eq} м</b>
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs font-mono">
          <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
            <span className="text-slate-400 font-sans block font-semibold mb-1">
              По бетонному ребру R₁ (худшее сечение):
            </span>
            <div className="text-indigo-300 text-sm font-bold">
              R₁ = h / λб = {slabH_m} / {roof.hollowCore.concreteLambda} = {roof.hollowCore.R_1_rib} м²·°С/Вт
            </div>
            <p className="text-[11px] font-sans text-slate-500 mt-2">
              Сплошной бетон ребра шириной b₁ = {roof.hollowCore.b_rib} м при h = {roof.hollowCore.height} мм.
            </p>
          </div>

          <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
            <span className="text-slate-400 font-sans block font-semibold mb-1">
              По круглой пустоте R₂ (с возд. прослойкой):
            </span>
            <div className="text-indigo-300 text-sm font-bold">
              R₂ = 2·{roof.hollowCore.delta_flange_eq}/{roof.hollowCore.concreteLambda} + {rZvp} = {roof.hollowCore.R_2_void} м²·°С/Вт
            </div>
            <p className="text-[11px] font-sans text-slate-500 mt-2">
              Эквивалентная сторона пустоты a = {roof.hollowCore.a_eq} м (d = {roof.hollowCore.voidDiameter} мм, Rзвп = {rZvp}).
            </p>
          </div>

          <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
            <span className="text-slate-400 font-sans block font-semibold mb-1">
              Приведенное сопротивление плиты Rпл:
            </span>
            <div className="text-emerald-400 text-sm font-bold">
              Rпл = ({roof.hollowCore.b_rib} + {roof.hollowCore.a_eq}) / ({roof.hollowCore.b_rib}/{roof.hollowCore.R_1_rib} + {roof.hollowCore.a_eq}/{roof.hollowCore.R_2_void}) = {roof.hollowCore.R_slab}
            </div>
            <p className="text-[11px] font-sans text-slate-500 mt-2">
              Приведенное Rпл = {roof.hollowCore.R_slab} используется для подбора δут; в фактическом сечении по пустоте Rпуст = {roof.hollowCore.R_void_section} м²·°С/Вт (R₀ф = {roof.R_total.toFixed(2)}).
            </p>
          </div>
        </div>
      </div>

      {/* Универсальный выбор и мгновенное редактирование всех параметров пароизоляции покрытия */}
      <VaporBarrierEditor
        title="Пароизоляция покрытия (предпочтительно своя пароизоляция / Приложение Н Шибеко)"
        subtitle="Программа не добавляет пароизоляцию автоматически — при конденсации введите её вручную (предпочтительно «Своя пароизоляция»). Можно менять многократно."
        config={cipher.overrides?.roofVaporBarrier}
        applied={roof.vaporBarrier}
        supportAuto={false}
        hasCondensation={hasCondensation}
        totalRp={roof.total_R_p}
        totalRpNote={`(сечение по пустоте, R₀ф = ${currentR.toFixed(2)})`}
        placements={ROOF_VB_PLACEMENTS}
        defaultPlacement="before_insulation"
        accent="emerald"
        testIdPrefix="roof"
        onChange={(next) =>
          onChangeCipher({
            ...cipher,
            overrides: {
              ...cipher.overrides,
              roofVaporBarrier: next,
            },
          })
        }
      />

      {/* Обоснование и влажностный режим покрытия */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="text-base font-semibold text-white flex items-center space-x-2">
            <ShieldCheck className="w-5 h-5 text-emerald-400" />
            <span>
              Влажностный режим покрытия (метод К. Ф. Фокина,{' '}
              {roof.hollowCore.airGapMuMode === 'mu_1'
                ? `μвозд = 1, Rп.возд = ${slabD_m}`
                : 'Rп.возд = 0'}
              )
            </span>
          </h3>
          {onViewMoistureChart && (
            <button
              onClick={onViewMoistureChart}
              className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 border border-indigo-500/30 transition cursor-pointer"
            >
              <Droplets className="w-3.5 h-3.5" />
              <span>Открыть график E(x) / e(x)</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-slate-950/70 p-4 rounded-xl border border-slate-800 space-y-1">
            <span className="text-xs text-slate-400 block font-medium">Примененная пароизоляция</span>
            {roof.vaporBarrier ? (
              <>
                <div className="text-sm font-bold font-mono text-emerald-400">
                  Rп.из = {roof.vaporBarrier.R_p.toFixed(2)} м²·ч·Па/мг (δ = {roof.vaporBarrier.thicknessMm} мм)
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  {roof.vaporBarrier.name} {roof.vaporBarrier.isAuto ? '(автоподбор)' : '(выбрано вручную)'}.
                </p>
              </>
            ) : hasCondensation ? (
              <>
                <div className="text-sm font-bold font-mono text-rose-400">
                  Требуется ввод вручную (Rп.из = 0)
                </div>
                <p className="text-[11px] text-rose-200/90 mt-1">
                  Обнаружена зона конденсации! Задайте пароизоляцию выше (предпочтительно <b>свою пароизоляцию</b>).
                </p>
              </>
            ) : (
              <>
                <div className="text-sm font-bold font-mono text-emerald-400">
                  Не требуется (Rп.из = 0)
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  Суммарное Rп = {roof.total_R_p} м²·ч·Па/мг обеспечивает e(x) &lt; E(x) без доп. пароизоляции.
                </p>
              </>
            )}
          </div>

          <div className="bg-slate-950/70 p-4 rounded-xl border border-slate-800 space-y-1">
            <span className="text-xs text-slate-400 block font-medium">Давление пара Eв(tв), eв и eн</span>
            <div className="text-sm font-bold font-mono text-cyan-300">
              Eв({internalConditions.t_v}°) = {internalConditions.E_v} Па
            </div>
            <div className="text-xs font-bold font-mono text-white">
              eв = {internalConditions.e_v} Па / eн = {roof.crossSectionProfile[roof.crossSectionProfile.length - 1]?.e_partial} Па
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              eв = ({internalConditions.phi_v}%/100)·Eв; снаружи при tн.от = {climate.t_heating_period}°C (φн.от = {climate.rh_heating_period}%).
            </p>
          </div>

          <div className="bg-slate-950/70 p-4 rounded-xl border border-slate-800 space-y-1">
            <span className="text-xs text-slate-400 block font-medium">Риск конденсации в толще конструкции</span>
            <div className={`text-sm font-bold font-mono ${hasCondensation ? 'text-rose-400' : 'text-emerald-400'}`}>
              {hasCondensation ? 'ВНИМАНИЕ: e(x) ≥ E(x)' : 'НЕТ: e(x) < E(x) на всех сечениях'}
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              {hasCondensation
                ? 'Введите пароизоляцию самостоятельно выше (предпочтительно свою пароизоляцию с параметрами из задания) или увеличьте её Rп.'
                : roof.vaporBarrierAdded
                ? 'Пароизоляция полностью отсекает диффузионный поток пара из помещения.'
                : 'Условие отсутствия конденсации выполняется естественным образом во всех плоскостях.'}
            </p>
          </div>
        </div>

        <div
          className={`rounded-xl p-4 text-xs text-slate-200 space-y-2 border ${
            hasCondensation
              ? 'bg-rose-950/35 border-rose-700/60'
              : 'bg-emerald-950/30 border-emerald-800/60'
          }`}
        >
          <div className="flex items-start space-x-2">
            {hasCondensation ? (
              <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            )}
            <div>
              <p className="font-semibold text-white text-sm">
                Физическое обоснование влажностного режима (СП 2.04.01-2020):
              </p>
              {roof.vaporBarrierAdded ? (
                <>
                  <p className="text-slate-300 mt-1">
                    Предусмотрен слой пароизоляции ({roof.vaporBarrier?.name}, δ = {roof.vaporBarrier?.thicknessMm} мм, Rп = {roof.vaporBarrier?.R_p} м²·ч·Па/мг).
                  </p>
                  <p className={`font-medium mt-1 ${hasCondensation ? 'text-amber-300' : 'text-emerald-300'}`}>
                    {hasCondensation
                      ? '⚠ Текущего Rп недостаточно — измените параметры пароизоляции выше (предпочтительно свою пароизоляцию с большим Rп).'
                      : '✓ Условие отсутствия конденсации e(x) < E(x) обеспечено на всех расчетных сечениях (с линейной интерполяцией E(t)).'}
                  </p>
                </>
              ) : hasCondensation ? (
                <p className="text-rose-200 font-medium mt-1">
                  ⚠ Обнаружена зона возможной конденсации (e(x) ≥ E(x)). Программа не добавляет пароизоляцию автоматически — пожалуйста, введите пароизоляцию самостоятельно в блоке выше (предпочтительна <b className="text-amber-300">своя пароизоляция</b>, а не уже заданная из списка).
                </p>
              ) : (
                <p className="text-emerald-300 font-medium mt-1">
                  ✓ По результатам проверки методом К. Ф. Фокина кривая e(x) лежит ниже кривой E(x) во всех точках, включая середину утеплителя. Устройство дополнительного слоя пароизоляции не требуется.
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Таблица слоев покрытия */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl">
        <h3 className="text-base font-semibold text-white mb-4">
          Слои покрытия и их теплофизические характеристики
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 bg-slate-950/60 font-semibold">
                <th className="py-2.5 px-3">№</th>
                <th className="py-2.5 px-3">Наименование слоя</th>
                <th className="py-2.5 px-3">Материал</th>
                <th className="py-2.5 px-3">Толщина δ (мм)</th>
                <th className="py-2.5 px-3">λ (Вт/м·°С)</th>
                <th className="py-2.5 px-3">R (м²·°С/Вт)</th>
                <th className="py-2.5 px-3">s (Вт/м²·°С)</th>
                <th className="py-2.5 px-3">D = R·s</th>
                <th className="py-2.5 px-3">μ (мг/м·ч·Па)</th>
                <th className="py-2.5 px-3">Rп (м²·ч·Па/мг)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-mono">
              {roof.layers.map((l, idx) => (
                <tr
                  key={idx}
                  className={`hover:bg-slate-800/30 transition ${
                    l.name.toLowerCase().includes('пароизол') ? 'bg-cyan-950/20' : ''
                  }`}
                >
                  <td className="py-2 px-3 text-slate-400">{idx + 1}</td>
                  <td className="py-2 px-3 font-sans text-white font-medium">{l.name}</td>
                  <td className="py-2 px-3 font-sans text-slate-300">{l.materialName}</td>
                  <td className="py-2 px-3 text-blue-300">
                    {l.thickness * 1000 < 10
                      ? +(l.thickness * 1000).toFixed(2)
                      : Math.round(l.thickness * 1000)}
                  </td>
                  <td className="py-2 px-3 text-slate-300">{l.lambda}</td>
                  <td className="py-2 px-3 text-emerald-400 font-semibold">{l.R.toFixed(3)}</td>
                  <td className="py-2 px-3 text-slate-300">{l.s}</td>
                  <td className="py-2 px-3 text-amber-400">{l.D.toFixed(2)}</td>
                  <td className="py-2 px-3 text-slate-300">{l.mu}</td>
                  <td className="py-2 px-3 text-cyan-300">{l.R_p.toFixed(3)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t-2 border-slate-800 bg-slate-950 font-mono font-bold text-slate-200">
              <tr>
                <td colSpan={3} className="py-2.5 px-3 font-sans text-right">
                  Суммарно по конструкции покрытия (с 1/37 и 1/77 для Rп):
                </td>
                <td className="py-2.5 px-3 text-white">
                  {Math.round(roof.layers.reduce((sum, l) => sum + l.thickness, 0) * 1000)} мм
                </td>
                <td className="py-2.5 px-3">—</td>
                <td className="py-2.5 px-3 text-emerald-400">{roofSumRLayers.toFixed(3)}</td>
                <td className="py-2.5 px-3">—</td>
                <td className="py-2.5 px-3 text-amber-400">{roof.thermalInertia_D}</td>
                <td className="py-2.5 px-3">—</td>
                <td className="py-2.5 px-3 text-cyan-400">{roof.total_R_p.toFixed(2)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Пошаговые формулы расчета покрытия */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4">
        <div className="flex items-center space-x-2 border-b border-slate-800 pb-3">
          <Calculator className="w-5 h-5 text-emerald-400" />
          <h3 className="text-base font-bold text-white">
            Формулы и этапы теплотехнического и влажностного расчета покрытия
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs font-mono">
          <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-2">
            <span className="text-slate-400 font-sans block font-semibold">
              1. Требуемое сопротивление Rт.тр, Rбез ут и толщина утеплителя δут:
            </span>
            <div className="text-blue-300">
              Rт.тр = Rт.норм × n = {rNormRoof.toFixed(2)} × {roof.construction.increasingFactor_n} ={' '}
              <span className="font-bold text-white">{roof.R_required} м²·°С/Вт</span>
            </div>
            <div className="text-slate-300 break-words">
              {roof.R_without_ins_symbolic} = {roof.R_without_ins_substituted}
            </div>
            <div className="text-blue-300 break-words">
              {roof.delta_ins_symbolic} = ({roof.R_required} − {roof.R_without_insulation}) × {activeInsLambda} ={' '}
              <span className="font-bold text-white">{roof.delta_insulation_calc} м</span> ({(roof.delta_insulation_calc * 1000).toFixed(1)} мм)
            </div>
            <div className="text-emerald-400 font-sans">
              Принята толщина утеплителя: <span className="font-mono font-bold">{Math.round(roof.delta_insulation_adopted * 1000)} мм</span>.
            </div>
          </div>

          <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-2">
            <span className="text-slate-400 font-sans block font-semibold">
              2. Фактическое сопротивление R₀ф (по пустоте, Rв.п = {rZvp.toFixed(2).replace('.', ',')} по табл. Д.1) и тепловая инерция D:
            </span>
            <div className="text-blue-300 break-words" data-testid="roof-r0f-formula">
              R₀ф = 1/{alphaV} + {rVoidExpandedExpr} + 1/{alphaN} = {(1 / alphaV).toFixed(3)} + ({rLayersSumExpr}) + {(1 / alphaN).toFixed(3)} ={' '}
              <span className="font-bold text-white">{roof.R_total.toFixed(2)} м²·°С/Вт</span>
            </div>
            <div className="text-amber-300 break-words">
              D = Σ(Rᵢ · sᵢ) = {dLayersSumExpr} → Dпуст ={' '}
              <span className="font-bold text-white">{roof.thermalInertia_D}</span>
            </div>
            <p className="text-[11px] text-slate-500 font-sans">
              {roof.designTempRule} → tн = {roof.design_t_out}°C (сечение по пустоте d = {roof.hollowCore.voidDiameter} мм, sвозд = 0).
            </p>
          </div>

          <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-2">
            <span className="text-slate-400 font-sans block font-semibold">
              3. Перепад температур Δtв и температура внутренней поверхности τв:
            </span>
            <div className="text-blue-300">
              Δtв = (tв − tн) / (R₀ф · αв) = ({internalConditions.t_v} − ({roof.design_t_out})) / ({currentR.toFixed(2)} · {alphaV}) ={' '}
              <span className="font-bold text-white">{roof.delta_t_actual} °C</span> ≤ {roof.delta_t_norm} °C
            </div>
            <div className="text-blue-300">
              τв = tв − Δtв = {internalConditions.t_v} − {roof.delta_t_actual} ={' '}
              <span className="font-bold text-white">{roof.tau_v_min} °C</span> &gt; tр ({roof.dew_point} °C)
            </div>
            <p className="text-[11px] text-slate-500 font-sans">
              Сечение по пустоте: R₀ф = <span className="text-white font-semibold">{currentR.toFixed(2)}</span> м²·°С/Вт (округлено до 0,01).
            </p>
          </div>

          <div className="bg-slate-950 p-4 rounded-xl border border-cyan-500/30 space-y-2">
            <span className="text-slate-400 font-sans block font-semibold">
              4. Сопротивление паропроницанию Rп ({roof.hollowCore.airGapMuMode === 'mu_1' ? `μвозд = 1, Rп.возд = ${slabD_m}/1` : 'Rп.возд = 0 по СП 2.04.01 п. 10.5'}):
            </span>
            <div className="text-cyan-300 break-words">
              Rп = 1/37 + Σ(δᵢ/μᵢ) + 1/77 = 0,027 + ({rpLayersSumExpr}) + 0,013 = 0,027 + {roofSumRpLayers} + 0,013 ={' '}
              <span className="font-bold text-white">{roof.total_R_p.toFixed(2)} м²·ч·Па/мг</span>
            </div>
            <div className="text-slate-300">
              Сечение по пустоте (2 полки по {(roof.hollowCore.delta_flange_actual * 1000).toFixed(1)} мм + возд. прослойка {roof.hollowCore.voidDiameter} мм):{' '}
              <span className="text-cyan-300 font-bold">{roof.total_R_p_void.toFixed(2)} м²·ч·Па/мг</span>
            </div>
            <div className="text-slate-400">
              e(x) = eв − ((eв − eн.от) / Rп) · ΣRп = {internalConditions.e_v} − (({internalConditions.e_v} − {roofEout}) / {roof.total_R_p.toFixed(2)}) · ΣRп
            </div>
          </div>
        </div>
      </div>

      {/* Таблица температур и влажности покрытия — только сечение по пустоте */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Thermometer className="w-4 h-4 text-blue-400" />
              <span>Расчетное сечение покрытия / перекрытия: сечение по круглой пустоте плиты</span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Rпл (по пустоте) = {roof.hollowCore.R_void_section} м²·°С/Вт · Фактическое сопротивление R₀ф = {currentR.toFixed(2)} м²·°С/Вт
            </p>
          </div>
        </div>

        <CrossSectionTable
          title="Расчетное сечение покрытия (Сечение по круглой воздушной пустоте)"
          points={currentProfile}
          t_v={internalConditions.t_v}
          t_n={roof.voidSection.design_t_out}
          t_n_moisture={climate.t_heating_period}
          R_total={currentR}
          sectionBadge={`По пустоте (R₀ф = ${currentR.toFixed(2)})`}
          roundTemperaturesToOneDecimal={internalConditions.roundTemperaturesToOneDecimal}
          onToggleTempRounding={() =>
            onChangeCipher({
              ...cipher,
              overrides: {
                ...cipher.overrides,
                roundTemperaturesToOneDecimal: !internalConditions.roundTemperaturesToOneDecimal,
              },
            })
          }
        />
      </div>
    </div>
  );
};
