import { CollectionPage } from '@/collections/components/CollectionPage';
import { inventoryCollection } from './inventory';
import { usePrivateDetails } from './usePrivateDetails';
import './catalogue.css';

const Inventory = () => <CollectionPage config={inventoryCollection} details={usePrivateDetails()} />;

export default Inventory;
