import { useRef, useState } from 'react';
import { useToast } from '@/hooks/use-toast';
import type { BureauKey } from '@/lib/finance/credit';
import { withCorrectedScore, withLoggedScores, type ScoreChange } from '@/lib/finance/credit-history';
import type { CreditScoreEntry } from '@/lib/finance/types';
import { useFinanceData } from '../../FinanceDataContext';
import { signedDocumentUrl, uploadFinanceDocument } from '../../finance-storage';

type Reports = Partial<Record<BureauKey, File>>;

/** Every write to the credit scores and the report files kept with them. */
export function useCreditScores() {
  const {
    creditScores, setCreditScores, profileId, currentLoadGenerations, saveDataToSupabase, deleteFinanceRows, fetchSupabaseData, removeUnusedDocument,
  } = useFinanceData();
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);
  // A report already stored by a save that then failed is not stored twice.
  const stored = useRef(new Map<File, { profileId: string; path: string }>());

  /** The reports first, so a score never points at a file that is not there. */
  const storeReports = async (reports: Reports): Promise<Partial<Record<BureauKey, string>> | null> => {
    const paths: Partial<Record<BureauKey, string>> = {};
    for (const [bureau, file] of Object.entries(reports) as [BureauKey, File][]) {
      if (!profileId) {
        toast({ title: 'No profile loaded', description: 'The report could not be stored.', variant: 'destructive' });
        return null;
      }
      const before = stored.current.get(file);
      try {
        paths[bureau] = before?.profileId === profileId ? before.path : (await uploadFinanceDocument(file, profileId)).path;
      } catch (error) {
        toast({ title: 'Could not store the report', description: error instanceof Error ? error.message : 'Choose a PDF, PNG or JPEG and try again.', variant: 'destructive' });
        return null;
      }
      stored.current.set(file, { profileId, path: paths[bureau]! });
    }
    return paths;
  };

  const save = async (reports: Reports, change: (paths: Partial<Record<BureauKey, string>>) => ScoreChange): Promise<boolean> => {
    if (saving) return false;
    const builtAt = currentLoadGenerations();
    setSaving(true);
    try {
      const paths = await storeReports(reports);
      if (!paths) return false;
      const { scores, replaced } = change(paths);
      const saved = await saveDataToSupabase('accounts', { creditScores: scores }, builtAt);
      if (!saved || currentLoadGenerations().finance_credit_scores !== builtAt.finance_credit_scores) await fetchSupabaseData({ skipStaticReference: true });
      else setCreditScores(current => (current === creditScores ? scores : current));
      if (!saved) {
        toast({ title: 'Could not confirm the scores', description: 'Check the refreshed scores and try again. No reports were removed.', variant: 'destructive' });
        return false;
      }
      stored.current.clear();
      for (const path of replaced) await removeUnusedDocument(path);
      return true;
    } finally {
      setSaving(false);
    }
  };

  const log = async (date: string, typed: Partial<Record<BureauKey, number>>, reports: Reports): Promise<boolean> => {
    const scores = Object.entries(typed) as [BureauKey, number][];
    const stamp = Date.now();
    const saved = await save(reports, paths => withLoggedScores(creditScores, date, scores.map(([bureau, score]) => ({ bureau, id: `cs_${stamp}_${bureau}`, score, storagePath: paths[bureau] }))));
    if (saved) toast({ title: scores.length === 1 ? 'Score saved' : `${scores.length} scores saved` });
    return saved;
  };

  const correct = async (bureau: BureauKey, entry: CreditScoreEntry, report?: File): Promise<boolean> => {
    const saved = await save(report ? { [bureau]: report } : {}, paths => withCorrectedScore(creditScores, bureau, { ...entry, storagePath: paths[bureau] ?? entry.storagePath }));
    if (saved) toast({ title: 'Score saved' });
    return saved;
  };

  const remove = async (bureau: BureauKey, entry: CreditScoreEntry) => {
    if (saving) {
      toast({ title: 'Not deleted', description: 'The last change to your scores is still being saved. Try again in a moment.', variant: 'destructive' });
      return;
    }
    setSaving(true);
    try {
      if (!(await deleteFinanceRows('finance_credit_scores', [entry.id]))) {
        await fetchSupabaseData({ skipStaticReference: true });
        return;
      }
      setCreditScores(current => ({ ...current, [bureau]: current[bureau].filter(e => e.id !== entry.id) }));
      if (entry.storagePath) await removeUnusedDocument(entry.storagePath);
      toast({ title: 'Score deleted' });
    } finally {
      setSaving(false);
    }
  };

  const openReport = async (path: string) => {
    const url = await signedDocumentUrl(path);
    if (url) window.open(url, '_blank', 'noopener,noreferrer');
    else toast({ title: 'Could not open the report', description: 'Please try again.', variant: 'destructive' });
  };

  return { saving, log, correct, remove, openReport };
}
