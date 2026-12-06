/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Итоговый отчёт (ГОСТ) по курсовому проекту ТГУ: разделы 1–8, ВПУ, ТЭП и печать
 */

import React from 'react';
import { Printer, Download, CheckCircle2, AlertTriangle } from 'lucide-react';
import { TguCourseworkCalculation } from '../logic/tguCalculations';

interface TguReportViewProps {
  calc: TguCourseworkCalculation;
  onPrint: () => void;
}

export const TguReportView: React.FC<TguReportViewProps> = ({ calc, onPrint }) => {
  const { fuel, boiler, heatBalance, volumes, furnace, convective, economizer, auxiliaries } = calc;

  const handleDownloadHtml = () => {
    const el = document.getElementById('tgu-gost-report');
    if (!el) return;
    const html = `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8" />
<title>Курсовой проект ТГУ — ${boiler.name} (шифр ${fuel.code})</title>
<style>
  body { font-family: "Times New Roman", serif; color: #111; max-width: 820px; margin: 24px auto; padding: 0 20px; font-size: 14px; line-height: 1.45; }
  h1, h2, h3 { font-family: "Times New Roman", serif; }
  table { width: 100%; border-collapse: collapse; margin: 10px 0 18px; font-size: 13px; }
  th, td { border: 1px solid #333; padding: 5px 8px; text-align: left; }
  th { background: #f3f4f6; }
  .num { text-align: right; font-variant-numeric: tabular-nums; }
</style>
</head>
<body>${el.innerHTML}</body>
</html>`;
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `TGU_${boiler.id}_variant_${fuel.code}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {/* Панель действий отчёта */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 print:hidden">
        <div>
          <h3 className="text-sm font-bold text-white">
            Пояснительная записка курсового проекта ТГУ (Разделы 1–8)
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Единая база расчёта: котёл {boiler.name} · топливо шифр {fuel.code} «{fuel.name}» (Q_н^р = {fuel.Qnp.toLocaleString('ru-RU')} кДж/{calc.fuelUnitDenom}).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleDownloadHtml}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-sky-400" />
            <span>Скачать отчёт (.html)</span>
          </button>
          <button
            type="button"
            onClick={onPrint}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-orange-600 hover:bg-orange-500 text-white transition cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Печать / PDF (ГОСТ)</span>
          </button>
        </div>
      </div>

      {/* Лист отчёта */}
      <article
        id="tgu-gost-report"
        className="bg-white text-slate-900 rounded-2xl border border-slate-300 shadow-xl p-6 sm:p-10 space-y-6 font-serif text-sm leading-relaxed print:border-0 print:shadow-none print:p-0"
      >
        <header className="text-center border-b border-slate-300 pb-4 space-y-1">
          <div className="text-xs uppercase tracking-wider text-slate-600">
            Белорусский национальный технический университет · Кафедра ТГУ
          </div>
          <h1 className="text-xl font-bold text-slate-900">
            ТЕПЛОВОЙ И АЭРОДИНАМИЧЕСКИЙ РАСЧЁТ КОТЛОАГРЕГАТА {boiler.name}
          </h1>
          <div className="text-xs text-slate-700">
            Топливо: шифр {fuel.code} — {fuel.name} (Q_н^р = {fuel.Qnp.toLocaleString('ru-RU')} кДж/{calc.fuelUnitDenom}) · Нагрузка β = {calc.input.loadRatio.toFixed(2)}
          </div>
        </header>

        {/* Сводная проверка сходимости */}
        <section className="bg-slate-50 border border-slate-300 rounded-lg p-3.5 text-xs flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-sans font-semibold">
            {calc.overallConverged && economizer.isNonBoilingSafe ? (
              <>
                <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                <span>Балансы топки, пучков (невязка ≤ 5%) и запас до кипения ВЭ (≥ 20 °C) соблюдены.</span>
              </>
            ) : (
              <>
                <AlertTriangle className="w-4 h-4 text-amber-700" />
                <span>Проверьте невязку поверхностей нагрева или температурный запас в экономайзере.</span>
              </>
            )}
          </div>
          <span className="font-mono text-slate-700">
            η_к.а.^бр = {heatBalance.etaGross.toFixed(2)}% · t_ух = {calc.input.exitGasTempC.toFixed(0)} °C
          </span>
        </section>

        {/* Таблица 1. Сводные технико-экономические показатели (ТЭП) */}
        <section className="space-y-2">
          <h2 className="text-base font-bold border-b border-slate-200 pb-1">
            Сводные технико-экономические показатели (ТЭП) котлоагрегата
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse border border-slate-400">
              <thead>
                <tr className="bg-slate-100">
                  <th className="border border-slate-400 px-2.5 py-1.5 text-left">Показатель</th>
                  <th className="border border-slate-400 px-2.5 py-1.5 text-center">Обозначение</th>
                  <th className="border border-slate-400 px-2.5 py-1.5 text-right">Значение</th>
                  <th className="border border-slate-400 px-2.5 py-1.5 text-left">Ед. изм.</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {[
                  ['Паропроизводительность / мощность', 'D (Q)', `${(boiler.nominalCapacity * calc.input.loadRatio).toFixed(2)}`, boiler.capacityUnit],
                  ['Низшая теплота сгорания топлива', 'Q_н^р', fuel.Qnp.toLocaleString('ru-RU'), `кДж/${calc.fuelUnitDenom}`],
                  ['Располагаемая теплота топлива', 'Q_р^р', Math.round(heatBalance.Qrp).toLocaleString('ru-RU'), `кДж/${calc.fuelUnitDenom}`],
                  ['Потери тепла с уходящими газами', 'q₂', heatBalance.q2.toFixed(2), '%'],
                  ['Потери от химического недожога', 'q₃', heatBalance.q3.toFixed(2), '%'],
                  ['Потери от механического недожога', 'q₄', heatBalance.q4.toFixed(2), '%'],
                  ['Потери в окружающую среду (Табл. 10)', 'q₅', heatBalance.q5.toFixed(2), '%'],
                  ['КПД котлоагрегата брутто', 'η_к.а.^бр', heatBalance.etaGross.toFixed(2), '%'],
                  ['Полезная теплопроизводительность', 'Q_к.а.', heatBalance.Qka_kW.toFixed(1), 'кВт'],
                  ['Полный расход топлива', 'B', heatBalance.B_unitPerHour.toFixed(fuel.category === 'gas' ? 1 : 3), calc.fuelRateHourUnit],
                  ['Температура на выходе из топки', 'ϑ_т″', furnace.furnaceExitTempC.toFixed(1), '°C'],
                  ['Температура воды за экономайзером ВТИ', 't_в″', economizer.waterTempOutC.toFixed(1), '°C'],
                  ['Запас до кипения в экономайзере', 't_кип − t_в″', economizer.subcoolingMarginC.toFixed(1), '°C'],
                  ['Подача дутьевого вентилятора (+10%)', 'V_в.расч', auxiliaries.recommendedFanMarginFlowM3h.toFixed(0), 'м³/ч'],
                  ['Подача дымососа (+10%)', 'V_д.расч', auxiliaries.recommendedSmokeMarginFlowM3h.toFixed(0), 'м³/ч'],
                  ['Нагрузка ВПУ (подпитка котельной)', 'G_ВПУ', (auxiliaries.rawWaterDemandKgs * 3.6).toFixed(2), 'т/ч'],
                ].map(([name, sym, val, unit]) => (
                  <tr key={String(name)}>
                    <td className="border border-slate-400 px-2.5 py-1">{name}</td>
                    <td className="border border-slate-400 px-2.5 py-1 text-center font-mono">{sym}</td>
                    <td className="border border-slate-400 px-2.5 py-1 text-right font-mono font-semibold">{val}</td>
                    <td className="border border-slate-400 px-2.5 py-1">{unit}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Таблица 2. Поверхности нагрева (Разделы 3–6) */}
        <section className="space-y-2">
          <h2 className="text-base font-bold border-b border-slate-200 pb-1">
            Поверхности нагрева и проверка сходимости (Разделы 3–6)
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse border border-slate-400">
              <thead>
                <tr className="bg-slate-100">
                  <th className="border border-slate-400 px-2 py-1.5">Элемент тракта</th>
                  <th className="border border-slate-400 px-2 py-1.5 text-right">H, м²</th>
                  <th className="border border-slate-400 px-2 py-1.5 text-right">ϑ′ → ϑ″, °C</th>
                  <th className="border border-slate-400 px-2 py-1.5 text-right">k, Вт/(м²·К)</th>
                  <th className="border border-slate-400 px-2 py-1.5 text-right">Q_б, кДж</th>
                  <th className="border border-slate-400 px-2 py-1.5 text-right">Невязка</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                <tr>
                  <td className="border border-slate-400 px-2 py-1">Топка (лучевоспринимающая H_л)</td>
                  <td className="border border-slate-400 px-2 py-1 text-right font-mono">{boiler.radiantSurfaceM2.toFixed(1)}</td>
                  <td className="border border-slate-400 px-2 py-1 text-right font-mono">T_а={furnace.adiabaticTempC.toFixed(0)} → {furnace.furnaceExitTempC.toFixed(0)}</td>
                  <td className="border border-slate-400 px-2 py-1 text-right font-mono">—</td>
                  <td className="border border-slate-400 px-2 py-1 text-right font-mono">{Math.round(furnace.radiantHeatQl).toLocaleString('ru-RU')}</td>
                  <td className="border border-slate-400 px-2 py-1 text-right font-mono">{furnace.discrepancyPercent.toFixed(2)} °C</td>
                </tr>
                {[
                  ...(convective.superheater ? [convective.superheater] : []),
                  convective.bundle1,
                  convective.bundle2,
                ].map((s) => (
                  <tr key={s.id}>
                    <td className="border border-slate-400 px-2 py-1">{s.name}</td>
                    <td className="border border-slate-400 px-2 py-1 text-right font-mono">{s.surfaceAreaM2.toFixed(1)}</td>
                    <td className="border border-slate-400 px-2 py-1 text-right font-mono">{s.gasTempInC.toFixed(0)} → {s.gasTempOutC.toFixed(0)}</td>
                    <td className="border border-slate-400 px-2 py-1 text-right font-mono">{s.overallHeatCoeffK.toFixed(1)}</td>
                    <td className="border border-slate-400 px-2 py-1 text-right font-mono">{Math.round(s.heatBalanceQbKj).toLocaleString('ru-RU')}</td>
                    <td className="border border-slate-400 px-2 py-1 text-right font-mono">{s.discrepancyPercent.toFixed(2)}%</td>
                  </tr>
                ))}
                <tr>
                  <td className="border border-slate-400 px-2 py-1">Экономайзер ВТИ ({economizer.pipesPerRowN1}×{economizer.rowCountZ2}, L={calc.economizerPipe.lengthMm} мм)</td>
                  <td className="border border-slate-400 px-2 py-1 text-right font-mono">{economizer.installedSurfaceM2.toFixed(1)}</td>
                  <td className="border border-slate-400 px-2 py-1 text-right font-mono">{economizer.gasTempInC.toFixed(0)} → {economizer.gasTempOutC.toFixed(0)}</td>
                  <td className="border border-slate-400 px-2 py-1 text-right font-mono">{economizer.heatCoeffKE.toFixed(1)}</td>
                  <td className="border border-slate-400 px-2 py-1 text-right font-mono">{Math.round(economizer.QeconomizerKjPerFuel).toLocaleString('ru-RU')}</td>
                  <td className="border border-slate-400 px-2 py-1 text-right font-mono">Δt_кип={economizer.subcoolingMarginC.toFixed(1)} °C</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        {/* Таблица 3. Журнал ключевых формул */}
        <section className="space-y-2">
          <h2 className="text-base font-bold border-b border-slate-200 pb-1">
            Расчётные формулы с подстановкой чисел
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse border border-slate-400">
              <thead>
                <tr className="bg-slate-100">
                  <th className="border border-slate-400 px-2 py-1">№</th>
                  <th className="border border-slate-400 px-2 py-1">Величина</th>
                  <th className="border border-slate-400 px-2 py-1">Формула и подстановка</th>
                  <th className="border border-slate-400 px-2 py-1 text-right">Результат</th>
                </tr>
              </thead>
              <tbody>
                {calc.formulas.map((f) => (
                  <tr key={f.number + f.title}>
                    <td className="border border-slate-400 px-2 py-1 font-mono">{f.number}</td>
                    <td className="border border-slate-400 px-2 py-1 font-semibold">{f.title}</td>
                    <td className="border border-slate-400 px-2 py-1 font-mono text-[11px]">
                      {f.symbolic} = {f.substituted}
                    </td>
                    <td className="border border-slate-400 px-2 py-1 text-right font-mono font-semibold whitespace-nowrap">
                      {f.result} {f.unit !== '—' ? f.unit : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </article>
    </div>
  );
};
