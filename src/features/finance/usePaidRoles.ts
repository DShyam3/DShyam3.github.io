import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { useExperience, type Experience } from '@/hooks/useResume';
import { supabase } from '@/integrations/supabase/client';

/** An About-page role, with the other names its payslips carry, such as an agency's. */
export type PaidRole = Experience & { aliases?: readonly string[] };

export const withPayrollNames = (
  roles: readonly Experience[],
  rows: readonly { role_key: string; names: string[] }[],
): PaidRole[] => {
  const byRole = new Map(rows.map(row => [row.role_key, row.names]));
  return roles.map(role => ({ ...role, aliases: byRole.get(role.id) }));
};

/** The About page's roles are public, so the names they are paid under come from a private Finance table. */
export function usePaidRoles(): PaidRole[] {
  const { isAdmin } = useAuth();
  const { experience } = useExperience();
  const { data } = useQuery({
    queryKey: ['finance', 'payroll-names'],
    staleTime: 30 * 60_000,
    enabled: isAdmin,
    queryFn: async () => {
      const { data: rows, error } = await supabase.from('finance_payroll_names').select('role_key, names');
      if (error) throw error;
      return rows;
    },
  });
  return useMemo(() => withPayrollNames(experience, data ?? []), [experience, data]);
}
