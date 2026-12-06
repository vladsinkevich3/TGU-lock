/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Облачный реестр лицензий на базе Firebase Firestore (синхронизация между устройствами и пользователями)
 */

import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  updateDoc,
  writeBatch,
  serverTimestamp,
  increment,
  limit,
  query,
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
  LicenseScope,
  LicenseSubject,
  CURRENT_APP_SUBJECT,
  MAX_MASTER_KEYS_PER_SUBJECT,
  SUBJECTS_INFO,
  ActivationResult,
  ManagedLicenseRecord,
  SCOPES_INFO,
  BUILT_IN_KEYS,
  VALID_HASHES,
  isSingleKeySubject,
  isValidLicenseSubject,
  inferSubjectFromKeyCode,
  inferSubjectFromPairId,
  formatWrongSubjectMessage,
  hashLicenseKey,
  generateLicenseKey,
  generatePairId,
  activateLicense as activateLicenseLocal,
  getActiveLicenseSession,
  saveActiveLicenseSession,
  saveKeySnapshot,
  getSavedKeySnapshot,
  clearSavedKeySnapshot,
  clearCalculationLock,
  clearLicense,
  lockCalculation,
  stripUndefinedDeep,
  dispatchLicenseChangeEvent,
} from './license';

const LICENSES_COL = 'licenses';
const ADMIN_LICENSES_COL = 'admin_licenses';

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
  adminRevision: number;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

interface CloudAdminLicenseMetaDoc {
  keyHash: string;
  keyCode: string;
  ownerName: string;
  scope: LicenseScope;
  subject?: LicenseSubject;
  pairId: string;
  active: boolean;
  notes?: string;
  isBuiltIn?: boolean;
  archived?: boolean;
  isMaster?: boolean;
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

export interface RemoteLicenseUpdatePayload {
  scope: LicenseScope;
  keyHash: string;
  active: boolean;
  locked: boolean;
  isMaster?: boolean;
  adminRevision: number;
  rawCipherPreview?: string;
  cipherSnapshot?: DecodedCipher | null;
  basementOverrides?: Partial<CalculationOverrides> | null;
}

/**
 * Активация ключа с приоритетной проверкой в Firebase Firestore.
 * - Отклоняет отключенные администратором ключи (active === false).
 * - При повторной активации восстанавливает ранее зафиксированный шифр / параметры подвала.
 * - Применяет параметры, отредактированные администратором.
 * - При отсутствии документа в облаке проверяет встроенные и локальные ключи.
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

  const inferredPrefixSubject = inferSubjectFromKeyCode(trimmed);
  if (inferredPrefixSubject && inferredPrefixSubject !== expectedSubject) {
    return {
      success: false,
      wrongSubject: true,
      subject: inferredPrefixSubject,
      message: formatWrongSubjectMessage(inferredPrefixSubject, expectedSubject),
    };
  }

  const keyHash = await hashLicenseKey(trimmed);

  // Мгновенное отклонение встроенных ключей Теплофизики в других приложениях (ТГУ, Экология)
  const isBuiltInTeplofizKey =
    VALID_HASHES.cipher.has(keyHash) ||
    VALID_HASHES.basement.has(keyHash) ||
    BUILT_IN_KEYS.some((b) => b.hash === keyHash && (b.subject ?? 'teplofiz') === 'teplofiz');
  if (isBuiltInTeplofizKey && expectedSubject !== 'teplofiz') {
    return {
      success: false,
      wrongSubject: true,
      subject: 'teplofiz',
      message: formatWrongSubjectMessage('teplofiz', expectedSubject),
    };
  }

  if (db && /^[a-f0-9]{64}$/.test(keyHash)) {
    const docPath = `${LICENSES_COL}/${keyHash}`;
    try {
      const snap = await Promise.race([
        getDoc(doc(db, LICENSES_COL, keyHash)),
        new Promise<never>((_, reject) =>
          window.setTimeout(() => reject(new Error('firestore-timeout')), 3500)
        ),
      ]);
      if (snap.exists()) {
        const data = snap.data() as CloudLicenseStateDoc;
        const builtInMatch = BUILT_IN_KEYS.find((b) => b.hash === keyHash);
        const docSubject: LicenseSubject | null = isValidLicenseSubject(data.subject)
          ? data.subject
          : builtInMatch?.subject ??
            inferSubjectFromKeyCode(trimmed) ??
            inferSubjectFromPairId(data.pairId);

        if (docSubject && docSubject !== expectedSubject) {
          return {
            success: false,
            wrongSubject: true,
            subject: docSubject,
            message: formatWrongSubjectMessage(docSubject, expectedSubject),
          };
        }
        if (expectedSubject !== 'teplofiz' && !docSubject) {
          return {
            success: false,
            wrongSubject: true,
            subject: 'teplofiz',
            message: formatWrongSubjectMessage('teplofiz', expectedSubject),
          };
        }

        const isKeyMaster = Boolean(data.isMaster);

        if (data.active === false) {
          return {
            success: false,
            disabled: true,
            message: 'Эта лицензия отключена администратором. Обратитесь к администратору.',
          };
        }

        const singleKeyMode = isSingleKeySubject(expectedSubject);
        const effectiveScope: LicenseScope = singleKeyMode ? 'cipher' : data.scope;

        if (!singleKeyMode && data.scope !== scope && !isKeyMaster) {
          return {
            success: false,
            message: `Этот ключ предназначен для области «${SCOPES_INFO[data.scope].title}», а не «${SCOPES_INFO[scope].title}».`,
          };
        }

        // Отмечаем первую активацию в Firestore
        if (!data.activated) {
          try {
            await updateDoc(doc(db, LICENSES_COL, keyHash), {
              activated: true,
              activatedAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } catch (updErr) {
            console.warn('Не удалось отметить activated в Firestore:', updErr);
          }
        }

        if (isKeyMaster) {
          const targetScope: LicenseScope = singleKeyMode ? 'cipher' : data.scope;
          clearCalculationLock('cipher', expectedSubject);
          clearCalculationLock('basement', expectedSubject);
          saveActiveLicenseSession(targetScope, keyHash, {
            isCloud: true,
            adminRevision: data.adminRevision ?? 0,
            isMaster: true,
            subject: expectedSubject,
          });
          return {
            success: true,
            keyHash,
            activatedScope: targetScope,
            subject: expectedSubject,
            isCloud: true,
            restored: false,
            locked: false,
            isMaster: true,
            adminRevision: data.adminRevision ?? 0,
            message:
              'Мастер-лицензия активирована! Открыт полный доступ к выбранному предмету без ограничений и фиксации.',
          };
        }

        const localVault = getSavedKeySnapshot<unknown>(keyHash);
        const cloudSnap =
          effectiveScope === 'cipher' ? data.cipherSnapshot ?? null : data.basementOverrides ?? null;

        // Если в облаке уже зафиксирован расчёт — ВСЕГДА восстанавливаем его (запрещаем ввод нового шифра)
        if (data.locked && cloudSnap) {
          saveActiveLicenseSession(effectiveScope, keyHash, {
            isCloud: true,
            adminRevision: data.adminRevision ?? 0,
            isMaster: false,
            subject: expectedSubject,
          });
          lockCalculation(effectiveScope, cloudSnap, data.rawCipherPreview, expectedSubject);
          return {
            success: true,
            keyHash,
            activatedScope: effectiveScope,
            subject: expectedSubject,
            isCloud: true,
            restored: true,
            locked: true,
            isMaster: false,
            adminRevision: data.adminRevision ?? 0,
            cipherSnapshot: effectiveScope === 'cipher' ? (cloudSnap as DecodedCipher) : undefined,
            basementOverrides:
              effectiveScope === 'basement' ? (cloudSnap as Partial<CalculationOverrides>) : undefined,
            message: singleKeyMode
              ? 'Единый ключ ТГУ активирован! Восстановлен ранее зафиксированный вариант расчёта.'
              : effectiveScope === 'cipher'
              ? 'Ключ активирован! Восстановлен ранее зафиксированный шифр расчёта.'
              : 'Ключ подвала активирован! Восстановлены ранее зафиксированные параметры подвала.',
          };
        }

        // Если администратор явно снял фиксацию (adminRevision > 0 && !data.locked) — очищаем локальную блокировку
        if (data.adminRevision > 0 && !data.locked) {
          clearSavedKeySnapshot(keyHash);
          clearCalculationLock(effectiveScope, expectedSubject);
        } else if (!data.locked && localVault?.locked && localVault.snapshot) {
          // Если ранее было зафиксировано оффлайн в этом браузере — восстанавливаем и синхронизируем в облако
          saveActiveLicenseSession(effectiveScope, keyHash, {
            isCloud: true,
            adminRevision: data.adminRevision ?? 0,
            isMaster: false,
            subject: expectedSubject,
          });
          lockCalculation(effectiveScope, localVault.snapshot, localVault.rawCipherPreview, expectedSubject);
          void syncLockToCloud(effectiveScope, localVault.snapshot, localVault.rawCipherPreview || '', true, expectedSubject);
          return {
            success: true,
            keyHash,
            activatedScope: effectiveScope,
            subject: expectedSubject,
            isCloud: true,
            restored: true,
            locked: true,
            isMaster: false,
            adminRevision: data.adminRevision ?? 0,
            cipherSnapshot:
              effectiveScope === 'cipher' ? (localVault.snapshot as DecodedCipher) : undefined,
            basementOverrides:
              effectiveScope === 'basement'
                ? (localVault.snapshot as Partial<CalculationOverrides>)
                : undefined,
            message: singleKeyMode
              ? 'Единый ключ ТГУ повторно активирован! Восстановлен ранее зафиксированный вариант расчёта.'
              : effectiveScope === 'cipher'
              ? 'Ключ повторно активирован! Восстановлен ранее зафиксированный шифр.'
              : 'Ключ подвала повторно активирован! Восстановлены ранее зафиксированные параметры.',
          };
        } else {
          clearCalculationLock(effectiveScope, expectedSubject);
        }

        saveActiveLicenseSession(effectiveScope, keyHash, {
          isCloud: true,
          adminRevision: data.adminRevision ?? 0,
          isMaster: false,
          subject: expectedSubject,
        });

        return {
          success: true,
          keyHash,
          activatedScope: effectiveScope,
          subject: expectedSubject,
          isCloud: true,
          restored: Boolean(cloudSnap),
          locked: false,
          isMaster: false,
          adminRevision: data.adminRevision ?? 0,
          cipherSnapshot: effectiveScope === 'cipher' ? (cloudSnap as DecodedCipher | null) : undefined,
          basementOverrides:
            effectiveScope === 'basement' ? (cloudSnap as Partial<CalculationOverrides> | null) : undefined,
          message: singleKeyMode
            ? 'Единый ключ ТГУ активирован! Открыты все 47 вариантов, расчёты, чертежи, печать и отчёт Word (.docx).'
            : `Ключ успешно активирован! Доступ к разделу «${SCOPES_INFO[effectiveScope].title}» открыт.`,
        };
      }
    } catch (err) {
      const { isOffline } = isPermissionOrOfflineError(err);
      const localAttempt = await activateLicenseLocal(scope, trimmed, expectedSubject);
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

  // Запасной путь: встроенные 10 тестовых ключей и локальный реестр
  return activateLicenseLocal(scope, trimmed, expectedSubject);
}

// Дебаунс-таймеры для тюнинга разрешённых параметров (экономия квоты записи Firestore)
const syncTimers: Partial<Record<LicenseScope, number>> = {};

/**
 * Синхронизация зафиксированного расчёта или разрешённых правок (δут, пароизоляция, длины контуров) в Firestore
 */
export async function syncLockToCloud<T>(
  scope: LicenseScope,
  snapshot: T,
  rawCipherPreview: string,
  isInitialLock: boolean,
  subject: LicenseSubject = CURRENT_APP_SUBJECT
): Promise<void> {
  if (!db) return;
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
      if (!existingData.active || existingData.isMaster) return;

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
        // Уже зафиксирован — отправляем только разрешённое обновление снимка (правила Firestore проверят неизменность ядра)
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

  // Для последующих подборов δут / пароизоляции / длин труб — дебаунс 1.5 сек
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
 * - мгновенное отключение при active: false от администратора
 * - мгновенное применение новых параметров при правке администратором (adminRevision)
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

  let lastAdminRevision: number | null =
    getActiveLicenseSession(scope, expectedSubject)?.adminRevision ?? null;
  let lastLockedState: boolean | null = null;
  let lastMasterState: boolean | null = Boolean(
    getActiveLicenseSession(scope, expectedSubject)?.isMaster
  );
  let isFirstSnapshot = true;

  const ref = doc(db, LICENSES_COL, keyHash);
  const unsubscribe = onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        // Встроенный ключ может быть ещё не импортирован в Firestore — не сбрасываем его
        return;
      }
      const data = snap.data() as CloudLicenseStateDoc;
      const docSubject = isValidLicenseSubject(data.subject)
        ? data.subject
        : inferSubjectFromPairId(data.pairId);

      if (data.active === false || (docSubject && docSubject !== expectedSubject)) {
        clearLicense(scope, expectedSubject);
        callbacks.onRevoked();
        return;
      }

      const incomingRev = typeof data.adminRevision === 'number' ? data.adminRevision : 0;
      const incomingMaster = Boolean(data.isMaster);
      const revChanged = lastAdminRevision !== null && incomingRev > lastAdminRevision;
      const lockChanged = lastLockedState !== null && data.locked !== lastLockedState;
      const masterChanged = lastMasterState !== null && incomingMaster !== lastMasterState;

      // При первом снимке после загрузки страницы — тоже применяем облачный снимок, если adminRevision/isMaster изменились
      const shouldApply =
        revChanged ||
        lockChanged ||
        masterChanged ||
        (isFirstSnapshot &&
          !incomingMaster &&
          ((lastAdminRevision !== null && incomingRev > lastAdminRevision) ||
            (data.locked && (data.cipherSnapshot || data.basementOverrides))));

      isFirstSnapshot = false;
      lastAdminRevision = incomingRev;
      lastLockedState = data.locked;
      lastMasterState = incomingMaster;

      if (shouldApply) {
        const currentSession = getActiveLicenseSession(scope, expectedSubject);
        if (currentSession && currentSession.keyHash === keyHash) {
          saveActiveLicenseSession(scope, keyHash, {
            isCloud: true,
            adminRevision: incomingRev,
            isMaster: incomingMaster,
            subject: expectedSubject,
          });
        }
        const snapPayload =
          scope === 'cipher' ? data.cipherSnapshot ?? null : data.basementOverrides ?? null;
        if (incomingMaster) {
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
            locked: incomingMaster ? false : data.locked,
            isMaster: incomingMaster,
            adminRevision: incomingRev,
            rawCipherPreview: data.rawCipherPreview,
            cipherSnapshot: data.cipherSnapshot ?? null,
            basementOverrides: data.basementOverrides ?? null,
          },
          revChanged || lockChanged || masterChanged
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
// АДМИНИСТРАТОРСКИЕ ОПЕРАЦИИ (требуется Google-вход vladsinkevich3@gmail.com)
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
    const subject: LicenseSubject = isValidLicenseSubject(meta?.subject)
      ? meta.subject
      : isValidLicenseSubject(state?.subject)
      ? state.subject
      : builtIn?.subject ??
        inferSubjectFromKeyCode(keyCode) ??
        inferSubjectFromPairId(pairId) ??
        'teplofiz';

    list.push({
      keyHash,
      keyCode,
      ownerName: meta?.ownerName ?? builtIn?.ownerName ?? 'Неизвестный пользователь',
      scope,
      subject,
      pairId: meta?.pairId ?? state?.pairId ?? builtIn?.pairId ?? keyHash.slice(0, 12),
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
      isMaster: Boolean(state?.isMaster ?? meta?.isMaster),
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

export function subscribeAdminCloudLicenses(
  onData: (records: ManagedLicenseRecord[]) => void,
  onError: (err: Error) => void
): () => void {
  if (!db || !auth || !isSignedInAdmin(auth.currentUser)) {
    return () => {};
  }

  const metaMap = new Map<string, CloudAdminLicenseMetaDoc>();
  const stateMap = new Map<string, CloudLicenseStateDoc>();
  let metaLoaded = false;
  let stateLoaded = false;

  const emit = () => {
    if (metaLoaded || stateLoaded) {
      onData(mergeAdminAndStateDocs(metaMap, stateMap));
    }
  };

  const unsubMeta = onSnapshot(
    query(collection(db, ADMIN_LICENSES_COL), limit(200)),
    (snap) => {
      metaMap.clear();
      snap.forEach((d) => metaMap.set(d.id, d.data() as CloudAdminLicenseMetaDoc));
      metaLoaded = true;
      emit();
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, ADMIN_LICENSES_COL);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );

  const unsubState = onSnapshot(
    query(collection(db, LICENSES_COL), limit(200)),
    (snap) => {
      stateMap.clear();
      snap.forEach((d) => stateMap.set(d.id, d.data() as CloudLicenseStateDoc));
      stateLoaded = true;
      emit();
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, LICENSES_COL);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );

  return () => {
    unsubMeta();
    unsubState();
  };
}

export async function createLicensePairCloud(
  ownerName: string,
  notes = '',
  subject: LicenseSubject = CURRENT_APP_SUBJECT
): Promise<{ cipherCode: string; basementCode?: string; pairId: string; subject: LicenseSubject }> {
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
    const metaPayload: Record<string, unknown> = {
      keyHash: item.hash,
      keyCode: item.code,
      ownerName: cleanName,
      scope: item.scope,
      subject: validSubject,
      pairId,
      active: true,
      isBuiltIn: false,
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
 * Явный разовый импорт 10 встроенных ключей в Firestore (по кнопке админа)
 */
export async function seedBuiltInLicensesCloud(): Promise<number> {
  const uid = requireCloudAdminUid();
  if (!db) throw new Error('Firestore не инициализирован.');

  const existingSnap = await getDocs(query(collection(db, LICENSES_COL), limit(200)));
  const existingIds = new Set(existingSnap.docs.map((d) => d.id));

  const batch = writeBatch(db);
  const now = serverTimestamp();
  let added = 0;

  for (const b of BUILT_IN_KEYS) {
    if (existingIds.has(b.hash)) continue;
    added++;
    batch.set(doc(db, ADMIN_LICENSES_COL, b.hash), {
      keyHash: b.hash,
      keyCode: b.code,
      ownerName: b.ownerName,
      scope: b.scope,
      subject: b.subject,
      pairId: b.pairId,
      active: true,
      isBuiltIn: true,
      createdBy: uid,
      createdAt: now,
      updatedAt: now,
    });
    batch.set(doc(db, LICENSES_COL, b.hash), {
      keyHash: b.hash,
      scope: b.scope,
      subject: b.subject,
      pairId: b.pairId,
      active: true,
      activated: false,
      locked: false,
      rawCipherPreview: '',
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

/**
 * Перемещение лицензий в архив или возврат из архива (НЕ отключает ключи, меняет только admin_licenses).
 */
export async function setLicensesArchivedCloud(
  keyHashes: string[],
  archived: boolean
): Promise<void> {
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
 * Назначение до 3 мастер-ключей для выбранного предмета в Firestore (без затрагивания других предметов).
 */
export async function setMasterKeysForSubjectCloud(
  allRecords: ManagedLicenseRecord[],
  subject: LicenseSubject,
  targetKeyHashes: string[]
): Promise<void> {
  requireCloudAdminUid();
  if (!db) return;

  const subjectRecords = allRecords.filter((r) => r.subject === subject);
  const subjectHashSet = new Set(subjectRecords.map((r) => r.keyHash));
  const nextHashes = Array.from(
    new Set(targetKeyHashes.filter((h) => subjectHashSet.has(h)))
  ).slice(0, MAX_MASTER_KEYS_PER_SUBJECT);
  const nextSet = new Set(nextHashes);

  const toClear = subjectRecords.filter((r) => r.isMaster && !nextSet.has(r.keyHash));
  const toSet = subjectRecords.filter((r) => nextSet.has(r.keyHash) && !r.isMaster);

  if (toClear.length === 0 && toSet.length === 0) return;

  const batch = writeBatch(db);
  const now = serverTimestamp();

  for (const r of toClear) {
    batch.update(doc(db, ADMIN_LICENSES_COL, r.keyHash), {
      isMaster: false,
      updatedAt: now,
    });
    batch.update(doc(db, LICENSES_COL, r.keyHash), {
      isMaster: false,
      adminRevision: increment(1),
      updatedAt: now,
    });
  }

  for (const r of toSet) {
    batch.update(doc(db, ADMIN_LICENSES_COL, r.keyHash), {
      isMaster: true,
      updatedAt: now,
    });
    batch.update(doc(db, LICENSES_COL, r.keyHash), {
      isMaster: true,
      adminRevision: increment(1),
      updatedAt: now,
    });
  }

  const firstHash = (toSet[0] ?? toClear[0]).keyHash;
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${LICENSES_COL}/${firstHash}`);
  }

  // Немедленно обновляем активную облачную сессию своего предмета в текущем браузере
  const clearedSet = new Set(toClear.map((r) => r.keyHash));
  const setSet = new Set(toSet.map((r) => r.keyHash));
  for (const scope of ['cipher', 'basement'] as const) {
    const ses = getActiveLicenseSession(scope, subject);
    if (!ses) continue;
    if (setSet.has(ses.keyHash)) {
      clearCalculationLock('cipher', subject);
      clearCalculationLock('basement', subject);
      saveActiveLicenseSession(scope, ses.keyHash, {
        isCloud: true,
        adminRevision: (ses.adminRevision ?? 0) + 1,
        isMaster: true,
        subject,
      });
    } else if (clearedSet.has(ses.keyHash)) {
      saveActiveLicenseSession(scope, ses.keyHash, {
        isCloud: true,
        adminRevision: (ses.adminRevision ?? 0) + 1,
        isMaster: false,
        subject,
      });
    }
  }

  dispatchLicenseChangeEvent();
}

export async function toggleMasterKeyCloud(
  allRecords: ManagedLicenseRecord[],
  targetKeyHash: string,
  makeMaster: boolean
): Promise<void> {
  const target = allRecords.find((r) => r.keyHash === targetKeyHash);
  if (!target) throw new Error('Ключ не найден.');
  const currentForSubject = allRecords
    .filter((r) => r.subject === target.subject && r.isMaster)
    .map((r) => r.keyHash);

  if (makeMaster) {
    if (currentForSubject.includes(targetKeyHash)) return;
    if (currentForSubject.length >= MAX_MASTER_KEYS_PER_SUBJECT) {
      throw new Error(
        `Для предмета «${SUBJECTS_INFO[target.subject].label}» уже выбрано максимум ${MAX_MASTER_KEYS_PER_SUBJECT} мастер-ключа. Сначала снимите один из них.`
      );
    }
    await setMasterKeysForSubjectCloud(allRecords, target.subject, [
      ...currentForSubject,
      targetKeyHash,
    ]);
    return;
  }

  await setMasterKeysForSubjectCloud(
    allRecords,
    target.subject,
    currentForSubject.filter((h) => h !== targetKeyHash)
  );
}

/**
 * Назначение или снятие мастер-лицензии по паре в Firestore (оставлено для обратной совместимости).
 */
export async function setMasterPairCloud(
  allRecords: ManagedLicenseRecord[],
  targetPairId: string | null,
  subject: LicenseSubject = CURRENT_APP_SUBJECT
): Promise<void> {
  const targetHashes = targetPairId
    ? allRecords
        .filter((r) => r.pairId === targetPairId && r.subject === subject)
        .map((r) => r.keyHash)
        .slice(0, MAX_MASTER_KEYS_PER_SUBJECT)
    : [];
  await setMasterKeysForSubjectCloud(allRecords, subject, targetHashes);
}

export async function updateLicenseOwnerCloud(
  keyHash: string,
  ownerName: string,
  notes?: string
): Promise<void> {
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
    cipherSnapshot?: DecodedCipher | null;
    basementOverrides?: Partial<CalculationOverrides> | null;
    locked: boolean;
    rawCipherPreview?: string;
  }
): Promise<void> {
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
