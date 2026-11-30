"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.updateSiteSchema = void 0;
const zod_1 = require("zod");
const whyFeatureSchema = zod_1.z.object({
    id: zod_1.z
        .string()
        .min(1, "Feature ID is required")
        .max(40, "Feature ID cannot exceed 40 characters"),
    title: zod_1.z
        .string()
        .trim()
        .min(1, "Feature title is required")
        .max(60, "Feature title cannot exceed 60 characters"),
    body: zod_1.z
        .string()
        .trim()
        .min(1, "Feature description is required")
        .max(240, "Feature description cannot exceed 240 characters"),
});
const webUrl = zod_1.z.string().trim().url().max(2048).refine(value => /^https?:\/\//i.test(value), 'Use an HTTP or HTTPS address');
const color = zod_1.z.string().regex(/^#[0-9a-f]{6}$/i, 'Use a six-digit hex colour');
exports.updateSiteSchema = zod_1.z.object({
    heroImageUrl: webUrl.nullable().optional(),
    admissionsText: zod_1.z.string().trim().max(5000).nullable().optional(),
    appearance: zod_1.z.object({ theme: zod_1.z.string().regex(/^[a-z][a-z0-9-]{0,39}$/, 'Use a short theme identifier').optional(), heading: color.optional(), background: color.optional(), surface: color.optional(), text: color.optional(), muted: color.optional(), border: color.optional(), header: color.optional(), footer: color.optional() }).strict().nullable().optional(),
    gallery: zod_1.z.array(zod_1.z.object({ url: webUrl, caption: zod_1.z.string().trim().max(160) }).strict()).max(12).nullable().optional(),
    showAdmissions: zod_1.z.boolean().optional(), showWhy: zod_1.z.boolean().optional(), showGallery: zod_1.z.boolean().optional(),
    heroTitle: zod_1.z
        .string()
        .trim()
        .max(200, "Hero title cannot exceed 200 characters")
        .nullable()
        .optional(),
    heroSubtitle: zod_1.z
        .string()
        .trim()
        .max(400, "Hero subtitle cannot exceed 400 characters")
        .nullable()
        .optional(),
    aboutText: zod_1.z
        .string()
        .trim()
        .max(10000, "About text cannot exceed 10,000 characters")
        .nullable()
        .optional(),
    footerText: zod_1.z
        .string()
        .trim()
        .max(500, "Footer text cannot exceed 500 characters")
        .nullable()
        .optional(),
    whatsapp: zod_1.z
        .string()
        .trim()
        .max(30, "WhatsApp number cannot exceed 30 characters")
        .nullable()
        .optional(),
    websiteUrl: webUrl.nullable().optional(),
    facebookUrl: webUrl.nullable().optional(),
    instagramUrl: webUrl.nullable().optional(),
    twitterUrl: webUrl.nullable().optional(),
    showResultsCta: zod_1.z.boolean().optional(),
    showAbout: zod_1.z.boolean().optional(),
    showContact: zod_1.z.boolean().optional(),
    whyEyebrow: zod_1.z
        .string()
        .trim()
        .max(80, "Section eyebrow text cannot exceed 80 characters")
        .nullable()
        .optional(),
    whyTitle: zod_1.z
        .string()
        .trim()
        .max(120, "Section title cannot exceed 120 characters")
        .nullable()
        .optional(),
    whyFeatures: zod_1.z
        .array(whyFeatureSchema)
        .max(6, "You can add a maximum of 6 feature items")
        .nullable()
        .optional(),
}).strict();
