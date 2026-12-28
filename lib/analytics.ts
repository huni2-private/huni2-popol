export const ANALYTICS_PERIODS = [
  { key: 'day', label: '하루' },
  { key: 'week', label: '일주일' },
  { key: 'month', label: '한 달' },
  { key: 'half-year', label: '6개월' },
  { key: 'year', label: '1년' },
] as const;

export const ANALYTICS_CATEGORIES = [
  { key: 'projects', label: '프로젝트' },
  { key: 'logs', label: '개발일지' },
  { key: 'all', label: '전체 페이지' },
] as const;

export type AnalyticsPeriod = typeof ANALYTICS_PERIODS[number]['key'];
export type AnalyticsCategory = typeof ANALYTICS_CATEGORIES[number]['key'];

const KST_OFFSET = 9 * 60 * 60 * 1000;

export function getAnalyticsPeriod(value: unknown): AnalyticsPeriod {
  return ANALYTICS_PERIODS.find(item => item.key === value)?.key ?? 'month';
}

export function getAnalyticsCategory(value: unknown): AnalyticsCategory {
  return ANALYTICS_CATEGORIES.find(item => item.key === value)?.key ?? 'projects';
}

// Work on the shifted UTC date so the server's local timezone never changes a range.
export function getAnalyticsRange(period: AnalyticsPeriod, now = new Date()) {
  const start = new Date(now.getTime() + KST_OFFSET);
  start.setUTCHours(0, 0, 0, 0);
  if (period === 'week' || period === 'month') {
    start.setUTCDate(start.getUTCDate() - (period === 'week' ? 6 : 29));
  } else if (period === 'half-year' || period === 'year') {
    const day = start.getUTCDate();
    start.setUTCDate(1);
    start.setUTCMonth(start.getUTCMonth() - (period === 'half-year' ? 6 : 12));
    const lastDay = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0)).getUTCDate();
    start.setUTCDate(Math.min(day, lastDay) + 1);
  }
  return {
    start: new Date(start.getTime() - KST_OFFSET).toISOString(),
    end: now.toISOString(),
  };
}

export function formatAnalyticsDate(value: string) {
  return new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul', year: 'numeric', month: 'numeric', day: 'numeric',
  }).format(new Date(value));
}

export function normalizeAnalyticsPath(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 2048 || !value.startsWith('/') || value.startsWith('//')) return null;
  try {
    const url = new URL(value, 'https://analytics.local');
    if (url.origin !== 'https://analytics.local') return null;
    // Decode segments individually: an encoded slash must not create a different route.
    const segments = url.pathname.split('/').map(segment => decodeURIComponent(segment));
    if (segments.some(segment => /[\\/\u0000-\u001f\u007f]/.test(segment))) return null;
    const path = segments.join('/').replace(/\/+$/, '') || '/';
    if (path === '/admin' || path.startsWith('/admin/') || path === '/api' || path.startsWith('/api/')) return null;
    return path;
  } catch {
    return null;
  }
}

export function externalAnalyticsReferrer(value: unknown, origin: string): string | null {
  if (typeof value !== 'string' || value.length > 2048) return null;
  try {
    const url = new URL(value);
    if (!['https:', 'http:'].includes(url.protocol) || url.origin === origin) return null;
    // Only the source hostname is needed; do not store referrer queries or fragments.
    return url.origin;
  } catch {
    return null;
  }
}

export interface AnalyticsReport {
  views: number;
  visitors: number;
  tracked_views: number;
  tracking_started_at: string;
  ranking: { path: string; title: string | null; views: number; visitors: number }[];
  sources: { source: string | null; views: number }[];
}
