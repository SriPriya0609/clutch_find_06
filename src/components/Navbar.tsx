import React, { useState } from 'react';
import { Bell, Menu, ShieldCheck, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import type { AppView } from '../types/domain';

interface NavbarProps {
  currentView: AppView;
  onNavigate: (view: AppView) => void;
  unreadNotifications: number;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentView,
  onNavigate,
  unreadNotifications,
}) => {
  const { user, isAdmin, signOutUser } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const go = (view: AppView) => {
    onNavigate(view);
    setMobileOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <button
          type="button"
          onClick={() => go('home')}
          className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 hover:text-blue-700 transition-colors text-left"
        >
          Lost &amp; Found Detective
        </button>

        {/* Zone 2: Concise single-line nav links */}
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
          <button
            type="button"
            onClick={() => go('browse')}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
              currentView === 'browse'
                ? 'border-blue-600 text-slate-900 font-semibold'
                : 'border-transparent hover:text-slate-900 hover:border-slate-300'
            }`}
          >
            Browse Items
          </button>
          <button
            type="button"
            onClick={() => go('report-lost')}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
              currentView === 'report-lost'
                ? 'border-blue-600 text-slate-900 font-semibold'
                : 'border-transparent hover:text-slate-900 hover:border-slate-300'
            }`}
          >
            Report Lost
          </button>
          <button
            type="button"
            onClick={() => go('report-found')}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
              currentView === 'report-found'
                ? 'border-blue-600 text-slate-900 font-semibold'
                : 'border-transparent hover:text-slate-900 hover:border-slate-300'
            }`}
          >
            Report Found
          </button>
          <button
            type="button"
            onClick={() => go('detective')}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
              currentView === 'detective'
                ? 'border-blue-600 text-slate-900 font-semibold'
                : 'border-transparent hover:text-slate-900 hover:border-slate-300'
            }`}
          >
            AI Detective
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => go('admin')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors inline-flex items-center gap-1.5 ${
                currentView === 'admin'
                  ? 'border-blue-600 text-slate-900 font-semibold'
                  : 'border-transparent hover:text-slate-900 hover:border-slate-300'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5 text-blue-600" />
              Admin
            </button>
          )}
        </nav>

        {/* Zone 3: Primary Account / Dashboard Action */}
        <div className="hidden md:flex items-center gap-3 shrink-0">
          {user ? (
            <>
              <button
                type="button"
                onClick={() => go('dashboard')}
                aria-label="Open notifications and dashboard"
                className="relative p-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors"
              >
                <Bell className="w-4 h-4" />
                {unreadNotifications > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-blue-600 text-white text-[11px] font-semibold tabular-nums flex items-center justify-center">
                    {unreadNotifications > 9 ? '9+' : unreadNotifications}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => go('dashboard')}
                className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              >
                Dashboard
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => go('auth')}
              className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
            >
              Sign In
            </button>
          )}
        </div>

        {/* Mobile menu trigger */}
        <button
          type="button"
          onClick={() => setMobileOpen((o) => !o)}
          aria-label="Toggle navigation menu"
          className="md:hidden p-2 rounded-lg text-slate-700 hover:bg-slate-100"
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="md:hidden border-t border-slate-200 bg-white px-4 py-4 space-y-2">
          <button
            type="button"
            onClick={() => go('browse')}
            className="block w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-100"
          >
            Browse Items
          </button>
          <button
            type="button"
            onClick={() => go('report-lost')}
            className="block w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-100"
          >
            Report Lost Item
          </button>
          <button
            type="button"
            onClick={() => go('report-found')}
            className="block w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-100"
          >
            Report Found Item
          </button>
          <button
            type="button"
            onClick={() => go('detective')}
            className="block w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-100"
          >
            AI Detective Agent
          </button>
          {user ? (
            <>
              <button
                type="button"
                onClick={() => go('dashboard')}
                className="block w-full text-left px-3 py-2.5 rounded-lg text-sm font-semibold text-blue-700 bg-blue-50"
              >
                Dashboard {unreadNotifications > 0 ? `(${unreadNotifications} unread)` : ''}
              </button>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => go('admin')}
                  className="block w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-100"
                >
                  Admin Console
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  signOutUser();
                  setMobileOpen(false);
                }}
                className="block w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-red-600 hover:bg-red-50"
              >
                Sign Out
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => go('auth')}
              className="block w-full text-center px-4 py-2.5 rounded-lg text-sm font-semibold text-white bg-blue-600"
            >
              Sign In or Create Account
            </button>
          )}
        </div>
      )}
    </header>
  );
};
