/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Векторные инженерные чертежи и схемы по ГОСТ 2.306 / ЕСКД для курсового проекта ТГУ (БНТУ):
 *  1. Продольный и поперечный разрез котлоагрегата (ДКВР / КЕ / ДЕ / КВ)
 *  2. Схема газовоздушного тракта и аэродинамического расчёта
 *  3. Графики H-ϑ и теплового расчёта конвективных пучков Q_б(ϑ″), Q_т(ϑ″)
 *  4. Разрез водяного чугунного ребристого экономайзера ВТИ (Ø76×8, 146×146)
 *  5. Принципиальная тепловая схема котельной с позициями 1–29 (лист А3)
 *  6. Расчётные схемы узлов тепловой схемы (ПСВ I/II, РНП, Деаэратор, ПСВ сырой воды)
 *  7. Технологическая схема 2-ступенчатой Na-катионитной ВПУ
 *  8. План и поперечный разрез котельной с дымовой трубой (M 1:100)
 */

import type { TguCourseworkCalculation } from '../logic/tguCalculations';

export interface LegendItem29 {
  pos: number;
  name: string;
  details: string;
}

/** 29 позиций условных обозначений принципиальной тепловой схемы (по образцу листа А3 БНТУ) */
export const THERMAL_SCHEME_LEGEND_29: LegendItem29[] = [
  { pos: 1, name: 'Трубопровод сырой воды', details: 'Исходная вода из водопровода на ХВО и ПСВ' },
  { pos: 2, name: 'Трубопровод КПЦВ', details: 'Контур подогрева циркуляционной воды' },
  { pos: 3, name: 'Регенерационный трубопровод', details: 'Раствор NaCl из солевого бака на фильтры' },
  { pos: 4, name: 'Трубопровод очищенной воды', details: 'Умягчённая вода после II ступени ВПУ' },
  { pos: 5, name: 'Солепроводящий трубопровод', details: 'Подача солевого раствора в эжектор' },
  { pos: 6, name: 'Паропровод', details: 'Сборный паропровод насыщенного / перегретого пара' },
  { pos: 7, name: 'Трубопровод втор. вскипания', details: 'Вторичный пар из РНП в деаэратор 0,12 МПа' },
  { pos: 8, name: 'Питат. трубопровод котлов', details: 'Напорный коллектор питательной воды после насосов' },
  { pos: 9, name: 'Подогреватель', details: 'Подогреватель сырой воды / сетевой воды (ПСВ)' },
  { pos: 10, name: 'Центр. питат. трубопровод', details: 'Магистраль от деаэратора к питательным насосам' },
  { pos: 11, name: 'Постоянная продувка', details: 'Линия непрерывной продувки котлов к РНП' },
  { pos: 12, name: 'Периодическая продувка', details: 'Дренаж шлама из нижних коллекторов и барабана' },
  { pos: 13, name: 'Паропровод', details: 'Линия пара собственных нужд и на ПСВ' },
  { pos: 14, name: 'Сборный трубопровод СП', details: 'Отбор пара на собственные нужды котельной' },
  { pos: 15, name: 'Концентрат из расширителя', details: 'Сброс продувочной воды из РНП в теплообменник' },
  { pos: 16, name: 'Подпитка тепловых сетей', details: 'Линия подпитки обратной сетевой магистрали' },
  { pos: 17, name: 'Конденсат в деаэратор', details: 'Возврат конденсата от ПСВ и внешних потребителей' },
  { pos: 18, name: 'Трубопровод КСП', details: 'Конденсат сетевых подогревателей' },
  { pos: 19, name: 'Теплосеть обратная', details: 'Обратный сетевой трубопровод t_обр' },
  { pos: 20, name: 'Теплосеть прямая', details: 'Прямой сетевой трубопровод t_пр' },
  { pos: 21, name: 'Солевая емкость', details: 'Бак мокрого хранения соли и приготовления раствора' },
  { pos: 22, name: 'Na-катионитовый фильтр', details: 'Фильтры I и II ступени ВПУ' },
  { pos: 23, name: 'Резервуар регенер. раствора', details: 'Бак мерник раствора NaCl 8–10%' },
  { pos: 24, name: 'Расширитель', details: 'Расширитель непрерывной продувки РНП (0,15 МПа)' },
  { pos: 25, name: 'Подпиточные насосы', details: 'Центробежные насосы подпитки теплосети' },
  { pos: 26, name: 'Водяной экономайзер', details: 'Чугунный ребристый экономайзер ВТИ за котлом' },
  { pos: 27, name: 'Котёл паровой / водогрейный', details: 'Котлоагрегаты котельной (рабочие + резервный)' },
  { pos: 28, name: 'Деаэратор', details: 'Атмосферный деаэратор ДА (0,12 МПа, 104 °C)' },
  { pos: 29, name: 'Редукционный клапан', details: 'РУ / РОУ снижения давления пара на ПСВ и ДА' },
];

export interface TguDrawingSpec {
  id: string;
  figureNumber: string;
  title: string;
  subtitle: string;
  widthPx: number;
  heightPx: number;
  svg: string;
}

function esc(v: string | number): string {
  return String(v)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmt(val: number, d = 1): string {
  return Number.isFinite(val) ? val.toFixed(d).replace('.', ',') : '—';
}

const SHARED_CAD_DEFS = `
  <defs>
    <pattern id="tgu-hatch-steel" width="8" height="8" patternUnits="userSpaceOnUse">
      <path d="M0,8 L8,0 M-2,2 L2,-2 M6,10 L10,6" stroke="#1e293b" stroke-width="0.65" />
    </pattern>
    <pattern id="tgu-hatch-brick" width="12" height="8" patternUnits="userSpaceOnUse">
      <path d="M0,0 L12,0 M0,4 L12,4 M6,0 L6,4 M0,4 L0,8 M12,4 L12,8" stroke="#334155" stroke-width="0.6" />
    </pattern>
    <pattern id="tgu-hatch-concrete" width="10" height="10" patternUnits="userSpaceOnUse">
      <path d="M0,10 L10,0" stroke="#475569" stroke-width="0.55" />
      <circle cx="3" cy="3" r="0.6" fill="#334155" />
      <circle cx="7" cy="7" r="0.6" fill="#334155" />
    </pattern>
    <pattern id="tgu-hatch-insul" width="10" height="10" patternUnits="userSpaceOnUse">
      <path d="M0,0 L10,10 M10,0 L0,10" stroke="#475569" stroke-width="0.55" />
    </pattern>
    <marker id="tgu-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M0,1.5 L9,5 L0,8.5 z" fill="#111827" />
    </marker>
    <marker id="tgu-arrow-red" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M0,1.5 L9,5 L0,8.5 z" fill="#dc2626" />
    </marker>
    <marker id="tgu-arrow-blue" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M0,1.5 L9,5 L0,8.5 z" fill="#2563eb" />
    </marker>
  </defs>
`;

/**
 * Рамка и основной штамп ЕСКД по ГОСТ 2.104-2006 в правом нижнем углу чертежа
 */
function renderEskdFrame(
  W: number,
  H: number,
  sheetTitle: string,
  docCode: string,
  calc: TguCourseworkCalculation,
  scale = 'Б/М',
  sheetNum = 1,
  totalSheets = 8
): string {
  const mL = 26;
  const mT = 10;
  const mR = 10;
  const mB = 10;
  const x1 = mL;
  const y1 = mT;
  const x2 = W - mR;
  const y2 = H - mB;
  const stampW = 290;
  const stampH = 56;
  const sx = x2 - stampW;
  const sy = y2 - stampH;
  const student = calc.input.studentName?.trim() || 'Студент';
  const group = calc.input.groupName?.trim() || 'БНТУ ФЭС';

  return `
    <!-- Внешняя и внутренняя рамки ГОСТ -->
    <rect x="2" y="2" width="${W - 4}" height="${H - 4}" fill="#ffffff" stroke="#94a3b8" stroke-width="0.6" />
    <rect x="${x1}" y="${y1}" width="${x2 - x1}" height="${y2 - y1}" fill="none" stroke="#111827" stroke-width="1.6" />
    <!-- Боковая табличка слева -->
    <rect x="6" y="${y2 - 170}" width="20" height="170" fill="none" stroke="#111827" stroke-width="0.9" />
    <text x="19" y="${y2 - 85}" font-size="7.5" font-family="Times New Roman, serif" fill="#334155" text-anchor="middle" transform="rotate(-90 19 ${y2 - 85})">Инв. № подл. | Подп. и дата | Шифр ${esc(calc.fuel.code)}</text>

    <!-- Основная надпись (Форма 1) -->
    <rect x="${sx}" y="${sy}" width="${stampW}" height="${stampH}" fill="#ffffff" stroke="#111827" stroke-width="1.3" />
    <line x1="${sx}" y1="${sy + 20}" x2="${x2}" y2="${sy + 20}" stroke="#111827" stroke-width="0.9" />
    <line x1="${sx}" y1="${sy + 38}" x2="${x2}" y2="${sy + 38}" stroke="#111827" stroke-width="0.8" />
    <line x1="${sx + 100}" y1="${sy}" x2="${sx + 100}" y2="${y2}" stroke="#111827" stroke-width="0.9" />
    <line x1="${sx + 215}" y1="${sy + 20}" x2="${sx + 215}" y2="${y2}" stroke="#111827" stroke-width="0.8" />
    <line x1="${sx + 48}" y1="${sy}" x2="${sx + 48}" y2="${y2}" stroke="#111827" stroke-width="0.7" />
    <line x1="${sx}" y1="${sy + 10}" x2="${sx + 100}" y2="${sy + 10}" stroke="#111827" stroke-width="0.6" />
    <line x1="${sx}" y1="${sy + 29}" x2="${sx + 100}" y2="${sy + 29}" stroke="#111827" stroke-width="0.6" />
    <line x1="${sx}" y1="${sy + 47}" x2="${sx + 100}" y2="${sy + 47}" stroke="#111827" stroke-width="0.6" />

    <text x="${sx + 24}" y="${sy + 8}" font-size="6.8" font-family="Times New Roman, serif" text-anchor="middle">Разраб.</text>
    <text x="${sx + 74}" y="${sy + 8}" font-size="6.8" font-family="Times New Roman, serif" text-anchor="middle">${esc(student)}</text>
    <text x="${sx + 24}" y="${sy + 17.5}" font-size="6.8" font-family="Times New Roman, serif" text-anchor="middle">Пров.</text>
    <text x="${sx + 74}" y="${sy + 17.5}" font-size="6.8" font-family="Times New Roman, serif" text-anchor="middle">Каф. ТГВ</text>
    <text x="${sx + 24}" y="${sy + 27}" font-size="6.8" font-family="Times New Roman, serif" text-anchor="middle">Т.контр.</text>
    <text x="${sx + 24}" y="${sy + 36}" font-size="6.8" font-family="Times New Roman, serif" text-anchor="middle">Н.контр.</text>
    <text x="${sx + 24}" y="${sy + 45}" font-size="6.8" font-family="Times New Roman, serif" text-anchor="middle">Утв.</text>
    <text x="${sx + 74}" y="${sy + 45}" font-size="6.8" font-family="Times New Roman, serif" text-anchor="middle">${esc(group)}</text>

    <text x="${sx + 195}" y="${sy + 14}" font-size="9.5" font-weight="bold" font-family="Times New Roman, serif" text-anchor="middle">${esc(docCode)}</text>
    <text x="${sx + 157}" y="${sy + 32}" font-size="8.2" font-weight="bold" font-family="Times New Roman, serif" text-anchor="middle">${esc(sheetTitle)}</text>
    <text x="${sx + 157}" y="${sy + 50}" font-size="7.5" font-family="Times New Roman, serif" text-anchor="middle">Котёл ${esc(calc.boiler.name)} · Топливо шифр ${esc(calc.fuel.code)}</text>

    <text x="${sx + 252}" y="${sy + 29}" font-size="6.8" font-family="Times New Roman, serif" text-anchor="middle">Лит. | Масштаб</text>
    <text x="${sx + 252}" y="${sy + 37}" font-size="7.2" font-weight="bold" font-family="Times New Roman, serif" text-anchor="middle">У    ${esc(scale)}</text>
    <text x="${sx + 252}" y="${sy + 50}" font-size="6.8" font-family="Times New Roman, serif" text-anchor="middle">Лист ${sheetNum} | Листов ${totalSheets}</text>
  `;
}

function dimLineH(x1: number, x2: number, y: number, label: string): string {
  const mid = (x1 + x2) / 2;
  return `
    <line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="#111827" stroke-width="0.9" marker-start="url(#tgu-arrow)" marker-end="url(#tgu-arrow)" />
    <line x1="${x1}" y1="${y - 6}" x2="${x1}" y2="${y + 6}" stroke="#111827" stroke-width="0.8" />
    <line x1="${x2}" y1="${y - 6}" x2="${x2}" y2="${y + 6}" stroke="#111827" stroke-width="0.8" />
    <rect x="${mid - 34}" y="${y - 11}" width="68" height="12" fill="#ffffff" />
    <text x="${mid}" y="${y - 2}" font-size="8.5" font-family="Times New Roman, serif" text-anchor="middle" fill="#111827">${esc(label)}</text>
  `;
}

function dimLineV(x: number, y1: number, y2: number, label: string): string {
  const mid = (y1 + y2) / 2;
  return `
    <line x1="${x}" y1="${y1}" x2="${x}" y2="${y2}" stroke="#111827" stroke-width="0.9" marker-start="url(#tgu-arrow)" marker-end="url(#tgu-arrow)" />
    <line x1="${x - 6}" y1="${y1}" x2="${x + 6}" y2="${y1}" stroke="#111827" stroke-width="0.8" />
    <line x1="${x - 6}" y1="${y2}" x2="${x + 6}" y2="${y2}" stroke="#111827" stroke-width="0.8" />
    <rect x="${x - 24}" y="${mid - 7}" width="48" height="14" fill="#ffffff" />
    <text x="${x}" y="${mid + 3}" font-size="8.2" font-family="Times New Roman, serif" text-anchor="middle" fill="#111827">${esc(label)}</text>
  `;
}

function posBadge(x: number, y: number, num: number | string): string {
  return `
    <circle cx="${x}" cy="${y}" r="8.5" fill="#ffffff" stroke="#111827" stroke-width="1.1" />
    <text x="${x}" y="${y + 3.2}" font-size="8.5" font-weight="bold" font-family="Times New Roman, serif" text-anchor="middle" fill="#111827">${esc(num)}</text>
  `;
}

/**
 * 1. Чертёж продольного и поперечного разреза котлоагрегата (ДКВР / КЕ / ДЕ / КВ)
 */
export function generateBoilerSectionSvg(calc: TguCourseworkCalculation): string {
  const W = 820;
  const H = 430;
  const { boiler, furnace, convective, fuel } = calc;
  const isHotWater = boiler.type === 'hot_water';
  const isStoker = boiler.grateAreaM2 > 0;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
    ${SHARED_CAD_DEFS}
    ${renderEskdFrame(W, H, `Котёл ${boiler.name} (разрез)`, 'КП.ТГУ.01.00 СБ', calc, '1:50', 1, 8)}

    <text x="415" y="32" font-size="12.5" font-weight="bold" font-family="Times New Roman, serif" text-anchor="middle" fill="#111827">
      Продольный и поперечный разрезы котлоагрегата ${esc(boiler.name)}
    </text>

    <!-- ЛЕВАЯ ЧАСТЬ: ПРОДОЛЬНЫЙ РАЗРЕЗ А–А -->
    <text x="235" y="54" font-size="10.5" font-weight="bold" font-family="Times New Roman, serif" text-anchor="middle">Разрез А–А (продольный)</text>

    <!-- Обмуровка и каркас котла -->
    <rect x="65" y="75" width="350" height="240" fill="url(#tgu-hatch-brick)" stroke="#111827" stroke-width="1.4" />
    <rect x="82" y="92" width="316" height="205" fill="#ffffff" stroke="#111827" stroke-width="1.1" />

    <!-- Перегородка между топкой и конвективной частью -->
    <rect x="226" y="138" width="12" height="159" fill="url(#tgu-hatch-brick)" stroke="#111827" stroke-width="1.1" />
    <!-- Газоход I и II пучков (перегородка между пучками) -->
    <rect x="312" y="92" width="10" height="150" fill="url(#tgu-hatch-brick)" stroke="#111827" stroke-width="1" />

    ${!isHotWater ? `
      <!-- Верхний и нижний барабаны -->
      <circle cx="290" cy="112" r="24" fill="#e2e8f0" stroke="#111827" stroke-width="1.6" />
      <circle cx="290" cy="112" r="19" fill="#ffffff" stroke="#111827" stroke-width="0.9" />
      <path d="M271,112 L309,112" stroke="#2563eb" stroke-width="1.2" stroke-dasharray="4 2" />
      <text x="290" y="106" font-size="7.2" font-family="Times New Roman, serif" text-anchor="middle">Пар</text>
      <circle cx="290" cy="272" r="18" fill="#e2e8f0" stroke="#111827" stroke-width="1.6" />
      <circle cx="290" cy="272" r="13" fill="#ffffff" stroke="#111827" stroke-width="0.9" />
      <text x="290" y="275" font-size="7" font-family="Times New Roman, serif" text-anchor="middle">НБ</text>
    ` : `
      <!-- Верхний и нижний коллекторы водогрейного котла -->
      <rect x="100" y="96" width="280" height="14" fill="#e2e8f0" stroke="#111827" stroke-width="1.3" />
      <rect x="100" y="280" width="280" height="12" fill="#e2e8f0" stroke="#111827" stroke-width="1.3" />
      <text x="240" y="106" font-size="8" font-family="Times New Roman, serif" text-anchor="middle">Выход сетевой воды ${fmt(boiler.outletTempC, 0)} °C</text>
    `}

    <!-- Трубы экранов топки (H_л) -->
    ${[100, 120, 140, 160, 180, 200].map((x) => `<line x1="${x}" y1="96" x2="${x}" y2="288" stroke="#111827" stroke-width="1.1" />`).join('')}

    <!-- Факел / слоевая топка -->
    ${isStoker ? `
      <rect x="90" y="274" width="132" height="18" fill="url(#tgu-hatch-steel)" stroke="#111827" stroke-width="1.2" />
      <path d="M98,274 L125,256 L175,256 L210,274 Z" fill="#fef3c7" stroke="#d97706" stroke-width="1" />
      <text x="155" y="268" font-size="7.5" font-family="Times New Roman, serif" text-anchor="middle">Слой R=${fmt(boiler.grateAreaM2, 1)} м²</text>
    ` : `
      <rect x="52" y="205" width="38" height="22" fill="#cbd5e1" stroke="#111827" stroke-width="1.2" />
      <path d="M92,216 C125,195 170,192 205,215 C170,238 125,235 92,216 Z" fill="#ffedd5" stroke="#ea580c" stroke-width="1.1" stroke-dasharray="3 2" />
      <text x="152" y="220" font-size="8" font-weight="bold" font-family="Times New Roman, serif" text-anchor="middle" fill="#9a3412">Топка Vт=${fmt(boiler.furnaceVolumeM3, 1)} м³</text>
    `}

    <!-- Кипятильные трубы I и II конвективных пучков -->
    ${[246, 258, 270, 282, 294, 304].map((x) => `<line x1="${x}" y1="125" x2="${x}" y2="262" stroke="#111827" stroke-width="1.3" />`).join('')}
    ${[332, 344, 356, 368, 380].map((x) => `<line x1="${x}" y1="125" x2="${x}" y2="262" stroke="#111827" stroke-width="1.1" />`).join('')}

    ${convective.superheater ? `
      <rect x="239" y="138" width="26" height="54" fill="#fee2e2" stroke="#b91c1c" stroke-width="1.2" />
      <text x="252" y="167" font-size="7" font-weight="bold" font-family="Times New Roman, serif" text-anchor="middle" fill="#991b1b">ПП</text>
    ` : ''}

    <!-- Стрелки движения дымовых газов -->
    <path d="M180,185 L220,120 L275,120 L275,260 L322,260 L358,150 L432,150" fill="none" stroke="#dc2626" stroke-width="1.6" stroke-dasharray="5 3" marker-end="url(#tgu-arrow-red)" />
    <text x="415" y="140" font-size="8" font-weight="bold" font-family="Times New Roman, serif" fill="#b91c1c">К ВЭ (${fmt(convective.bundle2.gasTempOutC, 0)} °C)</text>

    <!-- Размеры и сноски -->
    ${dimLineH(65, 415, 342, `L котла (Hл=${fmt(boiler.radiantSurfaceM2, 1)} м²)`)}
    ${dimLineV(46, 75, 315, 'H ≈ 4,8 м')}
    <text x="155" y="128" font-size="8.2" font-family="Times New Roman, serif" text-anchor="middle">ϑ_т″ = ${fmt(furnace.furnaceExitTempC, 0)} °C</text>
    <text x="275" y="294" font-size="7.8" font-family="Times New Roman, serif" text-anchor="middle">Пучок I (${fmt(boiler.convectiveBundle1M2, 1)} м²)</text>
    <text x="360" y="294" font-size="7.8" font-family="Times New Roman, serif" text-anchor="middle">Пучок II (${fmt(boiler.convectiveBundle2M2, 1)} м²)</text>

    <!-- ПРАВАЯ ЧАСТЬ: ПОПЕРЕЧНЫЙ РАЗРЕЗ Б–Б И ТЕХНИЧЕСКАЯ ХАРАКТЕРИСТИКА -->
    <text x="615" y="54" font-size="10.5" font-weight="bold" font-family="Times New Roman, serif" text-anchor="middle">Разрез Б–Б и параметры</text>
    <rect x="495" y="75" width="240" height="220" fill="url(#tgu-hatch-brick)" stroke="#111827" stroke-width="1.4" />
    <rect x="513" y="92" width="204" height="186" fill="#ffffff" stroke="#111827" stroke-width="1.1" />
    <!-- Боковые и потолочные экраны -->
    <rect x="515" y="94" width="6" height="182" fill="#475569" />
    <rect x="709" y="94" width="6" height="182" fill="#475569" />
    <circle cx="615" cy="116" r="21" fill="#e2e8f0" stroke="#111827" stroke-width="1.4" />
    <circle cx="615" cy="256" r="16" fill="#e2e8f0" stroke="#111827" stroke-width="1.4" />
    <path d="M518,165 C555,112 675,112 712,165" fill="none" stroke="#111827" stroke-width="1.3" />
    <circle cx="615" cy="200" r="24" fill="#ffedd5" stroke="#ea580c" stroke-width="1.1" stroke-dasharray="3 2" />
    <text x="615" y="203" font-size="8.5" font-family="Times New Roman, serif" text-anchor="middle">q_V = ${fmt(furnace.furnaceVolumeHeatLoadKWm3, 1)} кВт/м³</text>

    ${dimLineH(495, 735, 314, 'Ширина обмуровки B')}

    <!-- Таблица параметров -->
    <rect x="460" y="330" width="335" height="24" fill="#f8fafc" stroke="#111827" stroke-width="0.9" />
    <text x="468" y="345" font-size="8.2" font-family="Times New Roman, serif">
      Номинал: ${fmt(boiler.nominalCapacity, 1)} ${esc(boiler.capacityUnit)} · P=${fmt(boiler.pressureMPa, 2)} МПа · Топливо: ${esc(fuel.name)}
    </text>
  </svg>`;
}

/**
 * 2. Схема газовоздушного тракта и аэродинамики (ВЗУ — ДВ — Топка — Газоходы — ВЭ — Дымосос — Труба)
 */
export function generateGasAirTractSvg(calc: TguCourseworkCalculation): string {
  const W = 820;
  const H = 410;
  const { aerodynamics: ad, furnace, convective, economizer, boiler } = calc;

  const nodes = [
    { x: 52, y: 245, w: 62, h: 42, title: 'ВЗУ / ДВ', sub: ad.selectedFanModel, dp: `H_в=${Math.round(ad.fanCalcHeadPa)} Па`, fill: '#dbeafe' },
    { x: 145, y: 245, w: 68, h: 42, title: 'Горелка', sub: 'Воздуховод', dp: `Δh=${Math.round(ad.airDuctResistancePa + ad.burnerOrGrateResistancePa)} Па`, fill: '#e0f2fe' },
    { x: 245, y: 170, w: 82, h: 86, title: 'Топка', sub: `${boiler.name}`, dp: `ϑт″=${fmt(furnace.furnaceExitTempC, 0)}°C`, fill: '#ffedd5' },
    { x: 356, y: 170, w: 86, h: 86, title: 'Пучки I+II', sub: `${convective.superheater ? 'ПП + ' : ''}КП1+КП2`, dp: `Δh=${Math.round(ad.boilerGasResistancePa)} Па`, fill: '#fee2e2' },
    { x: 472, y: 170, w: 78, h: 86, title: 'ВЭ ВТИ', sub: `${economizer.pipesPerRowN1}×${economizer.rowCountZ2}`, dp: `Δh=${Math.round(ad.economizerResistancePa)} Па`, fill: '#fef3c7' },
    { x: 580, y: 188, w: 66, h: 52, title: 'Боров', sub: `w=${fmt(ad.flueVelocityMs, 1)} м/с`, dp: `Δh=${Math.round(ad.steelFlueResistancePa + ad.brickFlueResistancePa)} Па`, fill: '#f1f5f9' },
    { x: 676, y: 188, w: 66, h: 52, title: 'Дымосос', sub: ad.selectedSmokeModel, dp: `H_д=${Math.round(ad.smokeCalcHeadPa)} Па`, fill: '#e2e8f0' },
  ];

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
    ${SHARED_CAD_DEFS}
    ${renderEskdFrame(W, H, 'Аэродинамическая схема', 'КП.ТГУ.07.00 СХ', calc, 'Б/М', 2, 8)}

    <text x="415" y="30" font-size="12.5" font-weight="bold" font-family="Times New Roman, serif" text-anchor="middle">
      Расчётная схема газовоздушного тракта котлоагрегата ${esc(boiler.name)}
    </text>

    <!-- Соединительные воздуховоды и газоходы -->
    <line x1="114" y1="266" x2="145" y2="266" stroke="#2563eb" stroke-width="2.2" marker-end="url(#tgu-arrow-blue)" />
    <path d="M213,266 L232,266 L232,225 L245,225" fill="none" stroke="#2563eb" stroke-width="2.2" marker-end="url(#tgu-arrow-blue)" />
    <line x1="327" y1="212" x2="356" y2="212" stroke="#dc2626" stroke-width="2.2" marker-end="url(#tgu-arrow-red)" />
    <line x1="442" y1="212" x2="472" y2="212" stroke="#dc2626" stroke-width="2.2" marker-end="url(#tgu-arrow-red)" />
    <line x1="550" y1="212" x2="580" y2="212" stroke="#dc2626" stroke-width="2.2" marker-end="url(#tgu-arrow-red)" />
    <line x1="646" y1="212" x2="676" y2="212" stroke="#dc2626" stroke-width="2.2" marker-end="url(#tgu-arrow-red)" />
    <line x1="742" y1="212" x2="764" y2="212" stroke="#dc2626" stroke-width="2.2" />

    <!-- Дымовая труба -->
    <polygon points="755,285 786,285 779,68 762,68" fill="url(#tgu-hatch-brick)" stroke="#111827" stroke-width="1.3" />
    <path d="M770,66 L770,46" stroke="#dc2626" stroke-width="2" marker-end="url(#tgu-arrow-red)" />
    <text x="748" y="62" font-size="8.2" font-weight="bold" font-family="Times New Roman, serif" text-anchor="end">Дымовая труба</text>
    <text x="748" y="74" font-size="8" font-family="Times New Roman, serif" text-anchor="end">H=${fmt(ad.chimneyHeightM, 0)} м, Dу=${fmt(ad.chimneyTopDiameterM, 2)} м</text>
    <text x="748" y="86" font-size="7.8" font-family="Times New Roman, serif" text-anchor="end">Δh_сам=${Math.round(ad.selfDraftPa)} Па</text>

    <!-- Блоки тракта -->
    ${nodes.map((n, idx) => `
      <rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="3" fill="${n.fill}" stroke="#111827" stroke-width="1.2" />
      <text x="${n.x + n.w / 2}" y="${n.y + 18}" font-size="9" font-weight="bold" font-family="Times New Roman, serif" text-anchor="middle">${esc(n.title)}</text>
      <text x="${n.x + n.w / 2}" y="${n.y + 32}" font-size="7.6" font-family="Times New Roman, serif" text-anchor="middle">${esc(n.sub)}</text>
      <text x="${n.x + n.w / 2}" y="${n.y + n.h + 13}" font-size="7.8" font-weight="bold" font-family="Times New Roman, serif" text-anchor="middle" fill="#1e293b">${esc(n.dp)}</text>
      ${posBadge(n.x + 9, n.y - 10, idx + 1)}
    `).join('')}

    <!-- Таблица итогов аэродинамики -->
    <rect x="44" y="320" width="445" height="62" fill="#f8fafc" stroke="#111827" stroke-width="0.9" />
    <text x="54" y="337" font-size="8.6" font-weight="bold" font-family="Times New Roman, serif">Итоговые данные тягодутьевого расчёта (коэффициенты запаса 1,1 / 1,2):</text>
    <text x="54" y="352" font-size="8.2" font-family="Times New Roman, serif">
      • Газовый тракт: Δh_гт = ${Math.round(ad.totalGasTractHeadPa)} Па (с учётом самотяги ${Math.round(ad.selfDraftPa)} Па) · N_д = ${fmt(ad.smokeMotorPowerKw, 1)} кВт (${esc(ad.selectedSmokeModel)})
    </text>
    <text x="54" y="367" font-size="8.2" font-family="Times New Roman, serif">
      • Воздушный тракт: H_в = ${Math.round(ad.fanCalcHeadPa)} Па · L_в = ${Math.round(ad.fanCalcFlowM3h)} м³/ч · N_в = ${fmt(ad.fanMotorPowerKw, 1)} кВт (${esc(ad.selectedFanModel)})
    </text>
  </svg>`;
}

/**
 * 3. Диаграмма H-ϑ и графический баланс конвективных пучков Q_б(ϑ″) и Q_т(ϑ″)
 */
export function generateHThetaAndBundlesSvg(calc: TguCourseworkCalculation): string {
  const W = 820;
  const H = 410;
  const rows = calc.volumes.hThetaSeries;
  const b1 = calc.convective.bundle1;
  const b2 = calc.convective.bundle2;

  // Левая область графика: H-theta
  const p1X = 68;
  const p1Y = 58;
  const p1W = 335;
  const p1H = 265;
  const maxT = Math.max(...rows.map((r) => r.tempC), 2000);
  const maxH = Math.max(...rows.map((r) => r.hAlpha16), 1000) * 1.05;
  const xMap1 = (t: number) => p1X + (t / maxT) * p1W;
  const yMap1 = (h: number) => p1Y + p1H - (h / maxH) * p1H;

  const curves = [
    { key: 'hAlpha10' as const, label: 'α=1,0', color: '#1d4ed8' },
    { key: 'hAlpha12' as const, label: 'α=1,2', color: '#059669' },
    { key: 'hAlpha14' as const, label: 'α=1,4', color: '#d97706' },
    { key: 'hAlpha16' as const, label: 'α=1,6', color: '#dc2626' },
  ];

  // Правая область графика: Q_б(ϑ″) и Q_т(ϑ″) для I и II пучков
  const p2X = 468;
  const p2Y = 58;
  const p2W = 318;
  const p2H = 225;
  const pts1 = b1.qCurvePoints;
  const pts2 = b2.qCurvePoints;
  const allPts = [...pts1, ...pts2];
  const minT2 = allPts.length ? Math.min(...allPts.map((p) => p.tempC)) - 40 : 200;
  const maxT2 = allPts.length ? Math.max(...allPts.map((p) => p.tempC)) + 40 : 1000;
  const maxQ2 = allPts.length ? Math.max(...allPts.map((p) => Math.max(p.QbKj, p.QtKj))) * 1.1 : 10000;
  const xMap2 = (t: number) => p2X + ((t - minT2) / Math.max(1, maxT2 - minT2)) * p2W;
  const yMap2 = (q: number) => p2Y + p2H - (q / Math.max(1, maxQ2)) * p2H;

  const toPoly = (arr: { tempC: number; val: number }[], xm: (t: number) => number, ym: (v: number) => number) =>
    arr.map((p) => `${xm(p.tempC).toFixed(1)},${ym(p.val).toFixed(1)}`).join(' ');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
    ${SHARED_CAD_DEFS}
    ${renderEskdFrame(W, H, 'H-ϑ и пучки I–II', 'КП.ТГУ.02.00 ГР', calc, 'Б/М', 3, 8)}

    <text x="415" y="30" font-size="12" font-weight="bold" font-family="Times New Roman, serif" text-anchor="middle">
      H-ϑ диаграмма продуктов сгорания и графическое решение конвективных пучков
    </text>

    <!-- График 1: H-theta -->
    <text x="${p1X + p1W / 2}" y="48" font-size="9.5" font-weight="bold" font-family="Times New Roman, serif" text-anchor="middle">H-ϑ диаграмма (кДж/${esc(calc.fuelUnitDenom)})</text>
    <rect x="${p1X}" y="${p1Y}" width="${p1W}" height="${p1H}" fill="#ffffff" stroke="#111827" stroke-width="1.2" />
    ${[0, 500, 1000, 1500, 2000].map((t) => {
      const gx = xMap1(t);
      return `<line x1="${gx.toFixed(1)}" y1="${p1Y}" x2="${gx.toFixed(1)}" y2="${p1Y + p1H}" stroke="#e2e8f0" stroke-width="0.7" />
              <text x="${gx.toFixed(1)}" y="${p1Y + p1H + 12}" font-size="7.5" font-family="Times New Roman, serif" text-anchor="middle">${t}</text>`;
    }).join('')}
    ${[0.2, 0.4, 0.6, 0.8].map((frac) => {
      const val = maxH * frac;
      const gy = yMap1(val);
      return `<line x1="${p1X}" y1="${gy.toFixed(1)}" x2="${p1X + p1W}" y2="${gy.toFixed(1)}" stroke="#e2e8f0" stroke-width="0.7" />
              <text x="${p1X - 4}" y="${gy.toFixed(1)}" font-size="7" font-family="Times New Roman, serif" text-anchor="end">${Math.round(val)}</text>`;
    }).join('')}
    ${curves.map((c) => {
      const pts = rows.map((r) => `${xMap1(r.tempC).toFixed(1)},${yMap1(r[c.key]).toFixed(1)}`).join(' ');
      const last = rows[rows.length - 1];
      return `<polyline points="${pts}" fill="none" stroke="${c.color}" stroke-width="1.7" />
              <text x="${xMap1(last.tempC) - 4}" y="${yMap1(last[c.key]) - 3}" font-size="7" font-weight="bold" font-family="Times New Roman, serif" text-anchor="end" fill="${c.color}">${c.label}</text>`;
    }).join('')}
    <text x="${p1X + p1W / 2}" y="${p1Y + p1H + 24}" font-size="8.2" font-family="Times New Roman, serif" text-anchor="middle">Температура газов ϑ, °C</text>

    <!-- График 2: Q_б и Q_т пучков -->
    <text x="${p2X + p2W / 2}" y="48" font-size="9.5" font-weight="bold" font-family="Times New Roman, serif" text-anchor="middle">Пересечение Q_б(ϑ″) и Q_т(ϑ″) I и II пучков</text>
    <rect x="${p2X}" y="${p2Y}" width="${p2W}" height="${p2H}" fill="#ffffff" stroke="#111827" stroke-width="1.2" />
    ${pts1.length ? `
      <polyline points="${toPoly(pts1.map((p) => ({ tempC: p.tempC, val: p.QbKj })), xMap2, yMap2)}" fill="none" stroke="#1d4ed8" stroke-width="1.8" />
      <polyline points="${toPoly(pts1.map((p) => ({ tempC: p.tempC, val: p.QtKj })), xMap2, yMap2)}" fill="none" stroke="#1d4ed8" stroke-width="1.6" stroke-dasharray="4 2" />
      <circle cx="${xMap2(b1.gasTempOutC).toFixed(1)}" cy="${yMap2(b1.heatBalanceQbKj).toFixed(1)}" r="4" fill="#1d4ed8" />
      <text x="${xMap2(b1.gasTempOutC).toFixed(1)}" y="${(yMap2(b1.heatBalanceQbKj) - 7).toFixed(1)}" font-size="7.5" font-weight="bold" font-family="Times New Roman, serif" fill="#1e3a8a">I: ${fmt(b1.gasTempOutC, 0)}°C</text>
    ` : ''}
    ${pts2.length ? `
      <polyline points="${toPoly(pts2.map((p) => ({ tempC: p.tempC, val: p.QbKj })), xMap2, yMap2)}" fill="none" stroke="#dc2626" stroke-width="1.8" />
      <polyline points="${toPoly(pts2.map((p) => ({ tempC: p.tempC, val: p.QtKj })), xMap2, yMap2)}" fill="none" stroke="#dc2626" stroke-width="1.6" stroke-dasharray="4 2" />
      <circle cx="${xMap2(b2.gasTempOutC).toFixed(1)}" cy="${yMap2(b2.heatBalanceQbKj).toFixed(1)}" r="4" fill="#dc2626" />
      <text x="${xMap2(b2.gasTempOutC).toFixed(1)}" y="${(yMap2(b2.heatBalanceQbKj) - 7).toFixed(1)}" font-size="7.5" font-weight="bold" font-family="Times New Roman, serif" fill="#991b1b">II: ${fmt(b2.gasTempOutC, 0)}°C</text>
    ` : ''}
    <text x="${p2X + p2W / 2}" y="${p2Y + p2H + 15}" font-size="8.2" font-family="Times New Roman, serif" text-anchor="middle">Температура за пучком ϑ″, °C (сплошная — Q_б, пунктир — Q_т)</text>
  </svg>`;
}

/**
 * 4. Разрез чугунного ребристого водяного экономайзера ВТИ (Ø76×8, рёбра 146×146)
 */
export function generateEconomizerVtiSvg(calc: TguCourseworkCalculation): string {
  const W = 820;
  const H = 410;
  const { economizer: ec, economizerPipe } = calc;

  const cols = Math.min(8, Math.max(4, ec.pipesPerRowN1));
  const rows = Math.min(7, Math.max(3, ec.rowCountZ2));
  const gridX = 85;
  const gridY = 85;
  const cellW = 30;
  const cellH = 26;

  let tubesSvg = '';
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cx = gridX + c * cellW + 15;
      const cy = gridY + r * cellH + 13;
      tubesSvg += `
        <rect x="${cx - 11}" y="${cy - 11}" width="22" height="22" fill="#f8fafc" stroke="#111827" stroke-width="0.9" />
        <circle cx="${cx}" cy="${cy}" r="6.5" fill="#cbd5e1" stroke="#111827" stroke-width="1" />
        <circle cx="${cx}" cy="${cy}" r="4.2" fill="#ffffff" stroke="#111827" stroke-width="0.7" />
      `;
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
    ${SHARED_CAD_DEFS}
    ${renderEskdFrame(W, H, 'Экономайзер ВТИ', 'КП.ТГУ.06.00 СБ', calc, '1:20', 4, 8)}

    <text x="415" y="30" font-size="12.5" font-weight="bold" font-family="Times New Roman, serif" text-anchor="middle">
      Разрез чугунного ребристого водяного экономайзера ВТИ (${ec.pipesPerRowN1}×${ec.rowCountZ2}, L=${economizerPipe.lengthMm} мм)
    </text>

    <!-- Обмуровка / обшивка пакета -->
    <rect x="${gridX - 18}" y="${gridY - 18}" width="${cols * cellW + 36}" height="${rows * cellH + 36}" fill="url(#tgu-hatch-insul)" stroke="#111827" stroke-width="1.5" />
    <rect x="${gridX - 6}" y="${gridY - 6}" width="${cols * cellW + 12}" height="${rows * cellH + 12}" fill="#ffffff" stroke="#111827" stroke-width="1" />
    ${tubesSvg}

    <!-- Потоки газов (сверху вниз / снизу вверх) и воды -->
    <path d="M${gridX + (cols * cellW) / 2},42 L${gridX + (cols * cellW) / 2},${gridY - 22}" stroke="#dc2626" stroke-width="2" marker-end="url(#tgu-arrow-red)" />
    <text x="${gridX + (cols * cellW) / 2 + 8}" y="58" font-size="8.5" font-weight="bold" font-family="Times New Roman, serif" fill="#991b1b">Газы ϑ′_э = ${fmt(ec.gasTempInC, 1)} °C</text>

    <path d="M${gridX + (cols * cellW) / 2},${gridY + rows * cellH + 20} L${gridX + (cols * cellW) / 2},${gridY + rows * cellH + 54}" stroke="#dc2626" stroke-width="2" marker-end="url(#tgu-arrow-red)" />
    <text x="${gridX + (cols * cellW) / 2 + 8}" y="${gridY + rows * cellH + 46}" font-size="8.5" font-weight="bold" font-family="Times New Roman, serif" fill="#991b1b">ϑ″_э = ${fmt(ec.gasTempOutC, 1)} °C</text>

    ${dimLineH(gridX, gridX + cols * cellW, gridY + rows * cellH + 74, `n1 = ${ec.pipesPerRowN1} шт/ряд`)}
    ${dimLineV(gridX - 38, gridY, gridY + rows * cellH, `z2=${ec.rowCountZ2}`)}

    <!-- Выноска единичной ребристой трубы ВТИ Ø76×8 / 146×146 -->
    <text x="530" y="64" font-size="10" font-weight="bold" font-family="Times New Roman, serif" text-anchor="middle">Элемент трубы ВТИ (Ø76×8, ребро 146×146)</text>
    <rect x="465" y="82" width="130" height="130" fill="#f8fafc" stroke="#111827" stroke-width="1.3" />
    <circle cx="530" cy="147" r="34" fill="url(#tgu-hatch-steel)" stroke="#111827" stroke-width="1.4" />
    <circle cx="530" cy="147" r="24" fill="#ffffff" stroke="#111827" stroke-width="1.2" />
    <text x="530" y="150" font-size="8.5" font-family="Times New Roman, serif" text-anchor="middle">Ø76×8</text>
    ${dimLineH(465, 595, 228, '146 мм')}
    ${dimLineV(615, 82, 212, '146 мм')}

    <!-- Расчётная сводка ВЭ справа -->
    <rect x="430" y="246" width="345" height="90" fill="#f8fafc" stroke="#111827" stroke-width="1" />
    <text x="440" y="263" font-size="8.5" font-weight="bold" font-family="Times New Roman, serif">Параметры экономайзера (Таблица 19 / Раздел 6):</text>
    <text x="440" y="278" font-size="8" font-family="Times New Roman, serif">• Поверхность нагрева: H_уст = ${fmt(ec.installedSurfaceM2, 1)} м² (треб. ${fmt(ec.requiredSurfaceM2, 1)} м²), N = ${ec.totalPipesCount} труб</text>
    <text x="440" y="292" font-size="8" font-family="Times New Roman, serif">• Вода: t′_в = ${fmt(ec.waterTempInC, 1)} °C → t″_в = ${fmt(ec.waterTempOutC, 1)} °C (запас до кипения Δt = ${fmt(ec.subcoolingMarginC, 1)} °C)</text>
    <text x="440" y="306" font-size="8" font-family="Times New Roman, serif">• Скорости: w_г = ${fmt(ec.gasVelocityMs, 2)} м/с · w_в = ${fmt(ec.waterVelocityMs, 2)} м/с · k_э = ${fmt(ec.heatCoeffKE, 1)} Вт/(м²·К)</text>
    <text x="440" y="320" font-size="8" font-family="Times New Roman, serif">• Масса пакета: ${Math.round(ec.totalMassKg)} кг · Тепловосприятие Q_э = ${fmt(ec.QeconomizerKW, 1)} кВт</text>
  </svg>`;
}

/**
 * 5. Принципиальная тепловая схема котельной (позиции 1–29, стиль листа А3 БНТУ)
 */
export function generateThermalSchemeSvg(calc: TguCourseworkCalculation): string {
  const W = 820;
  const H = 450;
  const { boiler, heatScheme: hs, wpu } = calc;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
    ${SHARED_CAD_DEFS}
    ${renderEskdFrame(W, H, 'Тепловая схема (А3)', 'КП.ТГУ.08.00 ТХ', calc, 'Б/М', 5, 8)}

    <text x="415" y="29" font-size="12" font-weight="bold" font-family="Times New Roman, serif" text-anchor="middle">
      Принципиальная тепловая схема котельной (котлы ${esc(boiler.name)}: ${hs.operatingBoilersCount} раб. + 1 рез.)
    </text>

    <!-- Блок 27: Котлоагрегаты + 26: Экономайзеры -->
    <rect x="65" y="65" width="125" height="90" fill="#fef3c7" stroke="#111827" stroke-width="1.4" />
    <text x="127" y="96" font-size="9.5" font-weight="bold" font-family="Times New Roman, serif" text-anchor="middle">Котлы ${esc(boiler.name)}</text>
    <text x="127" y="110" font-size="8" font-family="Times New Roman, serif" text-anchor="middle">${hs.operatingBoilersCount} раб. + 1 рез.</text>
    <text x="127" y="124" font-size="8" font-family="Times New Roman, serif" text-anchor="middle">Q_уст = ${fmt(hs.totalThermalCapacityMW, 2)} МВт</text>
    ${posBadge(182, 72, 27)}

    <rect x="85" y="172" width="85" height="34" fill="#fde68a" stroke="#111827" stroke-width="1.2" />
    <text x="127" y="192" font-size="8.2" font-weight="bold" font-family="Times New Roman, serif" text-anchor="middle">ВЭ ВТИ</text>
    ${posBadge(164, 176, 26)}

    <!-- Главная паровая / прямая магистраль (6, 20) -->
    <line x1="190" y1="84" x2="620" y2="84" stroke="#dc2626" stroke-width="2.3" marker-end="url(#tgu-arrow-red)" />
    <text x="350" y="75" font-size="8" font-weight="bold" font-family="Times New Roman, serif" fill="#991b1b">Пар на производство / теплоснабжение D = ${fmt(hs.steamProductionFlowTh, 1)} т/ч</text>
    ${posBadge(265, 84, 6)}

    <!-- РУ / Редукционный клапан (29) -->
    <polygon points="395,76 413,84 395,92 413,76" fill="#ffffff" stroke="#111827" stroke-width="1.2" />
    ${posBadge(404, 64, 29)}

    <!-- Блок 9: Подогреватель сетевой воды ПСВ I+II (теплосеть 19, 20) -->
    <rect x="495" y="128" width="135" height="68" fill="#fee2e2" stroke="#111827" stroke-width="1.3" />
    <text x="562" y="150" font-size="9" font-weight="bold" font-family="Times New Roman, serif" text-anchor="middle">ПСВ I и II ступеней</text>
    <text x="562" y="164" font-size="7.8" font-family="Times New Roman, serif" text-anchor="middle">Q_тс = ${fmt(hs.heatingNetworkLoadMW, 2)} МВт</text>
    <text x="562" y="178" font-size="7.8" font-family="Times New Roman, serif" text-anchor="middle">G_тс = ${fmt(hs.heatingNetworkFlowTh, 1)} т/ч</text>
    ${posBadge(624, 134, 9)}
    <line x1="562" y1="84" x2="562" y2="128" stroke="#dc2626" stroke-width="1.6" marker-end="url(#tgu-arrow-red)" />
    <line x1="630" y1="145" x2="770" y2="145" stroke="#dc2626" stroke-width="2" marker-end="url(#tgu-arrow-red)" />
    <text x="705" y="137" font-size="7.8" font-family="Times New Roman, serif" text-anchor="middle" fill="#991b1b">Прямая (20)</text>
    <line x1="770" y1="178" x2="630" y2="178" stroke="#2563eb" stroke-width="2" marker-end="url(#tgu-arrow-blue)" />
    <text x="705" y="171" font-size="7.8" font-family="Times New Roman, serif" text-anchor="middle" fill="#1d4ed8">Обратная (19)</text>
    ${posBadge(742, 145, 20)}
    ${posBadge(742, 178, 19)}

    <!-- Блок 24: Расширитель непрерывной продувки РНП -->
    <rect x="245" y="148" width="84" height="58" rx="6" fill="#ffedd5" stroke="#111827" stroke-width="1.2" />
    <text x="287" y="171" font-size="8.8" font-weight="bold" font-family="Times New Roman, serif" text-anchor="middle">РНП 0,15 МПа</text>
    <text x="287" y="186" font-size="7.6" font-family="Times New Roman, serif" text-anchor="middle">D_вс=${fmt(hs.blowdownFlashSteamTh, 2)} т/ч</text>
    ${posBadge(323, 152, 24)}
    <line x1="190" y1="138" x2="245" y2="165" stroke="#7c2d12" stroke-width="1.4" stroke-dasharray="4 2" marker-end="url(#tgu-arrow)" />
    ${posBadge(218, 142, 11)}

    <!-- Блок 28: Деаэратор атмосферный -->
    <rect x="295" y="248" width="165" height="62" rx="10" fill="#dbeafe" stroke="#111827" stroke-width="1.5" />
    <text x="377" y="272" font-size="9.2" font-weight="bold" font-family="Times New Roman, serif" text-anchor="middle">Деаэратор ${esc(hs.selectedDeaeratorModel)}</text>
    <text x="377" y="286" font-size="7.8" font-family="Times New Roman, serif" text-anchor="middle">P = ${fmt(hs.deaeratorPressureMPa, 2)} МПа · t = ${fmt(hs.deaeratorTempC, 0)} °C</text>
    <text x="377" y="299" font-size="7.8" font-family="Times New Roman, serif" text-anchor="middle">G_пв = ${fmt(hs.totalFeedWaterTh, 1)} т/ч</text>
    ${posBadge(454, 252, 28)}

    <!-- Вторичный пар РНП -> Деаэратор (7) и Пар на Д (14) -->
    <line x1="312" y1="206" x2="336" y2="248" stroke="#dc2626" stroke-width="1.4" marker-end="url(#tgu-arrow-red)" />
    ${posBadge(318, 228, 7)}
    <line x1="404" y1="84" x2="404" y2="248" stroke="#dc2626" stroke-width="1.4" marker-end="url(#tgu-arrow-red)" />
    ${posBadge(418, 206, 14)}

    <!-- Конденсат в деаэратор (17) -->
    <path d="M562,196 L562,278 L460,278" fill="none" stroke="#2563eb" stroke-width="1.5" marker-end="url(#tgu-arrow-blue)" />
    ${posBadge(515, 278, 17)}

    <!-- Питательные насосы и линия (10 -> 8 -> ВЭ) -->
    <circle cx="215" cy="278" r="14" fill="#e0f2fe" stroke="#111827" stroke-width="1.3" />
    <text x="215" y="281" font-size="7.5" font-weight="bold" font-family="Times New Roman, serif" text-anchor="middle">ПН</text>
    <text x="215" y="304" font-size="7.2" font-family="Times New Roman, serif" text-anchor="middle">${esc(hs.selectedFeedPumpModel)}</text>
    <line x1="295" y1="278" x2="229" y2="278" stroke="#2563eb" stroke-width="1.7" marker-end="url(#tgu-arrow-blue)" />
    <path d="M201,278 L127,278 L127,206" fill="none" stroke="#2563eb" stroke-width="1.7" marker-end="url(#tgu-arrow-blue)" />
    ${posBadge(262, 278, 10)}
    ${posBadge(152, 278, 8)}

    <!-- Блок 22, 21, 23: ВПУ ХВО -> Деаэратор и подпитка теплосети (25, 16) -->
    <rect x="520" y="316" width="160" height="58" fill="#dcfce7" stroke="#111827" stroke-width="1.3" />
    <text x="600" y="338" font-size="8.8" font-weight="bold" font-family="Times New Roman, serif" text-anchor="middle">ВПУ: Na1 (${wpu.stage1FiltersTotal} шт) + Na2 (${wpu.stage2FiltersCount} шт)</text>
    <text x="600" y="352" font-size="7.6" font-family="Times New Roman, serif" text-anchor="middle">Q_впу = ${fmt(wpu.rawWaterDemandTh, 2)} т/ч · Соль ${fmt(wpu.stage1SaltDailyKg, 0)} кг/сут</text>
    ${posBadge(672, 322, 22)}
    ${posBadge(532, 366, 21)}

    <!-- Сырая вода (1) и умягчённая вода (4) -->
    <line x1="760" y1="345" x2="680" y2="345" stroke="#0284c7" stroke-width="1.6" marker-end="url(#tgu-arrow-blue)" />
    <text x="724" y="336" font-size="7.5" font-family="Times New Roman, serif" text-anchor="middle">Сырая вода</text>
    ${posBadge(724, 345, 1)}

    <path d="M520,342 L377,342 L377,310" fill="none" stroke="#059669" stroke-width="1.6" marker-end="url(#tgu-arrow)" />
    ${posBadge(442, 342, 4)}

    <!-- Подпиточный насос (25) на обратку -->
    <circle cx="715" cy="242" r="12" fill="#e0f2fe" stroke="#111827" stroke-width="1.2" />
    <text x="715" y="245" font-size="7" font-weight="bold" font-family="Times New Roman, serif" text-anchor="middle">ПдН</text>
    <line x1="650" y1="316" x2="715" y2="254" stroke="#059669" stroke-width="1.3" marker-end="url(#tgu-arrow)" />
    <line x1="715" y1="230" x2="715" y2="178" stroke="#059669" stroke-width="1.3" marker-end="url(#tgu-arrow)" />
    ${posBadge(730, 242, 25)}
    ${posBadge(715, 206, 16)}

    <text x="48" y="395" font-size="7.8" font-family="Times New Roman, serif" fill="#334155">
      Примечание: расшифровка позиций 1–29 приведена в таблице условных обозначений элементов схемы.
    </text>
  </svg>`;
}

/**
 * 6. Расчётные узлы тепловой схемы (ПСВ I/II, РНП 0,15 МПа, Деаэратор 0,12 МПа, ПСВ сырой воды)
 */
export function generateCalcNodesSvg(calc: TguCourseworkCalculation): string {
  const W = 820;
  const H = 410;
  const { heatScheme: hs, wpu } = calc;

  const box = (x: number, y: number, title: string, lines: string[], badge: string) => `
    <rect x="${x}" y="${y}" width="352" height="145" fill="#ffffff" stroke="#111827" stroke-width="1.3" />
    <rect x="${x}" y="${y}" width="352" height="24" fill="#f1f5f9" stroke="#111827" stroke-width="1.1" />
    <text x="${x + 176}" y="${y + 16}" font-size="9.5" font-weight="bold" font-family="Times New Roman, serif" text-anchor="middle">${esc(title)}</text>
    <rect x="${x + 120}" y="${y + 42}" width="112" height="44" fill="#f8fafc" stroke="#111827" stroke-width="1.2" />
    <text x="${x + 176}" y="${y + 67}" font-size="9" font-weight="bold" font-family="Times New Roman, serif" text-anchor="middle">${esc(badge)}</text>
    <!-- Вход / выход линии -->
    <line x1="${x + 25}" y1="${y + 54}" x2="${x + 120}" y2="${y + 54}" stroke="#dc2626" stroke-width="1.5" marker-end="url(#tgu-arrow-red)" />
    <line x1="${x + 232}" y1="${y + 54}" x2="${x + 328}" y2="${y + 54}" stroke="#dc2626" stroke-width="1.5" marker-end="url(#tgu-arrow-red)" />
    <line x1="${x + 25}" y1="${y + 76}" x2="${x + 120}" y2="${y + 76}" stroke="#2563eb" stroke-width="1.5" marker-end="url(#tgu-arrow-blue)" />
    <line x1="${x + 232}" y1="${y + 76}" x2="${x + 328}" y2="${y + 76}" stroke="#2563eb" stroke-width="1.5" marker-end="url(#tgu-arrow-blue)" />
    ${lines.map((l, i) => `<text x="${x + 12}" y="${y + 104 + i * 13}" font-size="7.9" font-family="Times New Roman, serif">${esc(l)}</text>`).join('')}
  `;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
    ${SHARED_CAD_DEFS}
    ${renderEskdFrame(W, H, 'Расчётные узлы', 'КП.ТГУ.08.01 СХ', calc, 'Б/М', 6, 8)}

    <text x="415" y="29" font-size="12" font-weight="bold" font-family="Times New Roman, serif" text-anchor="middle">
      Расчётные материальные и тепловые балансы узлов тепловой схемы (Рис. 8.2–8.5)
    </text>

    ${box(
      46,
      44,
      'Рис. 8.2. Узел сетевых подогревателей ПСВ I и II ступени',
      [
        `Нагрузка теплосети: Q_тс = ${fmt(hs.heatingNetworkLoadMW, 2)} МВт (I ст: ${fmt(hs.psvStage1LoadMW, 2)}, II ст: ${fmt(hs.psvStage2LoadMW, 2)} МВт)`,
        `Расход сетевой воды: G_тс = ${fmt(hs.heatingNetworkFlowTh, 1)} т/ч · Конденсат: D_к = ${fmt(hs.psvCondensateTh, 2)} т/ч`,
        `Подпитка тепловой сети: G_подп = ${fmt(hs.psvMakeUpFlowTh, 2)} т/ч (насос ${hs.makeUpPumpModel})`,
      ],
      'ПСВ I / II'
    )}

    ${box(
      422,
      44,
      'Рис. 8.3. Узел расширителя непрерывной продувки (РНП)',
      [
        `Давление в расширителе: P_рнп = ${fmt(hs.rnpPressureMPa, 2)} МПа`,
        `Продувочная вода от котлов: D_пр = ${fmt(hs.rnpConcentrationTh, 2)} т/ч`,
        `Пар в деаэратор: D_вс = ${fmt(hs.blowdownFlashSteamTh, 3)} т/ч · Дренаж: ${fmt(hs.blowdownDrainTh, 2)} т/ч`,
      ],
      'РНП 0,15 МПа'
    )}

    ${box(
      46,
      202,
      'Рис. 8.4. Узел атмосферного деаэратора ДА',
      [
        `Аппарат: ${hs.selectedDeaeratorModel} · P_д = ${fmt(hs.deaeratorPressureMPa, 2)} МПа, t_д = ${fmt(hs.deaeratorTempC, 0)} °C`,
        `Питательная вода на котлы: G_пв = ${fmt(hs.totalFeedWaterTh, 1)} т/ч`,
        `Греющий пар: D_д = ${fmt(hs.deaeratorHeatingSteamTh, 2)} т/ч · Выпар: ${fmt(hs.deaeratorVentSteamTh, 2)} т/ч`,
      ],
      hs.selectedDeaeratorModel
    )}

    ${box(
      422,
      202,
      'Рис. 8.5. Подогреватель сырой воды перед ВПУ',
      [
        `Расход исходной воды на ХВО: Q_впу = ${fmt(wpu.rawWaterDemandTh, 2)} т/ч`,
        `Тепловая нагрузка подогревателя сырой воды: Q_псв.хво = ${fmt(hs.rawWaterHeaterLoadMW, 3)} МВт`,
        `Нагрев исходной воды перед фильтрами Na1 с 5 °C до 25 °C`,
      ],
      'ПСВ ХВО'
    )}
  </svg>`;
}

/**
 * 7. Технологическая схема 2-ступенчатой Na-катионитной ВПУ (Рис. 11.1)
 */
export function generateWpuSchemeSvg(calc: TguCourseworkCalculation): string {
  const W = 820;
  const H = 400;
  const { wpu } = calc;

  const drawFilter = (x: number, y: number, label: string, sub: string) => `
    <rect x="${x}" y="${y}" width="54" height="82" rx="10" fill="#e0f2fe" stroke="#111827" stroke-width="1.4" />
    <line x1="${x}" y1="${y + 22}" x2="${x + 54}" y2="${y + 22}" stroke="#475569" stroke-width="0.9" stroke-dasharray="3 2" />
    <line x1="${x}" y1="${y + 62}" x2="${x + 54}" y2="${y + 62}" stroke="#475569" stroke-width="0.9" stroke-dasharray="3 2" />
    <text x="${x + 27}" y="${y + 43}" font-size="9.5" font-weight="bold" font-family="Times New Roman, serif" text-anchor="middle">${esc(label)}</text>
    <text x="${x + 27}" y="${y + 56}" font-size="7.2" font-family="Times New Roman, serif" text-anchor="middle">${esc(sub)}</text>
  `;

  const s1Count = Math.min(4, Math.max(2, wpu.stage1FiltersTotal));
  const s2Count = Math.min(3, Math.max(2, wpu.stage2FiltersCount));

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
    ${SHARED_CAD_DEFS}
    ${renderEskdFrame(W, H, 'Схема ВПУ (Рис. 11.1)', 'КП.ТГУ.09.00 ТХ', calc, 'Б/М', 7, 8)}

    <text x="415" y="29" font-size="12" font-weight="bold" font-family="Times New Roman, serif" text-anchor="middle">
      Технологическая схема двухступенчатой Na-катионитной водоподготовки (Q_впу = ${fmt(wpu.rawWaterDemandTh, 2)} т/ч)
    </text>

    <!-- Магистраль исходной сырой воды (исх) -->
    <line x1="48" y1="68" x2="360" y2="68" stroke="#0284c7" stroke-width="2" marker-end="url(#tgu-arrow-blue)" />
    <text x="145" y="59" font-size="8.2" font-weight="bold" font-family="Times New Roman, serif" fill="#0369a1">исх — сырая вода (${fmt(wpu.rawWaterDemandTh, 2)} т/ч, Ж=${fmt(wpu.rawWaterHardnessMgEqL, 1)} мг-экв/л)</text>

    <!-- I ступень фильтры Na1 -->
    ${Array.from({ length: s1Count }, (_, i) => {
      const fx = 64 + i * 82;
      return `
        <line x1="${fx + 27}" y1="68" x2="${fx + 27}" y2="92" stroke="#0284c7" stroke-width="1.3" />
        ${drawFilter(fx, 92, `Na1-${i + 1}`, `Ø${fmt(wpu.stage1DiameterM, 1)} м`)}
        <line x1="${fx + 27}" y1="174" x2="${fx + 27}" y2="200" stroke="#059669" stroke-width="1.3" />
      `;
    }).join('')}
    <text x="190" y="218" font-size="8.5" font-weight="bold" font-family="Times New Roman, serif" text-anchor="middle">I ступень: ${esc(wpu.stage1Model)} (${wpu.stage1FiltersOperating} раб. + 1 рег.)</text>

    <!-- Перепуск частично умягчённой воды во II ступень -->
    <line x1="91" y1="200" x2="430" y2="200" stroke="#059669" stroke-width="1.8" />
    <line x1="430" y1="200" x2="430" y2="68" stroke="#059669" stroke-width="1.8" />
    <line x1="430" y1="68" x2="620" y2="68" stroke="#059669" stroke-width="1.8" marker-end="url(#tgu-arrow)" />

    <!-- II ступень фильтры Na2 -->
    ${Array.from({ length: s2Count }, (_, i) => {
      const fx = 460 + i * 88;
      return `
        <line x1="${fx + 27}" y1="68" x2="${fx + 27}" y2="92" stroke="#059669" stroke-width="1.3" />
        ${drawFilter(fx, 92, `Na2-${i + 1}`, `Ø${fmt(wpu.stage2DiameterM, 1)} м`)}
        <line x1="${fx + 27}" y1="174" x2="${fx + 27}" y2="200" stroke="#16a34a" stroke-width="1.3" />
      `;
    }).join('')}
    <text x="535" y="218" font-size="8.5" font-weight="bold" font-family="Times New Roman, serif" text-anchor="middle">II ступень: ${esc(wpu.stage2Model)} (${wpu.stage2FiltersCount} шт.)</text>

    <!-- Бак умягчённой воды -->
    <rect x="655" y="102" width="118" height="82" fill="#dcfce7" stroke="#111827" stroke-width="1.4" />
    <text x="714" y="138" font-size="9" font-weight="bold" font-family="Times New Roman, serif" text-anchor="middle">Бак умягчённой</text>
    <text x="714" y="151" font-size="9" font-weight="bold" font-family="Times New Roman, serif" text-anchor="middle">воды</text>
    <text x="714" y="166" font-size="7.8" font-family="Times New Roman, serif" text-anchor="middle">В деаэратор ${fmt(wpu.netMakeUpWaterTh, 2)} т/ч</text>
    <line x1="487" y1="200" x2="714" y2="200" stroke="#16a34a" stroke-width="1.8" />
    <line x1="714" y1="200" x2="714" y2="184" stroke="#16a34a" stroke-width="1.8" marker-end="url(#tgu-arrow)" />

    <!-- Солевое хозяйство (с — солевой раствор, п — промывочная линия) -->
    <rect x="64" y="252" width="142" height="58" fill="#fef3c7" stroke="#111827" stroke-width="1.3" />
    <text x="135" y="276" font-size="8.5" font-weight="bold" font-family="Times New Roman, serif" text-anchor="middle">Склад мокрого хранения</text>
    <text x="135" y="290" font-size="7.8" font-family="Times New Roman, serif" text-anchor="middle">соли V = ${fmt(wpu.saltWetStorageVolumeM3, 1)} м³</text>

    <rect x="242" y="252" width="142" height="58" fill="#fde68a" stroke="#111827" stroke-width="1.3" />
    <text x="313" y="276" font-size="8.5" font-weight="bold" font-family="Times New Roman, serif" text-anchor="middle">Мерник раствора NaCl</text>
    <text x="313" y="290" font-size="7.8" font-family="Times New Roman, serif" text-anchor="middle">V=${fmt(wpu.saltRegenTankVolumeM3, 1)} м³ (${fmt(wpu.stage1SaltDailyKg + wpu.stage2SaltDailyKg, 0)} кг/сут)</text>

    <line x1="206" y1="281" x2="242" y2="281" stroke="#b45309" stroke-width="1.6" marker-end="url(#tgu-arrow)" />
    <line x1="313" y1="252" x2="313" y2="232" stroke="#b45309" stroke-width="1.5" stroke-dasharray="4 2" marker-end="url(#tgu-arrow)" />
    <text x="322" y="242" font-size="7.8" font-weight="bold" font-family="Times New Roman, serif" fill="#92400e">с (регенерация Na1/Na2)</text>

    <!-- Условные обозначения линий (Рис. 11.1) -->
    <rect x="48" y="330" width="445" height="46" fill="#f8fafc" stroke="#111827" stroke-width="0.9" />
    <text x="58" y="346" font-size="8" font-weight="bold" font-family="Times New Roman, serif">Условные обозначения трубопроводов (Рис. 11.1):</text>
    <text x="58" y="360" font-size="7.8" font-family="Times New Roman, serif">исх — исходная сырая вода;  с — солевой раствор NaCl (8–10%);  п — промывка и взрыхление в дренаж.</text>
  </svg>`;
}

/**
 * 8. План котельной (18000×24000) и поперечный разрез 1–1 с дымовой трубой M 1:100
 */
export function generateBoilerHousePlanSvg(calc: TguCourseworkCalculation): string {
  const W = 820;
  const H = 430;
  const { boiler, aerodynamics: ad, heatScheme: hs } = calc;
  const nBoilers = hs.totalInstalledBoilersCount;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
    ${SHARED_CAD_DEFS}
    ${renderEskdFrame(W, H, 'План и разрез 1–1', 'КП.ТГУ.10.00 АС', calc, '1:100', 8, 8)}

    <text x="415" y="29" font-size="12" font-weight="bold" font-family="Times New Roman, serif" text-anchor="middle">
      План котельной и поперечный разрез 1–1 с дымовой трубой (M 1:100)
    </text>

    <!-- ЛЕВАЯ ЧАСТЬ: ПЛАН ЗДАНИЯ КОТЕЛЬНОЙ -->
    <text x="235" y="49" font-size="10" font-weight="bold" font-family="Times New Roman, serif" text-anchor="middle">План на отм. 0,000 (24 000 × 18 000 мм)</text>
    <rect x="65" y="64" width="335" height="245" fill="#ffffff" stroke="#111827" stroke-width="2.2" />
    <!-- Оси здания А, Б, В и 1, 2, 3, 4 -->
    ${[65, 176, 288, 400].map((x, idx) => `
      <line x1="${x}" y1="54" x2="${x}" y2="322" stroke="#94a3b8" stroke-width="0.7" stroke-dasharray="6 3" />
      <circle cx="${x}" cy="330" r="8" fill="#ffffff" stroke="#111827" stroke-width="0.9" />
      <text x="${x}" y="333" font-size="8" font-family="Times New Roman, serif" text-anchor="middle">${idx + 1}</text>
    `).join('')}
    ${[64, 186, 309].map((y, idx) => `
      <line x1="52" y1="${y}" x2="410" y2="${y}" stroke="#94a3b8" stroke-width="0.7" stroke-dasharray="6 3" />
      <circle cx="44" cy="${y}" r="8" fill="#ffffff" stroke="#111827" stroke-width="0.9" />
      <text x="44" y="${y + 3}" font-size="8" font-family="Times New Roman, serif" text-anchor="middle">${['В', 'Б', 'А'][idx]}</text>
    `).join('')}

    <!-- Перегородки и помещения -->
    <line x1="65" y1="186" x2="400" y2="186" stroke="#111827" stroke-width="1.2" />
    <line x1="288" y1="186" x2="288" y2="309" stroke="#111827" stroke-width="1.2" />
    <line x1="215" y1="64" x2="215" y2="186" stroke="#111827" stroke-width="1.2" />

    <!-- Котельный зал: nBoilers котлов + экономайзеры + дымососы -->
    <text x="140" y="80" font-size="8.5" font-weight="bold" font-family="Times New Roman, serif" text-anchor="middle">Котельный зал</text>
    ${Array.from({ length: Math.min(4, nBoilers) }, (_, i) => {
      const bx = 76 + i * 33;
      return `
        <rect x="${bx}" y="94" width="24" height="50" fill="#fef3c7" stroke="#111827" stroke-width="1.1" />
        <text x="${bx + 12}" y="122" font-size="7" font-weight="bold" font-family="Times New Roman, serif" text-anchor="middle">К-${i + 1}</text>
        <rect x="${bx + 3}" y="150" width="18" height="14" fill="#e2e8f0" stroke="#111827" stroke-width="0.9" />
      `;
    }).join('')}

    <!-- ХВО / ВПУ -->
    <text x="344" y="82" font-size="8.5" font-weight="bold" font-family="Times New Roman, serif" text-anchor="middle">Помещение ХВО (ВПУ)</text>
    <circle cx="315" cy="112" r="10" fill="#dcfce7" stroke="#111827" stroke-width="1" />
    <circle cx="342" cy="112" r="10" fill="#dcfce7" stroke="#111827" stroke-width="1" />
    <circle cx="369" cy="112" r="10" fill="#dcfce7" stroke="#111827" stroke-width="1" />
    <circle cx="328" cy="144" r="9" fill="#e0f2fe" stroke="#111827" stroke-width="1" />
    <circle cx="358" cy="144" r="9" fill="#e0f2fe" stroke="#111827" stroke-width="1" />

    <!-- Деаэраторная и насосная -->
    <text x="176" y="205" font-size="8.5" font-weight="bold" font-family="Times New Roman, serif" text-anchor="middle">Деаэраторная и насосная</text>
    <rect x="92" y="220" width="84" height="28" rx="6" fill="#dbeafe" stroke="#111827" stroke-width="1.1" />
    <text x="134" y="237" font-size="7.5" font-family="Times New Roman, serif" text-anchor="middle">${esc(hs.selectedDeaeratorModel)}</text>
    <rect x="92" y="264" width="32" height="20" fill="#e2e8f0" stroke="#111827" stroke-width="1" />
    <rect x="138" y="264" width="32" height="20" fill="#e2e8f0" stroke="#111827" stroke-width="1" />
    <text x="176" y="299" font-size="7.5" font-family="Times New Roman, serif" text-anchor="middle">Питательные, сетевые и подпиточные насосы</text>

    <!-- Электрощитовая / Щит КИПиА -->
    <text x="344" y="205" font-size="8" font-weight="bold" font-family="Times New Roman, serif" text-anchor="middle">ГРУ / Щит КИП</text>
    <rect x="305" y="222" width="76" height="62" fill="#f8fafc" stroke="#111827" stroke-width="1" />

    ${dimLineH(65, 400, 355, '24 000 мм')}

    <!-- ПРАВАЯ ЧАСТЬ: ПОПЕРЕЧНЫЙ РАЗРЕЗ 1–1 С ДЫМОВОЙ ТРУБОЙ -->
    <text x="615" y="49" font-size="10" font-weight="bold" font-family="Times New Roman, serif" text-anchor="middle">Разрез 1–1 (M 1:100)</text>
    <!-- Земля -->
    <line x1="455" y1="312" x2="785" y2="312" stroke="#111827" stroke-width="1.8" />
    <text x="462" y="306" font-size="7.5" font-family="Times New Roman, serif">Ур.з. -0,150</text>
    <!-- Каркас здания -->
    <rect x="495" y="218" width="170" height="94" fill="#ffffff" stroke="#111827" stroke-width="1.6" />
    <rect x="492" y="210" width="176" height="8" fill="url(#tgu-hatch-concrete)" stroke="#111827" stroke-width="1.1" />
    <text x="466" y="214" font-size="7.5" font-family="Times New Roman, serif">+6,000</text>
    <text x="466" y="314" font-size="7.5" font-family="Times New Roman, serif">0,000</text>

    <!-- Котёл и ВЭ внутри разреза -->
    <rect x="515" y="246" width="64" height="66" fill="#fef3c7" stroke="#111827" stroke-width="1.2" />
    <text x="547" y="282" font-size="7.5" font-weight="bold" font-family="Times New Roman, serif" text-anchor="middle">${esc(boiler.name)}</text>
    <rect x="594" y="264" width="38" height="48" fill="#fde68a" stroke="#111827" stroke-width="1.1" />
    <text x="613" y="290" font-size="7" font-family="Times New Roman, serif" text-anchor="middle">ВЭ</text>
    <circle cx="648" cy="296" r="11" fill="#e2e8f0" stroke="#111827" stroke-width="1.1" />
    <text x="648" y="299" font-size="6.8" font-family="Times New Roman, serif" text-anchor="middle">Д</text>

    <!-- Подземный боров к дымовой трубе -->
    <rect x="655" y="298" width="66" height="14" fill="#cbd5e1" stroke="#111827" stroke-width="1" />

    <!-- Дымовая труба -->
    <polygon points="710,312 752,312 740,72 722,72" fill="url(#tgu-hatch-brick)" stroke="#111827" stroke-width="1.4" />
    <text x="731" y="64" font-size="8.2" font-weight="bold" font-family="Times New Roman, serif" text-anchor="middle">+${fmt(ad.chimneyHeightM, 1)} м</text>
    ${dimLineV(768, 72, 312, `H=${fmt(ad.chimneyHeightM, 0)}м`)}
    <text x="610" y="138" font-size="8.2" font-family="Times New Roman, serif" text-anchor="middle">D_у = ${fmt(ad.chimneyTopDiameterM, 2)} м</text>
    <text x="610" y="151" font-size="7.8" font-family="Times New Roman, serif" text-anchor="middle">w_у = ${fmt(ad.chimneyVelocityMs, 1)} м/с</text>
  </svg>`;
}

/**
 * Возвращает полный перечень всех 8 инженерных чертежей курсового проекта ТГУ
 */
export function getAllTguDrawings(calc: TguCourseworkCalculation): TguDrawingSpec[] {
  return [
    {
      id: 'boiler-section',
      figureNumber: 'Рис. 1.1',
      title: `Продольный и поперечный разрезы котлоагрегата ${calc.boiler.name}`,
      subtitle: 'Конструктивная схема топки, экранов и конвективных пучков',
      widthPx: 820,
      heightPx: 430,
      svg: generateBoilerSectionSvg(calc),
    },
    {
      id: 'h-theta-bundles',
      figureNumber: 'Рис. 2.1',
      title: 'H-ϑ диаграмма газов и графическое решение пучков I–II',
      subtitle: 'Кривые энтальпий при α = 1,0…1,6 и пересечение Q_б(ϑ″) и Q_т(ϑ″)',
      widthPx: 820,
      heightPx: 410,
      svg: generateHThetaAndBundlesSvg(calc),
    },
    {
      id: 'economizer-vti',
      figureNumber: 'Рис. 6.1',
      title: `Разрез чугунного ребристого водяного экономайзера ВТИ (${calc.economizer.pipesPerRowN1}×${calc.economizer.rowCountZ2})`,
      subtitle: 'Компоновка пакета и элемент ребристой трубы Ø76×8 (ребро 146×146)',
      widthPx: 820,
      heightPx: 410,
      svg: generateEconomizerVtiSvg(calc),
    },
    {
      id: 'gas-air-tract',
      figureNumber: 'Рис. 7.1',
      title: 'Расчётная схема газовоздушного тракта и тягодутьевых машин',
      subtitle: 'Потери давления по участкам тракта и подобранные Д и ДВ',
      widthPx: 820,
      heightPx: 410,
      svg: generateGasAirTractSvg(calc),
    },
    {
      id: 'thermal-scheme',
      figureNumber: 'Рис. 8.1',
      title: 'Принципиальная тепловая схема котельной (позиции 1–29, лист А3)',
      subtitle: 'Котлы, экономайзеры, РНП, ПСВ, деаэратор, насосы и ВПУ',
      widthPx: 820,
      heightPx: 450,
      svg: generateThermalSchemeSvg(calc),
    },
    {
      id: 'calc-nodes',
      figureNumber: 'Рис. 8.2–8.5',
      title: 'Расчётные схемы узлов тепловой схемы котельной',
      subtitle: 'Материальные и тепловые балансы ПСВ, РНП, деаэратора и подогревателя ХВО',
      widthPx: 820,
      heightPx: 410,
      svg: generateCalcNodesSvg(calc),
    },
    {
      id: 'wpu-scheme',
      figureNumber: 'Рис. 9.1',
      title: 'Технологическая схема двухступенчатой Na-катионитной ВПУ (Рис. 11.1)',
      subtitle: 'Фильтры I и II ступени, солевое хозяйство и условные обозначения линий',
      widthPx: 820,
      heightPx: 400,
      svg: generateWpuSchemeSvg(calc),
    },
    {
      id: 'boiler-house-plan',
      figureNumber: 'Рис. 10.1',
      title: 'Компоновочный план и поперечный разрез 1–1 котельной (M 1:100)',
      subtitle: 'Размещение оборудования, боров и кирпичная дымовая труба',
      widthPx: 820,
      heightPx: 430,
      svg: generateBoilerHousePlanSvg(calc),
    },
  ];
}
