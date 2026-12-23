import {useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {
  AtSign,
  ExternalLink,
  Hash,
  KeyRound,
  LogIn,
  ShieldCheck,
  UserPlus,
  X,
} from 'lucide-react';
import {
  AuthErrorWithHelp,
  isNativeCapacitorRuntime,
  isNativeGoogleSignInAvailable,
  loginWithGoogle,
  loginWithGoogleIdToken,
  loginWithUsername,
  registerWithUsername,
  startGoogleOneTap,
} from '../lib/authService';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess?: (result: {memberId: string; isNew: boolean}) => void;
}

export function AuthModal({open, onClose, onSuccess}: AuthModalProps) {
  const [method, setMethod] = useState<'google' | 'username'>('google');
  const [usernameMode, setUsernameMode] = useState<'register' | 'login'>('register');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [consoleUrl, setConsoleUrl] = useState<string | null>(null);
  const [consoleLabel, setConsoleLabel] = useState<string | null>(null);
  const isNativeApk = isNativeGoogleSignInAvailable() || isNativeCapacitorRuntime();

  const onCloseRef = useRef(onClose);
  const onSuccessRef = useRef(onSuccess);
  onCloseRef.current = onClose;
  onSuccessRef.current = onSuccess;

  useEffect(() => {
    if (!open || method !== 'google' || isNativeApk) return;
    return startGoogleOneTap(async (idToken) => {
      setError(null);
      setConsoleUrl(null);
      setConsoleLabel(null);
      setLoading(true);
      try {
        const res = await loginWithGoogleIdToken(idToken);
        onSuccessRef.current?.(res);
        onCloseRef.current();
      } catch (err) {
        if (err instanceof AuthErrorWithHelp) {
          setError(err.message);
          setConsoleUrl(err.consoleUrl || null);
          setConsoleLabel(err.consoleLabel || null);
        } else {
          setError(err instanceof Error ? err.message : 'Gagal masuk dengan Google.');
        }
      } finally {
        setLoading(false);
      }
    });
  }, [open, method, isNativeApk]);

  if (!open) return null;

  const handleGoogleLogin = async () => {
    setError(null);
    setConsoleUrl(null);
    setConsoleLabel(null);
    setLoading(true);
    try {
      const res = await loginWithGoogle();
      onSuccess?.(res);
      onClose();
    } catch (err) {
      if (err instanceof AuthErrorWithHelp) {
        setError(err.message);
        setConsoleUrl(err.consoleUrl || null);
        setConsoleLabel(err.consoleLabel || null);
      } else {
        setError(err instanceof Error ? err.message : 'Gagal masuk dengan Google.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleUsernameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setConsoleUrl(null);
    setConsoleLabel(null);
    setLoading(true);
    try {
      const res =
        usernameMode === 'register'
          ? await registerWithUsername(username, password)
          : await loginWithUsername(username, password);
      setPassword('');
      onSuccess?.(res);
      onClose();
    } catch (err) {
      if (err instanceof AuthErrorWithHelp) {
        setError(err.message);
        setConsoleUrl(err.consoleUrl || null);
        setConsoleLabel(err.consoleLabel || null);
      } else {
        setError(err instanceof Error ? err.message : 'Gagal autentikasi username.');
      }
    } finally {
      setLoading(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center bg-black/82 p-0 sm:p-4">
      <div className="liquid-glass w-full max-w-md rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 space-y-5">
        <div className="mx-auto h-1.5 w-10 rounded-full bg-white/25 sm:hidden" />

        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-white">
              Masuk / Buat Akun KuraStream
            </h2>
            <p className="mt-0.5 text-xs text-zinc-300">
              Setiap akun baru otomatis mendapat ID berurutan mulai dari{' '}
              <span className="font-mono font-bold text-orange-300">#1</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="liquid-glass-subtle flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-zinc-300 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Method Tabs: Google vs Username */}
        <div className="grid grid-cols-2 gap-2 rounded-2xl bg-black/40 p-1.5 border border-white/10">
          <button
            type="button"
            onClick={() => {
              setMethod('google');
              setError(null);
              setConsoleUrl(null);
              setConsoleLabel(null);
            }}
            className={`min-h-[40px] rounded-xl text-xs font-bold transition-colors ${
              method === 'google'
                ? 'liquid-glass-orange text-white'
                : 'text-zinc-300 hover:text-white'
            }`}
          >
            Akun Google
          </button>
          <button
            type="button"
            onClick={() => {
              setMethod('username');
              setError(null);
              setConsoleUrl(null);
              setConsoleLabel(null);
            }}
            className={`min-h-[40px] rounded-xl text-xs font-bold transition-colors ${
              method === 'username'
                ? 'liquid-glass-orange text-white'
                : 'text-zinc-300 hover:text-white'
            }`}
          >
            Username
          </button>
        </div>

        {error && (
          <div className="rounded-2xl border border-rose-400/40 bg-rose-500/15 p-3.5 text-xs text-rose-100 space-y-2">
            <p className="leading-relaxed">{error}</p>
            {consoleUrl && (
              <a
                href={consoleUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-3 py-1.5 font-semibold text-white hover:bg-white/25"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                {consoleLabel || 'Buka Pengaturan Auth Firebase Console'}
              </a>
            )}
          </div>
        )}

        {method === 'google' ? (
          <div className="space-y-4">
            <div className="liquid-glass-subtle rounded-2xl p-4 space-y-2 text-xs text-zinc-300">
              <div className="flex items-center gap-2 font-semibold text-white">
                <ShieldCheck className="h-4 w-4 text-orange-400" />
                <span>Sinkronisasi Cloud &amp; Rank Warrior–Immortal</span>
              </div>
              <p className="leading-relaxed">
                {isNativeApk
                  ? 'Pilih langsung akun Google yang tersimpan di perangkatmu tanpa membuka browser.'
                  : 'Masuk instan dengan akun Google. Koleksi, riwayat episode, level tontonan, dan komentar langsung tersimpan ke akunmu.'}
              </p>
            </div>

            <button
              type="button"
              disabled={loading}
              onClick={handleGoogleLogin}
              className="flex min-h-[48px] w-full items-center justify-center gap-2.5 rounded-2xl bg-white px-5 text-sm font-bold text-zinc-950 shadow-lg transition-transform hover:bg-zinc-100 active:scale-[0.98] disabled:opacity-60"
            >
              <svg className="h-4.5 w-4.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                />
              </svg>
              {loading ? 'Menghubungkan Google...' : 'Lanjutkan dengan Google'}
            </button>
          </div>
        ) : (
          <form onSubmit={handleUsernameSubmit} className="space-y-3.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <button
                type="button"
                onClick={() => {
                  setUsernameMode('register');
                  setError(null);
                }}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2 font-semibold border transition-colors ${
                  usernameMode === 'register'
                    ? 'border-orange-400/50 bg-orange-500/15 text-orange-200'
                    : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:text-white'
                }`}
              >
                <UserPlus className="h-3.5 w-3.5" />
                Buat Akun Baru
              </button>
              <button
                type="button"
                onClick={() => {
                  setUsernameMode('login');
                  setError(null);
                }}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2 font-semibold border transition-colors ${
                  usernameMode === 'login'
                    ? 'border-orange-400/50 bg-orange-500/15 text-orange-200'
                    : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:text-white'
                }`}
              >
                <LogIn className="h-3.5 w-3.5" />
                Masuk Akun
              </button>
            </div>

            <div className="space-y-2.5">
              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-zinc-300">Username</span>
                <div className="liquid-glass-subtle flex items-center gap-2 rounded-2xl px-3.5">
                  <AtSign className="h-4 w-4 text-orange-400 shrink-0" />
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="contoh: gojo_satoru"
                    autoComplete="username"
                    required
                    className="min-h-[44px] w-full bg-transparent text-sm text-white placeholder-zinc-500 focus:outline-none"
                  />
                </div>
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-zinc-300">Kata Sandi</span>
                <div className="liquid-glass-subtle flex items-center gap-2 rounded-2xl px-3.5">
                  <KeyRound className="h-4 w-4 text-orange-400 shrink-0" />
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimal 6 karakter"
                    autoComplete={
                      usernameMode === 'register' ? 'new-password' : 'current-password'
                    }
                    required
                    className="min-h-[44px] w-full bg-transparent text-sm text-white placeholder-zinc-500 focus:outline-none"
                  />
                </div>
              </label>
            </div>

            <div className="flex items-center gap-2 rounded-xl bg-white/[0.04] px-3 py-2 text-[11px] text-zinc-300">
              <Hash className="h-3.5 w-3.5 text-orange-400 shrink-0" />
              <span>
                {usernameMode === 'register'
                  ? 'Username baru otomatis menerima nomor ID berurutan dari 1 (#1, #2, #3...).'
                  : 'Masuk menggunakan username yang sudah pernah dibuat.'}
              </span>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="liquid-glass-orange flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl px-5 text-sm font-bold text-white transition-transform active:scale-[0.98] disabled:opacity-60"
            >
              {loading
                ? 'Memproses...'
                : usernameMode === 'register'
                  ? 'Daftar & Dapatkan ID'
                  : 'Masuk dengan Username'}
            </button>
          </form>
        )}

        <button
          type="button"
          onClick={onClose}
          className="w-full py-1.5 text-center text-xs font-medium text-zinc-400 transition-colors hover:text-zinc-200"
        >
          Nanti saja, lanjut sebagai Tamu
        </button>
      </div>
    </div>,
    document.body,
  );
}
