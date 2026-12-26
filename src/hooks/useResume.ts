import { useMemo } from 'react';
import { useSupabaseTable, type TableReadOptions } from './useSupabaseTable';

export interface Experience {
  id: string;
  title: string;
  company: string;
  location: string;
  start_date: string;
  end_date: string;
  logo_url: string;
  description?: string;
  /** How the role was held -- 'Full-time', 'Contract', 'Internship', ... */
  employment_type?: string;
  order: number;
}

export interface Education {
  id: string;
  degree: string;
  school: string;
  /** Optional, unlike experience: the school name usually carries the city. */
  location?: string;
  start_date: string;
  end_date: string;
  logo_url: string;
  order: number;
}

/** The `metadata` JSON column holds everything but the key and the order. */
type ExperienceMetadata = Omit<Experience, 'id' | 'order'>;
type EducationMetadata = Omit<Education, 'id' | 'order'>;

// Internal type for the database row
interface SiteContentRow {
  key: string;
  section: string;
  metadata: Partial<ExperienceMetadata> | Partial<EducationMetadata>;
  content: string;
  order: number;
}

/** The `site_content` reads behind the resume, exported for the background warm-up. */
export const EXPERIENCE_READ: TableReadOptions = {
  filter: { column: 'section', value: 'experience' },
  orderBy: { column: 'order', ascending: true },
};
export const EDUCATION_READ: TableReadOptions = {
  filter: { column: 'section', value: 'education' },
  orderBy: { column: 'order', ascending: true },
};

export function useExperience() {
  const { data, loading, error, addItem, removeItem, updateItem } = useSupabaseTable<SiteContentRow>('site_content', {
    ...EXPERIENCE_READ,
    primaryKey: 'key'
  });
  
  const mappedData = useMemo<Experience[]>(() => data.map(row => ({
    id: row.key,
    order: row.order,
    ...(row.metadata as ExperienceMetadata)
  })), [data]);

  return {
    experience: mappedData,
    loading,
    error,
    addExperience: (exp: Omit<Experience, 'id'>) => {
      const { order, ...metadata } = exp;
      // Generate a key for experience
      const key = `exp_${crypto.randomUUID()}`;
      return addItem({ key, section: 'experience', metadata, order, content: '' });
    },
    removeExperience: removeItem,
    updateExperience: (key: string, updates: Partial<Experience>) => {
      const existing = data.find(r => r.key === key)?.metadata;
      const { order, ...metadataUpdates } = updates;
      // A cached row can still hold payroll names, which the public table refuses (finance_payroll_names).
      const { aliases, ...metadata } = { ...existing, ...metadataUpdates } as Partial<ExperienceMetadata> & { aliases?: unknown };
      return updateItem({ id: key, updates: { ...(order !== undefined ? { order } : {}), metadata } });
    },
  };
}

export function useEducation() {
  const { data, loading, error, addItem, removeItem, updateItem } = useSupabaseTable<SiteContentRow>('site_content', {
    ...EDUCATION_READ,
    primaryKey: 'key'
  });
  
  const mappedData = useMemo<Education[]>(() => data.map(row => ({
    id: row.key,
    order: row.order,
    ...(row.metadata as EducationMetadata)
  })), [data]);

  return {
    education: mappedData,
    loading,
    error,
    addEducation: (edu: Omit<Education, 'id'>) => {
      const { order, ...metadata } = edu;
      // Generate a key for education
      const key = `edu_${crypto.randomUUID()}`;
      return addItem({ key, section: 'education', metadata, order, content: '' });
    },
    removeEducation: removeItem,
    updateEducation: (key: string, updates: Partial<Education>) => {
      const existing = data.find(r => r.key === key)?.metadata;
      const { order, ...metadataUpdates } = updates;
      return updateItem({ id: key, updates: { ...(order !== undefined ? { order } : {}), metadata: { ...existing, ...metadataUpdates } } });
    },
  };
}
