import { Fragment } from 'react';
import { FolderGit2 } from '@/components/ui/icons';
import { DetailSection } from '@/components/cards/CardDetailDialog';
import { uploadPhoto } from '@/lib/storage';
import { NameLink } from '@/collections/components/NameLink';
import type { CollectionConfig, CollectionRow } from '@/collections/types';

export interface ProjectRow extends CollectionRow {
  title: string;
  status: string;
  summary: string | null;
  url: string | null;
  image: string | null;
  skills: string | null;
  created_at: string;
}

/** Single source of truth for the statuses: filter, form select and card badge. */
const STATUSES = [
  { key: 'done', label: 'Done' },
  { key: 'in-progress', label: 'In progress' },
  { key: 'planned', label: 'Planned' },
];

const labelFor = (key: string) => STATUSES.find((s) => s.key === key)?.label ?? key;

// What is being built now leads, then the finished, then the planned.
const STATUS_ORDER = ['in-progress', 'done', 'planned'];

/**
 * Skills are typed as one comma-separated line, because the generated form
 * has no list field. Blank entries and stray spaces are dropped.
 */
const skillList = (skills: string | null): string[] =>
  (skills ?? '')
    .split(',')
    .map((skill) => skill.trim())
    .filter(Boolean);

/** Things built, being built, and planned. */
export const projectsCollection: CollectionConfig<ProjectRow> = {
  table: 'projects',
  columns: 'id, title, status, summary, url, image, skills, created_at',
  path: '/projects',
  title: 'Projects',
  subtitle: 'Built, building and planned',
  noun: { singular: 'Project', plural: 'Projects' },

  searchFields: ['title', 'summary', 'skills'],

  facets: [{ key: 'status', field: 'status', options: STATUSES }],

  // One order, so no sort control.
  sortOptions: [
    { key: 'building', label: 'Building first', compare: (a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status) },
  ],

  card: {
    variant: 'media',
    // Screenshots and photographs of the thing, wider than tall.
    aspect: '16 / 9',
    fallbackIcon: FolderGit2,
    title: (project) => project.title,
    image: (project) => project.image ?? undefined,
    // The detail dialog's title links out; the card itself opens the detail.
    href: (project) => project.url ?? undefined,
    excerpt: (project) => project.summary ?? undefined,
    badge: (project) => labelFor(project.status),
  },

  uploadFile: uploadPhoto,

  fields: [
    { name: 'title', label: 'Title', type: 'text', required: true },
    { name: 'status', label: 'Status', type: 'select', defaultValue: 'in-progress' },
    {
      name: 'summary',
      label: 'Summary',
      type: 'textarea',
      rows: 4,
      placeholder: 'What it is and what it does',
    },
    { name: 'url', label: 'Link (optional)', type: 'url', placeholder: 'https://' },
    {
      name: 'skills',
      label: 'Skills',
      type: 'text',
      placeholder: 'TypeScript, React, Postgres',
    },
    { name: 'image', label: 'Image', type: 'image' },
  ],

  detailBadge: (project) => (
    <NameLink config={projectsCollection} id={project.id} from="status" value={project.status}>{labelFor(project.status)}</NameLink>
  ),

  renderDetail: (project) => {
    const skills = skillList(project.skills);
    return (
      <>
        {project.summary && (
          <DetailSection label="About">
            <p className="whitespace-pre-wrap">{project.summary}</p>
          </DetailSection>
        )}
        {skills.length > 0 && (
          <DetailSection label="Skills">
            <p className="[overflow-wrap:anywhere]">
              {skills.map((skill, index) => (
                <Fragment key={index}>{index > 0 && ' · '}<NameLink config={projectsCollection} id={project.id} from="skills" value={skill} /></Fragment>
              ))}
            </p>
          </DetailSection>
        )}
      </>
    );
  },
};
