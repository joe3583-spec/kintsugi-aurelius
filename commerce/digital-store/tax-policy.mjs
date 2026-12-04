// Server configuration is set only after Stripe's live settings and Maryland
// registration have been checked. A customer request cannot enable tax readiness.
export function taxReady(env) {
 return env.TAX_SETUP_VERIFIED === 'true' && /^taxreg_[A-Za-z0-9]+$/.test(env.TAX_MD_REGISTRATION_ID || '');
}
export function taxedLink(link) {
 return link?.automaticTax === true && link?.taxBehavior === 'exclusive';
}
export function completedTax(session) {
 const tax = session.total_details?.amount_tax;
 return session.automatic_tax?.enabled === true && session.automatic_tax?.status === 'complete'
  && Number.isSafeInteger(tax) && tax >= 0
  && session.amount_total === session.amount_subtotal + tax
  && (session.total_details?.amount_shipping || 0) === 0;
}
