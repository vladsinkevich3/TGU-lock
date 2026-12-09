/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Единый модуль клиентского лицензирования с поддержкой:
 * - Единого ключа с гранулярными правами на 5 расчётов:
 *   thermophysics_1, thermophysics_2, ecology_1, ecology_2, tgu_1
 * - До 3 независимых мастер-лицензий на каждое из 3 приложений (thermophysics, ecology, tgu)
 * - Контактов (Telegram, телефон) в админ-реестре
 * - Обратной совместимости со старыми ключами и тестами (cipher/basement, E/C/B/TGU)
 */

import type { DecodedCipher, CalculationOverrides } from './decodeCipher';
import {
  ALL_CALCULATION_KEYS,
  ALL_MODULE_IDS,
  APP_DEFINITIONS,
  APP_LIST,
  AllowedModulesMap,
  AppId,
  AppLicensingConfig,
  CALCULATION_DEFINITIONS,
  CALCULATION_TO_MODULE_ID,
  CURRENT_APP_CONFIG,
  CURRENT_APP_ID,
  CURRENT_APP_MODULE_IDS,
  CalculationKey,
  EnabledCalculationsMap,
  LicensePresetId,
  LicenseScope,
  LicenseSubject,
  MAX_MASTER_KEYS_PER_APP,
  MODULE_TO_CALCULATION_KEY,
  ModuleId,
  allowedModulesToEnabledCalculations,
  appIdToLegacySubject,
  buildAppLicensingConfig,
  createEnabledCalculations,
  detectPresetFromCalculations,
  emptyAllowedModules,
  emptyEnabledCalculations,
  enabledCalculationsToAllowedModules,
  formatCalculationsSummary,
  getAppsCoveredByLicense,
  getEnabledCalculationList,
  getPresetCalculations,
  hasAnyAccessForApp,
  inferEnabledCalculationsFromLegacy,
  isMasterForApp,
  isValidAppId,
  isValidCalculationKey,
  isValidModuleId,
  mapScopeToCalculationKey,
  normalizeAllowedModules,
  normalizeEnabledCalculations,
  normalizeMasterApps,
  subjectToAppId,
} from '../licensing/appConfig';
import {
  getSafeLicenseTelegramUrl,
  getSafeTelHref,
  normalizeLicensePhone,
  normalizeLicenseTelegram,
  validateLicenseContacts,
} from '../licensing/contacts';
import type {
  ActiveLicenseSession,
  ActivationResult,
  ChangeRequestRecord,
  ChangeRequestStatus,
  ManagedLicenseRecord,
  PaginatedLoadState,
  RemoteLicenseUpdatePayload,
} from '../licensing/types';

export type {
  ActiveLicenseSession,
  ActivationResult,
  AllowedModulesMap,
  AppId,
  AppLicensingConfig,
  CalculationKey,
  ChangeRequestRecord,
  ChangeRequestStatus,
  EnabledCalculationsMap,
  LicensePresetId,
  LicenseScope,
  LicenseSubject,
  ManagedLicenseRecord,
  ModuleId,
  PaginatedLoadState,
  RemoteLicenseUpdatePayload,
};

export {
  ALL_CALCULATION_KEYS,
  ALL_MODULE_IDS,
  APP_DEFINITIONS,
  APP_LIST,
  CALCULATION_DEFINITIONS,
  CALCULATION_TO_MODULE_ID,
  CURRENT_APP_CONFIG,
  CURRENT_APP_ID,
  CURRENT_APP_MODULE_IDS,
  MAX_MASTER_KEYS_PER_APP,
  MODULE_TO_CALCULATION_KEY,
  allowedModulesToEnabledCalculations,
  appIdToLegacySubject,
  buildAppLicensingConfig,
  createEnabledCalculations,
  detectPresetFromCalculations,
  emptyAllowedModules,
  emptyEnabledCalculations,
  enabledCalculationsToAllowedModules,
  formatCalculationsSummary,
  getAppsCoveredByLicense,
  getEnabledCalculationList,
  getPresetCalculations,
  getSafeLicenseTelegramUrl,
  getSafeTelHref,
  hasAnyAccessForApp,
  inferEnabledCalculationsFromLegacy,
  isMasterForApp,
  isValidAppId,
  isValidCalculationKey,
  isValidModuleId,
  mapScopeToCalculationKey,
  normalizeAllowedModules,
  normalizeEnabledCalculations,
  normalizeLicensePhone,
  normalizeLicenseTelegram,
  normalizeMasterApps,
  subjectToAppId,
  validateLicenseContacts,
};

export const CURRENT_APP_SUBJECT: LicenseSubject = appIdToLegacySubject(CURRENT_APP_ID);
export const MAX_MASTER_KEYS_PER_SUBJECT = MAX_MASTER_KEYS_PER_APP;

export interface SubjectInfo {
  id: LicenseSubject;
  appId: AppId;
  label: string;
  shortLabel: string;
  appTitle: string;
  keyPrefix: string;
}

export const SUBJECT_LIST: LicenseSubject[] = ['teplofiz', 'tgu', 'ecology'];

export const SUBJECTS_INFO: Record<LicenseSubject, SubjectInfo> = {
  teplofiz: {
    id: 'teplofiz',
    appId: 'thermophysics',
    label: 'Теплофизика',
    shortLabel: 'ТФ',
    appTitle: 'Теплофизика-Калькулятор',
    keyPrefix: 'TF',
  },
  tgu: {
    id: 'tgu',
    appId: 'tgu',
    label: 'ТГУ',
    shortLabel: 'ТГУ',
    appTitle: 'ТГУ (Теплогенерирующие установки)',
    keyPrefix: 'TGU',
  },
  ecology: {
    id: 'ecology',
    appId: 'ecology',
    label: 'Экология',
    shortLabel: 'ЭКО',
    appTitle: 'Экология',
    keyPrefix: 'ECO',
  },
};

export interface LicenseStatus {
  cipher: boolean;
  basement: boolean;
}

export interface ScopeInfo {
  id: LicenseScope;
  title: string;
  description: string;
  features: string[];
}

export interface KeySnapshotEntry<T = unknown> {
  keyHash: string;
  scope: LicenseScope;
  locked: boolean;
  lockedAt?: string | null;
  rawCipherPreview?: string;
  snapshot?: T | null;
  updatedAt: string;
}

const MASTER_PAIR_STORAGE_KEY = 'teplofiz_master_pair_id_v1';
const MASTER_KEYS_BY_SUBJECT_STORAGE_KEY = 'teplofiz_master_keys_by_subject_v1';
const MASTER_KEYS_BY_APP_STORAGE_KEY = 'unified_master_keys_by_app_v2';

export function isSingleKeySubject(subject: LicenseSubject = CURRENT_APP_SUBJECT): boolean {
  return subject === 'tgu';
}

export function isValidLicenseSubject(val: unknown): val is LicenseSubject {
  return val === 'teplofiz' || val === 'tgu' || val === 'ecology';
}

export function inferSubjectFromKeyCode(rawKey?: string | null): LicenseSubject | null {
  if (!rawKey) return null;
  const norm = rawKey.trim().toUpperCase();
  if (!norm) return null;
  if (norm.startsWith('UNI-')) return null; // Единый межпредметный ключ
  if (norm.startsWith('TGU-')) return 'tgu';
  if (norm.startsWith('E')) return 'ecology';
  if (
    norm.startsWith('TF-') ||
    norm.startsWith('TEPLOFIZ-') ||
    norm.startsWith('C') ||
    norm.startsWith('B')
  ) {
    return 'teplofiz';
  }
  return null;
}

export function inferSubjectFromPairId(pairId?: string | null): LicenseSubject | null {
  if (!pairId) return null;
  const norm = pairId.trim().toLowerCase();
  if (norm.startsWith('uni_')) return null;
  if (norm.startsWith('tgu_pair_') || norm.startsWith('tgu-')) return 'tgu';
  if (norm.startsWith('eco_pair_') || norm.startsWith('eco-')) return 'ecology';
  if (norm.startsWith('tf_pair_') || norm.startsWith('tf-')) return 'teplofiz';
  return null;
}

export function formatWrongSubjectMessage(
  keySubject: LicenseSubject,
  expectedSubject: LicenseSubject = CURRENT_APP_SUBJECT
): string {
  return `Этот ключ относится к предмету «${SUBJECTS_INFO[keySubject].label}» и не может активировать приложение «${SUBJECTS_INFO[expectedSubject].label}».`;
}

function emptyMasterKeysByAppMap(): Record<AppId, string[]> {
  return {
    thermophysics: [],
    ecology: [],
    tgu: [],
  };
}

function emptyMasterKeysMap(): Record<LicenseSubject, string[]> {
  return {
    teplofiz: [],
    tgu: [],
    ecology: [],
  };
}

export function getLocalMasterKeyMapByApp(): Record<AppId, string[]> {
  const storage = getSafeStorage();
  const base = emptyMasterKeysByAppMap();
  if (!storage) return base;
  try {
    const rawV2 = storage.getItem(MASTER_KEYS_BY_APP_STORAGE_KEY);
    if (rawV2) {
      const parsed = JSON.parse(rawV2) as Partial<Record<AppId, unknown>>;
      for (const appId of APP_LIST) {
        const arr = parsed?.[appId];
        if (Array.isArray(arr)) {
          base[appId] = Array.from(
            new Set(arr.filter((x): x is string => typeof x === 'string' && x.length > 0))
          ).slice(0, MAX_MASTER_KEYS_PER_APP);
        }
      }
      return base;
    }

    // Миграция со старого MASTER_KEYS_BY_SUBJECT_STORAGE_KEY
    const raw = storage.getItem(MASTER_KEYS_BY_SUBJECT_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Record<LicenseSubject, unknown>>;
      for (const subj of SUBJECT_LIST) {
        const appId = subjectToAppId(subj);
        const arr = parsed?.[subj];
        if (Array.isArray(arr)) {
          base[appId] = Array.from(
            new Set(arr.filter((x): x is string => typeof x === 'string' && x.length > 0))
          ).slice(0, MAX_MASTER_KEYS_PER_APP);
        }
      }
      return base;
    }

    const legacyPairId = storage.getItem(MASTER_PAIR_STORAGE_KEY);
    if (legacyPairId) {
      const localMap = readLocalAdminLicenses();
      const matchedHashes = BUILT_IN_KEYS.filter((b) => b.pairId === legacyPairId).map(
        (b) => b.hash
      );
      for (const rec of Object.values(localMap)) {
        if (rec.pairId === legacyPairId && (rec.subject ?? 'teplofiz') === 'teplofiz') {
          if (!matchedHashes.includes(rec.keyHash)) matchedHashes.push(rec.keyHash);
        }
      }
      base.thermophysics = matchedHashes.slice(0, MAX_MASTER_KEYS_PER_APP);
    }
  } catch {
    return emptyMasterKeysByAppMap();
  }
  return base;
}

export function getLocalMasterKeyMap(): Record<LicenseSubject, string[]> {
  const byApp = getLocalMasterKeyMapByApp();
  return {
    teplofiz: byApp.thermophysics,
    tgu: byApp.tgu,
    ecology: byApp.ecology,
  };
}

export function getLocalMasterKeyHashes(subject: LicenseSubject = CURRENT_APP_SUBJECT): string[] {
  return getLocalMasterKeyMapByApp()[subjectToAppId(subject)];
}

export function getLocalMasterKeyHashesForApp(appId: AppId = CURRENT_APP_ID): string[] {
  return getLocalMasterKeyMapByApp()[appId];
}

function writeLocalMasterKeyMapByApp(map: Record<AppId, string[]>): void {
  const storage = getSafeStorage();
  if (!storage) return;
  const normalizedApp: Record<AppId, string[]> = {
    thermophysics: Array.from(new Set(map.thermophysics)).slice(0, MAX_MASTER_KEYS_PER_APP),
    ecology: Array.from(new Set(map.ecology)).slice(0, MAX_MASTER_KEYS_PER_APP),
    tgu: Array.from(new Set(map.tgu)).slice(0, MAX_MASTER_KEYS_PER_APP),
  };
  const normalizedSubj: Record<LicenseSubject, string[]> = {
    teplofiz: normalizedApp.thermophysics,
    tgu: normalizedApp.tgu,
    ecology: normalizedApp.ecology,
  };
  storage.setItem(MASTER_KEYS_BY_APP_STORAGE_KEY, JSON.stringify(normalizedApp));
  storage.setItem(MASTER_KEYS_BY_SUBJECT_STORAGE_KEY, JSON.stringify(normalizedSubj));
}

export function getMasterPairId(): string | null {
  const storage = getSafeStorage();
  if (!storage) return null;
  return storage.getItem(MASTER_PAIR_STORAGE_KEY);
}

export function setMasterPairId(pairId: string | null): void {
  const storage = getSafeStorage();
  if (!storage) return;
  if (pairId) {
    storage.setItem(MASTER_PAIR_STORAGE_KEY, pairId);
  } else {
    storage.removeItem(MASTER_PAIR_STORAGE_KEY);
  }
  dispatchLicenseChangeEvent();
}

export const SCOPES_INFO: Record<LicenseScope, ScopeInfo> = {
  cipher: {
    id: 'cipher',
    title: 'Основной расчёт котлоагрегата (ТГУ)',
    description:
      'Разблокирует выбор любого из 47 вариантов топлив (00–46), подбор котла (ДКВР, Е, КЕ, ДЕ, КВ), расчёт теплового баланса, топки и пучков.',
    features: [
      'Все 47 вариантов топлив методички БНТУ (Табл. 1–2: угли, мазуты, газы)',
      'Полный каталог котлоагрегатов (ДКВР, Е/ГМ, КЕ, ДЕ, КВ-ТС/КВ-ГМ)',
      'Расчёт объёмов, энтальпий (Табл. 6–7), топки и конвективных пучков',
      'Изменение нагрузки β, температуры уходящих газов ϑ_ух и воздуха t_г.в.',
      'Сохранение вариантов расчёта и печать итогового отчёта ГОСТ',
    ],
  },
  basement: {
    id: 'basement',
    title: 'Хвостовые поверхности, ВЭ ВТИ и ВПУ (ТГУ)',
    description:
      'Разблокирует подбор чугунного экономайзера ВТИ (Табл. 17), расчёт тягодутьевых машин и водно-химического режима.',
    features: [
      'Выбор ребристой трубы ВТИ (1500 / 2000 / 2500 / 3000 мм) и числа труб n₁',
      'Проверка запаса до кипения в некипящем экономайзере (≥ 20 °C)',
      'Подбор дутьевых вентиляторов, дымососов и расчёт продувки / ВПУ',
      'Совместно с основным ключом ТГУ открывает полный отчёт и сохранение',
    ],
  },
};

export interface BuiltInKeyDef {
  scope: LicenseScope;
  subject: LicenseSubject;
  code: string;
  hash: string;
  pairId: string;
  ownerName: string;
}

export const BUILT_IN_KEYS: BuiltInKeyDef[] = [
  {
    scope: 'cipher',
    subject: 'teplofiz',
    code: 'CIPHER-DEMO-2026-X1',
    hash: 'a85f04f1a20ae6e8158bcbb4e0e66416025ed594c36f93f13dcd9afcaca8ac64',
    pairId: 'builtin-demo-1',
    ownerName: 'Встроенный демо #1',
  },
  {
    scope: 'basement',
    subject: 'teplofiz',
    code: 'BASEMENT-DEMO-2026-B1',
    hash: '112863d63d6329df7371829b3e7a4124a3bff1150d2262518021a6cc84fe6153',
    pairId: 'builtin-demo-1',
    ownerName: 'Встроенный демо #1',
  },
  {
    scope: 'cipher',
    subject: 'teplofiz',
    code: 'BNTU-CIPHER-PASS-7K',
    hash: '4ca58add106d5624fd35f406a8089ec3270edc670a63e32bb0a5fb8504f9ac0e',
    pairId: 'builtin-bntu-2',
    ownerName: 'Встроенный БНТУ #2',
  },
  {
    scope: 'basement',
    subject: 'teplofiz',
    code: 'BNTU-BASEMENT-PASS-8Z',
    hash: '107183db1be81fc5adf4e5cab5fb8de63d0f6988021eef3a4ef7975ca9a66bd2',
    pairId: 'builtin-bntu-2',
    ownerName: 'Встроенный БНТУ #2',
  },
  {
    scope: 'cipher',
    subject: 'teplofiz',
    code: 'CALC-MASTER-BY-99',
    hash: '78ac77a7893b9085eeffb7aa193ca086c6a73e40a45157d021200ae9353ecea9',
    pairId: 'builtin-master-3',
    ownerName: 'Встроенный #3',
  },
  {
    scope: 'basement',
    subject: 'teplofiz',
    code: 'CELLAR-THERMAL-KEY-3',
    hash: 'b40c1eb7605c5d0a94f2e691c7c51d62f5872c4ec06d1fd99969f140574a22a4',
    pairId: 'builtin-master-3',
    ownerName: 'Встроенный #3',
  },
  {
    scope: 'cipher',
    subject: 'teplofiz',
    code: 'STUDENT-PRO-CIPHER',
    hash: 'f4857b37a8ea8fe02522d8849d99d59a05ed979aa67be2c3759d3e46d33b9364',
    pairId: 'builtin-pro-4',
    ownerName: 'Встроенный PRO #4',
  },
  {
    scope: 'basement',
    subject: 'teplofiz',
    code: 'BASEMENT-PRO-EXP-77',
    hash: '2dde03b66fef166308bf3ab5bc20bfc3ee030ec70454876eb7fe02074cf1e296',
    pairId: 'builtin-pro-4',
    ownerName: 'Встроенный PRO #4',
  },
  {
    scope: 'cipher',
    subject: 'teplofiz',
    code: 'TEST-CIPHER',
    hash: 'a8029bd5f35464b657cd0895c0b6baba8b04dd7da10d7cfd2051832c733a219f',
    pairId: 'builtin-test-5',
    ownerName: 'Тестовый ключ #5',
  },
  {
    scope: 'basement',
    subject: 'teplofiz',
    code: 'TEST-BASEMENT',
    hash: '9b5594d00f34a3f9dd13605dc10c43899e27c52f92d96af74e0d9783732c1e97',
    pairId: 'builtin-test-5',
    ownerName: 'Тестовый ключ #5',
  },
];

const STORAGE_KEYS: Record<LicenseScope, string> = {
  cipher: 'teplofiz_lic_cipher_v1',
  basement: 'teplofiz_lic_basement_v1',
};

const LOCK_STORAGE_KEYS: Record<LicenseScope, string> = {
  cipher: 'teplofiz_lock_cipher_v1',
  basement: 'teplofiz_lock_basement_v1',
};

function getSessionStorageKey(scope: LicenseScope, subject: LicenseSubject = CURRENT_APP_SUBJECT): string {
  if (subject === 'teplofiz') return STORAGE_KEYS[scope];
  return `${subject}_lic_${scope}_v1`;
}

function getLockStorageKey(scope: LicenseScope, subject: LicenseSubject = CURRENT_APP_SUBJECT): string {
  if (subject === 'teplofiz') return LOCK_STORAGE_KEYS[scope];
  return `${subject}_lock_${scope}_v1`;
}

const KEY_SNAPSHOTS_STORAGE_KEY = 'teplofiz_key_snapshots_v1';
const LOCAL_ADMIN_LICENSES_KEY = 'teplofiz_admin_local_licenses_v1';
const LICENSE_CHANGE_EVENT = 'teplofiz_license_changed';
const ADMIN_PANEL_PASSWORD_PLAIN = 'Vl192837465';

export function verifyAdminPanelPassword(input: string): boolean {
  return input === ADMIN_PANEL_PASSWORD_PLAIN;
}

export const VALID_HASHES: Record<LicenseScope, Set<string>> = {
  cipher: new Set(BUILT_IN_KEYS.filter((k) => k.scope === 'cipher').map((k) => k.hash)),
  basement: new Set(BUILT_IN_KEYS.filter((k) => k.scope === 'basement').map((k) => k.hash)),
};

function getSafeStorage(): Storage | null {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function stripUndefinedDeep<T>(value: T): T {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

export function formatBasementPreview(ov?: Partial<CalculationOverrides> | null): string {
  const plan = ov?.basementPlan;
  if (!plan) return 'Типовой план подвала';
  const parts: string[] = [];
  if (typeof plan.floorArea === 'number') parts.push(`Fпол=${plan.floorArea} м²`);
  if (typeof plan.longSide === 'number' && typeof plan.shortSide === 'number') {
    parts.push(`${plan.longSide}×${plan.shortSide} м`);
  } else if (typeof plan.longSide === 'number') {
    parts.push(`L=${plan.longSide} м`);
  }
  if (typeof plan.basementHeight === 'number') parts.push(`H=${plan.basementHeight} м`);
  if (parts.length === 0) return 'Настроенные параметры подвала';
  return parts.join(', ').slice(0, 200);
}

function randomAlphabetGroup(len: number): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(len);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < len; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let res = '';
  for (let i = 0; i < len; i++) {
    res += alphabet[bytes[i] % alphabet.length];
  }
  return res;
}

/**
 * Генерация единого ключа для новой мультипредметной системы (UNI-XXXX-XXXX-XXXX)
 */
export function generateUnifiedLicenseKey(): string {
  return `UNI-${randomAlphabetGroup(4)}-${randomAlphabetGroup(4)}-${randomAlphabetGroup(4)}`;
}

export function generateUnifiedPairId(): string {
  const bytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `uni_${Date.now().toString(36)}_${hex}`;
}

/**
 * Генерация читаемого ключа лицензии (обратная совместимость)
 */
export function generateLicenseKey(
  scope: LicenseScope,
  subject: LicenseSubject = CURRENT_APP_SUBJECT
): string {
  if (subject === 'tgu') {
    return `TGU-${randomAlphabetGroup(4)}-${randomAlphabetGroup(4)}-${randomAlphabetGroup(4)}`;
  }
  if (subject === 'ecology') {
    const scopeTag = scope === 'cipher' ? 'C' : 'B';
    return `ECO-${scopeTag}-${randomAlphabetGroup(4)}-${randomAlphabetGroup(4)}-${randomAlphabetGroup(4)}`;
  }
  const scopePrefix = scope === 'cipher' ? 'C' : 'B';
  return `${scopePrefix}-${randomAlphabetGroup(4)}-${randomAlphabetGroup(4)}-${randomAlphabetGroup(4)}`;
}

export function generatePairId(subject: LicenseSubject = CURRENT_APP_SUBJECT): string {
  const bytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  const subjTag = subject === 'tgu' ? 'tgu' : subject === 'ecology' ? 'eco' : 'tf';
  return `${subjTag}_pair_${Date.now().toString(36)}_${hex}`;
}

export async function hashLicenseKey(rawKey: string): Promise<string> {
  const normalized = rawKey.trim().toUpperCase();
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoder = new TextEncoder();
    const data = encoder.encode(normalized);
    const digestBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(digestBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  let h = 0;
  for (let i = 0; i < normalized.length; i++) {
    h = (Math.imul(31, h) + normalized.charCodeAt(i)) | 0;
  }
  return `fallback_${h}`;
}

// --- Хранилище снимков по хешу ключа ---

function readKeySnapshotsMap(): Record<string, KeySnapshotEntry> {
  const storage = getSafeStorage();
  if (!storage) return {};
  try {
    const raw = storage.getItem(KEY_SNAPSHOTS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeKeySnapshotsMap(map: Record<string, KeySnapshotEntry>): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    storage.setItem(KEY_SNAPSHOTS_STORAGE_KEY, JSON.stringify(map));
  } catch (err) {
    console.error('Ошибка записи хранилища снимков ключей:', err);
  }
}

export function getSavedKeySnapshot<T>(keyHash: string): KeySnapshotEntry<T> | null {
  const map = readKeySnapshotsMap();
  const entry = map[keyHash];
  if (!entry) return null;
  return entry as KeySnapshotEntry<T>;
}

export function saveKeySnapshot<T>(
  keyHash: string,
  scope: LicenseScope,
  snapshot: T | null,
  options?: { locked?: boolean; lockedAt?: string | null; rawCipherPreview?: string }
): void {
  if (!keyHash) return;
  const map = readKeySnapshotsMap();
  const prev = map[keyHash];
  const now = new Date().toISOString();
  map[keyHash] = {
    keyHash,
    scope,
    locked: options?.locked ?? prev?.locked ?? true,
    lockedAt: options?.lockedAt !== undefined ? options.lockedAt : prev?.lockedAt ?? now,
    rawCipherPreview:
      options?.rawCipherPreview !== undefined ? options.rawCipherPreview : prev?.rawCipherPreview,
    snapshot,
    updatedAt: now,
  };
  writeKeySnapshotsMap(map);
}

export function clearSavedKeySnapshot(keyHash: string): void {
  if (!keyHash) return;
  const map = readKeySnapshotsMap();
  if (keyHash in map) {
    delete map[keyHash];
    writeKeySnapshotsMap(map);
  }
}

// --- Локальный реестр админ-лицензий ---

export function readLocalAdminLicenses(): Record<string, ManagedLicenseRecord> {
  const storage = getSafeStorage();
  if (!storage) return {};
  try {
    const raw = storage.getItem(LOCAL_ADMIN_LICENSES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function writeLocalAdminLicenses(map: Record<string, ManagedLicenseRecord>): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    storage.setItem(LOCAL_ADMIN_LICENSES_KEY, JSON.stringify(map));
  } catch (err) {
    console.error('Ошибка записи локального реестра лицензий:', err);
  }
}

function resolvePrimarySubjectFromRecord(
  enabledCalculations: EnabledCalculationsMap,
  masterApps: AppId[],
  fallbackSubject?: LicenseSubject | null,
  keyCode?: string | null,
  pairId?: string | null
): LicenseSubject {
  if (fallbackSubject && isValidLicenseSubject(fallbackSubject)) {
    return fallbackSubject;
  }
  const byCode = inferSubjectFromKeyCode(keyCode);
  if (byCode) return byCode;
  const byPair = inferSubjectFromPairId(pairId);
  if (byPair) return byPair;
  if (enabledCalculations.tgu_1 || masterApps.includes('tgu')) return 'tgu';
  if (
    enabledCalculations.ecology_1 ||
    enabledCalculations.ecology_2 ||
    masterApps.includes('ecology')
  ) {
    return 'ecology';
  }
  return 'teplofiz';
}

export function getAllLocalManagedLicenses(): ManagedLicenseRecord[] {
  const localMap = readLocalAdminLicenses();
  const snapshotsMap = readKeySnapshotsMap();
  const masterMapByApp = getLocalMasterKeyMapByApp();
  const merged = new Map<string, ManagedLicenseRecord>();

  for (const b of BUILT_IN_KEYS) {
    const snap = snapshotsMap[b.hash];
    const bAppId = subjectToAppId(b.subject);
    const masterApps: AppId[] = [];
    for (const appId of APP_LIST) {
      if (masterMapByApp[appId].includes(b.hash)) {
        masterApps.push(appId);
      }
    }
    const enabledCalculations = inferEnabledCalculationsFromLegacy({
      subject: b.subject,
      scope: b.scope,
      keyCode: b.code,
      pairId: b.pairId,
    });
    merged.set(b.hash, {
      keyHash: b.hash,
      keyCode: b.code,
      ownerName: b.ownerName,
      telegram: '',
      phone: '',
      scope: b.scope,
      subject: b.subject,
      pairId: b.pairId,
      active: true,
      activated: Boolean(snap),
      activatedAt: snap?.lockedAt ?? null,
      locked: Boolean(snap?.locked),
      lockedAt: snap?.lockedAt ?? null,
      rawCipherPreview: snap?.rawCipherPreview,
      cipherSnapshot:
        b.scope === 'cipher' ? ((snap?.snapshot as DecodedCipher | null) ?? null) : null,
      basementOverrides:
        b.scope === 'basement'
          ? ((snap?.snapshot as Partial<CalculationOverrides> | null) ?? null)
          : null,
      isBuiltIn: true,
      archived: false,
      isMaster: masterApps.includes(bAppId) || masterApps.length > 0,
      masterApps,
      enabledCalculations,
      allowedModules: enabledCalculationsToAllowedModules(enabledCalculations),
      adminRevision: 0,
      source: 'local',
    });
  }

  for (const rec of Object.values(localMap)) {
    const snap = snapshotsMap[rec.keyHash];
    const legacySubject = isValidLicenseSubject(rec.subject)
      ? rec.subject
      : inferSubjectFromKeyCode(rec.keyCode) ?? inferSubjectFromPairId(rec.pairId);
    const enabledCalculations = normalizeEnabledCalculations(
      rec.enabledCalculations,
      {
        subject: legacySubject,
        scope: rec.scope,
        keyCode: rec.keyCode,
        pairId: rec.pairId,
      },
      rec.allowedModules
    );

    const masterAppsFromMap = APP_LIST.filter((appId) =>
      masterMapByApp[appId].includes(rec.keyHash)
    );
    const masterApps = normalizeMasterApps(
      rec.masterApps && rec.masterApps.length > 0 ? rec.masterApps : masterAppsFromMap,
      rec.isMaster,
      legacySubject
    );

    const subject = resolvePrimarySubjectFromRecord(
      enabledCalculations,
      masterApps,
      legacySubject,
      rec.keyCode,
      rec.pairId
    );

    merged.set(rec.keyHash, {
      ...rec,
      telegram: rec.telegram ?? '',
      phone: rec.phone ?? '',
      subject,
      archived: Boolean(rec.archived),
      masterApps,
      isMaster: masterApps.length > 0,
      enabledCalculations,
      allowedModules: normalizeAllowedModules(rec.allowedModules, enabledCalculations),
      locked: rec.locked || Boolean(snap?.locked && rec.adminRevision === 0),
      cipherSnapshot:
        rec.scope === 'cipher'
          ? rec.cipherSnapshot ?? ((snap?.snapshot as DecodedCipher | null) ?? null)
          : null,
      basementOverrides:
        rec.scope === 'basement'
          ? rec.basementOverrides ??
            ((snap?.snapshot as Partial<CalculationOverrides> | null) ?? null)
          : null,
      rawCipherPreview: rec.rawCipherPreview ?? snap?.rawCipherPreview,
      source: 'local',
    });
  }

  return Array.from(merged.values());
}

export interface CreateUnifiedLicenseParams {
  ownerName: string;
  telegram?: string;
  phone?: string;
  notes?: string;
  enabledCalculations: EnabledCalculationsMap;
  allowedModules?: AllowedModulesMap;
  masterApps?: AppId[];
}

/**
 * Создание ОДНОГО единого ключа с выбранными расчётами (1..5 из thermophysics_1..tgu_1) в локальном реестре.
 */
export async function createUnifiedLicenseLocal(
  params: CreateUnifiedLicenseParams
): Promise<ManagedLicenseRecord> {
  const cleanName = params.ownerName.trim().slice(0, 120) || 'Без имени';
  const cleanNotes = (params.notes || '').trim().slice(0, 300);
  const contactsCheck = validateLicenseContacts({
    telegram: params.telegram,
    phone: params.phone,
  });
  if (!contactsCheck.ok) {
    throw new Error(contactsCheck.error || 'Некорректный формат контактов.');
  }

  const enabledCalculations = normalizeEnabledCalculations(
    params.enabledCalculations,
    undefined,
    params.allowedModules
  );
  const allowedModules = enabledCalculationsToAllowedModules(enabledCalculations);
  const masterApps = normalizeMasterApps(params.masterApps);
  const keyCode = generateUnifiedLicenseKey();
  const keyHash = await hashLicenseKey(keyCode);
  const pairId = generateUnifiedPairId();
  const now = new Date().toISOString();
  const subject = resolvePrimarySubjectFromRecord(enabledCalculations, masterApps, null, keyCode, pairId);

  const rec: ManagedLicenseRecord = {
    keyHash,
    keyCode,
    ownerName: cleanName,
    telegram: contactsCheck.telegram,
    phone: contactsCheck.phone,
    scope: 'cipher',
    subject,
    pairId,
    active: true,
    activated: false,
    activatedAt: null,
    locked: false,
    lockedAt: null,
    rawCipherPreview: '',
    cipherSnapshot: null,
    basementOverrides: null,
    notes: cleanNotes,
    isBuiltIn: false,
    archived: false,
    isMaster: masterApps.length > 0,
    masterApps,
    enabledCalculations,
    allowedModules,
    adminRevision: 0,
    createdAt: now,
    updatedAt: now,
    source: 'local',
  };

  const map = readLocalAdminLicenses();
  map[keyHash] = rec;
  writeLocalAdminLicenses(map);

  if (masterApps.length > 0) {
    const byApp = getLocalMasterKeyMapByApp();
    for (const appId of masterApps) {
      if (!byApp[appId].includes(keyHash) && byApp[appId].length < MAX_MASTER_KEYS_PER_APP) {
        byApp[appId] = [...byApp[appId], keyHash];
      }
    }
    writeLocalMasterKeyMapByApp(byApp);
  }

  dispatchLicenseChangeEvent();
  return rec;
}

export async function createLocalLicensePair(
  ownerName: string,
  notes = '',
  subject: LicenseSubject = CURRENT_APP_SUBJECT
): Promise<{ cipher: ManagedLicenseRecord; basement?: ManagedLicenseRecord }> {
  const cleanName = ownerName.trim().slice(0, 120) || 'Без имени';
  const cleanNotes = notes.trim().slice(0, 300);
  const validSubject: LicenseSubject = isValidLicenseSubject(subject)
    ? subject
    : CURRENT_APP_SUBJECT;
  const pairId = generatePairId(validSubject);
  const now = new Date().toISOString();

  const cipherCode = generateLicenseKey('cipher', validSubject);
  const cipherHash = await hashLicenseKey(cipherCode);
  const cipherEnabled = inferEnabledCalculationsFromLegacy({
    subject: validSubject,
    scope: 'cipher',
    keyCode: cipherCode,
    pairId,
  });

  const cipherRec: ManagedLicenseRecord = {
    keyHash: cipherHash,
    keyCode: cipherCode,
    ownerName: cleanName,
    telegram: '',
    phone: '',
    scope: 'cipher',
    subject: validSubject,
    pairId,
    active: true,
    activated: false,
    activatedAt: null,
    locked: false,
    lockedAt: null,
    rawCipherPreview: '',
    cipherSnapshot: null,
    notes: cleanNotes,
    isBuiltIn: false,
    isMaster: false,
    masterApps: [],
    enabledCalculations: cipherEnabled,
    allowedModules: enabledCalculationsToAllowedModules(cipherEnabled),
    adminRevision: 0,
    createdAt: now,
    updatedAt: now,
    source: 'local',
  };

  const map = readLocalAdminLicenses();
  map[cipherHash] = cipherRec;

  if (isSingleKeySubject(validSubject)) {
    writeLocalAdminLicenses(map);
    dispatchLicenseChangeEvent();
    return { cipher: cipherRec };
  }

  const basementCode = generateLicenseKey('basement', validSubject);
  const basementHash = await hashLicenseKey(basementCode);
  const basementEnabled = inferEnabledCalculationsFromLegacy({
    subject: validSubject,
    scope: 'basement',
    keyCode: basementCode,
    pairId,
  });

  const basementRec: ManagedLicenseRecord = {
    keyHash: basementHash,
    keyCode: basementCode,
    ownerName: cleanName,
    telegram: '',
    phone: '',
    scope: 'basement',
    subject: validSubject,
    pairId,
    active: true,
    activated: false,
    activatedAt: null,
    locked: false,
    lockedAt: null,
    rawCipherPreview: '',
    basementOverrides: null,
    notes: cleanNotes,
    isBuiltIn: false,
    isMaster: false,
    masterApps: [],
    enabledCalculations: basementEnabled,
    allowedModules: enabledCalculationsToAllowedModules(basementEnabled),
    adminRevision: 0,
    createdAt: now,
    updatedAt: now,
    source: 'local',
  };

  map[basementHash] = basementRec;
  writeLocalAdminLicenses(map);
  dispatchLicenseChangeEvent();
  return { cipher: cipherRec, basement: basementRec };
}

function syncActiveBrowserSessionsForRecord(record: ManagedLicenseRecord, now: string): void {
  const storage = getSafeStorage();
  for (const appId of APP_LIST) {
    const subj = appIdToLegacySubject(appId);
    const hasAccess =
      record.active &&
      hasAnyAccessForApp(
        record.enabledCalculations,
        record.masterApps,
        appId,
        record.isMaster,
        record.subject
      );
    const isMasterHere =
      record.active &&
      isMasterForApp(record.masterApps, appId, record.isMaster, record.subject);

    for (const scope of ['cipher', 'basement'] as const) {
      const ses = getActiveLicenseSession(scope, subj);
      if (!ses || ses.keyHash !== record.keyHash) continue;

      if (!hasAccess) {
        clearLicense(scope, subj);
        continue;
      }

      if (storage) {
        storage.setItem(
          getSessionStorageKey(scope, subj),
          JSON.stringify({
            ...ses,
            subject: subj,
            appId,
            isMaster: isMasterHere,
            masterApps: record.masterApps,
            enabledCalculations: record.enabledCalculations,
            allowedModules:
              record.allowedModules ??
              enabledCalculationsToAllowedModules(record.enabledCalculations),
            adminRevision: record.adminRevision,
          })
        );
      }

      const snap = scope === 'cipher' ? record.cipherSnapshot : record.basementOverrides;
      if (isMasterHere) {
        clearCalculationLock('cipher', subj);
        clearCalculationLock('basement', subj);
      } else if (record.locked && snap) {
        saveKeySnapshot(record.keyHash, scope, snap, {
          locked: true,
          lockedAt: record.lockedAt ?? now,
          rawCipherPreview: record.rawCipherPreview,
        });
        writeActiveLockStorage(scope, snap, record.lockedAt ?? now, subj);
      } else if (!record.locked) {
        clearSavedKeySnapshot(record.keyHash);
        clearCalculationLock(scope, subj);
      }
    }
  }
}

export function upsertLocalAdminLicense(record: ManagedLicenseRecord): void {
  const map = readLocalAdminLicenses();
  const now = new Date().toISOString();
  const legacySubj = isValidLicenseSubject(record.subject)
    ? record.subject
    : inferSubjectFromKeyCode(record.keyCode) ?? inferSubjectFromPairId(record.pairId);
  const enabledCalculations = normalizeEnabledCalculations(
    record.enabledCalculations,
    {
      subject: legacySubj,
      scope: record.scope,
      keyCode: record.keyCode,
      pairId: record.pairId,
    },
    record.allowedModules
  );
  const allowedModules = enabledCalculationsToAllowedModules(enabledCalculations);
  const masterApps = normalizeMasterApps(record.masterApps, record.isMaster, legacySubj);
  const subject = resolvePrimarySubjectFromRecord(
    enabledCalculations,
    masterApps,
    legacySubj,
    record.keyCode,
    record.pairId
  );

  const normalizedRecord: ManagedLicenseRecord = {
    ...record,
    telegram: record.telegram ?? '',
    phone: record.phone ?? '',
    subject,
    archived: Boolean(record.archived),
    masterApps,
    isMaster: masterApps.length > 0,
    enabledCalculations,
    allowedModules,
    updatedAt: now,
    source: 'local',
  };

  map[record.keyHash] = normalizedRecord;
  writeLocalAdminLicenses(map);

  // Синхронизируем списки мастер-ключей для всех 3 приложений
  const byApp = getLocalMasterKeyMapByApp();
  for (const appId of APP_LIST) {
    const wantsMaster = masterApps.includes(appId);
    const hasIt = byApp[appId].includes(record.keyHash);
    if (wantsMaster && !hasIt) {
      byApp[appId] = [...byApp[appId], record.keyHash].slice(0, MAX_MASTER_KEYS_PER_APP);
    } else if (!wantsMaster && hasIt) {
      byApp[appId] = byApp[appId].filter((h) => h !== record.keyHash);
    }
  }
  writeLocalMasterKeyMapByApp(byApp);

  syncActiveBrowserSessionsForRecord(normalizedRecord, now);
  dispatchLicenseChangeEvent();
}

/**
 * Установка мастер-ключей (до 3) для конкретного приложения ('thermophysics' | 'ecology' | 'tgu') в локальном реестре.
 * НЕ затрагивает мастер-статус других приложений!
 */
export function setLocalMasterKeysForApp(appId: AppId, targetKeyHashes: string[]): string[] {
  const storage = getSafeStorage();
  const map = readLocalAdminLicenses();
  const all = getAllLocalManagedLicenses();
  const now = new Date().toISOString();

  const allHashSet = new Set(all.map((r) => r.keyHash));
  const nextHashes = Array.from(
    new Set(targetKeyHashes.filter((h) => allHashSet.has(h)))
  ).slice(0, MAX_MASTER_KEYS_PER_APP);
  const nextSet = new Set(nextHashes);

  for (const rec of all) {
    const currentMasterApps = normalizeMasterApps(rec.masterApps, rec.isMaster, rec.subject);
    const shouldHaveApp = nextSet.has(rec.keyHash);
    const currentlyHasApp = currentMasterApps.includes(appId);
    if (shouldHaveApp !== currentlyHasApp || map[rec.keyHash]) {
      const nextMasterApps = shouldHaveApp
        ? Array.from(new Set([...currentMasterApps, appId]))
        : currentMasterApps.filter((a) => a !== appId);

      if (shouldHaveApp || map[rec.keyHash]) {
        map[rec.keyHash] = {
          ...(map[rec.keyHash] ?? rec),
          masterApps: nextMasterApps,
          isMaster: nextMasterApps.length > 0,
          updatedAt: now,
          source: 'local',
        };
      }
    }
  }

  writeLocalAdminLicenses(map);

  const byApp = getLocalMasterKeyMapByApp();
  byApp[appId] = nextHashes;
  writeLocalMasterKeyMapByApp(byApp);

  if (storage) {
    const subj = appIdToLegacySubject(appId);
    if (appId === CURRENT_APP_ID && nextHashes.length === 0) {
      storage.removeItem(MASTER_PAIR_STORAGE_KEY);
    }
    for (const scope of ['cipher', 'basement'] as const) {
      const ses = getActiveLicenseSession(scope, subj);
      if (ses && !ses.isCloud) {
        const rec = map[ses.keyHash];
        const nextMasterApps = rec
          ? normalizeMasterApps(rec.masterApps, rec.isMaster, rec.subject)
          : nextSet.has(ses.keyHash)
          ? [appId]
          : [];
        const nextMaster = Boolean((rec ? rec.active !== false : true) && nextMasterApps.includes(appId));
        storage.setItem(
          getSessionStorageKey(scope, subj),
          JSON.stringify({
            ...ses,
            subject: subj,
            appId,
            isMaster: nextMaster,
            masterApps: nextMasterApps,
            allowedModules: rec?.allowedModules ?? ses.allowedModules,
          })
        );
        if (nextMaster) {
          clearCalculationLock('cipher', subj);
          clearCalculationLock('basement', subj);
        }
      }
    }
  }

  dispatchLicenseChangeEvent();
  return nextHashes;
}

export function toggleLocalMasterKeyForApp(
  keyHash: string,
  appId: AppId,
  makeMaster: boolean
): { ok: boolean; message?: string } {
  const all = getAllLocalManagedLicenses();
  const target = all.find((r) => r.keyHash === keyHash);
  if (!target) {
    return { ok: false, message: 'Ключ не найден в реестре.' };
  }
  const currentForApp = all
    .filter((r) => isMasterForApp(r.masterApps, appId, r.isMaster, r.subject))
    .map((r) => r.keyHash);

  if (makeMaster) {
    if (currentForApp.includes(keyHash)) {
      return { ok: true };
    }
    if (currentForApp.length >= MAX_MASTER_KEYS_PER_APP) {
      return {
        ok: false,
        message: `Для приложения «${APP_DEFINITIONS[appId].label}» уже выбрано максимум ${MAX_MASTER_KEYS_PER_APP} мастер-лицензии. Сначала снимите одну из них.`,
      };
    }
    setLocalMasterKeysForApp(appId, [...currentForApp, keyHash]);
    return { ok: true };
  }

  setLocalMasterKeysForApp(
    appId,
    currentForApp.filter((h) => h !== keyHash)
  );
  return { ok: true };
}

/** Обратная совместимость: установка мастер-ключей по предмету */
export function setLocalMasterKeysForSubject(
  subject: LicenseSubject,
  targetKeyHashes: string[]
): string[] {
  return setLocalMasterKeysForApp(subjectToAppId(subject), targetKeyHashes);
}

/** Обратная совместимость: переключение мастер-ключа для предмета записи */
export function toggleLocalMasterKey(
  keyHash: string,
  makeMaster: boolean
): { ok: boolean; message?: string } {
  const all = getAllLocalManagedLicenses();
  const target = all.find((r) => r.keyHash === keyHash);
  if (!target) {
    return { ok: false, message: 'Ключ не найден в реестре.' };
  }
  return toggleLocalMasterKeyForApp(keyHash, subjectToAppId(target.subject), makeMaster);
}

export function setLocalMasterPair(
  pairId: string | null,
  subject: LicenseSubject = CURRENT_APP_SUBJECT
): void {
  const storage = getSafeStorage();
  const appId = subjectToAppId(subject);
  if (!pairId) {
    setLocalMasterKeysForApp(appId, []);
    if (storage && subject === CURRENT_APP_SUBJECT) {
      storage.removeItem(MASTER_PAIR_STORAGE_KEY);
    }
    return;
  }
  const all = getAllLocalManagedLicenses();
  const pairHashes = all
    .filter((r) => r.pairId === pairId && (r.subject === subject || hasAnyAccessForApp(r.enabledCalculations, r.masterApps, appId)))
    .map((r) => r.keyHash)
    .slice(0, MAX_MASTER_KEYS_PER_APP);
  if (storage && subject === CURRENT_APP_SUBJECT) {
    storage.setItem(MASTER_PAIR_STORAGE_KEY, pairId);
  }
  setLocalMasterKeysForApp(appId, pairHashes);
}

export function setLocalPairArchived(records: ManagedLicenseRecord[], archived: boolean): void {
  if (records.length === 0) return;
  const map = readLocalAdminLicenses();
  const now = new Date().toISOString();

  for (const rec of records) {
    const existing = map[rec.keyHash] ?? rec;
    map[rec.keyHash] = {
      ...existing,
      archived,
      updatedAt: now,
      source: 'local',
    };
  }

  writeLocalAdminLicenses(map);
  dispatchLicenseChangeEvent();
}

export function deleteLocalAdminLicense(keyHash: string): void {
  const map = readLocalAdminLicenses();
  const existing = map[keyHash];
  if (existing) {
    const deletedPairId = existing.pairId;
    delete map[keyHash];
    writeLocalAdminLicenses(map);

    const byApp = getLocalMasterKeyMapByApp();
    let changedMaster = false;
    for (const appId of APP_LIST) {
      if (byApp[appId].includes(keyHash)) {
        byApp[appId] = byApp[appId].filter((h) => h !== keyHash);
        changedMaster = true;
      }
    }
    if (changedMaster) writeLocalMasterKeyMapByApp(byApp);

    for (const appId of APP_LIST) {
      const subj = appIdToLegacySubject(appId);
      for (const scope of ['cipher', 'basement'] as const) {
        const ses = getActiveLicenseSession(scope, subj);
        if (ses && ses.keyHash === keyHash) {
          clearLicense(scope, subj);
        }
      }
    }

    const masterPairId = getMasterPairId();
    if (
      masterPairId &&
      masterPairId === deletedPairId &&
      !Object.values(map).some((r) => r.pairId === deletedPairId) &&
      !BUILT_IN_KEYS.some((b) => b.pairId === deletedPairId)
    ) {
      const storage = getSafeStorage();
      storage?.removeItem(MASTER_PAIR_STORAGE_KEY);
    }
  }
  clearSavedKeySnapshot(keyHash);
  dispatchLicenseChangeEvent();
}

// --- Активная сессия лицензии ---

export function getActiveLicenseSession(
  scope: LicenseScope,
  subject: LicenseSubject = CURRENT_APP_SUBJECT
): ActiveLicenseSession | null {
  const storage = getSafeStorage();
  if (!storage) return null;
  try {
    const item = storage.getItem(getSessionStorageKey(scope, subject));
    if (!item) return null;
    const parsed = JSON.parse(item) as ActiveLicenseSession;
    if (parsed && parsed.active === true && typeof parsed.keyHash === 'string') {
      const parsedSubject = parsed.subject ?? 'teplofiz';
      if (parsedSubject !== subject) {
        return null;
      }
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function getActiveKeyHash(
  scope: LicenseScope,
  subject: LicenseSubject = CURRENT_APP_SUBJECT
): string | null {
  return getActiveLicenseSession(scope, subject)?.keyHash ?? null;
}

export function getAnyActiveSessionForSubject(
  subject: LicenseSubject = CURRENT_APP_SUBJECT
): ActiveLicenseSession | null {
  return getActiveLicenseSession('cipher', subject) ?? getActiveLicenseSession('basement', subject);
}

export function saveActiveLicenseSession(
  scope: LicenseScope,
  keyHash: string,
  extra?: {
    isCloud?: boolean;
    adminRevision?: number;
    isMaster?: boolean;
    masterApps?: AppId[];
    enabledCalculations?: EnabledCalculationsMap;
    allowedModules?: AllowedModulesMap;
    subject?: LicenseSubject;
    appId?: AppId;
  }
): void {
  const storage = getSafeStorage();
  if (!storage) return;
  const targetSubject = extra?.subject ?? CURRENT_APP_SUBJECT;
  const targetAppId = extra?.appId ?? subjectToAppId(targetSubject);
  const prev = getActiveLicenseSession(scope, targetSubject);
  const resolvedAllowedModules =
    extra?.allowedModules ??
    (extra?.enabledCalculations
      ? enabledCalculationsToAllowedModules(extra.enabledCalculations)
      : undefined);
  const record: ActiveLicenseSession = {
    active: true,
    keyHash,
    scope,
    subject: targetSubject,
    appId: targetAppId,
    activatedAt: prev && prev.keyHash === keyHash ? prev.activatedAt : new Date().toISOString(),
    isCloud: extra?.isCloud ?? false,
    adminRevision: extra?.adminRevision ?? 0,
    isMaster: extra?.isMaster ?? false,
    masterApps: extra?.masterApps ?? (extra?.isMaster ? [targetAppId] : []),
    enabledCalculations: extra?.enabledCalculations,
    allowedModules: resolvedAllowedModules,
  };
  storage.setItem(getSessionStorageKey(scope, targetSubject), JSON.stringify(record));
  dispatchLicenseChangeEvent();
}

function getRecordSubject(
  localRec: ManagedLicenseRecord | undefined,
  builtIn: BuiltInKeyDef | undefined,
  session?: ActiveLicenseSession | null
): LicenseSubject {
  if (localRec) {
    if (isValidLicenseSubject(localRec.subject)) return localRec.subject;
    const inferred =
      inferSubjectFromKeyCode(localRec.keyCode) ?? inferSubjectFromPairId(localRec.pairId);
    if (inferred) return inferred;
  }
  if (builtIn) return builtIn.subject;
  if (session?.subject && isValidLicenseSubject(session.subject)) return session.subject;
  return 'teplofiz';
}

function isSessionMaster(
  session: ActiveLicenseSession | null,
  localMap: Record<string, ManagedLicenseRecord>,
  masterHashes: string[],
  expectedSubject: LicenseSubject = CURRENT_APP_SUBJECT
): boolean {
  if (!session) return false;
  if ((session.subject ?? 'teplofiz') !== expectedSubject) {
    return false;
  }
  const expectedAppId = subjectToAppId(expectedSubject);
  const localRec = localMap[session.keyHash];
  const builtIn = BUILT_IN_KEYS.find((b) => b.hash === session.keyHash);

  if (localRec && localRec.active === false) {
    return false;
  }
  if (localRec) {
    if (isMasterForApp(localRec.masterApps, expectedAppId, localRec.isMaster, localRec.subject)) {
      return true;
    }
  }
  if (
    session.masterApps &&
    Array.isArray(session.masterApps) &&
    session.masterApps.includes(expectedAppId)
  ) {
    return true;
  }
  if (session.isMaster === true) {
    // Для старых сессий без masterApps проверяем совпадение предмета
    if (localRec && !localRec.keyCode.startsWith('UNI-')) {
      return getRecordSubject(localRec, builtIn, session) === expectedSubject;
    }
    if (builtIn) {
      return builtIn.subject === expectedSubject;
    }
    return true;
  }
  if (!session.isCloud && masterHashes.includes(session.keyHash)) {
    if (localRec) {
      return isMasterForApp(localRec.masterApps, expectedAppId, localRec.isMaster, localRec.subject);
    }
    return Boolean(builtIn);
  }
  return false;
}

export function isMasterLicenseActive(subject: LicenseSubject = CURRENT_APP_SUBJECT): boolean {
  const localMap = readLocalAdminLicenses();
  const masterHashes = getLocalMasterKeyHashes(subject);
  return (
    isSessionMaster(getActiveLicenseSession('cipher', subject), localMap, masterHashes, subject) ||
    isSessionMaster(getActiveLicenseSession('basement', subject), localMap, masterHashes, subject)
  );
}

export function isMasterLicenseActiveForApp(appId: AppId = CURRENT_APP_ID): boolean {
  return isMasterLicenseActive(appIdToLegacySubject(appId));
}

function getEffectiveSessionCalculations(
  session: ActiveLicenseSession,
  localRec: ManagedLicenseRecord | undefined,
  builtIn: BuiltInKeyDef | undefined
): EnabledCalculationsMap {
  if (localRec) {
    return normalizeEnabledCalculations(
      localRec.enabledCalculations,
      {
        subject: localRec.subject,
        scope: localRec.scope,
        keyCode: localRec.keyCode,
        pairId: localRec.pairId,
      },
      localRec.allowedModules
    );
  }
  if (session.enabledCalculations || session.allowedModules) {
    return normalizeEnabledCalculations(
      session.enabledCalculations,
      undefined,
      session.allowedModules
    );
  }
  return inferEnabledCalculationsFromLegacy({
    subject: builtIn?.subject ?? session.subject ?? 'teplofiz',
    scope: builtIn?.scope ?? session.scope,
    keyCode: builtIn?.code,
    pairId: builtIn?.pairId,
  });
}

function isCalculationAllowedBySession(
  session: ActiveLicenseSession | null,
  localMap: Record<string, ManagedLicenseRecord>,
  subject: LicenseSubject,
  calcKey: CalculationKey
): boolean {
  if (!session) return false;
  if ((session.subject ?? 'teplofiz') !== subject) return false;
  const localRec = localMap[session.keyHash];
  const builtIn = BUILT_IN_KEYS.find((b) => b.hash === session.keyHash);

  if (localRec && localRec.active === false) {
    return false;
  }

  const masterHashes = getLocalMasterKeyHashes(subject);
  if (isSessionMaster(session, localMap, masterHashes, subject)) {
    return true;
  }

  // Для локальной сессии или встроенного ключа проверяем права
  if (localRec || session.enabledCalculations || session.allowedModules || builtIn) {
    const calcs = getEffectiveSessionCalculations(session, localRec, builtIn);
    if (calcs[calcKey] === true) {
      return true;
    }
    // Если в сессии есть enabledCalculations или allowedModules, явно контролируем флаг
    if (
      localRec?.enabledCalculations ||
      localRec?.allowedModules ||
      session.enabledCalculations ||
      session.allowedModules
    ) {
      return false;
    }
  }

  if (getRecordSubject(localRec, builtIn, session) !== subject) {
    return false;
  }
  return session.scope === CALCULATION_DEFINITIONS[calcKey].legacyScope;
}

/**
 * Проверка доступа к конкретному из 5 расчётов (thermophysics_1, thermophysics_2, ecology_1, ecology_2, tgu_1).
 */
export function isCalculationEnabled(calcKey: CalculationKey): boolean {
  const def = CALCULATION_DEFINITIONS[calcKey];
  const subject = appIdToLegacySubject(def.appId);
  if (isMasterLicenseActive(subject)) return true;

  const localMap = readLocalAdminLicenses();
  const cipherSes = getActiveLicenseSession('cipher', subject);
  const basementSes = getActiveLicenseSession('basement', subject);

  return (
    isCalculationAllowedBySession(cipherSes, localMap, subject, calcKey) ||
    isCalculationAllowedBySession(basementSes, localMap, subject, calcKey)
  );
}

export function isModuleAllowed(moduleId: ModuleId): boolean {
  return isCalculationEnabled(MODULE_TO_CALCULATION_KEY[moduleId]);
}

export function isLicenseActive(
  scope: LicenseScope,
  subject: LicenseSubject = CURRENT_APP_SUBJECT
): boolean {
  if (isMasterLicenseActive(subject)) {
    return true;
  }
  const appId = subjectToAppId(subject);
  const calcKey = mapScopeToCalculationKey(appId, scope);
  return isCalculationEnabled(calcKey);
}

export function isWordExportLicensed(
  status?: LicenseStatus,
  subject: LicenseSubject = CURRENT_APP_SUBJECT
): boolean {
  if (!status && isMasterLicenseActive(subject)) return true;
  const s = status ?? getLicenseStatus(subject);
  if (isSingleKeySubject(subject)) {
    return Boolean(s.cipher || s.basement);
  }
  return Boolean(s.cipher && s.basement);
}

export function getLicenseStatus(subject: LicenseSubject = CURRENT_APP_SUBJECT): LicenseStatus {
  if (isMasterLicenseActive(subject)) {
    return { cipher: true, basement: true };
  }
  if (isSingleKeySubject(subject)) {
    const unlocked = isLicenseActive('cipher', subject);
    return { cipher: unlocked, basement: unlocked };
  }
  return {
    cipher: isLicenseActive('cipher', subject),
    basement: isLicenseActive('basement', subject),
  };
}

function writeActiveLockStorage<T>(
  scope: LicenseScope,
  snapshot: T,
  lockedAt?: string,
  subject: LicenseSubject = CURRENT_APP_SUBJECT
): void {
  const storage = getSafeStorage();
  if (!storage) return;
  const record = {
    locked: true,
    scope,
    subject,
    lockedAt: lockedAt || new Date().toISOString(),
    snapshot,
  };
  storage.setItem(getLockStorageKey(scope, subject), JSON.stringify(record));
}

/**
 * Единая активация ключа в конкретном приложении (работает с UNI-... и со старыми ключами).
 */
export async function activateUnifiedLicense(
  rawKey: string,
  appId: AppId = CURRENT_APP_ID,
  scope: LicenseScope = 'cipher'
): Promise<ActivationResult> {
  return activateLicense(scope, rawKey, appIdToLegacySubject(appId));
}

export async function activateLicense(
  scope: LicenseScope,
  rawKey: string,
  expectedSubject: LicenseSubject = CURRENT_APP_SUBJECT
): Promise<ActivationResult> {
  const trimmed = rawKey.trim();
  if (!trimmed) {
    return { success: false, message: 'Пожалуйста, введите ключ активации.' };
  }

  const expectedAppId = subjectToAppId(expectedSubject);
  const inferredPrefixSubject = inferSubjectFromKeyCode(trimmed);
  const computedHash = await hashLicenseKey(trimmed);
  const localMap = readLocalAdminLicenses();
  const localRec = localMap[computedHash];
  const builtInRec = BUILT_IN_KEYS.find((b) => b.hash === computedHash);

  // Старый префикс (E..., C..., B..., TGU-...) блокирует чужие приложения, если ключ не имеет явных мультипредметных прав
  if (
    !localRec?.enabledCalculations &&
    !localRec?.allowedModules &&
    inferredPrefixSubject &&
    inferredPrefixSubject !== expectedSubject
  ) {
    return {
      success: false,
      wrongSubject: true,
      subject: inferredPrefixSubject,
      appId: subjectToAppId(inferredPrefixSubject),
      message: formatWrongSubjectMessage(inferredPrefixSubject, expectedSubject),
    };
  }

  if (!localRec && !builtInRec) {
    return {
      success: false,
      message: isSingleKeySubject(expectedSubject)
        ? `Неверный ключ для «${SUBJECTS_INFO[expectedSubject].label}». Проверьте правильность ввода символов.`
        : `Неверный ключ для «${SUBJECTS_INFO[expectedSubject].label}». Проверьте правильность ввода символов.`,
    };
  }

  if (localRec && !localRec.active) {
    return {
      success: false,
      disabled: true,
      message: 'Эта лицензия отключена администратором. Обратитесь к администратору.',
    };
  }

  const enabledCalculations = localRec
    ? normalizeEnabledCalculations(
        localRec.enabledCalculations,
        {
          subject: localRec.subject,
          scope: localRec.scope,
          keyCode: localRec.keyCode,
          pairId: localRec.pairId,
        },
        localRec.allowedModules
      )
    : inferEnabledCalculationsFromLegacy({
        subject: builtInRec!.subject,
        scope: builtInRec!.scope,
        keyCode: builtInRec!.code,
        pairId: builtInRec!.pairId,
      });
  const allowedModules = normalizeAllowedModules(localRec?.allowedModules, enabledCalculations);

  const masterHashesForApp = getLocalMasterKeyHashes(expectedSubject);
  const masterApps = localRec
    ? normalizeMasterApps(localRec.masterApps, localRec.isMaster, localRec.subject)
    : masterHashesForApp.includes(computedHash)
    ? [expectedAppId]
    : [];

  const isKeyMaster = masterApps.includes(expectedAppId);
  const hasAppAccess =
    isKeyMaster ||
    hasAnyAccessForApp(enabledCalculations, masterApps, expectedAppId, isKeyMaster, localRec?.subject);

  if (!hasAppAccess) {
    const resolvedSubj = localRec
      ? resolvePrimarySubjectFromRecord(enabledCalculations, masterApps, localRec.subject, localRec.keyCode, localRec.pairId)
      : builtInRec!.subject;
    const summary = formatCalculationsSummary(enabledCalculations);
    return {
      success: false,
      wrongSubject: true,
      missingCalculationAccess: true,
      subject: resolvedSubj,
      appId: subjectToAppId(resolvedSubj),
      message: `В этом ключе нет прав доступа к приложению «${APP_DEFINITIONS[expectedAppId].label}» (открыто: ${summary}).`,
    };
  }

  const singleKeyMode = isSingleKeySubject(expectedSubject);
  const targetCalcKey = mapScopeToCalculationKey(expectedAppId, scope);
  if (!isKeyMaster && !singleKeyMode && !enabledCalculations[targetCalcKey]) {
    // Если пользователь ввёл единый ключ на вкладке «Подвал», где открыт только «Шифр» (или наоборот), сообщаем понятно
    return {
      success: false,
      missingCalculationAccess: true,
      message: `В данном ключе отключён доступ к расчёту «${CALCULATION_DEFINITIONS[targetCalcKey].label}».`,
    };
  }

  // Если ключ содержит права сразу на 2 расчёта текущего приложения (или единый UNI-ключ) — сохраняем сессию на все открытые области!
  const targetScopes: LicenseScope[] = singleKeyMode
    ? ['cipher']
    : APP_DEFINITIONS[expectedAppId].calculationKeys
        .filter((k) => isKeyMaster || enabledCalculations[k])
        .map((k) => CALCULATION_DEFINITIONS[k].legacyScope);

  const primaryScope: LicenseScope =
    targetScopes.includes(scope) ? scope : targetScopes[0] ?? 'cipher';

  try {
    if (isKeyMaster) {
      clearCalculationLock('cipher', expectedSubject);
      clearCalculationLock('basement', expectedSubject);

      if (localRec && !localRec.activated) {
        localMap[computedHash] = {
          ...localRec,
          activated: true,
          activatedAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        writeLocalAdminLicenses(localMap);
      }

      for (const sc of singleKeyMode ? (['cipher'] as const) : (['cipher', 'basement'] as const)) {
        saveActiveLicenseSession(sc, computedHash, {
          isCloud: false,
          adminRevision: localRec?.adminRevision ?? 0,
          isMaster: true,
          masterApps,
          enabledCalculations,
          allowedModules,
          subject: expectedSubject,
          appId: expectedAppId,
        });
      }

      return {
        success: true,
        keyHash: computedHash,
        activatedScope: primaryScope,
        subject: expectedSubject,
        appId: expectedAppId,
        restored: false,
        locked: false,
        isMaster: true,
        masterApps,
        enabledCalculations,
        allowedModules,
        message: `Мастер-лицензия активирована для «${APP_DEFINITIONS[expectedAppId].label}»! Открыт полный доступ без ограничений и фиксации.`,
      };
    }

    const vaultEntry = getSavedKeySnapshot<unknown>(computedHash);
    const adminSnap =
      primaryScope === 'cipher' ? localRec?.cipherSnapshot ?? null : localRec?.basementOverrides ?? null;
    const restoredSnapshot =
      localRec && localRec.adminRevision > 0 && adminSnap
        ? adminSnap
        : vaultEntry?.locked && vaultEntry.snapshot
        ? vaultEntry.snapshot
        : localRec?.locked && adminSnap
        ? adminSnap
        : null;
    const isLocked = Boolean(
      (localRec?.locked && (adminSnap || vaultEntry?.snapshot)) ||
        (vaultEntry?.locked && vaultEntry.snapshot && localRec?.locked !== false)
    );

    if (isLocked && restoredSnapshot) {
      writeActiveLockStorage(
        primaryScope,
        restoredSnapshot,
        localRec?.lockedAt ?? vaultEntry?.lockedAt ?? undefined,
        expectedSubject
      );
      saveKeySnapshot(computedHash, primaryScope, restoredSnapshot, {
        locked: true,
        lockedAt: localRec?.lockedAt ?? vaultEntry?.lockedAt ?? undefined,
        rawCipherPreview: localRec?.rawCipherPreview ?? vaultEntry?.rawCipherPreview,
      });
    } else {
      clearCalculationLock(primaryScope, expectedSubject);
    }

    if (localRec && !localRec.activated) {
      localMap[computedHash] = {
        ...localRec,
        activated: true,
        activatedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      writeLocalAdminLicenses(localMap);
    }

    for (const sc of targetScopes.length > 0 ? targetScopes : [primaryScope]) {
      saveActiveLicenseSession(sc, computedHash, {
        isCloud: false,
        adminRevision: localRec?.adminRevision ?? 0,
        isMaster: false,
        masterApps,
        enabledCalculations,
        allowedModules,
        subject: expectedSubject,
        appId: expectedAppId,
      });
    }

    const summaryForApp = APP_DEFINITIONS[expectedAppId].calculationKeys
      .filter((k) => enabledCalculations[k])
      .map((k) => CALCULATION_DEFINITIONS[k].shortLabel)
      .join(', ');

    if (isLocked && restoredSnapshot) {
      return {
        success: true,
        keyHash: computedHash,
        activatedScope: primaryScope,
        subject: expectedSubject,
        appId: expectedAppId,
        restored: true,
        locked: true,
        isMaster: false,
        masterApps,
        enabledCalculations,
        allowedModules,
        cipherSnapshot: primaryScope === 'cipher' ? (restoredSnapshot as DecodedCipher) : undefined,
        basementOverrides:
          primaryScope === 'basement' ? (restoredSnapshot as Partial<CalculationOverrides>) : undefined,
        message: singleKeyMode
          ? 'Единый ключ ТГУ повторно активирован! Восстановлен ранее зафиксированный вариант расчёта.'
          : `Ключ повторно активирован (${summaryForApp})! Восстановлен ранее зафиксированный расчёт.`,
      };
    }

    return {
      success: true,
      keyHash: computedHash,
      activatedScope: primaryScope,
      subject: expectedSubject,
      appId: expectedAppId,
      restored: false,
      locked: false,
      isMaster: false,
      masterApps,
      enabledCalculations,
      allowedModules,
      cipherSnapshot: primaryScope === 'cipher' ? (adminSnap as DecodedCipher | null) : undefined,
      basementOverrides:
        primaryScope === 'basement' ? (adminSnap as Partial<CalculationOverrides> | null) : undefined,
      message: singleKeyMode
        ? 'Единый ключ ТГУ активирован! Открыты все 47 вариантов, расчёты, чертежи, печать и отчёт Word (.docx).'
        : `Ключ успешно активирован! Доступные расчёты: ${summaryForApp}.`,
    };
  } catch (err) {
    console.error('Ошибка записи лицензии в localStorage:', err);
    return {
      success: false,
      message: 'Не удалось сохранить статус лицензии в браузере.',
    };
  }
}

export function isCalculationLocked(
  scope: LicenseScope,
  subject: LicenseSubject = CURRENT_APP_SUBJECT
): boolean {
  const storage = getSafeStorage();
  if (!storage) return false;
  try {
    const item = storage.getItem(getLockStorageKey(scope, subject));
    if (!item) return false;
    const parsed = JSON.parse(item);
    return Boolean(parsed && parsed.locked === true);
  } catch {
    return false;
  }
}

export function getLockedSnapshot<T>(
  scope: LicenseScope,
  subject: LicenseSubject = CURRENT_APP_SUBJECT
): T | null {
  const storage = getSafeStorage();
  if (!storage) return null;
  try {
    const item = storage.getItem(getLockStorageKey(scope, subject));
    if (!item) return null;
    const parsed = JSON.parse(item);
    if (!parsed || parsed.locked !== true || parsed.snapshot === undefined) return null;
    return parsed.snapshot as T;
  } catch {
    return null;
  }
}

export function lockCalculation<T>(
  scope: LicenseScope,
  snapshot: T,
  rawCipherPreview?: string,
  subject: LicenseSubject = CURRENT_APP_SUBJECT
): void {
  if (isMasterLicenseActive(subject)) {
    return;
  }
  try {
    const now = new Date().toISOString();
    writeActiveLockStorage(scope, snapshot, now, subject);

    const activeHash = getActiveKeyHash(scope, subject);
    if (activeHash) {
      saveKeySnapshot(activeHash, scope, snapshot, {
        locked: true,
        lockedAt: now,
        rawCipherPreview,
      });

      const localMap = readLocalAdminLicenses();
      if (localMap[activeHash]) {
        localMap[activeHash] = {
          ...localMap[activeHash],
          activated: true,
          locked: true,
          lockedAt: localMap[activeHash].lockedAt ?? now,
          rawCipherPreview: rawCipherPreview ?? localMap[activeHash].rawCipherPreview,
          ...(scope === 'cipher'
            ? { cipherSnapshot: snapshot as unknown as DecodedCipher }
            : { basementOverrides: snapshot as unknown as Partial<CalculationOverrides> }),
          updatedAt: now,
        };
        writeLocalAdminLicenses(localMap);
      }
    }
  } catch (err) {
    console.error('Ошибка сохранения фиксации расчета в localStorage:', err);
  }
}

export function clearCalculationLock(
  scope: LicenseScope,
  subject: LicenseSubject = CURRENT_APP_SUBJECT
): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    storage.removeItem(getLockStorageKey(scope, subject));
  } catch (err) {
    console.error('Ошибка сброса фиксации расчета:', err);
  }
}

export function clearLicense(
  scope: LicenseScope,
  subject: LicenseSubject = CURRENT_APP_SUBJECT
): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    storage.removeItem(getSessionStorageKey(scope, subject));
    storage.removeItem(getLockStorageKey(scope, subject));
    dispatchLicenseChangeEvent();
  } catch (err) {
    console.error('Ошибка удаления ключа лицензии:', err);
  }
}

export function clearAllLicenses(subject: LicenseSubject = CURRENT_APP_SUBJECT): void {
  clearLicense('cipher', subject);
  clearLicense('basement', subject);
}

export function dispatchLicenseChangeEvent(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(LICENSE_CHANGE_EVENT));
  }
}

export function subscribeLicenseChanges(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {};

  const handleCustomEvent = () => callback();
  const handleStorageEvent = (e: StorageEvent) => {
    const knownKeys = new Set<string>([
      LOCAL_ADMIN_LICENSES_KEY,
      MASTER_PAIR_STORAGE_KEY,
      MASTER_KEYS_BY_SUBJECT_STORAGE_KEY,
      MASTER_KEYS_BY_APP_STORAGE_KEY,
    ]);
    for (const s of SUBJECT_LIST) {
      knownKeys.add(getSessionStorageKey('cipher', s));
      knownKeys.add(getSessionStorageKey('basement', s));
    }
    if (e.key && knownKeys.has(e.key)) {
      callback();
    }
  };

  window.addEventListener(LICENSE_CHANGE_EVENT, handleCustomEvent);
  window.addEventListener('storage', handleStorageEvent);

  return () => {
    window.removeEventListener(LICENSE_CHANGE_EVENT, handleCustomEvent);
    window.removeEventListener('storage', handleStorageEvent);
  };
}
