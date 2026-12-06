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
  restored?: boolean;
  locked?: boolean;
  isMaster?: boolean;
  cipherSnapshot?: DecodedCipher | null;
  basementOverrides?: Partial<CalculationOverrides> | null;
  isCloud?: boolean;
  adminRevision?: number;
  disabled?: boolean;
}

export const SCOPES_INFO: Record<LicenseScope, ScopeInfo> = {
  cipher: {
    id: 'cipher',
    title: 'Расчет по шифру задания',
    description:
      'Разблокирует ввод собственного шифра, смену городов, конструкций стен, покрытий, окон, сохранение проектов и экспорт.',
    features: [
      'Ввод и расшифровка любого шифра задания (с фиксацией после «Рассчитать»)',
      'Выбор любого из 117 населенных пунктов РБ',
      'Смена конструкций наружных стен, совмещенных покрытий и оконных блоков',
      'Сохранение и загрузка вариантов в базу проектов',
      'Совместно с ключом подвала открывает скачивание отчёта Word (.docx)',
    ],
  },
  basement: {
    id: 'basement',
    title: 'Расчет подвала (СП 2.04.01-2020 Прил. К.1)',
    description:
      'Разблокирует изменение параметров и расчёт технического подполья, инженерных сетей (СО, ГВС, ТС) и теплопотерь в грунт.',
    features: [
      'Тепловой баланс технического подполья по Приложению К.1',
      'Учет тепловыделений трубопроводов отопления, ГВС и теплосетей',
      'Расчет приведенного сопротивления перекрытия над техподпольем (ПТП)',
      'Расчет теплопотерь по 4 расчетным зонам пола и цоколя',
      'Совместно с ключом шифра открывает скачивание отчёта Word (.docx)',
    ],
  },
};

export interface BuiltInKeyDef {
  scope: LicenseScope;
  code: string;
  hash: string;
  pairId: string;
  ownerName: string;
}

export const BUILT_IN_KEYS: BuiltInKeyDef[] = [
  {
    scope: 'cipher',
    code: 'CIPHER-DEMO-2026-X1',
    hash: 'a85f04f1a20ae6e8158bcbb4e0e66416025ed594c36f93f13dcd9afcaca8ac64',
    pairId: 'builtin-demo-1',
    ownerName: 'Встроенный демо #1',
  },
  {
    scope: 'basement',
    code: 'BASEMENT-DEMO-2026-B1',
    hash: '112863d63d6329df7371829b3e7a4124a3bff1150d2262518021a6cc84fe6153',
    pairId: 'builtin-demo-1',
    ownerName: 'Встроенный демо #1',
  },
  {
    scope: 'cipher',
    code: 'BNTU-CIPHER-PASS-7K',
    hash: '4ca58add106d5624fd35f406a8089ec3270edc670a63e32bb0a5fb8504f9ac0e',
    pairId: 'builtin-bntu-2',
    ownerName: 'Встроенный БНТУ #2',
  },
  {
    scope: 'basement',
    code: 'BNTU-BASEMENT-PASS-8Z',
    hash: '107183db1be81fc5adf4e5cab5fb8de63d0f6988021eef3a4ef7975ca9a66bd2',
    pairId: 'builtin-bntu-2',
    ownerName: 'Встроенный БНТУ #2',
  },
  {
    scope: 'cipher',
    code: 'CALC-MASTER-BY-99',
    hash: '78ac77a7893b9085eeffb7aa193ca086c6a73e40a45157d021200ae9353ecea9',
    pairId: 'builtin-master-3',
    ownerName: 'Встроенный #3',
  },
  {
    scope: 'basement',
    code: 'CELLAR-THERMAL-KEY-3',
    hash: 'b40c1eb7605c5d0a94f2e691c7c51d62f5872c4ec06d1fd99969f140574a22a4',
    pairId: 'builtin-master-3',
    ownerName: 'Встроенный #3',
  },
  {
    scope: 'cipher',
    code: 'STUDENT-PRO-CIPHER',
    hash: 'f4857b37a8ea8fe02522d8849d99d59a05ed979aa67be2c3759d3e46d33b9364',
    pairId: 'builtin-pro-4',
    ownerName: 'Встроенный PRO #4',
  },
  {
    scope: 'basement',
    code: 'BASEMENT-PRO-EXP-77',
    hash: '2dde03b66fef166308bf3ab5bc20bfc3ee030ec70454876eb7fe02074cf1e296',
    pairId: 'builtin-pro-4',
    ownerName: 'Встроенный PRO #4',
  },
  {
    scope: 'cipher',
    code: 'TEST-CIPHER',
    hash: 'a8029bd5f35464b657cd0895c0b6baba8b04dd7da10d7cfd2051832c733a219f',
    pairId: 'builtin-test-5',
    ownerName: 'Тестовый ключ #5',
  },
  {
    scope: 'basement',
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
export function generateLicenseKey(scope: LicenseScope): string {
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
  const prefix = scope === 'cipher' ? 'CIPH' : 'BASE';
  return `${prefix}-${randomGroup(4)}-${randomGroup(4)}-${randomGroup(4)}`;
}

export function generatePairId(): string {
  const bytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `pair_${Date.now().toString(36)}_${hex}`;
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
  const masterPairId = getMasterPairId();
  const merged = new Map<string, ManagedLicenseRecord>();

  // Сначала встроенные ключи (если ещё не переопределены)
  for (const b of BUILT_IN_KEYS) {
    const snap = snapshotsMap[b.hash];
    merged.set(b.hash, {
      keyHash: b.hash,
      keyCode: b.code,
      ownerName: b.ownerName,
      scope: b.scope,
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
      isMaster: Boolean(masterPairId && b.pairId === masterPairId),
      adminRevision: 0,
      source: 'local',
    });
  }

  for (const rec of Object.values(localMap)) {
    const snap = snapshotsMap[rec.keyHash];
    merged.set(rec.keyHash, {
      ...rec,
      archived: Boolean(rec.archived),
      isMaster:
        rec.isMaster !== undefined
          ? Boolean(rec.isMaster)
          : Boolean(masterPairId && rec.pairId === masterPairId),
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
  notes = ''
): Promise<{ cipher: ManagedLicenseRecord; basement: ManagedLicenseRecord }> {
  const cleanName = ownerName.trim().slice(0, 120) || 'Без имени';
  const cleanNotes = notes.trim().slice(0, 300);
  const pairId = generatePairId();
  const now = new Date().toISOString();

  const cipherCode = generateLicenseKey('cipher');
  const basementCode = generateLicenseKey('basement');
  const [cipherHash, basementHash] = await Promise.all([
    hashLicenseKey(cipherCode),
    hashLicenseKey(basementCode),
  ]);

  const cipherRec: ManagedLicenseRecord = {
    keyHash: cipherHash,
    keyCode: cipherCode,
    ownerName: cleanName,
    scope: 'cipher',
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

  const basementRec: ManagedLicenseRecord = {
    keyHash: basementHash,
    keyCode: basementCode,
    ownerName: cleanName,
    scope: 'basement',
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

  const map = readLocalAdminLicenses();
  map[cipherHash] = cipherRec;
  map[basementHash] = basementRec;
  writeLocalAdminLicenses(map);
  dispatchLicenseChangeEvent();
  return { cipher: cipherRec, basement: basementRec };
}

export function upsertLocalAdminLicense(record: ManagedLicenseRecord): void {
  const map = readLocalAdminLicenses();
  const now = new Date().toISOString();
  map[record.keyHash] = {
    ...record,
    archived: Boolean(record.archived),
    isMaster: Boolean(record.isMaster),
    updatedAt: now,
    source: 'local',
  };
  writeLocalAdminLicenses(map);

  // Если эта лицензия сейчас активна в текущем браузере — применить статус/снимок сразу
  const currentSession = getActiveLicenseSession(record.scope);
  if (currentSession && currentSession.keyHash === record.keyHash) {
    if (!record.active) {
      clearLicense(record.scope);
      return;
    }
    if (Boolean(currentSession.isMaster) !== Boolean(record.isMaster)) {
      const storage = getSafeStorage();
      if (storage) {
        storage.setItem(
          STORAGE_KEYS[record.scope],
          JSON.stringify({
            ...currentSession,
            isMaster: Boolean(record.isMaster),
            adminRevision: record.adminRevision,
          })
        );
      }
    }
    const snap = record.scope === 'cipher' ? record.cipherSnapshot : record.basementOverrides;
    if (record.isMaster) {
      clearCalculationLock('cipher');
      clearCalculationLock('basement');
    } else if (record.locked && snap) {
      saveKeySnapshot(record.keyHash, record.scope, snap, {
        locked: true,
        lockedAt: record.lockedAt ?? now,
        rawCipherPreview: record.rawCipherPreview,
      });
      writeActiveLockStorage(record.scope, snap, record.lockedAt ?? now);
    } else if (!record.locked) {
      clearSavedKeySnapshot(record.keyHash);
      clearCalculationLock(record.scope);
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
 * Назначение или снятие мастер-лицензии в локальном реестре (поддерживает и встроенные пары).
 * Мастер-лицензия открывает оба раздела без фиксации и без паролей на экспорт/слои.
 */
export function setLocalMasterPair(pairId: string | null): void {
  const storage = getSafeStorage();
  const map = readLocalAdminLicenses();
  const all = getAllLocalManagedLicenses();
  const now = new Date().toISOString();

  for (const keyHash of Object.keys(map)) {
    if (map[keyHash].isMaster && map[keyHash].pairId !== pairId) {
      map[keyHash] = {
        ...map[keyHash],
        isMaster: false,
        updatedAt: now,
      };
    }
  }

  if (pairId) {
    for (const rec of all) {
      if (rec.pairId === pairId) {
        map[rec.keyHash] = {
          ...(map[rec.keyHash] ?? rec),
          isMaster: true,
          updatedAt: now,
          source: 'local',
        };
      }
    }
  }

  writeLocalAdminLicenses(map);

  if (storage) {
    if (pairId) {
      storage.setItem(MASTER_PAIR_STORAGE_KEY, pairId);
    } else {
      storage.removeItem(MASTER_PAIR_STORAGE_KEY);
    }

    // Синхронизируем активные локальные сессии в текущем браузере
    for (const scope of ['cipher', 'basement'] as const) {
      const ses = getActiveLicenseSession(scope);
      if (ses && !ses.isCloud) {
        const rec = map[ses.keyHash];
        const nextMaster = Boolean(rec?.isMaster && rec.active !== false);
        if (Boolean(ses.isMaster) !== nextMaster) {
          storage.setItem(
            STORAGE_KEYS[scope],
            JSON.stringify({ ...ses, isMaster: nextMaster })
          );
        }
        if (nextMaster) {
          clearCalculationLock('cipher');
          clearCalculationLock('basement');
        }
      }
    }
  }

  dispatchLicenseChangeEvent();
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
    delete map[keyHash];
    writeLocalAdminLicenses(map);
    const session = getActiveLicenseSession(existing.scope);
    if (session && session.keyHash === keyHash) {
      clearLicense(existing.scope);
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

// --- Активная сессия лицензии в текущем браузере ---

export function getActiveLicenseSession(scope: LicenseScope): ActiveLicenseSession | null {
  const storage = getSafeStorage();
  if (!storage) return null;
  try {
    const item = storage.getItem(STORAGE_KEYS[scope]);
    if (!item) return null;
    const parsed = JSON.parse(item);
    if (parsed && parsed.active === true && typeof parsed.keyHash === 'string') {
      return parsed as ActiveLicenseSession;
    }
    return null;
  } catch {
    return null;
  }
}

export function getActiveKeyHash(scope: LicenseScope): string | null {
  return getActiveLicenseSession(scope)?.keyHash ?? null;
}

export function saveActiveLicenseSession(
  scope: LicenseScope,
  keyHash: string,
  extra?: { isCloud?: boolean; adminRevision?: number; isMaster?: boolean }
): void {
  const storage = getSafeStorage();
  if (!storage) return;
  const prev = getActiveLicenseSession(scope);
  const record: ActiveLicenseSession = {
    active: true,
    keyHash,
    scope,
    activatedAt: prev && prev.keyHash === keyHash ? prev.activatedAt : new Date().toISOString(),
    isCloud: extra?.isCloud ?? false,
    adminRevision: extra?.adminRevision ?? 0,
    isMaster: extra?.isMaster ?? false,
  };
  storage.setItem(STORAGE_KEYS[scope], JSON.stringify(record));
  dispatchLicenseChangeEvent();
}

function isSessionMaster(
  session: ActiveLicenseSession | null,
  localMap: Record<string, ManagedLicenseRecord>,
  masterPairId: string | null
): boolean {
  if (!session) return false;
  const localRec = localMap[session.keyHash];
  if (localRec && localRec.active === false) {
    return false;
  }
  if (session.isMaster === true) {
    return true;
  }
  if (localRec?.isMaster === true) {
    return true;
  }
  if (masterPairId && !session.isCloud) {
    if (localRec) {
      return localRec.isMaster !== false && localRec.pairId === masterPairId;
    }
    const builtIn = BUILT_IN_KEYS.find((b) => b.hash === session.keyHash);
    if (builtIn && builtIn.pairId === masterPairId) {
      return true;
    }
  }
  return false;
}

/**
 * Проверка, активна ли в текущей сессии мастер-лицензия (без каких-либо ограничений)
 */
export function isMasterLicenseActive(): boolean {
  const localMap = readLocalAdminLicenses();
  const masterPairId = getMasterPairId();
  return (
    isSessionMaster(getActiveLicenseSession('cipher'), localMap, masterPairId) ||
    isSessionMaster(getActiveLicenseSession('basement'), localMap, masterPairId)
  );
}

/**
 * Проверка, активирована ли лицензия для указанной области
 */
export function isLicenseActive(scope: LicenseScope): boolean {
  if (isMasterLicenseActive()) {
    return true;
  }
  const session = getActiveLicenseSession(scope);
  if (!session) return false;
  const localMap = readLocalAdminLicenses();
  const localRec = localMap[session.keyHash];
  if (localRec && localRec.active === false) {
    return false;
  }
  return true;
}

/**
 * Проверка, открыт ли доступ к отчёту Word (требуются ОБА ключа: шифр и подвал, либо мастер-лицензия)
 */
export function isWordExportLicensed(status?: LicenseStatus): boolean {
  if (!status && isMasterLicenseActive()) return true;
  const s = status ?? getLicenseStatus();
  return Boolean(s.cipher && s.basement);
}

/**
 * Получение текущего статуса всех лицензий
 */
export function getLicenseStatus(): LicenseStatus {
  if (isMasterLicenseActive()) {
    return { cipher: true, basement: true };
  }
  return {
    cipher: isLicenseActive('cipher'),
    basement: isLicenseActive('basement'),
  };
}

function writeActiveLockStorage<T>(scope: LicenseScope, snapshot: T, lockedAt?: string): void {
  const storage = getSafeStorage();
  if (!storage) return;
  const record = {
    locked: true,
    scope,
    lockedAt: lockedAt || new Date().toISOString(),
    snapshot,
  };
  storage.setItem(LOCK_STORAGE_KEYS[scope], JSON.stringify(record));
}

/**
 * Локальная активация лицензии по ключу (с восстановлением ранее зафиксированного расчёта!)
 */
export async function activateLicense(
  scope: LicenseScope,
  rawKey: string
): Promise<ActivationResult> {
  const trimmed = rawKey.trim();
  if (!trimmed) {
    return { success: false, message: 'Пожалуйста, введите ключ активации.' };
  }

  const computedHash = await hashLicenseKey(trimmed);
  const localMap = readLocalAdminLicenses();
  const localRec = localMap[computedHash];
  const builtInRec = BUILT_IN_KEYS.find((b) => b.hash === computedHash);
  const masterPairId = getMasterPairId();
  const keyPairId = localRec?.pairId ?? builtInRec?.pairId ?? null;
  const isKeyMaster = Boolean(
    localRec?.isMaster === true ||
      (masterPairId && keyPairId && keyPairId === masterPairId && localRec?.isMaster !== false)
  );

  // Если ключ есть в локальном админ-реестре
  if (localRec) {
    if (!localRec.active) {
      return {
        success: false,
        disabled: true,
        message: 'Эта лицензия отключена администратором. Обратитесь к администратору.',
      };
    }
    if (localRec.scope !== scope && !isKeyMaster) {
      return {
        success: false,
        message: `Этот ключ предназначен для области «${SCOPES_INFO[localRec.scope].title}», а не «${SCOPES_INFO[scope].title}».`,
      };
    }
  } else if (!VALID_HASHES[scope].has(computedHash)) {
    if (!(builtInRec && isKeyMaster)) {
      return {
        success: false,
        message: `Неверный ключ для области «${SCOPES_INFO[scope].title}». Проверьте правильность ввода символов.`,
      };
    }
  }

  const targetScope: LicenseScope = localRec?.scope ?? builtInRec?.scope ?? scope;

  try {
    if (isKeyMaster) {
      clearCalculationLock('cipher');
      clearCalculationLock('basement');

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
      });

      return {
        success: true,
        keyHash: computedHash,
        activatedScope: targetScope,
        restored: false,
        locked: false,
        isMaster: true,
        message:
          'Мастер-лицензия активирована! Открыт полный доступ к шифру, подвалу, слоям, Word и Excel без ограничений и фиксации.',
      };
    }

    // Проверяем, был ли ранее зафиксирован расчёт за этим ключом!
    const vaultEntry = getSavedKeySnapshot<unknown>(computedHash);
    const adminSnap =
      scope === 'cipher' ? localRec?.cipherSnapshot ?? null : localRec?.basementOverrides ?? null;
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
        scope,
        restoredSnapshot,
        localRec?.lockedAt ?? vaultEntry?.lockedAt ?? undefined
      );
      saveKeySnapshot(computedHash, scope, restoredSnapshot, {
        locked: true,
        lockedAt: localRec?.lockedAt ?? vaultEntry?.lockedAt ?? undefined,
        rawCipherPreview: localRec?.rawCipherPreview ?? vaultEntry?.rawCipherPreview,
      });
    } else {
      clearCalculationLock(scope);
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

    saveActiveLicenseSession(scope, computedHash, {
      isCloud: false,
      adminRevision: localRec?.adminRevision ?? 0,
      isMaster: false,
    });

    if (isLocked && restoredSnapshot) {
      return {
        success: true,
        keyHash: computedHash,
        activatedScope: scope,
        restored: true,
        locked: true,
        isMaster: false,
        cipherSnapshot: scope === 'cipher' ? (restoredSnapshot as DecodedCipher) : undefined,
        basementOverrides:
          scope === 'basement' ? (restoredSnapshot as Partial<CalculationOverrides>) : undefined,
        message:
          scope === 'cipher'
            ? 'Ключ повторно активирован! Восстановлен ранее зафиксированный шифр расчёта.'
            : 'Ключ подвала повторно активирован! Восстановлены ранее зафиксированные параметры подвала.',
      };
    }

    return {
      success: true,
      keyHash: computedHash,
      activatedScope: scope,
      restored: false,
      locked: false,
      isMaster: false,
      cipherSnapshot: scope === 'cipher' ? (adminSnap as DecodedCipher | null) : undefined,
      basementOverrides:
        scope === 'basement' ? (adminSnap as Partial<CalculationOverrides> | null) : undefined,
      message: `Ключ успешно активирован! Доступ к разделу «${SCOPES_INFO[scope].title}» открыт.`,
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
export function isCalculationLocked(scope: LicenseScope): boolean {
  const storage = getSafeStorage();
  if (!storage) return false;
  try {
    const item = storage.getItem(LOCK_STORAGE_KEYS[scope]);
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
export function getLockedSnapshot<T>(scope: LicenseScope): T | null {
  const storage = getSafeStorage();
  if (!storage) return null;
  try {
    const item = storage.getItem(LOCK_STORAGE_KEYS[scope]);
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
  rawCipherPreview?: string
): void {
  if (isMasterLicenseActive()) {
    return;
  }
  try {
    const now = new Date().toISOString();
    writeActiveLockStorage(scope, snapshot, now);

    const activeHash = getActiveKeyHash(scope);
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
export function clearCalculationLock(scope: LicenseScope): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    storage.removeItem(LOCK_STORAGE_KEYS[scope]);
  } catch (err) {
    console.error('Ошибка сброса фиксации расчета:', err);
  }
}

/**
 * Выход/сброс активного ключа в текущей сессии.
 * ВАЖНО: ранее зафиксированный шифр остаётся привязанным к хешу ключа,
 * поэтому при повторном вводе того же ключа восстановится прежний шифр!
 */
export function clearLicense(scope: LicenseScope): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    storage.removeItem(STORAGE_KEYS[scope]);
    storage.removeItem(LOCK_STORAGE_KEYS[scope]);
    dispatchLicenseChangeEvent();
  } catch (err) {
    console.error('Ошибка удаления ключа лицензии:', err);
  }
}

/**
 * Сброс всех лицензий текущей сессии
 */
export function clearAllLicenses(): void {
  clearLicense('cipher');
  clearLicense('basement');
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
    if (
      e.key === STORAGE_KEYS.cipher ||
      e.key === STORAGE_KEYS.basement ||
      e.key === LOCAL_ADMIN_LICENSES_KEY ||
      e.key === MASTER_PAIR_STORAGE_KEY
    ) {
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
