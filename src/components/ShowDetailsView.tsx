import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Calendar,
  CalendarClock,
  Clock,
  Film,
  MapPin,
  Minus,
  Plus,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { formatCurrency } from '../data/catalog';
import type { ShowtimeOption, VenueShow } from '../types/seatmap';
import { MoviePoster } from './MoviePoster';
import { ShowCard } from './ShowCard';

interface ShowDetailsViewProps {
  show: VenueShow;
  allShows?: VenueShow[];
  initialShowtimeId?: string;
  initialVenueId?: string;
  initialSeatCount: number;
  onBack: () => void;
  onSelectSimilarShow?: (showId: string) => void;
  onBookSeats: (params: {
    showId: string;
    showtimeId: string;
    seatCount: number;
  }) => void;
}

export function ShowDetailsView({
  show,
  allShows = [],
  initialShowtimeId,
  initialVenueId,
  initialSeatCount,
  onBack,
  onSelectSimilarShow,
  onBookSeats,
}: ShowDetailsViewProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const isComingSoon =
    show.releaseStatus === 'coming_soon' || show.showtimes.length === 0;

  const initialShowtime =
    show.showtimes.find((st) => st.id === initialShowtimeId) ?? show.showtimes[0];

  const [selectedVenueId, setSelectedVenueId] = useState<string>(
    initialVenueId &&
      show.showtimes.some((st) => (st.venueId ?? show.venueId) === initialVenueId)
      ? initialVenueId
      : 'all',
  );
  const [selectedDateISO, setSelectedDateISO] = useState<string>(
    initialShowtime?.dateISO ?? '',
  );
  const [selectedFormat, setSelectedFormat] = useState<string>('all');
  const [selectedShowtimeId, setSelectedShowtimeId] = useState<string>(
    initialShowtime?.id ?? '',
  );
  const [seatCount, setSeatCount] = useState<number>(
    Math.max(1, Math.min(8, initialSeatCount || 2)),
  );

  // Keep selections synchronized when returning to details or switching shows
  useEffect(() => {
    const validVenue =
      initialVenueId &&
      show.showtimes.some((st) => (st.venueId ?? show.venueId) === initialVenueId)
        ? initialVenueId
        : 'all';
    const target =
      show.showtimes.find((st) => st.id === initialShowtimeId) ??
      (validVenue !== 'all'
        ? show.showtimes.find((st) => (st.venueId ?? show.venueId) === validVenue)
        : undefined) ??
      show.showtimes[0];

    setImgFailed(false);
    setSelectedVenueId(validVenue);
    setSelectedFormat('all');
    setSelectedDateISO(target?.dateISO ?? '');
    setSelectedShowtimeId(target?.id ?? '');
    setSeatCount(Math.max(1, Math.min(8, initialSeatCount || 2)));
  }, [show.id, show.venueId, show.showtimes, initialShowtimeId, initialVenueId, initialSeatCount]);

  // Distinct cinemas screening this movie
  const venues = useMemo(() => {
    const map = new Map<string, { id: string; name: string; city: string }>();
    for (const st of show.showtimes) {
      const vid = st.venueId ?? show.venueId;
      if (!map.has(vid)) {
        map.set(vid, {
          id: vid,
          name: st.venueName ?? show.venueName,
          city: st.city ?? show.city,
        });
      }
    }
    return [...map.values()];
  }, [show]);

  const formats = useMemo(
    () => [
      ...new Set(
        show.showtimes
          .map((st) => st.format)
          .filter((f): f is string => Boolean(f && f.trim())),
      ),
    ],
    [show.showtimes],
  );

  const showtimesMatchingVenue = useMemo(() => {
    return show.showtimes.filter((st) => {
      const vid = st.venueId ?? show.venueId;
      if (selectedVenueId !== 'all' && vid !== selectedVenueId) return false;
      if (selectedFormat !== 'all' && st.format !== selectedFormat) return false;
      return true;
    });
  }, [show, selectedVenueId, selectedFormat]);

  const dates = useMemo(() => {
    const map = new Map<string, string>();
    for (const st of showtimesMatchingVenue) {
      if (!map.has(st.dateISO)) map.set(st.dateISO, st.dateLabel);
    }
    return [...map.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([dateISO, dateLabel]) => ({ dateISO, dateLabel }));
  }, [showtimesMatchingVenue]);

  const activeDateISO = dates.some((d) => d.dateISO === selectedDateISO)
    ? selectedDateISO
    : dates[0]?.dateISO ?? '';

  const showtimesForDate = useMemo(
    () => showtimesMatchingVenue.filter((st) => st.dateISO === activeDateISO),
    [showtimesMatchingVenue, activeDateISO],
  );

  const groupedByCinema = useMemo(() => {
    const groups = new Map<
      string,
      { venueId: string; venueName: string; city: string; showtimes: ShowtimeOption[] }
    >();
    for (const st of showtimesForDate) {
      const vid = st.venueId ?? show.venueId;
      const vName = st.venueName ?? show.venueName;
      const vCity = st.city ?? show.city;
      if (!groups.has(vid)) {
        groups.set(vid, {
          venueId: vid,
          venueName: vName,
          city: vCity,
          showtimes: [],
        });
      }
      groups.get(vid)!.showtimes.push(st);
    }
    return [...groups.values()];
  }, [showtimesForDate, show.venueId, show.venueName, show.city]);

  const activeShowtime =
    showtimesForDate.find((st) => st.id === selectedShowtimeId) ??
    showtimesForDate[0] ??
    showtimesMatchingVenue[0] ??
    show.showtimes[0];

  const similarShows = useMemo(() => {
    if (allShows.length === 0) return [];
    const currentTokens = new Set(
      show.genre
        .toLowerCase()
        .split(/[/,&]+/)
        .map((t) => t.trim())
        .filter(Boolean),
    );
    return allShows
      .filter((other) => other.id !== show.id && other.bookingType === show.bookingType)
      .map((other) => {
        const otherTokens = other.genre
          .toLowerCase()
          .split(/[/,&]+/)
          .map((t) => t.trim())
          .filter(Boolean);
        let score = 0;
        for (const tok of otherTokens) {
          if (currentTokens.has(tok)) score += 3;
        }
        if (other.language === show.language) score += 2;
        if (other.director && show.director && other.director === show.director) {
          score += 2;
        }
        if (other.releaseStatus === 'now_showing') score += 1;
        return { other, score };
      })
      .filter((entry) => entry.score > 1)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3)
      .map((entry) => entry.other);
  }, [allShows, show]);

  const handleVenueSelect = (venueId: string) => {
    setSelectedVenueId(venueId);
    const matching = show.showtimes.filter((st) => {
      const vid = st.venueId ?? show.venueId;
      if (venueId !== 'all' && vid !== venueId) return false;
      if (selectedFormat !== 'all' && st.format !== selectedFormat) return false;
      return true;
    });
    if (matching[0] && !matching.some((st) => st.id === selectedShowtimeId)) {
      setSelectedDateISO(matching[0].dateISO);
      setSelectedShowtimeId(matching[0].id);
    }
  };

  const handleFormatSelect = (fmt: string) => {
    setSelectedFormat(fmt);
    const matching = show.showtimes.filter((st) => {
      const vid = st.venueId ?? show.venueId;
      if (selectedVenueId !== 'all' && vid !== selectedVenueId) return false;
      if (fmt !== 'all' && st.format !== fmt) return false;
      return true;
    });
    if (matching[0] && !matching.some((st) => st.id === selectedShowtimeId)) {
      setSelectedDateISO(matching[0].dateISO);
      setSelectedShowtimeId(matching[0].id);
    }
  };

  const handleDateSelect = (dateISO: string) => {
    setSelectedDateISO(dateISO);
    const first = showtimesMatchingVenue.find((st) => st.dateISO === dateISO);
    if (first) setSelectedShowtimeId(first.id);
  };

  const activeRows = activeShowtime?.rows ?? show.rows;
  const activeSeatsPerRow = activeShowtime?.seatsPerRow ?? show.seatsPerRow;
  const activeVenueName = activeShowtime?.venueName ?? show.venueName;
  const activeStdPrice = activeShowtime?.standardPrice ?? show.standardPrice;
  const activePremPrice = activeShowtime?.premiumPrice ?? show.premiumPrice;
  const activeAccPrice = activeShowtime?.accessiblePrice ?? show.accessiblePrice;
  const activeShowtimeAvailable = activeShowtime?.availableSeats ?? 0;
  const isSoldOut = Boolean(activeShowtime) && activeShowtimeAvailable === 0;

  return (
    <div className="flex-1 bg-[#07090E] text-slate-100">
      {/* Atmospheric Backdrop Header */}
      <section className="relative overflow-hidden border-b border-white/[0.08]">
        <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
          {!imgFailed && show.posterUrl ? (
            <img
              src={show.posterUrl}
              alt=""
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover object-center opacity-20 blur-2xl scale-110"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-[#0F172A] via-[#07090E] to-[#111827]" />
          )}
          <div className="absolute inset-0 bg-gradient-to-b from-[#07090E]/75 via-[#07090E]/85 to-[#07090E]" />
        </div>

        <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 hover:text-white cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            Back to Browse
          </button>

          <div className="mt-6 grid grid-cols-1 md:grid-cols-12 gap-8 items-start">
            <div className="md:col-span-4 lg:col-span-3">
              <div className="aspect-[3/4] w-full max-w-[260px] rounded-2xl overflow-hidden border border-white/[0.12] bg-[#0E131F] shadow-[0_24px_60px_-15px_rgba(0,0,0,0.85)]">
                <MoviePoster show={show} priority="high" />
              </div>
            </div>

            <div className="md:col-span-8 lg:col-span-9 min-w-0">
              <p className="text-xs font-medium text-blue-400">
                {show.bookingTypeLabel} · {show.genre} · {show.language} ·{' '}
                {show.rating}
                {show.releaseYear ? ` · ${show.releaseYear}` : ''}
                {isComingSoon ? ' · Coming Soon' : ''}
              </p>
              <h1 className="mt-2 font-display text-3xl sm:text-4xl font-bold tracking-tight text-white text-balance">
                {show.title}
              </h1>
              <p className="mt-2 text-sm text-slate-300 font-medium">
                {show.director ? `Directed by ${show.director} · ` : ''}
                {show.subtitle}
              </p>
              <p className="mt-4 text-sm sm:text-base text-slate-300 leading-relaxed max-w-3xl">
                {show.description}
              </p>

              <dl className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-4 pt-5 border-t border-white/[0.08] text-xs">
                <div>
                  <dt className="text-slate-400">
                    {venues.length > 1 ? 'Screening Cinemas' : 'Cinema & City'}
                  </dt>
                  <dd className="mt-1 flex items-center gap-1.5 font-medium text-white">
                    <MapPin className="w-3.5 h-3.5 text-blue-400 shrink-0" aria-hidden="true" />
                    <span>
                      {venues.length > 1
                        ? venues.map((v) => `${v.name} (${v.city.split(',')[0]})`).join(' · ')
                        : `${show.venueName} · ${show.city}`}
                    </span>
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-400">Runtime & Amenities</dt>
                  <dd className="mt-1 flex items-center gap-1.5 font-medium text-white">
                    <Clock className="w-3.5 h-3.5 text-blue-400 shrink-0" aria-hidden="true" />
                    <span>{show.durationLabel} · {show.amenities.join(' · ')}</span>
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-400">
                    {isComingSoon ? 'Planned Auditorium' : 'Selected Screen Pricing'}
                  </dt>
                  <dd className="mt-1 font-mono tabular-nums font-medium text-white">
                    {isComingSoon
                      ? 'Schedule & pricing TBA'
                      : `Standard ${formatCurrency(activeStdPrice)} · Premium ${formatCurrency(activePremPrice)} · Accessible ${formatCurrency(activeAccPrice)}`}
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </div>
      </section>

      {/* Cinema, Date, Format, Showtime & Quantity Panel */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-12">
        {isComingSoon ? (
          <div className="bg-[#0E131F] border border-white/[0.1] rounded-2xl p-8 text-center">
            <div className="inline-flex items-center justify-center w-11 h-11 rounded-full bg-amber-500/15 border border-amber-400/30 text-amber-300">
              <CalendarClock className="w-5 h-5" aria-hidden="true" />
            </div>
            <h2 className="mt-4 font-display text-xl font-bold text-white">
              {show.scheduleNote ?? 'Upcoming Screening · Schedule TBA'}
            </h2>
            <p className="mt-2 text-sm text-slate-400 max-w-xl mx-auto">
              Show dates, auditorium assignments, and reserved seat inventories have not been published yet for this title. Browse our Now Showing catalogue to book open screenings today.
            </p>
            <button
              type="button"
              onClick={onBack}
              className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-500 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              Browse Now Showing
            </button>
          </div>
        ) : (
          <div className="bg-[#0E131F] border border-white/[0.1] rounded-2xl p-6 sm:p-8 shadow-[0_20px_50px_-20px_rgba(0,0,0,0.8)]">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-6 border-b border-white/[0.08]">
              <div>
                <h2 className="font-display text-xl font-bold text-white">
                  Select Cinema, Date, Format & Showtime
                </h2>
                <p className="mt-1 text-xs text-slate-400">
                  Demo Schedule · Selected screen: {activeRows.length} rows ({activeRows[0]}–{activeRows[activeRows.length - 1]}) × {activeSeatsPerRow} seats ({activeRows.length * activeSeatsPerRow} total seats)
                </p>
              </div>

              <div className="flex items-center border border-white/[0.12] bg-[#07090E] rounded-lg overflow-hidden w-fit">
                <span className="px-3.5 text-xs text-slate-300 whitespace-nowrap">
                  Tickets
                </span>
                <button
                  type="button"
                  aria-label="Decrease ticket count"
                  disabled={seatCount <= 1}
                  onClick={() => setSeatCount((c) => Math.max(1, c - 1))}
                  className="p-2.5 text-slate-200 hover:bg-white/[0.06] disabled:opacity-40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                >
                  <Minus className="w-4 h-4" aria-hidden="true" />
                </button>
                <span className="px-3 text-sm font-mono tabular-nums font-semibold text-white">
                  {seatCount}
                </span>
                <button
                  type="button"
                  aria-label="Increase ticket count"
                  disabled={seatCount >= 8}
                  onClick={() => setSeatCount((c) => Math.min(8, c + 1))}
                  className="p-2.5 text-slate-200 hover:bg-white/[0.06] disabled:opacity-40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="mt-6 space-y-6">
              {/* Cinema / Venue Location Selection */}
              <div>
                <p className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 mb-3">
                  <Building2 className="w-3.5 h-3.5 text-blue-400" aria-hidden="true" />
                  Cinema Location
                </p>
                <div className="flex flex-wrap items-center gap-2.5">
                  {venues.length > 1 && (
                    <button
                      type="button"
                      aria-pressed={selectedVenueId === 'all'}
                      onClick={() => handleVenueSelect('all')}
                      className={`px-4 py-2.5 text-xs sm:text-sm font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                        selectedVenueId === 'all'
                          ? 'bg-blue-600 border-blue-400 text-white'
                          : 'bg-[#07090E] border-white/[0.12] text-slate-300 hover:text-white hover:border-white/30'
                      }`}
                    >
                      All Cinemas ({venues.length})
                    </button>
                  )}
                  {venues.map((v) => {
                    const isSelected =
                      selectedVenueId === v.id ||
                      (venues.length === 1 && selectedVenueId === 'all');
                    return (
                      <button
                        key={v.id}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => handleVenueSelect(v.id)}
                        className={`px-4 py-2.5 text-xs sm:text-sm font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                          isSelected
                            ? 'bg-blue-600 border-blue-400 text-white'
                            : 'bg-[#07090E] border-white/[0.12] text-slate-300 hover:text-white hover:border-white/30'
                        }`}
                      >
                        {v.name} · {v.city.split(',')[0]}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Format / Edition Filter when multiple formats exist */}
              {formats.length > 1 && (
                <div>
                  <p className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 mb-3">
                    <Film className="w-3.5 h-3.5 text-blue-400" aria-hidden="true" />
                    Format & Language Option
                  </p>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      aria-pressed={selectedFormat === 'all'}
                      onClick={() => handleFormatSelect('all')}
                      className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                        selectedFormat === 'all'
                          ? 'bg-blue-600 border-blue-400 text-white'
                          : 'bg-[#07090E] border-white/[0.12] text-slate-300 hover:text-white hover:border-white/30'
                      }`}
                    >
                      All Formats
                    </button>
                    {formats.map((fmt) => (
                      <button
                        key={fmt}
                        type="button"
                        aria-pressed={selectedFormat === fmt}
                        onClick={() => handleFormatSelect(fmt)}
                        className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                          selectedFormat === fmt
                            ? 'bg-blue-600 border-blue-400 text-white'
                            : 'bg-[#07090E] border-white/[0.12] text-slate-300 hover:text-white hover:border-white/30'
                        }`}
                      >
                        {fmt}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <p className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 mb-3">
                  <Calendar className="w-3.5 h-3.5 text-blue-400" aria-hidden="true" />
                  Date
                </p>
                <div className="flex flex-wrap gap-2.5">
                  {dates.map((d) => (
                    <button
                      key={d.dateISO}
                      type="button"
                      aria-pressed={activeDateISO === d.dateISO}
                      onClick={() => handleDateSelect(d.dateISO)}
                      className={`px-4 py-2.5 text-xs sm:text-sm font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                        activeDateISO === d.dateISO
                          ? 'bg-blue-600 border-blue-400 text-white'
                          : 'bg-[#07090E] border-white/[0.12] text-slate-300 hover:text-white hover:border-white/30'
                      }`}
                    >
                      {d.dateLabel}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="text-xs font-medium text-slate-300 mb-3">
                  Available Showtimes {selectedVenueId !== 'all' ? `at ${activeVenueName}` : 'Grouped by Cinema'}
                </p>
                {groupedByCinema.length === 0 ? (
                  <p className="text-xs text-slate-400 p-4 rounded-xl bg-[#07090E] border border-white/[0.08]">
                    No showtimes match the selected format on this date. Switch format or date above.
                  </p>
                ) : (
                  <div className="space-y-5">
                    {groupedByCinema.map((group) => (
                      <div
                        key={group.venueId}
                        className="p-4 rounded-xl bg-[#07090E]/70 border border-white/[0.07]"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                          <p className="text-xs sm:text-sm font-semibold text-white">
                            {group.venueName}
                          </p>
                          <p className="text-xs text-slate-400">{group.city}</p>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                          {group.showtimes.map((st) => {
                            const selected = activeShowtime?.id === st.id;
                            const capacity =
                              st.totalBookableSeats ??
                              (st.rows && st.seatsPerRow
                                ? st.rows.length * st.seatsPerRow
                                : 0);
                            const available = st.availableSeats ?? capacity;
                            const soldOut = available === 0;
                            const stStdPrice = st.standardPrice ?? show.standardPrice;
                            return (
                              <button
                                key={st.id}
                                type="button"
                                disabled={soldOut}
                                aria-pressed={selected}
                                onClick={() => setSelectedShowtimeId(st.id)}
                                className={`p-4 rounded-xl border text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                                  soldOut
                                    ? 'bg-[#0E131F] border-white/[0.06] text-slate-400 opacity-60 cursor-not-allowed'
                                    : selected
                                      ? 'bg-blue-950/40 border-blue-500 text-white shadow-[0_0_20px_rgba(37,99,235,0.2)] cursor-pointer'
                                      : 'bg-[#0E131F] border-white/[0.1] text-slate-300 hover:border-white/25 cursor-pointer'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-mono text-base font-bold text-white">
                                    {st.timeLabel}
                                  </span>
                                  <span
                                    className={`text-xs font-mono tabular-nums ${
                                      soldOut
                                        ? 'text-red-400'
                                        : available <= 16
                                          ? 'text-amber-400'
                                          : 'text-emerald-400'
                                    }`}
                                  >
                                    {soldOut ? 'Sold out' : `${available} / ${capacity} open`}
                                  </span>
                                </div>
                                <p className="mt-1.5 text-xs font-medium text-slate-200 truncate">
                                  {st.auditoriumName}
                                </p>
                                <p className="mt-0.5 text-[11px] text-slate-400 font-mono tabular-nums">
                                  {st.format ? `${st.format} · ` : ''}
                                  {st.language ? `${st.language} · ` : ''}
                                  From {formatCurrency(stStdPrice)}
                                </p>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {activeShowtime && (
              <div className="mt-8 pt-6 border-t border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="text-xs sm:text-sm text-slate-300">
                  <span className="font-semibold text-white">{show.title}</span> ·{' '}
                  {activeVenueName} ({activeShowtime.auditoriumName}) ·{' '}
                  {activeShowtime.dateLabel} at {activeShowtime.timeLabel} ·{' '}
                  <span className="font-mono text-white">
                    {seatCount} {seatCount === 1 ? 'Ticket' : 'Tickets'}
                  </span>
                </div>

                <button
                  type="button"
                  disabled={isSoldOut}
                  onClick={() =>
                    onBookSeats({
                      showId: show.id,
                      showtimeId: activeShowtime.id,
                      seatCount,
                    })
                  }
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-blue-600 rounded-lg shadow-[0_0_24px_rgba(37,99,235,0.45)] hover:bg-blue-500 active:scale-[0.98] disabled:bg-slate-800 disabled:text-slate-400 disabled:shadow-none disabled:cursor-not-allowed transition-all whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                >
                  <span>{isSoldOut ? 'Showtime Sold Out' : 'Select Seats'}</span>
                  {!isSoldOut && <ArrowRight className="w-4 h-4" aria-hidden="true" />}
                </button>
              </div>
            )}
          </div>
        )}

        {/* Similar Movies */}
        {similarShows.length > 0 && onSelectSimilarShow && (
          <div className="pt-8 border-t border-white/[0.08]">
            <div className="mb-5">
              <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
                Similar Movies
              </h2>
              <p className="mt-1 text-xs sm:text-sm text-slate-400">
                Matched by genre, language, and filmmaker from the SeatMap catalogue.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {similarShows.map((related) => (
                <ShowCard
                  key={related.id}
                  show={related}
                  onSelectShow={onSelectSimilarShow}
                />
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
