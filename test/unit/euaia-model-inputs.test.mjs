import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const html=fs.readFileSync(new URL('../../index.html',import.meta.url),'utf8');
function source(name){const at=html.indexOf('function '+name+'(');assert.ok(at>=0,name);return html.slice(at,html.indexOf('\n}',at)+2);}
function fixture(){
 const elements=new Map();const document={getElementById(id){if(!elements.has(id))elements.set(id,{value:'',valueAsNumber:NaN,innerHTML:'',textContent:''});return elements.get(id);}};
 const context=vm.createContext({document,console,err_box:s=>s,esc:s=>s,render_bom_kappa(){},render_compliance_vector(){}});
 const dims=html.match(/const euaia_dims = \[[\s\S]*?\n\];/)[0];
 vm.runInContext(dims+'\nlet euaia_c=new Array(10).fill(0);let bom_rows=[];\n'+['positive_part_norm','euaia_gate','euaia_horizon','bom_kappa','set_c','set_bom_row','del_bom_row','render_bom_rows','read_euaia_lineage_inputs','render_act_conformity_route'].map(source).join('\n'),context);
 return {context,document,run:s=>vm.runInContext(s,context)};
}
test('historical gate rejects incomplete, sparse, nonnumeric and out-of-range inputs',()=>{
 const f=fixture();
 for(const v of ['[]','[1]','Array(10)','Array(10).fill(NaN)','Array(10).fill(Infinity)','Array(10).fill("1")','Array(10).fill(-0.1)','Array(10).fill(1.1)','null']){
  assert.throws(()=>f.run(`euaia_gate(Array(10).fill(1),${v})`));
  assert.throws(()=>f.run(`euaia_gate(${v},Array(10).fill(1))`));
 }
 assert.equal(f.run('euaia_gate(Array(10).fill(1),Array(10).fill(1)).pass'),true);
 assert.equal(f.run('euaia_gate(Array(10).fill(1),Array(10).fill(.5)).pass'),false);
 assert.equal(f.run('euaia_gate(Array(10).fill(.5),Array(10).fill(.5)).pass'),true);
});
test('invalid score and ancestry edits preserve prior valid state',()=>{
 const f=fixture();f.run('bom_rows=[{id:"ancestor",delta_l:1,level:2}]');
 assert.equal(f.run('set_c(0,"0.5")'),true);
 for(const v of ['""','"0.5junk"','Infinity','-1','2'])assert.equal(f.run(`set_c(0,${v})`),false);
 assert.equal(f.run('euaia_c[0]'),.5);
 assert.equal(f.run('set_bom_row(0,"delta_l","0")'),true);
 assert.equal(f.run('bom_kappa(bom_rows).kappa'),0);
 for(const [key,value] of [['delta_l','"0junk"'],['delta_l','1.1'],['level','1.5'],['level','4'],['deltaL','1'],['__proto__','1']])assert.equal(f.run(`set_bom_row(0,"${key}",${value})`),false);
 assert.equal(f.run('bom_rows[0].delta_l'),0);assert.equal(f.run('bom_rows[0].level'),2);
});
test('rendered ancestry controls call actual functions and stored delta_l field',()=>{
 const f=fixture();f.run('bom_rows=[{id:"ancestor",delta_l:1,level:2}];render_bom_rows()');
 const rendered=f.document.getElementById('bom-rows').innerHTML;
 assert.match(rendered,/set_bom_row\(0,'delta_l',this.value\)/);
 assert.match(rendered,/del_bom_row\(0\)/);
 assert.doesNotMatch(rendered,/setBomRow|delBomRow|deltaL/);
 f.run('del_bom_row(0)');assert.equal(f.run('bom_rows.length'),0);
});
test('lineage form rejects blank, invalid and negative values instead of coercing them to zero',()=>{
 const f=fixture(),d=f.document.getElementById('euaia-deltal'),r=f.document.getElementById('euaia-drift');
 d.valueAsNumber=.9;r.valueAsNumber=.1;assert.equal(f.run('read_euaia_lineage_inputs().delta_l'),.9);
 for(const [base,drift] of [[NaN,.1],[1.1,0],[-.1,0],[.9,NaN],[.9,-1],[.9,Infinity]]){d.valueAsNumber=base;r.valueAsNumber=drift;assert.throws(()=>f.run('read_euaia_lineage_inputs()'));}
 assert.throws(()=>f.run('euaia_horizon(.9,NaN,.1)'));
 assert.throws(()=>f.run('bom_kappa([{delta_l:Infinity,level:2}])'));
});
test('route selector maps each route and retains an unselected state',()=>{
 const f=fixture(),s=f.document.getElementById('act-route'),o=f.document.getElementById('act-route-out');
 for(const [v,label] of [['annex3p1','Article 43(1)'],['annex3p2to8','Article 43(2)'],['annex1a','Article 43(3)'],['other','Article 2'],['','Select the classification']]){s.value=v;f.run('render_act_conformity_route()');assert.ok(o.textContent.includes(label));}
});
