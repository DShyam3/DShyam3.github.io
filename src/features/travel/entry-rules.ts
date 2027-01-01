// GOV.UK destination directory, checked 23 December 2026. Never infer a territory’s rules from its parent.
const exceptions: Record<string, string> = {
  BS: 'the-bahamas', BL: 'st-martin-and-st-barthelemy', BQ: 'bonaire-sint-eustatius-saba',
  SH: 'st-helena-ascension-and-tristan-da-cunha', CI: 'cote-d-ivoire', CD: 'democratic-republic-of-the-congo',
  CK: 'cook-islands-tokelau-and-niue', NU: 'cook-islands-tokelau-and-niue', TK: 'cook-islands-tokelau-and-niue',
  CW: 'curacao', FM: 'federated-states-of-micronesia', GM: 'the-gambia', KN: 'st-kitts-and-nevis',
  LC: 'st-lucia', MO: 'macao', MF: 'st-martin-and-st-barthelemy', NR: 'naoero', PN: 'pitcairn-island',
  RE: 'reunion', GS: 'south-georgia-and-south-sandwich-islands', PM: 'st-pierre-and-miquelon',
  ST: 'sao-tome-and-principe', TR: 'turkey', US: 'usa', VC: 'st-vincent-and-the-grenadines',
};
const noPage = new Set('AX AS AQ TF BV CC CX FO GB GG GL GU HM IM JE MP NF PR SJ UM VA VI'.split(' '));

export function adviceSlug(code: string, name: string) {
  if (!/^[A-Z]{2}$/.test(code) || noPage.has(code)) return null;
  const slug = exceptions[code] ?? name.toLowerCase().replaceAll(' ', '-');
  return /^[a-z]+(?:-[a-z]+)*$/.test(slug) ? slug : null;
}

export function entryAdvice(data: unknown, slug: string) {
  const page = data as { base_path?: unknown; public_updated_at?: unknown; details?: { parts?: unknown; alert_status?: unknown } };
  const parts = page?.details?.parts;
  const entry = Array.isArray(parts) && parts.find(part => part?.slug === 'entry-requirements');
  if (page?.base_path !== '/foreign-travel-advice/' + slug || typeof entry?.body !== 'string' || !entry.body.trim()) {
    throw new Error('No entry guidance available.');
  }
  return {
    body: entry.body as string,
    warning: Array.isArray(page.details?.alert_status) && page.details.alert_status.length > 0,
    updated: typeof page.public_updated_at === 'string' ? page.public_updated_at.slice(0, 10) : null,
  };
}
