/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Скрытая панель администратора для управления лицензиями (Шифр + Подвал)
 * и удалённого редактирования любых параметров расчёта пользователей в реальном времени.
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
  MAX_MASTER_KEYS_PER_SUBJECT,
  SUBJECT_LIST,
  SUBJECTS_INFO,
  isSingleKeySubject,
  verifyAdminPanelPassword,
  getAllLocalManagedLicenses,
  createLocalLicensePair,
  upsertLocalAdminLicense,
  deleteLocalAdminLicense,
  setLocalMasterKeysForSubject,
  toggleLocalMasterKey,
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
  setMasterKeysForSubjectCloud,
  toggleMasterKeyCloud,
  updateLicenseOwnerCloud,
  updateLicenseParamsCloud,
  deleteLicensesCloud,
} from '../logic/firebaseLicense';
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

const ADMIN_SESSION_KEY = 'teplofiz_admin_unlocked_v1';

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
  subject: LicenseSubject;
  ownerName: string;
  notes: string;
  isBuiltIn: boolean;
  isMaster: boolean;
  masterCount: number;
  archived: boolean;
  createdAt: string | null;
  cipher?: ManagedLicenseRecord;
  basement?: ManagedLicenseRecord;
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

  // Create pair form
  const [newPairSubject, setNewPairSubject] = useState<LicenseSubject>(CURRENT_APP_SUBJECT);
  const [newOwnerName, setNewOwnerName] = useState('');
  const [newOwnerNotes, setNewOwnerNotes] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [lastCreatedPair, setLastCreatedPair] = useState<{
    ownerName: string;
    subject: LicenseSubject;
    cipherCode: string;
    basementCode?: string;
    mode: 'cloud' | 'local';
  } | null>(null);

  // Search / filter / UI state
  const [searchQuery, setSearchQuery] = useState('');
  const [archiveView, setArchiveView] = useState<'main' | 'archive'>('main');
  const [subjectFilter, setSubjectFilter] = useState<'all' | LicenseSubject>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'disabled' | 'locked'>('all');
  const [revealedKeys, setRevealedKeys] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmDeletePairId, setConfirmDeletePairId] = useState<string | null>(null);
  const [busyHash, setBusyHash] = useState<string | null>(null);
  const [isUpdatingMaster, setIsUpdatingMaster] = useState(false);
  const [isSeeding, setIsSeeding] = useState(false);

  // Inline rename owner
  const [renamingPairId, setRenamingPairId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [renameNotes, setRenameNotes] = useState('');

  // Parameter Editor modal state
  const [editingRecord, setEditingRecord] = useState<ManagedLicenseRecord | null>(null);
  const [editingCipher, setEditingCipher] = useState<DecodedCipher>(PDF_REFERENCE_CIPHER);
  const [editingBasementOv, setEditingBasementOv] = useState<Partial<CalculationOverrides>>({});
  const [editingLocked, setEditingLocked] = useState<boolean>(true);
  const [editingCitySearch, setEditingCitySearch] = useState('');
  const [isSavingParams, setIsSavingParams] = useState(false);
  const [isFullOverridesOpen, setIsFullOverridesOpen] = useState(false);

  const isCloudAdmin = isSignedInAdmin(fbUser);
  const activeMode: 'cloud' | 'local' = isCloudAdmin ? 'cloud' : 'local';
  const records = isCloudAdmin ? cloudLicenses : localLicenses;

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
  }, [isUnlocked, isCloudAdmin]);

  const handleUnlockSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (verifyAdminPanelPassword(passwordInput)) {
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
      if (!isSignedInAdmin(user)) {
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

  const copyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      notify('Не удалось скопировать в буфер обмена — скопируйте вручную.');
    }
  };

  const handleCreatePair = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newOwnerName.trim();
    if (!cleanName) return;
    setIsCreating(true);
    setCloudError(null);
    const subjLabel = SUBJECTS_INFO[newPairSubject].label;
    const isSingle = isSingleKeySubject(newPairSubject);
    try {
      if (isCloudAdmin) {
        const res = await createLicensePairCloud(cleanName, newOwnerNotes, newPairSubject);
        setLastCreatedPair({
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

  const handleUnlockCipherForRecord = async (rec: ManagedLicenseRecord) => {
    setBusyHash(rec.keyHash);
    setCloudError(null);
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
      notify(
        rec.scope === 'cipher'
          ? `Фиксация шифра для «${rec.ownerName}» снята — пользователь может выбрать новый шифр.`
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

  const handleSetMasterKeysForSubject = async (
    subject: LicenseSubject,
    targetHashes: string[]
  ) => {
    setIsUpdatingMaster(true);
    setBusyHash(`master-${subject}`);
    setCloudError(null);
    const subjLabel = SUBJECTS_INFO[subject].label;
    try {
      if (isCloudAdmin) {
        await setMasterKeysForSubjectCloud(records, subject, targetHashes);
      } else {
        setLocalMasterKeysForSubject(subject, targetHashes);
        setLocalLicenses(getAllLocalManagedLicenses());
      }
      notify(
        targetHashes.length > 0
          ? `Обновлены мастер-ключи для «${subjLabel}» (${targetHashes.length}/${MAX_MASTER_KEYS_PER_SUBJECT}).`
          : `Все мастер-ключи для «${subjLabel}» сняты.`
      );
    } catch (err) {
      setCloudError(formatFirestoreErrorForUi(err, 'Ошибка обновления мастер-ключей'));
    } finally {
      setIsUpdatingMaster(false);
      setBusyHash(null);
    }
  };

  const handleToggleMasterKey = async (rec: ManagedLicenseRecord) => {
    setIsUpdatingMaster(true);
    setBusyHash(rec.keyHash);
    setCloudError(null);
    const makeMaster = !rec.isMaster;
    try {
      if (isCloudAdmin) {
        await toggleMasterKeyCloud(records, rec.keyHash, makeMaster);
      } else {
        const res = toggleLocalMasterKey(rec.keyHash, makeMaster);
        if (!res.ok) {
          setCloudError(res.message || 'Достигнут лимит мастер-ключей (3 на предмет).');
          notify(res.message || 'Достигнут лимит мастер-ключей (3 на предмет).');
          return;
        }
        setLocalLicenses(getAllLocalManagedLicenses());
      }
      const subjLabel = SUBJECTS_INFO[rec.subject].label;
      notify(
        makeMaster
          ? `Ключ «${rec.ownerName}» назначен мастер-ключом для «${subjLabel}».`
          : `Статус мастер-ключа снят с «${rec.ownerName}» (${subjLabel}).`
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
      notify(
        nextArchived
          ? `Пара «${group.ownerName}» перенесена в архив (ключи продолжают работать и доступны для правки).`
          : `Пара «${group.ownerName}» возвращена из архива в основной список.`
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
    const items = [group.cipher, group.basement].filter(Boolean) as ManagedLicenseRecord[];
    setBusyHash(group.pairId);
    try {
      if (isCloudAdmin) {
        for (const item of items) {
          await updateLicenseOwnerCloud(item.keyHash, clean, renameNotes);
        }
      } else {
        for (const item of items) {
          upsertLocalAdminLicense({
            ...item,
            ownerName: clean,
            notes: renameNotes.trim().slice(0, 300),
          });
        }
        setLocalLicenses(getAllLocalManagedLicenses());
      }
      setRenamingPairId(null);
      notify(`Имя владельца обновлено: «${clean}».`);
    } catch (err) {
      setCloudError(formatFirestoreErrorForUi(err, 'Ошибка переименования владельца'));
    } finally {
      setBusyHash(null);
    }
  };

  // Открытие редактора параметров выбранной лицензии
  const openParamEditor = (rec: ManagedLicenseRecord) => {
    setEditingRecord(rec);
    setEditingCitySearch('');
    setIsFullOverridesOpen(false);
    setEditingLocked(rec.locked || true);

    if (rec.scope === 'cipher') {
      const snap = rec.cipherSnapshot;
      setEditingCipher(
        snap && snap.cityCode && snap.wallCode
          ? JSON.parse(JSON.stringify(snap))
          : JSON.parse(JSON.stringify(PDF_REFERENCE_CIPHER))
      );
    } else {
      // Ищем парную cipher-лицензию, чтобы превью расчёта подвала использовало реальный шифр этого студента!
      const pairCipherRec = records.find(
        (r) => r.pairId === rec.pairId && r.scope === 'cipher' && r.cipherSnapshot
      );
      const baseCipher = pairCipherRec?.cipherSnapshot ?? PDF_REFERENCE_CIPHER;
      setEditingCipher(JSON.parse(JSON.stringify(baseCipher)));
      setEditingBasementOv(
        rec.basementOverrides ? JSON.parse(JSON.stringify(rec.basementOverrides)) : {}
      );
    }
  };

  const handleSaveParams = async () => {
    if (!editingRecord) return;
    setIsSavingParams(true);
    setCloudError(null);
    try {
      if (editingRecord.scope === 'cipher') {
        const preview = editingCipher.rawCipher || formatCipherString(editingCipher);
        const normalizedCipher: DecodedCipher = {
          ...editingCipher,
          rawCipher: preview,
        };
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
        notify(
          isCloudAdmin
            ? `Параметры подвала для «${editingRecord.ownerName}» сохранены и отправлены пользователю в реальном времени!`
            : `Параметры подвала для «${editingRecord.ownerName}» сохранены локально.`
        );
      }
      setEditingRecord(null);
    } catch (err) {
      setCloudError(formatFirestoreErrorForUi(err, 'Ошибка сохранения параметров'));
    } finally {
      setIsSavingParams(false);
    }
  };

  // Группировка всех лицензий по pairId (включая архив — для селекторов мастер-ключей и счётчиков)
  const allPairGroups = useMemo<LicensePairGroup[]>(() => {
    const map = new Map<string, LicensePairGroup>();
    for (const r of records) {
      const pid = r.pairId || r.keyHash;
      let grp = map.get(pid);
      if (!grp) {
        grp = {
          pairId: pid,
          subject: r.subject || CURRENT_APP_SUBJECT,
          ownerName: r.ownerName || 'Без имени',
          notes: r.notes || '',
          isBuiltIn: Boolean(r.isBuiltIn),
          isMaster: Boolean(r.isMaster),
          masterCount: r.isMaster ? 1 : 0,
          archived: Boolean(r.archived),
          createdAt: r.createdAt ?? null,
        };
        map.set(pid, grp);
      } else if (r.isMaster) {
        grp.masterCount += 1;
      }
      if (r.scope === 'cipher') grp.cipher = r;
      else grp.basement = r;
      if (r.isMaster) grp.isMaster = true;
      if (r.archived) grp.archived = true;
      if (r.ownerName && grp.ownerName === 'Без имени') grp.ownerName = r.ownerName;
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

  const keysBySubject = useMemo<Record<LicenseSubject, ManagedLicenseRecord[]>>(() => {
    const bySubj: Record<LicenseSubject, ManagedLicenseRecord[]> = {
      teplofiz: [],
      tgu: [],
      ecology: [],
    };
    for (const r of records) {
      const subj = r.subject || CURRENT_APP_SUBJECT;
      bySubj[subj].push(r);
    }
    for (const subj of SUBJECT_LIST) {
      bySubj[subj].sort((a, b) => {
        if (Boolean(a.isMaster) !== Boolean(b.isMaster)) return a.isMaster ? -1 : 1;
        if (Boolean(a.archived) !== Boolean(b.archived)) return a.archived ? 1 : -1;
        if (Boolean(a.isBuiltIn) !== Boolean(b.isBuiltIn)) return a.isBuiltIn ? 1 : -1;
        const nameCmp = (a.ownerName || '').localeCompare(b.ownerName || '', 'ru');
        if (nameCmp !== 0) return nameCmp;
        return a.scope === 'cipher' ? -1 : 1;
      });
    }
    return bySubj;
  }, [records]);

  const masterKeysBySubject = useMemo<Record<LicenseSubject, ManagedLicenseRecord[]>>(() => {
    return {
      teplofiz: keysBySubject.teplofiz
        .filter((r) => r.isMaster)
        .slice(0, MAX_MASTER_KEYS_PER_SUBJECT),
      tgu: keysBySubject.tgu
        .filter((r) => r.isMaster)
        .slice(0, MAX_MASTER_KEYS_PER_SUBJECT),
      ecology: keysBySubject.ecology
        .filter((r) => r.isMaster)
        .slice(0, MAX_MASTER_KEYS_PER_SUBJECT),
    };
  }, [keysBySubject]);

  const pairCounts = useMemo(() => {
    let main = 0;
    let archived = 0;
    const bySubject: Record<LicenseSubject, number> = {
      teplofiz: 0,
      tgu: 0,
      ecology: 0,
    };
    for (const g of allPairGroups) {
      if (g.archived) archived++;
      else main++;
      if ((archiveView === 'main' && !g.archived) || (archiveView === 'archive' && g.archived)) {
        bySubject[g.subject] += 1;
      }
    }
    return { main, archived, bySubject };
  }, [allPairGroups, archiveView]);

  // Отфильтрованный список пар (разделённый на Основные/Архив и по предметам)
  const pairGroups = useMemo<LicensePairGroup[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    return allPairGroups.filter((g) => {
      if (archiveView === 'main' && g.archived) return false;
      if (archiveView === 'archive' && !g.archived) return false;
      if (subjectFilter !== 'all' && g.subject !== subjectFilter) return false;
      const items = [g.cipher, g.basement].filter(Boolean) as ManagedLicenseRecord[];
      if (statusFilter === 'active' && !items.some((i) => i.active)) return false;
      if (statusFilter === 'disabled' && !items.some((i) => !i.active)) return false;
      if (statusFilter === 'locked' && !items.some((i) => i.locked)) return false;
      if (!q) return true;
      return (
        g.ownerName.toLowerCase().includes(q) ||
        g.notes.toLowerCase().includes(q) ||
        SUBJECTS_INFO[g.subject].label.toLowerCase().includes(q) ||
        items.some(
          (i) =>
            i.keyCode.toLowerCase().includes(q) ||
            (i.rawCipherPreview || '').toLowerCase().includes(q)
        )
      );
    });
  }, [allPairGroups, archiveView, subjectFilter, searchQuery, statusFilter]);

  const stats = useMemo(() => {
    const total = records.length;
    const active = records.filter((r) => r.active).length;
    const activated = records.filter((r) => r.activated).length;
    const locked = records.filter((r) => r.locked).length;
    return { total, active, activated, locked, archivedPairs: pairCounts.archived };
  }, [records, pairCounts.archived]);

  // Живой превью-расчёт внутри модального редактора параметров
  const editorPreviewCalc = useMemo(() => {
    if (!editingRecord) return null;
    if (editingRecord.scope === 'cipher') {
      return calculateCoursework(editingCipher);
    }
    return calculateCoursework({
      ...editingCipher,
      overrides: mergeBasementIntoOverrides(editingCipher.overrides, editingBasementOv),
    });
  }, [editingRecord, editingCipher, editingBasementOv]);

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

  // Helper to update basementPlan inside editingBasementOv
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
  // ОСНОВНАЯ ПАНЕЛЬ УПРАВЛЕНИЯ ЛИЦЕНЗИЯМИ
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
              <h2 className="text-base font-bold text-white">Панель управления лицензиями</h2>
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
              Создание пар ключей (ТГУ, Экология, Теплофизика), до 3 мастер-ключей на предмет и управление доступом.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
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

      {/* Панель подключения облака Firebase (для синхронизации между устройствами/пользователями) */}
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
                    Любые новые ключи, смены статуса и правки параметров мгновенно применяются у других пользователей без ввода нового ключа.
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
                    Войдите через Google для синхронизации между пользователями
                  </div>
                  <p className="text-amber-200/80">
                    Сейчас открыт локальный режим (только этот браузер). Войдите под <span className="font-mono">{ADMIN_EMAILS.join(' или ')}</span>, чтобы управлять лицензиями других пользователей через Firebase.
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
                  Firebase Authentication блокирует вход через Google (<span className="font-mono">auth/unauthorized-domain</span>) с внешних адресов вроде GitHub Pages, пока домен не добавлен вручную в консоли Firebase. Ключи студентов на этом сайте{' '}
                  <span className="font-semibold text-white">уже работают</span> без входа через Google.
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
            <p className="text-[10px] text-slate-400 pt-0.5">
              Совет: пока домен не добавлен, вы можете открыть <span className="font-mono">#admin</span> по ссылке предпросмотра AI Studio — там используется та же самая облачная база лицензий.
            </p>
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

      {/* Управление контактами автора / администратора (подвал и «Вопросы и ответы») */}
      <AdminCreatorContactCard isCloudAdmin={isCloudAdmin} onNotify={notify} />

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
            <span>В архиве (пар)</span>
          </div>
          <div className="text-2xl font-bold font-mono mt-0.5 text-slate-200">
            {stats.archivedPairs}
          </div>
        </button>
      </div>

      {/* Выбор мастер-лицензий (до 3 на каждый предмет, без пересечения между приложениями) */}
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
                Мастер-ключи по предметам (до {MAX_MASTER_KEYS_PER_SUBJECT} на каждый предмет)
              </span>
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-amber-500/15 text-amber-200 border border-amber-400/40">
                Изоляция приложений включена
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Для каждого предмета (Теплофизика, ТГУ, Экология) можно выбрать до 3 независимых мастер-ключей. Ключи другого предмета (в том числе мастер-ключи) не активируют остальные приложения.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-3 gap-3">
          {SUBJECT_LIST.map((subj) => {
            const subjInfo = SUBJECTS_INFO[subj];
            const subjKeys = keysBySubject[subj];
            const selectedMasters = masterKeysBySubject[subj];
            const selectedHashes = selectedMasters.map((m) => m.keyHash);

            return (
              <div
                key={subj}
                data-testid={`admin-master-subject-${subj}`}
                className={`rounded-xl p-3.5 border space-y-2.5 transition ${
                  selectedMasters.length > 0
                    ? 'bg-amber-950/20 border-amber-500/45'
                    : 'bg-slate-950/60 border-slate-800'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded border ${getSubjectBadgeClasses(
                        subj
                      )}`}
                    >
                      {subjInfo.label}
                    </span>
                    <span className="text-[11px] font-mono text-amber-200">
                      {selectedMasters.length} / {MAX_MASTER_KEYS_PER_SUBJECT}
                    </span>
                  </div>
                  {selectedMasters.length > 0 && (
                    <button
                      type="button"
                      disabled={isUpdatingMaster}
                      onClick={() => void handleSetMasterKeysForSubject(subj, [])}
                      className="text-[11px] text-slate-400 hover:text-white px-2 py-0.5 rounded bg-slate-900 border border-slate-700 cursor-pointer disabled:opacity-50"
                    >
                      Снять все
                    </button>
                  )}
                </div>

                {subjKeys.length === 0 ? (
                  <div className="text-[11px] text-slate-500 bg-slate-900/60 border border-dashed border-slate-800 rounded-lg px-3 py-3 text-center">
                    Нет ключей для предмета «{subjInfo.label}». Создайте пару ниже.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {[0, 1, 2].map((slotIdx) => {
                      const slotRec = selectedMasters[slotIdx];
                      const otherSelected = new Set(
                        selectedHashes.filter((h) => h !== slotRec?.keyHash)
                      );
                      const availableOptions = subjKeys.filter(
                        (k) => k.keyHash === slotRec?.keyHash || !otherSelected.has(k.keyHash)
                      );

                      return (
                        <div key={slotIdx} className="space-y-1">
                          <div className="flex items-center gap-1.5">
                            <select
                              value={slotRec?.keyHash ?? ''}
                              disabled={isUpdatingMaster}
                              data-testid={`admin-master-select-${subj}-${slotIdx}`}
                              aria-label={`Мастер-ключ ${slotIdx + 1} (${subjInfo.label})`}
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
                                  MAX_MASTER_KEYS_PER_SUBJECT
                                );
                                void handleSetMasterKeysForSubject(subj, dedup);
                              }}
                              className="flex-1 min-w-0 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-[11px] text-white focus:outline-none focus:ring-2 focus:ring-amber-500 cursor-pointer disabled:opacity-50"
                            >
                              <option value="">— Слот {slotIdx + 1}: не выбран —</option>
                              {availableOptions.map((rec) => {
                                const scopeText =
                                  subj === 'teplofiz'
                                    ? rec.scope === 'cipher'
                                      ? 'Шифр'
                                      : 'Подвал'
                                    : subj === 'tgu'
                                    ? 'ТГУ'
                                    : rec.scope === 'cipher'
                                    ? 'Ключ 1'
                                    : 'Ключ 2';
                                const extra: string[] = [scopeText];
                                if (rec.notes) extra.push(rec.notes);
                                if (!rec.active) extra.push('откл.');
                                if (rec.archived) extra.push('архив');
                                return (
                                  <option key={rec.keyHash} value={rec.keyHash}>
                                    {rec.ownerName} ({extra.join(', ')})
                                  </option>
                                );
                              })}
                            </select>

                            {slotRec && (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void copyText(`master-${subj}-${slotIdx}`, slotRec.keyCode)
                                  }
                                  title="Скопировать мастер-ключ"
                                  className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-amber-300 cursor-pointer shrink-0"
                                >
                                  {copiedId === `master-${subj}-${slotIdx}` ? (
                                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                                  ) : (
                                    <Copy className="w-3.5 h-3.5" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  disabled={isUpdatingMaster}
                                  onClick={() => {
                                    const next = selectedHashes.filter((h) => h !== slotRec.keyHash);
                                    void handleSetMasterKeysForSubject(subj, next);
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
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Форма создания пары лицензий */}
      <form
        onSubmit={handleCreatePair}
        className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <Plus className="w-4 h-4 text-emerald-400" />
            <span>
              {isSingleKeySubject(newPairSubject)
                ? 'Создать 1 единый ключ для нового пользователя (ТГУ — все расчёты и отчёт Word)'
                : `Создать 2 лицензии для нового пользователя (${
                    newPairSubject === 'teplofiz'
                      ? 'Шифр + Подвал'
                      : SUBJECTS_INFO[newPairSubject].label
                  })`}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1 bg-slate-950 border border-slate-800 p-1 rounded-xl text-xs">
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

        {/* Карточка только что созданной пары ключей или единого ключа ТГУ */}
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
                    : `Создан ключ для «${lastCreatedPair.ownerName}»`}{' '}
                  ({lastCreatedPair.mode === 'cloud' ? 'Firebase' : 'локально'}):
                </span>
                <span
                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${getSubjectBadgeClasses(
                    lastCreatedPair.subject
                  )}`}
                >
                  {SUBJECTS_INFO[lastCreatedPair.subject].label}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void copyText(
                      'new-both',
                      lastCreatedPair.basementCode
                        ? `Предмет: ${SUBJECTS_INFO[lastCreatedPair.subject].label}\nПользователь: ${lastCreatedPair.ownerName}\n${
                            lastCreatedPair.subject === 'teplofiz' ? 'Ключ на шифр' : 'Ключ 1'
                          }: ${lastCreatedPair.cipherCode}\n${
                            lastCreatedPair.subject === 'teplofiz' ? 'Ключ на подвал' : 'Ключ 2'
                          }: ${lastCreatedPair.basementCode}`
                        : `Предмет: ${SUBJECTS_INFO[lastCreatedPair.subject].label}\nПользователь: ${lastCreatedPair.ownerName}\nЕдиный ключ ТГУ: ${lastCreatedPair.cipherCode}`
                    )
                  }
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
                    {lastCreatedPair.subject === 'teplofiz'
                      ? 'Ключ на шифр (C-...):'
                      : lastCreatedPair.subject === 'tgu'
                      ? 'Единый ключ ТГУ (все расчёты, чертежи и отчёт Word):'
                      : 'Ключ 1 (E-...):'}
                  </span>
                  <span className="font-mono font-bold text-white">{lastCreatedPair.cipherCode}</span>
                </div>
                <button
                  type="button"
                  onClick={() => void copyText('new-c', lastCreatedPair.cipherCode)}
                  className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                >
                  {copiedId === 'new-c' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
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
                    <span className="font-mono font-bold text-white">{lastCreatedPair.basementCode}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void copyText('new-b', lastCreatedPair.basementCode!)}
                    className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                  >
                    {copiedId === 'new-b' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </form>

      {/* Переключатель Основные / Архив + фильтр по предмету + поиск и фильтры */}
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
              data-testid="admin-subject-filter-all"
              onClick={() => setSubjectFilter('all')}
              className={`px-2.5 py-1 rounded-lg font-medium transition cursor-pointer ${
                subjectFilter === 'all'
                  ? 'bg-slate-700 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Все предметы
            </button>
            {SUBJECT_LIST.map((subj) => (
              <button
                key={subj}
                type="button"
                data-testid={`admin-subject-filter-${subj}`}
                onClick={() => setSubjectFilter(subj)}
                className={`px-2.5 py-1 rounded-lg font-medium transition flex items-center gap-1.5 cursor-pointer ${
                  subjectFilter === subj
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <span>{SUBJECTS_INFO[subj].label}</span>
                <span className="text-[10px] font-mono opacity-80">
                  {pairCounts.bySubject[subj]}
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
                  ? 'Поиск в архиве по имени, ключу, шифру...'
                  : 'Поиск по имени, ключу, шифру или заметке...'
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
                { id: 'locked', label: 'С шифром' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`px-2.5 py-1 rounded-lg font-medium transition cursor-pointer ${
                  statusFilter === f.id
                    ? 'bg-blue-600 text-white'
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
                Архив скрывает лицензии из основного списка, чтобы они не мешались. <b>Ключи не отключаются</b> — вы можете продолжать их редактировать, загружать расчёт себе и возвращать обратно.
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Список пар лицензий */}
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
                ? 'Архив пуст. Нажмите «В архив» на любой паре лицензий, чтобы скрыть её из основного списка без отключения.'
                : 'В архиве ничего не найдено по текущему фильтру.'
              : 'Лицензий пока нет или ничего не найдено по фильтру.'}
          </p>
          {archiveView === 'main' && isCloudAdmin && records.length === 0 && (
            <p className="text-slate-500">
              Создайте первую пару лицензий выше или нажмите «Импорт 10 встроенных ключей».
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
            const isTeplofiz = group.subject === 'teplofiz';
            const isTguGroup = group.subject === 'tgu';
            const isSingleTguGroup = isTguGroup && !group.basement;

            const renderScopeCard = (scope: LicenseScope, rec?: ManagedLicenseRecord) => {
              if (!rec) {
                return (
                  <div className="bg-slate-950/40 border border-dashed border-slate-800 rounded-xl p-3 text-xs text-slate-500 flex items-center justify-center">
                    Нет ключа ({scope === 'cipher' ? (isTeplofiz ? 'Шифр' : 'Ключ 1') : isTeplofiz ? 'Подвал' : 'Ключ 2'})
                  </div>
                );
              }
              const isRevealed = Boolean(revealedKeys[rec.keyHash]);
              const isBusy = busyHash !== null && busyHash.includes(rec.keyHash);

              return (
                <div
                  className={`bg-slate-950/75 border rounded-xl p-3.5 space-y-2.5 transition ${
                    rec.active ? 'border-slate-800' : 'border-rose-900/60 opacity-75'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-xs font-bold text-white">
                      {isTeplofiz
                        ? scope === 'cipher'
                          ? '1. Ключ на шифр'
                          : '2. Ключ на подвал'
                        : isTguGroup
                        ? 'Единый ключ ТГУ (все расчёты и отчёт Word)'
                        : scope === 'cipher'
                        ? '1. Основной ключ'
                        : '2. Дополнительный ключ'}
                    </span>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {rec.isMaster && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-200 border border-amber-400/50">
                          <Crown className="w-2.5 h-2.5" />
                          <span>МАСТЕР</span>
                        </span>
                      )}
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

                  {/* Статус фиксации / предметной изоляции */}
                  <div className="text-[11px] bg-slate-900/60 border border-slate-800/80 rounded-lg px-2.5 py-1.5 space-y-0.5">
                    {!isTeplofiz && !isTguGroup ? (
                      <div className="text-slate-300">
                        Только для приложения «{SUBJECTS_INFO[group.subject].label}».
                        {rec.isMaster ? ' Статус: мастер-ключ.' : ''}
                      </div>
                    ) : rec.isMaster ? (
                      <div className="text-amber-300 font-semibold flex items-center gap-1">
                        <Crown className="w-3 h-3 shrink-0" />
                        <span>Мастер-ключ: фиксация варианта отключена</span>
                      </div>
                    ) : rec.locked ? (
                      <>
                        <div className="text-amber-300 font-semibold flex items-center gap-1">
                          <Lock className="w-3 h-3 shrink-0" />
                          <span>
                            {isTguGroup
                              ? 'Вариант ТГУ зафиксирован'
                              : scope === 'cipher'
                              ? 'Шифр зафиксирован'
                              : 'Подвал зафиксирован'}
                          </span>
                        </div>
                        <div className="font-mono text-slate-200 break-words">
                          {rec.rawCipherPreview ||
                            (scope === 'cipher'
                              ? rec.cipherSnapshot?.rawCipher || 'Сохранённый расчёт'
                              : formatBasementPreview(rec.basementOverrides))}
                        </div>
                      </>
                    ) : (
                      <div className="text-slate-400">
                        {isTguGroup
                          ? 'Вариант ТГУ ещё не зафиксирован кнопкой «Рассчитать»'
                          : scope === 'cipher'
                          ? 'Шифр ещё не зафиксирован пользователем'
                          : 'Параметры подвала ещё не зафиксированы'}
                      </div>
                    )}
                    {rec.updatedAt && (
                      <div className="text-[10px] text-slate-500">
                        Обновлено: {formatDateShort(rec.updatedAt)}
                      </div>
                    )}
                  </div>

                  {/* Кнопки управления */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    {isTeplofiz && onLoadIntoWorkspace && (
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
                        title="Открыть расчёт пользователя в основном калькуляторе для полной правки"
                        className="px-2.5 py-1.5 rounded-lg bg-sky-600/20 hover:bg-sky-600/35 text-sky-200 border border-sky-500/40 text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <FolderInput className="w-3 h-3" />
                        <span>Загрузить себе</span>
                      </button>
                    )}
                    {isTeplofiz && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => openParamEditor(rec)}
                        data-testid={`admin-edit-btn-${scope}`}
                        className="flex-1 min-w-[115px] px-2.5 py-1.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/35 text-indigo-200 border border-indigo-500/40 text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Sliders className="w-3 h-3" />
                        <span>Параметры</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isUpdatingMaster || isBusy}
                      data-testid={`admin-master-key-${rec.keyHash}`}
                      onClick={() => void handleToggleMasterKey(rec)}
                      title={
                        rec.isMaster
                          ? 'Снять статус мастер-ключа'
                          : `Назначить мастер-ключом для «${SUBJECTS_INFO[rec.subject].label}» (до 3 на предмет)`
                      }
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border flex items-center gap-1 cursor-pointer disabled:opacity-50 ${
                        rec.isMaster
                          ? 'bg-amber-500/25 hover:bg-amber-500/35 text-amber-200 border-amber-400/60'
                          : 'bg-slate-900 hover:bg-amber-950/50 text-slate-300 hover:text-amber-200 border-slate-700 hover:border-amber-500/40'
                      }`}
                    >
                      <Crown className="w-3 h-3" />
                      <span>{rec.isMaster ? 'Снять мастер' : 'Мастер'}</span>
                    </button>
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
                    {(isTeplofiz || isTguGroup) && rec.locked && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleUnlockCipherForRecord(rec)}
                        title="Снять фиксацию (пользователь сможет выбрать новый вариант и заново нажать «Рассчитать»)"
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

            return (
              <div
                key={group.pairId}
                className={`rounded-2xl p-4 space-y-3 border transition ${
                  group.isMaster
                    ? 'bg-amber-950/15 border-amber-500/60 ring-1 ring-amber-500/20'
                    : group.archived
                    ? 'bg-slate-900/80 border-slate-700/80'
                    : 'bg-slate-900 border-slate-800'
                }`}
              >
                {/* Заголовок пары */}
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
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${getSubjectBadgeClasses(
                          group.subject
                        )}`}
                      >
                        {SUBJECTS_INFO[group.subject].label}
                      </span>
                      <span className="text-sm font-bold text-white truncate">
                        {group.ownerName}
                      </span>
                      {group.notes && (
                        <span className="text-xs text-slate-400 truncate">({group.notes})</span>
                      )}
                      {group.isMaster && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-200 border border-amber-400/50">
                          <Crown className="w-3 h-3 text-amber-300" />
                          <span>
                            МАСТЕР{group.masterCount > 1 ? ` (${group.masterCount})` : ''}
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
                        }}
                        title="Изменить имя и заметку"
                        className="p-1 text-slate-500 hover:text-slate-200 cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {isTeplofiz && onLoadIntoWorkspace && (group.cipher || group.basement) && (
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
                            `Предмет: ${SUBJECTS_INFO[group.subject].label}\nПользователь: ${group.ownerName}\n${
                              isTeplofiz ? 'Ключ на шифр' : 'Ключ 1'
                            }: ${group.cipher!.keyCode}\n${
                              isTeplofiz ? 'Ключ на подвал' : 'Ключ 2'
                            }: ${group.basement!.keyCode}`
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
                          ? 'Вернуть пару из архива в основной список'
                          : 'Убрать в архив (ключи НЕ отключаются и остаются доступными для правок)'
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

                {/* Карточки ключей (для ТГУ — 1 единый ключ, для ТФ/Экологии — 2) */}
                {isSingleTguGroup ? (
                  <div className="grid grid-cols-1 gap-3">
                    {renderScopeCard('cipher', group.cipher)}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                    {renderScopeCard('cipher', group.cipher)}
                    {renderScopeCard('basement', group.basement)}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* =====================================================================
          МОДАЛЬНОЕ ОКНО ПОЛНОГО РЕДАКТИРОВАНИЯ ПАРАМЕТРОВ ПОЛЬЗОВАТЕЛЯ
         ===================================================================== */}
      {editingRecord && editorPreviewCalc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/85 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
            {/* Шапка модалки */}
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-indigo-400" />
                  <span>
                    Редактирование параметров ({editingRecord.scope === 'cipher' ? 'Шифр' : 'Подвал'}) —{' '}
                    {editingRecord.ownerName}
                  </span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Ключ: <span className="font-mono text-slate-200">{editingRecord.keyCode}</span>.{' '}
                  {isCloudAdmin
                    ? 'После сохранения изменения автоматически применятся у пользователя без нового ключа.'
                    : 'Локальный режим: войдите через Google для отправки другому пользователю.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingRecord(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Тело модалки */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {editingRecord.scope === 'cipher' ? (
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
              ) : (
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
              )}

              {/* Флаг фиксации */}
              <label className="flex items-center gap-2.5 text-xs text-slate-200 bg-slate-950/70 border border-slate-800 rounded-xl px-3.5 py-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editingLocked}
                  onChange={(e) => setEditingLocked(e.target.checked)}
                />
                <span>
                  Оставить {editingRecord.scope === 'cipher' ? 'шифр' : 'геометрию подвала'}{' '}
                  зафиксированным у пользователя (снимите галочку, чтобы разрешить ему выбрать новый вариант)
                </span>
              </label>
            </div>

            {/* Нижняя панель кнопок */}
            <div className="px-5 py-3.5 border-t border-slate-800 flex items-center justify-end gap-2 bg-slate-950/60">
              <button
                type="button"
                onClick={() => setEditingRecord(null)}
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
      {editingRecord && editingRecord.scope === 'cipher' && editorPreviewCalc && (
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
    </div>
  );
};
