import { createClient } from '@/lib/supabase/server';
import { isAdminUser } from '@/lib/isAdminUser';
import {
  ANALYTICS_CATEGORIES, ANALYTICS_PERIODS, formatAnalyticsDate,
  getAnalyticsCategory, getAnalyticsPeriod, getAnalyticsRange,
  normalizeAnalyticsPath, type AnalyticsReport,
} from '@/lib/analytics';
import { redirect } from 'next/navigation';
import { ArrowUpRight, BarChart2, Eye, Trophy, Users } from 'lucide-react';
import Link from 'next/link';

const PATH_LABELS: Record<string, string> = {
  '/': '홈', '/about': '소개', '/portfolio': '프로젝트 목록',
  '/log': '개발일지 목록', '/contact': '연락처', '/resume': '이력서',
};

const REF_LABELS: Record<string, string> = {
  't.co': 'Twitter / X', 'twitter.com': 'Twitter / X', 'x.com': 'Twitter / X',
  'l.kakao.com': 'KakaoTalk', 'talk.kakao.com': 'KakaoTalk',
  'google.com': 'Google', 'naver.com': 'Naver',
  'linkedin.com': 'LinkedIn', 'github.com': 'GitHub',
};

export default async function AnalyticsPage({ searchParams }: {
  searchParams: Promise<{ period?: string; category?: string }>;
}) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!isAdminUser(user?.email)) redirect('/admin/login');

  const query = await searchParams;
  const period = getAnalyticsPeriod(query.period);
  const category = getAnalyticsCategory(query.category);
  const range = getAnalyticsRange(period);
  const { data, error } = await supabase.rpc('analytics_report', {
    range_start: range.start, range_end: range.end, category,
  });
  const report = data as AnalyticsReport | null;
  const href = (nextPeriod = period, nextCategory = category) =>
    `/admin/analytics?period=${nextPeriod}&category=${nextCategory}`;
  const partial = report ? report.tracked_views < report.views : false;
  const maxViews = report?.ranking[0]?.views || 1;
  const setupRequired = error?.code === 'PGRST202' || error?.code === '42883';

  return (
    <div className="max-w-5xl mx-auto space-y-8 pb-20">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-black flex items-center gap-3">
            <BarChart2 className="w-7 h-7 text-primary" /> Analytics
          </h1>
          <p className="text-sm text-base-content/60 mt-2">몇 명이 방문했고, 어떤 콘텐츠를 많이 봤는지 확인하세요.</p>
        </div>
        <Link href="/admin" className="btn btn-ghost btn-sm rounded-xl">← 대시보드</Link>
      </div>

      <div className="space-y-3">
        <nav aria-label="분석 기간" className="flex flex-wrap gap-2">
          {ANALYTICS_PERIODS.map(item => (
            <Link key={item.key} href={href(item.key)} aria-current={period === item.key ? 'page' : undefined}
              className={`btn btn-sm rounded-full ${period === item.key ? 'btn-primary' : 'btn-ghost bg-base-200'}`}>
              {item.label}
            </Link>
          ))}
        </nav>
        <p className="text-xs text-base-content/50">
          {formatAnalyticsDate(range.start)} ~ {formatAnalyticsDate(range.end)} 현재 · 한국 시간
          {period === 'month' && ' · 최근 30일'}
          {period === 'week' && ' · 오늘 포함 최근 7일'}
          {period === 'day' && ' · 오늘 00시부터'}
        </p>
      </div>

      {error || !report ? (
        <div role="alert" className="rounded-2xl border border-warning/30 bg-warning/10 p-6 space-y-2">
          <h2 className="font-bold">{setupRequired ? '방문자 통계 설정이 필요합니다.' : '통계를 불러오지 못했습니다.'}</h2>
          <p className="text-sm text-base-content/70">
            {setupRequired
              ? '분석 기능의 데이터베이스 업데이트를 적용한 뒤 다시 확인해주세요. 기존 조회 기록은 유지됩니다.'
              : '잠시 후 다시 시도해주세요. 계속 발생하면 데이터베이스 연결과 관리자 접근 권한을 확인해주세요.'}
          </p>
          <Link href={href()} className="btn btn-sm btn-ghost">다시 확인</Link>
        </div>
      ) : (
        <>
          <section aria-label="방문 요약" className="grid sm:grid-cols-2 gap-4">
            <div className="card bg-primary/10 border border-primary/20">
              <div className="card-body p-6 gap-2">
                <p className="flex items-center gap-2 text-sm font-bold text-primary"><Users className="w-4 h-4" />방문자 수</p>
                <p className="text-4xl sm:text-5xl font-black tabular-nums">
                  {partial && report.tracked_views === 0 ? '—' : <>{report.visitors.toLocaleString()}<span className="ml-1 text-lg font-bold">명</span></>}
                </p>
                <p className="text-xs text-base-content/60">같은 브라우저의 반복 방문은 기간 내 1명으로 집계</p>
              </div>
            </div>
            <div className="card bg-base-200 border border-base-content/5">
              <div className="card-body p-6 gap-2">
                <p className="flex items-center gap-2 text-sm font-bold text-base-content/65"><Eye className="w-4 h-4" />페이지 조회수</p>
                <p className="text-4xl sm:text-5xl font-black tabular-nums">
                  {report.views.toLocaleString()}<span className="ml-1 text-lg font-bold">회</span>
                </p>
                <p className="text-xs text-base-content/60">페이지 이동과 새로고침 포함 · 기존 조회 기록 포함</p>
              </div>
            </div>
          </section>

          <div className="text-xs leading-relaxed text-base-content/55 space-y-1">
            <p>관리자 로그인 상태의 방문은 제외합니다. 방문자는 익명 쿠키 기준 추정치로, 기기·브라우저 변경이나 쿠키 삭제 시 별도로 집계됩니다.</p>
            {report.tracking_started_at && <p>방문자 수 집계 시작: {formatAnalyticsDate(report.tracking_started_at)}</p>}
            {partial && <p className="text-warning">선택한 기간에 방문자를 구분할 수 없는 과거 기록이 있습니다. 조회수에는 모두 포함하며, 방문자 수는 구분 가능한 {report.tracked_views.toLocaleString()}회 조회만 기준으로 계산합니다.</p>}
          </div>

          <section className="card bg-base-200 border border-base-content/5">
            <div className="card-body p-4 sm:p-6 gap-6">
              <div className="flex flex-wrap justify-between items-center gap-3">
                <div>
                  <h2 className="font-bold text-lg flex items-center gap-2"><Trophy className="w-5 h-5 text-primary" />많이 본 콘텐츠</h2>
                  <p className="text-xs text-base-content/55 mt-1">선택한 기간의 조회수 순위 · 상위 10개</p>
                </div>
                <nav aria-label="콘텐츠 종류" className="flex flex-wrap gap-1">
                  {ANALYTICS_CATEGORIES.map(item => (
                    <Link key={item.key} href={href(period, item.key)} aria-current={category === item.key ? 'page' : undefined}
                      className={`btn btn-sm rounded-xl ${category === item.key ? 'btn-primary' : 'btn-ghost'}`}>
                      {item.label}
                    </Link>
                  ))}
                </nav>
              </div>

              {report.ranking.length === 0 ? (
                <div className="py-12 text-center space-y-2">
                  <Eye className="w-7 h-7 mx-auto text-base-content/25" />
                  <p className="text-sm text-base-content/60">이 기간에는 조회된 콘텐츠가 없습니다.</p>
                  <p className="text-xs text-base-content/40">기간을 넓히거나 다른 콘텐츠 종류를 선택해보세요.</p>
                </div>
              ) : (
                <ol className="space-y-5">
                  {report.ranking.map((item, index) => {
                    const safePath = normalizeAnalyticsPath(item.path);
                    const title = item.title || PATH_LABELS[item.path] || item.path;
                    return (
                      <li key={item.path} className="flex gap-3 sm:gap-4 items-start">
                        <span className={`w-8 h-8 shrink-0 rounded-xl grid place-items-center text-sm font-black ${index === 0 ? 'bg-primary text-primary-content' : 'bg-base-300 text-base-content/50'}`}>{index + 1}</span>
                        <div className="min-w-0 flex-1 space-y-2">
                          <div className="flex justify-between gap-3 items-start">
                            <div className="min-w-0">
                              {safePath ? (
                                <Link href={safePath} className="font-bold text-sm hover:text-primary inline-flex items-start gap-1 max-w-full">
                                  <span className="break-words min-w-0">{title}</span><ArrowUpRight className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                </Link>
                              ) : <span className="font-bold text-sm break-all">{title}</span>}
                              <p className="text-[11px] text-base-content/45 break-all mt-0.5">{item.path}</p>
                            </div>
                            <span className="shrink-0 text-sm font-bold tabular-nums">{item.views.toLocaleString()}<span className="ml-1 text-xs font-normal text-base-content/50">회</span></span>
                          </div>
                          <div aria-hidden="true" className="h-1.5 rounded-full bg-base-300 overflow-hidden">
                            <div className="h-full bg-primary/75 rounded-full" style={{ width: `${item.views / maxViews * 100}%` }} />
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
              <p className="text-xs text-base-content/45">조회수는 콘텐츠를 연 횟수입니다. 읽은 시간이나 관심의 깊이를 의미하지는 않습니다.</p>
            </div>
          </section>

          <section className="card bg-base-200 border border-base-content/5">
            <div className="card-body p-6 gap-4">
              <div>
                <h2 className="font-bold text-sm">유입 경로</h2>
                <p className="text-xs text-base-content/50 mt-1">선택한 기간의 조회수 기준 · 출처가 확인된 외부 사이트</p>
              </div>
              {report.sources.filter(source => source.source).length === 0 ? <p className="text-sm text-base-content/50">확인된 외부 유입이 없습니다.</p> : (
                <ul className="space-y-3">
                  {report.sources.filter(item => item.source).map(item => {
                    const host = item.source!.replace(/^www\./, '');
                    return <li key={item.source} className="flex justify-between gap-4 text-sm"><span className="break-all">{REF_LABELS[host] || host}</span><span className="shrink-0 font-mono text-base-content/60">{item.views.toLocaleString()}회</span></li>;
                  })}
                </ul>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
