/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Блок управления контактами создателя / администратора в админ-панели:
 * ФИО, сокращённое имя (подвал), группа, Telegram-ссылка, вуз,
 * сохранённые профили быстрого переключения (основной ↔ другой аккаунт) и живое превью.
 */

import React, { useEffect, useState } from 'react';
import {
  UserCog,
  Save,
  RotateCcw,
  BookmarkPlus,
  Trash2,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  AlertTriangle,
  Cloud,
  HardDrive,
  ExternalLink,
  Wand2,
} from 'lucide-react';
import {
  CreatorContactInfo,
  CreatorContactPreset,
  DEFAULT_CREATOR_CONTACT,
  buildShortName,
  deleteCreatorContactPreset,
  getCreatorContactPresets,
  getLocalCreatorContact,
  getSafeTelegramUrl,
  normalizeTelegramHandle,
  saveCreatorContactPreset,
  saveCreatorContactWithSync,
  subscribeCreatorContactChanges,
  validateCreatorContactInput,
} from '../logic/creatorSettings';

interface AdminCreatorContactCardProps {
  isCloudAdmin: boolean;
  onNotify?: (msg: string) => void;
}

export const AdminCreatorContactCard: React.FC<AdminCreatorContactCardProps> = ({
  isCloudAdmin,
  onNotify,
}) => {
  const [isExpanded, setIsExpanded] = useState<boolean>(true);
  const [activeContact, setActiveContact] = useState<CreatorContactInfo>(() =>
    getLocalCreatorContact()
  );
  const [form, setForm] = useState<CreatorContactInfo>(() => getLocalCreatorContact());
  const [presets, setPresets] = useState<CreatorContactPreset[]>(() => getCreatorContactPresets());
  const [presetLabel, setPresetLabel] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    return subscribeCreatorContactChanges((next) => {
      setActiveContact(next);
    });
  }, []);

  const previewTg = normalizeTelegramHandle(form.telegram) ?? form.telegram.trim() ?? '@...';
  const previewUrl = getSafeTelegramUrl(form.telegram);
  const previewFullName = form.fullName.trim() || DEFAULT_CREATOR_CONTACT.fullName;
  const previewShortName = form.shortName.trim() || buildShortName(previewFullName);
  const previewGroup = form.groupName.trim();
  const previewUniversity = form.university.trim() || DEFAULT_CREATOR_CONTACT.university;

  const isDirty =
    form.fullName.trim() !== activeContact.fullName ||
    form.shortName.trim() !== activeContact.shortName ||
    form.groupName.trim() !== activeContact.groupName ||
    (normalizeTelegramHandle(form.telegram) ?? form.telegram.trim()) !== activeContact.telegram ||
    form.university.trim() !== activeContact.university;

  const applyAndSave = async (next: CreatorContactInfo, toastPrefix?: string) => {
    const err = validateCreatorContactInput(next);
    if (err) {
      setErrorMsg(err);
      setStatusMsg(null);
      return;
    }

    setIsSaving(true);
    setErrorMsg(null);
    setStatusMsg(null);

    try {
      const normalized: CreatorContactInfo = {
        fullName: next.fullName.trim(),
        shortName: next.shortName.trim() || buildShortName(next.fullName),
        groupName: next.groupName.trim(),
        telegram: normalizeTelegramHandle(next.telegram) ?? DEFAULT_CREATOR_CONTACT.telegram,
        university: next.university.trim(),
      };
      const res = await saveCreatorContactWithSync(normalized);
      setActiveContact(res.contact);
      setForm(res.contact);

      if (res.cloudSynced) {
        const msg = `${toastPrefix ?? 'Контакты обновлены'} и синхронизированы в Firebase (${res.contact.shortName}, ${res.contact.telegram}).`;
        setStatusMsg(msg);
        onNotify?.(msg);
      } else if (res.cloudError) {
        setErrorMsg(res.cloudError);
        onNotify?.(res.cloudError);
      } else {
        const msg = `${toastPrefix ?? 'Контакты сохранены'} локально (${res.contact.shortName}, ${res.contact.telegram}). Для всех пользователей войдите через Google.`;
        setStatusMsg(msg);
        onNotify?.(msg);
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void applyAndSave(form);
  };

  const handleSavePreset = () => {
    const err = validateCreatorContactInput(form);
    if (err) {
      setErrorMsg(err);
      return;
    }
    const nextPresets = saveCreatorContactPreset(form, presetLabel);
    setPresets(nextPresets);
    setPresetLabel('');
    setErrorMsg(null);
    const msg = `Профиль «${form.shortName.trim() || buildShortName(form.fullName)}» добавлен для быстрого переключения.`;
    setStatusMsg(msg);
    onNotify?.(msg);
  };

  const handleDeletePreset = (id: string) => {
    const nextPresets = deleteCreatorContactPreset(id);
    setPresets(nextPresets);
  };

  const handleResetDefault = () => {
    setForm({ ...DEFAULT_CREATOR_CONTACT });
    void applyAndSave(DEFAULT_CREATOR_CONTACT, 'Восстановлен основной аккаунт');
  };

  const isDefaultActive =
    activeContact.fullName === DEFAULT_CREATOR_CONTACT.fullName &&
    activeContact.shortName === DEFAULT_CREATOR_CONTACT.shortName &&
    activeContact.groupName === DEFAULT_CREATOR_CONTACT.groupName &&
    activeContact.telegram === DEFAULT_CREATOR_CONTACT.telegram &&
    activeContact.university === DEFAULT_CREATOR_CONTACT.university;

  return (
    <section
      data-testid="admin-creator-contact-card"
      className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-sm"
    >
      {/* Заголовок-аккордеон */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 sm:px-5 py-3.5 bg-slate-900/95 border-b border-slate-800">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-sky-600/20 border border-sky-500/40 flex items-center justify-center text-sky-400 shrink-0">
            <UserCog className="w-4.5 h-4.5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-bold text-white">
                Контакты автора / администратора (подвал и «Вопросы и ответы»)
              </h3>
              <span
                className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded border ${
                  isCloudAdmin
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                    : 'bg-slate-800 text-slate-300 border-slate-700'
                }`}
              >
                {isCloudAdmin ? (
                  <>
                    <Cloud className="w-3 h-3" />
                    <span>Синхронизация Firebase</span>
                  </>
                ) : (
                  <>
                    <HardDrive className="w-3 h-3" />
                    <span>Локально (войдите в Google для всех)</span>
                  </>
                )}
              </span>
            </div>
            <p className="text-xs text-slate-400 truncate mt-0.5">
              Сейчас отображается:{' '}
              <span className="text-sky-300 font-medium">{activeContact.shortName}</span>{' '}
              <span className="font-mono text-slate-300">({activeContact.telegram})</span>
              {activeContact.groupName ? ` · гр. ${activeContact.groupName}` : ''}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsExpanded((v) => !v)}
          data-testid="admin-creator-toggle-btn"
          className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium inline-flex items-center gap-1.5 self-start sm:self-center shrink-0 cursor-pointer transition"
        >
          <span>{isExpanded ? 'Свернуть' : 'Редактировать'}</span>
          {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
      </div>

      {isExpanded && (
        <div className="p-4 sm:p-5 grid grid-cols-1 xl:grid-cols-12 gap-5">
          {/* Левая колонка: форма и быстрое переключение профилей */}
          <form onSubmit={handleSubmit} className="xl:col-span-7 space-y-4">
            {/* Быстрое переключение аккаунтов */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Быстрое переключение аккаунта (1 клик)
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={handleResetDefault}
                  data-testid="admin-creator-preset-default"
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs border transition cursor-pointer disabled:opacity-50 ${
                    isDefaultActive
                      ? 'bg-sky-600/25 border-sky-500/60 text-sky-200 font-semibold'
                      : 'bg-slate-950 hover:bg-slate-800 border-slate-700 text-slate-300'
                  }`}
                >
                  <span>Основной: {DEFAULT_CREATOR_CONTACT.shortName}</span>
                  <span className="font-mono text-[11px] text-sky-400">
                    {DEFAULT_CREATOR_CONTACT.telegram}
                  </span>
                </button>

                {presets.map((preset) => {
                  const isCurrent =
                    activeContact.telegram === preset.telegram &&
                    activeContact.fullName === preset.fullName &&
                    activeContact.shortName === preset.shortName &&
                    activeContact.groupName === preset.groupName;
                  return (
                    <div
                      key={preset.id}
                      className={`inline-flex items-center rounded-lg border text-xs overflow-hidden ${
                        isCurrent
                          ? 'bg-emerald-600/20 border-emerald-500/60 text-emerald-200 font-semibold'
                          : 'bg-slate-950 border-slate-700 text-slate-300'
                      }`}
                    >
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => {
                          const target: CreatorContactInfo = {
                            fullName: preset.fullName,
                            shortName: preset.shortName,
                            groupName: preset.groupName,
                            telegram: preset.telegram,
                            university: preset.university,
                          };
                          setForm(target);
                          void applyAndSave(target, `Переключено на профиль «${preset.label}»`);
                        }}
                        className="px-2.5 py-1.5 hover:bg-slate-800/80 transition cursor-pointer disabled:opacity-50"
                      >
                        {preset.label}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeletePreset(preset.id)}
                        aria-label={`Удалить профиль ${preset.label}`}
                        title="Удалить сохранённый профиль"
                        className="px-1.5 py-1.5 text-slate-400 hover:text-rose-400 hover:bg-rose-950/50 border-l border-slate-800 transition cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Поля редактирования */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2 space-y-1">
                <label className="block text-xs font-medium text-slate-300">
                  Полное ФИО (в инструкции и «Вопросы и ответы»)
                </label>
                <input
                  type="text"
                  data-testid="admin-creator-fullname-input"
                  value={form.fullName}
                  onChange={(e) => {
                    setForm((prev) => ({ ...prev, fullName: e.target.value }));
                    setErrorMsg(null);
                  }}
                  maxLength={140}
                  placeholder="Синькевич Владислав Андреевич"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:border-sky-500"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-medium text-slate-300">
                    Короткое имя (в подвале)
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({ ...prev, shortName: buildShortName(prev.fullName) }))
                    }
                    title="Сформировать инициалы из полного ФИО"
                    className="inline-flex items-center gap-1 text-[10px] text-sky-400 hover:text-sky-300 cursor-pointer"
                  >
                    <Wand2 className="w-3 h-3" />
                    <span>Из ФИО</span>
                  </button>
                </div>
                <input
                  type="text"
                  data-testid="admin-creator-shortname-input"
                  value={form.shortName}
                  onChange={(e) => {
                    setForm((prev) => ({ ...prev, shortName: e.target.value }));
                    setErrorMsg(null);
                  }}
                  maxLength={80}
                  placeholder="Синькевич В. А."
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:border-sky-500"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-300">
                  Telegram (@ник или t.me/...)
                </label>
                <input
                  type="text"
                  data-testid="admin-creator-telegram-input"
                  value={form.telegram}
                  onChange={(e) => {
                    setForm((prev) => ({ ...prev, telegram: e.target.value }));
                    setErrorMsg(null);
                  }}
                  maxLength={120}
                  placeholder="@w_e_r_t_y_1"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs sm:text-sm text-white font-mono placeholder-slate-500 focus:outline-none focus:border-sky-500"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-300">
                  Группа (можно оставить пустой)
                </label>
                <input
                  type="text"
                  data-testid="admin-creator-group-input"
                  value={form.groupName}
                  onChange={(e) => {
                    setForm((prev) => ({ ...prev, groupName: e.target.value }));
                    setErrorMsg(null);
                  }}
                  maxLength={40}
                  placeholder="11004224"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs sm:text-sm text-white font-mono placeholder-slate-500 focus:outline-none focus:border-sky-500"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-300">
                  Учебное заведение
                </label>
                <input
                  type="text"
                  data-testid="admin-creator-university-input"
                  value={form.university}
                  onChange={(e) => {
                    setForm((prev) => ({ ...prev, university: e.target.value }));
                    setErrorMsg(null);
                  }}
                  maxLength={200}
                  placeholder="Белорусский национальный технический университет"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:border-sky-500"
                />
              </div>
            </div>

            {errorMsg && (
              <div className="flex items-start gap-2 rounded-xl bg-rose-950/60 border border-rose-700/60 px-3 py-2 text-xs text-rose-200">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {statusMsg && !errorMsg && (
              <div className="flex items-start gap-2 rounded-xl bg-emerald-950/50 border border-emerald-700/50 px-3 py-2 text-xs text-emerald-200">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>{statusMsg}</span>
              </div>
            )}

            {/* Кнопки действий */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={presetLabel}
                  onChange={(e) => setPresetLabel(e.target.value)}
                  maxLength={60}
                  placeholder="Название профиля (необяз.)"
                  className="w-44 bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-sky-500"
                />
                <button
                  type="button"
                  onClick={handleSavePreset}
                  data-testid="admin-creator-save-preset-btn"
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition shrink-0"
                >
                  <BookmarkPlus className="w-3.5 h-3.5 text-sky-400" />
                  <span>В профили</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isSaving || isDefaultActive}
                  onClick={handleResetDefault}
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition disabled:opacity-40"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Сбросить</span>
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  data-testid="admin-creator-save-btn"
                  className={`px-4 py-2 rounded-xl text-xs font-bold text-white inline-flex items-center gap-1.5 shadow cursor-pointer transition disabled:opacity-50 ${
                    isDirty
                      ? 'bg-sky-600 hover:bg-sky-500 shadow-sky-950/60'
                      : 'bg-emerald-700 hover:bg-emerald-600'
                  }`}
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>
                    {isSaving
                      ? 'Сохранение...'
                      : isCloudAdmin
                      ? 'Сохранить (для всех)'
                      : 'Сохранить контакты'}
                  </span>
                </button>
              </div>
            </div>
          </form>

          {/* Правая колонка: живое превью подвала и карточки FAQ */}
          <div className="xl:col-span-5 space-y-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Предпросмотр в интерфейсе
            </div>

            {/* Превью 1: Карточка FAQ #1 */}
            <div className="space-y-1">
              <div className="text-[10px] text-slate-500">
                Инструкция → Вопросы и ответы (карточка 1):
              </div>
              <div className="bg-gradient-to-r from-blue-950/60 via-slate-950/80 to-indigo-950/60 border border-blue-500/40 rounded-xl p-3.5 space-y-2">
                <div className="flex items-center gap-2">
                  <div className="w-5 h-5 rounded-md bg-blue-600 text-white flex items-center justify-center text-[11px] font-bold shrink-0">
                    1
                  </div>
                  <div className="font-bold text-white text-xs">Кто создал это приложение?</div>
                </div>
                <div className="text-[11px] text-slate-200 pl-7 space-y-1.5 leading-relaxed">
                  <p>
                    Автор и разработчик расчетного комплекса:{' '}
                    <b className="text-sky-300 font-semibold">{previewFullName}</b>
                    {previewGroup ? (
                      <>
                        , студент группы <b className="text-white font-mono">{previewGroup}</b>
                      </>
                    ) : null}{' '}
                    ({previewUniversity}).
                  </p>
                  <p className="flex flex-wrap items-center gap-1.5 text-slate-300">
                    <span>Для связи, вопросов и предложений:</span>
                    <a
                      href={previewUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-sky-600/20 hover:bg-sky-600/30 text-sky-300 border border-sky-500/40 font-mono text-[11px] transition"
                    >
                      <span>Telegram: {previewTg}</span>
                      <ExternalLink className="w-2.5 h-2.5 opacity-70" />
                    </a>
                  </p>
                </div>
              </div>
            </div>

            {/* Превью 2: Строка подвала */}
            <div className="space-y-1">
              <div className="text-[10px] text-slate-500">Нижняя строка сайта (подвал):</div>
              <div className="bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-[11px] text-slate-400 flex flex-wrap items-center gap-1.5">
                <span className="truncate max-w-full">{previewUniversity} (БНТУ)</span>
                <span className="text-slate-700">•</span>
                <a
                  href={previewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-sky-400 hover:text-sky-300 hover:underline font-medium"
                >
                  <span>{previewShortName}</span>
                  <span className="font-mono text-slate-400">(tg: {previewTg})</span>
                </a>
              </div>
            </div>

            <div className="text-[10px] text-slate-500 leading-relaxed">
              Ссылка формируется автоматически и безопасно:{' '}
              <span className="font-mono text-slate-400">{previewUrl}</span>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
