import { useCallback, useEffect, useState } from 'react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { AdminDashboard } from './components/AdminDashboard';
import { AuthPage } from './components/AuthPage';
import { BrowseItemsPage } from './components/BrowseItemsPage';
import { DetectiveChatPage } from './components/DetectiveChatPage';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HomePage } from './components/HomePage';
import { Navbar } from './components/Navbar';
import { ReportFoundForm } from './components/ReportFoundForm';
import { ReportLostForm } from './components/ReportLostForm';
import { UserDashboard } from './components/UserDashboard';
import { VerificationBanner } from './components/VerificationBanner';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { db } from './lib/firebase';
import { handleFirestoreError, OperationType } from './lib/firestoreError';
import { fetchPlatformStats } from './lib/firestoreService';
import type { AppView, PlatformStats } from './types/domain';

function AppShell() {
  const { authReady, user } = useAuth();
  const [view, setView] = useState<AppView>('home');
  const [stats, setStats] = useState<PlatformStats>({
    lostCount: 0,
    foundCount: 0,
    recoveredCount: 0,
  });
  const [statsLoading, setStatsLoading] = useState(true);
  const [unreadNotifications, setUnreadNotifications] = useState(0);

  const refreshStats = useCallback(async () => {
    try {
      const next = await fetchPlatformStats();
      setStats(next);
    } finally {
      setStatsLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshStats();
  }, [refreshStats]);

  // Real-time unread notification badge listener strictly gated on authReady + uid
  useEffect(() => {
    if (!authReady || !user?.uid) {
      setUnreadNotifications(0);
      return;
    }

    const q = query(
      collection(db, 'notifications'),
      where('recipientId', '==', user.uid),
      limit(40)
    );

    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        let unread = 0;
        for (const d of snap.docs) {
          if (d.data().read === false) unread += 1;
        }
        setUnreadNotifications(unread);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'notifications');
      }
    );

    return unsubscribe;
  }, [authReady, user?.uid]);

  const navigate = (nextView: AppView) => {
    setView(nextView);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar
        currentView={view}
        onNavigate={navigate}
        unreadNotifications={unreadNotifications}
      />
      <VerificationBanner />

      <main className="flex-1">
        {view === 'home' && (
          <HomePage
            stats={stats}
            statsLoading={statsLoading}
            onNavigate={navigate}
          />
        )}
        {view === 'browse' && (
          <BrowseItemsPage
            onNavigate={navigate}
            onClaimSubmitted={refreshStats}
          />
        )}
        {view === 'report-lost' && (
          <ReportLostForm
            onNavigate={navigate}
            onSubmitted={refreshStats}
          />
        )}
        {view === 'report-found' && (
          <ReportFoundForm
            onNavigate={navigate}
            onSubmitted={refreshStats}
          />
        )}
        {view === 'dashboard' && (
          <UserDashboard
            onNavigate={navigate}
            onDataChanged={refreshStats}
          />
        )}
        {view === 'detective' && <DetectiveChatPage onNavigate={navigate} />}
        {view === 'admin' && <AdminDashboard onDataChanged={refreshStats} />}
        {view === 'auth' && (
          <AuthPage
            onSuccess={() => navigate('dashboard')}
            onBack={() => navigate('home')}
          />
        )}
      </main>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <AppShell />
      </AuthProvider>
    </ErrorBoundary>
  );
}
