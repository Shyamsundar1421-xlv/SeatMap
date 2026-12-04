import { useState } from 'react';
import type { PosterPalette, VenueShow } from '../types/seatmap';

interface MoviePosterProps {
  show: Pick<
    VenueShow,
    | 'id'
    | 'title'
    | 'bookingTypeLabel'
    | 'genre'
    | 'rating'
    | 'releaseYear'
    | 'director'
    | 'posterUrl'
    | 'posterPalette'
  >;
  priority?: 'high' | 'auto';
  className?: string;
  compact?: boolean;
}

const PALETTE_STYLES: Record<
  PosterPalette,
  { bg: string; glow: string; stroke: string; accent: string }
> = {
  cobalt: {
    bg: 'from-[#0F244A] via-[#0B1222] to-[#07090E]',
    glow: 'rgba(59, 130, 246, 0.28)',
    stroke: '#60A5FA',
    accent: 'text-blue-300',
  },
  amber: {
    bg: 'from-[#422006] via-[#1C120B] to-[#07090E]',
    glow: 'rgba(245, 158, 11, 0.26)',
    stroke: '#FBBF24',
    accent: 'text-amber-300',
  },
  crimson: {
    bg: 'from-[#450A1A] via-[#1C0B13] to-[#07090E]',
    glow: 'rgba(244, 63, 94, 0.24)',
    stroke: '#FB7185',
    accent: 'text-rose-300',
  },
  emerald: {
    bg: 'from-[#063428] via-[#0B1B17] to-[#07090E]',
    glow: 'rgba(16, 185, 129, 0.24)',
    stroke: '#34D399',
    accent: 'text-emerald-300',
  },
  indigo: {
    bg: 'from-[#221A4F] via-[#111229] to-[#07090E]',
    glow: 'rgba(129, 140, 248, 0.26)',
    stroke: '#A5B4FC',
    accent: 'text-indigo-300',
  },
  teal: {
    bg: 'from-[#0A3038] via-[#0B1920] to-[#07090E]',
    glow: 'rgba(45, 212, 191, 0.25)',
    stroke: '#5EEAD4',
    accent: 'text-teal-300',
  },
};

export function MoviePoster({
  show,
  priority = 'auto',
  className = '',
  compact = false,
}: MoviePosterProps) {
  const [imgFailed, setImgFailed] = useState(false);

  if (!imgFailed && show.posterUrl) {
    return (
      <img
        src={show.posterUrl}
        alt={`${show.title} poster`}
        loading={priority === 'high' ? 'eager' : 'lazy'}
        fetchPriority={priority === 'high' ? 'high' : 'auto'}
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`w-full h-full object-cover object-center ${className}`}
      />
    );
  }

  const palette = PALETTE_STYLES[show.posterPalette ?? 'cobalt'];

  return (
    <div
      className={`relative w-full h-full overflow-hidden bg-gradient-to-br ${palette.bg} flex flex-col justify-between ${
        compact ? 'p-3.5 pb-10' : 'p-5 pb-12'
      } ${className}`}
    >
      {/* Subtle bespoke geometric cinema aperture artwork */}
      <svg
        viewBox="0 0 240 320"
        aria-hidden="true"
        className="absolute inset-0 w-full h-full pointer-events-none opacity-45"
        preserveAspectRatio="xMidYMid slice"
      >
        <defs>
          <radialGradient id={`glow-${show.id}`} cx="62%" cy="32%" r="60%">
            <stop offset="0%" stopColor={palette.glow} />
            <stop offset="100%" stopColor="transparent" />
          </radialGradient>
        </defs>
        <rect width="240" height="320" fill={`url(#glow-${show.id})`} />
        <circle
          cx="148"
          cy="104"
          r="76"
          fill="none"
          stroke={palette.stroke}
          strokeOpacity="0.22"
          strokeWidth="1"
        />
        <circle
          cx="148"
          cy="104"
          r="52"
          fill="none"
          stroke={palette.stroke}
          strokeOpacity="0.3"
          strokeDasharray="4 6"
          strokeWidth="1"
        />
        <line
          x1="20"
          y1="24"
          x2="220"
          y2="24"
          stroke="#FFFFFF"
          strokeOpacity="0.12"
          strokeWidth="1"
        />
        <rect
          x="20"
          y="34"
          width="14"
          height="10"
          rx="1.5"
          fill="none"
          stroke="#FFFFFF"
          strokeOpacity="0.16"
        />
        <rect
          x="40"
          y="34"
          width="14"
          height="10"
          rx="1.5"
          fill="none"
          stroke="#FFFFFF"
          strokeOpacity="0.16"
        />
      </svg>

      <div className="relative z-10 flex items-center justify-between gap-2 text-[11px] font-mono text-slate-300">
        <span className={palette.accent}>{show.genre.split('/')[0]?.trim()}</span>
        {show.releaseYear && <span className="text-slate-400">{show.releaseYear}</span>}
      </div>

      <div className="relative z-10 mt-auto">
        {show.director && (
          <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-slate-300/90 truncate">
            {show.director}
          </p>
        )}
        <p
          className={`mt-1.5 font-display font-bold tracking-tight text-white text-balance leading-[1.1] ${
            compact ? 'text-base' : 'text-xl sm:text-2xl'
          }`}
        >
          {show.title}
        </p>
      </div>
    </div>
  );
}
