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
