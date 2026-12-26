# Forge LoRA Lite v1.0.3

**Compact LoRA manager integrated into Forge Neo.**

[Русский README](README_RU.md) · [License](LICENSE.md)

Select LoRAs directly below the prompt, browse folders and previews, adjust weights, synchronize activation text and edit local model metadata. Available in Txt2Img and Img2Img. No additional Python dependencies or changes to Forge core.

## New in v1.0.3

- The picker is always anchored immediately below the LoRA chip field and scrolls with the Forge page, never flips above or sticks to the viewport; selected list rows and gallery cards are highlighted. Clicking an active model again removes its prompt tag and associated triggers. Clicking a disabled chip's catalog item re-enables it. Separate Close button does not clear the prompt.
- Visible gallery cards use 384-pixel WebP thumbnails, loaded with bounded concurrency. One preview manifest per folder per open picker, and a single catalog request replaces three independent metadata scans.
- Video cards use an associated still or an optional FFmpeg first-frame thumbnail. The original video plays only on hover, and its load is stopped when the pointer leaves. If no decoder/still is available, a play indicator remains; the browser can still play supported originals on hover.
- Local disk cache: `.preview-cache` inside the extension; automatic pruning targets 256 MiB. Source signatures invalidate cached previews on reopening the manager or refreshing the catalog. Initial thumbnails are generated on CPU; later requests reuse them. Original images/videos and model metadata are never modified. The cache directory may be deleted while Forge is closed. Unsupported images fall back to their originals. No additional installations are required; video-frame decoding uses an existing FFmpeg when available.
- Retains earlier theme sync, favorites/folder restoration, presets and the default 1.0 weight fallback.

## Installation

Close Forge. Clone this repository into `extensions/forge-lora-lite` or extract the release ZIP into `extensions`. Disable the old Forge-PromptLoRA test extension and the original LoRA QuickPick if installed. Do not load both versions together: they share legacy UI and browser storage identifiers. Restart Forge and refresh the browser (Ctrl+F5).

Existing favorites, presets, view mode and card size remain available on the same browser and Forge origin (address and port). The legacy `lqp-*` and `lqp:*` local storage keys and existing API/DOM identifiers are deliberately retained for compatibility. LoRA metadata JSON files are unchanged. No automatic backup or migration files are created. You can manually export favorites and presets if desired.

## Credits and license

Derived from [LoRA QuickPick by abzaloff](https://github.com/abzaloff/sd-webui-lora-quickpick), via the [maintained fork by dar06051990-oss](https://github.com/dar06051990-oss/sd-webui-lora-quickpick). The original author's license is retained verbatim in `LICENSE.md`. Redistribution is free for non-commercial use; commercial use or distribution requires the original author's written permission.

Modifications: December 6–14, 2026 — prompt-first synchronization, trigger handling, weight editor, opaque theme colors, LoRA metadata dialog, colored training tags and list alignment. December 14, 2026 — renamed the tested v0.1.9 to Forge LoRA Lite v1.0.0; preserved data formats and behavior.

## Behavior

The main positive prompt is the source of truth. Paste and external changes are read without rewriting the prompt. Missing LoRAs remain in the chip list. Weight updates replace the parsed tag, not a stored complete string. Repeated tags with the same exact name are grouped; weight changes apply to all occurrences. TE and explicit UNet weight syntax is preserved. Advanced/scheduled weights are shown as Custom and can be edited directly in the prompt. Separate Txt2Img and Img2Img state. Disable/enable chips still works; an external prompt edit drops disabled chips. New LoRA trigger words are inserted at the remembered caret; when deleting or disabling a chip, consecutive trigger fields after its tag are removed if recognized by the LoRA metadata or by recorded insertion metadata. This also works after manual weight changes and with pasted prompts. Triggers used by another active LoRA are retained. Unrelated or non-adjacent text is not deleted. Direct manual editing of the prompt is not rewritten automatically. Favorites/presets storage is shared with the old QuickPick. The old temporary Hires prompt injection has been removed; native Forge handles Hires inheritance, and an explicitly different Hires prompt is not silently rewritten.

## Weight controls

**v0.1.9:** Fixed information and favorite icon columns in list view in both tabs. Long names are ellipsized without shifting the actions; full names remain in the row tooltip. Card view and metadata behavior are unchanged.

**v0.1.8:** Better information buttons for chips, list rows and preview cards, plus Forge-style colored training tags with separate count badges in the info dialog.

**v0.1.7:** Added the LoRA information and settings dialog with preview, metadata, editable fields and random prompt generation.

**v0.1.6:** The weight popup and numeric input use opaque theme-derived colors even if Gradio supplies transparent or translucent backgrounds. Solid theme colors are preserved.

Click the weight on an active LoRA to open a compact editor. The slider and +/- buttons adjust by 0.05, the number field accepts a precise value (Enter or focus loss), and the reset button sets 1.0. Mouse wheel over the weight changes it by 0.05. The editing range remains -4 to +4. The separate UNet weight, where present, uses the same controls. Escape dismisses the editor without committing pending numeric text; external prompt changes close it. The original drag-to-adjust gesture is replaced.

## LoRA information & settings

Click the ⓘ button on a selected chip, list row, or preview card, or choose **Information / Edit** in its context menu. The native Forge editor remains available as **Forge editor**.

The new dialog displays local preview media (image/video), filename, folder, size, base model, training date, dataset size, description and up to 200 training tags with combined frequencies when present in the metadata. Click a tag to add/remove it from Activation Text. Generate and copy a random prompt based on the training tags. Metadata is read locally from the safetensors JSON header and existing sidecars; no CivitAI network requests, model downloads, GPU loads or additional Python dependencies are required.

Save updates `activation text`, `preferred weight`, `negative text` and `notes` in the same `<LoRA stem>.json` format used by ComfyUI-PromptLora. Other JSON fields and the model file are preserved. Empty activation text suppresses sidecar trigger fallback in Forge LoRA Lite; an empty preferred weight resets the Forge default to 1.0, an explicit zero is stored unchanged but treated as the default 1.0 on new insertion. Zero in an existing prompt or preset is preserved. Saved triggers and preferred weights affect future selections; saving does not silently rewrite the existing positive or negative prompt. Negative Prompt and Notes are saved as metadata only. Refresh the catalog in another running application to pick up saved changes. The node's own handling of empty fields, zero weights and competing `.sq_lora.json` metadata may differ.

The information editor uses the exact catalog folder and name for reading/saving. If two model files with different extensions have the same stem in one folder, editing is refused. The existing prompt-selection mechanism still uses its legacy LoRA-name mapping. The settings editor does not resolve duplicate aliases in Forge. Files are saved atomically with a temporary file removed on completion; no automatic backups or copies are created. Invalid existing JSON is not overwritten.

## Test scope

The release workflow checks Python and JavaScript syntax, runs 19 FastAPI/backend tests and JavaScript state tests, and exercises the UI in headless Chromium using a mock Forge host. Tests cover prompt synchronization, selection, the row-relative manager, folder restoration, metadata and preview caching/routing. This is not a GPU-generation or exhaustive custom-theme test. The final manager behavior was also confirmed by testing in real Forge.

