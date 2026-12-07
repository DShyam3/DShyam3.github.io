import { useEffect, useState } from 'react';
import { formatCooldownRemaining } from '@/hooks/useCooldown';

interface CooldownCountdownProps {
  until: number;
  prefix?: string;
}

/**
 * Live countdown to a cooldown's end timestamp. Kept as a leaf component so
 * its 1-second tick does not re-render the surrounding page or surface.
 */
export function CooldownCountdown({ until, prefix = 'Sync in ' }: CooldownCountdownProps) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [until]);

  return (
    <span className="tabular-nums">
      {prefix}
      {formatCooldownRemaining(until - now)}
    </span>
  );
}
