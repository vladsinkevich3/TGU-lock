/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Настройки уведомлений администратора (Email, Telegram-бот, Webhook, браузерные push и звук)
 * для мгновенного оповещения при подаче запроса на изменение пользователем.
 */

import React, { useEffect, useState } from 'react';
import {
  Bell,
  BellRing,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Mail,
  Send,
  Volume2,
  Webhook,
  AlertTriangle,
  Save,
  Cloud,
} from 'lucide-react';
import {
  AdminNotificationSettings,
  DEFAULT_ADMIN_NOTIFICATION_SETTINGS,
  fetchAdminNotificationSettingsFromCloud,
  getLocalNotificationSettings,
  saveAdminNotificationSettings,
  sendTestAdminNotification,
} from '../licensing';

interface AdminNotificationSettingsCardProps {
  isCloudAdmin: boolean;
  onNotify?: (msg: string) => void;
}

export const AdminNotificationSettingsCard: React.FC<AdminNotificationSettingsCardProps> = ({
  isCloudAdmin,
  onNotify,
}) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [settings, setSettings] = useState<AdminNotificationSettings>(() =>
    getLocalNotificationSettings()
  );
  const [isSaving, setIsSaving] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [testDetails, setTestDetails] = useState<string[] | null>(null);
  const [pushPerm, setPushPerm] = useState<string>(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported'
  );

  useEffect(() => {
    if (!isCloudAdmin) return;
    let active = true;
    void fetchAdminNotificationSettingsFromCloud().then((cloud) => {
      if (active && cloud) {
        setSettings(cloud);
      }
    });
    return () => {
      active = false;
    };
  }, [isCloudAdmin]);

  const handleRequestBrowserPush = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setPushPerm('unsupported');
      return;
    }
    try {
      const res = await Notification.requestPermission();
      setPushPerm(res);
      if (res === 'granted') {
        setSettings((prev) => ({ ...prev, browserPushEnabled: true }));
        onNotify?.('Браузерные уведомления о новых заявках включены.');
      }
    } catch {
      // ignore
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setStatusMsg(null);
    try {
      const res = await saveAdminNotificationSettings(settings);
      setSettings(res.settings);
      setStatusMsg({
        ok: true,
        text: res.cloudSynced
          ? 'Настройки уведомлений сохранены локально и в защищённых правилах Firebase.'
          : res.cloudError || 'Настройки сохранены локально.',
      });
      onNotify?.('Настройки уведомлений администратора сохранены.');
    } catch (err) {
      setStatusMsg({
        ok: false,
        text: err instanceof Error ? err.message : 'Ошибка сохранения настроек.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleTest = async () => {
    setIsTesting(true);
    setTestDetails(null);
    setStatusMsg(null);
    try {
      const res = await sendTestAdminNotification(settings);
      setTestDetails(res.details);
      onNotify?.(
        res.ok
          ? 'Тестовое уведомление отправлено! Проверьте выбранные каналы.'
          : 'Не удалось отправить тест — проверьте параметры каналов.'
      );
    } finally {
      setIsTesting(false);
    }
  };

  const activeChannelsCount = [
    settings.emailNotifyEnabled && settings.adminEmail,
    settings.telegramBotToken && settings.telegramChatId,
    settings.webhookNotifyEnabled && settings.webhookUrl,
    settings.browserPushEnabled && pushPerm === 'granted',
    settings.soundEnabled,
  ].filter(Boolean).length;

  return (
    <div
      data-testid="admin-notification-settings-card"
      className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden"
    >
      <button
        type="button"
        onClick={() => setIsExpanded((v) => !v)}
        data-testid="admin-notification-settings-toggle"
        className="w-full px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-800/40 transition cursor-pointer text-left"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-sky-600/20 border border-sky-500/40 flex items-center justify-center text-sky-400 shrink-0">
            <BellRing className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs sm:text-sm font-bold text-white">
                Уведомления админу о запросах (Email · Telegram · Push · Webhook)
              </span>
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30">
                Активных каналов: {activeChannelsCount}
              </span>
              {isCloudAdmin && (
                <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  <Cloud className="w-3 h-3" />
                  <span>Firebase</span>
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-400 truncate">
              Почта: {settings.emailNotifyEnabled ? settings.adminEmail : 'откл.'} · ТГ-бот:{' '}
              {settings.telegramBotToken && settings.telegramChatId ? 'настроен' : 'не задан'} · Звук:{' '}
              {settings.soundEnabled ? 'вкл.' : 'откл.'}
            </p>
          </div>
        </div>
        <span className="text-xs text-slate-400 flex items-center gap-1 shrink-0">
          <span>{isExpanded ? 'Свернуть' : 'Настроить'}</span>
          {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </span>
      </button>

      {isExpanded && (
        <form onSubmit={handleSave} className="px-4 pb-4 pt-3 border-t border-slate-800 space-y-4 text-xs">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
            {/* Email (работает даже когда админ офлайн) */}
            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="font-bold text-white flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.emailNotifyEnabled}
                    onChange={(e) =>
                      setSettings((prev) => ({ ...prev, emailNotifyEnabled: e.target.checked }))
                    }
                  />
                  <Mail className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Уведомление на Email (работает офлайн)</span>
                </label>
              </div>
              <input
                type="email"
                value={settings.adminEmail}
                onChange={(e) =>
                  setSettings((prev) => ({ ...prev, adminEmail: e.target.value }))
                }
                placeholder={DEFAULT_ADMIN_NOTIFICATION_SETTINGS.adminEmail}
                data-testid="admin-notif-email-input"
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white placeholder:text-slate-500 outline-none focus:border-emerald-500"
              />
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Отправляется напрямую при подаче заявки через FormSubmit. Нажмите «Отправить тест» один раз и подтвердите активацию письма в вашем почтовом ящике.
              </p>
            </div>

            {/* Telegram Bot */}
            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 space-y-2.5">
              <div className="font-bold text-white flex items-center gap-1.5">
                <Send className="w-3.5 h-3.5 text-sky-400" />
                <span>Telegram-бот (секретно, только в профиле админа)</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="password"
                  value={settings.telegramBotToken}
                  onChange={(e) =>
                    setSettings((prev) => ({ ...prev, telegramBotToken: e.target.value }))
                  }
                  placeholder="Bot Token (123456:ABC...)"
                  data-testid="admin-notif-tg-token-input"
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white font-mono placeholder:text-slate-500 outline-none focus:border-sky-500"
                />
                <input
                  type="text"
                  value={settings.telegramChatId}
                  onChange={(e) =>
                    setSettings((prev) => ({ ...prev, telegramChatId: e.target.value }))
                  }
                  placeholder="Chat ID (например: 512345678)"
                  data-testid="admin-notif-tg-chatid-input"
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white font-mono placeholder:text-slate-500 outline-none focus:border-sky-500"
                />
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Хранится строго в закрытой коллекции <span className="font-mono">/admin_settings</span> (студенты токен не видят). Мгновенно пересылает новые заявки в ваш Telegram при открытой сессии админа.
              </p>
            </div>

            {/* Webhook */}
            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 space-y-2">
              <label className="font-bold text-white flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.webhookNotifyEnabled}
                  onChange={(e) =>
                    setSettings((prev) => ({ ...prev, webhookNotifyEnabled: e.target.checked }))
                  }
                />
                <Webhook className="w-3.5 h-3.5 text-indigo-400" />
                <span>HTTPS Webhook (Make / Zapier / Apps Script / Telegram-релей)</span>
              </label>
              <input
                type="url"
                value={settings.webhookUrl}
                onChange={(e) =>
                  setSettings((prev) => ({ ...prev, webhookUrl: e.target.value }))
                }
                placeholder="https://hook.eu2.make.com/..."
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white font-mono placeholder:text-slate-500 outline-none focus:border-indigo-500"
              />
              <p className="text-[11px] text-slate-400">
                Позволяет получать мгновенный push в Telegram/Discord/Slack даже когда админ-панель закрыта.
              </p>
            </div>

            {/* Push & Sound */}
            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 space-y-2.5">
              <div className="font-bold text-white flex items-center gap-1.5">
                <Bell className="w-3.5 h-3.5 text-amber-400" />
                <span>Уведомления в браузере и звук</span>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.soundEnabled}
                    onChange={(e) =>
                      setSettings((prev) => ({ ...prev, soundEnabled: e.target.checked }))
                    }
                  />
                  <Volume2 className="w-3.5 h-3.5 text-amber-400" />
                  <span>Звуковой сигнал</span>
                </label>

                <label className="inline-flex items-center gap-2 text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.browserPushEnabled}
                    onChange={(e) =>
                      setSettings((prev) => ({ ...prev, browserPushEnabled: e.target.checked }))
                    }
                  />
                  <span>Всплывающее окно ОС</span>
                </label>
              </div>
              <div className="flex items-center gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => void handleRequestBrowserPush()}
                  className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-semibold cursor-pointer"
                >
                  {pushPerm === 'granted'
                    ? 'Push-уведомления разрешены'
                    : pushPerm === 'denied'
                    ? 'Заблокировано в браузере'
                    : 'Разрешить Push-уведомления'}
                </button>
              </div>
            </div>
          </div>

          {statusMsg && (
            <div
              className={`rounded-xl px-3 py-2 flex items-center gap-2 border ${
                statusMsg.ok
                  ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-200'
                  : 'bg-rose-950/40 border-rose-500/40 text-rose-200'
              }`}
            >
              {statusMsg.ok ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              )}
              <span>{statusMsg.text}</span>
            </div>
          )}

          {testDetails && (
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 space-y-1 text-[11px] text-slate-200">
              <div className="font-bold text-sky-300">Результат теста каналов:</div>
              {testDetails.map((line, i) => (
                <div key={i}>• {line}</div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              disabled={isTesting}
              onClick={() => void handleTest()}
              data-testid="admin-notif-test-btn"
              className="px-3.5 py-2 rounded-xl bg-sky-600/20 hover:bg-sky-600/35 text-sky-200 border border-sky-500/40 font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <BellRing className="w-3.5 h-3.5" />
              <span>{isTesting ? 'Отправка теста...' : 'Отправить тест'}</span>
            </button>
            <button
              type="submit"
              disabled={isSaving}
              data-testid="admin-notif-save-btn"
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{isSaving ? 'Сохранение...' : 'Сохранить настройки'}</span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
