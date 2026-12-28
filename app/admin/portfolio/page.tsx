'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import Image from 'next/image';
import {
  Plus, Pencil, Trash2, ExternalLink, GitFork, FileText,
  Loader2, X, GripVertical, Globe, Package, Upload, Check
} from 'lucide-react';
import { AdminToast, useAdminToast } from '@/components/admin/AdminToast';

interface Project {
  id: string;
  title: string;
  project_key: string;
  description: string;
  resume_summary: string;
  role_summary: string;
  type: 'personal' | 'company';
  status: 'live' | 'wip' | 'archived';
  tags: string[];
  image_url: string;
  project_url: string;
  github_url: string;
  pdf_url: string;
  display_order: number;
  show_in_resume: boolean;
  featured: boolean;
  created_at: string;
}

const EMPTY: Omit<Project, 'id' | 'created_at'> = {
  title: '', project_key: '', description: '', resume_summary: '', role_summary: '', type: 'personal', status: 'live',
  tags: [], image_url: '', project_url: '', github_url: '', pdf_url: '', display_order: 0,
  show_in_resume: true, featured: false,
};

const STATUS_BADGE: Record<Project['status'], string> = {
  live:     'badge-success',
  wip:      'badge-warning',
  archived: 'badge-ghost',
};
const TYPE_BADGE: Record<Project['type'], string> = {
  personal: 'badge-primary',
  company:  'badge-secondary',
};

export default function AdminPortfolio() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading]   = useState(true);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [deleting, setDeleting] = useState<string | null>(null);
  const [deletingConfirm, setDeletingConfirm] = useState<string | null>(null);
  const { toast, showToast } = useAdminToast();

  // Modal state
  const [open, setOpen]         = useState(false);
  const [editId, setEditId]     = useState<string | null>(null);
  const [form, setForm]         = useState({ ...EMPTY, tags: '' as unknown as string });
  const [uploading, setUploading] = useState(false);
  const [uploadingPdf, setUploadingPdf] = useState(false);
  const [preview, setPreview]   = useState<string>('');

  const supabase = createClient();

  const fetchProjects = async () => {
    const { data } = await supabase
      .from('projects')
      .select('*')
      .order('display_order', { ascending: true });
    setProjects(data ?? []);
    setLoading(false);
  };

  useEffect(() => { fetchProjects(); }, []); // eslint-disable-line

  const openCreate = () => {
    setEditId(null);
    setForm({ ...EMPTY, tags: '' as unknown as string });
    setPreview('');
    setOpen(true);
  };

  const openEdit = (p: Project) => {
    setEditId(p.id);
    setForm({
      ...p,
      project_key: p.project_key ?? '',
      description: p.description ?? '',
      resume_summary: p.resume_summary ?? '',
      role_summary: p.role_summary ?? '',
      image_url: p.image_url ?? '',
      project_url: p.project_url ?? '',
      github_url: p.github_url ?? '',
      pdf_url: p.pdf_url ?? '',
      tags: (p.tags ?? []).join(', ') as unknown as string,
    });
    setPreview(p.image_url || '');
    setOpen(true);
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    const ext  = file.name.split('.').pop();
    // eslint-disable-next-line react-hooks/purity
    const path = `${Date.now()}.${ext}`;

    const { error } = await supabase.storage.from('portfolio').upload(path, file, { upsert: true });
    if (error) { showToast('업로드 실패: ' + error.message, 'error'); setUploading(false); return; }

    const { data: { publicUrl } } = supabase.storage.from('portfolio').getPublicUrl(path);
    field('image_url', publicUrl);
    setPreview(publicUrl);
    setUploading(false);
  };

  const handlePdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingPdf(true);
    // eslint-disable-next-line react-hooks/purity
    const path = `pdf/${Date.now()}.pdf`;

    const { error } = await supabase.storage.from('portfolio').upload(path, file, { upsert: true });
    if (error) { showToast('업로드 실패: ' + error.message, 'error'); setUploadingPdf(false); return; }

    const { data: { publicUrl } } = supabase.storage.from('portfolio').getPublicUrl(path);
    field('pdf_url', publicUrl);
    setUploadingPdf(false);
  };

  const handleSave = async () => {
    if (!form.title.trim()) { showToast('제목을 입력하세요.', 'error'); return; }

    const projectKey = form.project_key.trim();
    if (projectKey) {
      const dup = projects.find(p => p.id !== editId && (p.project_key ?? '').toLowerCase() === projectKey.toLowerCase());
      if (dup) { showToast(`이미 "${dup.title}"에서 사용 중인 프로젝트 키입니다.`, 'error'); return; }
    }

    setSaveStatus('saving');

    const payload = {
      ...form,
      project_key: projectKey || null,
      tags: typeof form.tags === 'string'
        ? [...new Set((form.tags as string).split(',').map((t: string) => t.trim()).filter(Boolean))]
        : form.tags,
    };

    if (editId) {
      const { error } = await supabase.from('projects').update(payload).eq('id', editId);
      if (error) { showToast(error.message, 'error'); setSaveStatus('idle'); return; }
    } else {
      const { error } = await supabase.from('projects').insert(payload);
      if (error) { showToast(error.message, 'error'); setSaveStatus('idle'); return; }
    }

    setSaveStatus('saved');
    showToast('저장됨', 'success');
    setTimeout(() => { setSaveStatus('idle'); setOpen(false); fetchProjects(); }, 800);
  };

  const handleDelete = async (id: string) => {
    setDeleting(id);
    const { error } = await supabase.from('projects').delete().eq('id', id);
    setDeleting(null);
    setDeletingConfirm(null);
    if (error) { showToast('삭제 실패', 'error'); return; }
    showToast('삭제됨', 'success');
    fetchProjects();
  };

  const field = (key: keyof typeof form, value: string | boolean | number) =>
    setForm(f => ({ ...f, [key]: value }));

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <Loader2 className="w-10 h-10 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto space-y-8 pb-20">
      <AdminToast toast={toast} />
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-3">
            <Package className="w-7 h-7 text-primary" /> Portfolio
          </h1>
          <p className="text-sm opacity-50 mt-1">프로젝트 카드를 추가·편집·삭제하세요.</p>
        </div>
        <button onClick={openCreate} className="btn btn-primary rounded-2xl gap-2 shadow-lg shadow-primary/20">
          <Plus className="w-4 h-4" /> 프로젝트 추가
        </button>
      </div>

      {/* Project Grid */}
      {projects.length === 0 ? (
        <div className="card bg-base-200 border-2 border-dashed border-base-content/10">
          <div className="card-body items-center text-center py-20 gap-4">
            <Package className="w-12 h-12 opacity-20" />
            <p className="opacity-40 italic">아직 프로젝트가 없습니다. 첫 번째 프로젝트를 추가하세요.</p>
            <button onClick={openCreate} className="btn btn-primary btn-sm rounded-full">
              <Plus className="w-4 h-4" /> 지금 추가
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {projects.map(p => (
            <div
              key={p.id}
              className="card bg-base-200 border border-base-content/5 hover:border-primary/20 transition-all group overflow-hidden"
            >
              {/* Image */}
              <figure className="relative h-44 bg-base-300 overflow-hidden">
                {p.image_url ? (
                  <Image
                    src={p.image_url}
                    alt={p.title}
                    fill
                    sizes="(max-width: 768px) 100vw, (max-width: 1280px) 50vw, 33vw"
                    className="object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center opacity-20">
                    <Globe className="w-12 h-12" />
                  </div>
                )}
                {/* Drag handle hint */}
                <div className="absolute top-2 left-2 opacity-0 group-hover:opacity-40 transition-opacity">
                  <GripVertical className="w-5 h-5" />
                </div>
              </figure>

              <div className="card-body p-5 gap-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className={`badge badge-sm font-bold ${TYPE_BADGE[p.type]}`}>{p.type}</span>
                  <span className={`badge badge-sm ${STATUS_BADGE[p.status]}`}>{p.status}</span>
                  {p.show_in_resume === false && (
                    <span className="badge badge-ghost badge-sm text-[9px] opacity-50">이력서 제외</span>
                  )}
                  {p.featured && (
                    <span className="badge badge-outline badge-primary badge-sm text-[9px]">대표</span>
                  )}
                </div>

                <h2 className="font-bold text-lg leading-tight">{p.title}</h2>
                <p className="text-sm text-base-content/60 line-clamp-2">{p.description}</p>

                {p.tags?.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {p.tags.slice(0, 4).map(t => (
                      <span key={t} className="badge badge-ghost text-[10px]">{t}</span>
                    ))}
                    {p.tags.length > 4 && (
                      <span className="badge badge-ghost text-[10px]">+{p.tags.length - 4}</span>
                    )}
                  </div>
                )}

                {/* Links */}
                <div className="flex items-center gap-1 pt-1 border-t border-base-content/5">
                  {p.project_url && (
                    <a href={p.project_url} target="_blank" className="btn btn-ghost btn-xs gap-1" title="Live Site">
                      <ExternalLink className="w-3 h-3" /> Live
                    </a>
                  )}
                  {p.github_url && (
                    <a href={p.github_url} target="_blank" className="btn btn-ghost btn-xs gap-1" title="GitHub">
                      <GitFork className="w-3 h-3" /> Code
                    </a>
                  )}
                  {p.pdf_url && (
                    <a href={p.pdf_url} target="_blank" className="btn btn-ghost btn-xs gap-1" title="PDF">
                      <FileText className="w-3 h-3" /> PDF
                    </a>
                  )}
                  <div className="flex-1" />
                  <button onClick={() => openEdit(p)} className="btn btn-ghost btn-xs" title="편집">
                    <Pencil className="w-3 h-3" />
                  </button>
                  {deletingConfirm === p.id ? (
                    <div className="flex items-center gap-1 animate-in fade-in slide-in-from-right-2 duration-200">
                      <button
                        onClick={() => handleDelete(p.id)}
                        disabled={deleting === p.id}
                        className="btn btn-error btn-xs rounded-lg gap-1"
                      >
                        {deleting === p.id
                          ? <span className="loading loading-dots loading-xs" />
                          : <Trash2 className="w-3 h-3" />}
                        삭제
                      </button>
                      <button onClick={() => setDeletingConfirm(null)} className="btn btn-ghost btn-xs rounded-lg">취소</button>
                    </div>
                  ) : (
                    <button
                      onClick={() => setDeletingConfirm(p.id)}
                      disabled={!!deleting}
                      className="btn btn-ghost btn-xs text-error"
                      title="삭제"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ── Modal ─────────────────────────────────────────── */}
      {open && (
        <div className="modal modal-open">
          <div className="admin-edit-modal modal-box max-w-3xl w-full rounded-3xl">
            <div className="flex items-center justify-between shrink-0">
              <h3 className="text-xl font-bold">
                {editId ? '프로젝트 편집' : '새 프로젝트'}
              </h3>
              <button onClick={() => setOpen(false)} className="btn btn-ghost btn-circle btn-sm">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto space-y-4 pr-1">
              {/* Title */}
              <div className="form-control">
                <label className="label"><span className="label-text font-bold">제목 *</span></label>
                <input
                  type="text" placeholder="Project Title"
                  className="input input-bordered bg-base-200"
                  value={form.title}
                  onChange={e => field('title', e.target.value)}
                />
              </div>

              {/* Project Key */}
              <div className="form-control">
                <label className="label">
                  <span className="label-text font-bold">프로젝트 키</span>
                  <span className="label-text-alt opacity-40">글쓰기의 &apos;프로젝트&apos; 필드와 똑같이 입력</span>
                </label>
                <input
                  type="text" placeholder="RoundWait, Timeslot, ..."
                  className="input input-bordered bg-base-200"
                  value={form.project_key}
                  onChange={e => field('project_key', e.target.value)}
                />
              </div>

              {/* Description */}
              <div className="form-control">
                <label className="label"><span className="label-text font-bold">설명</span></label>
                <textarea
                  placeholder={"README 내용을 그대로 붙여넣으면 모달에서 마크다운으로 렌더링됩니다.\n## 배경\n문제 · 접근 · 결과 순으로 작성하면 임팩트가 강해집니다."}
                  className="textarea textarea-bordered bg-base-200 resize-y h-48 font-mono text-xs"
                  value={form.description}
                  onChange={e => field('description', e.target.value)}
                />
              </div>

              {/* Resume Summary */}
              <div className="form-control">
                <label className="label">
                  <span className="label-text font-bold">이력서 요약</span>
                  <span className="label-text-alt opacity-40">비워두면 설명에서 자동으로 한 문장을 뽑아 씁니다</span>
                </label>
                <textarea
                  placeholder="이력서 프로젝트 항목에만 쓰일 한 줄 요약. 마침표로 끝내지 않아도 되고, URL·괄호가 있어도 그대로 노출됩니다."
                  className="textarea textarea-bordered bg-base-200 resize-y h-20 text-sm"
                  value={form.resume_summary}
                  onChange={e => field('resume_summary', e.target.value)}
                />
              </div>

              {/* Role Summary */}
              <div className="form-control">
                <label className="label">
                  <span className="label-text font-bold">상세 상단 요약</span>
                  <span className="label-text-alt opacity-40">프로젝트 상세 페이지 제목 바로 아래에 표시</span>
                </label>
                <textarea
                  placeholder="예: 2025.11–2026.01 · 6인 팀 · AS/정기점검 스케줄링, CI/CD 담당"
                  className="textarea textarea-bordered bg-base-200 resize-y h-20 text-sm"
                  value={form.role_summary}
                  onChange={e => field('role_summary', e.target.value)}
                />
              </div>

              {/* Type + Status */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="form-control">
                  <label className="label"><span className="label-text font-bold">유형</span></label>
                  <select
                    className="select select-bordered bg-base-200"
                    value={form.type}
                    onChange={e => field('type', e.target.value)}
                  >
                    <option value="personal">Personal</option>
                    <option value="company">Company</option>
                  </select>
                </div>
                <div className="form-control">
                  <label className="label"><span className="label-text font-bold">상태</span></label>
                  <select
                    className="select select-bordered bg-base-200"
                    value={form.status}
                    onChange={e => field('status', e.target.value)}
                  >
                    <option value="live">Live</option>
                    <option value="wip">WIP</option>
                    <option value="archived">Archived</option>
                  </select>
                </div>
              </div>

              {/* Tags */}
              <div className="form-control">
                <label className="label">
                  <span className="label-text font-bold">태그</span>
                  <span className="label-text-alt opacity-40">쉼표로 구분</span>
                </label>
                <input
                  type="text" placeholder="Next.js, Supabase, TypeScript"
                  className="input input-bordered bg-base-200"
                  value={form.tags as unknown as string}
                  onChange={e => field('tags', e.target.value)}
                />
              </div>

              {/* Image Upload */}
              <div className="form-control">
                <label className="label"><span className="label-text font-bold">이미지</span></label>

                {/* Preview */}
                {preview && (
                  <div className="relative mb-3 rounded-xl overflow-hidden h-40 bg-base-300">
                    <Image src={preview} alt="preview" fill sizes="512px" className="object-cover" />
                    <button
                      type="button"
                      onClick={() => { setPreview(''); field('image_url', ''); }}
                      className="absolute top-2 right-2 btn btn-circle btn-xs bg-base-100/80"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                )}

                {/* Upload button */}
                <label className={`flex items-center gap-3 p-4 rounded-xl border-2 border-dashed border-base-content/20 hover:border-primary/50 cursor-pointer transition-all ${uploading ? 'opacity-50 pointer-events-none' : ''}`}>
                  {uploading
                    ? <Loader2 className="w-5 h-5 animate-spin text-primary" />
                    : <Upload className="w-5 h-5 text-base-content/40" />}
                  <span className="text-sm text-base-content/50">
                    {uploading ? '업로드 중...' : '클릭해서 이미지 선택 (jpg, png, webp)'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleImageUpload}
                  />
                </label>

                {/* OR direct URL */}
                <div className="divider text-xs opacity-30 my-2">또는 URL 직접 입력</div>
                <input
                  type="url" placeholder="https://..."
                  className="input input-bordered input-sm bg-base-200"
                  value={form.image_url}
                  onChange={e => { field('image_url', e.target.value); setPreview(e.target.value); }}
                />
              </div>

              {/* Links */}
              <div className="grid grid-cols-1 gap-3">
                <div className="form-control">
                  <label className="label">
                    <span className="label-text font-bold flex items-center gap-1">
                      <ExternalLink className="w-3 h-3" /> Deploy URL
                    </span>
                  </label>
                  <input
                    type="url" placeholder="https://your-project.vercel.app"
                    className="input input-bordered input-sm bg-base-200"
                    value={form.project_url}
                    onChange={e => field('project_url', e.target.value)}
                  />
                </div>
                <div className="form-control">
                  <label className="label">
                    <span className="label-text font-bold flex items-center gap-1">
                      <GitFork className="w-3 h-3" /> GitHub URL
                    </span>
                  </label>
                  <input
                    type="url" placeholder="https://github.com/..."
                    className="input input-bordered input-sm bg-base-200"
                    value={form.github_url}
                    onChange={e => field('github_url', e.target.value)}
                  />
                </div>
                <div className="form-control">
                  <label className="label">
                    <span className="label-text font-bold flex items-center gap-1">
                      <FileText className="w-3 h-3" /> PDF
                    </span>
                  </label>

                  {form.pdf_url && (
                    <div className="flex items-center gap-2 mb-2 p-2 rounded-lg bg-base-300/50 text-xs">
                      <FileText className="w-3.5 h-3.5 text-primary shrink-0" />
                      <a href={form.pdf_url} target="_blank" rel="noopener noreferrer" className="link truncate flex-1">{form.pdf_url}</a>
                      <button type="button" onClick={() => field('pdf_url', '')} className="btn btn-circle btn-xs">
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  )}

                  <label className={`flex items-center gap-3 p-4 rounded-xl border-2 border-dashed border-base-content/20 hover:border-primary/50 cursor-pointer transition-all ${uploadingPdf ? 'opacity-50 pointer-events-none' : ''}`}>
                    {uploadingPdf
                      ? <Loader2 className="w-5 h-5 animate-spin text-primary" />
                      : <Upload className="w-5 h-5 text-base-content/40" />}
                    <span className="text-sm text-base-content/50">
                      {uploadingPdf ? '업로드 중...' : '클릭해서 PDF 선택'}
                    </span>
                    <input
                      type="file"
                      accept="application/pdf"
                      className="hidden"
                      onChange={handlePdfUpload}
                    />
                  </label>

                  <div className="divider text-xs opacity-30 my-2">또는 URL 직접 입력</div>
                  <input
                    type="url" placeholder="https://... 또는 /files/project.pdf"
                    className="input input-bordered input-sm bg-base-200"
                    value={form.pdf_url}
                    onChange={e => field('pdf_url', e.target.value)}
                  />
                </div>
              </div>

              {/* Order */}
              <div className="form-control">
                <label className="label">
                  <span className="label-text font-bold">표시 순서</span>
                  <span className="label-text-alt opacity-40">낮을수록 앞에 표시</span>
                </label>
                <input
                  type="number" min={0}
                  className="input input-bordered input-sm bg-base-200 w-24"
                  value={form.display_order}
                  onChange={e => field('display_order', e.target.value)}
                />
              </div>

              {/* 이력서 포함 */}
              <div className="form-control">
                <label className="label cursor-pointer justify-start gap-3 py-3 px-4 rounded-xl bg-base-300/50 hover:bg-base-300 transition-colors">
                  <input
                    type="checkbox"
                    className="checkbox checkbox-primary checkbox-sm"
                    checked={form.show_in_resume ?? true}
                    onChange={e => field('show_in_resume', e.target.checked)}
                  />
                  <div>
                    <p className="label-text font-bold">이력서(/resume)에 포함</p>
                    <p className="text-xs opacity-40">체크 해제 시 PDF 이력서에서 숨겨집니다.</p>
                  </div>
                </label>
              </div>

              {/* 홈 대표 프로젝트 */}
              <div className="form-control">
                <label className="label cursor-pointer justify-start gap-3 py-3 px-4 rounded-xl bg-base-300/50 hover:bg-base-300 transition-colors">
                  <input
                    type="checkbox"
                    className="checkbox checkbox-primary checkbox-sm"
                    checked={form.featured ?? false}
                    onChange={e => field('featured', e.target.checked)}
                  />
                  <div>
                    <p className="label-text font-bold">홈 대표 프로젝트로 표시</p>
                    <p className="text-xs opacity-40">메인 페이지 &quot;대표 프로젝트&quot; 캐러셀에 노출됩니다. 표시 순서(위)로 정렬됩니다.</p>
                  </div>
                </label>
              </div>
            </div>

            <div className="modal-action mt-0 pt-3 border-t border-base-content/10 shrink-0">
              <button onClick={() => setOpen(false)} className="btn btn-ghost rounded-2xl">취소</button>
              <button
                onClick={handleSave}
                disabled={saveStatus !== 'idle'}
                className={`btn rounded-2xl px-8 shadow-lg transition-all ${
                  saveStatus === 'saved'
                    ? 'btn-success shadow-success/20'
                    : 'btn-primary shadow-primary/20'
                }`}
              >
                {saveStatus === 'saving' && <span className="loading loading-dots loading-sm" />}
                {saveStatus === 'saved' && <Check className="w-4 h-4" />}
                {saveStatus === 'idle' && <Save className="w-4 h-4" />}
                {saveStatus === 'saving' ? '저장 중' : saveStatus === 'saved' ? '저장됨' : '저장'}
              </button>
            </div>
          </div>
          <div className="modal-backdrop bg-base-300/60 backdrop-blur-sm" onClick={() => setOpen(false)} />
        </div>
      )}
    </div>
  );
}

// Add missing Save import
function Save({ className }: { className?: string }) {
  return (
    <svg className={className} xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
      <polyline points="17 21 17 13 7 13 7 21" />
      <polyline points="7 3 7 8 15 8" />
    </svg>
  );
}
