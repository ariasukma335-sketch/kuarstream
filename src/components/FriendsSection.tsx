import {useState} from 'react';
import {
  Check,
  Clock,
  LogIn,
  Search,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {resolveAvatarFilterClass, resolveAvatarSrc} from '../lib/avatars';
import {
  acceptFriendRequest,
  findMemberByQuery,
  removeFriendship,
} from '../lib/friendService';
import {RARITY_META, getAvatarItemById, isValidRarity} from '../lib/gacha';
import type {
  FriendSnapshot,
  FriendshipItem,
  LevelProgress,
  PublicMemberProfile,
  RarityTier,
  UserProfile,
} from '../types/anime';
import {VerifiedBadge} from './VerifiedBadge';

interface FriendsSectionProps {
  profile: UserProfile;
  levelInfo: LevelProgress;
  isAuthenticated: boolean;
  friendships: FriendshipItem[];
  onOpenAuth: () => void;
  onViewMember: (member: PublicMemberProfile) => void;
}

function snapshotToMember(snap: FriendSnapshot): PublicMemberProfile {
  return {
    uid: snap.uid,
    memberId: snap.memberId,
    name: snap.name,
    username: snap.username,
    level: snap.level,
    rank: snap.rank,
    watchSeconds: 0,
    isPremium: snap.isPremium,
    avatarId: snap.avatarId,
    avatarUrl: snap.avatarUrl,
    avatarRarity: snap.avatarRarity,
    hasSyncedPublicDoc: false,
  };
}

function MemberAvatar({snap}: {snap: FriendSnapshot}) {
  const avatarItem = getAvatarItemById(snap.avatarId);
  const avatarRarity: RarityTier = isValidRarity(snap.avatarRarity)
    ? snap.avatarRarity
    : avatarItem?.rarity || (snap.isPremium ? 'Legend' : 'Normal');
  const avatarMeta = RARITY_META[avatarRarity];
  const avatarSrc = resolveAvatarSrc({
    avatarId: snap.avatarId,
    avatarUrl: snap.avatarUrl,
  });
  const avatarFilter = !snap.avatarUrl ? resolveAvatarFilterClass(snap.avatarId) : '';
  const initial = snap.name.trim().charAt(0).toUpperCase() || 'K';

  return (
    <div
      className={`flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full text-xs font-extrabold text-white ${avatarMeta.avatarRingClass} ${
        snap.isPremium
          ? 'bg-gradient-to-br from-sky-400 via-purple-500 to-pink-500'
          : 'bg-gradient-to-br from-orange-400 to-orange-600'
      }`}
    >
      {avatarSrc ? (
        <img
          src={avatarSrc}
          alt={snap.name}
          referrerPolicy="no-referrer"
          className={`h-full w-full object-cover ${avatarFilter}`}
        />
      ) : (
        initial
      )}
    </div>
  );
}

export function FriendsSection({
  profile,
  levelInfo,
  isAuthenticated,
  friendships,
  onOpenAuth,
  onViewMember,
}: FriendsSectionProps) {
  const [searchText, setSearchText] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  if (!isAuthenticated || !profile.uid) {
    return (
      <div className="liquid-glass-subtle flex flex-col items-center gap-3 rounded-2xl px-5 py-8 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-sky-400/30 bg-sky-500/15 text-sky-300">
          <Users className="h-6 w-6" />
        </div>
        <div>
          <p className="text-sm font-bold text-white">Daftar Teman KuraStream</p>
          <p className="mt-1 text-xs text-zinc-400">
            Masuk dulu untuk mencari member lewat #ID atau @username dan menambahkan teman.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenAuth}
          className="liquid-glass-orange inline-flex min-h-[40px] items-center gap-1.5 rounded-full px-5 text-xs font-bold text-white"
        >
          <LogIn className="h-3.5 w-3.5" />
          Masuk Sekarang
        </button>
      </div>
    );
  }

  const myUid = profile.uid;
  const incoming = friendships.filter((f) => f.status === 'pending' && f.recipientUid === myUid);
  const outgoing = friendships.filter((f) => f.status === 'pending' && f.requesterUid === myUid);
  const accepted = friendships.filter((f) => f.status === 'accepted');

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = searchText.trim();
    if (!trimmed) return;
    setSearching(true);
    setSearchError('');
    try {
      const found = await findMemberByQuery(trimmed);
      if (!found) {
        setSearchError('Member tidak ditemukan. Cek lagi #ID atau @username yang dimasukkan.');
        return;
      }
      setSearchText('');
      onViewMember(found);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Gagal mencari member.');
    } finally {
      setSearching(false);
    }
  };

  const handleAccept = async (pairId: string) => {
    setBusyId(pairId);
    try {
      await acceptFriendRequest(pairId, myUid, profile, levelInfo);
    } finally {
      setBusyId(null);
    }
  };

  const handleRemove = async (pairId: string) => {
    setBusyId(pairId);
    try {
      await removeFriendship(pairId);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Search Friend by #ID or @username */}
      <form onSubmit={(e) => void handleSearch(e)} className="space-y-2">
        <div className="flex items-center gap-2">
          <div className="liquid-glass-subtle flex flex-1 items-center gap-2 rounded-2xl px-3.5">
            <Search className="h-4 w-4 shrink-0 text-sky-400" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => {
                setSearchText(e.target.value);
                if (searchError) setSearchError('');
              }}
              placeholder="Cari #ID (mis. #1) atau @username"
              className="min-h-[44px] w-full bg-transparent text-sm text-white placeholder-zinc-500 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={searching || !searchText.trim()}
            className="flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-2xl bg-sky-500 px-4 text-xs font-extrabold text-zinc-950 transition-transform active:scale-95 disabled:opacity-50"
          >
            <UserPlus className="h-4 w-4" />
            <span>{searching ? '...' : 'Cari'}</span>
          </button>
        </div>
        {searchError && <p className="px-1 text-xs text-rose-300">{searchError}</p>}
      </form>

      {/* Incoming Requests */}
      {incoming.length > 0 && (
        <div className="space-y-2">
          <h3 className="px-1 text-[11px] font-bold uppercase tracking-wider text-amber-300">
            Permintaan Masuk ({incoming.length})
          </h3>
          <div className="space-y-2">
            {incoming.map((f) => {
              const other = f.requesterSnapshot;
              return (
                <div
                  key={f.pairId}
                  className="liquid-glass-subtle flex items-center gap-3 rounded-2xl border border-amber-400/25 p-3"
                >
                  <button
                    type="button"
                    onClick={() => onViewMember(snapshotToMember(other))}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left"
                  >
                    <MemberAvatar snap={other} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1">
                        <span
                          className={`truncate text-sm font-bold ${
                            other.isPremium ? 'galaxy-name-text' : 'text-white'
                          }`}
                        >
                          {other.name}
                        </span>
                        {other.isPremium && <VerifiedBadge size="sm" />}
                      </div>
                      <p className="truncate font-mono text-[11px] text-zinc-400">
                        #{other.memberId} · Lv.{other.level} {other.rank}
                      </p>
                    </div>
                  </button>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busyId === f.pairId}
                      onClick={() => void handleAccept(f.pairId)}
                      aria-label="Terima pertemanan"
                      className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500 text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
                    >
                      <Check className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      disabled={busyId === f.pairId}
                      onClick={() => void handleRemove(f.pairId)}
                      aria-label="Tolak pertemanan"
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-white/[0.06] text-zinc-300 hover:text-white disabled:opacity-50"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Accepted Friends */}
      <div className="space-y-2">
        <h3 className="px-1 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
          Daftar Teman ({accepted.length})
        </h3>
        {accepted.length === 0 ? (
          <p className="liquid-glass-subtle rounded-2xl px-4 py-7 text-center text-xs text-zinc-400">
            Belum ada teman. Ketuk avatar member di Chat Global atau komentar untuk melihat profil dan tambah teman!
          </p>
        ) : (
          <div className="space-y-2">
            {accepted.map((f) => {
              const other =
                f.requesterUid === myUid ? f.recipientSnapshot : f.requesterSnapshot;
              return (
                <div
                  key={f.pairId}
                  className="liquid-glass-subtle flex items-center gap-3 rounded-2xl p-3"
                >
                  <button
                    type="button"
                    onClick={() => onViewMember(snapshotToMember(other))}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left"
                  >
                    <MemberAvatar snap={other} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1">
                        <span
                          className={`truncate text-sm font-bold ${
                            other.isPremium ? 'galaxy-name-text' : 'text-white'
                          }`}
                        >
                          {other.name}
                        </span>
                        {other.isPremium && <VerifiedBadge size="sm" />}
                      </div>
                      <p className="truncate font-mono text-[11px] text-zinc-400">
                        #{other.memberId} · Lv.{other.level} {other.rank}
                      </p>
                    </div>
                  </button>
                  <button
                    type="button"
                    disabled={busyId === f.pairId}
                    onClick={() => void handleRemove(f.pairId)}
                    aria-label="Hapus teman"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-zinc-400 hover:bg-rose-500/20 hover:text-rose-300 disabled:opacity-50"
                  >
                    <UserMinus className="h-4 w-4" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Outgoing Pending */}
      {outgoing.length > 0 && (
        <div className="space-y-2">
          <h3 className="px-1 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
            Menunggu Persetujuan ({outgoing.length})
          </h3>
          <div className="space-y-2">
            {outgoing.map((f) => {
              const other = f.recipientSnapshot;
              return (
                <div
                  key={f.pairId}
                  className="liquid-glass-subtle flex items-center gap-3 rounded-2xl p-3"
                >
                  <button
                    type="button"
                    onClick={() => onViewMember(snapshotToMember(other))}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left"
                  >
                    <MemberAvatar snap={other} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-white">{other.name}</p>
                      <p className="inline-flex items-center gap-1 font-mono text-[11px] text-amber-300/90">
                        <Clock className="h-3 w-3" />#{other.memberId} · Terkirim
                      </p>
                    </div>
                  </button>
                  <button
                    type="button"
                    disabled={busyId === f.pairId}
                    onClick={() => void handleRemove(f.pairId)}
                    className="shrink-0 rounded-xl border border-white/15 bg-white/[0.05] px-3 py-1.5 text-[11px] font-semibold text-zinc-300 hover:text-white disabled:opacity-50"
                  >
                    Batalkan
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
