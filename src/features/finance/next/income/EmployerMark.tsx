import { useMemo, useState } from 'react';
import { useEducation } from '@/hooks/useResume';
import { cn } from '@/lib/utils';
import { logoKey, payeeMark, resolveMerchant } from '@/lib/finance';
import { MARK_SHAPE } from '../../components/MerchantAvatar';
import { employerLogo, type EmployerOrg } from '../../employer-logo';
import { useMerchantLogos } from '../../useMerchantLogos';
import { usePaidRoles } from '../../usePaidRoles';
import { employerInitials } from './overview-model';

/** The About page's experience and education rows, where an employer mark looks for its logo first. */
export function useEmployerOrgs(): EmployerOrg[] {
  const experience = usePaidRoles();
  const { education } = useEducation();
  return useMemo(
    () => [
      ...experience.map(e => ({ name: e.company, aliases: e.aliases, logoUrl: e.logo_url })),
      ...education.map(e => ({ name: e.school, logoUrl: e.logo_url })),
    ],
    [experience, education],
  );
}

/** An employer's logo on a white tile, one the owner added in Review, or its initials when the site holds no logo for it or the logo fails to load twice. */
export function EmployerMark({ employer, orgs, small = false }: { employer?: string; orgs: readonly EmployerOrg[]; small?: boolean }) {
  const savedLogos = useMerchantLogos();
  const logo = employerLogo(employer, orgs, name => savedLogos.get(resolveMerchant(name).slug)) ?? savedLogos.get(logoKey(payeeMark(employer ?? '')));
  // One entry per failed load: a stalled download usually works the second time.
  const [failed, setFailed] = useState<string[]>([]);
  const tries = failed.filter(src => src === logo).length;
  const size = small ? 'size-6' : 'size-9';
  if (logo && tries < 2) {
    return (
      <span aria-hidden="true" className={cn('grid shrink-0 place-items-center bg-white ring-1 ring-black/10 dark:ring-white/15', MARK_SHAPE, small ? 'p-1' : 'p-2', size)}>
        <img key={`${logo} ${tries}`} src={logo} alt="" onError={() => setFailed(list => [...list, logo])} className="no-outline size-full object-contain" />
      </span>
    );
  }
  return (
    <span aria-hidden="true" className={cn('grid shrink-0 place-items-center bg-muted font-bold text-muted-foreground', MARK_SHAPE, small ? 'text-[10px]' : 'text-xs', size)}>
      {employerInitials(employer)}
    </span>
  );
}
