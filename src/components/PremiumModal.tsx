import {useCallback, useEffect, useState} from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Crown,
  ExternalLink,
  LogIn,
  QrCode,
  X,
  XCircle,
} from 'lucide-react';
import {
  PREMIUM_DURATION_DAYS,
  PREMIUM_PRICE_IDR,
  QRIS_MERCHANT_NAME,
  QRIS_NMID,
  buildQrisWhatsAppUrl,
  formatRupiah,
  formatShortDate,
} from '../lib/paymentConfig';
import {subscribeMyPaymentOrders} from '../lib/paymentService';
import type {PaymentOrder, UserProfile} from '../types/anime';
import {QrisPaymentSheet, type QrisCheckoutItem} from './QrisPaymentSheet';
import {VerifiedBadge} from './VerifiedBadge';

const PREMIUM_CHECKOUT_ITEM: QrisCheckoutItem = {kind: 'premium'};

interface PremiumModalProps {
  open: boolean;
  isAuthenticated: boolean;
  profile: UserProfile;
  onOpenAuth: () => void;
  onClose: () => void;
}

const BENEFITS = [
  'Klip episode anime asli & link MP4/WebM kustom jadi banner profil',
  'Nama warna Galaxy animasi & lencana Centang Biru di profil dan komentar',
  'Label VIP di header banner profil & 2x kecepatan naik level',
  `Masa aktif ${PREMIUM_DURATION_DAYS} hari per transaksi QRIS (bisa diperpanjang)`,
];

export function PremiumModal({
  open,
  isAuthenticated,
  profile,
  onOpenAuth,
  onClose,
}: PremiumModalProps) {
  const [myOrders, setMyOrders] = useState<PaymentOrder[]>([]);
  const [showQrisSheet, setShowQrisSheet] = useState(false);
  const handleCloseQris = useCallback(() => setShowQrisSheet(false), []);

  useEffect(() => {
    if (!open) {
      setShowQrisSheet(false);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !showQrisSheet) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, showQrisSheet, onClose]);

  useEffect(() => {
    if (!open || !isAuthenticated || !profile.uid) {
      setMyOrders([]);
      return;
    }
    return subscribeMyPaymentOrders(
      profile.uid,
      (list) => setMyOrders(list.filter((o) => o.orderType !== 'points')),
      () => {},
    );
  }, [open, isAuthenticated, profile.uid]);

  if (!open) return null;

  const latestOrder = myOrders[0] || null;
  const waHref = latestOrder
    ? buildQrisWhatsAppUrl({
        orderId: latestOrder.id,
        memberId: latestOrder.memberId,
        userName: latestOrder.userName,
        senderName: latestOrder.senderName,
        referenceCode: latestOrder.referenceCode,
      })
    : null;

  return (
    <>
      {!showQrisSheet && (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/82 p-3 sm:p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="premium-modal-title"
        onClick={onClose}
      >
        <div
          className="liquid-glass relative max-h-[90vh] w-full max-w-md space-y-4 overflow-y-auto rounded-3xl border border-amber-300/35 bg-[#0D0D14]/95 p-5 sm:p-6 shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-amber-300/40 bg-gradient-to-br from-amber-400/25 to-orange-500/20 text-amber-200">
                <Crown className="h-6 w-6" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h2 id="premium-modal-title" className="font-display text-lg font-extrabold text-white truncate">
                    KuraStream Premium
                  </h2>
                  <VerifiedBadge size="sm" />
                </div>
                <p className="text-xs text-zinc-300">
                  {profile.isPremium
                    ? profile.premiumUntil
                      ? `Aktif sampai ${formatShortDate(profile.premiumUntil)}`
                      : 'Status Premium kamu sudah aktif'
                    : `Pembayaran tunggal via QRIS · ${QRIS_MERCHANT_NAME}`}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup"
              className="liquid-glass-subtle flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-zinc-300 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Price + QRIS CTA */}
          <div className="space-y-3 rounded-2xl border border-emerald-400/30 bg-gradient-to-br from-emerald-500/12 via-teal-600/8 to-amber-500/10 p-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <span className="font-display text-2xl font-extrabold text-amber-200">
                  {formatRupiah(PREMIUM_PRICE_IDR)}
                </span>
                <span className="ml-1 text-xs font-semibold text-zinc-300">
                  / {PREMIUM_DURATION_DAYS} hari
                </span>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300/40 bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-extrabold text-emerald-100">
                <QrCode className="h-3 w-3" />
                QRIS
              </span>
            </div>

            <p className="font-mono text-[10px] text-zinc-300">
              Merchant: {QRIS_MERCHANT_NAME} · NMID {QRIS_NMID}
            </p>

            {isAuthenticated ? (
              <button
                type="button"
                onClick={() => setShowQrisSheet(true)}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-emerald-500 text-xs font-extrabold text-zinc-950 transition-colors hover:bg-emerald-400 active:scale-[0.98]"
              >
                <QrCode className="h-4 w-4" />
                {profile.isPremium
                  ? `Perpanjang +${PREMIUM_DURATION_DAYS} Hari via QRIS`
                  : `Bayar ${formatRupiah(PREMIUM_PRICE_IDR)} via QRIS`}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAuth();
                }}
                className="liquid-glass-orange flex min-h-[42px] w-full items-center justify-center gap-2 rounded-full text-xs font-bold text-white"
              >
                <LogIn className="h-4 w-4" />
                Masuk / Daftar Akun
              </button>
            )}
          </div>

          {/* Benefits */}
          <ul className="space-y-1.5">
            {BENEFITS.map((item) => (
              <li key={item} className="flex items-start gap-2 text-xs text-zinc-200">
                <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-amber-400/20 text-amber-300">
                  <Check className="h-2.5 w-2.5" />
                </span>
                <span>{item}</span>
              </li>
            ))}
          </ul>

          {/* Latest Order Status */}
          {isAuthenticated && latestOrder && (
            <div className="space-y-2 rounded-2xl border border-white/15 bg-black/35 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-zinc-300">Status Pesanan Terakhir</span>
                {latestOrder.status === 'pending' && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-300/40 bg-amber-400/15 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                    <Clock className="h-3 w-3" />
                    Menunggu Konfirmasi
                  </span>
                )}
                {latestOrder.status === 'approved' && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-200">
                    <CheckCircle2 className="h-3 w-3" />
                    Aktif
                  </span>
                )}
                {latestOrder.status === 'rejected' && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-rose-400/40 bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-200">
                    <XCircle className="h-3 w-3" />
                    Ditolak
                  </span>
                )}
              </div>

              <p className="text-[11px] text-zinc-300">
                Pengirim: <strong className="text-white">{latestOrder.senderName}</strong>
                {latestOrder.referenceCode ? ` · ${latestOrder.referenceCode}` : ''}
              </p>
              <p className="font-mono text-[10px] text-zinc-400">
                ID Member #{latestOrder.memberId} · {latestOrder.id}
              </p>
              {latestOrder.status === 'approved' && latestOrder.approvedUntil && (
                <p className="text-[11px] font-semibold text-emerald-300">
                  Aktif sampai {formatShortDate(latestOrder.approvedUntil)}
                </p>
              )}

              {latestOrder.status === 'pending' && waHref && (
                <a
                  href={waHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/20 text-xs font-bold text-emerald-200 transition-colors hover:bg-emerald-500/30"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Kirim Bukti ke WhatsApp Admin
                </a>
              )}
            </div>
          )}
        </div>
      </div>
      )}

      <QrisPaymentSheet
        open={showQrisSheet}
        item={PREMIUM_CHECKOUT_ITEM}
        isAuthenticated={isAuthenticated}
        profile={profile}
        liveOrders={myOrders}
        onOpenAuth={onOpenAuth}
        onClose={handleCloseQris}
      />
    </>
  );
}
