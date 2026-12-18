import { useMemo, useState } from 'react';
import { useEducation, useExperience } from '@/hooks/useResume';
import { cn } from '@/lib/utils';
import { employerLogo } from '../../employer-logo';
import { employerInitials } from './overview-model';

export type EmployerOrg = { name: string; aliases?: readonly string[]; logoUrl?: string | null };

/** The About page's experience and education rows: the only logos an employer mark may use, nothing fetched. */
export function useEmployerOrgs(): EmployerOrg[] {
  const { experience } = useExperience();
  const { education } = useEducation();
  return useMemo(
    () => [
      ...experience.map(e => ({ name: e.company, aliases: e.aliases, logoUrl: e.logo_url })),
      ...education.map(e => ({ name: e.school, logoUrl: e.logo_url })),
    ],
    [experience, education],
  );
}

/** An employer's logo on a white tile, or its initials when the site holds no logo for it or the logo fails to load twice. */
export function EmployerMark({ employer, orgs, small = false }: { employer?: string; orgs: readonly EmployerOrg[]; small?: boolean }) {
  const logo = employerLogo(employer, orgs);
  // One entry per failed load: a stalled download usually works the second time.
  const [failed, setFailed] = useState<string[]>([]);
  const tries = failed.filter(src => src === logo).length;
  const size = small ? 'size-6 rounded-md' : 'size-9 rounded-xl';
  if (logo && tries < 2) {
    return (
      <span aria-hidden="true" className={cn('grid shrink-0 place-items-center bg-white ring-1 ring-black/10', small ? 'p-1' : 'p-2', size)}>
        <img key={`${logo} ${tries}`} src={logo} alt="" onError={() => setFailed(list => [...list, logo])} className="size-full object-contain" />
      </span>
    );
  }
  return (
    <span aria-hidden="true" className={cn('grid shrink-0 place-items-center bg-primary/10 font-bold text-primary', small ? 'text-[10px]' : 'text-xs', size)}>
      {employerInitials(employer)}
    </span>
  );
}
