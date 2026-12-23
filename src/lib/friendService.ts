import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import type {
  FriendSnapshot,
  FriendshipItem,
  LevelProgress,
  PublicMemberProfile,
  RarityTier,
  UserProfile,
} from '../types/anime';
import {OperationType, db, handleFirestoreError} from './firebase';
import {isValidRarity} from './gacha';

const PUBLIC_PROFILES_COL = 'public_profiles';
const MEMBER_IDS_COL = 'member_ids';
const USERNAMES_COL = 'usernames';
const FRIENDSHIPS_COL = 'friendships';

function toEpochMs(value: unknown): number {
  if (value instanceof Timestamp) return value.toMillis();
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return Date.now();
}

function isSafeHttpUrl(url: unknown): url is string {
  return typeof url === 'string' && /^https?:\/\//i.test(url.trim());
}

export function buildFriendPairId(uidA: string, uidB: string): string {
  return [uidA, uidB].sort().join('_');
}

function buildFriendSnapshot(
  uid: string,
  source: {
    name: string;
    memberId: string;
    level: number;
    rank: string;
    isPremium: boolean;
    username?: string;
    avatarId?: string;
    avatarUrl?: string;
    avatarRarity?: RarityTier;
  },
): FriendSnapshot {
  const snap: FriendSnapshot = {
    uid,
    name: (source.name || 'Member').trim().slice(0, 50) || 'Member',
    memberId: (source.memberId || '1').trim().slice(0, 16) || '1',
    level: Math.max(1, Math.min(999, Math.round(source.level || 1))),
    rank: (source.rank || 'Warrior').trim().slice(0, 40) || 'Warrior',
    isPremium: Boolean(source.isPremium),
  };
  if (source.username && source.username.trim()) {
    snap.username = source.username.trim().slice(0, 24);
  }
  if (source.avatarId && source.avatarId.trim()) {
    snap.avatarId = source.avatarId.trim().slice(0, 64);
  }
  if (isSafeHttpUrl(source.avatarUrl)) {
    snap.avatarUrl = source.avatarUrl.trim().slice(0, 1000);
  }
  if (isValidRarity(source.avatarRarity)) {
    snap.avatarRarity = source.avatarRarity;
  }
  return snap;
}

function parseSnapshot(raw: unknown, fallbackUid: string): FriendSnapshot {
  const obj = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  return {
    uid: typeof obj.uid === 'string' && obj.uid ? obj.uid : fallbackUid,
    name: typeof obj.name === 'string' && obj.name ? obj.name : 'Member',
    memberId: typeof obj.memberId === 'string' && obj.memberId ? obj.memberId : '1',
    level: typeof obj.level === 'number' ? Math.max(1, Math.min(999, Math.round(obj.level))) : 1,
    rank: typeof obj.rank === 'string' && obj.rank ? obj.rank : 'Warrior',
    isPremium: Boolean(obj.isPremium),
    username: typeof obj.username === 'string' ? obj.username : undefined,
    avatarId: typeof obj.avatarId === 'string' ? obj.avatarId : undefined,
    avatarUrl: isSafeHttpUrl(obj.avatarUrl) ? obj.avatarUrl : undefined,
    avatarRarity: isValidRarity(obj.avatarRarity) ? obj.avatarRarity : undefined,
  };
}

function parsePublicProfile(uid: string, data: Record<string, unknown>): PublicMemberProfile {
  return {
    uid,
    memberId: String(data.memberId || '1'),
    name: String(data.name || 'Member'),
    username: typeof data.username === 'string' && data.username ? data.username : undefined,
    level: typeof data.level === 'number' ? Math.max(1, Math.min(999, Math.round(data.level))) : 1,
    rank: String(data.rank || 'Warrior'),
    watchSeconds: Math.max(0, Number(data.watchSeconds || 0)),
    isPremium: Boolean(data.isPremium),
    avatarId: typeof data.avatarId === 'string' && data.avatarId ? data.avatarId : undefined,
    avatarUrl: isSafeHttpUrl(data.avatarUrl) ? data.avatarUrl : undefined,
    avatarRarity: isValidRarity(data.avatarRarity) ? data.avatarRarity : undefined,
    bannerId: typeof data.bannerId === 'string' && data.bannerId ? data.bannerId : undefined,
    bannerRarity: isValidRarity(data.bannerRarity) ? data.bannerRarity : undefined,
    customBannerUrl: isSafeHttpUrl(data.customBannerUrl) ? data.customBannerUrl : undefined,
    bannerPoster: isSafeHttpUrl(data.bannerPoster) ? data.bannerPoster : undefined,
    bannerEpisodeTitle:
      typeof data.bannerEpisodeTitle === 'string' && data.bannerEpisodeTitle
        ? data.bannerEpisodeTitle
        : undefined,
    hasSyncedPublicDoc: true,
  };
}

export async function syncPublicProfile(
  uid: string,
  profile: UserProfile,
  levelInfo: LevelProgress,
): Promise<void> {
  if (!uid || !profile.memberId || profile.memberId === 'Tamu') return;
  const cleanMemberId = profile.memberId.trim().slice(0, 16);
  const payload: Record<string, unknown> = {
    uid,
    memberId: cleanMemberId,
    name: (profile.name || 'Otaku KuraStream').trim().slice(0, 50) || 'Otaku KuraStream',
    level: Math.max(1, Math.min(999, Math.round(levelInfo.level || 1))),
    rank: (levelInfo.rank || 'Warrior').trim().slice(0, 40) || 'Warrior',
    watchSeconds: Math.max(0, Math.min(86400000, Math.floor(profile.watchSeconds || 0))),
    isPremium: Boolean(profile.isPremium),
    updatedAt: serverTimestamp(),
  };

  if (profile.username && profile.username.trim()) {
    payload.username = profile.username.trim().slice(0, 24);
  }
  if (profile.avatarId && profile.avatarId.trim()) {
    payload.avatarId = profile.avatarId.trim().slice(0, 64);
  }
  if (isSafeHttpUrl(profile.avatarUrl)) {
    payload.avatarUrl = profile.avatarUrl.trim().slice(0, 1000);
  }
  if (isValidRarity(profile.avatarRarity)) {
    payload.avatarRarity = profile.avatarRarity;
  }
  if (profile.bannerId && profile.bannerId.trim()) {
    payload.bannerId = profile.bannerId.trim().slice(0, 64);
  }
  if (isValidRarity(profile.bannerRarity)) {
    payload.bannerRarity = profile.bannerRarity;
  }
  if (isSafeHttpUrl(profile.customBannerUrl)) {
    payload.customBannerUrl = profile.customBannerUrl.trim().slice(0, 1000);
  }
  if (isSafeHttpUrl(profile.bannerPoster)) {
    payload.bannerPoster = profile.bannerPoster.trim().slice(0, 1000);
  }
  if (profile.bannerEpisodeTitle && profile.bannerEpisodeTitle.trim()) {
    payload.bannerEpisodeTitle = profile.bannerEpisodeTitle.trim().slice(0, 200);
  }

  try {
    await setDoc(doc(db, PUBLIC_PROFILES_COL, uid), payload);
  } catch (err) {
    if (err instanceof Error && err.message.toLowerCase().includes('permission')) {
      handleFirestoreError(err, OperationType.WRITE, `${PUBLIC_PROFILES_COL}/${uid}`);
    }
    throw err;
  }

  if (/^[0-9]{1,16}$/.test(cleanMemberId)) {
    setDoc(doc(db, MEMBER_IDS_COL, cleanMemberId), {
      uid,
      memberId: cleanMemberId,
      updatedAt: serverTimestamp(),
    }).catch(() => {
      // Non-fatal if member ID index is already being initialized
    });
  }
}

export async function fetchPublicProfile(uid: string): Promise<PublicMemberProfile | null> {
  if (!uid || !/^[a-zA-Z0-9_\-]{1,128}$/.test(uid)) return null;
  try {
    const snap = await getDoc(doc(db, PUBLIC_PROFILES_COL, uid));
    if (!snap.exists()) return null;
    return parsePublicProfile(uid, snap.data());
  } catch (err) {
    if (err instanceof Error && err.message.toLowerCase().includes('permission')) {
      handleFirestoreError(err, OperationType.GET, `${PUBLIC_PROFILES_COL}/${uid}`);
    }
    return null;
  }
}

export async function findMemberByQuery(rawQuery: string): Promise<PublicMemberProfile | null> {
  const cleaned = rawQuery.trim();
  if (!cleaned) return null;

  // Lookup by #ID (e.g. "#1" or "12")
  const idMatch = cleaned.replace(/^#/, '');
  if (/^[0-9]{1,16}$/.test(idMatch)) {
    try {
      const lookupSnap = await getDoc(doc(db, MEMBER_IDS_COL, idMatch));
      if (!lookupSnap.exists()) return null;
      const targetUid = String(lookupSnap.data().uid || '');
      if (!targetUid) return null;
      return await fetchPublicProfile(targetUid);
    } catch (err) {
      if (err instanceof Error && err.message.toLowerCase().includes('permission')) {
        handleFirestoreError(err, OperationType.GET, `${MEMBER_IDS_COL}/${idMatch}`);
      }
      return null;
    }
  }

  // Lookup by @username
  const uname = cleaned.replace(/^@+/, '').toLowerCase();
  if (/^[a-z0-9_.]{3,24}$/.test(uname)) {
    try {
      const unameSnap = await getDoc(doc(db, USERNAMES_COL, uname));
      if (!unameSnap.exists()) return null;
      const targetUid = String(unameSnap.data().uid || '');
      if (!targetUid) return null;
      return await fetchPublicProfile(targetUid);
    } catch (err) {
      if (err instanceof Error && err.message.toLowerCase().includes('permission')) {
        handleFirestoreError(err, OperationType.GET, `${USERNAMES_COL}/${uname}`);
      }
      return null;
    }
  }

  throw new Error('Masukkan ID member (contoh: #1) atau username (contoh: @gojo_satoru).');
}

export function subscribeFriendships(
  uid: string,
  onUpdate: (items: FriendshipItem[]) => void,
  onError?: (error: Error) => void,
): () => void {
  if (!uid) {
    onUpdate([]);
    return () => {};
  }

  const q = query(
    collection(db, FRIENDSHIPS_COL),
    where('users', 'array-contains', uid),
    limit(60),
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list: FriendshipItem[] = snapshot.docs.map((d) => {
        const data = d.data();
        const rawUsers = Array.isArray(data.users) ? data.users.map(String) : [];
        const sortedUsers = rawUsers.slice(0, 2).sort() as [string, string];
        const requesterUid = String(data.requesterUid || sortedUsers[0] || '');
        const recipientUid = String(data.recipientUid || sortedUsers[1] || '');
        return {
          pairId: d.id,
          users: sortedUsers,
          requesterUid,
          recipientUid,
          status: data.status === 'accepted' ? 'accepted' : 'pending',
          requesterSnapshot: parseSnapshot(data.requesterSnapshot, requesterUid),
          recipientSnapshot: parseSnapshot(data.recipientSnapshot, recipientUid),
          createdAtMs: toEpochMs(data.createdAt),
          updatedAtMs: toEpochMs(data.updatedAt),
        };
      });
      list.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      onUpdate(list);
    },
    (error) => {
      if (onError) onError(error);
      try {
        handleFirestoreError(error, OperationType.LIST, FRIENDSHIPS_COL);
      } catch {
        // Logged via handleFirestoreError
      }
    },
  );
}

export async function sendFriendRequest(
  myUid: string,
  myProfile: UserProfile,
  myLevel: LevelProgress,
  target: PublicMemberProfile,
): Promise<void> {
  if (!myUid) throw new Error('Masuk dulu untuk menambahkan teman.');
  if (myUid === target.uid) throw new Error('Tidak bisa menambahkan diri sendiri.');

  const sortedUsers = [myUid, target.uid].sort() as [string, string];
  const pairId = `${sortedUsers[0]}_${sortedUsers[1]}`;
  const path = `${FRIENDSHIPS_COL}/${pairId}`;

  const requesterSnapshot = buildFriendSnapshot(myUid, {
    name: myProfile.name,
    memberId: myProfile.memberId,
    level: myLevel.level,
    rank: myLevel.rank,
    isPremium: myProfile.isPremium,
    username: myProfile.username,
    avatarId: myProfile.avatarId,
    avatarUrl: myProfile.avatarUrl,
    avatarRarity: myProfile.avatarRarity,
  });

  const recipientSnapshot = buildFriendSnapshot(target.uid, {
    name: target.name,
    memberId: target.memberId,
    level: target.level,
    rank: target.rank,
    isPremium: target.isPremium,
    username: target.username,
    avatarId: target.avatarId,
    avatarUrl: target.avatarUrl,
    avatarRarity: target.avatarRarity,
  });

  try {
    await setDoc(doc(db, FRIENDSHIPS_COL, pairId), {
      pairId,
      users: sortedUsers,
      requesterUid: myUid,
      recipientUid: target.uid,
      status: 'pending',
      requesterSnapshot,
      recipientSnapshot,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function acceptFriendRequest(
  pairId: string,
  myUid: string,
  myProfile: UserProfile,
  myLevel: LevelProgress,
): Promise<void> {
  const path = `${FRIENDSHIPS_COL}/${pairId}`;
  const recipientSnapshot = buildFriendSnapshot(myUid, {
    name: myProfile.name,
    memberId: myProfile.memberId,
    level: myLevel.level,
    rank: myLevel.rank,
    isPremium: myProfile.isPremium,
    username: myProfile.username,
    avatarId: myProfile.avatarId,
    avatarUrl: myProfile.avatarUrl,
    avatarRarity: myProfile.avatarRarity,
  });

  try {
    await updateDoc(doc(db, FRIENDSHIPS_COL, pairId), {
      status: 'accepted',
      recipientSnapshot,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function removeFriendship(pairId: string): Promise<void> {
  const path = `${FRIENDSHIPS_COL}/${pairId}`;
  try {
    await deleteDoc(doc(db, FRIENDSHIPS_COL, pairId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
