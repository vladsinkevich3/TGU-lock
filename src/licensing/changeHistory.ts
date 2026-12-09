/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Модуль аудита и истории изменений лицензий (/license_change_history/{entryId})
 * с курсорной облачной синхронизацией в Firestore и локальным резервом в localStorage.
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
  type DocumentData,
  type QueryDocumentSnapshot,
  type QuerySnapshot,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  isSignedInAdmin,
  OperationType,
} from '../firebase';
import { APP_DEFINITIONS, AppId, isValidAppId } from './appConfig';
import type {
  LicenseChangeHistoryActionType,
  LicenseChangeHistoryDiffItem,
  LicenseChangeHistoryEntry,
} from './types';

const CHANGE_HISTORY_COL = 'license_change_history';
const LOCAL_CHANGE_HISTORY_KEY = 'unified_license_change_history_v1';
const CHANGE_HISTORY_EVENT = 'unified_license_change_history_changed';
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
    if (
      typeof globalThis !== 'undefined' &&
      'localStorage' in globalThis &&
      globalThis.localStorage
    ) {
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

function dispatchChangeHistoryEvent(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(CHANGE_HISTORY_EVENT));
  }
}

export function subscribeLocalChangeHistoryChanges(cb: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => cb();
  window.addEventListener(CHANGE_HISTORY_EVENT, handler);
  return () => window.removeEventListener(CHANGE_HISTORY_EVENT, handler);
}

function isValidActionType(val: unknown): val is LicenseChangeHistoryActionType {
  return (
    val === 'request_applied' ||
    val === 'params_updated' ||
    val === 'permissions_updated' ||
    val === 'unlocked' ||
    val === 'status_changed' ||
    val === 'master_changed' ||
    val === 'owner_updated'
  );
}

function sanitizeDiffItems(raw: unknown): LicenseChangeHistoryDiffItem[] {
  if (!Array.isArray(raw)) return [];
  const out: LicenseChangeHistoryDiffItem[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const fieldLabel =
      typeof obj.fieldLabel === 'string' ? obj.fieldLabel.trim().slice(0, 120) : '';
    if (!fieldLabel) continue;
    const oldValue =
      typeof obj.oldValue === 'string'
        ? obj.oldValue.trim().slice(0, 240)
        : String(obj.oldValue ?? '—').slice(0, 240);
    const newValue =
      typeof obj.newValue === 'string'
        ? obj.newValue.trim().slice(0, 240)
        : String(obj.newValue ?? '—').slice(0, 240);
    out.push({ fieldLabel, oldValue, newValue });
    if (out.length >= 15) break;
  }
  return out;
}

export function getLocalChangeHistory(): LicenseChangeHistoryEntry[] {
  const storage = getSafeStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(LOCAL_CHANGE_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((rawItem) => {
      const item = (rawItem ?? {}) as Record<string, unknown>;
      const appId: AppId = isValidAppId(item.appId) ? item.appId : 'tgu';
      return {
        id: typeof item.id === 'string' ? item.id : '',
        keyHash: typeof item.keyHash === 'string' ? item.keyHash : '',
        keyPreview: typeof item.keyPreview === 'string' ? item.keyPreview : undefined,
        ownerName:
          typeof item.ownerName === 'string' && item.ownerName.trim()
            ? item.ownerName
            : 'Без имени',
        appId,
        actionType: isValidActionType(item.actionType)
          ? item.actionType
          : 'params_updated',
        changes: sanitizeDiffItems(item.changes),
        requestId: typeof item.requestId === 'string' ? item.requestId : undefined,
        comment: typeof item.comment === 'string' ? item.comment : undefined,
        changedBy:
          typeof item.changedBy === 'string' && item.changedBy.trim()
            ? item.changedBy
            : 'Администратор',
        createdAt: typeof item.createdAt === 'string' ? item.createdAt : null,
        source: 'local',
      };
    });
  } catch {
    return [];
  }
}

function writeLocalChangeHistory(items: LicenseChangeHistoryEntry[]): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    storage.setItem(LOCAL_CHANGE_HISTORY_KEY, JSON.stringify(items.slice(0, 300)));
  } catch {
    // ignore storage errors
  }
}

function generateHistoryId(appId: AppId): string {
  const bytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `hist_${appId}_${Date.now().toString(36)}_${hex}`;
}

export interface RecordLicenseChangeHistoryInput {
  keyHash: string;
  keyPreview?: string;
  ownerName: string;
  appId: AppId;
  actionType: LicenseChangeHistoryActionType;
  changes: LicenseChangeHistoryDiffItem[];
  requestId?: string;
  comment?: string;
  changedBy?: string;
}

export const HISTORY_ACTION_LABELS: Record<LicenseChangeHistoryActionType, string> = {
  request_applied: 'Применён запрос пользователя',
  params_updated: 'Изменены параметры расчёта',
  permissions_updated: 'Изменены права доступа',
  unlocked: 'Сброшена фиксация варианта',
  status_changed: 'Изменён статус / архив ключа',
  master_changed: 'Изменён статус мастер-лицензии',
  owner_updated: 'Обновлены данные владельца',
};

export async function recordLicenseChangeHistory(
  input: RecordLicenseChangeHistoryInput
): Promise<LicenseChangeHistoryEntry> {
  const validAppId: AppId = isValidAppId(input.appId) ? input.appId : 'tgu';
  const ownerName = (input.ownerName || 'Пользователь').trim().slice(0, 120) || 'Пользователь';
  const cleanChanges = sanitizeDiffItems(input.changes);
  const cleanKeyPreview = input.keyPreview ? input.keyPreview.trim().slice(0, 40) : undefined;
  const cleanComment = input.comment ? input.comment.trim().slice(0, 500) : undefined;
  const cleanRequestId =
    input.requestId && /^[a-zA-Z0-9_-]{1,128}$/.test(input.requestId)
      ? input.requestId
      : undefined;

  const adminEmail = auth?.currentUser?.email;
  const changedBy = (input.changedBy || adminEmail || 'Администратор (локально)')
    .trim()
    .slice(0, 200);

  const id = generateHistoryId(validAppId);
  const nowIso = new Date().toISOString();
  const keyHash = (input.keyHash || '').trim();

  const localEntry: LicenseChangeHistoryEntry = {
    id,
    keyHash,
    keyPreview: cleanKeyPreview,
    ownerName,
    appId: validAppId,
    actionType: input.actionType,
    changes: cleanChanges,
    requestId: cleanRequestId,
    comment: cleanComment,
    changedBy,
    createdAt: nowIso,
    source: db && auth && isSignedInAdmin(auth.currentUser) ? 'cloud' : 'local',
  };

  const existing = getLocalChangeHistory();
  writeLocalChangeHistory([{ ...localEntry, source: 'local' }, ...existing]);
  dispatchChangeHistoryEvent();

  if (
    !db ||
    !auth ||
    !isSignedInAdmin(auth.currentUser) ||
    !/^[a-f0-9]{64}$/.test(keyHash)
  ) {
    return { ...localEntry, source: 'local' };
  }

  const cloudPayload: Record<string, unknown> = {
    id,
    keyHash,
    ownerName,
    appId: validAppId,
    actionType: input.actionType,
    changes: cleanChanges,
    changedBy,
    createdAt: serverTimestamp(),
  };
  if (cleanKeyPreview) cloudPayload.keyPreview = cleanKeyPreview;
  if (cleanRequestId) cloudPayload.requestId = cleanRequestId;
  if (cleanComment) cloudPayload.comment = cleanComment;

  try {
    await setDoc(doc(db, CHANGE_HISTORY_COL, id), cloudPayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${CHANGE_HISTORY_COL}/${id}`);
  }

  return localEntry;
}

function mapCloudDocToHistory(
  d: QueryDocumentSnapshot<DocumentData>
): LicenseChangeHistoryEntry {
  const data = d.data() as Record<string, unknown>;
  const appId: AppId = isValidAppId(data.appId) ? data.appId : 'tgu';
  return {
    id: typeof data.id === 'string' ? data.id : d.id,
    keyHash: typeof data.keyHash === 'string' ? data.keyHash : '',
    keyPreview: typeof data.keyPreview === 'string' ? data.keyPreview : undefined,
    ownerName:
      typeof data.ownerName === 'string' && data.ownerName.trim()
        ? data.ownerName
        : APP_DEFINITIONS[appId].label,
    appId,
    actionType: isValidActionType(data.actionType)
      ? data.actionType
      : 'params_updated',
    changes: sanitizeDiffItems(data.changes),
    requestId: typeof data.requestId === 'string' ? data.requestId : undefined,
    comment: typeof data.comment === 'string' ? data.comment : undefined,
    changedBy: typeof data.changedBy === 'string' ? data.changedBy : 'Администратор',
    createdAt: tsToIso(data.createdAt as Timestamp | null | undefined),
    source: 'cloud',
  };
}

function sortHistoryDesc(
  list: LicenseChangeHistoryEntry[]
): LicenseChangeHistoryEntry[] {
  return [...list].sort((a, b) => {
    const ta = a.createdAt ? Date.parse(a.createdAt) : 0;
    const tb = b.createdAt ? Date.parse(b.createdAt) : 0;
    return tb - ta;
  });
}

export function subscribeAdminChangeHistoryCloud(
  onData: (entries: LicenseChangeHistoryEntry[]) => void,
  onError: (err: Error) => void
): () => void {
  if (!db || !auth || !isSignedInAdmin(auth.currentUser)) {
    return () => {};
  }

  let cancelled = false;
  const liveMap = new Map<string, LicenseChangeHistoryEntry>();
  const extraPagesMap = new Map<string, LicenseChangeHistoryEntry>();
  let firstBatchLoaded = false;

  const emit = () => {
    if (!firstBatchLoaded) return;
    const merged = new Map<string, LicenseChangeHistoryEntry>(extraPagesMap);
    for (const [k, v] of liveMap.entries()) {
      merged.set(k, v);
    }
    onData(sortHistoryDesc(Array.from(merged.values())));
  };

  const loadRemainingPages = async (
    initialLastDoc?: QueryDocumentSnapshot<DocumentData>
  ) => {
    if (!db || !initialLastDoc) return;
    let cursor: QueryDocumentSnapshot<DocumentData> | undefined = initialLastDoc;
    while (!cancelled && cursor) {
      try {
        const snap: QuerySnapshot<DocumentData> = await getDocs(
          query(
            collection(db, CHANGE_HISTORY_COL),
            orderBy(documentId()),
            startAfter(cursor),
            limit(PAGE_SIZE)
          )
        );
        if (cancelled) return;
        snap.docs.forEach((d) => {
          extraPagesMap.set(d.id, mapCloudDocToHistory(d));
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
            handleFirestoreError(err, OperationType.LIST, CHANGE_HISTORY_COL);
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
    query(collection(db, CHANGE_HISTORY_COL), orderBy(documentId()), limit(PAGE_SIZE)),
    (snap) => {
      liveMap.clear();
      snap.docs.forEach((d) => liveMap.set(d.id, mapCloudDocToHistory(d)));
      firstBatchLoaded = true;
      emit();

      if (!tailFetchStarted && snap.docs.length === PAGE_SIZE) {
        tailFetchStarted = true;
        void loadRemainingPages(snap.docs[snap.docs.length - 1]);
      }
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, CHANGE_HISTORY_COL);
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

export async function deleteChangeHistoryEntryCloud(id: string): Promise<void> {
  if (!db || !auth || !isSignedInAdmin(auth.currentUser)) {
    throw new Error('Требуется вход администратора.');
  }
  try {
    await deleteDoc(doc(db, CHANGE_HISTORY_COL, id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${CHANGE_HISTORY_COL}/${id}`);
  }
}

export function deleteLocalChangeHistoryEntry(id: string): void {
  const list = getLocalChangeHistory();
  writeLocalChangeHistory(list.filter((entry) => entry.id !== id));
  dispatchChangeHistoryEvent();
}
