import { drawModel } from './model.mjs';

const $=id=>document.getElementById(id);
const presets={
 y:{name:'Y graph',vertices:'o a b c',edges:'o a\no b\no c'},
 interval:{name:'Interval',vertices:'a b',edges:'a b'},
 circle:{name:'Triangle cycle',vertices:'a b c',edges:'a b\nb c\nc a'},
 lollipop:{name:'Lollipop',vertices:'1 2 3 4',edges:'1 2\n2 3\n1 3\n3 4'},
 star4:{name:'Four-arm star',vertices:'o a b c d',edges:'o a\no b\no c\no d'},
 star5:{name:'Five-arm star',vertices:'o a b c d e',edges:'o a\no b\no c\no d\no e'},
 double:{name:'Two branching hubs',vertices:'a b c d e f g h',edges:'a b\na c\na d\na e\nb f\nb g\nb h'},
};
const split=text=>text.trim().split(/[\s,]+/).filter(Boolean);
const cellName=k=>['Vertices','Edges','Squares','Cubes'][k]||`${k}-cells`;
function text(parent,tag,value){const node=document.createElement(tag);node.textContent=value;parent.append(node);return node;}
let sequence=0;
let modelInput;
let closeModel;

function resetModelButton() {
  modelInput = undefined;
  $('generate-model').hidden = true;
  $('generate-model').disabled = false;
  $('model-status').textContent = '';
  $('model-status').classList.remove('error');
}
async function calculate(){
 const request=++sequence;const button=$('calculate');button.disabled=true;
 resetModelButton();
 $('count-status').textContent='Counting disjoint supports…';$('count-status').classList.remove('error');$('results').hidden=true;
 try{
  const body={vertices:split($('vertices').value),edges:$('edges').value.split('\n').filter(line=>line.trim()).map(split),n:Number($('particle-count').value)};
  const response=await fetch('./api/abrams/count',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const data=await response.json();if(!response.ok)throw new Error(data.error||'Calculation failed.');if(request!==sequence)return;
  const name=presets[$('preset').value]?.name||'Custom graph';
  $('result-title').textContent=`D${body.n.toString().replace(/\d/g,d=>'₀₁₂₃₄₅₆₇₈₉'[d])}(${name})`;
  $('graph-size').textContent=`${data.vertices} vertices · ${data.edges} edges`;
  $('count-cards').replaceChildren();$('calculation-rows').replaceChildren();
  for(const row of data.rows){
   const card=text($('count-cards'),'div','');card.className='count-card';text(card,'strong',row.count);text(card,'span',`${row.dimension}-cells · ${cellName(row.dimension)}`);
   const tr=text($('calculation-rows'),'tr','');
   for(const value of [row.dimension,row.matching_count,(row.available_vertices < row.stationary_particles ? '0 (not enough vertices)' : `C(${row.available_vertices}, ${row.stationary_particles}) = ${row.vertex_choices}`),`${row.labelings} × ${row.matching_count} × ${row.vertex_choices}`,row.count])text(tr,'td',value);
  }
  const sub=data.subdivision;$('adequacy').classList.toggle('warning',!sub.passed);
  $('adequacy').textContent=sub.passed?'Subdivision length checks pass for this input and particle count.':`Subdivision needed: ${sub.issues.join(' ')} Counts below remain exact for the supplied graph; equivalence with the continuous configuration space is not justified by these checks.`;
  $('euler').textContent=data.rows.map((r,i)=>`${i?(i%2?' − ':' + '):''}${r.count}`).join('')+` = ${data.euler_characteristic}`;
  $('count-status').textContent=`Exact counts for ${data.particles} labeled particles. Dimensions 0 through ${data.particles}.`;$('results').hidden=false;
  if (data.model_available) {
    modelInput = { body, name, subdivision: sub };
    $('generate-model').hidden = false;
  } else {
    $('model-status').textContent = data.model_unavailable_reason;
  }
 }catch(error){if(request===sequence){$('count-status').textContent=error.message;$('count-status').classList.add('error');}}
 finally{if(request===sequence)button.disabled=false;}
}
$('count-form').addEventListener('submit',event=>{event.preventDefault();calculate();});
$('preset').addEventListener('change',()=>{const p=presets[$('preset').value];if(p){$('vertices').value=p.vertices;$('edges').value=p.edges;calculate();}});
for(const id of ['vertices','edges'])$(id).addEventListener('input',()=>{$('preset').value='custom';$('count-status').textContent='Input changed. Calculate to update the results.';$('results').hidden=true;sequence++;$('calculate').disabled=false;resetModelButton();});
$('particle-count').addEventListener('input',()=>{$('results').hidden=true;$('count-status').textContent='Particle count changed. Calculate to update.';sequence++;$('calculate').disabled=false;resetModelButton();});
$('generate-model').addEventListener('click', async () => {
  // Generate from the input that produced the visible counts.
  const input = modelInput;
  if (!input) return;
  const button = $('generate-model');
  button.disabled = true;
  $('model-status').textContent = 'Generating model…';
  $('model-status').classList.remove('error');

  try {
    const response = await fetch('./api/abrams/model', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input.body),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Model generation failed.');
    if (modelInput !== input) return;
    closeModel = drawModel(input.body, data.cells);
    $('model-title').textContent = `Abrams model ${$('result-title').textContent}`;
    $('source-title').textContent = input.name;
    $('model-adequacy').hidden = input.subdivision.passed;
    $('model-adequacy').textContent = input.subdivision.passed ? ''
      : `Subdivision checks failed. ${input.subdivision.issues.join(' ')}`;
    $('count-view').hidden = true;
    $('model-view').hidden = false;
    $('model-title').focus();
    $('model-status').textContent = '';
  } catch (error) {
    if (modelInput === input) {
      $('model-status').textContent = error.message;
      $('model-status').classList.add('error');
    }
  } finally {
    if (modelInput === input) button.disabled = false;
  }
});

$('back-to-counts').addEventListener('click', () => {
  closeModel?.();
  closeModel = undefined;
  $('model-view').hidden = true;
  $('count-view').hidden = false;
  $('generate-model').focus();
});

calculate();
