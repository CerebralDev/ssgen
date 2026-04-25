"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";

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

export type IsoDirection = "N" | "NE" | "E" | "SE" | "S" | "SW" | "W" | "NW";
export type IsoAction = "walk" | "jump" | "attack" | "idle";

export interface SandboxSprite {
  id: string;
  action: IsoAction;
  direction: IsoDirection;
  sourceDirection?: IsoDirection;
  flipX?: boolean;
  frames: Frame[];
}

export interface IsometricScales {
  walkDown: number;
  walkUp: number;
  walkSide: number;
  walkDownRight?: number;
  walkUpRight?: number;
  jump?: number;
  attackDown: number;
  attackUp: number;
  attackSide: number;
  attackDownRight?: number;
  attackUpRight?: number;
  idle: number;
}

interface CharacterShadowSettings {
  width: number;
  height: number;
  scale: number;
  offsetX: number;
  opacity: number;
  offsetY: number;
}

interface BackgroundToneSettings {
  color: string;
  opacity: number;
}

export const DEFAULT_ISOMETRIC_SCALES: IsometricScales = {
  walkDown: 1,
  walkUp: 1,
  walkSide: 1,
  walkDownRight: 1,
  walkUpRight: 1,
  jump: 1,
  attackDown: 1,
  attackUp: 1,
  attackSide: 1.45,
  attackDownRight: 1.2,
  attackUpRight: 1.2,
  idle: 1,
};

interface IsometricSandboxProps {
  sprites?: SandboxSprite[];
  movementMode?: "4-way" | "8-way";
  walkDownFrames?: Frame[];
  walkUpFrames?: Frame[];
  walkLeftFrames?: Frame[];
  walkRightFrames?: Frame[];
  attackDownFrames?: Frame[];
  attackUpFrames?: Frame[];
  attackSideFrames?: Frame[];
  idleFrames?: Frame[];
  fps: number;
  mapUrl?: string | null;
  spriteScales?: IsometricScales;
  mapScale?: number;
  sandboxPlayerScale?: number;
  shadowSettings?: Partial<CharacterShadowSettings>;
  backgroundImageEnabled?: boolean;
  backgroundColor?: string;
  backgroundTone?: Partial<BackgroundToneSettings>;
  night?: boolean;
}

interface LoadedSprite extends SandboxSprite {
  images: HTMLImageElement[];
}

const VIEWPORT_WIDTH = 800;
const VIEWPORT_HEIGHT = 600;
const FALLBACK_WORLD_WIDTH = 1800;
const FALLBACK_WORLD_HEIGHT = 1200;
const MOVE_SPEED = 3;
const DEFAULT_SHADOW_SETTINGS: CharacterShadowSettings = {
  width: 0.33,
  height: 6,
  scale: 1,
  offsetX: 0,
  opacity: 0.3,
  offsetY: -2,
};
const DEFAULT_BACKGROUND_TONE: BackgroundToneSettings = {
  color: "rgba(255, 255, 255, 0)",
  opacity: 0,
};

function directionFromVector(dx: number, dy: number, mode: "4-way" | "8-way"): IsoDirection {
  if (mode === "4-way") {
    if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? "E" : "W";
    return dy > 0 ? "S" : "N";
  }
  if (dx > 0 && dy > 0) return "SE";
  if (dx > 0 && dy < 0) return "NE";
  if (dx < 0 && dy > 0) return "SW";
  if (dx < 0 && dy < 0) return "NW";
  if (dx > 0) return "E";
  if (dx < 0) return "W";
  if (dy < 0) return "N";
  return "S";
}

function scaleKey(action: IsoAction, direction: IsoDirection): keyof IsometricScales {
  if (action === "idle") return "idle";
  if (action === "jump") return "jump";
  const isDiagDown = direction === "SE" || direction === "SW";
  const isDiagUp = direction === "NE" || direction === "NW";
  const isSide = direction === "E" || direction === "W";
  if (action === "attack") {
    if (isDiagDown) return "attackDownRight";
    if (isDiagUp) return "attackUpRight";
    if (isSide) return "attackSide";
    return direction === "N" ? "attackUp" : "attackDown";
  }
  if (isDiagDown) return "walkDownRight";
  if (isDiagUp) return "walkUpRight";
  if (isSide) return "walkSide";
  return direction === "N" ? "walkUp" : "walkDown";
}

function buildLegacySprites(props: IsometricSandboxProps): SandboxSprite[] {
  const sprites: SandboxSprite[] = [];
  if (props.walkDownFrames?.length) sprites.push({ id: "walk-S", action: "walk", direction: "S", frames: props.walkDownFrames });
  if (props.walkUpFrames?.length) sprites.push({ id: "walk-N", action: "walk", direction: "N", frames: props.walkUpFrames });
  if (props.walkLeftFrames?.length) {
    sprites.push({ id: "walk-E", action: "walk", direction: "E", frames: props.walkLeftFrames });
    sprites.push({ id: "walk-W", action: "walk", direction: "W", sourceDirection: "E", flipX: true, frames: props.walkLeftFrames });
  }
  if (props.attackDownFrames?.length) sprites.push({ id: "attack-S", action: "attack", direction: "S", frames: props.attackDownFrames });
  if (props.attackUpFrames?.length) sprites.push({ id: "attack-N", action: "attack", direction: "N", frames: props.attackUpFrames });
  if (props.attackSideFrames?.length) {
    sprites.push({ id: "attack-E", action: "attack", direction: "E", frames: props.attackSideFrames });
    sprites.push({ id: "attack-W", action: "attack", direction: "W", sourceDirection: "E", flipX: true, frames: props.attackSideFrames });
  }
  if (props.idleFrames?.length) sprites.push({ id: "idle-S", action: "idle", direction: "S", frames: props.idleFrames });
  return sprites;
}

export default function IsometricSandbox(props: IsometricSandboxProps) {
  const {
    fps,
    mapUrl,
    mapScale = 1,
    movementMode = "4-way",
    spriteScales,
    sandboxPlayerScale = 1,
    shadowSettings,
    backgroundImageEnabled = true,
    backgroundColor = "#2d5a27",
    backgroundTone,
    night = false,
  } = props;
  const inputSprites = useMemo(() => props.sprites?.length ? props.sprites : buildLegacySprites(props), [props]);
  const scales = spriteScales ?? DEFAULT_ISOMETRIC_SCALES;
  const scalesRef = useRef(scales);
  scalesRef.current = scales;
  const playerScaleRef = useRef(sandboxPlayerScale);
  playerScaleRef.current = Math.max(0.1, sandboxPlayerScale);
  const shadowSettingsRef = useRef(DEFAULT_SHADOW_SETTINGS);
  shadowSettingsRef.current = { ...DEFAULT_SHADOW_SETTINGS, ...shadowSettings };
  const backgroundColorRef = useRef(backgroundColor);
  backgroundColorRef.current = backgroundColor;
  const backgroundToneRef = useRef(DEFAULT_BACKGROUND_TONE);
  backgroundToneRef.current = { ...DEFAULT_BACKGROUND_TONE, ...backgroundTone };
  const nightRef = useRef(night);
  nightRef.current = night;
  const mapScaleRef = useRef(mapScale);
  mapScaleRef.current = mapScale;
  const backgroundImageEnabledRef = useRef(backgroundImageEnabled);
  backgroundImageEnabledRef.current = backgroundImageEnabled;
  const movementModeRef = useRef(movementMode);
  movementModeRef.current = movementMode;
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const spritesRef = useRef<LoadedSprite[]>([]);
  const mapImageRef = useRef<HTMLImageElement | null>(null);
  const mapLoadedRef = useRef(false);
  const keysPressed = useRef<Set<string>>(new Set());
  const animationRef = useRef<number>(0);
  const lastTimeRef = useRef(performance.now());
  const fpsRef = useRef(fps);
  fpsRef.current = fps;
  const stateRef = useRef({
    worldX: FALLBACK_WORLD_WIDTH / 2,
    worldY: FALLBACK_WORLD_HEIGHT / 2,
    direction: "S" as IsoDirection,
    isWalking: false,
    isAttacking: false,
    isJumping: false,
    walkFrameIndex: 0,
    walkFrameTime: 0,
    attackFrameIndex: 0,
    attackFrameTime: 0,
    jumpFrameIndex: 0,
    jumpFrameTime: 0,
    idleFrameIndex: 0,
    idleFrameTime: 0,
  });

  useEffect(() => {
    let cancelled = false;
    async function loadSprites() {
      const loaded: LoadedSprite[] = [];
      for (const sprite of inputSprites) {
        const images: HTMLImageElement[] = [];
        for (const frame of sprite.frames) {
          const img = new Image();
          img.src = frame.dataUrl;
          await new Promise<void>((resolve) => {
            img.onload = () => resolve();
            img.onerror = () => resolve();
          });
          images.push(img);
        }
        loaded.push({ ...sprite, images });
      }
      if (!cancelled) spritesRef.current = loaded;
    }
    loadSprites();
    return () => {
      cancelled = true;
    };
  }, [inputSprites]);

  useEffect(() => {
    if (!mapUrl) {
      mapLoadedRef.current = false;
      mapImageRef.current = null;
      return;
    }
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      mapImageRef.current = img;
      mapLoadedRef.current = true;
      stateRef.current.worldX = (img.naturalWidth * mapScaleRef.current) / 2;
      stateRef.current.worldY = (img.naturalHeight * mapScaleRef.current) / 2;
    };
    img.onerror = () => {
      mapLoadedRef.current = false;
    };
    img.src = mapUrl;
  }, [mapUrl]);

  const getSprite = useCallback((action: IsoAction, direction: IsoDirection) => {
    const sprites = spritesRef.current;
    return (
      sprites.find((sprite) => sprite.action === action && sprite.direction === direction) ||
      sprites.find((sprite) => sprite.action === action && sprite.direction === "E") ||
      sprites.find((sprite) => sprite.action === action && sprite.direction === "S") ||
      sprites.find((sprite) => sprite.action === action)
    );
  }, []);

  const gameLoop = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d")!;
    ctx.imageSmoothingEnabled = false;

    const currentTime = performance.now();
    const deltaTime = (currentTime - lastTimeRef.current) / 1000;
    lastTimeRef.current = currentTime;
    const state = stateRef.current;

    const movingUp = keysPressed.current.has("up");
    const movingDown = keysPressed.current.has("down");
    const movingLeft = keysPressed.current.has("left");
    const movingRight = keysPressed.current.has("right");
    const canMove = !state.isAttacking;
    const isMoving = canMove && (movingUp || movingDown || movingLeft || movingRight);
    let dx = 0;
    let dy = 0;
    if (canMove) {
      if (movingRight) dx += 1;
      if (movingLeft) dx -= 1;
      if (movingDown) dy += 1;
      if (movingUp) dy -= 1;
    }
    if (dx !== 0 && dy !== 0) {
      const len = Math.sqrt(dx * dx + dy * dy);
      dx /= len;
      dy /= len;
    }
    if (isMoving) {
      state.direction = directionFromVector(dx, dy, movementModeRef.current);
      const moveAmount = MOVE_SPEED * deltaTime * 60;
      state.worldX += dx * moveAmount;
      state.worldY += dy * moveAmount;
    }
    state.isWalking = isMoving;

    const mapImg = mapImageRef.current;
    const currentMapScale = mapScaleRef.current;
    const mapW = (mapImg?.naturalWidth || FALLBACK_WORLD_WIDTH) * currentMapScale;
    const mapH = (mapImg?.naturalHeight || FALLBACK_WORLD_HEIGHT) * currentMapScale;
    state.worldX = Math.max(20, Math.min(mapW - 20, state.worldX));
    state.worldY = Math.max(20, Math.min(mapH - 20, state.worldY));

    let cameraX = state.worldX - VIEWPORT_WIDTH / 2;
    let cameraY = state.worldY - VIEWPORT_HEIGHT / 2;
    cameraX = Math.max(0, Math.min(mapW - VIEWPORT_WIDTH, cameraX));
    cameraY = Math.max(0, Math.min(mapH - VIEWPORT_HEIGHT, cameraY));
    if (mapW < VIEWPORT_WIDTH) cameraX = -(VIEWPORT_WIDTH - mapW) / 2;
    if (mapH < VIEWPORT_HEIGHT) cameraY = -(VIEWPORT_HEIGHT - mapH) / 2;

    ctx.clearRect(0, 0, VIEWPORT_WIDTH, VIEWPORT_HEIGHT);
    if (backgroundImageEnabledRef.current && mapLoadedRef.current && mapImg) {
      ctx.drawImage(mapImg, -cameraX, -cameraY, mapW, mapH);
    } else {
      ctx.fillStyle = backgroundColorRef.current;
      ctx.fillRect(0, 0, VIEWPORT_WIDTH, VIEWPORT_HEIGHT);
      ctx.strokeStyle = "rgba(255,255,255,0.05)";
      for (let x = -cameraX % 32; x < VIEWPORT_WIDTH; x += 32) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, VIEWPORT_HEIGHT);
        ctx.stroke();
      }
      for (let y = -cameraY % 32; y < VIEWPORT_HEIGHT; y += 32) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(VIEWPORT_WIDTH, y);
        ctx.stroke();
      }
      ctx.fillStyle = "#ffffff";
      ctx.font = "16px Arial";
      ctx.textAlign = "center";
      ctx.fillText(mapUrl ? "Loading map..." : "Generate a map to explore!", VIEWPORT_WIDTH / 2, VIEWPORT_HEIGHT / 2);
    }

    const tone = backgroundToneRef.current;
    if (tone.opacity > 0) {
      ctx.fillStyle = tone.color;
      ctx.globalAlpha = tone.opacity;
      ctx.fillRect(0, 0, VIEWPORT_WIDTH, VIEWPORT_HEIGHT);
      ctx.globalAlpha = 1;
    }
    if (nightRef.current) {
      ctx.fillStyle = "rgba(7, 17, 31, 0.38)";
      ctx.fillRect(0, 0, VIEWPORT_WIDTH, VIEWPORT_HEIGHT);
    }

    const currentFps = fpsRef.current;
    if (state.isAttacking) {
      state.attackFrameTime += deltaTime;
      const sprite = getSprite("attack", state.direction);
      const frameCount = sprite?.frames.length || 0;
      if (state.attackFrameTime >= 1 / (currentFps * 1.2)) {
        state.attackFrameTime = 0;
        state.attackFrameIndex++;
        if (state.attackFrameIndex >= frameCount) {
          state.isAttacking = false;
          state.attackFrameIndex = 0;
        }
      }
    }
    if (state.isJumping) {
      state.jumpFrameTime += deltaTime;
      const sprite = getSprite("jump", state.direction);
      const frameCount = sprite?.frames.length || 0;
      if (state.jumpFrameTime >= 1 / currentFps) {
        state.jumpFrameTime = 0;
        state.jumpFrameIndex++;
        if (state.jumpFrameIndex >= frameCount) {
          state.isJumping = false;
          state.jumpFrameIndex = 0;
        }
      }
    }
    if (state.isWalking) {
      state.walkFrameTime += deltaTime;
      const sprite = getSprite("walk", state.direction);
      if (state.walkFrameTime >= 1 / currentFps && sprite?.frames.length) {
        state.walkFrameTime = 0;
        state.walkFrameIndex = (state.walkFrameIndex + 1) % sprite.frames.length;
      }
    } else {
      state.walkFrameIndex = 0;
    }
    if (!state.isWalking && !state.isAttacking && !state.isJumping) {
      const idle = getSprite("idle", state.direction);
      if (idle?.frames.length) {
        state.idleFrameTime += deltaTime;
        if (state.idleFrameTime >= 1 / (currentFps * 0.5)) {
          state.idleFrameTime = 0;
          state.idleFrameIndex = (state.idleFrameIndex + 1) % idle.frames.length;
        }
      }
    }

    let action: IsoAction = "idle";
    let frameIndex = state.idleFrameIndex;
    if (state.isAttacking) {
      action = "attack";
      frameIndex = state.attackFrameIndex;
    } else if (state.isJumping) {
      action = "jump";
      frameIndex = state.jumpFrameIndex;
    } else if (state.isWalking) {
      action = "walk";
      frameIndex = state.walkFrameIndex;
    }

    let sprite = getSprite(action, state.direction);
    if (action === "idle" && !sprite) sprite = getSprite("walk", "S");
    if (sprite?.images.length) {
      const idx = Math.min(frameIndex % sprite.images.length, sprite.images.length - 1);
      const img = sprite.images[idx];
      const frame = sprite.frames[idx];
      const referenceFrame = getSprite("walk", "S")?.frames[0] || frame;
      const baseScale = 84 / Math.max(1, referenceFrame.contentBounds.height);
      const key = scaleKey(action, state.direction);
      const multiplier = scalesRef.current[key] ?? 1;
      const scale = baseScale * multiplier * playerScaleRef.current;
      const screenX = state.worldX - cameraX;
      const screenY = state.worldY - cameraY;
      const bounds = frame.contentBounds;
      const drawWidth = img.width * scale;
      const drawHeight = img.height * scale;
      const contentCenterX = (bounds.x + bounds.width / 2) * scale;
      const contentCenterY = (bounds.y + bounds.height / 2) * scale;
      const drawX = screenX - contentCenterX;
      const jumpSprite = action === "jump" ? sprite : null;
      const jumpProgress = jumpSprite?.images.length
        ? Math.min(1, state.jumpFrameIndex / Math.max(1, jumpSprite.images.length - 1))
        : 0;
      const jumpLift = action === "jump" ? Math.sin(jumpProgress * Math.PI) * 34 : 0;
      const drawY = screenY - contentCenterY - jumpLift;

      const currentShadow = shadowSettingsRef.current;
      ctx.fillStyle = `rgba(0, 0, 0, ${Math.max(0, Math.min(1, currentShadow.opacity))})`;
      ctx.beginPath();
      ctx.ellipse(
        screenX + currentShadow.offsetX,
        screenY + (bounds.height * scale) / 2 + currentShadow.offsetY,
        ((bounds.width * scale) / 3) * currentShadow.width * 3 * currentShadow.scale,
        currentShadow.height * currentShadow.scale,
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();

      ctx.save();
      if (sprite.flipX) {
        ctx.translate(screenX * 2, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(img, screenX - contentCenterX, drawY, drawWidth, drawHeight);
      } else {
        ctx.drawImage(img, drawX, drawY, drawWidth, drawHeight);
      }
      ctx.restore();
    }

    const vignette = ctx.createRadialGradient(VIEWPORT_WIDTH / 2, VIEWPORT_HEIGHT / 2, VIEWPORT_HEIGHT * 0.5, VIEWPORT_WIDTH / 2, VIEWPORT_HEIGHT / 2, VIEWPORT_HEIGHT);
    vignette.addColorStop(0, "rgba(0, 0, 0, 0)");
    vignette.addColorStop(1, "rgba(0, 0, 0, 0.3)");
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, VIEWPORT_WIDTH, VIEWPORT_HEIGHT);

    animationRef.current = requestAnimationFrame(gameLoop);
  }, [getSprite, mapUrl]);

  useEffect(() => {
    if (!containerRef.current || inputSprites.length === 0) return;
    containerRef.current.innerHTML = "";
    const canvas = document.createElement("canvas");
    canvas.width = VIEWPORT_WIDTH;
    canvas.height = VIEWPORT_HEIGHT;
    canvas.style.display = "block";
    canvas.style.borderRadius = "8px";
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    canvas.style.objectFit = "contain";
    containerRef.current.appendChild(canvas);
    canvasRef.current = canvas;
    lastTimeRef.current = performance.now();
    animationRef.current = requestAnimationFrame(gameLoop);

    const isEditableTarget = (target: EventTarget | null) => {
      const element = target as HTMLElement | null;
      return Boolean(element?.closest("input, textarea, select, [contenteditable='true']"));
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      const gameplayKey = [" ", "Spacebar", "w", "W", "ArrowUp", "s", "S", "ArrowDown", "a", "A", "ArrowLeft", "d", "D", "ArrowRight", "j", "J", "k", "K"].includes(e.key);
      if (gameplayKey && !isEditableTarget(e.target)) e.preventDefault();
      if (e.key === "d" || e.key === "D" || e.key === "ArrowRight") keysPressed.current.add("right");
      if (e.key === "a" || e.key === "A" || e.key === "ArrowLeft") keysPressed.current.add("left");
      if (e.key === "w" || e.key === "W" || e.key === "ArrowUp") keysPressed.current.add("up");
      if (e.key === "s" || e.key === "S" || e.key === "ArrowDown") keysPressed.current.add("down");
      if ((e.key === "j" || e.key === "J") && !stateRef.current.isAttacking && getSprite("attack", stateRef.current.direction)) {
        stateRef.current.isAttacking = true;
        stateRef.current.attackFrameIndex = 0;
        stateRef.current.attackFrameTime = 0;
      }
      if ((e.key === " " || e.key === "Spacebar" || e.key === "k" || e.key === "K") && !stateRef.current.isJumping && getSprite("jump", stateRef.current.direction)) {
        stateRef.current.isJumping = true;
        stateRef.current.jumpFrameIndex = 0;
        stateRef.current.jumpFrameTime = 0;
      }
    };
    const handleKeyUp = (e: KeyboardEvent) => {
      const gameplayKey = [" ", "Spacebar", "w", "W", "ArrowUp", "s", "S", "ArrowDown", "a", "A", "ArrowLeft", "d", "D", "ArrowRight", "j", "J", "k", "K"].includes(e.key);
      if (gameplayKey && !isEditableTarget(e.target)) e.preventDefault();
      if (e.key === "d" || e.key === "D" || e.key === "ArrowRight") keysPressed.current.delete("right");
      if (e.key === "a" || e.key === "A" || e.key === "ArrowLeft") keysPressed.current.delete("left");
      if (e.key === "w" || e.key === "W" || e.key === "ArrowUp") keysPressed.current.delete("up");
      if (e.key === "s" || e.key === "S" || e.key === "ArrowDown") keysPressed.current.delete("down");
    };
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      cancelAnimationFrame(animationRef.current);
    };
  }, [gameLoop, getSprite, inputSprites.length]);

  return (
    <div className="pixi-sandbox-container">
      <div ref={containerRef} className="pixi-canvas-wrapper" />
    </div>
  );
}
