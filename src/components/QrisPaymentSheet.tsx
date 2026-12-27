import {useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  ImagePlus,
  LogIn,
  QrCode,
  Send,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {auth} from '../lib/firebase';
import {
  PREMIUM_DURATION_DAYS,
  PREMIUM_PRICE_IDR,
  QRIS_IMAGE_PATH,
  QRIS_MERCHANT_NAME,
  QRIS_NMID,
  buildQrisWhatsAppUrl,
  formatRupiah,
  formatShortDate,
  getSavedPayerName,
  savePayerName,
  type PointPackage,
} from '../lib/paymentConfig';
import {submitQrisPointOrder, submitQrisPremiumOrder} from '../lib/paymentService';
import type {PaymentOrder, UserProfile} from '../types/anime';

export type QrisCheckoutItem =
  | {kind: 'premium'}
  | {kind: 'points'; pkg: PointPackage};

interface QrisPaymentSheetProps {
  open: boolean;
  item: QrisCheckoutItem | null;
  isAuthenticated: boolean;
  profile: UserProfile;
  onOpenAuth: () => void;
  onOrderCreated?: (order: PaymentOrder) => void;
  liveOrders?: PaymentOrder[];
  onClose: () => void;
}

const MAX_PROOF_DATA_URL_LENGTH = 420000;

function compressProofImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('File harus berupa gambar (JPG, PNG, atau WebP).'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Gambar tidak valid atau rusak.'));
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Perangkat tidak mendukung pemrosesan gambar.'));
          return;
        }
        const attempts: Array<{maxDim: number; quality: number}> = [
          {maxDim: 960, quality: 0.72},
          {maxDim: 800, quality: 0.6},
          {maxDim: 680, quality: 0.5},
          {maxDim: 560, quality: 0.42},
        ];
        for (const {maxDim, quality} of attempts) {
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL('image/jpeg', quality);
          if (dataUrl.length <= MAX_PROOF_DATA_URL_LENGTH) {
            resolve(dataUrl);
            return;
          }
        }
        reject(new Error('Ukuran gambar terlalu besar. Coba pilih screenshot lain yang lebih ringan.'));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export function QrisPaymentSheet({
  open,
  item,
  isAuthenticated,
  profile,
  onOpenAuth,
  onOrderCreated,
  liveOrders,
  onClose,
}: QrisPaymentSheetProps) {
  const [copiedNmid, setCopiedNmid] = useState(false);
  const [senderName, setSenderName] = useState(() => getSavedPayerName());
  const [referenceCode, setReferenceCode] = useState('');
  const [proofImage, setProofImage] = useState('');
  const [proofLoading, setProofLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [submittedOrder, setSubmittedOrder] = useState<PaymentOrder | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const itemKey = item
    ? item.kind === 'points'
      ? `points:${item.pkg.id}`
      : 'premium'
    : '';

  // Only reset form state when the modal opens or switches to a different product.
  // Never depend on unstable `item` object or `onClose` function references,
  // otherwise Firestore listener updates wipe `submittedOrder` right after submit.
  useEffect(() => {
    if (!open || !itemKey) return;
    setErrorMsg('');
    setSubmittedOrder(null);
    setReferenceCode('');
    setProofImage('');
    setProofLoading(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
    const saved = getSavedPayerName();
    if (saved) setSenderName(saved);
  }, [open, itemKey]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  // Keep the submitted receipt synced in real time with Firestore status updates.
  const activeOrder = submittedOrder
    ? liveOrders?.find((o) => o.id === submittedOrder.id) || submittedOrder
    : null;

  if (!open || !item) return null;

  const isPoints = item.kind === 'points';
  const amount = isPoints ? item.pkg.priceIdr : PREMIUM_PRICE_IDR;
  const titleLabel = isPoints
    ? `Top Up ${item.pkg.totalPoints.toLocaleString('id-ID')} Poin Gacha`
    : `Premium VIP (${PREMIUM_DURATION_DAYS} Hari)`;

  const handleCopyNmid = async () => {
    try {
      await navigator.clipboard.writeText(QRIS_NMID);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = QRIS_NMID;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopiedNmid(true);
    window.setTimeout(() => setCopiedNmid(false), 1800);
  };

  const handleProofFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    setProofLoading(true);
    try {
      const compressed = await compressProofImage(file);
      setProofImage(compressed);
    } catch (err) {
      setProofImage('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memproses bukti transfer.');
    } finally {
      setProofLoading(false);
    }
  };

  const handleClearProof = () => {
    setProofImage('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || proofLoading) return;
    const activeUid = auth.currentUser?.uid || profile.uid;
    if (!isAuthenticated || !activeUid) {
      onClose();
      onOpenAuth();
      return;
    }
    const cleanSender = senderName.trim();
    if (cleanSender.length < 2) {
      setErrorMsg('Isi nama pemilik akun pengirim minimal 2 karakter.');
      return;
    }
    if (!proofImage) {
      setErrorMsg('Wajib upload screenshot bukti transfer! Tanpa bukti transfer, pesanan tidak akan di-ACC admin.');
      return;
    }
    setErrorMsg('');
    setSubmitting(true);
    try {
      savePayerName(cleanSender);
      const created =
        item.kind === 'points'
          ? await submitQrisPointOrder({
              uid: activeUid,
              memberId: profile.memberId,
              userName: profile.name,
              packageId: item.pkg.id,
              senderName: cleanSender,
              proofImage,
              referenceCode: referenceCode.trim() || undefined,
            })
          : await submitQrisPremiumOrder({
              uid: activeUid,
              memberId: profile.memberId,
              userName: profile.name,
              senderName: cleanSender,
              proofImage,
              referenceCode: referenceCode.trim() || undefined,
            });
      setSubmittedOrder(created);
      onOrderCreated?.(created);
      setReferenceCode('');
    } catch (err) {
      setErrorMsg(
        err instanceof Error && !err.message.startsWith('{')
          ? err.message
          : 'Gagal mengirim konfirmasi pembayaran. Silakan coba lagi.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const waHref = activeOrder
    ? buildQrisWhatsAppUrl({
        orderId: activeOrder.id,
        memberId: activeOrder.memberId,
        userName: activeOrder.userName,
        senderName: activeOrder.senderName,
        referenceCode: activeOrder.referenceCode,
        orderType: activeOrder.orderType,
        points: activeOrder.points,
        amount: activeOrder.amount,
      })
    : null;

  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/88 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qris-sheet-title"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        className="liquid-glass relative max-h-[92vh] w-full max-w-sm overflow-y-auto rounded-3xl border border-emerald-400/35 bg-[#0D0E16] p-4 sm:p-5 space-y-3.5"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-emerald-400/40 bg-emerald-500/15 text-emerald-300">
              <QrCode className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h3 id="qris-sheet-title" className="font-display text-sm font-extrabold text-white truncate">
                Bayar via QRIS
              </h3>
              <p className="text-[11px] text-zinc-300 truncate">{titleLabel}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pembayaran QRIS"
            className="liquid-glass-subtle flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-zinc-300 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Nominal Strip */}
        <div className="flex items-center justify-between rounded-2xl border border-amber-300/30 bg-amber-500/10 px-3.5 py-2.5">
          <span className="text-[11px] font-semibold text-amber-100">Total Transfer</span>
          <span className="font-display text-lg font-extrabold text-amber-200 tabular-nums">
            {formatRupiah(amount)}
          </span>
        </div>

        {/* QRIS Image Frame */}
        <div className="overflow-hidden rounded-2xl border border-white/20 bg-white p-2.5">
          <img
            src={QRIS_IMAGE_PATH}
            alt={`QRIS ${QRIS_MERCHANT_NAME} NMID ${QRIS_NMID}`}
            className="mx-auto block w-full max-w-[260px] rounded-xl object-contain"
          />
          <div className="mt-2 flex items-center justify-between gap-2 rounded-xl bg-zinc-100 px-2.5 py-1.5 text-zinc-900">
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wide text-zinc-600">
                {QRIS_MERCHANT_NAME}
              </p>
              <p className="truncate font-mono text-[11px] font-extrabold text-zinc-900">
                {QRIS_NMID}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={handleCopyNmid}
                className="inline-flex h-7 items-center gap-1 rounded-lg bg-zinc-900 px-2 text-[10px] font-bold text-white"
              >
                {copiedNmid ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                {copiedNmid ? 'Disalin' : 'NMID'}
              </button>
              <a
                href={QRIS_IMAGE_PATH}
                download={`QRIS-${QRIS_MERCHANT_NAME.replace(/\s+/g, '-')}.jpeg`}
                aria-label="Simpan gambar QRIS"
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-600 text-white"
              >
                <Download className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>
        </div>

        {/* Status / Honest Note */}
        <p className="rounded-xl border border-amber-400/25 bg-amber-500/10 px-3 py-2 text-[10.5px] leading-relaxed text-amber-100/95">
          Scan QRIS di atas lalu <strong>wajib upload screenshot bukti transfer</strong>. Pesanan
          tanpa bukti transfer yang jelas tidak akan di-ACC oleh admin.
        </p>

        {/* Confirmation Form or Success Receipt */}
        {activeOrder ? (
          <div className="space-y-2.5 rounded-2xl border border-emerald-400/35 bg-emerald-500/10 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-emerald-200">
                {activeOrder.status === 'approved' ? (
                  <>
                    <CheckCircle2 className="h-4 w-4" />
                    Pesanan Aktif!
                  </>
                ) : activeOrder.status === 'rejected' ? (
                  <>
                    <XCircle className="h-4 w-4 text-rose-300" />
                    Ditolak
                  </>
                ) : (
                  <>
                    <Clock className="h-4 w-4 text-amber-300" />
                    Menunggu Konfirmasi
                  </>
                )}
              </span>
              <span className="font-mono text-[10px] text-zinc-300">
                {formatShortDate(activeOrder.createdAtMs)}
              </span>
            </div>
            <p className="text-[11px] text-zinc-200">
              Pengirim: <strong className="text-white">{activeOrder.senderName}</strong> ·{' '}
              {formatRupiah(activeOrder.amount)}
            </p>
            <p className="font-mono text-[10px] text-zinc-400">
              ID Member #{activeOrder.memberId} · {activeOrder.id}
            </p>
            {activeOrder.proofImage && (
              <div className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-black/30 p-2">
                <img
                  src={activeOrder.proofImage}
                  alt="Bukti transfer terlampir"
                  className="h-12 w-12 shrink-0 rounded-lg border border-white/15 object-cover"
                />
                <p className="text-[10.5px] leading-snug text-emerald-200">
                  Bukti transfer berhasil dilampirkan. Begitu dikonfirmasi admin, pesanan langsung
                  aktif otomatis.
                </p>
              </div>
            )}
            {waHref && activeOrder.status === 'pending' && (
              <a
                href={waHref}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-500 text-xs font-extrabold text-zinc-950 transition-colors hover:bg-emerald-400"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Kirim Bukti ke WhatsApp Admin
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              className="min-h-[36px] w-full rounded-xl border border-white/15 bg-white/[0.06] text-xs font-bold text-white"
            >
              Selesai
            </button>
          </div>
        ) : !isAuthenticated ? (
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenAuth();
            }}
            className="liquid-glass-orange flex min-h-[42px] w-full items-center justify-center gap-2 rounded-full text-xs font-bold text-white"
          >
            <LogIn className="h-4 w-4" />
            Masuk Akun untuk Konfirmasi
          </button>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-2">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-zinc-300">
                Nama Pengirim / Akun e-Wallet *
              </label>
              <input
                type="text"
                value={senderName}
                onChange={(e) => setSenderName(e.target.value)}
                maxLength={60}
                placeholder="Contoh: Budi Santoso"
                className="liquid-glass-subtle min-h-[38px] w-full rounded-xl px-3 text-xs text-white placeholder-zinc-500 focus:border-emerald-400/60 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-zinc-300">
                Catatan / 4 Digit Ref (opsional)
              </label>
              <input
                type="text"
                value={referenceCode}
                onChange={(e) => setReferenceCode(e.target.value)}
                maxLength={64}
                placeholder="Contoh: Ref 4821 / jam 19:30"
                className="liquid-glass-subtle min-h-[38px] w-full rounded-xl px-3 text-xs text-white placeholder-zinc-500 focus:border-emerald-400/60 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-zinc-300">
                Upload Bukti Transfer (Screenshot) *
              </label>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => void handleProofFileChange(e)}
                className="hidden"
              />
              {proofImage ? (
                <div className="flex items-center gap-2.5 rounded-xl border border-emerald-400/40 bg-emerald-500/10 p-2">
                  <img
                    src={proofImage}
                    alt="Preview bukti transfer"
                    className="h-14 w-14 shrink-0 rounded-lg border border-white/15 object-cover bg-white"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-bold text-emerald-200">Bukti siap dikirim</p>
                    <p className="text-[10px] text-zinc-300">Pastikan nominal & tanggal terlihat jelas.</p>
                    <div className="mt-1 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="text-[10.5px] font-bold text-sky-300 hover:text-sky-200"
                      >
                        Ganti
                      </button>
                      <button
                        type="button"
                        onClick={handleClearProof}
                        aria-label="Hapus bukti transfer"
                        className="inline-flex items-center gap-0.5 text-[10.5px] font-bold text-rose-300 hover:text-rose-200"
                      >
                        <Trash2 className="h-3 w-3" />
                        Hapus
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={proofLoading}
                  className="flex min-h-[56px] w-full flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-amber-300/45 bg-amber-500/5 px-3 py-2.5 text-center transition-colors hover:border-emerald-400/60 hover:bg-emerald-500/10 disabled:opacity-60"
                >
                  <ImagePlus className="h-4 w-4 text-amber-200" />
                  <span className="text-[11px] font-bold text-amber-100">
                    {proofLoading ? 'Memproses gambar...' : 'Pilih Screenshot Bukti Transfer'}
                  </span>
                  <span className="text-[9.5px] text-zinc-400">
                    Wajib diisi · JPG / PNG / WebP
                  </span>
                </button>
              )}
            </div>
            {errorMsg && <p className="text-[11px] font-semibold text-rose-300">{errorMsg}</p>}
            <button
              type="submit"
              disabled={submitting || proofLoading || !proofImage}
              className="flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-full bg-emerald-500 text-xs font-extrabold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              {submitting
                ? 'Mengirim...'
                : !proofImage
                  ? 'Upload Bukti Transfer Dulu'
                  : `Saya Sudah Bayar (${formatRupiah(amount)})`}
            </button>
          </form>
        )}
      </div>
    </div>,
    document.body,
  );
}
