import type { CodeLanguage } from './schema';

export type CodeTokenKind = 'plain' | 'keyword' | 'string' | 'number' | 'comment' | 'punctuation';

export interface CodeToken {
  text: string;
  kind: CodeTokenKind;
}

const KEYWORDS = new Set([
  'as', 'async', 'await', 'break', 'case', 'catch', 'class', 'const', 'continue',
  'def', 'else', 'export', 'extends', 'false', 'finally', 'for', 'from', 'function',
  'if', 'import', 'in', 'interface', 'let', 'new', 'null', 'of', 'pass', 'print',
  'return', 'static', 'super', 'switch', 'this', 'throw', 'true', 'try', 'type',
  'undefined', 'var', 'while', 'with', 'yield',
]);

function isIdentifierStart(ch: string): boolean {
  return /[A-Za-z_$]/.test(ch);
}

function isIdentifierPart(ch: string): boolean {
  return /[A-Za-z0-9_$]/.test(ch);
}

function isDigit(ch: string): boolean {
  return ch >= '0' && ch <= '9';
}

export function tokenizeCode(code: string, language: CodeLanguage = 'plain'): CodeToken[] {
  if (language === 'plain' || code.length === 0) return [{ text: code, kind: 'plain' }];
  const tokens: CodeToken[] = [];
  let cursor = 0;
  const push = (end: number, kind: CodeTokenKind) => {
    tokens.push({ text: code.slice(cursor, end), kind });
    cursor = end;
  };

  while (cursor < code.length) {
    const ch = code[cursor];
    if (/\s/.test(ch)) {
      let end = cursor + 1;
      while (end < code.length && /\s/.test(code[end])) end++;
      push(end, 'plain');
    } else if ((ch === '/' && code[cursor + 1] === '/') || (ch === '#' && (language === 'python' || language === 'bash'))) {
      let end = cursor + 1;
      while (end < code.length && code[end] !== '\n') end++;
      push(end, 'comment');
    } else if (ch === '/' && code[cursor + 1] === '*') {
      let end = cursor + 2;
      while (end < code.length - 1 && !(code[end] === '*' && code[end + 1] === '/')) end++;
      push(Math.min(code.length, end + 2), 'comment');
    } else if (ch === '"' || ch === '\'' || ch === '`') {
      let end = cursor + 1;
      while (end < code.length) {
        if (code[end] === '\\') {
          end += 2;
          continue;
        }
        if (code[end] === ch) {
          end++;
          break;
        }
        end++;
      }
      push(Math.min(code.length, end), 'string');
    } else if (isDigit(ch)) {
      let end = cursor + 1;
      while (end < code.length && /[0-9._]/.test(code[end])) end++;
      push(end, 'number');
    } else if (isIdentifierStart(ch)) {
      let end = cursor + 1;
      while (end < code.length && isIdentifierPart(code[end])) end++;
      const word = code.slice(cursor, end);
      push(end, KEYWORDS.has(word) ? 'keyword' : 'plain');
    } else if ('{}[]().,:;+-=*/<>!&|'.includes(ch)) {
      push(cursor + 1, 'punctuation');
    } else {
      push(cursor + 1, 'plain');
    }
  }
  return tokens;
}
