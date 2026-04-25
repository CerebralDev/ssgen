# Sprite Sheet Creator

Sprite sheet generator for 2D pixel art characters. Built with provider support for [fal.ai](https://fal.ai) and the direct [OpenAI Image API](https://developers.openai.com/api/docs/guides/image-generation).

## Demo

### Side-Scroller Sprite Sheets

| Walk Cycle | Jump Animation | Attack Animation |
|:----------:|:--------------:|:----------------:|
| ![Walk Sprite Sheet](./assets/walk-sprite-sheet.png) | ![Jump Sprite Sheet](./assets/jump-sprite-sheet.png) | ![Attack Sprite Sheet](./assets/attack-sprite-sheet.png) |

### Side-Scroller Sandbox

![Sandbox Preview](./assets/sandbox-preview.png)

### Isometric Mode

![Isometric Preview](./assets/isometric-preview.png)

## Features

### Two Game Modes

- **Side-Scroller** generates walk, jump, attack, and idle sprite sheets, plus an optional 3 layer parallax background.
- **Isometric (RPG)** generates walk sheets for three directions (down, up, side), matching attack sheets for the same directions, an idle sheet, and a full top-down world map to explore.

### Generation

- **Character generation** from a text prompt or by converting an uploaded image into pixel art.
- **Sprite sheets** rendered as 2x2 grids per animation, with consistent character identity across frames.
- **Backgrounds** generated to match your character. Side-scroller mode produces a 3 layer parallax scene (sky, midground, foreground). Isometric mode produces a single large top-down map.
- **Background removal** via Bria for sprite sheets and parallax midground and foreground layers.

### Editing and Preview

- **Frame extraction** with adjustable grid dividers for each sprite sheet.
- **Animation preview** with adjustable FPS.
- **Per sprite size sliders** in the sandbox so you can correct scale without regenerating.
- **Sandbox viewport presets** for fit, square, landscape, wide, portrait, and custom monitor layouts without stretching the character.
- **Play-area player scale and shadow controls** so sandbox readability can be tuned without changing generated frame pixels.
- **Layer position sliders** for side-scroller custom backgrounds, so you can nudge each layer vertically if alignment is slightly off.
- **Map size slider** for the isometric map, so you can rescale the world relative to the character.
- **Per layer regeneration** for the 3 parallax layers, so you can retry one without redoing the others.
- **Export modal** for packaging frames, sheets, cut-outs, and settings metadata into one ZIP.
- **Normalized frame export** trims every frame to visible pixels, applies sandbox action/player scale tweaks, and centers the result on a 512x512 transparent PNG.
- **Completion alerts and dockable console** for long generation runs, with local toggles for alerts and sound.
- **Recent uploaded source images** so image-to-style character inputs can be reused from a local browser history.
- **Provider key tests** in Settings for quick FAL/OpenAI runtime key validation.
- **Prompt flow documentation** in `docs/prompt-generation-flow.md` covering exact prompt templates, steering injection, and reference-image routing.

### Image Providers and Models

Pick the provider and model once in the Generation panel and it applies to every generation in the flow:

- **fal.ai**
  - **Nano Banana Pro** (`fal-ai/nano-banana-pro` and `/edit`)
  - **GPT Image 2 via fal** (`openai/gpt-image-2` and `/edit`)
- **OpenAI**
  - **GPT Image 2** (`gpt-image-2`)
  - **GPT Image 1.5** (`gpt-image-1.5`)
  - **GPT Image 1** (`gpt-image-1`)
  - **GPT Image 1 Mini** (`gpt-image-1-mini`)

## Getting Started

1. Install dependencies:
```bash
npm install
```

2. Configure provider keys.

The easiest local workflow is to open **Settings** in the app and paste a FAL or OpenAI API key. Runtime keys are stored only in the running Next.js server process, apply immediately, and disappear when the server restarts.

Use the **test key** button in Settings to validate a runtime or environment provider key before starting a generation run.

The Budget panel follows the active provider. FAL can show credit data when available; OpenAI/GPT displays local cost estimates and manual budget tracking.

You can also create a `.env.local` file:
```
FAL_KEY=your_api_key_here
OPENAI_API_KEY=your_api_key_here
```

Get FAL keys at https://fal.ai/dashboard/keys and OpenAI keys from the OpenAI developer dashboard.

3. Run the development server:
```bash
npm run dev
```

4. Open http://localhost:3000

## Controls

### Animation Preview (Step 5)
- `D` / `→` Walk right
- `A` / `←` Walk left
- `Space` Stop

### Side-Scroller Sandbox
- `A` / `←` Walk left
- `D` / `→` Walk right
- `W` / `↑` Jump
- `J` Attack

### Isometric Sandbox
- `W` / `↑` Up
- `S` / `↓` Down
- `A` / `←` Left
- `D` / `→` Right
- `J` Attack

## Tech Stack

- Next.js 14
- React 18
- fal.ai (Nano Banana Pro, fal-hosted GPT Image 2, Bria background removal)
- OpenAI Image API (GPT Image 2, GPT Image 1.5, GPT Image 1, GPT Image 1 Mini)
- HTML Canvas
