/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Модуль уведомлений администратора о новых запросах на изменение:
 * - Email (через FormSubmit AJAX, работает даже когда админ офлайн)
 * - Произвольный Webhook (Make / Zapier / Apps Script / Telegram-релей)
 * - Telegram Bot API (токен хранится строго в admin_settings/notifications, отправляется из активной админ-сессии или при тесте)
 * - Браузерные уведомления (Notification API) + звуковой сигнал (Web Audio API)
 */

import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  isPermissionOrOfflineError,
  isSignedInAdmin,
  OperationType,
} from '../firebase';
import { APP_DEFINITIONS, CALCULATION_DEFINITIONS } from './appConfig';
import type { AdminNotificationSettings, ChangeRequestRecord } from './types';

const ADMIN_SETTINGS_COL = 'admin_settings';
const ADMIN_NOTIF_DOC = 'notifications';
const APP_SETTINGS_COL = 'app_settings';
const PUBLIC_DISPATCH_DOC = 'notification_dispatch';

const LOCAL_NOTIF_SETTINGS_KEY = 'unified_admin_notification_settings_v1';
const LOCAL_NOTIFIED_IDS_KEY = 'unified_notified_request_ids_v1';

export const DEFAULT_ADMIN_NOTIFICATION_SETTINGS: AdminNotificationSettings = {
  emailNotifyEnabled: true,
  adminEmail: 'vladautodesk2024@gmail.com',
  webhookNotifyEnabled: false,
  webhookUrl: '',
  telegramBotToken: '',
  telegramChatId: '',
  browserPushEnabled: true,
  soundEnabled: true,
};

export interface PublicNotificationDispatchConfig {
  emailNotifyEnabled: boolean;
  adminEmail: string;
  webhookNotifyEnabled: boolean;
  webhookUrl: string;
}

function getSafeStorage(): Storage | null {
  try {
    if (
      typeof globalThis !== 'undefined' &&
      'localStorage' in globalThis &&
      globalThis.localStorage
    ) {
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function sanitizeAdminNotificationSettings(
  raw: Partial<AdminNotificationSettings> | null | undefined
): AdminNotificationSettings {
  const src = raw ?? {};
  const adminEmail =
    typeof src.adminEmail === 'string'
      ? src.adminEmail.trim().slice(0, 200)
      : DEFAULT_ADMIN_NOTIFICATION_SETTINGS.adminEmail;
  const rawWebhook = typeof src.webhookUrl === 'string' ? src.webhookUrl.trim().slice(0, 500) : '';
  const webhookUrl = rawWebhook && rawWebhook.startsWith('https://') ? rawWebhook : '';

  return {
    emailNotifyEnabled:
      typeof src.emailNotifyEnabled === 'boolean'
        ? src.emailNotifyEnabled
        : DEFAULT_ADMIN_NOTIFICATION_SETTINGS.emailNotifyEnabled,
    adminEmail: adminEmail || DEFAULT_ADMIN_NOTIFICATION_SETTINGS.adminEmail,
    webhookNotifyEnabled: Boolean(src.webhookNotifyEnabled && webhookUrl),
    webhookUrl,
    telegramBotToken:
      typeof src.telegramBotToken === 'string' ? src.telegramBotToken.trim().slice(0, 200) : '',
    telegramChatId:
      typeof src.telegramChatId === 'string' ? src.telegramChatId.trim().slice(0, 64) : '',
    browserPushEnabled:
      typeof src.browserPushEnabled === 'boolean'
        ? src.browserPushEnabled
        : DEFAULT_ADMIN_NOTIFICATION_SETTINGS.browserPushEnabled,
    soundEnabled:
      typeof src.soundEnabled === 'boolean'
        ? src.soundEnabled
        : DEFAULT_ADMIN_NOTIFICATION_SETTINGS.soundEnabled,
  };
}

export function getLocalNotificationSettings(): AdminNotificationSettings {
  const storage = getSafeStorage();
  if (!storage) return { ...DEFAULT_ADMIN_NOTIFICATION_SETTINGS };
  try {
    const raw = storage.getItem(LOCAL_NOTIF_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_ADMIN_NOTIFICATION_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AdminNotificationSettings>;
    return sanitizeAdminNotificationSettings(parsed);
  } catch {
    return { ...DEFAULT_ADMIN_NOTIFICATION_SETTINGS };
  }
}

export function saveLocalNotificationSettings(
  settings: Partial<AdminNotificationSettings>
): AdminNotificationSettings {
  const clean = sanitizeAdminNotificationSettings(settings);
  const storage = getSafeStorage();
  if (storage) {
    try {
      storage.setItem(LOCAL_NOTIF_SETTINGS_KEY, JSON.stringify(clean));
    } catch {
      // ignore storage quota errors
    }
  }
  return clean;
}

export function hasRequestBeenNotified(requestId: string): boolean {
  if (!requestId) return false;
  const storage = getSafeStorage();
  if (!storage) return false;
  try {
    const raw = storage.getItem(LOCAL_NOTIFIED_IDS_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.includes(requestId);
  } catch {
    return false;
  }
}

export function markRequestNotified(requestId: string): boolean {
  if (!requestId) return false;
  const storage = getSafeStorage();
  if (!storage) return true;
  try {
    const raw = storage.getItem(LOCAL_NOTIFIED_IDS_KEY);
    const list: string[] = raw && Array.isArray(JSON.parse(raw)) ? JSON.parse(raw) : [];
    if (list.includes(requestId)) return false;
    const next = [requestId, ...list].slice(0, 300);
    storage.setItem(LOCAL_NOTIFIED_IDS_KEY, JSON.stringify(next));
    return true;
  } catch {
    return true;
  }
}

export async function fetchPublicNotificationDispatch(): Promise<PublicNotificationDispatchConfig> {
  const local = getLocalNotificationSettings();
  const fallback: PublicNotificationDispatchConfig = {
    emailNotifyEnabled: local.emailNotifyEnabled,
    adminEmail: local.adminEmail,
    webhookNotifyEnabled: local.webhookNotifyEnabled,
    webhookUrl: local.webhookUrl,
  };
  if (!db) return fallback;

  const path = `${APP_SETTINGS_COL}/${PUBLIC_DISPATCH_DOC}`;
  try {
    const snap = await getDoc(doc(db, APP_SETTINGS_COL, PUBLIC_DISPATCH_DOC));
    if (!snap.exists()) return fallback;
    const data = snap.data() as Partial<PublicNotificationDispatchConfig>;
    const webhookUrl =
      typeof data.webhookUrl === 'string' && data.webhookUrl.startsWith('https://')
        ? data.webhookUrl.trim().slice(0, 500)
        : '';
    return {
      emailNotifyEnabled:
        typeof data.emailNotifyEnabled === 'boolean'
          ? data.emailNotifyEnabled
          : fallback.emailNotifyEnabled,
      adminEmail:
        typeof data.adminEmail === 'string' && data.adminEmail.trim()
          ? data.adminEmail.trim().slice(0, 200)
          : fallback.adminEmail,
      webhookNotifyEnabled: Boolean(data.webhookNotifyEnabled && webhookUrl),
      webhookUrl,
    };
  } catch (err) {
    if (!isPermissionOrOfflineError(err)) {
      try {
        handleFirestoreError(err, OperationType.GET, path);
      } catch {
        // non-blocking
      }
    }
    return fallback;
  }
}

export async function fetchAdminNotificationSettingsFromCloud(): Promise<AdminNotificationSettings | null> {
  if (!db || !auth || !isSignedInAdmin(auth.currentUser)) {
    return null;
  }
  const path = `${ADMIN_SETTINGS_COL}/${ADMIN_NOTIF_DOC}`;
  try {
    const snap = await getDoc(doc(db, ADMIN_SETTINGS_COL, ADMIN_NOTIF_DOC));
    if (!snap.exists()) return null;
    const data = snap.data() as Partial<AdminNotificationSettings>;
    return saveLocalNotificationSettings(data);
  } catch (err) {
    if (isPermissionOrOfflineError(err)) return null;
    try {
      handleFirestoreError(err, OperationType.GET, path);
    } catch {
      // non-blocking
    }
    return null;
  }
}

export async function saveAdminNotificationSettings(
  input: AdminNotificationSettings
): Promise<{ settings: AdminNotificationSettings; cloudSynced: boolean; cloudError?: string }> {
  const trimmedWebhook = (input.webhookUrl || '').trim();
  if (trimmedWebhook && !trimmedWebhook.startsWith('https://')) {
    throw new Error('Webhook URL должен начинаться с https://');
  }
  if (input.emailNotifyEnabled && (!input.adminEmail || !input.adminEmail.includes('@'))) {
    throw new Error('Укажите корректный Email для получения уведомлений.');
  }

  const clean = saveLocalNotificationSettings({
    ...input,
    webhookUrl: trimmedWebhook,
  });

  const user = auth?.currentUser ?? null;
  if (!db || !user || !isSignedInAdmin(user)) {
    return { settings: clean, cloudSynced: false };
  }

  const now = serverTimestamp();
  try {
    await Promise.all([
      setDoc(doc(db, ADMIN_SETTINGS_COL, ADMIN_NOTIF_DOC), {
        emailNotifyEnabled: clean.emailNotifyEnabled,
        adminEmail: clean.adminEmail,
        webhookNotifyEnabled: clean.webhookNotifyEnabled,
        webhookUrl: clean.webhookUrl,
        telegramBotToken: clean.telegramBotToken,
        telegramChatId: clean.telegramChatId,
        browserPushEnabled: clean.browserPushEnabled,
        soundEnabled: clean.soundEnabled,
        updatedBy: user.uid,
        updatedAt: now,
      }),
      setDoc(doc(db, APP_SETTINGS_COL, PUBLIC_DISPATCH_DOC), {
        emailNotifyEnabled: clean.emailNotifyEnabled,
        adminEmail: clean.adminEmail,
        webhookNotifyEnabled: clean.webhookNotifyEnabled,
        webhookUrl: clean.webhookUrl,
        updatedBy: user.uid,
        updatedAt: now,
      }),
    ]);
    return { settings: clean, cloudSynced: true };
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.WRITE, `${ADMIN_SETTINGS_COL}/${ADMIN_NOTIF_DOC}`);
    } catch (wrapped) {
      return {
        settings: clean,
        cloudSynced: false,
        cloudError:
          wrapped instanceof Error
            ? 'Сохранено локально. Проверьте правила Firestore и подключение.'
            : 'Сохранено локально.',
      };
    }
    return { settings: clean, cloudSynced: false };
  }
}

export function formatChangeRequestSummaryText(req: ChangeRequestRecord): string {
  const appName = req.appLabel || APP_DEFINITIONS[req.appId].label;
  const lines: string[] = [
    `🔔 Новый запрос на изменение (${appName})`,
    `Пользователь: ${req.requesterName}`,
  ];
  if (req.telegram) lines.push(`Telegram: ${req.telegram}`);
  if (req.phone) lines.push(`Телефон: ${req.phone}`);
  if (req.keyPreview) lines.push(`Ключ: ${req.keyPreview}`);
  if (req.requestedCalculations.length > 0) {
    lines.push(
      `Расчёты: ${req.requestedCalculations
        .map((ck) => CALCULATION_DEFINITIONS[ck]?.shortLabel || ck)
        .join(', ')}`
    );
  }
  if (req.requestedChanges && req.requestedChanges.length > 0) {
    lines.push('Что изменить:');
    for (const item of req.requestedChanges) {
      lines.push(
        `• ${item.fieldLabel}: ${item.currentValue || '—'} → ${item.targetValue}`
      );
    }
  }
  if (req.message) {
    lines.push(`Комментарий: ${req.message}`);
  }
  return lines.join('\n');
}

/**
 * Неблокирующая отправка уведомлений со стороны пользователя при подаче запроса
 * (Email через FormSubmit AJAX и/или Webhook без раскрытия токенов бота).
 */
export async function dispatchPublicChangeRequestNotifications(
  req: ChangeRequestRecord
): Promise<void> {
  try {
    const cfg = await fetchPublicNotificationDispatch();
    const summaryText = formatChangeRequestSummaryText(req);
    const changesStr =
      req.requestedChanges && req.requestedChanges.length > 0
        ? req.requestedChanges
            .map((c) => `${c.fieldLabel}: ${c.currentValue || '—'} → ${c.targetValue}`)
            .join('\n')
        : '—';

    const tasks: Promise<unknown>[] = [];

    if (cfg.emailNotifyEnabled && cfg.adminEmail && cfg.adminEmail.includes('@')) {
      const endpoint = `https://formsubmit.co/ajax/${encodeURIComponent(cfg.adminEmail)}`;
      tasks.push(
        fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            _subject: `[${req.appLabel}] Запрос на изменение от ${req.requesterName}`,
            _template: 'table',
            _captcha: 'false',
            Приложение: req.appLabel,
            Пользователь: req.requesterName,
            Telegram: req.telegram || '—',
            Телефон: req.phone || '—',
            Ключ: req.keyPreview || req.keyHash?.slice(0, 12) || '—',
            Что_изменить: changesStr,
            Комментарий: req.message,
            Полная_сводка: summaryText,
          }),
        }).catch(() => undefined)
      );
    }

    if (cfg.webhookNotifyEnabled && cfg.webhookUrl.startsWith('https://')) {
      tasks.push(
        fetch(cfg.webhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            event: 'change_request_created',
            request: req,
            summary: summaryText,
          }),
        }).catch(() => undefined)
      );
    }

    await Promise.allSettled(tasks);
  } catch {
    // Отправка уведомлений никогда не должна блокировать подачу заявки
  }
}

export async function dispatchAdminTelegramNotification(
  req: ChangeRequestRecord,
  explicitSettings?: AdminNotificationSettings
): Promise<boolean> {
  const settings = explicitSettings ?? getLocalNotificationSettings();
  if (!settings.telegramBotToken || !settings.telegramChatId) return false;
  if (!markRequestNotified(req.id)) return false;

  try {
    const res = await fetch(
      `https://api.telegram.org/bot${encodeURIComponent(settings.telegramBotToken)}/sendMessage`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: settings.telegramChatId,
          text: formatChangeRequestSummaryText(req),
          disable_web_page_preview: true,
        }),
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}

export function playAdminAlertChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playNote = (freq: number, startOffset: number, duration: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(0.14, now + startOffset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.02);
    };

    playNote(587.33, 0, 0.16);
    playNote(880, 0.13, 0.24);
  } catch {
    // Игнорируем блокировку автовоспроизведения браузером
  }
}

export function showBrowserChangeRequestNotification(req: ChangeRequestRecord): void {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;
  try {
    const firstChange = req.requestedChanges?.[0];
    const body = firstChange
      ? `${req.requesterName}: ${firstChange.fieldLabel} (${firstChange.currentValue || '—'} → ${firstChange.targetValue})`
      : `${req.requesterName}: ${req.message.slice(0, 120)}`;
    new Notification(`Новый запрос (${req.appLabel})`, {
      body,
      tag: `change_req_${req.id}`,
    });
  } catch {
    // ignore browser notification limitations
  }
}

export async function sendTestAdminNotification(
  settings: AdminNotificationSettings
): Promise<{ ok: boolean; details: string[] }> {
  const testReq: ChangeRequestRecord = {
    id: `test_${Date.now().toString(36)}`,
    appId: 'tgu',
    appLabel: 'ТГУ',
    requesterName: 'Тестовый студент (гр. 11004224)',
    telegram: '@test_student',
    phone: '+375 29 000-00-00',
    keyPreview: 'UNI-TEST-XXXX',
    message: 'Проверка доставки уведомлений администратору.',
    requestedCalculations: ['tgu_1'],
    requestedChanges: [
      {
        fieldKey: 'fuelCode',
        fieldLabel: 'Вариант топлива (00–46)',
        currentValue: '31 (Газ Саратов — Москва)',
        targetValue: '35 (Газ Уренгой — Помары — Ужгород)',
      },
    ],
    status: 'new',
    createdAt: new Date().toISOString(),
    source: 'local',
  };

  const details: string[] = [];
  let anySuccess = false;

  if (settings.emailNotifyEnabled && settings.adminEmail) {
    try {
      const res = await fetch(
        `https://formsubmit.co/ajax/${encodeURIComponent(settings.adminEmail)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            _subject: '[Тест] Уведомления о запросах на изменение',
            _template: 'table',
            _captcha: 'false',
            Сводка: formatChangeRequestSummaryText(testReq),
          }),
        }
      );
      if (res.ok) {
        anySuccess = true;
        details.push(`Email (${settings.adminEmail}): отправлено (при первом письме проверьте папку «Входящие» / «Спам» и подтвердите FormSubmit)`);
      } else {
        details.push(`Email (${settings.adminEmail}): сервер вернул статус ${res.status}`);
      }
    } catch {
      details.push(`Email (${settings.adminEmail}): ошибка сети при отправке`);
    }
  }

  if (settings.telegramBotToken && settings.telegramChatId) {
    try {
      const res = await fetch(
        `https://api.telegram.org/bot${encodeURIComponent(settings.telegramBotToken)}/sendMessage`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: settings.telegramChatId,
            text: formatChangeRequestSummaryText(testReq),
          }),
        }
      );
      if (res.ok) {
        anySuccess = true;
        details.push('Telegram-бот: сообщение доставлено');
      } else {
        details.push(`Telegram-бот: ошибка ${res.status} (проверьте Bot Token и Chat ID)`);
      }
    } catch {
      details.push('Telegram-бот: ошибка сети');
    }
  }

  if (settings.webhookNotifyEnabled && settings.webhookUrl) {
    try {
      const res = await fetch(settings.webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event: 'test_notification',
          request: testReq,
          summary: formatChangeRequestSummaryText(testReq),
        }),
      });
      if (res.ok) {
        anySuccess = true;
        details.push('Webhook: успешно доставлено');
      } else {
        details.push(`Webhook: статус ${res.status}`);
      }
    } catch {
      details.push('Webhook: ошибка сети/CORS');
    }
  }

  if (settings.soundEnabled) {
    playAdminAlertChime();
    anySuccess = true;
    details.push('Звук: воспроизведён');
  }

  if (
    settings.browserPushEnabled &&
    typeof window !== 'undefined' &&
    'Notification' in window
  ) {
    if (Notification.permission === 'granted') {
      showBrowserChangeRequestNotification(testReq);
      anySuccess = true;
      details.push('Браузерное уведомление: показано');
    } else {
      details.push('Браузерное уведомление: разрешение не выдано');
    }
  }

  if (details.length === 0) {
    details.push('Не включён ни один канал уведомлений.');
  }

  return { ok: anySuccess, details };
}
