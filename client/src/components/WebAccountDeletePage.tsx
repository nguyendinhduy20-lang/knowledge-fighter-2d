import React, { useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  auth,
  createGoogleProvider,
  deleteRemoteAccount,
  getRedirectResult,
  signInWithPopup,
  signInWithRedirect,
  signOutGoogle,
} from '../services/firebase';
import { useLanguage } from '../services/LanguageContext';
import { LanguageToggle } from './LanguageToggle';

/**
 * Interactive Web Account Deletion page (`/?web_delete=1`), linked from `/delete-account`.
 * Allows players who uninstalled the Android app to sign in with Google, type `DELETE`,
 * and permanently erase their Firebase Auth + Cloud Firestore profile & match history.
 */
export const WebAccountDeletePage: React.FC = () => {
  const { t } = useLanguage();
  const [user, setUser] = useState<User | null>(() => auth.currentUser);
  const [confirmText, setConfirmText] = useState('');
  const [busy, setBusy] = useState(false);
  const [deletedEmail, setDeletedEmail] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
    });
    void getRedirectResult(auth).catch((err) => {
      console.error('WebAccountDeletePage redirect error:', err);
    });
    return () => unsub();
  }, []);

  const handleSignIn = async () => {
    setBusy(true);
    setError(null);
    const provider = createGoogleProvider();
    try {
      const res = await signInWithPopup(auth, provider);
      setUser(res.user);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || 'unknown';
      if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
        await signInWithRedirect(auth, provider);
        return;
      }
      if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
        setError(t(`Không thể đăng nhập Gmail (${code}). Vui lòng thử lại.`, `Could not sign in with Gmail (${code}). Please try again.`));
      }
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!user || confirmText.trim() !== 'DELETE' || busy) return;
    setBusy(true);
    setError(null);
    const emailLabel = user.email || user.displayName || user.uid;
    try {
      const res = await deleteRemoteAccount('DELETE');
      if (!res.ok) {
        setError(res.error);
        setBusy(false);
        return;
      }
      try {
        window.localStorage.removeItem('kf_guest_profile_v1');
      } catch {
        // ignore storage errors
      }
      await signOutGoogle();
      setDeletedEmail(emailLabel);
      setConfirmText('');
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Xóa tài khoản thất bại.', 'Account deletion failed.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      data-testid="web-delete-account-page"
      className="min-h-dvh w-full flex items-center justify-center p-4 bg-[#0B0E18] comic-halftone text-[#FFFDF5]"
    >
      <div className="w-full max-w-lg comic-panel-lg rounded-2xl bg-[#151B2E] overflow-hidden">
        <div className="h-2.5 w-full bg-[#FF3B30] border-b-[3px] border-[#0B0E18]" />

        <div className="p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <span className="inline-block px-2.5 py-0.5 bg-[#FF3B30] border-2 border-[#0B0E18] text-[10px] font-black text-white uppercase">
                {t('XÓA TÀI KHOẢN TRÊN WEB', 'WEB ACCOUNT DELETION')}
              </span>
              <h1 className="font-comic-title text-xl sm:text-2xl text-[#FFE600] uppercase mt-1">
                {t('ĐẤU TRƯỜNG TRI THỨC', 'KNOWLEDGE ARENA')}
              </h1>
            </div>
            <LanguageToggle compact testId="web-delete-lang-toggle" />
          </div>

          {deletedEmail ? (
            <div data-testid="web-delete-success" className="space-y-4">
              <div className="p-4 rounded-xl bg-[#22C55E]/20 border-2 border-[#22C55E] text-sm font-bold text-[#86EFAC]">
                ✓{' '}
                {t(
                  `Tài khoản (${deletedEmail}) cùng toàn bộ dữ liệu trên Cloud Firestore & Firebase Auth đã được xóa vĩnh viễn.`,
                  `Account (${deletedEmail}) and all Cloud Firestore & Firebase Auth data have been permanently deleted.`,
                )}
              </div>
              <a
                href="/"
                className="comic-skew-btn w-full py-3 bg-[#FFE600] text-[#0B0E18] font-black text-sm uppercase text-center block no-underline"
              >
                <span>← {t('QUAY VỀ TRANG CHỦ', 'RETURN TO HOME')}</span>
              </a>
            </div>
          ) : !user ? (
            <div className="space-y-4">
              <p className="text-sm font-semibold text-slate-200 leading-relaxed">
                {t(
                  'Đăng nhập bằng đúng tài khoản Gmail đã dùng trong trò chơi để xác minh danh tính và xóa vĩnh viễn tài khoản cùng toàn bộ dữ liệu (Cấp độ, EXP, Know Coin, Tướng, Sàn đấu, Nhiệm vụ, Danh hiệu, Lịch sử đấu).',
                  'Sign in with the Gmail account linked to the game to verify ownership and permanently delete your account and all data (Level, EXP, Know Coins, Fighters, Arenas, Missions, Titles, and Match History).',
                )}
              </p>
              {error && (
                <div className="p-3 rounded-xl bg-[#FF3B30]/20 border-2 border-[#FF3B30] text-xs font-bold text-red-200">
                  ⚠ {error}
                </div>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSignIn()}
                data-testid="btn-web-delete-signin"
                className="comic-skew-btn w-full py-3.5 bg-[#FFE600] text-[#0B0E18] font-black text-sm uppercase cursor-pointer disabled:opacity-50"
              >
                <span>🔐 {busy ? t('ĐANG KẾT NỐI...', 'SIGNING IN...') : t('ĐĂNG NHẬP GMAIL ĐỂ XÁC MINH', 'SIGN IN WITH GMAIL TO VERIFY')}</span>
              </button>
              <div className="flex items-center justify-between text-xs pt-1">
                <a href="/delete-account" className="text-[#00E5FF] font-bold underline">
                  ← {t('Xem hướng dẫn chi tiết', 'View deletion policy')}
                </a>
                <a href="/privacy" className="text-slate-300 font-bold underline">
                  {t('Chính sách bảo mật', 'Privacy Policy')}
                </a>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="p-3 rounded-xl bg-[#0B0E18] border-2 border-[#00E5FF] text-xs font-bold flex items-center justify-between gap-2">
                <span className="truncate">
                  {t('Đang đăng nhập:', 'Signed in as:')}{' '}
                  <strong className="text-[#FFE600]">{user.email || user.displayName}</strong>
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void signOutGoogle()}
                  className="px-2 py-1 rounded bg-[#1E2742] text-slate-200 text-[10px] font-black uppercase cursor-pointer shrink-0"
                >
                  {t('Đổi tài khoản', 'Switch')}
                </button>
              </div>

              <div className="p-3 rounded-xl bg-[#FF3B30]/15 border-2 border-[#FF3B30] text-xs sm:text-sm font-bold text-red-100 leading-relaxed">
                ⚠{' '}
                {t(
                  'Hành động này sẽ xóa vĩnh viễn tài khoản và toàn bộ dữ liệu ngay lập tức. Không thể khôi phục sau khi xóa!',
                  'This action permanently deletes your account and all game data immediately. This cannot be undone!',
                )}
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-black uppercase text-[#FFE600]">
                  {t('Nhập chính xác chữ DELETE để xác nhận:', 'Type DELETE below to confirm:')}
                </label>
                <input
                  type="text"
                  value={confirmText}
                  onChange={(e) => setConfirmText(e.target.value)}
                  placeholder="DELETE"
                  autoComplete="off"
                  spellCheck={false}
                  data-testid="input-web-delete-confirm"
                  className="w-full px-3 py-2.5 rounded-xl bg-[#0B0E18] border-[3px] border-[#FF3B30] text-white font-comic-num text-base font-black tracking-widest uppercase outline-none focus:border-[#FFE600]"
                />
              </div>

              {error && (
                <div className="p-3 rounded-xl bg-[#FF3B30]/20 border-2 border-[#FF3B30] text-xs font-bold text-red-200">
                  ⚠ {error}
                </div>
              )}

              <div className="flex items-center gap-2.5">
                <a
                  href="/delete-account"
                  className="comic-btn-sm px-4 py-2.5 rounded-lg bg-[#FFFDF5] text-[#0B0E18] font-black text-xs uppercase no-underline"
                >
                  {t('HỦY BỎ', 'CANCEL')}
                </a>
                <button
                  type="button"
                  disabled={confirmText.trim() !== 'DELETE' || busy}
                  onClick={() => void handleDelete()}
                  data-testid="btn-web-delete-confirm"
                  className="flex-1 comic-btn-sm px-4 py-2.5 rounded-lg bg-[#FF3B30] text-white font-black text-xs uppercase cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {busy
                    ? t('ĐANG XÓA TÀI KHOẢN...', 'DELETING ACCOUNT...')
                    : t('XÁC NHẬN XÓA VĨNH VIỄN', 'PERMANENTLY DELETE ACCOUNT')}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
