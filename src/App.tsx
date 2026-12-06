/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Главный компонент веб-приложения «Теплофизика-Калькулятор» (БНТУ)
 */

import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import confetti from 'canvas-confetti';
import { Shield, Save, RotateCcw, ArrowRight } from 'lucide-react';
import { Header } from './components/Header';
import { TaskCipherInput } from './components/TaskCipherInput';
import { WallCalculator } from './components/WallCalculator';
import { MoistureChart } from './components/MoistureChart';
import { RoofCalculator } from './components/RoofCalculator';
import {
  BasementCalculator,
  BASEMENT_OVERRIDE_KEYS,
  extractBasementOverrides,
  preserveLockedBasementOverrides,
} from './components/BasementCalculator';
import { WindowCalculator } from './components/WindowCalculator';
import { AutoCadCalculator } from './components/AutoCadCalculator';
import { ReportPreview } from './components/ReportPreview';
import { ProjectsModal } from './components/ProjectsModal';
import { ExcelPasswordModal, ExportPasswordTarget } from './components/ExcelPasswordModal';
import { CalculationOverridesEditor } from './components/CalculationOverridesEditor';
import { MaterialsCatalogModal } from './components/MaterialsCatalogModal';
import { InstructionModal } from './components/InstructionModal';
import { NormativeWarningBanner } from './components/NormativeWarningBanner';
import { LicenseModal } from './components/LicenseModal';
import {
  AdminLicensesTab,
  AdminWorkspaceEditRequest,
} from './components/AdminLicensesTab';
import {
  DecodedCipher,
  CalculationOverrides,
  PDF_REFERENCE_CIPHER,
  formatCipherString,
} from './logic/decodeCipher';
import { calculateCoursework } from './logic/calculations';
import { exportCourseworkToExcel } from './export/excelExport';
import { exportCourseworkToWord } from './export/wordExport';
import { exportReportToPdf } from './export/pdfExport';
import { saveProject } from './db/projectsDb';
import {
  ActivationResult,
  LicenseScope,
  LicenseStatus,
  ManagedLicenseRecord,
  getLicenseStatus,
  getActiveKeyHash,
  isMasterLicenseActive,
  isWordExportLicensed,
  subscribeLicenseChanges,
  isCalculationLocked,
  getLockedSnapshot,
  lockCalculation,
  clearCalculationLock,
  formatBasementPreview,
  upsertLocalAdminLicense,
} from './logic/license';
import {
  syncLockToCloud,
  subscribeToActiveLicenseCloud,
  updateLicenseParamsCloud,
} from './logic/firebaseLicense';
import { auth, isSignedInAdmin } from './firebase';
import {
  CreatorContactInfo,
  getLocalCreatorContact,
  getSafeTelegramUrl,
  subscribeCreatorContactChanges,
  fetchCreatorContactFromCloud,
} from './logic/creatorSettings';

const TUNING_OVERRIDE_KEYS: ReadonlyArray<keyof CalculationOverrides> = [
  'wallVaporBarrier',
  'roofVaporBarrier',
  'wallInsulationThickness',
  'roofInsulationThickness',
  'windowOverride',
  'windowTerrainType',
];

function mirrorTuningOverrides(
  target: CalculationOverrides | undefined,
  source: CalculationOverrides | undefined
): CalculationOverrides | undefined {
  const next: CalculationOverrides = { ...(target || {}) };
  for (const key of TUNING_OVERRIDE_KEYS) {
    const val = source?.[key];
    if (val === undefined) {
      delete next[key];
    } else {
      (next as Record<string, unknown>)[key] = val;
    }
  }
  return Object.keys(next).length > 0 ? next : undefined;
}

interface AdminEditSession {
  req: AdminWorkspaceEditRequest;
  keepCipherLocked: boolean;
  keepBasementLocked: boolean;
  saving: boolean;
  prevCipher: DecodedCipher;
  prevDraftCipher: DecodedCipher;
  prevBasementDraft: Partial<CalculationOverrides>;
  prevCipherLocked: boolean;
  prevBasementLocked: boolean;
}

function mergeBasementOverrides(
  baseOverrides: CalculationOverrides | undefined,
  basementOv: Partial<CalculationOverrides>
): CalculationOverrides | undefined {
  const next: CalculationOverrides = { ...(baseOverrides || {}) };
  for (const key of BASEMENT_OVERRIDE_KEYS) {
    if (basementOv[key] === undefined) {
      delete next[key];
    } else {
      (next as Record<string, unknown>)[key] = basementOv[key];
    }
  }
  return Object.keys(next).length > 0 ? next : undefined;
}

function stripBasementOverrides(
  baseOverrides: CalculationOverrides | undefined
): CalculationOverrides | undefined {
  if (!baseOverrides) return undefined;
  const next: CalculationOverrides = { ...baseOverrides };
  for (const key of BASEMENT_OVERRIDE_KEYS) {
    delete next[key];
  }
  return Object.keys(next).length > 0 ? next : undefined;
}

function cloneDecodedCipher(source: DecodedCipher): DecodedCipher {
  try {
    return JSON.parse(JSON.stringify(source)) as DecodedCipher;
  } catch {
    return {
      ...source,
      overrides: source.overrides ? { ...source.overrides } : undefined,
    };
  }
}

function loadInitialCipher(): DecodedCipher {
  if (isMasterLicenseActive()) {
    return PDF_REFERENCE_CIPHER;
  }
  const status = getLicenseStatus();
  let initial: DecodedCipher = PDF_REFERENCE_CIPHER;
  if (status.cipher && isCalculationLocked('cipher')) {
    const snap = getLockedSnapshot<DecodedCipher>('cipher');
    if (snap && snap.cityCode && snap.wallCode) {
      initial = snap;
    }
  }
  if (status.basement && isCalculationLocked('basement')) {
    const bSnap = getLockedSnapshot<Partial<CalculationOverrides>>('basement');
    if (bSnap) {
      initial = {
        ...initial,
        overrides: mergeBasementOverrides(initial.overrides, bSnap),
      };
    }
  }
  return initial;
}

export default function App() {
  const [licenseStatus, setLicenseStatus] = useState<LicenseStatus>(() => getLicenseStatus());
  const [isMasterMode, setIsMasterMode] = useState<boolean>(() => isMasterLicenseActive());
  const [cipherKeyHash, setCipherKeyHash] = useState<string | null>(() =>
    getActiveKeyHash('cipher')
  );
  const [basementKeyHash, setBasementKeyHash] = useState<string | null>(() =>
    getActiveKeyHash('basement')
  );
  const [cipher, setCipher] = useState<DecodedCipher>(() => loadInitialCipher());
  const [draftCipher, setDraftCipher] = useState<DecodedCipher>(() => loadInitialCipher());
  const [basementDraftOverrides, setBasementDraftOverrides] = useState<
    Partial<CalculationOverrides>
  >(() => extractBasementOverrides(loadInitialCipher().overrides));
  const [isCipherLocked, setIsCipherLocked] = useState<boolean>(
    () => !isMasterLicenseActive() && getLicenseStatus().cipher && isCalculationLocked('cipher')
  );
  const [isBasementLocked, setIsBasementLocked] = useState<boolean>(
    () => !isMasterLicenseActive() && getLicenseStatus().basement && isCalculationLocked('basement')
  );
  const [activeTab, setActiveTab] = useState<string>(() => {
    if (typeof window !== 'undefined' && window.location.hash.toLowerCase() === '#admin') {
      return 'admin';
    }
    return 'task';
  });
  const [isProjectsModalOpen, setIsProjectsModalOpen] = useState<boolean>(false);
  const [passwordModalTarget, setPasswordModalTarget] = useState<ExportPasswordTarget | null>(null);
  const [isMaterialsCatalogOpen, setIsMaterialsCatalogOpen] = useState<boolean>(false);
  const [isOverridesEditorOpen, setIsOverridesEditorOpen] = useState<boolean>(false);
  const [isLicenseModalOpen, setIsLicenseModalOpen] = useState<boolean>(false);
  const [licenseModalScope, setLicenseModalScope] = useState<LicenseScope>('cipher');
  const [isInstructionModalOpen, setIsInstructionModalOpen] = useState<boolean>(() => {
    try {
      if (typeof window !== 'undefined' && window.location.hash.toLowerCase() === '#admin') {
        return false;
      }
      return localStorage.getItem('hide_instructions_on_startup') !== 'true';
    } catch {
      return true;
    }
  });
  const [autoCadTarget, setAutoCadTarget] = useState<'wall' | 'roof_void' | 'basement'>('wall');
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [adminEditSession, setAdminEditSession] = useState<AdminEditSession | null>(null);
  const [creatorInfo, setCreatorInfo] = useState<CreatorContactInfo>(() =>
    getLocalCreatorContact()
  );
  const toastTimerRef = useRef<number | null>(null);
  const isApplyingRemoteRef = useRef<boolean>(false);
  const isAdminEditModeRef = useRef<boolean>(false);
  const pendingProjectBasementRef = useRef<Partial<CalculationOverrides> | null>(null);
  isAdminEditModeRef.current = adminEditSession !== null;

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, 3800);
  }, []);

  const openHiddenAdminTab = useCallback(() => {
    setActiveTab('admin');
    setIsInstructionModalOpen(false);
    if (typeof window !== 'undefined' && window.location.hash.toLowerCase() !== '#admin') {
      window.history.replaceState(null, '', '#admin');
    }
  }, []);

  const exitHiddenAdminTab = useCallback(() => {
    setActiveTab('task');
    if (typeof window !== 'undefined' && window.location.hash.toLowerCase() === '#admin') {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  }, []);

  // Скрытые способы открытия админ-вкладки: URL #admin и горячая клавиша Ctrl+Shift+A
  useEffect(() => {
    const handleHashChange = () => {
      if (window.location.hash.toLowerCase() === '#admin') {
        setActiveTab('admin');
        setIsInstructionModalOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && (e.code === 'KeyA' || e.key.toLowerCase() === 'a')) {
        e.preventDefault();
        openHiddenAdminTab();
      }
    };
    window.addEventListener('hashchange', handleHashChange);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('hashchange', handleHashChange);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [openHiddenAdminTab]);

  // Синхронизация контактов автора/администратора (localStorage + однократная загрузка из Firestore)
  useEffect(() => {
    const unsub = subscribeCreatorContactChanges((next) => setCreatorInfo(next));
    void fetchCreatorContactFromCloud();
    return unsub;
  }, []);

  // Синхронизация статусов лицензий и сброс к демо-примеру при выходе из ключа
  useEffect(() => {
    const unsubscribe = subscribeLicenseChanges(() => {
      const nextMaster = isMasterLicenseActive();
      const nextStatus = getLicenseStatus();
      const nextCipherHash = getActiveKeyHash('cipher');
      const nextBasementHash = getActiveKeyHash('basement');
      const nextCipherLocked = !nextMaster && nextStatus.cipher && isCalculationLocked('cipher');
      const nextBasementLocked =
        !nextMaster && nextStatus.basement && isCalculationLocked('basement');

      setIsMasterMode(nextMaster);
      setCipherKeyHash(nextCipherHash);
      setBasementKeyHash(nextBasementHash);

      setLicenseStatus((prev) => {
        if (!isAdminEditModeRef.current && prev.cipher && !nextStatus.cipher) {
          setCipher((cur) => {
            const preservedBasement = nextStatus.basement
              ? extractBasementOverrides(cur.overrides)
              : {};
            const reset: DecodedCipher = {
              ...PDF_REFERENCE_CIPHER,
              overrides: mergeBasementOverrides(PDF_REFERENCE_CIPHER.overrides, preservedBasement),
            };
            setDraftCipher(reset);
            return reset;
          });
        }
        if (!isAdminEditModeRef.current && prev.basement && !nextStatus.basement) {
          setCipher((cur) => {
            const cleaned: DecodedCipher = {
              ...cur,
              overrides: stripBasementOverrides(cur.overrides),
            };
            setBasementDraftOverrides(extractBasementOverrides(cleaned.overrides));
            return cleaned;
          });
        }
        return nextStatus;
      });

      setIsCipherLocked(nextCipherLocked);
      setIsBasementLocked(nextBasementLocked);
    });
    return unsubscribe;
  }, []);

  // Облачная real-time подписка на активный ключ 'cipher' (мгновенное отключение и правки администратора)
  useEffect(() => {
    if (!licenseStatus.cipher || !cipherKeyHash) return;
    return subscribeToActiveLicenseCloud('cipher', cipherKeyHash, {
      onRevoked: () => {
        showToast('Ваша лицензия на расчёт по шифру отключена администратором.');
      },
      onRemoteUpdate: (payload, isAdminPush) => {
        setIsMasterMode(isMasterLicenseActive());
        if (isAdminEditModeRef.current) return;
        if (payload.isMaster) {
          clearCalculationLock('cipher');
          clearCalculationLock('basement');
          setIsCipherLocked(false);
          setIsBasementLocked(false);
          if (isAdminPush) {
            showToast('Администратор включил мастер-доступ: все ограничения и пароли сняты!');
          }
          return;
        }
        isApplyingRemoteRef.current = true;
        try {
          if (payload.cipherSnapshot && payload.cipherSnapshot.cityCode && payload.cipherSnapshot.wallCode) {
            setCipher((cur) => {
              const preservedBasement = extractBasementOverrides(cur.overrides);
              const merged: DecodedCipher = {
                ...payload.cipherSnapshot!,
                overrides: mergeBasementOverrides(
                  payload.cipherSnapshot!.overrides,
                  preservedBasement
                ),
              };
              setDraftCipher(merged);
              if (payload.locked) {
                lockCalculation('cipher', merged, payload.rawCipherPreview || merged.rawCipher);
              } else {
                clearCalculationLock('cipher');
              }
              return merged;
            });
          } else if (!payload.locked) {
            clearCalculationLock('cipher');
          }
          setIsCipherLocked(payload.locked);
          if (isAdminPush) {
            showToast(
              payload.locked
                ? 'Параметры расчёта по шифру обновлены администратором!'
                : 'Администратор снял фиксацию шифра — вы можете выбрать новый вариант.'
            );
          }
        } finally {
          isApplyingRemoteRef.current = false;
        }
      },
    });
  }, [licenseStatus.cipher, cipherKeyHash, showToast]);

  // Облачная real-time подписка на активный ключ 'basement'
  useEffect(() => {
    if (!licenseStatus.basement || !basementKeyHash) return;
    return subscribeToActiveLicenseCloud('basement', basementKeyHash, {
      onRevoked: () => {
        showToast('Ваша лицензия на расчёт подвала отключена администратором.');
      },
      onRemoteUpdate: (payload, isAdminPush) => {
        setIsMasterMode(isMasterLicenseActive());
        if (isAdminEditModeRef.current) return;
        if (payload.isMaster) {
          clearCalculationLock('cipher');
          clearCalculationLock('basement');
          setIsCipherLocked(false);
          setIsBasementLocked(false);
          if (isAdminPush) {
            showToast('Администратор включил мастер-доступ: все ограничения и пароли сняты!');
          }
          return;
        }
        isApplyingRemoteRef.current = true;
        try {
          if (payload.basementOverrides) {
            const bOv = payload.basementOverrides;
            setCipher((cur) => ({
              ...cur,
              overrides: mergeBasementOverrides(cur.overrides, bOv),
            }));
            setBasementDraftOverrides(bOv);
            if (payload.locked) {
              lockCalculation(
                'basement',
                bOv,
                payload.rawCipherPreview || formatBasementPreview(bOv)
              );
            } else {
              clearCalculationLock('basement');
            }
          } else if (!payload.locked) {
            clearCalculationLock('basement');
          }
          setIsBasementLocked(payload.locked);
          if (isAdminPush) {
            showToast(
              payload.locked
                ? 'Параметры расчёта подвала обновлены администратором!'
                : 'Администратор снял фиксацию подвала — можно ввести новые параметры.'
            );
          }
        } finally {
          isApplyingRemoteRef.current = false;
        }
      },
    });
  }, [licenseStatus.basement, basementKeyHash, showToast]);

  // Синхронизация локальных правок из AdminLicensesTab, если редактируемый ключ активен в этом же браузере
  const handleLocalActiveLicenseUpdated = useCallback(
    (record: ManagedLicenseRecord) => {
      const activeHash = getActiveKeyHash(record.scope);
      setIsMasterMode(isMasterLicenseActive());
      if (!activeHash || activeHash !== record.keyHash) return;
      if (!record.active) return;
      if (record.isMaster) {
        setIsCipherLocked(false);
        setIsBasementLocked(false);
        return;
      }

      if (record.scope === 'cipher') {
        if (record.cipherSnapshot && record.cipherSnapshot.cityCode && record.cipherSnapshot.wallCode) {
          setCipher((cur) => {
            const preservedBasement = extractBasementOverrides(cur.overrides);
            const merged: DecodedCipher = {
              ...record.cipherSnapshot!,
              overrides: mergeBasementOverrides(
                record.cipherSnapshot!.overrides,
                preservedBasement
              ),
            };
            setDraftCipher(merged);
            return merged;
          });
        }
        setIsCipherLocked(record.locked);
      } else {
        if (record.basementOverrides) {
          const bOv = record.basementOverrides;
          setCipher((cur) => ({
            ...cur,
            overrides: mergeBasementOverrides(cur.overrides, bOv),
          }));
          setBasementDraftOverrides(bOv);
        }
        setIsBasementLocked(record.locked);
      }
    },
    []
  );

  const isAdminEditMode = adminEditSession !== null;
  const isUnrestricted = isAdminEditMode || isMasterMode;
  const effectiveCipherLicensed = isUnrestricted || licenseStatus.cipher;
  const effectiveBasementLicensed = isUnrestricted || licenseStatus.basement;
  const effectiveCipherLocked = isUnrestricted ? false : isCipherLocked;
  const effectiveBasementLocked = isUnrestricted ? false : isBasementLocked;
  const isWordLicensed = isUnrestricted || isWordExportLicensed(licenseStatus);
  const isExcelLicensed = isUnrestricted;

  // Загрузка расчёта пользователя из админки в основной калькулятор
  const handleStartAdminWorkspaceEdit = useCallback(
    (req: AdminWorkspaceEditRequest) => {
      const baseCipher: DecodedCipher =
        req.cipherRecord?.cipherSnapshot &&
        req.cipherRecord.cipherSnapshot.cityCode &&
        req.cipherRecord.cipherSnapshot.wallCode
          ? req.cipherRecord.cipherSnapshot
          : PDF_REFERENCE_CIPHER;
      const bOv =
        req.basementRecord?.basementOverrides &&
        Object.keys(req.basementRecord.basementOverrides).length > 0
          ? req.basementRecord.basementOverrides
          : extractBasementOverrides(baseCipher.overrides);
      const merged: DecodedCipher = {
        ...baseCipher,
        overrides: mergeBasementOverrides(baseCipher.overrides, bOv),
      };

      setAdminEditSession((prev) => ({
        req,
        keepCipherLocked: req.cipherRecord ? req.cipherRecord.locked : true,
        keepBasementLocked: req.basementRecord ? req.basementRecord.locked : true,
        saving: false,
        prevCipher: prev ? prev.prevCipher : cipher,
        prevDraftCipher: prev ? prev.prevDraftCipher : draftCipher,
        prevBasementDraft: prev ? prev.prevBasementDraft : basementDraftOverrides,
        prevCipherLocked: prev ? prev.prevCipherLocked : isCipherLocked,
        prevBasementLocked: prev ? prev.prevBasementLocked : isBasementLocked,
      }));

      setCipher(merged);
      setDraftCipher(merged);
      setBasementDraftOverrides(extractBasementOverrides(merged.overrides));
      setActiveTab(req.initialTab || 'task');
      if (typeof window !== 'undefined' && window.location.hash.toLowerCase() === '#admin') {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      }
      showToast(
        `Загружен расчёт «${req.ownerName}». Меняйте любые параметры по вкладкам и нажмите «Сохранить пользователю».`
      );
    },
    [basementDraftOverrides, cipher, draftCipher, isBasementLocked, isCipherLocked, showToast]
  );

  const handleCancelAdminWorkspaceEdit = useCallback(() => {
    if (!adminEditSession) return;
    setCipher(adminEditSession.prevCipher);
    setDraftCipher(adminEditSession.prevDraftCipher);
    setBasementDraftOverrides(adminEditSession.prevBasementDraft);
    setIsCipherLocked(adminEditSession.prevCipherLocked);
    setIsBasementLocked(adminEditSession.prevBasementLocked);
    setAdminEditSession(null);
    openHiddenAdminTab();
    showToast('Редактирование расчёта отменено — восстановлен прежний расчёт.');
  }, [adminEditSession, openHiddenAdminTab, showToast]);

  const handleSaveAdminWorkspaceEdit = useCallback(async () => {
    if (!adminEditSession || adminEditSession.saving) return;
    const { req, keepCipherLocked, keepBasementLocked } = adminEditSession;

    if (req.mode === 'cloud' && !isSignedInAdmin(auth?.currentUser)) {
      showToast('Войдите в Google как администратор для сохранения изменений в облако Firebase.');
      return;
    }

    setAdminEditSession((prev) => (prev ? { ...prev, saving: true } : null));
    try {
      const normalizedRaw = formatCipherString(cipher) || cipher.rawCipher;
      const cipherToSave: DecodedCipher = {
        ...cipher,
        rawCipher: normalizedRaw,
      };
      const basementToSave = extractBasementOverrides(cipherToSave.overrides);
      const basementPreview = formatBasementPreview(basementToSave);

      const savedLocalRecords: ManagedLicenseRecord[] = [];

      if (req.cipherRecord) {
        if (req.mode === 'cloud') {
          await updateLicenseParamsCloud(req.cipherRecord.keyHash, 'cipher', {
            cipherSnapshot: cipherToSave,
            locked: keepCipherLocked,
            rawCipherPreview: normalizedRaw,
          });
        } else {
          const updatedRec: ManagedLicenseRecord = {
            ...req.cipherRecord,
            cipherSnapshot: cipherToSave,
            locked: keepCipherLocked,
            rawCipherPreview: normalizedRaw,
            adminRevision: (req.cipherRecord.adminRevision || 0) + 1,
            updatedAt: new Date().toISOString(),
          };
          upsertLocalAdminLicense(updatedRec);
          savedLocalRecords.push(updatedRec);
        }
      }

      if (req.basementRecord) {
        if (req.mode === 'cloud') {
          await updateLicenseParamsCloud(req.basementRecord.keyHash, 'basement', {
            basementOverrides: basementToSave,
            locked: keepBasementLocked,
            rawCipherPreview: basementPreview,
          });
        } else {
          const updatedRec: ManagedLicenseRecord = {
            ...req.basementRecord,
            basementOverrides: basementToSave,
            locked: keepBasementLocked,
            rawCipherPreview: basementPreview,
            adminRevision: (req.basementRecord.adminRevision || 0) + 1,
            updatedAt: new Date().toISOString(),
          };
          upsertLocalAdminLicense(updatedRec);
          savedLocalRecords.push(updatedRec);
        }
      }

      // Восстанавливаем предыдущий рабочий расчёт (если редактируемый ключ НЕ активен прямо сейчас в этом браузере)
      const activeCipherHash = getActiveKeyHash('cipher');
      const activeBasementHash = getActiveKeyHash('basement');
      const editedActiveCipher =
        Boolean(req.cipherRecord) && activeCipherHash === req.cipherRecord?.keyHash;
      const editedActiveBasement =
        Boolean(req.basementRecord) && activeBasementHash === req.basementRecord?.keyHash;

      let restoredCipher = adminEditSession.prevCipher;
      let restoredCipherLocked = adminEditSession.prevCipherLocked;
      let restoredBasementLocked = adminEditSession.prevBasementLocked;

      if (editedActiveCipher) {
        restoredCipher = {
          ...cipherToSave,
          overrides: mergeBasementOverrides(
            cipherToSave.overrides,
            editedActiveBasement
              ? basementToSave
              : extractBasementOverrides(adminEditSession.prevCipher.overrides)
          ),
        };
        restoredCipherLocked = keepCipherLocked;
      } else if (editedActiveBasement) {
        restoredCipher = {
          ...restoredCipher,
          overrides: mergeBasementOverrides(restoredCipher.overrides, basementToSave),
        };
      }
      if (editedActiveBasement) {
        restoredBasementLocked = keepBasementLocked;
      }

      setCipher(restoredCipher);
      setDraftCipher(restoredCipher);
      setBasementDraftOverrides(extractBasementOverrides(restoredCipher.overrides));
      setIsCipherLocked(restoredCipherLocked);
      setIsBasementLocked(restoredBasementLocked);
      setAdminEditSession(null);

      for (const rec of savedLocalRecords) {
        handleLocalActiveLicenseUpdated(rec);
      }

      openHiddenAdminTab();
      confetti({ particleCount: 45, spread: 60, origin: { y: 0.2 } });
      showToast(
        req.mode === 'cloud'
          ? `Изменения для «${req.ownerName}» сохранены в Firebase и применятся у пользователя автоматически!`
          : `Изменения для «${req.ownerName}» сохранены в локальном реестре!`
      );
    } catch (err) {
      console.error('Ошибка сохранения расчёта администратором:', err);
      setAdminEditSession((prev) => (prev ? { ...prev, saving: false } : null));
      showToast(
        err instanceof Error
          ? `Не удалось сохранить изменения: ${err.message.slice(0, 140)}`
          : 'Не удалось сохранить изменения.'
      );
    }
  }, [adminEditSession, cipher, handleLocalActiveLicenseUpdated, openHiddenAdminTab, showToast]);

  const hasOverrides = Boolean(
    cipher.overrides &&
      Object.values(cipher.overrides).some((v) => v !== undefined && v !== null)
  );

  // Мгновенный перерасчет всей курсовой работы (обновляется только по зафиксированному cipher)
  const calculation = useMemo(() => {
    return calculateCoursework(cipher);
  }, [cipher]);

  const requireCipherLicense = (message?: string) => {
    showToast(
      message || 'Для изменения параметров или ввода шифра задания требуется ключ активации.'
    );
    setLicenseModalScope('cipher');
    setIsLicenseModalOpen(true);
  };

  const requireBasementLicense = (message?: string) => {
    showToast(
      message || 'Для изменения параметров и расчёта подвала требуется отдельный ключ активации.'
    );
    setLicenseModalScope('basement');
    setIsLicenseModalOpen(true);
  };

  const openLicenseModal = (scope: LicenseScope = 'cipher') => {
    setLicenseModalScope(scope);
    setIsLicenseModalOpen(true);
  };

  const handleCipherChange = (newCipher: DecodedCipher) => {
    if (!effectiveCipherLicensed) {
      requireCipherLicense(
        'Для смены параметров здания или шифра активируйте ключ расчёта по шифру.'
      );
      return;
    }
    setCipher(newCipher);
    if (isUnrestricted) {
      setDraftCipher(newCipher);
      setBasementDraftOverrides(extractBasementOverrides(newCipher.overrides));
      return;
    }
    if (isCipherLocked) {
      setDraftCipher(newCipher);
      if (!isApplyingRemoteRef.current) {
        lockCalculation('cipher', newCipher, newCipher.rawCipher);
        void syncLockToCloud('cipher', newCipher, newCipher.rawCipher, false);
      }
    } else {
      // Синхронизируем правки пароизоляции, толщины утеплителя и окон в черновик,
      // чтобы кнопка «Рассчитать» не затирала их при фиксации шифра.
      setDraftCipher((prev) => ({
        ...prev,
        overrides: mirrorTuningOverrides(prev.overrides, newCipher.overrides),
      }));
    }
  };

  // Редактирование параметров воздухопроницаемости окон (тип местности, hцок, Hэт, чердак, d, cп, Δc)
  // остаётся доступным всегда — до и после нажатия «Рассчитать».
  const handleWindowCipherChange = (newCipher: DecodedCipher) => {
    if (isUnrestricted) {
      handleCipherChange(newCipher);
      return;
    }
    const nextWindowOv = newCipher.overrides?.windowOverride;
    const nextTerrain = newCipher.overrides?.windowTerrainType;
    const applyWindowPatch = (base: CalculationOverrides | undefined): CalculationOverrides | undefined => {
      const next: CalculationOverrides = { ...(base || {}) };
      if (nextWindowOv === undefined) {
        delete next.windowOverride;
      } else {
        next.windowOverride = nextWindowOv;
      }
      if (nextTerrain === undefined) {
        delete next.windowTerrainType;
      } else {
        next.windowTerrainType = nextTerrain;
      }
      return Object.keys(next).length > 0 ? next : undefined;
    };

    const patchedCipher: DecodedCipher = {
      ...cipher,
      overrides: applyWindowPatch(cipher.overrides),
    };
    setCipher(patchedCipher);
    setDraftCipher((prev) => ({
      ...prev,
      overrides: applyWindowPatch(prev.overrides),
    }));

    if (licenseStatus.cipher && isCipherLocked && !isApplyingRemoteRef.current) {
      lockCalculation('cipher', patchedCipher, patchedCipher.rawCipher);
      void syncLockToCloud('cipher', patchedCipher, patchedCipher.rawCipher, false);
    }
  };

  // Применение черновика шифра по кнопке «Рассчитать» и фиксация шифра за ключом
  const handleCommitCipher = () => {
    if (isAdminEditMode) {
      setCipher(draftCipher);
      showToast('Черновик шифра применён. Для отправки пользователю нажмите «Сохранить пользователю».');
      return;
    }
    if (isMasterMode) {
      const committedBasement = extractBasementOverrides(cipher.overrides);
      const committed: DecodedCipher = {
        ...draftCipher,
        overrides: mergeBasementOverrides(draftCipher.overrides, committedBasement),
      };
      setCipher(committed);
      setDraftCipher(committed);
      setIsCipherLocked(false);
      confetti({ particleCount: 40, spread: 55, origin: { y: 0.25 } });
      showToast(
        `Расчёт выполнен (${committed.cityCode}, ${committed.wallCode}). Мастер-лицензия: без фиксации.`
      );
      return;
    }
    if (!licenseStatus.cipher) {
      requireCipherLicense('Для расчёта по собственному шифру активируйте ключ расчёта по шифру.');
      return;
    }
    if (isCipherLocked) {
      showToast('Шифр уже зафиксирован после расчёта и не может быть изменён.');
      return;
    }
    const committedBasement = extractBasementOverrides(cipher.overrides);
    const mergedOverrides = mergeBasementOverrides(draftCipher.overrides, committedBasement);
    const committed: DecodedCipher = {
      ...draftCipher,
      overrides: mergedOverrides,
    };
    setCipher(committed);
    setDraftCipher(committed);
    setIsCipherLocked(true);
    lockCalculation('cipher', committed, committed.rawCipher);
    void syncLockToCloud('cipher', committed, committed.rawCipher, true);
    confetti({ particleCount: 40, spread: 55, origin: { y: 0.25 } });
    showToast(`Расчёт выполнен (${committed.cityCode}, ${committed.wallCode})! Шифр зафиксирован за ключом.`);
  };

  const handleResetDraftCipher = () => {
    setDraftCipher(cipher);
    showToast('Нерассчитанные правки шифра отменены.');
  };

  const handleUpdateStudentInfo = (patch: { studentName?: string; groupName?: string }) => {
    if (!effectiveCipherLicensed) {
      requireCipherLicense('Для изменения данных студента активируйте ключ расчёта по шифру.');
      return;
    }
    setDraftCipher((prev) => ({ ...prev, ...patch }));
    setCipher((prev) => {
      const updated = { ...prev, ...patch };
      if (!isUnrestricted && isCipherLocked && !isApplyingRemoteRef.current) {
        lockCalculation('cipher', updated, updated.rawCipher);
        void syncLockToCloud('cipher', updated, updated.rawCipher, false);
      }
      return updated;
    });
  };

  // Изменение подвала (по отдельному ключу 'basement') — используется после фиксации для разрешённых полей (δут, пароизоляция, длины контуров, подача/обратка)
  const handleBasementCipherChange = (newCipher: DecodedCipher) => {
    if (!effectiveBasementLicensed) {
      requireBasementLicense('Для изменения параметров подвала активируйте ключ для раздела подвала.');
      return;
    }
    const safeOverrides = effectiveBasementLocked
      ? preserveLockedBasementOverrides(cipher.overrides, newCipher.overrides)
      : newCipher.overrides;
    const safeCipher: DecodedCipher = { ...newCipher, overrides: safeOverrides };
    setCipher(safeCipher);
    const bOv = extractBasementOverrides(safeCipher.overrides);
    setBasementDraftOverrides(bOv);
    if (isUnrestricted) {
      setDraftCipher(safeCipher);
      return;
    }
    if (isBasementLocked && !isApplyingRemoteRef.current) {
      const preview = formatBasementPreview(bOv);
      lockCalculation('basement', bOv, preview);
      void syncLockToCloud('basement', bOv, preview, false);
    }
  };

  // Применение черновика подвала по кнопке «Рассчитать» и выборочная фиксация подвала
  const handleCommitBasement = () => {
    if (isAdminEditMode) {
      const nextCipher: DecodedCipher = {
        ...cipher,
        overrides: mergeBasementOverrides(cipher.overrides, basementDraftOverrides),
      };
      setCipher(nextCipher);
      setDraftCipher(nextCipher);
      showToast('Параметры подвала применены. Для отправки пользователю нажмите «Сохранить пользователю».');
      return;
    }
    if (isMasterMode) {
      const nextCipher: DecodedCipher = {
        ...cipher,
        overrides: mergeBasementOverrides(cipher.overrides, basementDraftOverrides),
      };
      setCipher(nextCipher);
      setDraftCipher(nextCipher);
      setIsBasementLocked(false);
      pendingProjectBasementRef.current = null;
      confetti({ particleCount: 40, spread: 55, origin: { y: 0.25 } });
      showToast('Расчёт подвала выполнен! Мастер-лицензия: без фиксации, можно менять повторно.');
      return;
    }
    if (!licenseStatus.basement) {
      requireBasementLicense('Для выполнения расчёта подвала активируйте ключ для раздела подвала.');
      return;
    }
    if (isBasementLocked) {
      showToast('Геометрия и характеристики сетей подвала уже зафиксированы.');
      return;
    }
    const nextCipher: DecodedCipher = {
      ...cipher,
      overrides: mergeBasementOverrides(cipher.overrides, basementDraftOverrides),
    };
    const preview = formatBasementPreview(basementDraftOverrides);
    setCipher(nextCipher);
    if (isCipherLocked) {
      setDraftCipher(nextCipher);
    }
    setIsBasementLocked(true);
    pendingProjectBasementRef.current = null;
    lockCalculation('basement', basementDraftOverrides, preview);
    void syncLockToCloud('basement', basementDraftOverrides, preview, true);
    if (isCipherLocked) {
      lockCalculation('cipher', nextCipher, nextCipher.rawCipher);
      void syncLockToCloud('cipher', nextCipher, nextCipher.rawCipher, false);
    }
    confetti({ particleCount: 40, spread: 55, origin: { y: 0.25 } });
    showToast('Расчёт подвала выполнен! Геометрия плана, отметки, стены и тип сетей зафиксированы.');
  };

  const handleResetBasementDraft = () => {
    setBasementDraftOverrides(extractBasementOverrides(cipher.overrides));
    showToast('Нерассчитанные правки подвала отменены.');
  };

  // При активации ключа восстанавливаем ранее зафиксированный шифр / параметры подвала
  const handleLicenseActivated = (scope: LicenseScope, result: ActivationResult) => {
    const nextMaster = isMasterLicenseActive() || Boolean(result.isMaster);
    const nextStatus = getLicenseStatus();
    setIsMasterMode(nextMaster);
    setLicenseStatus(nextStatus);
    setCipherKeyHash(getActiveKeyHash('cipher'));
    setBasementKeyHash(getActiveKeyHash('basement'));

    if (nextMaster) {
      setIsCipherLocked(false);
      setIsBasementLocked(false);
      if (pendingProjectBasementRef.current) {
        const pendingOv = pendingProjectBasementRef.current;
        pendingProjectBasementRef.current = null;
        setCipher((cur) => {
          const updated: DecodedCipher = {
            ...cur,
            overrides: mergeBasementOverrides(cur.overrides, pendingOv),
          };
          setDraftCipher(updated);
          return updated;
        });
        setBasementDraftOverrides(pendingOv);
      }
      confetti({ particleCount: 70, spread: 80, origin: { y: 0.2 } });
      showToast(
        'Мастер-лицензия активирована! Полный доступ к шифру, подвалу, слоям, Word и Excel без ограничений и паролей.'
      );
      return;
    }

    if (scope === 'cipher' && result.cipherSnapshot && result.cipherSnapshot.cityCode && result.cipherSnapshot.wallCode) {
      setCipher((cur) => {
        const preservedBasement = nextStatus.basement
          ? extractBasementOverrides(cur.overrides)
          : {};
        const restored: DecodedCipher = {
          ...result.cipherSnapshot!,
          overrides: mergeBasementOverrides(result.cipherSnapshot!.overrides, preservedBasement),
        };
        setDraftCipher(restored);
        return restored;
      });
      setIsCipherLocked(Boolean(result.locked));
    } else if (scope === 'cipher') {
      setIsCipherLocked(Boolean(result.locked));
    }

    let appliedPendingBasement = false;
    if (scope === 'basement' && result.basementOverrides) {
      const bOv = result.basementOverrides;
      setCipher((cur) => ({
        ...cur,
        overrides: mergeBasementOverrides(cur.overrides, bOv),
      }));
      setBasementDraftOverrides(bOv);
      pendingProjectBasementRef.current = null;
      setIsBasementLocked(Boolean(result.locked));
    } else if (scope === 'basement') {
      const locked = Boolean(result.locked);
      setIsBasementLocked(locked);
      if (!locked && pendingProjectBasementRef.current) {
        setBasementDraftOverrides(pendingProjectBasementRef.current);
        pendingProjectBasementRef.current = null;
        appliedPendingBasement = true;
      }
    }

    confetti({ particleCount: 60, spread: 70, origin: { y: 0.2 } });
    const wordNote = isWordExportLicensed(nextStatus)
      ? ' Доступ к отчёту Word (.docx) открыт!'
      : '';
    if (result.restored && result.locked) {
      showToast(
        (scope === 'cipher'
          ? 'Ключ активирован! Восстановлен ранее зафиксированный шифр.'
          : 'Ключ подвала активирован! Восстановлены ранее зафиксированные параметры подвала.') +
          wordNote
      );
    } else {
      showToast(
        (scope === 'cipher'
          ? 'Ключ расчёта по шифру активирован! Выберите шифр и нажмите «Рассчитать».'
          : appliedPendingBasement
          ? 'Ключ подвала активирован! Сохранённые параметры подвала из загруженного проекта подставлены в черновик — нажмите «Рассчитать».'
          : 'Ключ для раздела подвала активирован! Введите параметры и нажмите «Рассчитать».') +
          wordNote
      );
    }
  };

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [activeTab]);

  // Запрос пароля перед экспортом в Excel (.xlsx) — для мастер-лицензии и админ-режима сразу без пароля
  const handleExportExcel = () => {
    if (isExcelLicensed) {
      void handleConfirmedExportExcel();
      return;
    }
    if (!effectiveCipherLicensed) {
      requireCipherLicense(
        'Скачивание расчетной книги Excel доступно после активации ключа расчёта по шифру.'
      );
      return;
    }
    setPasswordModalTarget('excel');
  };

  // Экспорт в автономную книгу Excel (.xlsx с живыми формулами) после подтверждения пароля
  const handleConfirmedExportExcel = async () => {
    try {
      await exportCourseworkToExcel(calculation);
      showToast(
        'Автономная книга Excel (.xlsx, 16 листов, В_отчет, Формулы_расчета, графики Шибеко и AutoCAD) сформирована!'
      );
    } catch (err) {
      console.error('Ошибка экспорта в Excel:', err);
      showToast('Не удалось сформировать файл Excel. Попробуйте снова.');
    }
  };

  // Экспорт в Microsoft Word (.docx):
  // - При активации обоих ключей (Шифр + Подвал) или в режиме администратора — скачивание сразу без пароля.
  // - Иначе (без второго ключа или в демо-режиме) — запрос пароля Word (1111304).
  const handleExportWord = () => {
    if (isWordLicensed) {
      void handleConfirmedExportWord();
      return;
    }
    setPasswordModalTarget('word');
  };

  // Экспорт в Microsoft Word (.docx)
  const handleConfirmedExportWord = async () => {
    try {
      await exportCourseworkToWord(calculation);
      showToast(
        'Пояснительная записка Microsoft Word (.docx) успешно сформирована!'
      );
    } catch (err) {
      console.error('Ошибка экспорта в Word:', err);
      showToast('Не удалось сформировать файл Word (.docx). Попробуйте снова.');
    }
  };

  // Экспорт в PDF
  const handleExportPdf = async () => {
    if (!effectiveCipherLicensed) {
      requireCipherLicense(
        'Формирование академического PDF-отчета доступно после активации ключа расчёта по шифру.'
      );
      return;
    }
    setActiveTab('report');
    showToast('Формируем PDF-отчет (ГОСТ 2.105-95)...');

    const waitForReportEl = (): Promise<HTMLElement | null> =>
      new Promise((resolve) => {
        const deadline = Date.now() + 3000;
        const tick = () => {
          const el = document.getElementById('academic-report-document');
          if (el) {
            requestAnimationFrame(() => resolve(el));
            return;
          }
          if (Date.now() >= deadline) {
            resolve(null);
            return;
          }
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });

    try {
      const el = await waitForReportEl();
      if (!el) {
        showToast('Не удалось найти документ отчета на странице. Попробуйте снова.');
        return;
      }
      await exportReportToPdf('academic-report-document', calculation);
      showToast('Академический отчет PDF успешно сформирован!');
    } catch (err) {
      console.error('Ошибка экспорта в PDF:', err);
      showToast(
        'Не удалось сформировать PDF-отчет. Проверьте вкладку «Отчет (ГОСТ)» и попробуйте снова.'
      );
    }
  };

  // Печать
  const handlePrint = () => {
    setActiveTab('report');
    setTimeout(() => {
      window.print();
    }, 200);
  };

  // Полный снимок для сохранения в «Базу проектов» (включает нерассчитанные черновики шифра и подвала)
  const projectSaveCipher = useMemo<DecodedCipher>(() => {
    const base = effectiveCipherLicensed && !effectiveCipherLocked ? draftCipher : cipher;
    const basementOv =
      effectiveBasementLicensed && !effectiveBasementLocked
        ? basementDraftOverrides
        : extractBasementOverrides(cipher.overrides);
    return {
      ...base,
      overrides: mergeBasementOverrides(base.overrides, basementOv),
    };
  }, [
    cipher,
    draftCipher,
    basementDraftOverrides,
    effectiveCipherLicensed,
    effectiveCipherLocked,
    effectiveBasementLicensed,
    effectiveBasementLocked,
  ]);

  // Загрузка варианта из локальной «Базы проектов» (шифр + сохранённые параметры подвала)
  const handleLoadProject = (loaded: DecodedCipher) => {
    const cloned = cloneDecodedCipher(loaded);
    const loadedBasement = extractBasementOverrides(cloned.overrides);
    const hasLoadedBasement = Object.keys(loadedBasement).length > 0;

    if (isAdminEditMode) {
      setCipher(cloned);
      setDraftCipher(cloned);
      setBasementDraftOverrides(loadedBasement);
      pendingProjectBasementRef.current = null;
      setActiveTab('task');
      showToast(
        `Вариант ${cloned.cityCode} (${cloned.wallCode})${hasLoadedBasement ? ' и параметры подвала' : ''} загружены в режим редактирования админа.`
      );
      return;
    }

    if (isMasterMode) {
      setCipher(cloned);
      setDraftCipher(cloned);
      setBasementDraftOverrides(loadedBasement);
      pendingProjectBasementRef.current = null;
      setActiveTab('task');
      showToast(
        `Вариант ${cloned.cityCode} (${cloned.wallCode})${hasLoadedBasement ? ' и параметры подвала' : ''} загружены (мастер-доступ, без фиксации).`
      );
      return;
    }

    if (!effectiveCipherLicensed) {
      if (effectiveBasementLicensed && !effectiveBasementLocked) {
        if (hasLoadedBasement) {
          setBasementDraftOverrides(loadedBasement);
          pendingProjectBasementRef.current = null;
          setActiveTab('basement');
          showToast(
            `Параметры подвала из варианта ${cloned.cityCode} (${cloned.wallCode}) загружены в черновик — нажмите «Рассчитать» на вкладке подвала.`
          );
        } else {
          showToast(
            'В выбранном проекте нет сохранённых изменений подвала. Для загрузки шифра активируйте ключ расчёта по шифру.'
          );
        }
        return;
      }
      requireCipherLicense(
        'Загрузка сохраненного варианта доступна после активации ключа расчёта по шифру или подвалу.'
      );
      return;
    }

    if (effectiveCipherLocked) {
      if (effectiveBasementLicensed && !effectiveBasementLocked) {
        if (hasLoadedBasement) {
          setBasementDraftOverrides(loadedBasement);
          pendingProjectBasementRef.current = null;
          setActiveTab('basement');
          showToast(
            `Шифр зафиксирован, а сохранённые параметры подвала (${cloned.cityCode}) загружены в черновик — нажмите «Рассчитать».`
          );
        } else {
          showToast(
            'Шифр зафиксирован за вашим ключом, а в выбранном проекте нет сохранённых изменений подвала.'
          );
        }
        return;
      }
      showToast(
        effectiveBasementLicensed && effectiveBasementLocked
          ? 'Шифр и геометрия подвала уже зафиксированы за вашими ключами. Для изменения обратитесь к администратору.'
          : hasLoadedBasement
          ? 'Шифр зафиксирован за вашим ключом. Для загрузки сохранённых параметров подвала активируйте ключ подвала.'
          : 'Шифр зафиксирован за вашим ключом. Для изменения обратитесь к администратору.'
      );
      return;
    }

    // Шифр разблокирован — загружаем его в черновик вместе с сохранёнными параметрами подвала
    setDraftCipher(cloned);
    if (effectiveBasementLicensed && !effectiveBasementLocked) {
      setBasementDraftOverrides(loadedBasement);
      pendingProjectBasementRef.current = null;
      setActiveTab('task');
      showToast(
        hasLoadedBasement
          ? `Вариант ${cloned.cityCode} (${cloned.wallCode}) и сохранённые параметры подвала загружены в черновик — нажмите «Рассчитать» на вкладках «Шифр» и «Подполье».`
          : `Вариант ${cloned.cityCode} (${cloned.wallCode}) загружен в черновик — нажмите «Рассчитать».`
      );
      return;
    }

    if (effectiveBasementLicensed && effectiveBasementLocked) {
      setActiveTab('task');
      showToast(
        hasLoadedBasement
          ? `Шифр ${cloned.cityCode} (${cloned.wallCode}) загружен в черновик — нажмите «Рассчитать» (геометрия подвала уже зафиксирована за ключом).`
          : `Вариант ${cloned.cityCode} (${cloned.wallCode}) загружен в черновик — нажмите «Рассчитать».`
      );
      return;
    }

    // Ключ подвала ещё не активирован — запоминаем подвал проекта до активации ключа
    pendingProjectBasementRef.current = hasLoadedBasement ? loadedBasement : null;
    setActiveTab('task');
    showToast(
      hasLoadedBasement
        ? `Шифр ${cloned.cityCode} (${cloned.wallCode}) загружен в черновик — нажмите «Рассчитать». Сохранённые параметры подвала подтянутся после активации ключа подвала.`
        : `Вариант ${cloned.cityCode} (${cloned.wallCode}) загружен в черновик — нажмите «Рассчитать».`
    );
  };

  // Быстрое сохранение
  const handleQuickSave = async () => {
    if (!effectiveCipherLicensed && !effectiveBasementLicensed) {
      requireCipherLicense(
        'Сохранение вариантов в базу проектов доступно после активации ключа расчёта по шифру.'
      );
      return;
    }
    const snapshotToSave = cloneDecodedCipher(projectSaveCipher);
    await saveProject({
      name: `Проект ${snapshotToSave.cityCode} (${snapshotToSave.wallCode}) - ${snapshotToSave.studentName || 'Студент'}`,
      cipher: snapshotToSave,
      notes: `Автоматическое сохранение ${new Date().toLocaleTimeString()}`,
    });
    confetti({ particleCount: 50, spread: 60, origin: { y: 0.1 } });
    showToast('Текущий вариант (включая параметры подвала) сохранен в локальную базу данных!');
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans selection:bg-blue-600 selection:text-white">
      {/* Верхняя навигационная панель */}
      <Header
        calc={calculation}
        activeTab={activeTab}
        setActiveTab={(tab) => {
          setActiveTab(tab);
          if (tab !== 'admin' && typeof window !== 'undefined' && window.location.hash.toLowerCase() === '#admin') {
            window.history.replaceState(null, '', window.location.pathname + window.location.search);
          }
        }}
        onOpenProjects={() => setIsProjectsModalOpen(true)}
        onSaveCurrentProject={handleQuickSave}
        onOpenMaterialsCatalog={() => setIsMaterialsCatalogOpen(true)}
        onOpenOverridesEditor={() => setIsOverridesEditorOpen(true)}
        hasOverrides={hasOverrides}
        onExportExcel={handleExportExcel}
        onExportWord={handleExportWord}
        onExportPdf={handleExportPdf}
        onPrint={handlePrint}
        onOpenInstructions={() => setIsInstructionModalOpen(true)}
        isCipherLicensed={effectiveCipherLicensed}
        isBasementLicensed={effectiveBasementLicensed}
        isMasterMode={isMasterMode}
        isExcelUnlocked={isExcelLicensed}
        onOpenLicenseModal={openLicenseModal}
        onRequireCipherLicense={requireCipherLicense}
        onSecretAdminTrigger={openHiddenAdminTab}
      />

      {/* Закреплённая панель режима полного редактирования расчёта пользователя администратором */}
      {adminEditSession && (
        <div
          data-testid="admin-workspace-edit-banner"
          className="sticky top-0 z-40 bg-indigo-950/95 backdrop-blur border-b-2 border-indigo-500/70 shadow-lg print:hidden"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2.5 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 text-xs">
            <div className="flex items-start sm:items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-indigo-500/25 border border-indigo-400/50 flex items-center justify-center text-indigo-200 shrink-0">
                <Shield className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-bold text-white">
                    Редактирование расчёта: {adminEditSession.req.ownerName}
                  </span>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-indigo-500/25 border border-indigo-400/40 text-indigo-200">
                    {adminEditSession.req.mode === 'cloud' ? 'Firebase (облако)' : 'Локально'}
                  </span>
                  <span className="text-[10px] font-mono text-sky-200 truncate">
                    {formatCipherString(cipher) || cipher.rawCipher}
                  </span>
                </div>
                <div className="text-[11px] text-indigo-200/85 flex flex-wrap items-center gap-x-3 gap-y-1 mt-0.5">
                  <span>Все блокировки сняты (включая слои и тип здания).</span>
                  {adminEditSession.req.cipherRecord && (
                    <label className="inline-flex items-center gap-1 cursor-pointer text-indigo-100">
                      <input
                        type="checkbox"
                        checked={adminEditSession.keepCipherLocked}
                        onChange={(e) =>
                          setAdminEditSession((prev) =>
                            prev ? { ...prev, keepCipherLocked: e.target.checked } : null
                          )
                        }
                        className="accent-indigo-400 cursor-pointer"
                      />
                      <span>Фиксировать шифр</span>
                    </label>
                  )}
                  {adminEditSession.req.basementRecord && (
                    <label className="inline-flex items-center gap-1 cursor-pointer text-indigo-100">
                      <input
                        type="checkbox"
                        checked={adminEditSession.keepBasementLocked}
                        onChange={(e) =>
                          setAdminEditSession((prev) =>
                            prev ? { ...prev, keepBasementLocked: e.target.checked } : null
                          )
                        }
                        className="accent-indigo-400 cursor-pointer"
                      />
                      <span>Фиксировать подвал</span>
                    </label>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {activeTab === 'admin' && (
                <button
                  type="button"
                  onClick={() =>
                    setActiveTab(adminEditSession.req.cipherRecord ? 'task' : 'basement')
                  }
                  className="px-3 py-1.5 rounded-lg bg-sky-600/30 hover:bg-sky-600/50 text-sky-100 border border-sky-400/50 font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowRight className="w-3.5 h-3.5" />
                  <span>К вкладкам расчёта</span>
                </button>
              )}
              <button
                type="button"
                disabled={adminEditSession.saving}
                onClick={handleCancelAdminWorkspaceEdit}
                className="px-3 py-1.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 text-slate-200 border border-slate-700 font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Отменить</span>
              </button>
              <button
                type="button"
                disabled={adminEditSession.saving}
                onClick={() => void handleSaveAdminWorkspaceEdit()}
                data-testid="admin-workspace-save-btn"
                className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold shadow flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>
                  {adminEditSession.saving ? 'Сохранение...' : 'Сохранить пользователю'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Уведомления Toast */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-emerald-600 text-white px-4 py-2.5 rounded-xl shadow-xl border border-emerald-500 font-medium text-xs flex items-center space-x-2 max-w-md">
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Основной контент */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {activeTab !== 'admin' && (
          <NormativeWarningBanner
            variant="global"
            warnings={calculation.normativeWarnings}
            onNavigateTab={setActiveTab}
            onOpenOverridesEditor={() => setIsOverridesEditorOpen(true)}
          />
        )}

        {activeTab === 'admin' && (
          <AdminLicensesTab
            onBack={exitHiddenAdminTab}
            onNotify={showToast}
            onLocalActiveLicenseUpdated={handleLocalActiveLicenseUpdated}
            onLoadIntoWorkspace={handleStartAdminWorkspaceEdit}
            activeWorkspaceEditPairId={adminEditSession?.req.pairId ?? null}
          />
        )}

        {activeTab === 'task' && (
          <TaskCipherInput
            cipher={cipher}
            draftCipher={draftCipher}
            calc={calculation}
            onChangeCipher={handleCipherChange}
            onChangeDraftCipher={(nextDraft) => {
              setDraftCipher(nextDraft);
              if (isUnrestricted) {
                setCipher(nextDraft);
                setBasementDraftOverrides(extractBasementOverrides(nextDraft.overrides));
              }
            }}
            onCommitCipher={handleCommitCipher}
            onResetDraftCipher={handleResetDraftCipher}
            onUpdateStudentInfo={handleUpdateStudentInfo}
            isCipherLocked={effectiveCipherLocked}
            onOpenOverridesEditor={() => setIsOverridesEditorOpen(true)}
            onExportExcel={handleExportExcel}
            onExportWord={handleExportWord}
            isCipherLicensed={effectiveCipherLicensed}
            isBasementLicensed={effectiveBasementLicensed}
            onRequireCipherLicense={requireCipherLicense}
            onOpenLicenseModal={() => openLicenseModal('cipher')}
          />
        )}

        {activeTab === 'wall' && (
          <WallCalculator
            calc={calculation}
            cipher={cipher}
            onChangeCipher={handleCipherChange}
            onOpenOverridesEditor={() => setIsOverridesEditorOpen(true)}
          />
        )}

        {activeTab === 'moisture' && (
          <MoistureChart
            calc={calculation}
            onOpenOverridesEditor={() => setIsOverridesEditorOpen(true)}
            onOpenAutoCad={(t) => {
              if (t) setAutoCadTarget(t);
              setActiveTab('autocad');
            }}
          />
        )}

        {activeTab === 'roof' && (
          <RoofCalculator
            calc={calculation}
            cipher={cipher}
            onChangeCipher={handleCipherChange}
            onOpenOverridesEditor={() => setIsOverridesEditorOpen(true)}
            onViewMoistureChart={() => setActiveTab('moisture')}
          />
        )}

        {activeTab === 'basement' && (
          <BasementCalculator
            calc={calculation}
            cipher={cipher}
            draftOverrides={basementDraftOverrides}
            onChangeCipher={handleBasementCipherChange}
            onChangeDraftOverrides={(nextOv) => {
              setBasementDraftOverrides(nextOv);
              if (isUnrestricted) {
                setCipher((cur) => {
                  const updated: DecodedCipher = {
                    ...cur,
                    overrides: mergeBasementOverrides(cur.overrides, nextOv),
                  };
                  setDraftCipher(updated);
                  return updated;
                });
              }
            }}
            onCommitBasement={handleCommitBasement}
            onResetBasementDraft={handleResetBasementDraft}
            isBasementLicensed={effectiveBasementLicensed}
            isBasementLocked={effectiveBasementLocked}
            onRequireBasementLicense={requireBasementLicense}
            onOpenLicenseModal={() => openLicenseModal('basement')}
            onOpenOverridesEditor={() => setIsOverridesEditorOpen(true)}
            onViewMoistureChart={() => setActiveTab('moisture')}
            onOpenAutoCad={() => {
              setAutoCadTarget('basement');
              setActiveTab('autocad');
            }}
          />
        )}

        {activeTab === 'windows' && (
          <WindowCalculator
            calc={calculation}
            cipher={cipher}
            onChangeCipher={handleWindowCipherChange}
            onOpenOverridesEditor={() => setIsOverridesEditorOpen(true)}
          />
        )}

        {activeTab === 'autocad' && (
          <AutoCadCalculator
            calc={calculation}
            onExportExcel={handleExportExcel}
            initialTarget={autoCadTarget}
            onTargetChange={setAutoCadTarget}
          />
        )}

        {activeTab === 'report' && (
          <ReportPreview
            calc={calculation}
            onPrint={handlePrint}
            onExportPdf={handleExportPdf}
            onExportWord={handleExportWord}
            onExportExcel={handleExportExcel}
            isWordLicensed={isWordLicensed}
          />
        )}
      </main>

      {/* Подвал (виден только при прокрутке страницы вниз на последней строке) */}
      <footer className="border-t border-slate-900 bg-slate-950/80 text-center py-4 text-xs text-slate-500 print:hidden">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2.5">
          <span>
            «Теплофизика-Калькулятор» — автоматизированное проектирование по СП 2.04.01-2020 и СН 2.04.02-2020
          </span>
          <div className="flex flex-wrap items-center justify-center gap-2 text-slate-400">
            <span>{creatorInfo.university} (БНТУ)</span>
            <span className="text-slate-700 hidden sm:inline">•</span>
            <a
              href={getSafeTelegramUrl(creatorInfo.telegram)}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="bottom-author-link"
              className="inline-flex items-center gap-1.5 text-sky-400 hover:text-sky-300 hover:underline transition font-medium"
            >
              <span>{creatorInfo.shortName}</span>
              <span className="font-mono text-slate-400">(tg: {creatorInfo.telegram})</span>
            </a>
          </div>
        </div>
      </footer>

      {/* Модальное окно проектов */}
      <ProjectsModal
        isOpen={isProjectsModalOpen}
        onClose={() => setIsProjectsModalOpen(false)}
        currentCipher={projectSaveCipher}
        isCipherLicensed={effectiveCipherLicensed}
        isBasementLicensed={effectiveBasementLicensed}
        onRequireCipherLicense={requireCipherLicense}
        onLoadProject={handleLoadProject}
      />

      {/* Модальное окно управления доступом и лицензиями (Шифр и Подвал) */}
      <LicenseModal
        isOpen={isLicenseModalOpen}
        initialScope={licenseModalScope}
        onClose={() => setIsLicenseModalOpen(false)}
        onSuccess={handleLicenseActivated}
      />

      {/* Модальное окно ввода пароля для экспорта Excel (.xlsx) или Word (.docx) */}
      <ExcelPasswordModal
        isOpen={passwordModalTarget !== null}
        target={passwordModalTarget ?? 'excel'}
        onClose={() => setPasswordModalTarget(null)}
        onAuthorizedExport={
          passwordModalTarget === 'word' ? handleConfirmedExportWord : handleConfirmedExportExcel
        }
        onOpenLicenseModal={() =>
          openLicenseModal(effectiveCipherLicensed ? 'basement' : 'cipher')
        }
      />

      {/* Модальное окно справочника материалов СП 2.04.01-2020 */}
      <MaterialsCatalogModal
        isOpen={isMaterialsCatalogOpen}
        onClose={() => setIsMaterialsCatalogOpen(false)}
        activeCondition={calculation.internalConditions.exploitationConditions}
      />

      {/* Модальное окно просмотра и редактирования расчетных параметров */}
      <CalculationOverridesEditor
        isOpen={isOverridesEditorOpen}
        onClose={() => setIsOverridesEditorOpen(false)}
        cipher={cipher}
        calc={calculation}
        isAdminMode={isUnrestricted}
        onUpdateCipher={(updated) => {
          if (isUnrestricted) {
            const adminUpdated: DecodedCipher = {
              ...updated,
              rawCipher: formatCipherString(updated) || updated.rawCipher,
            };
            setCipher(adminUpdated);
            setDraftCipher(adminUpdated);
            setBasementDraftOverrides(extractBasementOverrides(adminUpdated.overrides));
            showToast(
              isAdminEditMode
                ? 'Параметры обновлены в режиме администратора (не забудьте сохранить пользователю).'
                : 'Параметры и слои обновлены (мастер-лицензия — без ограничений).'
            );
            return;
          }

          // Тип здания фиксирован заданием — защищаем от изменения на уровне состояния.
          // Для зафиксированного подвала сохраняем ТОЛЬКО геометрию/углы/стены и тип сетей,
          // оставляя открытыми δут, пароизоляцию, длину контуров и коэффициенты.
          const baseNextOv: CalculationOverrides | undefined = updated.overrides
            ? {
                ...updated.overrides,
                buildingTypeId: cipher.overrides?.buildingTypeId,
              }
            : undefined;
          const nextOv = isBasementLocked
            ? preserveLockedBasementOverrides(cipher.overrides, baseNextOv)
            : baseNextOv;

          const safeCipher: DecodedCipher = {
            ...updated,
            buildingType: cipher.buildingType,
            buildingTypeId: cipher.buildingTypeId,
            ...(isCipherLocked
              ? {
                  rawCipher: cipher.rawCipher,
                  cityCode: cipher.cityCode,
                  floorsCount: cipher.floorsCount,
                  wallCode: cipher.wallCode,
                  roofCode: cipher.roofCode,
                  basementCode: cipher.basementCode,
                  insulationCode: cipher.insulationCode,
                  windowCode: cipher.windowCode,
                }
              : {}),
            overrides: nextOv,
          };
          setCipher(safeCipher);
          if (isCipherLocked) {
            setDraftCipher(safeCipher);
            if (!isApplyingRemoteRef.current) {
              lockCalculation('cipher', safeCipher, safeCipher.rawCipher);
              void syncLockToCloud('cipher', safeCipher, safeCipher.rawCipher, false);
            }
          } else {
            setDraftCipher((prev) => ({
              ...prev,
              overrides: nextOv,
            }));
          }
          const prevCommittedBasement = extractBasementOverrides(cipher.overrides);
          const bOv = extractBasementOverrides(safeCipher.overrides);
          if (
            isBasementLocked ||
            JSON.stringify(bOv) !== JSON.stringify(prevCommittedBasement)
          ) {
            setBasementDraftOverrides(bOv);
          }
          if (isBasementLocked && !isApplyingRemoteRef.current) {
            const preview = formatBasementPreview(bOv);
            lockCalculation('basement', bOv, preview);
            void syncLockToCloud('basement', bOv, preview, false);
          }
          showToast('Расчетные параметры и толщины обновлены!');
        }}
      />

      {/* Модальное окно руководства пользователя (открывается при запуске и из бокового меню) */}
      <InstructionModal
        isOpen={isInstructionModalOpen}
        onClose={() => setIsInstructionModalOpen(false)}
        creatorInfo={creatorInfo}
      />
    </div>
  );
}
