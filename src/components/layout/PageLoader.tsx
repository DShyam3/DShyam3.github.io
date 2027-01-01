import { AsciiArt } from '@/components/ui/ascii-art';

/** Full-page wait for a route whose code or data is still on its way. */
export const PageLoader = () => (
  <div role="status" className="flex min-h-screen items-center justify-center bg-background">
    <AsciiArt name="ship" className="ascii-bob" />
    <span className="sr-only">Loading</span>
  </div>
);
