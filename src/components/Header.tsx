/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Верхняя навигационная панель приложения «ТГУ-Калькулятор» (БНТУ)
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  Flame,
  FolderOpen,
  CheckCircle2,
  AlertTriangle,
  Menu,
  X,
  Lock,
  HelpCircle,
  KeyRound,
  ShieldCheck,
  Crown,
  Printer,
  RotateCcw,
  FileText,
  MessageSquarePlus,
} from 'lucide-react';
import { TguCourseworkCalculation } from '../logic/tguCalculations';

export type TguNavTab =
  | 'overview'
  | 'volumes'
  | 'furnace'
  | 'economizer'
  | 'aerodynamics'
  | 'scheme'
  | 'tep'
  | 'report';

interface HeaderProps {
  calc: TguCourseworkCalculation;
  activeTab: string;
  setActiveTab: (tab: string) => void;
  onOpenProjects: () => void;
  onResetPreset31: () => void;
  onPrintReport: () => void;
  onOpenInstructions: () => void;
  isTguLicensed: boolean;
  isTguMasterMode: boolean;
  isBothTguKeysActive: boolean;
  onOpenLicenseModal: () => void;
  onOpenChangeRequest?: () => void;
  onSecretAdminTrigger?: () => void;
}

const TGU_NAV_ITEMS: Array<{ id: TguNavTab; label: string }> = [
  { id: 'overview', label: '1. Исходные данные' },
  { id: 'volumes', label: '2. Объёмы и баланс' },
  { id: 'furnace', label: '3. Топка и пучки' },
  { id: 'economizer', label: '4. Экономайзер ВТИ' },
  { id: 'aerodynamics', label: '5. Аэродинамика и ТДМ' },
  { id: 'scheme', label: '6. Теплосхема и ВПУ' },
  { id: 'tep', label: '7. ТЭП и формулы' },
  { id: 'report', label: '8. Отчёт (ГОСТ)' },
];

export const Header: React.FC<HeaderProps> = ({
  calc,
  activeTab,
  setActiveTab,
  onOpenProjects,
  onResetPreset31,
  onPrintReport,
  onOpenInstructions,
  isTguLicensed,
  isTguMasterMode,
  isBothTguKeysActive,
  onOpenLicenseModal,
  onOpenChangeRequest,
  onSecretAdminTrigger,
}) => {
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const logoClicksRef = useRef<number[]>([]);
  const isCompliant = calc.overallConverged && calc.economizer.isNonBoilingSafe;
  const isAdminView = activeTab === 'admin';

  const handleBrandIconClick = () => {
    if (!onSecretAdminTrigger) return;
    const now = Date.now();
    const recent = logoClicksRef.current.filter((t) => now - t <= 2500);
    recent.push(now);
    logoClicksRef.current = recent;
    if (recent.length >= 5) {
      logoClicksRef.current = [];
      onSecretAdminTrigger();
    }
  };

  useEffect(() => {
    if (!isDrawerOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsDrawerOpen(false);
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isDrawerOpen]);

  const runAndClose = (action?: () => void) => {
    setIsDrawerOpen(false);
    if (action) action();
  };

  return (
    <>
      <header className="bg-slate-900 border-b border-slate-800 text-white sticky top-0 z-40 shadow-lg print:hidden">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
          {/* Верхняя строка: бренд и кнопки управления */}
          <div className="flex items-center justify-between py-2.5 gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                onClick={handleBrandIconClick}
                className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-orange-600 flex items-center justify-center text-white font-bold shadow-md shadow-orange-950/50 shrink-0 select-none cursor-pointer"
                title="ТГУ-Калькулятор (БНТУ)"
              >
                <Flame className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h1 className="text-sm sm:text-base font-bold tracking-tight text-white truncate">
                    ТГУ-Калькулятор
                  </h1>
                  <span className="hidden sm:inline-block text-[11px] font-medium text-orange-300/90 shrink-0">
                    БНТУ · 2005
                  </span>
                </div>
                <p className="hidden md:block text-xs text-slate-400 truncate">
                  Курсовое проектирование теплогенерирующих установок: котлы ДКВР, Е, КЕ, ДЕ, КВ и экономайзеры ВТИ
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button
                type="button"
                onClick={onOpenLicenseModal}
                data-testid="header-license-btn"
                className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer whitespace-nowrap ${
                  isTguMasterMode
                    ? 'bg-amber-500/20 text-amber-200 border-amber-400/60 hover:bg-amber-500/30'
                    : isTguLicensed
                    ? 'bg-emerald-600/20 text-emerald-300 border-emerald-500/40 hover:bg-emerald-600/30'
                    : 'bg-amber-600/20 text-amber-300 border-amber-500/40 hover:bg-amber-600/30'
                }`}
                title={
                  isTguMasterMode
                    ? 'Активен мастер-ключ ТГУ'
                    : isTguLicensed
                    ? 'Лицензия ТГУ активна'
                    : 'Демо-режим (Вариант 31). Нажмите для ввода ключа ТГУ.'
                }
              >
                {isTguMasterMode ? (
                  <Crown className="w-3.5 h-3.5 shrink-0 text-amber-300" />
                ) : isTguLicensed ? (
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <Lock className="w-3.5 h-3.5 shrink-0 text-amber-400" />
                )}
                <span className="hidden sm:inline">
                  {isTguMasterMode ? 'Мастер ТГУ' : isTguLicensed ? 'ТГУ: Активен' : 'Демо ТГУ'}
                </span>
                <span className="sm:hidden">
                  {isTguMasterMode ? 'Мастер' : isTguLicensed ? 'Ключ' : 'Демо'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setIsDrawerOpen(true)}
                aria-label="Открыть боковое меню"
                aria-expanded={isDrawerOpen}
                aria-controls="header-side-drawer"
                data-testid="header-menu-toggle"
                className="relative inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 transition cursor-pointer whitespace-nowrap"
                title="Открыть меню проектов, печати и справки"
              >
                <Menu className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline">Меню</span>
              </button>
            </div>
          </div>

          {/* Навигационные вкладки разделов ТГУ */}
          {!isAdminView && (
            <nav
              aria-label="Разделы курсового проекта ТГУ"
              className="flex space-x-1 overflow-x-auto py-1.5 text-xs font-medium scrollbar-none border-t border-slate-800/80"
            >
              {TGU_NAV_ITEMS.map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    data-testid={`tgu-subtab-${tab.id}`}
                    onClick={() => setActiveTab(tab.id)}
                    className={`px-2.5 py-1.5 rounded-md whitespace-nowrap shrink-0 transition cursor-pointer ${
                      isActive
                        ? 'bg-orange-600 text-white shadow'
                        : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </nav>
          )}
        </div>
      </header>

      {/* Выдвижное боковое меню */}
      {isDrawerOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end print:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Боковое меню действий ТГУ"
        >
          <div
            className="fixed inset-0 bg-slate-950/75 backdrop-blur-xs"
            onClick={() => setIsDrawerOpen(false)}
            aria-hidden="true"
          />

          <aside
            id="header-side-drawer"
            data-testid="header-side-drawer"
            className="relative z-10 w-80 max-w-[88vw] h-full bg-slate-900 border-l border-slate-800 shadow-2xl flex flex-col text-white"
          >
            <div className="flex items-center justify-between px-4 py-3.5 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-orange-600 flex items-center justify-center">
                  <Flame className="w-4 h-4 text-white" />
                </div>
                <div>
                  <div className="text-sm font-bold text-white leading-tight">Меню ТГУ</div>
                  <div className="text-[11px] text-slate-400">Методика БНТУ (2005)</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsDrawerOpen(false)}
                aria-label="Закрыть боковое меню"
                data-testid="header-drawer-close"
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-5">
              {/* Статус сходимости */}
              <div
                className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium border ${
                  isCompliant
                    ? 'bg-emerald-950/60 text-emerald-300 border-emerald-800/60'
                    : 'bg-amber-950/60 text-amber-300 border-amber-800/60'
                }`}
              >
                {isCompliant ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>Невязка ≤ 5% и запас ВЭ ≥ 20 °C соблюдены</span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                    <span>Требуется проверка баланса или ВЭ</span>
                  </>
                )}
              </div>

              {/* Лицензия ТГУ */}
              <div className="space-y-2">
                <div className="text-[11px] font-semibold text-slate-400 px-1">
                  Лицензия и доступ (ТГУ)
                </div>
                <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300">Единый ключ ТГУ:</span>
                    <span className="font-semibold text-white">
                      {isTguMasterMode
                        ? 'Мастер ТГУ'
                        : isTguLicensed || isBothTguKeysActive
                        ? 'Ключ активен'
                        : 'Демо (Вар. 31)'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => runAndClose(onOpenLicenseModal)}
                    className="w-full mt-1 flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-semibold bg-orange-600/20 hover:bg-orange-600/30 text-orange-300 border border-orange-500/40 transition cursor-pointer"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>{isTguLicensed ? 'Управление ключом ТГУ' : 'Активировать ключ ТГУ'}</span>
                  </button>
                  {onOpenChangeRequest && (
                    <button
                      type="button"
                      onClick={() => runAndClose(onOpenChangeRequest)}
                      data-testid="header-drawer-change-request"
                      className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-semibold bg-sky-600/20 hover:bg-sky-600/30 text-sky-300 border border-sky-500/40 transition cursor-pointer"
                    >
                      <MessageSquarePlus className="w-3.5 h-3.5" />
                      <span>Заявка на изменение доступа</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Работа с вариантами и отчётом */}
              <div className="space-y-2">
                <div className="text-[11px] font-semibold text-slate-400 px-1">
                  Проекты и отчётность
                </div>

                <button
                  type="button"
                  onClick={() => runAndClose(onOpenProjects)}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition cursor-pointer"
                >
                  <FolderOpen className="w-4 h-4 shrink-0 text-amber-400" />
                  <span>База расчётов ТГУ</span>
                </button>

                <button
                  type="button"
                  onClick={() => runAndClose(onResetPreset31)}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4 shrink-0 text-orange-400" />
                  <span>Вариант 31 (ДКВР-10-13)</span>
                </button>

                <button
                  type="button"
                  onClick={() => runAndClose(() => setActiveTab('report'))}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition cursor-pointer"
                >
                  <FileText className="w-4 h-4 shrink-0 text-sky-400" />
                  <span>Открыть 8. Отчёт (ГОСТ)</span>
                </button>

                <button
                  type="button"
                  onClick={() => runAndClose(onPrintReport)}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-medium bg-orange-600 hover:bg-orange-500 text-white transition cursor-pointer"
                >
                  <Printer className="w-4 h-4 shrink-0" />
                  <span>Печать пояснительной записки</span>
                </button>
              </div>

              {/* Справка */}
              <div className="space-y-2 pt-1 border-t border-slate-800/80">
                <button
                  type="button"
                  onClick={() => runAndClose(onOpenInstructions)}
                  data-testid="header-drawer-instructions"
                  className="w-full flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <HelpCircle className="w-4 h-4 shrink-0 text-orange-400" />
                    <span>Инструкция по расчёту ТГУ</span>
                  </span>
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}
    </>
  );
};
