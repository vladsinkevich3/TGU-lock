/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Облачный реестр лицензий на базе Firebase Firestore:
 * - Единые ключи с гранулярными правами на 5 расчётов (enabledCalculations)
 * - До 3 независимых мастер-лицензий на каждое из 3 приложений (masterApps)
 * - Изолированное хранение контактов (telegram, phone) только в admin_licenses
 * - Курсорная пагинация по documentId() без ограничения в 200 записей
 */

import {
  collection,
  doc,
  documentId,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  startAfter,
  increment,
  writeBatch,
  updateDoc,
  Timestamp,
} from 'firebase/firestore';
import {
  db,
  auth,
  isSignedInAdmin,
  OperationType,
  handleFirestoreError,
  isPermissionOrOfflineError,
} from '../firebase';
import type { DecodedCipher, CalculationOverrides } from './decodeCipher';
import {
  ALL_CALCULATION_KEYS,
  ALL_MODULE_IDS,
  APP_DEFINITIONS,
  APP_LIST,
  AllowedModulesMap,
  AppId,
  BUILT_IN_KEYS,
  CALCULATION_DEFINITIONS,
  CURRENT_APP_SUBJECT,
  CreateUnifiedLicenseParams,
  EnabledCalculationsMap,
  LicenseScope,
  LicenseSubject,
  MAX_MASTER_KEYS_PER_APP,
  MAX_MASTER_KEYS_PER_SUBJECT,
  ManagedLicenseRecord,
  RemoteLicenseUpdatePayload,
  SCOPES_INFO,
  SUBJECTS_INFO,
  VALID_HASHES,
  ActivationResult,
  activateLicense as activateLicenseLocal,
  appIdToLegacySubject,
  clearAllLicenses,
  clearCalculationLock,
  clearLicense,
  clearSavedKeySnapshot,
  dispatchLicenseChangeEvent,
  enabledCalculationsToAllowedModules,
  formatCalculationsSummary,
  formatWrongSubjectMessage,
  generateLicenseKey,
  generatePairId,
  generateUnifiedLicenseKey,
  generateUnifiedPairId,
  getActiveLicenseSession,
  getSavedKeySnapshot,
  hasAnyAccessForApp,
  hashLicenseKey,
  inferEnabledCalculationsFromLegacy,
  inferSubjectFromKeyCode,
  inferSubjectFromPairId,
  isMasterForApp,
  isSingleKeySubject,
  isValidLicenseSubject,
  lockCalculation,
  mapScopeToCalculationKey,
  normalizeAllowedModules,
  normalizeEnabledCalculations,
  normalizeMasterApps,
  saveActiveLicenseSession,
  saveKeySnapshot,
  stripUndefinedDeep,
  subjectToAppId,
  validateLicenseContacts,
} from './license';




// CENTRAL_CLOUDFLARE_CLIENT_V1
interface CentralHubJsonConfig {
  provider?: string;
  workerUrl?: string;
  hybridLegacySupport?: boolean;
}

const CENTRAL_HUB_CONFIG_GLOB = import.meta.glob<{ default?: CentralHubJsonConfig }>(
  ['../central-hub-config.json', '../../central-hub-config.json', '/central-hub-config.json'],
  { eager: true }
);

const KNOWN_LEGACY_KEY_HASHES = new Set<string>([
  'a85f04f1a20ae6e8158bcbb4e0e66416025ed594c36f93f13dcd9afcaca8ac64', '112863d63d6329df7371829b3e7a4124a3bff1150d2262518021a6cc84fe6153', '4ca58add106d5624fd35f406a8089ec3270edc670a63e32bb0a5fb8504f9ac0e', '107183db1be81fc5adf4e5cab5fb8de63d0f6988021eef3a4ef7975ca9a66bd2', '78ac77a7893b9085eeffb7aa193ca086c6a73e40a45157d021200ae9353ecea9', 'b40c1eb7605c5d0a94f2e691c7c51d62f5872c4ec06d1fd99969f140574a22a4', 'f4857b37a8ea8fe02522d8849d99d59a05ed979aa67be2c3759d3e46d33b9364', '2dde03b66fef166308bf3ab5bc20bfc3ee030ec70454876eb7fe02074cf1e296',
]);

export function getCentralCloudflareConfig(): { workerUrl: string; hybridLegacySupport: boolean } {
  let cfg: CentralHubJsonConfig | null = null;
  for (const key of Object.keys(CENTRAL_HUB_CONFIG_GLOB)) {
    const mod = CENTRAL_HUB_CONFIG_GLOB[key];
    const candidate =
      mod && typeof mod === 'object'
        ? mod.default ?? (mod as unknown as CentralHubJsonConfig)
        : null;
    if (
      candidate &&
      typeof candidate === 'object' &&
      ('workerUrl' in candidate || 'provider' in candidate)
    ) {
      cfg = candidate;
      break;
    }
  }
  const rawUrl =
    (typeof cfg?.workerUrl === 'string' && cfg.workerUrl.trim()
      ? cfg.workerUrl.trim().replace(/\/+$/, '')
      : '') ||
    (typeof import.meta !== 'undefined' &&
    typeof (import.meta as any).env?.VITE_CLOUDFLARE_WORKER_URL === 'string' &&
    (import.meta as any).env.VITE_CLOUDFLARE_WORKER_URL.trim()
      ? (import.meta as any).env.VITE_CLOUDFLARE_WORKER_URL.trim().replace(/\/+$/, '')
      : '') ||
    'https://license-core-api.vladsinkevich4.workers.dev';
  const hybridLegacySupport =
    typeof cfg?.hybridLegacySupport === 'boolean'
      ? cfg.hybridLegacySupport
      : true;
  return { workerUrl: rawUrl, hybridLegacySupport };
}

// Сессия администратора ЕЦУЛ (Cloudflare D1) в рамках текущей вкладки браузера
const CF_ADMIN_TOKEN_STORAGE_KEY = 'cf_hub_admin_token_v1';
let _cfAdminToken: string | null = (() => {
  try {
    if (typeof window !== 'undefined') {
      const urlObj = new URL(window.location.href);
      const qToken = urlObj.searchParams.get('adminToken');
      if (qToken) {
        sessionStorage.setItem(CF_ADMIN_TOKEN_STORAGE_KEY, qToken);
        urlObj.searchParams.delete('adminToken');
        try {
          window.history.replaceState(null, '', urlObj.toString());
        } catch {
          // ignore history errors
        }
        return qToken;
      }
    }
    return typeof sessionStorage !== 'undefined'
      ? sessionStorage.getItem(CF_ADMIN_TOKEN_STORAGE_KEY)
      : null;
  } catch {
    return null;
  }
})();
const _cfAdminListeners = new Set<(signedIn: boolean) => void>();
const _cfAdminDataListeners = new Set<() => void>();

export function isCloudflareAdminSignedIn(): boolean {
  return Boolean(_cfAdminToken);
}

export function getCloudflareAdminToken(): string | null {
  return _cfAdminToken;
}

export function storeCloudflareAdminToken(token: string): void {
  const clean = token.trim();
  _cfAdminToken = clean || null;
  try {
    if (typeof sessionStorage !== 'undefined') {
      if (clean) sessionStorage.setItem(CF_ADMIN_TOKEN_STORAGE_KEY, clean);
      else sessionStorage.removeItem(CF_ADMIN_TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore
  }
  _cfAdminListeners.forEach((fn) => {
    try {
      fn(Boolean(_cfAdminToken));
    } catch {
      // ignore
    }
  });
  if (clean) notifyCloudflareAdminDataRefresh();
}

export function subscribeCloudflareAdminSession(cb: (signedIn: boolean) => void): () => void {
  _cfAdminListeners.add(cb);
  cb(isCloudflareAdminSignedIn());
  return () => {
    _cfAdminListeners.delete(cb);
  };
}

export function subscribeCloudflareAdminDataChanges(cb: () => void): () => void {
  _cfAdminDataListeners.add(cb);
  const onDomRefresh = () => cb();
  if (typeof window !== 'undefined') {
    window.addEventListener('cf_hub_admin_data_refresh', onDomRefresh);
  }
  return () => {
    _cfAdminDataListeners.delete(cb);
    if (typeof window !== 'undefined') {
      window.removeEventListener('cf_hub_admin_data_refresh', onDomRefresh);
    }
  };
}

export function notifyCloudflareAdminDataRefresh(): void {
  _cfAdminDataListeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // ignore
    }
  });
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('cf_hub_admin_data_refresh'));
  }
}

export function notifyCloudflareLicenseUpdated(keyHash?: string): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('cf_hub_license_updated', { detail: { keyHash } }));
  }
}

export function subscribeCloudflareLicenseUpdated(
  keyHash: string | null | undefined,
  cb: () => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (ev: Event) => {
    const customEv = ev as CustomEvent<{ keyHash?: string }>;
    if (!keyHash || !customEv.detail?.keyHash || customEv.detail.keyHash === keyHash) {
      cb();
    }
  };
  window.addEventListener('cf_hub_license_updated', handler);
  return () => window.removeEventListener('cf_hub_license_updated', handler);
}

export async function loginCentralCloudflareAdmin(
  password: string
): Promise<{ success: boolean; message?: string }> {
  const { workerUrl } = getCentralCloudflareConfig();
  if (!workerUrl) return { success: false, message: 'Cloudflare Worker URL не настроен.' };
  try {
    const res = await fetch(`${workerUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ password }),
    });
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { error?: string };
      return { success: false, message: err?.error || `Ошибка входа (HTTP ${res.status})` };
    }
    const data = (await res.json()) as { token?: string };
    if (data?.token) {
      storeCloudflareAdminToken(data.token);
      return { success: true };
    }
    return { success: false, message: 'Токен администратора не получен.' };
  } catch (e) {
    return {
      success: false,
      message:
        e instanceof Error && !e.message.includes('Failed to fetch')
          ? e.message
          : 'Ошибка сети при подключении к серверу ЕЦУЛ (Cloudflare Worker).',
    };
  }
}

export function logoutCentralCloudflareAdmin(): void {
  storeCloudflareAdminToken('');
}

export async function cfAdminRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const { workerUrl } = getCentralCloudflareConfig();
  if (!workerUrl) throw new Error('Cloudflare Worker URL не настроен.');
  if (!_cfAdminToken) throw new Error('ADMIN_CF_AUTH_REQUIRED: Требуется вход администратора ЕЦУЛ.');
  const headers = new Headers(init?.headers);
  headers.set('Authorization', `Bearer ${_cfAdminToken}`);
  if (!headers.has('Accept')) headers.set('Accept', 'application/json');
  if (init?.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');

  let res: Response;
  try {
    res = await fetch(`${workerUrl}${path}`, {
      cache: 'no-store',
      ...init,
      headers,
    });
  } catch {
    throw new Error('Ошибка сети при подключении к серверу ЕЦУЛ (Cloudflare Worker).');
  }
  if (res.status === 401) {
    logoutCentralCloudflareAdmin();
    throw new Error('ADMIN_CF_AUTH_REQUIRED: Сессия администратора ЕЦУЛ истекла. Введите пароль снова.');
  }
  if (!res.ok) {
    const errData = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errData?.error || `HTTP ${res.status}: Ошибка операции ЕЦУЛ`);
  }
  return res.json() as Promise<T>;
}

export function buildManagedLicenseFromCloudflare(
  raw: Record<string, unknown>,
  fallbackAppId = 'thermophysics'
): any {
  const keyHash = String(raw.keyHash || raw.key_hash || '');
  const masterApps = Array.isArray(raw.masterApps) ? raw.masterApps : [];
  const enabledCalculations =
    raw.enabledCalculations && typeof raw.enabledCalculations === 'object'
      ? raw.enabledCalculations
      : {};
  const scopeRaw = raw.scope === 'basement' ? 'basement' : 'cipher';
  const subjectRaw =
    typeof raw.subject === 'string' && raw.subject
      ? raw.subject
      : fallbackAppId === 'ecology'
      ? 'ecology'
      : fallbackAppId === 'tgu'
      ? 'tgu'
      : 'teplofiz';
  return {
    keyHash,
    keyCode: String(raw.keyCode || raw.key_code || `${keyHash.slice(0, 12).toUpperCase()}...`),
    ownerName: String(raw.ownerName || raw.owner_name || 'Пользователь'),
    telegram: typeof raw.telegram === 'string' ? raw.telegram : '',
    phone: typeof raw.phone === 'string' ? raw.phone : '',
    scope: scopeRaw,
    subject: subjectRaw,
    pairId: String(raw.pairId || raw.pair_id || keyHash.slice(0, 12)),
    active: raw.active !== false && raw.active !== 0,
    activated: Boolean(raw.activated),
    activatedAt: raw.activatedAt ?? raw.activated_at ?? null,
    locked: Boolean(raw.locked),
    lockedAt: raw.lockedAt ?? raw.locked_at ?? null,
    rawCipherPreview: String(raw.rawCipherPreview || raw.raw_cipher_preview || ''),
    cipherSnapshot: raw.cipherSnapshot ?? raw.cipher_snapshot ?? null,
    basementOverrides: raw.basementOverrides ?? raw.basement_overrides ?? null,
    notes: typeof raw.notes === 'string' ? raw.notes : '',
    isBuiltIn: Boolean(raw.isBuiltIn ?? raw.is_built_in),
    archived: Boolean(raw.archived),
    isMaster: Boolean(raw.isMaster) || masterApps.length > 0,
    masterApps,
    enabledCalculations,
    autoApproveChangeRequests: Boolean(
      raw.autoApproveChangeRequests ?? raw.auto_approve_change_requests
    ),
    lastAppId:
      typeof (raw.lastAppId ?? raw.last_app_id) === 'string'
        ? String(raw.lastAppId ?? raw.last_app_id)
        : null,
    adminRevision: Number(raw.adminRevision ?? raw.admin_revision ?? 0),
    auditLog: Array.isArray(raw.auditLog) ? raw.auditLog : [],
    createdAt: raw.createdAt ?? raw.created_at ?? null,
    updatedAt: raw.updatedAt ?? raw.updated_at ?? null,
    source: 'cloud',
  };
}

export function buildClientChangeRequestFromCloudflare(raw: Record<string, unknown>): any {
  const statusRaw = String(raw.status || 'pending');
  const changesArr = Array.isArray(raw.requestedChanges)
    ? raw.requestedChanges
    : Array.isArray(raw.changes)
    ? raw.changes
    : [];
  const mappedChanges = changesArr.map((c: any) => ({
    fieldKey: String(c?.fieldKey || 'custom'),
    fieldLabel: String(c?.fieldLabel || 'Параметр'),
    currentValue: String(c?.currentValue || ''),
    requestedValue: String(c?.targetValue ?? c?.requestedValue ?? ''),
    targetValue: String(c?.targetValue ?? c?.requestedValue ?? ''),
    isCustomProposal: Boolean(c?.isCustomProposal || c?.fieldKey === 'custom'),
  }));
  return {
    id: String(raw.id || ''),
    appId: String(raw.appId || raw.app_id || 'thermophysics'),
    scope: raw.scope === 'basement' ? 'basement' : 'cipher',
    pairId: raw.pairId ?? raw.pair_id ?? null,
    keyHash: raw.keyHash ?? raw.key_hash ?? null,
    keyPreview: raw.keyPreview ?? raw.key_preview ?? null,
    requesterName: String(raw.requesterName || raw.requester_name || 'Пользователь'),
    requesterContact: String(
      raw.requesterContact ||
        [raw.telegram, raw.phone].filter(Boolean).join(' · ') ||
        ''
    ),
    telegram: String(raw.telegram || ''),
    phone: String(raw.phone || ''),
    comment: String(raw.message || raw.comment || ''),
    message: String(raw.message || raw.comment || ''),
    requestedCalculations: Array.isArray(raw.requestedCalculations) ? raw.requestedCalculations : [],
    requestedChanges: mappedChanges,
    changes: mappedChanges,
    status: statusRaw,
    autoApproved: Boolean(raw.autoApproved),
    adminComment: typeof raw.adminNote === 'string' ? raw.adminNote : String(raw.adminComment || ''),
    adminNote: typeof raw.adminNote === 'string' ? raw.adminNote : String(raw.adminComment || ''),
    resolvedBy: raw.reviewedBy ?? raw.resolvedBy ?? undefined,
    reviewedBy: raw.reviewedBy ?? raw.resolvedBy ?? undefined,
    resolvedAt: raw.reviewedAt ?? raw.resolvedAt ?? null,
    reviewedAt: raw.reviewedAt ?? raw.resolvedAt ?? null,
    createdAt: raw.createdAt ?? raw.created_at ?? new Date().toISOString(),
    source: 'cloud',
  };
}

// Административные функции для работы с D1 напрямую из клиентских приложений
export async function fetchAdminCloudflareLicenses(): Promise<{ licenses: any[]; masterKeys: any }> {
  return cfAdminRequest<{ licenses: any[]; masterKeys: any }>('/api/admin/licenses');
}

export async function postAdminCloudflareCreateLicense(payload: any): Promise<any> {
  const res = await cfAdminRequest('/api/admin/licenses', { method: 'POST', body: JSON.stringify(payload) });
  notifyCloudflareAdminDataRefresh();
  return res;
}

export async function postAdminCloudflareImportLicenses(licenses: any[]): Promise<any> {
  const res = await cfAdminRequest('/api/admin/licenses/import', { method: 'POST', body: JSON.stringify({ licenses }) });
  notifyCloudflareAdminDataRefresh();
  return res;
}

export async function postAdminCloudflareBulkActive(hashes: string[], active: boolean): Promise<any> {
  const res = await cfAdminRequest('/api/admin/licenses/bulk-active', {
    method: 'POST',
    body: JSON.stringify({ keyHashes: hashes, hashes, active }),
  });
  notifyCloudflareAdminDataRefresh();
  return res;
}

export async function postAdminCloudflareBulkArchive(hashes: string[], archived: boolean): Promise<any> {
  const res = await cfAdminRequest('/api/admin/licenses/bulk-archive', {
    method: 'POST',
    body: JSON.stringify({ keyHashes: hashes, hashes, archived }),
  });
  notifyCloudflareAdminDataRefresh();
  return res;
}

export async function postAdminCloudflareBulkDelete(hashes: string[]): Promise<any> {
  const res = await cfAdminRequest('/api/admin/licenses/bulk-delete', {
    method: 'POST',
    body: JSON.stringify({ keyHashes: hashes, hashes }),
  });
  notifyCloudflareAdminDataRefresh();
  return res;
}

export async function patchAdminCloudflareLicense(keyHash: string, payload: any): Promise<any> {
  const res = await cfAdminRequest(`/api/admin/licenses/${encodeURIComponent(keyHash)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  notifyCloudflareAdminDataRefresh();
  notifyCloudflareLicenseUpdated(keyHash);
  return res;
}

export async function postAdminCloudflareSetMasters(appId: string, hashes: string[]): Promise<any> {
  const res = await cfAdminRequest('/api/admin/masters', { method: 'POST', body: JSON.stringify({ appId, hashes }) });
  notifyCloudflareAdminDataRefresh();
  return res;
}

export async function fetchAdminCloudflareChangeRequests(): Promise<any[]> {
  const data = await cfAdminRequest<{ requests?: any[]; changeRequests?: any[] }>('/api/admin/change-requests');
  return data.requests ?? data.changeRequests ?? [];
}

export async function patchAdminCloudflareChangeRequest(
  id: string,
  status: string,
  adminNote?: string,
  applyChanges = false
): Promise<any> {
  const mappedStatus = status === 'resolved' ? 'approved' : status;
  const res = await cfAdminRequest(`/api/admin/change-requests/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify({ status: mappedStatus, adminNote, applyChanges }),
  });
  notifyCloudflareAdminDataRefresh();
  return res;
}

export async function deleteAdminCloudflareChangeRequest(id: string): Promise<any> {
  const res = await cfAdminRequest(`/api/admin/change-requests/${encodeURIComponent(id)}`, { method: 'DELETE' });
  notifyCloudflareAdminDataRefresh();
  return res;
}

export async function fetchAdminCloudflareChangeLogs(): Promise<any[]> {
  const data = await cfAdminRequest<{ logs?: any[] }>('/api/admin/change-logs');
  return data.logs || [];
}

export async function postAdminCloudflareManualChangeLog(payload: any): Promise<any> {
  const res = await cfAdminRequest('/api/admin/change-logs', { method: 'POST', body: JSON.stringify(payload) });
  notifyCloudflareAdminDataRefresh();
  return res;
}

export async function deleteAdminCloudflareChangeLog(id: string): Promise<any> {
  const res = await cfAdminRequest(`/api/admin/change-logs/${encodeURIComponent(id)}`, { method: 'DELETE' });
  notifyCloudflareAdminDataRefresh();
  return res;
}

export async function putAdminCloudflareCreatorContact(contact: any): Promise<any> {
  const res = await cfAdminRequest('/api/admin/settings/creator_contact', {
    method: 'PUT',
    body: JSON.stringify({ value: contact }),
  });
  notifyCloudflareAdminDataRefresh();
  return res;
}

export async function fetchPublicCloudflareCreatorContact(): Promise<any | null> {
  const { workerUrl } = getCentralCloudflareConfig();
  if (!workerUrl) return null;
  try {
    const res = await fetch(`${workerUrl}/api/settings/public`, { cache: 'no-store' });
    if (!res.ok) return null;
    const data = (await res.json()) as { creatorContact?: any; creator_contact?: any };
    return data?.creatorContact ?? data?.creator_contact ?? null;
  } catch {
    return null;
  }
}

async function fetchCloudflareLicenseDoc(keyHash: string): Promise<{
  configured: boolean;
  exists: boolean;
  license: Record<string, unknown> | null;
}> {
  const { workerUrl } = getCentralCloudflareConfig();
  if (!workerUrl) {
    return { configured: false, exists: false, license: null };
  }
  let res: Response;
  try {
    res = await fetch(`${workerUrl}/api/licenses/${encodeURIComponent(keyHash)}`, {
      method: 'GET',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
  } catch {
    throw new Error('Ошибка сети при обращении к ЕЦУЛ (Cloudflare Worker).');
  }
  if (res.status === 404) {
    return { configured: true, exists: false, license: null };
  }
  if (!res.ok) {
    throw new Error(`Cloudflare Worker HTTP ${res.status}`);
  }
  const data = (await res.json()) as {
    exists?: boolean;
    license?: Record<string, unknown> | null;
  };
  return {
    configured: true,
    exists: Boolean(data?.exists && data?.license),
    license: data?.license ?? null,
  };
}

async function postCloudflareClientUpdate(
  keyHash: string,
  payload: Record<string, unknown>
): Promise<boolean> {
  const { workerUrl } = getCentralCloudflareConfig();
  if (!workerUrl) return false;
  try {
    const res = await fetch(
      `${workerUrl}/api/licenses/${encodeURIComponent(keyHash)}/client-update`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(payload),
      }
    );
    if (res.ok) {
      notifyCloudflareLicenseUpdated(keyHash);
    }
    return res.ok;
  } catch {
    return false;
  }
}

async function postCloudflareChangeRequest(
  payload: Record<string, unknown>
): Promise<{
  configured: boolean;
  ok: boolean;
  id?: string;
  status?: string;
  autoApproved?: boolean;
  adminNote?: string;
}> {
  const { workerUrl } = getCentralCloudflareConfig();
  if (!workerUrl) return { configured: false, ok: false };
  let res: Response;
  try {
    res = await fetch(`${workerUrl}/api/change-requests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch {
    return { configured: true, ok: false };
  }
  if (!res.ok) {
    return { configured: true, ok: false };
  }
  const data = (await res.json()) as {
    id?: string;
    status?: string;
    autoApproved?: boolean;
    adminNote?: string;
  };
  return {
    configured: true,
    ok: true,
    id: data.id,
    status: data.status,
    autoApproved: Boolean(data.autoApproved),
    adminNote: data.adminNote,
  };
}
// END_CENTRAL_CLOUDFLARE_CLIENT_V1

const LICENSES_COL = 'licenses';
const ADMIN_LICENSES_COL = 'admin_licenses';
const FIRESTORE_PAGE_SIZE = 200;

interface CloudLicenseStateDoc {
  keyHash: string;
  scope: LicenseScope;
  subject?: LicenseSubject;
  pairId: string;
  active: boolean;
  activated: boolean;
  activatedAt?: Timestamp | null;
  locked: boolean;
  lockedAt?: Timestamp | null;
  rawCipherPreview?: string;
  cipherSnapshot?: DecodedCipher | null;
  basementOverrides?: Partial<CalculationOverrides> | null;
  isMaster?: boolean;
  masterApps?: AppId[];
  enabledCalculations?: Partial<EnabledCalculationsMap>;
  allowedModules?: Partial<AllowedModulesMap>;
  adminRevision: number;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

interface CloudAdminLicenseMetaDoc {
  keyHash: string;
  keyCode: string;
  ownerName: string;
  telegram?: string;
  phone?: string;
  scope: LicenseScope;
  subject?: LicenseSubject;
  pairId: string;
  active: boolean;
  notes?: string;
  isBuiltIn?: boolean;
  archived?: boolean;
  isMaster?: boolean;
  masterApps?: AppId[];
  enabledCalculations?: Partial<EnabledCalculationsMap>;
  allowedModules?: Partial<AllowedModulesMap>;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

function tsToIso(val?: Timestamp | null): string | null {
  if (!val) return null;
  if (typeof (val as Timestamp).toDate === 'function') {
    return (val as Timestamp).toDate().toISOString();
  }
  return null;
}

function areCalcMapsEqual(
  a?: EnabledCalculationsMap | null,
  b?: EnabledCalculationsMap | null
): boolean {
  if (!a || !b) return a === b;
  return ALL_CALCULATION_KEYS.every((k) => Boolean(a[k]) === Boolean(b[k]));
}

function areAllowedModulesEqual(
  a?: AllowedModulesMap | null,
  b?: AllowedModulesMap | null
): boolean {
  if (!a || !b) return a === b;
  return ALL_MODULE_IDS.every((m) => Boolean(a[m]) === Boolean(b[m]));
}

function areAppArraysEqual(a?: readonly AppId[] | null, b?: readonly AppId[] | null): boolean {
  const sa = [...(a || [])].sort().join(',');
  const sb = [...(b || [])].sort().join(',');
  return sa === sb;
}

function resolveRecordSubject(
  enabledCalculations: EnabledCalculationsMap,
  masterApps: AppId[],
  explicitSubject?: string | null,
  keyCode?: string | null,
  pairId?: string | null
): LicenseSubject {
  if (explicitSubject && isValidLicenseSubject(explicitSubject)) {
    return explicitSubject;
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

/**
 * Активация ключа (единого UNI-... или старого) с проверкой в Firebase Firestore:
 * - Проверяет active !== false
 * - Проверяет enabledCalculations и masterApps для текущего приложения
 * - Восстанавливает зафиксированный шифр/вариант/подвал
 * - При недоступности облака проверяет встроенные и локальные ключи
 */
export async function activateLicenseWithCloud(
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
  const keyHash = await hashLicenseKey(trimmed);
  // CENTRAL_CF_ACTIVATE_PROBE_V1: сначала проверяем ключ в Едином Центре (Cloudflare Workers + D1)
  const _cfCfg = getCentralCloudflareConfig();
  let _cfSnap: { exists: () => boolean; data: () => CloudLicenseStateDoc } | null = null;
  let _cfOnline = false;
  let _cfError: string | null = null;
  if (_cfCfg.workerUrl) {
    try {
      const _cfRes = await fetchCloudflareLicenseDoc(keyHash);
      if (_cfRes.configured) {
        if (_cfRes.exists && _cfRes.license) {
          _cfOnline = true;
          _cfSnap = {
            exists: () => true,
            data: () => _cfRes.license as unknown as CloudLicenseStateDoc,
          };
        } else {
          if (_cfCfg.hybridLegacySupport) {
            const _legacyAttempt = await activateLicenseLocal(scope, trimmed, expectedSubject);
            if (_legacyAttempt.success) return _legacyAttempt;
          }
          return {
            success: false,
            message: 'Ключ не найден в Едином Центре Лицензий (Cloudflare D1). Проверьте правильность ввода.',
          };
        }
      }
    } catch (cfErr) {
      _cfError = cfErr instanceof Error ? cfErr.message : 'Ошибка сети';
      console.warn('[Cloudflare D1] Ошибка сети при проверке ключа:', cfErr);
    }
  }
  // END_CENTRAL_CF_ACTIVATE_PROBE_V1
  const _cfCfg = getCentralCloudflareConfig();
  let _cfSnap: { exists: () => boolean; data: () => CloudLicenseStateDoc } | null = null;
  let _cfOnline = false;
  if (_cfCfg.workerUrl) {
    try {
      const _cfRes = await fetchCloudflareLicenseDoc(keyHash);
      if (_cfRes.configured) {
        if (_cfRes.exists && _cfRes.license) {
          _cfOnline = true;
          _cfSnap = {
            exists: () => true,
            data: () => _cfRes.license as unknown as CloudLicenseStateDoc,
          };
        } else {
          if (_cfCfg.hybridLegacySupport) {
            const _legacyAttempt = await activateLicenseLocal(scope, trimmed, expectedSubject);
            if (_legacyAttempt.success) return _legacyAttempt;
          }
          return {
            success: false,
            message: 'Ключ не найден в Едином Центре Лицензий (Cloudflare D1). Проверьте правильность ввода.',
          };
        }
      }
    } catch (cfErr) {
      console.warn('[Cloudflare D1] Ошибка сети при проверке ключа:', cfErr);
    }
  }

  // Мгновенное отклонение встроенных ключей Теплофизики в других приложениях (если не переопределены в облаке)
  const isBuiltInTeplofizKey =
    VALID_HASHES.cipher.has(keyHash) ||
    VALID_HASHES.basement.has(keyHash) ||
    BUILT_IN_KEYS.some((b) => b.hash === keyHash && (b.subject ?? 'teplofiz') === 'teplofiz');

  if (db && /^[a-f0-9]{64}$/.test(keyHash)) {
    const docPath = `${LICENSES_COL}/${keyHash}`;
    try {
      const snap = _cfSnap ?? (db ? await Promise.race([
        getDoc(doc(db, LICENSES_COL, keyHash)),
        new Promise<never>((_, reject) =>
          window.setTimeout(() => reject(new Error('firestore-timeout')), 3500)
        ),
      ]) : { exists: () => false, data: () => ({} as CloudLicenseStateDoc) });

      if (!snap.exists()) {
        return {
          success: false,
          message: 'Ключ не найден в Едином Центре Лицензий. Проверьте правильность ввода.',
        };
      }
      if (snap.exists()) {
        const data = snap.data() as CloudLicenseStateDoc;
        const builtInMatch = BUILT_IN_KEYS.find((b) => b.hash === keyHash);
        const legacySubject: LicenseSubject | null = isValidLicenseSubject(data.subject)
          ? data.subject
          : builtInMatch?.subject ??
            inferSubjectFromKeyCode(trimmed) ??
            inferSubjectFromPairId(data.pairId);

        if (data.active === false) {
          return {
            success: false,
            disabled: true,
            message: 'Эта лицензия отключена администратором. Обратитесь к администратору.',
          };
        }

        const hasExplicitGranularCalcs = Boolean(
          (data.enabledCalculations &&
            typeof data.enabledCalculations === 'object' &&
            ALL_CALCULATION_KEYS.some((k) => k in data.enabledCalculations!)) ||
            (data.allowedModules &&
              typeof data.allowedModules === 'object' &&
              ALL_MODULE_IDS.some((m) => m in data.allowedModules!))
        );
        const hasExplicitMasterApps = Array.isArray(data.masterApps);

        // Обратная совместимость для старых документов без enabledCalculations / allowedModules / masterApps
        if (!hasExplicitGranularCalcs && !hasExplicitMasterApps) {
          if (legacySubject && legacySubject !== expectedSubject) {
            return {
              success: false,
              wrongSubject: true,
              subject: legacySubject,
              appId: subjectToAppId(legacySubject),
              message: formatWrongSubjectMessage(legacySubject, expectedSubject),
            };
          }
          if (expectedSubject !== 'teplofiz' && !legacySubject) {
            return {
              success: false,
              wrongSubject: true,
              subject: 'teplofiz',
              appId: 'thermophysics',
              message: formatWrongSubjectMessage('teplofiz', expectedSubject),
            };
          }
        }

        const enabledCalculations = normalizeEnabledCalculations(
          data.enabledCalculations,
          {
            subject: legacySubject,
            scope: data.scope,
            keyCode: trimmed,
            pairId: data.pairId,
          },
          data.allowedModules
        );
        const allowedModules = normalizeAllowedModules(data.allowedModules, enabledCalculations);
        const masterApps = normalizeMasterApps(
          data.masterApps,
          data.isMaster,
          legacySubject
        );
        const isKeyMaster = masterApps.includes(expectedAppId);
        const hasAppAccess =
          isKeyMaster ||
          hasAnyAccessForApp(
            enabledCalculations,
            masterApps,
            expectedAppId,
            data.isMaster,
            legacySubject
          );

        if (!hasAppAccess) {
          const fallbackSubj = resolveRecordSubject(
            enabledCalculations,
            masterApps,
            legacySubject,
            trimmed,
            data.pairId
          );
          const summary = formatCalculationsSummary(enabledCalculations);
          return {
            success: false,
            wrongSubject: true,
            missingCalculationAccess: true,
            subject: fallbackSubj,
            appId: subjectToAppId(fallbackSubj),
            message: `В этом ключе нет прав доступа к приложению «${APP_DEFINITIONS[expectedAppId].label}» (открыто: ${summary}).`,
          };
        }

        const singleKeyMode = isSingleKeySubject(expectedSubject);
        const requestedCalcKey = mapScopeToCalculationKey(expectedAppId, scope);
        if (!isKeyMaster && !singleKeyMode && !enabledCalculations[requestedCalcKey]) {
          // Если в текущем приложении открыт другой расчёт — всё равно даём понятный отказ для запрошенной вкладки
          return {
            success: false,
            missingCalculationAccess: true,
            message: `В данном ключе отключён доступ к расчёту «${CALCULATION_DEFINITIONS[requestedCalcKey].label}».`,
          };
        }

        const targetScopes: LicenseScope[] = singleKeyMode
          ? ['cipher']
          : APP_DEFINITIONS[expectedAppId].calculationKeys
              .filter((k) => isKeyMaster || enabledCalculations[k])
              .map((k) => CALCULATION_DEFINITIONS[k].legacyScope);
        const effectiveScope: LicenseScope = targetScopes.includes(scope)
          ? scope
          : targetScopes[0] ?? 'cipher';

        // Отмечаем первую активацию в Firestore
        if (!data.activated) {
          try {
            if (_cfOnline) {
          await postCloudflareClientUpdate(keyHash, { activated: true, lastAppId: 'tgu' });
        } else if (db) {
          await updateDoc(doc(db, LICENSES_COL, keyHash), {
              activated: true,
              activatedAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
        }
          } catch (updErr) {
            console.warn('Не удалось отметить activated в Firestore:', updErr);
          }
        }

        if (isKeyMaster) {
          clearCalculationLock('cipher', expectedSubject);
          clearCalculationLock('basement', expectedSubject);
          for (const sc of singleKeyMode ? (['cipher'] as const) : (['cipher', 'basement'] as const)) {
            saveActiveLicenseSession(sc, keyHash, {
              isCloud: true,
              adminRevision: data.adminRevision ?? 0,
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
            keyHash,
            activatedScope: effectiveScope,
            subject: expectedSubject,
            appId: expectedAppId,
            isCloud: true,
            restored: false,
            locked: false,
            isMaster: true,
            masterApps,
            enabledCalculations,
            allowedModules,
            adminRevision: data.adminRevision ?? 0,
            message: `Мастер-лицензия активирована для «${APP_DEFINITIONS[expectedAppId].label}»! Открыт полный доступ без ограничений и фиксации.`,
          };
        }

        const localVault = getSavedKeySnapshot<unknown>(keyHash);
        const cloudSnap =
          effectiveScope === 'cipher' ? data.cipherSnapshot ?? null : data.basementOverrides ?? null;

        const saveSessionsForOpenedScopes = () => {
          for (const sc of targetScopes.length > 0 ? targetScopes : [effectiveScope]) {
            saveActiveLicenseSession(sc, keyHash, {
              isCloud: true,
              adminRevision: data.adminRevision ?? 0,
              isMaster: false,
              masterApps,
              enabledCalculations,
              allowedModules,
              subject: expectedSubject,
              appId: expectedAppId,
            });
          }
        };

        // Если в облаке уже зафиксирован расчёт — восстанавливаем его
        if (data.locked && cloudSnap) {
          saveSessionsForOpenedScopes();
          lockCalculation(effectiveScope, cloudSnap, data.rawCipherPreview, expectedSubject);
          return {
            success: true,
            keyHash,
            activatedScope: effectiveScope,
            subject: expectedSubject,
            appId: expectedAppId,
            isCloud: true,
            restored: true,
            locked: true,
            isMaster: false,
            masterApps,
            enabledCalculations,
            allowedModules,
            adminRevision: data.adminRevision ?? 0,
            cipherSnapshot: effectiveScope === 'cipher' ? (cloudSnap as DecodedCipher) : undefined,
            basementOverrides:
              effectiveScope === 'basement' ? (cloudSnap as Partial<CalculationOverrides>) : undefined,
            message: singleKeyMode
              ? 'Единый ключ ТГУ активирован! Восстановлен ранее зафиксированный вариант расчёта.'
              : effectiveScope === 'cipher'
              ? 'Ключ активирован! Восстановлен ранее зафиксированный шифр расчёта.'
              : 'Ключ активирован! Восстановлены ранее зафиксированные параметры.',
          };
        }

        if (data.adminRevision > 0 && !data.locked) {
          clearSavedKeySnapshot(keyHash);
          clearCalculationLock(effectiveScope, expectedSubject);
        } else if (!data.locked && localVault?.locked && localVault.snapshot) {
          saveSessionsForOpenedScopes();
          lockCalculation(
            effectiveScope,
            localVault.snapshot,
            localVault.rawCipherPreview,
            expectedSubject
          );
          void syncLockToCloud(
            effectiveScope,
            localVault.snapshot,
            localVault.rawCipherPreview || '',
            true,
            expectedSubject
          );
          return {
            success: true,
            keyHash,
            activatedScope: effectiveScope,
            subject: expectedSubject,
            appId: expectedAppId,
            isCloud: true,
            restored: true,
            locked: true,
            isMaster: false,
            masterApps,
            enabledCalculations,
            allowedModules,
            adminRevision: data.adminRevision ?? 0,
            cipherSnapshot:
              effectiveScope === 'cipher' ? (localVault.snapshot as DecodedCipher) : undefined,
            basementOverrides:
              effectiveScope === 'basement'
                ? (localVault.snapshot as Partial<CalculationOverrides>)
                : undefined,
            message: singleKeyMode
              ? 'Единый ключ ТГУ повторно активирован! Восстановлен ранее зафиксированный вариант расчёта.'
              : 'Ключ повторно активирован! Восстановлен ранее зафиксированный расчёт.',
          };
        } else {
          clearCalculationLock(effectiveScope, expectedSubject);
        }

        saveSessionsForOpenedScopes();

        const summaryForApp = APP_DEFINITIONS[expectedAppId].calculationKeys
          .filter((k) => enabledCalculations[k])
          .map((k) => CALCULATION_DEFINITIONS[k].shortLabel)
          .join(', ');

        return {
          success: true,
          keyHash,
          activatedScope: effectiveScope,
          subject: expectedSubject,
          appId: expectedAppId,
          isCloud: true,
          restored: Boolean(cloudSnap),
          locked: false,
          isMaster: false,
          masterApps,
          enabledCalculations,
          allowedModules,
          adminRevision: data.adminRevision ?? 0,
          cipherSnapshot: effectiveScope === 'cipher' ? (cloudSnap as DecodedCipher | null) : undefined,
          basementOverrides:
            effectiveScope === 'basement' ? (cloudSnap as Partial<CalculationOverrides> | null) : undefined,
          message: singleKeyMode
            ? 'Единый ключ ТГУ активирован! Открыты все 47 вариантов, расчёты, чертежи, печать и отчёт Word (.docx).'
            : `Ключ успешно активирован! Доступные расчёты: ${summaryForApp}.`,
        };
      }
    } catch (err) {
      const { isOffline } = isPermissionOrOfflineError(err);
      if (_cfCfg.workerUrl && !_cfSnap) {
        return {
          success: false,
          message: _cfError ? `Не удалось связаться с ЕЦУЛ: ${_cfError}` : 'Ключ не найден в Едином Центре Лицензий. Проверьте правильность ввода.',
        };
      }
      const localAttempt = getSavedKeySnapshot(keyHash)
        ? await activateLicenseLocal(scope, trimmed, expectedSubject)
        : ({
            success: false,
            message: 'Ключ не найден в локальном кеше. Подключитесь к интернету для проверки в Едином Центре.',
          } as Awaited<ReturnType<typeof activateLicenseLocal>>);
      if (localAttempt.success || localAttempt.wrongSubject || localAttempt.disabled) {
        return localAttempt;
      }
      if (isOffline) {
        return {
          success: false,
          message: 'Нет соединения с облаком Firebase для проверки ключа. Проверьте интернет и повторите.',
        };
      }
      console.warn(`Firestore get (${docPath}) fallback to local:`, err);
      return localAttempt;
    }
  }

  // HYBRID_LEGACY_FALLBACK: поддержка старых/встроенных ключей как резервных
  return activateLicenseLocal(scope, trimmed, expectedSubject);
}

// Дебаунс-таймеры для тюнинга разрешённых параметров
const syncTimers: Partial<Record<LicenseScope, number>> = {};

export async function syncLockToCloud<T>(
  scope: LicenseScope,
  snapshot: T,
  rawCipherPreview: string,
  isInitialLock: boolean,
  subject: LicenseSubject = CURRENT_APP_SUBJECT
): Promise<void> {
  const expectedAppId = subjectToAppId(subject);
  const session = getActiveLicenseSession(scope, subject);
  if (!session || session.isMaster || !/^[a-f0-9]{64}$/.test(session.keyHash)) return;

  const keyHash = session.keyHash;
  const cleanSnapshot = stripUndefinedDeep(snapshot);
  const safePreview = (rawCipherPreview || '').slice(0, 200);

  const performWrite = async () => {
    if (!db) return;
    const ref = doc(db, LICENSES_COL, keyHash);
    try {
      const existingSnap = await getDoc(ref);
      if (!existingSnap.exists()) return;
      const existingData = existingSnap.data() as CloudLicenseStateDoc;
      const masterApps = normalizeMasterApps(
        existingData.masterApps,
        existingData.isMaster,
        existingData.subject
      );
      if (!existingData.active || masterApps.includes(expectedAppId)) return;

      if (!existingData.locked) {
        const basePayload: Record<string, unknown> = {
          locked: true,
          lockedAt: serverTimestamp(),
          rawCipherPreview: safePreview,
          updatedAt: serverTimestamp(),
          ...(scope === 'cipher'
            ? { cipherSnapshot: cleanSnapshot }
            : { basementOverrides: cleanSnapshot }),
        };
        if (!existingData.activated) {
          basePayload.activated = true;
          basePayload.activatedAt = serverTimestamp();
        }
        await updateDoc(ref, basePayload);
      } else {
        await updateDoc(ref, {
          ...(scope === 'cipher'
            ? { cipherSnapshot: cleanSnapshot }
            : { basementOverrides: cleanSnapshot }),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      console.warn(`Не удалось синхронизировать ${scope} в Firestore:`, err);
    }
  };

  if (isInitialLock || typeof window === 'undefined') {
    if (typeof window !== 'undefined' && syncTimers[scope]) {
      window.clearTimeout(syncTimers[scope]);
      delete syncTimers[scope];
    }
    await performWrite();
    return;
  }

  if (syncTimers[scope]) {
    window.clearTimeout(syncTimers[scope]);
  }
  syncTimers[scope] = window.setTimeout(() => {
    delete syncTimers[scope];
    void performWrite();
  }, 1500);
}

/**
 * Real-time подписка на активную лицензию пользователя:
 * - мгновенно отключает при active: false или при отключении прав расчёта администратором
 * - мгновенно подхватывает смену enabledCalculations, masterApps и параметров через adminRevision
 */
export function subscribeToActiveLicenseCloud(
  scope: LicenseScope,
  keyHash: string | null,
  callbacks: {
    onRevoked: () => void;
    onRemoteUpdate: (payload: RemoteLicenseUpdatePayload, isAdminPush: boolean) => void;
  },
  expectedSubject: LicenseSubject = CURRENT_APP_SUBJECT
): () => void {
  if (!db || !keyHash || !/^[a-f0-9]{64}$/.test(keyHash)) {
    return () => {};
  }

  const expectedAppId = subjectToAppId(expectedSubject);
  const initSession = getActiveLicenseSession(scope, expectedSubject);
  let lastAdminRevision: number | null = initSession?.adminRevision ?? null;
  let lastLockedState: boolean | null = null;
  let lastMasterState: boolean | null = Boolean(initSession?.isMaster);
  let lastCalcs: EnabledCalculationsMap | null = initSession?.enabledCalculations ?? null;
  let lastAllowedModules: AllowedModulesMap | null = initSession?.allowedModules ?? null;
  let lastMasterApps: AppId[] | null = initSession?.masterApps ?? null;
  let isFirstSnapshot = true;

  const ref = doc(db, LICENSES_COL, keyHash);
  const unsubscribe = onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        if (!snap.metadata?.fromCache) {
          clearAllLicenses(expectedSubject);
          callbacks.onRevoked();
        }
        return;
      }
      const data = snap.data() as CloudLicenseStateDoc;
      const legacySubj = isValidLicenseSubject(data.subject)
        ? data.subject
        : inferSubjectFromPairId(data.pairId);
      const hasExplicitCalcs = Boolean(
        (data.enabledCalculations &&
          ALL_CALCULATION_KEYS.some((k) => k in data.enabledCalculations!)) ||
          (data.allowedModules &&
            ALL_MODULE_IDS.some((m) => m in data.allowedModules!))
      );
      const hasExplicitMasters = Array.isArray(data.masterApps);

      if (!hasExplicitCalcs && !hasExplicitMasters && legacySubj && legacySubj !== expectedSubject) {
        clearAllLicenses(expectedSubject);
        callbacks.onRevoked();
        return;
      }

      const enabledCalculations = normalizeEnabledCalculations(
        data.enabledCalculations,
        {
          subject: legacySubj,
          scope: data.scope,
          pairId: data.pairId,
        },
        data.allowedModules
      );
      const allowedModules = normalizeAllowedModules(data.allowedModules, enabledCalculations);
      const masterApps = normalizeMasterApps(data.masterApps, data.isMaster, legacySubj);
      const incomingMasterForApp = masterApps.includes(expectedAppId);
      const hasAppAccess =
        incomingMasterForApp ||
        hasAnyAccessForApp(
          enabledCalculations,
          masterApps,
          expectedAppId,
          data.isMaster,
          legacySubj
        );

      if (data.active === false || !hasAppAccess) {
        clearAllLicenses(expectedSubject);
        callbacks.onRevoked();
        return;
      }

      const incomingRev = typeof data.adminRevision === 'number' ? data.adminRevision : 0;
      const revChanged = lastAdminRevision !== null && incomingRev > lastAdminRevision;
      const lockChanged = lastLockedState !== null && data.locked !== lastLockedState;
      const masterChanged = lastMasterState !== null && incomingMasterForApp !== lastMasterState;
      const calcsChanged =
        !areCalcMapsEqual(lastCalcs, enabledCalculations) ||
        !areAllowedModulesEqual(lastAllowedModules, allowedModules) ||
        !areAppArraysEqual(lastMasterApps, masterApps);

      const shouldApply =
        revChanged ||
        lockChanged ||
        masterChanged ||
        calcsChanged ||
        (isFirstSnapshot &&
          !incomingMasterForApp &&
          ((lastAdminRevision !== null && incomingRev > lastAdminRevision) ||
            (data.locked && (data.cipherSnapshot || data.basementOverrides))));

      isFirstSnapshot = false;
      lastAdminRevision = incomingRev;
      lastLockedState = data.locked;
      lastMasterState = incomingMasterForApp;
      lastCalcs = enabledCalculations;
      lastAllowedModules = allowedModules;
      lastMasterApps = masterApps;

      if (shouldApply) {
        const singleKeyMode = isSingleKeySubject(expectedSubject);
        const appCalcKeys = APP_DEFINITIONS[expectedAppId].calculationKeys;
        const allowedScopes = new Set<LicenseScope>(
          singleKeyMode
            ? ['cipher']
            : appCalcKeys
                .filter((k) => incomingMasterForApp || enabledCalculations[k])
                .map((k) => CALCULATION_DEFINITIONS[k].legacyScope)
        );

        for (const sc of singleKeyMode ? (['cipher'] as const) : (['cipher', 'basement'] as const)) {
          const ses = getActiveLicenseSession(sc, expectedSubject);
          if (allowedScopes.has(sc) && (ses?.keyHash === keyHash || sc === scope)) {
            saveActiveLicenseSession(sc, keyHash, {
              isCloud: true,
              adminRevision: incomingRev,
              isMaster: incomingMasterForApp,
              masterApps,
              enabledCalculations,
              allowedModules,
              subject: expectedSubject,
              appId: expectedAppId,
            });
          } else if (!allowedScopes.has(sc) && ses?.keyHash === keyHash) {
            clearLicense(sc, expectedSubject);
          }
        }

        const snapPayload =
          scope === 'cipher' ? data.cipherSnapshot ?? null : data.basementOverrides ?? null;
        if (incomingMasterForApp) {
          clearCalculationLock('cipher', expectedSubject);
          clearCalculationLock('basement', expectedSubject);
        } else if (data.locked && snapPayload) {
          saveKeySnapshot(keyHash, scope, snapPayload, {
            locked: true,
            lockedAt: tsToIso(data.lockedAt),
            rawCipherPreview: data.rawCipherPreview,
          });
        } else if (!data.locked && (revChanged || lockChanged)) {
          clearSavedKeySnapshot(keyHash);
          clearCalculationLock(scope, expectedSubject);
        }

        callbacks.onRemoteUpdate(
          {
            scope,
            keyHash,
            active: data.active,
            locked: incomingMasterForApp ? false : data.locked,
            isMaster: incomingMasterForApp,
            masterApps,
            enabledCalculations,
            allowedModules,
            adminRevision: incomingRev,
            rawCipherPreview: data.rawCipherPreview,
            cipherSnapshot: data.cipherSnapshot ?? null,
            basementOverrides: data.basementOverrides ?? null,
          },
          revChanged || lockChanged || masterChanged || calcsChanged
        );
      }
    },
    (error) => {
      console.warn(`onSnapshot(${LICENSES_COL}/${keyHash}) error:`, error.message);
    }
  );

  return unsubscribe;
}

// ============================================================================
// АДМИНИСТРАТОРСКИЕ ОПЕРАЦИИ (Google-вход vladsinkevich3@gmail.com / vladautodesk2024@gmail.com)
// ============================================================================

function requireCloudAdminUid(): string {
  if (!db || !auth) {
    throw new Error('Firebase не инициализирован.');
  }
  const user = auth.currentUser;
  if (!isSignedInAdmin(user) || !user) {
    throw new Error('Для облачного управления лицензиями выполните вход администратора через Google.');
  }
  return user.uid;
}

function mergeAdminAndStateDocs(
  metaMap: Map<string, CloudAdminLicenseMetaDoc>,
  stateMap: Map<string, CloudLicenseStateDoc>
): ManagedLicenseRecord[] {
  const allHashes = new Set<string>([...metaMap.keys(), ...stateMap.keys()]);
  const list: ManagedLicenseRecord[] = [];

  for (const keyHash of allHashes) {
    const meta = metaMap.get(keyHash);
    const state = stateMap.get(keyHash);
    const builtIn = BUILT_IN_KEYS.find((b) => b.hash === keyHash);
    const scope: LicenseScope = meta?.scope ?? state?.scope ?? builtIn?.scope ?? 'cipher';
    const keyCode = meta?.keyCode ?? builtIn?.code ?? `${keyHash.slice(0, 12).toUpperCase()}...`;
    const pairId = meta?.pairId ?? state?.pairId ?? builtIn?.pairId ?? keyHash.slice(0, 12);

    const legacySubject: LicenseSubject | null = isValidLicenseSubject(meta?.subject)
      ? meta.subject
      : isValidLicenseSubject(state?.subject)
      ? state.subject
      : builtIn?.subject ?? inferSubjectFromKeyCode(keyCode) ?? inferSubjectFromPairId(pairId);

    const rawCalcs = state?.enabledCalculations ?? meta?.enabledCalculations;
    const rawAllowedModules = state?.allowedModules ?? meta?.allowedModules;
    const enabledCalculations = normalizeEnabledCalculations(
      rawCalcs,
      {
        subject: legacySubject,
        scope,
        keyCode,
        pairId,
      },
      rawAllowedModules
    );
    const allowedModules = normalizeAllowedModules(rawAllowedModules, enabledCalculations);

    const rawMasterApps =
      state?.masterApps && state.masterApps.length >= 0 && Array.isArray(state.masterApps)
        ? state.masterApps
        : meta?.masterApps;
    const masterApps = normalizeMasterApps(
      rawMasterApps,
      Boolean(state?.isMaster ?? meta?.isMaster),
      legacySubject
    );

    const subject = resolveRecordSubject(
      enabledCalculations,
      masterApps,
      legacySubject,
      keyCode,
      pairId
    );

    list.push({
      keyHash,
      keyCode,
      ownerName: meta?.ownerName ?? builtIn?.ownerName ?? 'Неизвестный пользователь',
      telegram: meta?.telegram ?? '',
      phone: meta?.phone ?? '',
      scope,
      subject,
      pairId,
      active: state ? state.active : meta?.active ?? true,
      activated: state?.activated ?? false,
      activatedAt: tsToIso(state?.activatedAt),
      locked: state?.locked ?? false,
      lockedAt: tsToIso(state?.lockedAt),
      rawCipherPreview: state?.rawCipherPreview ?? '',
      cipherSnapshot: state?.cipherSnapshot ?? null,
      basementOverrides: state?.basementOverrides ?? null,
      notes: meta?.notes ?? '',
      isBuiltIn: meta?.isBuiltIn ?? Boolean(builtIn),
      archived: Boolean(meta?.archived),
      isMaster: masterApps.length > 0,
      masterApps,
      enabledCalculations,
      allowedModules,
      adminRevision: state?.adminRevision ?? 0,
      createdAt: tsToIso(meta?.createdAt ?? state?.createdAt),
      updatedAt: tsToIso(state?.updatedAt ?? meta?.updatedAt),
      source: 'cloud',
    });
  }

  return list.sort((a, b) => {
    const ta = a.createdAt ? Date.parse(a.createdAt) : 0;
    const tb = b.createdAt ? Date.parse(b.createdAt) : 0;
    return tb - ta;
  });
}

/**
 * Курсорная real-time подписка на коллекцию (orderBy(documentId()) + limit(200) + startAfter),
 * гарантирующая полную загрузку и live-обновления даже при > 200 / > 1000 лицензиях.
 */
function subscribePaginatedCollection<T>(
  colName: string,
  onAllDocs: (docsMap: Map<string, T>) => void,
  onError: (err: Error) => void
): () => void {
  if (!db) return () => {};
  const database = db;
  let disposed = false;

  interface PageBucket {
    cursorKey?: string;
    docs: Map<string, T>;
    unsub?: () => void;
  }

  const pages: PageBucket[] = [];
  let loadedPage0 = false;

  const emitMerged = () => {
    if (disposed || !loadedPage0) return;
    const merged = new Map<string, T>();
    for (const p of pages) {
      for (const [k, v] of p.docs.entries()) {
        merged.set(k, v);
      }
    }
    onAllDocs(merged);
  };

  const tearDownFrom = (startIndex: number) => {
    while (pages.length > startIndex) {
      const popped = pages.pop();
      popped?.unsub?.();
    }
  };

  const attachPage = (pageIndex: number, afterId?: string) => {
    if (disposed) return;
    if (pages[pageIndex]) {
      if (pages[pageIndex].cursorKey === afterId) return;
      tearDownFrom(pageIndex);
    }

    const bucket: PageBucket = {
      cursorKey: afterId,
      docs: new Map<string, T>(),
    };
    pages[pageIndex] = bucket;

    const q = afterId
      ? query(
          collection(database, colName),
          orderBy(documentId()),
          startAfter(afterId),
          limit(FIRESTORE_PAGE_SIZE)
        )
      : query(
          collection(database, colName),
          orderBy(documentId()),
          limit(FIRESTORE_PAGE_SIZE)
        );

    bucket.unsub = onSnapshot(
      q,
      (snap) => {
        if (disposed) return;
        bucket.docs.clear();
        snap.docs.forEach((d) => bucket.docs.set(d.id, d.data() as T));
        if (pageIndex === 0) loadedPage0 = true;

        if (snap.docs.length === FIRESTORE_PAGE_SIZE && pageIndex < 25) {
          const lastId = snap.docs[snap.docs.length - 1].id;
          attachPage(pageIndex + 1, lastId);
        } else {
          tearDownFrom(pageIndex + 1);
        }

        emitMerged();
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, colName);
        } catch (wrapped) {
          onError(wrapped as Error);
        }
      }
    );
  };

  attachPage(0, undefined);

  return () => {
    disposed = true;
    tearDownFrom(0);
  };
}

export function subscribeAdminCloudLicenses(
  onData: (records: ManagedLicenseRecord[]) => void,
  onError: (err: Error) => void
): () => void {
  // CENTRAL_CF_ADMIN_SUB_LICENSES_V2
  if (getCentralCloudflareConfig().workerUrl) {
    if (!isCloudflareAdminSignedIn()) {
      if (!db || !auth || !isSignedInAdmin(auth.currentUser)) {
        onError(new Error('ADMIN_CF_AUTH_REQUIRED: Подключитесь к ЕЦУЛ с паролем администратора.'));
        return () => {};
      }
    } else {
      let disposed = false;
      const loadFromCf = async () => {
        if (disposed || !isCloudflareAdminSignedIn()) return;
        try {
          const res = await fetchAdminCloudflareLicenses();
          if (disposed) return;
          const rows = Array.isArray(res?.licenses) ? res.licenses : [];
          onData(rows.map((r: any) => buildManagedLicenseFromCloudflare(r, 'tgu')));
        } catch (err) {
          if (!disposed) onError(err instanceof Error ? err : new Error(String(err)));
        }
      };
      void loadFromCf();
      const timer = typeof window !== 'undefined' ? window.setInterval(() => void loadFromCf(), 20000) : 0;
      const unsubRefresh = subscribeCloudflareAdminDataChanges(() => void loadFromCf());
      return () => {
        disposed = true;
        if (timer && typeof window !== 'undefined') window.clearInterval(timer);
        unsubRefresh();
      };
    }
  }
  // END_CENTRAL_CF_ADMIN_SUB_LICENSES_V2
  if (!db || !auth || !isSignedInAdmin(auth.currentUser)) {
    return () => {};
  }

  let metaMap = new Map<string, CloudAdminLicenseMetaDoc>();
  let stateMap = new Map<string, CloudLicenseStateDoc>();
  let metaLoaded = false;
  let stateLoaded = false;

  const emit = () => {
    if (metaLoaded || stateLoaded) {
      onData(mergeAdminAndStateDocs(metaMap, stateMap));
    }
  };

  const unsubMeta = subscribePaginatedCollection<CloudAdminLicenseMetaDoc>(
    ADMIN_LICENSES_COL,
    (nextMap) => {
      metaMap = nextMap;
      metaLoaded = true;
      emit();
    },
    onError
  );

  const unsubState = subscribePaginatedCollection<CloudLicenseStateDoc>(
    LICENSES_COL,
    (nextMap) => {
      stateMap = nextMap;
      stateLoaded = true;
      emit();
    },
    onError
  );

  return () => {
    unsubMeta();
    unsubState();
  };
}

/**
 * Создание ОДНОГО единого облачного ключа (UNI-...) с гранулярными правами на 5 расчётов и контактами.
 */
export async function createUnifiedLicenseCloud(
  params: CreateUnifiedLicenseParams
): Promise<{
  keyCode: string;
  keyHash: string;
  pairId: string;
  subject: LicenseSubject;
  enabledCalculations: EnabledCalculationsMap;
  allowedModules: AllowedModulesMap;
  masterApps: AppId[];
}> {
  // CENTRAL_CF_ADMIN_CREATE_V2
  if (getCentralCloudflareConfig().workerUrl && isCloudflareAdminSignedIn()) {
    const payload = typeof params === 'object' && params !== null
      ? { subject: 'tgu', ...params }
      : { ownerName: String(params || 'Пользователь'),   subject: 'tgu' };
    const res = await postAdminCloudflareCreateLicense(payload);
    return ({
      ...res,
      cipherCode: res?.keyCode,
      basementCode: res?.keyCode,
      keyCode: res?.keyCode,
      keyHash: res?.keyHash,
      pairId: res?.pairId,
    }) as any;
  }
  // END_CENTRAL_CF_ADMIN_CREATE_V2
  const uid = requireCloudAdminUid();
  if (!db) throw new Error('Firestore не инициализирован.');

  const cleanName = params.ownerName.trim().slice(0, 120);
  if (!cleanName) throw new Error('Укажите имя пользователя.');
  const cleanNotes = (params.notes || '').trim().slice(0, 300);

  const contactsCheck = validateLicenseContacts({
    telegram: params.telegram,
    phone: params.phone,
  });
  if (!contactsCheck.ok) {
    throw new Error(contactsCheck.error || 'Проверьте формат контактов.');
  }

  const enabledCalculations = normalizeEnabledCalculations(
    params.enabledCalculations,
    undefined,
    params.allowedModules
  );
  const allowedModules = enabledCalculationsToAllowedModules(enabledCalculations);
  const masterApps = normalizeMasterApps(params.masterApps);
  const pairId = generateUnifiedPairId();

  // Точечная проверка уникальности keyHash через getDoc (O(1) чтение)
  let keyCode = generateUnifiedLicenseKey();
  let keyHash = await hashLicenseKey(keyCode);
  for (let attempt = 0; attempt < 3; attempt++) {
    const existing = await getDoc(doc(db, LICENSES_COL, keyHash));
    if (!existing.exists()) break;
    keyCode = generateUnifiedLicenseKey();
    keyHash = await hashLicenseKey(keyCode);
  }

  const subject = resolveRecordSubject(enabledCalculations, masterApps, null, keyCode, pairId);
  const now = serverTimestamp();

  const metaPayload: Record<string, unknown> = {
    keyHash,
    keyCode,
    ownerName: cleanName,
    scope: 'cipher',
    subject,
    pairId,
    active: true,
    isBuiltIn: false,
    isMaster: masterApps.length > 0,
    masterApps,
    enabledCalculations,
    allowedModules,
    createdBy: uid,
    createdAt: now,
    updatedAt: now,
  };
  if (contactsCheck.telegram) metaPayload.telegram = contactsCheck.telegram;
  if (contactsCheck.phone) metaPayload.phone = contactsCheck.phone;
  if (cleanNotes) metaPayload.notes = cleanNotes;

  const statePayload: Record<string, unknown> = {
    keyHash,
    scope: 'cipher',
    subject,
    pairId,
    active: true,
    activated: false,
    locked: false,
    rawCipherPreview: '',
    isMaster: masterApps.length > 0,
    masterApps,
    enabledCalculations,
    allowedModules,
    adminRevision: 0,
    createdBy: uid,
    createdAt: now,
    updatedAt: now,
  };

  const batch = writeBatch(db);
  batch.set(doc(db, ADMIN_LICENSES_COL, keyHash), metaPayload);
  batch.set(doc(db, LICENSES_COL, keyHash), statePayload);

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${ADMIN_LICENSES_COL}/${keyHash}`);
  }

  return {
    keyCode,
    keyHash,
    pairId,
    subject,
    enabledCalculations,
    allowedModules,
    masterApps,
  };
}

/** Обратная совместимость: создание старых предметных ключей или пары */
export async function createLicensePairCloud(
  ownerName: string,
  notes = '',
  subject: LicenseSubject = CURRENT_APP_SUBJECT
): Promise<{
 cipherCode: string; basementCode?: string; pairId: string; subject: LicenseSubject }> {
  // CENTRAL_CF_ADMIN_CREATE_V2
  if (getCentralCloudflareConfig().workerUrl && isCloudflareAdminSignedIn()) {
    const payload = typeof ownerName === 'object' && ownerName !== null
      ? { subject: 'tgu', ...ownerName }
      : { ownerName: String(ownerName || 'Пользователь'), scope: notes, notes: subject, subject: 'tgu' };
    const res = await postAdminCloudflareCreateLicense(payload);
    return ({
      ...res,
      cipherCode: res?.keyCode,
      basementCode: res?.keyCode,
      keyCode: res?.keyCode,
      keyHash: res?.keyHash,
      pairId: res?.pairId,
    }) as any;
  }
  // END_CENTRAL_CF_ADMIN_CREATE_V2
  const uid = requireCloudAdminUid();
  if (!db) throw new Error('Firestore не инициализирован.');

  const cleanName = ownerName.trim().slice(0, 120);
  if (!cleanName) throw new Error('Укажите имя пользователя.');
  const cleanNotes = notes.trim().slice(0, 300);
  const validSubject: LicenseSubject = isValidLicenseSubject(subject)
    ? subject
    : CURRENT_APP_SUBJECT;

  const pairId = generatePairId(validSubject);
  const cipherCode = generateLicenseKey('cipher', validSubject);
  const cipherHash = await hashLicenseKey(cipherCode);

  const items: Array<{ scope: LicenseScope; code: string; hash: string }> = [
    { scope: 'cipher', code: cipherCode, hash: cipherHash },
  ];

  let basementCode: string | undefined;
  if (!isSingleKeySubject(validSubject)) {
    basementCode = generateLicenseKey('basement', validSubject);
    const basementHash = await hashLicenseKey(basementCode);
    items.push({ scope: 'basement', code: basementCode, hash: basementHash });
  }

  const batch = writeBatch(db);
  const now = serverTimestamp();

  for (const item of items) {
    const enabledCalculations = inferEnabledCalculationsFromLegacy({
      subject: validSubject,
      scope: item.scope,
      keyCode: item.code,
      pairId,
    });
    const allowedModules = enabledCalculationsToAllowedModules(enabledCalculations);
    const metaPayload: Record<string, unknown> = {
      keyHash: item.hash,
      keyCode: item.code,
      ownerName: cleanName,
      scope: item.scope,
      subject: validSubject,
      pairId,
      active: true,
      isBuiltIn: false,
      isMaster: false,
      masterApps: [],
      enabledCalculations,
      allowedModules,
      createdBy: uid,
      createdAt: now,
      updatedAt: now,
    };
    if (cleanNotes) metaPayload.notes = cleanNotes;

    const statePayload: Record<string, unknown> = {
      keyHash: item.hash,
      scope: item.scope,
      subject: validSubject,
      pairId,
      active: true,
      activated: false,
      locked: false,
      rawCipherPreview: '',
      isMaster: false,
      masterApps: [],
      enabledCalculations,
      allowedModules,
      adminRevision: 0,
      createdBy: uid,
      createdAt: now,
      updatedAt: now,
    };

    batch.set(doc(db, ADMIN_LICENSES_COL, item.hash), metaPayload);
    batch.set(doc(db, LICENSES_COL, item.hash), statePayload);
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${ADMIN_LICENSES_COL}/${cipherHash}`);
  }

  return { cipherCode, basementCode, pairId, subject: validSubject };
}

/**
 * Разовый импорт 10 встроенных ключей в Firestore с точечным getDoc для каждого ключа (O(10), работает даже при > 1000 записей).
 */
export async function seedBuiltInLicensesCloud(): Promise<number> {
  const uid = requireCloudAdminUid();
  if (!db) throw new Error('Firestore не инициализирован.');
  const database = db;

  const existingChecks = await Promise.all(
    BUILT_IN_KEYS.map(async (b) => ({
      def: b,
      exists: (await getDoc(doc(database, LICENSES_COL, b.hash))).exists(),
    }))
  );

  const batch = writeBatch(database);
  const now = serverTimestamp();
  let added = 0;

  for (const { def: b, exists } of existingChecks) {
    if (exists) continue;
    added++;
    const enabledCalculations = inferEnabledCalculationsFromLegacy({
      subject: b.subject,
      scope: b.scope,
      keyCode: b.code,
      pairId: b.pairId,
    });
    const allowedModules = enabledCalculationsToAllowedModules(enabledCalculations);
    batch.set(doc(database, ADMIN_LICENSES_COL, b.hash), {
      keyHash: b.hash,
      keyCode: b.code,
      ownerName: b.ownerName,
      scope: b.scope,
      subject: b.subject,
      pairId: b.pairId,
      active: true,
      isBuiltIn: true,
      isMaster: false,
      masterApps: [],
      enabledCalculations,
      allowedModules,
      createdBy: uid,
      createdAt: now,
      updatedAt: now,
    });
    batch.set(doc(database, LICENSES_COL, b.hash), {
      keyHash: b.hash,
      scope: b.scope,
      subject: b.subject,
      pairId: b.pairId,
      active: true,
      activated: false,
      locked: false,
      rawCipherPreview: '',
      isMaster: false,
      masterApps: [],
      enabledCalculations,
      allowedModules,
      adminRevision: 0,
      createdBy: uid,
      createdAt: now,
      updatedAt: now,
    });
  }

  if (added > 0) {
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, ADMIN_LICENSES_COL);
    }
  }
  return added;
}

export async function setLicensesActiveCloud(
  keyHashes: string[],
  active: boolean
): Promise<void> {
  // CENTRAL_CF_ADMIN_ACTIVE_V2
  if (getCentralCloudflareConfig().workerUrl && isCloudflareAdminSignedIn()) {
    if (Array.isArray(keyHashes) && keyHashes.length > 0) await postAdminCloudflareBulkActive(keyHashes, Boolean(active));
    return;
  }
  // END_CENTRAL_CF_ADMIN_ACTIVE_V2
  requireCloudAdminUid();
  if (!db || keyHashes.length === 0) return;

  const batch = writeBatch(db);
  const now = serverTimestamp();
  for (const keyHash of keyHashes) {
    batch.update(doc(db, ADMIN_LICENSES_COL, keyHash), {
      active,
      updatedAt: now,
    });
    batch.update(doc(db, LICENSES_COL, keyHash), {
      active,
      adminRevision: increment(1),
      updatedAt: now,
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${LICENSES_COL}/${keyHashes[0]}`);
  }
  dispatchLicenseChangeEvent();
}

export async function setLicensesArchivedCloud(
  keyHashes: string[],
  archived: boolean
): Promise<void> {
  // CENTRAL_CF_ADMIN_ARCHIVE_V2
  if (getCentralCloudflareConfig().workerUrl && isCloudflareAdminSignedIn()) {
    if (Array.isArray(keyHashes) && keyHashes.length > 0) await postAdminCloudflareBulkArchive(keyHashes, Boolean(archived));
    return;
  }
  // END_CENTRAL_CF_ADMIN_ARCHIVE_V2
  requireCloudAdminUid();
  if (!db || keyHashes.length === 0) return;

  const batch = writeBatch(db);
  const now = serverTimestamp();
  for (const keyHash of keyHashes) {
    batch.update(doc(db, ADMIN_LICENSES_COL, keyHash), {
      archived,
      updatedAt: now,
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${ADMIN_LICENSES_COL}/${keyHashes[0]}`);
  }
}

/**
 * Обновление гранулярных прав (5 расчётов) и/или данных владельца (имя, заметки, Telegram, телефон)
 * в обоих коллекциях с инкрементом adminRevision для мгновенного применения у клиента.
 */
export async function updateLicensePermissionsAndContactsCloud(
  keyHash: string,
  params: {
    ownerName: string;
    telegram?: string;
    phone?: string;
    notes?: string;
    enabledCalculations: EnabledCalculationsMap;
    allowedModules?: Partial<AllowedModulesMap>;
  }
): Promise<void> {
  // CENTRAL_CF_ADMIN_META_V2
  if (getCentralCloudflareConfig().workerUrl && isCloudflareAdminSignedIn()) {
    const obj = typeof params === 'object' && params !== null ? params : { ownerName: params };
    await patchAdminCloudflareLicense(keyHash, obj);
    return;
  }
  // END_CENTRAL_CF_ADMIN_META_V2
  requireCloudAdminUid();
  if (!db) return;

  const cleanName = params.ownerName.trim().slice(0, 120);
  if (!cleanName) throw new Error('Имя владельца не может быть пустым.');
  const contactsCheck = validateLicenseContacts({
    telegram: params.telegram,
    phone: params.phone,
  });
  if (!contactsCheck.ok) {
    throw new Error(contactsCheck.error || 'Некорректный формат контактов.');
  }
  const cleanNotes = (params.notes ?? '').trim().slice(0, 300);
  const enabledCalculations = normalizeEnabledCalculations(
    params.enabledCalculations,
    undefined,
    params.allowedModules
  );
  const allowedModules = enabledCalculationsToAllowedModules(enabledCalculations);
  const now = serverTimestamp();

  const batch = writeBatch(db);
  batch.update(doc(db, ADMIN_LICENSES_COL, keyHash), {
    ownerName: cleanName,
    telegram: contactsCheck.telegram,
    phone: contactsCheck.phone,
    notes: cleanNotes,
    enabledCalculations,
    allowedModules,
    updatedAt: now,
  });
  batch.update(doc(db, LICENSES_COL, keyHash), {
    enabledCalculations,
    allowedModules,
    adminRevision: increment(1),
    updatedAt: now,
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${LICENSES_COL}/${keyHash}`);
  }
  dispatchLicenseChangeEvent();
}

/**
 * Быстрое обновление прав на 5 расчётов (enabledCalculations + allowedModules) для ключа.
 */
export async function updateLicenseCalculationsCloud(
  keyHash: string,
  enabledCalculations: EnabledCalculationsMap,
  rawAllowedModules?: Partial<AllowedModulesMap>
): Promise<void> {
  // CENTRAL_CF_ADMIN_CALCS_V2
  if (getCentralCloudflareConfig().workerUrl && isCloudflareAdminSignedIn()) {
    await patchAdminCloudflareLicense(keyHash, { enabledCalculations: enabledCalculations });
    return;
  }
  // END_CENTRAL_CF_ADMIN_CALCS_V2
  requireCloudAdminUid();
  if (!db) return;

  const normalized = normalizeEnabledCalculations(
    enabledCalculations,
    undefined,
    rawAllowedModules
  );
  const allowedModules = enabledCalculationsToAllowedModules(normalized);
  const now = serverTimestamp();
  const batch = writeBatch(db);
  batch.update(doc(db, ADMIN_LICENSES_COL, keyHash), {
    enabledCalculations: normalized,
    allowedModules,
    updatedAt: now,
  });
  batch.update(doc(db, LICENSES_COL, keyHash), {
    enabledCalculations: normalized,
    allowedModules,
    adminRevision: increment(1),
    updatedAt: now,
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${LICENSES_COL}/${keyHash}`);
  }
  dispatchLicenseChangeEvent();
}

/**
 * Назначение до 3 мастер-лицензий ДЛЯ КОНКРЕТНОГО ПРИЛОЖЕНИЯ ('thermophysics' | 'ecology' | 'tgu')
 * среди любых ключей реестра (не затрагивая мастер-статус в двух других приложениях).
 */
export async function setMasterKeysForAppCloud(
  allRecords: ManagedLicenseRecord[],
  appId: AppId,
  targetKeyHashes: string[]
): Promise<void> {
  // CENTRAL_CF_ADMIN_MASTERS_V2
  if (getCentralCloudflareConfig().workerUrl && isCloudflareAdminSignedIn()) {
    await postAdminCloudflareSetMasters(appId, Array.isArray(targetKeyHashes) ? targetKeyHashes : []);
    return;
  }
  // END_CENTRAL_CF_ADMIN_MASTERS_V2
  requireCloudAdminUid();
  if (!db) return;

  const allHashSet = new Set(allRecords.map((r) => r.keyHash));
  const nextHashes = Array.from(
    new Set(targetKeyHashes.filter((h) => allHashSet.has(h)))
  ).slice(0, MAX_MASTER_KEYS_PER_APP);
  const nextSet = new Set(nextHashes);

  const updates: Array<{ record: ManagedLicenseRecord; nextMasterApps: AppId[] }> = [];
  const clearedSet = new Set<string>();
  const addedSet = new Set<string>();

  for (const r of allRecords) {
    const currentMasterApps = normalizeMasterApps(r.masterApps, r.isMaster, r.subject);
    const hasAppNow = currentMasterApps.includes(appId);
    const wantsApp = nextSet.has(r.keyHash);
    if (hasAppNow !== wantsApp) {
      const nextMasterApps = wantsApp
        ? Array.from(new Set([...currentMasterApps, appId]))
        : currentMasterApps.filter((a) => a !== appId);
      updates.push({ record: r, nextMasterApps });
      if (wantsApp) addedSet.add(r.keyHash);
      else clearedSet.add(r.keyHash);
    }
  }

  if (updates.length === 0) return;

  const batch = writeBatch(db);
  const now = serverTimestamp();

  for (const { record, nextMasterApps } of updates) {
    const isMasterAny = nextMasterApps.length > 0;
    batch.update(doc(db, ADMIN_LICENSES_COL, record.keyHash), {
      masterApps: nextMasterApps,
      isMaster: isMasterAny,
      updatedAt: now,
    });
    batch.update(doc(db, LICENSES_COL, record.keyHash), {
      masterApps: nextMasterApps,
      isMaster: isMasterAny,
      adminRevision: increment(1),
      updatedAt: now,
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${LICENSES_COL}/${updates[0].record.keyHash}`);
  }

  // Мгновенно синхронизируем активную сессию только выбранного приложения
  const subject = appIdToLegacySubject(appId);
  for (const scope of ['cipher', 'basement'] as const) {
    const ses = getActiveLicenseSession(scope, subject);
    if (!ses) continue;
    const matchUpdate = updates.find((u) => u.record.keyHash === ses.keyHash);
    if (!matchUpdate) continue;

    if (addedSet.has(ses.keyHash)) {
      clearCalculationLock('cipher', subject);
      clearCalculationLock('basement', subject);
      saveActiveLicenseSession(scope, ses.keyHash, {
        isCloud: true,
        adminRevision: (ses.adminRevision ?? 0) + 1,
        isMaster: true,
        masterApps: matchUpdate.nextMasterApps,
        enabledCalculations: matchUpdate.record.enabledCalculations,
        allowedModules:
          matchUpdate.record.allowedModules ??
          enabledCalculationsToAllowedModules(matchUpdate.record.enabledCalculations),
        subject,
        appId,
      });
    } else if (clearedSet.has(ses.keyHash)) {
      saveActiveLicenseSession(scope, ses.keyHash, {
        isCloud: true,
        adminRevision: (ses.adminRevision ?? 0) + 1,
        isMaster: false,
        masterApps: matchUpdate.nextMasterApps,
        enabledCalculations: matchUpdate.record.enabledCalculations,
        allowedModules:
          matchUpdate.record.allowedModules ??
          enabledCalculationsToAllowedModules(matchUpdate.record.enabledCalculations),
        subject,
        appId,
      });
    }
  }

  dispatchLicenseChangeEvent();
}

export async function toggleMasterKeyForAppCloud(
  allRecords: ManagedLicenseRecord[],
  targetKeyHash: string,
  appId: AppId,
  makeMaster: boolean
): Promise<void> {
  // CENTRAL_CF_ADMIN_TOGGLE_MASTER_V2
  if (getCentralCloudflareConfig().workerUrl && isCloudflareAdminSignedIn()) {
    const curForApp = (Array.isArray(allRecords) ? allRecords : [])
      .filter((r: any) => Array.isArray(r?.masterApps) ? r.masterApps.includes(appId) : Boolean(r?.isMaster))
      .map((r: any) => r.keyHash);
    const nextHashes = makeMaster
      ? Array.from(new Set([...curForApp, targetKeyHash]))
      : curForApp.filter((h: string) => h !== targetKeyHash);
    await postAdminCloudflareSetMasters(appId, nextHashes);
    return;
  }
  // END_CENTRAL_CF_ADMIN_TOGGLE_MASTER_V2
  const target = allRecords.find((r) => r.keyHash === targetKeyHash);
  if (!target) throw new Error('Ключ не найден.');

  const currentForApp = allRecords
    .filter((r) => isMasterForApp(r.masterApps, appId, r.isMaster, r.subject))
    .map((r) => r.keyHash);

  if (makeMaster) {
    if (currentForApp.includes(targetKeyHash)) return;
    if (currentForApp.length >= MAX_MASTER_KEYS_PER_APP) {
      throw new Error(
        `Для приложения «${APP_DEFINITIONS[appId].label}» уже выбрано максимум ${MAX_MASTER_KEYS_PER_APP} мастер-лицензии. Сначала снимите одну из них.`
      );
    }
    await setMasterKeysForAppCloud(allRecords, appId, [...currentForApp, targetKeyHash]);
    return;
  }

  await setMasterKeysForAppCloud(
    allRecords,
    appId,
    currentForApp.filter((h) => h !== targetKeyHash)
  );
}

/** Обратная совместимость со старым API по предмету */
export async function setMasterKeysForSubjectCloud(
  allRecords: ManagedLicenseRecord[],
  subject: LicenseSubject,
  targetKeyHashes: string[]
): Promise<void> {
  await setMasterKeysForAppCloud(allRecords, subjectToAppId(subject), targetKeyHashes);
}

export async function toggleMasterKeyCloud(
  allRecords: ManagedLicenseRecord[],
  targetKeyHash: string,
  makeMaster: boolean
): Promise<void> {
  const target = allRecords.find((r) => r.keyHash === targetKeyHash);
  if (!target) throw new Error('Ключ не найден.');
  await toggleMasterKeyForAppCloud(allRecords, targetKeyHash, subjectToAppId(target.subject), makeMaster);
}

export async function setMasterPairCloud(
  allRecords: ManagedLicenseRecord[],
  targetPairId: string | null,
  subject: LicenseSubject = CURRENT_APP_SUBJECT
): Promise<void> {
  // CENTRAL_CF_ADMIN_MASTER_PAIR_V2
  if (getCentralCloudflareConfig().workerUrl && isCloudflareAdminSignedIn()) {
    await patchAdminCloudflareLicense(allRecords, {
      isMaster: Boolean(targetPairId),
      masterApps: targetPairId ? ['tgu'] : [],
    });
    return;
  }
  // END_CENTRAL_CF_ADMIN_MASTER_PAIR_V2
  const appId = subjectToAppId(subject);
  const targetHashes = targetPairId
    ? allRecords
        .filter((r) => r.pairId === targetPairId && (r.subject === subject || hasAnyAccessForApp(r.enabledCalculations, r.masterApps, appId)))
        .map((r) => r.keyHash)
        .slice(0, MAX_MASTER_KEYS_PER_APP)
    : [];
  await setMasterKeysForAppCloud(allRecords, appId, targetHashes);
}

export async function updateLicenseOwnerCloud(
  keyHash: string,
  ownerName: string,
  notes?: string,
  telegram?: string,
  phone?: string
): Promise<void> {
  // CENTRAL_CF_ADMIN_META_V2
  if (getCentralCloudflareConfig().workerUrl && isCloudflareAdminSignedIn()) {
    const obj = typeof ownerName === 'object' && ownerName !== null ? ownerName : { ownerName: ownerName };
    await patchAdminCloudflareLicense(keyHash, obj);
    return;
  }
  // END_CENTRAL_CF_ADMIN_META_V2
  requireCloudAdminUid();
  if (!db) return;

  const cleanName = ownerName.trim().slice(0, 120);
  if (!cleanName) throw new Error('Имя не может быть пустым.');

  const patch: Record<string, unknown> = {
    ownerName: cleanName,
    updatedAt: serverTimestamp(),
  };
  if (notes !== undefined) {
    patch.notes = notes.trim().slice(0, 300);
  }
  if (telegram !== undefined || phone !== undefined) {
    const contactsCheck = validateLicenseContacts({ telegram, phone });
    if (!contactsCheck.ok) {
      throw new Error(contactsCheck.error || 'Некорректный формат контактов.');
    }
    if (telegram !== undefined) patch.telegram = contactsCheck.telegram;
    if (phone !== undefined) patch.phone = contactsCheck.phone;
  }

  try {
    await updateDoc(doc(db, ADMIN_LICENSES_COL, keyHash), patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${ADMIN_LICENSES_COL}/${keyHash}`);
  }
}

export async function updateLicenseParamsCloud(
  keyHash: string,
  scope: LicenseScope,
  payload: {
    cipherSnapshot?: DecodedCipher | Record<string, unknown> | null;
    basementOverrides?: Partial<CalculationOverrides> | null;
    locked: boolean;
    rawCipherPreview?: string;
  }
): Promise<void> {
  // CENTRAL_CF_PARAMS_UPDATE_V1
  if (getCentralCloudflareConfig().workerUrl && keyHash) {
    const rawObj = (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>;
    const cfPayload: Record<string, unknown> = { lastAppId: 'tgu' };
    if ('locked' in rawObj) cfPayload.locked = Boolean(rawObj.locked);
    if ('rawCipherPreview' in rawObj) cfPayload.rawCipherPreview = rawObj.rawCipherPreview;
    if ('cipherSnapshot' in rawObj) cfPayload.cipherSnapshot = rawObj.cipherSnapshot;
    if ('basementOverrides' in rawObj) cfPayload.basementOverrides = rawObj.basementOverrides;
    if ('actionLabel' in rawObj) cfPayload.actionLabel = rawObj.actionLabel;
    if ('details' in rawObj) cfPayload.details = rawObj.details;
    if (!isCloudflareAdminSignedIn()) {
      throw new Error('ADMIN_CF_AUTH_REQUIRED: Введите пароль администратора ЕЦУЛ для сохранения изменений.');
    }
    await patchAdminCloudflareLicense(keyHash, cfPayload);
    return;
  }
  // END_CENTRAL_CF_PARAMS_UPDATE_V1
  requireCloudAdminUid();
  if (!db) return;

  const now = serverTimestamp();
  const patch: Record<string, unknown> = {
    locked: payload.locked,
    rawCipherPreview: (payload.rawCipherPreview ?? '').slice(0, 200),
    adminRevision: increment(1),
    updatedAt: now,
  };

  if (payload.locked) {
    patch.lockedAt = now;
  } else {
    patch.lockedAt = null;
  }

  if (scope === 'cipher') {
    patch.cipherSnapshot =
      payload.cipherSnapshot !== undefined && payload.cipherSnapshot !== null
        ? stripUndefinedDeep(payload.cipherSnapshot)
        : null;
  } else {
    patch.basementOverrides =
      payload.basementOverrides !== undefined && payload.basementOverrides !== null
        ? stripUndefinedDeep(payload.basementOverrides)
        : null;
  }

  try {
    await updateDoc(doc(db, LICENSES_COL, keyHash), patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${LICENSES_COL}/${keyHash}`);
  }
}

export async function deleteLicensesCloud(keyHashes: string[]): Promise<void> {
  // CENTRAL_CF_ADMIN_DELETE_V2
  if (getCentralCloudflareConfig().workerUrl && isCloudflareAdminSignedIn()) {
    if (Array.isArray(keyHashes) && keyHashes.length > 0) await postAdminCloudflareBulkDelete(keyHashes);
    return;
  }
  // END_CENTRAL_CF_ADMIN_DELETE_V2
  requireCloudAdminUid();
  if (!db || keyHashes.length === 0) return;

  const batch = writeBatch(db);
  for (const keyHash of keyHashes) {
    batch.delete(doc(db, ADMIN_LICENSES_COL, keyHash));
    batch.delete(doc(db, LICENSES_COL, keyHash));
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${LICENSES_COL}/${keyHashes[0]}`);
  }
}

export { SUBJECTS_INFO, MAX_MASTER_KEYS_PER_SUBJECT };

// CENTRAL_ADMIN_DEEPLINK_HELPER_V1
export interface CentralAdminLoadedKey {
  keyHash: string;
  keyCode: string;
  pairId: string;
  ownerName: string;
  notes?: string;
  locked: boolean;
  adminRevision: number;
  rawCipherPreview?: string;
  cipherSnapshot?: unknown;
  basementOverrides?: unknown;
  lastAppId?: string | null;
  active: boolean;
  isAdminSignedIn: boolean;
}

export async function loadCentralLicenseByKeyForAdmin(
  rawKey: string
): Promise<CentralAdminLoadedKey | null> {
  const trimmed = rawKey.trim().toUpperCase();
  if (!trimmed) return null;
  const keyHash = await hashLicenseKey(trimmed);
  if (!keyHash) return null;

  try {
    const cfRes = await fetchCloudflareLicenseDoc(keyHash);
    if (cfRes.configured && cfRes.exists && cfRes.license) {
      const cfData = cfRes.license;
      const snapName =
        cfData.cipherSnapshot &&
        typeof cfData.cipherSnapshot === 'object' &&
        'studentName' in cfData.cipherSnapshot &&
        typeof (cfData.cipherSnapshot as Record<string, unknown>).studentName === 'string'
          ? ((cfData.cipherSnapshot as Record<string, unknown>).studentName as string).trim()
          : '';
      return {
        keyHash,
        keyCode: trimmed,
        pairId: typeof cfData.pairId === 'string' && cfData.pairId ? cfData.pairId : keyHash.slice(0, 12),
        ownerName:
          (typeof cfData.ownerName === 'string' && cfData.ownerName.trim()) ||
          snapName ||
          `Ключ ${trimmed} (tgu)`,
        notes: typeof cfData.notes === 'string' ? cfData.notes : '',
        locked: Boolean(cfData.locked),
        adminRevision: typeof cfData.adminRevision === 'number' ? cfData.adminRevision : 0,
        rawCipherPreview: typeof cfData.rawCipherPreview === 'string' ? cfData.rawCipherPreview : '',
        cipherSnapshot: cfData.cipherSnapshot ?? null,
        basementOverrides: cfData.basementOverrides ?? null,
        lastAppId: typeof cfData.lastAppId === 'string' ? cfData.lastAppId : null,
        active: cfData.active !== false,
        isAdminSignedIn: isCloudflareAdminSignedIn(),
      };
    }
    if (cfRes.configured && !cfRes.exists) return null;
  } catch {
    // fallback to Firestore only if Worker unavailable
  }

  if (!db) return null;
  const snap = await getDoc(doc(db, LICENSES_COL, keyHash));
  if (!snap.exists()) return null;
  const data = snap.data() as CloudLicenseStateDoc;

  const isAdminSignedIn = Boolean(auth?.currentUser && isSignedInAdmin(auth.currentUser));
  let ownerName =
    (data.cipherSnapshot &&
      typeof data.cipherSnapshot === 'object' &&
      'studentName' in data.cipherSnapshot &&
      typeof (data.cipherSnapshot as Record<string, unknown>).studentName === 'string' &&
      ((data.cipherSnapshot as Record<string, unknown>).studentName as string).trim()) ||
    '';
  let notes = '';

  if (isAdminSignedIn) {
    try {
      const metaSnap = await getDoc(doc(db, ADMIN_LICENSES_COL, keyHash));
      if (metaSnap.exists()) {
        const meta = metaSnap.data() as CloudAdminLicenseMetaDoc;
        if (meta.ownerName) ownerName = meta.ownerName;
        if (meta.notes) notes = meta.notes;
      }
    } catch {
      // ignore if meta read skipped
    }
  }

  return {
    keyHash,
    keyCode: trimmed,
    pairId: data.pairId || keyHash.slice(0, 12),
    ownerName: ownerName || `Ключ ${trimmed} (tgu)`,
    notes,
    locked: Boolean(data.locked),
    adminRevision: typeof data.adminRevision === 'number' ? data.adminRevision : 0,
    rawCipherPreview: data.rawCipherPreview || '',
    cipherSnapshot: data.cipherSnapshot ?? null,
    basementOverrides: data.basementOverrides ?? null,
    active: data.active !== false,
    isAdminSignedIn,
  };
}
