'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';

export default function PageViewTracker() {
  const pathname = usePathname();
  const previousPath = useRef<string | null>(null);
  const pending = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => {
    if (pathname.startsWith('/admin')) {
      previousPath.current = null;
      return;
    }
    if (previousPath.current === pathname) return;
    const referrer = previousPath.current === null ? document.referrer : null;
    previousPath.current = pathname;

    // Serialize requests so a fast second navigation uses the first response's cookie.
    pending.current = pending.current.catch(() => {}).then(() => fetch('/api/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        path: pathname,
        referrer: referrer || null,
      }),
      keepalive: true,
    })).catch(() => {});
  }, [pathname]);

  return null;
}
