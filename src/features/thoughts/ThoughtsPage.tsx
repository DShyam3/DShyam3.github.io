import { useParams } from 'react-router-dom';
import { CollectionPage } from '@/collections/components/CollectionPage';
import { ThoughtPage } from './ThoughtPage';
import { thoughtsCollection } from './thoughts';

/** The list, or the piece the rest of the address names. */
const Thoughts = () => {
  const slug = useParams()['*']?.replace(/\/$/, '');
  return slug ? <ThoughtPage key={slug} slug={slug} /> : <CollectionPage config={thoughtsCollection} />;
};

export default Thoughts;
