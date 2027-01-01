# Portable App Starter Template

For how it should look, and which pieces to use, see [Adding something new](../../../DESIGN_SYSTEM.md#adding-something-new).

Develop any standalone page and drop it into the suite in three steps:

1. **Copy this template** to `src/features/<your-app>/<YourApp>Page.tsx`.
2. **Write what it does and what is next** in `docs/<your-app>/FEATURES.md` and `PLAN.md`, and add it to the table in `docs/README.md`. Use the app's `id` as both folder names.
3. **Register it once** in `src/apps/portable.tsx`:

```tsx
import { lazy } from 'react';
import { Compass } from '@/components/ui/icons';
import { definePortableApp } from './types';

const MyApp = lazy(() => import('@/features/my-app/MyAppPage'));

export const PORTABLE_APPS = [
  definePortableApp({
    id: 'my-app',
    basePath: '/my-app',
    name: 'My App',
    tagline: 'Short Subtitle',
    description: 'One-sentence description for browser tab and link previews.',
    icon: Compass,
    group: 'app',
    accentHsl: '216 40% 39%', // Optional: a map ink from src/index.css (raw HSL channels), never a bright one
    element: <MyApp />,
  }),
];
```

### What happens automatically
- **Routing**: Mounted at `basePath` (open `/my-app?standalone=1` to launch with the sidebar collapsed).
- **Shell**: Wrapped in `<AppShell>` (Header, Apps sidebar, scrollable middle card, Footer). Set `wrapInShell: false` if your page renders its own `<AppShell>` with a custom `toolbar` or `layout="workspace"`.
- **Navigation**: Added to the desktop sidebar, mobile App Switcher, and `⌘K` Command Palette with its icon and accent colour.
- **Metadata & Isolation**: Gets its own browser tab title, Open Graph description, and `RouteErrorBoundary` isolation.
