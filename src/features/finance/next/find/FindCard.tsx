import { useDeferredValue, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Download, MessageCircleQuestion } from '@/components/ui/icons';
import { Command, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { PillCardContent } from '@/components/ui/pill-card';
import { Sheet, SheetTitle } from '@/components/ui/sheet';
import { toISODate } from '@/lib/finance/dates';
import { cn } from '@/lib/utils';
import { INCOME_SUBTABS, pathForIncome } from '../income/paths';
import { pathForTab, SURFACES, TAB_LABELS } from '../../surfaces';
import { useThings } from '../links/context';
import { MARK_SHAPE } from '../../components/MerchantAvatar';
import { ThingFace } from '../links/pieces';
import { splitKey, type ThingKind } from '../links/things';
import { dayLabel } from '../today/today-model';
import { useAsk } from './useAsk';

const QUESTIONS = ['Safe to spend', 'Active subscriptions', 'Top merchants this year', 'ISA & Pension'];

const PAGES = [
  ...SURFACES.flatMap(surface => surface.tabs.map(tab => ({ label: TAB_LABELS[tab], in: surface.label, to: pathForTab(tab) }))),
  ...INCOME_SUBTABS.filter(sub => sub.key).map(sub => ({ label: sub.label, in: 'Income', to: pathForIncome(sub.key) })),
];

const KIND: Record<ThingKind, string> = {
  payment: 'Payment', shop: 'Shop', category: 'Category', account: 'Account', bill: 'Bill', bills: 'Every bill', goal: 'Goal', debt: 'Debt', payslip: 'Payslip', month: 'Month', day: 'Day', safe: 'Until payday',
};

const EXPORT_WORDS = /^(exp|down|save|csv|spread|excel|sheet)/i;

const ROW = 'flex min-h-14 cursor-pointer items-center justify-start gap-3 rounded-xl border-0 bg-transparent px-3 py-2 text-left text-sm data-[selected=true]:bg-muted';

/** One box for both: type a name and it opens, or type a question and it is worked out here. */
export function FindCard({ open, words, onOpenChange, onExport }: { open: boolean; /** Typed already, in the site's search. */ words: string; onOpenChange: (open: boolean) => void; onExport: () => void }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <PillCardContent
        aria-describedby={undefined}
        // Pressed to type in, so the keyboard comes with it.
        onOpenAutoFocus={e => { e.preventDefault(); (e.target as HTMLElement).querySelector('input')?.focus({ preventScroll: true }); }}
        className="sm:max-w-lg"
        bodyClassName="gap-0 p-0 sm:p-0 [&>:first-child:not(form)]:pr-0"
      >
        <SheetTitle className="sr-only">Find or ask</SheetTitle>
        <FindBody key={words} words={words} onLeave={() => onOpenChange(false)} onExport={onExport} />
      </PillCardContent>
    </Sheet>
  );
}

function FindBody({ words, onLeave, onExport }: { words: string; onLeave: () => void; onExport: () => void }) {
  const { links, openThing } = useThings();
  const navigate = useNavigate();
  const ask = useAsk();
  const [text, setText] = useState(words);
  const [asked, setAsked] = useState('');
  const query = useDeferredValue(text).trim();
  const found = useMemo(() => links().find(query, 7), [links, query]);
  const pages = query.length > 1 ? PAGES.filter(page => page.label.toLowerCase().includes(query.toLowerCase())).slice(0, 3) : [];
  // On a phone this is the way to it: the header there has no room for its button.
  const exports = !query || EXPORT_WORDS.test(query);
  const nothing = query.length > 1 && found.length + pages.length === 0 && !exports;
  // Nothing by that name, so it reads as a question without a press.
  const question = asked || (nothing ? query : '');
  const answer = useMemo(() => (question ? ask(question) : null), [ask, question]);
  const type = (next: string) => { setText(next); setAsked(''); };
  // Held here, not in cmdk: results land after the letter that asked for them, and it would leave none of them chosen.
  const [at, setAt] = useState('');
  const rows = asked ? [] : [
    ...(query ? [...found, ...pages.map(page => page.to)] : QUESTIONS.map(q => `ask:${q}`)), ...(exports ? ['export'] : []), ...(query && !answer ? ['ask'] : []),
  ];

  return (
    <Command shouldFilter={false} loop value={rows.includes(at) ? at : rows[0] ?? ''} onValueChange={setAt} label="Find or ask" className="rounded-none bg-transparent [&_[cmdk-input-wrapper]]:min-h-14 [&_[cmdk-input-wrapper]]:pr-14">
      <CommandInput value={text} onValueChange={type} placeholder="A shop, a bill, an amount, a question" className="text-base" maxLength={120} />
      <CommandList className="max-h-[min(32rem,70dvh)] space-y-0 p-2">
        {/* The box is always there, or the first answer in it would not be spoken. */}
        <div aria-live="polite">{answer && (
          <section aria-label="Answer" className="m-2 flex flex-col gap-2 rounded-xl bg-well p-4">
            <p className="font-medium">{answer.headline}</p>
            <p className="text-sm text-muted-foreground">{answer.detail}</p>
            {answer.rows?.map(row => (
              <p key={row.label} className="flex justify-between gap-3 text-sm"><span className="min-w-0 truncate text-muted-foreground">{row.label}</span><span className="shrink-0 tabular-nums">{row.value}</span></p>
            ))}
          </section>
        )}</div>
        {!query && !answer && <p className="px-3 pb-1 pt-2 text-xs text-muted-foreground">Try</p>}
        {!query && QUESTIONS.map(q => (
          <CommandItem key={q} value={`ask:${q}`} onSelect={() => { setText(q); setAsked(q); }} className={cn(ROW, 'min-h-11')}>
            <MessageCircleQuestion className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />{q}
          </CommandItem>
        ))}
        {!asked && found.map(key => {
          const brief = links().brief(key);
          const { kind, id } = splitKey(key)!;
          const paidOn = kind === 'payment' ? links().payment(id)?.date : undefined;
          return brief && (
            <CommandItem key={key} value={key} onSelect={() => { onLeave(); openThing(key); }} className={ROW}>
              <ThingFace thing={key} />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-medium">{brief.name}</span>
                <span className="truncate text-xs text-muted-foreground">{KIND[kind]}{paidOn && ` · ${dayLabel(paidOn, toISODate(new Date()))}`}</span>
              </span>
              <span className="shrink-0 tabular-nums">{brief.figure}</span>
            </CommandItem>
          );
        })}
        {!asked && pages.map(page => (
          <CommandItem key={page.to} value={page.to} onSelect={() => { onLeave(); navigate(page.to); }} className={ROW}>
            <span aria-hidden="true" className={cn('grid size-9 shrink-0 place-items-center bg-muted text-muted-foreground', MARK_SHAPE)}><ArrowRight className="size-4" /></span>
            <span className="flex min-w-0 flex-col"><span className="font-medium">{page.label}</span><span className="text-xs text-muted-foreground">Page in {page.in}</span></span>
          </CommandItem>
        ))}
        {exports && !asked && (
          <CommandItem value="export" onSelect={() => { onLeave(); onExport(); }} className={cn(ROW, 'min-h-11')}>
            <Download className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />Export to a spreadsheet
          </CommandItem>
        )}
        {query && !answer && (
          <CommandItem value="ask" onSelect={() => setAsked(query)} className={cn(ROW, 'min-h-11 text-muted-foreground')}>
            <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center"><MessageCircleQuestion className="size-4" /></span>
            <span className="min-w-0 truncate">Ask “{query}”</span>
          </CommandItem>
        )}
      </CommandList>
    </Command>
  );
}
