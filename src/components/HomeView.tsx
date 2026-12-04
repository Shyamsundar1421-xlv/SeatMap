import {
  ArrowRight,
  Film,
  Flame,
  Globe,
  MapPin,
  RefreshCw,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useMemo, useState } from 'react';
import { formatCurrency } from '../data/catalog';
import type { AppView, VenueShow } from '../types/seatmap';
import { MoviePoster } from './MoviePoster';
import { ShowCard } from './ShowCard';

export interface MovieFilterPreset {
  genre?: string;
  language?: string;
  venueId?: string;
}

interface HomeViewProps {
  shows: VenueShow[];
  selectedCity: string;
  loadingCatalog: boolean;
  catalogError: string | null;
  onChangeCity: (city: string) => void;
  onRetryCatalog: () => void;
  onNavigateView: (view: AppView) => void;
  onNavigateMoviesFiltered?: (preset: MovieFilterPreset) => void;
  onSelectShow: (showId: string) => void;
  onStartBooking: (params: {
    showId: string;
    showtimeId: string;
    seatCount: number;
  }) => void;
}

const HERO_IMAGE = '/src/assets/images/hero_cinema_auditorium_1796367120504.jpg';

export function HomeView({
  shows,
  selectedCity,
  loadingCatalog,
  catalogError,
  onChangeCity,
  onRetryCatalog,
  onNavigateView,
  onNavigateMoviesFiltered,
  onSelectShow,
  onStartBooking,
}: HomeViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const cities = useMemo(() => {
    const set = new Set<string>();
    for (const s of shows) {
      set.add(s.city);
      for (const st of s.showtimes) {
        if (st.city) set.add(st.city);
      }
    }
    return [...set].sort();
  }, [shows]);

  const visibleShows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return shows.filter((s) => {
      if (selectedCity !== 'all') {
        const matchesCity =
          s.city === selectedCity ||
          s.showtimes.some((st) => (st.city ?? s.city) === selectedCity);
        if (!matchesCity) return false;
      }
      if (q) {
        const showtimeText = s.showtimes
          .map(
            (st) =>
              `${st.venueName ?? ''} ${st.city ?? ''} ${st.format ?? ''} ${st.language ?? ''} ${st.auditoriumName}`,
          )
          .join(' ');
        const haystack =
          `${s.title} ${s.director ?? ''} ${s.subtitle} ${s.genre} ${s.language} ${s.rating} ${s.venueName} ${s.city} ${s.bookingTypeLabel} ${showtimeText}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [shows, selectedCity, searchQuery]);

  const featuredShow =
    visibleShows.find(
      (s) => s.id === 'cinema-dune-imax' && s.releaseStatus === 'now_showing',
    ) ??
    visibleShows.find(
      (s) => s.bookingType === 'cinema' && s.releaseStatus === 'now_showing',
    ) ??
    shows.find((s) => s.bookingType === 'cinema' && s.releaseStatus === 'now_showing') ??
    visibleShows[0] ??
    null;

  const nowShowingMovies = useMemo(
    () =>
      visibleShows.filter(
        (s) => s.bookingType === 'cinema' && s.releaseStatus === 'now_showing',
      ),
    [visibleShows],
  );

  const trendingMovies = useMemo(
    () =>
      visibleShows.filter(
        (s) =>
          s.bookingType === 'cinema' &&
          s.releaseStatus === 'now_showing' &&
          Boolean(s.trending),
      ),
    [visibleShows],
  );

  const comingSoonMovies = useMemo(
    () =>
      visibleShows.filter(
        (s) => s.bookingType === 'cinema' && s.releaseStatus === 'coming_soon',
      ),
    [visibleShows],
  );

  const genreStats = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of shows) {
      if (s.bookingType !== 'cinema') continue;
      counts.set(s.genre, (counts.get(s.genre) ?? 0) + 1);
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([genre, count]) => ({ genre, count }));
  }, [shows]);

  const languageStats = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const s of shows) {
      if (s.bookingType !== 'cinema') continue;
      if (!map.has(s.language)) map.set(s.language, new Set());
      map.get(s.language)!.add(s.id);
      for (const st of s.showtimes) {
        if (st.language) {
          if (!map.has(st.language)) map.set(st.language, new Set());
          map.get(st.language)!.add(s.id);
        }
      }
    }
    return [...map.entries()]
      .sort((a, b) => b[1].size - a[1].size)
      .map(([language, ids]) => ({
        language,
        count: ids.size,
      }));
  }, [shows]);

  const featuredVenueCount = useMemo(() => {
    if (!featuredShow) return 0;
    return new Set(featuredShow.showtimes.map((st) => st.venueId ?? featuredShow.venueId))
      .size;
  }, [featuredShow]);

  const hasSearchQuery = searchQuery.trim().length > 0;
  const hasActiveFilter = hasSearchQuery || selectedCity !== 'all';
  const displayedNowShowing = hasActiveFilter
    ? nowShowingMovies
    : nowShowingMovies.slice(0, 9);

  const triggerFilteredMovies = (preset: MovieFilterPreset) => {
    if (onNavigateMoviesFiltered) {
      onNavigateMoviesFiltered(preset);
    } else {
      onNavigateView('movies');
    }
  };

  return (
    <div className="flex-1 bg-[#07090E] text-slate-100">
      {/* Discovery Utility Strip: Search, City & Category Shortcuts */}
      <div className="bg-[#0B0E17] border-b border-white/[0.08]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1 min-w-0">
            <div className="relative flex-1 max-w-md min-w-0">
              <Search
                className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search movies, directors, genres, languages, or cinemas..."
                aria-label="Search movies"
                className="w-full pl-9 pr-9 py-2 text-sm bg-[#07090E] border border-white/[0.12] rounded-lg text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              {hasSearchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search query"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <MapPin className="w-4 h-4 text-blue-400 hidden sm:block" aria-hidden="true" />
              <select
                aria-label="Select city"
                value={selectedCity}
                onChange={(e) => onChangeCity(e.target.value)}
                className="w-full sm:w-auto px-3 py-2 text-xs sm:text-sm bg-[#07090E] border border-white/[0.12] rounded-lg text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
              >
                <option value="all">All Cities</option>
                {cities.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => onNavigateView('movies')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-200 bg-[#07090E] border border-white/[0.1] rounded-lg hover:text-white hover:border-white/25 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Film className="w-3.5 h-3.5 text-blue-400" aria-hidden="true" />
              <span>All Movies</span>
            </button>
            <span className="hidden xl:inline-block pl-2 text-[11px] font-mono text-slate-500 whitespace-nowrap">
              Demo Schedule & Seating
            </span>
          </div>
        </div>
      </div>

      {/* Featured Premiere Hero Banner */}
      {!hasSearchQuery && (
        <section className="relative overflow-hidden border-b border-white/[0.08]">
          <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
            {!heroImgFailed ? (
              <img
                src={HERO_IMAGE}
                alt=""
                loading="eager"
                fetchPriority="high"
                decoding="async"
                referrerPolicy="no-referrer"
                onError={() => setHeroImgFailed(true)}
                className="w-full h-full object-cover object-center opacity-35 scale-[1.02]"
              />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-[#0F172A] via-[#07090E] to-[#111827]" />
            )}
            <div className="absolute inset-0 bg-gradient-to-r from-[#07090E] via-[#07090E]/82 to-[#07090E]/55" />
            <div className="absolute inset-0 bg-gradient-to-t from-[#07090E] via-transparent to-[#07090E]/50" />
          </div>

          <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 py-10 sm:py-14">
            {catalogError ? (
              <div className="p-6 rounded-2xl bg-red-950/40 border border-red-500/40 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="font-display text-xl font-bold text-white">
                    Unable to load movies
                  </h1>
                  <p className="mt-1 text-sm text-red-200">{catalogError}</p>
                </div>
                <button
                  type="button"
                  onClick={onRetryCatalog}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-600 rounded-lg hover:bg-red-500 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  Retry Loading Catalog
                </button>
              </div>
            ) : loadingCatalog && !featuredShow ? (
              <div
                aria-busy="true"
                aria-label="Loading featured movie"
                className="grid grid-cols-1 md:grid-cols-12 gap-8 items-center py-4 animate-pulse"
              >
                <div className="md:col-span-8 space-y-4">
                  <div className="h-3.5 w-64 rounded bg-white/[0.08]" />
                  <div className="h-11 w-3/4 max-w-md rounded-lg bg-white/[0.1]" />
                  <div className="h-4 w-full max-w-xl rounded bg-white/[0.06]" />
                  <div className="h-4 w-2/3 max-w-lg rounded bg-white/[0.06]" />
                  <div className="pt-2 flex gap-3">
                    <div className="h-11 w-36 rounded-lg bg-blue-600/40" />
                    <div className="h-11 w-44 rounded-lg bg-white/[0.08]" />
                  </div>
                </div>
                <div className="hidden md:block md:col-span-4 justify-self-end">
                  <div className="w-[220px] lg:w-[250px] aspect-[3/4] rounded-2xl bg-white/[0.07] border border-white/[0.08]" />
                </div>
              </div>
            ) : featuredShow ? (
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                className="grid grid-cols-1 md:grid-cols-12 gap-8 items-center"
              >
                <div className="md:col-span-8 min-w-0">
                  <p className="text-xs font-medium tracking-wide text-blue-400">
                    Featured Movie · {featuredShow.genre} · {featuredShow.language} ·{' '}
                    {featuredShow.rating} · {featuredShow.durationLabel}
                  </p>
                  <h1
                    className="mt-2.5 font-display font-bold tracking-tight text-white text-balance"
                    style={{ fontSize: 'clamp(2.2rem, 4.3vw, 3.6rem)', lineHeight: 1.07 }}
                  >
                    {featuredShow.title}
                  </h1>
                  <p className="mt-3 text-sm sm:text-base text-slate-300 max-w-2xl leading-relaxed">
                    {featuredShow.description}
                  </p>
                  <p className="mt-4 text-xs sm:text-sm text-slate-300">
                    <span className="font-medium text-white">
                      {featuredVenueCount > 1
                        ? `Playing in ${featuredVenueCount} Cinemas (${featuredShow.showtimes.length} showtimes)`
                        : `${featuredShow.venueName} · ${featuredShow.city}`}
                    </span>{' '}
                    · Tickets from{' '}
                    <span className="font-mono tabular-nums font-semibold text-white">
                      {formatCurrency(
                        Math.min(
                          featuredShow.standardPrice,
                          ...featuredShow.showtimes.map(
                            (st) => st.standardPrice ?? featuredShow.standardPrice,
                          ),
                        ),
                      )}
                    </span>
                  </p>

                  <div className="mt-6 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => onSelectShow(featuredShow.id)}
                      className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-blue-600 rounded-lg shadow-[0_0_24px_rgba(37,99,235,0.45)] hover:bg-blue-500 active:scale-[0.98] transition-all whitespace-nowrap cursor-pointer"
                    >
                      <span>Book Tickets</span>
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </button>

                    {featuredShow.showtimes[0] && (
                      <button
                        type="button"
                        onClick={() =>
                          onStartBooking({
                            showId: featuredShow.id,
                            showtimeId: featuredShow.showtimes[0].id,
                            seatCount: 2,
                          })
                        }
                        className="px-4 py-3 text-sm font-medium text-slate-200 bg-[#0E131F]/90 border border-white/[0.14] rounded-lg hover:text-white hover:border-white/30 whitespace-nowrap cursor-pointer"
                      >
                        Quick Seat Map ({featuredShow.showtimes[0].timeLabel})
                      </button>
                    )}
                  </div>
                </div>

                <div className="hidden md:block md:col-span-4 justify-self-end">
                  <button
                    type="button"
                    onClick={() => onSelectShow(featuredShow.id)}
                    aria-label={`Open details for ${featuredShow.title}`}
                    className="block w-[220px] lg:w-[250px] aspect-[3/4] rounded-2xl overflow-hidden border border-white/[0.15] bg-[#0E131F] shadow-[0_24px_60px_-15px_rgba(0,0,0,0.85)] hover:border-blue-400/60 transition-colors cursor-pointer"
                  >
                    <MoviePoster show={featuredShow} priority="high" />
                  </button>
                </div>
              </motion.div>
            ) : null}
          </div>
        </section>
      )}

      {/* Main Content */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-12">
        {hasActiveFilter && (
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/[0.08]">
            <p className="text-sm text-slate-300">
              Showing{' '}
              <span className="font-mono tabular-nums font-semibold text-white">
                {visibleShows.length}
              </span>{' '}
              {visibleShows.length === 1 ? 'listing' : 'listings'}
              {selectedCity !== 'all' ? ` in ${selectedCity}` : ''}
              {hasSearchQuery ? ` matching “${searchQuery.trim()}”` : ''}
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                onChangeCity('all');
              }}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-400 hover:text-blue-300 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Reset Filters
            </button>
          </div>
        )}

        {loadingCatalog && shows.length === 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 animate-pulse">
            {[0, 1, 2].map((idx) => (
              <div
                key={idx}
                className="bg-[#0E131F] border border-white/[0.08] rounded-2xl overflow-hidden"
              >
                <div className="aspect-[3/4] bg-white/[0.05]" />
                <div className="p-5 space-y-3">
                  <div className="h-3 w-28 rounded bg-white/[0.08]" />
                  <div className="h-5 w-48 rounded bg-white/[0.1]" />
                  <div className="h-3 w-40 rounded bg-white/[0.06]" />
                </div>
              </div>
            ))}
          </div>
        ) : visibleShows.length === 0 ? (
          <div className="bg-[#0E131F] border border-white/[0.08] rounded-2xl p-12 text-center">
            <h2 className="font-display text-lg font-semibold text-white">
              No movies match your search
            </h2>
            <p className="mt-2 text-sm text-slate-400">
              Reset your search query or city filter, or jump into a popular format or language below.
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
              {['Laser IMAX', 'Korean', 'Japanese', 'Denis Villeneuve'].map((term) => (
                <button
                  key={term}
                  type="button"
                  onClick={() => setSearchQuery(term)}
                  className="px-3 py-1.5 text-xs bg-[#07090E] border border-white/[0.12] rounded-lg text-slate-200 hover:border-blue-500/50 cursor-pointer"
                >
                  Try “{term}”
                </button>
              ))}
            </div>
            {hasActiveFilter && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  onChangeCity('all');
                }}
                className="mt-5 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-500 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Show All Locations & Titles
              </button>
            )}
          </div>
        ) : (
          <>
            {/* 1. Now Showing in Cinemas */}
            {displayedNowShowing.length > 0 && (
              <section aria-label="Now Showing in Cinemas">
                <div className="flex items-end justify-between gap-4 mb-5">
                  <div>
                    <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
                      Now Showing in Cinemas
                    </h2>
                    <p className="mt-1 text-xs sm:text-sm text-slate-400">
                      Reserve seats across multi-screen multiplexes and repertory cinema halls (demo showtimes).
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigateView('movies')}
                    className="inline-flex items-center gap-1 text-xs sm:text-sm font-medium text-blue-400 hover:text-blue-300 whitespace-nowrap cursor-pointer"
                  >
                    <span>All Movies ({nowShowingMovies.length})</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                  {displayedNowShowing.map((show) => (
                    <ShowCard
                      key={show.id}
                      show={show}
                      onSelectShow={onSelectShow}
                    />
                  ))}
                </div>
              </section>
            )}

            {/* 2. Trending Movies */}
            {!hasActiveFilter && trendingMovies.length > 0 && (
              <section aria-label="Trending Movies" className="pt-4 border-t border-white/[0.08]">
                <div className="flex items-end justify-between gap-4 mb-5">
                  <div>
                    <p className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-400">
                      <Flame className="w-3.5 h-3.5" aria-hidden="true" />
                      Featured Screenings
                    </p>
                    <h2 className="mt-1 font-display text-xl sm:text-2xl font-bold text-white">
                      Trending Movies
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigateView('movies')}
                    className="inline-flex items-center gap-1 text-xs sm:text-sm font-medium text-blue-400 hover:text-blue-300 whitespace-nowrap cursor-pointer"
                  >
                    <span>Explore Formats</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                  {trendingMovies.slice(0, 6).map((show) => (
                    <ShowCard
                      key={`trending-${show.id}`}
                      show={show}
                      onSelectShow={onSelectShow}
                    />
                  ))}
                </div>
              </section>
            )}

            {/* 4. Browse by Genre & Browse by Language */}
            {!hasActiveFilter && (genreStats.length > 0 || languageStats.length > 0) && (
              <section
                aria-label="Browse by genre and language"
                className="pt-4 border-t border-white/[0.08] grid grid-cols-1 lg:grid-cols-2 gap-6"
              >
                <div className="bg-[#0E131F] border border-white/[0.08] rounded-2xl p-6">
                  <div className="flex items-center justify-between gap-3 mb-4">
                    <div className="flex items-center gap-2">
                      <Film className="w-4 h-4 text-blue-400" aria-hidden="true" />
                      <h2 className="font-display text-lg font-bold text-white">
                        Browse by Genre
                      </h2>
                    </div>
                    <span className="text-xs text-slate-400">
                      {genreStats.length} genres
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {genreStats.map(({ genre, count }) => (
                      <button
                        key={genre}
                        type="button"
                        onClick={() => triggerFilteredMovies({ genre })}
                        className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs sm:text-sm bg-[#07090E] border border-white/[0.09] rounded-lg text-slate-200 hover:border-blue-500/50 hover:text-white transition-colors cursor-pointer"
                      >
                        <span className="font-medium truncate">{genre}</span>
                        <span className="font-mono text-[11px] text-slate-400 shrink-0">
                          {count} {count === 1 ? 'film' : 'films'}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="bg-[#0E131F] border border-white/[0.08] rounded-2xl p-6">
                  <div className="flex items-center justify-between gap-3 mb-4">
                    <div className="flex items-center gap-2">
                      <Globe className="w-4 h-4 text-blue-400" aria-hidden="true" />
                      <h2 className="font-display text-lg font-bold text-white">
                        Browse by Language
                      </h2>
                    </div>
                    <span className="text-xs text-slate-400">
                      {languageStats.length} languages
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {languageStats.map(({ language, count }) => (
                      <button
                        key={language}
                        type="button"
                        onClick={() => triggerFilteredMovies({ language })}
                        className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs sm:text-sm bg-[#07090E] border border-white/[0.09] rounded-lg text-slate-200 hover:border-blue-500/50 hover:text-white transition-colors cursor-pointer"
                      >
                        <span className="font-medium truncate">{language}</span>
                        <span className="font-mono text-[11px] text-slate-400 shrink-0">
                          {count} {count === 1 ? 'film' : 'films'}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </section>
            )}

            {/* 4. Coming Soon */}
            {comingSoonMovies.length > 0 && (
              <section aria-label="Coming Soon" className="pt-4 border-t border-white/[0.08]">
                <div className="flex items-end justify-between gap-4 mb-5">
                  <div>
                    <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
                      Coming Soon
                    </h2>
                    <p className="mt-1 text-xs sm:text-sm text-slate-400">
                      Upcoming cinema retrospectives in our catalogue — screening dates and seat maps are marked Schedule TBA until published.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                  {comingSoonMovies.map((show) => (
                    <ShowCard
                      key={show.id}
                      show={show}
                      onSelectShow={onSelectShow}
                    />
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}
