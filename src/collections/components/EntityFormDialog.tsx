import { useState, useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { Image as ImageIcon, Loader2, Pencil, Plus, Search, Upload, X } from 'lucide-react';
import { toast } from 'sonner';
import { beginSave } from '@/lib/load-metrics';
import { Button } from '@/components/ui/button';
import { ActionButton } from '@/components/shared/ActionButton';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { safeHref, safeImageSrc } from '@/lib/safe-url';
import { ALL } from '../facets';
import { mergeFill } from '../form-fill';
import { BackgroundChoice } from './BackgroundChoice';
import type {
  CollectionConfig,
  CollectionRow,
  FieldDef,
  FormValues,
} from '../types';

/** Where a `fillFrom` read stands; each but idle names the config's line for it. */
type FillStatus = 'idle' | 'pending' | 'failed' | 'filled' | 'nothing';

/** Click-to-select file input with a preview. Photos upload rather than paste a URL. */
function FileField<T extends CollectionRow>({
  id,
  field,
  preview,
  fileName,
  onPick,
}: {
  id: string;
  field: FieldDef<T>;
  preview?: string;
  fileName?: string;
  onPick: (file: File) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <>
      <button
        type="button"
        id={id}
        aria-label={`Choose ${field.label}`}
        className="w-full border-2 border-dashed border-muted-foreground/25 rounded-lg p-6 text-center cursor-pointer hover:border-muted-foreground/50 transition-colors"
        onClick={() => inputRef.current?.click()}
      >
        {preview ? (
          <div className="space-y-2">
            <img src={preview} alt="Preview" className="max-h-48 mx-auto rounded-md object-cover" />
            {fileName && <p className="text-xs text-muted-foreground">{fileName}</p>}
            <p className="text-xs text-muted-foreground">Click to change</p>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="mx-auto w-12 h-12 rounded-full bg-muted flex items-center justify-center">
              <ImageIcon className="h-6 w-6 text-muted-foreground" />
            </div>
            <p className="text-sm text-muted-foreground">Click to select a file</p>
            {field.placeholder && (
              <p className="text-xs text-muted-foreground">{field.placeholder}</p>
            )}
          </div>
        )}
      </button>
      <input
        ref={inputRef}
        type="file"
        accept={field.accept}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onPick(file);
        }}
      />
    </>
  );
}

/** Upload / clear control sat beside an image URL field. */
function ImageUploadButton({
  onPick,
  hasFile,
  onClear,
}: {
  onPick: (file: File) => void;
  hasFile: boolean;
  onClear: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="shrink-0"
        aria-label={hasFile ? 'Remove upload' : 'Upload an image'}
        onClick={() => (hasFile ? onClear() : inputRef.current?.click())}
      >
        {hasFile ? <X className="h-4 w-4" /> : <Upload className="h-4 w-4" />}
      </Button>
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif,image/heic"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onPick(file);
        }}
      />
    </>
  );
}

interface EntityFormDialogProps<T extends CollectionRow, R> {
  mode: 'add' | 'edit';
  config: CollectionConfig<T, R>;
  /** Required in edit mode; the row being edited. */
  item?: T;
  onSubmit: (values: FormValues) => void | Promise<unknown>;
  /**
   * What opens the form. Defaults to the pencil that sits over a card; the
   * detail dialog passes a labelled button instead, since it has the room and
   * nothing there is hovering over an image.
   */
  trigger?: ReactNode;
}

/**
 * The optional lookup step at the top of the add dialog: type, pick a result,
 * and the form fills itself in. Books searches Google Books; the watchlist
 * will search TMDB through the same interface.
 *
 * Split out so the hook it calls (config.externalSearch.useSearch) is only
 * mounted when a collection actually declares one -- calling it conditionally
 * inside EntityFormDialog would break the rules of hooks.
 */
function ExternalSearchField<R>({
  search: spec,
  onPick,
}: {
  search: NonNullable<CollectionConfig<CollectionRow, R>['externalSearch']>;
  onPick: (values: FormValues) => void;
}) {
  const [term, setTerm] = useState('');
  const [showResults, setShowResults] = useState(false);
  const { results, loading, search } = spec.useSearch();
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onClickOutside = (event: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(event.target as Node)) {
        setShowResults(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  const handleChange = (value: string) => {
    setTerm(value);
    if (value.trim().length >= 2) {
      setShowResults(true);
      search(value);
    } else {
      setShowResults(false);
    }
  };

  return (
    <div className="space-y-2 relative" ref={boxRef}>
      <Label htmlFor="external-search">Search</Label>
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input
          id="external-search"
          value={term}
          onChange={(e) => handleChange(e.target.value)}
          placeholder={spec.placeholder}
          className="pl-9 pr-9"
        />
        {loading && (
          <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 animate-spin text-muted-foreground" />
        )}
      </div>

      {showResults && results.length > 0 && (
        <div className="relative w-full mt-1 max-h-72 overflow-y-auto rounded-md border bg-popover shadow-md">
          {results.map((result) => (
            <button
              key={spec.resultKey(result as R)}
              type="button"
              className="w-full text-left px-3 py-2 hover:bg-accent transition-colors"
              onClick={() => {
                onPick(spec.toValues(result as R));
                setShowResults(false);
                setTerm('');
                const message = spec.pickedMessage?.(result as R);
                if (message) toast.info(message);
              }}
            >
              {spec.renderResult(result as R)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function initialValues<T extends CollectionRow>(
  fields: FieldDef<T>[],
  item?: T,
): FormValues {
  return Object.fromEntries(
    fields.map((f) => [
      f.name,
      item ? String(item[f.name] ?? '') : (f.defaultValue ?? ''),
    ]),
  );
}

/**
 * One dialog for both adding and editing. Previously every collection shipped
 * an AddXDialog and an EditXDialog that were near-copies of each other, and
 * both hardcoded the category list -- which for links meant the same five
 * options were written out four separate times (add, edit, the hook, and the
 * card's label lookup). Here they come from the config's facet.
 */
export function EntityFormDialog<T extends CollectionRow, R>({
  mode,
  config,
  item,
  onSubmit,
  trigger,
}: EntityFormDialogProps<T, R>) {
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState<FormValues>(() =>
    initialValues(config.fields, item),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [imageFailed, setImageFailed] = useState<Record<string, boolean>>({});
  // `file` fields hold a File plus a data-URL preview; `values` only ever holds
  // strings, and the uploaded public URL lands there on submit.
  const [files, setFiles] = useState<Record<string, File>>({});
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const uploadedFiles = useRef(new WeakMap<File, string>());
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  // `fillFrom`: what it last ran for, and what it put in, so a later answer
  // replaces its own values but never the owner's. `latestValues` is what the
  // form held at its last render, for an answer that arrives later.
  const [fillStatus, setFillStatus] = useState<FillStatus>('idle');
  const fillSource = useRef<string | null>(null);
  // Each read is numbered; only the newest one's answer is used.
  const fillRun = useRef(0);
  const filledEarlier = useRef<Partial<FormValues>>({});
  const latestValues = useRef(values);
  useLayoutEffect(() => {
    latestValues.current = values;
  }, [values]);

  const wasOpen = useRef(false);
  // Re-seed on open so an edit dialog never shows a stale row, and an add
  // dialog starts clean after a previous submit.
  useEffect(() => {
    const opening = open && !wasOpen.current;
    wasOpen.current = open;
    if (opening) {
      const initial = initialValues(config.fields, item);
      setValues(initial);
      // An edit dialog has its row's value already; only a new one is read.
      fillSource.current = config.fillFrom ? initial[config.fillFrom.field]?.trim() || null : null;
      fillRun.current += 1;
      filledEarlier.current = {};
      setFillStatus('idle');
      setSaveError('');
      setErrors({});
      setImageFailed({});
      setFiles({});
      setPreviews({});
    }
  }, [open, item, config.fields, config.fillFrom]);

  const setValue = (name: string, value: string) => {
    setValues((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) setErrors((prev) => ({ ...prev, [name]: '' }));
    // Editing the field drops any answer still on its way: it is for a value
    // the field no longer holds, and the same value pasted again reads afresh.
    if (name === config.fillFrom?.field && value.trim() !== fillSource.current) {
      fillSource.current = null;
      fillRun.current += 1;
      if (fillStatus !== 'idle') setFillStatus('idle');
    }
  };

  const runFill = (raw: string) => {
    const fillFrom = config.fillFrom;
    const source = raw.trim();
    if (!fillFrom || !source || source === fillSource.current) return;
    fillSource.current = source;
    const run = ++fillRun.current;
    setFillStatus('pending');
    // What came back replaces what the last fill put in; a failure clears it.
    const settle = (filled: Partial<FormValues> | null, failed: boolean) => {
      // The field changed since, a newer read started, or the dialog reopened.
      if (fillRun.current !== run) return;
      const base = latestValues.current;
      const earlier = filledEarlier.current;
      const answer = filled ?? {};
      const { values: next, owned } = mergeFill(base, answer, earlier, fillFrom.field, source);
      filledEarlier.current = owned;
      const written = Object.keys(next).filter((name) => next[name] && next[name] !== base[name]);
      setFillStatus(
        failed ? 'failed' : written.length ? 'filled' : filled && !Object.keys(filled).length ? 'nothing' : 'idle',
      );
      if (next === base) return;
      setValues((prev) => (prev === base ? next : mergeFill(prev, answer, earlier, fillFrom.field, source).values));
      // A required field the fill just answered is no longer missing.
      if (written.some((name) => errors[name])) {
        setErrors((prev) => ({ ...prev, ...Object.fromEntries(written.map((name) => [name, ''])) }));
      }
    };
    fillFrom.fill(source).then(
      (filled) => settle(filled, false),
      () => settle(null, true),
    );
  };

  const handleBlur = (field: FieldDef<T>) => {
    const merged = config.onFieldBlur?.(field.name, values);
    if (merged) setValues((prev) => ({ ...prev, ...merged }));
    if (field.name === config.fillFrom?.field) runFill(values[field.name] ?? '');
  };

  const pickFile = (field: FieldDef<T>, file: File) => {
    if (field.accept && !field.accept.split(',').includes(file.type)) {
      setErrors((prev) => ({ ...prev, [field.name]: 'Unsupported file type' }));
      return;
    }
    if (field.maxBytes && file.size > field.maxBytes) {
      const mb = Math.round(field.maxBytes / 1024 / 1024);
      setErrors((prev) => ({ ...prev, [field.name]: `Maximum file size is ${mb}MB` }));
      return;
    }
    setErrors((prev) => ({ ...prev, [field.name]: '' }));
    setFiles((prev) => ({ ...prev, [field.name]: file }));
    const reader = new FileReader();
    reader.onloadend = () =>
      setPreviews((prev) => ({ ...prev, [field.name]: reader.result as string }));
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || uploading) return;
    const confirmed = config.path === '/inventory' ? beginSave('Inventory') : undefined;
    setSaveError('');

    // A file field counts as filled if a file is staged or a URL already exists.
    const missing = config.fields.filter((f) =>
      f.required && f.type === 'file'
        ? !files[f.name] && !values[f.name]?.trim()
        : f.required && !values[f.name]?.trim(),
    );
    if (missing.length) {
      setErrors(Object.fromEntries(missing.map((f) => [f.name, `Enter ${f.label.toLowerCase()}`])));
      document.getElementById(`${mode}-${config.table}-${missing[0].name}`)?.focus();
      toast.error('Please fill in all required fields');
      return;
    }

    // A link is saved only if it can render as one: http(s) or mailto. A
    // `javascript:` URL would otherwise pass the browser's own type="url" check.
    const badLinks = config.fields.filter((f) => f.type === 'url' && values[f.name]?.trim() && !safeHref(values[f.name]));
    if (badLinks.length) {
      setErrors(Object.fromEntries(badLinks.map((f) => [f.name, 'Enter a link starting with https:// or mailto:'])));
      document.getElementById(`${mode}-${config.table}-${badLinks[0].name}`)?.focus();
      return;
    }

    const badImages = config.fields.filter(
      (f) => f.type === 'image' && !files[f.name] && values[f.name]?.trim() && !safeImageSrc(values[f.name]),
    );
    if (badImages.length) {
      setErrors(Object.fromEntries(badImages.map((f) => [f.name, 'Enter an image URL starting with https://, /, or data:image/'])));
      document.getElementById(`${mode}-${config.table}-${badImages[0].name}`)?.focus();
      return;
    }

    const invalid = config.validate?.(values, item);
    if (invalid) {
      setErrors(invalid);
      return;
    }

    // Upload any staged files first; the public URL becomes the column value.
    const uploaded: FormValues = {};
    const staged = Object.entries(files);
    if (staged.length) {
      if (!config.uploadFile) {
        toast.error('This collection has a file field but no uploader');
        return;
      }
      setUploading(true);
      try {
        for (const [name, file] of staged) {
          uploaded[name] = uploadedFiles.current.get(file) ?? await config.uploadFile(file);
          uploadedFiles.current.set(file, uploaded[name]);
        }
      } catch (error) {
        console.error('Upload error:', error);
        toast.error('Failed to upload', { description: (error as Error).message });
        return;
      } finally {
        setUploading(false);
      }
    }

    // An empty optional field never stores ''. On add it is left out, so the
    // column takes its default. On edit it is sent as null: left out, the
    // update would keep the old value and a field could never be cleared.
    const empty = mode === 'edit' ? null : undefined;
    setSaving(true);
    try {
      await onSubmit({
        ...(Object.fromEntries(
          config.fields.map((f) => [f.name, values[f.name]?.trim() || empty]),
        ) as FormValues),
        ...uploaded,
      });

      confirmed?.();
      setOpen(false);
    } catch {
      setSaveError('Could not save your changes. Your entries are still here; please try again.');
    } finally {
      setSaving(false);
    }
  };

  const optionsFor = (field: FieldDef<T>) =>
    field.options ??
    config.facets
      .find((f) => f.field === field.name)
      ?.options.filter((o) => o.key !== ALL) ??
    [];

  const renderField = (field: FieldDef<T>) => {
    const id = `${mode}-${config.table}-${field.name}`;
    const error = errors[field.name];
    const value = values[field.name] ?? '';
    const describedBy = [
      error && `${id}-error`,
      field.name === config.fillFrom?.field && fillStatus === 'idle' && `${id}-fill`,
    ].filter(Boolean).join(' ');
    const fieldA11y = { 'aria-invalid': Boolean(error), 'aria-describedby': describedBy || undefined, 'aria-required': Boolean(field.required) };

    return (
      <div key={field.name} className="space-y-2">
        <Label htmlFor={id} className={error ? 'text-destructive' : undefined}>
          {field.label}
          {field.required && ' *'}
        </Label>

        {field.type === 'textarea' ? (
          <Textarea
            id={id}
            {...fieldA11y}
            value={value}
            onChange={(e) => setValue(field.name, e.target.value)}
            placeholder={field.placeholder}
            rows={field.rows ?? 3}
          />
        ) : field.type === 'select' ? (
          <Select value={value} onValueChange={(v) => setValue(field.name, v)}>
            <SelectTrigger id={id} {...fieldA11y}>
              <SelectValue placeholder={field.placeholder} />
            </SelectTrigger>
            <SelectContent>
              {optionsFor(field).map((opt) => (
                <SelectItem key={opt.key} value={opt.key}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : field.type === 'file' ? (
          <FileField
            id={id}
            field={field}
            preview={previews[field.name] ?? values[field.name]}
            fileName={files[field.name]?.name}
            onPick={(file) => pickFile(field, file)}
          />
        ) : field.type === 'image' ? (
          <div className="flex items-center gap-2">
            <Input
              id={id}
              {...fieldA11y}
              type="url"
              value={files[field.name] ? files[field.name].name : value}
              readOnly={Boolean(files[field.name])}
              onChange={(e) => {
                setValue(field.name, e.target.value);
                setImageFailed((p) => ({ ...p, [field.name]: false }));
              }}
              placeholder={field.placeholder}
            />
            {/* Paste a URL, or upload -- URLs go stale, and some
                images were never online to begin with. */}
            <ImageUploadButton
              onPick={(file) => pickFile(field, file)}
              hasFile={Boolean(files[field.name])}
              onClear={() => {
                setFiles((prev) => {
                  const next = { ...prev };
                  delete next[field.name];
                  return next;
                });
                setPreviews((prev) => {
                  const next = { ...prev };
                  delete next[field.name];
                  return next;
                });
              }}
            />
            {(previews[field.name] || (value && !imageFailed[field.name])) && (
              <img
                src={previews[field.name] || value}
                alt="Preview"
                className={cn(
                  'h-8 w-8 shrink-0 rounded object-contain',
                  config.card.imageFit === 'logo' ? 'bg-white p-px' : 'bg-secondary/30',
                )}
                onError={() =>
                  setImageFailed((p) => ({ ...p, [field.name]: true }))
                }
              />
            )}
          </div>
        ) : (
          <Input
            id={id}
            {...fieldA11y}
            type={field.type === 'url' ? 'url' : 'text'}
            value={value}
            onChange={(e) => setValue(field.name, e.target.value)}
            onBlur={() => handleBlur(field)}
            onPaste={
              field.name === config.fillFrom?.field
                ? (e) => {
                    // The pasted text is in the input once the paste is done.
                    const input = e.currentTarget;
                    window.setTimeout(() => runFill(input.value));
                  }
                : undefined
            }
            placeholder={field.placeholder}
            className={cn(
              error && 'border-destructive focus-visible:ring-destructive',
            )}
          />
        )}

        {error && <p id={`${id}-error`} role="alert" className="text-xs text-destructive">{error}</p>}
        {config.fillFrom && field.name === config.fillFrom.field && (
          // Hint and status share one grid cell, so the line is as tall as
          // the taller of them and the fields below do not jump while a fill
          // runs. Only the status is live; the hint is read with the field.
          <p className="grid text-xs text-muted-foreground">
            <span
              id={`${id}-fill`}
              className={cn('col-start-1 row-start-1', fillStatus !== 'idle' && 'invisible')}
            >
              {config.fillFrom.hint}
            </span>
            <span role="status" className="col-start-1 row-start-1 flex items-start gap-2">
              {fillStatus === 'pending' && (
                <span className="flex h-4 shrink-0 items-center"><Loader2 aria-hidden="true" className="h-3 w-3 animate-spin motion-reduce:animate-none" /></span>
              )}
              {fillStatus === 'idle' ? '' : config.fillFrom[fillStatus]}
            </span>
          </p>
        )}
        {field.type === 'image' && imageFailed[field.name] && (
          <p className="text-xs text-destructive">
            Couldn't load an image from that URL
          </p>
        )}
        {mode === 'edit' && item && config.card.cleanImage?.field === field.name && config.card.image?.(item) &&
          value === String((item as Record<string, unknown>)[field.name] ?? '') && (
          <BackgroundChoice source={config.card.image(item) as string} />
        )}
      </div>
    );
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!saving && !uploading) setOpen(next); }}>
      <DialogTrigger asChild>
        {trigger ?? (mode === 'add' ? (
          <ActionButton icon={Plus} label={`Add ${config.noun.singular}`} />
        ) : (
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Edit ${item ? config.card.title(item) : config.noun.singular}`}
            className="card-actions transition-opacity bg-background/80 hover:bg-primary hover:text-primary-foreground w-7 h-7"
          >
            <Pencil className="w-3.5 h-3.5" />
          </Button>
        ))}
      </DialogTrigger>

      {/*
        The shared dialog body scrolls the entire form, including search results
        and actions, so short viewports never trap a nested scrolling region.
      */}
      <DialogContent className={cn('p-0 sm:p-0', config.formLayout === 'wide' ? 'sm:max-w-3xl' : 'sm:max-w-md')}>
        <DialogHeader className="px-4 pt-4 sm:px-6 sm:pt-6 shrink-0">
          <DialogTitle className="font-serif text-xl">
            {mode === 'add' ? `Add New ${config.noun.singular}` : `Edit ${config.noun.singular}`}
          </DialogTitle>
          <DialogDescription>Fields marked * are required.</DialogDescription>
        </DialogHeader>

        <form
          id={`${mode}-${config.table}-form`}
          onSubmit={handleSubmit}
          className="min-w-0 space-y-4 px-4 pb-1 sm:px-6"
        >
          <fieldset disabled={saving || uploading} className="min-w-0 space-y-4">
          {saveError && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{saveError}</p>}
          {mode === 'add' && config.externalSearch && (
            <ExternalSearchField
              search={config.externalSearch}
              onPick={(picked) => setValues((prev) => ({ ...prev, ...picked }))}
            />
          )}

          <div className={config.formLayout === 'wide' ? 'grid grid-cols-1 gap-4 sm:grid-cols-2' : 'space-y-4'}>
            {config.fields.filter((field) => !field.advanced).map(renderField)}
          </div>
          {config.formEnhancement?.({ values, onChange: (picked) => setValues((prev) => ({ ...prev, ...picked })), mode })}
          {config.fields.some((field) => field.advanced) && (
            <div className="space-y-4 border-t pt-4">
              <p className="text-sm font-medium">Additional details · optional</p>
              {config.fields.filter((field) => field.advanced).map(renderField)}
            </div>
          )}

          </fieldset>
        </form>

        {/* Actions follow the fields in the shared dialog scroller. */}
        <div className="flex flex-wrap gap-x-3 gap-y-2 px-4 pb-4 sm:px-6 sm:pb-6">
          <Button
            type="button"
            variant="outline"
            disabled={uploading || saving}
            onClick={() => setOpen(false)}
            className="flex-1"
          >
            Cancel
          </Button>
          <Button type="submit" form={`${mode}-${config.table}-form`} className="flex-1 gap-2" disabled={uploading || saving} aria-busy={uploading || saving}>
            {uploading || saving ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                {uploading ? 'Uploading…' : 'Saving…'}
              </>
            ) : mode === 'add' ? (
              `Add ${config.noun.singular}`
            ) : (
              'Save Changes'
            )}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
