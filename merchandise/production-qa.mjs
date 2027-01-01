import {printkkClient} from './printkk-client.mjs';
const groups=[['CJVMJK','WJMK4','N9Y1T','NHQCGP'],['40N8V1','P33G7K','WJME0','KCX5P1'],['MGXHAJ','WJM80','WJMAB']];
const safeError=e=>/^PRINTKK_[A-Z0-9_]{1,100}$/.test(e?.message||'')?e.message:'OUTCOME_UNKNOWN';
export async function catalog(env,batch){
 const codes=groups[batch];if(!codes)throw Error('INVALID_BATCH');
 const client=printkkClient(env);const products=[];
 for(const code of codes){
  const row={productCode:code};
  try{row.product=await client.getProduct(code)}catch(e){row.productError=safeError(e)}
  try{const page=await client.listDesigns({productCode:code,current:1,size:50});row.designCount=page?.total;row.designs=(page?.records||[]).map(d=>({designCode:d.designCode,designName:d.designName,designStatus:d.designStatus,designTags:d.designTags,designMainImageUrl:d.designMainImageUrl,designSpecifications:d.designSpecifications?.map(x=>({designSpecificationCode:x.designSpecificationCode,designSpecificationName:x.designSpecificationName,designSpecificationMainImageUrl:x.designSpecificationMainImageUrl}))}));}catch(e){row.designError=safeError(e)}
  products.push(row);
 }
 return {readOnly:true,products};
}
