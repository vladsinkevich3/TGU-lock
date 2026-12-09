/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Тесты системы клиентского лицензирования
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  hashLicenseKey,
  VALID_HASHES,
  activateLicense,
  clearLicense,
  clearAllLicenses,
  getLicenseStatus,
  getAllLocalManagedLicenses,
  isMasterLicenseActive,
  setLocalMasterPair,
  setLocalPairArchived,
  lockCalculation,
  isCalculationLocked,
  getLockedSnapshot,
  createLocalLicensePair,
  upsertLocalAdminLicense,
  verifyAdminPanelPassword,
  isWordExportLicensed,
  MAX_MASTER_KEYS_PER_SUBJECT,
  inferSubjectFromKeyCode,
  inferSubjectFromPairId,
  generatePairId,
  getLocalMasterKeyHashes,
  getLocalMasterKeyHashesForApp,
  setLocalMasterKeysForSubject,
  setLocalMasterKeysForApp,
  toggleLocalMasterKey,
  toggleLocalMasterKeyForApp,
  isLicenseActive,
  isMasterLicenseActiveForApp,
  isCalculationEnabled,
  isModuleAllowed,
  createUnifiedLicenseLocal,
  activateUnifiedLicense,
  getPresetCalculations,
  detectPresetFromCalculations,
  enabledCalculationsToAllowedModules,
  allowedModulesToEnabledCalculations,
  normalizeAllowedModules,
  normalizeEnabledCalculations,
  emptyAllowedModules,
  MAX_MASTER_KEYS_PER_APP,
} from './license';
import ExcelJS from 'exceljs';
import {
  normalizeLicenseTelegram,
  getSafeLicenseTelegramUrl,
  normalizeLicensePhone,
  getSafeTelHref,
  validateLicenseContacts,
} from '../licensing/contacts';
import {
  submitChangeRequest,
  getLocalChangeRequests,
  updateLocalChangeRequestStatus,
  deleteLocalChangeRequest,
  sanitizeRequestedChanges,
} from '../licensing/changeRequests';
import {
  applyRequestedChangesToTguInput,
  doesRequestMatchLicenseRecords,
} from '../licensing/applyChangeRequest';
import {
  recordLicenseChangeHistory,
  getLocalChangeHistory,
  deleteLocalChangeHistoryEntry,
} from '../licensing/changeHistory';
import {
  sanitizeAdminNotificationSettings,
  markRequestNotified,
  hasRequestBeenNotified,
} from '../licensing/notifications';
import { DEFAULT_TGU_SARATOV_MOSCOW_INPUT } from './tguCalculations';
import { buildLicensesRegistryBuffer } from '../licensing/licenseExport';
import JSZip from 'jszip';
import { PDF_REFERENCE_CIPHER } from './decodeCipher';
import { calculateCoursework } from './calculations';
import {
  DEFAULT_CREATOR_CONTACT,
  normalizeTelegramHandle,
  getSafeTelegramUrl,
  buildShortName,
  validateCreatorContactInput,
  saveLocalCreatorContact,
  getLocalCreatorContact,
  saveCreatorContactPreset,
  getCreatorContactPresets,
  deleteCreatorContactPreset,
} from './creatorSettings';
import { generateHollowCoreConversionDrawingSvg } from '../utils/shibekoDrawings';
import { buildCourseworkDocxBuffer } from '../export/wordExport';
import { verifyExcelPassword, verifyWordPassword } from './excelPassword';

function installMemoryLocalStorage() {
  const store = new Map<string, string>();
  const mock: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: mock,
    configurable: true,
    writable: true,
  });
  return store;
}

test('Модуль лицензирования: проверка SHA-256 хешей для ключей cipher', async () => {
  const cipherKeys = [
    'CIPHER-DEMO-2026-X1',
    'BNTU-CIPHER-PASS-7K',
    'CALC-MASTER-BY-99',
    'STUDENT-PRO-CIPHER',
    'TEST-CIPHER',
  ];

  for (const key of cipherKeys) {
    const computed = await hashLicenseKey(key);
    assert.ok(
      VALID_HASHES.cipher.has(computed),
      `Хеш для ключа cipher "${key}" (${computed}) должен быть в VALID_HASHES.cipher`
    );
    assert.ok(
      !VALID_HASHES.basement.has(computed),
      `Хеш для ключа cipher "${key}" НЕ должен быть в VALID_HASHES.basement`
    );
  }
});

test('Модуль лицензирования: проверка SHA-256 хешей для ключей basement', async () => {
  const basementKeys = [
    'BASEMENT-DEMO-2026-B1',
    'BNTU-BASEMENT-PASS-8Z',
    'CELLAR-THERMAL-KEY-3',
    'BASEMENT-PRO-EXP-77',
    'TEST-BASEMENT',
  ];

  for (const key of basementKeys) {
    const computed = await hashLicenseKey(key);
    assert.ok(
      VALID_HASHES.basement.has(computed),
      `Хеш для ключа basement "${key}" (${computed}) должен быть в VALID_HASHES.basement`
    );
    assert.ok(
      !VALID_HASHES.cipher.has(computed),
      `Хеш для ключа basement "${key}" НЕ должен быть в VALID_HASHES.cipher`
    );
  }
});

test('Модуль лицензирования: нормализация ключей (регистр и пробелы)', async () => {
  const variations = [
    '  cipher-demo-2026-x1  ',
    'CIPHER-DEMO-2026-X1',
    'Cipher-Demo-2026-X1',
  ];

  const expected = await hashLicenseKey('CIPHER-DEMO-2026-X1');
  for (const v of variations) {
    const h = await hashLicenseKey(v);
    assert.equal(h, expected, `Хеш вариации "${v}" должен совпадать с эталонным`);
    assert.ok(VALID_HASHES.cipher.has(h));
  }
});

test('Модуль лицензирования: отклонение неверных и пустых ключей', async () => {
  const invalidKeys = [
    'INVALID-KEY-12345',
    'RANDOM_STRING',
    '',
    '   ',
    'CIPHER-WRONG-TOKEN',
  ];

  for (const key of invalidKeys) {
    const h = await hashLicenseKey(key);
    assert.ok(!VALID_HASHES.cipher.has(h));
    assert.ok(!VALID_HASHES.basement.has(h));
  }
});

test('Повторная активация ключа восстанавливает ранее зафиксированный шифр и подвал', async () => {
  installMemoryLocalStorage();

  // 1. Первая активация cipher + фиксация пользовательского шифра (для Теплофизики)
  const first = await activateLicense('cipher', 'TEST-CIPHER', 'teplofiz');
  assert.equal(first.success, true);
  assert.equal(first.locked, false);

  const customCipher = {
    ...PDF_REFERENCE_CIPHER,
    cityCode: 'Г27',
    floorsCount: 12,
    rawCipher: 'Жилое – Г27 – 12 – С13 – П9 – ПТП2 – У40 – О18',
  };
  lockCalculation('cipher', customCipher, customCipher.rawCipher, 'teplofiz');
  assert.equal(isCalculationLocked('cipher', 'teplofiz'), true);

  // 2. Пользователь выходит из ключа
  clearLicense('cipher', 'teplofiz');
  assert.equal(isCalculationLocked('cipher', 'teplofiz'), false);

  // 3. Повторно вводит тот же ключ — должен восстановиться прежний шифр!
  const second = await activateLicense('cipher', 'test-cipher', 'teplofiz');
  assert.equal(second.success, true);
  assert.equal(second.restored, true);
  assert.equal(second.locked, true);
  assert.equal(second.cipherSnapshot?.cityCode, 'Г27');
  assert.equal(second.cipherSnapshot?.floorsCount, 12);
  assert.equal(isCalculationLocked('cipher', 'teplofiz'), true);
  assert.equal(getLockedSnapshot<typeof customCipher>('cipher', 'teplofiz')?.cityCode, 'Г27');

  // 4. Аналогично для ключа подвала
  const bFirst = await activateLicense('basement', 'TEST-BASEMENT', 'teplofiz');
  assert.equal(bFirst.success, true);
  const customBasement = { basementPlan: { floorArea: 420, longSide: 28, basementHeight: 2.1 } };
  lockCalculation('basement', customBasement, 'Fпол=420 м²', 'teplofiz');
  clearLicense('basement', 'teplofiz');
  const bSecond = await activateLicense('basement', 'TEST-BASEMENT', 'teplofiz');
  assert.equal(bSecond.success, true);
  assert.equal(bSecond.restored, true);
  assert.equal(bSecond.locked, true);
  assert.equal(bSecond.basementOverrides?.basementPlan?.floorArea, 420);
});

test('Единый ключ ТГУ, префиксы E/C/B и админ-пара для Теплофизики/Экологии', async () => {
  installMemoryLocalStorage();

  // Для ТГУ создаётся ровно ОДИН единый ключ (basement === undefined)
  const tguSingle = await createLocalLicensePair('Иванов И. И.', 'гр. 11004224', 'tgu');
  assert.equal(tguSingle.cipher.scope, 'cipher');
  assert.equal(tguSingle.basement, undefined);
  assert.match(tguSingle.cipher.keyCode, /^TGU-[A-Z0-9-]+$/);

  // Активация одного ключа ТГУ открывает все расчёты и отчёты (кроме Excel по паролю)
  const tguAct = await activateLicense('cipher', tguSingle.cipher.keyCode, 'tgu');
  assert.equal(tguAct.success, true);
  assert.deepEqual(getLicenseStatus('tgu'), { cipher: true, basement: true });
  assert.equal(isWordExportLicensed(getLicenseStatus('tgu'), 'tgu'), true);

  // Для Теплофизики (C/B) и Экологии (E) создаются пары ключей
  const tfPair = await createLocalLicensePair('Петров П. П.', 'гр. 11004225', 'teplofiz');
  const ecoPair = await createLocalLicensePair('Сидоров С. С.', 'гр. 11004226', 'ecology');
  assert.ok(tfPair.basement);
  assert.ok(ecoPair.basement);
  assert.match(tfPair.cipher.keyCode, /^C-/);
  assert.match(tfPair.basement!.keyCode, /^B-/);
  assert.match(ecoPair.cipher.keyCode, /^E/);

  assert.equal(inferSubjectFromKeyCode('E1234-ABCD'), 'ecology');
  assert.equal(inferSubjectFromKeyCode('E-9988-7766'), 'ecology');
  assert.equal(inferSubjectFromKeyCode('C-1122-3344'), 'teplofiz');
  assert.equal(inferSubjectFromKeyCode('B-1122-3344'), 'teplofiz');
  assert.equal(inferSubjectFromKeyCode('TGU-1122-3344'), 'tgu');

  // Дополнительный ключ Теплофизики не подходит к основному scope
  const wrongScope = await activateLicense('cipher', tfPair.basement!.keyCode, 'teplofiz');
  assert.equal(wrongScope.success, false);

  // Отключаем лицензию ТГУ
  upsertLocalAdminLicense({ ...tguSingle.cipher, active: false });
  const disabledRes = await activateLicense('cipher', tguSingle.cipher.keyCode, 'tgu');
  assert.equal(disabledRes.success, false);
  assert.equal(disabledRes.disabled, true);
});

test('Пароль скрытой админ-вкладки и доступ к Word по обоим ключам', () => {
  assert.equal(verifyAdminPanelPassword('Vl192837465'), true);
  assert.equal(verifyAdminPanelPassword('vl192837465'), false);
  assert.equal(verifyAdminPanelPassword('Vl123654'), false);
  assert.equal(verifyAdminPanelPassword('V123654'), false);
  assert.equal(verifyAdminPanelPassword(''), false);

  assert.equal(isWordExportLicensed({ cipher: false, basement: false }, 'teplofiz'), false);
  assert.equal(isWordExportLicensed({ cipher: true, basement: false }, 'teplofiz'), false);
  assert.equal(isWordExportLicensed({ cipher: false, basement: true }, 'teplofiz'), false);
  assert.equal(isWordExportLicensed({ cipher: true, basement: true }, 'teplofiz'), true);
  // Для ТГУ достаточно единого ключа (cipher: true)
  assert.equal(isWordExportLicensed({ cipher: true, basement: false }, 'tgu'), true);
});

test('Настройки контактов автора: валидация Telegram, безопасные URL и профили', () => {
  const store = installMemoryLocalStorage();
  Object.defineProperty(globalThis, 'window', {
    value: {
      localStorage: globalThis.localStorage,
      dispatchEvent: () => true,
      addEventListener: () => {},
      removeEventListener: () => {},
    },
    configurable: true,
    writable: true,
  });

  assert.equal(normalizeTelegramHandle('@w_e_r_t_y_1'), '@w_e_r_t_y_1');
  assert.equal(normalizeTelegramHandle('new_admin_2026'), '@new_admin_2026');
  assert.equal(normalizeTelegramHandle('https://t.me/alt_account?start=1'), '@alt_account');
  assert.equal(normalizeTelegramHandle('t.me/test_user'), '@test_user');
  assert.equal(normalizeTelegramHandle('javascript:alert(1)'), null);
  assert.equal(normalizeTelegramHandle('ab'), null);
  assert.equal(normalizeTelegramHandle('@___'), null);
  assert.equal(normalizeTelegramHandle('bad handle!'), null);

  assert.equal(getSafeTelegramUrl('@alt_account'), 'https://t.me/alt_account');
  assert.equal(
    getSafeTelegramUrl('javascript:alert(1)'),
    `https://t.me/${DEFAULT_CREATOR_CONTACT.telegram.slice(1)}`
  );

  assert.equal(buildShortName('Иванов Пётр Сергеевич'), 'Иванов П. С.');
  assert.equal(buildShortName('Сидоров Алексей'), 'Сидоров А.');

  assert.equal(
    validateCreatorContactInput({
      fullName: 'Петров Иван Олегович',
      shortName: 'Петров И. О.',
      groupName: '11004225',
      telegram: '@petrov_dev',
      university: 'БНТУ',
    }),
    null
  );
  assert.ok(validateCreatorContactInput({ ...DEFAULT_CREATOR_CONTACT, telegram: 'javascript:x' }));

  saveLocalCreatorContact({
    fullName: 'Петров Иван Олегович',
    telegram: 'https://t.me/petrov_dev',
    groupName: '11004225',
  });
  const loaded = getLocalCreatorContact();
  assert.equal(loaded.fullName, 'Петров Иван Олегович');
  assert.equal(loaded.shortName, 'Петров И. О.');
  assert.equal(loaded.telegram, '@petrov_dev');

  const presets = saveCreatorContactPreset(loaded, 'Запасной аккаунт');
  assert.equal(presets.length, 1);
  assert.equal(getCreatorContactPresets()[0].label, 'Запасной аккаунт');
  const afterDel = deleteCreatorContactPreset(presets[0].id);
  assert.equal(afterDel.length, 0);
  assert.ok(store.size >= 1);
});

test('Схема приведения пустотной плиты (Рис. 3.2), формат Word и пароли доступа', async () => {
  assert.equal(await verifyWordPassword('1111304'), true);
  assert.equal(await verifyWordPassword('0000000'), false);
  assert.equal(await verifyExcelPassword('V123654'), true);
  assert.equal(await verifyExcelPassword('wrong'), false);

  const calc = calculateCoursework(PDF_REFERENCE_CIPHER);
  const svg = generateHollowCoreConversionDrawingSvg(calc);
  assert.ok(svg.startsWith('<svg'), 'Схема должна быть валидным SVG');
  assert.ok(svg.includes('Ø '), 'На схеме должен быть диаметр круглой пустоты Ø');
  assert.ok(svg.includes('h ='), 'На схеме должна быть высота плиты h');
  assert.ok(svg.includes('a ='), 'На схеме должен быть размер квадратной пустоты a');
  assert.ok(svg.includes('b₁ ='), 'На схеме должна быть ширина ребра b₁');
  assert.ok(svg.includes('δп ='), 'На схеме должна быть толщина полки δп');
  assert.ok(svg.includes('>а)<') && svg.includes('>б)<'), 'На схеме должны быть подписи а) и б)');

  const docxBuf = await buildCourseworkDocxBuffer(calc);
  const zip = await JSZip.loadAsync(docxBuf);
  const docXml = await zip.file('word/document.xml')!.async('string');
  assert.ok(
    docXml.includes('(рисунок 3.2)') && docXml.includes('многопустотной железобетонной плиты'),
    'Word-отчёт должен содержать ссылку на рисунок 3.2 со схемой приведения многопустотной плиты'
  );
  assert.ok(
    docXml.includes('Расчетные коэффициенты'),
    'Таблицы материалов в Word должны иметь объединённую шапку «Расчетные коэффициенты»'
  );
  assert.ok(
    docXml.includes('ИТОГО ПО ОКОННОМУ БЛОКУ'),
    'Таблица 5.1 в Word должна содержать строку «ИТОГО ПО ОКОННОМУ БЛОКУ»'
  );
  assert.ok(
    docXml.includes('Пример расчета для 1-го этажа'),
    'Раздел 5 в Word должен содержать подробный пример расчёта для 1-го этажа'
  );
  assert.ok(
    docXml.includes('<w:vMerge'),
    'Таблица 5.3 в Word должна содержать вертикально объединённые ячейки (<w:vMerge>)'
  );
});

test('Мастер-лицензия: полный доступ по одному ключу, без фиксации, переключение и отключение', async () => {
  installMemoryLocalStorage();

  const pairA = await createLocalLicensePair('Мастер А', 'админ', 'tgu');
  const pairB = await createLocalLicensePair('Обычный Б', 'студент', 'tgu');

  // Назначаем pairA мастер-лицензией
  setLocalMasterPair(pairA.cipher.pairId);
  const allAfterA = getAllLocalManagedLicenses();
  assert.equal(allAfterA.find((r) => r.keyHash === pairA.cipher.keyHash)?.isMaster, true);
  assert.equal(allAfterA.find((r) => r.keyHash === pairB.cipher.keyHash)?.isMaster, false);

  // Активация мастер-ключа открывает всё без фиксации варианта
  const act = await activateLicense('cipher', pairA.cipher.keyCode, 'tgu');
  assert.equal(act.success, true);
  assert.equal(act.isMaster, true);
  assert.equal(act.locked, false);
  assert.equal(isMasterLicenseActive('tgu'), true);
  assert.deepEqual(getLicenseStatus('tgu'), { cipher: true, basement: true });
  assert.equal(isWordExportLicensed(getLicenseStatus('tgu'), 'tgu'), true);

  // Фиксация расчёта для мастер-лицензии не должна срабатывать
  lockCalculation('cipher', PDF_REFERENCE_CIPHER, PDF_REFERENCE_CIPHER.rawCipher, 'tgu');
  assert.equal(isCalculationLocked('cipher', 'tgu'), false);

  // Сброс мастер-ключа снимает статус с pairA
  setLocalMasterKeysForSubject('tgu', []);
  assert.equal(isMasterLicenseActive('tgu'), false);
  const allAfterSwitch = getAllLocalManagedLicenses();
  assert.equal(allAfterSwitch.find((r) => r.keyHash === pairA.cipher.keyHash)?.isMaster, false);

  // Возвращаем мастер на pairA и отключаем ключ — отключённый мастер-ключ не работает
  clearAllLicenses('tgu');
  setLocalMasterKeysForSubject('tgu', [pairA.cipher.keyHash]);
  const currentMasterCipher = getAllLocalManagedLicenses().find(
    (r) => r.keyHash === pairA.cipher.keyHash
  )!;
  upsertLocalAdminLicense({ ...currentMasterCipher, active: false });
  const disabledAct = await activateLicense('cipher', pairA.cipher.keyCode, 'tgu');
  assert.equal(disabledAct.success, false);
  assert.equal(disabledAct.disabled, true);
  assert.equal(isMasterLicenseActive('tgu'), false);
});

test('Архив лицензий: скрытие без отключения, сохранение работоспособности и редактируемости', async () => {
  installMemoryLocalStorage();

  const pair = await createLocalLicensePair('Студент Архивный', 'гр. 11004224', 'teplofiz');
  setLocalPairArchived([pair.cipher, pair.basement!], true);

  const afterArchive = getAllLocalManagedLicenses();
  const archCipher = afterArchive.find((r) => r.keyHash === pair.cipher.keyHash)!;
  const archBasement = afterArchive.find((r) => r.keyHash === pair.basement!.keyHash)!;
  assert.equal(archCipher.archived, true);
  assert.equal(archBasement.archived, true);
  assert.equal(archCipher.active, true, 'Архивация не должна отключать ключ');
  assert.equal(archBasement.active, true, 'Архивация не должна отключать второй ключ');

  const act = await activateLicense('cipher', pair.cipher.keyCode, 'teplofiz');
  assert.equal(act.success, true);

  const updatedCipher = {
    ...PDF_REFERENCE_CIPHER,
    cityCode: 'Г27',
    rawCipher: 'Вариант 31 · ДКВР-10-13',
  };
  upsertLocalAdminLicense({
    ...archCipher,
    ownerName: 'Студент Архивный (изменён)',
    cipherSnapshot: updatedCipher,
    locked: true,
    rawCipherPreview: updatedCipher.rawCipher,
    adminRevision: 1,
  });
  const afterEdit = getAllLocalManagedLicenses().find((r) => r.keyHash === pair.cipher.keyHash)!;
  assert.equal(afterEdit.archived, true);
  assert.equal(afterEdit.active, true);
  assert.equal(afterEdit.ownerName, 'Студент Архивный (изменён)');

  setLocalPairArchived([afterEdit, archBasement], false);
  const restored = getAllLocalManagedLicenses().find((r) => r.keyHash === pair.cipher.keyHash)!;
  assert.equal(restored.archived, false);
  assert.equal(restored.active, true);
});

test('Изоляция лицензий по предметам: ТГУ, Экология и Теплофизика не активируют чужие приложения', async () => {
  installMemoryLocalStorage();

  const tfPair = await createLocalLicensePair('Студент ТФ', 'гр. 1', 'teplofiz');
  const tguPair = await createLocalLicensePair('Студент ТГУ', 'гр. 2', 'tgu');
  const ecoPair = await createLocalLicensePair('Студент ЭКО', 'гр. 3', 'ecology');

  assert.equal(inferSubjectFromKeyCode(tfPair.cipher.keyCode), 'teplofiz');
  assert.equal(inferSubjectFromKeyCode(tguPair.cipher.keyCode), 'tgu');
  assert.equal(inferSubjectFromKeyCode(ecoPair.cipher.keyCode), 'ecology');
  assert.equal(inferSubjectFromPairId(tfPair.cipher.pairId), 'teplofiz');
  assert.equal(inferSubjectFromPairId(tguPair.cipher.pairId), 'tgu');
  assert.equal(inferSubjectFromPairId(ecoPair.cipher.pairId), 'ecology');
  assert.equal(inferSubjectFromPairId(generatePairId('tgu')), 'tgu');
  assert.equal(inferSubjectFromPairId(generatePairId('teplofiz')), 'teplofiz');
  assert.equal(inferSubjectFromPairId(generatePairId('ecology')), 'ecology');

  assert.equal(tfPair.cipher.subject, 'teplofiz');
  assert.equal(tguPair.cipher.subject, 'tgu');
  assert.equal(ecoPair.cipher.subject, 'ecology');

  setLocalMasterKeysForSubject('tgu', [tguPair.cipher.keyHash]);
  setLocalMasterKeysForSubject('ecology', [ecoPair.cipher.keyHash]);

  // Попытка активировать приложение по умолчанию (ТГУ) ключом Теплофизики или Экологии — отказ
  const tfIntoTguDefault = await activateLicense('cipher', tfPair.cipher.keyCode);
  assert.equal(tfIntoTguDefault.success, false);
  assert.equal(tfIntoTguDefault.wrongSubject, true);
  assert.equal(isMasterLicenseActive(), false);
  assert.equal(isLicenseActive('cipher'), false);

  const builtInTfIntoTgu = await activateLicense('cipher', 'CIPHER-DEMO-2026-X1');
  assert.equal(builtInTfIntoTgu.success, false);
  assert.equal(builtInTfIntoTgu.wrongSubject, true);

  // Попытка активировать Теплофизику ключом ТГУ — отказ
  const tguIntoTf = await activateLicense('cipher', tguPair.cipher.keyCode, 'teplofiz');
  assert.equal(tguIntoTf.success, false);
  assert.equal(tguIntoTf.wrongSubject, true);
  assert.equal(isMasterLicenseActive('teplofiz'), false);
  assert.equal(isLicenseActive('cipher', 'teplofiz'), false);

  // Попытка активировать Теплофизику ключом Экологии — отказ
  const ecoIntoTf = await activateLicense('cipher', ecoPair.cipher.keyCode, 'teplofiz');
  assert.equal(ecoIntoTf.success, false);
  assert.equal(ecoIntoTf.wrongSubject, true);
  assert.equal(isMasterLicenseActive('teplofiz'), false);

  // Попытка активировать ТГУ ключом Экологии — отказ
  const ecoIntoTgu = await activateLicense('cipher', ecoPair.cipher.keyCode, 'tgu');
  assert.equal(ecoIntoTgu.success, false);
  assert.equal(ecoIntoTgu.wrongSubject, true);

  // Каждый ключ активирует ТОЛЬКО свой предмет
  const tguSelf = await activateLicense('cipher', tguPair.cipher.keyCode);
  assert.equal(tguSelf.success, true);
  assert.equal(tguSelf.isMaster, true);
  assert.equal(tguSelf.subject, 'tgu');
  assert.deepEqual(getLicenseStatus('tgu'), { cipher: true, basement: true });
  assert.deepEqual(getLicenseStatus('teplofiz'), { cipher: false, basement: false });

  const tfSelf = await activateLicense('cipher', tfPair.cipher.keyCode, 'teplofiz');
  assert.equal(tfSelf.success, true);
  assert.equal(tfSelf.subject, 'teplofiz');
  assert.deepEqual(getLicenseStatus('teplofiz'), { cipher: true, basement: false });

  const ecoSelf = await activateLicense('cipher', ecoPair.cipher.keyCode, 'ecology');
  assert.equal(ecoSelf.success, true);
  assert.equal(ecoSelf.isMaster, true);
  assert.equal(ecoSelf.subject, 'ecology');
  assert.deepEqual(getLicenseStatus('ecology'), { cipher: true, basement: true });
});

test('До 3 независимых мастер-ключей на каждый предмет (Теплофизика, ТГУ, Экология)', async () => {
  installMemoryLocalStorage();
  assert.equal(MAX_MASTER_KEYS_PER_SUBJECT, 3);

  const tf1 = await createLocalLicensePair('ТФ-1', '', 'teplofiz');
  const tf2 = await createLocalLicensePair('ТФ-2', '', 'teplofiz');
  const tgu1 = await createLocalLicensePair('ТГУ-1', '', 'tgu');
  const tgu2 = await createLocalLicensePair('ТГУ-2', '', 'tgu');
  const tgu3 = await createLocalLicensePair('ТГУ-3', '', 'tgu');
  const tgu4 = await createLocalLicensePair('ТГУ-4', '', 'tgu');
  const eco1 = await createLocalLicensePair('ЭКО-1', '', 'ecology');
  const eco2 = await createLocalLicensePair('ЭКО-2', '', 'ecology');

  assert.equal(toggleLocalMasterKey(tgu1.cipher.keyHash, true).ok, true);
  assert.equal(toggleLocalMasterKey(tgu2.cipher.keyHash, true).ok, true);
  assert.equal(toggleLocalMasterKey(tgu3.cipher.keyHash, true).ok, true);

  // 4-й мастер-ключ в ТГУ должен отклоняться
  const fourthTgu = toggleLocalMasterKey(tgu4.cipher.keyHash, true);
  assert.equal(fourthTgu.ok, false);
  assert.equal(getLocalMasterKeyHashes('tgu').length, 3);

  setLocalMasterKeysForSubject('teplofiz', [
    tf1.cipher.keyHash,
    tf1.basement!.keyHash,
    tf2.cipher.keyHash,
  ]);
  setLocalMasterKeysForSubject('ecology', [
    eco1.cipher.keyHash,
    eco1.basement!.keyHash,
    eco2.cipher.keyHash,
  ]);

  assert.equal(getLocalMasterKeyHashes('teplofiz').length, 3);
  assert.equal(getLocalMasterKeyHashes('tgu').length, 3);
  assert.equal(getLocalMasterKeyHashes('ecology').length, 3);

  const all = getAllLocalManagedLicenses();
  assert.equal(all.filter((r) => r.subject === 'teplofiz' && r.isMaster).length, 3);
  assert.equal(all.filter((r) => r.subject === 'tgu' && r.isMaster).length, 3);
  assert.equal(all.filter((r) => r.subject === 'ecology' && r.isMaster).length, 3);

  for (const mRec of [tgu1.cipher, tgu2.cipher, tgu3.cipher]) {
    clearAllLicenses('tgu');
    const res = await activateLicense('cipher', mRec.keyCode);
    assert.equal(res.success, true);
    assert.equal(res.isMaster, true);
    assert.equal(isMasterLicenseActive('tgu'), true);
    assert.deepEqual(getLicenseStatus('tgu'), { cipher: true, basement: true });
  }

  setLocalMasterKeysForSubject('ecology', []);
  assert.equal(getLocalMasterKeyHashes('ecology').length, 0);
  assert.equal(getLocalMasterKeyHashes('tgu').length, 3);
  assert.equal(getLocalMasterKeyHashes('teplofiz').length, 3);
});

test('Единый ключ UNI-XXXX и гранулярные права на 5 расчётов (пресеты и точечное переключение)', async () => {
  installMemoryLocalStorage();

  // Проверка пресетов
  const tfPreset = getPresetCalculations('thermophysics');
  assert.equal(detectPresetFromCalculations(tfPreset), 'thermophysics');
  assert.equal(tfPreset.thermophysics_1, true);
  assert.equal(tfPreset.thermophysics_2, true);
  assert.equal(tfPreset.ecology_1, false);
  assert.equal(tfPreset.tgu_1, false);

  const allPreset = getPresetCalculations('all');
  assert.equal(detectPresetFromCalculations(allPreset), 'all');
  assert.equal(allPreset.tgu_1, true);

  // Создаём один единый ключ сразу для ТФ-1, ЭКО-2 и ТГУ (без ТФ-2 и ЭКО-1)
  const unified = await createUnifiedLicenseLocal({
    ownerName: 'Смирнов Алексей',
    telegram: 'https://t.me/smirnov_dev',
    phone: '+375291234567',
    notes: 'гр. 11004226',
    enabledCalculations: {
      thermophysics_1: true,
      thermophysics_2: false,
      ecology_1: false,
      ecology_2: true,
      tgu_1: true,
    },
  });

  assert.match(unified.keyCode, /^UNI-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
  assert.equal(unified.telegram, '@smirnov_dev');
  assert.equal(unified.phone, '+375 (29) 123-45-67');

  // 1. В Теплофизике должен открыться ТОЛЬКО расчёт 1 (thermophysics_1), но НЕ расчёт 2 (thermophysics_2)
  const tfAct = await activateUnifiedLicense(unified.keyCode, 'thermophysics', 'cipher');
  assert.equal(tfAct.success, true);
  assert.equal(isCalculationEnabled('thermophysics_1'), true);
  assert.equal(isCalculationEnabled('thermophysics_2'), false);
  assert.deepEqual(getLicenseStatus('teplofiz'), { cipher: true, basement: false });

  // Попытка отдельно активировать отключённый scope basement — отказ
  const tfDeniedBasement = await activateUnifiedLicense(unified.keyCode, 'thermophysics', 'basement');
  assert.equal(tfDeniedBasement.success, false);
  assert.equal(tfDeniedBasement.missingCalculationAccess, true);

  // 2. В Экологии открыт ТОЛЬКО расчёт 2 (ecology_2)
  const ecoAct = await activateUnifiedLicense(unified.keyCode, 'ecology', 'basement');
  assert.equal(ecoAct.success, true);
  assert.equal(isCalculationEnabled('ecology_1'), false);
  assert.equal(isCalculationEnabled('ecology_2'), true);

  // 3. В ТГУ открыт расчёт tgu_1
  const tguAct = await activateUnifiedLicense(unified.keyCode, 'tgu');
  assert.equal(tguAct.success, true);
  assert.equal(isCalculationEnabled('tgu_1'), true);

  // 4. Админ включает thermophysics_2 и отключает tgu_1 с увеличением adminRevision
  const latestRec = getAllLocalManagedLicenses().find((r) => r.keyHash === unified.keyHash)!;
  upsertLocalAdminLicense({
    ...latestRec,
    enabledCalculations: {
      ...latestRec.enabledCalculations,
      thermophysics_2: true,
      tgu_1: false,
    },
    adminRevision: latestRec.adminRevision + 1,
  });

  assert.equal(isCalculationEnabled('thermophysics_2'), true);
  assert.equal(isCalculationEnabled('tgu_1'), false);

  // Повторный ввод ключа в ТГУ теперь отклоняется, так как tgu_1 выключен
  const tguAfterRevoke = await activateUnifiedLicense(unified.keyCode, 'tgu');
  assert.equal(tguAfterRevoke.success, false);
  assert.equal(tguAfterRevoke.missingCalculationAccess, true);
});

test('Мастер-лицензии по 3 на каждое приложение (независимость ТФ / ЭКО / ТГУ для единых ключей)', async () => {
  installMemoryLocalStorage();
  assert.equal(MAX_MASTER_KEYS_PER_APP, 3);

  const keys = await Promise.all(
    ['Ключ 1', 'Ключ 2', 'Ключ 3', 'Ключ 4'].map((name) =>
      createUnifiedLicenseLocal({
        ownerName: name,
        enabledCalculations: getPresetCalculations('all'),
      })
    )
  );

  // Один и тот же ключ можно сделать мастером для ТФ и ТГУ, не делая его мастером для ЭКО
  assert.equal(toggleLocalMasterKeyForApp(keys[0].keyHash, 'thermophysics', true).ok, true);
  assert.equal(toggleLocalMasterKeyForApp(keys[0].keyHash, 'tgu', true).ok, true);
  assert.equal(toggleLocalMasterKeyForApp(keys[1].keyHash, 'thermophysics', true).ok, true);
  assert.equal(toggleLocalMasterKeyForApp(keys[2].keyHash, 'thermophysics', true).ok, true);

  // 4-й мастер в ТФ должен отклоняться, но в ТГУ и Экологии места ещё есть
  const fourthTf = toggleLocalMasterKeyForApp(keys[3].keyHash, 'thermophysics', true);
  assert.equal(fourthTf.ok, false);
  assert.equal(getLocalMasterKeyHashesForApp('thermophysics').length, 3);
  assert.equal(getLocalMasterKeyHashesForApp('tgu').length, 1);
  assert.equal(getLocalMasterKeyHashesForApp('ecology').length, 0);

  // Проверяем независимость при установке массива мастер-ключей для Экологии
  setLocalMasterKeysForApp('ecology', [keys[1].keyHash, keys[2].keyHash, keys[3].keyHash]);
  assert.equal(getLocalMasterKeyHashesForApp('ecology').length, 3);
  assert.equal(getLocalMasterKeyHashesForApp('thermophysics').length, 3);
  assert.equal(getLocalMasterKeyHashesForApp('tgu').length, 1);

  // Активируем keys[0] в ТФ -> мастер; в ЭКО -> обычный ключ (не мастер!)
  await activateUnifiedLicense(keys[0].keyCode, 'thermophysics');
  assert.equal(isMasterLicenseActiveForApp('thermophysics'), true);
  await activateUnifiedLicense(keys[0].keyCode, 'ecology');
  assert.equal(isMasterLicenseActiveForApp('ecology'), false);
});

test('Валидация контактов лицензии (Telegram и телефон)', () => {
  assert.equal(normalizeLicenseTelegram('https://t.me/test_user_99?start=1'), '@test_user_99');
  assert.equal(normalizeLicenseTelegram('t.me/my_nick'), '@my_nick');
  assert.equal(normalizeLicenseTelegram(''), '');
  assert.equal(normalizeLicenseTelegram('javascript:alert(1)'), null);
  assert.equal(getSafeLicenseTelegramUrl('@my_nick'), 'https://t.me/my_nick');
  assert.equal(getSafeLicenseTelegramUrl('ab'), null);

  assert.equal(normalizeLicensePhone('+375291112233'), '+375 (29) 111-22-33');
  assert.equal(normalizeLicensePhone('89161234567'), '+7 (916) 123-45-67');
  assert.equal(normalizeLicensePhone(''), '');
  assert.equal(normalizeLicensePhone('123'), null);
  assert.equal(getSafeTelHref('+375 (29) 111-22-33'), 'tel:+375291112233');

  const ok = validateLicenseContacts({ telegram: 'user_ok', phone: '+375 33 555 44 11' });
  assert.equal(ok.ok, true);
  assert.equal(ok.telegram, '@user_ok');
  assert.equal(ok.phone, '+375 (33) 555-44-11');

  const badTg = validateLicenseContacts({ telegram: 'bad user!', phone: '' });
  assert.equal(badTg.ok, false);
  assert.ok(badTg.error);

  const badPhone = validateLicenseContacts({ telegram: '@valid_tg', phone: '12' });
  assert.equal(badPhone.ok, false);
  assert.ok(badPhone.error);
});

test('Заявки на изменение расчёта (change_requests): создание, валидация, смена статуса и удаление', async () => {
  installMemoryLocalStorage();

  await assert.rejects(() =>
    submitChangeRequest({
      appId: 'tgu',
      requesterName: '   ',
      message: 'Поменять вариант расчёта',
    })
  );
  await assert.rejects(() =>
    submitChangeRequest({
      appId: 'thermophysics',
      requesterName: 'Иван',
      message: 'нет',
    })
  );
  await assert.rejects(() =>
    submitChangeRequest({
      appId: 'ecology',
      requesterName: 'Ольга',
      telegram: 'invalid handle!',
      message: 'Прошу открыть второй расчёт',
    })
  );

  const req = await submitChangeRequest({
    appId: 'thermophysics',
    requesterName: 'Ковалёв Дмитрий',
    telegram: 't.me/kovalev_dm',
    phone: '+375297778899',
    keyHash: 'a'.repeat(64),
    keyPreview: 'UNI-1234-****',
    message: 'Прошу сбросить фиксацию варианта и открыть ТФ-2',
    requestedCalculations: ['thermophysics_1', 'thermophysics_2'],
  });

  assert.equal(req.appId, 'thermophysics');
  assert.equal(req.appLabel, 'Теплофизика');
  assert.equal(req.telegram, '@kovalev_dm');
  assert.equal(req.phone, '+375 (29) 777-88-99');
  assert.equal(req.status, 'new');

  let list = getLocalChangeRequests();
  assert.equal(list.length, 1);
  assert.equal(list[0].id, req.id);

  updateLocalChangeRequestStatus(req.id, 'resolved', 'Сбросили фиксацию, ТФ-2 открыт');
  list = getLocalChangeRequests();
  assert.equal(list[0].status, 'resolved');
  assert.equal(list[0].adminComment, 'Сбросили фиксацию, ТФ-2 открыт');
  assert.ok(list[0].resolvedAt);

  deleteLocalChangeRequest(req.id);
  assert.equal(getLocalChangeRequests().length, 0);
});

test('Экспорт реестра лицензий в Excel (.xlsx) с контактами, 5 расчётами и мастер-приложениями', async () => {
  installMemoryLocalStorage();

  const u1 = await createUnifiedLicenseLocal({
    ownerName: 'Новиков Сергей',
    telegram: '@novikov_tg',
    phone: '+375441234567',
    notes: 'Полный доступ',
    enabledCalculations: getPresetCalculations('all'),
    masterApps: ['thermophysics', 'tgu'],
  });

  const buffer = await buildLicensesRegistryBuffer([u1]);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);

  const ws = wb.getWorksheet('Реестр лицензий');
  assert.ok(ws, 'Должен присутствовать лист «Реестр лицензий»');

  const headerValues = ws!.getRow(1).values as unknown[];
  assert.ok(headerValues.includes('Telegram'));
  assert.ok(headerValues.includes('Телефон'));
  assert.ok(headerValues.includes('ТФ-1 (Шифр)'));
  assert.ok(headerValues.includes('ТГУ'));
  assert.ok(headerValues.includes('Мастер-доступ'));

  const dataRow = ws!.getRow(2).values as unknown[];
  assert.ok(dataRow.includes('Новиков Сергей'));
  assert.ok(dataRow.includes('@novikov_tg'));
  assert.ok(dataRow.includes('+375 (44) 123-45-67'));
  assert.ok(dataRow.includes(u1.keyCode));
  assert.ok(dataRow.includes('Теплофизика, ТГУ'));
});

test('Структурированные изменения в заявке (sanitizeRequestedChanges) и авто-применение к ТГУ', async () => {
  installMemoryLocalStorage();

  // 1. Валидация и обрезка sanitizeRequestedChanges (максимум 10 позиций)
  const rawItems = Array.from({ length: 14 }, (_, idx) => ({
    fieldKey: `k_${idx}`,
    fieldLabel: `  Параметр ${idx}  `,
    currentValue: `  Было ${idx}  `,
    targetValue: idx === 2 ? '   ' : `  Надо ${idx}  `,
  }));
  const sanitized = sanitizeRequestedChanges(rawItems);
  assert.equal(sanitized.length, 10);
  assert.equal(sanitized[0].fieldLabel, 'Параметр 0');
  assert.equal(sanitized[0].currentValue, 'Было 0');
  assert.equal(sanitized[0].targetValue, 'Надо 0');
  // Позиция без targetValue должна быть пропущена
  assert.ok(!sanitized.some((i) => i.fieldKey === 'k_2'));

  // 2. Подача заявки только с указанными параметрами (message формируется автоматически)
  const req = await submitChangeRequest({
    appId: 'tgu',
    requesterName: 'Орлов Максим',
    message: '',
    requestedChanges: [
      {
        fieldKey: 'fuelCode',
        fieldLabel: 'Вариант топлива (00–46)',
        currentValue: '31',
        targetValue: '05 (Донецкий АШ)',
      },
      {
        fieldKey: 'loadRatio',
        fieldLabel: 'Нагрузка котла β',
        currentValue: '1.0',
        targetValue: '0.85',
      },
      {
        fieldKey: 'exitGasTempC',
        fieldLabel: 'Температура уходящих газов ϑ_ух',
        currentValue: '140 °C',
        targetValue: '155 °C',
      },
      {
        fieldKey: 'economizerPipeLengthMm',
        fieldLabel: 'Длина чугунной трубы ВТИ',
        currentValue: '2000 мм',
        targetValue: '2500 мм',
      },
      {
        fieldKey: 'unlock',
        fieldLabel: 'Снять фиксацию варианта',
        currentValue: 'Зафиксирован',
        targetValue: 'Разрешить выбор нового варианта',
      },
    ],
  });
  assert.equal(req.requestedChanges?.length, 5);
  assert.ok(req.message.includes('Вариант топлива'));

  // 3. Автоматическое применение изменений к TguCourseworkInput
  const baseTgu = { ...DEFAULT_TGU_SARATOV_MOSCOW_INPUT, boilerId: 'kv-gm-10' }; // газомазутный КВ-ГМ-10
  const applied = applyRequestedChangesToTguInput(baseTgu, req.requestedChanges);
  assert.equal(applied.hasParamPatch, true);
  assert.equal(applied.shouldUnlock, true);
  assert.equal(applied.nextInput.fuelCode, '05');
  assert.notEqual(
    applied.nextInput.boilerId,
    baseTgu.boilerId,
    'При смене газа на уголь должен подбираться совместимый котёл'
  );
  assert.equal(applied.nextInput.loadRatio, 0.85);
  assert.equal(applied.nextInput.exitGasTempC, 155);
  assert.equal(applied.nextInput.economizerPipeLengthMm, 2500);
  assert.ok(applied.diffs.some((d) => d.fieldLabel.includes('Топливо')));
  assert.ok(applied.diffs.some((d) => d.fieldLabel.includes('Фиксация')));

  // 4. Сопоставление заявки с лицензией (по keyHash, keyPreview и имени)
  const u = await createUnifiedLicenseLocal({
    ownerName: 'Орлов Максим',
    enabledCalculations: getPresetCalculations('tgu'),
  });
  assert.equal(
    doesRequestMatchLicenseRecords(
      { ...req, keyHash: u.keyHash, keyPreview: undefined },
      [u]
    ),
    true
  );
  assert.equal(
    doesRequestMatchLicenseRecords(
      { ...req, keyHash: undefined, keyPreview: u.keyHash.slice(0, 8) },
      [u]
    ),
    true
  );
  assert.equal(
    doesRequestMatchLicenseRecords(
      { ...req, keyHash: undefined, keyPreview: undefined, requesterName: 'орлов максим' },
      [u],
      u.ownerName
    ),
    true
  );
});

test('История изменений лицензий (recordLicenseChangeHistory) и настройки уведомлений', async () => {
  installMemoryLocalStorage();

  const entry = await recordLicenseChangeHistory({
    keyHash: 'b'.repeat(64),
    keyPreview: 'UNI-AAAA-****',
    ownerName: 'Волкова Елена',
    appId: 'tgu',
    actionType: 'request_applied',
    changes: [
      { fieldLabel: 'Топливо (ТГУ)', oldValue: '31 — Саратов — Москва', newValue: '35 — Уренгой' },
      { fieldLabel: 'Нагрузка β', oldValue: '1.0', newValue: '0.9' },
    ],
    comment: 'Применено по запросу',
  });

  const hist = getLocalChangeHistory();
  assert.equal(hist.length, 1);
  assert.equal(hist[0].id, entry.id);
  assert.equal(hist[0].changes.length, 2);

  deleteLocalChangeHistoryEntry(entry.id);
  assert.equal(getLocalChangeHistory().length, 0);

  // Санитизация настроек уведомлений
  const sanitized = sanitizeAdminNotificationSettings({
    emailNotifyEnabled: true,
    adminEmail: '  vladautodesk2024@gmail.com  ',
    webhookNotifyEnabled: true,
    webhookUrl: 'http://insecure.example.com/hook',
    telegramBotToken: ' 123:TOKEN ',
    telegramChatId: ' 998877 ',
  });
  assert.equal(sanitized.adminEmail, 'vladautodesk2024@gmail.com');
  assert.equal(sanitized.webhookNotifyEnabled, false, 'Не-https webhook должен отклоняться');
  assert.equal(sanitized.webhookUrl, '');
  assert.equal(sanitized.telegramBotToken, '123:TOKEN');
  assert.equal(sanitized.telegramChatId, '998877');

  // Дедупликация уведомлений
  assert.equal(hasRequestBeenNotified('req_123'), false);
  assert.equal(markRequestNotified('req_123'), true);
  assert.equal(hasRequestBeenNotified('req_123'), true);
  assert.equal(markRequestNotified('req_123'), false);
});

test('Модуль 5 расчётов allowedModules (calc_1..calc_5): маппинг, активация calc_5 и adminRevision', async () => {
  installMemoryLocalStorage();

  const calcs = getPresetCalculations('tgu');
  const mods = enabledCalculationsToAllowedModules(calcs);
  assert.deepEqual(mods, {
    calc_1: false,
    calc_2: false,
    calc_3: false,
    calc_4: false,
    calc_5: true,
  });
  assert.deepEqual(allowedModulesToEnabledCalculations(mods), calcs);

  // Нормализация из одного лишь allowedModules (без enabledCalculations)
  const fromModsOnly = normalizeEnabledCalculations(undefined, undefined, {
    calc_1: true,
    calc_3: true,
    calc_5: false,
  });
  assert.deepEqual(fromModsOnly, {
    thermophysics_1: true,
    thermophysics_2: false,
    ecology_1: true,
    ecology_2: false,
    tgu_1: false,
  });
  assert.deepEqual(normalizeAllowedModules(undefined, fromModsOnly), {
    calc_1: true,
    calc_2: false,
    calc_3: true,
    calc_4: false,
    calc_5: false,
  });

  // Создаём единый ключ с allowedModules (calc_1 и calc_5)
  const customMods = {
    ...emptyAllowedModules(),
    calc_1: true,
    calc_5: true,
  };
  const unified = await createUnifiedLicenseLocal({
    ownerName: 'Модульный Тест',
    enabledCalculations: allowedModulesToEnabledCalculations(customMods),
    allowedModules: customMods,
  });
  assert.deepEqual(unified.allowedModules, customMods);
  assert.equal(unified.enabledCalculations.tgu_1, true);
  assert.equal(unified.enabledCalculations.thermophysics_1, true);

  const actTgu = await activateUnifiedLicense(unified.keyCode, 'tgu');
  assert.equal(actTgu.success, true);
  assert.deepEqual(actTgu.allowedModules, customMods);
  assert.equal(isModuleAllowed('calc_5'), true);
  assert.equal(isModuleAllowed('calc_4'), false);

  const actTf = await activateUnifiedLicense(unified.keyCode, 'thermophysics', 'cipher');
  assert.equal(actTf.success, true);
  assert.equal(isModuleAllowed('calc_1'), true);
  assert.equal(isModuleAllowed('calc_2'), false);

  // Отключаем calc_5 и увеличиваем adminRevision — доступ к calc_5 снимается немедленно
  const rec = getAllLocalManagedLicenses().find((r) => r.keyHash === unified.keyHash)!;
  upsertLocalAdminLicense({
    ...rec,
    enabledCalculations: { ...rec.enabledCalculations, tgu_1: false },
    allowedModules: { ...customMods, calc_5: false },
    adminRevision: rec.adminRevision + 1,
  });
  assert.equal(isModuleAllowed('calc_5'), false);
  assert.equal(isModuleAllowed('calc_1'), true);
});

