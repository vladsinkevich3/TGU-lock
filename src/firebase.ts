/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Инициализация Firebase SDK (Firestore + Auth) и структурированная обработка ошибок
 */

import { initializeApp, getApps, FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  Auth,
  User,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDocFromServer,
  Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

export interface FirebaseAppletConfig {
  projectId: string;
  appId: string;
  apiKey: string;
  authDomain: string;
  firestoreDatabaseId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
}

export const ADMIN_EMAIL = 'vladsinkevich3@gmail.com';
export const ADMIN_EMAILS = [
  'vladsinkevich3@gmail.com',
  'vladautodesk2024@gmail.com',
  'vladantigravity05122026@gmail.com',
] as const;

let appInstance: FirebaseApp | null = null;
let dbInstance: Firestore | null = null;
let authInstance: Auth | null = null;
let connectionTested = false;

export let isFirebaseConfigured = false;
export let FIREBASE_PROJECT_ID = '';
export let FIREBASE_AUTH_SETTINGS_URL = 'https://console.firebase.google.com/';
export let firebaseApp: FirebaseApp | null = null;
export let db: Firestore | null = null;
export let auth: Auth | null = null;

export function getFirebaseDb(): Firestore | null {
  return dbInstance;
}

export function getFirebaseAuth(): Auth | null {
  return authInstance;
}

export function initLicenseFirebase(config: FirebaseAppletConfig): void {
  if (!config?.projectId || config.projectId === 'remixed-project-id' || !config.apiKey) {
    return;
  }

  FIREBASE_PROJECT_ID = config.projectId;
  FIREBASE_AUTH_SETTINGS_URL = `https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/authentication/settings`;
  isFirebaseConfigured = true;

  if (typeof window !== 'undefined') {
    if (!appInstance) {
      appInstance = getApps().length > 0 ? getApps()[0] : initializeApp(config);
      dbInstance = config.firestoreDatabaseId
        ? getFirestore(appInstance, config.firestoreDatabaseId)
        : getFirestore(appInstance);
      authInstance = getAuth(appInstance);
    }

    firebaseApp = appInstance;
    db = dbInstance;
    auth = authInstance;

    if (dbInstance && !connectionTested) {
      void testConnection();
    }
  }
}

export type GoogleAuthErrorKind =
  | 'unauthorized-domain'
  | 'popup-blocked'
  | 'popup-closed'
  | 'network'
  | 'other';

export interface GoogleAuthErrorDetails {
  kind: GoogleAuthErrorKind;
  code: string;
  message: string;
  hostname: string;
}

export function getGoogleAuthErrorDetails(error: unknown): GoogleAuthErrorDetails {
  const hostname =
    typeof window !== 'undefined' && window.location?.hostname
      ? window.location.hostname
      : '';
  const code =
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof (error as { code?: unknown }).code === 'string'
      ? (error as { code: string }).code
      : '';
  const rawMessage = error instanceof Error ? error.message : String(error ?? '');
  const haystack = `${code} ${rawMessage}`.toLowerCase();

  if (haystack.includes('auth/unauthorized-domain')) {
    return {
      kind: 'unauthorized-domain',
      code: code || 'auth/unauthorized-domain',
      hostname,
      message: `Домен ${hostname || 'этого сайта'} не разрешён в Firebase Authentication (auth/unauthorized-domain).`,
    };
  }
  if (haystack.includes('auth/popup-blocked')) {
    return {
      kind: 'popup-blocked',
      code: code || 'auth/popup-blocked',
      hostname,
      message:
        'Браузер заблокировал всплывающее окно входа Google. Разрешите всплывающие окна для этого сайта и повторите попытку.',
    };
  }
  if (
    haystack.includes('auth/popup-closed-by-user') ||
    haystack.includes('auth/cancelled-popup-request')
  ) {
    return {
      kind: 'popup-closed',
      code: code || 'auth/popup-closed-by-user',
      hostname,
      message: 'Окно входа Google было закрыто до завершения авторизации.',
    };
  }
  if (haystack.includes('auth/network-request-failed')) {
    return {
      kind: 'network',
      code: code || 'auth/network-request-failed',
      hostname,
      message: 'Ошибка сети при обращении к Google/Firebase. Проверьте подключение к интернету.',
    };
  }
  return {
    kind: 'other',
    code,
    hostname,
    message: rawMessage
      ? `Не удалось войти через Google: ${rawMessage}`
      : 'Не удалось войти через Google.',
  };
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function isSignedInAdmin(user: User | null | undefined): boolean {
  const email = user?.email?.toLowerCase();
  return Boolean(
    user &&
      user.emailVerified &&
      email &&
      ADMIN_EMAILS.some((allowed) => allowed.toLowerCase() === email)
  );
}

export async function signInAdminWithGoogle(): Promise<User> {
  const currentAuth = getFirebaseAuth();
  if (!currentAuth) {
    throw new Error('Firebase Auth не инициализирован.');
  }
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const result = await signInWithPopup(currentAuth, provider);
  return result.user;
}

export async function signOutAdmin(): Promise<void> {
  const currentAuth = getFirebaseAuth();
  if (!currentAuth) return;
  await signOut(currentAuth);
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const currentUser = getFirebaseAuth()?.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid,
      email: currentUser?.email,
      emailVerified: currentUser?.emailVerified,
      isAnonymous: currentUser?.isAnonymous,
      tenantId: currentUser?.tenantId,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function isPermissionOrOfflineError(error: unknown): {
  isPermissionDenied: boolean;
  isOffline: boolean;
} {
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return {
    isPermissionDenied: msg.includes('permission') || msg.includes('insufficient'),
    isOffline: msg.includes('client is offline') || msg.includes('unavailable') || msg.includes('network'),
  };
}

export async function testConnection(): Promise<void> {
  const currentDb = getFirebaseDb();
  if (!currentDb || connectionTested || typeof window === 'undefined') return;
  connectionTested = true;
  try {
    await getDocFromServer(doc(currentDb, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration (Firestore client is offline).');
    }
  }
}

if (firebaseConfig) {
  initLicenseFirebase(firebaseConfig);
}
