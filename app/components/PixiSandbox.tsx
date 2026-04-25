"use client";

import { useEffect, useRef, useCallback } from "react";

interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface Frame {
  dataUrl: string;
  width: number;
  height: number;
  contentBounds: BoundingBox;
}

interface CharacterShadowSettings {
  width: number;
  height: number;
  scale: number;
  offsetX: number;
  opacity: number;
  offsetY: number;
}

interface LightingSettings {
  enabled: boolean;
  color: string;
  intensity: number;
}

interface BackgroundToneSettings {
  color: string;
  opacity: number;
}

interface CustomBackgroundLayers {
  layer1Url: string | null;
  layer2Url: string | null;
  layer3Url: string | null;
}

export interface SideScrollerScales {
  walk: number;
  jump: number;
  attack: number;
  idle: number;
}

export const DEFAULT_SIDE_SCROLLER_SCALES: SideScrollerScales = {
  walk: 1,
  jump: 1,
  attack: 1.35,
  idle: 1,
};

const DEFAULT_SANDBOX_PLAYER_SCALE = 1;

const DEFAULT_SHADOW_SETTINGS: CharacterShadowSettings = {
  width: 0.33,
  height: 6,
  scale: 1,
  offsetX: 0,
  opacity: 0.35,
  offsetY: 2,
};

const DEFAULT_LIGHTING_SETTINGS: LightingSettings = {
  enabled: true,
  color: "#000000",
  intensity: 0.35,
};

const DEFAULT_BACKGROUND_TONE_SETTINGS: BackgroundToneSettings = {
  color: "rgba(255, 255, 255, 0)",
  opacity: 0,
};

export type CustomBgLayerOffsets = [number, number, number];

export const DEFAULT_CUSTOM_BG_LAYER_OFFSETS: CustomBgLayerOffsets = [0, 0, 0];

interface PixiSandboxProps {
  walkFrames: Frame[];
  jumpFrames: Frame[];
  attackFrames: Frame[];
  idleFrames: Frame[];
  fps: number;
  customBackgroundLayers?: CustomBackgroundLayers;
  customBackgroundUrl?: string | null;
  spriteScales?: SideScrollerScales;
  sandboxPlayerScale?: number;
  shadowSettings?: Partial<CharacterShadowSettings>;
  backgroundImageEnabled?: boolean;
  backgroundColor?: string;
  backgroundTone?: Partial<BackgroundToneSettings>;
  lightingSettings?: Partial<LightingSettings>;
  /** Per-layer vertical offset in pixels for custom AI-generated backgrounds. */
  customBgLayerOffsets?: CustomBgLayerOffsets;
}

// Default side-scroller parallax layers
const DEFAULT_PARALLAX_LAYERS = [
  { url: "https://raw.githubusercontent.com/meiliizzsuju/game-parallax-backgrounds/main/assets/layer-1.png", speed: 0 },
  { url: "https://raw.githubusercontent.com/meiliizzsuju/game-parallax-backgrounds/main/assets/layer-2.png", speed: 0.1 },
  { url: "https://raw.githubusercontent.com/meiliizzsuju/game-parallax-backgrounds/main/assets/layer-3.png", speed: 0.3 },
  { url: "https://raw.githubusercontent.com/meiliizzsuju/game-parallax-backgrounds/main/assets/layer-4.png", speed: 0.5 },
  { url: "https://raw.githubusercontent.com/meiliizzsuju/game-parallax-backgrounds/main/assets/layer-5.png", speed: 0.7 },
];

// Custom parallax layer speeds (3 layers)
const CUSTOM_PARALLAX_SPEEDS = [0, 0.3, 0.6];

// Jump physics constants
const JUMP_VELOCITY = -12;
const GRAVITY = 0.6;
const DEAD_ZONE_LEFT = 0.36;
const DEAD_ZONE_RIGHT = 0.64;
const CAMERA_DAMPING = 1;

export default function PixiSandbox({
  walkFrames,
  jumpFrames,
  attackFrames,
  idleFrames,
  fps,
  customBackgroundLayers,
  customBackgroundUrl,
  spriteScales,
  sandboxPlayerScale,
  shadowSettings,
  backgroundImageEnabled = true,
  backgroundColor = "#1a1a2e",
  backgroundTone,
  lightingSettings,
  customBgLayerOffsets,
}: PixiSandboxProps) {
  const scales = spriteScales ?? DEFAULT_SIDE_SCROLLER_SCALES;
  const scalesRef = useRef(scales);
  scalesRef.current = scales;
  const playerScale = useRef(DEFAULT_SANDBOX_PLAYER_SCALE);
  playerScale.current = Math.max(0.1, sandboxPlayerScale ?? DEFAULT_SANDBOX_PLAYER_SCALE);
  const shadowSettingsRef = useRef(DEFAULT_SHADOW_SETTINGS);
  shadowSettingsRef.current = {
    ...DEFAULT_SHADOW_SETTINGS,
    ...shadowSettings,
  };
  const lightingRef = useRef(DEFAULT_LIGHTING_SETTINGS);
  lightingRef.current = {
    ...DEFAULT_LIGHTING_SETTINGS,
    ...lightingSettings,
  };
  const backgroundToneRef = useRef(DEFAULT_BACKGROUND_TONE_SETTINGS);
  backgroundToneRef.current = {
    ...DEFAULT_BACKGROUND_TONE_SETTINGS,
    ...backgroundTone,
  };
  const bgOffsets = customBgLayerOffsets ?? DEFAULT_CUSTOM_BG_LAYER_OFFSETS;
  const bgOffsetsRef = useRef(bgOffsets);
  bgOffsetsRef.current = bgOffsets;
  const backgroundColorRef = useRef(backgroundColor);
  backgroundColorRef.current = backgroundColor;
  const customBgUrl = customBackgroundUrl ?? null;
  const singleBgUrlRef = useRef(customBgUrl);
  singleBgUrlRef.current = customBgUrl;
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const characterState = useRef({
    x: 400,
    y: 0,
    velocityY: 0,
    direction: "right" as "left" | "right",
    isWalking: false,
    isJumping: false,
    isAttacking: false,
    walkFrameIndex: 0,
    jumpFrameIndex: 0,
    attackFrameIndex: 0,
    idleFrameIndex: 0,
    frameTime: 0,
    jumpFrameTime: 0,
    attackFrameTime: 0,
    idleFrameTime: 0,
  });
  const keysPressed = useRef<Set<string>>(new Set());
  const animationRef = useRef<number>(0);
  const walkImagesRef = useRef<HTMLImageElement[]>([]);
  const jumpImagesRef = useRef<HTMLImageElement[]>([]);
  const attackImagesRef = useRef<HTMLImageElement[]>([]);
  const idleImagesRef = useRef<HTMLImageElement[]>([]);
  // Store frame metadata for bounding box info
  const walkFrameDataRef = useRef<Frame[]>([]);
  const jumpFrameDataRef = useRef<Frame[]>([]);
  const attackFrameDataRef = useRef<Frame[]>([]);
  const idleFrameDataRef = useRef<Frame[]>([]);
  const bgLayersRef = useRef<HTMLImageElement[]>([]);
  const bgLoadedRef = useRef(false);
  const backgroundImageEnabledRef = useRef(backgroundImageEnabled);
  // Custom background layers
  const customBgLayersRef = useRef<HTMLImageElement[]>([]);
  const customBgLoadedRef = useRef(false);
  const singleBgRef = useRef<HTMLImageElement | null>(null);
  const singleBgLoadedRef = useRef(false);
  const cameraX = useRef(0);
  const timeRef = useRef(0);
  const lastTimeRef = useRef(performance.now());
  const fpsRef = useRef(fps);

  // Sync fpsRef immediately during render (not in useEffect which runs async)
  fpsRef.current = fps;
  backgroundImageEnabledRef.current = backgroundImageEnabled;

  const WORLD_WIDTH = 800;
  const WORLD_HEIGHT = 400;
  const GROUND_Y = 340;
  const MOVE_SPEED = 3;

  // Load default parallax background layers
  useEffect(() => {
    const loadLayers = async () => {
      const layers: HTMLImageElement[] = [];
      let loadedCount = 0;

      for (const layer of DEFAULT_PARALLAX_LAYERS) {
        const img = new Image();
        img.crossOrigin = "anonymous";

        await new Promise<void>((resolve) => {
          img.onload = () => {
            loadedCount++;
            resolve();
          };
          img.onerror = () => {
            console.log(`Layer failed to load: ${layer.url}`);
            resolve();
          };
          img.src = layer.url;
        });

        layers.push(img);
      }

      bgLayersRef.current = layers;
      bgLoadedRef.current = loadedCount === DEFAULT_PARALLAX_LAYERS.length;
    };

    loadLayers();
  }, []);

  // Load custom background layers when provided
  useEffect(() => {
    if (!customBackgroundLayers?.layer1Url) {
      customBgLoadedRef.current = false;
      customBgLayersRef.current = [];
      return;
    }

    const loadCustomLayers = async () => {
      const urls = [
        customBackgroundLayers.layer1Url,
        customBackgroundLayers.layer2Url,
        customBackgroundLayers.layer3Url,
      ].filter((url): url is string => url !== null);

      const layers: HTMLImageElement[] = [];
      let loadedCount = 0;

      for (const url of urls) {
        const img = new Image();
        img.crossOrigin = "anonymous";

        await new Promise<void>((resolve) => {
          img.onload = () => {
            loadedCount++;
            resolve();
          };
          img.onerror = () => {
            console.log(`Custom layer failed to load: ${url}`);
            resolve();
          };
          img.src = url;
        });

        layers.push(img);
      }

      customBgLayersRef.current = layers;
      customBgLoadedRef.current = loadedCount === urls.length && loadedCount > 0;
    };

    loadCustomLayers();
  }, [customBackgroundLayers]);

  // Load optional single custom background image
  useEffect(() => {
    if (!customBgUrl) {
      singleBgLoadedRef.current = false;
      singleBgRef.current = null;
      return;
    }

    const loadSingleBackground = async () => {
      const img = new Image();
      img.crossOrigin = "anonymous";

      await new Promise<void>((resolve) => {
        img.onload = () => resolve();
        img.onerror = () => {
          console.log(`Custom background failed to load: ${customBgUrl}`);
          resolve();
        };
        img.src = customBgUrl;
      });

      if (singleBgUrlRef.current === customBgUrl) {
        singleBgRef.current = img.complete && img.naturalWidth > 0 ? img : null;
        singleBgLoadedRef.current = img.complete && img.naturalWidth > 0;
      }
    };

    loadSingleBackground();
  }, [customBgUrl]);

  // Load walk sprite frames
  useEffect(() => {
    const loadImages = async () => {
      const images: HTMLImageElement[] = [];
      for (const frame of walkFrames) {
        const img = new Image();
        img.src = frame.dataUrl;
        await new Promise((resolve) => {
          img.onload = resolve;
        });
        images.push(img);
      }
      walkImagesRef.current = images;
      walkFrameDataRef.current = walkFrames;
    };
    
    if (walkFrames.length > 0) {
      loadImages();
    }
  }, [walkFrames]);

  // Load jump sprite frames
  useEffect(() => {
    const loadImages = async () => {
      const images: HTMLImageElement[] = [];
      for (const frame of jumpFrames) {
        const img = new Image();
        img.src = frame.dataUrl;
        await new Promise((resolve) => {
          img.onload = resolve;
        });
        images.push(img);
      }
      jumpImagesRef.current = images;
      jumpFrameDataRef.current = jumpFrames;
    };
    
    if (jumpFrames.length > 0) {
      loadImages();
    }
  }, [jumpFrames]);

  // Load attack sprite frames
  useEffect(() => {
    const loadImages = async () => {
      const images: HTMLImageElement[] = [];
      for (const frame of attackFrames) {
        const img = new Image();
        img.src = frame.dataUrl;
        await new Promise((resolve) => {
          img.onload = resolve;
        });
        images.push(img);
      }
      attackImagesRef.current = images;
      attackFrameDataRef.current = attackFrames;
    };
    
    if (attackFrames.length > 0) {
      loadImages();
    }
  }, [attackFrames]);

  // Load idle sprite frames
  useEffect(() => {
    const loadImages = async () => {
      const images: HTMLImageElement[] = [];
      for (const frame of idleFrames) {
        const img = new Image();
        img.src = frame.dataUrl;
        await new Promise((resolve) => {
          img.onload = resolve;
        });
        images.push(img);
      }
      idleImagesRef.current = images;
      idleFrameDataRef.current = idleFrames;
    };
    
    if (idleFrames.length > 0) {
      loadImages();
    }
  }, [idleFrames]);

  // Main game loop
  const gameLoop = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    
    const ctx = canvas.getContext("2d")!;
    ctx.imageSmoothingEnabled = false;

    // Calculate delta time for frame-rate independent animation
    const currentTime = performance.now();
    const deltaTime = (currentTime - lastTimeRef.current) / 1000; // Convert to seconds
    lastTimeRef.current = currentTime;

    const state = characterState.current;
    const walkImages = walkImagesRef.current;
    const jumpImages = jumpImagesRef.current;
    const attackImages = attackImagesRef.current;
    const idleImages = idleImagesRef.current;
    const bgLayers = bgLayersRef.current;
    // Accumulate time in seconds (not frames) for frame-rate independent effects
    timeRef.current += deltaTime;

    // Clear
    ctx.clearRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

    // Check if walking (horizontal movement) - can't walk while attacking on ground
    const movingHorizontally = keysPressed.current.has("right") || keysPressed.current.has("left");
    state.isWalking = movingHorizontally && !state.isJumping && !state.isAttacking;

    // Handle horizontal movement (works both on ground and in air, but not during ground attack)
    // Movement speed normalized to 60 FPS for frame-rate independence
    const canMove = !state.isAttacking || state.isJumping; // Can move during air attack
    const moveAmount = MOVE_SPEED * deltaTime * 60;
    if (canMove) {
      if (keysPressed.current.has("right")) {
        state.direction = "right";
        state.x += moveAmount;
      }
      if (keysPressed.current.has("left")) {
        state.direction = "left";
        state.x -= moveAmount;
      }
    }

    const leftDeadZone = WORLD_WIDTH * DEAD_ZONE_LEFT;
    const rightDeadZone = WORLD_WIDTH * DEAD_ZONE_RIGHT;
    const projectedScreenX = state.x - cameraX.current;

    if (projectedScreenX > rightDeadZone) {
      cameraX.current += (projectedScreenX - rightDeadZone) * CAMERA_DAMPING;
    } else if (projectedScreenX < leftDeadZone) {
      cameraX.current += (projectedScreenX - leftDeadZone) * CAMERA_DAMPING;
    }

    if (cameraX.current < 0) {
      cameraX.current = 0;
    }
    if (state.x < 0) {
      state.x = 0;
    }

    // Jump physics - normalized for frame-rate independence
    // Physics constants were tuned for 60 FPS, so we scale by deltaTime * 60
    if (state.isJumping) {
      const physicsScale = deltaTime * 60;
      state.velocityY += GRAVITY * physicsScale;
      state.y += state.velocityY * physicsScale;

      if (state.y >= 0) {
        state.y = 0;
        state.velocityY = 0;
        state.isJumping = false;
        state.jumpFrameIndex = 0;
        state.jumpFrameTime = 0;
      }
    }

    // Draw background layers with parallax
    const imagesEnabled = backgroundImageEnabledRef.current;
    const useSingleCustomBg = imagesEnabled && singleBgLoadedRef.current && singleBgRef.current !== null;
    const useCustomBg = imagesEnabled && !useSingleCustomBg && customBgLoadedRef.current && customBgLayersRef.current.length > 0;
    const customBgLayers = customBgLayersRef.current;

    if (!imagesEnabled) {
      ctx.fillStyle = backgroundColorRef.current;
      ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    } else if (useSingleCustomBg) {
      const layer = singleBgRef.current!;
      const scale = WORLD_HEIGHT / layer.naturalHeight;
      const scaledWidth = layer.naturalWidth * scale;
      const singleBgOffset = (cameraX.current * 0.2) % scaledWidth;
      let startX = -(singleBgOffset % scaledWidth);
      if (startX > 0) {
        startX -= scaledWidth;
      }

      for (let x = startX; x < WORLD_WIDTH; x += scaledWidth) {
        ctx.drawImage(layer, x, 0, scaledWidth, WORLD_HEIGHT);
      }
    } else if (useCustomBg) {
      // Render custom AI-generated background layers (no tiling - single wide image)
      // First, calculate the global max camera position based on the fastest layer
      // This ensures all layers stop scrolling together, maintaining parallax consistency
      const fastestSpeed = Math.max(...CUSTOM_PARALLAX_SPEEDS);
      let maxCameraX = Infinity;

      // Find the limiting camera position (where fastest layer hits its edge)
      for (const layer of customBgLayers) {
        if (layer.complete && layer.naturalWidth > 0) {
          const scale = WORLD_HEIGHT / layer.naturalHeight;
          const scaledWidth = layer.naturalWidth * scale;
          const maxOffset = Math.max(0, scaledWidth - WORLD_WIDTH);
          // maxOffset = cameraX * fastestSpeed, so cameraX = maxOffset / fastestSpeed
          if (fastestSpeed > 0) {
            maxCameraX = Math.min(maxCameraX, maxOffset / fastestSpeed);
          }
          break; // All layers have same dimensions, only need to check one
        }
      }

      // Clamp camera position globally
      const clampedCameraX = Math.max(0, Math.min(maxCameraX === Infinity ? 0 : maxCameraX, cameraX.current));

      customBgLayers.forEach((layer, index) => {
        if (layer.complete && layer.naturalWidth > 0) {
          const speed = CUSTOM_PARALLAX_SPEEDS[index] || 0;

          // Scale to fit height
          const scale = WORLD_HEIGHT / layer.naturalHeight;
          const scaledWidth = layer.naturalWidth * scale;

          // Calculate scroll offset using the globally clamped camera position
          const offset = clampedCameraX * speed;

          // Per-layer vertical offset (user-adjustable to fix alignment issues)
          const yOffset = bgOffsetsRef.current[index] ?? 0;

          ctx.drawImage(layer, -offset, yOffset, scaledWidth, WORLD_HEIGHT);
        }
      });
    } else if (bgLoadedRef.current && bgLayers.length > 0) {
      // Render default parallax background layers
      bgLayers.forEach((layer, index) => {
        if (layer.complete && layer.naturalWidth > 0) {
          const speed = DEFAULT_PARALLAX_LAYERS[index].speed;
          const layerOffset = (cameraX.current * speed) % layer.naturalWidth;

          const scale = WORLD_HEIGHT / layer.naturalHeight;
          const scaledWidth = layer.naturalWidth * scale;

          let startX = -((layerOffset * scale) % scaledWidth);
          if (startX > 0) startX -= scaledWidth;

          for (let x = startX; x < WORLD_WIDTH; x += scaledWidth) {
            ctx.drawImage(layer, x, 0, scaledWidth, WORLD_HEIGHT);
          }
        }
      });
    } else {
      ctx.fillStyle = backgroundColorRef.current;
      ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
      ctx.fillStyle = "#ffffff";
      ctx.font = "20px Arial";
      ctx.textAlign = "center";
      ctx.fillText("Loading...", WORLD_WIDTH / 2, WORLD_HEIGHT / 2);
    }

    // Read current FPS from ref (so we always get the latest value)
    const currentFps = fpsRef.current;

    // Walk animation - using delta time for frame-rate independence
    if (state.isWalking && walkImages.length > 0) {
      state.frameTime += deltaTime;
      const frameDuration = 1 / currentFps; // Time per frame in seconds
      if (state.frameTime >= frameDuration) {
        state.frameTime -= frameDuration;
        state.walkFrameIndex = (state.walkFrameIndex + 1) % walkImages.length;
      }
    } else if (!state.isJumping && !state.isAttacking) {
      state.walkFrameIndex = 0;
      state.frameTime = 0;
    }

    // Idle animation - plays when standing still (not walking, jumping, or attacking)
    if (!state.isWalking && !state.isJumping && !state.isAttacking && idleImages.length > 0) {
      state.idleFrameTime += deltaTime;
      const idleFrameDuration = 1 / (currentFps * 0.5); // Slower for subtle breathing
      if (state.idleFrameTime >= idleFrameDuration) {
        state.idleFrameTime -= idleFrameDuration;
        state.idleFrameIndex = (state.idleFrameIndex + 1) % idleImages.length;
      }
    }

    // Jump animation - using delta time for frame-rate independence
    if (state.isJumping && jumpImages.length > 0 && !state.isAttacking) {
      state.jumpFrameTime += deltaTime;
      const jumpFrameDuration = 1 / (currentFps * 0.8); // Slightly slower than walk
      if (state.jumpFrameTime >= jumpFrameDuration) {
        state.jumpFrameTime -= jumpFrameDuration;
        if (state.jumpFrameIndex < jumpImages.length - 1) {
          state.jumpFrameIndex++;
        }
      }
    }

    // Attack animation - plays once then stops, using delta time for frame-rate independence
    if (state.isAttacking && attackImages.length > 0) {
      state.attackFrameTime += deltaTime;
      const attackFrameDuration = 1 / (currentFps * 1.2); // Slightly faster for attack
      if (state.attackFrameTime >= attackFrameDuration) {
        state.attackFrameTime -= attackFrameDuration;
        state.attackFrameIndex++;
        
        // Attack finished
        if (state.attackFrameIndex >= attackImages.length) {
          state.isAttacking = false;
          state.attackFrameIndex = 0;
          state.attackFrameTime = 0;
        }
      }
    }

    // Determine which sprite to draw (priority: attack > jump > walk > idle)
    let currentImg: HTMLImageElement | null = null;
    let currentFrameData: Frame | null = null;
    
    const walkFrameData = walkFrameDataRef.current;
    const jumpFrameData = jumpFrameDataRef.current;
    const attackFrameData = attackFrameDataRef.current;
    const idleFrameData = idleFrameDataRef.current;
    
    if (state.isAttacking && attackImages.length > 0) {
      // Use attack frames (highest priority)
      const idx = Math.min(state.attackFrameIndex, attackImages.length - 1);
      currentImg = attackImages[idx];
      currentFrameData = attackFrameData[idx] || null;
    } else if (state.isJumping && jumpImages.length > 0) {
      // Use jump frames
      currentImg = jumpImages[state.jumpFrameIndex];
      currentFrameData = jumpFrameData[state.jumpFrameIndex] || null;
    } else if (state.isWalking && walkImages.length > 0) {
      // Use walk frames when walking
      currentImg = walkImages[state.walkFrameIndex];
      currentFrameData = walkFrameData[state.walkFrameIndex] || null;
    } else if (idleImages.length > 0) {
      // Use idle frames when standing still
      currentImg = idleImages[state.idleFrameIndex];
      currentFrameData = idleFrameData[state.idleFrameIndex] || null;
    } else if (walkImages.length > 0) {
      // Fallback to walk frame 0 if no idle frames
      currentImg = walkImages[0];
      currentFrameData = walkFrameData[0] || null;
    }

    // Draw character
    if (currentImg && currentFrameData) {
      const screenX = state.x - cameraX.current;
      const targetContentHeight = 80; // Target height for the actual character content

      // Get reference content bounds from a walk pose for stable feet anchoring.
      const referenceFrameData = walkFrameData.length > 0 ? walkFrameData[0] : currentFrameData;
      const referenceContentHeight = referenceFrameData.contentBounds.height;

      // Scale based on actual character content, not frame dimensions
      const baseScale = targetContentHeight / referenceContentHeight;
      const scale = baseScale * playerScale.current * (
        // Per-sprite scale multiplier (user-adjustable in the sandbox UI)
        state.isAttacking && attackImages.length > 0
          ? scalesRef.current.attack
          : state.isJumping && jumpImages.length > 0
          ? scalesRef.current.jump
          : state.isWalking && !state.isJumping && !state.isAttacking && walkImages.length > 0
          ? scalesRef.current.walk
          : scalesRef.current.idle
      );

      // Per-sprite scale multiplier (user-adjustable in the sandbox UI)
      const drawWidth = currentImg.width * scale;
      const drawHeight = currentImg.height * scale;

      const contentBounds = currentFrameData.contentBounds;
      const referenceFeetX = (referenceFrameData.contentBounds.x + referenceFrameData.contentBounds.width / 2) * scale;
      const referenceFeetY = (referenceFrameData.contentBounds.y + referenceFrameData.contentBounds.height) * scale;
      
      // Only add bob when walking on ground
      // timeRef is now in seconds, so multiply by 18 (was 0.3 * 60fps) for same visual speed
      const bob = state.isWalking && !state.isJumping && !state.isAttacking ? Math.sin(timeRef.current * 18) * 2 : 0;
      
      // Position so feet are at GROUND_Y while using the reference walk feet point as anchor.
      const drawY = GROUND_Y - referenceFeetY + bob + state.y;
      const drawX = screenX - referenceFeetX;

      // Shadow
      const shadowScale = Math.max(0.3, 1 + state.y / 100);
      const currentShadow = shadowSettingsRef.current;
      const shadowWidth = (currentShadow.width * contentBounds.width * scale) * shadowScale * currentShadow.scale;
      const shadowHeight = currentShadow.height * shadowScale * currentShadow.scale;
      const shadowOpacity = Math.min(1, Math.max(0, currentShadow.opacity * shadowScale));
      ctx.fillStyle = `rgba(0, 0, 0, ${shadowOpacity})`;
      ctx.beginPath();
      ctx.ellipse(screenX + currentShadow.offsetX, GROUND_Y + currentShadow.offsetY, shadowWidth, shadowHeight, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      if (state.direction === "left") {
        // Flip horizontally around the character's center
        ctx.translate(screenX * 2, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(currentImg, drawX, drawY, drawWidth, drawHeight);
      } else {
        ctx.drawImage(currentImg, drawX, drawY, drawWidth, drawHeight);
      }
      ctx.restore();
    }

    const tone = backgroundToneRef.current;
    if (tone.opacity > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, Math.max(0, tone.opacity));
      ctx.fillStyle = tone.color;
      ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
      ctx.restore();
    }

    // Vignette / lighting overlay
    if (lightingRef.current.enabled) {
      const lighting = lightingRef.current;
      const vignette = ctx.createRadialGradient(
        WORLD_WIDTH / 2,
        WORLD_HEIGHT / 2,
        WORLD_HEIGHT * 0.4,
        WORLD_WIDTH / 2,
        WORLD_HEIGHT / 2,
        WORLD_HEIGHT
      );
      vignette.addColorStop(0, "rgba(0, 0, 0, 0)");
      vignette.addColorStop(1, lighting.color === "rgba(0, 0, 0, 0)" ? "rgba(0, 0, 0, 0)" : lighting.color);
      ctx.save();
      ctx.globalAlpha = Math.min(1, Math.max(0, lighting.intensity));
      ctx.fillStyle = vignette;
      ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
      ctx.restore();
    }

    animationRef.current = requestAnimationFrame(gameLoop);
  }, []);

  // Initialize
  useEffect(() => {
    if (!containerRef.current || walkFrames.length === 0) return;

    containerRef.current.innerHTML = "";
    
    const canvas = document.createElement("canvas");
    canvas.width = WORLD_WIDTH;
    canvas.height = WORLD_HEIGHT;
    canvas.style.display = "block";
    canvas.style.borderRadius = "8px";
    canvas.style.objectFit = "contain";
    containerRef.current.appendChild(canvas);
    canvasRef.current = canvas;

    characterState.current.x = WORLD_WIDTH / 2;
    characterState.current.y = 0;
    characterState.current.velocityY = 0;
    characterState.current.isJumping = false;
    characterState.current.isAttacking = false;
    cameraX.current = 0;
    lastTimeRef.current = performance.now(); // Reset time reference

    animationRef.current = requestAnimationFrame(gameLoop);

    const isEditableTarget = (target: EventTarget | null) => {
      const element = target as HTMLElement | null;
      return Boolean(element?.closest("input, textarea, select, [contenteditable='true']"));
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      const gameplayKey = [" ", "Spacebar", "w", "W", "ArrowUp", "a", "A", "ArrowLeft", "d", "D", "ArrowRight", "j", "J", "k", "K"].includes(e.key);
      if (gameplayKey && !isEditableTarget(e.target)) e.preventDefault();
      if (e.key === "d" || e.key === "D" || e.key === "ArrowRight") {
        keysPressed.current.add("right");
      }
      if (e.key === "a" || e.key === "A" || e.key === "ArrowLeft") {
        keysPressed.current.add("left");
      }
      // Jump on W or Up arrow - only if on ground and not attacking
      if ((e.key === " " || e.key === "Spacebar" || e.key === "w" || e.key === "W" || e.key === "ArrowUp" || e.key === "k" || e.key === "K") && !characterState.current.isJumping && !characterState.current.isAttacking) {
        characterState.current.isJumping = true;
        characterState.current.velocityY = JUMP_VELOCITY;
        characterState.current.jumpFrameIndex = 0;
        characterState.current.jumpFrameTime = 0;
      }
      // Attack on J - only if not already attacking
      if ((e.key === "j" || e.key === "J") && !characterState.current.isAttacking) {
        characterState.current.isAttacking = true;
        characterState.current.attackFrameIndex = 0;
        characterState.current.attackFrameTime = 0;
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const gameplayKey = [" ", "Spacebar", "w", "W", "ArrowUp", "a", "A", "ArrowLeft", "d", "D", "ArrowRight", "j", "J", "k", "K"].includes(e.key);
      if (gameplayKey && !isEditableTarget(e.target)) e.preventDefault();
      if (e.key === "d" || e.key === "D" || e.key === "ArrowRight") {
        keysPressed.current.delete("right");
      }
      if (e.key === "a" || e.key === "A" || e.key === "ArrowLeft") {
        keysPressed.current.delete("left");
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      cancelAnimationFrame(animationRef.current);
    };
  }, [walkFrames, gameLoop]);

  return (
    <div className="pixi-sandbox-container">
      <div ref={containerRef} className="pixi-canvas-wrapper" />
    </div>
  );
}
