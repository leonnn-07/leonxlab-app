export type ProductCategory = 'Desktop Software' | 'SaaS' | 'Utilities' | 'Event Software' | 'Other';
export type ProductStatus = 'draft' | 'published' | 'archived';
export type LicenseEnvironment = 'development' | 'production';
export type LicenseStatus = 'pending' | 'active' | 'expired' | 'revoked';
export type OrderStatus = 'PENDING' | 'WAITING_PAYMENT' | 'PAYMENT_SUBMITTED' | 'PAID' | 'CANCELLED' | 'EXPIRED' | 'REFUNDED';
export type AuditAction =
  | 'ADMIN_LOGIN'
  | 'LICENSE_CREATED'
  | 'LICENSE_REVOKED'
  | 'LICENSE_ACTIVATED'
  | 'ORDER_CREATED'
  | 'PAYMENT_APPROVED'
  | 'PAYMENT_REJECTED'
  | 'PRODUCT_CREATED'
  | 'PRODUCT_UPDATED'
  | 'CUSTOMER_CREATED';

export interface Product {
  id: string;
  slug: string;
  name: string;
  description: string;
  category: ProductCategory;
  platform: string;
  version: string;
  price: number;
  currency: string;
  status: ProductStatus;
  features: string[];
  screenshots: string[];
  createdAt: string;
  updatedAt: string;
}

export interface LicenseType {
  id: string;
  productId: string;
  name: string;
  slug: string;
  durationDays: number | null;
  price: number;
  currency: string;
  maxActivations: number;
  features: string[];
  environment: LicenseEnvironment[];
  createdAt: string;
}

export interface License {
  id: string;
  productId: string;
  customerId: string | null;
  referenceCode: string;
  licenseId: string;
  licenseType: string;
  environment: LicenseEnvironment;
  issuedAt: string;
  operatingDate: string;
  expiresAt: string | null;
  status: LicenseStatus;
  maxActivations: number;
  features: string[];
  revokedAt: string | null;
  createdAt: string;
}

export interface Customer {
  id: string;
  name: string;
  email: string;
  company?: string | null;
  status: 'active' | 'inactive';
  createdAt: string;
}

export interface Order {
  id: string;
  customerId: string;
  productId: string;
  status: OrderStatus;
  total: number;
  currency: string;
  createdAt: string;
  updatedAt: string;
}

export interface Payment {
  id: string;
  orderId: string;
  provider: string;
  status: 'PENDING' | 'SUBMITTED' | 'PAID' | 'REJECTED' | 'CANCELLED';
  amount: number;
  currency: string;
  qrCode?: string | null;
  metadata?: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLog {
  id: string;
  actor: string;
  action: AuditAction;
  entity: string;
  entityId: string | null;
  timestamp: string;
  metadata?: Record<string, unknown>;
}
