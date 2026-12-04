import { User } from 'lucide-react';
import type { AppView } from '../types/seatmap';

interface TopBarProps {
  activeView: AppView;
  bookingsCount: number;
  accountName: string;
  onNavigate: (view: AppView) => void;
}

export function TopBar({
  activeView,
  bookingsCount,
  accountName,
  onNavigate,
}: TopBarProps) {
  const navItems: Array<{ id: AppView; label: string; isActive: boolean }> = [
    { id: 'home', label: 'Home', isActive: activeView === 'home' },
    { id: 'movies', label: 'Movies', isActive: activeView === 'movies' },
    {
      id: 'bookings',
      label: bookingsCount > 0 ? `My Bookings (${bookingsCount})` : 'My Bookings',
      isActive: activeView === 'bookings',
    },
  ];

  const firstName = accountName.trim().split(/\s+/)[0] || '';

  return (
    <header className="sticky top-0 z-30 flex items-center justify-between gap-4 sm:gap-8 px-3 sm:px-6 py-3.5 bg-[#07090E]/92 backdrop-blur-xl border-b border-white/[0.08] shrink-0 print:hidden">
      <a
        href="#home"
        onClick={(e) => {
          e.preventDefault();
          onNavigate('home');
        }}
        className="font-display text-base sm:text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
      >
        SeatMap
      </a>

      <nav
        aria-label="Primary"
        className="flex items-center gap-3 sm:gap-6 overflow-x-auto no-scrollbar min-w-0"
      >
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onNavigate(item.id)}
            aria-current={item.isActive ? 'page' : undefined}
            className={`text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
              item.isActive
                ? 'text-white border-blue-500'
                : 'text-slate-400 border-transparent hover:text-white'
            }`}
          >
            {item.label}
          </button>
        ))}
      </nav>

      <div className="flex items-center shrink-0">
        <button
          type="button"
          onClick={() => onNavigate('account')}
          aria-label="Profile and Sign In"
          className={`inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
            activeView === 'account'
              ? 'bg-blue-600/20 border-blue-500/60 text-white'
              : 'bg-[#0E131F] border-white/[0.12] text-slate-200 hover:border-white/30 hover:text-white'
          }`}
        >
          <User className="w-3.5 h-3.5 text-blue-400 shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline">
            {firstName ? firstName : 'Profile / Sign In'}
          </span>
          <span className="sm:hidden">{firstName ? firstName : 'Sign In'}</span>
        </button>
      </div>
    </header>
  );
}
