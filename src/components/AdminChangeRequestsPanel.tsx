/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Панель заявок на изменение доступа (change_requests) для администратора:
 * фильтрация по приложению (Теплофизика, Экология, ТГУ), статусу и поиск по контактам.
 */

import React, { useMemo, useState } from 'react';
import {
  Search,
  CheckCircle2,
  Clock,
  XCircle,
  Sparkles,
  Trash2,
  AtSign,
  Phone,
  MessageSquare,
  KeyRound,
  Save,
  ArrowRight,
  Wand2,
} from 'lucide-react';
import {
  APP_DEFINITIONS,
  APP_LIST,
  AppId,
  CALCULATION_DEFINITIONS,
  ChangeRequestRecord,
  ChangeRequestStatus,
  getSafeLicenseTelegramUrl,
  getSafeTelHref,
} from '../licensing';

interface AdminChangeRequestsPanelProps {
  requests: ChangeRequestRecord[];
  isCloudAdmin: boolean;
  onUpdateStatus: (id: string, status: ChangeRequestStatus, adminComment: string) => Promise<void>;
  onDeleteRequest: (id: string) => Promise<void>;
  onFindKeyInRegistry?: (keyHash?: string, ownerQuery?: string) => void;
  onApplyRequest?: (req: ChangeRequestRecord) => Promise<void>;
  hasLinkedLicense?: (req: ChangeRequestRecord) => boolean;
}

const STATUS_META: Record<
  ChangeRequestStatus,
  { label: string; badgeClass: string; icon: React.ReactNode }
> = {
  new: {
    label: 'Новая',
    badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-500/40',
    icon: <Sparkles className="w-3 h-3" />,
  },
  in_progress: {
    label: 'В работе',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
    icon: <Clock className="w-3 h-3" />,
  },
  resolved: {
    label: 'Выполнено',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
    icon: <CheckCircle2 className="w-3 h-3" />,
  },
  rejected: {
    label: 'Отклонено',
    badgeClass: 'bg-rose-500/15 text-rose-300 border-rose-500/40',
    icon: <XCircle className="w-3 h-3" />,
  },
};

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

function formatReqDate(iso?: string | null): string {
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

export const AdminChangeRequestsPanel: React.FC<AdminChangeRequestsPanelProps> = ({
  requests,
  isCloudAdmin,
  onUpdateStatus,
  onDeleteRequest,
  onFindKeyInRegistry,
  onApplyRequest,
  hasLinkedLicense,
}) => {
  const [appFilter, setAppFilter] = useState<'all' | AppId>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | ChangeRequestStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [draftComments, setDraftComments] = useState<Record<string, string>>({});
  const [draftStatuses, setDraftStatuses] = useState<Record<string, ChangeRequestStatus>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const counts = useMemo(() => {
    const byApp: Record<AppId, number> = { thermophysics: 0, ecology: 0, tgu: 0 };
    const byStatus: Record<ChangeRequestStatus, number> = {
      new: 0,
      in_progress: 0,
      resolved: 0,
      rejected: 0,
    };
    for (const r of requests) {
      byApp[r.appId] = (byApp[r.appId] || 0) + 1;
      byStatus[r.status] = (byStatus[r.status] || 0) + 1;
    }
    return { total: requests.length, byApp, byStatus };
  }, [requests]);

  const filteredRequests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return requests.filter((r) => {
      if (appFilter !== 'all' && r.appId !== appFilter) return false;
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.requesterName.toLowerCase().includes(q) ||
        (r.telegram || '').toLowerCase().includes(q) ||
        (r.phone || '').toLowerCase().includes(q) ||
        r.message.toLowerCase().includes(q) ||
        (r.keyPreview || '').toLowerCase().includes(q) ||
        r.appLabel.toLowerCase().includes(q)
      );
    });
  }, [requests, appFilter, statusFilter, searchQuery]);

  const handleSave = async (req: ChangeRequestRecord) => {
    const nextStatus = draftStatuses[req.id] ?? req.status;
    const nextComment = draftComments[req.id] ?? req.adminComment ?? '';
    setBusyId(req.id);
    try {
      await onUpdateStatus(req.id, nextStatus, nextComment);
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    try {
      await onDeleteRequest(id);
    } finally {
      setBusyId(null);
    }
  };

  const handleApply = async (req: ChangeRequestRecord) => {
    if (!onApplyRequest) return;
    setBusyId(req.id);
    try {
      await onApplyRequest(req);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4" data-testid="admin-change-requests-panel">
      {/* Фильтры по приложению и статусу */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex flex-wrap items-center gap-1 bg-slate-950 border border-slate-800 p-1 rounded-xl text-xs">
            <button
              type="button"
              data-testid="cr-app-filter-all"
              onClick={() => setAppFilter('all')}
              className={`px-2.5 py-1 rounded-lg font-medium transition cursor-pointer ${
                appFilter === 'all' ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              Все приложения ({counts.total})
            </button>
            {APP_LIST.map((appId) => (
              <button
                key={appId}
                type="button"
                data-testid={`cr-app-filter-${appId}`}
                onClick={() => setAppFilter(appId)}
                className={`px-2.5 py-1 rounded-lg font-medium transition flex items-center gap-1.5 cursor-pointer ${
                  appFilter === appId
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <span>{APP_DEFINITIONS[appId].label}</span>
                <span className="text-[10px] font-mono opacity-80">{counts.byApp[appId]}</span>
              </button>
            ))}
          </div>

          <div className="inline-flex flex-wrap items-center gap-1 bg-slate-950 border border-slate-800 p-1 rounded-xl text-xs">
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              className={`px-2.5 py-1 rounded-lg font-medium transition cursor-pointer ${
                statusFilter === 'all' ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              Все статусы
            </button>
            {(Object.keys(STATUS_META) as ChangeRequestStatus[]).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1 rounded-lg font-medium transition cursor-pointer ${
                  statusFilter === st
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {STATUS_META[st].label} ({counts.byStatus[st]})
              </button>
            ))}
          </div>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Поиск заявок по имени, Telegram, телефону, тексту или ключу..."
            className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3.5 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
      </div>

      {/* Список заявок */}
      {filteredRequests.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-10 text-center text-xs text-slate-400 space-y-1.5">
          <MessageSquare className="w-6 h-6 text-slate-500 mx-auto" />
          <p>Заявок на изменение пока нет (или ничего не найдено по фильтру).</p>
          <p className="text-[11px] text-slate-500">
            Пользователи могут отправлять заявки прямо из окна лицензии или меню любого из 3 приложений ({isCloudAdmin ? 'синхронизация Firebase активна' : 'локальный режим'}).
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredRequests.map((req) => {
            const stMeta = STATUS_META[req.status];
            const currentStatus = draftStatuses[req.id] ?? req.status;
            const currentComment = draftComments[req.id] ?? req.adminComment ?? '';
            const tgHref = getSafeLicenseTelegramUrl(req.telegram);
            const telHref = getSafeTelHref(req.phone);
            const isBusy = busyId === req.id;

            return (
              <div
                key={req.id}
                data-testid={`change-request-card-${req.id}`}
                className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-800">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded border ${getAppBadgeClass(
                        req.appId
                      )}`}
                    >
                      {req.appLabel}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded border ${stMeta.badgeClass}`}
                    >
                      {stMeta.icon}
                      <span>{stMeta.label}</span>
                    </span>
                    <span className="text-sm font-bold text-white">{req.requesterName}</span>
                    {req.createdAt && (
                      <span className="text-[11px] text-slate-500">
                        {formatReqDate(req.createdAt)}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {onApplyRequest &&
                      (req.status === 'new' || req.status === 'in_progress') &&
                      (!hasLinkedLicense || hasLinkedLicense(req)) && (
                        <button
                          type="button"
                          disabled={isBusy}
                          data-testid={`cr-apply-btn-${req.id}`}
                          onClick={() => void handleApply(req)}
                          className="px-2.5 py-1 rounded-lg bg-emerald-600/25 hover:bg-emerald-600/40 text-emerald-200 border border-emerald-500/50 text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <Wand2 className="w-3 h-3" />
                          <span>Применить и выполнить</span>
                        </button>
                      )}
                    {onFindKeyInRegistry && (
                      <button
                        type="button"
                        onClick={() => onFindKeyInRegistry(req.keyHash, req.requesterName)}
                        className="px-2.5 py-1 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/35 text-indigo-200 border border-indigo-500/40 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <KeyRound className="w-3 h-3" />
                        <span>К ключу</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleDelete(req.id)}
                      className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-950/70 text-slate-400 hover:text-rose-300 border border-slate-700 cursor-pointer disabled:opacity-50"
                      title="Удалить заявку"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Контакты и прикреплённый ключ */}
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {req.telegram && (
                    tgHref ? (
                      <a
                        href={tgHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-950/50 border border-sky-500/30 text-sky-300 hover:text-sky-200"
                      >
                        <AtSign className="w-3 h-3" />
                        <span>{req.telegram.replace(/^@/, '')}</span>
                      </a>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-slate-300">
                        <AtSign className="w-3 h-3" />
                        <span>{req.telegram}</span>
                      </span>
                    )
                  )}
                  {req.phone && (
                    telHref ? (
                      <a
                        href={telHref}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-950/50 border border-emerald-500/30 text-emerald-300 hover:text-emerald-200"
                      >
                        <Phone className="w-3 h-3" />
                        <span>{req.phone}</span>
                      </a>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-slate-300">
                        <Phone className="w-3 h-3" />
                        <span>{req.phone}</span>
                      </span>
                    )
                  )}
                  {req.keyPreview && (
                    <span className="px-2 py-1 rounded-lg bg-slate-950 border border-slate-800 font-mono text-[11px] text-slate-300">
                      {req.keyPreview}
                    </span>
                  )}
                </div>

                {req.requestedCalculations.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {req.requestedCalculations.map((ck) => (
                      <span
                        key={ck}
                        className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-800 text-slate-200 border border-slate-700"
                      >
                        {CALCULATION_DEFINITIONS[ck].shortLabel}
                      </span>
                    ))}
                  </div>
                )}

                {req.requestedChanges && req.requestedChanges.length > 0 && (
                  <div className="bg-sky-950/35 border border-sky-500/40 rounded-xl p-3 space-y-1.5">
                    <div className="text-[11px] font-bold text-sky-300">
                      Что изменить и на какое значение:
                    </div>
                    {req.requestedChanges.map((item, idx) => (
                      <div
                        key={`${item.fieldKey}_${idx}`}
                        className="flex flex-wrap items-center gap-1.5 text-xs bg-slate-950/75 border border-slate-800 rounded-lg px-2.5 py-1.5"
                      >
                        <span className="font-semibold text-white">{item.fieldLabel}:</span>
                        {item.currentValue && (
                          <>
                            <span className="text-slate-400 line-through">{item.currentValue}</span>
                            <ArrowRight className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                          </>
                        )}
                        <span className="text-emerald-300 font-bold">{item.targetValue}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="bg-slate-950/80 border border-slate-800/80 rounded-xl px-3.5 py-2.5 text-xs text-slate-200 whitespace-pre-wrap">
                  {req.message}
                </div>

                {/* Управление статусом и ответом администратора */}
                <div className="grid grid-cols-1 md:grid-cols-[180px_1fr_auto] gap-2 pt-1">
                  <select
                    value={currentStatus}
                    disabled={isBusy}
                    onChange={(e) =>
                      setDraftStatuses((prev) => ({
                        ...prev,
                        [req.id]: e.target.value as ChangeRequestStatus,
                      }))
                    }
                    className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white cursor-pointer"
                  >
                    <option value="new">Новая</option>
                    <option value="in_progress">В работе</option>
                    <option value="resolved">Выполнено</option>
                    <option value="rejected">Отклонено</option>
                  </select>

                  <input
                    type="text"
                    maxLength={500}
                    disabled={isBusy}
                    value={currentComment}
                    onChange={(e) =>
                      setDraftComments((prev) => ({ ...prev, [req.id]: e.target.value }))
                    }
                    placeholder="Комментарий администратора..."
                    className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white placeholder:text-slate-500"
                  />

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleSave(req)}
                    className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{isBusy ? 'Сохранение...' : 'Сохранить'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
