import reference from './verified-products.mjs?apparel-price-20270101';
export const collections=['Kintsugi','Crest','Statue'];
export const garments=['tshirt','hoodie','sweatshirt'];
export const FINISHES={
 sublimation:{name:'Seamless Finish',method:'Sublimation',description:'Dye becomes part of the polyester fabric, with no raised transfer film. Smooth printed color; fabric and coverage depend on the garment.'},
 dtg:{name:'Natural Cotton Finish',method:'DTG',description:'Ink printed directly onto cotton. A softer graphic feel; dark garments may use a white ink underbase that can feel more noticeable.'},
 dtf:{name:'Classic Graphic Finish',method:'DTF',description:'A vibrant heat-applied transfer that sits on the fabric. The graphic has a smooth, slightly raised feel.'},
 embroidery:{name:'Signature Stitched Finish',method:'Embroidery',description:'Raised thread texture. The verified supplier tee supports single-color text only, so this finish is unavailable for our existing graphic collections.'}
};
export const CUSTOM_BACKGROUNDS=['Black','White','Blue','Burgundy','Purple','Ivory','Yellow','Pink','Red'];
export function productOptions(sku){
 const match=/^(kintsugi|crest|statue)-(tshirt|hoodie|sweatshirt)$/.exec(sku||'');
 if(!match)throw Error('INVALID_PRODUCT');
 return {sku,collection:collections.find(c=>c.toLowerCase()===match[1]),garment:match[2],products:reference.products.filter(p=>p.garment===match[2]&&['dtg','sublimation'].includes(p.finish)),salesEnabled:false,ownerSalesApproved:reference.ownerSalesApproved===true};
}
export function colorsFor(p){return [...new Set(p.variants.flatMap(v=>v.color==='Custom print background'?CUSTOM_BACKGROUNDS:[v.color]))].filter(c=>CUSTOM_BACKGROUNDS.includes(c));}
export function variantsFor(p,color){return p.variants.filter(v=>v.color===color||(v.color==='Custom print background'&&CUSTOM_BACKGROUNDS.includes(color)));}
export function resolveSelection(input){
 const options=productOptions(input.sku),p=options.products.find(p=>p.finish===input.finish);
 if(!p)throw Error('UNSUPPORTED_FINISH');
 if(!colorsFor(p).includes(input.color))throw Error('UNSUPPORTED_COLOR_SIZE');
 const v=variantsFor(p,input.color).find(v=>v.size===input.size);
 if(!v)throw Error('UNSUPPORTED_COLOR_SIZE');
 if(!Number.isInteger(input.quantity)||input.quantity<Math.max(1,v.minimumQuantity)||input.quantity>99)throw Error('INVALID_QUANTITY');
 const blockers=['PRODUCTION_ARTWORK_AND_PLACEMENT_PENDING','DESIGN_SPECIFICATION_PENDING','DESTINATION_SHIPPING_QUOTE_PENDING','LIVE_PAYMENT_CREDENTIAL_PENDING','SUPPLIER_ORDER_ACCESS_PENDING','TAX_CONFIGURATION_UNCONFIRMED'];
 return {selection:{sku:input.sku,finish:p.finish,color:input.color,size:v.size,quantity:input.quantity},supplier:'PrintKK',productCode:p.productCode,productId:p.productId,variantId:v.variantId,designSpecificationCode:v.designSpecificationCode,artworkPlacement:{collection:options.collection,background:input.color,printArea:p.printArea,printAreaCode:p.productPrintAreas?.[0]?.printAreas?.[0]?.printAreaCode||null,imageId:null,approved:false},fabric:p.fabric,fabricWeightGsm:p.fabricWeightGsm,production90Days:p.production90Days,productionGuaranteeDays:p.productionGuaranteeDays,shippingNote:p.shippingNote,unitPriceCents:v.proposedRetailCents,subtotalCents:v.proposedRetailCents*input.quantity,productionCostCents:v.productionCostCents,priceStatus:'proposal',currency:'usd',purchasable:false,productionSubmitted:false,blockers};
}
export function quoteCart(items){
 if(!Array.isArray(items)||items.length<1||items.length>30)throw Error('INVALID_CART');
 const lines=items.map(resolveSelection);
 return {lines,subtotalCents:lines.reduce((n,l)=>n+l.subtotalCents,0),currency:'usd',shippingCents:null,taxCents:null,purchasable:false,productionSubmitted:false};
}
// Pure payload builder: cannot submit an order, and refuses incomplete production mappings.
export function fulfillmentDryRun(items){
 const quote=quoteCart(items);
 return {validSelection:true,readyForProduction:false,productionSubmitted:false,quote,orderPayload:null,requiredOrderField:'orderProducts[].designSpecificationCode',blockers:[...new Set(quote.lines.flatMap(l=>l.blockers))]};
}
