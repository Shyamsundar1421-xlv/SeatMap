import { Check, RefreshCw, Ticket, User } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { AccountProfile } from '../types/seatmap';
import { createSessionId } from '../utils/api';

interface AccountViewProps {
  profile: AccountProfile;
  bookingsCount: number;
  onSaveProfile: (next: AccountProfile) => void;
  onViewBookings: () => void;
  onBrowseShows: () => void;
}

export function AccountView({
  profile,
  bookingsCount,
  onSaveProfile,
  onViewBookings,
  onBrowseShows,
}: AccountViewProps) {
  const [name, setName] = useState(profile.name);
  const [email, setEmail] = useState(profile.email);
  const [phone, setPhone] = useState(profile.phone);
  const [formError, setFormError] = useState<string | null>(null);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);
  const savedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (savedTimerRef.current !== null) {
        window.clearTimeout(savedTimerRef.current);
      }
    };
  }, []);

  const showTransientSaved = (msg: string) => {
    if (savedTimerRef.current !== null) {
      window.clearTimeout(savedTimerRef.current);
    }
    setSavedMessage(msg);
    savedTimerRef.current = window.setTimeout(() => {
      setSavedMessage(null);
      savedTimerRef.current = null;
    }, 3000);
  };

  const handleSave = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const cleanName = name.trim();
    const cleanEmail = email.trim();
    const cleanPhone = phone.trim();

    if (cleanName.length < 2) {
      setFormError('Please enter your full name (at least 2 characters).');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setFormError('Please enter a valid email address.');
      return;
    }
    if (cleanPhone.length > 0 && !/^[0-9+().\s-]+$/.test(cleanPhone)) {
      setFormError('Phone number may only contain digits, spaces, +, (), and hyphens.');
      return;
    }

    onSaveProfile({
      ...profile,
      name: cleanName,
      email: cleanEmail,
      phone: cleanPhone,
    });
    showTransientSaved('Profile details saved for faster checkout.');
  };

  const handleSignOutReset = () => {
    const nextSessionId = createSessionId();
    setName('');
    setEmail('');
    setPhone('');
    setFormError(null);
    onSaveProfile({
      sessionId: nextSessionId,
      name: '',
      email: '',
      phone: '',
    });
    showTransientSaved('Started a fresh guest session.');
  };

  const isSignedIn = Boolean(profile.name.trim() && profile.email.trim());

  return (
    <div className="flex-1 bg-[#07090E] text-slate-100">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10">
        <div className="pb-6 border-b border-white/[0.08] flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-white">
              {isSignedIn ? `Signed in as ${profile.name}` : 'Profile & Guest Sign In'}
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Save your attendee details for faster ticket checkout and manage your active session.
            </p>
          </div>
          <button
            type="button"
            onClick={onViewBookings}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0E131F] border border-white/[0.12] rounded-lg hover:border-white/30 cursor-pointer shrink-0 whitespace-nowrap"
          >
            <Ticket className="w-3.5 h-3.5 text-blue-400" aria-hidden="true" />
            <span>My Bookings ({bookingsCount})</span>
          </button>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-6">
          <form
            onSubmit={handleSave}
            noValidate
            className="bg-[#0E131F] border border-white/[0.1] rounded-xl p-6 space-y-4"
          >
            <div className="flex items-center gap-2 text-sm font-bold text-white font-display">
              <User className="w-4 h-4 text-blue-400" aria-hidden="true" />
              {isSignedIn ? 'Attendee Profile' : 'Guest Sign In'}
            </div>

            {formError && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-red-950/50 border border-red-500/40 text-xs text-red-200"
              >
                {formError}
              </div>
            )}

            {savedMessage && (
              <div
                role="status"
                className="p-3 rounded-lg bg-emerald-950/50 border border-emerald-500/40 text-xs text-emerald-200 flex items-center gap-2"
              >
                <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{savedMessage}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="acct-name"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  Full Name
                </label>
                <input
                  id="acct-name"
                  type="text"
                  required
                  autoComplete="name"
                  aria-invalid={Boolean(formError && name.trim().length < 2)}
                  placeholder="Jordan Taylor"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  className="w-full px-3.5 py-2.5 text-sm bg-[#07090E] border border-white/[0.12] rounded-lg text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label
                  htmlFor="acct-email"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  Email Address
                </label>
                <input
                  id="acct-email"
                  type="email"
                  required
                  autoComplete="email"
                  aria-invalid={Boolean(formError && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))}
                  placeholder="jordan@example.com"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  className="w-full px-3.5 py-2.5 text-sm bg-[#07090E] border border-white/[0.12] rounded-lg text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="acct-phone"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Mobile Phone (Optional)
              </label>
              <input
                id="acct-phone"
                type="tel"
                autoComplete="tel"
                aria-invalid={Boolean(formError && phone.trim().length > 0 && !/^[0-9+().\s-]+$/.test(phone.trim()))}
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  if (formError) setFormError(null);
                }}
                placeholder="(415) 555-0194"
                className="w-full px-3.5 py-2.5 text-sm bg-[#07090E] border border-white/[0.12] rounded-lg text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-500 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
              >
                {isSignedIn ? 'Update Profile' : 'Save & Continue as Guest'}
              </button>

              <button
                type="button"
                onClick={onBrowseShows}
                className="text-xs font-medium text-blue-400 hover:underline cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                Browse Movies
              </button>
            </div>
          </form>

          <section className="bg-[#0E131F] border border-white/[0.1] rounded-xl p-6">
            <h2 className="font-display text-sm font-bold text-white">
              Device Booking Session & Demo Controls
            </h2>
            <p className="mt-1 text-xs text-slate-400 leading-relaxed">
              Venue baseline occupancy is seeded separately from your reservations. Starting a fresh session releases uncommitted temporary seat holds from this session while preserving all confirmed bookings safely in SQLite.
            </p>

            <div className="mt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 bg-[#07090E] border border-white/[0.08] rounded-lg">
              <code className="font-mono text-xs text-blue-300 break-all">
                {profile.sessionId}
              </code>
              <button
                type="button"
                onClick={handleSignOutReset}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-[#182032] border border-[#2A344B] rounded-md hover:bg-[#1F2940] cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                {isSignedIn ? 'Sign Out & New Session' : 'Reset Demo Session'}
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
