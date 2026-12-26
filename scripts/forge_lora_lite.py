# Forge LoRA Lite v1.0.3 — retained QuickPick backend; see LICENSE.md.

import os, json, shutil, math, struct, tempfile, threading, time, hashlib, subprocess, io
from collections import OrderedDict
from pydantic import BaseModel
from fastapi import HTTPException
from typing import List
from fastapi import FastAPI
import gradio as gr
from modules import script_callbacks, shared

# --- LoRA QuickPick: filter out ONLY asyncio WinError 10054 noise (robust) ---
import logging as _lqp_logging
def _lqp_is_10054(record):
    try:
        # 1) Check exception info carried by the log record
        exc_info = getattr(record, "exc_info", None)
        if exc_info and isinstance(exc_info, tuple):
            _etype, _e, _tb = exc_info
            if isinstance(_e, ConnectionResetError) or getattr(_e, "winerror", None) == 10054:
                return True
        # 2) Check formatted message text for Proactor callback and code 10054
        msg = record.getMessage() if hasattr(record, "getMessage") else str(getattr(record, "msg", ""))
        if "_ProactorBasePipeTransport._call_connection_lost" in msg and "10054" in msg:
            return True
    except Exception:
        pass
    return False

class _LQPAsyncio10054Filter(_lqp_logging.Filter):
    def filter(self, record):
        try:
            # Only target asyncio logger at ERROR level spam from Windows Proactor
            if str(getattr(record, "name", "")).startswith("asyncio") and getattr(record, "levelno", 0) >= _lqp_logging.ERROR:
                if _lqp_is_10054(record):
                    return False  # drop just this benign noise
        except Exception:
            pass
        return True

_lqp_logging.getLogger("asyncio").addFilter(_LQPAsyncio10054Filter())
# --- /end minimal filter ---


EXTS = ('.safetensors', '.pt', '.ckpt', '.bin')
VIDEO_EXTS = ('.mp4', '.webm')
PREVIEW_EXTS = ('.png', '.jpg', '.jpeg', '.webp', '.jxl', '.avif', '.heif', '.gif', '.mp4', '.webm')
CANDIDATE_DIRNAMES = ['Lora','LoRA','LORAs','Loras','loras','lora']

def _split_paths(raw: str):
    if not raw: return []
    seps = [';']
    if os.name != 'nt': seps.append(':')
    arr = [raw]
    for s in seps:
        tmp = []
        for p in arr: tmp.extend(p.split(s))
        arr = tmp
    out = []
    for p in arr:
        p = p.strip().strip('"')
        if p: out.append(os.path.abspath(os.path.expanduser(p)))
    return out

def _append(paths: list, path: str, seen: set):
    if not path: return
    try:
        ap = os.path.abspath(path)
        if os.path.isdir(ap) and ap not in seen:
            seen.add(ap); paths.append(ap)
    except: pass

def _get_lora_roots():
    """
    Return a single logical root for LoRA files.
    Preference order:
    1) Explicit lora_dir option (settings).
    2) --lora-dir from cmd opts.
    3) LORA_DIR / LORAS_DIR env vars.
    4) First existing autodetected models/... candidate.
    5) First existing cwd/models/... candidate.
    """
    # 1) shared opts: lora_dir
    try:
        ldir = getattr(shared.opts, 'lora_dir', None)
        if ldir:
            for p in _split_paths(ldir):
                ap = os.path.abspath(p)
                if os.path.isdir(ap):
                    return [ap]
    except:
        pass

    # 2) cmd opts: --lora-dir or args.lora_dir
    try:
        args = getattr(shared, 'cmd_opts', None)
        # legacy: argv-like list / tuple
        if isinstance(args, (list, tuple)):
            for i, a in enumerate(args):
                if a == '--lora-dir' and i + 1 < len(args):
                    for p in _split_paths(args[i+1]):
                        ap = os.path.abspath(p)
                        if os.path.isdir(ap):
                            return [ap]
        else:
            val = getattr(args, 'lora_dir', None)
            if val:
                for p in _split_paths(val):
                    ap = os.path.abspath(p)
                    if os.path.isdir(ap):
                        return [ap]
    except:
        pass

    # 3) environment variables
    for key in ('LORA_DIR', 'LORAS_DIR'):
        raw = os.environ.get(key, '') or ''
        for p in _split_paths(raw):
            ap = os.path.abspath(p)
            if os.path.isdir(ap):
                return [ap]

    # 4) autodetect under models_path / model_path
    try:
        base = getattr(shared, 'models_path', None) or getattr(shared, 'model_path', None)
        if base:
            for d in CANDIDATE_DIRNAMES:
                ap = os.path.abspath(os.path.join(base, d))
                if os.path.isdir(ap):
                    return [ap]
    except:
        pass

    # 5) fallback: cwd/models/...
    here = os.getcwd()
    for d in CANDIDATE_DIRNAMES:
        ap = os.path.abspath(os.path.join(here, 'models', d))
        if os.path.isdir(ap):
            return [ap]

    return []


def _inode(path):
    try:
        st = os.stat(path, follow_symlinks=True)
        return (getattr(st,'st_dev',0), getattr(st,'st_ino',0))
    except:
        return (0, hash(os.path.realpath(path)) & 0xFFFFFFFF)

def _normalize_words(raw):
    if raw is None: return []
    if isinstance(raw, list):
        return [w.strip() for item in raw for w in str(item).split(',') if w.strip()]
    return [w.strip() for w in str(raw).replace('\r', '').replace('\n', ',').split(',') if w.strip()]


# Shared with ComfyUI-PromptLora: <model stem>.json, without a new settings file.
_ACTIVATION_KEYS = ('activation text', 'activation_text', 'activation', 'trigger',
                    'triggers', 'trigger_words', 'activation_tags', 'trainedWords',
                    'triggerWords', 'trained_words', 'modelspec.trigger_words')
_INFO_LOCK = threading.RLock()


def _read_json_object(path, strict=False):
    try:
        with open(path, 'r', encoding='utf-8-sig') as f:
            data = json.load(f)
        if not isinstance(data, dict):
            raise ValueError('Metadata must be a JSON object')
        return data
    except FileNotFoundError:
        return {}
    except (OSError, ValueError):
        if strict: raise
        return {}


def _preferred_weight(data):
    for key in ('preferred weight', 'preferred_weight'):
        if key in data:
            try:
                value = float(data[key])
                if math.isfinite(value) and -4 <= value <= 4:
                    return value
            except (TypeError, ValueError, OverflowError):
                pass
    return None


def _activation_value(data):
    for key in _ACTIVATION_KEYS:
        if key in data:
            return _normalize_words(data[key])
    return None


def _load_sidecars(dirp, filep, header=None):
    name, ext = os.path.splitext(filep)
    base = os.path.join(dirp, name)
    # The canonical JSON takes priority even for empty activation text or zero weight.
    candidates = [base+'.json', base+f'_{ext.lstrip(".").lower()}.json',
                  base+f'-{ext.lstrip(".").lower()}.json', base+'.sq_lora.json',
                  base+'.metadata.json', base+'.civitai.info']
    triggers, weight, weight_set = None, None, False
    for path in candidates:
        data = _read_json_object(path)
        if triggers is None: triggers = _activation_value(data)
        if not weight_set:
            weight = _preferred_weight(data)
            # Null is an explicit reset to default, overriding other sidecars.
            weight_set = weight is not None or ('preferred weight' in data and data['preferred weight'] is None)
        if triggers is not None and weight_set: break
    if triggers is None:
        try:
            with open(base+'.txt', 'r', encoding='utf-8-sig') as f:
                triggers = _normalize_words(f.readline().strip())
        except (OSError, UnicodeError): pass
    if header:
        if triggers is None: triggers = _activation_value(header)
        if not weight_set: weight = _preferred_weight(header)
    return triggers or [], weight


def _read_header_metadata(path):
    # Only the JSON header, never torch.load() or tensor weights.
    if not path.lower().endswith('.safetensors'): return {}
    try:
        with open(path, 'rb') as f:
            prefix = f.read(8)
            if len(prefix) != 8: return {}
            length = struct.unpack('<Q', prefix)[0]
            if not 0 < length <= min(32 * 1024 * 1024, os.fstat(f.fileno()).st_size - 8): return {}
            data = json.loads(f.read(length))
        meta = data.get('__metadata__', {}) if isinstance(data, dict) else {}
        return meta if isinstance(meta, dict) else {}
    except (OSError, ValueError, struct.error): return {}


def _training_tags(meta):
    freq = meta.get('ss_tag_frequency', {})
    if isinstance(freq, str):
        try: freq = json.loads(freq)
        except ValueError: return []
    totals = {}
    if isinstance(freq, dict):
        for dataset in freq.values():
            if not isinstance(dataset, dict): continue
            for tag, count in dataset.items():
                if tag in ('[EOS]', '[BOS]'): continue
                try:
                    count = int(count)
                    if count > 0: totals[tag] = totals.get(tag, 0) + count
                except (TypeError, ValueError, OverflowError): pass
    return [{'tag': tag, 'count': count} for tag, count in sorted(totals.items(), key=lambda x: -x[1])[:200]]


def _info_model(key, name):
    # Use the exact catalog folder + stem, not a path provided by the browser.
    if not name or name in ('.', '..') or any(c in name for c in ('/', '\\', '\x00', ':')):
        raise HTTPException(400, 'Invalid LoRA name')
    folder = _folder_for_key(key)
    if not folder: raise HTTPException(404, 'LoRA folder not found')
    matches = [os.path.join(folder, f) for f in os.listdir(folder)
               if os.path.splitext(f)[0] == name and os.path.splitext(f)[1].lower() in EXTS
               and os.path.isfile(os.path.join(folder, f))]
    if not matches: raise HTTPException(404, 'LoRA not found')
    if len(matches) != 1: raise HTTPException(409, 'Several model files have the same name in this folder')
    return matches[0]


def _info_preview(model, ext=None):
    """Match only sidecars in the model's actual folder; prefer video in auto mode."""
    folder, filename = os.path.split(model)
    stem = os.path.splitext(filename)[0]
    images = tuple(e for e in PREVIEW_EXTS if e not in VIDEO_EXTS)
    extensions = images if ext == 'image' else (ext,) if ext else (*VIDEO_EXTS, *images)
    variants = tuple(dict.fromkeys((stem, stem.replace(' ', '_'), stem.replace('_', ' '))))
    # Case-sensitive exact matches first, then tolerate uppercase extensions and
    # the usual case-insensitive preview names seen on Windows.
    try:
        entries = sorted(os.listdir(folder))
    except OSError:
        return None
    by_lower = {}
    for entry in entries:
        by_lower.setdefault(entry.casefold(), entry)
    for variant in variants:
        for extension in extensions:
            for marker in ('', '.preview'):
                name = variant + marker + extension
                for candidate in (name, by_lower.get(name.casefold())):
                    if candidate:
                        path = os.path.join(folder, candidate)
                        if os.path.isfile(path):
                            return path
    return None


def _preview_kind(path):
    if not path:
        return None
    return 'video' if os.path.splitext(path)[1].lower() in VIDEO_EXTS else 'image'


def _preview_response(path):
    from fastapi.responses import FileResponse
    from mimetypes import guess_type
    ext = os.path.splitext(path)[1].lower()
    media_type = {'.mp4': 'video/mp4', '.webm': 'video/webm', '.jxl': 'image/jxl',
                  '.avif': 'image/avif', '.heif': 'image/heif'}.get(ext) or guess_type(path)[0]
    # Starlette's FileResponse supports range requests on current Forge versions.
    return FileResponse(path, media_type=media_type, headers={'Cache-Control': 'private, max-age=604800'})


# Small local thumbnails: use only known preview sidecars, never model weights.
_THUMB_EDGE = 384
_THUMB_FORMAT = 'webp384-v1'
_THUMB_CACHE_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), '.preview-cache')
_THUMB_CACHE_LIMIT = 256 * 1024 * 1024
_THUMB_LOCKS = [threading.Lock() for _ in range(32)]
_THUMB_SLOTS = threading.BoundedSemaphore(2)
_THUMB_PRUNE_LOCK = threading.Lock()
_thumb_last_prune = 0.0
_PREVIEW_INDEX_LOCK = threading.RLock()
_PREVIEW_INDEX = OrderedDict()


def _preview_version(path):
    try:
        st = os.stat(path)
        key = (os.path.normcase(os.path.abspath(path)), st.st_size, st.st_mtime_ns,
               st.st_ctime_ns, st.st_ino)
        return hashlib.sha256(repr(key).encode('utf-8', 'surrogatepass')).hexdigest()[:32]
    except OSError:
        return None


def _scan_preview_folder(folder):
    # One directory scan for all LoRAs in a folder; no per-card directory walk,
    # no safetensors headers read. Use the same preview naming precedence.
    entries = {}
    exact = {}
    models = {}
    with os.scandir(folder) as listing:
        for entry in sorted(listing, key=lambda e: e.name):
            stem, ext = os.path.splitext(entry.name)
            ext = ext.lower()
            if ext not in EXTS + PREVIEW_EXTS or not entry.is_file():
                continue
            if ext in EXTS:
                models[stem] = models.get(stem, 0) + 1
            else:
                exact[entry.name] = entry.path
                entries.setdefault(entry.name.casefold(), entry.path)
    images = tuple(e for e in PREVIEW_EXTS if e not in VIDEO_EXTS)
    def find(stem, extensions):
        for variant in dict.fromkeys((stem, stem.replace(' ', '_'), stem.replace('_', ' '))):
            for extension in extensions:
                for marker in ('', '.preview'):
                    name = variant + marker + extension
                    path = exact.get(name) or entries.get(name.casefold())
                    if path:
                        return path
        return None
    records = {}
    for stem, count in models.items():
        if count != 1:
            continue
        media = find(stem, (*VIDEO_EXTS, *images))
        if not media:
            continue
        kind = _preview_kind(media)
        poster = find(stem, images) if kind == 'video' else media
        media_version = _preview_version(media)
        if not media_version:
            continue
        poster_version = _preview_version(poster) if poster else None
        if not poster_version:
            poster = None
        version = hashlib.sha256((media_version + (poster_version or '') + _THUMB_FORMAT).encode()).hexdigest()[:32]
        records[stem] = {'kind': kind, 'version': version, 'media': media, 'poster': poster}
    return records


def _preview_records(key, refresh=False):
    folder = _folder_for_key(key)
    if not folder:
        raise HTTPException(404, 'LoRA folder not found')
    now = time.monotonic()
    with _PREVIEW_INDEX_LOCK:
        cached = _PREVIEW_INDEX.get(folder)
        if not refresh and cached and now - cached[0] < 30:
            _PREVIEW_INDEX.move_to_end(folder)
            return cached[1]
    try:
        records = _scan_preview_folder(folder)
    except OSError:
        raise HTTPException(404, 'LoRA folder not available')
    with _PREVIEW_INDEX_LOCK:
        _PREVIEW_INDEX[folder] = (time.monotonic(), records)
        _PREVIEW_INDEX.move_to_end(folder)
        while len(_PREVIEW_INDEX) > 64:
            _PREVIEW_INDEX.popitem(last=False)
    return records


def _thumbnail_record(key, name, version):
    if not name or name in ('.', '..') or any(c in name for c in ('/', chr(92), chr(0), ':')):
        raise HTTPException(400, 'Invalid LoRA name')
    record = _preview_records(key).get(name)
    if not record or (version and version != record['version']):
        record = _preview_records(key, refresh=True).get(name)
    if not record:
        raise HTTPException(404, 'Preview not found')
    # Re-stat source files to avoid serving stale thumbnails under an old URL,
    # even if a preview is replaced between the manifest and thumbnail request.
    media_version = _preview_version(record['media'])
    poster_version = _preview_version(record['poster']) if record['poster'] else None
    current = hashlib.sha256(((media_version or '') + (poster_version or '') + _THUMB_FORMAT).encode()).hexdigest()[:32]
    if not media_version or current != record['version']:
        record = _preview_records(key, refresh=True).get(name)
    if not record or (version and version != record['version']):
        raise HTTPException(409, 'Preview changed; refresh the folder')
    return record


def _video_frame(path):
    # FFmpeg is optional: never install or download a new executable.
    executable = shutil.which('ffmpeg')
    if not executable:
        try:
            import imageio_ffmpeg
            executable = imageio_ffmpeg.get_ffmpeg_exe()
        except (ImportError, OSError, RuntimeError):
            return None
    try:
        result = subprocess.run(
            [executable, '-nostdin', '-loglevel', 'error', '-threads', '1',
             '-protocol_whitelist', 'file,pipe', '-i', path, '-map', '0:v:0', '-frames:v', '1',
             '-vf', 'scale=384:384:force_original_aspect_ratio=decrease',
             '-f', 'image2pipe', '-vcodec', 'png', 'pipe:1'],
            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=15,
            creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0), check=True)
        return result.stdout or None
    except (OSError, subprocess.SubprocessError):
        return None


def _make_thumbnail(record, dest):
    from PIL import Image, ImageOps
    def encode(source):
        try:
            with Image.open(source) as image:
                if image.width * image.height > 64_000_000:
                    return False
                if image.format == 'JPEG':
                    image.draft('RGB', (_THUMB_EDGE, _THUMB_EDGE))
                image = ImageOps.exif_transpose(image)
                image.thumbnail((_THUMB_EDGE, _THUMB_EDGE), Image.Resampling.LANCZOS)
                if image.mode not in ('RGB', 'RGBA'):
                    image = image.convert('RGBA' if 'transparency' in image.info else 'RGB')
                image.save(dest, format='WEBP', quality=78, method=3)
            return True
        except (OSError, ValueError, Image.DecompressionBombError):
            return False
    if record['poster'] and encode(record['poster']):
        return True
    if record['kind'] == 'video':
        frame = _video_frame(record['media'])
        if frame:
            return encode(io.BytesIO(frame))
    return False


def _prune_thumbnail_cache():
    global _thumb_last_prune
    if not _THUMB_PRUNE_LOCK.acquire(blocking=False):
        return
    try:
        now = time.monotonic()
        if now - _thumb_last_prune < 30:
            return
        _thumb_last_prune = now
        entries = []
        with os.scandir(_THUMB_CACHE_DIR) as listing:
            for entry in listing:
                if entry.name.endswith('.webp') and entry.is_file(follow_symlinks=False):
                    try:
                        st = entry.stat(follow_symlinks=False)
                        entries.append((st.st_mtime, st.st_size, entry.path))
                    except OSError:
                        continue
        total = sum(item[1] for item in entries)
        for _, size, path in sorted(entries):
            if total <= _THUMB_CACHE_LIMIT:
                break
            try:
                os.unlink(path)
                total -= size
            except OSError:
                continue
    except OSError:
        pass
    finally:
        _THUMB_PRUNE_LOCK.release()


def _thumbnail_file(record):
    version = record['version']
    target = os.path.join(_THUMB_CACHE_DIR, version + '.webp')
    lock = _THUMB_LOCKS[int(version[:4], 16) % len(_THUMB_LOCKS)]
    with lock:
        if os.path.isfile(target):
            return target
        tmp = None
        try:
            os.makedirs(_THUMB_CACHE_DIR, exist_ok=True)
            with _THUMB_SLOTS:
                fd, tmp = tempfile.mkstemp(suffix='.tmp', dir=_THUMB_CACHE_DIR)
                os.close(fd)
                if not _make_thumbnail(record, tmp):
                    return None
                media_version = _preview_version(record['media'])
                poster_version = _preview_version(record['poster']) if record['poster'] else None
                actual = hashlib.sha256(((media_version or '') + (poster_version or '') + _THUMB_FORMAT).encode()).hexdigest()[:32]
                if not media_version or actual != version:
                    return None
                os.replace(tmp, target)
            _prune_thumbnail_cache()
            return target if os.path.isfile(target) else None
        except (OSError, ValueError, ImportError, RuntimeError):
            # Unsupported or damaged image, read-only cache, missing WebP codec:
            # the browser may still display the original or play the video.
            return None
        finally:
            if tmp and os.path.exists(tmp):
                try:
                    os.unlink(tmp)
                except OSError:
                    pass


def _lora_info(key, name):
    path = _info_model(key, name)
    base = os.path.splitext(path)[0]
    header = _read_header_metadata(path)
    meta = dict(header)
    meta.update(_read_json_object(base+'.metadata.json'))
    civ = _read_json_object(base+'.civitai.info')
    meta.update(_read_json_object(base+'.sq_lora.json'))
    meta.update(_read_json_object(base+'.json'))
    triggers, weight = _load_sidecars(os.path.dirname(path), os.path.basename(path), header)
    preview = _info_preview(path)
    # Only selected metadata and tag counts are sent, never filesystem paths or model data.
    return {'name': name, 'filename': os.path.basename(path), 'folder': key,
            'file_size': os.path.getsize(path),
            'base_model': str(meta.get('ss_sd_model_name') or civ.get('baseModel') or meta.get('modelspec.architecture') or ''),
            'date_trained': str(meta.get('ss_training_date') or meta.get('ss_training_finished_at') or ''),
            'dataset_size': str(meta.get('ss_num_train_images') or ''),
            'description': str(civ.get('description') or meta.get('description') or ''),
            'activation_text': ', '.join(triggers), 'triggers': triggers,
            'preferred_weight': weight, 'negative_text': str(meta.get('negative text') or ''),
            'notes': str(meta.get('notes') or ''), 'tags': _training_tags(meta),
            'preview': _preview_kind(preview)}


class LoraInfoEdit(BaseModel):
    key: str = ''
    name: str
    activation_text: str
    preferred_weight: float | None = None
    negative_text: str = ''
    notes: str = ''


def _save_lora_info(edit):
    if edit.preferred_weight is not None and (not math.isfinite(edit.preferred_weight) or not -4 <= edit.preferred_weight <= 4):
        raise HTTPException(400, 'Preferred weight must be between -4 and 4')
    if any(len(x) > 150000 for x in (edit.activation_text, edit.negative_text, edit.notes)):
        raise HTTPException(400, 'Metadata text is too long')
    with _INFO_LOCK:
        model = _info_model(edit.key, edit.name)
        sidecar = os.path.splitext(model)[0] + '.json'
        if os.path.islink(sidecar): raise HTTPException(400, 'Linked metadata file is not edited')
        tmp = None
        try:
            # Refuse damaged existing JSON rather than silently discard unrelated settings.
            meta = _read_json_object(sidecar, strict=True)
            meta.update({'activation text': edit.activation_text, 'negative text': edit.negative_text, 'notes': edit.notes})
            meta['preferred weight'] = edit.preferred_weight
            meta.pop('preferred_weight', None)
            with tempfile.NamedTemporaryFile(mode='w', encoding='utf-8', dir=os.path.dirname(sidecar), prefix='.promptlora-', suffix='.tmp', delete=False) as f:
                tmp = f.name
                json.dump(meta, f, ensure_ascii=False, indent=4, allow_nan=False)
            os.replace(tmp, sidecar)
        except (OSError, ValueError) as exc:
            raise HTTPException(500, f'Cannot save metadata: {exc}') from exc
        finally:
            if tmp and os.path.exists(tmp): os.unlink(tmp)
        return _lora_info(edit.key, edit.name)


def _scan_root(root):
    folders, trig_map, w_map, seen = {}, {}, {}, set()
    for cur, dirs, files in os.walk(root, followlinks=True):
        key = _inode(cur)
        if key in seen:
            dirs[:] = []
            continue
        seen.add(key)
        rel = os.path.relpath(cur, root)
        rel = '' if rel == '.' else rel.replace('\\','/')
        for f in files:
            fl = f.lower()
            if any(fl.endswith(e) for e in EXTS):
                name = os.path.splitext(f)[0]
                folders.setdefault(rel, []).append(name)
                t, pw = _load_sidecars(cur, f)
                if t: trig_map[name] = t
                if pw is not None: w_map[name] = pw
    for k in list(folders.keys()): folders[k].sort(key=lambda s: s.lower())
    return folders, trig_map, w_map

def _merge():
    roots = _get_lora_roots()
    out_folders, out_trig, out_w = {}, {}, {}
    need_prefix = len(roots) > 1
    for base in roots:
        folders, trig, wmap = _scan_root(base)
        tag = os.path.basename(base) or os.path.basename(os.path.dirname(base))
        for sub, names in folders.items():
            key = f'[{tag}]/{sub}' if (need_prefix and sub) else (f'[{tag}]' if need_prefix else sub)
            out_folders.setdefault(key, []).extend(names)
        for k,v in trig.items(): out_trig[k] = v
        for k,v in wmap.items(): out_w[k] = v
    return out_folders, out_trig, out_w


def _folder_for_key(key: str):
    """Resolve a displayed folder key, including a directory symlink inside a LoRA root."""
    rel = (key or '').replace('\\', '/').strip('/')
    tag = None
    if rel.startswith('['):
        try:
            end = rel.index(']')
            tag = rel[1:end]
            rel = rel[end + 1:].strip('/')
        except ValueError:
            return None
    if any(part in ('', '.', '..') for part in rel.split('/') if rel) or '..' in rel:
        return None

    for base in _get_lora_roots():
        base_tag = os.path.basename(base) or os.path.basename(os.path.dirname(base))
        if tag and tag != base_tag:
            continue
        # Check the lexical path, not realpath(). A directory symlink located
        # under the configured LoRA root may intentionally point to an external
        # training-output folder. Dot segments have already been rejected above.
        root = os.path.abspath(base)
        folder = os.path.abspath(os.path.join(root, *rel.split('/'))) if rel else root
        try:
            if os.path.commonpath([root, folder]) != root or not os.path.isdir(folder):
                continue
        except ValueError:
            continue
        return folder
    return None

def _lora_file_for_delete(key: str, name: str):
    """Resolve one QuickPick item to a model file, without allowing path traversal."""
    stem = (name or '').strip()
    if not stem or stem != os.path.basename(stem) or os.path.splitext(stem)[1]:
        return None

    folder = _folder_for_key(key)
    if not folder:
        return None
    try:
        for filename in os.listdir(folder):
            candidate_stem, ext = os.path.splitext(filename)
            if candidate_stem == stem and ext.lower() in EXTS:
                return folder, os.path.join(folder, filename)
    except OSError:
        return None
    return None

def _associated_lora_files(model_path: str):
    """Return the model and its Forge/QuickPick preview and metadata sidecars."""
    model_stem, model_ext = os.path.splitext(model_path)
    targets = [model_path]
    known = {os.path.normcase(model_path)}

    def add(path):
        key = os.path.normcase(path)
        if os.path.isfile(path) and key not in known:
            known.add(key)
            targets.append(path)

    for suffix in ('', '.preview'):
        for ext in PREVIEW_EXTS:
            add(model_stem + suffix + ext)
    for sidecar in (
        model_stem + '.json',
        model_stem + '_' + model_ext.lstrip('.').lower() + '.json',
        model_stem + '-' + model_ext.lstrip('.').lower() + '.json',
        model_stem + '.civitai.info',
        model_stem + '.metadata.json',
        model_stem + '.sq_lora.json',
        model_stem + '.txt',
    ):
        add(sidecar)

    # Forge writes its preview as <model-name>.<samples_format>. Any custom
    # image format follows that same convention, so keep exact-stem sidecars
    # too. Other model files are deliberately excluded.
    folder, stem_name = os.path.dirname(model_path), os.path.basename(model_stem)
    try:
        for filename in os.listdir(folder):
            candidate_stem, ext = os.path.splitext(filename)
            if candidate_stem == stem_name and ext.lower() not in EXTS:
                add(os.path.join(folder, filename))
    except OSError:
        pass
    return targets


def _register(app: FastAPI):
    @app.get('/forge-promptlora-quickpick/info')
    def info_api(key: str = '', name: str = ''):
        return _lora_info(key, name)

    @app.post('/forge-promptlora-quickpick/info')
    def save_info_api(edit: LoraInfoEdit):
        return _save_lora_info(edit)

    @app.get('/forge-promptlora-quickpick/info-preview')
    def info_preview_api(key: str = '', name: str = ''):
        preview = _info_preview(_info_model(key, name))
        if not preview: raise HTTPException(404, 'Preview not found')
        return _preview_response(preview)

    @app.get('/forge-promptlora-quickpick/preview-kind')
    def preview_kind_api(key: str = '', name: str = ''):
        preview = _info_preview(_info_model(key, name))
        return {'kind': _preview_kind(preview)}

    @app.get('/forge-promptlora-quickpick/catalog')
    def catalog_api():
        folders, triggers, prefs = _merge()
        return {'folders':folders, 'triggers':triggers, 'prefs':prefs}

    @app.get('/forge-promptlora-quickpick/preview-manifest')
    def preview_manifest_api(key: str = ''):
        from fastapi.responses import JSONResponse
        records = _preview_records(key, refresh=True)
        # Do not expose local filesystem paths.
        return JSONResponse({name: {'kind':r['kind'], 'version':r['version']}
                             for name, r in records.items()},
                            headers={'Cache-Control': 'no-store'})

    @app.get('/forge-promptlora-quickpick/thumbnail')
    def thumbnail_api(key: str = '', name: str = '', v: str = ''):
        from fastapi.responses import FileResponse
        record = _thumbnail_record(key, name, v)
        path = _thumbnail_file(record)
        if not path:
            raise HTTPException(404, 'Thumbnail unavailable')
        cache = 'private, max-age=31536000, immutable' if v == record['version'] else 'no-store'
        return FileResponse(path, media_type='image/webp', headers={'Cache-Control':cache})

    @app.get('/forge-promptlora-quickpick/list')
    def list_api():
        f,_,_ = _merge(); return f

    @app.get('/forge-promptlora-quickpick/triggers')
    def trig_api():
        _,t,_ = _merge(); return t

    @app.get('/forge-promptlora-quickpick/prefweights')
    def w_api():
        try:
            _,_,w = _merge()
            return w or {}
        except Exception:
            return {}

    @app.post('/forge-promptlora-quickpick/delete')
    def delete_api(key: str = "", name: str = ""):
        from fastapi import HTTPException

        resolved = _lora_file_for_delete(key, name)
        if not resolved:
            raise HTTPException(status_code=404, detail="LoRA not found")

        _, model_path = resolved
        # Only the model and its directly associated QuickPick/Forge sidecars
        # are in scope. Directories and unrelated files are never removed.
        targets = _associated_lora_files(model_path)

        deleted = []
        try:
            for path in targets:
                os.remove(path)
                deleted.append(os.path.basename(path))
        except OSError as err:
            raise HTTPException(status_code=500, detail=f"Could not delete LoRA: {err}")
        return {"deleted": deleted}

    @app.post('/forge-promptlora-quickpick/move')
    def move_api(key: str = "", name: str = "", destination: str = ""):
        from fastapi import HTTPException

        resolved = _lora_file_for_delete(key, name)
        destination_folder = _folder_for_key(destination)
        if not resolved:
            raise HTTPException(status_code=404, detail="LoRA not found")
        if not destination_folder:
            raise HTTPException(status_code=404, detail="Destination folder not found")

        source_folder, model_path = resolved
        if os.path.normcase(os.path.realpath(source_folder)) == os.path.normcase(os.path.realpath(destination_folder)):
            return {"moved": []}

        files = _associated_lora_files(model_path)
        moves = [(path, os.path.join(destination_folder, os.path.basename(path))) for path in files]
        conflicts = [os.path.basename(target) for _, target in moves if os.path.exists(target)]
        if conflicts:
            raise HTTPException(status_code=409, detail=f"Destination already contains: {', '.join(conflicts)}")

        moved = []
        try:
            for source, target in moves:
                shutil.move(source, target)
                moved.append(os.path.basename(target))
        except OSError as err:
            raise HTTPException(status_code=500, detail=f"Could not move LoRA: {err}")
        return {"moved": moved}

    @app.get('/forge-promptlora-quickpick/preview')
    def preview_api(key: str = "", name: str = "", ext: str = "png", v: str = ""):
        ext = (ext or "").lower()
        if ext not in ('auto', 'image') and '.' + ext not in PREVIEW_EXTS:
            raise HTTPException(400, 'Unsupported preview extension')
        if ext == 'auto' and len(v) == 32 and all(c in '0123456789abcdef' for c in v):
            # Gallery hover and image fallbacks already have a folder manifest.
            return _preview_response(_thumbnail_record(key, name, v)['media'])
        model = _info_model(key, name)
        preview = _info_preview(model, None if ext == 'auto' else 'image' if ext == 'image' else '.' + ext)
        if not preview:
            raise HTTPException(404, 'Preview not found')
        return _preview_response(preview)

def on_app_started(_: gr.Blocks, app: FastAPI):
    _register(app)

if hasattr(script_callbacks,'on_app_started'):
    script_callbacks.on_app_started(on_app_started)
elif hasattr(script_callbacks,'app_started_callback'):
    script_callbacks.app_started_callback(on_app_started)
