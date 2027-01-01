import {printkkClient} from './printkk-client.mjs';
import {PRODUCT_CODES,inspectDesignPage} from './printkk-catalog.mjs';

const simple=x=>typeof x==='string'?x.slice(0,120):typeof x==='number'&&Number.isFinite(x)?x:null;
// Read-only test; never shares photos or artwork, creates a design/order, or pays a wallet.
export async function supplierReadiness(env,{factory=printkkClient,inspect=inspectDesignPage}={}){
 if(!env.PRINTKK_API_KEY||!env.PRINTKK_SECRET_KEY)throw Error('PRINTKK_CREDENTIALS_MISSING');
 const client=factory({PRINTKK_API_KEY:env.PRINTKK_API_KEY,PRINTKK_SECRET_KEY:env.PRINTKK_SECRET_KEY});
 const products=[];
 for(const code of PRODUCT_CODES){
   const row={productCode:code,productRead:false,designInventoryRead:false};
   try{
     const info=await client.getProduct(code);
     row.productRead=!!info&&typeof info==='object';
     row.name=simple(info?.productName??info?.name);
     row.printAreas=(Array.isArray(info?.productPrintAreas)?info.productPrintAreas:[]).slice(0,20).map(t=>({isWhole:t.isWhole===0||t.isWhole===1?t.isWhole:null,areas:(Array.isArray(t.printAreas)?t.printAreas:[]).slice(0,30).map(a=>({code:simple(a.printAreaCode),name:simple(a.printAreaName)}))}));
     const spec=info?.productSpecifications??info?.specifications??info?.variants;
     row.catalogVariantCount=Array.isArray(spec)?spec.length:null;
   }catch(err){row.productError=/^PRINTKK_[A-Z0-9_]+$/.test(err?.message||'')?err.message:'PRINTKK_UNAVAILABLE';}
   try{
     const inventory=await inspect(client,code,1);row.designInventoryRead=true;row.totalDesigns=inventory.totalDesigns;row.firstPageSpecificationCount=inventory.designs.reduce((n,d)=>n+d.specifications.length,0);row.more=inventory.more;
   }catch(err){row.designError=/^PRINTKK_[A-Z0-9_]+$/.test(err?.message||'')?err.message:'PRINTKK_UNAVAILABLE';}
   products.push(row);
   if(products.length===1&&!row.productRead&&!row.designInventoryRead)break; // stop at authentication/transport block
 }
 return {provider:'PrintKK',readOnly:true,products,allCatalogReads:products.length===PRODUCT_CODES.length&&products.every(p=>p.productRead&&p.designInventoryRead),verifiedProductionMappings:0,orderSubmitted:false,walletCharged:false,salesEnabled:false};
}
