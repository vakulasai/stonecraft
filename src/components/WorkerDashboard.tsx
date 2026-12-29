import React, { useEffect, useState } from 'react';
import {
  Eye,
  EyeOff,
  FileText,
  Layers,
  Plus,
  Search,
  UserPlus,
} from 'lucide-react';
import { authFetch } from '../lib/firebase';
import { formatINR, unitLabel, type AppUserProfile, type BranchInfo, type BusinessInfo, type ProductItem } from '../types';
import { PrintableDocument, type PrintableDocData } from './PrintableDocument';

interface WorkerDashboardProps {
  currentUser: AppUserProfile;
  onOpen3DDesigner: (product?: ProductItem) => void;
  onCatalogRefresh: () => void;
}

export const WorkerDashboard: React.FC<WorkerDashboardProps> = ({
  currentUser,
  onOpen3DDesigner,
  onCatalogRefresh,
}) => {
  const [customerView, setCustomerView] = useState(false);
  const [data, setData] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [printDoc, setPrintDoc] = useState<PrintableDocData | null>(null);

  // Quick walk-in customer & quotation workflow
  const [activeAction, setActiveAction] = useState<'none' | 'customer' | 'quote' | 'order'>('none');
  const [custForm, setCustForm] = useState({
    name: '',
    phone: '',
    roomRequirement: 'Living Room',
    budgetRange: '₹2L – ₹4L',
    preferredBranchId: '',
  });
  const [quoteCustomerId, setQuoteCustomerId] = useState('');
  const [quoteBranchId, setQuoteBranchId] = useState('');
  const [quoteDiscount, setQuoteDiscount] = useState(0);
  const [quoteItems, setQuoteItems] = useState<Array<{ productId: number; quantity: number }>>([]);
  const [pickProdId, setPickProdId] = useState('');
  const [pickQty, setPickQty] = useState(10);

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/staff/overview');
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not load worker desk.');
      setData(json);
      if (json.branches?.length && !quoteBranchId) {
        setQuoteBranchId(String(currentUser.branchId ?? json.branches[0].id));
        setCustForm((f) => ({ ...f, preferredBranchId: String(currentUser.branchId ?? json.branches[0].id) }));
      }
      if (json.customers?.length && !quoteCustomerId) {
        setQuoteCustomerId(String(json.customers[0].id));
      }
      if (json.products?.length && !pickProdId) {
        setPickProdId(String(json.products[0].id));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load desk.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const showToast = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback(null), 4000);
  };

  const handleSaveCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await authFetch('/api/staff/customers', {
        method: 'POST',
        body: JSON.stringify({
          ...custForm,
          preferredBranchId: custForm.preferredBranchId ? Number(custForm.preferredBranchId) : null,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      showToast(`Saved customer ${json.customer.name}.`);
      setQuoteCustomerId(String(json.customer.id));
      setCustForm({ name: '', phone: '', roomRequirement: 'Living Room', budgetRange: '₹2L – ₹4L', preferredBranchId: quoteBranchId });
      setActiveAction('quote');
      loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save customer.');
    }
  };

  const addLineItem = () => {
    if (!pickProdId || pickQty <= 0) return;
    const pid = Number(pickProdId);
    setQuoteItems((prev) => {
      const found = prev.find((i) => i.productId === pid);
      if (found) {
        return prev.map((i) => (i.productId === pid ? { ...i, quantity: i.quantity + pickQty } : i));
      }
      return [...prev, { productId: pid, quantity: pickQty }];
    });
  };

  const handleCreateQuoteOrOrder = async (kind: 'quote' | 'order') => {
    if (!quoteCustomerId || quoteItems.length === 0) {
      setError('Select a customer and add at least one product.');
      return;
    }
    const cust = data.customers.find((c: any) => c.id === Number(quoteCustomerId));
    try {
      const endpoint = kind === 'quote' ? '/api/quotations' : '/api/orders';
      const res = await authFetch(endpoint, {
        method: 'POST',
        body: JSON.stringify({
          branchId: Number(quoteBranchId),
          customerId: Number(quoteCustomerId),
          customerName: cust?.name ?? 'Walk-in Customer',
          customerPhone: cust?.phone ?? '0000000000',
          discount: Number(quoteDiscount) || 0,
          items: quoteItems,
          idempotencyKey: kind === 'order' ? `wrk-ord-${Date.now()}` : undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      showToast(
        kind === 'quote'
          ? `Quotation ${json.quotation.quoteNumber} created and shared with Owner.`
          : `Order ${json.order.orderNumber} placed and branch stock reserved.`,
      );
      setQuoteItems([]);
      setQuoteDiscount(0);
      setActiveAction('none');
      loadData();
      onCatalogRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed.');
    }
  };

  const handleConvertQuote = async (quoteId: number) => {
    try {
      const res = await authFetch(`/api/staff/quotations/${quoteId}/convert`, { method: 'PATCH' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      showToast(`Converted to Order ${json.order.orderNumber}.`);
      loadData();
      onCatalogRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not convert quotation.');
    }
  };

  if (loading && !data) {
    return <div className="py-16 text-center text-sm text-[#665F57]">Loading showroom desk...</div>;
  }

  if (!data) {
    return (
      <div className="rounded-xl border border-[#9E3535]/30 bg-white p-6 text-sm text-[#9E3535]">
        {error || 'Sign in with a staff or owner account to access the Worker Dashboard.'}
      </div>
    );
  }

  const business: BusinessInfo = data.business;
  const products: ProductItem[] = data.products;
  const filteredProducts = products.filter((p) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) ||
      p.code.toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q) ||
      p.colour.toLowerCase().includes(q)
    );
  });

  const myStats = data.leaderboard.find((m: any) => m.id === currentUser.id) ?? {
    verifiedSales: data.kpis.verifiedSales,
    monthlyTarget: currentUser.monthlyTarget || 450000,
    targetPct: 0,
    quotationsCreated: data.quotations.length,
    customersServed: data.customers.length,
  };

  return (
    <div className="space-y-8">
      {/* Header + Customer Presentation Mode Toggle */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display-serif text-3xl md:text-4xl font-semibold text-[#1F1D1A]">
            {customerView ? 'Showroom Product Presentation' : 'Showroom Sales Desk'}
          </h1>
          <p className="mt-1 text-sm text-[#665F57]">
            {customerView
              ? 'Customer-facing prices, live availability, and 3D design options.'
              : 'Fast walk-in customer workflow connected directly to the Owner Dashboard.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setCustomerView((v) => !v)}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-xs font-medium transition-colors cursor-pointer ${
            customerView
              ? 'bg-[#1F1D1A] text-white hover:bg-[#8C6A4A]'
              : 'border border-[#8C6A4A] bg-white text-[#8C6A4A] hover:bg-[#8C6A4A] hover:text-white'
          }`}
        >
          {customerView ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          {customerView ? 'Return to Staff View' : 'Show Customer View'}
        </button>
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

      {/* STAFF-ONLY: Performance Summary & Quick Actions */}
      {!customerView && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl border border-[#E4DDD2] bg-white p-5">
              <div className="text-xs text-[#665F57]">Verified Sales</div>
              <div className="mt-2 text-2xl font-semibold tabular-nums">{formatINR(myStats.verifiedSales)}</div>
            </div>
            <div className="rounded-xl border border-[#E4DDD2] bg-white p-5">
              <div className="text-xs text-[#665F57]">Monthly Target</div>
              <div className="mt-2 text-2xl font-semibold tabular-nums">{myStats.targetPct}%</div>
              <div className="mt-2 h-1.5 rounded-full bg-[#EFEAE1] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#8C6A4A]"
                  style={{ width: `${Math.min(100, myStats.targetPct)}%` }}
                />
              </div>
            </div>
            <div className="rounded-xl border border-[#E4DDD2] bg-white p-5">
              <div className="text-xs text-[#665F57]">Quotations</div>
              <div className="mt-2 text-2xl font-semibold tabular-nums">{data.quotations.length}</div>
            </div>
            <div className="rounded-xl border border-[#E4DDD2] bg-white p-5">
              <div className="text-xs text-[#665F57]">Customers</div>
              <div className="mt-2 text-2xl font-semibold tabular-nums">{data.customers.length}</div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setActiveAction('customer')}
              className="inline-flex items-center gap-2 rounded-lg bg-[#1F1D1A] px-4 py-2.5 text-xs font-medium text-white hover:bg-[#8C6A4A] cursor-pointer"
            >
              <UserPlus className="h-3.5 w-3.5" />
              New Customer
            </button>
            <button
              type="button"
              onClick={() => setActiveAction('quote')}
              className="inline-flex items-center gap-2 rounded-lg bg-[#8C6A4A] px-4 py-2.5 text-xs font-medium text-white hover:bg-[#73553A] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              New Quotation
            </button>
            <button
              type="button"
              onClick={() => setActiveAction('order')}
              className="inline-flex items-center gap-2 rounded-lg border border-[#E4DDD2] bg-white px-4 py-2.5 text-xs font-medium text-[#1F1D1A] hover:border-[#8C6A4A] cursor-pointer"
            >
              New Order
            </button>
            <button
              type="button"
              onClick={() => onOpen3DDesigner()}
              className="inline-flex items-center gap-2 rounded-lg border border-[#E4DDD2] bg-white px-4 py-2.5 text-xs font-medium text-[#1F1D1A] hover:border-[#8C6A4A] cursor-pointer"
            >
              <Layers className="h-3.5 w-3.5" />
              Open 3D Designer
            </button>
          </div>
        </>
      )}

      {/* Walk-in Customer Form */}
      {!customerView && activeAction === 'customer' && (
        <form onSubmit={handleSaveCustomer} className="rounded-xl border border-[#E4DDD2] bg-white p-6 space-y-4 max-w-xl text-xs">
          <h3 className="text-base font-semibold text-[#1F1D1A]">Walk-In Customer Registration</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input required placeholder="Customer Name" value={custForm.name} onChange={(e) => setCustForm((f) => ({ ...f, name: e.target.value }))} className="rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-3 py-2 text-sm" />
            <input required placeholder="Mobile Number" value={custForm.phone} onChange={(e) => setCustForm((f) => ({ ...f, phone: e.target.value }))} className="rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-3 py-2 text-sm" />
            <select value={custForm.roomRequirement} onChange={(e) => setCustForm((f) => ({ ...f, roomRequirement: e.target.value }))} className="rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-3 py-2 text-sm">
              <option>Living Room</option><option>Kitchen</option><option>Bathroom</option><option>Full Home</option>
            </select>
            <input placeholder="Budget Range (e.g. ₹2L–₹4L)" value={custForm.budgetRange} onChange={(e) => setCustForm((f) => ({ ...f, budgetRange: e.target.value }))} className="rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-3 py-2 text-sm" />
          </div>
          <div className="flex gap-2">
            <button type="submit" className="rounded-lg bg-[#8C6A4A] px-4 py-2 text-xs font-medium text-white cursor-pointer">
              Save & Start Quotation
            </button>
            <button type="button" onClick={() => setActiveAction('none')} className="rounded-lg border border-[#E4DDD2] px-4 py-2 text-xs cursor-pointer">
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Quotation / Order Builder */}
      {!customerView && (activeAction === 'quote' || activeAction === 'order') && (
        <div className="rounded-xl border border-[#E4DDD2] bg-white p-6 space-y-4">
          <h3 className="text-base font-semibold text-[#1F1D1A]">
            {activeAction === 'quote' ? 'Create Walk-In Quotation' : 'Create Showroom Order'}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <label>
              <span className="text-[#665F57]">Customer</span>
              <select value={quoteCustomerId} onChange={(e) => setQuoteCustomerId(e.target.value)} className="mt-1 w-full rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-2.5 py-2">
                {data.customers.map((c: any) => <option key={c.id} value={c.id}>{c.name} ({c.phone})</option>)}
              </select>
            </label>
            <label>
              <span className="text-[#665F57]">Showroom Branch</span>
              <select value={quoteBranchId} onChange={(e) => setQuoteBranchId(e.target.value)} className="mt-1 w-full rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-2.5 py-2">
                {data.branches.map((b: BranchInfo) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </label>
            <label>
              <span className="text-[#665F57]">Discount (₹)</span>
              <input type="number" min={0} value={quoteDiscount} onChange={(e) => setQuoteDiscount(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-2.5 py-2 tabular-nums" />
            </label>
          </div>

          <div className="flex flex-wrap gap-2 items-end text-xs">
            <select value={pickProdId} onChange={(e) => setPickProdId(e.target.value)} className="flex-1 min-w-[200px] rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-3 py-2">
              {products.map((p) => (
                <option key={p.id} value={p.id}>{p.name} ({formatINR(p.sellingPrice)}/{unitLabel(p.unitType)})</option>
              ))}
            </select>
            <input type="number" min={1} value={pickQty} onChange={(e) => setPickQty(Number(e.target.value))} className="w-24 rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-3 py-2 tabular-nums" />
            <button type="button" onClick={addLineItem} className="rounded-lg border border-[#8C6A4A] px-3.5 py-2 text-[#8C6A4A] font-medium cursor-pointer">
              Add Line
            </button>
          </div>

          {quoteItems.length > 0 && (
            <div className="divide-y divide-[#F0EAE0] text-xs border border-[#E4DDD2] rounded-lg px-4">
              {quoteItems.map((it) => {
                const p = products.find((x) => x.id === it.productId);
                return (
                  <div key={it.productId} className="py-2.5 flex justify-between items-center">
                    <span>{p?.name} · {it.quantity} {unitLabel(p?.unitType ?? 'unit')}</span>
                    <div className="flex items-center gap-3 tabular-nums">
                      <span>{formatINR((p?.sellingPrice ?? 0) * it.quantity)}</span>
                      <button type="button" onClick={() => setQuoteItems((prev) => prev.filter((x) => x.productId !== it.productId))} className="text-[#9E3535] cursor-pointer">Remove</button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="flex gap-2">
            <button type="button" onClick={() => handleCreateQuoteOrOrder(activeAction)} className="rounded-lg bg-[#8C6A4A] px-4 py-2 text-xs font-medium text-white cursor-pointer">
              {activeAction === 'quote' ? 'Save Quotation' : 'Confirm Order'}
            </button>
            <button type="button" onClick={() => setActiveAction('none')} className="rounded-lg border border-[#E4DDD2] px-4 py-2 text-xs cursor-pointer">
              Close
            </button>
          </div>
        </div>
      )}

      {/* Product & Stock Lookup (visible in both Staff & Customer Presentation modes) */}
      <div className="rounded-xl border border-[#E4DDD2] bg-white p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-[#1F1D1A]">Find Product & Branch Stock</h2>
          <div className="relative w-full sm:w-72">
            <Search className="h-4 w-4 text-[#665F57] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, code, colour..."
              className="w-full rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] pl-9 pr-3 py-2 text-xs"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredProducts.map((p) => (
            <div key={p.id} className="rounded-lg border border-[#E4DDD2] overflow-hidden flex flex-col">
              <div className="aspect-[16/9] bg-[#EFEAE1]">
                <img src={p.imageUrl} alt={p.name} className="h-full w-full object-cover" />
              </div>
              <div className="p-4 flex flex-col flex-1 text-xs space-y-1.5">
                <div className="text-[#665F57]">{p.category} · {p.code}</div>
                <div className="text-sm font-semibold text-[#1F1D1A]">{p.name}</div>
                <div className="text-[#1F1D1A] font-semibold tabular-nums">
                  {formatINR(p.sellingPrice)} / {unitLabel(p.unitType)}
                </div>
                <div className="text-[#665F57] pt-1">
                  {p.stockByBranch.map((s) => `${s.branchCity}: ${s.availableQty}`).join(' · ')}
                </div>
                <button
                  type="button"
                  onClick={() => onOpen3DDesigner(p)}
                  className="mt-auto pt-2 text-left text-[#8C6A4A] font-medium hover:underline cursor-pointer"
                >
                  Open in 3D Room →
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* STAFF-ONLY: Active Quotations */}
      {!customerView && (
        <div className="rounded-xl border border-[#E4DDD2] bg-white p-6">
          <h2 className="text-base font-semibold text-[#1F1D1A] mb-4">Recent Quotations</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#E4DDD2] text-[#665F57]">
                  <th className="py-2 text-left font-medium">Quote #</th>
                  <th className="py-2 text-left font-medium">Customer</th>
                  <th className="py-2 text-right font-medium">Total</th>
                  <th className="py-2 text-left font-medium pl-4">Status</th>
                  <th className="py-2 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0EAE0]">
                {data.quotations.map((q: any) => (
                  <tr key={q.id}>
                    <td className="py-3 font-medium tabular-nums">{q.quoteNumber}</td>
                    <td className="py-3">{q.customerName}</td>
                    <td className="py-3 text-right tabular-nums">{formatINR(q.total)}</td>
                    <td className="py-3 pl-4 capitalize">{q.status}</td>
                    <td className="py-3 text-right space-x-3 whitespace-nowrap">
                      {q.status !== 'converted' && (
                        <button
                          type="button"
                          onClick={() => handleConvertQuote(q.id)}
                          className="text-[#8C6A4A] font-medium hover:underline cursor-pointer"
                        >
                          Convert to Order
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setPrintDoc({
                            kind: 'Quotation',
                            number: q.quoteNumber,
                            date: new Date(q.createdAt).toLocaleDateString('en-IN'),
                            branchName: q.branchName,
                            customerName: q.customerName,
                            customerPhone: q.customerPhone,
                            items: q.items,
                            subtotal: q.subtotal,
                            discount: q.discount,
                            taxRate: q.taxRate,
                            taxAmount: q.taxAmount,
                            total: q.total,
                            notes: q.notes,
                          })
                        }
                        className="inline-flex items-center gap-1 hover:text-[#8C6A4A] cursor-pointer"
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
      )}

      <PrintableDocument doc={printDoc} business={business} onClose={() => setPrintDoc(null)} />
    </div>
  );
};
