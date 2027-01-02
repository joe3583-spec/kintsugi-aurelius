import {test} from 'node:test';
import assert from 'node:assert/strict';
import {previewSelectionMatches} from './live-commerce.mjs';
test('a live order cannot use a different displayed artwork color',()=>{
 assert.equal(previewSelectionMatches('black','Black'),true);
 assert.equal(previewSelectionMatches('blue','Black'),false);
 assert.equal(previewSelectionMatches('burgundy','Black'),false);
 assert.equal(previewSelectionMatches(undefined,'Black'),true);
});
