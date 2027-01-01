import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { formatDayMonth } from '@/lib/format-date';
import { adviceSlug, entryAdvice } from './entry-rules';

const directory = 'https://www.gov.uk/foreign-travel-advice';
const link = 'inline-flex min-h-11 items-center rounded underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring';

// Only text crosses into React. Strip resource references before parsing detached markup.
function sections(html: string) {
  const text = html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<([^>]*)>/g, (_, tag: string) => {
      const match = /^(\/?)(h[2-5]|p|li|br|tr|td|th)\b/i.exec(tag);
      return match ? '<' + match[1] + match[2] + '>' : '';
    });
  const doc = new DOMParser().parseFromString(text, 'text/html');
  const result = [{ heading: 'Who this guidance covers', lines: [] as string[] }];
  for (const element of doc.body.children) {
    const line = element.textContent?.trim();
    if (!line) continue;
    if (element.tagName === 'H2') result.push({ heading: line, lines: [] });
    else result[result.length - 1].lines.push(line);
  }
  return result.filter(section => section.lines.length);
}

function Requirements({ slug }: { slug: string }) {
  const query = useQuery({
    queryKey: ['travel-entry', slug],
    retry: false, staleTime: 0, gcTime: 0,
    queryFn: async ({ signal }) => {
      const response = await fetch('https://www.gov.uk/api/content/foreign-travel-advice/' + slug, {
        credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', redirect: 'error',
        signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
      });
      if (!response.ok) throw new Error('Guidance unavailable.');
      const advice = entryAdvice(await response.json(), slug);
      const groups = sections(advice.body);
      if (!groups.length) throw new Error('No guidance available.');
      return { groups, updated: advice.updated, warning: advice.warning };
    },
  });
  const url = directory + '/' + slug;
  return <>
    <div className="flex flex-wrap gap-x-5 text-sm">
      <a className={link} target="_blank" rel="noreferrer" href={url + '/entry-requirements'}>Full entry rules on GOV.UK</a>
      <a className={link} target="_blank" rel="noreferrer" href={url}>Travel warnings</a>
    </div>
    {query.isPending ? <p role="status">Checking GOV.UK…</p> : query.isError ?
      <div role="alert">Couldn’t load the latest advice. Check GOV.UK directly. <Button variant="outline" onClick={() => void query.refetch()}>Retry</Button></div> :
      <div className="divide-y divide-border text-sm leading-relaxed">
        {query.data.warning && <p role="alert" className="pb-3 font-bold">The Foreign Office flags travel risks for this destination. Check the warnings before planning.</p>}
        <p className="py-2 text-xs text-muted-foreground">Foreign, Commonwealth &amp; Development Office{query.data.updated && ' · Advice updated ' + formatDayMonth(query.data.updated, { withYear: true })}</p>
        {query.data.groups.map(({ heading, lines }, index) => <details key={index} open={/visa|length of stay|duration of stay/i.test(heading)}>
          <summary className="min-h-11 cursor-pointer rounded py-3 font-bold focus-visible:ring-2 focus-visible:ring-ring">{heading}</summary>
          {lines.map((line, i) => <p className="mb-3" key={i}>{line}</p>)}
        </details>)}
        <p className="pt-2 text-xs text-muted-foreground">Contains public sector information licensed under the <a className={link} target="_blank" rel="noreferrer" href="https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/">Open Government Licence v3.0</a>.</p>
      </div>}
  </>;
}

export function EntryGuide({ countries, initial, close }: {
  countries: { code: string; name: string }[]; initial: string; close: () => void;
}) {
  const [code, setCode] = useState(initial);
  const country = countries.find(item => item.code === code);
  const slug = country && adviceSlug(code, country.name);
  return <Dialog open onOpenChange={open => { if (!open) close(); }}>
    <DialogContent className="max-w-2xl [overflow-wrap:anywhere]">
      <DialogTitle>Entry requirements</DialogTitle>
      <DialogDescription>For travel from the UK on a full British citizen passport. Choosing a destination checks GOV.UK. Confirm your purpose, dates and permitted stay with the destination authority before booking.</DialogDescription>
      <label className="text-sm font-bold">Destination
        <select className="mt-1 h-11 w-full min-w-0 rounded-md border border-input bg-background px-3 text-base font-normal focus-visible:ring-2 focus-visible:ring-ring" value={code} onChange={e => setCode(e.target.value)}>
          <option value="">Choose a country or territory…</option>
          {countries.map(item => <option key={item.code} value={item.code}>{item.name}</option>)}
        </select>
      </label>
      {!code && <Button variant="outline" disabled={!countries.length} onClick={() => setCode('IN')}>India with an OCI card</Button>}
      {code === 'IN' && <section className="border-l-2 border-brass pl-4 text-sm leading-relaxed">
        <h3 className="font-bold">India · Valid OCI card and British passport</h3>
        <p>Multiple visits with no fixed stay limit. No separate visitor visa is needed. Some activities require special permission. Check arrival formalities below.</p>
        <a className={link} target="_blank" rel="noreferrer" href="https://www.mea.gov.in/Images/CPV/RS-1952-02-08-24-en.pdf">India’s Ministry of External Affairs (PDF)</a>
      </section>}
      {code === 'GB' ? <p>British citizens have the <a className={link} target="_blank" rel="noreferrer" href="https://www.gov.uk/right-of-abode">right of abode in the UK</a>.</p>
        : slug ? <Requirements key={slug} slug={slug} /> : <div className="text-sm">
          {code && <p>No separate guidance matched. Check with the destination’s authorities before travelling.</p>}
          <a className={link} target="_blank" rel="noreferrer" href={directory}>All GOV.UK travel advice</a>
        </div>}
    </DialogContent>
  </Dialog>;
}
