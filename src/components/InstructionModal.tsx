/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Интерактивное руководство пользователя по курсовому проектированию ТГУ (БНТУ, 2005)
 */

import React, { useState, useEffect } from 'react';
import {
  X,
  Flame,
  Sparkles,
  Layers,
  Gauge,
  FileText,
  Calculator,
  HelpCircle,
  CheckCircle2,
  Lock,
  ArrowRight,
  Wind,
} from 'lucide-react';
import {
  CreatorContactInfo,
  getSafeTelegramUrl,
  sanitizeCreatorContact,
} from '../logic/creatorSettings';

const FALLBACK_CREATOR_CONTACT: CreatorContactInfo = {
  fullName: 'Синькевич Владислав Андреевич',
  shortName: 'Синькевич В. А.',
  groupName: '11004224',
  telegram: '@w_e_r_t_y_1',
  university: 'Белорусский национальный технический университет',
};

interface InstructionModalProps {
  isOpen: boolean;
  onClose: () => void;
  creatorInfo?: CreatorContactInfo;
}

type GuideSectionId = 'start' | 'volumes' | 'furnace' | 'economizer' | 'report' | 'faq';

interface GuideSection {
  id: GuideSectionId;
  title: string;
  shortTitle: string;
  icon: React.ElementType;
}

const SECTIONS: GuideSection[] = [
  { id: 'start', title: 'Быстрый старт и эталонный Вариант 31', shortTitle: 'Быстрый старт', icon: Sparkles },
  { id: 'volumes', title: 'Разделы 1–2: Объёмы, Табл. 6–7 и тепловой баланс', shortTitle: 'Разделы 1–2', icon: Layers },
  { id: 'furnace', title: 'Разделы 3–5: Топка и конвективные пучки', shortTitle: 'Топка и пучки', icon: Flame },
  { id: 'economizer', title: 'Разделы 6–8: Экономайзер ВТИ, ТДМ и ВПУ', shortTitle: 'ВЭ ВТИ и ВПУ', icon: Wind },
  { id: 'report', title: 'Отчёт (ГОСТ), формулы и каталог 47 топлив', shortTitle: 'Отчёт и база', icon: FileText },
  { id: 'faq', title: 'Лицензия ТГУ и контакты разработчика', shortTitle: 'Вопросы и ключи', icon: HelpCircle },
];

export const InstructionModal: React.FC<InstructionModalProps> = ({
  isOpen,
  onClose,
  creatorInfo,
}) => {
  const contact = creatorInfo ? sanitizeCreatorContact(creatorInfo) : FALLBACK_CREATOR_CONTACT;
  const telegramUrl = getSafeTelegramUrl(contact.telegram);
  const [activeSection, setActiveSection] = useState<GuideSectionId>('start');
  const contentRef = React.useRef<HTMLElement | null>(null);

  const [dontShowAgain, setDontShowAgain] = useState<boolean>(() => {
    try {
      return localStorage.getItem('hide_tgu_instructions_on_startup') === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (contentRef.current) {
      contentRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [activeSection]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleToggleDontShow = (checked: boolean) => {
    setDontShowAgain(checked);
    try {
      if (checked) {
        localStorage.setItem('hide_tgu_instructions_on_startup', 'true');
      } else {
        localStorage.removeItem('hide_tgu_instructions_on_startup');
      }
    } catch {
      // Игнорируем ограничения storage
    }
  };

  const sectionOrder: GuideSectionId[] = ['start', 'volumes', 'furnace', 'economizer', 'report', 'faq'];
  const currentIdx = sectionOrder.indexOf(activeSection);
  const nextSection = currentIdx >= 0 && currentIdx < sectionOrder.length - 1
    ? SECTIONS.find((s) => s.id === sectionOrder[currentIdx + 1])
    : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/85 backdrop-blur-sm print:hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Руководство пользователя ТГУ"
    >
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden text-slate-100">
        {/* Шапка */}
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-orange-600/20 border border-orange-500/40 flex items-center justify-center text-orange-400 shrink-0">
              <Flame className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-white leading-tight">
                Руководство пользователя · ТГУ-Калькулятор (БНТУ)
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Методическое пособие Н. Б. Карницкого, Б. М. Руденкова, В. А. Чижа (БНТУ, 2005)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть инструкцию"
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Тело */}
        <div className="flex-1 flex flex-col md:flex-row overflow-hidden min-h-0">
          {/* Оглавление */}
          <aside className="w-full md:w-60 bg-slate-950/70 border-b md:border-b-0 md:border-r border-slate-800 p-3 flex md:flex-col gap-1.5 overflow-x-auto md:overflow-y-auto shrink-0">
            {SECTIONS.map((sec) => {
              const Icon = sec.icon;
              const isActive = activeSection === sec.id;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => setActiveSection(sec.id)}
                  className={`flex items-center gap-2.5 px-3 py-2 rounded-xl text-left text-xs font-medium whitespace-nowrap md:whitespace-normal transition cursor-pointer ${
                    isActive
                      ? 'bg-orange-600 text-white shadow'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{sec.shortTitle}</span>
                </button>
              );
            })}
          </aside>

          {/* Контент раздела */}
          <main ref={contentRef} className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5 text-xs sm:text-sm leading-relaxed text-slate-300">
            {activeSection === 'start' && (
              <div className="space-y-4">
                <h3 className="text-lg font-bold text-white">
                  Автоматизация курсового проекта по дисциплине «Теплогенерирующие установки»
                </h3>
                <p>
                  Калькулятор полностью реализует методику теплового расчёта паровых и водогрейных котлоагрегатов промышленно-отопительных котельных по пособию БНТУ (2005): от стехиометрии горения и таблиц энтальпий до подбора экономайзера ВТИ, тягодутьевых машин и нагрузки ВПУ.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 space-y-1">
                    <div className="font-bold text-orange-300">1. Вариант топлива</div>
                    <p className="text-xs text-slate-400">
                      Все 47 шифров методички: 00–27 угли, 28–30 мазуты (Табл. 1) и 31–46 природные газы (Табл. 2). По умолчанию загружен эталонный Вариант 31 («Саратов — Москва», Q_н^р = 35 830 кДж/м³) с котлом ДКВР-10-13.
                    </p>
                  </div>
                  <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 space-y-1">
                    <div className="font-bold text-orange-300">2. Режим работы</div>
                    <p className="text-xs text-slate-400">
                      Задайте нагрузку котла β (0,5–1,1), температуру уходящих газов ϑ_ух, питательной воды t′_п.в., горячего воздуха t_г.в. и продувку p_пр.
                    </p>
                  </div>
                  <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 space-y-1">
                    <div className="font-bold text-orange-300">3. Сходимость и отчёт</div>
                    <p className="text-xs text-slate-400">
                      Программа методом деления отрезка подбирает температуры на выходе из топки, пароперегревателя и I/II пучков с невязкой &lt; 1% и формирует готовый отчёт.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {activeSection === 'volumes' && (
              <div className="space-y-4">
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  <Gauge className="w-5 h-5 text-orange-400" />
                  <span>Разделы 1–2: Объёмы продуктов сгорания и тепловой баланс</span>
                </h3>
                <ul className="space-y-2 list-disc list-inside text-slate-300">
                  <li><b>Таблица 3:</b> присосы воздуха Δα по Табл. 4 (топка, перегреватель, I и II конвективные пучки, экономайзер), коэффициенты избытка α′, α″, α_ср, объёмы V_г, V_H₂O, доли r_RO₂, r_H₂O и масса G_г.</li>
                  <li><b>Таблицы 6 и 7:</b> автоматический расчёт теоретических энтальпий дымовых газов H_г⁰, воздуха H_в⁰ и золы (c·ϑ)_зл в диапазоне 100–1900 °C для выбранного шифра топлива.</li>
                  <li><b>Тепловой баланс (Раздел 2):</b> располагаемая теплота Q_р^р, потери q₂, q₃, q₄, q₅ (интерполяция по Табл. 10), q₆, КПД котлоагрегата брутто η_к.а.^бр, коэффициент сохранения теплоты φ, полезная нагрузка Q_к.а. и расходы топлива B, B_p.</li>
                </ul>
              </div>
            )}

            {activeSection === 'furnace' && (
              <div className="space-y-4">
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  <Flame className="w-5 h-5 text-orange-400" />
                  <span>Разделы 3–5: Топка, пароперегреватель и конвективные пучки</span>
                </h3>
                <ul className="space-y-2 list-disc list-inside text-slate-300">
                  <li><b>Топка (Раздел 3):</b> расчёт полезного тепловыделения Q_т, адиабатической температуры ϑ_а, критерия Больцмана Bo, степени черноты факела a_ф и топки a_т, эффективной толщины излучающего слоя s и температуры газов на выходе из топки ϑ_т″.</li>
                  <li><b>Раздельный расчёт I и II конвективных пучков:</b> в отличие от приближённых графических расчётов, оба пучка (а для ДКВР-10-13-250 и пароперегреватель) рассчитываются итерационно до баланса Q_б = Q_т с контролем невязки ≤ 5%.</li>
                </ul>
              </div>
            )}

            {activeSection === 'economizer' && (
              <div className="space-y-4">
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  <Wind className="w-5 h-5 text-orange-400" />
                  <span>Разделы 6–8: Экономайзер ВТИ, тягодутьевые машины и ВПУ</span>
                </h3>
                <ul className="space-y-2 list-disc list-inside text-slate-300">
                  <li><b>Водяной экономайзер ВТИ (Табл. 17):</b> выбор длины ребристой чугунной трубы (1500, 2000, 2500 или 3000 мм) и числа труб в ряду n₁. Автоматический подбор числа рядов z₂, скорости воды w_в и газов w_г, коэффициента теплопередачи k_э и массы блока.</li>
                  <li><b>Запас до кипения:</b> контроль некипящего экономайзера (t_кип − t_в″ ≥ 20 °C по методичке БНТУ).</li>
                  <li><b>Разделы 7–8 (ТДМ и ВПУ):</b> расчётные расходы дутьевого вентилятора и дымососа с нормативным запасом +10%, а также расход непрерывной продувки D_пр и производительность водоподготовительной установки.</li>
                </ul>
              </div>
            )}

            {activeSection === 'report' && (
              <div className="space-y-4">
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  <Calculator className="w-5 h-5 text-orange-400" />
                  <span>Итоговый отчёт, формулы и база вариантов</span>
                </h3>
                <p>
                  Вкладка <b>«5. ВПУ, ТЭП и Отчёт»</b> формирует сводку всех разделов курсового проекта по структуре БНТУ с технико-экономическими показателями и кнопкой печати в PDF.
                </p>
                <p>
                  Вкладка <b>«6. Формулы и 47 вариантов»</b> отображает все ключевые формулы с подставленными числами текущего варианта и полный справочник шифров 00–46 (Табл. 1 и Табл. 2).
                </p>
              </div>
            )}

            {activeSection === 'faq' && (
              <div className="space-y-4">
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  <Lock className="w-5 h-5 text-orange-400" />
                  <span>Лицензирование ТГУ и связь с автором</span>
                </h3>
                <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-2">
                  <div className="flex items-center gap-2 font-semibold text-emerald-300">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Строгая изоляция ключей предмета «ТГУ»</span>
                  </div>
                  <p className="text-xs text-slate-400">
                    Для смены варианта топлива (00–46), выбора другого котла и редактирования параметров активируйте ключ формата <code className="text-orange-300">TGU-...</code>. Ключи других дисциплин в этом приложении не принимаются.
                  </p>
                </div>
                <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-1.5 text-xs">
                  <div className="font-bold text-white">Разработчик: {contact.fullName}</div>
                  <div className="text-slate-400">{contact.university} (гр. {contact.groupName})</div>
                  <div>
                    Telegram:{' '}
                    <a
                      href={telegramUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sky-400 hover:underline font-mono"
                    >
                      {contact.telegram}
                    </a>
                  </div>
                </div>
              </div>
            )}

            {nextSection && (
              <div className="pt-4 border-t border-slate-800 flex items-center justify-between gap-3">
                <span className="text-xs text-slate-400">
                  Далее: <b className="text-slate-200">{nextSection.shortTitle}</b>
                </span>
                <button
                  type="button"
                  onClick={() => setActiveSection(nextSection.id)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-orange-600 hover:bg-orange-500 text-white transition cursor-pointer"
                >
                  <span>{nextSection.shortTitle}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </main>
        </div>

        {/* Подвал модалки */}
        <div className="px-5 py-3 border-t border-slate-800 bg-slate-950/70 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
          <label className="inline-flex items-center gap-2 cursor-pointer text-slate-400">
            <input
              type="checkbox"
              checked={dontShowAgain}
              onChange={(e) => handleToggleDontShow(e.target.checked)}
              className="accent-orange-500 cursor-pointer"
            />
            <span>Больше не открывать при запуске</span>
          </label>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 text-white font-semibold cursor-pointer"
          >
            Понятно, к расчёту
          </button>
        </div>
      </div>
    </div>
  );
};
