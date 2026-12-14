export interface Brand {
  id: string;
  name: string;
  name_ar: string;
  logo_url?: string;
  is_active: number;
}

export interface ProductVariant {
  id: string;
  product_id?: string;
  storage_capacity: string;
  color: string;
  sku: string;
  sale_price: number;
  cost_price?: number;
  current_stock: number;
  alert_threshold?: number;
  in_stock?: number;
  is_available: number;
}

export interface Product {
  id: string;
  brand_id: string;
  brand_name: string;
  brand_name_ar: string;
  name: string;
  model: string;
  description: string;
  specifications: Record<string, string>;
  min_price: number;
  max_price: number;
  total_stock: number;
  is_available: boolean;
  variants: ProductVariant[];
  images: Array<{
    id: string;
    url: string;
    is_primary: number;
    alt_text?: string;
  }>;
}

export interface CompanySettings {
  company_name: string;
  phone: string;
  whatsapp: string;
  email: string;
  address: string;
  base_currency: string;
  exchange_rate_usd_to_syp: number;
}

export interface User {
  id: string;
  username: string;
  email: string;
  fullName: string;
  role: "ADMIN" | "MANAGER" | "STAFF";
}

export interface DashboardKPIs {
  sales: {
    totalRevenue: number;
    totalCOGS: number;
    grossProfit: number;
    invoicesCount: number;
    totalCollected: number;
    outstandingReceivables: number;
  };
  purchases: {
    totalPurchases: number;
    totalPaid: number;
    outstandingPayables: number;
    invoicesCount: number;
  };
  expenses: {
    totalOperatingExpenses: number;
    expensesCount: number;
  };
  profits: {
    grossProfit: number;
    netOperatingProfit: number;
    profitMarginPercent: number;
  };
  inventory: {
    totalPhonesInStock: number;
    totalInventoryCostValuation: number;
    expectedRetailRevenue: number;
    lowStockAlertsCount: number;
  };
  cashBalances: Array<{
    id: string;
    name: string;
    currency: string;
    balance: number;
  }>;
}
