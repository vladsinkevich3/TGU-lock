/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Чистые вспомогательные функции сопоставления заявок на изменение с лицензиями,
 * автоматического применения запрошенных изменений к параметрам ТГУ/правам расчётов
 * и вычисления diff-списка для аудита истории изменений.
 */

import { TGU_BOILERS_CATALOG } from '../data/tguBoilers';
import { TGU_FUEL_VARIANTS } from '../data/tguFuels';
import type { TguCourseworkInput } from '../logic/tguCalculations';
import {
  ALL_CALCULATION_KEYS,
  CALCULATION_DEFINITIONS,
  type EnabledCalculationsMap,
} from './appConfig';
import type {
  ChangeRequestItem,
  ChangeRequestRecord,
  LicenseChangeHistoryDiffItem,
  ManagedLicenseRecord,
} from './types';

function parseFiniteNumber(raw: string): number | null {
  const match = raw.replace(',', '.').match(/-?\d+(?:\.\d+)?/);
  if (!match) return null;
  const num = Number(match[0]);
  return Number.isFinite(num) ? num : null;
}

export function extractTguFuelCode(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const codeMatch = trimmed.match(/\b(\d{2})\b/);
  if (codeMatch) {
    const found = TGU_FUEL_VARIANTS.find((f) => f.code === codeMatch[1]);
    if (found) return found.code;
  }
  const lower = trimmed.toLowerCase();
  const byName = TGU_FUEL_VARIANTS.find((f) => lower.includes(f.name.toLowerCase()));
  return byName ? byName.code : null;
}

export function extractTguBoilerId(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  const byId = TGU_BOILERS_CATALOG.find(
    (b) => lower === b.id.toLowerCase() || lower.startsWith(`${b.id.toLowerCase()} `) || lower.includes(b.id.toLowerCase())
  );
  if (byId) return byId.id;
  const byName = TGU_BOILERS_CATALOG.find((b) => lower.includes(b.name.toLowerCase()));
  return byName ? byName.id : null;
}

export function formatTguFuelLabel(code: string): string {
  const f = TGU_FUEL_VARIANTS.find((v) => v.code === code);
  return f ? `${f.code} — ${f.name}` : code;
}

export function formatTguBoilerLabel(boilerId: string): string {
  const b = TGU_BOILERS_CATALOG.find((v) => v.id === boilerId);
  return b ? b.name : boilerId;
}

export function diffTguInputs(
  prev: TguCourseworkInput,
  next: TguCourseworkInput
): LicenseChangeHistoryDiffItem[] {
  const diffs: LicenseChangeHistoryDiffItem[] = [];
  if (prev.fuelCode !== next.fuelCode) {
    diffs.push({
      fieldLabel: 'Топливо (ТГУ)',
      oldValue: formatTguFuelLabel(prev.fuelCode),
      newValue: formatTguFuelLabel(next.fuelCode),
    });
  }
  if (prev.boilerId !== next.boilerId) {
    diffs.push({
      fieldLabel: 'Котлоагрегат',
      oldValue: formatTguBoilerLabel(prev.boilerId),
      newValue: formatTguBoilerLabel(next.boilerId),
    });
  }
  if (prev.loadRatio !== next.loadRatio) {
    diffs.push({
      fieldLabel: 'Нагрузка котла β',
      oldValue: String(prev.loadRatio),
      newValue: String(next.loadRatio),
    });
  }
  if (prev.exitGasTempC !== next.exitGasTempC) {
    diffs.push({
      fieldLabel: 't уходящих газов ϑух',
      oldValue: `${prev.exitGasTempC} °C`,
      newValue: `${next.exitGasTempC} °C`,
    });
  }
  if (prev.hotAirTempC !== next.hotAirTempC) {
    diffs.push({
      fieldLabel: 't горячего воздуха',
      oldValue: `${prev.hotAirTempC} °C`,
      newValue: `${next.hotAirTempC} °C`,
    });
  }
  if (prev.coldAirTempC !== next.coldAirTempC) {
    diffs.push({
      fieldLabel: 't холодного воздуха',
      oldValue: `${prev.coldAirTempC} °C`,
      newValue: `${next.coldAirTempC} °C`,
    });
  }
  if (prev.feedWaterTempC !== next.feedWaterTempC) {
    diffs.push({
      fieldLabel: 't питательной воды',
      oldValue: `${prev.feedWaterTempC} °C`,
      newValue: `${next.feedWaterTempC} °C`,
    });
  }
  if (prev.blowdownPercent !== next.blowdownPercent) {
    diffs.push({
      fieldLabel: 'Продувка p_пр',
      oldValue: `${prev.blowdownPercent} %`,
      newValue: `${next.blowdownPercent} %`,
    });
  }
  if (prev.economizerPipeLengthMm !== next.economizerPipeLengthMm) {
    diffs.push({
      fieldLabel: 'Длина трубы ВТИ',
      oldValue: `${prev.economizerPipeLengthMm} мм`,
      newValue: `${next.economizerPipeLengthMm} мм`,
    });
  }
  if (prev.economizerPipesPerRow !== next.economizerPipesPerRow) {
    diffs.push({
      fieldLabel: 'Число труб ВТИ в ряду n₁',
      oldValue: String(prev.economizerPipesPerRow),
      newValue: String(next.economizerPipesPerRow),
    });
  }
  if ((prev.variantTitle || '') !== (next.variantTitle || '')) {
    diffs.push({
      fieldLabel: 'Название варианта',
      oldValue: prev.variantTitle || '—',
      newValue: next.variantTitle || '—',
    });
  }
  return diffs.slice(0, 15);
}

export function diffEnabledCalculations(
  prev: EnabledCalculationsMap,
  next: EnabledCalculationsMap
): LicenseChangeHistoryDiffItem[] {
  const diffs: LicenseChangeHistoryDiffItem[] = [];
  for (const k of ALL_CALCULATION_KEYS) {
    if (Boolean(prev[k]) !== Boolean(next[k])) {
      diffs.push({
        fieldLabel: `Доступ: ${CALCULATION_DEFINITIONS[k].shortLabel}`,
        oldValue: prev[k] ? 'Вкл.' : 'Откл.',
        newValue: next[k] ? 'Вкл.' : 'Откл.',
      });
    }
  }
  return diffs;
}

export interface AppliedTguRequestPatch {
  nextInput: TguCourseworkInput;
  diffs: LicenseChangeHistoryDiffItem[];
  shouldUnlock: boolean;
  hasParamPatch: boolean;
  unparsedItems: ChangeRequestItem[];
}

export function applyRequestedChangesToTguInput(
  current: TguCourseworkInput,
  requestedChanges: readonly ChangeRequestItem[] = []
): AppliedTguRequestPatch {
  const nextInput: TguCourseworkInput = { ...current };
  let shouldUnlock = false;
  let hasParamPatch = false;
  const unparsedItems: ChangeRequestItem[] = [];

  for (const item of requestedChanges) {
    switch (item.fieldKey) {
      case 'fuelCode': {
        const code = extractTguFuelCode(item.targetValue);
        if (code) {
          nextInput.fuelCode = code;
          hasParamPatch = true;
          const fuelObj = TGU_FUEL_VARIANTS.find((f) => f.code === code);
          const currentBoiler = TGU_BOILERS_CATALOG.find((b) => b.id === nextInput.boilerId);
          if (fuelObj && currentBoiler && !currentBoiler.allowedFuels.includes(fuelObj.category)) {
            const compat = TGU_BOILERS_CATALOG.find((b) =>
              b.allowedFuels.includes(fuelObj.category)
            );
            if (compat) nextInput.boilerId = compat.id;
          }
        } else {
          unparsedItems.push(item);
        }
        break;
      }
      case 'boilerId': {
        const boilerId = extractTguBoilerId(item.targetValue);
        if (boilerId) {
          nextInput.boilerId = boilerId;
          hasParamPatch = true;
        } else {
          unparsedItems.push(item);
        }
        break;
      }
      case 'loadRatio': {
        const num = parseFiniteNumber(item.targetValue);
        if (num !== null && num > 0 && num <= 2.5) {
          nextInput.loadRatio = num;
          hasParamPatch = true;
        } else {
          unparsedItems.push(item);
        }
        break;
      }
      case 'exitGasTempC': {
        const num = parseFiniteNumber(item.targetValue);
        if (num !== null && num >= 60 && num <= 450) {
          nextInput.exitGasTempC = num;
          hasParamPatch = true;
        } else {
          unparsedItems.push(item);
        }
        break;
      }
      case 'hotAirTempC': {
        const num = parseFiniteNumber(item.targetValue);
        if (num !== null && num >= 0 && num <= 400) {
          nextInput.hotAirTempC = num;
          hasParamPatch = true;
        } else {
          unparsedItems.push(item);
        }
        break;
      }
      case 'feedWaterTempC': {
        const num = parseFiniteNumber(item.targetValue);
        if (num !== null && num >= 20 && num <= 250) {
          nextInput.feedWaterTempC = num;
          hasParamPatch = true;
        } else {
          unparsedItems.push(item);
        }
        break;
      }
      case 'economizerPipeLengthMm': {
        const num = parseFiniteNumber(item.targetValue);
        if (num === 1500 || num === 2000 || num === 2500 || num === 3000) {
          nextInput.economizerPipeLengthMm = num;
          hasParamPatch = true;
        } else {
          unparsedItems.push(item);
        }
        break;
      }
      case 'economizerPipesPerRow': {
        const num = parseFiniteNumber(item.targetValue);
        if (num !== null && num >= 2 && num <= 40) {
          nextInput.economizerPipesPerRow = Math.round(num);
          hasParamPatch = true;
        } else {
          unparsedItems.push(item);
        }
        break;
      }
      case 'unlock': {
        shouldUnlock = true;
        break;
      }
      case 'permissions': {
        // Обрабатывается через requestedCalculations
        break;
      }
      default: {
        unparsedItems.push(item);
        break;
      }
    }
  }

  const diffs = diffTguInputs(current, nextInput);
  if (shouldUnlock) {
    diffs.push({
      fieldLabel: 'Фиксация варианта',
      oldValue: 'Зафиксирован',
      newValue: 'Снята по запросу',
    });
  }

  return {
    nextInput,
    diffs,
    shouldUnlock,
    hasParamPatch,
    unparsedItems,
  };
}

export function doesRequestMatchLicenseRecords(
  req: ChangeRequestRecord,
  records: readonly ManagedLicenseRecord[],
  groupOwnerName?: string
): boolean {
  if (req.keyHash) {
    return records.some((r) => r.keyHash === req.keyHash);
  }
  if (req.keyPreview) {
    const cleanPrev = req.keyPreview.trim().toLowerCase();
    const prefixMatch = cleanPrev.match(/([a-f0-9]{6,})/i);
    if (
      records.some(
        (r) =>
          (prefixMatch && r.keyHash.toLowerCase().startsWith(prefixMatch[1].toLowerCase())) ||
          cleanPrev.includes(r.keyCode.toLowerCase())
      )
    ) {
      return true;
    }
  }
  if (groupOwnerName) {
    const cleanGroupOwner = groupOwnerName.trim().toLowerCase();
    const cleanReqOwner = req.requesterName.trim().toLowerCase();
    if (cleanGroupOwner && cleanReqOwner && cleanGroupOwner === cleanReqOwner) {
      return true;
    }
  }
  return false;
}
