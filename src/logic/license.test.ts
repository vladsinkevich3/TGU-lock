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
  setLocalMasterKeysForSubject,
  toggleLocalMasterKey,
  isLicenseActive,
} from './license';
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

test('Админ-пара ключей: формат, перекрёстная защита и отключение лицензии', async () => {
  installMemoryLocalStorage();

  const pair = await createLocalLicensePair('Иванов И. И.', 'гр. 11004224', 'tgu');
  assert.equal(pair.cipher.pairId, pair.basement.pairId);
  assert.equal(pair.cipher.scope, 'cipher');
  assert.equal(pair.basement.scope, 'basement');
  assert.match(pair.cipher.keyCode, /^TGU-[A-Z0-9-]+$/);
  assert.match(pair.basement.keyCode, /^TGU-[A-Z0-9-]+$/);
  assert.notEqual(pair.cipher.keyCode, pair.basement.keyCode);

  // Дополнительный ключ не подходит к основному scope
  const wrongScope = await activateLicense('cipher', pair.basement.keyCode);
  assert.equal(wrongScope.success, false);

  // Отключаем лицензию cipher
  upsertLocalAdminLicense({ ...pair.cipher, active: false });
  const disabledRes = await activateLicense('cipher', pair.cipher.keyCode);
  assert.equal(disabledRes.success, false);
  assert.equal(disabledRes.disabled, true);
});

test('Пароль скрытой админ-вкладки и доступ к Word по обоим ключам', () => {
  assert.equal(verifyAdminPanelPassword('Vl192837465'), true);
  assert.equal(verifyAdminPanelPassword('vl192837465'), false);
  assert.equal(verifyAdminPanelPassword('Vl123654'), false);
  assert.equal(verifyAdminPanelPassword('V123654'), false);
  assert.equal(verifyAdminPanelPassword(''), false);

  assert.equal(isWordExportLicensed({ cipher: false, basement: false }), false);
  assert.equal(isWordExportLicensed({ cipher: true, basement: false }), false);
  assert.equal(isWordExportLicensed({ cipher: false, basement: true }), false);
  assert.equal(isWordExportLicensed({ cipher: true, basement: true }), true);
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
  assert.equal(allAfterA.find((r) => r.keyHash === pairA.basement.keyHash)?.isMaster, true);
  assert.equal(allAfterA.find((r) => r.keyHash === pairB.cipher.keyHash)?.isMaster, false);

  // Активация мастер-ключа открывает ОБА раздела для ТГУ
  const act = await activateLicense('basement', pairA.cipher.keyCode, 'tgu');
  assert.equal(act.success, true);
  assert.equal(act.isMaster, true);
  assert.equal(act.locked, false);
  assert.equal(isMasterLicenseActive('tgu'), true);
  assert.deepEqual(getLicenseStatus('tgu'), { cipher: true, basement: true });
  assert.equal(isWordExportLicensed(getLicenseStatus('tgu')), true);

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

  const pair = await createLocalLicensePair('Студент Архивный', 'гр. 11004224', 'tgu');
  setLocalPairArchived([pair.cipher, pair.basement], true);

  const afterArchive = getAllLocalManagedLicenses();
  const archCipher = afterArchive.find((r) => r.keyHash === pair.cipher.keyHash)!;
  const archBasement = afterArchive.find((r) => r.keyHash === pair.basement.keyHash)!;
  assert.equal(archCipher.archived, true);
  assert.equal(archBasement.archived, true);
  assert.equal(archCipher.active, true, 'Архивация не должна отключать ключ');
  assert.equal(archBasement.active, true, 'Архивация не должна отключать второй ключ');

  const act = await activateLicense('cipher', pair.cipher.keyCode, 'tgu');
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

test('Изоляция лицензий по предметам: ТГУ, Экология и Теплофизика не активируют чужие приложения (даже мастер-ключи)', async () => {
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

  // Назначаем мастер-ключи для ТГУ и Экологии
  setLocalMasterKeysForSubject('tgu', [tguPair.cipher.keyHash]);
  setLocalMasterKeysForSubject('ecology', [ecoPair.cipher.keyHash]);

  // Попытка активировать приложение по умолчанию (ТГУ) ключом Теплофизики или Экологии — СТРОГИЙ ОТКАЗ
  const tfIntoTguDefault = await activateLicense('cipher', tfPair.cipher.keyCode);
  assert.equal(tfIntoTguDefault.success, false);
  assert.equal(tfIntoTguDefault.wrongSubject, true);
  assert.equal(isMasterLicenseActive(), false);
  assert.equal(isLicenseActive('cipher'), false);

  const builtInTfIntoTgu = await activateLicense('cipher', 'CIPHER-DEMO-2026-X1');
  assert.equal(builtInTfIntoTgu.success, false);
  assert.equal(builtInTfIntoTgu.wrongSubject, true);

  // Попытка активировать Теплофизику ключом ТГУ (обычным или мастер) — СТРОГИЙ ОТКАЗ
  const tguIntoTf = await activateLicense('cipher', tguPair.cipher.keyCode, 'teplofiz');
  assert.equal(tguIntoTf.success, false);
  assert.equal(tguIntoTf.wrongSubject, true);
  assert.equal(isMasterLicenseActive('teplofiz'), false);
  assert.equal(isLicenseActive('cipher', 'teplofiz'), false);

  const tguBasementIntoTf = await activateLicense('basement', tguPair.basement.keyCode, 'teplofiz');
  assert.equal(tguBasementIntoTf.success, false);
  assert.equal(tguBasementIntoTf.wrongSubject, true);

  // Попытка активировать Теплофизику ключом Экологии (включая мастер) — СТРОГИЙ ОТКАЗ
  const ecoIntoTf = await activateLicense('cipher', ecoPair.cipher.keyCode, 'teplofiz');
  assert.equal(ecoIntoTf.success, false);
  assert.equal(ecoIntoTf.wrongSubject, true);
  assert.equal(isMasterLicenseActive('teplofiz'), false);
  assert.equal(isLicenseActive('basement', 'teplofiz'), false);

  // Попытка активировать ТГУ ключом Экологии — ОТКАЗ
  const ecoIntoTgu = await activateLicense('cipher', ecoPair.cipher.keyCode, 'tgu');
  assert.equal(ecoIntoTgu.success, false);
  assert.equal(ecoIntoTgu.wrongSubject, true);

  // Каждый ключ активирует ТОЛЬКО свой предмет в своём изолированном хранилище
  const tguSelf = await activateLicense('cipher', tguPair.cipher.keyCode);
  assert.equal(tguSelf.success, true);
  assert.equal(tguSelf.isMaster, true);
  assert.equal(tguSelf.subject, 'tgu');
  assert.deepEqual(getLicenseStatus('tgu'), { cipher: true, basement: true });
  assert.deepEqual(getLicenseStatus('teplofiz'), { cipher: false, basement: false });
  assert.equal(isMasterLicenseActive('tgu'), true);
  assert.equal(isMasterLicenseActive('teplofiz'), false);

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
  const eco1 = await createLocalLicensePair('ЭКО-1', '', 'ecology');
  const eco2 = await createLocalLicensePair('ЭКО-2', '', 'ecology');

  // Выбираем 3 мастер-ключа для ТГУ (основного предмета текущей сборки)
  assert.equal(toggleLocalMasterKey(tgu1.cipher.keyHash, true).ok, true);
  assert.equal(toggleLocalMasterKey(tgu1.basement.keyHash, true).ok, true);
  assert.equal(toggleLocalMasterKey(tgu2.cipher.keyHash, true).ok, true);

  // 4-й мастер-ключ в ТГУ должен отклоняться
  const fourthTgu = toggleLocalMasterKey(tgu2.basement.keyHash, true);
  assert.equal(fourthTgu.ok, false);
  assert.equal(getLocalMasterKeyHashes('tgu').length, 3);

  // Одновременно можно выбрать по 3 мастер-ключа для Теплофизики и Экологии без сброса ТГУ
  setLocalMasterKeysForSubject('teplofiz', [
    tf1.cipher.keyHash,
    tf1.basement.keyHash,
    tf2.cipher.keyHash,
  ]);
  setLocalMasterKeysForSubject('ecology', [
    eco1.cipher.keyHash,
    eco1.basement.keyHash,
    eco2.cipher.keyHash,
  ]);

  assert.equal(getLocalMasterKeyHashes('teplofiz').length, 3);
  assert.equal(getLocalMasterKeyHashes('tgu').length, 3);
  assert.equal(getLocalMasterKeyHashes('ecology').length, 3);

  const all = getAllLocalManagedLicenses();
  const tfMasters = all.filter((r) => r.subject === 'teplofiz' && r.isMaster);
  const tguMasters = all.filter((r) => r.subject === 'tgu' && r.isMaster);
  const ecoMasters = all.filter((r) => r.subject === 'ecology' && r.isMaster);
  assert.equal(tfMasters.length, 3);
  assert.equal(tguMasters.length, 3);
  assert.equal(ecoMasters.length, 3);

  // Проверяем, что каждый из 3 мастер-ключей ТГУ активирует приложение без ограничений
  for (const mRec of [tgu1.cipher, tgu1.basement, tgu2.cipher]) {
    clearAllLicenses('tgu');
    const res = await activateLicense('basement', mRec.keyCode);
    assert.equal(res.success, true);
    assert.equal(res.isMaster, true);
    assert.equal(isMasterLicenseActive('tgu'), true);
    assert.deepEqual(getLicenseStatus('tgu'), { cipher: true, basement: true });
  }

  // Сброс мастер-ключей для Экологии не затрагивает ТГУ и Теплофизику
  setLocalMasterKeysForSubject('ecology', []);
  assert.equal(getLocalMasterKeyHashes('ecology').length, 0);
  assert.equal(getLocalMasterKeyHashes('tgu').length, 3);
  assert.equal(getLocalMasterKeyHashes('teplofiz').length, 3);
});

