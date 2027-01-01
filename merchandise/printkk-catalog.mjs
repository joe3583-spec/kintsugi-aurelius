// Read-only supplier design inventory. Never use a mockup, a display name, or
// a base product's variant ID as a production design specification code.
// API schema: https://api-docs.printkk.com/business (GET /api/v1/design/page).
export const PRODUCT_CODES = Object.freeze(['CJVMJK','WJMK4','N9Y1T','NHQCGP','40N8V1','P33G7K','MGXHAJ','WJM80','WJMAB']);
const nonempty = value => typeof value === 'string' && value.length > 0;
const stringOrNull = value => nonempty(value) ? value : null;
function normalizeDesign(record) {
  if (!nonempty(record?.designCode) || !Array.isArray(record.designSpecifications)) throw Error('PRINTKK_INVALID_DESIGN_RECORD');
  const seen = new Set();
  const specifications = record.designSpecifications.map(spec => {
    if (!nonempty(spec?.designSpecificationCode) || seen.has(spec.designSpecificationCode)) throw Error('PRINTKK_INVALID_SPECIFICATION_RECORD');
    seen.add(spec.designSpecificationCode);
    return {
      code:spec.designSpecificationCode,
      name:stringOrNull(spec.designSpecificationName),
      preview:stringOrNull(spec.designSpecificationMainImageUrl)
    };
  });
  return {code:record.designCode,name:stringOrNull(record.designName),status:stringOrNull(record.designStatus),type:stringOrNull(record.designType),
    tags:Array.isArray(record.designTags)?record.designTags.filter(nonempty):[],
    preview:stringOrNull(record.designMainImageUrl),modifiedAt:stringOrNull(record.updateTime),specifications};
}
export async function inspectDesignPage(client,productCode,current=1) {
  if (!PRODUCT_CODES.includes(productCode) || !Number.isSafeInteger(current) || current < 1 || current > 10000) throw Error('INVALID_DESIGN_QUERY');
  const data=await client.listDesigns({productCode,current,size:50});
  if (!data || !Array.isArray(data.records) || !Number.isSafeInteger(data.total) || data.total<0 ||
    !Number.isSafeInteger(data.current) || data.current!==current || !Number.isSafeInteger(data.size) || data.size<1 || data.size>50 || data.records.length>data.size) throw Error('PRINTKK_INVALID_DESIGN_PAGE');
  const designs=data.records.map(normalizeDesign);
  if(new Set(designs.map(d=>d.code)).size!==designs.length) throw Error('PRINTKK_DUPLICATE_DESIGN_CODE');
  // Names and preview images help the administrator inspect real artwork.
  // They are not proof of approved placement, color, size or artwork.
  return {provider:'PrintKK',productCode,current,dataSize:data.size,totalDesigns:data.total,more:current*data.size<data.total,designs,
    verifiedProductionMappings:0,readOnly:true,salesEnabled:false,productionEnabled:false};
}
