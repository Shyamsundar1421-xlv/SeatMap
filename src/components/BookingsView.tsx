import { ChevronDown, ChevronUp, MapPin, RefreshCw, Search, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { formatCurrency } from '../data/catalog';
import type { BookingRecord } from '../types/seatmap';
import { QrMatrix } from './QrMatrix';

interface BookingsViewProps {
  bookings: BookingRecord[];
  loading: boolean;
  errorMessage: string | null;
  onRefresh: () => void;
  onCancelBooking: (bookingRef: string) => Promise<void>;
  onOpenShowMap: (eventId: string, showtimeId: string) => void;
  onBookSeats: () => void;
}

export function BookingsView({
  bookings,
  loading,
  errorMessage,
  onRefresh,
  onCancelBooking,
  onOpenShowMap,
  onBookSeats,
}: BookingsViewProps) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'CONFIRMED' | 'CANCELLED'>('all');
  const [expandedRef, setExpandedRef] = useState<string | null>(null);
  const [userToggledExpand, setUserToggledExpand] = useState(false);
  const [confirmCancelRef, setConfirmCancelRef] = useState<string | null>(null);
  const [cancellingRef, setCancellingRef] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (!userToggledExpand && bookings.length > 0) {
      const firstConfirmed =
        bookings.find((b) => b.status === 'CONFIRMED')?.bookingRef ?? null;
      setExpandedRef(firstConfirmed);
    }
  }, [bookings, userToggledExpand]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return bookings.filter((b) => {
      if (statusFilter !== 'all' && b.status !== statusFilter) return false;
      if (!q) return true;
      return (
        b.bookingRef.toLowerCase().includes(q) ||
        b.eventTitle.toLowerCase().includes(q) ||
        b.venueName.toLowerCase().includes(q) ||
        b.attendeeName.toLowerCase().includes(q) ||
        b.attendeeEmail.toLowerCase().includes(q)
      );
    });
  }, [bookings, query, statusFilter]);

  return (
    <div className="flex-1 bg-[#07090E] text-slate-100">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-white/[0.08]">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-white">
              My Bookings
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Your persisted ticket reservations, scannable QR passes, and instant cancellation controls.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {bookings.length > 0 && (
              <>
                <div className="flex items-center gap-1 p-1 bg-[#0E131F] border border-white/[0.08] rounded-lg">
                  {(['all', 'CONFIRMED', 'CANCELLED'] as const).map((status) => (
                    <button
                      key={status}
                      type="button"
                      onClick={() => setStatusFilter(status)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                        statusFilter === status
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {status === 'all'
                        ? 'All'
                        : status === 'CONFIRMED'
                          ? 'Confirmed'
                          : 'Cancelled'}
                    </button>
                  ))}
                </div>

                <div className="relative">
                  <Search
                    className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search reference, movie..."
                    aria-label="Search bookings"
                    className="w-full sm:w-56 pl-9 pr-3 py-2 text-sm bg-[#0E131F] border border-white/[0.12] rounded-lg text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </>
            )}
            <button
              type="button"
              onClick={onRefresh}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-300 bg-[#0E131F] border border-white/[0.12] rounded-lg hover:text-white cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              Refresh
            </button>
          </div>
        </div>

        {(errorMessage || actionError) && (
          <div
            role="alert"
            className="mt-6 bg-red-950/50 border border-red-500/50 rounded-xl p-4 flex items-center justify-between gap-3 text-xs text-red-200"
          >
            <span>{actionError ?? errorMessage}</span>
            <button
              type="button"
              onClick={() => {
                setActionError(null);
                onRefresh();
              }}
              className="px-3 py-1.5 font-semibold text-white bg-red-600 rounded-md hover:bg-red-500 cursor-pointer shrink-0"
            >
              Retry
            </button>
          </div>
        )}

        {loading && bookings.length === 0 ? (
          <div
            aria-busy="true"
            aria-label="Loading reservations"
            className="mt-6 space-y-4 animate-pulse"
          >
            {Array.from({ length: 2 }, (_, idx) => (
              <div
                key={`booking-skel-${idx}`}
                className="bg-[#0E131F] border border-white/[0.08] rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="space-y-2.5 flex-1">
                  <div className="h-3 w-48 rounded bg-white/[0.06]" />
                  <div className="h-5 w-64 rounded bg-white/[0.08]" />
                  <div className="h-3 w-56 rounded bg-white/[0.05]" />
                </div>
                <div className="flex items-center gap-2.5">
                  <div className="h-8 w-28 rounded-lg bg-white/[0.06]" />
                  <div className="h-8 w-24 rounded-lg bg-white/[0.08]" />
                </div>
              </div>
            ))}
          </div>
        ) : bookings.length === 0 ? (
          <div className="mt-10 bg-[#0E131F] border border-white/[0.08] rounded-xl p-12 text-center">
            <h2 className="font-display text-lg font-semibold text-white">
              No bookings recorded yet
            </h2>
            <p className="mt-2 text-sm text-slate-400 max-w-md mx-auto">
              Choose a movie screening, select your seats on the map, and confirm checkout to store your tickets here.
            </p>
            <button
              type="button"
              onClick={onBookSeats}
              className="mt-6 px-4 py-2.5 text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-500 cursor-pointer"
            >
              Browse Movies
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="mt-10 bg-[#0E131F] border border-white/[0.08] rounded-xl p-10 text-center">
            <p className="text-sm font-medium text-white">
              No bookings match your current filter
            </p>
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setStatusFilter('all');
              }}
              className="mt-3 text-xs font-semibold text-blue-400 hover:underline cursor-pointer"
            >
              Show All Bookings
            </button>
          </div>
        ) : (
          <div className="mt-6 space-y-4">
            {filtered.map((booking) => {
              const isExpanded = expandedRef === booking.bookingRef;
              const isConfirming = confirmCancelRef === booking.bookingRef;
              const isCancelled = booking.status === 'CANCELLED';

              return (
                <article
                  key={booking.bookingRef}
                  className="bg-[#0E131F] border border-white/[0.09] rounded-xl overflow-hidden"
                >
                  <div className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                        <span className="font-mono font-semibold text-white">
                          {booking.bookingRef}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            isCancelled ? 'text-slate-400 font-medium' : 'text-emerald-400 font-medium'
                          }
                        >
                          {isCancelled ? 'Cancelled (Seats Released)' : 'Confirmed'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{booking.showtimeLabel}</span>
                      </div>

                      <h2 className="mt-1 font-display text-lg font-bold text-white">
                        {booking.eventTitle}
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-400">
                        {booking.venueName} · {booking.auditoriumName} ·{' '}
                        {booking.attendeeName}
                      </p>
                      {booking.seats.length > 0 && (
                        <p
                          className={`mt-1 text-xs font-mono ${
                            isCancelled ? 'text-slate-400 line-through' : 'text-blue-400'
                          }`}
                        >
                          Seats: {booking.seats.map((s) => s.code).join(', ')}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                      <span className="font-mono tabular-nums text-sm font-bold text-white mr-2">
                        {formatCurrency(booking.total)}
                      </span>

                      <button
                        type="button"
                        onClick={() => onOpenShowMap(booking.eventId, booking.showtimeId)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-[#07090E] border border-white/[0.12] rounded-lg hover:border-white/30 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                      >
                        <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                        View Seat Map
                      </button>

                      {!isCancelled && (
                        <button
                          type="button"
                          aria-expanded={isExpanded}
                          onClick={() => {
                            setUserToggledExpand(true);
                            setExpandedRef(isExpanded ? null : booking.bookingRef);
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-blue-300 bg-blue-950/60 border border-blue-700/40 rounded-lg hover:bg-blue-900/60 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                        >
                          {isExpanded ? (
                            <>
                              Hide Passes
                              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                            </>
                          ) : (
                            <>
                              Passes ({booking.seats.length})
                              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </div>

                  {isExpanded && !isCancelled && (
                    <div className="px-5 pb-5 pt-4 border-t border-white/[0.08] bg-[#0B0F1A]">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {booking.seats.map((seat) => (
                          <div
                            key={seat.id}
                            className="bg-[#0E131F] border border-white/[0.08] rounded-lg p-4 flex items-center justify-between gap-4"
                          >
                            <div>
                              <p className="text-xs capitalize text-blue-400">
                                {seat.category}
                              </p>
                              <p className="mt-0.5 font-mono text-sm font-bold text-white">
                                Row {seat.rowLabel} · Seat {seat.seatNumber}
                              </p>
                              <p className="mt-1 font-mono tabular-nums text-xs text-slate-400">
                                {formatCurrency(seat.price)}
                              </p>
                            </div>
                            <QrMatrix value={`${booking.bookingRef}:${seat.id}`} size={70} />
                          </div>
                        ))}
                      </div>

                      <div className="mt-4 pt-4 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-3 text-xs">
                        <span className="text-slate-400">
                          {booking.deliveryMethod === 'mobile_qr'
                            ? 'Mobile QR Pass'
                            : 'Box Office Will Call'}{' '}
                          · {booking.paymentSummary}
                        </span>

                        {isConfirming ? (
                          <div className="flex items-center gap-2">
                            <span className="text-slate-200 font-medium">
                              Cancel & release seats?
                            </span>
                            <button
                              type="button"
                              disabled={cancellingRef === booking.bookingRef}
                              onClick={async () => {
                                setActionError(null);
                                setCancellingRef(booking.bookingRef);
                                try {
                                  await onCancelBooking(booking.bookingRef);
                                  setConfirmCancelRef(null);
                                } catch (err) {
                                  setActionError(
                                    err instanceof Error
                                      ? err.message
                                      : 'Unable to cancel booking.',
                                  );
                                } finally {
                                  setCancellingRef(null);
                                }
                              }}
                              className="px-3 py-1.5 font-semibold text-white bg-red-600 rounded-md hover:bg-red-500 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
                            >
                              {cancellingRef === booking.bookingRef
                                ? 'Cancelling...'
                                : 'Confirm Cancel'}
                            </button>
                            <button
                              type="button"
                              disabled={cancellingRef === booking.bookingRef}
                              onClick={() => setConfirmCancelRef(null)}
                              className="px-3 py-1.5 font-medium text-slate-300 bg-[#0E131F] border border-white/[0.12] rounded-md cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                            >
                              Keep
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmCancelRef(booking.bookingRef)}
                            className="inline-flex items-center gap-1 text-red-400 hover:text-red-300 font-medium cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            Cancel Reservation
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
