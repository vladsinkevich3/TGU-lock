/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Модальное окно подачи заявки на изменение доступа, параметров расчёта или сброса фиксации.
 * Пользователь указывает конкретные параметры («Что изменить → Текущее значение → На какое значение»),
 * контакты (Telegram, телефон) и комментарий — всё привязывается к активному ключу и отправляется админу.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Send,
  X,
  CheckCircle2,
  AlertTriangle,
  MessageSquarePlus,
  Phone,
  AtSign,
  User,
  Plus,
  Trash2,
  ArrowRight,
  ExternalLink,
} from 'lucide-react';
import {
  ALL_CALCULATION_KEYS,
  APP_DEFINITIONS,
  AppId,
  CALCULATION_DEFINITIONS,
  CHANGEABLE_FIELD_PRESETS,
  ChangeRequestItem,
  ChangeRequestRecord,
  CalculationKey,
  CURRENT_APP_ID,
  formatChangeRequestSummaryText,
  submitChangeRequest,
} from '../licensing';
import { TGU_FUEL_VARIANTS } from '../data/tguFuels';
import { TGU_BOILERS_CATALOG } from '../data/tguBoilers';
import type { TguCourseworkInput } from '../logic/tguCalculations';
import { normalizeTelegramHandle } from '../logic/creatorSettings';

// CENTRAL_TGU_VARIANTS_V1: выпадающие списки вариантов для заявок ТГУ
const TGU_STATIC_FIELD_VARIANTS: Record<string, string[]> = {
  variantNumber: Array.from({ length: 47 }, (_, i) => `Вариант ${i + 1}`),
  boilerId: [
    'ДЕ-25-14 ГМ',
    'ДЕ-16-14 ГМ',
    'ДЕ-10-14 ГМ',
    'ДЕ-6.5-14 ГМ',
    'ДЕ-4-14 ГМ',
    'ДКВР-20-13',
    'ДКВР-10-13',
    'ДКВР-6.5-13',
    'ДКВР-4-13',
    'КЕ-25-14 С',
    'КЕ-10-14 С',
    'КЕ-6.5-14 С',
    'КЕ-4-14 С',
  ],
  fuelCode: [
    '31 — Природный газ (Саратов — Москва)',
    '32 — Природный газ (Ставрополь — Москва)',
    '33 — Природный газ (Дашава — Киев)',
    '34 — Природный газ (Бухара — Урал)',
    '35 — Газ Средняя Азия — Центр',
    '36 — Мазут топочный М40',
    '37 — Мазут высокосернистый М100',
    '1 — Донецкий АШ',
    '2 — Донецкий Т',
    '3 — Кузнецкий Т',
    '4 — Печорский Д',
    '5 — Подмосковный Б2',
    '6 — Экибастузский СС',
  ],
  loadRatio: ['1.0 (100% номинала)', '0.9 (90% нагрузки)', '0.8 (80% нагрузки)', '0.7 (70% нагрузки)', '0.6 (60% нагрузки)'],
  exitGasTempC: ['130 °C', '135 °C', '140 °C', '145 °C', '150 °C', '155 °C', '160 °C'],
  coldAirTempC: ['15 °C', '20 °C', '25 °C', '30 °C'],
  hotAirTempC: ['180 °C', '200 °C', '220 °C', '240 °C'],
  feedWaterTempC: ['100 °C', '104 °C', '105 °C', '145 °C', '150 °C'],
  steamCapacity: ['4.0 т/ч', '6.5 т/ч', '10.0 т/ч', '16.0 т/ч', '20.0 т/ч', '25.0 т/ч'],
  steamPressure: ['1.3 МПа (13 ата)', '1.4 МПа (14 ата)', '2.4 МПа (24 ата)'],
  feedWaterTemp: ['100 °C', '105 °C', '145 °C', '150 °C'],
  economizerPipeLengthMm: ['1500 мм', '2000 мм', '2500 мм', '3000 мм'],
  economizerPipesPerRow: ['10 шт.', '12 шт.', '14 шт.', '16 шт.', '18 шт.', '20 шт.'],
  economizerPasses: ['2 хода', '4 хода', '6 ходов'],
  unlock: ['Снять фиксацию (разблокировать)'],
  permissions: ['Открыть доступ к расчёту ТГУ'],
};
// END_CENTRAL_TGU_VARIANTS_V1

interface ChangeRequestModalProps {
  isOpen: boolean;
  appId?: AppId;
  activeKeyHash?: string | null;
  activeKeyPreview?: string | null;
  currentTguInput?: TguCourseworkInput;
  adminTelegram?: string;
  onClose: () => void;
  onSubmitted?: (message: string) => void;
}

function getCurrentTguValueForField(
  fieldKey: string,
  inp?: TguCourseworkInput
): string {
  if (!inp) return '';
  switch (fieldKey) {
    case 'fuelCode': {
      const fuel = TGU_FUEL_VARIANTS.find((f) => f.code === inp.fuelCode);
      return fuel ? `${fuel.code} — ${fuel.name}` : inp.fuelCode;
    }
    case 'boilerId': {
      const boiler = TGU_BOILERS_CATALOG.find((b) => b.id === inp.boilerId);
      return boiler ? `${boiler.name} (${boiler.id})` : inp.boilerId;
    }
    case 'loadRatio':
      return String(inp.loadRatio);
    case 'exitGasTempC':
      return `${inp.exitGasTempC} °C`;
    case 'hotAirTempC':
      return `${inp.hotAirTempC} °C`;
    case 'feedWaterTempC':
      return `${inp.feedWaterTempC} °C`;
    case 'economizerPipeLengthMm':
      return `${inp.economizerPipeLengthMm} мм`;
    case 'economizerPipesPerRow':
      return String(inp.economizerPipesPerRow);
    case 'unlock':
      return 'Вариант зафиксирован';
    case 'permissions':
      return 'Текущие права ключа';
    default:
      return '';
  }
}

export const ChangeRequestModal: React.FC<ChangeRequestModalProps> = ({
  isOpen,
  appId = CURRENT_APP_ID,
  activeKeyHash,
  activeKeyPreview,
  currentTguInput,
  adminTelegram,
  onClose,
  onSubmitted,
}) => {
  const appDef = APP_DEFINITIONS[appId];
  const fieldPresets = useMemo(() => CHANGEABLE_FIELD_PRESETS[appId], [appId]);

  const [requesterName, setRequesterName] = useState('');
  const [telegram, setTelegram] = useState('');
  const [phone, setPhone] = useState('');
  const [message, setMessage] = useState('');
  const [showAllCalcs, setShowAllCalcs] = useState(false);
  const [selectedCalcs, setSelectedCalcs] = useState<CalculationKey[]>([...appDef.calculationKeys]);

  // Конструктор списка изменений
  const [changeRows, setChangeRows] = useState<ChangeRequestItem[]>([]);
  const [draftFieldKey, setDraftFieldKey] = useState<string>(fieldPresets[0]?.key || 'custom');
  const [draftCustomLabel, setDraftCustomLabel] = useState('');
  const [draftCurrentValue, setDraftCurrentValue] = useState('');
  const [draftTargetValue, setDraftTargetValue] = useState('');
  const [isCustomTargetMode, setIsCustomTargetMode] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedRecord, setSubmittedRecord] = useState<ChangeRequestRecord | null>(null);

  const initDraftForField = useCallback(
    (key: string) => {
      setDraftFieldKey(key);
      if (appId === 'tgu') {
        setDraftCurrentValue(getCurrentTguValueForField(key, currentTguInput));
      } else {
        setDraftCurrentValue('');
      }
      if (key === 'unlock') {
        setDraftTargetValue('Снять фиксацию (разблокировать)');
      } else {
        setDraftTargetValue('');
      }
      if (key !== 'custom') {
        setDraftCustomLabel('');
      }
    },
    [appId, currentTguInput]
  );

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setSubmittedRecord(null);
    setSelectedCalcs([...APP_DEFINITIONS[appId].calculationKeys]);
    setChangeRows([]);
    const defaultField = CHANGEABLE_FIELD_PRESETS[appId][0]?.key || 'custom';
    initDraftForField(defaultField);
    if (currentTguInput?.studentName && !requesterName) {
      const fullLabel = currentTguInput.groupName
        ? `${currentTguInput.studentName} (${currentTguInput.groupName})`
        : currentTguInput.studentName;
      setRequesterName(fullLabel);
    }
  }, [isOpen, appId, currentTguInput, initDraftForField, requesterName]);

  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, isSubmitting, onClose]);

  if (!isOpen) return null;

  const activePreset =
    fieldPresets.find((p) => p.key === draftFieldKey) ?? fieldPresets[fieldPresets.length - 1];

  const toggleCalc = (key: CalculationKey) => {
    setSelectedCalcs((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const buildPendingRow = (): ChangeRequestItem | null => {
    const targetVal = draftTargetValue.trim();
    if (!targetVal) return null;
    const label =
      draftFieldKey === 'custom'
        ? draftCustomLabel.trim() || 'Параметр'
        : activePreset?.label || draftFieldKey;
    return {
      fieldKey: draftFieldKey || 'custom',
      fieldLabel: label.slice(0, 120),
      currentValue: draftCurrentValue.trim().slice(0, 240),
      targetValue: targetVal.slice(0, 240),
    };
  };

  const handleAddChangeRow = () => {
    setErrorMsg(null);
    const nextRow = buildPendingRow();
    if (!nextRow) {
      setErrorMsg('Укажите, на какое значение нужно изменить выбранный параметр.');
      return;
    }
    if (changeRows.length >= 10) {
      setErrorMsg('Максимум 10 изменений в одном запросе.');
      return;
    }
    setChangeRows((prev) => [...prev, nextRow]);
    setDraftTargetValue('');
    setDraftCustomLabel('');
  };

  const handleRemoveRow = (index: number) => {
    setChangeRows((prev) => prev.filter((_, idx) => idx !== index));
  };

  const visibleCalculations = showAllCalcs
    ? ALL_CALCULATION_KEYS
    : appDef.calculationKeys;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setErrorMsg(null);

    const pendingRow = buildPendingRow();
    const combinedChanges = pendingRow
      ? [...changeRows, pendingRow].slice(0, 10)
      : changeRows;

    if (combinedChanges.length === 0 && message.trim().length < 5) {
      setErrorMsg(
        'Укажите, что нужно изменить: заполните поле «На какое значение» или напишите комментарий (минимум 5 символов).'
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const created = await submitChangeRequest({
        appId,
        requesterName,
        telegram,
        phone,
        keyHash: activeKeyHash,
        keyPreview: activeKeyPreview,
        message,
        requestedCalculations: selectedCalcs,
        requestedChanges: combinedChanges,
      });
      setSubmittedRecord(created);
      setMessage('');
      setChangeRows([]);
      setDraftTargetValue('');
      onSubmitted?.('Заявка на изменение отправлена администратору.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Не удалось отправить заявку.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const safeAdminTgHandle = normalizeTelegramHandle(adminTelegram || '@w_e_r_t_y_1');
  const telegramShareUrl =
    submittedRecord && safeAdminTgHandle
      ? `https://t.me/${encodeURIComponent(
          safeAdminTgHandle.slice(1)
        )}?text=${encodeURIComponent(formatChangeRequestSummaryText(submittedRecord))}`
      : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-sm print:hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="change-request-title"
      data-testid="change-request-modal"
    >
      <div
        className="fixed inset-0"
        onClick={() => {
          if (!isSubmitting) onClose();
        }}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-2xl bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 bg-slate-900/95">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-sky-600/20 border border-sky-500/40 flex items-center justify-center text-sky-400 shrink-0">
              <MessageSquarePlus className="w-5 h-5" />
            </div>
            <div>
              <h2
                id="change-request-title"
                className="text-sm sm:text-base font-bold text-white leading-tight"
              >
                Запрос на изменение у администратора
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Приложение: <span className="text-sky-300 font-semibold">{appDef.label}</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Закрыть окно заявки"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          {submittedRecord ? (
            <div className="bg-emerald-950/50 border border-emerald-500/40 rounded-xl p-4 space-y-3 text-emerald-100">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="font-bold text-sm">
                    Запрос отправлен администратору!
                  </div>
                  <p className="text-emerald-200/85 leading-relaxed">
                    Уведомление направлено администратору, а ваша лицензия в реестре подсвечена с точным списком правок. Как только администратор применит изменения, они автоматически подтянутся в вашем приложении.
                  </p>

                  {submittedRecord.requestedChanges && submittedRecord.requestedChanges.length > 0 && (
                    <div className="bg-slate-950/70 border border-emerald-500/25 rounded-lg p-2.5 space-y-1">
                      <div className="text-[11px] font-semibold text-emerald-300">
                        Указанные изменения:
                      </div>
                      {submittedRecord.requestedChanges.map((item, idx) => (
                        <div
                          key={`${item.fieldKey}_${idx}`}
                          className="text-[11px] text-slate-200 flex flex-wrap items-center gap-1.5"
                        >
                          <span className="font-semibold text-white">{item.fieldLabel}:</span>
                          {item.currentValue && (
                            <>
                              <span className="text-slate-400">{item.currentValue}</span>
                              <ArrowRight className="w-3 h-3 text-emerald-400" />
                            </>
                          )}
                          <span className="text-emerald-300 font-semibold">{item.targetValue}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="text-[11px] font-mono text-emerald-300/80 pt-0.5">
                    ID заявки: {submittedRecord.id}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-emerald-500/20">
                {telegramShareUrl ? (
                  <a
                    href={telegramShareUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600/25 hover:bg-sky-600/40 text-sky-200 border border-sky-500/40 font-semibold transition"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Написать в Telegram админу ({safeAdminTgHandle})</span>
                  </a>
                ) : (
                  <span />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSubmittedRecord(null)}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-medium cursor-pointer"
                  >
                    Отправить ещё
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold cursor-pointer"
                  >
                    Готово
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-1 space-y-1.5">
                  <label className="text-slate-300 font-medium flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5 text-slate-400" />
                    <span>Имя / ФИО и группа *</span>
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={requesterName}
                    onChange={(e) => setRequesterName(e.target.value)}
                    placeholder="Иванов И. И., 11004224"
                    data-testid="change-request-name"
                    className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white placeholder-slate-600 outline-none focus:border-sky-500"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-slate-300 font-medium flex items-center gap-1.5">
                    <AtSign className="w-3.5 h-3.5 text-sky-400" />
                    <span>Telegram (для ответа)</span>
                  </label>
                  <input
                    type="text"
                    maxLength={65}
                    value={telegram}
                    onChange={(e) => setTelegram(e.target.value)}
                    placeholder="@username"
                    data-testid="change-request-telegram"
                    className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white placeholder-slate-600 outline-none focus:border-sky-500"
                  />
                </div>

                <div className="space-y-1.5">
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
                    data-testid="change-request-phone"
                    className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white placeholder-slate-600 outline-none focus:border-sky-500"
                  />
                </div>
              </div>

              {/* Конструктор: что изменить -> на какое значение */}
              <div className="bg-slate-950/75 border border-sky-500/30 rounded-xl p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-sky-200">
                      Укажите, что нужно изменить и на какое значение
                    </div>
                    <p className="text-[11px] text-slate-400">
                      Администратор увидит этот список прямо на карточке вашего ключа и сможет применить изменения.
                    </p>
                  </div>
                  {changeRows.length > 0 && (
                    <span className="text-[11px] font-mono text-sky-300 bg-sky-950/60 border border-sky-500/30 px-2 py-0.5 rounded">
                      Позиций: {changeRows.length}
                    </span>
                  )}
                </div>

                {changeRows.length > 0 && (
                  <div className="space-y-1.5" data-testid="change-request-items-list">
                    {changeRows.map((item, idx) => (
                      <div
                        key={`${item.fieldKey}_${idx}`}
                        className="flex items-center justify-between gap-2 bg-slate-900 border border-slate-800 rounded-lg px-3 py-2"
                      >
                        <div className="min-w-0 flex-1 flex flex-wrap items-center gap-1.5 text-xs">
                          <span className="font-semibold text-white">{item.fieldLabel}:</span>
                          {item.currentValue && (
                            <>
                              <span className="text-slate-400 line-through">{item.currentValue}</span>
                              <ArrowRight className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                            </>
                          )}
                          <span className="text-emerald-300 font-semibold">{item.targetValue}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveRow(idx)}
                          className="p-1 rounded text-slate-400 hover:text-rose-300 hover:bg-slate-800 cursor-pointer"
                          title="Удалить позицию"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                  <div className="sm:col-span-4 space-y-1">
                    <label className="text-[11px] text-slate-400 block">
                      Параметр / что изменить
                    </label>
                    <select
                      value={draftFieldKey}
                      onChange={(e) => initDraftForField(e.target.value)}
                      data-testid="change-request-field-select"
                      className="w-full rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-2 text-xs text-white outline-none focus:border-sky-500"
                    >
                      {fieldPresets.map((preset) => (
                        <option key={preset.key} value={preset.key}>
                          {preset.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {draftFieldKey === 'custom' && (
                    <div className="sm:col-span-4 space-y-1">
                      <label className="text-[11px] text-slate-400 block">
                        Название параметра
                      </label>
                      <input
                        type="text"
                        maxLength={120}
                        value={draftCustomLabel}
                        onChange={(e) => setDraftCustomLabel(e.target.value)}
                        placeholder="Например: Вариант / температура"
                        className="w-full rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-2 text-xs text-white placeholder-slate-600 outline-none focus:border-sky-500"
                      />
                    </div>
                  )}

                  <div className={`${draftFieldKey === 'custom' ? 'sm:col-span-4' : 'sm:col-span-3'} space-y-1`}>
                    <label className="text-[11px] text-slate-400 block">
                      Текущее значение
                    </label>
                    <input
                      type="text"
                      maxLength={240}
                      value={draftCurrentValue}
                      onChange={(e) => setDraftCurrentValue(e.target.value)}
                      placeholder="Было (если известно)"
                      data-testid="change-request-current-value"
                      className="w-full rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-2 text-xs text-slate-200 placeholder-slate-600 outline-none focus:border-sky-500"
                    />
                  </div>

                  <div className={`${draftFieldKey === 'custom' ? 'sm:col-span-9' : 'sm:col-span-5'} space-y-1`}>
                    <label className="text-[11px] text-slate-400 block">
                      На какое значение изменить *
                    </label>
                    {appId === 'tgu' && draftFieldKey === 'fuelCode' ? (
                      <select
                        value={draftTargetValue}
                        onChange={(e) => setDraftTargetValue(e.target.value)}
                        data-testid="change-request-target-value"
                        className="w-full rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-2 text-xs text-white outline-none focus:border-sky-500"
                      >
                        <option value="">Выберите нужное топливо...</option>
                        {TGU_FUEL_VARIANTS.map((f) => (
                          <option key={f.code} value={`${f.code} — ${f.name}`}>
                            {f.code} — {f.name}
                          </option>
                        ))}
                      </select>
                    ) : appId === 'tgu' && draftFieldKey === 'boilerId' ? (
                      <select
                        value={draftTargetValue}
                        onChange={(e) => setDraftTargetValue(e.target.value)}
                        data-testid="change-request-target-value"
                        className="w-full rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-2 text-xs text-white outline-none focus:border-sky-500"
                      >
                        <option value="">Выберите котлоагрегат...</option>
                        {TGU_BOILERS_CATALOG.map((b) => (
                          <option key={b.id} value={`${b.id} (${b.name})`}>
                            {b.name} ({b.nominalCapacity} {b.capacityUnit})
                          </option>
                        ))}
                      </select>
                    ) : appId === 'tgu' && draftFieldKey === 'economizerPipeLengthMm' ? (
                      <select
                        value={draftTargetValue}
                        onChange={(e) => setDraftTargetValue(e.target.value)}
                        data-testid="change-request-target-value"
                        className="w-full rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-2 text-xs text-white outline-none focus:border-sky-500"
                      >
                        <option value="">Выберите длину трубы ВТИ...</option>
                        <option value="1500">1500 мм</option>
                        <option value="2000">2000 мм</option>
                        <option value="2500">2500 мм</option>
                        <option value="3000">3000 мм</option>
                      </select>
                    ) : (
                      <input
                        type="text"
                        maxLength={240}
                        value={draftTargetValue}
                        onChange={(e) => setDraftTargetValue(e.target.value)}
                        placeholder={activePreset?.placeholder || 'Желаемое значение'}
                        data-testid="change-request-target-value"
                        className="w-full rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-2 text-xs text-white placeholder-slate-600 outline-none focus:border-sky-500"
                      />
                    )}
                  </div>

                  {draftFieldKey === 'custom' && <div className="hidden sm:block sm:col-span-3" />}
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleAddChangeRow}
                    data-testid="change-request-add-item-btn"
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-sky-600/20 hover:bg-sky-600/35 text-sky-200 border border-sky-500/40 text-[11px] font-semibold cursor-pointer transition"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Добавить ещё изменение в список</span>
                  </button>
                </div>
              </div>

              {/* Затронутые расчёты */}
              <div className="space-y-2 bg-slate-950/60 border border-slate-800 rounded-xl p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-300">
                    Какие расчёты затронуты в запросе:
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowAllCalcs((v) => !v)}
                    className="text-[11px] text-sky-400 hover:underline cursor-pointer"
                  >
                    {showAllCalcs ? 'Только текущее приложение' : 'Показать все 5 расчётов'}
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {visibleCalculations.map((calcKey) => {
                    const def = CALCULATION_DEFINITIONS[calcKey];
                    const checked = selectedCalcs.includes(calcKey);
                    return (
                      <label
                        key={calcKey}
                        className={`flex items-center gap-2 px-2.5 py-2 rounded-lg border cursor-pointer transition ${
                          checked
                            ? 'bg-sky-950/40 border-sky-500/50 text-white'
                            : 'bg-slate-900/60 border-slate-800 text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleCalc(calcKey)}
                        />
                        <span className="font-medium text-[11px]">{def.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-slate-300 font-medium block">
                  Дополнительный комментарий {changeRows.length === 0 && !draftTargetValue.trim() ? '*' : '(необязательно)'}
                </label>
                <textarea
                  maxLength={1000}
                  rows={2}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Уточните причину изменения или дополнительные пожелания..."
                  data-testid="change-request-message"
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2 text-xs text-white placeholder-slate-600 outline-none focus:border-sky-500 resize-y"
                />
              </div>

              {activeKeyPreview && (
                <div className="text-[11px] text-slate-400 bg-slate-950/50 border border-slate-800 rounded-lg px-3 py-2 flex items-center justify-between">
                  <span>Активный ключ в этом приложении:</span>
                  <span className="font-mono text-slate-200">{activeKeyPreview}</span>
                </div>
              )}

              {errorMsg && (
                <div
                  className="flex items-start gap-2 rounded-xl bg-rose-950/60 border border-rose-700/60 px-3 py-2 text-rose-200"
                  role="alert"
                >
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={isSubmitting}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-medium cursor-pointer"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  data-testid="change-request-submit"
                  className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{isSubmitting ? 'Отправка...' : 'Отправить запрос админу'}</span>
                </button>
              </div>
            </>
          )}
        </form>
      </div>
    </div>
  );
};
