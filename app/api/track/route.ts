import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { isAdminUser } from '@/lib/isAdminUser';
import { externalAnalyticsReferrer, normalizeAnalyticsPath } from '@/lib/analytics';

const VISITOR_COOKIE = 'huni-visitor';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(req: NextRequest) {
  const origin = req.headers.get('origin');
  if ((origin && origin !== req.nextUrl.origin) || req.headers.get('sec-fetch-site') === 'cross-site') {
    return NextResponse.json({ ok: false }, { status: 403 });
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('Invalid body');
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  const path = normalizeAnalyticsPath(body.path);
  if (!path) return NextResponse.json({ ok: false }, { status: 400 });

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  // admin이 로그인된 상태면 기록 안 함
  if (isAdminUser(user?.email)) return NextResponse.json({ ok: true });

  const existingId = req.cookies.get(VISITOR_COOKIE)?.value;
  const visitorId = existingId && UUID.test(existingId) ? existingId : crypto.randomUUID();
  const { error } = await supabase.from('page_views').insert({
    path,
    referrer: externalAnalyticsReferrer(body.referrer, req.nextUrl.origin),
    visitor_id: visitorId,
  });
  if (error) {
    console.error('[analytics] Failed to record page view:', error.code);
    return NextResponse.json({ ok: false }, { status: 503 });
  }

  const response = NextResponse.json({ ok: true });
  response.headers.set('Cache-Control', 'no-store');
  response.cookies.set(VISITOR_COOKIE, visitorId, {
    httpOnly: true,
    secure: req.nextUrl.protocol === 'https:',
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
  });
  return response;
}
