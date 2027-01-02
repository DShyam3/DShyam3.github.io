import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { ChefHat, X } from '@/components/ui/icons';
import { openRecord } from '@/collections/record-address';
import type { CollectionViewContext } from '@/collections/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useAtlasLabels } from '@/features/travel/globe/atlasLabels';
import { countriesNear, loadHexTier } from '@/features/travel/globe/hexMapData';
import { searchPlaces } from '@/features/travel/place-search';
import { loadTowns } from '@/features/travel/useCityMap';
import { safeImageSrc } from '@/lib/safe-url';
import { cn } from '@/lib/utils';
import { countryName, duration } from '../recipe-facts';
import type { RecipeRow } from '../recipes';
import { recipePlace, type RecipePlace } from './recipe-places';

const DotMatrixGlobe = lazy(() => import('@/features/travel/globe/DotMatrixGlobe').then((m) => ({ default: m.DotMatrixGlobe })));
const NO_COUNTRIES: string[] = [];

function RecipeButton({ recipe, detail }: { recipe: RecipeRow; detail?: string }) {
  const navigate = useNavigate();
  const image = safeImageSrc(recipe.image_url);
  const minutes = (recipe.prep_minutes ?? 0) + (recipe.cook_minutes ?? 0);
  const line = [detail, minutes > 0 && duration(minutes)].filter(Boolean).join(' · ');
  return (
    <li data-record={recipe.id}>
      {/* The role is what the closing record looks for to give focus back. */}
      <button type="button" role="button" onClick={() => openRecord(navigate, recipe.id)} className="flex min-h-14 w-full items-center gap-3 rounded-lg py-2 text-left">
        {image
          ? <img src={image} alt="" loading="lazy" className="h-12 w-12 shrink-0 rounded-lg object-cover" />
          : <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-muted"><ChefHat aria-hidden="true" className="h-4 w-4 text-muted-foreground" /></span>}
        <span className="min-w-0">
          <span className="block break-words text-sm font-medium">{recipe.title}</span>
          {line && <span className="block break-words text-xs text-muted-foreground">{line}</span>}
        </span>
      </button>
    </li>
  );
}

/** The recipes on a map as picture pins, close ones gathered, with the same recipes listed under it. */
export default function RecipeMap({ items, allItems, loading, isAdmin }: CollectionViewContext<RecipeRow>) {
  const labels = useAtlasLabels();
  // Says which country a point is in. Without it every pin goes to its country's own point.
  const tier = useQuery({ queryKey: ['recipe-map-tier'], queryFn: () => loadHexTier(3), staleTime: Infinity, retry: false });
  const [openPins, setOpenPins] = useState<string[] | null>(null);
  const [find, setFind] = useState('');
  const [chosen, setChosen] = useState<string | null>(null);
  const close = useRef<HTMLButtonElement>(null);
  const map = useRef<HTMLDivElement>(null);
  const closePin = () => {
    setOpenPins(null);
    map.current?.focus({ preventScroll: true });
  };

  const countriesAt = useCallback(
    (lat: number, lon: number) => (tier.data ? countriesNear(lat, lon, tier.data) : []),
    [tier.data],
  );
  // The long list of towns is large, so it is asked for only when a town is not in the atlas.
  const unfound = useMemo(
    () => !!labels && !tier.isPending && items.some((recipe) => recipe.place_name && recipe.place_country && !recipePlace(recipe, labels, countriesAt)?.city),
    [items, labels, tier.isPending, countriesAt],
  );
  // If it fails, those pins stay on their country's point.
  const towns = useQuery({ queryKey: ['recipe-map-towns'], queryFn: loadTowns, enabled: unfound, staleTime: Infinity, retry: false });

  const places = useMemo(() => {
    const found = new Map<string, { place: RecipePlace; recipes: RecipeRow[] }>();
    if (!labels || tier.isPending) return found;
    for (const recipe of items) {
      const place = recipePlace(recipe, labels, countriesAt, towns.data);
      if (!place) continue;
      const at = found.get(place.id);
      if (at) at.recipes.push(recipe);
      else found.set(place.id, { place, recipes: [recipe] });
    }
    return found;
  }, [items, labels, tier.isPending, countriesAt, towns.data]);
  const pins = useMemo(
    () => [...places.values()].map(({ place, recipes }) => ({
      id: place.id,
      lat: place.lat,
      lon: place.lon,
      pictures: recipes.map((recipe) => safeImageSrc(recipe.image_url)),
    })),
    [places],
  );

  const countries = useMemo(
    () => [...new Set(items.flatMap((recipe) => recipe.place_country ?? []))].sort((a, b) => countryName(a).localeCompare(countryName(b))),
    [items],
  );
  const country = chosen && countries.includes(chosen) ? chosen : null;
  const point = useMemo(() => {
    const label = labels?.find(([kind, code]) => kind === 'country' && code === country);
    return label ? { lat: label[2], lon: label[3] } : null;
  }, [labels, country]);
  const shown = openPins?.flatMap((id) => places.get(id) ?? []) ?? [];
  useEffect(() => {
    if (openPins) close.current?.focus({ preventScroll: true });
  }, [openPins]);

  if (loading) return <Skeleton className="h-64 rounded-2xl" />;
  if (!allItems.some((recipe) => recipe.place_country)) {
    return (
      <p className="py-8 text-center text-sm text-muted-foreground">
        No recipe has a place yet.{isAdmin && ' Edit one and pick its Country, under More.'}
      </p>
    );
  }
  if (!items.length) return <p className="py-8 text-center text-sm text-muted-foreground">No recipes found</p>;

  const groups = [
    ...countries.filter((code) => !country || code === country).map((code) => ({
      key: code,
      label: countryName(code),
      recipes: items.filter((recipe) => recipe.place_country === code),
    })),
    ...(country ? [] : [{ key: 'none', label: 'No place yet', recipes: items.filter((recipe) => !recipe.place_country) }]),
  ].filter((group) => group.recipes.length);
  const placeLabel = (city: string | null | undefined, recipe: RecipeRow) =>
    [city, countryName(recipe.place_country ?? '')].filter(Boolean).join(', ');
  const heading = shown.length > 1 ? `${shown.length} places` : shown[0] && placeLabel(shown[0].place.city, shown[0].recipes[0]);
  // A search only once the row is too long to take in.
  const search = countries.length > 6 ? find.trim() : '';
  const found = new Set(searchPlaces(search, countries.map((code) => ({ code, name: countryName(code) })), [], new Set()).map((match) => match.country.code));
  const buttons = search ? countries.filter((code) => code === country || found.has(code)) : countries;

  return (
    <div className="space-y-4 pb-4 lg:space-y-6">
      {countries.length > 6 && (
        <Input
          type="search"
          name="country"
          autoComplete="off"
          aria-label="Find a country"
          placeholder="Find a country"
          className="min-h-11 sm:max-w-xs"
          value={find}
          onChange={(event) => setFind(event.target.value)}
          onKeyDown={(event) => event.key === 'Escape' && setFind('')}
        />
      )}
      {search && !found.size && <p role="status" className="text-sm text-muted-foreground">No country by that name</p>}
      {buttons.length > 0 && (
        <div role="group" aria-label="Countries" className="flex gap-2 overflow-x-auto p-1">
          {buttons.map((code) => (
            <Button
              key={code}
              variant="outline"
              aria-pressed={code === country}
              className={cn('min-h-11 shrink-0', code === country && 'border-ribbon bg-ribbon text-ribbon-foreground hover:bg-ribbon hover:text-ribbon-foreground')}
              onClick={() => {
                setOpenPins(null);
                setChosen(code === country ? null : code);
              }}
            >
              {countryName(code)}
            </Button>
          ))}
        </div>
      )}
      <div ref={map} tabIndex={-1} role="group" aria-label="Map of recipes" className="relative h-[60svh] outline-none lg:h-[32rem]">
        <Suspense fallback={<Skeleton className="h-full rounded-2xl" />}>
          <DotMatrixGlobe
            plain
            visitedCountryCodes={NO_COUNTRIES}
            savedPins={pins}
            onPinClick={(id, ids) => setOpenPins(ids ?? [id])}
            focusedCountryCode={country}
            focusedCountryPoint={point}
          />
        </Suspense>
        {shown.length > 0 && (
          <div
            role="dialog"
            aria-label={`Recipes from ${heading}`}
            onKeyDown={(event) => event.key === 'Escape' && closePin()}
            className="glass absolute inset-x-2 top-2 flex max-h-[calc(100%-16px)] flex-col rounded-2xl border p-4 text-popover-foreground sm:left-auto sm:w-80"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="min-w-0 break-words text-base font-semibold">{heading}</h3>
              <Button ref={close} variant="ghost" size="icon" className="h-11 w-11 shrink-0" aria-label="Close" onClick={closePin}>
                <X aria-hidden="true" />
              </Button>
            </div>
            <ul className="min-h-0 overflow-y-auto">
              {shown.flatMap(({ recipes }) => recipes.map((recipe) => (
                <RecipeButton key={recipe.id} recipe={recipe} detail={shown.length > 1 ? placeLabel(recipe.place_name, recipe) : undefined} />
              )))}
            </ul>
          </div>
        )}
      </div>
      {groups.map((group) => (
        <section key={group.key} aria-label={group.label} className="rounded-2xl bg-card px-4 py-4 shadow-card sm:px-6">
          <h3 className="text-base font-semibold">{group.label}</h3>
          <ul className="divide-y divide-border">
            {group.recipes.map((recipe) => <RecipeButton key={recipe.id} recipe={recipe} detail={recipe.place_name ?? undefined} />)}
          </ul>
        </section>
      ))}
    </div>
  );
}
