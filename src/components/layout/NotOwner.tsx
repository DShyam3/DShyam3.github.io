import { Link, Navigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import { ErrorScreen } from './ErrorScreen';
import { PageLoader } from './PageLoader';

/** What an owner's page shows anyone else: Home, unless the owner check itself could not be made. */
export function NotOwner() {
  const { ownerCheck, recheckOwner } = useAuth();
  if (ownerCheck === 'answered') return <Navigate to="/" replace />;
  if (ownerCheck === 'retrying') return <PageLoader />;
  return (
    <ErrorScreen
      title="Could not check that this is you."
      message="You are still signed in. Check your connection and try again."
    >
      <Button variant="outline" onClick={recheckOwner}>Try again</Button>
      <Button variant="ghost" asChild>
        <Link to="/">Back to home</Link>
      </Button>
    </ErrorScreen>
  );
}
