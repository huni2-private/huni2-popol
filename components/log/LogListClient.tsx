'use client';

// 로그 목록 클라이언트 — 검색 필터링, 무한 스크롤, 태그 클라우드 최적화
import { useState, useMemo, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Calendar, Clock, ChevronRight, Search, Tag, X, ChevronDown, ChevronUp, Loader2, ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { useI18n } from '@/lib/i18n';

interface Log {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  created_at: string;
  readingMinutes: number;
  tags?: string[];
  project?: string | null;
}

interface ImpactStat {
  id: string;
  project?: string;
  metric: string;
  title: string;
  before?: string;
  after?: string;
  context: string;
}

const ITEMS_PER_PAGE = 10;
const INITIAL_TAGS_COUNT = 12;

export default function LogListClient({
  initialLogs,
  activeTag: initialActiveTag,
  activeProject: initialActiveProject,
  impactStats = [],
}: {
  initialLogs: Log[];
  activeTag?: string;
  activeProject?: string;
  impactStats?: ImpactStat[];
}) {
  const { lang, t } = useI18n();
  const [search, setSearch] = useState('');
  const [selectedTag, setSelectedTag] = useState<string | null>(initialActiveTag || null);
  const [selectedProject, setSelectedProject] = useState<string | null>(initialActiveProject || null);
  const [displayLimit, setDisplayLimit] = useState(ITEMS_PER_PAGE);
  const [showAllTags, setShowAllTags] = useState(false);
  const observerTarget = useRef<HTMLDivElement>(null);

  // 프로젝트 목록 추출
  const allProjects = useMemo(() => {
    const seen = new Set<string>();
    initialLogs.forEach(log => { if (log.project) seen.add(log.project); });
    return [...seen].sort();
  }, [initialLogs]);

  // 모든 태그 추출 및 빈도수 계산
  const allTags = useMemo(() => {
    const counts: Record<string, number> = {};
    initialLogs.forEach(log => {
      log.tags?.forEach(tag => {
        counts[tag] = (counts[tag] || 0) + 1;
      });
    });
    return Object.entries(counts).sort((a, b) => b[1] - a[1]);
  }, [initialLogs]);

  const displayedTags = showAllTags ? allTags : allTags.slice(0, INITIAL_TAGS_COUNT);

  // 선택된 프로젝트의 임팩트 수치
  const projectImpactStats = useMemo(() => {
    if (!selectedProject) return [];
    return impactStats.filter(s => s.project?.toLowerCase() === selectedProject.toLowerCase());
  }, [impactStats, selectedProject]);

  // 검색 및 태그/프로젝트 필터링 로직
  const filteredLogs = useMemo(() => {
    return initialLogs.filter(log => {
      const searchLower = search.toLowerCase();
      const matchesSearch =
        log.title.toLowerCase().includes(searchLower) ||
        (log.excerpt ?? '').toLowerCase().includes(searchLower) ||
        log.tags?.some(tag => tag.toLowerCase().includes(searchLower));
      const matchesTag = !selectedTag || log.tags?.includes(selectedTag);
      const matchesProject = !selectedProject || log.project === selectedProject;
      return matchesSearch && matchesTag && matchesProject;
    });
  }, [initialLogs, search, selectedTag, selectedProject]);

  // 무한 스크롤 관찰자 설정
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && displayLimit < filteredLogs.length) {
          setDisplayLimit(prev => prev + ITEMS_PER_PAGE);
        }
      },
      { threshold: 1.0 }
    );

    if (observerTarget.current) {
      observer.observe(observerTarget.current);
    }

    return () => observer.disconnect();
  }, [filteredLogs.length, displayLimit]);

  // 필터 변경 시 리미트 초기화
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDisplayLimit(ITEMS_PER_PAGE);
  }, [search, selectedTag, selectedProject]);

  const visibleLogs = filteredLogs.slice(0, displayLimit);

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <h1 className="text-3xl font-bold">{t.log.page_title}</h1>
        <p className="text-sm text-base-content/60">{t.log.page_desc}</p>
      </div>

      {/* 상단 필터 영역 */}
      <div className="flex flex-wrap gap-3 items-center justify-between">
        <div className="relative group w-full sm:max-w-md">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-base-content/30 group-focus-within:text-primary transition-colors" />
          <input
            type="text"
            aria-label={t.log.search_placeholder}
            placeholder={t.log.search_placeholder}
            className="input input-bordered pl-12 bg-base-200 rounded-xl w-full h-10 focus:ring-2 focus:ring-primary/20 border-base-content/10"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button
              onClick={() => setSearch('')}
              aria-label={lang === 'ko' ? '검색 지우기' : 'Clear search'}
              className="absolute right-4 top-1/2 -translate-y-1/2 p-1 hover:bg-base-300 rounded-full transition-colors"
            >
              <X className="w-3 h-3 opacity-50" />
            </button>
          )}
        </div>

        {selectedTag && (
          <div className="flex items-center gap-2 animate-in fade-in slide-in-from-left-2">
            <span className="text-xs font-bold uppercase tracking-widest text-base-content/30">{t.log.active_filter}</span>
            <button
              onClick={() => setSelectedTag(null)}
              className="badge badge-primary badge-lg gap-2 py-4 px-4 font-bold cursor-pointer hover:badge-ghost transition-all"
            >
              <Tag className="w-3.5 h-3.5" />
              {selectedTag}
              <X className="w-3.5 h-3.5 ml-1 opacity-70" />
            </button>
          </div>
        )}
        <p aria-live="polite" className="text-xs text-base-content/50">{lang === 'ko' ? `${filteredLogs.length}개의 글` : `${filteredLogs.length} posts`}</p>
      </div>

      <details className="rounded-xl border border-base-content/10 bg-base-200/40">
        <summary className="cursor-pointer px-4 py-2.5 text-xs font-bold text-base-content/65">
          {lang === 'ko' ? '프로젝트 · 태그 필터' : 'Project & tag filters'}
          {(selectedProject || selectedTag) && <span className="ml-2 text-primary">{[selectedProject, selectedTag && `#${selectedTag}`].filter(Boolean).join(' · ')}</span>}
        </summary>
        <div className="px-4 pb-3 space-y-3">
      {/* 프로젝트 필터 */}
      {allProjects.length > 0 && (
        <div className="flex flex-wrap gap-2 pb-3 border-b border-base-content/5">
          <button
            onClick={() => setSelectedProject(null)}
            className={`btn btn-xs rounded-lg px-3 normal-case font-bold ${selectedProject === null ? 'btn-primary' : 'btn-ghost bg-base-200'}`}
          >
            {t.log.all}
          </button>
          {allProjects.map(p => (
            <button
              key={p}
              onClick={() => setSelectedProject(p === selectedProject ? null : p)}
              className={`btn btn-xs rounded-lg px-3 normal-case font-bold ${p === selectedProject ? 'btn-primary' : 'btn-ghost bg-base-200'}`}
            >
              {p}
            </button>
          ))}
        </div>
      )}

      {/* 태그 클라우드 */}
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setSelectedTag(null)}
            className={`btn btn-sm rounded-xl px-4 normal-case font-bold ${
              selectedTag === null ? 'btn-primary' : 'btn-ghost bg-base-200'
            }`}
          >
            {t.log.all}
          </button>
          {displayedTags.map(([tag, count]) => (
            <button
              key={tag}
              onClick={() => setSelectedTag(tag === selectedTag ? null : tag)}
              className={`btn btn-sm rounded-xl px-4 normal-case font-bold gap-2 ${
                tag === selectedTag ? 'btn-primary' : 'btn-ghost bg-base-200'
              }`}
            >
              <span className="opacity-50">#</span>
              {tag}
              <span className="badge badge-xs opacity-50 ml-1">{count}</span>
            </button>
          ))}
          
          {allTags.length > INITIAL_TAGS_COUNT && (
            <button
              onClick={() => setShowAllTags(!showAllTags)}
              className="btn btn-sm btn-ghost rounded-xl px-4 normal-case font-bold gap-2 text-primary"
            >
              {showAllTags ? (
                <>{t.log.less_tags} <ChevronUp className="w-4 h-4" /></>
              ) : (
                <>{t.log.more_tags} (+{allTags.length - INITIAL_TAGS_COUNT}) <ChevronDown className="w-4 h-4" /></>
              )}
            </button>
          )}
        </div>
      </div>
        </div>
      </details>
      {(search || selectedProject || selectedTag) && (
        <button onClick={() => { setSearch(''); setSelectedTag(null); setSelectedProject(null); }} className="text-xs font-bold text-primary inline-flex items-center gap-1"><X className="w-3 h-3" />{t.log.clear_filters}</button>
      )}

      {/* 선택된 프로젝트의 임팩트 요약 */}
      {projectImpactStats.length > 0 && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className="grid grid-cols-1 sm:grid-cols-2 gap-4"
        >
          {projectImpactStats.map(stat => (
            <div key={stat.id} className="card bg-base-200 border border-base-content/5">
              <div className="card-body p-4 gap-2">
                <p className="text-2xl font-black font-mono text-primary leading-none">{stat.metric}</p>
                <p className="font-bold text-sm">{stat.title}</p>
                {(stat.before || stat.after) && (
                  <div className="flex items-center gap-1.5 text-xs font-mono">
                    {stat.before && <span className="text-base-content/40 line-through">{stat.before}</span>}
                    {stat.before && stat.after && <ArrowRight className="w-3 h-3 text-base-content/30 shrink-0" />}
                    {stat.after && <span className="text-success font-bold">{stat.after}</span>}
                  </div>
                )}
                {stat.context && <p className="text-xs text-base-content/40 font-mono leading-relaxed">{stat.context}</p>}
              </div>
            </div>
          ))}
        </motion.div>
      )}

      <div className="grid gap-3">
        <AnimatePresence mode="popLayout">
          {visibleLogs.length > 0 ? (
            visibleLogs.map((log) => (
              <motion.article
                key={log.id}
                layout
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.98 }}
                transition={{ duration: 0.2 }}
                className="group relative"
              >
                <Link href={`/log/${log.slug}`} className="block">
                  <div className="card bg-base-200 border border-base-content/5 hover:border-primary/30 hover:bg-base-100 transition-all overflow-hidden shadow-sm hover:shadow-md">
                    <div className="card-body p-4 sm:p-5 gap-2">
                      <div className="flex flex-wrap gap-3 text-[11px] font-mono text-base-content/50">
                        <span className="flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5" />
                          {new Date(log.created_at).toLocaleDateString(lang === 'ko' ? 'ko-KR' : 'en-US', { year: 'numeric', month: 'long', day: 'numeric' })}
                        </span>
                        <span className="flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5" />
                          {lang === 'ko' ? `${log.readingMinutes}${t.log.min_read}` : `${log.readingMinutes} ${t.log.min_read}`}
                        </span>
                      </div>

                      <h2 className="text-lg sm:text-xl font-bold group-hover:text-primary transition-colors">
                        {log.title}
                      </h2>
                      <p className="text-sm text-base-content/60 line-clamp-2 leading-relaxed">
                        {log.excerpt}
                      </p>

                      <div className="flex items-center justify-between mt-auto">
                        <div className="flex flex-wrap gap-2" onClick={e => e.stopPropagation()}>
                          {log.project && (
                            <button
                              onClick={(e) => {
                                e.preventDefault();
                                setSelectedProject(log.project === selectedProject ? null : log.project!);
                              }}
                              className={`badge badge-sm py-3 px-3 font-bold transition-all ${
                                log.project === selectedProject ? 'badge-primary' : 'badge-outline hover:badge-primary'
                              }`}
                            >
                              {log.project}
                            </button>
                          )}
                          {log.tags?.slice(0, 3).map(tag => (
                            <button
                              key={tag}
                              onClick={(e) => {
                                e.preventDefault();
                                setSelectedTag(tag);
                              }}
                              className={`badge badge-sm py-2 px-2 font-bold gap-1 transition-all ${
                                tag === selectedTag ? 'badge-primary' : 'badge-ghost hover:badge-primary'
                              }`}
                            >
                              <Tag className="w-2.5 h-2.5" />
                              {tag}
                            </button>
                          ))}
                        </div>
                        <span className="hidden sm:flex items-center gap-1.5 text-sm font-bold text-primary opacity-0 group-hover:opacity-100 transition-all translate-x-2 group-hover:translate-x-0 shrink-0">
                          {t.log.read_now} <ChevronRight className="w-4 h-4" />
                        </span>
                      </div>
                    </div>
                  </div>
                </Link>
              </motion.article>
            ))
          ) : (
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="text-center py-32 space-y-4 bg-base-200/50 rounded-3xl border border-dashed border-base-content/10"
            >
              <div className="bg-base-300 w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4">
                <Search className="w-8 h-8 opacity-20" />
              </div>
              <p className="text-lg font-bold opacity-40">
                {selectedTag
                  ? (lang === 'ko' ? `'${selectedTag}' 태그와 일치하는 검색 결과가 없습니다.` : `No logs found for tag "${selectedTag}".`)
                  : t.log.no_results}
              </p>
              {(search || selectedTag || selectedProject) && (
                <button
                  onClick={() => { setSearch(''); setSelectedTag(null); setSelectedProject(null); }}
                  className="btn btn-outline btn-sm rounded-xl px-6"
                >
                  {t.log.clear_filters}
                </button>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* 무한 스크롤 타겟 및 로딩 표시 */}
      {displayLimit < filteredLogs.length && (
        <div ref={observerTarget} className="flex justify-center py-12">
          <div className="flex flex-col items-center gap-2 text-base-content/30 font-bold uppercase tracking-widest text-xs">
            <Loader2 className="w-6 h-6 animate-spin" />
            {t.log.loading_more}
          </div>
        </div>
      )}

    </div>
  );
}


