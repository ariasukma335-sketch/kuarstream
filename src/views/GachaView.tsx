import {useState} from 'react';
import {ArrowLeft, Coins, LogIn, Plus, Sparkles} from 'lucide-react';
import {GachaPanel} from '../components/GachaPanel';
import {
  LegendRevealOverlay,
  type LegendRevealPayload,
} from '../components/LegendRevealOverlay';
import type {BannerUpdatePayload} from '../components/ProfileBanner';
import {
  STARTER_AVATAR_ID,
  STARTER_BANNER_ID,
  type GachaAvatarItem,
  type GachaBannerItem,
  type GachaRollResult,
} from '../lib/gacha';
import type {RarityTier, UserProfile} from '../types/anime';

interface GachaViewProps {
  profile: UserProfile;
  isAuthenticated: boolean;
  onSpinGacha: () => GachaRollResult | null;
  onUpdateAvatar: (update: {
    avatarId?: string;
    avatarUrl?: string;
    avatarRarity?: RarityTier;
    localAvatarDataUrl?: string;
  }) => void;
  onUpdateBanner: (update: BannerUpdatePayload) => void;
  onOpenPointStore: () => void;
  onOpenAuth: () => void;
  onBack: () => void;
}

export function GachaView({
  profile,
  isAuthenticated,
  onSpinGacha,
  onUpdateAvatar,
  onUpdateBanner,
  onOpenPointStore,
  onOpenAuth,
  onBack,
}: GachaViewProps) {
  const [revealPayload, setRevealPayload] = useState<LegendRevealPayload | null>(null);

  const points = Math.max(0, Math.floor(profile.points || 0));
  const pointWatchSeconds = Math.max(0, Math.floor(profile.pointWatchSeconds || 0));
  const ownedBanners = profile.unlockedBanners || [STARTER_BANNER_ID];
  const isEpisodeBannerActive = Boolean(profile.isPremium && profile.bannerEpisodeSlug);

  const handleEquipAvatar = (item: GachaAvatarItem) => {
    onUpdateAvatar({
      avatarId: item.id,
      avatarRarity: item.rarity,
      avatarUrl: '',
      localAvatarDataUrl: '',
    });
    if (item.rarity === 'Legend') {
      setRevealPayload({
        kind: 'avatar',
        id: item.id,
        name: item.name,
        subtitle: item.subtitle,
        imageSrc: item.imageSrc,
        filterClass: item.filterClass,
      });
    }
  };

  const handleEquipBanner = (item: GachaBannerItem) => {
    onUpdateBanner({
      bannerId: item.id,
      bannerRarity: item.rarity,
      customBannerUrl: undefined,
      bannerEpisodeSlug: undefined,
      bannerEpisodeTitle: undefined,
      bannerPoster: undefined,
    });
    if (item.rarity === 'Legend') {
      setRevealPayload({
        kind: 'banner',
        id: item.id,
        name: item.name,
        subtitle: item.subtitle,
        imageSrc: item.imageSrc,
        filterClass: item.filterClass,
      });
    }
  };

  return (
    <section className="mx-auto max-w-3xl space-y-4 pb-10 pt-3 sm:pt-5">
      {/* Top Bar */}
      <div className="liquid-glass flex flex-wrap items-center justify-between gap-2.5 rounded-2xl px-3.5 py-2.5 sm:px-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label="Kembali"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/14 bg-white/[0.06] text-zinc-100 transition-colors hover:bg-white/[0.12] active:scale-95"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div className="min-w-0">
            <h1 className="flex items-center gap-1.5 font-display text-base font-extrabold text-white truncate">
              <Sparkles className="h-4 w-4 shrink-0 text-amber-400" />
              Spin & Gacha
            </h1>
            <p className="text-[11px] text-zinc-400 truncate">
              Dapatkan avatar & banner anime langka
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenPointStore}
          className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full border border-amber-300/40 bg-amber-500/15 px-3 py-1 text-xs font-extrabold text-amber-200 transition-colors hover:bg-amber-500/25 active:scale-95"
        >
          <Coins className="h-3.5 w-3.5" />
          <span className="font-mono tabular-nums">{points}</span>
          <Plus className="h-3.5 w-3.5 text-amber-300" />
        </button>
      </div>

      {/* Guest reminder banner */}
      {!isAuthenticated && (
        <div className="liquid-glass-subtle flex flex-wrap items-center justify-between gap-2.5 rounded-2xl px-4 py-2.5">
          <p className="text-xs text-zinc-300">
            Masuk akun agar poin dan hadiah spin tersimpan permanen.
          </p>
          <button
            type="button"
            onClick={onOpenAuth}
            className="liquid-glass-orange inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold text-white"
          >
            <LogIn className="h-3.5 w-3.5" />
            Masuk
          </button>
        </div>
      )}

      {/* Main Gacha & Inventory Chamber */}
      <GachaPanel
        points={points}
        pointWatchSeconds={pointWatchSeconds}
        unlockedAvatars={profile.unlockedAvatars || [STARTER_AVATAR_ID]}
        unlockedBanners={ownedBanners}
        activeAvatarId={profile.avatarId}
        activeBannerId={profile.bannerId}
        isEpisodeBannerActive={isEpisodeBannerActive}
        onSpin={onSpinGacha}
        onEquipAvatar={handleEquipAvatar}
        onEquipBanner={handleEquipBanner}
        onOpenPointStore={onOpenPointStore}
        onTriggerReveal={setRevealPayload}
      />

      <LegendRevealOverlay
        payload={revealPayload}
        onClose={() => setRevealPayload(null)}
      />
    </section>
  );
}
