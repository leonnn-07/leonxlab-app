"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LicenseActivationResponseSchema = exports.LicensePayloadSchema = exports.CustomerSchema = exports.ProductSchema = void 0;
const zod_1 = require("zod");
exports.ProductSchema = zod_1.z.object({
    id: zod_1.z.string().optional(),
    slug: zod_1.z.string().min(2),
    name: zod_1.z.string().min(2),
    description: zod_1.z.string().min(10),
    category: zod_1.z.enum(['Desktop Software', 'SaaS', 'Utilities', 'Event Software', 'Other']),
    platform: zod_1.z.string().min(1),
    version: zod_1.z.string().min(1),
    price: zod_1.z.number().nonnegative(),
    currency: zod_1.z.string().default('IDR'),
    status: zod_1.z.enum(['draft', 'published', 'archived']).default('published'),
    features: zod_1.z.array(zod_1.z.string()),
    screenshots: zod_1.z.array(zod_1.z.string()).default([]),
    createdAt: zod_1.z.string().optional(),
    updatedAt: zod_1.z.string().optional(),
});
exports.CustomerSchema = zod_1.z.object({
    id: zod_1.z.string().optional(),
    name: zod_1.z.string().min(2),
    email: zod_1.z.string().email(),
    company: zod_1.z.string().nullable().optional(),
    status: zod_1.z.enum(['active', 'inactive']).default('active'),
    createdAt: zod_1.z.string().optional(),
});
exports.LicensePayloadSchema = zod_1.z.object({
    licenseSchemaVersion: zod_1.z.literal(1).default(1),
    licenseId: zod_1.z.string(),
    productId: zod_1.z.string(),
    appId: zod_1.z.string().nullable().optional(),
    customerId: zod_1.z.string().nullable().optional(),
    referenceCode: zod_1.z.string(),
    title: zod_1.z.string().optional(),
    organizer: zod_1.z.string().optional(),
    year: zod_1.z.number().int().positive().optional(),
    environment: zod_1.z.enum(['development', 'production']),
    licenseType: zod_1.z.string(),
    issuedAt: zod_1.z.string(),
    operatingDate: zod_1.z.string(),
    expiresAt: zod_1.z.string().nullable().optional(),
    maxActivations: zod_1.z.number().int().positive(),
    features: zod_1.z.array(zod_1.z.string()),
});
exports.LicenseActivationResponseSchema = zod_1.z.object({
    payload: exports.LicensePayloadSchema,
    signature: zod_1.z.string(),
    keyId: zod_1.z.string().optional(),
});
