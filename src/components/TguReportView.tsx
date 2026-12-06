/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Пояснительная записка (Отчёт ГОСТ) по курсовому проекту ТГУ:
 *   - Подробные расчёты по разделам 1–10 со всеми формулами, таблицами и графиками
 *   - Все 8 векторных чертежей ЕСКД/ГОСТ и таблица условных обозначений (поз. 1–29)
 *   - Экспорт в Word (.docx), HTML и Печать/PDF (по единому ключу ТГУ)
 *   - Экспорт в Excel (.xlsm) строго по паролю V123654
 */

import React, { useMemo, useState } from 'react';
import {
  Printer,
  Download,
  CheckCircle2,
  AlertTriangle,
  FileText,
  FileSpreadsheet,
  Loader2,
  Lock,
} from 'lucide-react';
import type { TguCourseworkCalculation } from '../logic/tguCalculations';
import { getAllTguDrawings, THERMAL_SCHEME_LEGEND_29, TguDrawingSpec } from '../utils/tguDrawings';
import { exportTguCourseworkToWord } from '../export/tguWordExport';
import { exportTguCourseworkToXlsm } from '../export/tguExcelExport';
import { HThetaChartSvg } from './TguCharts';
import { ExcelPasswordModal } from './ExcelPasswordModal';

interface TguReportViewProps {
  calc: TguCourseworkCalculation;
  isLicensed: boolean;
  onRequireLicense: (message?: string) => void;
  onPrint: () => void;
}

export const TguReportView: React.FC<TguReportViewProps> = ({
  calc,
  isLicensed,
  onRequireLicense,
  onPrint,
}) => {
  const {
    input,
    fuel,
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

  const [isExportingWord, setIsExportingWord] = useState(false);
  const [isExportingExcel, setIsExportingExcel] = useState(false);
  const [isExcelModalOpen, setIsExcelModalOpen] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const drawings = useMemo(() => getAllTguDrawings(calc), [calc]);
  const drawingById = (id: string): TguDrawingSpec | undefined =>
    drawings.find((d) => d.id === id);

  const bySec = (n: number) => formulas.filter((f) => f.sectionNumber === n);

  const handleDownloadHtml = () => {
    if (!isLicensed) {
      onRequireLicense('Для скачивания отчёта (.html) активируйте единый ключ ТГУ.');
      return;
    }
    const el = document.getElementById('tgu-gost-report');
    if (!el) return;
    const html = `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8" />
<title>Курсовой проект ТГУ — ${boiler.name} (шифр ${fuel.code})</title>
<style>
  body { font-family: "Times New Roman", serif; color: #111; max-width: 860px; margin: 24px auto; padding: 0 20px; font-size: 14px; line-height: 1.45; }
  h1, h2, h3 { font-family: "Times New Roman", serif; margin-top: 18px; }
  table { width: 100%; border-collapse: collapse; margin: 10px 0 18px; font-size: 12.5px; }
  th, td { border: 1px solid #333; padding: 5px 8px; text-align: left; }
  th { background: #f3f4f6; }
  .num { text-align: right; font-variant-numeric: tabular-nums; }
  .formula-box { border: 1px solid #cbd5e1; padding: 6px 10px; margin: 6px 0; background: #f8fafc; font-size: 13px; }
  svg { max-width: 100%; height: auto; display: block; margin: 8px auto; }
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

  const handleExportWord = async () => {
    if (!isLicensed) {
      onRequireLicense('Для выгрузки пояснительной записки Word (.docx) активируйте единый ключ ТГУ.');
      return;
    }
    setExportError(null);
    setIsExportingWord(true);
    try {
      await exportTguCourseworkToWord(calc);
    } catch (err) {
      console.error('Ошибка экспорта ТГУ в Word:', err);
      setExportError('Не удалось сформировать файл Word (.docx). Попробуйте снова.');
    } finally {
      setIsExportingWord(false);
    }
  };

  const handleOpenExcelModal = () => {
    setExportError(null);
    setIsExcelModalOpen(true);
  };

  const handleAuthorizedExcelExport = async () => {
    setIsExportingExcel(true);
    setExportError(null);
    try {
      await exportTguCourseworkToXlsm(calc);
    } catch (err) {
      console.error('Ошибка экспорта ТГУ в XLSM:', err);
      setExportError('Не удалось сформировать расчётную книгу Excel (.xlsm).');
    } finally {
      setIsExportingExcel(false);
    }
  };

  const handlePrintClick = () => {
    if (!isLicensed) {
      onRequireLicense('Для печати и сохранения PDF отчёта активируйте единый ключ ТГУ.');
      return;
    }
    onPrint();
  };

  const renderSectionFormulas = (secNum: number) => {
    const list = bySec(secNum);
    if (list.length === 0) return null;
    return (
      <div className="space-y-2 mt-2">
        {list.map((f) => (
          <div
            key={f.number + f.title}
            className="formula-box bg-slate-50 border border-slate-300 rounded px-3 py-2 text-xs space-y-0.5"
          >
            <div className="font-semibold text-slate-900">
              <span className="font-mono text-slate-700 mr-1.5">{f.number}</span>
              {f.title}:{' '}
              <span className="font-mono font-bold">
                {f.result} {f.unit !== '—' ? f.unit : ''}
              </span>
            </div>
            <div className="font-mono text-[11px] text-slate-700">
              {f.symbolic} = {f.substituted}
            </div>
          </div>
        ))}
      </div>
    );
  };

  const renderCadDrawing = (id: string) => {
    const d = drawingById(id);
    if (!d) return null;
    return (
      <figure
        key={d.id}
        className="border border-slate-300 rounded-lg p-3 bg-white my-3 break-inside-avoid"
      >
        <div
          className="w-full overflow-x-auto [&>svg]:w-full [&>svg]:h-auto"
          dangerouslySetInnerHTML={{ __html: d.svg }}
        />
        <figcaption className="text-xs font-semibold text-center text-slate-800 mt-2">
          {d.figureNumber}. {d.title}
          <span className="block font-normal text-[11px] text-slate-500">{d.subtitle}</span>
        </figcaption>
      </figure>
    );
  };

  return (
    <div className="space-y-4" data-testid="tgu-section-report">
      {/* Панель действий отчёта */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 print:hidden">
        <div>
          <h3 className="text-sm font-bold text-white">
            Раздел 8. Пояснительная записка курсового проекта ТГУ (Разделы 1–10 и чертежи)
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Котёл {boiler.name} · топливо шифр {fuel.code} «{fuel.name}» (Q_н^р ={' '}
            {fuel.Qnp.toLocaleString('ru-RU')} кДж/{calc.fuelUnitDenom}) · Формул в отчёте:{' '}
            {formulas.length} · Чертежей: {drawings.length}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            data-testid="tgu-export-word-btn"
            onClick={handleExportWord}
            disabled={isExportingWord}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white transition cursor-pointer disabled:opacity-60"
          >
            {isExportingWord ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : !isLicensed ? (
              <Lock className="w-3.5 h-3.5 text-amber-300" />
            ) : (
              <FileText className="w-3.5 h-3.5" />
            )}
            <span>{isExportingWord ? 'Формирование .docx...' : 'Скачать Word (.docx)'}</span>
          </button>

          <button
            type="button"
            data-testid="tgu-export-excel-btn"
            onClick={handleOpenExcelModal}
            disabled={isExportingExcel}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition cursor-pointer disabled:opacity-60"
          >
            {isExportingExcel ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileSpreadsheet className="w-3.5 h-3.5" />
            )}
            <span>{isExportingExcel ? 'Формирование .xlsm...' : 'Скачать Excel (.xlsm)'}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadHtml}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-sky-400" />
            <span>HTML</span>
          </button>

          <button
            type="button"
            onClick={handlePrintClick}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-orange-600 hover:bg-orange-500 text-white transition cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Печать / PDF (ГОСТ)</span>
          </button>
        </div>
      </div>

      {exportError && (
        <div className="rounded-xl bg-rose-950/60 border border-rose-700/60 px-4 py-2.5 text-xs text-rose-200 print:hidden">
          {exportError}
        </div>
      )}

      {/* Лист отчёта */}
      <article
        id="tgu-gost-report"
        className="bg-white text-slate-900 rounded-2xl border border-slate-300 shadow-xl p-6 sm:p-10 space-y-6 font-serif text-sm leading-relaxed print:border-0 print:shadow-none print:p-0"
      >
        <header className="text-center border-b border-slate-300 pb-4 space-y-1">
          <div className="text-xs uppercase tracking-wider text-slate-600">
            Белорусский национальный технический университет · Факультет энергетического строительства · Кафедра ТГВ
          </div>
          <h1 className="text-xl font-bold text-slate-900">
            ПОЯСНИТЕЛЬНАЯ ЗАПИСКА К КУРСОВОМУ ПРОЕКТУ
          </h1>
          <div className="text-sm font-semibold text-slate-800">
            Тепловой, аэродинамический и технико-экономический расчёт котлоагрегата {boiler.name} и котельной
          </div>
          <div className="text-xs text-slate-700">
            Топливо: шифр {fuel.code} — {fuel.name} (Q_н^р = {fuel.Qnp.toLocaleString('ru-RU')} кДж/
            {calc.fuelUnitDenom}) · Нагрузка β = {input.loadRatio.toFixed(2)}
            {(input.studentName || input.groupName) && (
              <>
                {' '}
                · Выполнил: {input.studentName || '—'} ({input.groupName || '—'})
              </>
            )}
          </div>
        </header>

        {/* Проверка сходимости */}
        <section className="bg-slate-50 border border-slate-300 rounded-lg p-3.5 text-xs flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-sans font-semibold">
            {calc.overallConverged && economizer.isNonBoilingSafe ? (
              <>
                <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                <span>Балансы топки, I/II пучков (невязка ≤ 5%) и запас до кипения ВЭ (≥ 20 °C) соблюдены.</span>
              </>
            ) : (
              <>
                <AlertTriangle className="w-4 h-4 text-amber-700" />
                <span>Проверьте невязку поверхностей нагрева или температурный запас в экономайзере.</span>
              </>
            )}
          </div>
          <span className="font-mono text-slate-700">
            η_к.а.^бр = {heatBalance.etaGross.toFixed(2)}% · ϑ_ух = {input.exitGasTempC.toFixed(0)} °C
          </span>
        </section>

        {/* Оглавление */}
        <section className="text-xs border-b border-slate-200 pb-4">
          <h2 className="text-base font-bold mb-2">Содержание</h2>
          <ol className="list-decimal list-inside grid grid-cols-1 sm:grid-cols-2 gap-1 text-slate-700">
            <li>Исходные данные для расчёта котлоагрегата</li>
            <li>Объёмы воздуха и продуктов сгорания. Таблицы 3, 6 и график H(ϑ)</li>
            <li>Тепловой баланс котлоагрегата и расход топлива</li>
            <li>Поверочный тепловой расчёт топочной камеры</li>
            <li>Раздельный расчёт конвективных поверхностей нагрева</li>
            <li>Расчёт чугунного водяного экономайзера ВТИ</li>
            <li>Аэродинамический расчёт тракта и подбор тягодутьевых машин</li>
            <li>Принципиальная тепловая схема (поз. 1–29) и оборудование котельной</li>
            <li>Водоподготовительная установка (двухступенчатое Na-катионирование)</li>
            <li>Технико-экономические показатели (ТЭП) и компоновка котельной</li>
          </ol>
        </section>

        {/* 1. Исходные данные */}
        <section className="space-y-2">
          <h2 className="text-base font-bold border-b border-slate-200 pb-1">
            1. Исходные данные (Таблицы 1.1–1.2)
          </h2>
          <p className="text-xs">
            К расчёту принят котлоагрегат <b>{boiler.name}</b> ({boiler.nominalCapacity} {boiler.capacityUnit}, давление {boiler.pressureMPa} МПа, температура пара/воды {boiler.outletTempC} °C) при относительной нагрузке β = {input.loadRatio.toFixed(2)}.
            Топливо — шифр <b>{fuel.code}</b> («{fuel.name}») с низшей теплотой сгорания Q_н^р = {fuel.Qnp.toLocaleString('ru-RU')} кДж/{calc.fuelUnitDenom}.
            Температура питательной воды перед ВЭ t′_п.в. = {input.feedWaterTempC} °C, принятая температура уходящих газов ϑ_ух = {input.exitGasTempC} °C, холодного воздуха t_х.в. = {input.coldAirTempC} °C, непрерывная продувка p_пр = {input.blowdownPercent.toFixed(1)} %.
          </p>
          {renderCadDrawing('boiler-section')}
        </section>

        {/* 2. Объёмы и H-ϑ */}
        <section className="space-y-2">
          <h2 className="text-base font-bold border-b border-slate-200 pb-1">
            2. Объёмы и энтальпии продуктов сгорания (Таблицы 3, 6 и график H-ϑ)
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse border border-slate-400">
              <thead>
                <tr className="bg-slate-100">
                  <th className="border border-slate-400 px-2 py-1">Газоход</th>
                  <th className="border border-slate-400 px-2 py-1 text-right">α′</th>
                  <th className="border border-slate-400 px-2 py-1 text-right">Δα</th>
                  <th className="border border-slate-400 px-2 py-1 text-right">α″</th>
                  <th className="border border-slate-400 px-2 py-1 text-right">V_H₂O</th>
                  <th className="border border-slate-400 px-2 py-1 text-right">V_г</th>
                  <th className="border border-slate-400 px-2 py-1 text-right">r_RO₂</th>
                  <th className="border border-slate-400 px-2 py-1 text-right">r_H₂O</th>
                  <th className="border border-slate-400 px-2 py-1 text-right">G_г</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {volumes.gasPassTable3.map((r) => (
                  <tr key={r.sectionId}>
                    <td className="border border-slate-400 px-2 py-1">{r.sectionName}</td>
                    <td className="border border-slate-400 px-2 py-1 text-right font-mono">{r.alphaIn.toFixed(2)}</td>
                    <td className="border border-slate-400 px-2 py-1 text-right font-mono">{r.deltaAlpha.toFixed(2)}</td>
                    <td className="border border-slate-400 px-2 py-1 text-right font-mono">{r.alphaOut.toFixed(2)}</td>
                    <td className="border border-slate-400 px-2 py-1 text-right font-mono">{r.VH2O.toFixed(2)}</td>
                    <td className="border border-slate-400 px-2 py-1 text-right font-mono">{r.Vg.toFixed(2)}</td>
                    <td className="border border-slate-400 px-2 py-1 text-right font-mono">{r.rRO2.toFixed(4)}</td>
                    <td className="border border-slate-400 px-2 py-1 text-right font-mono">{r.rH2O.toFixed(4)}</td>
                    <td className="border border-slate-400 px-2 py-1 text-right font-mono">{r.Gg.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="border border-slate-300 rounded p-3 bg-white">
            <div className="text-xs font-semibold text-center mb-1">
              Рис. 2.1а. Интерактивная H-ϑ диаграмма дымовых газов при α = 1,0…1,6
            </div>
            <HThetaChartSvg series={volumes.hThetaSeries} unitDenom={calc.fuelUnitDenom} variant="light" />
          </div>
          {renderCadDrawing('h-theta-bundles')}
          {renderSectionFormulas(2)}
        </section>

        {/* 3. Тепловой баланс */}
        <section className="space-y-2">
          <h2 className="text-base font-bold border-b border-slate-200 pb-1">
            3. Тепловой баланс котлоагрегата и расход топлива
          </h2>
          {renderSectionFormulas(3)}
        </section>

        {/* 4. Топка */}
        <section className="space-y-2">
          <h2 className="text-base font-bold border-b border-slate-200 pb-1">
            4. Поверочный расчёт топочной камеры
          </h2>
          <p className="text-xs">
            Адиабатическая температура сгорания ϑ_а = {furnace.adiabaticTempC.toFixed(1)} °C ({furnace.adiabaticTempK.toFixed(0)} К), степень черноты факела a_ф = {furnace.flameEmissivity.toFixed(3)}, топки a_т = {furnace.furnaceEmissivity.toFixed(3)}, критерий Больцмана Bo = {furnace.boltzmannBo.toFixed(4)}. Температура газов на выходе из топки составила ϑ_т″ = {furnace.furnaceExitTempC.toFixed(1)} °C, тепловые напряжения: q_V = {furnace.furnaceVolumeHeatLoadKWm3.toFixed(1)} кВт/м³, q_л = {furnace.furnaceThermalTensionAreaKWm2.toFixed(1)} кВт/м².
          </p>
          {renderSectionFormulas(4)}
        </section>

        {/* 5–6. Конвективные пучки и ВЭ ВТИ */}
        <section className="space-y-2">
          <h2 className="text-base font-bold border-b border-slate-200 pb-1">
            5–6. Поверхности нагрева (пучки и водяной экономайзер ВТИ)
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse border border-slate-400">
              <thead>
                <tr className="bg-slate-100">
                  <th className="border border-slate-400 px-2 py-1.5">Элемент тракта</th>
                  <th className="border border-slate-400 px-2 py-1.5 text-right">H, м²</th>
                  <th className="border border-slate-400 px-2 py-1.5 text-right">ϑ′ → ϑ″, °C</th>
                  <th className="border border-slate-400 px-2 py-1.5 text-right">w_г, м/с</th>
                  <th className="border border-slate-400 px-2 py-1.5 text-right">k, Вт/(м²·К)</th>
                  <th className="border border-slate-400 px-2 py-1.5 text-right">Q_б, кДж</th>
                  <th className="border border-slate-400 px-2 py-1.5 text-right">Невязка</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                <tr>
                  <td className="border border-slate-400 px-2 py-1">Топка (H_л)</td>
                  <td className="border border-slate-400 px-2 py-1 text-right font-mono">{boiler.radiantSurfaceM2.toFixed(1)}</td>
                  <td className="border border-slate-400 px-2 py-1 text-right font-mono">{furnace.adiabaticTempC.toFixed(0)} → {furnace.furnaceExitTempC.toFixed(0)}</td>
                  <td className="border border-slate-400 px-2 py-1 text-right font-mono">—</td>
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
                    <td className="border border-slate-400 px-2 py-1 text-right font-mono">{s.gasVelocityMs.toFixed(2)}</td>
                    <td className="border border-slate-400 px-2 py-1 text-right font-mono">{s.overallHeatCoeffK.toFixed(1)}</td>
                    <td className="border border-slate-400 px-2 py-1 text-right font-mono">{Math.round(s.heatBalanceQbKj).toLocaleString('ru-RU')}</td>
                    <td className="border border-slate-400 px-2 py-1 text-right font-mono">{s.discrepancyPercent.toFixed(2)}%</td>
                  </tr>
                ))}
                <tr>
                  <td className="border border-slate-400 px-2 py-1">Экономайзер ВТИ ({economizer.pipesPerRowN1}×{economizer.rowCountZ2}, L={calc.economizerPipe.lengthMm} мм)</td>
                  <td className="border border-slate-400 px-2 py-1 text-right font-mono">{economizer.installedSurfaceM2.toFixed(1)}</td>
                  <td className="border border-slate-400 px-2 py-1 text-right font-mono">{economizer.gasTempInC.toFixed(0)} → {economizer.gasTempOutC.toFixed(0)}</td>
                  <td className="border border-slate-400 px-2 py-1 text-right font-mono">{economizer.gasVelocityMs.toFixed(2)}</td>
                  <td className="border border-slate-400 px-2 py-1 text-right font-mono">{economizer.heatCoeffKE.toFixed(1)}</td>
                  <td className="border border-slate-400 px-2 py-1 text-right font-mono">{Math.round(economizer.QeconomizerKjPerFuel).toLocaleString('ru-RU')}</td>
                  <td className="border border-slate-400 px-2 py-1 text-right font-mono">Δt_кип={economizer.subcoolingMarginC.toFixed(1)} °C</td>
                </tr>
              </tbody>
            </table>
          </div>
          {renderSectionFormulas(5)}
          {renderCadDrawing('economizer-vti')}
          {renderSectionFormulas(6)}
        </section>

        {/* 7. Аэродинамика и ТДМ */}
        <section className="space-y-2">
          <h2 className="text-base font-bold border-b border-slate-200 pb-1">
            7. Аэродинамический расчёт и выбор тягодутьевых машин
          </h2>
          <p className="text-xs">
            Суммарное сопротивление газового тракта с учётом самотяги дымовой трубы (H = {aerodynamics.chimneyHeightM} м, D_у = {aerodynamics.chimneyTopDiameterM} м, Δh_сам = {aerodynamics.selfDraftPa.toFixed(0)} Па) составило H_п^гт = {Math.round(aerodynamics.totalGasTractHeadPa)} Па.
            Выбран дымосос <b>{aerodynamics.selectedSmokeModel}</b> (электродвигатель {aerodynamics.smokeMotorPowerKw} кВт) и дутьевой вентилятор <b>{aerodynamics.selectedFanModel}</b> (электродвигатель {aerodynamics.fanMotorPowerKw} кВт).
          </p>
          {renderCadDrawing('gas-air-tract')}
          {renderSectionFormulas(7)}
        </section>

        {/* 8–9. Теплосхема и ВПУ */}
        <section className="space-y-2">
          <h2 className="text-base font-bold border-b border-slate-200 pb-1">
            8–9. Принципиальная тепловая схема котельной (поз. 1–29) и ВПУ
          </h2>
          <p className="text-xs">
            Котельная оборудована {heatScheme.operatingBoilersCount} рабочими и 1 резервным котлами суммарной расчётной мощностью {heatScheme.totalThermalCapacityMW.toFixed(2)} МВт ({heatScheme.totalThermalCapacityGcalH.toFixed(2)} Гкал/ч).
            Приняты: атмосферный деаэратор <b>{heatScheme.selectedDeaeratorModel}</b> (расход воды {heatScheme.totalFeedWaterTh.toFixed(1)} т/ч), питательные насосы <b>{heatScheme.selectedFeedPumpModel}</b> ({heatScheme.feedPumpMotorKw} кВт),
            двухступенчатая Na-катионитная ВПУ на расход сырой воды Q_ВПУ = {wpu.rawWaterDemandTh.toFixed(2)} т/ч: фильтры I ступени {wpu.stage1Model} ({wpu.stage1FiltersOperating}+1 шт., цикл {wpu.stage1CycleHours.toFixed(1)} ч, соль {wpu.stage1SaltDailyKg.toFixed(0)} кг/сут) и II ступени {wpu.stage2Model}.
          </p>

          {renderCadDrawing('thermal-scheme')}

          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse border border-slate-400">
              <thead>
                <tr className="bg-slate-100">
                  <th className="border border-slate-400 px-2 py-1 text-center w-12">Поз.</th>
                  <th className="border border-slate-400 px-2 py-1">Условное обозначение элемента схемы</th>
                  <th className="border border-slate-400 px-2 py-1">Назначение в тепловой схеме</th>
                </tr>
              </thead>
              <tbody>
                {THERMAL_SCHEME_LEGEND_29.map((item) => (
                  <tr key={item.pos}>
                    <td className="border border-slate-400 px-2 py-0.5 text-center font-mono font-bold">{item.pos}</td>
                    <td className="border border-slate-400 px-2 py-0.5 font-semibold">{item.name}</td>
                    <td className="border border-slate-400 px-2 py-0.5 text-slate-700">{item.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {renderCadDrawing('calc-nodes')}
          {renderSectionFormulas(8)}
          {renderCadDrawing('wpu-scheme')}
          {renderSectionFormulas(9)}
        </section>

        {/* 10. Сводные ТЭП и компоновка */}
        <section className="space-y-2">
          <h2 className="text-base font-bold border-b border-slate-200 pb-1">
            10. Сводные технико-экономические показатели (ТЭП) и компоновка котельной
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
                  ['Установленная тепловая мощность (расчётная)', 'ΣQ_уст', heatScheme.totalThermalCapacityMW.toFixed(2), 'МВт'],
                  ['КПД котлоагрегата брутто', 'η_к.а.^бр', heatBalance.etaGross.toFixed(2), '%'],
                  ['Полный расход топлива на котёл', 'B', heatBalance.B_unitPerHour.toFixed(fuel.category === 'gas' ? 1 : 3), calc.fuelRateHourUnit],
                  ['Температура на выходе из топки', 'ϑ_т″', furnace.furnaceExitTempC.toFixed(1), '°C'],
                  ['Температура воды за экономайзером ВТИ', 't_в″', economizer.waterTempOutC.toFixed(1), '°C'],
                  ['Годовой отпуск тепловой энергии', 'ΣQ_год^отп', Math.round(tep.annualHeatDeliveredGJ).toLocaleString('ru-RU'), 'ГДж/год'],
                  ['Годовой расход условного топлива', 'B_у.т.', Math.round(tep.annualRefFuelTons).toLocaleString('ru-RU'), 'т у.т./год'],
                  ['Удельный расход условного топлива', 'b_отп^у', `${tep.specificRefFuelKgPerGJ.toFixed(2)} (${tep.specificRefFuelKgPerGcal.toFixed(1)})`, 'кг у.т./ГДж (Гкал)'],
                  ['Годовые эксплуатационные затраты', 'ΣC_год', tep.totalAnnualCostThousandRub.toFixed(1), 'тыс. руб./год'],
                  ['Себестоимость отпущенной теплоты', 'a_т', `${tep.heatCostPerGJ.toFixed(2)} (${tep.heatCostPerGcal.toFixed(2)})`, 'руб./ГДж (Гкал)'],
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
          {renderCadDrawing('boiler-house-plan')}
          {renderSectionFormulas(10)}
        </section>

        {/* Заключение и Список литературы */}
        <section className="text-xs border-t border-slate-300 pt-3 space-y-2 text-slate-700">
          <h2 className="text-sm font-bold text-slate-900">Заключение</h2>
          <p>
            Выполнен полный поверочный тепловой, аэродинамический и технико-экономический расчёт котельной с котлоагрегатами {boiler.name} ({heatScheme.operatingBoilersCount} рабочих + 1 резервный) при сжигании топлива «{fuel.name}» (шифр {fuel.code}). Расчётный КПД котла брутто составил {heatBalance.etaGross.toFixed(2)} %, температура уходящих газов ϑ_ух = {input.exitGasTempC.toFixed(0)} °C, запас до кипения воды в экономайзере ВТИ — {economizer.subcoolingMarginC.toFixed(1)} °C, себестоимость отпущенной тепловой энергии — {tep.heatCostPerGJ.toFixed(2)} руб./ГДж.
          </p>
          <h2 className="text-sm font-bold text-slate-900 pt-1">Список использованной литературы</h2>
          <ol className="list-decimal list-inside space-y-0.5">
            <li>Карницкий Н. Б., Руденков Б. М., Чиж В. А. Теплогенерирующие установки: методическое пособие к курсовому проекту. — Минск: БНТУ, 2005.</li>
            <li>Тепловой расчёт котельных агрегатов (нормативный метод). — СПб.: НПО ЦКТИ, 1998.</li>
            <li>Аэродинамический расчёт котельных установок (нормативный метод). — Л.: Энергия, 1977.</li>
            <li>Делягин Г. Н., Лебедев В. И., Пермяков Б. А. Теплогенерирующие установки. — М.: Стройиздат, 1986.</li>
          </ol>
        </section>
      </article>

      {/* Модальное окно ввода пароля перед выгрузкой Excel (.xlsm) */}
      <ExcelPasswordModal
        isOpen={isExcelModalOpen}
        target="excel"
        onClose={() => setIsExcelModalOpen(false)}
        onAuthorizedExport={handleAuthorizedExcelExport}
      />
    </div>
  );
};
