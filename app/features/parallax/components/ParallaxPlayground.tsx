"use client";

import { useEffect, useMemo, useState } from "react";
import { Pause, Play, SkipBack } from "lucide-react";
import type { ParallaxLayerSpec } from "../types";
import { PlaceholderPlayer } from "./PlaceholderPlayer";

interface ParallaxPlaygroundProps {
  layers: ParallaxLayerSpec[];
  width: number;
  height: number;
  conceptImageUrl?: string | null;
  showGroundLine: boolean;
  onShowGroundLineChange: (value: boolean) => void;
  onLayerChange: (layerId: string, patch: Partial<ParallaxLayerSpec>) => void;
}

const FALLBACK_LAYER_COLORS: Record<string, string> = {
  sky: "linear-gradient(to bottom, #17284a, #4b3b79 58%, #2d254a)",
  far_background: "linear-gradient(to top, rgba(42, 68, 97, .82), transparent 55%)",
  distant_background: "linear-gradient(to top, rgba(32, 83, 77, .72), transparent 64%)",
  midground: "linear-gradient(to top, rgba(32, 94, 65, .82), transparent 58%)",
  near_background: "linear-gradient(to top, rgba(54, 72, 42, .9), transparent 50%)",
  foreground: "linear-gradient(to top, rgba(8, 18, 16, .96), transparent 42%)",
  atmosphere_overlay: "linear-gradient(to right, transparent, rgba(156, 216, 209, .18), transparent)",
};

export function ParallaxPlayground({
  layers,
  width,
  height,
  conceptImageUrl,
  showGroundLine,
  onShowGroundLineChange,
  onLayerChange,
}: ParallaxPlaygroundProps) {
  const [playing, setPlaying] = useState(true);
  const [cameraX, setCameraX] = useState(0);
  const sortedLayers = useMemo(() => layers.slice().sort((a, b) => a.order - b.order), [layers]);

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    let raf = 0;
    const tick = () => {
      frame += 1;
      setCameraX(frame * 1.6);
      raf = window.requestAnimationFrame(tick);
    };
    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [playing]);

  return (
    <section className="parallax-preview-panel">
      <div className="parallax-preview-head">
        <div>
          <span className="crumb">Preview</span>
          <h2>Layer Playground</h2>
        </div>
        <div className="parallax-preview-actions">
          <button className="btn ghost" title={playing ? "Pause auto-scroll" : "Play auto-scroll"} onClick={() => setPlaying((value) => !value)}>
            {playing ? <Pause size={15} /> : <Play size={15} />}
          </button>
          <button className="btn ghost" title="Reset camera" onClick={() => setCameraX(0)}>
            <SkipBack size={15} />
          </button>
          <span className="parallax-size-chip">{width}x{height}</span>
        </div>
      </div>

      <div className="parallax-stage-frame">
        <div className="parallax-stage" style={{ aspectRatio: `${Math.max(1, width)} / ${Math.max(1, height)}` }}>
          {conceptImageUrl && (
            <div
              className="parallax-concept-underlay"
              style={{ backgroundImage: `url(${conceptImageUrl})` }}
            />
          )}
          {sortedLayers.map((layer) => {
            if (layer.visible === false) return null;
            const fallback = FALLBACK_LAYER_COLORS[layer.kind] || FALLBACK_LAYER_COLORS.midground;
            const x = -((cameraX * layer.parallaxSpeed) % 1000);
            const overlap = Math.max(0, Math.min(30, layer.tileOverlapPercent || 0));
            const tileStep = 100 - overlap;
            const commonStyle = {
              backgroundImage: layer.imageUrl ? `url(${layer.imageUrl})` : fallback,
              backgroundSize: layer.imageUrl ? `auto ${Math.max(0.1, layer.scale || 1) * 100}%` : "100% 100%",
              backgroundRepeat: "no-repeat",
            };
            return (
              <div
                key={layer.id}
                className={`parallax-layer-preview ${layer.imageUrl ? "has-image" : "placeholder"}`}
                style={{
                  zIndex: layer.zIndex,
                  opacity: layer.opacity,
                  transform: `translate3d(${x}px, ${layer.yOffset || 0}px, 0)`,
                }}
              >
                {layer.tileHorizontal ? (
                  <span className="parallax-tile-strip">
                    <i
                      className="parallax-tile"
                      style={{
                        ...commonStyle,
                        left: "0%",
                        zIndex: layer.tileOverlapSide === "left" ? 2 : 1,
                      }}
                    />
                    <i
                      className="parallax-tile"
                      style={{
                        ...commonStyle,
                        left: `${tileStep}%`,
                        zIndex: layer.tileOverlapSide === "right" ? 2 : 1,
                      }}
                    />
                    <i
                      className="parallax-tile"
                      style={{
                        ...commonStyle,
                        left: `${tileStep * 2}%`,
                        zIndex: 0,
                      }}
                    />
                  </span>
                ) : (
                  <span className="parallax-single-tile" style={commonStyle} />
                )}
                {!layer.imageUrl && (
                  <span className="parallax-layer-label">{layer.name}</span>
                )}
              </div>
            );
          })}
          {showGroundLine && <div className="parallax-corridor" />}
          <PlaceholderPlayer />
        </div>
      </div>

      <div className="parallax-layer-toggles">
        <div className="parallax-layer-toggle-list">
          {sortedLayers.map((layer) => (
            <label key={layer.id} className="check compact">
              <input
                type="checkbox"
                checked={layer.visible !== false}
                onChange={(event) => onLayerChange(layer.id, { visible: event.target.checked })}
              />
              <span className="box" />
              <span>{layer.name}</span>
            </label>
          ))}
        </div>
        <div className="parallax-preview-bottom-actions">
          <label className="check compact" title="Show or hide the gameplay ground guide line under the character">
            <input
              type="checkbox"
              checked={showGroundLine}
              onChange={(event) => onShowGroundLineChange(event.target.checked)}
            />
            <span className="box" />
            <span>Ground line</span>
          </label>
        </div>
      </div>
    </section>
  );
}
