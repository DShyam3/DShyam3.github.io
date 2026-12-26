import { expect, it, vi } from 'vitest';
import type { Experience } from '@/hooks/useResume';
import { matchEmployerOrg } from './employer-logo';
import { withPayrollNames } from './usePaidRoles';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));

const role = (id: string, company: string): Experience => ({
  id, company, title: 'Engineer', location: '', start_date: 'Jan 2024', end_date: 'Present', logo_url: `/${id}.png`, order: 0,
});

it('matches a payslip to the role paid under that name, and to no other', () => {
  const roles = withPayrollNames(
    [role('exp_1', 'Apex Aerospace'), role('exp_2', 'Acme Robotics')],
    [{ role_key: 'exp_1', names: ['Beacon Staffing'] }, { role_key: 'exp_gone', names: ['Delta Payroll'] }],
  );
  const orgs = roles.map(r => ({ name: r.company, aliases: r.aliases, logoUrl: r.logo_url }));
  expect(matchEmployerOrg('Beacon Staffing Ltd', orgs)?.name).toBe('Apex Aerospace');
  expect(matchEmployerOrg('Acme Robotics Ltd', orgs)?.name).toBe('Acme Robotics');
  expect(matchEmployerOrg('Delta Payroll', orgs)).toBeNull();
});

it('takes names from the private rows alone', () => {
  const [paid] = withPayrollNames([{ ...role('exp_1', 'Apex Aerospace'), aliases: ['Old Name'] } as Experience], []);
  expect(paid.aliases).toBeUndefined();
});
