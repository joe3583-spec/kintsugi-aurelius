import {recolorArtwork} from './core.mjs';
// Trusted assets and masks must be provisioned at their native print resolution.
// Load once; each change redraws from the original layers rather than recoloring an earlier result.
export function connectArtworkColor({select,canvas,asset,product,onChange=()=>{},onError=()=>{}}){
 const render=()=>{try{const image=recolorArtwork(asset,select.value,product.colorCapability);canvas.width=image.width;canvas.height=image.height;const context=canvas.getContext('2d',{alpha:false});context.putImageData(new ImageData(new Uint8ClampedArray(image.rgba),image.width,image.height),0,0);onChange({...image,productCode:product.productCode,variantCode:product.variantCode});}catch(error){onError(error);}};
 select.addEventListener('change',render);render();return ()=>select.removeEventListener('change',render);
}
