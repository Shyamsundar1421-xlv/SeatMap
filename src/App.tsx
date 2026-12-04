/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { MotionConfig } from 'motion/react';
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Footer } from './components/Footer';
import { HomeView, type MovieFilterPreset } from './components/HomeView';
import { ToastViewport, type ToastItem, type ToastTone } from './components/ToastViewport';
import { TopBar } from './components/TopBar';
import type {
  AccountProfile,
  AppView,
  BookingRecord,
  DeliveryMethod,
  InfoSection,
  SeatWithStatus,
  VenueShow,
} from './types/seatmap';
import {
  ApiConflictError,
  cancelBookingOnServer,
  confirmBookingOnServer,
  fetchBookingsFromServer,
  fetchCatalogFromServer,
  fetchShowtimeInventory,
  holdSeatsOnServer,
  loadAccountProfile,
  loadPersistedNavState,
  releaseHoldsOnServer,
  resetDemoHoldsOnServer,
  saveAccountProfile,
  savePersistedNavState,
  type ShowtimeHallMeta,
} from './utils/api';

const CatalogDiscoveryView = lazy(() =>
  import('./components/CatalogDiscoveryView').then((m) => ({
    default: m.CatalogDiscoveryView,
  })),
);
const ShowDetailsView = lazy(() =>
  import('./components/ShowDetailsView').then((m) => ({
    default: m.ShowDetailsView,
  })),
);
const BookingPage = lazy(() =>
  import('./components/BookingPage').then((m) => ({
    default: m.BookingPage,
  })),
);
const CheckoutView = lazy(() =>
  import('./components/CheckoutView').then((m) => ({
    default: m.CheckoutView,
  })),
);
const ConfirmationView = lazy(() =>
  import('./components/ConfirmationView').then((m) => ({
    default: m.ConfirmationView,
  })),
);
const BookingsView = lazy(() =>
  import('./components/BookingsView').then((m) => ({
    default: m.BookingsView,
  })),
);
const AccountView = lazy(() =>
  import('./components/AccountView').then((m) => ({
    default: m.AccountView,
  })),
);
const InfoView = lazy(() =>
  import('./components/InfoView').then((m) => ({
    default: m.InfoView,
  })),
);

function getSafeInitialView(rawView?: string): AppView {
  if (
    rawView === 'movies' ||
    rawView === 'details' ||
    rawView === 'booking' ||
    rawView === 'bookings' ||
    rawView === 'account' ||
    rawView === 'info'
  ) {
    return rawView;
  }
  return 'home';
}

function getSafeInfoSection(raw?: string): InfoSection {
  if (
    raw === 'about' ||
    raw === 'help' ||
    raw === 'contact' ||
    raw === 'terms' ||
    raw === 'privacy'
  ) {
    return raw;
  }
  return 'help';
}

interface ParsedUrlRoute {
  view?: AppView;
  showId?: string;
  showtimeId?: string;
  infoSection?: InfoSection;
}

function parseLocationRoute(pathname: string): ParsedUrlRoute {
  const cleanPath = pathname.replace(/\/+$/, '') || '/';
  if (cleanPath === '/') {
    return {};
  }
  const parts = cleanPath.slice(1).split('/').map((seg) => {
    try {
      return decodeURIComponent(seg);
    } catch {
      return seg;
    }
  });
  if (parts[0] === 'movies' && parts.length === 1) {
    return { view: 'movies' };
  }
  if (parts[0] === 'movies' && parts[1]) {
    return { view: 'details', showId: parts[1] };
  }
  if (parts[0] === 'book' && parts[1]) {
    return {
      view: 'booking',
      showId: parts[1],
      showtimeId: parts[2] || undefined,
    };
  }
  if (parts[0] === 'checkout') {
    return { view: 'checkout' };
  }
  if (parts[0] === 'confirmation') {
    return { view: 'confirmation' };
  }
  if (parts[0] === 'bookings') {
    return { view: 'bookings' };
  }
  if (parts[0] === 'account') {
    return { view: 'account' };
  }
  if (parts[0] === 'info') {
    return { view: 'info', infoSection: getSafeInfoSection(parts[1]) };
  }
  return { view: 'home' };
}

function buildRoutePath(params: {
  view: AppView;
  showId?: string;
  showtimeId?: string;
  infoSection?: InfoSection;
}): string {
  switch (params.view) {
    case 'movies':
      return '/movies';
    case 'details':
      return params.showId ? `/movies/${encodeURIComponent(params.showId)}` : '/movies';
    case 'booking':
      if (params.showId && params.showtimeId) {
        return `/book/${encodeURIComponent(params.showId)}/${encodeURIComponent(params.showtimeId)}`;
      }
      if (params.showId) {
        return `/movies/${encodeURIComponent(params.showId)}`;
      }
      return '/movies';
    case 'checkout':
      return '/checkout';
    case 'confirmation':
      return '/confirmation';
    case 'bookings':
      return '/bookings';
    case 'account':
      return '/account';
    case 'info':
      return `/info/${params.infoSection ?? 'help'}`;
    case 'home':
    default:
      return '/';
  }
}

export default function App() {
  const initialNav = useMemo(() => loadPersistedNavState(), []);
  const initialUrlRoute = useMemo(
    () =>
      typeof window !== 'undefined'
        ? parseLocationRoute(window.location.pathname)
        : {},
    [],
  );
  const isPoppingHistoryRef = useRef(false);

  const [activeView, setActiveView] = useState<AppView>(() =>
    initialUrlRoute.view ?? getSafeInitialView(initialNav.view as string | undefined),
  );
  const [returnView, setReturnView] = useState<AppView>('home');
  const [infoSection, setInfoSection] = useState<InfoSection>(
    initialUrlRoute.infoSection ?? 'help',
  );
  const [selectedCity, setSelectedCity] = useState<string>(
    initialNav.selectedCity || 'all',
  );
  const [movieFilterPreset, setMovieFilterPreset] = useState<
    MovieFilterPreset & { nonce: number }
  >({ nonce: 0 });

  const [account, setAccount] = useState<AccountProfile>(() =>
    loadAccountProfile(),
  );

  const [shows, setShows] = useState<VenueShow[]>([]);
  const [activeHallMeta, setActiveHallMeta] = useState<ShowtimeHallMeta | null>(null);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  const [activeShowId, setActiveShowId] = useState<string>(
    initialUrlRoute.showId ?? initialNav.showId ?? '',
  );
  const [activeShowtimeId, setActiveShowtimeId] = useState<string>(
    initialUrlRoute.showtimeId ?? initialNav.showtimeId ?? '',
  );
  const [detailVenueId, setDetailVenueId] = useState<string | undefined>(undefined);
  const [requestedCount, setRequestedCount] = useState<number>(
    typeof initialNav.seatCount === 'number' &&
      initialNav.seatCount >= 1 &&
      initialNav.seatCount <= 8
      ? initialNav.seatCount
      : 4,
  );

  const [seats, setSeats] = useState<SeatWithStatus[]>([]);
  const [checkoutSeatBackup, setCheckoutSeatBackup] = useState<SeatWithStatus[]>([]);
  const [sessionHoldExpiresAt, setSessionHoldExpiresAt] = useState<number | null>(null);
  const [serverTimeOffsetMs, setServerTimeOffsetMs] = useState<number>(0);

  const [loadingInventory, setLoadingInventory] = useState(false);
  const [inventoryError, setInventoryError] = useState<string | null>(null);
  const [syncingHold, setSyncingHold] = useState(false);
  const [submittingCheckout, setSubmittingCheckout] = useState(false);
  const [conflictNotice, setConflictNotice] = useState<string | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [loadingBookings, setLoadingBookings] = useState(false);
  const [bookingsError, setBookingsError] = useState<string | null>(null);
  const [latestBooking, setLatestBooking] = useState<BookingRecord | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastTimersRef = useRef<Map<string, number>>(new Map());

  const dismissToast = useCallback((id: string) => {
    const timer = toastTimersRef.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      toastTimersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (message: string, tone: ToastTone = 'info') => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-2), { id, message, tone }]);
      const timer = window.setTimeout(() => {
        toastTimersRef.current.delete(id);
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3600);
      toastTimersRef.current.set(id, timer);
    },
    [],
  );

  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      for (const timer of timers.values()) {
        window.clearTimeout(timer);
      }
      timers.clear();
    };
  }, []);

  const activeShow = useMemo(
    () =>
      shows.find((s) => s.id === activeShowId) ??
      shows.find((s) => s.showtimes.length > 0) ??
      shows[0] ??
      null,
    [shows, activeShowId],
  );

  const activeShowtime = useMemo(() => {
    if (!activeShow) return null;
    return (
      activeShow.showtimes.find((st) => st.id === activeShowtimeId) ??
      activeShow.showtimes[0] ??
      null
    );
  }, [activeShow, activeShowtimeId]);

  const selectedSeats = useMemo(
    () => seats.filter((s) => s.status === 'selected'),
    [seats],
  );

  useEffect(() => {
    savePersistedNavState({
      view: activeView,
      showId: activeShowId,
      showtimeId: activeShowtimeId,
      seatCount: requestedCount,
      selectedCity,
    });
  }, [activeView, activeShowId, activeShowtimeId, requestedCount, selectedCity]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const nextPath = buildRoutePath({
      view: activeView,
      showId: activeShowId,
      showtimeId: activeShowtimeId,
      infoSection,
    });
    if (isPoppingHistoryRef.current) {
      isPoppingHistoryRef.current = false;
      return;
    }
    if (window.location.pathname !== nextPath) {
      window.history.pushState(null, '', nextPath);
    }
  }, [activeView, activeShowId, activeShowtimeId, infoSection]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPopState = () => {
      const parsed = parseLocationRoute(window.location.pathname);
      isPoppingHistoryRef.current = true;
      if (parsed.showId) {
        setActiveShowId(parsed.showId);
      }
      if (parsed.showtimeId) {
        setActiveShowtimeId(parsed.showtimeId);
      }
      if (parsed.infoSection) {
        setInfoSection(parsed.infoSection);
      }
      setActiveView(parsed.view ?? 'home');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const syncServerClock = (serverTimeMs?: number) => {
    if (typeof serverTimeMs === 'number') {
      setServerTimeOffsetMs(serverTimeMs - Date.now());
    }
  };

  const activeShowIdRef = useRef(activeShowId);
  activeShowIdRef.current = activeShowId;
  const activeShowtimeIdRef = useRef(activeShowtimeId);
  activeShowtimeIdRef.current = activeShowtimeId;

  const refreshCatalog = useCallback(async () => {
    setLoadingCatalog(true);
    setCatalogError(null);
    try {
      const data = await fetchCatalogFromServer();
      setShows(data.shows);
      if (data.shows.length > 0) {
        const currentShowId = activeShowIdRef.current;
        const currentShowtimeId = activeShowtimeIdRef.current;
        const targetShow =
          data.shows.find((s) => s.id === currentShowId) ??
          data.shows.find((s) => s.showtimes.length > 0) ??
          data.shows[0];
        setActiveShowId(targetShow.id);
        setActiveShowtimeId(
          targetShow.showtimes.some((st) => st.id === currentShowtimeId)
            ? currentShowtimeId
            : targetShow.showtimes[0]?.id ?? '',
        );
      }
    } catch (err) {
      setCatalogError(
        err instanceof Error
          ? err.message
          : 'Unable to reach the SeatMap booking server.',
      );
    } finally {
      setLoadingCatalog(false);
    }
  }, []);

  const refreshInventory = useCallback(
    async (
      showId = activeShow?.id ?? '',
      showtimeId = activeShowtime?.id ?? '',
      sessionId = account.sessionId,
    ) => {
      if (!showId || !showtimeId) return;
      setLoadingInventory(true);
      setInventoryError(null);
      try {
        const res = await fetchShowtimeInventory(showId, showtimeId, sessionId);
        setSeats(res.seats);
        setActiveHallMeta(res.hall ?? null);
        setSessionHoldExpiresAt(res.sessionHoldExpiresAt);
        syncServerClock(res.serverTimeMs);
      } catch (err) {
        setInventoryError(
          err instanceof Error
            ? err.message
            : 'Network error while refreshing seat availability.',
        );
      } finally {
        setLoadingInventory(false);
      }
    },
    [activeShow?.id, activeShowtime?.id, account.sessionId],
  );

  const refreshBookings = useCallback(async () => {
    setLoadingBookings(true);
    setBookingsError(null);
    try {
      const list = await fetchBookingsFromServer(account.sessionId);
      setBookings(list);
    } catch (err) {
      setBookingsError(
        err instanceof Error ? err.message : 'Unable to load bookings from server.',
      );
    } finally {
      setLoadingBookings(false);
    }
  }, [account.sessionId]);

  useEffect(() => {
    void refreshCatalog();
  }, [refreshCatalog]);

  useEffect(() => {
    void refreshBookings();
  }, [refreshBookings]);

  useEffect(() => {
    if (!activeShow || !activeShowtime) return;
    void refreshInventory(activeShow.id, activeShowtime.id, account.sessionId);
  }, [activeShow?.id, activeShowtime?.id, account.sessionId, refreshInventory]);

  // Periodically poll inventory while on booking page so holds/bookings from other sessions appear live
  useEffect(() => {
    if (activeView !== 'booking' || !activeShow || !activeShowtime) return;
    const id = window.setInterval(() => {
      void refreshInventory(activeShow.id, activeShowtime.id, account.sessionId);
    }, 8000);
    return () => window.clearInterval(id);
  }, [
    activeView,
    activeShow?.id,
    activeShowtime?.id,
    account.sessionId,
    refreshInventory,
  ]);

  // Keep a backup of selected seats while in checkout so user can re-lock if their hold expires
  useEffect(() => {
    if (activeView === 'checkout' && selectedSeats.length > 0) {
      setCheckoutSeatBackup(selectedSeats);
    } else if (activeView !== 'checkout') {
      setCheckoutSeatBackup([]);
    }
  }, [activeView, selectedSeats]);

  // Auto-refresh inventory right when an active hold timer expires
  const expiryHandledForRef = useRef<number | null>(null);
  useEffect(() => {
    if (!sessionHoldExpiresAt) {
      expiryHandledForRef.current = null;
      return;
    }
    const msRemaining = Math.max(
      0,
      sessionHoldExpiresAt - (Date.now() + serverTimeOffsetMs),
    );
    const timer = window.setTimeout(() => {
      if (expiryHandledForRef.current === sessionHoldExpiresAt) return;
      expiryHandledForRef.current = sessionHoldExpiresAt;
      if (activeView === 'booking') {
        setConflictNotice(
          'Your temporary 5-minute seat hold expired and those seats were released. Select seats again to create a fresh hold.',
        );
        pushToast('Your 5-minute seat hold expired.', 'warning');
      } else if (activeView === 'checkout') {
        setCheckoutError(
          'Your temporary 5-minute seat hold expired before confirmation. Re-lock seats below or return to the seat map.',
        );
        pushToast('Seat hold expired before confirmation.', 'warning');
      }
      void refreshInventory();
    }, msRemaining + 250);
    return () => window.clearTimeout(timer);
  }, [sessionHoldExpiresAt, serverTimeOffsetMs, activeView, refreshInventory, pushToast]);

  const navigateTo = (nextView: AppView) => {
    if (nextView === 'movies') {
      setMovieFilterPreset((p) => ({ nonce: p.nonce + 1 }));
    }
    setActiveView(nextView);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNavigateMoviesFiltered = (preset: MovieFilterPreset) => {
    setMovieFilterPreset((p) => ({ ...preset, nonce: p.nonce + 1 }));
    setActiveView('movies');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenShowDetails = (
    showId: string,
    showtimeId?: string,
    venueId?: string,
  ) => {
    if (activeView === 'home' || activeView === 'movies') {
      setReturnView(activeView);
    }
    const targetShow = shows.find((s) => s.id === showId);
    const isSameShow = showId === activeShowId;
    setActiveShowId(showId);
    setDetailVenueId(venueId);
    if (showtimeId && targetShow?.showtimes.some((st) => st.id === showtimeId)) {
      setActiveShowtimeId(showtimeId);
    } else if (
      targetShow &&
      (!isSameShow || !targetShow.showtimes.some((st) => st.id === activeShowtimeId))
    ) {
      setActiveShowtimeId(targetShow.showtimes[0]?.id ?? '');
    }
    setActiveView('details');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleStartBooking = (params: {
    showId: string;
    showtimeId: string;
    seatCount: number;
  }) => {
    const prevShowId = activeShow?.id;
    const prevShowtimeId = activeShowtime?.id;
    const isSameShowtime =
      prevShowId === params.showId && prevShowtimeId === params.showtimeId;

    if (prevShowId && prevShowtimeId && selectedSeats.length > 0) {
      if (!isSameShowtime) {
        void releaseHoldsOnServer({
          eventId: prevShowId,
          showtimeId: prevShowtimeId,
          sessionId: account.sessionId,
        }).catch(() => {});
      } else if (selectedSeats.length > params.seatCount) {
        void handleApplyHoldSeatIds(
          selectedSeats.slice(0, params.seatCount).map((s) => s.id),
        );
      }
    }

    if (!isSameShowtime) {
      setActiveHallMeta(null);
    }
    setConflictNotice(null);
    setCheckoutError(null);
    setInventoryError(null);
    setActiveShowId(params.showId);
    setActiveShowtimeId(params.showtimeId);
    setRequestedCount(params.seatCount);
    setActiveView('booking');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleChangeShowtime = (showId: string, showtimeId: string) => {
    const prevShowId = activeShow?.id;
    const prevShowtimeId = activeShowtime?.id;
    if (
      prevShowId &&
      prevShowtimeId &&
      (prevShowId !== showId || prevShowtimeId !== showtimeId) &&
      selectedSeats.length > 0
    ) {
      void releaseHoldsOnServer({
        eventId: prevShowId,
        showtimeId: prevShowtimeId,
        sessionId: account.sessionId,
      }).catch(() => {});
    }
    if (prevShowId !== showId || prevShowtimeId !== showtimeId) {
      setActiveHallMeta(null);
    }
    setConflictNotice(null);
    setCheckoutError(null);
    setInventoryError(null);
    setActiveShowId(showId);
    setActiveShowtimeId(showtimeId);
  };

  const handleApplyHoldSeatIds = async (seatIds: string[]) => {
    if (!activeShow || !activeShowtime) return;
    setSyncingHold(true);
    setConflictNotice(null);
    setInventoryError(null);
    setCheckoutError(null);
    try {
      if (seatIds.length === 0) {
        const res = await releaseHoldsOnServer({
          eventId: activeShow.id,
          showtimeId: activeShowtime.id,
          sessionId: account.sessionId,
        });
        setSeats(res.seats);
        setSessionHoldExpiresAt(null);
        syncServerClock(res.serverTimeMs);
        pushToast('Seat selection cleared.', 'info');
      } else {
        const res = await holdSeatsOnServer({
          eventId: activeShow.id,
          showtimeId: activeShowtime.id,
          sessionId: account.sessionId,
          seatIds,
        });
        setSeats(res.seats);
        setSessionHoldExpiresAt(res.expiresAt);
        syncServerClock(res.serverTimeMs);
        if (activeView === 'checkout') {
          pushToast('Seats re-locked for 5 minutes.', 'success');
        }
      }
    } catch (err) {
      if (err instanceof ApiConflictError) {
        if (err.seats.length > 0) setSeats(err.seats);
        setSessionHoldExpiresAt(err.sessionHoldExpiresAt);
        syncServerClock(err.serverTimeMs);
        const msg = `${err.message} Availability has been refreshed—choose an alternative below.`;
        setConflictNotice(msg);
        if (activeView === 'checkout') {
          setCheckoutError(msg);
        }
      } else if (err instanceof Error) {
        setInventoryError(err.message);
        if (activeView === 'checkout') {
          setCheckoutError(err.message);
        }
      }
    } finally {
      setSyncingHold(false);
    }
  };

  const handleSubmitCheckout = async (payload: {
    attendeeName: string;
    attendeeEmail: string;
    attendeePhone: string;
    deliveryMethod: DeliveryMethod;
    paymentSummary: string;
    idempotencyKey: string;
    rememberProfile: boolean;
  }) => {
    if (!activeShow || !activeShowtime) return;
    setSubmittingCheckout(true);
    setCheckoutError(null);
    try {
      const res = await confirmBookingOnServer({
        eventId: activeShow.id,
        showtimeId: activeShowtime.id,
        sessionId: account.sessionId,
        seatIds: selectedSeats.map((s) => s.id),
        attendeeName: payload.attendeeName,
        attendeeEmail: payload.attendeeEmail,
        attendeePhone: payload.attendeePhone,
        deliveryMethod: payload.deliveryMethod,
        paymentSummary: payload.paymentSummary,
        idempotencyKey: payload.idempotencyKey,
      });

      if (payload.rememberProfile) {
        const nextProfile: AccountProfile = {
          ...account,
          name: payload.attendeeName,
          email: payload.attendeeEmail,
          phone: payload.attendeePhone,
        };
        saveAccountProfile(nextProfile);
        setAccount(nextProfile);
      }

      setSeats(res.seats);
      setSessionHoldExpiresAt(null);
      setCheckoutSeatBackup([]);
      setLatestBooking(res.booking);
      setBookings((prev) =>
        prev.some((b) => b.bookingRef === res.booking.bookingRef)
          ? prev
          : [res.booking, ...prev],
      );
      void refreshCatalog();
      pushToast(`Booking ${res.booking.bookingRef} confirmed.`, 'success');
      navigateTo('confirmation');
    } catch (err) {
      if (err instanceof ApiConflictError) {
        if (err.seats.length > 0) setSeats(err.seats);
        setSessionHoldExpiresAt(err.sessionHoldExpiresAt);
        syncServerClock(err.serverTimeMs);

        if (err.code === 'HOLD_EXPIRED' || err.code === 'HOLD_REQUIRED') {
          setCheckoutError(err.message);
        } else {
          setConflictNotice(
            `${err.message} Availability has been refreshed. Select an alternative group below to continue.`,
          );
          navigateTo('booking');
        }
      } else if (err instanceof Error) {
        setCheckoutError(err.message);
      }
    } finally {
      setSubmittingCheckout(false);
    }
  };

  const handleCancelBooking = async (bookingRef: string) => {
    await cancelBookingOnServer(bookingRef, account.sessionId);
    await Promise.all([refreshBookings(), refreshInventory(), refreshCatalog()]);
    pushToast(`Booking ${bookingRef} cancelled and seats released.`, 'info');
  };

  const handleSaveAccountProfile = (next: AccountProfile) => {
    if (next.sessionId !== account.sessionId) {
      const oldSessionId = account.sessionId;
      void resetDemoHoldsOnServer(oldSessionId)
        .then(() => refreshCatalog())
        .catch(() => {});
      setLatestBooking(null);
      setCheckoutSeatBackup([]);
      setSessionHoldExpiresAt(null);
    }
    saveAccountProfile(next);
    setAccount(next);
    pushToast(
      next.name.trim()
        ? 'Profile details saved.'
        : 'Temporary holds released and fresh demo session started.',
      'success',
    );
  };

  const handlePrimaryHeaderAction = () => {
    if (selectedSeats.length > 0 && activeView !== 'checkout') {
      navigateTo('checkout');
      return;
    }
    navigateTo('booking');
  };

  const activeBookingsCount = useMemo(
    () => bookings.filter((b) => b.status === 'CONFIRMED').length,
    [bookings],
  );

  const checkoutDisplaySeats =
    selectedSeats.length > 0 ? selectedSeats : checkoutSeatBackup;

  const viewFallback = (
    <div
      aria-busy="true"
      aria-label="Loading view"
      className="flex-1 bg-[#07090E] max-w-7xl w-full mx-auto px-4 sm:px-6 py-10 space-y-6 animate-pulse"
    >
      <div className="h-8 w-64 rounded-lg bg-white/[0.06]" />
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="h-64 rounded-xl bg-[#0E131F] border border-white/[0.06]" />
        <div className="h-64 rounded-xl bg-[#0E131F] border border-white/[0.06]" />
        <div className="h-64 rounded-xl bg-[#0E131F] border border-white/[0.06]" />
      </div>
    </div>
  );

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen flex flex-col bg-[#07090E] text-slate-100">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:bg-blue-600 focus:text-white focus:rounded-lg focus:text-xs focus:font-semibold"
        >
          Skip to main content
        </a>

        <TopBar
          activeView={activeView}
          bookingsCount={activeBookingsCount}
          accountName={account.name}
          onNavigate={navigateTo}
        />

        {selectedSeats.length > 0 &&
          activeShow &&
          activeShowtime &&
          activeView !== 'booking' &&
          activeView !== 'checkout' && (
            <div className="bg-[#0C1528] border-b border-blue-500/30 px-4 sm:px-6 py-2 print:hidden">
              <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3 text-xs">
                <p className="text-slate-200 truncate">
                  <span className="font-semibold text-white">{selectedSeats.length}</span>{' '}
                  {selectedSeats.length === 1 ? 'seat' : 'seats'} held for{' '}
                  <span className="font-medium text-white">{activeShow.title}</span> ·{' '}
                  {activeShowtime.dateLabel} {activeShowtime.timeLabel}
                </p>
                <div className="flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => navigateTo('booking')}
                    className="font-medium text-slate-300 hover:text-white cursor-pointer whitespace-nowrap"
                  >
                    Seat Map
                  </button>
                  <button
                    type="button"
                    onClick={handlePrimaryHeaderAction}
                    className="px-3 py-1 font-semibold text-white bg-blue-600 rounded-md hover:bg-blue-500 cursor-pointer whitespace-nowrap"
                  >
                    Resume Checkout
                  </button>
                </div>
              </div>
            </div>
          )}

        <main id="main-content" className="flex-1 flex flex-col min-h-0">
          <Suspense fallback={viewFallback}>
            {activeView === 'home' && (
              <HomeView
                shows={shows}
                selectedCity={selectedCity}
                loadingCatalog={loadingCatalog}
                catalogError={catalogError}
                onChangeCity={setSelectedCity}
                onRetryCatalog={() => void refreshCatalog()}
                onNavigateView={navigateTo}
                onNavigateMoviesFiltered={handleNavigateMoviesFiltered}
                onSelectShow={handleOpenShowDetails}
                onStartBooking={handleStartBooking}
              />
            )}

            {activeView === 'movies' && (
              <CatalogDiscoveryView
                shows={shows}
                selectedCity={selectedCity}
                initialGenre={movieFilterPreset.genre}
                initialLanguage={movieFilterPreset.language}
                initialVenueId={movieFilterPreset.venueId}
                filterNonce={movieFilterPreset.nonce}
                onChangeCity={setSelectedCity}
                onSelectShow={(id) => handleOpenShowDetails(id)}
              />
            )}

            {activeView === 'details' &&
              (activeShow ? (
                <ShowDetailsView
                  show={activeShow}
                  allShows={shows}
                  initialShowtimeId={activeShowtime?.id}
                  initialVenueId={detailVenueId}
                  initialSeatCount={requestedCount}
                  onBack={() => navigateTo(returnView)}
                  onSelectSimilarShow={(id) => handleOpenShowDetails(id)}
                  onBookSeats={handleStartBooking}
                />
              ) : (
                <div className="flex-1 flex items-center justify-center px-4 py-16">
                  <div className="max-w-md w-full bg-[#0E131F] border border-white/[0.1] rounded-2xl p-8 text-center">
                    <p className="text-sm text-slate-300">
                      {catalogError ?? 'Loading movie details and showtimes...'}
                    </p>
                    {catalogError && (
                      <button
                        type="button"
                        onClick={() => void refreshCatalog()}
                        className="mt-4 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-500 cursor-pointer"
                      >
                        Retry Loading Movies
                      </button>
                    )}
                  </div>
                </div>
              ))}

            {activeView === 'booking' &&
              (activeShow && activeShowtime ? (
                <BookingPage
                  shows={shows}
                  activeShow={activeShow}
                  activeShowtime={activeShowtime}
                  hallMeta={activeHallMeta}
                  seats={seats}
                  requestedCount={requestedCount}
                  sessionHoldExpiresAt={sessionHoldExpiresAt}
                  serverTimeOffsetMs={serverTimeOffsetMs}
                  loading={loadingInventory}
                  inventoryError={inventoryError}
                  syncingHold={syncingHold}
                  conflictNotice={conflictNotice}
                  onDismissConflict={() => setConflictNotice(null)}
                  onChangeShowtime={handleChangeShowtime}
                  onChangeRequestedCount={setRequestedCount}
                  onApplyHoldSeatIds={handleApplyHoldSeatIds}
                  onRefreshInventory={() => refreshInventory()}
                  onNotify={pushToast}
                  onBackToDetails={() => navigateTo('details')}
                  onContinueToCheckout={() => {
                    setCheckoutError(null);
                    navigateTo('checkout');
                  }}
                />
              ) : (
                <div className="flex-1 flex items-center justify-center px-4 py-16">
                  <div className="max-w-md w-full bg-[#0E131F] border border-white/[0.1] rounded-2xl p-8 text-center">
                    <p className="text-sm text-slate-300">
                      {catalogError
                        ? catalogError
                        : activeShow && activeShow.showtimes.length === 0
                          ? `${activeShow.title} is an upcoming release (Schedule TBA) with no open showtimes yet.`
                          : 'Loading live cinema movie and showtime catalog...'}
                    </p>
                    {catalogError ? (
                      <button
                        type="button"
                        onClick={() => void refreshCatalog()}
                        className="mt-4 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-500 cursor-pointer"
                      >
                        Retry Loading Movies
                      </button>
                    ) : activeShow && activeShow.showtimes.length === 0 ? (
                      <button
                        type="button"
                        onClick={() => navigateTo('movies')}
                        className="mt-4 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-500 cursor-pointer"
                      >
                        Browse Now Showing
                      </button>
                    ) : null}
                  </div>
                </div>
              ))}

            {activeView === 'checkout' &&
              (activeShow && activeShowtime ? (
                <CheckoutView
                  show={activeShow}
                  showtime={activeShowtime}
                  selectedSeats={checkoutDisplaySeats}
                  hasActiveHold={selectedSeats.length > 0 && Boolean(sessionHoldExpiresAt)}
                  account={account}
                  sessionHoldExpiresAt={sessionHoldExpiresAt}
                  serverTimeOffsetMs={serverTimeOffsetMs}
                  submitting={submittingCheckout}
                  reholding={syncingHold}
                  errorMessage={checkoutError}
                  onReholdSeats={() =>
                    handleApplyHoldSeatIds(checkoutDisplaySeats.map((s) => s.id))
                  }
                  onBackToBooking={() => {
                    setCheckoutError(null);
                    navigateTo('booking');
                  }}
                  onSubmitCheckout={handleSubmitCheckout}
                />
              ) : (
                <div className="flex-1 flex items-center justify-center px-4 py-16">
                  <div className="max-w-md w-full bg-[#0E131F] border border-white/[0.1] rounded-2xl p-8 text-center">
                    <p className="text-sm text-slate-300">
                      {catalogError ?? 'Loading checkout session...'}
                    </p>
                    <button
                      type="button"
                      onClick={() => (catalogError ? void refreshCatalog() : navigateTo('movies'))}
                      className="mt-4 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-500 cursor-pointer"
                    >
                      {catalogError ? 'Retry Loading' : 'Browse Movies'}
                    </button>
                  </div>
                </div>
              ))}

            {activeView === 'confirmation' &&
              (latestBooking ? (
                <ConfirmationView
                  booking={latestBooking}
                  onViewBookings={() => navigateTo('bookings')}
                  onBookMore={() => navigateTo('home')}
                />
              ) : (
                <div className="flex-1 flex items-center justify-center px-4 py-16">
                  <div className="max-w-md w-full bg-[#0E131F] border border-white/[0.1] rounded-2xl p-8 text-center">
                    <p className="text-sm text-slate-300">
                      Your confirmed tickets are stored in My Bookings.
                    </p>
                    <button
                      type="button"
                      onClick={() => navigateTo('bookings')}
                      className="mt-4 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-500 cursor-pointer"
                    >
                      Open My Bookings
                    </button>
                  </div>
                </div>
              ))}

            {activeView === 'bookings' && (
              <BookingsView
                bookings={bookings}
                loading={loadingBookings}
                errorMessage={bookingsError}
                onRefresh={() => void refreshBookings()}
                onCancelBooking={handleCancelBooking}
                onOpenShowMap={(eventId, showtimeId) => {
                  handleChangeShowtime(eventId, showtimeId);
                  navigateTo('booking');
                }}
                onBookSeats={() => navigateTo('movies')}
              />
            )}

            {activeView === 'info' && (
              <InfoView
                section={infoSection}
                onChangeSection={setInfoSection}
                onStartBooking={() => navigateTo('home')}
              />
            )}

            {activeView === 'account' && (
              <AccountView
                profile={account}
                bookingsCount={activeBookingsCount}
                onSaveProfile={handleSaveAccountProfile}
                onViewBookings={() => navigateTo('bookings')}
                onBrowseShows={() => navigateTo('home')}
              />
            )}
          </Suspense>
        </main>

        <Footer
          onNavigateView={navigateTo}
          onNavigateInfo={(section) => {
            setInfoSection(section);
            navigateTo('info');
          }}
        />

        <ToastViewport toasts={toasts} onDismiss={dismissToast} />
      </div>
    </MotionConfig>
  );
}
