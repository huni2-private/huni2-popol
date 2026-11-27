'use client';

import dynamic from 'next/dynamic';
import { useState, useEffect, useMemo, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Save, ArrowLeft, Loader2, Image as ImageIcon, Type, Tag, Eye, EyeOff, CalendarDays, Check } from 'lucide-react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { AdminToast, useAdminToast } from '@/components/admin/AdminToast';

const Editor = dynamic(() => import('@/components/admin/Editor'), {
  ssr: false,
  loading: () => (
    <div className="h-[600px] w-full bg-base-300 animate-pulse rounded-lg flex items-center justify-center text-base-content/40">
      에디터 로딩 중...
    </div>
  ),
});

function slugify(text: string) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9가-힣\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

function extractExcerpt(markdown: string, maxLen = 150) {
  return markdown
    .replace(/```[\s\S]*?```/g, '')
    .replace(/[#*`>\-_\[\]!]/g, '')
    .replace(/\n+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function AdminWriteInner() {
  const [title, setTitle]       = useState('');
  const [content, setContent]   = useState('');
  const [category, setCategory] = useState<'log' | 'project' | 'note'>('log');
  const [project, setProject]   = useState('');
  const [tags, setTags]         = useState('');
  const [published, setPublished] = useState(false);
  const [createdAt, setCreatedAt] = useState(() => new Date().toISOString().slice(0, 16));
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [initialLoad, setInitialLoad] = useState(false);
  const [originalSlug, setOriginalSlug] = useState<string | null>(null);
  const [projectKeys, setProjectKeys] = useState<string[]>([]);
  const [existingTags, setExistingTags] = useState<string[]>([]);
  const [showTagSuggestions, setShowTagSuggestions] = useState(false);
  const { toast, showToast } = useAdminToast();
  const router = useRouter();
  const searchParams = useSearchParams();
  const editId = searchParams.get('id');
  const supabase = createClient();

  useEffect(() => {
    supabase.from('projects').select('title, project_key').then(({ data }) => {
      setProjectKeys((data ?? []).map(p => p.project_key || p.title).filter(Boolean));
    });
    supabase.from('logs').select('tags').then(({ data }) => {
      const counts: Record<string, number> = {};
      (data ?? []).forEach(row => (row.tags ?? []).forEach((t: string) => { counts[t] = (counts[t] ?? 0) + 1; }));
      setExistingTags(Object.keys(counts).sort((a, b) => counts[b] - counts[a]));
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load existing log when editing
  useEffect(() => {
    if (!editId) return;
    (async () => {
      setInitialLoad(true);
      const { data } = await supabase
        .from('logs')
        .select('*')
        .eq('id', editId)
        .single();
      if (data) {
        setTitle(data.title);
        setContent(data.content);
        setCategory(data.category);
        setProject(data.project ?? '');
        setTags((data.tags ?? []).join(', '));
        setPublished(data.published);
        setCreatedAt(new Date(data.created_at).toISOString().slice(0, 16));
        setOriginalSlug(data.slug);
      }
      setInitialLoad(false);
    })();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editId]);

  const handleSave = async () => {
    if (!title.trim() || !content.trim()) {
      showToast('제목과 내용을 입력해주세요.', 'error');
      return;
    }
    setSaveStatus('saving');

    const excerpt = extractExcerpt(content);
    const tagArr  = tags.split(',').map(t => t.trim()).filter(Boolean);
    const projectVal = project.trim() || null;

    const created_at = new Date(createdAt).toISOString();

    if (editId) {
      // 슬러그는 글 생성 시 한 번만 정하고 이후 수정에서는 그대로 유지한다 —
      // 제목이 같은 글이 둘 이상 생기면 매번 슬러그를 재생성할 때 unique 제약 충돌로
      // 저장이 조용히 실패하는 문제가 있었다.
      const { error } = await supabase
        .from('logs')
        .update({ title, slug: originalSlug, excerpt, content, category, project: projectVal, tags: tagArr, published, created_at })
        .eq('id', editId);

      if (error) { showToast(`저장 실패: ${error.message}`, 'error'); setSaveStatus('idle'); return; }
      setSaveStatus('saved');
      showToast('저장됨', 'success');
      setTimeout(() => setSaveStatus('idle'), 2000);
    } else {
      const slug = slugify(title) || `post-${Date.now()}`;
      const { error } = await supabase
        .from('logs')
        .insert({ title, slug, excerpt, content, category, project: projectVal, tags: tagArr, published, created_at });

      if (error) { showToast(`저장 실패: ${error.message}`, 'error'); setSaveStatus('idle'); return; }
      router.push('/admin/logs');
      router.refresh();
    }
  };

  // 태그 입력은 쉼표로 구분된 하나의 문자열(tags)이다. 자동완성은 "마지막(입력 중인) 토큰"만
  // 대상으로 하고, 고르면 그 토큰만 완성된 태그로 교체한다 — 앞서 입력해둔 태그들은 그대로 둔다.
  const tagSegments = tags.split(',');
  const currentTagToken = tagSegments[tagSegments.length - 1].trim().toLowerCase();
  const typedTags = new Set(tagSegments.slice(0, -1).map(t => t.trim()).filter(Boolean));
  const tagSuggestions = useMemo(() => {
    return existingTags
      .filter(t => !typedTags.has(t) && t.toLowerCase().includes(currentTagToken))
      .slice(0, 8);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [existingTags, currentTagToken, tags]);

  const selectTag = (tag: string) => {
    const priorTags = tagSegments.slice(0, -1).map(t => t.trim()).filter(Boolean);
    setTags([...priorTags, tag].join(', ') + ', ');
  };

  if (initialLoad) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto space-y-8 pb-20">
      <AdminToast toast={toast} />
      {/* Toolbar */}
      <div className="flex items-center justify-between border-b border-base-content/10 pb-6">
        <div className="flex items-center gap-4">
          <Link href="/admin/logs" className="btn btn-ghost btn-circle">
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div>
            <h1 className="text-2xl font-bold">{editId ? '포스트 편집' : '새 포스트 작성'}</h1>
            <p className="text-xs opacity-50 font-mono uppercase tracking-widest">
              {editId ? 'Edit Archive' : 'Create New Archive'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={() => setPublished(p => !p)}
            className={`btn btn-sm rounded-full gap-2 ${published ? 'btn-success' : 'btn-ghost bg-base-200'}`}
          >
            {published ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
            {published ? '공개' : '비공개'}
          </button>
          <button
            onClick={handleSave}
            disabled={saveStatus !== 'idle'}
            className={`btn px-8 rounded-full shadow-lg transition-all ${
              saveStatus === 'saved'
                ? 'btn-success shadow-success/20'
                : 'btn-primary hover:shadow-primary/20'
            }`}
          >
            {saveStatus === 'saving' && <span className="loading loading-dots loading-sm" />}
            {saveStatus === 'saved' && <Check className="w-4 h-4" />}
            {saveStatus === 'idle' && <Save className="w-4 h-4" />}
            {saveStatus === 'saving' ? '저장 중' : saveStatus === 'saved' ? '저장됨' : '저장'}
          </button>
        </div>
      </div>

      {/* Main Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
        {/* Editor */}
        <div className="lg:col-span-3 space-y-6">
          <input
            type="text"
            placeholder="포스트 제목을 입력하세요"
            className="input input-bordered w-full text-2xl font-bold h-16 bg-base-200 border-none focus:ring-2 focus:ring-primary/20"
            value={title}
            onChange={e => setTitle(e.target.value)}
          />
          <Editor onChange={setContent} initialValue={editId ? content : ''} />
        </div>

        {/* Sidebar */}
        <div className="space-y-6">
          <div className="card bg-base-200 border border-base-content/5">
            <div className="card-body gap-4">
              <h2 className="text-lg font-bold flex items-center gap-2">
                <Type className="w-4 h-4" /> 설정
              </h2>

              <div className="form-control gap-1">
                <label className="label py-0"><span className="label-text font-bold text-xs uppercase tracking-widest opacity-50">카테고리</span></label>
                {(['log', 'project', 'note'] as const).map(c => (
                  <label key={c} className="label cursor-pointer justify-start gap-4 p-0 py-1.5">
                    <input
                      type="radio"
                      name="category"
                      className="radio radio-primary radio-sm"
                      checked={category === c}
                      onChange={() => setCategory(c)}
                    />
                    <span className="label-text capitalize">{c}</span>
                  </label>
                ))}
              </div>

              <div className="form-control">
                <label className="label"><span className="label-text font-bold">프로젝트</span></label>
                <input
                  type="text"
                  list="project-keys"
                  placeholder="RoundWait, TimeSlot, ..."
                  className="input input-bordered input-sm w-full bg-base-100"
                  value={project}
                  onChange={e => setProject(e.target.value)}
                />
                <datalist id="project-keys">
                  {projectKeys.map(p => <option key={p} value={p} />)}
                </datalist>
                <label className="label"><span className="label-text-alt opacity-40">없으면 비워두기</span></label>
              </div>

              <div className="form-control">
                <label className="label"><span className="label-text font-bold">태그</span></label>
                <div className="relative">
                  <Tag className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 opacity-30" />
                  <input
                    type="text"
                    placeholder="Firebase, BugFix, ..."
                    className="input input-bordered input-sm w-full pl-9 bg-base-100"
                    value={tags}
                    onChange={e => setTags(e.target.value)}
                    onFocus={() => setShowTagSuggestions(true)}
                    onBlur={() => setShowTagSuggestions(false)}
                  />
                  {showTagSuggestions && tagSuggestions.length > 0 && (
                    <div className="absolute z-10 top-full mt-1 w-full bg-base-100 border border-base-content/10 rounded-lg shadow-lg overflow-hidden">
                      {tagSuggestions.map(t => (
                        <button
                          key={t}
                          type="button"
                          onMouseDown={e => { e.preventDefault(); selectTag(t); }}
                          className="w-full text-left px-3 py-1.5 text-sm hover:bg-base-200"
                        >
                          {t}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <label className="label"><span className="label-text-alt opacity-40">기술·유형만, 쉼표 구분 · 새로 만들기 전에 기존 태그부터</span></label>
              </div>

              <div className="form-control">
                <label className="label"><span className="label-text font-bold flex items-center gap-1"><CalendarDays className="w-3.5 h-3.5" /> 작성일</span></label>
                <input
                  type="datetime-local"
                  className="input input-bordered input-sm w-full bg-base-100"
                  value={createdAt}
                  onChange={e => setCreatedAt(e.target.value)}
                />
              </div>

              <div className="form-control">
                <label className="label cursor-pointer justify-between">
                  <span className="label-text font-bold">발행 상태</span>
                  <input
                    type="checkbox"
                    className="toggle toggle-primary toggle-sm"
                    checked={published}
                    onChange={e => setPublished(e.target.checked)}
                  />
                </label>
                <span className="text-xs opacity-40 px-1">{published ? '공개 — 누구나 열람 가능' : '비공개 — 나만 볼 수 있음'}</span>
              </div>
            </div>
          </div>

          <div className="card bg-base-200 border border-base-content/5">
            <div className="card-body gap-3">
              <h2 className="text-sm font-bold flex items-center gap-2 opacity-50">
                <ImageIcon className="w-4 h-4" /> 대표 이미지
              </h2>
              <p className="text-xs opacity-40">에디터 내 이미지 첨부는 툴바의 이미지 버튼을 사용하세요.</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function AdminWrite() {
  return (
    <Suspense fallback={<div className="min-h-[60vh] flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div>}>
      <AdminWriteInner />
    </Suspense>
  );
}
