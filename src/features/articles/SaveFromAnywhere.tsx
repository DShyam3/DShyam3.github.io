import { useState } from 'react';
import { Bookmark } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { sharingAddress } from '@/collections/shared-address';

/** How to save the page being read in another tab or app, shown once while adding by hand. */
export function SaveFromAnywhere() {
  const address = sharingAddress('/articles');
  const [copied, setCopied] = useState<'' | 'Copied' | 'Could not copy'>('');
  const bookmarklet = `javascript:void(window.open(${JSON.stringify(address)}+encodeURIComponent(location.href)))`;
  return (
    <details className="text-sm">
      <summary className="flex min-h-11 w-fit cursor-pointer items-center rounded-md text-muted-foreground underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        Save from any tab or app
      </summary>
      <div className="space-y-4 pb-2">
        <div className="space-y-2">
          <h3 className="font-medium">iPhone and iPad</h3>
          <ol className="list-decimal space-y-1 pl-5">
            <li>In the Shortcuts app, make a new shortcut called Save to Articles.</li>
            <li>In its details, turn on Show in Share Sheet, and accept only URLs.</li>
            <li>Add the action Open URLs. Paste this address in it, then add Shortcut Input straight after.</li>
          </ol>
          <p className="break-all rounded-md bg-muted px-3 py-2 font-mono text-xs">{address}</p>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => void Promise.resolve(navigator.clipboard?.writeText(address) ?? Promise.reject())
                .then(() => setCopied('Copied'), () => setCopied('Could not copy'))}
            >
              Copy address
            </Button>
            <span role="status">{copied}</span>
          </div>
          <p className="text-muted-foreground">Then on any page: Share, Save to Articles.</p>
        </div>
        <div className="space-y-2">
          <h3 className="font-medium">Computer</h3>
          <p>Drag this to your bookmarks bar, and press it on any page.</p>
          {/* Set by hand: React refuses a javascript: address, and this one is only ever dragged. */}
          <a
            tabIndex={-1}
            ref={(link) => link?.setAttribute('href', bookmarklet)}
            onClick={(event) => event.preventDefault()}
            className="inline-flex min-h-11 cursor-grab items-center gap-2 rounded-full border border-border px-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Bookmark aria-hidden="true" className="h-4 w-4" />
            Save to Articles
          </a>
        </div>
      </div>
    </details>
  );
}
