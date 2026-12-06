/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Интерактивное руководство пользователя («Инструкция по работе с приложением»)
 * Открывается автоматически при запуске приложения и доступно в любой момент из бокового меню.
 */

import React, { useState, useEffect } from 'react';
import {
  X,
  BookOpen,
  Sparkles,
  Layers,
  Compass,
  FileSpreadsheet,
  FileText,
  Sliders,
  CheckCircle2,
  Lock,
  ArrowRight,
  Droplets,
  HelpCircle,
  Thermometer,
  Wind,
  Building2,
  AlertCircle,
  MapPin,
  FolderOpen,
  Save,
  HardDrive,
  Download,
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

type GuideSectionId =
  | 'start'
  | 'climate'
  | 'sections'
  | 'projects'
  | 'autocad'
  | 'export'
  | 'overrides'
  | 'faq';

interface GuideSection {
  id: GuideSectionId;
  title: string;
  shortTitle: string;
  icon: React.ElementType;
  badge?: string;
}

const SECTIONS: GuideSection[] = [
  { id: 'start', title: 'Быстрый старт за 3 шага', shortTitle: 'Быстрый старт', icon: Sparkles, badge: 'С чего начать' },
  { id: 'climate', title: 'Параметры климата и микроклимата (Обязательно к проверке)', shortTitle: 'Климат и микроклимат', icon: Thermometer, badge: 'Важно' },
  { id: 'sections', title: 'Разделы курсовой работы (Стена, Покрытие, ПТП, Окна)', shortTitle: 'Разделы 1–5', icon: Layers },
  { id: 'projects', title: 'Локальное сохранение работы и база проектов (IndexedDB)', shortTitle: 'Сохранение проектов', icon: FolderOpen, badge: 'IndexedDB' },
  { id: 'autocad', title: 'Координаты для AutoCAD (ПОЛИЛИНИЯ / PLINE)', shortTitle: 'AutoCAD (графики)', icon: Compass, badge: 'PLINE' },
  { id: 'export', title: 'Экспорт в Excel (16 листов), Word (OMML) и PDF (ГОСТ)', shortTitle: 'Экспорт и отчеты', icon: FileSpreadsheet, badge: 'Отчеты' },
  { id: 'overrides', title: 'Редактор «Параметры» (Тонкая настройка всех формул)', shortTitle: 'Параметры', icon: Sliders },
  { id: 'faq', title: 'Частые вопросы и советы к защите курсовой', shortTitle: 'Вопросы и ответы', icon: HelpCircle },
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

  useEffect(() => {
    if (contentRef.current) {
      contentRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [activeSection]);
  const [dontShowAgain, setDontShowAgain] = useState<boolean>(() => {
    try {
      return localStorage.getItem('hide_instructions_on_startup') === 'true';
    } catch {
      return false;
    }
  });

  // Закрытие по клавише Esc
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

  // Сохранение предпочтения "не показывать при запуске"
  const handleToggleDontShow = (checked: boolean) => {
    setDontShowAgain(checked);
    try {
      if (checked) {
        localStorage.setItem('hide_instructions_on_startup', 'true');
      } else {
        localStorage.removeItem('hide_instructions_on_startup');
      }
    } catch {
      // Игнорируем ошибки доступа к storage
    }
  };

  // Порядок разделов для кнопок "Далее"
  const sectionOrder: GuideSectionId[] = ['start', 'climate', 'sections', 'projects', 'autocad', 'export', 'overrides', 'faq'];
  
  const goToNextSection = () => {
    const currentIndex = sectionOrder.indexOf(activeSection);
    if (currentIndex >= 0 && currentIndex < sectionOrder.length - 1) {
      setActiveSection(sectionOrder[currentIndex + 1]);
    }
  };

  const NextButton: React.FC = () => {
    const currentIndex = sectionOrder.indexOf(activeSection);
    if (currentIndex >= sectionOrder.length - 1) return null;
    const nextId = sectionOrder[currentIndex + 1];
    const nextSec = SECTIONS.find((s) => s.id === nextId);
    if (!nextSec) return null;

    return (
      <div className="pt-6 pb-2 border-t border-slate-800/80 flex flex-col sm:flex-row items-center justify-between gap-3 mt-8">
        <span className="text-xs text-slate-400">
          Следующий раздел: <b className="text-slate-200">{nextSec.title}</b>
        </span>
        <button
          type="button"
          onClick={goToNextSection}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-500 text-white shadow-md transition cursor-pointer"
        >
          <span>Далее</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    );
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 md:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="instruction-modal-title"
      data-testid="instruction-modal"
    >
      {/* Затемнение фона с эффектом размытия */}
      <div
        className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Окно инструкции */}
      <div className="relative z-10 w-full max-w-5xl h-[92vh] max-h-[880px] bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl flex flex-col overflow-hidden text-slate-100">
        {/* Верхняя шапка */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-800 bg-slate-950/70">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center text-white shadow-md shadow-blue-500/20 shrink-0">
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 id="instruction-modal-title" className="text-base sm:text-lg font-bold text-white tracking-tight">
                  Руководство пользователя
                </h2>
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-blue-950 text-blue-300 border border-blue-800/60">
                  СП 2.04.01-2020 / СН 2.04.02-2020
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Полное руководство по теплофизическому расчету, сохранению проектов, проверке нормативов и выгрузке отчетов
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              data-testid="instruction-modal-close"
              aria-label="Закрыть инструкцию"
              className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Тело модального окна: левое меню разделов + правая рабочая область */}
        <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-hidden">
          {/* Левое навигационное меню */}
          <aside className="w-full md:w-64 border-b md:border-b-0 md:border-r border-slate-800 bg-slate-950/50 p-3 flex md:flex-col gap-1 overflow-x-auto md:overflow-y-auto shrink-0 scrollbar-none">
            <div className="hidden md:block px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Содержание
            </div>
            {SECTIONS.map((sec) => {
              const Icon = sec.icon;
              const isActive = activeSection === sec.id;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => setActiveSection(sec.id)}
                  data-testid={`instruction-nav-${sec.id}`}
                  className={`flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition cursor-pointer shrink-0 md:w-full text-left ${
                    isActive
                      ? 'bg-blue-600 text-white shadow-md'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2 truncate">
                    <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-blue-400'}`} />
                    <span className="truncate">{sec.shortTitle}</span>
                  </span>
                  {sec.badge && (
                    <span
                      className={`hidden lg:inline-block text-[10px] px-1.5 py-0.5 rounded font-mono ${
                        isActive
                          ? 'bg-blue-800/80 text-blue-100'
                          : 'bg-slate-800 text-slate-400 border border-slate-700'
                      }`}
                    >
                      {sec.badge}
                    </span>
                  )}
                </button>
              );
            })}

            <div className="hidden md:block mt-auto pt-3 border-t border-slate-800/80 px-2 space-y-2">
              <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-2.5 text-[11px] text-slate-400 space-y-1">
                <div className="flex items-center gap-1.5 text-slate-300 font-semibold">
                  <BookOpen className="w-3.5 h-3.5 text-blue-400" />
                  <span>Всегда в Меню:</span>
                </div>
                <div className="text-[10px] text-slate-300">
                  Инструкция доступна в любой момент в боковом Меню.
                </div>
              </div>
            </div>
          </aside>

          {/* Правая часть: контент выбранного раздела */}
          <main ref={contentRef} className="flex-1 overflow-y-auto p-5 sm:p-7 space-y-6 text-sm leading-relaxed">
            {/* РАЗДЕЛ 1: Быстрый старт */}
            {activeSection === 'start' && (
              <div className="space-y-6" data-testid="instruction-content-start">
                <div>
                  <h3 className="text-lg font-bold text-white flex items-center gap-2">
                    <Sparkles className="w-5 h-5 text-amber-400" />
                    <span>Быстрый старт: Расчет курсовой работы за 3 шага</span>
                  </h3>
                  <p className="text-xs text-slate-400 mt-1">
                    Программный комплекс автоматизирует 100% вычислений курсовой работы по строительной теплофизике кафедры «Строительная физика» БНТУ по действующим нормам СП 2.04.01-2020 и СН 2.04.02-2020.
                  </p>
                </div>

                {/* ВАЖНОЕ ПРЕДУПРЕЖДЕНИЕ ПЕРЕД НАЖАТИЕМ «РАССЧИТАТЬ» */}
                <div
                  data-testid="instruction-precalc-warning"
                  className="bg-amber-950/50 border-2 border-amber-500/70 rounded-xl p-4 space-y-1.5 shadow-lg"
                >
                  <div className="flex items-center gap-2 text-amber-300 font-bold text-sm uppercase tracking-wide">
                    <AlertCircle className="w-5 h-5 text-amber-400 shrink-0" />
                    <span>ВНИМАНИЕ! Перед нажатием «Рассчитать» ВНИМАТЕЛЬНО проверьте все параметры</span>
                  </div>
                  <p className="text-xs text-amber-100/95 leading-relaxed">
                    Перед тем как нажать кнопку <b>«Рассчитать»</b>, обязательно и <b>ВНИМАТЕЛЬНО сверьте с вашим заданием ВСЕ исходные параметры</b>:
                    тип здания, город, этажность, шифры конструкций (стена, покрытие, ПТП, утеплитель, окно),
                    <b> параметры климата и микроклимата</b> (t<sub>х.5</sub>, t<sub>х.с</sub>, t<sub>н.от</sub>, z<sub>от</sub>, φ<sub>н.от</sub>, v<sub>ср</sub>, t<sub>в</sub>, φ<sub>в</sub>, условия эксплуатации А/Б),
                    а в разделе «Подвал» — размеры плана, отметки углов цоколя h₁…h₄, активные стены и характеристики инженерных сетей.
                  </p>
                  <p className="text-[11px] text-amber-200/85 leading-relaxed">
                    После нажатия <b>«Рассчитать»</b> шифр и геометрия подвала фиксируются за вашим ключом.
                    Для корректировки останутся открыты: толщина утеплителя, <b>пароизоляция</b> (её можно менять сколько угодно раз; при выявлении конденсации введите её вручную — предпочтительно задать <b>свою пароизоляцию</b>), длины контуров и подача/обратка сетей подвала, а также параметры воздухопроницаемости окон.
                  </p>
                  <div className="pt-1.5 mt-1 border-t border-amber-500/30 flex flex-wrap items-center gap-2 text-[11px] text-amber-100">
                    <span>
                      Если вы допустили <b>ошибку при вводе параметров</b> после нажатия «Рассчитать», обратитесь к администратору ({contact.fullName}):
                    </span>
                    <a
                      href={telegramUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-600/25 hover:bg-sky-600/40 text-sky-200 border border-sky-400/40 font-mono transition"
                    >
                      <span>Telegram: {contact.telegram}</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => setActiveSection('faq')}
                      className="inline-flex items-center gap-1 text-amber-300 hover:text-amber-200 underline underline-offset-2 font-medium cursor-pointer"
                    >
                      <span>Контакты в «Вопросы и ответы»</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {/* Шаг 1 */}
                  <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-2 flex flex-col justify-between">
                    <div className="space-y-2">
                      <div className="w-7 h-7 rounded-lg bg-blue-600/30 text-blue-400 font-bold flex items-center justify-center text-xs border border-blue-500/40">
                        1
                      </div>
                      <h4 className="font-bold text-white text-sm">Введите шифр или выберите пример</h4>
                      <p className="text-xs text-slate-400">
                        На вкладке «1. Исходные и шифр» введите шифр задания (например,{' '}
                        <code className="text-sky-300 bg-slate-900 px-1 py-0.5 rounded font-mono">
                          Жилое – Г27 – 12 – С11 – П3 – ПТП10 – У11 – О5
                        </code>
                        ) или выберите один из готовых типовых вариантов из выпадающего списка.
                      </p>
                    </div>
                  </div>

                  {/* Шаг 2 */}
                  <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-2 flex flex-col justify-between">
                    <div className="space-y-2">
                      <div className="w-7 h-7 rounded-lg bg-emerald-600/30 text-emerald-400 font-bold flex items-center justify-center text-xs border border-emerald-500/40">
                        2
                      </div>
                      <h4 className="font-bold text-white text-sm">Проверьте климат и разделы</h4>
                      <p className="text-xs text-slate-400">
                        Обязательно убедитесь в правильности параметров климата (город, температура зимы) и микроклимата (tв, φв). Проверьте вкладки: Наружная стена, График Фокина, Покрытие, Подполье (ПТП), Окна.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveSection('climate')}
                      className="inline-flex items-center gap-1.5 text-xs text-emerald-400 hover:text-emerald-300 font-medium pt-2 cursor-pointer"
                    >
                      <span>Перейти к разделу «Климат и микроклимат»</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Шаг 3 */}
                  <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-2 flex flex-col justify-between">
                    <div className="space-y-2">
                      <div className="w-7 h-7 rounded-lg bg-indigo-600/30 text-indigo-400 font-bold flex items-center justify-center text-xs border border-indigo-500/40">
                        3
                      </div>
                      <h4 className="font-bold text-white text-sm">Сохраните и выгрузите отчеты</h4>
                      <p className="text-xs text-slate-400">
                        Сохраните проект локально в браузере (IndexedDB), скачайте расчетную книгу Excel (.xlsx), пояснительную записку Word (.docx) с формулами OMML или скопируйте полилинии для AutoCAD.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveSection('export')}
                      className="inline-flex items-center gap-1.5 text-xs text-indigo-400 hover:text-indigo-300 font-medium pt-2 cursor-pointer"
                    >
                      <span>Перейти к разделу «Экспорт и отчеты»</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Расшифровка структуры шифра */}
                <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-2">
                  <h4 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-sky-400" />
                    <span>Структура шифра курсового задания БНТУ:</span>
                  </h4>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    <div className="bg-slate-900 p-2 rounded border border-slate-800">
                      <span className="text-slate-400 block text-[11px]">1. Назначение:</span>
                      <b className="text-sky-300">Жилое</b> (9 типов зданий)
                    </div>
                    <div className="bg-slate-900 p-2 rounded border border-slate-800">
                      <span className="text-slate-400 block text-[11px]">2. Город:</span>
                      <b className="text-sky-300">Г27</b> (Гродно, 31 город)
                    </div>
                    <div className="bg-slate-900 p-2 rounded border border-slate-800">
                      <span className="text-slate-400 block text-[11px]">3. Этажность:</span>
                      <b className="text-sky-300">12 этажей</b> (высота здания H)
                    </div>
                    <div className="bg-slate-900 p-2 rounded border border-slate-800">
                      <span className="text-slate-400 block text-[11px]">4. Наружная стена:</span>
                      <b className="text-sky-300">С11</b> (С1..С16)
                    </div>
                    <div className="bg-slate-900 p-2 rounded border border-slate-800">
                      <span className="text-slate-400 block text-[11px]">5. Покрытие:</span>
                      <b className="text-sky-300">П3</b> (П1..П16)
                    </div>
                    <div className="bg-slate-900 p-2 rounded border border-slate-800">
                      <span className="text-slate-400 block text-[11px]">6. Подполье:</span>
                      <b className="text-sky-300">ПТП10</b> (ПТП1..ПТП16)
                    </div>
                    <div className="bg-slate-900 p-2 rounded border border-slate-800">
                      <span className="text-slate-400 block text-[11px]">7. Утеплитель:</span>
                      <b className="text-sky-300">У11</b> (У1..У16)
                    </div>
                    <div className="bg-slate-900 p-2 rounded border border-slate-800">
                      <span className="text-slate-400 block text-[11px]">8. Окно:</span>
                      <b className="text-sky-300">О5</b> (О1..О10)
                    </div>
                  </div>
                </div>

                <div className="bg-blue-950/40 border border-blue-800/60 rounded-xl p-4 space-y-2">
                  <h4 className="text-xs font-semibold text-blue-300 uppercase tracking-wider flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-blue-400" />
                    <span>Мгновенный динамический перерасчет всей модели</span>
                  </h4>
                  <p className="text-xs text-slate-300">
                    При изменении любого параметра (шифра, города, толщины слоя, характеристик материалов, типа утеплителя, геометрии подвала или окон) программа мгновенно пересчитывает все связанные теплотехнические уравнения, сопротивления R, тепловой баланс, координаты для AutoCAD и структуру таблиц для выгрузки в Excel и Word без перезагрузки страницы.
                  </p>
                </div>

                <NextButton />
              </div>
            )}

            {/* РАЗДЕЛ 2: Проверка параметров климата и микроклимата (ОБЯЗАТЕЛЬНО) */}
            {activeSection === 'climate' && (
              <div className="space-y-6" data-testid="instruction-content-climate">
                <div>
                  <h3 className="text-lg font-bold text-white flex items-center gap-2">
                    <Thermometer className="w-5 h-5 text-rose-400" />
                    <span>Проверка параметров климата и микроклимата (Обязательно)</span>
                  </h3>
                  <p className="text-xs text-slate-400 mt-1">
                    Исходные параметры климата и микроклимата являются базой для всех теплотехнических расчетов. Проверьте их в первую очередь!
                  </p>
                </div>

                {/* Важность проверки */}
                <div className="bg-amber-950/30 border border-amber-600/50 rounded-xl p-4 space-y-2 text-xs text-amber-200">
                  <div className="flex items-center gap-2 font-bold text-amber-300 text-sm">
                    <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
                    <span>Почему это критически важно?</span>
                  </div>
                  <p>
                    От наружной температуры <b>t_н</b> и параметров отопительного периода напрямую зависят градусо-сутки <b>D_d</b>, требуемое сопротивление стен <b>R_тр</b> и санитарно-гигиенический минимум <b>R_мин</b>. От температуры помещения <b>t_в</b> и влажности <b>φ_в</b> зависят условия эксплуатации (<b>А</b> или <b>Б</b>), упругость водяного пара <b>E_в</b> и расчетная теплопроводность всех утеплителей (<b>λ_А</b> или <b>λ_Б</b>). Ошибка в исходных климатических данных приведет к неверному подбору толщины утеплителя.
                  </p>
                </div>

                {/* 1. Параметры наружного климата */}
                <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-3">
                  <div className="flex items-center gap-2 text-white font-bold text-sm border-b border-slate-800 pb-2">
                    <MapPin className="w-4 h-4 text-sky-400" />
                    <span>1. Климатические характеристики района строительства (СП 2.04.01-2020)</span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    <div className="bg-slate-900/80 p-3 rounded-lg border border-slate-800 space-y-1">
                      <div className="text-slate-400 font-semibold">Город строительства:</div>
                      <p className="text-slate-300">
                        Выбирается по шифру задания (например, Гродно, Минск, Брест, Витебск, Гомель, Могилев и др. — всего 31 город Беларуси).
                      </p>
                    </div>
                    <div className="bg-slate-900/80 p-3 rounded-lg border border-slate-800 space-y-1">
                      <div className="text-slate-400 font-semibold">Расчетная зимняя температура t_н (°C):</div>
                      <p className="text-slate-300">
                        Определяется по Таблице 6.3 СП 2.04.01-2020 в зависимости от тепловой инерции ограждения D (с обеспеченностью 0,92 для D &gt; 7; 0,94 для 4 &lt; D ≤ 7; 0,98 для 1,5 &lt; D ≤ 4).
                      </p>
                    </div>
                    <div className="bg-slate-900/80 p-3 rounded-lg border border-slate-800 space-y-1">
                      <div className="text-slate-400 font-semibold">Отопительный период (t_от и z_от):</div>
                      <p className="text-slate-300">
                        Средняя температура периода со среднесуточной температурой воздуха ≤ 8 °C (t_от) и его продолжительность в сутках (z_от).
                      </p>
                    </div>
                    <div className="bg-slate-900/80 p-3 rounded-lg border border-slate-800 space-y-1">
                      <div className="text-slate-400 font-semibold">Градусо-сутки отопительного периода D_d:</div>
                      <p className="text-slate-300">
                        Вычисляются по формуле: <code className="text-cyan-300 font-mono">D_d = (t_в − t_от) · z_от</code> (°C·сут). Служат основой нормирования R_тр по СН 2.04.02-2020.
                      </p>
                    </div>
                  </div>
                </div>

                {/* 2. Параметры внутреннего микроклимата */}
                <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-3">
                  <div className="flex items-center gap-2 text-white font-bold text-sm border-b border-slate-800 pb-2">
                    <Building2 className="w-4 h-4 text-emerald-400" />
                    <span>2. Параметры внутреннего микроклимата (СП 2.04.01-2020)</span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    <div className="bg-slate-900/80 p-3 rounded-lg border border-slate-800 space-y-1">
                      <div className="text-slate-400 font-semibold">Назначение здания:</div>
                      <p className="text-slate-300">
                        В программе заложены все 9 категорий (жилые здания, больницы, школы, детские сады, гостиницы, административные, склады, производственные).
                      </p>
                    </div>
                    <div className="bg-slate-900/80 p-3 rounded-lg border border-slate-800 space-y-1">
                      <div className="text-slate-400 font-semibold">Температура внутреннего воздуха t_в:</div>
                      <p className="text-slate-300">
                        Для жилых зданий нормативная t_в = +20 °C (для угловых комнат +22 °C; для школ +18..+21 °C; для больниц +20..+25 °C).
                      </p>
                    </div>
                    <div className="bg-slate-900/80 p-3 rounded-lg border border-slate-800 space-y-1">
                      <div className="text-slate-400 font-semibold">Относительная влажность φ_в (%):</div>
                      <p className="text-slate-300">
                        Нормативная влажность жилых комнат φ_в = 55% (влажностный режим помещения — нормальный).
                      </p>
                    </div>
                    <div className="bg-slate-900/80 p-3 rounded-lg border border-slate-800 space-y-1">
                      <div className="text-slate-400 font-semibold">Условия эксплуатации ограждений (А или Б):</div>
                      <p className="text-slate-300">
                        Для Беларуси (зона влажности нормальная) при сухом и нормальном микроклимате принимаются условия <b>А</b>. При влажном и мокром — условия <b>Б</b>.
                      </p>
                    </div>
                  </div>
                </div>

                {/* 3. Пошаговая инструкция: как проверить и как изменить */}
                <div className="bg-blue-950/40 border border-blue-800/60 rounded-xl p-4 space-y-3">
                  <div className="flex items-center gap-2 text-blue-300 font-bold text-sm">
                    <Sliders className="w-4 h-4 text-blue-400" />
                    <span>3. Как проверить и изменить параметры климата и микроклимата в приложении:</span>
                  </div>
                  <ol className="list-decimal list-inside space-y-2 text-xs text-slate-300 leading-normal">
                    <li>
                      <b className="text-white">Проверка на вкладке «1. Исходные и шифр»:</b> откройте вкладку 1 в главном окне программы и взгляните на карточки «Климатические характеристики» и «Параметры микроклимата». Убедитесь, что выбран правильный город и назначение здания.
                    </li>
                    <li>
                      <b className="text-white">Смена города:</b> в карточке города воспользуйтесь поисковой строкой или выберите населенный пункт из списка — климатические данные (t_н, t_от, z_от, ветер) обновятся автоматически.
                    </li>
                    <li>
                      <b className="text-white">Точная ручная настройка через кнопку «Параметры»:</b> нажмите кнопку <b className="text-indigo-300">«Параметры»</b> в верхней шапке приложения. В открывшемся окне:
                      <ul className="list-disc list-inside pl-4 pt-1 space-y-1 text-slate-300">
                        <li>
                          В блоке «Микроклимат помещения»: измените температуру t_в (например, на 21 °C), относительную влажность φ_в или зафиксируйте условия эксплуатации (А / Б).
                        </li>
                        <li>
                          В блоке «Климатические параметры»: выберите обеспеченность зимней температуры t_н (0,92, 0,94, 0,98 или абсолютный минимум) либо введите конкретную температуру t_н вручную в градусах Цельсия.
                        </li>
                        <li>
                          В блоке «Нормативные требования»: можно задать собственные нормативные коэффициенты или перепады температуры Δt_н.
                        </li>
                      </ul>
                    </li>
                    <li>
                      <b className="text-white">Мгновенный результат:</b> после изменения в окне «Параметры» закройте его — все результаты (стены, график Фокина, покрытие, подполье, окна) пересчитаются автоматически с учетом новых значений.
                    </li>
                  </ol>

                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => setActiveSection('overrides')}
                      className="inline-flex items-center gap-1.5 text-xs text-indigo-400 hover:text-indigo-300 font-medium cursor-pointer"
                    >
                      <span>Подробнее о тонкой настройке в разделе «Параметры»</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <NextButton />
              </div>
            )}

            {/* РАЗДЕЛ 3: Разделы курсовой работы */}
            {activeSection === 'sections' && (
              <div className="space-y-6" data-testid="instruction-content-sections">
                <div>
                  <h3 className="text-lg font-bold text-white flex items-center gap-2">
                    <Layers className="w-5 h-5 text-sky-400" />
                    <span>Подробное описание разделов курсовой работы</span>
                  </h3>
                  <p className="text-xs text-slate-400 mt-1">
                    Структура методики А. С. Шибеко (БНТУ) и нормативная база СП 2.04.01-2020 / СН 2.04.02-2020
                  </p>
                </div>

                <div className="space-y-4">
                  {/* Раздел 2: Стена */}
                  <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-2">
                    <div className="flex items-center gap-2">
                      <span className="w-6 h-6 rounded bg-emerald-900/60 text-emerald-300 text-xs font-mono font-bold flex items-center justify-center">2</span>
                      <h4 className="font-bold text-white text-sm">Теплотехнический расчет наружной стены</h4>
                    </div>
                    <p className="text-xs text-slate-300">
                      Выполняется расчет требуемого сопротивления теплопередаче <b>R_тр</b> (по таблице 7.1 СН 2.04.02-2020 в зависимости от D_d) и санитарно-гигиенического минимума <b>R_мин</b> по перепаду температур Δt_н. Вычисляется требуемая толщина утеплителя δ_ут с округлением в большую сторону до кратного 10 мм. Определяется фактическое сопротивление <b>R0ф</b> с учетом коэффициента теплотехнической однородности <b>r</b>.
                    </p>
                  </div>

                  {/* Влажностный режим Фокина */}
                  <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-2">
                    <div className="flex items-center gap-2">
                      <Droplets className="w-4 h-4 text-cyan-400" />
                      <h4 className="font-bold text-white text-sm">Влажностный режим ограждающих конструкций (метод В. Ф. Фокина)</h4>
                    </div>
                    <p className="text-xs text-slate-300">
                      Послойный расчет температур в сечении, определение максимальной упругости водяного пара <b>E(t)</b> по Таблице Е.1 (с точной линейной интерполяцией на шаге 0,1 °C) и парциального давления <b>e(x)</b> по сопротивлениям паропроницанию R_п. Строится график Фокина. Если линия e(x) не пересекает кривую E(x), конденсация водяного пара в толще ограждения исключена. Поддерживается расчет для Стены, Покрытия и Перекрытия над техподпольем (ПТП).
                    </p>
                  </div>

                  {/* Раздел 3: Покрытие */}
                  <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-2">
                    <div className="flex items-center gap-2">
                      <span className="w-6 h-6 rounded bg-amber-900/60 text-amber-300 text-xs font-mono font-bold flex items-center justify-center">3</span>
                      <h4 className="font-bold text-white text-sm">Теплотехнический расчет покрытия</h4>
                    </div>
                    <p className="text-xs text-slate-300">
                      Расчет железобетонного перекрытия (многопустотная плита с эквивалентной толщиной или сплошное ребро), уклонообразующего слоя из керамзитового гравия, пароизоляции, эффективного утеплителя и кровельного гидроизоляционного ковра. Нормативное сопротивление теплопередаче покрытия составляет R_тр ≥ 6,0 м²·°С/Вт.
                    </p>
                  </div>

                  {/* Раздел 4: Подполье и ПТП */}
                  <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-2">
                    <div className="flex items-center gap-2">
                      <span className="w-6 h-6 rounded bg-indigo-900/60 text-indigo-300 text-xs font-mono font-bold flex items-center justify-center">4</span>
                      <h4 className="font-bold text-white text-sm">Перекрытие над техподпольем (ПТП) и тепловой баланс подвала</h4>
                    </div>
                    <p className="text-xs text-slate-300">
                      Решение полного уравнения стационарного теплового баланса неотапливаемого техподполья (СП 2.04.01-2020 Приложение К.1): приток тепла от трубопроводов отопления и ГВС, теплопотери через пол 1-й и 2-й зон, цокольные стены и естественную вентиляцию. Программа рассчитывает <b>два баланса</b>: первый с нормативным минимумом R_мин.пер (для определения базовой температуры t_п1), второй — с фактическим утеплением перекрытия R0ф (для реальной эксплуатационной температуры t_п2). Доступно ручное изменение R_мин, геометрии (L × B) и воздухообмена.
                    </p>
                  </div>

                  {/* Раздел 5: Окна */}
                  <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-2">
                    <div className="flex items-center gap-2">
                      <span className="w-6 h-6 rounded bg-sky-900/60 text-sky-300 text-xs font-mono font-bold flex items-center justify-center">5</span>
                      <h4 className="font-bold text-white text-sm">Расчет оконных заполнений и воздухопроницаемости (Шибеко)</h4>
                    </div>
                    <p className="text-xs text-slate-300">
                      Поучастковый расчет приведенного сопротивления окна R_т.ок по зонам коробки, створок и стеклопакета (Таблица 6.2). Определение высоты здания H с учетом высоты цоколя h_цок и чердака. Расчет ветрового давления по СН 2.01.05-2019 с автоподбором типа местности (A, B, C) по городу и аэродинамическим коэффициентом c_н − c_п. Поэтажный расчет разности давлений Δp_i, воздухопроницаемости G_i (Таблица 6.3) и требуемого сопротивления воздухопроницанию R_в^тр (Таблица 6.4).
                    </p>
                  </div>
                </div>

                <NextButton />
              </div>
            )}

            {/* РАЗДЕЛ 4: Локальное сохранение работы и база проектов */}
            {activeSection === 'projects' && (
              <div className="space-y-6" data-testid="instruction-content-projects">
                <div>
                  <h3 className="text-lg font-bold text-white flex items-center gap-2">
                    <FolderOpen className="w-5 h-5 text-amber-400" />
                    <span>Локальное сохранение работы и база проектов (IndexedDB)</span>
                  </h3>
                  <p className="text-xs text-slate-400 mt-1">
                    Как сохранять свои варианты расчетов, предотвратить потерю данных и переносить проекты между компьютерами
                  </p>
                </div>

                {/* Преимущества локального хранилища */}
                <div className="bg-gradient-to-r from-amber-950/30 via-slate-900 to-blue-950/30 border border-amber-600/40 rounded-xl p-4 space-y-2 text-xs">
                  <div className="flex items-center gap-2 font-bold text-amber-300 text-sm">
                    <HardDrive className="w-4 h-4 text-amber-400 shrink-0" />
                    <span>100% приватность и автономность без интернета</span>
                  </div>
                  <p className="text-slate-300">
                    Все ваши расчеты, введенные параметры и созданные проекты сохраняются прямо во встроенную локальную базу данных вашего браузера — <b>IndexedDB</b>. Данные <b>не передаются на сторонние серверы</b>, не зависят от стабильности интернет-соединения и защищены от стирания при закрытии вкладки или перезагрузке страницы.
                  </p>
                </div>

                {/* Что сохраняется в проекте */}
                <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-3">
                  <h4 className="font-bold text-white text-xs uppercase tracking-wider flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    <span>Что именно сохраняется в вашем проекте:</span>
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-300">
                    <div className="flex items-start gap-2 bg-slate-900 p-2.5 rounded-lg border border-slate-800">
                      <span className="text-emerald-400 font-bold">•</span>
                      <span><b>Полный шифр задания:</b> город, тип здания, этажность, коды конструкций и материалов.</span>
                    </div>
                    <div className="flex items-start gap-2 bg-slate-900 p-2.5 rounded-lg border border-slate-800">
                      <span className="text-emerald-400 font-bold">•</span>
                      <span><b>Все ручные переопределения:</b> индивидуальные толщины слоев, коэффициенты λ и μ.</span>
                    </div>
                    <div className="flex items-start gap-2 bg-slate-900 p-2.5 rounded-lg border border-slate-800">
                      <span className="text-emerald-400 font-bold">•</span>
                      <span><b>Параметры техподполья:</b> размеры L × B, высота цоколя h_цок, диаметры теплосетей и n_а.</span>
                    </div>
                    <div className="flex items-start gap-2 bg-slate-900 p-2.5 rounded-lg border border-slate-800">
                      <span className="text-emerald-400 font-bold">•</span>
                      <span><b>Настройки окон:</b> выбранный тип местности (A/B/C) и аэродинамический коэффициент c_н − c_п.</span>
                    </div>
                    <div className="flex items-start gap-2 bg-slate-900 p-2.5 rounded-lg border border-slate-800 sm:col-span-2">
                      <span className="text-emerald-400 font-bold">•</span>
                      <span><b>Метаданные проекта:</b> имя студента, группа, пользовательские заметки к варианту и точное время сохранения.</span>
                    </div>
                  </div>
                </div>

                {/* Пошаговая инструкция сохранения и загрузки */}
                <div className="space-y-3">
                  <h4 className="font-bold text-white text-sm">Инструкция по работе с проектами в программе:</h4>

                  {/* Способ 1: Быстрое сохранение */}
                  <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3.5 space-y-1.5 text-xs">
                    <div className="flex items-center gap-2 font-semibold text-blue-300">
                      <Save className="w-4 h-4 text-blue-400" />
                      <span>1. Быстрое сохранение в 1 клик</span>
                    </div>
                    <p className="text-slate-300">
                      В верхнем правом углу главного окна нажмите кнопку <b className="text-white">«Меню»</b> и выберите пункт <b className="text-blue-300">«Сохранить текущий вариант»</b>. Приложение мгновенно запишет снимок расчета в базу данных и подтвердит сохранение анимацией конфетти и всплывающим уведомлением.
                    </p>
                  </div>

                  {/* Способ 2: База проектов */}
                  <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3.5 space-y-1.5 text-xs">
                    <div className="flex items-center gap-2 font-semibold text-amber-300">
                      <FolderOpen className="w-4 h-4 text-amber-400" />
                      <span>2. База проектов (Просмотр, переключение и заметки)</span>
                    </div>
                    <p className="text-slate-300">
                      В боковом <b className="text-white">«Меню»</b> выберите <b className="text-amber-300">«База проектов»</b>. В открывшемся окне отображается список всех сохраненных вариантов с удобным поиском. Вы можете:
                    </p>
                    <ul className="list-disc list-inside pl-3 space-y-1 text-slate-400">
                      <li>Загрузить любой ранее сохраненный расчет нажатием кнопки «Загрузить».</li>
                      <li>Задать осмысленное имя проекту (например, «Вариант 27 — Гродно для Иванова И.И.») и добавить комментарии.</li>
                      <li>Удалить устаревшие черновики кнопкой с иконкой корзины.</li>
                    </ul>
                  </div>

                  {/* Способ 3: Экспорт и импорт базы (JSON) */}
                  <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3.5 space-y-1.5 text-xs">
                    <div className="flex items-center gap-2 font-semibold text-emerald-300">
                      <Download className="w-4 h-4 text-emerald-400" />
                      <span>3. Перенос проектов на другой компьютер (Экспорт / Импорт JSON)</span>
                    </div>
                    <p className="text-slate-300">
                      В окне «База проектов» есть кнопки <b className="text-emerald-300">«Экспорт JSON»</b> и <b className="text-sky-300">«Импорт JSON»</b>. Вы можете выгрузить файл резервной копии со всеми вашими проектами на флешку или в облако, а затем на другом компьютере (дома или в университете) импортировать его обратно без потери данных.
                    </p>
                  </div>
                </div>

                <NextButton />
              </div>
            )}

            {/* РАЗДЕЛ 5: AutoCAD */}
            {activeSection === 'autocad' && (
              <div className="space-y-6" data-testid="instruction-content-autocad">
                <div>
                  <h3 className="text-lg font-bold text-white flex items-center gap-2">
                    <Compass className="w-5 h-5 text-cyan-400" />
                    <span>Построение графиков в AutoCAD за 10 секунд (ПОЛИЛИНИЯ)</span>
                  </h3>
                  <p className="text-xs text-slate-400 mt-1">
                    Генератор точных координат для построения графиков температур t(x), упругости водяного пара E(x) и парциального давления e(x) в среде AutoCAD
                  </p>
                </div>

                <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-3">
                  <h4 className="font-bold text-white text-sm">Пошаговый алгоритм переноса в AutoCAD:</h4>
                  <ol className="list-decimal list-inside space-y-2 text-xs text-slate-300">
                    <li>
                      Откройте вкладку <b className="text-white">«AutoCAD (графики)»</b> в приложении.
                    </li>
                    <li>
                      Выберите целевую конструкцию:{' '}
                      <b className="text-blue-400">Стена</b>,{' '}
                      <b className="text-amber-400">Покрытие</b> или{' '}
                      <b className="text-emerald-400">ПТП (перекрытие над техподпольем)</b>.
                    </li>
                    <li>
                      Выберите подходящий масштабный пресет (например, <code className="text-sky-300 font-mono">500 мм</code> или{' '}
                      <code className="text-sky-300 font-mono">ПТП 500</code>).
                    </li>
                    <li>
                      Нажмите кнопку <b className="text-sky-400">«Копировать t(x)»</b>,{' '}
                      <b className="text-rose-400">«Копировать E(x)»</b> или{' '}
                      <b className="text-blue-400">«Копировать e(x)»</b> — готовый набор координат будет скопирован в буфер обмена.
                    </li>
                    <li>
                      Перейдите в окно AutoCAD, введите в командную строку <code className="text-amber-300 font-mono">ПЛИН</code> (для русской версии) или{' '}
                      <code className="text-amber-300 font-mono">_PLINE</code> (для английской) и нажмите <kbd className="bg-slate-800 px-1.5 py-0.5 rounded text-white">Enter</kbd>.
                    </li>
                    <li>
                      Вставьте скопированный текст из буфера обмена (<kbd className="bg-slate-800 px-1.5 py-0.5 rounded text-white">Ctrl + V</kbd>) прямо в командную строку и нажмите <kbd className="bg-slate-800 px-1.5 py-0.5 rounded text-white">Enter</kbd>. Полилиния построится мгновенно!
                    </li>
                  </ol>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="bg-slate-950/50 border border-slate-800 rounded-xl p-3.5 space-y-1.5">
                    <div className="text-xs font-semibold text-white">Начало координат (#0,0)</div>
                    <p className="text-xs text-slate-400">
                      Точка X=0, Y=0 точно привязана к левому нижнему углу рамки сечения (внутренняя поверхность пола или штукатурки τ_в и нижняя граница шкалы).
                    </p>
                  </div>
                  <div className="bg-slate-950/50 border border-slate-800 rounded-xl p-3.5 space-y-1.5">
                    <div className="text-xs font-semibold text-white">Живые формулы в Excel</div>
                    <p className="text-xs text-slate-400">
                      На листе <b className="text-slate-200">AutoCAD_Графики</b> экспортируемой книги Excel все координаты формируются через динамические формулы SUBSTITUTE(ROUND(...)).
                    </p>
                  </div>
                </div>

                <NextButton />
              </div>
            )}

            {/* РАЗДЕЛ 6: Экспорт и отчеты */}
            {activeSection === 'export' && (
              <div className="space-y-6" data-testid="instruction-content-export">
                <div>
                  <h3 className="text-lg font-bold text-white flex items-center gap-2">
                    <FileSpreadsheet className="w-5 h-5 text-emerald-400" />
                    <span>Экспорт результатов в Excel, Word и PDF</span>
                  </h3>
                  <p className="text-xs text-slate-400 mt-1">
                    Программа генерирует полный комплект проектной и расчетной документации с оформлением по стандартам ЕСКД и ГОСТ
                  </p>
                </div>

                {/* Безопасность и авторизация */}
                <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-2 text-xs">
                  <div className="flex items-center gap-2 text-slate-200 font-bold text-sm">
                    <Lock className="w-4 h-4 text-amber-400 shrink-0" />
                    <span>Персональная защита расчетных файлов</span>
                  </div>
                  <p className="text-slate-300">
                    Экспорт расчетной книги Microsoft Excel (.xlsx) и расчетно-пояснительной записки Microsoft Word (.docx) защищен персональным паролем доступа. Это гарантирует защиту авторства расчетной модели и исключает случайное скачивание посторонними лицами. При нажатии на кнопку экспорта откроется модальное окно авторизации — введите ваш персональный пароль для подтверждения скачивания.
                  </p>
                </div>

                <div className="space-y-3">
                  <h4 className="font-bold text-white text-sm">Доступные форматы экспорта:</h4>

                  <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3.5 space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
                        <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
                        <span>Автономная расчетная книга Excel (.xlsx, 16 листов)</span>
                      </div>
                      <span className="text-[11px] text-emerald-400 font-mono">100% живые формулы</span>
                    </div>
                    <p className="text-xs text-slate-300">
                      Содержит сводные листы «Ввод_и_Итоги», «В_отчет» (сводные таблицы ГОСТ), «Формулы_расчета», подробные листы по стене, покрытию, подполью (ПТП), окнам, 6 нативных точечных диаграмм на листе «Графики_Шибеко» и таблицы координат для AutoCAD. Книга работает полностью автономно без макросов и сторонних надстроек.
                    </p>
                  </div>

                  <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3.5 space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-xs font-semibold text-indigo-300">
                        <FileText className="w-4 h-4 text-indigo-400" />
                        <span>Расчетно-пояснительная записка Word (.docx)</span>
                      </div>
                      <span className="text-[11px] text-indigo-300 font-mono">Формулы OMML</span>
                    </div>
                    <p className="text-xs text-slate-300">
                      Сформирована в соответствии со структурой пояснительных записок БНТУ: титульный лист, исходные данные, пошаговые вычисления с математическими уравнениями Word (OMML), таблицы по структуре «В_отчет» и 6 векторных чертежей конструкций.
                    </p>
                  </div>

                  <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3.5 space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-xs font-semibold text-blue-300">
                        <FileText className="w-4 h-4 text-blue-400" />
                        <span>Академический отчет PDF (ГОСТ 2.105-95)</span>
                      </div>
                      <span className="text-[11px] text-blue-300 font-mono">Штампы ЕСКД</span>
                    </div>
                    <p className="text-xs text-slate-300">
                      Полная постраничная верстка по ГОСТ 2.105-95 со штампами по форме 2 и 2а, точной нумерацией листов и чертежами высокого разрешения. Доступна прямая печать из браузера или сохранение многостраничного PDF-файла.
                    </p>
                  </div>
                </div>

                <NextButton />
              </div>
            )}

            {/* РАЗДЕЛ 7: Ручная настройка («Параметры») */}
            {activeSection === 'overrides' && (
              <div className="space-y-6" data-testid="instruction-content-overrides">
                <div>
                  <h3 className="text-lg font-bold text-white flex items-center gap-2">
                    <Sliders className="w-5 h-5 text-indigo-400" />
                    <span>Редактор «Параметры» (Тонкая настройка всех формул)</span>
                  </h3>
                  <p className="text-xs text-slate-400 mt-1">
                    Возможность гибко скорректировать любой расчетный коэффициент, толщину слоя или нормативное требование
                  </p>
                </div>

                <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-3">
                  <p className="text-xs text-slate-300">
                    Кнопка <b className="text-indigo-300">«Параметры»</b> в верхней панели открывает расширенный редактор переопределений, где можно:
                  </p>
                  <ul className="list-disc list-inside space-y-2 text-xs text-slate-300">
                    <li>Изменить толщины и коэффициенты теплопроводности λ и паропроницаемости μ любого слоя наружной стены, покрытия или перекрытия ПТП.</li>
                    <li>Выбрать или настроить параметры пароизоляции (включая современные материалы типа ilmax tezer V или ilmax 4630).</li>
                    <li>Ввести собственное нормируемое сопротивление R_тр или санитарно-гигиенический минимум R_мин.</li>
                    <li>Скорректировать температуру внутреннего воздуха t_в или влажность φ_в помещения.</li>
                    <li>Настроить параметры теплового баланса подвала: размеры L × B, высоту цоколя h_цок, диаметры теплосетей d_вн, воздухообмен n_а и коэффициент теплоотдачи α_н.п.</li>
                    <li>Задать собственный аэродинамический коэффициент c_н − c_п или переключить тип местности A/B/C для расчета окон.</li>
                  </ul>
                </div>

                <div className="bg-amber-950/30 border border-amber-800/50 rounded-xl p-3.5 text-xs text-amber-200">
                  <b>Подсказка:</b> Если в расчет внесены изменения вручную, кнопка «Параметры» подсвечивается янтарным индикатором, а в отчетах указываются фактически примененные значения. Нажатием одной кнопки «Сбросить параметры» можно в любой момент вернуть расчет к эталонным нормативным значениям по шифру.
                </div>

                <NextButton />
              </div>
            )}

            {/* РАЗДЕЛ 8: Частые вопросы (FAQ) */}
            {activeSection === 'faq' && (
              <div className="space-y-6" data-testid="instruction-content-faq">
                <div>
                  <h3 className="text-lg font-bold text-white flex items-center gap-2">
                    <HelpCircle className="w-5 h-5 text-emerald-400" />
                    <span>Частые вопросы и советы к защите курсовой</span>
                  </h3>
                  <p className="text-xs text-slate-400 mt-1">
                    Теоретические обоснования и ответы на популярные вопросы преподавателей на защите
                  </p>
                </div>

                <div className="space-y-4">
                  <div className="bg-gradient-to-r from-blue-950/60 via-slate-950/80 to-indigo-950/60 border border-blue-500/40 rounded-xl p-4 space-y-2.5">
                    <div className="flex items-center gap-2">
                      <div className="w-6 h-6 rounded-lg bg-blue-600 text-white flex items-center justify-center text-xs font-bold shrink-0">
                        1
                      </div>
                      <h4 className="font-bold text-white text-xs sm:text-sm">
                        Кто создал это приложение?
                      </h4>
                    </div>
                    <div className="text-xs text-slate-200 pl-8 space-y-2">
                      <p>
                        Автор и разработчик расчетного комплекса:{' '}
                        <b className="text-sky-300 font-semibold">{contact.fullName}</b>
                        {contact.groupName ? (
                          <>
                            , студент группы <b className="text-white font-mono">{contact.groupName}</b>
                          </>
                        ) : null}{' '}
                        ({contact.university}).
                      </p>
                      <p className="flex flex-wrap items-center gap-2 text-slate-300">
                        <span>Для связи, вопросов, предложений и исправления ошибок ввода:</span>
                        <a
                          href={telegramUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          data-testid="faq-author-telegram-link"
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-600/20 hover:bg-sky-600/30 text-sky-300 border border-sky-500/40 font-mono text-xs transition cursor-pointer"
                        >
                          <span>Telegram: {contact.telegram}</span>
                        </a>
                      </p>
                    </div>
                  </div>

                  <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-1.5">
                    <h4 className="font-bold text-white text-xs">
                      2. Почему фактическое R0ф отличается от термического сопротивления Rт?
                    </h4>
                    <p className="text-xs text-slate-300">
                      Потому что общее сопротивление теплопередаче R0ф учитывает сопротивление теплоотдаче внутренней поверхности (Rв = 1/αв = 1/8,7 ≈ 0,115) и наружной поверхности (Rн = 1/αн = 1/23 ≈ 0,043), а также коэффициент теплотехнической однородности r: R0ф = (Rв + Rт + Rн) · r. Термическое сопротивление Rт отражает только сумму слоев конструкции без учета теплоотдачи и мостиков холода.
                    </p>
                  </div>

                  <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-1.5">
                    <h4 className="font-bold text-white text-xs">
                      3. Как по графику Фокина доказывается отсутствие влагонакопления?
                    </h4>
                    <p className="text-xs text-slate-300">
                      По методу Фокина строится график распределения парциального давления водяного пара e(x) и упругости насыщенного водяного пара E(x) в масштабе сопротивлений паропроницанию Rп. Если линия e(x) везде лежит ниже кривой E(x) и не касается ее, выпадение конденсата в толще ограждения отсутствует, и влажностный режим конструкции считается обеспеченным.
                    </p>
                  </div>

                  <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-1.5">
                    <h4 className="font-bold text-white text-xs">
                      4. Зачем в техподполье считаются два тепловых баланса?
                    </h4>
                    <p className="text-xs text-slate-300">
                      Первый баланс рассчитывается при минимально допустимом санитарно-гигиеническом сопротивлении перекрытия R_мин.пер, чтобы определить минимально необходимую температуру подполья t_п1. Второй баланс выполняется уже с фактическим утеплением перекрытия (R0ф), что отражает реальный температурный режим техподполья t_п2 при эксплуатации с учетом утепления.
                    </p>
                  </div>

                  <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-1.5">
                    <h4 className="font-bold text-white text-xs">
                      5. Как восстановить исходный шифр задания?
                    </h4>
                    <p className="text-xs text-slate-300">
                      На вкладке «1. Исходные и шифр» выберите нужный пресет из выпадающего списка или введите шифр вручную. Если были внесены ручные переопределения, в окне «Параметры» нажмите кнопку «Сбросить параметры».
                    </p>
                  </div>

                  <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-1.5">
                    <h4 className="font-bold text-white text-xs">
                      6. Где сохраняются мои проекты?
                    </h4>
                    <p className="text-xs text-slate-300">
                      В боковом меню («Меню» → «База проектов») можно сохранять неограниченное количество вариантов расчета с заметками. Все данные надежно хранятся локально в вашем браузере (IndexedDB).
                    </p>
                  </div>
                </div>

                <div className="pt-6 pb-2 border-t border-slate-800/80 text-center text-xs text-slate-400">
                  Вы дошли до конца руководства. Нажмите кнопку ниже для закрытия (напоминание: эта инструкция всегда доступна в боковом <b className="text-slate-300">Меню</b>).
                </div>
              </div>
            )}
          </main>
        </div>

        {/* Нижний колонтитул модального окна с напоминанием */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-5 py-3 border-t border-slate-800 bg-slate-950/80 text-xs">
          <div className="flex items-center gap-2 text-blue-300 font-medium">
            <BookOpen className="w-4 h-4 text-blue-400 shrink-0" />
            <span>Напоминание: эта инструкция всегда доступна в боковом «Меню».</span>
          </div>

          <div className="flex items-center gap-3">
            <label className="hidden lg:flex items-center gap-1.5 cursor-pointer text-slate-400 text-[11px]">
              <input
                type="checkbox"
                checked={dontShowAgain}
                onChange={(e) => handleToggleDontShow(e.target.checked)}
                className="w-3.5 h-3.5 rounded border-slate-700 bg-slate-900 text-blue-600"
              />
              <span>Не открывать при запуске</span>
            </label>
            <button
              type="button"
              onClick={onClose}
              data-testid="instruction-modal-understood-btn"
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-500 text-white shadow-md shadow-blue-600/30 transition cursor-pointer"
            >
              Понятно, закрыть
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
