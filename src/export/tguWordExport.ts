/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Экспорт полной пояснительной записки курсового проекта ТГУ в Microsoft Word (.docx)
 * по требованиям ГОСТ 2.105-95 и методическому пособию БНТУ (Карницкий, Руденков, Чиж, 2005):
 *   - Титульный лист БНТУ, Задание, Содержание, Введение
 *   - Разделы 1–10 с подробными пояснениями, таблицами и ВСЕМИ формулами в нативном OMML (<m:oMath>)
 *   - 8 векторных чертежей (растеризуемых в PNG) + таблица 29 условных обозначений схемы
 *   - Заключение и Список использованной литературы
 */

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
import type { FormulaStep, TguCourseworkCalculation } from '../logic/tguCalculations';
import { getAllTguDrawings, THERMAL_SCHEME_LEGEND_29, TguDrawingSpec } from '../utils/tguDrawings';
import { svgToPngBytes } from '../utils/shibekoDrawings';
import { buildWordMathFromFormula } from './wordMath';

const FONT_FAMILY = 'Times New Roman';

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

function fmt(val: number | undefined | null, dec = 2): string {
  if (val === undefined || val === null || Number.isNaN(val)) return '—';
  return val.toFixed(dec).replace('.', ',');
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
  return new Paragraph({
    alignment: opts?.align ?? AlignmentType.JUSTIFIED,
    keepNext: opts?.keepNext,
    indent:
      opts?.indentFirstLineTwips !== undefined
        ? { firstLine: opts.indentFirstLineTwips }
        : { firstLine: 709 },
    spacing: {
      before: opts?.spaceBeforeTwips ?? 40,
      after: opts?.spaceAfterTwips ?? 60,
      line: opts?.lineTwips ?? 360,
    },
    children: [
      new TextRun({
        text,
        font: FONT_FAMILY,
        size: (opts?.sizePt ?? 13) * 2,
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
      before: level === 1 ? 260 : 180,
      after: level === 1 ? 120 : 80,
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

function pTableCaption(caption: string): Paragraph {
  return new Paragraph({
    alignment: AlignmentType.LEFT,
    keepNext: true,
    indent: { firstLine: 0 },
    spacing: { before: 140, after: 50, line: 280 },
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
    margins: { top: 50, bottom: 50, left: 70, right: 70 },
    children: [
      new Paragraph({
        alignment: opts?.align ?? AlignmentType.CENTER,
        spacing: { before: 10, after: 10, line: 240 },
        children: [
          new TextRun({
            text,
            font: FONT_FAMILY,
            size: (opts?.sizePt ?? 10.5) * 2,
            bold: opts?.bold || opts?.header,
            color: '000000',
          }),
        ],
      }),
    ],
  });
}

function pFormulaStep(step: FormulaStep): (Paragraph | Table)[] {
  const unitSuffix = step.unit && step.unit !== '—' ? ` ${step.unit}` : '';
  const expr = `${step.symbolic} = ${step.substituted} = ${step.result}${unitSuffix}`;

  const titleP = pText(`${step.title}:`, {
    sizePt: 12,
    bold: true,
    indentFirstLineTwips: 709,
    spaceBeforeTwips: 50,
    spaceAfterTwips: 20,
    lineTwips: 280,
    keepNext: true,
  });

  const formulaTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    layout: TableLayoutType.FIXED,
    borders: NO_BORDERS,
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            width: { size: 6, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            children: [new Paragraph({ children: [] })],
          }),
          new TableCell({
            width: { size: 82, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            margins: { top: 40, bottom: 40, left: 30, right: 30 },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 15, after: 15, line: 260 },
                children: [buildWordMathFromFormula(expr)],
              }),
            ],
          }),
          new TableCell({
            width: { size: 12, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            margins: { top: 40, bottom: 40, left: 20, right: 0 },
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                spacing: { before: 15, after: 15, line: 260 },
                children: [
                  new TextRun({
                    text: step.number,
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

  return [titleP, formulaTable];
}

async function makeTguDrawingBlocks(drawing: TguDrawingSpec): Promise<Paragraph[]> {
  const pngBytes = await svgToPngBytes(drawing.svg, drawing.widthPx * 2, drawing.heightPx * 2);
  const blocks: Paragraph[] = [];

  if (pngBytes) {
    const targetWidthPt = 540;
    const targetHeightPt = Math.round((targetWidthPt * drawing.heightPx) / drawing.widthPx);
    blocks.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        keepNext: true,
        spacing: { before: 140, after: 40 },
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
      })
    );
  }

  blocks.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 30, after: 140, line: 260 },
      children: [
        new TextRun({
          text: `${drawing.figureNumber} – ${drawing.title}`,
          font: FONT_FAMILY,
          size: 24,
          color: '000000',
        }),
      ],
    })
  );

  return blocks;
}

function makeSimpleTable(
  caption: string,
  headers: string[],
  rows: string[][],
  colWidthsPct?: number[],
  leftFirstCol = true
): (Paragraph | Table)[] {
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
          children: headers.map((h, i) =>
            makeCell(h, {
              header: true,
              sizePt: 9.5,
              widthPct: colWidthsPct?.[i],
            })
          ),
        }),
        ...rows.map(
          (r) =>
            new TableRow({
              cantSplit: true,
              children: r.map((cellVal, i) =>
                makeCell(cellVal, {
                  sizePt: 9.5,
                  align: leftFirstCol && i === 0 ? AlignmentType.LEFT : AlignmentType.CENTER,
                })
              ),
            })
        ),
      ],
    }),
  ];
}

export async function buildTguCourseworkWordDocument(
  calc: TguCourseworkCalculation
): Promise<Document> {
  const {
    input,
    fuel,
    boiler,
    economizerPipe,
    volumes,
    heatBalance,
    furnace,
    convective,
    economizer,
    aerodynamics,
    heatScheme,
    wpu,
    tep,
    formulas,
  } = calc;

  const drawings = getAllTguDrawings(calc);
  const byId = (id: string) => drawings.find((d) => d.id === id);
  const bySec = (n: number) => formulas.filter((f) => f.sectionNumber === n);

  const student = input.studentName?.trim() || '_____________________';
  const group = input.groupName?.trim() || '__________';
  const isGas = fuel.category === 'gas';
  const year = new Date().getFullYear();

  const children: (Paragraph | Table)[] = [];

  // =========================================================================
  // ТИТУЛЬНЫЙ ЛИСТ БНТУ
  // =========================================================================
  children.push(
    pText('МИНИСТЕРСТВО ОБРАЗОВАНИЯ РЕСПУБЛИКИ БЕЛАРУСЬ', {
      align: AlignmentType.CENTER,
      bold: true,
      sizePt: 13,
      indentFirstLineTwips: 0,
      spaceAfterTwips: 30,
    }),
    pText('Белорусский национальный технический университет', {
      align: AlignmentType.CENTER,
      bold: true,
      sizePt: 13,
      indentFirstLineTwips: 0,
      spaceAfterTwips: 30,
    }),
    pText('Факультет энергетического строительства', {
      align: AlignmentType.CENTER,
      sizePt: 12,
      indentFirstLineTwips: 0,
      spaceAfterTwips: 30,
    }),
    pText('Кафедра «Теплогазоснабжение и вентиляция»', {
      align: AlignmentType.CENTER,
      sizePt: 12,
      indentFirstLineTwips: 0,
      spaceAfterTwips: 600,
    }),
    pText('ПОЯСНИТЕЛЬНАЯ ЗАПИСКА', {
      align: AlignmentType.CENTER,
      bold: true,
      sizePt: 18,
      indentFirstLineTwips: 0,
      spaceAfterTwips: 120,
    }),
    pText('к курсовому проекту по дисциплине «Теплогенерирующие установки»', {
      align: AlignmentType.CENTER,
      bold: true,
      sizePt: 14,
      indentFirstLineTwips: 0,
      spaceAfterTwips: 140,
    }),
    pText(
      `Тема: Расчёт и проектирование котельной с котлоагрегатами ${boiler.name} на топливе «${fuel.name}» (шифр ${fuel.code})`,
      {
        align: AlignmentType.CENTER,
        sizePt: 13,
        indentFirstLineTwips: 0,
        spaceAfterTwips: 900,
      }
    ),
    pText(`Выполнил: студент гр. ${group}    ${student}`, {
      align: AlignmentType.RIGHT,
      sizePt: 13,
      indentFirstLineTwips: 0,
      spaceAfterTwips: 80,
    }),
    pText('Проверил: преподаватель кафедры ТГВ    _____________________', {
      align: AlignmentType.RIGHT,
      sizePt: 13,
      indentFirstLineTwips: 0,
      spaceAfterTwips: 1100,
    }),
    pText(`Минск ${year}`, {
      align: AlignmentType.CENTER,
      sizePt: 13,
      indentFirstLineTwips: 0,
      spaceAfterTwips: 0,
    }),
    new Paragraph({ children: [new PageBreak()] })
  );

  // =========================================================================
  // СОДЕРЖАНИЕ И ВВЕДЕНИЕ
  // =========================================================================
  children.push(
    pHeading('СОДЕРЖАНИЕ', 1),
    ...[
      'Введение',
      '1. Исходные данные для проектирования котельной и котлоагрегата',
      '2. Расчёт объёмов и энтальпий воздуха и продуктов сгорания. Таблицы 3, 6 и H-ϑ диаграмма',
      '3. Тепловой баланс котлоагрегата и определение расхода топлива',
      '4. Поверочный тепловой расчёт топочной камеры',
      '5. Раздельный расчёт конвективных поверхностей нагрева (ПП, I и II пучки)',
      '6. Поверочный и конструктивный расчёт водяного экономайзера ВТИ',
      '7. Аэродинамический расчёт газовоздушного тракта и выбор тягодутьевых машин',
      '8. Принципиальная тепловая схема котельной и подбор вспомогательного оборудования',
      '9. Расчёт водоподготовительной установки (двухступенчатое Na-катионирование)',
      '10. Технико-экономические показатели (ТЭП) котельной и компоновка здания',
      'Заключение',
      'Список использованной литературы',
    ].map((line) =>
      pText(line, { sizePt: 12.5, indentFirstLineTwips: 0, spaceBeforeTwips: 25, spaceAfterTwips: 25, lineTwips: 300 })
    ),
    pHeading('ВВЕДЕНИЕ', 1),
    pText(
      `Целью настоящего курсового проекта является выполнение полного теплового, аэродинамического и технико-экономического расчёта производственно-отопительной котельной, оснащённой котлоагрегатами ${boiler.name} единичной производительностью ${fmt(boiler.nominalCapacity, 1)} ${boiler.capacityUnit}, работающими на топливе «${fuel.name}» (шифр задания ${fuel.code}, Q_н^р = ${fmt(fuel.Qnp, 0)} кДж/${calc.fuelUnitDenom}).`
    ),
    pText(
      `В проекте последовательно определяются объёмы и энтальпии продуктов сгорания с построением H-ϑ диаграммы, составляются тепловой баланс котлоагрегата, поверочные расчёты топки, конвективных пучков и чугунного ребристого экономайзера ВТИ, рассчитывается аэродинамическое сопротивление тракта с подбором дымососов и дутьевых вентиляторов, разрабатывается принципиальная тепловая схема и схема двухступенчатой Na-катионитной водоподготовки (ВПУ), а также вычисляются сводные технико-экономические показатели.`
    )
  );

  // =========================================================================
  // РАЗДЕЛ 1. ИСХОДНЫЕ ДАННЫЕ
  // =========================================================================
  children.push(
    pHeading('1. ИСХОДНЫЕ ДАННЫЕ ДЛЯ РАСЧЁТА КОТЛОАГРЕГАТА', 1),
    pText(
      `Согласно заданию (шифр топлива ${fuel.code}) принят котлоагрегат ${boiler.name} с давлением ${fmt(boiler.pressureMPa, 2)} МПа и температурой рабочего тела на выходе ${fmt(boiler.outletTempC, 0)} °C при относительной нагрузке β = ${fmt(input.loadRatio, 2)}.`
    ),
    ...makeSimpleTable(
      'Таблица 1.1 – Исходные данные и конструктивные характеристики котлоагрегата и топлива',
      ['Наименование параметра', 'Обозначение', 'Значение', 'Ед. изм.'],
      [
        ['Тип котлоагрегата', 'Марка', boiler.name, '—'],
        ['Номинальная производительность', boiler.type === 'steam' ? 'D_н' : 'Q_н', fmt(boiler.nominalCapacity, 1), boiler.capacityUnit],
        ['Рабочее давление среды', 'P', fmt(boiler.pressureMPa, 2), 'МПа'],
        ['Температура пара / прямой воды', 't_п (t_1)', fmt(boiler.outletTempC, 0), '°C'],
        ['Объём топочной камеры', 'V_т', fmt(boiler.furnaceVolumeM3, 1), 'м³'],
        ['Лучевоспринимающая поверхность топки', 'H_л', fmt(boiler.radiantSurfaceM2, 1), 'м²'],
        ['Поверхность I / II конвективного пучка', 'H_к1 / H_к2', `${fmt(boiler.convectiveBundle1M2, 1)} / ${fmt(boiler.convectiveBundle2M2, 1)}`, 'м²'],
        ['Наименование и шифр топлива', `№ ${fuel.code}`, fuel.name, '—'],
        ['Низшая теплота сгорания топлива', 'Q_н^р', fmt(fuel.Qnp, 0), `кДж/${calc.fuelUnitDenom}`],
        ['Температура питательной воды перед ВЭ', 't′_п.в.', fmt(input.feedWaterTempC, 1), '°C'],
        ['Принятая температура уходящих газов', 'ϑ_ух', fmt(input.exitGasTempC, 0), '°C'],
        ['Доля непрерывной продувки котла', 'p_пр', fmt(input.blowdownPercent, 1), '%'],
      ],
      [48, 18, 18, 16]
    )
  );

  const d1 = byId('boiler-section');
  if (d1) children.push(...(await makeTguDrawingBlocks(d1)));

  // =========================================================================
  // РАЗДЕЛ 2. ОБЪЁМЫ И ЭНТАЛЬПИИ (H-ϑ)
  // =========================================================================
  children.push(
    pHeading('2. ОБЪЁМЫ ВОЗДУХА И ПРОДУКТОВ СГОРАНИЯ. H-ϑ ДИАГРАММА', 1),
    pText(
      `Теоретические объёмы воздуха и продуктов сгорания рассчитаны по элементарному составу топлива (для газообразного — по объёмному составу в %, для твёрдого и жидкого — по рабочей массе в %). Значения избытков воздуха и присосов Δα приняты по таблицам 4–5 методического пособия БНТУ.`
    ),
    ...bySec(2).flatMap(pFormulaStep),
    ...makeSimpleTable(
      'Таблица 2.1 – Объёмы, доли трёхатомных газов и масса дымовых газов по газоходам (Таблица 3 БНТУ)',
      ['Газоход', 'α′', 'Δα', 'α″', 'V_H2O', 'V_г', 'r_RO2', 'r_H2O', 'G_г'],
      volumes.gasPassTable3.map((r) => [
        r.sectionName,
        fmt(r.alphaIn, 2),
        fmt(r.deltaAlpha, 2),
        fmt(r.alphaOut, 2),
        fmt(r.VH2O, 2),
        fmt(r.Vg, 2),
        fmt(r.rRO2, 4),
        fmt(r.rH2O, 4),
        fmt(r.Gg, 2),
      ])
    ),
    ...makeSimpleTable(
      `Таблица 2.2 – Энтальпии воздуха и продуктов сгорания (Таблица 6 БНТУ, кДж/${calc.fuelUnitDenom})`,
      ['ϑ, °C', 'H_в⁰', 'H_г⁰', 'H_г (α=1,1)', 'H_г (α=1,2)', 'H_г (α=1,4)', 'H_г (α=1,6)'],
      volumes.hThetaSeries
        .filter((_, idx) => idx % 2 === 0 || idx === volumes.hThetaSeries.length - 1)
        .map((r) => {
          const row6 = volumes.enthalpyTable6.find((x) => Math.abs(x.tempC - r.tempC) < 1);
          return [
            fmt(r.tempC, 0),
            fmt(row6?.Hv0 ?? r.hAlpha10 * 0.85, 0),
            fmt(r.hAlpha10, 0),
            fmt(r.hAlpha11, 0),
            fmt(r.hAlpha12, 0),
            fmt(r.hAlpha14, 0),
            fmt(r.hAlpha16, 0),
          ];
        })
    )
  );

  const d2 = byId('h-theta-bundles');
  if (d2) children.push(...(await makeTguDrawingBlocks(d2)));

  // =========================================================================
  // РАЗДЕЛ 3. ТЕПЛОВОЙ БАЛАНС И РАСХОД ТОПЛИВА
  // =========================================================================
  children.push(
    pHeading('3. ТЕПЛОВОЙ БАЛАНС КОТЛОАГРЕГАТА И РАСХОД ТОПЛИВА', 1),
    pText(
      `Тепловой баланс составлен по методу обратного баланса: определяются потери теплоты с уходящими газами q_2, от химической неполноты сгорания q_3, от механической неполноты q_4, в окружающую среду q_5 (с учётом нагрузки β = ${fmt(input.loadRatio, 2)}) и с физическим теплом шлаков q_6.`
    ),
    ...bySec(3).flatMap(pFormulaStep),
    ...makeSimpleTable(
      'Таблица 3.1 – Сводная таблица теплового баланса котлоагрегата',
      ['Составляющая теплового баланса', 'Обозначение', 'Величина', 'Ед. изм.'],
      [
        ['Располагаемая теплота топлива', 'Q_р^р', fmt(heatBalance.Qrp, 1), `кДж/${calc.fuelUnitDenom}`],
        ['Потери с уходящими газами', 'q_2', fmt(heatBalance.q2, 2), '%'],
        ['Потери от химического недожога', 'q_3', fmt(heatBalance.q3, 2), '%'],
        ['Потери от механического недожога', 'q_4', fmt(heatBalance.q4, 2), '%'],
        ['Потери в окружающую среду', 'q_5', fmt(heatBalance.q5, 2), '%'],
        ['Потери с теплом шлаков', 'q_6', fmt(heatBalance.q6, 2), '%'],
        ['КПД котлоагрегата брутто', 'η_к.а.^бр', fmt(heatBalance.etaGross, 2), '%'],
        ['Коэффициент сохранения теплоты', 'φ', fmt(heatBalance.phi, 4), '—'],
        ['Теплопроизводительность котла', 'Q_к.а.', fmt(heatBalance.Qka_kW, 1), 'кВт'],
        ['Полный расход топлива', 'B', fmt(heatBalance.B_unitPerHour, isGas ? 1 : 3), calc.fuelRateHourUnit],
        ['Расчётный расход топлива', 'B_р', fmt(heatBalance.Bp_unitPerHour, isGas ? 1 : 3), calc.fuelRateHourUnit],
      ],
      [48, 18, 18, 16]
    )
  );

  // =========================================================================
  // РАЗДЕЛ 4. ПОВЕРОЧНЫЙ РАСЧЁТ ТОПОЧНОЙ КАМЕРЫ
  // =========================================================================
  children.push(
    pHeading('4. ПОВЕРОЧНЫЙ ТЕПЛОВОЙ РАСЧЁТ ТОПОЧНОЙ КАМЕРЫ', 1),
    pText(
      `Расчёт топочной камеры выполняется методом последовательных приближений с определением адиабатической температуры горения ϑ_а, коэффициента ослабления лучей k, степени черноты факела a_ф и топки a_т, критерия Больцмана Bo и температуры газов на выходе из топки ϑ_т″.`
    ),
    ...bySec(4).flatMap(pFormulaStep),
    ...makeSimpleTable(
      'Таблица 4.1 – Результаты теплового расчёта топочной камеры',
      ['Параметр топочной камеры', 'Обозначение', 'Значение', 'Ед. изм.'],
      [
        ['Адиабатическая температура сгорания', 'ϑ_а', fmt(furnace.adiabaticTempC, 1), '°C'],
        ['Эффективная толщина излучающего слоя', 's', fmt(furnace.effectiveLayerM, 3), 'м'],
        ['Степень черноты факела / топки', 'a_ф / a_т', `${fmt(furnace.flameEmissivity, 3)} / ${fmt(furnace.furnaceEmissivity, 3)}`, '—'],
        ['Критерий Больцмана', 'Bo', fmt(furnace.boltzmannBo, 4), '—'],
        ['Температура газов на выходе из топки', 'ϑ_т″', fmt(furnace.furnaceExitTempC, 1), '°C'],
        ['Тепловосприятие экранов топки', 'Q_л', fmt(furnace.radiantHeatQl, 1), `кДж/${calc.fuelUnitDenom}`],
        ['Тепловое напряжение объёма топки', 'q_V', fmt(furnace.furnaceVolumeHeatLoadKWm3, 1), 'кВт/м³'],
        ['Тепловое напряжение экранов', 'q_л', fmt(furnace.furnaceThermalTensionAreaKWm2, 1), 'кВт/м²'],
      ],
      [48, 18, 18, 16]
    )
  );

  // =========================================================================
  // РАЗДЕЛ 5. КОНВЕКТИВНЫЕ ПОВЕРХНОСТИ НАГРЕВА
  // =========================================================================
  children.push(
    pHeading('5. РАЗДЕЛЬНЫЙ РАСЧЁТ КОНВЕКТИВНЫХ ПОВЕРХНОСТЕЙ НАГРЕВА', 1),
    pText(
      `По каждому конвективному газоходу (пароперегреватель при наличии, I и II конвективные пучки) проверяется сходимость балансового тепловосприятия Q_б и теплопередачи Q_т методом графоаналитического решения при противоточной / перекрёстной схеме.`
    ),
    ...bySec(5).flatMap(pFormulaStep),
    ...makeSimpleTable(
      'Таблица 5.1 – Сводка расчёта поверхностей нагрева котлоагрегата',
      ['Поверхность нагрева', 'H, м²', 'ϑ′ → ϑ″, °C', 'w_г, м/с', 'k, Вт/(м²·К)', 'Q_б, кДж', 'Невязка, %'],
      [
        ...(convective.superheater ? [convective.superheater] : []),
        convective.bundle1,
        convective.bundle2,
      ].map((s) => [
        s.name,
        fmt(s.surfaceAreaM2, 1),
        `${fmt(s.gasTempInC, 0)} → ${fmt(s.gasTempOutC, 0)}`,
        fmt(s.gasVelocityMs, 2),
        fmt(s.overallHeatCoeffK, 1),
        fmt(s.heatBalanceQbKj, 0),
        fmt(s.discrepancyPercent, 2),
      ])
    )
  );

  // =========================================================================
  // РАЗДЕЛ 6. ВОДЯНОЙ ЭКОНОМАЙЗЕР ВТИ
  // =========================================================================
  children.push(
    pHeading('6. РАСЧЁТ ЧУГУННОГО РЕБРИСТОГО ВОДЯНОГО ЭКОНОМАЙЗЕРА ВТИ', 1),
    pText(
      `Принят чугунный ребристый экономайзер системы ВТИ из труб Ø76×8 мм с квадратными рёбрами 146×146 мм длиной L = ${economizerPipe.lengthMm} мм (число труб в ряду n_1 = ${economizer.pipesPerRowN1} шт., число рядов по высоте z_2 = ${economizer.rowCountZ2}). Выполняется проверка запаса до температуры кипения (Δt_кип ≥ 20 °C) и скорости воды (w_в ≥ 0,25 м/с).`
    ),
    ...bySec(6).flatMap(pFormulaStep),
    ...makeSimpleTable(
      'Таблица 6.1 – Итоговые параметры водяного экономайзера ВТИ',
      ['Параметр экономайзера', 'Обозначение', 'Значение', 'Ед. изм.'],
      [
        ['Компоновка пакета', 'n_1 × z_2', `${economizer.pipesPerRowN1} × ${economizer.rowCountZ2}`, 'шт.'],
        ['Установленная поверхность нагрева', 'H_уст', fmt(economizer.installedSurfaceM2, 1), 'м²'],
        ['Температура воды на входе / выходе', 't′_в → t″_в', `${fmt(economizer.waterTempInC, 1)} → ${fmt(economizer.waterTempOutC, 1)}`, '°C'],
        ['Температура кипения и запас до кипения', 't_s / Δt_кип', `${fmt(economizer.boilingTempC, 1)} / ${fmt(economizer.subcoolingMarginC, 1)}`, '°C'],
        ['Скорость газов / скорость воды', 'w_г / w_в', `${fmt(economizer.gasVelocityMs, 2)} / ${fmt(economizer.waterVelocityMs, 2)}`, 'м/с'],
        ['Коэффициент теплопередачи', 'k_э', fmt(economizer.heatCoeffKE, 1), 'Вт/(м²·К)'],
        ['Масса чугунного экономайзера', 'M_э', fmt(economizer.totalMassKg, 0), 'кг'],
      ],
      [48, 18, 18, 16]
    )
  );

  const d6 = byId('economizer-vti');
  if (d6) children.push(...(await makeTguDrawingBlocks(d6)));

  // =========================================================================
  // РАЗДЕЛ 7. АЭРОДИНАМИЧЕСКИЙ РАСЧЁТ И ТДМ
  // =========================================================================
  children.push(
    pHeading('7. АЭРОДИНАМИЧЕСКИЙ РАСЧЁТ ТРАКТА И ПОДБОР ТЯГОДУТЬЕВЫХ МАШИН', 1),
    pText(
      `Определены местные и фрикционные сопротивления участков газового и воздушного трактов, самотяга дымовой трубы (H = ${fmt(aerodynamics.chimneyHeightM, 0)} м, диаметр устья D_у = ${fmt(aerodynamics.chimneyTopDiameterM, 2)} м) и подобраны дутьевой вентилятор и дымосос с учётом коэффициентов запаса по расходу (1,1) и напору (1,2).`
    ),
    ...bySec(7).flatMap(pFormulaStep),
    ...makeSimpleTable(
      'Таблица 7.1 – Сводка аэродинамических сопротивлений и выбор ТДМ',
      ['Участок / параметр', 'Значение', 'Ед. изм.'],
      [
        ['Сопротивление газоходов котла (ПП + I/II пучки)', fmt(aerodynamics.boilerGasResistancePa, 0), 'Па'],
        ['Сопротивление водяного экономайзера ВТИ', fmt(aerodynamics.economizerResistancePa, 0), 'Па'],
        ['Сопротивление боровов (стального и кирпичного)', fmt(aerodynamics.steelFlueResistancePa + aerodynamics.brickFlueResistancePa, 0), 'Па'],
        ['Самотяга дымовой трубы Δh_сам', fmt(aerodynamics.selfDraftPa, 0), 'Па'],
        ['Полный расчётный напор газового тракта H_д', fmt(aerodynamics.smokeCalcHeadPa, 0), 'Па'],
        ['Выбранный дымосос и мощность двигателя', `${aerodynamics.selectedSmokeModel} (${fmt(aerodynamics.smokeMotorPowerKw, 1)} кВт)`, '—'],
        ['Полный расчётный напор воздушного тракта H_в', fmt(aerodynamics.fanCalcHeadPa, 0), 'Па'],
        ['Выбранный дутьевой вентилятор и мощность', `${aerodynamics.selectedFanModel} (${fmt(aerodynamics.fanMotorPowerKw, 1)} кВт)`, '—'],
      ],
      [60, 25, 15]
    )
  );

  const d7 = byId('gas-air-tract');
  if (d7) children.push(...(await makeTguDrawingBlocks(d7)));

  // =========================================================================
  // РАЗДЕЛ 8. ПРИНЦИПИАЛЬНАЯ ТЕПЛОВАЯ СХЕМА
  // =========================================================================
  children.push(
    pHeading('8. ПРИНЦИПИАЛЬНАЯ ТЕПЛОВАЯ СХЕМА КОТЕЛЬНОЙ', 1),
    pText(
      `В котельной устанавливаются ${heatScheme.operatingBoilersCount} рабочих и 1 резервный котёл ${boiler.name} суммарной расчётной мощностью ${fmt(heatScheme.totalThermalCapacityMW, 2)} МВт (${fmt(heatScheme.totalThermalCapacityGcalH, 2)} Гкал/ч). Выполнены материальный и тепловой балансы сетевых подогревателей (ПСВ), расширителя непрерывной продувки (РНП) и атмосферного деаэратора.`
    ),
    ...bySec(8).flatMap(pFormulaStep),
    ...makeSimpleTable(
      'Таблица 8.1 – Подобранное вспомогательное оборудование тепловой схемы',
      ['Наименование оборудования', 'Марка / модель', 'Основные параметры'],
      [
        ['Деаэратор атмосферный', heatScheme.selectedDeaeratorModel, `P=${fmt(heatScheme.deaeratorPressureMPa, 2)} МПа, G_пв=${fmt(heatScheme.totalFeedWaterTh, 1)} т/ч`],
        ['Питательные насосы', heatScheme.selectedFeedPumpModel, `Q=${fmt(heatScheme.feedPumpFlowM3h, 1)} м³/ч, H=${fmt(heatScheme.feedPumpHeadM, 0)} м, N=${fmt(heatScheme.feedPumpMotorKw, 1)} кВт`],
        ['Сетевые насосы', heatScheme.networkPumpModel, `Q=${fmt(heatScheme.networkPumpFlowM3h, 1)} м³/ч, H=${fmt(heatScheme.networkPumpHeadM, 0)} м, N=${fmt(heatScheme.networkPumpMotorKw, 1)} кВт`],
        ['Подпиточные насосы теплосети', heatScheme.makeUpPumpModel, `Q=${fmt(heatScheme.makeUpPumpFlowM3h, 1)} м³/ч, H=${fmt(heatScheme.makeUpPumpHeadM, 0)} м, N=${fmt(heatScheme.makeUpPumpMotorKw, 1)} кВт`],
      ],
      [32, 26, 42]
    ),
    ...makeSimpleTable(
      'Таблица 8.2 – Условные обозначения элементов принципиальной тепловой схемы (позиции 1–29)',
      ['Поз.', 'Наименование элемента / трубопровода', 'Назначение в тепловой схеме'],
      THERMAL_SCHEME_LEGEND_29.map((item) => [String(item.pos), item.name, item.details]),
      [8, 42, 50]
    )
  );

  const d8a = byId('thermal-scheme');
  if (d8a) children.push(...(await makeTguDrawingBlocks(d8a)));
  const d8b = byId('calc-nodes');
  if (d8b) children.push(...(await makeTguDrawingBlocks(d8b)));

  // =========================================================================
  // РАЗДЕЛ 9. ВОДОПОДГОТОВИТЕЛЬНАЯ УСТАНОВКА (ВПУ)
  // =========================================================================
  children.push(
    pHeading('9. ВОДОПОДГОТОВИТЕЛЬНАЯ УСТАНОВКА (ВПУ)', 1),
    pText(
      `Принята двухступенчатая схема Na-катионирования с фильтрами I ступени ${wpu.stage1Model} (${wpu.stage1FiltersOperating} рабочих + 1 в регенерации) и II ступени ${wpu.stage2Model} (${wpu.stage2FiltersCount} шт.) на расчётный расход сырой воды Q_впу = ${fmt(wpu.rawWaterDemandTh, 2)} т/ч.`
    ),
    ...bySec(9).flatMap(pFormulaStep)
  );

  const d9 = byId('wpu-scheme');
  if (d9) children.push(...(await makeTguDrawingBlocks(d9)));

  // =========================================================================
  // РАЗДЕЛ 10. ТЭП И КОМПОНОВКА КОТЕЛЬНОЙ
  // =========================================================================
  children.push(
    pHeading('10. ТЕХНИКО-ЭКОНОМИЧЕСКИЕ ПОКАЗАТЕЛИ И КОМПОНОВКА КОТЕЛЬНОЙ', 1),
    ...bySec(10).flatMap(pFormulaStep),
    ...makeSimpleTable(
      'Таблица 10.1 – Сводные технико-экономические показатели (ТЭП) котельной',
      ['Показатель', 'Обозначение', 'Значение', 'Ед. изм.'],
      [
        ['Установленная тепловая мощность', 'ΣQ_уст', fmt(heatScheme.totalThermalCapacityMW, 2), 'МВт'],
        ['КПД котлоагрегата брутто', 'η_к.а.^бр', fmt(heatBalance.etaGross, 2), '%'],
        ['Годовой отпуск теплоты потребителям', 'ΣQ_год^отп', Math.round(tep.annualHeatDeliveredGJ).toLocaleString('ru-RU'), 'ГДж/год'],
        ['Годовой расход условного топлива', 'B_у.т.', Math.round(tep.annualRefFuelTons).toLocaleString('ru-RU'), 'т у.т./год'],
        ['Удельный расход условного топлива', 'b_отп^у', `${fmt(tep.specificRefFuelKgPerGJ, 2)} (${fmt(tep.specificRefFuelKgPerGcal, 1)})`, 'кг у.т./ГДж (Гкал)'],
        ['Капитальные вложения в котельную', 'К', fmt(tep.capitalInvestmentThousandRub, 1), 'тыс. руб.'],
        ['Годовые эксплуатационные затраты', 'ΣC_год', fmt(tep.totalAnnualCostThousandRub, 1), 'тыс. руб./год'],
        ['Себестоимость отпущенной теплоты', 'a_т', `${fmt(tep.heatCostPerGJ, 2)} (${fmt(tep.heatCostPerGcal, 2)})`, 'руб./ГДж (Гкал)'],
      ],
      [48, 18, 18, 16]
    )
  );

  const d10 = byId('boiler-house-plan');
  if (d10) children.push(...(await makeTguDrawingBlocks(d10)));

  // =========================================================================
  // ЗАКЛЮЧЕНИЕ И СПИСОК ИСТОЧНИКОВ
  // =========================================================================
  children.push(
    pHeading('ЗАКЛЮЧЕНИЕ', 1),
    pText(
      `В ходе выполнения курсового проекта выполнен полный комплекс тепловых, поверочных, аэродинамических, гидравлических и технико-экономических расчётов для котельной с котлоагрегатами ${boiler.name} (${heatScheme.operatingBoilersCount} рабочих и 1 резервный) при сжигании топлива «${fuel.name}» (шифр ${fuel.code}).`
    ),
    pText(
      `КПД котлоагрегата брутто составил η_к.а.^бр = ${fmt(heatBalance.etaGross, 2)} %, температура газов на выходе из топки ϑ_т″ = ${fmt(furnace.furnaceExitTempC, 1)} °C, в чугунном ребристом экономайзере ВТИ (${economizer.pipesPerRowN1}×${economizer.rowCountZ2}, H = ${fmt(economizer.installedSurfaceM2, 1)} м²) температура воды повышается до ${fmt(economizer.waterTempOutC, 1)} °C при запасе до кипения Δt_кип = ${fmt(economizer.subcoolingMarginC, 1)} °C. Удельный расход условного топлива составил ${fmt(tep.specificRefFuelKgPerGJ, 2)} кг у.т./ГДж, себестоимость отпущенной теплоты — ${fmt(tep.heatCostPerGJ, 2)} руб./ГДж.`
    ),
    pHeading('СПИСОК ИСПОЛЬЗОВАННОЙ ЛИТЕРАТУРЫ', 1),
    pText('1. Карницкий Н. Б., Руденков Б. М., Чиж В. А. Теплогенерирующие установки: методическое пособие к курсовому проекту. — Минск: БНТУ, 2005.'),
    pText('2. Тепловой расчёт котельных агрегатов (нормативный метод) / Под ред. Н. В. Кузнецова и др. — СПб.: НПО ЦКТИ, 1998.'),
    pText('3. Аэродинамический расчёт котельных установок (нормативный метод) / Под ред. С. И. Мочана. — Л.: Энергия, 1977.'),
    pText('4. Делягин Г. Н., Лебедев В. И., Пермяков Б. А. Теплогенерирующие установки. — М.: Стройиздат, 1986.')
  );

  return new Document({
    creator: 'БНТУ ТГУ-Калькулятор',
    title: `Пояснительная записка ТГУ — ${boiler.name} (шифр ${fuel.code})`,
    description: 'Тепловой и аэродинамический расчёт котлоагрегата и котельной',
    sections: [
      {
        properties: {
          page: {
            margin: {
              top: 709,
              bottom: 709,
              left: 1417,
              right: 567,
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

export async function buildTguCourseworkDocxBuffer(
  calc: TguCourseworkCalculation
): Promise<Uint8Array> {
  const doc = await buildTguCourseworkWordDocument(calc);
  const u8 = await Packer.toBuffer(doc);
  return new Uint8Array(u8);
}

export async function exportTguCourseworkToWord(
  calc: TguCourseworkCalculation
): Promise<void> {
  const doc = await buildTguCourseworkWordDocument(calc);
  const blob = await Packer.toBlob(doc);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const safeBoiler = calc.boiler.id.replace(/[^\wа-яА-ЯёЁ-]+/g, '_');
  link.href = url;
  link.download = `ПЗ_ТГУ_БНТУ_${safeBoiler}_вариант_${calc.fuel.code}.docx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
