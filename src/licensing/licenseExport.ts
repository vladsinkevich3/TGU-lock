/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Экспорт реестра лицензий (включая контакты Telegram, телефон, 5 расчётов и мастер-статус) в Excel (.xlsx).
 */

import ExcelJS from 'exceljs';
import { APP_DEFINITIONS } from './appConfig';
import type { ManagedLicenseRecord } from './types';

function formatDateCell(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export async function buildLicensesRegistryBuffer(
  records: ManagedLicenseRecord[]
): Promise<ArrayBuffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Единая система лицензирования';
  wb.created = new Date();

  const ws = wb.addWorksheet('Реестр лицензий', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  ws.columns = [
    { header: '№', key: 'idx', width: 6 },
    { header: 'Владелец / ФИО', key: 'ownerName', width: 28 },
    { header: 'Telegram', key: 'telegram', width: 20 },
    { header: 'Телефон', key: 'phone', width: 20 },
    { header: 'Группа / Заметка', key: 'notes', width: 22 },
    { header: 'Ключ активации', key: 'keyCode', width: 24 },
    { header: 'Статус', key: 'active', width: 13 },
    { header: 'ТФ-1 (Шифр)', key: 'tf1', width: 13 },
    { header: 'ТФ-2 (Подвал)', key: 'tf2', width: 14 },
    { header: 'ЭКО-1', key: 'eco1', width: 10 },
    { header: 'ЭКО-2', key: 'eco2', width: 10 },
    { header: 'ТГУ', key: 'tgu1', width: 10 },
    { header: 'Мастер-доступ', key: 'masterApps', width: 24 },
    { header: 'Активирован', key: 'activated', width: 14 },
    { header: 'Зафиксирован', key: 'locked', width: 14 },
    { header: 'Вариант / Шифр', key: 'preview', width: 32 },
    { header: 'Архив', key: 'archived', width: 10 },
    { header: 'Обновлён', key: 'updatedAt', width: 19 },
  ];

  const headerRow = ws.getRow(1);
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF1E293B' },
  };
  headerRow.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  headerRow.height = 28;

  records.forEach((rec, i) => {
    const ec = rec.enabledCalculations;
    const masterLabel =
      rec.masterApps && rec.masterApps.length > 0
        ? rec.masterApps.map((a) => APP_DEFINITIONS[a].label).join(', ')
        : '—';

    const row = ws.addRow({
      idx: i + 1,
      ownerName: rec.ownerName || 'Без имени',
      telegram: rec.telegram || '',
      phone: rec.phone || '',
      notes: rec.notes || '',
      keyCode: rec.keyCode,
      active: rec.active ? 'Активна' : 'Отключена',
      tf1: ec.thermophysics_1 ? 'Да' : 'Нет',
      tf2: ec.thermophysics_2 ? 'Да' : 'Нет',
      eco1: ec.ecology_1 ? 'Да' : 'Нет',
      eco2: ec.ecology_2 ? 'Да' : 'Нет',
      tgu1: ec.tgu_1 ? 'Да' : 'Нет',
      masterApps: masterLabel,
      activated: rec.activated ? 'Да' : 'Нет',
      locked: rec.locked ? 'Да' : 'Нет',
      preview: rec.rawCipherPreview || '',
      archived: rec.archived ? 'Да' : 'Нет',
      updatedAt: formatDateCell(rec.updatedAt),
    });

    row.alignment = { vertical: 'middle', wrapText: true };
    if (!rec.active) {
      row.font = { color: { argb: 'FF991B1B' } };
    } else if (rec.masterApps.length > 0) {
      row.font = { color: { argb: 'FF92400E' }, bold: true };
    }
  });

  ws.autoFilter = {
    from: 'A1',
    to: `R${Math.max(1, records.length + 1)}`,
  };

  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}

export async function exportLicensesRegistryToExcel(
  records: ManagedLicenseRecord[],
  fileNamePrefix = 'licenses_registry'
): Promise<void> {
  const buffer = await buildLicensesRegistryBuffer(records);
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `${fileNamePrefix}_${stamp}.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
