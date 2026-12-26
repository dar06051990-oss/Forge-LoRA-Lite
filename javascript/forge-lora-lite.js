/* Forge LoRA Lite v1.0.3 — based on the maintained QuickPick fork. See LICENSE.md. */
(function () {
  const VERSION = "1.0.3";
  const EXT_ID = "lora-quickpick";
  const EXT_ID_IMG2IMG = "lora-quickpick-img2img";
  window._lqpGetSelected = window._lqpGetSelected || {};
  const WEIGHT_MIN = -4.0, WEIGHT_MAX = 4.0;
  const app = () => gradioApp();
  const qs = (sel, root = app()) => root.querySelector(sel);
  const qsa = (sel, root = app()) => root.querySelectorAll(sel);
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const State = { folders: {}, triggers: {}, prefs: {} };
  window._lqpState = State;
  const FAVORITES_FOLDER = "★ Favorites";
  const LS_KEYS = { favorites:"lqp-favorites", presets:"lqp-presets", lastFolder:"lqp-last-folder", searchAll:"lqp-scope-all" };

  function initialWeight(raw) {
    // Forge's default metadata weight 0 means no preferred weight for a NEW
    // insertion. Loading a prompt or preset does not normalize its weights.
    if (typeof raw !== "number" && (typeof raw !== "string" || !raw.trim())) return 1.0;
    const value = Number(raw);
    return Number.isFinite(value) && Math.abs(value) >= 0.005 ? clamp(value, WEIGHT_MIN, WEIGHT_MAX) : 1.0;
  }
  function catalogSelectionKey(selected,item){
    const base=normalizeLoraName(item.name);
    const full=normalizeLoraName(item.folder?`${item.folder}/${item.name}`:item.name);
    const keys=Array.from(selected.keys());
    return keys.find(n=>normalizeLoraName(n)===full)??keys.find(n=>normalizeLoraName(n)===base);
  }
  function catalogSelectionState(selected,item){
    const key=catalogSelectionKey(selected,item);
    if(key===undefined)return "none";
    return selected.get(key).on===false?"disabled":"selected";
  }
  // Both list and gallery click the same row: second click removes an active
  // model and its owned triggers. A manually disabled chip can be re-enabled.
  function selectCatalogLora(selected,item,preferred){
    const existing=catalogSelectionKey(selected,item);
    if(existing===undefined){
      selected.set(item.name,{w:initialWeight(preferred),on:true});
      return item.name;
    }
    const current=selected.get(existing);
    if(current.on!==false){
      selected.delete(existing);
      return existing;
    }
    current.on=true;
    if(current.editable!==false&&(!Number.isFinite(current.w)||Math.abs(current.w)<0.005))current.w=1.0;
    return existing;
  }
  function readLastFolder(){
    try { return localStorage.getItem(LS_KEYS.lastFolder); } catch(_) { return null; }
  }
  function saveLastFolder(folder){
    try { localStorage.setItem(LS_KEYS.lastFolder, folder); } catch(_) {}
  }
  function restoreFolder(folders, remembered, hasFavorites){
    // Empty string is a real root folder, not an absent preference.
    if (remembered !== null && folders.includes(remembered)) return remembered;
    if (hasFavorites) return FAVORITES_FOLDER;
    if (folders.includes("")) return "";
    return folders.find(f=>f!==FAVORITES_FOLDER) ?? FAVORITES_FOLDER;
  }
  function setStyleValue(node,key,value,important=""){
    if (node.style.getPropertyValue(key)!==value || node.style.getPropertyPriority(key)!==important)
      node.style.setProperty(key,value,important);
  }

  function el(tag, attrs = {}, ...children) {
    const e = document.createElement(tag);
    Object.entries(attrs).forEach(([k, v]) => {
      if (k === "class") e.className = v;
      else if (k === "style") Object.assign(e.style, v);
      else if (k === "dataset") Object.entries(v).forEach(([dk, dv]) => e.dataset[dk] = dv);
      else e.setAttribute(k, v);
    });
    for (const c of children) if (c != null) e.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    return e;
  }

  function ensureStyles() {
    if (document.getElementById("lqp-style")) return;
    const style = document.createElement("style"); style.id = "lqp-style";
    style.textContent = `
      #${EXT_ID}{
        --lqp-bg: var(--input-background-fill, var(--background-fill-secondary, #1f1f1f));
        --lqp-surface: var(--block-background-fill, var(--background-fill-primary, #141414));
        --lqp-text: var(--body-text-color, #ddd);
        --lqp-border: var(--border-color, var(--input-border-color, #444));
        --lqp-hover: rgba(255,255,255,.06);
        --lqp-hover: color-mix(in srgb, var(--lqp-text) 10%, transparent);
        --lqp-active: rgba(255,255,255,.1);
        --lqp-active: color-mix(in srgb, var(--lqp-text) 18%, transparent);
        --lqp-shadow: rgba(0,0,0,.35);
        --lqp-shadow: color-mix(in srgb, var(--lqp-text) 32%, transparent);
        --lqp-overlay: rgba(0,0,0,.45);
        --lqp-overlay: color-mix(in srgb, var(--lqp-bg) 58%, transparent);
        --lqp-overlay-strong: rgba(0,0,0,.6);
        --lqp-overlay-strong: color-mix(in srgb, var(--lqp-bg) 72%, transparent);
        grid-column:1 / -1 !important; width:100%; margin:.5rem 0 0 0; position:relative; display:block;
      }
      #${EXT_ID} .lqp-label{ font-size:.9rem; opacity:.85; margin:0 0 .25rem; }
      #${EXT_ID} .lqp-box{
        position: relative;
        overflow-anchor:none;
        min-height:38px; display:block;
        padding:.35rem .6rem .35rem .6rem;
        border:1px solid var(--lqp-border); border-radius:.65rem;
        background: var(--lqp-bg); color: var(--lqp-text); cursor:text;
      }
      #${EXT_ID} .lqp-placeholder{ opacity:.6; }
      #${EXT_ID} .lqp-box > .lqp-placeholder{ position:absolute; top:50%; left:.6rem; transform:translateY(-50%); }
      #${EXT_ID} .lqp-chip{ position:relative; display:inline-flex; align-items:center; gap:.35rem; margin:.175rem; vertical-align:middle; padding:.25rem .55rem; border:1px solid var(--lqp-border); border-radius:.75rem; background: var(--lqp-surface); }
      #${EXT_ID} .lqp-chip.off{ opacity:.45; filter:grayscale(.6); }
      #${EXT_ID} .lqp-w{ user-select:none; cursor:ew-resize; padding:0 .35rem; border:1px dashed var(--lqp-border); border-radius:.35rem; background: var(--lqp-bg); }
      #${EXT_ID} .lqp-weight-popover{ position:absolute; z-index:1002; top:calc(100% + .35rem); left:0; display:flex; align-items:center; gap:.45rem; min-width:190px; padding:.5rem .6rem; border:1px solid var(--lqp-border); border-radius:.55rem; background:var(--lqp-surface); box-shadow:0 8px 20px var(--lqp-shadow); }
      #${EXT_ID} .lqp-weight-popover input{ flex:1 1 auto; min-width:0; }
      #${EXT_ID} .lqp-weight-popover output{ min-width:3.3em; text-align:right; font-variant-numeric:tabular-nums; }
      #${EXT_ID} .lqp-x{ line-height:1; padding:0 .4rem; }
      #${EXT_ID} .lqp-spacer{ flex:1 1 auto; min-width:24px; }
      #${EXT_ID} .lqp-btn{ margin-left:.35rem; border:1px solid var(--lqp-border); border-radius:.55rem; background: var(--lqp-surface); color: var(--lqp-text); padding:.2rem .5rem; cursor:pointer; }
      #${EXT_ID} .lqp-info-btn{ position:relative; display:inline-flex; align-items:center; justify-content:center; width:1.5rem; height:1.5rem; padding:0; border:1px solid color-mix(in srgb, var(--lqp-border) 72%, var(--lqp-text) 18%); border-radius:999px; background:color-mix(in srgb, var(--lqp-bg) 88%, transparent) !important; color:var(--lqp-text); cursor:pointer; box-shadow:0 4px 14px var(--lqp-shadow); backdrop-filter:blur(6px); -webkit-backdrop-filter:blur(6px); }
      #${EXT_ID} .lqp-info-btn:hover{ background:color-mix(in srgb, var(--lqp-bg) 72%, var(--lqp-text) 8%) !important; }
      #${EXT_ID} .lqp-info-btn:focus-visible{ outline:2px solid color-mix(in srgb, var(--lqp-text) 70%, transparent); outline-offset:1px; }
      #${EXT_ID} .lqp-info-btn .lqp-info-ring{ position:absolute; inset:2px; border-radius:inherit; border:1px solid color-mix(in srgb, var(--lqp-text) 16%, transparent); pointer-events:none; }
      #${EXT_ID} .lqp-info-btn .lqp-info-glyph{ position:relative; font-size:.78rem; font-weight:800; line-height:1; transform:translateY(-.03rem); pointer-events:none; }
      #${EXT_ID} .lqp-tile-info{ position:absolute; top:6px; left:6px; z-index:3; }
      #${EXT_ID} .lqp-inline-info{ margin-left:.28rem; flex:0 0 auto; }
      #${EXT_ID} .lqp-copy-icon{ position:relative; display:inline-block; width:.78rem; height:.78rem; vertical-align:middle; }
      #${EXT_ID} .lqp-copy-icon::before, #${EXT_ID} .lqp-copy-icon::after{
        content:""; position:absolute; width:.52rem; height:.52rem; box-sizing:border-box;
        border:1.25px solid currentColor; border-radius:.16rem;
      }
      #${EXT_ID} .lqp-copy-icon::before{ left:0; bottom:0; }
      #${EXT_ID} .lqp-copy-icon::after{ right:0; top:0; background:var(--lqp-surface); }
      /* Top-right actions are floated so only the first chip row wraps around them. */
      #${EXT_ID} .lqp-actions{
        float:right; position:static; display:flex; gap:.35rem; align-items:center; z-index:2;
        margin:0 0 .25rem .35rem;
        background: transparent;
      }
      #${EXT_ID} .lqp-menu-anchor{ position:relative !important; display:block !important; width:100% !important; height:0 !important; min-height:0 !important; padding:0 !important; margin:0 !important; border:0 !important; overflow:visible !important; }
      #${EXT_ID} .lqp-menu{ position:absolute !important; z-index:1000; left:0 !important; right:0 !important; top:6px !important; bottom:auto !important; width:auto !important; height:min(520px,calc(100vh - 16px)) !important; max-height:min(520px,calc(100vh - 16px)) !important; border:1px solid var(--lqp-border); border-radius:.65rem; background: var(--lqp-bg); display:flex; overflow:hidden; box-shadow: 0 10px 28px var(--lqp-shadow); }
      #${EXT_ID} .lqp-left{ width:260px; border-right:1px solid var(--lqp-border); overflow:auto; background: var(--lqp-bg); }
      #${EXT_ID} .lqp-right{ flex:1 1 auto; min-width:0; min-height:0; display:flex; flex-direction:column; background: var(--lqp-bg); }
      #${EXT_ID} .lqp-menu{ box-sizing:border-box; overscroll-behavior:contain; }
      #${EXT_ID} .lqp-menu .lqp-top{ flex:0 0 auto; flex-wrap:wrap; min-width:0; }
      #${EXT_ID} .lqp-menu .lqp-search{ min-width:0; }
      #${EXT_ID} .lqp-menu .lqp-left{ flex:0 0 min(200px,32%); min-width:0; overscroll-behavior:contain; }
      #${EXT_ID} .lqp-menu :is(.lqp-list,.lqp-grid){ flex:1 1 auto; min-height:0; max-height:none !important; box-sizing:border-box; overscroll-behavior:contain; overflow-anchor:none; }
      #${EXT_ID} .lqp-menu [hidden]{ display:none !important; }
      #${EXT_ID} .lqp-top{ display:flex; gap:.4rem; padding:.4rem; border-bottom:1px solid var(--lqp-border); align-items:center; background: var(--lqp-bg); }
      #${EXT_ID} .lqp-search{ flex:1 1 auto; padding:.35rem .6rem; border:1px solid var(--lqp-border); border-radius:.5rem; background: var(--lqp-surface); color: var(--lqp-text); }
      #${EXT_ID} .lqp-all{ display:inline-flex; align-items:center; gap:.35rem; padding:.25rem .5rem; border:1px solid var(--lqp-border); border-radius:.5rem; background: var(--lqp-surface); }
      #${EXT_ID} .lqp-refresh{ padding:.35rem .6rem; border:1px solid var(--lqp-border); border-radius:.5rem; background: var(--lqp-surface); color: var(--lqp-text); cursor:pointer; }
      #${EXT_ID} .lqp-list{ overflow:auto; padding:.35rem; background: var(--lqp-bg); }
      #${EXT_ID} .lqp-item, #${EXT_ID} .lqp-folder{ display:flex; justify-content:space-between; align-items:center; width:100%; text-align:left; padding:.55rem .8rem; background:transparent; border:0; color:var(--lqp-text); cursor:pointer; }
      /* Keep the two actions in fixed columns, irrespective of the name length. */
      #${EXT_ID} .lqp-item[data-name]{ display:grid; grid-template-columns:minmax(0,1fr) 1.5rem 1.5rem; column-gap:.65rem; align-items:center; }
      #${EXT_ID} .lqp-item[data-name] > .lqp-item-name{ min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
      #${EXT_ID} .lqp-item[data-name] > .lqp-info-btn{ margin:0; justify-self:center; }
      #${EXT_ID} .lqp-item[data-name] > .star{ margin:0; width:100%; text-align:center; justify-self:center; }
      #${EXT_ID} .lqp-item:hover, #${EXT_ID} .lqp-folder:hover{ background: var(--lqp-hover); }
      #${EXT_ID} .lqp-folder.active{ background: var(--lqp-active); }
      #${EXT_ID} .lqp-menu{ --lqp-picked:#399df3; margin:0 !important; color:var(--lqp-text); }
      #${EXT_ID} .lqp-close-menu{ flex:0 0 auto; align-self:center; font-size:1.15rem; line-height:1; padding:.35rem .65rem; margin:0; }
      #${EXT_ID} .lqp-close-menu:hover{ background:var(--lqp-hover); }
      #${EXT_ID} .lqp-item[data-picked="selected"]{ background:color-mix(in srgb,var(--lqp-picked) 20%,var(--lqp-bg)) !important; box-shadow:inset 3px 0 var(--lqp-picked); border-radius:.35rem; }
      #${EXT_ID} .lqp-item[data-picked="disabled"]{ box-shadow:inset 3px 0 var(--lqp-border); opacity:.75; }
      #${EXT_ID} .lqp-tile[data-picked="selected"]{ outline:2px solid var(--lqp-picked); outline-offset:-2px; }
      #${EXT_ID} .lqp-tile[data-picked="selected"]::after{ content:"✓"; position:absolute; z-index:4; top:5px; left:50%; transform:translateX(-50%); background:var(--lqp-picked); color:#071827; border-radius:50%; width:1.35rem; height:1.35rem; display:grid; place-items:center; font-weight:800; pointer-events:none; }
      #${EXT_ID} .lqp-tile[data-picked="selected"] .lqp-tile__caption{ background:color-mix(in srgb,var(--lqp-picked) 35%,var(--lqp-bg)) !important; }
      #${EXT_ID} .lqp-tile[data-picked="disabled"]{ outline:2px dashed var(--lqp-border); outline-offset:-2px; }
      #${EXT_ID} .lqp-video-mark{ position:absolute; inset:auto 0 2.9rem; z-index:2; margin:auto; width:1.7rem; height:1.7rem; display:grid; place-items:center; border-radius:50%; background:rgba(0,0,0,.7); color:#fff; font-size:.8rem; pointer-events:none; }
      #${EXT_ID} .star{ margin-left:.6rem; cursor:pointer; opacity:.9; }
      /* Presets menu (solid) */
      #${EXT_ID} .lqp-preset-menu{ position:absolute; z-index:1001; right:0; top: calc(100% + 6px); min-width:240px; border:1px solid var(--lqp-border); border-radius:.65rem; background: var(--lqp-bg) !important; box-shadow: 0 10px 28px var(--lqp-shadow); overflow:hidden; }
      #${EXT_ID} .lqp-preset-menu .hdr{ display:flex; align-items:center; justify-content:space-between; padding:.4rem .6rem; border-bottom:1px solid var(--lqp-border); background: var(--lqp-bg) !important; }
      #${EXT_ID} .lqp-preset-menu .list{ max-height:320px; overflow:auto; padding:.25rem; background: var(--lqp-bg) !important; }
      #${EXT_ID} .lqp-preset-menu .row{ display:flex; align-items:center; justify-content:space-between; padding:.4rem .5rem; }
      #${EXT_ID} .lqp-preset-menu .row:hover{ background: var(--lqp-hover); }
      #${EXT_ID} .lqp-context-menu{
        position:fixed; z-index:1005; min-width:84px; padding:2px;
        border:1px solid var(--lqp-border); border-radius:.4rem;
        background:var(--lqp-bg) !important; opacity:1; box-shadow:0 8px 18px rgba(0,0,0,.5);
      }
      #${EXT_ID} .lqp-context-menu button{
        display:block; width:100%; padding:.24rem .42rem; border:0; border-radius:.25rem;
        text-align:left; font-size:.85rem; color:var(--lqp-text); background:transparent; cursor:pointer;
      }
      #${EXT_ID} .lqp-context-menu button:hover{ background:var(--lqp-hover); }
      #${EXT_ID} .lqp-context-menu .lqp-danger{ color:#ff9b9b; }
      #${EXT_ID} .lqp-confirm-overlay{
        position:fixed; inset:0; z-index:1006; display:flex; align-items:center; justify-content:center;
        background:rgba(0,0,0,.55);
      }
      #${EXT_ID} .lqp-confirm-dialog{
        width:min(320px, calc(100vw - 32px)); padding:.85rem; border:1px solid var(--lqp-border);
        border-radius:.55rem; background:var(--lqp-bg); color:var(--lqp-text); box-shadow:0 12px 30px rgba(0,0,0,.6);
      }
      #${EXT_ID} .lqp-confirm-actions{ display:flex; justify-content:flex-end; gap:.45rem; margin-top:.8rem; }
      #${EXT_ID} .lqp-confirm-actions button{ padding:.3rem .65rem; border:1px solid var(--lqp-border); border-radius:.35rem; color:var(--lqp-text); background:var(--lqp-bg); cursor:pointer; }
      #${EXT_ID} .lqp-confirm-actions .lqp-confirm-yes{ background:#8b3030; border-color:#b74b4b; }
      #${EXT_ID} .lqp-move-dialog{ max-height:min(500px, calc(100vh - 32px)); display:flex; flex-direction:column; }
      #${EXT_ID} .lqp-move-title{ margin-bottom:.55rem; }
      #${EXT_ID} .lqp-move-list{ overflow:auto; border:1px solid var(--lqp-border); border-radius:.35rem; }
      #${EXT_ID} .lqp-move-list button{ display:block; width:100%; padding:.38rem .5rem; border:0; text-align:left; color:var(--lqp-text); background:transparent; cursor:pointer; }
      #${EXT_ID} .lqp-move-list button:hover{ background:var(--lqp-hover); }
      #${EXT_ID} .lqp-move-list button:disabled{ opacity:.45; cursor:default; }
      @media (max-width: 1200px){ #${EXT_ID} .lqp-left{ width:220px; } }
      /* Some mobile browsers request a desktop-width page; primary touch input is the reliable signal. */
      @media (max-width: 600px), (pointer: coarse){
        #${EXT_ID} .lqp-box{ padding-right:.4rem; }
        #${EXT_ID} .lqp-actions{ gap:.18rem; margin-left:.2rem; }
        #${EXT_ID} .lqp-actions .lqp-btn{ padding:.16rem .3rem; }
        #${EXT_ID} .lqp-w{ cursor:pointer; min-height:1.65rem; display:inline-flex; align-items:center; }
        #${EXT_ID} .lqp-weight-popover{ position:fixed; left:20px; right:20px; min-width:0; box-sizing:border-box; }
        #${EXT_ID} .lqp-menu{ height:min(70vh, 520px) !important; max-height:70vh !important; }
        #${EXT_ID} .lqp-left{ width:76px !important; flex:0 0 76px; }
        #${EXT_ID} .lqp-folder{ padding:.55rem .35rem; white-space:normal; overflow-wrap:anywhere; }
        #${EXT_ID} .lqp-top{ flex-wrap:wrap; align-items:center; }
        #${EXT_ID} .lqp-search{ flex:1 1 145px; min-width:0; }
        #${EXT_ID} .lqp-all{ flex:0 1 auto; white-space:nowrap; }
        #${EXT_ID} .lqp-refresh{ flex:0 0 auto; }
        #${EXT_ID} .lqp-modebar{ order:3; flex:1 1 100%; flex-wrap:wrap; }
        #${EXT_ID} .lqp-size-btn{ display:none; }
      }
    `;
    document.head.appendChild(style);
    try{
      if(!document.getElementById('lqp-style-img2img')){
        const s2=document.createElement('style'); s2.id='lqp-style-img2img';
        s2.textContent = style.textContent.replaceAll('#'+EXT_ID, '#'+EXT_ID_IMG2IMG);
        document.head.appendChild(s2);
      }
    }catch(_){}
  }

  function readFavorites(){ try{ return JSON.parse(localStorage.getItem(LS_KEYS.favorites) || "[]"); }catch{ return []; } }
  function writeFavorites(arr){ localStorage.setItem(LS_KEYS.favorites, JSON.stringify(arr||[])); }

  // --- shared favorites for txt2img and img2img ---
  let FavoritesRef = null;
  function getFavorites(){
    if (!Array.isArray(FavoritesRef)) FavoritesRef = readFavorites();
    return FavoritesRef;
  }
  function syncFavorites(){
    writeFavorites(FavoritesRef || []);
  }
  // ---------------------------------------------

  function readPresets(){ try{ return JSON.parse(localStorage.getItem(LS_KEYS.presets) || "{}"); }catch{ return {}; } }
  function writePresets(obj){ localStorage.setItem(LS_KEYS.presets, JSON.stringify(obj||{})); }

  const previewRevision=Date.now();
  let catalogRevision=0;
  async function fetchJSON(url,strict=false){try{const r=await fetch(url,{cache:"no-store"});if(!r.ok)throw Error('HTTP '+r.status);const data=await r.json();if(!data||typeof data!=='object'||Array.isArray(data))throw Error('Invalid catalog');return data;}catch(e){if(strict)throw e;return {};}}

  async function copyText(text){
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      try {
        await navigator.clipboard.writeText(text);
        return;
      } catch(_){}
    }

    const textarea = el("textarea", { readonly:"readonly", "aria-hidden":"true" });
    textarea.value = text;
    Object.assign(textarea.style, { position:"fixed", left:"-9999px", top:"0", opacity:"0" });
    document.body.appendChild(textarea);
    textarea.select();
    const copied = document.execCommand("copy");
    textarea.remove();
    if (!copied) throw new Error("Clipboard copy failed");
  }

  function hashString(value){
    let h = 2166136261 >>> 0;
    for(const ch of String(value || "")){
      h ^= ch.charCodeAt(0);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
  }

  const TAG_SWATCHES = [
    {bg:'#3c66d6', border:'#6c92f0'},
    {bg:'#2f8bbb', border:'#63afdc'},
    {bg:'#8458d1', border:'#a683ea'},
    {bg:'#c55d2f', border:'#e48b5e'},
    {bg:'#4b9a4b', border:'#78c278'},
    {bg:'#b4529a', border:'#d884be'},
    {bg:'#b48b1f', border:'#d9b754'},
    {bg:'#2d9b8e', border:'#64c7ba'},
    {bg:'#c24a58', border:'#df7d89'},
    {bg:'#556c7f', border:'#879aac'},
    {bg:'#9d5bb4', border:'#c48ad6'},
    {bg:'#4d78b8', border:'#7ca0d8'}
  ];

  function tagSwatch(tag, index, dark){
    const sw = TAG_SWATCHES[(hashString(tag) + index) % TAG_SWATCHES.length];
    return { ...sw, text:'#ffffff', countBg: dark ? 'rgba(8,14,22,.24)' : 'rgba(255,255,255,.24)' };
  }

  function applyTagSwatch(button, tag, index, dark){
    const sw = tagSwatch(tag, index, dark);
    button.style.setProperty('--pi-tag-bg', sw.bg);
    button.style.setProperty('--pi-tag-border', sw.border);
    button.style.setProperty('--pi-tag-text', sw.text);
    button.style.setProperty('--pi-tag-count-bg', sw.countBg);
  }

  function createInfoButton(extraClass=''){
    const attrs = { type:'button', class:`lqp-info-btn${extraClass ? ' ' + extraClass : ''}`, title:'LoRA information and settings', 'aria-label':'LoRA information and settings' };
    const btn = el('button', attrs);
    btn.append(el('span',{class:'lqp-info-ring','aria-hidden':'true'}), el('span',{class:'lqp-info-glyph','aria-hidden':'true'}, 'i'));
    return btn;
  }

  // Open Forge's existing metadata editor, so QuickPick and the LoRA page
  // always edit the same user metadata and use the native save workflow.
  function normalizeLoraName(value){
    return String(value || "").replace(/\\/g, "/").replace(/\.(safetensors|ckpt|pt|bin)$/i, "").trim().toLowerCase();
  }

  function findNativeLoraCard(tabname, name, folder){
    const wanted = new Set([
      normalizeLoraName(name),
      normalizeLoraName(folder ? `${folder}/${name}` : name),
    ]);
    const cards = qsa(`#${tabname}_lora_cards .card[data-name], #${tabname}_lora_pane .card[data-name]`);
    return Array.from(cards).find(card => {
      const cardName = normalizeLoraName(card.dataset.name);
      return wanted.has(cardName) || Array.from(wanted).some(v => cardName.endsWith(`/${v}`));
    }) || null;
  }

  function refreshAfterNativeLoraSave(tabname, onSaved){
    const editor = qs(`#${tabname}_lora_edit_user_metadata`);
    const saveButton = editor && Array.from(editor.querySelectorAll("button")).find(button => button.textContent.trim() === "Save");
    if (!saveButton || typeof onSaved !== "function") return;

    // Forge closes its popup only after its asynchronous save handler finishes.
    // Watching that transition avoids reading the old sidecar JSON too early.
    const onClick = () => {
      saveButton.removeEventListener("click", onClick);
      const popup = editor.closest(".global-popup") || qs(".global-popup");
      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        observer?.disconnect();
        onSaved();
      };
      const isClosed = () => !popup || popup.style.display === "none";
      const observer = popup ? new MutationObserver(() => { if (isClosed()) finish(); }) : null;
      if (observer) observer.observe(popup, { attributes:true, attributeFilter:["style"] });
      if (isClosed()) finish();
      // Fallback for Forge themes that close the popup without changing its style.
      setTimeout(finish, 3000);
    };
    saveButton.addEventListener("click", onClick);
  }

  function openNativeLoraEditor(tabname, name, folder, onSaved){
    const card = findNativeLoraCard(tabname, name, folder);
    const editButton = card && card.querySelector('.edit-button[onclick*="extraNetworksEditUserMetadata"], .edit-user-metadata');
    if (editButton){
      editButton.click();
      refreshAfterNativeLoraSave(tabname, onSaved);
      return true;
    }

    if (typeof window.extraNetworksEditUserMetadata !== "function") return false;
    const cardName = card?.dataset.name || (folder ? `${folder}/${name}` : name);
    const fakeCard = el("div", { dataset: { name: cardName } });
    const fakeActions = el("div");
    const fakeTarget = el("button");
    fakeCard.append(fakeActions);
    fakeActions.append(fakeTarget);
    try{
      window.extraNetworksEditUserMetadata({ target:fakeTarget, stopPropagation(){}, preventDefault(){} }, tabname, "lora");
      refreshAfterNativeLoraSave(tabname, onSaved);
      return true;
    }catch(_){ return false; }
  }

/* Prompt-first synchronization, independent of the catalog. */
const PL_NUM = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
const plNumber = x => PL_NUM.test(String(x).trim()) && Number.isFinite(Number(x));
function plParse(text) {
  const out=[];
  for(const m of String(text).matchAll(/<lora:([^<>\r\n]+)>/g)) {
    const parts=m[1].split(':'), name=parts.shift();
    if(!name.trim()) continue;
    const positional=[], named=Object.create(null);
    parts.forEach((v,i)=>{const a=v.split('=');if(a.length===2)named[a[0]]=i;else positional.push(i);});
    const te=named.te??positional[0], unet=named.unet??positional[1];
    const editable=positional.length<=2 && parts.every(v=>plNumber(v)||(/^(te|unet)=/.test(v)&&plNumber(v.split('=')[1]))) && new Set(parts.filter(v=>v.includes('=')).map(v=>v.split('=')[0])).size===parts.filter(v=>v.includes('=')).length;
    const weight=i=>i===undefined?1:Number(parts[i].includes('=')?parts[i].split('=')[1]:parts[i]);
    out.push({name,parts,raw:m[0],start:m.index,end:m.index+m[0].length,te,unet,editable,w:weight(te),unetWeight:unet===undefined?weight(te):weight(unet)});
  }
  return out;
}
function plWeight(t,w,axis='te') {
  if(!t.editable||!plNumber(w))return t.raw;
  const p=t.parts.slice(), v=String(Number(w)), i=axis==='unet'?t.unet:t.te;
  if(i===undefined) { if(axis==='unet')p.push('unet='+v);else if(!p.length)p.push(v);else p.unshift(v); }
  else p[i]=p[i].includes('=')?p[i].split('=')[0]+'='+v:v;
  return '<lora:'+t.name+':'+p.join(':')+'>';
}
// Match complete, consecutive trigger fields after the tag. Never search
// arbitrary prose or substrings elsewhere in the prompt.
const plWord = s => String(s).trim().replace(/\s+/g,' ').toLowerCase();
function plTriggerFields(text,t,words,ownedSuffix='') {
  const known=new Set([...words,...ownedSuffix.split(',')].map(plWord).filter(Boolean));
  const fields=[];let end=t.end;
  while(known.size && end<text.length){
    const rest=text.slice(end),sep=rest.match(fields.length?/^[ \t]*,[ \t]*/:/^(?:[ \t]*,[ \t]*|[ \t]+)/);
    if(!sep)break;
    const field=rest.slice(sep[0].length).match(/^[^,\r\n<>]+/);
    if(!field)break;
    const key=plWord(field[0]);if(!known.has(key))break;
    const next=end+sep[0].length+field[0].length;
    fields.push({key,start:end,end:next,word:field[0].trim()});end=next;
  }
  return fields;
}
function plRemove(text,t,fields=[],protectedWords=new Set()) {
  let a=t.start,b=fields.length?fields.at(-1).end:t.end;
  const kept=fields.filter(f=>protectedWords.has(f.key));
  if(kept.length)return {start:a,end:b,replacement:kept.map(f=>f.word).join(', ')};
  const left=text.slice(0,a),right=text.slice(b),next=right.match(/^[ \t]*,[ \t]*/),prev=left.match(/[ \t]*,[ \t]*$/);
  if(next&&(!left.trim()||prev))b+=next[0].length;
  else if(prev)a-=prev[0].length;
  else if(next)b+=next[0].length;
  return {start:a,end:b,replacement:''};
}
function plInsert(text,caret,raw,triggers=[]) {
  let pos=Math.max(0,Math.min(text.length,Number.isInteger(caret)?caret:text.length));
  for(const t of plParse(text))if(t.start<pos&&pos<t.end)pos=t.end;
  const a=text.slice(0,pos),b=text.slice(pos);
  const existing=new Set(text.split(/[,\n]/).map(s=>s.trim().toLowerCase()));
  const words=triggers.map(x=>String(x).trim()).filter(x=>{const k=x.toLowerCase();if(!k||existing.has(k))return false;existing.add(k);return true;});
  const suffix=words.length?', '+words.join(', '):'';
  const lead=a.trim()?(/[,\s]$/.test(a)?(/,$/.test(a)?' ':''):', '):'';
  const trail=b.trim()?(/^\s*,/.test(b)?'':', '):'';
  const chunk=lead+raw+suffix+trail;
  return {text:a+chunk+b,caret:pos+chunk.length,suffix};
}
function plApplyEdits(text,edits,caret){
  // Descending positions: earlier offsets remain valid. Adjacent deletions may
  // share a separator, so clip overlapping deletion ranges rather than eat text.
  let last=text.length+1;
  for(const e of edits.sort((a,b)=>b.start-a.start)){
    const end=Math.min(e.end,last);if(end<e.start)continue;
    const delta=e.replacement.length-(end-e.start);
    if(caret>=end)caret+=delta;else if(caret>e.start)caret=e.start+e.replacement.length;
    text=text.slice(0,e.start)+e.replacement+text.slice(end);last=e.start;
  }
  return {text,caret};
}
function plGroups(text){const groups=new Map();for(const t of plParse(text)){if(!groups.has(t.name))groups.set(t.name,[]);groups.get(t.name).push(t);}return groups;}
function plRead(text){const items=new Map();for(const [name,tags] of plGroups(text)){const t=tags[0];items.set(name,{w:Number.isFinite(t.w)?t.w:1,on:true,editable:tags.every(x=>x.editable),unet:t.unetWeight,dual:t.unet!==undefined||t.parts.some(p=>p.startsWith('te=')),count:tags.length,raws:tags.map(x=>x.raw)});}return items;}
function plSnapshot(selected){return new Map(Array.from(selected,([k,v])=>[k,{...v,raws:v.raws?.slice()}]));}
function plReconcile(text,selected,previous,caret,triggersFor,owned){
  const groups=plGroups(text),edits=[];
  // Retain a shared trigger if another active LoRA still needs it.
  const protectedWords=new Set();
  for(const name of groups.keys()){
    const old=previous.get(name),cur=selected.get(name);
    if(!old||(cur&&cur.on!==false))for(const word of triggersFor(name))protectedWords.add(plWord(word));
  }

  for(const [name,tags] of groups){
    const old=previous.get(name),cur=selected.get(name);
    // Only explicit changes by the UI are allowed to edit the actual prompt.
    if(!old)continue;
    if(!cur||cur.on===false){
      if(cur){cur.raws=tags.map(t=>t.raw);cur.editable=tags.every(t=>t.editable);}
      // The tag is parsed from current text, so weight changes cannot break
      // trigger removal. Also recognize adjacent metadata triggers in pasted prompts.
      for(const t of tags){
        const fields=plTriggerFields(text,t,triggersFor(name),owned.get(name)||'');
        edits.push(plRemove(text,t,fields,protectedWords));
      }
      owned.delete(name);
    }else if(cur.w!==old.w||cur.unet!==old.unet){
      for(const t of tags){let replacement=t.raw;if(cur.w!==old.w)replacement=plWeight(t,cur.w);if(cur.unet!==old.unet){const rt=plParse(replacement)[0];if(rt)replacement=plWeight(rt,cur.unet,'unet');}if(replacement!==t.raw)edits.push({start:t.start,end:t.end,replacement});}
    }
  }
  let result=plApplyEdits(text,edits,caret);text=result.text;caret=result.caret;
  for(const [name,cur] of selected){
    if(!cur||cur.on===false||groups.has(name))continue;
    const old=previous.get(name);
    if(old&&old.on!==false)continue; // do not resurrect manually deleted tags
    if(!name||/[:<>\r\n]/.test(name))continue;
    let raws=cur.raws?.length?cur.raws:[`<lora:${name}:${plNumber(cur.w)?Number(cur.w):1}>`];
    if(old&&cur.w!==old.w)raws=raws.map(raw=>{const t=plParse(raw)[0];return t?plWeight(t,cur.w):raw;});
    let suffix='';
    raws.forEach((raw,i)=>{const r=plInsert(text,caret,raw,i===raws.length-1?triggersFor(name):[]);text=r.text;caret=r.caret;suffix=r.suffix;});
    if(suffix&&raws.length===1)owned.set(name,suffix);
  }
  return {text,caret};
}
if(typeof module!=='undefined'&&module.exports)module.exports={plParse,plWeight,plTriggerFields,plRemove,plInsert,plApplyEdits,plGroups,plRead,plSnapshot,plReconcile,initialWeight,selectCatalogLora,catalogSelectionState,restoreFolder};


  // LoRA Lite metadata editor, independent from Forge's native LoRA page.
  let infoDialog = null;
  async function openLoraInfo(item, wrapper, onSaved) {
    if(infoDialog) infoDialog.close();
    if(infoDialog)return; // A save already in flight must finish first.
    const life = new AbortController();
    const query = new URLSearchParams({key:item.folder || '',name:item.name});
    const endpoint = '/forge-promptlora-quickpick/info';
    const previousFocus = document.activeElement;
    let dark=true;
    function infoPalette(){
      const source=getComputedStyle(wrapper);
      const rgb=(source.getPropertyValue('--lqp-text')||source.color).match(/\d+(?:\.\d+)?/g)?.slice(0,3).map(Number);
      dark=!rgb||.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2]>140;
      const palette=dark?{bg:'#20242d',field:'#161a22',text:'#f0f2f6',muted:'#b2bdcc',border:'#465267',accent:'#397ac9'}:{bg:'#f6f7fa',field:'#fff',text:'#182234',muted:'#526078',border:'#bac5d3',accent:'#2466b2'};
      // Use Forge colors when Gradio supplies theme variables. Keep the
      // neutral fallback for hosts without theme variables.
      if(source.getPropertyValue('--body-text-color').trim()){
        const bg=source.getPropertyValue('--lqp-bg').trim(),text=source.getPropertyValue('--lqp-text').trim(),border=source.getPropertyValue('--lqp-border').trim();
        if(bg){palette.field=bg;palette.bg=bg;}
        if(text){palette.text=text;palette.muted=text;}
        if(border)palette.border=border;
      }
      return palette;
    }
    if(!document.getElementById('pl-info-css')) {
      const css=el('style',{id:'pl-info-css'});
      css.textContent=`#pl-info-overlay{position:fixed;inset:0;z-index:2147483000;background:rgba(0,0,0,.62);display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;font-family:inherit;font-size:13px;color:var(--pi-text)}
      #pl-info-overlay *{box-sizing:border-box} #pl-info-overlay .pi-panel{width:min(850px,100%);max-height:min(92vh,100%);display:flex;flex-direction:column;background:var(--pi-bg)!important;color:var(--pi-text)!important;border:1px solid var(--pi-border);border-radius:10px;overflow:hidden;box-shadow:0 12px 40px #0006;opacity:1!important}
      #pl-info-overlay .pi-head,#pl-info-overlay .pi-foot{display:flex;align-items:center;gap:8px;padding:12px 16px;flex-shrink:0} #pl-info-overlay .pi-head{border-bottom:1px solid var(--pi-border)} #pl-info-overlay .pi-foot{border-top:1px solid var(--pi-border);justify-content:flex-end;flex-wrap:wrap}
      #pl-info-overlay .pi-title{font-size:17px;font-weight:650;flex:1;min-width:0;overflow-wrap:anywhere} #pl-info-overlay .pi-body{flex:1 1 auto;padding:16px;overflow:auto;min-height:0;display:grid;gap:14px}
      #pl-info-overlay .pi-summary{display:grid;grid-template-columns:minmax(0,1fr) minmax(120px,220px);gap:16px;align-items:start} #pl-info-overlay .pi-preview{width:100%;height:265px;object-fit:contain;background:var(--pi-field);border:1px solid var(--pi-border);border-radius:7px;display:grid;place-items:center;overflow:hidden}
      #pl-info-overlay .pi-meta{display:grid;grid-template-columns:minmax(95px,36%) minmax(0,1fr);margin:0} #pl-info-overlay .pi-meta>*{padding:6px;border-bottom:1px solid var(--pi-border);overflow-wrap:anywhere;white-space:pre-wrap} #pl-info-overlay .pi-meta dt{color:var(--pi-muted)} #pl-info-overlay .pi-meta dd{margin:0}
      #pl-info-overlay .pi-label{display:flex;flex-direction:column;gap:5px;min-width:0;color:var(--pi-muted)} #pl-info-overlay input,#pl-info-overlay textarea,#pl-info-overlay .pi-description{width:100%;padding:8px;border:1px solid var(--pi-border);border-radius:5px;background:var(--pi-field)!important;color:var(--pi-text)!important;font:inherit;min-width:0} #pl-info-overlay textarea{resize:vertical;min-height:64px} #pl-info-overlay .pi-description{white-space:pre-wrap;overflow-wrap:anywhere;max-height:140px;overflow:auto}
      #pl-info-overlay button{border:1px solid var(--pi-border);border-radius:5px;background:var(--pi-field)!important;color:var(--pi-text)!important;font:inherit;padding:6px 12px;cursor:pointer;min-height:30px} #pl-info-overlay button.pi-primary{background:var(--pi-accent)!important;color:white!important;border-color:var(--pi-accent)} #pl-info-overlay button:disabled{opacity:.5;cursor:default}
      #pl-info-overlay .pi-tags{display:flex;gap:6px;flex-wrap:wrap;max-height:150px;overflow:auto;padding:2px} #pl-info-overlay .pi-tag{--pi-tag-bg:#365892;--pi-tag-border:#5d83c7;--pi-tag-text:#fff;--pi-tag-count-bg:rgba(0,0,0,.2);display:inline-flex;align-items:center;gap:6px;min-height:26px;padding:3px 6px 3px 8px;border-radius:6px!important;border:1px solid var(--pi-tag-border)!important;background:var(--pi-tag-bg)!important;color:var(--pi-tag-text)!important;box-shadow:inset 0 1px 0 rgba(255,255,255,.10);overflow-wrap:anywhere;max-width:100%} #pl-info-overlay .pi-tag .pi-tag-label{line-height:1.12;overflow-wrap:anywhere} #pl-info-overlay .pi-tag .pi-tag-count{display:inline-flex;align-items:center;justify-content:center;min-width:1.7em;padding:1px 5px;border-radius:4px;background:var(--pi-tag-count-bg);color:inherit;font-size:11px;font-weight:700;line-height:1.1} #pl-info-overlay .pi-tag[aria-pressed=true]{box-shadow:0 0 0 2px color-mix(in srgb, var(--pi-tag-text) 38%, transparent), inset 0 1px 0 rgba(255,255,255,.18);transform:translateY(-1px);filter:saturate(1.08) brightness(1.03)} #pl-info-overlay .pi-tag[aria-pressed=true] .pi-tag-count{background:color-mix(in srgb, var(--pi-tag-text) 18%, transparent)} #pl-info-overlay .pi-status{flex:1;min-width:100px;overflow-wrap:anywhere;color:var(--pi-muted)}
      #pl-info-overlay .pi-random{display:flex;gap:6px;align-items:center} @media(max-width:600px){#pl-info-overlay .pi-summary{grid-template-columns:1fr} #pl-info-overlay .pi-preview{height:200px} #pl-info-overlay .pi-body{padding:10px}}`;
      document.head.append(css);
    }
    const overlay=el('div',{id:'pl-info-overlay'});
    function refreshInfoTheme(){for(const [k,v] of Object.entries(infoPalette()))setStyleValue(overlay,'--pi-'+k,v);}
    refreshInfoTheme();
    const panel=el('section',{class:'pi-panel',role:'dialog','aria-modal':'true','aria-label':'LoRA information and settings'});
    const closeBtn=el('button',{type:'button','aria-label':'Close'},'×');
    const head=el('div',{class:'pi-head'},el('div',{class:'pi-title'},item.name),closeBtn);
    const body=el('div',{class:'pi-body'},'Loading LoRA information…');
    const status=el('div',{class:'pi-status',role:'status'});
    const cancel=el('button',{type:'button'},'Cancel');
    const save=el('button',{type:'button',class:'pi-primary',disabled:'disabled'},'Save');
    let saving=false;
    function close(){if(saving)return;life.abort();for(const video of overlay.querySelectorAll('video')){video.pause();video.removeAttribute('src');video.load();}overlay.remove();if(infoDialog?.close===close)infoDialog=null;if(previousFocus?.isConnected)previousFocus.focus({preventScroll:true});}
    infoDialog={close,wrapper,refreshTheme:refreshInfoTheme};
    closeBtn.onclick=cancel.onclick=close;
    overlay.addEventListener('pointerdown',e=>{if(e.target===overlay)close();});
    document.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close();}else if(e.key==='Tab'){const fields=Array.from(panel.querySelectorAll('button:not(:disabled),input,textarea,video[controls]'));if(fields.length){const first=fields[0],last=fields[fields.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus({preventScroll:true});}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus({preventScroll:true});}}}},{capture:true,signal:life.signal});
    // Avoid native footer/header tags: Forge/Gradio can globally hide page footers.
    panel.append(head,body,el('div',{class:'pi-foot',role:'group','aria-label':'Metadata actions'},status,cancel,save));overlay.append(panel);document.body.append(overlay);closeBtn.focus({preventScroll:true});
    async function request(url, options={}){
      const r=await fetch(url,{cache:'no-store',signal:life.signal,...options});
      const d=await r.json();if(!r.ok)throw Error(typeof d.detail==='string'?d.detail:'Request failed ('+r.status+')');return d;
    }
    try {
      const data=await request(endpoint+'?'+query);if(life.signal.aborted)return;
      body.replaceChildren();
      const meta=el('dl',{class:'pi-meta'});
      for(const [k,v] of [['Filename',data.filename],['Folder',data.folder||'(root)'],['File size',Number.isFinite(data.file_size)?(data.file_size/1048576).toFixed(2)+' MiB':''],['Model',data.base_model],['Date trained',data.date_trained],['Dataset size',data.dataset_size]]){
        if(v!==undefined&&v!==null&&v!=='')meta.append(el('dt',{},k),el('dd',{},String(v)));
      }
      const info=el('div',{},meta);
      if(data.description){info.append(el('div',{style:{fontWeight:'600',margin:'10px 0 5px'}},'Description'),el('div',{class:'pi-description'},String(data.description).replace(/<[^>]*>/g,' ').trim()));}
      const preview=el('div',{class:'pi-preview'},'No preview');
      if(data.preview){const url='/forge-promptlora-quickpick/info-preview?'+query+'&v='+(window._lqpImgVer||previewRevision);const media=data.preview==='video'?el('video',{src:url,controls:'',muted:'',loop:'',preload:'metadata',style:{width:'100%',height:'100%',objectFit:'contain'}}):el('img',{src:url,alt:item.name,style:{width:'100%',height:'100%',objectFit:'contain'}});if(media.tagName==='VIDEO'){media.muted=true;media.defaultMuted=true;media.playsInline=true;}media.onerror=()=>preview.replaceChildren(document.createTextNode('Preview unavailable'));preview.replaceChildren(media);}
      body.append(el('div',{class:'pi-summary'},info,preview));
      function field(label,tag,value,attrs={}){const input=el(tag,attrs);input.value=value??'';body.append(el('label',{class:'pi-label'},label,input));return input;}
      const activation=field('Activation Text','textarea',data.activation_text,{rows:2,'data-field':'activation'});
      const weight=field('Preferred Weight (empty = default 1.0)','input',data.preferred_weight,{type:'number',min:'-4',max:'4',step:'any','data-field':'weight'});
      const negative=field('Negative Prompt','textarea',data.negative_text,{rows:2,'data-field':'negative'});
      const notes=field('Notes','textarea',data.notes,{rows:2,'data-field':'notes'});
      const tags=Array.isArray(data.tags)?data.tags:[];
      if(tags.length){
        const cloud=el('div',{class:'pi-tags'}), buttons=[];
        const words=()=>activation.value.split(/[,\r\n]+/).map(s=>s.trim()).filter(Boolean);
        const update=()=>{const set=new Set(words().map(x=>x.toLowerCase()));for(const [tag,b] of buttons)b.setAttribute('aria-pressed',String(set.has(tag.toLowerCase())));};
        tags.forEach((t, index)=>{const tag=String(t.tag);const b=el('button',{type:'button',class:'pi-tag',title:'Add/remove activation tag'});b.append(el('span',{class:'pi-tag-label'},tag), el('span',{class:'pi-tag-count','aria-hidden':'true'},String(t.count)));applyTagSwatch(b, tag, index, dark);b.onclick=()=>{let parts=words();const i=parts.findIndex(w=>w.toLowerCase()===tag.toLowerCase());if(i<0)parts.push(tag);else parts.splice(i,1);activation.value=parts.join(', ');update();};buttons.push([tag,b]);cloud.append(b);});
        activation.addEventListener('input',update);update();body.insertBefore(el('div',{class:'pi-label'},'Training Dataset Tags',cloud),activation.parentElement);
        const random=el('textarea',{rows:2,placeholder:'Random prompt',readOnly:'', 'data-field':'random'});const gen=el('button',{type:'button'},'Generate');const copy=el('button',{type:'button'},'Copy');
        gen.onclick=()=>{const pool=tags.map(t=>String(t.tag));for(let i=pool.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[pool[i],pool[j]]=[pool[j],pool[i]];}random.value=pool.slice(0,15+Math.floor(Math.random()*5)).join(', ');};copy.onclick=()=>copyText(random.value);
        body.append(el('div',{class:'pi-label'},'Random Prompt',random,el('div',{class:'pi-random'},gen,copy)));
      }
      save.disabled=false;
      save.onclick=async()=>{
        if(saving)return;const w=weight.value.trim();if(weight.validity.badInput||(w&&!plNumber(w))||(w&&(Number(w)<WEIGHT_MIN||Number(w)>WEIGHT_MAX))){status.textContent='Preferred Weight must be between -4 and 4.';return;}
        saving=true;save.disabled=cancel.disabled=closeBtn.disabled=true;status.textContent='Saving…';
        try{
          const saved=await request(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key:item.folder||'',name:item.name,activation_text:activation.value,preferred_weight:w===''?null:Number(w),negative_text:negative.value,notes:notes.value})});
          // Update both tabs' shared catalog immediately; never rewrite the active prompt.
          State.triggers[item.name]=saved.triggers||[];
          if(saved.preferred_weight==null)delete State.prefs[item.name];else State.prefs[item.name]=saved.preferred_weight;
          saving=false;close();
          if(onSaved)Promise.resolve().then(onSaved).catch(e=>console.warn('LoRA Lite refresh:',e));
        }catch(e){if(!life.signal.aborted){status.textContent='Save error: '+e.message;save.disabled=cancel.disabled=closeBtn.disabled=false;}saving=false;}
      };
    } catch(e){if(!life.signal.aborted){body.textContent='Cannot load LoRA information: '+e.message;status.textContent='No files changed.';}}
  }

  function createUI(rootId = EXT_ID) {
    ensureStyles();
    const wrapper = el("div", { id: rootId });
    const tabForTheme = (rootId === EXT_ID_IMG2IMG) ? "img2img" : "txt2img";
    const label = el("div", { class: "lqp-label", title: "Forge LoRA Lite v"+VERSION }, "LoRA Lite");
    wrapper.dataset.lqpVersion=VERSION;
    window._lqpVersion=VERSION;
    const box = el("div", { class: "lqp-box", tabindex: "0" });
    const placeholder = el("span", { class: "lqp-placeholder" }, "Select LoRA");
    box.append(placeholder);
    const menuAnchor=el("div",{class:"lqp-menu-anchor"});
    wrapper.append(label, box, menuAnchor);

    let menu = null;
    let presetMenu = null;
    let contextMenu = null;
    let refreshMenuData = null;
    let updateMenuSelection = null;
    const selected = new Map();
    let lastCatalogName=null;
    let lastCatalogAction=null;
    function updateSelectionDiagnostic(){
      if(lastCatalogAction)lastCatalogAction.observedWeight=selected.get(lastCatalogName)?.w??null;
    }
    // Prompt is authoritative. Disabled chips are explicitly retained only
    // until the user edits/replaces the prompt outside this panel.
    let lastPromptCaret = null;
    let lastText = null;
    let trackedTextarea = null;
    let syncingPrompt = false;
    let previous = new Map();
    let renderAbort = new AbortController();
    const ownedTriggers = new Map();
    function rememberPromptCaret(ta){if(!ta||syncingPrompt)return;lastPromptCaret=Number.isInteger(ta.selectionStart)?ta.selectionStart:ta.value.length;}
    function ensurePromptCaretTracking(ta){
      if(!ta||trackedTextarea===ta)return;
      trackedTextarea=ta;lastText=null;lastPromptCaret=ta.selectionStart??ta.value.length;
      for(const evt of ['focus','click','keyup','select','input','change'])ta.addEventListener(evt,()=>{
        if(trackedTextarea!==ta||!wrapper.isConnected||syncingPrompt)return;
        rememberPromptCaret(ta);syncFromPrompt();
      });
    }
    function syncFromPrompt(redraw=true){
      const ta=qs(`#${tabForTheme}_prompt textarea`);if(!ta||syncingPrompt)return false;
      ensurePromptCaretTracking(ta);
      const text=ta.value||'';if(lastText===text)return false;
      // Retain insertion metadata through weight/text edits only while the
      // corresponding tag and adjacent suffix still exist.
      for(const [name,suffix] of ownedTriggers){
        if(!plParse(text).some(t=>t.name===name&&text.slice(t.end,t.end+suffix.length)===suffix))ownedTriggers.delete(name);
      }
      selected.clear();for(const [name,obj] of plRead(text))selected.set(name,obj);
      previous=plSnapshot(selected);lastText=text;
      updateSelectionDiagnostic();
      if(redraw)renderBox(false);
      return true;
    }
    function syncSelectedToPrompt(){
      const ta=qs(`#${tabForTheme}_prompt textarea`);if(!ta)return;
      ensurePromptCaretTracking(ta);
      // A stale event must never overwrite a newly pasted/programmatically
      // loaded prompt. The external text wins in that rare race.
      if(lastText!==ta.value){syncFromPrompt(false);return;}
      const caret=Math.max(0,Math.min(lastPromptCaret??ta.value.length,ta.value.length));
      const result=plReconcile(ta.value,selected,previous,caret,triggersFor,ownedTriggers);
      if(result.text!==ta.value){
        syncingPrompt=true;
        try{
          Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(ta,result.text);
          ta.setSelectionRange(result.caret,result.caret);lastPromptCaret=result.caret;
          if(typeof updateInput==='function')updateInput(ta);else ta.dispatchEvent(new Event('input',{bubbles:true}));
        }finally{syncingPrompt=false;}
      }
      lastText=ta.value;
      const active=plRead(lastText),order=Array.from(selected);
      selected.clear();
      for(const [k,v] of order){if(active.has(k)){selected.set(k,active.get(k));active.delete(k);}else if(v.on===false)selected.set(k,v);}
      for(const [k,v] of active)selected.set(k,v);
      previous=plSnapshot(selected);
      updateSelectionDiagnostic();
    }
    function triggersFor(name){
      if(Object.hasOwn(State.triggers,name))return State.triggers[name]||[];
      const n=normalizeLoraName(name),base=n.split('/').pop();
      const keys=Object.keys(State.triggers);
      const exact=keys.filter(k=>normalizeLoraName(k)===n);
      if(exact.length===1)return State.triggers[exact[0]]||[];
      const candidates=keys.filter(k=>normalizeLoraName(k).split('/').pop()===base);
      // Do not guess if multiple metadata entries share the same basename.
      return candidates.length===1?State.triggers[candidates[0]]||[]:[];
    }
    function isInstalled(name){
      const n=normalizeLoraName(name);
      return Object.entries(State.folders).some(([folder,names])=>names.some(v=>normalizeLoraName(v)===n||normalizeLoraName(folder?`${folder}/${v}`:v)===n));
    }
    let pollTimer=setInterval(()=>{
      if(!wrapper.isConnected){clearInterval(pollTimer);renderAbort.abort();closeMenu();themeLife.abort();wrapper._lqpThemeObserver?.disconnect();if(themeSyncRAF)cancelAnimationFrame(themeSyncRAF);return;}
      syncFromPrompt();
      // CSSOM changes and styles in Gradio's shadow root need not produce a
      // DOM mutation. The existing lightweight poll catches these too.
      if(!document.hidden && wrapper.getClientRects().length)syncThemeVars();
      else if(!wrapper.getClientRects().length)closeMenu();
    },300);

    let favorites = getFavorites();
    let presets = readPresets();
    let dragName = null;
    let themeSyncRAF = 0;
    const themeLife = new AbortController();

    function closeContextMenu(){
      if (contextMenu) contextMenu.remove();
      contextMenu = null;
    }

    function openDeleteConfirm(item){
      const overlay = el("div", { class:"lqp-confirm-overlay", role:"presentation" });
      const dialog = el("div", { class:"lqp-confirm-dialog", role:"dialog", "aria-modal":"true" });
      const question = el("div", {}, "Are you sure you want to delete this LoRA?");
      const actions = el("div", { class:"lqp-confirm-actions" });
      const no = el("button", { type:"button" }, "No");
      const yes = el("button", { class:"lqp-confirm-yes", type:"button" }, "Yes");
      const close = () => overlay.remove();
      no.addEventListener("click", close);
      overlay.addEventListener("mousedown", event => { if (event.target === overlay) close(); });
      yes.addEventListener("click", async () => {
        yes.disabled = true; no.disabled = true; yes.textContent = "…";
        try{
          const params = new URLSearchParams({ key:item.folder || "", name:item.name });
          const response = await fetch(`/forge-promptlora-quickpick/delete?${params}`, { method:"POST" });
          if (!response.ok) throw new Error((await response.json().catch(() => ({}))).detail || "Delete failed");
          selected.delete(item.name);
          const favoriteIndex = favorites.indexOf(`${item.folder}::${item.name}`);
          if (favoriteIndex >= 0) {
            favorites.splice(favoriteIndex, 1);
            syncFavorites();
          }
          renderBox();
          close();
          if (refreshMenuData) await refreshMenuData();
        }catch(error){
          yes.disabled = false; no.disabled = false; yes.textContent = "Yes";
          alert(error.message || "Could not delete LoRA");
        }
      });
      actions.append(no, yes);
      dialog.append(question, actions);
      overlay.append(dialog);
      wrapper.append(overlay);
      no.focus({preventScroll:true});
    }

    function openMoveDialog(item){
      const overlay = el("div", { class:"lqp-confirm-overlay", role:"presentation" });
      const dialog = el("div", { class:"lqp-confirm-dialog lqp-move-dialog", role:"dialog", "aria-modal":"true" });
      const title = el("div", { class:"lqp-move-title" }, "Move to…");
      const list = el("div", { class:"lqp-move-list" });
      const actions = el("div", { class:"lqp-confirm-actions" });
      const cancel = el("button", { type:"button" }, "Cancel");
      const close = () => overlay.remove();
      const folders = Object.keys(State.folders || {}).sort((a, b) => a.localeCompare(b));

      if (!folders.length) {
        list.append(el("div", { style:{ padding:".45rem", opacity:".65" } }, "No destination folders found"));
      }
      folders.forEach(folder => {
        const isCurrent = folder === item.folder;
        const button = el("button", { type:"button", ...(isCurrent ? { disabled:"disabled" } : {}) }, folder || "(root)");
        if (isCurrent) button.title = "Current folder";
        button.addEventListener("click", async () => {
          list.querySelectorAll("button").forEach(control => control.disabled = true);
          try{
            const params = new URLSearchParams({ key:item.folder || "", name:item.name, destination:folder });
            const response = await fetch(`/forge-promptlora-quickpick/move?${params}`, { method:"POST" });
            if (!response.ok) throw new Error((await response.json().catch(() => ({}))).detail || "Move failed");
            const oldFavorite = `${item.folder}::${item.name}`;
            const favoriteIndex = favorites.indexOf(oldFavorite);
            if (favoriteIndex >= 0) {
              favorites[favoriteIndex] = `${folder}::${item.name}`;
              syncFavorites();
            }
            close();
            if (refreshMenuData) await refreshMenuData();
          }catch(error){
            list.querySelectorAll("button").forEach(control => control.disabled = control.title === "Current folder");
            alert(error.message || "Could not move LoRA");
          }
        });
        list.append(button);
      });
      cancel.addEventListener("click", close);
      overlay.addEventListener("mousedown", event => { if (event.target === overlay) close(); });
      actions.append(cancel);
      dialog.append(title, list, actions);
      overlay.append(dialog);
      wrapper.append(overlay);
      cancel.focus({preventScroll:true});
    }

    function openContextMenu(event, item){
      event.preventDefault();
      event.stopPropagation();
      closeContextMenu();
      contextMenu = el("div", { class:"lqp-context-menu", role:"menu" });
      const info = el("button", { type:"button", role:"menuitem" }, "Information / Edit");
      info.addEventListener("click", () => { closeContextMenu(); openLoraInfo(item, wrapper, refreshMenuData); });
      const edit = el("button", { type:"button", role:"menuitem" }, "Forge editor");
      contextMenu.addEventListener("mousedown", event => event.stopPropagation());
      edit.addEventListener("click", () => {
        const opened = openNativeLoraEditor(tabForTheme, item.name, item.folder, refreshMenuData);
        closeContextMenu();
        if (!opened) alert("Forge's built-in LoRA editor is not available. Open the LoRA page once, then try again.");
      });
      const move = el("button", { type:"button", role:"menuitem" }, "Move to…");
      move.addEventListener("click", () => { closeContextMenu(); openMoveDialog(item); });
      const remove = el("button", { class:"lqp-danger", type:"button", role:"menuitem" }, "Delete");
      remove.addEventListener("click", () => { closeContextMenu(); openDeleteConfirm(item); });
      contextMenu.append(info, edit, move, remove);
      wrapper.append(contextMenu);
      const margin = 8;
      const width = contextMenu.offsetWidth;
      const height = contextMenu.offsetHeight;
      contextMenu.style.left = `${Math.max(margin, Math.min(event.clientX, window.innerWidth - width - margin))}px`;
      contextMenu.style.top = `${Math.max(margin, Math.min(event.clientY, window.innerHeight - height - margin))}px`;
      setTimeout(() => document.addEventListener("mousedown", closeContextMenu, { once:true }), 0);
    }

    function syncThemeVars(){
      try{
        const ta = qs(`#${tabForTheme}_prompt textarea`) || qs(`#${tabForTheme}_neg_prompt textarea`);
        if(!ta)return;
        const genBtn = qs(`#${tabForTheme}_generate`);
        const panel = findPromptContainerFrom(ta) || ta.parentElement;
        const input = getComputedStyle(ta), btn=getComputedStyle(genBtn || ta), host=getComputedStyle(panel);
        const text=input.color || host.color;
        const isTransparent=c=>!c || c==='transparent' || c==='initial' || /^rgba\([^)]*,\s*0(?:\.0+)?\s*\)$/.test(c);
        const firstSolid=(...colors)=>colors.find(c=>!isTransparent(c));
        const cssColor=(...vars)=>{
          // Resolve CSS variables (including color-mix and nested var()) via
          // an actual computed color. The probe never affects the page layout.
          const probe=themeProbe || (themeProbe=el('span',{style:{position:'absolute',width:'0',height:'0',visibility:'hidden',pointerEvents:'none'}}));
          if(!probe.isConnected)wrapper.append(probe);
          for(const name of vars){
            if(!host.getPropertyValue(name).trim()&&!input.getPropertyValue(name).trim())continue;
            const value=host.getPropertyValue(name).trim()||input.getPropertyValue(name).trim();
            probe.style.color='transparent';probe.style.color=value;
            const resolved=getComputedStyle(probe).color;
            if(!isTransparent(resolved))return resolved;
          }
          return '';
        };
        const colors=text?.match(/\d+(?:\.\d+)?/g)?.slice(0,3).map(Number);
        const dark=!colors || .2126*colors[0]+.7152*colors[1]+.0722*colors[2]>140;
        const bg=firstSolid(input.backgroundColor)||firstSolid(cssColor('--input-background-fill','--background-fill-secondary'),host.backgroundColor,dark?'#1f1f1f':'#ffffff');
        const surface=firstSolid(btn.backgroundColor)||firstSolid(cssColor('--background-fill-primary','--background-fill-secondary'),bg);
        const border=firstSolid(input.borderTopColor,btn.borderTopColor)||firstSolid(cssColor('--border-color-primary','--input-border-color'),dark?'#444':'#ccc');
        let changed=false;
        for(const [key,value] of Object.entries({bg,surface,text,border}))if(value&&wrapper.style.getPropertyValue('--lqp-'+key)!==value){setStyleValue(wrapper,'--lqp-'+key,value);changed=true;}
        if(changed){wrapper._plWeightClose?.refreshTheme?.();if(infoDialog?.wrapper===wrapper)infoDialog.refreshTheme();}
      } catch(_){}
    }
    let themeProbe=null;
    function scheduleThemeSync(){
      if (themeSyncRAF || themeLife.signal.aborted) return;
      themeSyncRAF = requestAnimationFrame(() => { themeSyncRAF = 0; if(wrapper.isConnected)syncThemeVars(); });
    }

    function renderBox(apply=true) {
      renderAbort.abort(); renderAbort=new AbortController();
      syncThemeVars();
      if(apply)syncSelectedToPrompt();
      box.innerHTML = "";
      const actions = el("div", { class: "lqp-actions" });
      const addBtn = (title, text, onClick) => {
        const b = el("button", { class: "lqp-btn", type: "button", title }, text);
        b.addEventListener("click", (e) => { e.stopPropagation(); onClick(e); });
        actions.append(b);
        return b;
      };

      addBtn("Enable/disable all", "◎", () => {
        const anyOff = Array.from(selected.values()).some(v => !v || v.on === false);
        selected.forEach((v, k) => { const obj = v || {w:1,on:true}; obj.on = anyOff; selected.set(k, obj); });
        renderBox();
      });

      addBtn("Save preset", "💾", () => {
        const name = prompt("Preset name:");
        if (!name) return;
        const items = Array.from(selected).map(([n, o]) => ({ name: n, w: (o && typeof o.w==='number')?o.w:1.0, on: !!(o && o.on) }));
        presets[name] = { items, ts: Date.now() };
        writePresets(presets);
        closePresetMenu();
      });

      addBtn("Load preset", "📂", () => { openPresetMenu(actions); });

      addBtn("Copy LoRA names", el("span", { class:"lqp-copy-icon", "aria-hidden":"true" }), async () => {
        try {
          await copyText(Array.from(selected.keys()).join("="));
          selected.forEach((value, name) => {
            const item = value || { w:1, on:true };
            item.on = false;
            selected.set(name, item);
          });
          renderBox();
        } catch(_) {
          alert("Failed to copy LoRA names");
        }
      });

      addBtn("Export favorites and presets (JSON)", "⇩", () => {
        const data = { version:"1.0", favorites, presets };
        const blob = new Blob([JSON.stringify(data,null,2)], {type:"application/json"});
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url; a.download = "forge_lora_lite_settings.json"; document.body.appendChild(a); a.click();
        setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 0);
      });

      addBtn("Import favorites and presets (JSON)", "⇧", () => {
        const inp = document.createElement("input");
        inp.type = "file"; inp.accept = "application/json";
        inp.addEventListener("change", () => {
          const file = inp.files && inp.files[0];
          if (!file) return;
          const fr = new FileReader();
          fr.onload = () => {
            try{
              const data = JSON.parse(fr.result);
              if (data && Array.isArray(data.favorites)) {
                favorites.splice(0, favorites.length, ...data.favorites);
                syncFavorites();
              }
              if (data && data.presets) { presets = (typeof data.presets === "object" && data.presets) ? data.presets : presets; writePresets(presets); }
              closePresetMenu();
              alert("Import completed");
            }catch(err){ alert("Failed to import JSON"); }
          };
          fr.readAsText(file, "utf-8");
        });
        inp.click();
      });

      addBtn("Clear all", "×", () => { selected.clear(); renderBox(); });

      box.append(actions);
      if (!selected.size) {
        box.append(el("span", { class: "lqp-placeholder" }, "Select LoRA"));
      } else {
        const known = Object.entries(State.folders).flatMap(([folder,names])=>names.map(n=>({folder,name:n})));
        Array.from(selected).forEach(([name, obj]) => {
          const w = (obj && typeof obj.w === "number") ? clamp(obj.w, WEIGHT_MIN, WEIGHT_MAX) : 1.0;
          const on = (obj && typeof obj.on === "boolean") ? obj.on : true;

          const chip = el("div", { class: "lqp-chip" + (on ? "" : " off"), draggable: "true", dataset: { name } });
          const chk = el("input", { type: "checkbox", ...(on ? {checked:"checked"} : {}) , title:"Enable/disable LoRA"});
          const missing = !isInstalled(name);
          const nm = el("span", {title: missing ? "LoRA not found in the local catalog" : name}, name);
          if(missing){nm.style.color="var(--pl-missing, #e8a65b)";nm.append(el("span", {title:"Missing LoRA", style:{fontSize:".78em",marginLeft:".3em"}}, "⚠"));}
          if(obj?.count>1)nm.append(el("span", {title:"Multiple tags of this name; weight edits apply to all",style:{fontSize:".75em",opacity:".75"}}, " ×"+obj.count));
          const wt = el("span", { class: "lqp-w", title: "Drag horizontally (Alt for fine adjust); tap to set precisely", role:"button", tabindex:"0" }, obj?.editable===false?"Custom":w.toFixed(2));
          const rm = el("button", { type: "button", class: "lqp-x", title: "Remove" }, "×");

          // Compact, click-to-open weight control. No document-wide drag handlers.
          function bindWeightControl(button, axis='w') {
            const prefix=axis==='unet'?'U:':'';
            const signal=renderAbort.signal;
            const enabled=()=>!signal.aborted&&selected.get(name)?.on&&selected.get(name)?.editable!==false;
            const current=()=>Number(selected.get(name)?.[axis]??1);
            const format=v=>Number(v).toFixed(2);
            function apply(value){
              if(!enabled()||!plNumber(value))return false;
              // A newer external prompt always wins, even before the poll runs.
              const ta=qs(`#${tabForTheme}_prompt textarea`);
              if(!ta||ta.value!==lastText){syncFromPrompt();return false;}
              const item=selected.get(name);
              item[axis]=clamp(Number(value),WEIGHT_MIN,WEIGHT_MAX);
              syncSelectedToPrompt();
              if(!enabled())return false;
              button.textContent=prefix+format(current());
              return true;
            }
            const stepBy=direction=>Math.round((current()+direction*.05)*100)/100;
            button.style.cursor='pointer';
            button.title='Click for weight controls; mouse wheel adjusts by 0.05';
            button.setAttribute('role','button');button.setAttribute('tabindex','0');
            button.setAttribute('aria-haspopup','dialog');button.setAttribute('aria-expanded','false');
            function open(e){
              e.preventDefault();e.stopPropagation();if(!enabled())return;
              if(wrapper._plWeightClose?.button===button){wrapper._plWeightClose();return;}
              wrapper._plWeightClose?.();
              if(!enabled())return;
              const life=new AbortController(), opts={signal:life.signal};
              const pop=el('div',{class:'lqp-weight-popover pl-weight-editor',role:'dialog','aria-label':`${axis==='unet'?'UNet':'LoRA'} weight for ${name}`});
              Object.assign(pop.style,{position:'fixed',left:'0',top:'0',zIndex:'10050',display:'flex',flexDirection:'column',alignItems:'stretch',gap:'8px',width:'260px',minWidth:'0',maxWidth:'calc(100vw - 16px)',boxSizing:'border-box',padding:'10px',background:'var(--lqp-surface, #20242e)',color:'var(--lqp-text, #eee)',border:'1px solid var(--lqp-border, #555)',borderRadius:'8px',boxShadow:'0 8px 24px #0005',cursor:'default'});
              const title=el('div',{style:{fontSize:'12px',opacity:'.85',overflowWrap:'anywhere'}},(axis==='unet'?'UNet weight · ':'Weight · ')+name);
              const row=el('div',{style:{display:'flex',alignItems:'center',gap:'5px'}});
              function action(label,text,fn){const b=el('button',{type:'button',title:label,'aria-label':label,class:'lqp-btn',style:{margin:'0',minWidth:'30px',minHeight:'30px',flex:'0 0 auto'}},text);b.addEventListener('click',ev=>{ev.preventDefault();ev.stopPropagation();fn();},opts);return b;}
              const input=el('input',{type:'number',step:'any',min:String(WEIGHT_MIN),max:String(WEIGHT_MAX),'aria-label':'Exact weight',style:{flex:'1 1 0',minWidth:'0',width:'72px',height:'30px',padding:'3px 6px',boxSizing:'border-box',textAlign:'center',color:'var(--lqp-text, #eee)',background:'var(--lqp-bg, #161a22)',border:'1px solid var(--lqp-border, #555)',borderRadius:'5px'}});
              const slider=el('input',{type:'range',min:String(WEIGHT_MIN),max:String(WEIGHT_MAX),step:'0.05','aria-label':'Weight slider',style:{width:'100%',margin:'0',accentColor:'var(--color-accent, #6194ef)',cursor:'pointer'}});
              const scale=el('div',{style:{display:'flex',justifyContent:'space-between',fontSize:'11px',opacity:'.75'}},el('span',{},String(WEIGHT_MIN)),el('span',{},'0'),el('span',{},String(WEIGHT_MAX)));
              let dirty=false,closed=false;
              const wasDraggable=chip.draggable;chip.draggable=false;
              function refresh(){if(!enabled())return;input.value=String(current());slider.value=String(clamp(current(),WEIGHT_MIN,WEIGHT_MAX));dirty=false;}
              function commit(){if(dirty){const v=input.value;dirty=false;if(plNumber(v))apply(v);}refresh();}
              function change(v){dirty=false;if(apply(v))refresh();}
              function close(commitPending=true){if(closed)return;closed=true;if(commitPending&&enabled())commit();life.abort();pop.remove();chip.draggable=wasDraggable;button.setAttribute('aria-expanded','false');if(wrapper._plWeightClose===close)delete wrapper._plWeightClose;}
              close.button=button;close.refresh=refresh;wrapper._plWeightClose=close;
              // Abort on chip rerender, including external prompt changes. Never commit stale input.
              signal.addEventListener('abort',()=>close(false),{once:true,signal:life.signal});
              row.append(action('Decrease by 0.05','−',()=>{commit();change(stepBy(-1));}),input,action('Increase by 0.05','+',()=>{commit();change(stepBy(1));}),action('Reset to 1.0','↺',()=>change(1)));
              pop.append(title,row,slider,scale);
              chip.append(pop);
              // Gradio themes may give Generate / input fully transparent or
              // translucent colors. Resolve the actual CSS colors after mounting,
              // then composite them onto an opaque, theme-appropriate base.
              // Preserve solid theme colors exactly; never tint the rest of the UI.
              const canvas=document.createElement('canvas');canvas.width=canvas.height=1;
              const ctx=canvas.getContext('2d',{willReadFrequently:true});
              function sample(color){
                ctx.clearRect(0,0,1,1);ctx.fillStyle='rgba(0,0,0,0)';
                ctx.fillStyle=color;ctx.fillRect(0,0,1,1);
                return Array.from(ctx.getImageData(0,0,1,1).data);
              }
              function solid(color,base){
                ctx.clearRect(0,0,1,1);ctx.fillStyle=base;ctx.fillRect(0,0,1,1);
                ctx.fillStyle='rgba(0,0,0,0)';ctx.fillStyle=color;ctx.fillRect(0,0,1,1);
                const [r,g,b]=ctx.getImageData(0,0,1,1).data;
                return `rgb(${r}, ${g}, ${b})`;
              }
              function refreshPopoverTheme(){
                const styles=getComputedStyle(wrapper);
                const surface=styles.getPropertyValue('--lqp-surface').trim()||getComputedStyle(pop).backgroundColor;
                const field=styles.getPropertyValue('--lqp-bg').trim()||getComputedStyle(input).backgroundColor;
                const foreground=styles.getPropertyValue('--lqp-text').trim()||getComputedStyle(pop).color;
                let panelColor='#20242e',fieldColor='#161a22';
                if(ctx){
                  const [r,g,b]=sample(foreground);
                  const luminance=.2126*r+.7152*g+.0722*b;
                  const neutral=luminance>140?'#20242e':'#f5f6f8';
                  const themeBase=solid(field,neutral);
                  panelColor=solid(surface,themeBase);
                  fieldColor=solid(field,panelColor);
                }else{
                  const rgb=foreground.match(/\d+(?:\.\d+)?/g)?.slice(0,3).map(Number);
                  if(rgb&&(.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2])<=140){panelColor='#f5f6f8';fieldColor='#fff';}
                }
                pop.style.setProperty('background',panelColor,'important');
                pop.style.setProperty('opacity','1','important');
                input.style.setProperty('background',fieldColor,'important');
              }
              close.refreshTheme=refreshPopoverTheme;refreshPopoverTheme();
              button.setAttribute('aria-expanded','true');refresh();
              const position=()=>{const r=button.getBoundingClientRect(),h=pop.offsetHeight,w=pop.offsetWidth;pop.style.left=Math.max(8,Math.min(r.left,window.innerWidth-w-8))+'px';pop.style.top=Math.max(8,Math.min(r.bottom+6+h<=window.innerHeight?r.bottom+6:r.top-h-6,window.innerHeight-h-8))+'px';};
              position();window.addEventListener('resize',position,opts);window.addEventListener('scroll',position,{capture:true,...opts});
              input.addEventListener('input',()=>{dirty=true;},opts);
              input.addEventListener('change',commit,opts);
              input.addEventListener('keydown',ev=>{if(ev.key==='Enter'){ev.preventDefault();ev.stopPropagation();commit();}else if(ev.key==='Escape'){ev.preventDefault();ev.stopPropagation();close(false);button.focus({preventScroll:true});}},opts);
              slider.addEventListener('input',()=>change(slider.value),opts);
              pop.addEventListener('pointerdown',ev=>ev.stopPropagation(),opts);
              pop.addEventListener('click',ev=>ev.stopPropagation(),opts);
              pop.addEventListener('keydown',ev=>{if(ev.key==='Escape'){ev.stopPropagation();close(false);button.focus({preventScroll:true});}},opts);
              document.addEventListener('pointerdown',ev=>{const path=ev.composedPath();if(!path.includes(pop)&&!path.includes(button))close();},{capture:true,...opts});
              input.focus({preventScroll:true});input.select();
            }
            button.addEventListener('click',open,{signal});
            button.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){open(e);}}, {signal});
            button.addEventListener('wheel',e=>{if(!enabled()||!e.deltaY||e.ctrlKey)return;e.preventDefault();e.stopPropagation();if(apply(stepBy(e.deltaY<0?1:-1))&&wrapper._plWeightClose?.button===button)wrapper._plWeightClose.refresh();},{passive:false,signal});
            if(!enabled())button.setAttribute('aria-disabled','true');
          }
          bindWeightControl(wt);

          rm.addEventListener("click", () => { selected.delete(name); renderBox(); });
          chk.addEventListener("change", () => {
            const obj = selected.get(name) || {w:1,on:true};
            obj.on = chk.checked; selected.set(name, obj);
            chip.classList.toggle("off", !chk.checked);
            renderBox();
          });

          chip.addEventListener("dragstart", (e) => { dragName = name; e.dataTransfer.effectAllowed = "move"; });
          chip.addEventListener("dragover", (e) => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; });
          chip.addEventListener("drop", (e) => {
            e.preventDefault();
            if (!dragName || dragName === name) return;
            const keys = Array.from(selected.keys());
            const from = keys.indexOf(dragName);
            const to = keys.indexOf(name);
            if (from < 0 || to < 0) return;
            const moved = keys.splice(from, 1)[0];
            keys.splice(to, 0, moved);
            const newMap = new Map();
            keys.forEach(k => newMap.set(k, selected.get(k)));
            selected.clear();
            keys.forEach(k => selected.set(k, newMap.get(k)));
            renderBox();
          });

          chip.append(chk, nm, wt);
          const norm=normalizeLoraName(name);
          const exact=known.filter(it=>normalizeLoraName(it.folder?`${it.folder}/${it.name}`:it.name)===norm);
          const base=known.filter(it=>normalizeLoraName(it.name)===norm);
          const match=exact.length===1?exact[0]:exact.length===0&&base.length===1?base[0]:null;
          if(match){const inf=createInfoButton('lqp-inline-info');inf.onclick=e=>{e.stopPropagation();openLoraInfo(match,wrapper,refreshMenuData);};chip.append(inf);}
          if(obj?.dual && obj.editable!==false){
            const un=el("button", {type:"button",class:"lqp-w",title:"Separate UNet weight"}, "U:"+Number(obj.unet).toFixed(2));
            bindWeightControl(un,'unet');chip.append(un);
          }
          chip.append(rm);
          box.append(chip);
        });
      }
      updateMenuSelection?.();
    }

    function closeMenu() {
      const m = wrapper.querySelector(".lqp-menu");
      if(m){m._lqpDispose?.();m.remove();}
      closeContextMenu();
    }
    function closePresetMenu() { const m = wrapper.querySelector(".lqp-preset-menu"); if (m) m.remove(); }

    function openPresetMenu(anchor){
      closePresetMenu();
      const presetMenu = el("div", { class: "lqp-preset-menu" });
      const hdr = el("div", { class: "hdr" }, el("div", {}, "Presets"), el("button", { class: "lqp-btn", type: "button" }, "×"));
      hdr.lastChild.addEventListener("click", closePresetMenu);
      const list = el("div", { class: "list" });
      const names = Object.keys(presets||{}).sort((a,b)=>a.localeCompare(b));
      if (!names.length){
        list.append(el("div", { class:"row", style: { opacity: 0.6 } }, "No saved presets"));
      } else {
        names.forEach(name => {
          const row = el("div", { class: "row" });
          const btn = el("button", { class: "lqp-btn", type: "button", title:"Load" }, name);
          const del = el("button", { class: "lqp-btn", type: "button", title:"Delete" }, "×");
          btn.addEventListener("click", () => {
            const p = presets[name];
            if (!p || !Array.isArray(p.items)) return;
            selected.clear();
            p.items.forEach(it => { selected.set(it.name, { w: (typeof it.w==='number' ? clamp(it.w, WEIGHT_MIN, WEIGHT_MAX) : 1.0), on: !!it.on }); });
            renderBox(); closePresetMenu();
          });
          del.addEventListener("click", () => {
            if (!confirm(`Delete preset "${name}"?`)) return;
            delete presets[name]; writePresets(presets);
            openPresetMenu(anchor);
          });
          row.append(btn, del);
          list.append(row);
        });
      }
      presetMenu.append(hdr, list);
      wrapper.append(presetMenu);
      const rect = anchor.getBoundingClientRect();
      const wrect = wrapper.getBoundingClientRect();
      presetMenu.style.right = "0";
      presetMenu.style.top = (rect.bottom - wrect.top + 6) + "px";

      const onDoc = (e) => { if (!wrapper.contains(e.target)) { closePresetMenu(); document.removeEventListener("mousedown", onDoc); } };
      setTimeout(() => document.addEventListener("mousedown", onDoc), 0);
    }

    function openMenu() {
      syncThemeVars();
      if (wrapper.querySelector(".lqp-menu")) return;
      const menu = el("div", { class: "lqp-menu" });
      const life=new AbortController(), opts={signal:life.signal};
      let gridLife=null, mediaObserver=null;
      const manifestPromises=new Map();
      function clearGrid(){
        gridLife?.abort();gridLife=null;mediaObserver?.disconnect();mediaObserver=null;
        for(const video of grid.querySelectorAll('video')){video.pause();video.removeAttribute('src');video.load();}
        for(const image of grid.querySelectorAll('img'))image.removeAttribute('src');
        grid.replaceChildren();
      }
      menu._lqpDispose=()=>{life.abort();clearGrid();manifestPromises.clear();if(refreshMenuData===refreshCurrent)refreshMenuData=null;if(updateMenuSelection===refreshPicked)updateMenuSelection=null;};
      function refreshCurrent(){return refreshNow(refreshBtn);}
      // Keep the popup immediately beneath the chip field in page coordinates.
      // Its normal-flow anchor moves with the field when chips wrap or Forge scrolls.
      const left = el("div", { class: "lqp-left" });
      const right = el("div", { class: "lqp-right" });
      const top = el("div", { class: "lqp-top" });
      const search = el("input", { class: "lqp-search", placeholder: "Search..." });

      const allKey = LS_KEYS.searchAll;
      const allPref = localStorage.getItem(allKey);
      const allInit = (allPref === null) ? true : (allPref === "1");
      const allToggle = el("label", { class: "lqp-all", title: "Search across all folders (only when the search query is not empty)" },
        el("input", { type:"checkbox", ...(allInit ? {checked:"checked"} : {}) }),
        el("span", {}, "everywhere")
      );

      const refreshBtn = el("button", { class: "lqp-refresh", type:"button", title: "Refresh list (without UI reload)" }, "⟳");
      const closeBtn = el("button", {class:"lqp-btn lqp-close-menu",type:"button",title:"Close LoRA manager","aria-label":"Close LoRA manager"}, "×");
      closeBtn.addEventListener("click",e=>{e.stopPropagation();closeMenu();box.focus({preventScroll:true});},opts);

      top.append(search, allToggle, refreshBtn);
      // --- Grid mode controls ---
      (function(){ if(!document.getElementById('lqp-grid-style')){ const s=document.createElement('style'); s.id='lqp-grid-style'; s.textContent=`
      #lora-quickpick .lqp-modebar{ display:flex; gap:.4rem; align-items:center; }
      #lora-quickpick .lqp-btn{ padding:.35rem .6rem; border:1px solid var(--lqp-border); background: var(--lqp-surface); color: var(--lqp-text); border-radius:.5rem; cursor:pointer; }
      #lora-quickpick .lqp-btn.is-active{ outline:2px solid var(--lqp-active); }
      #lora-quickpick .lqp-grid{ overflow:auto; padding:.35rem; background: var(--lqp-bg); display:grid; gap:.75rem; }
      #lora-quickpick .lqp-grid--s{ grid-template-columns: repeat(6, 1fr); }
      #lora-quickpick .lqp-grid--m{ grid-template-columns: repeat(5, 1fr); }
      #lora-quickpick .lqp-grid--l{ grid-template-columns: repeat(4, 1fr); }
      #lora-quickpick .lqp-tile{ position:relative; aspect-ratio:1/1; border:1px solid var(--lqp-border); border-radius:.6rem; overflow:hidden; display:flex; align-items=end; justify-content:center; background:var(--lqp-surface); }
      #lora-quickpick .lqp-tile__img{ position:absolute; inset:0; width:100%; height:100%; object-fit:cover; }
      #lora-quickpick .lqp-tile__caption{ position:relative; z-index:1; padding:.35rem .5rem; background:var(--lqp-overlay); width:100%; text-align:center; font-size:.85rem; color:var(--lqp-text); }
      #lora-quickpick .lqp-tile--empty{ background:var(--lqp-surface); }
      
      /* layout robustness */
      #lora-quickpick .lqp-grid{ align-content:start; }
      #lora-quickpick .lqp-tile{ box-sizing:border-box; min-width:0; }
      #lora-quickpick .lqp-tile__caption{
        white-space:normal; word-break:break-word; overflow:hidden;
        display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical;
        line-height:1.1; max-height:2.4em;
      }

      /* hard constraints to prevent overlap */
      #lora-quickpick .lqp-grid{ 
        align-content:start; justify-items:stretch; box-sizing:border-box; 
        grid-auto-rows: 1fr;
      }
      #lora-quickpick .lqp-grid > .lqp-tile{ min-width:0; width:100%; }
      #lora-quickpick .lqp-tile{ box-sizing:border-box; width:100%; }
      #lora-quickpick .lqp-tile__img{ width:100%; height:100%; }
      #lora-quickpick .lqp-tile__caption{ width:100%; }

      /* Fix vertical overlap: explicit square spacer */
      #lora-quickpick .lqp-grid{ grid-auto-rows: auto; }
      #lora-quickpick .lqp-tile{
        position:relative; display:block; /* break from flex to pure block */
        box-sizing:border-box; width:100%; min-width:0; overflow:hidden;
      }
      #lora-quickpick .lqp-tile::before{
        content:""; display:block; padding-top:100%; /* square height anchor */
      }
      #lora-quickpick .lqp-tile__img{ position:absolute; inset:0; width:100%; height:100%; object-fit:cover; }
      #lora-quickpick .lqp-tile__caption{
        position:absolute; left:0; right:0; bottom:0; width:100%;
        white-space:normal; word-break:break-word; overflow:hidden;
        display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical;
        line-height:1.1; max-height:2.4em;
      }

      /* Switch to flex layout to avoid row height calc issues */
      #lora-quickpick .lqp-grid{
        display:flex !important; flex-wrap:wrap !important;
        gap: var(--lqp-gap, 12px) !important;
        width:100% !important; align-content:flex-start !important; justify-content:flex-start !important;
      }
      #lora-quickpick .lqp-grid .lqp-tile{ width:100%; min-width:0; box-sizing:border-box; }
      #lora-quickpick .lqp-grid--s .lqp-tile{ width: calc((100% - 5*var(--lqp-gap, 12px))/6) !important; }
      #lora-quickpick .lqp-grid--m .lqp-tile{ width: calc((100% - 4*var(--lqp-gap, 12px))/5) !important; }
      #lora-quickpick .lqp-grid--l .lqp-tile{ width: calc((100% - 3*var(--lqp-gap, 12px))/4) !important; }
      @media (max-width:600px), (pointer:coarse){
        #lora-quickpick .lqp-grid{ gap:.5rem !important; }
        #lora-quickpick .lqp-grid--s .lqp-tile,
        #lora-quickpick .lqp-grid--m .lqp-tile,
        #lora-quickpick .lqp-grid--l .lqp-tile{ width:calc((100% - .5rem)/2) !important; }
      }
      /* Ensure intrinsic height via square spacer */
      #lora-quickpick .lqp-tile{ position:relative; display:block; overflow:hidden; }
      #lora-quickpick .lqp-tile::before{ content:""; display:block; padding-top:100%; }
      #lora-quickpick .lqp-tile__img{ position:absolute; inset:0; width:100%; height:100%; object-fit:cover; }
      #lora-quickpick .lqp-tile__caption{
        position:absolute; left:0; right:0; bottom:0; width:100%;
        white-space:normal; word-break:break-word; overflow:hidden;
        display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical;
        line-height:1.1; max-height:2.4em;
      }

      /* Star (favorite) overlay for tiles */
      #lora-quickpick .lqp-tile .star{
        position:absolute;
        top:4px;
        right:5px;
        z-index:3;
        margin:0;
        padding:0 .25rem;
        background:var(--lqp-overlay-strong);
        border-radius:999px;
        font-size:.9rem;
      }
`; document.head.appendChild(s);} })();
      const modeBar = el('div', { class:'lqp-modebar' });
      const btnList = el('button', { class:'lqp-btn', title:'List', type:'button' }, '≣');
      const btnGrid = el('button', { class:'lqp-btn', title:'Grid',  type:'button' }, '▦');
      const btnS = el('button', { class:'lqp-btn lqp-size-btn', title:'6 per row', type:'button' }, 'S');
      const btnM = el('button', { class:'lqp-btn lqp-size-btn', title:'5 per row', type:'button' }, 'M');
      const btnL = el('button', { class:'lqp-btn lqp-size-btn', title:'4 per row', type:'button' }, 'L');
      modeBar.append(btnList, btnGrid, btnS, btnM, btnL);
      top.append(modeBar,closeBtn);

      const list = el("div", { class: "lqp-list" });
      const grid = el('div', { class:'lqp-grid lqp-grid--m' }); grid.style.display='none';
      right.append(top, list, grid);
      const MODE_KEY='lqp:view', SIZE_KEY='lqp:size';
      let viewMode=localStorage.getItem(MODE_KEY)||'list';
      let viewSize=localStorage.getItem(SIZE_KEY)||'m';
      function applyMode(){
        list.hidden=viewMode!=='list';grid.hidden=viewMode!=='grid';
        list.style.display=viewMode==='list'?'':'none';
        grid.style.display=viewMode==='grid'?'':'none';
        btnList.classList.toggle('is-active',viewMode==='list');btnGrid.classList.toggle('is-active',viewMode==='grid');
      }
      function applySize(){ grid.classList.remove('lqp-grid--s','lqp-grid--m','lqp-grid--l'); grid.classList.add('lqp-grid--'+viewSize); btnS.classList.toggle('is-active',viewSize==='s'); btnM.classList.toggle('is-active',viewSize==='m'); btnL.classList.toggle('is-active',viewSize==='l'); }

      function folderManifest(key){
        let pending=manifestPromises.get(key);
        if(!pending){
          const query=new URLSearchParams({key});
          pending=fetch('/forge-promptlora-quickpick/preview-manifest?'+query,{cache:'no-store',signal:life.signal})
            .then(r=>{if(!r.ok)throw Error('Preview manifest unavailable');return r.json();})
            .catch(error=>{if(manifestPromises.get(key)===pending)manifestPromises.delete(key);throw error;});
          manifestPromises.set(key,pending);
        }
        return pending;
      }

      function rebuildGrid(resetScroll=false){
        const prevScroll=resetScroll?0:grid.scrollTop;
        clearGrid();
        if(viewMode!=='grid')return;
        gridLife=new AbortController();
        const signal=gridLife.signal;
        const states=new Map();
        const queue=[];
        let loading=0;
        const maxLoading=6;
        function stopVideo(state){
          if(!state.video)return;
          const video=state.video;state.video=null;
          video.pause();video.removeAttribute('src');video.load();video.remove();
        }
        function startVideo(tile,state){
          if(signal.aborted||!state.visible||!state.hovered||document.hidden||state.record?.kind!=='video'||state.video)return;
          const query=new URLSearchParams({key:state.key,name:state.name,ext:'auto',v:state.record.version});
          const video=el('video',{class:'lqp-tile__img','aria-hidden':'true',muted:'',loop:'',playsinline:'',preload:'none'});
          video.muted=true;video.defaultMuted=true;video.loop=true;video.playsInline=true;
          video.style.pointerEvents='none';video.style.opacity='0';
          video.addEventListener('loadeddata',()=>{if(state.video===video)video.style.opacity='1';},{once:true,signal});
          video.addEventListener('error',()=>{if(state.video===video)stopVideo(state);},{once:true,signal});
          state.video=video;
          if(state.media?.isConnected)state.media.after(video);else tile.prepend(video);
          video.src='/forge-promptlora-quickpick/preview?'+query;
          video.play().catch(()=>{});
        }
        function imageLoaded(image,url){
          return new Promise(resolve=>{
            if(signal.aborted){resolve(false);return;}
            let done=false;
            const finish=ok=>{
              if(done)return;done=true;
              image.removeEventListener('load',onLoad);image.removeEventListener('error',onError);
              signal.removeEventListener('abort',onAbort);
              resolve(ok);
            };
            const onLoad=()=>finish(true),onError=()=>finish(false),onAbort=()=>finish(false);
            image.addEventListener('load',onLoad,{once:true});image.addEventListener('error',onError,{once:true});
            signal.addEventListener('abort',onAbort,{once:true});
            image.src=url;
          });
        }
        async function loadMedia(tile,state){
          if(state.started||signal.aborted)return;
          state.started=true;
          try{
            const manifest=await folderManifest(state.key);
            if(signal.aborted||!tile.isConnected)return;
            if(!state.visible){state.started=false;return;}
            const record=Object.hasOwn(manifest,state.name)?manifest[state.name]:null;
            state.record=record;
            if(!record||!['video','image'].includes(record.kind)){tile.classList.add('lqp-tile--empty');return;}
            if(record.kind==='video'){
              tile.append(el('span',{class:'lqp-video-mark',title:'Video preview (hover to play)','aria-hidden':'true'},'▶'));
            }
            const query=new URLSearchParams({key:state.key,name:state.name,v:record.version});
            const image=el('img',{class:'lqp-tile__img',alt:'',decoding:'async','aria-hidden':'true'});
            image.style.pointerEvents='none';state.media=image;tile.prepend(image);
            startVideo(tile,state);
            let ok=await imageLoaded(image,'/forge-promptlora-quickpick/thumbnail?'+query);
            if(!ok&&!signal.aborted&&record.kind==='image'){
              // Rare unsupported formats / unwritable cache: retain the original.
              query.set('ext','auto');ok=await imageLoaded(image,'/forge-promptlora-quickpick/preview?'+query);
            }
            if(!ok&&!signal.aborted){image.remove();state.media=null;tile.classList.add('lqp-tile--empty');}
          }catch(_){if(!signal.aborted&&tile.isConnected)tile.classList.add('lqp-tile--empty');}
        }
        function pump(){
          if(signal.aborted)return;
          while(loading<maxLoading&&queue.length){
            const tile=queue.shift(),state=states.get(tile);
            if(!state)continue;
            state.queued=false;
            if(!state.visible||state.started)continue;
            loading++;
            loadMedia(tile,state).finally(()=>{loading--;pump();});
          }
        }
        function enqueue(tile,state){
          if(state.started||state.queued||signal.aborted)return;
          state.queued=true;queue.push(tile);pump();
        }
        const observerAvailable=typeof IntersectionObserver!=='undefined';
        if(observerAvailable)mediaObserver=new IntersectionObserver(entries=>{
          for(const entry of entries){
            const tile=entry.target,state=states.get(tile);if(!state||signal.aborted)continue;
            state.visible=entry.isIntersecting&&entry.intersectionRatio>0;
            if(state.visible){enqueue(tile,state);startVideo(tile,state);}
            else stopVideo(state);
          }
        },{root:grid,threshold:0.01});
        document.addEventListener('visibilitychange',()=>{
          for(const [tile,state] of states){if(document.hidden)stopVideo(state);else startVideo(tile,state);}
        },{signal});
        function tileFromRow(r){
          const name=r.dataset.name,key=r.dataset.folder||'',favKey=`${key}::${name}`;
          const tile=el('button',{class:'lqp-tile',type:'button',title:name,dataset:{name,folder:key}});
          const cap=el('div',{class:'lqp-tile__caption'},name);
          const star=el('span',{class:'star',title:'Add to favorites / remove'},favorites.includes(favKey)?'★':'☆');
          star.addEventListener('click',e=>{e.stopPropagation();toggleFavorite(favKey,star,r.querySelector('.star'));},{signal});
          tile.addEventListener('click',()=>r.click(),{signal});
          tile.addEventListener('contextmenu',event=>openContextMenu(event,{name,folder:key}),{signal});
          const info=createInfoButton('lqp-tile-info');
          info.addEventListener('click',e=>{e.stopPropagation();openLoraInfo({name,folder:key},wrapper,refreshMenuData);},{signal});
          tile.append(cap,star,info);paintPicked(tile);grid.appendChild(tile);
          const state={name,key,visible:!observerAvailable,started:false,queued:false,media:null,video:null,record:null,hovered:false};
          states.set(tile,state);
          tile.addEventListener('pointerenter',e=>{if(e.pointerType!=='touch'){state.hovered=true;startVideo(tile,state);}},{signal});
          tile.addEventListener('pointerleave',()=>{state.hovered=false;stopVideo(state);},{signal});
          if(mediaObserver)mediaObserver.observe(tile);else enqueue(tile,state);
        }
        const rows=list.querySelectorAll('.lqp-item[data-name]');
        if(!rows.length)grid.append(el('div',{class:'lqp-item',style:{opacity:'0.6'}},'Empty'));
        else rows.forEach(tileFromRow);
        grid.scrollTop=prevScroll;
      }

      btnList.onclick=()=>{viewMode='list';localStorage.setItem(MODE_KEY,'list');applyMode();clearGrid();};
      btnGrid.onclick=()=>{viewMode='grid';localStorage.setItem(MODE_KEY,'grid');applyMode();rebuildGrid();};
      btnS.onclick=()=>{viewSize='s';localStorage.setItem(SIZE_KEY,'s');applySize();};
      btnM.onclick=()=>{viewSize='m';localStorage.setItem(SIZE_KEY,'m');applySize();};
      btnL.onclick=()=>{viewSize='l';localStorage.setItem(SIZE_KEY,'l');applySize();};
      if(!['list','grid'].includes(viewMode))viewMode='list';
      if(!['s','m','l'].includes(viewSize))viewSize='m';
      applyMode();applySize();
      menu.append(left,right);
      menuAnchor.append(menu);

      const folderKeys=()=>[FAVORITES_FOLDER,...Object.keys(State.folders||{})];
      let current=restoreFolder(folderKeys(),readLastFolder(),favorites.length>0);
      let lastRenderKey=null;
      function toggleFavorite(k,...stars){
        const index=favorites.indexOf(k);
        if(index>=0)favorites.splice(index,1);else favorites.unshift(k);
        syncFavorites();
        const on=favorites.includes(k);
        for(const star of stars)if(star)star.textContent=on?'★':'☆';
        if(current===FAVORITES_FOLDER && !on)renderLoras();
      }
      function renderFolders(){
        const previousScroll=left.scrollTop;
        const folders=folderKeys();
        if(!folders.includes(current))current=restoreFolder(folders,readLastFolder(),favorites.length>0);
        left.replaceChildren();
        let active=null;
        folders.forEach(f=>{
          const b=el("button",{class:"lqp-folder"+(f===current?" active":""),type:"button"},f||"(root)");
          if(f===current)active=b;
          b.addEventListener("click",()=>{current=f;saveLastFolder(f);renderFolders();renderLoras();});
          left.appendChild(b);
        });
        left.scrollTop=previousScroll;
        // Scroll only the folder pane, never the main Forge document.
        if(active){
          const r=active.getBoundingClientRect(), l=left.getBoundingClientRect();
          if(r.top<l.top)left.scrollTop+=r.top-l.top;
          else if(r.bottom>l.bottom)left.scrollTop+=r.bottom-l.bottom;
        }
      }

      function listForFolder(folderKey){
        if (folderKey === FAVORITES_FOLDER){
          const items = [];
          favorites.forEach(k=>{
            const [fk, name] = k.split("::");
            if(State.folders[fk] && State.folders[fk].includes(name)) items.push({folder: fk, name});
          });
          // show favorites in alphabetical order without changing storage order
          items.sort((a, b) => a.name.localeCompare(b.name));
          return items;
        } else {
          return (State.folders[folderKey]||[]).map(n=>({folder: folderKey, name: n}));
        }
      }

      function paintPicked(node){
        const picked=catalogSelectionState(selected,{name:node.dataset.name,folder:node.dataset.folder||''});
        node.dataset.picked=picked;
        node.setAttribute('aria-pressed',String(picked==='selected'));
      }
      function refreshPicked(){
        for(const node of menu.querySelectorAll('.lqp-item[data-name],.lqp-tile[data-name]'))paintPicked(node);
      }
      updateMenuSelection=refreshPicked;
      function renderLoras() {
        const q = (search.value || "").toLowerCase().trim();
        const scopeAll = allToggle.querySelector("input").checked;

        const curKey = `${current}||${q}||${scopeAll ? '1' : '0'}`;
        const sameContext = (lastRenderKey === curKey);
        const prevScroll = sameContext ? list.scrollTop : 0;

        list.innerHTML = "";

        let items = [];
        const useGlobal = scopeAll && q.length > 0;
        if (useGlobal){
          Object.keys(State.folders).forEach(fk=> (State.folders[fk]||[]).forEach(n=> items.push({folder: fk, name: n})));
        } else {
          items = listForFolder(current);
        }

        if (q) items = items.filter(it=> it.name.toLowerCase().includes(q));

        if (!items.length) {
          list.append(el("div", { class: "lqp-item", style: { opacity: 0.6, cursor: "default" } }, "Empty"));
          lastRenderKey = curKey;
          list.scrollTop = sameContext ? prevScroll : 0;
          rebuildGrid(!sameContext);
          return;
        }

        items.forEach((it, idx) => {
          const leftName = el("span", {class:"lqp-item-name"}, it.name);
          const tw = State.triggers[it.name];
          const hint = tw && tw.length ? `  —  ${tw.join(", ")}` : "";
          const favKey = `${it.folder}::${it.name}`;
          const star = el("span", { class: "star", title: "Add to favorites / remove" }, (favorites.includes(favKey) ? "★" : "☆"));
          const row = el("button", { class: "lqp-item", type: "button", dataset: { name: it.name, folder: it.folder }, title: `${it.folder ? it.folder + " / " : ""}${it.name}${hint}` }, leftName, star);
          const info = createInfoButton('lqp-inline-info');
          info.addEventListener('click',e=>{e.stopPropagation();openLoraInfo(it,wrapper,refreshMenuData);});
          row.insertBefore(info,star);
          row.addEventListener("click", (e) => {
            if (e.target === star){ 
              toggleFavorite(favKey,star);
              return;
            }
            // Read any pending external prompt edit before applying the selection.
            syncFromPrompt(false);
            lastCatalogName=selectCatalogLora(selected,it,State?.prefs?.[it.name]);
            lastCatalogAction={version:VERSION,tab:tabForTheme,action:selected.has(lastCatalogName)?'add':'remove',requestedWeight:selected.get(lastCatalogName)?.w??null};
            saveLastFolder(current);
            renderBox();
            lastCatalogAction.appliedWeight=selected.get(lastCatalogName)?.w??null;
            updateSelectionDiagnostic();
            window._lqpLastSelection=lastCatalogAction;
          });
          row.addEventListener("contextmenu", (event) => openContextMenu(event, it));
          paintPicked(row);
          list.appendChild(row);
          if (idx===0) row.dataset.first = "1";
        });

        if (sameContext) {
          list.scrollTop = prevScroll;
        } else {
          list.scrollTop = 0;
        }
        lastRenderKey = curKey;
        rebuildGrid(!sameContext);
      }

      async function refreshNow(btn){
        if(btn.disabled)return;
        const revision=++catalogRevision;
        btn.disabled = true; const old = btn.textContent; btn.textContent = "…";
        try{
          const data=await fetchJSON("/forge-promptlora-quickpick/catalog",true);
          if(revision!==catalogRevision)return;
          State.folders=data.folders||{};State.triggers=data.triggers||{};State.prefs=data.prefs||{};window._lqpImgVer=Date.now();
          manifestPromises.clear();
          if(!life.signal.aborted){renderFolders();renderLoras();renderBox(false);}
        }catch(e){if(!life.signal.aborted){btn.title='Refresh failed; try again';console.warn('LoRA Lite refresh:',e);}}
        finally{btn.textContent=old;btn.disabled=false;}
      }

      refreshMenuData=refreshCurrent;

      renderFolders(); renderLoras();
      if(!window.matchMedia('(pointer:coarse)').matches)search.focus({preventScroll:true});
      search.addEventListener("input", renderLoras);
      const allInput = allToggle.querySelector("input");
      allInput.addEventListener("change", () => { 
        localStorage.setItem(allKey, allInput.checked ? "1" : "0");
        renderLoras(); 
      });
      refreshBtn.addEventListener("click", (e)=>{ e.stopPropagation(); refreshNow(refreshBtn); });

      const onDoc=e=>{if(!e.composedPath().includes(wrapper)&&!e.composedPath().some(n=>n?.id==='pl-info-overlay'))closeMenu();};
      document.addEventListener("mousedown",onDoc,opts);
      document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!infoDialog){closeMenu();box.focus({preventScroll:true});}},opts);
    }

    box.addEventListener("mousedown", (e) => {
      if (e.target === box || e.target.classList.contains("lqp-placeholder")) {e.preventDefault();openMenu();}
    });

    box.addEventListener("keydown",e=>{if(e.target===box&&(e.key==="Enter"||e.key===" ")){e.preventDefault();openMenu();}});

    // Keep colors synced with theme/preset changes even before user opens the menu.
    scheduleThemeSync();
    setTimeout(scheduleThemeSync, 0);
    setTimeout(scheduleThemeSync, 200);
    setTimeout(scheduleThemeSync, 700);
    try{
      const themeObserver = new MutationObserver(records=>{if(records.some(r=>!wrapper.contains(r.target)))scheduleThemeSync();});
      const headOrRoot = document.head || document.documentElement;
      themeObserver.observe(document.documentElement, { attributes:true, attributeFilter:["class","style","data-theme","data-mode"] });
      if (document.body) themeObserver.observe(document.body, { attributes:true, attributeFilter:["class","style","data-theme","data-mode"] });
      if (headOrRoot)themeObserver.observe(headOrRoot,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['href','media','disabled']});
      const root=app();
      if(root&&root!==document&&root!==headOrRoot)themeObserver.observe(root,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['class','style','data-theme','data-mode']});
      wrapper._lqpThemeObserver=themeObserver;
    }catch(_){}
    try{
      window.addEventListener("focus", scheduleThemeSync,{signal:themeLife.signal});
      document.addEventListener("visibilitychange", scheduleThemeSync,{signal:themeLife.signal});
    }catch(_){}

    syncFromPrompt(false);
    renderBox(false);

    return { wrapper, getSelected: () => Array.from(selected).filter(([_, obj]) => (obj && obj.on)).map(([name, obj]) => ({ name, weight: (obj && typeof obj.w==='number') ? clamp(obj.w, WEIGHT_MIN, WEIGHT_MAX) : 1.0 })) };
  }

  function findPromptContainerFrom(el){
    for (let n = el; n; n = n.parentElement){
      if (n.id && n.id.includes("_prompt_container")) return n;
    }
    return null;
  }
  function place(wrapper, tab){
    const pref=tab==="img2img"?"img2img":"txt2img";
    const container=qs(`#${pref}_prompt_container`);
    if(!container)return false;
    const negRow=qs(`#${pref}_neg_prompt_row`);
    const neg=qs(`#${pref}_neg_prompt textarea`);
    const anchor=negRow||neg?.closest(".gradio-row, .block, .form")||qs(`#${pref}_neg_prompt`);
    // Preserve the established position immediately after the negative prompt;
    // never insert a sibling outside the actual prompt container.
    if(anchor&&anchor!==container&&container.contains(anchor))anchor.insertAdjacentElement("afterend",wrapper);
    else container.append(wrapper);
    wrapper.style.gridColumn="1 / -1";return true;
  }

  function buildAugmentedPrompt(original, selected){
    let res = original;
    selected.forEach(({name, weight}) => {
      const esc = String(name).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const loraRe = new RegExp(`<lora:${esc}:[^>]+>`, "i");
      if (!loraRe.test(res)) {
        const tok = `<lora:${name}:${Number(weight).toFixed(2)}>`;
        const sep = res.trim().length ? (res.trim().endsWith(",") ? " " : ", ") : "";
        res = res + sep + tok;
      }

      const arr = (window._lqpState && window._lqpState.triggers && window._lqpState.triggers[name]) || [];
      const low = res.toLowerCase();
      const toAdd = arr.filter(w => w && !low.includes(String(w).toLowerCase()));
      if (toAdd.length){
        const sep = res.trim().length ? (res.trim().endsWith(",") ? " " : ", ") : "";
        res = res + sep + toAdd.join(", ");
      }
    });
    return res;
  }

  function getPromptTextareasForGeneration(tab){
    const fields = [];
    const add = (selector) => {
      const ta = qs(selector);
      if (ta && !fields.includes(ta)) fields.push(ta);
    };
    // The main positive prompt is permanently synchronized by QuickPick.
    // Keep temporary injection only for a separate Hires prompt field.
    if (tab === "txt2img") add("#txt2img_hr_prompt textarea");
    return fields;
  }

  function augmentPromptTextareas(textareas, selected){
    const changed = [];
    const baseOriginal = (textareas[0] && textareas[0].value) || "";
    textareas.forEach((ta) => {
      if (!ta) return;
      const original = ta.value || "";
      const promptForAugment = original.trim() ? original : baseOriginal;
      const augmented = buildAugmentedPrompt(promptForAugment, selected);
      if (augmented === original) return;
      ta.value = augmented;
      ta.dispatchEvent(new Event("input", { bubbles: true }));
      changed.push({ ta, original });
    });
    return () => {
      changed.forEach(({ ta, original }) => {
        ta.value = original;
        ta.dispatchEvent(new Event("input", { bubbles: true }));
      });
    };
  }

  function selectedForTab(tab){
    const selFn = (window._lqpGetSelected || {})[tab];
    if (!selFn) return [];
    return selFn() || [];
  }

  function temporarilyAugmentTabPrompts(tab){
    const promptTextareas = getPromptTextareasForGeneration(tab);
    if (!promptTextareas.length) return false;
    const sel = selectedForTab(tab);
    if (!sel.length) return false;
    const restore = augmentPromptTextareas(promptTextareas, sel);
    setTimeout(restore, 400);
    return true;
  }

  function isHiresActionElement(target){
    const btn = target && target.closest && target.closest("button, input[type='button'], [role='button']");
    if (!btn) return false;
    if (btn.id === "txt2img_generate" || btn.id === "img2img_generate") return false;
    const text = [
      btn.id,
      btn.getAttribute && btn.getAttribute("title"),
      btn.getAttribute && btn.getAttribute("aria-label"),
      btn.getAttribute && btn.getAttribute("value"),
      btn.textContent,
      btn.className,
      btn.dataset && Object.values(btn.dataset).join(" "),
    ].filter(Boolean).join(" ").toLowerCase();
    return /(^|[_\W])(hi[-\s]?res|hires|high[-\s]?res|upscale|upscaler)([_\W]|$)/.test(text);
  }

  function installGenerateHook() {
    qsa("#txt2img_generate, #img2img_generate").forEach((btn) => {
      if (btn.dataset._lqp_hooked) return;
      btn.dataset._lqp_hooked = "1";
      btn.addEventListener("click", () => {
        const tab = btn.id.startsWith("img2img") ? "img2img" : "txt2img";
        temporarilyAugmentTabPrompts(tab);
      }, true);
    });
  }

  function installHiresActionHook(){
    if (window._lqpHiresActionHooked) return;
    window._lqpHiresActionHooked = true;
    document.addEventListener("click", (event) => {
      if (!isHiresActionElement(event.target)) return;
      temporarilyAugmentTabPrompts("txt2img");
    }, true);
  }

  if (window.__LQP_TEST__) window._lqpTest = { buildAugmentedPrompt, augmentPromptTextareas, isHiresActionElement, initialWeight, selectCatalogLora, catalogSelectionState, restoreFolder };

  let mounting=false;
  async function mount() {
    if(mounting)return;
    mounting=true;
    const tick = async () => {
      const hasTxt = !!qs("#txt2img_prompt_container");
      const hasImg = !!qs("#img2img_prompt_container");
      if (!hasTxt && !hasImg) { setTimeout(mount, 200); return; }
      const needData = !window._lqpDataLoaded;
      if (needData){
        try{
          const data=await fetchJSON("/forge-promptlora-quickpick/catalog",true);
          State.folders=data.folders||{};State.triggers=data.triggers||{};State.prefs=data.prefs||{};window._lqpDataLoaded=true;
        }catch(e){setTimeout(mount,1000);return;}
      }
      if (hasTxt && !qs("#"+EXT_ID)) {
        const { wrapper, getSelected } = createUI(EXT_ID);
        place(wrapper, "txt2img");
        (window._lqpGetSelected || (window._lqpGetSelected={})).txt2img = getSelected;
      }
      if (hasImg && !qs("#"+EXT_ID_IMG2IMG)) {
        const { wrapper, getSelected } = createUI(EXT_ID_IMG2IMG);
        place(wrapper, "img2img");
        (window._lqpGetSelected || (window._lqpGetSelected={})).img2img = getSelected;
      }
      // No temporary generation-time prompt mutations.

    };
    try { await tick(); } finally { mounting=false; }
  }
  document.addEventListener("DOMContentLoaded", () => setTimeout(mount, 300));
  document.addEventListener("click", () => setTimeout(mount, 300));
})();
;(function(){try{if(!document.getElementById('lqp-grid-style3')){var s=document.createElement('style');s.id='lqp-grid-style3';s.textContent='/* Safe CSS toggle: hide the other view purely by CSS */\n#lora-quickpick .lqp-grid{ width:100% }\n#lora-quickpick .lqp-list{ width:100% }\n#lora-quickpick:has(.lqp-btn-list.is-active) .lqp-grid{ display:none !important; }\n#lora-quickpick:has(.lqp-btn-grid.is-active) .lqp-list{ display:none !important; }\n/* Extra safety if both active due to theme: prefer list */\n#lora-quickpick:has(.lqp-btn-list.is-active):has(.lqp-btn-grid.is-active) .lqp-grid{ display:none !important; }';document.head.appendChild(s);}}catch(_){}})();

;(function(){
  try {
    if (!document.getElementById('lqp-grid-style4')) {
      var s = document.createElement('style');
      s.id = 'lqp-grid-style4';
      s.textContent = '/* Honor inline display:none from original JS even if themes use !important */\n#lora-quickpick .lqp-grid[style*=\'display: none\']{ display:none !important; height:0 !important; padding:0 !important; margin:0 !important; overflow:hidden !important; }\n#lora-quickpick .lqp-list[style*=\'display: none\']{ display:none !important; }\n#lora-quickpick .lqp-grid{ width:100% !important; }\n#lora-quickpick .lqp-list{ width:100% !important; }';
      document.head.appendChild(s);
    }
  } catch (e) { /* no-op */ }
})();

;(function(){try{if(!document.getElementById('lqp-ui-tweaks')){var s=document.createElement('style');s.id='lqp-ui-tweaks';s.textContent='/* UI tweaks: taller box + tighter action buttons */\n#lora-quickpick .lqp-box{ min-height:48px; padding-top:.45rem; padding-bottom:.45rem; }\n#lora-quickpick .lqp-actions{ top:4px; }\n#lora-quickpick .lqp-actions .lqp-btn{ padding:.12rem .38rem; font-size:.9rem; line-height:1; border-radius:.5rem; }\n#lora-quickpick .lqp-btn{ /* general buttons a bit tighter too */ padding:.18rem .48rem; }';document.head.appendChild(s);} }catch(_){}})();

;(function(){try{if(!document.getElementById('lqp-layout-tweaks')){var s=document.createElement('style');s.id='lqp-layout-tweaks';s.textContent='/* Layout tweaks: narrower left, wider right, taller menu */\n#lora-quickpick .lqp-left{ width:200px !important; }\n#lora-quickpick .lqp-right{ flex:1 1 auto; }\n';document.head.appendChild(s);}}catch(_){}})();

;(function(){try{if(!document.getElementById('lqp-width-tweak')){var s=document.createElement('style');s.id='lqp-width-tweak';s.textContent='/* Widen the dropdown/menu to full container width */\n#lora-quickpick .lqp-right{ min-width:0 !important; }';document.head.appendChild(s);}}catch(_){}})();

;(function(){try{if(!document.getElementById('lqp-actions-tweak')){var s=document.createElement('style');s.id='lqp-actions-tweak';s.textContent='/* Actions bar: bigger icons, tighter compact spacing, centered vertically */\n#lora-quickpick .lqp-box{ min-height:48px; }\n#lora-quickpick .lqp-actions{ display:flex !important; align-items:center; gap:.25rem; top:6px !important; }\n#lora-quickpick .lqp-actions .lqp-btn{ margin:0; padding:.16rem .38rem; font-size:1.06rem; line-height:1; }\n#lora-quickpick .lqp-actions .lqp-btn .lqp-ico{ font-size:1.06rem; line-height:1; }';document.head.appendChild(s);}}catch(_){}})();

;(function(){
  try {
    function dup(id){
      var s = document.getElementById(id);
      if(!s || document.getElementById(id+'-img2img')) return;
      var s2 = document.createElement('style');
      s2.id = id+'-img2img';
      s2.textContent = s.textContent.replaceAll('#lora-quickpick', '#lora-quickpick-img2img');
      document.head.appendChild(s2);
    }
    dup('lqp-grid-style');
    dup('lqp-grid-style3');
    dup('lqp-grid-style4');
    dup('lqp-ui-tweaks');
    dup('lqp-layout-tweaks');
    dup('lqp-width-tweak');
    dup('lqp-actions-tweak');
  } catch(_){}
})();
/* LQP img2img CSS mirror (append-only, no style changes) */
(function(){
  var IDS = ['lqp-style','lqp-grid-style','lqp-grid-style3','lqp-grid-style4','lqp-ui-tweaks','lqp-layout-tweaks','lqp-width-tweak','lqp-actions-tweak'];
  function mirror(id){
    try{
      if(document.getElementById(id+'-img2img')) return;
      var s = document.getElementById(id);
      if(!s || !s.textContent) return;
      var s2 = document.createElement('style');
      s2.id = id+'-img2img';
      s2.textContent = s.textContent.replaceAll('#lora-quickpick', '#lora-quickpick-img2img');
      document.head.appendChild(s2);
    }catch(_){}
  }
  var mo = new MutationObserver(function(){ IDS.forEach(mirror); });
  mo.observe(document.head || document.documentElement, { childList:true, subtree:true });
  IDS.forEach(mirror);
})();
