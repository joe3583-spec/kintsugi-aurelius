export const rubric                    =[
 ['Writing quality',['Use precise words and concrete detail.','Control grammar, spelling and punctuation.','Vary sentence rhythm with purpose.','Sustain a distinctive, appropriate voice.','Remove needless repetition and filler.']],
 ['Clarity and structure',['Orient readers in time, place and viewpoint.','Arrange scenes or arguments in a logical order.','Connect sections with clear transitions.','Keep references, motives and causes clear.']],
 ['Storytelling and engagement',['Establish a compelling opening or central question.','Give characters or ideas depth and development.','Make the stakes or significance clear.','Balance pacing, tension and reflection.','Deliver a satisfying or intentionally open conclusion.']],
 ['Consistency and continuity',['Maintain a coherent timeline and setting.','Keep names, details and established facts consistent.','Sustain character motivation, viewpoint and internal rules.']],
 ['Originality and creative substance',['Develop a specific perspective beyond familiar formulas.','Explore themes through meaningful choices, details or insight.']],
 ['Dialogue naturalness',['Give speech distinct voices, rhythm and subtext. For work without dialogue, assess the natural cadence of the narrative voice.']]
];
export const anchors=['0 · Absent or obstructs understanding','1 · Problems dominate','2 · Recurrent weaknesses','3 · Effective with noticeable lapses','4 · Strong with minor lapses','5 · Consistently accomplished'];
export const decisions=['Approved','Not Approved Yet','Rejected'];



export const score=(r       )=>r.marks.length===20&&r.marks.every(x=>x!==null)?r.marks.reduce        ((s,x)=>s+(x??0),0):null;
export function totals(r       ){
 let i=0;
 return rubric.map(([name,criteria])=>{const marks=r.marks.slice(i,i+=criteria.length);return {name,max:5*criteria.length,value:marks.includes(null)?null:marks.reduce        ((s,m)=>s+(m??0),0)}});
}
export function day(d=new Date(),n=0){
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(d);
 const take=(t       )=>Number(parts.find(x=>x.type===t)?.value);
 return new Date(Date.UTC(take('year'),take('month')-1,take('day')+n)).toISOString().slice(0,10);
}
