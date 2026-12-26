/* Browser-independent regression tests for the actual client state helpers. */
const assert=require('node:assert/strict');
global.window={};
global.document={addEventListener(){},getElementById(){return {};},head:{}};
global.MutationObserver=class{observe(){}};
const {initialWeight,selectCatalogLora,catalogSelectionState,restoreFolder,plRead,plSnapshot,plReconcile}=require('../javascript/forge-lora-lite.js');
for(const raw of [undefined,null,'',' ',0,'0',false,true,NaN,Infinity,'invalid',0.001,-0.001,'0.0001'])assert.equal(initialWeight(raw),1);
for(const [raw,expected] of [[.7,.7],['0.5',.5],[-.8,-.8],[5,4],[-5,-4]])assert.equal(initialWeight(raw),expected);
const fav='★ Favorites',folders=[fav,'','character','character/sub'];
assert.equal(restoreFolder(folders,fav,false),fav);
assert.equal(restoreFolder(folders,'',true),'');
assert.equal(restoreFolder(folders,'character/sub',true),'character/sub');
assert.equal(restoreFolder(folders,null,true),fav);
assert.equal(restoreFolder(folders,'removed',false),'');
assert.equal(restoreFolder([fav,'models'],null,false),'models');
assert.equal(restoreFolder([fav],null,false),fav);
// The actual stylesheet and DOM mounting path must stay anchored to the
// chip field, rather than computing a viewport position.
const source=require('node:fs').readFileSync(require.resolve('../javascript/forge-lora-lite.js'),'utf8');
assert.match(source,/\.lqp-menu-anchor\{[^}]*position:relative !important/);
assert.match(source,/\.lqp-menu\{[^}]*position:absolute !important[^}]*top:6px !important/);
assert.match(source,/wrapper\.append\(label, box, menuAnchor\)/);
assert.match(source,/menuAnchor\.append\(menu\)/);
assert(!source.includes('openingGeometry')&&!source.includes('function positionMenu('));
const existing='test, <lora:zero:0>, <lora:custom:0.65>';
const items=plRead(existing), previous=plSnapshot(items);
selectCatalogLora(items,{name:'new',folder:'models'},0);
const result=plReconcile(existing,items,previous,existing.length,()=>[],new Map());
assert(result.text.includes('<lora:zero:0>'));
assert(result.text.includes('<lora:custom:0.65>'));
assert(result.text.includes('<lora:new:1>'));
// Actual catalog handler and prompt reconciliation, not merely default helper.
function clickCatalog(text,item,preferred,items=plRead(text)){
  const previous=plSnapshot(items);
  const name=selectCatalogLora(items,item,preferred);
  const result=plReconcile(text,items,previous,text.length,()=>[],new Map());
  return {text:result.text,weight:plRead(result.text).get(name)?.w};
}
for(const preferred of [0,'0',null,undefined,.001,-.001]){
  assert.deepEqual(clickCatalog('',{name:'new',folder:'models'},preferred),{text:'<lora:new:1>',weight:1});
}
assert.deepEqual(clickCatalog('',{name:'new',folder:'models'},.6),{text:'<lora:new:0.6>',weight:.6});
assert.deepEqual(clickCatalog(existing,{name:'zero',folder:'models'},0),{text:'test, <lora:custom:0.65>',weight:undefined});
assert.deepEqual(clickCatalog('<lora:models/zero:0>',{name:'zero',folder:'models'},0),{text:'',weight:undefined});
assert.deepEqual(clickCatalog('<lora:existing:0.7>',{name:'existing'},0),{text:'',weight:undefined});
assert.deepEqual(clickCatalog('<lora:zero:te=0:unet=0.8>',{name:'zero'},0),{text:'',weight:undefined});
assert.deepEqual(clickCatalog('<lora:zero:0:custom=x>',{name:'zero'},0),{text:'',weight:undefined});
const disabled=plRead('<lora:zero:0>');
disabled.get('zero').on=false;
assert.deepEqual(clickCatalog('',{name:'zero'},0,disabled),{text:'<lora:zero:1>',weight:1});
const item={name:'sample',folder:'models'}, state=new Map(), owned=new Map();
const before='';
let prior=plSnapshot(state);
assert.equal(catalogSelectionState(state,item),'none');
selectCatalogLora(state,item,0);
assert.equal(catalogSelectionState(state,item),'selected');
const added=plReconcile(before,state,prior,0,()=>['trigger'],owned);
assert.equal(added.text,'<lora:sample:1>, trigger');
const active=plRead(added.text);
prior=plSnapshot(active);
selectCatalogLora(active,item,0);
assert.equal(catalogSelectionState(active,item),'none');
assert.equal(plReconcile(added.text,active,prior,added.text.length,()=>['trigger'],owned).text,'');
assert.equal(catalogSelectionState(disabled,{name:'zero'}),'selected');
const off=plRead('<lora:zero:0>');off.get('zero').on=false;
assert.equal(catalogSelectionState(off,{name:'zero'}),'disabled');
console.log('PASS: default insertion weight, toggle selection and trigger removal, disabled zero, saved weights, root/favorites/ordinary folder restore, page-relative popup anchor.');
