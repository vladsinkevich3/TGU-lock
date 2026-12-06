/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Интерактивный компонент расшифровки шифра и ввода параметров задания
 */

import React, { useState, useMemo } from 'react';
import {
  DecodedCipher,
  PDF_REFERENCE_CIPHER,
  parseTaskCipher,
  formatCipherString,
} from '../logic/decodeCipher';
import { CITIES_DATA, getCityClimate } from '../data/climate';
import { getSaturatedVaporPressure, getDewPoint } from '../data/normative';
import { WALL_CONSTRUCTIONS } from '../data/constructions';
import { ROOF_CONSTRUCTIONS } from '../data/constructions';
import { BASEMENT_CONSTRUCTIONS } from '../data/constructions';
import { INSULATION_VARIANTS } from '../data/insulation';
import { WINDOW_VARIANTS } from '../data/windows';
import { FullCourseworkCalculation } from '../logic/calculations';
import {
  BuildingTypeId,
  BUILDING_TYPES,
  getHumidityRegimeName,
} from '../data/buildingTypes';
import { Sparkles, Thermometer, Sliders, Search, Droplets, CheckCircle2, FileSpreadsheet, FileText, Download, Lock, KeyRound, Calculator, RotateCcw, AlertTriangle } from 'lucide-react';
import { NumericInput } from './NumericInput';

interface TaskCipherInputProps {
  cipher: DecodedCipher;
  draftCipher?: DecodedCipher;
  calc: FullCourseworkCalculation;
  onChangeCipher: (newCipher: DecodedCipher) => void;
  onChangeDraftCipher?: (newDraft: DecodedCipher) => void;
  onCommitCipher?: () => void;
  onResetDraftCipher?: () => void;
  onUpdateStudentInfo?: (patch: { studentName?: string; groupName?: string }) => void;
  isCipherLocked?: boolean;
  onOpenOverridesEditor?: () => void;
  onExportExcel?: () => void;
  onExportWord?: () => void;
  isCipherLicensed?: boolean;
  isBasementLicensed?: boolean;
  onRequireCipherLicense?: (message?: string) => void;
  onOpenLicenseModal?: () => void;
}

function getCipherSignature(c: DecodedCipher): string {
  return JSON.stringify({
    buildingType: c.buildingType,
    buildingTypeId: c.overrides?.buildingTypeId ?? c.buildingTypeId ?? '',
    cityCode: c.cityCode,
    floorsCount: c.floorsCount,
    wallCode: c.wallCode,
    roofCode: c.roofCode,
    basementCode: c.basementCode,
    insulationCode: c.insulationCode,
    windowCode: c.windowCode,
    operatingConditionMode: c.overrides?.operatingConditionMode ?? 'auto',
    operatingConditionOverride: c.overrides?.operatingConditionOverride ?? null,
    basementOperatingConditionMode: c.overrides?.basementOperatingConditionMode ?? 'auto',
    t_coldest_5days_092: c.overrides?.t_coldest_5days_092 ?? null,
    t_coldest_day_092: c.overrides?.t_coldest_day_092 ?? null,
    t_coldest_day_098: c.overrides?.t_coldest_day_098 ?? null,
    t_heating_period: c.overrides?.t_heating_period ?? null,
    duration_heating_period: c.overrides?.duration_heating_period ?? null,
    rh_heating_period: c.overrides?.rh_heating_period ?? null,
    wind_speed_winter: c.overrides?.wind_speed_winter ?? null,
    designTemperatureMode: c.overrides?.designTemperatureMode ?? 'auto',
    customDesignTemp: c.overrides?.customDesignTemp ?? null,
    t_indoor: c.overrides?.t_indoor ?? null,
    phi_indoor: c.overrides?.phi_indoor ?? null,
    rawCipher: c.rawCipher.trim(),
  });
}

export const TaskCipherInput: React.FC<TaskCipherInputProps> = ({
  cipher,
  draftCipher,
  calc,
  onChangeCipher,
  onChangeDraftCipher,
  onCommitCipher,
  onResetDraftCipher,
  onUpdateStudentInfo,
  isCipherLocked = false,
  onOpenOverridesEditor,
  onExportExcel,
  onExportWord,
  isCipherLicensed = true,
  isBasementLicensed = false,
  onRequireCipherLicense,
  onOpenLicenseModal,
}) => {
  const isWordLicensed = Boolean(isCipherLicensed && isBasementLicensed);
  const [citySearch, setCitySearch] = useState('');

  const activeDraft = draftCipher ?? cipher;
  const isCipherEditable = isCipherLicensed && !isCipherLocked;
  const hasPendingChanges = useMemo(
    () => isCipherLicensed && !isCipherLocked && getCipherSignature(activeDraft) !== getCipherSignature(cipher),
    [activeDraft, cipher, isCipherLicensed, isCipherLocked]
  );

  const draftBuildingTypeId: BuildingTypeId =
    activeDraft.overrides?.buildingTypeId ??
    activeDraft.buildingTypeId ??
    calc.internalConditions.buildingTypeId;

  const hasOverrides = Boolean(
    cipher.overrides &&
      Object.values(cipher.overrides).some((v) => v !== undefined && v !== null)
  );

  const filteredCities = useMemo(() => {
    const list = Object.values(CITIES_DATA);
    if (!citySearch.trim()) return list;
    const q = citySearch.toLowerCase().trim();
    return list.filter(
      (c) =>
        c.id.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        c.region.toLowerCase().includes(q) ||
        c.nearestStation.toLowerCase().includes(q)
    );
  }, [citySearch]);

  const displayCities = useMemo(() => {
    if (!activeDraft.cityCode || filteredCities.some((c) => c.id === activeDraft.cityCode)) {
      return filteredCities;
    }
    const currentCity = CITIES_DATA[activeDraft.cityCode];
    return currentCity ? [currentCity, ...filteredCities] : filteredCities;
  }, [filteredCities, activeDraft.cityCode]);

  const updateDraft = (next: DecodedCipher) => {
    if (onChangeDraftCipher) {
      onChangeDraftCipher(next);
    } else {
      onChangeCipher(next);
    }
  };

  // Проверка и защита изменения шифра в режиме примера и после фиксации расчета
  const guardAction = (message: string, action: () => void) => {
    if (!isCipherLicensed) {
      if (onRequireCipherLicense) {
        onRequireCipherLicense(message);
      }
      return;
    }
    if (isCipherLocked) {
      return;
    }
    action();
  };

  // Обработка текстового ввода шифра (в черновик — расчет не меняется до нажатия «Рассчитать»)
  const handleRawCipherChange = (val: string) => {
    guardAction('Для ввода собственного шифра задания требуется ключ активации расчёта по шифру.', () => {
      const parsed = parseTaskCipher(val);
      updateDraft({
        ...activeDraft,
        ...parsed,
        overrides: {
          ...activeDraft.overrides,
          buildingTypeId: parsed.buildingTypeId ?? activeDraft.overrides?.buildingTypeId,
          windowTerrainType: undefined,
        },
        rawCipher: val,
      });
    });
  };

  // Выбор пресета (в черновик — расчет не меняется до нажатия «Рассчитать»)
  const loadPreset = (preset: DecodedCipher) => {
    guardAction('Выбор готовых вариантов задания доступен после активации ключа расчёта по шифру.', () => {
      updateDraft({
        ...preset,
        studentName: activeDraft.studentName || preset.studentName,
        groupName: activeDraft.groupName || preset.groupName,
        overrides: {
          ...activeDraft.overrides,
          buildingTypeId: preset.buildingTypeId,
          t_indoor: undefined,
          phi_indoor: undefined,
          windowTerrainType: undefined,
        },
        rawCipher: formatCipherString(preset),
      });
    });
  };

  const handleCalculateClick = () => {
    if (!isCipherLicensed) {
      onRequireCipherLicense?.('Для выполнения расчёта по собственному шифру активируйте ключ доступа.');
      return;
    }
    if (isCipherLocked) return;
    if (onCommitCipher) {
      onCommitCipher();
    } else {
      onChangeCipher(activeDraft);
    }
  };

  return (
    <div className="space-y-6">
      {/* Баннер режима примера (демо-расчета), если ключ cipher не активирован */}
      {!isCipherLicensed && (
        <div
          data-testid="demo-mode-banner"
          className="bg-gradient-to-r from-amber-950/70 via-slate-900 to-blue-950/60 border border-amber-500/40 rounded-2xl p-4 sm:p-5 shadow-lg flex flex-col md:flex-row md:items-center justify-between gap-4"
        >
          <div className="flex items-start sm:items-center space-x-3.5">
            <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400 shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-white">Режим примера (ознакомительный расчет)</span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40">
                  ДЕМО
                </span>
              </div>
              <p className="text-xs text-slate-300 max-w-2xl leading-relaxed">
                Отображается готовый пример (Верхнедвинск Г15, 9 эт., С13–П9–ПТП2–У40–О18). Вы можете свободно изучать формулы, графики Фокина и AutoCAD, а также покрутить параметры в окне «Параметры». Для ввода своего шифра и экспорта активируйте ключ.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onRequireCipherLicense?.('Для ввода собственного шифра активируйте ключ расчёта по шифру.')}
            className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs shadow-md shadow-blue-950/50 transition flex items-center justify-center space-x-2 shrink-0 cursor-pointer"
          >
            <KeyRound className="w-4 h-4" />
            <span>Ввести ключ для шифра</span>
          </button>
        </div>
      )}

      {/* Баннер автономной книги Microsoft Excel (.xlsx) с 16 листами и экспорта в Microsoft Word (.docx) */}
      {onExportExcel && (
        <div className="bg-gradient-to-r from-emerald-950/70 via-slate-900 to-blue-950/60 border border-emerald-500/30 rounded-2xl p-5 shadow-lg">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-2">
              <div className="flex items-center space-x-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-600/20 border border-emerald-500/40 flex items-center justify-center shrink-0">
                  <FileSpreadsheet className="w-5 h-5 text-emerald-400" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-white">
                    Автономный калькулятор Microsoft Excel (.xlsx, 16 листов) и пояснительная записка Word (.docx)
                  </h2>
                  <p className="text-xs text-slate-300">
                    Скачайте расчетную книгу Excel (включая листы «В_отчет» и «Формулы_расчета», 6 графиков Шибеко с ПТП и AutoCAD) или готовую пояснительную записку Microsoft Word (.docx) с полным сохранением структуры таблиц из листа «В_отчет».
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 pt-1 text-[11px] text-slate-300">
                <span className="bg-slate-900/90 border border-slate-700/80 rounded-md px-2 py-0.5">Ввод_и_Итоги</span>
                <span className="bg-slate-900/90 border border-amber-700/70 text-amber-300 rounded-md px-2 py-0.5">В_отчет (таблицы ГОСТ)</span>
                <span className="bg-slate-900/90 border border-indigo-700/70 text-indigo-300 rounded-md px-2 py-0.5">Формулы_расчета</span>
                <span className="bg-slate-900/90 border border-slate-700/80 rounded-md px-2 py-0.5">Стена_Расчет + Покрытие_Расчет</span>
                <span className="bg-slate-900/90 border border-emerald-700/70 text-emerald-300 rounded-md px-2 py-0.5">Графики_Шибеко (6 графиков)</span>
                <span className="bg-slate-900/90 border border-cyan-700/70 text-cyan-300 rounded-md px-2 py-0.5">AutoCAD_Графики</span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={
                  isCipherLicensed
                    ? onExportExcel
                    : () => onRequireCipherLicense?.('Скачивание расчетной книги Excel доступно после активации ключа расчёта по шифру.')
                }
                className="px-4 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm shadow-lg shadow-emerald-950/50 transition flex items-center justify-center space-x-2 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Скачать Excel (.xlsx)</span>
                <Lock className="w-3.5 h-3.5 opacity-80" />
              </button>
              {onExportWord && (
                <button
                  type="button"
                  onClick={onExportWord}
                  title={
                    isWordLicensed
                      ? 'Оба ключа активны — скачивание Word (.docx) открыто без пароля'
                      : 'Скачивание Word (.docx) доступно по паролю или при активации обоих ключей (Шифр + Подвал)'
                  }
                  className="px-4 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-sm shadow-lg shadow-indigo-950/50 transition flex items-center justify-center space-x-2 cursor-pointer"
                >
                  <FileText className="w-4 h-4" />
                  <span>Скачать Word (.docx)</span>
                  {isWordLicensed ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300" />
                  ) : (
                    <Lock className="w-3.5 h-3.5 opacity-80" />
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Карточка пресетов и быстрого старта */}
      <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-5 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-4">
          <div className="flex items-center space-x-2">
            <Sparkles className="w-5 h-5 text-amber-400" />
            <h2 className="text-base font-semibold text-white">
              Быстрый выбор варианта или ввод шифра задания
            </h2>
          </div>
          <span className="text-xs text-slate-400">
            Формат шифра: [Тип] – [Город] – [Этажи] – [Стена] – [Покрытие] – [ПТП] – [Утеплитель] – [Окно]
          </span>
        </div>

        {/* Кнопки типовых пресетов и кнопка ручной корректировки */}
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div className={`flex flex-wrap gap-2 ${isCipherLocked ? 'opacity-50 pointer-events-none select-none' : ''}`}>
            <button
              type="button"
              disabled={isCipherLocked}
              onClick={() => loadPreset(PDF_REFERENCE_CIPHER)}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/40 transition flex items-center space-x-1.5 cursor-pointer"
            >
              <span>★ Пример PDF: Административное – Верхнедвинск (Г15), 9 эт. (С13-П9-ПТП2-У40-О18)</span>
            </button>
            <button
              onClick={() =>
                loadPreset({
                  rawCipher: 'Жилое – Г69 – 9 – С1 – П1 – ПТП1 – У1 – О1',
                  buildingType: 'Жилое',
                  cityCode: 'Г69',
                  floorsCount: 9,
                  wallCode: 'С1',
                  roofCode: 'П1',
                  basementCode: 'ПТП1',
                  insulationCode: 'У1',
                  windowCode: 'О1',
                  gradebookLastDigit: 1,
                  studentName: 'Иванов И. И.',
                  groupName: '110041-21',
                  academicYear: '2025/2026',
                })
              }
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition cursor-pointer"
            >
              <span>Минск (Г69), 9 эт.</span>
            </button>
            <button
              onClick={() =>
                loadPreset({
                  rawCipher: 'Жилое – Г12 – 5 – С5 – П2 – ПТП5 – У5 – О3',
                  buildingType: 'Жилое',
                  cityCode: 'Г12',
                  floorsCount: 5,
                  wallCode: 'С5',
                  roofCode: 'П2',
                  basementCode: 'ПТП5',
                  insulationCode: 'У5',
                  windowCode: 'О3',
                  gradebookLastDigit: 3,
                  studentName: 'Петров П. П.',
                  groupName: '110041-21',
                  academicYear: '2025/2026',
                })
              }
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition cursor-pointer"
            >
              <span>Брест (Г12), 5 эт.</span>
            </button>
            <button
              onClick={() =>
                loadPreset({
                  rawCipher: 'Жилое – Г18 – 10 – С10 – П3 – ПТП10 – У11 – О5',
                  buildingType: 'Жилое',
                  cityCode: 'Г18',
                  floorsCount: 10,
                  wallCode: 'С10',
                  roofCode: 'П3',
                  basementCode: 'ПТП10',
                  insulationCode: 'У11',
                  windowCode: 'О5',
                  gradebookLastDigit: 4,
                  studentName: 'Смирнов С. С.',
                  groupName: '110041-21',
                  academicYear: '2025/2026',
                })
              }
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition cursor-pointer"
            >
              <span>Витебск (Г18), 10 эт.</span>
            </button>
            <button
              onClick={() =>
                loadPreset({
                  rawCipher: 'Жилое – Г24 – 9 – С6 – П2 – ПТП6 – У6 – О4',
                  buildingType: 'Жилое',
                  cityCode: 'Г24',
                  floorsCount: 9,
                  wallCode: 'С6',
                  roofCode: 'П2',
                  basementCode: 'ПТП6',
                  insulationCode: 'У6',
                  windowCode: 'О4',
                  gradebookLastDigit: 7,
                  studentName: 'Кузнецов К. К.',
                  groupName: '110041-21',
                  academicYear: '2025/2026',
                })
              }
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition cursor-pointer"
            >
              <span>Гомель (Г24), 9 эт.</span>
            </button>
            <button
              onClick={() =>
                loadPreset({
                  rawCipher: 'Жилое – Г71 – 10 – С11 – П3 – ПТП10 – У11 – О5',
                  buildingType: 'Жилое',
                  cityCode: 'Г71',
                  floorsCount: 10,
                  wallCode: 'С11',
                  roofCode: 'П3',
                  basementCode: 'ПТП10',
                  insulationCode: 'У11',
                  windowCode: 'О5',
                  gradebookLastDigit: 8,
                  studentName: 'Могилевский М. М.',
                  groupName: '110041-21',
                  academicYear: '2025/2026',
                })
              }
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition cursor-pointer"
            >
              <span>Могилев (Г71), 10 эт.</span>
            </button>
            <button
              onClick={() =>
                loadPreset({
                  rawCipher: 'Общественное – Г69 – 6 – С3 – П2 – ПТП3 – У5 – О2',
                  buildingType: 'Общественное',
                  buildingTypeId: 'public',
                  cityCode: 'Г69',
                  floorsCount: 6,
                  wallCode: 'С3',
                  roofCode: 'П2',
                  basementCode: 'ПТП3',
                  insulationCode: 'У5',
                  windowCode: 'О2',
                  gradebookLastDigit: 2,
                  studentName: 'Сидоров С. С.',
                  groupName: '110041-21',
                  academicYear: '2025/2026',
                })
              }
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-emerald-950/40 hover:bg-emerald-900/50 text-emerald-300 border border-emerald-700/40 transition cursor-pointer"
            >
              <span>Общественное: Минск (Г69), 6 эт.</span>
            </button>
            <button
              onClick={() =>
                loadPreset({
                  rawCipher: 'Детский сад – Г27 – 3 – С8 – П1 – ПТП4 – У9 – О4',
                  buildingType: 'Детский сад',
                  buildingTypeId: 'kindergarten',
                  cityCode: 'Г27',
                  floorsCount: 3,
                  wallCode: 'С8',
                  roofCode: 'П1',
                  basementCode: 'ПТП4',
                  insulationCode: 'У9',
                  windowCode: 'О4',
                  gradebookLastDigit: 5,
                  studentName: 'Козлова А. В.',
                  groupName: '110041-21',
                  academicYear: '2025/2026',
                })
              }
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-amber-950/40 hover:bg-amber-900/50 text-amber-300 border border-amber-700/40 transition cursor-pointer"
            >
              <span>Детский сад: Гродно (Г27), 3 эт.</span>
            </button>
            <button
              onClick={() =>
                loadPreset({
                  rawCipher: 'Больница – Г12 – 4 – С11 – П3 – ПТП10 – У11 – О5',
                  buildingType: 'Больница',
                  buildingTypeId: 'hospital',
                  cityCode: 'Г12',
                  floorsCount: 4,
                  wallCode: 'С11',
                  roofCode: 'П3',
                  basementCode: 'ПТП10',
                  insulationCode: 'У11',
                  windowCode: 'О5',
                  gradebookLastDigit: 6,
                  studentName: 'Васильев В. В.',
                  groupName: '110041-21',
                  academicYear: '2025/2026',
                })
              }
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-rose-950/40 hover:bg-rose-900/50 text-rose-300 border border-rose-700/40 transition cursor-pointer"
            >
              <span>Больница: Брест (Г12), 4 эт.</span>
            </button>
            <button
              onClick={() =>
                loadPreset({
                  rawCipher: 'Производственное – Г28 – 2 – С2 – П1 – ПТП2 – У3 – О1',
                  buildingType: 'Производственное',
                  buildingTypeId: 'industrial',
                  cityCode: 'Г28',
                  floorsCount: 2,
                  wallCode: 'С2',
                  roofCode: 'П1',
                  basementCode: 'ПТП2',
                  insulationCode: 'У3',
                  windowCode: 'О1',
                  gradebookLastDigit: 9,
                  studentName: 'Николаев Н. Н.',
                  groupName: '110041-21',
                  academicYear: '2025/2026',
                })
              }
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-purple-950/40 hover:bg-purple-900/50 text-purple-300 border border-purple-700/40 transition cursor-pointer"
            >
              <span>Производственное: Дзержинск (Г28), 2 эт.</span>
            </button>
          </div>

          {onOpenOverridesEditor && (
            <button
              onClick={onOpenOverridesEditor}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition flex items-center space-x-1.5 cursor-pointer shadow-sm ${
                hasOverrides
                  ? 'bg-amber-600/20 text-amber-300 border-amber-500/40 hover:bg-amber-600/30'
                  : 'bg-indigo-600/20 text-indigo-300 border-indigo-500/40 hover:bg-indigo-600/30'
              }`}
              title="Открыть редактор всех расчетных параметров, слоев конструкций и нормативов"
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>{hasOverrides ? 'Редактор данных (есть правки)' : 'Редактировать все данные'}</span>
              {hasOverrides && (
                <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse ml-1" />
              )}
            </button>
          )}
        </div>

        {/* Текстовое поле для вставки строки шифра целиком */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
            <label className="block text-xs font-medium text-slate-300">
              Строка шифра (вставьте из задания или отредактируйте, затем нажмите «Рассчитать»):
            </label>
            {!isCipherLicensed ? (
              <span className="text-[11px] text-amber-400 flex items-center gap-1 font-medium">
                <Lock className="w-3 h-3" />
                <span>Только просмотр в демо-режиме</span>
              </span>
            ) : isCipherLocked ? (
              <span className="text-[11px] text-emerald-400 flex items-center gap-1 font-medium">
                <Lock className="w-3 h-3" />
                <span>Шифр зафиксирован после расчёта</span>
              </span>
            ) : hasPendingChanges ? (
              <span className="text-[11px] text-amber-300 flex items-center gap-1 font-semibold">
                <AlertTriangle className="w-3 h-3" />
                <span>Черновик изменён — расчёты обновятся после нажатия «Рассчитать»</span>
              </span>
            ) : null}
          </div>
          <div
            className="relative"
            onClick={
              !isCipherLicensed
                ? () =>
                    guardAction(
                      'Для ввода собственного шифра задания требуется ключ активации расчёта по шифру.',
                      () => {}
                    )
                : undefined
            }
          >
            <input
              type="text"
              data-testid="raw-cipher-input"
              value={activeDraft.rawCipher}
              onChange={(e) => handleRawCipherChange(e.target.value)}
              placeholder="Например: Жилое – Г27 – 12 – С11 – П3 – ПТП10 – У11 – О5"
              readOnly={!isCipherEditable}
              disabled={isCipherLocked}
              className={`w-full bg-slate-950 border rounded-xl px-4 py-2.5 text-sm text-white font-mono placeholder:text-slate-600 focus:outline-none transition ${
                !isCipherLicensed
                  ? 'border-amber-500/30 cursor-not-allowed opacity-90'
                  : isCipherLocked
                  ? 'border-emerald-600/50 cursor-not-allowed opacity-80 text-emerald-200'
                  : hasPendingChanges
                  ? 'border-amber-500/70 focus:ring-2 focus:ring-amber-500'
                  : 'border-slate-700 focus:ring-2 focus:ring-blue-500'
              }`}
            />
          </div>
        </div>

        {/* Панель кнопки «Рассчитать» и фиксации шифра */}
        <div className="mt-4 pt-4 border-t border-slate-800/80">
          {isCipherLocked ? (
            <div
              data-testid="cipher-locked-banner"
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-emerald-950/40 border border-emerald-500/40 rounded-xl px-4 py-3"
            >
              <div className="flex items-start sm:items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shrink-0">
                  <Lock className="w-4 h-4" />
                </div>
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-bold text-emerald-300 flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Расчёт выполнен — шифр зафиксирован
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-300">
                    Текущий шифр (<span className="font-mono text-white">{cipher.rawCipher}</span>) закреплён за вашим ключом и не может быть изменён. Толщину утеплителя и пароизоляцию можно свободно изменять на вкладках стены, покрытия и подвала.
                  </p>
                </div>
              </div>
              {onOpenLicenseModal && (
                <button
                  type="button"
                  onClick={onOpenLicenseModal}
                  className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium transition flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5 text-slate-400" />
                  <span>Управление ключом</span>
                </button>
              )}
            </div>
          ) : (
            <div
              className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl px-4 py-3 border ${
                hasPendingChanges
                  ? 'bg-amber-950/35 border-amber-500/50'
                  : 'bg-slate-950/70 border-slate-800'
              }`}
            >
              <div className="space-y-0.5">
                <div className="text-xs font-semibold text-white flex items-center gap-2 flex-wrap">
                  <span>
                    {hasPendingChanges
                      ? 'Есть нерассчитанные изменения шифра'
                      : 'Выберите шифр и нажмите «Рассчитать»'}
                  </span>
                  {hasPendingChanges && (
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40">
                      Не рассчитано
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-400">
                  Без нажатия кнопки «Рассчитать» расчёты во всех разделах не изменятся.{' '}
                  <span className="text-amber-300 font-semibold">
                    Перед нажатием ВНИМАТЕЛЬНО проверьте все параметры (шифр, климат и микроклимат ниже) — после расчёта шифр будет зафиксирован.
                  </span>
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {hasPendingChanges && onResetDraftCipher && (
                  <button
                    type="button"
                    data-testid="cipher-reset-draft-btn"
                    onClick={onResetDraftCipher}
                    className="px-3 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium transition flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Отменить правки</span>
                  </button>
                )}
                <button
                  type="button"
                  data-testid="cipher-calculate-btn"
                  onClick={handleCalculateClick}
                  className={`px-5 py-2.5 rounded-xl font-bold text-xs shadow-lg transition flex items-center justify-center gap-2 cursor-pointer ${
                    !isCipherLicensed
                      ? 'bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/40'
                      : hasPendingChanges
                      ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-950/60 ring-2 ring-emerald-400/40'
                      : 'bg-blue-600 hover:bg-blue-500 text-white shadow-blue-950/60'
                  }`}
                >
                  {isCipherLicensed ? (
                    <Calculator className="w-4 h-4" />
                  ) : (
                    <Lock className="w-4 h-4" />
                  )}
                  <span>Рассчитать</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Панель влажностного режима и условий эксплуатации (СП 2.04.01-2020) */}
      <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-4 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center space-x-2">
              <Droplets className="w-4 h-4 text-cyan-400" />
              <span className="text-xs font-semibold text-white uppercase tracking-wider">
                Влажностный режим помещения и условия эксплуатации ограждений (СП 2.04.01-2020)
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-slate-300">
              <span className="text-slate-400">Влажностный режим помещения (табл. 5.1):</span>
              <span className={`px-2 py-0.5 rounded text-xs font-semibold ${
                calc.internalConditions.humidityRegime === 'dry'
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                  : calc.internalConditions.humidityRegime === 'normal'
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                  : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
              }`}>
                {calc.internalConditions.humidityRegimeName} (при tв = {calc.internalConditions.t_v}°C, φв = {calc.internalConditions.phi_v}%)
              </span>

              <span className="text-slate-500">|</span>

              <span className="text-slate-400">Зона влажности:</span>
              <span className="text-slate-200 font-medium">Зона 2 (Нормальная)</span>

              <span className="text-slate-500">|</span>

              <span className="text-slate-400">Условия экспл. (табл. 5.2):</span>
              <span className={`px-2 py-0.5 rounded text-xs font-bold ${
                calc.internalConditions.exploitationConditions === 'А'
                  ? 'bg-amber-400/20 text-amber-300 border border-amber-400/40'
                  : 'bg-blue-400/20 text-blue-300 border border-blue-400/40'
              }`}>
                Стены/покр.: {calc.internalConditions.exploitationConditions}
              </span>
              <span
                className={`px-2 py-0.5 rounded text-xs font-bold ${
                  calc.internalConditions.basementExploitationConditions === 'А'
                    ? 'bg-teal-400/20 text-teal-300 border border-teal-400/40'
                    : 'bg-indigo-400/20 text-indigo-300 border border-indigo-400/40'
                }`}
                title="Примечание к табл. 5.2 СП 2.04.01-2020: при сухом и нормальном режимах для перекрытий над техподпольями (ПТП) принимаются условия А"
              >
                ПТП (прим. 5.2): {calc.internalConditions.basementExploitationConditions}
              </span>
            </div>
          </div>

          {/* Переключатель режима: Авто / Принудительно А / Принудительно Б */}
          <div className={`flex items-center gap-1.5 bg-slate-950 p-1.5 rounded-xl border border-slate-800 self-start lg:self-center ${isCipherLocked ? 'opacity-60' : ''}`}>
            <span className="text-[11px] text-slate-400 px-2 font-medium">Режим:</span>
            <button
              type="button"
              disabled={isCipherLocked}
              onClick={() => {
                guardAction('Для смены условий эксплуатации активируйте ключ расчёта по шифру.', () => {
                  const nextOverrides = {
                    ...activeDraft.overrides,
                    operatingConditionMode: 'auto' as const,
                    operatingConditionOverride: undefined,
                  };
                  updateDraft({ ...activeDraft, overrides: nextOverrides });
                });
              }}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium transition ${
                isCipherLocked ? 'cursor-not-allowed' : 'cursor-pointer'
              } ${
                !activeDraft.overrides?.operatingConditionMode || activeDraft.overrides?.operatingConditionMode === 'auto'
                  ? 'bg-blue-600 text-white shadow'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Авто по СП 2.04.01
            </button>
            <button
              type="button"
              disabled={isCipherLocked}
              onClick={() => {
                guardAction('Для смены условий эксплуатации активируйте ключ расчёта по шифру.', () => {
                  const nextOverrides = {
                    ...activeDraft.overrides,
                    operatingConditionMode: 'A' as const,
                    operatingConditionOverride: 'A' as const,
                  };
                  updateDraft({ ...activeDraft, overrides: nextOverrides });
                });
              }}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium transition ${
                isCipherLocked ? 'cursor-not-allowed' : 'cursor-pointer'
              } ${
                activeDraft.overrides?.operatingConditionMode === 'A'
                  ? 'bg-amber-600 text-white shadow'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Условия А (λА)
            </button>
            <button
              type="button"
              disabled={isCipherLocked}
              onClick={() => {
                guardAction('Для смены условий эксплуатации активируйте ключ расчёта по шифру.', () => {
                  const nextOverrides = {
                    ...activeDraft.overrides,
                    operatingConditionMode: 'B' as const,
                    operatingConditionOverride: 'B' as const,
                  };
                  updateDraft({ ...activeDraft, overrides: nextOverrides });
                });
              }}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium transition ${
                isCipherLocked ? 'cursor-not-allowed' : 'cursor-pointer'
              } ${
                activeDraft.overrides?.operatingConditionMode === 'B'
                  ? 'bg-indigo-600 text-white shadow'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Условия Б (λБ)
            </button>
          </div>
        </div>

        <div className="mt-2 pt-2 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-mono text-cyan-300 font-semibold">
              Eв(tв = {calc.internalConditions.t_v}°C) = {calc.internalConditions.E_v} Па
            </span>
            <span className="text-slate-600">→</span>
            <span className="font-mono text-emerald-300 font-semibold">
              eв = ({calc.internalConditions.phi_v}%/100)·Eв = {calc.internalConditions.e_v} Па
            </span>
            <span className="text-slate-600">|</span>
            <span className="font-mono text-amber-300 font-semibold">
              tр = {calc.internalConditions.dew_point} °C
            </span>
            <span className="text-slate-500">(табл. Е.1, линейная интерполяция)</span>
          </div>
          <span className="text-slate-500 font-mono">
            {calc.internalConditions.operatingConditionMode === 'auto'
              ? `Авто (${calc.internalConditions.exploitationConditions}: λут = ${
                  calc.internalConditions.exploitationConditions === 'А'
                    ? calc.wall.insulation.lambda_A
                    : calc.wall.insulation.lambda_B
                })`
              : `Принудительно Условия ${calc.internalConditions.exploitationConditions}`}
          </span>
        </div>
      </div>

      {/* Интерактивные селекторы по компонентам задания */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Тип здания */}
        <div
          className={`bg-slate-900/60 border rounded-xl p-4 transition ${
            !isCipherLicensed
              ? 'border-amber-500/30'
              : isCipherLocked
              ? 'border-emerald-700/40'
              : 'border-slate-800'
          }`}
          onClick={
            !isCipherLicensed
              ? () => guardAction('Для выбора типа здания активируйте ключ расчёта по шифру.', () => {})
              : undefined
          }
        >
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-xs font-medium text-slate-400 flex items-center gap-1.5">
              <span>Тип здания</span>
              {!isCipherEditable && (
                <Lock className={`w-3 h-3 ${!isCipherLicensed ? 'text-amber-400' : 'text-emerald-400'}`} />
              )}
            </label>
            <span className="text-[10px] text-blue-400 font-mono">СН 2.04.02</span>
          </div>
          <select
            data-testid="cipher-building-type-select"
            value={draftBuildingTypeId}
            disabled={!isCipherEditable}
            onChange={(e) => {
              const bTypeId = e.target.value as BuildingTypeId;
              const def = BUILDING_TYPES[bTypeId];
              const next = {
                ...activeDraft,
                buildingType: def.codeName,
                buildingTypeId: bTypeId,
                overrides: {
                  ...activeDraft.overrides,
                  buildingTypeId: bTypeId,
                  t_indoor: undefined,
                  phi_indoor: undefined,
                },
              };
              next.rawCipher = formatCipherString(next);
              updateDraft(next);
            }}
            className={`w-full bg-slate-950 border rounded-lg px-3 py-2 text-sm text-white focus:outline-none transition ${
              !isCipherEditable
                ? 'border-slate-800 opacity-80 cursor-not-allowed'
                : 'border-slate-700 focus:ring-2 focus:ring-blue-500'
            }`}
          >
            {Object.values(BUILDING_TYPES).map((bt) => (
              <option key={bt.id} value={bt.id}>
                {bt.codeName} (tв={bt.default_t_v}°C, φв={bt.default_phi_v}%, Rст={bt.R_norm_wall})
              </option>
            ))}
          </select>
          <p className="text-[11px] text-slate-400 mt-2 line-clamp-1" title={BUILDING_TYPES[draftBuildingTypeId]?.name}>
            {BUILDING_TYPES[draftBuildingTypeId]?.name ?? calc.internalConditions.buildingTypeName}
          </p>
        </div>

        {/* Город строительства */}
        <div
          className={`bg-slate-900/60 border rounded-xl p-4 transition ${
            !isCipherLicensed
              ? 'border-amber-500/30'
              : isCipherLocked
              ? 'border-emerald-700/40'
              : 'border-slate-800'
          }`}
          onClick={
            !isCipherLicensed
              ? () => guardAction('Для выбора пункта строительства активируйте ключ расчёта по шифру.', () => {})
              : undefined
          }
        >
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-xs font-medium text-slate-400 flex items-center gap-1.5">
              <span>Пункт строительства (Г1 – Г{Object.keys(CITIES_DATA).length})</span>
              {!isCipherEditable && (
                <Lock className={`w-3 h-3 ${!isCipherLicensed ? 'text-amber-400' : 'text-emerald-400'}`} />
              )}
            </label>
            <span className="text-[10px] text-slate-500 font-mono">
              {filteredCities.length} из {Object.keys(CITIES_DATA).length}
            </span>
          </div>

          <div className="relative mb-2">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2.5" />
            <input
              type="text"
              placeholder="Поиск города по шифру / названию..."
              value={citySearch}
              disabled={!isCipherEditable}
              onChange={(e) => setCitySearch(e.target.value)}
              className={`w-full bg-slate-950 border rounded-lg pl-8 pr-3 py-1.5 text-xs text-white placeholder:text-slate-600 focus:outline-none transition ${
                !isCipherEditable
                  ? 'border-slate-800 opacity-80 cursor-not-allowed'
                  : 'border-slate-800 focus:ring-1 focus:ring-blue-500'
              }`}
            />
          </div>

          <select
            data-testid="cipher-city-select"
            value={activeDraft.cityCode}
            disabled={!isCipherEditable}
            onChange={(e) => {
              const city = e.target.value;
              const nextOverrides = activeDraft.overrides
                ? {
                    ...activeDraft.overrides,
                    windowTerrainType: undefined,
                    t_coldest_5days_092: undefined,
                    t_coldest_day_092: undefined,
                    t_coldest_day_098: undefined,
                    t_heating_period: undefined,
                    duration_heating_period: undefined,
                    rh_heating_period: undefined,
                    wind_speed_winter: undefined,
                  }
                : undefined;
              const next = { ...activeDraft, cityCode: city, overrides: nextOverrides };
              next.rawCipher = formatCipherString(next);
              updateDraft(next);
            }}
            className={`w-full bg-slate-950 border rounded-lg px-3 py-2 text-sm text-white focus:outline-none transition ${
              !isCipherEditable
                ? 'border-slate-800 opacity-80 cursor-not-allowed'
                : 'border-slate-700 focus:ring-2 focus:ring-blue-500'
            }`}
          >
            {displayCities.map((c) => (
              <option key={c.id} value={c.id}>
                {c.id} — {c.name} ({c.region}, местность {c.defaultTerrainType})
              </option>
            ))}
          </select>
          <div className="text-[11px] text-slate-400 mt-2 flex justify-between">
            <span>tх.5 = {calc.climate.t_coldest_5days_092}°C, v = {calc.climate.wind_speed_winter} м/с</span>
            <span className="text-slate-500 font-mono text-[10px]">
              МС: {calc.climate.nearestStation} · Тип {calc.window.terrainType}
            </span>
          </div>
        </div>

        {/* Этажность здания */}
        <div
          className={`bg-slate-900/60 border rounded-xl p-4 transition ${
            !isCipherLicensed
              ? 'border-amber-500/30'
              : isCipherLocked
              ? 'border-emerald-700/40'
              : 'border-slate-800'
          }`}
          onClick={
            !isCipherLicensed
              ? () => guardAction('Для изменения этажности здания активируйте ключ расчёта по шифру.', () => {})
              : undefined
          }
        >
          <label className="text-xs font-medium text-slate-400 flex items-center justify-between mb-1.5">
            <span className="flex items-center gap-1.5">
              <span>Количество этажей (N)</span>
              {!isCipherEditable && (
                <Lock className={`w-3 h-3 ${!isCipherLicensed ? 'text-amber-400' : 'text-emerald-400'}`} />
              )}
            </span>
          </label>
          <NumericInput
            integer
            min={1}
            max={35}
            disabled={!isCipherEditable}
            data-testid="cipher-floors-input"
            aria-label="Количество этажей N"
            value={activeDraft.floorsCount}
            onChange={(v) => {
              if (v !== undefined) {
                const next = { ...activeDraft, floorsCount: Math.max(1, Math.min(35, v)) };
                next.rawCipher = formatCipherString(next);
                updateDraft(next);
              }
            }}
            className={`w-full bg-slate-950 border rounded-lg px-3 py-2 text-sm text-white focus:outline-none transition ${
              !isCipherEditable
                ? 'border-slate-800 opacity-80 cursor-not-allowed'
                : 'border-slate-700 focus:ring-2 focus:ring-blue-500'
            }`}
          />
          <p className="text-[11px] text-slate-500 mt-2">
            Высота здания (с учетом hцок={calc.window.h_plinth} м): {calc.window.H_building.toFixed(2)} м
          </p>
        </div>

        {/* Наружная стена (С1 - С30) */}
        <div
          className={`bg-slate-900/60 border rounded-xl p-4 transition ${
            !isCipherLicensed
              ? 'border-amber-500/30'
              : isCipherLocked
              ? 'border-emerald-700/40'
              : 'border-slate-800'
          }`}
          onClick={
            !isCipherLicensed
              ? () => guardAction('Для выбора конструкции стены активируйте ключ расчёта по шифру.', () => {})
              : undefined
          }
        >
          <label className="text-xs font-medium text-slate-400 flex items-center justify-between mb-1.5">
            <span className="flex items-center gap-1.5">
              <span>Конструкция стены (С1 – С30)</span>
              {!isCipherEditable && (
                <Lock className={`w-3 h-3 ${!isCipherLicensed ? 'text-amber-400' : 'text-emerald-400'}`} />
              )}
            </span>
          </label>
          <select
            data-testid="cipher-wall-select"
            value={activeDraft.wallCode}
            disabled={!isCipherEditable}
            onChange={(e) => {
              const w = e.target.value;
              const next = { ...activeDraft, wallCode: w };
              next.rawCipher = formatCipherString(next);
              updateDraft(next);
            }}
            className={`w-full bg-slate-950 border rounded-lg px-3 py-2 text-sm text-white focus:outline-none transition ${
              !isCipherEditable
                ? 'border-slate-800 opacity-80 cursor-not-allowed'
                : 'border-slate-700 focus:ring-2 focus:ring-blue-500'
            }`}
          >
            {Object.keys(WALL_CONSTRUCTIONS).map((k) => (
              <option key={k} value={k}>
                {k}: {WALL_CONSTRUCTIONS[k].typeName} (n={WALL_CONSTRUCTIONS[k].increasingFactor_n})
              </option>
            ))}
          </select>
          <p className="text-[11px] text-slate-500 mt-2 line-clamp-1">
            {WALL_CONSTRUCTIONS[activeDraft.wallCode]?.typeName ?? calc.wall.construction.typeName}
          </p>
        </div>

        {/* Совмещенное покрытие (П1 - П30) */}
        <div
          className={`bg-slate-900/60 border rounded-xl p-4 transition ${
            !isCipherLicensed
              ? 'border-amber-500/30'
              : isCipherLocked
              ? 'border-emerald-700/40'
              : 'border-slate-800'
          }`}
          onClick={
            !isCipherLicensed
              ? () => guardAction('Для выбора конструкции покрытия активируйте ключ расчёта по шифру.', () => {})
              : undefined
          }
        >
          <label className="text-xs font-medium text-slate-400 flex items-center justify-between mb-1.5">
            <span className="flex items-center gap-1.5">
              <span>Покрытие / перекрытие (П1 – П30)</span>
              {!isCipherEditable && (
                <Lock className={`w-3 h-3 ${!isCipherLicensed ? 'text-amber-400' : 'text-emerald-400'}`} />
              )}
            </span>
          </label>
          <select
            data-testid="cipher-roof-select"
            value={activeDraft.roofCode}
            disabled={!isCipherEditable}
            onChange={(e) => {
              const r = e.target.value;
              const next = { ...activeDraft, roofCode: r };
              next.rawCipher = formatCipherString(next);
              updateDraft(next);
            }}
            className={`w-full bg-slate-950 border rounded-lg px-3 py-2 text-sm text-white focus:outline-none transition ${
              !isCipherEditable
                ? 'border-slate-800 opacity-80 cursor-not-allowed'
                : 'border-slate-700 focus:ring-2 focus:ring-blue-500'
            }`}
          >
            {Object.keys(ROOF_CONSTRUCTIONS).map((k) => (
              <option key={k} value={k}>
                {k}: {ROOF_CONSTRUCTIONS[k].name}
              </option>
            ))}
          </select>
          <p className="text-[11px] text-slate-500 mt-2">
            Ж/б плита h={calc.roof.hollowCore.height} мм (d={calc.roof.hollowCore.voidDiameter} мм)
          </p>
        </div>

        {/* Перекрытие над техподпольем (ПТП1 - ПТП20) */}
        <div
          className={`bg-slate-900/60 border rounded-xl p-4 transition ${
            !isCipherLicensed
              ? 'border-amber-500/30'
              : isCipherLocked
              ? 'border-emerald-700/40'
              : 'border-slate-800'
          }`}
          onClick={
            !isCipherLicensed
              ? () => guardAction('Для выбора перекрытия техподполья активируйте ключ расчёта по шифру.', () => {})
              : undefined
          }
        >
          <label className="text-xs font-medium text-slate-400 flex items-center justify-between mb-1.5">
            <span className="flex items-center gap-1.5">
              <span>Техподполье (ПТП1 – ПТП20)</span>
              {!isCipherEditable && (
                <Lock className={`w-3 h-3 ${!isCipherLicensed ? 'text-amber-400' : 'text-emerald-400'}`} />
              )}
            </span>
          </label>
          <select
            data-testid="cipher-basement-select"
            value={activeDraft.basementCode}
            disabled={!isCipherEditable}
            onChange={(e) => {
              const b = e.target.value;
              const next = { ...activeDraft, basementCode: b };
              next.rawCipher = formatCipherString(next);
              updateDraft(next);
            }}
            className={`w-full bg-slate-950 border rounded-lg px-3 py-2 text-sm text-white focus:outline-none transition ${
              !isCipherEditable
                ? 'border-slate-800 opacity-80 cursor-not-allowed'
                : 'border-slate-700 focus:ring-2 focus:ring-blue-500'
            }`}
          >
            {Object.keys(BASEMENT_CONSTRUCTIONS).map((k) => (
              <option key={k} value={k}>
                {k}: {BASEMENT_CONSTRUCTIONS[k].name}
              </option>
            ))}
          </select>
          <p className="text-[11px] text-slate-500 mt-2">
            Активных сетей (СП Прил. К.1): {calc.basement.thermalBalance.networks.filter((n) => n.config.enabled).length} • R_min={calc.basement.R_required}
          </p>
        </div>

        {/* Утеплитель (У1 - У50) */}
        <div
          className={`bg-slate-900/60 border rounded-xl p-4 transition ${
            !isCipherLicensed
              ? 'border-amber-500/30'
              : isCipherLocked
              ? 'border-emerald-700/40'
              : 'border-slate-800'
          }`}
          onClick={
            !isCipherLicensed
              ? () => guardAction('Для выбора вида утеплителя активируйте ключ расчёта по шифру.', () => {})
              : undefined
          }
        >
          <label className="text-xs font-medium text-slate-400 flex items-center justify-between mb-1.5">
            <span className="flex items-center gap-1.5">
              <span>Вид утеплителя (У1 – У50)</span>
              {!isCipherEditable && (
                <Lock className={`w-3 h-3 ${!isCipherLicensed ? 'text-amber-400' : 'text-emerald-400'}`} />
              )}
            </span>
          </label>
          <select
            data-testid="cipher-insulation-select"
            value={activeDraft.insulationCode}
            disabled={!isCipherEditable}
            onChange={(e) => {
              const ins = e.target.value;
              const next = { ...activeDraft, insulationCode: ins };
              next.rawCipher = formatCipherString(next);
              updateDraft(next);
            }}
            className={`w-full bg-slate-950 border rounded-lg px-3 py-2 text-sm text-white focus:outline-none transition ${
              !isCipherEditable
                ? 'border-slate-800 opacity-80 cursor-not-allowed'
                : 'border-slate-700 focus:ring-2 focus:ring-blue-500'
            }`}
          >
            {Object.keys(INSULATION_VARIANTS).map((k) => (
              <option key={k} value={k}>
                {k}: {INSULATION_VARIANTS[k].name} ({INSULATION_VARIANTS[k].density} кг/м³, λ={INSULATION_VARIANTS[k].lambda_B})
              </option>
            ))}
          </select>
          <p className="text-[11px] text-slate-500 mt-2">
            {calc.internalConditions.exploitationConditions === 'А'
              ? `λА = ${calc.wall.insulation.lambda_A} Вт/(м·°С), sА = ${calc.wall.insulation.s_A}`
              : `λБ = ${calc.wall.insulation.lambda_B} Вт/(м·°С), sБ = ${calc.wall.insulation.s_B}`}
            {calc.internalConditions.basementExploitationConditions !== calc.internalConditions.exploitationConditions
              ? ` | ПТП (${calc.internalConditions.basementExploitationConditions}): λ = ${calc.basement.insulationLambda}`
              : ''}
          </p>
        </div>

        {/* Оконный блок (О1 - О44) */}
        <div
          className={`bg-slate-900/60 border rounded-xl p-4 md:col-span-2 transition ${
            !isCipherLicensed
              ? 'border-amber-500/30'
              : isCipherLocked
              ? 'border-emerald-700/40'
              : 'border-slate-800'
          }`}
          onClick={
            !isCipherLicensed
              ? () => guardAction('Для выбора оконного блока активируйте ключ расчёта по шифру.', () => {})
              : undefined
          }
        >
          <label className="text-xs font-medium text-slate-400 flex items-center justify-between mb-1.5">
            <span className="flex items-center gap-1.5">
              <span>Оконный блок (О1 – О44)</span>
              {!isCipherEditable && (
                <Lock className={`w-3 h-3 ${!isCipherLicensed ? 'text-amber-400' : 'text-emerald-400'}`} />
              )}
            </span>
          </label>
          <select
            data-testid="cipher-window-select"
            value={activeDraft.windowCode}
            disabled={!isCipherEditable}
            onChange={(e) => {
              const win = e.target.value;
              const next = { ...activeDraft, windowCode: win };
              next.rawCipher = formatCipherString(next);
              updateDraft(next);
            }}
            className={`w-full bg-slate-950 border rounded-lg px-3 py-2 text-sm text-white focus:outline-none transition ${
              !isCipherEditable
                ? 'border-slate-800 opacity-80 cursor-not-allowed'
                : 'border-slate-700 focus:ring-2 focus:ring-blue-500'
            }`}
          >
            {Object.keys(WINDOW_VARIANTS).map((k) => (
              <option key={k} value={k}>
                {k}: {WINDOW_VARIANTS[k].profileSystem} | {WINDOW_VARIANTS[k].glazingType} (Rнепр={WINDOW_VARIANTS[k].R_neopr}, Rсв={WINDOW_VARIANTS[k].R_sv})
              </option>
            ))}
          </select>
          <p className="text-[11px] text-slate-500 mt-2">
            {WINDOW_VARIANTS[activeDraft.windowCode]?.profileSystem ?? calc.window.windowDef.profileSystem}, стеклопакет {WINDOW_VARIANTS[activeDraft.windowCode]?.glazingType ?? calc.window.windowDef.glazingType}
          </p>
        </div>

        {/* Сведения о студенте (доступны для правки даже после фиксации шифра) */}
        <div
          className={`bg-slate-900/60 border rounded-xl p-4 md:col-span-2 transition ${
            !isCipherLicensed ? 'border-amber-500/30' : 'border-slate-800'
          }`}
          onClick={
            !isCipherLicensed
              ? () => guardAction('Для изменения данных студента активируйте ключ расчёта по шифру.', () => {})
              : undefined
          }
        >
          <label className="text-xs font-medium text-slate-400 flex items-center justify-between mb-1.5">
            <span className="flex items-center gap-1.5">
              <span>Студент и группа (для титульного листа и отчета)</span>
              {!isCipherLicensed && <Lock className="w-3 h-3 text-amber-400" />}
            </span>
          </label>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              placeholder="ФИО студента (напр. Заневский М. А.)"
              value={activeDraft.studentName || ''}
              disabled={!isCipherLicensed}
              onChange={(e) => {
                const studentName = e.target.value;
                if (onUpdateStudentInfo) {
                  onUpdateStudentInfo({ studentName });
                } else {
                  onChangeCipher({ ...cipher, studentName });
                }
              }}
              className={`bg-slate-950 border rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none transition ${
                !isCipherLicensed
                  ? 'border-slate-800 opacity-80 cursor-not-allowed'
                  : 'border-slate-700 focus:ring-2 focus:ring-blue-500'
              }`}
            />
            <input
              type="text"
              placeholder="Группа (напр. 110041-21)"
              value={activeDraft.groupName || ''}
              disabled={!isCipherLicensed}
              onChange={(e) => {
                const groupName = e.target.value;
                if (onUpdateStudentInfo) {
                  onUpdateStudentInfo({ groupName });
                } else {
                  onChangeCipher({ ...cipher, groupName });
                }
              }}
              className={`bg-slate-950 border rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none transition ${
                !isCipherLicensed
                  ? 'border-slate-800 opacity-80 cursor-not-allowed'
                  : 'border-slate-700 focus:ring-2 focus:ring-blue-500'
              }`}
            />
          </div>
        </div>
      </div>

      {/* Нижняя кнопка «Рассчитать» при наличии нерассчитанных изменений */}
      {hasPendingChanges && !isCipherLocked && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-amber-950/40 border border-amber-500/50 rounded-2xl p-4 shadow-lg">
          <div className="text-xs text-amber-200">
            <span className="font-bold">Черновик шифра:</span>{' '}
            <span className="font-mono text-white">{activeDraft.rawCipher}</span>
            <span className="block text-[11px] text-amber-300/80 mt-0.5">
              Нажмите «Рассчитать», чтобы применить изменения. После расчёта изменить шифр будет нельзя.
            </span>
          </div>
          <button
            type="button"
            onClick={handleCalculateClick}
            className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-lg transition flex items-center justify-center gap-2 shrink-0 cursor-pointer"
          >
            <Calculator className="w-4 h-4" />
            <span>Рассчитать</span>
          </button>
        </div>
      )}

      {/* Интерактивный редактор климата и микроклимата прямо на первой странице */}
      {(() => {
        const draftOv = activeDraft.overrides || {};
        const baseCity = getCityClimate(activeDraft.cityCode || 'Г27');
        const baseBType = BUILDING_TYPES[draftBuildingTypeId] ?? BUILDING_TYPES['residential'];

        const valT5 = draftOv.t_coldest_5days_092 ?? baseCity.t_coldest_5days_092;
        const valTd92 = draftOv.t_coldest_day_092 ?? baseCity.t_coldest_day_092;
        const valTd98 = draftOv.t_coldest_day_098 ?? baseCity.t_coldest_day_098;
        const valT3 = +((valTd92 + valT5) / 2).toFixed(1);
        const valWind = draftOv.wind_speed_winter ?? baseCity.wind_speed_winter;
        const valTHeat = draftOv.t_heating_period ?? baseCity.t_heating_period;
        const valZHeat = draftOv.duration_heating_period ?? baseCity.duration_heating_period;
        const valRhHeat = draftOv.rh_heating_period ?? baseCity.rh_heating_period;

        const valTv = draftOv.t_indoor ?? baseBType.default_t_v;
        const valPhiv = draftOv.phi_indoor ?? baseBType.default_phi_v;
        const previewEv = getSaturatedVaporPressure(valTv);
        const previewev = +((valPhiv / 100) * previewEv).toFixed(2);
        const previewDew = getDewPoint(previewev);
        const previewDd = Math.round((valTv - valTHeat) * valZHeat);

        const hasClimateOv =
          draftOv.t_coldest_5days_092 !== undefined ||
          draftOv.t_coldest_day_092 !== undefined ||
          draftOv.t_coldest_day_098 !== undefined ||
          draftOv.wind_speed_winter !== undefined ||
          draftOv.t_heating_period !== undefined ||
          draftOv.duration_heating_period !== undefined ||
          draftOv.rh_heating_period !== undefined;

        const hasMicroOv =
          draftOv.t_indoor !== undefined ||
          draftOv.phi_indoor !== undefined ||
          (draftOv.basementOperatingConditionMode !== undefined &&
            draftOv.basementOperatingConditionMode !== 'auto');

        const patchClimateMicro = (patch: Partial<NonNullable<DecodedCipher['overrides']>>) => {
          guardAction(
            'Для изменения параметров климата и микроклимата активируйте ключ расчёта по шифру.',
            () => {
              const nextOv: Record<string, unknown> = { ...(activeDraft.overrides || {}) };
              for (const [k, v] of Object.entries(patch)) {
                if (v === undefined || v === null || (typeof v === 'number' && isNaN(v))) {
                  delete nextOv[k];
                } else {
                  nextOv[k] = v;
                }
              }
              updateDraft({
                ...activeDraft,
                overrides: Object.keys(nextOv).length > 0 ? nextOv : undefined,
              });
            }
          );
        };

        return (
          <div
            data-testid="task-climate-microclimate-card"
            className={`bg-slate-900/60 border rounded-2xl p-5 space-y-4 transition ${
              !isCipherLicensed
                ? 'border-amber-500/30'
                : isCipherLocked
                ? 'border-emerald-700/40'
                : 'border-slate-800'
            }`}
            onClick={
              !isCipherLicensed
                ? () =>
                    guardAction(
                      'Для изменения параметров климата и микроклимата активируйте ключ расчёта по шифру.',
                      () => {}
                    )
                : undefined
            }
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
              <div>
                <h3 className="text-sm font-semibold text-white flex items-center gap-2 flex-wrap">
                  <Thermometer className="w-4 h-4 text-blue-400 shrink-0" />
                  <span>Параметры климата и микроклимата (г. {baseCity.name} / {baseBType.codeName})</span>
                  {!isCipherEditable && (
                    <Lock className={`w-3.5 h-3.5 ${!isCipherLicensed ? 'text-amber-400' : 'text-emerald-400'}`} />
                  )}
                  {(hasClimateOv || hasMicroOv) && (
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-cyan-950 text-cyan-300 border border-cyan-700/50">
                      изменено вручную
                    </span>
                  )}
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {isCipherEditable
                    ? 'Проверьте и при необходимости скорректируйте значения по вашему заданию прямо здесь, затем нажмите «Рассчитать».'
                    : isCipherLocked
                    ? 'Зафиксировано вместе с расчётом. При необходимости корректировки обратитесь к администратору.'
                    : 'Активируйте ключ на шифр, чтобы редактировать параметры климата и микроклимата.'}
                </p>
              </div>
              {isCipherEditable && (hasClimateOv || hasMicroOv) && (
                <button
                  type="button"
                  onClick={() =>
                    patchClimateMicro({
                      t_coldest_5days_092: undefined,
                      t_coldest_day_092: undefined,
                      t_coldest_day_098: undefined,
                      wind_speed_winter: undefined,
                      t_heating_period: undefined,
                      duration_heating_period: undefined,
                      rh_heating_period: undefined,
                      t_indoor: undefined,
                      phi_indoor: undefined,
                      basementOperatingConditionMode: undefined,
                    })
                  }
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-medium flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Сбросить к нормативным</span>
                </button>
              )}
            </div>

            {/* Наружный климат */}
            <div className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-sky-300 flex items-center justify-between">
                <span>Наружный климат района строительства (СП 2.04.01-2020)</span>
                <span className="font-mono text-slate-500 normal-case">МС: {baseCity.nearestStation}</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5 text-xs font-mono">
                <div className="bg-slate-950/70 p-2.5 rounded-xl border border-slate-800 space-y-1">
                  <label className="text-[10px] font-sans text-slate-400 block">tх.5 (0.92), °C</label>
                  <NumericInput
                    allowEmpty
                    disabled={!isCipherEditable}
                    data-testid="task-climate-t5"
                    value={valT5}
                    onChange={(v) => patchClimateMicro({ t_coldest_5days_092: v })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white text-xs outline-none focus:border-blue-500 disabled:opacity-70 disabled:cursor-not-allowed"
                  />
                  <span className="text-[9px] font-sans text-slate-500 block">D &gt; 7</span>
                </div>
                <div className="bg-slate-950/70 p-2.5 rounded-xl border border-slate-800 space-y-1">
                  <label className="text-[10px] font-sans text-slate-400 block">tх.с (0.92), °C</label>
                  <NumericInput
                    allowEmpty
                    disabled={!isCipherEditable}
                    data-testid="task-climate-td92"
                    value={valTd92}
                    onChange={(v) => patchClimateMicro({ t_coldest_day_092: v })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white text-xs outline-none focus:border-blue-500 disabled:opacity-70 disabled:cursor-not-allowed"
                  />
                  <span className="text-[9px] font-sans text-slate-500 block">1.5&lt;D≤4</span>
                </div>
                <div className="bg-slate-950/70 p-2.5 rounded-xl border border-slate-800 space-y-1">
                  <label className="text-[10px] font-sans text-slate-400 block">tх.с (0.98), °C</label>
                  <NumericInput
                    allowEmpty
                    disabled={!isCipherEditable}
                    data-testid="task-climate-td98"
                    value={valTd98}
                    onChange={(v) => patchClimateMicro({ t_coldest_day_098: v })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white text-xs outline-none focus:border-blue-500 disabled:opacity-70 disabled:cursor-not-allowed"
                  />
                  <span className="text-[9px] font-sans text-slate-500 block">D ≤ 1.5</span>
                </div>
                <div className="bg-slate-950/40 p-2.5 rounded-xl border border-slate-800/70 space-y-1">
                  <span className="text-[10px] font-sans text-slate-400 block">tх.3 (авто), °C</span>
                  <div className="px-2 py-1 rounded-lg bg-slate-900/60 border border-slate-800 text-amber-300 font-bold text-xs">
                    {valT3} °C
                  </div>
                  <span className="text-[9px] font-sans text-slate-500 block">4&lt;D≤7</span>
                </div>
                <div className="bg-slate-950/70 p-2.5 rounded-xl border border-slate-800 space-y-1">
                  <label className="text-[10px] font-sans text-slate-400 block">tн.от, °C</label>
                  <NumericInput
                    allowEmpty
                    disabled={!isCipherEditable}
                    data-testid="task-climate-theat"
                    value={valTHeat}
                    onChange={(v) => patchClimateMicro({ t_heating_period: v })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white text-xs outline-none focus:border-blue-500 disabled:opacity-70 disabled:cursor-not-allowed"
                  />
                  <span className="text-[9px] font-sans text-slate-500 block">Ср. отоп.</span>
                </div>
                <div className="bg-slate-950/70 p-2.5 rounded-xl border border-slate-800 space-y-1">
                  <label className="text-[10px] font-sans text-slate-400 block">zот, сут</label>
                  <NumericInput
                    allowEmpty
                    integer
                    min={1}
                    max={365}
                    disabled={!isCipherEditable}
                    data-testid="task-climate-zheat"
                    value={valZHeat}
                    onChange={(v) => patchClimateMicro({ duration_heating_period: v })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white text-xs outline-none focus:border-blue-500 disabled:opacity-70 disabled:cursor-not-allowed"
                  />
                  <span className="text-[9px] font-sans text-slate-500 block">Длит. отоп.</span>
                </div>
                <div className="bg-slate-950/70 p-2.5 rounded-xl border border-slate-800 space-y-1">
                  <label className="text-[10px] font-sans text-slate-400 block">φн.от, %</label>
                  <NumericInput
                    allowEmpty
                    integer
                    min={1}
                    max={100}
                    disabled={!isCipherEditable}
                    data-testid="task-climate-rhheat"
                    value={valRhHeat}
                    onChange={(v) => patchClimateMicro({ rh_heating_period: v })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white text-xs outline-none focus:border-blue-500 disabled:opacity-70 disabled:cursor-not-allowed"
                  />
                  <span className="text-[9px] font-sans text-slate-500 block">Влажн. нар.</span>
                </div>
                <div className="bg-slate-950/70 p-2.5 rounded-xl border border-slate-800 space-y-1">
                  <label className="text-[10px] font-sans text-slate-400 block">Ветер vср, м/с</label>
                  <NumericInput
                    allowEmpty
                    min={0}
                    max={30}
                    disabled={!isCipherEditable}
                    data-testid="task-climate-wind"
                    value={valWind}
                    onChange={(v) => patchClimateMicro({ wind_speed_winter: v })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white text-xs outline-none focus:border-blue-500 disabled:opacity-70 disabled:cursor-not-allowed"
                  />
                  <span className="text-[9px] font-sans text-slate-500 block">Январь</span>
                </div>
              </div>
            </div>

            {/* Внутренний микроклимат */}
            <div className="space-y-2 pt-2 border-t border-slate-800/70">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
                Внутренний микроклимат помещения
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
                <div className="bg-slate-950/70 p-2.5 rounded-xl border border-cyan-800/40 space-y-1 font-mono">
                  <label className="text-[10px] font-sans text-slate-300 block">Температура tв, °C</label>
                  <NumericInput
                    allowEmpty
                    min={-10}
                    max={50}
                    disabled={!isCipherEditable}
                    data-testid="task-micro-tv"
                    value={valTv}
                    onChange={(v) => patchClimateMicro({ t_indoor: v })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white text-xs outline-none focus:border-cyan-500 disabled:opacity-70 disabled:cursor-not-allowed"
                  />
                  <span className="text-[9px] font-sans text-slate-500 block">
                    норма: {baseBType.default_t_v} °C
                  </span>
                </div>
                <div className="bg-slate-950/70 p-2.5 rounded-xl border border-cyan-800/40 space-y-1 font-mono">
                  <label className="text-[10px] font-sans text-slate-300 block">Влажность φв, %</label>
                  <NumericInput
                    allowEmpty
                    min={5}
                    max={100}
                    disabled={!isCipherEditable}
                    data-testid="task-micro-phiv"
                    value={valPhiv}
                    onChange={(v) => patchClimateMicro({ phi_indoor: v })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white text-xs outline-none focus:border-cyan-500 disabled:opacity-70 disabled:cursor-not-allowed"
                  />
                  <span className="text-[9px] font-sans text-slate-500 block">
                    норма: {baseBType.default_phi_v}%
                  </span>
                </div>
                <div className="bg-slate-950/70 p-2.5 rounded-xl border border-slate-800 space-y-1">
                  <span className="text-[10px] text-teal-300 block">Условия ПТП (прим. 5.2)</span>
                  <div className="grid grid-cols-3 gap-1">
                    {(['auto', 'A', 'B'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        disabled={!isCipherEditable}
                        onClick={() =>
                          patchClimateMicro({
                            basementOperatingConditionMode: m === 'auto' ? undefined : m,
                          })
                        }
                        className={`py-1 rounded text-[10px] font-semibold border transition ${
                          !isCipherEditable ? 'cursor-not-allowed opacity-70' : 'cursor-pointer'
                        } ${
                          (draftOv.basementOperatingConditionMode ?? 'auto') === m
                            ? 'bg-teal-600 text-white border-teal-500'
                            : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                        }`}
                      >
                        {m === 'auto' ? 'Авто' : m === 'A' ? 'А' : 'Б'}
                      </button>
                    ))}
                  </div>
                  <span className="text-[9px] text-slate-500 block">λ утеплителя ПТП</span>
                </div>
                <div className="bg-slate-950/50 p-2.5 rounded-xl border border-cyan-800/40">
                  <span className="text-[10px] text-slate-400 block">Насыщ. пар Eв / eв</span>
                  <span className="text-sm font-bold text-cyan-300 font-mono block mt-1">
                    {previewEv} / {previewev} Па
                  </span>
                  <span className="text-[9px] text-slate-500 block">
                    tв={valTv}°C, φв={valPhiv}%
                  </span>
                </div>
                <div className="bg-slate-950/50 p-2.5 rounded-xl border border-slate-800/60">
                  <span className="text-[10px] text-slate-400 block">Точка росы tр</span>
                  <span className="text-sm font-bold text-emerald-400 font-mono block mt-1">
                    {previewDew} °C
                  </span>
                  <span className="text-[9px] text-slate-500 block">Табл. Е.1 СП</span>
                </div>
                <div className="bg-slate-950/50 p-2.5 rounded-xl border border-slate-800/60">
                  <span className="text-[10px] text-slate-400 block">ГСОП (Dd)</span>
                  <span className="text-sm font-bold text-white font-mono block mt-1">
                    {previewDd} °C·сут
                  </span>
                  <span className="text-[9px] text-slate-500 block">(tв − tн.от)·zот</span>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
