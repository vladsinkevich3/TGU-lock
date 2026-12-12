/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Главный компонент приложения «ТГУ-Калькулятор» (БНТУ)
 */

import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import confetti from 'canvas-confetti';
import {Header, TguNavTab } from './components/Header';
import { TguCalculator } from './components/TguCalculator';
import { TguProjectsModal } from './components/TguProjectsModal';
import { InstructionModal } from './components/InstructionModal';
import { LicenseModal } from './components/LicenseModal';
import { ChangeRequestModal } from './components/ChangeRequestModal';
import { AdminLicensesTab } from './components/AdminLicensesTab';
import {
  TguCourseworkInput,
  DEFAULT_TGU_SARATOV_MOSCOW_INPUT,
  calculateTguCoursework,
} from './logic/tguCalculations';
import {
  ActivationResult,
  LicenseScope,
  LicenseStatus,
  ManagedLicenseRecord,
  clearCalculationLock,
  getLicenseStatus,
  getActiveKeyHash,
  getLockedSnapshot,
  isCalculationLocked,
  isMasterLicenseActive,
  isModuleAllowed,
  lockCalculation,
  subscribeLicenseChanges,
} from './logic/license';
import { TGU_BOILERS_CATALOG } from './data/tguBoilers';
import {
  subscribeToActiveLicenseCloud,
  syncLockToCloud,
  activateLicenseWithCloud,
  loadCentralLicenseByKeyForAdmin,
  updateLicenseParamsCloud,
  getCentralCloudflareConfig,
  isCloudflareAdminSignedIn,
  loginCentralCloudflareAdmin,
} from './logic/firebaseLicense';
import {
  CreatorContactInfo,
  getLocalCreatorContact,
  getSafeTelegramUrl,
  subscribeCreatorContactChanges,
  fetchCreatorContactFromCloud,
  subscribeCreatorContactAutoRefresh,
} from './logic/creatorSettings';
import {
  auth,
  isSignedInAdmin,
  signInAdminWithGoogle,
} from './firebase';
import { onAuthStateChanged } from 'firebase/auth';
import {
  ChangeRequestRecord,
  dispatchAdminTelegramNotification,
  fetchAdminNotificationSettingsFromCloud,
  getLocalNotificationSettings,
  hasRequestBeenNotified,
  playAdminAlertChime,
  showBrowserChangeRequestNotification,
  subscribeAdminChangeRequestsCloud,
} from './licensing';
import { useEffect, useRef, useState } from 'react';

const VALID_TGU_TABS: ReadonlySet<string> = new Set([
  'overview',
  'volumes',
  'furnace',
  'economizer',
  'aerodynamics',
  'scheme',
  'tep',
  'report',
]);

function isTguSnapshot(val: unknown): val is TguCourseworkInput {
  return (
    Boolean(val) &&
    typeof val === 'object' &&
    typeof (val as TguCourseworkInput).fuelCode === 'string' &&
    typeof (val as TguCourseworkInput).boilerId === 'string'
  );
}

function formatTguVariantPreview(inp: TguCourseworkInput): string {
  const bName = TGU_BOILERS_CATALOG.find((b) => b.id === inp.boilerId)?.name || inp.boilerId;
  return `Шифр ${inp.fuelCode}, ${bName} (β=${inp.loadRatio}, ϑух=${inp.exitGasTempC}°C)`;
}

function getInitialTguState(): {
  input: TguCourseworkInput;
  locked: boolean;
} {
  const isMaster = isMasterLicenseActive('tgu');
  const status = getLicenseStatus('tgu');
  const isLicensed = isMaster || isModuleAllowed('calc_5') || status.cipher || status.basement;
  if (isLicensed && !isMaster && isCalculationLocked('cipher', 'tgu')) {
    const snap = getLockedSnapshot<unknown>('cipher', 'tgu');
    if (isTguSnapshot(snap)) {
      return {
        input: { ...DEFAULT_TGU_SARATOV_MOSCOW_INPUT, ...snap },
        locked: true,
      };
    }
  }
  return { input: DEFAULT_TGU_SARATOV_MOSCOW_INPUT, locked: false };
}

export default function App() {
  // CENTRAL_CF_ADMIN_PROMPT_STATE_V1
  const [showCfAdminPrompt, setShowCfAdminPrompt] = useState(false);
  const [cfAdminPromptPw, setCfAdminPromptPw] = useState('');
  const [cfAdminPromptErr, setCfAdminPromptErr] = useState<string | null>(null);
  const [cfAdminPromptBusy, setCfAdminPromptBusy] = useState(false);
  const [cfPendingRetryAction, setCfPendingRetryAction] = useState<(() => void) | null>(null);
  // END_CENTRAL_CF_ADMIN_PROMPT_STATE_V1
  // CENTRAL_CREATOR_SYNC_EFFECT_V1: авто-синхронизация контактов автора из ЕЦУЛ
  useEffect(() => subscribeCreatorContactAutoRefresh(), []);
  const initialTgu = useMemo(() => getInitialTguState(), []);
  const [draftInput, setDraftInput] = useState<TguCourseworkInput>(() => initialTgu.input);
  const [committedInput, setCommittedInput] = useState<TguCourseworkInput>(() => initialTgu.input);
  const [isVariantLocked, setIsVariantLocked] = useState<boolean>(() => initialTgu.locked);
  // CENTRAL_TGU_ADMIN_EDIT_V1
  const [centralAdminEdit, setCentralAdminEdit] = useState<{
    keyHash: string;
    keyCode: string;
    ownerName: string;
    keepLocked: boolean;
    saving: boolean;
  } | null>(null);

  const [tguLicenseStatus, setTguLicenseStatus] = useState<LicenseStatus>(() =>
    getLicenseStatus('tgu')
  );
  const [isTguMasterMode, setIsTguMasterMode] = useState<boolean>(() =>
    isMasterLicenseActive('tgu')
  );
  const [tguCipherKeyHash, setTguCipherKeyHash] = useState<string | null>(() =>
    getActiveKeyHash('cipher', 'tgu')
  );
  const [tguBasementKeyHash, setTguBasementKeyHash] = useState<string | null>(() =>
    getActiveKeyHash('basement', 'tgu')
  );

  const [activeTab, setActiveTab] = useState<string>(() => {
    if (typeof window !== 'undefined' && window.location.hash.toLowerCase() === '#admin') {
      return 'admin';
    }
    return 'overview';
  });

  const [isProjectsModalOpen, setIsProjectsModalOpen] = useState<boolean>(false);
  const [isLicenseModalOpen, setIsLicenseModalOpen] = useState<boolean>(false);
  const [isChangeRequestModalOpen, setIsChangeRequestModalOpen] = useState<boolean>(false);
  const [isInstructionModalOpen, setIsInstructionModalOpen] = useState<boolean>(() => {
    try {
      if (typeof window !== 'undefined' && window.location.hash.toLowerCase() === '#admin') {
        return false;
      }
      return localStorage.getItem('hide_tgu_instructions_on_startup') !== 'true';
    } catch {
      return true;
    }
  });
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [creatorInfo, setCreatorInfo] = useState<CreatorContactInfo>(() =>
    getLocalCreatorContact()
  );
  const toastTimerRef = useRef<number | null>(null);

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
    setActiveTab('overview');
    if (typeof window !== 'undefined' && window.location.hash.toLowerCase() === '#admin') {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  }, []);

  // Скрытые способы открытия админ-вкладки: URL #admin и Ctrl+Shift+A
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

  // Контакты разработчика
  useEffect(() => {
    const unsub = subscribeCreatorContactChanges((next) => setCreatorInfo(next));
    void fetchCreatorContactFromCloud();
    return unsub;
  }, []);

  // Фоновый наблюдатель входящих заявок для вошедшего администратора (звук, браузер, Telegram)
  const knownReqIdsRef = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!auth) return;
    let unsubCloud: (() => void) | null = null;
    const unsubAuth = onAuthStateChanged(auth, (user) => {
      if (unsubCloud) {
        unsubCloud();
        unsubCloud = null;
      }
      if (!isSignedInAdmin(user)) {
        knownReqIdsRef.current = null;
        return;
      }
      void fetchAdminNotificationSettingsFromCloud();
      unsubCloud = subscribeAdminChangeRequestsCloud(
        (records: ChangeRequestRecord[]) => {
          const settings = getLocalNotificationSettings();
          if (knownReqIdsRef.current === null) {
            knownReqIdsRef.current = new Set(records.map((r) => r.id));
            // Если появились совсем свежие необработанные заявки (за последний час) и админ только вошёл — досылаем Telegram при наличии токена
            const nowMs = Date.now();
            for (const req of records) {
              const createdMs = req.createdAt ? Date.parse(req.createdAt) : 0;
              if (
                req.status === 'new' &&
                nowMs - createdMs <= 3600_000 &&
                !hasRequestBeenNotified(req.id)
              ) {
                void dispatchAdminTelegramNotification(req, settings);
              }
            }
            return;
          }

          for (const req of records) {
            if (!knownReqIdsRef.current.has(req.id)) {
              knownReqIdsRef.current.add(req.id);
              if (req.status === 'new') {
                showToast(`Новый запрос на изменение: ${req.requesterName} (${req.appLabel})`);
                if (settings.soundEnabled) playAdminAlertChime();
                if (settings.browserPushEnabled) showBrowserChangeRequestNotification(req);
                void dispatchAdminTelegramNotification(req, settings);
              }
            }
          }
        },
        () => {
          // Игнорируем временные ошибки фоновой подписки
        }
      );
    });
    return () => {
      unsubAuth();
      if (unsubCloud) unsubCloud();
    };
  }, [showToast]);

  // Синхронизация статусов лицензий ТГУ
  useEffect(() => {
    const unsubscribe = subscribeLicenseChanges(() => {
      const nextTguMaster = isMasterLicenseActive('tgu');
      const nextTguStatus = getLicenseStatus('tgu');
      const nextLocked = !nextTguMaster && isCalculationLocked('cipher', 'tgu');
      setIsTguMasterMode(nextTguMaster);
      setIsVariantLocked(nextLocked);
      if (nextLocked) {
        const snap = getLockedSnapshot<unknown>('cipher', 'tgu');
        if (isTguSnapshot(snap)) {
          const restored = { ...DEFAULT_TGU_SARATOV_MOSCOW_INPUT, ...snap };
          setDraftInput(restored);
          setCommittedInput(restored);
        }
      }
      setTguLicenseStatus((prev) => {
        const wasLicensed = prev.cipher || prev.basement;
        const nowLicensed =
          nextTguStatus.cipher ||
          nextTguStatus.basement ||
          nextTguMaster ||
          isModuleAllowed('calc_5');
        if (wasLicensed && !nowLicensed) {
          setDraftInput(DEFAULT_TGU_SARATOV_MOSCOW_INPUT);
          setCommittedInput(DEFAULT_TGU_SARATOV_MOSCOW_INPUT);
          setIsVariantLocked(false);
        }
        return nextTguStatus;
      });
      setTguCipherKeyHash(getActiveKeyHash('cipher', 'tgu'));
      setTguBasementKeyHash(getActiveKeyHash('basement', 'tgu'));
    });
    return unsubscribe;
  }, []);

  // Облачная real-time подписка на активный ключ предмета 'tgu'
  useEffect(() => {
    const activeHash = tguCipherKeyHash || tguBasementKeyHash;
    if ((!tguLicenseStatus.cipher && !tguLicenseStatus.basement && !isModuleAllowed('calc_5')) || !activeHash) return;
    return subscribeToActiveLicenseCloud(
      'cipher',
      activeHash,
      {
        onRevoked: () => {
          setIsVariantLocked(false);
          setDraftInput(DEFAULT_TGU_SARATOV_MOSCOW_INPUT);
          setCommittedInput(DEFAULT_TGU_SARATOV_MOSCOW_INPUT);
          showToast('Ваша лицензия ТГУ отключена администратором.');
        },
        onRemoteUpdate: (payload, isAdminPush) => {
          const nextStatus = getLicenseStatus('tgu');
          const nextMaster = isMasterLicenseActive('tgu') || Boolean(payload.isMaster);
          const hasCalc5Access =
            nextMaster ||
            Boolean(payload.allowedModules?.calc_5) ||
            Boolean(payload.enabledCalculations?.tgu_1) ||
            isModuleAllowed('calc_5');
          setTguLicenseStatus(nextStatus);
          setIsTguMasterMode(nextMaster);
          if (!hasCalc5Access) {
            setIsVariantLocked(false);
            setDraftInput(DEFAULT_TGU_SARATOV_MOSCOW_INPUT);
            setCommittedInput(DEFAULT_TGU_SARATOV_MOSCOW_INPUT);
            if (isAdminPush) {
              showToast('Доступ к модулю ТГУ отключён администратором.');
            }
            return;
          }
          if (nextMaster) {
            setIsVariantLocked(false);
            if (isAdminPush) {
              showToast('Администратор включил мастер-доступ ТГУ!');
            }
            return;
          }
          if (payload.locked && isTguSnapshot(payload.cipherSnapshot)) {
            const restored = { ...DEFAULT_TGU_SARATOV_MOSCOW_INPUT, ...payload.cipherSnapshot };
            lockCalculation('cipher', restored, payload.rawCipherPreview, 'tgu');
            setDraftInput(restored);
            setCommittedInput(restored);
            setIsVariantLocked(true);
            if (isAdminPush) {
              showToast('Параметры варианта или права ТГУ обновлены администратором.');
            }
          } else if (!payload.locked && isAdminPush) {
            clearCalculationLock('cipher', 'tgu');
            setIsVariantLocked(false);
            showToast('Права или фиксация варианта ТГУ обновлены администратором.');
          }
        },
      },
      'tgu'
    );
  }, [tguLicenseStatus.cipher, tguLicenseStatus.basement, tguCipherKeyHash, tguBasementKeyHash, showToast]);

  const handleLocalActiveLicenseUpdated = useCallback((record: ManagedLicenseRecord) => {
    const touchesTgu =
      record.subject === 'tgu' ||
      Boolean(record.allowedModules?.calc_5) ||
      Boolean(record.enabledCalculations?.tgu_1) ||
      Boolean(record.masterApps?.includes('tgu')) ||
      record.keyHash === tguCipherKeyHash ||
      record.keyHash === tguBasementKeyHash;
    if (!touchesTgu) return;
    const nextMaster = isMasterLicenseActive('tgu');
    const nextLocked = !nextMaster && isCalculationLocked('cipher', 'tgu');
    setIsTguMasterMode(nextMaster);
    setTguLicenseStatus(getLicenseStatus('tgu'));
    setTguCipherKeyHash(getActiveKeyHash('cipher', 'tgu'));
    setTguBasementKeyHash(getActiveKeyHash('basement', 'tgu'));
    setIsVariantLocked(nextLocked);
    if (!nextLocked && !record.locked) {
      showToast('Фиксация варианта или права ТГУ обновлены.');
    }
  }, [showToast, tguCipherKeyHash, tguBasementKeyHash]);

  const effectiveTguMaster = isTguMasterMode || centralAdminEdit !== null;
  const effectiveTguLicensed =
    effectiveTguMaster ||
    tguLicenseStatus.cipher ||
    tguLicenseStatus.basement ||
    isModuleAllowed('calc_5');
  const isBothTguKeysActive = effectiveTguLicensed;

  const calculation = useMemo(() => calculateTguCoursework(committedInput), [committedInput]);
  const isDirty = useMemo(
    () => JSON.stringify(draftInput) !== JSON.stringify(committedInput),
    [draftInput, committedInput]
  );

  const requireTguLicense = useCallback(
    (message?: string) => {
      showToast(
        message || 'Для выбора другого варианта топлива и расчёта в ТГУ требуется единый ключ «ТГУ».'
      );
      setIsLicenseModalOpen(true);
    },
    [showToast]
  );

  const handleChangeDraftInput = useCallback(
    (next: TguCourseworkInput) => {
      if (isVariantLocked && effectiveTguLicensed && !effectiveTguMaster) {
        // Разрешаем обновлять только ФИО студента и номер группы на титульный лист
        const updatedMeta: TguCourseworkInput = {
          ...draftInput,
          studentName: next.studentName,
          groupName: next.groupName,
        };
        setDraftInput(updatedMeta);
        setCommittedInput((prev) => ({
          ...prev,
          studentName: next.studentName,
          groupName: next.groupName,
        }));
        return;
      }
      setDraftInput(next);
    },
    [draftInput, isVariantLocked, effectiveTguLicensed, effectiveTguMaster]
  );

  // CENTRAL_AUTO_KEY_EFFECT_V1
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const autoKey = (params.get('autoKey') || '').trim();
    if (!autoKey) return;
    const isAdminLink = params.get('adminMode') === 'true';
    let cancelled = false;

    (async () => {
      try {
        const res = await activateLicenseWithCloud('cipher', autoKey, 'tgu');
        if (cancelled) return;
        const nextStatus = getLicenseStatus('tgu');
        setTguLicenseStatus(nextStatus);
        setTguCipherKeyHash(getActiveKeyHash('cipher', 'tgu'));
        setTguBasementKeyHash(getActiveKeyHash('basement', 'tgu'));
        setIsTguMasterMode(isMasterLicenseActive('tgu') || Boolean(res.isMaster));

        if (!isAdminLink) {
          if (typeof (res as any).locked === 'boolean' && !res.isMaster) {
            setIsVariantLocked(Boolean((res as any).locked));
          }
          return;
        }
        const loaded = await loadCentralLicenseByKeyForAdmin(autoKey);
        if (cancelled || !loaded) return;

        if (isTguSnapshot(loaded.cipherSnapshot)) {
          const restored = { ...DEFAULT_TGU_SARATOV_MOSCOW_INPUT, ...loaded.cipherSnapshot };
          setDraftInput(restored);
          setCommittedInput(restored);
        }
        setIsVariantLocked(false);
        setCentralAdminEdit({
          keyHash: loaded.keyHash,
          keyCode: loaded.keyCode,
          ownerName: loaded.ownerName,
          keepLocked: loaded.locked,
          saving: false,
        });
        showToast(`Открыт расчёт ТГУ пользователя «${loaded.ownerName}» в режиме редактирования.`);
      } catch (err) {
        console.warn('Ошибка авто-загрузки ?autoKey в ТГУ:', err);
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSaveCentralTguAdminEdit = async () => {
    if (!centralAdminEdit || centralAdminEdit.saving) return;
    if (getCentralCloudflareConfig().workerUrl) {
      if (!isCloudflareAdminSignedIn()) {
        setCfAdminPromptErr(null);
        setCfPendingRetryAction(() => () => { void handleSaveCentralTguAdminEdit(); });
        setShowCfAdminPrompt(true);
        return;
      }
    } else if (auth?.app && !isSignedInAdmin(auth?.currentUser)) {
      showToast('Войдите в Google как администратор (или подключите Cloudflare Worker ЕЦУЛ).');
      return;
    }
    setCentralAdminEdit((prev) => (prev ? { ...prev, saving: true } : null));
    try {
      const nextInput: TguCourseworkInput = { ...draftInput };
      setCommittedInput(nextInput);
      const preview = formatTguVariantPreview(nextInput);
      await updateLicenseParamsCloud(centralAdminEdit.keyHash, 'cipher', {
        cipherSnapshot: nextInput as unknown as Record<string, unknown>,
        locked: centralAdminEdit.keepLocked,
        rawCipherPreview: preview,
      });
      setIsVariantLocked(centralAdminEdit.keepLocked);
      setCentralAdminEdit(null);
      showToast(`Параметры ТГУ сохранены пользователю (${preview})!`);
    } catch (err) {
      setCentralAdminEdit((prev) => (prev ? { ...prev, saving: false } : null));
      showToast(err instanceof Error ? err.message : 'Ошибка сохранения параметров расчёта.');
    }
  };
  // END_CENTRAL_AUTO_KEY_EFFECT_V1

  const handleCalculate = useCallback(() => {
    if (isVariantLocked && effectiveTguLicensed && !effectiveTguMaster) {
      showToast('Вариант уже зафиксирован. Изменение варианта заблокировано для этого ключа.');
      return;
    }
    const nextInput: TguCourseworkInput = { ...draftInput };
    setCommittedInput(nextInput);

    if (effectiveTguLicensed && !effectiveTguMaster) {
      const preview = formatTguVariantPreview(nextInput);
      lockCalculation('cipher', nextInput, preview, 'tgu');
      void syncLockToCloud('cipher', nextInput, preview, true, 'tgu');
      setIsVariantLocked(true);
      showToast(`Расчёт выполнен! Вариант закреплён за ключом: ${preview}`);
    } else if (effectiveTguMaster) {
      showToast(`Расчёт выполнен: ${formatTguVariantPreview(nextInput)} (мастер-режим).`);
    } else {
      showToast('Демо-расчёт Варианта 31 выполнен. Для расчёта других вариантов активируйте ключ ТГУ.');
    }
  }, [draftInput, isVariantLocked, effectiveTguLicensed, effectiveTguMaster, showToast]);

  const handleLicenseActivated = (_scope: LicenseScope, result: ActivationResult) => {
    const nextTguMaster = isMasterLicenseActive('tgu') || Boolean(result.isMaster);
    const nextTguStatus = getLicenseStatus('tgu');
    setIsTguMasterMode(nextTguMaster);
    setTguLicenseStatus(nextTguStatus);
    setTguCipherKeyHash(getActiveKeyHash('cipher', 'tgu'));
    setTguBasementKeyHash(getActiveKeyHash('basement', 'tgu'));

    if (!nextTguMaster && result.locked && isTguSnapshot(result.cipherSnapshot)) {
      const restored = { ...DEFAULT_TGU_SARATOV_MOSCOW_INPUT, ...result.cipherSnapshot };
      setDraftInput(restored);
      setCommittedInput(restored);
      setIsVariantLocked(true);
      showToast(`Ключ ТГУ активирован! Восстановлен зафиксированный вариант (${restored.fuelCode}).`);
    } else {
      const lockedAfter = !nextTguMaster && isCalculationLocked('cipher', 'tgu');
      setIsVariantLocked(lockedAfter);
      showToast(
        nextTguMaster
          ? 'Мастер-лицензия ТГУ активирована! Доступны все 47 вариантов и параметры без ограничений.'
          : 'Единый ключ ТГУ активирован! Выберите вариант, параметры и нажмите «Рассчитать».'
      );
    }
    confetti({ particleCount: 60, spread: 70, origin: { y: 0.2 } });
  };

  const handlePrintReport = useCallback(() => {
    setActiveTab('report');
    window.setTimeout(() => {
      window.print();
    }, 200);
  }, []);

  const handleResetPreset31 = useCallback(() => {
    if (isVariantLocked && effectiveTguLicensed && !effectiveTguMaster) {
      showToast('Вариант уже зафиксирован после нажатия «Рассчитать» и заблокирован для изменения.');
      return;
    }
    setDraftInput(DEFAULT_TGU_SARATOV_MOSCOW_INPUT);
    setCommittedInput(DEFAULT_TGU_SARATOV_MOSCOW_INPUT);
    showToast('Загружен эталонный Вариант 31: ДКВР-10-13 на природном газе «Саратов — Москва».');
  }, [isVariantLocked, effectiveTguLicensed, effectiveTguMaster, showToast]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [activeTab]);

  const activeTguSection: TguNavTab = VALID_TGU_TABS.has(activeTab)
    ? (activeTab as TguNavTab)
    : 'overview';

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans selection:bg-orange-600 selection:text-white">
      <Header
        calc={calculation}
        activeTab={activeTab}
        setActiveTab={(tab) => {
          setActiveTab(tab);
          if (
            tab !== 'admin' &&
            typeof window !== 'undefined' &&
            window.location.hash.toLowerCase() === '#admin'
          ) {
            window.history.replaceState(null, '', window.location.pathname + window.location.search);
          }
        }}
        onOpenProjects={() => setIsProjectsModalOpen(true)}
        onResetPreset31={handleResetPreset31}
        onPrintReport={handlePrintReport}
        onOpenInstructions={() => setIsInstructionModalOpen(true)}
        isTguLicensed={effectiveTguLicensed}
        isTguMasterMode={effectiveTguMaster}
        isBothTguKeysActive={isBothTguKeysActive}
        onOpenLicenseModal={() => setIsLicenseModalOpen(true)}
        onOpenChangeRequest={() => setIsChangeRequestModalOpen(true)}
        onSecretAdminTrigger={openHiddenAdminTab}
      />

      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-emerald-600 text-white px-4 py-2.5 rounded-xl shadow-xl border border-emerald-500 font-medium text-xs flex items-center space-x-2 max-w-md print:hidden">
          <span>{toastMessage}</span>
        </div>
      )}

      {centralAdminEdit && (
        <div className="bg-indigo-950/95 border-b border-indigo-500/50 px-4 py-2.5 text-xs text-white sticky top-[57px] z-30 shadow-lg print:hidden">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-bold text-indigo-200">
                Редактирование ТГУ: {centralAdminEdit.ownerName} ({centralAdminEdit.keyCode})
              </span>
              <label className="inline-flex items-center gap-1.5 text-indigo-100 cursor-pointer">
                <input
                  type="checkbox"
                  checked={centralAdminEdit.keepLocked}
                  onChange={(e) =>
                    setCentralAdminEdit((prev) =>
                      prev ? { ...prev, keepLocked: e.target.checked } : null
                    )
                  }
                />
                <span>Фиксировать вариант</span>
              </label>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={centralAdminEdit.saving}
                onClick={() => setCentralAdminEdit(null)}
                className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 cursor-pointer"
              >
                Закрыть панель
              </button>
              <button
                type="button"
                disabled={centralAdminEdit.saving}
                onClick={() => void handleSaveCentralTguAdminEdit()}
                className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer disabled:opacity-50"
              >
                {centralAdminEdit.saving ? 'Сохранение...' : 'Сохранить пользователю'}
              </button>
            </div>
          </div>
        </div>
      )}

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {activeTab === 'admin' ? (
          <AdminLicensesTab
            onBack={exitHiddenAdminTab}
            onNotify={showToast}
            onLocalActiveLicenseUpdated={handleLocalActiveLicenseUpdated}
          />
        ) : (
          <TguCalculator
            input={draftInput}
            calc={calculation}
            activeSection={activeTguSection}
            onChangeSection={(tab) => setActiveTab(tab)}
            onChangeInput={handleChangeDraftInput}
            onCalculate={handleCalculate}
            isDirty={isDirty}
            isVariantLocked={isVariantLocked && effectiveTguLicensed && !effectiveTguMaster}
            isLicensed={effectiveTguLicensed}
            isMaster={effectiveTguMaster}
            onRequireLicense={requireTguLicense}
            onOpenLicenseModal={() => setIsLicenseModalOpen(true)}
            onOpenChangeRequest={() => setIsChangeRequestModalOpen(true)}
            onOpenProjects={() => setIsProjectsModalOpen(true)}
            onPrintReport={handlePrintReport}
          />
        )}
      </main>

      <footer className="border-t border-slate-900 bg-slate-950/80 text-center py-4 text-xs text-slate-500 print:hidden">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2.5">
          <span>
            «ТГУ-Калькулятор» — курсовое проектирование теплогенерирующих установок по методическому пособию БНТУ (2005)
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

      <TguProjectsModal
        isOpen={isProjectsModalOpen}
        onClose={() => setIsProjectsModalOpen(false)}
        currentInput={committedInput}
        isLicensed={effectiveTguLicensed}
        onRequireLicense={requireTguLicense}
        onLoadProject={(loaded, name) => {
          if (isVariantLocked && effectiveTguLicensed && !effectiveTguMaster) {
            showToast('Вариант уже зафиксирован после расчёта — загрузка другого варианта заблокирована.');
            return;
          }
          setDraftInput(loaded);
          setCommittedInput(loaded);
          showToast(`Вариант «${name}» загружен.`);
        }}
        onNotify={showToast}
      />

      {/* CENTRAL_CF_ADMIN_PROMPT_MODAL_V1 */}
      {showCfAdminPrompt && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-sm print:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Авторизация ЕЦУЛ"
        >
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-5 space-y-3.5 shadow-2xl text-xs text-slate-100">
            <h3 className="text-sm font-bold text-white">Подтверждение прав администратора ЕЦУЛ</h3>
            <p className="text-slate-300 leading-relaxed">
              Введите пароль администратора Cloudflare Worker ЕЦУЛ, чтобы сохранить расчёт пользователя напрямую в облако без Google-авторизации.
            </p>
            <input
              type="password"
              autoFocus
              value={cfAdminPromptPw}
              onChange={(e) => setCfAdminPromptPw(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && cfAdminPromptPw.trim() && !cfAdminPromptBusy) {
                  e.preventDefault();
                  setCfAdminPromptBusy(true);
                  setCfAdminPromptErr(null);
                  void loginCentralCloudflareAdmin(cfAdminPromptPw)
                    .then((res) => {
                      if (res.success) {
                        const retry = cfPendingRetryAction;
                        setCfPendingRetryAction(null);
                        setShowCfAdminPrompt(false);
                        setCfAdminPromptPw('');
                        retry?.();
                      } else {
                        setCfAdminPromptErr(res.message || 'Неверный пароль администратора ЕЦУЛ.');
                      }
                    })
                    .finally(() => setCfAdminPromptBusy(false));
                }
              }}
              placeholder="Пароль Worker ЕЦУЛ..."
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
            />
            {cfAdminPromptErr && (
              <div className="text-rose-300 text-[11px]">{cfAdminPromptErr}</div>
            )}
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={cfAdminPromptBusy}
                onClick={() => {
                  setShowCfAdminPrompt(false);
                  setCfPendingRetryAction(null);
                  setCfAdminPromptErr(null);
                }}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="button"
                disabled={cfAdminPromptBusy || !cfAdminPromptPw.trim()}
                onClick={() => {
                  setCfAdminPromptBusy(true);
                  setCfAdminPromptErr(null);
                  void loginCentralCloudflareAdmin(cfAdminPromptPw)
                    .then((res) => {
                      if (res.success) {
                        const retry = cfPendingRetryAction;
                        setCfPendingRetryAction(null);
                        setShowCfAdminPrompt(false);
                        setCfAdminPromptPw('');
                        retry?.();
                      } else {
                        setCfAdminPromptErr(res.message || 'Неверный пароль администратора ЕЦУЛ.');
                      }
                    })
                    .finally(() => setCfAdminPromptBusy(false));
                }}
                className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer disabled:opacity-50"
              >
                {cfAdminPromptBusy ? 'Проверка...' : 'Войти и сохранить'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* END_CENTRAL_CF_ADMIN_PROMPT_MODAL_V1 */}

      <LicenseModal
        isOpen={isLicenseModalOpen}
        subject="tgu"
        initialScope="cipher"
        onClose={() => setIsLicenseModalOpen(false)}
        onSuccess={handleLicenseActivated}
        onOpenChangeRequest={() => setIsChangeRequestModalOpen(true)}
      />

      <ChangeRequestModal
        isOpen={isChangeRequestModalOpen}
        appId="tgu"
        activeKeyHash={tguCipherKeyHash || tguBasementKeyHash}
        activeKeyPreview={
          tguCipherKeyHash || tguBasementKeyHash
            ? `Ключ ${(tguCipherKeyHash || tguBasementKeyHash)!.slice(0, 8).toUpperCase()}…`
            : undefined
        }
        currentTguInput={committedInput}
        adminTelegram={creatorInfo.telegram}
        onClose={() => setIsChangeRequestModalOpen(false)}
        onSubmitted={showToast}
      />

      <InstructionModal
        isOpen={isInstructionModalOpen}
        onClose={() => setIsInstructionModalOpen(false)}
        creatorInfo={creatorInfo}
      />
    </div>
  );
}
