import { useMemo, type CSSProperties } from 'react';
import { flushSync } from 'react-dom';
import { AppShell } from '@/components/layout/AppShell';
import { NotOwner } from '@/components/layout/NotOwner';
import { Library, Plus } from '@/components/ui/icons';
import { ActionButton } from '@/components/shared/ActionButton';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { DotMatrixText } from '@/components/dot-matrix/DotMatrixText';
import { CardGrid } from '@/components/shared/CardGrid';
import { CountLabel } from '@/components/shared/CountLabel';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useShown } from '@/hooks/useChoice';
import { useQueryClient } from '@tanstack/react-query';
import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import type { ImageJob } from '@/lib/images/image-cache';
import { ImageCacheStatus } from './ImageCacheStatus';
import { ALL } from '../facets';
import { sharedAddress } from '../shared-address';
import { Button } from '@/components/ui/button';
import { patchCollection } from '@/hooks/useSupabaseTable';
import { collectionQuery, useCollection } from '../useCollection';
import { FilterBar } from './FilterBar';
import { EntityCard, CARD_LAYOUT } from './EntityCard';
import { EntityFormDialog } from './EntityFormDialog';
import { OpenRecord } from './OpenRecord';
import type { CollectionConfig, CollectionRow, OwnerDetails } from '../types';

/** About five rows of a phone's two columns; the rest wait behind "Show all". */
const FIRST_SHOWN = 12;

interface CollectionPageProps<T extends CollectionRow> {
  config: CollectionConfig<T>;
  /** What only the owner sees of each row, for an app that keeps some (Inventory). */
  details?: OwnerDetails<T>;
}

/**
 * The whole page for any collection: header, filter bar, count, add button,
 * grid, footer. Each list app's page (src/features/<app>/) is a one-line render of this.
 *
 * An admin-only collection (Beliefs) is gated here, before the page and its
 * query mount: the database refuses that read to anyone else, so a visitor
 * who is about to be redirected must not send it. While the session is still
 * being read, nobody is an admin yet: redirecting then sent a signed-in admin
 * home on every reload of the page.
 */
export function CollectionPage<T extends CollectionRow>({
  config,
  details,
}: CollectionPageProps<T>) {
  const { isAdmin, isAuthLoading } = useAuth();
  if (config.adminOnly && !isAdmin) {
    return isAuthLoading ? null : <NotOwner />;
  }
  return <CollectionPageView config={config} details={details} />;
}

function CollectionPageView<T extends CollectionRow>({
  config,
  details,
}: CollectionPageProps<T>) {
  const { isAdmin, isAuthLoading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const shared = config.fillFrom ? sharedAddress(location.search + location.hash) : null;
  const canEdit = isAdmin && (details?.ready ?? true);
  const {
    items,
    groups,
    all,
    stored,
    sortKey,
    setSortKey,
    sortOptions,
    loading,
    filters,
    error,
    refresh,
    setFilter,
    search,
    setSearch,
    countFor,
    addItem,
    several,
    updateItem,
    removeItem,
  } = useCollection(config, details);

  // The owner's browser copies each card image into our bucket, background
  // removed, and swaps a broken one for the item's current picture.
  const queryClient = useQueryClient();
  const cleanImage = config.card.cleanImage;
  const cardImage = config.card.image;
  const table = config.table;
  const imageJobs = useMemo<ImageJob[]>(() => {
    if (!cleanImage || !cardImage || !isAdmin) return [];
    const field: string = cleanImage.field;
    return stored.flatMap((row) => {
      const source = cardImage(row);
      if (!source) return [];
      const current = (row as Record<string, unknown>)[field] as string | null | undefined;
      return [{
        source,
        want: cleanImage.want,
        page: cleanImage.page?.(row),
        fallbacks: cleanImage.fallbacks?.(row),
        // Silent, and only if the record still holds the picture that was
        // found dead: an edit the owner saved meanwhile wins, and a write
        // they did not ask for raises no "Item updated" toast.
        replace: async (url: string) => {
          const update = (supabase as unknown as SupabaseClient).from(table).update({ [field]: url }).eq('id', row.id);
          const { data, error } = await (current == null ? update.is(field, null) : update.eq(field, current))
            .select(config.columns).maybeSingle()
            .overrideTypes<{ id: string; created_at: string }, { merge: false }>();
          if (error) throw error;
          if (!data) return;
          const key = collectionQuery(config).queryKey;
          // A newer edit or removal may already have reached this tab.
          if (!queryClient.getQueryData(key)?.includes(row)) return;
          if (config.sortColumn) await queryClient.invalidateQueries({ queryKey: key });
          else await patchCollection(queryClient, key, row.id, data);
        },
      }];
    });
  }, [stored, cleanImage, cardImage, isAdmin, table, queryClient, config]);

  const layout = CARD_LAYOUT[config.card.variant];
  const CollectionIcon = config.card.fallbackIcon ?? Library;

  const activeSort = sortOptions.find((o) => o.key === sortKey);
  const showSortToggle =
    sortOptions.length > 1 && !activeSort?.hiddenWhen?.(filters);

  const searching = Boolean(search.trim());
  const cardConfig = useMemo(
    () => (searching && config.card.searchSubtitle
      ? { ...config, card: { ...config.card, subtitle: config.card.searchSubtitle } }
      : config),
    [config, searching],
  );

  const cardsFor = (list: typeof items, offset = 0) =>
    list.map((item, index) => (
      <EntityCard
        key={item.id}
        item={item}
        config={cardConfig}
        index={offset + index}
        onUpdate={canEdit ? updateItem : undefined}
        onRemove={isAdmin ? removeItem : undefined}
      />
    ));

  const count = items.length;
  // Pinned cards are not rows, so no search or filter can match them: they
  // show only when the reader is looking at everything.
  const narrowed =
    Boolean(search.trim()) || Object.values(filters).some((value) => value && value !== ALL);
  const pinnedCards = narrowed ? null : (config.pinnedCards?.() ?? null);
  const holding = loading || search.trim() ? undefined
    : config.facets.find((facet) => facet.heldBack && filters[facet.key] === facet.defaultValue);
  const heldBack = holding?.heldBack ? countFor(holding.key, holding.heldBack) : 0;
  const noun = count === 1 ? config.noun.singular : config.noun.plural;

  const customViewContent = config.customView?.({
    items,
    allItems: all,
    loading,
    filters,
    setFilter,
    isAdmin,
    updateItem,
    removeItem,
    addItem,
    search,
  });

  const [visible, setVisible] = useShown('shown', FIRST_SHOWN);
  // A catalogue is browsed by scrolling, so it is never cut short.
  const whole = config.presentation === 'catalogue';
  const hasMore = !whole && !customViewContent && !groups && count > visible;
  const showAll = () => {
    const first = visible;
    flushSync(() => setVisible(count));
    // The button goes, so the focus moves to the first card it brought.
    document.querySelectorAll<HTMLElement>('.collection-cards [data-record] :is([role="button"], [data-face])')[first]?.focus({ preventScroll: true });
  };

  const customToolbarContent = config.customToolbarActions?.({
    items,
    allItems: all,
    filters,
    isAdmin,
    updateItem,
    addItem,
  });

  return (
    <AppShell
      title={config.title}
      subtitle={config.subtitle}
      toolbar={
        <div className="collection-toolbar space-y-2 py-2">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
            <div className="flex flex-1 flex-wrap items-center gap-x-3 gap-y-2">
              <h2 className="inline-flex min-h-11 items-center gap-2 rounded-full bg-secondary px-4 py-2 text-sm font-medium text-secondary-foreground">
                <CollectionIcon className="h-4 w-4 shrink-0" />
                <DotMatrixText text={config.title} size="ui" wrap={false} />
              </h2>
              <CountLabel
                count={loading ? undefined : count}
                noun={noun.toLowerCase()}
              />
            </div>
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              {isAdmin && cleanImage && <ImageCacheStatus jobs={imageJobs} />}
              {config.summary?.(items, canEdit, all)}
              {customToolbarContent !== undefined ? (
                customToolbarContent
              ) : (
                isAdmin && (
                  <EntityFormDialog
                    mode="add"
                    config={config}
                    onSubmit={(values) => addItem(values)}
                    several={several}
                    shared={shared}
                    onShared={() => navigate({ search: '' }, { replace: true })}
                    trigger={<ActionButton icon={Plus} label="Add" aria-label={`Add ${config.noun.singular}`} className="max-sm:min-w-11" labelClassName="max-sm:hidden" />}
                  />
                )
              )}
            </div>
          </div>
          <FilterBar
            config={config}
            filters={filters}
            setFilter={setFilter}
            countFor={countFor}
            search={search}
            setSearch={setSearch}
            sorted={sortKey !== sortOptions[0]?.key}
            sortControl={showSortToggle && (!customViewContent || config.customViewSorts) ? (
              <Select value={sortKey} onValueChange={setSortKey}>
                <SelectTrigger aria-label={`Sort ${config.noun.plural.toLowerCase()}`} className="h-11 w-48 max-w-full shrink-0">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {sortOptions.filter((option) => !option.hiddenWhen?.(filters)).map((option) => (
                    <SelectItem key={option.key} value={option.key}>
                      <span className="flex items-center gap-2">
                        {option.icon && <option.icon className="h-4 w-4" />}
                        {option.label}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : undefined}
          />
        </div>
      }
    >
      {shared && !isAdmin && !isAuthLoading && (
        <div role="status" className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 py-4">
          Sign in to save this page.
          <Button variant="outline" onClick={() => navigate('/auth', { state: { from: `${location.pathname}${location.search}${location.hash}` } })}>Sign in</Button>
        </div>
      )}
      {error && (
        <div role="alert" className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 py-4">
          Could not load {config.noun.plural.toLowerCase()}.
          <Button variant="outline" className="min-h-11" onClick={() => void refresh()}>Retry</Button>
        </div>
      )}
      {details?.failed && (
        <div role="alert" className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 py-4">
          Could not load your private details, so nothing can be edited.
          <Button variant="outline" className="min-h-11" onClick={details.retry}>Retry</Button>
        </div>
      )}
      {error && !all.length ? null : customViewContent ?? (
        <div
          className="collection-cards"
          data-presentation={config.presentation ?? (config.card.variant === 'text' ? 'reading' : config.card.imageIsContent || config.path === '/inspiration' ? 'gallery' : 'grid')}
          style={
            {
              '--card-aspect': config.card.aspect ?? '2 / 3',
            } as CSSProperties
          }
        >
          {loading ? (
            <CardGrid>
              {[...Array(8)].map((_, i) => (
                <Skeleton key={i} className={layout.skeleton} />
              ))}
            </CardGrid>
          ) : count === 0 && pinnedCards ? (
            <CardGrid>{pinnedCards}</CardGrid>
          ) : count === 0 ? (
            <div className="py-20 text-center">
              <p className="text-muted-foreground font-serif text-lg italic">
                No {config.noun.plural.toLowerCase()} found
              </p>
              {((narrowed && all.length > 0) || isAdmin) && (
                <p className="text-sm text-muted-foreground mt-2">
                  {narrowed && all.length ? 'Try a different search or filter.' : `Add the first ${config.noun.singular.toLowerCase()}.`}
                </p>
              )}
            </div>
          ) : groups ? (
            <div className="space-y-8 pb-4">
              {pinnedCards ? <CardGrid>{pinnedCards}</CardGrid> : null}
              {groups.map((group) => (
                <section key={group.key}>
                  <div className="flex items-center gap-4 mb-4">
                    <h3 className="text-lg font-semibold tracking-wide whitespace-nowrap">
                      <DotMatrixText text={group.label} size="xs" />
                    </h3>
                    <div className="h-px bg-border flex-1" />
                    <CountLabel count={group.items.length} />
                  </div>
                  <CardGrid>{cardsFor(group.items)}</CardGrid>
                </section>
              ))}
            </div>
          ) : (
            <CardGrid>
              {pinnedCards}
              {cardsFor(whole ? items : items.slice(0, visible))}
            </CardGrid>
          )}
          {hasMore && (
            <Button variant="outline" className="mx-auto mb-4 flex min-h-11 sm:mb-6" onClick={showAll}>
              Show all · {count}
            </Button>
          )}
          {holding && heldBack > 0 && (
            <Button variant="ghost" className="mx-auto mb-4 flex min-h-11 sm:mb-6 text-muted-foreground" onClick={() => setFilter(holding.key, ALL)}>
              Show {heldBack} {holding.heldBack}
            </Button>
          )}
        </div>
      )}
      {/* A private list opens its own, so far: nothing links to one. */}
      {!config.adminOnly && (
        <OpenRecord config={config} rows={all} shown={items} ready={!loading && !error} onUpdate={canEdit ? updateItem : undefined} onRemove={isAdmin ? removeItem : undefined} />
      )}
      {!loading && all.length > 0 && config.footer?.(all, canEdit)}
    </AppShell>
  );
}
