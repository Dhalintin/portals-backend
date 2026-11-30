import { z } from "zod";

const whyFeatureSchema = z.object({
  id: z
    .string()
    .min(1, "Feature ID is required")
    .max(40, "Feature ID cannot exceed 40 characters"),
  title: z
    .string()
    .trim()
    .min(1, "Feature title is required")
    .max(60, "Feature title cannot exceed 60 characters"),
  body: z
    .string()
    .trim()
    .min(1, "Feature description is required")
    .max(240, "Feature description cannot exceed 240 characters"),
});

const webUrl=z.string().trim().url().max(2048).refine(value=>/^https?:\/\//i.test(value),'Use an HTTP or HTTPS address');
const color=z.string().regex(/^#[0-9a-f]{6}$/i,'Use a six-digit hex colour');
export const updateSiteSchema = z.object({
  heroImageUrl:webUrl.nullable().optional(),
  admissionsText:z.string().trim().max(5000).nullable().optional(),
  appearance:z.object({theme:z.string().regex(/^[a-z][a-z0-9-]{0,39}$/,'Use a short theme identifier').optional(),heading:color.optional(),background:color.optional(),surface:color.optional(),text:color.optional(),muted:color.optional(),border:color.optional(),header:color.optional(),footer:color.optional()}).strict().nullable().optional(),
  gallery:z.array(z.object({url:webUrl,caption:z.string().trim().max(160)}).strict()).max(12).nullable().optional(),
  showAdmissions:z.boolean().optional(),showWhy:z.boolean().optional(),showGallery:z.boolean().optional(),
  heroTitle: z
    .string()
    .trim()
    .max(200, "Hero title cannot exceed 200 characters")
    .nullable()
    .optional(),
  heroSubtitle: z
    .string()
    .trim()
    .max(400, "Hero subtitle cannot exceed 400 characters")
    .nullable()
    .optional(),
  aboutText: z
    .string()
    .trim()
    .max(10000, "About text cannot exceed 10,000 characters")
    .nullable()
    .optional(),
  footerText: z
    .string()
    .trim()
    .max(500, "Footer text cannot exceed 500 characters")
    .nullable()
    .optional(),
  whatsapp: z
    .string()
    .trim()
    .max(30, "WhatsApp number cannot exceed 30 characters")
    .nullable()
    .optional(),

  websiteUrl: webUrl.nullable().optional(),
  facebookUrl: webUrl.nullable().optional(),
  instagramUrl: webUrl.nullable().optional(),
  twitterUrl: webUrl.nullable().optional(),

  showResultsCta: z.boolean().optional(),
  showAbout: z.boolean().optional(),
  showContact: z.boolean().optional(),

  whyEyebrow: z
    .string()
    .trim()
    .max(80, "Section eyebrow text cannot exceed 80 characters")
    .nullable()
    .optional(),
  whyTitle: z
    .string()
    .trim()
    .max(120, "Section title cannot exceed 120 characters")
    .nullable()
    .optional(),
  whyFeatures: z
    .array(whyFeatureSchema)
    .max(6, "You can add a maximum of 6 feature items")
    .nullable()
    .optional(),
}).strict();

export type UpdateSiteInput = z.infer<typeof updateSiteSchema>;
