from pathlib import Path
from playwright.sync_api import sync_playwright
import json, os, io
from PIL import Image
source=Path(__file__).resolve().parents[1] / 'javascript/forge-lora-lite.js'
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),args=['--no-sandbox']);page=b.new_page(viewport={'width':1050,'height':900});page.set_default_timeout(5000);errors=[];page.on('pageerror',lambda e: errors.append(str(e)));saved=[]
 data={'name':'known','filename':'known.safetensors','folder':'models','file_size':1048576,'base_model':'Example','date_trained':'2026-10-10','dataset_size':'42','description':'<img src=x onerror=alert(1)>Friendly text','activation_text':'original trigger','triggers':['original trigger'],'preferred_weight':.6,'negative_text':'blur','notes':'notes','tags':[{'tag':'red hair','count':20},{'tag':'eyes','count':5}],'preview':None}
 def route(r):
  path=r.request.url.split('?')[0];end=path.rsplit('/',1)[-1]
  if end=='info':
   if r.request.method=='POST':
    v=r.request.post_data_json;saved.append(v);data.update({k:v[k] for k in ('activation_text','preferred_weight','negative_text','notes')});data['triggers']=[x.strip() for x in data['activation_text'].split(',') if x.strip()]
   r.fulfill(json=data)
  elif end=='list': r.fulfill(json={'models':['known','second','extra_long_model_name_for_alignment_testing_1234567890123456789012345678901234567890']})
  elif end=='triggers': r.fulfill(json={'known':data['triggers'],'second':['second trigger']})
  elif end=='prefweights': r.fulfill(json={'known':data['preferred_weight'],'second':.8})
  elif end=='preview':r.fulfill(status=404,body='')
  else:r.fulfill(status=404,body='')
 preview_video=Path(__file__).with_name('fixture-preview.webm').read_bytes()
 thumb=io.BytesIO();Image.new('RGB',(64,64),'navy').save(thumb,format='WEBP');thumb=thumb.getvalue()
 page.route('http://forge-test.invalid/forge-promptlora-quickpick/thumbnail?*',lambda r:r.fulfill(status=200,content_type='image/webp',body=thumb))
 page.route('http://forge-test.invalid/forge-promptlora-quickpick/preview?*',lambda r:r.fulfill(status=200,content_type='video/webm',body=preview_video) if 'name=second' in r.request.url else r.fulfill(status=404,body=''))
 page.route('http://forge-test.invalid/',lambda r:r.fulfill(status=200,content_type='text/html',body=host_html))
 host_html='''<html><head><base href="http://forge-test.invalid/"><style>body{background:#121722;color:#eee;font:14px Arial}textarea{background:#232832;color:#eee;width:90%;height:90px}button{color:#eee;background:#354151} .lqp-box{width:90%}</style></head><body><div id="txt2img_prompt_container"><div id="txt2img_prompt"><textarea>portrait, &lt;lora:known:0.6&gt;, original trigger</textarea></div><div id="txt2img_neg_prompt"><textarea>negative original</textarea></div><button id="txt2img_generate">Generate</button></div><div id="img2img_prompt_container"><div id="img2img_prompt"><textarea></textarea></div><button id="img2img_generate">Generate</button></div><script>window.gradioApp=()=>document;window.updateInput=e=>e.dispatchEvent(new Event('input',{bubbles:true}));</script></body></html>'''
 page.goto('http://forge-test.invalid/')
 page.evaluate('''data=>{window.saved=[];window.previewRequests=[];const store=new Map([['lqp-favorites',JSON.stringify(['models::known'])],['lqp-presets',JSON.stringify({'Existing preset':{items:[],ts:1}})],['lqp-last-folder','models'],['lqp:view','list'],['lqp:size','m']]);Object.defineProperty(window,'localStorage',{value:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k)}});window.fetch=async (url,opts={})=>{let end=String(url).split('?')[0].split('/').pop();let d={};if(end==='info'){if(opts.method==='POST'){let v=JSON.parse(opts.body);saved.push(v);for(const k of ['activation_text','preferred_weight','negative_text','notes'])data[k]=v[k];data.triggers=data.activation_text.split(',').map(s=>s.trim()).filter(Boolean);}d={...data};}else if(end==='catalog')d={folders:{'':['root model'],models:['known','second','extra_long_model_name_for_alignment_testing_1234567890123456789012345678901234567890'],big:Array.from({length:70},(_,i)=>'model_'+i)},triggers:{known:data.triggers,second:['second trigger']},prefs:{known:data.preferred_weight,second:.8}};else if(end==='triggers')d={known:data.triggers,second:['second trigger']};else if(end==='prefweights')d={known:data.preferred_weight,second:.8};else if(end==='preview-manifest'){previewRequests.push(String(url));d={known:{kind:'image',version:'known1'},second:{kind:'video',version:'second1'}};}return {ok:true,json:async()=>structuredClone(d)};}}''',data)
 page.add_script_tag(path=str(source));page.evaluate("document.dispatchEvent(new Event('DOMContentLoaded'))");page.wait_for_selector('#lora-quickpick .lqp-chip');assert page.locator('#lora-quickpick .lqp-label').inner_text()=='LoRA Lite';assert page.locator('#lora-quickpick-img2img .lqp-label').inner_text()=='LoRA Lite'
 # Reproduce Forge host CSS that hides native headers and footers in a compact viewport.
 page.add_style_tag(content='header, footer {display:none !important;}')
 page.set_viewport_size({'width':1050,'height':560})
 ta=page.locator('#txt2img_prompt textarea');original=ta.input_value();open_btn=page.locator('#lora-quickpick .lqp-chip [aria-label="LoRA information and settings"]');open_btn.click();dialog=page.locator('#pl-info-overlay');dialog.locator('[data-field=activation]').wait_for();assert dialog.get_by_text('Friendly text',exact=True).count()==1;assert dialog.locator('.pi-description img').count()==0
 assert dialog.get_by_role('button',name='Save',exact=True).is_visible()
 assert dialog.get_by_role('button',name='Cancel',exact=True).is_visible()
 assert dialog.locator('.pi-foot').evaluate('e=>{const r=e.getBoundingClientRect();return r.top>=0 && r.bottom<=innerHeight}')
 dialog.locator('.pi-body').evaluate('e=>e.scrollTop=e.scrollHeight')
 assert dialog.locator('.pi-foot').evaluate('e=>{const r=e.getBoundingClientRect();return r.top>=0 && r.bottom<=innerHeight}')
 assert dialog.locator('.pi-panel').evaluate('e=>getComputedStyle(e).backgroundColor')=='rgb(32, 36, 45)'
 assert dialog.get_by_text('1.00 MiB',exact=True).count()==1
 dialog.locator('.pi-tag').filter(has_text='red hair').click();assert dialog.locator('[data-field=activation]').input_value()=='original trigger, red hair'
 dialog.locator('.pi-tag').filter(has_text='red hair').click();assert dialog.locator('[data-field=activation]').input_value()=='original trigger'
 dialog.get_by_role('button',name='Generate',exact=True).click();assert set(dialog.locator('[data-field=random]').input_value().split(', '))=={'red hair','eyes'}
 dialog.locator('[data-field=activation]').fill('new trigger');dialog.locator('[data-field=weight]').fill('0');dialog.locator('[data-field=negative]').fill('new negative');dialog.locator('[data-field=notes]').fill('new notes');dialog.get_by_role('button',name='Save',exact=True).click();dialog.wait_for(state='detached');assert page.evaluate('saved.length===1 && saved[0].preferred_weight===0 && saved[0].activation_text==="new trigger"');assert ta.input_value()==original;assert page.locator('#txt2img_neg_prompt textarea').input_value()=='negative original'
 open_btn.click();dialog.locator('[data-field=activation]').wait_for();assert dialog.locator('[data-field=weight]').input_value()=='0';dialog.locator('[data-field=notes]').fill('do not save');dialog.get_by_role('button',name='Cancel').click();dialog.wait_for(state='detached');assert page.evaluate("saved.length===1")
 page.set_viewport_size({'width':1050,'height':900})
 # Use a light Gradio theme, and check a list item opens independently from selection.
 page.locator('#txt2img_prompt textarea').evaluate("e=>{e.style.color='#222';e.style.background='#fff'}");page.wait_for_function("getComputedStyle(document.getElementById('lora-quickpick')).getPropertyValue('--lqp-bg').trim()==='rgb(255, 255, 255)'")
 ta.fill('portrait');page.wait_for_function("!document.querySelector('#lora-quickpick .lqp-chip')");page.locator('#lora-quickpick .lqp-placeholder').click();page.locator('#lora-quickpick .lqp-folder').filter(has_text='models').click();page.locator('#lora-quickpick .lqp-item[data-name=known]').wait_for();assert page.evaluate("""()=>{const rows=[...document.querySelectorAll('#lora-quickpick .lqp-item[data-name]')];const positions=cls=>rows.map(r=>r.querySelector(cls).getBoundingClientRect().x);return rows.length===3&&['.lqp-info-btn','.star'].every(cls=>Math.max(...positions(cls))-Math.min(...positions(cls))<0.5)&&rows.every(r=>r.querySelector('.lqp-item-name').getBoundingClientRect().right<=r.querySelector('.lqp-info-btn').getBoundingClientRect().left)}""");page.locator('#lora-quickpick .lqp-item[data-name=known] [aria-label="LoRA information and settings"]').click();dialog.locator('[data-field=activation]').wait_for();assert dialog.locator('.pi-panel').evaluate('e=>getComputedStyle(e).backgroundColor')=='rgb(246, 247, 250)';assert ta.input_value()=='portrait';dialog.get_by_role('button',name='Cancel').click();dialog.wait_for(state='detached')
 if not page.locator('#lora-quickpick .lqp-menu').count():page.locator('#lora-quickpick .lqp-placeholder').click()
 page.locator('#lora-quickpick .lqp-folder').filter(has_text='models').click()
 page.locator('#lora-quickpick .lqp-item[data-name=known]').click();assert '<lora:known:1>' in ta.input_value() and 'new trigger' in ta.input_value(),ta.input_value()
 # The manager stays below the chip field, even when it grows and the page scrolls.
 assert page.locator('#lora-quickpick').get_attribute('data-lqp-version')=='1.0.3'
 menu=page.locator('#lora-quickpick .lqp-menu');row=page.locator('#lora-quickpick .lqp-item[data-name=known]')
 assert row.get_attribute('data-picked')=='selected'
 def assert_below(root_id):
  distance=page.locator('#'+root_id+' .lqp-menu').evaluate("""e=>{const box=e.closest('[id]').querySelector('.lqp-box');return e.getBoundingClientRect().top-box.getBoundingClientRect().bottom}""")
  assert abs(distance-6)<1,(root_id,distance)
 assert_below('lora-quickpick')
 page.locator('#lora-quickpick .lqp-box').evaluate("e=>e.style.height=(e.offsetHeight+180)+'px'")
 row.click()
 assert '<lora:known:' not in ta.input_value() and 'new trigger' not in ta.input_value()
 assert row.get_attribute('data-picked')=='none'
 page.wait_for_timeout(350)
 assert_below('lora-quickpick')
 row.click()
 assert '<lora:known:1>' in ta.input_value()
 assert row.get_attribute('aria-pressed')=='true'
 assert page.locator('#lora-quickpick .lqp-chip .lqp-w').first.inner_text()=='1.00'
 assert page.evaluate('window._lqpLastSelection.requestedWeight===1 && window._lqpLastSelection.appliedWeight===1')
 page.locator('#lora-quickpick .lqp-box').evaluate("e=>e.style.height=''")
 # Scroll the whole Forge page, not the manager list. Both rects must move together.
 page.evaluate("""()=>{const spacer=document.createElement('div');spacer.id='scroll-test-spacer';spacer.style.height='1800px';document.body.append(spacer);window.scrollTo(0,0)}""")
 assert_below('lora-quickpick')
 initial=menu.bounding_box()['y']
 page.evaluate('window.scrollTo(0,240)')
 page.wait_for_function('window.scrollY===240')
 assert_below('lora-quickpick')
 assert abs(menu.bounding_box()['y']-(initial-240))<1
 page.evaluate("window.scrollTo(0,0);document.getElementById('scroll-test-spacer').remove()")
 # Long list: toggle an item without rebuilding rows or resetting its scroll.
 page.locator('#lora-quickpick .lqp-folder').filter(has_text='big').click()
 pane=menu.locator('.lqp-list');pane.evaluate('e=>e.scrollTop=500')
 scrolled=pane.evaluate('e=>e.scrollTop')
 visible=pane.locator('.lqp-item[data-name]').nth(15)
 visible.evaluate('e=>e.click()')
 assert pane.evaluate('e=>e.scrollTop')==scrolled
 assert visible.get_attribute('data-picked')=='selected'
 visible.evaluate('e=>e.click()');assert visible.get_attribute('data-picked')=='none'
 page.locator('#lora-quickpick .lqp-folder').filter(has_text='models').click()
 # Grid thumbnails: a single folder manifest, no full video until hovered.
 page.locator('#lora-quickpick .lqp-modebar button[title=Grid]').click()
 tile=menu.locator('.lqp-tile[data-name=second]')
 tile.locator('img').wait_for(state='attached')
 page.wait_for_function("document.querySelector('#lora-quickpick .lqp-tile[data-name=second] img')?.complete")
 assert page.evaluate("previewRequests.filter(u=>u.includes('key=models')).length") == 1
 page.locator('#lora-quickpick .lqp-search').hover()
 assert tile.locator('video').count()==0
 tile.hover();tile.locator('video').wait_for(state='attached')
 assert tile.locator('video').evaluate('v=>v.muted&&v.loop&&v.playsInline')
 page.locator('#lora-quickpick .lqp-search').hover();assert tile.locator('video').count()==0
 before=ta.input_value();menu.locator('.lqp-tile[data-name=known]').click()
 assert '<lora:known:' not in ta.input_value()
 assert menu.locator('.lqp-tile[data-name=known]').get_attribute('data-picked')=='none'
 menu.locator('.lqp-tile[data-name=known]').click()
 assert '<lora:known:1>' in ta.input_value()
 before=ta.input_value()
 page.locator('#lora-quickpick .lqp-tile [aria-label="LoRA information and settings"]').first.click();dialog.locator('[data-field=activation]').wait_for();assert ta.input_value()==before;dialog.get_by_role('button',name='Cancel').click();dialog.wait_for(state='detached')
 menu.get_by_role('button',name='Close LoRA manager').click();menu.wait_for(state='detached')
 assert ta.input_value()==before
 page.locator('#lora-quickpick .lqp-box').evaluate("e=>e.dispatchEvent(new MouseEvent('mousedown',{bubbles:true}))")
 # Save folder on click without adding a model; restore it on every opening.
 page.locator('#lora-quickpick .lqp-folder').filter(has_text='★ Favorites').click()
 assert page.evaluate("localStorage.getItem('lqp-last-folder')==='★ Favorites'")
 menu.get_by_role('button',name='Close LoRA manager').click();menu.wait_for(state='detached')
 page.locator('#lora-quickpick .lqp-box').evaluate("e=>e.dispatchEvent(new MouseEvent('mousedown',{bubbles:true}))")
 assert page.locator('#lora-quickpick .lqp-folder.active').inner_text()=='★ Favorites'
 page.locator('#lora-quickpick .lqp-folder').filter(has_text='(root)').click()
 menu.get_by_role('button',name='Close LoRA manager').click();menu.wait_for(state='detached')
 page.locator('#lora-quickpick .lqp-box').evaluate("e=>e.dispatchEvent(new MouseEvent('mousedown',{bubbles:true}))")
 assert page.locator('#lora-quickpick .lqp-folder.active').inner_text()=='(root)'
 page.locator('#lora-quickpick .lqp-folder').filter(has_text='models').click()
 menu.get_by_role('button',name='Close LoRA manager').click();menu.wait_for(state='detached')
 page.locator('#lora-quickpick-img2img .lqp-box').evaluate("e=>e.dispatchEvent(new MouseEvent('mousedown',{bubbles:true}))")
 assert page.locator('#lora-quickpick-img2img .lqp-folder.active').inner_text()=='models'
 assert_below('lora-quickpick-img2img')
 # img2img chip opening.
 ta.click();page.locator('#img2img_prompt textarea').fill('<lora:second:0.8>');page.locator('#lora-quickpick-img2img .lqp-chip [aria-label="LoRA information and settings"]').click();dialog.locator('[data-field=activation]').wait_for();dialog.get_by_role('button',name='Cancel').click();dialog.wait_for(state='detached')
 assert page.evaluate("JSON.parse(localStorage.getItem('lqp-favorites')).includes('models::known') && !!JSON.parse(localStorage.getItem('lqp-presets'))['Existing preset']");assert not errors,errors
 b.close();print('PASS: aligned list actions for varied lengths, including a long name;  full extension browser mock — metadata dialog, safe description, tags, random prompt, save & cancel, new default weight 1, toggle model selection and highlight, row-anchored popup and page/list scroll, close control, thumbnail manifest and hover-only video, restored root/favorites/ordinary folder, bottom anchor in both tabs, live theme changes, both tabs.')
