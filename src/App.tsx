import React, { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  ArrowRight,
  Layers,
  LogOut,
  MapPin,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { auth, authFetch, logOut, signInWithGoogle } from './lib/firebase';
import {
  formatINR,
  roleDisplayLabel,
  unitLabel,
  type AppUserProfile,
  type BranchInfo,
  type BusinessInfo,
  type CartItem,
  type ProductItem,
  type RoomDesignItem,
} from './types';
import { ProductCard } from './components/ProductCard';
import { RoomDesigner3D } from './components/RoomDesigner3D';
import { AIMatcherPanel } from './components/AIMatcherPanel';
import { OwnerDashboard } from './components/OwnerDashboard';
import { WorkerDashboard } from './components/WorkerDashboard';
import { CustomerAccount } from './components/CustomerAccount';

type Mode = 'customer' | 'worker' | 'owner';
type CustomerPage = 'home' | 'products' | 'designer' | 'ai' | 'showrooms' | 'orders';

const HERO_IMG = '/src/assets/images/hero_marble_interior_1798552283149.jpg';
const CATEGORY_CARDS = [
  { key: 'Marbles', title: 'Italian & Indian Marbles', subtitle: 'Calacatta, Crema Marfil & Statuario', img: '/src/assets/images/cat_italian_marble_1798552284978.jpg' },
  { key: 'Tiles', title: 'Porcelain & Wall Tiles', subtitle: 'Large-format matte & ribbed textures', img: '/src/assets/images/cat_porcelain_tiles_1798552283849.jpg' },
  { key: 'Granites', title: 'Kitchen Granites', subtitle: 'Honed Nero Bronze & Kashmir Ivory', img: '/src/assets/images/cat_granite_counter_1798552283550.jpg' },
  { key: 'Sanitaryware', title: 'Sanitaryware & Bath', subtitle: 'Ceramic basins & brushed bronze mixers', img: '/src/assets/images/cat_sanitaryware_1798552284500.jpg' },
  { key: 'Decorative', title: 'Decorative Wall Panels', subtitle: 'Fluted walnut & carved travertine', img: '/src/assets/images/cat_decorative_panels_1798552285642.jpg' },
];

export default function App() {
  const [mode, setMode] = useState<Mode>('customer');
  const [page, setPage] = useState<CustomerPage>('home');

  const [business, setBusiness] = useState<BusinessInfo | null>(null);
  const [branches, setBranches] = useState<BranchInfo[]>([]);
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  const [appUser, setAppUser] = useState<AppUserProfile | null>(null);
  const [savedDesigns, setSavedDesigns] = useState<RoomDesignItem[]>([]);
  const [toast, setToast] = useState<string | null>(null);

  // Filters & Comparison
  const [selectedBranchId, setSelectedBranchId] = useState<number | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [finishFilter, setFinishFilter] = useState<string>('All');
  const [usageFilter, setUsageFilter] = useState<string>('All');
  const [searchTerm, setSearchTerm] = useState('');
  const [favourites, setFavourites] = useState<number[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('sbms_favs') || '[]');
    } catch {
      return [];
    }
  });
  const [compareIds, setCompareIds] = useState<number[]>([]);
  const [showCompareModal, setShowCompareModal] = useState(false);

  // Product detail & cross-feature links
  const [activeProduct, setActiveProduct] = useState<ProductItem | null>(null);
  const [designerInitialProductId, setDesignerInitialProductId] = useState<number | null>(null);
  const [aiInitialProductId, setAiInitialProductId] = useState<number | null>(null);

  // Cart & Checkout
  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('sbms_cart') || '[]');
    } catch {
      return [];
    }
  });
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutForm, setCheckoutForm] = useState({
    branchId: '',
    customerName: '',
    customerPhone: '',
    deliveryAddress: '',
    fulfillmentType: 'delivery' as 'delivery' | 'collection',
    installRequested: false,
  });
  const [placingOrder, setPlacingOrder] = useState(false);

  // Showroom appointment form
  const [apptForm, setApptForm] = useState({
    branchId: '',
    customerName: '',
    phone: '',
    type: 'showroom_visit' as 'showroom_visit' | 'site_measurement',
    preferredDate: new Date(Date.now() + 86400000 * 2).toISOString().slice(0, 10),
    notes: '',
  });

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };

  const loadCatalog = async () => {
    setCatalogLoading(true);
    setCatalogError(null);
    try {
      const res = await fetch('/api/public/catalog');
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not load catalog.');
      setBusiness(json.business);
      setBranches(json.branches ?? []);
      setProducts(json.products ?? []);
      if (json.branches?.length > 0) {
        const firstId = String(json.branches[0].id);
        setCheckoutForm((f) => ({ ...f, branchId: f.branchId || firstId }));
        setApptForm((f) => ({ ...f, branchId: f.branchId || firstId }));
      }
    } catch (err) {
      setCatalogError(err instanceof Error ? err.message : 'Unable to reach showroom server.');
    } finally {
      setCatalogLoading(false);
    }
  };

  useEffect(() => {
    loadCatalog();
  }, []);

  useEffect(() => {
    localStorage.setItem('sbms_favs', JSON.stringify(favourites));
  }, [favourites]);

  useEffect(() => {
    localStorage.setItem('sbms_cart', JSON.stringify(cart));
  }, [cart]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setAppUser(null);
        setSavedDesigns([]);
        setMode('customer');
        return;
      }
      try {
        const res = await authFetch('/api/auth/me');
        if (res.ok) {
          const json = await res.json();
          setAppUser(json.user);
          setCheckoutForm((f) => ({
            ...f,
            customerName: f.customerName || json.user.name || '',
          }));
          // Load saved designs for this signed-in user
          const dRes = await authFetch('/api/designs');
          if (dRes.ok) {
            const dJson = await dRes.json();
            setSavedDesigns(dJson.designs ?? []);
          }
        }
      } catch {
        // Keep guest browsing smooth
      }
    });
    return () => unsub();
  }, []);

  const handleSignIn = async () => {
    try {
      await signInWithGoogle();
      notify('Signed in successfully.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Sign-in was cancelled.');
    }
  };

  const handleSignOut = async () => {
    await logOut();
    setMode('customer');
    setPage('home');
    notify('Signed out.');
  };

  const toggleFavourite = (id: number) => {
    setFavourites((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleCompare = (id: number) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 4) {
        notify('You can compare up to 4 products at a time.');
        return prev;
      }
      return [...prev, id];
    });
  };

  const addToCart = (product: ProductItem, qty = 1) => {
    setCart((prev) => {
      const existing = prev.find((i) => i.product.id === product.id);
      if (existing) {
        return prev.map((i) =>
          i.product.id === product.id ? { ...i, quantity: i.quantity + qty } : i,
        );
      }
      return [...prev, { product, quantity: qty }];
    });
    notify(`Added ${product.name} to cart.`);
  };

  const updateCartQty = (productId: number, delta: number) => {
    setCart((prev) =>
      prev
        .map((i) => (i.product.id === productId ? { ...i, quantity: i.quantity + delta } : i))
        .filter((i) => i.quantity > 0),
    );
  };

  const cartSubtotal = cart.reduce((sum, i) => sum + i.product.sellingPrice * i.quantity, 0);
  const taxRate = business?.defaultTaxRate ?? 18;
  const cartTax = Math.round((cartSubtotal * taxRate) / 100);
  const cartTotal = cartSubtotal + cartTax;
  const cartCount = cart.length;

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      if (categoryFilter !== 'All' && p.category !== categoryFilter) return false;
      if (finishFilter !== 'All' && p.finish !== finishFilter) return false;
      if (usageFilter !== 'All' && p.usage !== usageFilter && p.usage !== 'Both') return false;
      if (selectedBranchId) {
        const stock = p.stockByBranch.find((s) => s.branchId === selectedBranchId)?.availableQty ?? 0;
        if (stock <= 0) return false;
      }
      const q = searchTerm.trim().toLowerCase();
      if (q) {
        const hay = `${p.name} ${p.code} ${p.brand} ${p.colour} ${p.category} ${p.finish}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [products, categoryFilter, finishFilter, usageFilter, selectedBranchId, searchTerm]);

  const handlePlaceOrderOrQuote = async (kind: 'order' | 'quote') => {
    if (!appUser) {
      await handleSignIn();
      return;
    }
    if (!checkoutForm.customerName.trim() || !checkoutForm.customerPhone.trim()) {
      notify('Please enter your name and mobile number.');
      return;
    }
    setPlacingOrder(true);
    try {
      const endpoint = kind === 'order' ? '/api/orders' : '/api/quotations';
      const res = await authFetch(endpoint, {
        method: 'POST',
        body: JSON.stringify({
          branchId: Number(checkoutForm.branchId || branches[0]?.id),
          customerName: checkoutForm.customerName.trim(),
          customerPhone: checkoutForm.customerPhone.trim(),
          deliveryAddress: checkoutForm.deliveryAddress.trim(),
          fulfillmentType: checkoutForm.fulfillmentType,
          installRequested: checkoutForm.installRequested,
          idempotencyKey: kind === 'order' ? `cust-ord-${Date.now()}` : undefined,
          items: cart.map((i) => ({ productId: i.product.id, quantity: i.quantity })),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      setCart([]);
      setCartOpen(false);
      notify(
        kind === 'order'
          ? `Order ${json.order.orderNumber} received! Visible immediately to the showroom.`
          : `Quotation ${json.quotation.quoteNumber} requested from the showroom.`,
      );
      setPage('orders');
      loadCatalog();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to submit request.');
    } finally {
      setPlacingOrder(false);
    }
  };

  const handleSaveDesign = async (payload: any) => {
    if (!appUser) {
      throw new Error('Please sign in with Google first to save your 3D room design.');
    }
    const res = await authFetch('/api/designs', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || 'Could not save design.');
    setSavedDesigns((prev) => [json.design, ...prev]);
  };

  const handleBookAppointment = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/public/appointments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...apptForm,
          branchId: Number(apptForm.branchId || branches[0]?.id),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      notify('Appointment booked. Our showroom team will confirm shortly.');
      setApptForm((f) => ({ ...f, customerName: '', phone: '', notes: '' }));
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not book appointment.');
    }
  };

  const openIn3D = (p: ProductItem) => {
    setDesignerInitialProductId(p.id);
    setActiveProduct(null);
    setMode('customer');
    setPage('designer');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openInAI = (p: ProductItem) => {
    setAiInitialProductId(p.id);
    setActiveProduct(null);
    setMode('customer');
    setPage('ai');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const isStaff = appUser && appUser.role !== 'customer';
  const compareProducts = products.filter((p) => compareIds.includes(p.id));

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F4EF] text-[#1F1D1A]">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 border-b border-[#E4DDD2] bg-[#F7F4EF]/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-8 px-4 sm:px-6">
          {/* Zone 1: Single wordmark */}
          <button
            type="button"
            onClick={() => {
              setMode('customer');
              setPage('home');
            }}
            className="font-display-serif text-2xl font-semibold tracking-tight text-[#1F1D1A] whitespace-nowrap shrink-0 cursor-pointer"
          >
            StoneCraft
          </button>

          {/* Zone 2: 5 concise single-line nav links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#665F57]">
            {(
              [
                ['home', 'Home'],
                ['products', 'Products'],
                ['designer', '3D Designer'],
                ['ai', 'AI Match'],
                ['showrooms', 'Showrooms'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setMode('customer');
                  setPage(id);
                }}
                className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  mode === 'customer' && page === id
                    ? 'text-[#1F1D1A] underline underline-offset-8 decoration-[#8C6A4A] decoration-2'
                    : 'hover:text-[#1F1D1A]'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          {/* Zone 3: 1 primary action */}
          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-[#1F1D1A] px-4 py-2 text-xs font-medium text-white hover:bg-[#8C6A4A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ShoppingBag className="h-3.5 w-3.5" />
            Cart{cartCount > 0 ? ` (${cartCount})` : ''}
          </button>
        </div>
      </header>

      {/* Subtle Secondary Workspace & Account Strip */}
      <div className="border-b border-[#E4DDD2] bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-2 text-xs">
          <div className="flex items-center gap-1 overflow-x-auto">
            <button
              type="button"
              onClick={() => setMode('customer')}
              className={`px-3 py-1 rounded-md font-medium whitespace-nowrap cursor-pointer transition-colors ${
                mode === 'customer' ? 'bg-[#EFEAE1] text-[#1F1D1A]' : 'text-[#665F57] hover:text-[#1F1D1A]'
              }`}
            >
              Customer Store
            </button>
            {isStaff && (
              <>
                <button
                  type="button"
                  onClick={() => setMode('worker')}
                  className={`px-3 py-1 rounded-md font-medium whitespace-nowrap cursor-pointer transition-colors ${
                    mode === 'worker' ? 'bg-[#EFEAE1] text-[#1F1D1A]' : 'text-[#665F57] hover:text-[#1F1D1A]'
                  }`}
                >
                  Worker Desk
                </button>
                <button
                  type="button"
                  onClick={() => setMode('owner')}
                  className={`px-3 py-1 rounded-md font-medium whitespace-nowrap cursor-pointer transition-colors ${
                    mode === 'owner' ? 'bg-[#EFEAE1] text-[#1F1D1A]' : 'text-[#665F57] hover:text-[#1F1D1A]'
                  }`}
                >
                  Owner Console
                </button>
              </>
            )}
          </div>

          <div className="flex items-center gap-4 text-[#665F57]">
            {appUser ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setMode('customer');
                    setPage('orders');
                  }}
                  className="hover:text-[#1F1D1A] whitespace-nowrap cursor-pointer"
                >
                  My Orders
                </button>
                <span className="hidden sm:inline text-[#1F1D1A]">
                  {appUser.name} · {roleDisplayLabel(appUser.role)}
                </span>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="inline-flex items-center gap-1 hover:text-[#9E3535] whitespace-nowrap cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign Out
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={handleSignIn}
                className="font-medium text-[#8C6A4A] hover:underline whitespace-nowrap cursor-pointer"
              >
                Sign In for Orders & Owner Access
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Toast Notice */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 rounded-lg border border-[#E4DDD2] bg-[#1F1D1A] px-4 py-3 text-xs font-medium text-white shadow-xl">
          {toast}
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 mx-auto w-full max-w-7xl px-4 sm:px-6 py-8 md:py-12">
        {catalogError && (
          <div className="mb-8 rounded-xl border border-[#9E3535]/30 bg-white p-5 text-sm text-[#9E3535]">
            {catalogError}
          </div>
        )}

        {/* OWNER DASHBOARD */}
        {mode === 'owner' && appUser && (
          <OwnerDashboard currentUser={appUser} onCatalogRefresh={loadCatalog} />
        )}

        {/* WORKER DASHBOARD */}
        {mode === 'worker' && appUser && (
          <WorkerDashboard
            currentUser={appUser}
            onOpen3DDesigner={(p) => {
              if (p) setDesignerInitialProductId(p.id);
              setMode('customer');
              setPage('designer');
            }}
            onCatalogRefresh={loadCatalog}
          />
        )}

        {/* CUSTOMER WEBSITE */}
        {mode === 'customer' && page === 'home' && (
          <div className="space-y-16">
            {/* Editorial Hero Banner */}
            <section className="relative overflow-hidden rounded-2xl border border-[#E4DDD2] bg-[#1F1D1A] min-h-[460px] md:min-h-[540px] flex items-end">
              <img
                src={HERO_IMG}
                alt="Luxury interior featuring Calacatta marble flooring and warm minimalist decor"
                className="absolute inset-0 h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/35 to-transparent" />
              <div className="relative z-10 max-w-2xl p-8 md:p-14 text-white space-y-5">
                <div className="text-xs tracking-wide text-white/80">
                  SBMS 2.0 · Marble, Granite, Tiles & Bath Atelier
                </div>
                <h1 className="font-display-serif text-4xl sm:text-5xl md:text-6xl font-semibold leading-[1.08]">
                  Thoughtful surfaces for calm, lasting homes
                </h1>
                <p className="text-sm sm:text-base text-white/85 leading-relaxed max-w-xl">
                  Explore live showroom inventory across Kadapa, Rajampeta, and Tirupati—then preview slabs and tiles inside your own room in interactive 3D.
                </p>
                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setPage('products')}
                    className="inline-flex items-center gap-2 rounded-lg bg-[#8C6A4A] px-5 py-3 text-sm font-medium text-white hover:bg-[#73553A] transition-colors cursor-pointer"
                  >
                    Explore Products
                    <ArrowRight className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPage('designer')}
                    className="inline-flex items-center gap-2 rounded-lg bg-white/95 px-5 py-3 text-sm font-medium text-[#1F1D1A] hover:bg-white transition-colors cursor-pointer"
                  >
                    <Layers className="h-4 w-4" />
                    Launch 3D Room Designer
                  </button>
                </div>
              </div>
            </section>

            {/* Explore Categories */}
            <section className="space-y-6">
              <div className="flex items-end justify-between gap-4">
                <div>
                  <h2 className="font-display-serif text-3xl font-semibold text-[#1F1D1A]">
                    Curated Collections
                  </h2>
                  <p className="mt-1 text-sm text-[#665F57]">
                    Natural stone, architectural tiles, kitchen surfaces, and bath fixtures.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCategoryFilter('All');
                    setPage('products');
                  }}
                  className="text-sm font-medium text-[#8C6A4A] hover:underline whitespace-nowrap cursor-pointer"
                >
                  View all products →
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                {CATEGORY_CARDS.map((cat) => (
                  <button
                    key={cat.key}
                    type="button"
                    onClick={() => {
                      setCategoryFilter(cat.key);
                      setPage('products');
                    }}
                    className="group text-left rounded-xl border border-[#E4DDD2] bg-white overflow-hidden transition-all hover:-translate-y-0.5 hover:shadow-md cursor-pointer"
                  >
                    <div className="aspect-[4/3] overflow-hidden bg-[#EFEAE1]">
                      <img
                        src={cat.img}
                        alt={cat.title}
                        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                      />
                    </div>
                    <div className="p-4">
                      <div className="text-sm font-semibold text-[#1F1D1A]">{cat.key}</div>
                      <div className="mt-0.5 text-xs text-[#665F57]">{cat.subtitle}</div>
                    </div>
                  </button>
                ))}
              </div>
            </section>

            {/* Trending Products */}
            <section className="space-y-6">
              <div className="flex items-end justify-between gap-4">
                <div>
                  <h2 className="font-display-serif text-3xl font-semibold text-[#1F1D1A]">
                    Trending at Our Showrooms
                  </h2>
                  <p className="mt-1 text-sm text-[#665F57]">
                    Customer favourites with live pricing and branch availability.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPage('ai')}
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-[#8C6A4A] hover:underline whitespace-nowrap cursor-pointer"
                >
                  <Sparkles className="h-4 w-4" />
                  Try AI Matching
                </button>
              </div>
              {catalogLoading ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                  {[1, 2, 3].map((i) => (
                    <div key={i} className="h-80 rounded-xl border border-[#E4DDD2] bg-white animate-pulse" />
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                  {products
                    .filter((p) => p.isTrending)
                    .slice(0, 6)
                    .map((p) => (
                      <ProductCard
                        key={p.id}
                        product={p}
                        selectedBranchId={selectedBranchId}
                        isFavourite={favourites.includes(p.id)}
                        isComparing={compareIds.includes(p.id)}
                        onToggleFavourite={toggleFavourite}
                        onToggleCompare={toggleCompare}
                        onSelect={setActiveProduct}
                        onAddToCart={addToCart}
                      />
                    ))}
                </div>
              )}
            </section>
          </div>
        )}

        {/* PRODUCTS CATALOGUE */}
        {mode === 'customer' && page === 'products' && (
          <section className="space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h1 className="font-display-serif text-3xl md:text-4xl font-semibold text-[#1F1D1A]">
                  Product Catalogue
                </h1>
                <p className="mt-1 text-sm text-[#665F57]">
                  Filter by material, finish, indoor/outdoor use, or live branch stock.
                </p>
              </div>
              {compareIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowCompareModal(true)}
                  className="rounded-lg bg-[#8C6A4A] px-4 py-2 text-xs font-medium text-white hover:bg-[#73553A] cursor-pointer"
                >
                  Compare Selected ({compareIds.length})
                </button>
              )}
            </div>

            {/* Clean filter bar */}
            <div className="rounded-xl border border-[#E4DDD2] bg-white p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-[#665F57] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search name, brand, code..."
                  className="w-full rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] pl-8 pr-3 py-2 text-xs"
                />
              </div>
              <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className="rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-3 py-2">
                <option value="All">All Categories</option>
                <option value="Marbles">Marbles</option>
                <option value="Tiles">Tiles</option>
                <option value="Granites">Granites</option>
                <option value="Kitchen">Kitchen</option>
                <option value="Bathroom">Bathroom</option>
                <option value="Sanitaryware">Sanitaryware</option>
                <option value="Decorative">Decorative</option>
              </select>
              <select value={finishFilter} onChange={(e) => setFinishFilter(e.target.value)} className="rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-3 py-2">
                <option value="All">All Finishes</option>
                <option value="Honed">Honed</option>
                <option value="Matte">Matte</option>
                <option value="Polished">Polished</option>
                <option value="Textured">Textured</option>
                <option value="Fluted">Fluted</option>
                <option value="Brushed">Brushed</option>
              </select>
              <select value={usageFilter} onChange={(e) => setUsageFilter(e.target.value)} className="rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-3 py-2">
                <option value="All">Indoor & Outdoor</option>
                <option value="Indoor">Indoor Only</option>
                <option value="Outdoor">Outdoor Suitable</option>
              </select>
              <select
                value={selectedBranchId ?? ''}
                onChange={(e) => setSelectedBranchId(e.target.value ? Number(e.target.value) : null)}
                className="rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-3 py-2"
              >
                <option value="">All Branches</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>In Stock · {b.city}</option>
                ))}
              </select>
            </div>

            {filteredProducts.length === 0 ? (
              <div className="rounded-xl border border-[#E4DDD2] bg-white p-12 text-center text-sm text-[#665F57]">
                No products match your filters. Try clearing one filter above.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {filteredProducts.map((p) => (
                  <ProductCard
                    key={p.id}
                    product={p}
                    selectedBranchId={selectedBranchId}
                    isFavourite={favourites.includes(p.id)}
                    isComparing={compareIds.includes(p.id)}
                    onToggleFavourite={toggleFavourite}
                    onToggleCompare={toggleCompare}
                    onSelect={setActiveProduct}
                    onAddToCart={addToCart}
                  />
                ))}
              </div>
            )}
          </section>
        )}

        {/* 3D ROOM DESIGNER */}
        {mode === 'customer' && page === 'designer' && (
          <RoomDesigner3D
            products={products}
            savedDesigns={savedDesigns}
            initialFloorProductId={designerInitialProductId}
            onSaveDesign={handleSaveDesign}
            onAddItemsToQuote={(items) => {
              items.forEach(({ product, quantity }) => addToCart(product, quantity));
              setCartOpen(true);
            }}
          />
        )}

        {/* AI MATERIAL MATCHING */}
        {mode === 'customer' && page === 'ai' && (
          <AIMatcherPanel
            products={products}
            branches={branches}
            selectedBranchId={selectedBranchId}
            initialProductId={aiInitialProductId}
            onSelectProduct={setActiveProduct}
            onAddToCart={addToCart}
            onOpenIn3D={openIn3D}
          />
        )}

        {/* SHOWROOMS & APPOINTMENT BOOKING */}
        {mode === 'customer' && page === 'showrooms' && (
          <section className="space-y-10">
            <div>
              <h1 className="font-display-serif text-3xl md:text-4xl font-semibold text-[#1F1D1A]">
                Showrooms & Site Measurements
              </h1>
              <p className="mt-1 text-sm text-[#665F57]">
                Visit any branch to view full marble slabs, porcelain textures, and bath displays in person.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {branches.map((b) => (
                <div key={b.id} className="rounded-xl border border-[#E4DDD2] bg-white p-6 space-y-2.5">
                  <div className="inline-flex items-center gap-1.5 text-xs text-[#8C6A4A] font-medium">
                    <MapPin className="h-3.5 w-3.5" />
                    {b.city}
                  </div>
                  <h3 className="text-lg font-semibold text-[#1F1D1A]">{b.name}</h3>
                  <p className="text-xs text-[#665F57] leading-relaxed">{b.address}</p>
                  <div className="pt-2 border-t border-[#F0EAE0] text-xs space-y-1 text-[#1F1D1A]">
                    <div className="tabular-nums">{b.phone}</div>
                    <div className="text-[#665F57]">{b.workingHours}</div>
                  </div>
                </div>
              ))}
            </div>

            <form
              onSubmit={handleBookAppointment}
              className="rounded-xl border border-[#E4DDD2] bg-white p-8 max-w-2xl space-y-4"
            >
              <h2 className="font-display-serif text-2xl font-semibold">
                Book a Showroom Visit or Site Measurement
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <input required placeholder="Your Name" value={apptForm.customerName} onChange={(e) => setApptForm((f) => ({ ...f, customerName: e.target.value }))} className="rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-3.5 py-2.5" />
                <input required placeholder="Mobile Number" value={apptForm.phone} onChange={(e) => setApptForm((f) => ({ ...f, phone: e.target.value }))} className="rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-3.5 py-2.5" />
                <select value={apptForm.branchId} onChange={(e) => setApptForm((f) => ({ ...f, branchId: e.target.value }))} className="rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-3.5 py-2.5">
                  {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
                <select value={apptForm.type} onChange={(e) => setApptForm((f) => ({ ...f, type: e.target.value as 'showroom_visit' | 'site_measurement' }))} className="rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-3.5 py-2.5">
                  <option value="showroom_visit">Showroom Visit</option>
                  <option value="site_measurement">Site Measurement</option>
                </select>
                <input type="date" value={apptForm.preferredDate} onChange={(e) => setApptForm((f) => ({ ...f, preferredDate: e.target.value }))} className="rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-3.5 py-2.5" />
                <input placeholder="Room / requirement note" value={apptForm.notes} onChange={(e) => setApptForm((f) => ({ ...f, notes: e.target.value }))} className="rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-3.5 py-2.5" />
              </div>
              <button type="submit" className="rounded-lg bg-[#8C6A4A] px-6 py-2.5 text-sm font-medium text-white hover:bg-[#73553A] cursor-pointer">
                Confirm Booking
              </button>
            </form>
          </section>
        )}

        {/* MY ORDERS */}
        {mode === 'customer' && page === 'orders' && (
          appUser ? (
            <CustomerAccount
              user={appUser}
              products={products}
              favouriteIds={favourites}
              onOpenDesign={() => setPage('designer')}
              onSelectProduct={setActiveProduct}
            />
          ) : (
            <div className="rounded-xl border border-[#E4DDD2] bg-white p-12 text-center space-y-4">
              <h2 className="font-display-serif text-3xl">Sign in to view your orders & saved designs</h2>
              <p className="text-sm text-[#665F57] max-w-md mx-auto">
                No account is required to browse products or use the 3D Room Designer. Sign in only when saving designs or placing orders.
              </p>
              <button
                type="button"
                onClick={handleSignIn}
                className="rounded-lg bg-[#8C6A4A] px-6 py-2.5 text-sm font-medium text-white hover:bg-[#73553A] cursor-pointer"
              >
                Sign In with Google
              </button>
            </div>
          )
        )}
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-[#E4DDD2] bg-white py-10 mt-12">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 flex flex-wrap items-center justify-between gap-4 text-xs text-[#665F57]">
          <div>
            <span className="font-display-serif text-lg font-semibold text-[#1F1D1A] mr-3">
              {business?.name ?? 'StoneCraft Atelier'}
            </span>
            <span>Kadapa · Rajampeta · Tirupati</span>
          </div>
          <div>SBMS 2.0 · Smart Business &amp; Interior Management System</div>
        </div>
      </footer>

      {/* Product Detail Modal */}
      {activeProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
          <div className="relative w-full max-w-3xl rounded-2xl bg-white border border-[#E4DDD2] overflow-hidden grid grid-cols-1 md:grid-cols-2">
            <button
              type="button"
              onClick={() => setActiveProduct(null)}
              className="absolute top-4 right-4 z-10 inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/95 border border-[#E4DDD2] text-[#1F1D1A] cursor-pointer"
              aria-label="Close product details"
            >
              <X className="h-4 w-4" />
            </button>
            <div className="bg-[#EFEAE1] aspect-square md:aspect-auto">
              <img src={activeProduct.imageUrl} alt={activeProduct.name} className="h-full w-full object-cover" />
            </div>
            <div className="p-7 flex flex-col gap-4">
              <div>
                <div className="text-xs text-[#665F57]">
                  {activeProduct.brand} · {activeProduct.category} · {activeProduct.code}
                </div>
                <h2 className="mt-1 font-display-serif text-3xl font-semibold text-[#1F1D1A]">
                  {activeProduct.name}
                </h2>
              </div>
              <div className="text-xl font-semibold text-[#1F1D1A] tabular-nums">
                {formatINR(activeProduct.sellingPrice)}
                <span className="ml-1.5 text-xs font-normal text-[#665F57]">
                  per {unitLabel(activeProduct.unitType)}
                </span>
              </div>
              <p className="text-sm text-[#665F57] leading-relaxed">{activeProduct.description}</p>
              <div className="grid grid-cols-2 gap-2 text-xs border-y border-[#F0EAE0] py-3">
                <div><span className="text-[#665F57]">Size:</span> {activeProduct.size}</div>
                <div><span className="text-[#665F57]">Finish:</span> {activeProduct.finish}</div>
                <div><span className="text-[#665F57]">Colour:</span> {activeProduct.colour}</div>
                <div><span className="text-[#665F57]">Use:</span> {activeProduct.usage}</div>
                {activeProduct.unitType === 'box' && (
                  <div className="col-span-2 text-[#665F57]">
                    Coverage: <strong className="text-[#1F1D1A] tabular-nums">{activeProduct.boxCoverageSqft} sq. ft. per box</strong> ({activeProduct.tilesPerBox} tiles/box)
                  </div>
                )}
              </div>
              <div className="text-xs space-y-1">
                <div className="font-medium text-[#1F1D1A]">Live Showroom Stock</div>
                {activeProduct.stockByBranch.map((s) => (
                  <div key={s.branchId} className="flex justify-between text-[#665F57] tabular-nums">
                    <span>{s.branchName}</span>
                    <span className={s.availableQty > 0 ? 'text-[#2F6B4F]' : 'text-[#9E3535]'}>
                      {s.availableQty} {unitLabel(activeProduct.unitType)}
                    </span>
                  </div>
                ))}
              </div>
              <div className="mt-auto pt-2 flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => {
                    addToCart(activeProduct, 1);
                    setActiveProduct(null);
                  }}
                  className="w-full rounded-lg bg-[#1F1D1A] py-2.5 text-sm font-medium text-white hover:bg-[#8C6A4A] transition-colors cursor-pointer"
                >
                  Add to Cart
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => openIn3D(activeProduct)}
                    className="rounded-lg border border-[#E4DDD2] py-2 text-xs font-medium hover:border-[#8C6A4A] cursor-pointer"
                  >
                    Preview in 3D
                  </button>
                  <button
                    type="button"
                    onClick={() => openInAI(activeProduct)}
                    className="rounded-lg border border-[#E4DDD2] py-2 text-xs font-medium hover:border-[#8C6A4A] cursor-pointer"
                  >
                    Find Matches
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Compare Products Modal (up to 4 products) */}
      {showCompareModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
          <div className="w-full max-w-4xl rounded-xl bg-white border border-[#E4DDD2] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display-serif text-2xl font-semibold">Compare Products</h3>
              <button type="button" onClick={() => setShowCompareModal(false)} className="text-xs text-[#665F57] hover:text-[#1F1D1A] cursor-pointer">
                Close
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#E4DDD2]">
                    <th className="py-2 text-left text-[#665F57] font-medium">Attribute</th>
                    {compareProducts.map((p) => (
                      <th key={p.id} className="py-2 px-3 text-left font-semibold text-[#1F1D1A]">
                        {p.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0EAE0]">
                  <tr>
                    <td className="py-2.5 text-[#665F57]">Price</td>
                    {compareProducts.map((p) => (
                      <td key={p.id} className="py-2.5 px-3 tabular-nums font-medium">
                        {formatINR(p.sellingPrice)} / {unitLabel(p.unitType)}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 text-[#665F57]">Category / Brand</td>
                    {compareProducts.map((p) => <td key={p.id} className="py-2.5 px-3">{p.category} · {p.brand}</td>)}
                  </tr>
                  <tr>
                    <td className="py-2.5 text-[#665F57]">Size / Finish</td>
                    {compareProducts.map((p) => <td key={p.id} className="py-2.5 px-3">{p.size} · {p.finish}</td>)}
                  </tr>
                  <tr>
                    <td className="py-2.5 text-[#665F57]">Colour / Use</td>
                    {compareProducts.map((p) => <td key={p.id} className="py-2.5 px-3">{p.colour} · {p.usage}</td>)}
                  </tr>
                  <tr>
                    <td className="py-2.5 text-[#665F57]">Stock Available</td>
                    {compareProducts.map((p) => (
                      <td key={p.id} className="py-2.5 px-3 tabular-nums">{p.totalAvailable} {unitLabel(p.unitType)}</td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Slide-Over Cart & Checkout Drawer */}
      {cartOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/45">
          <div className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E4DDD2] px-6 py-4">
              <h2 className="text-base font-semibold">Shopping Cart & Quotation</h2>
              <button type="button" onClick={() => setCartOpen(false)} className="p-1 text-[#665F57] hover:text-[#1F1D1A] cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              {cart.length === 0 ? (
                <p className="text-sm text-[#665F57] text-center py-12">
                  Your cart is empty. Add products from the catalog or 3D Room Designer.
                </p>
              ) : (
                <>
                  <div className="divide-y divide-[#F0EAE0]">
                    {cart.map((item) => (
                      <div key={item.product.id} className="py-3 flex gap-3">
                        <img src={item.product.imageUrl} alt={item.product.name} className="h-16 w-16 rounded-lg object-cover bg-[#EFEAE1]" />
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-medium truncate">{item.product.name}</div>
                          <div className="text-xs text-[#665F57] tabular-nums">
                            {formatINR(item.product.sellingPrice)} / {unitLabel(item.product.unitType)}
                          </div>
                          <div className="mt-2 flex items-center gap-2">
                            <button type="button" onClick={() => updateCartQty(item.product.id, -1)} className="h-6 w-6 rounded border border-[#E4DDD2] flex items-center justify-center cursor-pointer">
                              <Minus className="h-3 w-3" />
                            </button>
                            <span className="text-xs font-medium tabular-nums w-8 text-center">{item.quantity}</span>
                            <button type="button" onClick={() => updateCartQty(item.product.id, 1)} className="h-6 w-6 rounded border border-[#E4DDD2] flex items-center justify-center cursor-pointer">
                              <Plus className="h-3 w-3" />
                            </button>
                            <button type="button" onClick={() => setCart((p) => p.filter((x) => x.product.id !== item.product.id))} className="ml-auto text-[#665F57] hover:text-[#9E3535] cursor-pointer">
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="space-y-3 border-t border-[#E4DDD2] pt-4 text-xs">
                    <select value={checkoutForm.branchId} onChange={(e) => setCheckoutForm((f) => ({ ...f, branchId: e.target.value }))} className="w-full rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-3 py-2">
                      {branches.map((b) => <option key={b.id} value={b.id}>Branch: {b.name}</option>)}
                    </select>
                    <input placeholder="Your Full Name" value={checkoutForm.customerName} onChange={(e) => setCheckoutForm((f) => ({ ...f, customerName: e.target.value }))} className="w-full rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-3 py-2" />
                    <input placeholder="Mobile Number" value={checkoutForm.customerPhone} onChange={(e) => setCheckoutForm((f) => ({ ...f, customerPhone: e.target.value }))} className="w-full rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-3 py-2" />
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setCheckoutForm((f) => ({ ...f, fulfillmentType: 'delivery' }))}
                        className={`py-2 rounded-lg border text-xs font-medium cursor-pointer ${checkoutForm.fulfillmentType === 'delivery' ? 'border-[#8C6A4A] bg-[#8C6A4A]/10' : 'border-[#E4DDD2]'}`}
                      >
                        Delivery
                      </button>
                      <button
                        type="button"
                        onClick={() => setCheckoutForm((f) => ({ ...f, fulfillmentType: 'collection' }))}
                        className={`py-2 rounded-lg border text-xs font-medium cursor-pointer ${checkoutForm.fulfillmentType === 'collection' ? 'border-[#8C6A4A] bg-[#8C6A4A]/10' : 'border-[#E4DDD2]'}`}
                      >
                        Showroom Pickup
                      </button>
                    </div>
                    {checkoutForm.fulfillmentType === 'delivery' && (
                      <input placeholder="Delivery Address" value={checkoutForm.deliveryAddress} onChange={(e) => setCheckoutForm((f) => ({ ...f, deliveryAddress: e.target.value }))} className="w-full rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-3 py-2" />
                    )}
                    <label className="flex items-center gap-2 text-[#665F57] cursor-pointer">
                      <input type="checkbox" checked={checkoutForm.installRequested} onChange={(e) => setCheckoutForm((f) => ({ ...f, installRequested: e.target.checked }))} />
                      Request installation support
                    </label>
                  </div>
                </>
              )}
            </div>

            {cart.length > 0 && (
              <div className="border-t border-[#E4DDD2] bg-[#F7F4EF] p-6 space-y-3">
                <div className="space-y-1 text-xs">
                  <div className="flex justify-between text-[#665F57]"><span>Subtotal</span><span className="tabular-nums">{formatINR(cartSubtotal)}</span></div>
                  <div className="flex justify-between text-[#665F57]"><span>Est. {business?.taxLabel ?? 'GST'} ({taxRate}%)</span><span className="tabular-nums">{formatINR(cartTax)}</span></div>
                  <div className="flex justify-between text-base font-semibold pt-1"><span>Estimated Total</span><span className="tabular-nums">{formatINR(cartTotal)}</span></div>
                </div>
                <button
                  type="button"
                  disabled={placingOrder}
                  onClick={() => handlePlaceOrderOrQuote('order')}
                  className="w-full rounded-lg bg-[#8C6A4A] py-2.5 text-sm font-medium text-white hover:bg-[#73553A] disabled:opacity-60 cursor-pointer"
                >
                  {appUser ? (placingOrder ? 'Submitting...' : 'Place Order') : 'Sign In & Place Order'}
                </button>
                <button
                  type="button"
                  disabled={placingOrder}
                  onClick={() => handlePlaceOrderOrQuote('quote')}
                  className="w-full rounded-lg border border-[#E4DDD2] bg-white py-2 text-xs font-medium text-[#1F1D1A] hover:border-[#8C6A4A] cursor-pointer"
                >
                  Request Final Showroom Quotation
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
