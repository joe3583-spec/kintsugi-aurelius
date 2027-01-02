import {test} from 'node:test';
import assert from 'node:assert/strict';
import {previewSelectionMatches,previewMatchesVariant,cartLimitFor} from './live-commerce.mjs';
test('a live order cannot use a different displayed artwork color',()=>{
 assert.equal(previewSelectionMatches('black','Black'),true);
 assert.equal(previewSelectionMatches('blue','Black'),false);
 assert.equal(previewSelectionMatches('burgundy','Black'),false);
 assert.equal(previewSelectionMatches(undefined,'Black'),true);
});

test('only exact approved black-accent mug selection matches the black signature preview',()=>{const mug={sku:'kintsugi-mug',color:'Black Accent',finish:'sublimation',size:'11oz'};assert.equal(previewMatchesVariant('black',mug),true);assert.equal(previewMatchesVariant('blue',mug),false);assert.equal(previewMatchesVariant('black',{...mug,sku:'statue-mug'}),false);assert.equal(previewMatchesVariant('black',{...mug,size:'15oz'}),false);assert.equal(cartLimitFor([mug,{...mug,sku:'crest-mug'}]),2);});
