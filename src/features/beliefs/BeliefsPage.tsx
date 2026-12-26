import { CollectionPage } from '@/collections/components/CollectionPage';
import { NotOwner } from '@/components/layout/NotOwner';
import { useAuth } from '@/contexts/AuthContext';
import { beliefsCollection } from './beliefs';
import { PublicBeliefs } from './PublicBeliefs';
import { useBeliefsView } from './useBeliefsView';

export default function Beliefs() {
  const { isAdmin, isAuthLoading, ownerCheck, mfaRequired } = useAuth();
  const [view] = useBeliefsView();
  if (isAuthLoading) return null;
  // Could not check who this is, or a code is still to come: not a visitor, who is asked for neither.
  if (!isAdmin && (ownerCheck !== 'answered' || mfaRequired)) return <NotOwner />;
  if (!isAdmin || view === 'visitor') return <PublicBeliefs owner={isAdmin} />;
  return <CollectionPage config={beliefsCollection} />;
}
