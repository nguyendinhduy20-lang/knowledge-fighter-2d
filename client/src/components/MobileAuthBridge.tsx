import React, { useEffect, useState } from 'react';
import type { UserCredential } from 'firebase/auth';
import {
  auth,
  createGoogleProvider,
  createMobileHandoffCode,
  getRedirectResult,
  signInWithPopup,
  signInWithRedirect,
} from '../services/firebase';
import { useLanguage } from '../services/LanguageContext';

const REDIRECT_STATE_KEY = 'kf_bridge_redirect_state';

/**
 * Lightweight external-browser OAuth bridge rendered at `https://knowfightonline.cloud.run/?mobile_auth=1`.
 * Runs in the phone's real browser (Chrome / Samsung Internet) so Google OAuth works with 1 tap,
 * then hands off a single-use code back to the Android APK via `com.knowfight.arena2d://auth`.
 */
export const MobileAuthBridge: React.FC = () => {
  const { t } = useLanguage();
  const params = new URLSearchParams(window.location.search);
  const initialState = params.get('state') || sessionStorage.getItem(REDIRECT_STATE_KEY) || '';

  const [stateNonce] = useState(initialState);
  const [status, setStatus] = useState<'ready' | 'working' | 'done' | 'error'>('ready');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [userEmail, setUserEmail] = useState<string>('');
  const [deepLink, setDeepLink] = useState<string>('');
  const [intentUrl, setIntentUrl] = useState<string>('');

  const finalizeCredential = async (userCred: UserCredential) => {
    setStatus('working');
    setErrorMsg('');
    const handoff = await createMobileHandoffCode(userCred, stateNonce);
    if (!handoff.ok) {
      setStatus('error');
      setErrorMsg(handoff.error);
      return;
    }

    const q = `code=${encodeURIComponent(handoff.code)}&state=${encodeURIComponent(stateNonce)}`;
    const schemeUrl = `com.knowfight.arena2d://auth?${q}`;
    const androidIntent = `intent://auth?${q}#Intent;scheme=com.knowfight.arena2d;package=com.knowfight.arena2d;end`;

    sessionStorage.removeItem(REDIRECT_STATE_KEY);
    setUserEmail(userCred.user.email || userCred.user.displayName || t('Tài khoản Gmail', 'Gmail Account'));
    setDeepLink(schemeUrl);
    setIntentUrl(androidIntent);
    setStatus('done');

    // Automatically jump straight back into Đấu Trường Tri Thức APK
    window.setTimeout(() => {
      window.location.href = schemeUrl;
    }, 220);
  };

  // Complete signInWithRedirect automatically if the browser fell back to redirect mode
  useEffect(() => {
    let active = true;
    getRedirectResult(auth)
      .then((res) => {
        if (!active || !res) return;
        return finalizeCredential(res);
      })
      .catch((err) => {
        if (!active) return;
        console.error('MobileAuthBridge redirect error:', err);
        setStatus('error');
        setErrorMsg(
          t(
            'Không thể hoàn tất chuyển hướng Google. Vui lòng bấm nút đăng nhập lại.',
            'Could not complete Google redirect. Please tap Sign In again.',
          ),
        );
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSignIn = async () => {
    setStatus('working');
    setErrorMsg('');
    const provider = createGoogleProvider();
    try {
      const res = await signInWithPopup(auth, provider);
      await finalizeCredential(res);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || 'unknown';
      if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
        try {
          sessionStorage.setItem(REDIRECT_STATE_KEY, stateNonce);
          await signInWithRedirect(auth, provider);
          return;
        } catch (redirErr) {
          console.error('Redirect fallback error:', redirErr);
        }
      }
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setStatus('ready');
        setErrorMsg(
          t(
            'Bạn vừa đóng cửa sổ chọn tài khoản Google. Bấm nút bên dưới để thử lại.',
            'You closed the Google sign-in window. Tap below to try again.',
          ),
        );
        return;
      }
      setStatus('error');
      setErrorMsg(t(`Đăng nhập Google không thành công (${code}). Vui lòng thử lại.`, `Google sign-in failed (${code}). Please try again.`));
    }
  };

  return (
    <div className="min-h-dvh w-full flex items-center justify-center p-4 bg-[#0B0E18] comic-halftone text-[#FFFDF5]">
      <div className="w-full max-w-md comic-panel-lg rounded-2xl bg-[#151B2E] overflow-hidden relative">
        <div className="h-2.5 w-full bg-[#FFE600] border-b-[3px] border-[#0B0E18]" />

        <div className="p-6 flex flex-col items-center text-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-[#FFE600] border-[3.5px] border-[#0B0E18] shadow-[4px_4px_0_#0B0E18] flex items-center justify-center font-comic-title text-3xl text-[#0B0E18] -rotate-3">
            ⚡
          </div>

          <div>
            <span className="inline-block px-3 py-0.5 bg-[#00E5FF] border-2 border-[#0B0E18] comic-skew text-[11px] font-black text-[#0B0E18] uppercase">
              <span>{t('ĐỒNG BỘ TÀI KHOẢN ANDROID', 'ANDROID ACCOUNT SYNC')}</span>
            </span>
            <h1 className="font-comic-title text-2xl text-[#FFE600] comic-stroke-xs uppercase mt-2">
              {t('ĐẤU TRƯỜNG TRI THỨC', 'KNOWLEDGE ARENA')}
            </h1>
          </div>

          {status === 'ready' && (
            <>
              <p className="text-sm font-semibold text-slate-200 leading-relaxed">
                {t(
                  'Chọn tài khoản Gmail trên trình duyệt để lưu Cấp độ, Know Coin, Tướng và Sàn đấu lên đám mây cho ứng dụng Android.',
                  'Choose your Gmail account in the browser to cloud-save your Level, Know Coins, Fighters, and Arenas for the Android app.',
                )}
              </p>
              {errorMsg && (
                <div className="w-full p-2.5 rounded-xl bg-[#FF3B30]/20 border-2 border-[#FF3B30] text-xs font-bold text-red-200">
                  {errorMsg}
                </div>
              )}
              <button
                type="button"
                onClick={handleSignIn}
                data-testid="btn-mobile-google-signin"
                className="comic-skew-btn w-full py-3.5 bg-[#FFE600] hover:bg-[#FFF04D] text-[#0B0E18] font-black text-base uppercase cursor-pointer"
              >
                <span>🔐 {t('ĐĂNG NHẬP BẰNG GMAIL', 'SIGN IN WITH GMAIL')}</span>
              </button>
            </>
          )}

          {status === 'working' && (
            <div className="py-4 flex flex-col items-center gap-3">
              <div className="w-10 h-10 rounded-full border-4 border-[#00E5FF] border-t-transparent animate-spin" />
              <p className="text-sm font-bold text-[#00E5FF]">
                {t('Đang xác thực tài khoản Gmail với máy chủ...', 'Verifying your Gmail account with the server...')}
              </p>
            </div>
          )}

          {status === 'done' && (
            <>
              <div className="w-full p-3 rounded-xl bg-[#22C55E]/20 border-2 border-[#22C55E] text-sm font-bold text-[#86EFAC]">
                ✓ {t('Đã xác thực:', 'Authenticated:')} <span className="text-white">{userEmail}</span>
              </div>
              <p className="text-xs font-semibold text-slate-300">
                {t(
                  'Ứng dụng đang tự động mở lại. Nếu chưa tự chuyển về game, hãy nhấn nút bên dưới:',
                  'Returning to the app automatically. If it did not reopen, tap the button below:',
                )}
              </p>
              <a
                href={intentUrl || deepLink}
                data-testid="btn-return-to-app"
                className="comic-skew-btn w-full py-3.5 bg-[#22C55E] text-[#0B0E18] font-black text-base uppercase text-center block no-underline"
              >
                <span>✓ {t('QUAY LẠI GAME NGAY →', 'RETURN TO GAME NOW →')}</span>
              </a>
              <a
                href={deepLink}
                className="text-xs font-bold text-[#00E5FF] underline mt-1"
              >
                {t('Liên kết dự phòng mở ứng dụng', 'Fallback link to open app')}
              </a>
            </>
          )}

          {status === 'error' && (
            <>
              <div className="w-full p-3 rounded-xl bg-[#FF3B30]/25 border-2 border-[#FF3B30] text-xs font-bold text-red-200">
                ⚠ {errorMsg}
              </div>
              <button
                type="button"
                onClick={handleSignIn}
                className="comic-skew-btn w-full py-3 bg-[#FFE600] text-[#0B0E18] font-black text-sm uppercase cursor-pointer"
              >
                <span>{t('THỬ ĐĂNG NHẬP LẠI', 'TRY SIGN IN AGAIN')}</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
