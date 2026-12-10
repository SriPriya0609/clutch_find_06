import React from 'react';
import {
  ArrowRight,
  Bot,
  Camera,
  CheckCircle2,
  Lock,
  Search,
  ShieldCheck,
} from 'lucide-react';
import type { AppView, PlatformStats } from '../types/domain';

interface HomePageProps {
  stats: PlatformStats;
  statsLoading: boolean;
  onNavigate: (view: AppView) => void;
}

export const HomePage: React.FC<HomePageProps> = ({ stats, statsLoading, onNavigate }) => {
  return (
    <div className="bg-slate-50 text-slate-900">
      {/* 1. Hero Section */}
      <section className="relative overflow-hidden bg-slate-950 text-white">
        <div
          className="absolute inset-0 opacity-30 pointer-events-none"
          style={{
            backgroundImage:
              'radial-gradient(circle at 20% 20%, rgba(37, 99, 235, 0.35), transparent 50%), radial-gradient(circle at 80% 70%, rgba(14, 165, 233, 0.2), transparent 45%)',
          }}
        />
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-xs font-semibold tracking-wider text-blue-400 mb-3">
                Lost something? Let AI find it.
              </p>
              <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-white leading-[1.1] [text-wrap:balance]">
                Your Lost Belongings Deserve a Second Chance.
              </h1>
              <p className="mt-5 text-base sm:text-lg text-slate-300 leading-relaxed max-w-xl">
                Upload a photo or describe what went missing. Our AI matching engine cross-checks visual clues, categories, locations, and timestamps against verified found reports—and protects private details until ownership is confirmed.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onNavigate('report-lost')}
                  className="px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                >
                  Report Lost Item
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('report-found')}
                  className="px-6 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  Report Found Item
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('browse')}
                  className="px-4 py-3 text-sm font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0"
                >
                  Browse Public Listings
                </button>
              </div>
            </div>

            <div className="lg:col-span-6 flex items-stretch">
              <div className="relative w-full rounded-2xl overflow-hidden border border-slate-800 bg-slate-900 min-h-[280px] lg:min-h-[380px]">
                <img
                  src="/src/assets/images/hero_detective_showcase_1796895008814.jpg"
                  alt="Everyday personal items analyzed by Lost & Found Detective"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/20 to-transparent" />
                <div className="absolute bottom-5 left-5 right-5 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-200">
                  <span>Multimodal Image &amp; Metadata Matching</span>
                  <span className="text-slate-300">Private Ownership Verification</span>
                </div>
              </div>
            </div>
          </div>

          {/* Real Database Statistics Strip */}
          <div className="mt-14 pt-10 border-t border-slate-800/80 grid grid-cols-1 sm:grid-cols-3 gap-6">
            <div>
              <div className="text-3xl font-bold text-white tabular-nums">
                {statsLoading ? '—' : stats.lostCount.toLocaleString()}
              </div>
              <div className="mt-1 text-sm text-slate-400">Active &amp; Historical Lost Reports</div>
            </div>
            <div>
              <div className="text-3xl font-bold text-white tabular-nums">
                {statsLoading ? '—' : stats.foundCount.toLocaleString()}
              </div>
              <div className="mt-1 text-sm text-slate-400">Found Items Logged in Database</div>
            </div>
            <div>
              <div className="text-3xl font-bold text-blue-400 tabular-nums">
                {statsLoading ? '—' : stats.recoveredCount.toLocaleString()}
              </div>
              <div className="mt-1 text-sm text-slate-400">Verified Item Recoveries Completed</div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. How It Works */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-20">
        <div className="max-w-2xl mb-12">
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 [text-wrap:balance]">
            How AI-Assisted Recovery Works
          </h2>
          <p className="mt-3 text-base text-slate-600">
            Four structured steps connect owners and finders without exposing private personal details.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8 border-t border-slate-200 pt-10">
          <div>
            <h3 className="text-base font-bold text-slate-900">01. Submit Item Report</h3>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              Log a lost or found item with photos, brand, color, date, and location. Finders store hidden identifying details in a protected vault.
            </p>
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900">02. Weighted AI Analysis</h3>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              Gemini Vision extracts physical tags and compares visual clues alongside deterministic location, date, color, and category scores.
            </p>
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900">03. Ownership Verification</h3>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              Claimants answer private verification questions about hidden features. Finders inspect the answers and retain full human approval authority.
            </p>
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900">04. Safe Return &amp; Record</h3>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              Once approved, both parties coordinate handoff and record the verified recovery in the platform audit ledger.
            </p>
          </div>
        </div>
      </section>

      {/* 3. Asymmetric Capabilities Bento */}
      <section className="bg-white border-y border-slate-200 py-16 lg:py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl mb-12">
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 [text-wrap:balance]">
              Built for Precision, Transparency, and Trust
            </h2>
            <p className="mt-3 text-base text-slate-600">
              Every match explains exactly why two reports align—and every sensitive clue stays protected until verified.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Marquee Feature */}
            <div className="lg:col-span-7 bg-slate-50 border border-slate-200 rounded-2xl overflow-hidden flex flex-col">
              <div className="aspect-[16/9] w-full overflow-hidden bg-slate-200">
                <img
                  src="/src/assets/images/feature_ai_matching_1796895093791.jpg"
                  alt="Overhead view of personal items inspected for visual attribute extraction"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-6 sm:p-8">
                <div className="flex items-center gap-2 text-xs font-medium text-blue-700 mb-2">
                  <Camera className="w-4 h-4" />
                  <span>Transparent Multi-Factor Scoring</span>
                </div>
                <h3 className="text-xl font-bold text-slate-900">
                  Explainable Confidence Tiers—Never Black-Box Guesses
                </h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  Rather than claiming an arbitrary percentage, our matching engine breaks every suggestion into six visible weights: AI visual similarity (25%), description overlap (25%), category (15%), color and brand (15%), location (10%), and date proximity (10%).
                </p>
              </div>
            </div>

            {/* Stacked Capabilities */}
            <div className="lg:col-span-5 flex flex-col gap-6">
              <div className="flex-1 bg-slate-50 border border-slate-200 rounded-2xl p-6 sm:p-7">
                <div className="flex items-center gap-2 text-xs font-medium text-slate-700 mb-2">
                  <Lock className="w-4 h-4 text-blue-600" />
                  <span>Hidden Verification Vault</span>
                </div>
                <h3 className="text-lg font-bold text-slate-900">
                  Protected Identifying Secrets
                </h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  Serial numbers, engravings, and bag contents are isolated in a private Firestore subcollection accessible only to the finder and administrators—preventing false claims.
                </p>
              </div>

              <div className="flex-1 bg-slate-50 border border-slate-200 rounded-2xl p-6 sm:p-7">
                <div className="flex items-center gap-2 text-xs font-medium text-slate-700 mb-2">
                  <Bot className="w-4 h-4 text-blue-600" />
                  <span>Conversational Investigation</span>
                </div>
                <h3 className="text-lg font-bold text-slate-900">
                  AI Detective Assistant
                </h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  Chat with the Detective Agent to spot missing clues in your report, compare match breakdowns, and prepare clear ownership verification answers.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('detective')}
                  className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-blue-600 hover:text-blue-700"
                >
                  Open AI Detective
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4. Final Action Strip */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="bg-slate-900 text-white rounded-2xl p-8 sm:p-12 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
          <div className="max-w-xl">
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight [text-wrap:balance]">
              Ready to Search or File a Report?
            </h2>
            <p className="mt-2 text-sm sm:text-base text-slate-300">
              Browse verified public listings right away or sign in to run automated AI matching across all found reports.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('browse')}
              className="px-5 py-3 rounded-xl bg-white text-slate-900 hover:bg-slate-100 text-sm font-semibold transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <Search className="w-4 h-4" />
              Search Database
            </button>
            <button
              type="button"
              onClick={() => onNavigate('report-lost')}
              className="px-5 py-3 rounded-xl bg-blue-600 text-white hover:bg-blue-500 text-sm font-semibold transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <CheckCircle2 className="w-4 h-4" />
              File Lost Report
            </button>
          </div>
        </div>
      </section>

      {/* 5. Quiet Footer */}
      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6 text-sm text-slate-600">
          <div>
            <div className="font-bold text-slate-900">The Lost &amp; Found Detective</div>
            <p className="text-xs text-slate-500 mt-1">
              AI-assisted item recovery with human-verified ownership.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-xs font-medium">
            <button type="button" onClick={() => onNavigate('browse')} className="hover:text-slate-900">
              Search Listings
            </button>
            <button type="button" onClick={() => onNavigate('report-lost')} className="hover:text-slate-900">
              Report Lost
            </button>
            <button type="button" onClick={() => onNavigate('report-found')} className="hover:text-slate-900">
              Report Found
            </button>
            <button type="button" onClick={() => onNavigate('detective')} className="hover:text-slate-900">
              AI Detective
            </button>
            <span className="inline-flex items-center gap-1 text-slate-500">
              <ShieldCheck className="w-3.5 h-3.5 text-blue-600" />
              support@lostfounddetective.app
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
};
