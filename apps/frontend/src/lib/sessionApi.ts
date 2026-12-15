import { supabase } from './supabase';
import { createApiClient } from './apiClient';

export const sessionApi = createApiClient(async () => {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  return data.session?.access_token || null;
});
