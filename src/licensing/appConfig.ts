/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Переносимая конфигурация единой системы лицензирования для 3 приложений:
 * Теплофизика ('thermophysics'), Экология ('ecology') и ТГУ ('tgu').
 *
 * Для интеграции модуля в другой репозиторий достаточно изменить CURRENT_APP_ID
 * (или передать свой AppLicensingConfig).
 */

export type AppId = 'thermophysics' | 'ecology' | 'tgu';

/** Исторические идентификаторы предмета в старых документах/тестах */
export type LegacyLicenseSubject = 'teplofiz' | 'tgu' | 'ecology';
export type LicenseSubject = LegacyLicenseSubject;
export type LicenseScope = 'cipher' | 'basement';

/** 5 независимых расчётов в едином реестре прав */
export type CalculationKey =
  | 'thermophysics_1'
  | 'thermophysics_2'
  | 'ecology_1'
  | 'ecology_2'
  | 'tgu_1';

/** Унифицированные идентификаторы 5 модулей across 3 apps (calc_1..calc_5) */
export type ModuleId = 'calc_1' | 'calc_2' | 'calc_3' | 'calc_4' | 'calc_5';

export type EnabledCalculationsMap = Record<CalculationKey, boolean>;
export type AllowedModulesMap = Record<ModuleId, boolean>;

export type LicensePresetId = 'thermophysics' | 'ecology' | 'tgu' | 'all' | 'custom';

export const MAX_MASTER_KEYS_PER_APP = Number.POSITIVE_INFINITY;

export const APP_LIST: readonly AppId[] = ['thermophysics', 'ecology', 'tgu'] as const;

export const ALL_CALCULATION_KEYS: readonly CalculationKey[] = [
  'thermophysics_1',
  'thermophysics_2',
  'ecology_1',
  'ecology_2',
  'tgu_1',
] as const;

export const ALL_MODULE_IDS: readonly ModuleId[] = [
  'calc_1',
  'calc_2',
  'calc_3',
  'calc_4',
  'calc_5',
] as const;

export const MODULE_TO_CALCULATION_KEY: Record<ModuleId, CalculationKey> = {
  calc_1: 'thermophysics_1',
  calc_2: 'thermophysics_2',
  calc_3: 'ecology_1',
  calc_4: 'ecology_2',
  calc_5: 'tgu_1',
};

export const CALCULATION_TO_MODULE_ID: Record<CalculationKey, ModuleId> = {
  thermophysics_1: 'calc_1',
  thermophysics_2: 'calc_2',
  ecology_1: 'calc_3',
  ecology_2: 'calc_4',
  tgu_1: 'calc_5',
};

export const CURRENT_APP_MODULE_IDS: readonly ModuleId[] = ['calc_5'] as const;

export interface AppDefinition {
  id: AppId;
  legacySubject: LegacyLicenseSubject;
  label: string;
  shortLabel: string;
  appTitle: string;
  calculationKeys: readonly CalculationKey[];
}

export const APP_DEFINITIONS: Record<AppId, AppDefinition> = {
  thermophysics: {
    id: 'thermophysics',
    legacySubject: 'teplofiz',
    label: 'Теплофизика',
    shortLabel: 'ТФ',
    appTitle: 'Теплофизика-Калькулятор',
    calculationKeys: ['thermophysics_1', 'thermophysics_2'],
  },
  ecology: {
    id: 'ecology',
    legacySubject: 'ecology',
    label: 'Экология',
    shortLabel: 'ЭКО',
    appTitle: 'Экология',
    calculationKeys: ['ecology_1', 'ecology_2'],
  },
  tgu: {
    id: 'tgu',
    legacySubject: 'tgu',
    label: 'ТГУ',
    shortLabel: 'ТГУ',
    appTitle: 'ТГУ (Теплогенерирующие установки)',
    calculationKeys: ['tgu_1'],
  },
};

export interface CalculationDefinition {
  id: CalculationKey;
  appId: AppId;
  legacyScope: LicenseScope;
  label: string;
  shortLabel: string;
  description: string;
}

export const CALCULATION_DEFINITIONS: Record<CalculationKey, CalculationDefinition> = {
  thermophysics_1: {
    id: 'thermophysics_1',
    appId: 'thermophysics',
    legacyScope: 'cipher',
    label: 'Теплофизика: расчёт 1 (по шифру задания)',
    shortLabel: 'ТФ-1 (Шифр)',
    description: 'Наружные стены, покрытие, окна, влажностный режим и точка росы по шифру задания',
  },
  thermophysics_2: {
    id: 'thermophysics_2',
    appId: 'thermophysics',
    legacyScope: 'basement',
    label: 'Теплофизика: расчёт 2 (подвал / техподполье)',
    shortLabel: 'ТФ-2 (Подвал)',
    description: 'Тепловой баланс технического подполья / подвала по СП 2.04.01-2020',
  },
  ecology_1: {
    id: 'ecology_1',
    appId: 'ecology',
    legacyScope: 'cipher',
    label: 'Экология: расчёт 1',
    shortLabel: 'ЭКО-1',
    description: 'Основной расчёт по дисциплине «Экология» (раздел 1)',
  },
  ecology_2: {
    id: 'ecology_2',
    appId: 'ecology',
    legacyScope: 'basement',
    label: 'Экология: расчёт 2',
    shortLabel: 'ЭКО-2',
    description: 'Дополнительный расчёт по дисциплине «Экология» (раздел 2)',
  },
  tgu_1: {
    id: 'tgu_1',
    appId: 'tgu',
    legacyScope: 'cipher',
    label: 'ТГУ: расчёт (теплогенерирующие установки)',
    shortLabel: 'ТГУ',
    description: 'Все 47 вариантов топлив, котлы, ВЭ ВТИ, аэродинамика, теплосхема, чертежи и отчёт Word',
  },
};

export interface AppLicensingConfig {
  appId: AppId;
  appLabel: string;
  appTitle: string;
  calculationMapping: Partial<Record<LicenseScope | 'calc1' | 'calc2', CalculationKey>>;
  primaryCalculation: CalculationKey;
}

/**
 * Конфигурация текущего репозитория.
 * При переносе модуля в «Теплофизику» или «Экологию» измените CURRENT_APP_ID.
 */
export const CURRENT_APP_ID: AppId = 'tgu';

export function buildAppLicensingConfig(appId: AppId): AppLicensingConfig {
  const def = APP_DEFINITIONS[appId];
  const calcKeys = def.calculationKeys;
  const first = calcKeys[0];
  const second = calcKeys[1] ?? first;
  return {
    appId,
    appLabel: def.label,
    appTitle: def.appTitle,
    calculationMapping: {
      cipher: first,
      basement: second,
      calc1: first,
      calc2: second,
    },
    primaryCalculation: first,
  };
}

export const CURRENT_APP_CONFIG: AppLicensingConfig = buildAppLicensingConfig(CURRENT_APP_ID);

export function emptyEnabledCalculations(): EnabledCalculationsMap {
  return {
    thermophysics_1: false,
    thermophysics_2: false,
    ecology_1: false,
    ecology_2: false,
    tgu_1: false,
  };
}

export function createEnabledCalculations(
  keys: readonly CalculationKey[]
): EnabledCalculationsMap {
  const map = emptyEnabledCalculations();
  for (const k of keys) {
    if (k in map) {
      map[k] = true;
    }
  }
  return map;
}

export function getPresetCalculations(preset: LicensePresetId): EnabledCalculationsMap {
  switch (preset) {
    case 'thermophysics':
      return createEnabledCalculations(['thermophysics_1', 'thermophysics_2']);
    case 'ecology':
      return createEnabledCalculations(['ecology_1', 'ecology_2']);
    case 'tgu':
      return createEnabledCalculations(['tgu_1']);
    case 'all':
      return createEnabledCalculations(ALL_CALCULATION_KEYS);
    default:
      return emptyEnabledCalculations();
  }
}

export function detectPresetFromCalculations(calcs: EnabledCalculationsMap): LicensePresetId {
  const active = ALL_CALCULATION_KEYS.filter((k) => Boolean(calcs[k]));
  if (active.length === 5) return 'all';
  if (active.length === 2 && calcs.thermophysics_1 && calcs.thermophysics_2) return 'thermophysics';
  if (active.length === 2 && calcs.ecology_1 && calcs.ecology_2) return 'ecology';
  if (active.length === 1 && calcs.tgu_1) return 'tgu';
  return 'custom';
}

export function emptyAllowedModules(): AllowedModulesMap {
  return {
    calc_1: false,
    calc_2: false,
    calc_3: false,
    calc_4: false,
    calc_5: false,
  };
}

export function isValidModuleId(val: unknown): val is ModuleId {
  return (
    val === 'calc_1' ||
    val === 'calc_2' ||
    val === 'calc_3' ||
    val === 'calc_4' ||
    val === 'calc_5'
  );
}

export function enabledCalculationsToAllowedModules(
  calcs: EnabledCalculationsMap
): AllowedModulesMap {
  return {
    calc_1: Boolean(calcs.thermophysics_1),
    calc_2: Boolean(calcs.thermophysics_2),
    calc_3: Boolean(calcs.ecology_1),
    calc_4: Boolean(calcs.ecology_2),
    calc_5: Boolean(calcs.tgu_1),
  };
}

export function allowedModulesToEnabledCalculations(
  mods: Partial<Record<ModuleId | CalculationKey, unknown>>
): EnabledCalculationsMap {
  const out = emptyEnabledCalculations();
  for (const modId of ALL_MODULE_IDS) {
    const calcKey = MODULE_TO_CALCULATION_KEY[modId];
    if (modId in mods) {
      out[calcKey] = mods[modId] === true;
    } else if (calcKey in mods) {
      out[calcKey] = mods[calcKey] === true;
    }
  }
  return out;
}

export function normalizeAllowedModules(
  rawAllowedModules: unknown,
  fallbackCalcs?: EnabledCalculationsMap
): AllowedModulesMap {
  if (rawAllowedModules && typeof rawAllowedModules === 'object' && !Array.isArray(rawAllowedModules)) {
    const obj = rawAllowedModules as Record<string, unknown>;
    const hasKnownMod = ALL_MODULE_IDS.some((m) => m in obj);
    if (hasKnownMod) {
      const out = emptyAllowedModules();
      for (const m of ALL_MODULE_IDS) {
        out[m] = obj[m] === true;
      }
      return out;
    }
    const hasCalcKeys = ALL_CALCULATION_KEYS.some((k) => k in obj);
    if (hasCalcKeys) {
      return enabledCalculationsToAllowedModules(allowedModulesToEnabledCalculations(obj));
    }
  }
  if (fallbackCalcs) {
    return enabledCalculationsToAllowedModules(fallbackCalcs);
  }
  return emptyAllowedModules();
}

export function isValidAppId(val: unknown): val is AppId {
  return val === 'thermophysics' || val === 'ecology' || val === 'tgu';
}

export function isValidCalculationKey(val: unknown): val is CalculationKey {
  return (
    val === 'thermophysics_1' ||
    val === 'thermophysics_2' ||
    val === 'ecology_1' ||
    val === 'ecology_2' ||
    val === 'tgu_1'
  );
}

export function subjectToAppId(subject?: string | null): AppId {
  if (subject === 'ecology') return 'ecology';
  if (subject === 'tgu') return 'tgu';
  return 'thermophysics';
}

export function appIdToLegacySubject(appId: AppId): LegacyLicenseSubject {
  return APP_DEFINITIONS[appId].legacySubject;
}

export function inferEnabledCalculationsFromLegacy(params: {
  subject?: string | null;
  scope?: LicenseScope | null;
  keyCode?: string | null;
  pairId?: string | null;
}): EnabledCalculationsMap {
  const code = (params.keyCode || '').trim().toUpperCase();
  const pid = (params.pairId || '').trim().toLowerCase();
  let appId: AppId | null = null;

  if (params.subject === 'tgu' || code.startsWith('TGU-') || pid.startsWith('tgu_pair_')) {
    appId = 'tgu';
  } else if (
    params.subject === 'ecology' ||
    code.startsWith('E-') ||
    code.startsWith('ECO-') ||
    pid.startsWith('eco_pair_') ||
    (/^E[A-Z0-9-]+$/.test(code) && !code.startsWith('UNI-'))
  ) {
    appId = 'ecology';
  } else if (
    params.subject === 'teplofiz' ||
    params.subject === 'thermophysics' ||
    code.startsWith('C-') ||
    code.startsWith('B-') ||
    code.startsWith('TF-') ||
    pid.startsWith('tf_pair_') ||
    pid.startsWith('builtin-')
  ) {
    appId = 'thermophysics';
  }

  if (!appId) {
    // По умолчанию для неизвестных старых записей без префикса — Теплофизика
    appId = 'thermophysics';
  }

  if (appId === 'tgu') {
    return createEnabledCalculations(['tgu_1']);
  }
  if (appId === 'ecology') {
    return createEnabledCalculations([
      params.scope === 'basement' ? 'ecology_2' : 'ecology_1',
    ]);
  }
  return createEnabledCalculations([
    params.scope === 'basement' ? 'thermophysics_2' : 'thermophysics_1',
  ]);
}

export function normalizeEnabledCalculations(
  raw: unknown,
  legacyFallback?: {
    subject?: string | null;
    scope?: LicenseScope | null;
    keyCode?: string | null;
    pairId?: string | null;
  },
  rawAllowedModules?: unknown
): EnabledCalculationsMap {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    const hasKnownKey = ALL_CALCULATION_KEYS.some((k) => k in obj);
    if (hasKnownKey) {
      const out = emptyEnabledCalculations();
      for (const k of ALL_CALCULATION_KEYS) {
        out[k] = obj[k] === true;
      }
      return out;
    }
    const hasKnownMod = ALL_MODULE_IDS.some((m) => m in obj);
    if (hasKnownMod) {
      return allowedModulesToEnabledCalculations(obj as Partial<Record<ModuleId, unknown>>);
    }
  }
  if (Array.isArray(raw)) {
    const valid = raw.filter(isValidCalculationKey);
    if (valid.length > 0) {
      return createEnabledCalculations(valid);
    }
  }
  if (rawAllowedModules && typeof rawAllowedModules === 'object' && !Array.isArray(rawAllowedModules)) {
    const obj = rawAllowedModules as Record<string, unknown>;
    if (ALL_MODULE_IDS.some((m) => m in obj) || ALL_CALCULATION_KEYS.some((k) => k in obj)) {
      return allowedModulesToEnabledCalculations(
        obj as Partial<Record<ModuleId | CalculationKey, unknown>>
      );
    }
  }
  if (legacyFallback) {
    return inferEnabledCalculationsFromLegacy(legacyFallback);
  }
  return emptyEnabledCalculations();
}

export function normalizeMasterApps(
  rawMasterApps: unknown,
  legacyIsMaster?: boolean,
  legacySubject?: string | null
): AppId[] {
  const result: AppId[] = [];
  if (Array.isArray(rawMasterApps)) {
    for (const item of rawMasterApps) {
      const normalized =
        item === 'teplofiz' ? 'thermophysics' : isValidAppId(item) ? item : null;
      if (normalized && !result.includes(normalized)) {
        result.push(normalized);
      }
    }
  }
  if (result.length === 0 && legacyIsMaster) {
    result.push(subjectToAppId(legacySubject));
  }
  return result;
}

export function mapScopeToCalculationKey(
  appId: AppId,
  scope: LicenseScope
): CalculationKey {
  const cfg = buildAppLicensingConfig(appId);
  return cfg.calculationMapping[scope] ?? cfg.primaryCalculation;
}

export function isMasterForApp(
  masterApps: readonly AppId[] | undefined | null,
  appId: AppId,
  legacyIsMaster?: boolean,
  legacySubject?: string | null
): boolean {
  const normalized = normalizeMasterApps(masterApps, legacyIsMaster, legacySubject);
  return normalized.includes(appId);
}

export function getEnabledCalculationList(calcs: EnabledCalculationsMap): CalculationKey[] {
  return ALL_CALCULATION_KEYS.filter((k) => Boolean(calcs[k]));
}

export function hasAnyAccessForApp(
  calcs: EnabledCalculationsMap,
  masterApps: readonly AppId[] | undefined,
  appId: AppId,
  legacyIsMaster?: boolean,
  legacySubject?: string | null
): boolean {
  if (isMasterForApp(masterApps, appId, legacyIsMaster, legacySubject)) {
    return true;
  }
  return APP_DEFINITIONS[appId].calculationKeys.some((k) => Boolean(calcs[k]));
}

export function formatCalculationsSummary(calcs: EnabledCalculationsMap): string {
  const enabled = getEnabledCalculationList(calcs);
  if (enabled.length === 0) return 'Нет открытых расчётов';
  if (enabled.length === ALL_CALCULATION_KEYS.length) return 'Все 5 расчётов';
  return enabled.map((k) => CALCULATION_DEFINITIONS[k].shortLabel).join(', ');
}

export function getAppsCoveredByLicense(
  calcs: EnabledCalculationsMap,
  masterApps: readonly AppId[] = []
): AppId[] {
  return APP_LIST.filter((appId) => hasAnyAccessForApp(calcs, masterApps, appId));
}

export interface ChangeableFieldPreset {
  key: string;
  label: string;
  placeholder: string;
}

export const CHANGEABLE_FIELD_PRESETS: Record<AppId, readonly ChangeableFieldPreset[]> = {
  tgu: [
    { key: 'fuelCode', label: 'Вариант топлива (00–46)', placeholder: 'Например: 14 (или код топлива)' },
    { key: 'boilerId', label: 'Котлоагрегат', placeholder: 'Например: Е-1/9 или КЕ-10-14' },
    { key: 'loadRatio', label: 'Нагрузка котла β', placeholder: 'Например: 0.85' },
    { key: 'exitGasTempC', label: 'Температура уходящих газов ϑух, °C', placeholder: 'Например: 135' },
    { key: 'hotAirTempC', label: 'Температура горячего воздуха tг.в, °C', placeholder: 'Например: 30' },
    { key: 'feedWaterTempC', label: 'Температура питательной воды tп.в, °C', placeholder: 'Например: 105' },
    { key: 'economizerPipeLengthMm', label: 'Длина трубы экономайзера ВТИ, мм', placeholder: '1500 / 2000 / 2500 / 3000' },
    { key: 'economizerPipesPerRow', label: 'Число труб ВТИ в ряду n₁', placeholder: 'Например: 8' },
    { key: 'unlock', label: 'Снять фиксацию варианта (сброс замка)', placeholder: 'Разблокировать для нового расчёта' },
    { key: 'permissions', label: 'Открыть доступ к расчётам (права ключа)', placeholder: 'Например: открыть ТГУ / ТФ-1 / ЭКО-1' },
    { key: 'custom', label: 'Другой параметр (указать вручную)', placeholder: 'Желаемое значение' },
  ],
  thermophysics: [
    { key: 'rawCipher', label: 'Шифр задания целиком', placeholder: 'Например: Жилое – Г27 – 12 – ...' },
    { key: 'cityCode', label: 'Город (район строительства)', placeholder: 'Например: Г27 (Минск)' },
    { key: 'floorsCount', label: 'Этажность здания', placeholder: 'Например: 9' },
    { key: 'wallCode', label: 'Конструкция стены', placeholder: 'Например: С13' },
    { key: 'roofCode', label: 'Конструкция покрытия', placeholder: 'Например: П9' },
    { key: 'basementPlan', label: 'Параметры подвала / техподполья', placeholder: 'Например: Fпол = 420 м², H = 2.1 м' },
    { key: 'unlock', label: 'Снять фиксацию шифра / подвала', placeholder: 'Разблокировать для повторного выбора' },
    { key: 'permissions', label: 'Открыть доступ к расчётам (ТФ-1 / ТФ-2)', placeholder: 'Включить нужные разделы' },
    { key: 'custom', label: 'Другой параметр (указать вручную)', placeholder: 'Желаемое значение' },
  ],
  ecology: [
    { key: 'calc1_params', label: 'Исходные данные (Экология 1)', placeholder: 'Укажите новое значение / вариант' },
    { key: 'calc2_params', label: 'Исходные данные (Экология 2)', placeholder: 'Укажите новое значение / вариант' },
    { key: 'unlock', label: 'Снять фиксацию варианта', placeholder: 'Разблокировать для нового выбора' },
    { key: 'permissions', label: 'Открыть доступ к ЭКО-1 / ЭКО-2', placeholder: 'Включить нужные разделы' },
    { key: 'custom', label: 'Другой параметр (указать вручную)', placeholder: 'Желаемое значение' },
  ],
};
