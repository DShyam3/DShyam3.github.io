import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, Film, Sparkles, Tv } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DotMatrixText } from '@/components/dot-matrix/DotMatrixText';
import type { LanguageGroup } from '@/features/watchlist/language-groups';
import { recall, remember } from '@/lib/remember';

const INITIAL_SUBSECTION_LIMIT = 48;
const SUBSECTION_STEP = 48;

const FOLDS_KEY = 'finished:folds';
const SHOWN_KEY = 'finished:shown';
const kept = (key: string) => [...new URLSearchParams(recall(key) ?? '')];
const keep = (key: string, values: Record<string, unknown>) =>
  remember(key, new URLSearchParams(Object.entries(values).map(([name, value]) => [name, String(value)])).toString() || null);

interface LanguageGroupedSectionsProps<T> {
  groups: LanguageGroup<T>[];
  renderGrid: (items: T[]) => React.ReactNode;
  forceExpand?: boolean;
}

/**
 * Renders language-grouped sections with collapsible headers and automatic
 * Movies / TV Shows / Cartoons sub-sections (skipping the sub-header when a
 * language only has one type). Large sub-sections render progressively (48 at
 * a time) so switching to a 600-item shelf stays instant.
 */
export function LanguageGroupedSections<T>({
  groups,
  renderGrid,
  forceExpand = false,
}: LanguageGroupedSectionsProps<T>) {
  const [toggles, setToggles] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(kept(FOLDS_KEY).map(([key, folded]) => [key, folded === 'true'])));
  const [limits, setLimits] = useState<Record<string, number>>(() =>
    Object.fromEntries(kept(SHOWN_KEY).map(([key, count]) => [key, Number(count) || INITIAL_SUBSECTION_LIMIT])));
  useEffect(() => keep(FOLDS_KEY, toggles), [toggles]);
  useEffect(() => keep(SHOWN_KEY, limits), [limits]);

  const toggleGroup = (key: string, currentCollapsed: boolean) => {
    setToggles((prev) => ({ ...prev, [key]: !currentCollapsed }));
  };

  const renderPaged = (sliceKey: string, items: T[]) => {
    const limit = limits[sliceKey] ?? INITIAL_SUBSECTION_LIMIT;
    const visible = items.length > limit ? items.slice(0, limit) : items;
    const remaining = items.length - visible.length;
    return (
      <div className="space-y-4">
        {renderGrid(visible)}
        {remaining > 0 && (
          <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-11"
              onClick={() =>
                setLimits((prev) => ({
                  ...prev,
                  [sliceKey]: (prev[sliceKey] ?? INITIAL_SUBSECTION_LIMIT) + SUBSECTION_STEP,
                }))
              }
            >
              Show {Math.min(SUBSECTION_STEP, remaining)} more ({remaining} left)
            </Button>
            {remaining > SUBSECTION_STEP && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="min-h-11"
                onClick={() =>
                  setLimits((prev) => ({
                    ...prev,
                    [sliceKey]: items.length,
                  }))
                }
              >
                Show all {items.length}
              </Button>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-8">
      {groups.map((group) => {
        const isCollapsed = forceExpand
          ? false
          : (toggles[group.key] ?? group.defaultCollapsed);

        const subSections = [
          {
            key: 'movies',
            label: 'Movies',
            icon: <Film className="h-3.5 w-3.5" />,
            items: group.movies,
          },
          {
            key: 'tv',
            label: 'TV Shows',
            icon: <Tv className="h-3.5 w-3.5" />,
            items: group.tvShows,
          },
          {
            key: 'cartoons',
            label: 'Cartoons',
            icon: <Sparkles className="h-3.5 w-3.5" />,
            items: group.cartoons,
          },
        ].filter((sub) => sub.items.length > 0);

        return (
          <section
            key={group.key}
            className="space-y-4 border-b border-border/40 pb-6 last:border-b-0"
          >
            <button
              type="button"
              aria-expanded={!isCollapsed}
              onClick={() => toggleGroup(group.key, isCollapsed)}
              className="flex items-center gap-2 text-left group/header focus:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
            >
              {isCollapsed ? (
                <ChevronRight className="h-4 w-4 text-muted-foreground transition-colors group-hover/header:text-foreground" />
              ) : (
                <ChevronDown className="h-4 w-4 text-muted-foreground transition-colors group-hover/header:text-foreground" />
              )}
              <DotMatrixText text={group.label.toUpperCase()} size="xs" />
              <DotMatrixText text={`(${group.items.length})`} size="xs" />
            </button>

            {!isCollapsed &&
              (subSections.length === 1 ? (
                renderPaged(`${group.key}:${subSections[0].key}`, subSections[0].items)
              ) : (
                <div className="space-y-4">
                  {subSections.map((sub, idx) => (
                    <div key={sub.key} className={idx > 0 ? 'space-y-2 pt-2' : 'space-y-2'}>
                      <div className="flex items-center gap-2 text-xs text-muted-foreground font-medium pl-1">
                        {sub.icon}
                        <span>
                          {sub.label} ({sub.items.length})
                        </span>
                      </div>
                      {renderPaged(`${group.key}:${sub.key}`, sub.items)}
                    </div>
                  ))}
                </div>
              ))}
          </section>
        );
      })}
    </div>
  );
}
