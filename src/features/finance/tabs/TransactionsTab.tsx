import { toISODate } from '@/lib/finance/dates';
import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { MockTransaction, BankAccount, Goal, BudgetCategory } from '@/features/finance/finance-types';
import {
  Search,
  Filter,
  Download,
  Plus,
  Check,
  Split,
  RefreshCw,
  MoreHorizontal,
  ChevronDown,
  Trash2,
  Calendar as CalendarIcon,
  CreditCard,
  PlusCircle,
  Tag,
  FileText,
  FileUp,
  AlertCircle,
  TrendingDown,
  TrendingUp,
  Sparkles,
  X
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ResponsivePopover } from '@/components/ui/responsive-popover';
import { Calendar } from '@/components/ui/calendar';
import { DateRangePicker } from '@/components/ui/date-range-picker';
import { formatRangeSummary, isoToEpochDay, type DateRangeValue } from '@/lib/motion/date-range-math';
import { cn } from '@/lib/utils';
import { useDeleteConfirm } from '@/hooks/useDeleteConfirm';
import { useReviewShortcuts } from '@/features/finance/useReviewShortcuts';
import { useMediaQuery } from '@/hooks/use-media-query';
import { Drawer, DrawerContent, DrawerTitle } from '@/components/ui/drawer';
import { useMerchantLogos } from '@/features/finance/useMerchantLogos';
import { MerchantAvatar } from '@/features/finance/components/MerchantAvatar';
import { StatementImportDialog } from '@/features/finance/components/StatementImportDialog';
import { TransferReviewSection } from '@/features/finance/components/TransferReviewSection';
import { TransactionFixesCard } from '@/features/finance/components/TransactionFixesCard';
import { MerchantDossierDialog } from '@/features/finance/components/MerchantDossierDialog';
import { CategoryRulesDialog } from '@/features/finance/components/CategoryRulesDialog';
import { useFinanceData } from '@/features/finance/FinanceDataContext';
import { withReviewed } from '@/features/finance/finance-rows';
import { canonicalMerchantName, resolveMerchant, matchesCategoryRule, calculateRuleImpact, findPayslipReimbursementCandidates, isUncategorisedTransaction } from '@/lib/finance';
import { MerchantTriageDialog } from '@/features/finance/components/MerchantTriageDialog';
import {
  TRANSACTION_PAGE_SIZE,
  buildTransactionsCsv,
  getAccountInfo as findAccountInfo,
  getCategoryColor,
  getGoalInfo as findGoalInfo,
  groupTransactionsByDate,
} from './transactions-tab-helpers';

export {
  TRANSACTION_PAGE_SIZE,
  buildTransactionsCsv,
  getAccountInfo,
  getCategoryColor,
  getGoalInfo,
  groupTransactionsByDate,
} from './transactions-tab-helpers';

/**
 * Wide enough for the details to sit beside the list in their own sticky,
 * bounded pane (responsive.css, .tx-inspector-pane: keep the two equal).
 * Width only: a short laptop window still has room for both side by side,
 * and a sheet there would cost an open and a close for every row reviewed.
 */
const TX_ROOMY_QUERY = '(min-width: 1024px)';

interface TransactionsTabProps {
  transactions: MockTransaction[];
  onUpdateTransactions: (updated: MockTransaction[]) => void;
  bankAccounts: BankAccount[];
  goals: Goal[];
  budgetCategories: BudgetCategory[];
  formatGBP: (num: number) => string;
  /** Bank sync status control, owned by the page that holds the TrueLayer state. */
  syncStatus?: React.ReactNode;
}

// One grid for the header and every row, sized by the list's own width: the
// inspector pane squeezes the list at window widths a viewport breakpoint
// thinks are roomy. Category gets a column only when there is room for one.
const TX_GRID = 'grid grid-cols-[auto_auto_minmax(0,1fr)_auto] items-center gap-x-3 [@container(min-width:34rem)]:grid-cols-[auto_auto_minmax(0,1fr)_9rem_7rem]';
const TX_CATEGORY_CELL = 'hidden min-w-0 [@container(min-width:34rem)]:flex';

export const TransactionsTab: React.FC<TransactionsTabProps> = ({
  transactions,
  onUpdateTransactions,
  bankAccounts,
  goals,
  budgetCategories,
  formatGBP,
  syncStatus,
}) => {
  // Navigation & UI States
  const [selectedTxId, setSelectedTxId] = useState<string | null>(null);
  // Roomy, the details sit in a pane beside the list. Otherwise they open in
  // a bottom sheet for the row the owner opens -- a click, Enter, or a link
  // from Home. Focus and J/K only move the highlight, so the review loop never
  // throws a sheet up; Enter opens the highlighted row.
  const roomy = useMediaQuery(TX_ROOMY_QUERY);
  const [sheetFor, setSheetFor] = useState<string | null>(null);
  const openTx = useCallback((id: string) => {
    setSelectedTxId(id);
    setSheetFor(id);
  }, []);
  // Moving the highlight (focus, J/K) forgets which row a sheet was opened
  // for, so a later resize or K back to it never throws a sheet up.
  const moveHighlight = useCallback((id: string | null) => {
    setSelectedTxId(id);
    setSheetFor(null);
  }, []);
  const { askDelete, deleteDialog } = useDeleteConfirm();
  // One shared read for the whole list; rows look their merchant up in it.
  const merchantLogos = useMerchantLogos();
  const [searchQuery, setSearchQuery] = useState('');
  // Home links here with its view in the URL: `?status=pending&account=<id>`
  // from the list header, `?tx=<id>` from a row. The filters are read once as
  // initial state; the params are dropped below so a refresh after changing a
  // filter does not put Home's view back.
  // Today's links open a dialog here through router state, dropped with the params below.
  const { state: linkState } = useLocation() as { state: { open?: 'add' | 'fixes' } | null };
  const [searchParams, setSearchParams] = useSearchParams();
  const [statusFilter, setStatusFilter] = useState<'all' | 'needs-attention' | 'uncategorised'>(() => {
    const status = searchParams.get('status');
    if (status === 'uncategorised') return 'uncategorised';
    if (status === 'needs-attention' || status === 'pending') return 'needs-attention';
    return 'all';
  });
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [accountFilter, setAccountFilter] = useState<string>(() => searchParams.get('account') ?? 'all');
  const [dateRange, setDateRange] = useState<DateRangeValue>({ start: null, end: null });
  const [sortOrder, setSortOrder] = useState<'date-desc' | 'date-asc' | 'amount-desc' | 'amount-asc'>('date-desc');
  const [selectedTxIds, setSelectedTxIds] = useState<Set<string>>(new Set());

  // Category Rules dialog state
  const [isRulesDialogOpen, setIsRulesDialogOpen] = useState(false);
  const [rulesInitialPattern, setRulesInitialPattern] = useState('');
  const [rulesInitialCategory, setRulesInitialCategory] = useState('');
  const [dossierMerchant, setDossierMerchant] = useState<string | null>(null);
  const [isCleanupOpen, setIsCleanupOpen] = useState(linkState?.open === 'fixes');

  // Form states for manual transaction addition
  const [isAddOpen, setIsAddOpen] = useState(linkState?.open === 'add');
  const [newTxName, setNewTxName] = useState('');
  const [newTxAmount, setNewTxAmount] = useState('');
  const [newTxType, setNewTxType] = useState<'expense' | 'income'>('expense');
  const [newTxCategory, setNewTxCategory] = useState('');
  const [newTxAccount, setNewTxAccount] = useState('');
  const [newTxGoal, setNewTxGoal] = useState('');
  const [newTxDate, setNewTxDate] = useState<Date>(new Date());
  const [newTxNotes, setNewTxNotes] = useState('');
  const [newTxTags, setNewTxTags] = useState('');
  const [isStatementImportOpen, setIsStatementImportOpen] = useState(false);

  // Selected Transaction for Detail Panel
  const selectedTx = useMemo(() => {
    return transactions.find(t => t.id === selectedTxId) || null;
  }, [transactions, selectedTxId]);
  const sheetOpen = !roomy && !!selectedTx && sheetFor === selectedTx.id;

  // Rows are not loaded yet on a cold visit, so `tx` waits for the ledger
  // before acting on it; the scroll effect below then brings the row into
  // view. A link to a row that no longer exists selects nothing.
  const linkedTxId = searchParams.get('tx');
  useEffect(() => {
    if (linkedTxId && transactions.length === 0) return;
    if (linkedTxId && transactions.some(t => t.id === linkedTxId)) openTx(linkedTxId);
    if (!searchParams.toString() && !linkState) return;
    setSearchParams({}, { replace: true });
  }, [linkedTxId, transactions, searchParams, setSearchParams, openTx, linkState]);

  // If selected transaction gets deleted/disappears, reset selection
  useEffect(() => {
    if (selectedTxId && !transactions.some(t => t.id === selectedTxId)) {
      setSelectedTxId(null);
    }
  }, [transactions, selectedTxId]);

  // Each budget group, then its items: a group with no items (Shopping,
  // Travel) is still somewhere a transaction can be filed.
  const allCategoryOptions = useMemo(() => {
    const options: { id: string; name: string; group?: string }[] = [];
    const taken = new Set<string>();
    const add = (name: string, group?: string) => {
      // A group named "Wants" reads back as Uncategorised, so nothing files there.
      if (taken.has(name) || isUncategorisedTransaction({ category: name })) return;
      taken.add(name);
      options.push({ id: name, name, group });
    };
    budgetCategories.forEach(cat => {
      add(cat.name);
      cat.items.forEach(item => add(item.name, cat.name));
    });
    ['Income', 'Business Expense', 'Other'].forEach(name => add(name));
    return options;
  }, [budgetCategories]);
  const budgetGroupNames = useMemo(() => budgetCategories.map(cat => cat.name), [budgetCategories]);
  const [isTriageOpen, setIsTriageOpen] = useState(false);

  const {
    deleteFinanceRows,
    fetchSupabaseData,
    categoryRules,
    saveCategoryRule,
    deleteCategoryRule,
    payslips,
    payslipReimbursementLinks,
    transactionFixes,
    transferExcludedIds,
  } = useFinanceData();
  // A row answered as a transfer needs no category.
  const needsCategory = useCallback(
    (tx: MockTransaction) => isUncategorisedTransaction(tx) && !transferExcludedIds.has(tx.id),
    [transferExcludedIds],
  );

  const fixTransactionIds = useMemo(
    () => new Set(
      transactionFixes.flatMap(f =>
        f.kind === 'refund_match' ? [f.parentTransactionId, f.inflowTransactionId] : [f.transactionId],
      ),
    ),
    [transactionFixes],
  );

  // Filtered & Sorted Transactions
  const filteredTransactions = useMemo(() => {
    let result = [...transactions];

    // Search query
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter(t =>
        t.name.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        (t.notes && t.notes.toLowerCase().includes(q)) ||
        (t.tags && t.tags.some(tag => tag.toLowerCase().includes(q)))
      );
    }

    // Exception-only status filter (no manual review queue)
    if (statusFilter === 'needs-attention') {
      result = result.filter(t => needsCategory(t) || fixTransactionIds.has(t.id));
    } else if (statusFilter === 'uncategorised') {
      result = result.filter(needsCategory);
    }

    // Category Filter
    if (categoryFilter !== 'all') {
      result = result.filter(t => t.category === categoryFilter);
    }

    // Account Filter
    if (accountFilter !== 'all') {
      result = result.filter(t => (t.bankAccountId === accountFilter || t.accountId === accountFilter));
    }

    // Date Range Filter
    if (dateRange.start) {
      const fromIso = dateRange.start;
      const toIso = dateRange.end ?? dateRange.start;
      result = result.filter(t => {
        const dayIso = t.date.slice(0, 10);
        return dayIso >= fromIso && dayIso <= toIso;
      });
    }

    // Sort order
    result.sort((a, b) => {
      if (sortOrder === 'date-desc') {
        return new Date(b.date).getTime() - new Date(a.date).getTime();
      }
      if (sortOrder === 'date-asc') {
        return new Date(a.date).getTime() - new Date(b.date).getTime();
      }
      if (sortOrder === 'amount-desc') {
        return Math.abs(b.amount) - Math.abs(a.amount);
      }
      if (sortOrder === 'amount-asc') {
        return Math.abs(a.amount) - Math.abs(b.amount);
      }
      return 0;
    });

    return result;
  }, [transactions, searchQuery, statusFilter, categoryFilter, accountFilter, dateRange, sortOrder, fixTransactionIds, needsCategory]);

  const [visibleCount, setVisibleCount] = useState(TRANSACTION_PAGE_SIZE);
  // A new filter or sort is a new list, so it starts from the top page again.
  useEffect(() => {
    setVisibleCount(TRANSACTION_PAGE_SIZE);
  }, [searchQuery, statusFilter, categoryFilter, accountFilter, dateRange, sortOrder]);

  // The selected row is always drawn, however far down it is: the review
  // keys walk past the page, and Home links straight to any transaction.
  const selectedIndex = selectedTxId ? filteredTransactions.findIndex(tx => tx.id === selectedTxId) : -1;
  const renderCount = Math.min(filteredTransactions.length, Math.max(visibleCount, selectedIndex + 1));
  const hiddenCount = filteredTransactions.length - renderCount;
  const visibleTransactions = useMemo(
    () => filteredTransactions.slice(0, renderCount),
    [filteredTransactions, renderCount],
  );

  // Grouped transactions by date (only dates that are present after filtering)
  const groupedTransactions = useMemo(
    () => groupTransactionsByDate(visibleTransactions),
    [visibleTransactions],
  );

  // Account details matching list
  const getAccountInfo = (accountId?: string) => findAccountInfo(bankAccounts, accountId);

  // Goal details matching list
  const getGoalInfo = (goalId?: string) => findGoalInfo(goals, goalId);

  // Statistics for similar transactions
  const similarTransactionsInfo = useMemo(() => {
    if (!selectedTx) return { list: [], monthlySum: 0, overallSum: 0, overallCount: 0 };

    const selectedNameLower = selectedTx.name.toLowerCase().trim();
    const matches = transactions.filter(t =>
      t.name.toLowerCase().trim() === selectedNameLower &&
      t.id !== selectedTx.id
    );

    matches.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

    // Calculate sum of matches in selected transaction's month
    const selectedDateObj = new Date(selectedTx.date);
    const selectedMonth = selectedDateObj.getMonth();
    const selectedYear = selectedDateObj.getFullYear();

    const monthlyMatches = matches.filter(m => {
      const d = new Date(m.date);
      return d.getMonth() === selectedMonth && d.getFullYear() === selectedYear;
    });

    const monthlySum = monthlyMatches.reduce((s, m) => s + m.amount, 0) + selectedTx.amount;
    const overallSum = matches.reduce((s, m) => s + m.amount, 0) + selectedTx.amount;
    const overallCount = matches.length + 1;

    // Format current month and year label
    const monthLabel = selectedDateObj.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

    return {
      list: matches.slice(0, 5), // show top 5 matches
      monthLabel,
      monthlySum,
      overallSum,
      overallCount
    };
  }, [selectedTx, transactions]);

  // Bulk / Selection Checkbox Handlers
  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      const allIds = filteredTransactions.map(tx => tx.id);
      setSelectedTxIds(new Set(allIds));
    } else {
      setSelectedTxIds(new Set());
    }
  };

  const handleSelectRow = (id: string, checked: boolean) => {
    const next = new Set(selectedTxIds);
    if (checked) {
      next.add(id);
    } else {
      next.delete(id);
    }
    setSelectedTxIds(next);
  };

  // Handlers for selected transaction details updates
  const updateSelectedField = <K extends keyof MockTransaction>(field: K, value: MockTransaction[K]) => {
    if (!selectedTxId) return;
    const updated = transactions.map(tx => {
      if (tx.id === selectedTxId) {
        const next = { ...tx, [field]: value };
        if (field === 'category') {
          next.userModified = true;
          next.isReviewed = true;
        }
        return next;
      }
      return tx;
    });
    onUpdateTransactions(updated);
  };

  // Tag helper
  const handleAddTag = (tagStr: string) => {
    if (!selectedTx || !tagStr.trim()) return;
    const currentTags = selectedTx.tags || [];
    const newTag = tagStr.trim().toLowerCase();
    if (!currentTags.includes(newTag)) {
      updateSelectedField('tags', [...currentTags, newTag]);
    }
  };

  const handleRemoveTag = (tagToRemove: string) => {
    if (!selectedTx || !selectedTx.tags) return;
    updateSelectedField('tags', selectedTx.tags.filter(t => t !== tagToRemove));
  };

  // Single Action Handlers
  const handleToggleReviewSingle = useCallback((id: string) => {
    const updated = transactions.map(tx =>
      tx.id === id ? withReviewed(tx, !tx.isReviewed) : tx
    );
    onUpdateTransactions(updated);
  }, [transactions, onUpdateTransactions]);

  /* ---- Review loop ------------------------------------------------------
     Reviewing is the daily job and there are hundreds of rows, so it runs on
     the keyboard: j/k to move, r to mark and advance, x to tick, a to take the
     whole filtered set, Escape to drop back out (REHAUL_PLAN.md 7.C).

     The cursor IS the detail selection -- one highlighted row, not two
     competing ones -- so moving with the keyboard also loads the pane. */
  const orderedIds = useMemo(() => filteredTransactions.map(tx => tx.id), [filteredTransactions]);

  const listRef = useRef<HTMLDivElement | null>(null);

  // The sheet's row's place in the list while it is open, and its content,
  // for what happens the moment it closes.
  const sheetPlace = useRef({ open: false, index: 0 });
  const sheetContentRef = useRef<HTMLDivElement | null>(null);
  const sheetCloseRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    const place = sheetPlace.current;
    const content = sheetContentRef.current;
    if (sheetOpen) {
      if (!place.open) {
        place.open = true;
        content?.removeAttribute('inert');
        // Reopened while still sliding away, the sheet keeps its content and
        // Radix does not focus into it again; the way out stands in.
        if (content && !content.contains(document.activeElement)) sheetCloseRef.current?.focus();
      }
      const at = selectedTxId ? orderedIds.indexOf(selectedTxId) : -1;
      if (at >= 0) place.index = at;
      return;
    }
    if (!place.open) return;
    place.open = false;
    const active = document.activeElement;
    // Sliding away, the sheet takes no more keys or taps (Enter must not
    // press its Mark Reviewed), and focus leaves it now, not once it has gone.
    content?.setAttribute('inert', '');
    if (active && active !== document.body && !content?.contains(active)) return;
    // The highlighted row; if it has left the list (reviewed under a Pending
    // filter, or deleted), the one now in its place.
    const id = selectedTxId && orderedIds.includes(selectedTxId)
      ? selectedTxId
      : orderedIds[Math.min(place.index, orderedIds.length - 1)];
    if (!id) return;
    if (id !== selectedTxId) setSelectedTxId(id);
    listRef.current?.querySelector<HTMLElement>(`[data-tx-row="${id}"]`)?.focus();
  }, [sheetOpen, selectedTxId, orderedIds]);

  const selectAllFiltered = useCallback(() => {
    setSelectedTxIds(new Set(filteredTransactions.map(tx => tx.id)));
  }, [filteredTransactions]);

  const clearReviewSelection = useCallback(() => {
    // Escape unwinds one level at a time: first the tick boxes, then the
    // cursor. Clearing both at once loses your place in the queue.
    if (selectedTxIds.size > 0) {
      setSelectedTxIds(new Set());
    } else {
      setSelectedTxId(null);
    }
  }, [selectedTxIds]);

  const toggleSelectedById = useCallback((id: string) => {
    setSelectedTxIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  useReviewShortcuts({
    orderedIds,
    focusedId: selectedTxId,
    setFocusedId: moveHighlight,
    open: openTx,
    toggleReviewed: handleToggleReviewSingle,
    toggleSelected: toggleSelectedById,
    selectAll: selectAllFiltered,
    clearSelection: clearReviewSelection,
  });

  // Keyboard movement can walk the cursor past either edge of the scroll pane,
  // where the highlight is real but invisible. 'nearest' is a no-op when the
  // row is already on screen, so mouse clicks are unaffected.
  useEffect(() => {
    if (!selectedTxId || !listRef.current) return;
    const row = listRef.current.querySelector(`[data-tx-row="${selectedTxId}"]`);
    row?.scrollIntoView({ block: 'nearest' });
  }, [selectedTxId]);

  const reviewProgress = useMemo(() => {
    const total = transactions.length;
    const uncategorised = transactions.filter(needsCategory).length;
    const categorised = total - uncategorised;
    return {
      total,
      reviewed: categorised,
      remaining: uncategorised,
      percent: total === 0 ? 100 : (categorised / total) * 100,
    };
  }, [transactions, needsCategory]);

  const reimbursedTransactionIds = useMemo(() => {
    const payslipsById = new Map(payslips.map(payslip => [payslip.id, payslip]));
    const transactionsById = new Map(transactions.map(transaction => [transaction.id, transaction]));
    return new Set(payslipReimbursementLinks.flatMap(link => {
      const payslip = payslipsById.get(link.payslipId);
      const transaction = transactionsById.get(link.transactionId);
      const line = payslip?.lines?.[link.lineIndex];
      if (!payslip || !transaction || !line || line.label !== link.lineLabel
        || Math.round(line.amount * 100) !== Math.round(link.lineAmount * 100)) return [];
      return findPayslipReimbursementCandidates(payslip, [transaction])
        .some(candidate => candidate.lineIndex === link.lineIndex) ? [transaction.id] : [];
    }));
  }, [payslipReimbursementLinks, payslips, transactions]);
  const deleteTransactions = (ids: string[]) => {
    void deleteFinanceRows('finance_transactions', ids).then(ok => {
      if (!ok) void fetchSupabaseData();
    });
  };

  const performDeleteSingle = (id: string) => {
    const updated = transactions.filter(tx => tx.id !== id);
    onUpdateTransactions(updated);
    deleteTransactions([id]);
    if (selectedTxId === id) {
      setSelectedTxId(null);
      setSheetFor(null);
    }
  };

  const handleDeleteSingle = (id: string) =>
    askDelete({
      name: transactions.find(tx => tx.id === id)?.name,
      onConfirm: () => performDeleteSingle(id),
    });

  // Bulk Actions
  const handleBulkReview = (isReviewed: boolean) => {
    const updated = transactions.map(tx => {
      if (selectedTxIds.has(tx.id)) {
        return withReviewed(tx, isReviewed);
      }
      return tx;
    });
    onUpdateTransactions(updated);
    setSelectedTxIds(new Set());
  };

  const handleBulkDelete = () =>
    askDelete({
      title: `Delete ${selectedTxIds.size} transaction${selectedTxIds.size === 1 ? '' : 's'}`,
      description: `Delete the ${selectedTxIds.size} selected transaction${selectedTxIds.size === 1 ? '' : 's'}? This can’t be undone.`,
      onConfirm: () => {
        const updated = transactions.filter(tx => !selectedTxIds.has(tx.id));
        onUpdateTransactions(updated);
        deleteTransactions([...selectedTxIds]);
        setSelectedTxIds(new Set());
      },
    });

  const handleBulkCategory = (catName: string) => {
    const updated = transactions.map(tx => {
      if (selectedTxIds.has(tx.id)) {
        // A person's choice: saved, and never re-filed by a rule.
        return { ...tx, category: catName, userModified: true, isReviewed: true };
      }
      return tx;
    });
    onUpdateTransactions(updated);
    setSelectedTxIds(new Set());
  };

  // Add Manual Transaction
  const handleAddTransaction = () => {
    if (!newTxName.trim() || !newTxAmount) return;

    const newTx: MockTransaction = {
      id: `manual-${Date.now()}`,
      name: newTxName.trim(),
      amount: parseFloat(newTxAmount),
      category: newTxCategory || 'Other',
      date: toISODate(newTxDate),
      isReviewed: false,
      bankAccountId: newTxAccount || undefined,
      goalId: newTxGoal || undefined,
      notes: newTxNotes.trim() || undefined,
      tags: newTxTags.trim() ? newTxTags.split(',').map(t => t.trim().toLowerCase()).filter(Boolean) : undefined,
      isRecurring: false
    };

    onUpdateTransactions([newTx, ...transactions]);

    // Reset fields
    setNewTxName('');
    setNewTxAmount('');
    setNewTxCategory('');
    setNewTxAccount('');
    setNewTxGoal('');
    setNewTxDate(new Date());
    setNewTxNotes('');
    setNewTxTags('');
    setIsAddOpen(false);
  };

  // Export CSV
  const handleExportCSV = () => {
    const csvContent = buildTransactionsCsv(filteredTransactions, bankAccounts, goals);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `transactions_export_${toISODate(new Date())}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // The selected transaction's details: in a sticky pane beside the list when
  // roomy, in a bottom sheet otherwise.
  // Held for the sheet's exit, which a delete would otherwise empty at once.
  const lastDetails = useRef<React.ReactNode>(null);
  const details = selectedTx ? (
    <div className="space-y-6">
      {/* Detail Panel Header */}
      <div className="flex items-center justify-between pb-4 border-b border-border/20">
        <div className="flex items-center gap-2 text-xs text-muted-foreground font-semibold">
          <FileText className="h-4 w-4 text-primary" />
          <span>REGULAR TRANSACTION</span>
        </div>
        <div className="flex items-center gap-1">
          {/* Review Button */}
          <Button
            size="sm"
            variant={selectedTx.isReviewed ? "default" : "outline"}
            onClick={() => handleToggleReviewSingle(selectedTx.id)}
            className={cn(
              "h-7 rounded-lg text-xs flex items-center gap-1 border font-medium",
              selectedTx.isReviewed
                ? "bg-positive/10 text-positive hover:text-positive border-positive/25 hover:bg-positive/10 hover:border-positive/55"
                : "border-primary/15 text-muted-foreground hover:bg-primary/5"
            )}
          >
            <Check className="h-3 w-3" />
            <span>{selectedTx.isReviewed ? 'Reviewed' : 'Mark Reviewed'}</span>
          </Button>

          {/* Delete Button */}
          <Button
            size="sm"
            variant="ghost"
            onClick={() => handleDeleteSingle(selectedTx.id)}
            className="h-7 w-7 p-0 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {/* Title & Amount inline editor */}
      <div className="space-y-2">
        {reimbursedTransactionIds.has(selectedTx.id) && (
          <p className="rounded-lg border border-positive/30 bg-positive/10 px-3 py-2 text-xs text-positive">Matched to a confirmed payslip reimbursement.</p>
        )}
        <Input
          value={selectedTx.name}
          onChange={e => updateSelectedField('name', e.target.value)}
          className="text-lg font-bold bg-transparent border-transparent hover:border-border/40 focus:border-border/60 p-0 h-auto focus-visible:ring-0 text-foreground cursor-text"
        />
        <button
          type="button"
          onClick={() => setDossierMerchant(selectedTx.merchant || selectedTx.name)}
          className="text-xs font-mono text-primary hover:underline underline-offset-4"
        >
          View merchant history →
        </button>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="text-sm text-muted-foreground font-mono">£</span>
          <Input
            type="number"
            value={Math.abs(selectedTx.amount).toString()}
            onChange={e => {
              const val = parseFloat(e.target.value) || 0;
              const multiplier = selectedTx.amount < 0 ? -1 : 1;
              updateSelectedField('amount', val * multiplier);
            }}
            className="text-2xl font-mono font-semibold bg-transparent border-transparent hover:border-border/40 focus:border-border/60 p-0 h-auto w-32 focus-visible:ring-0 text-foreground cursor-text"
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => updateSelectedField('amount', -selectedTx.amount)}
            className={cn(
              "h-7 rounded-lg text-xs font-semibold flex items-center gap-2 border transition-colors font-mono",
              selectedTx.amount < 0
                ? "bg-positive/10 text-positive hover:text-positive border-positive/30 hover:bg-positive/10 hover:border-positive/60"
                : "bg-destructive/10 text-destructive hover:text-destructive border-destructive/30 hover:bg-destructive/10 hover:border-destructive/60"
            )}
          >
            {selectedTx.amount < 0 ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
            <span>{selectedTx.amount < 0 ? '+ Income / Gain' : '- Spending / Expense'}</span>
          </Button>
        </div>
      </div>

      {/* Details Form Grid */}
      <div className="space-y-4 pt-2 font-mono">
        {/* Category */}
        <div className="grid grid-cols-3 items-center gap-4">
          <Label className="text-xs text-muted-foreground font-mono">Category</Label>
          <div className="col-span-2">
            <Select
              value={isUncategorisedTransaction(selectedTx) ? '' : selectedTx.category}
              onValueChange={(val) => updateSelectedField('category', val)}
            >
              <SelectTrigger className="h-9 bg-background/50 border-border/40 rounded-lg text-xs font-mono">
                <SelectValue placeholder="Select category" />
              </SelectTrigger>
              <SelectContent className="max-h-64 overflow-y-auto bg-card border-border/40 z-50 font-mono">
                {allCategoryOptions.map(opt => (
                  <SelectItem key={opt.id} value={opt.name} className="text-xs font-mono">
                    {opt.group && <span className="text-xs text-muted-foreground mr-2">[{opt.group}]</span>}
                    {opt.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Category Rule Helper */}
        {(() => {
          const merchantCandidate = (selectedTx.merchant || resolveMerchant(selectedTx.name).label || selectedTx.name).trim();
          if (!merchantCandidate || isUncategorisedTransaction(selectedTx)) return null;
          const activeRule = categoryRules.find(r => matchesCategoryRule(selectedTx, r));
          const ruleMatchesSameCategory = activeRule && activeRule.category.toLowerCase() === selectedTx.category.toLowerCase();
          const quickImpact = calculateRuleImpact(transactions, {
            merchant_pattern: merchantCandidate,
            category: selectedTx.category,
          });

          return (
            <div className="surface-card bg-muted/15 border border-border/40 rounded-lg p-3 space-y-2 text-xs font-mono">
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="flex items-center gap-1 font-semibold text-foreground">
                  <Sparkles className="h-3 w-3 text-primary" />
                  Category rule
                </span>
                {activeRule && (
                  <Badge variant="outline" className="text-xs font-mono px-1 border-primary/30 text-primary">
                    Active
                  </Badge>
                )}
              </div>

              {ruleMatchesSameCategory ? (
                <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground pt-1">
                  <span>
                    Pattern <strong className="text-foreground font-medium">"{activeRule.merchant_pattern}"</strong> maps to {activeRule.category}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setRulesInitialPattern(activeRule.merchant_pattern);
                      setRulesInitialCategory(activeRule.category);
                      setIsRulesDialogOpen(true);
                    }}
                    className="h-6 px-2 text-xs text-muted-foreground hover:text-foreground"
                  >
                    Edit
                  </Button>
                </div>
              ) : (
                <div className="space-y-2 pt-1">
                  <p className="text-xs text-muted-foreground">
                    {quickImpact.unmodifiedCount > 0
                      ? `Always assign "${selectedTx.category}" to ${quickImpact.unmodifiedCount} matching transaction${quickImpact.unmodifiedCount === 1 ? '' : 's'}?`
                      : `Always assign "${selectedTx.category}" for future "${merchantCandidate}" transactions?`}
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={async () => {
                      await saveCategoryRule({
                        merchant_pattern: merchantCandidate,
                        category: selectedTx.category,
                      });
                    }}
                    className="w-full h-7 rounded text-xs font-mono flex items-center justify-center gap-2 border border-border/50"
                  >
                    <Sparkles className="h-3 w-3 text-primary" />
                    <span>Always for this merchant</span>
                  </Button>
                </div>
              )}
            </div>
          );
        })()}

        {/* Account */}
        <div className="grid grid-cols-3 items-center gap-4">
          <Label className="text-xs text-muted-foreground font-mono">Account</Label>
          <div className="col-span-2">
            <Select
              value={selectedTx.bankAccountId || selectedTx.accountId || 'none'}
              onValueChange={(val) => {
                const targetId = val === 'none' ? undefined : val;
                onUpdateTransactions(transactions.map(tx => {
                  if (tx.id === selectedTx.id) {
                    return { ...tx, bankAccountId: targetId, accountId: targetId };
                  }
                  return tx;
                }));
              }}
            >
              <SelectTrigger className="h-9 bg-background/50 border-border/40 rounded-lg text-xs font-mono">
                <SelectValue placeholder="No account linked" />
              </SelectTrigger>
              <SelectContent className="bg-card border-border/40 z-50 font-mono">
                <SelectItem value="none" className="text-xs font-mono">No account linked</SelectItem>
                {bankAccounts.map(acc => (
                  <SelectItem key={acc.id} value={acc.id} className="text-xs font-mono">
                    <span className="mr-1">{acc.emoji || (acc.type === 'credit' ? '💳' : '🏦')}</span>
                    {acc.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Goal */}
        <div className="grid grid-cols-3 items-center gap-4">
          <Label className="text-xs text-muted-foreground font-mono">Savings Goal</Label>
          <div className="col-span-2">
            <Select
              value={selectedTx.goalId || 'none'}
              onValueChange={(val) => updateSelectedField('goalId', val === 'none' ? undefined : val)}
            >
              <SelectTrigger className="h-9 bg-background/50 border-border/40 rounded-lg text-xs font-mono">
                <SelectValue placeholder="Link to savings goal" />
              </SelectTrigger>
              <SelectContent className="bg-card border-border/40 z-50 font-mono">
                <SelectItem value="none" className="text-xs font-mono">No goal linked</SelectItem>
                {goals.map(g => (
                  <SelectItem key={g.id} value={g.id} className="text-xs font-mono">
                    {/* The goal's own emoji, as the transaction row
                        shows it -- a hardcoded target made every goal
                        in the picker look identical. */}
                    {g.emoji || '🎯'} {g.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Notes */}
        <div className="space-y-2">
          <Label className="text-xs text-muted-foreground font-mono">Notes</Label>
          <Textarea
            placeholder="Add notes about this transaction..."
            value={selectedTx.notes || ''}
            onChange={e => updateSelectedField('notes', e.target.value || undefined)}
            className="min-h-[80px] bg-background/50 border-border/40 rounded-lg text-xs font-mono placeholder:text-muted-foreground focus-visible:ring-primary/45"
          />
        </div>

        {/* Tags */}
        <div className="space-y-2">
          <Label className="text-xs text-muted-foreground font-mono">Tags</Label>
          <div className="flex flex-wrap gap-2">
            {(selectedTx.tags || []).map(tag => (
              <span
                key={tag}
                className="inline-flex items-center gap-1 text-xs leading-5 bg-muted/30 text-foreground border border-border/30 px-2 rounded-sm font-mono"
              >
                <Tag className="h-2 w-2 text-muted-foreground" />
                <span>{tag}</span>
                <button
                  onClick={() => handleRemoveTag(tag)}
                  className="hover:text-destructive font-bold ml-1"
                >
                  ×
                </button>
              </span>
            ))}
            <Input
              placeholder="+ Add tag (Enter)"
              onKeyDown={e => {
                if (e.key === 'Enter') {
                  handleAddTag(e.currentTarget.value);
                  e.currentTarget.value = '';
                }
              }}
              className="h-6 w-24 bg-background/30 border-border/40 rounded-lg text-xs font-mono px-2 py-0"
            />
          </div>
        </div>
      </div>

      {/* Similar Transactions */}
      <div className="pt-4 border-t border-border/20 space-y-3 font-mono">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-semibold text-foreground uppercase tracking-wider font-mono">
            Similar Transactions
          </h4>
          <span className="text-xs text-muted-foreground font-mono font-semibold">
            {similarTransactionsInfo.monthLabel}: {formatGBP(similarTransactionsInfo.monthlySum)} ({similarTransactionsInfo.overallCount})
          </span>
        </div>

        <div className="space-y-2">
          {similarTransactionsInfo.list.length === 0 ? (
            <p className="text-xs text-muted-foreground italic py-1 font-mono">
              No previous transactions found for this merchant.
            </p>
          ) : (
            similarTransactionsInfo.list.map(match => (
              <div key={match.id} className="flex items-center justify-between p-2 rounded-lg bg-muted/20 border border-border/20">
                <div className="space-y-1">
                  <span className="text-xs font-semibold text-foreground block">
                    {new Date(match.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                  </span>
                  <span className="text-xs text-muted-foreground flex items-center gap-1">
                    {getAccountInfo(match.bankAccountId)?.name || 'Credit Card'}
                    {match.category && (
                      <>
                        <span>·</span>
                        <span className="text-primary">{match.category}</span>
                      </>
                    )}
                  </span>
                </div>
                <span className={cn(
                  "text-xs font-mono font-semibold",
                  match.amount < 0 ? "text-positive" : "text-destructive"
                )}>
                  {match.amount < 0 ? '+' : '-'}{formatGBP(Math.abs(match.amount))}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  ) : null;
  useEffect(() => {
    if (details) lastDetails.current = details;
  });

  return (
    <div className={cn('grid grid-cols-1 gap-6 items-start w-full', roomy && 'grid-cols-3')}>
      {/* LEFT SECTION: TRANSACTIONS LIST */}
      <div className={cn('flex flex-col space-y-4', roomy && 'col-span-2')}>
        {/* TOOLBAR: Search, Filter, Sort, Batch Actions */}
        <div className="surface-card bg-card/50 border border-border/40 rounded-lg p-4 space-y-3 hover:border-border/80 transition-colors">
          {/* Wraps at every width: the card's width follows the layout, not
              the screen (two thirds of 1024px is narrower than a tablet), and
              the toolbar's buttons do not fit beside the search on most. */}
          <div className="flex flex-col sm:flex-row sm:flex-wrap items-center gap-3">
            {/* Search */}
            <div className="relative w-full sm:grow sm:basis-40">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Search description, category, tags..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="pl-9 pr-9 h-9 bg-background/50 border-border/40 rounded-lg text-xs font-mono focus-visible:ring-primary/45"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-1 top-1/2 -translate-y-1/2 flex h-8 w-8 items-center justify-center hover:text-foreground text-muted-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            {/* Toolbar Buttons. Wraps when its line is too narrow for them:
                a Button shrinks below its label rather than overflow a row. */}
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto min-w-0 max-w-full ml-auto justify-end">
              {syncStatus}

              {/* Quiet Fixes & Transfers drawer trigger — keeps the transaction list immediately at the top */}
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsCleanupOpen(true)}
                className={cn(
                  'h-9 rounded-full text-xs font-sans flex items-center gap-2 px-3',
                  transactionFixes.length > 0
                    ? 'border-primary/35 bg-primary/10 text-primary hover:bg-primary/15'
                    : 'border-border/40 bg-background/40 text-muted-foreground hover:text-foreground',
                )}
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Fixes &amp; transfers</span>
                {transactionFixes.length > 0 && (
                  <span className="font-mono font-semibold tabular-nums">({transactionFixes.length})</span>
                )}
              </Button>

              {/* Date Range Filter */}
              <ResponsivePopover
                title="Date range"
                align="end"
                trigger={
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-9 border-border/40 rounded-full text-xs flex items-center bg-background/40 hover:bg-background/80 hover:text-foreground font-sans px-3"
                  >
                    <CalendarIcon className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {dateRange.start
                        ? formatRangeSummary(
                            isoToEpochDay(dateRange.start),
                            isoToEpochDay(dateRange.end ?? dateRange.start),
                            'Dates',
                            'End?',
                          )
                        : 'Dates'}
                    </span>
                    {dateRange.start && (
                      <span className="h-2 w-2 rounded-full bg-primary" aria-hidden="true" />
                    )}
                  </Button>
                }
              >
                <DateRangePicker
                  value={dateRange}
                  onChange={setDateRange}
                  ariaLabel="Filter transactions by date range"
                  startPrompt="Select start date"
                  endPrompt="End date?"
                  unit="days"
                />
              </ResponsivePopover>

              {/* Filter Popover */}
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="outline" size="sm" className="h-9 border-border/40 rounded-full text-xs flex items-center bg-background/40 hover:bg-background/80 hover:text-foreground font-sans px-3">
                    <Filter className="h-3.5 w-3.5" />
                    <span>Filter</span>
                    {(statusFilter !== 'all' || categoryFilter !== 'all' || accountFilter !== 'all') && (
                      <span className="h-2 w-2 rounded-full bg-primary" />
                    )}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-64 bg-card border border-border/60 rounded-xl p-4 shadow-xl space-y-4 z-50 font-sans">
                  <div className="space-y-2">
                    <h4 className="text-xs font-semibold text-foreground">View</h4>
                    <Select value={statusFilter} onValueChange={(val: 'all' | 'needs-attention' | 'uncategorised') => setStatusFilter(val)}>
                      <SelectTrigger className="h-8 bg-background/50 border-border/40 rounded-lg text-xs">
                        <SelectValue placeholder="All transactions" />
                      </SelectTrigger>
                      <SelectContent className="bg-card border-border/40 z-[60]">
                        <SelectItem value="all" className="text-xs">All transactions</SelectItem>
                        <SelectItem value="needs-attention" className="text-xs">Needs attention</SelectItem>
                        <SelectItem value="uncategorised" className="text-xs">Uncategorised only</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <h4 className="text-xs font-semibold text-foreground">Category</h4>
                    <Select value={categoryFilter} onValueChange={setCategoryFilter}>
                      <SelectTrigger className="h-8 bg-background/50 border-border/40 rounded-lg text-xs">
                        <SelectValue placeholder="All categories" />
                      </SelectTrigger>
                      <SelectContent className="bg-card border-border/40 z-[60]">
                        <SelectItem value="all" className="text-xs">All Categories</SelectItem>
                        {Array.from(new Set(transactions.map(t => t.category))).filter(Boolean).map(cat => (
                          <SelectItem key={cat} value={cat} className="text-xs">{cat}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <h4 className="text-xs font-semibold text-foreground">Account</h4>
                    <Select value={accountFilter} onValueChange={setAccountFilter}>
                      <SelectTrigger className="h-8 bg-background/50 border-border/40 rounded-lg text-xs">
                        <SelectValue placeholder="All accounts" />
                      </SelectTrigger>
                      <SelectContent className="bg-card border-border/40 z-[60]">
                        <SelectItem value="all" className="text-xs">All Accounts</SelectItem>
                        {bankAccounts.map(acc => (
                          <SelectItem key={acc.id} value={acc.id} className="text-xs">
                            {acc.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <h4 className="text-xs font-semibold text-foreground">Sort</h4>
                    <Select value={sortOrder} onValueChange={(val: 'date-desc' | 'date-asc' | 'amount-desc' | 'amount-asc') => setSortOrder(val)}>
                      <SelectTrigger className="h-8 bg-background/50 border-border/40 rounded-lg text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="bg-card border-border/40 z-[60]">
                        <SelectItem value="date-desc" className="text-xs">Newest first</SelectItem>
                        <SelectItem value="date-asc" className="text-xs">Oldest first</SelectItem>
                        <SelectItem value="amount-desc" className="text-xs">Highest amount</SelectItem>
                        <SelectItem value="amount-asc" className="text-xs">Lowest amount</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="flex justify-end pt-2">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setStatusFilter('all');
                        setCategoryFilter('all');
                        setAccountFilter('all');
                        setDateRange({ start: null, end: null });
                      }}
                      className="text-xs h-7 text-muted-foreground hover:text-foreground"
                    >
                      Clear filters
                    </Button>
                  </div>
                </PopoverContent>
              </Popover>

              {/* More menu: Rules, Import, Export */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="sm" aria-label="More transaction actions" className="h-9 w-9 p-0 border-border/40 rounded-full bg-background/40 hover:bg-background/80">
                    <MoreHorizontal className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="bg-card border-border/60 rounded-xl z-50 font-sans">
                  <DropdownMenuItem
                    className="text-xs cursor-pointer gap-2"
                    onClick={() => {
                      setRulesInitialPattern('');
                      setRulesInitialCategory('');
                      setIsRulesDialogOpen(true);
                    }}
                  >
                    <Sparkles className="h-3.5 w-3.5 text-primary" />
                    Category rules ({categoryRules.length})
                  </DropdownMenuItem>
                  <DropdownMenuItem className="text-xs cursor-pointer gap-2" onClick={() => setIsStatementImportOpen(true)}>
                    <FileUp className="h-3.5 w-3.5" />
                    Import statement (CSV/OFX)
                  </DropdownMenuItem>
                  <DropdownMenuItem className="text-xs cursor-pointer gap-2" onClick={handleExportCSV}>
                    <Download className="h-3.5 w-3.5" />
                    Export CSV
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>

              <Button
                size="sm"
                onClick={() => setIsAddOpen(true)}
                aria-label="Add a transaction"
                className="h-9 rounded-full bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-sans flex items-center gap-1 px-4"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add</span>
              </Button>
            </div>
          </div>

          {/* Exception progress: settled bank rows are trusted by default, so
              only uncategorised rows surface here. Hidden once everything is categorised. */}
          {reviewProgress.remaining > 0 && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 font-mono">
              <div role="progressbar" aria-label="Transaction categorisation" aria-valuemin={0} aria-valuemax={100} aria-valuenow={reviewProgress.percent} aria-valuetext={`${reviewProgress.reviewed} of ${reviewProgress.total} categorised`} className="h-2 min-w-24 flex-1 bg-muted rounded-full overflow-hidden">
                <div
                  className="h-full bg-positive rounded-full transition-[width] duration-300"
                  style={{ width: `${reviewProgress.percent}%` }}
                />
              </div>
              <span className="text-xs text-muted-foreground shrink-0 tabular-nums">
                {reviewProgress.reviewed} of {reviewProgress.total} categorised
              </span>
              <button
                type="button"
                onClick={() => setStatusFilter(statusFilter === 'uncategorised' ? 'all' : 'uncategorised')}
                className={cn(
                  "text-xs leading-5 shrink-0 rounded-md border px-2 transition-colors",
                  statusFilter === 'uncategorised'
                    ? "border-primary/40 bg-primary/10 text-primary"
                    : "border-border/40 text-muted-foreground hover:text-foreground hover:border-border/80"
                )}
              >
                {reviewProgress.remaining} uncategorised
              </button>
              <button
                type="button"
                onClick={() => setIsTriageOpen(true)}
                className="text-xs leading-5 shrink-0 rounded-md border border-border/40 px-2 text-muted-foreground transition-colors hover:text-foreground hover:border-border/80"
              >
                By merchant
              </button>
            </div>
          )}

          {/* Batch Actions Bar (Rendered when 1+ checkboxes selected) */}
          {selectedTxIds.size > 0 && (
            <div className="flex flex-wrap items-center gap-3 bg-muted/20 border border-border/40 rounded-lg p-3 px-3 animate-in fade-in slide-in-from-top-2 duration-200 font-mono">
              <span className="text-xs text-muted-foreground font-semibold">
                {selectedTxIds.size} transaction{selectedTxIds.size > 1 ? 's' : ''} selected:
              </span>
              <div className="flex items-center gap-2 ml-auto">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handleBulkReview(true)}
                  className="h-7 rounded-lg text-xs border-primary/10 bg-background/30 text-foreground flex items-center gap-1"
                >
                  <Check className="h-3 w-3 text-positive" />
                  Mark Reviewed
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handleBulkReview(false)}
                  className="h-7 rounded-lg text-xs border-primary/10 bg-background/30 text-foreground flex items-center gap-1"
                >
                  <RefreshCw className="h-3 w-3 text-chart-4" />
                  Mark Pending
                </Button>

                {/* Bulk Category Assign */}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 rounded-lg text-xs border-primary/10 bg-background/30 text-foreground flex items-center gap-1"
                    >
                      <span>Category</span>
                      <ChevronDown className="h-3 w-3 text-muted-foreground" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="max-h-56 overflow-y-auto bg-card border-primary/15 z-50">
                    {allCategoryOptions.map(opt => (
                      <DropdownMenuItem
                        key={opt.id}
                        className="text-xs cursor-pointer"
                        onClick={() => handleBulkCategory(opt.name)}
                      >
                        {opt.name}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>

                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleBulkDelete}
                  className="h-7 rounded-lg text-xs border-destructive/20 bg-destructive/5 hover:bg-destructive/10 text-destructive flex items-center gap-1"
                >
                  <Trash2 className="h-3 w-3" />
                  Delete
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* LIST RENDER: Grouped by date (opens immediately without walls of boxes above it) */}
        <div className="surface-card bg-card/70 border border-border/40 rounded-2xl p-4 flex flex-col justify-start hover:border-border/80 transition-colors">
          {groupedTransactions.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center space-y-3 my-auto">
              <div className="p-3 bg-muted/20 rounded-lg border border-border/30">
                <AlertCircle className="h-7 w-7 text-muted-foreground/60" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-foreground">No transactions found</h3>
                <p className="text-xs text-muted-foreground max-w-sm">
                  Nothing matches your filters.
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="h-8 border-primary/15 rounded-lg text-xs"
                onClick={() => {
                  setSearchQuery('');
                  setStatusFilter('all');
                  setCategoryFilter('all');
                  setAccountFilter('all');
                  setDateRange({ start: null, end: null });
                }}
              >
                Reset Filters
              </Button>
            </div>
          ) : (
            /* The list flows in the card's scroll; its details sit in a sticky
               pane beside it when roomy, or open in a sheet (see `roomy`). */
            <div ref={listRef} className="space-y-6 [container-type:inline-size]">
              {/* Select All Bar */}
              <div className={cn(TX_GRID, 'min-h-8 border-b border-border/20 px-3 py-1 text-xs font-semibold text-muted-foreground')}>
                <label className="col-span-3 flex min-w-0 cursor-pointer items-center gap-3">
                  <Checkbox
                    checked={
                      filteredTransactions.length > 0 &&
                      filteredTransactions.every(tx => selectedTxIds.has(tx.id))
                    }
                    onCheckedChange={(checked) => handleSelectAll(!!checked)}
                    className="h-3.5 w-3.5 rounded-sm border-primary/30"
                  />
                  <span className="truncate uppercase">Select all on page</span>
                  {/* The shortcuts are worthless if nobody knows they exist,
                      and a help dialog nobody opens is the same as no help. */}
                  <span className="ml-auto hidden items-center gap-1 font-normal normal-case tracking-normal [@container(min-width:44rem)]:flex">
                    {[
                      ['J', 'K'],
                      ['R'],
                      ['X'],
                    ].map((keys, i) => (
                      <span key={keys.join('')} className="flex items-center gap-1">
                        {i > 0 && <span className="text-border">·</span>}
                        {keys.map(k => (
                          <kbd
                            key={k}
                            className="rounded-sm border border-border/50 bg-muted/40 px-1 text-xs leading-4 text-muted-foreground"
                          >
                            {k}
                          </kbd>
                        ))}
                        <span>{['move', 'review', 'select'][i]}</span>
                      </span>
                    ))}
                  </span>
                </label>
                <span className={cn(TX_CATEGORY_CELL, 'uppercase')}>Category</span>
                <span className="text-right uppercase">Amount</span>
              </div>

              {groupedTransactions.map(({ date, list }) => (
                <div key={date} className="space-y-2">
                  {/* Group Date Header */}
                  <h4 className="text-xs font-sans font-bold tracking-wider text-muted-foreground px-4 py-2 border-b border-border/50">
                    {date}
                  </h4>

                  {/* Group List */}
                  <div className="space-y-2">
                    {list.map(tx => {
                      const isSelected = selectedTxId === tx.id;
                      const isChecked = selectedTxIds.has(tx.id);
                      const accInfo = getAccountInfo(tx.bankAccountId || tx.accountId);
                      const goalInfo = getGoalInfo(tx.goalId);
                      const isIncome = tx.amount < 0;
                      // Same precedence the avatar uses, so the cached logo it
                      // is handed belongs to the merchant it actually draws.
                      const logoKey = tx.merchant || tx.name;
                      const merchantName = canonicalMerchantName(tx.merchant || tx.name);
                      // An old import's Wants/Needs label is counted as no category, so it reads as one.
                      const categoryLabel = tx.category ? (isUncategorisedTransaction(tx) ? 'Uncategorised' : tx.category) : '';
                      const fromBank = tx.id.startsWith('tl_') || tx.id.startsWith('stmt_');

                      return (
                        <div
                          key={tx.id}
                          data-tx-row={tx.id}
                          role="button"
                          tabIndex={0}
                          aria-label={`${tx.name}, ${formatGBP(Math.abs(tx.amount))}, ${tx.isReviewed ? 'reviewed' : 'needs review'}${reimbursedTransactionIds.has(tx.id) ? ', reimbursed through payroll' : ''}`}
                          aria-pressed={isSelected}
                          onFocus={(event) => { if (event.target === event.currentTarget) moveHighlight(tx.id); }}
                          onKeyDown={(event) => {
                            // Enter or Space opens the highlighted row: J/K may
                            // have moved the highlight past the row with focus.
                            if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); openTx(selectedTxId ?? tx.id); }
                          }}
                          className={cn(
                            TX_GRID,
                            "p-3 rounded-lg border border-transparent transition-colors cursor-pointer select-none font-mono",
                            isSelected
                              // The cursor doubles as the keyboard position, so
                              // it needs to be findable at a glance from
                              // anywhere in a long list -- hence the ring, not
                              // just a background shift.
                              ? "bg-card/90 border-border/70 shadow-sm ring-1 ring-primary/40"
                              : "bg-card/40 hover:bg-card/60 hover:border-border/40"
                          )}
                          onClick={() => openTx(tx.id)}
                        >
                          <div onClick={e => e.stopPropagation()} className="flex items-center">
                            <Checkbox
                              aria-label={`Select ${tx.name}`}
                              checked={isChecked}
                              onCheckedChange={(checked) => handleSelectRow(tx.id, !!checked)}
                              className="h-3.5 w-3.5 rounded-sm border-primary/30"
                            />
                          </div>

                          <span className="relative">
                            <MerchantAvatar
                              merchant={tx.merchant}
                              fallbackName={tx.name}
                              category={tx.category}
                              isIncome={isIncome}
                              cachedLogo={
                                logoKey
                                  ? merchantLogos.get(resolveMerchant(logoKey).slug)
                                  : undefined
                              }
                            />
                            {!tx.isReviewed && (
                              <span aria-hidden className="absolute -left-1 -top-1 h-2 w-2 rounded-full bg-primary ring-2 ring-card" />
                            )}
                          </span>

                          <div className="min-w-0 font-sans">
                            <p className="truncate text-sm font-medium leading-5 text-foreground" title={merchantName}>
                              {merchantName}
                            </p>
                            {/* Where the row came from, on one quiet line: as chips
                                beside the name they spilled over the category. */}
                            <p className="flex min-w-0 items-center gap-2 text-xs leading-5 text-muted-foreground">
                              {accInfo && (
                                <span className="min-w-0 truncate">
                                  <span aria-hidden className="mr-1">{accInfo.emoji || (accInfo.type === 'credit' ? '💳' : '🏦')}</span>
                                  {accInfo.name}
                                </span>
                              )}
                              {accInfo && <span aria-hidden className="shrink-0 text-border">·</span>}
                              <span className="shrink-0">{fromBank ? 'Synced' : 'Added by you'}</span>
                              {goalInfo && (
                                <>
                                  <span aria-hidden className="shrink-0 text-border">·</span>
                                  <span className="min-w-0 truncate text-primary">{goalInfo.emoji || '🎯'} {goalInfo.name}</span>
                                </>
                              )}
                              {categoryLabel && (
                                <span className="flex min-w-0 items-center gap-2 [@container(min-width:34rem)]:hidden">
                                  <span aria-hidden className="shrink-0 text-border">·</span>
                                  <span className="truncate">{categoryLabel}</span>
                                </span>
                              )}
                            </p>
                            {reimbursedTransactionIds.has(tx.id) && (
                              <p className="text-xs leading-5 text-positive">Reimbursed through payroll</p>
                            )}
                          </div>

                          <div className={TX_CATEGORY_CELL}>
                            {categoryLabel && (
                              <Badge
                                variant="outline"
                                title={categoryLabel}
                                className={cn('max-w-full font-sans font-medium', getCategoryColor(tx.category))}
                              >
                                <span className="truncate">{categoryLabel}</span>
                              </Badge>
                            )}
                          </div>

                          <div className={cn(
                            "text-sm font-mono font-semibold tabular-nums text-right whitespace-nowrap",
                            isIncome ? "text-positive" : "text-destructive"
                          )}>
                            {isIncome ? '+' : '-'}{formatGBP(Math.abs(tx.amount))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}

              {hiddenCount > 0 && (
                <div className="flex flex-wrap items-center justify-center gap-3 border-t border-border/30 pt-3 text-xs font-mono text-muted-foreground">
                  <span>Showing {renderCount} of {filteredTransactions.length}</span>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-9 rounded-lg border-border/40 text-xs font-mono"
                    onClick={() => setVisibleCount(renderCount + TRANSACTION_PAGE_SIZE)}
                  >
                    Show {Math.min(TRANSACTION_PAGE_SIZE, hiddenCount)} more
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* RIGHT SECTION: TRANSACTION DETAILS PANEL. Roomy, a sticky pane beside
          the list; otherwise the details open in a bottom sheet (below). */}
      {roomy ? (
        <div className="tx-inspector-pane flex flex-col space-y-4">
          <div className="surface-card bg-card/50 border border-border/40 rounded-lg p-5 hover:border-border/80 transition-colors">
            {details ?? (
              <div className="flex flex-col items-center justify-center py-24 text-center">
                <div className="p-3 bg-muted/20 rounded-lg border border-border/30">
                  <FileText className="h-7 w-7 text-muted-foreground/50" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-sm font-semibold text-foreground font-mono">No transaction selected</h3>
                  <p className="text-xs text-muted-foreground max-w-xs mx-auto font-mono">
                    Select a transaction to see its details.
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        // Mounted while not roomy, so it can slide out after closing.
        <Drawer open={sheetOpen} autoFocus onOpenChange={(open) => { if (!open) setSheetFor(null); }}>
          <DrawerContent
            ref={sheetContentRef}
            aria-describedby={undefined}
            overlayClassName="bg-background/75"
            className="inset-x-2 bottom-0 z-50 mx-auto max-h-[86dvh] max-w-lg rounded-t-2xl border border-border/75 bg-popover/95 shadow-2xl focus:outline-none sm:inset-x-4"
            // Focus has already gone back to the list as the sheet closed (the
            // effect on `sheetOpen`); nothing is left to restore once it has gone.
            onCloseAutoFocus={(event) => event.preventDefault()}
          >
            <DrawerTitle className="sr-only">{selectedTx?.name ?? 'Transaction'}</DrawerTitle>
            {/* Outside the scrolling body, and first, so the sheet opens with
                focus on a way out rather than on Mark Reviewed. */}
            <div className="flex shrink-0 justify-end px-2 pt-1">
              <button
                ref={sheetCloseRef}
                type="button"
                data-vaul-no-drag=""
                onClick={() => setSheetFor(null)}
                aria-label="Close transaction details"
                className="t-press inline-flex h-11 w-11 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:text-foreground"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="app-scroll min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-4 pb-4">
              {details ?? lastDetails.current}
            </div>
          </DrawerContent>
        </Drawer>
      )}

      <StatementImportDialog
        open={isStatementImportOpen}
        onOpenChange={setIsStatementImportOpen}
        transactions={transactions}
        bankAccounts={bankAccounts}
        formatGBP={formatGBP}
        onImport={(updated) => onUpdateTransactions(updated)}
      />

      {/* DIALOG: ADD TRANSACTION MANUALLY */}
      <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
        <DialogContent className="sm:rounded-lg border border-border/40 bg-card font-mono max-w-md w-full">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-foreground font-mono">Add New Transaction</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground font-mono">
              Manually create a transaction for your ledger.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label className="text-xs text-muted-foreground font-medium">Transaction Type</Label>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant={newTxType === 'expense' ? 'default' : 'outline'}
                  onClick={() => setNewTxType('expense')}
                  className={cn(
                    "h-9 rounded-lg text-xs font-semibold gap-2 transition-colors",
                    newTxType === 'expense'
                      ? "bg-destructive hover:bg-destructive text-destructive-foreground"
                      : "border-primary/15 text-muted-foreground hover:bg-primary/5"
                  )}
                >
                  <TrendingDown className="h-3.5 w-3.5" />
                  <span>Spending (- Out)</span>
                </Button>
                <Button
                  type="button"
                  variant={newTxType === 'income' ? 'default' : 'outline'}
                  onClick={() => setNewTxType('income')}
                  className={cn(
                    "h-9 rounded-lg text-xs font-semibold gap-2 transition-colors",
                    newTxType === 'income'
                      ? "bg-positive hover:bg-positive text-positive-foreground"
                      : "border-primary/15 text-muted-foreground hover:bg-primary/5"
                  )}
                >
                  <TrendingUp className="h-3.5 w-3.5" />
                  <span>Income (+ In)</span>
                </Button>
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-mono text-muted-foreground">Merchant / Description</Label>
              <Input
                placeholder="e.g. Juice Press, Shell, Whole Foods"
                value={newTxName}
                onChange={e => setNewTxName(e.target.value)}
                className="bg-background/50 border-border/40 rounded-lg text-xs h-9 font-mono"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-mono text-muted-foreground">Amount (£)</Label>
                <Input
                  type="number"
                  placeholder="10.00"
                  value={newTxAmount}
                  onChange={e => setNewTxAmount(e.target.value)}
                  className="bg-background/50 border-border/40 rounded-lg text-xs h-9 font-mono"
                />
              </div>

              <div className="space-y-1 flex flex-col justify-start">
                <Label className="text-xs font-mono text-muted-foreground mb-1">Date</Label>
                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      className={cn(
                        "h-9 justify-start text-left font-normal border-border/40 rounded-lg text-xs bg-background/50 hover:bg-background/80 hover:text-foreground w-full font-mono",
                        !newTxDate && "text-muted-foreground"
                      )}
                    >
                      <CalendarIcon className="mr-2 h-3.5 w-3.5 text-muted-foreground" />
                      {newTxDate ? newTxDate.toLocaleDateString('en-GB') : <span>Pick a date</span>}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0 bg-card border-border/60 rounded-lg z-[60] font-mono" align="start">
                    <Calendar
                      mode="single"
                      selected={newTxDate}
                      onSelect={(day) => day && setNewTxDate(day)}
                      initialFocus
                      className="bg-card border-none text-xs font-mono"
                    />
                  </PopoverContent>
                </Popover>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-mono text-muted-foreground">Category</Label>
                <Select value={newTxCategory} onValueChange={setNewTxCategory}>
                  <SelectTrigger className="bg-background/50 border-border/40 rounded-lg text-xs h-9 font-mono">
                    <SelectValue placeholder="Select category" />
                  </SelectTrigger>
                  <SelectContent className="bg-card border-border/40 z-[60] max-h-48 overflow-y-auto font-mono">
                    {allCategoryOptions.map(opt => (
                      <SelectItem key={opt.id} value={opt.name} className="text-xs font-mono">
                        {opt.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-mono text-muted-foreground">Account</Label>
                <Select value={newTxAccount} onValueChange={setNewTxAccount}>
                  <SelectTrigger className="bg-background/50 border-border/40 rounded-lg text-xs h-9 font-mono">
                    <SelectValue placeholder="No account" />
                  </SelectTrigger>
                  <SelectContent className="bg-card border-border/40 z-[60] font-mono">
                    {bankAccounts.map(acc => (
                      <SelectItem key={acc.id} value={acc.id} className="text-xs font-mono">
                        {acc.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-mono text-muted-foreground">Savings Goal Link (Optional)</Label>
              <Select value={newTxGoal} onValueChange={setNewTxGoal}>
                <SelectTrigger className="bg-background/50 border-border/40 rounded-lg text-xs h-9 font-mono">
                  <SelectValue placeholder="Not linked to goal" />
                </SelectTrigger>
                <SelectContent className="bg-card border-border/40 z-[60] font-mono">
                  {goals.map(g => (
                    <SelectItem key={g.id} value={g.id} className="text-xs font-mono">
                      {g.emoji || '🎯'} {g.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-mono text-muted-foreground">Notes</Label>
              <Textarea
                placeholder="Write notes here..."
                value={newTxNotes}
                onChange={e => setNewTxNotes(e.target.value)}
                className="bg-background/50 border-border/40 rounded-lg text-xs min-h-[60px] font-mono"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-mono text-muted-foreground">Tags (comma separated)</Label>
              <Input
                placeholder="e.g. food, holiday, subaru"
                value={newTxTags}
                onChange={e => setNewTxTags(e.target.value)}
                className="bg-background/50 border-border/40 rounded-lg text-xs h-9 font-mono"
              />
            </div>
          </div>

          <DialogFooter className="pt-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setIsAddOpen(false)}
              className="text-xs h-8 px-3 rounded-lg font-mono"
            >
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={handleAddTransaction}
              className="bg-primary hover:bg-primary/90 text-primary-foreground text-xs h-8 rounded-lg px-4 font-mono"
              disabled={!newTxName.trim() || !newTxAmount}
            >
              Add Transaction
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <CategoryRulesDialog
        open={isRulesDialogOpen}
        onOpenChange={setIsRulesDialogOpen}
        rules={categoryRules}
        onSaveRule={saveCategoryRule}
        onDeleteRule={deleteCategoryRule}
        transactions={transactions}
        allCategoryOptions={allCategoryOptions}
        initialPattern={rulesInitialPattern}
        initialCategory={rulesInitialCategory}
      />

      <MerchantTriageDialog
        open={isTriageOpen}
        onOpenChange={setIsTriageOpen}
        transactions={transactions}
        transferIds={transferExcludedIds}
        categories={budgetGroupNames}
        onSaveRule={saveCategoryRule}
      />

      <MerchantDossierDialog
        merchantName={dossierMerchant}
        onOpenChange={open => { if (!open) setDossierMerchant(null); }}
        transactions={transactions}
        bankAccounts={bankAccounts}
      />

      {/* Fixes & Transfers Drawer — only mounts its heavy detection when opened */}
      <Dialog open={isCleanupOpen} onOpenChange={setIsCleanupOpen}>
        <DialogContent className="sm:rounded-2xl border border-border/50 bg-card max-w-2xl max-h-[85vh] overflow-y-auto p-6 space-y-4">
          <DialogHeader>
            <DialogTitle className="text-base font-sans font-semibold">Fixes &amp; transfers</DialogTitle>
            <DialogDescription className="text-xs font-sans text-muted-foreground">
              Review refund matches, category suggestions, and internal transfers. High-confidence transfers are already auto-linked.
            </DialogDescription>
          </DialogHeader>
          <TransactionFixesCard />
          <TransferReviewSection />
        </DialogContent>
      </Dialog>

      {deleteDialog}
    </div>
  );
};
