import React, { useEffect, useState } from 'react';
import { authFetch } from '../lib/firebase';
import { formatINR, type AppUserProfile, type ProductItem, type RoomDesignItem } from '../types';

interface CustomerAccountProps {
  user: AppUserProfile;
  products: ProductItem[];
  favouriteIds: number[];
  onOpenDesign: (design: RoomDesignItem) => void;
  onSelectProduct: (p: ProductItem) => void;
}

const ORDER_STAGES = [
  { key: 'received', label: 'Order Received' },
  { key: 'confirmed', label: 'Confirmed' },
  { key: 'preparing', label: 'Preparing' },
  { key: 'dispatched', label: 'Dispatched' },
  { key: 'delivered', label: 'Delivered' },
];

export const CustomerAccount: React.FC<CustomerAccountProps> = ({
  user,
  products,
  favouriteIds,
  onOpenDesign,
  onSelectProduct,
}) => {
  const [loading, setLoading] = useState(true);
  const [orders, setOrders] = useState<any[]>([]);
  const [quotations, setQuotations] = useState<any[]>([]);
  const [designs, setDesigns] = useState<RoomDesignItem[]>([]);
  const [payments, setPayments] = useState<any[]>([]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await authFetch('/api/customer/overview');
        if (!res.ok) return;
        const json = await res.json();
        if (!active) return;
        setOrders(json.orders ?? []);
        setQuotations(json.quotations ?? []);
        setDesigns(json.designs ?? []);
        setPayments(json.payments ?? []);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [user.uid]);

  const favourites = products.filter((p) => favouriteIds.includes(p.id));

  if (loading) {
    return <div className="py-12 text-center text-sm text-[#665F57]">Loading your orders and saved designs...</div>;
  }

  return (
    <section className="space-y-8">
      <div>
        <h1 className="font-display-serif text-3xl md:text-4xl font-semibold text-[#1F1D1A]">
          My Orders & Designs
        </h1>
        <p className="mt-1 text-sm text-[#665F57]">
          Signed in as {user.name} · {user.email}
        </p>
      </div>

      {/* Order Tracking */}
      <div className="space-y-4">
        <h2 className="text-lg font-semibold text-[#1F1D1A]">Order Tracking</h2>
        {orders.length === 0 ? (
          <div className="rounded-xl border border-[#E4DDD2] bg-white p-8 text-sm text-[#665F57]">
            You have not placed an order yet. Browse our collections or build a room in 3D to get started.
          </div>
        ) : (
          orders.map((ord) => {
            const activeIdx = ORDER_STAGES.findIndex((s) => s.key === ord.status);
            return (
              <div key={ord.id} className="rounded-xl border border-[#E4DDD2] bg-white p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold tabular-nums">{ord.orderNumber}</div>
                    <div className="text-xs text-[#665F57]">
                      {new Date(ord.createdAt).toLocaleDateString('en-IN')} · {ord.fulfillmentType === 'collection' ? 'Showroom Collection' : 'Home Delivery'}
                    </div>
                  </div>
                  <div className="text-right tabular-nums">
                    <div className="text-base font-semibold">{formatINR(ord.total)}</div>
                    <div className="text-xs text-[#665F57]">
                      Due: {formatINR(ord.dueAmount)}
                    </div>
                  </div>
                </div>

                {ord.status === 'cancelled' ? (
                  <div className="text-xs font-medium text-[#9E3535]">This order was cancelled.</div>
                ) : (
                  <div className="grid grid-cols-5 gap-2 pt-2">
                    {ORDER_STAGES.map((stage, idx) => {
                      const done = idx <= activeIdx;
                      return (
                        <div key={stage.key} className="space-y-1.5">
                          <div className={`h-1.5 rounded-full ${done ? 'bg-[#8C6A4A]' : 'bg-[#EFEAE1]'}`} />
                          <div className={`text-[11px] leading-tight ${done ? 'text-[#1F1D1A] font-medium' : 'text-[#665F57]'}`}>
                            {stage.label}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Saved 3D Designs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-[#E4DDD2] bg-white p-6 space-y-3">
          <h2 className="text-base font-semibold text-[#1F1D1A]">Saved 3D Room Designs</h2>
          {designs.length === 0 ? (
            <p className="text-xs text-[#665F57]">Save a room in the 3D Designer to revisit or share it with our showroom team.</p>
          ) : (
            <div className="space-y-2.5">
              {designs.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => onOpenDesign(d)}
                  className="w-full text-left rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] p-3.5 hover:border-[#8C6A4A] transition-colors cursor-pointer"
                >
                  <div className="text-sm font-medium">{d.title}</div>
                  <div className="text-xs text-[#665F57] tabular-nums">
                    {d.roomType} · {d.lengthFt} × {d.widthFt} ft · Est. {formatINR(d.estimatedTotal)}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-[#E4DDD2] bg-white p-6 space-y-3">
          <h2 className="text-base font-semibold text-[#1F1D1A]">Quotations & Payments</h2>
          {quotations.length === 0 && payments.length === 0 ? (
            <p className="text-xs text-[#665F57]">No showroom quotations or payments recorded yet.</p>
          ) : (
            <div className="divide-y divide-[#F0EAE0] text-xs">
              {quotations.map((q) => (
                <div key={`q-${q.id}`} className="py-2.5 flex justify-between">
                  <span>{q.quoteNumber} · {q.status}</span>
                  <span className="tabular-nums font-medium">{formatINR(q.total)}</span>
                </div>
              ))}
              {payments.map((p) => (
                <div key={`p-${p.id}`} className="py-2.5 flex justify-between text-[#2F6B4F]">
                  <span>Payment ({p.method})</span>
                  <span className="tabular-nums font-medium">{formatINR(p.amount)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Favourite Products */}
      {favourites.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-base font-semibold text-[#1F1D1A]">Saved Favourites</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {favourites.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onSelectProduct(p)}
                className="text-left rounded-xl border border-[#E4DDD2] bg-white overflow-hidden hover:border-[#8C6A4A] transition-colors cursor-pointer"
              >
                <img src={p.imageUrl} alt={p.name} className="aspect-[4/3] w-full object-cover" />
                <div className="p-3">
                  <div className="text-xs font-semibold">{p.name}</div>
                  <div className="text-xs text-[#665F57] tabular-nums">{formatINR(p.sellingPrice)}</div>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
