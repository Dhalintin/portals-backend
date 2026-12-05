"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_rate_limit_1 = __importDefault(require("express-rate-limit"));
const site_images_1 = require("./site.images");
const http_1 = require("../../lib/http");
const express_1 = require("express");
const authenticate_1 = require("../../middlewares/authenticate");
const requireSchool_1 = require("../../middlewares/requireSchool");
const requirePermission_1 = require("../../middlewares/requirePermission");
const validate_1 = require("../../middlewares/validate");
const permissions_1 = require("../../auth/permissions");
const site_validation_1 = require("./site.validation");
const site_controller_1 = require("./site.controller");
const c = new site_controller_1.SiteController();
const siteRoutes = (0, express_1.Router)();
siteRoutes.use(authenticate_1.authenticate, requireSchool_1.requireSchool);
siteRoutes.get("/", (0, requirePermission_1.requirePermission)("settings:write"), c.get);
siteRoutes.patch("/", (0, requirePermission_1.requirePermission)(permissions_1.PERMISSIONS["settings:write"]), (0, validate_1.validate)(site_validation_1.updateSiteSchema), c.update);
const imageLimiter = (0, express_rate_limit_1.default)({ windowMs: 60000, max: 30, keyGenerator: req => req.auth.userId, standardHeaders: true, legacyHeaders: false, message: { success: false, error: { code: 'RATE_LIMITED', message: 'Too many image changes. Please wait a moment.' } } });
siteRoutes.post('/images', (0, requirePermission_1.requirePermission)('settings:write'), imageLimiter, (0, validate_1.validate)(site_images_1.uploadSchoolImageSchema), async (req, res, next) => { try {
    (0, http_1.sendSuccess)(res, await (0, site_images_1.uploadSchoolImage)(req.auth.schoolId, req.auth.userId, req.body), 201);
}
catch (error) {
    next(error);
} });
siteRoutes.delete('/images', (0, requirePermission_1.requirePermission)('settings:write'), imageLimiter, (0, validate_1.validate)(site_images_1.removeSchoolImageSchema), async (req, res, next) => { try {
    (0, http_1.sendSuccess)(res, await (0, site_images_1.removeSchoolImage)(req.auth.schoolId, req.auth.userId, req.body));
}
catch (error) {
    next(error);
} });
exports.default = siteRoutes;
