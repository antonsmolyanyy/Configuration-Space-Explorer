import { drawModel } from './model.mjs?v=2';
import { graphPresets as presets } from './graph-presets.mjs';
import { readGraphFragment, viewerInput } from './graph-transfer.mjs';

const $=id=>document.getElementById(id);
const split=text=>text.trim().split(/[\s,]+/).filter(Boolean);
const cellName=k=>['Vertices','Edges','Squares','Cubes'][k]||`${k}-cells`;
function text(parent,tag,value){const node=document.createElement(tag);node.textContent=value;parent.append(node);return node;}
let sequence=0;
let modelInput;
let closeModel;
let sourcePositions;

function resetModelButton() {
  modelInput = undefined;
  $('generate-model').hidden = true;
  $('generate-model').disabled = false;
  $('model-status').textContent = '';
  $('model-status').classList.remove('error');
}
async function calculate(openModel = false){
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
    modelInput = { body, name, subdivision: sub, positions: sourcePositions };
    $('generate-model').hidden = false;
    if (openModel) await generateModel();
  } else {
    $('model-status').textContent = data.model_unavailable_reason;
  }
 }catch(error){if(request===sequence){$('count-status').textContent=error.message;$('count-status').classList.add('error');}}
 finally{if(request===sequence)button.disabled=false;}
}
$('count-form').addEventListener('submit',event=>{event.preventDefault();calculate();});
$('preset').addEventListener('change',()=>{const p=presets[$('preset').value];if(p){sourcePositions=undefined;$('vertices').value=p.vertices;$('edges').value=p.edges;calculate();}});
for(const id of ['vertices','edges'])$(id).addEventListener('input',()=>{sourcePositions=undefined;$('preset').value='custom';$('count-status').textContent='Input changed. Calculate to update the results.';$('results').hidden=true;sequence++;$('calculate').disabled=false;resetModelButton();});
$('particle-count').addEventListener('input',()=>{$('results').hidden=true;$('count-status').textContent='Particle count changed. Calculate to update.';sequence++;$('calculate').disabled=false;resetModelButton();});
async function generateModel() {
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
    closeModel = drawModel(input.body, data.cells, input.positions);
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
}

$('generate-model').addEventListener('click', generateModel);

$('back-to-counts').addEventListener('click', () => {
  closeModel?.();
  closeModel = undefined;
  $('model-view').hidden = true;
  $('count-view').hidden = false;
  const url = new URL(location.href);
  if (url.searchParams.get('view') === 'model') {
    url.searchParams.delete('view');
    history.replaceState(history.state, '', url);
  }
  $('generate-model').focus();
});

try {
  const snapshot = readGraphFragment(location.hash);
  if (snapshot) {
    const { key, source, n } = viewerInput(snapshot);
    $('preset').value = key;
    $('vertices').value = source.vertices;
    $('edges').value = source.edges;
    $('particle-count').value = n;
    sourcePositions = snapshot.positions;
    $('back-to-viewer').href = `./${location.hash}`;
  }
  calculate(new URLSearchParams(location.search).get('view') === 'model');
} catch (error) {
  $('count-status').textContent = error.message;
  $('count-status').classList.add('error');
  $('calculate').disabled = false;
}
