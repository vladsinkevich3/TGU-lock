/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Раздел 4: Теплотехнический расчет технического подполья / подвала (СП 2.04.01-2020 Прил. К.1 и ПТП)
 */

import React, { useMemo } from 'react';
import { FullCourseworkCalculation } from '../logic/calculations';
import {
  DecodedCipher,
  CalculationOverrides,
  BasementPlanOverride,
  BasementNetworkConfig,
  BasementActiveWalls,
  BasementCornerHeights,
  Zone1WallHeightMode,
} from '../logic/decodeCipher';
import { BASEMENT_VB_PLACEMENTS } from '../data/vaporBarriers';
import {
  CheckCircle2,
  AlertTriangle,
  Droplets,
  Layers,
  RotateCcw,
  Calculator,
  Ruler,
  Network,
  Scale,
  Lock,
  KeyRound,
} from 'lucide-react';
import { CrossSectionTable } from './CrossSectionTable';
import { NormativeWarningBanner } from './NormativeWarningBanner';
import { VaporBarrierEditor } from './VaporBarrierEditor';
import { NumericInput } from './NumericInput';

export const BASEMENT_OVERRIDE_KEYS: (keyof CalculationOverrides)[] = [
  'basementInsulationThickness',
  'basementInsulationConductivity',
  'basementVaporBarrier',
  'basementCustomLayers',
  'basementOperatingConditionMode',
  'n_basement',
  'basement_t_p_min',
  'basementROverride',
  'alpha_v_basement',
  'alpha_n_basement',
  'alpha_v_plinth_basement',
  'alpha_n_plinth_basement',
  'R_norm_basement',
  'delta_t_norm_basement',
  'crawlSpacePipes',
  'basementPlan',
];

export function extractBasementOverrides(ov?: CalculationOverrides): Partial<CalculationOverrides> {
  const result: Partial<CalculationOverrides> = {};
  if (!ov) return result;
  for (const key of BASEMENT_OVERRIDE_KEYS) {
    if (ov[key] !== undefined) {
      (result as Record<string, unknown>)[key] = ov[key];
    }
  }
  return result;
}

/**
 * При зафиксированном подвале сохраняет неизменными ТОЛЬКО:
 * - геометрию прямоугольника (Fпол, L, B, Hпод), отметки углов (h₁..h₄, hцок) и активные наружные стены;
 * - технические характеристики сетей (enabled, dвн, δиз, λиз, tпод, tобр),
 * оставляя редактируемыми длину контура lобщ и переключение «Подача + обратка / Одиночный контур»,
 * а также δут, λут, пароизоляцию и остальные расчётные коэффициенты.
 */
export function preserveLockedBasementOverrides(
  prevOv: CalculationOverrides | undefined,
  nextOv: CalculationOverrides | undefined
): CalculationOverrides | undefined {
  if (!nextOv) return nextOv;
  const prevPlan = prevOv?.basementPlan;
  const nextPlan = nextOv.basementPlan;

  let mergedPlan: BasementPlanOverride | undefined = nextPlan ? { ...nextPlan } : prevPlan ? { ...prevPlan } : undefined;
  if (mergedPlan) {
    // Сохраняем заблокированный блок геометрии, отметок и наружных стен
    const lockedPlanKeys: Array<keyof BasementPlanOverride> = [
      'dimensionInputMode',
      'floorArea',
      'longSide',
      'shortSide',
      'basementHeight',
      'cornerHeights',
      'plinthHeightOverride',
      'activeWalls',
    ];
    for (const k of lockedPlanKeys) {
      if (prevPlan && prevPlan[k] !== undefined) {
        (mergedPlan as Record<string, unknown>)[k] = prevPlan[k];
      } else {
        delete (mergedPlan as Record<string, unknown>)[k];
      }
    }

    // Сохраняем характеристики труб, но разрешаем обновлять totalLength и contourMode
    if (prevPlan?.networks && nextPlan?.networks) {
      mergedPlan.networks = prevPlan.networks.map((prevNet) => {
        const candidate = nextPlan.networks?.find((n) => n.id === prevNet.id);
        if (!candidate) return prevNet;
        const nextMode = candidate.contourMode ?? prevNet.contourMode;
        return {
          ...prevNet,
          totalLength: candidate.totalLength,
          contourMode: nextMode,
          t_return: nextMode === 'single' ? prevNet.t_supply : prevNet.t_return,
        };
      });
    }
  }

  return {
    ...nextOv,
    ...(mergedPlan !== undefined ? { basementPlan: mergedPlan } : {}),
  };
}

interface BasementCalculatorProps {
  calc: FullCourseworkCalculation;
  cipher?: DecodedCipher;
  draftOverrides?: Partial<CalculationOverrides>;
  onChangeCipher?: (newCipher: DecodedCipher) => void;
  onChangeDraftOverrides?: (next: Partial<CalculationOverrides>) => void;
  onCommitBasement?: () => void;
  onResetBasementDraft?: () => void;
  isBasementLicensed?: boolean;
  isBasementLocked?: boolean;
  onRequireBasementLicense?: (message?: string) => void;
  onOpenLicenseModal?: () => void;
  onOpenOverridesEditor?: () => void;
  onViewMoistureChart?: () => void;
  onOpenAutoCad?: () => void;
}

export const BasementCalculator: React.FC<BasementCalculatorProps> = ({
  calc,
  cipher,
  draftOverrides,
  onChangeCipher,
  onChangeDraftOverrides,
  onCommitBasement,
  onResetBasementDraft,
  isBasementLicensed = true,
  isBasementLocked = false,
  onRequireBasementLicense,
  onOpenLicenseModal,
  onOpenOverridesEditor,
  onViewMoistureChart,
  onOpenAutoCad,
}) => {
  const { basement, internalConditions, climate } = calc;
  const tb = basement.thermalBalance;
  const tbMin = basement.thermalBalanceMin;
  const basementCheck = calc.normativeChecks.find((c) => c.id === 'basement');
  const alphaVFloor = basement.alpha_v;
  const alphaNCrawl = basement.alpha_n;
  const baseInsLambda = basement.insulationLambda;
  const baseSumRLayers = +basement.layers.reduce((sum, l) => sum + l.R, 0).toFixed(3);
  const baseSumDLayers = +basement.layers.reduce((sum, l) => sum + l.D, 0).toFixed(2);
  const baseSumRpLayers = +basement.layers.reduce((sum, l) => sum + l.R_p, 0).toFixed(3);
  const baseRLayersExpr = basement.layers.map((l) => l.R.toFixed(3)).join(' + ');
  const baseRpLayersExpr = basement.layers.map((l) => l.R_p.toFixed(3)).join(' + ');

  const useDraft = Boolean(onChangeDraftOverrides && !isBasementLocked);
  const committedBasementOv = useMemo(
    () => extractBasementOverrides(cipher?.overrides),
    [cipher?.overrides]
  );
  const activeOv: Partial<CalculationOverrides> = useDraft
    ? (draftOverrides ?? committedBasementOv)
    : committedBasementOv;

  const hasPendingChanges = useMemo(() => {
    if (!isBasementLicensed || isBasementLocked || !draftOverrides) return false;
    return JSON.stringify(draftOverrides) !== JSON.stringify(committedBasementOv);
  }, [isBasementLicensed, isBasementLocked, draftOverrides, committedBasementOv]);

  const hasHandlers = Boolean(cipher && (onChangeCipher || onChangeDraftOverrides));
  /** Блок геометрии, отметок цоколя и наружных стен — блокируется после «Рассчитать» */
  const isGeometryEditable = hasHandlers && isBasementLicensed && !isBasementLocked;
  /** Параметры труб (кроме длины и режима подача/обратка) — блокируются после «Рассчитать» */
  const isNetworkSpecEditable = hasHandlers && isBasementLicensed && !isBasementLocked;
  /** Все остальные параметры (δут, λут, пароизоляция, коэффициенты, h₁.ст, Rцок, φп, lобщ, схема контура) */
  const isGeneralEditable = hasHandlers && isBasementLicensed;
  const isInsulationEditable = isGeneralEditable;

  // Текущие отображаемые значения в полях ввода (из черновика до нажатия «Рассчитать подвал»)
  const draftPlan = activeOv.basementPlan;
  const draftPipes = activeOv.crawlSpacePipes;
  const inputTPMin = activeOv.basement_t_p_min ?? basement.t_p_min;
  const inputRMin = activeOv.R_norm_basement ?? basement.R_required;
  const inputRMinManual = activeOv.R_norm_basement !== undefined;
  const inputRPtp = activeOv.basementROverride ?? basement.R_ptp;
  const inputRPtpManual = activeOv.basementROverride !== undefined;
  const inputOpMode =
    activeOv.basementOperatingConditionMode ?? internalConditions.basementOperatingConditionMode;
  const inputDeltaInsMm =
    activeOv.basementInsulationThickness !== undefined
      ? Math.round(activeOv.basementInsulationThickness * 1000)
      : Math.round(basement.delta_insulation_adopted * 1000);
  const inputDeltaInsManual = activeOv.basementInsulationThickness !== undefined;
  const inputInsLambda = activeOv.basementInsulationConductivity ?? baseInsLambda;
  const inputAlphaV = activeOv.alpha_v_basement ?? alphaVFloor;
  const inputAlphaN = activeOv.alpha_n_basement ?? alphaNCrawl;
  const inputN = activeOv.n_basement ?? basement.n_crawl_space;
  const inputDtNorm = activeOv.delta_t_norm_basement ?? basement.delta_t_norm_sanitary;

  const inputDimMode = draftPlan?.dimensionInputMode ?? tb.dimensionInputMode;
  const inputFloorArea = draftPlan?.floorArea ?? tb.floorArea;
  const inputLongSide = draftPlan?.longSide ?? tb.longSide;
  const inputShortSide =
    draftPlan?.shortSide ??
    (inputDimMode === 'area_long'
      ? +(inputFloorArea / Math.max(2, inputLongSide)).toFixed(2)
      : tb.shortSide);
  const inputBasementHeight = draftPlan?.basementHeight ?? tb.basementHeight;
  const inputCornerHeights: BasementCornerHeights = {
    ...tb.cornerHeights,
    ...(draftPlan?.cornerHeights ?? {}),
  };
  const inputActiveWalls: BasementActiveWalls = {
    ...tb.activeWalls,
    ...(draftPlan?.activeWalls ?? {}),
  };
  const inputZone1Mode: Zone1WallHeightMode =
    draftPlan?.zone1WallHeightMode ?? tb.zone1WallHeightMode;
  const inputZone1Height =
    inputZone1Mode === 'custom' && draftPlan?.zone1WallHeightCustom !== undefined
      ? draftPlan.zone1WallHeightCustom
      : tb.zone1WallHeight;
  const inputRPlinth = draftPlan?.R_plinth ?? tb.R_plinth;
  const inputAlphaVPlinth = activeOv.alpha_v_plinth_basement ?? basement.alpha_v_plinth;
  const inputAlphaNPlinth = activeOv.alpha_n_plinth_basement ?? basement.alpha_n_plinth;
  const inputAirExchange = draftPlan?.airExchangeRate ?? tb.airExchangeRate;
  const inputRH = draftPipes?.crawlSpaceRHOverride ?? basement.crawlSpaceRH;
  const inputManualTp = draftPipes?.crawlSpaceTempOverride;

  const getDraftNetworkCfg = (netCfg: BasementNetworkConfig): BasementNetworkConfig =>
    draftPlan?.networks?.find((n) => n.id === netCfg.id) ?? netCfg;

  const applyBasementOverrideUpdate = (
    mutator: (prev: Partial<CalculationOverrides>) => Partial<CalculationOverrides>,
    allowAfterLock = false
  ) => {
    if (!cipher) return;
    if (!isBasementLicensed) {
      onRequireBasementLicense?.(
        'Для изменения параметров и расчёта подвала активируйте ключ для раздела подвала.'
      );
      return;
    }
    if (isBasementLocked && !allowAfterLock) {
      return;
    }

    if (useDraft && onChangeDraftOverrides) {
      const nextDraft = mutator({ ...activeOv });
      onChangeDraftOverrides(nextDraft);
    } else if (onChangeCipher) {
      const nextBasement = mutator({ ...committedBasementOv });
      const nextOverrides: CalculationOverrides = { ...cipher.overrides };
      for (const key of BASEMENT_OVERRIDE_KEYS) {
        if (nextBasement[key] === undefined) {
          delete nextOverrides[key];
        } else {
          (nextOverrides as Record<string, unknown>)[key] = nextBasement[key];
        }
      }
      onChangeCipher({ ...cipher, overrides: nextOverrides });
    }
  };

  const handleRMinChange = (val: number | undefined) => {
    if (val === undefined || val <= 0) return;
    applyBasementOverrideUpdate((prev) => ({ ...prev, R_norm_basement: +val.toFixed(2) }), true);
  };

  const handleRMinReset = () => {
    applyBasementOverrideUpdate((prev) => {
      const next = { ...prev };
      delete next.R_norm_basement;
      return next;
    }, true);
  };

  const handleTPMinChange = (val: number | undefined) => {
    if (val === undefined) return;
    applyBasementOverrideUpdate((prev) => ({ ...prev, basement_t_p_min: +val.toFixed(1) }), true);
  };

  const handleTPMinReset = () => {
    applyBasementOverrideUpdate((prev) => {
      const next = { ...prev };
      delete next.basement_t_p_min;
      return next;
    }, true);
  };

  const handleBasementRChange = (val: number | undefined) => {
    if (val === undefined || val <= 0) return;
    applyBasementOverrideUpdate((prev) => ({ ...prev, basementROverride: +val.toFixed(2) }), true);
  };

  const handleBasementRReset = () => {
    applyBasementOverrideUpdate((prev) => {
      const next = { ...prev };
      delete next.basementROverride;
      return next;
    }, true);
  };

  const handleBasementOpModeChange = (mode: 'auto' | 'A' | 'B') => {
    applyBasementOverrideUpdate((prev) => ({ ...prev, basementOperatingConditionMode: mode }), true);
  };

  const handleDeltaInsMmChange = (mmVal: number | undefined) => {
    // До нажатия «Рассчитать подвал» идет в черновик; после фиксации разрешаем подбор толщины δут (как в стене и покрытии)
    applyBasementOverrideUpdate((prev) => {
      const next = { ...prev };
      if (mmVal === undefined) {
        delete next.basementInsulationThickness;
      } else {
        const meters = +(Math.max(0, mmVal) / 1000).toFixed(4);
        next.basementInsulationThickness = meters;
        if (Array.isArray(next.basementCustomLayers)) {
          next.basementCustomLayers = next.basementCustomLayers.map((l) =>
            l.isInsulation ? { ...l, thickness: meters } : l
          );
        }
      }
      return next;
    }, true);
  };

  const handleInsLambdaChange = (val: number | undefined) => {
    applyBasementOverrideUpdate((prev) => {
      const next = { ...prev };
      if (val === undefined || val <= 0) {
        delete next.basementInsulationConductivity;
      } else {
        next.basementInsulationConductivity = +Math.max(0.01, val).toFixed(4);
      }
      return next;
    }, true);
  };

  const handleNumericOverride = (
    key:
      | 'alpha_v_basement'
      | 'alpha_n_basement'
      | 'n_basement'
      | 'delta_t_norm_basement'
      | 'alpha_v_plinth_basement'
      | 'alpha_n_plinth_basement',
    val: number | undefined,
    minVal = 0.1
  ) => {
    applyBasementOverrideUpdate((prev) => {
      const next = { ...prev };
      if (val === undefined || val < minVal) {
        delete next[key];
      } else {
        next[key] = val;
      }
      return next;
    }, true);
  };

  const handleCrawlSpacePipeField = (
    key: 'crawlSpaceRHOverride' | 'crawlSpaceTempOverride',
    val: number | undefined
  ) => {
    applyBasementOverrideUpdate((prev) => {
      const nextPipes = { ...(prev.crawlSpacePipes || {}) };
      if (val === undefined) {
        delete nextPipes[key];
      } else {
        nextPipes[key] = val;
      }
      return { ...prev, crawlSpacePipes: nextPipes };
    }, true);
  };

  const updateBasementPlan = (patch: Partial<BasementPlanOverride>, allowAfterLock = false) => {
    applyBasementOverrideUpdate(
      (prev) => ({
        ...prev,
        basementPlan: {
          ...prev.basementPlan,
          ...patch,
        },
      }),
      allowAfterLock
    );
  };

  const updateActiveWalls = (patch: Partial<BasementActiveWalls>) => {
    updateBasementPlan(
      {
        activeWalls: {
          ...inputActiveWalls,
          ...patch,
        },
      },
      false
    );
  };

  const updateCornerHeights = (patch: Partial<BasementCornerHeights>) => {
    updateBasementPlan(
      {
        cornerHeights: {
          ...inputCornerHeights,
          ...patch,
        },
        plinthHeightOverride: undefined,
      },
      false
    );
  };

  const updateNetwork = (
    networkId: BasementNetworkConfig['id'],
    patch: Partial<BasementNetworkConfig>
  ) => {
    const patchKeys = Object.keys(patch) as Array<keyof BasementNetworkConfig>;
    const isOnlyLengthOrMode =
      patchKeys.length > 0 &&
      patchKeys.every((k) => k === 'totalLength' || k === 'contourMode');

    const nextNetworks = tb.networks.map((item) => {
      const current = getDraftNetworkCfg(item.config);
      if (current.id !== networkId) return { ...current };
      const updated: BasementNetworkConfig = { ...current, ...patch };
      if (patch.contourMode === 'single') {
        updated.t_return = updated.t_supply;
      }
      return updated;
    });
    updateBasementPlan({ networks: nextNetworks }, isOnlyLengthOrMode);
  };

  const handleCalculateBasementClick = () => {
    if (!isBasementLicensed) {
      onRequireBasementLicense?.(
        'Для выполнения расчёта подвала по вашим данным активируйте ключ для раздела подвала.'
      );
      return;
    }
    if (isBasementLocked) return;
    onCommitBasement?.();
  };



  // SVG schematic coordinates for equivalent rectangle L x B with 4 zones inset only from active walls
  const svgW = 340;
  const svgH = 210;
  const padX = 54;
  const padY = 40;
  const rectMaxW = svgW - padX * 2;
  const rectMaxH = svgH - padY * 2;
  const aspect = Math.max(0.35, Math.min(2.6, tb.longSide / Math.max(1, tb.shortSide)));
  let drawW = rectMaxW;
  let drawH = drawW / aspect;
  if (drawH > rectMaxH) {
    drawH = rectMaxH;
    drawW = drawH * aspect;
  }
  const rx = (svgW - drawW) / 2;
  const ry = (svgH - drawH) / 2;
  const scaleX = drawW / Math.max(1, tb.longSide);
  const scaleY = drawH / Math.max(1, tb.shortSide);

  const w1 = tb.zones[0]?.floorStripWidth ?? 0;
  const w2 = tb.zones[1]?.floorStripWidth ?? 0;
  const w3 = tb.zones[2]?.floorStripWidth ?? 0;
  const makeInsetRect = (insetM: number) => {
    const x1 = rx + (tb.activeWalls.left ? insetM * scaleX : 0);
    const y1 = ry + (tb.activeWalls.top ? insetM * scaleY : 0);
    const x2 = rx + drawW - (tb.activeWalls.right ? insetM * scaleX : 0);
    const y2 = ry + drawH - (tb.activeWalls.bottom ? insetM * scaleY : 0);
    if (x2 <= x1 || y2 <= y1) return null;
    return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
  };
  const innerZ1 = makeInsetRect(w1);
  const innerZ2 = makeInsetRect(w1 + w2);
  const innerZ3 = makeInsetRect(w1 + w2 + w3);

  const activeWallsList = tb.walls.filter((w) => w.active);
  const plinthAreaFormulaExpr = activeWallsList
    .map((w) => `${w.h_avg.toFixed(2)}·${w.length.toFixed(2)}`)
    .join(' + ');
  const activePerimExpr = activeWallsList.map((w) => w.length.toFixed(2)).join(' + ');
  const zonesSumFExpr = tb.zones.map((z) => z.area_total.toFixed(2)).join(' + ');
  const zonesSumFOverRExpr = tb.zones
    .map((z) => `${z.area_total.toFixed(2)}/${z.R_zone}`)
    .join(' + ');

  return (
    <div className="space-y-6">
      {/* Баннер режима примера подвала (доступен для просмотра без кода) */}
      {!isBasementLicensed && (
        <div
          data-testid="basement-demo-banner"
          className="bg-gradient-to-r from-amber-950/70 via-slate-900 to-teal-950/60 border border-amber-500/40 rounded-2xl p-4 sm:p-5 shadow-lg flex flex-col md:flex-row md:items-center justify-between gap-4"
        >
          <div className="flex items-start sm:items-center space-x-3.5">
            <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400 shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-bold text-white">
                  Пример расчёта подвала (без ключа — только просмотр)
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40">
                  ДЕМО
                </span>
              </div>
              <p className="text-xs text-slate-300 max-w-2xl leading-relaxed">
                Ниже показан полный пример теплового баланса техподполья (СП 2.04.01-2020 Прил. К.1), зон пола, цоколя и перекрытия ПТП. Для ввода своих размеров подвала, сетей и выполнения расчёта активируйте ключ для подвала.
              </p>
            </div>
          </div>
          <button
            type="button"
            data-testid="basement-unlock-btn"
            onClick={() =>
              onRequireBasementLicense
                ? onRequireBasementLicense('Для расчёта подвала по вашим данным введите ключ доступа к разделу подвала.')
                : onOpenLicenseModal?.()
            }
            className="px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-500 text-white font-semibold text-xs shadow-md shadow-teal-950/50 transition flex items-center justify-center space-x-2 shrink-0 cursor-pointer"
          >
            <KeyRound className="w-4 h-4" />
            <span>Ввести ключ для подвала</span>
          </button>
        </div>
      )}

      {/* Панель кнопки «Рассчитать подвал» и фиксации параметров */}
      {hasHandlers && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-lg">
          {isBasementLocked ? (
            <div
              data-testid="basement-locked-banner"
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-emerald-950/40 border border-emerald-500/40 rounded-xl px-4 py-3"
            >
              <div className="flex items-start sm:items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shrink-0">
                  <Lock className="w-4 h-4" />
                </div>
                <div className="space-y-0.5">
                  <span className="text-xs font-bold text-emerald-300 flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Расчёт подвала выполнен — план и характеристики труб зафиксированы
                  </span>
                  <p className="text-[11px] text-slate-300">
                    Зафиксированы размеры плана (F<sub>пол</sub>, L, B, H<sub>под</sub>), отметки углов цоколя (h₁–h₄), наружные стены и параметры труб (d<sub>вн</sub>, δ<sub>из</sub>, λ, t). По-прежнему можно изменять длины контуров l<sub>общ</sub>, режим «Подача + обратка / Одиночный», толщину утеплителя δ<sub>ут</sub>, пароизоляцию и расчётные коэффициенты.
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
                      ? 'Есть нерассчитанные изменения параметров подвала'
                      : 'Введите параметры подвала и нажмите «Рассчитать»'}
                  </span>
                  {hasPendingChanges && (
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40">
                      Не рассчитано
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-400">
                  Без нажатия кнопки «Рассчитать» результаты теплового баланса и формулы не изменятся.{' '}
                  <span className="text-amber-300/90 font-medium">
                    После нажатия «Рассчитать» будут зафиксированы габариты плана, отметки углов, наружные стены и характеристики труб (длины контуров, подача/обратка, утеплитель и пароизоляция останутся открыты).
                  </span>
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {hasPendingChanges && onResetBasementDraft && (
                  <button
                    type="button"
                    data-testid="basement-reset-draft-btn"
                    onClick={onResetBasementDraft}
                    className="px-3 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium transition flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Отменить правки</span>
                  </button>
                )}
                <button
                  type="button"
                  data-testid="basement-calculate-btn"
                  onClick={handleCalculateBasementClick}
                  className={`px-5 py-2.5 rounded-xl font-bold text-xs shadow-lg transition flex items-center justify-center gap-2 cursor-pointer ${
                    !isBasementLicensed
                      ? 'bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/40'
                      : hasPendingChanges
                      ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-950/60 ring-2 ring-emerald-400/40'
                      : 'bg-teal-600 hover:bg-teal-500 text-white shadow-teal-950/60'
                  }`}
                >
                  {isBasementLicensed ? (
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
      )}

      {/* Карточка заголовка */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <div className="flex items-center space-x-2">
              <span className="px-2.5 py-1 rounded bg-teal-600/20 text-teal-400 font-mono font-bold text-sm border border-teal-500/30">
                {basement.construction.id}
              </span>
              <h2 className="text-lg font-bold text-white">
                Расчет подвала, цоколя, зон пола и перекрытия над техподпольем
              </h2>
            </div>
            <p className="text-xs text-slate-400 mt-1">
              {basement.construction.name} (ж/б плита {basement.construction.slabThickness * 1000} мм) • План {tb.longSide}×{tb.shortSide} м (Fпол = {tb.floorArea} м², hцок.ср = {tb.h_plinth_avg} м)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onViewMoistureChart && (
              <button
                type="button"
                onClick={onViewMoistureChart}
                className="px-3 py-1.5 rounded-xl text-xs font-medium bg-blue-600/20 hover:bg-blue-600/30 text-blue-300 border border-blue-500/30 transition flex items-center space-x-1.5 cursor-pointer shadow-sm"
                title="Посмотреть распределение t, E, e и конденсацию по методу Фокина"
              >
                <Droplets className="w-3.5 h-3.5" />
                <span>График влажности (Фокин)</span>
              </button>
            )}
            {onOpenAutoCad && (
              <button
                type="button"
                onClick={onOpenAutoCad}
                className="px-3 py-1.5 rounded-xl text-xs font-medium bg-cyan-600/20 hover:bg-cyan-600/30 text-cyan-300 border border-cyan-500/30 transition flex items-center space-x-1.5 cursor-pointer shadow-sm"
                title="Открыть калькулятор координат X,Y для построения перекрытия ПТП в AutoCAD"
              >
                <Calculator className="w-3.5 h-3.5" />
                <span>AutoCAD (ПТП)</span>
              </button>
            )}

            <div
              className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center space-x-2 border ${
                basement.isCompliant
                  ? 'bg-emerald-950/60 text-emerald-300 border-emerald-800/60'
                  : 'bg-rose-950/60 text-rose-300 border-rose-800/60'
              }`}
            >
              {basement.isCompliant ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Условия теплового режима техподполья ВЫПОЛНЕНЫ</span>
                </>
              ) : (
                <>
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>Нарушены требования теплозащиты техподполья</span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* 5 ключевых метрик техподполья */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 mt-5">
          <div className="bg-slate-950/60 p-4 rounded-xl border border-slate-800/80">
            <span className="text-xs text-slate-400 block">Температура в подвале tп</span>
            <div
              data-testid="basement-temp-tp"
              className={`text-xl font-bold font-mono mt-1 ${
                basement.crawlSpaceTemp_t_p >= 5 ? 'text-teal-400' : 'text-rose-400'
              }`}
            >
              {basement.crawlSpaceTemp_t_p} <span className="text-xs font-sans text-slate-400">°C</span>
            </div>
            <span className="text-[11px] text-slate-400 font-mono block mt-1">
              Баланс 1 (Rmin={basement.R_required}): tп(1) = {tbMin.t_p_calculated}°C → Баланс 2 (Rпер={basement.R_ptp}): tп(2) = {tb.t_p_calculated}°C
            </span>
          </div>

          <div className="bg-slate-950/60 p-4 rounded-xl border border-slate-800/80">
            <span className="text-xs text-slate-400 block">Цоколь hцок.ср / Fцок</span>
            <div className="text-xl font-bold font-mono text-white mt-1">
              {tb.h_plinth_avg} <span className="text-xs font-sans text-slate-400">м</span>
            </div>
            <span className="text-[11px] text-slate-500 block mt-1">
              Fцок = {tb.area_plinth} м² | Rцок = {tb.R_plinth}
            </span>
          </div>

          <div
            className={`p-4 rounded-xl border ${
              basement.isRCompliant
                ? 'bg-slate-950/60 border-slate-800/80'
                : 'bg-rose-950/40 border-rose-500/50'
            }`}
          >
            <span className="text-xs text-slate-400 block">
              Перекрытие Rт.ПТП {basement.isRManual ? '(ручное)' : ''}
            </span>
            <div
              data-testid="basement-summary-rptp"
              className={`text-xl font-bold font-mono mt-1 ${
                basement.isRCompliant ? 'text-white' : 'text-rose-400'
              }`}
            >
              {basement.R_ptp.toFixed(2)} <span className="text-xs font-sans text-slate-400">м²·°С/Вт</span>
            </div>
            <span
              className={`text-[11px] block mt-1 ${
                basement.isRCompliant ? 'text-slate-400' : 'text-rose-300'
              }`}
            >
              {basement.isRCompliant
                ? `Норма: ≥ ${basement.R_required.toFixed(2)} | Δtв.п = ${basement.delta_t_floor}°C`
                : `Ниже нормы (${basement.R_required.toFixed(2)}) на ${(basement.R_required - basement.R_ptp).toFixed(2)}`}
            </span>
          </div>

          <div className="bg-slate-950/60 p-4 rounded-xl border border-slate-800/80">
            <span className="text-xs text-slate-400 block">Пол по грунту Rпол</span>
            <div className="text-xl font-bold font-mono text-amber-400 mt-1">
              {tb.R_floor_eq} <span className="text-xs font-sans text-slate-400">м²·°С/Вт</span>
            </div>
            <span className="text-[11px] text-slate-500 block mt-1">
              h₁.ст = {tb.zone1WallHeight} м | w₁ = {w1.toFixed(2)} м
            </span>
          </div>

          <div className="bg-slate-950/60 p-4 rounded-xl border border-cyan-500/35 col-span-2 lg:col-span-1">
            <span className="text-xs text-slate-400 block">Паропроницание Rп.ПТП</span>
            <div
              data-testid="basement-summary-rp"
              className="text-xl font-bold font-mono text-cyan-400 mt-1"
            >
              {basement.total_R_p.toFixed(2)} <span className="text-xs font-sans text-slate-400">м²·ч·Па/мг</span>
            </div>
            <span className="text-[11px] text-slate-400 font-mono block mt-1">
              {basement.vaporBarrier
                ? `в т.ч. ПИ: ${basement.vaporBarrier.R_p.toFixed(2)}`
                : 'без доп. ПИ'}
            </span>
          </div>
        </div>
      </div>

      <NormativeWarningBanner
        variant="section"
        check={basementCheck}
        onOpenOverridesEditor={onOpenOverridesEditor}
      />

      {/* 0. УСЛОВИЯ ЭКСПЛУАТАЦИИ ПТП, РАСЧЕТ Rmin.пер И RПТП */}
      <div
        data-testid="basement-rmin-card"
        className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Scale className="w-5 h-5 text-amber-400" />
              <h3 className="text-base font-semibold text-white">
                Расчет R<sub>min.пер</sub> и сопротивления перекрытия R<sub>ПТП</sub>
              </h3>
              {basement.isRMinManual ? (
                <span
                  data-testid="basement-rmin-badge-manual"
                  className="text-[11px] font-medium bg-amber-950/80 text-amber-300 border border-amber-500/50 rounded-full px-2.5 py-0.5"
                >
                  Rmin задано вручную
                </span>
              ) : (
                <span
                  data-testid="basement-rmin-badge-auto"
                  className="text-[11px] font-medium bg-teal-950/80 text-teal-300 border border-teal-500/50 rounded-full px-2.5 py-0.5"
                >
                  Авторасчет Rmin
                </span>
              )}
              <span
                data-testid="basement-exp-cond-badge"
                className="text-[11px] font-medium bg-blue-950/80 text-blue-300 border border-blue-500/50 rounded-full px-2.5 py-0.5"
              >
                ПТП: условия «{internalConditions.basementExploitationConditions}» (λ<sub>ут</sub>={baseInsLambda})
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-1">
              По примечанию к табл. 5.2 СП 2.04.01-2020 перекрытия над техподпольем для помещений с нормальным влажностным режимом рассчитываются для <b>условий эксплуатации А</b> (тогда как стены и покрытие — Б). Перекрытие рассчитывается как внутреннее ограждение (n = {basement.n_crawl_space}) между t<sub>в</sub> и минимально допустимой t<sub>п.мин</sub> = +{basement.t_p_min} °C.
            </p>
          </div>

          {hasHandlers && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {/* Селектор условий эксплуатации ПТП */}
              <div
                data-testid="basement-op-cond-selector"
                className={`inline-flex p-1 bg-slate-950 rounded-xl border border-slate-800 text-[11px] ${
                  !isGeneralEditable ? 'opacity-65' : ''
                }`}
              >
                {(
                  [
                    ['auto', 'Авто (Прим. 5.2)'],
                    ['A', 'Условия А'],
                    ['B', 'Условия Б'],
                  ] as const
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    data-testid={`basement-op-cond-${mode}`}
                    onClick={() => handleBasementOpModeChange(mode)}
                    className={`px-2.5 py-1 rounded-lg font-medium transition cursor-pointer ${
                      inputOpMode === mode
                        ? 'bg-blue-600 text-white shadow'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Редактируемые параметры: tп.мин, Rmin.пер, фактическое RПТП, утеплитель δут/λут и коэффициенты α/n/Δt */}
        {hasHandlers && (
          <div className="space-y-3">
            <div className={`grid grid-cols-1 md:grid-cols-3 gap-3 ${!isGeneralEditable ? 'opacity-75' : ''}`}>
              <div
                className="flex items-center justify-between gap-2 bg-slate-950/90 p-3 rounded-xl border border-slate-800"
                onClick={!isBasementLicensed ? () => onRequireBasementLicense?.('Для изменения параметров подвала введите ключ доступа.') : undefined}
              >
                <div>
                  <label className="text-[11px] text-slate-300 font-semibold flex items-center gap-1">
                    <span>t<sub>п.мин</sub> подполья:</span>
                    {!isGeneralEditable && <Lock className="w-3 h-3 text-slate-500" />}
                  </label>
                  <span className="text-[10px] text-slate-400 font-mono">
                    по умолчанию +5,0 °C
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <NumericInput
                    aria-label="Минимально допустимая температура подполья tп.мин"
                    data-testid="basement-tp-min-input"
                    min={-20}
                    max={25}
                    step={0.5}
                    disabled={!isGeneralEditable}
                    value={inputTPMin}
                    onChange={handleTPMinChange}
                    className="w-20 bg-slate-900 border border-teal-500/50 focus:border-teal-400 rounded-lg px-2 py-1 text-teal-300 font-mono font-bold text-sm outline-none text-center disabled:cursor-not-allowed"
                  />
                  <span className="text-xs text-slate-400">°C</span>
                  {activeOv.basement_t_p_min !== undefined && isGeneralEditable && (
                    <button
                      type="button"
                      data-testid="basement-tp-min-reset"
                      onClick={handleTPMinReset}
                      className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer"
                      title="Сбросить tп.мин к +5,0 °C"
                    >
                      <RotateCcw className="w-3.5 h-3.5 text-teal-400" />
                    </button>
                  )}
                </div>
              </div>

              <div
                className="flex items-center justify-between gap-2 bg-slate-950/90 p-3 rounded-xl border border-slate-800"
                onClick={!isBasementLicensed ? () => onRequireBasementLicense?.('Для изменения параметров подвала введите ключ доступа.') : undefined}
              >
                <div>
                  <label className="text-[11px] text-slate-300 font-semibold flex items-center gap-1">
                    <span>R<sub>min.пер</sub> (требуемое):</span>
                    {!isGeneralEditable && <Lock className="w-3 h-3 text-slate-500" />}
                  </label>
                  <span className="text-[10px] text-slate-400 font-mono">
                    {inputRMinManual ? `расчет: ${basement.R_sanitary_req.toFixed(2)}` : 'авторасчет'}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <NumericInput
                    aria-label="Минимальное требуемое сопротивление перекрытия Rmin"
                    data-testid="basement-rmin-input"
                    min={0.1}
                    max={10.0}
                    step={0.01}
                    disabled={!isGeneralEditable}
                    value={inputRMin}
                    onChange={handleRMinChange}
                    className="w-20 bg-slate-900 border border-amber-500/50 focus:border-amber-400 rounded-lg px-2 py-1 text-amber-300 font-mono font-bold text-sm outline-none text-center disabled:cursor-not-allowed"
                  />
                  <span className="text-xs text-slate-400">м²·°С/Вт</span>
                  {inputRMinManual && isGeneralEditable && (
                    <button
                      type="button"
                      data-testid="basement-rmin-reset"
                      onClick={handleRMinReset}
                      className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer"
                      title="Сбросить Rmin к расчетному значению"
                    >
                      <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
                    </button>
                  )}
                </div>
              </div>

              <div
                className="flex items-center justify-between gap-2 bg-slate-950/90 p-3 rounded-xl border border-emerald-500/30"
                onClick={!isBasementLicensed ? () => onRequireBasementLicense?.('Для изменения параметров подвала введите ключ доступа.') : undefined}
              >
                <div>
                  <label className="text-[11px] text-slate-300 font-semibold flex items-center gap-1">
                    <span>R<sub>ПТП</sub> (принятое в Балансе №2):</span>
                    {!isGeneralEditable && <Lock className="w-3 h-3 text-slate-500" />}
                  </label>
                  <span className="text-[10px] text-slate-400 font-mono">
                    {inputRPtpManual ? `по слоям: ${basement.R_ptp_calculated.toFixed(2)}` : 'по слоям ПТП'}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <NumericInput
                    aria-label="Сопротивление теплопередаче перекрытия RПТП"
                    data-testid="basement-rptp-input"
                    min={0.1}
                    max={15.0}
                    step={0.01}
                    disabled={!isGeneralEditable}
                    value={inputRPtp}
                    onChange={handleBasementRChange}
                    className="w-20 bg-slate-900 border border-emerald-500/50 focus:border-emerald-400 rounded-lg px-2 py-1 text-emerald-300 font-mono font-bold text-sm outline-none text-center disabled:cursor-not-allowed"
                  />
                  <span className="text-xs text-slate-400">м²·°С/Вт</span>
                  {inputRPtpManual && isGeneralEditable && (
                    <button
                      type="button"
                      data-testid="basement-rptp-reset"
                      onClick={handleBasementRReset}
                      className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer"
                      title="Сбросить RПТП к сумме слоев"
                    >
                      <RotateCcw className="w-3.5 h-3.5 text-emerald-400" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Второй ряд: Утеплитель δут, λут, и коэффициенты αв.п, αп (гладкое/ребристое, НЕ 23!), n, Δtн */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
              <div
                className="lg:col-span-6 bg-slate-950/90 p-3.5 rounded-xl border border-blue-500/30 space-y-2.5"
                onClick={!isBasementLicensed ? () => onRequireBasementLicense?.('Для подбора толщины утеплителя подвала введите ключ доступа.') : undefined}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-[11px] font-semibold text-blue-300 flex items-center gap-1.5">
                      <span>Утеплитель перекрытия δ<sub>ут</sub> и λ<sub>ут</sub> (при тёплом подвале можно брать меньше!)</span>
                      {!isInsulationEditable && <Lock className="w-3 h-3 text-amber-400 shrink-0" />}
                    </span>
                    <span className="text-[10px] text-slate-400 font-mono">
                      Расчет (по t<sub>п.мин</sub>): {(basement.delta_insulation_calc * 1000).toFixed(1)} мм | По факт. t<sub>п</sub>={basement.crawlSpaceTemp_t_p}°C: {basement.delta_insulation_warm_calc <= 0 ? '0 мм (достаточно без ут.)' : `${(basement.delta_insulation_warm_calc * 1000).toFixed(1)} мм`}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <NumericInput
                      aria-label="Толщина утеплителя перекрытия δут, мм"
                      data-testid="basement-delta-ins-input"
                      min={0}
                      max={400}
                      step={5}
                      disabled={!isInsulationEditable}
                      value={inputDeltaInsMm}
                      onChange={handleDeltaInsMmChange}
                      className="w-20 bg-slate-900 border border-blue-500/60 focus:border-blue-400 rounded-lg px-2 py-1 text-blue-200 font-mono font-bold text-sm outline-none text-center disabled:cursor-not-allowed"
                    />
                    <span className="text-xs text-slate-400">мм</span>
                    {inputDeltaInsManual && isInsulationEditable && (
                      <button
                        type="button"
                        data-testid="basement-delta-ins-reset"
                        onClick={() => handleDeltaInsMmChange(undefined)}
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer"
                        title="Сбросить толщину утеплителя к авторасчету"
                      >
                        <RotateCcw className="w-3.5 h-3.5 text-blue-400" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  {[0, 20, 30, 40, 50, 80, 100].map((mm) => (
                    <button
                      key={mm}
                      type="button"
                      data-testid={`basement-delta-preset-${mm}`}
                      onClick={() => handleDeltaInsMmChange(mm)}
                      className={`px-2 py-1 rounded-lg font-mono border transition cursor-pointer ${
                        inputDeltaInsMm === mm
                          ? 'bg-blue-600 text-white border-blue-400'
                          : 'bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-800'
                      }`}
                    >
                      {mm} мм
                    </button>
                  ))}

                  <div className="flex items-center gap-1 ml-auto">
                    <label className="text-[10px] text-slate-400">λ<sub>ут</sub>=</label>
                    <NumericInput
                      aria-label="Теплопроводность утеплителя ПТП λут"
                      data-testid="basement-lambda-ins-input"
                      min={0.01}
                      max={2}
                      step={0.001}
                      disabled={!isInsulationEditable}
                      value={inputInsLambda}
                      onChange={handleInsLambdaChange}
                      className="w-20 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white font-mono text-xs outline-none text-center disabled:cursor-not-allowed"
                    />
                    {activeOv.basementInsulationConductivity !== undefined && isInsulationEditable && (
                      <button
                        type="button"
                        onClick={() => handleInsLambdaChange(undefined)}
                        className="p-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 cursor-pointer"
                        title="Сбросить λут"
                      >
                        <RotateCcw className="w-3 h-3 text-slate-300" />
                      </button>
                    )}
                  </div>
                </div>

                {basement.canReduceInsulation && (
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-950/40 border border-amber-500/40 rounded-lg px-2.5 py-1.5 text-[11px]">
                    <span className="text-amber-200">
                      Подполье тёплое (t<sub>п</sub> = {basement.crawlSpaceTemp_t_p}°C &gt; +{basement.t_p_min}°C): по перерасчёту достаточно <b>{Math.round(basement.delta_insulation_warm_recommended * 1000)} мм</b> (или конструктивно 20–30 мм).
                    </span>
                    <button
                      type="button"
                      data-testid="basement-apply-warm-ins-btn"
                      onClick={() =>
                        handleDeltaInsMmChange(Math.round(basement.delta_insulation_warm_recommended * 1000))
                      }
                      className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold cursor-pointer shrink-0"
                    >
                      Применить {Math.round(basement.delta_insulation_warm_recommended * 1000)} мм
                    </button>
                  </div>
                )}
              </div>

              <div
                className={`lg:col-span-6 bg-slate-950/90 p-3.5 rounded-xl border border-slate-800 space-y-2.5 ${
                  !isGeneralEditable ? 'opacity-75' : ''
                }`}
                onClick={!isBasementLicensed ? () => onRequireBasementLicense?.('Для изменения параметров подвала введите ключ доступа.') : undefined}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-slate-200 flex items-center gap-1.5">
                    <span>Коэффициенты теплоотдачи α<sub>в.п</sub>, α<sub>п</sub> (снизу перекрытия) и норматив:</span>
                    {!isGeneralEditable && <Lock className="w-3 h-3 text-slate-500 shrink-0" />}
                  </span>
                  <span className="text-[10px] font-mono text-amber-300">
                    {basement.alpha_n_label}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <div>
                    <label className="text-[10px] text-slate-400 block mb-1">α<sub>в.п</sub> (сверху):</label>
                    <NumericInput
                      aria-label="Коэффициент теплоотдачи пола αв.п"
                      data-testid="basement-alpha-v-input"
                      min={1}
                      max={30}
                      step={0.1}
                      disabled={!isGeneralEditable}
                      value={inputAlphaV}
                      onChange={(v) => handleNumericOverride('alpha_v_basement', v, 1)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white font-mono text-xs outline-none text-center disabled:cursor-not-allowed"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-blue-300 block mb-1">α<sub>п</sub> (подполье):</label>
                    <NumericInput
                      aria-label="Коэффициент теплоотдачи нижней поверхности перекрытия αп"
                      data-testid="basement-alpha-n-top-input"
                      min={1}
                      max={50}
                      step={0.5}
                      disabled={!isGeneralEditable}
                      value={inputAlphaN}
                      onChange={(v) => handleNumericOverride('alpha_n_basement', v, 1)}
                      className="w-full bg-slate-900 border border-blue-500/60 rounded-lg px-2 py-1 text-blue-200 font-mono font-bold text-xs outline-none text-center disabled:cursor-not-allowed"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-400 block mb-1">Коэф. n:</label>
                    <NumericInput
                      aria-label="Коэффициент положения перекрытия n"
                      data-testid="basement-n-input"
                      min={0.1}
                      max={2}
                      step={0.1}
                      disabled={!isGeneralEditable}
                      value={inputN}
                      onChange={(v) => handleNumericOverride('n_basement', v, 0.1)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white font-mono text-xs outline-none text-center disabled:cursor-not-allowed"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-400 block mb-1">Δt<sub>в.п</sub><sup>норм</sup>, °C:</label>
                    <NumericInput
                      aria-label="Нормативный перепад температуры пола Δtв.п^норм"
                      data-testid="basement-dt-norm-input"
                      min={0.5}
                      max={10}
                      step={0.1}
                      disabled={!isGeneralEditable}
                      value={inputDtNorm}
                      onChange={(v) => handleNumericOverride('delta_t_norm_basement', v, 0.5)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white font-mono text-xs outline-none text-center disabled:cursor-not-allowed"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  {[
                    [17, '17 (схема / ребристое)'],
                    [11, '11 (гладкое ж/б)'],
                    [12, '12 (СП табл. 6.4)'],
                  ].map(([val, lbl]) => (
                    <button
                      key={val}
                      type="button"
                      data-testid={`basement-alpha-n-preset-${val}`}
                      onClick={() => handleNumericOverride('alpha_n_basement', Number(val), 1)}
                      className={`px-2 py-1 rounded-lg font-medium border transition cursor-pointer ${
                        Math.abs(inputAlphaN - Number(val)) < 0.05
                          ? 'bg-blue-600 text-white border-blue-400'
                          : 'bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-800'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                  <span className="text-[10px] text-amber-300/90 ml-auto">
                    Схема узла: сверху α<sub>в</sub>=8,7; снизу α<sub>п</sub>=17 (или 11); цоколь α<sub>в.цок</sub>=17, снаружи α<sub>н</sub>=23!
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 3 карточки с подробным раскрытием символьных формул и числовой подстановки */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs font-mono">
          <div className="bg-slate-950 p-3.5 rounded-xl border border-slate-800/90 space-y-1.5">
            <span className="text-slate-300 font-sans block text-[11px] font-semibold">
              1. Минимальное требуемое сопротивление R<sub>min.пер</sub>:
            </span>
            <div className="text-teal-300 text-[11px]">
              {basement.R_min_symbolic}
            </div>
            <div className="text-slate-300 text-[11px] break-words">
              = {basement.R_min_substituted}
            </div>
            <div className="text-teal-300 font-bold text-sm pt-0.5">
              R<sub>min.пер</sub> = {basement.R_required.toFixed(2)} <span className="text-xs font-normal text-slate-400">м²·°С/Вт</span>
            </div>
            <span className="text-[10px] text-slate-400 font-sans block pt-1 border-t border-slate-900">
              n = {basement.n_crawl_space}; t<sub>п.мин</sub> = +{basement.t_p_min}°C; Δt<sub>в.п</sub><sup>норм</sup> = {basement.delta_t_norm_sanitary}°C; α<sub>в.п</sub> = {basement.alpha_v}
            </span>
          </div>

          <div className="bg-slate-950 p-3.5 rounded-xl border border-slate-800/90 space-y-1.5">
            <span className="text-slate-300 font-sans block text-[11px] font-semibold">
              2. Без утеплителя R<sub>без ут</sub>, расчёт δ<sub>ут</sub> и перерасчёт по тёплому подвалу:
            </span>
            <div className="text-blue-300 text-[11px]">
              {basement.R_without_ins_symbolic}
            </div>
            <div className="text-slate-300 text-[11px] break-words">
              = {basement.R_without_ins_substituted}
            </div>
            <div className="text-blue-300 text-[11px] pt-1 border-t border-slate-900">
              {basement.delta_ins_symbolic}
            </div>
            <div className="text-slate-200 text-[11px] break-words">
              = {basement.delta_ins_substituted} → принято <b>{Math.round(basement.delta_insulation_adopted * 1000)} мм</b>
            </div>
            <div className="text-amber-300 text-[11px] pt-1 border-t border-slate-900 break-words">
              {basement.R_req_actual_tp_symbolic} = {basement.R_req_actual_tp_substituted}
            </div>
            <div className="text-amber-200 text-[11px] break-words">
              {basement.delta_ins_warm_symbolic} = {basement.delta_ins_warm_substituted}
              {basement.isBasementWarm
                ? ` — подвал тёплый (tп=${basement.crawlSpaceTemp_t_p}°C > +${basement.t_p_min}°C), утеплитель можно брать меньше (напр. 20–30 мм или 0 мм при Rбез ут ≥ Rтр.факт)`
                : ` — подвал холоднее +${basement.t_p_min}°C: меньшее δут усиливает прогрев подполья`}
            </div>
          </div>

          <div className="bg-slate-950 p-3.5 rounded-xl border border-emerald-500/40 space-y-1.5">
            <span className="text-emerald-300 font-sans block text-[11px] font-semibold">
              3. Фактическое R<sub>ПТП</sub> и оба тепловых баланса (№1 и №2):
            </span>
            <div className="text-emerald-300 text-[11px]">
              {basement.R_ptp_symbolic}
            </div>
            <div className="text-slate-300 text-[11px] break-words">
              = {basement.R_ptp_substituted}
            </div>
            <div className="text-amber-300 text-[11px] pt-1 border-t border-slate-900 space-y-0.5">
              <div>
                Баланс №1: U<sub>пер(1)</sub> = {tbMin.floorArea} / {basement.R_required.toFixed(2)} = <b>{tbMin.U_ceiling} Вт/°С</b> → <b>t<sub>п(1)</sub> = {tbMin.t_p_calculated}°C</b>
              </div>
              <div className="text-emerald-300">
                Баланс №2: U<sub>пер(2)</sub> = {tb.floorArea} / {basement.R_ptp.toFixed(2)} = <b>{tb.U_ceiling} Вт/°С</b> → <b>t<sub>п(2)</sub> = {tb.t_p_calculated}°C</b>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 1. ПРИВЕДЕНИЕ ПЛАНА ЗДАНИЯ К ПРЯМОУГОЛЬНИКУ, НЕСУЩИЕ СТЕНЫ, ОТМЕТКИ УГЛОВ, ЦОКОЛЬ И ЗОНЫ ПОЛА */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div>
            <h3 className="text-base font-semibold text-white flex items-center space-x-2">
              <Ruler className="w-5 h-5 text-teal-400" />
              <span>1. План подвала (приведение к прямоугольнику), цоколь и зоны пола по грунту</span>
            </h3>
            <p className="text-xs text-slate-400 mt-1">
              Введите площадь пола Fпол, длину длинной стороны L, отметки цоколя по 4 углам и укажите наружные несущие стены. От ненесущих (смежных) стен зоны пола и высота цоколя НЕ считаются. Средняя высота hцок автоматически передается в расчет окон.
            </p>
          </div>
          {hasHandlers && (
            <div className={`flex flex-wrap items-center gap-1.5 shrink-0 ${!isGeometryEditable ? 'opacity-60' : ''}`}>
              <button
                type="button"
                disabled={isBasementLocked}
                onClick={() => updateActiveWalls({ top: true, bottom: true, left: true, right: true })}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-medium cursor-pointer disabled:cursor-not-allowed"
              >
                4 стены
              </button>
              <button
                type="button"
                disabled={isBasementLocked}
                onClick={() => updateActiveWalls({ top: true, bottom: true, left: true, right: false })}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-medium cursor-pointer disabled:cursor-not-allowed"
              >
                3 стены (торц.)
              </button>
              <button
                type="button"
                disabled={isBasementLocked}
                onClick={() => updateActiveWalls({ top: true, bottom: true, left: false, right: false })}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-medium cursor-pointer disabled:cursor-not-allowed"
              >
                2 стены (ряд.)
              </button>
            </div>
          )}
        </div>

        {/* Основные размеры + Rцок + углы + схема */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          {/* Левая часть: поля ввода размеров, отметок углов, стен (фиксируются после «Рассчитать») и h₁.ст / Rцок / nа (остаются открытыми) */}
          <div
            className="xl:col-span-7 space-y-4"
            onClick={!isBasementLicensed ? () => onRequireBasementLicense?.('Для изменения размеров плана подвала введите ключ доступа.') : undefined}
          >
            {/* Зафиксированный после «Рассчитать» блок: габариты, отметки 4 углов, наружные стены */}
            <div
              data-testid="basement-locked-geometry-block"
              className={`space-y-4 rounded-2xl transition ${
                isBasementLocked
                  ? 'opacity-75 p-2.5 -m-2.5 border border-emerald-700/40 bg-emerald-950/15'
                  : !isBasementLicensed
                  ? 'opacity-80'
                  : ''
              }`}
            >
              {isBasementLocked && (
                <div className="flex items-center gap-1.5 text-[11px] text-emerald-300 font-medium px-1">
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  <span>Зафиксировано после нажатия «Рассчитать» (габариты плана, отметки углов, наружные стены)</span>
                </div>
              )}

              {/* Размеры прямоугольника (можно задать через F_пол и L либо двумя сторонами L × B) */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="bg-slate-950/70 p-3 rounded-xl border border-slate-800">
                  <label className="text-[11px] text-slate-400 block mb-1">
                    Площадь пола Fпол, м²
                    {inputDimMode === 'two_sides' && (
                      <span className="text-[10px] text-teal-400 ml-1">(= L·B)</span>
                    )}:
                  </label>
                  <NumericInput
                    min={10}
                    aria-label="Площадь пола подвала Fпол"
                    data-testid="basement-floor-area"
                    value={inputFloorArea}
                    disabled={!isGeometryEditable}
                    onChange={(v) => {
                      if (v !== undefined) {
                        updateBasementPlan({
                          dimensionInputMode: 'area_long',
                          floorArea: Math.max(10, v),
                          shortSide: undefined,
                        });
                      }
                    }}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono text-xs outline-none focus:border-teal-500 disabled:cursor-not-allowed"
                  />
                  <span className="text-[10px] text-slate-500 font-mono block mt-1">
                    Vп = {tb.volume} м³
                  </span>
                </div>

                <div className="bg-slate-950/70 p-3 rounded-xl border border-slate-800">
                  <label className="text-[11px] text-slate-400 block mb-1">Сторона L, м:</label>
                  <NumericInput
                    min={2}
                    aria-label="Длина первой стороны L"
                    data-testid="basement-long-side"
                    value={inputLongSide}
                    disabled={!isGeometryEditable}
                    onChange={(v) => {
                      if (v !== undefined) {
                        const nextL = Math.max(2, v);
                        if (inputDimMode === 'two_sides') {
                          updateBasementPlan({
                            dimensionInputMode: 'two_sides',
                            longSide: nextL,
                            shortSide: inputShortSide,
                            floorArea: +(nextL * inputShortSide).toFixed(2),
                          });
                        } else {
                          updateBasementPlan({
                            dimensionInputMode: 'area_long',
                            longSide: nextL,
                            shortSide: undefined,
                          });
                        }
                      }
                    }}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono text-xs outline-none focus:border-teal-500 disabled:cursor-not-allowed"
                  />
                </div>

                <div className="bg-slate-950/70 p-3 rounded-xl border border-teal-800/50">
                  <label className="text-[11px] text-teal-300 block mb-1">
                    Вторая сторона B, м
                    {inputDimMode === 'area_long' && (
                      <span className="text-[10px] text-slate-400 ml-1">(= F/L)</span>
                    )}:
                  </label>
                  <NumericInput
                    min={2}
                    aria-label="Длина второй стороны B"
                    data-testid="basement-short-side"
                    value={inputShortSide}
                    disabled={!isGeometryEditable}
                    onChange={(v) => {
                      if (v !== undefined) {
                        const nextB = Math.max(2, v);
                        updateBasementPlan({
                          dimensionInputMode: 'two_sides',
                          shortSide: nextB,
                          floorArea: +(inputLongSide * nextB).toFixed(2),
                        });
                      }
                    }}
                    className="w-full bg-slate-900 border border-teal-600/60 rounded-lg px-2.5 py-1.5 text-teal-200 font-mono font-bold text-xs outline-none focus:border-teal-400 disabled:cursor-not-allowed"
                  />
                  <span className="text-[10px] text-slate-500 font-mono block mt-1">
                    {inputDimMode === 'two_sides' ? 'Режим: L × B' : 'Режим: Fпол / L'}
                  </span>
                </div>

                <div className="bg-slate-950/70 p-3 rounded-xl border border-slate-800">
                  <label className="text-[11px] text-slate-400 block mb-1">Высота подвала Hпод, м:</label>
                  <NumericInput
                    min={0.5}
                    max={6}
                    aria-label="Высота подвала Hпод"
                    data-testid="basement-height-input"
                    value={inputBasementHeight}
                    disabled={!isGeometryEditable}
                    onChange={(v) => {
                      if (v !== undefined) updateBasementPlan({ basementHeight: Math.max(0.5, v) });
                    }}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono text-xs outline-none focus:border-teal-500 disabled:cursor-not-allowed"
                  />
                </div>
              </div>

              {/* Отметки высот углов цоколя (из задания) */}
              <div className="bg-slate-950/60 p-4 rounded-xl border border-slate-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-200">
                    Отметки высот цоколя по 4 углам (из задания), м:
                  </span>
                  <span className="text-[11px] font-mono text-teal-300">
                    hцок.ср = {tb.h_plinth_avg} м | hзагл = {tb.h_buried} м | Fцок = {tb.area_plinth} м²
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
                  {(
                    [
                      ['tl', 'Верх-лево (h₁)'],
                      ['tr', 'Верх-право (h₂)'],
                      ['br', 'Низ-право (h₃)'],
                      ['bl', 'Низ-лево (h₄)'],
                    ] as const
                  ).map(([key, label]) => (
                    <div key={key}>
                      <label className="text-[10px] text-slate-400 block mb-1">{label}:</label>
                      <NumericInput
                        min={0}
                        max={5}
                        aria-label={`Отметка угла ${label}`}
                        value={inputCornerHeights[key]}
                        disabled={!isGeometryEditable}
                        onChange={(v) => {
                          if (v !== undefined) updateCornerHeights({ [key]: Math.max(0, v) });
                        }}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white font-mono text-xs outline-none focus:border-teal-500 disabled:cursor-not-allowed"
                      />
                    </div>
                  ))}

                  <div>
                    <label className="text-[10px] text-cyan-300 block mb-1">
                      Или задать hцок:
                    </label>
                    <NumericInput
                      allowEmpty
                      min={0}
                      max={5}
                      placeholder={`${tb.h_plinth_calc}`}
                      aria-label="Ручная высота цоколя hцок"
                      value={draftPlan?.plinthHeightOverride}
                      disabled={!isGeometryEditable}
                      onChange={(v) => {
                        updateBasementPlan({
                          plinthHeightOverride: v === undefined ? undefined : Math.max(0, v),
                        });
                      }}
                      className="w-full bg-slate-900 border border-cyan-700/60 rounded-lg px-2 py-1 text-cyan-200 font-mono text-xs outline-none focus:border-cyan-400 disabled:cursor-not-allowed"
                    />
                  </div>
                </div>
              </div>

              {/* Выбор наружных несущих стен */}
              <div className="bg-slate-950/60 p-4 rounded-xl border border-slate-800 space-y-2.5">
                <span className="text-xs font-semibold text-slate-200 block">
                  Наружные несущие стены (снятие галочки исключает стену из зон пола и из hцок.ср):
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  {tb.walls.map((w) => {
                    const isWallActive = inputActiveWalls[w.key];
                    return (
                      <label
                        key={w.key}
                        className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border transition ${
                          isGeometryEditable ? 'cursor-pointer' : 'cursor-not-allowed'
                        } ${
                          isWallActive
                            ? 'bg-teal-950/40 border-teal-500/60 text-teal-200'
                            : 'bg-slate-900 border-slate-800 text-slate-500'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={isWallActive}
                            disabled={!isGeometryEditable}
                            onChange={(e) => updateActiveWalls({ [w.key]: e.target.checked })}
                            className="rounded border-slate-600 text-teal-500 cursor-pointer disabled:cursor-not-allowed"
                          />
                          <div className="truncate">
                            <span className="font-semibold block text-[11px] truncate">{w.label}</span>
                            <span className="text-[10px] font-mono opacity-80">
                              {w.length}м, h̄={w.h_avg}м
                            </span>
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Выбор высоты 1-й зоны по стене / цоколю (остается доступным после «Рассчитать») */}
            <div className={`bg-slate-950/60 p-4 rounded-xl border border-teal-800/50 space-y-2.5 ${!isGeneralEditable ? 'opacity-75' : ''}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-200">
                  Высота 1-й зоны по стене / цоколю h₁.ст (ширина каждой зоны 2,0 м → по полу w₁ = 2,0 − h₁.ст):
                </span>
                <span
                  data-testid="zone1-width-readout"
                  className="text-[11px] font-mono px-2 py-0.5 rounded bg-teal-950/80 border border-teal-500/40 text-teal-300"
                >
                  h₁.ст = {tb.zone1WallHeight.toFixed(2)} м → w₁ = {w1.toFixed(2)} м
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                {(
                  [
                    ['buried', `Заглубление (${tb.h_buried} м)`],
                    ['plinth', `Высота цоколя (${tb.h_plinth_avg} м)`],
                    ['none', 'Только по полу (0 м → w₁=2,0 м)'],
                    ['custom', 'Задать вручную'],
                  ] as [Zone1WallHeightMode, string][]
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() =>
                      updateBasementPlan(
                        {
                          zone1WallHeightMode: mode,
                          ...(mode === 'custom' && draftPlan?.zone1WallHeightCustom === undefined
                            ? { zone1WallHeightCustom: tb.zone1WallHeight }
                            : {}),
                        },
                        true
                      )
                    }
                    className={`px-2.5 py-1.5 rounded-lg font-medium border transition cursor-pointer ${
                      inputZone1Mode === mode
                        ? 'bg-teal-600 text-white border-teal-400 shadow'
                        : 'bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-800'
                    }`}
                  >
                    {label}
                  </button>
                ))}

                <div className="flex items-center gap-1.5 ml-auto">
                  <label className="text-[10px] text-slate-400">h₁.ст, м:</label>
                  <NumericInput
                    min={0}
                    max={4}
                    aria-label="Высота 1-й зоны по стене h1.ст"
                    data-testid="zone1-wall-height-input"
                    value={inputZone1Height}
                    disabled={!isGeneralEditable}
                    onChange={(v) => {
                      if (v !== undefined) {
                        updateBasementPlan(
                          {
                            zone1WallHeightMode: 'custom',
                            zone1WallHeightCustom: Math.max(0, v),
                          },
                          true
                        );
                      }
                    }}
                    className="w-20 bg-slate-900 border border-teal-600/60 rounded-lg px-2 py-1 text-teal-200 font-mono text-xs outline-none focus:border-teal-400 disabled:cursor-not-allowed"
                  />
                </div>
              </div>
              <p className="text-[10px] text-slate-400">
                Пример: если 1-я зона начинается на цоколе высотой 1,30 м, то её ширина по полу составит w₁ = 2,0 − 1,30 = 0,70 м (2-я и 3-я зоны — по 2,0 м, 4-я — остаток пола).
              </p>
            </div>

            {/* Выбор Rцок (много труб 2.5 / мало труб 1.5 / свое) и кратности воздухообмена */}
            <div className={`grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs ${!isGeneralEditable ? 'opacity-75' : ''}`}>
              <div className="bg-slate-950/60 p-3.5 rounded-xl border border-slate-800 space-y-2">
                <span className="text-[11px] font-semibold text-slate-300 block">
                  Сопротивление цокольной стены Rцок (м²·°С/Вт):
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => updateBasementPlan({ R_plinth: 2.5 }, true)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
                      Math.abs(inputRPlinth - 2.5) < 0.001
                        ? 'bg-teal-600 text-white border-teal-400'
                        : 'bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-800'
                    }`}
                  >
                    2,5 (много труб)
                  </button>
                  <button
                    type="button"
                    onClick={() => updateBasementPlan({ R_plinth: 1.5 }, true)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
                      Math.abs(inputRPlinth - 1.5) < 0.001
                        ? 'bg-amber-600 text-white border-amber-400'
                        : 'bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-800'
                    }`}
                  >
                    1,5 (мало труб)
                  </button>
                  <NumericInput
                    min={0.2}
                    max={8}
                    aria-label="Произвольное Rцок"
                    value={inputRPlinth}
                    disabled={!isGeneralEditable}
                    onChange={(v) => {
                      if (v !== undefined) updateBasementPlan({ R_plinth: Math.max(0.2, v) }, true);
                    }}
                    className="w-20 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white font-mono text-xs outline-none disabled:cursor-not-allowed"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-800/80">
                  <div className="flex items-center gap-1">
                    <span className="text-[10px] text-slate-400">α<sub>в.цок</sub> =</span>
                    <NumericInput
                      min={1}
                      max={40}
                      step={0.1}
                      aria-label="Коэффициент теплоотдачи внутренней поверхности цоколя αв.цок"
                      value={inputAlphaVPlinth}
                      disabled={!isGeneralEditable}
                      onChange={(v) => handleNumericOverride('alpha_v_plinth_basement', v, 1)}
                      className="w-14 bg-slate-900 border border-slate-700 rounded px-1.5 py-0.5 text-blue-300 font-mono text-xs text-center outline-none disabled:cursor-not-allowed"
                    />
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="text-[10px] text-slate-400">α<sub>н.цок</sub> =</span>
                    <NumericInput
                      min={1}
                      max={50}
                      step={0.5}
                      aria-label="Коэффициент теплоотдачи наружной поверхности цоколя αн.цок"
                      value={inputAlphaNPlinth}
                      disabled={!isGeneralEditable}
                      onChange={(v) => handleNumericOverride('alpha_n_plinth_basement', v, 1)}
                      className="w-14 bg-slate-900 border border-slate-700 rounded px-1.5 py-0.5 text-amber-300 font-mono text-xs text-center outline-none disabled:cursor-not-allowed"
                    />
                  </div>
                  <span className="text-[10px] font-mono text-slate-400">
                    {tb.R_plinth_substituted}
                  </span>
                </div>
              </div>

              <div className="bg-slate-950/60 p-3.5 rounded-xl border border-slate-800 space-y-2">
                <span className="text-[11px] font-semibold text-slate-300 block">
                  Воздухообмен nа (1/ч) и αп перекрытия (Вт/м²·°С):
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] text-slate-400">nа =</span>
                    <NumericInput
                      min={0}
                      max={10}
                      aria-label="Кратность воздухообмена nа"
                      data-testid="basement-air-exchange-input"
                      value={inputAirExchange}
                      disabled={!isGeneralEditable}
                      onChange={(v) => {
                        if (v !== undefined) updateBasementPlan({ airExchangeRate: Math.max(0, v) }, true);
                      }}
                      className="w-16 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white font-mono text-xs outline-none focus:border-teal-500 disabled:cursor-not-allowed"
                    />
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] text-slate-400">αп =</span>
                    <NumericInput
                      min={1}
                      max={50}
                      aria-label="Коэффициент теплоотдачи со стороны подполья αп"
                      data-testid="basement-alpha-n-input"
                      value={inputAlphaN}
                      disabled={!isGeneralEditable}
                      onChange={(v) => {
                        if (v !== undefined) handleNumericOverride('alpha_n_basement', Math.max(1, v), 1);
                      }}
                      className="w-16 bg-slate-900 border border-blue-600/60 rounded-lg px-2 py-1 text-blue-200 font-mono text-xs outline-none focus:border-blue-400 disabled:cursor-not-allowed"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    {(
                      [
                        [17, '17 (схема)'],
                        [11, '11 (гладкое)'],
                        [12, '12 (СП)'],
                      ] as const
                    ).map(([aVal, aLabel]) => (
                      <button
                        key={aVal}
                        type="button"
                        onClick={() => handleNumericOverride('alpha_n_basement', aVal, 1)}
                        className={`px-2 py-1 rounded-lg text-[10px] font-medium border cursor-pointer ${
                          Math.abs(inputAlphaN - aVal) < 0.01
                            ? 'bg-blue-600 text-white border-blue-400'
                            : 'bg-slate-900 text-slate-300 border-slate-700 hover:text-white'
                        }`}
                      >
                        {aLabel}
                      </button>
                    ))}
                  </div>
                </div>
                <p className="text-[10px] text-slate-400">
                  Нижняя грань ПТП со стороны подполья (+): 11 — гладкая плита, 17 — ребристая, 12 — по табл. 6.4 СП (НЕ 23!).
                </p>
              </div>
            </div>
          </div>

          {/* Правая часть: интерактивная SVG-схема приведенного прямоугольника и 4 зон пола */}
          <div className="xl:col-span-5 bg-slate-950/80 border border-slate-800 rounded-xl p-4 flex flex-col justify-between">
            <div className="flex items-center justify-between text-xs mb-2">
              <span className="font-semibold text-slate-200">
                Схема приведенного плана L × B и зон пола
              </span>
              <span className="font-mono text-[11px] text-teal-400">
                {tb.longSide} × {tb.shortSide} м
              </span>
            </div>

            <svg
              viewBox={`0 0 ${svgW} ${svgH}`}
              className="w-full h-auto max-h-[225px] select-none"
              role="img"
              aria-label="Схема приведенного прямоугольника подвала и 4 зон пола по грунту"
            >
              {/* Zone 1 fill */}
              <rect x={rx} y={ry} width={drawW} height={drawH} fill="#0f766e33" />
              {/* Zone 2 fill */}
              {innerZ1 && (
                <rect
                  x={innerZ1.x}
                  y={innerZ1.y}
                  width={innerZ1.w}
                  height={innerZ1.h}
                  fill="#0284c733"
                  stroke="#38bdf8"
                  strokeWidth="0.8"
                  strokeDasharray="3 2"
                />
              )}
              {/* Zone 3 fill */}
              {innerZ2 && (
                <rect
                  x={innerZ2.x}
                  y={innerZ2.y}
                  width={innerZ2.w}
                  height={innerZ2.h}
                  fill="#6366f133"
                  stroke="#818cf8"
                  strokeWidth="0.8"
                  strokeDasharray="3 2"
                />
              )}
              {/* Zone 4 fill */}
              {innerZ3 && (
                <rect
                  x={innerZ3.x}
                  y={innerZ3.y}
                  width={innerZ3.w}
                  height={innerZ3.h}
                  fill="#f59e0b30"
                  stroke="#fbbf24"
                  strokeWidth="0.9"
                />
              )}

              {/* 4 walls (solid bright if active load-bearing, dashed muted if excluded) */}
              <line
                x1={rx}
                y1={ry}
                x2={rx + drawW}
                y2={ry}
                stroke={tb.activeWalls.top ? '#2dd4bf' : '#475569'}
                strokeWidth={tb.activeWalls.top ? 3.5 : 1.5}
                strokeDasharray={tb.activeWalls.top ? undefined : '5 4'}
              />
              <line
                x1={rx + drawW}
                y1={ry}
                x2={rx + drawW}
                y2={ry + drawH}
                stroke={tb.activeWalls.right ? '#2dd4bf' : '#475569'}
                strokeWidth={tb.activeWalls.right ? 3.5 : 1.5}
                strokeDasharray={tb.activeWalls.right ? undefined : '5 4'}
              />
              <line
                x1={rx}
                y1={ry + drawH}
                x2={rx + drawW}
                y2={ry + drawH}
                stroke={tb.activeWalls.bottom ? '#2dd4bf' : '#475569'}
                strokeWidth={tb.activeWalls.bottom ? 3.5 : 1.5}
                strokeDasharray={tb.activeWalls.bottom ? undefined : '5 4'}
              />
              <line
                x1={rx}
                y1={ry}
                x2={rx}
                y2={ry + drawH}
                stroke={tb.activeWalls.left ? '#2dd4bf' : '#475569'}
                strokeWidth={tb.activeWalls.left ? 3.5 : 1.5}
                strokeDasharray={tb.activeWalls.left ? undefined : '5 4'}
              />

              {/* Corner height labels */}
              <circle cx={rx} cy={ry} r="3.2" fill="#2dd4bf" />
              <text x={rx - 6} y={ry - 9} textAnchor="end" fontSize="10" fill="#99f6e4" fontFamily="monospace">
                h₁={tb.cornerHeights.tl}
              </text>
              <circle cx={rx + drawW} cy={ry} r="3.2" fill="#2dd4bf" />
              <text x={rx + drawW + 6} y={ry - 9} textAnchor="start" fontSize="10" fill="#99f6e4" fontFamily="monospace">
                h₂={tb.cornerHeights.tr}
              </text>
              <circle cx={rx + drawW} cy={ry + drawH} r="3.2" fill="#2dd4bf" />
              <text x={rx + drawW + 6} y={ry + drawH + 14} textAnchor="start" fontSize="10" fill="#99f6e4" fontFamily="monospace">
                h₃={tb.cornerHeights.br}
              </text>
              <circle cx={rx} cy={ry + drawH} r="3.2" fill="#2dd4bf" />
              <text x={rx - 6} y={ry + drawH + 14} textAnchor="end" fontSize="10" fill="#99f6e4" fontFamily="monospace">
                h₄={tb.cornerHeights.bl}
              </text>

              {/* Side length annotations */}
              <text x={rx + drawW / 2} y={ry - 10} textAnchor="middle" fontSize="10" fill={tb.activeWalls.top ? '#e2e8f0' : '#64748b'} fontFamily="monospace">
                L = {tb.longSide} м {!tb.activeWalls.top ? '(не учит.)' : ''}
              </text>
              <text x={rx + drawW / 2} y={ry + drawH + 16} textAnchor="middle" fontSize="10" fill={tb.activeWalls.bottom ? '#e2e8f0' : '#64748b'} fontFamily="monospace">
                L = {tb.longSide} м {!tb.activeWalls.bottom ? '(не учит.)' : ''}
              </text>
              <text
                x={rx - 14}
                y={ry + drawH / 2}
                textAnchor="middle"
                fontSize="10"
                fill={tb.activeWalls.left ? '#e2e8f0' : '#64748b'}
                fontFamily="monospace"
                transform={`rotate(-90 ${rx - 14} ${ry + drawH / 2})`}
              >
                B = {tb.shortSide} м
              </text>
              <text
                x={rx + drawW + 14}
                y={ry + drawH / 2}
                textAnchor="middle"
                fontSize="10"
                fill={tb.activeWalls.right ? '#e2e8f0' : '#64748b'}
                fontFamily="monospace"
                transform={`rotate(90 ${rx + drawW + 14} ${ry + drawH / 2})`}
              >
                B = {tb.shortSide} м
              </text>

              {/* Center label centered inside Zone 4 (or plan center) with clean backdrop */}
              {(() => {
                const cx = innerZ3 ? innerZ3.x + innerZ3.w / 2 : rx + drawW / 2;
                const cy = innerZ3 ? innerZ3.y + innerZ3.h / 2 : ry + drawH / 2;
                return (
                  <g>
                    <rect
                      x={cx - 56}
                      y={cy - 10}
                      width={112}
                      height={20}
                      rx={4}
                      fill="#020617cc"
                      stroke="#fbbf2444"
                      strokeWidth="0.7"
                    />
                    <text
                      x={cx}
                      y={cy + 4}
                      textAnchor="middle"
                      fontSize="10.5"
                      fontWeight="bold"
                      fill="#fef08a"
                      fontFamily="monospace"
                    >
                      Fпол = {tb.floorArea} м²
                    </text>
                  </g>
                );
              })()}
            </svg>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400 pt-2 border-t border-slate-800/80">
              <span>━━ Наружная несущая (учитывается)</span>
              <span>╌╌ Смежная (исключена)</span>
              <span className="font-mono text-teal-300">1-я зона по полу: w₁ = {w1.toFixed(2)} м</span>
            </div>
          </div>
        </div>

        {/* Таблица 4 зон пола по грунту (с учетом начала 1-й зоны на заглубленном цоколе) */}
        <div className="overflow-x-auto bg-slate-950/60 rounded-xl border border-slate-800">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 bg-slate-950 font-semibold">
                <th className="py-2.5 px-3">Зона</th>
                <th className="py-2.5 px-3 text-right">Rᵢ, м²·°С/Вт</th>
                <th className="py-2.5 px-3 text-right">По стене hст, м</th>
                <th className="py-2.5 px-3 text-right">По полу wᵢ, м</th>
                <th className="py-2.5 px-3 text-right">Fстена, м²</th>
                <th className="py-2.5 px-3 text-right">Fпол, м²</th>
                <th className="py-2.5 px-3 text-right">Fᵢ итого, м²</th>
                <th className="py-2.5 px-3 text-right">Fᵢ / Rᵢ, Вт/°С</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-mono">
              {tb.zones.map((z) => (
                <tr key={z.zoneIndex} className="hover:bg-slate-900/50">
                  <td className="py-2 px-3 font-sans font-semibold text-white">
                    Зона {z.zoneIndex}
                    {z.zoneIndex === 1 && tb.zone1WallHeight > 0 && (
                      <span className="ml-1.5 text-[10px] text-teal-400 font-normal">
                        ({tb.zone1WallHeightLabel})
                      </span>
                    )}
                  </td>
                  <td className="py-2 px-3 text-right text-slate-300">{z.R_zone.toFixed(1)}</td>
                  <td className="py-2 px-3 text-right text-slate-400">{z.wallBandHeight.toFixed(2)}</td>
                  <td className="py-2 px-3 text-right text-blue-300">{z.floorStripWidth.toFixed(2)}</td>
                  <td className="py-2 px-3 text-right text-slate-300">{z.area_wall.toFixed(2)}</td>
                  <td className="py-2 px-3 text-right text-slate-300">{z.area_floor.toFixed(2)}</td>
                  <td className="py-2 px-3 text-right text-white font-semibold">{z.area_total.toFixed(2)}</td>
                  <td className="py-2 px-3 text-right text-emerald-400">{z.F_over_R.toFixed(3)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t-2 border-slate-700 bg-slate-950 font-mono font-bold text-slate-200">
              <tr>
                <td colSpan={6} className="py-2.5 px-3 font-sans text-right">
                  Итого по 4 зонам (Rпол = ΣFᵢ / Σ(Fᵢ/Rᵢ) = {tb.totalFloorGroundArea} / {tb.sum_F_over_R_floor} = <span className="text-amber-400">{tb.R_floor_eq} м²·°С/Вт</span>):
                </td>
                <td className="py-2.5 px-3 text-right text-white">{tb.totalFloorGroundArea.toFixed(2)}</td>
                <td className="py-2.5 px-3 text-right text-emerald-400">{tb.sum_F_over_R_floor.toFixed(3)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* 2. ИНЖЕНЕРНЫЕ СЕТИ И ТЕПЛОВОЙ БАЛАНС ПОДВАЛА (СП 2.04.01-2020 Прил. К.1) */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div>
            <h3 className="text-base font-semibold text-white flex items-center space-x-2">
              <Network className="w-5 h-5 text-amber-400" />
              <span>2. Инженерные сети в подвале и тепловой баланс (СП 2.04.01-2020, Прил. К.1)</span>
            </h3>
            <p className="text-xs text-slate-400 mt-1">
              Выберите учитываемые сети (СО, ГВС, ТС), введите общую длину контура, укажите одиночный контур или разделенный на подачу и обратку, и температуры теплоносителя.
            </p>
          </div>
        </div>

        {/* Карточки инженерных сетей СО, ГВС, ТС */}
        <div className="space-y-4">
            <div
              className="grid grid-cols-1 lg:grid-cols-3 gap-4"
              onClick={!isBasementLicensed ? () => onRequireBasementLicense?.('Для изменения параметров инженерных сетей подвала введите ключ доступа.') : undefined}
            >
              {tb.networks.map((net) => {
                const cfg = getDraftNetworkCfg(net.config);
                return (
                  <div
                    key={cfg.id}
                    className={`p-4 rounded-xl border space-y-3 transition ${
                      cfg.enabled
                        ? 'bg-slate-950/80 border-slate-700'
                        : 'bg-slate-950/30 border-slate-800/60 opacity-60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
                      <label className={`flex items-center gap-2 ${isNetworkSpecEditable ? 'cursor-pointer' : 'cursor-not-allowed'}`}>
                        <input
                          type="checkbox"
                          checked={cfg.enabled}
                          disabled={!isNetworkSpecEditable}
                          onChange={(e) => updateNetwork(cfg.id, { enabled: e.target.checked })}
                          className="rounded border-slate-600 text-teal-500 cursor-pointer disabled:cursor-not-allowed"
                        />
                        <span className="font-bold text-sm text-white">{cfg.name}</span>
                        {isBasementLocked && <Lock className="w-3 h-3 text-slate-500" />}
                      </label>
                      <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-amber-300">
                        Rиз = {net.R_ins}
                      </span>
                    </div>

                    {/* Одиночный контур или разделенный на подачу и обратку (ДОСТУПНО и после «Рассчитать») */}
                    <div className="space-y-1">
                      <span className="text-[11px] text-slate-400 block">Схема контура:</span>
                      <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                        <button
                          type="button"
                          disabled={!cfg.enabled || !isGeneralEditable}
                          onClick={() => updateNetwork(cfg.id, { contourMode: 'split' })}
                          className={`px-2 py-1.5 rounded-lg border font-medium transition cursor-pointer disabled:cursor-not-allowed ${
                            cfg.contourMode === 'split'
                              ? 'bg-teal-600/25 border-teal-500/60 text-teal-200'
                              : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                          }`}
                        >
                          Подача + обратка
                        </button>
                        <button
                          type="button"
                          disabled={!cfg.enabled || !isGeneralEditable}
                          onClick={() => updateNetwork(cfg.id, { contourMode: 'single' })}
                          className={`px-2 py-1.5 rounded-lg border font-medium transition cursor-pointer disabled:cursor-not-allowed ${
                            cfg.contourMode === 'single'
                              ? 'bg-blue-600/25 border-blue-500/60 text-blue-200'
                              : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                          }`}
                        >
                          Одиночный контур
                        </button>
                      </div>
                    </div>

                    {/* Длина контура целиком (ДОСТУПНА после «Рассчитать») и характеристики трубы (ЗАФИКСИРОВАНЫ) */}
                    <div className="grid grid-cols-2 gap-2.5 text-xs">
                      <div>
                        <label className="text-[10px] text-blue-300 font-medium block mb-1">
                          Общая длина контура lобщ, м:
                        </label>
                        <NumericInput
                          min={0}
                          disabled={!cfg.enabled || !isGeneralEditable}
                          aria-label={`Длина контура ${cfg.shortName}`}
                          value={cfg.totalLength}
                          onChange={(v) => {
                            if (v !== undefined) updateNetwork(cfg.id, { totalLength: Math.max(0, v) });
                          }}
                          className="w-full bg-slate-900 border border-blue-500/50 rounded-lg px-2 py-1 text-blue-300 font-mono font-semibold text-xs outline-none focus:border-blue-400 disabled:cursor-not-allowed"
                        />
                        {cfg.contourMode === 'split' && (
                          <span className="text-[10px] text-slate-500 font-mono block mt-0.5">
                            под: {net.l_supply}м + обр: {net.l_return}м
                          </span>
                        )}
                      </div>

                      <div className={isBasementLocked ? 'opacity-65' : ''}>
                        <label className="text-[10px] text-slate-400 block mb-1">
                          Внутр. диаметр dвн, мм:
                        </label>
                        <NumericInput
                          min={5}
                          disabled={!cfg.enabled || !isNetworkSpecEditable}
                          aria-label={`Внутренний диаметр трубы ${cfg.shortName}`}
                          value={cfg.diameterMm}
                          onChange={(v) => {
                            if (v !== undefined) updateNetwork(cfg.id, { diameterMm: Math.max(5, v) });
                          }}
                          className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white font-mono text-xs outline-none disabled:cursor-not-allowed"
                        />
                        <span className="text-[10px] text-slate-500 font-mono block mt-0.5">
                          rвн = {net.r_inner} м
                        </span>
                      </div>

                      <div className={isBasementLocked ? 'opacity-65' : ''}>
                        <label className="text-[10px] text-slate-400 block mb-1">
                          Толщина изоляции δиз, мм:
                        </label>
                        <NumericInput
                          min={1}
                          disabled={!cfg.enabled || !isNetworkSpecEditable}
                          aria-label={`Толщина изоляции ${cfg.shortName}`}
                          value={cfg.insulationThicknessMm}
                          onChange={(v) => {
                            if (v !== undefined)
                              updateNetwork(cfg.id, { insulationThicknessMm: Math.max(1, v) });
                          }}
                          className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white font-mono text-xs outline-none disabled:cursor-not-allowed"
                        />
                      </div>

                      <div className={isBasementLocked ? 'opacity-65' : ''}>
                        <label className="text-[10px] text-slate-400 block mb-1">
                          λ изоляции, Вт/(м·°С):
                        </label>
                        <NumericInput
                          min={0.01}
                          disabled={!cfg.enabled || !isNetworkSpecEditable}
                          aria-label={`Теплопроводность изоляции ${cfg.shortName}`}
                          value={cfg.insulationLambda}
                          onChange={(v) => {
                            if (v !== undefined)
                              updateNetwork(cfg.id, { insulationLambda: Math.max(0.01, v) });
                          }}
                          className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white font-mono text-xs outline-none disabled:cursor-not-allowed"
                        />
                      </div>

                      <div className={isBasementLocked ? 'opacity-65' : ''}>
                        <label className="text-[10px] text-amber-300 block mb-1">
                          {cfg.contourMode === 'split' ? 'Темп. подачи tпод, °C:' : 'Темп. воды t, °C:'}
                        </label>
                        <NumericInput
                          min={10}
                          max={150}
                          disabled={!cfg.enabled || !isNetworkSpecEditable}
                          aria-label={`Температура подачи ${cfg.shortName}`}
                          value={cfg.t_supply}
                          onChange={(v) => {
                            if (v !== undefined)
                              updateNetwork(cfg.id, {
                                t_supply: v,
                                ...(cfg.contourMode === 'single' ? { t_return: v } : {}),
                              });
                          }}
                          className="w-full bg-slate-900 border border-amber-700/60 rounded-lg px-2 py-1 text-amber-300 font-mono font-bold text-xs outline-none disabled:cursor-not-allowed"
                        />
                      </div>

                      {cfg.contourMode === 'split' ? (
                        <div className={isBasementLocked ? 'opacity-65' : ''}>
                          <label className="text-[10px] text-sky-300 block mb-1">
                            Темп. обратки tобр, °C:
                          </label>
                          <NumericInput
                            min={10}
                            max={150}
                            disabled={!cfg.enabled || !isNetworkSpecEditable}
                            aria-label={`Температура обратки ${cfg.shortName}`}
                            value={cfg.t_return}
                            onChange={(v) => {
                              if (v !== undefined) updateNetwork(cfg.id, { t_return: v });
                            }}
                            className="w-full bg-slate-900 border border-sky-700/60 rounded-lg px-2 py-1 text-sky-300 font-mono font-bold text-xs outline-none disabled:cursor-not-allowed"
                          />
                        </div>
                      ) : (
                        <div className="flex flex-col justify-end">
                          <span className="text-[10px] text-slate-500">
                            Одиночный трубопровод без деления на подачу/обратку
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Живые итоги по сети */}
                    <div className="pt-2 border-t border-slate-800/80 flex flex-wrap justify-between gap-1 text-[11px] font-mono text-slate-300">
                      <span title="rнар = dвн/2 + δиз">rнар = {net.r_outer} м</span>
                      <span>F = {net.totalArea} м²</span>
                      <span className="text-emerald-400">F/Rиз = {net.totalU} Вт/°С</span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Сводная таблица активных ветвей сетей */}
            {tb.activeBranches.length > 0 && (
              <div className="overflow-x-auto bg-slate-950/60 rounded-xl border border-slate-800">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400 bg-slate-950 font-semibold">
                      <th className="py-2 px-3">Ветвь сети</th>
                      <th className="py-2 px-3 text-right">dвн, мм</th>
                      <th className="py-2 px-3 text-right">Длина l, м</th>
                      <th className="py-2 px-3 text-right">t, °C</th>
                      <th className="py-2 px-3 text-right">rнар = dвн/2+δ, м</th>
                      <th className="py-2 px-3 text-right">F = 2πrнар·l, м²</th>
                      <th className="py-2 px-3 text-right">Rиз, м²·°С/Вт</th>
                      <th className="py-2 px-3 text-right">F/Rиз, Вт/°С</th>
                      <th className="py-2 px-3 text-right">t·F/Rиз, Вт</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 font-mono">
                    {tb.activeBranches.map((b, i) => (
                      <tr key={i} className="hover:bg-slate-900/50">
                        <td className="py-1.5 px-3 font-sans text-white font-medium">{b.label}</td>
                        <td className="py-1.5 px-3 text-right text-slate-300">{b.d_inner_mm}</td>
                        <td className="py-1.5 px-3 text-right text-blue-300">{b.length}</td>
                        <td className="py-1.5 px-3 text-right text-amber-300 font-bold">{b.temp}</td>
                        <td className="py-1.5 px-3 text-right text-slate-300">{b.r_outer}</td>
                        <td className="py-1.5 px-3 text-right text-slate-200">{b.area}</td>
                        <td className="py-1.5 px-3 text-right text-slate-300">{b.R_ins}</td>
                        <td className="py-1.5 px-3 text-right text-emerald-400">{b.U_branch}</td>
                        <td className="py-1.5 px-3 text-right text-cyan-300">{b.Q_num}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="border-t-2 border-slate-700 bg-slate-950 font-mono font-bold text-slate-200">
                    <tr>
                      <td colSpan={7} className="py-2 px-3 font-sans text-right">
                        Сумма по активным сетям ({tb.activeBranches.length} ветв.):
                      </td>
                      <td className="py-2 px-3 text-right text-emerald-400">{tb.sum_U_pipes}</td>
                      <td className="py-2 px-3 text-right text-cyan-300">{tb.sum_Q_pipes_num}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
        </div>
      </div>

      {/* Проверка отсутствия конденсата на надземной и подземной частях цоколя */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <h3 className="text-base font-semibold text-white flex items-center space-x-2">
            <Droplets className="w-5 h-5 text-teal-400" />
            <span>Проверка выпадения конденсата на надземной (τвᴴС) и подземной (τвᴴСП) частях цоколя</span>
          </h3>

          {hasHandlers && (
            <div
              className={`flex flex-wrap items-center gap-3 text-xs ${!isGeneralEditable ? 'opacity-75' : ''}`}
              onClick={!isBasementLicensed ? () => onRequireBasementLicense?.('Для изменения параметров подвала введите ключ доступа.') : undefined}
            >
              <div className="flex items-center gap-1.5 bg-slate-950 px-2.5 py-1.5 rounded-xl border border-slate-800">
                <label className="text-[11px] text-slate-300">φ<sub>п</sub>:</label>
                <NumericInput
                  aria-label="Относительная влажность в подвале φп, %"
                  data-testid="basement-rh-input"
                  min={20}
                  max={100}
                  step={1}
                  disabled={!isGeneralEditable}
                  value={inputRH}
                  onChange={(v) => {
                    if (v !== undefined) handleCrawlSpacePipeField('crawlSpaceRHOverride', Math.min(100, Math.max(20, v)));
                  }}
                  className="w-14 bg-slate-900 border border-slate-700 rounded-lg px-1.5 py-0.5 text-teal-300 font-mono text-xs text-center outline-none disabled:cursor-not-allowed"
                />
                <span className="text-[11px] text-slate-400">%</span>
              </div>

              <div className="flex items-center gap-1.5 bg-slate-950 px-2.5 py-1.5 rounded-xl border border-slate-800">
                <label className="text-[11px] text-slate-300">Ручн. t<sub>п</sub>:</label>
                <NumericInput
                  allowEmpty
                  aria-label="Ручная температура воздуха в подвале tп"
                  data-testid="basement-manual-tp-input"
                  min={-20}
                  max={35}
                  step={0.1}
                  disabled={!isGeneralEditable}
                  placeholder={`${tb.t_p_calculated}`}
                  value={inputManualTp}
                  onChange={(v) => handleCrawlSpacePipeField('crawlSpaceTempOverride', v)}
                  className="w-16 bg-slate-900 border border-slate-700 rounded-lg px-1.5 py-0.5 text-amber-300 font-mono text-xs text-center outline-none disabled:cursor-not-allowed"
                />
                <span className="text-[11px] text-slate-400">°C</span>
                {inputManualTp !== undefined && isGeneralEditable && (
                  <button
                    type="button"
                    data-testid="basement-manual-tp-reset"
                    onClick={() => handleCrawlSpacePipeField('crawlSpaceTempOverride', undefined)}
                    className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                    title="Авто из теплового баланса"
                  >
                    <RotateCcw className="w-3 h-3 text-amber-400" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5 bg-slate-950 px-2.5 py-1.5 rounded-xl border border-slate-800">
                <label className="text-[11px] text-slate-300">α<sub>в.цок</sub>:</label>
                <NumericInput
                  aria-label="Коэффициент теплоотдачи внутренней поверхности цоколя αв.цок"
                  data-testid="basement-alpha-plinth-input"
                  min={1}
                  max={40}
                  step={0.1}
                  disabled={!isGeneralEditable}
                  value={inputAlphaVPlinth}
                  onChange={(v) => handleNumericOverride('alpha_v_plinth_basement', v, 1)}
                  className="w-14 bg-slate-900 border border-slate-700 rounded-lg px-1.5 py-0.5 text-blue-300 font-mono text-xs text-center outline-none disabled:cursor-not-allowed"
                />
                {[17, 8.7].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    data-testid={`basement-alpha-v-plinth-preset-${preset}`}
                    onClick={() => handleNumericOverride('alpha_v_plinth_basement', preset, 1)}
                    className={`px-1.5 py-0.5 rounded text-[10px] border cursor-pointer ${
                      Math.abs(inputAlphaVPlinth - preset) < 0.05
                        ? 'bg-blue-600 text-white border-blue-400'
                        : 'bg-slate-800 text-slate-300 border-slate-700'
                    }`}
                  >
                    {String(preset).replace('.', ',')}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5 bg-slate-950 px-2.5 py-1.5 rounded-xl border border-slate-800">
                <label className="text-[11px] text-slate-300">α<sub>н.цок</sub>:</label>
                <NumericInput
                  aria-label="Коэффициент теплоотдачи наружной поверхности цоколя αн.цок"
                  data-testid="basement-alpha-n-plinth-input"
                  min={1}
                  max={50}
                  step={0.5}
                  disabled={!isGeneralEditable}
                  value={inputAlphaNPlinth}
                  onChange={(v) => handleNumericOverride('alpha_n_plinth_basement', v, 1)}
                  className="w-14 bg-slate-900 border border-slate-700 rounded-lg px-1.5 py-0.5 text-amber-300 font-mono text-xs text-center outline-none disabled:cursor-not-allowed"
                />
                {[23, 17, 12].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    data-testid={`basement-alpha-n-plinth-preset-${preset}`}
                    onClick={() => handleNumericOverride('alpha_n_plinth_basement', preset, 1)}
                    className={`px-1.5 py-0.5 rounded text-[10px] border cursor-pointer ${
                      Math.abs(inputAlphaNPlinth - preset) < 0.05
                        ? 'bg-blue-600 text-white border-blue-400'
                        : 'bg-slate-800 text-slate-300 border-slate-700'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 text-xs font-mono">
          <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
            <span className="text-slate-400 font-sans block font-semibold mb-1">
              Воздух в подвале (tп, φп):
            </span>
            <div className="text-teal-300 text-sm font-bold">
              tп = {basement.crawlSpaceTemp_t_p} °C, φп = {basement.crawlSpaceRH}%
            </div>
            <p className="text-[11px] font-sans text-slate-400 mt-1.5">
              E({basement.crawlSpaceTemp_t_p}°) = <span className="font-mono text-slate-200">{basement.E_p} Па</span> → eп = φп·E = <span className="font-mono text-teal-300 font-bold">{basement.e_p} Па</span>.
            </p>
            <p className="text-[11px] font-mono text-slate-300 mt-1.5 break-words">
              {tb.R_plinth_symbolic} = {tb.R_plinth_substituted}
            </p>
          </div>

          <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
            <span className="text-slate-400 font-sans block font-semibold mb-1">
              Точка росы подвала tр.п и снаружи цоколя τнᴴС:
            </span>
            <div className="text-blue-400 text-sm font-bold">
              tр.п = {basement.dew_point_basement} °C | τнᴴС = {tb.tau_n_plinth_above} °C
            </div>
            <p className="text-[11px] font-sans text-slate-400 mt-1.5">
              αв.цок = {basement.alpha_v_plinth}, αн.цок = {basement.alpha_n_plinth} Вт/(м²·°С).
            </p>
            <p className="text-[11px] font-mono text-amber-300/90 mt-1 break-words">
              {tb.tau_n_plinth_above_symbolic} = {tb.tau_n_plinth_above_substituted}
            </p>
          </div>

          <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
            <span className="text-slate-400 font-sans block font-semibold mb-1">
              Надземный цоколь τвᴴС (Rцок={tb.R_plinth}):
            </span>
            <div
              className={`text-sm font-bold ${
                tb.tau_v_plinth_above > basement.dew_point_basement && basement.e_p < basement.E_tau_plinth_above
                  ? 'text-emerald-400'
                  : 'text-rose-400'
              }`}
            >
              τвᴴС = {tb.tau_v_plinth_above} °C
            </div>
            <p className="text-[11px] font-mono text-slate-300 mt-1 break-words">
              {tb.tau_v_plinth_above_symbolic} = {tb.tau_v_plinth_above_substituted}
            </p>
            <p
              className={`text-[11px] font-sans mt-1.5 ${
                tb.tau_v_plinth_above > basement.dew_point_basement && basement.e_p < basement.E_tau_plinth_above
                  ? 'text-emerald-400'
                  : 'text-rose-400'
              }`}
            >
              {tb.tau_v_plinth_above > basement.dew_point_basement && basement.e_p < basement.E_tau_plinth_above
                ? `τвᴴС > tр.п (${tb.tau_v_plinth_above} > ${basement.dew_point_basement}°C); eп < E(τвᴴС) (${basement.e_p} < ${basement.E_tau_plinth_above} Па) ✓`
                : `τвᴴС ≤ tр.п или eп ≥ E(τвᴴС) (${basement.e_p} ≥ ${basement.E_tau_plinth_above} Па) — риск конденсата!`}
            </p>
          </div>

          <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
            <span className="text-slate-400 font-sans block font-semibold mb-1">
              Подземный цоколь τвᴴСП (R₁=2,1):
            </span>
            <div
              className={`text-sm font-bold ${
                tb.tau_v_plinth_below > basement.dew_point_basement && basement.e_p < basement.E_tau_plinth_below
                  ? 'text-emerald-400'
                  : 'text-rose-400'
              }`}
            >
              τвᴴСП = {tb.tau_v_plinth_below} °C
            </div>
            <p className="text-[11px] font-mono text-slate-300 mt-1 break-words">
              {tb.tau_v_plinth_below_symbolic} = {tb.tau_v_plinth_below_substituted}
            </p>
            <p
              className={`text-[11px] font-sans mt-1.5 ${
                tb.tau_v_plinth_below > basement.dew_point_basement && basement.e_p < basement.E_tau_plinth_below
                  ? 'text-emerald-400'
                  : 'text-rose-400'
              }`}
            >
              {tb.tau_v_plinth_below > basement.dew_point_basement && basement.e_p < basement.E_tau_plinth_below
                ? `τвᴴСП > tр.п (${tb.tau_v_plinth_below} > ${basement.dew_point_basement}°C); eп < E(τвᴴСП) (${basement.e_p} < ${basement.E_tau_plinth_below} Па) ✓`
                : `τвᴴСП ≤ tр.п или eп ≥ E(τвᴴСП) (${basement.e_p} ≥ ${basement.E_tau_plinth_below} Па) — риск конденсата!`}
            </p>
          </div>
        </div>
      </div>

      {/* Пароизоляция перекрытия над техподпольем (ДОСТУПНА даже после «Рассчитать») */}
      {hasHandlers && (
        <div
          className={!isGeneralEditable ? 'opacity-75' : ''}
          onClick={!isBasementLicensed ? () => onRequireBasementLicense?.('Для изменения пароизоляции перекрытия подвала введите ключ доступа.') : undefined}
        >
          <div className={!isBasementLicensed ? 'pointer-events-none select-none' : ''}>
            <VaporBarrierEditor
              title="Пароизоляция перекрытия над техподпольем (предпочтительно своя / Приложение Н)"
              subtitle="При конденсации добавьте пароизоляцию самостоятельно (предпочтительно «Своя пароизоляция»). Можно изменять многократно и после расчёта; в отчёт войдут оба расчёта и оба графика"
              config={activeOv.basementVaporBarrier}
              applied={basement.vaporBarrier}
              supportAuto={false}
              hasCondensation={basement.moistureCondensationRisk}
              totalRp={basement.total_R_p}
              placements={BASEMENT_VB_PLACEMENTS}
              defaultPlacement="before_insulation"
              accent="indigo"
              testIdPrefix="basement"
              onChange={(next) =>
                applyBasementOverrideUpdate(
                  (prev) => ({
                    ...prev,
                    basementVaporBarrier: next,
                  }),
                  true
                )
              }
            />
          </div>
        </div>
      )}

      {/* Нижняя кнопка «Рассчитать» при наличии нерассчитанных правок подвала */}
      {hasPendingChanges && !isBasementLocked && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-amber-950/40 border border-amber-500/50 rounded-2xl p-4 shadow-lg">
          <div className="text-xs text-amber-200">
            <span className="font-bold">Есть нерассчитанные изменения параметров подвала.</span>
            <span className="block text-[11px] text-amber-300/80 mt-0.5">
              Нажмите «Рассчитать», чтобы пересчитать тепловой баланс и зоны пола. После расчёта параметры подвала будут зафиксированы.
            </span>
          </div>
          <button
            type="button"
            onClick={handleCalculateBasementClick}
            className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-lg transition flex items-center justify-center gap-2 shrink-0 cursor-pointer"
          >
            <Calculator className="w-4 h-4" />
            <span>Рассчитать</span>
          </button>
        </div>
      )}

      {/* Слои перекрытия над техподпольем */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4">
        <h3 className="text-base font-semibold text-white flex items-center space-x-2">
          <Layers className="w-5 h-5 text-teal-400" />
          <span>Послойная структура перекрытия над техподпольем ({basement.construction.id})</span>
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 bg-slate-950/60 font-semibold">
                <th className="py-2.5 px-3">№</th>
                <th className="py-2.5 px-3">Наименование слоя</th>
                <th className="py-2.5 px-3">Материал</th>
                <th className="py-2.5 px-3">Толщина δ (мм)</th>
                <th className="py-2.5 px-3">λ (Вт/м·°С)</th>
                <th className="py-2.5 px-3">R (м²·°С/Вт)</th>
                <th className="py-2.5 px-3">s (Вт/м²·°С)</th>
                <th className="py-2.5 px-3">D = R·s</th>
                <th className="py-2.5 px-3">μ (мг/м·ч·Па)</th>
                <th className="py-2.5 px-3">Rп (м²·ч·Па/мг)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-mono">
              {basement.layers.map((l, idx) => (
                <tr
                  key={idx}
                  className={`hover:bg-slate-800/30 transition ${
                    l.isVaporBarrier ? 'bg-cyan-950/20' : ''
                  }`}
                >
                  <td className="py-2 px-3 text-slate-400">{idx + 1}</td>
                  <td className="py-2 px-3 font-sans text-white font-medium">{l.name}</td>
                  <td className="py-2 px-3 font-sans text-slate-300">{l.materialName}</td>
                  <td className="py-2 px-3 text-blue-300">
                    {l.thickness * 1000 < 10
                      ? +(l.thickness * 1000).toFixed(2)
                      : Math.round(l.thickness * 1000)}
                  </td>
                  <td className="py-2 px-3 text-slate-300">{l.lambda}</td>
                  <td className="py-2 px-3 text-emerald-400 font-semibold">{l.R.toFixed(3)}</td>
                  <td className="py-2 px-3 text-slate-300">{l.s}</td>
                  <td className="py-2 px-3 text-amber-400">{l.D.toFixed(2)}</td>
                  <td className="py-2 px-3 text-slate-300">{l.mu}</td>
                  <td className="py-2 px-3 text-cyan-300">{l.R_p.toFixed(3)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t-2 border-slate-800 bg-slate-950 font-mono font-bold text-slate-200">
              <tr>
                <td colSpan={3} className="py-2.5 px-3 font-sans text-right">
                  Суммарно по перекрытию (с 1/37 и 1/77 для Rп):
                </td>
                <td className="py-2.5 px-3 text-white">
                  {Math.round(basement.layers.reduce((sum, l) => sum + l.thickness, 0) * 1000)} мм
                </td>
                <td className="py-2.5 px-3">—</td>
                <td className="py-2.5 px-3 text-emerald-400">{baseSumRLayers.toFixed(3)}</td>
                <td className="py-2.5 px-3">—</td>
                <td className="py-2.5 px-3 text-amber-400">{baseSumDLayers.toFixed(2)}</td>
                <td className="py-2.5 px-3">—</td>
                <td className="py-2.5 px-3 text-cyan-400">{basement.total_R_p.toFixed(2)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* ПОШАГОВЫЕ ФОРМУЛЫ РАСЧЕТА ПОДВАЛА И ПЕРЕКРЫТИЯ С ПОЛНОЙ ПОДСТАНОВКОЙ ЧИСЕЛ */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4">
        <div className="flex items-center space-x-2 border-b border-slate-800 pb-3">
          <Calculator className="w-5 h-5 text-teal-400" />
          <h3 className="text-base font-bold text-white">
            Формулы и подробные вычисления подвала и перекрытия с подстановкой значений
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs font-mono">
          {/* 0. Определение минимального требуемого сопротивления перекрытия Rmin.пер */}
          <div
            data-testid="basement-rmin-formula-card"
            className="bg-slate-950 p-4 rounded-xl border border-amber-500/40 space-y-2 md:col-span-2"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-amber-300 font-sans font-semibold">
                0. Минимальное требуемое сопротивление перекрытия R<sub>min.пер</sub> (условия эксплуатации ПТП — «{internalConditions.basementExploitationConditions}»):
              </span>
              <span className="text-[11px] font-sans text-amber-300 bg-amber-950/60 border border-amber-500/30 rounded-lg px-2.5 py-0.5">
                Rmin.пер = {basement.R_required.toFixed(2)} м²·°С/Вт {basement.isRMinManual ? '(ручной ввод)' : '(авто)'}
              </span>
            </div>
            <div className="text-teal-300 break-words">
              {basement.R_min_symbolic} = {basement.R_min_substituted}
            </div>
            {basement.isRMinManual && (
              <div className="text-amber-300 break-words">
                → Принято пользователем: <b className="text-white">{basement.R_required.toFixed(2)} м²·°С/Вт</b>
              </div>
            )}
            <div className="text-blue-300 break-words">
              {basement.R_without_ins_symbolic} = {basement.R_without_ins_substituted} <span className="text-slate-400 font-sans">({basement.alpha_n_label})</span>
            </div>
            <div className="text-emerald-300 break-words">
              {basement.delta_ins_symbolic} = {basement.delta_ins_substituted} (принято δ<sub>ут</sub> = <b>{Math.round(basement.delta_insulation_adopted * 1000)} мм</b>)
            </div>
            <div className="text-amber-200 break-words pt-1 border-t border-slate-800">
              Перерасчёт по фактической t<sub>п</sub> = {basement.crawlSpaceTemp_t_p}°C: {basement.R_req_actual_tp_symbolic} = {basement.R_req_actual_tp_substituted}; {basement.delta_ins_warm_symbolic} = {basement.delta_ins_warm_substituted}
            </div>
          </div>

          {/* 1. Приведение к прямоугольнику и цоколь */}
          <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-2">
            <span className="text-slate-400 font-sans block font-semibold">
              1. Приведение плана к прямоугольнику, объем V<sub>п</sub> и цоколь (h<sub>цок.ср</sub>, F<sub>цок</sub>):
            </span>
            <div className="text-blue-300">
              {tb.dimensionInputMode === 'two_sides'
                ? `Fпол = L · B = ${tb.longSide} · ${tb.shortSide} = ${tb.floorArea} м²`
                : `B = Fпол / L = ${tb.floorArea} / ${tb.longSide} = ${tb.shortSide} м`}
              ; V<sub>п</sub> = F<sub>пол</sub> · H<sub>под</sub> = {tb.floorArea} · {tb.basementHeight} = <b className="text-white">{tb.volume} м³</b>
            </div>
            <div className="text-teal-300 break-words">
              F<sub>цок</sub> = Σ(h̄<sub>i</sub> · l<sub>i</sub>) = {plinthAreaFormulaExpr || '0'} = <b className="text-white">{tb.area_plinth} м²</b>
            </div>
            <div className="text-slate-300 break-words">
              h<sub>цок.ср</sub> = F<sub>цок</sub> / P<sub>акт</sub> = {tb.area_plinth} / ({activePerimExpr || '0'}) = <b className="text-white">{tb.h_plinth_avg} м</b>;{' '}
              h<sub>загл</sub> = H<sub>под</sub> − h<sub>цок.ср</sub> = {tb.basementHeight} − {tb.h_plinth_avg} = <b className="text-white">{tb.h_buried} м</b>
            </div>
          </div>

          {/* 2. Зоны пола и приведенное Rпол */}
          <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-2">
            <span className="text-slate-400 font-sans block font-semibold">
              2. Расчет зон пола по грунту F₁..F₄ и приведенного R<sub>пол</sub>:
            </span>
            <div className="text-slate-300 space-y-1">
              {tb.zones.map((z) => (
                <div key={z.zoneIndex} className="text-[11px] break-words">
                  F<sub>{z.zoneIndex}</sub> (R={z.R_zone}): {z.formulaSummary} = <b>{z.area_total.toFixed(2)} м²</b>; F<sub>{z.zoneIndex}</sub>/R<sub>{z.zoneIndex}</sub> = <b>{z.F_over_R.toFixed(3)}</b>
                </div>
              ))}
            </div>
            <div className="text-amber-300 break-words pt-1 border-t border-slate-800/80">
              R<sub>пол</sub> = ΣF<sub>i</sub> / Σ(F<sub>i</sub>/R<sub>i</sub>) = ({zonesSumFExpr}) / ({zonesSumFOverRExpr}) = {tb.totalFloorGroundArea} / {tb.sum_F_over_R_floor} ={' '}
              <b className="text-white">{tb.R_floor_eq} м²·°С/Вт</b>
            </div>
          </div>

          {/* 3. Воздухообмен и инженерные сети */}
          <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-2">
            <span className="text-slate-400 font-sans block font-semibold">
              3. Воздухообмен G<sub>вент</sub> и теплопоступления от инженерных сетей (СП Прил. К.1):
            </span>
            <div className="text-slate-300">
              ρ<sub>н</sub> = 353 / (273 + t<sub>н</sub>) = 353 / (273 + ({tb.t_out_design})) = <b className="text-white">{tb.rho_out} кг/м³</b>
            </div>
            <div className="text-blue-300">
              G<sub>вент</sub> = 0,28 · V<sub>п</sub> · n<sub>а</sub> · c<sub>в</sub> · ρ<sub>н</sub> = 0,28 · {tb.volume} · {tb.airExchangeRate} · 1,0 · {tb.rho_out} ={' '}
              <b className="text-white">{tb.G_vent} Вт/°С</b>
            </div>
            <div className="text-emerald-300 space-y-1 text-[11px]">
              <div className="text-slate-400">
                r<sub>нар</sub> = d<sub>вн</sub>/2 + δ<sub>из</sub>; R<sub>из</sub> = δ<sub>из</sub>/λ<sub>из</sub> + 1/6; F = 2π·r<sub>нар</sub>·l:
              </div>
              {tb.networks
                .filter((n) => n.config.enabled)
                .map((n) => (
                  <div key={n.config.id} className="break-words">
                    {n.config.shortName} (d<sub>вн</sub>={n.config.diameterMm} мм, δ<sub>из</sub>={n.config.insulationThicknessMm} мм): r<sub>нар</sub> = {n.r_inner} + {(n.config.insulationThicknessMm / 1000).toFixed(3)} = <b>{n.r_outer} м</b>; R<sub>из</sub> = {(n.config.insulationThicknessMm / 1000).toFixed(3)}/{n.config.insulationLambda} + 1/6 = <b>{n.R_ins}</b>; F = 2π·{n.r_outer}·{n.config.totalLength} = <b>{n.totalArea} м²</b>; F/R<sub>из</sub> = <b>{n.totalU}</b>
                  </div>
                ))}
            </div>
          </div>

          {/* 4. ДВА тепловых баланса подполья: Баланс №1 (с Rmin пер) и Баланс №2 (с учетом утеплителя RПТП) */}
          <div
            data-testid="basement-full-balance-equation"
            className="bg-slate-950 p-4 rounded-xl border border-teal-500/40 space-y-3 md:col-span-2"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-slate-200 font-sans font-semibold">
                4. Два тепловых баланса подполья (СП 2.04.01-2020, Прил. К.1): Баланс №1 (с R<sub>min.пер</sub>) и Баланс №2 (с R<sub>ПТП</sub>)
              </span>
              <span className="text-[11px] font-sans text-teal-300 bg-teal-950/60 border border-teal-500/30 rounded-lg px-2.5 py-0.5">
                t<sub>п(1)</sub> = {tbMin.t_p_calculated} °C → t<sub>п(2)</sub> = {tb.t_p_calculated} °C
              </span>
            </div>

            <div className="text-teal-300 break-words text-[11px]">
              <span className="text-slate-400 font-sans">Уравнение теплового баланса в общем виде: </span>
              {tb.balanceEquationSymbolic}
            </div>
            <div className="text-slate-300 text-[11px] break-words">
              Общие проводимости подполья: U<sub>цок</sub> = F<sub>цок</sub>/R<sub>цок</sub> = {tb.area_plinth}/{tb.R_plinth} = <b>{tb.U_plinth}</b> Вт/°С;{' '}
              U<sub>пол</sub> = F<sub>пол.гр</sub>/R<sub>пол</sub> = {tb.totalFloorGroundArea}/{tb.R_floor_eq} = <b>{tb.U_floor}</b> Вт/°С;{' '}
              G<sub>вент</sub> = <b>{tb.G_vent}</b> Вт/°С
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 pt-1">
              {/* БАЛАНС №1: Предварительный с R_min.пер */}
              <div
                data-testid="basement-balance-1-min"
                className="bg-slate-900/90 border border-amber-500/40 rounded-xl p-3.5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-1.5">
                  <span className="text-amber-300 font-sans font-bold text-xs">
                    Баланс №1 (предварительный) — с R<sub>min.пер</sub> = {basement.R_required.toFixed(2)} м²·°С/Вт
                  </span>
                  <span className="text-xs font-bold text-amber-200 bg-amber-950/70 border border-amber-500/40 rounded px-2 py-0.5">
                    t<sub>п(1)</sub> = {tbMin.t_p_calculated} °C
                  </span>
                </div>
                <div className="text-slate-300 text-[11px]">
                  U<sub>пер(1)</sub> = F<sub>пол</sub> / R<sub>min.пер</sub> = {tbMin.floorArea} / {basement.R_required.toFixed(2)} ={' '}
                  <b className="text-white">{tbMin.U_ceiling} Вт/°С</b>
                </div>
                <div className="text-amber-200/90 break-words bg-slate-950/80 border border-slate-800 rounded-lg p-2 text-[11px]">
                  <span className="text-slate-400 font-sans block text-[10px] mb-0.5">
                    Подстановка с R<sub>min.пер</sub> = {basement.R_required.toFixed(2)}:
                  </span>
                  {tbMin.balanceLinearSubstituted}
                </div>
                <div className="text-blue-300 break-words text-[11px]">
                  t<sub>п(1)</sub> = [{tbMin.balanceNumeratorSubstituted}] / [{tbMin.balanceDenominatorSubstituted}] ={' '}
                  {tbMin.balanceNumerator} / {tbMin.balanceDenominator}
                </div>
                <div className="text-amber-300 font-bold text-xs">
                  {tbMin.balanceReducedEquation.replace(/tп/g, 'tп(1)')}
                </div>
              </div>

              {/* БАЛАНС №2: Окончательный с учетом принятого утеплителя R_ПТП */}
              <div
                data-testid="basement-balance-2-insulated"
                className="bg-slate-900/90 border border-emerald-500/40 rounded-xl p-3.5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-1.5">
                  <span className="text-emerald-300 font-sans font-bold text-xs">
                    Баланс №2 ({basement.isRManual ? 'RПТП задано вручную' : `δут = ${Math.round(basement.delta_insulation_adopted * 1000)} мм`}) — R<sub>ПТП</sub> = {basement.R_ptp.toFixed(2)} м²·°С/Вт
                  </span>
                  <span className="text-xs font-bold text-emerald-200 bg-emerald-950/70 border border-emerald-500/40 rounded px-2 py-0.5">
                    t<sub>п(2)</sub> = {tb.t_p_calculated} °C
                  </span>
                </div>
                <div className="text-slate-300 text-[11px]">
                  U<sub>пер(2)</sub> = F<sub>пол</sub> / R<sub>ПТП</sub> = {tb.floorArea} / {basement.R_ptp.toFixed(2)} ={' '}
                  <b className="text-white">{tb.U_ceiling} Вт/°С</b>
                </div>
                <div className="text-amber-200 break-words bg-slate-950/80 border border-slate-800 rounded-lg p-2 text-[11px]">
                  <span className="text-slate-400 font-sans block text-[10px] mb-0.5">
                    Подстановка с R<sub>ПТП</sub> = {basement.R_ptp.toFixed(2)}:
                  </span>
                  {tb.balanceLinearSubstituted}
                </div>
                <div className="text-blue-300 break-words text-[11px]">
                  t<sub>п(2)</sub> = [{tb.balanceNumeratorSubstituted}] / [{tb.balanceDenominatorSubstituted}] ={' '}
                  {tb.balanceNumerator} / {tb.balanceDenominator}
                </div>
                <div className="text-emerald-300 font-bold text-xs">
                  {tb.balanceReducedEquation}
                </div>
              </div>
            </div>
          </div>

          {/* 5. Перекрытие над техподпольем RПТП и Δtв.п */}
          <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-2">
            <span className="text-slate-400 font-sans block font-semibold">
              5. Перекрытие над техподпольем: R<sub>ПТП</sub>, Δt<sub>в.п</sub> и τ<sub>в.пол</sub>:
            </span>
            <div className="text-blue-300 break-words">
              {basement.R_ptp_symbolic} = {basement.R_ptp_substituted} (норма ≥ {basement.R_required.toFixed(2)})
            </div>
            <div className="text-emerald-300 break-words">
              {basement.delta_t_floor_symbolic} = {basement.delta_t_floor_substituted} ≤ {basement.delta_t_floor_norm} °C
            </div>
            <div className="text-slate-300">
              τ<sub>в.пол</sub> = t<sub>в</sub> − Δt<sub>в.п</sub> = {internalConditions.t_v} − {basement.delta_t_floor} = <b className="text-white">{basement.tau_v_floor} °C</b>
            </div>
          </div>

          {/* 6. Конденсация на цоколе и Rп перекрытия */}
          <div className="bg-slate-950 p-4 rounded-xl border border-cyan-500/30 space-y-2">
            <span className="text-slate-400 font-sans block font-semibold">
              6. Проверка цоколя (R<sub>цок</sub>, τ<sub>в</sub><sup>НС</sup>, τ<sub>н</sub><sup>НС</sup>, τ<sub>в</sub><sup>НСП</sup>, e<sub>п</sub> &lt; E) и паропроницание R<sub>п.ПТП</sub>:
            </span>
            <div className="text-slate-300 break-words">
              {tb.R_plinth_symbolic} = {tb.R_plinth_substituted}
            </div>
            <div className="text-blue-300 break-words">
              {tb.tau_v_plinth_above_symbolic} = {tb.tau_v_plinth_above_substituted} (&gt; t<sub>р.п</sub> = {basement.dew_point_basement}°C; E = {basement.E_tau_plinth_above} Па &gt; e<sub>п</sub> = {basement.e_p} Па)
            </div>
            <div className="text-amber-300 break-words">
              {tb.tau_n_plinth_above_symbolic} = {tb.tau_n_plinth_above_substituted}
            </div>
            <div className="text-blue-300 break-words">
              {tb.tau_v_plinth_below_symbolic} = {tb.tau_v_plinth_below_substituted} (&gt; t<sub>р.п</sub> = {basement.dew_point_basement}°C; E = {basement.E_tau_plinth_below} Па &gt; e<sub>п</sub> = {basement.e_p} Па)
            </div>
            <div className="text-cyan-300 break-words">
              R<sub>п.ПТП</sub> = 1/37 + Σ(δ<sub>i</sub>/μ<sub>i</sub>) + 1/77 = 0,027 + ({baseRpLayersExpr}) + 0,013 = <b className="text-white">{basement.total_R_p.toFixed(2)} м²·ч·Па/мг</b>
            </div>
          </div>
        </div>
      </div>

      {/* Таблица температур и влажности по расчетному сечению перекрытия над техподпольем */}
      <CrossSectionTable
        title={`Таблица температур и влажности по расчетному сечению перекрытия над техподпольем (${basement.construction.id})`}
        points={basement.crossSectionProfile}
        t_v={internalConditions.t_v}
        t_n={basement.crawlSpaceTemp_t_p}
        t_n_moisture={basement.crawlSpaceTemp_t_p}
        R_total={basement.R_ptp}
        sectionBadge={`Перекрытие ${basement.construction.id}`}
        roundTemperaturesToOneDecimal={internalConditions.roundTemperaturesToOneDecimal}
        onToggleTempRounding={
          cipher && onChangeCipher
            ? () =>
                onChangeCipher({
                  ...cipher,
                  overrides: {
                    ...cipher.overrides,
                    roundTemperaturesToOneDecimal: !internalConditions.roundTemperaturesToOneDecimal,
                  },
                })
            : undefined
        }
      />
    </div>
  );
};
