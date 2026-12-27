interface SpinChestButtonProps {
  points: number;
  spinCost: number;
  onClick: () => void;
}

export function SpinChestButton({points, spinCost, onClick}: SpinChestButtonProps) {
  const canSpin = points >= spinCost;

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Buka Spin Gacha"
      title={`Spin Gacha (${points} Poin)`}
      className="group fixed right-2.5 sm:right-4 top-1/2 z-40 flex -translate-y-1/2 flex-col items-center select-none transition-transform duration-150 hover:scale-105 active:scale-95"
      style={{
        right: 'max(0.625rem, env(safe-area-inset-right, 0px))',
      }}
    >
      {/* Subtle radial glow halo (no CSS blur filter for 60fps mobile) */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute top-1/2 left-1/2 h-[88px] w-[88px] -translate-x-1/2 -translate-y-1/2 rounded-full ${
          canSpin
            ? 'bg-[radial-gradient(circle,rgba(251,191,36,0.38)_0%,rgba(249,115,22,0.14)_45%,transparent_72%)]'
            : 'bg-[radial-gradient(circle,rgba(249,115,22,0.22)_0%,transparent_70%)]'
        }`}
      />

      {/* TikTok-style Treasure Chest Vector (slightly larger) */}
      <div className="relative h-[68px] w-[68px] sm:h-[76px] sm:w-[76px]">
        <svg
          viewBox="0 0 80 80"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="h-full w-full"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="chestLidGrad" x1="12" y1="16" x2="68" y2="42" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#F59E0B" />
              <stop offset="45%" stopColor="#EA580C" />
              <stop offset="100%" stopColor="#9A3412" />
            </linearGradient>
            <linearGradient id="chestBodyGrad" x1="14" y1="40" x2="66" y2="68" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#B91C1C" />
              <stop offset="55%" stopColor="#7C2D12" />
              <stop offset="100%" stopColor="#431407" />
            </linearGradient>
            <linearGradient id="goldTrimGrad" x1="0" y1="0" x2="80" y2="80" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FEF08A" />
              <stop offset="40%" stopColor="#F59E0B" />
              <stop offset="100%" stopColor="#B45309" />
            </linearGradient>
            <linearGradient id="lockGrad" x1="34" y1="36" x2="46" y2="50" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFFBEB" />
              <stop offset="45%" stopColor="#FACC15" />
              <stop offset="100%" stopColor="#CA8A04" />
            </linearGradient>
          </defs>

          {/* Ground shadow ellipse */}
          <ellipse cx="40" cy="69" rx="26" ry="5" fill="#000000" fillOpacity="0.45" />

          {/* Glowing gold coins peeking from inside slight lid gap */}
          <ellipse cx="40" cy="39" rx="21" ry="4" fill="#FDE047" fillOpacity="0.95" />
          <circle cx="31" cy="37.5" r="3" fill="#FEF08A" />
          <circle cx="49" cy="37.5" r="3" fill="#FEF08A" />
          <circle cx="40" cy="36.5" r="3.5" fill="#FACC15" />

          {/* Chest Body */}
          <rect
            x="13"
            y="40"
            width="54"
            height="27"
            rx="6"
            fill="url(#chestBodyGrad)"
            stroke="url(#goldTrimGrad)"
            strokeWidth="3"
          />

          {/* Vertical gold side straps on body */}
          <rect x="21" y="41" width="5.5" height="25" rx="1.5" fill="url(#goldTrimGrad)" />
          <rect x="53.5" y="41" width="5.5" height="25" rx="1.5" fill="url(#goldTrimGrad)" />

          {/* Horizontal center ribbon glow */}
          <rect x="14.5" y="39" width="51" height="4" rx="1" fill="#FEF08A" fillOpacity="0.65" />

          {/* Chest Domed Lid */}
          <path
            d="M11 36C11 23.85 21.5 16 40 16C58.5 16 69 23.85 69 36V39.5C69 40.6 68.1 41.5 67 41.5H13C11.9 41.5 11 40.6 11 39.5V36Z"
            fill="url(#chestLidGrad)"
            stroke="url(#goldTrimGrad)"
            strokeWidth="3"
          />

          {/* Vertical gold straps on lid */}
          <path
            d="M21 19.5V41H26.5V18.2C24.5 18.5 22.6 19 21 19.5Z"
            fill="url(#goldTrimGrad)"
          />
          <path
            d="M53.5 18.2V41H59V19.5C57.4 19 55.5 18.5 53.5 18.2Z"
            fill="url(#goldTrimGrad)"
          />

          {/* Glossy highlight on domed lid */}
          <path
            d="M19 27C23 22 30 20 38 20"
            stroke="#FFFBEB"
            strokeOpacity="0.6"
            strokeWidth="2.4"
            strokeLinecap="round"
          />

          {/* Gold rivets */}
          <circle cx="23.75" cy="28" r="1.3" fill="#78350F" />
          <circle cx="56.25" cy="28" r="1.3" fill="#78350F" />
          <circle cx="23.75" cy="59" r="1.3" fill="#78350F" />
          <circle cx="56.25" cy="59" r="1.3" fill="#78350F" />

          {/* Center Emblem Lock */}
          <rect
            x="33"
            y="34"
            width="14"
            height="16"
            rx="4"
            fill="url(#lockGrad)"
            stroke="#92400E"
            strokeWidth="1.8"
          />
          <circle cx="40" cy="40.5" r="2.2" fill="#78350F" />
          <path d="M39 41.5H41L41.6 46H38.4L39 41.5Z" fill="#78350F" />

          {/* Sparkle stars */}
          <path
            d="M65 11L66.3 14.7L70 16L66.3 17.3L65 21L63.7 17.3L60 16L63.7 14.7L65 11Z"
            fill="#FEF08A"
            className="animate-pulse"
          />
          <path
            d="M14 14L14.9 16.4L17.3 17.3L14.9 18.2L14 20.6L13.1 18.2L10.7 17.3L13.1 16.4L14 14Z"
            fill="#FDE68A"
          />
        </svg>

        {/* Ready-to-spin indicator dot */}
        {canSpin && (
          <span
            aria-hidden="true"
            className="absolute right-1.5 top-1.5 h-3 w-3 rounded-full border-2 border-[#07070B] bg-emerald-400"
          />
        )}
      </div>

      {/* Compact SPIN Pill Label */}
      <span className="relative -mt-2 inline-flex items-center justify-center rounded-full border border-amber-200/70 bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 px-3 py-0.5 font-display text-[11px] font-extrabold tracking-wide text-white shadow-[0_3px_10px_rgba(0,0,0,0.5)]">
        SPIN
      </span>
    </button>
  );
}
