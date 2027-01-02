import { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Experience, Education } from '@/hooks/useResume';
import { differs, useAskToDiscard } from '@/hooks/useAskToDiscard';
import { useSaveOnce } from './useSaveOnce';

/** The fixed vocabulary, so two roles never read as 'Intern' and 'Internship'. */
const EMPLOYMENT_TYPES = ['Full-time', 'Part-time', 'Contract', 'Internship', 'Freelance'] as const;

interface ExperienceDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (data: Omit<Experience, 'id'>) => Promise<void>;
  initialData?: Experience;
}

export function ExperienceDialog({ open, onOpenChange, onSave, initialData }: ExperienceDialogProps) {
  const [formData, setFormData] = useState<Omit<Experience, 'id'>>({
    title: '',
    company: '',
    location: '',
    start_date: '',
    end_date: '',
    logo_url: '',
    description: '',
    employment_type: '',
    order: 0,
  });

  useEffect(() => {
    if (initialData) {
      const { id, ...rest } = initialData;
      setFormData(rest);
    } else {
      setFormData({
        title: '',
        company: '',
        location: '',
        start_date: '',
        end_date: '',
        logo_url: '',
        description: '',
        employment_type: '',
        order: 0,
      });
    }
  }, [initialData, open]);

  const [saving, save] = useSaveOnce(open, async () => {
    await onSave(formData);
    onOpenChange(false);
  });
  const [requestClose, discardDialog] = useAskToDiscard(saving, differs(formData, initialData), () => onOpenChange(false));

  return (
    <>
    <Dialog open={open} onOpenChange={next => { if (!next) requestClose(); }}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>{initialData ? 'Edit Experience' : 'Add Experience'}</DialogTitle>
        </DialogHeader>
        <form onSubmit={e => { e.preventDefault(); void save(); }} className="space-y-4 py-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">Job Title</label>
              <Input value={formData.title} onChange={e => setFormData({ ...formData, title: e.target.value })} required />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Company</label>
              <Input value={formData.company} onChange={e => setFormData({ ...formData, company: e.target.value })} required />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">Location</label>
              <Input value={formData.location} onChange={e => setFormData({ ...formData, location: e.target.value })} />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Employment Type</label>
              <Select
                value={formData.employment_type || ''}
                onValueChange={value => setFormData({ ...formData, employment_type: value })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="e.g. Full-time" />
                </SelectTrigger>
                <SelectContent>
                  {EMPLOYMENT_TYPES.map(type => (
                    <SelectItem key={type} value={type}>{type}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">Start Date</label>
              <Input value={formData.start_date} onChange={e => setFormData({ ...formData, start_date: e.target.value })} placeholder="e.g. Sep 2021" />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">End Date</label>
              <Input value={formData.end_date} onChange={e => setFormData({ ...formData, end_date: e.target.value })} placeholder="e.g. Present" />
            </div>
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium">Logo URL</label>
            <Input value={formData.logo_url} onChange={e => setFormData({ ...formData, logo_url: e.target.value })} placeholder="https://..." />
          </div>
          <div className="space-y-2">
            <label htmlFor="experience-description" className="text-sm font-medium">What I did (optional)</label>
            <p id="experience-description-note" className="text-xs text-muted-foreground">Two or three lines. Everyone who visits the site can read them.</p>
            <Textarea id="experience-description" aria-describedby="experience-description-note" value={formData.description ?? ''} onChange={e => setFormData({ ...formData, description: e.target.value })} className="min-h-[100px]" />
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium">Display Order</label>
            <Input type="number" value={formData.order} onChange={e => setFormData({ ...formData, order: parseInt(e.target.value) || 0 })} />
          </div>
          <DialogFooter>
            <Button type="submit" className="w-full rounded-lg" disabled={saving}>{saving ? 'Saving…' : 'Save Changes'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
    {discardDialog}
    </>
  );
}

interface EducationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (data: Omit<Education, 'id'>) => Promise<void>;
  initialData?: Education;
}

export function EducationDialog({ open, onOpenChange, onSave, initialData }: EducationDialogProps) {
  const [formData, setFormData] = useState<Omit<Education, 'id'>>({
    degree: '',
    school: '',
    location: '',
    start_date: '',
    end_date: '',
    logo_url: '',
    order: 0,
  });

  useEffect(() => {
    if (initialData) {
      const { id, ...rest } = initialData;
      setFormData(rest);
    } else {
      setFormData({
        degree: '',
        school: '',
        location: '',
        start_date: '',
        end_date: '',
        logo_url: '',
        order: 0,
      });
    }
  }, [initialData, open]);

  const [saving, save] = useSaveOnce(open, async () => {
    await onSave(formData);
    onOpenChange(false);
  });
  const [requestClose, discardDialog] = useAskToDiscard(saving, differs(formData, initialData), () => onOpenChange(false));

  return (
    <>
    <Dialog open={open} onOpenChange={next => { if (!next) requestClose(); }}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>{initialData ? 'Edit Education' : 'Add Education'}</DialogTitle>
        </DialogHeader>
        <form onSubmit={e => { e.preventDefault(); void save(); }} className="space-y-4 py-4">
          <div className="space-y-2">
            <label className="text-sm font-medium">Degree / Certification</label>
            <Input value={formData.degree} onChange={e => setFormData({ ...formData, degree: e.target.value })} required />
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium">School / University</label>
            <Input value={formData.school} onChange={e => setFormData({ ...formData, school: e.target.value })} required />
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium">Location</label>
            <Input value={formData.location ?? ''} onChange={e => setFormData({ ...formData, location: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">Start Date</label>
              <Input value={formData.start_date} onChange={e => setFormData({ ...formData, start_date: e.target.value })} />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">End Date</label>
              <Input value={formData.end_date} onChange={e => setFormData({ ...formData, end_date: e.target.value })} />
            </div>
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium">Logo URL</label>
            <Input value={formData.logo_url} onChange={e => setFormData({ ...formData, logo_url: e.target.value })} />
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium">Display Order</label>
            <Input type="number" value={formData.order} onChange={e => setFormData({ ...formData, order: parseInt(e.target.value) || 0 })} />
          </div>
          <DialogFooter>
            <Button type="submit" className="w-full rounded-lg" disabled={saving}>{saving ? 'Saving…' : 'Save Changes'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
    {discardDialog}
    </>
  );
}
