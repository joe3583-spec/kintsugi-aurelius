import {                     } from './folio.mjs';
/** Local, deterministic editorial indicators. Never a decision or an authorship signal. */

export function estimate(pages         ,known        ,cover=false)         {
 const marks         =[],reasons         =[],extra        =[];
 const rate=(v       ,reason       )=>{marks.push(Math.max(0,Math.min(5,Math.round(v))));reasons.push(reason)};
 const hits=new Map               ();
 const lines=new Map               (),openers=new Map               ();
 const lengths         =[],voiceLengths         =[];
 const tokens=(s       )=>s.toLowerCase().match(/[\p{L}\p{N}]+(?:[’'][\p{L}]+)*/gu)||[];

 let n=0,duplicate=0,doubled=0,vague=0,stock=0,clutter=0,syntax=0,veryLong=0,unclear=0,blocks=0;
 let longSpeech=0,exposition=0,action=0,conflict=0,goal=0,details=0,transitions=0;
 let first='',last='',readable=0,wordCount=0,chapter=0,lastChapter=0,chapterErrors=0,past=0,present=0;
 const speakers=new Set        ();
 const count=(s       ,rx       )=>s.match(rx)?.length||0;
 const add=(k       ,i       ,text       ,m                      ,problem       ,impact       ,guidance       )=>{
  if(!m)return;
  hits.set(k,(hits.get(k)||0)+1);
  if((hits.get(k)??0)>5)return;
  const start=Math.max(0,(m.index||0)-55);
  extra.push({page:i+1,excerpt:text.slice(start,start+190).trim(),problem,impact,guidance});
 };
 const turn=/\b(?:but|instead|until|unless|however|despite|yet|suddenly|except|otherwise|refused?|lost|risk|afraid|threat|can['’]t|won['’]t|never|must|danger|why|how)\b|\?/i;
 const desire=/\b(?:want(?:ed|s)?|need(?:ed|s)?|wish(?:ed|es)?|try|tries|tried|hopes?|hoped|plan(?:ned|s)?|decid(?:e|es|ed)|promis(?:e|es|ed)|because|so that|in order to|had to|has to|have to|going to|gotta)\b/i;
 const pivot=/\b(?:then|when|while|before|after|later|as soon as|during|finally|meanwhile|next|until|since|because|therefore|now|so|instead|but|suddenly|at last|at first|the following)\b/i;
 const movement=/\b(?:ran|run|took|left|saw|heard|felt|found|opened|closed|turned|put|stood|walked|went|sat|held|shook|drew|stopped|came|pushed|brought|fell|reached|looked|said|asked|answered|smiled|laughed|made|began|gave|kept|sent|got|hit|called|raised|[a-z]{3,}(?:ed|ing))\b/i;
 const anchor=/\b(?:morning|evening|day|night|noon|yesterday|tomorrow|today|midnight|dawn|years?|hours?|minutes?|at|on|inside|in|near|past|under|from|behind|outside|into|between|beside|INT|EXT)\b/i;
 const sense=/\b(?:red|black|gold|gray|grey|green|blue|white|cold|warm|hot|wet|dry|hard|soft|light|dark|sound|touch|floor|eyes?|face|room|voice|door|hands?|clock|heard|saw|smell\w*|taste\w*|felt|look\w*|watch\w*|street|office|table|desk|phone|water|glass|wind|car|ring|bell|laugh\w*|silence|quiet\w*|whisper\w*)\b/i;
 for(const [i,raw] of pages.entries()){
  if(cover&&i===0)continue;
  const text=raw.trim();if(!text)continue;
  const words=tokens(text);if(!words.length)continue;
  wordCount+=words.length;readable++;
  if(first.length<500)first=(first+' '+text).trim().slice(0,500);
  last=(last+' '+text).slice(-550);
  for(const m of text.matchAll(/\bchapter\s+([0-9]{1,4})\b/ig)){
   const c=Number(m[1]);if(chapter&&c!==lastChapter+1)chapterErrors++;chapter++;lastChapter=c
  }
  for(const m of text.matchAll(/(?:^|[.!?]\s+)([A-Z][A-Z ]{1,26}):\s+/g))speakers.add(m[1]);
  for(const m of text.matchAll(/[“"]([^”"\n]{1,3000})[”"]/gu)){
   const v=tokens(m[1]).length;if(!v)continue;
   voiceLengths.push(v);if(v>65)longSpeech++;
   if(v>65)add('speech',i,text,m,'This speech runs over 65 words without another speaker.','A long turn can bury the point of the exchange.','Read it aloud. Check whether a reaction or interruption belongs before the key line.')
  }
  for(const m of text.matchAll(/\b(?:as you (?:already )?know|as we both know|let me explain to you|you and i both know)\b/gi)){
   exposition++;add('exposition',i,text,m,'The line introduces information as shared knowledge.','Explaining what both speakers know can make dialogue sound staged.','Check what the speaker wants here. Keep the reminder only if it serves that intention.')
  }
  for(const m of text.matchAll(/\b(?:at the end of the day|little did (?:he|she|they|i) know|in the blink of an eye|a (?:chill|shiver) ran down (?:his|her|my|their) spine|time stood still|a deafening silence|like a moth to a flame|easier said than done|heart skipped a beat|a breath (?:he|she|they|i) didn['’]t know)\b/gi)){
   stock++;add('stock',i,text,m,'This phrase is a familiar expression.','A stock phrase can make an important moment feel interchangeable.','Consider a detail specific to this character or setting. Keep the phrase if it is part of the joke or voice.')
  }
  for(const m of text.matchAll(/\b(?:very|really|quite|just|basically|actually|literally|simply|extremely|totally)(?:\s+(?:very|really|quite|just|basically|actually|literally|simply|extremely|totally))+\b/gi)){
   clutter++;add('clutter',i,text,m,'Several intensifiers occur together.','They can dilute the emphasis or slow the line.','Try reading the line with one intensifier removed. Preserve intentional comic timing.')
  }
  for(const m of text.matchAll(/\b(?:something|someone|stuff|things?|somehow|somewhere)\b(?:[^.!?]{0,65}\b(?:something|someone|stuff|things?|somehow|somewhere)\b)/gi)){
   vague++;add('vague',i,text,m,'Two general references occur close together.','The reader may be unsure which person, action or object matters.','Name the more important reference unless uncertainty is intentional.')
  }
  for(const m of text.matchAll(/\b(the|of|an|to|and|with|from|in|on|is|at|for|was|are|by|or|this|that)\s+\1\b/gi))doubled++;
  for(const m of text.matchAll(/[,;]{2,}|\s[,;](?:\s|$)/g)){
   syntax++;add('punctuation',i,text,m,'Check the punctuation spacing here.','Extra marks or spacing may interrupt the sentence.','Compare this line with the original PDF before making a correction.')
  }
  const narrator=text.replace(/[“"][^”"\n]{1,3000}[”"]/gu,' ');
  past+=count(narrator,/\b(?:was|were|had|did)\b/gi);
  present+=count(narrator,/\b(?:is|are|has|does)\b/gi);
  for(const m of text.matchAll(/[^.!?。！？]+[.!?。！？]*/gu)){
   const s=m[0].trim(),w=tokens(s),len=w.length;if(!len)continue;
   n++;lengths.push(len);
   if(len>65)veryLong++;
   if(len>=4){
    const opening=w.slice(0,3).join(' ');openers.set(opening,(openers.get(opening)||0)+1);
    const key=w.join(' ');if(lines.has(key)){
     duplicate++;
     if(s.length<55&&!known.some(x=>x.page===i+1&&x.excerpt===s))
      add('echo',i,text,m,'A short sentence recurs from page '+lines.get(key)+'.','An accidental repeat can slow the exchange.','Check whether the second use changes the meaning or timing. Keep it if it sets up a deliberate callback.')
    }else lines.set(key,i+1)
   }
   if(len>=14&&count(s,/\b(?:he|she|they|it|him|her|them|his|their)\b/gi)>=6){
    unclear++;add('pronoun',i,text,m,'Several pronouns share this sentence.','A reader may lose track of who performs each action.','Trace each pronoun back to its subject and name the person at the point of possible confusion.')
   }
   if(turn.test(s))conflict++;if(desire.test(s))goal++;
   if(pivot.test(s))transitions++;if(movement.test(s))action++;if(sense.test(s))details++;
   if(len>35&&count(s,/\b(?:and|because|although|but|which|while|that)\b/gi)>=5){
    blocks++;add('clauses',i,text,m,'Several linked clauses compete for attention.','The main action may be hard to locate on a first read.','Find the sentence’s turning point. Consider a break there if the two ideas need separate emphasis.')
   }
  }
 }
 const body=Math.max(1,n),units=Math.max(1,wordCount/1000);
 const gradeRate=(errors       ,base       )=>Math.max(0,5-Math.ceil(errors/Math.max(1,base)));
 const pct=(a       ,b       )=>Math.round(100*a/Math.max(b,1))+'%';
 const variety=(values         )=>{
  if(!values.length)return 0;
  const avg=values.reduce((a,b)=>a+b,0)/values.length;
  return Math.sqrt(values.reduce((a,b)=>a+(b-avg)**2,0)/values.length)/Math.max(1,avg)
 };
 const rhythm=variety(lengths),spoken=variety(voiceLengths);
 const repeated=[...openers.values()].reduce((a,v)=>a+Math.max(0,v-2),0);
 const mixed=Math.min(past,present)/Math.max(1,past+present);
 const oriented=anchor.test(first),opening=turn.test(first)||desire.test(first);
 const endEcho=new Set(tokens(first).filter(x=>x.length>4));
 const echoes=[...new Set(tokens(last).filter(w=>endEcho.has(w)))];
 const beat=movement.test(last)||turn.test(last);
 const lead=tokens(first).length;
 const density=(a       ,scale       )=>Math.min(4,Math.round(2+Math.min(2,(a/body)*scale)));
 rate(density(details,9)-Math.min(2,vague/units),details+' sentences contain sensory or setting cues. '+vague+' pairs of vague references need a look.');
 rate(gradeRate(syntax+doubled,units*1.5),doubled+' likely doubled function words and '+syntax+' punctuation anomalies. Check the PDF layout.');
 rate(lengths.length<4?3:Math.min(5,2+rhythm*4)-Math.min(2,veryLong/body*10),n+' sentence units. '+veryLong+' exceed 65 words. Sentence length variation is '+(rhythm<.25?'low':rhythm<.85?'moderate':'high')+'.');
 rate(4-Math.min(3,repeated/body*12),repeated+' repeated three-word openings beyond the second occurrence. Check intentional refrains and speaker voice.');
 rate(gradeRate(duplicate+clutter,units*1.5),duplicate+' repeated sentences of four or more words and '+clutter+' clusters of intensifiers.');
 rate(2+Number(oriented)+Number(sense.test(first)),oriented?'The opening includes a time or place cue. Verify the viewpoint.':'Check whether the opening gives enough context to orient a reader.');
 rate(chapter>=2?gradeRate(chapterErrors,1):density(transitions,8),chapter>=2?chapter+' numbered chapter references with '+chapterErrors+' sequence changes to verify.':'Scene order needs a human check. '+transitions+' sentences include connecting cues.');
 rate(density(transitions,8)-Math.min(2,blocks/units),transitions+' sentences use sequencing or linking terms. Check transitions at scene breaks.');
 rate(gradeRate(unclear+blocks+veryLong,units*2),unclear+' pronoun-heavy sentences, '+blocks+' dense clause chains and '+veryLong+' long sentences.');
 rate(2+Number(opening)+Number(movement.test(first)),opening?'The opening contains a question, contrast or goal cue. Does it create a reason to read on?':'Check what creates curiosity in the opening passage.');
 rate(density(goal,18),goal+' sentences suggest goals, choices or reasons. Verify how those motives develop.');
 rate(density(conflict,12),conflict+' sentences contain a question, obstacle or contrast cue. Check what would be lost if the character failed.');
 rate(Math.min(4,2+Math.min(1,rhythm*2)+Math.min(1,action/body*5))-Math.min(2,duplicate/body*8),pct(action,body)+' of sentence units contain action cues. Compare scene movement with the quieter moments.');
 rate(lead<5||wordCount<165?3:2+Number(beat)+Number(echoes.length>0),wordCount<165?'Short text. Check the final beat against the opening.':(echoes.length?'The ending echoes “'+echoes[0].slice(0,40)+'” from the opening. ':'No clear wording links the ending to the opening. ')+'Check the payoff in context.');
 rate(chapter>=2?gradeRate(chapterErrors,1):2+Number(oriented)+Number(transitions>0),'Check chronology against the full text. '+chapterErrors+' unexpected chapter-number changes.');
 const conflicting=known.filter(x=>x.problem.includes('previous numbered')).length;
 const counts=new Map                    ();
 for(const text of pages)for(const m of text.matchAll(/\b([A-Z][a-z]{2,25}) (?:is|was|turned) (\d{1,3})(?: years? old| today| yesterday)\b/g)){
  if(!counts.has(m[1]))counts.set(m[1],new Set());counts.get(m[1]) .add(m[2])
 }
 const changesInAge=[...counts.entries()].filter(([,v])=>v.size>1);
 rate(4-Math.min(3,changesInAge.length+conflicting),changesInAge.length?'Compare age references for '+changesInAge.slice(0,3).map(([k])=>k).join(', ')+'. Time may have passed.':'No conflicting numeric age references detected. Verify names, places and facts manually.');
 rate(past+present<8?3:4-Number(mixed>.32),past+' past and '+present+' present auxiliary verbs outside quoted lines. Check deliberate tense or viewpoint changes.');
 rate(Math.max(0,4-Math.ceil(stock/units)),stock+' familiar expressions matched. Assess whether the treatment of the premise feels specific.');
 rate(Math.max(0,density(details+goal,6)-Math.ceil(duplicate/(units*3))),details+' concrete-detail cues and '+goal+' motive cues. Check whether choices reveal the theme.');
 const dialogue=voiceLengths.length>=2;
 rate((dialogue?Math.min(5,3+spoken*2.5):Math.min(4,2+rhythm*3))-Math.min(3,(exposition+longSpeech)/units),dialogue?voiceLengths.length+' quoted turns, '+longSpeech+' long speeches and '+exposition+' possible exposition cues. Check distinct voices aloud.':'Few quotation pairs. Used line rhythm and '+exposition+' exposition cues. Verify speaker turns and subtext manually.');
 const seen=new Set        (),highlights        =[];
 const combined=[...known,...extra].sort((a,b)=>a.page-b.page);
 for(const item of combined){
  const key=item.problem.replace(/\d+/g,'#');
  if(seen.has(key)||highlights.length===6)continue;
  if(!item.excerpt.trim()||!pages[item.page-1]?.includes(item.excerpt.trim()))continue;
  seen.add(key);highlights.push({...item,excerpt:item.excerpt.trim()})
 }
 const primary=highlights[0];
 const summary=primary?'Start on page '+primary.page+'. '+primary.problem+' '+primary.guidance:
  'No major wording patterns were flagged across '+readable+' text pages. '+(opening?'Check that the opening question or obstacle pays off by the final scene.':'Check how quickly the opening establishes a goal or source of tension.')+' '+(dialogue?'Read the dialogue aloud to check whether you can distinguish the speakers.':'Read the opening and closing paragraphs together to check the change between them.');
 return {marks,reasons,summary,highlights,reviewed:pages.length,words:wordCount,version:1}
}
export function gradeDraft(e      ){
 if(e.estimate||e.released||e.decision||!e.pages?.length)return false;
 const draft=estimate(e.pages,e.flags,e.cover);
 e.estimate=draft;
 const untouched=e.report.marks.every(x=>x===null)&&!e.report.note&&!e.report.issues.length&&!e.report.read;
 if(untouched){
  e.report.marks=draft.marks.slice();
  e.report.issues=structuredClone(draft.highlights);
  e.report.note=draft.summary;
 }
 for(const x of draft.highlights)if(!e.flags.some(f=>x.page===f.page&&f.problem===x.problem))e.flags.push(x);
 return true
}
