import { useEffect, useState } from 'react';
import { Image as ImageIcon, X } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';

export interface ChosenFile {
  key: number;
  file: File;
  /** Why it was not added, or cannot be. */
  error?: string;
}

function Thumbnail({ file }: { file: File }) {
  const [url, setUrl] = useState<string>();
  // Most browsers cannot draw a HEIC: an icon stands in.
  const [unseen, setUnseen] = useState(false);
  useEffect(() => {
    const made = URL.createObjectURL(file);
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [file]);

  return (
    <div className="flex aspect-square items-center justify-center overflow-hidden rounded-md bg-muted">
      {url && !unseen
        ? <img src={url} alt="" decoding="async" loading="lazy" className="h-full w-full object-cover" onError={() => setUnseen(true)} />
        : <ImageIcon className="h-6 w-6 text-muted-foreground" aria-hidden="true" />}
    </div>
  );
}

/** The files waiting to be added, each with a way out. */
export function SeveralFiles({ id, label, files, noun, onRemove }: {
  id: string;
  label: string;
  files: ChosenFile[];
  noun: { singular: string; plural: string };
  onRemove: (index: number) => void;
}) {
  const count = `${files.length} ${(files.length === 1 ? noun.singular : noun.plural).toLowerCase()}`;
  return (
    <div id={id} role="group" aria-label={label} className="space-y-2">
      <p className="text-sm text-muted-foreground">{count}</p>
      <ul aria-label={count} className="grid grid-cols-3 gap-2">
        {files.map(({ key, file, error }, index) => (
          <li key={key} className="relative min-w-0 space-y-1">
            <Thumbnail file={file} />
            <Button
              type="button"
              id={`${id}-remove-${key}`}
              variant="secondary"
              size="icon"
              aria-label={`Remove ${file.name}`}
              aria-describedby={error ? `${id}-why-${key}` : undefined}
              className="absolute right-0 top-0 !mt-0"
              onClick={() => onRemove(index)}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </Button>
            <p className="truncate text-xs text-muted-foreground" title={file.name}>{file.name}</p>
            {error && <p id={`${id}-why-${key}`} className="text-xs text-destructive [overflow-wrap:anywhere]">{error}</p>}
          </li>
        ))}
      </ul>
    </div>
  );
}
