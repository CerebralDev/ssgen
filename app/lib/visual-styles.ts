export type VisualStyleId =
  | "pixel-32"
  | "pixel-16"
  | "pixel-8"
  | "cartoon"
  | "anime"
  | "3d-game-asset"
  | "low-poly"
  | "comic-book"
  | "storybook"
  | "custom";

export interface VisualStylePreset {
  id: VisualStyleId;
  label: string;
  description: string;
  prompt: string;
}

export const VISUAL_STYLES: VisualStylePreset[] = [
  {
    id: "pixel-32",
    label: "Pixel Art 32-bit",
    description: "Detailed retro game sprites with crisp silhouettes and richer shading.",
    prompt:
      "Detailed 32-bit pixel art game style, crisp sprite silhouettes, clean readable animation frames, rich colors, polished shading and highlights.",
  },
  {
    id: "pixel-16",
    label: "Pixel Art 16-bit",
    description: "SNES/Genesis-inspired game art with limited palette discipline.",
    prompt:
      "16-bit pixel art game style inspired by SNES and Genesis era games, crisp limited-palette sprites, clean outlines, readable animation silhouettes.",
  },
  {
    id: "pixel-8",
    label: "8-bit Game",
    description: "Chunkier NES-style forms with simpler colors and strong readability.",
    prompt:
      "8-bit pixel art game style inspired by NES era games, chunky pixels, very limited palette, simple iconic shapes, readable animation silhouettes.",
  },
  {
    id: "cartoon",
    label: "Cartoon Game",
    description: "Bold, expressive, animation-friendly character art.",
    prompt:
      "Clean cartoon game art style, bold appealing shapes, expressive features, smooth shaded colors, clear outlines, animation-friendly readable silhouettes.",
  },
  {
    id: "anime",
    label: "Anime Game",
    description: "Cel-shaded game character look with crisp linework.",
    prompt:
      "Anime-inspired game character art, clean linework, cel shading, expressive pose language, polished colors, readable game animation silhouettes.",
  },
  {
    id: "3d-game-asset",
    label: "3D Game Asset",
    description: "Stylized game-ready render with clean materials.",
    prompt:
      "Stylized 3D game asset render, game-ready character concept, clean materials, orthographic presentation, strong readable silhouette, consistent lighting.",
  },
  {
    id: "low-poly",
    label: "Low Poly",
    description: "Simple geometry, flat colors, and a stylized 3D look.",
    prompt:
      "Low-poly stylized 3D game art, simple geometric forms, flat colors, clean material separation, readable shape language, game-ready presentation.",
  },
  {
    id: "comic-book",
    label: "Comic Book",
    description: "Inked outlines, bold colors, and dynamic shading.",
    prompt:
      "Comic-book game art style, inked outlines, bold colors, dynamic graphic shading, clear action poses, readable animation silhouettes.",
  },
  {
    id: "storybook",
    label: "Storybook",
    description: "Soft illustrated fantasy art for gentler game worlds.",
    prompt:
      "Illustrated storybook game art style, soft hand-painted shapes, warm colors, gentle texture, clear character silhouette, cohesive fantasy illustration.",
  },
  {
    id: "custom",
    label: "Custom",
    description: "Use your own style note in every generation prompt.",
    prompt: "",
  },
];

export function getVisualStylePrompt(styleId?: string, customStyle?: string) {
  if (styleId === "custom") {
    return customStyle?.trim() || VISUAL_STYLES[0].prompt;
  }

  return VISUAL_STYLES.find((style) => style.id === styleId)?.prompt || VISUAL_STYLES[0].prompt;
}
