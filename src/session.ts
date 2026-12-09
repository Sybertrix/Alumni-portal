import { createContext, useContext } from 'react';
import type { Session } from '@supabase/supabase-js';

export type Member = {id: string; status: 'approved'|'pending'|'rejected'|'suspended'; role: 'admin'|'alumnus'};
export const SessionContext = createContext<{
  session: Session | null; member: Member | null; loading: boolean; recovery: boolean; error: string;
  refresh: () => void;
}>({session: null, member: null, loading: true, recovery: false, error: '', refresh() {}});
export const useSession = () => useContext(SessionContext);
