import React, { useState } from 'react';
import { ImagePlus, Layers, Sparkles } from 'lucide-react';
import { formatINR, unitLabel, type AIRecommendation, type BranchInfo, type ProductItem } from '../types';

interface AIMatcherPanelProps {
  products: ProductItem[];
  branches: BranchInfo[];
  selectedBranchId: number | null;
  initialProductId?: number | null;
  onSelectProduct: (p: ProductItem) => void;
  onAddToCart: (p: ProductItem, qty?: number) => void;
  onOpenIn3D: (p: ProductItem) => void;
}

export const AIMatcherPanel: React.FC<AIMatcherPanelProps> = ({
  products,
  branches,
  selectedBranchId,
  initialProductId,
  onSelectProduct,
  onAddToCart,
  onOpenIn3D,
}) => {
  const [baseProductId, setBaseProductId] = useState<string>(
    initialProductId ? String(initialProductId) : String(products[1]?.id ?? products[0]?.id ?? ''),
  );
  const [roomType, setRoomType] = useState('Living Room');
  const [budgetMax, setBudgetMax] = useState('');
  const [styleNote, setStyleNote] = useState('Warm calm contemporary home');
  const [branchId, setBranchId] = useState<string>(selectedBranchId ? String(selectedBranchId) : '');
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [photoData, setPhotoData] = useState<{ base64: string; mimeType: 'image/jpeg' | 'image/png' | 'image/webp' } | null>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<string | null>(null);
  const [recommendations, setRecommendations] = useState<AIRecommendation[]>([]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Please upload a JPG, PNG, or WebP photo.');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setError('Please upload a photo smaller than 4 MB.');
      return;
    }
    setError(null);
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? '');
      setPhotoPreview(result);
      const base64 = result.split(',')[1] ?? '';
      setPhotoData({
        base64,
        mimeType: file.type as 'image/jpeg' | 'image/png' | 'image/webp',
      });
    };
    reader.readAsDataURL(file);
  };

  const handleSuggest = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/ai/recommend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productId: baseProductId ? Number(baseProductId) : undefined,
          roomType,
          styleNote: styleNote.trim() || undefined,
          budgetMax: budgetMax ? Number(budgetMax) : undefined,
          branchId: branchId ? Number(branchId) : undefined,
          imageBase64: photoData?.base64,
          mimeType: photoData?.mimeType,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not generate suggestions.');
      setSummary(json.summary);
      setRecommendations(json.recommendations ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch suggestions right now.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="space-y-8">
      <div>
        <h1 className="font-display-serif text-3xl md:text-4xl font-semibold text-[#1F1D1A]">
          Smart Material Matching
        </h1>
        <p className="mt-2 text-sm text-[#665F57] max-w-2xl">
          Pick a marble, tile, or granite—or upload a room or material photo—to see coordinated wall tiles, countertops, basins, and panels strictly from our live showroom stock.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Controls */}
        <div className="lg:col-span-4 rounded-xl border border-[#E4DDD2] bg-white p-6 space-y-4">
          <label className="block text-xs">
            <span className="font-medium text-[#665F57]">Starting Product</span>
            <select
              value={baseProductId}
              onChange={(e) => setBaseProductId(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-3 py-2.5 text-sm text-[#1F1D1A]"
            >
              <option value="">Any / Based on photo</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} — {p.colour} ({formatINR(p.sellingPrice)}/{unitLabel(p.unitType)})
                </option>
              ))}
            </select>
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="block text-xs">
              <span className="font-medium text-[#665F57]">Room Type</span>
              <select
                value={roomType}
                onChange={(e) => setRoomType(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-3 py-2 text-sm text-[#1F1D1A]"
              >
                <option>Living Room</option>
                <option>Kitchen</option>
                <option>Bathroom</option>
                <option>Bedroom</option>
                <option>Dining Room</option>
                <option>Balcony</option>
                <option>Office</option>
              </select>
            </label>
            <label className="block text-xs">
              <span className="font-medium text-[#665F57]">Max Unit Budget (₹)</span>
              <input
                type="number"
                placeholder="Optional"
                value={budgetMax}
                onChange={(e) => setBudgetMax(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-3 py-2 text-sm tabular-nums text-[#1F1D1A]"
              />
            </label>
          </div>

          <label className="block text-xs">
            <span className="font-medium text-[#665F57]">Showroom Branch</span>
            <select
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-3 py-2 text-sm text-[#1F1D1A]"
            >
              <option value="">All Branches</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          </label>

          <label className="block text-xs">
            <span className="font-medium text-[#665F57]">Style Preference</span>
            <input
              type="text"
              value={styleNote}
              onChange={(e) => setStyleNote(e.target.value)}
              placeholder="e.g. Minimal warm beige, matte finish"
              className="mt-1.5 w-full rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-3 py-2 text-sm text-[#1F1D1A]"
            />
          </label>

          <div className="pt-1">
            <span className="block text-xs font-medium text-[#665F57] mb-1.5">
              Optional Room or Product Photo
            </span>
            <label className="flex flex-col items-center justify-center rounded-lg border border-dashed border-[#CBBFAF] bg-[#F7F4EF] p-4 text-center cursor-pointer hover:border-[#8C6A4A] transition-colors">
              {photoPreview ? (
                <img
                  src={photoPreview}
                  alt="Uploaded room reference"
                  className="h-28 w-full rounded-md object-cover"
                />
              ) : (
                <>
                  <ImagePlus className="h-5 w-5 text-[#8C6A4A] mb-1.5" />
                  <span className="text-xs text-[#665F57]">Upload room or material photo</span>
                </>
              )}
              <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={handleFileChange} />
            </label>
            {photoPreview && (
              <button
                type="button"
                onClick={() => {
                  setPhotoPreview(null);
                  setPhotoData(null);
                }}
                className="mt-1.5 text-xs text-[#665F57] hover:text-[#9E3535] cursor-pointer"
              >
                Remove photo
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={handleSuggest}
            disabled={loading}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#8C6A4A] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#73553A] transition-colors disabled:opacity-60 cursor-pointer"
          >
            <Sparkles className="h-4 w-4" />
            {loading ? 'Finding best matches...' : 'Find Matching Materials'}
          </button>

          <p className="text-[11px] text-[#665F57]">
            Suggestions use only real products, prices, and stock stored in the showroom database. You make the final choice.
          </p>
        </div>

        {/* Results */}
        <div className="lg:col-span-8 space-y-5">
          {error && (
            <div className="rounded-xl border border-[#9E3535]/30 bg-[#9E3535]/5 p-4 text-sm text-[#9E3535]">
              {error}
            </div>
          )}

          {summary && (
            <div className="rounded-xl border border-[#E4DDD2] bg-white p-5">
              <div className="text-xs font-medium text-[#8C6A4A]">Recommended Colour & Material Harmony</div>
              <p className="mt-1.5 text-sm text-[#1F1D1A] leading-relaxed">{summary}</p>
            </div>
          )}

          {recommendations.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {recommendations.map((rec) => {
                const p = rec.product;
                if (!p) return null;
                return (
                  <div
                    key={rec.productId}
                    className="flex flex-col rounded-xl border border-[#E4DDD2] bg-white overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectProduct(p)}
                      className="aspect-[16/10] w-full overflow-hidden bg-[#EFEAE1] cursor-pointer"
                    >
                      <img
                        src={p.imageUrl}
                        alt={p.name}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    </button>
                    <div className="flex flex-1 flex-col p-5">
                      <div className="text-xs font-medium text-[#8C6A4A]">{rec.roleLabel}</div>
                      <h3 className="mt-1 text-base font-semibold text-[#1F1D1A]">{p.name}</h3>
                      <p className="mt-1 text-xs text-[#665F57] tabular-nums">
                        {formatINR(p.sellingPrice)} / {unitLabel(p.unitType)} · {p.totalAvailable} available
                      </p>
                      <p className="mt-3 text-xs text-[#1F1D1A] leading-relaxed bg-[#F7F4EF] rounded-lg p-3">
                        {rec.reason}
                      </p>
                      <div className="mt-auto pt-4 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onAddToCart(p, 1)}
                          className="flex-1 rounded-lg bg-[#1F1D1A] px-3 py-2 text-xs font-medium text-white hover:bg-[#8C6A4A] transition-colors cursor-pointer"
                        >
                          Add to Cart
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenIn3D(p)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#E4DDD2] px-3 py-2 text-xs font-medium text-[#1F1D1A] hover:border-[#8C6A4A] transition-colors cursor-pointer"
                        >
                          <Layers className="h-3.5 w-3.5" />
                          3D View
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="rounded-xl border border-[#E4DDD2] bg-white p-12 text-center">
              <p className="font-display-serif text-2xl text-[#1F1D1A]">
                Build a cohesive palette in seconds
              </p>
              <p className="mt-2 text-sm text-[#665F57] max-w-md mx-auto">
                Choose a base marble or tile on the left—or upload a photograph of your room—then select Find Matching Materials.
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
