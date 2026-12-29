import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowRightLeft,
  Building2,
  FileText,
  PackagePlus,
  Send,
  Users,
} from 'lucide-react';
import { authFetch } from '../lib/firebase';
import { formatINR, roleDisplayLabel, unitLabel, type AppUserProfile, type BranchInfo, type BusinessInfo, type ProductItem } from '../types';
import { PrintableDocument, type PrintableDocData } from './PrintableDocument';

interface OwnerDashboardProps {
  currentUser: AppUserProfile;
  onCatalogRefresh: () => void;
}

interface StaffOverviewData {
  business: BusinessInfo;
  branches: BranchInfo[];
  products: ProductItem[];
  kpis: {
    totalSales: number;
    verifiedSales: number;
    totalOrders: number;
    totalExpenses: number;
    outstandingPayments: number;
    totalCustomers: number;
    totalProducts: number;
    lowStockCount: number;
    pendingDeliveries: number;
  };
  orders: any[];
  quotations: any[];
  customers: any[];
  payments: any[];
  expenses: any[];
  transfers: any[];
  staff: any[];
  leaderboard: any[];
  branchPerformance: any[];
  lowStockAlerts: any[];
  suppliers: any[];
  notifications: any[];
  activityLogs: any[];
  appointments: any[];
}

export const OwnerDashboard: React.FC<OwnerDashboardProps> = ({ currentUser, onCatalogRefresh }) => {
  const [branchFilter, setBranchFilter] = useState<string>('all');
  const [tab, setTab] = useState<'overview' | 'inventory' | 'orders' | 'branches' | 'leaderboard' | 'assistant'>('overview');
  const [data, setData] = useState<StaffOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [printDoc, setPrintDoc] = useState<PrintableDocData | null>(null);

  // Confirm dialog state
  const [confirmState, setConfirmState] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    onConfirm: () => Promise<void>;
  } | null>(null);

  // Add Product form
  const [newProd, setNewProd] = useState({
    code: '',
    name: '',
    brand: 'Deccan Stone',
    category: 'Tiles',
    colour: 'Warm Sand',
    size: '600 × 1200 mm',
    finish: 'Matte',
    usage: 'Indoor',
    unitType: 'box',
    boxCoverageSqft: 16,
    tilesPerBox: 4,
    sellingPrice: 1450,
    purchasePrice: 980,
    openingQty: 60,
  });

  // Transfer form
  const [transferForm, setTransferForm] = useState({
    fromBranchId: '',
    toBranchId: '',
    productId: '',
    quantity: 20,
    notes: '',
  });

  // Stock Adjust form
  const [adjustForm, setAdjustForm] = useState({
    branchId: '',
    productId: '',
    changeType: 'incoming',
    quantity: 25,
    note: '',
  });

  // Add Branch form
  const [branchForm, setBranchForm] = useState({
    name: '',
    code: '',
    city: '',
    address: '',
    phone: '',
    workingHours: '9:30 AM – 8:00 PM',
    managerName: '',
  });

  // Add Staff form
  const [staffForm, setStaffForm] = useState({
    name: '',
    email: '',
    phone: '',
    role: 'sales_executive',
    branchId: '',
    monthlyTarget: 350000,
  });

  // Business tax settings form
  const [taxForm, setTaxForm] = useState({ taxLabel: 'GST', defaultTaxRate: 18, gstNumber: '' });

  // Expense form
  const [expenseForm, setExpenseForm] = useState({
    branchId: '',
    category: 'Transport',
    amount: 0,
    description: '',
    expenseDate: new Date().toISOString().slice(0, 10),
  });

  // Payment entry state
  const [payModal, setPayModal] = useState<{ orderId: number; orderNumber: string; dueAmount: number } | null>(null);
  const [payForm, setPayForm] = useState({ amount: 0, type: 'partial', method: 'UPI', reference: '' });

  // Owner AI Assistant state
  const [aiQuestion, setAiQuestion] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiHistory, setAiHistory] = useState<Array<{ q: string; a: string }>>([]);

  const fetchOverview = async (bId = branchFilter) => {
    setLoading(true);
    setError(null);
    try {
      const qs = bId !== 'all' ? `?branchId=${encodeURIComponent(bId)}` : '';
      const res = await authFetch(`/api/staff/overview${qs}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not load dashboard.');
      setData(json);
      if (json.business) {
        setTaxForm({
          taxLabel: json.business.taxLabel,
          defaultTaxRate: json.business.defaultTaxRate,
          gstNumber: json.business.gstNumber,
        });
      }
      if (json.branches?.length >= 2 && !transferForm.fromBranchId) {
        setTransferForm((f) => ({
          ...f,
          fromBranchId: String(json.branches[1].id),
          toBranchId: String(json.branches[0].id),
          productId: String(json.products[3]?.id ?? json.products[0]?.id ?? ''),
        }));
      }
      if (json.branches?.length >= 1 && !adjustForm.branchId) {
        setAdjustForm((f) => ({
          ...f,
          branchId: String(json.branches[0].id),
          productId: String(json.products[0]?.id ?? ''),
        }));
        setExpenseForm((f) => ({ ...f, branchId: String(json.branches[0].id) }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load owner dashboard.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOverview(branchFilter);
  }, [branchFilter]);

  const showNotice = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback(null), 4500);
  };

  const handleAddProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await authFetch('/api/staff/products', {
        method: 'POST',
        body: JSON.stringify({
          ...newProd,
          boxCoverageSqft: Number(newProd.boxCoverageSqft),
          tilesPerBox: Number(newProd.tilesPerBox),
          sellingPrice: Number(newProd.sellingPrice),
          purchasePrice: Number(newProd.purchasePrice),
          openingQty: Number(newProd.openingQty),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      showNotice(`Added ${json.product.name} to all branches.`);
      setNewProd((p) => ({ ...p, code: '', name: '' }));
      fetchOverview();
      onCatalogRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add product.');
    }
  };

  const handleAdjustStock = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await authFetch('/api/staff/inventory/adjust', {
        method: 'POST',
        body: JSON.stringify({
          branchId: Number(adjustForm.branchId),
          productId: Number(adjustForm.productId),
          changeType: adjustForm.changeType,
          quantity: Number(adjustForm.quantity),
          note: adjustForm.note,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      showNotice('Branch stock updated and recorded in stock history.');
      setAdjustForm((f) => ({ ...f, note: '' }));
      fetchOverview();
      onCatalogRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Stock adjustment failed.');
    }
  };

  const handleCreateTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    setConfirmState({
      title: 'Request Stock Transfer',
      message: `Create transfer request of ${transferForm.quantity} units between the selected branches? Destination stock will only update after receiving branch confirmation.`,
      confirmLabel: 'Create Transfer',
      onConfirm: async () => {
        const res = await authFetch('/api/staff/transfers', {
          method: 'POST',
          body: JSON.stringify({
            fromBranchId: Number(transferForm.fromBranchId),
            toBranchId: Number(transferForm.toBranchId),
            productId: Number(transferForm.productId),
            quantity: Number(transferForm.quantity),
            notes: transferForm.notes,
          }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error);
        showNotice(`Transfer ${json.transfer.transferNumber} requested.`);
        setTransferForm((f) => ({ ...f, notes: '' }));
        fetchOverview();
      },
    });
  };

  const handleTransferStatus = (id: number, status: 'approved' | 'in_transit' | 'received' | 'cancelled', label: string) => {
    setConfirmState({
      title: `Confirm: ${label}`,
      message:
        status === 'received'
          ? 'Confirm the goods have physically arrived at the destination showroom? Stock will now be added to the destination branch.'
          : status === 'in_transit'
            ? 'Mark goods as dispatched? Stock will be deducted from the source branch.'
            : `Proceed to mark this transfer as ${label}?`,
      confirmLabel: label,
      onConfirm: async () => {
        const res = await authFetch(`/api/staff/transfers/${id}/status`, {
          method: 'PATCH',
          body: JSON.stringify({ status }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error);
        showNotice(`Transfer updated to ${status.replace('_', ' ')}.`);
        fetchOverview();
        onCatalogRefresh();
      },
    });
  };

  const handleOrderStatus = (id: number, status: string) => {
    const run = async () => {
      const res = await authFetch(`/api/staff/orders/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      showNotice(`Order updated to ${status}.`);
      fetchOverview();
      onCatalogRefresh();
    };

    if (status === 'cancelled') {
      setConfirmState({
        title: 'Cancel Order',
        message: 'Are you sure you want to cancel this order? Reserved branch stock will be released and it will not count toward verified sales.',
        confirmLabel: 'Cancel Order',
        onConfirm: run,
      });
    } else {
      run().catch((err) => setError(err.message));
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payModal) return;
    try {
      const res = await authFetch('/api/staff/payments', {
        method: 'POST',
        body: JSON.stringify({
          orderId: payModal.orderId,
          amount: Number(payForm.amount),
          type: payForm.type,
          method: payForm.method,
          reference: payForm.reference,
          idempotencyKey: `pay-${payModal.orderId}-${Date.now()}`,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      showNotice(`${payForm.type === 'refund' ? 'Refund' : 'Payment'} of ${formatINR(Number(payForm.amount))} recorded.`);
      setPayModal(null);
      fetchOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment failed.');
    }
  };

  const handleAddBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await authFetch('/api/owner/branches', {
        method: 'POST',
        body: JSON.stringify(branchForm),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      showNotice(`Branch ${json.branch.name} created.`);
      setBranchForm({ name: '', code: '', city: '', address: '', phone: '', workingHours: '9:30 AM – 8:00 PM', managerName: '' });
      fetchOverview();
      onCatalogRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add branch.');
    }
  };

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await authFetch('/api/owner/staff', {
        method: 'POST',
        body: JSON.stringify({
          ...staffForm,
          branchId: staffForm.branchId ? Number(staffForm.branchId) : null,
          monthlyTarget: Number(staffForm.monthlyTarget),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      showNotice(`Added staff profile for ${json.staff.name}.`);
      setStaffForm({ name: '', email: '', phone: '', role: 'sales_executive', branchId: '', monthlyTarget: 350000 });
      fetchOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add staff.');
    }
  };

  const handleSaveTax = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await authFetch('/api/owner/business', {
        method: 'PATCH',
        body: JSON.stringify({
          taxLabel: taxForm.taxLabel,
          defaultTaxRate: Number(taxForm.defaultTaxRate),
          gstNumber: taxForm.gstNumber,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      showNotice(`Updated ${taxForm.taxLabel} rate to ${taxForm.defaultTaxRate}%.`);
      fetchOverview();
      onCatalogRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update settings.');
    }
  };

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await authFetch('/api/staff/expenses', {
        method: 'POST',
        body: JSON.stringify({
          ...expenseForm,
          branchId: Number(expenseForm.branchId),
          amount: Number(expenseForm.amount),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      showNotice('Expense saved.');
      setExpenseForm((f) => ({ ...f, amount: 0, description: '' }));
      fetchOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save expense.');
    }
  };

  const handleAskAI = async (presetQ?: string) => {
    const q = (presetQ ?? aiQuestion).trim();
    if (!q) return;
    setAiLoading(true);
    setError(null);
    try {
      const res = await authFetch('/api/owner/ai-assistant', {
        method: 'POST',
        body: JSON.stringify({ question: q }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      setAiHistory((prev) => [{ q, a: json.answer }, ...prev]);
      setAiQuestion('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Assistant error.');
    } finally {
      setAiLoading(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="py-16 text-center text-sm text-[#665F57]">
        Loading multi-branch business overview...
      </div>
    );
  }

  if (!data) {
    return (
      <div className="rounded-xl border border-[#9E3535]/30 bg-white p-6 text-sm text-[#9E3535]">
        {error || 'You need Owner or Manager access to view this dashboard.'}
      </div>
    );
  }

  const branchTabs = [
    { id: 'all', label: 'All Branches' },
    ...data.branches.map((b) => ({ id: String(b.id), label: b.city })),
  ];

  return (
    <div className="space-y-8">
      {/* Header + Branch Switcher */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display-serif text-3xl md:text-4xl font-semibold text-[#1F1D1A]">
            Owner Control Center
          </h1>
          <p className="mt-1 text-sm text-[#665F57]">
            {data.business.name} · Signed in as {currentUser.name} ({roleDisplayLabel(currentUser.role)})
          </p>
        </div>

        {/* Multi-Branch Selector */}
        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#EFEAE1]">
          {branchTabs.map((bt) => (
            <button
              key={bt.id}
              type="button"
              onClick={() => setBranchFilter(bt.id)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                branchFilter === bt.id
                  ? 'bg-white text-[#1F1D1A] shadow-sm'
                  : 'text-[#665F57] hover:text-[#1F1D1A]'
              }`}
            >
              {bt.label}
            </button>
          ))}
        </div>
      </div>

      {feedback && (
        <div className="rounded-lg border border-[#2F6B4F]/30 bg-[#2F6B4F]/5 px-4 py-2.5 text-sm text-[#2F6B4F]">
          {feedback}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-[#9E3535]/30 bg-[#9E3535]/5 px-4 py-2.5 text-sm text-[#9E3535]">
          {error}
        </div>
      )}

      {/* Section Navigation */}
      <nav className="flex items-center gap-1 border-b border-[#E4DDD2] overflow-x-auto">
        {(
          [
            ['overview', 'Overview'],
            ['inventory', 'Inventory & Transfers'],
            ['orders', 'Orders & Billing'],
            ['branches', 'Branches & Staff'],
            ['leaderboard', 'Team Performance'],
            ['assistant', 'Business Assistant'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`px-4 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
              tab === id
                ? 'border-[#8C6A4A] text-[#1F1D1A]'
                : 'border-transparent text-[#665F57] hover:text-[#1F1D1A]'
            }`}
          >
            {label}
          </button>
        ))}
      </nav>

      {/* TAB: OVERVIEW */}
      {tab === 'overview' && (
        <div className="space-y-8">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: 'Total Sales (Active)', value: formatINR(data.kpis.totalSales), note: `${formatINR(data.kpis.verifiedSales)} delivered` },
              { label: 'Total Orders', value: String(data.kpis.totalOrders), note: `${data.kpis.pendingDeliveries} pending delivery` },
              { label: 'Outstanding Dues', value: formatINR(data.kpis.outstandingPayments), note: `${data.kpis.totalCustomers} customers` },
              { label: 'Expenses Recorded', value: formatINR(data.kpis.totalExpenses), note: `${data.kpis.lowStockCount} low stock alerts` },
            ].map((k) => (
              <div key={k.label} className="rounded-xl border border-[#E4DDD2] bg-white p-5">
                <div className="text-xs text-[#665F57]">{k.label}</div>
                <div className="mt-2 text-2xl font-semibold text-[#1F1D1A] tabular-nums">{k.value}</div>
                <div className="mt-1 text-xs text-[#665F57] tabular-nums">{k.note}</div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Simple Branch Performance Bar Chart */}
            <div className="lg:col-span-7 rounded-xl border border-[#E4DDD2] bg-white p-6">
              <h2 className="font-display-serif text-2xl font-semibold text-[#1F1D1A]">
                Branch Sales Comparison
              </h2>
              <p className="text-xs text-[#665F57] mt-0.5 mb-5">
                Active non-cancelled orders across each showroom.
              </p>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.branchPerformance} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#EFEAE1" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#665F57' }} axisLine={false} tickLine={false} />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#665F57' }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v) => `₹${Math.round(v / 1000)}k`}
                    />
                    <Tooltip
                      formatter={(val: any) => formatINR(Number(val))}
                      contentStyle={{ borderRadius: 10, border: '1px solid #E4DDD2', fontSize: 12 }}
                    />
                    <Bar dataKey="sales" name="Sales" fill="#8C6A4A" radius={[6, 6, 0, 0]} maxBarSize={56} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Low Stock Alerts */}
            <div className="lg:col-span-5 rounded-xl border border-[#E4DDD2] bg-white p-6">
              <div className="flex items-center gap-2 mb-4">
                <AlertTriangle className="h-4 w-4 text-[#9A6518]" />
                <h2 className="text-base font-semibold text-[#1F1D1A]">Low Stock Alerts</h2>
              </div>
              {data.lowStockAlerts.length === 0 ? (
                <p className="text-sm text-[#665F57]">All branches are comfortably stocked.</p>
              ) : (
                <div className="divide-y divide-[#F0EAE0] max-h-64 overflow-y-auto">
                  {data.lowStockAlerts.map((a, idx) => (
                    <div key={idx} className="py-3 flex items-center justify-between gap-3 text-sm">
                      <div>
                        <div className="font-medium text-[#1F1D1A]">{a.productName}</div>
                        <div className="text-xs text-[#665F57]">{a.branchName} · {a.code}</div>
                      </div>
                      <div className="text-right tabular-nums shrink-0">
                        <div className="font-semibold text-[#9A6518]">
                          {a.availableQty} {unitLabel(a.unitType)}
                        </div>
                        <div className="text-[11px] text-[#665F57]">Min {a.threshold}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Recent Activity & Appointments */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-xl border border-[#E4DDD2] bg-white p-6">
              <h3 className="text-base font-semibold text-[#1F1D1A] mb-3">Recent Activity</h3>
              <div className="divide-y divide-[#F0EAE0] max-h-60 overflow-y-auto text-xs">
                {data.activityLogs.map((log) => (
                  <div key={log.id} className="py-2.5 flex justify-between gap-4">
                    <div>
                      <span className="font-medium text-[#1F1D1A]">{log.action}</span>
                      <p className="text-[#665F57] mt-0.5">{log.details}</p>
                    </div>
                    <span className="text-[#665F57] shrink-0">{log.actorName}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="rounded-xl border border-[#E4DDD2] bg-white p-6">
              <h3 className="text-base font-semibold text-[#1F1D1A] mb-3">Upcoming Showroom & Site Visits</h3>
              {data.appointments.length === 0 ? (
                <p className="text-xs text-[#665F57]">No bookings scheduled yet.</p>
              ) : (
                <div className="divide-y divide-[#F0EAE0] max-h-60 overflow-y-auto text-xs">
                  {data.appointments.map((ap) => (
                    <div key={ap.id} className="py-2.5 flex justify-between gap-4">
                      <div>
                        <span className="font-medium text-[#1F1D1A]">{ap.customerName}</span>
                        <span className="ml-2 text-[#665F57]">{ap.phone}</span>
                        <p className="text-[#665F57] mt-0.5">
                          {ap.type === 'site_measurement' ? 'Site Measurement' : 'Showroom Visit'} · {ap.branchName}
                        </p>
                      </div>
                      <span className="font-medium tabular-nums shrink-0">{ap.preferredDate}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB: INVENTORY & TRANSFERS */}
      {tab === 'inventory' && (
        <div className="space-y-8">
          {/* Stock Transfer Queue */}
          <div className="rounded-xl border border-[#E4DDD2] bg-white p-6 space-y-5">
            <div className="flex items-center gap-2">
              <ArrowRightLeft className="h-4 w-4 text-[#8C6A4A]" />
              <h2 className="text-base font-semibold text-[#1F1D1A]">Branch Stock Transfers</h2>
            </div>

            <form onSubmit={handleCreateTransfer} className="grid grid-cols-1 sm:grid-cols-5 gap-3 text-xs items-end bg-[#F7F4EF] p-4 rounded-lg">
              <label>
                <span className="text-[#665F57] font-medium">From Branch</span>
                <select
                  value={transferForm.fromBranchId}
                  onChange={(e) => setTransferForm((f) => ({ ...f, fromBranchId: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-[#E4DDD2] bg-white px-2.5 py-2"
                >
                  {data.branches.map((b) => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
              </label>
              <label>
                <span className="text-[#665F57] font-medium">To Branch</span>
                <select
                  value={transferForm.toBranchId}
                  onChange={(e) => setTransferForm((f) => ({ ...f, toBranchId: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-[#E4DDD2] bg-white px-2.5 py-2"
                >
                  {data.branches.map((b) => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
              </label>
              <label>
                <span className="text-[#665F57] font-medium">Product</span>
                <select
                  value={transferForm.productId}
                  onChange={(e) => setTransferForm((f) => ({ ...f, productId: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-[#E4DDD2] bg-white px-2.5 py-2"
                >
                  {data.products.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </label>
              <label>
                <span className="text-[#665F57] font-medium">Quantity</span>
                <input
                  type="number"
                  min={1}
                  value={transferForm.quantity}
                  onChange={(e) => setTransferForm((f) => ({ ...f, quantity: Number(e.target.value) }))}
                  className="mt-1 w-full rounded-lg border border-[#E4DDD2] bg-white px-2.5 py-2 tabular-nums"
                />
              </label>
              <button
                type="submit"
                className="rounded-lg bg-[#8C6A4A] px-4 py-2 text-xs font-medium text-white hover:bg-[#73553A] cursor-pointer"
              >
                Request Transfer
              </button>
            </form>

            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#E4DDD2] text-[#665F57]">
                    <th className="py-2.5 text-left font-medium">Transfer #</th>
                    <th className="py-2.5 text-left font-medium">Product</th>
                    <th className="py-2.5 text-left font-medium">Route</th>
                    <th className="py-2.5 text-right font-medium">Qty</th>
                    <th className="py-2.5 text-left font-medium pl-4">Stage</th>
                    <th className="py-2.5 text-right font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0EAE0]">
                  {data.transfers.map((t) => (
                    <tr key={t.id}>
                      <td className="py-3 tabular-nums font-medium">{t.transferNumber}</td>
                      <td className="py-3">{t.productName}</td>
                      <td className="py-3 text-[#665F57]">{t.fromBranchName} → {t.toBranchName}</td>
                      <td className="py-3 text-right tabular-nums">{t.quantity} {unitLabel(t.unitType)}</td>
                      <td className="py-3 pl-4 capitalize">{t.status.replace('_', ' ')}</td>
                      <td className="py-3 text-right space-x-2">
                        {t.status === 'requested' && (
                          <button
                            type="button"
                            onClick={() => handleTransferStatus(t.id, 'approved', 'Approve')}
                            className="text-[#8C6A4A] font-medium hover:underline cursor-pointer"
                          >
                            Approve
                          </button>
                        )}
                        {t.status === 'approved' && (
                          <button
                            type="button"
                            onClick={() => handleTransferStatus(t.id, 'in_transit', 'Mark Sent')}
                            className="text-[#8C6A4A] font-medium hover:underline cursor-pointer"
                          >
                            Mark Sent
                          </button>
                        )}
                        {t.status === 'in_transit' && (
                          <button
                            type="button"
                            onClick={() => handleTransferStatus(t.id, 'received', 'Confirm Received')}
                            className="text-[#2F6B4F] font-medium hover:underline cursor-pointer"
                          >
                            Confirm Received
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Branch Stock Table */}
          <div className="rounded-xl border border-[#E4DDD2] bg-white p-6">
            <h2 className="text-base font-semibold text-[#1F1D1A] mb-4">Branch-Wise Stock Levels</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#E4DDD2] text-[#665F57]">
                    <th className="py-2 text-left font-medium">Product</th>
                    <th className="py-2 text-left font-medium">Code</th>
                    <th className="py-2 text-right font-medium">Buy / Sell</th>
                    {data.branches.map((b) => (
                      <th key={b.id} className="py-2 text-right font-medium">{b.city}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0EAE0]">
                  {data.products.map((p) => (
                    <tr key={p.id}>
                      <td className="py-3 font-medium text-[#1F1D1A]">{p.name}</td>
                      <td className="py-3 text-[#665F57] tabular-nums">{p.code}</td>
                      <td className="py-3 text-right tabular-nums text-[#665F57]">
                        {formatINR(p.purchasePrice ?? 0)} / <strong className="text-[#1F1D1A]">{formatINR(p.sellingPrice)}</strong>
                      </td>
                      {data.branches.map((b) => {
                        const s = p.stockByBranch.find((x) => x.branchId === b.id);
                        const qty = s?.availableQty ?? 0;
                        const low = s ? qty <= s.lowStockThreshold : false;
                        return (
                          <td
                            key={b.id}
                            className={`py-3 text-right tabular-nums ${low ? 'text-[#9A6518] font-semibold' : 'text-[#1F1D1A]'}`}
                          >
                            {qty} {unitLabel(p.unitType)}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Adjust Stock & Add Product side by side */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <form onSubmit={handleAdjustStock} className="rounded-xl border border-[#E4DDD2] bg-white p-6 space-y-3 text-xs">
              <h3 className="text-base font-semibold text-[#1F1D1A]">Record Stock Change</h3>
              <div className="grid grid-cols-2 gap-3">
                <label>
                  <span className="text-[#665F57]">Branch</span>
                  <select value={adjustForm.branchId} onChange={(e) => setAdjustForm((f) => ({ ...f, branchId: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-2.5 py-2">
                    {data.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </select>
                </label>
                <label>
                  <span className="text-[#665F57]">Product</span>
                  <select value={adjustForm.productId} onChange={(e) => setAdjustForm((f) => ({ ...f, productId: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-2.5 py-2">
                    {data.products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </label>
                <label>
                  <span className="text-[#665F57]">Change Type</span>
                  <select value={adjustForm.changeType} onChange={(e) => setAdjustForm((f) => ({ ...f, changeType: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-2.5 py-2">
                    <option value="incoming">Incoming Stock</option>
                    <option value="outgoing">Outgoing Stock</option>
                    <option value="damaged">Damaged Stock</option>
                    <option value="returned">Returned Stock</option>
                  </select>
                </label>
                <label>
                  <span className="text-[#665F57]">Quantity</span>
                  <input type="number" min={1} value={adjustForm.quantity} onChange={(e) => setAdjustForm((f) => ({ ...f, quantity: Number(e.target.value) }))} className="mt-1 w-full rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-2.5 py-2 tabular-nums" />
                </label>
              </div>
              <input type="text" placeholder="Short note (e.g. Truck batch #42)" value={adjustForm.note} onChange={(e) => setAdjustForm((f) => ({ ...f, note: e.target.value }))} className="w-full rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-2.5 py-2" />
              <button type="submit" className="rounded-lg bg-[#1F1D1A] px-4 py-2 text-xs font-medium text-white hover:bg-[#8C6A4A] cursor-pointer">
                Save Stock Update
              </button>
            </form>

            <form onSubmit={handleAddProduct} className="rounded-xl border border-[#E4DDD2] bg-white p-6 space-y-3 text-xs">
              <div className="flex items-center gap-2">
                <PackagePlus className="h-4 w-4 text-[#8C6A4A]" />
                <h3 className="text-base font-semibold text-[#1F1D1A]">Add Product to Shared Catalog</h3>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input required placeholder="Product Code (e.g. TIL-09)" value={newProd.code} onChange={(e) => setNewProd((p) => ({ ...p, code: e.target.value }))} className="rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-2.5 py-2" />
                <input required placeholder="Product Name" value={newProd.name} onChange={(e) => setNewProd((p) => ({ ...p, name: e.target.value }))} className="rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-2.5 py-2" />
                <select value={newProd.category} onChange={(e) => setNewProd((p) => ({ ...p, category: e.target.value }))} className="rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-2.5 py-2">
                  <option>Tiles</option><option>Marbles</option><option>Granites</option><option>Sanitaryware</option><option>Kitchen</option><option>Bathroom</option><option>Decorative</option>
                </select>
                <select value={newProd.unitType} onChange={(e) => setNewProd((p) => ({ ...p, unitType: e.target.value }))} className="rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-2.5 py-2">
                  <option value="box">Per Box</option><option value="sqft">Per Sq. Ft.</option><option value="piece">Per Piece</option><option value="unit">Per Unit</option>
                </select>
                <input type="number" placeholder="Purchase Price" value={newProd.purchasePrice} onChange={(e) => setNewProd((p) => ({ ...p, purchasePrice: Number(e.target.value) }))} className="rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-2.5 py-2 tabular-nums" />
                <input type="number" placeholder="Selling Price" value={newProd.sellingPrice} onChange={(e) => setNewProd((p) => ({ ...p, sellingPrice: Number(e.target.value) }))} className="rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-2.5 py-2 tabular-nums" />
              </div>
              <button type="submit" className="rounded-lg bg-[#8C6A4A] px-4 py-2 text-xs font-medium text-white hover:bg-[#73553A] cursor-pointer">
                Add Product
              </button>
            </form>
          </div>
        </div>
      )}

      {/* TAB: ORDERS & BILLING */}
      {tab === 'orders' && (
        <div className="space-y-8">
          <div className="rounded-xl border border-[#E4DDD2] bg-white p-6">
            <h2 className="text-base font-semibold text-[#1F1D1A] mb-4">Connected Orders & Invoices</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#E4DDD2] text-[#665F57]">
                    <th className="py-2 text-left font-medium">Order #</th>
                    <th className="py-2 text-left font-medium">Customer</th>
                    <th className="py-2 text-left font-medium">Branch</th>
                    <th className="py-2 text-right font-medium">Total</th>
                    <th className="py-2 text-right font-medium">Due</th>
                    <th className="py-2 text-left font-medium pl-4">Stage</th>
                    <th className="py-2 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0EAE0]">
                  {data.orders.map((o) => (
                    <tr key={o.id}>
                      <td className="py-3 tabular-nums font-medium">{o.orderNumber}</td>
                      <td className="py-3">{o.customerName}</td>
                      <td className="py-3 text-[#665F57]">{o.branchName}</td>
                      <td className="py-3 text-right tabular-nums font-medium">{formatINR(o.total)}</td>
                      <td className={`py-3 text-right tabular-nums ${o.dueAmount > 0 ? 'text-[#9A6518] font-semibold' : 'text-[#2F6B4F]'}`}>
                        {formatINR(o.dueAmount)}
                      </td>
                      <td className="py-3 pl-4">
                        <select
                          value={o.status}
                          onChange={(e) => handleOrderStatus(o.id, e.target.value)}
                          className="rounded-md border border-[#E4DDD2] bg-[#F7F4EF] px-2 py-1 text-xs capitalize"
                        >
                          <option value="received">Order Received</option>
                          <option value="confirmed">Confirmed</option>
                          <option value="preparing">Preparing</option>
                          <option value="dispatched">Dispatched</option>
                          <option value="delivered">Delivered</option>
                          <option value="cancelled">Cancelled</option>
                        </select>
                      </td>
                      <td className="py-3 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={() => {
                            setPayModal({ orderId: o.id, orderNumber: o.orderNumber, dueAmount: o.dueAmount });
                            setPayForm({ amount: Math.max(0, Math.round(o.dueAmount)), type: o.dueAmount > 0 ? 'full' : 'refund', method: 'UPI', reference: '' });
                          }}
                          className="text-[#8C6A4A] font-medium hover:underline cursor-pointer"
                        >
                          Payment
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setPrintDoc({
                              kind: 'Invoice',
                              number: o.orderNumber,
                              date: new Date(o.createdAt).toLocaleDateString('en-IN'),
                              branchName: o.branchName,
                              customerName: o.customerName,
                              customerPhone: o.customerPhone,
                              customerAddress: o.deliveryAddress,
                              items: o.items,
                              subtotal: o.subtotal,
                              discount: o.discount,
                              taxRate: o.taxRate,
                              taxAmount: o.taxAmount,
                              total: o.total,
                              paidAmount: o.paidAmount,
                              dueAmount: o.dueAmount,
                              notes: o.notes,
                            })
                          }
                          className="inline-flex items-center gap-1 text-[#1F1D1A] hover:text-[#8C6A4A] cursor-pointer"
                        >
                          <FileText className="h-3.5 w-3.5" />
                          PDF
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Expenses & Supplier Dues */}
            <form onSubmit={handleAddExpense} className="rounded-xl border border-[#E4DDD2] bg-white p-6 space-y-3 text-xs">
              <h3 className="text-base font-semibold text-[#1F1D1A]">Record Branch Expense</h3>
              <div className="grid grid-cols-2 gap-3">
                <select value={expenseForm.branchId} onChange={(e) => setExpenseForm((f) => ({ ...f, branchId: e.target.value }))} className="rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-2.5 py-2">
                  {data.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
                <select value={expenseForm.category} onChange={(e) => setExpenseForm((f) => ({ ...f, category: e.target.value }))} className="rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-2.5 py-2">
                  <option>Transport</option><option>Utilities</option><option>Salaries</option><option>Showroom Maintenance</option><option>Loading</option>
                </select>
                <input type="number" required min={1} placeholder="Amount (₹)" value={expenseForm.amount || ''} onChange={(e) => setExpenseForm((f) => ({ ...f, amount: Number(e.target.value) }))} className="rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-2.5 py-2 tabular-nums" />
                <input type="date" value={expenseForm.expenseDate} onChange={(e) => setExpenseForm((f) => ({ ...f, expenseDate: e.target.value }))} className="rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-2.5 py-2" />
              </div>
              <input required placeholder="Expense description" value={expenseForm.description} onChange={(e) => setExpenseForm((f) => ({ ...f, description: e.target.value }))} className="w-full rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-2.5 py-2" />
              <button type="submit" className="rounded-lg bg-[#1F1D1A] px-4 py-2 text-xs font-medium text-white hover:bg-[#8C6A4A] cursor-pointer">
                Save Expense
              </button>
            </form>

            {/* Configurable Tax Settings */}
            <form onSubmit={handleSaveTax} className="rounded-xl border border-[#E4DDD2] bg-white p-6 space-y-3 text-xs">
              <h3 className="text-base font-semibold text-[#1F1D1A]">Tax & Invoice Settings</h3>
              <p className="text-[#665F57]">Configure your business tax label and rate (applied to new quotations and orders).</p>
              <div className="grid grid-cols-2 gap-3">
                <label>
                  <span className="text-[#665F57]">Tax Label</span>
                  <input value={taxForm.taxLabel} onChange={(e) => setTaxForm((t) => ({ ...t, taxLabel: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-2.5 py-2" />
                </label>
                <label>
                  <span className="text-[#665F57]">Tax Rate (%)</span>
                  <input type="number" step="0.5" min={0} max={50} value={taxForm.defaultTaxRate} onChange={(e) => setTaxForm((t) => ({ ...t, defaultTaxRate: Number(e.target.value) }))} className="mt-1 w-full rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-2.5 py-2 tabular-nums" />
                </label>
              </div>
              <label className="block">
                <span className="text-[#665F57]">GST / Tax Registration Number</span>
                <input value={taxForm.gstNumber} onChange={(e) => setTaxForm((t) => ({ ...t, gstNumber: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-2.5 py-2 tabular-nums" />
              </label>
              <button type="submit" className="rounded-lg bg-[#8C6A4A] px-4 py-2 text-xs font-medium text-white hover:bg-[#73553A] cursor-pointer">
                Save Tax Settings
              </button>
            </form>
          </div>
        </div>
      )}

      {/* TAB: BRANCHES & STAFF */}
      {tab === 'branches' && (
        <div className="space-y-8">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {data.branches.map((b) => (
              <div key={b.id} className="rounded-xl border border-[#E4DDD2] bg-white p-5 space-y-1.5">
                <div className="flex items-center justify-between text-xs text-[#665F57]">
                  <span className="inline-flex items-center gap-1"><Building2 className="h-3.5 w-3.5" /> {b.code}</span>
                  <span>{b.workingHours}</span>
                </div>
                <div className="text-base font-semibold text-[#1F1D1A]">{b.name}</div>
                <div className="text-xs text-[#665F57]">{b.address}</div>
                <div className="pt-2 text-xs text-[#1F1D1A]">Manager: {b.managerName || 'Unassigned'}</div>
                <div className="text-xs text-[#665F57] tabular-nums">{b.phone}</div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <form onSubmit={handleAddBranch} className="rounded-xl border border-[#E4DDD2] bg-white p-6 space-y-3 text-xs">
              <h3 className="text-base font-semibold text-[#1F1D1A]">Add Showroom Branch</h3>
              <div className="grid grid-cols-2 gap-3">
                <input required placeholder="Branch Name" value={branchForm.name} onChange={(e) => setBranchForm((f) => ({ ...f, name: e.target.value }))} className="rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-2.5 py-2" />
                <input required placeholder="Code (e.g. NLR)" value={branchForm.code} onChange={(e) => setBranchForm((f) => ({ ...f, code: e.target.value }))} className="rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-2.5 py-2" />
                <input required placeholder="City" value={branchForm.city} onChange={(e) => setBranchForm((f) => ({ ...f, city: e.target.value }))} className="rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-2.5 py-2" />
                <input required placeholder="Phone" value={branchForm.phone} onChange={(e) => setBranchForm((f) => ({ ...f, phone: e.target.value }))} className="rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-2.5 py-2" />
              </div>
              <input required placeholder="Full Address" value={branchForm.address} onChange={(e) => setBranchForm((f) => ({ ...f, address: e.target.value }))} className="w-full rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-2.5 py-2" />
              <input placeholder="Branch Manager Name" value={branchForm.managerName} onChange={(e) => setBranchForm((f) => ({ ...f, managerName: e.target.value }))} className="w-full rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-2.5 py-2" />
              <button type="submit" className="rounded-lg bg-[#8C6A4A] px-4 py-2 text-xs font-medium text-white hover:bg-[#73553A] cursor-pointer">
                Create Branch
              </button>
            </form>

            <form onSubmit={handleAddStaff} className="rounded-xl border border-[#E4DDD2] bg-white p-6 space-y-3 text-xs">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-[#8C6A4A]" />
                <h3 className="text-base font-semibold text-[#1F1D1A]">Add Staff Account</h3>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input required placeholder="Full Name" value={staffForm.name} onChange={(e) => setStaffForm((f) => ({ ...f, name: e.target.value }))} className="rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-2.5 py-2" />
                <input required type="email" placeholder="Work Email" value={staffForm.email} onChange={(e) => setStaffForm((f) => ({ ...f, email: e.target.value }))} className="rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-2.5 py-2" />
                <select value={staffForm.role} onChange={(e) => setStaffForm((f) => ({ ...f, role: e.target.value }))} className="rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-2.5 py-2">
                  <option value="sales_executive">Sales Executive</option>
                  <option value="branch_manager">Branch Manager</option>
                  <option value="billing_operator">Billing Operator</option>
                  <option value="inventory_manager">Inventory Manager</option>
                  <option value="accountant">Accountant</option>
                  <option value="delivery_manager">Delivery Manager</option>
                </select>
                <select value={staffForm.branchId} onChange={(e) => setStaffForm((f) => ({ ...f, branchId: e.target.value }))} className="rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-2.5 py-2">
                  <option value="">All Branches</option>
                  {data.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </div>
              <input type="number" placeholder="Monthly Sales Target (₹)" value={staffForm.monthlyTarget} onChange={(e) => setStaffForm((f) => ({ ...f, monthlyTarget: Number(e.target.value) }))} className="w-full rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-2.5 py-2 tabular-nums" />
              <button type="submit" className="rounded-lg bg-[#1F1D1A] px-4 py-2 text-xs font-medium text-white hover:bg-[#8C6A4A] cursor-pointer">
                Add Staff Member
              </button>
            </form>
          </div>
        </div>
      )}

      {/* TAB: LEADERBOARD */}
      {tab === 'leaderboard' && (
        <div className="rounded-xl border border-[#E4DDD2] bg-white p-6">
          <h2 className="font-display-serif text-2xl font-semibold text-[#1F1D1A]">
            Fair Team Performance Leaderboard
          </h2>
          <p className="text-xs text-[#665F57] mt-1 mb-5">
            Counts only completed and delivered orders. Cancelled orders are excluded and shared sales are split fairly (50/50).
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-[#E4DDD2] text-xs text-[#665F57]">
                  <th className="py-2 text-left font-medium">Team Member</th>
                  <th className="py-2 text-left font-medium">Branch</th>
                  <th className="py-2 text-right font-medium">Verified Sales</th>
                  <th className="py-2 text-right font-medium">Target</th>
                  <th className="py-2 text-right font-medium">Quotes → Orders</th>
                  <th className="py-2 text-left font-medium pl-5">Recognition</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0EAE0]">
                {data.leaderboard.map((m) => (
                  <tr key={m.id}>
                    <td className="py-3">
                      <div className="font-medium text-[#1F1D1A]">{m.name}</div>
                      <div className="text-xs text-[#665F57]">{roleDisplayLabel(m.role)}</div>
                    </td>
                    <td className="py-3 text-xs text-[#665F57]">{m.branchName}</td>
                    <td className="py-3 text-right tabular-nums font-semibold">{formatINR(m.verifiedSales)}</td>
                    <td className="py-3 text-right tabular-nums text-xs text-[#665F57]">
                      {m.targetPct}% of {formatINR(m.monthlyTarget)}
                    </td>
                    <td className="py-3 text-right tabular-nums text-xs">
                      {m.quotationsConverted} / {m.quotationsCreated}
                    </td>
                    <td className="py-3 pl-5 text-xs text-[#8C6A4A]">
                      {m.badges.length > 0 ? m.badges.join(' · ') : 'Team Player'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB: OWNER AI ASSISTANT */}
      {tab === 'assistant' && (
        <div className="rounded-xl border border-[#E4DDD2] bg-white p-6 space-y-5 max-w-3xl">
          <div>
            <h2 className="font-display-serif text-2xl font-semibold text-[#1F1D1A]">
              Owner Business Assistant
            </h2>
            <p className="text-xs text-[#665F57] mt-1">
              Ask plain-English questions about your live branches, stock, dues, and staff targets. Answers are read-only—no records are ever changed automatically.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {[
              'Which branch made the highest sales?',
              'Which products are running out of stock?',
              'Which customers have pending payments?',
              'Which stock should be transferred between branches?',
            ].map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => handleAskAI(q)}
                className="rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-3 py-1.5 text-xs text-[#1F1D1A] hover:border-[#8C6A4A] transition-colors cursor-pointer"
              >
                {q}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAskAI();
            }}
            className="flex gap-2"
          >
            <input
              value={aiQuestion}
              onChange={(e) => setAiQuestion(e.target.value)}
              placeholder="Ask about sales, slow stock, transfers, or staff targets..."
              className="flex-1 rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-3.5 py-2.5 text-sm"
            />
            <button
              type="submit"
              disabled={aiLoading}
              className="inline-flex items-center gap-2 rounded-lg bg-[#8C6A4A] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#73553A] disabled:opacity-60 cursor-pointer"
            >
              <Send className="h-4 w-4" />
              {aiLoading ? 'Checking...' : 'Ask'}
            </button>
          </form>

          <div className="space-y-4">
            {aiHistory.map((item, idx) => (
              <div key={idx} className="rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] p-4 space-y-2">
                <div className="text-xs font-semibold text-[#1F1D1A]">{item.q}</div>
                <p className="text-sm text-[#1F1D1A] whitespace-pre-line leading-relaxed">{item.a}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Payment Modal */}
      {payModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={handleRecordPayment} className="w-full max-w-md rounded-xl bg-white border border-[#E4DDD2] p-6 space-y-4">
            <h3 className="text-base font-semibold text-[#1F1D1A]">
              Record Payment · {payModal.orderNumber}
            </h3>
            <p className="text-xs text-[#665F57] tabular-nums">
              Current Balance Due: {formatINR(payModal.dueAmount)}
            </p>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <label>
                <span className="text-[#665F57]">Type</span>
                <select value={payForm.type} onChange={(e) => setPayForm((f) => ({ ...f, type: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-2.5 py-2">
                  <option value="advance">Advance</option>
                  <option value="partial">Partial Payment</option>
                  <option value="full">Full Payment</option>
                  <option value="refund">Refund</option>
                </select>
              </label>
              <label>
                <span className="text-[#665F57]">Method</span>
                <select value={payForm.method} onChange={(e) => setPayForm((f) => ({ ...f, method: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-2.5 py-2">
                  <option>UPI</option><option>Cash</option><option>Bank Transfer</option><option>Card</option>
                </select>
              </label>
            </div>
            <input required type="number" min={1} placeholder="Amount (₹)" value={payForm.amount || ''} onChange={(e) => setPayForm((f) => ({ ...f, amount: Number(e.target.value) }))} className="w-full rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-3 py-2 text-sm tabular-nums" />
            <input placeholder="Reference / UTR (optional)" value={payForm.reference} onChange={(e) => setPayForm((f) => ({ ...f, reference: e.target.value }))} className="w-full rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-3 py-2 text-sm" />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setPayModal(null)} className="rounded-lg border border-[#E4DDD2] px-4 py-2 text-xs font-medium cursor-pointer">
                Cancel
              </button>
              <button type="submit" className="rounded-lg bg-[#8C6A4A] px-4 py-2 text-xs font-medium text-white hover:bg-[#73553A] cursor-pointer">
                Save Entry
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirmation Dialog */}
      {confirmState && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-xl bg-white border border-[#E4DDD2] p-6 space-y-4">
            <h3 className="text-base font-semibold text-[#1F1D1A]">{confirmState.title}</h3>
            <p className="text-sm text-[#665F57] leading-relaxed">{confirmState.message}</p>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setConfirmState(null)} className="rounded-lg border border-[#E4DDD2] px-4 py-2 text-xs font-medium cursor-pointer">
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const fn = confirmState.onConfirm;
                  setConfirmState(null);
                  try {
                    await fn();
                  } catch (err) {
                    setError(err instanceof Error ? err.message : 'Action failed.');
                  }
                }}
                className="rounded-lg bg-[#1F1D1A] px-4 py-2 text-xs font-medium text-white hover:bg-[#8C6A4A] cursor-pointer"
              >
                {confirmState.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      <PrintableDocument doc={printDoc} business={data.business} onClose={() => setPrintDoc(null)} />
    </div>
  );
};
