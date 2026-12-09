/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Журнал истории изменений лицензий (аудит правок параметров, прав, статусов и выполненных заявок).
 */

import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  History,
  KeyRound,
  Search,
  Trash2,
} from 'lucide-react';
import {
  APP_DEFINITIONS,
  APP_LIST,
  AppId,
  HISTORY_ACTION_LABELS,
  LicenseChangeHistoryActionType,
  LicenseChangeHistoryEntry,
} from '../licensing';

interface AdminChangeHistoryPanelProps {
  entries: LicenseChangeHistoryEntry[];
  isCloudAdmin: boolean;
  onDeleteEntry: (id: string) => Promise<void>;
  onFindKeyInRegistry?: (keyHash?: string, ownerQuery?: string) => void;
}

function getAppBadgeClass(appId: AppId): string {
  switch (appId) {
    case 'tgu':
      return 'bg-orange-500/15 text-orange-300 border-orange-500/40';
    case 'ecology':
      return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40';
    default:
      return 'bg-sky-500/15 text-sky-300 border-sky-500/40';
  }
}

function getActionBadgeClass(action: LicenseChangeHistoryActionType): string {
  switch (action) {
    case 'request_applied':
      return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40';
    case 'params_updated':
      return 'bg-indigo-500/15 text-indigo-300 border-indigo-500/40';
    case 'permissions_updated':
      return 'bg-sky-500/15 text-sky-300 border-sky-500/40';
    case 'unlocked':
      return 'bg-amber-500/15 text-amber-300 border-amber-500/40';
    case 'master_changed':
      return 'bg-amber-500/20 text-amber-200 border-amber-400/50';
    default:
      return 'bg-slate-800 text-slate-300 border-slate-700';
  }
}

function formatDateShort(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const AdminChangeHistoryPanel: React.FC<AdminChangeHistoryPanelProps> = ({
  entries,
  isCloudAdmin,
  onDeleteEntry,
  onFindKeyInRegistry,
}) => {
  const [appFilter, setAppFilter] = useState<'all' | AppId>('all');
  const [actionFilter, setActionFilter] = useState<'all' | LicenseChangeHistoryActionType>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entries.filter((entry) => {
      if (appFilter !== 'all' && entry.appId !== appFilter) return false;
      if (actionFilter !== 'all' && entry.actionType !== actionFilter) return false;
      if (!q) return true;
      return (
        entry.ownerName.toLowerCase().includes(q) ||
        (entry.keyPreview || '').toLowerCase().includes(q) ||
        entry.changedBy.toLowerCase().includes(q) ||
        (entry.comment || '').toLowerCase().includes(q) ||
        entry.changes.some(
          (c) =>
            c.fieldLabel.toLowerCase().includes(q) ||
            c.oldValue.toLowerCase().includes(q) ||
            c.newValue.toLowerCase().includes(q)
        )
      );
    });
  }, [entries, appFilter, actionFilter, searchQuery]);

  const handleDelete = async (id: string) => {
    setBusyId(id);
    try {
      await onDeleteEntry(id);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4" data-testid="admin-change-history-panel">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex flex-wrap items-center gap-1 bg-slate-950 border border-slate-800 p-1 rounded-xl text-xs">
            <button
              type="button"
              onClick={() => setAppFilter('all')}
              className={`px-2.5 py-1 rounded-lg font-medium transition cursor-pointer ${
                appFilter === 'all' ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              Все приложения ({entries.length})
            </button>
            {APP_LIST.map((appId) => (
              <button
                key={appId}
                type="button"
                onClick={() => setAppFilter(appId)}
                className={`px-2.5 py-1 rounded-lg font-medium transition cursor-pointer ${
                  appFilter === appId
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {APP_DEFINITIONS[appId].label}
              </button>
            ))}
          </div>

          <select
            value={actionFilter}
            onChange={(e) =>
              setActionFilter(e.target.value as 'all' | LicenseChangeHistoryActionType)
            }
            className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-white cursor-pointer"
          >
            <option value="all">Все типы действий</option>
            {(Object.keys(HISTORY_ACTION_LABELS) as LicenseChangeHistoryActionType[]).map((act) => (
              <option key={act} value={act}>
                {HISTORY_ACTION_LABELS[act]}
              </option>
            ))}
          </select>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Поиск по владельцу, ключу, изменённому параметру, значению или комментарию..."
            className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3.5 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
      </div>

      {filteredEntries.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-10 text-center text-xs text-slate-400 space-y-1.5">
          <History className="w-6 h-6 text-slate-500 mx-auto" />
          <p>Записей в истории изменений пока нет.</p>
          <p className="text-[11px] text-slate-500">
            Каждое применение запроса пользователя, правка параметров, смена прав или сброс фиксации автоматически сохраняется сюда ({isCloudAdmin ? 'облако Firebase' : 'локально'}).
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredEntries.map((entry) => {
            const isBusy = busyId === entry.id;
            return (
              <div
                key={entry.id}
                data-testid={`history-entry-${entry.id}`}
                className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-2.5"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-800">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded border ${getAppBadgeClass(
                        entry.appId
                      )}`}
                    >
                      {APP_DEFINITIONS[entry.appId].label}
                    </span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded border ${getActionBadgeClass(
                        entry.actionType
                      )}`}
                    >
                      {HISTORY_ACTION_LABELS[entry.actionType]}
                    </span>
                    <span className="text-sm font-bold text-white">{entry.ownerName}</span>
                    {entry.keyPreview && (
                      <span className="text-[11px] font-mono text-slate-400 bg-slate-950 px-2 py-0.5 rounded border border-slate-800">
                        {entry.keyPreview}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 text-[11px] text-slate-400 shrink-0">
                    <span>{formatDateShort(entry.createdAt)}</span>
                    {onFindKeyInRegistry && (
                      <button
                        type="button"
                        onClick={() => onFindKeyInRegistry(entry.keyHash, entry.ownerName)}
                        className="px-2 py-1 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/35 text-indigo-200 border border-indigo-500/40 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <KeyRound className="w-3 h-3" />
                        <span>К ключу</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleDelete(entry.id)}
                      className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-950/70 text-slate-400 hover:text-rose-300 border border-slate-700 cursor-pointer disabled:opacity-50"
                      title="Удалить запись из истории"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {entry.changes.length > 0 && (
                  <div className="grid grid-cols-1 gap-1.5">
                    {entry.changes.map((diff, idx) => (
                      <div
                        key={`${diff.fieldLabel}_${idx}`}
                        className="bg-slate-950/80 border border-slate-800/80 rounded-lg px-3 py-1.5 text-xs flex flex-wrap items-center gap-1.5"
                      >
                        <span className="font-semibold text-slate-200">{diff.fieldLabel}:</span>
                        <span className="text-slate-400">{diff.oldValue || '—'}</span>
                        <ArrowRight className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span className="text-emerald-300 font-semibold">{diff.newValue || '—'}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                  <span>Изменил: {entry.changedBy}</span>
                  {entry.comment && (
                    <span className="text-slate-300 italic">{entry.comment}</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
