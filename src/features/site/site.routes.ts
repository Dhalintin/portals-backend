import rateLimit from 'express-rate-limit';
import {uploadSchoolImage,removeSchoolImage,uploadSchoolImageSchema,removeSchoolImageSchema} from './site.images';
import {sendSuccess} from '../../lib/http';
import { Router } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { requireSchool } from "../../middlewares/requireSchool";
import { requirePermission } from "../../middlewares/requirePermission";
import { validate } from "../../middlewares/validate";
import { PERMISSIONS } from "../../auth/permissions";
import { updateSiteSchema } from "./site.validation";
import { SiteController } from "./site.controller";

const c = new SiteController();
const siteRoutes = Router();

siteRoutes.use(authenticate, requireSchool);

siteRoutes.get("/", requirePermission("settings:write"), c.get);
siteRoutes.patch(
  "/",
  requirePermission(PERMISSIONS["settings:write"]),
  validate(updateSiteSchema),
  c.update
);

const imageLimiter=rateLimit({windowMs:60000,max:30,keyGenerator:req=>req.auth!.userId,standardHeaders:true,legacyHeaders:false,message:{success:false,error:{code:'RATE_LIMITED',message:'Too many image changes. Please wait a moment.'}}});
siteRoutes.post('/images',requirePermission('settings:write'),imageLimiter,validate(uploadSchoolImageSchema),async(req,res,next)=>{try{sendSuccess(res,await uploadSchoolImage(req.auth!.schoolId!,req.auth!.userId,req.body),201);}catch(error){next(error);}});
siteRoutes.delete('/images',requirePermission('settings:write'),imageLimiter,validate(removeSchoolImageSchema),async(req,res,next)=>{try{sendSuccess(res,await removeSchoolImage(req.auth!.schoolId!,req.auth!.userId,req.body));}catch(error){next(error);}});

export default siteRoutes;
