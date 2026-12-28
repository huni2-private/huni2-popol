'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { LogOut } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

export default function AdminSignOut() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function signOut() {
    setBusy(true);
    setFailed(false);
    const { error } = await createClient().auth.signOut();
    if (error) { setBusy(false); setFailed(true); return; }
    router.push('/admin/login');
    router.refresh();
  }
  return <button onClick={signOut} disabled={busy} className="inline-flex items-center gap-1 text-xs shrink-0 hover:text-error disabled:opacity-40"><LogOut className="w-3 h-3" />{failed ? '로그아웃 재시도' : busy ? '로그아웃 중' : '로그아웃'}</button>;
}
