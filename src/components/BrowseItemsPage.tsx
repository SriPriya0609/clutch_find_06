import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Lock,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  fetchPublicFoundItems,
  fetchPublicLostItems,
  fetchUserLostItems,
  submitOwnershipClaim,
} from '../lib/firestoreService';
import { FIELD_LIMITS } from '../lib/validation';
import { ITEM_CATEGORIES } from '../types/domain';
import type { AppView, FoundItem, LostItem } from '../types/domain';
import { ItemImage } from './ItemImage';

interface BrowseItemsPageProps {
  onNavigate: (view: AppView) => void;
  onClaimSubmitted: () => void;
}

const PAGE_SIZE = 9;

export const BrowseItemsPage: React.FC<BrowseItemsPageProps> = ({
  onNavigate,
  onClaimSubmitted,
}) => {
  const { user, userProfile, emailVerified } = useAuth();

  const [listingType, setListingType] = useState<'found' | 'lost'>('found');
  const [lostItems, setLostItems] = useState<LostItem[]>([]);
  const [foundItems, setFoundItems] = useState<FoundItem[]>([]);
  const [myLostItems, setMyLostItems] = useState<LostItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [locationFilter, setLocationFilter] = useState('');
  const [colourFilter, setColourFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'name'>('newest');
  const [page, setPage] = useState(1);

  // Claim Modal
  const [selectedFound, setSelectedFound] = useState<FoundItem | null>(null);
  const [selectedLostId, setSelectedLostId] = useState('');
  const [claimAnswers, setClaimAnswers] = useState('');
  const [claimBusy, setClaimBusy] = useState(false);
  const [claimError, setClaimError] = useState('');
  const [claimSuccess, setClaimSuccess] = useState('');

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const [fList, lList] = await Promise.all([
          fetchPublicFoundItems(60),
          fetchPublicLostItems(60),
        ]);
        if (!active) return;
        setFoundItems(fList.filter((i) => i.status !== 'removed'));
        setLostItems(lList.filter((i) => i.status !== 'removed'));
        if (user) {
          const mine = await fetchUserLostItems(user.uid);
          if (active) {
            setMyLostItems(mine.filter((m) => m.status !== 'removed'));
            if (mine.length > 0) setSelectedLostId(mine[0].id);
          }
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [user]);

  const filteredItems = useMemo(() => {
    const base = listingType === 'found' ? foundItems : lostItems;
    const q = searchTerm.trim().toLowerCase();
    const loc = locationFilter.trim().toLowerCase();
    const col = colourFilter.trim().toLowerCase();

    const filtered = base.filter((item) => {
      const dateStr = 'dateFound' in item ? item.dateFound : item.dateLost;
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (loc && !item.location.toLowerCase().includes(loc)) return false;
      if (col && !item.colour.toLowerCase().includes(col)) return false;
      if (dateFilter && dateStr < dateFilter) return false;
      if (q) {
        const haystack = [item.itemName, item.description, item.brand, item.location, item.colour]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...filtered];
    if (sortBy === 'name') {
      sorted.sort((a, b) => a.itemName.localeCompare(b.itemName));
    } else if (sortBy === 'oldest') {
      sorted.sort((a, b) => {
        const dA = 'dateFound' in a ? a.dateFound : a.dateLost;
        const dB = 'dateFound' in b ? b.dateFound : b.dateLost;
        return dA.localeCompare(dB);
      });
    } else {
      sorted.sort((a, b) => {
        const dA = 'dateFound' in a ? a.dateFound : a.dateLost;
        const dB = 'dateFound' in b ? b.dateFound : b.dateLost;
        return dB.localeCompare(dA);
      });
    }
    return sorted;
  }, [
    listingType,
    foundItems,
    lostItems,
    searchTerm,
    categoryFilter,
    locationFilter,
    colourFilter,
    dateFilter,
    statusFilter,
    sortBy,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / PAGE_SIZE));
  const pagedItems = filteredItems.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const handleOpenClaim = (found: FoundItem) => {
    setClaimError('');
    setClaimSuccess('');
    setClaimAnswers('');
    setSelectedFound(found);
  };

  const handleSubmitClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFound || !user) return;
    setClaimError('');

    if (!emailVerified) {
      setClaimError('Please verify your email address before submitting an ownership claim.');
      return;
    }

    const lostMatch = myLostItems.find((m) => m.id === selectedLostId);
    if (!lostMatch) {
      setClaimError('Please file a Lost Item Report first so ownership claims link to your report.');
      return;
    }
    if (claimAnswers.trim().length < FIELD_LIMITS.claimAnswersMin) {
      setClaimError('Please provide detailed verification answers (at least 10 characters).');
      return;
    }

    setClaimBusy(true);
    try {
      const prompt =
        selectedFound.verificationQuestionPrompt ||
        'Describe unique marks, serial digits, or contents that prove ownership.';

      await submitOwnershipClaim({
        lostItem: lostMatch,
        foundItem: selectedFound,
        claimantId: user.uid,
        claimantName: userProfile?.displayName || user.displayName || 'Claimant',
        verificationQuestions: [prompt],
        claimantAnswers: claimAnswers.trim(),
      });
      setClaimSuccess('Verification request sent! The finder will review your answers and notify you.');
      onClaimSubmitted();
    } catch (err) {
      setClaimError(err instanceof Error ? err.message : 'Failed to submit claim.');
    } finally {
      setClaimBusy(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Browse Lost &amp; Found Registry
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Search public listings by item name, category, location, date, colour, or status. Sensitive clues remain hidden until verified.
          </p>
        </div>

        {/* Segmented Control */}
        <div className="inline-flex items-center p-1 bg-slate-200/70 rounded-xl self-start">
          <button
            type="button"
            onClick={() => {
              setListingType('found');
              setStatusFilter('all');
              setPage(1);
            }}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              listingType === 'found'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Found Items ({foundItems.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setListingType('lost');
              setStatusFilter('all');
              setPage(1);
            }}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              listingType === 'lost'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Lost Reports ({lostItems.length})
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 mb-8">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 mb-3">
          <SlidersHorizontal className="w-3.5 h-3.5 text-blue-600" />
          <span>Filter &amp; Sort</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <div className="lg:col-span-2 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setPage(1);
              }}
              placeholder="Search item name, brand, keywords..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            <option value="all">All Categories</option>
            {ITEM_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <input
            type="text"
            value={locationFilter}
            onChange={(e) => {
              setLocationFilter(e.target.value);
              setPage(1);
            }}
            placeholder="Filter location..."
            className="px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
          />

          <input
            type="text"
            value={colourFilter}
            onChange={(e) => {
              setColourFilter(e.target.value);
              setPage(1);
            }}
            placeholder="Colour..."
            className="px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
          />

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'newest' | 'oldest' | 'name')}
            className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            <option value="newest">Newest First</option>
            <option value="oldest">Oldest First</option>
            <option value="name">Name (A–Z)</option>
          </select>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <span>From Date:</span>
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => {
                setDateFilter(e.target.value);
                setPage(1);
              }}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
            />
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-600">
            <span>Status:</span>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
            >
              <option value="all">All Active Statuses</option>
              {listingType === 'found' ? (
                <>
                  <option value="available">Available</option>
                  <option value="claim_pending">Claim Pending</option>
                  <option value="recovered">Recovered</option>
                </>
              ) : (
                <>
                  <option value="open">Open</option>
                  <option value="matched">Matched</option>
                  <option value="recovered">Recovered</option>
                </>
              )}
            </select>
          </div>

          {(searchTerm || categoryFilter !== 'all' || locationFilter || colourFilter || dateFilter || statusFilter !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setSearchTerm('');
                setCategoryFilter('all');
                setLocationFilter('');
                setColourFilter('');
                setDateFilter('');
                setStatusFilter('all');
                setPage(1);
              }}
              className="text-xs font-semibold text-blue-600 hover:text-blue-700"
            >
              Clear All Filters
            </button>
          )}
        </div>
      </div>

      {/* Results Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div key={n} className="bg-white border border-slate-200 rounded-2xl overflow-hidden animate-pulse">
              <div className="h-48 bg-slate-200" />
              <div className="p-5 space-y-3">
                <div className="h-4 bg-slate-200 rounded w-3/4" />
                <div className="h-3 bg-slate-100 rounded w-1/2" />
                <div className="h-10 bg-slate-100 rounded" />
              </div>
            </div>
          ))}
        </div>
      ) : pagedItems.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center">
          <h2 className="text-lg font-bold text-slate-900">No matching listings found</h2>
          <p className="mt-2 text-sm text-slate-600 max-w-md mx-auto">
            Try clearing a filter or submit a new report so our AI matching engine can alert you when a match arrives.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('report-lost')}
              className="px-4 py-2 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700"
            >
              Report Lost Item
            </button>
            <button
              type="button"
              onClick={() => onNavigate('report-found')}
              className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50"
            >
              Report Found Item
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {pagedItems.map((item) => {
              const isFound = 'dateFound' in item;
              const dateVal = isFound ? item.dateFound : item.dateLost;
              return (
                <article
                  key={item.id}
                  className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col hover:border-slate-300 transition-colors"
                >
                  <ItemImage
                    src={item.imageUrl}
                    alt={item.itemName}
                    category={item.category}
                    className="w-full h-48 object-cover"
                  />
                  <div className="p-5 flex-1 flex flex-col">
                    <div className="flex items-center gap-2 text-xs text-slate-500 mb-1.5">
                      <span className="font-medium text-slate-700">{item.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{dateVal}</span>
                      <span aria-hidden="true">·</span>
                      <span className="capitalize">{item.status.replace('_', ' ')}</span>
                    </div>

                    <h2 className="text-base font-bold text-slate-900 line-clamp-1">
                      {item.itemName}
                    </h2>

                    <p className="mt-2 text-sm text-slate-600 line-clamp-3 flex-1">
                      {item.description}
                    </p>

                    <div className="mt-4 pt-3 border-t border-slate-100 text-xs text-slate-500 space-y-1">
                      <div>
                        <span className="font-medium text-slate-700">Location:</span> {item.location}
                      </div>
                      <div>
                        <span className="font-medium text-slate-700">Colour:</span> {item.colour}
                        {item.brand ? ` · Brand: ${item.brand}` : ''}
                      </div>
                    </div>

                    {isFound && item.status !== 'recovered' && (
                      <div className="mt-4">
                        {user?.uid === item.ownerId ? (
                          <span className="block text-center py-2 text-xs font-medium text-slate-500 bg-slate-50 rounded-xl border border-slate-200">
                            Your Found Listing
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleOpenClaim(item as FoundItem)}
                            className="w-full py-2 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors inline-flex items-center justify-center gap-1.5"
                          >
                            <ShieldCheck className="w-3.5 h-3.5" />
                            Request Match &amp; Verify Ownership
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>

          {totalPages > 1 && (
            <div className="mt-8 flex items-center justify-between border-t border-slate-200 pt-5 text-sm">
              <span className="text-slate-600 tabular-nums">
                Page {page} of {totalPages} ({filteredItems.length} results)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="p-2 rounded-lg border border-slate-300 disabled:opacity-40 hover:bg-slate-100"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="p-2 rounded-lg border border-slate-300 disabled:opacity-40 hover:bg-slate-100"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* Ownership Verification Claim Modal */}
      {selectedFound && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4 mb-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Request Ownership Verification
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Item: {selectedFound.itemName} · Found at {selectedFound.location}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedFound(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {!user ? (
              <div className="py-4 text-sm text-slate-600 space-y-4">
                <p>Please sign in to submit an ownership verification claim.</p>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedFound(null);
                    onNavigate('auth');
                  }}
                  className="px-4 py-2 rounded-xl bg-blue-600 text-white text-sm font-semibold"
                >
                  Sign In
                </button>
              </div>
            ) : claimSuccess ? (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-800">
                  {claimSuccess}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedFound(null);
                    onNavigate('dashboard');
                  }}
                  className="w-full py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold"
                >
                  Go to Claim Requests in Dashboard
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmitClaim} className="space-y-4">
                {claimError && (
                  <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                    {claimError}
                  </div>
                )}

                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 flex items-start gap-2.5">
                  <Lock className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                  <span>
                    The finder&apos;s private identifying details stay hidden. Answer the question below accurately so the finder can verify you are the owner.
                  </span>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Link to Your Lost Report *
                  </label>
                  {myLostItems.length === 0 ? (
                    <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">
                      You have no lost item reports yet.{' '}
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedFound(null);
                          onNavigate('report-lost');
                        }}
                        className="font-semibold underline"
                      >
                        Create a Lost Item Report first
                      </button>
                      .
                    </div>
                  ) : (
                    <select
                      value={selectedLostId}
                      onChange={(e) => setSelectedLostId(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                    >
                      {myLostItems.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.itemName} ({m.dateLost})
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Finder&apos;s Verification Question
                  </label>
                  <p className="text-sm font-medium text-slate-900 bg-slate-50 p-3 rounded-xl border border-slate-200">
                    {selectedFound.verificationQuestionPrompt ||
                      'Describe unique marks, serial digits, engravings, or contents inside that prove ownership.'}
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Your Verification Answer *
                  </label>
                  <textarea
                    required
                    rows={4}
                    minLength={10}
                    maxLength={FIELD_LIMITS.claimAnswersMax}
                    value={claimAnswers}
                    onChange={(e) => setClaimAnswers(e.target.value)}
                    placeholder="Share specific private details only the owner would know..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setSelectedFound(null)}
                    className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={claimBusy || myLostItems.length === 0}
                    className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold disabled:opacity-50"
                  >
                    {claimBusy ? 'Submitting...' : 'Submit Claim for Review'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
