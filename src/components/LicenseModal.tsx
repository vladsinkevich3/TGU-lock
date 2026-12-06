/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Модальное окно управления лицензиями и активации ключей (Шифр и Подвал)
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  KeyRound,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  X,
  Lock,
  Unlock,
  RotateCcw,
  Sparkles,
  Layers,
  Building,
  HelpCircle,
  Eye,
  EyeOff,
  Crown,
} from 'lucide-react';
import {
  ActivationResult,
  LicenseScope,
  LicenseStatus,
  SCOPES_INFO,
  clearAllLicenses,
  clearLicense,
  getLicenseStatus,
  isMasterLicenseActive,
  subscribeLicenseChanges,
} from '../logic/license';
import { activateLicenseWithCloud } from '../logic/firebaseLicense';

interface LicenseModalProps {
  isOpen: boolean;
  initialScope?: LicenseScope;
  onClose: () => void;
  onSuccess?: (scope: LicenseScope, result: ActivationResult) => void;
}

export const LicenseModal: React.FC<LicenseModalProps> = ({
  isOpen,
  initialScope = 'cipher',
  onClose,
  onSuccess,
}) => {
  const [activeScope, setActiveScope] = useState<LicenseScope>(initialScope);
  const [licenseStatus, setLicenseStatus] = useState<LicenseStatus>(() => getLicenseStatus());
  const [isMaster, setIsMaster] = useState<boolean>(() => isMasterLicenseActive());
  const [keyInput, setKeyInput] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Синхронизация статусов лицензий
  useEffect(() => {
    setLicenseStatus(getLicenseStatus());
    setIsMaster(isMasterLicenseActive());
    const unsubscribe = subscribeLicenseChanges(() => {
      setLicenseStatus(getLicenseStatus());
      setIsMaster(isMasterLicenseActive());
    });
    return unsubscribe;
  }, []);

  // Сброс состояния при открытии или смене таба
  useEffect(() => {
    if (isOpen) {
      setActiveScope(initialScope);
      setKeyInput('');
      setErrorMessage(null);
      setSuccessMessage(null);
      const timer = window.setTimeout(() => {
        inputRef.current?.focus();
      }, 50);

      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape' && !isSubmitting) {
          onClose();
        }
      };
      window.addEventListener('keydown', handleKeyDown);
      return () => {
        window.clearTimeout(timer);
        window.removeEventListener('keydown', handleKeyDown);
      };
    }
  }, [isOpen, initialScope, isSubmitting, onClose]);

  useEffect(() => {
    setKeyInput('');
    setErrorMessage(null);
    setSuccessMessage(null);
    inputRef.current?.focus();
  }, [activeScope]);

  if (!isOpen) return null;

  const currentScopeInfo = SCOPES_INFO[activeScope];
  const isCurrentActive = licenseStatus[activeScope];

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    setErrorMessage(null);
    setSuccessMessage(null);

    if (!keyInput.trim()) {
      setErrorMessage('Пожалуйста, введите ключ активации.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await activateLicenseWithCloud(activeScope, keyInput);
      if (res.success) {
        setSuccessMessage(res.message);
        setKeyInput('');
        setLicenseStatus(getLicenseStatus());
        if (onSuccess) {
          onSuccess(activeScope, res);
        }
      } else {
        setErrorMessage(res.message);
      }
    } catch (err) {
      console.error('Ошибка активации:', err);
      setErrorMessage('Произошла ошибка при проверке ключа. Попробуйте еще раз.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetCurrent = () => {
    if (isMaster) {
      clearAllLicenses();
      setLicenseStatus(getLicenseStatus());
      setIsMaster(isMasterLicenseActive());
      setSuccessMessage('Вы вышли из мастер-лицензии. Ограничения обычного режима восстановлены.');
      setErrorMessage(null);
      return;
    }
    clearLicense(activeScope);
    setLicenseStatus(getLicenseStatus());
    setSuccessMessage(
      `Вы вышли из ключа «${currentScopeInfo.title}». Ранее зафиксированный расчёт остался привязан к этому ключу и восстановится при повторном вводе.`
    );
    setErrorMessage(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-sm print:hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="license-modal-title"
      data-testid="license-modal"
    >
      {/* Затемненный оверлей */}
      <div
        className="fixed inset-0"
        onClick={() => {
          if (!isSubmitting) onClose();
        }}
        aria-hidden="true"
      />

      {/* Окно модалки */}
      <div className="relative z-10 w-full max-w-lg bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Шапка модалки */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 bg-slate-900/95">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-600/20 border border-blue-500/40 flex items-center justify-center text-blue-400 shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h2 id="license-modal-title" className="text-sm sm:text-base font-bold text-white leading-tight">
                Управление доступом и лицензиями
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Автономная система доступа (2 независимых ключа)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Закрыть окно лицензий"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Табы выбора области доступа */}
        <div className="flex border-b border-slate-800 bg-slate-950/50 p-1.5 gap-1.5">
          <button
            type="button"
            onClick={() => setActiveScope('cipher')}
            className={`flex-1 flex items-center justify-center gap-2 py-2 px-3 rounded-xl text-xs font-semibold transition cursor-pointer ${
              activeScope === 'cipher'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
            }`}
          >
            <Building className="w-3.5 h-3.5 shrink-0" />
            <span>1. Расчет по шифру</span>
            {licenseStatus.cipher ? (
              <span className="w-2 h-2 rounded-full bg-emerald-400" title="Активно" />
            ) : (
              <span className="w-2 h-2 rounded-full bg-amber-400" title="Демо" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveScope('basement')}
            className={`flex-1 flex items-center justify-center gap-2 py-2 px-3 rounded-xl text-xs font-semibold transition cursor-pointer ${
              activeScope === 'basement'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
            }`}
          >
            <Layers className="w-3.5 h-3.5 shrink-0" />
            <span>2. Расчет подвала</span>
            {licenseStatus.basement ? (
              <span className="w-2 h-2 rounded-full bg-emerald-400" title="Активно" />
            ) : (
              <span className="w-2 h-2 rounded-full bg-rose-400" title="Закрыто" />
            )}
          </button>
        </div>

        {/* Контент модалки со скроллом при необходимости */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Плашка текущего статуса */}
          <div
            className={`flex items-start gap-3 p-3.5 rounded-xl border text-xs ${
              isMaster
                ? 'bg-amber-950/50 border-amber-400/50 text-amber-100'
                : isCurrentActive
                ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-200'
                : activeScope === 'basement'
                ? 'bg-rose-950/40 border-rose-500/30 text-rose-200'
                : 'bg-amber-950/40 border-amber-500/30 text-amber-200'
            }`}
          >
            {isMaster ? (
              <Crown className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
            ) : isCurrentActive ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <Lock className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            )}
            <div className="space-y-1">
              <div className="font-bold text-sm">
                {isMaster
                  ? 'Мастер-лицензия активна (без ограничений)'
                  : isCurrentActive
                  ? `Лицензия активна: ${currentScopeInfo.title}`
                  : activeScope === 'basement'
                  ? `Раздел подвала заблокирован`
                  : `Режим примера (демо)`}
              </div>
              <p className="text-[11px] opacity-90 leading-relaxed">
                {isMaster
                  ? 'Открыты оба раздела (Шифр и Подвал), послойный состав конструкций, экспорт Word и Excel без паролей и без фиксации после расчёта.'
                  : isCurrentActive
                  ? 'Лицензия активна. При повторном вводе ключа ранее зафиксированный шифр/расчёт восстанавливается автоматически.'
                  : currentScopeInfo.description}
              </p>
            </div>
          </div>

          {/* Статус доступа к отчёту Word (.docx) */}
          <div
            className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border text-[11px] ${
              isMaster
                ? 'bg-amber-950/40 border-amber-500/40 text-amber-100'
                : licenseStatus.cipher && licenseStatus.basement
                ? 'bg-indigo-950/50 border-indigo-500/40 text-indigo-200'
                : 'bg-slate-950/70 border-slate-800 text-slate-400'
            }`}
          >
            <span className="flex items-center gap-2">
              {isMaster || (licenseStatus.cipher && licenseStatus.basement) ? (
                <Unlock className={`w-3.5 h-3.5 shrink-0 ${isMaster ? 'text-amber-300' : 'text-indigo-400'}`} />
              ) : (
                <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              )}
              <span>
                {isMaster ? (
                  <>
                    Экспорт <b>Word (.docx)</b>, <b>Excel (.xlsx)</b> и <b>слои</b>:
                  </>
                ) : (
                  <>
                    Экспорт пояснительной записки <b>Word (.docx)</b>:
                  </>
                )}
              </span>
            </span>
            <span
              className={`font-semibold shrink-0 ${
                isMaster
                  ? 'text-amber-200'
                  : licenseStatus.cipher && licenseStatus.basement
                  ? 'text-emerald-300'
                  : 'text-amber-300'
              }`}
            >
              {isMaster
                ? 'ОТКРЫТО (мастер)'
                : licenseStatus.cipher && licenseStatus.basement
                ? 'ОТКРЫТ (оба ключа)'
                : 'Нужны оба ключа'}
            </span>
          </div>

          {/* Список возможностей */}
          <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3.5 space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Возможности ключа:
            </div>
            <ul className="space-y-1.5 text-xs text-slate-300">
              {currentScopeInfo.features.map((feat, idx) => (
                <li key={idx} className="flex items-center gap-2">
                  <span className="text-blue-400 font-bold shrink-0">•</span>
                  <span>{feat}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Форма ввода ключа */}
          <form onSubmit={handleActivate} className="space-y-3 pt-1">
            <div className="space-y-1.5">
              <label
                htmlFor="license-key-field"
                className="block text-xs font-medium text-slate-300"
              >
                Ключ активации ({currentScopeInfo.title})
              </label>
              <div className="relative">
                <input
                  ref={inputRef}
                  id="license-key-field"
                  data-testid="license-key-input"
                  type={showKey ? 'text' : 'password'}
                  value={keyInput}
                  onChange={(e) => {
                    setKeyInput(e.target.value.toUpperCase());
                    if (errorMessage) setErrorMessage(null);
                  }}
                  autoComplete="off"
                  placeholder={
                    activeScope === 'cipher'
                      ? 'Например: CIPHER-DEMO-2026-X1'
                      : 'Например: BASEMENT-DEMO-2026-B1'
                  }
                  disabled={isSubmitting}
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 pr-10 text-sm font-mono text-white placeholder-slate-600 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((prev) => !prev)}
                  aria-label={showKey ? 'Скрыть ключ' : 'Показать ключ'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-slate-200 transition cursor-pointer"
                >
                  {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Ошибки и успешные сообщения */}
            {errorMessage && (
              <div
                data-testid="license-error-banner"
                className="flex items-start gap-2.5 rounded-xl bg-rose-950/60 border border-rose-700/60 px-3.5 py-2.5 text-xs text-rose-200"
                role="alert"
              >
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
            )}

            {successMessage && (
              <div
                data-testid="license-success-banner"
                className="flex items-start gap-2.5 rounded-xl bg-emerald-950/60 border border-emerald-700/60 px-3.5 py-2.5 text-xs text-emerald-200"
                role="alert"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>{successMessage}</span>
              </div>
            )}

            {/* Кнопки формы */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800">
              {isCurrentActive ? (
                <button
                  type="button"
                  onClick={handleResetCurrent}
                  disabled={isSubmitting}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-slate-800 hover:bg-rose-900/40 text-slate-300 hover:text-rose-200 border border-slate-700 hover:border-rose-700/50 transition cursor-pointer disabled:opacity-50"
                  title="Выйти из текущего ключа (при повторном вводе прежний шифр восстановится)"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{isMaster ? 'Выйти из мастер-ключа' : 'Выйти из ключа'}</span>
                </button>
              ) : (
                <div className="text-[11px] text-slate-500">
                  Ключ сохраняется в памяти браузера
                </div>
              )}

              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={isSubmitting}
                  className="px-4 py-2 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition cursor-pointer disabled:opacity-50"
                >
                  Закрыть
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || !keyInput.trim()}
                  data-testid="license-submit-btn"
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 shadow-md shadow-blue-950/50 transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>{isSubmitting ? 'Проверка...' : 'Активировать'}</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
