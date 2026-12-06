import React, { useState } from 'react';
import { 
  X, 
  Sliders, 
  RotateCcw, 
  Thermometer, 
  Layers, 
  FileCheck2, 
  Building, 
  Plus, 
  Trash2, 
  Settings, 
  Droplets, 
  Grid,
  Lock,
  Eye,
  EyeOff,
} from 'lucide-react';
import { 
  DecodedCipher, 
  CalculationOverrides, 
  CustomLayerOverride, 
  BasementNetworkConfig
} from '../logic/decodeCipher';
import { FullCourseworkCalculation } from '../logic/calculations';
import {
  DEFAULT_BASEMENT_NETWORKS,
  normalizeBasementNetworks,
} from '../logic/basementThermalBalance';
import { getCityClimate } from '../data/climate';
import { BUILDING_TYPES, BuildingTypeId } from '../data/buildingTypes';
import {
  MATERIALS,
  MATERIAL_CATEGORY_ORDER,
  MATERIAL_CATEGORY_LABELS,
  getSortedMaterialsList,
} from '../data/materials';
import { NumericInput } from './NumericInput';

interface CalculationOverridesEditorProps {
  isOpen: boolean;
  onClose: () => void;
  cipher: DecodedCipher;
  calc: FullCourseworkCalculation;
  onUpdateCipher: (updated: DecodedCipher) => void;
  /** Режим администратора: открывает послойный состав без пароля и разрешает менять тип здания */
  isAdminMode?: boolean;
}

type EditorTab = 'insulation' | 'layers' | 'slab' | 'climate' | 'microclimate' | 'engineering';

interface EditableLayerRow {
  id: string;
  name: string;
  materialName: string;
  materialId?: string;
  thickness_mm: number;
  lambda: number;
  s: number;
  mu: number;
  isInsulation: boolean;
  isHollowSlab?: boolean;
}

export const CalculationOverridesEditor: React.FC<CalculationOverridesEditorProps> = ({
  isOpen,
  onClose,
  cipher,
  calc,
  onUpdateCipher,
  isAdminMode = false,
}) => {
  const [activeTab, setActiveTab] = useState<EditorTab>('insulation');
  const [selectedLayersTarget, setSelectedLayersTarget] = useState<'wall' | 'roof' | 'basement'>('wall');
  const [isLayersUnlocked, setIsLayersUnlocked] = useState<boolean>(false);
  const [layersPasswordInput, setLayersPasswordInput] = useState<string>('');
  const [layersPasswordError, setLayersPasswordError] = useState<string | null>(null);
  const [showLayersPassword, setShowLayersPassword] = useState<boolean>(false);

  if (!isOpen) return null;

  const effectiveLayersUnlocked = isAdminMode || isLayersUnlocked;
  const currentOverrides = cipher.overrides || {};
  const baseClimate = getCityClimate(cipher.cityCode || 'Г27');

  const updateOverrideFields = (patch: Partial<CalculationOverrides>) => {
    const updated: Record<string, unknown> = { ...currentOverrides };
    for (const [k, value] of Object.entries(patch)) {
      if (value === undefined || value === null || (typeof value === 'number' && isNaN(value))) {
        delete updated[k];
      } else {
        updated[k] = value;
      }
    }
    if (
      patch.wallInsulationThickness !== undefined &&
      !patch.wallCustomLayers &&
      Array.isArray(updated.wallCustomLayers)
    ) {
      updated.wallCustomLayers = (updated.wallCustomLayers as CustomLayerOverride[]).map((l) =>
        l.isInsulation ? { ...l, thickness: patch.wallInsulationThickness! } : l
      );
    }
    if (
      patch.roofInsulationThickness !== undefined &&
      !patch.roofCustomLayers &&
      Array.isArray(updated.roofCustomLayers)
    ) {
      updated.roofCustomLayers = (updated.roofCustomLayers as CustomLayerOverride[]).map((l) =>
        l.isInsulation ? { ...l, thickness: patch.roofInsulationThickness! } : l
      );
    }
    if (
      patch.basementInsulationThickness !== undefined &&
      !patch.basementCustomLayers &&
      Array.isArray(updated.basementCustomLayers)
    ) {
      updated.basementCustomLayers = (updated.basementCustomLayers as CustomLayerOverride[]).map((l) =>
        l.isInsulation ? { ...l, thickness: patch.basementInsulationThickness! } : l
      );
    }
    onUpdateCipher({
      ...cipher,
      overrides:
        Object.keys(updated).length > 0 ? (updated as CalculationOverrides) : undefined,
    });
  };

  const updateOverrideField = <K extends keyof CalculationOverrides>(
    field: K,
    value: CalculationOverrides[K] | undefined
  ) => {
    updateOverrideFields({ [field]: value } as Partial<CalculationOverrides>);
  };

  const sortedMaterials = getSortedMaterialsList();
  const activeExpCond = calc.internalConditions.exploitationConditions;
  const activeBasementExpCond = calc.internalConditions.basementExploitationConditions;
  const layerTargetCond = selectedLayersTarget === 'basement' ? activeBasementExpCond : activeExpCond;
  const tColdest3Days092 = +(
    (calc.climate.t_coldest_day_092 + calc.climate.t_coldest_5days_092) /
    2
  ).toFixed(1);

  const handleApplySP2026 = () => {
    const updated = { ...currentOverrides };
    delete updated.t_coldest_5days_092;
    delete updated.t_coldest_day_098;
    delete updated.t_coldest_day_092;
    delete updated.t_heating_period;
    delete updated.duration_heating_period;
    delete updated.wind_speed_winter;
    delete updated.rh_heating_period;
    delete updated.designTemperatureMode;
    delete updated.customDesignTemp;

    onUpdateCipher({
      ...cipher,
      overrides: Object.keys(updated).length > 0 ? updated : undefined,
    });
  };

  const handleResetAll = () => {
    onUpdateCipher({
      ...cipher,
      overrides: undefined,
    });
  };

  // Wall insulation calculations
  const wallCalcMm = Math.round(calc.wall.delta_insulation_calc * 1000);
  const wallAdoptedMm = Math.round(calc.wall.delta_insulation_adopted * 1000);

  // Roof insulation calculations
  const roofCalcMm = Math.round(calc.roof.delta_insulation_calc * 1000);
  const roofAdoptedMm = Math.round(calc.roof.delta_insulation_adopted * 1000);

  // Basement insulation calculations
  const baseAdoptedMm = Math.round(calc.basement.delta_insulation_adopted * 1000);

  // Custom layers helper (пароизоляция редактируется в отдельном блоке VaporBarrierEditor и здесь исключается, чтобы не дублироваться)
  const getActiveLayersList = (): EditableLayerRow[] => {
    const isVbName = (name?: string) => (name || '').toLowerCase().includes('пароизол');
    const isSlabName = (name?: string) => {
      const low = (name || '').toLowerCase();
      return low.includes('многопустот') || low.includes('пустот') || low.includes('плита');
    };

    if (selectedLayersTarget === 'wall') {
      if (currentOverrides.wallCustomLayers && currentOverrides.wallCustomLayers.length > 0) {
        return currentOverrides.wallCustomLayers
          .filter((l) => !l.isVaporBarrier && !isVbName(l.name))
          .map((l, i) => ({
            id: l.id || `wall-layer-${i + 1}`,
            name: l.name || l.materialName || `Слой ${i + 1}`,
            materialName: l.materialName || l.name || `Слой ${i + 1}`,
            materialId: l.materialId,
            thickness_mm: Math.round(l.thickness * 1000 * 10) / 10,
            lambda: l.lambda,
            s: l.s,
            mu: l.mu,
            isInsulation: Boolean(l.isInsulation),
          }));
      }
      return calc.wall.layers
        .filter((l) => !l.isVaporBarrier && !isVbName(l.name))
        .map((l, i) => ({
          id: `wall-layer-${i + 1}`,
          name: l.name,
          materialName: l.materialName || l.name,
          materialId: l.materialId,
          thickness_mm: Math.round(l.thickness * 1000 * 10) / 10,
          lambda: l.lambda,
          s: l.s,
          mu: l.mu,
          isInsulation: l.name.toLowerCase().includes('утепл') || l.lambda <= 0.08,
        }));
    }
    if (selectedLayersTarget === 'roof') {
      if (currentOverrides.roofCustomLayers && currentOverrides.roofCustomLayers.length > 0) {
        return currentOverrides.roofCustomLayers
          .filter((l) => !l.isVaporBarrier && !isVbName(l.name))
          .map((l, i) => ({
            id: l.id || `roof-layer-${i + 1}`,
            name: l.name || l.materialName || `Слой ${i + 1}`,
            materialName: l.materialName || l.name || `Слой ${i + 1}`,
            materialId: l.materialId,
            thickness_mm: Math.round(l.thickness * 1000 * 10) / 10,
            lambda: l.lambda,
            s: l.s,
            mu: l.mu,
            isInsulation: Boolean(l.isInsulation) && !l.isHollowSlab,
            isHollowSlab: Boolean(l.isHollowSlab) || isSlabName(l.name) || isSlabName(l.materialName),
          }));
      }
      return calc.roof.layers
        .filter((l) => !l.isVaporBarrier && !isVbName(l.name))
        .map((l, i) => ({
          id: `roof-layer-${i + 1}`,
          name: l.name,
          materialName: l.materialName || l.name,
          materialId: l.materialId,
          thickness_mm: Math.round(l.thickness * 1000 * 10) / 10,
          lambda: l.lambda,
          s: l.s,
          mu: l.mu,
          isInsulation: !l.isHollowSlab && (l.name.toLowerCase().includes('утепл') || l.lambda <= 0.08),
          isHollowSlab: Boolean(l.isHollowSlab) || isSlabName(l.name),
        }));
    }
    // basement
    if (currentOverrides.basementCustomLayers && currentOverrides.basementCustomLayers.length > 0) {
      return currentOverrides.basementCustomLayers
        .filter((l) => !l.isVaporBarrier && !isVbName(l.name))
        .map((l, i) => ({
          id: l.id || `basement-layer-${i + 1}`,
          name: l.name || l.materialName || `Слой ${i + 1}`,
          materialName: l.materialName || l.name || `Слой ${i + 1}`,
          materialId: l.materialId,
          thickness_mm: Math.round(l.thickness * 1000 * 10) / 10,
          lambda: l.lambda,
          s: l.s,
          mu: l.mu,
          isInsulation: Boolean(l.isInsulation),
        }));
    }
    return calc.basement.layers
      .filter((l) => !l.isVaporBarrier && !isVbName(l.name))
      .map((l, i) => ({
        id: `basement-layer-${i + 1}`,
        name: l.name,
        materialName: l.materialName || l.name,
        materialId: l.materialId,
        thickness_mm: Math.round(l.thickness * 1000 * 10) / 10,
        lambda: l.lambda,
        s: l.s,
        mu: l.mu,
        isInsulation: l.name.toLowerCase().includes('утепл') || l.lambda <= 0.08,
      }));
  };

  const serializeLayers = (list: EditableLayerRow[]): CustomLayerOverride[] => {
    return list.map((r) => ({
      id: r.id,
      name: r.name || r.materialName,
      materialName: r.materialName,
      materialId: r.materialId,
      thickness: r.thickness_mm / 1000,
      lambda: r.lambda,
      s: r.s,
      mu: r.mu,
      isInsulation: r.isHollowSlab ? false : r.isInsulation,
      isHollowSlab: r.isHollowSlab,
    }));
  };

  const handleUpdateLayer = (idx: number, patch: Partial<EditableLayerRow>) => {
    const list = [...getActiveLayersList()];
    const prevRow = list[idx];
    if (!prevRow) return;
    list[idx] = { ...prevRow, ...patch };
    const updatedRow = list[idx];
    const serialized = serializeLayers(list);
    const patchFields: Partial<CalculationOverrides> = {};
    if (selectedLayersTarget === 'wall') {
      patchFields.wallCustomLayers = serialized;
      if (patch.thickness_mm !== undefined && updatedRow.isInsulation) {
        patchFields.wallInsulationThickness = Math.max(0, Number(patch.thickness_mm) || 0) / 1000;
      }
      if (patch.lambda !== undefined && updatedRow.isInsulation) {
        patchFields.wallInsulationConductivity = Number(patch.lambda);
      }
    } else if (selectedLayersTarget === 'roof') {
      patchFields.roofCustomLayers = serialized;
      if (updatedRow.isHollowSlab) {
        // При изменении параметров многопустотной плиты синхронизируем только явно измененные поля плиты,
        // а изменение μ НЕ трогает Rпл и Rт!
        if (patch.thickness_mm !== undefined || patch.lambda !== undefined) {
          patchFields.hollowCoreSlab = {
            ...currentOverrides.hollowCoreSlab,
            ...(patch.thickness_mm !== undefined ? { height: Math.max(50, Number(patch.thickness_mm) || 260) } : {}),
            ...(patch.lambda !== undefined ? { concreteLambda: Math.max(0.1, Number(patch.lambda) || 1.92) } : {}),
          };
        }
      } else {
        if (patch.thickness_mm !== undefined && updatedRow.isInsulation) {
          patchFields.roofInsulationThickness = Math.max(0, Number(patch.thickness_mm) || 0) / 1000;
        }
        if (patch.lambda !== undefined && updatedRow.isInsulation) {
          patchFields.roofInsulationConductivity = Number(patch.lambda);
        }
      }
    } else {
      patchFields.basementCustomLayers = serialized;
      if (patch.thickness_mm !== undefined && updatedRow.isInsulation) {
        patchFields.basementInsulationThickness = Math.max(0, Number(patch.thickness_mm) || 0) / 1000;
      }
      if (patch.lambda !== undefined && updatedRow.isInsulation) {
        patchFields.basementInsulationConductivity = Number(patch.lambda);
      }
    }
    updateOverrideFields(patchFields);
  };

  const handleAddLayer = () => {
    const list = [...getActiveLayersList()];
    list.push({
      id: `new-layer-${Date.now()}`,
      name: 'Новый расчетный слой',
      materialName: 'Новый расчетный слой',
      thickness_mm: 50,
      lambda: 0.045,
      s: 0.5,
      mu: 0.3,
      isInsulation: false,
    });
    const serialized = serializeLayers(list);
    if (selectedLayersTarget === 'wall') updateOverrideField('wallCustomLayers', serialized);
    else if (selectedLayersTarget === 'roof') updateOverrideField('roofCustomLayers', serialized);
    else updateOverrideField('basementCustomLayers', serialized);
  };

  const handleRemoveLayer = (idx: number) => {
    const list = getActiveLayersList().filter((_, i) => i !== idx);
    const serialized = list.length > 0 ? serializeLayers(list) : undefined;
    if (selectedLayersTarget === 'wall') updateOverrideField('wallCustomLayers', serialized);
    else if (selectedLayersTarget === 'roof') updateOverrideField('roofCustomLayers', serialized);
    else updateOverrideField('basementCustomLayers', serialized);
  };

  const handleResetLayers = () => {
    if (selectedLayersTarget === 'wall') updateOverrideField('wallCustomLayers', undefined);
    else if (selectedLayersTarget === 'roof') updateOverrideField('roofCustomLayers', undefined);
    else updateOverrideField('basementCustomLayers', undefined);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/80 backdrop-blur-sm animate-fadeIn">
      <div 
        className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-5xl max-h-[92vh] overflow-y-auto shadow-2xl flex flex-col text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between p-4 sm:p-5 border-b border-slate-800 bg-slate-950/80 sticky top-0 z-20">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-blue-600/20 text-blue-400 border border-blue-500/30">
              <Sliders className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-100 flex items-center gap-2">
                Редактор всех расчетных параметров и конструкций курсовой работы
              </h2>
              <p className="text-xs text-slate-400">
                Полная свобода корректировки: толщины утеплителей, послойный состав, худшее сечение, климат СП 2.04.04-2026
              </p>
            </div>
          </div>
          <button 
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Quick presets toolbar */}
        <div className="p-3 bg-slate-950/50 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-slate-400 font-medium">Нормативные пресеты:</span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleApplySP2026}
              className="px-3 py-1.5 rounded-lg bg-blue-600/20 hover:bg-blue-600/30 text-blue-300 border border-blue-500/40 transition font-medium flex items-center gap-1.5 cursor-pointer"
              title="Применить климатические нормы СП 2.04.04-2026"
            >
              <FileCheck2 className="w-3.5 h-3.5" />
              <span>СП 2.04.04-2026</span>
            </button>

            <label className="px-3 py-1.5 rounded-lg bg-emerald-600/15 hover:bg-emerald-600/25 text-emerald-200 border border-emerald-500/40 transition font-medium flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={currentOverrides.roundTemperaturesToOneDecimal ?? true}
                onChange={(e) => updateOverrideField('roundTemperaturesToOneDecimal', e.target.checked)}
                className="accent-emerald-500"
              />
              <span>Округлять tₓ до 0,1 °C (пересчёт Eₓ)</span>
            </label>

            <button
              onClick={handleResetAll}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition font-medium flex items-center gap-1.5 cursor-pointer"
              title="Сбросить все переопределения к стандартному расчету"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Сбросить все</span>
            </button>
          </div>
        </div>

        {/* Tab navigation bar */}
        <div className="flex flex-wrap border-b border-slate-800 bg-slate-950/30 text-xs px-2 pt-2 gap-1">
          <button
            onClick={() => setActiveTab('insulation')}
            className={`px-3 py-2 rounded-t-lg font-medium transition cursor-pointer flex items-center gap-1.5 shrink-0 ${
              activeTab === 'insulation'
                ? 'bg-slate-900 text-blue-400 border-t-2 border-t-blue-500 font-semibold border-x border-slate-800'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>1. Утеплители (толщины & λ)</span>
          </button>

          <button
            onClick={() => setActiveTab('layers')}
            className={`px-3 py-2 rounded-t-lg font-medium transition cursor-pointer flex items-center gap-1.5 shrink-0 ${
              activeTab === 'layers'
                ? 'bg-slate-900 text-blue-400 border-t-2 border-t-blue-500 font-semibold border-x border-slate-800'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {effectiveLayersUnlocked ? (
              <Settings className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <Lock className="w-3.5 h-3.5 text-amber-400" />
            )}
            <span>2. Послойный состав</span>
            {!effectiveLayersUnlocked && (
              <span className="text-[10px] bg-amber-500/20 text-amber-300 border border-amber-500/30 px-1.5 py-0.2 rounded font-mono">
                пароль
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('slab')}
            className={`px-3 py-2 rounded-t-lg font-medium transition cursor-pointer flex items-center gap-1.5 shrink-0 ${
              activeTab === 'slab'
                ? 'bg-slate-900 text-blue-400 border-t-2 border-t-blue-500 font-semibold border-x border-slate-800'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Grid className="w-3.5 h-3.5" />
            <span>3. Сечение покрытия & плита</span>
          </button>

          <button
            onClick={() => setActiveTab('climate')}
            className={`px-3 py-2 rounded-t-lg font-medium transition cursor-pointer flex items-center gap-1.5 shrink-0 ${
              activeTab === 'climate'
                ? 'bg-slate-900 text-blue-400 border-t-2 border-t-blue-500 font-semibold border-x border-slate-800'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Thermometer className="w-3.5 h-3.5" />
            <span>4. Климат СП 2.04.04-2026</span>
          </button>

          <button
            onClick={() => setActiveTab('microclimate')}
            className={`px-3 py-2 rounded-t-lg font-medium transition cursor-pointer flex items-center gap-1.5 shrink-0 ${
              activeTab === 'microclimate'
                ? 'bg-slate-900 text-blue-400 border-t-2 border-t-blue-500 font-semibold border-x border-slate-800'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Building className="w-3.5 h-3.5" />
            <span>5. Микроклимат & нормы</span>
          </button>

          <button
            onClick={() => setActiveTab('engineering')}
            className={`px-3 py-2 rounded-t-lg font-medium transition cursor-pointer flex items-center gap-1.5 shrink-0 ${
              activeTab === 'engineering'
                ? 'bg-slate-900 text-blue-400 border-t-2 border-t-blue-500 font-semibold border-x border-slate-800'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Droplets className="w-3.5 h-3.5" />
            <span>6. Окна & техподполье</span>
          </button>
        </div>

        {/* Tab content */}
        <div className="p-4 sm:p-6 space-y-6 text-xs flex-1">
          {/* TAB 1: Толщины утеплителей */}
          {activeTab === 'insulation' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <span className="font-bold text-slate-200 text-sm flex items-center gap-2">
                  <Layers className="w-4 h-4 text-emerald-400" />
                  Толщины и характеристики теплоизоляционных слоев
                </span>
                <span className="text-slate-400 text-[11px]">
                  Здесь можно вручную скорректировать расчетную и принятую толщину для точного совпадения с заданием
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {/* СТЕНА */}
                <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-200 text-sm">Наружная стена ({cipher.wallCode})</span>
                    <span className="text-[11px] text-slate-500 font-mono">
                      расчет: {wallCalcMm} мм
                    </span>
                  </div>

                  <div>
                    <label className="text-[11px] text-slate-400 block mb-1">Принятая толщина утеплителя δут, мм:</label>
                    <div className="flex items-center gap-2">
                      <NumericInput
                        allowEmpty
                        min={0}
                        max={600}
                        value={currentOverrides.wallInsulationThickness !== undefined ? Math.round(currentOverrides.wallInsulationThickness * 1000) : wallAdoptedMm}
                        onChange={(v) => {
                          updateOverrideField('wallInsulationThickness', v === undefined ? undefined : +(v / 1000).toFixed(3));
                        }}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono text-xs focus:ring-1 focus:ring-blue-500 outline-none"
                      />
                      <span className="text-slate-400">мм</span>
                    </div>
                  </div>

                  <div>
                    <label className="text-[11px] text-slate-400 block mb-1">
                      Теплопроводность λут (усл. {activeExpCond}), Вт/(м·°C):
                    </label>
                    <NumericInput
                      allowEmpty
                      min={0.01}
                      max={2}
                      value={
                        currentOverrides.wallInsulationConductivity ??
                        (activeExpCond === 'А' ? calc.wall.insulation.lambda_A : calc.wall.insulation.lambda_B)
                      }
                      onChange={(v) => updateOverrideField('wallInsulationConductivity', v)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono text-xs outline-none"
                    />
                  </div>

                  <div className="flex items-center gap-1 text-[10px] pt-1">
                    <button
                      onClick={() => updateOverrideField('wallInsulationThickness', calc.wall.delta_insulation_calc <= 0 ? 0 : +(Math.ceil(calc.wall.delta_insulation_calc * 100) / 100).toFixed(2))}
                      className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition cursor-pointer"
                    >
                      10 мм ({Math.max(0, Math.ceil(wallCalcMm / 10) * 10)})
                    </button>
                    <button
                      onClick={() => updateOverrideField('wallInsulationThickness', calc.wall.delta_insulation_calc <= 0 ? 0 : +(Math.ceil(calc.wall.delta_insulation_calc * 20) / 20).toFixed(2))}
                      className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition cursor-pointer"
                    >
                      50 мм ({Math.max(0, Math.ceil(wallCalcMm / 50) * 50)})
                    </button>
                    {currentOverrides.wallInsulationThickness !== undefined && (
                      <button
                        onClick={() => updateOverrideField('wallInsulationThickness', undefined)}
                        className="px-2 py-1 rounded bg-rose-950/40 text-rose-300 hover:bg-rose-900/50 border border-rose-800/40 transition cursor-pointer"
                      >
                        Авто
                      </button>
                    )}
                  </div>
                </div>

                {/* ПОКРЫТИЕ */}
                <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-200 text-sm">Покрытие ({cipher.roofCode})</span>
                    <span className="text-[11px] text-slate-500 font-mono">
                      расчет: {roofCalcMm} мм
                    </span>
                  </div>

                  <div>
                    <label className="text-[11px] text-slate-400 block mb-1">Принятая толщина утеплителя δут, мм:</label>
                    <div className="flex items-center gap-2">
                      <NumericInput
                        allowEmpty
                        min={0}
                        max={600}
                        value={currentOverrides.roofInsulationThickness !== undefined ? Math.round(currentOverrides.roofInsulationThickness * 1000) : roofAdoptedMm}
                        onChange={(v) => {
                          updateOverrideField('roofInsulationThickness', v === undefined ? undefined : +(v / 1000).toFixed(3));
                        }}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono text-xs focus:ring-1 focus:ring-blue-500 outline-none"
                      />
                      <span className="text-slate-400">мм</span>
                    </div>
                  </div>

                  <div>
                    <label className="text-[11px] text-slate-400 block mb-1">
                      Теплопроводность λут (усл. {activeExpCond}), Вт/(м·°C):
                    </label>
                    <NumericInput
                      allowEmpty
                      min={0.01}
                      max={2}
                      value={
                        currentOverrides.roofInsulationConductivity ??
                        (activeExpCond === 'А' ? calc.roof.insulation.lambda_A : calc.roof.insulation.lambda_B)
                      }
                      onChange={(v) => updateOverrideField('roofInsulationConductivity', v)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono text-xs outline-none"
                    />
                  </div>

                  <div className="flex items-center gap-1 text-[10px] pt-1">
                    <button
                      onClick={() => updateOverrideField('roofInsulationThickness', calc.roof.delta_insulation_calc <= 0 ? 0 : +(Math.ceil(calc.roof.delta_insulation_calc * 100) / 100).toFixed(2))}
                      className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition cursor-pointer"
                    >
                      10 мм ({Math.max(0, Math.ceil(roofCalcMm / 10) * 10)})
                    </button>
                    <button
                      onClick={() => updateOverrideField('roofInsulationThickness', calc.roof.delta_insulation_calc <= 0 ? 0 : +(Math.ceil(calc.roof.delta_insulation_calc * 20) / 20).toFixed(2))}
                      className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition cursor-pointer"
                    >
                      50 мм ({Math.max(0, Math.ceil(roofCalcMm / 50) * 50)})
                    </button>
                    {currentOverrides.roofInsulationThickness !== undefined && (
                      <button
                        onClick={() => updateOverrideField('roofInsulationThickness', undefined)}
                        className="px-2 py-1 rounded bg-rose-950/40 text-rose-300 hover:bg-rose-900/50 border border-rose-800/40 transition cursor-pointer"
                      >
                        Авто
                      </button>
                    )}
                  </div>
                </div>

                {/* ПОДПОЛЬЕ */}
                <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-200 text-sm">Подполье ({cipher.basementCode})</span>
                    <span className="text-[11px] text-slate-500 font-mono">
                      принято: {baseAdoptedMm} мм (расч. {(calc.basement.delta_insulation_calc * 1000).toFixed(1)} мм)
                    </span>
                  </div>

                  <div>
                    <label className="text-[11px] text-slate-400 block mb-1">Толщина утеплителя перекрытия, мм:</label>
                    <div className="flex items-center gap-2">
                      <NumericInput
                        allowEmpty
                        min={0}
                        max={300}
                        value={currentOverrides.basementInsulationThickness !== undefined ? Math.round(currentOverrides.basementInsulationThickness * 1000) : baseAdoptedMm}
                        onChange={(v) => {
                          updateOverrideField('basementInsulationThickness', v === undefined ? undefined : +(Math.max(0, v) / 1000).toFixed(3));
                        }}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono text-xs focus:ring-1 focus:ring-blue-500 outline-none"
                      />
                      <span className="text-slate-400">мм</span>
                    </div>
                  </div>

                  <div>
                    <label className="text-[11px] text-slate-400 block mb-1">
                      Теплопроводность λут (ПТП усл. {activeBasementExpCond}), Вт/(м·°C):
                    </label>
                    <NumericInput
                      allowEmpty
                      min={0.01}
                      max={2}
                      value={
                        currentOverrides.basementInsulationConductivity ??
                        calc.basement.insulationLambda
                      }
                      onChange={(v) => updateOverrideField('basementInsulationConductivity', v)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono text-xs outline-none"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] text-slate-400 block mb-1">
                      Сопротивление R_ПТП (пусто = авто {calc.basement.R_ptp_calculated.toFixed(2)}), м²·°C/Вт:
                    </label>
                    <div className="flex items-center gap-1.5">
                      <NumericInput
                        allowEmpty
                        min={0.2}
                        max={20}
                        placeholder={calc.basement.R_ptp_calculated.toFixed(2)}
                        value={currentOverrides.basementROverride}
                        onChange={(v) => updateOverrideField('basementROverride', v)}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-teal-300 font-mono text-xs outline-none"
                      />
                      {currentOverrides.basementROverride !== undefined && (
                        <button
                          type="button"
                          onClick={() => updateOverrideField('basementROverride', undefined)}
                          className="px-2 py-1 rounded bg-rose-950/40 text-rose-300 hover:bg-rose-900/50 border border-rose-800/40 text-[10px] cursor-pointer"
                        >
                          Сброс
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1 text-[10px] pt-1">
                    {[0, 20, 30, 50, 80, 100].map((mm) => (
                      <button
                        key={mm}
                        type="button"
                        onClick={() => updateOverrideField('basementInsulationThickness', +(mm / 1000).toFixed(2))}
                        className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition cursor-pointer"
                      >
                        {mm} мм
                      </button>
                    ))}
                    {currentOverrides.basementInsulationThickness !== undefined && (
                      <button
                        type="button"
                        onClick={() => updateOverrideField('basementInsulationThickness', undefined)}
                        className="px-2 py-1 rounded bg-rose-950/40 text-rose-300 hover:bg-rose-900/50 border border-rose-800/40 transition cursor-pointer"
                      >
                        Авто
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: Послойный состав конструкций (защищен паролем Vl123654) */}
          {activeTab === 'layers' && (
            !effectiveLayersUnlocked ? (
              <div
                data-testid="layers-password-screen"
                className="max-w-md mx-auto my-8 p-6 sm:p-8 bg-slate-950/90 border border-slate-800 rounded-2xl shadow-2xl text-center space-y-4"
              >
                <div className="w-14 h-14 rounded-2xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400 mx-auto">
                  <Lock className="w-7 h-7" />
                </div>
                <div className="space-y-1">
                  <h4 className="text-base font-bold text-white">
                    Послойный состав защищен паролем
                  </h4>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Для просмотра и редактирования слоев конструкций стены, покрытия и перекрытия введите пароль доступа.
                  </p>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (layersPasswordInput.trim() === 'Vl123654') {
                      setIsLayersUnlocked(true);
                      setLayersPasswordError(null);
                    } else {
                      setLayersPasswordError('Неверный пароль. Доступ к послойному составу закрыт.');
                    }
                  }}
                  className="space-y-3 pt-2 text-left"
                >
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-slate-300 block">
                      Пароль доступа
                    </label>
                    <div className="relative">
                      <input
                        type={showLayersPassword ? 'text' : 'password'}
                        data-testid="layers-password-input"
                        value={layersPasswordInput}
                        onChange={(e) => {
                          setLayersPasswordInput(e.target.value);
                          if (layersPasswordError) setLayersPasswordError(null);
                        }}
                        autoFocus
                        placeholder="Введите пароль"
                        className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2.5 pr-10 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => setShowLayersPassword(!showLayersPassword)}
                        aria-label={showLayersPassword ? 'Скрыть пароль' : 'Показать пароль'}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 cursor-pointer"
                      >
                        {showLayersPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {layersPasswordError && (
                    <div
                      data-testid="layers-password-error"
                      className="p-2.5 rounded-xl bg-rose-950/60 border border-rose-700/60 text-xs text-rose-200"
                    >
                      {layersPasswordError}
                    </div>
                  )}

                  <button
                    type="submit"
                    data-testid="layers-password-submit"
                    className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs transition cursor-pointer shadow-md shadow-blue-950/40"
                  >
                    Разблокировать послойный состав
                  </button>
                </form>
              </div>
            ) : (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-slate-200 text-sm">Конструкция для редактирования слоев:</span>
                  <div className="inline-flex p-1 bg-slate-950 rounded-xl border border-slate-800">
                    <button
                      onClick={() => setSelectedLayersTarget('wall')}
                      className={`px-3 py-1 rounded-lg text-xs font-medium cursor-pointer ${
                        selectedLayersTarget === 'wall' ? 'bg-blue-600 text-white shadow' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Стена {cipher.wallCode}
                    </button>
                    <button
                      onClick={() => setSelectedLayersTarget('roof')}
                      className={`px-3 py-1 rounded-lg text-xs font-medium cursor-pointer ${
                        selectedLayersTarget === 'roof' ? 'bg-blue-600 text-white shadow' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Покрытие {cipher.roofCode}
                    </button>
                    <button
                      onClick={() => setSelectedLayersTarget('basement')}
                      className={`px-3 py-1 rounded-lg text-xs font-medium cursor-pointer ${
                        selectedLayersTarget === 'basement' ? 'bg-blue-600 text-white shadow' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Подполье {cipher.basementCode}
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={handleAddLayer}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/40 text-xs font-medium flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Добавить слой</span>
                  </button>
                  <button
                    onClick={handleResetLayers}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 text-xs font-medium flex items-center gap-1 cursor-pointer"
                    title="Сбросить слои этой конструкции к стандартным по шифру Шибеко"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>К стандартным</span>
                  </button>
                </div>
              </div>

              {/* Layers table editor */}
              <div className="overflow-x-auto bg-slate-950/60 rounded-xl border border-slate-800">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-950 text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="py-2.5 px-3">№</th>
                      <th className="py-2.5 px-3">Наименование материала</th>
                      <th className="py-2.5 px-2">Толщина δ (мм)</th>
                      <th className="py-2.5 px-2">λ (Вт/м·°С)</th>
                      <th className="py-2.5 px-2">s (Вт/м²·°С)</th>
                      <th className="py-2.5 px-2">μ (мг/м·ч·Па)</th>
                      <th className="py-2.5 px-2 text-center">Утеплитель?</th>
                      <th className="py-2.5 px-2 text-center">Действие</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 font-mono">
                    {getActiveLayersList().map((layer, idx) => (
                      <tr key={layer.id || idx} className={`hover:bg-slate-900/50 ${layer.isHollowSlab ? 'bg-indigo-950/25' : ''}`}>
                        <td className="py-2 px-3 text-slate-500">{idx + 1}</td>
                        <td className="py-2 px-3 font-sans space-y-1 min-w-[230px]">
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={layer.materialName}
                              onChange={(e) => handleUpdateLayer(idx, { materialName: e.target.value })}
                              className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white text-xs outline-none focus:border-blue-500"
                            />
                            {layer.isHollowSlab && (
                              <span
                                className="shrink-0 px-1.5 py-0.5 rounded text-[10px] font-mono bg-indigo-500/20 text-indigo-300 border border-indigo-500/40"
                                title="Многопустотная ж/б плита: λ — материал железобетона, R = Rпл"
                              >
                                Плита ж/б
                              </span>
                            )}
                          </div>
                          <select
                            value=""
                            onChange={(e) => {
                              const mat = MATERIALS[e.target.value];
                              if (!mat) return;
                              handleUpdateLayer(idx, {
                                materialId: mat.id,
                                materialName: mat.name,
                                lambda: layerTargetCond === 'А' ? mat.lambda_A : mat.lambda_B,
                                s: layerTargetCond === 'А' ? mat.s_A : mat.s_B,
                                mu: mat.mu,
                                isInsulation: layer.isHollowSlab ? false : mat.category === 'insulation',
                              });
                            }}
                            className="w-full bg-slate-950 border border-slate-800 rounded px-1.5 py-1 text-[10px] text-cyan-300 outline-none focus:border-cyan-500 cursor-pointer"
                            title="Подставить характеристики материала из СП 2.04.01-2020 (табл. Д.1)"
                          >
                            <option value="">↳ Выбрать материал из СП 2.04.01-2020 (усл. {layerTargetCond})...</option>
                            {MATERIAL_CATEGORY_ORDER.map((cat) => (
                              <optgroup key={cat} label={MATERIAL_CATEGORY_LABELS[cat]}>
                                {sortedMaterials
                                  .filter((m) => m.category === cat)
                                  .map((m) => (
                                    <option key={m.id} value={m.id}>
                                      {m.name} (λ={layerTargetCond === 'А' ? m.lambda_A : m.lambda_B}, s={layerTargetCond === 'А' ? m.s_A : m.s_B}, μ={m.mu})
                                    </option>
                                  ))}
                              </optgroup>
                            ))}
                          </select>
                        </td>
                        <td className="py-2 px-2">
                          <NumericInput
                            min={0}
                            value={layer.thickness_mm}
                            onChange={(v) => {
                              if (v !== undefined) handleUpdateLayer(idx, { thickness_mm: v });
                            }}
                            className="w-20 bg-slate-900 border border-slate-700 rounded px-2 py-1 text-blue-300 text-xs outline-none"
                          />
                        </td>
                        <td className="py-2 px-2">
                          <NumericInput
                            min={0.01}
                            value={layer.lambda}
                            onChange={(v) => {
                              if (v !== undefined) handleUpdateLayer(idx, { lambda: Math.max(0.01, v) });
                            }}
                            className="w-20 bg-slate-900 border border-slate-700 rounded px-2 py-1 text-slate-200 text-xs outline-none"
                          />
                        </td>
                        <td className="py-2 px-2">
                          <NumericInput
                            min={0}
                            value={layer.s}
                            onChange={(v) => {
                              if (v !== undefined) handleUpdateLayer(idx, { s: v });
                            }}
                            className="w-20 bg-slate-900 border border-slate-700 rounded px-2 py-1 text-slate-200 text-xs outline-none"
                          />
                        </td>
                        <td className="py-2 px-2">
                          <NumericInput
                            min={0}
                            value={layer.mu}
                            onChange={(v) => {
                              if (v !== undefined) handleUpdateLayer(idx, { mu: v });
                            }}
                            className="w-24 bg-slate-900 border border-slate-700 rounded px-2 py-1 text-slate-200 text-xs outline-none"
                          />
                        </td>
                        <td className="py-2 px-2 text-center">
                          <input
                            type="checkbox"
                            checked={Boolean(layer.isInsulation)}
                            onChange={(e) => handleUpdateLayer(idx, { isInsulation: e.target.checked })}
                            className="rounded border-slate-700 text-blue-600 focus:ring-blue-500 cursor-pointer"
                          />
                        </td>
                        <td className="py-2 px-2 text-center">
                          <button
                            onClick={() => handleRemoveLayer(idx)}
                            className="p-1 rounded text-rose-400 hover:text-rose-200 hover:bg-rose-950/40 transition cursor-pointer"
                            title="Удалить слой"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            )
          )}

          {/* TAB 3: Сечение покрытия и пустотная плита */}
          {activeTab === 'slab' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <span className="font-bold text-slate-200 text-sm flex items-center gap-2">
                  <Grid className="w-4 h-4 text-indigo-400" />
                  Сечение совмещенного покрытия и параметры многопустотной ж/б плиты
                </span>
              </div>

              {/* Active section info (void only) */}
              <div className="p-4 rounded-xl bg-blue-950/30 border border-blue-500/40 space-y-1.5 text-blue-100">
                <span className="font-bold block text-sm">
                  Расчетное сечение покрытия: по воздушной пустоте (Rпл = {calc.roof.hollowCore.R_void_section}, R₀ф = {calc.roof.voidSection.R_total_section} м²·°С/Вт)
                </span>
                <p className="text-[11px] opacity-85">
                  Пустота d = {calc.roof.hollowCore.voidDiameter} мм (2 полки по {(calc.roof.hollowCore.delta_flange_actual * 1000).toFixed(1)} мм, Rзвп = {currentOverrides.hollowCoreSlab?.R_zvp ?? 0.15}). В расчете покрытия используется только сечение по пустоте.
                </p>
              </div>

              {/* Geometry of hollow core slab */}
              <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3 font-mono">
                <span className="font-semibold text-slate-200 block text-xs font-sans">
                  Геометрические и теплофизические характеристики плиты перекрытия (усл. эксплуатации {activeExpCond}):
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-2.5 bg-slate-900 border border-slate-800 rounded-lg">
                    <label className="text-[10px] text-slate-400 font-sans block mb-1">Высота плиты h (мм):</label>
                    <NumericInput
                      min={50}
                      max={600}
                      value={currentOverrides.hollowCoreSlab?.height ?? calc.roof.hollowCore.height}
                      onChange={(v) => {
                        if (v !== undefined)
                          updateOverrideField('hollowCoreSlab', {
                            ...currentOverrides.hollowCoreSlab,
                            height: v,
                          });
                      }}
                      className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-white text-xs outline-none"
                    />
                  </div>

                  <div className="p-2.5 bg-slate-900 border border-slate-800 rounded-lg">
                    <label className="text-[10px] text-slate-400 font-sans block mb-1">Толщина возд. прослойки d (мм):</label>
                    <NumericInput
                      min={10}
                      max={500}
                      value={currentOverrides.hollowCoreSlab?.voidDiameter ?? calc.roof.hollowCore.voidDiameter}
                      onChange={(v) => {
                        if (v !== undefined)
                          updateOverrideField('hollowCoreSlab', {
                            ...currentOverrides.hollowCoreSlab,
                            voidDiameter: v,
                          });
                      }}
                      className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-white text-xs outline-none"
                    />
                  </div>

                  <div className="p-2.5 bg-slate-900 border border-slate-800 rounded-lg">
                    <label className="text-[10px] text-slate-400 font-sans block mb-1">
                      λ ж/б (усл. {activeExpCond}: {activeExpCond === 'А' ? '1.92' : '2.04'}):
                    </label>
                    <NumericInput
                      min={0.1}
                      max={5}
                      value={currentOverrides.hollowCoreSlab?.concreteLambda ?? calc.roof.hollowCore.concreteLambda}
                      onChange={(v) => {
                        if (v !== undefined)
                          updateOverrideField('hollowCoreSlab', {
                            ...currentOverrides.hollowCoreSlab,
                            concreteLambda: v,
                          });
                      }}
                      className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-white text-xs outline-none"
                    />
                  </div>

                  <div className="p-2.5 bg-slate-900 border border-slate-800 rounded-lg">
                    <label className="text-[10px] text-slate-400 font-sans block mb-1">R прослойки Rзвп (м²·°С/Вт):</label>
                    <NumericInput
                      min={0}
                      max={2}
                      value={currentOverrides.hollowCoreSlab?.R_zvp ?? 0.15}
                      onChange={(v) => {
                        if (v !== undefined)
                          updateOverrideField('hollowCoreSlab', {
                            ...currentOverrides.hollowCoreSlab,
                            R_zvp: v,
                          });
                      }}
                      className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-white text-xs outline-none"
                    />
                  </div>
                </div>

                {/* Air gap vapor permeability mode */}
                <div className="pt-2 border-t border-slate-800/80 font-sans space-y-2">
                  <span className="text-[11px] font-semibold text-slate-300 block">
                    Учет замкнутой воздушной прослойки в расчете паропроницаемости Rп:
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                    <label className={`flex items-center gap-2 p-2.5 rounded-lg border cursor-pointer ${
                      (currentOverrides.hollowCoreSlab?.airGapMuMode ?? 'mu_1') === 'mu_1'
                        ? 'bg-cyan-950/40 border-cyan-500/60 text-cyan-200'
                        : 'bg-slate-900 border-slate-800 text-slate-400'
                    }`}>
                      <input
                        type="radio"
                        name="airGapMuMode"
                        checked={(currentOverrides.hollowCoreSlab?.airGapMuMode ?? 'mu_1') === 'mu_1'}
                        onChange={() => updateOverrideField('hollowCoreSlab', {
                          ...currentOverrides.hollowCoreSlab,
                          airGapMuMode: 'mu_1',
                        })}
                      />
                      <span>μвозд = 1 (основной вариант) → Rп.возд = d / 1 = {(calc.roof.hollowCore.voidDiameter / 1000).toFixed(3)}</span>
                    </label>
                    <label className={`flex items-center gap-2 p-2.5 rounded-lg border cursor-pointer ${
                      currentOverrides.hollowCoreSlab?.airGapMuMode === 'sp_zero'
                        ? 'bg-cyan-950/40 border-cyan-500/60 text-cyan-200'
                        : 'bg-slate-900 border-slate-800 text-slate-400'
                    }`}>
                      <input
                        type="radio"
                        name="airGapMuMode"
                        checked={currentOverrides.hollowCoreSlab?.airGapMuMode === 'sp_zero'}
                        onChange={() => updateOverrideField('hollowCoreSlab', {
                          ...currentOverrides.hollowCoreSlab,
                          airGapMuMode: 'sp_zero',
                        })}
                      />
                      <span>Rп.возд = 0 (СП 2.04.01-2020 п. 10.5)</span>
                    </label>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: Климат СП 2.04.04-2026 */}
          {activeTab === 'climate' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <span className="font-bold text-slate-200 text-sm flex items-center gap-2">
                  <Thermometer className="w-4 h-4 text-blue-400" />
                  Климатические параметры наружного воздуха ({calc.climate.name}, {cipher.cityCode})
                </span>
                <span className="text-slate-400 text-[11px]">
                  Метеостанция: <strong className="text-slate-300">{baseClimate.nearestStation}</strong>
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono">
                {/* t_х.5 (0.92) */}
                <div className="p-2.5 bg-slate-950 border border-slate-800 rounded-lg">
                  <label className="text-[11px] text-slate-400 font-sans block mb-1">tх.5 (0.92), °C (D &gt; 7):</label>
                  <NumericInput
                    allowEmpty
                    value={calc.climate.t_coldest_5days_092}
                    onChange={(v) => updateOverrideField('t_coldest_5days_092', v)}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white text-xs outline-none"
                  />
                </div>

                {/* t_х.с (0.92) */}
                <div className="p-2.5 bg-slate-950 border border-slate-800 rounded-lg">
                  <label className="text-[11px] text-slate-400 font-sans block mb-1">tх.с (0.92), °C (1.5&lt;D≤4):</label>
                  <NumericInput
                    allowEmpty
                    value={calc.climate.t_coldest_day_092}
                    onChange={(v) => updateOverrideField('t_coldest_day_092', v)}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white text-xs outline-none"
                  />
                </div>

                {/* t_х.с (0.98) */}
                <div className="p-2.5 bg-slate-950 border border-slate-800 rounded-lg">
                  <label className="text-[11px] text-slate-400 font-sans block mb-1">tх.с (0.98), °C (D ≤ 1.5):</label>
                  <NumericInput
                    allowEmpty
                    value={calc.climate.t_coldest_day_098}
                    onChange={(v) => updateOverrideField('t_coldest_day_098', v)}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white text-xs outline-none"
                  />
                </div>

                {/* Расчетная t_х.3 (0.92) */}
                <div className="p-2.5 bg-slate-950/60 border border-slate-800/80 rounded-lg">
                  <label className="text-[11px] text-slate-400 font-sans block mb-1">tх.3 (0.92), °C (4&lt;D≤7):</label>
                  <div className="px-2 py-1 rounded bg-slate-900/80 border border-slate-800 text-amber-300 text-xs font-bold">
                    {tColdest3Days092} °C
                  </div>
                </div>

                {/* t_н.от */}
                <div className="p-2.5 bg-slate-950 border border-slate-800 rounded-lg">
                  <label className="text-[11px] text-slate-400 font-sans block mb-1">tн.от, °C:</label>
                  <NumericInput
                    allowEmpty
                    value={calc.climate.t_heating_period}
                    onChange={(v) => updateOverrideField('t_heating_period', v)}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white text-xs outline-none"
                  />
                </div>

                {/* z_от */}
                <div className="p-2.5 bg-slate-950 border border-slate-800 rounded-lg">
                  <label className="text-[11px] text-slate-400 font-sans block mb-1">zот, сут:</label>
                  <NumericInput
                    allowEmpty
                    integer
                    min={1}
                    value={calc.climate.duration_heating_period}
                    onChange={(v) => updateOverrideField('duration_heating_period', v)}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white text-xs outline-none"
                  />
                </div>

                {/* v_ср */}
                <div className="p-2.5 bg-slate-950 border border-slate-800 rounded-lg">
                  <label className="text-[11px] text-slate-400 font-sans block mb-1">vср (январь), м/с:</label>
                  <NumericInput
                    allowEmpty
                    min={0}
                    value={calc.climate.wind_speed_winter}
                    onChange={(v) => updateOverrideField('wind_speed_winter', v)}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white text-xs outline-none"
                  />
                </div>

                {/* φ_н.от */}
                <div className="p-2.5 bg-slate-950 border border-slate-800 rounded-lg">
                  <label className="text-[11px] text-slate-400 font-sans block mb-1">φн.от, %:</label>
                  <NumericInput
                    allowEmpty
                    integer
                    min={1}
                    max={100}
                    value={calc.climate.rh_heating_period}
                    onChange={(v) => updateOverrideField('rh_heating_period', v)}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white text-xs outline-none"
                  />
                </div>
              </div>

              {/* Выбор зимней расчетной температуры по Табл. 6.3 СП 2.04.01-2020 */}
              <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                  <span className="text-[11px] font-semibold text-slate-200">
                    Выбор расчетной зимней температуры tн (Таблица 6.3 СП 2.04.01-2020):
                  </span>
                  <div className="flex flex-wrap gap-2 text-[10px] font-mono">
                    <span className="px-2 py-0.5 rounded bg-blue-950/60 border border-blue-800/60 text-blue-300">
                      Стена (D={calc.wall.thermalInertia_D}): {calc.wall.design_t_out}°C ({calc.wall.designTempRule})
                    </span>
                    <span className="px-2 py-0.5 rounded bg-indigo-950/60 border border-indigo-800/60 text-indigo-300">
                      Покрытие (D={calc.roof.thermalInertia_D}): {calc.roof.design_t_out}°C ({calc.roof.designTempRule})
                    </span>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-[11px]">
                  <label className={`flex items-center gap-2 p-2 rounded-lg border cursor-pointer ${
                    !currentOverrides.designTemperatureMode || currentOverrides.designTemperatureMode === 'auto'
                      ? 'bg-blue-950/60 border-blue-600 text-blue-200'
                      : 'bg-slate-900 border-slate-800 text-slate-400'
                  }`}>
                    <input
                      type="radio"
                      name="designTempMode"
                      checked={!currentOverrides.designTemperatureMode || currentOverrides.designTemperatureMode === 'auto'}
                      onChange={() => updateOverrideFields({ designTemperatureMode: 'auto', customDesignTemp: undefined })}
                    />
                    <span>Авто (табл. 6.3)</span>
                  </label>

                  <label className={`flex items-center gap-2 p-2 rounded-lg border cursor-pointer ${
                    currentOverrides.designTemperatureMode === 't_coldest_day_098'
                      ? 'bg-blue-950/60 border-blue-600 text-blue-200'
                      : 'bg-slate-900 border-slate-800 text-slate-400'
                  }`}>
                    <input
                      type="radio"
                      name="designTempMode"
                      checked={currentOverrides.designTemperatureMode === 't_coldest_day_098'}
                      onChange={() => updateOverrideFields({ designTemperatureMode: 't_coldest_day_098', customDesignTemp: undefined })}
                    />
                    <span>tх.с 0.98 ({calc.climate.t_coldest_day_098}°)</span>
                  </label>

                  <label className={`flex items-center gap-2 p-2 rounded-lg border cursor-pointer ${
                    currentOverrides.designTemperatureMode === 't_coldest_day_092'
                      ? 'bg-blue-950/60 border-blue-600 text-blue-200'
                      : 'bg-slate-900 border-slate-800 text-slate-400'
                  }`}>
                    <input
                      type="radio"
                      name="designTempMode"
                      checked={currentOverrides.designTemperatureMode === 't_coldest_day_092'}
                      onChange={() => updateOverrideFields({ designTemperatureMode: 't_coldest_day_092', customDesignTemp: undefined })}
                    />
                    <span>tх.с 0.92 ({calc.climate.t_coldest_day_092}°)</span>
                  </label>

                  <label className={`flex items-center gap-2 p-2 rounded-lg border cursor-pointer ${
                    currentOverrides.designTemperatureMode === 't_coldest_3days'
                      ? 'bg-blue-950/60 border-blue-600 text-blue-200'
                      : 'bg-slate-900 border-slate-800 text-slate-400'
                  }`}>
                    <input
                      type="radio"
                      name="designTempMode"
                      checked={currentOverrides.designTemperatureMode === 't_coldest_3days'}
                      onChange={() => updateOverrideFields({ designTemperatureMode: 't_coldest_3days', customDesignTemp: undefined })}
                    />
                    <span>tх.3 0.92 ({tColdest3Days092}°)</span>
                  </label>

                  <label className={`flex items-center gap-2 p-2 rounded-lg border cursor-pointer ${
                    currentOverrides.designTemperatureMode === 't_coldest_5days'
                      ? 'bg-blue-950/60 border-blue-600 text-blue-200'
                      : 'bg-slate-900 border-slate-800 text-slate-400'
                  }`}>
                    <input
                      type="radio"
                      name="designTempMode"
                      checked={currentOverrides.designTemperatureMode === 't_coldest_5days'}
                      onChange={() => updateOverrideFields({ designTemperatureMode: 't_coldest_5days', customDesignTemp: undefined })}
                    />
                    <span>tх.5 0.92 ({calc.climate.t_coldest_5days_092}°)</span>
                  </label>

                  <div className="flex items-center gap-2">
                    <NumericInput
                      allowEmpty
                      placeholder="Своя tн, °C"
                      value={currentOverrides.customDesignTemp}
                      onChange={(v) => {
                        if (v === undefined) {
                          updateOverrideFields({ designTemperatureMode: 'auto', customDesignTemp: undefined });
                        } else {
                          updateOverrideFields({ designTemperatureMode: 'custom', customDesignTemp: v });
                        }
                      }}
                      className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-2 text-white text-xs outline-none focus:border-blue-500 font-mono"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 5: Микроклимат & нормы */}
          {activeTab === 'microclimate' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <span className="font-bold text-slate-200 text-sm flex items-center gap-2">
                  <Building className="w-4 h-4 text-indigo-400" />
                  Параметры микроклимата помещений и нормативные требования
                </span>
              </div>

              {/* Выбор типа здания и условий эксплуатации */}
              <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-300 flex items-center justify-between mb-1">
                      <span>Нормативный тип здания:</span>
                      {isAdminMode ? (
                        <span className="text-[10px] text-indigo-300 font-medium">
                          Режим админа
                        </span>
                      ) : (
                        <span className="text-[10px] text-amber-400 flex items-center gap-1 font-normal">
                          <Lock className="w-3 h-3" />
                          <span>Фиксирован заданием</span>
                        </span>
                      )}
                    </label>
                    <select
                      value={calc.internalConditions.buildingTypeId}
                      disabled={!isAdminMode}
                      onChange={(e) => {
                        if (!isAdminMode) return;
                        const nextId = e.target.value as BuildingTypeId;
                        const bt = BUILDING_TYPES[nextId];
                        if (!bt) return;
                        onUpdateCipher({
                          ...cipher,
                          buildingTypeId: nextId,
                          buildingType: bt.codeName,
                          overrides: {
                            ...currentOverrides,
                            buildingTypeId: nextId,
                          },
                        });
                      }}
                      aria-label={
                        isAdminMode
                          ? 'Нормативный тип здания'
                          : 'Нормативный тип здания (заблокирован от изменения)'
                      }
                      className={
                        isAdminMode
                          ? 'w-full bg-slate-900 border border-indigo-500/50 rounded-lg px-3 py-2 text-white text-xs outline-none focus:border-indigo-400 cursor-pointer'
                          : 'w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-slate-400 text-xs outline-none cursor-not-allowed opacity-80'
                      }
                    >
                      {Object.values(BUILDING_TYPES).map((bt) => (
                        <option key={bt.id} value={bt.id}>
                          {bt.codeName}: {bt.name} (tв={bt.default_t_v}°C, φв={bt.default_phi_v}%)
                        </option>
                      ))}
                    </select>
                    <p className="text-[10px] text-slate-500 mt-1">
                      {isAdminMode
                        ? `${calc.internalConditions.buildingTypeName} • Изменение доступно в режиме администратора.`
                        : `${calc.internalConditions.buildingTypeName} • Тип здания задается шифром и не может быть изменен в параметрах.`}
                    </p>
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                      Условия эксплуатации конструкций (табл. 5.2 СП 2.04.01-2020):
                    </label>
                    <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => {
                          const updated = { ...currentOverrides };
                          delete updated.operatingConditionMode;
                          delete updated.operatingConditionOverride;
                          onUpdateCipher({
                            ...cipher,
                            overrides: Object.keys(updated).length > 0 ? updated : undefined,
                          });
                        }}
                        className={`p-1.5 rounded-lg border text-center font-medium transition cursor-pointer ${
                          !currentOverrides.operatingConditionMode || currentOverrides.operatingConditionMode === 'auto'
                            ? 'bg-blue-950/80 border-blue-500 text-blue-200'
                            : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        Авто (СП)
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateOverrideFields({
                            operatingConditionMode: 'A',
                            operatingConditionOverride: 'A',
                          })
                        }
                        className={`p-1.5 rounded-lg border text-center font-medium transition cursor-pointer ${
                          currentOverrides.operatingConditionMode === 'A'
                            ? 'bg-amber-950/80 border-amber-500 text-amber-200'
                            : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        Условия А
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateOverrideFields({
                            operatingConditionMode: 'B',
                            operatingConditionOverride: 'B',
                          })
                        }
                        className={`p-1.5 rounded-lg border text-center font-medium transition cursor-pointer ${
                          currentOverrides.operatingConditionMode === 'B'
                            ? 'bg-indigo-950/80 border-indigo-500 text-indigo-200'
                            : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        Условия Б
                      </button>
                    </div>
                    <div className="text-[10px] text-slate-400 mt-1 flex items-center justify-between">
                      <span>Режим: <strong>{calc.internalConditions.humidityRegimeName}</strong></span>
                      <span>Стены/покр.: <strong>Условия {calc.internalConditions.exploitationConditions}</strong></span>
                    </div>

                    <div className="mt-3 pt-3 border-t border-slate-800/80">
                      <label className="text-[11px] font-semibold text-teal-300 block mb-1">
                        Условия эксплуатации перекрытия ПТП (Примечание к табл. 5.2):
                      </label>
                      <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                        <button
                          type="button"
                          onClick={() => updateOverrideField('basementOperatingConditionMode', undefined)}
                          className={`p-1.5 rounded-lg border text-center font-medium transition cursor-pointer ${
                            !currentOverrides.basementOperatingConditionMode || currentOverrides.basementOperatingConditionMode === 'auto'
                              ? 'bg-teal-950/80 border-teal-500 text-teal-200'
                              : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          Авто (Прим. 5.2)
                        </button>
                        <button
                          type="button"
                          onClick={() => updateOverrideField('basementOperatingConditionMode', 'A')}
                          className={`p-1.5 rounded-lg border text-center font-medium transition cursor-pointer ${
                            currentOverrides.basementOperatingConditionMode === 'A'
                              ? 'bg-amber-950/80 border-amber-500 text-amber-200'
                              : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          Условия А
                        </button>
                        <button
                          type="button"
                          onClick={() => updateOverrideField('basementOperatingConditionMode', 'B')}
                          className={`p-1.5 rounded-lg border text-center font-medium transition cursor-pointer ${
                            currentOverrides.basementOperatingConditionMode === 'B'
                              ? 'bg-indigo-950/80 border-indigo-500 text-indigo-200'
                              : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          Условия Б
                        </button>
                      </div>
                      <div className="text-[10px] text-slate-400 mt-1 flex items-center justify-between">
                        <span>Для сухого/нормального режима ПТП → А</span>
                        <span>ПТП: <strong className="text-teal-300">Условия {calc.internalConditions.basementExploitationConditions}</strong></span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono">
                <div className="p-2.5 bg-slate-950 border border-slate-800 rounded-lg">
                  <label className="text-[11px] text-slate-400 font-sans block mb-1">tв (помещение), °C:</label>
                  <NumericInput
                    allowEmpty
                    value={calc.internalConditions.t_v}
                    onChange={(v) => updateOverrideField('t_indoor', v)}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white text-xs outline-none"
                  />
                </div>

                <div className="p-2.5 bg-slate-950 border border-slate-800 rounded-lg">
                  <label className="text-[11px] text-slate-400 font-sans block mb-1">φв (влажность), %:</label>
                  <NumericInput
                    allowEmpty
                    min={10}
                    max={100}
                    value={calc.internalConditions.phi_v}
                    onChange={(v) => updateOverrideField('phi_indoor', v)}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white text-xs outline-none"
                  />
                </div>

                <div className="p-2.5 bg-slate-950 border border-slate-800 rounded-lg">
                  <label className="text-[11px] text-slate-400 font-sans block mb-1">αв стены, Вт/(м²·°С):</label>
                  <NumericInput
                    allowEmpty
                    min={0.5}
                    value={calc.wall.alpha_v}
                    onChange={(v) => updateOverrideField('alpha_v_wall', v)}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white text-xs outline-none"
                  />
                </div>

                <div className="p-2.5 bg-slate-950 border border-slate-800 rounded-lg">
                  <label className="text-[11px] text-slate-400 font-sans block mb-1">αн стены, Вт/(м²·°С):</label>
                  <NumericInput
                    allowEmpty
                    min={0.5}
                    value={calc.wall.alpha_n}
                    onChange={(v) => updateOverrideField('alpha_n_wall', v)}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white text-xs outline-none"
                  />
                </div>

                <div className="p-2.5 bg-slate-950 border border-slate-800 rounded-lg">
                  <label className="text-[11px] text-slate-400 font-sans block mb-1">αв покрытия, Вт/(м²·°С):</label>
                  <NumericInput
                    allowEmpty
                    min={0.5}
                    value={calc.roof.alpha_v}
                    onChange={(v) => updateOverrideField('alpha_v_roof', v)}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white text-xs outline-none"
                  />
                </div>

                <div className="p-2.5 bg-slate-950 border border-slate-800 rounded-lg">
                  <label className="text-[11px] text-slate-400 font-sans block mb-1">αн покрытия, Вт/(м²·°С):</label>
                  <NumericInput
                    allowEmpty
                    min={0.5}
                    value={calc.roof.alpha_n}
                    onChange={(v) => updateOverrideField('alpha_n_roof', v)}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white text-xs outline-none"
                  />
                </div>

                <div className="p-2.5 bg-slate-950 border border-slate-800 rounded-lg">
                  <label className="text-[11px] text-slate-400 font-sans block mb-1">αв ПТП (пол), Вт/(м²·°С):</label>
                  <NumericInput
                    allowEmpty
                    min={0.5}
                    value={calc.basement.alpha_v}
                    onChange={(v) => updateOverrideField('alpha_v_basement', v)}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white text-xs outline-none"
                  />
                </div>

                <div className="p-2.5 bg-slate-950 border border-slate-800 rounded-lg">
                  <label className="text-[11px] text-blue-300 font-sans block mb-1">αп ПТП (техподп., по умолч. 17):</label>
                  <NumericInput
                    allowEmpty
                    min={0.5}
                    value={calc.basement.alpha_n}
                    onChange={(v) => updateOverrideField('alpha_n_basement', v)}
                    className="w-full bg-slate-900 border border-blue-700/60 rounded px-2 py-1 text-blue-200 text-xs outline-none"
                  />
                </div>

                <div className="p-2.5 bg-slate-950 border border-slate-800 rounded-lg">
                  <label className="text-[11px] text-blue-300 font-sans block mb-1">αв.цок (техподп., по умолч. 17):</label>
                  <NumericInput
                    allowEmpty
                    min={0.5}
                    value={calc.basement.alpha_v_plinth}
                    onChange={(v) => updateOverrideField('alpha_v_plinth_basement', v)}
                    className="w-full bg-slate-900 border border-blue-700/60 rounded px-2 py-1 text-blue-200 text-xs outline-none"
                  />
                </div>

                <div className="p-2.5 bg-slate-950 border border-slate-800 rounded-lg">
                  <label className="text-[11px] text-amber-300 font-sans block mb-1">αн.цок (улица, по умолч. 23):</label>
                  <NumericInput
                    allowEmpty
                    min={0.5}
                    value={calc.basement.alpha_n_plinth}
                    onChange={(v) => updateOverrideField('alpha_n_plinth_basement', v)}
                    className="w-full bg-slate-900 border border-amber-700/60 rounded px-2 py-1 text-amber-200 text-xs outline-none"
                  />
                </div>

                <div className="p-2.5 bg-slate-950 border border-slate-800 rounded-lg">
                  <label className="text-[11px] text-slate-400 font-sans block mb-1">n стены:</label>
                  <NumericInput
                    allowEmpty
                    min={0.1}
                    value={currentOverrides.n_wall ?? calc.wall.construction.increasingFactor_n}
                    onChange={(v) => updateOverrideField('n_wall', v)}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white text-xs outline-none"
                  />
                </div>

                <div className="p-2.5 bg-slate-950 border border-slate-800 rounded-lg">
                  <label className="text-[11px] text-slate-400 font-sans block mb-1">n покрытия:</label>
                  <NumericInput
                    allowEmpty
                    min={0.1}
                    value={currentOverrides.n_roof ?? calc.roof.construction.increasingFactor_n}
                    onChange={(v) => updateOverrideField('n_roof', v)}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white text-xs outline-none"
                  />
                </div>

                <div className="p-2.5 bg-slate-950 border border-slate-800 rounded-lg">
                  <label className="text-[11px] text-slate-400 font-sans block mb-1">n подполья:</label>
                  <NumericInput
                    allowEmpty
                    min={0.1}
                    value={currentOverrides.n_basement ?? calc.basement.n_crawl_space}
                    onChange={(v) => updateOverrideField('n_basement', v)}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white text-xs outline-none"
                  />
                </div>

                <div className="p-2.5 bg-slate-950 border border-slate-800 rounded-lg">
                  <label className="text-[11px] text-slate-400 font-sans block mb-1">tп.мин подполья, °C:</label>
                  <NumericInput
                    allowEmpty
                    min={-10}
                    max={25}
                    value={currentOverrides.basement_t_p_min ?? calc.basement.t_p_min}
                    onChange={(v) => updateOverrideField('basement_t_p_min', v)}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white text-xs outline-none"
                  />
                </div>

                <div className="p-2.5 bg-slate-950 border border-slate-800 rounded-lg">
                  <label className="text-[11px] text-slate-400 font-sans block mb-1">Δtв.норм стены, °C:</label>
                  <NumericInput
                    allowEmpty
                    min={0.5}
                    value={currentOverrides.delta_t_norm_wall ?? calc.wall.delta_t_norm}
                    onChange={(v) => updateOverrideField('delta_t_norm_wall', v)}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white text-xs outline-none"
                  />
                </div>

                <div className="p-2.5 bg-slate-950 border border-slate-800 rounded-lg">
                  <label className="text-[11px] text-slate-400 font-sans block mb-1">Rт.норм стены, м²·°С/Вт:</label>
                  <NumericInput
                    allowEmpty
                    min={0.5}
                    value={currentOverrides.R_norm_wall ?? (BUILDING_TYPES[calc.internalConditions.buildingTypeId]?.R_norm_wall ?? 3.2)}
                    onChange={(v) => updateOverrideField('R_norm_wall', v)}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white text-xs outline-none"
                  />
                </div>

                <div className="p-2.5 bg-slate-950 border border-slate-800 rounded-lg">
                  <label className="text-[11px] text-slate-400 font-sans block mb-1">Rт.норм кровли, м²·°С/Вт:</label>
                  <NumericInput
                    allowEmpty
                    min={0.5}
                    value={currentOverrides.R_norm_roof ?? (BUILDING_TYPES[calc.internalConditions.buildingTypeId]?.R_norm_roof ?? 6.0)}
                    onChange={(v) => updateOverrideField('R_norm_roof', v)}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white text-xs outline-none"
                  />
                </div>

                <div className="p-2.5 bg-slate-950 border border-slate-800 rounded-lg">
                  <label className="text-[11px] text-slate-400 font-sans block mb-1">R_min.пер (авто {calc.basement.R_sanitary_req}), м²·°С/Вт:</label>
                  <NumericInput
                    allowEmpty
                    min={0.2}
                    placeholder={calc.basement.R_sanitary_req.toFixed(2)}
                    value={currentOverrides.R_norm_basement}
                    onChange={(v) => updateOverrideField('R_norm_basement', v)}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white text-xs outline-none"
                  />
                </div>

                <div className="p-2.5 bg-slate-950 border border-slate-800 rounded-lg">
                  <label className="text-[11px] text-slate-400 font-sans block mb-1">Δtв.п^норм пола, °C:</label>
                  <NumericInput
                    allowEmpty
                    min={0.5}
                    value={currentOverrides.delta_t_norm_basement ?? calc.basement.delta_t_floor_norm}
                    onChange={(v) => updateOverrideField('delta_t_norm_basement', v)}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white text-xs outline-none"
                  />
                </div>
              </div>
            </div>
          )}

          {/* TAB 6: Окна & техподполье */}
          {activeTab === 'engineering' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <span className="font-bold text-slate-200 text-sm flex items-center gap-2">
                  <Droplets className="w-4 h-4 text-emerald-400" />
                  Параметры оконных блоков и коммуникаций техподполья
                </span>
              </div>

              {/* Windows */}
              <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3 font-mono">
                <span className="font-semibold text-slate-200 block text-xs font-sans">
                  Оконный блок ({cipher.windowCode}):
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-2.5 bg-slate-900 border border-slate-800 rounded-lg">
                    <label className="text-[10px] text-slate-400 font-sans block mb-1">Rсв (остекление), м²·°С/Вт:</label>
                    <NumericInput
                      min={0.1}
                      value={currentOverrides.windowOverride?.R_glazing ?? calc.window.R_transparent}
                      onChange={(v) => {
                        if (v !== undefined)
                          updateOverrideField('windowOverride', {
                            ...currentOverrides.windowOverride,
                            R_glazing: v,
                          });
                      }}
                      className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-white text-xs outline-none"
                    />
                  </div>

                  <div className="p-2.5 bg-slate-900 border border-slate-800 rounded-lg">
                    <label className="text-[10px] text-slate-400 font-sans block mb-1">Rнепр (коробка), м²·°С/Вт:</label>
                    <NumericInput
                      min={0.1}
                      value={currentOverrides.windowOverride?.R_profile ?? calc.window.R_opaque}
                      onChange={(v) => {
                        if (v !== undefined)
                          updateOverrideField('windowOverride', {
                            ...currentOverrides.windowOverride,
                            R_profile: v,
                          });
                      }}
                      className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-white text-xs outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Crawl space networks manager (СП 2.04.01-2020 Прил. К.1) */}
              <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-4 font-mono">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
                  <div>
                    <span className="font-semibold text-slate-200 block text-xs font-sans">
                      Инженерные сети в техническом подполье (СП 2.04.01-2020 Прил. К.1):
                    </span>
                    <span className="text-[11px] text-slate-400 font-sans">
                      Настройте сети СО, ГВС и ТС (контур, длина l, внутренний диаметр dвн, толщина и λ изоляции, температуры).
                    </span>
                  </div>
                  {currentOverrides.basementPlan?.networks && (
                    <button
                      type="button"
                      onClick={() =>
                        updateOverrideField('basementPlan', {
                          ...currentOverrides.basementPlan,
                          networks: DEFAULT_BASEMENT_NETWORKS.map((n) => ({ ...n })),
                        })
                      }
                      className="flex items-center space-x-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-sans cursor-pointer transition"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Сбросить сети</span>
                    </button>
                  )}
                </div>

                {/* Таблица сетей СО/ГВС/ТС */}
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-800 text-slate-400 bg-slate-900/50">
                        <th className="p-1.5 font-sans">Вкл</th>
                        <th className="p-1.5 font-sans">Сеть</th>
                        <th className="p-1.5 font-sans">Контур</th>
                        <th className="p-1.5 font-sans">Длина l, м</th>
                        <th className="p-1.5 font-sans">dвн, мм</th>
                        <th className="p-1.5 font-sans">δиз, мм</th>
                        <th className="p-1.5 font-sans">λиз</th>
                        <th className="p-1.5 font-sans">tпод / tобр, °C</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/40">
                      {normalizeBasementNetworks(currentOverrides.basementPlan?.networks).map((net, idx, arr) => {
                        const patchNet = (patch: Partial<BasementNetworkConfig>) => {
                          const nextList = arr.map((item, i) => (i === idx ? { ...item, ...patch } : item));
                          updateOverrideField('basementPlan', {
                            ...currentOverrides.basementPlan,
                            networks: nextList,
                          });
                        };
                        return (
                          <tr key={net.id} className="hover:bg-slate-900/30">
                            <td className="p-1.5">
                              <input
                                type="checkbox"
                                checked={net.enabled}
                                onChange={(e) => patchNet({ enabled: e.target.checked })}
                                className="accent-teal-500 cursor-pointer"
                              />
                            </td>
                            <td className="p-1.5 font-sans font-semibold text-slate-200">{net.shortName}</td>
                            <td className="p-1.5 font-sans">
                              <select
                                value={net.contourMode}
                                onChange={(e) => patchNet({ contourMode: e.target.value as 'split' | 'single' })}
                                className="bg-slate-950 border border-slate-700 rounded px-1.5 py-0.5 text-white text-xs outline-none"
                              >
                                <option value="split">Подача+обратка</option>
                                <option value="single">Одиночный</option>
                              </select>
                            </td>
                            <td className="p-1.5">
                              <NumericInput
                                min={0}
                                value={net.totalLength}
                                onChange={(v) => v !== undefined && patchNet({ totalLength: v })}
                                className="w-16 bg-slate-950 border border-slate-700 rounded px-1.5 py-0.5 text-blue-300 font-semibold text-xs outline-none"
                              />
                            </td>
                            <td className="p-1.5">
                              <NumericInput
                                min={5}
                                max={300}
                                value={net.diameterMm}
                                onChange={(v) => v !== undefined && patchNet({ diameterMm: v })}
                                className="w-14 bg-slate-950 border border-slate-700 rounded px-1.5 py-0.5 text-white text-xs outline-none"
                              />
                            </td>
                            <td className="p-1.5">
                              <NumericInput
                                min={1}
                                max={200}
                                value={net.insulationThicknessMm}
                                onChange={(v) => v !== undefined && patchNet({ insulationThicknessMm: v })}
                                className="w-14 bg-slate-950 border border-slate-700 rounded px-1.5 py-0.5 text-white text-xs outline-none"
                              />
                            </td>
                            <td className="p-1.5">
                              <NumericInput
                                min={0.01}
                                max={1}
                                value={net.insulationLambda}
                                onChange={(v) => v !== undefined && patchNet({ insulationLambda: v })}
                                className="w-16 bg-slate-950 border border-slate-700 rounded px-1.5 py-0.5 text-white text-xs outline-none"
                              />
                            </td>
                            <td className="p-1.5 flex items-center gap-1">
                              <NumericInput
                                min={10}
                                max={180}
                                value={net.t_supply}
                                onChange={(v) => v !== undefined && patchNet({ t_supply: v })}
                                className="w-14 bg-slate-950 border border-slate-700 rounded px-1.5 py-0.5 text-amber-300 font-bold text-xs outline-none"
                              />
                              {net.contourMode === 'split' && (
                                <>
                                  <span className="text-slate-500">/</span>
                                  <NumericInput
                                    min={10}
                                    max={150}
                                    value={net.t_return}
                                    onChange={(v) => v !== undefined && patchNet({ t_return: v })}
                                    className="w-14 bg-slate-950 border border-slate-700 rounded px-1.5 py-0.5 text-cyan-300 font-bold text-xs outline-none"
                                  />
                                </>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div className="p-2.5 bg-slate-900 border border-slate-800 rounded-lg">
                    <label className="text-[10px] text-slate-400 font-sans block mb-1">
                      Ручная температура воздуха подполья tп, °C:
                    </label>
                    <NumericInput
                      allowEmpty
                      placeholder="Авто (из уравнения баланса)"
                      value={currentOverrides.crawlSpacePipes?.crawlSpaceTempOverride}
                      onChange={(v) =>
                        updateOverrideField('crawlSpacePipes', {
                          ...currentOverrides.crawlSpacePipes,
                          crawlSpaceTempOverride: v,
                        })
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-white text-xs outline-none"
                    />
                  </div>

                  <div className="p-2.5 bg-slate-900 border border-slate-800 rounded-lg">
                    <label className="text-[10px] text-slate-400 font-sans block mb-1">
                      Относительная влажность подполья φп, %:
                    </label>
                    <NumericInput
                      allowEmpty
                      min={30}
                      max={100}
                      placeholder="75%"
                      value={currentOverrides.crawlSpacePipes?.crawlSpaceRHOverride}
                      onChange={(v) =>
                        updateOverrideField('crawlSpacePipes', {
                          ...currentOverrides.crawlSpacePipes,
                          crawlSpaceRHOverride: v,
                        })
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-white text-xs outline-none"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-800 bg-slate-950/80 flex items-center justify-between">
          <div className="text-xs text-slate-400">
            {Object.keys(currentOverrides).length > 0 ? (
              <span className="text-amber-400 font-medium">
                • Активно переопределений: {Object.keys(currentOverrides).length} (все формулы и графики пересчитаны)
              </span>
            ) : (
              <span>Используются стандартные нормативные значения и исходные данные</span>
            )}
          </div>
          <button
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs shadow-lg transition cursor-pointer"
          >
            Готово
          </button>
        </div>
      </div>
    </div>
  );
};
