import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { ExternalLink, Trash2, CalendarDays, Download } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { openAndDownload } from '@/lib/download';
import { photoDisplayUrl } from '@/lib/storage';
import { safeHref } from '@/lib/safe-url';
import { plateProps, reportImageError, shownImageClass, useShownImage } from '@/lib/images/image-cache';
import { useWorkspaceInspector } from '@/contexts/WorkspaceInspectorContext';

interface CardDetailDialogProps {
  /**
   * Render the image large instead of as a thumbnail, with a download link.
   * For collections where the picture is the point rather than a cover.
   */
  imageIsContent?: boolean;
  /** Makes the large picture a button, for a collection that can show it full screen. */
  onImagePress?: () => void;
  /** Filename offered when downloading. Defaults to the title. */
  downloadName?: string;
  /** Sit the image on a logo's white plate, without the photo hairline. */
  imageIsLogo?: boolean;
  /** Show the collection's cleaned copy of the image, if it has one (`image-cache.ts`). */
  cleanImage?: boolean;
  /** Whoever can fix the record is told when its image has stopped loading. */
  canEdit?: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCloseAutoFocus?: (event: Event) => void;
  title: string;
  subtitle?: ReactNode;
  imageUrl?: string;
  /** Something to draw beside the text instead of the image above it. */
  picture?: ReactNode;
  link?: string;
  children: ReactNode;
  badge?: string;
  /** The badge as the details draw it, if not as its text. */
  badgeContent?: ReactNode;
  /**
   * Opens the edit form. The pencil over a card is a small target that only
   * appears on hover, and once a card opens a dialog that is where you are when
   * you notice the typo -- so editing lives here too.
   */
  editAction?: ReactNode;
  onDelete?: () => void;
  onSchedule?: () => void;
  isScheduled?: boolean;
}

export function CardDetailDialog({
  open,
  onOpenChange,
  onCloseAutoFocus,
  title,
  subtitle,
  imageUrl,
  picture,
  link: rawLink,
  children,
  badge,
  badgeContent,
  imageIsContent,
  onImagePress,
  downloadName,
  imageIsLogo,
  cleanImage,
  canEdit,
  editAction,
  onDelete,
  onSchedule,
  isScheduled,
}: CardDetailDialogProps) {
  const instanceId = useId();
  const { claimDockedDetail, updateDockedDetail, releaseDockedDetail } = useWorkspaceInspector();
  const wasOpenRef = useRef(false);
  const link = safeHref(rawLink);

  useEffect(() => {
    if (!open) {
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        releaseDockedDetail(instanceId);
      }
      return;
    }

    // Claim only on opening; see claimDockedDetail.
    const dock = wasOpenRef.current ? updateDockedDetail : claimDockedDetail;
    wasOpenRef.current = true;
    dock(instanceId, {
      id: instanceId,
      eyebrow: badge || 'Collection Record',
      title,
      onClose: () => {
        onOpenChange(false);
        onCloseAutoFocus?.(new Event('close'));
      },
      onReplaced: () => onOpenChange(false),
      node: (
        <div className={cn('space-y-4', picture && 'sm:relative sm:min-h-72 sm:pl-64')}>
          {picture ? <div className="sm:absolute sm:inset-y-0 sm:left-0 sm:w-60">{picture}</div> : imageUrl ? (
            // Keyed by URL so a replaced image starts clean rather than
            // inheriting the last one's failure.
            <DetailImage
              key={imageUrl}
              src={imageIsContent ? photoDisplayUrl(imageUrl) : imageUrl}
              original={imageUrl}
              alt={title}
              logo={Boolean(imageIsLogo)}
              clean={Boolean(cleanImage)}
              canEdit={Boolean(canEdit)}
              onPress={imageIsContent ? onImagePress : undefined}
            />
          ) : null}

          <div className="space-y-2">
            <div className="flex items-start justify-between gap-2">
              {/* A flex item keeps its longest word as a floor, so a title that
                  is one long word or URL would run past the panel, which no
                  longer scrolls sideways. Same pattern as DialogTitle. */}
              <h2 className="min-w-0 [overflow-wrap:anywhere] font-serif text-base font-semibold text-foreground leading-snug">
                {link ? (
                  <a
                    href={link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:text-primary transition-colors inline-flex items-center gap-2"
                  >
                    <span>{title}</span>
                    <ExternalLink className="h-3.5 w-3.5 shrink-0 opacity-70" />
                  </a>
                ) : (
                  title
                )}
              </h2>
              {onSchedule ? (
                <Button
                  variant={isScheduled ? 'default' : 'ghost'}
                  size="icon"
                  onClick={onSchedule}
                  aria-label={isScheduled ? 'Edit schedule' : 'Schedule'}
                  className={cn(
                    'h-8 w-8 shrink-0',
                    !isScheduled && 'text-muted-foreground',
                  )}
                >
                  <CalendarDays className="h-4 w-4" />
                </Button>
              ) : null}
            </div>

            {(subtitle || badge) ? (
              <div className="flex flex-wrap items-center gap-2">
                {subtitle ? (
                  <span className="text-xs text-muted-foreground">{subtitle}</span>
                ) : null}
                {badge ? (
                  <span className="text-xs font-medium inline-flex min-h-5 items-center px-2 rounded bg-secondary text-muted-foreground">
                    {badgeContent ?? badge}
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>

          <div className="space-y-4 text-xs leading-relaxed">
            {children}
          </div>

          {imageIsContent && imageUrl ? (
            <div>
              <DownloadLink href={imageUrl} name={downloadName || title} />
            </div>
          ) : null}

          {(editAction || onDelete) ? (
            <div className="pt-4 border-t border-border/50 flex flex-wrap justify-end gap-2">
              {editAction}
              {onDelete ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={onDelete}
                  className="text-xs text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      ),
    });
  }, [
    open,
    instanceId,
    badge,
    badgeContent,
    title,
    subtitle,
    imageUrl,
    picture,
    link,
    children,
    imageIsContent,
    onImagePress,
    downloadName,
    imageIsLogo,
    cleanImage,
    canEdit,
    editAction,
    onDelete,
    onSchedule,
    isScheduled,
    onOpenChange,
    onCloseAutoFocus,
    claimDockedDetail,
    updateDockedDetail,
    releaseDockedDetail,
  ]);

  useEffect(() => {
    return () => {
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        releaseDockedDetail(instanceId);
      }
    };
  }, [instanceId, releaseDockedDetail]);

  return null;
}

/**
 * The record's image in the detail view. A stored URL that has stopped
 * loading leaves no broken-image box: a visitor sees nothing, and whoever can
 * edit the record is told to replace it.
 */
function DetailImage({
  src: source,
  original,
  alt,
  logo,
  clean,
  canEdit,
  onPress,
}: {
  src: string;
  /** Shown if `src` will not load: a photo stored before it had a display copy. */
  original: string;
  alt: string;
  logo: boolean;
  clean: boolean;
  canEdit: boolean;
  onPress?: () => void;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const shown = useShownImage(source, clean);
  const [copyFailed, setCopyFailed] = useState(false);
  if (shown.pending || !shown.image) return null;
  const src = copyFailed ? original : shown.image.src;
  const cutout = shownImageClass(shown.image, logo);
  const plate = plateProps(shown.image);

  if (failedSrc === src) {
    return canEdit ? (
      <p className="rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
        Image no longer loads. Edit to replace it.
      </p>
    ) : null;
  }

  const picture = (
    <div
      className={cn(
        'flex justify-center rounded-xl border border-border/50 p-2',
        cutout ? 'media-stage p-4' : plate ? plate.className : logo ? 'bg-white' : 'bg-background/50',
      )}
      style={plate?.style}
    >
      <img
        src={src}
        alt={alt}
        onError={() => {
          reportImageError(src);
          if (source !== original && !copyFailed) return setCopyFailed(true);
          setFailedSrc(src);
        }}
        className={cn('max-h-56 w-auto object-contain rounded-lg', logo && 'no-outline', cutout)}
      />
    </div>
  );
  return onPress ? (
    <button
      type="button"
      data-view-picture
      aria-label={`View ${alt} full screen`}
      onClick={onPress}
      className="block w-full cursor-zoom-in rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {picture}
    </button>
  ) : picture;
}

function DownloadLink({ href, name }: { href: string; name: string }) {
  return (
    <button
      type="button"
      onClick={() => openAndDownload(href, name)}
      className="inline-flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground transition-colors"
    >
      <Download className="h-3.5 w-3.5" />
      Download
    </button>
  );
}

interface DetailSectionProps {
  label: string;
  children: ReactNode;
  className?: string;
}

export function DetailSection({ label, children, className }: DetailSectionProps) {
  return (
    <div className={cn('space-y-1', className)}>
      <h4 className="text-xs font-medium text-muted-foreground">
        {label}
      </h4>
      <div className="text-sm">{children}</div>
    </div>
  );
}
