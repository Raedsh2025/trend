export interface Brand {
  id: string;
  name: string;
  name_ar: string;
  logo_url?: string | null;
  is_active: number;
  product_count?: number;
}

export interface ProductVariant {
  id: string;
  product_id?: string;
  storage_capacity: string;
  color: string;
  sku: string;
  sale_price: number;
  current_stock: number;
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
  is_published?: number;
  is_archived?: number;
  variants: ProductVariant[];
  images: Array<{ id: string; url: string; is_primary: number; alt_text?: string }>;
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
