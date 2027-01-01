import type { ParsedDirectiveLine } from './types';

export interface StrippedLine {
  line: number;
  text: string;
}

const KNOWN_DSL_LINE_PREFIX = /^(?:VIDEO|SCENE|BACKGROUND|BACKDROP|CAMERA|SFX|AUDIO_TRACK|GROUP|END_GROUP|STACK|END_STACK|TEXT|SHAPE|WAVE|RIG|PLANE25D|SOLID25D|COUNTER|CALLOUT|FX|MOCKUP|CODE_BLOCK|SPEECH_BUBBLE|GAUGE|SPLIT_COMPARE|IMAGE|#|\/\/)\b/i;

/**
 * Removes outer markdown code fences (e.g. ```dsl ... ```) while preserving
 * exact 1-based line numbers from the original source and keeping inner
 * CODE_BLOCK fenced snippets intact.
 */
export function stripOuterCodeFences(source: string): StrippedLine[] {
  const rawLines = source.replace(/\r\n?/g, '\n').split('\n');
  let start = 0;
  let end = rawLines.length - 1;

  while (start <= end && rawLines[start].trim() === '') start++;
  while (end >= start && rawLines[end].trim() === '') end--;

  if (start > end) return [];

  const firstTrimmed = rawLines[start].trim();
  const openFenceRegex = /^(`{3,}|~{3,})[a-zA-Z0-9_-]*\s*$/;
  let openFenceMatch = firstTrimmed.match(openFenceRegex);

  // If the LLM added a short non-DSL markdown preamble before ```dsl ... ```,
  // locate the outer opening fence safely without touching real DSL scripts.
  if (!openFenceMatch && !KNOWN_DSL_LINE_PREFIX.test(firstTrimmed)) {
    for (let i = start; i <= end; i++) {
      const trimmed = rawLines[i].trim();
      if (!trimmed) continue;
      if (KNOWN_DSL_LINE_PREFIX.test(trimmed)) break;
      const m = trimmed.match(openFenceRegex);
      if (m) {
        start = i;
        openFenceMatch = m;
        break;
      }
    }
  }

  if (openFenceMatch && start <= end) {
    const fenceChar = openFenceMatch[1][0];
    const fenceLen = openFenceMatch[1].length;
    const closePattern = new RegExp(`^\\${fenceChar}{${fenceLen},}\\s*$`);
    if (closePattern.test(rawLines[end].trim())) {
      start++;
      end--;
    } else {
      // Find the outermost closing fence even if trailing prose follows it.
      let lastClose = -1;
      for (let i = end; i > start; i--) {
        if (closePattern.test(rawLines[i].trim())) {
          lastClose = i;
          break;
        }
      }
      start++;
      if (lastClose > start - 1) {
        end = lastClose - 1;
      }
    }
  }

  const out: StrippedLine[] = [];
  for (let i = start; i <= end; i++) {
    out.push({ line: i + 1, text: rawLines[i] });
  }
  return out;
}

/**
 * Strips inline comments (`// ...` or `# ...`) outside quoted strings without
 * touching hex colors (`#38BDF8`) or URLs (`https://...`).
 */
export function stripInlineComment(line: string): string {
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
    if (ch === '/' && line[i + 1] === '/') {
      if (i === 0 || /\s/.test(line[i - 1])) {
        return line.slice(0, i);
      }
    }
    if (ch === '#') {
      const prevIsSpace = i === 0 || /\s/.test(line[i - 1]);
      const nextChunk = line.slice(i + 1);
      const looksLikeHex = /^[0-9a-fA-F]{3,8}(\b|[^a-zA-Z0-9])/.test(nextChunk);
      if (prevIsSpace && !looksLikeHex) {
        return line.slice(0, i);
      }
    }
  }
  return line;
}

function unescapeQuoted(inner: string): string {
  return inner.replace(/\\(["'\\nt])/g, (_, ch: string) => {
    if (ch === 'n') return '\n';
    if (ch === 't') return '\t';
    return ch;
  });
}

function readQuoted(input: string, start: number): { value: string; next: number } {
  const quote = input[start];
  let i = start + 1;
  let buf = '';
  while (i < input.length) {
    const ch = input[i];
    if (ch === '\\' && i + 1 < input.length) {
      buf += ch + input[i + 1];
      i += 2;
      continue;
    }
    if (ch === quote) {
      return { value: unescapeQuoted(buf), next: i + 1 };
    }
    buf += ch;
    i++;
  }
  return { value: unescapeQuoted(buf), next: i };
}

function readUnquoted(input: string, start: number): { value: string; next: number } {
  let i = start;
  let parenDepth = 0;
  while (i < input.length) {
    const ch = input[i];
    if (ch === '(') parenDepth++;
    else if (ch === ')' && parenDepth > 0) parenDepth--;
    if (parenDepth === 0 && (/\s/.test(ch) || ch === ',')) {
      break;
    }
    i++;
  }
  return { value: input.slice(start, i), next: i };
}

/**
 * Parses a forgiving directive line accepting `key=val`, `key:val`, `key: val`,
 * quoted or unquoted values, trailing commas, and case-insensitive directive keywords.
 */
export function parseDirectiveLine(lineNumber: number, rawText: string): ParsedDirectiveLine | null {
  const cleaned = stripInlineComment(rawText).trim().replace(/,+\s*$/, '');
  if (!cleaned) return null;

  let i = 0;
  const skipSep = () => {
    while (i < cleaned.length && (/\s/.test(cleaned[i]) || cleaned[i] === ',')) i++;
  };

  // Read directive keyword
  let kwEnd = 0;
  while (kwEnd < cleaned.length && !/[\s:,=]/.test(cleaned[kwEnd])) kwEnd++;
  const keyword = cleaned.slice(0, kwEnd).toUpperCase();
  i = kwEnd;
  if (cleaned[i] === ':') i++;

  const positional: string[] = [];
  const attrs: Record<string, string> = {};

  while (i < cleaned.length) {
    skipSep();
    if (i >= cleaned.length) break;

    if (cleaned[i] === '"' || cleaned[i] === "'") {
      const { value, next } = readQuoted(cleaned, i);
      positional.push(value);
      i = next;
      continue;
    }

    // Check for key=value or key:value
    let scan = i;
    while (scan < cleaned.length && /[a-zA-Z0-9_-]/.test(cleaned[scan])) scan++;
    const maybeKey = cleaned.slice(i, scan);

    let sepIdx = scan;
    while (sepIdx < cleaned.length && cleaned[sepIdx] === ' ') sepIdx++;

    const sepChar = cleaned[sepIdx];
    const isUrlToken = cleaned.slice(i).startsWith('http://') || cleaned.slice(i).startsWith('https://');
    const isAspectRatio = /^\d+:\d+$/.test(cleaned.slice(i).split(/[\s,]/)[0] ?? '');

    if (maybeKey.length > 0 && !isUrlToken && !isAspectRatio && (sepChar === '=' || sepChar === ':')) {
      i = sepIdx + 1;
      while (i < cleaned.length && cleaned[i] === ' ') i++;
      let value = '';
      if (i < cleaned.length && (cleaned[i] === '"' || cleaned[i] === "'")) {
        const res = readQuoted(cleaned, i);
        value = res.value;
        i = res.next;
      } else {
        const res = readUnquoted(cleaned, i);
        value = res.value;
        i = res.next;
      }
      attrs[maybeKey.toLowerCase()] = value;
      continue;
    }

    const { value, next } = readUnquoted(cleaned, i);
    if (value.length > 0) positional.push(value);
    i = next;
  }

  return {
    line: lineNumber,
    keyword,
    positional,
    attrs,
    raw: rawText,
  };
}
