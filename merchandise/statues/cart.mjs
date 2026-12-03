import {invariant,personalFee,printPlacement} from './policy.mjs';
// Inputs are loaded from trusted server records, never a customer's submitted price or approval flag.
export function buildCart({ownerHash,sessions,artworks,previews,templates,lines,receipts=[]}){
 invariant(Array.isArray(lines)&&lines.length>0&&lines.length<=30,'INVALID_CART');
 const selected=[];
 for(const line of lines){
  invariant(Number.isInteger(line.quantity)&&line.quantity>0&&line.quantity<=20,'INVALID_QUANTITY');
  const p=previews.find(p=>p.id===line.previewId&&p.customer_approved===1);
  invariant(p,'PRODUCT_PREVIEW_APPROVAL_REQUIRED',409);
  const s=sessions.find(s=>s.id===p.session_id&&s.owner_hash===ownerHash&&s.state==='approved'&&s.approved_artwork===p.artwork_id&&s.expires_at>Math.floor(Date.now()/1000));
  invariant(s,'ARTWORK_APPROVAL_REQUIRED',409);
  const a=artworks.find(a=>a.id===p.artwork_id&&a.session_id===s.id);
  invariant(a,'ARTWORK_NOT_FOUND',409);
  const t=templates.find(t=>t.id===p.template_id);
  invariant(t?.verified===true&&t.pricingApproved===true&&t.inStock===true&&p.supplier_design&&p.production_sha256,'SUPPLIER_MAPPING_REQUIRED',409);
  invariant(Number.isSafeInteger(t.retailCents)&&t.retailCents>0&&Number.isSafeInteger(t.shippingCents)&&t.shippingCents>=0,'PRICE_NOT_VERIFIED',409);
  printPlacement(a,t);
  selected.push({previewId:p.id,artworkId:a.id,designSpecificationCode:p.supplier_design,productionHash:p.production_sha256,quantity:line.quantity,unitAmount:t.retailCents,shippingCents:t.shippingCents,title:t.title});
 }
 const fees=personalFee(selected.map(x=>x.artworkId),receipts.filter(r=>r.owner_hash===ownerHash).map(r=>r.artwork_id));
 return {lines:selected,fees,subtotal:selected.reduce((n,l)=>n+l.quantity*l.unitAmount,0)+fees.reduce((n,f)=>n+f.amount,0),shippingStatus:'supplier_quote_required',checkoutEnabled:false};
}
export async function createStatueTestCheckout(cart,env,fetcher=fetch){
 invariant(env.STATUE_TEST_CHECKOUT_APPROVED==='true','TEST_CHECKOUT_NOT_ENABLED',503);
 invariant(/^(sk|rk)_test_/.test(env.STRIPE_SANDBOX_KEY||''),'TEST_KEY_REQUIRED',503);
 // Supplier-verified shipping quote, not summed per-product estimates, is mandatory.
 invariant(cart.shippingQuote?.verified===true&&Number.isSafeInteger(cart.shippingQuote.amount)&&cart.shippingQuote.amount>=0,'SHIPPING_QUOTE_REQUIRED',409);
 const form=new URLSearchParams({mode:'payment',ui_mode:'embedded_page',redirect_on_completion:'never','automatic_tax[enabled]':'true','metadata[fulfillment_provider]':'printkk','metadata[test_only]':'true','metadata[fulfillment]':'disabled','metadata[personalized_statue]':'true'});
 let i=0;
 for(const line of [...cart.lines.map(l=>({name:l.title,amount:l.unitAmount,quantity:l.quantity})),...cart.fees.map(f=>({name:'One-time statue personalization',amount:f.amount,quantity:1}))]){
  for(const [k,v] of Object.entries({quantity:line.quantity,'price_data[currency]':'usd','price_data[unit_amount]':line.amount,'price_data[product_data][name]':'TEST ONLY — '+line.name,'price_data[tax_behavior]':'exclusive'}))form.set('line_items['+i+']['+k.replaceAll('[','][')+(k.endsWith(']')?'':']'),String(v));
  i++;
 }
 form.set('shipping_options[0][shipping_rate_data][type]','fixed_amount');form.set('shipping_options[0][shipping_rate_data][fixed_amount][currency]','usd');form.set('shipping_options[0][shipping_rate_data][fixed_amount][amount]',String(cart.shippingQuote.amount));form.set('shipping_options[0][shipping_rate_data][display_name]','Test supplier shipping');
 const r=await fetcher('https://api.stripe.com/v1/checkout/sessions',{method:'POST',headers:{Authorization:'Bearer '+env.STRIPE_SANDBOX_KEY,'Stripe-Version':'2026-11-18.endive'},body:form,signal:AbortSignal.timeout(15000)});
 invariant(r.ok,'TEST_CHECKOUT_UNAVAILABLE',503);const result=await r.json();
 invariant(result.livemode===false&&result.id?.startsWith('cs_test_')&&result.client_secret,'LIVE_CHECKOUT_REJECTED',503);
 return {id:result.id,clientSecret:result.client_secret,productionEnabled:false};
}
