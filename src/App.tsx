/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Главный компонент приложения «ТГУ-Калькулятор» (БНТУ)
 */

import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import confetti from 'canvas-confetti';
import { Header, TguNavTab } from './components/Header';
import { TguCalculator } from './components/TguCalculator';
import { TguProjectsModal } from './components/TguProjectsModal';
import { InstructionModal } from './components/InstructionModal';
import { LicenseModal } from './components/LicenseModal';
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
  getLicenseStatus,
  getActiveKeyHash,
  isMasterLicenseActive,
  subscribeLicenseChanges,
} from './logic/license';
import { subscribeToActiveLicenseCloud } from './logic/firebaseLicense';
import {
  CreatorContactInfo,
  getLocalCreatorContact,
  getSafeTelegramUrl,
  subscribeCreatorContactChanges,
  fetchCreatorContactFromCloud,
} from './logic/creatorSettings';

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

export default function App() {
  const [tguInput, setTguInput] = useState<TguCourseworkInput>(
    () => DEFAULT_TGU_SARATOV_MOSCOW_INPUT
  );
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

  // Синхронизация статусов лицензий ТГУ
  useEffect(() => {
    const unsubscribe = subscribeLicenseChanges(() => {
      const nextTguMaster = isMasterLicenseActive('tgu');
      const nextTguStatus = getLicenseStatus('tgu');
      setIsTguMasterMode(nextTguMaster);
      setTguLicenseStatus((prev) => {
        const wasLicensed = prev.cipher || prev.basement;
        const nowLicensed = nextTguStatus.cipher || nextTguStatus.basement || nextTguMaster;
        if (wasLicensed && !nowLicensed) {
          setTguInput(DEFAULT_TGU_SARATOV_MOSCOW_INPUT);
        }
        return nextTguStatus;
      });
      setTguCipherKeyHash(getActiveKeyHash('cipher', 'tgu'));
      setTguBasementKeyHash(getActiveKeyHash('basement', 'tgu'));
    });
    return unsubscribe;
  }, []);

  // Облачная real-time подписка на активные ключи предмета 'tgu'
  useEffect(() => {
    if (!tguLicenseStatus.cipher || !tguCipherKeyHash) return;
    return subscribeToActiveLicenseCloud(
      'cipher',
      tguCipherKeyHash,
      {
        onRevoked: () => {
          showToast('Ваша лицензия ТГУ отключена администратором.');
        },
        onRemoteUpdate: (payload, isAdminPush) => {
          setIsTguMasterMode(isMasterLicenseActive('tgu'));
          if (payload.isMaster && isAdminPush) {
            showToast('Администратор включил мастер-доступ ТГУ!');
          }
        },
      },
      'tgu'
    );
  }, [tguLicenseStatus.cipher, tguCipherKeyHash, showToast]);

  useEffect(() => {
    if (!tguLicenseStatus.basement || !tguBasementKeyHash) return;
    return subscribeToActiveLicenseCloud(
      'basement',
      tguBasementKeyHash,
      {
        onRevoked: () => {
          showToast('Дополнительная лицензия ТГУ (хвостовые / ВПУ) отключена администратором.');
        },
        onRemoteUpdate: (payload, isAdminPush) => {
          setIsTguMasterMode(isMasterLicenseActive('tgu'));
          if (payload.isMaster && isAdminPush) {
            showToast('Администратор включил мастер-доступ ТГУ!');
          }
        },
      },
      'tgu'
    );
  }, [tguLicenseStatus.basement, tguBasementKeyHash, showToast]);

  const handleLocalActiveLicenseUpdated = useCallback((record: ManagedLicenseRecord) => {
    if (record.subject !== 'tgu') return;
    setIsTguMasterMode(isMasterLicenseActive('tgu'));
    setTguLicenseStatus(getLicenseStatus('tgu'));
    setTguCipherKeyHash(getActiveKeyHash('cipher', 'tgu'));
    setTguBasementKeyHash(getActiveKeyHash('basement', 'tgu'));
  }, []);

  const effectiveTguMaster = isTguMasterMode;
  const effectiveTguLicensed =
    effectiveTguMaster || tguLicenseStatus.cipher || tguLicenseStatus.basement;
  const isBothTguKeysActive =
    effectiveTguMaster || (tguLicenseStatus.cipher && tguLicenseStatus.basement);

  const calculation = useMemo(() => calculateTguCoursework(tguInput), [tguInput]);

  const requireTguLicense = useCallback(
    (message?: string) => {
      showToast(
        message || 'Для выбора другого варианта топлива и расчёта в ТГУ требуется ключ предмета «ТГУ».'
      );
      setIsLicenseModalOpen(true);
    },
    [showToast]
  );

  const handleLicenseActivated = (_scope: LicenseScope, result: ActivationResult) => {
    const nextTguMaster = isMasterLicenseActive('tgu') || Boolean(result.isMaster);
    const nextTguStatus = getLicenseStatus('tgu');
    setIsTguMasterMode(nextTguMaster);
    setTguLicenseStatus(nextTguStatus);
    setTguCipherKeyHash(getActiveKeyHash('cipher', 'tgu'));
    setTguBasementKeyHash(getActiveKeyHash('basement', 'tgu'));
    confetti({ particleCount: 60, spread: 70, origin: { y: 0.2 } });
    showToast(
      nextTguMaster
        ? 'Мастер-лицензия ТГУ активирована! Доступны все 47 вариантов и параметры без ограничений.'
        : 'Ключ предмета «ТГУ» активирован! Все 47 вариантов топлива и котлы разблокированы.'
    );
  };

  const handlePrintReport = useCallback(() => {
    setActiveTab('report');
    window.setTimeout(() => {
      window.print();
    }, 200);
  }, []);

  const handleResetPreset31 = useCallback(() => {
    setTguInput(DEFAULT_TGU_SARATOV_MOSCOW_INPUT);
    showToast('Загружен эталонный Вариант 31: ДКВР-10-13 на природном газе «Саратов — Москва».');
  }, [showToast]);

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
        onSecretAdminTrigger={openHiddenAdminTab}
      />

      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-emerald-600 text-white px-4 py-2.5 rounded-xl shadow-xl border border-emerald-500 font-medium text-xs flex items-center space-x-2 max-w-md print:hidden">
          <span>{toastMessage}</span>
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
            input={tguInput}
            calc={calculation}
            activeSection={activeTguSection}
            onChangeSection={(tab) => setActiveTab(tab)}
            onChangeInput={setTguInput}
            isLicensed={effectiveTguLicensed}
            isMaster={effectiveTguMaster}
            onRequireLicense={requireTguLicense}
            onOpenLicenseModal={() => setIsLicenseModalOpen(true)}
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
        currentInput={tguInput}
        isLicensed={effectiveTguLicensed}
        onRequireLicense={requireTguLicense}
        onLoadProject={(loaded, name) => {
          setTguInput(loaded);
          showToast(`Вариант «${name}» загружен.`);
        }}
        onNotify={showToast}
      />

      <LicenseModal
        isOpen={isLicenseModalOpen}
        subject="tgu"
        initialScope="cipher"
        onClose={() => setIsLicenseModalOpen(false)}
        onSuccess={handleLicenseActivated}
      />

      <InstructionModal
        isOpen={isInstructionModalOpen}
        onClose={() => setIsInstructionModalOpen(false)}
        creatorInfo={creatorInfo}
      />
    </div>
  );
}
