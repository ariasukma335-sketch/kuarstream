import {useEffect, useState} from 'react';
import {createPortal} from 'react-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Coins,
  Crown,
  ShieldCheck,
  Trash2,
  X,
  XCircle,
  ZoomIn,
} from 'lucide-react';
import {formatRupiah, formatShortDate} from '../lib/paymentConfig';
import {
  approvePaymentOrder,
  deletePaymentOrder,
  rejectPaymentOrder,
  subscribeAdminPaymentOrders,
} from '../lib/paymentService';
import type {PaymentOrder} from '../types/anime';

export function AdminPaymentPanel() {
  const [orders, setOrders] = useState<PaymentOrder[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toast, setToast] = useState('');
  const [previewProof, setPreviewProof] = useState<{src: string; title: string} | null>(null);

  useEffect(() => {
    const unsub = subscribeAdminPaymentOrders(setOrders, () => {});
    return unsub;
  }, []);

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  };

  const handleApprove = async (order: PaymentOrder) => {
    if (!order.proofImage) {
      flash('Tidak ada bukti transfer — pesanan tidak dapat di-ACC.');
      return;
    }
    setBusyId(order.id);
    try {
      const result = await approvePaymentOrder(order);
      if (order.orderType === 'points') {
        flash(
          `+${(order.points || 0).toLocaleString('id-ID')} Poin dikirim ke #${order.memberId}!`,
        );
      } else if (result.approvedUntil) {
        flash(
          `Aktif 7 hari untuk #${order.memberId} (s.d. ${formatShortDate(result.approvedUntil)})`,
        );
      }
    } catch (err) {
      const raw = err instanceof Error ? err.message : '';
      if (raw.toLowerCase().includes('bukti transfer')) {
        flash(raw);
      } else if (raw.toLowerCase().includes('permission')) {
        flash('Gagal menyetujui: izin ditolak (pastikan bukti transfer ada).');
      } else {
        flash('Gagal menyetujui pesanan. Cek koneksi & coba lagi.');
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (order: PaymentOrder) => {
    setBusyId(order.id);
    try {
      await rejectPaymentOrder(order);
      flash(`Pesanan #${order.memberId} ditolak.`);
    } catch {
      flash('Gagal menolak pesanan.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (order: PaymentOrder) => {
    setBusyId(order.id);
    try {
      await deletePaymentOrder(order.id);
      flash(`Pesanan ${order.id} dihapus.`);
    } catch {
      flash('Gagal menghapus pesanan.');
    } finally {
      setBusyId(null);
    }
  };

  const pendingCount = orders.filter((o) => o.status === 'pending').length;

  return (
    <div className="liquid-glass space-y-3 rounded-3xl border border-emerald-400/35 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-emerald-400/35 bg-emerald-500/20 text-emerald-300">
            <ShieldCheck className="h-4.5 w-4.5" />
          </div>
          <div>
            <h3 className="font-display text-sm font-bold text-white">
              Panel Admin — Verifikasi QRIS
            </h3>
            <p className="text-[11px] text-zinc-400">
              {pendingCount > 0
                ? `${pendingCount} pesanan Poin / Premium menunggu verifikasi`
                : 'Belum ada pesanan baru menunggu verifikasi'}
            </p>
          </div>
        </div>
        {toast && (
          <span className="rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-1 text-[10px] font-bold text-emerald-200">
            {toast}
          </span>
        )}
      </div>

      {orders.length === 0 ? (
        <p className="rounded-2xl border border-white/10 bg-black/25 py-5 text-center text-xs text-zinc-400">
          Belum ada pesanan QRIS yang masuk.
        </p>
      ) : (
        <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
          {orders.map((order) => {
            const busy = busyId === order.id;
            const isPoints = order.orderType === 'points';
            return (
              <div
                key={order.id}
                className="space-y-2 rounded-2xl border border-white/10 bg-black/30 p-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[9px] font-extrabold ${
                          isPoints
                            ? 'border-amber-300/45 bg-amber-400/15 text-amber-200'
                            : 'border-sky-400/40 bg-sky-500/15 text-sky-200'
                        }`}
                      >
                        {isPoints ? (
                          <>
                            <Coins className="h-2.5 w-2.5" />
                            {(order.points || 0).toLocaleString('id-ID')} Poin
                          </>
                        ) : (
                          <>
                            <Crown className="h-2.5 w-2.5" />
                            VIP 7 Hari
                          </>
                        )}
                      </span>
                      <p className="text-xs font-bold text-white">
                        {order.userName}{' '}
                        <span className="font-mono text-orange-300">#{order.memberId}</span>
                      </p>
                    </div>
                    <p className="mt-1 text-[11px] text-zinc-300">
                      Pengirim ({order.method === 'dana' ? 'DANA lama' : 'QRIS'}):{' '}
                      <strong className="text-white">{order.senderName}</strong> ·{' '}
                      {formatRupiah(order.amount)}
                    </p>
                    {order.referenceCode && (
                      <p className="text-[10px] text-zinc-400">Ref: {order.referenceCode}</p>
                    )}
                    <p className="font-mono text-[10px] text-zinc-500">
                      {formatShortDate(order.createdAtMs)} · {order.id}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {order.status === 'pending' ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-amber-300/40 bg-amber-400/15 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                        <Clock className="h-3 w-3" />
                        Pending
                      </span>
                    ) : order.status === 'approved' ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-200">
                        <CheckCircle2 className="h-3 w-3" />
                        {isPoints
                          ? 'Terkirim'
                          : order.approvedUntil
                            ? `s.d. ${formatShortDate(order.approvedUntil)}`
                            : 'Aktif'}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full border border-rose-400/40 bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-200">
                        <XCircle className="h-3 w-3" />
                        Ditolak
                      </span>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDelete(order)}
                      aria-label={`Hapus pesanan ${order.id}`}
                      className="flex h-6 w-6 items-center justify-center rounded-full text-zinc-500 transition-colors hover:bg-rose-500/15 hover:text-rose-300 disabled:opacity-40"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>

                {/* Bukti Transfer Preview */}
                {order.proofImage ? (
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewProof({
                        src: order.proofImage!,
                        title: `#${order.memberId} · ${order.senderName} · ${formatRupiah(order.amount)}`,
                      })
                    }
                    className="group flex w-full items-center gap-2.5 rounded-xl border border-emerald-400/25 bg-emerald-500/5 p-2 text-left transition-colors hover:border-emerald-400/50"
                  >
                    <img
                      src={order.proofImage}
                      alt={`Bukti transfer ${order.senderName}`}
                      className="h-14 w-14 shrink-0 rounded-lg border border-white/15 bg-white object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-200">
                        <ZoomIn className="h-3.5 w-3.5" />
                        Lihat Bukti Transfer
                      </p>
                      <p className="text-[10px] text-zinc-400">
                        Ketuk untuk memperbesar &amp; cek nominal sebelum ACC
                      </p>
                    </div>
                  </button>
                ) : (
                  <div className="flex items-center gap-2 rounded-xl border border-rose-400/35 bg-rose-500/10 px-3 py-2 text-[11px] font-semibold text-rose-200">
                    <AlertTriangle className="h-4 w-4 shrink-0 text-rose-300" />
                    <span>Tidak ada bukti transfer — tidak dapat di-ACC admin</span>
                  </div>
                )}

                {order.status === 'pending' && (
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={busy || !order.proofImage}
                      onClick={() => void handleApprove(order)}
                      className={`min-h-[36px] flex-1 rounded-xl text-xs font-extrabold text-zinc-950 transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                        isPoints
                          ? 'bg-amber-400 hover:bg-amber-300'
                          : 'bg-emerald-500 hover:bg-emerald-400'
                      }`}
                    >
                      {busy
                        ? 'Memproses...'
                        : !order.proofImage
                          ? 'Wajib Ada Bukti TF'
                          : isPoints
                            ? `Kirim +${(order.points || 0).toLocaleString('id-ID')} Poin`
                            : 'Aktifkan 7 Hari'}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleReject(order)}
                      className="min-h-[36px] rounded-xl border border-rose-400/40 bg-rose-500/15 px-4 text-xs font-bold text-rose-200 transition-colors hover:bg-rose-500/25 disabled:opacity-50"
                    >
                      Tolak
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {previewProof &&
        createPortal(
          <div
            className="fixed inset-0 z-[80] flex flex-col items-center justify-center bg-black/92 p-4"
            role="dialog"
            aria-modal="true"
            onClick={() => setPreviewProof(null)}
          >
            <div
              className="w-full max-w-md space-y-3 rounded-2xl border border-white/15 bg-[#0E0E15] p-3"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-xs font-bold text-white">{previewProof.title}</p>
                <button
                  type="button"
                  onClick={() => setPreviewProof(null)}
                  aria-label="Tutup pratinjau bukti transfer"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-zinc-200 hover:bg-white/20"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <img
                src={previewProof.src}
                alt="Bukti transfer ukuran penuh"
                className="max-h-[75vh] w-full rounded-xl bg-white object-contain"
              />
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
