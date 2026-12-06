/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Академическая расчетно-пояснительная записка по ГОСТ 2.105-95 / ЕСКД
 * Подробные пошаговые вычисления и точная структура таблиц приведены к эталонному примеру БНТУ 2026
 */

import React, { useMemo } from 'react';
import {
  FullCourseworkCalculation,
  CalculatedLayer,
  CrossSectionTemperaturePoint,
  calculateCoursework,
} from '../logic/calculations';
import { BUILDING_TYPES } from '../data/buildingTypes';
import { WINDOW_AIR_PERMEABILITY_CLASSES } from '../data/normative';
import {
  generateWallDrawingSvg,
  generateRoofDrawingSvg,
  generateHollowCoreConversionDrawingSvg,
  generateBasementSlabDrawingSvg,
  generateBasementPlanZonesSvg,
  generateWindowDrawingSvg,
  generateBuildingAirflowDrawingSvg,
  generateMoistureRegimeGraphSvg,
} from '../utils/shibekoDrawings';
import { Printer, Download, FileText, FileSpreadsheet, Lock, CheckCircle2 } from 'lucide-react';

interface ReportPreviewProps {
  calc: FullCourseworkCalculation;
  onPrint: () => void;
  onExportPdf: () => void;
  onExportWord?: () => void;
  onExportExcel?: () => void;
  isWordLicensed?: boolean;
}

const ReportFigure: React.FC<{ svg: string; caption: string; testId?: string }> = ({
  svg,
  caption,
  testId,
}) => {
  const dataUri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  return (
    <figure
      className="my-3 text-center break-inside-avoid"
      data-testid={testId}
    >
      <img
        src={dataUri}
        alt={caption}
        className="mx-auto max-w-full h-auto border border-gray-300 bg-white"
      />
      <figcaption className="text-xs mt-1.5 font-serif text-black">
        {caption}
      </figcaption>
    </figure>
  );
};

const EskdFooterStamp: React.FC<{ pageNum: number; docCode: string }> = ({ pageNum, docCode }) => (
  <div className="mt-8 pt-2">
    <table className="w-full border-collapse border border-black text-[10px] font-sans">
      <tbody>
        <tr>
          <td className="border border-black px-1.5 py-0.5 w-10 text-center">Изм.</td>
          <td className="border border-black px-1.5 py-0.5 w-10 text-center">Лист</td>
          <td className="border border-black px-1.5 py-0.5 w-24 text-center">№ докум.</td>
          <td className="border border-black px-1.5 py-0.5 w-16 text-center">Подпись</td>
          <td className="border border-black px-1.5 py-0.5 w-16 text-center">Дата</td>
          <td className="border border-black px-2 py-0.5 text-center font-semibold" rowSpan={2}>
            {docCode}
          </td>
          <td className="border border-black px-2 py-0.5 w-14 text-center">Лист</td>
        </tr>
        <tr>
          <td className="border border-black px-1.5 py-0.5 h-4"></td>
          <td className="border border-black px-1.5 py-0.5"></td>
          <td className="border border-black px-1.5 py-0.5"></td>
          <td className="border border-black px-1.5 py-0.5"></td>
          <td className="border border-black px-1.5 py-0.5"></td>
          <td className="border border-black px-2 py-0.5 text-center font-bold">{pageNum}</td>
        </tr>
      </tbody>
    </table>
  </div>
);

const GostSheet: React.FC<{
  children: React.ReactNode;
  pageNum?: number;
  docCode?: string;
  testId?: string;
  balanceMode?: string;
}> = ({ children, pageNum, docCode, testId, balanceMode }) => (
  <section
    className="bg-white p-3 pl-8 sm:p-4 sm:pl-12 rounded-xl shadow-2xl border border-gray-300"
    data-testid={testId}
    data-balance-mode={balanceMode}
  >
    <div
      className="border-2 border-black p-5 sm:p-7 space-y-3.5"
      data-testid="gost-sheet-frame"
    >
      {children}
      {pageNum !== undefined && docCode && <EskdFooterStamp pageNum={pageNum} docCode={docCode} />}
    </div>
  </section>
);

function fmtNum(val: number, decimals = 2): string {
  return val.toFixed(decimals).replace('.', ',');
}

function fmtTrim(val: number, maxDec = 4): string {
  return Number(val.toFixed(maxDec)).toString().replace('.', ',');
}

function isInsLayer(l: CalculatedLayer): boolean {
  return Boolean(
    l.name.toLowerCase().includes('утепл') ||
      l.materialName.toLowerCase().includes('утепл') ||
      l.materialName.toLowerCase().includes('вата') ||
      l.materialName.toLowerCase().includes('пенополистирол') ||
      (l.lambda <= 0.08 && l.thickness >= 0.03)
  );
}

interface SectionCalcLine {
  num: number;
  label: string;
  rExpr: string;
  rCum: number;
  tHeat: number;
  E_val: number;
  rpExpr: string;
  rpCum: number;
  e_val: number;
  isMid?: boolean;
  isVb?: boolean;
}

function extractProfileCalcLines(
  profile: CrossSectionTemperaturePoint[],
  R_p_total: number
): SectionCalcLine[] {
  const surfacePts = profile.length > 2 ? profile.slice(1, profile.length - 1) : profile;
  return surfacePts.map((pt, idx) => {
    const rpCumVal = pt.R_p_cumulative ?? +(R_p_total * (idx / Math.max(1, surfacePts.length - 1))).toFixed(3);
    return {
      num: idx + 1,
      label: pt.planeName,
      rExpr: pt.rTermExpr ?? `ΣR_${idx + 1} = ${fmtNum(pt.R_cumulative, 3)}`,
      rCum: pt.R_cumulative,
      tHeat: pt.temp_heating,
      E_val: pt.E_sat,
      rpExpr: pt.rpTermExpr ?? `ΣRп_${idx + 1} = ${fmtNum(rpCumVal, 3)}`,
      rpCum: rpCumVal,
      e_val: pt.e_partial,
      isMid: pt.isInsulationMidpoint,
      isVb: pt.isVaporBarrier,
    };
  });
}

const FormulaRow: React.FC<{ num: string; children: React.ReactNode }> = ({ num, children }) => (
  <div className="grid grid-cols-[2.5rem_1fr_3.5rem] items-center gap-2 py-1 px-1 font-serif text-[12px] text-black">
    <span />
    <div className="overflow-x-auto text-center leading-relaxed">{children}</div>
    <span className="text-right font-serif text-xs shrink-0">({num})</span>
  </div>
);

export const ReportPreview: React.FC<ReportPreviewProps> = ({
  calc,
  onPrint,
  onExportPdf,
  onExportWord,
  onExportExcel,
  isWordLicensed = false,
}) => {
  const { wall, roof, basement, window: win, climate, internalConditions, cipher } = calc;

  // Сопутствующий расчёт БЕЗ пароизоляции — формируется, если хотя бы в одной конструкции добавлена пароизоляция
  const noVbCalc = useMemo<FullCourseworkCalculation | null>(() => {
    if (!wall.vaporBarrier && !roof.vaporBarrier && !basement.vaporBarrier) {
      return null;
    }
    return calculateCoursework({
      ...cipher,
      overrides: {
        ...cipher.overrides,
        wallVaporBarrier: { materialId: 'none' },
        roofVaporBarrier: { materialId: 'none' },
        basementVaporBarrier: { materialId: 'none' },
      },
    });
  }, [cipher, wall.vaporBarrier, roof.vaporBarrier, basement.vaporBarrier]);

  const bTypeDef = BUILDING_TYPES[internalConditions.buildingTypeId] || BUILDING_TYPES.administrative;
  const rNormWall = cipher.overrides?.R_norm_wall ?? bTypeDef.R_norm_wall;
  const rNormRoof = cipher.overrides?.R_norm_roof ?? bTypeDef.R_norm_roof;
  const rNormBasement = cipher.overrides?.R_norm_basement ?? bTypeDef.R_norm_basement;
  const activeWallLambda =
    cipher.overrides?.wallInsulationConductivity ??
    (internalConditions.exploitationConditions === 'А'
      ? wall.insulation.lambda_A
      : wall.insulation.lambda_B);
  const activeRoofLambda =
    cipher.overrides?.roofInsulationConductivity ??
    (internalConditions.exploitationConditions === 'А'
      ? roof.insulation.lambda_A
      : roof.insulation.lambda_B);
  const wallAlphaV = wall.alpha_v;
  const wallAlphaN = wall.alpha_n;
  const roofAlphaV = roof.alpha_v;
  const roofAlphaN = roof.alpha_n;
  const concreteLambda =
    cipher.overrides?.hollowCoreSlab?.concreteLambda ??
    (internalConditions.exploitationConditions === 'А' ? 1.92 : 2.04);

  const roofTitleLabel =
    roof.construction.kind === 'чердачное'
      ? 'чердачного перекрытия'
      : roof.construction.kind === 'над_проездом'
      ? 'перекрытия над проездом'
      : 'совмещенного покрытия';

  const tempDec = internalConditions.roundTemperaturesToOneDecimal ? 1 : 2;
  const docCode = `БНТУ.ТГВ.${cipher.groupName || '11004224'}.КР.ПЗ`;

  // Для раздела 3 используется ТОЛЬКО сечение по пустоте
  const roofVoidProfile = roof.voidSection.crossSectionProfile;
  const roofVoidR = roof.voidSection.R_total_section;

  const e_n_ot = wall.crossSectionProfile[wall.crossSectionProfile.length - 1]?.e_partial ?? 0;
  const E_n_ot = wall.crossSectionProfile[wall.crossSectionProfile.length - 1]?.E_sat ?? 0;

  // Подробные строки расчетов t_1..t_k, E_1..E_k и e_1..e_k с точными послойными формулами
  const wallSectionLines = extractProfileCalcLines(wall.crossSectionProfile, wall.total_R_p);
  const roofVoidCalcLines = extractProfileCalcLines(roofVoidProfile, roof.total_R_p);
  const basementCalcLines = extractProfileCalcLines(basement.crossSectionProfile, basement.total_R_p);

  // Суммы выражений для формул стены
  const wallRNonInsExpr = wall.layers
    .filter((l) => !isInsLayer(l))
    .map((l) => `${fmtTrim(l.thickness, 4)}/${fmtTrim(l.lambda, 4)}`)
    .join(' + ');
  const wallRFactExpr = wall.layers
    .map((l) => `${fmtTrim(l.thickness, 4)}/${fmtTrim(l.lambda, 4)}`)
    .join(' + ');
  const wallDExpr = wall.layers
    .map((l) => `${fmtNum(l.R, 3)}·${fmtTrim(l.s, 2)}`)
    .join(' + ');
  const wallRpExpr = wall.layers
    .map((l) =>
      l.isVaporBarrier
        ? `${fmtTrim(l.R_p, 3)}`
        : l.mu > 0
        ? `${fmtTrim(l.thickness, 4)}/${fmtTrim(l.mu, 4)}`
        : '0'
    )
    .join(' + ');

  // Суммы выражений для формул покрытия (сечение по пустоте)
  const roofNonInsNonSlab = roof.layers.filter(
    (l) => !isInsLayer(l) && !l.name.toLowerCase().includes('плита')
  );
  const rZvpReport = cipher.overrides?.hollowCoreSlab?.R_zvp ?? 0.15;
  const roofFlangeR = +(roof.hollowCore.delta_flange_actual / roof.hollowCore.concreteLambda).toFixed(3);
  const roofR0fVoidExpr = roof.layers
    .flatMap((l) => {
      if (l.isHollowSlab || l.name.toLowerCase().includes('плита')) {
        const flExpr = `${fmtTrim(roof.hollowCore.delta_flange_actual, 4)}/${fmtTrim(roof.hollowCore.concreteLambda, 2)}`;
        return [flExpr, `${fmtNum(rZvpReport, 2)} (Rв.п по табл. Д.1)`, flExpr];
      }
      if (l.isAirGap || l.name.toLowerCase().includes('воздушная прослойка')) {
        return [`${fmtNum(l.R, 2)} (Rв.п по табл. Д.1)`];
      }
      return [`${fmtTrim(l.thickness, 4)}/${fmtTrim(l.lambda, 4)}`];
    })
    .join(' + ');
  const roofDExpr = roof.layers
    .flatMap((l) => {
      if (l.isHollowSlab || l.name.toLowerCase().includes('плита')) {
        const flTerm = `${fmtNum(roofFlangeR, 3)}·${fmtTrim(roof.hollowCore.concreteS, 2)}`;
        return [flTerm, flTerm];
      }
      if (l.isAirGap || l.name.toLowerCase().includes('воздушная прослойка')) {
        return [];
      }
      return [`${fmtNum(l.R, 3)}·${fmtTrim(l.s, 2)}`];
    })
    .join(' + ');
  const airGapRpExpr =
    roof.hollowCore.airGapMuMode === 'mu_1'
      ? `${fmtTrim(roof.hollowCore.voidDiameter / 1000, 3)}/1`
      : '0 (возд.)';
  const roofRpExpr = roof.layers
    .map((l) =>
      l.isVaporBarrier
        ? `${fmtTrim(l.R_p, 3)} (Rп.пи)`
        : l.name.toLowerCase().includes('плита')
        ? `2·${fmtTrim((roof.hollowCore.height - roof.hollowCore.voidDiameter) / 2000, 3)}/${fmtTrim(l.mu, 4)} + ${airGapRpExpr}`
        : l.mu > 0
        ? `${fmtTrim(l.thickness, 4)}/${fmtTrim(l.mu, 4)}`
        : '0'
    )
    .join(' + ');
  const basementRpExpr = basement.layers
    .map((l) =>
      l.isVaporBarrier
        ? `${fmtTrim(l.R_p, 3)} (Rп.пи)`
        : l.mu > 0
        ? `${fmtTrim(l.thickness, 4)}/${fmtTrim(l.mu, 4)}`
        : '0'
    )
    .join(' + ');

  // Уникальные материалы для Таблиц 2.1 и 3.1 (как в PDF стр. 8 и 16)
  const uniqueByMaterial = (layers: CalculatedLayer[]) => {
    const seen = new Set<string>();
    return layers.filter((l) => {
      const key = `${l.materialName}_${l.lambda}_${l.mu}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  };
  const wallMaterialsTable = uniqueByMaterial(wall.layers);
  const roofMaterialsTable = uniqueByMaterial(roof.layers);
  const basementMaterialsTable = uniqueByMaterial(basement.layers);

  const t_3days_092 = +((climate.t_coldest_day_092 + climate.t_coldest_5days_092) / 2).toFixed(1);

  const showWallDual = Boolean(wall.vaporBarrier && noVbCalc);
  const showRoofDual = Boolean(roof.vaporBarrier && noVbCalc);
  const showBasementDual = Boolean(basement.vaporBarrier && noVbCalc);

  const buildRpSumExpr = (
    layers: CalculatedLayer[],
    roofSlabInfo?: typeof roof.hollowCore
  ): string =>
    layers
      .map((l) =>
        l.isVaporBarrier
          ? `${fmtTrim(l.R_p, 3)} (Rп.пи)`
          : roofSlabInfo && l.name.toLowerCase().includes('плита')
          ? `2·${fmtTrim((roofSlabInfo.height - roofSlabInfo.voidDiameter) / 2000, 3)}/${fmtTrim(l.mu, 4)} + ${
              roofSlabInfo.airGapMuMode === 'mu_1'
                ? `${fmtTrim(roofSlabInfo.voidDiameter / 1000, 3)}/1`
                : '0 (возд.)'
            }`
          : l.mu > 0
          ? `${fmtTrim(l.thickness, 4)}/${fmtTrim(l.mu, 4)}`
          : '0'
      )
      .join(' + ');

  const renderHtmlMoistureTable = (
    caption: string,
    profilePts: CrossSectionTemperaturePoint[],
    isProtected: boolean,
    elementDesc: string,
    variantMode: 'single' | 'without_vb' | 'with_vb' = 'single'
  ) => {
    const pts = profilePts.slice(1, profilePts.length - 1);
    const hasCond = pts.some((p) => p.delta_margin < 0);
    const hasVbPt = profilePts.some((pt) => pt.isVaporBarrier);
    let conclusionText: string;
    if (variantMode === 'without_vb') {
      conclusionText = hasCond
        ? `Вывод по Варианту 1 (без пароизоляции): В толще ${elementDesc} (в утеплителе) возникает зона возможной конденсации (eₓ ≥ Eₓ) — требуется обязательное применение пароизоляционного слоя с теплой стороны утеплителя (СП 2.04.01-2020 п. 10.6).`
        : `Вывод по Варианту 1 (без пароизоляции): Во всех расчетных сечениях ${elementDesc} выполняется условие eₓ ≤ Eₓ — конденсация водяного пара без пароизоляции отсутствует. Ниже приведен повторный расчет с учетом добавленного слоя пароизоляции (Вариант 2).`;
    } else if (variantMode === 'with_vb') {
      conclusionText = hasCond
        ? `Вывод по Варианту 2 (с пароизоляцией): При выбранных параметрах пароизоляции в толще ${elementDesc} сохраняется зона возможной конденсации (eₓ ≥ Eₓ) — рекомендуется увеличить сопротивление паропроницанию Rп или проверить расположение пароизоляционного слоя.`
        : `Вывод по Варианту 2 (с пароизоляцией): При устройстве расчетного слоя пароизоляции во всех сечениях ${elementDesc} выполняется условие eₓ ≤ Eₓ — образование конденсата полностью исключено.`;
    } else {
      conclusionText = !hasCond && isProtected
        ? hasVbPt
          ? `Вывод: При устройстве расчетного слоя пароизоляции во всех сечениях ${elementDesc} выполняется условие eₓ ≤ Eₓ — образование конденсата полностью исключено.`
          : `Вывод: Во всех расчетных сечениях ${elementDesc} выполняется условие eₓ ≤ Eₓ — конденсация водяного пара в толще конструкции отсутствует, устройство дополнительной пароизоляции не требуется.`
        : `Вывод: В толще ${elementDesc} возникает зона возможной конденсации (eₓ ≥ Eₓ) — требуется самостоятельный ввод пароизоляционного слоя с теплой стороны утеплителя (СП 2.04.01-2020 п. 10.6; предпочтительно задать свою пароизоляцию).`;
    }

    return (
      <div className="space-y-2 pt-2">
        <p className="text-xs text-black">{caption}</p>
        <table className="w-full border-collapse border border-black text-[11px] bg-white text-black">
          <thead>
            <tr className="font-bold">
              <th className="border border-black p-1.5 text-center w-24">Сечение</th>
              <th className="border border-black p-1.5 text-center">Температура t<sub>x</sub>, °C</th>
              <th className="border border-black p-1.5 text-center">
                Максимальное парциальное давление E<sub>x</sub>, Па
              </th>
              <th className="border border-black p-1.5 text-center">
                Парциальное давление e<sub>x</sub>, Па
              </th>
            </tr>
          </thead>
          <tbody>
            {pts.map((pt, idx) => {
              const isCond = pt.delta_margin < 0;
              return (
                <tr key={idx} className={isCond || pt.isVaporBarrier ? 'font-bold' : ''}>
                  <td className="border border-black p-1 text-center">
                    {idx + 1}
                    {pt.isVaporBarrier ? ' (ПИ)' : pt.isInsulationMidpoint ? ' (сер.)' : ''}
                  </td>
                  <td className="border border-black p-1 text-center">
                    {fmtNum(pt.temp_heating, tempDec)}
                  </td>
                  <td className="border border-black p-1 text-center">
                    {fmtNum(pt.E_sat, 1)}
                  </td>
                  <td className="border border-black p-1 text-center">
                    {fmtNum(pt.e_partial, 2)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="text-xs indent-6 text-justify">{conclusionText}</p>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Панель управления отчетом */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-900 border border-slate-800 p-4 rounded-2xl print:hidden">
        <div>
          <h2 className="text-sm font-bold text-white">
            Расчетно-пояснительная записка (подробные вычисления и таблицы по образцу БНТУ / ГОСТ 2.105-95)
          </h2>
          <p className="text-xs text-slate-400">
            Все формулы (2.1)–(5.7) с числовой подстановкой, послойные расчеты t₁..tₖ и e₁..eₖ (включая пароизоляцию), таблицы 1.1–5.3
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {onExportExcel && (
            <button
              onClick={onExportExcel}
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-emerald-700 hover:bg-emerald-600 text-white transition flex items-center space-x-1.5 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Excel (.xlsx)</span>
              <Lock className="w-3 h-3 opacity-80" />
            </button>
          )}
          {onExportWord && (
            <button
              onClick={onExportWord}
              title={
                isWordLicensed
                  ? 'Оба ключа активны — скачивание Word (.docx) открыто без пароля'
                  : 'Скачивание Word (.docx) доступно по паролю или при активации обоих ключей (Шифр + Подвал)'
              }
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-indigo-600 hover:bg-indigo-500 text-white transition flex items-center space-x-1.5 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Скачать Word (.docx)</span>
              {isWordLicensed ? (
                <CheckCircle2 className="w-3 h-3 text-emerald-300" />
              ) : (
                <Lock className="w-3 h-3 opacity-80" />
              )}
            </button>
          )}
          <button
            onClick={onPrint}
            className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 transition flex items-center space-x-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Печать</span>
          </button>
          <button
            onClick={onExportPdf}
            className="px-3 py-1.5 rounded-lg text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white transition flex items-center space-x-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Скачать PDF</span>
          </button>
        </div>
      </div>

      {/* Академический документ (листы с рамкой ЕСКД и штампом) */}
      <div
        id="academic-report-document"
        className="space-y-6 max-w-4xl mx-auto select-text text-black font-serif text-[13px] leading-relaxed"
        style={{ fontFamily: '"Tinos", "Times New Roman", serif' }}
      >
        {/* ================= ЛИСТ 1: ТИТУЛЬНЫЙ ЛИСТ ================= */}
        <GostSheet testId="report-sheet-title">
          <div className="text-center space-y-1">
            <div className="text-xs uppercase font-bold">
              Министерство образования Республики Беларусь
            </div>
            <div className="text-sm font-bold uppercase">
              Белорусский национальный технический университет
            </div>
            <div className="text-xs">Факультет энергетического строительства</div>
            <div className="text-xs">Кафедра «Теплогазоснабжение и вентиляция»</div>
          </div>

          <div className="text-center py-14 space-y-2">
            <h1 className="text-2xl font-bold uppercase tracking-wider">
              КУРСОВАЯ РАБОТА
            </h1>
            <div className="text-base">
              по дисциплине «Строительная теплофизика»
            </div>
            <div className="text-base font-bold pt-2">
              Теплотехнический расчёт наружных ограждений здания
            </div>
            <div className="text-xs pt-3 text-black">
              Шифр задания: {cipher.rawCipher}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-6 text-xs pt-10">
            <div />
            <div className="space-y-3 text-left">
              <div className="space-y-0.5">
                <div>Выполнил: студент группы {cipher.groupName || '11004224'}</div>
                <div className="font-bold">{cipher.studentName || '________________________'}</div>
              </div>
              <div className="space-y-0.5">
                <div>Проверил: доцент, к. т. н.</div>
                <div className="font-bold">{cipher.reviewerName || 'Крутилин Антон Борисович'}</div>
              </div>
            </div>
          </div>

          <div className="text-center text-xs pt-14">Минск {new Date().getFullYear()}</div>
        </GostSheet>

        {/* ================= ЛИСТ 2: СОДЕРЖАНИЕ И ВВЕДЕНИЕ ================= */}
        <GostSheet pageNum={2} docCode={docCode} testId="report-sheet-toc">
          <div>
            <h2 className="text-base font-bold uppercase text-center mb-4">СОДЕРЖАНИЕ</h2>
            <div className="space-y-1.5 text-xs">
              {[
                ['ВВЕДЕНИЕ', '2'],
                ['1. Выбор расчетных параметров наружного и внутреннего воздуха', '3'],
                [`2. Теплотехнический расчет наружной стены (${wall.construction.id})`, '4'],
                [`3. Теплотехнический расчет ${roofTitleLabel} (${roof.construction.id})`, '6'],
                [`4. Теплотехнический расчет технического подполья (${basement.construction.id})`, '8'],
                [`5. Теплотехнический расчет оконного заполнения (${win.windowDef.id})`, '9'],
                ['ЗАКЛЮЧЕНИЕ', '10'],
                ['СПИСОК ИСПОЛЬЗОВАННЫХ ИСТОЧНИКОВ', '10'],
              ].map(([title, page]) => (
                <div key={title} className="flex items-baseline justify-between border-b border-dotted border-gray-400 pb-0.5">
                  <span className="pr-2 font-medium">{title}</span>
                  <span className="font-mono font-bold pl-2">{page}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-3 pt-4 border-t border-gray-300">
            <h2 className="text-base font-bold uppercase text-center">ВВЕДЕНИЕ</h2>
            <p className="indent-6 text-justify">
              Целью курсовой работы является выполнение комплексного теплотехнического и влажностного расчета наружных ограждающих конструкций здания в соответствии с действующими нормативными документами Республики Беларусь (СП 2.04.04-2026, СП 2.04.01-2020, СН 2.04.02-2020, СТБ 939-2013) и методикой А. С. Шибеко.
            </p>
            <p className="indent-6 text-justify">
              <b>Исходные данные для проектирования:</b> шифр задания — <b>{cipher.rawCipher}</b>. Тип здания — <b>{internalConditions.buildingTypeName}</b> ({cipher.buildingType}); пункт строительства — <b>г. {climate.name} ({climate.id}, {climate.region})</b>; число этажей — <b>{cipher.floorsCount}</b> (высота цоколя h<sub>цок</sub> = {fmtNum(win.h_plinth, 2)} м, расчетная высота здания H = {fmtNum(win.h_plinth, 2)} + {fmtNum(win.floorHeight, 1)}·{cipher.floorsCount} + {fmtNum(win.atticShaftHeight, 1)} = <b>{fmtNum(win.H_building, 2)} м</b>); наружная стена — <b>{wall.construction.id}</b>; {roofTitleLabel} — <b>{roof.construction.id}</b>; техническое подполье — <b>{basement.construction.id}</b>; утеплитель — <b>{wall.insulation.id} ({wall.insulation.name})</b>; оконный блок — <b>{win.windowDef.id} ({win.windowDef.profileSystem})</b>.
            </p>
          </div>

        </GostSheet>

        {/* ================= ЛИСТ 3: РАЗДЕЛ 1 (ТАБЛИЦЫ 1.1 И 1.2 ПО ПРИМЕРУ PDF) ================= */}
        <GostSheet pageNum={3} docCode={docCode} testId="report-sheet-climate">
          <h2 className="text-base font-bold uppercase">
            1. Выбор расчетных параметров наружного и внутреннего воздуха
          </h2>

          <p className="indent-6 text-justify">
            Расчетные параметры наружного воздуха для пункта строительства <b>г. {climate.name}</b> ({climate.id}, ближайшая метеостанция — {climate.nearestStation}) приняты по СП 2.04.04-2026 «Строительная климатология» и приведены в таблице 1.1.
          </p>

          <p className="text-xs">Таблица 1.1 – Расчетные параметры наружного воздуха</p>
          <table className="w-full border-collapse border border-black text-xs bg-white text-black">
            <thead>
              <tr className="font-bold">
                <th className="border border-black p-1.5 text-left">Наименование параметра</th>
                <th className="border border-black p-1.5 text-center w-28">Значение</th>
                <th className="border border-black p-1.5 text-center w-48">Источник (СП 2.04.04-2026)</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="border border-black p-1.5">
                  Температура воздуха наиболее холодных суток обеспеченностью 0,98, t<sub>х.с</sub><sup>0,98</sup>
                </td>
                <td className="border border-black p-1.5 text-center">{fmtNum(climate.t_coldest_day_098, 1)} °C</td>
                <td className="border border-black p-1.5 text-center">табл. 4.1</td>
              </tr>
              <tr>
                <td className="border border-black p-1.5">
                  Температура воздуха наиболее холодных суток обеспеченностью 0,92, t<sub>х.с</sub><sup>0,92</sup>
                </td>
                <td className="border border-black p-1.5 text-center">{fmtNum(climate.t_coldest_day_092, 1)} °C</td>
                <td className="border border-black p-1.5 text-center">табл. 4.1</td>
              </tr>
              <tr>
                <td className="border border-black p-1.5">
                  Температура воздуха наиболее холодной пятидневки обеспеченностью 0,92, t<sub>х.5</sub><sup>0,92</sup>
                </td>
                <td className="border border-black p-1.5 text-center">{fmtNum(climate.t_coldest_5days_092, 1)} °C</td>
                <td className="border border-black p-1.5 text-center">табл. 4.1</td>
              </tr>
              <tr>
                <td className="border border-black p-1.5">
                  Средняя скорость ветра за три наиболее холодных месяца, v<sub>ср</sub>
                </td>
                <td className="border border-black p-1.5 text-center">{fmtNum(climate.wind_speed_winter, 1)} м/с</td>
                <td className="border border-black p-1.5 text-center">табл. 4.5</td>
              </tr>
              <tr>
                <td className="border border-black p-1.5">
                  Средняя температура воздуха отопительного периода, t<sub>н</sub><sup>ср.от</sup>
                </td>
                <td className="border border-black p-1.5 text-center">{fmtNum(climate.t_heating_period, 1)} °C</td>
                <td className="border border-black p-1.5 text-center">табл. 4.2</td>
              </tr>
              <tr>
                <td className="border border-black p-1.5">
                  Средняя относительная влажность воздуха отопительного периода, φ<sub>н.от</sub>
                </td>
                <td className="border border-black p-1.5 text-center">{climate.rh_heating_period} %</td>
                <td className="border border-black p-1.5 text-center">табл. 4.3</td>
              </tr>
            </tbody>
          </table>
          <p className="indent-6 text-justify text-xs">
            Дополнительно: продолжительность отопительного периода z<sub>от</sub> = {climate.duration_heating_period} сут., температура наиболее холодной пятидневки обеспеченностью 0,98 — t<sub>х.5</sub><sup>0,98</sup> = {fmtNum(climate.t_coldest_5days_098, 1)} °C, температура наиболее холодных трёх суток обеспеченностью 0,92 — t<sub>х.тр.с</sub><sup>0,92</sup> = {fmtNum(t_3days_092, 1)} °C (СП 2.04.01-2020, табл. 6.3).
          </p>

          <p className="text-xs pt-2">Таблица 1.2 – Расчетные параметры внутреннего воздуха</p>
          <table className="w-full border-collapse border border-black text-xs bg-white text-black">
            <thead>
              <tr className="font-bold">
                <th className="border border-black p-1.5 text-left">Наименование параметра</th>
                <th className="border border-black p-1.5 text-center w-28">Значение</th>
                <th className="border border-black p-1.5 text-center w-48">Источник (СП 2.04.01-2020)</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="border border-black p-1.5">
                  Расчетная температура внутреннего воздуха, t<sub>в</sub>
                </td>
                <td className="border border-black p-1.5 text-center">+{fmtNum(internalConditions.t_v, 1)} °C</td>
                <td className="border border-black p-1.5 text-center">табл. 5.1</td>
              </tr>
              <tr>
                <td className="border border-black p-1.5">
                  Расчетная относительная влажность внутреннего воздуха, φ<sub>в</sub>
                </td>
                <td className="border border-black p-1.5 text-center">{internalConditions.phi_v} %</td>
                <td className="border border-black p-1.5 text-center">табл. 5.1</td>
              </tr>
              <tr>
                <td className="border border-black p-1.5">
                  Минимально допустимая температура в техническом подполье, t<sub>п</sub>
                </td>
                <td className="border border-black p-1.5 text-center">+{fmtNum(basement.t_p_min, 1)} °C</td>
                <td className="border border-black p-1.5 text-center">п. К.3</td>
              </tr>
              <tr>
                <td className="border border-black p-1.5">
                  Нормируемый температурный перепад для наружных стен, Δt<sub>в</sub><sup>нс</sup>
                </td>
                <td className="border border-black p-1.5 text-center">{fmtNum(wall.delta_t_norm, 1)} °C</td>
                <td className="border border-black p-1.5 text-center">табл. 6.5</td>
              </tr>
              <tr>
                <td className="border border-black p-1.5">
                  Нормируемый температурный перепад для покрытий (чердачных), Δt<sub>в</sub><sup>чп</sup>
                </td>
                <td className="border border-black p-1.5 text-center">{fmtNum(roof.delta_t_norm, 1)} °C</td>
                <td className="border border-black p-1.5 text-center">табл. 6.5</td>
              </tr>
              <tr>
                <td className="border border-black p-1.5">
                  Нормируемый температурный перепад для перекрытий над техподпольем, Δt<sub>в</sub><sup>п</sup>
                </td>
                <td className="border border-black p-1.5 text-center">{fmtNum(basement.delta_t_floor_norm, 1)} °C</td>
                <td className="border border-black p-1.5 text-center">табл. 6.5</td>
              </tr>
            </tbody>
          </table>

          <p className="indent-6 text-justify text-xs">
            Нормативные сопротивления теплопередаче по табл. 5.1 СН 2.04.02-2020: наружные стены — R<sub>т.норм</sub> = {fmtNum(rNormWall, 2)} м²·°С/Вт; покрытия — R<sub>т.норм</sub> = {fmtNum(rNormRoof, 2)} м²·°С/Вт; перекрытия над техподпольем — R<sub>т.норм</sub> = {fmtNum(rNormBasement, 2)} м²·°С/Вт. По таблице 5.1 СП 2.04.01-2020 при t<sub>в</sub> = {internalConditions.t_v} °C и φ<sub>в</sub> = {internalConditions.phi_v} % влажностный режим помещения — {internalConditions.humidityRegimeName.toLowerCase()}. Зона влажности — {internalConditions.zone}. По таблице 5.2 СП 2.04.01-2020 для наружных стен и покрытия приняты условия эксплуатации «{internalConditions.exploitationConditions}», а для перекрытия над техническим подпольем (ПТП) согласно Примечанию к таблице 5.2 — условия эксплуатации «{internalConditions.basementExploitationConditions}» (λ<sub>ут.ПТП</sub> = {fmtTrim(basement.insulationLambda, 4)} Вт/(м·°С)). Давление насыщенного пара при t<sub>в</sub> = {internalConditions.t_v} °C: E<sub>в</sub> = {fmtNum(internalConditions.E_v, 1)} Па; e<sub>в</sub> = ({internalConditions.phi_v}/100)·{fmtNum(internalConditions.E_v, 1)} = {fmtNum(internalConditions.e_v, 2)} Па; t<sub>р</sub> = {fmtNum(internalConditions.dew_point, 2)} °C.
          </p>

        </GostSheet>

        {/* ================= ЛИСТЫ 4–5: РАЗДЕЛ 2 (НАРУЖНАЯ СТЕНА — ПОДРОБНЫЙ РАСЧЕТ) ================= */}
        <GostSheet pageNum={5} docCode={docCode} testId="report-sheet-wall">
          <h2 className="text-base font-bold uppercase">
            2. Теплотехнический расчет наружной стены ({wall.construction.id})
          </h2>

          <h3 className="text-sm font-bold">2.1 Подбор толщины утеплителя наружной стены</h3>
          <p className="indent-6 text-justify text-xs">
            Конструкция наружной стены: <b>{wall.construction.typeName}</b> (схема «{wall.construction.type}», повышающий коэффициент n = <b>{fmtNum(wall.construction.increasingFactor_n, 2)}</b>). Состав слоев от внутренней поверхности к наружной:
          </p>
          <ol className="list-decimal list-inside text-xs space-y-0.5 pl-4">
            {wall.layers.map((l, idx) => (
              <li key={idx} className={l.isVaporBarrier ? 'font-bold' : ''}>
                {l.name} — {l.materialName}, δ<sub>{idx + 1}</sub> ={' '}
                <b>
                  {l.thickness * 1000 < 10
                    ? fmtTrim(l.thickness * 1000, 2)
                    : Math.round(l.thickness * 1000)}{' '}
                  мм
                </b>{' '}
                ({fmtTrim(l.thickness, 4)} м)
                {l.isVaporBarrier && wall.vaporBarrier
                  ? ` — расположение: ${wall.vaporBarrier.placementLabel}, Rп = ${fmtTrim(l.R_p, 3)} м²·ч·Па/мг`
                  : ''}
                ;
              </li>
            ))}
          </ol>

          <ReportFigure
            svg={generateWallDrawingSvg(calc)}
            caption={`Рисунок 2.1 – Конструкция наружной стены ${wall.construction.id} (по рис. 1.1 А. С. Шибеко)`}
            testId="report-drawing-wall"
          />

          <p className="text-xs font-bold pt-1">
            Таблица 2.1 – Теплотехнические характеристики материалов наружной стены (условия эксплуатации {internalConditions.exploitationConditions})
          </p>
          <table className="w-full border-collapse border border-black text-[11px]">
            <thead>
              <tr className="bg-gray-100 font-bold">
                <th className="border border-black p-1 text-left" rowSpan={2}>Наименование материала</th>
                <th className="border border-black p-1 text-center w-20" rowSpan={2}>Плотность ρ, кг/м³</th>
                <th className="border border-black p-1 text-center" colSpan={3}>
                  Расчетные коэффициенты (при условиях эксплуатации {internalConditions.exploitationConditions})
                </th>
              </tr>
              <tr className="bg-gray-100 font-bold">
                <th className="border border-black p-1 text-center">Теплопроводности λ, Вт/(м·°С)</th>
                <th className="border border-black p-1 text-center">Теплоусвоения s, Вт/(м²·°С)</th>
                <th className="border border-black p-1 text-center">Паропроницаемости μ, мг/(м·ч·Па)</th>
              </tr>
            </thead>
            <tbody>
              {wallMaterialsTable.map((l, idx) => (
                <tr key={idx} className={l.isVaporBarrier ? 'bg-gray-50 font-semibold' : ''}>
                  <td className="border border-black p-1">{l.materialName}</td>
                  <td className="border border-black p-1 text-center font-mono">{l.density ?? '—'}</td>
                  <td className="border border-black p-1 text-center font-mono">{fmtTrim(l.lambda, 4)}</td>
                  <td className="border border-black p-1 text-center font-mono">{fmtTrim(l.s, 2)}</td>
                  <td className="border border-black p-1 text-center font-mono">{fmtTrim(l.mu, 6)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <p className="text-xs">Требуемое приведенное сопротивление теплопередаче наружной стены:</p>
          <FormulaRow num="2.1">
            R<sub>т.пр</sub> = R<sub>т.норм</sub> · n = {fmtNum(rNormWall, 2)} · {fmtNum(wall.construction.increasingFactor_n, 2)} = <b>{fmtNum(wall.R_required, 2)} м²·°С/Вт</b>
          </FormulaRow>

          <p className="text-xs">Сопротивление теплопередаче конструкции без утеплителя и расчетная толщина утеплителя:</p>
          <FormulaRow num="2.2">
            R<sub>без.ут</sub> = 1/α<sub>в</sub> + Σ(δ<sub>i</sub>/λ<sub>i</sub>) + 1/α<sub>н</sub> = 1/{fmtTrim(wallAlphaV, 1)} + {wallRNonInsExpr} + 1/{fmtTrim(wallAlphaN, 1)} = <b>{fmtNum(wall.R_without_insulation, 3)} м²·°С/Вт</b>
          </FormulaRow>
          <FormulaRow num="2.3">
            δ<sub>ут</sub> = (R<sub>т.пр</sub> − R<sub>без.ут</sub>) · λ<sub>ут</sub> = ({fmtNum(wall.R_required, 2)} − {fmtNum(wall.R_without_insulation, 3)}) · {fmtTrim(activeWallLambda, 4)} = <b>{fmtNum(wall.delta_insulation_calc, 3)} м</b> → принимаем <b>δ<sub>ут</sub> = {fmtNum(wall.delta_insulation_adopted, 2)} м ({Math.round(wall.delta_insulation_adopted * 1000)} мм)</b>
          </FormulaRow>
          <FormulaRow num="2.3а">
            R<sub>0</sub> = 1/α<sub>в</sub> + Σ(δ<sub>i</sub>/λ<sub>i</sub>) + 1/α<sub>н</sub> = 1/{fmtTrim(wallAlphaV, 1)} + {wallRFactExpr} + 1/{fmtTrim(wallAlphaN, 1)} = <b>{fmtNum(wall.R_total, 2)} м²·°С/Вт</b> {wall.isRCompliant ? '≥' : '<'} {fmtNum(wall.R_required, 2)} м²·°С/Вт
          </FormulaRow>

          <h3 className="text-sm font-bold pt-1">2.2 Проверка температуры внутренней поверхности стены</h3>
          <FormulaRow num="2.4">
            D = Σ(R<sub>i</sub> · s<sub>i</sub>) = {wallDExpr} = <b>{fmtNum(wall.thermalInertia_D, 2)}</b> ({wall.designTempRule} → t<sub>н</sub> = <b>{fmtNum(wall.design_t_out, 1)} °C</b>)
          </FormulaRow>
          <FormulaRow num="2.5">
            Δt<sub>в</sub> = (t<sub>в</sub> − t<sub>н</sub>) / (R<sub>0</sub> · α<sub>в</sub>) = ({fmtTrim(internalConditions.t_v, 1)} − ({fmtTrim(wall.design_t_out, 1)})) / ({fmtNum(wall.R_total, 2)} · {fmtTrim(wallAlphaV, 1)}) = <b>{fmtNum(wall.delta_t_actual, 2)} °C</b> ≤ {fmtNum(wall.delta_t_norm, 1)} °C;   τ<sub>в</sub> = t<sub>в</sub> − Δt<sub>в</sub> = {fmtTrim(internalConditions.t_v, 1)} − {fmtNum(wall.delta_t_actual, 2)} = <b>{fmtNum(wall.tau_v_min, 2)} °C</b> {wall.tau_v_min > wall.dew_point ? '>' : '≤'} t<sub>р</sub> ({fmtNum(wall.dew_point, 2)} °C)
          </FormulaRow>

          <h3 className="text-sm font-bold pt-1">2.3 Проверка влажностного режима наружной стены (метод К. Ф. Фокина)</h3>
          <FormulaRow num="2.6">
            t<sub>x</sub> = t<sub>в</sub> − [(t<sub>в</sub> − t<sub>н.от</sub>) / R<sub>0</sub>] · (1/α<sub>в</sub> + Σδ<sub>i</sub>/λ<sub>i</sub>)
          </FormulaRow>
          <FormulaRow num="2.7">
            e<sub>в</sub> = (φ<sub>в</sub> / 100) · E<sub>в</sub> = ({internalConditions.phi_v} / 100) · {fmtNum(internalConditions.E_v, 1)} = <b>{fmtNum(internalConditions.e_v, 2)} Па</b>;   e<sub>н</sub><sup>ср.от</sup> = ({climate.rh_heating_period} / 100) · {fmtNum(E_n_ot, 1)} = <b>{fmtNum(e_n_ot, 2)} Па</b>
          </FormulaRow>
          <FormulaRow num="2.8">
            e<sub>x</sub> = e<sub>в</sub> − [(e<sub>в</sub> − e<sub>н</sub><sup>ср.от</sup>) / R<sub>п</sub>] · (1/37 + ΣR<sub>п.i</sub>)
          </FormulaRow>

          {showWallDual ? (
            (() => {
              const wallNoVb = wall.vaporBarrier && noVbCalc ? noVbCalc.wall : wall.unprotectedVariant!;
              const wallNoVbR = 'R_total' in wallNoVb ? wallNoVb.R_total : wall.R_total;
              const wallNoVbRp = wallNoVb.total_R_p;
              const wallNoVbLayers = wallNoVb.layers;
              const wallNoVbLines = extractProfileCalcLines(wallNoVb.crossSectionProfile, wallNoVbRp);

              const wallWithVb = wall.vaporBarrier ? wall : (wall.protectedVariant ?? wall);
              const wallWithVbR = 'R_total' in wallWithVb ? wallWithVb.R_total : wall.R_total;
              const wallWithVbRp = wallWithVb.total_R_p;
              const wallWithVbLayers = wallWithVb.layers;
              const wallWithVbLines = extractProfileCalcLines(wallWithVb.crossSectionProfile, wallWithVbRp);
              const vbDesc = wall.vaporBarrier
                ? `${wall.vaporBarrier.name} (δ = ${fmtTrim(wall.vaporBarrier.thicknessMm, 2)} мм, Rп = ${fmtTrim(wall.vaporBarrier.R_p, 3)} м²·ч·Па/мг; ${wall.vaporBarrier.placementLabel})`
                : wall.protectedVariant?.vaporBarrier
                ? `${wall.protectedVariant.vaporBarrier.name} (δ = ${fmtTrim(wall.protectedVariant.vaporBarrier.thicknessMm, 2)} мм, Rп = ${fmtTrim(wall.protectedVariant.vaporBarrier.R_p, 3)} м²·ч·Па/мг)`
                : 'расчётный слой пароизоляции';

              return (
                <div className="space-y-4">
                  {/* ВАРИАНТ 1: БЕЗ ПАРОИЗОЛЯЦИИ */}
                  <div className="space-y-2 border-l-2 border-amber-500 pl-3 py-1">
                    <p className="text-xs font-bold uppercase">
                      2.3.1 Вариант 1 — Расчет БЕЗ пароизоляции (R<sub>0</sub> = {fmtNum(wallNoVbR, 2)} м²·°С/Вт, R<sub>п</sub> = {fmtNum(wallNoVbRp, 2)} м²·ч·Па/мг):
                    </p>
                    <p className="text-xs font-semibold">Температуры t<sub>x</sub> и давления насыщенного пара E<sub>x</sub> (без пароизоляции, t<sub>н.от</sub> = {fmtNum(climate.t_heating_period, 1)} °C):</p>
                    <ul className="list-disc list-inside text-[11px] font-mono space-y-0.5 pl-2">
                      {wallNoVbLines.map((ln) => (
                        <li key={`wt1-${ln.num}`}>
                          t<sub>{ln.num}</sub> ({ln.label}) = {fmtTrim(internalConditions.t_v, 1)} − [({fmtTrim(internalConditions.t_v, 1)} − ({fmtTrim(climate.t_heating_period, 1)}))/{fmtNum(wallNoVbR, 2)}] · ({ln.rExpr}) = <b>{fmtNum(ln.tHeat, tempDec)} °C</b> → E<sub>{ln.num}</sub> = <b>{fmtNum(ln.E_val, 1)} Па</b>
                        </li>
                      ))}
                    </ul>
                    <FormulaRow num="2.9а">
                      R<sub>п</sub><sup>без ПИ</sup> = 1/37 + ΣR<sub>п.i</sub> + 1/77 = 0,027 + {buildRpSumExpr(wallNoVbLayers)} + 0,013 = <b>{fmtNum(wallNoVbRp, 2)} м²·ч·Па/мг</b>
                    </FormulaRow>
                    <p className="text-xs font-semibold">Парциальные давления водяного пара e<sub>x</sub> (без пароизоляции):</p>
                    <ul className="list-disc list-inside text-[11px] font-mono space-y-0.5 pl-2">
                      {wallNoVbLines.map((ln) => (
                        <li key={`we1-${ln.num}`}>
                          e<sub>{ln.num}</sub> = {fmtNum(internalConditions.e_v, 2)} − [({fmtNum(internalConditions.e_v, 2)} − {fmtNum(e_n_ot, 2)}) / {fmtNum(wallNoVbRp, 2)}] · ({ln.rpExpr}) = <b>{fmtNum(ln.e_val, 2)} Па</b> ({ln.e_val < ln.E_val ? '< E' : '≥ E'})
                        </li>
                      ))}
                    </ul>
                    {renderHtmlMoistureTable(
                      'Таблица 2.2а – Показатели тепловлажностного режима наружной стены БЕЗ ПАРОИЗОЛЯЦИИ (Вариант 1)',
                      wallNoVb.crossSectionProfile,
                      false,
                      'наружной стены',
                      'without_vb'
                    )}
                  </div>

                  {/* ВАРИАНТ 2: С ПАРОИЗОЛЯЦИЕЙ */}
                  <div className="space-y-2 border-l-2 border-cyan-600 pl-3 py-1">
                    <p className="text-xs font-bold uppercase">
                      2.3.2 Вариант 2 — Повторный расчет С пароизоляцией: {vbDesc} (R<sub>0</sub> = {fmtNum(wallWithVbR, 2)} м²·°С/Вт, R<sub>п</sub> = {fmtNum(wallWithVbRp, 2)} м²·ч·Па/мг):
                    </p>
                    <p className="text-xs font-semibold">Температуры t<sub>x</sub> и давления насыщенного пара E<sub>x</sub> (с пароизоляцией, t<sub>н.от</sub> = {fmtNum(climate.t_heating_period, 1)} °C):</p>
                    <ul className="list-disc list-inside text-[11px] font-mono space-y-0.5 pl-2">
                      {wallWithVbLines.map((ln) => (
                        <li key={`wt2-${ln.num}`} className={ln.isVb ? 'font-bold bg-gray-100 px-1' : ''}>
                          t<sub>{ln.num}</sub> ({ln.label}) = {fmtTrim(internalConditions.t_v, 1)} − [({fmtTrim(internalConditions.t_v, 1)} − ({fmtTrim(climate.t_heating_period, 1)}))/{fmtNum(wallWithVbR, 2)}] · ({ln.rExpr}) = <b>{fmtNum(ln.tHeat, tempDec)} °C</b> → E<sub>{ln.num}</sub> = <b>{fmtNum(ln.E_val, 1)} Па</b>
                        </li>
                      ))}
                    </ul>
                    <FormulaRow num="2.9б">
                      R<sub>п</sub><sup>с ПИ</sup> = 1/37 + ΣR<sub>п.i</sub> + 1/77 = 0,027 + {buildRpSumExpr(wallWithVbLayers)} + 0,013 = <b>{fmtNum(wallWithVbRp, 2)} м²·ч·Па/мг</b>
                    </FormulaRow>
                    <p className="text-xs font-semibold">Парциальные давления водяного пара e<sub>x</sub> (с пароизоляцией):</p>
                    <ul className="list-disc list-inside text-[11px] font-mono space-y-0.5 pl-2">
                      {wallWithVbLines.map((ln) => (
                        <li key={`we2-${ln.num}`} className={ln.isVb ? 'font-bold bg-gray-100 px-1' : ''}>
                          e<sub>{ln.num}</sub> = {fmtNum(internalConditions.e_v, 2)} − [({fmtNum(internalConditions.e_v, 2)} − {fmtNum(e_n_ot, 2)}) / {fmtNum(wallWithVbRp, 2)}] · ({ln.rpExpr}) = <b>{fmtNum(ln.e_val, 2)} Па</b> ({ln.e_val < ln.E_val ? '< E' : '≥ E'})
                        </li>
                      ))}
                    </ul>
                    {renderHtmlMoistureTable(
                      'Таблица 2.2б – Показатели тепловлажностного режима наружной стены С ПАРОИЗОЛЯЦИЕЙ (Вариант 2)',
                      wallWithVb.crossSectionProfile,
                      true,
                      'наружной стены',
                      'with_vb'
                    )}
                  </div>
                </div>
              );
            })()
          ) : (
            <>
              <p className="text-xs font-semibold">2.3.1 Определение температур по сечениям стены за отопительный период (t<sub>н.от</sub> = {fmtNum(climate.t_heating_period, 1)} °C):</p>
              <ul className="list-disc list-inside text-[11px] font-mono space-y-0.5 pl-2">
                {wallSectionLines.map((ln) => (
                  <li key={`wt-${ln.num}`} className={ln.isVb ? 'font-bold bg-gray-100 px-1' : ''}>
                    t<sub>{ln.num}</sub> ({ln.label}) = {fmtTrim(internalConditions.t_v, 1)} − [({fmtTrim(internalConditions.t_v, 1)} − ({fmtTrim(climate.t_heating_period, 1)}))/{fmtNum(wall.R_total, 2)}] · ({ln.rExpr}) = <b>{fmtNum(ln.tHeat, tempDec)} °C</b> → E<sub>{ln.num}</sub> = <b>{fmtNum(ln.E_val, 1)} Па</b>
                  </li>
                ))}
              </ul>
              <FormulaRow num="2.9">
                R<sub>п</sub> = 1/37 + ΣR<sub>п.i</sub> + 1/77 = 0,027 + {wallRpExpr} + 0,013 = <b>{fmtNum(wall.total_R_p, 2)} м²·ч·Па/мг</b>
              </FormulaRow>
              <p className="text-xs font-semibold pt-1">2.3.2 Определение парциальных давлений водяного пара e<sub>x</sub> по сечениям стены:</p>
              <ul className="list-disc list-inside text-[11px] font-mono space-y-0.5 pl-2">
                {wallSectionLines.map((ln) => (
                  <li key={`we-${ln.num}`} className={ln.isVb ? 'font-bold bg-gray-100 px-1' : ''}>
                    e<sub>{ln.num}</sub> = {fmtNum(internalConditions.e_v, 2)} − [({fmtNum(internalConditions.e_v, 2)} − {fmtNum(e_n_ot, 2)}) / {fmtNum(wall.total_R_p, 2)}] · ({ln.rpExpr}) = <b>{fmtNum(ln.e_val, 2)} Па</b> ({ln.e_val < ln.E_val ? '< E' : '≥ E'})
                  </li>
                ))}
              </ul>
              {renderHtmlMoistureTable(
                'Таблица 2.2 – Показатели тепловлажностного режима наружной стены',
                wall.crossSectionProfile,
                !wall.condensationRisk,
                'наружной стены',
                'single'
              )}
            </>
          )}

          {showWallDual && noVbCalc ? (
            <div className="space-y-4">
              <ReportFigure
                svg={generateMoistureRegimeGraphSvg(noVbCalc, 'wall', 'БЕЗ пароизоляции')}
                caption={`Рисунок 2.2а – График распределения температур t, давлений насыщенного E и водяного пара e по сечению наружной стены ${wall.construction.id} БЕЗ пароизоляции (Вариант 1${noVbCalc.wall.condensationRisk ? ', с зоной конденсации' : ''})`}
                testId="report-drawing-wall-graph-no-vb"
              />
              <ReportFigure
                svg={generateMoistureRegimeGraphSvg(calc, 'wall', 'С пароизоляцией')}
                caption={`Рисунок 2.2б – График распределения температур t, давлений насыщенного E и водяного пара e по сечению наружной стены ${wall.construction.id} С пароизоляцией (Вариант 2${!wall.condensationRisk ? ', без конденсации' : ''})`}
                testId="report-drawing-wall-graph"
              />
            </div>
          ) : (
            <ReportFigure
              svg={generateMoistureRegimeGraphSvg(calc, 'wall')}
              caption={`Рисунок 2.2 – График распределения температур t, давлений насыщенного E и водяного пара e по сечению наружной стены ${wall.construction.id}`}
              testId="report-drawing-wall-graph"
            />
          )}
        </GostSheet>

        {/* ================= ЛИСТЫ 6–7: РАЗДЕЛ 3 (ПОКРЫТИЕ / ЧЕРДАЧНОЕ ПЕРЕКРЫТИЕ — СЕЧЕНИЕ ПО ПУСТОТЕ) ================= */}
        <GostSheet pageNum={7} docCode={docCode} testId="report-sheet-roof">
          <h2 className="text-base font-bold uppercase">
            3. Теплотехнический расчет {roofTitleLabel} ({roof.construction.id})
          </h2>

          <h3 className="text-sm font-bold">3.1 Подбор толщины утеплителя и расчет многопустотной плиты</h3>
          <p className="indent-6 text-justify text-xs">
            Конструкция: <b>{roof.construction.name}</b> (схема «{roof.construction.type}», повышающий коэффициент n = <b>{fmtNum(roof.construction.increasingFactor_n, 2)}</b>). Несущая основа — многопустотная железобетонная плита высотой h = {roof.hollowCore.height} мм с круглыми пустотами d = {roof.hollowCore.voidDiameter} мм и шагом b = {roof.hollowCore.spacing} мм.
            {roof.vaporBarrier
              ? ` Предусмотрен слой пароизоляции: ${roof.vaporBarrier.name} (δ = ${roof.vaporBarrier.thicknessMm} мм, Rп = ${fmtTrim(roof.vaporBarrier.R_p, 3)} м²·ч·Па/мг; расположение: ${roof.vaporBarrier.placementLabel}).`
              : ''}
          </p>

          <ReportFigure
            svg={generateRoofDrawingSvg(calc)}
            caption={`Рисунок 3.1 – Конструкция ${roofTitleLabel} ${roof.construction.id} с многопустотной ж/б плитой (по рис. 1.2 А. С. Шибеко)`}
            testId="report-drawing-roof"
          />

          <p className="text-xs font-bold">
            Таблица 3.1 – Теплотехнические характеристики материалов {roofTitleLabel} (условия эксплуатации {internalConditions.exploitationConditions})
          </p>
          <table className="w-full border-collapse border border-black text-[11px]">
            <thead>
              <tr className="bg-gray-100 font-bold">
                <th className="border border-black p-1 text-left" rowSpan={2}>Наименование материала</th>
                <th className="border border-black p-1 text-center w-20" rowSpan={2}>Плотность ρ, кг/м³</th>
                <th className="border border-black p-1 text-center" colSpan={3}>
                  Расчетные коэффициенты (при условиях эксплуатации {internalConditions.exploitationConditions})
                </th>
              </tr>
              <tr className="bg-gray-100 font-bold">
                <th className="border border-black p-1 text-center">Теплопроводности λ, Вт/(м·°С)</th>
                <th className="border border-black p-1 text-center">Теплоусвоения s, Вт/(м²·°С)</th>
                <th className="border border-black p-1 text-center">Паропроницаемости μ, мг/(м·ч·Па)</th>
              </tr>
            </thead>
            <tbody>
              {roofMaterialsTable.map((l, idx) => (
                <tr key={idx} className={l.isVaporBarrier ? 'bg-gray-50 font-semibold' : ''}>
                  <td className="border border-black p-1">{l.materialName}</td>
                  <td className="border border-black p-1 text-center font-mono">{l.density ?? '—'}</td>
                  <td className="border border-black p-1 text-center font-mono">{fmtTrim(l.lambda, 4)}</td>
                  <td className="border border-black p-1 text-center font-mono">{fmtTrim(l.s, 2)}</td>
                  <td className="border border-black p-1 text-center font-mono">{fmtTrim(l.mu, 6)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <p className="indent-6 text-justify text-xs pt-1">
            Для определения приведенного термического сопротивления многопустотной железобетонной плиты круглые пустоты диаметром d = {roof.hollowCore.voidDiameter} мм приводятся к равновеликому по площади квадратному сечению со стороной a (рисунок 3.2).
          </p>

          <ReportFigure
            svg={generateHollowCoreConversionDrawingSvg(calc)}
            caption="Рисунок 3.2 – Характерное (а) и расчетное (б) сечение многопустотной плиты"
            testId="report-drawing-hollow-core-conversion"
          />

          <FormulaRow num="3.1">
            a = √(π · d² / 4) = √(3,1416 · {fmtTrim(roof.hollowCore.voidDiameter / 1000, 3)}² / 4) = <b>{fmtNum(roof.hollowCore.a_eq, 4)} м</b>; b₁ = {fmtTrim(roof.hollowCore.spacing / 1000, 3)} − {fmtNum(roof.hollowCore.a_eq, 4)} = <b>{fmtNum(roof.hollowCore.b_rib, 4)} м</b>; δ<sub>п</sub> = ({fmtTrim(roof.hollowCore.height / 1000, 3)} − {fmtNum(roof.hollowCore.a_eq, 4)}) / 2 = <b>{fmtNum(roof.hollowCore.delta_flange_eq, 4)} м</b>
          </FormulaRow>
          <FormulaRow num="3.2">
            R₁ = h / λ<sub>б</sub> = {fmtTrim(roof.hollowCore.height / 1000, 3)} / {fmtNum(concreteLambda, 2)} = <b>{fmtNum(roof.hollowCore.R_1_rib, 4)} м²·°С/Вт</b>
          </FormulaRow>
          <FormulaRow num="3.3">
            R₂ = 2 · δ<sub>п</sub> / λ<sub>б</sub> + R<sub>звп</sub> = 2 · {fmtNum(roof.hollowCore.delta_flange_eq, 4)} / {fmtNum(concreteLambda, 2)} + 0,15 = <b>{fmtNum(roof.hollowCore.R_2_void, 4)} м²·°С/Вт</b>
          </FormulaRow>
          <FormulaRow num="3.4">
            R<sub>пл</sub> = (b₁ + a) / (b₁/R₁ + a/R₂) = ({fmtNum(roof.hollowCore.b_rib, 4)} + {fmtNum(roof.hollowCore.a_eq, 4)}) / ({fmtNum(roof.hollowCore.b_rib, 4)}/{fmtNum(roof.hollowCore.R_1_rib, 4)} + {fmtNum(roof.hollowCore.a_eq, 4)}/{fmtNum(roof.hollowCore.R_2_void, 4)}) = <b>{fmtNum(roof.hollowCore.R_slab, 3)} м²·°С/Вт</b>
          </FormulaRow>
          <FormulaRow num="3.5">
            R<sub>т.пр</sub> = R<sub>т.норм</sub> · n = {fmtNum(rNormRoof, 2)} · {fmtNum(roof.construction.increasingFactor_n, 2)} = <b>{fmtNum(roof.R_required, 2)} м²·°С/Вт</b>
          </FormulaRow>
          <FormulaRow num="3.6">
            R<sub>без.ут</sub> = 1/{fmtTrim(roofAlphaV, 1)} + {fmtNum(roof.hollowCore.R_slab, 3)}{roofNonInsNonSlab.length > 0 ? ' + ' + roofNonInsNonSlab.map((l) => `${fmtTrim(l.thickness, 4)}/${fmtTrim(l.lambda, 4)}`).join(' + ') : ''} + 1/{fmtTrim(roofAlphaN, 1)} = <b>{fmtNum(roof.R_without_insulation, 3)} м²·°С/Вт</b>;   δ<sub>ут</sub> = (R<sub>т.пр</sub> − R<sub>без.ут</sub>) · λ<sub>ут</sub> = ({fmtNum(roof.R_required, 2)} − {fmtNum(roof.R_without_insulation, 3)}) · {fmtTrim(activeRoofLambda, 4)} = <b>{fmtNum(roof.delta_insulation_calc, 3)} м</b> → принимаем <b>δ<sub>ут</sub> = {fmtNum(roof.delta_insulation_adopted, 2)} м ({Math.round(roof.delta_insulation_adopted * 1000)} мм)</b>
          </FormulaRow>
          <FormulaRow num="3.6а">
            R<sub>0</sub><sup>ф</sup> (по пустоте, R<sub>в.п</sub> = 0,15 м²·°С/Вт по табл. Д.1 СП 2.04.01-2020) = 1/{fmtTrim(roofAlphaV, 1)} + {roofR0fVoidExpr} + 1/{fmtTrim(roofAlphaN, 1)} = <b>{fmtNum(roofVoidR, 2)} м²·°С/Вт</b> {roofVoidR >= roof.R_required ? '≥' : '<'} {fmtNum(roof.R_required, 2)}
          </FormulaRow>

          <h3 className="text-sm font-bold pt-1">3.2 Проверка температуры внутренней поверхности потолка (сечение по пустоте)</h3>
          <FormulaRow num="3.7">
            D = Σ(R<sub>i</sub> · s<sub>i</sub>) = {roofDExpr} → D<sub>пуст</sub> = <b>{fmtNum(roof.thermalInertia_D, 2)}</b> ({roof.designTempRule} → t<sub>н</sub> = <b>{fmtNum(roof.design_t_out, 1)} °C</b>)
          </FormulaRow>
          <FormulaRow num="3.8">
            Δt<sub>в</sub> = (t<sub>в</sub> − t<sub>н</sub>) / (R<sub>0</sub><sup>ф</sup> · α<sub>в</sub>) = ({fmtTrim(internalConditions.t_v, 1)} − ({fmtTrim(roof.design_t_out, 1)})) / ({fmtNum(roofVoidR, 2)} · {fmtTrim(roofAlphaV, 1)}) = <b>{fmtNum(roof.delta_t_actual, 2)} °C</b> ≤ {fmtNum(roof.delta_t_norm, 1)} °C;   τ<sub>в</sub> = t<sub>в</sub> − Δt<sub>в</sub> = {fmtTrim(internalConditions.t_v, 1)} − {fmtNum(roof.delta_t_actual, 2)} = <b>{fmtNum(roof.voidSection.tau_v_steady, 2)} °C</b> {roof.tau_v_min > internalConditions.dew_point ? '>' : '≤'} t<sub>р</sub> ({fmtNum(internalConditions.dew_point, 2)} °C)
          </FormulaRow>

          <h3 className="text-sm font-bold pt-1">3.3 Проверка влажностного режима {roofTitleLabel} (сечение по пустоте)</h3>
          <FormulaRow num="3.9">
            t<sub>x</sub> = t<sub>в</sub> − [(t<sub>в</sub> − t<sub>н.от</sub>) / R<sub>0</sub><sup>ф</sup>] · (1/α<sub>в</sub> + ΣR<sub>i</sub>);   e<sub>x</sub> = e<sub>в</sub> − [(e<sub>в</sub> − e<sub>н</sub><sup>ср.от</sup>) / R<sub>п</sub>] · (1/37 + ΣR<sub>п.i</sub>)
          </FormulaRow>

          {showRoofDual ? (
            (() => {
              const roofNoVbSec =
                roof.vaporBarrier && noVbCalc ? noVbCalc.roof.voidSection : roof.unprotectedVoidSection!;
              const roofNoVbR = roofNoVbSec.R_total_section;
              const roofNoVbRp =
                roof.vaporBarrier && noVbCalc
                  ? noVbCalc.roof.total_R_p
                  : roof.unprotectedVoidSection!.total_Rp ?? roof.total_R_p;
              const roofNoVbLayers =
                roof.vaporBarrier && noVbCalc
                  ? noVbCalc.roof.layers
                  : roof.layers.filter((l) => !l.isVaporBarrier);
              const roofNoVbLines = extractProfileCalcLines(roofNoVbSec.crossSectionProfile, roofNoVbRp);

              const roofWithVbSec = roof.vaporBarrier ? roof.voidSection : (roof.protectedVoidSection ?? roof.voidSection);
              const roofWithVbR = roofWithVbSec.R_total_section;
              const roofWithVbRp = roof.vaporBarrier
                ? roof.total_R_p
                : roof.protectedVoidSection?.total_Rp ?? roof.total_R_p;
              const roofWithVbLines = extractProfileCalcLines(roofWithVbSec.crossSectionProfile, roofWithVbRp);
              const roofVbDesc = roof.vaporBarrier
                ? `${roof.vaporBarrier.name} (δ = ${fmtTrim(roof.vaporBarrier.thicknessMm, 2)} мм, Rп = ${fmtTrim(roof.vaporBarrier.R_p, 3)} м²·ч·Па/мг; ${roof.vaporBarrier.placementLabel})`
                : 'расчётный слой пароизоляции';

              return (
                <div className="space-y-4">
                  {/* ВАРИАНТ 1: БЕЗ ПАРОИЗОЛЯЦИИ */}
                  <div className="space-y-2 border-l-2 border-amber-500 pl-3 py-1">
                    <p className="text-xs font-bold uppercase">
                      3.3.1 Вариант 1 — Расчет БЕЗ пароизоляции (сечение по пустоте, R<sub>0</sub><sup>ф</sup> = {fmtNum(roofNoVbR, 2)} м²·°С/Вт, R<sub>п</sub> = {fmtNum(roofNoVbRp, 2)} м²·ч·Па/мг):
                    </p>
                    <p className="text-xs font-semibold">Температуры t<sub>x</sub> и давления насыщенного пара E<sub>x</sub> (без пароизоляции):</p>
                    <ul className="list-disc list-inside text-[11px] font-mono space-y-0.5 pl-2">
                      {roofNoVbLines.map((ln) => (
                        <li key={`rt1-${ln.num}`}>
                          t<sub>{ln.num}</sub> ({ln.label}) = {fmtTrim(internalConditions.t_v, 1)} − [({fmtTrim(internalConditions.t_v, 1)} − ({fmtTrim(climate.t_heating_period, 1)}))/{fmtNum(roofNoVbR, 2)}] · ({ln.rExpr}) = <b>{fmtNum(ln.tHeat, tempDec)} °C</b> → E<sub>{ln.num}</sub> = <b>{fmtNum(ln.E_val, 1)} Па</b>
                        </li>
                      ))}
                    </ul>
                    <FormulaRow num="3.10а">
                      R<sub>п</sub><sup>без ПИ</sup> = 1/37 + {buildRpSumExpr(roofNoVbLayers, roof.hollowCore)} + 1/77 = <b>{fmtNum(roofNoVbRp, 2)} м²·ч·Па/мг</b>
                    </FormulaRow>
                    <p className="text-xs font-semibold">Парциальные давления водяного пара e<sub>x</sub> (без пароизоляции):</p>
                    <ul className="list-disc list-inside text-[11px] font-mono space-y-0.5 pl-2">
                      {roofNoVbLines.map((ln) => (
                        <li key={`re1-${ln.num}`}>
                          e<sub>{ln.num}</sub> = {fmtNum(internalConditions.e_v, 2)} − [({fmtNum(internalConditions.e_v, 2)} − {fmtNum(e_n_ot, 2)}) / {fmtNum(roofNoVbRp, 2)}] · ({ln.rpExpr}) = <b>{fmtNum(ln.e_val, 2)} Па</b> ({ln.e_val < ln.E_val ? '< E' : '≥ E'})
                        </li>
                      ))}
                    </ul>
                    {renderHtmlMoistureTable(
                      `Таблица 3.2а – Показатели тепловлажностного режима ${roofTitleLabel} БЕЗ ПАРОИЗОЛЯЦИИ (Вариант 1, сечение по пустоте)`,
                      roofNoVbSec.crossSectionProfile,
                      false,
                      roofTitleLabel,
                      'without_vb'
                    )}
                  </div>

                  {/* ВАРИАНТ 2: С ПАРОИЗОЛЯЦИЕЙ */}
                  <div className="space-y-2 border-l-2 border-cyan-600 pl-3 py-1">
                    <p className="text-xs font-bold uppercase">
                      3.3.2 Вариант 2 — Повторный расчет С пароизоляцией: {roofVbDesc} (R<sub>0</sub><sup>ф</sup> = {fmtNum(roofWithVbR, 2)} м²·°С/Вт, R<sub>п</sub> = {fmtNum(roofWithVbRp, 2)} м²·ч·Па/мг):
                    </p>
                    <p className="text-xs font-semibold">Температуры t<sub>x</sub> и давления насыщенного пара E<sub>x</sub> (с пароизоляцией):</p>
                    <ul className="list-disc list-inside text-[11px] font-mono space-y-0.5 pl-2">
                      {roofWithVbLines.map((ln) => (
                        <li key={`rt2-${ln.num}`} className={ln.isVb ? 'font-bold bg-gray-100 px-1' : ''}>
                          t<sub>{ln.num}</sub> ({ln.label}) = {fmtTrim(internalConditions.t_v, 1)} − [({fmtTrim(internalConditions.t_v, 1)} − ({fmtTrim(climate.t_heating_period, 1)}))/{fmtNum(roofWithVbR, 2)}] · ({ln.rExpr}) = <b>{fmtNum(ln.tHeat, tempDec)} °C</b> → E<sub>{ln.num}</sub> = <b>{fmtNum(ln.E_val, 1)} Па</b>
                        </li>
                      ))}
                    </ul>
                    <FormulaRow num="3.10б">
                      R<sub>п</sub><sup>с ПИ</sup> = 1/37 + {roofRpExpr} + 1/77 = <b>{fmtNum(roofWithVbRp, 2)} м²·ч·Па/мг</b> ({roof.hollowCore.airGapMuMode === 'mu_1' ? 'μвозд = 1 мг/(м·ч·Па)' : 'Rп.возд = 0 по СП 2.04.01-2020 п. 10.5'})
                    </FormulaRow>
                    <p className="text-xs font-semibold">Парциальные давления водяного пара e<sub>x</sub> (с пароизоляцией):</p>
                    <ul className="list-disc list-inside text-[11px] font-mono space-y-0.5 pl-2">
                      {roofWithVbLines.map((ln) => (
                        <li key={`re2-${ln.num}`} className={ln.isVb ? 'font-bold bg-gray-100 px-1' : ''}>
                          e<sub>{ln.num}</sub> = {fmtNum(internalConditions.e_v, 2)} − [({fmtNum(internalConditions.e_v, 2)} − {fmtNum(e_n_ot, 2)}) / {fmtNum(roofWithVbRp, 2)}] · ({ln.rpExpr}) = <b>{fmtNum(ln.e_val, 2)} Па</b> ({ln.e_val < ln.E_val ? '< E' : '≥ E'})
                        </li>
                      ))}
                    </ul>
                    {renderHtmlMoistureTable(
                      `Таблица 3.2б – Показатели тепловлажностного режима ${roofTitleLabel} С ПАРОИЗОЛЯЦИЕЙ (Вариант 2, сечение по пустоте)`,
                      roofWithVbSec.crossSectionProfile,
                      true,
                      roofTitleLabel,
                      'with_vb'
                    )}
                  </div>
                </div>
              );
            })()
          ) : (
            <>
              <ul className="list-disc list-inside text-[11px] font-mono space-y-0.5 pl-2">
                {roofVoidCalcLines.map((ln) => (
                  <li key={`rt-${ln.num}`} className={ln.isVb ? 'font-bold bg-gray-100 px-1' : ''}>
                    t<sub>{ln.num}</sub> ({ln.label}) = {fmtTrim(internalConditions.t_v, 1)} − [({fmtTrim(internalConditions.t_v, 1)} − ({fmtTrim(climate.t_heating_period, 1)}))/{fmtNum(roofVoidR, 2)}] · ({ln.rExpr}) = <b>{fmtNum(ln.tHeat, tempDec)} °C</b> → E<sub>{ln.num}</sub> = <b>{fmtNum(ln.E_val, 1)} Па</b>
                  </li>
                ))}
              </ul>
              <FormulaRow num="3.10">
                R<sub>п</sub> = 1/37 + {roofRpExpr} + 1/77 = <b>{fmtNum(roof.total_R_p, 2)} м²·ч·Па/мг</b> ({roof.hollowCore.airGapMuMode === 'mu_1' ? 'μвозд = 1 мг/(м·ч·Па), Rп.возд = δвозд/1' : 'Rп.возд = 0 по СП 2.04.01-2020 п. 10.5'})
              </FormulaRow>
              <FormulaRow num="3.11">
                e<sub>x</sub> = e<sub>в</sub> − [(e<sub>в</sub> − e<sub>н</sub><sup>ср.от</sup>) / R<sub>п</sub>] · (1/37 + ΣR<sub>п.i</sub>)
              </FormulaRow>
              <ul className="list-disc list-inside text-[11px] font-mono space-y-0.5 pl-2">
                {roofVoidCalcLines.map((ln) => (
                  <li key={`re-${ln.num}`} className={ln.isVb ? 'font-bold bg-gray-100 px-1' : ''}>
                    e<sub>{ln.num}</sub> = {fmtNum(internalConditions.e_v, 2)} − [({fmtNum(internalConditions.e_v, 2)} − {fmtNum(e_n_ot, 2)}) / {fmtNum(roof.total_R_p, 2)}] · ({ln.rpExpr}) = <b>{fmtNum(ln.e_val, 2)} Па</b> ({ln.e_val < ln.E_val ? '< E' : '≥ E'})
                  </li>
                ))}
              </ul>
              {renderHtmlMoistureTable(
                `Таблица 3.2 – Показатели тепловлажностного режима ${roofTitleLabel} (сечение по пустоте)`,
                roofVoidProfile,
                !roof.voidSection.condensationRisk,
                roofTitleLabel,
                'single'
              )}
            </>
          )}

          {showRoofDual && noVbCalc ? (
            <div className="space-y-4">
              <ReportFigure
                svg={generateMoistureRegimeGraphSvg(noVbCalc, 'roof', 'БЕЗ пароизоляции')}
                caption={`Рисунок 3.3а – График распределения температур t, давлений насыщенного E и водяного пара e по сечению ${roofTitleLabel} ${roof.construction.id} БЕЗ пароизоляции (Вариант 1${noVbCalc.roof.moistureCondensationRisk ? ', с зоной конденсации' : ''})`}
                testId="report-drawing-roof-graph-no-vb"
              />
              <ReportFigure
                svg={generateMoistureRegimeGraphSvg(calc, 'roof', 'С пароизоляцией')}
                caption={`Рисунок 3.3б – График распределения температур t, давлений насыщенного E и водяного пара e по сечению ${roofTitleLabel} ${roof.construction.id} С пароизоляцией (Вариант 2${!roof.moistureCondensationRisk ? ', без конденсации' : ''})`}
                testId="report-drawing-roof-graph"
              />
            </div>
          ) : (
            <ReportFigure
              svg={generateMoistureRegimeGraphSvg(calc, 'roof')}
              caption={`Рисунок 3.3 – График распределения температур t, давлений насыщенного E и водяного пара e по сечению ${roofTitleLabel} ${roof.construction.id} (сечение по пустоте)`}
              testId="report-drawing-roof-graph"
            />
          )}
        </GostSheet>

        {/* ================= ЛИСТ 8: РАЗДЕЛ 4 (ТЕХНИЧЕСКОЕ ПОДПОЛЬЕ) ================= */}
        {(() => {
          const tb = basement.thermalBalance;
          const activeWallNames: string[] = [];
          if (tb.activeWalls.top) activeWallNames.push(`верхняя L=${fmtNum(tb.longSide, 1)} м`);
          if (tb.activeWalls.bottom) activeWallNames.push(`нижняя L=${fmtNum(tb.longSide, 1)} м`);
          if (tb.activeWalls.left) activeWallNames.push(`левая B=${fmtNum(tb.shortSide, 2)} м`);
          if (tb.activeWalls.right) activeWallNames.push(`правая B=${fmtNum(tb.shortSide, 2)} м`);
          const activeWallsList = tb.walls.filter((w) => w.active);
          const plinthAreaExpr = activeWallsList
            .map((w) => `${fmtNum(w.h_avg, 2)}·${fmtNum(w.length, 2)}`)
            .join(' + ');
          const activePerimExpr = activeWallsList.map((w) => fmtNum(w.length, 2)).join(' + ');
          const zonesSumFExpr = tb.zones.map((z) => fmtNum(z.area_total, 2)).join(' + ');
          const zonesSumFOverRExpr = tb.zones
            .map((z) => `${fmtNum(z.area_total, 2)}/${fmtTrim(z.R_zone, 1)}`)
            .join(' + ');

          return (
            <GostSheet
              pageNum={8}
              docCode={docCode}
              testId="report-basement-section"
              balanceMode={tb.balanceMode}
            >
              <h2 className="text-base font-bold uppercase">
                4. Теплотехнический расчет технического подполья ({basement.construction.id})
              </h2>

              <p className="indent-6 text-justify text-xs">
                Конструкция перекрытия над техническим подпольем: <b>{basement.construction.name}</b>. Согласно Примечанию к таблице 5.2 СП 2.04.01-2020 для перекрытия над техническим подпольем приняты <b>условия эксплуатации «{internalConditions.basementExploitationConditions}»</b> (λ<sub>ут</sub> = {fmtTrim(basement.insulationLambda, 4)} Вт/(м·°С), α<sub>в.п</sub> = {fmtTrim(basement.alpha_v, 1)} Вт/(м²·°С), со стороны подполья принят <b>α<sub>п</sub> = {fmtTrim(basement.alpha_n, 1)} Вт/(м²·°С)</b> — {basement.alpha_n_label}, так как нижняя грань ПТП граничит не с улицей α<sub>н</sub> = 23, а с воздухом техподполья). Тепловой баланс технического подполья выполнен по <b>СП 2.04.01-2020 (Приложение К.1 — приведенный прямоугольник плана L × B, 4 зоны пола по грунту, наружные стены цоколя с α<sub>в.цок</sub> = {fmtTrim(basement.alpha_v_plinth, 1)} / α<sub>н.цок</sub> = {fmtTrim(basement.alpha_n_plinth, 1)} и цилиндрические инженерные сети СО, ГВС, ТС)</b>.
                {basement.vaporBarrier
                  ? ` В конструкции ПТП предусмотрен слой пароизоляции: ${basement.vaporBarrier.name} (δ = ${fmtTrim(basement.vaporBarrier.thicknessMm, 2)} мм, Rп = ${fmtTrim(basement.vaporBarrier.R_p, 3)} м²·ч·Па/мг; расположение: ${basement.vaporBarrier.placementLabel}).`
                  : ''}
              </p>

              <ReportFigure
                svg={generateBasementSlabDrawingSvg(calc)}
                caption={`Рисунок 4.1 – Конструкция перекрытия над техническим подпольем ${basement.construction.id}`}
                testId="report-drawing-basement-slab"
              />

              <p className="text-xs pt-1">
                Таблица 4.1 – Теплотехнические характеристики материалов перекрытия над техподпольем (условия эксплуатации {internalConditions.basementExploitationConditions})
              </p>
              <table className="w-full border-collapse border border-black text-[11px] bg-white text-black">
                <thead>
                  <tr className="font-bold">
                    <th className="border border-black p-1 text-left" rowSpan={2}>Наименование материала</th>
                    <th className="border border-black p-1 text-center w-20" rowSpan={2}>Плотность ρ, кг/м³</th>
                    <th className="border border-black p-1 text-center" colSpan={3}>
                      Расчетные коэффициенты (при условиях эксплуатации {internalConditions.basementExploitationConditions})
                    </th>
                  </tr>
                  <tr className="font-bold">
                    <th className="border border-black p-1 text-center">Теплопроводности λ, Вт/(м·°С)</th>
                    <th className="border border-black p-1 text-center">Теплоусвоения s, Вт/(м²·°С)</th>
                    <th className="border border-black p-1 text-center">Паропроницаемости μ, мг/(м·ч·Па)</th>
                  </tr>
                </thead>
                <tbody>
                  {basementMaterialsTable.map((l, idx) => (
                    <tr key={idx} className={l.isVaporBarrier ? 'font-bold' : ''}>
                      <td className="border border-black p-1">{l.materialName}</td>
                      <td className="border border-black p-1 text-center">{l.density ?? '—'}</td>
                      <td className="border border-black p-1 text-center">{fmtTrim(l.lambda, 4)}</td>
                      <td className="border border-black p-1 text-center">{fmtTrim(l.s, 2)}</td>
                      <td className="border border-black p-1 text-center">{fmtTrim(l.mu, 6)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <ReportFigure
                svg={generateBasementPlanZonesSvg(calc)}
                caption="Рисунок 4.2 – Приведенный план подвала L × B, отметки цоколя и 4 зоны пола по грунту (СП 2.04.01-2020, Прил. К.1)"
                testId="report-drawing-basement-plan"
              />

              <h3 className="text-sm font-bold">
                4.1 Геометрические характеристики подвала, зон пола по грунту и теплотехнический расчет перекрытия
              </h3>

              <p className="indent-6 text-justify text-xs">
                Учитываемые наружные несущие стены (исключая смежные): {activeWallNames.join(', ') || 'нет'}. Отметки цоколя по углам: h₁ = {fmtNum(tb.cornerHeights.tl, 2)} м, h₂ = {fmtNum(tb.cornerHeights.tr, 2)} м, h₃ = {fmtNum(tb.cornerHeights.br, 2)} м, h₄ = {fmtNum(tb.cornerHeights.bl, 2)} м. Начало 1-й зоны по стене принято как <b>{tb.zone1WallHeightLabel}</b> (h<sub>1.ст</sub> = {fmtNum(tb.zone1WallHeight, 2)} м → ширина 1-й зоны по полу w₁ = 2,0 − {fmtNum(tb.zone1WallHeight, 2)} = <b>{fmtNum(tb.zones[0]?.floorStripWidth ?? 0, 2)} м</b>).
              </p>
              <FormulaRow num="4.1">
                {tb.dimensionInputMode === 'two_sides' ? (
                  <>
                    F<sub>пер</sub> = L · B = {fmtNum(tb.longSide, 1)} · {fmtNum(tb.shortSide, 2)} = <b>{fmtNum(tb.floorArea, 1)} м²</b>
                  </>
                ) : (
                  <>
                    B = F<sub>пер</sub> / L = {fmtNum(tb.floorArea, 1)} / {fmtNum(tb.longSide, 1)} = <b>{fmtNum(tb.shortSide, 2)} м</b>
                  </>
                )}
                ; V<sub>п</sub> = F<sub>пер</sub> · H<sub>под</sub> = {fmtNum(tb.floorArea, 1)} · {fmtNum(tb.basementHeight, 2)} = <b>{fmtNum(tb.volume, 1)} м³</b>; F<sub>цок</sub> = Σ(h̄<sub>i</sub> · l<sub>i</sub>) = {plinthAreaExpr || '0'} = <b>{fmtNum(tb.area_plinth, 2)} м²</b>; h<sub>цок.ср</sub> = F<sub>цок</sub> / P<sub>акт</sub> = {fmtNum(tb.area_plinth, 2)} / ({activePerimExpr || '0'}) = <b>{fmtNum(tb.h_plinth_avg, 2)} м</b>; h<sub>загл</sub> = H<sub>под</sub> − h<sub>цок.ср</sub> = {fmtNum(tb.basementHeight, 2)} − {fmtNum(tb.h_plinth_avg, 2)} = <b>{fmtNum(tb.h_buried, 2)} м</b>
              </FormulaRow>
              <FormulaRow num="4.2">
                ρ<sub>н</sub> = 353 / (273 + t<sub>н</sub>) = 353 / (273 + ({fmtTrim(tb.t_out_design, 1)})) = <b>{fmtNum(tb.rho_out, 2)} кг/м³</b>; G<sub>вент</sub> = 0,28 · V<sub>п</sub> · n<sub>а</sub> · c<sub>в</sub> · ρ<sub>н</sub> = 0,28 · {fmtNum(tb.volume, 1)} · {fmtNum(tb.airExchangeRate, 2)} · 1,0 · {fmtNum(tb.rho_out, 2)} = <b>{fmtNum(tb.G_vent, 2)} Вт/°С</b>; R<sub>пол</sub> = ΣF<sub>i</sub> / Σ(F<sub>i</sub>/R<sub>i</sub>) = ({zonesSumFExpr}) / ({zonesSumFOverRExpr}) = {fmtNum(tb.totalFloorGroundArea, 2)} / {fmtNum(tb.sum_F_over_R_floor, 3)} = <b>{fmtNum(tb.R_floor_eq, 2)} м²·°С/Вт</b>
              </FormulaRow>

              <p className="text-xs pt-1">
                Таблица 4.2 – Расчет приведенного сопротивления теплопередаче пола по грунту по 4 зонам (СП 2.04.01-2020, Прил. К.1)
              </p>
              <table className="w-full border-collapse border border-black text-[11px] bg-white text-black">
                <thead>
                  <tr className="font-bold">
                    <th className="border border-black p-1 text-center">Зона</th>
                    <th className="border border-black p-1 text-center">R<sub>i</sub>, м²·°С/Вт</th>
                    <th className="border border-black p-1 text-center">По стене h<sub>ст</sub>, м</th>
                    <th className="border border-black p-1 text-center">По полу w<sub>i</sub>, м</th>
                    <th className="border border-black p-1 text-center">F<sub>стена</sub>, м²</th>
                    <th className="border border-black p-1 text-center">F<sub>пол</sub>, м²</th>
                    <th className="border border-black p-1 text-center">F<sub>i</sub>, м²</th>
                    <th className="border border-black p-1 text-center">F<sub>i</sub> / R<sub>i</sub>, Вт/°С</th>
                  </tr>
                </thead>
                <tbody>
                  {tb.zones.map((z) => (
                    <tr key={z.zoneIndex}>
                      <td className="border border-black p-1 text-center font-bold">{z.zoneIndex}</td>
                      <td className="border border-black p-1 text-center font-mono">{fmtNum(z.R_zone, 1)}</td>
                      <td className="border border-black p-1 text-center font-mono">{fmtNum(z.wallBandHeight, 2)}</td>
                      <td className="border border-black p-1 text-center font-mono">{fmtNum(z.floorStripWidth, 2)}</td>
                      <td className="border border-black p-1 text-center font-mono">{fmtNum(z.area_wall, 2)}</td>
                      <td className="border border-black p-1 text-center font-mono">{fmtNum(z.area_floor, 2)}</td>
                      <td className="border border-black p-1 text-center font-mono font-bold">{fmtNum(z.area_total, 2)}</td>
                      <td className="border border-black p-1 text-center font-mono">{fmtNum(z.F_over_R, 3)}</td>
                    </tr>
                  ))}
                  <tr className="bg-gray-100 font-bold">
                    <td colSpan={6} className="border border-black p-1 text-right">
                      Итого по зонам (R<sub>пол</sub> = {fmtNum(tb.R_floor_eq, 2)} м²·°С/Вт):
                    </td>
                    <td className="border border-black p-1 text-center font-mono">{fmtNum(tb.totalFloorGroundArea, 2)}</td>
                    <td className="border border-black p-1 text-center font-mono">{fmtNum(tb.sum_F_over_R_floor, 3)}</td>
                  </tr>
                </tbody>
              </table>

              <p className="text-xs pt-1">
                Таблица 4.3 – Теплопоступления от инженерных сетей в подвале (СО, ГВС, ТС — СП 2.04.01-2020, Прил. К.1)
              </p>
              <table className="w-full border-collapse border border-black text-[11px] bg-white text-black">
                <thead>
                  <tr className="font-bold">
                    <th className="border border-black p-1 text-left">Участок сети</th>
                    <th className="border border-black p-1 text-center">d<sub>вн</sub>, мм</th>
                    <th className="border border-black p-1 text-center">r<sub>нар</sub>, м</th>
                    <th className="border border-black p-1 text-center">l, м</th>
                    <th className="border border-black p-1 text-center">t, °C</th>
                    <th className="border border-black p-1 text-center">F<sub>нар</sub>, м²</th>
                    <th className="border border-black p-1 text-center">R<sub>из</sub>, м²·°С/Вт</th>
                    <th className="border border-black p-1 text-center">F/R<sub>из</sub></th>
                    <th className="border border-black p-1 text-center">t·F/R<sub>из</sub></th>
                  </tr>
                </thead>
                <tbody>
                  {tb.activeBranches.map((br, idx) => (
                    <tr key={idx}>
                      <td className="border border-black p-1">{br.label}</td>
                      <td className="border border-black p-1 text-center font-mono">{br.d_inner_mm}</td>
                      <td className="border border-black p-1 text-center font-mono">{fmtNum(br.r_outer, 4)}</td>
                      <td className="border border-black p-1 text-center font-mono">{fmtNum(br.length, 1)}</td>
                      <td className="border border-black p-1 text-center font-mono">{fmtNum(br.temp, 0)}</td>
                      <td className="border border-black p-1 text-center font-mono">{fmtNum(br.area, 2)}</td>
                      <td className="border border-black p-1 text-center font-mono">{fmtNum(br.R_ins, 3)}</td>
                      <td className="border border-black p-1 text-center font-mono">{fmtNum(br.U_branch, 2)}</td>
                      <td className="border border-black p-1 text-center font-mono font-bold">{fmtNum(br.Q_num, 1)}</td>
                    </tr>
                  ))}
                  <tr className="bg-gray-100 font-bold">
                    <td colSpan={7} className="border border-black p-1 text-right">
                      Итого по активным сетям подвала:
                    </td>
                    <td className="border border-black p-1 text-center font-mono">{fmtNum(tb.sum_U_pipes, 2)}</td>
                    <td className="border border-black p-1 text-center font-mono">{fmtNum(tb.sum_Q_pipes_num, 1)}</td>
                  </tr>
                </tbody>
              </table>
              <p className="text-[11px] font-mono text-gray-700">
                По сетям: r<sub>нар</sub> = d<sub>вн</sub>/2 + δ<sub>из</sub>; R<sub>из</sub> = δ<sub>из</sub>/λ<sub>из</sub> + 1/6; F<sub>нар</sub> = 2π·r<sub>нар</sub>·l.
              </p>

              <p className="text-xs pt-1">
                Состав слоев перекрытия над техподпольем ({basement.construction.id}):{' '}
                {basement.layers
                  .map(
                    (l, idx) =>
                      `${l.isVaporBarrier ? 'ПИ' : idx + 1}) ${l.materialName} (δ = ${fmtNum(l.thickness, 3)} м, R = ${fmtNum(l.R, 3)})`
                  )
                  .join('; ')}.
                {' '}Итого: δ<sub>ут.прин</sub> = {Math.round(basement.delta_insulation_adopted * 1000)} мм, R<sub>ПТП</sub> = {fmtNum(basement.R_ptp, 2)} м²·°С/Вт, R<sub>п</sub> = {fmtNum(basement.total_R_p, 2)} м²·ч·Па/мг.
              </p>

              <div className="space-y-1 pt-1">
                <p className="text-xs font-semibold">
                  Определение минимального требуемого сопротивления теплопередаче перекрытия R<sub>min.пер</sub> и толщины утеплителя:
                </p>
                <FormulaRow num="4.3">
                  {basement.R_min_symbolic} = {basement.R_min_substituted}
                  {basement.isRMinManual && (
                    <> → принято пользователем: <b>R<sub>min.пер</sub> = {fmtNum(basement.R_required, 2)} м²·°С/Вт</b></>
                  )}
                  ;   {basement.R_without_ins_symbolic} = {basement.R_without_ins_substituted}
                </FormulaRow>
                <FormulaRow num="4.4">
                  {basement.delta_ins_symbolic} = {basement.delta_ins_substituted} → принято <b>δ<sub>ут</sub> = {fmtNum(basement.delta_insulation_adopted, 3)} м ({Math.round(basement.delta_insulation_adopted * 1000)} мм)</b>
                  {basement.isDeltaInsManual && ' (задано пользователем)'}
                </FormulaRow>
                <FormulaRow num="4.4а">
                  Уточнение при фактической t<sub>п</sub> = {fmtNum(basement.crawlSpaceTemp_t_p, 2)} °C: {basement.R_req_actual_tp_symbolic} = {basement.R_req_actual_tp_substituted};   {basement.delta_ins_warm_symbolic} = {basement.delta_ins_warm_substituted}
                  {basement.isBasementWarm
                    ? basement.delta_insulation_warm_calc <= 0
                      ? ' — подвал теплый, R_без ут ≥ R_тр.факт (утеплитель можно уменьшить до минимума или до 0 мм).'
                      : ` — так как подвал теплый (t_п > t_п.мин), утеплитель можно взять тоньше (δ_ут ≈ ${Math.round(basement.delta_insulation_warm_recommended * 1000)} мм).`
                    : ' — подполье не выше t_п.мин; уменьшение δ_ут повысит теплоприток через ПТП и поднимет t_п.'}
                </FormulaRow>
                <FormulaRow num="4.5">
                  {basement.R_ptp_symbolic} = {basement.R_ptp_substituted} (≥ R<sub>min.пер</sub> = {fmtNum(basement.R_required, 2)} м²·°С/Вт);   R<sub>п.ПТП</sub> = 1/37 + Σ(δ<sub>i</sub>/μ<sub>i</sub>) + 1/77 = 0,027 + {basementRpExpr} + 0,013 = <b>{fmtNum(basement.total_R_p, 2)} м²·ч·Па/мг</b>
                </FormulaRow>
              </div>

              <h3 className="text-sm font-bold pt-1">
                4.2 Два тепловых баланса подполья (Баланс №1 с R<sub>min.пер</sub> и Баланс №2 с R<sub>ПТП</sub>) и проверка конденсации
              </h3>
              <div className="space-y-1.5" data-testid="report-full-balance-equation">
                <p className="text-xs">В общем (символьном) виде уравнение теплового баланса технического подполья:</p>
                <FormulaRow num="4.6">{tb.balanceEquationSymbolic}</FormulaRow>

                <p className="text-xs font-semibold pt-1">
                  1) Предварительный тепловой баланс №1 (при минимальном требуемом сопротивлении перекрытия R<sub>min.пер</sub> = {fmtNum(basement.R_required, 2)} м²·°С/Вт, F<sub>пер</sub> / R<sub>min.пер</sub> = {fmtNum(basement.thermalBalanceMin.U_ceiling, 2)} Вт/°С):
                </p>
                <FormulaRow num="4.7а">{basement.thermalBalanceMin.balanceLinearSubstituted}</FormulaRow>
                <FormulaRow num="4.7б">
                  t<sub>п(1)</sub> = [{basement.thermalBalanceMin.balanceNumeratorSubstituted}] / [{basement.thermalBalanceMin.balanceDenominatorSubstituted}] = {fmtNum(basement.thermalBalanceMin.balanceNumerator, 2)} / {fmtNum(basement.thermalBalanceMin.balanceDenominator, 2)} = <b>{fmtNum(basement.thermalBalanceMin.t_p_calculated, 2)} °C</b>
                </FormulaRow>

                <p className="text-xs font-semibold pt-1">
                  2) Окончательный тепловой баланс №2 (с учетом принятого сопротивления R<sub>пер.ф</sub> = R<sub>ПТП</sub> = {fmtNum(basement.R_ptp, 2)} м²·°С/Вт, F<sub>пер</sub> / R<sub>ПТП</sub> = {fmtNum(tb.U_ceiling, 2)} Вт/°С):
                </p>
                <FormulaRow num="4.8а">{tb.balanceLinearSubstituted}</FormulaRow>
                <FormulaRow num="4.8б">
                  t<sub>п(2)</sub> = [{tb.balanceNumeratorSubstituted}] / [{tb.balanceDenominatorSubstituted}] = {fmtNum(tb.balanceNumerator, 2)} / {fmtNum(tb.balanceDenominator, 2)} = <b>{fmtNum(basement.crawlSpaceTemp_t_p, 2)} °C</b> ≥ +{fmtNum(basement.t_p_min, 1)} °C
                </FormulaRow>
                <FormulaRow num="4.8в">
                  Приведенное уравнение (Баланс №2): {tb.balanceReducedEquation} (при φ<sub>п</sub> = {basement.crawlSpaceRH} %, E<sub>п</sub> = {fmtNum(basement.E_p, 1)} Па, e<sub>п</sub> = {fmtNum(basement.e_p, 2)} Па, t<sub>р.п</sub> = <b>{fmtNum(basement.dew_point_basement, 2)} °C</b>)
                </FormulaRow>
              </div>

              <FormulaRow num="4.9а">
                {basement.delta_t_floor_symbolic} = {basement.delta_t_floor_substituted} ≤ Δt<sub>в.п</sub><sup>норм</sup> = {fmtNum(basement.delta_t_floor_norm, 1)} °C;   τ<sub>в.пол</sub> = t<sub>в</sub> − Δt<sub>в.п</sub> = {fmtTrim(internalConditions.t_v, 1)} − {fmtNum(basement.delta_t_floor, 2)} = <b>{fmtNum(basement.tau_v_floor, 2)} °C</b>
              </FormulaRow>
              <FormulaRow num="4.9б">
                {tb.R_plinth_symbolic} = {tb.R_plinth_substituted};   {tb.tau_v_plinth_above_symbolic} = {tb.tau_v_plinth_above_substituted};   {tb.tau_n_plinth_above_symbolic} = {tb.tau_n_plinth_above_substituted};   {tb.tau_v_plinth_below_symbolic} = {tb.tau_v_plinth_below_substituted}{' '}
                {!basement.isCondensationOnWall ? (
                  <>
                    (&gt; t<sub>р.п</sub> = {fmtNum(basement.dew_point_basement, 2)} °C; e<sub>п</sub> = {fmtNum(basement.e_p, 2)} Па &lt; E(τ<sub>в</sub><sup>НС</sup>) = <b>{fmtNum(basement.E_tau_plinth_above, 1)} Па</b>, E(τ<sub>в</sub><sup>НСП</sup>) = <b>{fmtNum(basement.E_tau_plinth_below, 1)} Па</b> — конденсация на надземной и подземной частях цоколя исключена)
                  </>
                ) : (
                  <>
                    (<b>ВНИМАНИЕ: риск конденсации!</b> t<sub>р.п</sub> = {fmtNum(basement.dew_point_basement, 2)} °C; e<sub>п</sub> = {fmtNum(basement.e_p, 2)} Па vs E(τ<sub>в</sub><sup>НС</sup>) = {fmtNum(basement.E_tau_plinth_above, 1)} Па, E(τ<sub>в</sub><sup>НСП</sup>) = {fmtNum(basement.E_tau_plinth_below, 1)} Па)
                  </>
                )}
              </FormulaRow>

              <h3 className="text-sm font-bold pt-1">4.3 Проверка влажностного режима перекрытия над техподпольем (ПТП)</h3>
              <FormulaRow num="4.10">
                t<sub>x</sub> = t<sub>в</sub> − [(t<sub>в</sub> − t<sub>п</sub>) / R<sub>ПТП</sub>] · (1/α<sub>в.п</sub> + Σδ<sub>i</sub>/λ<sub>i</sub>)
              </FormulaRow>
              <FormulaRow num="4.11">
                e<sub>x</sub> = e<sub>в</sub> − [(e<sub>в</sub> − e<sub>п</sub>) / R<sub>п.ПТП</sub>] · (1/37 + ΣR<sub>п.i</sub>),   где e<sub>п</sub> = ({basement.crawlSpaceRH}/100)·{fmtNum(basement.E_p, 1)} = <b>{fmtNum(basement.e_p, 2)} Па</b>
              </FormulaRow>

              {showBasementDual && noVbCalc ? (
                (() => {
                  const baseNoVb = noVbCalc.basement;
                  const baseNoVbLines = extractProfileCalcLines(baseNoVb.crossSectionProfile, baseNoVb.total_R_p);
                  return (
                    <div className="space-y-4">
                      {/* ВАРИАНТ 1: БЕЗ ПАРОИЗОЛЯЦИИ */}
                      <div className="space-y-2 border-l-2 border-amber-500 pl-3 py-1">
                        <p className="text-xs font-bold uppercase">
                          4.3.1 Вариант 1 — Расчет ПТП БЕЗ пароизоляции (R<sub>ПТП</sub> = {fmtNum(baseNoVb.R_ptp, 2)} м²·°С/Вт, t<sub>п</sub> = {fmtNum(baseNoVb.crawlSpaceTemp_t_p, 2)} °C, R<sub>п.ПТП</sub> = {fmtNum(baseNoVb.total_R_p, 2)} м²·ч·Па/мг):
                        </p>
                        <p className="text-xs font-semibold">Температуры t<sub>x</sub> и давления насыщенного пара E<sub>x</sub> (без пароизоляции):</p>
                        <ul className="list-disc list-inside text-[11px] font-mono space-y-0.5 pl-2">
                          {baseNoVbLines.map((ln) => (
                            <li key={`bt1-${ln.num}`}>
                              t<sub>{ln.num}</sub> ({ln.label}) = {fmtTrim(internalConditions.t_v, 1)} − [({fmtTrim(internalConditions.t_v, 1)} − {fmtNum(baseNoVb.crawlSpaceTemp_t_p, 2)})/{fmtNum(baseNoVb.R_ptp, 2)}] · ({ln.rExpr}) = <b>{fmtNum(ln.tHeat, tempDec)} °C</b> → E<sub>{ln.num}</sub> = <b>{fmtNum(ln.E_val, 1)} Па</b>
                            </li>
                          ))}
                        </ul>
                        <FormulaRow num="4.11а">
                          R<sub>п.ПТП</sub><sup>без ПИ</sup> = 1/37 + {buildRpSumExpr(baseNoVb.layers)} + 1/77 = <b>{fmtNum(baseNoVb.total_R_p, 2)} м²·ч·Па/мг</b>;   e<sub>п</sub> = <b>{fmtNum(baseNoVb.e_p, 2)} Па</b>
                        </FormulaRow>
                        <p className="text-xs font-semibold">Парциальные давления водяного пара e<sub>x</sub> (без пароизоляции):</p>
                        <ul className="list-disc list-inside text-[11px] font-mono space-y-0.5 pl-2">
                          {baseNoVbLines.map((ln) => (
                            <li key={`be1-${ln.num}`}>
                              e<sub>{ln.num}</sub> = {fmtNum(internalConditions.e_v, 2)} − [({fmtNum(internalConditions.e_v, 2)} − {fmtNum(baseNoVb.e_p, 2)}) / {fmtNum(baseNoVb.total_R_p, 2)}] · ({ln.rpExpr}) = <b>{fmtNum(ln.e_val, 2)} Па</b> ({ln.e_val < ln.E_val ? '< E' : '≥ E'})
                            </li>
                          ))}
                        </ul>
                        {renderHtmlMoistureTable(
                          `Таблица 4.4а – Показатели тепловлажностного режима ПТП (${basement.construction.id}) БЕЗ ПАРОИЗОЛЯЦИИ (Вариант 1)`,
                          baseNoVb.crossSectionProfile,
                          false,
                          'перекрытия над техподпольем',
                          'without_vb'
                        )}
                      </div>

                      {/* ВАРИАНТ 2: С ПАРОИЗОЛЯЦИЕЙ */}
                      <div className="space-y-2 border-l-2 border-cyan-600 pl-3 py-1">
                        <p className="text-xs font-bold uppercase">
                          4.3.2 Вариант 2 — Повторный расчет ПТП С пароизоляцией: {basement.vaporBarrier!.name} (δ = {fmtTrim(basement.vaporBarrier!.thicknessMm, 2)} мм, R<sub>п</sub> = {fmtTrim(basement.vaporBarrier!.R_p, 3)} м²·ч·Па/мг; R<sub>ПТП</sub> = {fmtNum(basement.R_ptp, 2)} м²·°С/Вт, t<sub>п</sub> = {fmtNum(basement.crawlSpaceTemp_t_p, 2)} °C, R<sub>п.ПТП</sub> = {fmtNum(basement.total_R_p, 2)} м²·ч·Па/мг):
                        </p>
                        <p className="text-xs font-semibold">Температуры t<sub>x</sub> и давления насыщенного пара E<sub>x</sub> (с пароизоляцией):</p>
                        <ul className="list-disc list-inside text-[11px] font-mono space-y-0.5 pl-2">
                          {basementCalcLines.map((ln) => (
                            <li key={`bt2-${ln.num}`} className={ln.isVb ? 'font-bold bg-gray-100 px-1' : ''}>
                              t<sub>{ln.num}</sub> ({ln.label}) = {fmtTrim(internalConditions.t_v, 1)} − [({fmtTrim(internalConditions.t_v, 1)} − {fmtNum(basement.crawlSpaceTemp_t_p, 2)})/{fmtNum(basement.R_ptp, 2)}] · ({ln.rExpr}) = <b>{fmtNum(ln.tHeat, tempDec)} °C</b> → E<sub>{ln.num}</sub> = <b>{fmtNum(ln.E_val, 1)} Па</b>
                            </li>
                          ))}
                        </ul>
                        <FormulaRow num="4.11б">
                          R<sub>п.ПТП</sub><sup>с ПИ</sup> = 1/37 + {basementRpExpr} + 1/77 = <b>{fmtNum(basement.total_R_p, 2)} м²·ч·Па/мг</b>;   e<sub>п</sub> = <b>{fmtNum(basement.e_p, 2)} Па</b>
                        </FormulaRow>
                        <p className="text-xs font-semibold">Парциальные давления водяного пара e<sub>x</sub> (с пароизоляцией):</p>
                        <ul className="list-disc list-inside text-[11px] font-mono space-y-0.5 pl-2">
                          {basementCalcLines.map((ln) => (
                            <li key={`be2-${ln.num}`} className={ln.isVb ? 'font-bold bg-gray-100 px-1' : ''}>
                              e<sub>{ln.num}</sub> = {fmtNum(internalConditions.e_v, 2)} − [({fmtNum(internalConditions.e_v, 2)} − {fmtNum(basement.e_p, 2)}) / {fmtNum(basement.total_R_p, 2)}] · ({ln.rpExpr}) = <b>{fmtNum(ln.e_val, 2)} Па</b> ({ln.e_val < ln.E_val ? '< E' : '≥ E'})
                            </li>
                          ))}
                        </ul>
                        {renderHtmlMoistureTable(
                          `Таблица 4.4б – Показатели тепловлажностного режима ПТП (${basement.construction.id}) С ПАРОИЗОЛЯЦИЕЙ (Вариант 2)`,
                          basement.crossSectionProfile,
                          true,
                          'перекрытия над техподпольем',
                          'with_vb'
                        )}
                      </div>
                    </div>
                  );
                })()
              ) : (
                <>
                  <ul className="list-disc list-inside text-[11px] font-mono space-y-0.5 pl-2">
                    {basementCalcLines.map((ln) => (
                      <li key={`bt-${ln.num}`} className={ln.isVb ? 'font-bold bg-gray-100 px-1' : ''}>
                        t<sub>{ln.num}</sub> ({ln.label}) = {fmtTrim(internalConditions.t_v, 1)} − [({fmtTrim(internalConditions.t_v, 1)} − {fmtNum(basement.crawlSpaceTemp_t_p, 2)})/{fmtNum(basement.R_ptp, 2)}] · ({ln.rExpr}) = <b>{fmtNum(ln.tHeat, tempDec)} °C</b> → E<sub>{ln.num}</sub> = <b>{fmtNum(ln.E_val, 1)} Па</b>
                      </li>
                    ))}
                  </ul>
                  <ul className="list-disc list-inside text-[11px] font-mono space-y-0.5 pl-2">
                    {basementCalcLines.map((ln) => (
                      <li key={`be-${ln.num}`} className={ln.isVb ? 'font-bold bg-gray-100 px-1' : ''}>
                        e<sub>{ln.num}</sub> = {fmtNum(internalConditions.e_v, 2)} − [({fmtNum(internalConditions.e_v, 2)} − {fmtNum(basement.e_p, 2)}) / {fmtNum(basement.total_R_p, 2)}] · ({ln.rpExpr}) = <b>{fmtNum(ln.e_val, 2)} Па</b> ({ln.e_val < ln.E_val ? '< E' : '≥ E'})
                      </li>
                    ))}
                  </ul>
                  {renderHtmlMoistureTable(
                    `Таблица 4.4 – Показатели тепловлажностного режима перекрытия над техподпольем (${basement.construction.id})`,
                    basement.crossSectionProfile,
                    !basement.crossSectionProfile.slice(1, -1).some((p) => p.delta_margin < 0),
                    'перекрытия над техподпольем',
                    'single'
                  )}
                </>
              )}

              {showBasementDual && noVbCalc ? (
                <div className="space-y-4">
                  <ReportFigure
                    svg={generateMoistureRegimeGraphSvg(noVbCalc, 'basement', 'БЕЗ пароизоляции')}
                    caption={`Рисунок 4.3а – График распределения температур t, давлений насыщенного E и водяного пара e по сечению перекрытия ПТП (${basement.construction.id}) БЕЗ пароизоляции (Вариант 1${noVbCalc.basement.moistureCondensationRisk ? ', с зоной конденсации' : ''})`}
                    testId="report-drawing-basement-graph-no-vb"
                  />
                  <ReportFigure
                    svg={generateMoistureRegimeGraphSvg(calc, 'basement', 'С пароизоляцией')}
                    caption={`Рисунок 4.3б – График распределения температур t, давлений насыщенного E и водяного пара e по сечению перекрытия ПТП (${basement.construction.id}) С пароизоляцией (Вариант 2${!basement.moistureCondensationRisk ? ', без конденсации' : ''})`}
                    testId="report-drawing-basement-graph"
                  />
                </div>
              ) : (
                <ReportFigure
                  svg={generateMoistureRegimeGraphSvg(calc, 'basement')}
                  caption={`Рисунок 4.3 – График распределения температур t, давлений насыщенного E и водяного пара e по сечению перекрытия ПТП (${basement.construction.id})`}
                  testId="report-drawing-basement-graph"
                />
              )}
            </GostSheet>
          );
        })()}

        {/* ================= ЛИСТ 9: РАЗДЕЛ 5 (ОКНА ПО ШИБЕКО — ТАБЛ. 5.1–5.4) ================= */}
        <GostSheet pageNum={9} docCode={docCode} testId="report-sheet-window">
          <h2 className="text-base font-bold uppercase">
            5. Теплотехнический расчет оконного заполнения ({win.windowDef.id})
          </h2>

          <p className="indent-6 text-justify text-xs">
            Оконный блок <b>{win.windowDef.id}</b>: профильная система — {win.windowDef.profileSystem} (R<sub>непр</sub> = {fmtNum(win.R_opaque, 2)} м²·°С/Вт), стеклопакет — {win.windowDef.glazingType} (R<sub>св</sub> = {fmtNum(win.R_transparent, 2)} м²·°С/Вт), конструктивная схема — Вариант {win.windowDef.typeScheme}, габариты H × B = {win.windowDef.dim.H} × {win.windowDef.dim.B} мм.
          </p>

          <ReportFigure
            svg={generateWindowDrawingSvg(calc)}
            caption={`Рисунок 5.1 – Конструктивная схема оконного блока ${win.windowDef.id} (Вариант ${win.windowDef.typeScheme}, по рис. 6.1–6.2 А. С. Шибеко)`}
            testId="report-drawing-window"
          />

          <p className="text-xs">Таблица 5.1 – Расчет площадей и термических сопротивлений элементов оконного блока</p>
          <table className="w-full border-collapse border border-black text-[11px] bg-white text-black">
            <thead>
              <tr className="font-bold">
                <th className="border border-black p-1 text-center">Участок</th>
                <th className="border border-black p-1 text-left">Наименование элемента окна</th>
                <th className="border border-black p-1 text-center">Ширина, мм</th>
                <th className="border border-black p-1 text-center">Высота, мм</th>
                <th className="border border-black p-1 text-center">Площадь, м²</th>
                <th className="border border-black p-1 text-center">R<sub>i</sub>, м²·°С/Вт</th>
              </tr>
            </thead>
            <tbody>
              {win.zones.map((z) => (
                <tr key={z.code}>
                  <td className="border border-black p-1 text-center">{z.code}</td>
                  <td className="border border-black p-1">{z.name}</td>
                  <td className="border border-black p-1 text-center">{z.widthMm}</td>
                  <td className="border border-black p-1 text-center">{z.heightMm}</td>
                  <td className="border border-black p-1 text-center">{fmtNum(z.area_m2, 5)}</td>
                  <td className="border border-black p-1 text-center">{fmtNum(z.R_zone, 2)}</td>
                </tr>
              ))}
              <tr className="font-bold">
                <td colSpan={4} className="border border-black p-1 text-right">
                  ИТОГО ПО ОКОННОМУ БЛОКУ
                </td>
                <td className="border border-black p-1 text-center">{fmtNum(win.area_total, 5)}</td>
                <td className="border border-black p-1 text-center">{fmtNum(win.R_actual, 2)}</td>
              </tr>
              <tr className="font-semibold">
                <td colSpan={4} className="border border-black p-1 text-right">
                  Итого по непрозрачной части
                </td>
                <td className="border border-black p-1 text-center">{fmtNum(win.area_opaque, 5)}</td>
                <td className="border border-black p-1 text-center">{fmtNum(win.R_opaque, 2)}</td>
              </tr>
              <tr className="font-semibold">
                <td colSpan={4} className="border border-black p-1 text-right">
                  Итого по светопрозрачной части
                </td>
                <td className="border border-black p-1 text-center">{fmtNum(win.area_transparent, 5)}</td>
                <td className="border border-black p-1 text-center">{fmtNum(win.R_transparent, 2)}</td>
              </tr>
            </tbody>
          </table>

          <FormulaRow num="5.1">
            R<sub>т.ок</sub> = F<sub>ок</sub> / (F<sub>непр</sub>/R<sub>т.непр</sub> + F<sub>св</sub>/R<sub>т.св</sub>) = {fmtNum(win.area_total, 5)} / ({fmtNum(win.area_opaque, 5)}/{fmtNum(win.R_opaque, 2)} + {fmtNum(win.area_transparent, 5)}/{fmtNum(win.R_transparent, 2)}) = <b>{fmtNum(win.R_actual, 2)} м²·°С/Вт</b> {win.isCompliant ? '≥' : '<'} R<sub>т.норм</sub> = {fmtNum(win.R_norm, 2)} м²·°С/Вт
          </FormulaRow>

          <p className="text-xs pt-1">Таблица 5.2 – Классификация окон по воздухопроницаемости при Δp₀ = 10 Па (СТБ 939-2013)</p>
          <table className="w-full border-collapse border border-black text-[11px] bg-white text-black">
            <thead>
              <tr className="font-bold">
                <th className="border border-black p-1 text-center">Класс по воздухопроницаемости</th>
                <th className="border border-black p-1 text-center">Объемная воздухопроницаемость Q<sub>10</sub>, м³/(ч·м²)</th>
                <th className="border border-black p-1 text-center">Сопротивление воздухопроницанию R<sub>в</sub>, (м²·ч)/кг</th>
              </tr>
            </thead>
            <tbody>
              {WINDOW_AIR_PERMEABILITY_CLASSES.map((c) => (
                <tr key={c.classLetter}>
                  <td className="border border-black p-1 text-center">Класс {c.classLetter}</td>
                  <td className="border border-black p-1 text-center">{c.volumePermeabilityRange}</td>
                  <td className="border border-black p-1 text-center">{c.rvRangeText}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <ReportFigure
            svg={generateBuildingAirflowDrawingSvg(calc)}
            caption="Рисунок 5.2 – Расчетная схема здания для определения воздухопроницаемости окон"
            testId="report-drawing-building"
          />

          <FormulaRow num="5.2">
            H = h<sub>цок</sub> + N·H<sub>эт</sub>{win.hasAttic ? ' + 2,0' : ''} + {fmtNum(win.shaftHeight, 1)} = {fmtNum(win.h_plinth, 2)} + {cipher.floorsCount}·{fmtNum(win.floorHeight, 2)}{win.hasAttic ? ' + 2,0' : ''} + {fmtNum(win.shaftHeight, 1)} = <b>{fmtNum(win.H_building, 2)} м</b> ({win.hasAttic ? 'с чердаком' : 'без чердака'}, H/d = {fmtNum(win.H_over_d, 2)}, тип местности <b>{win.terrainType}</b> — {win.terrainReason.toLowerCase()}); ρ<sub>в</sub> = <b>{fmtNum(win.rho_v, 2)}</b>, ρ<sub>н</sub> = <b>{fmtNum(win.rho_n, 2)}</b>, ρ<sub>н</sub> − ρ<sub>в</sub> = <b>{fmtNum(win.delta_rho, 2)} кг/м³</b>
          </FormulaRow>
          <FormulaRow num="5.3">
            Δp<sub>i</sub> = (H − h<sub>i</sub>) · g · (ρ<sub>н</sub> − ρ<sub>в</sub>) + 0,5 · ρ<sub>н</sub> · v<sub>ср</sub>² · (c<sub>н</sub> − c<sub>п</sub>) · k<sub>i</sub> (c<sub>н</sub> − c<sub>п</sub> = <b>{fmtNum(win.delta_c, 4)}</b>{win.isManualDeltaC ? ' — задано пользователем' : `, cн=${fmtNum(win.c_n, 2)}, cп=${fmtNum(win.c_p, 4)}`})
          </FormulaRow>
          <FormulaRow num="5.4">
            R<sub>в.тр.i</sub> = (1 / G<sub>норм</sub>) · (Δp<sub>i</sub> / 10)<sup>2/3</sup> (G<sub>норм</sub> = {fmtNum(win.G_norm, 1)} кг/(м²·ч))
          </FormulaRow>

          {win.floors[0] && (
            <div className="space-y-1 text-xs">
              <p className="indent-6">
                Пример расчета для 1-го этажа (i = 1, h<sub>1</sub> = {fmtNum(win.floors[0].height, 2)} м, k<sub>1</sub> = {fmtNum(win.floors[0].k_i, 3)}):
              </p>
              <FormulaRow num="5.5">
                Δp<sub>грав,1</sub> = ({fmtNum(win.H_building, 2)} − {fmtNum(win.floors[0].height, 2)}) · 9,81 · ({fmtNum(win.rho_n, 2)} − {fmtNum(win.rho_v, 2)}) = {fmtNum(win.floors[0].delta_p_grav, 2)} Па
              </FormulaRow>
              <FormulaRow num="5.6">
                Δp<sub>ветр,1</sub> = 0,5 · {fmtNum(win.rho_n, 2)} · {fmtNum(win.v_sr, 1)}² · {fmtNum(win.delta_c, 4)} · {fmtNum(win.floors[0].k_i, 3)} = {fmtNum(win.floors[0].delta_p_wind, 2)} Па
              </FormulaRow>
              <FormulaRow num="5.7">
                Δp<sub>1</sub> = {fmtNum(win.floors[0].delta_p_grav, 2)} + {fmtNum(win.floors[0].delta_p_wind, 2)} = {fmtNum(win.floors[0].delta_p, 2)} Па;{' '}
                R<sub>в.тр,1</sub> = (1/{fmtNum(win.G_norm, 1)}) · ({fmtNum(win.floors[0].delta_p, 2)}/10)<sup>2/3</sup> = {fmtNum(win.floors[0].R_v_required, 3)} (м²·ч)/кг;{' '}
                1,2·R<sub>в.тр,1</sub> = {fmtNum(win.floors[0].R_v_max, 3)} (м²·ч)/кг
              </FormulaRow>
            </div>
          )}

          <p className="text-xs pt-1">
            Таблица 5.3 – Поэтажный расчет разности давлений Δp<sub>i</sub>, требуемого сопротивления воздухопроницанию R<sub>в.тр</sub> и выбор класса окон по СТБ 939-2013
          </p>
          <table className="w-full border-collapse border border-black text-[10px] bg-white text-black">
            <thead>
              <tr className="font-bold">
                <th className="border border-black p-1 text-center">Этаж</th>
                <th className="border border-black p-1 text-center">h<sub>i</sub>, м</th>
                <th className="border border-black p-1 text-center">k<sub>i</sub></th>
                <th className="border border-black p-1 text-center">ρ<sub>н</sub>, кг/м³</th>
                <th className="border border-black p-1 text-center">ρ<sub>в</sub>, кг/м³</th>
                <th className="border border-black p-1 text-center">Δp<sub>грав</sub>, Па</th>
                <th className="border border-black p-1 text-center">Δp<sub>ветр</sub>, Па</th>
                <th className="border border-black p-1 text-center">Δp<sub>i</sub>, Па</th>
                <th className="border border-black p-1 text-center">R<sub>в.тр</sub></th>
                <th className="border border-black p-1 text-center">1,2·R<sub>в.тр</sub></th>
                <th className="border border-black p-1 text-center">Класс окна</th>
              </tr>
            </thead>
            <tbody>
              {win.floors.map((f, idx) => (
                <tr key={f.floor}>
                  <td className="border border-black p-1 text-center">{f.floor}</td>
                  <td className="border border-black p-1 text-center">{fmtNum(f.height, 2)}</td>
                  <td className="border border-black p-1 text-center">{fmtNum(f.k_i, 3)}</td>
                  {idx === 0 && (
                    <>
                      <td className="border border-black p-1 text-center align-middle" rowSpan={win.floors.length}>
                        {fmtNum(win.rho_n, 2)}
                      </td>
                      <td className="border border-black p-1 text-center align-middle" rowSpan={win.floors.length}>
                        {fmtNum(win.rho_v, 2)}
                      </td>
                    </>
                  )}
                  <td className="border border-black p-1 text-center">{fmtNum(f.delta_p_grav, 2)}</td>
                  <td className="border border-black p-1 text-center">{fmtNum(f.delta_p_wind, 2)}</td>
                  <td className="border border-black p-1 text-center">{fmtNum(f.delta_p, 2)}</td>
                  <td className="border border-black p-1 text-center">{fmtNum(f.R_v_required, 3)}</td>
                  <td className="border border-black p-1 text-center">{fmtNum(f.R_v_max, 3)}</td>
                  <td className="border border-black p-1 text-center font-bold">
                    {f.windowClassRangeText || f.windowClass}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {(() => {
            const groups: Array<{ start: number; end: number; label: string }> = [];
            for (const f of win.floors) {
              const label = f.windowClassRangeText || f.windowClass;
              const last = groups[groups.length - 1];
              if (last && last.label === label && f.floor === last.end + 1) {
                last.end = f.floor;
              } else {
                groups.push({ start: f.floor, end: f.floor, label });
              }
            }
            const summary = groups
              .map((g) =>
                g.start === g.end
                  ? `на ${g.start}-м этаже — класс ${g.label}`
                  : `на ${g.start}–${g.end}-м этажах — класс ${g.label}`
              )
              .join('; ');
            return summary ? (
              <p className="indent-6 text-justify text-xs pt-1">
                По результатам расчета по этажам здания принимаются оконные блоки по СТБ 939-2013: {summary}.
              </p>
            ) : null;
          })()}

        </GostSheet>

        {/* ================= ЛИСТ 10: ЗАКЛЮЧЕНИЕ И ИСТОЧНИКИ ================= */}
        <GostSheet pageNum={10} docCode={docCode} testId="report-sheet-conclusion">
          <div className="space-y-2">
            <h2 className="text-base font-bold uppercase text-center">ЗАКЛЮЧЕНИЕ</h2>
            <p className="indent-6 text-justify text-xs">
              В ходе выполнения курсовой работы произведен комплексный теплотехнический и влажностный расчет основных ограждающих конструкций здания ({internalConditions.buildingTypeName}, г. {climate.name}, {cipher.floorsCount} эт.).
            </p>
            <ul className="list-disc list-inside text-xs space-y-1 pl-4">
              <li>
                <b>Наружная стена ({wall.construction.id}):</b> принята толщина утеплителя {wall.insulation.id} δ = <b>{Math.round(wall.delta_insulation_adopted * 1000)} мм</b>, R<sub>0</sub> = <b>{fmtNum(wall.R_total, 2)} м²·°С/Вт</b> ≥ {fmtNum(wall.R_required, 2)}, τ<sub>в</sub> = <b>{fmtNum(wall.tau_v_min, 2)} °C</b> &gt; t<sub>р</sub> ({fmtNum(wall.dew_point, 2)} °C).
                {wall.vaporBarrier ? ` Пароизоляция: ${wall.vaporBarrier.name} (${wall.vaporBarrier.placementLabel}).` : ''}
              </li>
              <li>
                <b>{roof.construction.kind === 'чердачное' ? 'Чердачное перекрытие' : 'Покрытие'} ({roof.construction.id}, сечение по пустоте):</b> R<sub>пл</sub> = {fmtNum(roof.hollowCore.R_slab, 3)}, принята толщина утеплителя δ = <b>{Math.round(roof.delta_insulation_adopted * 1000)} мм</b>, R<sub>0</sub><sup>ф</sup> = <b>{fmtNum(roofVoidR, 2)} м²·°С/Вт</b> ≥ {fmtNum(roof.R_required, 2)}, τ<sub>в</sub> = <b>{fmtNum(roof.tau_v_min, 2)} °C</b> &gt; t<sub>р</sub>.
                {roof.vaporBarrier ? ` Пароизоляция: ${roof.vaporBarrier.name} (Rп = ${fmtTrim(roof.vaporBarrier.R_p, 3)}, ${roof.vaporBarrier.placementLabel}).` : ' Дополнительная пароизоляция не требуется.'}
              </li>
              <li>
                <b>Техническое подполье ({basement.construction.id}):</b> принята толщина утеплителя δ = <b>{Math.round(basement.delta_insulation_adopted * 1000)} мм</b>, R<sub>ПТП</sub> = <b>{fmtNum(basement.R_ptp, 2)} м²·°С/Вт</b>, t<sub>п</sub> = <b>{fmtNum(basement.crawlSpaceTemp_t_p, 2)} °C</b> ≥ +5,0 °C.
              </li>
              <li>
                <b>Оконный блок ({win.windowDef.id}):</b> R<sub>т.ок</sub> = <b>{fmtNum(win.R_actual, 2)} м²·°С/Вт</b> ≥ {fmtNum(win.R_norm, 2)}, назначены классы воздухопроницаемости по этажам согласно СТБ 939-2013.
              </li>
            </ul>
          </div>

          <div className="space-y-2 pt-3 border-t border-gray-300">
            <h2 className="text-base font-bold uppercase text-center">СПИСОК ИСПОЛЬЗОВАННЫХ ИСТОЧНИКОВ</h2>
            <ol className="list-decimal list-inside text-xs space-y-1 pl-2">
              <li>СП 2.04.04-2026 «Строительная климатология». — Минск: Минстройархитектуры, 2026.</li>
              <li>СН 2.04.02-2020 «Здания и сооружения. Энергетическая эффективность». — Минск, 2020.</li>
              <li>СП 2.04.01-2020 «Строительная теплотехника. Правила расчета». — Минск, 2020.</li>
              <li>СТБ 939-2013 «Окна и балконные двери для зданий и сооружений. Общие технические условия». — Минск, 2013.</li>
              <li>Шибеко А. С. Строительная теплофизика: учебно-методическое пособие для студентов специальности 1-70 04 02 «Теплогазоснабжение, вентиляция и охрана воздушного бассейна». — Минск: БНТУ, 2018.</li>
            </ol>
          </div>
        </GostSheet>
      </div>
    </div>
  );
};
