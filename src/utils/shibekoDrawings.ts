/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Векторные технические чертежи по методическому пособию А. С. Шибеко (БНТУ, 2018)
 * и ГОСТ 2.306 для отчета (HTML/PDF) и экспорта в Microsoft Word (.docx):
 *  - Рис. 2.1: Конструкция наружной стены (С1–С30, по рис. 1.1 Шибеко)
 *  - Рис. 3.1: Конструкция покрытия / чердачного перекрытия с многопустотной плитой (П1–П30, по рис. 1.2)
 *  - Рис. 4.1: Конструкция перекрытия над техническим подпольем (ПТП1–ПТП20, по рис. 1.3)
 *  - Рис. 4.2: Приведенный план подвала L × B, цоколь и 4 зоны пола по грунту (СП 2.04.01 Прил. К.1)
 *  - Рис. 5.1: Конструктивная схема оконного блока (О1–О44, Вариант I / II по рис. 6.1–6.2 Шибеко)
 *  - Рис. 5.2: Расчетная схема здания для определения воздухопроницаемости окон (по рис. 6.4 Шибеко)
 */

import { FullCourseworkCalculation } from '../logic/calculations';

function esc(text: string | number): string {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtComma(val: number, digits = 2): string {
  return Number.isFinite(val) ? val.toFixed(digits).replace('.', ',') : '—';
}

function fmtMm(thicknessMeters: number): string {
  const mm = thicknessMeters * 1000;
  if (mm < 10) return fmtComma(mm, 1);
  return String(Math.round(mm));
}

function classifyMaterialHatch(name: string, isVaporBarrier?: boolean, isInsulation?: boolean): string {
  if (isVaporBarrier) return 'url(#hatch-vb)';
  const low = name.toLowerCase();
  if (
    isInsulation ||
    low.includes('утепл') ||
    low.includes('минерал') ||
    low.includes('пенополист') ||
    low.includes('пенополиурет') ||
    low.includes('минват') ||
    low.includes('вата') ||
    low.includes('экструд')
  ) {
    return 'url(#hatch-insulation)';
  }
  if (low.includes('кирпич') || low.includes('кладк') || low.includes('камн') || low.includes('блок') || low.includes('газосил')) {
    return 'url(#hatch-brick)';
  }
  if (low.includes('железобетон') || low.includes('ж/б') || low.includes('бетон') || low.includes('панел')) {
    return 'url(#hatch-concrete)';
  }
  if (low.includes('дерев') || low.includes('елов') || low.includes('сосн') || low.includes('доск') || low.includes('лаг') || low.includes('паркет') || low.includes('двп')) {
    return 'url(#hatch-wood)';
  }
  if (low.includes('рубероид') || low.includes('гидроизол') || low.includes('битум') || low.includes('кров') || low.includes('линолеум')) {
    return 'url(#hatch-roofing)';
  }
  return 'url(#hatch-plaster)';
}

const SHARED_HATCH_DEFS = `
  <defs>
    <pattern id="hatch-concrete" width="10" height="10" patternUnits="userSpaceOnUse">
      <path d="M0,10 L10,0 M-2,2 L2,-2 M8,12 L12,8" stroke="#222" stroke-width="0.7" />
      <circle cx="3" cy="3" r="0.6" fill="#222" />
      <circle cx="8" cy="7" r="0.6" fill="#222" />
    </pattern>
    <pattern id="hatch-brick" width="12" height="12" patternUnits="userSpaceOnUse">
      <path d="M0,12 L12,0 M-3,3 L3,-3 M9,15 L15,9" stroke="#222" stroke-width="0.7" />
      <path d="M0,6 L6,0 M6,12 L12,6" stroke="#666" stroke-width="0.45" stroke-dasharray="2 2" />
    </pattern>
    <pattern id="hatch-insulation" width="12" height="12" patternUnits="userSpaceOnUse">
      <path d="M0,0 L12,12 M12,0 L0,12" stroke="#333" stroke-width="0.65" />
    </pattern>
    <pattern id="hatch-wood" width="14" height="8" patternUnits="userSpaceOnUse">
      <path d="M0,4 Q3.5,1 7,4 T14,4" fill="none" stroke="#333" stroke-width="0.65" />
      <path d="M0,7.5 L14,7.5" stroke="#555" stroke-width="0.4" />
    </pattern>
    <pattern id="hatch-plaster" width="8" height="8" patternUnits="userSpaceOnUse">
      <circle cx="2" cy="2" r="0.6" fill="#333" />
      <circle cx="6" cy="5" r="0.6" fill="#333" />
      <circle cx="3" cy="7" r="0.5" fill="#555" />
    </pattern>
    <pattern id="hatch-roofing" width="6" height="6" patternUnits="userSpaceOnUse">
      <rect width="6" height="6" fill="#334155" />
      <path d="M0,3 L6,3" stroke="#94a3b8" stroke-width="0.6" />
    </pattern>
    <pattern id="hatch-vb" width="6" height="6" patternUnits="userSpaceOnUse">
      <rect width="6" height="6" fill="#1e293b" />
    </pattern>
    <pattern id="hatch-soil" width="14" height="14" patternUnits="userSpaceOnUse">
      <path d="M0,14 L14,0" stroke="#475569" stroke-width="0.6" />
      <path d="M0,7 L7,0" stroke="#475569" stroke-width="0.6" />
      <path d="M7,14 L14,7" stroke="#475569" stroke-width="0.6" />
    </pattern>
    <marker id="arrow-black" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 0 1 L 10 5 L 0 9 z" fill="#111" />
    </marker>
  </defs>
`;

function dimTick(x: number, y: number): string {
  return `<line x1="${x - 3.5}" y1="${y + 3.5}" x2="${x + 3.5}" y2="${y - 3.5}" stroke="#111" stroke-width="1.1" />`;
}

/**
 * Рис. 2.1 — Конструкция наружной стены (по рис. 1.1 Шибеко)
 */
export function generateWallDrawingSvg(calc: FullCourseworkCalculation): string {
  const { wall, internalConditions } = calc;
  const W = 680;
  const H = 290;
  const startX = 115;
  const maxDrawW = 360;
  const topY = 58;
  const wallH = 148;

  // Визуальные ширины слоев (тонкие слои и ПИ видны отчетливо, толстые пропорциональны)
  const rawWidths = wall.layers.map((l) => {
    if (l.isVaporBarrier) return 6;
    const mm = l.thickness * 1000;
    return Math.max(18, Math.min(130, mm * 0.48));
  });
  const sumRaw = rawWidths.reduce((a, b) => a + b, 0) || 1;
  const scale = maxDrawW / sumRaw;
  const widths = rawWidths.map((w) => Math.max(5, w * scale));

  let curX = startX;
  const rects: string[] = [];
  const dims: string[] = [];
  const callouts: string[] = [];
  const legendItems: string[] = [];

  wall.layers.forEach((l, idx) => {
    const w = widths[idx];
    const x0 = curX;
    const x1 = curX + w;
    const cx = (x0 + x1) / 2;
    const isIns = l.name.toLowerCase().includes('утепл') || (!l.isVaporBarrier && l.lambda <= 0.08);
    const fill = classifyMaterialHatch(l.materialName || l.name, l.isVaporBarrier, isIns);

    rects.push(
      `<rect x="${x0.toFixed(1)}" y="${topY}" width="${w.toFixed(1)}" height="${wallH}" fill="${fill}" stroke="#111" stroke-width="1.2" />`
    );

    // Размерная линия снизу (δ_i, мм)
    const dimY = topY + wallH + 24;
    dims.push(
      `<line x1="${x0.toFixed(1)}" y1="${topY + wallH}" x2="${x0.toFixed(1)}" y2="${dimY + 7}" stroke="#111" stroke-width="0.7" />`
    );
    dims.push(dimTick(x0, dimY));
    if (idx === wall.layers.length - 1) {
      dims.push(
        `<line x1="${x1.toFixed(1)}" y1="${topY + wallH}" x2="${x1.toFixed(1)}" y2="${dimY + 7}" stroke="#111" stroke-width="0.7" />`
      );
      dims.push(dimTick(x1, dimY));
    }
    const mmText = fmtMm(l.thickness);
    const labelY = w < 22 ? dimY + (idx % 2 === 0 ? 15 : -6) : dimY - 5;
    dims.push(
      `<text x="${cx.toFixed(1)}" y="${labelY}" text-anchor="middle" font-size="10" font-family="Times New Roman, serif" fill="#111">${esc(mmText)}</text>`
    );

    // Полка-выноска номера слоя сверху
    const shelfY = topY - (idx % 2 === 0 ? 22 : 36);
    const numLabel = l.isVaporBarrier ? 'ПИ' : String(idx + 1);
    callouts.push(`
      <circle cx="${cx.toFixed(1)}" cy="${topY + 18 + (idx % 2) * 14}" r="2.2" fill="#111" />
      <polyline points="${cx.toFixed(1)},${topY + 18 + (idx % 2) * 14} ${cx.toFixed(1)},${shelfY} ${(cx + 14).toFixed(1)},${shelfY}" fill="none" stroke="#111" stroke-width="0.9" />
      <text x="${(cx + 7).toFixed(1)}" y="${shelfY - 3}" text-anchor="middle" font-size="11" font-weight="bold" font-family="Times New Roman, serif" fill="#111">${esc(numLabel)}</text>
    `);

    const shortMat = (l.materialName || l.name).length > 34
      ? `${(l.materialName || l.name).slice(0, 33)}…`
      : (l.materialName || l.name);
    legendItems.push(`${numLabel} – ${shortMat} (${mmText} мм)`);
    curX = x1;
  });

  const totalX = curX;
  const totalThicknessMm = Math.round(wall.layers.reduce((a, l) => a + l.thickness, 0) * 1000);
  const dimLineY = topY + wallH + 24;
  const totalDimY = topY + wallH + 46;

  // Экспликация справа
  const legendStartX = totalX + 34;
  const legendSvg = legendItems
    .map(
      (txt, i) =>
        `<text x="${legendStartX}" y="${topY + 14 + i * 16}" font-size="9.5" font-family="Times New Roman, serif" fill="#111">${esc(txt)}</text>`
    )
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
  ${SHARED_HATCH_DEFS}
  <rect x="0" y="0" width="${W}" height="${H}" fill="#ffffff" />
  <text x="16" y="20" font-size="11.5" font-weight="bold" font-family="Times New Roman, serif" fill="#111">Схема конструкции наружной стены ${esc(wall.construction.id)} (схема «${esc(wall.construction.type)}», по рис. 1.1 Шибеко)</text>

  <!-- Внутренняя и наружная стороны -->
  <text x="${startX - 52}" y="${topY + 34}" text-anchor="middle" font-size="11" font-weight="bold" font-family="Times New Roman, serif" fill="#111">Внутри</text>
  <text x="${startX - 52}" y="${topY + 50}" text-anchor="middle" font-size="10.5" font-family="Times New Roman, serif" fill="#111">tв = ${esc(fmtComma(internalConditions.t_v, 1))} °C</text>
  <text x="${startX - 52}" y="${topY + 65}" text-anchor="middle" font-size="10" font-family="Times New Roman, serif" fill="#333">φв = ${esc(internalConditions.phi_v)}%</text>
  <text x="${startX - 52}" y="${topY + 80}" text-anchor="middle" font-size="9.5" font-weight="bold" font-family="Times New Roman, serif" fill="#111">αв = ${esc(fmtComma(wall.alpha_v, 1))}</text>

  <!-- Стрелка теплового потока q -->
  <line x1="${startX - 78}" y1="${topY + 112}" x2="${startX - 18}" y2="${topY + 112}" stroke="#111" stroke-width="1.3" marker-end="url(#arrow-black)" />
  <text x="${startX - 48}" y="${topY + 106}" text-anchor="middle" font-size="11" font-style="italic" font-family="Times New Roman, serif" fill="#111">q</text>

  <!-- Слои стены -->
  ${rects.join('\n')}
  ${callouts.join('\n')}

  <!-- Общая линия разрыва сверху/снизу стены -->
  <path d="M${startX - 10},${topY} L${totalX + 10},${topY} M${startX - 10},${topY + wallH} L${totalX + 10},${topY + wallH}" stroke="#111" stroke-width="0.9" />

  <!-- Размерная цепь слоев -->
  <line x1="${startX - 6}" y1="${dimLineY}" x2="${totalX + 6}" y2="${dimLineY}" stroke="#111" stroke-width="0.9" />
  ${dims.join('\n')}

  <!-- Общая толщина стены -->
  <line x1="${startX}" y1="${dimLineY + 7}" x2="${startX}" y2="${totalDimY + 6}" stroke="#111" stroke-width="0.7" />
  <line x1="${totalX}" y1="${dimLineY + 7}" x2="${totalX}" y2="${totalDimY + 6}" stroke="#111" stroke-width="0.7" />
  <line x1="${startX - 6}" y1="${totalDimY}" x2="${totalX + 6}" y2="${totalDimY}" stroke="#111" stroke-width="0.9" />
  ${dimTick(startX, totalDimY)}
  ${dimTick(totalX, totalDimY)}
  <text x="${((startX + totalX) / 2).toFixed(1)}" y="${totalDimY - 4}" text-anchor="middle" font-size="10.5" font-weight="bold" font-family="Times New Roman, serif" fill="#111">Σδ = ${totalThicknessMm} мм</text>

  <!-- Наружный воздух -->
  <text x="${legendStartX}" y="${topY - 22}" font-size="10.5" font-weight="bold" font-family="Times New Roman, serif" fill="#111">Снаружи: tн = ${esc(fmtComma(wall.design_t_out, 1))} °C, αн = ${esc(fmtComma(wall.alpha_n, 1))}</text>
  <text x="${legendStartX}" y="${topY - 4}" font-size="10" font-weight="bold" font-family="Times New Roman, serif" fill="#111">Экспликация слоев:</text>
  ${legendSvg}
</svg>`;
}

/**
 * Рис. 3.1 — Конструкция покрытия / чердачного перекрытия с многопустотной плитой (по рис. 1.2 Шибеко)
 */
export function generateRoofDrawingSvg(calc: FullCourseworkCalculation): string {
  const { roof } = calc;
  const W = 680;
  const H = 310;
  const x0 = 90;
  const drawW = 350;
  const baseBottomY = 248;

  // Строим слои снизу (изнутри помещения) вверх (наружу)
  const layerHeights = roof.layers.map((l) => {
    if (l.isHollowSlab) return 68;
    if (l.isVaporBarrier) return 6;
    const mm = l.thickness * 1000;
    return Math.max(15, Math.min(54, mm * 0.32));
  });

  let curBottom = baseBottomY;
  const shapes: string[] = [];
  const dims: string[] = [];
  const legendItems: string[] = [];
  const dimX = x0 + drawW + 24;

  roof.layers.forEach((l, idx) => {
    const h = layerHeights[idx];
    const yTop = curBottom - h;
    const cy = yTop + h / 2;
    const isIns = !l.isHollowSlab && !l.isVaporBarrier && (l.name.toLowerCase().includes('утепл') || l.lambda <= 0.08);
    const fill = l.isHollowSlab
      ? 'url(#hatch-concrete)'
      : classifyMaterialHatch(l.materialName || l.name, l.isVaporBarrier, isIns);

    shapes.push(
      `<rect x="${x0}" y="${yTop.toFixed(1)}" width="${drawW}" height="${h.toFixed(1)}" fill="${fill}" stroke="#111" stroke-width="1.2" />`
    );

    // Если это многопустотная ж/б плита — рисуем круглые пустоты (по Шибеко рис. 1.2)
    if (l.isHollowSlab) {
      const voidCount = 4;
      const pitchPx = drawW / voidCount;
      const rPx = Math.min(h * 0.34, pitchPx * 0.33);
      for (let k = 0; k < voidCount; k++) {
        const vcx = x0 + pitchPx * (k + 0.5);
        shapes.push(
          `<circle cx="${vcx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${rPx.toFixed(1)}" fill="#ffffff" stroke="#111" stroke-width="1.2" />`
        );
        // Осевые линии пустоты
        shapes.push(
          `<line x1="${(vcx - rPx - 4).toFixed(1)}" y1="${cy.toFixed(1)}" x2="${(vcx + rPx + 4).toFixed(1)}" y2="${cy.toFixed(1)}" stroke="#444" stroke-width="0.6" stroke-dasharray="6 2 1.5 2" />`
        );
        shapes.push(
          `<line x1="${vcx.toFixed(1)}" y1="${(cy - rPx - 4).toFixed(1)}" x2="${vcx.toFixed(1)}" y2="${(cy + rPx + 4).toFixed(1)}" stroke="#444" stroke-width="0.6" stroke-dasharray="6 2 1.5 2" />`
        );
      }
      // Размер шага пустот b и диаметра d
      const v1 = x0 + pitchPx * 0.5;
      const v2 = x0 + pitchPx * 1.5;
      const pDimY = baseBottomY + 22;
      shapes.push(`
        <line x1="${v1.toFixed(1)}" y1="${cy.toFixed(1)}" x2="${v1.toFixed(1)}" y2="${pDimY + 5}" stroke="#111" stroke-width="0.7" />
        <line x1="${v2.toFixed(1)}" y1="${cy.toFixed(1)}" x2="${v2.toFixed(1)}" y2="${pDimY + 5}" stroke="#111" stroke-width="0.7" />
        <line x1="${(v1 - 5).toFixed(1)}" y1="${pDimY}" x2="${(v2 + 5).toFixed(1)}" y2="${pDimY}" stroke="#111" stroke-width="0.9" />
        ${dimTick(v1, pDimY)}
        ${dimTick(v2, pDimY)}
        <text x="${((v1 + v2) / 2).toFixed(1)}" y="${pDimY - 4}" text-anchor="middle" font-size="10" font-family="Times New Roman, serif" fill="#111">шаг ${roof.hollowCore.spacing} мм, Ø${roof.hollowCore.voidDiameter} мм</text>
      `);
    }

    // Размерная линия справа
    dims.push(
      `<line x1="${x0 + drawW}" y1="${yTop.toFixed(1)}" x2="${dimX + 6}" y2="${yTop.toFixed(1)}" stroke="#111" stroke-width="0.7" />`
    );
    dims.push(dimTick(dimX, yTop));
    if (idx === 0) {
      dims.push(
        `<line x1="${x0 + drawW}" y1="${curBottom.toFixed(1)}" x2="${dimX + 6}" y2="${curBottom.toFixed(1)}" stroke="#111" stroke-width="0.7" />`
      );
      dims.push(dimTick(dimX, curBottom));
    }
    const mmText = fmtMm(l.thickness);
    dims.push(
      `<text x="${dimX + 8}" y="${(cy + 3.5).toFixed(1)}" font-size="9.5" font-family="Times New Roman, serif" fill="#111">${esc(mmText)}</text>`
    );

    // Номер слоя слева
    const numLabel = l.isVaporBarrier ? 'ПИ' : String(idx + 1);
    shapes.push(`
      <line x1="${x0 - 30}" y1="${cy.toFixed(1)}" x2="${x0 + 8}" y2="${cy.toFixed(1)}" stroke="#111" stroke-width="0.85" />
      <circle cx="${x0 + 8}" cy="${cy.toFixed(1)}" r="2" fill="#111" />
      <text x="${x0 - 34}" y="${(cy + 3.5).toFixed(1)}" text-anchor="end" font-size="11" font-weight="bold" font-family="Times New Roman, serif" fill="#111">${esc(numLabel)}</text>
    `);

    const shortMat = (l.materialName || l.name).length > 30
      ? `${(l.materialName || l.name).slice(0, 29)}…`
      : (l.materialName || l.name);
    legendItems.push(`${numLabel} – ${shortMat} (${mmText} мм)`);
    curBottom = yTop;
  });

  const topY = curBottom;
  const legendX = dimX + 42;
  const legendSvg = legendItems
    .map(
      (txt, i) =>
        `<text x="${legendX}" y="${76 + i * 17}" font-size="9.5" font-family="Times New Roman, serif" fill="#111">${esc(txt)}</text>`
    )
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
  ${SHARED_HATCH_DEFS}
  <rect x="0" y="0" width="${W}" height="${H}" fill="#ffffff" />
  <text x="16" y="20" font-size="11.5" font-weight="bold" font-family="Times New Roman, serif" fill="#111">Схема конструкции покрытия / перекрытия ${esc(roof.construction.id)} (h = ${roof.hollowCore.height} мм, d = ${roof.hollowCore.voidDiameter} мм, рис. 1.2 Шибеко)</text>

  <!-- Направление теплового потока вверх -->
  <line x1="28" y1="${baseBottomY - 10}" x2="28" y2="${topY + 10}" stroke="#111" stroke-width="1.3" marker-end="url(#arrow-black)" />
  <text x="16" y="${((baseBottomY + topY) / 2).toFixed(1)}" font-size="11" font-style="italic" font-family="Times New Roman, serif" fill="#111">q</text>

  <!-- Подписи снаружи / внутри -->
  <text x="${x0 + drawW / 2}" y="${topY - 10}" text-anchor="middle" font-size="10.5" font-weight="bold" font-family="Times New Roman, serif" fill="#111">Снаружи (tн = ${esc(fmtComma(roof.design_t_out, 1))} °C, αн = ${esc(fmtComma(roof.alpha_n, 1))})</text>
  <text x="${x0 + drawW / 2}" y="${baseBottomY + 42}" text-anchor="middle" font-size="10.5" font-weight="bold" font-family="Times New Roman, serif" fill="#111">Внутри помещения (tв = ${esc(fmtComma(calc.internalConditions.t_v, 1))} °C, αв = ${esc(fmtComma(roof.alpha_v, 1))})</text>

  ${shapes.join('\n')}
  <line x1="${dimX}" y1="${topY - 6}" x2="${dimX}" y2="${baseBottomY + 6}" stroke="#111" stroke-width="0.9" />
  ${dims.join('\n')}

  <text x="${legendX}" y="56" font-size="10" font-weight="bold" font-family="Times New Roman, serif" fill="#111">Состав слоев (снизу вверх):</text>
  ${legendSvg}
  <text x="${legendX}" y="${84 + legendItems.length * 17}" font-size="9.5" font-family="Times New Roman, serif" fill="#333">Rпл = ${esc(fmtComma(roof.hollowCore.R_slab, 3))} м²·°С/Вт</text>
  <text x="${legendX}" y="${100 + legendItems.length * 17}" font-size="9.5" font-family="Times New Roman, serif" fill="#333">R₁(ребро) = ${esc(fmtComma(roof.hollowCore.R_1_rib, 4))}; R₂(пуст.) = ${esc(fmtComma(roof.hollowCore.R_2_void, 4))}</text>
</svg>`;
}

/**
 * Рис. 3.2 — Характерное (а) и расчётное (б) сечение многопустотной плиты
 * (приведение круглых пустот диаметром d к эквивалентному квадрату со стороной a = √(π·d²/4))
 */
export function generateHollowCoreConversionDrawingSvg(calc: FullCourseworkCalculation): string {
  const hc = calc.roof.hollowCore;
  const hMm = Math.max(80, hc.height || 220);
  const dMm = Math.max(30, Math.min(hMm - 16, hc.voidDiameter || 159));
  const bMm = Math.max(dMm + 12, hc.spacing || 185);
  const aMm = hc.a_eq > 0 ? hc.a_eq * 1000 : Math.sqrt((Math.PI * dMm * dMm) / 4);
  const b1Mm = hc.b_rib > 0 ? hc.b_rib * 1000 : Math.max(10, bMm - aMm);
  const flangeMm =
    hc.delta_flange_eq > 0 ? hc.delta_flange_eq * 1000 : Math.max(5, (hMm - aMm) / 2);
  const circGapMm = Math.max(1, bMm - dMm);

  const fmtDimMm = (v: number): string => {
    const rounded = Math.round(v * 10) / 10;
    if (Math.abs(rounded - Math.round(rounded)) < 0.05) {
      return String(Math.round(rounded));
    }
    return rounded.toFixed(1).replace('.', ',');
  };

  const W = 680;
  const H = 262;
  const slabTopY = 58;
  const slabH = 128; // фиксированная визуальная высота плиты для читаемых размеров
  const slabBotY = slabTopY + slabH;
  const scale = slabH / hMm;

  // Масштабируем горизонтальные размеры с мягким ограничением, чтобы фрагменты всегда выглядели пропорционально
  const fragW = 204;
  const leftX0 = 92;
  const leftX1 = leftX0 + fragW;
  const rightX0 = 358;
  const rightX1 = rightX0 + fragW;

  const midY = (slabTopY + slabBotY) / 2;

  // Относительный горизонтальный шаг пустот (ограничиваем так, чтобы помещалась 1 полная пустота + часть соседней)
  const rawPitchPx = bMm * scale;
  const pitchScale = rawPitchPx > 140 ? 140 / rawPitchPx : rawPitchPx < 92 ? 92 / rawPitchPx : 1;
  const hScale = scale * pitchScale;

  const rPx = Math.max(18, Math.min(slabH * 0.42, (dMm / 2) * scale));
  const circGapPx = Math.max(18, Math.min(44, circGapMm * hScale));
  const c1x = leftX0 + 24 + rPx;
  const c2x = c1x + 2 * rPx + circGapPx;

  const aPxH = Math.max(24, Math.min(slabH - 28, aMm * scale));
  const aPxW = Math.max(44, Math.min(92, aPxH));
  const b1Px = Math.max(24, Math.min(54, b1Mm * hScale));
  const sqTopY = midY - aPxH / 2;
  const sqBotY = midY + aPxH / 2;
  const sq1x = rightX0 + 22;
  const sq2x = sq1x + aPxW + b1Px;

  // Вспомогательная линия обрыва с зигзагом (ГОСТ 2.303)
  const breakLinePath = (x: number, yTop: number, yBot: number, dir: 1 | -1): string => {
    const my = (yTop + yBot) / 2;
    const z = 8;
    const ext = 10;
    const dx = dir * 11;
    return `M ${x.toFixed(1)} ${(yTop - ext).toFixed(1)} L ${x.toFixed(1)} ${(my - z).toFixed(1)} L ${(x + dx).toFixed(1)} ${(my - 2).toFixed(1)} L ${(x - dx).toFixed(1)} ${(my + 2).toFixed(1)} L ${x.toFixed(1)} ${(my + z).toFixed(1)} L ${x.toFixed(1)} ${(yBot + ext).toFixed(1)}`;
  };

  // Контур клиппинга фрагмента (следует за зигзагом обрыва)
  const fragClipPath = (x0: number, x1: number): string => {
    const my = (slabTopY + slabBotY) / 2;
    const z = 8;
    const d = 11;
    return [
      `M ${x0.toFixed(1)} ${slabTopY.toFixed(1)}`,
      `L ${x1.toFixed(1)} ${slabTopY.toFixed(1)}`,
      `L ${x1.toFixed(1)} ${(my - z).toFixed(1)}`,
      `L ${(x1 + d).toFixed(1)} ${(my - 2).toFixed(1)}`,
      `L ${(x1 - d).toFixed(1)} ${(my + 2).toFixed(1)}`,
      `L ${x1.toFixed(1)} ${(my + z).toFixed(1)}`,
      `L ${x1.toFixed(1)} ${slabBotY.toFixed(1)}`,
      `L ${x0.toFixed(1)} ${slabBotY.toFixed(1)}`,
      `L ${x0.toFixed(1)} ${(my + z).toFixed(1)}`,
      `L ${(x0 + d).toFixed(1)} ${(my + 2).toFixed(1)}`,
      `L ${(x0 - d).toFixed(1)} ${(my - 2).toFixed(1)}`,
      `L ${x0.toFixed(1)} ${(my - z).toFixed(1)}`,
      'Z',
    ].join(' ');
  };

  const leftDimX = leftX0 - 30;
  const botDimY = slabBotY + 30;
  const rightDimX = rightX1 + 36;

  const circGapX1 = c1x + rPx;
  const circGapX2 = c2x - rPx;

  const flangeText = fmtDimMm(flangeMm);
  const aText = fmtDimMm(aMm);
  const b1Text = fmtDimMm(b1Mm);
  const hText = fmtDimMm(hMm);
  const dText = fmtDimMm(dMm);
  const circGapText = fmtDimMm(circGapMm);

  const topFlangeH = sqTopY - slabTopY;
  const topFlangeLabelY = topFlangeH >= 20 ? slabTopY + topFlangeH / 2 + 4 : slabTopY - 8;
  const botFlangeLabelY = topFlangeH >= 20 ? sqBotY + topFlangeH / 2 + 4 : slabBotY + 14;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
  <defs>
    <pattern id="hc-hatch-diag" width="18" height="18" patternUnits="userSpaceOnUse">
      <path d="M0,18 L18,0 M-4,4 L4,-4 M14,22 L22,14" stroke="#111111" stroke-width="0.75" />
    </pattern>
    <clipPath id="hc-clip-left">
      <path d="${fragClipPath(leftX0, leftX1)}" />
    </clipPath>
    <clipPath id="hc-clip-right">
      <path d="${fragClipPath(rightX0, rightX1)}" />
    </clipPath>
  </defs>

  <rect x="0" y="0" width="${W}" height="${H}" fill="#ffffff" />

  <!-- ========== (а) ХАРАКТЕРНОЕ СЕЧЕНИЕ С КРУГЛЫМИ ПУСТОТАМИ ========== -->
  <g clip-path="url(#hc-clip-left)">
    <rect x="${(leftX0 - 14).toFixed(1)}" y="${slabTopY}" width="${(fragW + 28).toFixed(1)}" height="${slabH}" fill="url(#hc-hatch-diag)" />
    <!-- Первая круглая пустота (полная) -->
    <circle cx="${c1x.toFixed(1)}" cy="${midY.toFixed(1)}" r="${rPx.toFixed(1)}" fill="#ffffff" stroke="#111111" stroke-width="2.4" />
    <!-- Вторая соседняя круглая пустота (обрезана линией обрыва) -->
    <circle cx="${c2x.toFixed(1)}" cy="${midY.toFixed(1)}" r="${rPx.toFixed(1)}" fill="#ffffff" stroke="#111111" stroke-width="2.4" />
  </g>
  <!-- Толстые верхняя и нижняя грани плиты (а) -->
  <line x1="${(leftX0 - 3).toFixed(1)}" y1="${slabTopY}" x2="${(leftX1 + 2).toFixed(1)}" y2="${slabTopY}" stroke="#111111" stroke-width="2.8" />
  <line x1="${(leftX0 - 3).toFixed(1)}" y1="${slabBotY}" x2="${(leftX1 + 2).toFixed(1)}" y2="${slabBotY}" stroke="#111111" stroke-width="2.8" />
  <!-- Линии обрыва с зигзагом (а) -->
  <path d="${breakLinePath(leftX0, slabTopY, slabBotY, -1)}" fill="none" stroke="#111111" stroke-width="1.0" />
  <path d="${breakLinePath(leftX1, slabTopY, slabBotY, 1)}" fill="none" stroke="#111111" stroke-width="1.0" />

  <!-- Размер диаметра Ø d внутри круглой пустоты -->
  <line x1="${(c1x - rPx).toFixed(1)}" y1="${midY.toFixed(1)}" x2="${(c1x + rPx).toFixed(1)}" y2="${midY.toFixed(1)}" stroke="#111111" stroke-width="0.9" />
  ${dimTick(c1x - rPx, midY)}
  ${dimTick(c1x + rPx, midY)}
  <text x="${c1x.toFixed(1)}" y="${(midY - 5).toFixed(1)}" text-anchor="middle" font-size="12" font-family="Times New Roman, serif" fill="#111111">Ø ${esc(dText)}</text>

  <!-- Левая вертикальная размерная линия: высота плиты h -->
  <line x1="${leftX0}" y1="${slabTopY}" x2="${leftDimX - 6}" y2="${slabTopY}" stroke="#111111" stroke-width="0.8" />
  <line x1="${leftX0}" y1="${slabBotY}" x2="${leftDimX - 6}" y2="${slabBotY}" stroke="#111111" stroke-width="0.8" />
  <line x1="${leftDimX}" y1="${slabTopY - 6}" x2="${leftDimX}" y2="${slabBotY + 6}" stroke="#111111" stroke-width="0.95" />
  ${dimTick(leftDimX, slabTopY)}
  ${dimTick(leftDimX, slabBotY)}
  <text x="${(leftDimX - 8).toFixed(1)}" y="${(midY + 4).toFixed(1)}" text-anchor="end" font-size="12" font-family="Times New Roman, serif" fill="#111111">${esc(hText)}</text>

  <!-- Нижний размер между круглыми пустотами: b - d -->
  <line x1="${circGapX1.toFixed(1)}" y1="${midY.toFixed(1)}" x2="${circGapX1.toFixed(1)}" y2="${(botDimY + 6).toFixed(1)}" stroke="#111111" stroke-width="0.8" />
  <line x1="${circGapX2.toFixed(1)}" y1="${midY.toFixed(1)}" x2="${circGapX2.toFixed(1)}" y2="${(botDimY + 6).toFixed(1)}" stroke="#111111" stroke-width="0.8" />
  <line x1="${(circGapX1 - 6).toFixed(1)}" y1="${botDimY}" x2="${(circGapX2 + 6).toFixed(1)}" y2="${botDimY}" stroke="#111111" stroke-width="0.95" />
  ${dimTick(circGapX1, botDimY)}
  ${dimTick(circGapX2, botDimY)}
  <text x="${((circGapX1 + circGapX2) / 2).toFixed(1)}" y="${(botDimY - 5).toFixed(1)}" text-anchor="middle" font-size="11.5" font-family="Times New Roman, serif" fill="#111111">${esc(circGapText)}</text>

  <!-- Подпись (а) -->
  <text x="${((leftX0 + leftX1) / 2).toFixed(1)}" y="${H - 18}" text-anchor="middle" font-size="13" font-style="italic" font-family="Times New Roman, serif" fill="#111111">а)</text>

  <!-- ========== (б) РАСЧЕТНОЕ СЕЧЕНИЕ С КВАДРАТНЫМИ ПУСТОТАМИ ========== -->
  <g clip-path="url(#hc-clip-right)">
    <rect x="${(rightX0 - 14).toFixed(1)}" y="${slabTopY}" width="${(fragW + 28).toFixed(1)}" height="${slabH}" fill="url(#hc-hatch-diag)" />
    <!-- Первая эквивалентная квадратная пустота (полная) -->
    <rect x="${sq1x.toFixed(1)}" y="${sqTopY.toFixed(1)}" width="${aPxW.toFixed(1)}" height="${aPxH.toFixed(1)}" fill="#ffffff" stroke="#111111" stroke-width="2.4" />
    <!-- Вторая соседняя квадратная пустота (обрезана линией обрыва) -->
    <rect x="${sq2x.toFixed(1)}" y="${sqTopY.toFixed(1)}" width="${aPxW.toFixed(1)}" height="${aPxH.toFixed(1)}" fill="#ffffff" stroke="#111111" stroke-width="2.4" />
  </g>
  <!-- Толстые верхняя и нижняя грани плиты (б) -->
  <line x1="${(rightX0 - 2).toFixed(1)}" y1="${slabTopY}" x2="${(rightX1 + 3).toFixed(1)}" y2="${slabTopY}" stroke="#111111" stroke-width="2.8" />
  <line x1="${(rightX0 - 2).toFixed(1)}" y1="${slabBotY}" x2="${(rightX1 + 3).toFixed(1)}" y2="${slabBotY}" stroke="#111111" stroke-width="2.8" />
  <!-- Линии обрыва с зигзагом (б) -->
  <path d="${breakLinePath(rightX0, slabTopY, slabBotY, -1)}" fill="none" stroke="#111111" stroke-width="1.0" />
  <path d="${breakLinePath(rightX1, slabTopY, slabBotY, 1)}" fill="none" stroke="#111111" stroke-width="1.0" />

  <!-- Тонкие штриховые границы участков 2 (пустота) и 1 (ребро) -->
  <line x1="${sq1x.toFixed(1)}" y1="${(slabTopY - 22).toFixed(1)}" x2="${sq1x.toFixed(1)}" y2="${slabTopY}" stroke="#444444" stroke-width="0.6" stroke-dasharray="3 2" />
  <line x1="${(sq1x + aPxW).toFixed(1)}" y1="${(slabTopY - 22).toFixed(1)}" x2="${(sq1x + aPxW).toFixed(1)}" y2="${slabTopY}" stroke="#444444" stroke-width="0.6" stroke-dasharray="3 2" />
  <line x1="${sq2x.toFixed(1)}" y1="${(slabTopY - 22).toFixed(1)}" x2="${sq2x.toFixed(1)}" y2="${slabTopY}" stroke="#444444" stroke-width="0.6" stroke-dasharray="3 2" />
  <!-- Номера расчётных участков: 2 — через пустоту (R₂), 1 — сплошное ребро (R₁) -->
  <text x="${(sq1x + aPxW / 2).toFixed(1)}" y="${(slabTopY - 12).toFixed(1)}" text-anchor="middle" font-size="14" font-weight="bold" font-family="Times New Roman, serif" fill="#111111">2</text>
  <text x="${(sq1x + aPxW + b1Px / 2).toFixed(1)}" y="${(slabTopY - 12).toFixed(1)}" text-anchor="middle" font-size="14" font-weight="bold" font-family="Times New Roman, serif" fill="#111111">1</text>

  <!-- Правая вертикальная размерная цепочка: δп, a, δп -->
  <line x1="${rightX1}" y1="${slabTopY}" x2="${rightDimX + 8}" y2="${slabTopY}" stroke="#111111" stroke-width="0.8" />
  <line x1="${rightX1}" y1="${sqTopY.toFixed(1)}" x2="${rightDimX + 8}" y2="${sqTopY.toFixed(1)}" stroke="#111111" stroke-width="0.8" />
  <line x1="${rightX1}" y1="${sqBotY.toFixed(1)}" x2="${rightDimX + 8}" y2="${sqBotY.toFixed(1)}" stroke="#111111" stroke-width="0.8" />
  <line x1="${rightX1}" y1="${slabBotY}" x2="${rightDimX + 8}" y2="${slabBotY}" stroke="#111111" stroke-width="0.8" />
  <line x1="${rightDimX}" y1="${slabTopY - 8}" x2="${rightDimX}" y2="${slabBotY + 8}" stroke="#111111" stroke-width="0.95" />
  ${dimTick(rightDimX, slabTopY)}
  ${dimTick(rightDimX, sqTopY)}
  ${dimTick(rightDimX, sqBotY)}
  ${dimTick(rightDimX, slabBotY)}
  <text x="${(rightDimX + 10).toFixed(1)}" y="${topFlangeLabelY.toFixed(1)}" text-anchor="start" font-size="11.5" font-family="Times New Roman, serif" fill="#111111">${esc(flangeText)}</text>
  <text x="${(rightDimX + 10).toFixed(1)}" y="${(midY + 4).toFixed(1)}" text-anchor="start" font-size="11.5" font-family="Times New Roman, serif" fill="#111111">${esc(aText)}</text>
  <text x="${(rightDimX + 10).toFixed(1)}" y="${botFlangeLabelY.toFixed(1)}" text-anchor="start" font-size="11.5" font-family="Times New Roman, serif" fill="#111111">${esc(flangeText)}</text>

  <!-- Нижняя горизонтальная размерная цепочка: a и b₁ -->
  <line x1="${sq1x.toFixed(1)}" y1="${sqBotY.toFixed(1)}" x2="${sq1x.toFixed(1)}" y2="${(botDimY + 6).toFixed(1)}" stroke="#111111" stroke-width="0.8" />
  <line x1="${(sq1x + aPxW).toFixed(1)}" y1="${sqBotY.toFixed(1)}" x2="${(sq1x + aPxW).toFixed(1)}" y2="${(botDimY + 6).toFixed(1)}" stroke="#111111" stroke-width="0.8" />
  <line x1="${sq2x.toFixed(1)}" y1="${sqBotY.toFixed(1)}" x2="${sq2x.toFixed(1)}" y2="${(botDimY + 6).toFixed(1)}" stroke="#111111" stroke-width="0.8" />
  <line x1="${(sq1x - 6).toFixed(1)}" y1="${botDimY}" x2="${(sq2x + 6).toFixed(1)}" y2="${botDimY}" stroke="#111111" stroke-width="0.95" />
  ${dimTick(sq1x, botDimY)}
  ${dimTick(sq1x + aPxW, botDimY)}
  ${dimTick(sq2x, botDimY)}
  <text x="${(sq1x + aPxW / 2).toFixed(1)}" y="${(botDimY - 5).toFixed(1)}" text-anchor="middle" font-size="11.5" font-family="Times New Roman, serif" fill="#111111">${esc(aText)}</text>
  <text x="${(sq1x + aPxW + b1Px / 2).toFixed(1)}" y="${(botDimY - 5).toFixed(1)}" text-anchor="middle" font-size="11.5" font-family="Times New Roman, serif" fill="#111111">${esc(b1Text)}</text>

  <!-- Подпись (б) -->
  <text x="${((rightX0 + rightX1) / 2).toFixed(1)}" y="${H - 18}" text-anchor="middle" font-size="13" font-style="italic" font-family="Times New Roman, serif" fill="#111111">б)</text>

  <!-- Справочная строка обозначений вверху -->
  <text x="${(W / 2).toFixed(1)}" y="18" text-anchor="middle" font-size="10" font-family="Times New Roman, serif" fill="#333333">Размеры в мм: h = ${esc(hText)}, d = ${esc(dText)}, b = ${esc(fmtDimMm(bMm))}, a = ${esc(aText)}, b₁ = ${esc(b1Text)}, δп = ${esc(flangeText)} (1 — ребро, 2 — пустота)</text>
</svg>`;
}

/**
 * Рис. 4.1 — Конструкция перекрытия над техподпольем (ПТП1–ПТП20, по рис. 1.3 Шибеко)
 */
export function generateBasementSlabDrawingSvg(calc: FullCourseworkCalculation): string {
  const { basement, internalConditions } = calc;
  const W = 680;
  const H = 265;
  const x0 = 86;
  const drawW = 295;
  const topY = 58;

  // Слои ПТП идут сверху вниз (от пола 1-го этажа к подполью), при этом ж/б плита снизу или по порядку слоев
  const heights = basement.layers.map((l) => {
    if (l.isVaporBarrier) return 6;
    const mm = l.thickness * 1000;
    return Math.max(15, Math.min(48, mm * 0.36));
  });

  let curY = topY;
  const shapes: string[] = [];
  const dims: string[] = [];
  const legendItems: string[] = [];
  const dimX = x0 + drawW + 20;

  // В массиве basement.layers слои идут от внутренней стороны (пол 1 этажа) к подполью
  basement.layers.forEach((l, idx) => {
    const h = heights[idx];
    const y0 = curY;
    const y1 = curY + h;
    const cy = (y0 + y1) / 2;
    const isLag = (l.materialName || l.name).toLowerCase().includes('лаг');
    const isIns = !l.isVaporBarrier && (l.name.toLowerCase().includes('утепл') || l.lambda <= 0.08);
    const fill = classifyMaterialHatch(l.materialName || l.name, l.isVaporBarrier, isIns);

    if (isLag) {
      // Воздушная прослойка + деревянные лаги с шагом (как на рис. 1.3 вар. 2, 4 Шибеко)
      shapes.push(
        `<rect x="${x0}" y="${y0.toFixed(1)}" width="${drawW}" height="${h.toFixed(1)}" fill="#ffffff" stroke="#111" stroke-width="1.2" />`
      );
      [0.14, 0.5, 0.86].forEach((pos) => {
        const lx = x0 + drawW * pos - 16;
        shapes.push(
          `<rect x="${lx.toFixed(1)}" y="${y0.toFixed(1)}" width="32" height="${h.toFixed(1)}" fill="url(#hatch-wood)" stroke="#111" stroke-width="1.1" />`
        );
      });
    } else {
      shapes.push(
        `<rect x="${x0}" y="${y0.toFixed(1)}" width="${drawW}" height="${h.toFixed(1)}" fill="${fill}" stroke="#111" stroke-width="1.2" />`
      );
    }

    dims.push(
      `<line x1="${x0 + drawW}" y1="${y0.toFixed(1)}" x2="${dimX + 6}" y2="${y0.toFixed(1)}" stroke="#111" stroke-width="0.7" />`
    );
    dims.push(dimTick(dimX, y0));
    if (idx === basement.layers.length - 1) {
      dims.push(
        `<line x1="${x0 + drawW}" y1="${y1.toFixed(1)}" x2="${dimX + 6}" y2="${y1.toFixed(1)}" stroke="#111" stroke-width="0.7" />`
      );
      dims.push(dimTick(dimX, y1));
    }
    const mmText = fmtMm(l.thickness);
    dims.push(
      `<text x="${dimX + 8}" y="${(cy + 3.5).toFixed(1)}" font-size="9.5" font-family="Times New Roman, serif" fill="#111">${esc(mmText)}</text>`
    );

    const numLabel = l.isVaporBarrier ? 'ПИ' : String(idx + 1);
    shapes.push(`
      <line x1="${x0 - 28}" y1="${cy.toFixed(1)}" x2="${x0 + 8}" y2="${cy.toFixed(1)}" stroke="#111" stroke-width="0.85" />
      <circle cx="${x0 + 8}" cy="${cy.toFixed(1)}" r="2" fill="#111" />
      <text x="${x0 - 32}" y="${(cy + 3.5).toFixed(1)}" text-anchor="end" font-size="11" font-weight="bold" font-family="Times New Roman, serif" fill="#111">${esc(numLabel)}</text>
    `);

    const shortMat = (l.materialName || l.name).length > 26
      ? `${(l.materialName || l.name).slice(0, 25)}…`
      : (l.materialName || l.name);
    legendItems.push(`${numLabel} – ${shortMat} (${mmText} мм)`);
    curY = y1;
  });

  const bottomY = curY;
  const legendX = dimX + 38;
  const legendSvg = legendItems
    .map(
      (txt, i) =>
        `<text x="${legendX}" y="${76 + i * 16}" font-size="9.5" font-family="Times New Roman, serif" fill="#111">${esc(txt)}</text>`
    )
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
  ${SHARED_HATCH_DEFS}
  <rect x="0" y="0" width="${W}" height="${H}" fill="#ffffff" />
  <text x="16" y="20" font-size="11.5" font-weight="bold" font-family="Times New Roman, serif" fill="#111">Схема конструкции перекрытия над техподпольем ${esc(basement.construction.id)} (по рис. 1.3 Шибеко)</text>

  <!-- Направление теплового потока вниз -->
  <line x1="28" y1="${topY + 6}" x2="28" y2="${bottomY - 6}" stroke="#111" stroke-width="1.3" marker-end="url(#arrow-black)" />
  <text x="16" y="${((topY + bottomY) / 2).toFixed(1)}" font-size="11" font-style="italic" font-family="Times New Roman, serif" fill="#111">q</text>

  <text x="${x0 + drawW / 2}" y="${topY - 10}" text-anchor="middle" font-size="10" font-weight="bold" font-family="Times New Roman, serif" fill="#111">(+) Помещение 1-го этажа (tв = ${esc(fmtComma(internalConditions.t_v, 1))} °C, αв.п = ${esc(fmtComma(basement.alpha_v, 1))})</text>
  <text x="${x0 + drawW / 2}" y="${bottomY + 20}" text-anchor="middle" font-size="10" font-weight="bold" font-family="Times New Roman, serif" fill="#111">(+) Техподполье (tп = ${esc(fmtComma(basement.crawlSpaceTemp_t_p, 2))} °C, φп = ${basement.crawlSpaceRH}%, αп = ${esc(fmtComma(basement.alpha_n, 1))})</text>

  ${shapes.join('\n')}
  <line x1="${dimX}" y1="${topY - 6}" x2="${dimX}" y2="${bottomY + 6}" stroke="#111" stroke-width="0.9" />
  ${dims.join('\n')}

  <text x="${legendX}" y="56" font-size="10" font-weight="bold" font-family="Times New Roman, serif" fill="#111">Экспликация слоев (сверху вниз):</text>
  ${legendSvg}
</svg>`;
}

/**
 * Рис. 4.2 — Приведенный план подвала L × B, отметки углов цоколя и разбиение на 4 зоны пола (СП 2.04.01 Прил. К.1)
 */
export function generateBasementPlanZonesSvg(calc: FullCourseworkCalculation): string {
  const tb = calc.basement.thermalBalance;
  const W = 680;
  const H = 265;

  // Левая часть: план L x B с 4 зонами
  const areaX = 64;
  const areaY = 58;
  const maxW = 310;
  const maxH = 152;
  const aspect = Math.max(0.4, Math.min(2.5, tb.longSide / Math.max(1, tb.shortSide)));
  let drawW = maxW;
  let drawH = drawW / aspect;
  if (drawH > maxH) {
    drawH = maxH;
    drawW = drawH * aspect;
  }
  const rx = areaX + (maxW - drawW) / 2;
  const ry = areaY + (maxH - drawH) / 2;
  const sx = drawW / Math.max(1, tb.longSide);
  const sy = drawH / Math.max(1, tb.shortSide);

  const w1 = tb.zones[0]?.floorStripWidth ?? 0;
  const w2 = tb.zones[1]?.floorStripWidth ?? 0;
  const w3 = tb.zones[2]?.floorStripWidth ?? 0;
  const insetBox = (m: number) => {
    const x1 = rx + (tb.activeWalls.left ? m * sx : 0);
    const y1 = ry + (tb.activeWalls.top ? m * sy : 0);
    const x2 = rx + drawW - (tb.activeWalls.right ? m * sx : 0);
    const y2 = ry + drawH - (tb.activeWalls.bottom ? m * sy : 0);
    if (x2 <= x1 || y2 <= y1) return null;
    return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
  };
  const b1 = insetBox(w1);
  const b2 = insetBox(w1 + w2);
  const b3 = insetBox(w1 + w2 + w3);

  // Правая часть: разрез стены цоколя и начала 1-й зоны
  const secX = 446;
  const secTop = 68;
  const wallH = 108;
  const groundY = secTop + Math.min(wallH - 18, Math.max(18, (tb.h_plinth_avg / Math.max(0.5, tb.basementHeight)) * wallH));
  const floorY = secTop + wallH;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
  ${SHARED_HATCH_DEFS}
  <rect x="0" y="0" width="${W}" height="${H}" fill="#ffffff" />
  <text x="16" y="20" font-size="11.5" font-weight="bold" font-family="Times New Roman, serif" fill="#111">Приведенный план подвала (${esc(fmtComma(tb.longSide, 1))} × ${esc(fmtComma(tb.shortSide, 2))} м), разбиение на 4 зоны и разрез цоколя (Прил. К.1)</text>

  <!-- Зоны плана -->
  <rect x="${rx.toFixed(1)}" y="${ry.toFixed(1)}" width="${drawW.toFixed(1)}" height="${drawH.toFixed(1)}" fill="#f1f5f9" stroke="none" />
  ${b1 ? `<rect x="${b1.x.toFixed(1)}" y="${b1.y.toFixed(1)}" width="${b1.w.toFixed(1)}" height="${b1.h.toFixed(1)}" fill="#e2e8f0" stroke="#334155" stroke-width="0.8" stroke-dasharray="3 2" />` : ''}
  ${b2 ? `<rect x="${b2.x.toFixed(1)}" y="${b2.y.toFixed(1)}" width="${b2.w.toFixed(1)}" height="${b2.h.toFixed(1)}" fill="#f8fafc" stroke="#334155" stroke-width="0.8" stroke-dasharray="3 2" />` : ''}
  ${b3 ? `<rect x="${b3.x.toFixed(1)}" y="${b3.y.toFixed(1)}" width="${b3.w.toFixed(1)}" height="${b3.h.toFixed(1)}" fill="#ffffff" stroke="#111" stroke-width="0.9" />` : ''}

  <!-- 4 стены (толстая сплошная — наружная несущая, тонкая пунктирная — смежная/ненесущая) -->
  <line x1="${rx.toFixed(1)}" y1="${ry.toFixed(1)}" x2="${(rx + drawW).toFixed(1)}" y2="${ry.toFixed(1)}" stroke="#111" stroke-width="${tb.activeWalls.top ? 2.6 : 1}" stroke-dasharray="${tb.activeWalls.top ? '' : '5 4'}" />
  <line x1="${(rx + drawW).toFixed(1)}" y1="${ry.toFixed(1)}" x2="${(rx + drawW).toFixed(1)}" y2="${(ry + drawH).toFixed(1)}" stroke="#111" stroke-width="${tb.activeWalls.right ? 2.6 : 1}" stroke-dasharray="${tb.activeWalls.right ? '' : '5 4'}" />
  <line x1="${rx.toFixed(1)}" y1="${(ry + drawH).toFixed(1)}" x2="${(rx + drawW).toFixed(1)}" y2="${(ry + drawH).toFixed(1)}" stroke="#111" stroke-width="${tb.activeWalls.bottom ? 2.6 : 1}" stroke-dasharray="${tb.activeWalls.bottom ? '' : '5 4'}" />
  <line x1="${rx.toFixed(1)}" y1="${ry.toFixed(1)}" x2="${rx.toFixed(1)}" y2="${(ry + drawH).toFixed(1)}" stroke="#111" stroke-width="${tb.activeWalls.left ? 2.6 : 1}" stroke-dasharray="${tb.activeWalls.left ? '' : '5 4'}" />

  <!-- Отметки углов -->
  <text x="${(rx - 5).toFixed(1)}" y="${(ry - 8).toFixed(1)}" text-anchor="end" font-size="9.5" font-family="Times New Roman, serif" fill="#111">h₁=${esc(fmtComma(tb.cornerHeights.tl, 2))}</text>
  <text x="${(rx + drawW + 5).toFixed(1)}" y="${(ry - 8).toFixed(1)}" text-anchor="start" font-size="9.5" font-family="Times New Roman, serif" fill="#111">h₂=${esc(fmtComma(tb.cornerHeights.tr, 2))}</text>
  <text x="${(rx + drawW + 5).toFixed(1)}" y="${(ry + drawH + 14).toFixed(1)}" text-anchor="start" font-size="9.5" font-family="Times New Roman, serif" fill="#111">h₃=${esc(fmtComma(tb.cornerHeights.br, 2))}</text>
  <text x="${(rx - 5).toFixed(1)}" y="${(ry + drawH + 14).toFixed(1)}" text-anchor="end" font-size="9.5" font-family="Times New Roman, serif" fill="#111">h₄=${esc(fmtComma(tb.cornerHeights.bl, 2))}</text>

  <!-- Размеры сторон -->
  <text x="${(rx + drawW / 2).toFixed(1)}" y="${(ry - 9).toFixed(1)}" text-anchor="middle" font-size="10" font-weight="bold" font-family="Times New Roman, serif" fill="#111">L = ${esc(fmtComma(tb.longSide, 1))} м</text>
  <text x="${(rx + drawW / 2).toFixed(1)}" y="${(ry + drawH + 15).toFixed(1)}" text-anchor="middle" font-size="10" font-family="Times New Roman, serif" fill="#111">Fпол = ${esc(fmtComma(tb.floorArea, 1))} м² (w₁ = ${esc(fmtComma(w1, 2))} м)</text>
  <text x="${(rx - 14).toFixed(1)}" y="${(ry + drawH / 2).toFixed(1)}" text-anchor="middle" font-size="10" font-family="Times New Roman, serif" fill="#111" transform="rotate(-90 ${(rx - 14).toFixed(1)} ${(ry + drawH / 2).toFixed(1)})">B = ${esc(fmtComma(tb.shortSide, 2))} м</text>

  <!-- Номера зон I–IV -->
  <text x="${(rx + 9).toFixed(1)}" y="${(ry + 13).toFixed(1)}" font-size="9.5" font-weight="bold" font-family="Times New Roman, serif" fill="#111">I</text>
  ${b1 ? `<text x="${(b1.x + 8).toFixed(1)}" y="${(b1.y + 12).toFixed(1)}" font-size="9.5" font-weight="bold" font-family="Times New Roman, serif" fill="#111">II</text>` : ''}
  ${b2 ? `<text x="${(b2.x + 8).toFixed(1)}" y="${(b2.y + 12).toFixed(1)}" font-size="9.5" font-weight="bold" font-family="Times New Roman, serif" fill="#111">III</text>` : ''}
  ${b3 ? `<text x="${(b3.x + b3.w / 2).toFixed(1)}" y="${(b3.y + b3.h / 2 + 4).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="bold" font-family="Times New Roman, serif" fill="#111">IV</text>` : ''}

  <!-- Разрез цоколя и начала I зоны справа -->
  <text x="${secX + 108}" y="38" text-anchor="middle" font-size="10" font-weight="bold" font-family="Times New Roman, serif" fill="#111">Разрез цоколя и I зоны (α)</text>
  <!-- Обозначения (+) и (-) и коэффициенты теплоотдачи α как на расчетной схеме -->
  <text x="${secX + 18}" y="${secTop + 14}" text-anchor="middle" font-size="9.5" font-weight="bold" font-family="Times New Roman, serif" fill="#111">(−)</text>
  <text x="${secX + 20}" y="${secTop + 28}" text-anchor="middle" font-size="8.2" font-family="Times New Roman, serif" fill="#111">αн.цок = ${esc(fmtComma(calc.basement.alpha_n_plinth, 1))}</text>
  <text x="${secX + 128}" y="${secTop - 15}" text-anchor="middle" font-size="8.5" font-weight="bold" font-family="Times New Roman, serif" fill="#111">(+) αв.п = ${esc(fmtComma(calc.basement.alpha_v, 1))}</text>
  <text x="${secX + 128}" y="${secTop + 12}" text-anchor="middle" font-size="8.5" font-weight="bold" font-family="Times New Roman, serif" fill="#111">(+) αп = ${esc(fmtComma(calc.basement.alpha_n, 1))}</text>
  <!-- Грунт -->
  <rect x="${secX}" y="${groundY.toFixed(1)}" width="46" height="${(floorY - groundY + 26).toFixed(1)}" fill="url(#hatch-soil)" stroke="none" />
  <line x1="${secX - 4}" y1="${groundY.toFixed(1)}" x2="${secX + 46}" y2="${groundY.toFixed(1)}" stroke="#111" stroke-width="1.3" />
  <text x="${secX + 20}" y="${(groundY - 5).toFixed(1)}" text-anchor="middle" font-size="8.5" font-family="Times New Roman, serif" fill="#111">ур. земли</text>
  <!-- Стена цоколя -->
  <rect x="${secX + 46}" y="${secTop}" width="22" height="${wallH + 14}" fill="url(#hatch-concrete)" stroke="#111" stroke-width="1.2" />
  <text x="${secX + 72}" y="${(secTop + 26).toFixed(1)}" text-anchor="start" font-size="7.8" font-family="Times New Roman, serif" fill="#333">αв.цок=${esc(fmtComma(calc.basement.alpha_v_plinth, 1))}</text>
  <!-- Перекрытие ПТП сверху и пол подвала снизу -->
  <rect x="${secX + 46}" y="${secTop - 10}" width="154" height="10" fill="url(#hatch-concrete)" stroke="#111" stroke-width="1.1" />
  <rect x="${secX + 68}" y="${floorY}" width="132" height="14" fill="url(#hatch-plaster)" stroke="#111" stroke-width="1.1" />
  <!-- Подписи высот Hпод, hцок, h1.ст, w1 -->
  <text x="${secX + 156}" y="${secTop + 28}" text-anchor="middle" font-size="9" font-family="Times New Roman, serif" fill="#111">Hпод = ${esc(fmtComma(tb.basementHeight, 2))} м</text>
  <text x="${secX + 156}" y="${secTop + 44}" text-anchor="middle" font-size="9" font-family="Times New Roman, serif" fill="#111">hцок.ср = ${esc(fmtComma(tb.h_plinth_avg, 2))} м</text>
  <text x="${secX + 156}" y="${secTop + 60}" text-anchor="middle" font-size="9" font-weight="bold" font-family="Times New Roman, serif" fill="#111">h₁.ст = ${esc(fmtComma(tb.zone1WallHeight, 2))} м</text>
  <text x="${secX + 156}" y="${secTop + 76}" text-anchor="middle" font-size="9" font-weight="bold" font-family="Times New Roman, serif" fill="#111">w₁ = ${esc(fmtComma(w1, 2))} м</text>
  <!-- Зона 1 на полу -->
  <line x1="${secX + 68}" y1="${floorY + 26}" x2="${secX + 128}" y2="${floorY + 26}" stroke="#111" stroke-width="1" />
  ${dimTick(secX + 68, floorY + 26)}
  ${dimTick(secX + 128, floorY + 26)}
  <text x="${secX + 98}" y="${floorY + 38}" text-anchor="middle" font-size="9" font-family="Times New Roman, serif" fill="#111">w₁ = ${esc(fmtComma(w1, 2))} м</text>
  <text x="${secX + 166}" y="${floorY + 38}" text-anchor="middle" font-size="9" font-family="Times New Roman, serif" fill="#111">w₂ = 2,0 м →</text>

  <text x="16" y="${H - 8}" font-size="9" font-family="Times New Roman, serif" fill="#333">Примечание: сплошной толстой линией показаны наружные несущие стены; акт. αп = ${esc(fmtComma(calc.basement.alpha_n, 1))} (схема/ребр. 17, гладк. 11, не 23!); αв.цок = ${esc(fmtComma(calc.basement.alpha_v_plinth, 1))}, αн.цок = ${esc(fmtComma(calc.basement.alpha_n_plinth, 1))}.</text>
</svg>`;
}

/**
 * Рис. 5.1 — Конструктивная схема оконного блока (Вариант I или II по рис. 6.1–6.2 Шибеко)
 */
export function generateWindowDrawingSvg(calc: FullCourseworkCalculation): string {
  const win = calc.window;
  const d = win.windowDef.dim;
  const W = 680;
  const H = 310;

  const ox = 84;
  const oy = 52;
  const boxW = 240;
  const boxH = Math.round(boxW * Math.min(1.15, Math.max(0.72, d.H / Math.max(400, d.B))));
  const sX = boxW / d.B;
  const sY = boxH / d.H;

  const isVar2 = win.windowDef.typeScheme === 'II';
  const b1p = Math.max(10, (d.b1_prime ?? d.b1) * sX);
  const b1 = Math.max(7, d.b1 * sX);
  const b2 = Math.max(10, d.b2 * sX);
  const b4 = Math.max(9, d.b4 * sX);

  const glassLeftW = Math.max(42, (d.b3_prime || d.B * 0.42) * sX);
  const impostX = ox + b1p + glassLeftW;
  const sashX = impostX + b4;
  const sashW = Math.max(54, ox + boxW - b1 - sashX);

  const innerFrameSvg = isVar2
    ? `
      <!-- Вариант II: левая глухая + правая открывающаяся створка -->
      <!-- Наружная коробка -->
      <rect x="${ox}" y="${oy}" width="${boxW}" height="${boxH}" fill="#e2e8f0" stroke="#111" stroke-width="1.4" />
      <!-- Левое стекло (уч. I — глухая часть) -->
      <rect x="${(ox + b1p).toFixed(1)}" y="${(oy + b1p).toFixed(1)}" width="${glassLeftW.toFixed(1)}" height="${(boxH - 2 * b1p).toFixed(1)}" fill="#f8fafc" stroke="#111" stroke-width="1.1" />
      <line x1="${(ox + b1p + 12).toFixed(1)}" y1="${(oy + b1p + 28).toFixed(1)}" x2="${(ox + b1p + 30).toFixed(1)}" y2="${(oy + b1p + 10).toFixed(1)}" stroke="#64748b" stroke-width="0.8" />
      <line x1="${(ox + b1p + 18).toFixed(1)}" y1="${(oy + b1p + 34).toFixed(1)}" x2="${(ox + b1p + 38).toFixed(1)}" y2="${(oy + b1p + 14).toFixed(1)}" stroke="#64748b" stroke-width="0.8" />
      <text x="${(ox + b1p + glassLeftW / 2).toFixed(1)}" y="${(oy + boxH / 2 + 5).toFixed(1)}" text-anchor="middle" font-size="14" font-weight="bold" font-family="Times New Roman, serif" fill="#111">I</text>
      <!-- Импост (уч. 5) -->
      <rect x="${impostX.toFixed(1)}" y="${(oy + b1p).toFixed(1)}" width="${b4.toFixed(1)}" height="${(boxH - 2 * b1p).toFixed(1)}" fill="#cbd5e1" stroke="#111" stroke-width="1.1" />
      <!-- Правая створка (уч. 6, 7, 8, 9) -->
      <rect x="${sashX.toFixed(1)}" y="${(oy + b1).toFixed(1)}" width="${sashW.toFixed(1)}" height="${(boxH - 2 * b1).toFixed(1)}" fill="#cbd5e1" stroke="#111" stroke-width="1.2" />
      <!-- Правое стекло (уч. II — открывающаяся часть) -->
      <rect x="${(sashX + b2).toFixed(1)}" y="${(oy + b1 + b2).toFixed(1)}" width="${Math.max(24, sashW - 2 * b2).toFixed(1)}" height="${Math.max(30, boxH - 2 * (b1 + b2)).toFixed(1)}" fill="#f8fafc" stroke="#111" stroke-width="1.1" />
      <!-- Линии открывания створки -->
      <polyline points="${(sashX + sashW - b2).toFixed(1)},${(oy + b1 + b2).toFixed(1)} ${(sashX + b2).toFixed(1)},${(oy + boxH / 2).toFixed(1)} ${(sashX + sashW - b2).toFixed(1)},${(oy + boxH - b1 - b2).toFixed(1)}" fill="none" stroke="#64748b" stroke-width="0.7" stroke-dasharray="4 3" />
      <text x="${(sashX + sashW / 2).toFixed(1)}" y="${(oy + boxH / 2 + 5).toFixed(1)}" text-anchor="middle" font-size="14" font-weight="bold" font-family="Times New Roman, serif" fill="#111">II</text>
      <!-- Номера участков профиля -->
      <text x="${(ox + b1p + glassLeftW / 2).toFixed(1)}" y="${(oy + b1p * 0.78).toFixed(1)}" text-anchor="middle" font-size="8.5" font-weight="bold" font-family="Times New Roman, serif" fill="#111">1'</text>
      <text x="${(sashX + sashW / 2).toFixed(1)}" y="${(oy + b1 * 0.85).toFixed(1)}" text-anchor="middle" font-size="8" font-weight="bold" font-family="Times New Roman, serif" fill="#111">1''</text>
      <text x="${(ox + b1p + glassLeftW / 2).toFixed(1)}" y="${(oy + boxH - 2).toFixed(1)}" text-anchor="middle" font-size="8.5" font-weight="bold" font-family="Times New Roman, serif" fill="#111">2'</text>
      <text x="${(sashX + sashW / 2).toFixed(1)}" y="${(oy + boxH - 1.5).toFixed(1)}" text-anchor="middle" font-size="8" font-weight="bold" font-family="Times New Roman, serif" fill="#111">2''</text>
      <text x="${(ox + b1p / 2).toFixed(1)}" y="${(oy + boxH / 2).toFixed(1)}" text-anchor="middle" font-size="8.5" font-weight="bold" font-family="Times New Roman, serif" fill="#111">3</text>
      <text x="${(ox + boxW - b1 / 2).toFixed(1)}" y="${(oy + boxH / 2).toFixed(1)}" text-anchor="middle" font-size="8" font-weight="bold" font-family="Times New Roman, serif" fill="#111">4</text>
      <text x="${(impostX + b4 / 2).toFixed(1)}" y="${(oy + boxH / 2).toFixed(1)}" text-anchor="middle" font-size="8.5" font-weight="bold" font-family="Times New Roman, serif" fill="#111">5</text>
      <text x="${(sashX + sashW / 2).toFixed(1)}" y="${(oy + b1 + b2 * 0.8).toFixed(1)}" text-anchor="middle" font-size="8" font-weight="bold" font-family="Times New Roman, serif" fill="#111">6</text>
      <text x="${(sashX + sashW / 2).toFixed(1)}" y="${(oy + boxH - b1 - 2).toFixed(1)}" text-anchor="middle" font-size="8" font-weight="bold" font-family="Times New Roman, serif" fill="#111">7</text>
    `
    : `
      <!-- Вариант I: двухстворчатое окно с двумя открывающимися створками -->
      <rect x="${ox}" y="${oy}" width="${boxW}" height="${boxH}" fill="#e2e8f0" stroke="#111" stroke-width="1.4" />
      <rect x="${(ox + b1).toFixed(1)}" y="${(oy + b1).toFixed(1)}" width="${((boxW - 2 * b1 - b4) / 2).toFixed(1)}" height="${(boxH - 2 * b1).toFixed(1)}" fill="#cbd5e1" stroke="#111" stroke-width="1.1" />
      <rect x="${(ox + b1 + b2).toFixed(1)}" y="${(oy + b1 + b2).toFixed(1)}" width="${Math.max(20, (boxW - 2 * b1 - b4) / 2 - 2 * b2).toFixed(1)}" height="${Math.max(24, boxH - 2 * (b1 + b2)).toFixed(1)}" fill="#f8fafc" stroke="#111" stroke-width="1.1" />
      <rect x="${(ox + boxW / 2 - b4 / 2).toFixed(1)}" y="${(oy + b1).toFixed(1)}" width="${b4.toFixed(1)}" height="${(boxH - 2 * b1).toFixed(1)}" fill="#cbd5e1" stroke="#111" stroke-width="1.1" />
      <rect x="${(ox + boxW / 2 + b4 / 2).toFixed(1)}" y="${(oy + b1).toFixed(1)}" width="${((boxW - 2 * b1 - b4) / 2).toFixed(1)}" height="${(boxH - 2 * b1).toFixed(1)}" fill="#cbd5e1" stroke="#111" stroke-width="1.1" />
      <rect x="${(ox + boxW / 2 + b4 / 2 + b2).toFixed(1)}" y="${(oy + b1 + b2).toFixed(1)}" width="${Math.max(20, (boxW - 2 * b1 - b4) / 2 - 2 * b2).toFixed(1)}" height="${Math.max(24, boxH - 2 * (b1 + b2)).toFixed(1)}" fill="#f8fafc" stroke="#111" stroke-width="1.1" />
      <text x="${(ox + boxW * 0.27).toFixed(1)}" y="${(oy + boxH / 2 + 5).toFixed(1)}" text-anchor="middle" font-size="14" font-weight="bold" font-family="Times New Roman, serif" fill="#111">I</text>
      <text x="${(ox + boxW * 0.73).toFixed(1)}" y="${(oy + boxH / 2 + 5).toFixed(1)}" text-anchor="middle" font-size="14" font-weight="bold" font-family="Times New Roman, serif" fill="#111">II</text>
      <text x="${(ox + boxW / 2).toFixed(1)}" y="${(oy + boxH / 2).toFixed(1)}" text-anchor="middle" font-size="8.5" font-weight="bold" font-family="Times New Roman, serif" fill="#111">5</text>
    `;

  const infoX = ox + boxW + 40;
  const infoLines = [
    `Оконный блок: ${win.windowDef.id} (Вариант ${win.windowDef.typeScheme})`,
    `Профиль: ${win.windowDef.profileSystem}`,
    `Стеклопакет: ${win.windowDef.glazingType}`,
    `Габариты H × B: ${d.H} × ${d.B} мм`,
    `Коробка: b₁ = ${d.b1} мм${isVar2 ? `, b₁' = ${d.b1_prime} мм` : ''}`,
    `Створка: b₂ = ${d.b2} мм; импост: b₄ = ${d.b4} мм`,
    `Площадь окна Fок = ${fmtComma(win.area_total, 4)} м²`,
    `Светопрозр. Fсв = ${fmtComma(win.area_transparent, 4)} м² (Rсв = ${fmtComma(win.R_transparent, 2)})`,
    `Непрозр. Fнепр = ${fmtComma(win.area_opaque, 4)} м² (Rнепр = ${fmtComma(win.R_opaque, 2)})`,
    `Приведенное Rт.ок = ${fmtComma(win.R_actual, 2)} м²·°С/Вт`,
  ];

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
  ${SHARED_HATCH_DEFS}
  <rect x="0" y="0" width="${W}" height="${H}" fill="#ffffff" />
  <text x="16" y="20" font-size="11.5" font-weight="bold" font-family="Times New Roman, serif" fill="#111">Конструктивная схема оконного блока ${esc(win.windowDef.id)} (Вариант ${esc(win.windowDef.typeScheme)}, по рис. 6.1–6.2 Шибеко)</text>

  ${innerFrameSvg}

  <!-- Габаритный размер H слева -->
  <line x1="${ox - 28}" y1="${oy}" x2="${ox}" y2="${oy}" stroke="#111" stroke-width="0.7" />
  <line x1="${ox - 28}" y1="${oy + boxH}" x2="${ox}" y2="${oy + boxH}" stroke="#111" stroke-width="0.7" />
  <line x1="${ox - 22}" y1="${oy - 5}" x2="${ox - 22}" y2="${oy + boxH + 5}" stroke="#111" stroke-width="0.9" />
  ${dimTick(ox - 22, oy)}
  ${dimTick(ox - 22, oy + boxH)}
  <text x="${ox - 30}" y="${oy + boxH / 2}" text-anchor="middle" font-size="10.5" font-weight="bold" font-family="Times New Roman, serif" fill="#111" transform="rotate(-90 ${ox - 30} ${oy + boxH / 2})">H = ${d.H} мм</text>

  <!-- Габаритный размер B снизу -->
  <line x1="${ox}" y1="${oy + boxH}" x2="${ox}" y2="${oy + boxH + 26}" stroke="#111" stroke-width="0.7" />
  <line x1="${ox + boxW}" y1="${oy + boxH}" x2="${ox + boxW}" y2="${oy + boxH + 26}" stroke="#111" stroke-width="0.7" />
  <line x1="${ox - 5}" y1="${oy + boxH + 20}" x2="${ox + boxW + 5}" y2="${oy + boxH + 20}" stroke="#111" stroke-width="0.9" />
  ${dimTick(ox, oy + boxH + 20)}
  ${dimTick(ox + boxW, oy + boxH + 20)}
  <text x="${ox + boxW / 2}" y="${oy + boxH + 15}" text-anchor="middle" font-size="10.5" font-weight="bold" font-family="Times New Roman, serif" fill="#111">B = ${d.B} мм</text>

  <!-- Параметры справа -->
  <text x="${infoX}" y="${oy + 12}" font-size="10.5" font-weight="bold" font-family="Times New Roman, serif" fill="#111">Характеристики оконного блока:</text>
  ${infoLines
    .map(
      (line, i) =>
        `<text x="${infoX}" y="${oy + 32 + i * 18}" font-size="9.8" font-family="Times New Roman, serif" fill="#111">${esc(line)}</text>`
    )
    .join('\n')}
</svg>`;
}

/**
 * Рис. 5.2 — Расчетная схема здания к определению воздухопроницаемости окон (по рис. 6.4 Шибеко)
 */
export function generateBuildingAirflowDrawingSvg(calc: FullCourseworkCalculation): string {
  const win = calc.window;
  const N = calc.cipher.floorsCount;
  const W = 680;
  const H = 280;

  const bx = 180;
  const bw = 155;
  const groundY = 242;
  const bldgH = 160;
  const topRoofY = groundY - bldgH;
  const plinthH = 16;
  const atticH = win.hasAttic ? 16 : 0;
  const shaftH = 14;
  const floorsAreaH = bldgH - plinthH - atticH;
  const floorsToDraw = Math.min(N, 7);
  const floorStep = floorsAreaH / floorsToDraw;

  const floorsSvg: string[] = [];
  for (let i = 0; i < floorsToDraw; i++) {
    const fy = groundY - plinthH - (i + 1) * floorStep;
    floorsSvg.push(
      `<line x1="${bx}" y1="${fy.toFixed(1)}" x2="${bx + bw}" y2="${fy.toFixed(1)}" stroke="#334155" stroke-width="0.7" stroke-dasharray="4 2" />`
    );
    // Окно на фасаде
    floorsSvg.push(
      `<rect x="${bx - 2}" y="${(fy + floorStep * 0.22).toFixed(1)}" width="5" height="${(floorStep * 0.52).toFixed(1)}" fill="#ffffff" stroke="#111" stroke-width="1" />`
    );
  }

  const infoX = bx + bw + 95;
  const rightNotes = [
    `Число этажей: N = ${N}; Hэт = ${fmtComma(win.floorHeight, 2)} м`,
    `Высота цоколя: hцок = ${fmtComma(win.h_plinth, 2)} м`,
    win.hasAttic
      ? `Чердак: +2,0 м; вентшахта: +${fmtComma(win.shaftHeight, 1)} м`
      : `Без чердака (0 м); вентшахта: +${fmtComma(win.shaftHeight, 1)} м`,
    `Высота: H = ${fmtComma(win.h_plinth, 2)}+${N}·${fmtComma(win.floorHeight, 2)}${win.hasAttic ? '+2,0' : ''}+${fmtComma(win.shaftHeight, 1)} = ${fmtComma(win.H_building, 2)} м`,
    `Ширина (глубина): d = ${fmtComma(win.buildingDepth, 2)} м`,
    `Отношение H/d = ${fmtComma(win.H_over_d, 2)}`,
    `Наветр. cн = +${fmtComma(win.c_n, 2)}; подветр. cп = ${fmtComma(win.c_p, 4)}`,
    `Перепад Δc = cн − cп = ${fmtComma(win.delta_c, 4)}`,
  ];

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
  ${SHARED_HATCH_DEFS}
  <rect x="0" y="0" width="${W}" height="${H}" fill="#ffffff" />
  <text x="16" y="20" font-size="11.5" font-weight="bold" font-family="Times New Roman, serif" fill="#111">Расчетная схема здания для определения воздухопроницаемости окон (по рис. 6.4 Шибеко)</text>

  <!-- Земля -->
  <line x1="${bx - 80}" y1="${groundY}" x2="${bx + bw + 65}" y2="${groundY}" stroke="#111" stroke-width="1.5" />
  <rect x="${bx - 80}" y="${groundY}" width="${bw + 145}" height="10" fill="url(#hatch-soil)" />

  <!-- Вентшахта -->
  <rect x="${bx + bw * 0.42}" y="${topRoofY - shaftH}" width="24" height="${shaftH}" fill="#e2e8f0" stroke="#111" stroke-width="1.1" />
  <!-- Контур здания -->
  <rect x="${bx}" y="${topRoofY}" width="${bw}" height="${bldgH}" fill="#f8fafc" stroke="#111" stroke-width="1.4" />
  ${win.hasAttic ? `<!-- Чердак -->\n  <rect x="${bx}" y="${topRoofY}" width="${bw}" height="${atticH}" fill="#e2e8f0" stroke="#111" stroke-width="1" />` : ''}
  <!-- Цоколь -->
  <rect x="${bx}" y="${groundY - plinthH}" width="${bw}" height="${plinthH}" fill="url(#hatch-concrete)" stroke="#111" stroke-width="1.1" />
  ${floorsSvg.join('\n')}

  <!-- Ветровой напор слева (c_н) -->
  <line x1="${bx - 72}" y1="${topRoofY + 45}" x2="${bx - 12}" y2="${topRoofY + 45}" stroke="#111" stroke-width="1.3" marker-end="url(#arrow-black)" />
  <line x1="${bx - 72}" y1="${topRoofY + 85}" x2="${bx - 12}" y2="${topRoofY + 85}" stroke="#111" stroke-width="1.3" marker-end="url(#arrow-black)" />
  <line x1="${bx - 72}" y1="${topRoofY + 125}" x2="${bx - 12}" y2="${topRoofY + 125}" stroke="#111" stroke-width="1.3" marker-end="url(#arrow-black)" />
  <text x="${bx - 42}" y="${topRoofY + 36}" text-anchor="middle" font-size="10" font-weight="bold" font-family="Times New Roman, serif" fill="#111">Ветер vср</text>
  <text x="${bx - 42}" y="${topRoofY + 64}" text-anchor="middle" font-size="9.5" font-family="Times New Roman, serif" fill="#111">cн = +${esc(fmtComma(win.c_n, 1))}</text>

  <!-- Подветренная сторона справа (c_п) -->
  <line x1="${bx + bw + 10}" y1="${topRoofY + 75}" x2="${bx + bw + 58}" y2="${topRoofY + 75}" stroke="#111" stroke-width="1.1" stroke-dasharray="4 2" marker-end="url(#arrow-black)" />
  <text x="${bx + bw + 34}" y="${topRoofY + 67}" text-anchor="middle" font-size="9.5" font-family="Times New Roman, serif" fill="#111">cп=${esc(fmtComma(win.c_p, 2))}</text>

  <!-- Размер общей высоты H -->
  <line x1="${bx - 105}" y1="${topRoofY - shaftH}" x2="${bx + bw * 0.42}" y2="${topRoofY - shaftH}" stroke="#111" stroke-width="0.6" stroke-dasharray="3 2" />
  <line x1="${bx - 96}" y1="${topRoofY - shaftH - 4}" x2="${bx - 96}" y2="${groundY + 4}" stroke="#111" stroke-width="0.9" />
  ${dimTick(bx - 96, topRoofY - shaftH)}
  ${dimTick(bx - 96, groundY)}
  <text x="${bx - 104}" y="${((topRoofY - shaftH + groundY) / 2).toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="bold" font-family="Times New Roman, serif" fill="#111" transform="rotate(-90 ${bx - 104} ${((topRoofY - shaftH + groundY) / 2).toFixed(1)})">H = ${esc(fmtComma(win.H_building, 2))} м</text>

  <!-- Размер глубины d снизу -->
  <line x1="${bx}" y1="${groundY + 12}" x2="${bx}" y2="${groundY + 28}" stroke="#111" stroke-width="0.7" />
  <line x1="${bx + bw}" y1="${groundY + 12}" x2="${bx + bw}" y2="${groundY + 28}" stroke="#111" stroke-width="0.7" />
  <line x1="${bx - 5}" y1="${groundY + 22}" x2="${bx + bw + 5}" y2="${groundY + 22}" stroke="#111" stroke-width="0.9" />
  ${dimTick(bx, groundY + 22)}
  ${dimTick(bx + bw, groundY + 22)}
  <text x="${bx + bw / 2}" y="${groundY + 19}" text-anchor="middle" font-size="10" font-weight="bold" font-family="Times New Roman, serif" fill="#111">d = ${esc(fmtComma(win.buildingDepth, 2))} м</text>

  <!-- Подписи h1, hN -->
  <text x="${bx + bw / 2}" y="${groundY - 4}" text-anchor="middle" font-size="8.5" font-weight="bold" font-family="Times New Roman, serif" fill="#111">hцок = ${esc(fmtComma(win.h_plinth, 2))} м</text>
  ${win.hasAttic ? `<text x="${bx + bw / 2}" y="${topRoofY + 11}" text-anchor="middle" font-size="8.5" font-family="Times New Roman, serif" fill="#111">Чердак 2,0 м</text>` : ''}

  <!-- Блок данных справа -->
  <text x="${infoX}" y="54" font-size="10.5" font-weight="bold" font-family="Times New Roman, serif" fill="#111">Геометрия и аэродинамика:</text>
  ${rightNotes
    .map(
      (txt, i) =>
        `<text x="${infoX}" y="${74 + i * 19}" font-size="9.8" font-family="Times New Roman, serif" fill="#111">${esc(txt)}</text>`
    )
    .join('\n')}
</svg>`;
}

/**
 * 7. Академический график тепловлажностного режима (t, E, e по сечению конструкции)
 * в стиле примеров БНТУ (1212.pdf с. 3, 7; 0000.pdf с. 1, 12, 16):
 * пропорциональный разрез слоев со штриховкой, две оси (E/e слева, t справа),
 * кривые E(x), e(x), t(x), подписи значений в сечениях и штриховка зоны конденсации.
 */
export function generateMoistureRegimeGraphSvg(
  calc: FullCourseworkCalculation,
  target: 'wall' | 'roof' | 'basement',
  titleSuffix?: string
): string {
  const W = 760;
  const H = 436;
  const plotX = 76;
  const plotY = 72;
  const plotW = 594;
  const plotH = 258;
  const plotRight = plotX + plotW;
  const plotBottom = plotY + plotH;

  const tempDec = calc.internalConditions.roundTemperaturesToOneDecimal ? 1 : 2;

  let title = '';
  let profile = calc.wall.crossSectionProfile;
  let layersForStrips: Array<{ name: string; thicknessMm: number; hatch: string; isVb?: boolean }> = [];

  if (target === 'wall') {
    title = `График тепловлажностного режима наружной стены ${calc.wall.construction.id} (t, E, e)`;
    profile = calc.wall.crossSectionProfile;
    layersForStrips = calc.wall.layers.map((l) => ({
      name: l.name,
      thicknessMm: Math.round(l.thickness * 1000 * 10) / 10,
      hatch: classifyMaterialHatch(
        `${l.name} ${l.materialName}`,
        l.isVaporBarrier,
        l.lambda <= 0.08 && l.thickness >= 0.03
      ),
      isVb: l.isVaporBarrier,
    }));
  } else if (target === 'roof') {
    title = `График тепловлажностного режима покрытия ${calc.roof.construction.id} — сечение по пустоте (t, E, e)`;
    profile = calc.roof.voidSection.crossSectionProfile;
    const h = calc.roof.hollowCore.height;
    const d = calc.roof.hollowCore.voidDiameter;
    const flange = Math.round(((h - d) / 2) * 10) / 10;
    layersForStrips = [];
    for (const l of calc.roof.layers) {
      if (l.isHollowSlab || l.name.toLowerCase().includes('многопустотная')) {
        layersForStrips.push({ name: 'Полка ж/б', thicknessMm: flange, hatch: 'url(#hatch-concrete)' });
        layersForStrips.push({ name: 'Возд. пустота', thicknessMm: d, hatch: 'none' });
        layersForStrips.push({ name: 'Полка ж/б', thicknessMm: flange, hatch: 'url(#hatch-concrete)' });
      } else {
        layersForStrips.push({
          name: l.name,
          thicknessMm: Math.round(l.thickness * 1000 * 10) / 10,
          hatch: classifyMaterialHatch(
            `${l.name} ${l.materialName}`,
            l.isVaporBarrier,
            l.lambda <= 0.08 && l.thickness >= 0.03
          ),
          isVb: l.isVaporBarrier,
        });
      }
    }
  } else {
    title = `График тепловлажностного режима перекрытия над техподпольем ${calc.basement.construction.id} (t, E, e)`;
    profile = calc.basement.crossSectionProfile;
    layersForStrips = calc.basement.layers.map((l) => ({
      name: l.name,
      thicknessMm: Math.round(l.thickness * 1000 * 10) / 10,
      hatch: classifyMaterialHatch(
        `${l.name} ${l.materialName}`,
        l.isVaporBarrier,
        l.lambda <= 0.08 && l.thickness >= 0.03
      ),
      isVb: l.isVaporBarrier,
    }));
  }

  if (titleSuffix) {
    title = `${title} — ${titleSuffix}`;
  }

  // Рабочие точки сечений (без строк наружного/внутреннего воздуха)
  const pts = profile.length > 2 ? profile.slice(1, profile.length - 1) : profile;
  const totalMm = Math.max(1, pts[pts.length - 1]?.coord_x_mm ?? 100);

  // Диапазоны осей
  const allP = pts.flatMap((p) => [p.E_sat, p.e_partial]);
  const rawMaxP = Math.max(2000, ...allP);
  const pStep = rawMaxP > 2600 ? 500 : 400;
  const maxP = Math.ceil((rawMaxP * 1.1) / pStep) * pStep;
  const minP = 0;

  const allT = pts.map((p) => p.temp_heating);
  const rawMinT = Math.min(-4, ...allT);
  const rawMaxT = Math.max(20, ...allT);
  const minT = Math.floor((rawMinT - 2) / 2) * 2;
  const maxT = Math.ceil((rawMaxT + 2) / 2) * 2;

  const mapX = (mm: number) => plotX + (mm / totalMm) * plotW;
  const mapP = (val: number) => plotBottom - ((val - minP) / (maxP - minP)) * plotH;
  const mapT = (val: number) => plotBottom - ((val - minT) / (maxT - minT)) * plotH;

  // 1. Полосы слоев конструкции со штриховкой (под кривыми)
  let accMm = 0;
  const stripsSvg: string[] = [];
  const layerCalloutsSvg: string[] = [];
  layersForStrips.forEach((st, idx) => {
    const x1 = mapX(accMm);
    const x2 = mapX(Math.min(totalMm, accMm + st.thicknessMm));
    const sw = Math.max(1.5, x2 - x1);
    const fillBg = st.isVb
      ? '#bae6fd'
      : st.hatch === 'none'
        ? '#f8fafc'
        : idx % 2 === 0
          ? '#f8fafc'
          : '#f1f5f9';
    stripsSvg.push(
      `<rect x="${x1.toFixed(1)}" y="${plotY}" width="${sw.toFixed(1)}" height="${plotH}" fill="${fillBg}" />`
    );
    if (st.hatch !== 'none') {
      stripsSvg.push(
        `<rect x="${x1.toFixed(1)}" y="${plotY}" width="${sw.toFixed(1)}" height="${plotH}" fill="${st.hatch}" opacity="0.22" />`
      );
    }
    stripsSvg.push(
      `<line x1="${x2.toFixed(1)}" y1="${plotY}" x2="${x2.toFixed(1)}" y2="${plotBottom}" stroke="#64748b" stroke-width="0.7" stroke-dasharray="3 2" />`
    );

    const midX = (x1 + x2) / 2;
    if (sw >= 22) {
      layerCalloutsSvg.push(
        `<text x="${midX.toFixed(1)}" y="${plotY - 12}" text-anchor="middle" font-size="9" font-weight="bold" font-family="Times New Roman, serif" fill="#0f172a">${idx + 1}</text>`
      );
      layerCalloutsSvg.push(
        `<text x="${midX.toFixed(1)}" y="${plotBottom + 13}" text-anchor="middle" font-size="8.5" font-family="Times New Roman, serif" fill="#334155">${esc(fmtComma(st.thicknessMm, st.thicknessMm < 10 ? 1 : 0))}</text>`
      );
    }
    accMm += st.thicknessMm;
  });

  // 2. Горизонтальная сетка по оси P (слева) и метки оси t (справа)
  const gridSvg: string[] = [];
  const pTicksCount = Math.round((maxP - minP) / pStep);
  for (let i = 0; i <= pTicksCount; i++) {
    const pv = minP + i * pStep;
    const py = mapP(pv);
    gridSvg.push(
      `<line x1="${plotX}" y1="${py.toFixed(1)}" x2="${plotRight}" y2="${py.toFixed(1)}" stroke="#cbd5e1" stroke-width="0.6" />`
    );
    gridSvg.push(
      `<text x="${plotX - 7}" y="${(py + 3).toFixed(1)}" text-anchor="end" font-size="9.5" font-family="Times New Roman, serif" fill="#1e3a8a">${pv}</text>`
    );
  }

  const tRange = maxT - minT;
  const tStep = tRange > 24 ? 4 : 2;
  for (let tv = minT; tv <= maxT; tv += tStep) {
    const ty = mapT(tv);
    const isZero = tv === 0;
    if (isZero) {
      gridSvg.push(
        `<line x1="${plotX}" y1="${ty.toFixed(1)}" x2="${plotRight}" y2="${ty.toFixed(1)}" stroke="#94a3b8" stroke-width="0.9" stroke-dasharray="5 3" />`
      );
    }
    gridSvg.push(
      `<line x1="${plotRight}" y1="${ty.toFixed(1)}" x2="${plotRight + 5}" y2="${ty.toFixed(1)}" stroke="#0f766e" stroke-width="0.9" />`
    );
    gridSvg.push(
      `<text x="${plotRight + 8}" y="${(ty + 3).toFixed(1)}" text-anchor="start" font-size="9.5" font-family="Times New Roman, serif" fill="#0f766e">${tv > 0 ? `+${tv}` : tv}</text>`
    );
  }

  // 3. Координаты кривых E(x), e(x), t(x) и зона конденсации
  const coordsE = pts.map((p) => ({ x: mapX(p.coord_x_mm), y: mapP(p.E_sat), val: p.E_sat, p }));
  const coordsEv = pts.map((p) => ({ x: mapX(p.coord_x_mm), y: mapP(p.e_partial), val: p.e_partial, p }));
  const coordsT = pts.map((p) => ({ x: mapX(p.coord_x_mm), y: mapT(p.temp_heating), val: p.temp_heating, p }));

  const polyE = coordsE.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  const polyEv = coordsEv.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  const polyT = coordsT.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');

  // Штриховка зоны возможной конденсации (где e >= E)
  const hasCond = pts.some((p) => p.delta_margin < 0);
  const condPolygonsSvg: string[] = [];
  if (hasCond) {
    for (let i = 0; i < pts.length - 1; i++) {
      const e1 = pts[i].e_partial;
      const E1 = pts[i].E_sat;
      const e2 = pts[i + 1].e_partial;
      const E2 = pts[i + 1].E_sat;
      if (e1 >= E1 || e2 >= E2) {
        const x1 = coordsE[i].x;
        const x2 = coordsE[i + 1].x;
        const yE1 = coordsE[i].y;
        const yE2 = coordsE[i + 1].y;
        const ye1 = coordsEv[i].y;
        const ye2 = coordsEv[i + 1].y;
        const top1 = Math.min(yE1, ye1);
        const top2 = Math.min(yE2, ye2);
        const bot1 = Math.max(yE1, ye1);
        const bot2 = Math.max(yE2, ye2);
        condPolygonsSvg.push(
          `<polygon points="${x1.toFixed(1)},${top1.toFixed(1)} ${x2.toFixed(1)},${top2.toFixed(1)} ${x2.toFixed(1)},${bot2.toFixed(1)} ${x1.toFixed(1)},${bot1.toFixed(1)}" fill="#ef4444" fill-opacity="0.24" stroke="#dc2626" stroke-width="0.6" stroke-dasharray="2 2" />`
        );
      }
    }
  }

  // 4. Точки и подписи сечений с защитой от наложений
  const markersSvg: string[] = [];
  let lastLabelX_E = -999;
  let lastLabelX_e = -999;
  let lastLabelX_t = -999;

  pts.forEach((pt, idx) => {
    const cx = coordsE[idx].x;
    const yE = coordsE[idx].y;
    const ye = coordsEv[idx].y;
    const yt = coordsT[idx].y;

    // Вертикальная засечка номера сечения на нижней оси
    markersSvg.push(
      `<line x1="${cx.toFixed(1)}" y1="${plotBottom}" x2="${cx.toFixed(1)}" y2="${plotBottom + 4}" stroke="#111" stroke-width="0.9" />`
    );
    const showSecNum = idx === 0 || idx === pts.length - 1 || cx - (idx > 0 ? coordsE[idx - 1].x : -100) >= 16;
    if (showSecNum) {
      markersSvg.push(
        `<text x="${cx.toFixed(1)}" y="${plotBottom + 27}" text-anchor="middle" font-size="8.5" font-weight="bold" font-family="Times New Roman, serif" fill="#111">${idx + 1}</text>`
      );
    }

    // Маркеры E, e, t
    markersSvg.push(`<circle cx="${cx.toFixed(1)}" cy="${yE.toFixed(1)}" r="3.2" fill="#1d4ed8" stroke="#fff" stroke-width="0.8" />`);
    markersSvg.push(`<rect x="${(cx - 2.8).toFixed(1)}" y="${(ye - 2.8).toFixed(1)}" width="5.6" height="5.6" fill="#dc2626" stroke="#fff" stroke-width="0.8" />`);
    markersSvg.push(`<circle cx="${cx.toFixed(1)}" cy="${yt.toFixed(1)}" r="2.8" fill="#0f766e" stroke="#fff" stroke-width="0.8" />`);

    // Подписи значений (разводим по вертикали и защищаем правый край от наложения на точку n)
    const isEdge = idx === 0 || idx === pts.length - 1;
    if (isEdge || (cx - lastLabelX_E >= 46 && plotRight - cx >= 46)) {
      const dyE = idx % 2 === 0 ? -8 : -16;
      const lyE = Math.max(plotY + 11, yE + dyE);
      markersSvg.push(
        `<text x="${cx.toFixed(1)}" y="${lyE.toFixed(1)}" text-anchor="${idx === 0 ? 'start' : idx === pts.length - 1 ? 'end' : 'middle'}" font-size="8.5" font-weight="bold" font-family="Times New Roman, serif" fill="#1d4ed8">${esc(fmtComma(pt.E_sat, 1))}</text>`
      );
      lastLabelX_E = cx;
    }

    if (isEdge || (cx - lastLabelX_e >= 46 && plotRight - cx >= 46)) {
      const dye = Math.abs(ye - yE) < 18 ? 14 : 13;
      const lye = Math.min(plotBottom - 4, ye + dye);
      markersSvg.push(
        `<text x="${cx.toFixed(1)}" y="${lye.toFixed(1)}" text-anchor="${idx === 0 ? 'start' : idx === pts.length - 1 ? 'end' : 'middle'}" font-size="8.5" font-weight="bold" font-family="Times New Roman, serif" fill="#b91c1c">${esc(fmtComma(pt.e_partial, 1))}</text>`
      );
      lastLabelX_e = cx;
    }

    if (isEdge || (cx - lastLabelX_t >= 52 && plotRight - cx >= 52)) {
      const dyt = Math.abs(yt - yE) < 16 ? 13 : -7;
      const lyt = Math.max(plotY + 11, Math.min(plotBottom - 4, yt + dyt));
      markersSvg.push(
        `<text x="${cx.toFixed(1)}" y="${lyt.toFixed(1)}" text-anchor="${idx === 0 ? 'start' : idx === pts.length - 1 ? 'end' : 'middle'}" font-size="8.5" font-family="Times New Roman, serif" fill="#0f766e">${esc(fmtComma(pt.temp_heating, tempDec))}°</text>`
      );
      lastLabelX_t = cx;
    }
  });

  // 5. Легенда и вывод
  const legendY = plotBottom + 56;
  const statusText = hasCond
    ? 'Обнаружена зона возможной конденсации (e ≥ E) — требуется пароизоляция'
    : 'Условие e < E выполняется во всех сечениях (конденсат отсутствует)';
  const statusColor = hasCond ? '#b91c1c' : '#047857';

  // Краткая расшифровка слоев (1..k) без обрыва
  const shortLayerName = (raw: string) =>
    raw
      .replace(/Затирка из сложного раствора/i, 'Затирка')
      .replace(/Цементно-песчаная стяжка/i, 'ЦП стяжка')
      .replace(/Утеплитель.*/i, 'Утеплитель')
      .replace(/Железобетонная плита.*/i, 'Ж/б плита')
      .replace(/Внутренний отделочный слой/i, 'Штукатурка');
  const layersLegend = layersForStrips
    .map((s, i) => `${i + 1}—${shortLayerName(s.name)} (${fmtComma(s.thicknessMm, s.thicknessMm < 10 ? 1 : 0)} мм)`)
    .join('; ');
  const layersLegendShort = layersLegend.length > 132 ? `${layersLegend.slice(0, 129)}…` : layersLegend;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
  ${SHARED_HATCH_DEFS}
  <rect x="0" y="0" width="${W}" height="${H}" fill="#ffffff" />
  <rect x="6" y="6" width="${W - 12}" height="${H - 12}" fill="none" stroke="#111111" stroke-width="1" />

  <!-- Заголовок -->
  <text x="${W / 2}" y="26" text-anchor="middle" font-size="12" font-weight="bold" font-family="Times New Roman, serif" fill="#111">${esc(title)}</text>
  <text x="${plotX}" y="44" font-size="9.5" font-family="Times New Roman, serif" fill="#334155">Внутри (tв = ${esc(fmtComma(calc.internalConditions.t_v, 1))} °C, φв = ${calc.internalConditions.phi_v}%)</text>
  <text x="${plotRight}" y="44" text-anchor="end" font-size="9.5" font-family="Times New Roman, serif" fill="#334155">${target === 'basement' ? `Техподполье (tп = ${esc(fmtComma(calc.basement.crawlSpaceTemp_t_p, 2))} °C, φп = ${calc.basement.crawlSpaceRH}%)` : `Снаружи (tн.от = ${esc(fmtComma(calc.climate.t_heating_period, 1))} °C, φн.от = ${calc.climate.rh_heating_period}%)`}</text>

  <!-- Полосы конструкции и сетка -->
  ${stripsSvg.join('\n  ')}
  ${gridSvg.join('\n  ')}
  ${condPolygonsSvg.join('\n  ')}

  <!-- Рамка поля графика -->
  <rect x="${plotX}" y="${plotY}" width="${plotW}" height="${plotH}" fill="none" stroke="#111111" stroke-width="1.3" />

  <!-- Подписи слоев сверху и толщин снизу -->
  ${layerCalloutsSvg.join('\n  ')}

  <!-- Подписи осей -->
  <text x="20" y="${(plotY + plotH / 2).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="bold" font-family="Times New Roman, serif" fill="#1e3a8a" transform="rotate(-90 20 ${(plotY + plotH / 2).toFixed(1)})">Давление водяного пара E, e, Па</text>
  <text x="${W - 18}" y="${(plotY + plotH / 2).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="bold" font-family="Times New Roman, serif" fill="#0f766e" transform="rotate(90 ${W - 18} ${(plotY + plotH / 2).toFixed(1)})">Температура t, °C</text>
  <text x="${plotX + plotW / 2}" y="${plotBottom + 41}" text-anchor="middle" font-size="9.5" font-family="Times New Roman, serif" fill="#111">Толщины слоев δ (мм) и номера расчетных сечений 1…${pts.length} (Σδ = ${esc(fmtComma(totalMm, 0))} мм)</text>

  <!-- Кривые E(x), e(x), t(x) -->
  <polyline points="${polyE}" fill="none" stroke="#1d4ed8" stroke-width="2.2" />
  <polyline points="${polyEv}" fill="none" stroke="#dc2626" stroke-width="2.2" />
  <polyline points="${polyT}" fill="none" stroke="#0f766e" stroke-width="2" stroke-dasharray="6 3" />

  <!-- Маркеры и подписи точек -->
  ${markersSvg.join('\n  ')}

  <!-- Легенда -->
  <line x1="${plotX}" y1="${legendY}" x2="${plotX + 26}" y2="${legendY}" stroke="#1d4ed8" stroke-width="2.2" />
  <circle cx="${plotX + 13}" cy="${legendY}" r="3" fill="#1d4ed8" />
  <text x="${plotX + 32}" y="${legendY + 3.5}" font-size="9.5" font-family="Times New Roman, serif" fill="#111">E(x) — насыщенный пар, Па</text>

  <line x1="${plotX + 185}" y1="${legendY}" x2="${plotX + 211}" y2="${legendY}" stroke="#dc2626" stroke-width="2.2" />
  <rect x="${plotX + 195.5}" y="${legendY - 2.5}" width="5" height="5" fill="#dc2626" />
  <text x="${plotX + 217}" y="${legendY + 3.5}" font-size="9.5" font-family="Times New Roman, serif" fill="#111">e(x) — парциальное давление, Па</text>

  <line x1="${plotX + 395}" y1="${legendY}" x2="${plotX + 421}" y2="${legendY}" stroke="#0f766e" stroke-width="2" stroke-dasharray="6 3" />
  <circle cx="${plotX + 408}" cy="${legendY}" r="2.6" fill="#0f766e" />
  <text x="${plotX + 427}" y="${legendY + 3.5}" font-size="9.5" font-family="Times New Roman, serif" fill="#111">t(x) — температура, °C</text>

  <!-- Статус и расшифровка слоев -->
  <text x="${plotX}" y="${legendY + 18}" font-size="9.2" font-weight="bold" font-family="Times New Roman, serif" fill="${statusColor}">${esc(statusText)}</text>
  <text x="${plotX}" y="${legendY + 32}" font-size="8.4" font-family="Times New Roman, serif" fill="#475569">Слои: ${esc(layersLegendShort)}</text>
</svg>`;
}

/**
 * Растеризация SVG-чертежа в PNG (Uint8Array) для вставки в Microsoft Word (.docx).
 * В Node-окружении (без DOM Canvas) безопасно возвращает null.
 */
export async function svgToPngBytes(
  svgMarkup: string,
  widthPx = 1100,
  heightPx = 460
): Promise<Uint8Array | null> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return null;
  }
  return new Promise((resolve) => {
    try {
      const svgBlob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(svgBlob);
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = widthPx;
          canvas.height = heightPx;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            URL.revokeObjectURL(url);
            resolve(null);
            return;
          }
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, widthPx, heightPx);
          ctx.drawImage(img, 0, 0, widthPx, heightPx);
          canvas.toBlob(async (blob) => {
            URL.revokeObjectURL(url);
            if (!blob) {
              resolve(null);
              return;
            }
            const buf = await blob.arrayBuffer();
            resolve(new Uint8Array(buf));
          }, 'image/png');
        } catch {
          URL.revokeObjectURL(url);
          resolve(null);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(null);
      };
      img.src = url;
    } catch {
      resolve(null);
    }
  });
}
