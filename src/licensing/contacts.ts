/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Нормализация и проверка контактных данных (Telegram и телефон) для лицензий и заявок на изменение.
 */

const TELEGRAM_HANDLE_REGEX = /^(?=.*[A-Za-z0-9])[A-Za-z0-9_]{3,64}$/;

/**
 * Нормализует Telegram-логин или ссылку t.me/... в вид "@username".
 * Пустая строка возвращает "" (контакт не указан).
 * Невалидный ввод возвращает null.
 */
export function normalizeLicenseTelegram(raw?: string | null): string | null {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return '';

  const cleaned = trimmed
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

export function getSafeLicenseTelegramUrl(raw?: string | null): string | null {
  const normalized = normalizeLicenseTelegram(raw);
  if (!normalized) return null;
  return `https://t.me/${encodeURIComponent(normalized.slice(1))}`;
}

/**
 * Нормализует телефон: очищает лишние символы, сохраняя '+' в начале и цифры,
 * форматирует +375 и обрезает до 32 символов. Пустая строка -> "".
 * Невалидный непустой ввод (меньше 5 цифр) -> null.
 */
export function normalizeLicensePhone(raw?: string | null): string | null {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return '';

  const hasLeadingPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D+/g, '');
  if (digits.length < 5 || digits.length > 20) {
    return null;
  }

  // Удобное форматирование для Беларуси (+375) и СНГ
  if (digits.startsWith('375') && digits.length === 12) {
    return `+375 (${digits.slice(3, 5)}) ${digits.slice(5, 8)}-${digits.slice(8, 10)}-${digits.slice(10, 12)}`;
  }
  if (hasLeadingPlus) {
    return `+${digits}`.slice(0, 32);
  }
  if (digits.length === 11 && (digits.startsWith('7') || digits.startsWith('8'))) {
    const normalized = digits.startsWith('8') ? `7${digits.slice(1)}` : digits;
    return `+${normalized[0]} (${normalized.slice(1, 4)}) ${normalized.slice(4, 7)}-${normalized.slice(7, 9)}-${normalized.slice(9, 11)}`;
  }
  return trimmed.replace(/[^\d+\-()\s]/g, '').slice(0, 32);
}

export function getSafeTelHref(raw?: string | null): string | null {
  const normalized = normalizeLicensePhone(raw);
  if (!normalized) return null;
  const digits = normalized.replace(/[^\d+]/g, '');
  return digits ? `tel:${digits}` : null;
}

export function validateLicenseContacts(input: {
  telegram?: string | null;
  phone?: string | null;
}): {
  ok: boolean;
  telegram: string;
  phone: string;
  error?: string;
} {
  const tg = normalizeLicenseTelegram(input.telegram);
  if (tg === null) {
    return {
      ok: false,
      telegram: '',
      phone: '',
      error:
        'Некорректный Telegram (укажите @username, ссылку t.me/username от 3 символов латиницы/цифр/_ или оставьте пустым).',
    };
  }
  const phone = normalizeLicensePhone(input.phone);
  if (phone === null) {
    return {
      ok: false,
      telegram: tg,
      phone: '',
      error: 'Некорректный телефон (укажите от 5 до 20 цифр, например +375 29 123-45-67, или оставьте пустым).',
    };
  }
  return { ok: true, telegram: tg, phone };
}
