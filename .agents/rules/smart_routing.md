---
name: project_smart_routing
description: Repo-portable zero-cost Gemini 4, Google Metal, Colab, and local LLM routing contract.
trigger: always_on
---
# Smart Resource Routing (Local & Cloud Portable)

- **Python:** Use `mike_core.llm` (`smart_generate`, `smart_structured`, `smart_chat`, `smart_decide`, `smart_embed`, `smart_deep_research`, `decide_route`) or `lib/smart_router_bridge.py`. Never hardcode retired Gemini IDs (`1.5`, `2.0`, `2.5`, `3.1`) or static `localhost:8080`. If `mike_core` is missing in a cloud sandbox, run `uv pip install git+https://github.com/mcaskey/mike-core.git`.
- **Node/TS:** Use `lib/smartRouter.ts` probing `SMART_LLM_BASE_URL` -> Gemini Ultra (`gemini-4-carbon`/`gemini-4-neon`/`gemini-4-hydrogen`/`gemini-3.5-flash-lite`) -> `GOOGLE_METAL_URL` (`:8081`) -> `LOCAL_MLX_URL` (`:8080`) -> `OLLAMA_BASE_URL` (`:11434`).
- **Abliterated / Heavy GPU:** Route to Google Metal / Colab (`mike_core.compute`) with auto GPU downgrade (`L4`/`T4`), idle spin-down, and zero-secret checks. Local MLX stays spun down unless woken on demand.
