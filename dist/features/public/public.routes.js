"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const public_controller_1 = require("./public.controller");
const mongoSchoolImages_1 = require("../../lib/mongoSchoolImages");
const node_crypto_1 = require("node:crypto");
// No authenticate middleware on purpose
const publicRoutes = (0, express_1.Router)();
// Website pictures are public assets. Reads keep working after switching upload providers.
publicRoutes.get('/school-images/:organizationId/:file', async (req, res, next) => {
    try {
        const file = req.params.file;
        const bytes = file.endsWith('.webp') ? await (0, mongoSchoolImages_1.readMongoSchoolImage)(req.params.organizationId, file.slice(0, -5)) : null;
        if (!bytes) {
            res.status(404).set('Cache-Control', 'no-store').end();
            return;
        }
        res.set({ 'Content-Type': 'image/webp', 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'cross-origin', 'Cache-Control': 'public, max-age=31536000, immutable', ETag: '"' + (0, node_crypto_1.createHash)('sha256').update(bytes).digest('hex') + '"' });
        res.send(bytes);
    }
    catch (error) {
        next(error);
    }
});
// Public brand + full site content
publicRoutes.get("/schools/:slug", public_controller_1.publicController.getBrand);
// Lightweight status (colors, feature flags)
publicRoutes.get("/schools/:slug/status", public_controller_1.publicController.getSiteStatus);
// Optional public directory
publicRoutes.get("/directory", public_controller_1.publicController.listSchools);
exports.default = publicRoutes;
