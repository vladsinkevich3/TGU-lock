/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Общие типы единой переносимой системы лицензирования, мастер-ключей и заявок на изменение.
 */

import type { DecodedCipher, CalculationOverrides } from '../logic/decodeCipher';
import type {
  AllowedModulesMap,
  AppId,
  CalculationKey,
  EnabledCalculationsMap,
  LicenseScope,
  LicenseSubject,
} from './appConfig';

export interface ActiveLicenseSession {
  active: boolean;
  keyHash: string;
  scope: LicenseScope;
  subject?: LicenseSubject;
  appId?: AppId;
  activatedAt: string;
  isCloud?: boolean;
  adminRevision?: number;
  isMaster?: boolean;
  masterApps?: AppId[];
  enabledCalculations?: EnabledCalculationsMap;
  allowedModules?: AllowedModulesMap;
}

export interface ManagedLicenseRecord {
  keyHash: string;
  keyCode: string;
  ownerName: string;
  telegram?: string;
  phone?: string;
  scope: LicenseScope;
  subject: LicenseSubject;
  pairId: string;
  active: boolean;
  activated: boolean;
  activatedAt?: string | null;
  locked: boolean;
  lockedAt?: string | null;
  rawCipherPreview?: string;
  cipherSnapshot?: DecodedCipher | null;
  basementOverrides?: Partial<CalculationOverrides> | null;
  notes?: string;
  isBuiltIn?: boolean;
  archived?: boolean;
  isMaster?: boolean;
  /** Приложения, в которых этот ключ обладает правами мастер-лицензии (до 3 ключей на приложение) */
  masterApps: AppId[];
  /** Гранулярные права на 5 расчётов */
  enabledCalculations: EnabledCalculationsMap;
  /** Унифицированное представление прав на 5 модулей (calc_1..calc_5) */
  allowedModules?: AllowedModulesMap;
  adminRevision: number;
  createdAt?: string | null;
  updatedAt?: string | null;
  source: 'cloud' | 'local';
}

export interface ActivationResult {
  success: boolean;
  message: string;
  keyHash?: string;
  activatedScope?: LicenseScope;
  subject?: LicenseSubject;
  appId?: AppId;
  restored?: boolean;
  locked?: boolean;
  isMaster?: boolean;
  masterApps?: AppId[];
  enabledCalculations?: EnabledCalculationsMap;
  allowedModules?: AllowedModulesMap;
  cipherSnapshot?: DecodedCipher | null;
  basementOverrides?: Partial<CalculationOverrides> | null;
  isCloud?: boolean;
  adminRevision?: number;
  disabled?: boolean;
  wrongSubject?: boolean;
  missingCalculationAccess?: boolean;
}

export interface RemoteLicenseUpdatePayload {
  scope: LicenseScope;
  keyHash: string;
  active: boolean;
  locked: boolean;
  isMaster?: boolean;
  masterApps: AppId[];
  enabledCalculations: EnabledCalculationsMap;
  allowedModules?: AllowedModulesMap;
  adminRevision: number;
  rawCipherPreview?: string;
  cipherSnapshot?: DecodedCipher | null;
  basementOverrides?: Partial<CalculationOverrides> | null;
}

export type ChangeRequestStatus = 'new' | 'in_progress' | 'resolved' | 'rejected';

export interface ChangeRequestItem {
  fieldKey: string;
  fieldLabel: string;
  currentValue: string;
  targetValue: string;
}

export interface ChangeRequestRecord {
  id: string;
  appId: AppId;
  appLabel: string;
  requesterName: string;
  telegram?: string;
  phone?: string;
  keyHash?: string;
  keyPreview?: string;
  message: string;
  requestedCalculations: CalculationKey[];
  requestedChanges?: ChangeRequestItem[];
  status: ChangeRequestStatus;
  adminComment?: string;
  resolvedBy?: string;
  resolvedAt?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  source: 'cloud' | 'local';
}

export type LicenseChangeHistoryActionType =
  | 'request_applied'
  | 'params_updated'
  | 'permissions_updated'
  | 'unlocked'
  | 'status_changed'
  | 'master_changed'
  | 'owner_updated';

export interface LicenseChangeHistoryDiffItem {
  fieldLabel: string;
  oldValue: string;
  newValue: string;
}

export interface LicenseChangeHistoryEntry {
  id: string;
  keyHash: string;
  keyPreview?: string;
  ownerName: string;
  appId: AppId;
  actionType: LicenseChangeHistoryActionType;
  changes: LicenseChangeHistoryDiffItem[];
  requestId?: string;
  comment?: string;
  changedBy: string;
  createdAt?: string | null;
  source: 'cloud' | 'local';
}

export interface AdminNotificationSettings {
  emailNotifyEnabled: boolean;
  adminEmail: string;
  webhookNotifyEnabled: boolean;
  webhookUrl: string;
  telegramBotToken: string;
  telegramChatId: string;
  browserPushEnabled: boolean;
  soundEnabled: boolean;
}

export interface PaginatedLoadState {
  loadedCount: number;
  hasMore: boolean;
  isLoadingMore: boolean;
}
