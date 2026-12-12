/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Модуль заявок на изменение расчёта/доступа (change_requests) с обязательной привязкой к приложению (appId),
 * контактами (Telegram / телефон), пагинацией по курсорам (без лимита 200) и локальным резервом.
 */

import {
  collection,
  deleteDoc,
  doc,
  documentId,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  Timestamp,
  updateDoc,
  type QueryDocumentSnapshot,
  type QuerySnapshot,
  type DocumentData,
  getDoc,
} from 'firebase/firestore';
import {
  db,
  auth,
  isSignedInAdmin,
  OperationType,
  handleFirestoreError,
} from '../firebase';
import {
  APP_DEFINITIONS,
  AppId,
  CalculationKey,
  isValidAppId,
  isValidCalculationKey,
} from './appConfig';
import { validateLicenseContacts } from './contacts';
import { dispatchPublicChangeRequestNotifications } from './notifications';
import type { ChangeRequestItem, ChangeRequestRecord, ChangeRequestStatus } from './types';
import { getCentralCloudflareConfig, isCloudflareAdminSignedIn, fetchAdminCloudflareChangeRequests, buildClientChangeRequestFromCloudflare, patchAdminCloudflareChangeRequest, deleteAdminCloudflareChangeRequest, subscribeCloudflareAdminDataChanges } from '../logic/firebaseLicense';


// CENTRAL_CF_TGU_CR_V1
const CENTRAL_TGU_HUB_GLOB = import.meta.glob<{ default?: { workerUrl?: string } }>(
  ['../central-hub-config.json', '../../central-hub-config.json', '/central-hub-config.json'],
  { eager: true }
);

function getTguCentralWorkerUrl(): string {
  for (const k of Object.keys(CENTRAL_TGU_HUB_GLOB)) {
    const mod = CENTRAL_TGU_HUB_GLOB[k];
    const url = mod?.default?.workerUrl;
    if (typeof url === 'string' && url.trim()) {
      return url.trim().replace(/\/+$/, '');
    }
  }
  return 'https://license-core-api.vladsinkevich4.workers.dev';
}

const CHANGE_REQUESTS_COL = 'change_requests';
const LOCAL_CHANGE_REQUESTS_KEY = 'unified_license_change_requests_v1';
const CHANGE_REQUESTS_EVENT = 'unified_change_requests_changed';
const PAGE_SIZE = 200;

function tsToIso(val?: Timestamp | null): string | null {
  if (!val) return null;
  if (typeof (val as Timestamp).toDate === 'function') {
    return (val as Timestamp).toDate().toISOString();
  }
  return null;
}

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

function dispatchChangeRequestsEvent(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(CHANGE_REQUESTS_EVENT));
  }
}

export function subscribeLocalChangeRequestChanges(cb: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => cb();
  window.addEventListener(CHANGE_REQUESTS_EVENT, handler);
  return () => window.removeEventListener(CHANGE_REQUESTS_EVENT, handler);
}

export function sanitizeRequestedChanges(raw: unknown): ChangeRequestItem[] {
  if (!Array.isArray(raw)) return [];
  const out: ChangeRequestItem[] = [];
  for (const rawItem of raw) {
    if (!rawItem || typeof rawItem !== 'object') continue;
    const item = rawItem as Record<string, unknown>;
    const fieldKey =
      typeof item.fieldKey === 'string' && item.fieldKey.trim()
        ? item.fieldKey.trim().slice(0, 64)
        : 'custom';
    const fieldLabel =
      typeof item.fieldLabel === 'string' ? item.fieldLabel.trim().slice(0, 120) : '';
    const currentValue =
      typeof item.currentValue === 'string' ? item.currentValue.trim().slice(0, 240) : '';
    const targetValue =
      typeof item.targetValue === 'string' ? item.targetValue.trim().slice(0, 240) : '';
    if (!fieldLabel || !targetValue) continue;
    out.push({
      fieldKey,
      fieldLabel,
      currentValue,
      targetValue,
    });
    if (out.length >= 10) break;
  }
  return out;
}

export function getLocalChangeRequests(): ChangeRequestRecord[] {
  const storage = getSafeStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(LOCAL_CHANGE_REQUESTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((rawItem) => {
      const item = (rawItem ?? {}) as Record<string, unknown>;
      const appId: AppId = isValidAppId(item.appId) ? item.appId : 'tgu';
      return {
        ...item,
        id: typeof item.id === 'string' ? item.id : '',
        appId,
        appLabel:
          typeof item.appLabel === 'string' && item.appLabel
            ? item.appLabel
            : APP_DEFINITIONS[appId].label,
        requesterName: typeof item.requesterName === 'string' ? item.requesterName : '',
        message: typeof item.message === 'string' ? item.message : '',
        status:
          item.status === 'in_progress' ||
          item.status === 'resolved' ||
          item.status === 'rejected'
            ? item.status
            : 'new',
        requestedCalculations: Array.isArray(item.requestedCalculations)
          ? item.requestedCalculations.filter(isValidCalculationKey)
          : [],
        requestedChanges: sanitizeRequestedChanges(item.requestedChanges),
        source: 'local' as const,
      } as ChangeRequestRecord;
    });
  } catch {
    return [];
  }
}

function writeLocalChangeRequests(items: ChangeRequestRecord[]): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    storage.setItem(LOCAL_CHANGE_REQUESTS_KEY, JSON.stringify(items));
  } catch {
    // ignore storage errors
  }
}

function generateRequestId(appId: AppId): string {
  const bytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `req_${appId}_${Date.now().toString(36)}_${hex}`;
}

export interface SubmitChangeRequestInput {
  appId: AppId;
  requesterName: string;
  telegram?: string;
  phone?: string;
  keyHash?: string | null;
  keyPreview?: string | null;
  message: string;
  requestedCalculations?: CalculationKey[];
  requestedChanges?: ChangeRequestItem[];
}

export async function submitChangeRequest(
  input: SubmitChangeRequestInput
): Promise<ChangeRequestRecord> {
  const validAppId: AppId = isValidAppId(input.appId) ? input.appId : 'tgu';
  const appLabel = APP_DEFINITIONS[validAppId].label;
  const requesterName = input.requesterName.trim().slice(0, 120);
  if (!requesterName) {
    throw new Error('Укажите ваше имя / ФИО.');
  }

  const cleanRequestedChanges = sanitizeRequestedChanges(input.requestedChanges);
  let message = (input.message || '').trim().slice(0, 1000);
  if (!message && cleanRequestedChanges.length > 0) {
    message = cleanRequestedChanges
      .map((c) => `${c.fieldLabel}: ${c.currentValue || '—'} → ${c.targetValue}`)
      .join('; ')
      .slice(0, 1000);
  }
  if (message.length < 5) {
    throw new Error('Укажите, что нужно изменить (минимум 5 символов в описании или выберите параметр).');
  }

  const contactsCheck = validateLicenseContacts({
    telegram: input.telegram,
    phone: input.phone,
  });
  if (!contactsCheck.ok) {
    throw new Error(contactsCheck.error || 'Проверьте формат контактов.');
  }

  const cleanRequestedCalcs = Array.from(
    new Set((input.requestedCalculations || []).filter(isValidCalculationKey))
  ).slice(0, 5);

  const validKeyHash =
    input.keyHash && /^[a-f0-9]{64}$/.test(input.keyHash) ? input.keyHash : undefined;
  const cleanKeyPreview = input.keyPreview
    ? input.keyPreview.trim().slice(0, 40)
    : undefined;

  const id = generateRequestId(validAppId);
  const nowIso = new Date().toISOString();

  const localRecord: ChangeRequestRecord = {
    id,
    appId: validAppId,
    appLabel,
    requesterName,
    telegram: contactsCheck.telegram,
    phone: contactsCheck.phone,
    keyHash: validKeyHash,
    keyPreview: cleanKeyPreview,
    message,
    requestedCalculations: cleanRequestedCalcs,
    requestedChanges: cleanRequestedChanges,
    status: 'new',
    createdAt: nowIso,
    updatedAt: nowIso,
    source: db ? 'cloud' : 'local',
  };

  // Всегда сохраняем локальную копию, чтобы заявка не потерялась в офлайн-режиме
  const localExisting = getLocalChangeRequests();
  writeLocalChangeRequests([
    { ...localRecord, source: 'local' },
    ...localExisting.slice(0, 199),
  ]);
  dispatchChangeRequestsEvent();

  if (!db) {
    void dispatchPublicChangeRequestNotifications(localRecord);
    return { ...localRecord, source: 'local' };
  }

  const payload: Record<string, unknown> = {
    id,
    appId: validAppId,
    appLabel,
    requesterName,
    message,
    status: 'pending',
    requestedCalculations: cleanRequestedCalcs,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (cleanRequestedChanges.length > 0) {
    payload.requestedChanges = cleanRequestedChanges;
  }
  if (contactsCheck.telegram) payload.telegram = contactsCheck.telegram;
  if (contactsCheck.phone) payload.phone = contactsCheck.phone;
  if (validKeyHash) payload.keyHash = validKeyHash;
  if (cleanKeyPreview) payload.keyPreview = cleanKeyPreview;

  // CENTRAL_TGU_AUTO_APPROVE_V1
  const _tguCleanChanges = (Array.isArray(cleanRequestedChanges) ? cleanRequestedChanges : []).map((c: any) => ({
    ...c,
    isCustomProposal: Boolean(c?.isCustomProposal || c?.fieldKey === 'custom'),
  }));
  const _tguHasCustomProposal = _tguCleanChanges.some(
    (c: any) => Boolean(c?.isCustomProposal) || c?.fieldKey === 'custom'
  );
  const _tguWantsUnlock = _tguCleanChanges.some(
    (c: any) => c?.fieldKey === 'unlock' || c?.fieldKey === 'unlockEconomics'
  );
  const _tguWorkerUrl = getTguCentralWorkerUrl();
  if (_tguWorkerUrl) {
    try {
      const cfRes = await fetch(`${_tguWorkerUrl}/api/change-requests`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          ...payload,
          id,
          appId: 'tgu',
          keyHash: validKeyHash || payload.keyHash || null,
          requestedCalculations: ['tgu_1'],
          requestedChanges: _tguCleanChanges,
          createdAt: new Date().toISOString(),
        }),
      });
      if (cfRes.ok) {
        const cfJson = (await cfRes.json().catch(() => ({}))) as { id?: string; status?: string; autoApproved?: boolean };
        if ((cfJson.status === 'approved' || cfJson.autoApproved) && validKeyHash && typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('cf_hub_license_updated', { detail: { keyHash: validKeyHash } }));
        }
        return {
          syncedToCloud: true,
          id: cfJson.id || id,
          status: cfJson.status === 'approved' ? 'resolved' : 'new',
        };
      }
    } catch {
      // fallback to Firestore if available
    }
  }
  let isAutoApproved = false;
  if (validKeyHash && db && !_tguHasCustomProposal) {
    try {
      const licSnap = await getDoc(doc(db, 'licenses', validKeyHash));
      if (licSnap.exists()) {
        const licData = licSnap.data() as Record<string, unknown>;
        if (licData.active !== false && licData.autoApproveChangeRequests === true) {
          isAutoApproved = true;
          payload.status = 'approved';
          payload.autoApproved = true;
          payload.adminNote = 'Автоматический ответ: заявка одобрена автоматически.';
          payload.adminComment = 'Автоматический ответ: заявка одобрена автоматически.';
          payload.reviewedBy = 'auto_approve';
          payload.resolvedBy = 'auto_approve';
          payload.reviewedAt = serverTimestamp();
          payload.resolvedAt = serverTimestamp();
        }
      }
    } catch {
      // fallback to pending
    }
  }
  try {
    await setDoc(doc(db, CHANGE_REQUESTS_COL, id), payload);
    if (isAutoApproved && validKeyHash && _tguWantsUnlock) {
      try {
        await updateDoc(doc(db, 'licenses', validKeyHash), {
          locked: false,
          lockedAt: null,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // ignore unlock failure
      }
    }
  // END_CENTRAL_TGU_AUTO_APPROVE_V1
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${CHANGE_REQUESTS_COL}/${id}`);
  }

  void dispatchPublicChangeRequestNotifications(localRecord);
  return localRecord;
}

function mapCloudDocToRequest(d: QueryDocumentSnapshot<DocumentData>): ChangeRequestRecord {
  const data = d.data() as Record<string, unknown>;
  const appId: AppId = isValidAppId(data.appId) ? data.appId : 'tgu';
  const appLabel =
    typeof data.appLabel === 'string' && data.appLabel
      ? data.appLabel
      : APP_DEFINITIONS[appId].label;

  return {
    id: typeof data.id === 'string' ? data.id : d.id,
    appId,
    appLabel,
    requesterName: typeof data.requesterName === 'string' ? data.requesterName : 'Без имени',
    telegram: typeof data.telegram === 'string' ? data.telegram : '',
    phone: typeof data.phone === 'string' ? data.phone : '',
    keyHash: typeof data.keyHash === 'string' ? data.keyHash : undefined,
    keyPreview: typeof data.keyPreview === 'string' ? data.keyPreview : undefined,
    message: typeof data.message === 'string' ? data.message : '',
    requestedCalculations: Array.isArray(data.requestedCalculations)
      ? data.requestedCalculations.filter(isValidCalculationKey)
      : [],
    requestedChanges: sanitizeRequestedChanges(data.requestedChanges),
    status:
      data.status === 'approved' || data.status === 'resolved'
        ? 'resolved'
        : data.status === 'in_progress' || data.status === 'rejected'
        ? data.status
        : 'new',
    adminComment: typeof data.adminComment === 'string' ? data.adminComment : typeof data.adminNote === 'string' ? data.adminNote : undefined,
    resolvedBy: typeof data.resolvedBy === 'string' ? data.resolvedBy : typeof data.reviewedBy === 'string' ? data.reviewedBy : undefined,
    resolvedAt: tsToIso((data.resolvedAt ?? data.reviewedAt) as Timestamp | null | undefined),
    createdAt: tsToIso(data.createdAt as Timestamp | null | undefined),
    updatedAt: tsToIso(data.updatedAt as Timestamp | null | undefined),
    source: 'cloud',
  };
}

function sortRequestsDesc(list: ChangeRequestRecord[]): ChangeRequestRecord[] {
  return [...list].sort((a, b) => {
    const ta = a.createdAt ? Date.parse(a.createdAt) : 0;
    const tb = b.createdAt ? Date.parse(b.createdAt) : 0;
    return tb - ta;
  });
}

/**
 * Подписка администратора на все заявки (с автоматической курсорной дозагрузкой через startAfter, без жёсткого лимита 200).
 */
export function subscribeAdminChangeRequestsCloud(
  onData: (records: ChangeRequestRecord[]) => void,
  onError: (err: Error) => void
): () => void {
  if (!db || !auth || !isSignedInAdmin(auth.currentUser)) {
    return () => {};
  }

  let cancelled = false;
  const liveMap = new Map<string, ChangeRequestRecord>();
  const extraPagesMap = new Map<string, ChangeRequestRecord>();
  let firstBatchLoaded = false;

  const emit = () => {
    if (!firstBatchLoaded) return;
    const merged = new Map<string, ChangeRequestRecord>(extraPagesMap);
    for (const [k, v] of liveMap.entries()) {
      merged.set(k, v);
    }
    onData(sortRequestsDesc(Array.from(merged.values())));
  };

  // Загружаем страницы > 200 через startAfter(lastDoc) по documentId()
  const loadRemainingPages = async (initialLastDoc?: QueryDocumentSnapshot<DocumentData>) => {
    if (!db || !initialLastDoc) return;
    let cursor: QueryDocumentSnapshot<DocumentData> | undefined = initialLastDoc;
    while (!cancelled && cursor) {
      try {
        const snap: QuerySnapshot<DocumentData> = await getDocs(
          query(
            collection(db, CHANGE_REQUESTS_COL),
            orderBy(documentId()),
            startAfter(cursor),
            limit(PAGE_SIZE)
          )
        );
        if (cancelled) return;
        snap.docs.forEach((d) => {
          extraPagesMap.set(d.id, mapCloudDocToRequest(d));
        });
        emit();
        if (snap.docs.length < PAGE_SIZE) {
          cursor = undefined;
        } else {
          cursor = snap.docs[snap.docs.length - 1];
        }
      } catch (err) {
        if (!cancelled) {
          try {
            handleFirestoreError(err, OperationType.LIST, CHANGE_REQUESTS_COL);
          } catch (wrapped) {
            onError(wrapped as Error);
          }
        }
        return;
      }
    }
  };

  let tailFetchStarted = false;

  const unsub = onSnapshot(
    query(collection(db, CHANGE_REQUESTS_COL), orderBy(documentId()), limit(PAGE_SIZE)),
    (snap) => {
      liveMap.clear();
      snap.docs.forEach((d) => liveMap.set(d.id, mapCloudDocToRequest(d)));
      firstBatchLoaded = true;
      emit();

      if (!tailFetchStarted && snap.docs.length === PAGE_SIZE) {
        tailFetchStarted = true;
        void loadRemainingPages(snap.docs[snap.docs.length - 1]);
      }
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, CHANGE_REQUESTS_COL);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );

  return () => {
    cancelled = true;
    unsub();
  };
}

export async function updateChangeRequestStatusCloud(
  id: string,
  status: ChangeRequestStatus,
  adminComment = ''
): Promise<void> {
  // CENTRAL_CF_TGU_ADMIN_RESOLVE_CR_V1
  if (getCentralCloudflareConfig().workerUrl && isCloudflareAdminSignedIn()) {
    const st = String(status || 'approved');
    const apply = st === 'approved' || st === 'resolved';
    await patchAdminCloudflareChangeRequest(id, st, typeof adminComment === 'string' ? adminComment : undefined, apply);
    return;
  }
  // END_CENTRAL_CF_TGU_ADMIN_RESOLVE_CR_V1
  if (!db || !auth || !isSignedInAdmin(auth.currentUser)) {
    throw new Error('Требуется вход администратора.');
  }
  const uid = auth.currentUser!.uid;
  const patch: Record<string, unknown> = {
    status,
    adminComment: adminComment.trim().slice(0, 500),
    updatedAt: serverTimestamp(),
  };
  if (status === 'resolved' || status === 'rejected') {
    patch.resolvedBy = uid;
    patch.resolvedAt = serverTimestamp();
  } else {
    patch.resolvedBy = null;
    patch.resolvedAt = null;
  }

  try {
    await updateDoc(doc(db, CHANGE_REQUESTS_COL, id), patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${CHANGE_REQUESTS_COL}/${id}`);
  }
}

export async function deleteChangeRequestCloud(id: string): Promise<void> {
  // CENTRAL_CF_TGU_ADMIN_DEL_CR_V1
  if (getCentralCloudflareConfig().workerUrl && isCloudflareAdminSignedIn()) {
    await deleteAdminCloudflareChangeRequest(id);
    return;
  }
  // END_CENTRAL_CF_TGU_ADMIN_DEL_CR_V1
  if (!db || !auth || !isSignedInAdmin(auth.currentUser)) {
    throw new Error('Требуется вход администратора.');
  }
  try {
    await deleteDoc(doc(db, CHANGE_REQUESTS_COL, id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${CHANGE_REQUESTS_COL}/${id}`);
  }
}

export function updateLocalChangeRequestStatus(
  id: string,
  status: ChangeRequestStatus,
  adminComment = ''
): void {
  const list = getLocalChangeRequests();
  const now = new Date().toISOString();
  const next = list.map((item) =>
    item.id === id
      ? {
          ...item,
          status,
          adminComment: adminComment.trim().slice(0, 500),
          resolvedAt: status === 'resolved' || status === 'rejected' ? now : null,
          updatedAt: now,
        }
      : item
  );
  writeLocalChangeRequests(next);
  dispatchChangeRequestsEvent();
}

export function deleteLocalChangeRequest(id: string): void {
  const list = getLocalChangeRequests();
  writeLocalChangeRequests(list.filter((item) => item.id !== id));
  dispatchChangeRequestsEvent();
}
