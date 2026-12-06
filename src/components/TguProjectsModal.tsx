/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Локальное хранилище сохранённых вариантов курсового проекта ТГУ
 */

import React, { useState, useEffect } from 'react';
import { X, FolderOpen, Save, Trash2, Flame } from 'lucide-react';
import { TguCourseworkInput } from '../logic/tguCalculations';
import { getTguFuelByCode } from '../data/tguFuels';
import { getTguBoilerById } from '../data/tguBoilers';

export interface SavedTguProject {
  id: string;
  name: string;
  input: TguCourseworkInput;
  savedAt: string;
}

const STORAGE_KEY = 'tgu_saved_projects_v1';

export function readSavedTguProjects(): SavedTguProject[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedTguProject[]) : [];
  } catch {
    return [];
  }
}

export function writeSavedTguProjects(items: SavedTguProject[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items.slice(0, 30)));
  } catch {
    // Игнорируем ограничения storage
  }
}

interface TguProjectsModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentInput: TguCourseworkInput;
  isLicensed: boolean;
  onRequireLicense: (message?: string) => void;
  onLoadProject: (input: TguCourseworkInput, name: string) => void;
  onNotify: (msg: string) => void;
}

export const TguProjectsModal: React.FC<TguProjectsModalProps> = ({
  isOpen,
  onClose,
  currentInput,
  isLicensed,
  onRequireLicense,
  onLoadProject,
  onNotify,
}) => {
  const [projects, setProjects] = useState<SavedTguProject[]>([]);
  const [nameInput, setNameInput] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setProjects(readSavedTguProjects());
    const fuel = getTguFuelByCode(currentInput.fuelCode);
    const boiler = getTguBoilerById(currentInput.boilerId);
    setNameInput(`${boiler.name} · шифр ${fuel.code} (${fuel.name})`);
  }, [isOpen, currentInput]);

  if (!isOpen) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isLicensed) {
      onRequireLicense('Для сохранения пользовательских вариантов активируйте ключ ТГУ.');
      return;
    }
    const cleanName = nameInput.trim() || `Вариант ${currentInput.fuelCode}`;
    const item: SavedTguProject = {
      id: `tgu_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name: cleanName,
      input: { ...currentInput },
      savedAt: new Date().toISOString(),
    };
    const next = [item, ...projects];
    setProjects(next);
    writeSavedTguProjects(next);
    onNotify(`Вариант «${cleanName}» сохранён.`);
  };

  const handleDelete = (id: string) => {
    const next = projects.filter((p) => p.id !== id);
    setProjects(next);
    writeSavedTguProjects(next);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-sm print:hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Сохранённые проекты ТГУ"
    >
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 w-full max-w-xl bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <FolderOpen className="w-5 h-5 text-orange-400" />
            <div>
              <h2 className="text-sm sm:text-base font-bold text-white">База расчётов ТГУ</h2>
              <p className="text-xs text-slate-400">Сохранение и быстрая загрузка вариантов</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть базу проектов"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          <form onSubmit={handleSave} className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder="Название варианта..."
              className="flex-1 rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white outline-none focus:border-orange-500"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 text-white text-xs font-semibold cursor-pointer shrink-0"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Сохранить текущий</span>
            </button>
          </form>

          {projects.length === 0 ? (
            <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-6 text-center text-xs text-slate-400">
              Сохранённых вариантов пока нет. Сохраните текущий расчёт выше.
            </div>
          ) : (
            <div className="space-y-2">
              {projects.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-3 bg-slate-950/70 border border-slate-800 rounded-xl p-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-white truncate flex items-center gap-1.5">
                      <Flame className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                      <span className="truncate">{p.name}</span>
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                      β={p.input.loadRatio} · ϑ_ух={p.input.exitGasTempC}°C · {new Date(p.savedAt).toLocaleString('ru-RU')}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        onLoadProject(p.input, p.name);
                        onClose();
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-white font-semibold cursor-pointer"
                    >
                      Открыть
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(p.id)}
                      aria-label={`Удалить ${p.name}`}
                      className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-900/50 text-slate-400 hover:text-rose-200 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
