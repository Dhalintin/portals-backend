export const RESERVED_SCHOOL_SLUGS = ['www','app','api','admin','mail','support','help','status','assets','static','cdn','billing','login','register'];
export function validSchoolSlug(slug:string) {return slug.length>=2&&slug.length<=60&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)&&!RESERVED_SCHOOL_SLUGS.includes(slug);}
export function portalRootDomain(){return (process.env.PORTAL_ROOT_DOMAIN||'portalhive.com').toLowerCase().replace(/\.$/,'');}
/** Exact configured origins plus one school label under our HTTPS platform domain. */
export function allowedPortalOrigin(value:string){
 try {const u=new URL(value);if(u.origin!==value||u.username||u.password)return false;
 const explicit=[process.env.WEB_URL,...(process.env.CORS_ORIGINS??'http://localhost:3000').split(',')].filter(Boolean).map(v=>v!.trim());
 if(explicit.includes(value))return true;
 if(process.env.NODE_ENV!=='production'&&u.hostname.endsWith('.localhost')&&validSchoolSlug(u.hostname.slice(0,-10))&&explicit.some(value=>{try{const base=new URL(value);return base.hostname==='localhost'&&base.protocol===u.protocol&&base.port===u.port;}catch{return false;}}))return true;
 if(u.protocol!=='https:'||u.port)return false;
 const root=portalRootDomain();return u.hostname===root||u.hostname==='www.'+root||u.hostname.endsWith('.'+root)&&validSchoolSlug(u.hostname.slice(0,-root.length-1));
 }catch{return false;}
}
