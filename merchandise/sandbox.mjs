import {quoteCart} from './customization.mjs';
// Isolated test checkout. Never accepts customer-supplied prices or live keys.
export async function createSandboxCheckout(env, fetcher=fetch, items=null) {
  if (!/^(rk|sk)_test_/.test(env.STRIPE_SANDBOX_KEY || '')) throw Error('SANDBOX_KEY_REQUIRED');
  const form=new URLSearchParams({
    mode:'payment',ui_mode:'embedded_page',redirect_on_completion:'never',
    'automatic_tax[enabled]':'true',
    integration_identifier:'ka_sandbox_'+crypto.randomUUID().replace(/[^a-z]/g,'').padEnd(8,'x').slice(0,8),
    'line_items[0][quantity]':'1',
    'line_items[0][price_data][currency]':'usd',
    'line_items[0][price_data][unit_amount]':'599',
    'line_items[0][price_data][tax_behavior]':'exclusive',
    'line_items[0][price_data][product_data][name]':'TEST ONLY — Kintsugi Spiral Notebook',
    'line_items[0][price_data][product_data][tax_code]':'txcd_99999999',
    'metadata[project]':'kintsugi_aurelius','metadata[test_only]':'true',
    'metadata[fulfillment_provider]':'printkk','metadata[fulfillment]':'disabled'
  });
  if(items){
    const quote=quoteCart(items);
    for(const key of [...form.keys()])if(key.startsWith('line_items['))form.delete(key);
    for(const [i,line]of quote.lines.entries()){
      const prefix=`line_items[${i}]`;
      form.set(prefix+'[quantity]',String(line.selection.quantity));
      form.set(prefix+'[price_data][currency]','usd');
      form.set(prefix+'[price_data][unit_amount]',String(line.unitPriceCents));
      form.set(prefix+'[price_data][tax_behavior]','exclusive');
      form.set(prefix+'[price_data][product_data][name]','TEST ONLY — '+line.selection.sku+' / '+line.selection.finish+' / '+line.selection.color+' / '+line.selection.size);
      form.set(prefix+'[price_data][product_data][tax_code]','txcd_99999999');
      form.set(`metadata[line_${i}]`,JSON.stringify(line.selection));
    }
  }
  const r=await fetcher('https://api.stripe.com/v1/checkout/sessions',{method:'POST',headers:{Authorization:`Bearer ${env.STRIPE_SANDBOX_KEY}`,'Content-Type':'application/x-www-form-urlencoded','Stripe-Version':'2026-11-18.endive'},body:form,signal:AbortSignal.timeout(15000)});
  if(!r.ok)throw Error('SANDBOX_STRIPE_UNAVAILABLE');
  const s=await r.json();
  if(s.livemode!==false || !s.id?.startsWith('cs_test_') || !s.client_secret)throw Error('SANDBOX_RESPONSE_REJECTED');
  return {id:s.id,clientSecret:s.client_secret,livemode:false,fulfillmentEnabled:false};
}
