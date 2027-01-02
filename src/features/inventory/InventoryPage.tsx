import { useMemo } from 'react';
import { CollectionPage } from '@/collections/components/CollectionPage';
import { inventoryCollection } from './inventory';
import { kitView } from './kits';
import { useKits } from './useKits';
import { usePrivateDetails } from './usePrivateDetails';
import './catalogue.css';

const Inventory = () => {
  const { kit } = useKits();
  const config = useMemo(() => (kit ? kitView(inventoryCollection, kit) : inventoryCollection), [kit]);
  return <CollectionPage config={config} details={usePrivateDetails()} />;
};

export default Inventory;
