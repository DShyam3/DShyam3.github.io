import { useState, useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { Image as ImageIcon, Loader2, Pencil, Plus, Upload, X } from '@/components/ui/icons';
import { toast } from 'sonner';
import { beginSave } from '@/lib/load-metrics';
import { matchesAccept } from '@/lib/file-signature';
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
import { mergeFill, toFormValue, toSavedValue } from '../form-fill';
import { BackgroundChoice } from './BackgroundChoice';
import type {
  CollectionConfig,
  CollectionRow,
  FieldDef,
  FormValues,
  SeveralAdds,
} from '../types';
import { addEach, MAX_FILES } from '../add-each';
import { SeveralFiles, type ChosenFile } from './SeveralFiles';
import { useDeleteConfirm } from '@/hooks/useDeleteConfirm';
import { formChanged } from '../form-changed';
import { removeUnusedFiles } from '../stored-files';

/** Where a `fillFrom` read stands; each but idle names the config's line for it. */
type FillStatus = 'idle' | 'pending' | 'failed' | 'filled' | 'nothing';

/** Click-to-select file input with a preview. Photos upload rather than paste a URL. */
function FileField<T extends CollectionRow>({
  id,
  field,
  preview,
  fileName,
  onPick,
  onPickSeveral,
}: {
  id: string;
  field: FieldDef<T>;
  preview?: string;
  fileName?: string;
  onPick: (file: File) => void;
  /** Given where several may be chosen at once. */
  onPickSeveral?: (files: File[]) => void;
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
        multiple={Boolean(onPickSeveral)}
        className="hidden"
        onChange={(e) => {
          // Copied first: clearing the input empties the list it handed out.
          const picked = [...(e.target.files ?? [])];
          // The browser reports no change when the same file is picked twice.
          e.target.value = '';
          if (picked.length > 1 && onPickSeveral) onPickSeveral(picked);
          else if (picked[0]) onPick(picked[0]);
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
          // The browser reports no change when the same file is picked twice.
          e.target.value = '';
          if (file) onPick(file);
        }}
      />
    </>
  );
}

interface EntityFormDialogProps<T extends CollectionRow> {
  mode: 'add' | 'edit';
  config: CollectionConfig<T>;
  /** Required in edit mode; the row being edited. */
  item?: T;
  onSubmit: (values: FormValues) => void | Promise<unknown>;
  /** For a `multiple` file field when adding; without it one file is taken. */
  several?: SeveralAdds;
  /**
   * What opens the form. Defaults to the pencil that sits over a card; the
   * detail dialog passes a labelled button instead, since it has the room and
   * nothing there is hovering over an image.
   */
  trigger?: ReactNode;
  /** An address shared from another tab or app: the form opens itself, filled in from it. */
  shared?: string | null;
  onShared?: () => void;
}

function initialValues<T extends CollectionRow>(
  fields: FieldDef<T>[],
  item?: T,
): FormValues {
  return Object.fromEntries(
    fields.map((f) => [
      f.name,
      item ? toFormValue(item[f.name], f.emptyOption) : (f.defaultValue ?? ''),
    ]),
  );
}

/** Why a file cannot be taken, by the field's own rules. */
function fileProblem<T extends CollectionRow>(field: FieldDef<T>, file: File): string | undefined {
  if (field.accept && !matchesAccept(file, field.accept)) return 'Unsupported file type';
  if (field.maxBytes && file.size > field.maxBytes) {
    return `Maximum file size is ${Math.round(field.maxBytes / 1024 / 1024)}MB`;
  }
}

/**
 * One dialog for both adding and editing. Previously every collection shipped
 * an AddXDialog and an EditXDialog that were near-copies of each other, and
 * both hardcoded the category list -- which for links meant the same five
 * options were written out four separate times (add, edit, the hook, and the
 * card's label lookup). Here they come from the config's facet.
 */
export function EntityFormDialog<T extends CollectionRow>({
  mode,
  config,
  item,
  onSubmit,
  several,
  trigger,
  shared,
  onShared,
}: EntityFormDialogProps<T>) {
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
  // Several files chosen for one `multiple` field, until each is added.
  const [chosen, setChosen] = useState<ChosenFile[]>([]);
  const chosenKey = useRef(0);
  const [progress, setProgress] = useState('');
  // Uploads no saved record holds yet; deleted when the form closes.
  const unsavedUploads = useRef<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const onPage = useRef(true);
  useEffect(() => {
    onPage.current = true;
    return () => { onPage.current = false; };
  }, []);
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

  // `onFieldBlur`: the value it last ran for, per field.
  const blurred = useRef<FormValues>({});

  const wasOpen = useRef(false);
  /** The shared address waiting for the form to open, and the last one taken from the page's address. */
  const sharedIn = useRef<string | null>(null);
  const takenIn = useRef<string | null | undefined>(null);
  const latestFill = useRef<(raw: string) => void>(() => {});
  // What the form opened with, to tell whether closing it would lose anything.
  const opened = useRef(values);
  const { askDelete, deleteDialog } = useDeleteConfirm();
  useEffect(() => {
    if (shared === takenIn.current) return;
    takenIn.current = shared;
    if (!shared) return;
    onShared?.();
    if (open) {
      toast.error('Finish or close this form, then share that page again.');
      return;
    }
    sharedIn.current = shared;
    setOpen(true);
  }, [shared, onShared, open]);
  // Re-seed on open so an edit dialog never shows a stale row, and an add
  // dialog starts clean after a previous submit.
  useEffect(() => {
    const opening = open && !wasOpen.current;
    if (!open && wasOpen.current) void removeUnusedFiles(unsavedUploads.current.splice(0));
    wasOpen.current = open;
    if (opening) {
      const initial = initialValues(config.fields, item);
      if (config.fillFrom && sharedIn.current) initial[config.fillFrom.field] = sharedIn.current;
      setValues(initial);
      opened.current = initial;
      blurred.current = { ...initial };
      // An edit dialog has its row's value already; only a new one is read.
      fillSource.current = config.fillFrom && !sharedIn.current ? initial[config.fillFrom.field]?.trim() || null : null;
      fillRun.current += 1;
      filledEarlier.current = {};
      setFillStatus('idle');
      setSaveError('');
      setErrors({});
      setImageFailed({});
      setFiles({});
      setPreviews({});
      setChosen([]);
      setProgress('');
      if (sharedIn.current) latestFill.current(sharedIn.current);
      sharedIn.current = null;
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

  useLayoutEffect(() => {
    latestFill.current = runFill;
  });

  const handleBlur = (field: FieldDef<T>) => {
    const merged = config.onFieldBlur?.(field.name, values, blurred.current[field.name] ?? '', item);
    blurred.current[field.name] = values[field.name] ?? '';
    if (merged) setValues((prev) => ({ ...prev, ...merged }));
    if (field.name === config.fillFrom?.field) runFill(values[field.name] ?? '');
  };

  const pickFile = (field: FieldDef<T>, file: File) => {
    const problem = fileProblem(field, file);
    if (problem) {
      setErrors((prev) => ({ ...prev, [field.name]: problem }));
      return;
    }
    setErrors((prev) => ({ ...prev, [field.name]: '' }));
    setFiles((prev) => ({ ...prev, [field.name]: file }));
    const reader = new FileReader();
    reader.onloadend = () =>
      setPreviews((prev) => ({ ...prev, [field.name]: reader.result as string }));
    reader.readAsDataURL(file);
  };

  const dropSingle = (name: string) => {
    const without = <V,>(prev: Record<string, V>) => {
      const next = { ...prev };
      delete next[name];
      return next;
    };
    setFiles(without);
    setPreviews(without);
  };

  const pickSeveral = (field: FieldDef<T>, picked: File[]) => {
    dropSingle(field.name);
    setErrors((prev) => ({
      ...prev,
      [field.name]: picked.length > MAX_FILES ? `${MAX_FILES} at a time: ${picked.length - MAX_FILES} left out` : '',
    }));
    setChosen(picked.slice(0, MAX_FILES).map((file) => ({ key: ++chosenKey.current, file, error: fileProblem(field, file) })));
  };

  const removeChosen = (field: FieldDef<T>, index: number) => {
    const id = `${mode}-${config.table}-${field.name}`;
    const next = chosen.filter((_, at) => at !== index);
    // One good file left is an ordinary single add, with its caption again.
    const single = next.length === 1 && !next[0].error;
    flushSync(() => {
      setChosen(single ? [] : next);
      if (single) pickFile(field, next[0].file);
    });
    const beside = single ? undefined : next[Math.min(index, next.length - 1)];
    document.getElementById(beside ? `${id}-remove-${beside.key}` : id)?.focus();
  };

  /** One after another: big pictures decoded side by side run a phone out of memory. */
  const addSeveral = async (field: FieldDef<T>, shared: Record<string, unknown>) => {
    const { uploadFile } = config;
    if (!several || !uploadFile) return;
    setUploading(true);
    setSaveError('');
    const total = chosen.length;
    let added = 0;
    const failed = await addEach(chosen.map((entry) => entry.file), uploadedFiles.current, {
      start: (index) => setProgress(`${index + 1} of ${total}`),
      upload: async (file) => {
        const problem = fileProblem(field, file);
        if (problem) throw new Error(problem);
        const url = await uploadFile(file);
        unsavedUploads.current.push(url);
        return url;
      },
      recorded: (url) => several.recorded(field.name, url),
      add: (url) => several.add({ ...shared, [field.name]: url }),
      added: (file, url) => {
        added += 1;
        unsavedUploads.current = unsavedUploads.current.filter((unsaved) => unsaved !== url);
        setChosen((prev) => prev.filter((entry) => entry.file !== file));
      },
    });
    setChosen((prev) => prev.map((entry) => ({ ...entry, error: failed.get(entry.file) })));
    // Also when none was added: one may have been saved though its answer was lost.
    await several.done();
    if (added) {
      toast.success(`${added} ${(added === 1 ? config.noun.singular : config.noun.plural).toLowerCase()} added`);
    }
    if (!onPage.current) {
      // The page was left meanwhile, so the form can neither say it nor clear up.
      if (failed.size) toast.error(`${failed.size} of ${total} ${config.noun.plural.toLowerCase()} not added`);
      void removeUnusedFiles(unsavedUploads.current.splice(0));
      return;
    }
    setProgress('');
    setUploading(false);
    if (failed.size) setSaveError(`${failed.size} of ${total} not added. Press the button again to retry.`);
    else setOpen(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || uploading) return;
    const confirmed = config.path === '/inventory' ? beginSave('Inventory') : undefined;
    setSaveError('');

    // A file field counts as filled if a file is staged or a URL already exists.
    const missing = config.fields.filter((f) =>
      f.required && f.type === 'file'
        ? !files[f.name] && !chosen.length && !values[f.name]?.trim()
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
      document.getElementById(`${mode}-${config.table}-${Object.keys(invalid)[0]}`)?.focus();
      return;
    }

    const changesOnly = mode === 'edit' && config.savesChangesOnly;
    if (changesOnly && !formChanged(opened.current, values, Object.keys(files).length)) return setOpen(false);

    const many = chosen.length ? config.fields.find((f) => f.type === 'file' && f.multiple) : undefined;
    if (many) {
      return addSeveral(many, Object.fromEntries(
        config.fields.filter((f) => f !== many && !f.singleOnly && (f.shownWhen?.(values) ?? true)).map((f) => {
          const value = values[f.name]?.trim() ?? '';
          return [f.name, toSavedValue(f.clean ? f.clean(value, values) : value, f.emptyOption, undefined)];
        }),
      ));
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
          const earlier = uploadedFiles.current.get(file);
          uploaded[name] = earlier ?? await config.uploadFile(file);
          uploadedFiles.current.set(file, uploaded[name]);
          if (!earlier) unsavedUploads.current.push(uploaded[name]);
        }
      } catch (error) {
        console.error('Upload error:', error);
        toast.error('Failed to upload', { description: (error as Error).message });
        return;
      } finally {
        setUploading(false);
      }
    }

    // Return submits without leaving the address field, so a changed one runs its hook here.
    const settled = { ...values };
    for (const f of config.fields) {
      const previous = blurred.current[f.name] ?? '';
      if (f.type !== 'url' || (settled[f.name] ?? '') === previous) continue;
      Object.assign(settled, config.onFieldBlur?.(f.name, settled, previous, item));
    }

    // An empty optional field never stores ''. On add it is left out, so the
    // column takes its default. On edit it is sent as null: left out, the
    // update would keep the old value and a field could never be cleared.
    const empty = mode === 'edit' ? null : undefined;
    setSaving(true);
    try {
      await onSubmit({
        ...(Object.fromEntries(
          config.fields.filter((f) => !changesOnly || settled[f.name] !== opened.current[f.name]).map((f) => {
            const value = settled[f.name]?.trim() ?? '';
            return [f.name, toSavedValue(f.clean ? f.clean(value, settled) : value, f.emptyOption, empty)];
          }),
        ) as FormValues),
        ...uploaded,
      });

      unsavedUploads.current = unsavedUploads.current.filter((url) => !Object.values(uploaded).includes(url));
      confirmed?.();
      setOpen(false);
    } catch (error) {
      // 23505: a value that must be the only one of its kind, such as an address, is taken.
      setSaveError((error as { code?: string } | null)?.code === '23505'
        ? 'Another one is already saved under that name or address. Change it and try again.'
        : 'Could not save your changes. Your entries are still here; please try again.');
    } finally {
      setSaving(false);
    }
  };

  // Cancel closes at once; a stray tap outside, Escape or the corner button asks first.
  const requestClose = () => {
    if (saving || uploading) return;
    if (!formChanged(opened.current, values, Object.keys(files).length + chosen.length)) return setOpen(false);
    askDelete({
      title: 'Discard your changes?',
      description: 'What you entered has not been saved.',
      confirmLabel: 'Discard',
      cancelLabel: 'Keep editing',
      onConfirm: () => setOpen(false),
    });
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
        ) : field.type === 'file' && field.multiple && chosen.length ? (
          <SeveralFiles
            id={id}
            files={chosen}
            label={field.label}
            noun={config.noun}
            onRemove={(index) => removeChosen(field, index)}
          />
        ) : field.type === 'file' ? (
          <FileField
            id={id}
            field={field}
            preview={previews[field.name] ?? values[field.name]}
            fileName={files[field.name]?.name}
            onPick={(file) => pickFile(field, file)}
            onPickSeveral={field.multiple && mode === 'add' && several ? (picked) => pickSeveral(field, picked) : undefined}
          />
        ) : field.type === 'image' ? (
          <div className="flex items-center gap-2">
            <Input
              id={id}
              {...fieldA11y}
              // Not type="url": the browser refuses a picture at a site address (/image.png).
              inputMode="url"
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
              onClear={() => dropSingle(field.name)}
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
            type={field.type === 'url' || field.type === 'date' ? field.type : 'text'}
            // Not type="number": the browser empties one typed with a pound sign or a comma.
            inputMode={field.type === 'number' ? 'decimal' : undefined}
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
        {/* Not while saving: the row being saved would be judged against itself. */}
        {!saving && field.below?.(values, item ?? undefined)}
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
    <>
    <Dialog open={open} onOpenChange={(next) => { if (next) setOpen(true); else requestClose(); }}>
      <DialogTrigger asChild>
        {trigger ?? (mode === 'add' ? (
          <ActionButton icon={Plus} label={`Add ${config.noun.singular}`} />
        ) : (
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Edit ${item ? config.card.title(item) : config.noun.singular}`}
            className="card-actions transition-opacity bg-background/80 w-7 h-7"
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
          // A browser keeps what one-line fields held, past sign-out.
          autoComplete="off"
          className="min-w-0 space-y-4 px-4 pb-1 sm:px-6"
        >
          <fieldset disabled={saving || uploading} className="min-w-0 space-y-4">
          {saveError && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{saveError}</p>}
          <div className={config.formLayout === 'wide' ? 'grid grid-cols-1 gap-4 sm:grid-cols-2' : 'space-y-4'}>
            {config.fields.filter((field) => !field.advanced && (mode === 'edit' || !field.editOnly) && !(chosen.length && field.singleOnly) && (field.shownWhen?.(values) ?? true)).map(renderField)}
          </div>
          {config.formEnhancement?.({ values, onChange: (picked) => setValues((prev) => ({ ...prev, ...picked })), mode })}
          {config.fields.some((field) => field.advanced) && (
            <div className="space-y-4 border-t pt-4">
              <p className="text-sm font-medium">{config.advancedLabel ?? 'Additional details · optional'}</p>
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
                {progress || (uploading ? 'Uploading…' : 'Saving…')}
              </>
            ) : chosen.length ? (
              `Add ${chosen.length} ${chosen.length === 1 ? config.noun.singular : config.noun.plural}`
            ) : mode === 'add' ? (
              `Add ${config.noun.singular}`
            ) : (
              'Save Changes'
            )}
          </Button>
        </div>
        <p role="status" className="sr-only">{progress && `Adding ${progress}`}</p>
      </DialogContent>
    </Dialog>
    {deleteDialog}
    </>
  );
}
