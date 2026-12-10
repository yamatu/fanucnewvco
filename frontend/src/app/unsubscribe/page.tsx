"use client";

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import Layout from '@/components/layout/Layout';
import { CheckCircleIcon, ExclamationTriangleIcon } from '@heroicons/react/24/outline';

function UnsubscribeContent() {
  const params = useSearchParams();
  const initialStatus = params.get('status') || '';
  const initialEmail = params.get('email') || '';
  const token = params.get('token') || '';

  const [status, setStatus] = useState<'loading' | 'ok' | 'invalid'>(
    initialStatus === 'ok' ? 'ok' : initialStatus === 'invalid' ? 'invalid' : token ? 'loading' : 'invalid'
  );
  const [email, setEmail] = useState(initialEmail);

  useEffect(() => {
    if (!token || initialStatus) return;
    (async () => {
      try {
        const res = await fetch(`/api/v1/public/email/unsubscribe?token=${encodeURIComponent(token)}`, {
          method: 'POST',
          headers: { Accept: 'application/json' },
        });
        const data = await res.json();
        if (res.ok && data?.success) {
          setEmail(data?.data?.email || '');
          setStatus('ok');
        } else {
          setStatus('invalid');
        }
      } catch {
        setStatus('invalid');
      }
    })();
  }, [token, initialStatus]);

  return (
    <div className="min-h-[60vh] bg-zinc-50 flex items-center justify-center px-4 py-16">
      <div className="w-full max-w-md rounded-xl border border-zinc-200 bg-white p-8 text-center shadow-2xs">
        {status === 'loading' ? (
          <div className="py-6 text-sm text-zinc-500">Processing your unsubscribe request...</div>
        ) : status === 'ok' ? (
          <>
            <CheckCircleIcon className="mx-auto h-10 w-10 text-emerald-600" />
            <h1 className="mt-4 text-xl font-semibold text-zinc-950">You&apos;ve been unsubscribed</h1>
            <p className="mt-2 text-sm text-zinc-600 leading-relaxed">
              {email ? (
                <>
                  <strong className="text-zinc-900">{email}</strong> has been removed from Vcocnc marketing &amp; promotional emails.
                </>
              ) : (
                'Your email address has been removed from Vcocnc marketing & promotional emails.'
              )}
            </p>
            <p className="mt-2 text-xs text-zinc-400">
              Important transactional emails (verification codes, order confirmations, shipping tracking) are unaffected.
            </p>
            <Link
              href="/"
              className="mt-6 inline-flex items-center justify-center rounded-lg bg-zinc-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-zinc-800"
            >
              Return to Vcocnc Store
            </Link>
          </>
        ) : (
          <>
            <ExclamationTriangleIcon className="mx-auto h-10 w-10 text-amber-500" />
            <h1 className="mt-4 text-xl font-semibold text-zinc-950">Invalid or expired link</h1>
            <p className="mt-2 text-sm text-zinc-600">
              We couldn&apos;t verify this unsubscribe link. If you would like to opt out manually, please reply &ldquo;unsubscribe&rdquo; to any promotional email or contact our team.
            </p>
            <Link
              href="/contact"
              className="mt-6 inline-flex items-center justify-center rounded-lg border border-zinc-200 bg-white px-5 py-2.5 text-sm font-medium text-zinc-800 hover:bg-zinc-50"
            >
              Contact Support
            </Link>
          </>
        )}
      </div>
    </div>
  );
}

export default function UnsubscribePage() {
  return (
    <Layout>
      <Suspense fallback={<div className="min-h-[60vh] bg-zinc-50" />}>
        <UnsubscribeContent />
      </Suspense>
    </Layout>
  );
}
