import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import { createServer as createHttpServer } from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import { db } from './src/db/index.ts';
import {
  activityLogs,
  appointments,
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
} from './src/db/schema.ts';
import { ensureSeeded } from './src/db/seedData.ts';
import { optionalAuth, requireAuth, requireRoles, type AuthRequest } from './src/middleware/auth.ts';
import { getGeminiClient } from './src/lib/gemini.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '10mb' }));

// Helper to hydrate products with per-branch stock
async function getHydratedProducts(businessId: number, includeCost = false) {
  const [prodRows, branchRows, invRows] = await Promise.all([
    db
      .select()
      .from(products)
      .where(and(eq(products.businessId, businessId), eq(products.isArchived, false)))
      .orderBy(products.id),
    db.select().from(branches).where(eq(branches.businessId, businessId)).orderBy(branches.id),
    db.select().from(branchInventory).where(eq(branchInventory.businessId, businessId)),
  ]);

  const branchMap = new Map(branchRows.map((b) => [b.id, b]));
  const invByProduct = new Map<number, typeof invRows>();
  for (const inv of invRows) {
    const arr = invByProduct.get(inv.productId) ?? [];
    arr.push(inv);
    invByProduct.set(inv.productId, arr);
  }

  return prodRows.map((p) => {
    const stockList = (invByProduct.get(p.id) ?? []).map((inv) => {
      const br = branchMap.get(inv.branchId);
      const availableQty = Math.max(0, Number(inv.quantity) - Number(inv.reservedQty));
      return {
        branchId: inv.branchId,
        branchName: br?.name ?? 'Showroom',
        branchCity: br?.city ?? '',
        quantity: Number(inv.quantity),
        reservedQty: Number(inv.reservedQty),
        damagedQty: Number(inv.damagedQty),
        availableQty,
        lowStockThreshold: Number(inv.lowStockThreshold),
      };
    });

    const totalAvailable = stockList.reduce((acc, s) => acc + s.availableQty, 0);

    return {
      id: p.id,
      code: p.code,
      name: p.name,
      brand: p.brand,
      category: p.category,
      colour: p.colour,
      size: p.size,
      finish: p.finish,
      usage: p.usage,
      unitType: p.unitType,
      boxCoverageSqft: Number(p.boxCoverageSqft),
      tilesPerBox: p.tilesPerBox,
      sellingPrice: Number(p.sellingPrice),
      ...(includeCost ? { purchasePrice: Number(p.purchasePrice) } : {}),
      description: p.description,
      imageUrl: p.imageUrl,
      swatchHex: p.swatchHex,
      textureStyle: p.textureStyle,
      isTrending: p.isTrending,
      isNewArrival: p.isNewArrival,
      isArchived: p.isArchived,
      stockByBranch: stockList,
      totalAvailable,
    };
  });
}

function makeCode(prefix: string): string {
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${new Date().getFullYear()}-${rand}`;
}

// Health check (does not eagerly probe DB on startup)
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// PUBLIC CUSTOMER ENDPOINTS
// ---------------------------------------------------------------------------

app.get('/api/public/catalog', async (_req: Request, res: Response) => {
  try {
    const businessId = await ensureSeeded();
    const [bizRows, branchRows, productList] = await Promise.all([
      db.select().from(businesses).where(eq(businesses.id, businessId)).limit(1),
      db
        .select()
        .from(branches)
        .where(and(eq(branches.businessId, businessId), eq(branches.isActive, true)))
        .orderBy(branches.id),
      getHydratedProducts(businessId, false),
    ]);

    res.json({
      business: bizRows[0],
      branches: branchRows,
      products: productList,
    });
  } catch (error) {
    console.error('Error loading public catalog:', error);
    res.status(500).json({ error: 'Unable to load showroom catalog right now.' });
  }
});

app.post('/api/public/appointments', async (req: Request, res: Response) => {
  try {
    const schema = z.object({
      branchId: z.number().int().positive(),
      customerName: z.string().trim().min(2).max(120),
      phone: z.string().trim().min(6).max(30),
      type: z.enum(['showroom_visit', 'site_measurement']).default('showroom_visit'),
      preferredDate: z.string().trim().min(4).max(30),
      notes: z.string().trim().max(500).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please complete all required appointment fields.' });
      return;
    }

    const businessId = await ensureSeeded();
    const [branchCheck] = await db
      .select()
      .from(branches)
      .where(and(eq(branches.id, parsed.data.branchId), eq(branches.businessId, businessId)))
      .limit(1);
    if (!branchCheck) {
      res.status(404).json({ error: 'Selected showroom branch not found.' });
      return;
    }

    const [created] = await db
      .insert(appointments)
      .values({
        businessId,
        branchId: parsed.data.branchId,
        customerName: parsed.data.customerName,
        phone: parsed.data.phone,
        type: parsed.data.type,
        preferredDate: parsed.data.preferredDate,
        notes: parsed.data.notes ?? '',
        status: 'scheduled',
      })
      .returning();

    await db.insert(notifications).values({
      businessId,
      branchId: parsed.data.branchId,
      title: `New ${parsed.data.type === 'site_measurement' ? 'Site Measurement' : 'Showroom Visit'}`,
      message: `${parsed.data.customerName} (${parsed.data.phone}) requested ${parsed.data.preferredDate}.`,
      level: 'info',
    });

    res.status(201).json({ appointment: created });
  } catch (error) {
    console.error('Appointment creation error:', error);
    res.status(500).json({ error: 'Could not save appointment. Please try again.' });
  }
});

// ---------------------------------------------------------------------------
// AI PRODUCT RECOMMENDATION ENGINE (Grounded strictly in real SBMS database)
// ---------------------------------------------------------------------------

app.post('/api/ai/recommend', async (req: Request, res: Response) => {
  try {
    const schema = z.object({
      productId: z.number().int().positive().optional(),
      roomType: z.string().trim().max(60).default('Living Room'),
      styleNote: z.string().trim().max(400).optional(),
      budgetMax: z.number().positive().optional(),
      branchId: z.number().int().positive().optional(),
      imageBase64: z.string().max(7_000_000).optional(),
      mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid recommendation request.' });
      return;
    }

    const businessId = await ensureSeeded();
    const allProducts = await getHydratedProducts(businessId, false);
    const selectedProduct = parsed.data.productId
      ? allProducts.find((p) => p.id === parsed.data.productId)
      : undefined;

    const catalogSummary = allProducts.map((p) => ({
      id: p.id,
      name: p.name,
      category: p.category,
      colour: p.colour,
      finish: p.finish,
      size: p.size,
      usage: p.usage,
      unitType: p.unitType,
      price: p.sellingPrice,
      availableQty: parsed.data.branchId
        ? p.stockByBranch.find((s) => s.branchId === parsed.data.branchId)?.availableQty ?? 0
        : p.totalAvailable,
    }));

    const ai = getGeminiClient();

    const promptText = `You are an interior material advisor for StoneCraft Atelier (a luxury marble, granite, tiles, and sanitaryware showroom).
Suggest 4 to 6 complementary products strictly from the REAL CATALOG below. NEVER invent product IDs, names, prices, or stock.

Context:
- Room Type: ${parsed.data.roomType}
${selectedProduct ? `- Customer Selected Product: #${selectedProduct.id} ${selectedProduct.name} (${selectedProduct.category}, ${selectedProduct.colour}, ${selectedProduct.finish}, ₹${selectedProduct.sellingPrice}/${selectedProduct.unitType})` : '- No specific base product selected yet.'}
${parsed.data.budgetMax ? `- Maximum unit budget guidance: ₹${parsed.data.budgetMax}` : ''}
${parsed.data.styleNote ? `- Style preference: ${parsed.data.styleNote}` : ''}
${parsed.data.imageBase64 ? '- The customer also uploaded a photo of their room or material. Analyze its colours, warmth, veining, and texture to pick matching or similar real catalog products.' : ''}

REAL CATALOG (JSON):
${JSON.stringify(catalogSummary)}

Return a JSON object with:
- summary: 1-2 short plain-English sentences describing the overall colour harmony and material pairing.
- recommendations: array of 4 to 6 items, each with:
  - productId: exact integer id from the catalog above
  - roleLabel: short plain label like "Matching Wall Tile", "Kitchen Countertop", "Basin Pairing", "Feature Wall Panel", "Flooring Alternative"
  - reason: 1 clear sentence explaining WHY this product pairs well (colour, texture, finish, room fit, or stock).`;

    const inputContent = parsed.data.imageBase64 && parsed.data.mimeType
      ? [
          {
            type: 'image' as const,
            mime_type: parsed.data.mimeType,
            data: parsed.data.imageBase64,
          },
          { type: 'text' as const, text: promptText },
        ]
      : promptText;

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: inputContent,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            summary: { type: 'string' },
            recommendations: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  productId: { type: 'integer' },
                  roleLabel: { type: 'string' },
                  reason: { type: 'string' },
                },
                required: ['productId', 'roleLabel', 'reason'],
              },
            },
          },
          required: ['summary', 'recommendations'],
        },
      },
    });

    const rawText = interaction.output_text?.trim() || '{}';
    const data = JSON.parse(rawText) as {
      summary?: string;
      recommendations?: Array<{ productId: number; roleLabel: string; reason: string }>;
    };

    const productMap = new Map(allProducts.map((p) => [p.id, p]));
    const grounded = (data.recommendations ?? [])
      .filter((r) => productMap.has(Number(r.productId)) && Number(r.productId) !== parsed.data.productId)
      .slice(0, 6)
      .map((r) => ({
        productId: Number(r.productId),
        roleLabel: String(r.roleLabel),
        reason: String(r.reason),
        product: productMap.get(Number(r.productId)),
      }));

    res.json({
      summary: data.summary ?? 'Curated matches from our live showroom catalog.',
      recommendations: grounded,
    });
  } catch (error) {
    console.error('AI recommendation error:', error);
    const msg = error instanceof Error ? error.message : 'AI suggestions are temporarily unavailable.';
    res.status(502).json({ error: msg });
  }
});

// ---------------------------------------------------------------------------
// AUTH & CUSTOMER ENDPOINTS
// ---------------------------------------------------------------------------

app.get('/api/auth/me', requireAuth, async (req: AuthRequest, res: Response) => {
  res.json({ user: req.appUser });
});

app.get('/api/customer/overview', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = req.appUser!;
    const [myOrders, myDesigns, myCustomerRows] = await Promise.all([
      db
        .select()
        .from(orders)
        .where(and(eq(orders.businessId, user.businessId), eq(orders.userUid, user.uid)))
        .orderBy(desc(orders.createdAt)),
      db
        .select()
        .from(roomDesigns)
        .where(and(eq(roomDesigns.businessId, user.businessId), eq(roomDesigns.userUid, user.uid)))
        .orderBy(desc(roomDesigns.createdAt)),
      db
        .select()
        .from(customers)
        .where(and(eq(customers.businessId, user.businessId), eq(customers.userUid, user.uid)))
        .limit(1),
    ]);

    const orderIds = myOrders.map((o) => o.id);
    const myOrderItems =
      orderIds.length > 0
        ? await db.select().from(orderItems).where(inArray(orderItems.orderId, orderIds))
        : [];

    const itemsByOrder = new Map<number, typeof myOrderItems>();
    for (const item of myOrderItems) {
      const arr = itemsByOrder.get(item.orderId) ?? [];
      arr.push(item);
      itemsByOrder.set(item.orderId, arr);
    }

    const myCustomer = myCustomerRows[0] ?? null;
    const myQuotes = myCustomer
      ? await db
          .select()
          .from(quotations)
          .where(and(eq(quotations.businessId, user.businessId), eq(quotations.customerId, myCustomer.id)))
          .orderBy(desc(quotations.createdAt))
      : [];

    const myPayments = myCustomer
      ? await db
          .select()
          .from(payments)
          .where(and(eq(payments.businessId, user.businessId), eq(payments.customerId, myCustomer.id)))
          .orderBy(desc(payments.createdAt))
      : [];

    res.json({
      customer: myCustomer,
      orders: myOrders.map((o) => ({ ...o, items: itemsByOrder.get(o.id) ?? [] })),
      quotations: myQuotes,
      designs: myDesigns,
      payments: myPayments,
    });
  } catch (error) {
    console.error('Customer overview error:', error);
    res.status(500).json({ error: 'Unable to load your account records.' });
  }
});

app.get('/api/designs', optionalAuth, async (req: AuthRequest, res: Response) => {
  try {
    const businessId = await ensureSeeded();
    if (!req.appUser) {
      // Guest preview gets none/empty so personal designs remain private
      res.json({ designs: [] });
      return;
    }
    const isStaff = req.appUser.role !== 'customer';
    const rows = isStaff
      ? await db
          .select()
          .from(roomDesigns)
          .where(eq(roomDesigns.businessId, businessId))
          .orderBy(desc(roomDesigns.createdAt))
      : await db
          .select()
          .from(roomDesigns)
          .where(and(eq(roomDesigns.businessId, businessId), eq(roomDesigns.userUid, req.appUser.uid)))
          .orderBy(desc(roomDesigns.createdAt));

    res.json({ designs: rows });
  } catch (error) {
    console.error('Error fetching designs:', error);
    res.status(500).json({ error: 'Could not load saved designs.' });
  }
});

app.post('/api/designs', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const schema = z.object({
      title: z.string().trim().min(2).max(120),
      roomType: z.string().trim().min(2).max(60),
      lengthFt: z.number().positive().max(200),
      widthFt: z.number().positive().max(200),
      heightFt: z.number().positive().max(40),
      openingsSqft: z.number().min(0).max(1000).default(35),
      floorProductId: z.number().int().positive().nullable().optional(),
      wallProductId: z.number().int().positive().nullable().optional(),
      counterProductId: z.number().int().positive().nullable().optional(),
      panelProductId: z.number().int().positive().nullable().optional(),
      lightingPreset: z.string().trim().max(40).default('daylight'),
      wastagePercent: z.number().min(0).max(40).default(10),
      estimatedTotal: z.number().min(0).default(0),
      customerId: z.number().int().positive().nullable().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please check your room measurements and title.' });
      return;
    }

    const user = req.appUser!;
    const [created] = await db
      .insert(roomDesigns)
      .values({
        businessId: user.businessId,
        userUid: user.uid,
        customerId: parsed.data.customerId ?? null,
        title: parsed.data.title,
        roomType: parsed.data.roomType,
        lengthFt: parsed.data.lengthFt,
        widthFt: parsed.data.widthFt,
        heightFt: parsed.data.heightFt,
        openingsSqft: parsed.data.openingsSqft,
        floorProductId: parsed.data.floorProductId ?? null,
        wallProductId: parsed.data.wallProductId ?? null,
        counterProductId: parsed.data.counterProductId ?? null,
        panelProductId: parsed.data.panelProductId ?? null,
        lightingPreset: parsed.data.lightingPreset,
        wastagePercent: parsed.data.wastagePercent,
        estimatedTotal: parsed.data.estimatedTotal,
      })
      .returning();

    res.status(201).json({ design: created });
  } catch (error) {
    console.error('Error saving design:', error);
    res.status(500).json({ error: 'Failed to save your room design.' });
  }
});

// Create Order (connected Customer Website + Worker Walk-In Workflow)
app.post('/api/orders', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const schema = z.object({
      branchId: z.number().int().positive(),
      customerName: z.string().trim().min(2).max(120),
      customerPhone: z.string().trim().min(6).max(30),
      customerEmail: z.string().trim().max(120).optional(),
      customerId: z.number().int().positive().optional(),
      fulfillmentType: z.enum(['delivery', 'collection']).default('delivery'),
      installRequested: z.boolean().default(false),
      deliveryAddress: z.string().trim().max(400).default(''),
      discount: z.number().min(0).default(0),
      notes: z.string().trim().max(500).default(''),
      secondarySalesmanId: z.number().int().positive().nullable().optional(),
      idempotencyKey: z.string().trim().max(120).optional(),
      items: z
        .array(
          z.object({
            productId: z.number().int().positive(),
            quantity: z.number().positive(),
          }),
        )
        .min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please provide valid order details and at least one product.' });
      return;
    }

    const user = req.appUser!;
    const isStaff = user.role !== 'customer';

    const createdOrder = await db.transaction(async (tx) => {
      if (parsed.data.idempotencyKey) {
        const dup = await tx
          .select()
          .from(orders)
          .where(
            and(
              eq(orders.businessId, user.businessId),
              eq(orders.idempotencyKey, parsed.data.idempotencyKey),
            ),
          )
          .limit(1);
        if (dup.length > 0) return dup[0];
      }

      const [biz] = await tx
        .select()
        .from(businesses)
        .where(eq(businesses.id, user.businessId))
        .limit(1);
      const [br] = await tx
        .select()
        .from(branches)
        .where(and(eq(branches.id, parsed.data.branchId), eq(branches.businessId, user.businessId)))
        .limit(1);
      if (!br) throw new Error('Selected showroom branch does not exist.');

      // Resolve or create customer
      let customerId = parsed.data.customerId;
      if (!customerId) {
        const [cust] = await tx
          .insert(customers)
          .values({
            businessId: user.businessId,
            userUid: isStaff ? null : user.uid,
            name: parsed.data.customerName,
            phone: parsed.data.customerPhone,
            email: parsed.data.customerEmail ?? (isStaff ? '' : user.email),
            address: parsed.data.deliveryAddress,
            city: br.city,
            preferredBranchId: br.id,
          })
          .returning();
        customerId = cust.id;
      }

      // Compute authoritative server-side totals from real product catalog
      const productIds = parsed.data.items.map((i) => i.productId);
      const dbProds = await tx
        .select()
        .from(products)
        .where(and(eq(products.businessId, user.businessId), inArray(products.id, productIds)));
      const prodMap = new Map(dbProds.map((p) => [p.id, p]));

      let subtotal = 0;
      const lineItems: Array<{
        productId: number;
        productName: string;
        unitType: string;
        quantity: number;
        unitPrice: number;
        lineTotal: number;
      }> = [];

      for (const reqItem of parsed.data.items) {
        const p = prodMap.get(reqItem.productId);
        if (!p) throw new Error('One of the selected products is no longer available.');
        const unitPrice = Number(p.sellingPrice);
        const lineTotal = Math.round(unitPrice * reqItem.quantity * 100) / 100;
        subtotal += lineTotal;
        lineItems.push({
          productId: p.id,
          productName: p.name,
          unitType: p.unitType,
          quantity: reqItem.quantity,
          unitPrice,
          lineTotal,
        });
      }

      const appliedDiscount = isStaff ? Math.min(parsed.data.discount, subtotal) : 0;
      const taxable = Math.max(0, subtotal - appliedDiscount);
      const taxRate = Number(biz?.defaultTaxRate ?? 18);
      const taxAmount = Math.round(((taxable * taxRate) / 100) * 100) / 100;
      const total = Math.round((taxable + taxAmount) * 100) / 100;

      const [orderRow] = await tx
        .insert(orders)
        .values({
          businessId: user.businessId,
          branchId: br.id,
          orderNumber: makeCode('ORD'),
          customerId,
          userUid: isStaff ? null : user.uid,
          salesmanId: isStaff ? user.id : null,
          salesmanName: isStaff ? user.name : 'Online Store',
          secondarySalesmanId: isStaff ? (parsed.data.secondarySalesmanId ?? null) : null,
          status: 'received',
          fulfillmentType: parsed.data.fulfillmentType,
          installRequested: parsed.data.installRequested,
          deliveryAddress: parsed.data.deliveryAddress,
          subtotal,
          discount: appliedDiscount,
          taxRate,
          taxAmount,
          total,
          paidAmount: 0,
          dueAmount: total,
          notes: parsed.data.notes,
          idempotencyKey: parsed.data.idempotencyKey ?? null,
        })
        .returning();

      await tx.insert(orderItems).values(lineItems.map((li) => ({ ...li, orderId: orderRow.id })));

      // Reserve stock at the selected branch
      for (const li of lineItems) {
        const [inv] = await tx
          .select()
          .from(branchInventory)
          .where(and(eq(branchInventory.branchId, br.id), eq(branchInventory.productId, li.productId)))
          .limit(1);
        if (inv) {
          await tx
            .update(branchInventory)
            .set({
              reservedQty: Number(inv.reservedQty) + li.quantity,
              updatedAt: new Date(),
            })
            .where(eq(branchInventory.id, inv.id));

          await tx.insert(stockLogs).values({
            businessId: user.businessId,
            branchId: br.id,
            productId: li.productId,
            changeType: 'order_reserved',
            quantityDelta: -li.quantity,
            note: `Reserved for ${orderRow.orderNumber}`,
            actorName: user.name,
          });
        }
      }

      await tx.insert(notifications).values({
        businessId: user.businessId,
        branchId: br.id,
        title: `New Order ${orderRow.orderNumber}`,
        message: `${parsed.data.customerName} placed an order worth ₹${Math.round(total).toLocaleString('en-IN')} at ${br.name}.`,
        level: 'info',
      });

      await tx.insert(activityLogs).values({
        businessId: user.businessId,
        branchId: br.id,
        actorName: user.name,
        actorRole: user.role,
        action: 'Order Placed',
        details: `${orderRow.orderNumber} for ${parsed.data.customerName} — ₹${Math.round(total).toLocaleString('en-IN')}`,
      });

      return orderRow;
    });

    res.status(201).json({ order: createdOrder });
  } catch (error) {
    console.error('Order creation error:', error);
    res.status(400).json({ error: error instanceof Error ? error.message : 'Unable to place order.' });
  }
});

// Create Quotation (from Customer 3D Designer, Cart, or Worker Dashboard)
app.post('/api/quotations', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const schema = z.object({
      branchId: z.number().int().positive(),
      customerName: z.string().trim().min(2).max(120),
      customerPhone: z.string().trim().min(6).max(30),
      customerEmail: z.string().trim().max(120).optional(),
      customerId: z.number().int().positive().optional(),
      discount: z.number().min(0).default(0),
      notes: z.string().trim().max(500).default(''),
      items: z
        .array(
          z.object({
            productId: z.number().int().positive(),
            quantity: z.number().positive(),
          }),
        )
        .min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please include customer details and at least one item.' });
      return;
    }

    const user = req.appUser!;
    const isStaff = user.role !== 'customer';

    const createdQuote = await db.transaction(async (tx) => {
      const [biz] = await tx
        .select()
        .from(businesses)
        .where(eq(businesses.id, user.businessId))
        .limit(1);
      const [br] = await tx
        .select()
        .from(branches)
        .where(and(eq(branches.id, parsed.data.branchId), eq(branches.businessId, user.businessId)))
        .limit(1);
      if (!br) throw new Error('Selected showroom branch not found.');

      let customerId = parsed.data.customerId;
      if (!customerId) {
        const [cust] = await tx
          .insert(customers)
          .values({
            businessId: user.businessId,
            userUid: isStaff ? null : user.uid,
            name: parsed.data.customerName,
            phone: parsed.data.customerPhone,
            email: parsed.data.customerEmail ?? (isStaff ? '' : user.email),
            city: br.city,
            preferredBranchId: br.id,
          })
          .returning();
        customerId = cust.id;
      }

      const productIds = parsed.data.items.map((i) => i.productId);
      const dbProds = await tx
        .select()
        .from(products)
        .where(and(eq(products.businessId, user.businessId), inArray(products.id, productIds)));
      const prodMap = new Map(dbProds.map((p) => [p.id, p]));

      let subtotal = 0;
      const lineItems: Array<{
        productId: number;
        productName: string;
        unitType: string;
        quantity: number;
        unitPrice: number;
        lineTotal: number;
      }> = [];

      for (const reqItem of parsed.data.items) {
        const p = prodMap.get(reqItem.productId);
        if (!p) throw new Error('One of the selected products is no longer available.');
        const unitPrice = Number(p.sellingPrice);
        const lineTotal = Math.round(unitPrice * reqItem.quantity * 100) / 100;
        subtotal += lineTotal;
        lineItems.push({
          productId: p.id,
          productName: p.name,
          unitType: p.unitType,
          quantity: reqItem.quantity,
          unitPrice,
          lineTotal,
        });
      }

      const discount = isStaff ? Math.min(parsed.data.discount, subtotal) : 0;
      const taxable = Math.max(0, subtotal - discount);
      const taxRate = Number(biz?.defaultTaxRate ?? 18);
      const taxAmount = Math.round(((taxable * taxRate) / 100) * 100) / 100;
      const total = Math.round((taxable + taxAmount) * 100) / 100;

      const [qRow] = await tx
        .insert(quotations)
        .values({
          businessId: user.businessId,
          branchId: br.id,
          quoteNumber: makeCode('QT'),
          customerId,
          salesmanId: isStaff ? user.id : null,
          salesmanName: isStaff ? user.name : 'Online Customer',
          status: 'sent',
          subtotal,
          discount,
          taxRate,
          taxAmount,
          total,
          notes: parsed.data.notes,
        })
        .returning();

      await tx.insert(quotationItems).values(lineItems.map((li) => ({ ...li, quotationId: qRow.id })));

      await tx.insert(notifications).values({
        businessId: user.businessId,
        branchId: br.id,
        title: `New Quotation ${qRow.quoteNumber}`,
        message: `${parsed.data.customerName} quotation created by ${isStaff ? user.name : 'Online Store'} (₹${Math.round(total).toLocaleString('en-IN')}).`,
        level: 'info',
      });

      return qRow;
    });

    res.status(201).json({ quotation: createdQuote });
  } catch (error) {
    console.error('Quotation error:', error);
    res.status(400).json({ error: error instanceof Error ? error.message : 'Unable to create quotation.' });
  }
});

// ---------------------------------------------------------------------------
// STAFF, MANAGER & OWNER ENDPOINTS (Enforced on backend!)
// ---------------------------------------------------------------------------

const STAFF_ROLES = [
  'owner',
  'branch_manager',
  'sales_executive',
  'billing_operator',
  'inventory_manager',
  'accountant',
  'delivery_manager',
] as const;

app.get(
  '/api/staff/overview',
  requireAuth,
  requireRoles(...STAFF_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const user = req.appUser!;
      const canSeeFinancials = ['owner', 'branch_manager', 'accountant'].includes(user.role);
      const rawBranchId = req.query.branchId ? Number(req.query.branchId) : null;
      const filterBranchId =
        user.role === 'owner'
          ? rawBranchId && Number.isFinite(rawBranchId)
            ? rawBranchId
            : null
          : user.branchId ?? (rawBranchId && Number.isFinite(rawBranchId) ? rawBranchId : null);

      const [
        bizRows,
        branchRows,
        productList,
        allOrders,
        allOrderItems,
        allQuotes,
        allQuoteItems,
        allCustomers,
        allPayments,
        allExpenses,
        allTransfers,
        allStaff,
        allSuppliers,
        allNotifs,
        allLogs,
        allDesigns,
        allAppointments,
      ] = await Promise.all([
        db.select().from(businesses).where(eq(businesses.id, user.businessId)).limit(1),
        db.select().from(branches).where(eq(branches.businessId, user.businessId)).orderBy(branches.id),
        getHydratedProducts(user.businessId, canSeeFinancials),
        db.select().from(orders).where(eq(orders.businessId, user.businessId)).orderBy(desc(orders.createdAt)),
        db.select().from(orderItems),
        db.select().from(quotations).where(eq(quotations.businessId, user.businessId)).orderBy(desc(quotations.createdAt)),
        db.select().from(quotationItems),
        db.select().from(customers).where(eq(customers.businessId, user.businessId)).orderBy(desc(customers.createdAt)),
        db.select().from(payments).where(eq(payments.businessId, user.businessId)).orderBy(desc(payments.createdAt)),
        db.select().from(expenses).where(eq(expenses.businessId, user.businessId)).orderBy(desc(expenses.createdAt)),
        db.select().from(stockTransfers).where(eq(stockTransfers.businessId, user.businessId)).orderBy(desc(stockTransfers.createdAt)),
        db
          .select({
            id: users.id,
            uid: users.uid,
            name: users.name,
            email: users.email,
            phone: users.phone,
            role: users.role,
            branchId: users.branchId,
            monthlyTarget: users.monthlyTarget,
            isActive: users.isActive,
          })
          .from(users)
          .where(and(eq(users.businessId, user.businessId)))
          .orderBy(users.id),
        db.select().from(suppliers).where(eq(suppliers.businessId, user.businessId)),
        db.select().from(notifications).where(eq(notifications.businessId, user.businessId)).orderBy(desc(notifications.createdAt)).limit(20),
        db.select().from(activityLogs).where(eq(activityLogs.businessId, user.businessId)).orderBy(desc(activityLogs.createdAt)).limit(25),
        db.select().from(roomDesigns).where(eq(roomDesigns.businessId, user.businessId)).orderBy(desc(roomDesigns.createdAt)),
        db.select().from(appointments).where(eq(appointments.businessId, user.businessId)).orderBy(desc(appointments.createdAt)).limit(20),
      ]);

      const scopedOrders = filterBranchId ? allOrders.filter((o) => o.branchId === filterBranchId) : allOrders;
      const scopedQuotes = filterBranchId ? allQuotes.filter((q) => q.branchId === filterBranchId) : allQuotes;
      const scopedExpenses = filterBranchId ? allExpenses.filter((e) => e.branchId === filterBranchId) : allExpenses;
      const scopedPayments = filterBranchId ? allPayments.filter((p) => p.branchId === filterBranchId) : allPayments;

      const customerMap = new Map(allCustomers.map((c) => [c.id, c]));
      const branchMap = new Map(branchRows.map((b) => [b.id, b]));
      const productMap = new Map(productList.map((p) => [p.id, p]));

      const itemsByOrder = new Map<number, typeof allOrderItems>();
      for (const it of allOrderItems) {
        const arr = itemsByOrder.get(it.orderId) ?? [];
        arr.push(it);
        itemsByOrder.set(it.orderId, arr);
      }

      const itemsByQuote = new Map<number, typeof allQuoteItems>();
      for (const it of allQuoteItems) {
        const arr = itemsByQuote.get(it.quotationId) ?? [];
        arr.push(it);
        itemsByQuote.set(it.quotationId, arr);
      }

      // Accurate non-cancelled KPIs
      const activeOrders = scopedOrders.filter((o) => o.status !== 'cancelled');
      const verifiedSales = activeOrders
        .filter((o) => o.status === 'delivered')
        .reduce((sum, o) => sum + Number(o.total), 0);
      const totalBookedSales = activeOrders.reduce((sum, o) => sum + Number(o.total), 0);
      const totalExpenses = scopedExpenses.reduce((sum, e) => sum + Number(e.amount), 0);
      const outstandingPayments = activeOrders.reduce((sum, o) => sum + Number(o.dueAmount), 0);
      const pendingDeliveries = activeOrders.filter((o) => o.status !== 'delivered').length;

      // Low stock alerts across scoped branch(es)
      const lowStockAlerts: Array<{
        productId: number;
        productName: string;
        code: string;
        branchId: number;
        branchName: string;
        availableQty: number;
        threshold: number;
        unitType: string;
      }> = [];
      for (const p of productList) {
        for (const s of p.stockByBranch) {
          if (filterBranchId && s.branchId !== filterBranchId) continue;
          if (s.availableQty <= s.lowStockThreshold) {
            lowStockAlerts.push({
              productId: p.id,
              productName: p.name,
              code: p.code,
              branchId: s.branchId,
              branchName: s.branchName,
              availableQty: s.availableQty,
              threshold: s.lowStockThreshold,
              unitType: p.unitType,
            });
          }
        }
      }

      // Branch performance chart data
      const branchPerformance = branchRows.map((b) => {
        const bOrders = allOrders.filter((o) => o.branchId === b.id && o.status !== 'cancelled');
        const sales = bOrders.reduce((sum, o) => sum + Number(o.total), 0);
        const exp = allExpenses.filter((e) => e.branchId === b.id).reduce((sum, e) => sum + Number(e.amount), 0);
        return {
          branchId: b.id,
          name: b.city,
          branchName: b.name,
          sales: Math.round(sales),
          orders: bOrders.length,
          expenses: Math.round(exp),
          estimatedMargin: Math.round(sales * 0.28 - exp),
        };
      });

      // Fair Employee Performance Leaderboard (verified delivered sales + shared sales split!)
      const staffMembers = allStaff.filter((s) => s.role !== 'customer');
      const leaderboard = staffMembers
        .filter((s) => !filterBranchId || s.branchId === filterBranchId || s.role === 'owner')
        .map((member) => {
          let verifiedTotal = 0;
          let completedOrders = 0;
          const customerSet = new Set<number>();

          for (const o of allOrders) {
            if (o.status === 'cancelled') continue;
            const isPrimary = o.salesmanId === member.id;
            const isSecondary = o.secondarySalesmanId === member.id;
            if (!isPrimary && !isSecondary) continue;
            const share = o.secondarySalesmanId ? 0.5 : 1;
            customerSet.add(o.customerId);
            if (o.status === 'delivered') {
              verifiedTotal += Number(o.total) * share;
              completedOrders += 1;
            }
          }

          const quoteCount = allQuotes.filter((q) => q.salesmanId === member.id).length;
          const convertedQuotes = allQuotes.filter(
            (q) => q.salesmanId === member.id && q.status === 'converted',
          ).length;

          const targetPct =
            member.monthlyTarget > 0 ? Math.round((verifiedTotal / member.monthlyTarget) * 100) : 0;

          const badges: string[] = [];
          if (targetPct >= 100) badges.push('Target Achiever');
          if (convertedQuotes > 0 || customerSet.size >= 2) badges.push('Customer Champion');

          return {
            id: member.id,
            name: member.name,
            role: member.role,
            branchName: branchMap.get(member.branchId ?? -1)?.city ?? 'All Branches',
            branchId: member.branchId,
            monthlyTarget: Number(member.monthlyTarget),
            verifiedSales: Math.round(verifiedTotal),
            completedOrders,
            customersServed: customerSet.size,
            quotationsCreated: quoteCount,
            quotationsConverted: convertedQuotes,
            targetPct,
            badges,
          };
        })
        .sort((a, b) => b.verifiedSales - a.verifiedSales);

      if (leaderboard.length > 0 && leaderboard[0].verifiedSales > 0) {
        leaderboard[0].badges = Array.from(new Set(['Top Seller', ...leaderboard[0].badges]));
      }

      res.json({
        business: bizRows[0],
        branches: branchRows,
        products: productList,
        kpis: {
          totalSales: Math.round(totalBookedSales),
          verifiedSales: Math.round(verifiedSales),
          totalOrders: activeOrders.length,
          totalExpenses: canSeeFinancials ? Math.round(totalExpenses) : 0,
          outstandingPayments: Math.round(outstandingPayments),
          totalCustomers: allCustomers.length,
          totalProducts: productList.length,
          lowStockCount: lowStockAlerts.length,
          pendingDeliveries,
        },
        orders: scopedOrders.map((o) => ({
          ...o,
          customerName: customerMap.get(o.customerId)?.name ?? 'Walk-in Customer',
          customerPhone: customerMap.get(o.customerId)?.phone ?? '',
          branchName: branchMap.get(o.branchId)?.name ?? '',
          items: itemsByOrder.get(o.id) ?? [],
        })),
        quotations: scopedQuotes.map((q) => ({
          ...q,
          customerName: customerMap.get(q.customerId)?.name ?? 'Customer',
          customerPhone: customerMap.get(q.customerId)?.phone ?? '',
          branchName: branchMap.get(q.branchId)?.name ?? '',
          items: itemsByQuote.get(q.id) ?? [],
        })),
        customers: allCustomers.map((c) => ({
          ...c,
          preferredBranchName: branchMap.get(c.preferredBranchId ?? -1)?.name ?? '',
        })),
        payments: scopedPayments.map((p) => ({
          ...p,
          customerName: customerMap.get(p.customerId)?.name ?? '',
          branchName: branchMap.get(p.branchId)?.name ?? '',
        })),
        expenses: canSeeFinancials
          ? scopedExpenses.map((e) => ({
              ...e,
              branchName: branchMap.get(e.branchId)?.name ?? '',
            }))
          : [],
        transfers: allTransfers.map((t) => ({
          ...t,
          fromBranchName: branchMap.get(t.fromBranchId)?.name ?? '',
          toBranchName: branchMap.get(t.toBranchId)?.name ?? '',
          productName: productMap.get(t.productId)?.name ?? '',
          unitType: productMap.get(t.productId)?.unitType ?? 'box',
        })),
        staff: staffMembers.map((s) => ({
          ...s,
          branchName: branchMap.get(s.branchId ?? -1)?.name ?? 'All Branches',
        })),
        leaderboard,
        branchPerformance: canSeeFinancials ? branchPerformance : branchPerformance.map((b) => ({
          ...b,
          expenses: 0,
          estimatedMargin: 0,
        })),
        lowStockAlerts,
        suppliers: canSeeFinancials ? allSuppliers : [],
        notifications: allNotifs,
        activityLogs: allLogs,
        designs: allDesigns,
        appointments: allAppointments.map((a) => ({
          ...a,
          branchName: branchMap.get(a.branchId)?.name ?? '',
        })),
      });
    } catch (error) {
      console.error('Staff overview error:', error);
      res.status(500).json({ error: 'Unable to load dashboard data.' });
    }
  },
);

// Owner: Branch management
app.post('/api/owner/branches', requireAuth, requireRoles('owner'), async (req: AuthRequest, res: Response) => {
  try {
    const schema = z.object({
      name: z.string().trim().min(2).max(120),
      code: z.string().trim().min(2).max(10),
      city: z.string().trim().min(2).max(80),
      address: z.string().trim().min(4).max(300),
      phone: z.string().trim().min(6).max(30),
      workingHours: z.string().trim().min(3).max(80).default('9:30 AM – 8:00 PM'),
      managerName: z.string().trim().max(120).default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please fill in all branch details.' });
      return;
    }

    const user = req.appUser!;
    const created = await db.transaction(async (tx) => {
      const [br] = await tx
        .insert(branches)
        .values({ ...parsed.data, businessId: user.businessId, code: parsed.data.code.toUpperCase() })
        .returning();

      // Initialize zero-quantity stock rows for every existing product
      const existingProducts = await tx
        .select()
        .from(products)
        .where(eq(products.businessId, user.businessId));
      if (existingProducts.length > 0) {
        await tx.insert(branchInventory).values(
          existingProducts.map((p) => ({
            businessId: user.businessId,
            branchId: br.id,
            productId: p.id,
            quantity: 0,
            reservedQty: 0,
            damagedQty: 0,
            lowStockThreshold: p.unitType === 'piece' || p.unitType === 'unit' ? 10 : 35,
          })),
        );
      }

      await tx.insert(activityLogs).values({
        businessId: user.businessId,
        branchId: br.id,
        actorName: user.name,
        actorRole: user.role,
        action: 'Branch Created',
        details: `Added branch ${br.name} (${br.city}).`,
      });
      return br;
    });

    res.status(201).json({ branch: created });
  } catch (error) {
    console.error('Create branch error:', error);
    res.status(500).json({ error: 'Could not create branch.' });
  }
});

// Owner: Business settings (configurable GST rate)
app.patch('/api/owner/business', requireAuth, requireRoles('owner'), async (req: AuthRequest, res: Response) => {
  try {
    const schema = z.object({
      name: z.string().trim().min(2).max(120).optional(),
      taxLabel: z.string().trim().min(1).max(20).optional(),
      defaultTaxRate: z.number().min(0).max(50).optional(),
      gstNumber: z.string().trim().max(40).optional(),
      phone: z.string().trim().max(40).optional(),
      address: z.string().trim().max(300).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid business settings.' });
      return;
    }

    const user = req.appUser!;
    const [updated] = await db
      .update(businesses)
      .set(parsed.data)
      .where(eq(businesses.id, user.businessId))
      .returning();

    res.json({ business: updated });
  } catch (error) {
    console.error('Business update error:', error);
    res.status(500).json({ error: 'Could not update business settings.' });
  }
});

// Owner: Add staff account profile
app.post('/api/owner/staff', requireAuth, requireRoles('owner'), async (req: AuthRequest, res: Response) => {
  try {
    const schema = z.object({
      name: z.string().trim().min(2).max(120),
      email: z.string().trim().email(),
      phone: z.string().trim().max(30).default(''),
      role: z.enum([
        'branch_manager',
        'sales_executive',
        'billing_operator',
        'inventory_manager',
        'accountant',
        'delivery_manager',
      ]),
      branchId: z.number().int().positive().nullable().optional(),
      monthlyTarget: z.number().min(0).default(300000),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please enter valid staff details.' });
      return;
    }

    const user = req.appUser!;
    const [created] = await db
      .insert(users)
      .values({
        uid: `staff-${Date.now()}-${Math.floor(Math.random() * 9999)}`,
        businessId: user.businessId,
        branchId: parsed.data.branchId ?? null,
        name: parsed.data.name,
        email: parsed.data.email.toLowerCase(),
        phone: parsed.data.phone,
        role: parsed.data.role,
        monthlyTarget: parsed.data.monthlyTarget,
        isActive: true,
      })
      .returning();

    res.status(201).json({ staff: created });
  } catch (error) {
    console.error('Add staff error:', error);
    res.status(500).json({ error: 'Could not create staff profile.' });
  }
});

// Inventory: Add new product
app.post(
  '/api/staff/products',
  requireAuth,
  requireRoles('owner', 'branch_manager', 'inventory_manager'),
  async (req: AuthRequest, res: Response) => {
    try {
      const schema = z.object({
        code: z.string().trim().min(2).max(40),
        name: z.string().trim().min(2).max(120),
        brand: z.string().trim().min(2).max(80),
        category: z.enum(['Tiles', 'Marbles', 'Granites', 'Sanitaryware', 'Kitchen', 'Bathroom', 'Decorative']),
        colour: z.string().trim().min(2).max(60),
        size: z.string().trim().min(2).max(60),
        finish: z.string().trim().min(2).max(60),
        usage: z.enum(['Indoor', 'Outdoor', 'Both']).default('Indoor'),
        unitType: z.enum(['sqft', 'box', 'piece', 'unit']).default('box'),
        boxCoverageSqft: z.number().positive().default(16),
        tilesPerBox: z.number().int().positive().default(4),
        sellingPrice: z.number().positive(),
        purchasePrice: z.number().min(0),
        description: z.string().trim().max(800).default(''),
        swatchHex: z.string().trim().max(20).default('#D8CFC2'),
        textureStyle: z.string().trim().max(40).default('tile_travertine'),
        openingBranchId: z.number().int().positive().optional(),
        openingQty: z.number().min(0).default(50),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Please complete all required product fields.' });
        return;
      }

      const defaultImages: Record<string, string> = {
        Marbles: '/src/assets/images/cat_italian_marble_1798552284978.jpg',
        Tiles: '/src/assets/images/cat_porcelain_tiles_1798552283849.jpg',
        Granites: '/src/assets/images/cat_granite_counter_1798552283550.jpg',
        Sanitaryware: '/src/assets/images/cat_sanitaryware_1798552284500.jpg',
        Bathroom: '/src/assets/images/cat_sanitaryware_1798552284500.jpg',
        Kitchen: '/src/assets/images/cat_granite_counter_1798552283550.jpg',
        Decorative: '/src/assets/images/cat_decorative_panels_1798552285642.jpg',
      };

      const user = req.appUser!;
      const created = await db.transaction(async (tx) => {
        const [prod] = await tx
          .insert(products)
          .values({
            businessId: user.businessId,
            code: parsed.data.code.toUpperCase(),
            name: parsed.data.name,
            brand: parsed.data.brand,
            category: parsed.data.category,
            colour: parsed.data.colour,
            size: parsed.data.size,
            finish: parsed.data.finish,
            usage: parsed.data.usage,
            unitType: parsed.data.unitType,
            boxCoverageSqft: parsed.data.boxCoverageSqft,
            tilesPerBox: parsed.data.tilesPerBox,
            sellingPrice: parsed.data.sellingPrice,
            purchasePrice: parsed.data.purchasePrice,
            description: parsed.data.description,
            imageUrl: defaultImages[parsed.data.category] ?? defaultImages.Tiles,
            swatchHex: parsed.data.swatchHex,
            textureStyle: parsed.data.textureStyle,
            isNewArrival: true,
          })
          .returning();

        const bizBranches = await tx
          .select()
          .from(branches)
          .where(eq(branches.businessId, user.businessId));

        await tx.insert(branchInventory).values(
          bizBranches.map((b) => ({
            businessId: user.businessId,
            branchId: b.id,
            productId: prod.id,
            quantity:
              !parsed.data.openingBranchId || parsed.data.openingBranchId === b.id
                ? parsed.data.openingQty
                : 0,
            reservedQty: 0,
            damagedQty: 0,
            lowStockThreshold: parsed.data.unitType === 'piece' || parsed.data.unitType === 'unit' ? 10 : 35,
          })),
        );

        await tx.insert(activityLogs).values({
          businessId: user.businessId,
          actorName: user.name,
          actorRole: user.role,
          action: 'Product Added',
          details: `Added ${prod.name} (${prod.code}) to shared catalog.`,
        });
        return prod;
      });

      res.status(201).json({ product: created });
    } catch (error) {
      console.error('Add product error:', error);
      res.status(500).json({ error: 'Could not add product.' });
    }
  },
);

// Inventory: Adjust branch stock (incoming / outgoing / damaged / returned)
app.post(
  '/api/staff/inventory/adjust',
  requireAuth,
  requireRoles('owner', 'branch_manager', 'inventory_manager'),
  async (req: AuthRequest, res: Response) => {
    try {
      const schema = z.object({
        branchId: z.number().int().positive(),
        productId: z.number().int().positive(),
        changeType: z.enum(['incoming', 'outgoing', 'damaged', 'returned']),
        quantity: z.number().positive(),
        note: z.string().trim().max(300).default(''),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid stock adjustment details.' });
        return;
      }

      const user = req.appUser!;
      const updated = await db.transaction(async (tx) => {
        const [inv] = await tx
          .select()
          .from(branchInventory)
          .where(
            and(
              eq(branchInventory.businessId, user.businessId),
              eq(branchInventory.branchId, parsed.data.branchId),
              eq(branchInventory.productId, parsed.data.productId),
            ),
          )
          .limit(1);
        if (!inv) throw new Error('Inventory record not found for that branch.');

        let newQty = Number(inv.quantity);
        let newDamaged = Number(inv.damagedQty);
        let delta = parsed.data.quantity;

        if (parsed.data.changeType === 'incoming' || parsed.data.changeType === 'returned') {
          newQty += parsed.data.quantity;
        } else if (parsed.data.changeType === 'outgoing') {
          if (newQty < parsed.data.quantity) throw new Error('Not enough stock available at this branch.');
          newQty -= parsed.data.quantity;
          delta = -parsed.data.quantity;
        } else if (parsed.data.changeType === 'damaged') {
          if (newQty < parsed.data.quantity) throw new Error('Damaged quantity exceeds available stock.');
          newQty -= parsed.data.quantity;
          newDamaged += parsed.data.quantity;
          delta = -parsed.data.quantity;
        }

        const [row] = await tx
          .update(branchInventory)
          .set({ quantity: newQty, damagedQty: newDamaged, updatedAt: new Date() })
          .where(eq(branchInventory.id, inv.id))
          .returning();

        await tx.insert(stockLogs).values({
          businessId: user.businessId,
          branchId: parsed.data.branchId,
          productId: parsed.data.productId,
          changeType: parsed.data.changeType,
          quantityDelta: delta,
          note: parsed.data.note,
          actorName: user.name,
        });

        return row;
      });

      res.json({ inventory: updated });
    } catch (error) {
      console.error('Stock adjust error:', error);
      res.status(400).json({ error: error instanceof Error ? error.message : 'Stock adjustment failed.' });
    }
  },
);

// Stock Transfer between branches (never credits destination until confirmed received!)
app.post(
  '/api/staff/transfers',
  requireAuth,
  requireRoles('owner', 'branch_manager', 'inventory_manager'),
  async (req: AuthRequest, res: Response) => {
    try {
      const schema = z.object({
        fromBranchId: z.number().int().positive(),
        toBranchId: z.number().int().positive(),
        productId: z.number().int().positive(),
        quantity: z.number().positive(),
        notes: z.string().trim().max(400).default(''),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success || parsed.data.fromBranchId === parsed.data.toBranchId) {
        res.status(400).json({ error: 'Please choose two different branches and a valid quantity.' });
        return;
      }

      const user = req.appUser!;
      const [srcInv] = await db
        .select()
        .from(branchInventory)
        .where(
          and(
            eq(branchInventory.businessId, user.businessId),
            eq(branchInventory.branchId, parsed.data.fromBranchId),
            eq(branchInventory.productId, parsed.data.productId),
          ),
        )
        .limit(1);

      const available = srcInv ? Number(srcInv.quantity) - Number(srcInv.reservedQty) : 0;
      if (available < parsed.data.quantity) {
        res.status(400).json({
          error: `Source branch only has ${available} available to transfer.`,
        });
        return;
      }

      const [created] = await db
        .insert(stockTransfers)
        .values({
          businessId: user.businessId,
          transferNumber: makeCode('TRF'),
          fromBranchId: parsed.data.fromBranchId,
          toBranchId: parsed.data.toBranchId,
          productId: parsed.data.productId,
          quantity: parsed.data.quantity,
          status: 'requested',
          notes: parsed.data.notes,
          requestedBy: user.name,
        })
        .returning();

      res.status(201).json({ transfer: created });
    } catch (error) {
      console.error('Transfer create error:', error);
      res.status(500).json({ error: 'Could not create transfer request.' });
    }
  },
);

app.patch(
  '/api/staff/transfers/:id/status',
  requireAuth,
  requireRoles('owner', 'branch_manager', 'inventory_manager'),
  async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      const schema = z.object({
        status: z.enum(['approved', 'in_transit', 'received', 'cancelled']),
      });
      const parsed = schema.safeParse(req.body);
      if (!Number.isFinite(id) || !parsed.success) {
        res.status(400).json({ error: 'Invalid transfer update.' });
        return;
      }

      const user = req.appUser!;
      const updated = await db.transaction(async (tx) => {
        const [trf] = await tx
          .select()
          .from(stockTransfers)
          .where(and(eq(stockTransfers.id, id), eq(stockTransfers.businessId, user.businessId)))
          .limit(1);
        if (!trf) throw new Error('Transfer record not found.');

        const next = parsed.data.status;
        if (trf.status === 'received' || trf.status === 'cancelled') {
          throw new Error('This transfer is already closed.');
        }

        // Only deduct from source when marked sent (in_transit)
        if (next === 'in_transit' && trf.status !== 'in_transit') {
          const [srcInv] = await tx
            .select()
            .from(branchInventory)
            .where(
              and(
                eq(branchInventory.branchId, trf.fromBranchId),
                eq(branchInventory.productId, trf.productId),
              ),
            )
            .limit(1);
          if (!srcInv || Number(srcInv.quantity) < Number(trf.quantity)) {
            throw new Error('Source branch no longer has enough stock to dispatch.');
          }
          await tx
            .update(branchInventory)
            .set({
              quantity: Number(srcInv.quantity) - Number(trf.quantity),
              updatedAt: new Date(),
            })
            .where(eq(branchInventory.id, srcInv.id));

          await tx.insert(stockLogs).values({
            businessId: user.businessId,
            branchId: trf.fromBranchId,
            productId: trf.productId,
            changeType: 'transfer_out',
            quantityDelta: -Number(trf.quantity),
            note: `Dispatched ${trf.transferNumber}`,
            actorName: user.name,
          });
        }

        // Only credit destination when receiving branch confirms receipt!
        if (next === 'received') {
          if (trf.status !== 'in_transit') {
            throw new Error('Goods must be marked as Sent before confirming receipt.');
          }
          const [dstInv] = await tx
            .select()
            .from(branchInventory)
            .where(
              and(
                eq(branchInventory.branchId, trf.toBranchId),
                eq(branchInventory.productId, trf.productId),
              ),
            )
            .limit(1);
          if (dstInv) {
            await tx
              .update(branchInventory)
              .set({
                quantity: Number(dstInv.quantity) + Number(trf.quantity),
                updatedAt: new Date(),
              })
              .where(eq(branchInventory.id, dstInv.id));
          } else {
            await tx.insert(branchInventory).values({
              businessId: user.businessId,
              branchId: trf.toBranchId,
              productId: trf.productId,
              quantity: Number(trf.quantity),
              reservedQty: 0,
              damagedQty: 0,
              lowStockThreshold: 35,
            });
          }

          await tx.insert(stockLogs).values({
            businessId: user.businessId,
            branchId: trf.toBranchId,
            productId: trf.productId,
            changeType: 'transfer_in',
            quantityDelta: Number(trf.quantity),
            note: `Confirmed receipt ${trf.transferNumber}`,
            actorName: user.name,
          });
        }

        const [row] = await tx
          .update(stockTransfers)
          .set({
            status: next,
            approvedBy: next === 'approved' ? user.name : trf.approvedBy,
            dispatchedAt: next === 'in_transit' ? new Date() : trf.dispatchedAt,
            receivedAt: next === 'received' ? new Date() : trf.receivedAt,
          })
          .where(eq(stockTransfers.id, trf.id))
          .returning();

        await tx.insert(activityLogs).values({
          businessId: user.businessId,
          branchId: trf.toBranchId,
          actorName: user.name,
          actorRole: user.role,
          action: `Transfer ${next.replace('_', ' ')}`,
          details: `${trf.transferNumber} (${trf.quantity} units) marked ${next.replace('_', ' ')}.`,
        });

        return row;
      });

      res.json({ transfer: updated });
    } catch (error) {
      console.error('Transfer status error:', error);
      res.status(400).json({ error: error instanceof Error ? error.message : 'Transfer update failed.' });
    }
  },
);

// Customers: Create walk-in customer
app.post(
  '/api/staff/customers',
  requireAuth,
  requireRoles(...STAFF_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const schema = z.object({
        name: z.string().trim().min(2).max(120),
        phone: z.string().trim().min(6).max(30),
        email: z.string().trim().max(120).default(''),
        address: z.string().trim().max(300).default(''),
        city: z.string().trim().max(80).default(''),
        preferredBranchId: z.number().int().positive().nullable().optional(),
        budgetRange: z.string().trim().max(60).default(''),
        roomRequirement: z.string().trim().max(200).default(''),
        notes: z.string().trim().max(400).default(''),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Please enter customer name and mobile number.' });
        return;
      }

      const user = req.appUser!;
      const [created] = await db
        .insert(customers)
        .values({ ...parsed.data, businessId: user.businessId })
        .returning();

      res.status(201).json({ customer: created });
    } catch (error) {
      console.error('Customer create error:', error);
      res.status(500).json({ error: 'Could not save customer.' });
    }
  },
);

// Convert quotation to Order
app.patch(
  '/api/staff/quotations/:id/convert',
  requireAuth,
  requireRoles(...STAFF_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const quoteId = Number(req.params.id);
      if (!Number.isFinite(quoteId)) {
        res.status(400).json({ error: 'Invalid quotation ID.' });
        return;
      }
      const user = req.appUser!;
      const result = await db.transaction(async (tx) => {
        const [q] = await tx
          .select()
          .from(quotations)
          .where(and(eq(quotations.id, quoteId), eq(quotations.businessId, user.businessId)))
          .limit(1);
        if (!q) throw new Error('Quotation not found.');
        if (q.status === 'converted') throw new Error('Quotation has already been converted to an order.');

        const qItems = await tx
          .select()
          .from(quotationItems)
          .where(eq(quotationItems.quotationId, q.id));

        const [orderRow] = await tx
          .insert(orders)
          .values({
            businessId: user.businessId,
            branchId: q.branchId,
            orderNumber: makeCode('ORD'),
            customerId: q.customerId,
            salesmanId: q.salesmanId ?? user.id,
            salesmanName: q.salesmanName || user.name,
            status: 'confirmed',
            fulfillmentType: 'delivery',
            subtotal: q.subtotal,
            discount: q.discount,
            taxRate: q.taxRate,
            taxAmount: q.taxAmount,
            total: q.total,
            paidAmount: 0,
            dueAmount: q.total,
            notes: `Converted from ${q.quoteNumber}. ${q.notes}`.trim(),
          })
          .returning();

        if (qItems.length > 0) {
          await tx.insert(orderItems).values(
            qItems.map((it) => ({
              orderId: orderRow.id,
              productId: it.productId,
              productName: it.productName,
              unitType: it.unitType,
              quantity: it.quantity,
              unitPrice: it.unitPrice,
              lineTotal: it.lineTotal,
            })),
          );
        }

        await tx
          .update(quotations)
          .set({ status: 'converted', convertedOrderId: orderRow.id })
          .where(eq(quotations.id, q.id));

        return orderRow;
      });

      res.json({ order: result });
    } catch (error) {
      console.error('Convert quote error:', error);
      res.status(400).json({ error: error instanceof Error ? error.message : 'Conversion failed.' });
    }
  },
);

// Update order status (with stock deduction on delivery or release on cancel)
app.patch(
  '/api/staff/orders/:id/status',
  requireAuth,
  requireRoles(...STAFF_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const orderId = Number(req.params.id);
      const schema = z.object({
        status: z.enum(['received', 'confirmed', 'preparing', 'dispatched', 'delivered', 'cancelled']),
      });
      const parsed = schema.safeParse(req.body);
      if (!Number.isFinite(orderId) || !parsed.success) {
        res.status(400).json({ error: 'Invalid order update.' });
        return;
      }

      const user = req.appUser!;
      const updated = await db.transaction(async (tx) => {
        const [ord] = await tx
          .select()
          .from(orders)
          .where(and(eq(orders.id, orderId), eq(orders.businessId, user.businessId)))
          .limit(1);
        if (!ord) throw new Error('Order not found.');

        const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, ord.id));

        if (parsed.data.status === 'cancelled' && ord.status !== 'cancelled') {
          for (const it of items) {
            const [inv] = await tx
              .select()
              .from(branchInventory)
              .where(and(eq(branchInventory.branchId, ord.branchId), eq(branchInventory.productId, it.productId)))
              .limit(1);
            if (inv) {
              await tx
                .update(branchInventory)
                .set({
                  reservedQty: Math.max(0, Number(inv.reservedQty) - Number(it.quantity)),
                  updatedAt: new Date(),
                })
                .where(eq(branchInventory.id, inv.id));
            }
          }
        }

        if (parsed.data.status === 'delivered' && ord.status !== 'delivered') {
          for (const it of items) {
            const [inv] = await tx
              .select()
              .from(branchInventory)
              .where(and(eq(branchInventory.branchId, ord.branchId), eq(branchInventory.productId, it.productId)))
              .limit(1);
            if (inv) {
              await tx
                .update(branchInventory)
                .set({
                  quantity: Math.max(0, Number(inv.quantity) - Number(it.quantity)),
                  reservedQty: Math.max(0, Number(inv.reservedQty) - Number(it.quantity)),
                  updatedAt: new Date(),
                })
                .where(eq(branchInventory.id, inv.id));

              await tx.insert(stockLogs).values({
                businessId: user.businessId,
                branchId: ord.branchId,
                productId: it.productId,
                changeType: 'outgoing',
                quantityDelta: -Number(it.quantity),
                note: `Delivered ${ord.orderNumber}`,
                actorName: user.name,
              });
            }
          }
        }

        const [row] = await tx
          .update(orders)
          .set({ status: parsed.data.status, updatedAt: new Date() })
          .where(eq(orders.id, ord.id))
          .returning();

        await tx.insert(activityLogs).values({
          businessId: user.businessId,
          branchId: ord.branchId,
          actorName: user.name,
          actorRole: user.role,
          action: 'Order Status Updated',
          details: `${ord.orderNumber} changed from ${ord.status} to ${parsed.data.status}.`,
        });
        return row;
      });

      res.json({ order: updated });
    } catch (error) {
      console.error('Order status error:', error);
      res.status(400).json({ error: error instanceof Error ? error.message : 'Status update failed.' });
    }
  },
);

// Record payment or refund atomically (idempotency protected against double counting)
app.post(
  '/api/staff/payments',
  requireAuth,
  requireRoles('owner', 'branch_manager', 'billing_operator', 'accountant', 'sales_executive'),
  async (req: AuthRequest, res: Response) => {
    try {
      const schema = z.object({
        orderId: z.number().int().positive(),
        amount: z.number().positive(),
        type: z.enum(['advance', 'partial', 'full', 'refund']).default('partial'),
        method: z.enum(['UPI', 'Cash', 'Bank Transfer', 'Card']).default('UPI'),
        reference: z.string().trim().max(100).default(''),
        idempotencyKey: z.string().trim().max(120).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Please enter a valid payment amount and method.' });
        return;
      }

      const user = req.appUser!;
      const result = await db.transaction(async (tx) => {
        if (parsed.data.idempotencyKey) {
          const dup = await tx
            .select()
            .from(payments)
            .where(eq(payments.idempotencyKey, parsed.data.idempotencyKey))
            .limit(1);
          if (dup.length > 0) return dup[0];
        }

        const [ord] = await tx
          .select()
          .from(orders)
          .where(and(eq(orders.id, parsed.data.orderId), eq(orders.businessId, user.businessId)))
          .limit(1);
        if (!ord) throw new Error('Order not found.');

        const signedAmount = parsed.data.type === 'refund' ? -parsed.data.amount : parsed.data.amount;
        const newPaid = Math.max(0, Number(ord.paidAmount) + signedAmount);
        const newDue = Math.max(0, Number(ord.total) - newPaid);

        const [payRow] = await tx
          .insert(payments)
          .values({
            businessId: user.businessId,
            branchId: ord.branchId,
            orderId: ord.id,
            customerId: ord.customerId,
            amount: parsed.data.amount,
            type: parsed.data.type,
            method: parsed.data.method,
            reference: parsed.data.reference,
            idempotencyKey: parsed.data.idempotencyKey ?? null,
            recordedBy: user.name,
          })
          .returning();

        await tx
          .update(orders)
          .set({ paidAmount: newPaid, dueAmount: newDue, updatedAt: new Date() })
          .where(eq(orders.id, ord.id));

        await tx.insert(activityLogs).values({
          businessId: user.businessId,
          branchId: ord.branchId,
          actorName: user.name,
          actorRole: user.role,
          action: parsed.data.type === 'refund' ? 'Refund Processed' : 'Payment Recorded',
          details: `${parsed.data.type} ₹${Math.round(parsed.data.amount).toLocaleString('en-IN')} (${parsed.data.method}) on ${ord.orderNumber}.`,
        });

        return payRow;
      });

      res.status(201).json({ payment: result });
    } catch (error) {
      console.error('Payment record error:', error);
      res.status(400).json({ error: error instanceof Error ? error.message : 'Payment could not be recorded.' });
    }
  },
);

// Record branch expense
app.post(
  '/api/staff/expenses',
  requireAuth,
  requireRoles('owner', 'branch_manager', 'accountant'),
  async (req: AuthRequest, res: Response) => {
    try {
      const schema = z.object({
        branchId: z.number().int().positive(),
        category: z.string().trim().min(2).max(60),
        amount: z.number().positive(),
        description: z.string().trim().min(2).max(300),
        expenseDate: z.string().trim().min(4).max(20),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Please complete all expense details.' });
        return;
      }
      const user = req.appUser!;
      const [created] = await db
        .insert(expenses)
        .values({
          businessId: user.businessId,
          branchId: parsed.data.branchId,
          category: parsed.data.category,
          amount: parsed.data.amount,
          description: parsed.data.description,
          expenseDate: parsed.data.expenseDate,
          recordedBy: user.name,
        })
        .returning();

      res.status(201).json({ expense: created });
    } catch (error) {
      console.error('Expense error:', error);
      res.status(500).json({ error: 'Could not save expense.' });
    }
  },
);

// Owner AI Business Assistant (read-only grounded analysis using live DB snapshot)
app.post(
  '/api/owner/ai-assistant',
  requireAuth,
  requireRoles('owner', 'branch_manager'),
  async (req: AuthRequest, res: Response) => {
    try {
      const schema = z.object({
        question: z.string().trim().min(3).max(500),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Please enter a business question.' });
        return;
      }

      const user = req.appUser!;
      const [branchRows, prodList, allOrders, allCustomers, allStaff, allExpenses, allTransfers] =
        await Promise.all([
          db.select().from(branches).where(eq(branches.businessId, user.businessId)),
          getHydratedProducts(user.businessId, true),
          db.select().from(orders).where(eq(orders.businessId, user.businessId)),
          db.select().from(customers).where(eq(customers.businessId, user.businessId)),
          db.select().from(users).where(eq(users.businessId, user.businessId)),
          db.select().from(expenses).where(eq(expenses.businessId, user.businessId)),
          db.select().from(stockTransfers).where(eq(stockTransfers.businessId, user.businessId)),
        ]);

      const customerMap = new Map(allCustomers.map((c) => [c.id, c.name]));
      const branchSummary = branchRows.map((b) => {
        const bOrd = allOrders.filter((o) => o.branchId === b.id && o.status !== 'cancelled');
        const sales = bOrd.reduce((s, o) => s + Number(o.total), 0);
        const exp = allExpenses.filter((e) => e.branchId === b.id).reduce((s, e) => s + Number(e.amount), 0);
        return { name: b.name, city: b.city, totalSalesINR: Math.round(sales), orderCount: bOrd.length, expensesINR: Math.round(exp) };
      });

      const pendingDues = allOrders
        .filter((o) => o.status !== 'cancelled' && Number(o.dueAmount) > 0)
        .map((o) => ({
          orderNumber: o.orderNumber,
          customer: customerMap.get(o.customerId) ?? 'Customer',
          dueINR: Math.round(Number(o.dueAmount)),
          status: o.status,
        }));

      const lowStock = prodList.flatMap((p) =>
        p.stockByBranch
          .filter((s) => s.availableQty <= s.lowStockThreshold)
          .map((s) => ({
            product: p.name,
            branch: s.branchName,
            available: s.availableQty,
            threshold: s.lowStockThreshold,
            unit: p.unitType,
          })),
      );

      const staffPerf = allStaff
        .filter((s) => s.role !== 'customer')
        .map((s) => {
          const verified = allOrders
            .filter((o) => o.status === 'delivered' && (o.salesmanId === s.id || o.secondarySalesmanId === s.id))
            .reduce((sum, o) => sum + Number(o.total) * (o.secondarySalesmanId ? 0.5 : 1), 0);
          return {
            name: s.name,
            role: s.role,
            targetINR: Math.round(Number(s.monthlyTarget)),
            verifiedSalesINR: Math.round(verified),
          };
        });

      const snapshot = {
        branches: branchSummary,
        pendingDues,
        lowStock,
        staffPerformance: staffPerf,
        pendingTransfers: allTransfers.filter((t) => t.status !== 'received' && t.status !== 'cancelled').length,
        productCount: prodList.length,
        stockMatrix: prodList.map((p) => ({
          product: p.name,
          category: p.category,
          unit: p.unitType,
          branches: p.stockByBranch.map((s) => ({ branch: s.branchCity, avail: s.availableQty })),
        })),
      };

      const ai = getGeminiClient();
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction:
          'You are the helpful SBMS 2.0 Owner Business Assistant. Answer in simple, clear, everyday English that any showroom owner can read effortlessly. Use ONLY the real business snapshot provided. Never invent numbers, names, or products. Mention clearly that you provide read-only advice and never change orders, payments, or stock automatically. Keep answers concise (short paragraphs or plain bullets, no markdown code blocks).',
        input: `LIVE BUSINESS DATA:\n${JSON.stringify(snapshot)}\n\nOWNER QUESTION:\n${parsed.data.question}`,
        store: false,
      });

      const answer = interaction.output_text?.trim() || 'I could not generate a summary right now.';
      // Suppress unused warning
      void sql;
      res.json({ answer });
    } catch (error) {
      console.error('Owner AI assistant error:', error);
      res.status(502).json({
        error: error instanceof Error ? error.message : 'Assistant is temporarily unavailable.',
      });
    }
  },
);

// ---------------------------------------------------------------------------
// VITE DEV MIDDLEWARE / STATIC PROD SERVING
// ---------------------------------------------------------------------------

async function startServer() {
  const port = Number(process.env['PORT'] || 3000);
  const isProd = process.env['NODE_ENV'] === 'production';
  const httpServer = createHttpServer(app);

  if (!isProd) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`SBMS 2.0 running on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
