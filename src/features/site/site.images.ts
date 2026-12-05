import {z} from 'zod';
import {prisma} from '../../lib/prisma';
import {schoolTransaction} from '../../lib/schoolTransaction';
import {AppError} from '../../lib/errors';
import {prepareSchoolImage,storeSchoolImage,deleteSchoolImage,type SchoolImagePurpose} from '../../lib/schoolImages';

const purpose=z.enum(['logo','hero','gallery']);
export const uploadSchoolImageSchema=z.object({purpose,image:z.string().max(1500000),replaceUrl:z.string().url().max(2048).optional(),caption:z.string().trim().max(160).optional()}).strict();
export const removeSchoolImageSchema=z.object({purpose,url:z.string().url().max(2048)}).strict();
type GalleryPhoto={url:string;caption:string};
function gallery(value:unknown):GalleryPhoto[]{return Array.isArray(value)?value.filter((p):p is GalleryPhoto=>!!p&&typeof p==='object'&&typeof p.url==='string').map(p=>({url:p.url,caption:typeof p.caption==='string'?p.caption:''})):[];}
async function cleanup(organizationId:string,url?:string|null){
 if(!url)return;
 try{
  const referenced=await prisma.organization.findFirst({where:{OR:[{logoUrl:url},{site:{is:{heroImageUrl:url}}},{site:{is:{gallery:{array_contains:[{url}]}}}}]},select:{id:true}});
  if(!referenced)await deleteSchoolImage(organizationId,url);
 }catch{console.warn('[school-images] Unused image cleanup needs retry for school '+organizationId);}
}
async function save(organizationId:string,actorId:string,purpose:SchoolImagePurpose,url:string|null,replaceUrl?:string,caption=''){
 return schoolTransaction(organizationId,async tx=>{
  const school=await tx.organization.findFirst({where:{id:organizationId,isActive:true},select:{logoUrl:true}});
  if(!school)throw new AppError(404,'SCHOOL_NOT_FOUND','School not found');
  const site=await tx.organizationSite.findUnique({where:{organizationId}}),photos=gallery(site?.gallery);
  let oldUrl:string|null|undefined;
  if(purpose==='logo'){
   oldUrl=school.logoUrl;if(replaceUrl&&oldUrl!==replaceUrl)throw new AppError(409,'IMAGE_CHANGED','This logo changed. Reload settings before replacing it.');
   await tx.organization.update({where:{id:organizationId},data:{logoUrl:url}});
  }else if(purpose==='hero'){
   oldUrl=site?.heroImageUrl;if(replaceUrl&&oldUrl!==replaceUrl)throw new AppError(409,'IMAGE_CHANGED','This photo changed. Reload settings before replacing it.');
   await tx.organizationSite.upsert({where:{organizationId},create:{organizationId,heroImageUrl:url},update:{heroImageUrl:url}});
  }else{
   const index=replaceUrl?photos.findIndex(p=>p.url===replaceUrl):-1;
   if(replaceUrl&&index<0)throw new AppError(409,'IMAGE_CHANGED','This gallery photo changed. Reload settings before replacing it.');
   if(!replaceUrl&&photos.length>=12)throw new AppError(400,'GALLERY_FULL','You can add up to 12 gallery photos. Remove a photo first.');
   if(index>=0){oldUrl=photos[index].url;if(url)photos[index]={url,caption};else photos.splice(index,1);}else if(url)photos.push({url,caption});
   await tx.organizationSite.upsert({where:{organizationId},create:{organizationId,gallery:photos},update:{gallery:photos}});
  }
  await tx.auditLog.create({data:{organizationId,actorId,action:'SETTINGS_CHANGED',entity:'OrganizationSite',metadata:{operation:url?'SCHOOL_IMAGE_UPLOADED':'SCHOOL_IMAGE_REMOVED',purpose}}});
  return {purpose,url,gallery:photos,oldUrl};
 });
}
export async function uploadSchoolImage(organizationId:string,actorId:string,raw:unknown){
 const input=uploadSchoolImageSchema.parse(raw),bytes=await prepareSchoolImage(input.image,input.purpose);
 const url=await storeSchoolImage(organizationId,input.purpose,bytes);
 try{
  const {oldUrl,...result}=await save(organizationId,actorId,input.purpose,url,input.replaceUrl,input.caption);
  await cleanup(organizationId,oldUrl);return result;
 }catch(error){await cleanup(organizationId,url);throw error;}
}
export async function removeSchoolImage(organizationId:string,actorId:string,raw:unknown){
 const input=removeSchoolImageSchema.parse(raw),{oldUrl,...result}=await save(organizationId,actorId,input.purpose,null,input.url);
 await cleanup(organizationId,oldUrl);return result;
}
