// Private server-side production registry. A product ID, a supplier design ID,
// a preview or a source image does not identify an orderable variant by itself.
// All mappings must be backed by the exact live supplier product, design,
// artwork approval, variant specification and owner-approved retail price.
const products={
  tshirt:{dtf:'CJVMJK',dtg:'WJMK4',sublimation:'N9Y1T'},
  hoodie:{dtf:'NHQCGP',sublimation:'40N8V1'},
  sweatshirt:{sublimation:'P33G7K'},
  notebook:{standard:'MGXHAJ'},
  'desk-mat':{standard:'WJM80'},
  mug:{standard:'WJMAB'}
};
const collections=['kintsugi','crest','statue'];
export const expectedSkus=Object.freeze(collections.flatMap(c=>Object.keys(products).map(p=>c+'-'+p)));
const selectionKey=({sku,finish,color,size})=>JSON.stringify([sku,finish,color,size]);
const exactString=x=>typeof x==='string'&&x.length>0&&x.length<=128;
const cents=x=>Number.isSafeInteger(x)&&x>=0&&x<=1000000;
const sha=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
function productFor(sku,finish){
  if(!expectedSkus.includes(sku))throw Error('INVALID_PRODUCT');
  const type=sku.slice(sku.indexOf('-')+1);
  if(!Object.hasOwn(products[type],finish))throw Error('INVALID_FINISH');
  return products[type][finish];
}
export function makeRegistry(approvedRows) {
  if(!Array.isArray(approvedRows))throw Error('INVALID_PRODUCTION_REGISTRY');
  const index=new Map(), codeIndex=new Map();
  for(const row of approvedRows){
    if(!row||!exactString(row.color)||!exactString(row.size)||!cents(row.retailCents)||row.retailCents<1||
      !cents(row.productionCostCents)||row.retailCents<=row.productionCostCents||
      row.productCode!==productFor(row.sku,row.finish)||!id(row.designCode)||!id(row.designSpecificationCode)||
      !exactString(row.designSpecificationName)||!id(row.variantId)||!sha(row.artworkSha256)||
      !sha(row.supplierPreviewSha256)||!exactString(row.templateRevision)||
      !exactString(row.approvalReference)||row.artworkApproved!==true||row.placementVerified!==true||
      row.retailApproved!==true||row.supplierSpecificationVerified!==true)throw Error('UNVERIFIED_PRODUCTION_MAPPING');
    const key=selectionKey(row);
    if(index.has(key))throw Error('DUPLICATE_PRODUCTION_MAPPING');
    if(codeIndex.has(row.designSpecificationCode))throw Error('REUSED_PRODUCTION_SPECIFICATION');
    index.set(key,Object.freeze({...row}));codeIndex.set(row.designSpecificationCode,key);
  }
  return Object.freeze({
    get(selection){
      if(!selection||!exactString(selection.color)||!exactString(selection.size)||
        !Number.isInteger(selection.quantity)||selection.quantity<1||selection.quantity>99)throw Error('INVALID_SELECTION');
      productFor(selection.sku,selection.finish);
      const row=index.get(selectionKey(selection));
      if(!row)throw Error('PRODUCTION_MAPPING_MISSING');
      return {...row,quantity:selection.quantity,subtotalCents:row.retailCents*selection.quantity};
    },
    readiness(){
      const verifiedSkuSet=new Set([...index.values()].map(r=>r.sku));
      return {knownSkuCount:expectedSkus.length,verifiedMappingCount:index.size,skusWithMappings:verifiedSkuSet.size,
        missingSkus:expectedSkus.filter(s=>!verifiedSkuSet.has(s)),
        // A single valid mapping for every SKU does not prove coverage of all
        // sizes/colors, payment, shipping or fulfillment; never enable sales here.
        salesEnabled:false,productionEnabled:false};
    }
  });
}
export function buildVerifiedOrderLines(registry,items) {
  if(!Array.isArray(items)||items.length<1||items.length>30)throw Error('INVALID_CART');
  const lines=items.map(selection=>registry.get(selection));
  const quantities=new Map();
  for(const line of lines){
    const next=(quantities.get(line.designSpecificationCode)||0)+line.quantity;
    if(next>99)throw Error('INVALID_QUANTITY');
    quantities.set(line.designSpecificationCode,next);
  }
  return {lines,subtotalCents:lines.reduce((acc,x)=>acc+x.subtotalCents,0),
    orderProducts:[...quantities].map(([designSpecificationCode,quantity])=>({designSpecificationCode,quantity})),
    currency:'usd',shippingCents:null,taxCents:null,productionSubmitted:false};
}
