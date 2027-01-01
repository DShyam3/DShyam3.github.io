import { useEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { reportImageError } from '@/lib/images/image-cache';

/** The record's own name. Takes the focus as its page opens. */
export function RecordHeading({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
  }, []);
  return (
    <h2
      ref={ref}
      data-record-heading
      tabIndex={-1}
      className="font-mono text-2xl font-bold outline-none [overflow-wrap:anywhere] sm:text-4xl"
    >
      {children}
    </h2>
  );
}

/** A picture on a record's page. One that no longer loads is left out, and the owner is told. */
export function PageImage({ src, alt, canEdit, className, lazy }: { src: string; alt: string; canEdit: boolean; className?: string; lazy?: boolean }) {
  const [failed, setFailed] = useState<string | null>(null);
  if (failed === src) {
    return canEdit ? <p className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">Image no longer loads.</p> : null;
  }
  return (
    <img
      src={src}
      alt={alt}
      loading={lazy ? 'lazy' : undefined}
      onError={() => {
        reportImageError(src);
        setFailed(src);
      }}
      className={cn('w-full rounded-xl', className)}
    />
  );
}

/** Plain text with blank lines between paragraphs. Nothing in it is read as markup. */
export function Paragraphs({ text }: { text: string }) {
  return (
    <div className="max-w-prose space-y-4 text-base leading-7 [overflow-wrap:anywhere]">
      {text.split(/\n{2,}/).map((para, i) => <p key={i} className="whitespace-pre-wrap">{para}</p>)}
    </div>
  );
}
