import type { AuthChangeEvent, Session } from '@supabase/supabase-js';
import type { StudentProfile, UserRole } from '../types/game';
import { getSupabaseClient, isEmailAllowed, getAllowedEmailDomains } from './supabaseClient';

export const DEFAULT_INSTITUTION = 'คณะพยาบาลศาสตร์ มหาวิทยาลัยขอนแก่น';

export interface AuthProfileRecord {
  id: string;
  email: string;
  studentId: string;
  name: string;
  institution: string;
  role: UserRole;
  avatarUrl?: string;
  isProfileComplete: boolean;
}

export interface ProfileUpdateInput {
  studentId: string;
  name: string;
  institution?: string;
}

interface RawProfileRow {
  id: string;
  email: string;
  student_id: string | null;
  full_name: string | null;
  institution: string | null;
  role: string | null;
  avatar_url: string | null;
}

function mapProfileRow(row: RawProfileRow): AuthProfileRecord {
  const studentId = (row.student_id ?? '').trim();
  const name = (row.full_name ?? '').trim();
  const institution = (row.institution ?? DEFAULT_INSTITUTION).trim() || DEFAULT_INSTITUTION;
  const role: UserRole = row.role === 'admin' ? 'admin' : 'student';

  return {
    id: row.id,
    email: row.email,
    studentId,
    name,
    institution,
    role,
    avatarUrl: row.avatar_url ?? undefined,
    isProfileComplete: Boolean(studentId && name),
  };
}

export function profileRecordToStudent(record: AuthProfileRecord): StudentProfile {
  return {
    userId: record.id,
    email: record.email,
    studentId: record.studentId,
    name: record.name,
    institution: record.institution,
    role: record.role,
    avatarUrl: record.avatarUrl,
  };
}

export async function signInWithGoogle(): Promise<{ error: string | null }> {
  const client = getSupabaseClient();
  if (!client) {
    return { error: 'ยังไม่ได้ตั้งค่าการเชื่อมต่อ Supabase (.env.local)' };
  }

  const redirectTo =
    typeof window !== 'undefined' ? `${window.location.origin}/` : undefined;

  const { error } = await client.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo,
      queryParams: {
        prompt: 'select_account',
      },
    },
  });

  if (error) {
    return { error: error.message };
  }
  return { error: null };
}

export async function signOutGoogle(): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  try {
    await client.auth.signOut();
  } catch {
    // Ignore network sign-out errors; client clears local session state.
  }
}

export async function getCurrentSession(): Promise<Session | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  try {
    const { data, error } = await client.auth.getSession();
    if (error) return null;
    return data.session;
  } catch {
    return null;
  }
}

export function subscribeAuthChanges(
  callback: (event: AuthChangeEvent, session: Session | null) => void,
): () => void {
  const client = getSupabaseClient();
  if (!client) return () => {};
  const { data } = client.auth.onAuthStateChange(callback);
  return () => {
    data.subscription.unsubscribe();
  };
}

export async function validateSessionAndLoadProfile(
  session: Session | null,
): Promise<{
  profile: AuthProfileRecord | null;
  rejectedReason: string | null;
}> {
  if (!session?.user) {
    return { profile: null, rejectedReason: null };
  }

  const email = session.user.email ?? '';
  if (!isEmailAllowed(email)) {
    const domains = getAllowedEmailDomains().map((d) => `@${d}`).join(', ');
    await signOutGoogle();
    return {
      profile: null,
      rejectedReason: `บัญชี ${email} ไม่ได้รับอนุญาตให้เข้าใช้งาน กรุณาใช้อีเมลสถาบัน (${domains})`,
    };
  }

  const profile = await fetchOrCreateProfile(session);
  return { profile, rejectedReason: null };
}

export async function fetchOrCreateProfile(
  session: Session,
): Promise<AuthProfileRecord | null> {
  const client = getSupabaseClient();
  if (!client) return null;

  const user = session.user;
  const email = user.email ?? '';
  const avatarUrl =
    typeof user.user_metadata?.avatar_url === 'string'
      ? user.user_metadata.avatar_url
      : null;

  const { data, error } = await client
    .from('profiles')
    .select('id, email, student_id, full_name, institution, role, avatar_url')
    .eq('id', user.id)
    .maybeSingle();

  if (!error && data) {
    return mapProfileRow(data as RawProfileRow);
  }

  // Fallback insert if auth trigger hasn't run yet
  const { data: inserted, error: insertError } = await client
    .from('profiles')
    .upsert(
      {
        id: user.id,
        email,
        avatar_url: avatarUrl,
        institution: DEFAULT_INSTITUTION,
      },
      { onConflict: 'id' },
    )
    .select('id, email, student_id, full_name, institution, role, avatar_url')
    .single();

  if (insertError || !inserted) {
    return {
      id: user.id,
      email,
      studentId: '',
      name: '',
      institution: DEFAULT_INSTITUTION,
      role: 'student',
      avatarUrl: avatarUrl ?? undefined,
      isProfileComplete: false,
    };
  }

  return mapProfileRow(inserted as RawProfileRow);
}

export async function saveUserProfile(
  userId: string,
  email: string,
  input: ProfileUpdateInput,
  avatarUrl?: string,
): Promise<{ profile: AuthProfileRecord | null; error: string | null }> {
  const client = getSupabaseClient();
  if (!client) {
    return { profile: null, error: 'ยังไม่ได้ตั้งค่า Supabase' };
  }

  const studentId = input.studentId.trim();
  const fullName = input.name.trim();
  const institution = (input.institution ?? '').trim() || DEFAULT_INSTITUTION;

  const { data, error } = await client
    .from('profiles')
    .upsert(
      {
        id: userId,
        email,
        student_id: studentId,
        full_name: fullName,
        institution,
        ...(avatarUrl ? { avatar_url: avatarUrl } : {}),
      },
      { onConflict: 'id' },
    )
    .select('id, email, student_id, full_name, institution, role, avatar_url')
    .single();

  if (error || !data) {
    return { profile: null, error: error?.message ?? 'ไม่สามารถบันทึกข้อมูลผู้เรียนได้' };
  }

  return { profile: mapProfileRow(data as RawProfileRow), error: null };
}
