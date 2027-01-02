import {PERSONALIZED_PRODUCTS} from './merchandise-intents.mjs';
export const MERCH_PRODUCTS=Object.freeze(PERSONALIZED_PRODUCTS.map(p=>p.id));
const positive=v=>typeof v==='string'&&/^[1-9][0-9]{0,6}$/.test(v)?Number(v):0;
export function previewConfig(env,items){
 const cost=positive(env.MERCH_PREVIEW_ATTEMPT_CAP_CENTS),daily=positive(env.MERCH_PREVIEW_DAILY_CAP_CENTS);
 const products=String(env.MERCH_PREVIEW_PRODUCTS||'').split(',');
 return {enabled:env.MERCH_PREVIEW_ENABLED==='true'&&env.PROVIDER_VERIFIED==='true'&&env.MERCH_PREVIEW_COST_VERIFIED==='true'&&!!env.PROVIDER&&!!env.JOBS&&Array.isArray(items)&&items.length>0&&items.every(i=>MERCH_PRODUCTS.includes(i.product)&&products.includes(i.product))&&cost>0&&daily>=cost,cost,daily};
}
export async function previewClaim(env,id){
 return env.DB.prepare('SELECT * FROM studio_merch_preview_claims WHERE artwork_id=?').bind(id).first();
}
export async function previewVersion(env,a){
 if(!a?.result_key)return null;
 const f=await env.FILES.get(a.result_key);if(!f)return null;
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await f.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('');
}
