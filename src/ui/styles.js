// The dock row only ever holds the *collapsed* chip. Everything the chip
// expands into is a floating layer (`position:fixed`, portalled to <body>),
// so opening the panel never adds height to the dock, the composer seat or
// the conversation column.
export var CSS = [
  // Each theme occupies one line so tests can audit the resolved palette.
  '.nt-wrap,.nt-layer,.nt-mask,.nt-toast,.nt-reminder,.nt-dot-restore{color-scheme:light;--nt-paper:#FCFBF8;--nt-paper-rgb:252,251,248;--nt-paper-2:#F4F1EA;--nt-paper-2-rgb:244,241,234;--nt-paper-3:#ECE7DD;--nt-card:#FFFFFF;--nt-card-rgb:255,255,255;--nt-hover:#F0ECE2;--nt-ink:#1F1D1A;--nt-ink-2:#38342E;--nt-ink-3:#59534A;--nt-ink-4:#635C52;--nt-ink-4-rgb:99,92,82;--nt-ink-7:#4B463E;--nt-ink-8:#635C52;--nt-track:#857D71;--nt-line:#787065;--nt-line-rgb:120,112,101;--nt-gold:#E3B34C;--nt-gold-rgb:227,179,76;--nt-gold-2:#ECC56F;--nt-brown:#6E5219;--nt-green:#3E7C59;--nt-green-rgb:62,124,89;--nt-green-2:#569973;--nt-green-ink:#2E6144;--nt-green-ink-2:#3A7352;--nt-red:#C94A4A;--nt-red-rgb:201,74,74;--nt-red-ink:#A13333;--nt-blue:#356D85;--nt-blue-rgb:53,109,133;--nt-blue-ink:#29596E;--nt-orange:#C4623E;--nt-orange-rgb:196,98,62;--nt-orange-ink:#914325;--nt-focus:#2563EB;--nt-gold-ink:#1F1D1A;--nt-timeline-bg:#DFEBEF;--nt-progress-bg:#ECE7DD;--nt-ink-5:#635C52;--nt-ink-6:#635C52;--nt-shadow-rgb:31,29,26;--nt-scrim:rgba(31,29,26,.3);--nt-panel-bg:rgba(252,251,248,.92);--nt-reminder-bg:rgba(252,251,248,.97);--nt-input-bg:#FFFFFF;--nt-shadow-panel:0 18px 42px -12px rgba(31,29,26,.18),0 4px 12px -2px rgba(31,29,26,.06);--nt-shadow-card:2px 2px 0 rgba(120,112,101,.16);--nt-dot-grid:radial-gradient(circle,rgba(120,112,101,.26) 1px,transparent 1px);--nt-tape-bg:rgba(227,179,76,.34);--nt-hl-bg:rgba(227,179,76,.30);--nt-timeline-edge:rgba(var(--nt-line-rgb),.04)}',
  ':is(.nt-wrap,.nt-layer,.nt-mask,.nt-toast,.nt-reminder,.nt-dot-restore)[data-nt="dark"]{color-scheme:dark;--nt-paper:#1B1A18;--nt-paper-rgb:27,26,24;--nt-paper-2:#24221F;--nt-paper-2-rgb:36,34,31;--nt-paper-3:#2D2A26;--nt-card:#35322D;--nt-card-rgb:53,50,45;--nt-hover:#38342F;--nt-ink:#F2EFE9;--nt-ink-2:#DDD7CE;--nt-ink-3:#BDB6AA;--nt-ink-4:#A8A194;--nt-ink-4-rgb:168,161,148;--nt-ink-7:#CBC4B8;--nt-ink-8:#B0A89B;--nt-track:#8F877B;--nt-line:#8F877B;--nt-line-rgb:143,135,123;--nt-gold:#D6AD66;--nt-gold-rgb:214,173,102;--nt-gold-2:#E3BE7C;--nt-brown:#F0D08A;--nt-green:#5FA178;--nt-green-rgb:95,161,120;--nt-green-2:#74B58C;--nt-green-ink:#9AD2AE;--nt-green-ink-2:#89C49E;--nt-red:#E06C65;--nt-red-rgb:224,108,101;--nt-red-ink:#F2A09A;--nt-blue:#6DB3CC;--nt-blue-rgb:109,179,204;--nt-blue-ink:#8FC8DC;--nt-orange:#DE8566;--nt-orange-rgb:222,133,102;--nt-orange-ink:#EAA58C;--nt-focus:#6DB3CC;--nt-gold-ink:#1F1D1A;--nt-timeline-bg:#293C43;--nt-progress-bg:#2D2A26;--nt-ink-5:#A8A194;--nt-ink-6:#A8A194;--nt-shadow-rgb:0,0,0;--nt-scrim:rgba(8,8,7,.62);--nt-panel-bg:rgba(27,26,24,.94);--nt-reminder-bg:rgba(36,34,31,.97);--nt-input-bg:rgba(45,42,38,.92);--nt-shadow-panel:0 22px 48px -12px rgba(0,0,0,.65),0 0 0 1px rgba(255,255,255,.06);--nt-shadow-card:2px 2px 0 rgba(0,0,0,.45),inset 0 1px 0 rgba(255,255,255,.06);--nt-dot-grid:radial-gradient(circle,rgba(168,161,148,.22) 1px,transparent 1px);--nt-tape-bg:rgba(214,173,102,.28);--nt-hl-bg:rgba(214,173,102,.21);--nt-timeline-edge:rgba(var(--nt-line-rgb),.14)}',
  '.nt-wrap,.nt-layer,.nt-mask,.nt-toast,.nt-reminder,.nt-dot-restore{--nt-font-sans:-apple-system,BlinkMacSystemFont,"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Segoe UI",system-ui,sans-serif;--nt-font-serif:"Songti SC","STSong","Noto Serif SC","Source Han Serif SC",Georgia,serif;--nt-font-mono:ui-monospace,"SF Mono",Menlo,Consolas,monospace;--nt-r-sm:4px;--nt-r-md:6px;--nt-r-lg:10px;--nt-r-pill:999px;--nt-shadow-chip:0 1px 3px rgba(var(--nt-shadow-rgb),.08),0 1px 2px rgba(var(--nt-shadow-rgb),.04);font:13px/1.5 var(--nt-font-sans);font-variant-numeric:tabular-nums;box-sizing:border-box}',
  ':is(.nt-wrap,.nt-layer,.nt-mask,.nt-toast,.nt-reminder,.nt-dot-restore) *{box-sizing:border-box}',
  /* conversation.input.dock places the chip on its own row above the editor. */
  '.nt-wrap{display:flex;flex-direction:column;align-items:center;gap:8px;box-sizing:border-box;flex:0 1 auto;min-width:0;max-width:100%;align-self:center}',
  '.nt-diagnostic{flex-direction:row;flex-wrap:wrap;padding:4px;color:var(--nt-ink)}',
  '.nt-diagnostic>[role=alert]{width:100%;overflow-wrap:anywhere}.nt-diagnostic .nt-actions,.nt-panel .nt-actions{flex-wrap:wrap}.nt-diagnostic .nt-btn,.nt-panel .nt-btn,.nt-modal .nt-btn{white-space:normal;overflow-wrap:anywhere;max-width:100%}',
  '.nt-diagnostic textarea,.nt-config-status textarea{max-width:100%;box-sizing:border-box}',

  /* collapsed chip */
  '.nt-chip.nt-chip--mini{font-size:12px}.nt-chip-item{font-variant-numeric:tabular-nums}',
  '.nt-placeholder{display:inline-flex;align-items:center;min-height:32px;padding-inline:13px}',
  '.nt-month-summary{overflow-wrap:anywhere;font-variant-numeric:tabular-nums}',
  '.nt-chip{position:relative;display:grid;grid-template-columns:minmax(0,max-content);align-items:center;gap:8px;max-width:100%;min-width:0;overflow:hidden;padding:4px 12px;min-height:32px;background:var(--nt-paper-2);border:1px solid rgba(var(--nt-line-rgb),.52);border-radius:var(--nt-r-pill);box-shadow:0 1px 0 rgba(var(--nt-line-rgb),.22),var(--nt-shadow-chip);cursor:pointer;color:var(--nt-ink);font-size:12.5px;line-height:1.45;transition:background-color .12s ease}',
  '.nt-chip:hover{background-color:var(--nt-hover)}',
  '.nt-chip:focus-visible{outline:2px solid var(--nt-focus);outline-offset:2px}',
  '.nt-chip[aria-expanded="true"]{background-color:var(--nt-panel-bg);border-color:var(--nt-line)}',
  '.nt-chip-row{grid-area:1 / 1;display:flex;align-items:center;gap:inherit;min-width:0}',
  '.nt-chip-measure{position:absolute;visibility:hidden;pointer-events:none;width:max-content}',
  '.nt-chip-measure>*{flex:none}',
  '.nt-chip-visible{overflow:hidden}',
  '.nt-chip-item{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
  '.nt-chip-value{font-family:var(--nt-font-mono);font-weight:700;font-size:14px;font-variant-numeric:tabular-nums;color:var(--nt-ink)}',
  '.nt-chip-dec{font-weight:500;color:var(--nt-ink-2)}',
  '.nt-chip--fun{background-color:var(--nt-paper-3);border-color:rgba(var(--nt-gold-rgb),.75);box-shadow:var(--nt-shadow-chip),inset 0 0 0 1px rgba(var(--nt-gold-rgb),.28);background-image:var(--nt-dot-grid);background-size:10px 10px}',
  '.nt-chip--fun .nt-chip-value{font-size:16px;font-weight:800;line-height:1.25}',
  '.nt-chip[data-density="compact"]{padding:2px 10px;min-height:26px;gap:7px;font-size:11.5px}',
  '.nt-chip[data-density="compact"] .nt-chip-value{font-size:12.5px}',
  '.nt-chip-badge{padding:0 8px;height:20px;line-height:18px;border-radius:var(--nt-r-sm);font-size:11px;background:rgba(var(--nt-green-rgb),.10);color:var(--nt-green-ink);border:1px solid rgba(var(--nt-green-rgb),.4)}',
  '.nt-chip-badge.grey{background:rgba(var(--nt-ink-4-rgb),.14);color:var(--nt-ink-3);border-color:rgba(var(--nt-ink-4-rgb),.34)}',
  '.nt-chip-badge.red{background:rgba(var(--nt-red-rgb),.07);color:var(--nt-red-ink);border-color:rgba(var(--nt-red-rgb),.36)}',
  '.nt-chip--fun .nt-chip-badge{border-style:dashed;background-color:var(--nt-paper-2)}',
  '.nt-chip-progress{display:flex;align-items:center;gap:5px;font-variant-numeric:tabular-nums}',
  '.nt-chip-track{display:block;flex:0 1 40px;width:40px;min-width:0;height:6px;border-radius:var(--nt-r-pill);overflow:hidden;background:var(--nt-progress-bg);outline:1px solid var(--nt-track)}',
  '.nt-chip-fill{display:block;height:100%;border-radius:3px;background:var(--nt-green)}',
  '.nt-caret{flex:none;color:var(--nt-ink-4);font-size:11px;line-height:1}',
  '.nt-chip--fun .nt-caret{color:var(--nt-ink-2)}',
  '.nt-preview-chip{width:max-content;max-width:100%;cursor:default}',
  '.nt-preview-chip:hover{cursor:default}',
  '.nt-field-hint{display:block;font-size:11px;color:var(--nt-ink-3);line-height:1.35}',
  '@media (max-width:640px){.nt-chip{font-size:12px;gap:6px;padding:3px 10px 4px}.nt-chip-value,.nt-chip--fun .nt-chip-value{font-size:13px}.nt-chip-track{width:28px;flex-basis:28px}}',

  /* 用自动边距在同一行分配水平剩余空间。 */
  '.nt-wrap[data-place="left"]{margin-inline-end:auto}',
  '.nt-wrap[data-place="center"]{align-self:center}',
  '.nt-wrap[data-place="right"]{margin-inline-start:auto}',

  /* The visible dot is smaller than its touch target. */
  '.nt-dot-restore{position:fixed;right:max(8px,env(safe-area-inset-right,0px));bottom:max(8px,env(safe-area-inset-bottom,0px));width:44px;height:44px;box-sizing:border-box;appearance:none;padding:0;display:grid;place-items:center;background:transparent;border:0;cursor:pointer;touch-action:manipulation;z-index:29}',
  '.nt-dot-icon{display:grid;place-items:center;width:28px;height:28px;font:14px/1 system-ui,sans-serif;background:var(--nt-paper-2);border:1px solid var(--nt-line);border-radius:50%;box-shadow:var(--nt-shadow-chip)}',
  '.nt-dot-restore:hover .nt-dot-icon,.nt-dot-restore:focus-visible .nt-dot-icon{background:var(--nt-hover)}',
  '.nt-dot-restore:focus-visible{outline:2px solid var(--nt-focus);outline-offset:2px}',

  /* 显示设置里的分段控件与开关 */
  '.nt-display,.nt-form{min-width:0}',
  '.nt-preview-stage{margin:8px 0 12px;padding:8px;background:var(--nt-paper-2) var(--nt-dot-grid) 0 0/12px 12px;border:1px dashed rgba(var(--nt-line-rgb),.45);border-radius:var(--nt-r-md);text-align:center;min-width:0}',
  '.nt-preview-stage .nt-note{color:var(--nt-ink-2)}',
  '.nt-preview-stage .nt-chip{margin:auto}',
  '.nt-seg{display:flex;flex:1 1 auto;min-width:0;gap:4px;padding:3px;border:1px solid var(--nt-line);border-radius:var(--nt-r-md);background:var(--nt-paper-2)}',
  '.nt-seg button,.nt-modes>button{flex:1 1 0;min-width:0;min-height:26px;padding:4px;font:12px/1.3 var(--nt-font-sans);color:var(--nt-ink-3);background:none;border:0;border-radius:var(--nt-r-sm);cursor:pointer;overflow-wrap:anywhere;transition:background-color .12s ease}',
  '.nt-seg button:hover,.nt-modes>button:hover{background:var(--nt-hover);color:var(--nt-ink)}',
  '.nt-seg button[aria-pressed="true"],.nt-modes>button[aria-pressed="true"]{background:var(--nt-gold);color:var(--nt-gold-ink);font-weight:700;box-shadow:inset 0 0 0 1px var(--nt-gold-ink)}',
  '.nt-rowseg{display:flex;align-items:center;flex-wrap:wrap;gap:6px 8px;margin-bottom:8px;min-width:0}',
  '.nt-rowseg>label{font-size:12px;color:var(--nt-ink-3)}',
  '.nt-rowseg[data-muted=true] .nt-seg{border-style:dashed;background:transparent}',
  '.nt-checks{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 10px;margin:4px 0 12px}',
  '.nt-check{display:flex;align-items:center;gap:6px;min-height:32px;font-size:12px;color:var(--nt-ink-2);cursor:pointer;min-width:0}',
  '.nt-check input{width:16px;height:16px;flex:none;margin:0;accent-color:var(--nt-green)}',
  '.nt-switch{display:flex;flex-direction:row-reverse;justify-content:space-between;align-items:center;gap:8px;min-height:38px;color:var(--nt-ink-2);cursor:pointer;padding:6px 0}',
  '.nt-switch input{position:relative;flex:none;margin:0;appearance:none;display:grid;align-items:center;box-sizing:border-box;width:36px;height:22px;padding:2px;border:1px solid var(--nt-line);border-radius:var(--nt-r-pill);background:var(--nt-paper-2);cursor:pointer}',
  '.nt-switch input:before{content:"";width:16px;height:16px;border-radius:50%;background:var(--nt-ink-3);transition:transform .14s ease}',
  '.nt-switch input:checked{background:var(--nt-green);border-color:var(--nt-green)}',
  '.nt-switch input:checked:before{transform:translateX(14px);background:var(--nt-paper)}',
  '.nt-switch input:disabled{border-style:dashed;border-color:var(--nt-ink);opacity:.65}',
  '@media (forced-colors:active){.nt-switch input{appearance:auto}.nt-switch input:before{display:none}}',
  '.nt-modes{display:flex;gap:6px;margin:0 0 4px}',
  '.nt-modes>button{min-height:40px;border:1px solid var(--nt-line);border-radius:var(--nt-r-md)}',
  '.nt-modehint{font-size:11px;color:var(--nt-ink-5);margin:4px 0 12px}',
  '.nt-notify-state .nt-actions{justify-content:flex-start}',
  '@media (max-width:420px){.nt-rowseg .nt-seg{flex-basis:100%}.nt-seg button{font-size:11.5px;padding:3px}}',
  /* floating layer: 展开后的整块内容都活在这里。它是 body 的直系子节点
     （ReactDOM.createPortal），position:fixed + inset:0 盖住视口，pointer-events:none
     让它对文档零侵入；只有卡片本身接收指针事件。层级低于宿主自己的 popover/dialog。 */
  '.nt-layer{position:fixed;inset:0;z-index:30;pointer-events:none;display:flex;justify-content:center;padding:12px 12px 12px;color:var(--nt-ink)}',

  '.nt-panel{position:absolute;left:var(--nt-left,0px);width:var(--nt-width,560px);max-width:560px;bottom:calc(100% - var(--nt-top,0px));max-height:var(--nt-max-h,72vh);pointer-events:auto;display:flex;flex-direction:column;isolation:isolate;overflow:hidden;padding:12px;color:var(--nt-ink);background:var(--nt-panel-bg);border-radius:var(--nt-r-lg);box-shadow:var(--nt-shadow-panel);-webkit-backdrop-filter:blur(16px) saturate(1.25);backdrop-filter:blur(16px) saturate(1.25);animation:nt-pop .16s ease-out;overflow-wrap:anywhere}',
  '@keyframes nt-pop{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}',
  '.nt-body{min-height:0;overflow:auto;overscroll-behavior:contain;padding:4px;scroll-padding-block:5px 12px;scrollbar-width:thin}',
  '.nt-body>:is(.nt-form,.nt-display,.nt-his):focus{outline:none;box-shadow:none}',
  '.nt-pointer{position:absolute;left:var(--nt-pointer,50%);bottom:3px;width:12px;height:2px;transform:translateX(-50%);background:var(--nt-line);border-radius:var(--nt-r-pill);pointer-events:none}',
  '.nt-head{display:flex;align-items:center;gap:6px;flex:none;padding:3px 4px 8px;margin-bottom:8px;border-bottom:1px dashed rgba(var(--nt-line-rgb),.38)}',
  '.nt-title{font:700 15px/1.3 var(--nt-font-serif);letter-spacing:.03em;min-width:0}',
  '.nt-head .nt-btn{padding:4px 8px;flex:none}',
  '.nt-head .nt-close{min-width:30px;font-size:18px;line-height:1;background:transparent;border-color:transparent;box-shadow:none}',
  '.nt-head .nt-close:hover{background:var(--nt-hover)}',
  '.nt-privacy[aria-pressed=true]{background:var(--nt-paper-3)}',
  // Give the stamp an opaque paper backing so dots never show through small text.
  '.nt-stamp{--nt-stamp-rgb:var(--nt-red-rgb);--nt-stamp-tint:rgba(var(--nt-stamp-rgb),.11);margin-right:auto;padding:2px 7px;border-radius:3px;font:700 11px/1.3 var(--nt-font-serif);letter-spacing:.06em;color:var(--nt-red-ink);background:linear-gradient(var(--nt-stamp-tint),var(--nt-stamp-tint)),var(--nt-paper);border:1.5px solid rgba(var(--nt-stamp-rgb),.65);box-shadow:inset 0 0 0 1px rgba(var(--nt-paper-rgb),.85),inset 0 0 0 2px rgba(var(--nt-stamp-rgb),.28);transform:rotate(-2deg)}',
  '.nt-stamp.blue{--nt-stamp-rgb:var(--nt-blue-rgb);color:var(--nt-blue-ink)}',
  '.nt-stamp.green{--nt-stamp-rgb:var(--nt-green-rgb);color:var(--nt-green-ink)}',
  '.nt-stamp.grey{color:var(--nt-ink-3);background:var(--nt-paper-3);border:1px dashed rgba(var(--nt-line-rgb),.58);box-shadow:none}',
  '.nt-privacy-error,.nt-save-bar{flex:none;overflow-wrap:anywhere;background:var(--nt-paper)}',
  '.nt-privacy-error{max-height:16vh;overflow:auto}',
  '.nt-save-bar{padding:8px 4px 0;border-top:1px dashed rgba(var(--nt-line-rgb),.42)}',
  '.nt-save-bar .nt-actions{align-items:center}.nt-save-bar .nt-hint{margin-right:auto}',
  '.nt-save-bar .nt-err{max-height:12vh;overflow:auto}',
  '.nt-foot-actions{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px;padding:4px;margin-bottom:8px;border-radius:var(--nt-r-md);background:rgba(var(--nt-paper-2-rgb),.85);border:1px dashed rgba(var(--nt-line-rgb),.48)}',
  '.nt-foot-actions .nt-btn{min-width:0;padding:4px 3px;border-color:transparent;border-radius:var(--nt-r-sm);background:transparent;font:600 12px/1.35 var(--nt-font-serif)}',
  '.nt-foot-actions .nt-btn:hover{background:var(--nt-card)}',
  '.nt-foot-actions .nt-btn[aria-pressed=true]{background:var(--nt-gold);color:var(--nt-gold-ink);font-weight:700;border-color:var(--nt-brown);box-shadow:1px 1px 0 rgba(var(--nt-shadow-rgb),.18)}',
  '@media (max-width:399px){.nt-foot-actions{grid-template-columns:repeat(2,minmax(0,1fr))}}',
  '.nt-card,.nt-tl,.nt-meta,.nt-sect,.nt-his-activity,.nt-notify-state{min-width:0;margin:0 0 8px;padding:12px;background:rgba(var(--nt-card-rgb),.9);border:1px solid rgba(var(--nt-line-rgb),.46);border-radius:var(--nt-r-md);box-shadow:var(--nt-shadow-card)}',
  '.nt-hero{border-top:3px solid var(--nt-gold)}',
  '.nt-hero-top,.nt-barnote,.nt-foot,.nt-month-head,.nt-day-head{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:4px 8px}',
  '.nt-amount{display:flex;align-items:baseline;gap:4px;font-family:var(--nt-font-mono);min-width:0}',
  '.nt-amount .cur{font-size:18px;color:var(--nt-ink-3)}',
  '.nt-amount .val{font-size:32px;font-weight:700;line-height:1.15;letter-spacing:-.02em;min-width:0}',
  '.nt-amount:not(.nt-amount-hid) .val{background:linear-gradient(transparent 62%,var(--nt-hl-bg) 62% 94%,transparent 94%);padding:0 3px;border-radius:2px}',
  '.nt-amount-hid .val{letter-spacing:3px;padding:0 12px;background:var(--nt-paper-2);border-radius:var(--nt-r-pill);color:var(--nt-ink-8)}',
  '.nt-rate{font:12px/1.5 var(--nt-font-mono);padding:4px 8px;color:var(--nt-green-ink);background:rgba(var(--nt-green-rgb),.10);border-radius:var(--nt-r-pill)}',
  '.nt-sub{margin-top:8px;color:var(--nt-ink-2);font-variant-numeric:tabular-nums}',
  '.nt-bar{height:9px;margin-top:8px;border-radius:var(--nt-r-sm);background:var(--nt-progress-bg);overflow:hidden;border:1px solid rgba(var(--nt-line-rgb),.42)}',
  '.nt-fill{height:100%;background-color:var(--nt-green);background-image:repeating-linear-gradient(135deg,transparent 0 4px,rgba(255,255,255,.14) 4px 6px);transition:width .16s ease}',
  '.nt-barnote{margin-top:4px;font:11.5px/1.5 var(--nt-font-mono);color:var(--nt-ink-3)}',
  '.nt-hero .nt-basis{background:transparent;border:0;border-top:1px dashed rgba(var(--nt-line-rgb),.42);border-radius:0;margin-top:8px;padding:8px 0 0}',
  '.nt-panel summary{cursor:pointer;color:var(--nt-blue-ink);font-size:12px;font-weight:600;min-height:24px}',
  '.nt-hero .nt-note{margin:4px 0 0}',
  '.nt-meta{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));text-align:center;padding-inline:4px}',
  '.nt-meta .cell{padding:0 4px}',
  '.nt-meta .k{display:block;font-size:11.5px;color:var(--nt-ink-4)}',
  '.nt-meta .v{display:block;margin-top:2px;font:700 13px/1.5 var(--nt-font-mono)}',
  '.nt-meta .cell+.cell{border-left:1px dashed rgba(var(--nt-line-rgb),.40)}',
  '.nt-dot-title,.nt-tl-title{display:block;font:700 14px/1.35 var(--nt-font-serif);letter-spacing:.02em;color:var(--nt-ink)}',
  '.nt-dots,.nt-day-key{display:flex;flex-wrap:wrap;gap:4px;margin-top:8px}',
  '.nt-day-key{gap:4px 10px;font-size:11px;color:var(--nt-ink-3);margin:0}',
  '.nt-day{width:16px;height:16px;border:1px solid var(--nt-line);border-radius:var(--nt-r-sm);background:var(--nt-paper)}',
  '.nt-day-key .nt-day{display:inline-block;vertical-align:middle;width:10px;height:10px;margin-right:4px;border-radius:3px}',
  '.nt-day.done{background-color:var(--nt-green);background-image:repeating-linear-gradient(135deg,transparent 0 2px,rgba(255,255,255,.22) 2px 3.5px);border-color:var(--nt-green)}',
  '.nt-day.today{background:var(--nt-gold);border:1.5px solid var(--nt-brown);box-shadow:inset 0 0 0 2px var(--nt-paper),0 0 0 2px rgba(var(--nt-gold-rgb),.42)}',
  '.nt-day.rest{background:rgba(var(--nt-paper-2-rgb),.6);border-style:dashed}',
  '.nt-foot{margin-top:8px;padding-top:8px;border-top:1px dashed rgba(var(--nt-line-rgb),.42);font-size:12px;color:var(--nt-ink-3)}',
  '.nt-foot strong{font:700 14px/1.4 var(--nt-font-mono);color:var(--nt-ink)}',
  '.nt-his-activity{align-items:center}',
  '.nt-his-activity .nt-note{flex:1 0 100%;margin:0;font-family:var(--nt-font-mono)}',
  '.nt-his-activity .nt-his-fields{width:100%}',
  '.nt-his-day.nt-pv{margin:0;font-size:12px}.nt-his-day h3,.nt-his-day p{margin:4px 0}.nt-his-day ul{padding-left:15px}',
  '.nt-his-table .nt-cal-btn[aria-expanded=true]{background:var(--nt-gold);color:var(--nt-gold-ink)}',

  /* Timeline segments are read-only. */
  '.nt-tl-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin-bottom:8px}',
  '.nt-tl-state{flex:0 1 auto;min-width:0;font-size:11px;color:var(--nt-ink-3);text-align:right;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
  '.nt-tl-track{position:relative;height:10px;border-radius:var(--nt-r-pill);background:var(--nt-timeline-bg);overflow:hidden;box-shadow:inset 0 0 0 1px var(--nt-timeline-edge)}',
  '.nt-tl-seg{position:absolute;top:0;bottom:0}',
  '.nt-tl-seg.work{background:var(--nt-green);box-shadow:inset 0 1px 0 rgba(255,255,255,.12)}',
  '.nt-tl-seg.rest{background:transparent}',
  '.nt-tl-now{position:absolute;top:0;bottom:0;width:3px;left:clamp(5px,calc(var(--nt-now) - 1.5px),100% - 8px);background:var(--nt-red);box-shadow:0 0 0 2px var(--nt-paper);border-radius:var(--nt-r-pill)}',
  '.nt-tl-labels{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;margin-top:5px}',
  '.nt-tl-lbl{display:flex;flex-direction:column;min-width:0;font-size:11px;color:var(--nt-ink-4)}',
  '.nt-tl-lbl b{font-family:var(--nt-font-mono);font-size:11.5px;font-weight:700;color:var(--nt-ink-2);letter-spacing:0}',
  '.nt-tl-lbl i{font-style:normal;font-size:11px;color:var(--nt-ink-5);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
  '.nt-tl-lbl.mid{align-items:center;text-align:center}',
  '.nt-tl-lbl.end{align-items:flex-end;text-align:right}',
  '.nt-tl-prog{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin-top:6px;font-family:var(--nt-font-mono);font-size:11px;color:var(--nt-ink-3)}',
  '.nt-tl-known{margin-top:6px;display:flex;flex-wrap:wrap;gap:12px;font-family:var(--nt-font-mono);font-size:11.5px;color:var(--nt-ink-2)}',

  /* 超时状态：持续显示，不弹窗 —— 只说「现在比计划下班时间晚了多久」 */
  '.nt-ot{display:flex;align-items:center;gap:6px;margin-top:10px;padding:5px 9px;font-size:11.5px;line-height:1.45;color:var(--nt-red-ink);background:rgba(var(--nt-red-rgb),.1);border:1px solid rgba(var(--nt-red-rgb),.45);border-radius:var(--nt-r-md)}',
  '.nt-ot b{font-family:var(--nt-font-mono);font-weight:700}',

  /* 下班保护设置区 */
  '.nt-note{margin:2px 0 8px;font-size:11px;line-height:1.55;color:var(--nt-ink-5)}',

  /* 提醒条：浮在胶囊上方，自带关闭按钮；三层 z-index 低于宿主自己的 dialog */
  '.nt-reminder{position:fixed;right:16px;bottom:max(var(--nt-overlay-bottom,12px),env(safe-area-inset-bottom,0px));z-index:32;display:flex;align-items:center;gap:8px;box-sizing:border-box;max-width:320px;max-height:calc(100vh - 24px - env(safe-area-inset-bottom,0px));overflow:auto;padding:7px 9px 8px 11px;font-size:12.5px;line-height:1.45;color:var(--nt-ink);background-color:var(--nt-reminder-bg);border:1px solid var(--nt-line);border-left:3px solid var(--nt-red);border-radius:var(--nt-r-md);background-image:var(--nt-dot-grid);background-size:12px 12px;box-shadow:var(--nt-shadow-panel),2px 2px 0 rgba(var(--nt-red-rgb),.18);animation:nt-rem .18s ease-out}',
  '@keyframes nt-rem{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}',
  '.nt-reminder-dot{flex:0 0 auto;width:7px;height:7px;border-radius:50%;background:var(--nt-red)}',
  '.nt-reminder-text{flex:1 1 auto;min-width:0;overflow-wrap:anywhere}',
  '.nt-reminder-x{min-width:28px;min-height:28px;flex:0 0 auto;padding:0 3px;font-family:inherit;font-size:15px;line-height:1;color:var(--nt-ink-2);background:none;border:0;cursor:pointer}',
  '.nt-reminder-x:hover{color:var(--nt-ink)}',

  /* buttons */
  '.nt-btn{min-height:30px;font:500 12.5px/1.35 var(--nt-font-sans);padding:5px 12px;cursor:pointer;color:var(--nt-ink);background:var(--nt-card);border:1px solid var(--nt-line);border-radius:var(--nt-r-md);transition:background-color .12s ease;box-shadow:1px 1px 0 rgba(var(--nt-line-rgb),.22)}',
  '.nt-btn:hover{background:var(--nt-hover)}',
  '.nt-btn:enabled:active{transform:translate(1px,1px);box-shadow:none}.nt-btn:where(:enabled:not(.primary,.nt-close)):active{background:var(--nt-paper-3)}',
  '.nt-btn.primary{background:var(--nt-gold);color:var(--nt-gold-ink);font-weight:600}',

  /* form */
  '.nt-field{display:flex;flex-direction:column;gap:3px;min-width:0}',
  '.nt-field label{font-size:11px;color:var(--nt-ink-3);letter-spacing:.01em}',
  '.nt-field input{width:100%;font-family:var(--nt-font-mono);font-size:13px;color:var(--nt-ink);background:var(--nt-input-bg);border:1px solid var(--nt-line);border-radius:var(--nt-r-md);padding:4px 6px;min-height:34px;min-width:0}',
  '.nt-field input:focus{border-color:var(--nt-blue)}',
  /* 原生控件的小图标（时间选择器、数字步进）由浏览器按 color-scheme 自己绘制：
     容器声明 dark 后它们就已经是浅色，不需要也不要再叠 filter ——
     实测 invert(1) 会把浅色箭头反转成「白底黑箭头」的方块。
     这里只调透明度让图标不抢戏，不改变颜色本身。 */
  '.nt-field input::-webkit-calendar-picker-indicator{filter:none;opacity:.6;cursor:pointer}',
  '.nt-field input:hover::-webkit-calendar-picker-indicator{opacity:.9}',
  '.nt-field input::-webkit-inner-spin-button{filter:none;opacity:.6}',
  /* 勾选框与单选：accent-color 已跟随令牌，这里只保证禁用态可辨。 */
  '.nt-check input:disabled,.nt-switch input:disabled,.nt-cal-btn[disabled]{cursor:not-allowed}',
  '.nt-row{display:grid;grid-template-columns:1fr;gap:8px;margin-bottom:8px}',
  '.nt-row2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-bottom:8px}',
  '.nt-hint{font-size:11px;color:var(--nt-ink-5)}',
  '.nt-err{min-height:15px;font-size:11.5px;color:var(--nt-red-ink);letter-spacing:.5px;margin-bottom:4px}',
  '.nt-actions{display:flex;gap:8px;justify-content:flex-end}',

  /* ---- 设置分区（基础设置 / 显示偏好 / 下班保护） ---- */
  '.nt-sect-head{display:flex;align-items:baseline;gap:7px;flex-wrap:wrap}',
  '.nt-sect-title{font:700 14px/1.35 var(--nt-font-serif);letter-spacing:.02em;color:var(--nt-ink)}',
  '.nt-sect-flag{font-size:11px;letter-spacing:.4px;padding:1px 5px;border-radius:var(--nt-r-sm);white-space:nowrap;color:var(--nt-brown);background:rgba(var(--nt-gold-rgb),.22);border:1px solid rgba(var(--nt-gold-rgb),.55)}',
  '.nt-sect-note{margin:3px 0 8px;font-size:11px;line-height:1.55;color:var(--nt-ink-5)}',

  /* ---- 当月月历 ---- */
  '.nt-cal{display:grid;grid-template-columns:repeat(7,1fr);gap:3px;margin-top:7px}',
  '.nt-cal-wd{text-align:center;font-size:11px;color:var(--nt-ink-6);padding-bottom:1px}',
  '.nt-cal-d{position:relative;min-height:32px;font-family:var(--nt-font-mono);font-size:11px;line-height:1;padding:5px 0 6px;border-radius:var(--nt-r-sm);border:1px solid transparent;color:var(--nt-ink-3);background:rgba(var(--nt-card-rgb),.55);cursor:pointer;transition:background-color .12s}',
  '.nt-cal-d:hover{border-color:var(--nt-blue)}',
  '.nt-cal-d.rest{color:var(--nt-ink-8);background:transparent;border-style:dashed;border-color:var(--nt-line)}',
  '.nt-cal-d.work{color:var(--nt-ink);background:rgba(var(--nt-gold-rgb),.22);border-color:var(--nt-line)}',
  '.nt-cal-d.custom::after{content:"";position:absolute;left:50%;bottom:1.5px;width:3px;height:3px;margin-left:-1.5px;border-radius:50%;background:var(--nt-orange)}',
  '.nt-cal-d.today{box-shadow:inset 0 0 0 1.5px var(--nt-blue)}',
  '.nt-cal-d[aria-pressed="true"]{font-weight:700;outline:2px solid var(--nt-blue);outline-offset:-1px;background:rgba(var(--nt-blue-rgb),.15)}',
  '.nt-config-conflict{padding:6px;border-radius:var(--nt-r-sm)}',
  '.nt-config-conflict:focus{outline:2px solid var(--nt-focus)}',
  '.nt-modal.nt-setup{max-width:460px}',
  '.nt-basis[open]+.nt-estimate-note{display:none}',
  '.nt-basis .nt-pv-grid{margin-top:6px}',
  '.nt-basis .nt-pv-k,.nt-basis .nt-pv-v{white-space:normal}',
  '.nt-basis .nt-pv-v{flex-shrink:0;max-width:60%;overflow-wrap:anywhere;text-align:right}',
  '.nt-impact fieldset{min-width:0;margin:6px 0;padding:6px;border:1px solid var(--nt-line)}.nt-impact,.nt-config-conflict{overflow-wrap:anywhere}.nt-activity{flex-shrink:0}.nt-roster a{color:var(--nt-blue-ink)}',
  '.nt-cal-bar{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:7px}',
  '.nt-cal-sel{font-size:11px;color:var(--nt-ink-3);margin-right:auto}',
  '.nt-cal-btn{font-family:inherit;min-height:26px;min-width:26px;font-size:11px;letter-spacing:.3px;padding:2px 7px;border-radius:var(--nt-r-sm);border:1px solid var(--nt-line);background:rgba(var(--nt-card-rgb),.8);color:var(--nt-ink-2);cursor:pointer}',
  '.nt-cal-btn:hover{background:var(--nt-hover)}',
  '.nt-cal-btn[disabled]{opacity:.45;cursor:default}',
  '.nt-cal-legend{display:flex;gap:9px;flex-wrap:wrap;margin-top:6px;font-size:11px;color:var(--nt-ink-5)}',
  '.nt-cal-legend i{display:inline-block;width:8px;height:8px;margin-right:3px;border-radius:1px;vertical-align:-1px;border:1px solid rgba(var(--nt-line-rgb),.24)}',
  '.nt-cal-legend i.work{background:rgba(var(--nt-gold-rgb),.75);border-color:rgba(var(--nt-gold-rgb),.9)}',
  '.nt-cal-legend i.rest{background:transparent;border-style:dashed}',
  '.nt-cal-legend i.custom{background:var(--nt-orange);border-color:var(--nt-orange);border-radius:50%;width:5px;height:5px}',

  /* ---- 实时预览 ---- */
  '.nt-pv{margin-top:11px;padding:8px 9px 7px;border:1px solid rgba(var(--nt-blue-rgb),.35);border-radius:var(--nt-r-md);--nt-pv-tint:rgba(var(--nt-blue-rgb),.055);background:linear-gradient(var(--nt-pv-tint),var(--nt-pv-tint)),var(--nt-paper)}',
  '.nt-form>.nt-pv:not(.nt-impact){border:1.5px dashed rgba(var(--nt-blue-rgb),.55);--nt-pv-tint:rgba(var(--nt-blue-rgb),.065)}',
  '.nt-pv-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:5px}',
  '.nt-pv-title{font-size:11.5px;letter-spacing:.01em;color:var(--nt-blue-ink)}',
  '.nt-pv-badge{font-size:11px;letter-spacing:.3px;color:var(--nt-brown);background:rgba(var(--nt-gold-rgb),.22);border-radius:var(--nt-r-sm);padding:1px 4px;white-space:nowrap}',
  '.nt-pv-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 10px}',
  '.nt-pv-item{display:flex;justify-content:space-between;align-items:baseline;gap:6px;min-width:0;font-size:11px;color:var(--nt-ink-7)}',
  '.nt-pv-k{color:var(--nt-ink-5);overflow-wrap:anywhere}',
  '.nt-pv-v{font-family:var(--nt-font-mono);color:var(--nt-ink);min-width:0;overflow-wrap:anywhere;text-align:right}',
  '.nt-pv-warn{margin:0;font-size:11px;line-height:1.55;color:var(--nt-red-ink)}',

  /* ---- 遮罩弹窗（首次引导 / 未保存确认） ---- */
  '.nt-mask{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:18px;color:var(--nt-ink);background:var(--nt-scrim);-webkit-backdrop-filter:blur(4px);backdrop-filter:blur(4px)}',
  '.nt-modal{width:100%;max-width:330px;max-height:86vh;overflow:auto;padding:16px;border-radius:var(--nt-r-lg);background:var(--nt-paper);box-shadow:var(--nt-shadow-panel);overflow-wrap:anywhere}',
  '.nt-panel,.nt-modal{border:1.5px solid rgba(var(--nt-line-rgb),.58);background-image:linear-gradient(180deg,var(--nt-tape-bg) 0 5px,rgba(var(--nt-gold-rgb),.55) 5px 6px,transparent 6px),var(--nt-dot-grid);background-size:100% 100%,14px 14px;background-position:0 0,7px 7px}',
  '.nt-modal-title{display:block;font:700 15px/1.35 var(--nt-font-serif);letter-spacing:.02em;color:var(--nt-ink);margin-bottom:4px}',
  '.nt-modal-lead{margin:0 0 10px;font-size:11.5px;line-height:1.65;color:var(--nt-ink-3)}',
  '.nt-modal-foot{display:flex;gap:8px;justify-content:flex-end;margin-top:12px;flex-wrap:wrap}',

  /* ---- 「示例数据」标记 ---- */
  '.nt-sample{font-size:11px;letter-spacing:.4px;padding:1px 5px;border-radius:var(--nt-r-sm);white-space:nowrap;min-width:0;overflow:hidden;text-overflow:ellipsis;color:var(--nt-orange-ink);--nt-sample-tint:rgba(var(--nt-orange-rgb),.14);background:linear-gradient(var(--nt-sample-tint),var(--nt-sample-tint)),var(--nt-paper);border:1px solid rgba(var(--nt-orange-rgb),.38)}',
  /* ---- 轻提示 Toast ---- */
  /* 固定视口底部居中并 portal 到 body：胶囊隐藏、面板关闭时也照常可见。
     pointer-events:none 保证它永远不挡住输入框与主按钮。 */
  /* bottom 由两段变量相加：基础锚点 + 避让位移，两者都叠加 safe-area，
     保证在带手势条的设备上不贴住系统区域。 */
  '.nt-toast{position:fixed;left:50%;bottom:calc(max(var(--nt-overlay-bottom,12px),env(safe-area-inset-bottom,0px)) + var(--nt-toast-extra,0px));transform:translateX(-50%);z-index:2147483001;display:flex;align-items:center;gap:7px;max-width:min(92vw,420px);padding:8px 12px;border-radius:var(--nt-r-pill);background:var(--nt-paper);color:var(--nt-ink);border:1px solid var(--nt-line);box-shadow:var(--nt-shadow-panel);font-size:12.5px;line-height:1.45;pointer-events:none;animation:nt-toast-in .16s ease-out}',
  '.nt-toast-text{min-width:0;overflow-wrap:break-word}',
  '.nt-toast-dot{width:6px;height:6px;border-radius:50%;flex:0 0 auto;background:var(--nt-green)}',
  '.nt-toast.err{border-color:var(--nt-red)}',
  '.nt-toast.err .nt-toast-dot{background:var(--nt-red)}',
  '@keyframes nt-toast-in{from{opacity:0}to{opacity:1}}',

  /* 窄屏：浮层铺满可用宽度，跟着视口走，不再对齐胶囊 */
  '@media (max-width:620px){.nt-panel{left:12px;right:12px;width:auto;max-width:none}.nt-layer{padding:12px}.nt-pointer{display:none}}',
  '@media (max-width:520px){.nt-panel{padding:8px}.nt-card,.nt-tl{padding:8px}.nt-amount .val{font-size:26px}.nt-row2{grid-template-columns:repeat(2,minmax(0,1fr))}}',
  /* 时间轴与提醒条的窄屏降级（必须排在所有基础规则之后，否则会被覆盖）：
     ≤520px 提醒条铺满宽度；≤440px 先压掉「上班 / 午休 / 下班」这类说明字，
     节点时间与当前状态仍然保留 —— 这两样是可辨识性的下限，不参与降级。 */
  '@media (max-width:520px){.nt-reminder{left:12px;right:12px;max-width:none}}',
  '@media (max-width:440px){.nt-tl-lbl i{display:none}.nt-tl-lbl b{font-size:11px}.nt-tl-prog{font-size:11px}}',
  '@media (max-width:300px){.nt-tl-prog>span:first-child{white-space:normal}.nt-tl-known{gap:8px}}',
  '@media (max-width:420px){.nt-pv-grid{grid-template-columns:1fr}.nt-cal{gap:2px}.nt-cal-d{font-size:11px;padding:4px 0 5px}}',
  '@media (max-width:480px){.nt-toast{max-width:min(94vw,340px);font-size:12px}}',
  '.nt-roster,.nt-roster-advanced,.nt-roster-intervals{display:grid;gap:8px;min-width:0}',
  '.nt-roster-advanced:not([open]){display:block}',
  '.nt-roster-row,.nt-roster-week{display:flex;gap:8px;align-items:center;flex-wrap:wrap;min-width:0}',
  '.nt-roster-intervals,.nt-roster-segment,.nt-roster-week{margin:0;padding:8px;border:1px solid var(--nt-line);border-radius:var(--nt-r-md);min-width:0}',
  '.nt-roster input:not([type=checkbox]),.nt-roster select,.nt-roster-segment input:not([type=checkbox]){max-width:100%;color:var(--nt-ink);background:var(--nt-input-bg);border:1px solid var(--nt-line);border-radius:6px}',
  '.nt-roster-intervals button,.nt-roster button{justify-self:start}',
  '.nt-roster-day-mark{display:block;font-size:11px;line-height:1;pointer-events:none}',
  '.nt-row2[hidden]{display:none}',
  '.nt-his,.nt-his-fields{display:grid;gap:8px;min-width:0;grid-template-columns:minmax(0,1fr)}',
  '.nt-his button,.nt-his-fields button{justify-self:start}',
  '.nt-his-table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:11px;overflow-wrap:anywhere}',
  '.nt-his-table th,.nt-his-table td{padding:4px 3px;text-align:left;border-bottom:1px solid rgba(var(--nt-line-rgb),.35);vertical-align:top}',
  '.nt-his-table .nt-cal-btn{min-width:0;max-width:100%;padding:2px 4px}',
  '.nt-his-fields label{display:flex;align-items:center;flex-wrap:wrap;gap:4px}',
  '.nt-his-fields input{min-width:0;max-width:100%;color:var(--nt-ink);background:var(--nt-input-bg)}',
  '@media (max-width:420px){.nt-head .nt-stamp{max-width:100%;transform:none}.nt-panel .nt-actions{justify-content:flex-start}.nt-panel .nt-foot-actions .nt-btn{font-size:11.5px}.nt-meta .v{font-size:11px}.nt-his{grid-template-columns:minmax(0,1fr)}.nt-roster label,.nt-his-fields label,.nt-cal-btn{min-width:0;max-width:100%;overflow-wrap:anywhere}}',
  '.nt-history-controls{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px}.nt-history-controls .nt-cal-bar{margin:0}',
  '.nt-history-controls [aria-checked=true]{background:var(--nt-gold);color:var(--nt-gold-ink);font-weight:600}',
  '.nt-month-summary{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(145px,100%),1fr));gap:8px;margin:0;background:var(--nt-paper-2)}',
  '.nt-month-summary strong,.nt-month-summary .nt-note{grid-column:1/-1}.nt-month-summary p{margin:0}.nt-month-summary p:not(.nt-note){padding:8px;background:var(--nt-card);border-radius:var(--nt-r-sm)}',
  '.nt-his-table th{background:var(--nt-paper-2);color:var(--nt-ink-2)}.nt-his-table td:not(:first-child),.nt-day-head h3,.nt-cal-bar strong{font-family:var(--nt-font-mono)}',
  '.nt-his-fields input,.nt-roster select,.nt-roster input:not([type=checkbox]),.nt-roster-segment input:not([type=checkbox]){padding:4px;min-height:32px;border:1px solid var(--nt-line);border-radius:var(--nt-r-sm)}',
  '.nt-diagnostic,.nt-config-status,.nt-config-conflict{border-radius:var(--nt-r-md);background:var(--nt-paper-2);padding:8px;overflow-wrap:anywhere}',
  '.nt-config-status textarea,.nt-diagnostic textarea{color:var(--nt-ink);background:var(--nt-input-bg);border:1px solid var(--nt-line);border-radius:var(--nt-r-sm)}',
  '.nt-his-record{margin-bottom:8px;overflow-wrap:anywhere}',
  '@media (max-width:420px){.nt-panel .nt-head{flex-wrap:nowrap;gap:4px}.nt-head .nt-title{font-size:13.5px;letter-spacing:.4px;overflow-wrap:anywhere}.nt-head .nt-stamp{padding:2px 5px;letter-spacing:.2px;flex:0 1 auto;overflow-wrap:anywhere}.nt-panel .nt-head .nt-btn{padding:4px 6px}.nt-panel .nt-back{flex:none}}',
  '@media (max-height:500px){.nt-panel{padding:6px 8px}.nt-foot-actions{gap:2px;padding:2px;margin-bottom:4px}.nt-foot-actions .nt-btn{padding:2px;min-height:24px}.nt-body .nt-sect{padding:5px 6px}.nt-preview-stage{padding:3px;margin:3px 0}.nt-display .nt-sect-note{line-height:1.3}.nt-display .nt-rowseg{gap:2px}.nt-save-bar .nt-btn{padding:4px 6px;font-size:12px}.nt-head{padding:1px 4px 2px;margin-bottom:2px}.nt-body .nt-sect-note{margin:2px 0 4px}.nt-save-bar{padding-top:4px}}',
  '.nt-btn.primary:not([data-section]):hover:enabled{background:var(--nt-gold-2)}.nt-btn:disabled{cursor:not-allowed;border-style:dashed}',
  ':is(.nt-wrap,.nt-layer,.nt-mask,.nt-reminder) :where(button,input,select,textarea,summary,a,[tabindex]):focus-visible,.nt-dot-restore:focus-visible{outline:2px solid var(--nt-focus);outline-offset:2px;box-shadow:0 0 0 2px var(--nt-paper)}',
  '.nt-cal-d:focus-visible{outline-offset:-1px}.nt-reminder-x:focus-visible{outline-offset:1px}.nt-config-conflict:focus{outline-offset:-2px}',
  '@media (prefers-reduced-motion:reduce){.nt-stamp,.nt-btn:enabled:active{transform:none}:is(.nt-wrap,.nt-layer,.nt-mask,.nt-reminder,.nt-toast,.nt-dot-restore),:is(.nt-wrap,.nt-layer,.nt-mask,.nt-reminder,.nt-toast,.nt-dot-restore) *,.nt-switch input:before{animation:none!important;transition:none!important;scroll-behavior:auto!important}}',
].join('\n')

export function installStyles(document) {
  if (!document) { return function () {} }
  const element = document.createElement('style')
  element.setAttribute('data-dsh-niuma-timer', '')
  element.textContent = CSS
  document.head.appendChild(element)
  return function () { element.remove() }
}
