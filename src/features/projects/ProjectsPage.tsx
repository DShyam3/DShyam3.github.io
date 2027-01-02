import { useParams } from 'react-router-dom';
import { CollectionPage } from '@/collections/components/CollectionPage';
import { ProjectPage } from './ProjectPage';
import { projectsCollection } from './projects';

/** The list, or the project the rest of the address names. */
const Projects = () => {
  const slug = useParams()['*']?.replace(/\/$/, '').toLowerCase();
  return slug ? <ProjectPage key={slug} slug={slug} /> : <CollectionPage config={projectsCollection} />;
};

export default Projects;
