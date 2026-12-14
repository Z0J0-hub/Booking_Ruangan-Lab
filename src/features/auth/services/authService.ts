import { readInput, readNewPassword } from '../../../lib/inputPolicy.ts';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Profile } from '@/lib/types';
import type { AuthService } from '../types';

async function withinStartupTimeout<T>(request: PromiseLike<T>, task: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve(request),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error(`${task} terlalu lama. Periksa koneksi internet lalu muat ulang halaman.`)), 10_000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export function createAuthService(client: SupabaseClient): AuthService {
  return {
    async getSession() {
      const { data, error } = await withinStartupTimeout(client.auth.getSession(), 'Memulihkan sesi login');
      if (error) throw error;
      return data.session;
    },

    async getProfile(userId) {
      for (let attempt = 0; attempt < 2; attempt++) {
        const { data, error } = await withinStartupTimeout(
          client.from('profiles').select('*').eq('id', userId).maybeSingle(), 'Mengambil profil',
        );
        if (error) throw error;
        if (data) return data as Profile;
        if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 1000));
      }
      throw new Error('Profil belum tersedia. Silakan hubungi administrator.');
    },

    subscribe(listener) {
      const timers = new Set<ReturnType<typeof setTimeout>>();
      const { data: { subscription } } = client.auth.onAuthStateChange((event, session) => {
        const timer = setTimeout(() => {
          timers.delete(timer);
          listener(event, session);
        }, 0);
        timers.add(timer);
      });
      return () => {
        subscription.unsubscribe();
        for (const timer of timers) clearTimeout(timer);
        timers.clear();
      };
    },

    async signIn(email, password) {
      const { data, error } = await client.auth.signInWithPassword({ email: readInput('email', email), password: readInput('password', password) });
      if (error) throw error;
      if (!data.session) throw new Error('Login tidak menghasilkan sesi. Silakan coba kembali.');
      return data.session;
    },

    async signUp({ email, password, username, full_name, phone, student_id }) {
      const { data, error } = await client.auth.signUp({
        email: readInput('email', email), password: readNewPassword(password),
        options: { data: { username: readInput('username', username), full_name: readInput('full_name', full_name),
          phone: readInput('phone', phone || '') || undefined, student_id: readInput('student_id', student_id || '') || undefined } },
      });
      if (error) throw error;
      return { requiresEmailConfirmation: !data.session };
    },

    async requestPasswordReset(email) {
      const { error } = await client.auth.resetPasswordForEmail(readInput('email', email), { redirectTo: window.location.origin });
      if (error) throw error;
    },

    async updatePassword(password) {
      const { error } = await client.auth.updateUser({ password: readNewPassword(password) });
      if (error) throw error;
    },

    async signOut() {
      const { error } = await client.auth.signOut();
      if (error) throw error;
    },
  };
}
