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
  AlertTriangle,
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
  { id: 'volumes', title: 'Вкладка 2: Объёмы, Табл. 6–7 и баланс', shortTitle: 'Объёмы и баланс', icon: Layers },
  { id: 'furnace', title: 'Вкладка 3: Топка и конвективные пучки', shortTitle: 'Топка и пучки', icon: Flame },
  { id: 'economizer', title: 'Вкладки 4–6: ВЭ ВТИ, Аэродинамика, ВПУ', shortTitle: 'ВЭ, ТДМ и ВПУ', icon: Wind },
  { id: 'report', title: 'Вкладки 7–8: ТЭП, формулы и Отчёт (ГОСТ)', shortTitle: 'ТЭП и Отчёт (8)', icon: FileText },
  { id: 'faq', title: 'Лицензия ТГУ и контакты администратора', shortTitle: 'Вопросы и ключи', icon: HelpCircle },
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
                  Калькулятор полностью реализует методику теплового и аэродинамического расчёта паровых и водогрейных котлоагрегатов промышленно-отопительных котельных по пособию БНТУ (2005): от стехиометрии горения и таблиц энтальпий до подбора экономайзера ВТИ, тягодутьевых машин, тепловой схемы, ВПУ и ТЭП.
                </p>

                {/* Обязательное предупреждение о неверном вводе и обращении к администратору */}
                <div
                  data-testid="instruction-admin-warning"
                  className="bg-amber-950/45 border border-amber-500/50 rounded-xl p-4 flex items-start gap-3 text-xs sm:text-sm text-amber-100"
                >
                  <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <div className="font-bold text-amber-200">
                      Внимание: в случае неправильного ввода исходных данных или ошибки активации
                    </div>
                    <p className="text-amber-100/90 text-xs leading-relaxed">
                      При ошибочно введённых параметрах задания, шифра топлива, неверной фиксации ключа или любых затруднениях с расчётом <b>необходимо обратиться к администратору</b> (
                      <a
                        href={telegramUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sky-300 hover:text-sky-200 underline underline-offset-4 decoration-sky-400/70 font-semibold"
                      >
                        Telegram: {contact.telegram}
                      </a>
                      ) для сброса или корректировки параметров.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 space-y-1">
                    <div className="font-bold text-orange-300">1. Вкладка «Исходные данные»</div>
                    <p className="text-xs text-slate-400">
                      На первом листе задаются шифр топлива (00–46 из Табл. 1–2), котлоагрегат (ДКВР, Е, КЕ, ДЕ, КВ), тип трубы ВТИ и режимные параметры (β, ϑ_ух, t′_п.в., t_г.в., p_пр, n₁). По умолчанию открыт эталонный Вариант 31 («Саратов — Москва», Q_н^р = 35 830 кДж/м³, ДКВР-10-13).
                    </p>
                  </div>
                  <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 space-y-1">
                    <div className="font-bold text-orange-300">2. Разделы 2–7 с формулами</div>
                    <p className="text-xs text-slate-400">
                      Каждая вкладка содержит подробный ход расчёта с символическими формулами, подстановкой чисел вашего варианта, промежуточными таблицами и графиками H(ϑ) и Q(ϑ).
                    </p>
                  </div>
                  <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 space-y-1">
                    <div className="font-bold text-orange-300">3. Раздел 8 — Отчёт (ГОСТ)</div>
                    <p className="text-xs text-slate-400">
                      Готовая пояснительная записка по разделам 1–10 с таблицами, формулами, подстановкой чисел, графиком и выгрузкой в PDF или HTML вынесена на отдельную 8-ю вкладку.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {activeSection === 'volumes' && (
              <div className="space-y-4">
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  <Gauge className="w-5 h-5 text-orange-400" />
                  <span>Вкладка 2: Объёмы продуктов сгорания и тепловой баланс</span>
                </h3>
                <ul className="space-y-2 list-disc list-inside text-slate-300">
                  <li><b>Таблица 3:</b> присосы воздуха Δα по Табл. 4 (топка, перегреватель, I и II конвективные пучки, экономайзер), коэффициенты избытка α′, α″, α_ср, объёмы V_г, V_H₂O, доли r_RO₂, r_H₂O и масса G_г.</li>
                  <li><b>Таблицы 6–7 и график H(ϑ):</b> расчёт теоретических энтальпий газов H_г⁰, воздуха H_в⁰ и золы (c·ϑ)_зл в диапазоне 100–1900 °C с построением кривых H_г(ϑ, α).</li>
                  <li><b>Тепловой баланс (Раздел 3):</b> располагаемая теплота Q_р^р, потери q₂, q₃, q₄, q₅ (Табл. 10), q₆, КПД брутто η_к.а.^бр, коэффициент сохранения тепла φ, полезная нагрузка Q_к.а. и расходы топлива B, B_p с пошаговыми формулами.</li>
                </ul>
              </div>
            )}

            {activeSection === 'furnace' && (
              <div className="space-y-4">
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  <Flame className="w-5 h-5 text-orange-400" />
                  <span>Вкладка 3: Топка и конвективные пучки</span>
                </h3>
                <ul className="space-y-2 list-disc list-inside text-slate-300">
                  <li><b>Топка (Раздел 4):</b> полезное тепловыделение Q_т, адиабатическая температура ϑ_а, критерий Больцмана Bo, степень черноты факела a_ф и топки a_т, эффективная толщина слоя s и температура выхода ϑ_т″ с пошаговой проверкой.</li>
                  <li><b>Раздельный расчёт пароперегревателя, I и II пучков (Раздел 5):</b> итерационное согласование теплового баланса Q_б и теплопередачи Q_т с графиками Q(ϑ) и контролем невязки ≤ 5%.</li>
                </ul>
              </div>
            )}

            {activeSection === 'economizer' && (
              <div className="space-y-4">
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  <Wind className="w-5 h-5 text-orange-400" />
                  <span>Вкладки 4–6: Экономайзер ВТИ, Аэродинамика, Теплосхема и ВПУ</span>
                </h3>
                <ul className="space-y-2 list-disc list-inside text-slate-300">
                  <li><b>Вкладка 4 (Экономайзер ВТИ):</b> подбор трубы ВТИ (Табл. 17), скоростей w_в и w_г, коэффициента теплопередачи k_э, компоновки n₁ × z₂ и проверка некипящего режима (t_кип − t_в″ ≥ 20 °C).</li>
                  <li><b>Вкладка 5 (Аэродинамика и ТДМ):</b> поучастковое сопротивление газового и воздушного трактов (Па), самотяга дымовой трубы, подбор дымососа (ДН) и дутьевого вентилятора (ВД/ВДН) с мощностью электродвигателей.</li>
                  <li><b>Вкладка 6 (Теплосхема и ВПУ):</b> тепловая схема на котельную (котлы, сетевые подогреватели, расширитель продувки, деаэратор ДА, питательные насосы ЦНС) и двухступенчатое Na-катионирование ВПУ (фильтры ФИПа I/II, солевое хозяйство).</li>
                </ul>
              </div>
            )}

            {activeSection === 'report' && (
              <div className="space-y-4">
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  <Calculator className="w-5 h-5 text-orange-400" />
                  <span>Вкладка 7 (ТЭП и формулы) и Вкладка 8 (Отчёт ГОСТ)</span>
                </h3>
                <p>
                  Вкладка <b>«7. ТЭП и формулы»</b> содержит расчёт технико-экономических показателей котельной (удельный расход условного топлива в кг у.т./ГДж и кг у.т./Гкал, годовые затраты, себестоимость теплоты) и сводный журнал формул по всем разделам.
                </p>
                <p>
                  Вкладка <b>«8. Отчёт (ГОСТ)»</b> оформлена как полноценная пояснительная записка по разделам 1–10 со всеми таблицами, формулами с подстановкой чисел, графиком H(ϑ), списком литературы и кнопками печати в PDF / экспорта в HTML.
                </p>
              </div>
            )}

            {activeSection === 'faq' && (
              <div className="space-y-4">
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  <Lock className="w-5 h-5 text-orange-400" />
                  <span>Лицензирование ТГУ и связь с администратором</span>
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
                  <div className="font-bold text-white">Администратор и разработчик: {contact.fullName}</div>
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
