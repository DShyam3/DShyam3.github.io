import { useEffect, useRef } from 'react';
import { useNavigate, type NavigateFunction } from 'react-router-dom';
import type { TitleRef } from './title-ref';

/**
 * Keeps the open title in the address as `?title=movie-12`, so Back (a phone's
 * back swipe included) closes the detail view instead of leaving the page,
 * and a reload or a link reopens it when the page draws that title's card.
 *
 * Opening pushes one history entry; opening another title from there
 * replaces it, so Back never steps through every title looked at. Closing
 * from the view pops the entry it pushed, or drops the parameter from an
 * entry it did not push (a link, or one from before a reload).
 */
const PARAM = 'title';

export const titleSlug = (item: TitleRef) =>
  `${item.category === 'Movies' ? 'movie' : item.category === 'TV Shows' ? 'tv' : 'upcoming'}-${item.id}`;

/** The one mounted view answering the address: two cards for one title must not both open. */
let owner: string | null = null;
/** A leave already queued for this title: closing and unmounting in one commit leave once. */
let leaving: string | null = null;
/**
 * History positions this page pushed a title onto. After a reload an entry's
 * state survives but its page does not, so going back to it would load the
 * whole site again; such an entry is replaced instead.
 */
const pushedHere = new Set<number>();
/** The entry whose `?title=` the views mounted with it have already answered. */
let answeredEntry: number | null = null;
let answering = false;
let listening = false;

const titleInAddress = () => new URLSearchParams(window.location.search).get(PARAM);
const historyState = () => window.history.state as { idx?: number; usr?: { titleDetail?: string } } | null;
const entryIndex = () => historyState()?.idx ?? -1;
const pushedFor = (slug: string | null) =>
  slug !== null && historyState()?.usr?.titleDetail === slug && pushedHere.has(entryIndex());

function addressWithTitle(slug: string | null) {
  const params = new URLSearchParams(window.location.search);
  if (slug) params.set(PARAM, slug);
  else params.delete(PARAM);
  const search = params.toString();
  return { pathname: window.location.pathname, search: search ? `?${search}` : '', hash: window.location.hash };
}

/**
 * Takes the title out of the address on the next task, not now: a title
 * opened in the same commit (the inspector handing over to another view,
 * an effect re-run) has its entry and its owner by then, and is left alone.
 */
function leaveTitle(slug: string, navigate: NavigateFunction) {
  if (leaving === slug) return;
  leaving = slug;
  window.setTimeout(() => {
    leaving = null;
    if (titleInAddress() !== slug || owner !== null) return;
    if (pushedFor(slug)) navigate(-1);
    else navigate(addressWithTitle(null), { replace: true });
  }, 0);
}

/**
 * Closes the address's question once the views mounted with the page have
 * had their turn: a card drawn later (more of the list, another shelf) does
 * not open itself, and a title no view could show leaves the address.
 */
function answerAddress(navigate: NavigateFunction) {
  if (answering) return;
  answering = true;
  window.setTimeout(() => {
    answering = false;
    answeredEntry = entryIndex();
    if (owner === null && titleInAddress() !== null) navigate(addressWithTitle(null), { replace: true });
  }, 0);
}

export function useTitleInAddress(
  item: TitleRef,
  instanceId: string,
  open: boolean,
  onOpenChange: (open: boolean) => void,
) {
  const slug = titleSlug(item);
  const navigate = useNavigate();
  // Its identity follows the pathname; the effects below must not re-run on it.
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;
  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;

  // A link, reload or return to this entry that names this title opens it, in the first view mounted for it.
  useEffect(() => {
    if (!listening) {
      listening = true;
      // Back or Forward onto an entry asks its question again: the page mounting there reopens its title.
      window.addEventListener('popstate', () => { answeredEntry = null; });
    }
    if (answeredEntry !== entryIndex()) {
      if (owner === null && titleInAddress() === slug) {
        owner = instanceId;
        onOpenChangeRef.current(true);
      }
      answerAddress(navigateRef.current);
    }
    return () => {
      if (owner === instanceId) owner = null;
    };
  }, [slug, instanceId]);

  useEffect(() => {
    if (!open) return;
    owner = instanceId;
    const current = titleInAddress();
    if (current !== slug) {
      const replace = current !== null;
      const ours = !replace || pushedFor(current);
      navigateRef.current(addressWithTitle(slug), { replace, state: ours ? { titleDetail: slug } : undefined });
      if (ours) pushedHere.add(entryIndex());
      answeredEntry = entryIndex();
    }
    // Back (or forward) to an entry without this title closes it.
    const onPop = () => {
      if (titleInAddress() !== slug) onOpenChangeRef.current(false);
    };
    window.addEventListener('popstate', onPop);
    // Closed, unmounted, or showing another title: this one leaves the address.
    return () => {
      window.removeEventListener('popstate', onPop);
      if (owner === instanceId) owner = null;
      leaveTitle(slug, navigateRef.current);
    };
  }, [open, slug, instanceId]);
}
