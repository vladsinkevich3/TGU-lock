/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Модальное окно редактирования гранулярных прав на 5 расчётов (enabledCalculations)
 * и контактов владельца (имя, Telegram, телефон, заметка).
 */

import React, { useEffect, useState } from 'react';
import { X, Save, ShieldCheck, AtSign, Phone, User, AlertTriangle } from 'lucide-react';
import {
  ALL_CALCULATION_KEYS,
  CALCULATION_DEFINITIONS,
  CalculationKey,
  EnabledCalculationsMap,
  LicensePresetId,
  ManagedLicenseRecord,
  getPresetCalculations,
  normalizeEnabledCalculations,
  validateLicenseContacts,
} from '../licensing';

interface AdminPermissionsModalProps {
  record: ManagedLicenseRecord | null;
  isCloudAdmin: boolean;
  onClose: () => void;
  onSave: (
    record: ManagedLicenseRecord,
    patch: {
      ownerName: string;
      telegram: string;
      phone: string;
      notes: string;
      enabledCalculations: EnabledCalculationsMap;
    }
  ) => Promise<void>;
}

const QUICK_PRESETS: Array<{ id: Exclude<LicensePresetId, 'custom'>; label: string }> = [
  { id: 'thermophysics', label: 'Теплофизика' },
  { id: 'ecology', label: 'Экология' },
  { id: 'tgu', label: 'ТГУ' },
  { id: 'all', label: 'Всё сразу' },
];

export const AdminPermissionsModal: React.FC<AdminPermissionsModalProps> = ({
  record,
  isCloudAdmin,
  onClose,
  onSave,
}) => {
  const [ownerName, setOwnerName] = useState('');
  const [telegram, setTelegram] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [enabledCalculations, setEnabledCalculations] = useState<EnabledCalculationsMap>(() =>
    getPresetCalculations('tgu')
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!record) return;
    setOwnerName(record.ownerName || '');
    setTelegram(record.telegram || '');
    setPhone(record.phone || '');
    setNotes(record.notes || '');
    setEnabledCalculations(
      normalizeEnabledCalculations(record.enabledCalculations, {
        subject: record.subject,
        scope: record.scope,
        keyCode: record.keyCode,
        pairId: record.pairId,
      })
    );
    setErrorMsg(null);
  }, [record]);

  if (!record) return null;

  const toggleCalc = (key: CalculationKey) => {
    setEnabledCalculations((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const applyPreset = (preset: Exclude<LicensePresetId, 'custom'>) => {
    setEnabledCalculations(getPresetCalculations(preset));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    const cleanName = ownerName.trim();
    if (!cleanName) {
      setErrorMsg('Укажите имя / ФИО владельца.');
      return;
    }
    const check = validateLicenseContacts({ telegram, phone });
    if (!check.ok) {
      setErrorMsg(check.error || 'Проверьте формат Telegram или телефона.');
      return;
    }
    setErrorMsg(null);
    setIsSaving(true);
    try {
      await onSave(record, {
        ownerName: cleanName,
        telegram: check.telegram,
        phone: check.phone,
        notes: notes.trim(),
        enabledCalculations,
      });
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Не удалось сохранить права.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/85 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      data-testid="admin-permissions-modal"
    >
      <div className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span>Права доступа и контакты — {record.ownerName}</span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Ключ: <span className="font-mono text-slate-200">{record.keyCode}</span>.{' '}
              {isCloudAdmin
                ? 'При сохранении обновит права пользователя в реальном времени.'
                : 'Локальный режим браузера.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          {/* Контакты и ФИО */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-slate-300 font-medium flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-slate-400" />
                <span>Имя / ФИО *</span>
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
              />
            </div>
            <div className="space-y-1">
              <label className="text-slate-300 font-medium block">Группа / заметка</label>
              <input
                type="text"
                maxLength={300}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Например: гр. 11004224"
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
              />
            </div>
            <div className="space-y-1">
              <label className="text-slate-300 font-medium flex items-center gap-1.5">
                <AtSign className="w-3.5 h-3.5 text-sky-400" />
                <span>Telegram</span>
              </label>
              <input
                type="text"
                maxLength={65}
                value={telegram}
                onChange={(e) => setTelegram(e.target.value)}
                placeholder="@username или t.me/..."
                data-testid="admin-edit-telegram-input"
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
              />
            </div>
            <div className="space-y-1">
              <label className="text-slate-300 font-medium flex items-center gap-1.5">
                <Phone className="w-3.5 h-3.5 text-emerald-400" />
                <span>Телефон</span>
              </label>
              <input
                type="tel"
                maxLength={32}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+375 29 123-45-67"
                data-testid="admin-edit-phone-input"
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
              />
            </div>
          </div>

          {/* Быстрые пресеты */}
          <div className="space-y-2 bg-slate-950/60 border border-slate-800 rounded-xl p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-slate-200">
                Быстрые пресеты (5 расчётов):
              </span>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => applyPreset(p.id)}
                    className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-indigo-600 text-slate-200 hover:text-white border border-slate-700 text-[11px] font-semibold transition cursor-pointer"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5 pt-1">
              {ALL_CALCULATION_KEYS.map((calcKey) => {
                const def = CALCULATION_DEFINITIONS[calcKey];
                const checked = Boolean(enabledCalculations[calcKey]);
                return (
                  <label
                    key={calcKey}
                    data-testid={`admin-perm-toggle-${calcKey}`}
                    className={`flex items-start gap-2.5 px-3 py-2.5 rounded-xl border cursor-pointer transition ${
                      checked
                        ? 'bg-emerald-950/35 border-emerald-500/50 text-white'
                        : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:border-slate-700'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleCalc(calcKey)}
                      className="mt-0.5"
                    />
                    <div className="min-w-0">
                      <div className="font-semibold text-xs">{def.label}</div>
                      <div className="text-[11px] text-slate-400">{def.description}</div>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          {errorMsg && (
            <div className="flex items-start gap-2 rounded-xl bg-rose-950/60 border border-rose-700/60 px-3 py-2 text-rose-200">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-medium cursor-pointer"
            >
              Отмена
            </button>
            <button
              type="submit"
              disabled={isSaving}
              data-testid="admin-save-permissions-btn"
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{isSaving ? 'Сохранение...' : 'Сохранить права и контакты'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
