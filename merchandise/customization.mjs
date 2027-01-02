import {PRODUCTS,CUSTOM_BACKGROUNDS,GARMENT_SWATCHES} from './selected-supplier-catalog.mjs?colors-20270102';
export {CUSTOM_BACKGROUNDS};
export const collections=['Kintsugi','Crest','Statue'];
export const garments=['tshirt','hoodie','sweatshirt'];
export const FINISHES={
 sublimation:{name:'Seamless Finish',method:'Dye sublimation',description:'Dye becomes part of polyester fabric, not a transfer film. These all-over concepts require supplier process and artwork verification before purchasing.'},
 dtg:{name:'Natural Cotton Finish',method:'DTG',description:'Ink printed directly on cotton. No film, vinyl or peelable transfer. Final artwork, supplier printing method and delivery must be confirmed before ordering.'},
 embroidery:{name:'Signature Stitched Finish',method:'Embroidery',description:'Thread stitched directly into fabric. Available only after specific garment and stitch proof verification.'}
};
export function productOptions(sku){
 const inkGarment=sku==='ink-sleeve-hoodie'?'hoodie':sku==='ink-sleeve-crewneck'?'sweatshirt':null;
 if(inkGarment){const products=PRODUCTS.filter(p=>p.garment===inkGarment&&p.finish==='sublimation').map(p=>({...p,methodVerified:false,methodNote:'All-Over Ink requires full-coverage dye sublimation, including both sleeves. Exact print method, sleeve lettering placement and final proof must be confirmed before ordering.'}));return {sku,collection:'All-Over Ink',garment:inkGarment,products,salesEnabled:false,ownerSalesApproved:true};}
 const match=/^(kintsugi|crest|statue)-(tshirt|hoodie|sweatshirt)$/.exec(sku||'');
 if(!match)throw Error('INVALID_PRODUCT');
 return {sku,collection:collections.find(c=>c.toLowerCase()===match[1]),garment:match[2],products:PRODUCTS.filter(p=>p.garment===match[2]),salesEnabled:false,ownerSalesApproved:true};
}
export function colorsFor(p){return [...new Set(p.variants.flatMap(v=>v.color==='Custom print background'?CUSTOM_BACKGROUNDS:[v.color]))];}
export function variantsFor(p,color){return p.variants.filter(v=>v.color===color||(v.color==='Custom print background'&&CUSTOM_BACKGROUNDS.includes(color)));}
export function previewColorFor(p,color){if(!colorsFor(p).includes(color))throw Error('UNSUPPORTED_COLOR'); if(p.colorKind==='printed-background')return color.toLowerCase().replace(/\s/g,'');const key=variantsFor(p,color)[0]?.previewKey;if(key!=='black'&&!GARMENT_SWATCHES[key])throw Error('MISSING_SWATCH');return key;}
export function resolveSelection(input){
 const options=productOptions(input.sku),p=options.products.find(p=>p.finish===input.finish);
 if(!p)throw Error('UNSUPPORTED_FINISH');
 if(!colorsFor(p).includes(input.color))throw Error('UNSUPPORTED_COLOR_SIZE');
 const v=variantsFor(p,input.color).find(v=>v.size===input.size);
 if(!v)throw Error('UNSUPPORTED_COLOR_SIZE');
 if(!Number.isInteger(input.quantity)||input.quantity<Math.max(1,v.minimumQuantity)||input.quantity>99)throw Error('INVALID_QUANTITY');
 const blockers=['SUPPLIER_VARIANT_AND_ORDER_ACCESS_PENDING','PRODUCTION_ARTWORK_AND_PLACEMENT_PENDING','DESIGN_SPECIFICATION_PENDING','DESTINATION_SHIPPING_QUOTE_PENDING','LIVE_PAYMENT_AND_FULFILLMENT_VERIFICATION_PENDING','TAX_CONFIGURATION_UNCONFIRMED'];
 if(!p.methodVerified)blockers.push('PRINT_METHOD_CONFIRMATION_PENDING');
 return {selection:{sku:input.sku,finish:p.finish,color:input.color,size:v.size,quantity:input.quantity},supplier:p.supplier,productCode:p.productCode,productId:p.productId,variantId:null,designSpecificationCode:null,supplierColor:v.supplierColor,supplierSize:v.supplierSize,methodVerified:p.methodVerified,artworkPlacement:{collection:options.collection,background:input.color,printArea:options.collection==='All-Over Ink'?'Full coverage, including both sleeves; KINTSUGI and AURELIUS lettering':p.colorKind==='printed-background'?'All-over concept':'Front bounded print concept',printAreaCode:null,imageId:null,approved:false},fabric:p.fabric,fabricWeightGsm:p.fabricWeightGsm,productionNote:p.productionNote,shippingNote:p.shippingNote,unitPriceCents:v.proposedRetailCents,subtotalCents:v.proposedRetailCents*input.quantity,productionCostCents:null,priceStatus:'proposal',currency:'usd',purchasable:false,productionSubmitted:false,blockers};
}
export function quoteCart(items){
 if(!Array.isArray(items)||items.length<1||items.length>30)throw Error('INVALID_CART');
 const lines=items.map(resolveSelection);
 return {lines,subtotalCents:lines.reduce((n,l)=>n+l.subtotalCents,0),currency:'usd',shippingCents:null,taxCents:null,purchasable:false,productionSubmitted:false};
}
export function fulfillmentDryRun(items){
 const quote=quoteCart(items);
 return {validSelection:true,readyForProduction:false,productionSubmitted:false,quote,orderPayload:null,requiredOrderField:'supplier-verified product variant and production artwork',blockers:[...new Set(quote.lines.flatMap(l=>l.blockers))]};
}
