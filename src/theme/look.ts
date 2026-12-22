/** The sections drawn as white cards (cards.css). The rest of the site follows Finance. */
const CARD_LOOK = /^\/finance(\/|$)/;

/**
 * Puts a page's look on <html>, so the dialogs and menus that portal to <body>
 * match it. App.tsx calls it on every change of page.
 */
export function applyLook(pathname: string): void {
  if (CARD_LOOK.test(pathname)) document.documentElement.dataset.look = 'cards';
  else delete document.documentElement.dataset.look;
}
