import type {
  AspectPreset,
  BackgroundLayerSpec,
  ThemeId,
  TransitionType,
} from '../../core/schema';
import { parseDirectiveLine } from '../../dsl/lexer';
import { DSL_BACKDROPS, DSL_THEMES, DSL_TRANSITIONS } from '../../dsl/types';

export interface DslSceneBlock {
  index: number;
  title: string;
  duration: number;
  transition: TransitionType;
  backdrop: BackgroundLayerSpec['style'];
  theme: ThemeId;
  headerLine: string;
  body: string;
  startLine: number;
  bodyStartLine: number;
  hasExplicitSceneHeader: boolean;
}

export interface DslSceneDocumentModel {
  preamble: string;
  scenes: DslSceneBlock[];
  totalDuration: number;
}

export interface DslSceneMetaPatch {
  title?: string;
  duration?: number;
  transition?: TransitionType;
  backdrop?: BackgroundLayerSpec['style'];
  theme?: ThemeId;
}

function fmtNum(n: number): string {
  return Number(n.toFixed(2)).toString();
}

function normalizeNewlines(source: string): string {
  return source.replace(/\r\n?/g, '\n');
}

function matchEnum<T extends string>(
  raw: string | undefined,
  allowed: readonly T[],
  fallback: T,
): T {
  if (!raw) return fallback;
  const trimmed = raw.trim().toLowerCase();
  const found = allowed.find((item) => item.toLowerCase() === trimmed);
  return found ?? fallback;
}

function parseDurationAttr(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const num = Number(raw.trim().replace(/s$/i, ''));
  return Number.isFinite(num) && num > 0 ? num : fallback;
}

function findInlineCommentStart(line: string): number {
  let quote: '"' | "'" | null = null;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quote) {
      if (ch === '\\') {
        i++;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === '/' && line[i + 1] === '/' && (i === 0 || /\s/.test(line[i - 1]))) {
      return i;
    }
    if (ch === '#') {
      const prevIsSpace = i === 0 || /\s/.test(line[i - 1]);
      const nextChunk = line.slice(i + 1);
      const looksLikeHex = /^[0-9a-fA-F]{3,8}(\b|[^a-zA-Z0-9])/.test(nextChunk);
      if (prevIsSpace && !looksLikeHex) return i;
    }
  }
  return -1;
}

function splitCodeAndComment(line: string): { code: string; comment: string } {
  const idx = findInlineCommentStart(line);
  if (idx < 0) return { code: line, comment: '' };
  return {
    code: line.slice(0, idx).trimEnd(),
    comment: ` ${line.slice(idx).trimStart()}`,
  };
}

function upsertSceneAttr(
  line: string,
  primaryKey: string,
  value: string,
  aliases: readonly string[] = [],
): string {
  const { code, comment } = splitCodeAndComment(line);
  const allKeys = [primaryKey, ...aliases].map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const re = new RegExp(`(\\b(?:${allKeys.join('|')})\\s*[:=]\\s*)(?:"(?:[^"\\\\]|\\\\.)*"|'(?:[^'\\\\]|\\\\.)*'|\\S+)`, 'i');
  if (re.test(code)) {
    const nextCode = code.replace(re, `${primaryKey}=${value}`);
    return `${nextCode}${comment}`;
  }
  return `${code.trimEnd()} ${primaryKey}=${value}${comment}`;
}

function removeSceneAttrs(line: string, keys: readonly string[]): string {
  const { code, comment } = splitCodeAndComment(line);
  const escaped = keys.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const re = new RegExp(`\\s+\\b(?:${escaped.join('|')})\\s*[:=]\\s*(?:"(?:[^"\\\\]|\\\\.)*"|'(?:[^'\\\\]|\\\\.)*'|\\S+)`, 'gi');
  return `${code.replace(re, '').trimEnd()}${comment}`;
}

function dedentBody(lines: string[]): string {
  const trimmedEnd = [...lines];
  while (trimmedEnd.length > 0 && trimmedEnd[trimmedEnd.length - 1].trim() === '') {
    trimmedEnd.pop();
  }
  return trimmedEnd
    .map((line) => (line.startsWith('  ') ? line.slice(2) : line))
    .join('\n');
}

function indentBody(body: string): string {
  if (!body.trim()) return '';
  return normalizeNewlines(body)
    .split('\n')
    .map((line) => (line.trim().length === 0 ? '' : `  ${line}`))
    .join('\n');
}

function detectPreambleDefaults(preamble: string): { theme: ThemeId; duration: number } {
  let theme: ThemeId = 'dark_slate';
  let duration = 3.0;
  for (const rawLine of normalizeNewlines(preamble).split('\n')) {
    const parsed = parseDirectiveLine(1, rawLine);
    if (parsed?.keyword === 'VIDEO') {
      theme = matchEnum(parsed.attrs.theme, DSL_THEMES, 'dark_slate');
      duration = parseDurationAttr(parsed.attrs.duration ?? parsed.attrs.dur, 3.0);
      break;
    }
  }
  return { theme, duration };
}

function parseSceneHeaderMeta(
  headerLine: string,
  index: number,
  fallbackTheme: ThemeId,
): Omit<DslSceneBlock, 'index' | 'headerLine' | 'body' | 'startLine' | 'bodyStartLine' | 'hasExplicitSceneHeader'> {
  const parsed = parseDirectiveLine(1, headerLine);
  const attrs = parsed?.attrs ?? {};
  const title = parsed?.positional[0] ?? attrs.title ?? attrs.name ?? `Scene ${index + 1}`;
  const duration = parseDurationAttr(attrs.duration ?? attrs.dur ?? attrs.d, 3.0);
  const transition = matchEnum(attrs.transition ?? attrs.transitionin, DSL_TRANSITIONS, 'fade');
  const rawBackdrop = attrs.backdrop ?? attrs.background ?? attrs.bg;
  const backdrop = rawBackdrop && (rawBackdrop.startsWith('#') || rawBackdrop.startsWith('rgb'))
    ? 'solid'
    : matchEnum(rawBackdrop, DSL_BACKDROPS, 'solid');
  const theme = matchEnum(attrs.theme, DSL_THEMES, fallbackTheme);

  return { title, duration, transition, backdrop, theme };
}

/**
 * Splits a DSL script into its top-level preamble (VIDEO / top AUDIO_TRACK)
 * and ordered SCENE blocks while safely skipping fenced CODE_BLOCK bodies.
 */
export function splitDslIntoScenes(source: string): DslSceneDocumentModel {
  const lines = normalizeNewlines(source).split('\n');
  const sceneHeaderIndices: number[] = [];

  let inCodeFence = false;
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (/^`{3,}/.test(trimmed)) {
      inCodeFence = !inCodeFence;
      continue;
    }
    if (inCodeFence) continue;
    if (/^SCENE\b/i.test(trimmed)) {
      sceneHeaderIndices.push(i);
    }
  }

  if (sceneHeaderIndices.length === 0) {
    const preambleLines: string[] = [];
    const bodyLines: string[] = [];
    let bodyStartLine = 1;
    let foundBody = false;

    for (let i = 0; i < lines.length; i++) {
      const trimmed = lines[i].trim();
      if (!foundBody && (trimmed === '' || /^VIDEO\b/i.test(trimmed) || trimmed.startsWith('#') || trimmed.startsWith('//'))) {
        preambleLines.push(lines[i]);
      } else {
        if (!foundBody) {
          foundBody = true;
          bodyStartLine = i + 1;
        }
        bodyLines.push(lines[i]);
      }
    }

    const preamble = preambleLines.join('\n').trimEnd();
    const defaults = detectPreambleDefaults(preamble);
    const body = bodyLines.join('\n').replace(/\n+$/, '');
    const syntheticHeader = `SCENE "Scene 1" duration=${fmtNum(defaults.duration)} theme=${defaults.theme} backdrop=solid`;

    return {
      preamble,
      scenes: [
        {
          index: 0,
          title: 'Scene 1',
          duration: defaults.duration,
          transition: 'fade',
          backdrop: 'solid',
          theme: defaults.theme,
          headerLine: syntheticHeader,
          body,
          startLine: bodyStartLine,
          bodyStartLine,
          hasExplicitSceneHeader: false,
        },
      ],
      totalDuration: defaults.duration,
    };
  }

  const firstSceneIdx = sceneHeaderIndices[0];
  const preamble = lines.slice(0, firstSceneIdx).join('\n').trimEnd();
  const defaults = detectPreambleDefaults(preamble);

  const scenes: DslSceneBlock[] = sceneHeaderIndices.map((headerIdx, idx) => {
    const nextHeaderIdx = idx + 1 < sceneHeaderIndices.length ? sceneHeaderIndices[idx + 1] : lines.length;
    const headerLine = lines[headerIdx];
    const bodySlice = lines.slice(headerIdx + 1, nextHeaderIdx);
    const meta = parseSceneHeaderMeta(headerLine, idx, defaults.theme);

    return {
      index: idx,
      ...meta,
      headerLine,
      body: dedentBody(bodySlice),
      startLine: headerIdx + 1,
      bodyStartLine: headerIdx + 2,
      hasExplicitSceneHeader: true,
    };
  });

  const totalDuration = Number(
    scenes.reduce((sum, sc) => sum + sc.duration, 0).toFixed(2),
  );

  return { preamble, scenes, totalDuration };
}

/**
 * Reassembles a DslSceneDocumentModel back into a clean stitched DSL script.
 */
export function serializeDslScenes(model: DslSceneDocumentModel): string {
  const blocks: string[] = [];
  if (model.preamble.trim().length > 0) {
    blocks.push(model.preamble.trimEnd());
  }

  const forceExplicitHeaders = model.scenes.length > 1 || model.scenes.some((s) => s.hasExplicitSceneHeader);

  for (const scene of model.scenes) {
    if (!forceExplicitHeaders) {
      if (scene.body.trim().length > 0) {
        blocks.push(scene.body.replace(/\n+$/, ''));
      }
      continue;
    }

    const indented = indentBody(scene.body);
    blocks.push(indented ? `${scene.headerLine.trimEnd()}\n${indented}` : scene.headerLine.trimEnd());
  }

  return blocks.join('\n');
}

export function updateSceneBodyInDsl(
  source: string,
  sceneIndex: number,
  nextBody: string,
): string {
  const model = splitDslIntoScenes(source);
  if (sceneIndex < 0 || sceneIndex >= model.scenes.length) return source;
  model.scenes[sceneIndex] = {
    ...model.scenes[sceneIndex],
    body: normalizeNewlines(nextBody),
  };
  return serializeDslScenes(model);
}

export function updateSceneMetaInDsl(
  source: string,
  sceneIndex: number,
  patch: DslSceneMetaPatch,
): string {
  const model = splitDslIntoScenes(source);
  if (sceneIndex < 0 || sceneIndex >= model.scenes.length) return source;

  const target = model.scenes[sceneIndex];
  let headerLine = target.headerLine;

  if (patch.duration !== undefined && Number.isFinite(patch.duration)) {
    const clamped = Math.max(0.5, Math.min(30, patch.duration));
    headerLine = upsertSceneAttr(headerLine, 'duration', fmtNum(clamped), ['dur', 'd']);
  }
  if (patch.transition !== undefined) {
    headerLine = upsertSceneAttr(headerLine, 'transition', patch.transition, ['transitionIn']);
  }
  if (patch.backdrop !== undefined) {
    headerLine = upsertSceneAttr(headerLine, 'backdrop', patch.backdrop, ['background', 'bg']);
  }
  if (patch.theme !== undefined) {
    headerLine = upsertSceneAttr(headerLine, 'theme', patch.theme);
    // Clear hard-coded colors so the newly selected theme palette takes visible effect immediately
    headerLine = removeSceneAttrs(headerLine, ['colors', 'color']);
  }

  model.scenes[sceneIndex] = {
    ...target,
    headerLine,
    hasExplicitSceneHeader: true,
  };

  return serializeDslScenes(model);
}

export function addSceneToDsl(
  source: string,
  aspect: AspectPreset = '9:16',
): { nextSource: string; newSceneIndex: number } {
  const trimmed = source.trim();
  if (!trimmed) {
    const dims = aspect === '16:9' ? '1920x1080' : '1080x1920';
    const fresh = [
      `VIDEO ${dims} "Kinetic Scene" fps=30 theme=dark_slate`,
      'SCENE "Scene 1" duration=3.0 theme=dark_slate backdrop=gradient_mesh transition=fade',
      '  TEXT "SCENE 1" x=0.5 y=0.48 fontSize=0.06 color="#F8FAFC" enter=pop exit=fade',
    ].join('\n');
    return { nextSource: fresh, newSceneIndex: 0 };
  }

  const model = splitDslIntoScenes(source);
  const lastScene = model.scenes[model.scenes.length - 1];
  const nextNum = model.scenes.length + 1;
  const theme = lastScene?.theme ?? 'dark_slate';
  const backdrop = lastScene?.backdrop ?? 'gradient_mesh';
  const headerLine = `SCENE "Scene ${nextNum}" duration=3.0 theme=${theme} backdrop=${backdrop} transition=fade`;
  const starterBody = [
    'SFX t=0.1 kind=whoosh volume=0.35',
    `TEXT "SCENE ${nextNum}" x=0.5 y=0.46 fontSize=0.06 enter=slide_up exit=fade`,
    'TEXT "Add layers or paste code here" x=0.5 y=0.58 fontSize=0.032 start=0.2 enter=fade',
  ].join('\n');

  const promotedScenes = model.scenes.map((sc) => ({
    ...sc,
    hasExplicitSceneHeader: true,
    body: sc.body.trim().length > 0
      ? sc.body
      : 'TEXT "SCENE 1" x=0.5 y=0.48 fontSize=0.06 enter=fade',
  }));

  promotedScenes.push({
    index: promotedScenes.length,
    title: `Scene ${nextNum}`,
    duration: 3.0,
    transition: 'fade',
    backdrop,
    theme,
    headerLine,
    body: starterBody,
    startLine: 1,
    bodyStartLine: 2,
    hasExplicitSceneHeader: true,
  });

  const nextSource = serializeDslScenes({
    preamble: model.preamble,
    scenes: promotedScenes,
    totalDuration: Number((model.totalDuration + 3.0).toFixed(2)),
  });

  return { nextSource, newSceneIndex: promotedScenes.length - 1 };
}

export function duplicateSceneInDsl(
  source: string,
  sceneIndex: number,
): { nextSource: string; newSceneIndex: number } {
  const model = splitDslIntoScenes(source);
  if (sceneIndex < 0 || sceneIndex >= model.scenes.length) {
    return { nextSource: source, newSceneIndex: Math.max(0, sceneIndex) };
  }

  const original = model.scenes[sceneIndex];
  const copyIndex = sceneIndex + 1;
  const copyTitle = `${original.title} Copy`;
  const copyHeader = /"[^"]*"/.test(original.headerLine)
    ? original.headerLine.replace(/"[^"]*"/, `"${copyTitle.replace(/"/g, '\\"')}"`)
    : original.headerLine;

  const promoted = model.scenes.map((sc) => ({ ...sc, hasExplicitSceneHeader: true }));
  promoted.splice(copyIndex, 0, {
    ...original,
    index: copyIndex,
    title: copyTitle,
    headerLine: copyHeader,
    hasExplicitSceneHeader: true,
  });

  return {
    nextSource: serializeDslScenes({
      preamble: model.preamble,
      scenes: promoted,
      totalDuration: Number((model.totalDuration + original.duration).toFixed(2)),
    }),
    newSceneIndex: copyIndex,
  };
}

export function reorderSceneInDsl(
  source: string,
  fromIndex: number,
  toIndex: number,
): { nextSource: string; nextActiveIndex: number } {
  const model = splitDslIntoScenes(source);
  if (
    fromIndex < 0 ||
    fromIndex >= model.scenes.length ||
    toIndex < 0 ||
    toIndex >= model.scenes.length ||
    fromIndex === toIndex
  ) {
    return { nextSource: source, nextActiveIndex: fromIndex };
  }

  const reordered = model.scenes.map((sc) => ({ ...sc, hasExplicitSceneHeader: true }));
  const [moved] = reordered.splice(fromIndex, 1);
  reordered.splice(toIndex, 0, moved);

  return {
    nextSource: serializeDslScenes({
      preamble: model.preamble,
      scenes: reordered,
      totalDuration: model.totalDuration,
    }),
    nextActiveIndex: toIndex,
  };
}

export function deleteSceneFromDsl(
  source: string,
  sceneIndex: number,
): { nextSource: string; nextActiveIndex: number } {
  const model = splitDslIntoScenes(source);
  if (model.scenes.length <= 1 || sceneIndex < 0 || sceneIndex >= model.scenes.length) {
    return { nextSource: source, nextActiveIndex: Math.max(0, Math.min(sceneIndex, model.scenes.length - 1)) };
  }

  const remaining = model.scenes.filter((_, idx) => idx !== sceneIndex);
  const nextActiveIndex = Math.max(0, Math.min(sceneIndex, remaining.length - 1));

  return {
    nextSource: serializeDslScenes({
      preamble: model.preamble,
      scenes: remaining,
      totalDuration: Number(remaining.reduce((sum, sc) => sum + sc.duration, 0).toFixed(2)),
    }),
    nextActiveIndex,
  };
}

export function getSceneStartTimeSec(model: DslSceneDocumentModel, sceneIndex: number): number {
  let offset = 0;
  const clamped = Math.max(0, Math.min(sceneIndex, model.scenes.length - 1));
  for (let i = 0; i < clamped; i++) {
    offset += model.scenes[i].duration;
  }
  return Number(offset.toFixed(3));
}

export function mapScriptLineToScene(
  source: string,
  lineNumber: number,
): { mode: 'scenes' | 'full'; sceneIndex: number; localLine: number } {
  const model = splitDslIntoScenes(source);
  if (model.scenes.length === 0) {
    return { mode: 'full', sceneIndex: 0, localLine: lineNumber };
  }

  for (let i = model.scenes.length - 1; i >= 0; i--) {
    const sc = model.scenes[i];
    if (lineNumber >= sc.startLine) {
      if (sc.hasExplicitSceneHeader && lineNumber === sc.startLine) {
        return { mode: 'full', sceneIndex: i, localLine: lineNumber };
      }
      return {
        mode: 'scenes',
        sceneIndex: i,
        localLine: Math.max(1, lineNumber - sc.bodyStartLine + 1),
      };
    }
  }

  return { mode: 'full', sceneIndex: 0, localLine: lineNumber };
}
