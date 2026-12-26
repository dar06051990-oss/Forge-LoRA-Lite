# Forge LoRA Lite v1.0.3

## Interface

- The manager always opens directly beneath the selected LoRA field and scrolls with the Forge page, including when chips wrap; it no longer flips above or sticks to the viewport.
- Highlight selected LoRAs in both list and gallery. Click an active model again to remove its tag and associated triggers; clicking a disabled selection re-enables it.
- A dedicated close button keeps the prompt and all selected LoRAs intact.
- Automatic theme synchronization, better popup/list scroll behavior, and restoration of the last folder (including Favorites and the root folder).
- New LoRAs with no meaningful preferred weight default to 1.0, including previously disabled zero-weight chips. Manual and saved preset weights remain supported.

## Faster preview loading

- Generate and reuse local WebP thumbnails (up to 384 px).
- Only request visible thumbnails, with bounded parallel loading. One preview manifest per folder per open manager and one initial catalog request instead of three metadata walks.
- Use static image/first-frame posters for MP4/WebM and play the original on hover only. FFmpeg is optional; no automatic downloads.
- Local source-versioned cache with automatic pruning; refreshed when reopening the manager or refreshing the catalog. Original media and LoRA model files are not changed.

Existing favorites, presets, metadata formats and storage keys are preserved. No new required packages for an existing Forge installation. First preview loading creates thumbnails; subsequent visits reuse them.

## Русский

- Менеджер всегда снизу строки LoRA Lite и прокручивается вместе со страницей.
- Подсветка выбранных LoRA, повторный клик для удаления, отдельный крестик закрытия.
- Ускорение превью с помощью WebP-кэша, один список превью на папку, приоритет видимых карточек.
- Видео проигрывается при наведении. Прежние настройки, избранное, пресеты, базовый вес 1.0 и синхронизация темы сохранены.

# Forge LoRA Lite v1.0.1 (test patch)

- Fix missing Save and Cancel buttons when host styles hide native HTML footer elements.
- Keep metadata actions visible while the form scrolls, including compact viewports and LoRAs without training tags.
- No changes to metadata formats, weight defaults, or storage. No automatic backups.

# Forge LoRA Lite v1.0.0

First public release, based on the tested Forge-PromptLoRA v0.1.9.

- Prompt-first LoRA synchronization, trigger insertion/removal and missing-model handling.
- Compact weight controls with opaque theme-aware backgrounds.
- List and gallery views, folders, search, favorites and presets.
- Local metadata editor, image/video previews, colored training tags and random prompt generation.
- Aligned info/favorite buttons and ellipsized long model names.
- Preserves legacy browser storage and metadata formats; no automatic backups.

Disable the old QuickPick/Forge-PromptLoRA extension before loading this version. Favorites and presets remain available at the same browser origin. Original [LoRA QuickPick](https://github.com/abzaloff/sd-webui-lora-quickpick) attribution and non-commercial license are retained. The test suite uses a mock Forge host, not GPU generation.

Первый публичный релиз: проверенная v0.1.9 под новым названием. Избранное, пресеты и настройки отображения сохранены. Автоматические резервные копии не создаются.
