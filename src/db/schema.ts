import {
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const businesses = pgTable('businesses', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  tagline: text('tagline').notNull().default('Stone, Tile & Bath Atelier'),
  currency: text('currency').notNull().default('INR'),
  taxLabel: text('tax_label').notNull().default('GST'),
  defaultTaxRate: doublePrecision('default_tax_rate').notNull().default(18),
  gstNumber: text('gst_number').notNull().default('37AABCS1429B1Z5'),
  phone: text('phone').notNull().default('+91 98480 12345'),
  email: text('email').notNull().default('hello@stonecraftshowroom.in'),
  address: text('address').notNull().default('Kadapa, Andhra Pradesh'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const branches = pgTable('branches', {
  id: serial('id').primaryKey(),
  businessId: integer('business_id')
    .references(() => businesses.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  code: text('code').notNull(),
  city: text('city').notNull(),
  address: text('address').notNull(),
  phone: text('phone').notNull(),
  workingHours: text('working_hours').notNull().default('9:30 AM – 8:00 PM'),
  managerName: text('manager_name').notNull().default(''),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  businessId: integer('business_id')
    .references(() => businesses.id, { onDelete: 'cascade' })
    .notNull(),
  branchId: integer('branch_id').references(() => branches.id, { onDelete: 'set null' }),
  name: text('name').notNull(),
  email: text('email').notNull(),
  phone: text('phone').notNull().default(''),
  role: text('role').notNull().default('customer'), // owner | branch_manager | sales_executive | billing_operator | inventory_manager | accountant | delivery_manager | customer
  monthlyTarget: doublePrecision('monthly_target').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const products = pgTable('products', {
  id: serial('id').primaryKey(),
  businessId: integer('business_id')
    .references(() => businesses.id, { onDelete: 'cascade' })
    .notNull(),
  code: text('code').notNull(),
  name: text('name').notNull(),
  brand: text('brand').notNull(),
  category: text('category').notNull(), // Tiles | Marbles | Granites | Sanitaryware | Kitchen | Bathroom | Decorative
  colour: text('colour').notNull(),
  size: text('size').notNull(),
  finish: text('finish').notNull(), // Honed | Matte | Polished | Fluted | Textured | Brushed
  usage: text('usage').notNull().default('Indoor'), // Indoor | Outdoor | Both
  unitType: text('unit_type').notNull().default('box'), // sqft | box | piece | unit
  boxCoverageSqft: doublePrecision('box_coverage_sqft').notNull().default(16),
  tilesPerBox: integer('tiles_per_box').notNull().default(4),
  sellingPrice: doublePrecision('selling_price').notNull(),
  purchasePrice: doublePrecision('purchase_price').notNull(),
  description: text('description').notNull(),
  imageUrl: text('image_url').notNull(),
  swatchHex: text('swatch_hex').notNull().default('#d8cfc2'),
  textureStyle: text('texture_style').notNull().default('tile_travertine'),
  isTrending: boolean('is_trending').notNull().default(false),
  isNewArrival: boolean('is_new_arrival').notNull().default(false),
  isArchived: boolean('is_archived').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const branchInventory = pgTable(
  'branch_inventory',
  {
    id: serial('id').primaryKey(),
    businessId: integer('business_id')
      .references(() => businesses.id, { onDelete: 'cascade' })
      .notNull(),
    branchId: integer('branch_id')
      .references(() => branches.id, { onDelete: 'cascade' })
      .notNull(),
    productId: integer('product_id')
      .references(() => products.id, { onDelete: 'cascade' })
      .notNull(),
    quantity: doublePrecision('quantity').notNull().default(0),
    reservedQty: doublePrecision('reserved_qty').notNull().default(0),
    damagedQty: doublePrecision('damaged_qty').notNull().default(0),
    lowStockThreshold: doublePrecision('low_stock_threshold').notNull().default(25),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('branch_product_idx').on(table.branchId, table.productId)],
);

export const stockLogs = pgTable('stock_logs', {
  id: serial('id').primaryKey(),
  businessId: integer('business_id')
    .references(() => businesses.id, { onDelete: 'cascade' })
    .notNull(),
  branchId: integer('branch_id')
    .references(() => branches.id, { onDelete: 'cascade' })
    .notNull(),
  productId: integer('product_id')
    .references(() => products.id, { onDelete: 'cascade' })
    .notNull(),
  changeType: text('change_type').notNull(), // incoming | outgoing | damaged | returned | transfer_out | transfer_in | order_reserved | order_released
  quantityDelta: doublePrecision('quantity_delta').notNull(),
  note: text('note').notNull().default(''),
  actorName: text('actor_name').notNull().default('System'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const stockTransfers = pgTable('stock_transfers', {
  id: serial('id').primaryKey(),
  businessId: integer('business_id')
    .references(() => businesses.id, { onDelete: 'cascade' })
    .notNull(),
  transferNumber: text('transfer_number').notNull().unique(),
  fromBranchId: integer('from_branch_id')
    .references(() => branches.id, { onDelete: 'restrict' })
    .notNull(),
  toBranchId: integer('to_branch_id')
    .references(() => branches.id, { onDelete: 'restrict' })
    .notNull(),
  productId: integer('product_id')
    .references(() => products.id, { onDelete: 'restrict' })
    .notNull(),
  quantity: doublePrecision('quantity').notNull(),
  status: text('status').notNull().default('requested'), // requested | approved | in_transit | received | cancelled
  notes: text('notes').notNull().default(''),
  requestedBy: text('requested_by').notNull().default(''),
  approvedBy: text('approved_by').notNull().default(''),
  dispatchedAt: timestamp('dispatched_at'),
  receivedAt: timestamp('received_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const customers = pgTable('customers', {
  id: serial('id').primaryKey(),
  businessId: integer('business_id')
    .references(() => businesses.id, { onDelete: 'cascade' })
    .notNull(),
  userUid: text('user_uid'),
  name: text('name').notNull(),
  phone: text('phone').notNull(),
  email: text('email').notNull().default(''),
  address: text('address').notNull().default(''),
  city: text('city').notNull().default(''),
  preferredBranchId: integer('preferred_branch_id').references(() => branches.id, {
    onDelete: 'set null',
  }),
  budgetRange: text('budget_range').notNull().default(''),
  roomRequirement: text('room_requirement').notNull().default(''),
  loyaltyPoints: integer('loyalty_points').notNull().default(0),
  notes: text('notes').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const roomDesigns = pgTable('room_designs', {
  id: serial('id').primaryKey(),
  businessId: integer('business_id')
    .references(() => businesses.id, { onDelete: 'cascade' })
    .notNull(),
  customerId: integer('customer_id').references(() => customers.id, { onDelete: 'set null' }),
  userUid: text('user_uid'),
  title: text('title').notNull(),
  roomType: text('room_type').notNull(),
  lengthFt: doublePrecision('length_ft').notNull(),
  widthFt: doublePrecision('width_ft').notNull(),
  heightFt: doublePrecision('height_ft').notNull(),
  openingsSqft: doublePrecision('openings_sqft').notNull().default(35),
  floorProductId: integer('floor_product_id').references(() => products.id, { onDelete: 'set null' }),
  wallProductId: integer('wall_product_id').references(() => products.id, { onDelete: 'set null' }),
  counterProductId: integer('counter_product_id').references(() => products.id, {
    onDelete: 'set null',
  }),
  panelProductId: integer('panel_product_id').references(() => products.id, { onDelete: 'set null' }),
  lightingPreset: text('lighting_preset').notNull().default('daylight'),
  wastagePercent: doublePrecision('wastage_percent').notNull().default(10),
  estimatedTotal: doublePrecision('estimated_total').notNull().default(0),
  configJson: jsonb('config_json'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const quotations = pgTable('quotations', {
  id: serial('id').primaryKey(),
  businessId: integer('business_id')
    .references(() => businesses.id, { onDelete: 'cascade' })
    .notNull(),
  branchId: integer('branch_id')
    .references(() => branches.id, { onDelete: 'restrict' })
    .notNull(),
  quoteNumber: text('quote_number').notNull().unique(),
  customerId: integer('customer_id')
    .references(() => customers.id, { onDelete: 'restrict' })
    .notNull(),
  salesmanId: integer('salesman_id').references(() => users.id, { onDelete: 'set null' }),
  salesmanName: text('salesman_name').notNull().default('Online'),
  status: text('status').notNull().default('sent'), // draft | sent | approved | converted | cancelled
  subtotal: doublePrecision('subtotal').notNull(),
  discount: doublePrecision('discount').notNull().default(0),
  taxRate: doublePrecision('tax_rate').notNull().default(18),
  taxAmount: doublePrecision('tax_amount').notNull().default(0),
  total: doublePrecision('total').notNull(),
  notes: text('notes').notNull().default(''),
  convertedOrderId: integer('converted_order_id'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const quotationItems = pgTable('quotation_items', {
  id: serial('id').primaryKey(),
  quotationId: integer('quotation_id')
    .references(() => quotations.id, { onDelete: 'cascade' })
    .notNull(),
  productId: integer('product_id')
    .references(() => products.id, { onDelete: 'restrict' })
    .notNull(),
  productName: text('product_name').notNull(),
  unitType: text('unit_type').notNull(),
  quantity: doublePrecision('quantity').notNull(),
  unitPrice: doublePrecision('unit_price').notNull(),
  lineTotal: doublePrecision('line_total').notNull(),
});

export const orders = pgTable('orders', {
  id: serial('id').primaryKey(),
  businessId: integer('business_id')
    .references(() => businesses.id, { onDelete: 'cascade' })
    .notNull(),
  branchId: integer('branch_id')
    .references(() => branches.id, { onDelete: 'restrict' })
    .notNull(),
  orderNumber: text('order_number').notNull().unique(),
  customerId: integer('customer_id')
    .references(() => customers.id, { onDelete: 'restrict' })
    .notNull(),
  userUid: text('user_uid'),
  salesmanId: integer('salesman_id').references(() => users.id, { onDelete: 'set null' }),
  salesmanName: text('salesman_name').notNull().default('Online'),
  secondarySalesmanId: integer('secondary_salesman_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  status: text('status').notNull().default('received'), // received | confirmed | preparing | dispatched | delivered | cancelled
  fulfillmentType: text('fulfillment_type').notNull().default('delivery'), // delivery | collection
  installRequested: boolean('install_requested').notNull().default(false),
  deliveryAddress: text('delivery_address').notNull().default(''),
  subtotal: doublePrecision('subtotal').notNull(),
  discount: doublePrecision('discount').notNull().default(0),
  taxRate: doublePrecision('tax_rate').notNull().default(18),
  taxAmount: doublePrecision('tax_amount').notNull().default(0),
  total: doublePrecision('total').notNull(),
  paidAmount: doublePrecision('paid_amount').notNull().default(0),
  dueAmount: doublePrecision('due_amount').notNull().default(0),
  notes: text('notes').notNull().default(''),
  idempotencyKey: text('idempotency_key'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const orderItems = pgTable('order_items', {
  id: serial('id').primaryKey(),
  orderId: integer('order_id')
    .references(() => orders.id, { onDelete: 'cascade' })
    .notNull(),
  productId: integer('product_id')
    .references(() => products.id, { onDelete: 'restrict' })
    .notNull(),
  productName: text('product_name').notNull(),
  unitType: text('unit_type').notNull(),
  quantity: doublePrecision('quantity').notNull(),
  unitPrice: doublePrecision('unit_price').notNull(),
  lineTotal: doublePrecision('line_total').notNull(),
});

export const payments = pgTable('payments', {
  id: serial('id').primaryKey(),
  businessId: integer('business_id')
    .references(() => businesses.id, { onDelete: 'cascade' })
    .notNull(),
  branchId: integer('branch_id')
    .references(() => branches.id, { onDelete: 'restrict' })
    .notNull(),
  orderId: integer('order_id')
    .references(() => orders.id, { onDelete: 'cascade' })
    .notNull(),
  customerId: integer('customer_id')
    .references(() => customers.id, { onDelete: 'restrict' })
    .notNull(),
  amount: doublePrecision('amount').notNull(),
  type: text('type').notNull().default('advance'), // advance | partial | full | refund
  method: text('method').notNull().default('UPI'), // UPI | Cash | Bank Transfer | Card
  reference: text('reference').notNull().default(''),
  idempotencyKey: text('idempotency_key').unique(),
  recordedBy: text('recorded_by').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const expenses = pgTable('expenses', {
  id: serial('id').primaryKey(),
  businessId: integer('business_id')
    .references(() => businesses.id, { onDelete: 'cascade' })
    .notNull(),
  branchId: integer('branch_id')
    .references(() => branches.id, { onDelete: 'restrict' })
    .notNull(),
  category: text('category').notNull(), // Transport | Utilities | Salaries | Showroom Maintenance | Loading
  amount: doublePrecision('amount').notNull(),
  description: text('description').notNull(),
  expenseDate: text('expense_date').notNull(),
  recordedBy: text('recorded_by').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const appointments = pgTable('appointments', {
  id: serial('id').primaryKey(),
  businessId: integer('business_id')
    .references(() => businesses.id, { onDelete: 'cascade' })
    .notNull(),
  branchId: integer('branch_id')
    .references(() => branches.id, { onDelete: 'restrict' })
    .notNull(),
  customerName: text('customer_name').notNull(),
  phone: text('phone').notNull(),
  type: text('type').notNull().default('showroom_visit'), // showroom_visit | site_measurement
  preferredDate: text('preferred_date').notNull(),
  notes: text('notes').notNull().default(''),
  status: text('status').notNull().default('scheduled'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const suppliers = pgTable('suppliers', {
  id: serial('id').primaryKey(),
  businessId: integer('business_id')
    .references(() => businesses.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  category: text('category').notNull(),
  phone: text('phone').notNull(),
  city: text('city').notNull(),
  pendingDues: doublePrecision('pending_dues').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  businessId: integer('business_id')
    .references(() => businesses.id, { onDelete: 'cascade' })
    .notNull(),
  branchId: integer('branch_id').references(() => branches.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  message: text('message').notNull(),
  level: text('level').notNull().default('info'), // info | warning | alert
  isRead: boolean('is_read').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const activityLogs = pgTable('activity_logs', {
  id: serial('id').primaryKey(),
  businessId: integer('business_id')
    .references(() => businesses.id, { onDelete: 'cascade' })
    .notNull(),
  branchId: integer('branch_id').references(() => branches.id, { onDelete: 'set null' }),
  actorName: text('actor_name').notNull(),
  actorRole: text('actor_role').notNull(),
  action: text('action').notNull(),
  details: text('details').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
