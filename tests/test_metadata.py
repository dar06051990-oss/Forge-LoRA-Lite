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
 def test_video_preview_and_range(self):
  video=self.dir/(self.name+'.preview.MP4')
  content=b'0123456789'*100
  video.write_bytes(content)
  base='/forge-promptlora-quickpick/'
  self.assertEqual(self.info()['preview'],'video')
  self.assertEqual(self.client.get(base+'preview-kind',params=self.q).json(),{'kind':'video'})
  r=self.client.get(base+'preview',params=dict(self.q,ext='auto'))
  self.assertEqual(r.status_code,200);self.assertEqual(r.headers['content-type'],'video/mp4');self.assertEqual(r.content,content)
  r=self.client.get(base+'preview',params=dict(self.q,ext='auto'),headers={'Range':'bytes=10-19'})
  self.assertEqual(r.status_code,206);self.assertEqual(r.content,content[10:20])
  self.assertEqual(self.client.get(base+'preview',params=dict(self.q,ext='image')).content,b'preview')
  self.assertEqual(self.client.get(base+'info-preview',params=self.q).headers['content-type'],'video/mp4')
  video.unlink()
  self.assertEqual(self.client.get(base+'preview-kind',params=self.q).json(),{'kind':'image'})
 def test_root_webm_and_exact_folder(self):
  base='/forge-promptlora-quickpick/'
  (self.root/self.path.name).write_bytes(self.original)
  (self.root/(self.name+'.WEBM')).write_bytes(b'root clip')
  rootq=dict(self.q,key='')
  r=self.client.get(base+'preview',params=dict(rootq,ext='auto'))
  self.assertEqual(r.headers['content-type'],'video/webm');self.assertEqual(r.content,b'root clip')
  self.assertEqual(self.client.get(base+'preview',params=dict(self.q,ext='auto')).content,b'preview')
  self.preview.unlink()
  self.assertEqual(self.client.get(base+'preview-kind',params=self.q).json(),{'kind':None})
  self.assertEqual(self.client.get(base+'preview',params=dict(self.q,ext='auto')).status_code,404)
  self.assertEqual(self.client.get(base+'preview',params=dict(self.q,name='../'+self.name,ext='auto')).status_code,400)
  self.assertEqual(self.client.get(base+'preview',params=dict(self.q,ext='unknown')).status_code,400)
 def preview_manifest(self, key='characters'):
  r=self.client.get('/forge-promptlora-quickpick/preview-manifest',params={'key':key})
  self.assertEqual(r.status_code,200,r.text);return r.json()
 def test_combined_catalog(self):
  with patch.object(m,'_merge',wraps=m._merge) as merge:
   r=self.client.get('/forge-promptlora-quickpick/catalog')
   self.assertEqual(r.status_code,200);self.assertEqual(merge.call_count,1)
  data=r.json();self.assertIn(self.name,data['folders']['characters']);self.assertEqual(data['triggers'][self.name],['old trigger'])
 def test_manifest_thumbnail_cache_and_invalidation(self):
  from PIL import Image
  import io
  cache=self.root/'cache'
  Image.effect_noise((1600,1200),80).convert('RGB').save(self.preview,format='PNG')
  original=self.preview.read_bytes()
  q=dict(self.q)
  with patch.object(m,'_THUMB_CACHE_DIR',str(cache)):
   with patch.object(m,'_scan_preview_folder',wraps=m._scan_preview_folder) as scan:
    first=self.preview_manifest()[self.name];q['v']=first['version']
    self.assertEqual(first['kind'],'image');self.assertEqual(set(first),{'kind','version'})
    with patch.object(m,'_make_thumbnail',wraps=m._make_thumbnail) as generate:
     r=self.client.get('/forge-promptlora-quickpick/thumbnail',params=q)
     self.assertEqual(r.status_code,200,r.text if r.status_code!=200 else '')
     self.assertEqual(r.headers['content-type'],'image/webp');self.assertIn('immutable',r.headers['cache-control'])
     with Image.open(io.BytesIO(r.content)) as im:
      self.assertEqual(im.size,(384,288));self.assertEqual(im.format,'WEBP')
     self.assertLess(len(r.content),len(original))
     self.assertEqual(self.client.get('/forge-promptlora-quickpick/thumbnail',params=q).content,r.content)
     self.assertEqual(generate.call_count,1)
     self.assertEqual(scan.call_count,1) # no repeated directory scan for each thumbnail
    self.assertEqual(self.preview.read_bytes(),original);self.assertEqual(self.path.read_bytes(),self.original)
    Image.new('RGB',(800,600),'blue').save(self.preview,format='PNG')
    self.assertEqual(self.client.get('/forge-promptlora-quickpick/thumbnail',params=q).status_code,409)
    changed=self.preview_manifest()[self.name]
    self.assertNotEqual(first['version'],changed['version'])
    q['v']=changed['version']
    new=self.client.get('/forge-promptlora-quickpick/thumbnail',params=q)
    self.assertEqual(new.status_code,200);self.assertNotEqual(new.content,r.content)
    self.assertEqual(self.client.get('/forge-promptlora-quickpick/thumbnail',params=dict(q,name='../escape')).status_code,400)
 def test_video_poster_and_folder_scan(self):
  from PIL import Image
  import io
  cache=self.root/'cache';Image.new('RGB',(800,1200),'green').save(self.preview,format='PNG')
  video=self.dir/(self.name+'.preview.MP4');video.write_bytes(b'dummy video')
  # Associated still is preferred; no process spawned.
  with patch.object(m,'_THUMB_CACHE_DIR',str(cache)),patch.object(m,'_video_frame') as extract:
   info=self.preview_manifest()[self.name];self.assertEqual(info['kind'],'video')
   q=dict(self.q,v=info['version'])
   r=self.client.get('/forge-promptlora-quickpick/thumbnail',params=q)
   self.assertEqual(r.status_code,200)
   with Image.open(io.BytesIO(r.content)) as im:self.assertEqual(im.size,(256,384))
   extract.assert_not_called()
   self.assertEqual(self.client.get('/forge-promptlora-quickpick/preview',params=dict(self.q,ext='auto')).content,b'dummy video')
   self.preview.unlink()
   # Video-only without a decoder: no corrupt cache, hover serves original.
   extract.return_value=None
   q['v']=self.preview_manifest()[self.name]['version']
   self.assertEqual(self.client.get('/forge-promptlora-quickpick/thumbnail',params=q).status_code,404)
   extract.assert_called_once()
   self.assertFalse(list(cache.glob('*.tmp')))
 def test_video_only_thumbnail(self):
  import shutil
  if not shutil.which('ffmpeg'):self.skipTest('ffmpeg not installed')
  from PIL import Image
  import io
  video=self.dir/(self.name+'.webm');video.write_bytes((root/'tests/fixture-preview.webm').read_bytes());self.preview.unlink()
  with patch.object(m,'_THUMB_CACHE_DIR',str(self.root/'cache')):
   info=self.preview_manifest()[self.name]
   r=self.client.get('/forge-promptlora-quickpick/thumbnail',params=dict(self.q,v=info['version']))
   self.assertEqual(r.status_code,200,r.text if r.status_code!=200 else '')
   with Image.open(io.BytesIO(r.content)) as im:self.assertLessEqual(max(im.size),384)
 def test_manifest_exact_folder_and_no_preview(self):
  self.preview.unlink()
  self.assertEqual(self.preview_manifest(),{})
  (self.root/self.path.name).write_bytes(self.original)
  (self.root/(self.name+'.WEBM')).write_bytes(b'root clip')
  self.assertEqual(self.preview_manifest('')[self.name]['kind'],'video')
  self.assertEqual(self.client.get('/forge-promptlora-quickpick/preview-manifest',params={'key':'../'}).status_code,404)
 def test_bad_header(self):
  self.path.write_bytes(struct.pack('<Q',2**40));self.assertEqual(self.info()['tags'],[])
 def test_symlink_sidecar_rejected(self):
  dest=self.root/'outside.json';dest.write_text('{}');self.json.symlink_to(dest);self.assertEqual(self.save().status_code,400);self.assertEqual(dest.read_text(),'{}')
if __name__=='__main__':unittest.main(verbosity=2)
