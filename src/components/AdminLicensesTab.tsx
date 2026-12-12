/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Скрытая панель администратора для единой системы лицензирования:
 * - Единые ключи (UNI-...) с гранулярными правами на 5 расчётов (Теплофизика 1/2, Экология 1/2, ТГУ)
 * - Обратная совместимость со старыми ключами C-/B-/E/TGU-
 * - До 3 независимых мастер-лицензий на каждое из 3 приложений
 * - Контакты пользователей (Telegram, телефон), выгрузка реестра в Excel (.xlsx)
 * - Вкладка входящих заявок на изменение доступа (change_requests)
 * Пароль входа: Vl192837465
 */

import React, { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  Shield,
  Lock,
  Unlock,
  KeyRound,
  Plus,
  Copy,
  Check,
  Eye,
  EyeOff,
  Power,
  Trash2,
  Sliders,
  ArrowLeft,
  Cloud,
  CloudOff,
  LogIn,
  LogOut,
  Search,
  Database,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  UserCheck,
  X,
  Save,
  RotateCcw,
  Pencil,
  ExternalLink,
  FolderInput,
  Crown,
  Archive,
  ArchiveRestore,
  Download,
  MessageSquare,
  AtSign,
  Phone,
  ShieldCheck,
  History,
  BellRing,
  ArrowRight,
  Wand2,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import {
  auth,
  ADMIN_EMAIL,
  ADMIN_EMAILS,
  FIREBASE_AUTH_SETTINGS_URL,
  getGoogleAuthErrorDetails,
  GoogleAuthErrorKind,
  isSignedInAdmin,
  signInAdminWithGoogle,
  signOutAdmin,
  isFirebaseConfigured,
} from '../firebase';
import {
  ManagedLicenseRecord,
  LicenseScope,
  LicenseSubject,
  CURRENT_APP_SUBJECT,
  SUBJECT_LIST,
  SUBJECTS_INFO,
  isSingleKeySubject,
  verifyAdminPanelPassword,
  getAllLocalManagedLicenses,
  createLocalLicensePair,
  upsertLocalAdminLicense,
  deleteLocalAdminLicense,
  setLocalPairArchived,
  formatBasementPreview,
  subscribeLicenseChanges,
} from '../logic/license';
import {
  subscribeAdminCloudLicenses,
  createLicensePairCloud,
  seedBuiltInLicensesCloud,
  setLicensesActiveCloud,
  setLicensesArchivedCloud,
  updateLicenseOwnerCloud,
  updateLicenseParamsCloud,
  deleteLicensesCloud,
  getCentralCloudflareConfig,
  isCloudflareAdminSignedIn,
  loginCentralCloudflareAdmin,
  logoutCentralCloudflareAdmin,
  subscribeCloudflareAdminSession,
} from '../logic/firebaseLicense';
import {
  ALL_CALCULATION_KEYS,
  APP_DEFINITIONS,
  APP_LIST,
  AppId,
  CALCULATION_DEFINITIONS,
  CURRENT_APP_ID,
  CalculationKey,
  ChangeRequestRecord,
  ChangeRequestStatus,
  EnabledCalculationsMap,
  HISTORY_ACTION_LABELS,
  LicenseChangeHistoryDiffItem,
  LicenseChangeHistoryEntry,
  LicensePresetId,
  MAX_MASTER_KEYS_PER_APP,
  applyRequestedChangesToTguInput,
  createUnifiedLicenseCloud,
  createUnifiedLicenseLocal,
  deleteChangeHistoryEntryCloud,
  deleteChangeRequestCloud,
  deleteLocalChangeHistoryEntry,
  deleteLocalChangeRequest,
  diffEnabledCalculations,
  diffTguInputs,
  doesRequestMatchLicenseRecords,
  exportLicensesRegistryToExcel,
  formatCalculationsSummary,
  getAppsCoveredByLicense,
  getLocalChangeHistory,
  getLocalChangeRequests,
  getPresetCalculations,
  getSafeLicenseTelegramUrl,
  getSafeTelHref,
  hasAnyAccessForApp,
  isMasterForApp,
  normalizeEnabledCalculations,
  normalizeMasterApps,
  recordLicenseChangeHistory,
  setLocalMasterKeysForApp,
  setMasterKeysForAppCloud,
  subscribeAdminChangeHistoryCloud,
  subscribeAdminChangeRequestsCloud,
  subscribeLocalChangeHistoryChanges,
  subscribeLocalChangeRequestChanges,
  toggleLocalMasterKeyForApp,
  toggleMasterKeyForAppCloud,
  updateChangeRequestStatusCloud,
  updateLicenseCalculationsCloud,
  updateLicensePermissionsAndContactsCloud,
  updateLocalChangeRequestStatus,
  validateLicenseContacts,
} from '../licensing';
import {
  DecodedCipher,
  CalculationOverrides,
  BasementPlanOverride,
  BasementNetworkConfig,
  BasementActiveWalls,
  BasementCornerHeights,
  Zone1WallHeightMode,
  PDF_REFERENCE_CIPHER,
  parseTaskCipher,
  formatCipherString,
} from '../logic/decodeCipher';
import {
  TguCourseworkInput,
  DEFAULT_TGU_SARATOV_MOSCOW_INPUT,
} from '../logic/tguCalculations';
import { TGU_FUEL_VARIANTS } from '../data/tguFuels';
import { TGU_BOILERS_CATALOG } from '../data/tguBoilers';
import { calculateCoursework } from '../logic/calculations';
import { BUILDING_TYPES, BuildingTypeId } from '../data/buildingTypes';
import { CITIES_DATA } from '../data/climate';
import {
  WALL_CONSTRUCTIONS,
  ROOF_CONSTRUCTIONS,
  BASEMENT_CONSTRUCTIONS,
} from '../data/constructions';
import { INSULATION_VARIANTS } from '../data/insulation';
import { WINDOW_VARIANTS } from '../data/windows';
import { BASEMENT_VB_PLACEMENTS } from '../data/vaporBarriers';
import { NumericInput } from './NumericInput';
import { VaporBarrierEditor } from './VaporBarrierEditor';
import { CalculationOverridesEditor } from './CalculationOverridesEditor';
import { BASEMENT_OVERRIDE_KEYS } from './BasementCalculator';
import { AdminCreatorContactCard } from './AdminCreatorContactCard';
import { AdminNotificationSettingsCard } from './AdminNotificationSettingsCard';
import { AdminChangeRequestsPanel } from './AdminChangeRequestsPanel';
import { AdminChangeHistoryPanel } from './AdminChangeHistoryPanel';
import { AdminPermissionsModal } from './AdminPermissionsModal';
import { useEffect, useState } from 'react';

const ADMIN_SESSION_KEY = 'teplofiz_admin_unlocked_v1';

const CREATE_PRESETS: Array<{ id: Exclude<LicensePresetId, 'custom'>; label: string }> = [
  { id: 'thermophysics', label: 'Теплофизика' },
  { id: 'ecology', label: 'Экология' },
  { id: 'tgu', label: 'ТГУ' },
  { id: 'all', label: 'Всё сразу' },
];

export interface AdminWorkspaceEditRequest {
  ownerName: string;
  pairId: string;
  mode: 'cloud' | 'local';
  cipherRecord?: ManagedLicenseRecord;
  basementRecord?: ManagedLicenseRecord;
  initialTab?: string;
}

interface AdminLicensesTabProps {
  onBack: () => void;
  onNotify?: (msg: string) => void;
  /** При изменении локальной лицензии, активной в текущем браузере, синхронизирует App.tsx */
  onLocalActiveLicenseUpdated?: (record: ManagedLicenseRecord) => void;
  /** Загрузка расчёта пользователя в основной интерфейс калькулятора для свободной правки и сохранения обратно */
  onLoadIntoWorkspace?: (req: AdminWorkspaceEditRequest) => void;
  /** Идентификатор пары, расчёт которой сейчас загружен в основной калькулятор */
  activeWorkspaceEditPairId?: string | null;
}

interface LicensePairGroup {
  pairId: string;
  isUnified: boolean;
  subject: LicenseSubject;
  ownerName: string;
  telegram: string;
  phone: string;
  notes: string;
  isBuiltIn: boolean;
  isMaster: boolean;
  masterApps: AppId[];
  enabledCalculations: EnabledCalculationsMap;
  archived: boolean;
  createdAt: string | null;
  cipher?: ManagedLicenseRecord;
  basement?: ManagedLicenseRecord;
}

function getAppBadgeClasses(appId: AppId): string {
  switch (appId) {
    case 'tgu':
      return 'bg-orange-500/15 text-orange-300 border-orange-500/40';
    case 'ecology':
      return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40';
    default:
      return 'bg-sky-500/15 text-sky-300 border-sky-500/40';
  }
}

function getSubjectBadgeClasses(subject: LicenseSubject): string {
  switch (subject) {
    case 'tgu':
      return 'bg-orange-500/15 text-orange-300 border-orange-500/40';
    case 'ecology':
      return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40';
    default:
      return 'bg-sky-500/15 text-sky-300 border-sky-500/40';
  }
}

function mergeBasementIntoOverrides(
  base: CalculationOverrides | undefined,
  bOv: Partial<CalculationOverrides>
): CalculationOverrides | undefined {
  const next: CalculationOverrides = { ...(base || {}) };
  for (const key of BASEMENT_OVERRIDE_KEYS) {
    if (bOv[key] === undefined) {
      delete next[key];
    } else {
      (next as Record<string, unknown>)[key] = bOv[key];
    }
  }
  return Object.keys(next).length > 0 ? next : undefined;
}

function maskKey(code: string): string {
  if (code.length <= 10) return '••••-••••';
  return `${code.slice(0, 5)}••••••••${code.slice(-4)}`;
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

function isTguSnapshot(val: unknown): val is TguCourseworkInput {
  return Boolean(
    val &&
      typeof val === 'object' &&
      'fuelCode' in val &&
      'boilerId' in val &&
      typeof (val as TguCourseworkInput).fuelCode === 'string' &&
      typeof (val as TguCourseworkInput).boilerId === 'string'
  );
}

function formatTguVariantPreview(inp: TguCourseworkInput): string {
  const boilerName =
    TGU_BOILERS_CATALOG.find((b) => b.id === inp.boilerId)?.name || inp.boilerId;
  return `Шифр ${inp.fuelCode} · ${boilerName} (β=${inp.loadRatio}, ϑух=${inp.exitGasTempC}°C)`;
}

function resolveRecordAppId(rec: ManagedLicenseRecord): AppId {
  const calcs = normalizeEnabledCalculations(rec.enabledCalculations, {
    subject: rec.subject,
    scope: rec.scope,
    keyCode: rec.keyCode,
    pairId: rec.pairId,
  });
  if (rec.subject === 'tgu' || (calcs.tgu_1 && !calcs.thermophysics_1 && !calcs.ecology_1)) {
    return 'tgu';
  }
  if (
    rec.subject === 'ecology' ||
    ((calcs.ecology_1 || calcs.ecology_2) && !calcs.thermophysics_1 && !calcs.tgu_1)
  ) {
    return 'ecology';
  }
  return 'thermophysics';
}

function diffThermophysicsCipher(
  prev: DecodedCipher,
  next: DecodedCipher
): LicenseChangeHistoryDiffItem[] {
  const diffs: LicenseChangeHistoryDiffItem[] = [];
  if (prev.rawCipher !== next.rawCipher) {
    diffs.push({
      fieldLabel: 'Шифр задания',
      oldValue: prev.rawCipher || '—',
      newValue: next.rawCipher || '—',
    });
  }
  if (prev.cityCode !== next.cityCode) {
    diffs.push({ fieldLabel: 'Город', oldValue: prev.cityCode, newValue: next.cityCode });
  }
  if (prev.floorsCount !== next.floorsCount) {
    diffs.push({
      fieldLabel: 'Этажность',
      oldValue: String(prev.floorsCount),
      newValue: String(next.floorsCount),
    });
  }
  if (prev.wallCode !== next.wallCode) {
    diffs.push({ fieldLabel: 'Стена', oldValue: prev.wallCode, newValue: next.wallCode });
  }
  if (prev.roofCode !== next.roofCode) {
    diffs.push({ fieldLabel: 'Покрытие', oldValue: prev.roofCode, newValue: next.roofCode });
  }
  if (prev.basementCode !== next.basementCode) {
    diffs.push({ fieldLabel: 'ПТП', oldValue: prev.basementCode, newValue: next.basementCode });
  }
  if (prev.insulationCode !== next.insulationCode) {
    diffs.push({
      fieldLabel: 'Утеплитель',
      oldValue: prev.insulationCode,
      newValue: next.insulationCode,
    });
  }
  if (prev.windowCode !== next.windowCode) {
    diffs.push({ fieldLabel: 'Окно', oldValue: prev.windowCode, newValue: next.windowCode });
  }
  return diffs.slice(0, 15);
}

function formatFirestoreErrorForUi(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw) as {
      error?: string;
      operationType?: string;
      path?: string | null;
      authInfo?: { email?: string | null; emailVerified?: boolean | null };
    };
    if (parsed && typeof parsed.error === 'string') {
      const lower = parsed.error.toLowerCase();
      if (lower.includes('permission') || lower.includes('insufficient')) {
        const emailNote = parsed.authInfo?.email
          ? ` (аккаунт: ${parsed.authInfo.email})`
          : '';
        return `Недостаточно прав Firestore при операции «${parsed.operationType || 'write'}»${emailNote}. Проверьте, что вход выполнен под ${ADMIN_EMAILS.join(' или ')} и правила базы разрешают это действие.`;
      }
      if (lower.includes('offline') || lower.includes('unavailable')) {
        return 'Нет соединения с базой Firebase Firestore. Проверьте интернет и повторите.';
      }
      return `${fallback}: ${parsed.error}`;
    }
  } catch {
    // not JSON
  }
  const lowerRaw = raw.toLowerCase();
  if (lowerRaw.includes('permission') || lowerRaw.includes('insufficient')) {
    return `Недостаточно прав Firestore. Проверьте вход под аккаунтом администратора ${ADMIN_EMAILS.join(' или ')}.`;
  }
  return raw;
}

export const AdminLicensesTab: React.FC<AdminLicensesTabProps> = ({
  onBack,
  onNotify,
  onLocalActiveLicenseUpdated,
  onLoadIntoWorkspace,
  activeWorkspaceEditPairId,
}) => {
  const [isUnlocked, setIsUnlocked] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(ADMIN_SESSION_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  // Вкладки панели: Реестр лицензий | Заявки на изменение | История изменений
  const [adminSection, setAdminSection] = useState<'registry' | 'requests' | 'history'>('registry');

  // Firebase Auth state
  const [fbUser, setFbUser] = useState<User | null>(() => auth?.currentUser ?? null);
  const [isAuthBusy, setIsAuthBusy] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [cloudErrorKind, setCloudErrorKind] = useState<GoogleAuthErrorKind | null>(null);

  // Licenses data
  const [cloudLicenses, setCloudLicenses] = useState<ManagedLicenseRecord[]>([]);
  const [localLicenses, setLocalLicenses] = useState<ManagedLicenseRecord[]>(() =>
    getAllLocalManagedLicenses()
  );
  const [isLoadingCloud, setIsLoadingCloud] = useState(false);

  // Change requests & history data
  const [cloudChangeRequests, setCloudChangeRequests] = useState<ChangeRequestRecord[]>([]);
  const [localChangeRequests, setLocalChangeRequests] = useState<ChangeRequestRecord[]>(() =>
    getLocalChangeRequests()
  );
  const [cloudHistory, setCloudHistory] = useState<LicenseChangeHistoryEntry[]>([]);
  const [localHistory, setLocalHistory] = useState<LicenseChangeHistoryEntry[]>(() =>
    getLocalChangeHistory()
  );
  const [expandedHistoryPairIds, setExpandedHistoryPairIds] = useState<Record<string, boolean>>({});

  // Create key form (Единый ключ по умолчанию + опция старого формата)
  const [createMode, setCreateMode] = useState<'unified' | 'legacy'>('unified');
  const [newPairSubject, setNewPairSubject] = useState<LicenseSubject>(CURRENT_APP_SUBJECT);
  const [newOwnerName, setNewOwnerName] = useState('');
  const [newOwnerTelegram, setNewOwnerTelegram] = useState('');
  const [newOwnerPhone, setNewOwnerPhone] = useState('');
  const [newOwnerNotes, setNewOwnerNotes] = useState('');
  const [newEnabledCalculations, setNewEnabledCalculations] = useState<EnabledCalculationsMap>(() =>
    getPresetCalculations(CURRENT_APP_ID)
  );
  const [isCreating, setIsCreating] = useState(false);
  const [lastCreatedPair, setLastCreatedPair] = useState<{
    isUnified: boolean;
    ownerName: string;
    telegram?: string;
    phone?: string;
    subject: LicenseSubject;
    cipherCode: string;
    basementCode?: string;
    enabledCalculations?: EnabledCalculationsMap;
    mode: 'cloud' | 'local';
  } | null>(null);

  // Search / filter / UI state
  const [searchQuery, setSearchQuery] = useState('');
  const [archiveView, setArchiveView] = useState<'main' | 'archive'>('main');
  const [appFilter, setAppFilter] = useState<'all' | AppId>('all');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'active' | 'disabled' | 'locked' | 'with_requests'
  >('all');
  const [revealedKeys, setRevealedKeys] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmDeletePairId, setConfirmDeletePairId] = useState<string | null>(null);
  const [busyHash, setBusyHash] = useState<string | null>(null);
  const [isUpdatingMaster, setIsUpdatingMaster] = useState(false);
  const [isSeeding, setIsSeeding] = useState(false);
  const [isExportingExcel, setIsExportingExcel] = useState(false);

  // Inline rename owner & contacts
  const [renamingPairId, setRenamingPairId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [renameNotes, setRenameNotes] = useState('');
  const [renameTelegram, setRenameTelegram] = useState('');
  const [renamePhone, setRenamePhone] = useState('');

  // Permissions & contacts modal
  const [permissionsRecord, setPermissionsRecord] = useState<ManagedLicenseRecord | null>(null);

  // Parameter Editor modal state (Теплофизика / Подвал / ТГУ)
  const [editingRecord, setEditingRecord] = useState<ManagedLicenseRecord | null>(null);
  const [editingCipher, setEditingCipher] = useState<DecodedCipher>(PDF_REFERENCE_CIPHER);
  const [editingBasementOv, setEditingBasementOv] = useState<Partial<CalculationOverrides>>({});
  const [editingIsTgu, setEditingIsTgu] = useState<boolean>(false);
  const [editingTguInput, setEditingTguInput] = useState<TguCourseworkInput>(
    DEFAULT_TGU_SARATOV_MOSCOW_INPUT
  );
  const [editingFromRequestId, setEditingFromRequestId] = useState<string | null>(null);
  const [editingLocked, setEditingLocked] = useState<boolean>(true);
  const [editingCitySearch, setEditingCitySearch] = useState('');
  const [isSavingParams, setIsSavingParams] = useState(false);
  const [isFullOverridesOpen, setIsFullOverridesOpen] = useState(false);

  // CENTRAL_CF_ADMIN_STATE_V2
  const [cfAdminSignedIn, setCfAdminSignedIn] = useState<boolean>(() => isCloudflareAdminSignedIn());
  const [cfAdminPwInput, setCfAdminPwInput] = useState('');
  const [cfAdminAuthBusy, setCfAdminAuthBusy] = useState(false);
  const [cfAdminAuthErr, setCfAdminAuthErr] = useState<string | null>(null);
  useEffect(() => {
    return subscribeCloudflareAdminSession((signed) => {
      setCfAdminSignedIn(signed);
      if (signed) setCfAdminAuthErr(null);
    });
  }, []);
  // END_CENTRAL_CF_ADMIN_STATE_V2
  // CENTRAL_CF_ADMIN_BAR_V2
  const renderCentralCfAdminBar = () => {
    const _cfg = getCentralCloudflareConfig();
    if (!_cfg.workerUrl) return null;
    if (cfAdminSignedIn) {
      return (
        <div className="bg-emerald-950/40 border border-emerald-500/40 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="text-emerald-200">
            <span className="font-semibold text-white">ЕЦУЛ (Cloudflare D1) подключён:</span>{' '}
            лицензии и заявки автоматически синхронизируются с Единым Центром.
          </div>
          <button
            type="button"
            onClick={() => logoutCentralCloudflareAdmin()}
            className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-medium cursor-pointer"
          >
            Выйти из ЕЦУЛ
          </button>
        </div>
      );
    }
    return (
      <div className="bg-amber-950/40 border border-amber-500/40 rounded-xl p-3 space-y-2 text-xs">
        <div className="font-semibold text-amber-200">
          Подключение админки к Единому Центру (Cloudflare Workers + D1)
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="password"
            value={cfAdminPwInput}
            onChange={(e) => setCfAdminPwInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && cfAdminPwInput.trim() && !cfAdminAuthBusy) {
                e.preventDefault();
                setCfAdminAuthBusy(true);
                setCfAdminAuthErr(null);
                void loginCentralCloudflareAdmin(cfAdminPwInput)
                  .then((res) => {
                    if (res.success) {
                      setCfAdminPwInput('');
                    } else {
                      setCfAdminAuthErr(res.message || 'Неверный пароль ЕЦУЛ.');
                    }
                  })
                  .finally(() => setCfAdminAuthBusy(false));
              }
            }}
            placeholder="Пароль администратора Worker ЕЦУЛ..."
            className="flex-1 min-w-[200px] bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
          />
          <button
            type="button"
            disabled={cfAdminAuthBusy || !cfAdminPwInput.trim()}
            onClick={() => {
              setCfAdminAuthBusy(true);
              setCfAdminAuthErr(null);
              void loginCentralCloudflareAdmin(cfAdminPwInput)
                .then((res) => {
                  if (res.success) {
                    setCfAdminPwInput('');
                  } else {
                    setCfAdminAuthErr(res.message || 'Неверный пароль ЕЦУЛ.');
                  }
                })
                .finally(() => setCfAdminAuthBusy(false));
            }}
            className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold cursor-pointer disabled:opacity-50"
          >
            {cfAdminAuthBusy ? 'Вход...' : 'Подключиться к ЕЦУЛ'}
          </button>
        </div>
        {cfAdminAuthErr && <div className="text-rose-300 text-[11px]">{cfAdminAuthErr}</div>}
      </div>
    );
  };
  // END_CENTRAL_CF_ADMIN_BAR_V2
  const isCloudAdmin = Boolean(cfAdminSignedIn || isSignedInAdmin(fbUser));
  const activeMode: 'cloud' | 'local' = isCloudAdmin ? 'cloud' : 'local';
  const records = isCloudAdmin ? cloudLicenses : localLicenses;
  const changeRequests = isCloudAdmin ? cloudChangeRequests : localChangeRequests;
  const changeHistory = isCloudAdmin ? cloudHistory : localHistory;

  const newRequestsCount = useMemo(
    () => changeRequests.filter((r) => r.status === 'new').length,
    [changeRequests]
  );

  const notify = (msg: string) => {
    if (onNotify) onNotify(msg);
  };

  useEffect(() => {
    if (!auth) return;
    const unsub = onAuthStateChanged(auth, (u) => {
      setFbUser(u);
      setCloudError(null);
      setCloudErrorKind(null);
    });
    return unsub;
  }, []);

  // Локальный реестр обновляется при любых событиях лицензирования
  useEffect(() => {
    const refresh = () => setLocalLicenses(getAllLocalManagedLicenses());
    refresh();
    return subscribeLicenseChanges(refresh);
  }, []);

  // Локальные заявки на изменение обновляются при событиях
  useEffect(() => {
    const refreshReq = () => setLocalChangeRequests(getLocalChangeRequests());
    refreshReq();
    return subscribeLocalChangeRequestChanges(refreshReq);
  }, []);

  // Локальный журнал истории изменений
  useEffect(() => {
    const refreshHist = () => setLocalHistory(getLocalChangeHistory());
    refreshHist();
    return subscribeLocalChangeHistoryChanges(refreshHist);
  }, []);

  // Облачная подписка при входе администратора через Google
  useEffect(() => {
    if (!isUnlocked || !isCloudAdmin) {
      setCloudLicenses([]);
      setIsLoadingCloud(false);
      return;
    }
    setIsLoadingCloud(true);
    setCloudError(null);
    const unsub = subscribeAdminCloudLicenses(
      (recs) => {
        setCloudLicenses(recs);
        setIsLoadingCloud(false);
      },
      (err) => {
        setIsLoadingCloud(false);
        setCloudError(formatFirestoreErrorForUi(err, 'Ошибка чтения Firestore'));
      }
    );
    return unsub;
  }, [isUnlocked, isCloudAdmin, cfAdminSignedIn]);

  // Облачная подписка на заявки пользователей
  useEffect(() => {
    if (!isUnlocked || !isCloudAdmin) {
      setCloudChangeRequests([]);
      return;
    }
    const unsub = subscribeAdminChangeRequestsCloud(
      (reqs) => {
        setCloudChangeRequests(reqs);
      },
      (err) => {
        setCloudError(formatFirestoreErrorForUi(err, 'Ошибка загрузки заявок из Firestore'));
      }
    );
    return unsub;
  }, [isUnlocked, isCloudAdmin, cfAdminSignedIn]);

  // Облачная подписка на журнал истории изменений
  useEffect(() => {
    if (!isUnlocked || !isCloudAdmin) {
      setCloudHistory([]);
      return;
    }
    const unsub = subscribeAdminChangeHistoryCloud(
      (entries) => {
        setCloudHistory(entries);
      },
      (err) => {
        setCloudError(formatFirestoreErrorForUi(err, 'Ошибка загрузки истории изменений из Firestore'));
      }
    );
    return unsub;
  }, [isUnlocked, isCloudAdmin, cfAdminSignedIn]);

  const handleUnlockSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (verifyAdminPanelPassword(passwordInput)) {
    // CENTRAL_CF_ADMIN_TAB_LOGIN_V1: параллельный вход в ЕЦУЛ Cloudflare D1 по паролю
    void loginCentralCloudflareAdmin(passwordInput).then((res) => {
      if (!res.success && res.message) setCfAdminAuthErr(res.message);
    }).catch(() => {});
    // END_CENTRAL_CF_ADMIN_TAB_LOGIN_V1
      setIsUnlocked(true);
      setPasswordError(null);
      setPasswordInput('');
      try {
        sessionStorage.setItem(ADMIN_SESSION_KEY, 'true');
      } catch {
        // ignore
      }
    } else {
      setPasswordError('Неверный пароль администратора. Проверьте регистр символов.');
    }
  };

  const handleLockPanel = () => {
    setIsUnlocked(false);
    setEditingRecord(null);
    setPermissionsRecord(null);
    try {
      sessionStorage.removeItem(ADMIN_SESSION_KEY);
    } catch {
      // ignore
    }
  };

  const handleGoogleSignIn = async () => {
    setIsAuthBusy(true);
    setCloudError(null);
    setCloudErrorKind(null);
    try {
      const user = await signInAdminWithGoogle();
      if ((!cfAdminSignedIn && !isSignedInAdmin(user))) {
        setCloudErrorKind('other');
        setCloudError(
          `Вы вошли как ${user.email || 'неизвестный аккаунт'}. Облачное управление доступно только для ${ADMIN_EMAILS.join(' или ')}.`
        );
      } else {
        notify(`Облако Firebase подключено (${user.email})`);
      }
    } catch (err) {
      const details = getGoogleAuthErrorDetails(err);
      setCloudErrorKind(details.kind);
      setCloudError(details.message);
    } finally {
      setIsAuthBusy(false);
    }
  };

  const handleGoogleSignOut = async () => {
    setIsAuthBusy(true);
    try {
      await signOutAdmin();
      notify('Выход из Google выполнен (переключено в локальный режим).');
    } finally {
      setIsAuthBusy(false);
    }
  };

  const handleSeedBuiltIn = async () => {
    if (!isCloudAdmin) return;
    setIsSeeding(true);
    setCloudError(null);
    try {
      const added = await seedBuiltInLicensesCloud();
      notify(
        added > 0
          ? `Импортировано встроенных ключей в Firebase: ${added}`
          : 'Все 10 встроенных ключей уже находятся в Firebase.'
      );
    } catch (err) {
      setCloudError(formatFirestoreErrorForUi(err, 'Ошибка импорта ключей в Firebase'));
    } finally {
      setIsSeeding(false);
    }
  };

  const handleExportExcel = async () => {
    if (records.length === 0) {
      notify('В реестре пока нет лицензий для выгрузки.');
      return;
    }
    setIsExportingExcel(true);
    try {
      await exportLicensesRegistryToExcel(records);
      notify(`Реестр лицензий выгружен в Excel (${records.length} шт.).`);
    } catch (err) {
      setCloudError(formatFirestoreErrorForUi(err, 'Ошибка экспорта реестра в Excel'));
    } finally {
      setIsExportingExcel(false);
    }
  };

  const copyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      notify('Не удалось скопировать в буфер обмена — скопируйте вручную.');
    }
  };

  const handleCreateLicense = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newOwnerName.trim();
    if (!cleanName) return;

    if (createMode === 'unified') {
      const selectedCount = ALL_CALCULATION_KEYS.filter((k) => newEnabledCalculations[k]).length;
      if (selectedCount === 0) {
        setCloudError('Выберите хотя бы один расчёт из списка для единого ключа.');
        return;
      }
      const contactsCheck = validateLicenseContacts({
        telegram: newOwnerTelegram,
        phone: newOwnerPhone,
      });
      if (!contactsCheck.ok) {
        setCloudError(contactsCheck.error || 'Проверьте формат Telegram или телефона.');
        return;
      }

      setIsCreating(true);
      setCloudError(null);
      try {
        if (isCloudAdmin) {
          const res = await createUnifiedLicenseCloud({
            ownerName: cleanName,
            telegram: contactsCheck.telegram,
            phone: contactsCheck.phone,
            notes: newOwnerNotes,
            enabledCalculations: newEnabledCalculations,
          });
          setLastCreatedPair({
            isUnified: true,
            ownerName: cleanName,
            telegram: contactsCheck.telegram,
            phone: contactsCheck.phone,
            subject: res.subject,
            cipherCode: res.keyCode,
            enabledCalculations: res.enabledCalculations,
            mode: 'cloud',
          });
          notify(`Создан единый облачный ключ для «${cleanName}»!`);
        } else {
          const res = await createUnifiedLicenseLocal({
            ownerName: cleanName,
            telegram: contactsCheck.telegram,
            phone: contactsCheck.phone,
            notes: newOwnerNotes,
            enabledCalculations: newEnabledCalculations,
          });
          setLastCreatedPair({
            isUnified: true,
            ownerName: cleanName,
            telegram: res.telegram,
            phone: res.phone,
            subject: res.subject,
            cipherCode: res.keyCode,
            enabledCalculations: res.enabledCalculations,
            mode: 'local',
          });
          setLocalLicenses(getAllLocalManagedLicenses());
          notify(`Создан единый локальный ключ для «${cleanName}».`);
        }
        setNewOwnerName('');
        setNewOwnerTelegram('');
        setNewOwnerPhone('');
        setNewOwnerNotes('');
      } catch (err) {
        setCloudError(formatFirestoreErrorForUi(err, 'Ошибка создания единого ключа'));
      } finally {
        setIsCreating(false);
      }
      return;
    }

    // Legacy pair creation
    setIsCreating(true);
    setCloudError(null);
    const subjLabel = SUBJECTS_INFO[newPairSubject].label;
    const isSingle = isSingleKeySubject(newPairSubject);
    try {
      if (isCloudAdmin) {
        const res = await createLicensePairCloud(cleanName, newOwnerNotes, newPairSubject);
        setLastCreatedPair({
          isUnified: false,
          ownerName: cleanName,
          subject: newPairSubject,
          cipherCode: res.cipherCode,
          basementCode: res.basementCode,
          mode: 'cloud',
        });
        notify(
          isSingle
            ? `Создан 1 облачный ключ (${subjLabel}) для «${cleanName}»!`
            : `Созданы 2 облачные лицензии (${subjLabel}) для «${cleanName}»!`
        );
      } else {
        const res = await createLocalLicensePair(cleanName, newOwnerNotes, newPairSubject);
        setLastCreatedPair({
          isUnified: false,
          ownerName: cleanName,
          subject: newPairSubject,
          cipherCode: res.cipher.keyCode,
          basementCode: res.basement?.keyCode,
          mode: 'local',
        });
        setLocalLicenses(getAllLocalManagedLicenses());
        notify(
          isSingle
            ? `Создан 1 локальный ключ (${subjLabel}) для «${cleanName}».`
            : `Созданы 2 локальные лицензии (${subjLabel}) для «${cleanName}».`
        );
      }
      setNewOwnerName('');
      setNewOwnerNotes('');
    } catch (err) {
      setCloudError(formatFirestoreErrorForUi(err, 'Ошибка создания лицензий'));
    } finally {
      setIsCreating(false);
    }
  };

  const writeHistorySafe = async (
    entryInput: Parameters<typeof recordLicenseChangeHistory>[0]
  ) => {
    try {
      await recordLicenseChangeHistory(entryInput);
    } catch (err) {
      setCloudError(formatFirestoreErrorForUi(err, 'Ошибка сохранения записи в историю изменений'));
    }
  };

  const handleToggleActive = async (targets: ManagedLicenseRecord[], nextActive: boolean) => {
    if (targets.length === 0) return;
    const tag = targets.map((t) => t.keyHash).join(',');
    setBusyHash(tag);
    setCloudError(null);
    try {
      if (isCloudAdmin) {
        await setLicensesActiveCloud(
          targets.map((t) => t.keyHash),
          nextActive
        );
      } else {
        for (const rec of targets) {
          const updated: ManagedLicenseRecord = {
            ...rec,
            active: nextActive,
            adminRevision: rec.adminRevision + 1,
          };
          upsertLocalAdminLicense(updated);
          onLocalActiveLicenseUpdated?.(updated);
        }
        setLocalLicenses(getAllLocalManagedLicenses());
      }
      for (const rec of targets) {
        void writeHistorySafe({
          keyHash: rec.keyHash,
          keyPreview: maskKey(rec.keyCode),
          ownerName: rec.ownerName,
          appId: resolveRecordAppId(rec),
          actionType: 'status_changed',
          changes: [
            {
              fieldLabel: 'Статус ключа',
              oldValue: rec.active ? 'Активна' : 'Отключена',
              newValue: nextActive ? 'Активна' : 'Отключена',
            },
          ],
        });
      }
      notify(
        targets.length > 1
          ? nextActive
            ? 'Обе лицензии включены.'
            : 'Обе лицензии отключены.'
          : nextActive
          ? 'Лицензия включена.'
          : 'Лицензия отключена.'
      );
    } catch (err) {
      setCloudError(formatFirestoreErrorForUi(err, 'Ошибка смены статуса лицензии'));
    } finally {
      setBusyHash(null);
    }
  };

  const handleToggleCalculationFlag = async (
    rec: ManagedLicenseRecord,
    calcKey: CalculationKey
  ) => {
    const current = normalizeEnabledCalculations(rec.enabledCalculations, {
      subject: rec.subject,
      scope: rec.scope,
      keyCode: rec.keyCode,
      pairId: rec.pairId,
    });
    const next: EnabledCalculationsMap = {
      ...current,
      [calcKey]: !current[calcKey],
    };
    setBusyHash(rec.keyHash);
    setCloudError(null);
    try {
      if (isCloudAdmin) {
        await updateLicenseCalculationsCloud(rec.keyHash, next);
      } else {
        const updated: ManagedLicenseRecord = {
          ...rec,
          enabledCalculations: next,
          adminRevision: rec.adminRevision + 1,
        };
        upsertLocalAdminLicense(updated);
        onLocalActiveLicenseUpdated?.(updated);
        setLocalLicenses(getAllLocalManagedLicenses());
      }
      void writeHistorySafe({
        keyHash: rec.keyHash,
        keyPreview: maskKey(rec.keyCode),
        ownerName: rec.ownerName,
        appId: CALCULATION_DEFINITIONS[calcKey].appId,
        actionType: 'permissions_updated',
        changes: [
          {
            fieldLabel: `Доступ: ${CALCULATION_DEFINITIONS[calcKey].shortLabel}`,
            oldValue: current[calcKey] ? 'Вкл.' : 'Откл.',
            newValue: next[calcKey] ? 'Вкл.' : 'Откл.',
          },
        ],
      });
      notify(
        `${CALCULATION_DEFINITIONS[calcKey].shortLabel}: ${
          next[calcKey] ? 'включён' : 'отключён'
        } для «${rec.ownerName}».`
      );
    } catch (err) {
      setCloudError(formatFirestoreErrorForUi(err, 'Ошибка обновления прав на расчёт'));
    } finally {
      setBusyHash(null);
    }
  };

  const handleSavePermissionsAndContacts = async (
    rec: ManagedLicenseRecord,
    patch: {
      ownerName: string;
      telegram: string;
      phone: string;
      notes: string;
      enabledCalculations: EnabledCalculationsMap;
    }
  ) => {
    setCloudError(null);
    const prevCalcs = normalizeEnabledCalculations(rec.enabledCalculations, {
      subject: rec.subject,
      scope: rec.scope,
      keyCode: rec.keyCode,
      pairId: rec.pairId,
    });
    const diffs: LicenseChangeHistoryDiffItem[] = diffEnabledCalculations(
      prevCalcs,
      patch.enabledCalculations
    );
    if (rec.ownerName !== patch.ownerName) {
      diffs.push({
        fieldLabel: 'Владелец',
        oldValue: rec.ownerName || '—',
        newValue: patch.ownerName || '—',
      });
    }
    if ((rec.telegram || '') !== (patch.telegram || '')) {
      diffs.push({
        fieldLabel: 'Telegram',
        oldValue: rec.telegram || '—',
        newValue: patch.telegram || '—',
      });
    }
    if ((rec.phone || '') !== (patch.phone || '')) {
      diffs.push({
        fieldLabel: 'Телефон',
        oldValue: rec.phone || '—',
        newValue: patch.phone || '—',
      });
    }
    if ((rec.notes || '') !== (patch.notes || '')) {
      diffs.push({
        fieldLabel: 'Заметка',
        oldValue: rec.notes || '—',
        newValue: patch.notes || '—',
      });
    }

    if (isCloudAdmin) {
      await updateLicensePermissionsAndContactsCloud(rec.keyHash, patch);
    } else {
      const updated: ManagedLicenseRecord = {
        ...rec,
        ownerName: patch.ownerName,
        telegram: patch.telegram,
        phone: patch.phone,
        notes: patch.notes,
        enabledCalculations: patch.enabledCalculations,
        adminRevision: rec.adminRevision + 1,
      };
      upsertLocalAdminLicense(updated);
      onLocalActiveLicenseUpdated?.(updated);
      setLocalLicenses(getAllLocalManagedLicenses());
    }
    if (diffs.length > 0) {
      void writeHistorySafe({
        keyHash: rec.keyHash,
        keyPreview: maskKey(rec.keyCode),
        ownerName: patch.ownerName,
        appId: resolveRecordAppId(rec),
        actionType: 'permissions_updated',
        changes: diffs,
      });
    }
    notify(`Права и контакты для «${patch.ownerName}» сохранены.`);
  };

  const handleUnlockCipherForRecord = async (rec: ManagedLicenseRecord) => {
    setBusyHash(rec.keyHash);
    setCloudError(null);
    const prevPreview =
      rec.rawCipherPreview ||
      (isTguSnapshot(rec.cipherSnapshot)
        ? formatTguVariantPreview(rec.cipherSnapshot)
        : rec.scope === 'cipher'
        ? rec.cipherSnapshot?.rawCipher || 'Зафиксированный вариант'
        : formatBasementPreview(rec.basementOverrides)) ||
      'Зафиксировано';
    try {
      if (isCloudAdmin) {
        await updateLicenseParamsCloud(rec.keyHash, rec.scope, {
          locked: false,
          rawCipherPreview: '',
          cipherSnapshot: rec.scope === 'cipher' ? null : undefined,
          basementOverrides: rec.scope === 'basement' ? null : undefined,
        });
      } else {
        const updated: ManagedLicenseRecord = {
          ...rec,
          locked: false,
          lockedAt: null,
          rawCipherPreview: '',
          cipherSnapshot: rec.scope === 'cipher' ? null : rec.cipherSnapshot,
          basementOverrides: rec.scope === 'basement' ? null : rec.basementOverrides,
          adminRevision: rec.adminRevision + 1,
        };
        upsertLocalAdminLicense(updated);
        onLocalActiveLicenseUpdated?.(updated);
        setLocalLicenses(getAllLocalManagedLicenses());
      }
      void writeHistorySafe({
        keyHash: rec.keyHash,
        keyPreview: maskKey(rec.keyCode),
        ownerName: rec.ownerName,
        appId: resolveRecordAppId(rec),
        actionType: 'unlocked',
        changes: [
          {
            fieldLabel: 'Фиксация варианта',
            oldValue: prevPreview,
            newValue: 'Снята (можно выбрать новый)',
          },
        ],
      });
      notify(
        rec.scope === 'cipher'
          ? `Фиксация шифра/варианта для «${rec.ownerName}» снята.`
          : `Фиксация подвала для «${rec.ownerName}» снята.`
      );
    } catch (err) {
      setCloudError(formatFirestoreErrorForUi(err, 'Ошибка снятия фиксации'));
    } finally {
      setBusyHash(null);
    }
  };

  const handleDeletePair = async (group: LicensePairGroup) => {
    const items = [group.cipher, group.basement].filter(Boolean) as ManagedLicenseRecord[];
    if (items.length === 0) return;
    setBusyHash(group.pairId);
    setCloudError(null);
    try {
      if (isCloudAdmin) {
        await deleteLicensesCloud(items.map((i) => i.keyHash));
      } else {
        for (const item of items) {
          deleteLocalAdminLicense(item.keyHash);
        }
        setLocalLicenses(getAllLocalManagedLicenses());
      }
      setConfirmDeletePairId(null);
      notify(`Лицензии «${group.ownerName}» удалены.`);
    } catch (err) {
      setCloudError(formatFirestoreErrorForUi(err, 'Ошибка удаления лицензий'));
    } finally {
      setBusyHash(null);
    }
  };

  const handleSetMasterKeysForApp = async (appId: AppId, targetHashes: string[]) => {
    setIsUpdatingMaster(true);
    setBusyHash(`master-${appId}`);
    setCloudError(null);
    const appLabel = APP_DEFINITIONS[appId].label;
    const prevSet = new Set(masterKeysByApp[appId].map((m) => m.keyHash));
    const nextSet = new Set(targetHashes);
    try {
      if (isCloudAdmin) {
        await setMasterKeysForAppCloud(records, appId, targetHashes);
      } else {
        setLocalMasterKeysForApp(appId, targetHashes);
        setLocalLicenses(getAllLocalManagedLicenses());
      }
      for (const rec of records) {
        const wasMaster = prevSet.has(rec.keyHash);
        const nowMaster = nextSet.has(rec.keyHash);
        if (wasMaster !== nowMaster) {
          void writeHistorySafe({
            keyHash: rec.keyHash,
            keyPreview: maskKey(rec.keyCode),
            ownerName: rec.ownerName,
            appId,
            actionType: 'master_changed',
            changes: [
              {
                fieldLabel: `Мастер (${APP_DEFINITIONS[appId].shortLabel})`,
                oldValue: wasMaster ? 'Да' : 'Нет',
                newValue: nowMaster ? 'Да' : 'Нет',
              },
            ],
          });
        }
      }
      notify(
        targetHashes.length > 0
          ? `Обновлены мастер-ключи для «${appLabel}» (${targetHashes.length}/${MAX_MASTER_KEYS_PER_APP}).`
          : `Все мастер-ключи для «${appLabel}» сняты.`
      );
    } catch (err) {
      setCloudError(formatFirestoreErrorForUi(err, 'Ошибка обновления мастер-ключей'));
    } finally {
      setIsUpdatingMaster(false);
      setBusyHash(null);
    }
  };

  const handleToggleMasterKeyForApp = async (rec: ManagedLicenseRecord, appId: AppId) => {
    setIsUpdatingMaster(true);
    setBusyHash(rec.keyHash);
    setCloudError(null);
    const makeMaster = !isMasterForApp(rec.masterApps, appId, rec.isMaster, rec.subject);
    const appLabel = APP_DEFINITIONS[appId].label;
    try {
      if (isCloudAdmin) {
        await toggleMasterKeyForAppCloud(records, rec.keyHash, appId, makeMaster);
      } else {
        const res = toggleLocalMasterKeyForApp(rec.keyHash, appId, makeMaster);
        if (!res.ok) {
          const msg = res.message || `Достигнут лимит мастер-ключей (${MAX_MASTER_KEYS_PER_APP} на приложение).`;
          setCloudError(msg);
          notify(msg);
          return;
        }
        setLocalLicenses(getAllLocalManagedLicenses());
      }
      void writeHistorySafe({
        keyHash: rec.keyHash,
        keyPreview: maskKey(rec.keyCode),
        ownerName: rec.ownerName,
        appId,
        actionType: 'master_changed',
        changes: [
          {
            fieldLabel: `Мастер (${APP_DEFINITIONS[appId].shortLabel})`,
            oldValue: makeMaster ? 'Нет' : 'Да',
            newValue: makeMaster ? 'Да' : 'Нет',
          },
        ],
      });
      notify(
        makeMaster
          ? `Ключ «${rec.ownerName}» назначен мастер-ключом для «${appLabel}».`
          : `Статус мастер-ключа для «${appLabel}» снят с «${rec.ownerName}».`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Ошибка назначения мастер-ключа.';
      setCloudError(msg);
      notify(msg);
    } finally {
      setIsUpdatingMaster(false);
      setBusyHash(null);
    }
  };

  const handleToggleArchivePair = async (group: LicensePairGroup, nextArchived: boolean) => {
    const items = [group.cipher, group.basement].filter(Boolean) as ManagedLicenseRecord[];
    if (items.length === 0) return;
    setBusyHash(`arch-${group.pairId}`);
    setCloudError(null);
    try {
      if (isCloudAdmin) {
        await setLicensesArchivedCloud(
          items.map((i) => i.keyHash),
          nextArchived
        );
      } else {
        setLocalPairArchived(items, nextArchived);
        setLocalLicenses(getAllLocalManagedLicenses());
      }
      for (const item of items) {
        void writeHistorySafe({
          keyHash: item.keyHash,
          keyPreview: maskKey(item.keyCode),
          ownerName: group.ownerName,
          appId: resolveRecordAppId(item),
          actionType: 'status_changed',
          changes: [
            {
              fieldLabel: 'Архив',
              oldValue: group.archived ? 'В архиве' : 'Основной список',
              newValue: nextArchived ? 'В архиве' : 'Основной список',
            },
          ],
        });
      }
      notify(
        nextArchived
          ? `Запись «${group.ownerName}» перенесена в архив (ключи продолжают работать).`
          : `Запись «${group.ownerName}» возвращена из архива в основной список.`
      );
    } catch (err) {
      setCloudError(formatFirestoreErrorForUi(err, 'Ошибка перемещения в архив'));
    } finally {
      setBusyHash(null);
    }
  };

  const handleSaveRename = async (group: LicensePairGroup) => {
    const clean = renameValue.trim();
    if (!clean) return;
    const contactsCheck = validateLicenseContacts({
      telegram: renameTelegram,
      phone: renamePhone,
    });
    if (!contactsCheck.ok) {
      setCloudError(contactsCheck.error || 'Некорректный формат Telegram или телефона.');
      return;
    }

    const diffs: LicenseChangeHistoryDiffItem[] = [];
    if (group.ownerName !== clean) {
      diffs.push({ fieldLabel: 'Владелец', oldValue: group.ownerName, newValue: clean });
    }
    if ((group.telegram || '') !== (contactsCheck.telegram || '')) {
      diffs.push({
        fieldLabel: 'Telegram',
        oldValue: group.telegram || '—',
        newValue: contactsCheck.telegram || '—',
      });
    }
    if ((group.phone || '') !== (contactsCheck.phone || '')) {
      diffs.push({
        fieldLabel: 'Телефон',
        oldValue: group.phone || '—',
        newValue: contactsCheck.phone || '—',
      });
    }
    if ((group.notes || '') !== renameNotes.trim().slice(0, 300)) {
      diffs.push({
        fieldLabel: 'Заметка',
        oldValue: group.notes || '—',
        newValue: renameNotes.trim().slice(0, 300) || '—',
      });
    }

    const items = [group.cipher, group.basement].filter(Boolean) as ManagedLicenseRecord[];
    setBusyHash(group.pairId);
    try {
      if (isCloudAdmin) {
        for (const item of items) {
          await updateLicenseOwnerCloud(
            item.keyHash,
            clean,
            renameNotes,
            contactsCheck.telegram,
            contactsCheck.phone
          );
        }
      } else {
        for (const item of items) {
          upsertLocalAdminLicense({
            ...item,
            ownerName: clean,
            notes: renameNotes.trim().slice(0, 300),
            telegram: contactsCheck.telegram,
            phone: contactsCheck.phone,
          });
        }
        setLocalLicenses(getAllLocalManagedLicenses());
      }
      if (diffs.length > 0 && items[0]) {
        void writeHistorySafe({
          keyHash: items[0].keyHash,
          keyPreview: maskKey(items[0].keyCode),
          ownerName: clean,
          appId: resolveRecordAppId(items[0]),
          actionType: 'owner_updated',
          changes: diffs,
        });
      }
      setRenamingPairId(null);
      notify(`Данные владельца обновлены: «${clean}».`);
    } catch (err) {
      setCloudError(formatFirestoreErrorForUi(err, 'Ошибка обновления данных владельца'));
    } finally {
      setBusyHash(null);
    }
  };

  const handleUpdateRequestStatus = async (
    id: string,
    status: ChangeRequestStatus,
    adminComment: string
  ) => {
    setCloudError(null);
    try {
      if (isCloudAdmin) {
        await updateChangeRequestStatusCloud(id, status, adminComment);
      } else {
        updateLocalChangeRequestStatus(id, status, adminComment);
        setLocalChangeRequests(getLocalChangeRequests());
      }
      notify('Статус заявки обновлён.');
    } catch (err) {
      setCloudError(formatFirestoreErrorForUi(err, 'Ошибка обновления заявки'));
    }
  };

  const handleDeleteChangeRequest = async (id: string) => {
    setCloudError(null);
    try {
      if (isCloudAdmin) {
        await deleteChangeRequestCloud(id);
      } else {
        deleteLocalChangeRequest(id);
        setLocalChangeRequests(getLocalChangeRequests());
      }
      notify('Заявка удалена.');
    } catch (err) {
      setCloudError(formatFirestoreErrorForUi(err, 'Ошибка удаления заявки'));
    }
  };

  const handleDeleteHistoryEntry = async (id: string) => {
    setCloudError(null);
    try {
      if (isCloudAdmin) {
        await deleteChangeHistoryEntryCloud(id);
      } else {
        deleteLocalChangeHistoryEntry(id);
        setLocalHistory(getLocalChangeHistory());
      }
      notify('Запись удалена из истории.');
    } catch (err) {
      setCloudError(formatFirestoreErrorForUi(err, 'Ошибка удаления записи истории'));
    }
  };

  const findLinkedRecordForRequest = (
    req: ChangeRequestRecord
  ): ManagedLicenseRecord | undefined => {
    if (req.keyHash) {
      const exact = records.find((r) => r.keyHash === req.keyHash);
      if (exact) return exact;
    }
    return records.find((r) => doesRequestMatchLicenseRecords(req, [r], r.ownerName));
  };

  const handleApplyChangeRequest = async (
    req: ChangeRequestRecord,
    explicitRecord?: ManagedLicenseRecord
  ) => {
    const targetRec = explicitRecord || findLinkedRecordForRequest(req);
    if (!targetRec) {
      setCloudError(
        `Не найдена привязанная лицензия для заявки от «${req.requesterName}». Найдите ключ вручную и отредактируйте параметры.`
      );
      return;
    }

    setBusyHash(targetRec.keyHash);
    setCloudError(null);
    try {
      const diffs: LicenseChangeHistoryDiffItem[] = [];
      let workingRec: ManagedLicenseRecord = targetRec;

      // 1. Включаем запрошенные расчёты, если они указаны и ещё не включены
      if (req.requestedCalculations.length > 0) {
        const currentCalcs = normalizeEnabledCalculations(workingRec.enabledCalculations, {
          subject: workingRec.subject,
          scope: workingRec.scope,
          keyCode: workingRec.keyCode,
          pairId: workingRec.pairId,
        });
        const nextCalcs: EnabledCalculationsMap = { ...currentCalcs };
        let calcChanged = false;
        for (const ck of req.requestedCalculations) {
          if (!nextCalcs[ck]) {
            nextCalcs[ck] = true;
            calcChanged = true;
          }
        }
        if (calcChanged) {
          if (isCloudAdmin) {
            await updateLicenseCalculationsCloud(workingRec.keyHash, nextCalcs);
          } else {
            workingRec = {
              ...workingRec,
              enabledCalculations: nextCalcs,
              adminRevision: workingRec.adminRevision + 1,
            };
            upsertLocalAdminLicense(workingRec);
            onLocalActiveLicenseUpdated?.(workingRec);
            setLocalLicenses(getAllLocalManagedLicenses());
          }
          diffs.push(...diffEnabledCalculations(currentCalcs, nextCalcs));
        }
      }

      // 2. Применяем изменения параметров или снятие фиксации
      const requestedChanges = req.requestedChanges || [];
      const recCalcs = normalizeEnabledCalculations(workingRec.enabledCalculations, {
        subject: workingRec.subject,
        scope: workingRec.scope,
        keyCode: workingRec.keyCode,
        pairId: workingRec.pairId,
      });
      const isTguTarget =
        req.appId === 'tgu' ||
        isTguSnapshot(workingRec.cipherSnapshot) ||
        workingRec.subject === 'tgu' ||
        (recCalcs.tgu_1 && !recCalcs.thermophysics_1);

      if (requestedChanges.length > 0) {
        if (isTguTarget) {
          const baseTgu: TguCourseworkInput = isTguSnapshot(workingRec.cipherSnapshot)
            ? { ...workingRec.cipherSnapshot }
            : { ...DEFAULT_TGU_SARATOV_MOSCOW_INPUT };
          const patch = applyRequestedChangesToTguInput(baseTgu, requestedChanges);

          if (patch.hasParamPatch || patch.shouldUnlock) {
            const nextLocked = patch.shouldUnlock ? false : workingRec.locked;
            const nextSnap = patch.hasParamPatch
              ? patch.nextInput
              : isTguSnapshot(workingRec.cipherSnapshot)
              ? workingRec.cipherSnapshot
              : null;
            const nextPreview =
              patch.shouldUnlock && !patch.hasParamPatch
                ? ''
                : nextSnap
                ? formatTguVariantPreview(nextSnap)
                : workingRec.rawCipherPreview || '';

            if (isCloudAdmin) {
              await updateLicenseParamsCloud(workingRec.keyHash, 'cipher', {
                cipherSnapshot: nextSnap as unknown as DecodedCipher | null,
                locked: nextLocked,
                rawCipherPreview: nextPreview,
              });
            } else {
              const updated: ManagedLicenseRecord = {
                ...workingRec,
                locked: nextLocked,
                lockedAt: nextLocked ? workingRec.lockedAt ?? new Date().toISOString() : null,
                rawCipherPreview: nextPreview,
                cipherSnapshot: nextSnap as unknown as DecodedCipher | null,
                adminRevision: workingRec.adminRevision + 1,
              };
              upsertLocalAdminLicense(updated);
              onLocalActiveLicenseUpdated?.(updated);
              setLocalLicenses(getAllLocalManagedLicenses());
            }
            diffs.push(...patch.diffs);
          } else if (patch.unparsedItems.length > 0 && diffs.length === 0) {
            // Если параметры нестандартные — открываем редактор для точного ручного выбора
            setBusyHash(null);
            openParamEditorWithRequest(workingRec, req);
            return;
          }
        } else {
          // Теплофизика / Экология
          const wantsUnlock = requestedChanges.some((c) => c.fieldKey === 'unlock');
          let nextCipher: DecodedCipher | null =
            workingRec.scope === 'cipher' &&
            workingRec.cipherSnapshot &&
            !isTguSnapshot(workingRec.cipherSnapshot) &&
            workingRec.cipherSnapshot.cityCode
              ? { ...workingRec.cipherSnapshot }
              : null;
          const prevCipher = nextCipher ? { ...nextCipher } : null;
          let tfParamChanged = false;

          if (nextCipher) {
            for (const item of requestedChanges) {
              const val = item.targetValue.trim();
              if (!val) continue;
              if (item.fieldKey === 'cityCode') {
                const match = Object.values(CITIES_DATA).find(
                  (c) => c.id.toLowerCase() === val.toLowerCase() || val.toLowerCase().includes(c.name.toLowerCase())
                );
                if (match) {
                  nextCipher.cityCode = match.id;
                  tfParamChanged = true;
                }
              } else if (item.fieldKey === 'floorsCount') {
                const n = Number(val.replace(/[^\d]/g, ''));
                if (Number.isFinite(n) && n >= 1 && n <= 40) {
                  nextCipher.floorsCount = n;
                  tfParamChanged = true;
                }
              } else if (item.fieldKey === 'wallCode' && WALL_CONSTRUCTIONS[val]) {
                nextCipher.wallCode = val;
                tfParamChanged = true;
              } else if (item.fieldKey === 'roofCode' && ROOF_CONSTRUCTIONS[val]) {
                nextCipher.roofCode = val;
                tfParamChanged = true;
              } else if (item.fieldKey === 'basementCode' && BASEMENT_CONSTRUCTIONS[val]) {
                nextCipher.basementCode = val;
                tfParamChanged = true;
              } else if (item.fieldKey === 'insulationCode' && INSULATION_VARIANTS[val]) {
                nextCipher.insulationCode = val;
                tfParamChanged = true;
              } else if (item.fieldKey === 'windowCode' && WINDOW_VARIANTS[val]) {
                nextCipher.windowCode = val;
                tfParamChanged = true;
              }
            }
          }

          if (tfParamChanged && nextCipher && prevCipher) {
            nextCipher.rawCipher = formatCipherString(nextCipher);
            const nextLocked = wantsUnlock ? false : workingRec.locked;
            if (isCloudAdmin) {
              await updateLicenseParamsCloud(workingRec.keyHash, 'cipher', {
                cipherSnapshot: nextCipher,
                locked: nextLocked,
                rawCipherPreview: nextCipher.rawCipher,
              });
            } else {
              const updated: ManagedLicenseRecord = {
                ...workingRec,
                locked: nextLocked,
                lockedAt: nextLocked ? workingRec.lockedAt ?? new Date().toISOString() : null,
                rawCipherPreview: nextCipher.rawCipher,
                cipherSnapshot: nextCipher,
                adminRevision: workingRec.adminRevision + 1,
              };
              upsertLocalAdminLicense(updated);
              onLocalActiveLicenseUpdated?.(updated);
              setLocalLicenses(getAllLocalManagedLicenses());
            }
            diffs.push(...diffThermophysicsCipher(prevCipher, nextCipher));
            if (wantsUnlock) {
              diffs.push({
                fieldLabel: 'Фиксация шифра',
                oldValue: 'Зафиксирован',
                newValue: 'Снята по запросу',
              });
            }
          } else if (wantsUnlock) {
            await handleUnlockCipherForRecord(workingRec);
            diffs.push({
              fieldLabel: 'Фиксация варианта',
              oldValue: workingRec.rawCipherPreview || 'Зафиксирован',
              newValue: 'Снята по запросу',
            });
          } else if (diffs.length === 0) {
            setBusyHash(null);
            openParamEditorWithRequest(workingRec, req);
            return;
          }
        }
      }

      const finalDiffs: LicenseChangeHistoryDiffItem[] =
        diffs.length > 0
          ? diffs
          : [
              {
                fieldLabel: 'Запрос пользователя',
                oldValue: 'Ожидал обработки',
                newValue: 'Применён администратором',
              },
            ];

      await writeHistorySafe({
        keyHash: workingRec.keyHash,
        keyPreview: maskKey(workingRec.keyCode),
        ownerName: workingRec.ownerName,
        appId: req.appId,
        actionType: 'request_applied',
        changes: finalDiffs,
        requestId: req.id,
        comment: req.message,
      });

      const resolvedComment = `Изменения применены (${finalDiffs.map((d) => `${d.fieldLabel}: ${d.newValue}`).join('; ')})`.slice(
        0,
        500
      );
      if (isCloudAdmin) {
        await updateChangeRequestStatusCloud(req.id, 'resolved', resolvedComment);
      } else {
        updateLocalChangeRequestStatus(req.id, 'resolved', resolvedComment);
        setLocalChangeRequests(getLocalChangeRequests());
      }

      notify(`Запрос от «${req.requesterName}» применён и записан в историю изменений!`);
    } catch (err) {
      setCloudError(formatFirestoreErrorForUi(err, 'Ошибка применения запроса пользователя'));
    } finally {
      setBusyHash(null);
    }
  };

  const handleFindKeyInRegistry = (keyHash?: string, ownerQuery?: string) => {
    setAdminSection('registry');
    setAppFilter('all');
    setStatusFilter('all');
    if (keyHash) {
      const matched = records.find((r) => r.keyHash === keyHash);
      if (matched) {
        setArchiveView(matched.archived ? 'archive' : 'main');
        setSearchQuery(matched.keyCode);
        return;
      }
    }
    setArchiveView('main');
    setSearchQuery(ownerQuery || '');
  };

  // Открытие редактора параметров выбранной лицензии (ТГУ / Шифр / Подвал)
  const openParamEditor = (
    rec: ManagedLicenseRecord,
    opts?: { forceTgu?: boolean; fromRequestId?: string | null }
  ) => {
    setEditingRecord(rec);
    setEditingCitySearch('');
    setIsFullOverridesOpen(false);
    setEditingFromRequestId(opts?.fromRequestId ?? null);
    setEditingLocked(rec.locked || true);

    const recCalcs = normalizeEnabledCalculations(rec.enabledCalculations, {
      subject: rec.subject,
      scope: rec.scope,
      keyCode: rec.keyCode,
      pairId: rec.pairId,
    });
    const preferTgu =
      opts?.forceTgu ??
      (isTguSnapshot(rec.cipherSnapshot) ||
        (rec.scope === 'cipher' &&
          (rec.subject === 'tgu' || (recCalcs.tgu_1 && !recCalcs.thermophysics_1))));

    setEditingIsTgu(preferTgu);

    if (preferTgu) {
      setEditingTguInput(
        isTguSnapshot(rec.cipherSnapshot)
          ? JSON.parse(JSON.stringify(rec.cipherSnapshot))
          : JSON.parse(JSON.stringify(DEFAULT_TGU_SARATOV_MOSCOW_INPUT))
      );
      setEditingCipher(JSON.parse(JSON.stringify(PDF_REFERENCE_CIPHER)));
    } else if (rec.scope === 'cipher') {
      const snap = !isTguSnapshot(rec.cipherSnapshot) ? rec.cipherSnapshot : null;
      setEditingCipher(
        snap && snap.cityCode && snap.wallCode
          ? JSON.parse(JSON.stringify(snap))
          : JSON.parse(JSON.stringify(PDF_REFERENCE_CIPHER))
      );
      setEditingTguInput(JSON.parse(JSON.stringify(DEFAULT_TGU_SARATOV_MOSCOW_INPUT)));
    } else {
      const pairCipherRec = records.find(
        (r) =>
          r.pairId === rec.pairId &&
          r.scope === 'cipher' &&
          r.cipherSnapshot &&
          !isTguSnapshot(r.cipherSnapshot)
      );
      const baseCipher = pairCipherRec?.cipherSnapshot ?? PDF_REFERENCE_CIPHER;
      setEditingCipher(JSON.parse(JSON.stringify(baseCipher)));
      setEditingBasementOv(
        rec.basementOverrides ? JSON.parse(JSON.stringify(rec.basementOverrides)) : {}
      );
      setEditingTguInput(JSON.parse(JSON.stringify(DEFAULT_TGU_SARATOV_MOSCOW_INPUT)));
    }
  };

  const openParamEditorWithRequest = (
    rec: ManagedLicenseRecord,
    req: ChangeRequestRecord
  ) => {
    const forceTgu = req.appId === 'tgu' || isTguSnapshot(rec.cipherSnapshot);
    openParamEditor(rec, { forceTgu, fromRequestId: req.id });

    if (forceTgu) {
      const baseTgu: TguCourseworkInput = isTguSnapshot(rec.cipherSnapshot)
        ? JSON.parse(JSON.stringify(rec.cipherSnapshot))
        : JSON.parse(JSON.stringify(DEFAULT_TGU_SARATOV_MOSCOW_INPUT));
      const patch = applyRequestedChangesToTguInput(baseTgu, req.requestedChanges || []);
      setEditingTguInput(patch.nextInput);
      if (patch.shouldUnlock) {
        setEditingLocked(false);
      }
    } else if (req.requestedChanges?.some((c) => c.fieldKey === 'unlock')) {
      setEditingLocked(false);
    }
  };

  const handleSaveParams = async () => {
    if (!editingRecord) return;
    setIsSavingParams(true);
    setCloudError(null);
    try {
      if (editingIsTgu) {
        const cleanTgu: TguCourseworkInput = { ...editingTguInput };
        const preview = formatTguVariantPreview(cleanTgu);
        const prevTgu: TguCourseworkInput = isTguSnapshot(editingRecord.cipherSnapshot)
          ? editingRecord.cipherSnapshot
          : DEFAULT_TGU_SARATOV_MOSCOW_INPUT;
        const diffs = diffTguInputs(prevTgu, cleanTgu);
        if (editingRecord.locked !== editingLocked) {
          diffs.push({
            fieldLabel: 'Фиксация варианта',
            oldValue: editingRecord.locked ? 'Зафиксирован' : 'Свободный выбор',
            newValue: editingLocked ? 'Зафиксирован' : 'Свободный выбор',
          });
        }

        if (isCloudAdmin) {
          await updateLicenseParamsCloud(editingRecord.keyHash, 'cipher', {
            cipherSnapshot: cleanTgu as unknown as DecodedCipher,
            locked: editingLocked,
            rawCipherPreview: preview,
          });
        } else {
          const updated: ManagedLicenseRecord = {
            ...editingRecord,
            locked: editingLocked,
            lockedAt: editingLocked ? editingRecord.lockedAt ?? new Date().toISOString() : null,
            rawCipherPreview: preview,
            cipherSnapshot: cleanTgu as unknown as DecodedCipher,
            adminRevision: editingRecord.adminRevision + 1,
          };
          upsertLocalAdminLicense(updated);
          onLocalActiveLicenseUpdated?.(updated);
          setLocalLicenses(getAllLocalManagedLicenses());
        }

        await writeHistorySafe({
          keyHash: editingRecord.keyHash,
          keyPreview: maskKey(editingRecord.keyCode),
          ownerName: editingRecord.ownerName,
          appId: 'tgu',
          actionType: editingFromRequestId ? 'request_applied' : 'params_updated',
          changes:
            diffs.length > 0
              ? diffs
              : [{ fieldLabel: 'Вариант ТГУ', oldValue: editingRecord.rawCipherPreview || '—', newValue: preview }],
          requestId: editingFromRequestId || undefined,
        });

        if (editingFromRequestId) {
          const cmt = `Параметры ТГУ обновлены: ${preview}`.slice(0, 500);
          if (isCloudAdmin) {
            await updateChangeRequestStatusCloud(editingFromRequestId, 'resolved', cmt);
          } else {
            updateLocalChangeRequestStatus(editingFromRequestId, 'resolved', cmt);
            setLocalChangeRequests(getLocalChangeRequests());
          }
        }

        notify(
          isCloudAdmin
            ? `Параметры ТГУ для «${editingRecord.ownerName}» сохранены и отправлены пользователю!`
            : `Параметры ТГУ для «${editingRecord.ownerName}» сохранены локально.`
        );
      } else if (editingRecord.scope === 'cipher') {
        const preview = editingCipher.rawCipher || formatCipherString(editingCipher);
        const normalizedCipher: DecodedCipher = {
          ...editingCipher,
          rawCipher: preview,
        };
        const prevCipher = !isTguSnapshot(editingRecord.cipherSnapshot)
          ? editingRecord.cipherSnapshot
          : null;
        const diffs = prevCipher
          ? diffThermophysicsCipher(prevCipher, normalizedCipher)
          : [{ fieldLabel: 'Шифр задания', oldValue: editingRecord.rawCipherPreview || '—', newValue: preview }];
        if (editingRecord.locked !== editingLocked) {
          diffs.push({
            fieldLabel: 'Фиксация шифра',
            oldValue: editingRecord.locked ? 'Зафиксирован' : 'Свободный выбор',
            newValue: editingLocked ? 'Зафиксирован' : 'Свободный выбор',
          });
        }

        if (isCloudAdmin) {
          await updateLicenseParamsCloud(editingRecord.keyHash, 'cipher', {
            cipherSnapshot: normalizedCipher,
            locked: editingLocked,
            rawCipherPreview: preview,
          });
        } else {
          const updated: ManagedLicenseRecord = {
            ...editingRecord,
            locked: editingLocked,
            lockedAt: editingLocked ? editingRecord.lockedAt ?? new Date().toISOString() : null,
            rawCipherPreview: preview,
            cipherSnapshot: normalizedCipher,
            adminRevision: editingRecord.adminRevision + 1,
          };
          upsertLocalAdminLicense(updated);
          onLocalActiveLicenseUpdated?.(updated);
          setLocalLicenses(getAllLocalManagedLicenses());
        }

        await writeHistorySafe({
          keyHash: editingRecord.keyHash,
          keyPreview: maskKey(editingRecord.keyCode),
          ownerName: editingRecord.ownerName,
          appId: resolveRecordAppId(editingRecord),
          actionType: editingFromRequestId ? 'request_applied' : 'params_updated',
          changes: diffs,
          requestId: editingFromRequestId || undefined,
        });

        if (editingFromRequestId) {
          const cmt = `Шифр обновлён: ${preview}`.slice(0, 500);
          if (isCloudAdmin) {
            await updateChangeRequestStatusCloud(editingFromRequestId, 'resolved', cmt);
          } else {
            updateLocalChangeRequestStatus(editingFromRequestId, 'resolved', cmt);
            setLocalChangeRequests(getLocalChangeRequests());
          }
        }

        notify(
          isCloudAdmin
            ? `Параметры шифра для «${editingRecord.ownerName}» сохранены и отправлены пользователю в реальном времени!`
            : `Параметры шифра для «${editingRecord.ownerName}» сохранены локально.`
        );
      } else {
        const preview = formatBasementPreview(editingBasementOv);
        if (isCloudAdmin) {
          await updateLicenseParamsCloud(editingRecord.keyHash, 'basement', {
            basementOverrides: editingBasementOv,
            locked: editingLocked,
            rawCipherPreview: preview,
          });
        } else {
          const updated: ManagedLicenseRecord = {
            ...editingRecord,
            locked: editingLocked,
            lockedAt: editingLocked ? editingRecord.lockedAt ?? new Date().toISOString() : null,
            rawCipherPreview: preview,
            basementOverrides: editingBasementOv,
            adminRevision: editingRecord.adminRevision + 1,
          };
          upsertLocalAdminLicense(updated);
          onLocalActiveLicenseUpdated?.(updated);
          setLocalLicenses(getAllLocalManagedLicenses());
        }
        await writeHistorySafe({
          keyHash: editingRecord.keyHash,
          keyPreview: maskKey(editingRecord.keyCode),
          ownerName: editingRecord.ownerName,
          appId: resolveRecordAppId(editingRecord),
          actionType: editingFromRequestId ? 'request_applied' : 'params_updated',
          changes: [
            {
              fieldLabel: 'Параметры подвала',
              oldValue: editingRecord.rawCipherPreview || '—',
              newValue: preview || 'Обновлены',
            },
          ],
          requestId: editingFromRequestId || undefined,
        });
        if (editingFromRequestId) {
          const cmt = `Параметры подвала обновлены: ${preview}`.slice(0, 500);
          if (isCloudAdmin) {
            await updateChangeRequestStatusCloud(editingFromRequestId, 'resolved', cmt);
          } else {
            updateLocalChangeRequestStatus(editingFromRequestId, 'resolved', cmt);
            setLocalChangeRequests(getLocalChangeRequests());
          }
        }
        notify(
          isCloudAdmin
            ? `Параметры подвала для «${editingRecord.ownerName}» сохранены и отправлены пользователю в реальном времени!`
            : `Параметры подвала для «${editingRecord.ownerName}» сохранены локально.`
        );
      }
      setEditingRecord(null);
      setEditingFromRequestId(null);
    } catch (err) {
      setCloudError(formatFirestoreErrorForUi(err, 'Ошибка сохранения параметров'));
    } finally {
      setIsSavingParams(false);
    }
  };

  // Группировка всех лицензий по pairId (объединяет единые ключи UNI-... и старые пары C/B/E)
  const allPairGroups = useMemo<LicensePairGroup[]>(() => {
    const map = new Map<string, LicensePairGroup>();
    for (const r of records) {
      const pid = r.pairId || r.keyHash;
      const recCalcs = normalizeEnabledCalculations(r.enabledCalculations, {
        subject: r.subject,
        scope: r.scope,
        keyCode: r.keyCode,
        pairId: r.pairId,
      });
      const recMasterApps = normalizeMasterApps(r.masterApps, r.isMaster, r.subject);
      const isUnifiedRec =
        r.keyCode.toUpperCase().startsWith('UNI-') || r.pairId.toLowerCase().startsWith('uni_');

      let grp = map.get(pid);
      if (!grp) {
        grp = {
          pairId: pid,
          isUnified: isUnifiedRec,
          subject: r.subject || CURRENT_APP_SUBJECT,
          ownerName: r.ownerName || 'Без имени',
          telegram: r.telegram || '',
          phone: r.phone || '',
          notes: r.notes || '',
          isBuiltIn: Boolean(r.isBuiltIn),
          isMaster: recMasterApps.length > 0 || Boolean(r.isMaster),
          masterApps: [...recMasterApps],
          enabledCalculations: { ...recCalcs },
          archived: Boolean(r.archived),
          createdAt: r.createdAt ?? null,
        };
        map.set(pid, grp);
      } else {
        for (const k of ALL_CALCULATION_KEYS) {
          if (recCalcs[k]) grp.enabledCalculations[k] = true;
        }
        for (const app of recMasterApps) {
          if (!grp.masterApps.includes(app)) grp.masterApps.push(app);
        }
        if (grp.masterApps.length > 0 || r.isMaster) grp.isMaster = true;
      }

      if (r.scope === 'cipher') grp.cipher = r;
      else grp.basement = r;
      if (isUnifiedRec) grp.isUnified = true;
      if (r.archived) grp.archived = true;
      if (r.ownerName && grp.ownerName === 'Без имени') grp.ownerName = r.ownerName;
      if (r.telegram && !grp.telegram) grp.telegram = r.telegram;
      if (r.phone && !grp.phone) grp.phone = r.phone;
      if (r.notes && !grp.notes) grp.notes = r.notes;
    }

    return Array.from(map.values()).sort((a, b) => {
      if (a.isMaster !== b.isMaster) return a.isMaster ? -1 : 1;
      if (a.isBuiltIn !== b.isBuiltIn) return a.isBuiltIn ? 1 : -1;
      const ta = a.createdAt ? Date.parse(a.createdAt) : 0;
      const tb = b.createdAt ? Date.parse(b.createdAt) : 0;
      return tb - ta;
    });
  }, [records]);

  const sortedAllKeys = useMemo<ManagedLicenseRecord[]>(() => {
    return [...records].sort((a, b) => {
      const aMasters = normalizeMasterApps(a.masterApps, a.isMaster, a.subject).length;
      const bMasters = normalizeMasterApps(b.masterApps, b.isMaster, b.subject).length;
      if (aMasters !== bMasters) return bMasters - aMasters;
      if (Boolean(a.archived) !== Boolean(b.archived)) return a.archived ? 1 : -1;
      if (Boolean(a.isBuiltIn) !== Boolean(b.isBuiltIn)) return a.isBuiltIn ? 1 : -1;
      const nameCmp = (a.ownerName || '').localeCompare(b.ownerName || '', 'ru');
      if (nameCmp !== 0) return nameCmp;
      return a.scope === 'cipher' ? -1 : 1;
    });
  }, [records]);

  const masterKeysByApp = useMemo<Record<AppId, ManagedLicenseRecord[]>>(() => {
    return {
      thermophysics: sortedAllKeys
        .filter((r) => isMasterForApp(r.masterApps, 'thermophysics', r.isMaster, r.subject))
        .slice(0, Number.isFinite(MAX_MASTER_KEYS_PER_APP) ? MAX_MASTER_KEYS_PER_APP : undefined),
      ecology: sortedAllKeys
        .filter((r) => isMasterForApp(r.masterApps, 'ecology', r.isMaster, r.subject))
        .slice(0, Number.isFinite(MAX_MASTER_KEYS_PER_APP) ? MAX_MASTER_KEYS_PER_APP : undefined),
      tgu: sortedAllKeys
        .filter((r) => isMasterForApp(r.masterApps, 'tgu', r.isMaster, r.subject))
        .slice(0, Number.isFinite(MAX_MASTER_KEYS_PER_APP) ? MAX_MASTER_KEYS_PER_APP : undefined),
    };
  }, [sortedAllKeys]);

  const pendingRequests = useMemo(
    () => changeRequests.filter((r) => r.status === 'new' || r.status === 'in_progress'),
    [changeRequests]
  );

  const pendingRequestsByPairId = useMemo(() => {
    const map = new Map<string, ChangeRequestRecord[]>();
    for (const g of allPairGroups) {
      const items = [g.cipher, g.basement].filter(Boolean) as ManagedLicenseRecord[];
      const matched = pendingRequests.filter((req) =>
        doesRequestMatchLicenseRecords(req, items, g.ownerName)
      );
      if (matched.length > 0) {
        map.set(g.pairId, matched);
      }
    }
    return map;
  }, [allPairGroups, pendingRequests]);

  const historyByPairId = useMemo(() => {
    const map = new Map<string, LicenseChangeHistoryEntry[]>();
    for (const g of allPairGroups) {
      const items = [g.cipher, g.basement].filter(Boolean) as ManagedLicenseRecord[];
      const hashes = new Set(items.map((i) => i.keyHash));
      const matched = changeHistory.filter((entry) => hashes.has(entry.keyHash));
      if (matched.length > 0) {
        map.set(g.pairId, matched);
      }
    }
    return map;
  }, [allPairGroups, changeHistory]);

  const pairCounts = useMemo(() => {
    let main = 0;
    let archived = 0;
    let withRequests = 0;
    const byApp: Record<AppId, number> = {
      thermophysics: 0,
      ecology: 0,
      tgu: 0,
    };
    for (const g of allPairGroups) {
      if (g.archived) archived++;
      else main++;
      if ((archiveView === 'main' && !g.archived) || (archiveView === 'archive' && g.archived)) {
        if ((pendingRequestsByPairId.get(g.pairId)?.length ?? 0) > 0) {
          withRequests += 1;
        }
        for (const appId of APP_LIST) {
          if (hasAnyAccessForApp(g.enabledCalculations, g.masterApps, appId, g.isMaster, g.subject)) {
            byApp[appId] += 1;
          }
        }
      }
    }
    return { main, archived, withRequests, byApp };
  }, [allPairGroups, archiveView, pendingRequestsByPairId]);

  // Отфильтрованный список записей (Основные/Архив + Приложение + Статус + Поиск по имени/контактам/ключу)
  // Карточки с активными запросами на изменение автоматически поднимаются вверх!
  const pairGroups = useMemo<LicensePairGroup[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = allPairGroups.filter((g) => {
      if (archiveView === 'main' && g.archived) return false;
      if (archiveView === 'archive' && !g.archived) return false;
      if (
        appFilter !== 'all' &&
        !hasAnyAccessForApp(g.enabledCalculations, g.masterApps, appFilter, g.isMaster, g.subject)
      ) {
        return false;
      }
      const items = [g.cipher, g.basement].filter(Boolean) as ManagedLicenseRecord[];
      if (statusFilter === 'active' && !items.some((i) => i.active)) return false;
      if (statusFilter === 'disabled' && !items.some((i) => !i.active)) return false;
      if (statusFilter === 'locked' && !items.some((i) => i.locked)) return false;
      if (
        statusFilter === 'with_requests' &&
        (pendingRequestsByPairId.get(g.pairId)?.length ?? 0) === 0
      ) {
        return false;
      }
      if (!q) return true;
      const calcSummary = formatCalculationsSummary(g.enabledCalculations).toLowerCase();
      return (
        g.ownerName.toLowerCase().includes(q) ||
        g.telegram.toLowerCase().includes(q) ||
        g.phone.toLowerCase().includes(q) ||
        g.notes.toLowerCase().includes(q) ||
        calcSummary.includes(q) ||
        SUBJECTS_INFO[g.subject].label.toLowerCase().includes(q) ||
        items.some(
          (i) =>
            i.keyCode.toLowerCase().includes(q) ||
            (i.rawCipherPreview || '').toLowerCase().includes(q)
        )
      );
    });

    if (statusFilter === 'disabled') return filtered;
    return [...filtered].sort((a, b) => {
      const aReq = pendingRequestsByPairId.get(a.pairId)?.length ?? 0;
      const bReq = pendingRequestsByPairId.get(b.pairId)?.length ?? 0;
      if ((aReq > 0) !== (bReq > 0)) return aReq > 0 ? -1 : 1;
      return 0;
    });
  }, [
    allPairGroups,
    archiveView,
    appFilter,
    searchQuery,
    statusFilter,
    pendingRequestsByPairId,
  ]);

  const stats = useMemo(() => {
    const total = records.length;
    const active = records.filter((r) => r.active).length;
    const activated = records.filter((r) => r.activated).length;
    const locked = records.filter((r) => r.locked).length;
    return { total, active, activated, locked, archivedPairs: pairCounts.archived };
  }, [records, pairCounts.archived]);

  // Живой превью-расчёт внутри модального редактора параметров
  const editorPreviewCalc = useMemo(() => {
    if (!editingRecord || editingIsTgu) return null;
    if (editingRecord.scope === 'cipher') {
      return calculateCoursework(editingCipher);
    }
    return calculateCoursework({
      ...editingCipher,
      overrides: mergeBasementIntoOverrides(editingCipher.overrides, editingBasementOv),
    });
  }, [editingRecord, editingIsTgu, editingCipher, editingBasementOv]);

  const editorFilteredCities = useMemo(() => {
    const all = Object.values(CITIES_DATA);
    const q = editingCitySearch.trim().toLowerCase();
    if (!q) return all;
    const matched = all.filter(
      (c) =>
        c.id.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        c.region.toLowerCase().includes(q)
    );
    if (!matched.some((c) => c.id === editingCipher.cityCode) && CITIES_DATA[editingCipher.cityCode]) {
      return [CITIES_DATA[editingCipher.cityCode], ...matched];
    }
    return matched;
  }, [editingCitySearch, editingCipher.cityCode]);

  const patchBasementPlan = (patch: Partial<BasementPlanOverride>) => {
    setEditingBasementOv((prev) => ({
      ...prev,
      basementPlan: {
        ...(prev.basementPlan || {}),
        ...patch,
      },
    }));
  };

  // =========================================================================
  // ЭКРАН ВВОДА ПАРОЛЯ СКРЫТОЙ ВКЛАДКИ
  // =========================================================================
  if (!isUnlocked) {
    return (
      <div className="max-w-md mx-auto my-12 bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-8 shadow-2xl space-y-5">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-indigo-600/20 border border-indigo-500/40 flex items-center justify-center text-indigo-400">
            <Shield className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-base font-bold text-white">Управление лицензиями</h2>
            <p className="text-xs text-slate-400">Закрытый раздел администратора</p>
          </div>
        </div>

        <form onSubmit={handleUnlockSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-300 block">
              Пароль администратора
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                value={passwordInput}
                onChange={(e) => {
                  setPasswordInput(e.target.value);
                  setPasswordError(null);
                }}
                autoFocus
                placeholder="Введите пароль..."
                data-testid="admin-password-input"
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 pr-10 text-sm text-white font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white cursor-pointer"
                aria-label="Показать или скрыть пароль"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {passwordError && (
              <p className="text-xs text-rose-400 flex items-center gap-1.5 pt-1">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>{passwordError}</span>
              </p>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onBack}
              className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Назад</span>
            </button>
            <button
              type="submit"
              data-testid="admin-password-submit"
              className="flex-1 py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shadow-lg shadow-indigo-950/50 flex items-center justify-center gap-2 cursor-pointer"
            >
              <Unlock className="w-3.5 h-3.5" />
              <span>Войти в панель</span>
            </button>
          </div>
        </form>
      </div>
    );
  }

  // =========================================================================
  // ОСНОВНАЯ ПАНЕЛЬ УПРАВЛЕНИЯ ЛИЦЕНЗИЯМИ И ЗАЯВКАМИ
  // =========================================================================
  return (
    <div className="space-y-5" data-testid="admin-licenses-panel">
      {/* Шапка панели */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-600/20 border border-indigo-500/40 flex items-center justify-center text-indigo-400 shrink-0">
            <Shield className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-bold text-white">
                Единый центр лицензий (Теплофизика · Экология · ТГУ)
              </h2>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                  activeMode === 'cloud'
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                    : 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                }`}
              >
                {activeMode === 'cloud' ? 'ОБЛАКО FIREBASE' : 'ЛОКАЛЬНЫЙ РЕЖИМ'}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Один ключ на пользователя с выбором до 5 расчётов, безлимитное количество мастер-ключей на приложение, контакты, экспорт в Excel и заявки.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={isExportingExcel}
            onClick={() => void handleExportExcel()}
            data-testid="admin-export-excel-btn"
            className="px-3 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/35 text-emerald-200 border border-emerald-500/40 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isExportingExcel ? 'Экспорт...' : 'Экспорт в Excel'}</span>
          </button>
          <button
            type="button"
            onClick={handleLockPanel}
            className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Заблокировать</span>
          </button>
          <button
            type="button"
            onClick={onBack}
            className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>К калькулятору</span>
          </button>
        </div>
      </div>

      {/* Переключатель разделов: Реестр лицензий | Заявки на изменение | История изменений */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          data-testid="admin-tab-registry"
          onClick={() => setAdminSection('registry')}
          className={`px-4 py-2 rounded-xl text-xs font-bold border flex items-center gap-2 transition cursor-pointer ${
            adminSection === 'registry'
              ? 'bg-indigo-600 text-white border-indigo-400 shadow-lg shadow-indigo-950/50'
              : 'bg-slate-900 text-slate-300 hover:text-white border-slate-800'
          }`}
        >
          <KeyRound className="w-3.5 h-3.5" />
          <span>Реестр лицензий</span>
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-950/60">
            {allPairGroups.length}
          </span>
        </button>

        <button
          type="button"
          data-testid="admin-tab-requests"
          onClick={() => setAdminSection('requests')}
          className={`px-4 py-2 rounded-xl text-xs font-bold border flex items-center gap-2 transition cursor-pointer ${
            adminSection === 'requests'
              ? 'bg-indigo-600 text-white border-indigo-400 shadow-lg shadow-indigo-950/50'
              : 'bg-slate-900 text-slate-300 hover:text-white border-slate-800'
          }`}
        >
          <MessageSquare className="w-3.5 h-3.5" />
          <span>Заявки на изменение</span>
          {newRequestsCount > 0 ? (
            <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-rose-500 text-white">
              {newRequestsCount} новых
            </span>
          ) : (
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-950/60">
              {changeRequests.length}
            </span>
          )}
        </button>

        <button
          type="button"
          data-testid="admin-tab-history"
          onClick={() => setAdminSection('history')}
          className={`px-4 py-2 rounded-xl text-xs font-bold border flex items-center gap-2 transition cursor-pointer ${
            adminSection === 'history'
              ? 'bg-indigo-600 text-white border-indigo-400 shadow-lg shadow-indigo-950/50'
              : 'bg-slate-900 text-slate-300 hover:text-white border-slate-800'
          }`}
        >
          <History className="w-3.5 h-3.5" />
          <span>История изменений</span>
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-950/60">
            {changeHistory.length}
          </span>
        </button>
      </div>

      {/* Панель подключения облака Firebase */}
      {isFirebaseConfigured && (
        <div
          className={`rounded-2xl p-4 border flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${
            isCloudAdmin
              ? 'bg-emerald-950/35 border-emerald-700/50'
              : 'bg-amber-950/30 border-amber-600/40'
          }`}
        >
          <div className="flex items-start sm:items-center gap-3">
            {isCloudAdmin ? (
              <Cloud className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5 sm:mt-0" />
            ) : (
              <CloudOff className="w-5 h-5 text-amber-400 shrink-0 mt-0.5 sm:mt-0" />
            )}
            <div className="text-xs">
              {isCloudAdmin ? (
                <>
                  <div className="font-bold text-emerald-200">
                    Облачная синхронизация активна ({fbUser?.email})
                  </div>
                  <p className="text-emerald-200/80">
                    Любые новые ключи, права на расчёты, статусы и правки параметров мгновенно применяются у пользователей во всех 3 приложениях.
                  </p>
                </>
              ) : fbUser ? (
                <>
                  <div className="font-bold text-amber-200">
                    Вход выполнен под {fbUser.email} (нет прав администратора)
                  </div>
                  <p className="text-amber-200/80">
                    Для облачной синхронизации войдите через Google-аккаунт <span className="font-mono">{ADMIN_EMAIL}</span>.
                  </p>
                </>
              ) : (
                <>
                  <div className="font-bold text-amber-200">
                    Войдите через Google для синхронизации между пользователями и приложениями
                  </div>
                  <p className="text-amber-200/80">
                    Сейчас открыт локальный режим (только этот браузер). Войдите под <span className="font-mono">{ADMIN_EMAILS.join(' или ')}</span>, чтобы управлять единой базой Firebase.
                  </p>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isCloudAdmin ? (
              <>
                <button
                  type="button"
                  disabled={isSeeding}
                  onClick={handleSeedBuiltIn}
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Database className="w-3.5 h-3.5 text-cyan-400" />
                  <span>{isSeeding ? 'Импорт...' : 'Импорт 10 встроенных ключей'}</span>
                </button>
                <button
                  type="button"
                  disabled={isAuthBusy}
                  onClick={handleGoogleSignOut}
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 text-xs font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Выйти</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={isAuthBusy}
                onClick={handleGoogleSignIn}
                className="px-4 py-2 rounded-xl bg-white hover:bg-slate-100 text-slate-900 text-xs font-bold shadow flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>{isAuthBusy ? 'Вход...' : fbUser ? 'Сменить аккаунт Google' : 'Войти через Google'}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {cloudError && cloudErrorKind === 'unauthorized-domain' ? (
        <div
          data-testid="admin-unauthorized-domain-banner"
          className="bg-rose-950/55 border border-rose-500/50 text-rose-100 rounded-2xl p-4 text-xs space-y-3"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-bold text-rose-200 text-sm">
                  Домен{' '}
                  <span className="font-mono text-white">
                    {typeof window !== 'undefined' ? window.location.hostname : ''}
                  </span>{' '}
                  не добавлен в разрешённые домены Firebase
                </div>
                <p className="text-rose-200/90 leading-relaxed">
                  Firebase Authentication блокирует вход через Google (<span className="font-mono">auth/unauthorized-domain</span>) с внешних адресов, пока домен не добавлен вручную в консоли Firebase. Ключи пользователей уже работают.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setCloudError(null);
                setCloudErrorKind(null);
              }}
              className="text-rose-300 hover:text-white cursor-pointer shrink-0"
              aria-label="Закрыть сообщение об ошибке"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="bg-slate-950/70 border border-rose-500/30 rounded-xl p-3 space-y-2 text-[11px] text-slate-200">
            <div className="font-semibold text-white">Как разрешить вход за 30 секунд:</div>
            <ol className="list-decimal list-inside space-y-1 text-slate-300">
              <li>
                Скопируйте домен:{' '}
                <code className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-amber-300 font-mono">
                  {typeof window !== 'undefined' ? window.location.hostname : 'vladsinkevich3.github.io'}
                </code>
              </li>
              <li>
                Откройте настройки Firebase →{' '}
                <span className="text-white font-medium">
                  Authentication → Settings → Authorized domains → Add domain
                </span>
                .
              </li>
              <li>Вставьте скопированный домен, сохраните и снова нажмите «Войти через Google».</li>
            </ol>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {typeof window !== 'undefined' && window.location.hostname && (
                <button
                  type="button"
                  onClick={() => void copyText('auth-hostname', window.location.hostname)}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white border border-slate-600 font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedId === 'auth-hostname' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-amber-300" />
                  )}
                  <span>
                    {copiedId === 'auth-hostname' ? 'Домен скопирован' : 'Скопировать домен'}
                  </span>
                </button>
              )}
              <a
                href={FIREBASE_AUTH_SETTINGS_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold inline-flex items-center gap-1.5 transition"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Открыть настройки Firebase</span>
              </a>
            </div>
          </div>
        </div>
      ) : cloudError ? (
        <div className="bg-rose-950/50 border border-rose-500/50 text-rose-200 rounded-xl px-4 py-3 text-xs flex items-start justify-between gap-3">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span className="break-words">{cloudError}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setCloudError(null);
              setCloudErrorKind(null);
            }}
            className="text-rose-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ) : null}

      {/* =====================================================================
          ВКЛАДКА 2: ЗАЯВКИ НА ИЗМЕНЕНИЕ ДОСТУПА (CHANGE REQUESTS)
         ===================================================================== */}
      {adminSection === 'requests' ? (
        <div className="space-y-4">
          <AdminNotificationSettingsCard isCloudAdmin={isCloudAdmin} onNotify={notify} />
          <AdminChangeRequestsPanel
            requests={changeRequests}
            isCloudAdmin={isCloudAdmin}
            onUpdateStatus={handleUpdateRequestStatus}
            onDeleteRequest={handleDeleteChangeRequest}
            onFindKeyInRegistry={handleFindKeyInRegistry}
            onApplyRequest={(req) => handleApplyChangeRequest(req)}
            hasLinkedLicense={(req) => Boolean(findLinkedRecordForRequest(req))}
          />
        </div>
      ) : adminSection === 'history' ? (
        <AdminChangeHistoryPanel
          entries={changeHistory}
          isCloudAdmin={isCloudAdmin}
          onDeleteEntry={handleDeleteHistoryEntry}
          onFindKeyInRegistry={handleFindKeyInRegistry}
        />
      ) : (
        <>
          {/* Управление контактами автора / администратора (подвал и «Вопросы и ответы») */}
          <AdminCreatorContactCard isCloudAdmin={isCloudAdmin} onNotify={notify} />

          {/* Настройка уведомлений админу (Email, Telegram, Webhook, Push, звук) */}
          <AdminNotificationSettingsCard isCloudAdmin={isCloudAdmin} onNotify={notify} />

          {/* Сводка */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {[
              { label: 'Всего ключей', value: stats.total, accent: 'text-white' },
              { label: 'Активных', value: stats.active, accent: 'text-emerald-400' },
              { label: 'Активировано', value: stats.activated, accent: 'text-sky-400' },
              { label: 'Зафиксировано', value: stats.locked, accent: 'text-amber-400' },
            ].map((item) => (
              <div
                key={item.label}
                className="bg-slate-900 border border-slate-800 rounded-xl p-3.5"
              >
                <div className="text-[11px] text-slate-400">{item.label}</div>
                <div className={`text-2xl font-bold font-mono mt-0.5 ${item.accent}`}>
                  {item.value}
                </div>
              </div>
            ))}
            <button
              type="button"
              onClick={() => setArchiveView((prev) => (prev === 'archive' ? 'main' : 'archive'))}
              className={`text-left rounded-xl p-3.5 border transition cursor-pointer ${
                archiveView === 'archive'
                  ? 'bg-slate-800 border-sky-500/60'
                  : 'bg-slate-900 border-slate-800 hover:border-slate-700'
              }`}
              title="Переключиться между основным списком и архивом"
            >
              <div className="text-[11px] text-slate-400 flex items-center gap-1">
                <Archive className="w-3 h-3 text-slate-400" />
                <span>В архиве</span>
              </div>
              <div className="text-2xl font-bold font-mono mt-0.5 text-slate-200">
                {stats.archivedPairs}
              </div>
            </button>
          </div>

          {/* Выбор мастер-лицензий: до 3 на КАЖДОЕ из 3 приложений (независимо друг от друга) */}
          <div
            data-testid="admin-master-license-card"
            className="rounded-2xl p-4 sm:p-5 border border-amber-500/40 bg-slate-900 space-y-4 transition"
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border bg-amber-500/20 border-amber-400/50 text-amber-300">
                <Crown className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-bold text-white">
                    Мастер-лицензии по приложениям (без ограничений по количеству)
                  </span>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-amber-500/15 text-amber-200 border border-amber-400/40">
                    Независимые квоты: ТФ / ЭКО / ТГУ
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-0.5">
                  Выберите безлимитное количество мастер-ключей для каждого приложения из общего реестра. Выбор мастера в одном приложении не влияет на остальные два.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-3 gap-3">
              {APP_LIST.map((appId) => {
                const appInfo = APP_DEFINITIONS[appId];
                const selectedMasters = masterKeysByApp[appId];
                const selectedHashes = selectedMasters.map((m) => m.keyHash);
                const limitReached = false;

                return (
                  <div
                    key={appId}
                    data-testid={`admin-master-app-${appId}`}
                    className={`rounded-xl p-3.5 border space-y-2.5 transition ${
                      selectedMasters.length > 0
                        ? 'bg-amber-950/20 border-amber-500/45'
                        : 'bg-slate-950/60 border-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded border ${getAppBadgeClasses(
                            appId
                          )}`}
                        >
                          {appInfo.label}
                        </span>
                        <span
                          className={`text-[11px] font-mono ${
                            limitReached ? 'text-amber-300 font-bold' : 'text-amber-200'
                          }`}
                        >
                          {selectedMasters.length} (безлимит)
                        </span>
                      </div>
                      {selectedMasters.length > 0 && (
                        <button
                          type="button"
                          disabled={isUpdatingMaster}
                          onClick={() => void handleSetMasterKeysForApp(appId, [])}
                          className="text-[11px] text-slate-400 hover:text-white px-2 py-0.5 rounded bg-slate-900 border border-slate-700 cursor-pointer disabled:opacity-50"
                        >
                          Снять все
                        </button>
                      )}
                    </div>

                    {sortedAllKeys.length === 0 ? (
                      <div className="text-[11px] text-slate-500 bg-slate-900/60 border border-dashed border-slate-800 rounded-lg px-3 py-3 text-center">
                        В реестре пока нет ключей. Создайте ключ ниже.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {[0, 1, 2].map((slotIdx) => {
                          const slotRec = selectedMasters[slotIdx];
                          const otherSelected = new Set(
                            selectedHashes.filter((h) => h !== slotRec?.keyHash)
                          );
                          const availableOptions = sortedAllKeys.filter(
                            (k) => k.keyHash === slotRec?.keyHash || !otherSelected.has(k.keyHash)
                          );

                          return (
                            <div key={slotIdx} className="space-y-1">
                              <div className="flex items-center gap-1.5">
                                <select
                                  value={slotRec?.keyHash ?? ''}
                                  disabled={isUpdatingMaster}
                                  data-testid={`admin-master-select-${appId}-${slotIdx}`}
                                  aria-label={`Мастер-ключ ${slotIdx + 1} (${appInfo.label})`}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    const next = [...selectedHashes];
                                    if (!val) {
                                      if (slotIdx < next.length) {
                                        next.splice(slotIdx, 1);
                                      }
                                    } else if (slotIdx < next.length) {
                                      next[slotIdx] = val;
                                    } else {
                                      next.push(val);
                                    }
                                    const dedup = Array.from(new Set(next)).slice(
                                      0,
                                      MAX_MASTER_KEYS_PER_APP
                                    );
                                    void handleSetMasterKeysForApp(appId, dedup);
                                  }}
                                  className="flex-1 min-w-0 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-[11px] text-white focus:outline-none focus:ring-2 focus:ring-amber-500 cursor-pointer disabled:opacity-50"
                                >
                                  <option value="">— Слот {slotIdx + 1}: не выбран —</option>
                                  {availableOptions.map((rec) => {
                                    const calcs = normalizeEnabledCalculations(
                                      rec.enabledCalculations,
                                      {
                                        subject: rec.subject,
                                        scope: rec.scope,
                                        keyCode: rec.keyCode,
                                        pairId: rec.pairId,
                                      }
                                    );
                                    const extra: string[] = [
                                      rec.keyCode.startsWith('UNI-')
                                        ? 'UNI'
                                        : SUBJECTS_INFO[rec.subject].label,
                                    ];
                                    const summary = formatCalculationsSummary(calcs);
                                    if (summary) extra.push(summary);
                                    if (!rec.active) extra.push('откл.');
                                    if (rec.archived) extra.push('архив');
                                    return (
                                      <option key={rec.keyHash} value={rec.keyHash}>
                                        {rec.ownerName} ({extra.join(' · ')})
                                      </option>
                                    );
                                  })}
                                </select>

                                {slotRec && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void copyText(`master-${appId}-${slotIdx}`, slotRec.keyCode)
                                      }
                                      title="Скопировать мастер-ключ"
                                      className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-amber-300 cursor-pointer shrink-0"
                                    >
                                      {copiedId === `master-${appId}-${slotIdx}` ? (
                                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                                      ) : (
                                        <Copy className="w-3.5 h-3.5" />
                                      )}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isUpdatingMaster}
                                      onClick={() => {
                                        const next = selectedHashes.filter(
                                          (h) => h !== slotRec.keyHash
                                        );
                                        void handleSetMasterKeysForApp(appId, next);
                                      }}
                                      title="Убрать из слота"
                                      className="p-1.5 rounded-lg bg-slate-900 hover:bg-rose-950/60 border border-slate-700 text-slate-400 hover:text-rose-300 cursor-pointer shrink-0 disabled:opacity-50"
                                    >
                                      <X className="w-3.5 h-3.5" />
                                    </button>
                                  </>
                                )}
                              </div>
                              {slotRec && (
                                <div className="flex items-center justify-between gap-2 px-1 text-[10px] text-slate-400">
                                  <span className="font-mono truncate text-amber-100/90">
                                    {maskKey(slotRec.keyCode)}
                                  </span>
                                  <span className="shrink-0">
                                    {!slotRec.active ? (
                                      <span className="text-rose-400">отключён</span>
                                    ) : slotRec.archived ? (
                                      <span className="text-sky-400">в архиве</span>
                                    ) : (
                                      <span className="text-emerald-400">активен</span>
                                    )}
                                  </span>
                                </div>
                              )}
                            </div>
                          );
                        })}
                        {limitReached && (
                          <div className="text-[10px] text-amber-300/90 pt-0.5">
                            Лимит {MAX_MASTER_KEYS_PER_APP}/{MAX_MASTER_KEYS_PER_APP} заполнен. Чтобы добавить другой ключ в «{appInfo.label}», освободите один слот.
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Форма создания лицензии (Единый ключ UNI-... или совместимый старый формат) */}
          <form
            onSubmit={handleCreateLicense}
            className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3.5"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <Plus className="w-4 h-4 text-emerald-400" />
                <span>
                  {createMode === 'unified'
                    ? 'Создать единый ключ (UNI-...) с выбором расчётов и контактами'
                    : `Создать ключ устаревшего формата (${
                        newPairSubject === 'teplofiz'
                          ? 'C- / B-'
                          : SUBJECTS_INFO[newPairSubject].label
                      })`}
                </span>
              </div>

              <div className="inline-flex items-center gap-1 bg-slate-950 border border-slate-800 p-1 rounded-xl text-xs">
                <button
                  type="button"
                  data-testid="admin-create-mode-unified"
                  onClick={() => setCreateMode('unified')}
                  className={`px-2.5 py-1 rounded-lg font-semibold transition cursor-pointer ${
                    createMode === 'unified'
                      ? 'bg-emerald-600 text-white shadow'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Единый ключ (UNI)
                </button>
                <button
                  type="button"
                  data-testid="admin-create-mode-legacy"
                  onClick={() => setCreateMode('legacy')}
                  className={`px-2.5 py-1 rounded-lg font-semibold transition cursor-pointer ${
                    createMode === 'legacy'
                      ? 'bg-slate-700 text-white shadow'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Старый формат
                </button>
              </div>
            </div>

            {createMode === 'unified' ? (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  <input
                    type="text"
                    value={newOwnerName}
                    onChange={(e) => setNewOwnerName(e.target.value)}
                    placeholder="Имя / ФИО студента *"
                    maxLength={120}
                    required
                    data-testid="admin-new-owner-input"
                    className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                  <input
                    type="text"
                    value={newOwnerTelegram}
                    onChange={(e) => setNewOwnerTelegram(e.target.value)}
                    placeholder="Telegram (@username или t.me/...)"
                    maxLength={65}
                    data-testid="admin-new-telegram-input"
                    className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                  <input
                    type="tel"
                    value={newOwnerPhone}
                    onChange={(e) => setNewOwnerPhone(e.target.value)}
                    placeholder="Телефон (+375... / +7...)"
                    maxLength={32}
                    data-testid="admin-new-phone-input"
                    className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                  <input
                    type="text"
                    value={newOwnerNotes}
                    onChange={(e) => setNewOwnerNotes(e.target.value)}
                    placeholder="Группа / заметка"
                    maxLength={300}
                    className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                {/* Пресеты и 5 независимых флагов расчётов */}
                <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-200">
                      Доступные расчёты по этому ключу (5 флагов):
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {CREATE_PRESETS.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          data-testid={`admin-create-preset-${p.id}`}
                          onClick={() => setNewEnabledCalculations(getPresetCalculations(p.id))}
                          className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-indigo-600 text-slate-200 hover:text-white border border-slate-700 text-[11px] font-semibold transition cursor-pointer"
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
                    {ALL_CALCULATION_KEYS.map((calcKey) => {
                      const def = CALCULATION_DEFINITIONS[calcKey];
                      const checked = Boolean(newEnabledCalculations[calcKey]);
                      return (
                        <label
                          key={calcKey}
                          data-testid={`admin-create-calc-${calcKey}`}
                          className={`flex items-start gap-2 px-2.5 py-2 rounded-xl border text-[11px] cursor-pointer transition ${
                            checked
                              ? 'bg-emerald-950/40 border-emerald-500/50 text-emerald-100'
                              : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:border-slate-700'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setNewEnabledCalculations((prev) => ({
                                ...prev,
                                [calcKey]: !prev[calcKey],
                              }))
                            }
                            className="mt-0.5"
                          />
                          <div className="min-w-0">
                            <div className="font-bold">{def.shortLabel}</div>
                            <div className="text-[10px] opacity-80 leading-snug">{def.label}</div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={isCreating || !newOwnerName.trim()}
                    data-testid="admin-create-pair-btn"
                    className="py-2.5 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold shadow-lg shadow-emerald-950/40 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <KeyRound className="w-4 h-4" />
                    <span>{isCreating ? 'Создание...' : 'Создать единый ключ'}</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-1 bg-slate-950 border border-slate-800 p-1 rounded-xl text-xs w-fit">
                  {SUBJECT_LIST.map((subj) => {
                    const info = SUBJECTS_INFO[subj];
                    const isSelected = newPairSubject === subj;
                    return (
                      <button
                        key={subj}
                        type="button"
                        data-testid={`admin-create-subject-${subj}`}
                        onClick={() => setNewPairSubject(subj)}
                        className={`px-2.5 py-1 rounded-lg font-semibold transition cursor-pointer ${
                          isSelected
                            ? 'bg-emerald-600 text-white shadow'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {info.label}
                      </button>
                    );
                  })}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <input
                    type="text"
                    value={newOwnerName}
                    onChange={(e) => setNewOwnerName(e.target.value)}
                    placeholder="Имя / ФИО студента (обязательно)"
                    maxLength={120}
                    required
                    data-testid="admin-new-owner-input"
                    className="bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                  <input
                    type="text"
                    value={newOwnerNotes}
                    onChange={(e) => setNewOwnerNotes(e.target.value)}
                    placeholder="Группа / заметка (необязательно)"
                    maxLength={300}
                    className="bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                  <button
                    type="submit"
                    disabled={isCreating || !newOwnerName.trim()}
                    data-testid="admin-create-pair-btn"
                    className="py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold shadow-lg shadow-emerald-950/40 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <KeyRound className="w-4 h-4" />
                    <span>
                      {isCreating
                        ? 'Создание...'
                        : `Создать (${SUBJECTS_INFO[newPairSubject].label})`}
                    </span>
                  </button>
                </div>
              </div>
            )}

            {/* Карточка только что созданного ключа */}
            {lastCreatedPair && (
              <div
                data-testid="admin-created-pair-card"
                className="mt-3 bg-emerald-950/40 border border-emerald-500/50 rounded-xl p-4 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold text-emerald-300 flex items-center gap-1.5 flex-wrap">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>
                      {lastCreatedPair.basementCode
                        ? `Созданы ключи для «${lastCreatedPair.ownerName}»`
                        : `Создан ${lastCreatedPair.isUnified ? 'единый ключ' : 'ключ'} для «${lastCreatedPair.ownerName}»`}{' '}
                      ({lastCreatedPair.mode === 'cloud' ? 'Firebase' : 'локально'}):
                    </span>
                    {lastCreatedPair.enabledCalculations ? (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-200 border border-emerald-500/40">
                        {formatCalculationsSummary(lastCreatedPair.enabledCalculations)}
                      </span>
                    ) : (
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${getSubjectBadgeClasses(
                          lastCreatedPair.subject
                        )}`}
                      >
                        {SUBJECTS_INFO[lastCreatedPair.subject].label}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const txt = lastCreatedPair.basementCode
                          ? `Предмет: ${SUBJECTS_INFO[lastCreatedPair.subject].label}\nПользователь: ${lastCreatedPair.ownerName}\nКлюч 1: ${lastCreatedPair.cipherCode}\nКлюч 2: ${lastCreatedPair.basementCode}`
                          : `Пользователь: ${lastCreatedPair.ownerName}\nКлюч: ${lastCreatedPair.cipherCode}${
                              lastCreatedPair.enabledCalculations
                                ? `\nДоступ: ${formatCalculationsSummary(lastCreatedPair.enabledCalculations)}`
                                : ''
                            }`;
                        void copyText('new-both', txt);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      {copiedId === 'new-both' ? (
                        <Check className="w-3 h-3" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      <span>
                        {copiedId === 'new-both'
                          ? 'Скопировано'
                          : lastCreatedPair.basementCode
                          ? 'Скопировать оба'
                          : 'Скопировать ключ'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setLastCreatedPair(null)}
                      className="text-slate-400 hover:text-white cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <div
                  className={`grid grid-cols-1 ${
                    lastCreatedPair.basementCode ? 'sm:grid-cols-2' : ''
                  } gap-2 text-xs`}
                >
                  <div className="bg-slate-950/80 border border-slate-800 rounded-lg px-3 py-2 flex items-center justify-between gap-2">
                    <div>
                      <span className="text-slate-400 text-[10px] block">
                        {lastCreatedPair.isUnified
                          ? 'Единый ключ (UNI-...):'
                          : lastCreatedPair.subject === 'teplofiz'
                          ? 'Ключ на шифр (C-...):'
                          : lastCreatedPair.subject === 'tgu'
                          ? 'Единый ключ ТГУ:'
                          : 'Ключ 1 (E-...):'}
                      </span>
                      <span className="font-mono font-bold text-white">
                        {lastCreatedPair.cipherCode}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void copyText('new-c', lastCreatedPair.cipherCode)}
                      className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                    >
                      {copiedId === 'new-c' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                  {lastCreatedPair.basementCode && (
                    <div className="bg-slate-950/80 border border-slate-800 rounded-lg px-3 py-2 flex items-center justify-between gap-2">
                      <div>
                        <span className="text-slate-400 text-[10px] block">
                          {lastCreatedPair.subject === 'teplofiz'
                            ? 'Ключ на подвал (B-...):'
                            : 'Ключ 2 (E-...):'}
                        </span>
                        <span className="font-mono font-bold text-white">
                          {lastCreatedPair.basementCode}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void copyText('new-b', lastCreatedPair.basementCode!)}
                        className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                      >
                        {copiedId === 'new-b' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </form>

          {/* Переключатель Основные / Архив + фильтр по приложению + поиск по имени, контактам и ключу */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1 bg-slate-900 border border-slate-800 p-1 rounded-xl text-xs">
                <button
                  type="button"
                  onClick={() => setArchiveView('main')}
                  data-testid="admin-view-main-btn"
                  className={`px-3 py-1.5 rounded-lg font-semibold transition flex items-center gap-1.5 cursor-pointer ${
                    archiveView === 'main'
                      ? 'bg-blue-600 text-white shadow'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>Основные</span>
                  <span
                    className={`text-[10px] font-mono px-1.5 py-0.2 rounded ${
                      archiveView === 'main' ? 'bg-blue-500/50 text-white' : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {pairCounts.main}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setArchiveView('archive')}
                  data-testid="admin-view-archive-btn"
                  className={`px-3 py-1.5 rounded-lg font-semibold transition flex items-center gap-1.5 cursor-pointer ${
                    archiveView === 'archive'
                      ? 'bg-slate-700 text-white shadow'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Archive className="w-3.5 h-3.5" />
                  <span>Архив</span>
                  <span
                    className={`text-[10px] font-mono px-1.5 py-0.2 rounded ${
                      archiveView === 'archive'
                        ? 'bg-slate-600 text-white'
                        : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {pairCounts.archived}
                  </span>
                </button>
              </div>

              <div className="inline-flex flex-wrap items-center gap-1 bg-slate-900 border border-slate-800 p-1 rounded-xl text-xs">
                <button
                  type="button"
                  data-testid="admin-app-filter-all"
                  onClick={() => setAppFilter('all')}
                  className={`px-2.5 py-1 rounded-lg font-medium transition cursor-pointer ${
                    appFilter === 'all'
                      ? 'bg-slate-700 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Все приложения
                </button>
                {APP_LIST.map((appId) => (
                  <button
                    key={appId}
                    type="button"
                    data-testid={`admin-app-filter-${appId}`}
                    onClick={() => setAppFilter(appId)}
                    className={`px-2.5 py-1 rounded-lg font-medium transition flex items-center gap-1.5 cursor-pointer ${
                      appFilter === appId
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <span>{APP_DEFINITIONS[appId].label}</span>
                    <span className="text-[10px] font-mono opacity-80">
                      {pairCounts.byApp[appId]}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={
                    archiveView === 'archive'
                      ? 'Поиск в архиве по имени, Telegram, телефону, ключу...'
                      : 'Поиск по имени, Telegram, телефону, ключу, шифру или заметке...'
                  }
                  className="w-full bg-slate-900 border border-slate-800 rounded-xl pl-9 pr-3.5 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div className="flex flex-wrap items-center gap-1 bg-slate-900 border border-slate-800 p-1 rounded-xl text-xs shrink-0">
                {(
                  [
                    { id: 'all', label: 'Все' },
                    { id: 'active', label: 'Активные' },
                    { id: 'disabled', label: 'Отключённые' },
                    { id: 'locked', label: 'С фиксацией' },
                    {
                      id: 'with_requests',
                      label: `С запросами (${pairCounts.withRequests})`,
                    },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    data-testid={`admin-status-filter-${f.id}`}
                    onClick={() => setStatusFilter(f.id)}
                    className={`px-2.5 py-1 rounded-lg font-medium transition cursor-pointer ${
                      statusFilter === f.id
                        ? f.id === 'with_requests'
                          ? 'bg-sky-600 text-white'
                          : 'bg-blue-600 text-white'
                        : f.id === 'with_requests' && pairCounts.withRequests > 0
                        ? 'text-sky-300 hover:text-white bg-sky-950/40'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {archiveView === 'archive' && (
              <div className="flex items-center justify-between gap-2 bg-slate-900/90 border border-slate-700/80 rounded-xl px-3.5 py-2 text-xs text-slate-300">
                <div className="flex items-center gap-2">
                  <Archive className="w-4 h-4 text-sky-400 shrink-0" />
                  <span>
                    Архив скрывает лицензии из основного списка. <b>Ключи не отключаются</b> — вы можете редактировать права и контакты или вернуть запись обратно.
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Список лицензий */}
          {isLoadingCloud ? (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-10 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
              <RefreshCw className="w-4 h-4 animate-spin" />
              <span>Загрузка лицензий из Firebase...</span>
            </div>
          ) : pairGroups.length === 0 ? (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-10 text-center text-xs text-slate-400 space-y-2">
              <p>
                {archiveView === 'archive'
                  ? pairCounts.archived === 0
                    ? 'Архив пуст. Нажмите «В архив» на любой записи, чтобы скрыть её без отключения.'
                    : 'В архиве ничего не найдено по текущему фильтру.'
                  : 'Лицензий пока нет или ничего не найдено по фильтру.'}
              </p>
              {archiveView === 'main' && isCloudAdmin && records.length === 0 && (
                <p className="text-slate-500">
                  Создайте первый ключ выше или нажмите «Импорт 10 встроенных ключей».
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {pairGroups.map((group) => {
                const pairItems = [group.cipher, group.basement].filter(
                  Boolean
                ) as ManagedLicenseRecord[];
                const allActive = pairItems.length > 0 && pairItems.every((i) => i.active);
                const isConfirmingDel = confirmDeletePairId === group.pairId;
                const isRenaming = renamingPairId === group.pairId;
                const hasThermophysics = hasAnyAccessForApp(
                  group.enabledCalculations,
                  group.masterApps,
                  'thermophysics',
                  group.isMaster,
                  group.subject
                );
                const isSingleCard =
                  group.isUnified || !group.basement;
                const coveredApps = getAppsCoveredByLicense(
                  group.enabledCalculations,
                  group.masterApps
                );
                const tgHref = getSafeLicenseTelegramUrl(group.telegram);
                const telHref = getSafeTelHref(group.phone);

                const renderScopeCard = (scope: LicenseScope, rec?: ManagedLicenseRecord) => {
                  if (!rec) {
                    return (
                      <div className="bg-slate-950/40 border border-dashed border-slate-800 rounded-xl p-3 text-xs text-slate-500 flex items-center justify-center">
                        Нет ключа ({scope === 'cipher' ? 'Основной' : 'Дополнительный'})
                      </div>
                    );
                  }
                  const isRevealed = Boolean(revealedKeys[rec.keyHash]);
                  const isBusy = busyHash !== null && busyHash.includes(rec.keyHash);
                  const recCalcs = normalizeEnabledCalculations(rec.enabledCalculations, {
                    subject: rec.subject,
                    scope: rec.scope,
                    keyCode: rec.keyCode,
                    pairId: rec.pairId,
                  });
                  const recMasterApps = normalizeMasterApps(rec.masterApps, rec.isMaster, rec.subject);
                  const recSupportsTf =
                    recCalcs.thermophysics_1 ||
                    recCalcs.thermophysics_2 ||
                    recMasterApps.includes('thermophysics') ||
                    rec.subject === 'teplofiz';
                  const recSupportsTgu =
                    recCalcs.tgu_1 || recMasterApps.includes('tgu') || rec.subject === 'tgu';

                  return (
                    <div
                      className={`bg-slate-950/75 border rounded-xl p-3.5 space-y-2.5 transition ${
                        rec.active ? 'border-slate-800' : 'border-rose-900/60 opacity-75'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-xs font-bold text-white">
                          {group.isUnified
                            ? 'Единый ключ доступа (UNI-...)'
                            : rec.subject === 'teplofiz'
                            ? scope === 'cipher'
                              ? '1. Ключ на шифр'
                              : '2. Ключ на подвал'
                            : rec.subject === 'tgu'
                            ? 'Ключ ТГУ'
                            : scope === 'cipher'
                            ? '1. Ключ Экологии'
                            : '2. Ключ Экологии'}
                        </span>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {recMasterApps.map((mApp) => (
                            <span
                              key={mApp}
                              className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-200 border border-amber-400/50"
                            >
                              <Crown className="w-2.5 h-2.5" />
                              <span>МАСТЕР: {APP_DEFINITIONS[mApp].shortLabel}</span>
                            </span>
                          ))}
                          <span
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                              rec.active
                                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                : 'bg-rose-500/15 text-rose-300 border-rose-500/40'
                            }`}
                          >
                            {rec.active ? 'Активна' : 'Отключена'}
                          </span>
                          <span
                            className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${
                              rec.activated
                                ? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                                : 'bg-slate-800 text-slate-400 border-slate-700'
                            }`}
                          >
                            {rec.activated ? 'Активирована' : 'Не вводился'}
                          </span>
                          {rec.adminRevision > 0 && (
                            <span
                              className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-300 border border-indigo-500/30"
                              title="Количество правок администратора"
                            >
                              rev.{rec.adminRevision}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Код ключа */}
                      <div className="flex items-center justify-between gap-2 bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5">
                        <span className="font-mono text-xs text-slate-100 truncate">
                          {isRevealed ? rec.keyCode : maskKey(rec.keyCode)}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setRevealedKeys((prev) => ({
                                ...prev,
                                [rec.keyHash]: !prev[rec.keyHash],
                              }))
                            }
                            title={isRevealed ? 'Скрыть ключ' : 'Показать ключ'}
                            className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
                          >
                            {isRevealed ? (
                              <EyeOff className="w-3.5 h-3.5" />
                            ) : (
                              <Eye className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => void copyText(rec.keyHash, rec.keyCode)}
                            title="Скопировать ключ"
                            className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
                          >
                            {copiedId === rec.keyHash ? (
                              <Check className="w-3.5 h-3.5 text-emerald-400" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </div>

                      {/* Быстрое переключение 5 гранулярных флагов расчётов */}
                      <div className="space-y-1">
                        <div className="text-[10px] text-slate-400">
                          Доступные расчёты (нажмите для вкл./откл.):
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {ALL_CALCULATION_KEYS.map((calcKey) => {
                            const enabled = Boolean(recCalcs[calcKey]);
                            return (
                              <button
                                key={calcKey}
                                type="button"
                                disabled={isBusy}
                                data-testid={`admin-calc-chip-${rec.keyHash}-${calcKey}`}
                                onClick={() => void handleToggleCalculationFlag(rec, calcKey)}
                                title={`${CALCULATION_DEFINITIONS[calcKey].label} — нажмите, чтобы ${
                                  enabled ? 'отключить' : 'включить'
                                }`}
                                className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition cursor-pointer disabled:opacity-50 ${
                                  enabled
                                    ? 'bg-emerald-500/20 text-emerald-200 border-emerald-500/50 hover:bg-emerald-500/30'
                                    : 'bg-slate-900 text-slate-500 border-slate-800 hover:border-slate-600 hover:text-slate-300'
                                }`}
                              >
                                {enabled ? '✓ ' : ''}
                                {CALCULATION_DEFINITIONS[calcKey].shortLabel}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Статус фиксации / мастер-доступа */}
                      <div className="text-[11px] bg-slate-900/60 border border-slate-800/80 rounded-lg px-2.5 py-1.5 space-y-0.5">
                        {recMasterApps.length > 0 ? (
                          <div className="text-amber-300 font-semibold flex items-center gap-1 flex-wrap">
                            <Crown className="w-3 h-3 shrink-0" />
                            <span>
                              Мастер-ключ для:{' '}
                              {recMasterApps.map((a) => APP_DEFINITIONS[a].label).join(', ')}
                            </span>
                          </div>
                        ) : rec.locked ? (
                          <>
                            <div className="text-amber-300 font-semibold flex items-center gap-1">
                              <Lock className="w-3 h-3 shrink-0" />
                              <span>
                                {recSupportsTgu && !recSupportsTf
                                  ? 'Вариант расчёта зафиксирован'
                                  : scope === 'cipher'
                                  ? 'Шифр / вариант зафиксирован'
                                  : 'Подвал зафиксирован'}
                              </span>
                            </div>
                            <div className="font-mono text-slate-200 break-words">
                              {rec.rawCipherPreview ||
                                (scope === 'cipher'
                                  ? isTguSnapshot(rec.cipherSnapshot)
                                    ? formatTguVariantPreview(rec.cipherSnapshot)
                                    : rec.cipherSnapshot?.rawCipher || 'Сохранённый расчёт'
                                  : formatBasementPreview(rec.basementOverrides))}
                            </div>
                          </>
                        ) : (
                          <div className="text-slate-400">
                            {recSupportsTgu || recSupportsTf
                              ? 'Вариант / шифр ещё не зафиксирован'
                              : `Доступ: ${formatCalculationsSummary(recCalcs)}`}
                          </div>
                        )}
                        {rec.updatedAt && (
                          <div className="text-[10px] text-slate-500">
                            Обновлено: {formatDateShort(rec.updatedAt)}
                          </div>
                        )}
                      </div>

                      {/* Кнопки управления ключом */}
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          data-testid={`admin-perm-btn-${rec.keyHash}`}
                          onClick={() => setPermissionsRecord(rec)}
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/35 text-emerald-200 border border-emerald-500/40 text-[11px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <ShieldCheck className="w-3 h-3" />
                          <span>Права и контакты</span>
                        </button>

                        {recSupportsTf && onLoadIntoWorkspace && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              onLoadIntoWorkspace({
                                ownerName: group.ownerName,
                                pairId: group.pairId,
                                mode: activeMode,
                                cipherRecord: group.cipher,
                                basementRecord: group.basement,
                                initialTab: scope === 'basement' ? 'basement' : 'task',
                              })
                            }
                            title="Открыть расчёт пользователя в основном калькуляторе"
                            className="px-2.5 py-1.5 rounded-lg bg-sky-600/20 hover:bg-sky-600/35 text-sky-200 border border-sky-500/40 text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <FolderInput className="w-3 h-3" />
                            <span>Загрузить себе</span>
                          </button>
                        )}
                        {(recSupportsTf || recSupportsTgu) && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => openParamEditor(rec)}
                            data-testid={`admin-edit-btn-${scope}`}
                            className="px-2.5 py-1.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/35 text-indigo-200 border border-indigo-500/40 text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <Sliders className="w-3 h-3" />
                            <span>Параметры</span>
                          </button>
                        )}

                        {/* Независимые кнопки Мастер для 3 приложений */}
                        <div className="inline-flex items-center gap-1 bg-slate-900 border border-slate-800 rounded-lg p-0.5">
                          {APP_LIST.map((appId) => {
                            const activeHere = isMasterForApp(
                              rec.masterApps,
                              appId,
                              rec.isMaster,
                              rec.subject
                            );
                            return (
                              <button
                                key={appId}
                                type="button"
                                disabled={isUpdatingMaster || isBusy}
                                data-testid={`admin-master-toggle-${rec.keyHash}-${appId}`}
                                onClick={() => void handleToggleMasterKeyForApp(rec, appId)}
                                title={
                                  activeHere
                                    ? `Снять мастер-статус для «${APP_DEFINITIONS[appId].label}»`
                                    : `Назначить мастер-ключом для «${APP_DEFINITIONS[appId].label}» (до 3 на приложение)`
                                }
                                className={`px-2 py-1 rounded text-[10px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50 transition ${
                                  activeHere
                                    ? 'bg-amber-500/30 text-amber-200 border border-amber-400/60'
                                    : 'text-slate-400 hover:text-amber-200 hover:bg-slate-800'
                                }`}
                              >
                                <Crown className="w-2.5 h-2.5" />
                                <span>{APP_DEFINITIONS[appId].shortLabel}</span>
                              </button>
                            );
                          })}
                        </div>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleToggleActive([rec], !rec.active)}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border flex items-center gap-1 cursor-pointer disabled:opacity-50 ${
                            rec.active
                              ? 'bg-rose-950/40 hover:bg-rose-900/50 text-rose-300 border-rose-700/50'
                              : 'bg-emerald-950/40 hover:bg-emerald-900/50 text-emerald-300 border-emerald-700/50'
                          }`}
                        >
                          <Power className="w-3 h-3" />
                          <span>{rec.active ? 'Откл.' : 'Вкл.'}</span>
                        </button>
                        {(recSupportsTf || recSupportsTgu) && rec.locked && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleUnlockCipherForRecord(rec)}
                            title="Снять фиксацию варианта"
                            className="px-2 py-1.5 rounded-lg bg-amber-950/40 hover:bg-amber-900/50 text-amber-300 border border-amber-700/50 text-[11px] font-medium flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Снять фиксацию</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                };

                const groupRequests = pendingRequestsByPairId.get(group.pairId) || [];
                const hasPendingRequests = groupRequests.length > 0;
                const groupHistory = historyByPairId.get(group.pairId) || [];
                const isHistoryExpanded = Boolean(expandedHistoryPairIds[group.pairId]);

                return (
                  <div
                    key={group.pairId}
                    data-testid={`license-group-${group.pairId}`}
                    className={`rounded-2xl p-4 space-y-3 border transition ${
                      hasPendingRequests
                        ? 'bg-sky-950/20 border-sky-400 ring-2 ring-sky-500/35'
                        : group.isMaster
                        ? 'bg-amber-950/15 border-amber-500/60 ring-1 ring-amber-500/20'
                        : group.archived
                        ? 'bg-slate-900/80 border-slate-700/80'
                        : 'bg-slate-900 border-slate-800'
                    }`}
                  >
                    {/* Заголовок карточки пользователя */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-slate-800">
                      {isRenaming ? (
                        <div className="flex flex-wrap items-center gap-2 flex-1">
                          <input
                            type="text"
                            value={renameValue}
                            onChange={(e) => setRenameValue(e.target.value)}
                            className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1 text-xs text-white"
                            placeholder="Имя"
                          />
                          <input
                            type="text"
                            value={renameTelegram}
                            onChange={(e) => setRenameTelegram(e.target.value)}
                            className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1 text-xs text-white"
                            placeholder="Telegram (@...)"
                          />
                          <input
                            type="tel"
                            value={renamePhone}
                            onChange={(e) => setRenamePhone(e.target.value)}
                            className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1 text-xs text-white"
                            placeholder="Телефон"
                          />
                          <input
                            type="text"
                            value={renameNotes}
                            onChange={(e) => setRenameNotes(e.target.value)}
                            className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1 text-xs text-white"
                            placeholder="Заметка / группа"
                          />
                          <button
                            type="button"
                            onClick={() => void handleSaveRename(group)}
                            className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
                          >
                            Сохранить
                          </button>
                          <button
                            type="button"
                            onClick={() => setRenamingPairId(null)}
                            className="px-2 py-1 rounded-lg bg-slate-800 text-slate-300 text-xs cursor-pointer"
                          >
                            Отмена
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 flex-wrap min-w-0">
                          <UserCheck className="w-4 h-4 text-blue-400 shrink-0" />
                          {coveredApps.length > 0 ? (
                            coveredApps.map((appId) => (
                              <span
                                key={appId}
                                className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${getAppBadgeClasses(
                                  appId
                                )}`}
                              >
                                {APP_DEFINITIONS[appId].shortLabel}
                              </span>
                            ))
                          ) : (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded border bg-slate-800 text-slate-400 border-slate-700">
                              Нет прав
                            </span>
                          )}
                          <span className="text-sm font-bold text-white truncate">
                            {group.ownerName}
                          </span>
                          {group.notes && (
                            <span className="text-xs text-slate-400 truncate">({group.notes})</span>
                          )}
                          {group.telegram && (
                            tgHref ? (
                              <a
                                href={tgHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-md bg-sky-950/60 text-sky-300 border border-sky-500/30 hover:text-sky-200"
                              >
                                <AtSign className="w-3 h-3" />
                                <span>{group.telegram.replace(/^@/, '')}</span>
                              </a>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-md bg-slate-800 text-slate-300">
                                <AtSign className="w-3 h-3" />
                                <span>{group.telegram}</span>
                              </span>
                            )
                          )}
                          {group.phone && (
                            telHref ? (
                              <a
                                href={telHref}
                                className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-md bg-emerald-950/60 text-emerald-300 border border-emerald-500/30 hover:text-emerald-200"
                              >
                                <Phone className="w-3 h-3" />
                                <span>{group.phone}</span>
                              </a>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-md bg-slate-800 text-slate-300">
                                <Phone className="w-3 h-3" />
                                <span>{group.phone}</span>
                              </span>
                            )
                          )}
                          {hasPendingRequests && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-2 py-0.5 rounded bg-sky-500 text-slate-950 animate-pulse">
                              <BellRing className="w-3 h-3" />
                              <span>ЗАПРОС НА ИЗМЕНЕНИЕ ({groupRequests.length})</span>
                            </span>
                          )}
                          {group.masterApps.length > 0 && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-200 border border-amber-400/50">
                              <Crown className="w-3 h-3 text-amber-300" />
                              <span>
                                МАСТЕР ({group.masterApps.map((a) => APP_DEFINITIONS[a].shortLabel).join(', ')})
                              </span>
                            </span>
                          )}
                          {group.archived && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-800 text-sky-300 border border-slate-600">
                              <Archive className="w-2.5 h-2.5" />
                              <span>в архиве · работает</span>
                            </span>
                          )}
                          {group.isBuiltIn && (
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700">
                              встроенный
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingPairId(group.pairId);
                              setRenameValue(group.ownerName);
                              setRenameNotes(group.notes);
                              setRenameTelegram(group.telegram);
                              setRenamePhone(group.phone);
                            }}
                            title="Изменить имя, контакты и заметку"
                            className="p-1 text-slate-500 hover:text-slate-200 cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {hasThermophysics && onLoadIntoWorkspace && (group.cipher || group.basement) && (
                          <button
                            type="button"
                            data-testid={`admin-load-pair-${group.pairId}`}
                            onClick={() =>
                              onLoadIntoWorkspace({
                                ownerName: group.ownerName,
                                pairId: group.pairId,
                                mode: activeMode,
                                cipherRecord: group.cipher,
                                basementRecord: group.basement,
                                initialTab: group.cipher ? 'task' : 'basement',
                              })
                            }
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border flex items-center gap-1.5 cursor-pointer transition ${
                              activeWorkspaceEditPairId === group.pairId
                                ? 'bg-sky-500 text-white border-sky-400 shadow'
                                : 'bg-sky-600/25 hover:bg-sky-600/40 text-sky-200 border-sky-500/50'
                            }`}
                          >
                            <FolderInput className="w-3.5 h-3.5" />
                            <span>
                              {activeWorkspaceEditPairId === group.pairId
                                ? 'Открыт в калькуляторе'
                                : 'Загрузить расчёт себе'}
                            </span>
                          </button>
                        )}
                        {group.cipher && group.basement && (
                          <button
                            type="button"
                            onClick={() =>
                              void copyText(
                                `pair-${group.pairId}`,
                                `Пользователь: ${group.ownerName}\nКлюч 1: ${group.cipher!.keyCode}\nКлюч 2: ${group.basement!.keyCode}`
                              )
                            }
                            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                          >
                            {copiedId === `pair-${group.pairId}` ? (
                              <Check className="w-3 h-3 text-emerald-400" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            <span>Оба ключа</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busyHash === `arch-${group.pairId}`}
                          data-testid={`admin-archive-pair-${group.pairId}`}
                          onClick={() => void handleToggleArchivePair(group, !group.archived)}
                          title={
                            group.archived
                              ? 'Вернуть из архива в основной список'
                              : 'Убрать в архив (ключи НЕ отключаются)'
                          }
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border flex items-center gap-1 cursor-pointer transition disabled:opacity-50 ${
                            group.archived
                              ? 'bg-sky-950/50 hover:bg-sky-900/60 text-sky-200 border-sky-500/40'
                              : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700'
                          }`}
                        >
                          {group.archived ? (
                            <>
                              <ArchiveRestore className="w-3 h-3" />
                              <span>Из архива</span>
                            </>
                          ) : (
                            <>
                              <Archive className="w-3 h-3" />
                              <span>В архив</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleToggleActive(pairItems, !allActive)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border cursor-pointer ${
                            allActive
                              ? 'bg-slate-800 hover:bg-rose-950/60 text-rose-300 border-slate-700'
                              : 'bg-slate-800 hover:bg-emerald-950/60 text-emerald-300 border-slate-700'
                          }`}
                        >
                          {pairItems.length === 1
                            ? allActive
                              ? 'Откл.'
                              : 'Вкл.'
                            : allActive
                            ? 'Откл. обе'
                            : 'Вкл. обе'}
                        </button>
                        {!isConfirmingDel ? (
                          <button
                            type="button"
                            onClick={() => setConfirmDeletePairId(group.pairId)}
                            className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-950/70 text-slate-400 hover:text-rose-300 border border-slate-700 cursor-pointer"
                            title="Удалить лицензию"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        ) : (
                          <div className="flex items-center gap-1 bg-rose-950/70 border border-rose-500/50 rounded-lg px-2 py-0.5 text-[11px]">
                            <span className="text-rose-200">Удалить?</span>
                            <button
                              type="button"
                              onClick={() => void handleDeletePair(group)}
                              className="text-rose-300 font-bold hover:text-white px-1 cursor-pointer"
                            >
                              Да
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeletePairId(null)}
                              className="text-slate-300 hover:text-white px-1 cursor-pointer"
                            >
                              Нет
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Баннер активных запросов на изменение прямо внутри карточки лицензии */}
                    {hasPendingRequests && (
                      <div
                        data-testid={`license-pending-requests-${group.pairId}`}
                        className="bg-sky-950/45 border border-sky-400/60 rounded-xl p-3.5 space-y-2.5"
                      >
                        {groupRequests.map((req) => {
                          const targetRec = group.cipher || group.basement;
                          return (
                            <div
                              key={req.id}
                              className="bg-slate-950/70 border border-sky-500/40 rounded-xl p-3 space-y-2"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-2 text-xs">
                                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-sky-500/20 text-sky-200 border border-sky-500/40">
                                    {req.status === 'in_progress' ? 'В работе' : 'Новый запрос'}
                                  </span>
                                  <span className="font-bold text-white">{req.requesterName}</span>
                                  {req.createdAt && (
                                    <span className="text-[11px] text-slate-400">
                                      {formatDateShort(req.createdAt)}
                                    </span>
                                  )}
                                  {req.telegram && (
                                    <span className="text-[11px] text-sky-300 font-mono">
                                      {req.telegram}
                                    </span>
                                  )}
                                  {req.phone && (
                                    <span className="text-[11px] text-emerald-300 font-mono">
                                      {req.phone}
                                    </span>
                                  )}
                                </div>

                                <div className="flex flex-wrap items-center gap-1.5">
                                  {targetRec && (
                                    <>
                                      <button
                                        type="button"
                                        data-testid={`license-apply-request-${req.id}`}
                                        disabled={busyHash === targetRec.keyHash}
                                        onClick={() => void handleApplyChangeRequest(req, targetRec)}
                                        className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                                      >
                                        <Wand2 className="w-3 h-3" />
                                        <span>Применить изменения</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => openParamEditorWithRequest(targetRec, req)}
                                        className="px-2.5 py-1 rounded-lg bg-indigo-600/30 hover:bg-indigo-600/50 text-indigo-100 border border-indigo-400/50 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                                      >
                                        <Sliders className="w-3 h-3" />
                                        <span>Открыть в редакторе</span>
                                      </button>
                                    </>
                                  )}
                                  {req.status === 'new' && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleUpdateRequestStatus(
                                          req.id,
                                          'in_progress',
                                          req.adminComment || ''
                                        )
                                      }
                                      className="px-2 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/35 text-amber-200 border border-amber-500/40 text-[11px] font-medium cursor-pointer"
                                    >
                                      В работу
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleUpdateRequestStatus(
                                        req.id,
                                        'rejected',
                                        req.adminComment || 'Отклонено администратором'
                                      )
                                    }
                                    className="px-2 py-1 rounded-lg bg-rose-950/60 hover:bg-rose-900/60 text-rose-200 border border-rose-500/40 text-[11px] font-medium cursor-pointer"
                                  >
                                    Отклонить
                                  </button>
                                </div>
                              </div>

                              {req.requestedChanges && req.requestedChanges.length > 0 && (
                                <div className="space-y-1">
                                  {req.requestedChanges.map((item, idx) => (
                                    <div
                                      key={`${item.fieldKey}_${idx}`}
                                      className="flex flex-wrap items-center gap-1.5 text-xs bg-slate-900/90 border border-slate-800 rounded-lg px-2.5 py-1.5"
                                    >
                                      <span className="font-semibold text-sky-200">
                                        {item.fieldLabel}:
                                      </span>
                                      {item.currentValue && (
                                        <>
                                          <span className="text-slate-400 line-through">
                                            {item.currentValue}
                                          </span>
                                          <ArrowRight className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                                        </>
                                      )}
                                      <span className="text-emerald-300 font-bold">
                                        {item.targetValue}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              )}

                              {req.requestedCalculations.length > 0 && (
                                <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                                  <span className="text-slate-400">Открыть расчёты:</span>
                                  {req.requestedCalculations.map((ck) => (
                                    <span
                                      key={ck}
                                      className="px-2 py-0.5 rounded bg-slate-800 text-slate-200 border border-slate-700 font-semibold"
                                    >
                                      {CALCULATION_DEFINITIONS[ck].shortLabel}
                                    </span>
                                  ))}
                                </div>
                              )}

                              {req.message && (
                                <div className="text-xs text-slate-300 bg-slate-900/60 rounded-lg px-2.5 py-1.5 border border-slate-800/80 whitespace-pre-wrap">
                                  {req.message}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Карточки ключей */}
                    {isSingleCard ? (
                      <div className="grid grid-cols-1 gap-3">
                        {renderScopeCard(
                          group.cipher ? 'cipher' : 'basement',
                          group.cipher || group.basement
                        )}
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                        {renderScopeCard('cipher', group.cipher)}
                        {renderScopeCard('basement', group.basement)}
                      </div>
                    )}

                    {/* Компактная история изменений внутри карточки лицензии */}
                    {groupHistory.length > 0 && (
                      <div className="border-t border-slate-800/90 pt-2">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedHistoryPairIds((prev) => ({
                              ...prev,
                              [group.pairId]: !prev[group.pairId],
                            }))
                          }
                          className="w-full flex items-center justify-between text-[11px] text-slate-400 hover:text-slate-200 py-1 cursor-pointer"
                        >
                          <span className="flex items-center gap-1.5 font-semibold">
                            <History className="w-3.5 h-3.5 text-emerald-400" />
                            <span>История изменений ({groupHistory.length})</span>
                          </span>
                          <span className="flex items-center gap-1">
                            <span>{isHistoryExpanded ? 'Скрыть' : 'Показать'}</span>
                            {isHistoryExpanded ? (
                              <ChevronUp className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                          </span>
                        </button>

                        {isHistoryExpanded && (
                          <div className="mt-2 space-y-1.5">
                            {groupHistory.slice(0, 6).map((entry) => (
                              <div
                                key={entry.id}
                                className="bg-slate-950/75 border border-slate-800 rounded-xl px-3 py-2 text-[11px] space-y-1"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2 text-slate-400">
                                  <span className="font-semibold text-emerald-300">
                                    {HISTORY_ACTION_LABELS[entry.actionType]}
                                  </span>
                                  <span>
                                    {formatDateShort(entry.createdAt)} · {entry.changedBy}
                                  </span>
                                </div>
                                {entry.changes.map((d, idx) => (
                                  <div
                                    key={`${entry.id}_d_${idx}`}
                                    className="flex flex-wrap items-center gap-1.5 text-slate-200"
                                  >
                                    <span className="font-medium text-slate-300">
                                      {d.fieldLabel}:
                                    </span>
                                    <span className="text-slate-400">{d.oldValue}</span>
                                    <ArrowRight className="w-3 h-3 text-emerald-400 shrink-0" />
                                    <span className="text-emerald-300 font-semibold">
                                      {d.newValue}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}


      {/* =====================================================================
          МОДАЛЬНОЕ ОКНО ПОЛНОГО РЕДАКТИРОВАНИЯ ПАРАМЕТРОВ ПОЛЬЗОВАТЕЛЯ
         ===================================================================== */}
      {editingRecord && (editingIsTgu || editorPreviewCalc) && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/85 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
            {/* Шапка модалки */}
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2 flex-wrap">
                  <Sliders className="w-4 h-4 text-indigo-400" />
                  <span>
                    Редактирование параметров (
                    {editingIsTgu
                      ? 'ТГУ'
                      : editingRecord.scope === 'cipher'
                      ? 'Шифр'
                      : 'Подвал'}
                    ) — {editingRecord.ownerName}
                  </span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Ключ: <span className="font-mono text-slate-200">{editingRecord.keyCode}</span>.{' '}
                  {isCloudAdmin
                    ? 'После сохранения изменения автоматически применятся у пользователя без нового ключа.'
                    : 'Локальный режим: войдите через Google для отправки другому пользователю.'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {editingRecord.scope === 'cipher' && (
                  <div className="inline-flex items-center gap-1 bg-slate-950 border border-slate-800 p-1 rounded-xl text-[11px]">
                    <button
                      type="button"
                      onClick={() => setEditingIsTgu(true)}
                      className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                        editingIsTgu
                          ? 'bg-orange-600 text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      ТГУ
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingIsTgu(false)}
                      className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                        !editingIsTgu
                          ? 'bg-sky-600 text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Теплофизика
                    </button>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setEditingRecord(null);
                    setEditingFromRequestId(null);
                  }}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Тело модалки */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {editingIsTgu ? (
                <div className="space-y-4 text-xs" data-testid="admin-tgu-editor">
                  <div className="bg-orange-950/30 border border-orange-500/40 rounded-xl p-3 text-orange-100">
                    <div className="font-bold text-orange-200">
                      Текущий вариант ТГУ: {formatTguVariantPreview(editingTguInput)}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-slate-400 font-medium block">
                        Топливо / шифр (Табл. 1 и 2)
                      </label>
                      <select
                        value={editingTguInput.fuelCode}
                        data-testid="admin-tgu-fuel-select"
                        onChange={(e) => {
                          const code = e.target.value;
                          const fuel = TGU_FUEL_VARIANTS.find((f) => f.code === code);
                          setEditingTguInput((prev) => {
                            let nextBoiler = prev.boilerId;
                            const curBoiler = TGU_BOILERS_CATALOG.find(
                              (b) => b.id === prev.boilerId
                            );
                            if (
                              fuel &&
                              curBoiler &&
                              !curBoiler.allowedFuels.includes(fuel.category)
                            ) {
                              const compat = TGU_BOILERS_CATALOG.find((b) =>
                                b.allowedFuels.includes(fuel.category)
                              );
                              if (compat) nextBoiler = compat.id;
                            }
                            return { ...prev, fuelCode: code, boilerId: nextBoiler };
                          });
                        }}
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-white"
                      >
                        {TGU_FUEL_VARIANTS.map((f) => (
                          <option key={f.code} value={f.code}>
                            {f.code} — {f.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-slate-400 font-medium block">Котлоагрегат</label>
                      <select
                        value={editingTguInput.boilerId}
                        data-testid="admin-tgu-boiler-select"
                        onChange={(e) =>
                          setEditingTguInput((prev) => ({ ...prev, boilerId: e.target.value }))
                        }
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-white"
                      >
                        {TGU_BOILERS_CATALOG.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name} ({b.nominalCapacity} {b.capacityUnit})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="space-y-1">
                      <label className="text-slate-400 font-medium block">Нагрузка β</label>
                      <NumericInput
                        value={editingTguInput.loadRatio}
                        min={0.2}
                        max={2.0}
                        step={0.05}
                        onChange={(v) =>
                          v !== undefined &&
                          setEditingTguInput((prev) => ({ ...prev, loadRatio: v }))
                        }
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-white font-mono"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-slate-400 font-medium block">ϑух, °C</label>
                      <NumericInput
                        value={editingTguInput.exitGasTempC}
                        min={60}
                        max={400}
                        onChange={(v) =>
                          v !== undefined &&
                          setEditingTguInput((prev) => ({ ...prev, exitGasTempC: v }))
                        }
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-white font-mono"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-slate-400 font-medium block">t х.в., °C</label>
                      <NumericInput
                        value={editingTguInput.coldAirTempC}
                        min={0}
                        max={80}
                        onChange={(v) =>
                          v !== undefined &&
                          setEditingTguInput((prev) => ({ ...prev, coldAirTempC: v }))
                        }
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-white font-mono"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-slate-400 font-medium block">t г.в., °C</label>
                      <NumericInput
                        value={editingTguInput.hotAirTempC}
                        min={0}
                        max={350}
                        onChange={(v) =>
                          v !== undefined &&
                          setEditingTguInput((prev) => ({ ...prev, hotAirTempC: v }))
                        }
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-white font-mono"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-slate-400 font-medium block">t п.в., °C</label>
                      <NumericInput
                        value={editingTguInput.feedWaterTempC}
                        min={20}
                        max={220}
                        onChange={(v) =>
                          v !== undefined &&
                          setEditingTguInput((prev) => ({ ...prev, feedWaterTempC: v }))
                        }
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-white font-mono"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-slate-400 font-medium block">Продувка p_пр, %</label>
                      <NumericInput
                        value={editingTguInput.blowdownPercent}
                        min={0}
                        max={15}
                        step={0.5}
                        onChange={(v) =>
                          v !== undefined &&
                          setEditingTguInput((prev) => ({ ...prev, blowdownPercent: v }))
                        }
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-white font-mono"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-slate-400 font-medium block">Длина ВТИ, мм</label>
                      <select
                        value={editingTguInput.economizerPipeLengthMm}
                        onChange={(e) =>
                          setEditingTguInput((prev) => ({
                            ...prev,
                            economizerPipeLengthMm: Number(e.target.value) as
                              | 1500
                              | 2000
                              | 2500
                              | 3000,
                          }))
                        }
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-white font-mono"
                      >
                        <option value={1500}>1500 мм</option>
                        <option value={2000}>2000 мм</option>
                        <option value={2500}>2500 мм</option>
                        <option value={3000}>3000 мм</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-slate-400 font-medium block">Труб в ряду n₁</label>
                      <NumericInput
                        value={editingTguInput.economizerPipesPerRow}
                        integer
                        min={2}
                        max={40}
                        onChange={(v) =>
                          v !== undefined &&
                          setEditingTguInput((prev) => ({
                            ...prev,
                            economizerPipesPerRow: v,
                          }))
                        }
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-white font-mono"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <label className="text-slate-400 font-medium block">Название варианта</label>
                      <input
                        type="text"
                        value={editingTguInput.variantTitle || ''}
                        onChange={(e) =>
                          setEditingTguInput((prev) => ({
                            ...prev,
                            variantTitle: e.target.value,
                          }))
                        }
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-slate-400 font-medium block">ФИО студента</label>
                      <input
                        type="text"
                        value={editingTguInput.studentName || ''}
                        onChange={(e) =>
                          setEditingTguInput((prev) => ({
                            ...prev,
                            studentName: e.target.value,
                          }))
                        }
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-slate-400 font-medium block">Группа</label>
                      <input
                        type="text"
                        value={editingTguInput.groupName || ''}
                        onChange={(e) =>
                          setEditingTguInput((prev) => ({
                            ...prev,
                            groupName: e.target.value,
                          }))
                        }
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-white font-mono"
                      />
                    </div>
                  </div>
                </div>
              ) : editingRecord.scope === 'cipher' && editorPreviewCalc ? (
                <>
                  {/* Строка шифра */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-300 block">
                      Строка шифра задания (мгновенная расшифровка)
                    </label>
                    <input
                      type="text"
                      value={editingCipher.rawCipher}
                      onChange={(e) => {
                        const val = e.target.value;
                        const parsed = parseTaskCipher(val);
                        setEditingCipher((prev) => ({
                          ...prev,
                          ...parsed,
                          overrides: {
                            ...prev.overrides,
                            buildingTypeId: parsed.buildingTypeId ?? prev.overrides?.buildingTypeId,
                          },
                          rawCipher: val,
                        }));
                      }}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>

                  {/* Основные селекторы шифра */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                    <div className="space-y-1">
                      <label className="text-slate-400 font-medium block">Тип здания</label>
                      <select
                        value={
                          editingCipher.overrides?.buildingTypeId ??
                          editingCipher.buildingTypeId ??
                          editorPreviewCalc.internalConditions.buildingTypeId
                        }
                        onChange={(e) => {
                          const id = e.target.value as BuildingTypeId;
                          const def = BUILDING_TYPES[id];
                          setEditingCipher((prev) => {
                            const next: DecodedCipher = {
                              ...prev,
                              buildingType: def.codeName,
                              buildingTypeId: id,
                              overrides: { ...prev.overrides, buildingTypeId: id },
                            };
                            next.rawCipher = formatCipherString(next);
                            return next;
                          });
                        }}
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-white"
                      >
                        {Object.values(BUILDING_TYPES).map((bt) => (
                          <option key={bt.id} value={bt.id}>
                            {bt.codeName} ({bt.name})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-slate-400 font-medium block">Город</label>
                      <input
                        type="text"
                        value={editingCitySearch}
                        onChange={(e) => setEditingCitySearch(e.target.value)}
                        placeholder="Фильтр города..."
                        className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1 text-[11px] text-white mb-1"
                      />
                      <select
                        value={editingCipher.cityCode}
                        onChange={(e) => {
                          const code = e.target.value;
                          setEditingCipher((prev) => {
                            const next = { ...prev, cityCode: code };
                            next.rawCipher = formatCipherString(next);
                            return next;
                          });
                        }}
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-white"
                      >
                        {editorFilteredCities.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.id} — {c.name} ({c.region})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-slate-400 font-medium block">Этажность</label>
                      <NumericInput
                        value={editingCipher.floorsCount}
                        integer
                        min={1}
                        max={40}
                        onChange={(val) => {
                          if (!val) return;
                          setEditingCipher((prev) => {
                            const next = { ...prev, floorsCount: val };
                            next.rawCipher = formatCipherString(next);
                            return next;
                          });
                        }}
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-white font-mono"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-slate-400 font-medium block">Наружная стена</label>
                      <select
                        value={editingCipher.wallCode}
                        onChange={(e) => {
                          const code = e.target.value;
                          setEditingCipher((prev) => {
                            const next = { ...prev, wallCode: code };
                            next.rawCipher = formatCipherString(next);
                            return next;
                          });
                        }}
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-white"
                      >
                        {Object.values(WALL_CONSTRUCTIONS).map((w) => (
                          <option key={w.id} value={w.id}>
                            {w.id} — {w.typeName}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-slate-400 font-medium block">Покрытие</label>
                      <select
                        value={editingCipher.roofCode}
                        onChange={(e) => {
                          const code = e.target.value;
                          setEditingCipher((prev) => {
                            const next = { ...prev, roofCode: code };
                            next.rawCipher = formatCipherString(next);
                            return next;
                          });
                        }}
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-white"
                      >
                        {Object.values(ROOF_CONSTRUCTIONS).map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.id} — {r.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-slate-400 font-medium block">Перекрытие ПТП</label>
                      <select
                        value={editingCipher.basementCode}
                        onChange={(e) => {
                          const code = e.target.value;
                          setEditingCipher((prev) => {
                            const next = { ...prev, basementCode: code };
                            next.rawCipher = formatCipherString(next);
                            return next;
                          });
                        }}
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-white"
                      >
                        {Object.values(BASEMENT_CONSTRUCTIONS).map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.id} — {b.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-slate-400 font-medium block">Утеплитель</label>
                      <select
                        value={editingCipher.insulationCode}
                        onChange={(e) => {
                          const code = e.target.value;
                          setEditingCipher((prev) => {
                            const next = { ...prev, insulationCode: code };
                            next.rawCipher = formatCipherString(next);
                            return next;
                          });
                        }}
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-white"
                      >
                        {Object.values(INSULATION_VARIANTS).map((ins) => (
                          <option key={ins.id} value={ins.id}>
                            {ins.id} — {ins.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-slate-400 font-medium block">Оконный блок</label>
                      <select
                        value={editingCipher.windowCode}
                        onChange={(e) => {
                          const code = e.target.value;
                          setEditingCipher((prev) => {
                            const next = { ...prev, windowCode: code };
                            next.rawCipher = formatCipherString(next);
                            return next;
                          });
                        }}
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-white"
                      >
                        {Object.values(WINDOW_VARIANTS).map((w) => (
                          <option key={w.id} value={w.id}>
                            {w.id} — {w.profileSystem}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <label className="text-slate-400 font-medium block">ФИО студента</label>
                        <input
                          type="text"
                          value={editingCipher.studentName || ''}
                          onChange={(e) =>
                            setEditingCipher((prev) => ({ ...prev, studentName: e.target.value }))
                          }
                          className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-2 text-white"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-slate-400 font-medium block">Группа</label>
                        <input
                          type="text"
                          value={editingCipher.groupName || ''}
                          onChange={(e) =>
                            setEditingCipher((prev) => ({ ...prev, groupName: e.target.value }))
                          }
                          className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-2 text-white font-mono"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Кнопка расширенного редактора всех параметров (слои, λ, α, пароизоляция, климат, окна) */}
                  <div className="bg-indigo-950/35 border border-indigo-600/40 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="text-xs">
                      <div className="font-bold text-indigo-200">
                        Тонкая настройка всех расчётных параметров
                      </div>
                      <p className="text-slate-300 text-[11px]">
                        Послойный состав, толщины δут, λ, αв/αн, пароизоляция, климат, нормативы и параметры окон.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsFullOverridesOpen(true)}
                      className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                    >
                      <Sliders className="w-3.5 h-3.5" />
                      <span>Открыть все параметры</span>
                    </button>
                  </div>

                  {/* Превью расчёта */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono">
                    <div className="bg-slate-950 border border-slate-800 rounded-lg p-2.5">
                      <span className="text-slate-400 text-[10px] block">Стена δут / R₀</span>
                      <span className="text-white font-bold">
                        {Math.round(editorPreviewCalc.wall.delta_insulation_adopted * 1000)} мм /{' '}
                        {editorPreviewCalc.wall.R_total.toFixed(2)}
                      </span>
                    </div>
                    <div className="bg-slate-950 border border-slate-800 rounded-lg p-2.5">
                      <span className="text-slate-400 text-[10px] block">Покрытие δут / R₀</span>
                      <span className="text-white font-bold">
                        {Math.round(editorPreviewCalc.roof.delta_insulation_adopted * 1000)} мм /{' '}
                        {editorPreviewCalc.roof.voidSection.R_total_section.toFixed(2)}
                      </span>
                    </div>
                    <div className="bg-slate-950 border border-slate-800 rounded-lg p-2.5">
                      <span className="text-slate-400 text-[10px] block">Окно Rт.ок</span>
                      <span className="text-white font-bold">
                        {editorPreviewCalc.window.R_actual.toFixed(2)}
                      </span>
                    </div>
                    <div className="bg-slate-950 border border-slate-800 rounded-lg p-2.5">
                      <span className="text-slate-400 text-[10px] block">Климат tх.п / tв</span>
                      <span className="text-white font-bold">
                        {editorPreviewCalc.climate.t_coldest_5days_092}° /{' '}
                        {editorPreviewCalc.internalConditions.t_v}°
                      </span>
                    </div>
                  </div>
                </>
              ) : editorPreviewCalc ? (
                /* ================= РЕДАКТОР ПАРАМЕТРОВ ПОДВАЛА ================= */
                (() => {
                  const tb = editorPreviewCalc.basement.thermalBalance;
                  const base = editorPreviewCalc.basement;
                  const plan = editingBasementOv.basementPlan || {};
                  const activeWalls: BasementActiveWalls = plan.activeWalls ?? tb.activeWalls;
                  const corners: BasementCornerHeights = plan.cornerHeights ?? tb.cornerHeights;
                  const networks: BasementNetworkConfig[] =
                    plan.networks ?? tb.networks.map((n) => n.config);

                  const updateNetwork = (
                    idx: number,
                    patch: Partial<BasementNetworkConfig>
                  ) => {
                    const nextNets = networks.map((n, i) => (i === idx ? { ...n, ...patch } : n));
                    patchBasementPlan({ networks: nextNets });
                  };

                  return (
                    <div className="space-y-4 text-xs">
                      {/* Превью tп */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono">
                        <div className="bg-slate-950 border border-slate-800 rounded-lg p-2.5">
                          <span className="text-slate-400 text-[10px] block">tп (расчётная)</span>
                          <span
                            className={`font-bold text-sm ${
                              base.crawlSpaceTemp_t_p >= base.t_p_min
                                ? 'text-emerald-400'
                                : 'text-rose-400'
                            }`}
                          >
                            {base.crawlSpaceTemp_t_p.toFixed(2)} °C
                          </span>
                        </div>
                        <div className="bg-slate-950 border border-slate-800 rounded-lg p-2.5">
                          <span className="text-slate-400 text-[10px] block">R_ПТП / δут</span>
                          <span className="text-white font-bold">
                            {base.R_ptp.toFixed(2)} / {Math.round(base.delta_insulation_adopted * 1000)} мм
                          </span>
                        </div>
                        <div className="bg-slate-950 border border-slate-800 rounded-lg p-2.5">
                          <span className="text-slate-400 text-[10px] block">hцок.ср / Fцок</span>
                          <span className="text-white font-bold">
                            {tb.h_plinth_avg.toFixed(2)} м / {tb.area_plinth.toFixed(1)} м²
                          </span>
                        </div>
                        <div className="bg-slate-950 border border-slate-800 rounded-lg p-2.5">
                          <span className="text-slate-400 text-[10px] block">Rпол (4 зоны)</span>
                          <span className="text-white font-bold">{tb.R_floor_eq.toFixed(2)}</span>
                        </div>
                      </div>

                      {/* Геометрия прямоугольника */}
                      <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3.5 space-y-3">
                        <div className="font-bold text-slate-200">
                          Габариты плана подвала (L × B, Fпол, Hпод)
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                          <div className="space-y-1">
                            <label className="text-slate-400 text-[11px] block">Площадь Fпол, м²</label>
                            <NumericInput
                              value={plan.floorArea ?? tb.floorArea}
                              min={10}
                              max={50000}
                              onChange={(v) =>
                                v !== undefined &&
                                patchBasementPlan({ floorArea: v, dimensionInputMode: 'area_long' })
                              }
                              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-slate-400 text-[11px] block">Сторона L, м</label>
                            <NumericInput
                              value={plan.longSide ?? tb.longSide}
                              min={2}
                              max={500}
                              onChange={(v) => v !== undefined && patchBasementPlan({ longSide: v })}
                              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-slate-400 text-[11px] block">Сторона B, м</label>
                            <NumericInput
                              value={plan.shortSide ?? tb.shortSide}
                              min={2}
                              max={500}
                              onChange={(v) =>
                                v !== undefined &&
                                patchBasementPlan({
                                  shortSide: v,
                                  dimensionInputMode: 'two_sides',
                                  floorArea: +(v * (plan.longSide ?? tb.longSide)).toFixed(2),
                                })
                              }
                              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-slate-400 text-[11px] block">Высота Hпод, м</label>
                            <NumericInput
                              value={plan.basementHeight ?? tb.basementHeight}
                              min={0.5}
                              max={10}
                              onChange={(v) =>
                                v !== undefined && patchBasementPlan({ basementHeight: v })
                              }
                              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                            />
                          </div>
                        </div>

                        {/* Отметки цоколя по 4 углам */}
                        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-1">
                          {(
                            [
                              ['tl', 'h₁ (верх-лево)'],
                              ['tr', 'h₂ (верх-право)'],
                              ['br', 'h₃ (низ-право)'],
                              ['bl', 'h₄ (низ-лево)'],
                            ] as const
                          ).map(([k, lbl]) => (
                            <div key={k} className="space-y-1">
                              <label className="text-slate-400 text-[11px] block">{lbl}, м</label>
                              <NumericInput
                                value={corners[k]}
                                min={0}
                                max={5}
                                onChange={(v) =>
                                  v !== undefined &&
                                  patchBasementPlan({
                                    cornerHeights: { ...corners, [k]: v },
                                    plinthHeightOverride: undefined,
                                  })
                                }
                                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                              />
                            </div>
                          ))}
                          <div className="space-y-1">
                            <label className="text-cyan-300 text-[11px] block">Ручн. hцок, м</label>
                            <NumericInput
                              value={plan.plinthHeightOverride}
                              allowEmpty
                              min={0}
                              max={5}
                              placeholder="авто"
                              onChange={(v) => patchBasementPlan({ plinthHeightOverride: v })}
                              className="w-full bg-slate-900 border border-cyan-700/60 rounded-lg px-2.5 py-1.5 text-white font-mono"
                            />
                          </div>
                        </div>

                        {/* Активные наружные стены */}
                        <div className="flex flex-wrap items-center gap-3 pt-1">
                          {(
                            [
                              ['top', 'Верхняя (L)'],
                              ['right', 'Правая (B)'],
                              ['bottom', 'Нижняя (L)'],
                              ['left', 'Левая (B)'],
                            ] as const
                          ).map(([k, lbl]) => (
                            <label
                              key={k}
                              className="inline-flex items-center gap-1.5 text-slate-200 cursor-pointer"
                            >
                              <input
                                type="checkbox"
                                checked={activeWalls[k]}
                                onChange={(e) =>
                                  patchBasementPlan({
                                    activeWalls: { ...activeWalls, [k]: e.target.checked },
                                  })
                                }
                              />
                              <span>{lbl}</span>
                            </label>
                          ))}
                          <div className="flex items-center gap-1 ml-auto">
                            <button
                              type="button"
                              onClick={() =>
                                patchBasementPlan({
                                  activeWalls: { top: true, right: true, bottom: true, left: true },
                                })
                              }
                              className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] cursor-pointer"
                            >
                              4 стены
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                patchBasementPlan({
                                  activeWalls: { top: true, right: true, bottom: true, left: false },
                                })
                              }
                              className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] cursor-pointer"
                            >
                              3 стены
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                patchBasementPlan({
                                  activeWalls: { top: true, right: false, bottom: true, left: false },
                                })
                              }
                              className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] cursor-pointer"
                            >
                              2 стены
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Коэффициенты и утеплитель ПТП */}
                      <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3.5 space-y-3">
                        <div className="font-bold text-slate-200">
                          Утеплитель, коэффициенты и режим 1-й зоны
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                          <div className="space-y-1">
                            <label className="text-slate-400 text-[11px] block">δут ПТП, мм</label>
                            <NumericInput
                              value={
                                editingBasementOv.basementInsulationThickness !== undefined
                                  ? Math.round(editingBasementOv.basementInsulationThickness * 1000)
                                  : undefined
                              }
                              allowEmpty
                              placeholder={String(Math.round(base.delta_insulation_adopted * 1000))}
                              min={0}
                              max={500}
                              onChange={(v) =>
                                setEditingBasementOv((prev) => ({
                                  ...prev,
                                  basementInsulationThickness:
                                    v !== undefined ? +(v / 1000).toFixed(4) : undefined,
                                }))
                              }
                              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-slate-400 text-[11px] block">λут ПТП, Вт/(м·°C)</label>
                            <NumericInput
                              value={editingBasementOv.basementInsulationConductivity}
                              allowEmpty
                              placeholder={String(base.insulationLambda)}
                              min={0.01}
                              max={2}
                              onChange={(v) =>
                                setEditingBasementOv((prev) => ({
                                  ...prev,
                                  basementInsulationConductivity: v,
                                }))
                              }
                              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-slate-400 text-[11px] block">Rцок, м²·°C/Вт</label>
                            <NumericInput
                              value={plan.R_plinth ?? tb.R_plinth}
                              min={0.2}
                              max={10}
                              onChange={(v) => v !== undefined && patchBasementPlan({ R_plinth: v })}
                              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-slate-400 text-[11px] block">Воздухообмен nа, 1/ч</label>
                            <NumericInput
                              value={plan.airExchangeRate ?? tb.airExchangeRate}
                              min={0}
                              max={5}
                              onChange={(v) =>
                                v !== undefined && patchBasementPlan({ airExchangeRate: v })
                              }
                              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-slate-400 text-[11px] block">tп.мин, °C</label>
                            <NumericInput
                              value={editingBasementOv.basement_t_p_min}
                              allowEmpty
                              placeholder={String(base.t_p_min)}
                              min={-10}
                              max={25}
                              onChange={(v) =>
                                setEditingBasementOv((prev) => ({ ...prev, basement_t_p_min: v }))
                              }
                              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-slate-400 text-[11px] block">Ручн. R_ПТП</label>
                            <NumericInput
                              value={editingBasementOv.basementROverride}
                              allowEmpty
                              placeholder="авто"
                              min={0.2}
                              max={15}
                              onChange={(v) =>
                                setEditingBasementOv((prev) => ({ ...prev, basementROverride: v }))
                              }
                              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-slate-400 text-[11px] block">φп (отн. вл.), %</label>
                            <NumericInput
                              value={editingBasementOv.crawlSpacePipes?.crawlSpaceRHOverride}
                              allowEmpty
                              placeholder={String(base.crawlSpaceRH)}
                              min={10}
                              max={100}
                              onChange={(v) =>
                                setEditingBasementOv((prev) => ({
                                  ...prev,
                                  crawlSpacePipes: {
                                    ...(prev.crawlSpacePipes || {}),
                                    crawlSpaceRHOverride: v,
                                  },
                                }))
                              }
                              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-slate-400 text-[11px] block">Режим h₁.ст (зона 1)</label>
                            <select
                              value={plan.zone1WallHeightMode ?? 'buried'}
                              onChange={(e) =>
                                patchBasementPlan({
                                  zone1WallHeightMode: e.target.value as Zone1WallHeightMode,
                                })
                              }
                              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-white"
                            >
                              <option value="buried">Заглубление (H − hцок)</option>
                              <option value="plinth">Высота цоколя (hцок)</option>
                              <option value="none">Без стены (0 м)</option>
                              <option value="custom">Свое значение</option>
                            </select>
                          </div>
                        </div>
                      </div>

                      {/* Инженерные сети (СО, ГВС, ТС) */}
                      <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3.5 space-y-2.5">
                        <div className="font-bold text-slate-200">
                          Инженерные сети подвала (СО, ГВС, ТС)
                        </div>
                        {networks.map((net, idx) => (
                          <div
                            key={net.id}
                            className="bg-slate-900 border border-slate-800 rounded-lg p-3 space-y-2"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <label className="inline-flex items-center gap-2 font-semibold text-white cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={net.enabled}
                                  onChange={(e) =>
                                    updateNetwork(idx, { enabled: e.target.checked })
                                  }
                                />
                                <span>{net.name}</span>
                              </label>
                              <div className="flex items-center gap-1 bg-slate-950 p-0.5 rounded-lg border border-slate-800">
                                <button
                                  type="button"
                                  onClick={() => updateNetwork(idx, { contourMode: 'split' })}
                                  className={`px-2 py-0.5 rounded text-[11px] cursor-pointer ${
                                    net.contourMode === 'split'
                                      ? 'bg-blue-600 text-white'
                                      : 'text-slate-400'
                                  }`}
                                >
                                  Подача + обратка
                                </button>
                                <button
                                  type="button"
                                  onClick={() => updateNetwork(idx, { contourMode: 'single' })}
                                  className={`px-2 py-0.5 rounded text-[11px] cursor-pointer ${
                                    net.contourMode === 'single'
                                      ? 'bg-blue-600 text-white'
                                      : 'text-slate-400'
                                  }`}
                                >
                                  Одиночный
                                </button>
                              </div>
                            </div>
                            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                              <div>
                                <span className="text-[10px] text-slate-400 block">lобщ, м</span>
                                <NumericInput
                                  value={net.totalLength}
                                  min={0}
                                  max={5000}
                                  onChange={(v) =>
                                    v !== undefined && updateNetwork(idx, { totalLength: v })
                                  }
                                  className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-white font-mono"
                                />
                              </div>
                              <div>
                                <span className="text-[10px] text-slate-400 block">dвн, мм</span>
                                <NumericInput
                                  value={net.diameterMm}
                                  min={10}
                                  max={500}
                                  onChange={(v) =>
                                    v !== undefined && updateNetwork(idx, { diameterMm: v })
                                  }
                                  className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-white font-mono"
                                />
                              </div>
                              <div>
                                <span className="text-[10px] text-slate-400 block">δиз, мм</span>
                                <NumericInput
                                  value={net.insulationThicknessMm}
                                  min={0}
                                  max={200}
                                  onChange={(v) =>
                                    v !== undefined &&
                                    updateNetwork(idx, { insulationThicknessMm: v })
                                  }
                                  className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-white font-mono"
                                />
                              </div>
                              <div>
                                <span className="text-[10px] text-slate-400 block">λиз</span>
                                <NumericInput
                                  value={net.insulationLambda}
                                  min={0.01}
                                  max={2}
                                  onChange={(v) =>
                                    v !== undefined && updateNetwork(idx, { insulationLambda: v })
                                  }
                                  className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-white font-mono"
                                />
                              </div>
                              <div>
                                <span className="text-[10px] text-slate-400 block">tпод, °C</span>
                                <NumericInput
                                  value={net.t_supply}
                                  min={0}
                                  max={180}
                                  onChange={(v) =>
                                    v !== undefined && updateNetwork(idx, { t_supply: v })
                                  }
                                  className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-white font-mono"
                                />
                              </div>
                              <div>
                                <span className="text-[10px] text-slate-400 block">tобр, °C</span>
                                <NumericInput
                                  value={net.t_return}
                                  min={0}
                                  max={180}
                                  disabled={net.contourMode === 'single'}
                                  onChange={(v) =>
                                    v !== undefined && updateNetwork(idx, { t_return: v })
                                  }
                                  className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-white font-mono disabled:opacity-40"
                                />
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>

                      {/* Пароизоляция ПТП */}
                      <VaporBarrierEditor
                        title="Пароизоляция перекрытия ПТП"
                        config={editingBasementOv.basementVaporBarrier}
                        applied={base.vaporBarrier}
                        supportAuto={false}
                        totalRp={base.total_R_p}
                        placements={BASEMENT_VB_PLACEMENTS}
                        defaultPlacement="before_insulation"
                        accent="indigo"
                        testIdPrefix="admin-basement"
                        onChange={(cfg) =>
                          setEditingBasementOv((prev) => ({
                            ...prev,
                            basementVaporBarrier: cfg,
                          }))
                        }
                      />
                    </div>
                  );
                })()
              ) : null}

              {/* Флаг фиксации */}
              <label className="flex items-center gap-2.5 text-xs text-slate-200 bg-slate-950/70 border border-slate-800 rounded-xl px-3.5 py-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editingLocked}
                  onChange={(e) => setEditingLocked(e.target.checked)}
                />
                <span>
                  Оставить{' '}
                  {editingIsTgu
                    ? 'вариант ТГУ'
                    : editingRecord.scope === 'cipher'
                    ? 'шифр'
                    : 'геометрию подвала'}{' '}
                  зафиксированным у пользователя (снимите галочку, чтобы разрешить ему выбрать новый вариант)
                </span>
              </label>
            </div>

            {/* Нижняя панель кнопок */}
            <div className="px-5 py-3.5 border-t border-slate-800 flex items-center justify-end gap-2 bg-slate-950/60">
              <button
                type="button"
                onClick={() => {
                  setEditingRecord(null);
                  setEditingFromRequestId(null);
                }}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="button"
                disabled={isSavingParams}
                onClick={() => void handleSaveParams()}
                data-testid="admin-save-params-btn"
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold shadow-lg flex items-center gap-2 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>
                  {isSavingParams
                    ? 'Сохранение...'
                    : 'Сохранить и применить пользователю'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Вложенный полный редактор всех расчётных параметров (без ограничений для администратора) */}
      {editingRecord && !editingIsTgu && editingRecord.scope === 'cipher' && editorPreviewCalc && (
        <CalculationOverridesEditor
          isOpen={isFullOverridesOpen}
          onClose={() => setIsFullOverridesOpen(false)}
          cipher={editingCipher}
          calc={editorPreviewCalc}
          isAdminMode
          onUpdateCipher={(updated) => {
            setEditingCipher(updated);
            setIsFullOverridesOpen(false);
          }}
        />
      )}

      {/* Модальное окно редактирования гранулярных прав на 5 расчётов и контактов владельца */}
      <AdminPermissionsModal
        record={permissionsRecord}
        isCloudAdmin={isCloudAdmin}
        onClose={() => setPermissionsRecord(null)}
        onSave={handleSavePermissionsAndContacts}
      />
    </div>
  );
};
