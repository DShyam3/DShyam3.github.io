import { createContext } from 'react';

/**
 * The mark for an employer, from the logos already on the experience and
 * education rows of this site, or a payroll company's own logo already saved
 * with the merchant logos.
 *
 * Nothing is fetched from a third party: an employer named on a payslip
 * draws its mark from the logos this person already uploaded for their own
 * About page, offline and without a request that would tell anyone who
 * employs them. Matching is by slug, so a row without a stored logo simply
 * shows none.
 */

export type EmployerOrg = { name: string; aliases?: readonly string[]; logoUrl?: string | null };

/** The About page's employers and schools, read once for every mark in a list (`LinksProvider`). */
export const EmployerOrgsContext = createContext<readonly EmployerOrg[]>([]);

const slugify = (name: string): string =>
  name
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1-$2')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const PAYROLL_WORDS = /^(?:(?:ltd|limited|plc|llp|inc|group|gro|uk|gb|payroll|salary|wages|expenses)-)*$/;
const STOP_WORDS = new Set(['of', 'the', 'and', 'for', 'in', 'at', 'on', 'to']);

/** The experience/education organisation matching `employer`, or null. */
export function matchEmployerOrg<T extends { name: string; aliases?: readonly string[]; logoUrl?: string | null }>(
  employer: string | undefined,
  orgs: readonly T[],
): T | null {
  if (!employer) return null;
  const slug = slugify(employer);
  if (!slug) return null;
  const compact = slug.replace(/-/g, '');

  // Empty slugs are dropped: a blank or non-Latin name slugs to '', and ''
  // is a prefix of everything, so one such row would lend its logo to every
  // payslip. A row missing its name (site content is loosely typed) is
  // skipped rather than allowed to throw.
  const slugged = orgs
    .flatMap(org => [org.name, ...(org.aliases ?? [])].map((candidate, index) => ({
      org,
      slug: slugify(candidate ?? ''),
      canonical: index === 0,
    })))
    .filter(({ slug: orgSlug }) => orgSlug !== '');

  // Prefixes are compared on whole slug words, so "Arm" never finds "Armagh
  // Council", and the longest match wins when several orgs qualify.
  const uniqueOrg = (matches: typeof slugged) => {
    const logos = new Set(matches.map(({ org }) => org.logoUrl ?? null));
    return logos.size === 1 ? matches[0].org : null;
  };
  const longest = (matches: typeof slugged) => {
    const length = Math.max(...matches.map(match => match.slug.length));
    return uniqueOrg(matches.filter(match => match.slug.length === length));
  };

  const canonical = slugged.filter(match => match.canonical && match.slug === slug);
  if (canonical.length > 0) return uniqueOrg(canonical);
  const exact = slugged.filter(({ slug: orgSlug }) => orgSlug === slug);
  if (exact.length > 0) return uniqueOrg(exact);

  // A compound name written without spaces ("oceaninfinity") still matches
  // the spaced organisation ("Ocean Infinity").
  if (compact.length >= 4) {
    const compactMatch = slugged.filter(({ slug: orgSlug }) => orgSlug.replace(/-/g, '') === compact);
    if (compactMatch.length > 0) return uniqueOrg(compactMatch);
  }

  // A longer legal name still matches, so "Acme Robotics UK Ltd" finds
  // "Acme Robotics".
  const prefixOfEmployer = slugged.filter(({ slug: orgSlug }) => slug.startsWith(`${orgSlug}-`));
  if (prefixOfEmployer.length > 0) return longest(prefixOfEmployer);

  // The reverse only once the employer slug is long enough that a short one
  // is not matching half the organisations on the site.
  if (slug.length >= 4) {
    const prefixOfOrg = slugged.filter(({ slug: orgSlug }) => orgSlug.startsWith(`${slug}-`));
    if (prefixOfOrg.length > 0) return longest(prefixOfOrg);
  }

  // Initialisms of multi-word names ("UCL" -> "University College London").
  if (slug.length >= 3 && !slug.includes('-')) {
    const byInitials = slugged.filter(({ slug: orgSlug }) => {
      const words = orgSlug.split('-');
      if (words.length < 2) return false;
      const allInitials = words.map(w => w[0]).join('');
      const contentInitials = words.filter(w => !STOP_WORDS.has(w)).map(w => w[0]).join('');
      return allInitials === slug || contentInitials === slug;
    });
    if (byInitials.length > 0) return uniqueOrg(byInitials);
  }

  return null;
}

/**
 * The logo of the employer with the closest-matching name, or null. An
 * employer matched only through an alias is a payroll company, so its own
 * saved logo, when there is one, goes before the logo of the place worked at.
 */
export function employerLogo(
  employer: string | undefined,
  orgs: readonly { name: string; aliases?: readonly string[]; logoUrl?: string | null }[],
  savedLogo?: (name: string) => string | undefined,
): string | null {
  const org = matchEmployerOrg(employer, orgs);
  if (!employer || !org) return null;
  const onlyByAlias = !matchEmployerOrg(employer, [{ name: org.name }]);
  return (onlyByAlias && savedLogo?.(employer)) || (org.logoUrl ?? null);
}

/**
 * The logo of the employer or school a bank row starts with, or null. Stricter
 * than a payslip's match: a payslip always names an employer, but a bank row can
 * be any shop or person, so only a whole name at the front counts, and a
 * one-word name only on its own or before a company's or payroll's words:
 * `Apex Ltd` is Apex, `Apex Cleaners` is not.
 */
export function payerLogo(payer: string, orgs: readonly EmployerOrg[]): string | null {
  const slug = `${slugify(payer)}-`;
  const leads = (name?: string) => {
    const own = slugify(name ?? '');
    return own !== '' && slug.startsWith(`${own}-`) && (own.includes('-') || PAYROLL_WORDS.test(slug.slice(own.length + 1)));
  };
  return employerLogo(payer, orgs.filter(org => leads(org.name) || org.aliases?.some(leads)));
}

/**
 * The name to file a payslip under: a job's own name, or whichever of its
 * other names matched. Those are payroll and agency companies, so a payslip
 * from one keeps its name and is not filed under the place worked at.
 */
export function payslipEmployerName(
  employer: string | undefined,
  orgs: readonly { name: string; aliases?: readonly string[] }[],
): string | undefined {
  // Each name stands for itself here, so two different names that match equally well settle nothing.
  const names = orgs.flatMap(org => [org.name, ...(org.aliases ?? [])]).map(name => ({ name, logoUrl: name }));
  return matchEmployerOrg(employer, names)?.name ?? employer;
}
