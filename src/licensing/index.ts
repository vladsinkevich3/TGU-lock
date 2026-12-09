/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Переносимый barrel-модуль единой системы лицензирования, заявок на изменение и облачной синхронизации
 * для использования сразу на 3 приложениях (Теплофизика, Экология, ТГУ) на одном Firebase-проекте.
 */

export * from './appConfig';
export * from './contacts';
export * from './types';
export * from './changeRequests';
export * from './changeHistory';
export * from './notifications';
export * from './applyChangeRequest';
export * from './licenseExport';

export {
  CURRENT_APP_SUBJECT,
  MAX_MASTER_KEYS_PER_SUBJECT,
  SUBJECTS_INFO,
  SUBJECT_LIST,
  SCOPES_INFO,
  BUILT_IN_KEYS,
  VALID_HASHES,
  activateLicense,
  activateUnifiedLicense,
  clearAllLicenses,
  clearCalculationLock,
  clearLicense,
  createLocalLicensePair,
  createUnifiedLicenseLocal,
  deleteLocalAdminLicense,
  dispatchLicenseChangeEvent,
  getActiveKeyHash,
  getActiveLicenseSession,
  getAllLocalManagedLicenses,
  getAnyActiveSessionForSubject,
  getLicenseStatus,
  getLocalMasterKeyHashes,
  getLocalMasterKeyHashesForApp,
  getLocalMasterKeyMap,
  getLocalMasterKeyMapByApp,
  getLockedSnapshot,
  hashLicenseKey,
  isCalculationEnabled,
  isCalculationLocked,
  isLicenseActive,
  isMasterLicenseActive,
  isMasterLicenseActiveForApp,
  isModuleAllowed,
  isWordExportLicensed,
  lockCalculation,
  setLocalMasterKeysForApp,
  setLocalMasterKeysForSubject,
  setLocalPairArchived,
  subscribeLicenseChanges,
  toggleLocalMasterKey,
  toggleLocalMasterKeyForApp,
  upsertLocalAdminLicense,
  verifyAdminPanelPassword,
} from '../logic/license';

export {
  activateLicenseWithCloud,
  createLicensePairCloud,
  createUnifiedLicenseCloud,
  deleteLicensesCloud,
  seedBuiltInLicensesCloud,
  setLicensesActiveCloud,
  setLicensesArchivedCloud,
  setMasterKeysForAppCloud,
  setMasterKeysForSubjectCloud,
  setMasterPairCloud,
  subscribeAdminCloudLicenses,
  subscribeToActiveLicenseCloud,
  syncLockToCloud,
  toggleMasterKeyCloud,
  toggleMasterKeyForAppCloud,
  updateLicenseCalculationsCloud,
  updateLicenseOwnerCloud,
  updateLicenseParamsCloud,
  updateLicensePermissionsAndContactsCloud,
} from '../logic/firebaseLicense';
