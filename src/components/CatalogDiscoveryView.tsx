import { RotateCcw, Search, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type {
  ReleaseStatus,
  VenueShow,
  VenueSummary,
} from '../types/seatmap';
import { ShowCard } from './ShowCard';

interface CatalogDiscoveryViewProps {
  shows: VenueShow[];
  venues?: VenueSummary[];
  selectedCity: string;
  initialGenre?: string;
  initialLanguage?: string;
  initialVenueId?: string;
  filterNonce?: number;
  onChangeCity: (city: string) => void;
  onSelectShow: (showId: string) => void;
}

const SECTION_HEADING = 'Movies & Multiplex Screenings';
const SECTION_DESCRIPTION =
  'Now showing and upcoming cinema releases across partner multiplexes, Laser IMAX auditoriums, and archival houses (demo schedule).';

function getPopularityScore(show: VenueShow): number {
  const reservedSeats = show.showtimes.reduce((sum, st) => {
    const cap = st.totalBookableSeats ?? 0;
    const open = st.availableSeats ?? cap;
    return sum + Math.max(0, cap - open);
  }, 0);
  return show.showtimes.length * 100 + reservedSeats;
}

export function CatalogDiscoveryView({
  shows,
  venues = [],
  selectedCity,
  initialGenre,
  initialLanguage,
  initialVenueId,
  filterNonce = 0,
  onChangeCity,
  onSelectShow,
}: CatalogDiscoveryViewProps) {
  const [query, setQuery] = useState('');
  const [selectedGenre, setSelectedGenre] = useState(initialGenre || 'all');
  const [selectedLanguage, setSelectedLanguage] = useState(initialLanguage || 'all');
  const [selectedVenueId, setSelectedVenueId] = useState(initialVenueId || 'all');
  const [selectedRating, setSelectedRating] = useState('all');
  const [selectedDateISO, setSelectedDateISO] = useState('all');
  const [selectedFormat, setSelectedFormat] = useState('all');
  const [selectedReleaseStatus, setSelectedReleaseStatus] = useState<
    'all' | ReleaseStatus
  >('all');
  const [sortBy, setSortBy] = useState<
    'featured' | 'popular' | 'price_asc' | 'earliest'
  >('featured');

  // Synchronize category defaults or incoming HomeView filter presets
  useEffect(() => {
    setQuery('');
    setSelectedGenre(initialGenre || 'all');
    setSelectedLanguage(initialLanguage || 'all');
    setSelectedVenueId(initialVenueId || 'all');
    setSelectedRating('all');
    setSelectedDateISO('all');
    setSelectedFormat('all');
    setSelectedReleaseStatus('all');
  }, [filterNonce, initialGenre, initialLanguage, initialVenueId]);

  const typeShows = useMemo(
    () => shows.filter((s) => s.bookingType === 'cinema'),
    [shows],
  );

  const cities = useMemo(() => {
    const set = new Set<string>();
    for (const s of typeShows) {
      set.add(s.city);
      for (const st of s.showtimes) {
        if (st.city) set.add(st.city);
      }
    }
    return [...set].sort();
  }, [typeShows]);

  const relevantVenues = useMemo(() => {
    const typeVenues = venues.filter((v) => v.bookingType === 'cinema');
    if (typeVenues.length > 0) return typeVenues;
    const map = new Map<string, { id: string; name: string; city: string }>();
    for (const s of typeShows) {
      if (!map.has(s.venueId)) {
        map.set(s.venueId, { id: s.venueId, name: s.venueName, city: s.city });
      }
      for (const st of s.showtimes) {
        if (st.venueId && st.venueName && !map.has(st.venueId)) {
          map.set(st.venueId, {
            id: st.venueId,
            name: st.venueName,
            city: st.city ?? s.city,
          });
        }
      }
    }
    return [...map.values()];
  }, [venues, typeShows]);

  const genres = useMemo(
    () => [...new Set(typeShows.map((s) => s.genre))].sort(),
    [typeShows],
  );

  const languages = useMemo(() => {
    const set = new Set<string>();
    for (const s of typeShows) {
      set.add(s.language);
      for (const st of s.showtimes) {
        if (st.language) set.add(st.language);
      }
    }
    return [...set].sort();
  }, [typeShows]);

  const ratings = useMemo(
    () => [...new Set(typeShows.map((s) => s.rating))].sort(),
    [typeShows],
  );

  const formats = useMemo(() => {
    const set = new Set<string>();
    for (const s of typeShows) {
      for (const st of s.showtimes) {
        if (st.format) set.add(st.format);
      }
    }
    return [...set].sort();
  }, [typeShows]);

  const dates = useMemo(() => {
    const map = new Map<string, string>();
    for (const show of typeShows) {
      for (const st of show.showtimes) {
        if (!map.has(st.dateISO)) map.set(st.dateISO, st.dateLabel);
      }
    }
    return [...map.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([dateISO, dateLabel]) => ({ dateISO, dateLabel }));
  }, [typeShows]);

  const searchSuggestions = useMemo(() => {
    const items: string[] = [];
    for (const f of ['Laser IMAX', 'Dolby Atmos', 'Dolby Vision']) {
      if (formats.includes(f)) items.push(f);
    }
    for (const l of ['Korean', 'Japanese', 'French']) {
      if (languages.includes(l)) items.push(l);
    }
    items.push('Denis Villeneuve');
    return items.slice(0, 6);
  }, [formats, languages]);

  const hasComingSoon = useMemo(
    () => typeShows.some((s) => s.releaseStatus === 'coming_soon'),
    [typeShows],
  );

  const filteredShows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = typeShows.filter((s) => {
      if (
        selectedReleaseStatus !== 'all' &&
        s.releaseStatus !== selectedReleaseStatus
      ) {
        return false;
      }
      if (selectedCity !== 'all') {
        const matchesCity =
          s.city === selectedCity ||
          s.showtimes.some((st) => (st.city ?? s.city) === selectedCity);
        if (!matchesCity) return false;
      }
      if (selectedVenueId !== 'all') {
        const matchesVenue =
          s.venueId === selectedVenueId ||
          s.showtimes.some((st) => (st.venueId ?? s.venueId) === selectedVenueId);
        if (!matchesVenue) return false;
      }
      if (selectedGenre !== 'all' && s.genre !== selectedGenre) return false;
      if (selectedRating !== 'all' && s.rating !== selectedRating) return false;
      if (selectedLanguage !== 'all') {
        const matchesLang =
          s.language === selectedLanguage ||
          s.showtimes.some((st) => (st.language ?? s.language) === selectedLanguage);
        if (!matchesLang) return false;
      }
      if (
        selectedFormat !== 'all' &&
        !s.showtimes.some((st) => st.format === selectedFormat)
      ) {
        return false;
      }
      if (
        selectedDateISO !== 'all' &&
        !s.showtimes.some((st) => st.dateISO === selectedDateISO)
      ) {
        return false;
      }
      if (q) {
        const showtimeText = s.showtimes
          .map(
            (st) =>
              `${st.venueName ?? ''} ${st.city ?? ''} ${st.format ?? ''} ${st.language ?? ''} ${st.auditoriumName}`,
          )
          .join(' ');
        const hay =
          `${s.title} ${s.director ?? ''} ${s.subtitle} ${s.genre} ${s.language} ${s.rating} ${s.venueName} ${s.city} ${showtimeText}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (sortBy === 'popular') {
      return [...list].sort(
        (a, b) => getPopularityScore(b) - getPopularityScore(a),
      );
    }
    if (sortBy === 'price_asc') {
      return [...list].sort((a, b) => a.standardPrice - b.standardPrice);
    }
    if (sortBy === 'earliest') {
      return [...list].sort((a, b) => {
        const dateA = a.showtimes[0]?.dateISO ?? '9999-99-99';
        const dateB = b.showtimes[0]?.dateISO ?? '9999-99-99';
        return dateA.localeCompare(dateB);
      });
    }
    return list;
  }, [
    typeShows,
    query,
    selectedCity,
    selectedVenueId,
    selectedGenre,
    selectedRating,
    selectedLanguage,
    selectedFormat,
    selectedDateISO,
    selectedReleaseStatus,
    sortBy,
  ]);

  const hasFilters =
    query.trim().length > 0 ||
    selectedCity !== 'all' ||
    selectedVenueId !== 'all' ||
    selectedGenre !== 'all' ||
    selectedRating !== 'all' ||
    selectedLanguage !== 'all' ||
    selectedFormat !== 'all' ||
    selectedDateISO !== 'all' ||
    selectedReleaseStatus !== 'all';

  const resetFilters = () => {
    setQuery('');
    onChangeCity('all');
    setSelectedVenueId('all');
    setSelectedGenre('all');
    setSelectedRating('all');
    setSelectedLanguage('all');
    setSelectedFormat('all');
    setSelectedDateISO('all');
    setSelectedReleaseStatus('all');
    setSortBy('featured');
  };

  return (
    <div className="flex-1 bg-[#07090E] text-slate-100">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10">
        <div className="pb-6 border-b border-white/[0.08] space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
                {SECTION_HEADING}
              </h1>
              <p className="mt-1.5 text-sm text-slate-400 max-w-2xl">
                {SECTION_DESCRIPTION}
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              {hasFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-400 hover:text-blue-300 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  Reset
                </button>
              )}
              <p className="text-xs font-mono tabular-nums text-slate-400">
                {filteredShows.length}{' '}
                {filteredShows.length === 1 ? 'listing' : 'listings'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[220px]">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search movie title, director, genre, language, or cinema..."
                aria-label={`Search ${SECTION_HEADING}`}
                className="w-full pl-9 pr-8 py-2 text-sm bg-[#0E131F] border border-white/[0.12] rounded-lg text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              {query.length > 0 && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            <select
              aria-label="Filter by city"
              value={selectedCity}
              onChange={(e) => onChangeCity(e.target.value)}
              className="px-3 py-2 text-sm bg-[#0E131F] border border-white/[0.12] rounded-lg text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
            >
              <option value="all">All Cities</option>
              {cities.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            {relevantVenues.length > 1 && (
              <select
                aria-label="Filter by cinema"
                value={selectedVenueId}
                onChange={(e) => setSelectedVenueId(e.target.value)}
                className="px-3 py-2 text-sm bg-[#0E131F] border border-white/[0.12] rounded-lg text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
              >
                <option value="all">All Cinemas</option>
                {relevantVenues.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} ({v.city.split(',')[0]})
                  </option>
                ))}
              </select>
            )}

            <select
              aria-label="Filter by genre"
              value={selectedGenre}
              onChange={(e) => setSelectedGenre(e.target.value)}
              className="px-3 py-2 text-sm bg-[#0E131F] border border-white/[0.12] rounded-lg text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
            >
              <option value="all">All Genres</option>
              {genres.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>

            {languages.length > 1 && (
              <select
                aria-label="Filter by language"
                value={selectedLanguage}
                onChange={(e) => setSelectedLanguage(e.target.value)}
                className="px-3 py-2 text-sm bg-[#0E131F] border border-white/[0.12] rounded-lg text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
              >
                <option value="all">All Languages</option>
                {languages.map((lang) => (
                  <option key={lang} value={lang}>
                    {lang}
                  </option>
                ))}
              </select>
            )}

            {ratings.length > 1 && (
              <select
                aria-label="Filter by certification rating"
                value={selectedRating}
                onChange={(e) => setSelectedRating(e.target.value)}
                className="px-3 py-2 text-sm bg-[#0E131F] border border-white/[0.12] rounded-lg text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
              >
                <option value="all">All Ratings</option>
                {ratings.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            )}

            {formats.length > 1 && (
              <select
                aria-label="Filter by format"
                value={selectedFormat}
                onChange={(e) => setSelectedFormat(e.target.value)}
                className="px-3 py-2 text-sm bg-[#0E131F] border border-white/[0.12] rounded-lg text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
              >
                <option value="all">All Formats</option>
                {formats.map((fmt) => (
                  <option key={fmt} value={fmt}>
                    {fmt}
                  </option>
                ))}
              </select>
            )}

            <select
              aria-label="Filter by date"
              value={selectedDateISO}
              onChange={(e) => setSelectedDateISO(e.target.value)}
              className="px-3 py-2 text-sm bg-[#0E131F] border border-white/[0.12] rounded-lg text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
            >
              <option value="all">All Dates</option>
              {dates.map((d) => (
                <option key={d.dateISO} value={d.dateISO}>
                  {d.dateLabel}
                </option>
              ))}
            </select>

            {hasComingSoon && (
              <select
                aria-label="Filter by release status"
                value={selectedReleaseStatus}
                onChange={(e) =>
                  setSelectedReleaseStatus(e.target.value as 'all' | ReleaseStatus)
                }
                className="px-3 py-2 text-sm bg-[#0E131F] border border-white/[0.12] rounded-lg text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
              >
                <option value="all">Now Showing & Upcoming</option>
                <option value="now_showing">Now Showing Only</option>
                <option value="coming_soon">Coming Soon</option>
              </select>
            )}

            <select
              aria-label="Sort listings"
              value={sortBy}
              onChange={(e) =>
                setSortBy(
                  e.target.value as 'featured' | 'popular' | 'price_asc' | 'earliest',
                )
              }
              className="px-3 py-2 text-sm bg-[#0E131F] border border-white/[0.12] rounded-lg text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
            >
              <option value="featured">Sort: Featured</option>
              <option value="popular">Popular (Showtimes & Booked)</option>
              <option value="price_asc">Price: Low to High</option>
              <option value="earliest">Earliest Date</option>
            </select>
          </div>

          {searchSuggestions.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-slate-500">Quick search:</span>
              {searchSuggestions.map((term) => (
                <button
                  key={term}
                  type="button"
                  onClick={() => setQuery(term)}
                  className="px-2.5 py-1 rounded-md bg-[#0E131F] border border-white/[0.08] text-slate-300 hover:text-white hover:border-blue-500/40 transition-colors cursor-pointer"
                >
                  {term}
                </button>
              ))}
            </div>
          )}
        </div>

        {filteredShows.length === 0 ? (
          <div className="mt-10 bg-[#0E131F] border border-white/[0.08] rounded-2xl p-12 text-center">
            <h2 className="font-display text-lg font-semibold text-white">
              No matching movies found
            </h2>
            <p className="mt-2 text-sm text-slate-400">
              Try adjusting your cinema, city, genre, language, rating, format, date, or search filter.
            </p>
            {hasFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="mt-5 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-500 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Reset Filters
              </button>
            )}
          </div>
        ) : (
          <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredShows.map((show) => (
              <ShowCard
                key={show.id}
                show={show}
                onSelectShow={onSelectShow}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
