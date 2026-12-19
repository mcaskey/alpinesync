---
name: project_tool_and_studio_orchestration
description: Repo-portable hybrid execution, open-source tool acquisition, and studio quality gates.
trigger: always_on
---
# Tool Orchestration & Studio Quality Gates

- **Google AI Ultra Optimizations:** Use `gemini-4-carbon` (`HIGH` thinking, `grounding=True`, `url_context=True`, `code_execution=True`, context caching), `gemini-4-neon` (coding), `gemini-4-hydrogen` (multimodal/stateful), `gemini-3.5-flash-lite` (fast extract), `gemini-decision-1` (`smart_decide`), `deep-research-max-preview-04-2026` (`smart_deep_research`), `gemini-embedding-2` (`smart_embed`), `gemini-nano-banana-2.1`, `gemini-omni-1.2-flash`, `models/genie-4`, `gemini-3.8-flash-tts`, `gemini-3.5-transcribe`, `lyria-3.5`.
- **Hybrid Compute & Open-Source Tools:** Probe `shutil.which` (`blender`, `ffmpeg`, `magick`, `fd`, `yq`, `gemini-api`); fetch lightweight OSS tools via Homebrew/`uv` and offload Blender Cycles OptiX (`render_blender_on_colab`), OCR/Whisper, QLoRA, and JAX/Monte Carlo to Colab (`0` extra billing).
- **Studio Pipelines:** Follow `mike_core.pipelines` (`video_studio`, `game_studio`, `app_studio`) for storyboard->VLM QC video, Blender GLB + Genie 4 game loops, and UI design-gate + verification.
