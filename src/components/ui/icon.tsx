import * as React from 'react';
import { Compass, type IconComponent, type IconProps } from '@/components/ui/icons';
import { ALL_APP_MANIFESTS } from '@/apps/useActiveApp';
import { cn } from '@/lib/utils';

export interface AppIconProps extends Omit<IconProps, 'ref'> {
  icon: IconComponent;
}

/** An icon chosen at run time, such as a section's own from its app manifest. */
export const AppIcon = React.forwardRef<SVGSVGElement, AppIconProps>(
  ({ icon: Icon, className, ...props }, ref) => (
    <Icon ref={ref} className={cn('transition-[transform,color] duration-150 ease-out', className)} {...props} />
  ),
);
AppIcon.displayName = 'AppIcon';

/**
 * Section icons derived from `ALL_APP_MANIFESTS`, so adding an app to the
 * registry automatically wires its icon everywhere.
 */
export const SECTION_ICONS: Record<string, IconComponent> = Object.fromEntries(
  ALL_APP_MANIFESTS.map((app) => [app.basePath, app.icon]),
);

export function getSectionIcon(path: string): IconComponent {
  return SECTION_ICONS[path] ?? Compass;
}
