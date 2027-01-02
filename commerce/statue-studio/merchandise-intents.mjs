// Private merchandise selection; not an order, quote, or supplier fulfillment request.
export const PERSONALIZED_PRODUCTS=Object.freeze([
  {id:'tshirt',name:'T-shirt',base:'previews/kintsugi-tshirt-1254.webp',placement:[26,15,48,55]},
  {id:'hoodie',name:'Hoodie',base:'previews/kintsugi-hoodie-1254.webp',placement:[30,22,40,47]},
  {id:'sweatshirt',name:'Crewneck sweatshirt',base:'product-colors/crest-sweatshirt-base.webp',placement:[27,15,46,58]},
  {id:'mug',name:'Coffee mug',base:'previews/kintsugi-mug-1254.webp',placement:[20,20,48,56]},
  {id:'notebook',name:'Spiral notebook',base:'previews/kintsugi-notebook-1254.webp',placement:[25,14,52,66]},
  {id:'desk-mat',name:'Desk mat',base:'previews/kintsugi-desk-mat-1254.webp',placement:[29,29,43,38]}
]);
const productIds=new Set(PERSONALIZED_PRODUCTS.map(x=>x.id));
export function normalizeMerchandise(items){
 if(!Array.isArray(items)||items.length>PERSONALIZED_PRODUCTS.length)throw Error('Choose up to six listed product types.');
 const seen=new Set();
 return items.map(row=>{
  if(!row||typeof row!=='object'||!productIds.has(row.product)||seen.has(row.product)||!Number.isSafeInteger(row.quantity)||row.quantity<1||row.quantity>10)throw Error('Choose a valid product and quantity from 1 to 10.');
  seen.add(row.product);return{product:row.product,quantity:row.quantity};
 });
}
export function approvedArtworkForMerchandise(a,hasPaid){
 return !!(a?.approved_at&&a?.inspection_pass&&a?.result_key&&!a?.revoked&&hasPaid);
}
