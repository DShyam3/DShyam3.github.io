import { lazy, type ComponentProps } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { INCOME_PATH, isOldIncomePath } from './paths';

const IncomePage = lazy(() => import('./IncomePage'));
const TaxIncomeSurface = lazy(() => import('../../surfaces/TaxIncomeSurface'));

/**
 * The Tax & Pay section's chunk. Renders the Income & tax page everywhere
 * under /finance/income, and the old surface only under OLD_INCOME_PATH, kept
 * until the new page does everything it did.
 */
export default function IncomeEntry(props: ComponentProps<typeof TaxIncomeSurface>) {
  const { pathname } = useLocation();
  if (!isOldIncomePath(pathname)) {
    return <IncomePage onMoreSettings={() => props.setIsSettingsOpen(true)} />;
  }
  return (
    <>
      <Link
        to={INCOME_PATH}
        className="mb-4 flex min-h-11 items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 text-sm text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span>This is the old page, kept until the new one does everything it did.</span>
        <span className="shrink-0 font-bold text-primary">New page →</span>
      </Link>
      <TaxIncomeSurface {...props} />
    </>
  );
}
