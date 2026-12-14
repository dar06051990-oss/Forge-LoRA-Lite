import sys, types, tempfile, json, struct, unittest, importlib.util
from pathlib import Path
from unittest.mock import patch
from fastapi import FastAPI
from fastapi.testclient import TestClient
from fastapi import HTTPException
root=Path(__file__).resolve().parents[1]
sys.modules['modules']=types.SimpleNamespace(script_callbacks=types.SimpleNamespace(on_app_started=lambda fn:None), shared=types.SimpleNamespace())
sys.modules['gradio']=types.SimpleNamespace(Blocks=object)
spec=importlib.util.spec_from_file_location('fpl',root/'scripts/forge_lora_lite.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
class Test(unittest.TestCase):
 def setUp(self):
  self.t=tempfile.TemporaryDirectory();self.addCleanup(self.t.cleanup);self.root=Path(self.t.name);self.dir=self.root/'characters';self.dir.mkdir();self.name='test.model';self.path=self.dir/(self.name+'.safetensors');self.json=self.dir/(self.name+'.json');self.civ=self.dir/(self.name+'.civitai.info');self.metadata=self.dir/(self.name+'.metadata.json');self.sq=self.dir/(self.name+'.sq_lora.json');self.txt=self.dir/(self.name+'.txt');self.preview=self.dir/(self.name+'.preview.webp');self.preview.write_bytes(b'preview');self.header={'ss_sd_model_name':'Example Model','ss_num_train_images':'42','ss_training_finished_at':'2026-10-10','ss_tag_frequency':json.dumps({'a':{'red hair':12,'eyes':4,'[EOS]':99},'b':{'red hair':8,'eyes':1}})};data=json.dumps({'__metadata__':self.header}).encode();self.path.write_bytes(struct.pack('<Q',len(data))+data+b'unchanged weights');self.original=self.path.read_bytes();self.civ.write_text(json.dumps({'trainedWords':['old trigger'],'description':'<b>test</b>','baseModel':'base'}));p=patch.object(m,'_get_lora_roots',return_value=[str(self.root)]);p.start();self.addCleanup(p.stop);app=FastAPI();m._register(app);self.client=TestClient(app);self.url='/forge-promptlora-quickpick/info';self.q={'key':'characters','name':self.name}
 def info(self):
  r=self.client.get(self.url,params=self.q);self.assertEqual(r.status_code,200,r.text);return r.json()
 def save(self,**kwargs):
  data=dict(self.q,activation_text='новый trigger, red hair',preferred_weight=.75,negative_text='blur',notes='тест');data.update(kwargs);return self.client.post(self.url,json=data)
 def test_read(self):
  x=self.info();self.assertEqual(x['triggers'],['old trigger']);self.assertEqual(x['base_model'],'Example Model');self.assertEqual(x['tags'],[{'tag':'red hair','count':20},{'tag':'eyes','count':5}]);self.assertEqual(x['preview'],'image');self.assertEqual(x['dataset_size'],'42');self.assertEqual(x['file_size'],len(self.original));self.assertFalse(self.json.exists())
 def test_save_compatible_no_backup(self):
  self.json.write_text('{"unknown":123,"description":"preserve"}');before={x.name for x in self.dir.iterdir()};r=self.save();self.assertEqual(r.status_code,200,r.text);self.assertEqual(json.loads(self.json.read_text()),{'unknown':123,'description':'preserve','activation text':'новый trigger, red hair','preferred weight':.75,'negative text':'blur','notes':'тест'});self.assertEqual({x.name for x in self.dir.iterdir()},before);self.assertEqual(self.path.read_bytes(),self.original);self.assertEqual(self.info()['triggers'],['новый trigger','red hair']);self.assertEqual(self.client.get('/forge-promptlora-quickpick/prefweights').json()[self.name],.75)
 def test_empty_triggers_and_zero(self):
  self.sq.write_text('{"activation text":"fallback","preferred weight":0.9}');r=self.save(activation_text='',preferred_weight=0);self.assertEqual(r.status_code,200,r.text);x=self.info();self.assertEqual(x['triggers'],[]);self.assertEqual(x['preferred_weight'],0);self.assertEqual(self.client.get('/forge-promptlora-quickpick/prefweights').json()[self.name],0)
 def test_reset_weight(self):
  self.sq.write_text('{"preferred weight":0.9}');r=self.save(preferred_weight=None);self.assertEqual(r.status_code,200,r.text);self.assertIsNone(self.info()['preferred_weight']);self.assertNotIn(self.name,self.client.get('/forge-promptlora-quickpick/prefweights').json())
 def test_invalid_weight(self):
  self.assertEqual(self.save(preferred_weight=9).status_code,400);self.assertFalse(self.json.exists())
 def test_bad_json_preserved(self):
  self.json.write_text('{broken');self.assertEqual(self.save().status_code,500);self.assertEqual(self.json.read_text(),'{broken');self.assertFalse(list(self.dir.glob('*.tmp')))
 def test_traversal_and_missing(self):
  self.assertEqual(self.client.get(self.url,params={'key':'../','name':self.name}).status_code,404);self.assertEqual(self.client.get(self.url,params={'key':'characters','name':'../'+self.name}).status_code,400);self.assertEqual(self.client.get(self.url,params={'key':'characters','name':'absent'}).status_code,404)
 def test_exact_folder(self):
  other=self.root/'styles';other.mkdir();(other/self.path.name).write_bytes(self.original);(other/self.json.name).write_text('{"activation text":"other"}');self.assertEqual(self.save().status_code,200);self.assertEqual(json.loads((other/self.json.name).read_text())['activation text'],'other')
 def test_ambiguous_extensions(self):
  (self.dir/(self.name+'.pt')).write_bytes(b'other');self.assertEqual(self.client.get(self.url,params=self.q).status_code,409);self.assertEqual(self.save().status_code,409)
 def test_preview(self):
  r=self.client.get('/forge-promptlora-quickpick/info-preview',params=self.q);self.assertEqual(r.content,b'preview');self.preview.unlink();self.assertEqual(self.client.get('/forge-promptlora-quickpick/info-preview',params=self.q).status_code,404)
 def test_bad_header(self):
  self.path.write_bytes(struct.pack('<Q',2**40));self.assertEqual(self.info()['tags'],[])
 def test_symlink_sidecar_rejected(self):
  dest=self.root/'outside.json';dest.write_text('{}');self.json.symlink_to(dest);self.assertEqual(self.save().status_code,400);self.assertEqual(dest.read_text(),'{}')
if __name__=='__main__':unittest.main(verbosity=2)
