import { useState, useRef, type CSSProperties, type ReactNode } from 'react';
import { BookOpen, ExternalLink, Image, Pencil, Quote, Trash2, X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { CardDetailDialog } from '@/components/cards/CardDetailDialog';
import { useDeleteConfirm } from '@/hooks/useDeleteConfirm';
import { cn } from '@/lib/utils';
import { EntityFormDialog } from './EntityFormDialog';
import { photoPreviewUrl } from '@/lib/storage';
import { safeHref } from '@/lib/safe-url';
import { plateProps, reportImageError, shownImageClass, useShownImage } from '@/lib/images/image-cache';
import type { CardVariant, CollectionConfig, CollectionRow, ImageFit } from '../types';

/**
 * Every variant sits in the same grid -- CardGrid, one wall for the whole
 * site -- so nothing reflows as you move between tabs. All that is left to
 * vary is the loading skeleton, and only because a text card has no image.
 */
export const CARD_LAYOUT: Record<CardVariant, { skeleton: string }> = {
  media: { skeleton: 'aspect-[3/4] rounded-lg' },
  text: { skeleton: 'h-40 rounded-lg' },
};

interface FaceProps {
  /** Shown when an item has no image. Comes from the collection's config. */
  Fallback: LucideIcon;
  imageFit: ImageFit;
  aspect: string;
  title: string;
  subtitle?: string;
  image?: string;
  original?: string;
  /** The image is still being looked up among the cleaned copies: hold it rather than load the original. */
  imagePending?: boolean;
  /** Classes for a cleaned copy with a transparent background, which sits on the theme rather than a plate. */
  cutoutClass?: string;
  /** A cleaned copy kept whole: the tile becomes a plate in its backdrop colour. */
  plate?: { className: string; style: CSSProperties };
  excerpt?: string;
  badge?: string;
  /** Right-aligned beside the title, e.g. a price. */
  meta?: string;
  href?: string;
  actions: ReactNode;
  onOpen: () => void;
  /** False when the collection has no detail dialog worth opening. */
  openable: boolean;
  /** True for whoever can fix the record; they are told when its image breaks. */
  canEdit: boolean;
}

/** How the image sits in its box, per `imageFit`. */
const IMAGE_FIT_CLASS: Record<ImageFit, string> = {
  cover: 'object-cover',
  contain: 'object-contain p-4',
  logo: 'object-contain p-6 no-outline',
};

/**
 * Props that make a clickable card reachable without a mouse.
 *
 * The card was a plain <div onClick>: pointer-only, invisible to the keyboard
 * and announced as nothing. On Books, Photos, Recipes, Articles, Inspiration
 * and Thoughts that meant the dialog -- the whole point of the card -- could
 * not be opened at all without a mouse.
 *
 * role + tabIndex + Enter/Space is the pattern rather than wrapping the card
 * in a real <button>, because the card already contains a link and the
 * edit/delete buttons, and a button may not contain interactive children.
 * Those inner controls stopPropagation, so they still act on their own.
 */
function openableProps(openable: boolean, title: string, onOpen: () => void) {
  if (!openable) return {};
  return {
    role: 'button',
    tabIndex: 0,
    'aria-label': `${title} -- open details`,
    onClick: onOpen,
    onKeyDown: (event: React.KeyboardEvent) => {
      if (event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' ')) return;
      // Space scrolls the page otherwise, and the card is the target here.
      event.preventDefault();
      onOpen();
    },
  };
}

/**
 * A 3:4 image with a fixed text block beneath it.
 *
 * The text block reserves room for two lines of title, one of subtitle and two
 * of excerpt whether or not they are all used, so every card is exactly the
 * same height. Without that, a two-line title made one card taller than its
 * neighbours and the wall lost its rhythm.
 */
function MediaFace({
  Fallback, imageFit, aspect, title, subtitle, image: preview, original, imagePending, cutoutClass, plate, excerpt, badge, meta, href, actions,
  onOpen, openable, canEdit,
}: FaceProps) {
  // Stored image URLs go stale -- a cover moves, a shop takes a product photo
  // down -- and a broken <img> renders as alt text on a grey box. Falling back
  // to the collection's icon costs nothing and needs no pre-flight request,
  // which a HEAD check would (and CORS would usually block anyway).
  const [failedImage, setFailedImage] = useState<string | null>(null);
  const [loadedImage, setLoadedImage] = useState<string | null>(null);
  const image = preview === failedImage && original ? original : preview;
  const showImage = image && image !== failedImage && original !== failedImage;
  // A visitor sees the same tile as a record that never had an image. Only
  // the person who can replace it is told the stored one has stopped loading.
  const brokenImage = canEdit && Boolean(image) && !showImage;
  const loading = imagePending || (showImage && loadedImage !== image);

  return (
    <div
      className={cn(
        'item-card group relative h-full flex flex-col overflow-hidden',
        openable && 'cursor-pointer',
      )}
      {...openableProps(openable, title, onOpen)}
    >
      <div
        className={cn(
          'relative overflow-hidden shrink-0',
          // A cut-out copy sits on the theme's stage. Otherwise a logo gets a
          // white plate -- only once it is showing: the loading caption is
          // written for the muted tile and is unreadable on white in dark theme.
          cutoutClass
            ? 'media-stage'
            : plate && showImage
              ? plate.className
              : imageFit === 'logo' && showImage && loadedImage === image ? 'bg-white' : 'bg-muted',
        )}
        style={{ aspectRatio: aspect, ...(plate && showImage ? plate.style : undefined) }}
      >
        {loading && <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 text-muted-foreground" role="status"><Fallback className="h-8 w-8" aria-hidden="true" /><span className="text-xs">Loading artwork…</span></div>}
        {imagePending ? null : showImage ? (
          <img
            src={image}
            alt={title}
            className={cn(
              'w-full h-full relative',
              loadedImage !== image && 'invisible',
              IMAGE_FIT_CLASS[imageFit],
              cutoutClass,
            )}
            loading="lazy"
            onLoad={() => setLoadedImage(image || null)}
            onError={() => {
              // A stored copy that fails gives way to its original first.
              reportImageError(image);
              setFailedImage(image || null);
            }}
          />
        ) : (
          // No title: it is on the next line, and a wide tile is too short to hold it as well.
          <div className={cn('missing-art w-full h-full flex flex-col items-center justify-center gap-2 px-3 text-center', badge ? 'pt-8 pb-2' : 'py-3')}>
            <Fallback className="h-9 w-9 text-primary" aria-hidden="true" />
            {brokenImage ? (
              <span className="text-xs font-medium text-destructive">
                Image no longer loads. Edit to replace it.
              </span>
            ) : (
              <span className="text-xs text-muted-foreground">No artwork available</span>
            )}
          </div>
        )}

        {badge && (
          <div className="absolute top-2 left-2 z-10 max-w-[calc(100%-1rem)] pointer-events-none">
            <span className="block truncate text-xs font-mono uppercase tracking-wider px-2 leading-5 rounded bg-background/80 text-muted-foreground backdrop-blur-sm shadow-sm border border-border/40">
              {badge}
            </span>
          </div>
        )}
      </div>

      <div className="card-body p-3 flex flex-col gap-1 flex-1">
        {/* The title gets the line to itself. It used to share one with the
            price, which is `whitespace-nowrap shrink-0` and so took what it
            needed first -- on a narrow card that left the title ~40px and
            "Hades Wireless Gaming Headset" rendered as "Ha:". Letting the
            price wrap under the title instead only moved the problem: it
            landed at a different height on every card, according to how many
            lines the title above it ran to, and the wall stopped lining up.
            It sits with the brand instead, on a row that is always there. */}
        <h3 className="card-title text-sm font-medium line-clamp-2 min-h-[2.5rem]">
          {!openable && href ? (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-primary transition-colors"
              onClick={(e) => e.stopPropagation()}
            >
              {title}
            </a>
          ) : (
            title
          )}
        </h3>
        <div className="card-meta flex items-baseline justify-between gap-2 min-h-[1rem]">
          <p className="text-xs text-muted-foreground line-clamp-1 min-w-0">
            {subtitle ?? '\u00a0'}
          </p>
          {meta && (
            <span className="text-sm font-medium text-foreground/90 whitespace-nowrap shrink-0 tabular-nums">
              {meta}
            </span>
          )}
        </div>
        <p className="card-sub text-xs text-muted-foreground line-clamp-2 min-h-[2rem]">
          {excerpt ?? '\u00a0'}
        </p>
        {/* Below the text rather than over the artwork, where they covered
            the badge and the missing-art caption on a narrow card. */}
        {actions && (
          <div
            className="card-actions mt-auto flex justify-end gap-1"
            onClick={(e) => e.stopPropagation()}
          >
            {actions}
          </div>
        )}
      </div>
    </div>
  );
}

/** No image: the text is the content. Beliefs. */
function TextFace({ title, subtitle, badge, actions, onOpen, openable }: FaceProps) {
  return (
    <div
      className={cn(
        'item-card p-4 sm:p-6 group relative h-full flex flex-col',
        openable && 'cursor-pointer',
      )}
      {...openableProps(openable, title, onOpen)}
    >
      <Quote className="h-5 w-5 text-primary mb-4 shrink-0" aria-hidden="true" />
      {badge && (
        <span className="absolute top-4 right-4 inline-flex min-h-5 items-center text-xs font-mono uppercase tracking-wider px-2 rounded bg-secondary text-muted-foreground">
          {badge}
        </span>
      )}
      <p className="text-base font-serif leading-relaxed whitespace-pre-wrap break-words flex-1">"{title}"</p>
      {subtitle && <p className="text-sm text-muted-foreground mt-4">— {subtitle}</p>}
      <div
        className="flex items-center justify-end gap-1 mt-4"
        onClick={(e) => e.stopPropagation()}
      >
        {actions}
      </div>
    </div>
  );
}

const FACES: Record<CardVariant, (props: FaceProps) => JSX.Element> = {
  media: MediaFace,
  text: TextFace,
};

/** Used when a collection does not name its own fallback icon. */
const DEFAULT_FALLBACK: Record<CardVariant, LucideIcon> = {
  media: Image,
  text: Quote,
};

interface EntityCardProps<T extends CollectionRow> {
  item: T;
  config: CollectionConfig<T>;
  index: number;
  onUpdate?: (id: string, updates: Partial<T>) => void;
  onRemove?: (id: string) => void;
}

/**
 * The shell every card shares: detail-open state, admin actions, and the
 * detail dialog. Only the face differs, and which face comes from the config.
 *
 * The detail dialog is CardDetailDialog, which already worked this way across
 * seven call sites. This applies the same idea to the face, which had been
 * copy-pasted into BookCard, LinkCard, ItemCard and CreatorCard.
 */
export function EntityCard<T extends CollectionRow>({
  item,
  config,
  index,
  onUpdate,
  onRemove,
}: EntityCardProps<T>) {
  const [detailOpen, setDetailOpen] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);

  const { card } = config;
  const title = card.title(item);
  const subtitle = card.subtitle?.(item);
  const source = card.image?.(item);
  const clean = Boolean(card.cleanImage);
  const shown = useShownImage(source, clean);
  const image = card.imageIsContent && shown.image ? photoPreviewUrl(shown.image.src) : shown.image?.src;
  const href = safeHref(card.href?.(item));
  const excerpt = card.excerpt?.(item);
  const badge = card.badge?.(item);
  const meta = card.meta?.(item);
  const openable =
    typeof card.openable === 'function' ? card.openable(item) : card.openable !== false;
  const dimmed = card.dimmed?.(item) ?? false;

  const Face = FACES[card.variant];

  // A card's trash icon sits on the card, a mis-click away from opening it,
  // so it asks first.
  const { askDelete, deleteDialog } = useDeleteConfirm();
  const confirmRemove = onRemove
    ? (after?: () => void) =>
        askDelete({
          name: title,
          onConfirm: async () => {
            try {
              await onRemove(item.id);
              after?.();
            } catch {
              // The mutation reports the failure. Keep the detail open for a retry.
            }
          },
        })
    : undefined;

  const actions = (
    <>
      {onUpdate && (
        <EntityFormDialog
          mode="edit"
          config={config}
          item={item}
          onSubmit={(values) => onUpdate(item.id, values as Partial<T>)}
        />
      )}
      {onRemove && (
        <Button
          variant="secondary"
          size="icon"
          aria-label={`Delete ${title}`}
          className="h-7 w-7 bg-background/90 shadow-sm"
          onClick={() => confirmRemove?.()}
        >
          <Trash2 className="h-3 w-3" />
        </Button>
      )}
    </>
  );

  // The same form as the pencil on the card, wearing a label instead: inside
  // the dialog there is room for one.
  const editAction = onUpdate ? (
    <EntityFormDialog
      mode="edit"
      config={config}
      item={item}
      onSubmit={(values) => onUpdate(item.id, values as Partial<T>)}
      trigger={
        <Button
          variant="ghost"
          size="sm"
          className="text-muted-foreground hover:text-foreground"
        >
          <Pencil className="h-4 w-4" />
          Edit
        </Button>
      }
    />
  ) : undefined;

  return (
    <>
      <div ref={cardRef} className={cn(dimmed && '[&_img]:opacity-60 [&_img]:transition-opacity [&:hover_img]:opacity-100')}>
        <Face
          Fallback={card.fallbackIcon ?? DEFAULT_FALLBACK[card.variant]}
          imageFit={card.imageFit ?? 'cover'}
          aspect={card.aspect ?? '1 / 1'}
          title={title}
          subtitle={subtitle}
          image={image}
          original={card.imageIsContent ? source : undefined}
          imagePending={shown.pending}
          cutoutClass={shown.image ? shownImageClass(shown.image, card.imageFit === 'logo') : undefined}
          plate={plateProps(shown.image)}
          excerpt={excerpt}
          badge={badge}
          meta={meta}
          href={href}
          actions={onUpdate || onRemove ? actions : null}
          canEdit={Boolean(onUpdate)}
          openable={openable}
          onOpen={() => setDetailOpen(true)}
        />
      </div>

      {openable && (
      <CardDetailDialog
        open={detailOpen}
        onOpenChange={setDetailOpen}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          cardRef.current?.querySelector<HTMLElement>('[role="button"]')?.focus();
        }}
        title={title}
        subtitle={subtitle}
        imageUrl={source}
        cleanImage={clean}
        link={href}
        badge={badge}
        imageIsContent={card.imageIsContent}
        imageIsLogo={card.imageFit === 'logo'}
        canEdit={Boolean(onUpdate)}
        downloadName={title}
        editAction={editAction}
        onDelete={
          confirmRemove ? () => confirmRemove(() => setDetailOpen(false)) : undefined
        }
      >
        {config.renderDetail?.(item)}
      </CardDetailDialog>
      )}

      {deleteDialog}
    </>
  );
}

