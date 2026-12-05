export const COLORS={black:{name:'Black & Gold',rgb:[9,7,6]},navy:{name:'Navy & Gold',rgb:[21,43,69]},burgundy:{name:'Burgundy & Gold',rgb:[92,25,43]},blue:{name:'Blue & Gold',rgb:[32,89,184]},camo:{name:'Army Camouflage & Gold',rgb:[91,99,49]},ivory:{name:'Ivory & Gold',rgb:[244,240,231]},yellow:{name:'Yellow & Gold',rgb:[245,201,49]},pink:{name:'Pink & Gold',rgb:[236,137,179]},red:{name:'Red & Gold',rgb:[192,42,52]}};
COLORS.white={name:'White',rgb:[245,245,245]};COLORS.gray={name:'Gray',rgb:[132,135,138]};COLORS.darkheather={name:'Dark Heather',rgb:[62,64,68]};
// Coordinates are registered to the source product photo, never to the surrounding page.
// Protect the complete crest, including its dark stone, lettering and internal shadows.
const CREST={
 notebook:[[330,60],[398,97],[455,148],[490,232],[480,430],[482,510],[333,538],[177,508],[174,432],[167,245],[194,150],[258,95]],
 'desk-mat':[[319,162],[375,186],[419,242],[428,321],[423,437],[319,460],[213,436],[212,326],[219,246],[260,192]],
 mug:[[277,122],[342,146],[399,212],[416,285],[413,466],[281,507],[146,476],[142,306],[158,213],[215,153]],
 tshirt:[[320,94],[381,129],[434,211],[456,308],[442,434],[322,470],[199,439],[184,320],[198,220],[250,139]],
 hoodie:[[320,132],[383,163],[424,221],[439,302],[429,421],[320,449],[210,423],[199,306],[215,222],[260,169]],
 sweatshirt:[[320,122],[390,162],[441,242],[450,332],[435,450],[320,482],[200,449],[189,331],[205,240],[254,168]]
};
const STATUE={
 notebook:[[325,68],[276,89],[244,141],[243,192],[250,242],[202,253],[152,274],[150,369],[180,405],[215,420],[204,468],[200,505],[439,508],[431,423],[475,412],[494,390],[463,315],[392,274],[385,130],[360,84]],
 mug:[[278,124],[240,134],[216,165],[207,192],[215,273],[150,281],[123,325],[119,391],[144,418],[179,433],[175,494],[169,518],[389,519],[382,437],[416,422],[433,402],[416,357],[351,307],[343,160],[316,134]],
 "desk-mat":[[321,159],[290,169],[271,190],[270,273],[220,278],[198,329],[200,365],[243,382],[232,451],[408,452],[400,390],[437,369],[412,307],[355,278],[351,192]],
 tshirt:[[319,90],[281,101],[261,128],[249,165],[252,254],[202,264],[173,315],[165,380],[216,400],[214,477],[439,478],[437,398],[468,380],[446,322],[387,274],[379,141],[354,102]],
 hoodie:[[320,124],[292,135],[279,154],[271,214],[275,254],[223,264],[203,292],[199,344],[242,359],[236,402],[400,403],[399,360],[433,342],[420,295],[368,265],[365,159]],
 sweatshirt:[[319,90],[282,102],[261,128],[252,162],[252,248],[200,263],[174,307],[168,374],[214,393],[218,464],[429,464],[426,391],[465,374],[450,316],[385,270],[382,145],[354,105]]
};
export function inside(x,y,polygon){let yes=false;for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){const a=polygon[i],b=polygon[j];if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])yes=!yes;}return yes;}
const CAMOUFLAGE=[[48,49,32],[91,99,49],[125,112,73],[156,148,103]];
function camouflageColor(x,y){
 const ripple=Math.sin(x*.032+y*.016)+Math.cos(y*.055-x*.014)+.55*Math.sin(x*.078+y*.046);
 return CAMOUFLAGE[ripple<-.8?0:ripple<.25?1:ripple<1.1?2:3];
}
export function recolorProduct({rgba,width,height,collection,type,protectedMask},colorId){
 if(!COLORS[colorId])throw Error('Unknown product color');if(rgba.length!==width*height*4)throw Error('Invalid source pixels');
 const output=new Uint8ClampedArray(rgba);if(colorId==='black')return output;
 if(collection==='Statue'&&!protectedMask){
 const solid=new Uint8Array(width*height),seen=new Uint8Array(width*height),queue=new Int32Array(width*height);let head=0,tail=0;
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){const p=y*width+x,at=p*4;solid[p]=inside(x*640/width,y*640/height,STATUE[type]||[])&&Math.max(rgba[at],rgba[at+1],rgba[at+2])>45?1:0;}
 const add=p=>{if(!solid[p]&&!seen[p]){seen[p]=1;queue[tail++]=p;}};
 for(let x=0;x<width;x++){add(x);add((height-1)*width+x);}for(let y=0;y<height;y++){add(y*width);add(y*width+width-1);}
 while(head<tail){const p=queue[head++],x=p%width;if(x>0)add(p-1);if(x<width-1)add(p+1);if(p>=width)add(p-width);if(p<width*(height-1))add(p+width);}
 protectedMask=new Uint8Array(width*height);for(let p=0;p<solid.length;p++)protectedMask[p]=solid[p]||!seen[p]?255:0;
 }
 const baseColor=COLORS[colorId].rgb;const protection=collection==='Crest'?CREST[type]:null;
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
 const at=(y*width+x)*4,r=rgba[at],g=rgba[at+1],b=rgba[at+2],hi=Math.max(r,g,b),lo=Math.min(r,g,b),px=x*640/width,py=y*640/height;
 // Exterior studio backdrop is warm brown. Gold is warm/saturated. Both remain untouched.
 if(hi-lo>9||hi>100||r-b>7||py<8||py>624||px<8||px>632)continue;
 if(protectedMask?.[y*width+x]||(!protectedMask&&protection&&inside(px,py,protection)))continue;
 // White marble may have gray shadows: protect any neutral pixel in the statue silhouette region.
 if(collection==='Statue'&&hi>45)continue;
 if(type==='mug'&&(px<86||px>462||py<110||py>562))continue; // Body print only; handle/interior are stock color.
 if(type==='notebook'&&(px<132||px>505||py<29||py>610))continue; // Do not tint paper or spiral binding.
 if(type==='desk-mat'&&(px<15||px>625||py<147||py>480))continue;
 const weight=Math.max(0,Math.min(1,(12-(hi-lo))/5));
 const shade=.73+(r*.2126+g*.7152+b*.0722)/85;
 const target=colorId==='camo'?camouflageColor(px,py):baseColor;
 for(let c=0;c<3;c++)output[at+c]=Math.round(rgba[at+c]*(1-weight)+Math.min(255,target[c]*shade)*weight);
 }
 return output;
}
