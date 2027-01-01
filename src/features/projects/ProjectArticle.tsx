import { Fragment, type ReactNode } from 'react';
import { PageImage, Paragraphs, RecordHeading } from '@/collections/components/record-page-parts';
import { DetailSection } from '@/components/cards/CardDetailDialog';
import { ExternalLink } from '@/components/ui/icons';
import { Badge } from '@/components/ui/badge';
import { safeHref } from '@/lib/safe-url';
import { ProjectPictures } from './ProjectPictures';
import type { ProjectRow } from './projects';

/** A section's name, as a heading, beside its words once there is room for two columns. */
const SECTION = 'space-y-2 [&>h4]:text-base [&>h4]:font-bold [&>h4]:leading-7 [&>h4]:text-foreground border-t border-border/50 pt-4 sm:grid sm:grid-cols-4 sm:gap-4 sm:space-y-0 sm:[&>div]:col-span-3';

/** A project on its own page. Every part past the title and summary appears only if there is something in it. */
export function ProjectArticle({ project, status, skills, canEdit }: {
  project: ProjectRow;
  status: ReactNode;
  skills: ReactNode[];
  canEdit: boolean;
}) {
  const link = safeHref(project.url ?? undefined);
  const written = [
    ['Problem', project.problem],
    ['Approach', project.approach],
    ['Made of', project.made_of],
    ['What I learned', project.learned],
  ] as const;

  return (
    <div className="space-y-8">
      {project.image && <PageImage src={project.image} alt="" canEdit={canEdit} className="aspect-video object-cover" />}
      <header className="space-y-4">
        <RecordHeading>{project.title}</RecordHeading>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <Badge variant="secondary">{status}</Badge>
          {link && (
            <a
              href={link}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 min-w-0 items-center gap-2 rounded text-sm underline decoration-border underline-offset-4 [overflow-wrap:anywhere] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {link.replace(/^(https?:\/\/(www\.)?|mailto:)/, '').replace(/\/$/, '')}
              <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
            </a>
          )}
        </div>
        {project.summary && <p className="max-w-prose whitespace-pre-wrap text-lg leading-8 [overflow-wrap:anywhere]">{project.summary}</p>}
      </header>
      {written.map(([label, text]) => text && (
        <DetailSection key={label} label={label} className={SECTION}><Paragraphs text={text} /></DetailSection>
      ))}
      <ProjectPictures projectId={project.id} title={project.title} canEdit={canEdit} />
      {skills.length > 0 && (
        <DetailSection label="Skills" className={SECTION}>
          <p className="text-base leading-7 [overflow-wrap:anywhere]">
            {skills.map((skill, index) => <Fragment key={index}>{index > 0 && ' · '}{skill}</Fragment>)}
          </p>
        </DetailSection>
      )}
    </div>
  );
}
