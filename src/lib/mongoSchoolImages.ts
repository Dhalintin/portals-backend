import {Binary, MongoClient} from 'mongodb';
import {randomUUID} from 'node:crypto';
import {AppError} from './errors';
import type {SchoolImagePurpose} from './schoolImages';

type ImageDocument={_id:string;organizationId:string;purpose:SchoolImagePurpose;bytes:Binary;createdAt:Date};
let client:MongoClient|undefined;
export async function closeMongoImageStorage(){const previous=client;client=undefined;await previous?.close();}
function unavailable(){return new AppError(503,'IMAGE_STORAGE_UNAVAILABLE','MongoDB image storage is unavailable. Check the backend image storage settings.');}
function publicOrigin(){
 try{const url=new URL(process.env.IMAGE_PUBLIC_BASE_URL||'');if(url.username||url.password||url.pathname!=='/'||url.search||url.hash||!(url.protocol==='https:'||(url.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(url.hostname))))throw Error();return url.origin;}catch{throw unavailable();}
}
export const mongoImageStorage={
 async collection(){
  const uri=process.env.IMAGE_MONGODB_URI;
  if(!uri||!/^mongodb(?:\+srv)?:\/\//.test(uri))throw unavailable();
  client??=new MongoClient(uri,{maxPoolSize:5,serverSelectionTimeoutMS:5000,connectTimeoutMS:5000,socketTimeoutMS:15000});
  return client.db(process.env.IMAGE_MONGODB_DATABASE||'portahive_images').collection<ImageDocument>('school_images');
 }
};
const idPattern=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
export function validImageIds(organizationId:string,id:string){return idPattern.test(organizationId)&&idPattern.test(id);}
export async function storeMongoSchoolImage(organizationId:string,purpose:SchoolImagePurpose,bytes:Buffer){
 const origin=publicOrigin(),id=randomUUID();
 if(!validImageIds(organizationId,id)||!bytes.length||bytes.length>1048576)throw new AppError(400,'INVALID_IMAGE','Invalid school image.');
 try{await (await mongoImageStorage.collection()).insertOne({_id:id,organizationId,purpose,bytes:new Binary(bytes),createdAt:new Date()});}
 catch{throw unavailable();}
 return `${origin}/api/v1/public/school-images/${organizationId}/${id}.webp`;
}
export function ownedMongoSchoolImageId(organizationId:string,url:string){
 try{const parsed=new URL(url),match=/^\/api\/v1\/public\/school-images\/([^/]+)\/([^/]+)\.webp$/.exec(parsed.pathname);return parsed.origin===publicOrigin()&&!parsed.search&&!parsed.hash&&match&&match[1]===organizationId&&validImageIds(organizationId,match[2])?match[2]:null;}catch{return null;}
}
export async function readMongoSchoolImage(organizationId:string,id:string){
 if(!validImageIds(organizationId,id))return null;
 try{const image=await (await mongoImageStorage.collection()).findOne({_id:id,organizationId});return image?Buffer.from(image.bytes.value()):null;}catch{throw unavailable();}
}
export async function deleteMongoSchoolImage(organizationId:string,id:string){
 try{await (await mongoImageStorage.collection()).deleteOne({_id:id,organizationId});}catch{throw unavailable();}
}
