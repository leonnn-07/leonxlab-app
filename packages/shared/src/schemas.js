import { z } from 'zod';
export const ProductSchema = z.object({
    id: z.string().optional(),
    slug: z.string().min(2),
    name: z.string().min(2),
    description: z.string().min(10),
    category: z.enum(['Desktop Software', 'SaaS', 'Utilities', 'Event Software', 'Other']),
    platform: z.string().min(1),
    version: z.string().min(1),
    price: z.number().nonnegative(),
    currency: z.string().default('IDR'),
    status: z.enum(['draft', 'published', 'archived']).default('published'),
    features: z.array(z.string()),
    screenshots: z.array(z.string()).default([]),
    createdAt: z.string().optional(),
    updatedAt: z.string().optional(),
});
export const CustomerSchema = z.object({
    id: z.string().optional(),
    name: z.string().min(2),
    email: z.string().email(),
    company: z.string().nullable().optional(),
    status: z.enum(['active', 'inactive']).default('active'),
    createdAt: z.string().optional(),
});
export const LicensePayloadSchema = z.object({
    licenseSchemaVersion: z.literal(1).default(1),
    licenseId: z.string(),
    productId: z.string(),
    appId: z.string().nullable().optional(),
    customerId: z.string().nullable().optional(),
    referenceCode: z.string(),
    title: z.string().optional(),
    organizer: z.string().optional(),
    year: z.number().int().positive().optional(),
    environment: z.enum(['development', 'production']),
    licenseType: z.string(),
    issuedAt: z.string(),
    operatingDate: z.string(),
    expiresAt: z.string().nullable().optional(),
    maxActivations: z.number().int().positive(),
    features: z.array(z.string()),
});
export const LicenseActivationResponseSchema = z.object({
    payload: LicensePayloadSchema,
    signature: z.string(),
    keyId: z.string().optional(),
});
