import React, { useState } from 'react';
import { MailCheck, RefreshCw } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

export const VerificationBanner: React.FC = () => {
  const { user, emailVerified, resendVerificationEmail, refreshUserSession } = useAuth();
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  if (!user || emailVerified) return null;

  const handleResend = async () => {
    setBusy(true);
    setStatus('');
    try {
      await resendVerificationEmail();
      setStatus('Verification link sent to your email inbox.');
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Could not send verification email.');
    } finally {
      setBusy(false);
    }
  };

  const handleRefresh = async () => {
    setBusy(true);
    setStatus('');
    try {
      await refreshUserSession();
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Could not refresh status.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bg-amber-50 border-b border-amber-200 px-4 sm:px-6 lg:px-8 py-3">
      <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-2.5 text-sm text-amber-900">
          <MailCheck className="w-4 h-4 text-amber-700 shrink-0 mt-0.5 sm:mt-0" />
          <span>
            Please verify your email address ({user.email}) before submitting reports or ownership claims.
            {status ? ` ${status}` : ''}
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={busy}
            onClick={handleResend}
            className="px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-xs font-semibold text-amber-900 hover:bg-amber-100 transition-colors whitespace-nowrap"
          >
            Resend Email
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleRefresh}
            className="px-3 py-1.5 rounded-lg bg-amber-900 text-white text-xs font-semibold hover:bg-amber-800 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            I&apos;ve Verified
          </button>
        </div>
      </div>
    </div>
  );
};
