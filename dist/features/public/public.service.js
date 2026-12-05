"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.publicService = exports.PublicService = void 0;
const prisma_1 = require("../../lib/prisma");
const errors_1 = require("../../lib/errors");
class PublicService {
    /**
     * Public brand + site content by slug.
     * Only returns data for active schools.
     */
    async getBrandBySlug(slug) {
        const school = await prisma_1.prisma.organization.findFirst({
            where: {
                slug,
                isActive: true,
            },
            select: {
                id: true,
                name: true,
                slug: true,
                logoUrl: true,
                primaryColor: true,
                accentColor: true,
                motto: true,
                schoolType: true,
                address: true,
                city: true,
                state: true,
                country: true,
                phone: true,
                email: true,
                site: {
                    select: {
                        heroImageUrl: true, admissionsText: true, appearance: true, gallery: true, showAdmissions: true, showWhy: true, showGallery: true,
                        heroTitle: true,
                        heroSubtitle: true,
                        aboutText: true,
                        footerText: true,
                        whatsapp: true,
                        websiteUrl: true,
                        facebookUrl: true,
                        instagramUrl: true,
                        twitterUrl: true,
                        showResultsCta: true,
                        showAbout: true,
                        showContact: true,
                        whyEyebrow: true,
                        whyTitle: true,
                        whyFeatures: true,
                    },
                },
            },
        });
        if (!school) {
            const existing = await prisma_1.prisma.organization.findUnique({ where: { slug }, select: { id: true } });
            if (existing)
                throw new errors_1.AppError(403, 'SCHOOL_UNAVAILABLE', 'This school website is currently unavailable. Contact the school office.');
            throw new errors_1.AppError(404, "SCHOOL_NOT_FOUND", "School not found");
        }
        return school;
    }
    /**
     * Optional public directory of active schools.
     * Only shows basic public info — never internal data.
     */
    async listPublicSchools(query) {
        const where = {
            isActive: true,
            onBoarded: true, // only show schools that finished basic setup
        };
        if (query.search) {
            where.OR = [
                { name: { contains: query.search, mode: "insensitive" } },
                { slug: { contains: query.search, mode: "insensitive" } },
                { city: { contains: query.search, mode: "insensitive" } },
            ];
        }
        if (query.state) {
            where.state = { equals: query.state, mode: "insensitive" };
        }
        const schools = await prisma_1.prisma.organization.findMany({
            where,
            take: query.limit ?? 20,
            ...(query.cursor ? { skip: 1, cursor: { id: query.cursor } } : {}),
            orderBy: { name: "asc" },
            select: {
                id: true,
                name: true,
                slug: true,
                logoUrl: true,
                primaryColor: true,
                city: true,
                state: true,
                motto: true,
                schoolType: true,
            },
        });
        return schools;
    }
    /**
     * Lightweight health/info for the public site of a school.
     * Useful for the frontend to know whether the mini-site is enabled.
     */
    async getSiteStatus(slug) {
        const school = await prisma_1.prisma.organization.findFirst({
            where: { slug, isActive: true },
            select: {
                name: true,
                slug: true,
                logoUrl: true,
                primaryColor: true,
                accentColor: true,
                site: {
                    select: {
                        showAbout: true,
                        showContact: true,
                        showResultsCta: true,
                    },
                },
            },
        });
        if (!school) {
            const existing = await prisma_1.prisma.organization.findUnique({ where: { slug }, select: { id: true } });
            if (existing)
                throw new errors_1.AppError(403, 'SCHOOL_UNAVAILABLE', 'This school website is currently unavailable. Contact the school office.');
            throw new errors_1.AppError(404, "SCHOOL_NOT_FOUND", "School not found");
        }
        return {
            exists: true,
            name: school.name,
            slug: school.slug,
            logoUrl: school.logoUrl,
            primaryColor: school.primaryColor,
            accentColor: school.accentColor,
            features: school.site ?? {
                showAbout: true,
                showContact: true,
                showResultsCta: true,
            },
        };
    }
}
exports.PublicService = PublicService;
exports.publicService = new PublicService();
