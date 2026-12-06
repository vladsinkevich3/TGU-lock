/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Модуль клиентского лицензирования с раздельными областями доступа:
 * - 'cipher': полноценный расчет по собственному шифру и изменение исходных данных
 * - 'basement': доступ к расчету технического подполья/подвала (СП 2.04.01-2020 Прил. К.1)
 * - Word (.docx): открывается при активации ОБОИХ ключей ('cipher' + 'basement')
 * - Повторная активация ключа всегда восстанавливает ранее зафиксированный шифр/подвал
 */

import type { DecodedCipher, CalculationOverrides } from './decodeCipher';

export type LicenseScope = 'cipher' | 'basement';

export type LicenseSubject = 'teplofiz' | 'tgu' | 'ecology';

export const CURRENT_APP_SUBJECT: LicenseSubject = 'tgu';

export const MAX_MASTER_KEYS_PER_SUBJECT = 3;

export interface SubjectInfo {
  id: LicenseSubject;
  label: string;
  shortLabel: string;
  appTitle: string;
  keyPrefix: string;
}

export const SUBJECT_LIST: LicenseSubject[] = ['teplofiz', 'tgu', 'ecology'];

export const SUBJECTS_INFO: Record<LicenseSubject, SubjectInfo> = {
  teplofiz: {
    id: 'teplofiz',
    label: 'Теплофизика',
    shortLabel: 'ТФ',
    appTitle: 'Теплофизика-Калькулятор',
    keyPrefix: 'TF',
  },
  tgu: {
    id: 'tgu',
    label: 'ТГУ',
    shortLabel: 'ТГУ',
    appTitle: 'ТГУ (Теплогенерирующие установки)',
    keyPrefix: 'TGU',
  },
  ecology: {
    id: 'ecology',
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

export interface ActiveLicenseSession {
  active: boolean;
  keyHash: string;
  scope: LicenseScope;
  subject?: LicenseSubject;
  activatedAt: string;
  isCloud?: boolean;
  adminRevision?: number;
  isMaster?: boolean;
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

export interface ManagedLicenseRecord {
  keyHash: string;
  keyCode: string;
  ownerName: string;
  scope: LicenseScope;
  subject: LicenseSubject;
  pairId: string;
  active: boolean;
  activated: boolean;
  activatedAt?: string | null;
  locked: boolean;
  lockedAt?: string | null;
  rawCipherPreview?: string;
  cipherSnapshot?: DecodedCipher | null;
  basementOverrides?: Partial<CalculationOverrides> | null;
  notes?: string;
  isBuiltIn?: boolean;
  archived?: boolean;
  isMaster?: boolean;
  adminRevision: number;
  createdAt?: string | null;
  updatedAt?: string | null;
  source: 'cloud' | 'local';
}

const MASTER_PAIR_STORAGE_KEY = 'teplofiz_master_pair_id_v1';
const MASTER_KEYS_BY_SUBJECT_STORAGE_KEY = 'teplofiz_master_keys_by_subject_v1';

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

function emptyMasterKeysMap(): Record<LicenseSubject, string[]> {
  return {
    teplofiz: [],
    tgu: [],
    ecology: [],
  };
}

export function getLocalMasterKeyMap(): Record<LicenseSubject, string[]> {
  const storage = getSafeStorage();
  const base = emptyMasterKeysMap();
  if (!storage) return base;
  try {
    const raw = storage.getItem(MASTER_KEYS_BY_SUBJECT_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Record<LicenseSubject, unknown>>;
      for (const subj of SUBJECT_LIST) {
        const arr = parsed?.[subj];
        if (Array.isArray(arr)) {
          const unique = Array.from(
            new Set(arr.filter((x): x is string => typeof x === 'string' && x.length > 0))
          );
          base[subj] = unique.slice(0, MAX_MASTER_KEYS_PER_SUBJECT);
        }
      }
      return base;
    }
    // Миграция устаревшего единственного MASTER_PAIR_STORAGE_KEY для Теплофизики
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
      base.teplofiz = matchedHashes.slice(0, MAX_MASTER_KEYS_PER_SUBJECT);
    }
  } catch {
    return emptyMasterKeysMap();
  }
  return base;
}

export function getLocalMasterKeyHashes(subject: LicenseSubject = CURRENT_APP_SUBJECT): string[] {
  return getLocalMasterKeyMap()[subject];
}

function writeLocalMasterKeyMap(map: Record<LicenseSubject, string[]>): void {
  const storage = getSafeStorage();
  if (!storage) return;
  const normalized: Record<LicenseSubject, string[]> = {
    teplofiz: Array.from(new Set(map.teplofiz)).slice(0, MAX_MASTER_KEYS_PER_SUBJECT),
    tgu: Array.from(new Set(map.tgu)).slice(0, MAX_MASTER_KEYS_PER_SUBJECT),
    ecology: Array.from(new Set(map.ecology)).slice(0, MAX_MASTER_KEYS_PER_SUBJECT),
  };
  storage.setItem(MASTER_KEYS_BY_SUBJECT_STORAGE_KEY, JSON.stringify(normalized));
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

export interface ActivationResult {
  success: boolean;
  message: string;
  keyHash?: string;
  activatedScope?: LicenseScope;
  subject?: LicenseSubject;
  restored?: boolean;
  locked?: boolean;
  isMaster?: boolean;
  cipherSnapshot?: DecodedCipher | null;
  basementOverrides?: Partial<CalculationOverrides> | null;
  isCloud?: boolean;
  adminRevision?: number;
  disabled?: boolean;
  wrongSubject?: boolean;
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

/** Постоянное хранилище привязанных расчётов по хешу ключа (НЕ очищается при сбросе/выходе из ключа!) */
const KEY_SNAPSHOTS_STORAGE_KEY = 'teplofiz_key_snapshots_v1';

/** Локальный реестр лицензий (резервный кэш / автономный режим админки) */
const LOCAL_ADMIN_LICENSES_KEY = 'teplofiz_admin_local_licenses_v1';

const LICENSE_CHANGE_EVENT = 'teplofiz_license_changed';

/** Пароль скрытой вкладки администратора лицензий (чувствителен к регистру) */
const ADMIN_PANEL_PASSWORD_PLAIN = 'Vl192837465';

export function verifyAdminPanelPassword(input: string): boolean {
  return input === ADMIN_PANEL_PASSWORD_PLAIN;
}

/**
 * Хеши SHA-256 допустимых встроенных ключей активации (в верхнем регистре, без пробелов).
 */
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

/**
 * Рекурсивное удаление ключей со значением undefined (требование Firestore для Map-полей)
 */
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

/**
 * Генерация уникального читаемого ключа лицензии (соответствует ^[A-Z0-9\-]+$)
 */
export function generateLicenseKey(
  scope: LicenseScope,
  subject: LicenseSubject = CURRENT_APP_SUBJECT
): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const randomGroup = (len: number) => {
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
  };
  if (subject === 'tgu') {
    return `TGU-${randomGroup(4)}-${randomGroup(4)}-${randomGroup(4)}`;
  }
  if (subject === 'ecology') {
    const scopeTag = scope === 'cipher' ? 'C' : 'B';
    return `ECO-${scopeTag}-${randomGroup(4)}-${randomGroup(4)}-${randomGroup(4)}`;
  }
  const scopePrefix = scope === 'cipher' ? 'C' : 'B';
  return `${scopePrefix}-${randomGroup(4)}-${randomGroup(4)}-${randomGroup(4)}`;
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

/**
 * Нормализация и вычисление SHA-256 хеша для введенного ключа
 */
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

// --- Работа с постоянным хранилищем снимков по хешу ключа ---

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

// --- Локальный реестр админ-лицензий (для автономного режима и кэша) ---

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

export function getAllLocalManagedLicenses(): ManagedLicenseRecord[] {
  const localMap = readLocalAdminLicenses();
  const snapshotsMap = readKeySnapshotsMap();
  const masterMap = getLocalMasterKeyMap();
  const merged = new Map<string, ManagedLicenseRecord>();

  // Сначала встроенные ключи (если ещё не переопределены)
  for (const b of BUILT_IN_KEYS) {
    const snap = snapshotsMap[b.hash];
    const subjMasterSet = new Set(masterMap[b.subject]);
    merged.set(b.hash, {
      keyHash: b.hash,
      keyCode: b.code,
      ownerName: b.ownerName,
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
      isMaster: subjMasterSet.has(b.hash),
      adminRevision: 0,
      source: 'local',
    });
  }

  for (const rec of Object.values(localMap)) {
    const snap = snapshotsMap[rec.keyHash];
    const subject: LicenseSubject = isValidLicenseSubject(rec.subject)
      ? rec.subject
      : inferSubjectFromKeyCode(rec.keyCode) ?? inferSubjectFromPairId(rec.pairId) ?? 'teplofiz';
    const subjMasterSet = new Set(masterMap[subject]);
    merged.set(rec.keyHash, {
      ...rec,
      subject,
      archived: Boolean(rec.archived),
      isMaster:
        rec.isMaster !== undefined ? Boolean(rec.isMaster) : subjMasterSet.has(rec.keyHash),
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

  const cipherRec: ManagedLicenseRecord = {
    keyHash: cipherHash,
    keyCode: cipherCode,
    ownerName: cleanName,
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

  const basementRec: ManagedLicenseRecord = {
    keyHash: basementHash,
    keyCode: basementCode,
    ownerName: cleanName,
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

export function upsertLocalAdminLicense(record: ManagedLicenseRecord): void {
  const map = readLocalAdminLicenses();
  const now = new Date().toISOString();
  const subject: LicenseSubject = isValidLicenseSubject(record.subject)
    ? record.subject
    : inferSubjectFromKeyCode(record.keyCode) ?? inferSubjectFromPairId(record.pairId) ?? CURRENT_APP_SUBJECT;
  const nextIsMaster = Boolean(record.isMaster);

  map[record.keyHash] = {
    ...record,
    subject,
    archived: Boolean(record.archived),
    isMaster: nextIsMaster,
    updatedAt: now,
    source: 'local',
  };
  writeLocalAdminLicenses(map);

  // Синхронизируем список мастер-ключей предмета
  const masterMap = getLocalMasterKeyMap();
  const currentList = masterMap[subject];
  if (nextIsMaster && !currentList.includes(record.keyHash)) {
    masterMap[subject] = [...currentList, record.keyHash].slice(0, MAX_MASTER_KEYS_PER_SUBJECT);
    writeLocalMasterKeyMap(masterMap);
  } else if (!nextIsMaster && currentList.includes(record.keyHash)) {
    masterMap[subject] = currentList.filter((h) => h !== record.keyHash);
    writeLocalMasterKeyMap(masterMap);
  }

  // Если эта лицензия сейчас активна в текущем браузере для своего предмета — применить статус/снимок сразу
  const currentSession = getActiveLicenseSession(record.scope, subject);
  if (currentSession && currentSession.keyHash === record.keyHash) {
    if (!record.active) {
      clearLicense(record.scope, subject);
      return;
    }
    if (Boolean(currentSession.isMaster) !== nextIsMaster) {
      const storage = getSafeStorage();
      if (storage) {
        storage.setItem(
          getSessionStorageKey(record.scope, subject),
          JSON.stringify({
            ...currentSession,
            subject,
            isMaster: nextIsMaster,
            adminRevision: record.adminRevision,
          })
        );
      }
    }
    const snap = record.scope === 'cipher' ? record.cipherSnapshot : record.basementOverrides;
    if (nextIsMaster) {
      clearCalculationLock('cipher', subject);
      clearCalculationLock('basement', subject);
    } else if (record.locked && snap) {
      saveKeySnapshot(record.keyHash, record.scope, snap, {
        locked: true,
        lockedAt: record.lockedAt ?? now,
        rawCipherPreview: record.rawCipherPreview,
      });
      writeActiveLockStorage(record.scope, snap, record.lockedAt ?? now, subject);
    } else if (!record.locked) {
      clearSavedKeySnapshot(record.keyHash);
      clearCalculationLock(record.scope, subject);
    }
  } else {
    const snap = record.scope === 'cipher' ? record.cipherSnapshot : record.basementOverrides;
    if (record.locked && snap) {
      saveKeySnapshot(record.keyHash, record.scope, snap, {
        locked: true,
        lockedAt: record.lockedAt ?? now,
        rawCipherPreview: record.rawCipherPreview,
      });
    } else if (!record.locked) {
      clearSavedKeySnapshot(record.keyHash);
    }
  }

  dispatchLicenseChangeEvent();
}

/**
 * Установка списка мастер-ключей (до 3 ключей) для конкретного предмета в локальном реестре.
 * НЕ затрагивает мастер-ключи других предметов!
 */
export function setLocalMasterKeysForSubject(
  subject: LicenseSubject,
  targetKeyHashes: string[]
): string[] {
  const storage = getSafeStorage();
  const map = readLocalAdminLicenses();
  const all = getAllLocalManagedLicenses();
  const now = new Date().toISOString();

  const validForSubject = new Set(
    all.filter((r) => r.subject === subject).map((r) => r.keyHash)
  );
  const nextHashes = Array.from(
    new Set(targetKeyHashes.filter((h) => validForSubject.has(h)))
  ).slice(0, MAX_MASTER_KEYS_PER_SUBJECT);
  const nextSet = new Set(nextHashes);

  for (const keyHash of Object.keys(map)) {
    const recSubj: LicenseSubject = isValidLicenseSubject(map[keyHash].subject)
      ? map[keyHash].subject
      : inferSubjectFromKeyCode(map[keyHash].keyCode) ?? inferSubjectFromPairId(map[keyHash].pairId) ?? 'teplofiz';
    if (recSubj !== subject) continue;
    const shouldBeMaster = nextSet.has(keyHash);
    if (Boolean(map[keyHash].isMaster) !== shouldBeMaster) {
      map[keyHash] = {
        ...map[keyHash],
        subject: recSubj,
        isMaster: shouldBeMaster,
        updatedAt: now,
      };
    }
  }

  for (const rec of all) {
    if (rec.subject === subject && nextSet.has(rec.keyHash)) {
      map[rec.keyHash] = {
        ...(map[rec.keyHash] ?? rec),
        subject,
        isMaster: true,
        updatedAt: now,
        source: 'local',
      };
    }
  }

  writeLocalAdminLicenses(map);

  const masterMap = getLocalMasterKeyMap();
  masterMap[subject] = nextHashes;
  writeLocalMasterKeyMap(masterMap);

  if (storage) {
    if (subject === CURRENT_APP_SUBJECT && nextHashes.length === 0) {
      storage.removeItem(MASTER_PAIR_STORAGE_KEY);
    }
    // Синхронизируем активные локальные сессии соответствующего предмета в текущем браузере
    for (const scope of ['cipher', 'basement'] as const) {
      const ses = getActiveLicenseSession(scope, subject);
      if (ses && !ses.isCloud) {
        const rec = map[ses.keyHash];
        const nextMaster = Boolean(rec?.isMaster && rec.active !== false && rec.subject === subject);
        if (Boolean(ses.isMaster) !== nextMaster) {
          storage.setItem(
            getSessionStorageKey(scope, subject),
            JSON.stringify({ ...ses, subject, isMaster: nextMaster })
          );
        }
        if (nextMaster) {
          clearCalculationLock('cipher', subject);
          clearCalculationLock('basement', subject);
        }
      }
    }
  }

  dispatchLicenseChangeEvent();
  return nextHashes;
}

/**
 * Переключение статуса мастер-ключа для одного ключа (лимит 3 на каждый предмет).
 */
export function toggleLocalMasterKey(
  keyHash: string,
  makeMaster: boolean
): { ok: boolean; message?: string } {
  const all = getAllLocalManagedLicenses();
  const target = all.find((r) => r.keyHash === keyHash);
  if (!target) {
    return { ok: false, message: 'Ключ не найден в реестре.' };
  }
  const currentForSubject = all
    .filter((r) => r.subject === target.subject && r.isMaster)
    .map((r) => r.keyHash);

  if (makeMaster) {
    if (currentForSubject.includes(keyHash)) {
      return { ok: true };
    }
    if (currentForSubject.length >= MAX_MASTER_KEYS_PER_SUBJECT) {
      return {
        ok: false,
        message: `Для предмета «${SUBJECTS_INFO[target.subject].label}» уже выбрано максимум ${MAX_MASTER_KEYS_PER_SUBJECT} мастер-ключа. Сначала снимите один из них.`,
      };
    }
    setLocalMasterKeysForSubject(target.subject, [...currentForSubject, keyHash]);
    return { ok: true };
  }

  setLocalMasterKeysForSubject(
    target.subject,
    currentForSubject.filter((h) => h !== keyHash)
  );
  return { ok: true };
}

/**
 * Назначение или снятие мастер-лицензии по паре в локальном реестре (оставлено для обратной совместимости).
 */
export function setLocalMasterPair(
  pairId: string | null,
  subject: LicenseSubject = CURRENT_APP_SUBJECT
): void {
  const storage = getSafeStorage();
  if (!pairId) {
    setLocalMasterKeysForSubject(subject, []);
    if (storage && subject === CURRENT_APP_SUBJECT) {
      storage.removeItem(MASTER_PAIR_STORAGE_KEY);
    }
    return;
  }
  const all = getAllLocalManagedLicenses();
  const pairHashes = all
    .filter((r) => r.pairId === pairId && r.subject === subject)
    .map((r) => r.keyHash)
    .slice(0, MAX_MASTER_KEYS_PER_SUBJECT);
  if (storage && subject === CURRENT_APP_SUBJECT) {
    storage.setItem(MASTER_PAIR_STORAGE_KEY, pairId);
  }
  setLocalMasterKeysForSubject(subject, pairHashes);
}

/**
 * Перемещение пары лицензий в архив или восстановление из архива (НЕ отключает ключи!).
 */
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
    const subj: LicenseSubject = isValidLicenseSubject(existing.subject)
      ? existing.subject
      : inferSubjectFromKeyCode(existing.keyCode) ?? inferSubjectFromPairId(existing.pairId) ?? 'teplofiz';
    delete map[keyHash];
    writeLocalAdminLicenses(map);

    const masterMap = getLocalMasterKeyMap();
    if (masterMap[subj].includes(keyHash)) {
      masterMap[subj] = masterMap[subj].filter((h) => h !== keyHash);
      writeLocalMasterKeyMap(masterMap);
    }

    const session = getActiveLicenseSession(existing.scope, subj);
    if (session && session.keyHash === keyHash) {
      clearLicense(existing.scope, subj);
    }
    if (subj === CURRENT_APP_SUBJECT) {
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
  }
  clearSavedKeySnapshot(keyHash);
  dispatchLicenseChangeEvent();
}

// --- Активная сессия лицензии в текущем браузере ---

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

export function saveActiveLicenseSession(
  scope: LicenseScope,
  keyHash: string,
  extra?: {
    isCloud?: boolean;
    adminRevision?: number;
    isMaster?: boolean;
    subject?: LicenseSubject;
  }
): void {
  const storage = getSafeStorage();
  if (!storage) return;
  const targetSubject = extra?.subject ?? CURRENT_APP_SUBJECT;
  const prev = getActiveLicenseSession(scope, targetSubject);
  const record: ActiveLicenseSession = {
    active: true,
    keyHash,
    scope,
    subject: targetSubject,
    activatedAt: prev && prev.keyHash === keyHash ? prev.activatedAt : new Date().toISOString(),
    isCloud: extra?.isCloud ?? false,
    adminRevision: extra?.adminRevision ?? 0,
    isMaster: extra?.isMaster ?? false,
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
  const localRec = localMap[session.keyHash];
  const builtIn = BUILT_IN_KEYS.find((b) => b.hash === session.keyHash);
  if (getRecordSubject(localRec, builtIn, session) !== expectedSubject) {
    return false;
  }
  if (localRec && localRec.active === false) {
    return false;
  }
  if (session.isMaster === true) {
    return true;
  }
  if (localRec?.isMaster === true) {
    return true;
  }
  if (!session.isCloud && masterHashes.includes(session.keyHash)) {
    return localRec ? localRec.isMaster !== false : Boolean(builtIn);
  }
  return false;
}

/**
 * Проверка, активна ли в текущей сессии мастер-лицензия (без каких-либо ограничений)
 */
export function isMasterLicenseActive(subject: LicenseSubject = CURRENT_APP_SUBJECT): boolean {
  const localMap = readLocalAdminLicenses();
  const masterHashes = getLocalMasterKeyHashes(subject);
  return (
    isSessionMaster(getActiveLicenseSession('cipher', subject), localMap, masterHashes, subject) ||
    isSessionMaster(getActiveLicenseSession('basement', subject), localMap, masterHashes, subject)
  );
}

function isSessionValidForSubject(
  session: ActiveLicenseSession | null,
  localMap: Record<string, ManagedLicenseRecord>,
  subject: LicenseSubject
): boolean {
  if (!session) return false;
  if ((session.subject ?? 'teplofiz') !== subject) {
    return false;
  }
  const localRec = localMap[session.keyHash];
  const builtIn = BUILT_IN_KEYS.find((b) => b.hash === session.keyHash);
  if (getRecordSubject(localRec, builtIn, session) !== subject) {
    return false;
  }
  if (localRec && localRec.active === false) {
    return false;
  }
  return true;
}

/**
 * Проверка, активирована ли лицензия для указанной области
 */
export function isLicenseActive(
  scope: LicenseScope,
  subject: LicenseSubject = CURRENT_APP_SUBJECT
): boolean {
  if (isMasterLicenseActive(subject)) {
    return true;
  }
  const localMap = readLocalAdminLicenses();
  if (isSingleKeySubject(subject)) {
    return (
      isSessionValidForSubject(getActiveLicenseSession('cipher', subject), localMap, subject) ||
      isSessionValidForSubject(getActiveLicenseSession('basement', subject), localMap, subject)
    );
  }
  return isSessionValidForSubject(getActiveLicenseSession(scope, subject), localMap, subject);
}

/**
 * Проверка, открыт ли доступ к отчёту Word (для ТГУ — один ключ, для остальных — оба ключа или мастер)
 */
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

/**
 * Получение текущего статуса всех лицензий
 */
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
 * Локальная активация лицензии по ключу (с восстановлением ранее зафиксированного расчёта
 * и строгой изоляцией по предмету: ключи ТГУ и Экологии не активируют Теплофизику и наоборот!)
 */
export async function activateLicense(
  scope: LicenseScope,
  rawKey: string,
  expectedSubject: LicenseSubject = CURRENT_APP_SUBJECT
): Promise<ActivationResult> {
  const trimmed = rawKey.trim();
  if (!trimmed) {
    return { success: false, message: 'Пожалуйста, введите ключ активации.' };
  }

  const inferredPrefixSubject = inferSubjectFromKeyCode(trimmed);
  if (inferredPrefixSubject && inferredPrefixSubject !== expectedSubject) {
    return {
      success: false,
      wrongSubject: true,
      subject: inferredPrefixSubject,
      message: formatWrongSubjectMessage(inferredPrefixSubject, expectedSubject),
    };
  }

  const computedHash = await hashLicenseKey(trimmed);
  const localMap = readLocalAdminLicenses();
  const localRec = localMap[computedHash];
  const builtInRec = BUILT_IN_KEYS.find((b) => b.hash === computedHash);

  const resolvedSubject: LicenseSubject | null = localRec
    ? isValidLicenseSubject(localRec.subject)
      ? localRec.subject
      : inferSubjectFromKeyCode(localRec.keyCode) ??
        inferSubjectFromPairId(localRec.pairId) ??
        inferredPrefixSubject ??
        'teplofiz'
    : builtInRec
    ? builtInRec.subject
    : inferredPrefixSubject;

  if (resolvedSubject && resolvedSubject !== expectedSubject) {
    return {
      success: false,
      wrongSubject: true,
      subject: resolvedSubject,
      message: formatWrongSubjectMessage(resolvedSubject, expectedSubject),
    };
  }

  const masterHashes = getLocalMasterKeyHashes(expectedSubject);
  const isKeyMaster = Boolean(
    localRec
      ? localRec.isMaster === true && resolvedSubject === expectedSubject
      : builtInRec &&
          builtInRec.subject === expectedSubject &&
          masterHashes.includes(computedHash)
  );

  const singleKeyMode = isSingleKeySubject(expectedSubject);

  // Если ключ есть в локальном админ-реестре
  if (localRec) {
    if (!localRec.active) {
      return {
        success: false,
        disabled: true,
        message: 'Эта лицензия отключена администратором. Обратитесь к администратору.',
      };
    }
    if (!singleKeyMode && localRec.scope !== scope && !isKeyMaster) {
      return {
        success: false,
        message: `Этот ключ предназначен для области «${SCOPES_INFO[localRec.scope].title}», а не «${SCOPES_INFO[scope].title}».`,
      };
    }
  } else if (expectedSubject !== 'teplofiz' || !VALID_HASHES[scope].has(computedHash)) {
    if (!(builtInRec && builtInRec.subject === expectedSubject && isKeyMaster)) {
      return {
        success: false,
        message: singleKeyMode
          ? `Неверный ключ для «${SUBJECTS_INFO[expectedSubject].label}». Проверьте правильность ввода символов.`
          : `Неверный ключ для области «${SCOPES_INFO[scope].title}» (${SUBJECTS_INFO[expectedSubject].label}). Проверьте правильность ввода символов.`,
      };
    }
  }

  const targetScope: LicenseScope = singleKeyMode
    ? 'cipher'
    : localRec?.scope ?? builtInRec?.scope ?? scope;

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

      saveActiveLicenseSession(targetScope, computedHash, {
        isCloud: false,
        adminRevision: localRec?.adminRevision ?? 0,
        isMaster: true,
        subject: expectedSubject,
      });

      return {
        success: true,
        keyHash: computedHash,
        activatedScope: targetScope,
        subject: expectedSubject,
        restored: false,
        locked: false,
        isMaster: true,
        message:
          'Мастер-лицензия активирована! Открыт полный доступ к выбранному предмету без ограничений и фиксации.',
      };
    }

    // Проверяем, был ли ранее зафиксирован расчёт за этим ключом!
    const vaultEntry = getSavedKeySnapshot<unknown>(computedHash);
    const adminSnap =
      targetScope === 'cipher' ? localRec?.cipherSnapshot ?? null : localRec?.basementOverrides ?? null;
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
        targetScope,
        restoredSnapshot,
        localRec?.lockedAt ?? vaultEntry?.lockedAt ?? undefined,
        expectedSubject
      );
      saveKeySnapshot(computedHash, targetScope, restoredSnapshot, {
        locked: true,
        lockedAt: localRec?.lockedAt ?? vaultEntry?.lockedAt ?? undefined,
        rawCipherPreview: localRec?.rawCipherPreview ?? vaultEntry?.rawCipherPreview,
      });
    } else {
      clearCalculationLock(targetScope, expectedSubject);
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

    saveActiveLicenseSession(targetScope, computedHash, {
      isCloud: false,
      adminRevision: localRec?.adminRevision ?? 0,
      isMaster: false,
      subject: expectedSubject,
    });

    if (isLocked && restoredSnapshot) {
      return {
        success: true,
        keyHash: computedHash,
        activatedScope: targetScope,
        subject: expectedSubject,
        restored: true,
        locked: true,
        isMaster: false,
        cipherSnapshot: targetScope === 'cipher' ? (restoredSnapshot as DecodedCipher) : undefined,
        basementOverrides:
          targetScope === 'basement' ? (restoredSnapshot as Partial<CalculationOverrides>) : undefined,
        message: singleKeyMode
          ? 'Единый ключ ТГУ повторно активирован! Восстановлен ранее зафиксированный вариант расчёта.'
          : targetScope === 'cipher'
          ? 'Ключ повторно активирован! Восстановлен ранее зафиксированный шифр расчёта.'
          : 'Ключ подвала повторно активирован! Восстановлены ранее зафиксированные параметры подвала.',
      };
    }

    return {
      success: true,
      keyHash: computedHash,
      activatedScope: targetScope,
      subject: expectedSubject,
      restored: false,
      locked: false,
      isMaster: false,
      cipherSnapshot: targetScope === 'cipher' ? (adminSnap as DecodedCipher | null) : undefined,
      basementOverrides:
        targetScope === 'basement' ? (adminSnap as Partial<CalculationOverrides> | null) : undefined,
      message: singleKeyMode
        ? 'Единый ключ ТГУ активирован! Открыты все 47 вариантов, расчёты, чертежи, печать и отчёт Word (.docx).'
        : `Ключ успешно активирован! Доступ к разделу «${SCOPES_INFO[targetScope].title}» открыт.`,
    };
  } catch (err) {
    console.error('Ошибка записи лицензии в localStorage:', err);
    return {
      success: false,
      message: 'Не удалось сохранить статус лицензии в браузере.',
    };
  }
}

/**
 * Проверка, зафиксирован ли расчет после нажатия «Рассчитать»
 */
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

/**
 * Получение сохраненного снимка зафиксированного расчета
 */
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

/**
 * Фиксация расчета после нажатия «Рассчитать» (одновременно привязывается к активному keyHash!)
 */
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

/**
 * Снятие фиксации активной сессии расчета (НЕ трогает постоянную привязку ключа!)
 */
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

/**
 * Выход/сброс активного ключа в текущей сессии.
 * ВАЖНО: ранее зафиксированный шифр остаётся привязанным к хешу ключа,
 * поэтому при повторном вводе того же ключа восстановится прежний шифр!
 */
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

/**
 * Сброс всех лицензий текущей сессии указанного предмета
 */
export function clearAllLicenses(subject: LicenseSubject = CURRENT_APP_SUBJECT): void {
  clearLicense('cipher', subject);
  clearLicense('basement', subject);
}

export function dispatchLicenseChangeEvent(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(LICENSE_CHANGE_EVENT));
  }
}

/**
 * Подписка на изменение статуса лицензий
 */
export function subscribeLicenseChanges(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {};

  const handleCustomEvent = () => callback();
  const handleStorageEvent = (e: StorageEvent) => {
    const knownKeys = new Set<string>([
      LOCAL_ADMIN_LICENSES_KEY,
      MASTER_PAIR_STORAGE_KEY,
      MASTER_KEYS_BY_SUBJECT_STORAGE_KEY,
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
