"use client";

import { useEffect, useRef, useState } from "react";
import { RotateCcw, Save, X } from "lucide-react";

interface TransparencyEditorProps {
  imageUrl: string;
  layerName: string;
  onApply: (dataUrl: string) => void;
  onClose: () => void;
}

export function TransparencyEditor({ imageUrl, layerName, onApply, onClose }: TransparencyEditorProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [brushSize, setBrushSize] = useState(28);
  const [drawing, setDrawing] = useState(false);

  const loadImage = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const maxWidth = 960;
      const scale = Math.min(1, maxWidth / img.width);
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    };
    img.src = imageUrl;
  };

  useEffect(loadImage, [imageUrl]);

  const eraseAt = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * canvas.width;
    const y = ((clientY - rect.top) / rect.height) * canvas.height;
    ctx.save();
    ctx.globalCompositeOperation = "destination-out";
    ctx.beginPath();
    ctx.arc(x, y, brushSize / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  return (
    <div className="modal-backdrop">
      <section className="modal transparency-editor-modal">
        <div className="modal-head">
          <div>
            <span className="crumb">Transparency Editor</span>
            <h2>{layerName}</h2>
          </div>
          <button className="icon-btn" onClick={onClose} title="Close"><X size={16} /></button>
        </div>
        <div className="transparency-toolbar">
          <label className="field">
            <span className="field-label">Brush <b>{brushSize}px</b></span>
            <input className="slider" type="range" min={4} max={96} step={2} value={brushSize} onChange={(event) => setBrushSize(Number(event.target.value))} />
          </label>
          <button className="btn ghost" onClick={loadImage}><RotateCcw size={14} />Reset</button>
          <button className="btn primary" onClick={() => {
            const dataUrl = canvasRef.current?.toDataURL("image/png");
            if (dataUrl) onApply(dataUrl);
          }}><Save size={14} />Apply</button>
        </div>
        <div className="transparency-canvas-wrap">
          <canvas
            ref={canvasRef}
            onPointerDown={(event) => {
              setDrawing(true);
              eraseAt(event.clientX, event.clientY);
            }}
            onPointerMove={(event) => {
              if (drawing) eraseAt(event.clientX, event.clientY);
            }}
            onPointerUp={() => setDrawing(false)}
            onPointerLeave={() => setDrawing(false)}
          />
        </div>
      </section>
    </div>
  );
}
