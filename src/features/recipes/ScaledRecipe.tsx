import { Fragment, useEffect, useRef, useState } from 'react';
import { ClipboardList, Minus, Plus } from '@/components/ui/icons';
import { NameLink } from '@/collections/components/NameLink';
import { DetailSection } from '@/components/cards/CardDetailDialog';
import { Fold } from '@/components/shared/Fold';
import { PillSwitch } from '@/components/shared/PillSwitch';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { toast } from '@/hooks/use-toast';
import { Aside, CookMode } from './CookMode';
import { MadeIt } from './MadeIt';
import { cookSteps } from './cook-steps';
import { latestNote } from './made-it';
import { useCooks } from './useCooks';
import { otherMeasures } from './compare-measures';
import { RECIPE_NUMBERS, countryName, recipeFacets, recipeFacts } from './recipe-facts';
import { canScale, scaleLine, shoppingList, staysAsWritten } from './scale-ingredients';
import { RecipeBooks } from './wall/RecipeBooks';
import { recipesCollection, type RecipeRow } from './recipes';

const MULTIPLES = [{ key: '0.5', label: '½×' }, { key: '1', label: '1×' }, { key: '2', label: '2×' }] as const;

// Only the recipe last opened, so turning a phone mid-cook (which draws it afresh) keeps its amounts.
let last: { of: string; chosen: number | null } | undefined;
// Kept from one recipe to the next, until the site is left.
let comparing = false;
const unfolded = { ingredients: false, method: false };

const counted = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`;
/** A section of one line shows as it is: folding it would hide nothing worth a press. */
const folds = (text: string) => text.trim().includes('\n');

/** An opened recipe, with its amounts scaled for this visit. Nothing is saved. */
export function ScaledRecipe({ recipe, owner }: { recipe: RecipeRow; owner: boolean }) {
  const cooks = useCooks(recipe.id, owner);
  const { servings } = recipe;
  // People to serve when the recipe says how many it serves, otherwise a multiple.
  const of = `${recipe.id}:${servings}`;
  const [chosen, setChosen] = useState(() => (last?.of === of ? last.chosen : null));
  const [compare, setCompare] = useState(comparing);
  const [open, setOpen] = useState({ ...unfolded });
  const fold = (part: keyof typeof unfolded) => ({
    open: open[part],
    onOpenChange: (next: boolean) => {
      unfolded[part] = next;
      setOpen((before) => ({ ...before, [part]: next }));
    },
  });
  const more = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    last = { of, chosen };
  }, [of, chosen]);

  const serves = chosen ?? servings ?? 1;
  const factor = servings ? serves / servings : chosen ?? 1;
  const scalable = canScale(recipe.ingredients);
  const ingredients = (recipe.ingredients ?? '').split('\n')
    .map((line) => {
      const text = scaleLine(line, factor);
      const other = compare && otherMeasures(text);
      const kept = factor !== 1 && staysAsWritten(line) && 'as written';
      return { text, kept, aside: [kept, other && `about ${other}`].filter(Boolean).join(', ') };
    });
  const comparable = (recipe.ingredients ?? '').split('\n').some(otherMeasures);
  const list = shoppingList(ingredients.map(({ text, kept }) => (kept ? `${text.trim()} (${kept})` : text)));
  const copyList = async () => {
    try {
      await navigator.clipboard.writeText(list);
      toast({ title: 'Shopping list copied' });
    } catch {
      toast({ title: "Couldn't copy the list", variant: 'destructive' });
    }
  };
  const methodNote = factor !== 1 && /\d/.test(recipe.instructions ?? '')
    ? `Amounts in the method are ${servings ? `for ${servings}` : 'as written'}.`
    : null;
  // The servings are said once: by the control when there is one.
  const facts = recipeFacts(scalable ? { ...recipe, servings: null } : recipe);

  const place = recipe.place_country && [recipe.place_name, countryName(recipe.place_country)].filter(Boolean).join(', ');
  // Each word with the filter, or the searched column, that finds the others like it.
  const chips = [
    { text: recipe.style, from: 'style', value: recipe.style },
    ...(recipe.cooked_on ?? []).map((way) => ({ text: way, from: 'cooked', value: way })),
    ...(recipe.tags ?? []).map((tag) => ({ text: tag, from: 'tag', value: tag })),
    { text: place, from: 'country', value: recipe.place_country },
  ].filter((chip): chip is { text: string; from: string; value: string } => Boolean(chip.text && chip.value));
  // The page's filters, as far as this recipe uses them.
  const listed = { ...recipesCollection, facets: [...recipesCollection.facets, ...recipeFacets([recipe])] };

  const ingredientsBody = (
    <>
      {scalable && (
        <div className="flex flex-wrap items-center gap-2 py-2">
          {servings ? (
            <>
              <Button variant="outline" size="icon" aria-label="Fewer servings" disabled={serves <= 1} onClick={() => setChosen(serves - 1)}>
                <Minus />
              </Button>
              <span aria-live="polite" className="min-w-20 text-center font-medium tabular-nums">Serves {serves}</span>
              <Button ref={more} variant="outline" size="icon" aria-label="More servings" disabled={serves >= RECIPE_NUMBERS.servings} onClick={() => setChosen(serves + 1)}>
                <Plus />
              </Button>
              {serves !== servings && (
                <Button
                  variant="ghost"
                  className="text-muted-foreground"
                  onClick={() => {
                    // This button goes, so focus moves to one that stays.
                    more.current?.focus();
                    setChosen(null);
                  }}
                >
                  Back to {servings}
                </Button>
              )}
            </>
          ) : (
            <PillSwitch
              label="Amounts"
              options={MULTIPLES}
              value={String(factor) as (typeof MULTIPLES)[number]['key']}
              onChange={(key) => setChosen(Number(key))}
            />
          )}
        </div>
      )}
      {comparable && (
        <Button
          variant={compare ? 'default' : 'outline'}
          aria-pressed={compare}
          className="my-2"
          onClick={() => {
            comparing = !compare;
            setCompare(!compare);
          }}
        >
          Compare measures
        </Button>
      )}
      <p className="whitespace-pre-wrap break-words">
        {ingredients.map(({ text, aside }, index) => (
          <Fragment key={index}>{index > 0 && '\n'}{text}<Aside>{aside}</Aside></Fragment>
        ))}
      </p>
      {list && (
        <Button variant="outline" className="mt-4" onClick={() => void copyList()}>
          <ClipboardList />
          Copy shopping list
        </Button>
      )}
    </>
  );
  const methodBody = (
    <>
      {methodNote && <p className="pb-2 text-muted-foreground">{methodNote}</p>}
      <p className="whitespace-pre-wrap break-words">{recipe.instructions}</p>
    </>
  );

  return (
    <>
      {chips.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {chips.map((chip, index) => (
            <li key={index} className="min-w-0">
              <Badge variant="secondary" className="break-all">
                <NameLink config={listed} id={recipe.id} from={chip.from} value={chip.value}>{chip.text}</NameLink>
              </Badge>
            </li>
          ))}
        </ul>
      )}
      {facts && <p className="text-sm text-muted-foreground">{facts}</p>}
      <RecipeBooks recipeId={recipe.id} owner={owner} />
      <CookMode recipe={recipe} scaled={ingredients} note={methodNote} reminder={latestNote(cooks.list ?? [])} />
      <MadeIt cooks={cooks} />
      {recipe.description && (
        <DetailSection label="Description">
          <p className="whitespace-pre-wrap">{recipe.description}</p>
        </DetailSection>
      )}
      {recipe.ingredients && (folds(recipe.ingredients) ? (
        <Fold title="Ingredients" line={counted(shoppingList(recipe.ingredients.split('\n')).split('\n').filter(Boolean).length, 'item')} {...fold('ingredients')} level={4}>
          <div className="text-sm">{ingredientsBody}</div>
        </Fold>
      ) : (
        <DetailSection label="Ingredients">{ingredientsBody}</DetailSection>
      ))}
      {recipe.instructions && (folds(recipe.instructions) ? (
        <Fold title="Instructions" line={counted(cookSteps(recipe.instructions).length, 'step')} {...fold('method')} level={4}>
          <div className="text-sm">{methodBody}</div>
        </Fold>
      ) : (
        <DetailSection label="Instructions">{methodBody}</DetailSection>
      ))}
    </>
  );
}
