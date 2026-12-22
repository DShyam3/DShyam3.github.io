import React, { useState } from 'react';
import { useToast } from '@/hooks/use-toast';
import { useDeleteConfirm } from '@/hooks/useDeleteConfirm';
import { useFinanceData } from '../FinanceDataContext';
import { Button } from '@/components/ui/button';
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { PillCardContent } from '@/components/ui/pill-card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Membership } from '@/features/finance/finance-types';
import { formatGBP } from '@/features/finance/utils/calculations';
import { Edit2, Plus, Trash2 } from 'lucide-react';

export default function MembershipsSection() {
  const { toast } = useToast();
  const { askDelete, deleteDialog } = useDeleteConfirm();
  const {
    bankAccounts,
    creditScores,
    memberships,
    saveDataToSupabase,
    setMemberships,
  } = useFinanceData();

  const [isAddMembershipOpen, setIsAddMembershipOpen] = useState(false);
  const [isEditMembershipOpen, setIsEditMembershipOpen] = useState(false);
  const [activeMembership, setActiveMembership] = useState<Membership | null>(null);
  const [newMembership, setNewMembership] = useState<Omit<Membership, 'id' | 'annualFee'> & { annualFee: number | ''; }>({
    name: '',
    type: 'points',
    status: 'Active',
    annualFee: '',
    useCase: '',
  });

  const handleAddMembership = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMembership.name) {
      toast({ title: 'Error', description: 'Please enter membership name.', variant: 'destructive' });
      return;
    }
    const created: Membership = {
      ...newMembership,
      annualFee: newMembership.annualFee === '' ? 0 : newMembership.annualFee,
      id: 'm_' + Date.now(),
    };
    const updated = [...memberships, created];
    setMemberships(updated);
    saveDataToSupabase('accounts', { bankAccounts, memberships: updated, creditScores });
    setIsAddMembershipOpen(false);
    setNewMembership({ name: '', type: 'points', status: 'Active', annualFee: '', useCase: '' });
    toast({ title: 'Membership Added', description: `Added "${created.name}".` });
  };

  const handleEditMembership = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeMembership) return;
    const updated = memberships.map(m => m.id === activeMembership.id ? activeMembership : m);
    setMemberships(updated);
    saveDataToSupabase('accounts', { bankAccounts, memberships: updated, creditScores });
    setIsEditMembershipOpen(false);
    setActiveMembership(null);
    toast({ title: 'Membership Updated', description: 'Membership details saved.' });
  };

  const performDeleteMembership = (id: string) => {
    const updated = memberships.filter(m => m.id !== id);
    setMemberships(updated);
    saveDataToSupabase('accounts', { bankAccounts, memberships: updated, creditScores });
    toast({ title: 'Membership Deleted', description: 'Membership removed.' });
  };

  const handleDeleteMembership = (id: string) =>
    askDelete({
      name: memberships.find(m => m.id === id)?.name,
      onConfirm: () => performDeleteMembership(id),
    });

  return (
    <>
      <div className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-foreground flex items-center gap-2">
              Memberships
            </h3>
          </div>
          <Button onClick={() => setIsAddMembershipOpen(true)} className="shrink-0 self-start sm:self-auto">
            <Plus className="h-3.5 w-3.5" /> Add membership
          </Button>
        </div>

        <div className="surface-card min-w-0 overflow-x-auto p-4 sm:p-5">
          <table className="min-w-[640px] w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-border text-muted-foreground font-semibold">
                <th className="py-3 px-3 whitespace-nowrap">Name</th>
                <th className="py-3 px-3 whitespace-nowrap">Type</th>
                <th className="py-3 px-3 whitespace-nowrap">Status / Points</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">Annual Fee</th>
                <th className="py-3 px-3 whitespace-nowrap">Use Case</th>
                <th className="py-3 px-3 text-center whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {memberships.map(membership => (
                <tr key={membership.id} className="hover:bg-muted/60 transition-colors">
                  <td className="py-3 px-3 font-semibold text-foreground">{membership.name}</td>
                  <td className="py-3 px-3 capitalize">{membership.type}</td>
                  <td className="py-3 px-3">{membership.status}</td>
                  <td className="py-3 px-3 text-right">{formatGBP(membership.annualFee)}</td>
                  <td className="py-3 px-3 text-muted-foreground truncate max-w-[200px]">{membership.useCase || '—'}</td>
                  <td className="py-3 px-3 text-center">
                    <div className="flex justify-center gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => {
                          setActiveMembership(membership);
                          setIsEditMembershipOpen(true);
                        }}
                        aria-label={`Edit ${membership.name}`}
                        className="h-8 w-8 text-muted-foreground hover:text-foreground"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => handleDeleteMembership(membership.id)}
                        aria-label={`Delete ${membership.name}`}
                        className="h-8 w-8 text-destructive hover:text-destructive"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
              {memberships.length === 0 && (
                <tr>
                  <td colSpan={6} className="text-center py-6 italic text-muted-foreground">No reward memberships added.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Membership Dialog */}
      <Dialog open={isAddMembershipOpen} onOpenChange={setIsAddMembershipOpen}>
        <PillCardContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Add Reward Membership</DialogTitle>
            <DialogDescription>Add a new point, loyalty or reward system.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAddMembership} className="space-y-4 py-2">
            <div className="space-y-1">
              <Label htmlFor="mem-name" className="text-xs text-muted-foreground">Membership Program</Label>
              <Input
                id="mem-name"
                placeholder="e.g. Tesco Clubcard"
                value={newMembership.name}
                onChange={(e) => setNewMembership({ ...newMembership, name: e.target.value })}
                required
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="mem-type" className="text-xs text-muted-foreground">Program Type</Label>
              <Select
                value={newMembership.type}
                onValueChange={(val) => setNewMembership({ ...newMembership, type: val as Membership['type'] })}
              >
                <SelectTrigger id="mem-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="points">Points Program</SelectItem>
                  <SelectItem value="cashback">Cashback Reward</SelectItem>
                  <SelectItem value="miles">Airline Miles</SelectItem>
                  <SelectItem value="perks">Exclusive Perks</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="mem-status" className="text-xs text-muted-foreground">Status / Tier / Point Count</Label>
              <Input
                id="mem-status"
                placeholder="e.g. Silver Tier (1200 points)"
                value={newMembership.status}
                onChange={(e) => setNewMembership({ ...newMembership, status: e.target.value })}
                required
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="mem-fee" className="text-xs text-muted-foreground">Annual Fee (£)</Label>
              <Input
                id="mem-fee"
                type="number"
                placeholder="e.g. 0"
                value={newMembership.annualFee}
                onChange={(e) => setNewMembership({ ...newMembership, annualFee: e.target.value === '' ? '' : parseFloat(e.target.value) || 0 })}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="mem-use" className="text-xs text-muted-foreground">Primary Use Case</Label>
              <Input
                id="mem-use"
                placeholder="e.g. Grocery cash savings"
                value={newMembership.useCase}
                onChange={(e) => setNewMembership({ ...newMembership, useCase: e.target.value })}
              />
            </div>
            <DialogFooter className="pt-4">
              <Button variant="outline" type="button" onClick={() => setIsAddMembershipOpen(false)}>Cancel</Button>
              <Button type="submit">Save Program</Button>
            </DialogFooter>
          </form>
        </PillCardContent>
      </Dialog>

      {/* Edit Membership Dialog */}
      <Dialog open={isEditMembershipOpen} onOpenChange={setIsEditMembershipOpen}>
        <PillCardContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Edit Reward Program</DialogTitle>
            <DialogDescription>Update loyalty account details.</DialogDescription>
          </DialogHeader>
          {activeMembership && (
            <form onSubmit={handleEditMembership} className="space-y-4 py-2">
              <div className="space-y-1">
                <Label htmlFor="edit-mem-name" className="text-xs text-muted-foreground">Program Name</Label>
                <Input
                  id="edit-mem-name"
                  value={activeMembership.name}
                  onChange={(e) => setActiveMembership({ ...activeMembership, name: e.target.value })}
                  required
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="edit-mem-status" className="text-xs text-muted-foreground">Status / Tier</Label>
                <Input
                  id="edit-mem-status"
                  value={activeMembership.status}
                  onChange={(e) => setActiveMembership({ ...activeMembership, status: e.target.value })}
                  required
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="edit-mem-fee" className="text-xs text-muted-foreground">Annual Fee (£)</Label>
                <Input
                  id="edit-mem-fee"
                  type="number"
                  value={activeMembership.annualFee}
                  onChange={(e) => setActiveMembership({ ...activeMembership, annualFee: parseFloat(e.target.value) || 0 })}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="edit-mem-use" className="text-xs text-muted-foreground">Primary Use Case</Label>
                <Input
                  id="edit-mem-use"
                  value={activeMembership.useCase || ''}
                  onChange={(e) => setActiveMembership({ ...activeMembership, useCase: e.target.value })}
                />
              </div>
              <DialogFooter className="pt-4">
                <Button variant="outline" type="button" onClick={() => setIsEditMembershipOpen(false)}>Cancel</Button>
                <Button type="submit">Save Changes</Button>
              </DialogFooter>
            </form>
          )}
        </PillCardContent>
      </Dialog>
      {deleteDialog}
    </>
  );
}
