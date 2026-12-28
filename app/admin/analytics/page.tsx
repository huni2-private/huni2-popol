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
import './analytics.css';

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
  const setupRequired = error?.code === 'PGRST202' || error?.code === '42883';

  return (
    <div data-analytics-dashboard className="analytics-dashboard max-w-6xl mx-auto">
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex items-center gap-3">
          <h1 className="text-lg font-black flex items-center gap-2"><BarChart2 className="w-5 h-5 text-primary" /> Analytics</h1>
          <Link href="/admin" className="text-xs text-base-content/45 hover:text-primary">대시보드 ↗</Link>
        </div>
        <nav aria-label="분석 기간" className="flex gap-1 rounded-xl bg-base-200 p-1">
          {ANALYTICS_PERIODS.map(item => (
            <Link key={item.key} href={href(item.key)} aria-current={period === item.key ? 'page' : undefined}
              className={`px-3 py-1 text-xs font-bold rounded-lg ${period === item.key ? 'bg-primary text-primary-content' : 'text-base-content/55 hover:bg-base-300'}`}>
              {item.label}
            </Link>
          ))}
        </nav>
      </header>

      {error || !report ? (
        <div role="alert" className="rounded-2xl border border-warning/30 bg-warning/10 p-5 space-y-2">
          <h2 className="font-bold">{setupRequired ? '방문자 통계 설정이 필요합니다.' : '통계를 불러오지 못했습니다.'}</h2>
          <p className="text-sm text-base-content/70">{setupRequired ? '분석 기능의 데이터베이스 업데이트를 적용한 뒤 다시 확인해주세요. 기존 조회 기록은 유지됩니다.' : '잠시 후 다시 시도해주세요. 계속 발생하면 데이터베이스 연결과 관리자 접근 권한을 확인해주세요.'}</p>
          <Link href={href()} className="btn btn-sm btn-ghost">다시 확인</Link>
        </div>
      ) : (
        <>
          <section aria-label="방문 요약" className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl bg-primary/10 border border-primary/15 px-4 py-3 flex items-center justify-between gap-2">
              <div>
                <p className="flex items-center gap-1.5 text-xs font-bold text-primary"><Users className="w-3.5 h-3.5" />방문자 수</p>
                <p className="text-[10px] text-base-content/50 mt-1">중복 제거{partial && <span className="ml-1 text-warning">· 일부 기록 기준</span>}</p>
              </div>
              <p className="text-3xl sm:text-4xl font-black tabular-nums shrink-0">
                {partial && report.tracked_views === 0 ? '—' : <>{report.visitors.toLocaleString()}<span className="ml-0.5 text-xs font-bold">명</span></>}
              </p>
            </div>
            <div className="rounded-2xl bg-base-200 border border-base-content/5 px-4 py-3 flex items-center justify-between gap-2">
              <div>
                <p className="flex items-center gap-1.5 text-xs font-bold text-base-content/65"><Eye className="w-3.5 h-3.5" />페이지 조회수</p>
                <p className="text-[10px] text-base-content/50 mt-1">기존 기록 포함</p>
              </div>
              <p className="text-3xl sm:text-4xl font-black tabular-nums shrink-0">{report.views.toLocaleString()}<span className="ml-0.5 text-xs font-bold">회</span></p>
            </div>
          </section>

          <section aria-label="많이 본 콘텐츠" className="analytics-ranking rounded-2xl border border-base-content/5 bg-base-200 p-3 sm:p-4">
            <div className="flex flex-wrap justify-between items-center gap-2">
              <h2 className="font-bold text-sm flex items-center gap-2"><Trophy className="w-4 h-4 text-primary" />많이 본 콘텐츠 <span className="text-[10px] text-base-content/40 font-normal">TOP 10 · 조회수순</span></h2>
              <nav aria-label="콘텐츠 종류" className="flex gap-1">
                {ANALYTICS_CATEGORIES.map(item => (
                  <Link key={item.key} href={href(period, item.key)} aria-current={category === item.key ? 'page' : undefined}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-bold ${category === item.key ? 'bg-primary text-primary-content' : 'text-base-content/55 hover:bg-base-300'}`}>
                    {item.label}
                  </Link>
                ))}
              </nav>
            </div>
            {report.ranking.length === 0 ? (
              <div className="grid place-content-center text-center gap-2 min-h-0">
                <Eye className="w-6 h-6 mx-auto text-base-content/25" />
                <p className="text-sm text-base-content/60">이 기간에는 조회된 콘텐츠가 없습니다.</p>
                <p className="text-xs text-base-content/40">기간이나 콘텐츠 종류를 바꿔보세요.</p>
              </div>
            ) : (
              <div className="analytics-rank-columns">
                {[report.ranking.slice(0, 5), report.ranking.slice(5, 10)].map((group, groupIndex) => group.length > 0 && (
                  <ol key={groupIndex} start={groupIndex * 5 + 1} className="analytics-rank-list">
                    {group.map((item, index) => {
                      const rank = groupIndex * 5 + index + 1;
                      const safePath = normalizeAnalyticsPath(item.path);
                      const title = item.title || PATH_LABELS[item.path] || item.path;
                      return (
                        <li key={item.path} className={`analytics-rank-row ${rank === 1 ? 'bg-primary/10' : 'bg-base-100/55'}`}>
                          <span className={`text-sm font-black text-center tabular-nums ${rank <= 3 ? 'text-primary' : 'text-base-content/35'}`}>{rank}</span>
                          <div className="min-w-0">
                            {safePath ? (
                              <Link href={safePath} title={`${title}\n${item.path}`} className="flex items-center gap-1 text-xs sm:text-sm font-bold hover:text-primary">
                                <span className="truncate">{title}</span><ArrowUpRight className="w-3 h-3 shrink-0 opacity-35" />
                              </Link>
                            ) : <span title={title} className="block truncate text-xs sm:text-sm font-bold">{title}</span>}
                          </div>
                          <span className="text-sm font-black tabular-nums text-right">{item.views.toLocaleString()}<span className="ml-0.5 text-[10px] font-normal text-base-content/45">회</span></span>
                        </li>
                      );
                    })}
                  </ol>
                ))}
              </div>
            )}
          </section>

          <div className="relative flex items-center justify-between gap-2 text-[10px] text-base-content/45">
            <p>
              {formatAnalyticsDate(range.start)} ~ {formatAnalyticsDate(range.end)} · 한국 시간
              {period === 'month' && ' · 최근 30일'}{period === 'week' && ' · 최근 7일'}{period === 'day' && ' · 오늘 00시부터'}
            </p>
            <details className="analytics-notes shrink-0">
              <summary className="cursor-pointer rounded-lg px-2 py-1 hover:bg-base-200 text-xs font-bold">집계 기준 · 유입 상세</summary>
              <div className="analytics-notes-panel rounded-2xl border border-base-content/10 bg-base-100 p-5 shadow-xl text-xs text-base-content/65 space-y-4">
                <div className="space-y-2 leading-relaxed">
                  <h3 className="font-bold text-base-content">집계 기준</h3>
                  <p>관리자 로그인 상태의 방문은 제외합니다. 같은 브라우저의 반복 방문은 기간 내 1명으로 집계하며, 기기·브라우저 변경이나 쿠키 삭제 시 별도로 집계될 수 있습니다.</p>
                  <p>조회수는 페이지 이동과 새로고침을 포함합니다. 읽은 시간이나 관심의 깊이를 의미하지는 않습니다.</p>
                  {report.tracking_started_at && <p>방문자 수 집계 시작: {formatAnalyticsDate(report.tracking_started_at)}</p>}
                  {partial && <p className="text-warning">선택한 기간에 방문자를 구분할 수 없는 과거 기록이 있습니다. 조회수에는 모두 포함하며, 방문자 수는 구분 가능한 {report.tracked_views.toLocaleString()}회 조회만 기준으로 계산합니다.</p>}
                </div>
                <div className="space-y-2 border-t border-base-content/10 pt-3">
                  <h3 className="font-bold text-base-content">유입 경로 · 조회수 기준</h3>
                  {report.sources.filter(source => source.source).length === 0 ? <p>확인된 외부 유입이 없습니다.</p> : (
                    <ul className="space-y-2">{report.sources.filter(item => item.source).map(item => {
                      const host = item.source!.replace(/^www\./, '');
                      return <li key={item.source} className="flex justify-between gap-4"><span className="break-all">{REF_LABELS[host] || host}</span><span className="shrink-0 tabular-nums">{item.views.toLocaleString()}회</span></li>;
                    })}</ul>
                  )}
                </div>
              </div>
            </details>
          </div>
        </>
      )}
    </div>
  );
}
