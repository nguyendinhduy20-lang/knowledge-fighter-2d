import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut as fbSignOut,
  type User,
} from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../../firebase-applet-config.json';
import { DEFAULT_PRODUCTION_SERVER_URL, isNativeAndroid } from './nativeAndroid';

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || firebaseConfig.apiKey,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || firebaseConfig.authDomain,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || firebaseConfig.projectId,
  storageBucket: firebaseConfig.storageBucket,
  messagingSenderId: firebaseConfig.messagingSenderId,
  appId: import.meta.env.VITE_FIREBASE_APP_ID || firebaseConfig.appId,
};

const databaseId = import.meta.env.VITE_FIRESTORE_DATABASE_ID || firebaseConfig.firestoreDatabaseId;

const app = initializeApp(config);
export const auth = getAuth(app);
export const db = getFirestore(app, databaseId);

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
    providerInfo?: { providerId?: string | null; email?: string | null }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const u = auth.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: u?.uid,
      email: u?.email,
      emailVerified: u?.emailVerified,
      isAnonymous: u?.isAnonymous,
      tenantId: u?.tenantId,
      providerInfo: u?.providerData?.map((p) => ({ providerId: p.providerId, email: p.email })) || [],
    },
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function getStandaloneBrowserUrl(): string {
  if (isNativeAndroid()) return DEFAULT_PRODUCTION_SERVER_URL;
  const url = new URL(window.location.href);
  if (url.hostname === '127.0.0.1') url.hostname = 'localhost';
  return url.toString();
}

export function isEmbeddedPreview(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export async function signInWithGooglePopup(): Promise<
  { ok: true; user: User } | { ok: false; code: string; message: string; showStandaloneLink: boolean }
> {
  if (isNativeAndroid()) {
    return {
      ok: false,
      code: 'android-webview',
      message:
        'Tiến trình của bạn đã được tự động lưu ngay trên điện thoại! (Google chặn đăng nhập popup trong WebView — bạn có thể mở bản web nếu muốn đồng bộ Gmail.)',
      showStandaloneLink: true,
    };
  }

  // Normalize 127.0.0.1 -> localhost before popup sign-in
  const standaloneUrl = new URL(window.location.href);
  if (standaloneUrl.hostname === '127.0.0.1') {
    standaloneUrl.hostname = 'localhost';
    window.location.replace(standaloneUrl.toString());
    return { ok: false, code: 'redirecting', message: 'Đang chuyển sang localhost...', showStandaloneLink: false };
  }

  try {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const res = await signInWithPopup(auth, provider);
    return { ok: true, user: res.user };
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code || 'unknown';
    const popupFallbackCodes = new Set([
      'auth/popup-blocked',
      'auth/popup-closed-by-user',
      'auth/cancelled-popup-request',
      'auth/unauthorized-domain',
    ]);
    const showStandaloneLink = isEmbeddedPreview() || popupFallbackCodes.has(code);
    const message =
      code === 'auth/popup-closed-by-user'
        ? 'Cửa sổ đăng nhập đã đóng. Thử lại hoặc mở trong tab trình duyệt riêng.'
        : code === 'auth/popup-blocked'
          ? 'Trình duyệt chặn popup đăng nhập. Hãy mở trong tab mới để đăng nhập Google.'
          : code === 'auth/unauthorized-domain'
            ? 'Tên miền hiện tại đang đồng bộ xác thực (tối đa 60 giây). Hãy tải lại trang hoặc mở trong trình duyệt.'
            : `Đăng nhập không thành công (${code}).`;
    return { ok: false, code, message, showStandaloneLink };
  }
}

export async function signOutGoogle(): Promise<void> {
  await fbSignOut(auth);
}
