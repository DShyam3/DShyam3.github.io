import { ArrowDown, History, MapPin, Image as ImageIcon } from '@/components/ui/icons';
import { DetailSection } from '@/components/cards/CardDetailDialog';
import { uploadPhoto } from '@/lib/storage';
import { saveCameraDetails } from './camera-details';
import { CameraDetails } from './CameraDetails';
import { PhotoViewer } from './PhotoViewer';
import { newestFirst, oldestFirst } from './sorting';
import { NameLink } from '@/collections/components/NameLink';
import type { CollectionConfig, CollectionRow } from '@/collections/types';

export interface PhotoRow extends CollectionRow {
  image_url: string;
  caption: string | null;
  location: string | null;
  photographer: string | null;
  description: string | null;
  created_at: string;
}

/**
 * The card carries the three things you can see from the wall -- the photo,
 * where it was taken and who took it -- and the dialog adds the description,
 * which is the one thing worth reading rather than glancing at.
 *
 * The only collection whose add flow uploads a file rather than taking a URL,
 * hence the `file` field type and `uploadFile`. The image goes to the `photos`
 * storage bucket and the returned public URL is what lands in the column.
 *
 * No facets: the table has no category column.
 */
export const photosCollection: CollectionConfig<PhotoRow> = {
  table: 'photos',
  columns: 'id, image_url, caption, location, photographer, description, created_at',
  path: '/photos',
  title: 'Photos',
  subtitle: 'My moments',
  noun: { singular: 'Photo', plural: 'Photos' },

  searchFields: ['caption', 'location', 'photographer', 'description'],

  facets: [],

  // The owner's page adds "Date taken" (PhotosPage): visitors may not read it.
  sortOptions: [
    { key: 'newest', label: 'Newest first', icon: ArrowDown, compare: newestFirst },
    { key: 'oldest', label: 'Oldest first', icon: History, compare: oldestFirst },
  ],

  card: {
    variant: 'media',
    imageFit: 'contain',
    // Square crop suits a mixed photo set.
    aspect: '1 / 1',
    fallbackIcon: ImageIcon,
    // The photograph is the content here, so the dialog shows it large and
    // offers it as a download rather than treating it as a cover image.
    imageIsContent: true,
    title: (photo) => photo.caption ?? 'Untitled',
    subtitle: (photo) => photo.location ?? undefined,
    excerpt: (photo) => (photo.photographer ? `by ${photo.photographer}` : undefined),
    image: (photo) => photo.image_url,
  },

  fields: [
    {
      name: 'image_url',
      label: 'Image',
      type: 'file',
      required: true,
      multiple: true,
      accept: 'image/jpeg,image/png,image/webp,image/gif,image/heic,.heic,.heif',
      maxBytes: 50 * 1024 * 1024,
      placeholder: 'JPEG, PNG, WebP, GIF or HEIC up to 50MB',
    },
    {
      name: 'caption',
      label: 'Caption',
      type: 'text',
      singleOnly: true,
      placeholder: 'Describe this moment...',
    },
    {
      name: 'location',
      label: 'Location',
      type: 'text',
      placeholder: 'Where was this taken?',
    },
    {
      name: 'photographer',
      label: 'Photographer',
      type: 'text',
      placeholder: 'Leave blank if you took it',
    },
    {
      name: 'description',
      label: 'Description',
      type: 'textarea',
      singleOnly: true,
      rows: 4,
      placeholder: 'What was happening, why it was worth taking...',
    },
  ],

  uploadFile: async (file) => {
    const url = await uploadPhoto(file, true);
    await saveCameraDetails(file, url);
    return url;
  },

  viewPicture: (photo, shown, canEdit, onClose) => (
    <PhotoViewer photo={photo} shown={shown} canEdit={canEdit} onClose={onClose} />
  ),

  renderDetail: (photo) => (
    <>
      {photo.description && (
        <DetailSection label="About">
          <p className="whitespace-pre-wrap leading-relaxed">{photo.description}</p>
        </DetailSection>
      )}
      {photo.location && (
        <DetailSection label="Location">
          <p className="flex items-center gap-2">
            <MapPin className="h-3.5 w-3.5" />
            <NameLink config={photosCollection} id={photo.id} from="location" value={photo.location} />
          </p>
        </DetailSection>
      )}
      {photo.photographer && (
        <DetailSection label="Photographer">{photo.photographer}</DetailSection>
      )}
      <CameraDetails imageUrl={photo.image_url} />
    </>
  ),
};
