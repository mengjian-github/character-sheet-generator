"use client";

// Local-only Character Sheet Editor. All image decoding, drawing and PNG
// encoding happen in the visitor's browser; nothing is uploaded.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Dropzone } from "@/components/Layout";
import { formatMessage, type UiStrings } from "@/lib/ui-strings";
import { track } from "@/lib/shipsite-events";

const BOARD_W = 3000;
const BOARD_H = 2000;
const INK = "#172622";
const MUTED = "#4A635A";
const PANEL = "#F1F6F1";
const EDGE = "#BFD4C6";
const DEFAULT_PALETTE = ["#F4A259", "#79D8B2", "#F2D0A4", "#C9301C", "#165B4E"];

type SlotId = "front" | "side" | "back" | "expr1" | "expr2" | "expr3";
type PresetId = "oc-profile" | "turnaround" | "expression-sheet";
type Placement = { img: HTMLImageElement; file: string; scale: number; x: number; y: number };
type Rect = { x: number; y: number; w: number; h: number };

const PRESETS: PresetId[] = ["oc-profile", "turnaround", "expression-sheet"];
const SLOT_ORDER: SlotId[] = ["front", "side", "back", "expr1", "expr2", "expr3"];
const HEX_RE = /^#[0-9a-fA-F]{6}$/;

const LAYOUTS: Record<PresetId, Record<SlotId | "notes", Rect>> = {
  "oc-profile": {
    front: { x: 0.04, y: 0.27, w: 0.41, h: 0.68 },
    side: { x: 0.47, y: 0.27, w: 0.24, h: 0.32 },
    back: { x: 0.73, y: 0.27, w: 0.23, h: 0.32 },
    expr1: { x: 0.47, y: 0.63, w: 0.075, h: 0.32 },
    expr2: { x: 0.555, y: 0.63, w: 0.075, h: 0.32 },
    expr3: { x: 0.64, y: 0.63, w: 0.075, h: 0.32 },
    notes: { x: 0.73, y: 0.63, w: 0.23, h: 0.32 },
  },
  turnaround: {
    front: { x: 0.04, y: 0.27, w: 0.29, h: 0.52 },
    side: { x: 0.355, y: 0.27, w: 0.29, h: 0.52 },
    back: { x: 0.67, y: 0.27, w: 0.29, h: 0.52 },
    expr1: { x: 0.04, y: 0.82, w: 0.15, h: 0.14 },
    expr2: { x: 0.205, y: 0.82, w: 0.15, h: 0.14 },
    expr3: { x: 0.37, y: 0.82, w: 0.15, h: 0.14 },
    notes: { x: 0.54, y: 0.82, w: 0.42, h: 0.14 },
  },
  "expression-sheet": {
    expr1: { x: 0.04, y: 0.27, w: 0.29, h: 0.45 },
    expr2: { x: 0.355, y: 0.27, w: 0.29, h: 0.45 },
    expr3: { x: 0.67, y: 0.27, w: 0.29, h: 0.45 },
    front: { x: 0.04, y: 0.75, w: 0.18, h: 0.2 },
    side: { x: 0.24, y: 0.75, w: 0.18, h: 0.2 },
    back: { x: 0.44, y: 0.75, w: 0.18, h: 0.2 },
    notes: { x: 0.64, y: 0.75, w: 0.32, h: 0.2 },
  },
};

function slotLabel(t: UiStrings, slot: SlotId): string {
  switch (slot) {
    case "front": return t.slotFront;
    case "side": return t.slotSide;
    case "back": return t.slotBack;
    case "expr1": return t.slotExpr1;
    case "expr2": return t.slotExpr2;
    default: return t.slotExpr3;
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const out: string[] = [];
  for (const para of String(text || "").split("\n")) {
    let line = "";
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const cand = line ? `${line} ${word}` : word;
      if (ctx.measureText(cand).width > maxWidth && line) { out.push(line); line = word; } else line = cand;
    }
    out.push(line);
  }
  return out;
}

function drawBoard(ctx: CanvasRenderingContext2D, s: {
  preset: PresetId; placements: Partial<Record<SlotId, Placement>>;
  name: string; traits: string; notes: string; palette: string[];
  labels: Record<SlotId, string>; fallbackName: string; notesTitle: string;
}) {
  ctx.save();
  ctx.clearRect(0, 0, BOARD_W, BOARD_H);
  ctx.fillStyle = "#FFFDF6";
  ctx.fillRect(0, 0, BOARD_W, BOARD_H);

  const validPalette = s.palette.filter((h) => HEX_RE.test(h)).slice(0, 6);
  const chip = 190, gap = 36;
  const palW = validPalette.length * (chip + gap);
  const leftMax = BOARD_W - Math.max(0, palW) - 260;
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  ctx.fillStyle = INK;
  let nameSize = 116;
  ctx.font = `700 ${nameSize}px 'IBM Plex Sans', Arial, sans-serif`;
  while (ctx.measureText(s.name || s.fallbackName).width > leftMax && nameSize > 52) {
    nameSize -= 6; ctx.font = `700 ${nameSize}px 'IBM Plex Sans', Arial, sans-serif`;
  }
  ctx.fillText(s.name || s.fallbackName, 110, 205);
  ctx.fillStyle = MUTED;
  ctx.font = "500 52px 'IBM Plex Sans', Arial, sans-serif";
  const traitLines = wrapText(ctx, s.traits, leftMax);
  traitLines.slice(0, 2).forEach((l, i) => ctx.fillText(l, 112, 295 + i * 62));

  let cx = BOARD_W - 110 - chip;
  ctx.textAlign = "center";
  for (const hex of [...validPalette].reverse()) {
    ctx.fillStyle = hex;
    roundRect(ctx, cx, 96, chip, chip, 26); ctx.fill();
    ctx.strokeStyle = EDGE; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = INK;
    ctx.font = "600 32px 'IBM Plex Mono', ui-monospace, monospace";
    ctx.fillText(hex.toUpperCase(), cx + chip / 2, 338);
    cx -= chip + gap;
  }
  ctx.textAlign = "left";

  const layout = LAYOUTS[s.preset];
  for (const slot of SLOT_ORDER) {
    const r = layout[slot];
    const x = r.x * BOARD_W, y = r.y * BOARD_H, w = r.w * BOARD_W, h = r.h * BOARD_H;
    ctx.fillStyle = PANEL; roundRect(ctx, x, y, w, h, 22); ctx.fill();
    ctx.strokeStyle = EDGE; ctx.lineWidth = 4; roundRect(ctx, x, y, w, h, 22); ctx.stroke();
    const p = s.placements[slot];
    if (p && p.img.complete && p.img.naturalWidth > 0) {
      const boxW = w - 48, boxH = h - 118;
      const base = Math.min(boxW / p.img.naturalWidth, boxH / p.img.naturalHeight);
      const sc = base * (p.scale / 100);
      const dw = p.img.naturalWidth * sc, dh = p.img.naturalHeight * sc;
      const dx = x + 24 + (boxW - dw) / 2 + (p.x / 100) * boxW;
      const dy = y + 92 + (boxH - dh) / 2 + (p.y / 100) * boxH;
      ctx.save(); roundRect(ctx, x + 4, y + 84, w - 8, h - 88, 16); ctx.clip();
      ctx.drawImage(p.img, dx, dy, dw, dh); ctx.restore();
    }
    ctx.fillStyle = MUTED;
    ctx.font = "700 34px 'IBM Plex Sans', Arial, sans-serif";
    ctx.fillText(s.labels[slot].toUpperCase(), x + 24, y + 54);
  }

  const n = layout.notes;
  const nx = n.x * BOARD_W, ny = n.y * BOARD_H, nw = n.w * BOARD_W, nh = n.h * BOARD_H;
  ctx.fillStyle = "#E7F0E9"; roundRect(ctx, nx, ny, nw, nh, 22); ctx.fill();
  ctx.fillStyle = INK; ctx.font = "700 38px 'IBM Plex Sans', Arial, sans-serif";
  ctx.fillText(s.notesTitle.toUpperCase(), nx + 28, ny + 58);
  let fs = 44;
  let lines = wrapText(ctx, s.notes, nw - 56);
  while ((lines.length * (fs * 1.32) > nh - 96 || lines.some((l) => ctx.measureText(l).width > nw - 56)) && fs > 24) {
    fs -= 4;
    ctx.font = `400 ${fs}px 'IBM Plex Sans', Arial, sans-serif`;
    lines = wrapText(ctx, s.notes, nw - 56);
  }
  ctx.font = `400 ${fs}px 'IBM Plex Sans', Arial, sans-serif`;
  ctx.fillStyle = "#243B33";
  const lh = fs * 1.32;
  const maxLines = Math.max(1, Math.floor((nh - 86) / lh));
  lines.slice(0, maxLines).forEach((l, i) => ctx.fillText(l, nx + 28, ny + 112 + i * lh));
  ctx.restore();
}

function drawSampleView(w: number, h: number, view: SlotId): string {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#FBF7EC"; ctx.fillRect(0, 0, w, h);
  const u = w / 100, skin = "#F2C6A0", coat = "#E8763A", hair = "#79D8B2", boots = "#165B4E", ink = "#172622";
  const closeup = view === "expr1" || view === "expr2" || view === "expr3";
  if (closeup) {
    const cx = w / 2, cy = h * 0.52, r = w * 0.3;
    ctx.fillStyle = hair; ctx.beginPath(); ctx.ellipse(cx, cy - r * 0.25, r * 1.22, r * 1.18, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = skin; ctx.beginPath(); ctx.ellipse(cx, cy, r * 0.92, r, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = hair; ctx.beginPath(); ctx.ellipse(cx, cy - r * 0.62, r * 0.98, r * 0.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = ink; ctx.lineWidth = u * 2.6; ctx.lineCap = "round";
    const eyeY = cy + r * 0.02, dx = r * 0.42;
    ctx.beginPath();
    if (view === "expr1") { ctx.arc(cx - dx, eyeY, r * 0.16, Math.PI * 1.15, Math.PI * 1.85); ctx.moveTo(cx + dx + r * 0.16, eyeY); ctx.arc(cx + dx, eyeY, r * 0.16, Math.PI * 1.15, Math.PI * 1.85); }
    else if (view === "expr3") { ctx.moveTo(cx - dx - r * 0.18, eyeY - r * 0.12); ctx.lineTo(cx - dx + r * 0.16, eyeY + r * 0.06); ctx.moveTo(cx + dx + r * 0.18, eyeY - r * 0.12); ctx.lineTo(cx + dx - r * 0.16, eyeY + r * 0.06); }
    else { ctx.fillStyle = ink; ctx.arc(cx - dx, eyeY, r * 0.14, 0, Math.PI * 2); ctx.arc(cx + dx, eyeY, r * 0.14, 0, Math.PI * 2); ctx.fill(); ctx.beginPath(); }
    ctx.stroke();
    ctx.beginPath(); const my = cy + r * 0.5;
    if (view === "expr1") ctx.arc(cx, my - r * 0.14, r * 0.2, 0.25, Math.PI - 0.25);
    else if (view === "expr2") ctx.arc(cx, my + r * 0.06, r * 0.12, 0, Math.PI * 2);
    else { ctx.moveTo(cx - r * 0.16, my); ctx.lineTo(cx + r * 0.16, my); }
    ctx.stroke();
    ctx.fillStyle = coat; ctx.beginPath(); ctx.moveTo(cx - w * 0.34, h); ctx.quadraticCurveTo(cx, h - u * 26, cx + w * 0.34, h); ctx.fill();
  } else {
    const cx = w / 2, gy = h * 0.94, hr = u * 9, hy = h * 0.18, hip = h * 0.56;
    ctx.fillStyle = "#3D5548";
    if (view === "side") ctx.fillRect(cx - u * 5, hip, u * 7, gy - hip - u * 7);
    else { ctx.fillRect(cx - u * 8, hip, u * 6, gy - hip - u * 7); ctx.fillRect(cx + u * 2, hip, u * 6, gy - hip - u * 7); }
    ctx.fillStyle = boots;
    if (view === "side") ctx.fillRect(cx - u * 6, gy - u * 9, u * 12, u * 9);
    else { ctx.fillRect(cx - u * 9, gy - u * 9, u * 8, u * 9); ctx.fillRect(cx + u, gy - u * 9, u * 8, u * 9); }
    ctx.fillStyle = coat; ctx.beginPath(); ctx.moveTo(cx - u * 13, hip + u * 4); ctx.lineTo(cx - u * 10, h * 0.34); ctx.quadraticCurveTo(cx, h * 0.3, cx + u * 10, h * 0.34); ctx.lineTo(cx + u * 13, hip + u * 4); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = coat; ctx.lineWidth = u * 6; ctx.lineCap = "round"; ctx.beginPath();
    if (view === "side") { ctx.moveTo(cx + u * 2, h * 0.38); ctx.lineTo(cx + u * 7, h * 0.5); }
    else { ctx.moveTo(cx - u * 11, h * 0.37); ctx.lineTo(cx - u * 14, h * 0.52); ctx.moveTo(cx + u * 11, h * 0.37); ctx.lineTo(cx + u * 14, h * 0.52); }
    ctx.stroke();
    ctx.fillStyle = "#8A5A2B";
    if (view !== "back") ctx.fillRect(view === "side" ? cx - u * 9 : cx + u * 5, h * 0.5, u * 9, u * 7);
    ctx.strokeStyle = "#8A5A2B"; ctx.lineWidth = u * 2; ctx.beginPath();
    if (view === "back") { ctx.moveTo(cx - u * 9, h * 0.34); ctx.lineTo(cx + u * 9, h * 0.55); ctx.moveTo(cx + u * 9, h * 0.34); ctx.lineTo(cx - u * 9, h * 0.55); }
    else { ctx.moveTo(cx - u * 9, h * 0.35); ctx.lineTo(view === "side" ? cx - u * 6 : cx + u * 9, h * 0.52); }
    ctx.stroke();
    ctx.fillStyle = skin; ctx.beginPath(); ctx.ellipse(cx, hy, hr * 0.92, hr, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = hair; ctx.beginPath();
    if (view === "back") ctx.ellipse(cx, hy, hr * 1.15, hr * 1.22, 0, 0, Math.PI * 2);
    else if (view === "side") { ctx.ellipse(cx - u, hy - hr * 0.2, hr * 1.2, hr * 1.1, 0, 0, Math.PI * 2); ctx.fill(); ctx.beginPath(); ctx.ellipse(cx - u * 3, hy + hr * 0.4, hr * 0.6, hr * 0.8, 0, 0, Math.PI * 2); }
    else ctx.ellipse(cx, hy - hr * 0.25, hr * 1.2, hr * 1.05, 0, 0, Math.PI * 2);
    ctx.fill();
    if (view === "front") {
      ctx.fillStyle = hair; ctx.beginPath(); ctx.ellipse(cx, hy - hr * 0.6, hr, hr * 0.5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = ink; ctx.beginPath(); ctx.arc(cx - hr * 0.35, hy + hr * 0.05, u * 1.2, 0, Math.PI * 2); ctx.arc(cx + hr * 0.35, hy + hr * 0.05, u * 1.2, 0, Math.PI * 2); ctx.fill();
    }
  }
  return c.toDataURL("image/png");
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => (img.naturalWidth > 0 && img.naturalHeight > 0 ? resolve(img) : reject(new Error("empty_image")));
    img.onerror = () => reject(new Error("decode_failed"));
    img.src = src;
  });
}

function toDataUrl(img: HTMLImageElement): string {
  const c = document.createElement("canvas");
  c.width = img.naturalWidth; c.height = img.naturalHeight;
  c.getContext("2d")!.drawImage(img, 0, 0);
  return c.toDataURL("image/png");
}

const OPEN_ERROR = "Project file could not be opened — choose a JSON project saved by this editor.";

export default function CharacterSheetTool({ t, initialPreset = "oc-profile" }: { t: UiStrings; initialPreset?: PresetId }) {
  const [preset, setPreset] = useState<PresetId>(initialPreset);
  const [placements, setPlacements] = useState<Partial<Record<SlotId, Placement>>>({});
  const [name, setName] = useState("");
  const [traits, setTraits] = useState("");
  const [notes, setNotes] = useState("");
  const [paletteText, setPaletteText] = useState(DEFAULT_PALETTE.join(", "));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [statusOverride, setStatusOverride] = useState<string | null>(null);
  const [sampleActive, setSampleActive] = useState(false);
  const [blankTouched, setBlankTouched] = useState(false);
  const [selected, setSelected] = useState<SlotId>("front");
  const [exportScale, setExportScale] = useState(100);
  const [exportBlob, setExportBlob] = useState<{ url: string; name: string } | null>(null);
  const [exportDone, setExportDone] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const exportUrlRef = useRef<string | null>(null);
  const openInputRef = useRef<HTMLInputElement>(null);
  // One "used the tool" report per page mount, on the first real interaction.
  const toolUsedRef = useRef(false);
  const markToolUsed = useCallback(() => {
    if (toolUsedRef.current) return;
    toolUsedRef.current = true;
    track("tool_used", { kit: false });
  }, []);

  const labels = useMemo(() => Object.fromEntries(SLOT_ORDER.map((s) => [s, slotLabel(t, s)])) as Record<SlotId, string>, [t]);
  const tokens = useMemo(() => paletteText.split(/[,;\s]+/).map((p) => p.trim()).filter(Boolean).slice(0, 8), [paletteText]);
  const validPalette = useMemo(() => tokens.filter((h) => HEX_RE.test(h)).map((h) => h.toUpperCase()).slice(0, 6), [tokens]);
  const chipList = tokens.length ? tokens.slice(0, 6) : ["#79D8B2"];
  const placedCount = SLOT_ORDER.filter((s) => placements[s]).length;
  const ready = name.trim().length > 0 || placedCount > 0;

  const status = statusOverride ?? (placedCount > 0 || name.trim()
    ? formatMessage(t.statusReady, { views: String(placedCount) })
    : t.statusEmpty);
  const surfaceState = error ? "error" : busy ? "working" : (ready || blankTouched || sampleActive) ? "success" : "idle";

  const draw = useCallback(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    drawBoard(ctx, { preset, placements, name, traits, notes, palette: validPalette, labels, fallbackName: t.nameLabel, notesTitle: t.notesLabel });
  }, [preset, placements, name, traits, notes, validPalette, labels, t.nameLabel, t.notesLabel]);
  useEffect(() => { draw(); }, [draw]);
  // Only the operation for the current sheet may publish an image, download or status.
  const revision = useRef(0);
  const readingFiles = useRef(false);
  const invalidate = useCallback((keepFiles = false) => {
    if (exportUrlRef.current) {
      URL.revokeObjectURL(exportUrlRef.current);
      exportUrlRef.current = null;
    }
    setExportBlob(null);
    setStatusOverride(null);
    setError(null);
    // Editing text while an upload decodes should keep the incoming pictures.
    if (keepFiles && readingFiles.current) return revision.current;
    readingFiles.current = false;
    setBusy(false);
    return ++revision.current;
  }, []);
  useEffect(() => () => {
    revision.current++;
    if (exportUrlRef.current) URL.revokeObjectURL(exportUrlRef.current);
  }, []);

  const ingestFiles = useCallback(async (files: FileList | File[], onlySlot?: SlotId) => {
    const list = Array.from(files);
    if (!list.length) return;
    const id = invalidate();
    const badType = list.find((f) => !/^image\/(png|jpeg|webp)$/.test(f.type));
    if (badType) {
      const msg = `${badType.name}: Use a PNG, JPEG or WebP image file.`;
      setError(msg); setStatusOverride(msg); return;
    }
    readingFiles.current = true;
    setBusy(true);
    try {
      const loaded: { file: File; img: HTMLImageElement }[] = [];
      for (const file of list) {
        const url = URL.createObjectURL(file);
        try { loaded.push({ file, img: await loadImage(url) }); }
        finally { URL.revokeObjectURL(url); }
        if (id !== revision.current) return;
      }
      setPlacements((cur) => {
        const next = { ...cur };
        let idx = onlySlot ? SLOT_ORDER.indexOf(onlySlot) : 0;
        for (const item of loaded) {
          if (onlySlot) {
            next[onlySlot] = { img: item.img, file: item.file.name, scale: next[onlySlot]?.scale ?? 100, x: next[onlySlot]?.x ?? 0, y: next[onlySlot]?.y ?? 0 };
            break;
          }
          while (idx < SLOT_ORDER.length && next[SLOT_ORDER[idx]]) idx += 1;
          if (idx >= SLOT_ORDER.length) break;
          next[SLOT_ORDER[idx]] = { img: item.img, file: item.file.name, scale: 100, x: 0, y: 0 };
          idx += 1;
        }
        return next;
      });
      setSelected(onlySlot ?? "front");
      setSampleActive(false);
      setBlankTouched(false);
      setError(null);
      markToolUsed();
    } catch {
      if (id !== revision.current) return;
      const msg = `${list[0].name}: Use a PNG, JPEG or WebP image file.`;
      setError(msg); setStatusOverride(msg);
    } finally {
      if (id === revision.current) { readingFiles.current = false; setBusy(false); }
    }
  }, [invalidate, markToolUsed]);

  const trySample = useCallback(async () => {
    const id = invalidate();
    setBusy(true);
    try {
      const imgs = await Promise.all(SLOT_ORDER.map((s) => loadImage(drawSampleView(600, 760, s))));
      if (id !== revision.current) return;
      const next: Partial<Record<SlotId, Placement>> = {};
      SLOT_ORDER.forEach((s, i) => { next[s] = { img: imgs[i], file: "pip-" + s + ".png", scale: 100, x: 0, y: 0 }; });
      setPlacements(next);
      setName("Pip");
      setTraits("Courier · 22 · quick on her feet");
      setNotes("Waxed canvas raincoat. Green satchel on right hip. Freckles.");
      setPaletteText("#F4A259, #79D8B2, #F2D0A4, #C9301C, #165B4E");
      markToolUsed();
      setSampleActive(true); setBlankTouched(false); setSelected("front");
    } catch {
      if (id === revision.current) setError(t.errorRead);
    } finally {
      if (id === revision.current) setBusy(false);
    }
  }, [invalidate, t.errorRead, markToolUsed]);

  const startBlank = useCallback(() => {
    invalidate();
    setPlacements({}); setName(""); setTraits(""); setNotes("");
    setPaletteText(DEFAULT_PALETTE.join(", "));
    setSampleActive(false); setBlankTouched(true); setError(null); setStatusOverride(null);
    nameRef.current?.focus();
  }, [invalidate]);

  const removeSlot = useCallback((slot: SlotId) => {
    invalidate();
    setSampleActive(false);
    setPlacements((cur) => { const next = { ...cur }; delete next[slot]; return next; });
  }, [invalidate]);

  const updateSlot = (patch: Partial<Placement>) => {
    invalidate(true);
    setPlacements((cur) => cur[selected] ? { ...cur, [selected]: { ...cur[selected]!, ...patch } } : cur);
  };

  const exportPng = useCallback(async () => {
    if (busy) return;
    if (!ready) { nameRef.current?.focus(); setStatusOverride(t.notReadyHint); return; }
    const id = invalidate();
    setBusy(true);
    try {
      draw();
      const canvas = canvasRef.current!;
      const w = Math.round(BOARD_W * exportScale / 100), h = Math.round(BOARD_H * exportScale / 100);
      let outCanvas = canvas;
      if (w !== BOARD_W || h !== BOARD_H) {
        outCanvas = document.createElement("canvas"); outCanvas.width = w; outCanvas.height = h;
        outCanvas.getContext("2d")!.drawImage(canvas, 0, 0, w, h);
      }
      const blob = await new Promise<Blob | null>((resolve) => outCanvas.toBlob(resolve, "image/png"));
      if (id !== revision.current) return;
      if (!blob) throw new Error("encode");
      const slug = (name.trim() || "character").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "character";
      const fileName = `${slug}-ref-sheet.png`;
      if (exportUrlRef.current) URL.revokeObjectURL(exportUrlRef.current);
      const url = URL.createObjectURL(blob);
      exportUrlRef.current = url;
      setExportBlob({ url, name: fileName });
      const a = document.createElement("a");
      a.href = url; a.download = fileName;
      document.body.appendChild(a); a.click(); a.remove();
      setStatusOverride(`Exported ${fileName} — ${w}×${h} PNG (3000×2000 artboard)`);
      markToolUsed();
      setExportDone(true);
      setBlankTouched(true);
    } catch {
      if (id !== revision.current) return;
      const msg = t.errorRead; setError(msg); setStatusOverride(msg);
    } finally { if (id === revision.current) setBusy(false); }
  }, [busy, ready, draw, exportScale, name, t, invalidate, markToolUsed]);

  const saveProject = useCallback(() => {
    try {
      const slots: Record<string, unknown> = {};
      for (const s of SLOT_ORDER) {
        const p = placements[s];
        slots[s] = p ? { file: p.file, scale: p.scale, x: p.x, y: p.y, dataUrl: toDataUrl(p.img) } : null;
      }
      const json = JSON.stringify({ app: "character-sheet-generator", version: 1, preset, name, traits, notes, paletteText, slots });
      const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
      const a = document.createElement("a");
      const slug = (name.trim() || "character").toLowerCase().replace(/[^a-z0-9]+/g, "-") || "character";
      a.href = url; a.download = `${slug}-project.json`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      markToolUsed();
    } catch { setStatusOverride("Project could not be saved in this browser."); }
  }, [preset, name, traits, notes, paletteText, placements, markToolUsed]);

  const openProject = useCallback(async (file: File) => {
    const id = invalidate();
    setBusy(true);
    try {
      const raw = JSON.parse(await file.text()) as Record<string, unknown>;
      if (id !== revision.current) return;
      if (!raw || typeof raw !== "object" || raw.version !== 1 || !PRESETS.includes(raw.preset as PresetId)) throw new Error("shape");
      if (typeof raw.name !== "string" || typeof raw.traits !== "string" || typeof raw.notes !== "string" || typeof raw.paletteText !== "string") throw new Error("fields");
      if (!raw.slots || typeof raw.slots !== "object") throw new Error("slots");
      const rawSlots = raw.slots as Record<string, unknown>;
      const next: Partial<Record<SlotId, Placement>> = {};
      for (const s of SLOT_ORDER) {
        const entry = rawSlots[s] as { file?: unknown; scale?: unknown; x?: unknown; y?: unknown; dataUrl?: unknown } | null | undefined;
        if (!entry) continue;
        if (typeof entry !== "object" || typeof entry.dataUrl !== "string" || !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(entry.dataUrl)) throw new Error("img");
        const img = await loadImage(entry.dataUrl);
        if (id !== revision.current) return;
        next[s] = {
          img, file: String(entry.file || `${s}.png`).slice(0, 120),
          scale: Math.min(200, Math.max(50, Number(entry.scale) || 100)),
          x: Math.min(50, Math.max(-50, Number(entry.x) || 0)),
          y: Math.min(50, Math.max(-50, Number(entry.y) || 0)),
        };
      }
      setPreset(raw.preset as PresetId);
      setName(raw.name.slice(0, 200)); setTraits(raw.traits.slice(0, 400)); setNotes(raw.notes.slice(0, 4000));
      setPaletteText(raw.paletteText.slice(0, 200));
      setPlacements(next); setSampleActive(false); setBlankTouched(false);
      setError(null); setStatusOverride(null);
      markToolUsed();
    } catch {
      if (id === revision.current) { setError(OPEN_ERROR); setStatusOverride(OPEN_ERROR); }
    } finally {
      if (id === revision.current) setBusy(false);
    }
  }, [invalidate, markToolUsed]);

  const sel = placements[selected];
  const selLabel = labels[selected];
  const viewsText = SLOT_ORDER.filter((s) => placements[s]).map((s) => labels[s]).join(", ") || "0 of 6 views placed";
  const chipHexError = (hex: string) => !HEX_RE.test(hex) ? "Use a 6-digit HEX code (e.g. #79D8B2)" : null;

  return (
    <div className="capability csh-capability" data-capability="character-sheet-editor" data-operation="tool-spec" data-state={surfaceState} data-error={error ? "unsupported_image" : undefined} data-task-reason={error ? "unsupported_format" : undefined}>
      <section id="tool" className="ss-tool csh-toolframe" aria-label={t.toolLabel}>
        <div className="csh-topbar">
          <div className="csh-topbar-preset">
            <label htmlFor="preset">{t.presetLabel}</label>
            <select id="preset" data-tool-input="preset" value={preset} onChange={(e) => { invalidate(true); setPreset(e.target.value as PresetId); }}>
              <option value="oc-profile">{t.presetProfile}</option>
              <option value="turnaround">{t.presetTurnaround}</option>
              <option value="expression-sheet">{t.presetExpression}</option>
            </select>
          </div>
          <div className="csh-topbar-actions">
            <button type="button" className="ss-secondary" onClick={trySample}>{t.trySample}</button>
            <button type="button" className="ss-secondary" onClick={startBlank}>{t.startBlank}</button>
          </div>
        </div>

        <div className="csh-workspace">
          <div className="csh-rail">
            <Dropzone className="csh-drop" choose={t.chooseImages} file={
              <input id="slot-images" data-tool-input="images" type="file" multiple accept="image/png,image/jpeg,image/webp"
                onClick={(e) => { e.currentTarget.value = ""; }}
                onChange={(e) => { if (e.target.files?.length) void ingestFiles(e.target.files); }} />
            }>
              <span className="csh-drop-hint">{t.dropHint}</span>
            </Dropzone>

            <div className="csh-slots" role="list" aria-label={t.viewsLabel}>
              {SLOT_ORDER.map((slot) => {
                const p = placements[slot];
                const isSel = selected === slot;
                return (
                  <div key={slot} role="listitem" className={`csh-chip${isSel ? " is-selected" : ""}`} data-slot={slot} data-filled={p ? "true" : "false"} onClick={() => setSelected(slot)}>
                    <button type="button" className="csh-chip-select" aria-pressed={isSel} onClick={() => setSelected(slot)}>
                      <span className="csh-chip-name">{labels[slot]}</span>
                      <span className="csh-chip-file">{p ? p.file : t.slotEmpty}</span>
                    </button>
                    {p ? <button type="button" className="csh-chip-clear" aria-label={`${t.clearSlot} ${labels[slot]}`} onClick={(e) => { e.stopPropagation(); removeSlot(slot); }}>×</button> : null}
                  </div>
                );
              })}
            </div>

            <div className="csh-fields">
              <div className="ss-field">
                <label htmlFor="name">{t.nameLabel}</label>
                <input id="name" data-tool-input="name" type="text" ref={nameRef} value={name} placeholder={t.namePlaceholder} onChange={(e) => { invalidate(true); markToolUsed(); setName(e.target.value); }} />
              </div>
              <div className="ss-field">
                <label htmlFor="traits">{t.traitsLabel}</label>
                <input id="traits" data-tool-input="traits" type="text" value={traits} placeholder={t.traitsPlaceholder} onChange={(e) => { invalidate(true); markToolUsed(); setTraits(e.target.value); }} />
              </div>
              <div className="ss-field">
                <label htmlFor="notes">{t.notesLabel}</label>
                <textarea id="notes" data-tool-input="notes" rows={2} value={notes} placeholder={t.notesPlaceholder} onChange={(e) => { invalidate(true); markToolUsed(); setNotes(e.target.value); }} />
              </div>
              <div className="ss-field">
                <label htmlFor="swatches">{t.paletteLabel}</label>
                <input id="swatches" data-tool-input="swatches" type="text" value={paletteText} aria-label={t.paletteAria} onChange={(e) => { invalidate(true); markToolUsed(); setPaletteText(e.target.value); }} />
              </div>
            </div>

            <details className="csh-more">
              <summary>More options</summary>
              <div className="csh-more-body">
                <div className="csh-swatches" role="group" aria-label={t.paletteLabel}>
                  {chipList.map((hex, i) => {
                    const invalid = chipHexError(hex);
                    return (
                      <div key={i} className={`csh-swatch${invalid ? " is-invalid" : ""}`}>
                        <input type="color" value={HEX_RE.test(hex) ? hex : "#cccccc"} aria-label={`${t.swatchAria} ${i + 1}`} onChange={(e) => {
                          const v = e.target.value.toUpperCase();
                          invalidate(true); markToolUsed(); const next = [...chipList]; next[i] = v; setPaletteText(next.join(", "));
                        }} />
                        <input type="text" value={hex} aria-label={`${t.swatchAria} ${i + 1} hex`} onChange={(e) => {
                          invalidate(true); markToolUsed(); const next = [...chipList]; next[i] = e.target.value.trim(); setPaletteText(next.join(", "));
                        }} />
                        {invalid ? <small className="csh-hex-err">{invalid}</small> : null}
                      </div>
                    );
                  })}
                </div>
                <div className="csh-project-row">
                  <button type="button" className="ss-secondary" onClick={saveProject}>{t.saveProject}</button>
                  <button type="button" className="ss-secondary" onClick={() => openInputRef.current?.click()}>Open project</button>
                  <input ref={openInputRef} id="project-file" className="csh-visually-file" type="file" accept="application/json,.json" aria-label="Open project JSON" onClick={(e) => { e.currentTarget.value = ""; }}
                    onChange={(e) => { const f = e.target.files?.[0]; if (f) void openProject(f); }} />
                </div>
                <div className="ss-field">
                  <label htmlFor="export-scale">Export scale</label>
                  <select id="export-scale" value={exportScale} onChange={(e) => { invalidate(true); setExportScale(Number(e.target.value)); }}>
                    {[50, 75, 100, 150, 200].map((v) => <option key={v} value={v}>{v}%{v === 100 ? " (3000×2000)" : ""}</option>)}
                  </select>
                </div>
                {sel ? (
                  <div className="csh-fit-controls">
                    <p className="csh-fit-title">{selLabel}</p>
                    <label htmlFor="slot-scale">Scale <output>{sel.scale}%</output></label>
                    <input id="slot-scale" type="range" min={50} max={200} step={5} value={sel.scale} onChange={(e) => updateSlot({ scale: Number(e.target.value) })} />
                    <label htmlFor="slot-x">X offset <output>{sel.x}%</output></label>
                    <input id="slot-x" type="range" min={-50} max={50} step={1} value={sel.x} onChange={(e) => updateSlot({ x: Number(e.target.value) })} />
                    <label htmlFor="slot-y">Y offset <output>{sel.y}%</output></label>
                    <input id="slot-y" type="range" min={-50} max={50} step={1} value={sel.y} onChange={(e) => updateSlot({ y: Number(e.target.value) })} />
                  </div>
                ) : <p className="csh-muted-note">Select a filled view to adjust its scale and position.</p>}
              </div>
            </details>
          </div>

          <div className="csh-stage">
            <div className="csh-stage-bar">
              <span className="csh-stage-meta">{t.sizeLabel} 3000×2000</span>
              {sampleActive ? <span className="csh-sample-tag" data-shipsite-sample>{t.sampleMark}</span> : null}
            </div>
            <div className="csh-canvas-wrap">
              <canvas ref={canvasRef} width={BOARD_W} height={BOARD_H} data-artboard className="csh-canvas" role="img" aria-label={ready ? `${name || t.nameLabel} character sheet preview` : "3000×2000 character sheet artboard"} />
            </div>

            <div className="capability-actions csh-export-row">
              <button type="button" className="ss-primary primary" aria-disabled={!ready || busy} aria-busy={busy} onClick={() => void exportPng()}>{t.exportPng}</button>
              {!ready ? <span className="csh-export-hint">{t.notReadyHint}</span> : null}
              {exportBlob ? (
                <div className="csh-export-done">
                  <img src={exportBlob.url} alt={`Exported sheet preview (${exportBlob.name})`} data-export-preview />
                  <a href={exportBlob.url} download={exportBlob.name} data-export-download>Download again</a>
                </div>
              ) : null}
              {exportDone ? (
                <p className="csh-export-feedback">Glad the sheet exported cleanly — if something to improve comes to mind, <a href="/contact">tell us on the contact page</a>.</p>
              ) : null}
            </div>

            <div className="csh-status-block">
              <p id="tool-status" role="status" aria-live="polite" data-state={surfaceState}>{error || status}</p>
              <div className="csh-readout" data-tool-output>
                <span>{error || status}</span>
                <span>Artboard 3000×2000 · Views: {viewsText}</span>
                <span>Name: {name || "—"}</span>
                {traits ? <span>Traits: {traits}</span> : null}
                {notes ? <span>Notes: {notes}</span> : null}
                <span>Palette: {validPalette.join(", ")}</span>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
