function fmtNum(n: number): string {
  return Number(n.toFixed(3)).toString();
}

function upsertAttr(line: string, key: string, value: string): string {
  const re = new RegExp(`(\\b${key}=)(?:"[^"]*"|\\S+)`, 'i');
  if (re.test(line)) {
    return line.replace(re, `$1${value}`);
  }
  return `${line.trimEnd()} ${key}=${value}`;
}

/**
 * Inserts a DSL snippet cleanly at the given cursor range, ensuring block directives
 * land on their own line while inline tokens (like `enter=pop` or `#F59E0B`) insert inline.
 */
export function insertDslSnippet(
  source: string,
  selectionStart: number,
  selectionEnd: number,
  snippet: string,
  isBlock: boolean,
): { nextSource: string; nextCursor: number } {
  const before = source.slice(0, selectionStart);
  const after = source.slice(selectionEnd);

  if (!isBlock) {
    const needsLeadingSpace = before.length > 0 && !/\s$/.test(before);
    const inserted = `${needsLeadingSpace ? ' ' : ''}${snippet}`;
    const nextSource = `${before}${inserted}${after}`;
    return { nextSource, nextCursor: before.length + inserted.length };
  }

  const needsLeadingNewline = before.length > 0 && !before.endsWith('\n');
  const needsTrailingNewline = after.length > 0 && !after.startsWith('\n');
  const prefix = needsLeadingNewline ? '\n' : '';
  const suffix = needsTrailingNewline ? '\n' : '';
  const inserted = `${prefix}${snippet}${suffix}`;
  const nextSource = `${before}${inserted}${after}`;
  return { nextSource, nextCursor: before.length + prefix.length + snippet.length };
}

/**
 * Appends an SFX beat cue inside the matching SCENE block (or end of script for single-scene).
 */
export function appendSfxToDsl(
  source: string,
  sceneIndex: number,
  localTimeSec: number,
  kind: string,
  volume = 0.45,
): string {
  const cueLine = `  SFX t=${fmtNum(Math.max(0, localTimeSec))} kind=${kind} volume=${fmtNum(volume)}`;
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const sceneLines: number[] = [];

  for (let i = 0; i < lines.length; i++) {
    if (/^\s*SCENE\b/i.test(lines[i])) {
      sceneLines.push(i);
    }
  }

  if (sceneLines.length === 0) {
    return `${source.trimEnd()}\n${cueLine.trim()}`;
  }

  const clampedIdx = Math.max(0, Math.min(sceneLines.length - 1, sceneIndex));
  const insertAt = sceneLines[clampedIdx] + 1;
  lines.splice(insertAt, 0, cueLine);
  return lines.join('\n');
}

/**
 * Updates the `duration=` attribute on the N-th SCENE line (or VIDEO line for single-scene).
 */
export function updateSceneDurationInDsl(
  source: string,
  sceneIndex: number,
  nextDurationSec: number,
): string {
  const dur = fmtNum(Math.max(0.5, Math.min(30, nextDurationSec)));
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const sceneLines: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*SCENE\b/i.test(lines[i])) sceneLines.push(i);
  }

  if (sceneLines.length === 0) {
    for (let i = 0; i < lines.length; i++) {
      if (/^\s*VIDEO\b/i.test(lines[i])) {
        lines[i] = upsertAttr(lines[i], 'duration', dur);
        return lines.join('\n');
      }
    }
    return source;
  }

  const targetLine = sceneLines[Math.max(0, Math.min(sceneLines.length - 1, sceneIndex))];
  lines[targetLine] = upsertAttr(lines[targetLine], 'duration', dur);
  return lines.join('\n');
}
