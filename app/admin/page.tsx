import Link from 'next/link';
import { redirect } from 'next/navigation';
import { BarChart2, BookOpen, Clock, Eye, FileText, Mail, Package, PenTool, Search, Settings, User, Zap, ArrowUpRight } from 'lucide-react';
import { createClient } from '@/lib/supabase/server';
import { isAdminUser } from '@/lib/isAdminUser';
import AdminSignOut from '@/components/admin/AdminSignOut';

const MENUS = [
  { href: '/admin/portfolio', label: '프로젝트', desc: '프로젝트 추가·편집', icon: Package },
  { href: '/admin/logs', label: '개발일지', desc: '글 목록·공개 상태', icon: FileText },
  { href: '/admin/write', label: '글 쓰기', desc: '새 개발일지 작성', icon: PenTool },
  { href: '/admin/about', label: '프로필', desc: '소개·경력·기술', icon: User },
  { href: '/admin/contact', label: '연락처', desc: '이메일·소셜 링크', icon: Mail },
  { href: '/admin/seo', label: 'SEO · 공유', desc: '검색·공유 미리보기', icon: Search },
  { href: '/admin/impact', label: '성과 지표', desc: '프로젝트 성과 관리', icon: Zap },
  { href: '/admin/messages', label: '메시지', desc: '문의 내용 확인', icon: Mail },
  { href: '/admin/analytics', label: '방문 분석', desc: '방문자·많이 본 콘텐츠', icon: BarChart2 },
  { href: '/admin/cover', label: '자기소개서', desc: '회사별 내용·출력', icon: BookOpen },
];

export default async function AdminPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!isAdminUser(user?.email)) redirect('/admin/login');

  const [projects, total, published, drafts, recent] = await Promise.all([
    supabase.from('projects').select('id', { count: 'exact', head: true }),
    supabase.from('logs').select('id', { count: 'exact', head: true }),
    supabase.from('logs').select('id', { count: 'exact', head: true }).eq('published', true),
    supabase.from('logs').select('id', { count: 'exact', head: true }).eq('published', false),
    supabase.from('logs').select('id,title,published,created_at').order('created_at', { ascending: false }).limit(5),
  ]);
  const failed = [projects, total, published, drafts, recent].some(result => result.error);

  return (
    <div data-admin-overview className="admin-overview max-w-6xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <h1 className="text-xl font-black flex items-center gap-2 shrink-0"><Settings className="w-5 h-5 text-primary" /> 관리 대시보드</h1>
          <span className="text-xs text-base-content/40 truncate hidden sm:block">{user?.email}</span>
        </div>
        <div className="flex gap-2">
          <Link href="/" className="btn btn-ghost btn-sm rounded-xl">사이트 보기 <ArrowUpRight className="w-3 h-3" /></Link>
          <Link href="/admin/write" className="btn btn-primary btn-sm rounded-xl"><PenTool className="w-3.5 h-3.5" /> 새 글</Link>
        </div>
      </div>

      <section aria-label="콘텐츠 요약" className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
        {[
          { label: '프로젝트', result: projects, icon: Package, href: '/admin/portfolio' },
          { label: '전체 글', result: total, icon: FileText, href: '/admin/logs' },
          { label: '공개', result: published, icon: Eye, href: '/admin/logs' },
          { label: '초안', result: drafts, icon: Clock, href: '/admin/logs' },
        ].map(item => (
          <Link key={item.label} href={item.href} className="flex items-center justify-between gap-2 px-4 py-3 rounded-2xl bg-base-200 border border-base-content/5 hover:border-primary/30">
            <span className="flex items-center gap-2 text-xs font-bold text-base-content/60"><item.icon className="w-4 h-4 text-primary" />{item.label}</span>
            <span className="text-2xl font-black tabular-nums">{item.result.error ? '—' : item.result.count?.toLocaleString() ?? '0'}</span>
          </Link>
        ))}
      </section>

      <div className="admin-overview-panels">
        <section className="admin-menu-panel rounded-2xl border border-base-content/5 bg-base-200 p-4">
          <h2 className="font-bold text-sm">관리 메뉴</h2>
          <nav aria-label="관리 메뉴" className="admin-menu-grid">
            {MENUS.map(item => (
              <Link key={item.href} href={item.href} className="group flex items-center gap-3 rounded-xl bg-base-100/60 px-3 py-2 hover:bg-primary/10 min-w-0">
                <item.icon className="w-4 h-4 text-primary shrink-0" />
                <span className="min-w-0"><span className="block text-sm font-bold">{item.label}</span><span className="block text-[10px] text-base-content/45 truncate">{item.desc}</span></span>
              </Link>
            ))}
          </nav>
        </section>
        <section className="admin-recent-panel rounded-2xl border border-base-content/5 bg-base-200 p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-bold text-sm">최근 글</h2>
            <Link href="/admin/logs" className="text-xs text-primary font-bold">전체 보기 →</Link>
          </div>
          {recent.data?.length ? (
            <ol className="admin-recent-list">{recent.data.map(log => (
              <li key={log.id} className="min-h-0">
                <Link href={`/admin/write?id=${log.id}`} className="flex h-full min-w-0 flex-col justify-center gap-1 rounded-xl bg-base-100/60 px-3 py-2 hover:bg-primary/10">
                  <span className="text-sm font-bold truncate">{log.title}</span>
                  <span className="flex items-center gap-2 text-[10px] text-base-content/45"><span className={log.published ? 'text-success' : 'text-warning'}>{log.published ? '공개' : '초안'}</span>{new Date(log.created_at).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul' })}<span className="ml-auto">편집 ↗</span></span>
                </Link>
              </li>
            ))}</ol>
          ) : <p className="text-sm text-base-content/45 py-8">{failed ? '글 목록을 불러오지 못했습니다.' : '아직 작성된 글이 없습니다.'}</p>}
        </section>
      </div>
      <div className="flex items-center justify-between gap-3 text-[10px] text-base-content/40">
        <p>{failed ? '일부 정보를 불러오지 못했습니다. 새로고침 후 다시 확인해주세요.' : '원하는 관리 메뉴를 선택하거나 최근 글을 바로 편집하세요.'}</p>
        <AdminSignOut />
      </div>
    </div>
  );
}
