import JSZip from 'jszip';
import { createIcons, icons } from 'lucide';
import './styles.css';

type WidgetKind = 'window' | 'panel' | 'button' | 'text' | 'input' | 'checkbox' | 'slider' | 'custom';
type FileKind = 'folder' | 'source' | 'header' | 'asset' | 'other';

type Widget = {
  id: string;
  kind: WidgetKind;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  visible: boolean;
  file: string;
  sourceCall?: string;
  sourceLine?: number;
};

type ProjectFile = {
  path: string;
  kind: FileKind;
  size: number;
  content?: string;
  data?: Blob;
};

type HistorySnapshot = Widget[];

type AppState = {
  projectName: string;
  imported: boolean;
  sourceLabel: string;
  files: ProjectFile[];
  widgets: Widget[];
  selectedId: string;
  activeFile: string;
  history: HistorySnapshot[];
  future: HistorySnapshot[];
  notice: string;
  zoom: number;
  showGrid: boolean;
  snap: boolean;
  leftView: 'files' | 'layers';
};

declare global {
  interface Window {
    imguiStudioDesktop?: { saveLayout: (layout: unknown) => Promise<boolean> };
  }
}

const colors: Record<WidgetKind, string> = {
  window: '#7c5cff',
  panel: '#2f9fdb',
  button: '#ff9f43',
  text: '#89a1b8',
  input: '#42d392',
  checkbox: '#db6dea',
  slider: '#ef657a',
  custom: '#f0b35a',
};

const demoWidgets: Widget[] = [
  { id: 'window-main', kind: 'window', label: 'Inspector Dashboard', x: 26, y: 24, w: 700, h: 448, color: colors.window, visible: true, file: 'src/ui/main.cpp' },
  { id: 'panel-sidebar', kind: 'panel', label: 'Navigation', x: 48, y: 82, w: 178, h: 346, color: colors.panel, visible: true, file: 'src/ui/main.cpp' },
  { id: 'text-title', kind: 'text', label: 'CONTROL CENTER', x: 70, y: 110, w: 138, h: 20, color: colors.text, visible: true, file: 'src/ui/main.cpp' },
  { id: 'button-overview', kind: 'button', label: 'Overview', x: 68, y: 153, w: 138, h: 34, color: colors.button, visible: true, file: 'src/ui/main.cpp' },
  { id: 'button-widgets', kind: 'button', label: 'Widgets', x: 68, y: 197, w: 138, h: 34, color: colors.button, visible: true, file: 'src/ui/main.cpp' },
  { id: 'button-settings', kind: 'button', label: 'Settings', x: 68, y: 241, w: 138, h: 34, color: colors.button, visible: true, file: 'src/ui/main.cpp' },
  { id: 'panel-preview', kind: 'panel', label: 'Preview surface', x: 250, y: 82, w: 450, h: 346, color: colors.panel, visible: true, file: 'src/ui/main.cpp' },
  { id: 'text-status', kind: 'text', label: 'SYSTEM STATUS', x: 278, y: 110, w: 170, h: 20, color: colors.text, visible: true, file: 'src/ui/main.cpp' },
  { id: 'input-search', kind: 'input', label: 'Search components...', x: 278, y: 149, w: 260, h: 34, color: colors.input, visible: true, file: 'src/ui/main.cpp' },
  { id: 'checkbox-live', kind: 'checkbox', label: 'Live preview', x: 278, y: 206, w: 154, h: 24, color: colors.checkbox, visible: true, file: 'src/ui/main.cpp' },
  { id: 'slider-opacity', kind: 'slider', label: 'Opacity', x: 278, y: 252, w: 300, h: 34, color: colors.slider, visible: true, file: 'src/ui/main.cpp' },
  { id: 'button-apply', kind: 'button', label: 'Apply changes', x: 278, y: 340, w: 154, h: 34, color: colors.button, visible: true, file: 'src/ui/main.cpp' },
];

const state: AppState = {
  projectName: 'imgui-dashboard',
  imported: false,
  sourceLabel: 'Demo workspace',
  files: [
    { path: 'src', kind: 'folder', size: 0 },
    { path: 'src/ui', kind: 'folder', size: 0 },
    { path: 'src/ui/main.cpp', kind: 'source', size: 6842, content: '// ImGui demo workspace' },
    { path: 'src/ui/theme.h', kind: 'header', size: 2140, content: '// Theme tokens' },
    { path: 'assets', kind: 'folder', size: 0 },
    { path: 'assets/Inter-Regular.ttf', kind: 'asset', size: 192320 },
    { path: 'CMakeLists.txt', kind: 'other', size: 981 },
  ],
  widgets: structuredClone(demoWidgets),
  selectedId: 'panel-preview',
  activeFile: 'src/ui/main.cpp',
  history: [],
  future: [],
  notice: 'Demo workspace carregado',
  zoom: 1,
  showGrid: true,
  snap: true,
  leftView: 'layers',
};

const app = document.querySelector<HTMLDivElement>('#app')!;
let nativeSyncTimer: number | undefined;
let lastNativeLayout = '';
const zipInput = document.createElement('input');
zipInput.type = 'file';
zipInput.accept = '.zip,application/zip';
zipInput.hidden = true;
const folderInput = document.createElement('input');
folderInput.type = 'file';
folderInput.multiple = true;
(folderInput as HTMLInputElement & { webkitdirectory?: boolean }).webkitdirectory = true;
folderInput.hidden = true;
document.body.append(zipInput, folderInput);

const esc = (value: string) => value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[char] ?? char));
const icon = (name: string, size = 16) => `<i data-lucide="${name}" width="${size}" height="${size}"></i>`;
const formatBytes = (bytes: number) => bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
const labelForKind = (kind: WidgetKind) => ({ window: 'Window', panel: 'Child panel', button: 'Button', text: 'Text', input: 'Input', checkbox: 'Checkbox', slider: 'Slider', custom: 'Custom control' }[kind]);
const fileIcon = (file: ProjectFile) => file.kind === 'folder' ? 'folder' : file.kind === 'source' ? 'file-code-2' : file.kind === 'header' ? 'file-cog' : file.kind === 'asset' ? 'image' : 'file-text';

function syncNativeLayout() {
  if (!window.imguiStudioDesktop) return;
  const layout = JSON.stringify({ project: state.projectName, widgets: state.widgets, updatedAt: new Date().toISOString() });
  if (layout === lastNativeLayout) return;
  lastNativeLayout = layout;
  window.clearTimeout(nativeSyncTimer);
  nativeSyncTimer = window.setTimeout(() => {
    window.imguiStudioDesktop?.saveLayout(JSON.parse(layout)).catch(() => {});
  }, 180);
}

function snapshot() {
  return structuredClone(state.widgets);
}

function commit(next: Widget[] | (() => void)) {
  state.history.push(snapshot());
  if (state.history.length > 40) state.history.shift();
  if (typeof next === 'function') next(); else state.widgets = next;
  state.future = [];
  render();
}

function undo() {
  const previous = state.history.pop();
  if (!previous) return;
  state.future.push(snapshot());
  state.widgets = previous;
  state.selectedId = state.widgets[0]?.id ?? '';
  state.notice = 'Alteração desfeita';
  render();
}

function redo() {
  const next = state.future.pop();
  if (!next) return;
  state.history.push(snapshot());
  state.widgets = next;
  state.selectedId = state.widgets[0]?.id ?? '';
  state.notice = 'Alteração refeita';
  render();
}

function widgetById(id = state.selectedId) {
  return state.widgets.find((widget) => widget.id === id);
}

function shouldAnalyzeFile(path: string) {
  const normalized = path.toLowerCase().replace(/\\/g, '/');
  if (normalized.includes('/x64/') || normalized.includes('/debug/') || normalized.includes('/release/') || normalized.includes('/build/') || normalized.includes('/.vs/')) return false;
  if (normalized.includes('/freetype/') || normalized.includes('/curl/') || normalized.includes('/imgui/')) return false;
  if (normalized.includes('/includes/imgui/files/') || normalized.endsWith('/imgui.cpp') || normalized.endsWith('/imgui_demo.cpp') || normalized.endsWith('/imgui_widgets.cpp')) return false;
  return true;
}

function uiFilePriority(path: string) {
  const normalized = path.toLowerCase().replace(/\\/g, '/');
  if (normalized.endsWith('/gui.cpp')) return 0;
  if (normalized.includes('/gui/pages/visuals')) return 1;
  if (normalized.includes('/gui/pages/settings')) return 2;
  if (normalized.includes('/gui/pages/combat')) return 3;
  if (normalized.includes('/gui/pages/')) return 4;
  return 5;
}

function prioritizeWidgets(widgets: Widget[]) {
  return widgets.sort((a, b) => uiFilePriority(a.file) - uiFilePriority(b.file));
}

function parseImGui(content: string, file: string): Widget[] {
  const found: Widget[] = [];
  const cursor = { x: 24, y: 72, lineHeight: 34, sameLine: false };
  const stack: string[] = [];
  const ignored = new Set(['End', 'EndChild', 'PopStyleColor', 'PopStyleVar', 'PopFont', 'PushStyleColor', 'PushStyleVar', 'PushFont', 'SetCursorPos', 'SetCursorPosX', 'SetCursorPosY', 'SameLine', 'Spacing', 'Separator', 'Dummy', 'SetNextItemWidth']);
  const cleanArg = (value: string) => value.replace(/\\n/g, ' ').replace(/\s+/g, ' ').trim();
  const firstString = (args: string) => {
    const direct = args.match(/(?:xorstr\s*\(\s*)?["']([^"']*)["']/);
    return direct?.[1] ?? '';
  };
  const classify = (call: string): WidgetKind => {
    if (call === 'Begin' || call === 'BeginPopup' || call === 'BeginPopupModal') return 'window';
    if (call.startsWith('BeginChild') || call === 'BeginGroup' || call === 'BeginTable' || call === 'BeginTabBar' || call === 'BeginTabItem') return 'panel';
    if (call === 'CheckBox' || call === 'Checkbox' || call.startsWith('RadioButton')) return 'checkbox';
    if (call.startsWith('Slider') || call.startsWith('Drag') || call.startsWith('InputScalarN')) return 'slider';
    if (call.startsWith('Input') || call.startsWith('ColorEdit') || call.startsWith('ColorPicker') || call === 'Combo' || call === 'Keybind') return 'input';
    if (call.startsWith('Text') || call === 'LabelText' || call === 'BulletText' || call === 'SeparatorText') return 'text';
    if (call === 'BeginMenu' || call === 'MenuItem' || call === 'Selectable' || call === 'TabItemButton' || call === 'Tab') return 'button';
    if (call === 'Button' || call.startsWith('SmallButton') || call.startsWith('ArrowButton') || call.startsWith('InvisibleButton')) return 'button';
    return 'custom';
  };
  const add = (kind: WidgetKind, rawLabel: string, sourceCall: string, sourceLine: number, explicitX?: number, explicitY?: number) => {
    const cleanLabel = cleanArg(rawLabel);
    const label = cleanLabel.startsWith('##') ? `Color · ${cleanLabel.slice(2)}` : cleanLabel || `${sourceCall} component`;
    const duplicate = found.find((item) => item.sourceCall === sourceCall && item.label === label && item.sourceLine === sourceLine);
    if (duplicate) return duplicate;
    const accent = sourceCall === 'TextColored' ? '#68d979' : sourceCall.startsWith('Color') ? '#7e8792' : colors[kind];
    const item = { id: `${kind}-${found.length}-${Math.random().toString(36).slice(2, 6)}`, kind, label: label.slice(0, 64), x: explicitX ?? cursor.x, y: explicitY ?? cursor.y, w: kind === 'window' ? 820 : kind === 'panel' ? 330 : kind === 'text' ? 220 : kind === 'slider' ? 250 : 164, h: kind === 'window' ? 470 : kind === 'panel' ? 180 : kind === 'text' ? 22 : 30, color: accent, visible: true, file, sourceCall, sourceLine };
    found.push(item);
    if (kind !== 'window' && kind !== 'panel') cursor.y += item.h + (cursor.sameLine ? 0 : 6);
    cursor.sameLine = false;
    return item;
  };
  // Captures namespaced ImGui/Custom calls and any project wrapper with a UI-like name.
  const callPattern = /(?:\b(?:ImGui|Custom|UI|Gui|Widgets?)::)?([A-Za-z_]\w*)\s*\(([^;{}()]*(?:\([^;{}()]*\)[^;{}()]*)*)\)/g;
  for (const match of content.matchAll(callPattern)) {
    const call = match[1];
    const args = match[2] ?? '';
    if (ignored.has(call) || (!match[0].includes('ImGui::') && !match[0].includes('Custom::') && !/^(Begin|End|Button|Check|Slider|Input|Color|Text|Tab|Combo|Keybind|Menu|Selectable|Radio|Drag|Image|Plot|Tree|Collaps|Table)/.test(call))) continue;
    const sourceLine = content.slice(0, match.index ?? 0).split('\n').length;
    if (call === 'SameLine') { cursor.sameLine = true; cursor.x += 176; continue; }
    const setPos = call === 'SetCursorPos' ? args.match(/([\d.]+)\s*,\s*([\d.]+)/) : null;
    if (setPos) { cursor.x = Number(setPos[1]); cursor.y = Number(setPos[2]); continue; }
    if (call === 'SetCursorPosX') { cursor.x = Number(args.match(/[\d.]+/)?.[0] ?? cursor.x); continue; }
    if (call === 'SetCursorPosY') { cursor.y = Number(args.match(/[\d.]+/)?.[0] ?? cursor.y); continue; }
    if (call === 'End' || call === 'EndChild') { stack.pop(); continue; }
    const kind = classify(call);
    const item = add(kind, firstString(args), call, sourceLine);
    if (kind === 'window' || kind === 'panel') stack.push(item.id);
  }
  return found;
}

function analyzeCurrentProject() {
  const parsedWidgets: Widget[] = [];
  for (const file of state.files) {
    if ((file.kind === 'source' || file.kind === 'header') && file.content && shouldAnalyzeFile(file.path)) parsedWidgets.push(...parseImGui(file.content, file.path));
  }
  state.widgets = prioritizeWidgets(parsedWidgets).slice(0, 72);
  state.selectedId = state.widgets[0]?.id ?? '';
  state.history = [];
  state.future = [];
}

async function importZip(file: File) {
  state.notice = 'Lendo arquivo ZIP…';
  render();
  try {
    const zip = await JSZip.loadAsync(file);
    const entries = Object.values(zip.files).filter((entry) => !entry.dir);
    const files: ProjectFile[] = [];
    const parsedWidgets: Widget[] = [];
    for (const entry of entries) {
      const path = entry.name.replace(/^\.?\//, '');
      const ext = path.split('.').pop()?.toLowerCase() ?? '';
      const kind: FileKind = ['cpp', 'cc', 'cxx', 'c'].includes(ext) ? 'source' : ['h', 'hpp', 'hh'].includes(ext) ? 'header' : ['png', 'jpg', 'jpeg', 'ttf', 'otf', 'svg'].includes(ext) ? 'asset' : 'other';
      const blob = await entry.async('blob');
      const item: ProjectFile = { path, kind, size: blob.size, data: blob };
      if ((kind === 'source' || kind === 'header') && shouldAnalyzeFile(path)) {
        const content = await entry.async('text');
        item.content = content;
        parsedWidgets.push(...parseImGui(content, path));
      }
      files.push(item);
    }
    const folders = new Set<string>();
    files.forEach((file) => {
      const parts = file.path.split('/');
      parts.pop();
      for (let i = 1; i <= parts.length; i += 1) folders.add(parts.slice(0, i).join('/'));
    });
    state.files = [...Array.from(folders).map((path) => ({ path, kind: 'folder' as FileKind, size: 0 })), ...files].sort((a, b) => a.path.localeCompare(b.path));
    state.widgets = prioritizeWidgets(parsedWidgets).slice(0, 72);
    state.projectName = file.name.replace(/\.zip$/i, '') || 'imgui-project';
    state.sourceLabel = file.name;
    state.imported = true;
    state.activeFile = files.find((item) => (item.kind === 'source' || item.kind === 'header') && shouldAnalyzeFile(item.path))?.path ?? files[0]?.path ?? '';
    state.selectedId = state.widgets[0]?.id ?? '';
    state.history = [];
    state.future = [];
    state.notice = `${files.length} arquivos analisados · ${state.widgets.length} componentes encontrados`;
    render();
  } catch (error) {
    state.notice = 'Não foi possível ler este ZIP. Tente um arquivo válido.';
    render();
    console.error(error);
  }
}

async function importFolder(fileList: FileList) {
  const files: ProjectFile[] = [];
  const parsedWidgets: Widget[] = [];
  for (const file of Array.from(fileList)) {
    const path = file.webkitRelativePath || file.name;
    const ext = path.split('.').pop()?.toLowerCase() ?? '';
    const kind: FileKind = ['cpp', 'cc', 'cxx', 'c'].includes(ext) ? 'source' : ['h', 'hpp', 'hh'].includes(ext) ? 'header' : ['png', 'jpg', 'jpeg', 'ttf', 'otf', 'svg'].includes(ext) ? 'asset' : 'other';
    const item: ProjectFile = { path, kind, size: file.size, data: file };
    if ((kind === 'source' || kind === 'header') && shouldAnalyzeFile(path)) {
      item.content = await file.text();
      parsedWidgets.push(...parseImGui(item.content, path));
    }
    files.push(item);
  }
  const root = files[0]?.path.split('/')[0] ?? 'imgui-project';
  const folders = new Set<string>();
  files.forEach((file) => {
    const parts = file.path.split('/');
    parts.pop();
    for (let i = 1; i <= parts.length; i += 1) folders.add(parts.slice(0, i).join('/'));
  });
  state.files = [...Array.from(folders).map((path) => ({ path, kind: 'folder' as FileKind, size: 0 })), ...files].sort((a, b) => a.path.localeCompare(b.path));
  state.widgets = prioritizeWidgets(parsedWidgets).slice(0, 72);
  state.projectName = root;
  state.sourceLabel = `${root}/`;
  state.imported = true;
  state.activeFile = files.find((item) => (item.kind === 'source' || item.kind === 'header') && shouldAnalyzeFile(item.path))?.path ?? files[0]?.path ?? '';
  state.selectedId = state.widgets[0]?.id ?? '';
  state.history = [];
  state.future = [];
  state.notice = `${files.length} arquivos analisados · ${state.widgets.length} componentes encontrados`;
  render();
}

function renderFileTree() {
  const files = state.files.slice(0, 80);
  return files.map((file) => `<button class="tree-row ${file.path === state.activeFile ? 'is-active' : ''} ${file.kind === 'folder' ? 'is-folder' : ''}" data-file="${esc(file.path)}" title="${esc(file.path)}">
    <span class="tree-indent" style="--depth:${Math.max(0, file.path.split('/').length - 1)}"></span>${icon(fileIcon(file), 15)}<span class="tree-label">${esc(file.path.split('/').pop() || file.path)}</span>${file.kind !== 'folder' ? `<span class="tree-size">${formatBytes(file.size)}</span>` : '<span class="tree-chevron">›</span>'}
  </button>`).join('');
}

function renderLayerTree() {
  return state.widgets.slice().reverse().map((widget) => `<button class="layer-row ${widget.id === state.selectedId ? 'is-active' : ''}" data-layer-id="${widget.id}" title="${esc(widget.label)}">
    <span class="layer-icon layer-${widget.kind}">${icon(widget.kind === 'window' ? 'square' : widget.kind === 'panel' ? 'layout-panel-top' : widget.kind === 'text' ? 'type' : widget.kind === 'button' ? 'mouse-pointer-2' : widget.kind === 'checkbox' ? 'check-square-2' : widget.kind === 'slider' ? 'sliders-horizontal' : widget.kind === 'custom' ? 'component' : 'form-input', 13)}</span><span class="layer-label">${esc(widget.label)}</span><span class="layer-source">${widget.sourceLine ? `:${widget.sourceLine}` : ''}</span>${widget.visible ? '' : icon('eye-off', 12)}
  </button>`).join('');
}

function renderCanvas() {
  const zoom = state.zoom;
  const visibleWidgets = state.widgets.filter((widget) => widget.visible);
  return `<div class="canvas-shell ${state.showGrid ? 'show-grid' : ''}" style="--zoom:${zoom}">
    <div class="canvas-ruler ruler-top"><span>0</span><span>100</span><span>200</span><span>300</span><span>400</span><span>500</span><span>600</span><span>700</span><span>800</span></div>
    <div class="canvas-ruler ruler-left"><span>0</span><span>100</span><span>200</span><span>300</span><span>400</span></div>
    <div class="artboard" data-artboard style="width:${860 * zoom}px;height:${520 * zoom}px">
      <div class="artboard-inner" style="width:860px;height:520px;transform:scale(${zoom});transform-origin:top left">
        <div class="artboard-header"><span class="artboard-title">${esc(state.projectName)} · native ImGui preview</span><span class="artboard-metrics">${Math.round(860 * zoom)} × ${Math.round(520 * zoom)}</span></div>
        ${visibleWidgets.map((widget) => renderWidget(widget)).join('')}
        ${state.imported && state.widgets.length === 0 ? '<div class="canvas-empty-state"><span class="empty-canvas-icon">⌁</span><strong>No ImGui widgets detected</strong><span>Try another source file or run Refresh after editing the project.</span></div>' : ''}
      </div>
    </div>
    <div class="canvas-empty-note"><span class="live-dot"></span> Live preview · drag to reposition</div>
  </div>`;
}

function renderWidget(widget: Widget) {
  const selected = widget.id === state.selectedId;
  const dim = `left:${widget.x}px;top:${widget.y}px;width:${widget.w}px;height:${widget.h}px;--accent:${widget.color}`;
  const isTab = widget.sourceCall === 'Tab';
  const isActiveTab = isTab && widget.label === 'Vehicles';
  const isStatus = widget.sourceCall === 'TextColored';
  const content = widget.kind === 'window' ? `<span class="window-mark">⌘</span>${esc(widget.label)}<span class="widget-window-actions">— □ ×</span>`
    : widget.kind === 'panel' ? `<span class="panel-label">${esc(widget.label)}</span>`
      : widget.kind === 'button' ? `<span>${esc(widget.label)}</span>`
        : widget.kind === 'input' ? `<span class="placeholder">${esc(widget.label)}</span><span class="input-caret">⌕</span>`
          : widget.kind === 'checkbox' ? `<span class="check-box">✓</span><span>${esc(widget.label)}</span>`
          : widget.kind === 'slider' ? `<span class="slider-label">${esc(widget.label)}</span><span class="slider-track"><span class="slider-fill"></span><span class="slider-thumb"></span></span>`
            : `<span class="custom-mark">◇</span><span>${esc(widget.label)}</span>`;
  return `<div class="widget kind-${widget.kind} ${isTab ? 'is-tab' : ''} ${isActiveTab ? 'is-active-tab' : ''} ${isStatus ? 'is-status' : ''} ${selected ? 'is-selected' : ''}" data-widget-id="${widget.id}" style="${dim}" tabindex="0"><span class="widget-type">${labelForKind(widget.kind)}</span>${content}${selected ? '<span class="resize-handle" data-resize="true"></span>' : ''}</div>`;
}

function renderInspector() {
  const widget = widgetById();
  if (!widget) return `<div class="inspector-empty"><div class="empty-icon">${icon('mouse-pointer-2', 20)}</div><strong>Select an element</strong><span>Choose a component on the canvas to inspect its properties.</span></div>`;
  return `<div class="inspector-scroll">
    <div class="inspector-heading"><div><span class="eyebrow">SELECTED ELEMENT</span><h2>${esc(widget.label)}</h2></div><button class="icon-button danger" data-action="delete" title="Remover componente">${icon('trash-2', 16)}</button></div>
    <div class="type-badge"><span class="type-dot" style="background:${widget.color}"></span>${labelForKind(widget.kind)}<span class="type-source">${esc(widget.file.split('/').pop() || widget.file)}${widget.sourceLine ? `:${widget.sourceLine}` : ''}</span></div>
    <section class="property-section"><div class="section-title">Content <span class="section-hint">TXT</span></div><label class="field"><span>Label / text</span><input data-prop="label" value="${esc(widget.label)}" /></label><label class="toggle-row"><span>Visible in preview</span><input type="checkbox" data-prop="visible" ${widget.visible ? 'checked' : ''}/><span class="toggle-switch"></span></label></section>
    <section class="property-section"><div class="section-title">Transform <span class="section-hint">PX</span></div><div class="field-grid"><label class="field"><span>X position</span><input type="number" data-prop="x" value="${Math.round(widget.x)}" /></label><label class="field"><span>Y position</span><input type="number" data-prop="y" value="${Math.round(widget.y)}" /></label><label class="field"><span>Width</span><input type="number" data-prop="w" value="${Math.round(widget.w)}" min="20" /></label><label class="field"><span>Height</span><input type="number" data-prop="h" value="${Math.round(widget.h)}" min="16" /></label></div></section>
    <section class="property-section"><div class="section-title">Style</div><label class="color-field"><span>Accent color</span><input type="color" data-prop="color" value="${widget.color}" /><code>${widget.color.toUpperCase()}</code></label><label class="field"><span>ImGui ID</span><input value="##${widget.id.replace(/[^a-z0-9]/gi, '-') }" readonly /></label></section>
    <div class="property-footer"><span title="${esc(widget.sourceCall ? `${widget.sourceCall} · line ${widget.sourceLine ?? '—'}` : widget.file)}">${icon('file-code-2', 14)} ${esc(widget.sourceCall ? `${widget.sourceCall} · line ${widget.sourceLine ?? '—'}` : widget.file)}</span><button class="text-button" data-action="focus-file">Open source ${icon('arrow-up-right', 13)}</button></div>
  </div>`;
}

function render() {
  const selected = widgetById();
  app.innerHTML = `<div class="app-shell">
    <header class="topbar"><div class="brand"><div class="brand-mark">${icon('scan-line', 19)}</div><div><div class="brand-name">ImGui<span>Studio</span></div><div class="brand-subtitle">VISUAL UI EDITOR</div></div><span class="beta-pill">BETA</span></div><div class="topbar-center"><span class="project-path">${icon('folder-open', 14)} ${esc(state.projectName)}</span><span class="slash">/</span><span class="muted-path">${esc(state.activeFile || 'no file selected')}</span></div><div class="topbar-actions"><button class="ghost-button import-desktop-button" data-action="import-zip">${icon('file-archive', 15)} Importar ZIP</button><button class="ghost-button import-desktop-button" data-action="import-folder">${icon('folder-open', 15)} Importar pasta</button><span class="action-divider"></span><button class="icon-button ${state.history.length ? '' : 'is-muted'}" data-action="undo" title="Desfazer">${icon('undo-2', 16)}</button><button class="icon-button ${state.future.length ? '' : 'is-muted'}" data-action="redo" title="Refazer">${icon('redo-2', 16)}</button><span class="action-divider"></span><button class="ghost-button" data-action="save">${icon('save', 15)} Save</button><button class="ghost-button" data-action="export-cpp">${icon('code-2', 15)} Export C++</button><button class="primary-button" data-action="export">${icon('download', 15)} Export project</button></div></header>
    <main class="workspace">
      <aside class="sidebar file-sidebar"><div class="sidebar-top"><div><span class="eyebrow">WORKSPACE</span><h1>Project explorer</h1></div><button class="icon-button" data-action="more" title="Mais opções">${icon('ellipsis', 16)}</button></div><div class="import-card"><div class="import-card-icon">${icon('package-open', 20)}</div><div><strong>${state.imported ? 'Project imported' : 'Import Dear ImGui'}</strong><span>${state.imported ? esc(state.sourceLabel) : 'ZIP or folder · local only'}</span></div><button class="import-trigger" data-action="import-menu">${icon('plus', 15)}</button></div><div class="panel-switcher"><button class="${state.leftView === 'layers' ? 'is-active' : ''}" data-action="show-layers">${icon('layers-3', 13)} Layers <b>${state.widgets.length}</b></button><button class="${state.leftView === 'files' ? 'is-active' : ''}" data-action="show-files">${icon('folder-tree', 13)} Files <b>${state.files.filter((file) => file.kind !== 'folder').length}</b></button></div><div class="tree-toolbar"><span>${state.leftView === 'layers' ? 'LAYERS' : 'FILES'}</span><button data-action="${state.leftView === 'layers' ? 'refresh' : 'new-file'}" title="${state.leftView === 'layers' ? 'Reanalisar interface' : 'Novo arquivo'}">${icon(state.leftView === 'layers' ? 'refresh-cw' : 'file-plus-2', 14)}</button></div><div class="file-tree">${state.leftView === 'layers' ? renderLayerTree() : renderFileTree()}</div><div class="sidebar-bottom"><div class="compile-status"><span class="status-led"></span><div><strong>Editor ready</strong><span>${state.notice}</span></div><button data-action="refresh" title="Atualizar análise">${icon('refresh-cw', 14)}</button></div><div class="storage-note">${icon('shield-check', 13)} Files stay in your browser</div></div></aside>
      <section class="editor-area"><div class="editor-toolbar"><div class="breadcrumb"><span class="eyebrow">CANVAS</span><span class="crumb-dot">•</span><span>${esc(state.activeFile || 'main.cpp')}</span><span class="dirty-dot"></span></div><div class="canvas-tools"><button class="tool-button ${state.showGrid ? 'is-on' : ''}" data-action="grid">${icon('grid-2x2', 15)} Grid</button><button class="tool-button ${state.snap ? 'is-on' : ''}" data-action="snap">${icon('magnet', 15)} Snap</button><span class="tool-divider"></span><button class="icon-button" data-action="zoom-out" title="Diminuir zoom">${icon('minus', 15)}</button><span class="zoom-value">${Math.round(state.zoom * 100)}%</span><button class="icon-button" data-action="zoom-in" title="Aumentar zoom">${icon('plus', 15)}</button></div></div><div class="canvas-workspace">${renderCanvas()}</div><div class="editor-footer"><span>${icon('mouse-pointer-2', 13)} ${selected ? `Selected: <b>${esc(selected.label)}</b>` : 'Select an element'}</span><span><span class="live-dot"></span> AUTOSAVE ON</span></div></section>
      <aside class="sidebar inspector-sidebar"><div class="inspector-top"><span class="eyebrow">INSPECTOR</span><button class="icon-button" data-action="close-inspector" title="Fechar inspector">${icon('panel-right-close', 15)}</button></div>${renderInspector()}</aside>
    </main>
    <div class="toast ${state.notice ? 'show' : ''}"><span class="toast-icon">${icon('check', 13)}</span>${esc(state.notice)}</div>
    <div class="import-popover" data-import-popover><button data-action="import-zip">${icon('file-archive', 16)} Import .zip <span>⌘O</span></button><button data-action="import-folder">${icon('folder-open', 16)} Import folder <span>local</span></button><div class="popover-tip">Your project never leaves this browser.</div></div>
  </div>`;
  createIcons({ icons });
  bindEvents();
  syncNativeLayout();
}

function updateSelectedProperty(input: HTMLInputElement) {
  const widget = widgetById();
  if (!widget) return;
  const property = input.dataset.prop as keyof Widget | undefined;
  if (!property) return;
  const before = snapshot();
  if (property === 'visible') widget.visible = input.checked;
  else if (property === 'label') widget.label = input.value;
  else if (property === 'color') widget.color = input.value;
  else if (['x', 'y', 'w', 'h'].includes(property)) {
    const numericProperty = property as 'x' | 'y' | 'w' | 'h';
    widget[numericProperty] = Math.max(numericProperty === 'w' || numericProperty === 'h' ? 16 : -500, Number(input.value));
  }
  state.history.push(before);
  state.future = [];
  state.notice = 'Propriedade atualizada';
  render();
}

function bindCanvasInteractions() {
  document.querySelectorAll<HTMLElement>('[data-widget-id]').forEach((element) => {
    element.addEventListener('click', (event) => {
      event.stopPropagation();
      state.selectedId = element.dataset.widgetId ?? '';
      state.notice = '';
      render();
    });
    element.addEventListener('pointerdown', (event) => {
      event.stopPropagation();
      const widget = widgetById(element.dataset.widgetId);
      const artboard = document.querySelector<HTMLElement>('[data-artboard]');
      if (!widget || !artboard) return;
      state.selectedId = widget.id;
      const start = snapshot();
      const startX = event.clientX;
      const startY = event.clientY;
      const resize = (event.target as HTMLElement).dataset.resize === 'true';
      const scale = state.zoom;
      element.setPointerCapture(event.pointerId);
      const move = (moveEvent: PointerEvent) => {
        const dx = (moveEvent.clientX - startX) / scale;
        const dy = (moveEvent.clientY - startY) / scale;
        if (resize) {
          widget.w = Math.max(24, Math.round(start.find((item) => item.id === widget.id)!.w + dx));
          widget.h = Math.max(18, Math.round(start.find((item) => item.id === widget.id)!.h + dy));
        } else {
          const source = start.find((item) => item.id === widget.id)!;
          const snap = state.snap ? 8 : 1;
          widget.x = Math.round((source.x + dx) / snap) * snap;
          widget.y = Math.round((source.y + dy) / snap) * snap;
        }
        element.style.left = `${widget.x}px`;
        element.style.top = `${widget.y}px`;
        element.style.width = `${widget.w}px`;
        element.style.height = `${widget.h}px`;
        const pos = document.querySelector<HTMLElement>('[data-position-readout]');
        if (pos) pos.textContent = `${Math.round(widget.x)} × ${Math.round(widget.y)}`;
      };
      const end = () => {
        element.removeEventListener('pointermove', move);
        element.removeEventListener('pointerup', end);
        if (JSON.stringify(start) !== JSON.stringify(state.widgets)) {
          state.history.push(start);
          state.future = [];
          state.notice = resize ? 'Tamanho atualizado' : 'Componente movido';
        }
        render();
      };
      element.addEventListener('pointermove', move);
      element.addEventListener('pointerup', end, { once: true });
    });
  });
}

function bindEvents() {
  bindCanvasInteractions();
  document.querySelectorAll<HTMLElement>('[data-action]').forEach((element) => {
    element.addEventListener('click', (event) => {
      const action = element.dataset.action;
      if (action === 'undo') undo();
      if (action === 'redo') redo();
      if (action === 'import-menu') document.querySelector<HTMLElement>('[data-import-popover]')?.classList.toggle('show');
      if (action === 'import-zip') { zipInput.click(); document.querySelector<HTMLElement>('[data-import-popover]')?.classList.remove('show'); }
      if (action === 'import-folder') { folderInput.click(); document.querySelector<HTMLElement>('[data-import-popover]')?.classList.remove('show'); }
      if (action === 'grid') { state.showGrid = !state.showGrid; render(); }
      if (action === 'snap') { state.snap = !state.snap; render(); }
      if (action === 'zoom-in') { state.zoom = Math.min(1.2, Number((state.zoom + 0.1).toFixed(1))); render(); }
      if (action === 'zoom-out') { state.zoom = Math.max(0.7, Number((state.zoom - 0.1).toFixed(1))); render(); }
      if (action === 'show-layers') { state.leftView = 'layers'; render(); }
      if (action === 'show-files') { state.leftView = 'files'; render(); }
      if (action === 'delete') {
        const current = state.selectedId;
        commit(() => { state.widgets = state.widgets.filter((widget) => widget.id !== current); state.selectedId = state.widgets[0]?.id ?? ''; state.notice = 'Componente removido'; });
      }
      if (action === 'save') { state.notice = 'Layout salvo localmente'; render(); }
      if (action === 'refresh') { analyzeCurrentProject(); state.notice = `${state.widgets.length} componentes encontrados após a análise`; render(); }
      if (action === 'focus-file') { document.querySelector(`[data-file="${CSS.escape(widgetById()?.file ?? '')}"]`)?.scrollIntoView({ block: 'center' }); }
      if (action === 'export') exportProject();
      if (action === 'export-cpp') exportCpp();
      if (action === 'close-inspector') { state.selectedId = ''; render(); }
      if (action === 'more' || action === 'new-file') { state.notice = action === 'new-file' ? 'Novo arquivo será criado no próximo export' : 'Workspace options'; render(); }
      event.stopPropagation();
    });
  });
  document.querySelectorAll<HTMLInputElement>('[data-prop]').forEach((input) => {
    input.addEventListener(input.type === 'checkbox' || input.type === 'color' ? 'change' : 'change', () => updateSelectedProperty(input));
    if (input.dataset.prop === 'label') input.addEventListener('keydown', (event) => { if (event.key === 'Enter') updateSelectedProperty(input); });
  });
  document.querySelectorAll<HTMLElement>('[data-file]').forEach((element) => {
    element.addEventListener('click', () => {
      const path = element.dataset.file ?? '';
      const file = state.files.find((item) => item.path === path);
      if (!file || file.kind === 'folder') return;
      state.activeFile = path;
      const related = state.widgets.find((widget) => widget.file === path);
      if (related) state.selectedId = related.id;
      state.notice = `Arquivo aberto: ${path.split('/').pop()}`;
      render();
    });
  });
  document.querySelectorAll<HTMLElement>('[data-layer-id]').forEach((element) => {
    element.addEventListener('click', () => {
      state.selectedId = element.dataset.layerId ?? '';
      state.notice = 'Layer selecionada';
      render();
    });
  });
}

function cppString(value: string) {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, '\\n');
}

function cppId(value: string) {
  const id = value.replace(/[^a-zA-Z0-9_]/g, '_');
  return /^[0-9]/.test(id) ? `item_${id}` : id || 'item';
}

function exportCpp() {
  const visible = state.widgets.filter((widget) => widget.visible);
  const root = visible.find((widget) => widget.kind === 'window');
  const tabs = visible.filter((widget) => widget.sourceCall === 'Tab');
  const declarations = visible.filter((widget) => widget.kind === 'checkbox' || widget.kind === 'slider' || widget.kind === 'input').map((widget) => {
    const id = cppId(widget.id);
    if (widget.kind === 'checkbox') return `    static bool ${id} = false;`;
    if (widget.sourceCall?.startsWith('ColorEdit')) return `    static float ${id}_color[4] = { 1.0f, 1.0f, 1.0f, 1.0f };`;
    if (widget.kind === 'slider') return `    static float ${id} = 0.0f;`;
    return `    static char ${id}_text[128] = {};`;
  }).join('\n');
  const lines: string[] = [];
  for (const widget of visible) {
    if (widget.kind === 'window') continue;
    const id = cppId(widget.id);
    const label = cppString(widget.label);
    lines.push(`    // ImGui Studio: ${widget.file}:${widget.sourceLine ?? '—'} | ${widget.sourceCall ?? widget.kind}`);
    lines.push(`    ImGui::SetCursorPos(ImVec2(${Math.round(widget.x)}.0f, ${Math.round(widget.y)}.0f));`);
    if (widget.sourceCall === 'Tab') lines.push(`    ImGui::Selectable("${label}", false, 0, ImVec2(${Math.round(widget.w)}.0f, ${Math.round(widget.h)}.0f));`);
    else if (widget.kind === 'panel') { lines.push(`    if (ImGui::BeginChild("${cppString(widget.id)}", ImVec2(${Math.round(widget.w)}.0f, ${Math.round(widget.h)}.0f), true)) {`); lines.push('        ImGui::TextUnformatted("Panel content");'); lines.push('    }'); lines.push('    ImGui::EndChild();'); }
    else if (widget.kind === 'checkbox') lines.push(`    ImGui::Checkbox("${label}", &${id});`);
    else if (widget.kind === 'slider') { lines.push(`    ImGui::TextUnformatted("${label}");`); lines.push(`    ImGui::SliderFloat("##${id}", &${id}, 0.0f, 1.0f);`); }
    else if (widget.kind === 'input' && widget.sourceCall?.startsWith('ColorEdit')) lines.push(`    ImGui::ColorEdit4("${label}", ${id}_color, ImGuiColorEditFlags_AlphaBar);`);
    else if (widget.kind === 'input') { lines.push(`    ImGui::SetNextItemWidth(${Math.round(widget.w)}.0f);`); lines.push(`    ImGui::InputText("${label}", ${id}_text, sizeof(${id}_text));`); }
    else if (widget.kind === 'text') lines.push(`    ImGui::TextUnformatted("${label}");`);
    else lines.push(`    ImGui::Button("${label}", ImVec2(${Math.round(widget.w)}.0f, ${Math.round(widget.h)}.0f));`);
  }
  const tabComment = tabs.length ? `// Layers detected: ${tabs.map((tab) => tab.label).join(', ')}` : '// No tab wrappers detected';
  const code = `// Generated by ImGui Studio\n// Project: ${state.projectName}\n// This file is a generated visual layer. Copy RenderOverlay() into your existing render loop.\n#include "imgui.h"\n\nnamespace ImGuiStudio {\n\nvoid RenderOverlay()\n{\n${declarations || '    // No stateful widgets detected.'}\n\n    ImGui::SetNextWindowSize(ImVec2(850.0f, 500.0f), ImGuiCond_FirstUseEver);\n    if (!ImGui::Begin("${cppString(root?.label || 'Td7 - External')}", nullptr, ImGuiWindowFlags_NoCollapse))\n    {\n        ImGui::End();\n        return;\n    }\n\n    ${tabComment}\n${lines.join('\n')}\n\n    ImGui::End();\n}\n\n} // namespace ImGuiStudio\n`;
  const blob = new Blob([code], { type: 'text/x-c++src;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${state.projectName}-overlay.cpp`;
  anchor.click();
  URL.revokeObjectURL(url);
  state.notice = 'C++ gerado a partir do layout';
  render();
}

async function exportProject() {
  const zip = new JSZip();
  for (const file of state.files.filter((item) => item.kind !== 'folder')) {
    zip.file(file.path, file.data ?? file.content ?? `// ${file.path}\n`);
  }
  zip.file('imgui-studio-layout.json', JSON.stringify({ project: state.projectName, widgets: state.widgets, exportedAt: new Date().toISOString() }, null, 2));
  zip.file('README-IMGUI-STUDIO.md', '# ImGui Studio export\n\nOpen imgui-studio-layout.json in ImGui Studio to continue editing this layout.\n');
  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${state.projectName}-edited.zip`;
  anchor.click();
  URL.revokeObjectURL(url);
  state.notice = 'ZIP exportado com sucesso';
  render();
}

zipInput.addEventListener('change', () => { const file = zipInput.files?.[0]; if (file) importZip(file); zipInput.value = ''; });
folderInput.addEventListener('change', () => { if (folderInput.files?.length) importFolder(folderInput.files); folderInput.value = ''; });
document.addEventListener('keydown', (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') { event.preventDefault(); event.shiftKey ? redo() : undo(); }
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') { event.preventDefault(); state.notice = 'Layout salvo localmente'; render(); }
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'o') { event.preventDefault(); zipInput.click(); }
  if (event.key === 'Delete' && state.selectedId && document.activeElement?.tagName !== 'INPUT') {
    const current = state.selectedId;
    commit(() => { state.widgets = state.widgets.filter((widget) => widget.id !== current); state.selectedId = state.widgets[0]?.id ?? ''; state.notice = 'Componente removido'; });
  }
});

document.addEventListener('click', (event) => {
  const target = event.target as HTMLElement;
  if (!target.closest('.import-card') && !target.closest('.import-popover')) document.querySelector<HTMLElement>('[data-import-popover]')?.classList.remove('show');
});

render();
