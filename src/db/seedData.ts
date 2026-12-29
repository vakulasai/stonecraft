import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  activityLogs,
  branches,
  branchInventory,
  businesses,
  customers,
  expenses,
  notifications,
  orderItems,
  orders,
  payments,
  products,
  quotationItems,
  quotations,
  roomDesigns,
  stockLogs,
  stockTransfers,
  suppliers,
  users,
} from './schema.ts';

// Exact generated image assets from this project
const IMG_MARBLE = '/src/assets/images/cat_italian_marble_1798552284978.jpg';
const IMG_TILES = '/src/assets/images/cat_porcelain_tiles_1798552283849.jpg';
const IMG_GRANITE = '/src/assets/images/cat_granite_counter_1798552283550.jpg';
const IMG_SANITARY = '/src/assets/images/cat_sanitaryware_1798552284500.jpg';
const IMG_PANELS = '/src/assets/images/cat_decorative_panels_1798552285642.jpg';
const IMG_HERO = '/src/assets/images/hero_marble_interior_1798552283149.jpg';

let seedPromise: Promise<number> | null = null;

export async function ensureSeeded(): Promise<number> {
  if (seedPromise) return seedPromise;
  seedPromise = runSeed().catch((err) => {
    seedPromise = null;
    throw err;
  });
  return seedPromise;
}

async function runSeed(): Promise<number> {
  const existing = await db.select().from(businesses).limit(1);
  if (existing.length > 0) {
    return existing[0].id;
  }

  // 1. Default Business
  const [biz] = await db
    .insert(businesses)
    .values({
      name: 'StoneCraft Atelier',
      slug: 'stonecraft-atelier',
      tagline: 'Marble, Granite, Tiles & Bath Showrooms',
      currency: 'INR',
      taxLabel: 'GST',
      defaultTaxRate: 18,
      gstNumber: '37AABCS1429B1Z5',
      phone: '+91 98480 44210',
      email: 'concierge@stonecraftatelier.in',
      address: 'RS Road, Kadapa, Andhra Pradesh 516001',
    })
    .returning();

  // 2. Branches (Kadapa, Rajampeta, Tirupati)
  const insertedBranches = await db
    .insert(branches)
    .values([
      {
        businessId: biz.id,
        name: 'Kadapa Flagship',
        code: 'KDP',
        city: 'Kadapa',
        address: '14/280 RS Road, Near Seven Roads Circle, Kadapa 516001',
        phone: '+91 98480 44211',
        workingHours: '9:30 AM – 8:30 PM',
        managerName: 'Raghavendra Reddy',
        isActive: true,
      },
      {
        businessId: biz.id,
        name: 'Rajampeta Showroom',
        code: 'RJP',
        city: 'Rajampeta',
        address: 'NH-40 Bypass Road, Beside Heritage Arcade, Rajampeta 516115',
        phone: '+91 98480 44212',
        workingHours: '9:30 AM – 8:00 PM',
        managerName: 'Lakshmi Narayana',
        isActive: true,
      },
      {
        businessId: biz.id,
        name: 'Tirupati Design Studio',
        code: 'TPT',
        city: 'Tirupati',
        address: 'AIR Bypass Road, Korlagunta, Tirupati 517501',
        phone: '+91 98480 44213',
        workingHours: '10:00 AM – 8:30 PM',
        managerName: 'Priya Venkatesh',
        isActive: true,
      },
    ])
    .returning();

  const [kadapa, rajampeta, tirupati] = insertedBranches;

  // 3. Seeded Staff Roster (demo employee profiles for leaderboard/assignment)
  const insertedStaff = await db
    .insert(users)
    .values([
      {
        uid: 'demo-staff-arjun',
        businessId: biz.id,
        branchId: kadapa.id,
        name: 'Arjun Nair',
        email: 'arjun.nair@stonecraftatelier.in',
        phone: '+91 98490 11001',
        role: 'sales_executive',
        monthlyTarget: 450000,
      },
      {
        uid: 'demo-staff-kavya',
        businessId: biz.id,
        branchId: tirupati.id,
        name: 'Kavya Rao',
        email: 'kavya.rao@stonecraftatelier.in',
        phone: '+91 98490 11002',
        role: 'sales_executive',
        monthlyTarget: 500000,
      },
      {
        uid: 'demo-staff-suresh',
        businessId: biz.id,
        branchId: rajampeta.id,
        name: 'Suresh Babu',
        email: 'suresh.babu@stonecraftatelier.in',
        phone: '+91 98490 11003',
        role: 'sales_executive',
        monthlyTarget: 350000,
      },
      {
        uid: 'demo-staff-raghav',
        businessId: biz.id,
        branchId: kadapa.id,
        name: 'Raghavendra Reddy',
        email: 'raghav@stonecraftatelier.in',
        phone: '+91 98490 11004',
        role: 'branch_manager',
        monthlyTarget: 600000,
      },
      {
        uid: 'demo-staff-priya',
        businessId: biz.id,
        branchId: tirupati.id,
        name: 'Priya Venkatesh',
        email: 'priya@stonecraftatelier.in',
        phone: '+91 98490 11005',
        role: 'branch_manager',
        monthlyTarget: 650000,
      },
    ])
    .returning();

  const [arjun, kavya, suresh] = insertedStaff;

  // 4. Shared Product Catalogue (12 authentic curated products across all categories)
  const productSeeds = [
    {
      code: 'MRB-CAL-01',
      name: 'Calacatta Siena Marble',
      brand: 'Antolini Select',
      category: 'Marbles',
      colour: 'Warm Ivory',
      size: '4 × 8 ft Slab',
      finish: 'Honed',
      usage: 'Indoor',
      unitType: 'sqft',
      boxCoverageSqft: 32,
      tilesPerBox: 1,
      sellingPrice: 385,
      purchasePrice: 270,
      description: 'Italian-inspired ivory marble with flowing taupe and bronze veining. Ideal for serene living room floors and grand foyers.',
      imageUrl: IMG_HERO,
      swatchHex: '#EDE6DA',
      textureStyle: 'marble_calacatta',
      isTrending: true,
      isNewArrival: false,
    },
    {
      code: 'MRB-CRM-02',
      name: 'Crema Marfil Classic',
      brand: 'QuarryLine',
      category: 'Marbles',
      colour: 'Beige',
      size: '2 × 4 ft Slab',
      finish: 'Polished',
      usage: 'Indoor',
      unitType: 'sqft',
      boxCoverageSqft: 16,
      tilesPerBox: 2,
      sellingPrice: 245,
      purchasePrice: 175,
      description: 'Warm sand-beige Spanish marble featuring delicate golden crystalline veins that brighten open-plan interiors.',
      imageUrl: IMG_MARBLE,
      swatchHex: '#DDD0BC',
      textureStyle: 'marble_crema',
      isTrending: true,
      isNewArrival: false,
    },
    {
      code: 'MRB-EMP-03',
      name: 'Statuario Veined White',
      brand: 'Antolini Select',
      category: 'Marbles',
      colour: 'White',
      size: '4 × 8 ft Slab',
      finish: 'Polished',
      usage: 'Indoor',
      unitType: 'sqft',
      boxCoverageSqft: 32,
      tilesPerBox: 1,
      sellingPrice: 460,
      purchasePrice: 330,
      description: 'Architectural white marble with bold cool-grey diagonal veining for statement feature walls and luxury lobbies.',
      imageUrl: IMG_MARBLE,
      swatchHex: '#F0F0EE',
      textureStyle: 'marble_calacatta',
      isTrending: false,
      isNewArrival: true,
    },
    {
      code: 'TIL-TRV-04',
      name: 'Navona Sand Porcelain',
      brand: 'Kajaria Atelier',
      category: 'Tiles',
      colour: 'Sand Beige',
      size: '600 × 1200 mm',
      finish: 'Matte',
      usage: 'Both',
      unitType: 'box',
      boxCoverageSqft: 15.5,
      tilesPerBox: 2,
      sellingPrice: 1480,
      purchasePrice: 1020,
      description: 'Large-format rectified matte porcelain tile with soft limestone grain and anti-slip grip for living areas and terraces.',
      imageUrl: IMG_TILES,
      swatchHex: '#D9CBB5',
      textureStyle: 'tile_travertine',
      isTrending: true,
      isNewArrival: false,
    },
    {
      code: 'TIL-FLW-05',
      name: 'Ribbed Travertine Wall Tile',
      brand: 'Somany Studio',
      category: 'Tiles',
      colour: 'Warm Cream',
      size: '300 × 900 mm',
      finish: 'Textured',
      usage: 'Indoor',
      unitType: 'box',
      boxCoverageSqft: 12,
      tilesPerBox: 4,
      sellingPrice: 1290,
      purchasePrice: 890,
      description: 'Fine vertical fluted relief ceramic wall tile engineered for spa bathrooms, niches, and sunlit feature walls.',
      imageUrl: IMG_TILES,
      swatchHex: '#E2D8C7',
      textureStyle: 'tile_travertine',
      isTrending: true,
      isNewArrival: true,
    },
    {
      code: 'TIL-OAK-06',
      name: 'Warm Oak Plank Tile',
      brand: 'Nitco Natura',
      category: 'Tiles',
      colour: 'Honey Brown',
      size: '200 × 1200 mm',
      finish: 'Matte',
      usage: 'Both',
      unitType: 'box',
      boxCoverageSqft: 14,
      tilesPerBox: 6,
      sellingPrice: 1620,
      purchasePrice: 1150,
      description: 'Waterproof wood-look vitrified plank tiles capturing natural brushed oak warmth for bedrooms and balconies.',
      imageUrl: IMG_PANELS,
      swatchHex: '#A78460',
      textureStyle: 'tile_oak',
      isTrending: false,
      isNewArrival: false,
    },
    {
      code: 'GRN-BLK-07',
      name: 'Nero Bronze Granite',
      brand: 'Deccan Stone',
      category: 'Granites',
      colour: 'Charcoal Black',
      size: '3 × 9 ft Slab',
      finish: 'Honed',
      usage: 'Both',
      unitType: 'sqft',
      boxCoverageSqft: 27,
      tilesPerBox: 1,
      sellingPrice: 295,
      purchasePrice: 198,
      description: 'Dense charcoal-black granite laced with warm bronze-gold mineral veins. Stain-resistant for heavy-use kitchen islands.',
      imageUrl: IMG_GRANITE,
      swatchHex: '#33312E',
      textureStyle: 'granite_black_gold',
      isTrending: true,
      isNewArrival: true,
    },
    {
      code: 'GRN-IVR-08',
      name: 'Kashmir Ivory Granite',
      brand: 'Deccan Stone',
      category: 'Granites',
      colour: 'Ivory Grey',
      size: '3 × 8 ft Slab',
      finish: 'Polished',
      usage: 'Both',
      unitType: 'sqft',
      boxCoverageSqft: 24,
      tilesPerBox: 1,
      sellingPrice: 185,
      purchasePrice: 128,
      description: 'Classic fine-grain ivory granite with subtle smoky speckles, suited for staircases, window sills, and utility counters.',
      imageUrl: IMG_GRANITE,
      swatchHex: '#CFC9BF',
      textureStyle: 'granite_ivory',
      isTrending: false,
      isNewArrival: false,
    },
    {
      code: 'SAN-BAS-09',
      name: 'Aurelia Ceramic Vessel Basin',
      brand: 'Kohler Atelier',
      category: 'Sanitaryware',
      colour: 'Matte Ivory',
      size: '480 × 360 mm',
      finish: 'Matte',
      usage: 'Indoor',
      unitType: 'piece',
      boxCoverageSqft: 1,
      tilesPerBox: 1,
      sellingPrice: 12800,
      purchasePrice: 8900,
      description: 'Hand-finished thin-rim ceramic countertop basin with warm matte glaze that pairs seamlessly with bronze faucets.',
      imageUrl: IMG_SANITARY,
      swatchHex: '#EAE3D6',
      textureStyle: 'ceramic_ivory',
      isTrending: true,
      isNewArrival: true,
    },
    {
      code: 'BTH-MIX-10',
      name: 'Brushed Bronze Wall Mixer',
      brand: 'Jaquar Artize',
      category: 'Bathroom',
      colour: 'Muted Bronze',
      size: 'Standard Concealed',
      finish: 'Brushed',
      usage: 'Indoor',
      unitType: 'unit',
      boxCoverageSqft: 1,
      tilesPerBox: 1,
      sellingPrice: 9600,
      purchasePrice: 6700,
      description: 'Solid brass concealed wall-mounted basin mixer in PVD brushed bronze with ceramic disc cartridge and 10-year warranty.',
      imageUrl: IMG_SANITARY,
      swatchHex: '#8C6A4A',
      textureStyle: 'granite_black_gold',
      isTrending: false,
      isNewArrival: true,
    },
    {
      code: 'KIT-BSK-11',
      name: 'Travertine Kitchen Backsplash',
      brand: 'Kajaria Atelier',
      category: 'Kitchen',
      colour: 'Warm Travertine',
      size: '300 × 600 mm',
      finish: 'Honed',
      usage: 'Indoor',
      unitType: 'box',
      boxCoverageSqft: 12,
      tilesPerBox: 6,
      sellingPrice: 1120,
      purchasePrice: 760,
      description: 'Grease-resistant honed travertine-effect kitchen wall tiles bringing calm warmth behind oak cabinetry and black granite.',
      imageUrl: IMG_GRANITE,
      swatchHex: '#D5C3AA',
      textureStyle: 'tile_travertine',
      isTrending: false,
      isNewArrival: false,
    },
    {
      code: 'DEC-PNL-12',
      name: 'Fluted Walnut Wall Panel',
      brand: 'Linea Craft',
      category: 'Decorative',
      colour: 'Warm Walnut',
      size: '150 × 2700 mm',
      finish: 'Fluted',
      usage: 'Indoor',
      unitType: 'piece',
      boxCoverageSqft: 4.3,
      tilesPerBox: 1,
      sellingPrice: 1850,
      purchasePrice: 1240,
      description: 'Acoustic moisture-resistant WPC fluted timber panels for TV backdrops, bedhead walls, and showroom reception zones.',
      imageUrl: IMG_PANELS,
      swatchHex: '#6F4E37',
      textureStyle: 'panel_fluted_walnut',
      isTrending: true,
      isNewArrival: true,
    },
  ];

  const insertedProducts = await db
    .insert(products)
    .values(productSeeds.map((p) => ({ ...p, businessId: biz.id })))
    .returning();

  // 5. Branch Inventory (deliberate example matching prompt: Kadapa has 40 boxes of Navona Sand, Rajampeta has 80 boxes!)
  const inventoryRows: Array<{
    businessId: number;
    branchId: number;
    productId: number;
    quantity: number;
    reservedQty: number;
    damagedQty: number;
    lowStockThreshold: number;
  }> = [];

  insertedProducts.forEach((p, idx) => {
    const isLowTarget = p.code === 'TIL-TRV-04' || p.code === 'SAN-BAS-09' || p.code === 'MRB-CAL-01';
    const kdpQty = p.code === 'TIL-TRV-04' ? 40 : p.code === 'SAN-BAS-09' ? 8 : isLowTarget ? 22 : 140 + idx * 12;
    const rjpQty = p.code === 'TIL-TRV-04' ? 80 : p.code === 'SAN-BAS-09' ? 18 : 95 + idx * 9;
    const tptQty = p.code === 'TIL-TRV-04' ? 115 : p.code === 'MRB-EMP-03' ? 16 : 120 + idx * 10;

    inventoryRows.push(
      {
        businessId: biz.id,
        branchId: kadapa.id,
        productId: p.id,
        quantity: kdpQty,
        reservedQty: idx % 3 === 0 ? 6 : 0,
        damagedQty: idx === 3 ? 2 : 0,
        lowStockThreshold: p.unitType === 'piece' || p.unitType === 'unit' ? 12 : 45,
      },
      {
        businessId: biz.id,
        branchId: rajampeta.id,
        productId: p.id,
        quantity: rjpQty,
        reservedQty: 0,
        damagedQty: 0,
        lowStockThreshold: p.unitType === 'piece' || p.unitType === 'unit' ? 10 : 35,
      },
      {
        businessId: biz.id,
        branchId: tirupati.id,
        productId: p.id,
        quantity: tptQty,
        reservedQty: idx % 4 === 0 ? 4 : 0,
        damagedQty: idx === 4 ? 1 : 0,
        lowStockThreshold: p.unitType === 'piece' || p.unitType === 'unit' ? 10 : 40,
      },
    );
  });

  await db.insert(branchInventory).values(inventoryRows);

  // Stock logs sample
  await db.insert(stockLogs).values([
    {
      businessId: biz.id,
      branchId: kadapa.id,
      productId: insertedProducts[3].id,
      changeType: 'outgoing',
      quantityDelta: -24,
      note: 'Order #ORD-2026-101 dispatched',
      actorName: 'Raghavendra Reddy',
    },
    {
      businessId: biz.id,
      branchId: rajampeta.id,
      productId: insertedProducts[3].id,
      changeType: 'incoming',
      quantityDelta: 50,
      note: 'Factory shipment batch #KJ-908',
      actorName: 'Lakshmi Narayana',
    },
  ]);

  // Pending transfer request sample (Kadapa needs stock from Rajampeta)
  await db.insert(stockTransfers).values([
    {
      businessId: biz.id,
      transferNumber: 'TRF-2026-001',
      fromBranchId: rajampeta.id,
      toBranchId: kadapa.id,
      productId: insertedProducts[3].id,
      quantity: 30,
      status: 'requested',
      notes: 'Restock Kadapa flagship for upcoming villa project',
      requestedBy: 'Raghavendra Reddy',
    },
  ]);

  // 6. Customers
  const insertedCustomers = await db
    .insert(customers)
    .values([
      {
        businessId: biz.id,
        name: 'Ananya & Vikram Sharma',
        phone: '+91 98481 55201',
        email: 'ananya.sharma@example.com',
        address: 'Plot 42, Jubilee Enclave, Kadapa',
        city: 'Kadapa',
        preferredBranchId: kadapa.id,
        budgetRange: '₹3L – ₹5L',
        roomRequirement: 'Full Villa Flooring & Bathrooms',
        loyaltyPoints: 420,
      },
      {
        businessId: biz.id,
        name: 'Srinivasulu Reddy',
        phone: '+91 98482 66109',
        email: 'srinivas.r@example.com',
        address: '8-44 Bypass Road, Rajampeta',
        city: 'Rajampeta',
        preferredBranchId: rajampeta.id,
        budgetRange: '₹1.5L – ₹2.5L',
        roomRequirement: 'Modular Kitchen & Dining',
        loyaltyPoints: 185,
      },
      {
        businessId: biz.id,
        name: 'Meera & Karthik Iyer',
        phone: '+91 98483 77310',
        email: 'meera.iyer@example.com',
        address: '19 Padmavathi Nagar, Tirupati',
        city: 'Tirupati',
        preferredBranchId: tirupati.id,
        budgetRange: '₹4L – ₹6L',
        roomRequirement: 'Living Room Marble & Master Bath',
        loyaltyPoints: 610,
      },
      {
        businessId: biz.id,
        name: 'Harsha Constructions',
        phone: '+91 98484 88420',
        email: 'procurement@harshabuilds.in',
        address: 'Sapthagiri Circle, Tirupati',
        city: 'Tirupati',
        preferredBranchId: tirupati.id,
        budgetRange: '₹8L+',
        roomRequirement: 'Commercial Lobby & 6 Bathrooms',
        loyaltyPoints: 940,
      },
    ])
    .returning();

  const [c1, c2, c3, c4] = insertedCustomers;

  // 7. Sample Saved 3D Room Design
  await db.insert(roomDesigns).values([
    {
      businessId: biz.id,
      customerId: c1.id,
      title: 'Calm Ivory Living Room',
      roomType: 'Living Room',
      lengthFt: 18,
      widthFt: 14,
      heightFt: 10,
      openingsSqft: 65,
      floorProductId: insertedProducts[0].id,
      wallProductId: insertedProducts[4].id,
      counterProductId: insertedProducts[6].id,
      panelProductId: insertedProducts[11].id,
      lightingPreset: 'golden_hour',
      wastagePercent: 10,
      estimatedTotal: 148500,
    },
  ]);

  // 8. Sample Quotations
  const [q1] = await db
    .insert(quotations)
    .values({
      businessId: biz.id,
      branchId: kadapa.id,
      quoteNumber: 'QT-2026-101',
      customerId: c1.id,
      salesmanId: arjun.id,
      salesmanName: arjun.name,
      status: 'sent',
      subtotal: 124500,
      discount: 4500,
      taxRate: 18,
      taxAmount: 21600,
      total: 141600,
      notes: 'Includes 10% wastage allowance for marble cutting.',
    })
    .returning();

  await db.insert(quotationItems).values([
    {
      quotationId: q1.id,
      productId: insertedProducts[0].id,
      productName: insertedProducts[0].name,
      unitType: 'sqft',
      quantity: 280,
      unitPrice: 385,
      lineTotal: 107800,
    },
    {
      quotationId: q1.id,
      productId: insertedProducts[11].id,
      productName: insertedProducts[11].name,
      unitType: 'piece',
      quantity: 9,
      unitPrice: 1850,
      lineTotal: 16650,
    },
  ]);

  // 9. Sample Connected Orders across all 3 branches
  const insertedOrders = await db
    .insert(orders)
    .values([
      {
        businessId: biz.id,
        branchId: kadapa.id,
        orderNumber: 'ORD-2026-101',
        customerId: c1.id,
        salesmanId: arjun.id,
        salesmanName: arjun.name,
        status: 'delivered',
        fulfillmentType: 'delivery',
        installRequested: true,
        deliveryAddress: c1.address,
        subtotal: 245000,
        discount: 5000,
        taxRate: 18,
        taxAmount: 43200,
        total: 283200,
        paidAmount: 283200,
        dueAmount: 0,
        notes: 'Delivered and signed off by site engineer.',
      },
      {
        businessId: biz.id,
        branchId: rajampeta.id,
        orderNumber: 'ORD-2026-102',
        customerId: c2.id,
        salesmanId: suresh.id,
        salesmanName: suresh.name,
        status: 'preparing',
        fulfillmentType: 'delivery',
        installRequested: false,
        deliveryAddress: c2.address,
        subtotal: 118000,
        discount: 0,
        taxRate: 18,
        taxAmount: 21240,
        total: 139240,
        paidAmount: 60000,
        dueAmount: 79240,
        notes: 'Cutting Nero Bronze granite countertop to sink cutout.',
      },
      {
        businessId: biz.id,
        branchId: tirupati.id,
        orderNumber: 'ORD-2026-103',
        customerId: c3.id,
        salesmanId: kavya.id,
        salesmanName: kavya.name,
        secondarySalesmanId: arjun.id,
        status: 'delivered',
        fulfillmentType: 'delivery',
        installRequested: true,
        deliveryAddress: c3.address,
        subtotal: 312000,
        discount: 12000,
        taxRate: 18,
        taxAmount: 54000,
        total: 354000,
        paidAmount: 354000,
        dueAmount: 0,
        notes: 'Shared sale between Tirupati studio & Kadapa marble advisor.',
      },
      {
        businessId: biz.id,
        branchId: tirupati.id,
        orderNumber: 'ORD-2026-104',
        customerId: c4.id,
        salesmanId: kavya.id,
        salesmanName: kavya.name,
        status: 'confirmed',
        fulfillmentType: 'delivery',
        installRequested: false,
        deliveryAddress: c4.address,
        subtotal: 185000,
        discount: 5000,
        taxRate: 18,
        taxAmount: 32400,
        total: 212400,
        paidAmount: 100000,
        dueAmount: 112400,
        notes: 'Balance due prior to dispatch.',
      },
    ])
    .returning();

  await db.insert(orderItems).values([
    {
      orderId: insertedOrders[0].id,
      productId: insertedProducts[1].id,
      productName: insertedProducts[1].name,
      unitType: 'sqft',
      quantity: 1000,
      unitPrice: 245,
      lineTotal: 245000,
    },
    {
      orderId: insertedOrders[1].id,
      productId: insertedProducts[6].id,
      productName: insertedProducts[6].name,
      unitType: 'sqft',
      quantity: 400,
      unitPrice: 295,
      lineTotal: 118000,
    },
    {
      orderId: insertedOrders[2].id,
      productId: insertedProducts[0].id,
      productName: insertedProducts[0].name,
      unitType: 'sqft',
      quantity: 650,
      unitPrice: 385,
      lineTotal: 250250,
    },
    {
      orderId: insertedOrders[2].id,
      productId: insertedProducts[8].id,
      productName: insertedProducts[8].name,
      unitType: 'piece',
      quantity: 4,
      unitPrice: 12800,
      lineTotal: 51200,
    },
    {
      orderId: insertedOrders[3].id,
      productId: insertedProducts[3].id,
      productName: insertedProducts[3].name,
      unitType: 'box',
      quantity: 125,
      unitPrice: 1480,
      lineTotal: 185000,
    },
  ]);

  // 10. Payments
  await db.insert(payments).values([
    {
      businessId: biz.id,
      branchId: kadapa.id,
      orderId: insertedOrders[0].id,
      customerId: c1.id,
      amount: 283200,
      type: 'full',
      method: 'Bank Transfer',
      reference: 'NEFT-882314',
      idempotencyKey: 'seed-pay-101',
      recordedBy: 'Arjun Nair',
    },
    {
      businessId: biz.id,
      branchId: rajampeta.id,
      orderId: insertedOrders[1].id,
      customerId: c2.id,
      amount: 60000,
      type: 'advance',
      method: 'UPI',
      reference: 'UPI-993041',
      idempotencyKey: 'seed-pay-102',
      recordedBy: 'Suresh Babu',
    },
    {
      businessId: biz.id,
      branchId: tirupati.id,
      orderId: insertedOrders[2].id,
      customerId: c3.id,
      amount: 354000,
      type: 'full',
      method: 'Bank Transfer',
      reference: 'RTGS-441092',
      idempotencyKey: 'seed-pay-103',
      recordedBy: 'Kavya Rao',
    },
    {
      businessId: biz.id,
      branchId: tirupati.id,
      orderId: insertedOrders[3].id,
      customerId: c4.id,
      amount: 100000,
      type: 'advance',
      method: 'Card',
      reference: 'POS-772104',
      idempotencyKey: 'seed-pay-104',
      recordedBy: 'Kavya Rao',
    },
  ]);

  // 11. Branch Expenses
  await db.insert(expenses).values([
    {
      businessId: biz.id,
      branchId: kadapa.id,
      category: 'Transport',
      amount: 18500,
      description: 'Marble slab crane unloading & flatbed freight',
      expenseDate: '2026-12-18',
      recordedBy: 'Raghavendra Reddy',
    },
    {
      businessId: biz.id,
      branchId: rajampeta.id,
      category: 'Utilities',
      amount: 9400,
      description: 'Showroom lighting & electricity bill',
      expenseDate: '2026-12-15',
      recordedBy: 'Lakshmi Narayana',
    },
    {
      businessId: biz.id,
      branchId: tirupati.id,
      category: 'Showroom Maintenance',
      amount: 24000,
      description: 'New travertine display bay installation',
      expenseDate: '2026-12-20',
      recordedBy: 'Priya Venkatesh',
    },
  ]);

  // 12. Suppliers
  await db.insert(suppliers).values([
    {
      businessId: biz.id,
      name: 'Antolini Stone Imports',
      category: 'Marbles',
      phone: '+91 80 4122 8890',
      city: 'Bengaluru',
      pendingDues: 185000,
    },
    {
      businessId: biz.id,
      name: 'Kajaria Ceramic Distributors',
      category: 'Tiles',
      phone: '+91 40 2331 5540',
      city: 'Hyderabad',
      pendingDues: 64000,
    },
    {
      businessId: biz.id,
      name: 'Deccan Granite Quarries',
      category: 'Granites',
      phone: '+91 8562 241190',
      city: 'Kadapa',
      pendingDues: 0,
    },
  ]);

  // 13. Notifications & Activity Logs
  await db.insert(notifications).values([
    {
      businessId: biz.id,
      branchId: kadapa.id,
      title: 'Low Stock Alert — Kadapa',
      message: 'Navona Sand Porcelain is at 40 boxes (below threshold of 45). Rajampeta has 80 boxes available.',
      level: 'warning',
    },
    {
      businessId: biz.id,
      branchId: kadapa.id,
      title: 'Pending Stock Transfer',
      message: 'Transfer TRF-2026-001 (30 boxes from Rajampeta to Kadapa) is awaiting approval.',
      level: 'info',
    },
    {
      businessId: biz.id,
      branchId: tirupati.id,
      title: 'Payment Due Reminder',
      message: 'Harsha Constructions (ORD-2026-104) has ₹1,12,400 pending before dispatch.',
      level: 'alert',
    },
  ]);

  await db.insert(activityLogs).values([
    {
      businessId: biz.id,
      branchId: kadapa.id,
      actorName: 'Raghavendra Reddy',
      actorRole: 'branch_manager',
      action: 'Transfer Requested',
      details: 'Requested 30 boxes of Navona Sand Porcelain from Rajampeta to Kadapa.',
    },
    {
      businessId: biz.id,
      branchId: tirupati.id,
      actorName: 'Kavya Rao',
      actorRole: 'sales_executive',
      action: 'Order Confirmed',
      details: 'Confirmed ORD-2026-104 for Harsha Constructions (₹2,12,400).',
    },
  ]);

  // Unused import guard
  void eq;

  return biz.id;
}
