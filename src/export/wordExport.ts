import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  ImageRun,
  Packer,
  PageBorderDisplay,
  PageBorderOffsetFrom,
  PageBorderZOrder,
  PageBreak,
  Paragraph,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from 'docx';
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
  svgToPngBytes,
} from '../utils/shibekoDrawings';
import { buildWordMathFromFormula } from './wordMath';

const FONT_FAMILY = 'Times New Roman';

/** Строгие чёрно-белые границы таблиц по ГОСТ 2.105-95 / образцу ПЗ БНТУ */
const TABLE_BORDERS = {
  top: { style: BorderStyle.SINGLE, size: 6, color: '000000' },
  bottom: { style: BorderStyle.SINGLE, size: 6, color: '000000' },
  left: { style: BorderStyle.SINGLE, size: 6, color: '000000' },
  right: { style: BorderStyle.SINGLE, size: 6, color: '000000' },
  insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: '000000' },
  insideVertical: { style: BorderStyle.SINGLE, size: 4, color: '000000' },
};

const NO_BORDERS = {
  top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
};

function fmtNum(val: number | undefined | null, decimals = 2): string {
  if (val === undefined || val === null || Number.isNaN(val)) return '—';
  return val.toFixed(decimals).replace('.', ',');
}

function fmtTrim(val: number | undefined | null, maxDec = 4): string {
  if (val === undefined || val === null || Number.isNaN(val)) return '—';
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

function uniqueByMaterial(layers: CalculatedLayer[]): CalculatedLayer[] {
  const seen = new Set<string>();
  return layers.filter((l) => {
    const key = `${l.materialName}_${l.lambda}_${l.mu}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function groupFloorsByWindowClass(
  floors: Array<{ floor: number; windowClass: string; windowClassRangeText?: string }>
): string {
  if (!floors.length) return '';
  const groups: Array<{ start: number; end: number; label: string }> = [];
  for (const fl of floors) {
    const label = fl.windowClassRangeText || fl.windowClass;
    const last = groups[groups.length - 1];
    if (last && last.label === label && fl.floor === last.end + 1) {
      last.end = fl.floor;
    } else {
      groups.push({ start: fl.floor, end: fl.floor, label });
    }
  }
  return groups
    .map((g) =>
      g.start === g.end
        ? `на ${g.start}-м этаже — класс ${g.label}`
        : `на ${g.start}–${g.end}-м этажах — класс ${g.label}`
    )
    .join('; ');
}

function pText(
  text: string,
  opts?: {
    bold?: boolean;
    italic?: boolean;
    sizePt?: number;
    align?: (typeof AlignmentType)[keyof typeof AlignmentType];
    indentFirstLineTwips?: number;
    spaceBeforeTwips?: number;
    spaceAfterTwips?: number;
    lineTwips?: number;
    keepNext?: boolean;
    color?: string;
  }
): Paragraph {
  const sizeHalfPt = (opts?.sizePt ?? 13) * 2;
  return new Paragraph({
    alignment: opts?.align ?? AlignmentType.JUSTIFIED,
    keepNext: opts?.keepNext,
    indent:
      opts?.indentFirstLineTwips !== undefined
        ? { firstLine: opts.indentFirstLineTwips }
        : { firstLine: 709 }, // 1,25 см по ГОСТ 2.105-95
    spacing: {
      before: opts?.spaceBeforeTwips ?? 40,
      after: opts?.spaceAfterTwips ?? 60,
      line: opts?.lineTwips ?? 360, // 1,5 межстрочный интервал
    },
    children: [
      new TextRun({
        text,
        font: FONT_FAMILY,
        size: sizeHalfPt,
        bold: opts?.bold,
        italics: opts?.italic,
        color: opts?.color ?? '000000',
      }),
    ],
  });
}

function pHeading(text: string, level: 1 | 2 | 3 = 1): Paragraph {
  return new Paragraph({
    heading:
      level === 1
        ? HeadingLevel.HEADING_1
        : level === 2
        ? HeadingLevel.HEADING_2
        : HeadingLevel.HEADING_3,
    alignment: level === 1 ? AlignmentType.CENTER : AlignmentType.LEFT,
    keepNext: true,
    indent: level === 1 ? { firstLine: 0 } : { firstLine: 709 },
    spacing: {
      before: level === 1 ? 280 : level === 2 ? 200 : 140,
      after: level === 1 ? 140 : level === 2 ? 100 : 80,
      line: 300,
    },
    children: [
      new TextRun({
        text,
        font: FONT_FAMILY,
        size: level === 1 ? 28 : level === 2 ? 26 : 24,
        bold: true,
        color: '000000',
      }),
    ],
  });
}

/**
 * Формула по ГОСТ 2.105-95: безрамочная 3-колоночная таблица
 * [10% пусто | 78% центрированное OMML <m:oMath> | 12% номер (X.Y) по правому краю]
 */
function pFormula(
  formulaText: string,
  formulaNumber: string,
  explanation?: string
): (Paragraph | Table)[] {
  const formulaTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    layout: TableLayoutType.FIXED,
    borders: NO_BORDERS,
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            width: { size: 8, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            margins: { top: 40, bottom: 40, left: 0, right: 0 },
            children: [new Paragraph({ children: [] })],
          }),
          new TableCell({
            width: { size: 80, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            margins: { top: 50, bottom: 50, left: 40, right: 40 },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 20, after: 20, line: 260 },
                children: [buildWordMathFromFormula(formulaText)],
              }),
            ],
          }),
          new TableCell({
            width: { size: 12, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            margins: { top: 40, bottom: 40, left: 40, right: 0 },
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                spacing: { before: 20, after: 20, line: 260 },
                children: [
                  new TextRun({
                    text: formulaNumber,
                    font: FONT_FAMILY,
                    size: 24,
                    color: '000000',
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
    ],
  });

  const res: (Paragraph | Table)[] = [formulaTable];
  if (explanation) {
    res.push(
      pText(explanation, {
        sizePt: 12,
        indentFirstLineTwips: 0,
        spaceBeforeTwips: 20,
        spaceAfterTwips: 90,
        lineTwips: 320,
      })
    );
  }
  return res;
}

function pTableCaption(caption: string): Paragraph {
  return new Paragraph({
    alignment: AlignmentType.LEFT,
    keepNext: true,
    indent: { firstLine: 0 },
    spacing: { before: 160, after: 60, line: 280 },
    children: [
      new TextRun({
        text: caption,
        font: FONT_FAMILY,
        size: 24,
        bold: false,
        color: '000000',
      }),
    ],
  });
}

function makeCell(
  text: string,
  opts?: {
    bold?: boolean;
    header?: boolean;
    result?: boolean;
    align?: (typeof AlignmentType)[keyof typeof AlignmentType];
    colSpan?: number;
    rowSpan?: number;
    sizePt?: number;
    widthPct?: number;
  }
): TableCell {
  return new TableCell({
    width:
      opts?.widthPct !== undefined
        ? { size: opts.widthPct, type: WidthType.PERCENTAGE }
        : undefined,
    columnSpan: opts?.colSpan,
    rowSpan: opts?.rowSpan,
    verticalAlign: VerticalAlign.CENTER,
    margins: { top: 55, bottom: 55, left: 75, right: 75 },
    children: [
      new Paragraph({
        alignment: opts?.align ?? AlignmentType.CENTER,
        spacing: { before: 15, after: 15, line: 240 },
        children: [
          new TextRun({
            text,
            font: FONT_FAMILY,
            size: (opts?.sizePt ?? 10.5) * 2,
            bold: opts?.bold || opts?.header || opts?.result,
            color: '000000',
          }),
        ],
      }),
    ],
  });
}

/**
 * 5-колоночная таблица теплотехнических характеристик материалов с 2-строчной объединённой шапкой
 * (по образцу PDF стр. 8, 16, 32 — Таблицы 2.1, 3.1, 4.1).
 */
function makeMaterialsWordTable(
  caption: string,
  layers: CalculatedLayer[],
  exploitationCondition: string
): (Paragraph | Table)[] {
  const uniqueMaterials = uniqueByMaterial(layers);
  return [
    pTableCaption(caption),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      layout: TableLayoutType.FIXED,
      borders: TABLE_BORDERS,
      rows: [
        new TableRow({
          tableHeader: true,
          cantSplit: true,
          children: [
            makeCell('Наименование материала', { header: true, rowSpan: 2, widthPct: 37 }),
            makeCell('Плотность ρ, кг/м³', { header: true, rowSpan: 2, widthPct: 14 }),
            makeCell(
              `Расчетные коэффициенты (при условиях эксплуатации ${exploitationCondition})`,
              { header: true, colSpan: 3, widthPct: 49 }
            ),
          ],
        }),
        new TableRow({
          tableHeader: true,
          cantSplit: true,
          children: [
            makeCell('Теплопроводности λ, Вт/(м·°С)', { header: true, sizePt: 9.5, widthPct: 16 }),
            makeCell('Теплоусвоения s, Вт/(м²·°С)', { header: true, sizePt: 9.5, widthPct: 16 }),
            makeCell('Паропроницаемости μ, мг/(м·ч·Па)', {
              header: true,
              sizePt: 9.5,
              widthPct: 17,
            }),
          ],
        }),
        ...uniqueMaterials.map(
          (l) =>
            new TableRow({
              cantSplit: true,
              children: [
                makeCell(l.materialName, { align: AlignmentType.LEFT, sizePt: 10 }),
                makeCell(l.density !== undefined ? `${l.density}` : '—', { sizePt: 10 }),
                makeCell(fmtTrim(l.lambda, 4), { sizePt: 10 }),
                makeCell(fmtTrim(l.s, 2), { sizePt: 10 }),
                makeCell(fmtTrim(l.mu, 6), { sizePt: 10 }),
              ],
            })
        ),
      ],
    }),
  ];
}

async function makeDrawingBlocks(
  svg: string,
  caption: string,
  widthPx = 680,
  heightPx = 290
): Promise<Paragraph[]> {
  const pngBytes = await svgToPngBytes(svg, widthPx * 2, heightPx * 2);
  if (!pngBytes) {
    return [];
  }
  const targetWidthPt = 560;
  const targetHeightPt = Math.round((targetWidthPt * heightPx) / widthPx);
  return [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      keepNext: true,
      spacing: { before: 120, after: 40 },
      children: [
        new ImageRun({
          type: 'png',
          data: pngBytes,
          transformation: {
            width: targetWidthPt,
            height: targetHeightPt,
          },
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 20, after: 140, line: 260 },
      children: [
        new TextRun({
          text: caption,
          font: FONT_FAMILY,
          size: 24,
          color: '000000',
        }),
      ],
    }),
  ];
}

/**
 * Создает документ Microsoft Word (.docx) со всей пояснительной запиской,
 * строгими ч/б таблицами ГОСТ 2.105-95, нативными формулами OMML и векторными схемами.
 */
export async function buildCourseworkWordDocument(
  calc: FullCourseworkCalculation
): Promise<Document> {
  const { cipher, climate, internalConditions, wall, roof, basement, window: win } = calc;
  const bTypeDef = BUILDING_TYPES[internalConditions.buildingTypeId] || BUILDING_TYPES.administrative;
  const rNormWall = cipher.overrides?.R_norm_wall ?? bTypeDef.R_norm_wall;
  const rNormRoof = cipher.overrides?.R_norm_roof ?? bTypeDef.R_norm_roof;
  const rNormBasement = cipher.overrides?.R_norm_basement ?? bTypeDef.R_norm_basement;
  const wallAlphaV = wall.alpha_v;
  const wallAlphaN = wall.alpha_n;
  const roofAlphaV = roof.alpha_v;
  const roofAlphaN = roof.alpha_n;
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

  const t_3days_092 = +((climate.t_coldest_day_092 + climate.t_coldest_5days_092) / 2).toFixed(1);
  const tempDec = internalConditions.roundTemperaturesToOneDecimal ? 1 : 2;
  const roofVoidProfile = roof.voidSection.crossSectionProfile;
  const roofVoidR = roof.voidSection.R_total_section;
  const e_n_ot = wall.crossSectionProfile[wall.crossSectionProfile.length - 1]?.e_partial ?? 475.8;
  const E_n_ot = wall.crossSectionProfile[wall.crossSectionProfile.length - 1]?.E_sat ?? 566.43;

  const rZvpW = cipher.overrides?.hollowCoreSlab?.R_zvp ?? 0.15;
  const concreteLambda =
    cipher.overrides?.hollowCoreSlab?.concreteLambda ??
    (internalConditions.exploitationConditions === 'А' ? 1.92 : 2.04);

  const buildRpSumExpr = (
    layers: CalculatedLayer[],
    roofSlabInfo?: typeof roof.hollowCore
  ): string =>
    layers
      .map((l) =>
        l.isVaporBarrier
          ? fmtTrim(l.R_p, 3)
          : roofSlabInfo && (l.isHollowSlab || l.name.toLowerCase().includes('плита'))
          ? `2·${fmtTrim((roofSlabInfo.height - roofSlabInfo.voidDiameter) / 2000, 3)}/${fmtTrim(l.mu, 4)}${
              roofSlabInfo.airGapMuMode === 'mu_1'
                ? ` + ${fmtTrim(roofSlabInfo.voidDiameter / 1000, 3)}/1`
                : ''
            }`
          : l.mu > 0
          ? `${fmtTrim(l.thickness, 4)}/${fmtTrim(l.mu, 4)}`
          : '0'
      )
      .join(' + ');

  const wallRNonInsExpr = wall.layers
    .filter((l) => !isInsLayer(l))
    .map((l) => `${fmtTrim(l.thickness, 4)}/${fmtTrim(l.lambda, 4)}`)
    .join(' + ');

  const wallDExpr = wall.layers
    .map((l) => `${fmtNum(l.R, 3)}·${fmtTrim(l.s, 2)}`)
    .join(' + ');

  const roofNonInsNonSlab = roof.layers.filter(
    (l) => !isInsLayer(l) && !l.isHollowSlab && !l.name.toLowerCase().includes('плита')
  );
  const roofFlangeR = +(roof.hollowCore.delta_flange_actual / roof.hollowCore.concreteLambda).toFixed(3);
  const roofDExpr = roof.layers
    .flatMap((l) => {
      if (l.isHollowSlab || l.name.toLowerCase().includes('плита')) {
        const flTerm = `${fmtNum(roofFlangeR, 3)}·${fmtTrim(roof.hollowCore.concreteS, 2)}`;
        return [flTerm, flTerm];
      }
      if (l.isAirGap || l.materialName.toLowerCase().includes('воздушная прослойка')) {
        return [];
      }
      return [`${fmtNum(l.R, 3)}·${fmtTrim(l.s, 2)}`];
    })
    .join(' + ');

  const makeLayerCompositionList = (layers: CalculatedLayer[]): Paragraph[] =>
    layers.map((l, idx) => {
      const mm =
        l.thickness * 1000 < 10
          ? fmtTrim(l.thickness * 1000, 2)
          : String(Math.round(l.thickness * 1000));
      const numLabel = l.isVaporBarrier ? `${idx + 1} (ПИ)` : `${idx + 1}`;
      return pText(
        `${numLabel}. ${l.name} — ${l.materialName}, δ_${idx + 1} = ${fmtTrim(l.thickness, 4)} м (${mm} мм)${
          l.isVaporBarrier ? `, R_п = ${fmtTrim(l.R_p, 3)} м²·ч·Па/мг` : ''
        }${idx === layers.length - 1 ? '.' : ';'}`,
        { sizePt: 12, spaceBeforeTwips: 15, spaceAfterTwips: 15, lineTwips: 300 }
      );
    });

  const makeStepByStepMoistureEquations = (
    profilePts: CrossSectionTemperaturePoint[],
    t_v: number,
    t_out: number,
    R_0: number,
    e_v: number,
    e_out: number,
    R_p: number,
    sectionPrefix: string
  ): (Paragraph | Table)[] => {
    const pts = profilePts.length > 2 ? profilePts.slice(1, profilePts.length - 1) : profilePts;
    const blocks: (Paragraph | Table)[] = [];
    blocks.push(
      pText('Определение температур t_x и максимального парциального давления водяного пара E_x по сечениям:', {
        bold: false,
        sizePt: 12,
        spaceBeforeTwips: 60,
        spaceAfterTwips: 30,
      })
    );
    pts.forEach((pt, idx) => {
      const n = idx + 1;
      const rExpr = pt.rTermExpr ?? fmtNum(pt.R_cumulative, 3);
      blocks.push(
        ...pFormula(
          `t_${n} = ${fmtTrim(t_v, 1)} − ((${fmtTrim(t_v, 1)} − (${fmtTrim(t_out, 2)})) / ${fmtNum(R_0, 2)}) · (${rExpr}) = ${fmtNum(pt.temp_heating, tempDec)} °C → E_${n} = ${fmtNum(pt.E_sat, 1)} Па`,
          `(${sectionPrefix}.t${n})`
        )
      );
    });
    blocks.push(
      pText('Определение фактического парциального давления водяного пара e_x по сечениям:', {
        bold: false,
        sizePt: 12,
        spaceBeforeTwips: 60,
        spaceAfterTwips: 30,
      })
    );
    pts.forEach((pt, idx) => {
      const n = idx + 1;
      const rpExpr = pt.rpTermExpr ?? fmtNum(pt.R_p_cumulative ?? 0, 3);
      blocks.push(
        ...pFormula(
          `e_${n} = ${fmtNum(e_v, 2)} − ((${fmtNum(e_v, 2)} − ${fmtNum(e_out, 2)}) / ${fmtNum(R_p, 2)}) · (${rpExpr}) = ${fmtNum(pt.e_partial, 2)} Па`,
          `(${sectionPrefix}.e${n})`
        )
      );
    });
    return blocks;
  };

  // Сопутствующий расчёт БЕЗ пароизоляции — формируется при наличии пароизоляции хотя бы в одной конструкции
  const noVbCalc: FullCourseworkCalculation | null =
    wall.vaporBarrier || roof.vaporBarrier || basement.vaporBarrier
      ? calculateCoursework({
          ...cipher,
          overrides: {
            ...cipher.overrides,
            wallVaporBarrier: { materialId: 'none' },
            roofVaporBarrier: { materialId: 'none' },
            basementVaporBarrier: { materialId: 'none' },
          },
        })
      : null;

  const showWallDual = Boolean(wall.vaporBarrier && noVbCalc);
  const showRoofDual = Boolean(roof.vaporBarrier && noVbCalc);
  const showBasementDual = Boolean(basement.vaporBarrier && noVbCalc);

  /**
   * 4-колоночная таблица тепловлажностного режима по образцу PDF (стр. 14, 22, 39):
   * Сечение | Температура t_x, °C | Максимальное парциальное давление E_x, Па | Парциальное давление e_x, Па
   */
  const makeProfileWordTable = (
    caption: string,
    profilePts: typeof wall.crossSectionProfile,
    isProtected: boolean,
    elementDesc: string,
    variantMode: 'single' | 'without_vb' | 'with_vb' = 'single'
  ): (Paragraph | Table)[] => {
    const innerPts = profilePts.length > 2 ? profilePts.slice(1, -1) : profilePts;
    const hasCond = innerPts.some((pt) => pt.delta_margin < 0);
    const hasVbPt = profilePts.some((pt) => pt.isVaporBarrier);
    let conclusionText: string;
    if (variantMode === 'without_vb') {
      conclusionText = hasCond
        ? `Вывод по Варианту 1 (без пароизоляции): В толще ${elementDesc} возникает зона возможной конденсации (e_x ≥ E_x) — требуется устройство расчетного пароизоляционного слоя с теплой стороны утеплителя (СП 2.04.01-2020 п. 10.6).`
        : `Вывод по Варианту 1 (без пароизоляции): Во всех расчетных сечениях ${elementDesc} выполняется условие e_x ≤ E_x — конденсация водяного пара без пароизоляции отсутствует. Ниже приведен повторный расчет с учетом добавленного слоя пароизоляции (Вариант 2).`;
    } else if (variantMode === 'with_vb') {
      conclusionText = hasCond
        ? `Вывод по Варианту 2 (с пароизоляцией): При выбранных параметрах пароизоляции в толще ${elementDesc} сохраняется зона возможной конденсации (e_x ≥ E_x) — рекомендуется увеличить сопротивление паропроницанию R_п или проверить расположение пароизоляции.`
        : `Вывод по Варианту 2 (с пароизоляцией): При наличии расчетного слоя пароизоляции во всех сечениях ${elementDesc} выполняется условие e_x ≤ E_x — образование конденсата полностью исключено.`;
    } else {
      conclusionText = !hasCond && isProtected
        ? hasVbPt
          ? `Вывод: При наличии расчетного слоя пароизоляции во всех сечениях ${elementDesc} выполняется условие e_x ≤ E_x — образование конденсата полностью исключено.`
          : `Вывод: Во всех расчетных сечениях ${elementDesc} выполняется условие e_x ≤ E_x — конденсация водяного пара в толще конструкции отсутствует, устройство дополнительной пароизоляции не требуется.`
        : `Вывод: В толще ${elementDesc} возникает зона возможной конденсации (e_x ≥ E_x) — требуется самостоятельный ввод пароизоляционного слоя с теплой стороны утеплителя (СП 2.04.01-2020 п. 10.6; предпочтительно задать свою пароизоляцию).`;
    }

    return [
      pTableCaption(caption),
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        layout: TableLayoutType.FIXED,
        borders: TABLE_BORDERS,
        rows: [
          new TableRow({
            tableHeader: true,
            cantSplit: true,
            children: [
              makeCell('Сечение', { header: true, widthPct: 16 }),
              makeCell('Температура t_x, °C', { header: true, widthPct: 24 }),
              makeCell('Максимальное парциальное давление E_x, Па', { header: true, widthPct: 32 }),
              makeCell('Парциальное давление e_x, Па', { header: true, widthPct: 28 }),
            ],
          }),
          ...innerPts.map((pt, idx) => {
            const label = `${idx + 1}${pt.isVaporBarrier ? ' (ПИ)' : pt.isInsulationMidpoint ? ' (сер.)' : ''}`;
            const isCond = pt.delta_margin < 0;
            return new TableRow({
              cantSplit: true,
              children: [
                makeCell(label, { bold: Boolean(pt.isVaporBarrier || isCond), sizePt: 10.5 }),
                makeCell(fmtNum(pt.temp_heating, tempDec), { sizePt: 10.5 }),
                makeCell(fmtNum(pt.E_sat, 1), { sizePt: 10.5 }),
                makeCell(fmtNum(pt.e_partial, 2), { bold: isCond, sizePt: 10.5 }),
              ],
            });
          }),
        ],
      }),
      pText(conclusionText, { sizePt: 12, spaceBeforeTwips: 80 }),
    ];
  };

  const children: (Paragraph | Table)[] = [];

  // =========================================================================
  // ТИТУЛЬНЫЙ ЛИСТ БНТУ (по образцу PDF стр. 1)
  // =========================================================================
  children.push(
    pText('МИНИСТЕРСТВО ОБРАЗОВАНИЯ РЕСПУБЛИКИ БЕЛАРУСЬ', {
      bold: false,
      sizePt: 13,
      align: AlignmentType.CENTER,
      indentFirstLineTwips: 0,
      spaceAfterTwips: 40,
      lineTwips: 280,
    }),
    pText('БЕЛОРУССКИЙ НАЦИОНАЛЬНЫЙ ТЕХНИЧЕСКИЙ УНИВЕРСИТЕТ', {
      bold: true,
      sizePt: 13,
      align: AlignmentType.CENTER,
      indentFirstLineTwips: 0,
      spaceAfterTwips: 60,
      lineTwips: 280,
    }),
    pText('Факультет энергетического строительства', {
      sizePt: 13,
      align: AlignmentType.CENTER,
      indentFirstLineTwips: 0,
      spaceAfterTwips: 40,
      lineTwips: 280,
    }),
    pText('Кафедра «Теплогазоснабжение и вентиляция»', {
      sizePt: 13,
      align: AlignmentType.CENTER,
      indentFirstLineTwips: 0,
      spaceAfterTwips: 900,
      lineTwips: 280,
    }),
    pText('КУРСОВАЯ РАБОТА', {
      bold: true,
      sizePt: 18,
      align: AlignmentType.CENTER,
      indentFirstLineTwips: 0,
      spaceBeforeTwips: 420,
      spaceAfterTwips: 120,
      lineTwips: 280,
    }),
    pText('по дисциплине «Строительная теплофизика»', {
      bold: false,
      sizePt: 14,
      align: AlignmentType.CENTER,
      indentFirstLineTwips: 0,
      spaceAfterTwips: 120,
      lineTwips: 280,
    }),
    pText('Теплотехнический расчёт наружных ограждений здания', {
      bold: true,
      sizePt: 14,
      align: AlignmentType.CENTER,
      indentFirstLineTwips: 0,
      spaceAfterTwips: 160,
      lineTwips: 280,
    }),
    pText(
      `Шифр задания: ${cipher.rawCipher}`,
      {
        sizePt: 12,
        align: AlignmentType.CENTER,
        indentFirstLineTwips: 0,
        spaceAfterTwips: 1100,
        lineTwips: 280,
      }
    ),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      layout: TableLayoutType.FIXED,
      borders: NO_BORDERS,
      rows: [
        new TableRow({
          children: [
            new TableCell({
              width: { size: 48, type: WidthType.PERCENTAGE },
              children: [new Paragraph({ children: [] })],
            }),
            new TableCell({
              width: { size: 52, type: WidthType.PERCENTAGE },
              children: [
                pText(`Выполнил: студент группы ${cipher.groupName || '11004224'}`, {
                  sizePt: 12,
                  align: AlignmentType.LEFT,
                  indentFirstLineTwips: 0,
                  spaceAfterTwips: 20,
                  lineTwips: 280,
                }),
                pText(`${cipher.studentName || '________________________'}`, {
                  sizePt: 12,
                  align: AlignmentType.LEFT,
                  indentFirstLineTwips: 0,
                  spaceAfterTwips: 180,
                  lineTwips: 280,
                }),
                pText('Проверил: доцент, к. т. н.', {
                  sizePt: 12,
                  align: AlignmentType.LEFT,
                  indentFirstLineTwips: 0,
                  spaceAfterTwips: 20,
                  lineTwips: 280,
                }),
                pText(cipher.reviewerName || 'Крутилин Антон Борисович', {
                  sizePt: 12,
                  align: AlignmentType.LEFT,
                  indentFirstLineTwips: 0,
                  spaceAfterTwips: 40,
                  lineTwips: 280,
                }),
              ],
            }),
          ],
        }),
      ],
    }),
    pText(`Минск ${new Date().getFullYear()}`, {
      bold: false,
      sizePt: 13,
      align: AlignmentType.CENTER,
      indentFirstLineTwips: 0,
      spaceBeforeTwips: 1400,
    }),
    new Paragraph({ children: [new PageBreak()] })
  );

  // =========================================================================
  // ВВЕДЕНИЕ
  // =========================================================================
  children.push(
    pHeading('ВВЕДЕНИЕ', 1),
    pText(
      `В настоящей курсовой работе выполнен теплотехнический и тепловлажностный расчет наружных ограждающих конструкций многоэтажного здания (${internalConditions.buildingTypeName}, количество этажей N = ${cipher.floorsCount}, расчетная высота здания H = ${fmtNum(win.H_building, 2)} м) для климатических условий пункта строительства — г. ${climate.name} (${climate.region}).`
    ),
    pText(
      'Все расчеты выполнены в соответствии с действующими техническими нормативными правовыми актами Республики Беларусь: СП 2.04.01-2020 «Строительная теплотехника», СН 2.04.02-2020 «Здания и сооружения. Энергетическая эффективность», СП 2.04.04-2026 «Строительная климатология», СТБ 939-2013 «Окна и балконные двери для зданий и сооружений», а также учебно-методическим пособием БНТУ (А. С. Шибеко, 2018).'
    )
  );

  // =========================================================================
  // РАЗДЕЛ 1. ИСХОДНЫЕ КЛИМАТИЧЕСКИЕ И ТЕПЛОТЕХНИЧЕСКИЕ ДАННЫЕ (PDF стр. 5–6)
  // =========================================================================
  children.push(
    pHeading('1. ВЫБОР РАСЧЕТНЫХ ПАРАМЕТРОВ НАРУЖНОГО И ВНУТРЕННЕГО ВОЗДУХА', 1),
    pText(
      `Пункт строительства — г. ${climate.name} (ближайшая опорная метеостанция — ${climate.nearestStation}). Расчетные параметры наружного воздуха по СП 2.04.04-2026 сведены в таблицу 1.1.`
    ),
    pTableCaption('Таблица 1.1 – Расчетные параметры наружного воздуха'),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      layout: TableLayoutType.FIXED,
      borders: TABLE_BORDERS,
      rows: [
        new TableRow({
          tableHeader: true,
          cantSplit: true,
          children: [
            makeCell('Наименование параметра', { header: true, widthPct: 54 }),
            makeCell('Значение', { header: true, widthPct: 18 }),
            makeCell('Источник (СП 2.04.04-2026)', { header: true, widthPct: 28 }),
          ],
        }),
        ...[
          [
            'Температура воздуха наиболее холодных суток обеспеченностью 0,98, t_х.с^(0,98)',
            `${fmtNum(climate.t_coldest_day_098, 1)} °C`,
            'табл. 4.1',
          ],
          [
            'Температура воздуха наиболее холодных суток обеспеченностью 0,92, t_х.с^(0,92)',
            `${fmtNum(climate.t_coldest_day_092, 1)} °C`,
            'табл. 4.1',
          ],
          [
            'Температура воздуха наиболее холодной пятидневки обеспеченностью 0,92, t_х.5^(0,92)',
            `${fmtNum(climate.t_coldest_5days_092, 1)} °C`,
            'табл. 4.1',
          ],
          [
            'Средняя скорость ветра за три наиболее холодных месяца, v_ср',
            `${fmtNum(climate.wind_speed_winter, 1)} м/с`,
            'табл. 4.5',
          ],
          [
            'Средняя температура воздуха за отопительный период, t_н^(ср.от)',
            `${fmtNum(climate.t_heating_period, 1)} °C`,
            'табл. 4.2',
          ],
          [
            'Средняя относительная влажность воздуха за отопительный период, φ_н.от',
            `${fmtNum(climate.rh_heating_period, 0)} %`,
            'табл. 4.3',
          ],
        ].map(
          ([label, val, src]) =>
            new TableRow({
              cantSplit: true,
              children: [
                makeCell(label, { align: AlignmentType.LEFT, sizePt: 10.5 }),
                makeCell(val, { sizePt: 10.5 }),
                makeCell(src, { sizePt: 10.5 }),
              ],
            })
        ),
      ],
    }),
    pText(
      `Дополнительно для справки: продолжительность отопительного периода z_от = ${fmtNum(climate.duration_heating_period, 0)} сут., температура наиболее холодной пятидневки обеспеченностью 0,98 — t_х.5^(0,98) = ${fmtNum(climate.t_coldest_5days_098, 1)} °C, температура наиболее холодных трёх суток обеспеченностью 0,92 — t_х.тр.с^(0,92) = ${fmtNum(t_3days_092, 1)} °C (СП 2.04.01-2020, табл. 6.3).`
    ),
    pText(
      `Расчетные параметры внутреннего воздуха для здания «${internalConditions.buildingTypeName}» приведены в таблице 1.2.`
    ),
    pTableCaption('Таблица 1.2 – Расчетные параметры внутреннего воздуха'),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      layout: TableLayoutType.FIXED,
      borders: TABLE_BORDERS,
      rows: [
        new TableRow({
          tableHeader: true,
          cantSplit: true,
          children: [
            makeCell('Наименование параметра', { header: true, widthPct: 54 }),
            makeCell('Значение', { header: true, widthPct: 18 }),
            makeCell('Источник (СП 2.04.01-2020)', { header: true, widthPct: 28 }),
          ],
        }),
        ...[
          [
            'Расчетная температура внутреннего воздуха, t_в',
            `${fmtNum(internalConditions.t_v, 1)} °C`,
            'табл. 5.1',
          ],
          [
            'Расчетная относительная влажность внутреннего воздуха, φ_в',
            `${fmtNum(internalConditions.phi_v, 0)} %`,
            'табл. 5.1',
          ],
          [
            'Минимально допустимая температура воздуха в техподполье, t_п',
            `+${fmtNum(basement.t_p_min, 1)} °C`,
            'п. К.3',
          ],
          [
            'Нормируемый температурный перепад для наружных стен, Δt_в^нс',
            `${fmtNum(wall.delta_t_norm, 1)} °C`,
            'табл. 6.5',
          ],
          [
            'Нормируемый температурный перепад для покрытий (чердачных перекрытий), Δt_в^чп',
            `${fmtNum(roof.delta_t_norm, 1)} °C`,
            'табл. 6.5',
          ],
          [
            'Нормируемый температурный перепад для перекрытий над техподпольем, Δt_в^п',
            `${fmtNum(basement.delta_t_floor_norm, 1)} °C`,
            'табл. 6.5',
          ],
        ].map(
          ([label, val, src]) =>
            new TableRow({
              cantSplit: true,
              children: [
                makeCell(label, { align: AlignmentType.LEFT, sizePt: 10.5 }),
                makeCell(val, { sizePt: 10.5 }),
                makeCell(src, { sizePt: 10.5 }),
              ],
            })
        ),
      ],
    }),
    pText(
      `Нормативные сопротивления теплопередаче по табл. 5.1 СН 2.04.02-2020: для наружных стен R_т.норм = ${fmtNum(rNormWall, 2)} м²·°C/Вт; для покрытий R_т.норм = ${fmtNum(rNormRoof, 2)} м²·°C/Вт; для перекрытий над техподпольем R_т.норм = ${fmtNum(rNormBasement, 2)} м²·°C/Вт. Влажностный режим помещений — ${internalConditions.humidityRegimeName.toLowerCase()}, зона влажности — ${internalConditions.zone}. По таблице 5.2 СП 2.04.01-2020 для наружных стен и покрытия приняты условия эксплуатации «${internalConditions.exploitationConditions}», а для перекрытия над техническим подпольем (ПТП) согласно Примечанию к таблице 5.2 — условия эксплуатации «${internalConditions.basementExploitationConditions}» (λ_ут.ПТП = ${fmtTrim(basement.insulationLambda, 4)} Вт/(м·°C)).`
    ),
    ...pFormula(
      `E_в = ${fmtNum(internalConditions.E_v, 2)} Па;   e_в = (E_в · φ_в) / 100 = (${fmtNum(internalConditions.E_v, 2)} · ${fmtNum(internalConditions.phi_v, 0)}) / 100 = ${fmtNum(internalConditions.e_v, 2)} Па;   t_р = ${fmtNum(internalConditions.dew_point, 2)} °C`,
      '(1.1)'
    )
  );

  // =========================================================================
  // РАЗДЕЛ 2. НАРУЖНАЯ СТЕНА (PDF стр. 8–14)
  // =========================================================================
  children.push(
    pHeading(`2. ТЕПЛОТЕХНИЧЕСКИЙ РАСЧЕТ НАРУЖНОЙ СТЕНЫ (${wall.construction.id})`, 1),
    pHeading('2.1. Подбор толщины утеплителя наружной стены', 2),
    pText(
      `Конструкция наружной стены ${wall.construction.id} (${wall.construction.typeName}, тип «${wall.construction.type}», повышающий коэффициент n = ${fmtNum(wall.construction.increasingFactor_n, 2)}) состоит из следующих слоев (от внутренней поверхности к наружной):`
    ),
    ...makeLayerCompositionList(wall.layers),
    ...(await makeDrawingBlocks(
      generateWallDrawingSvg(calc),
      `Рисунок 2.1 – Конструкция наружной стены ${wall.construction.id}`,
      680,
      290
    )),
    ...makeMaterialsWordTable(
      `Таблица 2.1 – Теплотехнические характеристики материалов наружной стены`,
      wall.layers,
      internalConditions.exploitationConditions
    ),
    pText('Требуемое приведенное сопротивление теплопередаче наружной стены:'),
    ...pFormula(
      `R_пр = R_т.норм · n = ${fmtNum(rNormWall, 2)} · ${fmtNum(wall.construction.increasingFactor_n, 2)} = ${fmtNum(wall.R_required, 2)} м²·°C/Вт`,
      '(2.1)'
    ),
    pText('Общее термическое сопротивление многослойного ограждения определяется по формуле:'),
    ...pFormula(
      `R_т = 1/α_в + Σ_{i=1}^m (δ_i / λ_i) + 1/α_н`,
      '(2.2)',
      `Сопротивление теплопередаче без утеплителя: R_без.ут = 1/${fmtTrim(wallAlphaV, 1)} + ${wallRNonInsExpr} + 1/${fmtTrim(wallAlphaN, 1)} = ${fmtNum(wall.R_without_insulation, 3)} м²·°C/Вт.`
    ),
    pText('Необходимая расчетная толщина слоя утеплителя:'),
    ...pFormula(
      `δ_ут = λ_ут · (R_пр − 1/α_в − Σ(δ_i / λ_i) − 1/α_н) = ${fmtTrim(activeWallLambda, 4)} · (${fmtNum(wall.R_required, 2)} − ${fmtNum(wall.R_without_insulation, 3)}) = ${fmtNum(wall.delta_insulation_calc, 3)} м`,
      '(2.3)',
      `Принимаем конструктивно толщину утеплителя «${wall.insulation.name}» δ_ут = ${fmtNum(wall.delta_insulation_adopted, 3)} м (${Math.round(wall.delta_insulation_adopted * 1000)} мм).`
    ),
    ...pFormula(
      `R_0 = 1/${fmtTrim(wallAlphaV, 1)} + ${wall.layers.map((l) => `${fmtTrim(l.thickness, 4)}/${fmtTrim(l.lambda, 4)}`).join(' + ')} + 1/${fmtTrim(wallAlphaN, 1)} = ${fmtNum(wall.R_total, 2)} м²·°C/Вт ≥ R_пр = ${fmtNum(wall.R_required, 2)} м²·°C/Вт`,
      '(2.3а)'
    ),
    pHeading('2.2. Проверка температуры внутренней поверхности наружной стены', 2),
    ...pFormula(
      `D = Σ_{i=1}^n R_i · s_i = ${wallDExpr} = ${fmtNum(wall.thermalInertia_D, 2)}`,
      '(2.4)',
      `Показатель тепловой инерции D = ${fmtNum(wall.thermalInertia_D, 2)} (${wall.designTempRule} → расчетная температура наружного воздуха t_н = ${fmtNum(wall.design_t_out, 1)} °C).`
    ),
    ...pFormula(
      `τ_в = t_в − ((t_в − t_н) / R_0) · (1 / α_в) = ${fmtTrim(internalConditions.t_v, 1)} − ((${fmtTrim(internalConditions.t_v, 1)} − (${fmtTrim(wall.design_t_out, 1)})) / ${fmtNum(wall.R_total, 2)}) · (1 / ${fmtTrim(wallAlphaV, 1)}) = ${fmtNum(wall.tau_v_min, 2)} °C`,
      '(2.5)',
      `Температурный перепад Δt_в = t_в − τ_в = ${fmtTrim(internalConditions.t_v, 1)} − ${fmtNum(wall.tau_v_min, 2)} = ${fmtNum(wall.delta_t_actual, 2)} °C ≤ Δt_в^нс = ${fmtNum(wall.delta_t_norm, 1)} °C; τ_в = ${fmtNum(wall.tau_v_min, 2)} °C ${wall.tau_v_min > wall.dew_point ? '>' : '≤'} t_р = ${fmtNum(wall.dew_point, 2)} °C.`
    ),
    pHeading('2.3. Проверка влажностного режима наружной стены (метод К. Ф. Фокина)', 2),
    ...pFormula(
      `t_x = t_в − ((t_в − t_н^ср.от) / R_0) · (1/α_в + Σ_{i=1}^x R_i)`,
      '(2.6)'
    ),
    ...pFormula(
      `e_в = (E_в · φ_в) / 100 = (${fmtNum(internalConditions.E_v, 2)} · ${fmtNum(internalConditions.phi_v, 0)}) / 100 = ${fmtNum(internalConditions.e_v, 2)} Па`,
      '(2.7)'
    ),
    ...pFormula(
      `e_н^ср.от = (E_н^ср.от · φ_н.от) / 100 = (${fmtNum(E_n_ot, 1)} · ${fmtNum(climate.rh_heating_period, 0)}) / 100 = ${fmtNum(e_n_ot, 2)} Па`,
      '(2.8)'
    ),
    ...pFormula(
      `R_п = 1/β_в + Σ_{i=1}^n (δ_i / μ_i) + 1/β_н = 1/37 + ${buildRpSumExpr(wall.layers)} + 1/77 = ${fmtNum(wall.total_R_p, 2)} м²·ч·Па/мг`,
      '(2.9)'
    ),
    ...pFormula(
      `e_x = e_в − ((e_в − e_н^ср.от) / R_п) · (1/β_в + Σ_{i=1}^x (δ_i / μ_i))`,
      '(2.10)'
    ),
    ...(showWallDual
      ? (() => {
          const wallNoVb = wall.vaporBarrier && noVbCalc ? noVbCalc.wall : wall.unprotectedVariant!;
          const wallNoVbR = 'R_total' in wallNoVb ? wallNoVb.R_total : wall.R_total;
          const wallNoVbRp = wallNoVb.total_R_p;
          const wallWithVb = wall.vaporBarrier ? wall : (wall.protectedVariant ?? wall);
          const wallWithVbR = 'R_total' in wallWithVb ? wallWithVb.R_total : wall.R_total;
          const wallWithVbRp = wallWithVb.total_R_p;
          const vbDesc = wall.vaporBarrier
            ? `${wall.vaporBarrier.name} (δ = ${fmtTrim(wall.vaporBarrier.thicknessMm, 2)} мм, R_п = ${fmtTrim(wall.vaporBarrier.R_p, 3)} м²·ч·Па/мг; ${wall.vaporBarrier.placementLabel})`
            : 'расчётный слой пароизоляции';
          return [
            pHeading('2.3.1. Вариант 1 — Расчет влажностного режима наружной стены БЕЗ пароизоляции', 3),
            ...pFormula(
              `R_п^(без ПИ) = 1/37 + ${buildRpSumExpr(wallNoVb.layers)} + 1/77 = ${fmtNum(wallNoVbRp, 2)} м²·ч·Па/мг`,
              '(2.9а)'
            ),
            ...makeStepByStepMoistureEquations(
              wallNoVb.crossSectionProfile,
              internalConditions.t_v,
              climate.t_heating_period,
              wallNoVbR,
              internalConditions.e_v,
              e_n_ot,
              wallNoVbRp,
              '2а'
            ),
            ...makeProfileWordTable(
              'Таблица 2.2а – Расчетные значения температур и парциальных давлений по сечениям наружной стены БЕЗ пароизоляции (Вариант 1)',
              wallNoVb.crossSectionProfile,
              false,
              'наружной стены',
              'without_vb'
            ),
            pHeading('2.3.2. Вариант 2 — Повторный расчет влажностного режима наружной стены С пароизоляцией', 3),
            pText(`Принятая пароизоляция: ${vbDesc}.`),
            ...pFormula(
              `R_п^(с ПИ) = 1/37 + ${buildRpSumExpr(wallWithVb.layers)} + 1/77 = ${fmtNum(wallWithVbRp, 2)} м²·ч·Па/мг`,
              '(2.9б)'
            ),
            ...makeStepByStepMoistureEquations(
              wallWithVb.crossSectionProfile,
              internalConditions.t_v,
              climate.t_heating_period,
              wallWithVbR,
              internalConditions.e_v,
              e_n_ot,
              wallWithVbRp,
              '2'
            ),
            ...makeProfileWordTable(
              'Таблица 2.2б – Расчетные значения температур и парциальных давлений по сечениям наружной стены С пароизоляцией (Вариант 2)',
              wallWithVb.crossSectionProfile,
              true,
              'наружной стены',
              'with_vb'
            ),
          ];
        })()
      : [
          ...makeStepByStepMoistureEquations(
            wall.crossSectionProfile,
            internalConditions.t_v,
            climate.t_heating_period,
            wall.R_total,
            internalConditions.e_v,
            e_n_ot,
            wall.total_R_p,
            '2'
          ),
          ...makeProfileWordTable(
            'Таблица 2.2 – Расчетные значения температур и парциальных давлений по сечениям наружной стены',
            wall.crossSectionProfile,
            !wall.condensationRisk,
            'наружной стены',
            'single'
          ),
        ]),
    ...(showWallDual && noVbCalc
      ? [
          ...(await makeDrawingBlocks(
            generateMoistureRegimeGraphSvg(noVbCalc, 'wall', 'БЕЗ пароизоляции'),
            `Рисунок 2.2а – График распределения температур t, давлений насыщенного E и водяного пара e по сечению наружной стены ${wall.construction.id} БЕЗ пароизоляции${noVbCalc.wall.condensationRisk ? ' (с зоной конденсации)' : ''}`,
            760,
            430
          )),
          ...(await makeDrawingBlocks(
            generateMoistureRegimeGraphSvg(calc, 'wall', 'С пароизоляцией'),
            `Рисунок 2.2б – График распределения температур t, давлений насыщенного E и водяного пара e по сечению наружной стены ${wall.construction.id} С пароизоляцией${!wall.condensationRisk ? ' (без конденсации)' : ''}`,
            760,
            430
          )),
        ]
      : await makeDrawingBlocks(
          generateMoistureRegimeGraphSvg(calc, 'wall'),
          `Рисунок 2.2 – График распределения температур t, давлений насыщенного E и водяного пара e по сечению наружной стены ${wall.construction.id}`,
          760,
          430
        ))
  );

  // =========================================================================
  // РАЗДЕЛ 3. ПОКРЫТИЕ / ЧЕРДАЧНОЕ ПЕРЕКРЫТИЕ (PDF стр. 16–22)
  // =========================================================================
  const roofTitleLower =
    roof.construction.kind === 'чердачное'
      ? 'чердачного перекрытия'
      : roof.construction.kind === 'над_проездом'
      ? 'перекрытия над проездом'
      : 'покрытия';

  children.push(
    pHeading(`3. ТЕПЛОТЕХНИЧЕСКИЙ РАСЧЕТ ПОКРЫТИЯ (${roof.construction.id})`, 1),
    pHeading('3.1. Приведение сечения многопустотной плиты и подбор толщины утеплителя', 2),
    pText(
      `Конструкция ${roofTitleLower} ${roof.construction.id} (${roof.construction.name}, повышающий коэффициент n = ${fmtNum(roof.construction.increasingFactor_n, 2)}) включает многопустотную железобетонную плиту высотой h = ${roof.hollowCore.height} мм с круглыми пустотами диаметром d = ${roof.hollowCore.voidDiameter} мм и шагом b = ${roof.hollowCore.spacing} мм. Состав слоев (снизу вверх):`
    ),
    ...makeLayerCompositionList(roof.layers),
    ...(await makeDrawingBlocks(
      generateRoofDrawingSvg(calc),
      `Рисунок 3.1 – Конструкция ${roofTitleLower} ${roof.construction.id} с многопустотной железобетонной плитой`,
      680,
      310
    )),
    ...makeMaterialsWordTable(
      `Таблица 3.1 – Теплотехнические характеристики материалов ${roofTitleLower}`,
      roof.layers,
      internalConditions.exploitationConditions
    ),
    pText(
      'Для определения приведенного термического сопротивления многопустотной железобетонной плиты круглые пустоты диаметром d приводятся к равновеликому по площади квадратному сечению со стороной a (рисунок 3.2).'
    ),
    ...(await makeDrawingBlocks(
      generateHollowCoreConversionDrawingSvg(calc),
      'Рисунок 3.2 – Характерное (а) и расчетное (б) сечение многопустотной плиты',
      680,
      262
    )),
    ...pFormula(
      `a = √((π · d²) / 4) = √((3,1416 · ${fmtTrim(roof.hollowCore.voidDiameter / 1000, 3)}²) / 4) = ${fmtNum(roof.hollowCore.a_eq, 4)} м`,
      '(3.1)',
      `Тогда ширина сплошного участка b_1 = b − a = ${fmtTrim(roof.hollowCore.spacing / 1000, 3)} − ${fmtNum(roof.hollowCore.a_eq, 4)} = ${fmtNum(roof.hollowCore.b_rib, 4)} м (${Math.round(roof.hollowCore.b_rib * 1000)} мм), а приведенная толщина верхней и нижней полок δ_п = (h − a) / 2 = (${fmtTrim(roof.hollowCore.height / 1000, 3)} − ${fmtNum(roof.hollowCore.a_eq, 4)}) / 2 = ${fmtNum(roof.hollowCore.delta_flange_eq, 4)} м (${fmtNum(roof.hollowCore.delta_flange_eq * 1000, 1)} мм).`
    ),
    ...pFormula(
      `R_1 = δ_1 / λ_1 = ${fmtTrim(roof.hollowCore.height / 1000, 3)} / ${fmtNum(concreteLambda, 2)} = ${fmtNum(roof.hollowCore.R_1_rib, 4)} м²·°C/Вт`,
      '(3.2)'
    ),
    ...pFormula(
      `R_2 = (2 · δ_п) / λ_1 + R_звп = (2 · ${fmtNum(roof.hollowCore.delta_flange_eq, 4)}) / ${fmtNum(concreteLambda, 2)} + ${fmtNum(rZvpW, 2)} = ${fmtNum(roof.hollowCore.R_2_void, 4)} м²·°C/Вт`,
      '(3.3)',
      `где R_звп = ${fmtNum(rZvpW, 2)} м²·°C/Вт — термическое сопротивление замкнутой воздушной прослойки по табл. Д.1 СП 2.04.01-2020.`
    ),
    ...pFormula(
      `R_пл = (F_1 + F_2) / (F_1 / R_1 + F_2 / R_2) = (${fmtNum(roof.hollowCore.b_rib, 4)} + ${fmtNum(roof.hollowCore.a_eq, 4)}) / (${fmtNum(roof.hollowCore.b_rib, 4)} / ${fmtNum(roof.hollowCore.R_1_rib, 4)} + ${fmtNum(roof.hollowCore.a_eq, 4)} / ${fmtNum(roof.hollowCore.R_2_void, 4)}) = ${fmtNum(roof.hollowCore.R_slab, 3)} м²·°C/Вт`,
      '(3.4)'
    ),
    ...pFormula(
      `R_пр = R_т.норм · n = ${fmtNum(rNormRoof, 2)} · ${fmtNum(roof.construction.increasingFactor_n, 2)} = ${fmtNum(roof.R_required, 2)} м²·°C/Вт`,
      '(3.5)'
    ),
    ...pFormula(
      `δ_ут = λ_ут · (R_пр − 1/α_в − R_пл${roofNonInsNonSlab.length > 0 ? ' − ' + roofNonInsNonSlab.map((l) => `${fmtTrim(l.thickness, 4)}/${fmtTrim(l.lambda, 4)}`).join(' − ') : ''} − 1/α_н) = ${fmtTrim(activeRoofLambda, 4)} · (${fmtNum(roof.R_required, 2)} − ${fmtNum(roof.R_without_insulation, 3)}) = ${fmtNum(roof.delta_insulation_calc, 3)} м`,
      '(3.6)',
      `Сопротивление без утеплителя R_без.ут = ${fmtNum(roof.R_without_insulation, 3)} м²·°C/Вт. Принимаем толщину утеплителя δ_ут = ${fmtNum(roof.delta_insulation_adopted, 3)} м (${Math.round(roof.delta_insulation_adopted * 1000)} мм).`
    ),
    ...pFormula(
      `R_0^ф = 1/${fmtTrim(roofAlphaV, 1)} + ${roof.layers
        .flatMap((l) => {
          if (l.isHollowSlab || l.name.toLowerCase().includes('плита')) {
            const flExpr = `${fmtNum(roof.hollowCore.delta_flange_actual, 3)}/${fmtTrim(roof.hollowCore.concreteLambda, 2)}`;
            return [flExpr, `${fmtNum(rZvpW, 2)}`, flExpr];
          }
          if (l.isAirGap || l.materialName.toLowerCase().includes('воздушная прослойка')) {
            return [`${fmtNum(l.R, 2)}`];
          }
          return [`${fmtNum(l.thickness, 3)}/${fmtTrim(l.lambda, 4)}`];
        })
        .join(' + ')} + 1/${fmtTrim(roofAlphaN, 1)} = ${fmtNum(roofVoidR, 2)} м²·°C/Вт ≥ R_пр = ${fmtNum(roof.R_required, 2)} м²·°C/Вт`,
      '(3.6а)',
      `Приведенное сопротивление через пустоту R_0^ф определено с учетом R_в.п = ${fmtNum(rZvpW, 2)} м²·°C/Вт по табл. Д.1 СП 2.04.01-2020 (с приведенным R_пл: R_0 = ${fmtNum(roof.R_total, 2)} м²·°C/Вт).`
    ),
    pHeading('3.2. Проверка температуры внутренней поверхности покрытия (сечение по пустоте)', 2),
    ...pFormula(
      `D = Σ_{i=1}^n R_i · s_i = ${roofDExpr} = ${fmtNum(roof.thermalInertia_D_void, 2)}`,
      '(3.7)',
      `Показатель тепловой инерции (без учета воздушной прослойки) D = ${fmtNum(roof.thermalInertia_D_void, 2)} (${roof.designTempRule} → t_н = ${fmtNum(roof.design_t_out, 1)} °C).`
    ),
    ...pFormula(
      `τ_в = t_в − ((t_в − t_н) / R_0^ф) · (1 / α_в) = ${fmtTrim(internalConditions.t_v, 1)} − ((${fmtTrim(internalConditions.t_v, 1)} − (${fmtTrim(roof.design_t_out, 1)})) / ${fmtNum(roofVoidR, 2)}) · (1 / ${fmtTrim(roofAlphaV, 1)}) = ${fmtNum(roof.voidSection.tau_v_steady, 2)} °C`,
      '(3.8)',
      `Температурный перепад Δt_в = ${fmtNum(roof.delta_t_actual, 2)} °C ≤ Δt_в^чп = ${fmtNum(roof.delta_t_norm, 1)} °C; τ_в = ${fmtNum(roof.voidSection.tau_v_steady, 2)} °C > t_р = ${fmtNum(roof.dew_point, 2)} °C.`
    ),
    pHeading('3.3. Проверка влажностного режима покрытия (сечение по пустоте)', 2),
    ...pFormula(
      `t_x = t_в − ((t_в − t_н^ср.от) / R_0^ф) · (1/α_в + Σ_{i=1}^x R_i)`,
      '(3.9)'
    ),
    ...pFormula(
      `R_п = 1/β_в + Σ_{i=1}^n (δ_i / μ_i) + 1/β_н = 1/37 + ${buildRpSumExpr(roof.layers, roof.hollowCore)} + 1/77 = ${fmtNum(roof.total_R_p, 2)} м²·ч·Па/мг`,
      '(3.10)',
      `Принято для замкнутой воздушной прослойки: ${roof.hollowCore.airGapMuMode === 'mu_1' ? 'μ_возд = 1 мг/(м·ч·Па)' : 'R_п.возд = 0 по СП 2.04.01-2020'}.`
    ),
    ...pFormula(
      `e_x = e_в − ((e_в − e_н^ср.от) / R_п) · (1/β_в + Σ_{i=1}^x (δ_i / μ_i))`,
      '(3.11)'
    ),
    ...(showRoofDual
      ? (() => {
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
          const roofWithVbSec = roof.vaporBarrier ? roof.voidSection : (roof.protectedVoidSection ?? roof.voidSection);
          const roofWithVbR = roofWithVbSec.R_total_section;
          const roofWithVbRp = roof.vaporBarrier
            ? roof.total_R_p
            : roof.protectedVoidSection?.total_Rp ?? roof.total_R_p;
          const roofVbDesc = roof.vaporBarrier
            ? `${roof.vaporBarrier.name} (δ = ${fmtTrim(roof.vaporBarrier.thicknessMm, 2)} мм, R_п = ${fmtTrim(roof.vaporBarrier.R_p, 3)} м²·ч·Па/мг; ${roof.vaporBarrier.placementLabel})`
            : 'расчётный слой пароизоляции';
          return [
            pHeading('3.3.1. Вариант 1 — Расчет влажностного режима покрытия БЕЗ пароизоляции', 3),
            ...pFormula(
              `R_п^(без ПИ) = 1/37 + ${buildRpSumExpr(roofNoVbLayers, roof.hollowCore)} + 1/77 = ${fmtNum(roofNoVbRp, 2)} м²·ч·Па/мг`,
              '(3.10а)'
            ),
            ...makeStepByStepMoistureEquations(
              roofNoVbSec.crossSectionProfile,
              internalConditions.t_v,
              climate.t_heating_period,
              roofNoVbR,
              internalConditions.e_v,
              e_n_ot,
              roofNoVbRp,
              '3а'
            ),
            ...makeProfileWordTable(
              `Таблица 3.2а – Расчетные значения температур и парциальных давлений по сечениям ${roofTitleLower} БЕЗ пароизоляции (Вариант 1)`,
              roofNoVbSec.crossSectionProfile,
              false,
              roofTitleLower,
              'without_vb'
            ),
            pHeading('3.3.2. Вариант 2 — Повторный расчет влажностного режима покрытия С пароизоляцией', 3),
            pText(`Принятая пароизоляция: ${roofVbDesc}.`),
            ...pFormula(
              `R_п^(с ПИ) = 1/37 + ${buildRpSumExpr(roof.layers, roof.hollowCore)} + 1/77 = ${fmtNum(roofWithVbRp, 2)} м²·ч·Па/мг`,
              '(3.10б)'
            ),
            ...makeStepByStepMoistureEquations(
              roofWithVbSec.crossSectionProfile,
              internalConditions.t_v,
              climate.t_heating_period,
              roofWithVbR,
              internalConditions.e_v,
              e_n_ot,
              roofWithVbRp,
              '3'
            ),
            ...makeProfileWordTable(
              `Таблица 3.2б – Расчетные значения температур и парциальных давлений по сечениям ${roofTitleLower} С пароизоляцией (Вариант 2)`,
              roofWithVbSec.crossSectionProfile,
              true,
              roofTitleLower,
              'with_vb'
            ),
          ];
        })()
      : [
          ...makeStepByStepMoistureEquations(
            roofVoidProfile,
            internalConditions.t_v,
            climate.t_heating_period,
            roofVoidR,
            internalConditions.e_v,
            e_n_ot,
            roof.total_R_p,
            '3'
          ),
          ...makeProfileWordTable(
            `Таблица 3.2 – Расчетные значения температур и парциальных давлений по сечениям ${roofTitleLower} (сечение по пустоте)`,
            roofVoidProfile,
            !roof.voidSection.condensationRisk,
            roofTitleLower,
            'single'
          ),
        ]),
    ...(showRoofDual && noVbCalc
      ? [
          ...(await makeDrawingBlocks(
            generateMoistureRegimeGraphSvg(noVbCalc, 'roof', 'БЕЗ пароизоляции'),
            `Рисунок 3.3а – График распределения температур t, давлений насыщенного E и водяного пара e по сечению ${roofTitleLower} ${roof.construction.id} БЕЗ пароизоляции${noVbCalc.roof.moistureCondensationRisk ? ' (с зоной конденсации)' : ''}`,
            760,
            430
          )),
          ...(await makeDrawingBlocks(
            generateMoistureRegimeGraphSvg(calc, 'roof', 'С пароизоляцией'),
            `Рисунок 3.3б – График распределения температур t, давлений насыщенного E и водяного пара e по сечению ${roofTitleLower} ${roof.construction.id} С пароизоляцией${!roof.moistureCondensationRisk ? ' (без конденсации)' : ''}`,
            760,
            430
          )),
        ]
      : await makeDrawingBlocks(
          generateMoistureRegimeGraphSvg(calc, 'roof'),
          `Рисунок 3.3 – График распределения температур t, давлений насыщенного E и водяного пара e по сечению ${roofTitleLower} ${roof.construction.id}`,
          760,
          430
        ))
  );

  // =========================================================================
  // РАЗДЕЛ 4. ПЕРЕКРЫТИЕ НАД ТЕХНИЧЕСКИМ ПОДПОЛЬЕМ (СП 2.04.01-2020, ПРИЛ. К.1)
  // =========================================================================
  const tb = basement.thermalBalance;
  const rBezUtSymbolic = basement.R_without_ins_symbolic.replace(/R_без ут/g, 'R_без.ут');
  const rBezUtSubstituted = basement.R_without_ins_substituted.replace(/R_без ут/g, 'R_без.ут');
  const deltaInsSymbolic = basement.delta_ins_symbolic.replace(/R_без ут/g, 'R_без.ут');
  const deltaInsSubstituted = basement.delta_ins_substituted.replace(/R_без ут/g, 'R_без.ут');

  children.push(
    pHeading(`4. ТЕПЛОВОЙ БАЛАНС И ВЛАЖНОСТНЫЙ РЕЖИМ ТЕХНИЧЕСКОГО ПОДПОЛЬЯ (${basement.construction.id})`, 1),
    pText(
      `Перекрытие над техническим подпольем ${basement.construction.id} (${basement.construction.name}, условия эксплуатации «${internalConditions.basementExploitationConditions}» по Примечанию к табл. 5.2 СП 2.04.01-2020) рассчитывается с коэффициентами теплоотдачи α_в.п = ${fmtTrim(basement.alpha_v, 1)} Вт/(м²·°C) и α_п = ${fmtTrim(basement.alpha_n, 1)} Вт/(м²·°C) (${basement.alpha_n_label}). Тепловой баланс выполнен по СП 2.04.01-2020 (Приложение К.1): приведенный прямоугольник плана ${fmtNum(tb.longSide, 1)} × ${fmtNum(tb.shortSide, 2)} м (F_пер = ${fmtNum(tb.floorArea, 1)} м²), 4 зоны пола по грунту (начало 1-й зоны по стене: ${tb.zone1WallHeightLabel}, h_1.ст = ${fmtNum(tb.zone1WallHeight, 2)} м → w_1 = ${fmtNum(tb.zones[0]?.floorStripWidth ?? 0, 2)} м), наружные стены цоколя (h_цок.ср = ${fmtNum(tb.h_plinth_avg, 2)} м, F_цок = ${fmtNum(tb.area_plinth, 2)} м², R_цок = ${fmtNum(tb.R_plinth, 2)} м²·°C/Вт, α_в.цок = ${fmtTrim(basement.alpha_v_plinth, 1)}, α_н.цок = ${fmtTrim(basement.alpha_n_plinth, 1)}) и цилиндрические инженерные сети подвала (СО, ГВС, ТС).${
        basement.vaporBarrier
          ? ` В конструкции ПТП предусмотрена пароизоляция: ${basement.vaporBarrier.name} (δ = ${fmtTrim(basement.vaporBarrier.thicknessMm, 2)} мм, R_п = ${fmtTrim(basement.vaporBarrier.R_p, 3)} м²·ч·Па/мг; расположение: ${basement.vaporBarrier.placementLabel}).`
          : ''
      }`
    ),
    ...makeLayerCompositionList(basement.layers),
    ...(await makeDrawingBlocks(
      generateBasementSlabDrawingSvg(calc),
      `Рисунок 4.1 – Конструкция перекрытия над техническим подпольем ${basement.construction.id}`,
      680,
      265
    )),
    ...makeMaterialsWordTable(
      `Таблица 4.1 – Теплотехнические характеристики материалов перекрытия над техподпольем`,
      basement.layers,
      internalConditions.basementExploitationConditions
    ),
    pHeading('4.1. Геометрические характеристики подвала, зон пола по грунту и теплотехнический расчет перекрытия', 2),
    ...(await makeDrawingBlocks(
      generateBasementPlanZonesSvg(calc),
      'Рисунок 4.2 – Приведенный план подвала L × B, отметки цоколя и 4 зоны пола по грунту',
      680,
      265
    )),
    ...pFormula(
      tb.dimensionInputMode === 'two_sides'
        ? `F_пер = L · B = ${fmtNum(tb.longSide, 1)} · ${fmtNum(tb.shortSide, 2)} = ${fmtNum(tb.floorArea, 1)} м²;   V_п = F_пер · H_под = ${fmtNum(tb.floorArea, 1)} · ${fmtNum(tb.basementHeight, 2)} = ${fmtNum(tb.volume, 1)} м³;   h_цок.ср = ${fmtNum(tb.h_plinth_avg, 2)} м;   F_цок = ${fmtNum(tb.area_plinth, 2)} м²`
        : `B = F_пер / L = ${fmtNum(tb.floorArea, 1)} / ${fmtNum(tb.longSide, 1)} = ${fmtNum(tb.shortSide, 2)} м;   V_п = F_пер · H_под = ${fmtNum(tb.floorArea, 1)} · ${fmtNum(tb.basementHeight, 2)} = ${fmtNum(tb.volume, 1)} м³;   h_цок.ср = ${fmtNum(tb.h_plinth_avg, 2)} м;   F_цок = ${fmtNum(tb.area_plinth, 2)} м²`,
      '(4.1)'
    ),
    ...pFormula(
      `G_вент = 0,28 · V_п · n_а · c_в · ρ_н = 0,28 · ${fmtNum(tb.volume, 1)} · ${fmtNum(tb.airExchangeRate, 2)} · 1,0 · ${fmtNum(tb.rho_out, 2)} = ${fmtNum(tb.G_vent, 2)} Вт/°C;   R_пол = ΣF_i / Σ(F_i / R_i) = ${fmtNum(tb.totalFloorGroundArea, 2)} / ${fmtNum(tb.sum_F_over_R_floor, 3)} = ${fmtNum(tb.R_floor_eq, 2)} м²·°C/Вт`,
      '(4.2)'
    ),
    pTableCaption('Таблица 4.2 – Расчет приведенного сопротивления теплопередаче пола по грунту по 4 зонам'),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      layout: TableLayoutType.FIXED,
      borders: TABLE_BORDERS,
      rows: [
        new TableRow({
          tableHeader: true,
          cantSplit: true,
          children: [
            makeCell('Зона', { header: true, sizePt: 9.5 }),
            makeCell('R_i, м²·°C/Вт', { header: true, sizePt: 9.5 }),
            makeCell('h_ст, м', { header: true, sizePt: 9.5 }),
            makeCell('w_i, м', { header: true, sizePt: 9.5 }),
            makeCell('F_стена, м²', { header: true, sizePt: 9.5 }),
            makeCell('F_пол, м²', { header: true, sizePt: 9.5 }),
            makeCell('F_i, м²', { header: true, sizePt: 9.5 }),
            makeCell('F_i / R_i, Вт/°C', { header: true, sizePt: 9.5 }),
          ],
        }),
        ...tb.zones.map(
          (z) =>
            new TableRow({
              cantSplit: true,
              children: [
                makeCell(`${z.zoneIndex}`, { sizePt: 9.5 }),
                makeCell(fmtNum(z.R_zone, 1), { sizePt: 9.5 }),
                makeCell(fmtNum(z.wallBandHeight, 2), { sizePt: 9.5 }),
                makeCell(fmtNum(z.floorStripWidth, 2), { sizePt: 9.5 }),
                makeCell(fmtNum(z.area_wall, 2), { sizePt: 9.5 }),
                makeCell(fmtNum(z.area_floor, 2), { sizePt: 9.5 }),
                makeCell(fmtNum(z.area_total, 2), { sizePt: 9.5 }),
                makeCell(fmtNum(z.F_over_R, 3), { sizePt: 9.5 }),
              ],
            })
        ),
        new TableRow({
          cantSplit: true,
          children: [
            makeCell(`Итого по 4 зонам (R_пол = ${fmtNum(tb.R_floor_eq, 2)} м²·°C/Вт):`, {
              result: true,
              colSpan: 6,
              align: AlignmentType.RIGHT,
              sizePt: 9.5,
            }),
            makeCell(fmtNum(tb.totalFloorGroundArea, 2), { result: true, sizePt: 9.5 }),
            makeCell(fmtNum(tb.sum_F_over_R_floor, 3), { result: true, sizePt: 9.5 }),
          ],
        }),
      ],
    }),
    pTableCaption('Таблица 4.3 – Теплопоступления от инженерных сетей в подвале (СО, ГВС, ТС)'),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      layout: TableLayoutType.FIXED,
      borders: TABLE_BORDERS,
      rows: [
        new TableRow({
          tableHeader: true,
          cantSplit: true,
          children: [
            makeCell('Участок сети', { header: true, sizePt: 9 }),
            makeCell('d_вн, мм', { header: true, sizePt: 9 }),
            makeCell('r_нар, м', { header: true, sizePt: 9 }),
            makeCell('l, м', { header: true, sizePt: 9 }),
            makeCell('t, °C', { header: true, sizePt: 9 }),
            makeCell('F_нар, м²', { header: true, sizePt: 9 }),
            makeCell('R_из', { header: true, sizePt: 9 }),
            makeCell('F/R_из', { header: true, sizePt: 9 }),
            makeCell('t·F/R_из', { header: true, sizePt: 9 }),
          ],
        }),
        ...tb.activeBranches.map(
          (br) =>
            new TableRow({
              cantSplit: true,
              children: [
                makeCell(br.label, { align: AlignmentType.LEFT, sizePt: 9 }),
                makeCell(`${br.d_inner_mm}`, { sizePt: 9 }),
                makeCell(fmtNum(br.r_outer, 4), { sizePt: 9 }),
                makeCell(fmtNum(br.length, 1), { sizePt: 9 }),
                makeCell(fmtNum(br.temp, 0), { sizePt: 9 }),
                makeCell(fmtNum(br.area, 2), { sizePt: 9 }),
                makeCell(fmtNum(br.R_ins, 3), { sizePt: 9 }),
                makeCell(fmtNum(br.U_branch, 2), { sizePt: 9 }),
                makeCell(fmtNum(br.Q_num, 1), { sizePt: 9 }),
              ],
            })
        ),
        new TableRow({
          cantSplit: true,
          children: [
            makeCell('Итого по активным инженерным сетям подвала:', {
              result: true,
              colSpan: 7,
              align: AlignmentType.RIGHT,
              sizePt: 9,
            }),
            makeCell(fmtNum(tb.sum_U_pipes, 2), { result: true, sizePt: 9 }),
            makeCell(fmtNum(tb.sum_Q_pipes_num, 1), { result: true, sizePt: 9 }),
          ],
        }),
      ],
    }),
    ...pFormula(
      `r_нар = d_вн/2 + δ_из;   R_из = δ_из/λ_из + 1/6;   F_нар = 2·π·r_нар·l;   Σ(F/R_из) = ${fmtNum(tb.sum_U_pipes, 2)} Вт/°C;   Σ(t·F/R_из) = ${fmtNum(tb.sum_Q_pipes_num, 1)} Вт`,
      '(4.2а)'
    ),
    ...pFormula(
      `${basement.R_min_symbolic} = ${basement.R_min_substituted}${basement.isRMinManual ? ` → принято: R_min.пер = ${fmtNum(basement.R_required, 2)} м²·°C/Вт` : ''};   ${rBezUtSymbolic} = ${rBezUtSubstituted}`,
      '(4.3)'
    ),
    ...pFormula(
      `${deltaInsSymbolic} = ${deltaInsSubstituted} → принято δ_ут = ${fmtNum(basement.delta_insulation_adopted, 3)} м (${Math.round(basement.delta_insulation_adopted * 1000)} мм)${basement.isDeltaInsManual ? ' (задано пользователем)' : ''}`,
      '(4.4)'
    ),
    ...pFormula(
      `${basement.R_req_actual_tp_symbolic} = ${basement.R_req_actual_tp_substituted};   ${basement.delta_ins_warm_symbolic.replace(/R_без ут/g, 'R_без.ут')} = ${basement.delta_ins_warm_substituted}`,
      '(4.4а)',
      basement.isBasementWarm
        ? basement.delta_insulation_warm_calc <= 0
          ? `Так как в подвале тепло (t_п = ${fmtNum(basement.crawlSpaceTemp_t_p, 2)} °C > t_п.мин = ${fmtNum(basement.t_p_min, 1)} °C) и R_без.ут ≥ R_тр.факт, утеплитель можно взять тоньше (вплоть до 0 мм).`
          : `Так как в подвале тепло (t_п = ${fmtNum(basement.crawlSpaceTemp_t_p, 2)} °C > t_п.мин = ${fmtNum(basement.t_p_min, 1)} °C), толщину утеплителя можно уменьшить до δ_ут ≈ ${Math.round(basement.delta_insulation_warm_recommended * 1000)} мм.`
        : `При снижении толщины утеплителя увеличивается теплопоступление в техподполье, что повышает расчетную температуру t_п.`
    ),
    ...pFormula(
      `${basement.R_ptp_symbolic} = ${basement.R_ptp_substituted} (≥ R_min.пер = ${fmtNum(basement.R_required, 2)} м²·°C/Вт);   R_п.ПТП = 1/37 + ${buildRpSumExpr(basement.layers)} + 1/77 = ${fmtNum(basement.total_R_p, 2)} м²·ч·Па/мг`,
      '(4.5)'
    ),
    pHeading('4.2. Полное уравнение теплового баланса технического подполья', 2),
    pText(
      `Расчет теплового баланса технического подполья по СП 2.04.01-2020 (Прил. К.1) выполняется в 2 этапа: Баланс №1 (предварительный) — при минимальном требуемом сопротивлении перекрытия R_min.пер = ${fmtNum(basement.R_required, 2)} м²·°C/Вт; Баланс №2 (окончательный) — с учетом принятого слоя утеплителя (R_ПТП = ${fmtNum(basement.R_ptp, 2)} м²·°C/Вт):`
    ),
    ...pFormula(tb.balanceEquationSymbolic, '(4.6)'),
    pText(
      `1) Баланс №1 — предварительный при R_пер = R_min.пер = ${fmtNum(basement.thermalBalanceMin.R_ptp_used, 2)} м²·°C/Вт (F_пер / R_min.пер = ${fmtNum(basement.thermalBalanceMin.U_ceiling, 2)} Вт/°C):`
    ),
    ...pFormula(basement.thermalBalanceMin.balanceLinearSubstituted, '(4.7а)'),
    ...pFormula(
      `t_п(1) = [${basement.thermalBalanceMin.balanceNumeratorSubstituted}] / [${basement.thermalBalanceMin.balanceDenominatorSubstituted}] = ${fmtNum(basement.thermalBalanceMin.balanceNumerator, 2)} / ${fmtNum(basement.thermalBalanceMin.balanceDenominator, 2)} = ${fmtNum(basement.thermalBalanceMin.t_p_calculated, 2)} °C`,
      '(4.7б)'
    ),
    pText(
      `2) Баланс №2 — окончательный с учетом утеплителя при R_пер = R_ПТП = ${fmtNum(basement.R_ptp, 2)} м²·°C/Вт (F_пер / R_ПТП = ${fmtNum(tb.U_ceiling, 2)} Вт/°C):`
    ),
    ...pFormula(tb.balanceLinearSubstituted, '(4.8а)'),
    ...pFormula(
      `t_п(2) = [${tb.balanceNumeratorSubstituted}] / [${tb.balanceDenominatorSubstituted}] = ${fmtNum(tb.balanceNumerator, 2)} / ${fmtNum(tb.balanceDenominator, 2)} = ${fmtNum(basement.crawlSpaceTemp_t_p, 2)} °C ≥ +${fmtNum(basement.t_p_min, 1)} °C`,
      '(4.8б)'
    ),
    ...pFormula(
      tb.balanceReducedEquation,
      '(4.8в)',
      `Расчетная температура воздуха в техподполье: по Балансу №1 (при R_min.пер = ${fmtNum(basement.R_required, 2)} м²·°C/Вт) t_п(1) = ${fmtNum(basement.thermalBalanceMin.t_p_calculated, 2)} °C; по Балансу №2 (с учетом принятого утеплителя R_ПТП = ${fmtNum(basement.R_ptp, 2)} м²·°C/Вт) t_п = ${fmtNum(basement.crawlSpaceTemp_t_p, 2)} °C ≥ +${fmtNum(basement.t_p_min, 1)} °C.`
    ),
    ...pFormula(
      `${basement.delta_t_floor_symbolic} = ${basement.delta_t_floor_substituted} ≤ Δt_в.п^норм = ${fmtNum(basement.delta_t_floor_norm, 1)} °C;   τ_в.пол = t_в − Δt_в.п = ${fmtTrim(internalConditions.t_v, 1)} − ${fmtNum(basement.delta_t_floor, 2)} = ${fmtNum(basement.tau_v_floor, 2)} °C`,
      '(4.9а)'
    ),
    ...pFormula(
      `${tb.R_plinth_symbolic} = ${tb.R_plinth_substituted};   ${tb.tau_v_plinth_above_symbolic} = ${tb.tau_v_plinth_above_substituted};   ${tb.tau_n_plinth_above_symbolic} = ${tb.tau_n_plinth_above_substituted};   ${tb.tau_v_plinth_below_symbolic} = ${tb.tau_v_plinth_below_substituted}`,
      '(4.9б)',
      !basement.isCondensationOnWall
        ? `Проверка конденсации на цоколе: τ_в^НС и τ_в^НСП > t_р.п = ${fmtNum(basement.dew_point_basement, 2)} °C; e_п = ${fmtNum(basement.e_p, 2)} Па < E(τ_в^НС) = ${fmtNum(basement.E_tau_plinth_above, 1)} Па и E(τ_в^НСП) = ${fmtNum(basement.E_tau_plinth_below, 1)} Па (φ_п = ${basement.crawlSpaceRH}%) — конденсация исключена.`
        : `ВНИМАНИЕ: риск конденсации на цоколе при φ_п = ${basement.crawlSpaceRH}%! t_р.п = ${fmtNum(basement.dew_point_basement, 2)} °C, e_п = ${fmtNum(basement.e_p, 2)} Па vs E(τ_в^НС) = ${fmtNum(basement.E_tau_plinth_above, 1)} Па, E(τ_в^НСП) = ${fmtNum(basement.E_tau_plinth_below, 1)} Па.`
    ),
    pHeading('4.3. Проверка влажностного режима перекрытия над техподпольем (ПТП)', 2),
    ...pFormula(
      `t_x = t_в − [(t_в − t_п) / R_ПТП] · (1/α_в.п + Σ_{i=1}^x (δ_i / λ_i))`,
      '(4.10)'
    ),
    ...pFormula(
      `e_x = e_в − [(e_в − e_п) / R_п.ПТП] · (1/37 + Σ_{i=1}^x R_пi),   где e_п = (${basement.crawlSpaceRH}/100) · ${fmtNum(basement.E_p, 1)} = ${fmtNum(basement.e_p, 2)} Па`,
      '(4.11)'
    ),
    ...(showBasementDual && noVbCalc
      ? (() => {
          const baseNoVb = noVbCalc.basement;
          const baseVb = basement.vaporBarrier!;
          return [
            pHeading('4.3.1. Вариант 1 — Расчет влажностного режима ПТП БЕЗ пароизоляции', 3),
            ...pFormula(
              `R_п.ПТП^(без ПИ) = 1/37 + ${buildRpSumExpr(baseNoVb.layers)} + 1/77 = ${fmtNum(baseNoVb.total_R_p, 2)} м²·ч·Па/мг;   e_п = ${fmtNum(baseNoVb.e_p, 2)} Па`,
              '(4.11а)'
            ),
            ...makeStepByStepMoistureEquations(
              baseNoVb.crossSectionProfile,
              internalConditions.t_v,
              baseNoVb.crawlSpaceTemp_t_p,
              baseNoVb.R_ptp,
              internalConditions.e_v,
              baseNoVb.e_p,
              baseNoVb.total_R_p,
              '4а'
            ),
            ...makeProfileWordTable(
              `Таблица 4.4а – Расчетные значения температур и парциальных давлений по сечениям ПТП (${basement.construction.id}) БЕЗ пароизоляции (Вариант 1)`,
              baseNoVb.crossSectionProfile,
              false,
              'перекрытия над техподпольем',
              'without_vb'
            ),
            pHeading('4.3.2. Вариант 2 — Повторный расчет влажностного режима ПТП С пароизоляцией', 3),
            pText(
              `Принятая пароизоляция: ${baseVb.name} (δ = ${fmtTrim(baseVb.thicknessMm, 2)} мм, R_п = ${fmtTrim(baseVb.R_p, 3)} м²·ч·Па/мг; расположение: ${baseVb.placementLabel}).`
            ),
            ...pFormula(
              `R_п.ПТП^(с ПИ) = 1/37 + ${buildRpSumExpr(basement.layers)} + 1/77 = ${fmtNum(basement.total_R_p, 2)} м²·ч·Па/мг;   e_п = ${fmtNum(basement.e_p, 2)} Па`,
              '(4.11б)'
            ),
            ...makeStepByStepMoistureEquations(
              basement.crossSectionProfile,
              internalConditions.t_v,
              basement.crawlSpaceTemp_t_p,
              basement.R_ptp,
              internalConditions.e_v,
              basement.e_p,
              basement.total_R_p,
              '4'
            ),
            ...makeProfileWordTable(
              `Таблица 4.4б – Расчетные значения температур и парциальных давлений по сечениям ПТП (${basement.construction.id}) С пароизоляцией (Вариант 2)`,
              basement.crossSectionProfile,
              true,
              'перекрытия над техподпольем',
              'with_vb'
            ),
          ];
        })()
      : [
          ...makeStepByStepMoistureEquations(
            basement.crossSectionProfile,
            internalConditions.t_v,
            basement.crawlSpaceTemp_t_p,
            basement.R_ptp,
            internalConditions.e_v,
            basement.e_p,
            basement.total_R_p,
            '4'
          ),
          ...makeProfileWordTable(
            `Таблица 4.4 – Расчетные значения температур и парциальных давлений по сечениям перекрытия над техподпольем (${basement.construction.id})`,
            basement.crossSectionProfile,
            !basement.crossSectionProfile.slice(1, -1).some((p) => p.delta_margin < 0),
            'перекрытия над техподпольем',
            'single'
          ),
        ]),
    ...(showBasementDual && noVbCalc
      ? [
          ...(await makeDrawingBlocks(
            generateMoistureRegimeGraphSvg(noVbCalc, 'basement', 'БЕЗ пароизоляции'),
            `Рисунок 4.3а – График распределения температур t, давлений насыщенного E и водяного пара e по сечению перекрытия ПТП (${basement.construction.id}) БЕЗ пароизоляции${noVbCalc.basement.moistureCondensationRisk ? ' (с зоной конденсации)' : ''}`,
            760,
            430
          )),
          ...(await makeDrawingBlocks(
            generateMoistureRegimeGraphSvg(calc, 'basement', 'С пароизоляцией'),
            `Рисунок 4.3б – График распределения температур t, давлений насыщенного E и водяного пара e по сечению перекрытия ПТП (${basement.construction.id}) С пароизоляцией${!basement.moistureCondensationRisk ? ' (без конденсации)' : ''}`,
            760,
            430
          )),
        ]
      : await makeDrawingBlocks(
          generateMoistureRegimeGraphSvg(calc, 'basement'),
          `Рисунок 4.3 – График распределения температур t, давлений насыщенного E и водяного пара e по сечению перекрытия ПТП (${basement.construction.id})`,
          760,
          430
        ))
  );

  // =========================================================================
  // РАЗДЕЛ 5. ТЕПЛОТЕХНИЧЕСКИЙ РАСЧЕТ И ВОЗДУХОПРОНИЦАЕМОСТЬ ОКОН (PDF стр. 26–30)
  // =========================================================================
  const firstFloor = win.floors[0];
  const groupedClassesText = groupFloorsByWindowClass(win.floors);

  children.push(
    pHeading(`5. ТЕПЛОТЕХНИЧЕСКИЙ РАСЧЕТ И ВОЗДУХОПРОНИЦАЕМОСТЬ ОКОН (${win.windowDef.id})`, 1),
    pHeading('5.1. Определение приведенного сопротивления теплопередаче оконного блока', 2),
    pText(
      `Оконный блок ${win.windowDef.id}: профильная система — ${win.windowDef.profileSystem} (R_т.непр = ${fmtNum(win.R_opaque, 2)} м²·°C/Вт), стеклопакет — ${win.windowDef.glazingType} (R_т.св = ${fmtNum(win.R_transparent, 2)} м²·°C/Вт), конструктивная схема — Вариант ${win.windowDef.typeScheme}, габариты H × B = ${win.windowDef.dim.H} × ${win.windowDef.dim.B} мм.`
    ),
    ...(await makeDrawingBlocks(
      generateWindowDrawingSvg(calc),
      `Рисунок 5.1 – Конструктивная схема оконного блока ${win.windowDef.id} (Вариант ${win.windowDef.typeScheme})`,
      680,
      310
    )),
    pTableCaption('Таблица 5.1 – Расчет площадей и термических сопротивлений элементов оконного блока'),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      layout: TableLayoutType.FIXED,
      borders: TABLE_BORDERS,
      rows: [
        new TableRow({
          tableHeader: true,
          cantSplit: true,
          children: [
            makeCell('Участок', { header: true, widthPct: 10 }),
            makeCell('Наименование элемента окна', { header: true, widthPct: 38 }),
            makeCell('Ширина, мм', { header: true, widthPct: 12 }),
            makeCell('Высота, мм', { header: true, widthPct: 12 }),
            makeCell('Площадь, м²', { header: true, widthPct: 14 }),
            makeCell('R_i, м²·°C/Вт', { header: true, widthPct: 14 }),
          ],
        }),
        ...win.zones.map(
          (z) =>
            new TableRow({
              cantSplit: true,
              children: [
                makeCell(z.code, { sizePt: 10 }),
                makeCell(z.name, { align: AlignmentType.LEFT, sizePt: 10 }),
                makeCell(`${z.widthMm}`, { sizePt: 10 }),
                makeCell(`${z.heightMm}`, { sizePt: 10 }),
                makeCell(fmtNum(z.area_m2, 5), { sizePt: 10 }),
                makeCell(fmtNum(z.R_zone, 2), { sizePt: 10 }),
              ],
            })
        ),
        new TableRow({
          cantSplit: true,
          children: [
            makeCell('ИТОГО ПО ОКОННОМУ БЛОКУ', {
              result: true,
              colSpan: 4,
              align: AlignmentType.RIGHT,
              sizePt: 10,
            }),
            makeCell(fmtNum(win.area_total, 5), { result: true, sizePt: 10 }),
            makeCell(fmtNum(win.R_actual, 2), { result: true, sizePt: 10 }),
          ],
        }),
        new TableRow({
          cantSplit: true,
          children: [
            makeCell('Итого по непрозрачной части', {
              bold: true,
              colSpan: 4,
              align: AlignmentType.RIGHT,
              sizePt: 10,
            }),
            makeCell(fmtNum(win.area_opaque, 5), { bold: true, sizePt: 10 }),
            makeCell(fmtNum(win.R_opaque, 2), { bold: true, sizePt: 10 }),
          ],
        }),
        new TableRow({
          cantSplit: true,
          children: [
            makeCell('Итого по светопрозрачной части', {
              bold: true,
              colSpan: 4,
              align: AlignmentType.RIGHT,
              sizePt: 10,
            }),
            makeCell(fmtNum(win.area_transparent, 5), { bold: true, sizePt: 10 }),
            makeCell(fmtNum(win.R_transparent, 2), { bold: true, sizePt: 10 }),
          ],
        }),
      ],
    }),
    ...pFormula(
      `R_т.ок = F_ок / (F_непр / R_т.непр + F_св / R_т.св) = ${fmtNum(win.area_total, 5)} / (${fmtNum(win.area_opaque, 5)} / ${fmtNum(win.R_opaque, 2)} + ${fmtNum(win.area_transparent, 5)} / ${fmtNum(win.R_transparent, 2)}) = ${fmtNum(win.R_actual, 2)} м²·°C/Вт`,
      '(5.1)',
      `Условие R_т.ок = ${fmtNum(win.R_actual, 2)} м²·°C/Вт ${win.isCompliant ? '≥' : '<'} R_т.норм = ${fmtNum(win.R_norm, 2)} м²·°C/Вт ${win.isCompliant ? 'выполняется' : 'не выполняется'}.`
    ),
    pHeading('5.2. Расчет воздухопроницаемости окон по этажам здания', 2),
    ...(await makeDrawingBlocks(
      generateBuildingAirflowDrawingSvg(calc),
      'Рисунок 5.2 – Расчетная схема здания для определения воздухопроницаемости окон',
      680,
      280
    )),
    ...pFormula(
      `ρ_н = 353 / (273 + t_н) = 353 / (273 + (${fmtNum(climate.t_coldest_5days_092, 0)})) = ${fmtNum(win.rho_n, 2)} кг/м³;   ρ_в = 353 / (273 + t_в) = 353 / (273 + ${fmtNum(internalConditions.t_v, 0)}) = ${fmtNum(win.rho_v, 2)} кг/м³`,
      '(5.2)'
    ),
    ...pFormula(
      `Δp_i = (H − h_i) · g · (ρ_н − ρ_в) + 0,5 · ρ_н · v_ср² · (c_н − c_п) · k_i`,
      '(5.3)',
      `где H = h_цок + N·H_эт${win.hasAttic ? ' + 2,0' : ''} + ${fmtNum(win.shaftHeight, 1)} = ${fmtNum(win.h_plinth, 2)} + ${cipher.floorsCount}·${fmtNum(win.floorHeight, 2)}${win.hasAttic ? ' + 2,0' : ''} + ${fmtNum(win.shaftHeight, 1)} = ${fmtNum(win.H_building, 2)} м (${win.hasAttic ? 'с чердаком' : 'без чердака'}, H/d = ${fmtNum(win.H_over_d, 2)}); h_i = h_цок + ${fmtNum(win.floorHeight / 2, 2)} + ${fmtNum(win.floorHeight, 2)}·(i − 1) — отметка центра окна i-го этажа, м; g = 9,81 м/с²; v_ср = ${fmtNum(win.v_sr, 1)} м/с; c_н − c_п = ${
        win.isManualDeltaC
          ? `${fmtNum(win.delta_c, 4)} (введено пользователем)`
          : `${fmtNum(win.c_n, 1)} − (${fmtNum(win.c_p, 4)}) = ${fmtNum(win.delta_c, 4)}`
      }; k_i — коэффициент изменения скоростного напора ветра по высоте для типа местности «${win.terrainType}» (${win.terrainReason}).`
    ),
    ...pFormula(
      `R_в.тр = (1 / G_норм) · (Δp_i / Δp_0)^(2/3)`,
      '(5.4)',
      `где G_норм = ${fmtNum(win.G_norm, 1)} кг/(м²·ч) — нормативная воздухопроницаемость окон; Δp_0 = 10 Па.`
    ),
    pTableCaption('Таблица 5.2 – Классификация окон по воздухопроницаемости при Δp_0 = 10 Па (СТБ 939-2013)'),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      layout: TableLayoutType.FIXED,
      borders: TABLE_BORDERS,
      rows: [
        new TableRow({
          tableHeader: true,
          cantSplit: true,
          children: [
            makeCell('Класс по воздухопроницаемости', { header: true, widthPct: 30 }),
            makeCell('Объемная воздухопроницаемость Q_10, м³/(ч·м²)', { header: true, widthPct: 35 }),
            makeCell('Сопротивление воздухопроницанию R_в, (м²·ч)/кг', { header: true, widthPct: 35 }),
          ],
        }),
        ...WINDOW_AIR_PERMEABILITY_CLASSES.map(
          (row) =>
            new TableRow({
              cantSplit: true,
              children: [
                makeCell(`Класс ${row.classLetter}`, { sizePt: 10 }),
                makeCell(row.volumePermeabilityRange, { sizePt: 10 }),
                makeCell(row.rvRangeText, { sizePt: 10 }),
              ],
            })
        ),
      ],
    }),
    ...(firstFloor
      ? [
          pText(
            `Пример расчета для 1-го этажа (i = 1, h_1 = ${fmtNum(firstFloor.height, 2)} м, k_1 = ${fmtNum(firstFloor.k_i, 3)}):`
          ),
          ...pFormula(
            `Δp_грав,1 = (${fmtNum(win.H_building, 2)} − ${fmtNum(firstFloor.height, 2)}) · 9,81 · (${fmtNum(win.rho_n, 2)} − ${fmtNum(win.rho_v, 2)}) = ${fmtNum(firstFloor.delta_p_grav, 2)} Па`,
            '(5.5)'
          ),
          ...pFormula(
            `Δp_ветр,1 = 0,5 · ${fmtNum(win.rho_n, 2)} · ${fmtNum(win.v_sr, 1)}² · ${fmtNum(win.delta_c, 4)} · ${fmtNum(firstFloor.k_i, 3)} = ${fmtNum(firstFloor.delta_p_wind, 2)} Па`,
            '(5.6)'
          ),
          ...pFormula(
            `Δp_1 = ${fmtNum(firstFloor.delta_p_grav, 2)} + ${fmtNum(firstFloor.delta_p_wind, 2)} = ${fmtNum(firstFloor.delta_p, 2)} Па;   R_в.тр,1 = (1 / ${fmtNum(win.G_norm, 1)}) · (${fmtNum(firstFloor.delta_p, 2)} / 10)^(2/3) = ${fmtNum(firstFloor.R_v_required, 3)} (м²·ч)/кг;   1,2 · R_в.тр,1 = ${fmtNum(firstFloor.R_v_max, 3)} (м²·ч)/кг`,
            '(5.7)'
          ),
        ]
      : []),
    pTableCaption(
      'Таблица 5.3 – Поэтажный расчет разности давлений Δp_i, требуемого сопротивления воздухопроницанию R_в.тр и выбор класса окон по СТБ 939-2013'
    ),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      layout: TableLayoutType.FIXED,
      borders: TABLE_BORDERS,
      rows: [
        new TableRow({
          tableHeader: true,
          cantSplit: true,
          children: [
            makeCell('Этаж', { header: true, sizePt: 8.5 }),
            makeCell('h_i, м', { header: true, sizePt: 8.5 }),
            makeCell('k_i', { header: true, sizePt: 8.5 }),
            makeCell('ρ_н, кг/м³', { header: true, sizePt: 8.5 }),
            makeCell('ρ_в, кг/м³', { header: true, sizePt: 8.5 }),
            makeCell('Δp_грав, Па', { header: true, sizePt: 8.5 }),
            makeCell('Δp_ветр, Па', { header: true, sizePt: 8.5 }),
            makeCell('Δp_i, Па', { header: true, sizePt: 8.5 }),
            makeCell('R_в.тр, (м²·ч)/кг', { header: true, sizePt: 8.5 }),
            makeCell('1,2 · R_в.тр', { header: true, sizePt: 8.5 }),
            makeCell('Класс окна', { header: true, sizePt: 8.5 }),
          ],
        }),
        ...win.floors.map((fl, idx) => {
          const cells: TableCell[] = [
            makeCell(`${fl.floor}`, { sizePt: 8.5 }),
            makeCell(fmtNum(fl.height, 2), { sizePt: 8.5 }),
            makeCell(fmtNum(fl.k_i, 3), { sizePt: 8.5 }),
          ];
          // Вертикальное объединение ячеек ρ_н и ρ_в на всю высоту таблицы (как в PDF стр. 30)
          if (idx === 0) {
            cells.push(
              makeCell(fmtNum(win.rho_n, 2), { rowSpan: win.floors.length, sizePt: 8.5 }),
              makeCell(fmtNum(win.rho_v, 2), { rowSpan: win.floors.length, sizePt: 8.5 })
            );
          }
          cells.push(
            makeCell(fmtNum(fl.delta_p_grav, 2), { sizePt: 8.5 }),
            makeCell(fmtNum(fl.delta_p_wind, 2), { sizePt: 8.5 }),
            makeCell(fmtNum(fl.delta_p, 2), { sizePt: 8.5 }),
            makeCell(fmtNum(fl.R_v_required, 3), { sizePt: 8.5 }),
            makeCell(fmtNum(fl.R_v_max, 3), { sizePt: 8.5 }),
            makeCell(fl.windowClassRangeText || fl.windowClass, { bold: true, sizePt: 8.5 })
          );
          return new TableRow({ cantSplit: true, children: cells });
        }),
      ],
    }),
    ...(groupedClassesText
      ? [
          pText(
            `По результатам расчёта (таблица 5.3) по этажам здания принимаются оконные блоки по СТБ 939-2013: ${groupedClassesText}.`,
            { sizePt: 12, spaceBeforeTwips: 80 }
          ),
        ]
      : [])
  );

  // =========================================================================
  // ЗАКЛЮЧЕНИЕ И СПИСОК ИСПОЛЬЗОВАННЫХ ИСТОЧНИКОВ
  // =========================================================================
  children.push(
    pHeading('ЗАКЛЮЧЕНИЕ', 1),
    pText(
      `1. Для наружной стены ${wall.construction.id} принята толщина утеплителя «${wall.insulation.name}» δ_ут = ${fmtNum(wall.delta_insulation_adopted, 3)} м (${Math.round(wall.delta_insulation_adopted * 1000)} мм). Общее сопротивление теплопередаче R_0 = ${fmtNum(wall.R_total, 2)} м²·°C/Вт ≥ R_пр = ${fmtNum(wall.R_required, 2)} м²·°C/Вт. Температура внутренней поверхности τ_в = ${fmtNum(wall.tau_v_min, 2)} °C > t_р = ${fmtNum(wall.dew_point, 2)} °C.`
    ),
    pText(
      `2. Для покрытия ${roof.construction.id} (сечение по пустоте) приведенное сопротивление многопустотной плиты R_пл = ${fmtNum(roof.hollowCore.R_slab, 3)} м²·°C/Вт, принята толщина утеплителя δ_ут = ${fmtNum(roof.delta_insulation_adopted, 3)} м (${Math.round(roof.delta_insulation_adopted * 1000)} мм). Фактическое сопротивление теплопередаче R_0^ф = ${fmtNum(roofVoidR, 2)} м²·°C/Вт ≥ R_пр = ${fmtNum(roof.R_required, 2)} м²·°C/Вт.`
    ),
    pText(
      `3. Для перекрытия над техническим подпольем ${basement.construction.id} сопротивление теплопередаче R_ПТП = ${fmtNum(basement.R_ptp, 2)} м²·°C/Вт, температура воздуха в подполье из уравнения теплового баланса t_п = ${fmtNum(basement.crawlSpaceTemp_t_p, 2)} °C, температурный перепад на полу первого этажа Δt_п = ${fmtNum(basement.delta_t_floor, 2)} °C ≤ ${fmtNum(basement.delta_t_floor_norm, 1)} °C.`
    ),
    pText(
      `4. Приведенное сопротивление теплопередаче окна ${win.windowDef.id} составляет R_т.ок = ${fmtNum(win.R_actual, 2)} м²·°C/Вт ≥ ${fmtNum(win.R_norm, 2)} м²·°C/Вт. Назначены классы воздухопроницаемости окон по СТБ 939-2013: ${groupedClassesText || 'согласно таблице 5.3'}.`
    ),
    pHeading('СПИСОК ИСПОЛЬЗОВАННЫХ ИСТОЧНИКОВ', 1),
    pText(
      '1. СП 2.04.01-2020. Строительная теплотехника. Строительные правила Республики Беларусь. – Минск : Минстройархитектуры Республики Беларусь, 2020.'
    ),
    pText(
      '2. СН 2.04.02-2020. Здания и сооружения. Энергетическая эффективность. Строительные нормы Республики Беларусь. – Минск : Минстройархитектуры Республики Беларусь, 2020.'
    ),
    pText(
      '3. СП 2.04.04-2026. Строительная климатология. Строительные правила Республики Беларусь. – Минск : Минстройархитектуры Республики Беларусь, 2026.'
    ),
    pText(
      '4. СТБ 939-2013. Окна и балконные двери для зданий и сооружений. Общие технические условия. – Минск : Госстандарт, 2013.'
    ),
    pText(
      '5. Строительная теплофизика : учебно-методическое пособие для выполнения курсовой работы / А. С. Шибеко. – Минск : БНТУ, 2018. – 115 с.'
    )
  );

  return new Document({
    creator: 'БНТУ Строительная теплофизика',
    title: `Пояснительная записка БНТУ — ${climate.name} (${cipher.rawCipher})`,
    description: 'Теплотехнический и тепловлажностный расчет наружных ограждающих конструкций здания',
    sections: [
      {
        properties: {
          page: {
            margin: {
              top: 709, // ~12.5 мм (рамка ЕСКД)
              bottom: 709,
              left: 1417, // 25 мм (рамка ЕСКД слева)
              right: 567, // 10 мм (рамка ЕСКД справа)
            },
            borders: {
              pageBorders: {
                display: PageBorderDisplay.ALL_PAGES,
                offsetFrom: PageBorderOffsetFrom.TEXT,
                zOrder: PageBorderZOrder.FRONT,
              },
              pageBorderTop: { style: BorderStyle.SINGLE, size: 12, color: '000000', space: 12 },
              pageBorderBottom: { style: BorderStyle.SINGLE, size: 12, color: '000000', space: 12 },
              pageBorderLeft: { style: BorderStyle.SINGLE, size: 12, color: '000000', space: 12 },
              pageBorderRight: { style: BorderStyle.SINGLE, size: 12, color: '000000', space: 12 },
            },
          },
        },
        children,
      },
    ],
  });
}

/**
 * Генерирует бинарный буфер .docx (Uint8Array) для проверки в тестах и скачивания в браузере.
 */
export async function buildCourseworkDocxBuffer(
  calc: FullCourseworkCalculation
): Promise<Uint8Array> {
  const doc = await buildCourseworkWordDocument(calc);
  const u8 = await Packer.toBuffer(doc);
  return new Uint8Array(u8);
}

/**
 * Скачивает готовую пояснительную записку в формате Microsoft Word (.docx) в браузере.
 */
export async function exportCourseworkToWord(calc: FullCourseworkCalculation): Promise<void> {
  const doc = await buildCourseworkWordDocument(calc);
  const blob = await Packer.toBlob(doc);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const safeCity = calc.climate.name.replace(/[^\wа-яА-ЯёЁ-]+/g, '_');
  link.href = url;
  link.download = `ПЗ_Теплофизика_БНТУ_${safeCity}_${calc.cipher.wallCode}_${calc.cipher.roofCode}.docx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
