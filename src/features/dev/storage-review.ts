import { FINANCE_BUCKET } from '@/features/finance/finance-storage';
import { TRAVEL_PHOTO_BUCKET } from '@/features/travel/journal-media';
import { supabase } from '@/integrations/supabase/client';
import { selectAllPages } from '@/integrations/supabase/select-all-pages';

interface StoredFile {
  path: string;
  bytes: number;
  modified: string;
}

export function compareFiles(files: StoredFile[], references: (string | null)[], now = Date.now()) {
  const present = new Set(files.map(file => file.path));
  const referenced = new Set(references.filter((path): path is string => !!path));
  const unmatched = files.filter(file => !referenced.has(file.path));
  const review = unmatched.filter(file => Date.parse(file.modified) <= now - 7 * 86400000);
  return {
    review,
    recent: unmatched.length - review.length,
    missing: [...referenced].filter(path => !present.has(path)),
    bytes: review.reduce((total, file) => total + file.bytes, 0),
  };
}

async function listFiles(bucket: string, signal: AbortSignal) {
  const files: StoredFile[] = [];
  const folders = [''];
  for (const folder of folders) {
    for (let offset = 0; ; offset += 100) {
      signal.throwIfAborted();
      const { data, error } = await supabase.storage.from(bucket).list(folder, {
        offset, limit: 100, sortBy: { column: 'name', order: 'asc' },
      });
      if (error) throw error;
      for (const item of data) {
        const path = folder ? folder + '/' + item.name : item.name;
        if (!item.id) folders.push(path);
        else files.push({ path, bytes: Number(item.metadata?.size) || 0, modified: item.updated_at || item.created_at });
      }
      if (data.length < 100) break;
    }
  }
  return files;
}

export async function reviewStorage({ signal }: { signal: AbortSignal }) {
  const [documents, photos] = await Promise.all([listFiles(FINANCE_BUCKET, signal), listFiles(TRAVEL_PHOTO_BUCKET, signal)]);
  const financePaths = (table: 'finance_payslips' | 'finance_credit_scores') =>
    selectAllPages((from, to) => supabase.from(table).select('id,storage_path', { count: 'exact' })
      .not('storage_path', 'is', null).order('id').range(from, to).abortSignal(signal), row => String(row.id));
  const [slips, scores, memories] = await Promise.all([
    financePaths('finance_payslips'), financePaths('finance_credit_scores'),
    selectAllPages((from, to) => supabase.from('travel_memories').select('id,photo_path', { count: 'exact' })
      .not('photo_path', 'is', null).order('id').range(from, to).abortSignal(signal), row => row.id),
  ]);
  if (slips.error || scores.error || memories.error) throw new Error('Incomplete file references');
  return [
    { name: 'Finance', ...compareFiles(documents, [...slips.data, ...scores.data].map(r => r.storage_path)) },
    { name: 'Travel', ...compareFiles(photos, memories.data.map(r => r.photo_path)) },
  ];
}
