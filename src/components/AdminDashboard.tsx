import React, { useCallback, useEffect, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  Database,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  UserX,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  adminRemoveListing,
  adminResolveDispute,
  adminToggleUserStatus,
  fetchAdminOverviewData,
  seedStarterShowcaseListings,
} from '../lib/firestoreService';
import { formatSafeDate } from '../lib/validation';
import type {
  ClaimRecord,
  FoundItem,
  LostItem,
  RecoveryRecord,
  UserProfile,
} from '../types/domain';

export const AdminDashboard: React.FC<{ onDataChanged: () => void }> = ({ onDataChanged }) => {
  const { user, userProfile, isAdmin } = useAuth();
  const [subTab, setSubTab] = useState<'reports' | 'claims' | 'users' | 'recoveries'>('reports');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const [lostItems, setLostItems] = useState<LostItem[]>([]);
  const [foundItems, setFoundItems] = useState<FoundItem[]>([]);
  const [claims, setClaims] = useState<ClaimRecord[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [recoveries, setRecoveries] = useState<RecoveryRecord[]>([]);

  const loadAll = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    try {
      const data = await fetchAdminOverviewData();
      setLostItems(data.lostItems);
      setFoundItems(data.foundItems);
      setClaims(data.claims);
      setUsers(data.users);
      setRecoveries(data.recoveries);
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load admin overview.');
    } finally {
      setLoading(false);
    }
  }, [isAdmin, onDataChanged]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  if (!isAdmin || !user) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center">
        <ShieldAlert className="w-10 h-10 text-red-600 mx-auto mb-3" />
        <h1 className="text-2xl font-bold text-slate-900">Administrator Access Required</h1>
        <p className="mt-2 text-sm text-slate-600">
          This area is restricted to verified platform administrators.
        </p>
      </div>
    );
  }

  const handleSeedSamples = async () => {
    setBusy(true);
    setNotice('');
    setError('');
    try {
      const count = await seedStarterShowcaseListings(
        user.uid,
        userProfile?.displayName || user.displayName || 'Administrator'
      );
      setNotice(
        count > 0
          ? `Added ${count} verified sample found listings with protected secrets to Firestore.`
          : 'Starter sample listings are already present in Firestore.'
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to seed sample listings.');
    } finally {
      setBusy(false);
    }
  };

  const disputedCount = claims.filter((c) => c.status === 'disputed').length;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 flex items-center gap-2.5">
            <ShieldCheck className="w-6 h-6 text-blue-600" />
            Administrator Console
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Monitor platform reports, resolve disputed ownership claims, moderate users, and track verified recoveries.
          </p>
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={handleSeedSamples}
          className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center gap-2 self-start"
        >
          <Database className="w-4 h-4 text-blue-600" />
          Seed 3 Starter Found Listings
        </button>
      </div>

      {/* System Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 mb-8">
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs text-slate-500">Lost Reports</div>
          <div className="text-2xl font-bold text-slate-900 tabular-nums mt-1">{lostItems.length}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs text-slate-500">Found Reports</div>
          <div className="text-2xl font-bold text-slate-900 tabular-nums mt-1">{foundItems.length}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs text-slate-500">Disputed Claims</div>
          <div className="text-2xl font-bold text-amber-600 tabular-nums mt-1">{disputedCount}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs text-slate-500">Registered Users</div>
          <div className="text-2xl font-bold text-slate-900 tabular-nums mt-1">{users.length}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 col-span-2 lg:col-span-1">
          <div className="text-xs text-slate-500">Recoveries</div>
          <div className="text-2xl font-bold text-emerald-600 tabular-nums mt-1">{recoveries.length}</div>
        </div>
      </div>

      {notice && (
        <div className="mb-5 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-800">
          {notice}
        </div>
      )}
      {error && (
        <div className="mb-5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Segmented Tabs */}
      <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-xl mb-6">
        {[
          { id: 'reports' as const, label: 'All Reports' },
          { id: 'claims' as const, label: `Claims & Disputes (${claims.length})` },
          { id: 'users' as const, label: `Users (${users.length})` },
          { id: 'recoveries' as const, label: `Recoveries (${recoveries.length})` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id)}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
              subTab === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
          <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2 text-blue-600" />
          Loading system records...
        </div>
      ) : (
        <>
          {subTab === 'reports' && (
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="py-3 px-4">Type</th>
                      <th className="py-3 px-4">Item Name</th>
                      <th className="py-3 px-4">Category</th>
                      <th className="py-3 px-4">Location</th>
                      <th className="py-3 px-4">Owner</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Moderation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {[
                      ...lostItems.map((i) => ({ ...i, kind: 'lost' as const })),
                      ...foundItems.map((i) => ({ ...i, kind: 'found' as const })),
                    ].map((row) => (
                      <tr key={row.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4 capitalize font-medium text-slate-700">{row.kind}</td>
                        <td className="py-3 px-4 font-semibold text-slate-900">{row.itemName}</td>
                        <td className="py-3 px-4 text-slate-600">{row.category}</td>
                        <td className="py-3 px-4 text-slate-600">{row.location}</td>
                        <td className="py-3 px-4 text-slate-600">{row.ownerName}</td>
                        <td className="py-3 px-4 capitalize text-slate-700">{row.status.replace('_', ' ')}</td>
                        <td className="py-3 px-4 text-right">
                          {row.status !== 'removed' ? (
                            <button
                              type="button"
                              onClick={async () => {
                                const reason = window.prompt('Reason for removing listing:', 'Suspicious or duplicate report');
                                if (!reason) return;
                                await adminRemoveListing(row.kind, row.id, reason);
                                await loadAll();
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-red-200 text-xs font-semibold text-red-600 hover:bg-red-50"
                            >
                              <Ban className="w-3.5 h-3.5" />
                              Remove
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400">Removed</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {subTab === 'claims' && (
            <div className="space-y-4">
              {claims.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-600">
                  No claims submitted yet.
                </div>
              ) : (
                claims.map((c) => (
                  <div key={c.id} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2.5">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className="text-xs text-slate-500">
                          Claimant: {c.claimantName} · Finder: {c.finderName} · {formatSafeDate(c.createdAt)}
                        </div>
                        <h3 className="text-base font-bold text-slate-900">{c.itemName}</h3>
                      </div>
                      <span className="text-xs font-semibold capitalize px-3 py-1 rounded-lg bg-slate-100 border border-slate-200">
                        {c.status}
                      </span>
                    </div>
                    <p className="text-sm text-slate-700">{c.claimantAnswers}</p>
                    {c.disputeReason && (
                      <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 p-2.5 rounded-lg">
                        Dispute Reason: {c.disputeReason}
                      </p>
                    )}
                    {(c.status === 'disputed' || c.status === 'pending') && (
                      <div className="flex gap-2 pt-1">
                        <button
                          type="button"
                          onClick={async () => {
                            const note = window.prompt('Resolution note (Approval):', 'Verified by administrator');
                            if (!note) return;
                            await adminResolveDispute(c.id, 'approved', note);
                            await loadAll();
                          }}
                          className="px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
                        >
                          Approve Claim
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const note = window.prompt('Resolution note (Rejection):', 'Insufficient ownership evidence');
                            if (!note) return;
                            await adminResolveDispute(c.id, 'rejected', note);
                            await loadAll();
                          }}
                          className="px-3.5 py-1.5 rounded-lg border border-red-200 text-red-600 text-xs font-semibold"
                        >
                          Reject Claim
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {subTab === 'users' && (
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="py-3 px-4">Display Name</th>
                      <th className="py-3 px-4">UID</th>
                      <th className="py-3 px-4">Role</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {users.map((u) => (
                      <tr key={u.uid} className="hover:bg-slate-50">
                        <td className="py-3 px-4 font-semibold text-slate-900">{u.displayName}</td>
                        <td className="py-3 px-4 font-mono text-xs text-slate-500">{u.uid}</td>
                        <td className="py-3 px-4 capitalize text-slate-700">{u.role}</td>
                        <td className="py-3 px-4 capitalize text-slate-700">{u.accountStatus}</td>
                        <td className="py-3 px-4 text-right">
                          {u.uid !== user.uid && (
                            <button
                              type="button"
                              onClick={async () => {
                                const next = u.accountStatus === 'active' ? 'suspended' : 'active';
                                await adminToggleUserStatus(u.uid, next);
                                await loadAll();
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                            >
                              {u.accountStatus === 'active' ? (
                                <>
                                  <UserX className="w-3.5 h-3.5 text-red-600" />
                                  Suspend
                                </>
                              ) : (
                                <>
                                  <UserCheck className="w-3.5 h-3.5 text-emerald-600" />
                                  Activate
                                </>
                              )}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {subTab === 'recoveries' && (
            <div className="space-y-3">
              {recoveries.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-600">
                  No completed recovery records yet.
                </div>
              ) : (
                recoveries.map((r) => (
                  <div key={r.id} className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                      <div>
                        <div className="text-sm font-bold text-slate-900">{r.itemName}</div>
                        <div className="text-xs text-slate-500">
                          {r.category} · {r.location || 'Verified Handoff'} · {formatSafeDate(r.createdAt)}
                        </div>
                      </div>
                    </div>
                    <span className="font-mono text-xs text-slate-400">{r.claimId}</span>
                  </div>
                ))
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};
