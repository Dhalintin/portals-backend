import { Router } from "express";
import { publicController } from "./public.controller";
import {readMongoSchoolImage} from '../../lib/mongoSchoolImages';
import {createHash} from 'node:crypto';
// No authenticate middleware on purpose

const publicRoutes = Router();
// Website pictures are public assets. Reads keep working after switching upload providers.
publicRoutes.get('/school-images/:organizationId/:file',async(req,res,next)=>{
 try{
  const file=req.params.file;
  const bytes=file.endsWith('.webp')?await readMongoSchoolImage(req.params.organizationId,file.slice(0,-5)):null;
  if(!bytes){res.status(404).set('Cache-Control','no-store').end();return;}
  res.set({'Content-Type':'image/webp','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'cross-origin','Cache-Control':'public, max-age=31536000, immutable',ETag:'"'+createHash('sha256').update(bytes).digest('hex')+'"'});
  res.send(bytes);
 }catch(error){next(error);}
});

// Public brand + full site content
publicRoutes.get("/schools/:slug", publicController.getBrand);

// Lightweight status (colors, feature flags)
publicRoutes.get("/schools/:slug/status", publicController.getSiteStatus);

// Optional public directory
publicRoutes.get("/directory", publicController.listSchools);

export default publicRoutes;
