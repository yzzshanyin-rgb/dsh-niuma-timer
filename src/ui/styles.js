// The dock row only ever holds the *collapsed* chip. Everything the chip
// expands into is a floating layer (`position:fixed`, portalled to <body>),
// so opening the panel never adds height to the dock, the composer seat or
// the conversation column.
export var CSS = [
  /* ---------- 主题令牌 ----------
     浅色是默认值，深色由 [data-nt="dark"] 覆盖。组件规则里只引用变量，
     不再散落硬编码颜色 —— 换主题只是换一套令牌。深色色值取自 V1.5 需求表 8，
     正文对卡片底色均 >= 4.5:1（WCAG 2.1 AA），控件边界 >= 3:1。 */
  '.nt-wrap,.nt-layer,.nt-mask,.nt-toast,.nt-reminder,.nt-dot-restore{color-scheme:light;--nt-ink:#332F2A;--nt-ink-2:#4A443B;--nt-ink-3:#6D6558;--nt-ink-4:#716557;--nt-ink-4-rgb:138,130,117;--nt-ink-5:#716557;--nt-ink-6:#716557;--nt-ink-7:#5D564B;--nt-ink-8:#716557;--nt-paper:#FFFDF6;--nt-paper-rgb:255,253,246;--nt-paper-2:#FBF5E8;--nt-paper-2-rgb:251,245,232;--nt-paper-3:#FBF3E0;--nt-card-rgb:255,253,246;--nt-hover:#FFF6DF;--nt-track:#94846E;--nt-line:#332F2A;--nt-line-rgb:51,47,42;--nt-gold:#EABF5C;--nt-gold-rgb:234,191,92;--nt-gold-2:#F2D180;--nt-green:#7FA36B;--nt-green-rgb:127,163,107;--nt-green-2:#96B884;--nt-green-ink:#4F6B3E;--nt-green-ink-2:#6E8F5B;--nt-red:#D2605A;--nt-red-rgb:210,96,90;--nt-red-ink:#9C3F3A;--nt-blue:#4C7B8C;--nt-blue-rgb:76,123,140;--nt-blue-ink:#3E6473;--nt-orange:#C4674F;--nt-orange-rgb:196,103,79;--nt-orange-ink:#8A5A2B;--nt-brown:#7A6A3C;--nt-rule-rgb:120,170,195;--nt-shadow-rgb:51,47,42;--nt-scrim:rgba(38,34,29,.3);--nt-panel-bg:rgba(255,253,246,.84);--nt-reminder-bg:rgba(255,253,246,.96);--nt-input-bg:rgba(255,253,246,.9);--nt-focus:#2563eb}',
  '[data-nt="dark"]{color-scheme:dark;--nt-ink:#F1EADF;--nt-ink-2:#DCD3C5;--nt-ink-3:#BDB4A7;--nt-ink-4:#A69C8D;--nt-ink-4-rgb:166,156,141;--nt-ink-5:#AAA091;--nt-ink-6:#AAA091;--nt-ink-7:#C9C0B1;--nt-ink-8:#A0998B;--nt-paper:#242321;--nt-paper-rgb:36,35,33;--nt-paper-2:#2C2A26;--nt-paper-2-rgb:44,42,38;--nt-paper-3:#2F2C27;--nt-card-rgb:57,54,48;--nt-hover:#393630;--nt-track:#9D9080;--nt-line:#9D9080;--nt-line-rgb:157,144,128;--nt-gold:#D6AD70;--nt-gold-rgb:214,173,112;--nt-gold-2:#E2C089;--nt-green:#7FA36B;--nt-green-rgb:127,163,107;--nt-green-2:#9CBF86;--nt-green-ink:#AFCB97;--nt-green-ink-2:#9DBD86;--nt-red:#E0776F;--nt-red-rgb:224,119,111;--nt-red-ink:#F0A29A;--nt-blue:#7FB3C6;--nt-blue-rgb:127,179,198;--nt-blue-ink:#93C7D8;--nt-orange:#DB8268;--nt-orange-rgb:219,130,104;--nt-orange-ink:#DDA57C;--nt-brown:#C9B878;--nt-rule-rgb:150,160,170;--nt-shadow-rgb:0,0,0;--nt-scrim:rgba(8,8,7,.62);--nt-panel-bg:rgba(36,35,33,.92);--nt-reminder-bg:rgba(44,42,38,.97);--nt-input-bg:rgba(48,46,42,.9);--nt-focus:#7FB3C6}',
  /* 深色里硬投影几乎看不见，换成柔和环境阴影保住层次 */
  '[data-nt="dark"] .nt-chip,[data-nt="dark"] .nt-btn,[data-nt="dark"] .nt-modal,[data-nt="dark"] .nt-panel,[data-nt="dark"] .nt-reminder,[data-nt="dark"] .nt-toast{box-shadow:0 8px 22px -10px rgba(0,0,0,.8)}',
  /* 焦点环走令牌：浅色蓝、深色浅青，两者对各自底色都过 3:1 */
  /* conversation.input.dock places the chip on its own row above the editor. */
  '.nt-wrap{display:flex;flex-direction:column;align-items:center;gap:8px;font-family:"Kaiti SC","Songti SC",system-ui,sans-serif;box-sizing:border-box;flex:0 1 auto;min-width:0;max-width:100%;align-self:center}',
  '.nt-diagnostic{flex-direction:row;flex-wrap:wrap;padding:4px;color:var(--nt-ink)}',
  '.nt-diagnostic>[role=alert]{width:100%;overflow-wrap:anywhere}.nt-diagnostic .nt-actions,.nt-panel .nt-actions{flex-wrap:wrap}.nt-diagnostic .nt-btn,.nt-panel .nt-btn,.nt-modal .nt-btn{white-space:normal;overflow-wrap:anywhere;max-width:100%}',
  '.nt-diagnostic textarea,.nt-config-status textarea{max-width:100%;box-sizing:border-box}',
  '.nt-wrap *,.nt-wrap *::before,.nt-wrap *::after{box-sizing:border-box}',

  /* collapsed chip */
  '.nt-placeholder{display:inline-flex;align-items:center;min-height:32px;padding-inline:13px}',
  '.nt-month-summary{overflow-wrap:anywhere;font-variant-numeric:tabular-nums}',
  '.nt-chip{position:relative;display:grid;grid-template-columns:minmax(0,max-content);align-items:center;gap:9px;max-width:100%;min-width:0;overflow:hidden;padding:4px 13px 5px;background:var(--nt-paper-2);background-image:repeating-linear-gradient(to bottom,transparent 0 14px,rgba(var(--nt-rule-rgb),.16) 14px 15px);border:1.5px solid var(--nt-line);border-radius:13px 17px 12px 18px/16px 12px 18px 13px;box-shadow:2px 2px 0 rgba(var(--nt-shadow-rgb),.14);cursor:pointer;color:var(--nt-ink);font-size:12.5px;line-height:1.6;letter-spacing:.4px;transition:transform .12s ease,box-shadow .12s ease}',
  '.nt-chip:hover{transform:translate(-1px,-1px);box-shadow:3px 3px 0 rgba(var(--nt-shadow-rgb),.16)}',
  '.nt-chip:focus-visible{outline:2px solid var(--nt-focus);outline-offset:2px}',
  '.nt-chip[aria-expanded="true"]{transform:translate(0,-2px);box-shadow:2px 4px 0 rgba(var(--nt-shadow-rgb),.16);background-color:var(--nt-panel-bg);-webkit-backdrop-filter:blur(14px) saturate(1.3);backdrop-filter:blur(14px) saturate(1.3)}',
  '.nt-chip-row{grid-area:1 / 1;display:flex;align-items:center;gap:inherit;min-width:0}',
  '.nt-chip-measure{position:absolute;visibility:hidden;pointer-events:none;width:max-content}',
  '.nt-chip-measure>*{flex:none}',
  '.nt-chip-visible{overflow:hidden}',
  '.nt-chip-item{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
  '.nt-chip-value{font-family:"DIN Alternate",ui-monospace,"SF Mono",Menlo,monospace;font-weight:700;font-size:14px;font-variant-numeric:tabular-nums;color:var(--nt-ink)}',
  '.nt-chip--fun{background-color:var(--nt-paper-3);background-image:none}',
  '.nt-chip--fun .nt-chip-value{font-size:16px;font-weight:800}',
  '.nt-chip[data-density="compact"]{padding:2px 10px 3px;gap:7px;font-size:11.5px}',
  '.nt-chip[data-density="compact"] .nt-chip-value{font-size:12.5px}',
  '.nt-chip-badge{padding:1px 8px;border-radius:999px;font-size:10.5px;letter-spacing:.4px;background:rgba(var(--nt-green-rgb),.18);color:var(--nt-green-ink);border:1px solid rgba(var(--nt-green-rgb),.4)}',
  '.nt-chip-badge.grey{background:rgba(var(--nt-ink-4-rgb),.14);color:var(--nt-ink-3);border-color:rgba(var(--nt-ink-4-rgb),.34)}',
  '.nt-chip-badge.red{background:rgba(var(--nt-red-rgb),.15);color:var(--nt-red-ink);border-color:rgba(var(--nt-red-rgb),.36)}',
  '.nt-chip-progress{display:flex;align-items:center;gap:5px;font-variant-numeric:tabular-nums}',
  '.nt-chip-track{display:block;flex:0 1 40px;width:40px;min-width:0;height:5px;border-radius:3px;overflow:hidden;background:var(--nt-track)}',
  '.nt-chip-fill{display:block;height:100%;border-radius:3px;background:var(--nt-green)}',
  '.nt-caret{flex:none;color:var(--nt-ink-4);font-size:10px;line-height:1}',
  '.nt-preview-chip{width:max-content;max-width:100%;cursor:default}',
  '.nt-preview-chip:hover{transform:none;box-shadow:2px 2px 0 rgba(var(--nt-shadow-rgb),.12)}',
  '.nt-field-hint{display:block;font-size:10.5px;color:var(--nt-ink-3);line-height:1.35}',
  '@media (max-width:640px){.nt-chip{font-size:12px;gap:6px;padding:3px 10px 4px}.nt-chip-value,.nt-chip--fun .nt-chip-value{font-size:13px}.nt-chip-track{width:28px;flex-basis:28px}}',

  /* 用自动边距在同一行分配水平剩余空间。 */
  '.nt-wrap[data-place="left"]{margin-inline-end:auto}',
  '.nt-wrap[data-place="center"]{align-self:center}',
  '.nt-wrap[data-place="right"]{margin-inline-start:auto}',

  /* The visible dot is smaller than its touch target. */
  '.nt-dot-restore{position:fixed;right:max(8px,env(safe-area-inset-right,0px));bottom:max(8px,env(safe-area-inset-bottom,0px));width:44px;height:44px;box-sizing:border-box;appearance:none;padding:0;display:grid;place-items:center;background:transparent;border:0;cursor:pointer;touch-action:manipulation;z-index:29}',
  '.nt-dot-icon{display:grid;place-items:center;box-sizing:border-box;width:22px;height:22px;font:11px/1 system-ui,sans-serif;color:var(--nt-ink-3);background:rgba(var(--nt-paper-2-rgb),.82);border:1.4px dashed rgba(var(--nt-line-rgb),.6);border-radius:50%;opacity:.78}',
  '.nt-dot-restore:hover .nt-dot-icon,.nt-dot-restore:focus-visible .nt-dot-icon{opacity:1;border-style:solid}',
  '.nt-dot-restore:focus-visible{outline:2px solid var(--nt-focus);outline-offset:2px}',

  /* 显示设置里的分段控件与开关 */
  '.nt-seg{display:inline-flex;flex:1 1 auto;min-width:0;gap:3px;padding:2px;border:1.4px solid rgba(var(--nt-line-rgb),.4);border-radius:9px;background:rgba(var(--nt-card-rgb),.6)}',
  '.nt-seg button{flex:1 1 0;min-width:0;padding:3px 6px;font-family:inherit;font-size:11.5px;color:var(--nt-ink-3);background:none;border:0;border-radius:6px;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;transition:background-color .12s ease,color .12s ease}',
  '.nt-seg button:hover{color:var(--nt-ink)}',
  '.nt-seg button[aria-pressed="true"]{background:var(--nt-gold);color:var(--nt-ink);font-weight:700}',
  '.nt-seg button:focus-visible{outline:2px solid var(--nt-focus);outline-offset:1px}',
  '.nt-rowseg{display:flex;align-items:center;gap:8px;margin-bottom:8px;min-width:0}',
  '.nt-rowseg>label{flex:0 0 auto;font-size:11px;color:var(--nt-ink-3);letter-spacing:1.1px}',
  '.nt-checks{display:grid;grid-template-columns:1fr 1fr;gap:4px 10px;margin:2px 0 10px}',
  '.nt-check{display:flex;align-items:center;gap:6px;font-size:11.5px;color:var(--nt-ink-2);cursor:pointer;min-width:0}',
  '.nt-check input{flex:0 0 auto;margin:0;accent-color:var(--nt-green)}',
  '.nt-check span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
  '.nt-switch{display:flex;align-items:center;gap:7px;font-size:11.5px;color:var(--nt-ink-2);cursor:pointer;margin:0 0 7px}',
  '.nt-switch input{flex:0 0 auto;margin:0;accent-color:var(--nt-green)}',
  '.nt-modes{display:flex;gap:6px;margin:0 0 4px}',
  '.nt-modes>button{flex:1 1 0;min-width:0;padding:6px 4px;font-family:inherit;font-size:11.5px;line-height:1.3;color:var(--nt-ink-3);background:rgba(var(--nt-card-rgb),.6);border:1.4px solid rgba(var(--nt-line-rgb),.4);border-radius:9px 11px 9px 12px/11px 9px 12px 9px;cursor:pointer;transition:border-color .12s ease,background-color .12s ease}',
  '.nt-modes>button:hover{border-color:rgba(var(--nt-line-rgb),.7)}',
  '.nt-modes>button[aria-pressed="true"]{border-color:var(--nt-line);background:rgba(var(--nt-gold-rgb),.5);color:var(--nt-ink);font-weight:700}',
  '.nt-modes>button:focus-visible{outline:2px solid var(--nt-focus);outline-offset:1px}',
  '.nt-modehint{font-size:10.5px;color:var(--nt-ink-5);margin:0 0 10px;min-height:13px}',

  /* floating layer: 展开后的整块内容都活在这里。它是 body 的直系子节点
     （ReactDOM.createPortal），position:fixed + inset:0 盖住视口，pointer-events:none
     让它对文档零侵入；只有卡片本身接收指针事件。层级低于宿主自己的 popover/dialog。 */
  '.nt-layer{position:fixed;inset:0;z-index:30;pointer-events:none;display:flex;justify-content:center;padding:12px 12px 12px;font-family:"Kaiti SC","Songti SC",system-ui,sans-serif;color:var(--nt-ink)}',
  '.nt-layer *,.nt-layer *::before,.nt-layer *::after{box-sizing:border-box}',

  /* panel：半透明手帐纸。铺在聊天记录/输入框前方，透过它能看见下面的对话。
     宽度按底部胶囊量出来的位置对齐（--nt-left / --nt-width），高度以胶囊上沿为下限往上长。 */
  '.nt-panel{position:absolute;left:var(--nt-left,0px);width:var(--nt-width,560px);max-width:560px;bottom:calc(100% - var(--nt-top,0px));max-height:var(--nt-max-h,72vh);pointer-events:auto;display:flex;flex-direction:column;isolation:isolate;overflow:hidden;padding:14px 16px 12px;color:var(--nt-ink);background-color:var(--nt-panel-bg);background-image:repeating-linear-gradient(to bottom,transparent 0 25px,rgba(var(--nt-rule-rgb),.16) 25px 26px);border:2px solid rgba(var(--nt-line-rgb),.9);border-radius:15px 21px 16px 23px/21px 15px 23px 16px;box-shadow:5px 6px 0 rgba(var(--nt-shadow-rgb),.10),0 22px 48px -20px rgba(var(--nt-shadow-rgb),.45);-webkit-backdrop-filter:blur(14px) saturate(1.3);backdrop-filter:blur(14px) saturate(1.3);animation:nt-pop .16s ease-out}',
  '@keyframes nt-pop{from{opacity:0;transform:translateY(6px) scale(.985)}to{opacity:1;transform:none}}',
  '@media (prefers-reduced-motion:reduce){.nt-panel{animation:none}}',
  /* 卡片内的内容区：超出可视高度时只在卡片内部滚动，页面其余部分完全不动 */
  '.nt-body{min-height:0;overflow:auto;overscroll-behavior:contain;padding-right:2px;scrollbar-width:thin;'
    + 'background:linear-gradient(to bottom,transparent calc(100% - 18px),rgba(var(--nt-shadow-rgb),.06)) local}',
  /* 面板内容可滚动时的渐隐边：不靠 JS 判断是否到底，只在底部叠一层很淡的阴影提示。 */
  '.nt-body::after{content:"";position:sticky;bottom:0;display:block;height:16px;margin-top:-16px;pointer-events:none;background:linear-gradient(to bottom,rgba(var(--nt-paper-rgb),0),rgba(var(--nt-paper-rgb),.9))}',
  '.nt-body::-webkit-scrollbar{width:6px}',
  '.nt-body::-webkit-scrollbar-thumb{background:rgba(var(--nt-line-rgb),.18);border-radius:3px}',
  /* 指向胶囊的纸片小尾巴：视觉上把浮层和底部胶囊连起来 */
  '.nt-pointer{position:absolute;left:var(--nt-pointer,50%);bottom:-9px;width:16px;height:16px;transform:translateX(-50%) rotate(45deg);background:var(--nt-input-bg);border-right:2px solid rgba(var(--nt-line-rgb),.9);border-bottom:2px solid rgba(var(--nt-line-rgb),.9);border-bottom-right-radius:4px;pointer-events:none}',
  '.nt-tape{position:absolute;z-index:2;top:-11px;left:22px;width:76px;height:20px;background:repeating-linear-gradient(45deg,rgba(var(--nt-gold-rgb),.62) 0 7px,rgba(var(--nt-gold-rgb),.34) 7px 14px);border-left:2px dotted rgba(255,255,255,.55);border-right:2px dotted rgba(255,255,255,.55);transform:rotate(-5deg);pointer-events:none}',
  '.nt-head{display:flex;align-items:center;justify-content:space-between;gap:6px;flex:none;padding-bottom:6px}',
  '.nt-head .nt-btn,.nt-foot-actions .nt-btn{padding:4px 8px;letter-spacing:.3px}',
  '.nt-close{flex:none}.nt-head .nt-stamp{margin-right:auto}.nt-head .nt-privacy{flex:none}.nt-privacy[aria-pressed=true]{background:var(--nt-paper-3)}',
  '.nt-privacy-error,.nt-save-bar{flex:none;overflow-wrap:anywhere}',
  '.nt-save-bar{padding-top:7px;border-top:1.5px dashed rgba(var(--nt-line-rgb),.22)}',
  '.nt-save-bar .nt-actions{align-items:center}.nt-save-bar .nt-hint{margin-right:auto}',
  '.nt-save-bar .nt-err{max-height:12vh;overflow:auto}',
  '.nt-body>.nt-form,.nt-body>.nt-display{margin-top:4px;padding-top:6px}',
  '.nt-body{scroll-padding-block:5px 18px;padding-bottom:14px}',
  '.nt-body>:is(.nt-form,.nt-display,.nt-his):focus{outline:none}',
  '.nt-title{font-size:15px;letter-spacing:1.6px}',
  '.nt-stamp{flex:0 0 auto;padding:3px 11px;font-size:11.5px;letter-spacing:1.4px;color:var(--nt-red);border:1.8px solid var(--nt-red);border-radius:46%/52%;box-shadow:inset 0 0 0 1.6px rgba(var(--nt-red-rgb),.18);transform:rotate(-6deg)}',
  '.nt-stamp.blue{color:var(--nt-blue);border-color:var(--nt-blue);box-shadow:inset 0 0 0 1.6px rgba(var(--nt-blue-rgb),.16)}',
  '.nt-stamp.green{color:var(--nt-green-ink-2);border-color:var(--nt-green-ink-2);box-shadow:inset 0 0 0 1.6px rgba(var(--nt-green-rgb),.2)}',
  '.nt-stamp.grey{color:var(--nt-ink-4);border-color:var(--nt-ink-4);box-shadow:inset 0 0 0 1.6px rgba(var(--nt-ink-4-rgb),.16)}',
  '.nt-amount{display:flex;align-items:baseline;gap:3px;margin-top:4px;font-family:"DIN Alternate",ui-monospace,"SF Mono",Menlo,monospace;font-variant-numeric:tabular-nums}',
  '.nt-amount .cur{font-size:18px;color:var(--nt-ink-3);transform:translateY(-6px)}',
  '.nt-amount .val{font-size:34px;font-weight:800;line-height:1.15;letter-spacing:-.5px}',
  '.nt-rate{font-family:"DIN Alternate",ui-monospace,"SF Mono",Menlo,monospace;font-size:11.5px;color:var(--nt-ink-4);letter-spacing:.3px}',
  '.nt-sub{margin-top:8px;font-size:13px;color:var(--nt-ink-2);letter-spacing:.4px}',
  '.nt-sub b{font-family:"DIN Alternate",ui-monospace,"SF Mono",Menlo,monospace;font-size:13.5px}',
  '.nt-bar{height:13px;margin-top:9px;border:1.8px solid var(--nt-line);border-radius:9px 11px 9px 12px/11px 9px 12px 9px;background:repeating-linear-gradient(45deg,rgba(var(--nt-line-rgb),.05) 0 5px,transparent 5px 10px);overflow:hidden}',
  '.nt-fill{height:100%;background-color:var(--nt-gold);background-image:repeating-linear-gradient(45deg,var(--nt-gold) 0 5px,var(--nt-gold-2) 5px 10px);transition:width .3s ease}',
  '.nt-barnote{display:flex;justify-content:space-between;margin-top:4px;font-family:"DIN Alternate",ui-monospace,"SF Mono",Menlo,monospace;font-size:11px;color:var(--nt-ink-4)}',
  '.nt-meta{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-top:12px;padding-top:11px;border-top:1.5px dashed rgba(var(--nt-line-rgb),.22);text-align:center}',
  '.nt-meta .k{display:block;font-size:11px;color:var(--nt-ink-4);letter-spacing:1.2px}',
  '.nt-meta .v{display:block;margin-top:2px;font-family:"DIN Alternate",ui-monospace,"SF Mono",Menlo,monospace;font-size:13.5px;font-weight:700;font-variant-numeric:tabular-nums}',
  '.nt-meta .cell+.cell{border-left:1px dashed rgba(var(--nt-line-rgb),.14)}',
  '.nt-dot-title{display:block;margin:12px 0 6px;font-size:11px;color:var(--nt-ink-4);letter-spacing:1.6px}',
  '.nt-dots{display:flex;flex-wrap:wrap;gap:4px}',
  '.nt-day{width:14px;height:14px;border:1.4px solid rgba(var(--nt-line-rgb),.42);border-radius:4px 5px 4px 6px/5px 4px 6px 4px;background:var(--nt-paper)}',
  '.nt-day.done{background-color:var(--nt-green);background-image:repeating-linear-gradient(45deg,var(--nt-green) 0 3px,var(--nt-green-2) 3px 6px);border-color:rgba(var(--nt-line-rgb),.5)}',
  '.nt-day.today{background-color:var(--nt-gold);border-color:var(--nt-line);box-shadow:0 0 0 2px rgba(var(--nt-gold-rgb),.35)}',
  '.nt-day.pending{background:repeating-linear-gradient(45deg,rgba(var(--nt-line-rgb),.05) 0 3px,transparent 3px 6px);border-style:dashed}',
  /* 休息日：空心虚线，一眼能和工作日分开（不做成「没渲染」） */
  '.nt-day.rest{background:transparent;border-style:dashed;border-color:rgba(var(--nt-line-rgb),.26);opacity:.72}',
  /* 金额隐藏时的统一占位符：不显示任何真实数字 */
  '.nt-amount-hid .val{letter-spacing:3px;color:var(--nt-ink-8)}',
  '.nt-foot{margin-top:12px;padding-top:10px;border-top:1.5px dashed rgba(var(--nt-line-rgb),.22);display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11px;color:var(--nt-ink-4);letter-spacing:.3px;flex-wrap:wrap}',
  '.nt-foot-actions{display:flex;gap:5px;flex-wrap:wrap;padding:3px 2px 6px;max-width:100%}',
  '.nt-foot-actions .nt-btn{flex:auto}',
  '.nt-his-day.nt-pv{margin:0;font-size:12px}.nt-his-day h3,.nt-his-day p{margin:4px 0}.nt-his-day ul{padding-left:15px}',
  '.nt-his-day .nt-day-collapse{float:right}.nt-his-table [aria-expanded=true]{background:var(--nt-gold);color:#332F2A}',
  '.nt-display{margin-top:12px;padding-top:12px;border-top:1.5px dashed rgba(var(--nt-line-rgb),.22)}',

  /* ---------- 今日时间轴（只读） ----------
     一条带刻度感的横条：实心斜纹＝工作区间，淡蓝斜纹＝午休区间，
     红针＝当前时间。节点标签只放决定阅读的三处（上班 / 午休 / 下班），
     窄屏先压掉「上班·下班」这类说明字，时间数字永远保留。 */
  '.nt-tl{margin-top:12px;padding-top:11px;border-top:1.5px dashed rgba(var(--nt-line-rgb),.22)}',
  '.nt-tl-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin-bottom:8px}',
  '.nt-tl-title{flex:0 0 auto;font-size:11px;color:var(--nt-ink-4);letter-spacing:1.6px}',
  '.nt-tl-state{flex:0 1 auto;min-width:0;font-size:11px;color:var(--nt-ink-3);text-align:right;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
  '.nt-tl-track{position:relative;height:12px;border:1.6px solid rgba(var(--nt-line-rgb),.6);border-radius:7px 9px 7px 10px/9px 7px 10px 7px;background:var(--nt-paper);overflow:hidden}',
  '.nt-tl-seg{position:absolute;top:0;bottom:0}',
  '.nt-tl-seg.work{background-color:var(--nt-green);background-image:repeating-linear-gradient(45deg,var(--nt-green) 0 5px,var(--nt-green-2) 5px 10px)}',
  '.nt-tl-seg.rest{background-color:rgba(var(--nt-blue-rgb),.26);background-image:repeating-linear-gradient(45deg,rgba(var(--nt-blue-rgb),.36) 0 4px,rgba(var(--nt-blue-rgb),.14) 4px 8px)}',
  '.nt-tl-now{position:absolute;top:-3px;bottom:-3px;width:2px;margin-left:-1px;background:var(--nt-red);border-radius:1px;box-shadow:0 0 0 1.5px rgba(var(--nt-red-rgb),.2)}',
  '.nt-tl-labels{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;margin-top:5px}',
  '.nt-tl-lbl{display:flex;flex-direction:column;min-width:0;font-size:10.5px;color:var(--nt-ink-4)}',
  '.nt-tl-lbl b{font-family:"DIN Alternate",ui-monospace,"SF Mono",Menlo,monospace;font-size:11.5px;font-weight:700;color:var(--nt-ink-2);letter-spacing:0}',
  '.nt-tl-lbl i{font-style:normal;font-size:10px;color:var(--nt-ink-5);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
  '.nt-tl-lbl.mid{align-items:center;text-align:center}',
  '.nt-tl-lbl.end{align-items:flex-end;text-align:right}',
  '.nt-tl-prog{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin-top:6px;font-family:"DIN Alternate",ui-monospace,"SF Mono",Menlo,monospace;font-size:11px;color:var(--nt-ink-3)}',
  '.nt-tl-prog>span:first-child{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
  '.nt-tl-pct{flex:0 0 auto;font-weight:700;color:var(--nt-ink-2)}',
  '.nt-tl-known{display:flex;flex-wrap:wrap;gap:12px;font-family:"DIN Alternate",ui-monospace,"SF Mono",Menlo,monospace;font-size:11.5px;color:var(--nt-ink-2)}',

  /* 超时状态：持续显示，不弹窗 —— 只说「现在比计划下班时间晚了多久」 */
  '.nt-ot{display:flex;align-items:center;gap:6px;margin-top:10px;padding:5px 9px;font-size:11.5px;line-height:1.45;color:var(--nt-red-ink);background:rgba(var(--nt-red-rgb),.1);border:1.3px dashed rgba(var(--nt-red-rgb),.45);border-radius:9px 11px 9px 12px/11px 9px 12px 9px}',
  '.nt-ot b{font-family:"DIN Alternate",ui-monospace,"SF Mono",Menlo,monospace;font-weight:700}',

  /* 下班保护设置区 */
  '.nt-note{margin:2px 0 8px;font-size:10.5px;line-height:1.55;color:var(--nt-ink-5)}',

  /* 提醒条：浮在胶囊上方，自带关闭按钮；三层 z-index 低于宿主自己的 dialog */
  '.nt-reminder{position:fixed;right:16px;bottom:max(var(--nt-overlay-bottom,12px),env(safe-area-inset-bottom,0px));z-index:32;display:flex;align-items:center;gap:8px;box-sizing:border-box;max-width:320px;max-height:calc(100vh - 24px - env(safe-area-inset-bottom,0px));overflow:auto;padding:7px 9px 8px 11px;font-family:"Kaiti SC","Songti SC",system-ui,sans-serif;font-size:12.5px;line-height:1.45;color:var(--nt-ink);background-color:var(--nt-reminder-bg);background-image:repeating-linear-gradient(to bottom,transparent 0 14px,rgba(var(--nt-rule-rgb),.16) 14px 15px);border:1.6px solid var(--nt-line);border-radius:12px 15px 11px 16px/14px 11px 16px 12px;box-shadow:3px 4px 0 rgba(var(--nt-shadow-rgb),.14),0 14px 30px -14px rgba(var(--nt-shadow-rgb),.4);animation:nt-rem .18s ease-out}',
  '@keyframes nt-rem{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}',
  '.nt-reminder-dot{flex:0 0 auto;width:7px;height:7px;border-radius:50%;background:var(--nt-red)}',
  '.nt-reminder-text{flex:1 1 auto;min-width:0}',
  '.nt-reminder-x{flex:0 0 auto;padding:0 3px;font-family:inherit;font-size:15px;line-height:1;color:var(--nt-ink-4);background:none;border:0;cursor:pointer}',
  '.nt-reminder-x:hover{color:var(--nt-ink)}',
  '.nt-reminder-x:focus-visible{outline:2px solid var(--nt-focus);outline-offset:1px}',

  /* buttons */
  '.nt-btn{font-family:inherit;font-size:12.5px;letter-spacing:1.2px;padding:3px 13px;cursor:pointer;color:var(--nt-ink);background:rgba(var(--nt-card-rgb),.7);border:1.6px solid var(--nt-line);border-radius:10px 13px 9px 14px/13px 9px 14px 10px;box-shadow:2px 2px 0 rgba(var(--nt-shadow-rgb),.14);transition:transform .12s ease,box-shadow .12s ease;white-space:nowrap}',
  '.nt-btn:hover{transform:translate(-1px,-1px);box-shadow:3px 3px 0 rgba(var(--nt-shadow-rgb),.16)}',
  '.nt-btn:active{transform:translate(1px,1px);box-shadow:1px 1px 0 rgba(var(--nt-shadow-rgb),.18)}',
  '.nt-btn.primary{background:var(--nt-gold)}',

  /* form */
  '.nt-form{margin-top:12px;padding-top:12px;border-top:1.5px dashed rgba(var(--nt-line-rgb),.22)}',
  '.nt-field{display:flex;flex-direction:column;gap:3px;min-width:0}',
  '.nt-field label{font-size:11px;color:var(--nt-ink-3);letter-spacing:1.1px}',
  '.nt-field input{width:100%;font-family:"DIN Alternate",ui-monospace,"SF Mono",Menlo,monospace;font-size:13px;color:var(--nt-ink);background:var(--nt-input-bg);border:1.4px solid rgba(var(--nt-line-rgb),.5);border-radius:7px 9px 7px 10px/9px 7px 10px 7px;padding:4px 8px;outline:none}',
  '.nt-field input:focus{border-color:var(--nt-blue);box-shadow:0 0 0 2.5px rgba(var(--nt-blue-rgb),.14)}',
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
  '.nt-row2{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px}',
  '.nt-hint{font-size:10.5px;color:var(--nt-ink-5)}',
  '.nt-err{min-height:15px;font-size:11.5px;color:var(--nt-red-ink);letter-spacing:.5px;margin-bottom:4px}',
  '.nt-actions{display:flex;gap:8px;justify-content:flex-end}',

  /* ---- 设置分区（基础设置 / 显示偏好 / 下班保护） ---- */
  '.nt-sect{margin-top:12px;padding-top:11px;border-top:1.5px dashed rgba(var(--nt-line-rgb),.2)}',
  '.nt-sect:first-child{margin-top:2px;padding-top:0;border-top:0}',
  '.nt-sect-head{display:flex;align-items:baseline;gap:7px;flex-wrap:wrap}',
  '.nt-sect-title{font-size:13px;letter-spacing:1.4px;color:var(--nt-ink)}',
  '.nt-sect-flag{font-size:9px;letter-spacing:.4px;padding:1px 5px;border-radius:2px;white-space:nowrap;color:var(--nt-brown);background:rgba(var(--nt-gold-rgb),.22);border:1px solid rgba(var(--nt-gold-rgb),.55)}',
  '.nt-sect-note{margin:3px 0 8px;font-size:10.5px;line-height:1.55;color:var(--nt-ink-5)}',

  /* ---- 当月月历 ---- */
  '.nt-cal{display:grid;grid-template-columns:repeat(7,1fr);gap:3px;margin-top:7px}',
  '.nt-cal-wd{text-align:center;font-size:9px;color:var(--nt-ink-6);padding-bottom:1px}',
  '.nt-cal-d{position:relative;font-family:inherit;font-size:11px;line-height:1;padding:5px 0 6px;border-radius:2px;border:1px solid transparent;color:var(--nt-ink-3);background:rgba(var(--nt-card-rgb),.55);cursor:pointer;transition:transform .08s}',
  '.nt-cal-d:hover{transform:translateY(-1px)}',
  '.nt-cal-d.rest{color:var(--nt-ink-8);background:transparent;border-style:dashed;border-color:rgba(var(--nt-line-rgb),.18)}',
  '.nt-cal-d.work{color:var(--nt-ink);background:rgba(var(--nt-gold-rgb),.22);border-color:rgba(var(--nt-gold-rgb),.5)}',
  '.nt-cal-d.custom::after{content:"";position:absolute;left:50%;bottom:1.5px;width:3px;height:3px;margin-left:-1.5px;border-radius:50%;background:var(--nt-orange)}',
  '.nt-cal-d.today{box-shadow:inset 0 0 0 1.5px var(--nt-blue)}',
  '.nt-cal-d[aria-pressed="true"]{outline:2px solid var(--nt-blue);outline-offset:-1px}',
  '.nt-cal-d:focus-visible{outline:2px solid var(--nt-focus);outline-offset:-1px}',
  '.nt-config-conflict{padding:6px;border-radius:4px}',
  '.nt-config-conflict:focus{outline:2px solid var(--nt-focus);outline-offset:-2px}',
  '.nt-cal-d:focus-visible,.nt-btn:focus-visible,.nt-cal-btn:focus-visible,.nt-cal-heading:focus-visible{outline:2px solid var(--nt-blue);outline-offset:2px}',
  '.nt-modal.nt-setup{max-width:460px}',
  '.nt-basis[open]+.nt-estimate-note{display:none}',
  '.nt-basis .nt-pv-grid{margin-top:6px}',
  '.nt-basis .nt-pv-k,.nt-basis .nt-pv-v{white-space:normal}',
  '.nt-basis .nt-pv-v{flex-shrink:0;max-width:60%;overflow-wrap:anywhere;text-align:right}',
  '.nt-impact fieldset{min-width:0;margin:6px 0;padding:6px;border:1px solid var(--nt-line)}.nt-impact,.nt-config-conflict{overflow-wrap:anywhere}.nt-activity{flex-shrink:0}',
  '.nt-cal-bar{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:7px}',
  '.nt-cal-sel{font-size:10.5px;color:var(--nt-ink-3);margin-right:auto}',
  '.nt-cal-btn{font-family:inherit;font-size:10.5px;letter-spacing:.3px;padding:2px 7px;border-radius:2px;border:1px solid rgba(var(--nt-line-rgb),.26);background:rgba(var(--nt-card-rgb),.8);color:var(--nt-ink-2);cursor:pointer}',
  '.nt-cal-btn:hover{background:var(--nt-hover)}',
  '.nt-cal-btn[disabled]{opacity:.45;cursor:default}',
  '.nt-cal-legend{display:flex;gap:9px;flex-wrap:wrap;margin-top:6px;font-size:9.5px;color:var(--nt-ink-5)}',
  '.nt-cal-legend i{display:inline-block;width:8px;height:8px;margin-right:3px;border-radius:1px;vertical-align:-1px;border:1px solid rgba(var(--nt-line-rgb),.24)}',
  '.nt-cal-legend i.work{background:rgba(var(--nt-gold-rgb),.75);border-color:rgba(var(--nt-gold-rgb),.9)}',
  '.nt-cal-legend i.rest{background:transparent;border-style:dashed}',
  '.nt-cal-legend i.custom{background:var(--nt-orange);border-color:var(--nt-orange);border-radius:50%;width:5px;height:5px}',

  /* ---- 实时预览 ---- */
  '.nt-pv{margin-top:11px;padding:8px 9px 7px;border:1px dashed rgba(var(--nt-blue-rgb),.45);border-radius:3px;background:rgba(var(--nt-blue-rgb),.055)}',
  '.nt-pv-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:5px}',
  '.nt-pv-title{font-size:11.5px;letter-spacing:1.2px;color:var(--nt-blue-ink)}',
  '.nt-pv-badge{font-size:9px;letter-spacing:.3px;color:var(--nt-brown);background:rgba(var(--nt-gold-rgb),.22);border-radius:2px;padding:1px 4px;white-space:nowrap}',
  '.nt-pv-grid{display:grid;grid-template-columns:1fr 1fr;gap:4px 10px}',
  '.nt-pv-item{display:flex;justify-content:space-between;align-items:baseline;gap:6px;min-width:0;font-size:11px;color:var(--nt-ink-7)}',
  '.nt-pv-k{color:var(--nt-ink-5);white-space:nowrap}',
  '.nt-pv-v{font-family:"DIN Alternate",ui-monospace,"SF Mono",Menlo,monospace;color:var(--nt-ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
  '.nt-pv-warn{margin:0;font-size:10.5px;line-height:1.55;color:var(--nt-red-ink)}',

  /* ---- 遮罩弹窗（首次引导 / 未保存确认） ---- */
  '.nt-mask{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:18px;color:var(--nt-ink);background:var(--nt-scrim)}',
  '.nt-modal{width:100%;max-width:330px;max-height:86vh;overflow:auto;padding:15px 15px 12px;border-radius:3px;background:var(--nt-paper);border:1.5px solid var(--nt-line);box-shadow:5px 5px 0 rgba(var(--nt-shadow-rgb),.2);font-family:"Kaiti SC","Songti SC",system-ui,sans-serif}',
  '.nt-modal-title{display:block;font-size:14px;letter-spacing:1.4px;color:var(--nt-ink);margin-bottom:4px}',
  '.nt-modal-lead{margin:0 0 10px;font-size:11.5px;line-height:1.65;color:var(--nt-ink-3)}',
  '.nt-modal-foot{display:flex;gap:8px;justify-content:flex-end;margin-top:12px;flex-wrap:wrap}',

  /* ---- 首次引导 ---- */

  /* ---- 「示例数据」标记 ---- */
  '.nt-sample{font-size:9px;letter-spacing:.4px;padding:1px 5px;border-radius:2px;white-space:nowrap;min-width:0;overflow:hidden;text-overflow:ellipsis;color:var(--nt-orange-ink);background:rgba(var(--nt-orange-rgb),.14);border:1px solid rgba(var(--nt-orange-rgb),.38)}',
  /* ---- 轻提示 Toast ---- */
  /* 固定视口底部居中并 portal 到 body：胶囊隐藏、面板关闭时也照常可见。
     pointer-events:none 保证它永远不挡住输入框与主按钮。 */
  /* bottom 由两段变量相加：基础锚点 + 避让位移，两者都叠加 safe-area，
     保证在带手势条的设备上不贴住系统区域。 */
  '.nt-toast{position:fixed;left:50%;bottom:calc(max(var(--nt-overlay-bottom,12px),env(safe-area-inset-bottom,0px)) + var(--nt-toast-extra,0px));transform:translateX(-50%);z-index:2147483001;display:flex;align-items:center;gap:7px;max-width:min(92vw,420px);padding:8px 13px 9px;border-radius:9px;background:var(--nt-paper);color:var(--nt-ink);border:1.5px solid var(--nt-line);box-shadow:4px 4px 0 rgba(var(--nt-shadow-rgb),.16),0 16px 32px -18px rgba(var(--nt-shadow-rgb),.5);font-family:"Kaiti SC","Songti SC",system-ui,sans-serif;font-size:12.5px;line-height:1.45;pointer-events:none;animation:nt-toast-in .16s ease-out}',
  '.nt-toast-text{min-width:0;overflow-wrap:break-word}',
  '.nt-toast-dot{width:6px;height:6px;border-radius:50%;flex:0 0 auto;background:var(--nt-green)}',
  '.nt-toast.err{border-color:var(--nt-red)}',
  '.nt-toast.err .nt-toast-dot{background:var(--nt-red)}',
  '@keyframes nt-toast-in{from{opacity:0}to{opacity:1}}',

  /* 窄屏：浮层铺满可用宽度，跟着视口走，不再对齐胶囊 */
  '@media (max-width:620px){.nt-panel{left:12px;right:12px;width:auto;max-width:none}.nt-layer{padding:12px}.nt-pointer{display:none}}',
  '@media (max-width:520px){.nt-panel{padding:13px 12px 11px}.nt-amount .val{font-size:28px}.nt-row2{grid-template-columns:1fr 1fr}}',
  /* 时间轴与提醒条的窄屏降级（必须排在所有基础规则之后，否则会被覆盖）：
     ≤520px 提醒条铺满宽度；≤440px 先压掉「上班 / 午休 / 下班」这类说明字，
     节点时间与当前状态仍然保留 —— 这两样是可辨识性的下限，不参与降级。 */
  '@media (max-width:520px){.nt-reminder{left:12px;right:12px;max-width:none}}',
  '@media (max-width:440px){.nt-tl-lbl i{display:none}.nt-tl-lbl b{font-size:11px}.nt-tl-prog{font-size:10.5px}}',
  '@media (max-width:300px){.nt-tl-prog>span:first-child{white-space:normal}.nt-tl-known{gap:8px}}',
  '@media (max-width:420px){.nt-pv-grid{grid-template-columns:1fr}.nt-cal{gap:2px}.nt-cal-d{font-size:10px;padding:4px 0 5px}}',
  '@media (max-width:480px){.nt-toast{max-width:min(94vw,340px);font-size:12px}}',
  '@media (prefers-reduced-motion:reduce){.nt-reminder{animation:none}.nt-cal-d{transition:none}.nt-toast{animation:none;transition:none}}',
  '.nt-roster,.nt-roster-advanced,.nt-roster-intervals{display:grid;gap:8px;min-width:0}',
  '.nt-roster-advanced:not([open]){display:block}',
  '.nt-roster-row,.nt-roster-week{display:flex;gap:8px;align-items:center;flex-wrap:wrap;min-width:0}',
  '.nt-roster-intervals,.nt-roster-segment,.nt-roster-week{margin:0;padding:8px;border:1px solid var(--nt-line);border-radius:8px;min-width:0}',
  '.nt-roster input:not([type=checkbox]),.nt-roster select,.nt-roster-segment input:not([type=checkbox]){max-width:100%;color:var(--nt-ink);background:var(--nt-input-bg);border:1px solid var(--nt-line);border-radius:6px}',
  '.nt-roster-intervals button,.nt-roster button{justify-self:start}',
  '.nt-roster-day-mark{display:block;font-size:8px;line-height:1;pointer-events:none}',
  '.nt-row2[hidden]{display:none}',
  '.nt-his,.nt-his-fields{display:grid;gap:8px;min-width:0}',
  '.nt-his button,.nt-his-fields button{justify-self:start}',
  '.nt-his-table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:11px;overflow-wrap:anywhere}',
  '.nt-his-table th,.nt-his-table td{padding:4px 3px;text-align:left;border-bottom:1px solid var(--nt-line);vertical-align:top}',
  '.nt-his-table .nt-cal-btn{min-width:0;max-width:100%;padding:2px 4px}',
  '.nt-his-fields label{display:flex;align-items:center;flex-wrap:wrap;gap:4px}',
  '.nt-his-fields input{min-width:0;max-width:100%;color:var(--nt-ink);background:var(--nt-input-bg)}',
  '@media (max-width:420px){.nt-head .nt-stamp{max-width:100%;transform:none}.nt-panel .nt-actions{justify-content:flex-start}.nt-panel .nt-btn{letter-spacing:.4px;padding:5px 8px}.nt-his{grid-template-columns:minmax(0,1fr)}.nt-roster label,.nt-his-fields label,.nt-cal-btn{min-width:0;max-width:100%;overflow-wrap:anywhere}}',
  '.nt-his-record{margin-bottom:8px;overflow-wrap:anywhere}',
  '@media (max-width:420px){.nt-panel .nt-head{flex-wrap:nowrap;gap:4px}.nt-head .nt-title{font-size:13px;letter-spacing:.4px;overflow-wrap:anywhere}.nt-head .nt-stamp{padding:3px 5px;letter-spacing:.2px;flex:0 1 auto;overflow-wrap:anywhere}.nt-panel .nt-head .nt-btn{padding:4px 6px}.nt-panel .nt-back{flex:none}}',
  '@media (max-height:500px){.nt-panel{padding:9px 10px}.nt-head{padding-bottom:3px}.nt-body .nt-sect-note{margin:2px 0 4px}.nt-save-bar{padding-top:4px}}',
].join('\n')

export function installStyles(document) {
  if (!document) { return function () {} }
  const element = document.createElement('style')
  element.setAttribute('data-dsh-niuma-timer', '')
  element.textContent = CSS
  document.head.appendChild(element)
  return function () { element.remove() }
}
