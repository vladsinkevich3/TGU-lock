/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Экран блокировки раздела 4 (Расчет подвала / техподполья по СП 2.04.01-2020 Прил. К.1)
 * Отображается, когда ключ scope='basement' не активирован.
 */

import React from 'react';
import {
  Lock,
  KeyRound,
  Layers,
  Network,
  Calculator,
  ShieldCheck,
  ChevronRight,
  Sparkles,
} from 'lucide-react';

interface BasementLockedPlaceholderProps {
  onUnlockBasement: () => void;
  onNavigateTab?: (tab: string) => void;
}

export const BasementLockedPlaceholder: React.FC<BasementLockedPlaceholderProps> = ({
  onUnlockBasement,
  onNavigateTab,
}) => {
  return (
    <div className="max-w-4xl mx-auto py-8 px-4 sm:px-6">
      <div className="bg-gradient-to-b from-slate-900 via-slate-900/90 to-slate-950 border border-slate-800 rounded-3xl p-6 sm:p-10 shadow-2xl relative overflow-hidden">
        {/* Декоративное фоновое свечение */}
        <div className="absolute -top-24 -right-24 w-72 h-72 bg-blue-600/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -left-24 w-72 h-72 bg-indigo-600/10 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col items-center text-center max-w-2xl mx-auto space-y-6">
          {/* Иконка замка */}
          <div className="relative">
            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-3xl bg-blue-600/20 border-2 border-blue-500/40 flex items-center justify-center text-blue-400 shadow-xl shadow-blue-950/60">
              <Lock className="w-8 h-8 sm:w-10 sm:h-10 text-blue-400" />
            </div>
            <span className="absolute -bottom-1 -right-1 p-1 rounded-full bg-amber-500 text-slate-950 shadow-md">
              <KeyRound className="w-4 h-4" />
            </span>
          </div>

          {/* Заголовки */}
          <div className="space-y-2">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-950 text-blue-300 border border-blue-800/60 text-xs font-semibold">
              <Sparkles className="w-3.5 h-3.5 text-blue-400" />
              <span>СП 2.04.01-2020 Приложение К.1</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
              Раздел 4: Теплотехнический расчет подвала (ПТП)
            </h2>
            <p className="text-sm text-slate-400 leading-relaxed">
              Для доступа к полному расчету теплового баланса технического подполья, инженерных сетей и теплопотерь в грунт требуется отдельный ключ активации.
            </p>
          </div>

          {/* Карточки функционала подвала */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-left w-full pt-2">
            <div className="bg-slate-950/60 border border-slate-800 rounded-2xl p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-blue-400 font-semibold text-xs">
                <Network className="w-4 h-4 shrink-0" />
                <span>Тепловой баланс техподполья</span>
              </div>
              <p className="text-[11px] text-slate-400">
                Расчет теплопотерь через ограждающие конструкции и теплопоступлений от изолированных трубопроводов систем отопления, ГВС и тепловых сетей.
              </p>
            </div>

            <div className="bg-slate-950/60 border border-slate-800 rounded-2xl p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-indigo-400 font-semibold text-xs">
                <Calculator className="w-4 h-4 shrink-0" />
                <span>4 расчетные зоны пола и цоколя</span>
              </div>
              <p className="text-[11px] text-slate-400">
                Определение приведенного сопротивления теплопередаче по полосам шириной 2 м и проверка нормируемого перепада температур Δt0.
              </p>
            </div>
          </div>

          {/* Главная кнопка действия */}
          <div className="pt-2 flex flex-col sm:flex-row items-center gap-3 w-full sm:w-auto">
            <button
              type="button"
              onClick={onUnlockBasement}
              data-testid="unlock-basement-btn"
              className="w-full sm:w-auto px-6 py-3.5 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-sm shadow-xl shadow-blue-900/50 transition flex items-center justify-center space-x-2.5 cursor-pointer"
            >
              <KeyRound className="w-4 h-4" />
              <span>Ввести ключ для подвала</span>
              <ChevronRight className="w-4 h-4 opacity-70" />
            </button>

            {onNavigateTab && (
              <button
                type="button"
                onClick={() => onNavigateTab('wall')}
                className="w-full sm:w-auto px-5 py-3.5 rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-medium text-xs border border-slate-700 transition cursor-pointer"
              >
                Вернуться к расчету стены
              </button>
            )}
          </div>

          {/* Подсказка */}
          <p className="text-[11px] text-slate-500">
            Ключ активации для расчета по шифру не открывает модуль подвала автоматически. Для подвала используется отдельный ключ.
          </p>
        </div>
      </div>
    </div>
  );
};
