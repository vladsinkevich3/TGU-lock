/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Удобное числовое поле ввода: позволяет полностью очистить значение без мгновенного
 * отката, поддерживает ввод запятой (1,3) и точки (1.3), а при потере фокуса
 * аккуратно нормализует/ограничивает значение в [min, max].
 */

import React, { useEffect, useState } from 'react';

export interface NumericInputProps {
  value: number | undefined;
  onChange: (value: number | undefined) => void;
  allowEmpty?: boolean;
  min?: number;
  max?: number;
  step?: number | string;
  integer?: boolean;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
  id?: string;
  title?: string;
  'aria-label'?: string;
  'data-testid'?: string;
}

function formatNum(v: number | undefined): string {
  if (v === undefined || !Number.isFinite(v)) return '';
  return String(v);
}

export const NumericInput: React.FC<NumericInputProps> = ({
  value,
  onChange,
  allowEmpty = false,
  min,
  max,
  integer = false,
  disabled = false,
  placeholder,
  className,
  id,
  title,
  'aria-label': ariaLabel,
  'data-testid': dataTestId,
}) => {
  const [draft, setDraft] = useState<string>(() => formatNum(value));
  const [focused, setFocused] = useState(false);

  // Синхронизируем с внешним значением только когда поле не в фокусе
  useEffect(() => {
    if (!focused) {
      setDraft(formatNum(value));
    }
  }, [value, focused]);

  const clamp = (num: number): number => {
    let out = integer ? Math.round(num) : num;
    if (min !== undefined && out < min) out = min;
    if (max !== undefined && out > max) out = max;
    return out;
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    setDraft(raw);

    const normalized = raw.trim().replace(',', '.');
    if (normalized === '') {
      if (allowEmpty) {
        onChange(undefined);
      }
      return;
    }

    // Не мешаем вводить промежуточные состояния: "-", ".", "-.", "1."
    if (normalized === '-' || normalized === '.' || normalized === '-.') {
      return;
    }

    const parsed = Number(normalized);
    if (Number.isFinite(parsed)) {
      // Передаем валидное число сразу, не ломая черновик, если пользователь еще допечатывает
      if (min !== undefined && parsed < min) {
        // Пользователь может вводить "0.5" начиная с "0" при min=0.2 — не сбрасываем сразу при вводе
        return;
      }
      if (max !== undefined && parsed > max) {
        onChange(clamp(parsed));
        return;
      }
      onChange(integer ? Math.round(parsed) : parsed);
    }
  };

  const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
    setFocused(true);
    // Удобное выделение при фокусе клавиатурой не мешает обычному клику
    if (e.target.value === '0') {
      e.target.select();
    }
  };

  const handleBlur = () => {
    setFocused(false);
    const normalized = draft.trim().replace(',', '.');
    if (normalized === '' || normalized === '-' || normalized === '.' || normalized === '-.') {
      if (allowEmpty) {
        setDraft('');
        onChange(undefined);
      } else {
        setDraft(formatNum(value));
      }
      return;
    }
    const parsed = Number(normalized);
    if (!Number.isFinite(parsed)) {
      setDraft(formatNum(value));
      return;
    }
    const clamped = clamp(parsed);
    onChange(clamped);
    setDraft(formatNum(clamped));
  };

  return (
    <input
      id={id}
      type="text"
      inputMode="decimal"
      value={draft}
      disabled={disabled}
      placeholder={placeholder}
      title={title}
      aria-label={ariaLabel}
      data-testid={dataTestId}
      onFocus={handleFocus}
      onBlur={handleBlur}
      onChange={handleChange}
      className={className}
    />
  );
};
