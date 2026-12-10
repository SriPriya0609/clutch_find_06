import React, { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  Bot,
  Check,
  CheckCircle2,
  Edit3,
  Loader2,
  Lock,
  LogOut,
  Package,
  SearchCheck,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { requestAiMatching, requestClaimAdvisory } from '../lib/api';
import {
  completeRecoveryHandoff,
  deleteFoundItemReport,
  deleteLostItemReport,
  disputeRejectedClaim,
  fetchFoundItemSecrets,
  fetchPublicFoundItems,
  fetchUserClaims,
  fetchUserFoundItems,
  fetchUserLostItems,
  fetchUserMatches,
  fetchUserNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  reviewClaimDecision,
  saveMatchSuggestions,
  submitOwnershipClaim,
  updateFoundItemReport,
  updateLostItemReport,
} from '../lib/firestoreService';
import { formatSafeDate } from '../lib/validation';
import type {
  AppView,
  ClaimRecord,
  ContactPreference,
  FoundItem,
  FoundItemSecrets,
  LostItem,
  MatchRecord,
  NotificationItem,
} from '../types/domain';
import { ItemImage } from './ItemImage';

type DashboardTab = 'lost' | 'found' | 'matches' | 'claims' | 'notifications' | 'profile';

interface UserDashboardProps {
  onNavigate: (view: AppView) => void;
  onDataChanged: () => void;
}

export const UserDashboard: React.FC<UserDashboardProps> = ({ onNavigate, onDataChanged }) => {
  const {
    user,
    userProfile,
    privateInfo,
    emailVerified,
    signOutUser,
    updateAccountProfile,
  } = useAuth();

  const [tab, setTab] = useState<DashboardTab>('matches');
  const [loading, setLoading] = useState(true);
  const [lostItems, setLostItems] = useState<LostItem[]>([]);
  const [foundItems, setFoundItems] = useState<FoundItem[]>([]);
  const [matches, setMatches] = useState<MatchRecord[]>([]);
  const [claims, setClaims] = useState<ClaimRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [actionError, setActionError] = useState('');
  const [actionSuccess, setActionSuccess] = useState('');

  // Scan matches state
  const [scanningId, setScanningId] = useState<string | null>(null);

  // Edit modals
  const [editingLost, setEditingLost] = useState<LostItem | null>(null);
  const [editingFound, setEditingFound] = useState<FoundItem | null>(null);
  const [editBusy, setEditBusy] = useState(false);

  // Claim submission from Match card
  const [claimMatch, setClaimMatch] = useState<MatchRecord | null>(null);
  const [claimPrompt, setClaimPrompt] = useState('');
  const [claimAnswerInput, setClaimAnswerInput] = useState('');
  const [claimBusy, setClaimBusy] = useState(false);

  // Finder claim review modal
  const [reviewClaim, setReviewClaim] = useState<ClaimRecord | null>(null);
  const [reviewSecrets, setReviewSecrets] = useState<FoundItemSecrets | null>(null);
  const [reviewNote, setReviewNote] = useState('');
  const [advisoryResult, setAdvisoryResult] = useState<{
    alignmentSummary: string;
    keyMatches: string[];
    discrepancies: string[];
    advisoryNote: string;
  } | null>(null);
  const [advisoryBusy, setAdvisoryBusy] = useState(false);
  const [reviewBusy, setReviewBusy] = useState(false);

  // Profile form
  const [profName, setProfName] = useState('');
  const [profPhone, setProfPhone] = useState('');
  const [profPref, setProfPref] = useState<ContactPreference>('in_app');
  const [profNotifyMatches, setProfNotifyMatches] = useState(true);
  const [profNotifyClaims, setProfNotifyClaims] = useState(true);
  const [profBusy, setProfBusy] = useState(false);

  const loadDashboard = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const [l, f, m, c, n] = await Promise.all([
        fetchUserLostItems(user.uid),
        fetchUserFoundItems(user.uid),
        fetchUserMatches(user.uid),
        fetchUserClaims(user.uid),
        fetchUserNotifications(user.uid),
      ]);
      setLostItems(l);
      setFoundItems(f);
      setMatches(m);
      setClaims(c);
      setNotifications(n);
      onDataChanged();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not load dashboard data.');
    } finally {
      setLoading(false);
    }
  }, [user, onDataChanged]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    if (userProfile) setProfName(userProfile.displayName);
    if (privateInfo) {
      setProfPhone(privateInfo.phone || '');
      setProfPref(privateInfo.preferredContact);
      setProfNotifyMatches(privateInfo.notifyMatches);
      setProfNotifyClaims(privateInfo.notifyClaims);
    }
  }, [userProfile, privateInfo]);

  if (!user) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center">
        <h1 className="text-2xl font-bold text-slate-900">Protected Dashboard</h1>
        <p className="mt-2 text-sm text-slate-600">
          Please sign in to view your lost &amp; found reports, AI matches, and claim verification requests.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('auth')}
          className="mt-6 px-6 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700"
        >
          Sign In
        </button>
      </div>
    );
  }

  const pendingClaimsCount = claims.filter((c) => c.status === 'pending' || c.status === 'disputed').length;
  const recoveredCount =
    lostItems.filter((i) => i.status === 'recovered').length +
    foundItems.filter((i) => i.status === 'recovered').length;
  const unreadCount = notifications.filter((n) => !n.read).length;

  const handleRunScan = async (lost: LostItem) => {
    if (!emailVerified) {
      setActionError('Please verify your email address before running AI match scans.');
      return;
    }
    setActionError('');
    setActionSuccess('');
    setScanningId(lost.id);

    try {
      const publicFound = await fetchPublicFoundItems(40);
      const candidates = publicFound.filter(
        (f) => f.status !== 'recovered' && f.status !== 'removed' && f.ownerId !== user.uid
      );
      if (candidates.length === 0) {
        setActionSuccess('No active found-item listings from other users are currently available to compare.');
        return;
      }

      const { matches: foundMatches } = await requestAiMatching({
        lostItem: {
          id: lost.id,
          itemName: lost.itemName,
          category: lost.category,
          description: lost.description,
          colour: lost.colour,
          brand: lost.brand,
          location: lost.location,
          dateStr: lost.dateLost,
          distinctiveFeatures: lost.distinctiveFeatures,
          aiVisualSummary: lost.aiVisualSummary,
          aiExtractedTags: lost.aiExtractedTags,
          imageUrl: lost.imageUrl,
        },
        foundItems: candidates.map((f) => ({
          id: f.id,
          itemName: f.itemName,
          category: f.category,
          description: f.description,
          colour: f.colour,
          brand: f.brand,
          location: f.location,
          dateStr: f.dateFound,
          aiVisualSummary: f.aiVisualSummary,
          aiExtractedTags: f.aiExtractedTags,
          imageUrl: f.imageUrl,
        })),
      });

      const foundMap = new Map(candidates.map((f) => [f.id, f]));
      const hydrated = foundMatches
        .map((m) => {
          const f = foundMap.get(m.foundItemId);
          return f ? { ...m, foundItem: f } : null;
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      if (hydrated.length > 0) {
        await saveMatchSuggestions({ lostItem: lost, matches: hydrated, actorId: user.uid });
        setActionSuccess(`AI Detective discovered ${hydrated.length} potential match(es) for "${lost.itemName}".`);
        await loadDashboard();
        setTab('matches');
      } else {
        setActionSuccess(`No new plausible matches met the confidence threshold for "${lost.itemName}".`);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Match scan failed.');
    } finally {
      setScanningId(null);
    }
  };

  const handleOpenClaimFromMatch = async (m: MatchRecord) => {
    setActionError('');
    setClaimAnswerInput('');
    const publicFound = await fetchPublicFoundItems(60);
    const targetFound = publicFound.find((f) => f.id === m.foundItemId);
    setClaimPrompt(
      targetFound?.verificationQuestionPrompt ||
        'Describe unique marks, serial digits, engravings, or contents inside that prove ownership.'
    );
    setClaimMatch(m);
  };

  const handleSubmitClaimFromMatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!claimMatch) return;
    setClaimBusy(true);
    setActionError('');
    try {
      const lostObj = lostItems.find((l) => l.id === claimMatch.lostItemId);
      const publicFound = await fetchPublicFoundItems(60);
      const foundObj = publicFound.find((f) => f.id === claimMatch.foundItemId);
      if (!lostObj || !foundObj) {
        throw new Error('Could not locate linked lost or found item record.');
      }

      await submitOwnershipClaim({
        matchId: claimMatch.id,
        lostItem: lostObj,
        foundItem: foundObj,
        claimantId: user.uid,
        claimantName: userProfile?.displayName || user.displayName || 'Claimant',
        verificationQuestions: [claimPrompt],
        claimantAnswers: claimAnswerInput.trim(),
      });
      setClaimMatch(null);
      setActionSuccess('Ownership verification claim sent to the finder.');
      await loadDashboard();
      setTab('claims');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to send verification claim.');
    } finally {
      setClaimBusy(false);
    }
  };

  const handleOpenFinderReview = async (claim: ClaimRecord) => {
    setReviewClaim(claim);
    setReviewNote(claim.finderDecisionNote || '');
    setAdvisoryResult(null);
    setReviewSecrets(null);
    try {
      const secrets = await fetchFoundItemSecrets(claim.foundItemId);
      setReviewSecrets(secrets);
    } catch {
      // ignore if unavailable
    }
  };

  const handleRunAdvisoryComparison = async () => {
    if (!reviewClaim || !reviewSecrets) return;
    setAdvisoryBusy(true);
    try {
      const res = await requestClaimAdvisory({
        itemName: reviewClaim.itemName,
        verificationQuestions: reviewClaim.verificationQuestions,
        claimantAnswers: reviewClaim.claimantAnswers,
        secretFeatures: reviewSecrets.secretFeatures,
      });
      setAdvisoryResult(res);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Advisory comparison failed.');
    } finally {
      setAdvisoryBusy(false);
    }
  };

  const handleFinderDecision = async (decision: 'approved' | 'rejected') => {
    if (!reviewClaim) return;
    setReviewBusy(true);
    try {
      await reviewClaimDecision({
        claim: reviewClaim,
        actorId: user.uid,
        decision,
        finderDecisionNote: reviewNote,
        aiComparisonSummary: advisoryResult?.alignmentSummary,
      });
      setReviewClaim(null);
      setActionSuccess(`Claim marked as ${decision}. The claimant has been notified.`);
      await loadDashboard();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not update claim decision.');
    } finally {
      setReviewBusy(false);
    }
  };

  const handleCompleteRecovery = async (claim: ClaimRecord) => {
    const linkedFound = foundItems.find((f) => f.id === claim.foundItemId);
    const linkedLost = lostItems.find((l) => l.id === claim.lostItemId);
    const category = linkedFound?.category || linkedLost?.category || 'Other';
    const location = linkedFound?.location || linkedLost?.location || 'Verified Handoff';
    try {
      await completeRecoveryHandoff({
        claim,
        actorId: user.uid,
        category,
        location,
      });
      setActionSuccess(`Recovery recorded for "${claim.itemName}"!`);
      await loadDashboard();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not complete recovery.');
    }
  };

  const handleDisputeClaim = async (claim: ClaimRecord) => {
    const reason = window.prompt('Briefly explain why you are disputing this rejection for admin review:');
    if (!reason || reason.trim().length < 5) return;
    try {
      await disputeRejectedClaim({
        claim,
        actorId: user.uid,
        disputeReason: reason.trim(),
      });
      setActionSuccess('Claim escalated for administrator dispute review.');
      await loadDashboard();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to file dispute.');
    }
  };

  const handleSaveLostEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingLost) return;
    setEditBusy(true);
    try {
      await updateLostItemReport(editingLost.id, {
        itemName: editingLost.itemName,
        description: editingLost.description,
        location: editingLost.location,
        colour: editingLost.colour,
        brand: editingLost.brand,
        distinctiveFeatures: editingLost.distinctiveFeatures,
      });
      setEditingLost(null);
      setActionSuccess('Lost report updated.');
      await loadDashboard();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not update report.');
    } finally {
      setEditBusy(false);
    }
  };

  const handleSaveFoundEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingFound) return;
    setEditBusy(true);
    try {
      await updateFoundItemReport(editingFound.id, {
        itemName: editingFound.itemName,
        description: editingFound.description,
        location: editingFound.location,
        colour: editingFound.colour,
        brand: editingFound.brand,
      });
      setEditingFound(null);
      setActionSuccess('Found report updated.');
      await loadDashboard();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not update report.');
    } finally {
      setEditBusy(false);
    }
  };

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfBusy(true);
    setActionError('');
    setActionSuccess('');
    try {
      await updateAccountProfile({
        displayName: profName,
        phone: profPhone,
        preferredContact: profPref,
        notifyMatches: profNotifyMatches,
        notifyClaims: profNotifyClaims,
      });
      setActionSuccess('Profile and notification preferences saved.');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not save profile.');
    } finally {
      setProfBusy(false);
    }
  };

  const tierLabel = (tier: MatchRecord['confidenceTier']) => {
    if (tier === 'high') return 'High potential match';
    if (tier === 'possible') return 'Possible match';
    return 'Low potential match';
  };

  const tierTone = (tier: MatchRecord['confidenceTier']) => {
    if (tier === 'high') return 'text-emerald-700 bg-emerald-50 border-emerald-200';
    if (tier === 'possible') return 'text-blue-700 bg-blue-50 border-blue-200';
    return 'text-amber-700 bg-amber-50 border-amber-200';
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Welcome back, {userProfile?.displayName || user.displayName || 'Detective'}
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Manage your lost &amp; found listings, review AI confidence matches, and verify ownership claims.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('report-lost')}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold whitespace-nowrap"
          >
            + Report Lost
          </button>
          <button
            type="button"
            onClick={() => onNavigate('report-found')}
            className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold whitespace-nowrap"
          >
            + Report Found
          </button>
          <button
            type="button"
            onClick={() => onNavigate('detective')}
            className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Bot className="w-3.5 h-3.5 text-blue-600" />
            AI Detective
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 mb-8">
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs text-slate-500">Lost Reported</div>
          <div className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">{lostItems.length}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs text-slate-500">Found Reported</div>
          <div className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">{foundItems.length}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs text-slate-500">Potential Matches</div>
          <div className="mt-1 text-2xl font-bold text-blue-600 tabular-nums">{matches.length}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs text-slate-500">Pending Claims</div>
          <div className="mt-1 text-2xl font-bold text-amber-600 tabular-nums">{pendingClaimsCount}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 col-span-2 lg:col-span-1">
          <div className="text-xs text-slate-500">Recovered Items</div>
          <div className="mt-1 text-2xl font-bold text-emerald-600 tabular-nums">{recoveredCount}</div>
        </div>
      </div>

      {actionError && (
        <div className="mb-6 p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700 flex items-center justify-between gap-3">
          <span>{actionError}</span>
          <button type="button" onClick={() => setActionError('')} className="text-xs font-semibold underline">
            Dismiss
          </button>
        </div>
      )}

      {actionSuccess && (
        <div className="mb-6 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-800 flex items-center justify-between gap-3">
          <span>{actionSuccess}</span>
          <button type="button" onClick={() => setActionSuccess('')} className="text-xs font-semibold underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Workspace Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <aside className="lg:col-span-3">
          <nav className="bg-white border border-slate-200 rounded-2xl p-2 space-y-1">
            {[
              { id: 'matches' as const, label: 'Potential Matches', count: matches.length, icon: SearchCheck },
              { id: 'lost' as const, label: 'My Lost Items', count: lostItems.length, icon: Package },
              { id: 'found' as const, label: 'My Found Items', count: foundItems.length, icon: ShieldCheck },
              { id: 'claims' as const, label: 'Claim Requests', count: claims.length, icon: Lock },
              { id: 'notifications' as const, label: 'Notifications', count: unreadCount, icon: Bell },
              { id: 'profile' as const, label: 'Profile Settings', count: null, icon: Settings },
            ].map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                    active ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Icon className="w-4 h-4" />
                    {item.label}
                  </span>
                  {item.count !== null && (
                    <span
                      className={`text-xs tabular-nums ${
                        active ? 'text-slate-300' : 'text-slate-500'
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </aside>

        <main className="lg:col-span-9">
          {loading ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
              <Loader2 className="w-6 h-6 animate-spin mx-auto mb-3 text-blue-600" />
              Loading your dashboard...
            </div>
          ) : (
            <>
              {/* TAB: POTENTIAL MATCHES */}
              {tab === 'matches' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-lg font-bold text-slate-900">AI-Suggested Potential Matches</h2>
                    <span className="text-xs text-slate-500">
                      AI suggestions require human verification
                    </span>
                  </div>

                  {matches.length === 0 ? (
                    <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
                      <p className="text-sm text-slate-600">
                        No match suggestions recorded yet. Submit a Lost Item report or click &ldquo;Scan Matches&rdquo; on an existing lost report.
                      </p>
                      <button
                        type="button"
                        onClick={() => setTab('lost')}
                        className="mt-4 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold"
                      >
                        Go to My Lost Items
                      </button>
                    </div>
                  ) : (
                    matches.map((m) => (
                      <div
                        key={m.id}
                        className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div>
                            <div className="flex items-center gap-2 text-xs text-slate-500">
                              <span>{m.category}</span>
                              <span aria-hidden="true">·</span>
                              <span>AI-Suggested Match</span>
                              <span aria-hidden="true">·</span>
                              <span className="capitalize">{m.status.replace('_', ' ')}</span>
                            </div>
                            <h3 className="text-base font-bold text-slate-900 mt-1">
                              Lost: {m.lostItemName} ↔ Found: {m.foundItemName}
                            </h3>
                          </div>
                          <div className={`px-3 py-1.5 rounded-xl border text-xs font-semibold tabular-nums shrink-0 ${tierTone(m.confidenceTier)}`}>
                            {tierLabel(m.confidenceTier)} · {m.overallScore}%
                          </div>
                        </div>

                        <p className="text-sm text-slate-700 leading-relaxed">{m.explanation}</p>

                        {/* Transparent 6-Dimension Breakdown */}
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100 text-xs">
                          {[
                            ['AI Visual Similarity', m.scoreBreakdown.imageSimilarity],
                            ['Description Overlap', m.scoreBreakdown.descriptionSimilarity],
                            ['Category Alignment', m.scoreBreakdown.categorySimilarity],
                            ['Color & Brand', m.scoreBreakdown.colorBrandSimilarity],
                            ['Location Proximity', m.scoreBreakdown.locationProximity],
                            ['Date Proximity', m.scoreBreakdown.dateProximity],
                          ].map(([label, val]) => (
                            <div key={String(label)} className="bg-slate-50 rounded-xl p-2.5 border border-slate-200/70">
                              <div className="flex justify-between text-slate-600 mb-1">
                                <span>{label}</span>
                                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                                  {val}%
                                </span>
                              </div>
                              <div className="h-1.5 bg-slate-200 rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-blue-600 rounded-full"
                                  style={{ width: `${Number(val)}%` }}
                                />
                              </div>
                            </div>
                          ))}
                        </div>

                        {m.lostOwnerId === user.uid && m.status === 'suggested' && (
                          <div className="pt-2 flex justify-end">
                            <button
                              type="button"
                              onClick={() => handleOpenClaimFromMatch(m)}
                              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                            >
                              <ShieldCheck className="w-3.5 h-3.5" />
                              Request Match &amp; Verify Ownership
                            </button>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}

              {/* TAB: MY LOST ITEMS */}
              {tab === 'lost' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-lg font-bold text-slate-900">My Lost Item Reports</h2>
                    <button
                      type="button"
                      onClick={() => onNavigate('report-lost')}
                      className="text-xs font-semibold text-blue-600 hover:text-blue-700"
                    >
                      + New Lost Report
                    </button>
                  </div>

                  {lostItems.length === 0 ? (
                    <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-600">
                      You have not reported any lost items yet.
                    </div>
                  ) : (
                    lostItems.map((item) => (
                      <div
                        key={item.id}
                        className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row gap-5"
                      >
                        <div className="w-full sm:w-36 h-32 rounded-xl overflow-hidden shrink-0 border border-slate-200">
                          <ItemImage
                            src={item.imageUrl}
                            alt={item.itemName}
                            category={item.category}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 text-xs text-slate-500">
                            <span>{item.category}</span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">{item.dateLost}</span>
                            <span aria-hidden="true">·</span>
                            <span className="capitalize font-medium text-slate-700">{item.status}</span>
                          </div>
                          <h3 className="text-base font-bold text-slate-900 mt-1">{item.itemName}</h3>
                          <p className="text-sm text-slate-600 mt-1 line-clamp-2">{item.description}</p>
                          <div className="text-xs text-slate-500 mt-2">
                            {item.location} · {item.colour} {item.brand ? `· ${item.brand}` : ''}
                          </div>

                          <div className="mt-4 flex flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={scanningId === item.id}
                              onClick={() => handleRunScan(item)}
                              className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
                            >
                              {scanningId === item.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <SearchCheck className="w-3.5 h-3.5" />
                              )}
                              {scanningId === item.id ? 'Scanning...' : 'Scan AI Matches'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingLost(item)}
                              className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                if (!window.confirm(`Delete "${item.itemName}"?`)) return;
                                await deleteLostItemReport(item.id);
                                await loadDashboard();
                              }}
                              className="px-3 py-1.5 rounded-lg border border-red-200 text-xs font-semibold text-red-600 hover:bg-red-50 inline-flex items-center gap-1"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Delete
                            </button>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {/* TAB: MY FOUND ITEMS */}
              {tab === 'found' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-lg font-bold text-slate-900">My Found Item Reports</h2>
                    <button
                      type="button"
                      onClick={() => onNavigate('report-found')}
                      className="text-xs font-semibold text-blue-600 hover:text-blue-700"
                    >
                      + New Found Report
                    </button>
                  </div>

                  {foundItems.length === 0 ? (
                    <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-600">
                      You have not submitted any found item reports yet.
                    </div>
                  ) : (
                    foundItems.map((item) => (
                      <div
                        key={item.id}
                        className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row gap-5"
                      >
                        <div className="w-full sm:w-36 h-32 rounded-xl overflow-hidden shrink-0 border border-slate-200">
                          <ItemImage
                            src={item.imageUrl}
                            alt={item.itemName}
                            category={item.category}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 text-xs text-slate-500">
                            <span>{item.category}</span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">{item.dateFound}</span>
                            <span aria-hidden="true">·</span>
                            <span className="capitalize font-medium text-slate-700">
                              {item.status.replace('_', ' ')}
                            </span>
                          </div>
                          <h3 className="text-base font-bold text-slate-900 mt-1">{item.itemName}</h3>
                          <p className="text-sm text-slate-600 mt-1 line-clamp-2">{item.description}</p>
                          <div className="text-xs text-slate-500 mt-2">
                            {item.location} · {item.colour} {item.brand ? `· ${item.brand}` : ''}
                          </div>

                          <div className="mt-4 flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingFound(item)}
                              className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                if (!window.confirm(`Delete "${item.itemName}"?`)) return;
                                await deleteFoundItemReport(item.id);
                                await loadDashboard();
                              }}
                              className="px-3 py-1.5 rounded-lg border border-red-200 text-xs font-semibold text-red-600 hover:bg-red-50 inline-flex items-center gap-1"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Delete
                            </button>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {/* TAB: CLAIM REQUESTS */}
              {tab === 'claims' && (
                <div className="space-y-4">
                  <h2 className="text-lg font-bold text-slate-900">Ownership Verification &amp; Claims</h2>

                  {claims.length === 0 ? (
                    <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-600">
                      No ownership claims yet. When a claimant requests a match on a found item, you can review verification answers here.
                    </div>
                  ) : (
                    claims.map((claim) => {
                      const isFinder = claim.finderId === user.uid;
                      return (
                        <div key={claim.id} className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div>
                              <div className="text-xs text-slate-500">
                                {isFinder ? `Incoming Claim from ${claim.claimantName}` : `Your Claim to ${claim.finderName}`}
                                {' · '}
                                {formatSafeDate(claim.createdAt)}
                              </div>
                              <h3 className="text-base font-bold text-slate-900 mt-0.5">{claim.itemName}</h3>
                            </div>
                            <span className="text-xs font-semibold capitalize px-3 py-1 rounded-lg bg-slate-100 text-slate-800 border border-slate-200 self-start">
                              {claim.status}
                            </span>
                          </div>

                          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-700 space-y-1">
                            <div className="text-xs font-semibold text-slate-500">
                              Question: {claim.verificationQuestions[0]}
                            </div>
                            <div>{claim.claimantAnswers}</div>
                          </div>

                          {claim.finderDecisionNote && (
                            <div className="text-xs text-slate-600">
                              <span className="font-semibold">Finder Note:</span> {claim.finderDecisionNote}
                            </div>
                          )}

                          {claim.adminResolutionNote && (
                            <div className="text-xs text-blue-700">
                              <span className="font-semibold">Admin Resolution:</span> {claim.adminResolutionNote}
                            </div>
                          )}

                          <div className="flex flex-wrap gap-2 pt-1">
                            {isFinder && claim.status === 'pending' && (
                              <button
                                type="button"
                                onClick={() => handleOpenFinderReview(claim)}
                                className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
                              >
                                Review &amp; Compare Secrets
                              </button>
                            )}

                            {claim.status === 'approved' && (
                              <button
                                type="button"
                                onClick={() => handleCompleteRecovery(claim)}
                                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Confirm Recovery Completed
                              </button>
                            )}

                            {!isFinder && claim.status === 'rejected' && (
                              <button
                                type="button"
                                onClick={() => handleDisputeClaim(claim)}
                                className="px-4 py-2 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-semibold inline-flex items-center gap-1.5"
                              >
                                <ShieldAlert className="w-3.5 h-3.5" />
                                Request Admin Dispute Review
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {/* TAB: NOTIFICATIONS */}
              {tab === 'notifications' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-lg font-bold text-slate-900">Notifications</h2>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={async () => {
                          await markAllNotificationsRead(notifications);
                          await loadDashboard();
                        }}
                        className="text-xs font-semibold text-blue-600 hover:text-blue-700 inline-flex items-center gap-1"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Mark All Read
                      </button>
                    )}
                  </div>

                  {notifications.length === 0 ? (
                    <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-600">
                      No notifications yet.
                    </div>
                  ) : (
                    notifications.map((n) => (
                      <div
                        key={n.id}
                        className={`rounded-2xl border p-4 flex items-start justify-between gap-4 ${
                          n.read
                            ? 'bg-white border-slate-200'
                            : 'bg-blue-50/60 border-blue-200'
                        }`}
                      >
                        <div>
                          <div className="text-xs text-slate-500">
                            {n.read ? 'Read' : 'Unread'} · {formatSafeDate(n.createdAt)}
                          </div>
                          <h3 className="text-sm font-bold text-slate-900 mt-0.5">{n.title}</h3>
                          <p className="text-sm text-slate-600 mt-1">{n.message}</p>
                        </div>
                        {!n.read && (
                          <button
                            type="button"
                            onClick={async () => {
                              await markNotificationRead(n.id);
                              await loadDashboard();
                            }}
                            className="text-xs font-semibold text-blue-700 hover:underline shrink-0"
                          >
                            Mark Read
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}

              {/* TAB: PROFILE SETTINGS */}
              {tab === 'profile' && (
                <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6">
                  <div className="flex items-center justify-between border-b border-slate-200 pb-4">
                    <div>
                      <h2 className="text-lg font-bold text-slate-900">Profile &amp; Contact Settings</h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Private contact details are isolated in your private Firestore vault.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={signOutUser}
                      className="px-3.5 py-2 rounded-xl border border-red-200 text-xs font-semibold text-red-600 hover:bg-red-50 inline-flex items-center gap-1.5"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Sign Out
                    </button>
                  </div>

                  <form onSubmit={handleProfileSave} className="space-y-4 max-w-lg">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Display Name
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={80}
                        value={profName}
                        onChange={(e) => setProfName(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Account Email
                      </label>
                      <input
                        type="text"
                        disabled
                        value={user.email || privateInfo?.email || ''}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Phone Number (Optional, Private)
                      </label>
                      <input
                        type="tel"
                        maxLength={40}
                        value={profPhone}
                        onChange={(e) => setProfPhone(e.target.value)}
                        placeholder="+1 555 0100"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Preferred Contact Method
                      </label>
                      <select
                        value={profPref}
                        onChange={(e) => setProfPref(e.target.value as ContactPreference)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
                      >
                        <option value="in_app">In-App Notifications</option>
                        <option value="email">Email (Approved Claims Only)</option>
                        <option value="phone">Phone (Approved Claims Only)</option>
                      </select>
                    </div>

                    <div className="space-y-2 pt-2">
                      <label className="flex items-center gap-2.5 text-sm text-slate-700">
                        <input
                          type="checkbox"
                          checked={profNotifyMatches}
                          onChange={(e) => setProfNotifyMatches(e.target.checked)}
                          className="rounded border-slate-300 text-blue-600"
                        />
                        Notify me when AI detects potential matches
                      </label>
                      <label className="flex items-center gap-2.5 text-sm text-slate-700">
                        <input
                          type="checkbox"
                          checked={profNotifyClaims}
                          onChange={(e) => setProfNotifyClaims(e.target.checked)}
                          className="rounded border-slate-300 text-blue-600"
                        />
                        Notify me on ownership claim updates
                      </label>
                    </div>

                    <button
                      type="submit"
                      disabled={profBusy}
                      className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold disabled:opacity-60"
                    >
                      {profBusy ? 'Saving...' : 'Save Settings'}
                    </button>
                  </form>
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {/* Modal: Submit Claim from Match */}
      {claimMatch && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-slate-900">Verify Ownership to Claim Match</h2>
              <button type="button" onClick={() => setClaimMatch(null)} className="p-1.5 text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmitClaimFromMatch} className="space-y-4">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-800">
                <div className="text-xs font-semibold text-slate-500 mb-1">Verification Prompt</div>
                {claimPrompt}
              </div>
              <textarea
                required
                rows={4}
                minLength={10}
                value={claimAnswerInput}
                onChange={(e) => setClaimAnswerInput(e.target.value)}
                placeholder="Provide specific identifying details only the rightful owner would know..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setClaimMatch(null)} className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold">
                  Cancel
                </button>
                <button type="submit" disabled={claimBusy} className="px-5 py-2 rounded-xl bg-blue-600 text-white text-sm font-semibold disabled:opacity-50">
                  {claimBusy ? 'Submitting...' : 'Submit Verification'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Finder Review Claim */}
      {reviewClaim && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-2xl w-full p-6 shadow-xl max-h-[90vh] overflow-y-auto space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Review Ownership Claim</h2>
                <p className="text-xs text-slate-500">
                  Item: {reviewClaim.itemName} · Claimant: {reviewClaim.claimantName}
                </p>
              </div>
              <button type="button" onClick={() => setReviewClaim(null)} className="p-1.5 text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-xs font-semibold text-slate-500 mb-1.5">Claimant&apos;s Answers</div>
                <p className="text-sm text-slate-800 whitespace-pre-wrap">{reviewClaim.claimantAnswers}</p>
              </div>

              <div className="p-4 rounded-xl bg-slate-900 text-white">
                <div className="text-xs font-semibold text-blue-300 mb-1.5 flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5" />
                  Your Protected Secrets
                </div>
                <p className="text-sm text-slate-100 whitespace-pre-wrap">
                  {reviewSecrets?.secretFeatures || 'No hidden secrets found on this listing.'}
                </p>
              </div>
            </div>

            {reviewSecrets && (
              <div className="border border-blue-200 bg-blue-50/60 rounded-xl p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-blue-900">
                    AI Advisory Comparison (Human Decision Required)
                  </span>
                  <button
                    type="button"
                    disabled={advisoryBusy}
                    onClick={handleRunAdvisoryComparison}
                    className="px-3 py-1 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50"
                  >
                    {advisoryBusy ? 'Comparing...' : 'Run AI Comparison'}
                  </button>
                </div>
                {advisoryResult && (
                  <div className="text-xs text-slate-700 space-y-1.5 pt-1">
                    <p className="font-medium text-slate-900">{advisoryResult.alignmentSummary}</p>
                    {advisoryResult.keyMatches.length > 0 && (
                      <div>Matches: {advisoryResult.keyMatches.join('; ')}</div>
                    )}
                    {advisoryResult.discrepancies.length > 0 && (
                      <div>Discrepancies: {advisoryResult.discrepancies.join('; ')}</div>
                    )}
                    <div className="text-[11px] text-slate-500">{advisoryResult.advisoryNote}</div>
                  </div>
                )}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Decision Note for Claimant (Pickup instructions if approved, or reason if rejected)
              </label>
              <textarea
                rows={2}
                value={reviewNote}
                onChange={(e) => setReviewNote(e.target.value)}
                placeholder="e.g., Matches engraving! Meet at Central Station Security Desk..."
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>

            <div className="flex flex-wrap justify-end gap-2.5">
              <button
                type="button"
                disabled={reviewBusy}
                onClick={() => handleFinderDecision('rejected')}
                className="px-4 py-2 rounded-xl border border-red-300 text-red-700 hover:bg-red-50 text-xs font-semibold"
              >
                Reject Claim
              </button>
              <button
                type="button"
                disabled={reviewBusy}
                onClick={() => handleFinderDecision('approved')}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
              >
                Approve Ownership
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Edit Lost Report */}
      {editingLost && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-slate-900">Edit Lost Report</h2>
              <button type="button" onClick={() => setEditingLost(null)} className="p-1.5 text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveLostEdit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Item Name</label>
                <input
                  type="text"
                  required
                  value={editingLost.itemName}
                  onChange={(e) => setEditingLost({ ...editingLost, itemName: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Description</label>
                <textarea
                  rows={3}
                  required
                  value={editingLost.description}
                  onChange={(e) => setEditingLost({ ...editingLost, description: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Location</label>
                  <input
                    type="text"
                    required
                    value={editingLost.location}
                    onChange={(e) => setEditingLost({ ...editingLost, location: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Colour</label>
                  <input
                    type="text"
                    required
                    value={editingLost.colour}
                    onChange={(e) => setEditingLost({ ...editingLost, colour: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setEditingLost(null)} className="px-4 py-2 rounded-xl border border-slate-300 text-sm">
                  Cancel
                </button>
                <button type="submit" disabled={editBusy} className="px-5 py-2 rounded-xl bg-slate-900 text-white text-sm font-semibold">
                  {editBusy ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Edit Found Report */}
      {editingFound && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-slate-900">Edit Found Report</h2>
              <button type="button" onClick={() => setEditingFound(null)} className="p-1.5 text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveFoundEdit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Item Name</label>
                <input
                  type="text"
                  required
                  value={editingFound.itemName}
                  onChange={(e) => setEditingFound({ ...editingFound, itemName: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Public Description</label>
                <textarea
                  rows={3}
                  required
                  value={editingFound.description}
                  onChange={(e) => setEditingFound({ ...editingFound, description: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Location</label>
                  <input
                    type="text"
                    required
                    value={editingFound.location}
                    onChange={(e) => setEditingFound({ ...editingFound, location: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Colour</label>
                  <input
                    type="text"
                    required
                    value={editingFound.colour}
                    onChange={(e) => setEditingFound({ ...editingFound, colour: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setEditingFound(null)} className="px-4 py-2 rounded-xl border border-slate-300 text-sm">
                  Cancel
                </button>
                <button type="submit" disabled={editBusy} className="px-5 py-2 rounded-xl bg-slate-900 text-white text-sm font-semibold">
                  {editBusy ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
