/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Модальное окно ввода пароля перед скачиванием книги Excel (.xlsx) или отчета Word (.docx)
 */

import React, { useEffect, useRef, useState } from 'react';
import { Lock, X, Eye, EyeOff, FileSpreadsheet, FileText, AlertCircle, KeyRound } from 'lucide-react';
import { verifyExcelPassword, verifyWordPassword } from '../logic/excelPassword';

export type ExportPasswordTarget = 'excel' | 'word';

interface ExcelPasswordModalProps {
  isOpen: boolean;
  target?: ExportPasswordTarget;
  onClose: () => void;
  onAuthorizedExport: () => Promise<void> | void;
  onOpenLicenseModal?: () => void;
}

const MAX_FAILED_ATTEMPTS = 5;
const COOLDOWN_MS = 10_000;

export const ExcelPasswordModal: React.FC<ExcelPasswordModalProps> = ({
  isOpen,
  target = 'excel',
  onClose,
  onAuthorizedExport,
  onOpenLicenseModal,
}) => {
  const isWord = target === 'word';
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [failedAttemptsByTarget, setFailedAttemptsByTarget] = useState<Record<ExportPasswordTarget, number>>({
    excel: 0,
    word: 0,
  });
  const [lockedUntilByTarget, setLockedUntilByTarget] = useState<Record<ExportPasswordTarget, number>>({
    excel: 0,
    word: 0,
  });
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setPassword('');
    setShowPassword(false);
    setErrorMessage(null);
    setIsSubmitting(false);

    const focusTimer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 30);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, target, onClose, isSubmitting]);

  if (!isOpen) return null;

  const failedAttempts = failedAttemptsByTarget[target];
  const lockedUntil = lockedUntilByTarget[target];
  const labelFormat = isWord ? 'Word (.docx)' : 'Excel (.xlsx)';
  const shortName = isWord ? 'Word' : 'Excel';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const now = Date.now();
    if (lockedUntil > now) {
      const waitSec = Math.ceil((lockedUntil - now) / 1000);
      setErrorMessage(`Слишком много неверных попыток. Повторите через ${waitSec} сек.`);
      return;
    }

    if (!password.trim()) {
      setErrorMessage(`Введите пароль для скачивания отчета ${shortName}.`);
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const isValid = isWord
        ? await verifyWordPassword(password)
        : await verifyExcelPassword(password);
      if (!isValid) {
        const nextFails = failedAttempts + 1;
        if (nextFails >= MAX_FAILED_ATTEMPTS) {
          setFailedAttemptsByTarget((prev) => ({ ...prev, [target]: 0 }));
          setLockedUntilByTarget((prev) => ({ ...prev, [target]: Date.now() + COOLDOWN_MS }));
          setErrorMessage('Слишком много неверных попыток. Повторите через 10 сек.');
        } else {
          setFailedAttemptsByTarget((prev) => ({ ...prev, [target]: nextFails }));
          setErrorMessage(`Неверный пароль. Доступ к скачиванию ${shortName} закрыт.`);
        }
        setPassword('');
        setIsSubmitting(false);
        inputRef.current?.focus();
        return;
      }

      setFailedAttemptsByTarget((prev) => ({ ...prev, [target]: 0 }));
      setLockedUntilByTarget((prev) => ({ ...prev, [target]: 0 }));
      setPassword('');
      onClose();
      await onAuthorizedExport();
    } catch (err) {
      console.error(`Ошибка проверки пароля ${shortName}:`, err);
      setErrorMessage('Не удалось проверить пароль. Попробуйте снова.');
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm print:hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-password-modal-title"
      data-testid={isWord ? 'word-password-modal' : 'excel-password-modal'}
    >
      <div
        className="fixed inset-0"
        onClick={() => {
          if (!isSubmitting) onClose();
        }}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-md bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 bg-slate-900/95">
          <div className="flex items-center gap-2.5">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                isWord
                  ? 'bg-indigo-600/20 border border-indigo-500/40'
                  : 'bg-emerald-600/20 border border-emerald-500/40'
              }`}
            >
              <Lock className={`w-4.5 h-4.5 ${isWord ? 'text-indigo-400' : 'text-emerald-400'}`} />
            </div>
            <div>
              <h2
                id="export-password-modal-title"
                className="text-sm font-bold text-white leading-tight"
              >
                Доступ к экспорту {labelFormat}
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                {isWord
                  ? 'Введите пароль для загрузки пояснительной записки Word'
                  : 'Введите пароль для загрузки расчетной книги Excel'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Закрыть окно ввода пароля"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="export-password-field"
              className="block text-xs font-medium text-slate-300"
            >
              Пароль ({labelFormat})
            </label>
            <div className="relative">
              <input
                ref={inputRef}
                id="export-password-field"
                data-testid={isWord ? 'word-password-input' : 'excel-password-input'}
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
                autoComplete="off"
                placeholder="Введите пароль"
                disabled={isSubmitting}
                className={`w-full rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 pr-10 text-sm text-white placeholder-slate-500 outline-none transition ${
                  isWord
                    ? 'focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20'
                    : 'focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20'
                }`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Скрыть пароль' : 'Показать пароль'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-slate-200 transition cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {errorMessage && (
            <div
              data-testid={isWord ? 'word-password-error' : 'excel-password-error'}
              className="flex items-start gap-2 rounded-xl bg-rose-950/60 border border-rose-700/60 px-3.5 py-2.5 text-xs text-rose-200"
              role="alert"
            >
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          {isWord && (
            <div className="rounded-xl bg-indigo-950/40 border border-indigo-500/30 px-3.5 py-2.5 text-[11px] text-indigo-200/90 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span>
                Отчёт Word можно скачать <b>по паролю</b> (без второго ключа) либо открыть без пароля, активировав оба ключа: <b>Шифр + Подвал</b>.
              </span>
              {onOpenLicenseModal && (
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => {
                    onClose();
                    onOpenLicenseModal();
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600/25 hover:bg-indigo-600/40 border border-indigo-400/40 text-indigo-200 font-semibold shrink-0 self-start sm:self-center cursor-pointer transition disabled:opacity-50"
                >
                  <KeyRound className="w-3 h-3" />
                  <span>Ввести ключи</span>
                </button>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition cursor-pointer disabled:opacity-50"
            >
              Отмена
            </button>
            <button
              type="submit"
              data-testid={isWord ? 'word-password-submit' : 'excel-password-submit'}
              disabled={isSubmitting}
              className={`px-4 py-2 rounded-xl text-xs font-semibold text-white shadow-md transition flex items-center gap-1.5 cursor-pointer disabled:opacity-60 ${
                isWord
                  ? 'bg-indigo-600 hover:bg-indigo-500 shadow-indigo-950/50'
                  : 'bg-emerald-600 hover:bg-emerald-500 shadow-emerald-950/50'
              }`}
            >
              {isWord ? <FileText className="w-3.5 h-3.5" /> : <FileSpreadsheet className="w-3.5 h-3.5" />}
              <span>{isSubmitting ? 'Проверка...' : isWord ? 'Скачать Word' : 'Скачать Excel'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

