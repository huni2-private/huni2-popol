'use client';

import { motion } from 'framer-motion';
import { Mail, Download, Send, CheckCircle, AlertCircle, Loader, FileText, Copy, Check } from 'lucide-react';
import { Github, Linkedin, Twitter } from '@/components/icons/SocialIcons';
import { useI18n } from '@/lib/i18n';
import { useState } from 'react';
import Link from 'next/link';

interface ContactInfo {
  email?: string;
  github?: string;
  linkedin?: string;
  twitter?: string;
  resume_pdf?: string;
  greeting_ko?: string;
  greeting_en?: string;
}

type Status = 'idle' | 'sending' | 'success' | 'error';

export default function ContactClient({ info }: { info: ContactInfo }) {
  const { lang, t } = useI18n();
  const [name, setName]       = useState('');
  const [email, setEmail]     = useState('');
  const [message, setMessage] = useState('');
  const [status, setStatus]   = useState<Status>('idle');
  const [copied, setCopied]   = useState(false);

  const copyEmail = async () => {
    if (!info.email) return;
    try {
      await navigator.clipboard.writeText(info.email);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // 클립보드 API가 막혀 있으면 조용히 무시 — mailto 링크는 여전히 동작한다
    }
  };

  const greeting = lang === 'ko' ? info.greeting_ko : info.greeting_en;

  const socials = [
    info.github   && { name: 'Github',   icon: Github,   href: info.github },
    info.linkedin && { name: 'LinkedIn', icon: Linkedin, href: info.linkedin },
    info.twitter  && { name: 'Twitter',  icon: Twitter,  href: info.twitter },
  ].filter(Boolean) as { name: string; icon: React.ElementType; href: string }[];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus('sending');
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, message }),
      });
      if (res.ok) {
        setStatus('success');
        setName('');
        setEmail('');
        setMessage('');
      } else {
        setStatus('error');
      }
    } catch {
      setStatus('error');
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="text-center space-y-2"
      >
        <h1 className="text-3xl font-bold">
          {t.contact.page_title.split(' ').map((w, i) =>
            i === t.contact.page_title.split(' ').length - 1
              ? <span key={i} className="text-primary underline"> {w}</span>
              : <span key={i}>{w} </span>
          )}
        </h1>
        <p className="text-sm text-base-content/65">{greeting ?? t.contact.page_desc}</p>
      </motion.div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-8 items-start">
        {/* Contact Info */}
        <motion.div
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: 0.1 }}
          className="space-y-5"
        >
          {info.email && (
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <h2 className="text-xl font-bold">{t.contact.details_title}</h2>
                <span className="badge badge-primary badge-sm font-bold">
                  {lang === 'ko' ? '채용 문의 권장' : 'Preferred for hiring'}
                </span>
              </div>
              <div className="flex items-center gap-2 p-4 rounded-xl border border-primary/30 bg-primary/5">
                <a
                  href={`mailto:${info.email}`}
                  className="flex items-center gap-4 flex-1 min-w-0 group"
                >
                  <div className="p-3 rounded-lg bg-base-300 text-primary group-hover:scale-110 transition-transform shrink-0">
                    <Mail className="w-6 h-6" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs opacity-50 uppercase font-bold tracking-widest">Email</p>
                    <p className="font-mono truncate">{info.email}</p>
                  </div>
                </a>
                <button
                  type="button"
                  onClick={copyEmail}
                  className="btn btn-ghost btn-sm btn-circle shrink-0"
                  aria-label={lang === 'ko' ? '이메일 복사' : 'Copy email'}
                >
                  {copied ? <Check className="w-4 h-4 text-success" /> : <Copy className="w-4 h-4" />}
                </button>
              </div>
            </div>
          )}

          {socials.length > 0 && (
            <div className="space-y-4">
              <h2 className="text-xl font-bold">{t.contact.social_title}</h2>
              <div className="flex flex-wrap gap-3">
                {socials.map(s => (
                  <a
                    key={s.name}
                    href={s.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-4 rounded-xl border border-base-content/5 bg-base-200 hover:border-primary/50 hover:text-primary transition-all group"
                    aria-label={s.name}
                  >
                    <s.icon className="w-6 h-6 group-hover:scale-110 transition-transform" />
                  </a>
                ))}
                <Link
                  href="/resume"
                  className="flex items-center gap-2 px-5 py-3 rounded-xl border border-base-content/5 bg-base-200 hover:border-primary/50 hover:text-primary transition-all group text-sm font-semibold"
                >
                  <FileText className="w-5 h-5 group-hover:scale-110 transition-transform shrink-0" />
                  {lang === 'ko' ? '이력서' : 'Resume'}
                </Link>
              </div>
            </div>
          )}

          {info.resume_pdf && (
            <a
              href={info.resume_pdf}
              target="_blank"
              className="btn btn-outline btn-primary rounded-full gap-2 px-8 inline-flex"
            >
              <Download className="w-4 h-4" />
              {t.contact.resume_btn}
            </a>
          )}
        </motion.div>

        {/* Message Form */}
        <motion.div
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: 0.2 }}
          className="card bg-base-200 border border-base-content/5"
        >
          <form onSubmit={handleSubmit} className="card-body p-4 sm:p-5 gap-3">
            <h2 className="card-title">{t.contact.form_title}</h2>

            <div className="space-y-1.5">
              <label className="block text-sm font-semibold text-base-content/70" htmlFor="contact-name">{lang === 'ko' ? '이름' : 'Name'}</label>
              <input
                id="contact-name"
                type="text"
                required
                placeholder={t.contact.name_placeholder}
                className="input input-bordered bg-base-100 w-full"
                value={name}
                onChange={e => setName(e.target.value)}
                disabled={status === 'sending' || status === 'success'}
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-semibold text-base-content/70" htmlFor="contact-email">Email</label>
              <input
                id="contact-email"
                type="email"
                required
                placeholder={t.contact.email_placeholder}
                className="input input-bordered bg-base-100 w-full"
                value={email}
                onChange={e => setEmail(e.target.value)}
                disabled={status === 'sending' || status === 'success'}
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-semibold text-base-content/70" htmlFor="contact-message">{lang === 'ko' ? '메시지' : 'Message'}</label>
              <textarea
                id="contact-message"
                required
                placeholder={t.contact.message_placeholder}
                className="textarea textarea-bordered h-24 bg-base-100 w-full"
                value={message}
                onChange={e => setMessage(e.target.value)}
                disabled={status === 'sending' || status === 'success'}
              />
            </div>

            {status === 'success' && (
              <div className="flex items-center gap-2 text-success text-sm font-bold">
                <CheckCircle className="w-4 h-4" />
                {lang === 'ko' ? '메시지가 전송됐습니다. 곧 연락드릴게요.' : 'Message sent! I\'ll get back to you soon.'}
              </div>
            )}

            {status === 'error' && (
              <div className="flex items-center gap-2 text-error text-sm font-bold">
                <AlertCircle className="w-4 h-4" />
                {lang === 'ko' ? '전송에 실패했습니다. 다시 시도해주세요.' : 'Send failed. Please try again.'}
              </div>
            )}

            <button
              type="submit"
              disabled={status === 'sending' || status === 'success'}
              className="btn btn-primary gap-2 disabled:opacity-60"
            >
              {status === 'sending' ? (
                <><Loader className="w-4 h-4 animate-spin" /> {lang === 'ko' ? '전송 중...' : 'Sending...'}</>
              ) : status === 'success' ? (
                <><CheckCircle className="w-4 h-4" /> {lang === 'ko' ? '전송 완료' : 'Sent'}</>
              ) : (
                <><Send className="w-4 h-4" /> {t.contact.send_btn}</>
              )}
            </button>
          </form>
        </motion.div>
      </div>
    </div>
  );
}
