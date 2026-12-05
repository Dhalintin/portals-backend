"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.removeSchoolImageSchema = exports.uploadSchoolImageSchema = void 0;
exports.uploadSchoolImage = uploadSchoolImage;
exports.removeSchoolImage = removeSchoolImage;
const zod_1 = require("zod");
const prisma_1 = require("../../lib/prisma");
const schoolTransaction_1 = require("../../lib/schoolTransaction");
const errors_1 = require("../../lib/errors");
const schoolImages_1 = require("../../lib/schoolImages");
const purpose = zod_1.z.enum(['logo', 'hero', 'gallery']);
exports.uploadSchoolImageSchema = zod_1.z.object({ purpose, image: zod_1.z.string().max(1500000), replaceUrl: zod_1.z.string().url().max(2048).optional(), caption: zod_1.z.string().trim().max(160).optional() }).strict();
exports.removeSchoolImageSchema = zod_1.z.object({ purpose, url: zod_1.z.string().url().max(2048) }).strict();
function gallery(value) { return Array.isArray(value) ? value.filter((p) => !!p && typeof p === 'object' && typeof p.url === 'string').map(p => ({ url: p.url, caption: typeof p.caption === 'string' ? p.caption : '' })) : []; }
async function cleanup(organizationId, url) {
    if (!url)
        return;
    try {
        const referenced = await prisma_1.prisma.organization.findFirst({ where: { OR: [{ logoUrl: url }, { site: { is: { heroImageUrl: url } } }, { site: { is: { gallery: { array_contains: [{ url }] } } } }] }, select: { id: true } });
        if (!referenced)
            await (0, schoolImages_1.deleteSchoolImage)(organizationId, url);
    }
    catch {
        console.warn('[school-images] Unused image cleanup needs retry for school ' + organizationId);
    }
}
async function save(organizationId, actorId, purpose, url, replaceUrl, caption = '') {
    return (0, schoolTransaction_1.schoolTransaction)(organizationId, async (tx) => {
        const school = await tx.organization.findFirst({ where: { id: organizationId, isActive: true }, select: { logoUrl: true } });
        if (!school)
            throw new errors_1.AppError(404, 'SCHOOL_NOT_FOUND', 'School not found');
        const site = await tx.organizationSite.findUnique({ where: { organizationId } }), photos = gallery(site?.gallery);
        let oldUrl;
        if (purpose === 'logo') {
            oldUrl = school.logoUrl;
            if (replaceUrl && oldUrl !== replaceUrl)
                throw new errors_1.AppError(409, 'IMAGE_CHANGED', 'This logo changed. Reload settings before replacing it.');
            await tx.organization.update({ where: { id: organizationId }, data: { logoUrl: url } });
        }
        else if (purpose === 'hero') {
            oldUrl = site?.heroImageUrl;
            if (replaceUrl && oldUrl !== replaceUrl)
                throw new errors_1.AppError(409, 'IMAGE_CHANGED', 'This photo changed. Reload settings before replacing it.');
            await tx.organizationSite.upsert({ where: { organizationId }, create: { organizationId, heroImageUrl: url }, update: { heroImageUrl: url } });
        }
        else {
            const index = replaceUrl ? photos.findIndex(p => p.url === replaceUrl) : -1;
            if (replaceUrl && index < 0)
                throw new errors_1.AppError(409, 'IMAGE_CHANGED', 'This gallery photo changed. Reload settings before replacing it.');
            if (!replaceUrl && photos.length >= 12)
                throw new errors_1.AppError(400, 'GALLERY_FULL', 'You can add up to 12 gallery photos. Remove a photo first.');
            if (index >= 0) {
                oldUrl = photos[index].url;
                if (url)
                    photos[index] = { url, caption };
                else
                    photos.splice(index, 1);
            }
            else if (url)
                photos.push({ url, caption });
            await tx.organizationSite.upsert({ where: { organizationId }, create: { organizationId, gallery: photos }, update: { gallery: photos } });
        }
        await tx.auditLog.create({ data: { organizationId, actorId, action: 'SETTINGS_CHANGED', entity: 'OrganizationSite', metadata: { operation: url ? 'SCHOOL_IMAGE_UPLOADED' : 'SCHOOL_IMAGE_REMOVED', purpose } } });
        return { purpose, url, gallery: photos, oldUrl };
    });
}
async function uploadSchoolImage(organizationId, actorId, raw) {
    const input = exports.uploadSchoolImageSchema.parse(raw), bytes = await (0, schoolImages_1.prepareSchoolImage)(input.image, input.purpose);
    const url = await (0, schoolImages_1.storeSchoolImage)(organizationId, input.purpose, bytes);
    try {
        const { oldUrl, ...result } = await save(organizationId, actorId, input.purpose, url, input.replaceUrl, input.caption);
        await cleanup(organizationId, oldUrl);
        return result;
    }
    catch (error) {
        await cleanup(organizationId, url);
        throw error;
    }
}
async function removeSchoolImage(organizationId, actorId, raw) {
    const input = exports.removeSchoolImageSchema.parse(raw), { oldUrl, ...result } = await save(organizationId, actorId, input.purpose, null, input.url);
    await cleanup(organizationId, oldUrl);
    return result;
}
