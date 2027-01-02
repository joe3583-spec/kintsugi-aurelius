import {quoteCart} from './customization.mjs?supplier-colors-20270102';
const KEY='ka-merch-review-bag-v1';
export function readBag(storage=localStorage){try{const bag=JSON.parse(storage.getItem(KEY)||'[]');if(!Array.isArray(bag)||bag.length>30)return [];return bag.filter(i=>{try{quoteCart([i]);return true;}catch{return false;}});}catch{return [];}}
export function writeBag(items,storage=localStorage){if(items.length)quoteCart(items);storage.setItem(KEY,JSON.stringify(items));}
export function addToBag(selection,storage=localStorage){let bag=readBag(storage);quoteCart([selection]);const key=i=>[i.sku,i.finish,i.color,i.size].join('|'),prior=bag.find(i=>key(i)===key(selection));if(prior){if(prior.quantity+selection.quantity>99)throw Error('Maximum quantity is 99.');prior.quantity+=selection.quantity;}else bag.push(selection);if(bag.length>30)throw Error('Saved designs can hold 30 different selections.');writeBag(bag,storage);return bag;}
