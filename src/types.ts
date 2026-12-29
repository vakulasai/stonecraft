export type UserRole =
  | 'owner'
  | 'branch_manager'
  | 'sales_executive'
  | 'billing_operator'
  | 'inventory_manager'
  | 'accountant'
  | 'delivery_manager'
  | 'customer';

export interface BusinessInfo {
  id: number;
  name: string;
  tagline: string;
  currency: string;
  taxLabel: string;
  defaultTaxRate: number;
  gstNumber: string;
  phone: string;
  email: string;
  address: string;
}

export interface BranchInfo {
  id: number;
  name: string;
  code: string;
  city: string;
  address: string;
  phone: string;
  workingHours: string;
  managerName: string;
  isActive: boolean;
}

export interface BranchStockEntry {
  branchId: number;
  branchName: string;
  branchCity: string;
  quantity: number;
  reservedQty: number;
  damagedQty: number;
  availableQty: number;
  lowStockThreshold: number;
}

export interface ProductItem {
  id: number;
  code: string;
  name: string;
  brand: string;
  category: string;
  colour: string;
  size: string;
  finish: string;
  usage: string;
  unitType: 'sqft' | 'box' | 'piece' | 'unit';
  boxCoverageSqft: number;
  tilesPerBox: number;
  sellingPrice: number;
  purchasePrice?: number;
  description: string;
  imageUrl: string;
  swatchHex: string;
  textureStyle: string;
  isTrending: boolean;
  isNewArrival: boolean;
  isArchived: boolean;
  stockByBranch: BranchStockEntry[];
  totalAvailable: number;
}

export interface AppUserProfile {
  id: number;
  uid: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  branchId: number | null;
  monthlyTarget: number;
}

export interface CartItem {
  product: ProductItem;
  quantity: number;
}

export interface RoomDesignItem {
  id: number;
  title: string;
  roomType: string;
  lengthFt: number;
  widthFt: number;
  heightFt: number;
  openingsSqft: number;
  floorProductId: number | null;
  wallProductId: number | null;
  counterProductId: number | null;
  panelProductId: number | null;
  lightingPreset: string;
  wastagePercent: number;
  estimatedTotal: number;
  createdAt: string;
}

export interface AIRecommendation {
  productId: number;
  roleLabel: string;
  reason: string;
  product?: ProductItem;
}

export function formatINR(amount: number): string {
  const num = Number.isFinite(amount) ? Math.round(amount) : 0;
  return '₹' + num.toLocaleString('en-IN');
}

export function unitLabel(unitType: string): string {
  switch (unitType) {
    case 'sqft':
      return 'sq. ft.';
    case 'box':
      return 'box';
    case 'piece':
      return 'piece';
    default:
      return 'unit';
  }
}

export function roleDisplayLabel(role: string): string {
  const map: Record<string, string> = {
    owner: 'Owner',
    branch_manager: 'Branch Manager',
    sales_executive: 'Sales Executive',
    billing_operator: 'Billing Operator',
    inventory_manager: 'Inventory Manager',
    accountant: 'Accountant',
    delivery_manager: 'Delivery Manager',
    customer: 'Customer',
  };
  return map[role] ?? role;
}
