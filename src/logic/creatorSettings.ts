/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Настройки контактов автора / администратора (ФИО, короткое имя, группа, Telegram, вуз)
 * с локальным сохранением, профилями быстрого переключения и синхронизацией через Firebase Firestore.
 */

import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import {
  db,
  auth,
  isSignedInAdmin,
  OperationType,
  handleFirestoreError,
  isPermissionOrOfflineError,
} from '../firebase';

export interface CreatorContactInfo {
  fullName: string;
  shortName: string;
  groupName: string;
  telegram: string;
  university: string;
}

export interface CreatorContactPreset extends CreatorContactInfo {
  id: string;
  label: string;
  updatedAt: string;
}

export const DEFAULT_CREATOR_CONTACT: CreatorContactInfo = {
  fullName: 'Синькевич Владислав Андреевич',
  shortName: 'Синькевич В. А.',
  groupName: '11004224',
  telegram: '@w_e_r_t_y_1',
  university: 'Белорусский национальный технический университет',
};

const STORAGE_CONTACT_KEY = 'teplofiz_creator_contact_v1';
const STORAGE_PRESETS_KEY = 'teplofiz_creator_presets_v1';
const CONTACT_CHANGE_EVENT = 'teplofiz:creator-contact-changed';

// CENTRAL_CREATOR_SETTINGS_CF_V1
const CENTRAL_HUB_CONFIG_GLOB = import.meta.glob<{ default?: { workerUrl?: string } }>(
  ['../central-hub-config.json', '../../central-hub-config.json', '/central-hub-config.json'],
  { eager: true }
);

function getCentralHubWorkerUrl(): string {
  for (const k of Object.keys(CENTRAL_HUB_CONFIG_GLOB)) {
    const mod = CENTRAL_HUB_CONFIG_GLOB[k];
    const candidate = mod && typeof mod === 'object' ? mod.default ?? (mod as unknown as { workerUrl?: string }) : null;
    if (candidate && typeof candidate === 'object' && typeof candidate.workerUrl === 'string' && candidate.workerUrl.trim()) {
      return candidate.workerUrl.trim().replace(/\/+$/, '');
    }
  }
  return 'https://license-core-api.vladsinkevich4.workers.dev';
}

const FIRESTORE_SETTINGS_COL = 'app_settings';
const FIRESTORE_CREATOR_DOC_ID = 'creator_contact';

const TELEGRAM_HANDLE_REGEX = /^(?=.*[A-Za-z0-9])[A-Za-z0-9_]{3,64}$/;

/**
 * Приводит Telegram-логин или ссылку t.me/... к безопасному виду "@username".
 * Возвращает null, если строка не соответствует формату Telegram-ника.
 */
export function normalizeTelegramHandle(raw: string): string | null {
  let cleaned = String(raw || '').trim();
  if (!cleaned) return null;

  cleaned = cleaned
    .replace(/^https?:\/\/(www\.)?(t\.me|telegram\.me)\//i, '')
    .replace(/^(www\.)?(t\.me|telegram\.me)\//i, '')
    .replace(/^@+/, '')
    .split(/[/?#]/)[0]
    .trim();

  if (!TELEGRAM_HANDLE_REGEX.test(cleaned)) {
    return null;
  }
  return `@${cleaned}`;
}

/**
 * Возвращает безопасный URL Telegram (https://t.me/<username>).
 * Предотвращает javascript:/data: и произвольные ссылки.
 */
export function getSafeTelegramUrl(telegram: string): string {
  const normalized = normalizeTelegramHandle(telegram) ?? DEFAULT_CREATOR_CONTACT.telegram;
  const username = normalized.slice(1);
  return `https://t.me/${encodeURIComponent(username)}`;
}

/**
 * Автоматически формирует сокращённое ФИО («Иванов И. И.») из полного.
 */
export function buildShortName(fullName: string): string {
  const parts = String(fullName || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return DEFAULT_CREATOR_CONTACT.shortName;
  if (parts.length === 1) return parts[0].slice(0, 80);
  const surname = parts[0];
  const initials = parts
    .slice(1, 3)
    .map((p) => `${p.charAt(0).toUpperCase()}.`)
    .join(' ');
  return `${surname} ${initials}`.trim().slice(0, 80);
}

/**
 * Валидирует и нормализует объект контактов автора.
 */
export function sanitizeCreatorContact(
  input: Partial<CreatorContactInfo> | null | undefined
): CreatorContactInfo {
  const raw = input ?? {};
  const fullName =
    typeof raw.fullName === 'string' && raw.fullName.trim().length > 0
      ? raw.fullName.trim().slice(0, 140)
      : DEFAULT_CREATOR_CONTACT.fullName;

  const shortName =
    typeof raw.shortName === 'string' && raw.shortName.trim().length > 0
      ? raw.shortName.trim().slice(0, 80)
      : buildShortName(fullName);

  const groupName =
    typeof raw.groupName === 'string'
      ? raw.groupName.trim().slice(0, 40)
      : DEFAULT_CREATOR_CONTACT.groupName;

  const telegram =
    (typeof raw.telegram === 'string' ? normalizeTelegramHandle(raw.telegram) : null) ??
    DEFAULT_CREATOR_CONTACT.telegram;

  const university =
    typeof raw.university === 'string' && raw.university.trim().length > 0
      ? raw.university.trim().slice(0, 200)
      : DEFAULT_CREATOR_CONTACT.university;

  return {
    fullName,
    shortName,
    groupName,
    telegram,
    university,
  };
}

export function validateCreatorContactInput(input: Partial<CreatorContactInfo>): string | null {
  const fullName = String(input.fullName ?? '').trim();
  if (!fullName) return 'Укажите ФИО администратора / автора.';
  if (fullName.length > 140) return 'ФИО не должно превышать 140 символов.';

  const shortName = String(input.shortName ?? '').trim();
  if (shortName.length > 80) return 'Сокращённое имя не должно превышать 80 символов.';

  const groupName = String(input.groupName ?? '').trim();
  if (groupName.length > 40) return 'Номер группы не должен превышать 40 символов.';

  const tg = normalizeTelegramHandle(String(input.telegram ?? ''));
  if (!tg) {
    return 'Укажите корректный Telegram-ник (например, @w_e_r_t_y_1 — от 3 до 64 латинских букв, цифр или _).';
  }

  const university = String(input.university ?? '').trim();
  if (!university) return 'Укажите название учебного заведения.';
  if (university.length > 200) return 'Название вуза не должно превышать 200 символов.';

  return null;
}

function dispatchCreatorContactEvent(): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(CONTACT_CHANGE_EVENT));
  } catch {
    // ignore
  }
}

export function getLocalCreatorContact(): CreatorContactInfo {
  if (typeof window === 'undefined') return { ...DEFAULT_CREATOR_CONTACT };
  try {
    const raw = window.localStorage.getItem(STORAGE_CONTACT_KEY);
    if (!raw) return { ...DEFAULT_CREATOR_CONTACT };
    const parsed = JSON.parse(raw) as Partial<CreatorContactInfo>;
    return sanitizeCreatorContact(parsed);
  } catch {
    return { ...DEFAULT_CREATOR_CONTACT };
  }
}

export function saveLocalCreatorContact(info: Partial<CreatorContactInfo>): CreatorContactInfo {
  const sanitized = sanitizeCreatorContact(info);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_CONTACT_KEY, JSON.stringify(sanitized));
    } catch {
      // ignore storage quota errors
    }
  }
  dispatchCreatorContactEvent();
  return sanitized;
}

export function getCreatorContactPresets(): CreatorContactPreset[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_PRESETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item === 'object' && typeof item.id === 'string')
      .map((item) => {
        const clean = sanitizeCreatorContact(item);
        return {
          ...clean,
          id: String(item.id).slice(0, 64),
          label:
            typeof item.label === 'string' && item.label.trim()
              ? item.label.trim().slice(0, 60)
              : `${clean.shortName} (${clean.telegram})`,
          updatedAt:
            typeof item.updatedAt === 'string' ? item.updatedAt : new Date().toISOString(),
        };
      });
  } catch {
    return [];
  }
}

function writePresets(presets: CreatorContactPreset[]): CreatorContactPreset[] {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_PRESETS_KEY, JSON.stringify(presets));
    } catch {
      // ignore
    }
  }
  return presets;
}

export function saveCreatorContactPreset(
  info: Partial<CreatorContactInfo>,
  label?: string
): CreatorContactPreset[] {
  const clean = sanitizeCreatorContact(info);
  const existing = getCreatorContactPresets();
  const cleanLabel =
    label && label.trim()
      ? label.trim().slice(0, 60)
      : `${clean.shortName} (${clean.telegram})`;

  // Обновляем существующий профиль с таким же Telegram или добавляем новый
  const matchIdx = existing.findIndex(
    (p) => p.telegram.toLowerCase() === clean.telegram.toLowerCase() && p.fullName === clean.fullName
  );
  const nowIso = new Date().toISOString();
  if (matchIdx >= 0) {
    const updated = [...existing];
    updated[matchIdx] = {
      ...updated[matchIdx],
      ...clean,
      label: cleanLabel,
      updatedAt: nowIso,
    };
    return writePresets(updated);
  }

  const id = `preset_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  return writePresets([
    {
      ...clean,
      id,
      label: cleanLabel,
      updatedAt: nowIso,
    },
    ...existing.slice(0, 11),
  ]);
}

export function deleteCreatorContactPreset(id: string): CreatorContactPreset[] {
  const existing = getCreatorContactPresets();
  return writePresets(existing.filter((p) => p.id !== id));
}

export function subscribeCreatorContactChanges(cb: (info: CreatorContactInfo) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handleCustom = () => cb(getLocalCreatorContact());
  const handleStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_CONTACT_KEY || e.key === null) {
      cb(getLocalCreatorContact());
    }
  };
  window.addEventListener(CONTACT_CHANGE_EVENT, handleCustom);
  window.addEventListener('storage', handleStorage);
  return () => {
    window.removeEventListener(CONTACT_CHANGE_EVENT, handleCustom);
    window.removeEventListener('storage', handleStorage);
  };
}

/**
 * Однократная загрузка контактов автора из Firebase Firestore (/app_settings/creator_contact).
 * При успешном чтении кэширует результат в localStorage и уведомляет интерфейс.
 */
export async function fetchCreatorContactFromCloud(): Promise<CreatorContactInfo | null> {
  // CENTRAL_CF_CREATOR_FETCH_V1: чтение контактов автора из Единого Центра (Cloudflare Workers + D1)
  const workerUrl = getCentralHubWorkerUrl();
  if (workerUrl) {
    try {
      const res = await fetch(`${workerUrl}/api/settings/public`, { cache: 'no-store' });
      if (res.ok) {
        const data = (await res.json()) as { creatorContact?: Partial<CreatorContactInfo>; creator_contact?: Partial<CreatorContactInfo> };
        const contactObj = data?.creatorContact || data?.creator_contact;
        if (contactObj) {
          const sanitized = saveLocalCreatorContact(contactObj);
          return sanitized;
        }
      }
    } catch {
      // fallback to Firestore
    }
  }
  if (!db) return null;
  const path = `${FIRESTORE_SETTINGS_COL}/${FIRESTORE_CREATOR_DOC_ID}`;
  try {
    const snap = await getDoc(doc(db, FIRESTORE_SETTINGS_COL, FIRESTORE_CREATOR_DOC_ID));
    if (!snap.exists()) return null;
    const data = snap.data() as Partial<CreatorContactInfo>;
    const sanitized = saveLocalCreatorContact(data);
    return sanitized;
  } catch (err) {
    if (isPermissionOrOfflineError(err)) {
      return null;
    }
    try {
      handleFirestoreError(err, OperationType.GET, path);
    } catch {
      // Не ломаем интерфейс из-за временной сетевой ошибки чтения контактов
    }
    return null;
  }
}

export interface SaveCreatorContactResult {
  contact: CreatorContactInfo;
  cloudSynced: boolean;
  cloudError?: string;
}

/**
 * Сохраняет контакты автора локально и (если выполнен вход администратора Google) в Firestore.
 */
export async function saveCreatorContactWithSync(
  input: Partial<CreatorContactInfo>
): Promise<SaveCreatorContactResult> {
  // CENTRAL_CF_CREATOR_SAVE_V1: сохранение контактов автора в ЕЦУЛ через Cloudflare D1
  const workerUrl = getCentralHubWorkerUrl();
  if (workerUrl && typeof window !== 'undefined') {
    try {
      const { isCloudflareAdminSignedIn, putAdminCloudflareCreatorContact } = await import('./firebaseLicense');
      if (typeof isCloudflareAdminSignedIn === 'function' && isCloudflareAdminSignedIn()) {
        await putAdminCloudflareCreatorContact(contact);
        return { contact, cloudSynced: true };
      }
    } catch {
      // fallback to Firestore
    }
  }
  const contact = saveLocalCreatorContact(input);

  const currentUser = auth?.currentUser ?? null;
  if (!db || !currentUser || !isSignedInAdmin(currentUser)) {
    return { contact, cloudSynced: false };
  }

  const path = `${FIRESTORE_SETTINGS_COL}/${FIRESTORE_CREATOR_DOC_ID}`;
  try {
    await setDoc(doc(db, FIRESTORE_SETTINGS_COL, FIRESTORE_CREATOR_DOC_ID), {
      fullName: contact.fullName,
      shortName: contact.shortName,
      groupName: contact.groupName,
      telegram: contact.telegram,
      university: contact.university,
      updatedBy: currentUser.uid,
      updatedAt: serverTimestamp(),
    });
    return { contact, cloudSynced: true };
  } catch (err) {
    let message = 'Сохранено локально, но не удалось синхронизировать с Firebase.';
    try {
      handleFirestoreError(err, OperationType.WRITE, path);
    } catch (wrapped) {
      if (wrapped instanceof Error) {
        console.warn('[CreatorSettings] Firestore write error:', wrapped.message);
      }
      if (isPermissionOrOfflineError(err)) {
        message =
          'Сохранено локально. Для облачной синхронизации убедитесь, что правила Firestore развёрнуты и есть сеть.';
      }
    }
    return { contact, cloudSynced: false, cloudError: message };
  }
}

// CENTRAL_CREATOR_AUTO_REFRESH_V1: периодическое авто-обновление контактов автора во всех клиентских приложениях
export function subscribeCreatorContactAutoRefresh(): () => void {
  if (typeof window === 'undefined') return () => {};
  void fetchCreatorContactFromCloud();
  const timer = window.setInterval(() => {
    void fetchCreatorContactFromCloud();
  }, 30000);
  const handleFocus = () => {
    void fetchCreatorContactFromCloud();
  };
  window.addEventListener('focus', handleFocus);
  window.addEventListener('cf_hub_admin_data_refresh', handleFocus);
  return () => {
    window.clearInterval(timer);
    window.removeEventListener('focus', handleFocus);
    window.removeEventListener('cf_hub_admin_data_refresh', handleFocus);
  };
}
// END_CENTRAL_CREATOR_AUTO_REFRESH_V1
