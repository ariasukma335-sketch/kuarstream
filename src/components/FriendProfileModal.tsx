import {useEffect, useState} from 'react';
import {createPortal} from 'react-dom';
import {
  Check,
  Clock,
  LogIn,
  Shield,
  UserCheck,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import {resolveAvatarFilterClass, resolveAvatarSrc} from '../lib/avatars';
import {
  acceptFriendRequest,
  buildFriendPairId,
  fetchPublicProfile,
  removeFriendship,
  sendFriendRequest,
} from '../lib/friendService';
import {
  OBITO_SHARINGAN_BANNER_ID,
  RARITY_META,
  getAvatarItemById,
  getBannerItemById,
  isValidRarity,
} from '../lib/gacha';
import {computeLevelProgress} from '../lib/ranks';
import type {
  FriendshipItem,
  LevelProgress,
  PublicMemberProfile,
  RarityTier,
  UserProfile,
} from '../types/anime';
import {SharinganObitoArt} from './SharinganObitoArt';
import {VerifiedBadge} from './VerifiedBadge';

interface FriendProfileModalProps {
  member: PublicMemberProfile | null;
  myProfile: UserProfile;
  myLevelInfo: LevelProgress;
  isAuthenticated: boolean;
  friendships: FriendshipItem[];
  onClose: () => void;
  onOpenAuth: () => void;
}

export function FriendProfileModal({
  member,
  myProfile,
  myLevelInfo,
  isAuthenticated,
  friendships,
  onClose,
  onOpenAuth,
}: FriendProfileModalProps) {
  const [liveProfile, setLiveProfile] = useState<PublicMemberProfile | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [feedback, setFeedback] = useState<{type: 'ok' | 'err'; text: string} | null>(null);
  const [avatarBroken, setAvatarBroken] = useState(false);
  const [bannerBroken, setBannerBroken] = useState(false);

  const targetUid = member?.uid || '';

  useEffect(() => {
    if (!member) {
      setLiveProfile(null);
      setFeedback(null);
      return;
    }
    setAvatarBroken(false);
    setBannerBroken(false);
    setFeedback(null);
    setLiveProfile(member);

    if (member.hasSyncedPublicDoc) {
      setLoadingProfile(false);
      return;
    }

    let cancelled = false;
    setLoadingProfile(true);
    void fetchPublicProfile(member.uid)
      .then((fetched) => {
        if (cancelled) return;
        if (fetched) {
          setLiveProfile(fetched);
        } else {
          setLiveProfile({...member, hasSyncedPublicDoc: false});
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingProfile(false);
      });

    return () => {
      cancelled = true;
    };
  }, [member]);

  if (!member || !liveProfile) return null;

  const isMe = Boolean(myProfile.uid && myProfile.uid === targetUid);
  const pairId = myProfile.uid ? buildFriendPairId(myProfile.uid, targetUid) : '';
  const relation = friendships.find((f) => f.pairId === pairId);
  const isFriend = relation?.status === 'accepted';
  const isOutgoingPending = relation?.status === 'pending' && relation.requesterUid === myProfile.uid;
  const isIncomingPending = relation?.status === 'pending' && relation.recipientUid === myProfile.uid;

  const canSendRequest = Boolean(
    isAuthenticated && !isMe && !relation && liveProfile.hasSyncedPublicDoc !== false,
  );

  const levelInfo = computeLevelProgress(liveProfile.watchSeconds || 0);
  const displayLevel = liveProfile.hasSyncedPublicDoc ? levelInfo.level : liveProfile.level;
  const displayRank = liveProfile.hasSyncedPublicDoc ? levelInfo.rank : liveProfile.rank;
  const totalMinutes = Math.floor(Math.max(0, liveProfile.watchSeconds || 0) / 60);

  const avatarItem = getAvatarItemById(liveProfile.avatarId);
  const avatarRarity: RarityTier = isValidRarity(liveProfile.avatarRarity)
    ? liveProfile.avatarRarity
    : avatarItem?.rarity || (liveProfile.isPremium ? 'Legend' : 'Normal');
  const avatarMeta = RARITY_META[avatarRarity];
  const avatarSrc = !avatarBroken
    ? resolveAvatarSrc({
        avatarId: liveProfile.avatarId,
        avatarUrl: liveProfile.avatarUrl,
      })
    : undefined;
  const avatarFilter = !liveProfile.avatarUrl ? resolveAvatarFilterClass(liveProfile.avatarId) : '';

  const bannerItem = liveProfile.bannerId
    ? getBannerItemById(liveProfile.bannerId)
    : liveProfile.isPremium
      ? getBannerItemById('legend-galaxy')
      : getBannerItemById('shadow-monarch');
  const bannerRarity: RarityTier = isValidRarity(liveProfile.bannerRarity)
    ? liveProfile.bannerRarity
    : liveProfile.bannerPoster
      ? 'Legend'
      : bannerItem.rarity;
  const bannerMeta = RARITY_META[bannerRarity];
  const isSharingan = !liveProfile.bannerPoster && bannerItem.id === OBITO_SHARINGAN_BANNER_ID;
  const bannerImageSrc = !bannerBroken
    ? liveProfile.bannerPoster || liveProfile.customBannerUrl || bannerItem.imageSrc
    : undefined;

  const handleAdd = async () => {
    if (!isAuthenticated || !myProfile.uid) {
      onOpenAuth();
      return;
    }
    setActionBusy(true);
    setFeedback(null);
    try {
      await sendFriendRequest(myProfile.uid, myProfile, myLevelInfo, liveProfile);
      setFeedback({type: 'ok', text: 'Permintaan pertemanan terkirim!'});
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      setFeedback({
        type: 'err',
        text: msg.toLowerCase().includes('permission')
          ? 'Tidak bisa mengirim permintaan. Pastikan akun ini sudah aktif dan login lagi.'
          : msg || 'Gagal mengirim permintaan pertemanan.',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleAccept = async () => {
    if (!relation || !myProfile.uid) return;
    setActionBusy(true);
    setFeedback(null);
    try {
      await acceptFriendRequest(relation.pairId, myProfile.uid, myProfile, myLevelInfo);
      setFeedback({type: 'ok', text: `Sekarang berteman dengan ${liveProfile.name}!`});
    } catch {
      setFeedback({type: 'err', text: 'Gagal menerima permintaan pertemanan.'});
    } finally {
      setActionBusy(false);
    }
  };

  const handleRemove = async (doneText: string) => {
    if (!relation) return;
    setActionBusy(true);
    setFeedback(null);
    try {
      await removeFriendship(relation.pairId);
      setFeedback({type: 'ok', text: doneText});
    } catch {
      setFeedback({type: 'err', text: 'Gagal memperbarui status pertemanan.'});
    } finally {
      setActionBusy(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[130] flex items-end sm:items-center justify-center bg-black/80 p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="liquid-glass relative w-full max-w-md overflow-hidden rounded-t-3xl sm:rounded-3xl border border-white/15 bg-[#0D0D14] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Banner */}
        <div className="relative h-32 w-full overflow-hidden bg-[#14141F]">
          {isSharingan ? (
            <SharinganObitoArt mode="banner" />
          ) : bannerImageSrc ? (
            <img
              src={bannerImageSrc}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              onError={() => setBannerBroken(true)}
              className={`h-full w-full object-cover ${
                liveProfile.bannerPoster || liveProfile.customBannerUrl
                  ? ''
                  : bannerItem.filterClass || ''
              }`}
            />
          ) : null}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0D0D14] via-[#0D0D14]/35 to-black/30" />

          {bannerRarity !== 'Normal' && (
            <span
              className={`absolute left-3.5 top-3.5 rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${bannerMeta.badgeClass}`}
            >
              {bannerMeta.label}
            </span>
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup profil"
            className="absolute right-3.5 top-3.5 flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-black/60 text-zinc-100 hover:bg-black/80"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="px-5 pb-6">
          {/* Avatar overlapping banner */}
          <div className="-mt-12 relative z-10 flex flex-col items-center text-center">
            <div
              className={`flex h-22 w-22 items-center justify-center overflow-hidden rounded-full border-4 border-[#0D0D14] font-display text-2xl font-extrabold text-white ${avatarMeta.avatarRingClass} ${
                liveProfile.isPremium
                  ? 'bg-gradient-to-br from-sky-400 via-purple-500 to-pink-500'
                  : 'bg-gradient-to-br from-orange-400 to-orange-600'
              }`}
            >
              {avatarSrc ? (
                <img
                  src={avatarSrc}
                  alt={liveProfile.name}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarBroken(true)}
                  className={`h-full w-full object-cover ${avatarFilter}`}
                />
              ) : (
                liveProfile.name.trim().charAt(0).toUpperCase() || 'K'
              )}
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5">
              <h2
                className={`font-display text-lg font-extrabold tracking-tight ${
                  liveProfile.isPremium ? 'galaxy-name-text' : 'text-white'
                }`}
              >
                {liveProfile.name}
              </h2>
              {liveProfile.isPremium && <VerifiedBadge size="md" />}
              <span className="font-mono text-xs font-bold text-zinc-400">
                #{liveProfile.memberId}
              </span>
            </div>

            {liveProfile.username && (
              <p className="mt-0.5 font-mono text-[11px] text-zinc-400">@{liveProfile.username}</p>
            )}

            <div className="mt-2.5 flex flex-wrap items-center justify-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[11px] font-extrabold ${levelInfo.rankTier.badgeClass}`}
              >
                <Shield className="h-3.5 w-3.5" />
                Lv.{displayLevel} · {displayRank}
              </span>
              {liveProfile.hasSyncedPublicDoc && (
                <span className="inline-flex items-center gap-1 rounded-full border border-white/12 bg-white/[0.06] px-2.5 py-1 text-[11px] font-semibold text-zinc-200">
                  <Clock className="h-3 w-3 text-orange-400" />
                  {totalMinutes} menit nonton
                </span>
              )}
            </div>
          </div>

          {liveProfile.bannerEpisodeTitle && (
            <p className="mt-3 truncate text-center text-[11px] text-sky-200/85">
              Banner episode: {liveProfile.bannerEpisodeTitle}
            </p>
          )}

          {loadingProfile && (
            <p className="mt-3 text-center text-[11px] text-zinc-400">Memuat profil terbaru...</p>
          )}

          {feedback && (
            <div
              className={`mt-4 rounded-xl border px-3 py-2 text-center text-xs font-medium ${
                feedback.type === 'ok'
                  ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
                  : 'border-rose-400/35 bg-rose-500/15 text-rose-200'
              }`}
            >
              {feedback.text}
            </div>
          )}

          {/* Action area */}
          <div className="mt-5 space-y-2.5">
            {isMe ? (
              <div className="rounded-2xl border border-white/10 bg-white/[0.04] py-3 text-center text-xs font-semibold text-zinc-300">
                Ini adalah profil kamu sendiri
              </div>
            ) : !isAuthenticated ? (
              <button
                type="button"
                onClick={onOpenAuth}
                className="liquid-glass-orange flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl text-sm font-bold text-white"
              >
                <LogIn className="h-4 w-4" />
                Masuk untuk Tambah Teman
              </button>
            ) : isFriend ? (
              <div className="flex items-center gap-2">
                <div className="flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-2xl border border-emerald-400/35 bg-emerald-500/15 text-xs font-bold text-emerald-200">
                  <UserCheck className="h-4 w-4" />
                  Sudah Berteman
                </div>
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => void handleRemove('Pertemanan dihapus.')}
                  className="flex min-h-[46px] items-center justify-center gap-1.5 rounded-2xl border border-rose-400/30 bg-rose-500/12 px-4 text-xs font-bold text-rose-200 hover:bg-rose-500/20 disabled:opacity-50"
                >
                  <UserMinus className="h-4 w-4" />
                  Hapus
                </button>
              </div>
            ) : isIncomingPending ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => void handleAccept()}
                  className="flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-2xl bg-emerald-500 text-xs font-extrabold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
                >
                  <Check className="h-4 w-4" />
                  Terima Pertemanan
                </button>
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => void handleRemove('Permintaan ditolak.')}
                  className="flex min-h-[46px] items-center justify-center gap-1.5 rounded-2xl border border-white/15 bg-white/[0.06] px-4 text-xs font-bold text-zinc-200 hover:bg-white/[0.1] disabled:opacity-50"
                >
                  Tolak
                </button>
              </div>
            ) : isOutgoingPending ? (
              <div className="flex items-center gap-2">
                <div className="flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-2xl border border-amber-400/35 bg-amber-500/12 text-xs font-bold text-amber-200">
                  <Clock className="h-4 w-4" />
                  Menunggu Persetujuan
                </div>
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => void handleRemove('Permintaan dibatalkan.')}
                  className="flex min-h-[46px] items-center justify-center rounded-2xl border border-white/15 bg-white/[0.06] px-4 text-xs font-bold text-zinc-200 hover:bg-white/[0.1] disabled:opacity-50"
                >
                  Batalkan
                </button>
              </div>
            ) : canSendRequest ? (
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => void handleAdd()}
                className="liquid-glass-orange flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl text-sm font-bold text-white transition-transform active:scale-[0.98] disabled:opacity-50"
              >
                <UserPlus className="h-4 w-4" />
                {actionBusy ? 'Mengirim...' : 'Tambah Teman'}
              </button>
            ) : (
              <div className="rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 text-center text-xs leading-relaxed text-zinc-300">
                Member ini belum membuka versi terbaru sehingga belum bisa menerima permintaan pertemanan.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
