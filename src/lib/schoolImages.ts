import sharp from 'sharp';
import {randomUUID} from 'node:crypto';
import {AppError} from './errors';
import {storeMongoSchoolImage,ownedMongoSchoolImageId,deleteMongoSchoolImage} from './mongoSchoolImages';

export type SchoolImagePurpose='logo'|'hero'|'gallery';
let processingImages=0;
export const schoolImageStorage={request:(url:string,options:RequestInit)=>fetch(url,options)};
function storageConfig(){
 const key=process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY,url=process.env.SUPABASE_URL,bucket=process.env.SUPABASE_SCHOOL_IMAGES_BUCKET||'school-images';
 if(!url||!key)throw new AppError(503,'IMAGE_STORAGE_UNAVAILABLE','Image uploads are not configured yet. Ask the platform administrator to configure Supabase Storage.');
 let parsed:URL;try{parsed=new URL(url);}catch{throw new AppError(503,'IMAGE_STORAGE_UNAVAILABLE','SUPABASE_URL must be your HTTPS Supabase project URL.');}
 if(parsed.protocol!=='https:'||parsed.username||parsed.password||parsed.pathname!=='/'||parsed.search||parsed.hash||!/[a-z0-9]/i.test(parsed.hostname)||!/^[-a-z0-9]{3,60}$/.test(bucket))throw new AppError(503,'IMAGE_STORAGE_UNAVAILABLE','Image storage configuration is invalid.');
 return {origin:parsed.origin,key,bucket};
}
async function storageRequest(path:string,options:RequestInit={}){
 const config=storageConfig(),headers=new Headers(options.headers);headers.set('apikey',config.key);
 if(!config.key.startsWith('sb_secret_'))headers.set('Authorization','Bearer '+config.key);
 try{return await schoolImageStorage.request(config.origin+'/storage/v1/'+path,{...options,headers,redirect:'error',signal:AbortSignal.timeout(15000)});}catch{throw new AppError(502,'IMAGE_STORAGE_UNAVAILABLE','Image storage could not be reached. Check your connection and try again.');}
}
async function ensureBucket(){
 const {bucket}=storageConfig();let info=await storageRequest('bucket/'+bucket);
 let missing=info.status===404;
 if(info.status===400){const error=await info.clone().json().catch(()=>({})) as {code?:string;statusCode?:string};missing=error.code==='NoSuchBucket'||String(error.statusCode)==='404';}
 if(missing){
  const created=await storageRequest('bucket',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:bucket,name:bucket,public:true,file_size_limit:1048576,allowed_mime_types:['image/webp']})});
  if(!created.ok&&created.status!==409&&created.status!==400)throw new AppError(502,'IMAGE_STORAGE_UNAVAILABLE','Could not prepare image storage. Check the backend Supabase key and bucket permissions.');
  info=await storageRequest('bucket/'+bucket);
 }
 if(!info.ok)throw new AppError(502,'IMAGE_STORAGE_UNAVAILABLE','Image storage is not accessible. Check the backend Supabase key.');
 const data=await info.json() as {public?:boolean};
 if(data.public!==true)throw new AppError(503,'IMAGE_STORAGE_UNAVAILABLE','The school image bucket must be public so website visitors can see the pictures.');
}
export async function prepareSchoolImage(dataUrl:string,purpose:SchoolImagePurpose){
 const match=/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl);
 if(!match)throw new AppError(400,'INVALID_IMAGE','Choose a JPEG, PNG or WebP image.');
 const bytes=Buffer.from(match[2],'base64');
 if(!bytes.length||bytes.length>1048576||bytes.toString('base64')!==match[2])throw new AppError(400,'INVALID_IMAGE','This image is too large or invalid. Choose a smaller picture.');
 if(processingImages>=2)throw new AppError(429,'IMAGE_PROCESSING_BUSY','Image uploads are busy. Wait a moment and try again.');
 processingImages++;
 try{
  const image=sharp(bytes,{limitInputPixels:4000000,failOn:'warning'}),meta=await image.metadata();
  if(!meta.width||!meta.height||!['jpeg','png','webp'].includes(meta.format)|| (meta.pages??1)>1||meta.format!==(match[1]==='jpeg'?'jpeg':match[1]))throw Error('Unsupported image');
  const size=purpose==='logo'?640:1920;
  const output=await image.rotate().resize(size,size,{fit:'inside',withoutEnlargement:true}).webp({quality:84,effort:4}).toBuffer();
  if(output.length>1048576)throw Error('Image too large');
  return output;
 }catch{throw new AppError(400,'INVALID_IMAGE','This picture could not be processed. Choose a valid, smaller JPEG, PNG or WebP image.');}finally{processingImages--;}
}
export async function storeSchoolImage(organizationId:string,purpose:SchoolImagePurpose,bytes:Buffer){
 const provider=process.env.IMAGE_STORAGE_PROVIDER||'supabase';
 if(provider==='mongodb')return storeMongoSchoolImage(organizationId,purpose,bytes);
 if(provider!=='supabase')throw new AppError(503,'IMAGE_STORAGE_UNAVAILABLE','IMAGE_STORAGE_PROVIDER must be supabase or mongodb.');
 const {origin,bucket}=storageConfig();await ensureBucket();
 const path=organizationId+'/'+purpose+'/'+randomUUID()+'.webp';
 const response=await storageRequest('object/'+bucket+'/'+path,{method:'POST',headers:{'Content-Type':'image/webp','Cache-Control':'max-age=31536000','x-upsert':'false'},body:new Uint8Array(bytes)});
 if(!response.ok)throw new AppError(502,'IMAGE_UPLOAD_FAILED','The image could not be uploaded. Please try again.');
 return origin+'/storage/v1/object/public/'+bucket+'/'+path;
}
export function ownedSchoolImagePath(organizationId:string,url:string){
 try{const {origin,bucket}=storageConfig();const parsed=new URL(url),prefix='/storage/v1/object/public/'+bucket+'/'+organizationId+'/';if(parsed.origin!==origin||!parsed.pathname.startsWith(prefix)||parsed.search||parsed.hash)return null;
  const path=parsed.pathname.slice(('/storage/v1/object/public/'+bucket+'/').length);return /^[a-f0-9-]+\/(logo|hero|gallery)\/[a-f0-9-]+\.webp$/.test(path)?path:null;
 }catch{return null;}
}
export async function deleteSchoolImage(organizationId:string,url:string){
 const mongoId=ownedMongoSchoolImageId(organizationId,url);
 if(mongoId){await deleteMongoSchoolImage(organizationId,mongoId);return;}
 const path=ownedSchoolImagePath(organizationId,url);if(!path)return;
 const {bucket}=storageConfig();const response=await storageRequest('object/'+bucket,{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({prefixes:[path]})});
 if(!response.ok&&response.status!==404)throw new AppError(502,'IMAGE_DELETE_FAILED','The unused image could not be removed from storage.');
}
