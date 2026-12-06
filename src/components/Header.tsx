/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Верхняя панель приложения «Теплофизика-Калькулятор»
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  FileSpreadsheet,
  FileText,
  Printer,
  FolderOpen,
  CheckCircle2,
  AlertTriangle,
  Building2,
  Save,
  Sliders,
  BookOpen,
  Menu,
  X,
  Lock,
  HelpCircle,
  KeyRound,
  ShieldCheck,
  Crown,
} from 'lucide-react';
import { FullCourseworkCalculation } from '../logic/calculations';
import { LicenseScope } from '../logic/license';

interface HeaderProps {
  calc: FullCourseworkCalculation;
  activeTab: string;
  setActiveTab: (tab: string) => void;
  onOpenProjects: () => void;
  onSaveCurrentProject: () => void;
  onOpenMaterialsCatalog?: () => void;
  onOpenOverridesEditor?: () => void;
  hasOverrides?: boolean;
  onExportExcel: () => void;
  onExportWord?: () => void;
  onExportPdf: () => void;
  onPrint: () => void;
  onOpenInstructions?: () => void;
  isCipherLicensed?: boolean;
  isBasementLicensed?: boolean;
  isMasterMode?: boolean;
  isExcelUnlocked?: boolean;
  onOpenLicenseModal?: (scope?: LicenseScope) => void;
  onRequireCipherLicense?: (message?: string) => void;
  onSecretAdminTrigger?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  calc,
  activeTab,
  setActiveTab,
  onOpenProjects,
  onSaveCurrentProject,
  onOpenMaterialsCatalog,
  onOpenOverridesEditor,
  hasOverrides,
  onExportExcel,
  onExportWord,
  onExportPdf,
  onPrint,
  onOpenInstructions,
  isCipherLicensed = true,
  isBasementLicensed = false,
  isMasterMode = false,
  isExcelUnlocked = false,
  onOpenLicenseModal,
  onRequireCipherLicense,
  onSecretAdminTrigger,
}) => {
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const logoClicksRef = useRef<number[]>([]);
  const isCompliant = calc.summary.totalCompliance;
  const isWordLicensed = Boolean(isCipherLicensed && isBasementLicensed);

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
          {/* Компактная верхняя строка: бренд + только «Параметры» и кнопка бокового меню */}
          <div className="flex items-center justify-between py-2 sm:py-2.5 gap-2">
            {/* Бренд и заголовок */}
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                onClick={handleBrandIconClick}
                className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-blue-600 flex items-center justify-center text-white font-bold shadow-md shadow-blue-500/20 shrink-0 select-none"
              >
                <Building2 className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h1 className="text-sm sm:text-base font-bold tracking-tight text-white truncate">
                    Теплофизика-Калькулятор
                  </h1>
                  <span className="hidden sm:inline-block text-[11px] font-semibold px-2 py-0.5 rounded bg-blue-950 text-blue-300 border border-blue-800/60 shrink-0">
                    БНТУ СП 2.04.01
                  </span>
                </div>
                <p className="hidden md:block text-xs text-slate-400 truncate">
                  Автоматизированный расчет курсовой работы по строительной теплофизике
                </p>
              </div>
            </div>

            {/* Кнопка Лицензии, «Параметры» + кнопка открытия бокового меню */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {onOpenLicenseModal && (
                <button
                  type="button"
                  onClick={() => onOpenLicenseModal(isCipherLicensed ? 'basement' : 'cipher')}
                  data-testid="header-license-btn"
                  className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                    isMasterMode
                      ? 'bg-amber-500/20 text-amber-200 border-amber-400/60 hover:bg-amber-500/30 shadow-sm shadow-amber-900/40'
                      : isCipherLicensed && isBasementLicensed
                      ? 'bg-emerald-600/20 text-emerald-300 border-emerald-500/40 hover:bg-emerald-600/30'
                      : isCipherLicensed
                      ? 'bg-blue-600/20 text-blue-300 border-blue-500/40 hover:bg-blue-600/30'
                      : 'bg-amber-600/20 text-amber-300 border-amber-500/40 hover:bg-amber-600/30'
                  }`}
                  title={
                    isMasterMode
                      ? 'Активна мастер-лицензия: полный доступ без фиксации и без паролей'
                      : isCipherLicensed && isBasementLicensed
                      ? 'Все лицензии активны (Шифр и Подвал)'
                      : isCipherLicensed
                      ? 'Лицензия на шифр активна. Подвал заблокирован.'
                      : 'Режим примера (демо). Нажмите для активации ключа.'
                  }
                >
                  {isMasterMode ? (
                    <Crown className="w-3.5 h-3.5 shrink-0 text-amber-300" />
                  ) : isCipherLicensed ? (
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <Lock className="w-3.5 h-3.5 shrink-0 text-amber-400" />
                  )}
                  <span className="hidden sm:inline">
                    {isMasterMode
                      ? 'Мастер-доступ'
                      : isCipherLicensed && isBasementLicensed
                      ? 'Лицензии: Полные'
                      : isCipherLicensed
                      ? 'Шифр: Активен'
                      : 'Режим примера'}
                  </span>
                  <span className="sm:hidden">
                    {isMasterMode ? 'Мастер' : isCipherLicensed ? 'Ключ' : 'Демо'}
                  </span>
                </button>
              )}

              {onOpenOverridesEditor && (
                <button
                  type="button"
                  onClick={onOpenOverridesEditor}
                  data-testid="header-params-btn"
                  className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                    hasOverrides
                      ? 'bg-amber-600/20 text-amber-300 border-amber-500/50 hover:bg-amber-600/30'
                      : 'bg-indigo-600/20 text-indigo-300 border-indigo-500/40 hover:bg-indigo-600/30'
                  }`}
                  title="Редактирование параметров расчета, толщин утеплителя и нормативов"
                >
                  <Sliders className="w-3.5 h-3.5 shrink-0" />
                  <span>Параметры</span>
                  {hasOverrides && (
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={() => setIsDrawerOpen(true)}
                aria-label="Открыть боковое меню"
                aria-expanded={isDrawerOpen}
                aria-controls="header-side-drawer"
                data-testid="header-menu-toggle"
                className="relative inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 transition cursor-pointer"
                title="Открыть меню экспорта, проектов и справочников"
              >
                <Menu className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline">Меню</span>
                <span
                  aria-hidden="true"
                  className={`w-2 h-2 rounded-full ${
                    isCompliant ? 'bg-emerald-400' : 'bg-amber-400'
                  }`}
                />
              </button>
            </div>
          </div>

          {/* Навигационные вкладки разделов */}
          <nav className="flex space-x-1 overflow-x-auto py-1.5 text-xs font-medium scrollbar-none border-t border-slate-800/80">
            {[
              { id: 'task', label: '1. Исходные и шифр' },
              { id: 'wall', label: '2. Наружная стена' },
              { id: 'moisture', label: 'График (Фокин)' },
              { id: 'roof', label: '3. Покрытие' },
              { id: 'basement', label: '4. Подполье (ПТП)' },
              { id: 'windows', label: '5. Окна (Шибеко)' },
              { id: 'autocad', label: 'AutoCAD (графики)' },
              { id: 'report', label: '6. Отчет (ГОСТ)' },
            ].map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-2.5 py-1.5 rounded-md whitespace-nowrap transition cursor-pointer ${
                    isActive
                      ? 'bg-blue-600 text-white shadow'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Выдвижное боковое меню со всеми действиями */}
      {isDrawerOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end print:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Боковое меню действий"
        >
          {/* Затемненный фон */}
          <div
            className="fixed inset-0 bg-slate-950/75 backdrop-blur-xs"
            onClick={() => setIsDrawerOpen(false)}
            aria-hidden="true"
          />

          {/* Панель бокового меню */}
          <aside
            id="header-side-drawer"
            data-testid="header-side-drawer"
            className="relative z-10 w-80 max-w-[88vw] h-full bg-slate-900 border-l border-slate-800 shadow-2xl flex flex-col text-white"
          >
            {/* Заголовок бокового меню */}
            <div className="flex items-center justify-between px-4 py-3.5 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-blue-600 flex items-center justify-center">
                  <Building2 className="w-4 h-4 text-white" />
                </div>
                <div>
                  <div className="text-sm font-bold text-white leading-tight">Меню действий</div>
                  <div className="text-[11px] text-slate-400">БНТУ СП 2.04.01-2020</div>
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

            {/* Содержимое бокового меню */}
            <div className="flex-1 overflow-y-auto p-4 space-y-5">
              {/* Статус соответствия нормативам */}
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
                    <span>Нормативы соблюдены (10 баллов)</span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                    <span>Требуется проверка нормативов</span>
                  </>
                )}
              </div>

              {/* Управление лицензиями */}
              {onOpenLicenseModal && (
                <div className="space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 px-1">
                    Лицензия и доступ
                  </div>
                  <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 space-y-2">
                    {isMasterMode && (
                      <div className="flex items-center justify-between text-xs pb-1.5 mb-1 border-b border-amber-500/25">
                        <span className="text-amber-200 font-semibold flex items-center gap-1.5">
                          <Crown className="w-3.5 h-3.5 text-amber-300" />
                          <span>Режим:</span>
                        </span>
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/20 text-amber-200 border border-amber-400/40">
                          МАСТЕР · БЕЗ ЛИМИТОВ
                        </span>
                      </div>
                    )}
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-300">Расчет по шифру:</span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          isCipherLicensed
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                            : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                        }`}
                      >
                        {isCipherLicensed ? 'АКТИВЕН' : 'ДЕМО-РЕЖИМ'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-300">Расчет подвала:</span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          isBasementLicensed
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                            : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                        }`}
                      >
                        {isBasementLicensed ? 'АКТИВЕН' : 'ЗАБЛОКИРОВАН'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-300">Отчёт Word (.docx):</span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          isWordLicensed
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                            : 'bg-slate-800 text-slate-300 border border-slate-700'
                        }`}
                      >
                        {isWordLicensed ? 'ОТКРЫТ' : 'ОБА КЛЮЧА / ПАРОЛЬ'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => runAndClose(() => onOpenLicenseModal())}
                      className="w-full mt-1 flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-semibold bg-blue-600/20 hover:bg-blue-600/30 text-blue-300 border border-blue-500/40 transition cursor-pointer"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>Управление ключами доступа</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Экспорт и печать */}
              <div className="space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 px-1">
                  Экспорт и печать
                </div>
                <button
                  type="button"
                  onClick={() =>
                    runAndClose(
                      isCipherLicensed
                        ? onExportExcel
                        : () =>
                            onRequireCipherLicense?.(
                              'Скачивание расчетной книги Excel доступно после активации ключа расчёта по шифру.'
                            )
                    )
                  }
                  className="w-full flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-medium bg-emerald-700 hover:bg-emerald-600 text-white shadow-sm transition cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <FileSpreadsheet className="w-4 h-4 shrink-0" />
                    <span>Скачать Excel (.xlsx)</span>
                  </span>
                  {isExcelUnlocked ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-200 shrink-0" />
                  ) : (
                    <Lock className="w-3.5 h-3.5 opacity-80 shrink-0" />
                  )}
                </button>

                {onExportWord && (
                  <button
                    type="button"
                    onClick={() => runAndClose(onExportWord)}
                    title={
                      isWordLicensed
                        ? 'Оба ключа активны — скачивание Word (.docx) открыто без пароля'
                        : 'Скачивание Word (.docx) доступно по паролю или при активации обоих ключей (Шифр + Подвал)'
                    }
                    className="w-full flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-medium bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm transition cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      <FileText className="w-4 h-4 shrink-0" />
                      <span>Скачать Word (.docx)</span>
                    </span>
                    {isWordLicensed ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                    ) : (
                      <Lock className="w-3.5 h-3.5 opacity-80 shrink-0" />
                    )}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() =>
                    runAndClose(
                      isCipherLicensed
                        ? onExportPdf
                        : () =>
                            onRequireCipherLicense?.(
                              'Формирование академического PDF-отчета доступно после активации ключа расчёта по шифру.'
                            )
                    )
                  }
                  className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white shadow-sm transition cursor-pointer"
                >
                  <FileText className="w-4 h-4 shrink-0" />
                  <span>Скачать PDF отчет</span>
                </button>

                <button
                  type="button"
                  onClick={() => runAndClose(onPrint)}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition cursor-pointer"
                >
                  <Printer className="w-4 h-4 shrink-0 text-slate-300" />
                  <span>Печать пояснительной записки</span>
                </button>
              </div>

              {/* Проекты и справочники */}
              <div className="space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 px-1">
                  Проекты и справочники
                </div>
                <button
                  type="button"
                  onClick={() =>
                    runAndClose(
                      isCipherLicensed
                        ? onSaveCurrentProject
                        : () =>
                            onRequireCipherLicense?.(
                              'Сохранение вариантов в базу проектов доступно после активации ключа расчёта по шифру.'
                            )
                    )
                  }
                  className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition cursor-pointer"
                >
                  <Save className="w-4 h-4 shrink-0 text-blue-400" />
                  <span>Сохранить текущий вариант</span>
                </button>

                <button
                  type="button"
                  onClick={() => runAndClose(onOpenProjects)}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition cursor-pointer"
                >
                  <FolderOpen className="w-4 h-4 shrink-0 text-amber-400" />
                  <span>База проектов</span>
                </button>

                {onOpenMaterialsCatalog && (
                  <button
                    type="button"
                    onClick={() => runAndClose(onOpenMaterialsCatalog)}
                    className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-cyan-700/50 transition cursor-pointer"
                  >
                    <BookOpen className="w-4 h-4 shrink-0" />
                    <span>Справочник материалов СП 2.04.01</span>
                  </button>
                )}
              </div>

              {/* Справка и руководство пользователя */}
              <div className="space-y-2 pt-1 border-t border-slate-800/80">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 px-1">
                  Справка и руководство
                </div>
                {onOpenInstructions && (
                  <button
                    type="button"
                    onClick={() => runAndClose(onOpenInstructions)}
                    data-testid="header-drawer-instructions"
                    className="w-full flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold bg-blue-600/20 hover:bg-blue-600/30 text-blue-300 border border-blue-500/40 shadow-sm transition cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      <HelpCircle className="w-4 h-4 shrink-0 text-blue-400" />
                      <span>Инструкция пользователя</span>
                    </span>
                    <span className="text-[10px] bg-blue-900/60 text-blue-200 border border-blue-700/50 px-1.5 py-0.5 rounded font-mono">
                      СП 2.04.01
                    </span>
                  </button>
                )}
              </div>

            </div>
          </aside>
        </div>
      )}
    </>
  );
};
