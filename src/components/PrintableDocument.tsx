import React from 'react';
import { Printer, X } from 'lucide-react';
import { formatINR, unitLabel, type BusinessInfo } from '../types';

export interface PrintableDocData {
  kind: 'Quotation' | 'Invoice';
  number: string;
  date: string;
  branchName: string;
  customerName: string;
  customerPhone: string;
  customerAddress?: string;
  items: Array<{
    productName: string;
    quantity: number;
    unitType: string;
    unitPrice: number;
    lineTotal: number;
  }>;
  subtotal: number;
  discount: number;
  taxRate: number;
  taxAmount: number;
  total: number;
  paidAmount?: number;
  dueAmount?: number;
  notes?: string;
}

interface PrintableDocumentProps {
  doc: PrintableDocData | null;
  business: BusinessInfo | null;
  onClose: () => void;
}

export const PrintableDocument: React.FC<PrintableDocumentProps> = ({ doc, business, onClose }) => {
  if (!doc) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
      <div className="relative w-full max-w-2xl rounded-xl bg-white shadow-2xl border border-[#E4DDD2] overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E4DDD2] bg-[#F7F4EF]">
          <span className="text-sm font-semibold text-[#1F1D1A]">
            {doc.kind} · {doc.number}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 rounded-lg bg-[#8C6A4A] px-4 py-2 text-xs font-medium text-white hover:bg-[#73553A] transition-colors cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" />
              Print / Save PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E4DDD2] bg-white text-[#665F57] hover:text-[#1F1D1A] cursor-pointer"
              aria-label="Close document"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div id="printable-document" className="p-8 space-y-6 text-[#1F1D1A]">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E4DDD2] pb-6">
            <div>
              <h2 className="font-display-serif text-3xl font-semibold text-[#1F1D1A]">
                {business?.name ?? 'StoneCraft Atelier'}
              </h2>
              <p className="mt-1 text-xs text-[#665F57]">{doc.branchName}</p>
              <p className="text-xs text-[#665F57]">{business?.phone} · {business?.email}</p>
              {business?.gstNumber && (
                <p className="mt-1 text-xs text-[#665F57] tabular-nums">
                  {business.taxLabel} Reg: {business.gstNumber}
                </p>
              )}
            </div>
            <div className="text-right">
              <div className="text-xs text-[#665F57]">{doc.kind}</div>
              <div className="text-lg font-semibold tabular-nums">{doc.number}</div>
              <div className="text-xs text-[#665F57] mt-1 tabular-nums">{doc.date}</div>
            </div>
          </div>

          <div className="text-sm">
            <div className="text-xs text-[#665F57]">Prepared for</div>
            <div className="font-semibold mt-0.5">{doc.customerName}</div>
            <div className="text-[#665F57] text-xs tabular-nums">{doc.customerPhone}</div>
            {doc.customerAddress && (
              <div className="text-[#665F57] text-xs mt-0.5">{doc.customerAddress}</div>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-[#E4DDD2] text-xs text-[#665F57]">
                  <th className="py-2 text-left font-medium">Product</th>
                  <th className="py-2 text-right font-medium">Qty</th>
                  <th className="py-2 text-right font-medium">Unit Price</th>
                  <th className="py-2 text-right font-medium">Amount</th>
                </tr>
              </thead>
              <tbody>
                {doc.items.map((item, idx) => (
                  <tr key={idx} className="border-b border-[#F0EAE0]">
                    <td className="py-3 text-[#1F1D1A]">{item.productName}</td>
                    <td className="py-3 text-right tabular-nums text-[#665F57]">
                      {item.quantity} {unitLabel(item.unitType)}
                    </td>
                    <td className="py-3 text-right tabular-nums text-[#665F57]">
                      {formatINR(item.unitPrice)}
                    </td>
                    <td className="py-3 text-right tabular-nums font-medium">
                      {formatINR(item.lineTotal)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex justify-end">
            <div className="w-full max-w-xs space-y-2 text-sm">
              <div className="flex justify-between text-[#665F57]">
                <span>Subtotal</span>
                <span className="tabular-nums">{formatINR(doc.subtotal)}</span>
              </div>
              {doc.discount > 0 && (
                <div className="flex justify-between text-[#2F6B4F]">
                  <span>Discount</span>
                  <span className="tabular-nums">- {formatINR(doc.discount)}</span>
                </div>
              )}
              <div className="flex justify-between text-[#665F57]">
                <span>{business?.taxLabel ?? 'GST'} ({doc.taxRate}%)</span>
                <span className="tabular-nums">{formatINR(doc.taxAmount)}</span>
              </div>
              <div className="flex justify-between border-t border-[#E4DDD2] pt-2 text-base font-semibold">
                <span>Total</span>
                <span className="tabular-nums">{formatINR(doc.total)}</span>
              </div>
              {doc.kind === 'Invoice' && typeof doc.paidAmount === 'number' && (
                <>
                  <div className="flex justify-between text-xs text-[#2F6B4F]">
                    <span>Paid</span>
                    <span className="tabular-nums">{formatINR(doc.paidAmount)}</span>
                  </div>
                  <div className="flex justify-between text-xs font-semibold text-[#9A6518]">
                    <span>Balance Due</span>
                    <span className="tabular-nums">{formatINR(doc.dueAmount ?? 0)}</span>
                  </div>
                </>
              )}
            </div>
          </div>

          {doc.notes && (
            <div className="border-t border-[#E4DDD2] pt-4 text-xs text-[#665F57]">
              Notes: {doc.notes}
            </div>
          )}
          <div className="text-[11px] text-[#665F57] pt-2">
            Final tile and stone quantities should be confirmed against on-site measurements and installation cuts prior to dispatch.
          </div>
        </div>
      </div>
    </div>
  );
};
