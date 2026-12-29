import React, { useState } from 'react';
import { Heart, Plus, Scale } from 'lucide-react';
import { formatINR, unitLabel, type ProductItem } from '../types';

interface ProductCardProps {
  product: ProductItem;
  selectedBranchId: number | null;
  isFavourite: boolean;
  isComparing: boolean;
  onToggleFavourite: (id: number) => void;
  onToggleCompare: (id: number) => void;
  onSelect: (product: ProductItem) => void;
  onAddToCart: (product: ProductItem, qty?: number) => void;
}

export const ProductCard: React.FC<ProductCardProps> = ({
  product,
  selectedBranchId,
  isFavourite,
  isComparing,
  onToggleFavourite,
  onToggleCompare,
  onSelect,
  onAddToCart,
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  const branchStock = selectedBranchId
    ? product.stockByBranch.find((s) => s.branchId === selectedBranchId)?.availableQty ?? 0
    : product.totalAvailable;

  return (
    <article className="group flex flex-col bg-white border border-[#E4DDD2] rounded-xl overflow-hidden transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_12px_30px_rgba(31,29,26,0.06)]">
      {/* Product image */}
      <button
        type="button"
        onClick={() => onSelect(product)}
        className="relative aspect-[4/3] w-full overflow-hidden bg-[#EFEAE1] text-left cursor-pointer"
      >
        {!imgFailed ? (
          <img
            src={product.imageUrl}
            alt={product.name}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
          />
        ) : (
          <div
            className="flex h-full w-full flex-col items-center justify-center p-6 text-center"
            style={{ backgroundColor: product.swatchHex }}
          >
            <span className="font-display-serif text-xl text-[#1F1D1A]">{product.name}</span>
            <span className="mt-1 text-xs text-[#665F57]">{product.finish} · {product.size}</span>
          </div>
        )}
      </button>

      {/* Body */}
      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-center justify-between gap-2 text-xs text-[#665F57]">
          <span className="truncate">{product.brand} · {product.category}</span>
          <span className="shrink-0 tabular-nums">{product.code}</span>
        </div>

        <button
          type="button"
          onClick={() => onSelect(product)}
          className="mt-2 text-left text-base font-semibold text-[#1F1D1A] hover:text-[#8C6A4A] transition-colors cursor-pointer"
        >
          {product.name}
        </button>

        <p className="mt-1 text-xs text-[#665F57] truncate">
          {product.colour} · {product.size} · {product.finish}
        </p>

        <div className="mt-auto pt-4 flex items-end justify-between gap-3 border-t border-[#F0EAE0]">
          <div>
            <div className="text-base font-semibold text-[#1F1D1A] tabular-nums">
              {formatINR(product.sellingPrice)}
              <span className="ml-1 text-xs font-normal text-[#665F57]">
                / {unitLabel(product.unitType)}
              </span>
            </div>
            <div className="mt-0.5 text-xs tabular-nums text-[#665F57]">
              {branchStock > 0
                ? `${branchStock} ${unitLabel(product.unitType)} in stock`
                : 'Out of stock at branch'}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => onToggleCompare(product.id)}
              title={isComparing ? 'Remove from compare' : 'Compare product'}
              aria-label={`Compare ${product.name}`}
              className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                isComparing
                  ? 'border-[#8C6A4A] bg-[#8C6A4A] text-white'
                  : 'border-[#E4DDD2] text-[#665F57] hover:border-[#8C6A4A] hover:text-[#1F1D1A]'
              }`}
            >
              <Scale className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onToggleFavourite(product.id)}
              title={isFavourite ? 'Remove favourite' : 'Save favourite'}
              aria-label={`Favourite ${product.name}`}
              className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                isFavourite
                  ? 'border-[#9E3535] bg-[#9E3535]/10 text-[#9E3535]'
                  : 'border-[#E4DDD2] text-[#665F57] hover:border-[#8C6A4A] hover:text-[#1F1D1A]'
              }`}
            >
              <Heart className={`h-4 w-4 ${isFavourite ? 'fill-current' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => onAddToCart(product, 1)}
              className="inline-flex h-9 items-center gap-1 rounded-lg bg-[#1F1D1A] px-3 text-xs font-medium text-white hover:bg-[#8C6A4A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Add
            </button>
          </div>
        </div>
      </div>
    </article>
  );
};
