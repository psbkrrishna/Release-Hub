import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { CaretDown, CaretUp, DownloadSimple, Minus, Plus, PlayCircle, SpinnerGap, X } from '@phosphor-icons/react';
import Tooltip from '@/components/primitives/Tooltip';

/* ---------------------------------------------------------------------------
   Where documents open, as in the Release Hub V2 design.

   - A PDF (a guide, a release's notes) opens in a right-hand pane, 70% of the
     screen wide, with the browser-style PDF toolbar: page up and down, page
     x / N, zoom, and a download that is turned off because the documents are
     confidential. Pages are drawn with pdf.js.
   - A newsletter opens in the same pane as a web page.
   - A video opens in a full-screen player over a dark scrim.

   One store, so any page opens any of them with the same call.
   --------------------------------------------------------------------------- */

export type Viewable =
  | { kind: 'pdf'; title: string; sub: string; file: string; /** Blob URL of an uploaded file; the sample is shown otherwise. */ src?: string }
  | { kind: 'html'; title: string; sub: string; html: string }
  | { kind: 'video'; title: string; sub: string; url?: string };

interface ViewerValue { openViewer: (v: Viewable) => void }
const Ctx = createContext<ViewerValue | undefined>(undefined);
export const useViewer = () => {
  const v = useContext(Ctx);
  if (!v) throw new Error('useViewer must be used within a ViewerProvider');
  return v;
};

/** "July 2026" -> "july-2026-release-notes.pdf" */
export const pdfName = (title: string) => `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}.pdf`;

const SAMPLE_PDF = '/sample-release-notes.pdf';
const DEMO_VIDEO = 'https://www.youtube-nocookie.com/embed/NBeXbCG5IbQ?autoplay=1&rel=0&playsinline=1';

/* eslint-disable @typescript-eslint/no-explicit-any */
let libPromise: Promise<any> | null = null;
const loadPdfJs = (): Promise<any> => {
  const w = window as any;
  if (w.pdfjsLib) return Promise.resolve(w.pdfjsLib);
  if (libPromise) return libPromise;
  libPromise = new Promise((res, rej) => {
    const sc = document.createElement('script');
    sc.src = '/pdfjs/pdf.min.js';
    sc.onload = () => { w.pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.min.js'; res(w.pdfjsLib); };
    sc.onerror = (e) => { libPromise = null; rej(e); };
    document.head.appendChild(sc);
  });
  return libPromise;
};

const tool = { width: 32, height: 32, borderRadius: 999, border: 'none', background: 'transparent', color: '#F1F1F1', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' } as const;
const chip = { height: 24, borderRadius: 4, background: '#191B1C', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' } as const;

const ToolBtn = ({ label, onClick, disabled, children }: { label: string; onClick?: () => void; disabled?: boolean; children: ReactNode }) => (
  <Tooltip label={label} inert={disabled}>
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      onMouseEnter={(e) => { if (!disabled) e.currentTarget.style.background = 'rgba(255,255,255,0.12)'; }}
      onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
      style={{ ...tool, opacity: disabled ? 0.42 : 1, cursor: disabled ? 'not-allowed' : 'pointer' }}
    >
      {children}
    </button>
  </Tooltip>
);

const PdfBody = ({ file, src }: { file: string; src?: string }) => {
  const scroller = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const [cur, setCur] = useState(1);
  const [pages, setPages] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const doc = useRef<any>(null);
  const token = useRef(0);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const my = ++token.current;
    (async () => {
      try {
        const lib = await loadPdfJs();
        if (!doc.current) doc.current = await lib.getDocument(src || SAMPLE_PDF).promise;
        if (my !== token.current) return;
        const d = doc.current;
        const dpr = window.devicePixelRatio || 1;
        const fit = (el.clientWidth - 32) / 595;
        el.querySelectorAll('canvas').forEach((c) => c.remove());
        for (let i = 1; i <= d.numPages; i++) {
          const page = await d.getPage(i);
          if (my !== token.current) return;
          const vp = page.getViewport({ scale: fit * zoom * dpr });
          const c = document.createElement('canvas');
          c.width = vp.width; c.height = vp.height;
          c.style.cssText = `width:${vp.width / dpr}px;height:${vp.height / dpr}px;flex:none;background:#fff;box-shadow:0 1px 4px rgba(0,0,0,0.5);`;
          el.appendChild(c);
          await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
        }
        if (my === token.current) setPages(d.numPages);
      } catch { if (my === token.current) setFailed(true); }
    })();
    return () => { token.current += 1; };
  }, [zoom, src]);

  const go = (n: number) => {
    const el = scroller.current; if (!el) return;
    const cs = el.querySelectorAll('canvas');
    const c = cs[Math.max(0, Math.min(cs.length - 1, n - 1))];
    if (!c) return;
    el.scrollTo({ top: el.scrollTop + c.getBoundingClientRect().top - el.getBoundingClientRect().top - 16, behavior: 'smooth' });
    setCur(Math.max(1, Math.min(cs.length, n)));
  };
  const onScroll = () => {
    const el = scroller.current; if (!el) return;
    const mid = el.getBoundingClientRect().top + el.clientHeight / 3;
    let best = 1;
    el.querySelectorAll('canvas').forEach((c, i) => { if (c.getBoundingClientRect().top <= mid) best = i + 1; });
    setCur(best);
  };
  const n = pages ?? 1;

  return (
    <>
      <div style={{ height: 44, flex: 'none', display: 'flex', alignItems: 'center', gap: 8, padding: '0 12px', background: '#323639', color: '#F1F1F1', fontSize: 13, boxShadow: '0 1px 3px rgba(0,0,0,0.4)', zIndex: 1 }}>
        <span style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{file}</span>
        <ToolBtn label="Previous page" disabled={cur <= 1} onClick={() => go(cur - 1)}><CaretUp size={16} /></ToolBtn>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span style={{ ...chip, minWidth: 28, padding: '0 6px', boxSizing: 'border-box' }}>{cur}</span>/ {pages ?? '-'}
        </span>
        <ToolBtn label="Next page" disabled={cur >= n} onClick={() => go(cur + 1)}><CaretDown size={16} /></ToolBtn>
        <span style={{ width: 1, height: 20, background: 'rgba(255,255,255,0.2)', margin: '0 6px' }} />
        <ToolBtn label="Zoom out" disabled={zoom <= 0.5} onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)))}><Minus size={16} /></ToolBtn>
        <span style={{ ...chip, minWidth: 44 }}>{Math.round(zoom * 100)}%</span>
        <ToolBtn label="Zoom in" disabled={zoom >= 3} onClick={() => setZoom((z) => Math.min(3, +(z + 0.25).toFixed(2)))}><Plus size={16} /></ToolBtn>
        <span style={{ width: 1, height: 20, background: 'rgba(255,255,255,0.2)', margin: '0 6px' }} />
        <ToolBtn label="Download is turned off. These documents are confidential and can only be viewed here" disabled><DownloadSimple size={18} /></ToolBtn>
      </div>
      <div ref={scroller} onScroll={onScroll} style={{ flex: 1, overflow: 'auto', background: '#525659', padding: 16, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
        {pages === null && !failed && (
          <div style={{ marginTop: 40, color: '#DADADC', fontSize: 13, display: 'flex', alignItems: 'center', gap: 8 }}>
            <SpinnerGap size={16} style={{ animation: 'zspin 1s linear infinite' }} />Loading PDF…
          </div>
        )}
        {failed && <div style={{ marginTop: 40, color: '#DADADC', fontSize: 13 }}>This document couldn't be loaded.</div>}
      </div>
    </>
  );
};

const ViewerLayer = ({ v, onClose }: { v: Viewable; onClose: () => void }) => {
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('keydown', key); document.body.style.overflow = prev; };
  }, [onClose]);

  if (v.kind === 'video') {
    return (
      <div role="dialog" aria-modal="true" aria-label={v.title} onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 500, background: 'rgba(0,0,0,0.88)', display: 'flex', flexDirection: 'column', animation: 'scrimIn 160ms ease', fontFamily: "'Source Sans 3', -apple-system, sans-serif" }}>
        <div onClick={(e) => e.stopPropagation()} style={{ height: 56, flex: 'none', display: 'flex', alignItems: 'center', gap: 12, padding: '0 16px', color: '#fff' }}>
          <PlayCircle size={20} weight="fill" color="#fff" style={{ flex: 'none' }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 14, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{v.title}</div>
            <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.72)' }}>{v.sub}</div>
          </div>
          <Tooltip label="Close">
            <button type="button" aria-label="Close" onClick={onClose} onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(255,255,255,0.16)'; }} onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }} style={{ width: 40, height: 40, borderRadius: 999, border: 'none', background: 'transparent', color: '#fff', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}><X size={22} /></button>
          </Tooltip>
        </div>
        <div style={{ flex: 1, minHeight: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 64px 64px' }}>
          <iframe
            onClick={(e) => e.stopPropagation()}
            title={v.title}
            src={v.url || DEMO_VIDEO}
            referrerPolicy="strict-origin-when-cross-origin"
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            style={{ width: 'min(1280px, 100%, calc((100vh - 120px) * 16 / 9))', aspectRatio: '16 / 9', border: 'none', background: '#000', display: 'block', boxShadow: '0 8px 32px rgba(0,0,0,0.5)' }}
          />
        </div>
      </div>
    );
  }

  return (
    <>
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 400, animation: 'scrimIn 160ms ease' }} />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={v.title}
        style={{ position: 'fixed', top: 0, right: 0, bottom: 0, width: 'max(70vw, 720px)', maxWidth: '100vw', background: 'var(--card)', boxShadow: 'var(--elev3)', zIndex: 401, display: 'flex', flexDirection: 'column', animation: 'slideInRight 200ms ease', fontFamily: "'Source Sans 3', -apple-system, sans-serif" }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '12px 16px', borderBottom: '1px solid var(--bd2)' }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--tx)' }}>{v.title}</div>
            <div style={{ fontSize: 12, color: 'var(--tx3)' }}>{v.sub}</div>
          </div>
          <Tooltip label="Close">
            <button type="button" aria-label="Close" onClick={onClose} onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--su2)'; }} onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }} style={{ width: 28, height: 28, borderRadius: 8, border: 'none', background: 'transparent', color: 'var(--tx3)', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}><X size={16} /></button>
          </Tooltip>
        </div>
        {v.kind === 'pdf' && <PdfBody file={v.file} src={v.src} />}
        {v.kind === 'html' && <iframe title={v.title} srcDoc={v.html} style={{ flex: 1, width: '100%', border: 'none', background: '#fff', display: 'block' }} />}
      </aside>
    </>
  );
};

export const ViewerProvider = ({ children }: { children: ReactNode }) => {
  const [v, setV] = useState<Viewable | null>(null);
  const openViewer = useCallback((x: Viewable) => setV(x), []);
  const value = useMemo(() => ({ openViewer }), [openViewer]);
  return (
    <Ctx.Provider value={value}>
      {children}
      {v && <ViewerLayer key={`${v.kind}-${v.title}`} v={v} onClose={() => setV(null)} />}
    </Ctx.Provider>
  );
};

/** A newsletter as a self-contained web page for the pane. */
export const newsletterHtml = (n: { title: string; month: string; summary: string }, features: Array<{ title: string; productModule: string; summary?: string }>) => `<!doctype html><html><head><meta charset="utf-8"><style>
body{margin:0;background:#FAFAFA;font-family:'Source Sans 3',-apple-system,'Segoe UI',sans-serif;color:#222}
.wrap{max-width:640px;margin:0 auto;background:#fff;min-height:100vh}
.top{background:#0D59A3;color:#fff;padding:24px 32px}.top small{opacity:.8;font-size:12px;letter-spacing:.06em;text-transform:uppercase;font-weight:700}
.top h1{margin:6px 0 0;font-size:26px;line-height:32px}
.body{padding:24px 32px}.body p{font-size:15px;line-height:24px;color:#4E4E4E;margin:0 0 16px}
.item{border-top:1px solid #ECECEE;padding:14px 0}.item b{display:block;font-size:15px}.item span{font-size:12px;color:#5C5C63}.item p{margin:6px 0 0;font-size:14px;line-height:21px}
</style></head><body><div class="wrap"><div class="top"><small>Zwayam monthly · ${n.month}</small><h1>${n.title}</h1></div><div class="body"><p>${n.summary}</p>${features.map((f) => `<div class="item"><b>${f.title}</b><span>${f.productModule}</span>${f.summary ? `<p>${f.summary}</p>` : ''}</div>`).join('')}</div></div></body></html>`;
