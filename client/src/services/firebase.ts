import { initializeApp } from 'firebase/app';
import {
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  signInWithCredential,
  signInWithCustomToken,
  signInWithPopup,
  signInWithRedirect,
  signOut as fbSignOut,
  type User,
  type UserCredential,
} from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../../firebase-applet-config.json';
import {
  DEFAULT_PRODUCTION_SERVER_URL,
  getApiBaseUrl,
  isNativeAndroid,
  openNativeExternalAuth,
} from './nativeAndroid';
import { isIOSDevice, isIOSInAppBrowser, isIOSStandalonePWA } from './iosSafari';

const MOBILE_AUTH_STATE_KEY = 'kf_mobile_auth_state_v1';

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

export function createGoogleProvider(): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  provider.addScope('openid');
  provider.addScope('email');
  provider.addScope('profile');
  provider.setCustomParameters({ prompt: 'select_account' });
  return provider;
}

/**
 * Inside the native Android APK, opens the system browser (Chrome) at our authorized
 * KnowFightOnline mobile-auth bridge page so Google OAuth never hits WebView blocks,
 * then returns directly to the app via `com.knowfight.arena2d://auth?code=...`.
 */
export function startAndroidGoogleSignIn(): {
  ok: false;
  code: string;
  message: string;
  showStandaloneLink: boolean;
} {
  const state = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  try {
    window.localStorage.setItem(MOBILE_AUTH_STATE_KEY, state);
  } catch {
    // ignore storage errors
  }

  const baseUrl = (getApiBaseUrl() || DEFAULT_PRODUCTION_SERVER_URL).replace(/\/+$/, '');
  const authUrl = `${baseUrl}/?mobile_auth=1&state=${encodeURIComponent(state)}`;
  const launched = openNativeExternalAuth(authUrl);

  if (!launched) {
    return {
      ok: false,
      code: 'android-browser-failed',
      message: 'Không thể mở trình duyệt trên điện thoại để đăng nhập Gmail. Vui lòng thử lại.',
      showStandaloneLink: true,
    };
  }

  return {
    ok: false,
    code: 'android-browser-launched',
    message:
      'Đang mở trình duyệt để chọn tài khoản Gmail... Sau khi xác nhận, trò chơi sẽ tự động quay lại và đồng bộ tài khoản!',
    showStandaloneLink: false,
  };
}

/**
 * Called inside the native Android APK when `com.knowfight.arena2d://auth?code=...` returns.
 * Redeems the single-use code with the backend and signs into Firebase Auth natively inside
 * WebView via `signInWithCredential` (direct Identity Toolkit REST call — zero WebView OAuth!).
 */
export async function completeAndroidGoogleSignIn(
  code: string,
  state?: string,
): Promise<{ ok: true; user: User } | { ok: false; message: string }> {
  try {
    let expectedState = '';
    try {
      expectedState = window.localStorage.getItem(MOBILE_AUTH_STATE_KEY) || '';
      window.localStorage.removeItem(MOBILE_AUTH_STATE_KEY);
    } catch {
      // ignore
    }

    const baseUrl = (getApiBaseUrl() || DEFAULT_PRODUCTION_SERVER_URL).replace(/\/+$/, '');
    const res = await fetch(`${baseUrl}/api/auth/mobile-redeem`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: code.trim(),
        state: state || expectedState || '',
      }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      idToken?: string;
      accessToken?: string;
      customToken?: string;
      error?: string;
    };

    if (!res.ok || !data.ok) {
      return {
        ok: false,
        message: data.error || 'Không thể hoàn tất đăng nhập Gmail. Vui lòng thử lại.',
      };
    }

    let userCred: UserCredential;
    if (data.idToken || data.accessToken) {
      const oauthCred = GoogleAuthProvider.credential(data.idToken || null, data.accessToken || null);
      userCred = await signInWithCredential(auth, oauthCred);
    } else if (data.customToken) {
      userCred = await signInWithCustomToken(auth, data.customToken);
    } else {
      return { ok: false, message: 'Thiếu thông tin phiên xác thực Google.' };
    }

    return { ok: true, user: userCred.user };
  } catch (err) {
    console.error('completeAndroidGoogleSignIn error:', err);
    return {
      ok: false,
      message: 'Đăng nhập Gmail thất bại do lỗi mạng hoặc phiên hết hạn. Vui lòng thử lại.',
    };
  }
}

/**
 * Used on the external Chrome mobile-auth bridge page (`?mobile_auth=1`) to trade a real
 * Firebase Google Sign-In UserCredential for a short-lived one-time deep-link code.
 */
export async function createMobileHandoffCode(
  userCred: UserCredential,
  state: string,
): Promise<{ ok: true; code: string } | { ok: false; error: string }> {
  const oauthCred = GoogleAuthProvider.credentialFromResult(userCred);
  const firebaseIdToken = await userCred.user.getIdToken();
  const res = await fetch('/api/auth/mobile-handoff', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${firebaseIdToken}`,
    },
    body: JSON.stringify({
      idToken: oauthCred?.idToken || '',
      accessToken: oauthCred?.accessToken || '',
      state,
    }),
  });
  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; code?: string; error?: string };
  if (!res.ok || !data.ok || !data.code) {
    return { ok: false, error: data.error || 'Không thể tạo mã chuyển về ứng dụng Android.' };
  }
  return { ok: true, code: data.code };
}

export { getRedirectResult, signInWithPopup, signInWithRedirect };

export async function signInWithGooglePopup(): Promise<
  { ok: true; user: User } | { ok: false; code: string; message: string; showStandaloneLink: boolean }
> {
  if (isNativeAndroid()) {
    return startAndroidGoogleSignIn();
  }

  // Normalize 127.0.0.1 -> localhost before popup sign-in
  const standaloneUrl = new URL(window.location.href);
  if (standaloneUrl.hostname === '127.0.0.1') {
    standaloneUrl.hostname = 'localhost';
    window.location.replace(standaloneUrl.toString());
    return { ok: false, code: 'redirecting', message: 'Đang chuyển sang localhost...', showStandaloneLink: false };
  }

  // Inside iOS in-app browsers (Zalo, Messenger, Facebook, Instagram, TikTok), Google OAuth blocks WebView popups
  if (isIOSInAppBrowser()) {
    return {
      ok: false,
      code: 'ios-in-app-browser',
      message:
        'Bạn đang mở link trong trình duyệt tích hợp (Zalo/Messenger/Facebook). Hãy bấm biểu tượng Safari (góc dưới/trên) để mở bằng trình duyệt Safari trên iOS và đăng nhập Gmail!',
      showStandaloneLink: true,
    };
  }

  try {
    const provider = createGoogleProvider();
    const res = await signInWithPopup(auth, provider);
    return { ok: true, user: res.user };
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code || 'unknown';
    const popupFallbackCodes = new Set([
      'auth/popup-blocked',
      'auth/popup-closed-by-user',
      'auth/cancelled-popup-request',
      'auth/operation-not-supported-in-this-environment',
    ]);
    if (popupFallbackCodes.has(code) && isEmbeddedPreview()) {
      return {
        ok: false,
        code,
        message: 'Trình duyệt xem trước đang chặn cửa sổ đăng nhập Google. Mở ứng dụng ở tab mới để đăng nhập Gmail.',
        showStandaloneLink: true,
      };
    }
    if (isIOSDevice() && (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment')) {
      return {
        ok: false,
        code,
        message: isIOSStandalonePWA()
          ? 'Chế độ Màn hình chính iOS đang chặn cửa sổ Google. Hãy mở bằng trình duyệt Safari để đăng nhập Gmail, hoặc tiếp tục ở Chế độ Khách.'
          : 'Safari iOS đang chặn cửa sổ bật lên. Hãy bấm "Cho phép" (Allow) khi Safari hỏi, hoặc tắt "Chặn cửa sổ bật lên" trong Cài đặt → Safari.',
        showStandaloneLink: isIOSStandalonePWA(),
      };
    }
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      return { ok: false, code, message: 'Bạn đã đóng cửa sổ đăng nhập Google.', showStandaloneLink: false };
    }
    return {
      ok: false,
      code,
      message: `Không thể đăng nhập Gmail (${code}). Vui lòng thử lại hoặc mở ở tab mới.`,
      showStandaloneLink: true,
    };
  }
}

export async function signOutGoogle(): Promise<void> {
  await fbSignOut(auth);
}

/**
 * Permanently deletes the signed-in user's Firestore profile, match history, and Firebase Auth account
 * via the server-authoritative `/api/player/delete-account` endpoint after explicit `DELETE` confirmation.
 */
export async function deleteRemoteAccount(
  confirmation: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const fbUser = auth.currentUser;
  if (!fbUser) {
    return { ok: false, error: 'Chưa đăng nhập tài khoản Google.' };
  }
  if (confirmation.trim() !== 'DELETE') {
    return { ok: false, error: 'Vui lòng nhập chính xác DELETE để xác nhận xóa tài khoản.' };
  }
  const baseUrl = (getApiBaseUrl() || '').replace(/\/+$/, '');
  const endpoint = `${baseUrl}/api/player/delete-account`;
  try {
    const token = await fbUser.getIdToken(true);
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ confirmation: 'DELETE' }),
    });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.error || `HTTP ${res.status}` };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Không thể xóa tài khoản lúc này.',
    };
  }
}
