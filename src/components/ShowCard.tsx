import { ArrowRight, CalendarClock, MapPin } from 'lucide-react';
import { useMemo } from 'react';
import { formatCurrency } from '../data/catalog';
import type { VenueShow } from '../types/seatmap';
import { MoviePoster } from './MoviePoster';

interface ShowCardProps {
  show: VenueShow;
  onSelectShow: (showId: string) => void;
}

export function ShowCard({ show, onSelectShow }: ShowCardProps) {
  const isComingSoon = show.releaseStatus === 'coming_soon' || show.showtimes.length === 0;

  const { cinemaSummary, totalOpenSeats, languageSummary, lowestPrice } = useMemo(() => {
    const distinctVenues = [
      ...new Set(show.showtimes.map((st) => st.venueName).filter(Boolean) as string[]),
    ];
    const distinctLangs = [
      ...new Set([
        show.language,
        ...show.showtimes.map((st) => st.language).filter(Boolean) as string[],
      ]),
    ];
    const openSum = show.showtimes.reduce(
      (sum, st) => sum + (typeof st.availableSeats === 'number' ? st.availableSeats : 0),
      0,
    );
    const minPrice =
      show.showtimes.length > 0
        ? Math.min(
            show.standardPrice,
            ...show.showtimes.map((st) => st.standardPrice ?? show.standardPrice),
          )
        : show.standardPrice;

    const venueText =
      distinctVenues.length > 1
        ? `${distinctVenues.length} Cinemas · ${distinctVenues[0]} +${distinctVenues.length - 1}`
        : `${show.venueName} · ${show.city}`;

    const langText =
      distinctLangs.length > 1 ? distinctLangs.join(' / ') : show.language;

    return {
      cinemaSummary: venueText,
      totalOpenSeats: openSum,
      languageSummary: langText,
      lowestPrice: minPrice,
    };
  }, [show]);

  return (
    <article className="group flex flex-col bg-[#0E131F] border border-white/[0.09] rounded-2xl overflow-hidden hover:-translate-y-0.5 hover:border-blue-500/45 transition-all duration-200 shadow-[0_18px_40px_-20px_rgba(0,0,0,0.9)]">
      <button
        type="button"
        onClick={() => onSelectShow(show.id)}
        aria-label={`View details for ${show.title}`}
        className="relative aspect-[3/4] w-full overflow-hidden bg-gradient-to-br from-[#131C31] via-[#0B101D] to-[#07090E] text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500"
      >
        <MoviePoster
          show={show}
          className="group-hover:scale-[1.03] transition-transform duration-300"
        />
        <div
          className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#0E131F] via-[#0E131F]/70 to-transparent pointer-events-none"
          aria-hidden="true"
        />
        <div className="absolute bottom-3 left-4 right-4 flex items-center justify-between text-xs font-mono text-slate-200">
          <span>
            {show.releaseYear ? `${show.releaseYear} · ` : ''}
            {show.rating} · {show.durationLabel}
          </span>
          {isComingSoon ? (
            <span className="text-amber-300 font-semibold">Coming Soon</span>
          ) : (
            <span className="text-blue-300 font-semibold tabular-nums">
              From {formatCurrency(lowestPrice)}
            </span>
          )}
        </div>
      </button>

      <div className="flex-1 flex flex-col justify-between p-4 sm:p-5">
        <div>
          <p className="text-xs font-medium text-blue-400">
            {show.genre} · {languageSummary}
          </p>
          <h3 className="mt-1.5 font-display text-base sm:text-lg font-bold text-white leading-snug">
            <button
              type="button"
              onClick={() => onSelectShow(show.id)}
              className="text-left hover:text-blue-300 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
            >
              {show.title}
            </button>
          </h3>
          <p className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-400">
            <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
            <span className="truncate">{cinemaSummary}</span>
          </p>
        </div>

        <div className="mt-4 pt-3.5 border-t border-white/[0.08] flex items-center justify-between gap-2">
          {isComingSoon ? (
            <>
              <div className="inline-flex items-center gap-1.5 text-xs text-amber-300 font-mono truncate">
                <CalendarClock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">Schedule TBA</span>
              </div>
              <button
                type="button"
                onClick={() => onSelectShow(show.id)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-200 bg-[#151B2B] border border-white/[0.12] rounded-lg hover:text-white hover:border-white/25 transition-all whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                <span>View Details</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </>
          ) : (
            <>
              <div className="text-xs text-slate-400 font-mono tabular-nums truncate">
                <span>
                  {show.showtimes.length} {show.showtimes.length === 1 ? 'showtime' : 'showtimes'}
                </span>
                <span> · {totalOpenSeats > 0 ? `${totalOpenSeats} seats open` : 'Sold out'}</span>
              </div>
              <button
                type="button"
                onClick={() => onSelectShow(show.id)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-500 active:scale-[0.98] transition-all whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                <span>Book Tickets</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </>
          )}
        </div>
      </div>
    </article>
  );
}
