import { supabase } from '@/lib/supabase';
import { createAuthService } from '../services/authService';
import { createAuthStore } from './createAuthStore';

export const useAuthStore = createAuthStore(createAuthService(supabase));
