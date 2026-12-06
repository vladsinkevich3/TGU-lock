/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Преобразователь инженерно-теплофизических формул в нативные уравнения Microsoft Word (OMML <m:oMath>)
 * для экспорта пояснительной записки (.docx) по требованиям ГОСТ 2.105-95.
 */

import {
  Math as WordMath,
  MathComponent,
  MathFraction,
  MathFunction,
  MathRadical,
  MathRoundBrackets,
  MathRun,
  MathSquareBrackets,
  MathSubScript,
  MathSubSuperScript,
  MathSum,
  MathSuperScript,
} from 'docx';

const SUPERSCRIPT_MAP: Record<string, string> = {
  '⁰': '0',
  '¹': '1',
  '²': '2',
  '³': '3',
  '⁴': '4',
  '⁵': '5',
  '⁶': '6',
  '⁷': '7',
  '⁸': '8',
  '⁹': '9',
};

const SUBSCRIPT_MAP: Record<string, string> = {
  '₀': '0',
  '₁': '1',
  '₂': '2',
  '₃': '3',
  '₄': '4',
  '₅': '5',
  '₆': '6',
  '₇': '7',
  '₈': '8',
  '₉': '9',
  'ᵢ': 'i',
  'ₙ': 'n',
};

/** Известные единицы измерения, которые в уравнениях Word отображаются прямым текстом (не дробями) */
const UNIT_PATTERNS: readonly RegExp[] = [
  /^м²·ч·Па\/мг/,
  /^мг\/\(м·ч·Па\)/,
  /^м²·°[CС]\/Вт/,
  /^Вт\/\(м²·°[CС]\)/,
  /^Вт\/\(м·°[CС]\)/,
  /^кг\/\(м²·ч\)/,
  /^\(м²·ч\)\/кг/,
  /^м³\/\(ч·м²\)/,
  /^Вт\/°[CС]/,
  /^Вт\/м/,
  /^кг\/м³/,
  /^м\/с²/,
  /^м\/с/,
  /^1\/ч/,
  /^°[CС]/,
  /^Па(?![А-Яа-яЁёA-Za-z])/,
  /^Вт(?![А-Яа-яЁёA-Za-z])/,
  /^мм(?![А-Яа-яЁёA-Za-z])/,
  /^м²(?![А-Яа-яЁёA-Za-z])/,
  /^м³(?![А-Яа-яЁёA-Za-z])/,
  /^кг(?![А-Яа-яЁёA-Za-z])/,
  /^сут\.?/,
  /^м(?![А-Яа-яЁёA-Za-z._^])/,
  /^%/,
];

/**
 * Нормализация сокращенных обозначений теплового баланса (без знака подчеркивания)
 * в стандартную запись с индексами для красивого отображения <m:sSub> в Word.
 */
function normalizeInlinePhysicsSymbols(input: string): string {
  let s = input.trim();

  // Нормализация частых обозначений из balanceEquationSymbolic / balanceReducedEquation
  const replacements: [RegExp, string][] = [
    [/\bQпер\b/g, 'Q_пер'],
    [/\bQтруб\b/g, 'Q_труб'],
    [/\bQцок\b/g, 'Q_цок'],
    [/\bQпол\b/g, 'Q_пол'],
    [/\bQинф\b/g, 'Q_инф'],
    [/\bFпер\b/g, 'F_пер'],
    [/\bRпер\b/g, 'R_пер'],
    [/\bFцок\b/g, 'F_цок'],
    [/\bRцок\b/g, 'R_цок'],
    [/\bFпол\b/g, 'F_пол'],
    [/\bRпол\b/g, 'R_пол'],
    [/\bRиз\b/g, 'R_из'],
    [/\bVп\b/g, 'V_п'],
    [/\bnа\b/g, 'n_а'],
    [/\bcв\b/g, 'c_в'],
    [/\bρн\b/g, 'ρ_н'],
    [/\bρв\b/g, 'ρ_в'],
    [/\btв\b/g, 't_в'],
    [/\btп\b/g, 't_п'],
    [/\btн\b/g, 't_н'],
    [/ΣR_пi/g, 'Σ R_пi'],
    [/ΣF_i/g, 'Σ F_i'],
    [/ΣQ_труб/g, 'Σ Q_труб'],
    [/t\[([^\]]+)\]/g, 't_{$1}'],
  ];

  for (const [re, rep] of replacements) {
    s = s.replace(re, rep);
  }
  return s;
}

type TokenKind =
  | 'unit'
  | 'word'
  | 'number'
  | 'ident'
  | 'op'
  | 'slash'
  | 'lparen'
  | 'rparen'
  | 'lbracket'
  | 'rbracket'
  | 'lbrace'
  | 'rbrace'
  | 'underscore'
  | 'caret'
  | 'sigma'
  | 'sqrt'
  | 'sep'
  | 'space';

interface MathToken {
  kind: TokenKind;
  value: string;
}

const PROSE_WORDS = new Set([
  'где',
  'при',
  'принято',
  'или',
  'без',
  'по',
  'ребрам',
  'пустоте',
  'утепл.',
  'с',
  'для',
  'из',
  'на',
  'от',
  'и',
]);

function isWordBoundaryBefore(text: string, idx: number): boolean {
  if (idx === 0) return true;
  const prev = text[idx - 1];
  return /[\s=+\-−·*/()[\]{},;<>≤≥⇔⇒→:]/.test(prev);
}

function tokenizeFormula(raw: string): MathToken[] {
  const s = normalizeInlinePhysicsSymbols(raw);
  const tokens: MathToken[] = [];
  let i = 0;

  while (i < s.length) {
    const ch = s[i];

    // Пробелы
    if (/\s/.test(ch)) {
      let j = i;
      while (j < s.length && /\s/.test(s[j])) j++;
      tokens.push({ kind: 'space', value: s.slice(i, j) });
      i = j;
      continue;
    }

    // Единицы измерения (проверяем после пробела/числа/скобки, чтобы 'м' не ломало переменные)
    if (isWordBoundaryBefore(s, i)) {
      const rest = s.slice(i);
      let matchedUnit: string | null = null;
      for (const re of UNIT_PATTERNS) {
        const m = rest.match(re);
        if (m) {
          // Одиночную букву 'м' или '%' считаем единицей только если перед ней число/скобка/пробел,
          // а не '=' или начало формулы
          if (m[0] === 'м') {
            const prevNonSpace = [...tokens].reverse().find((t) => t.kind !== 'space');
            if (!prevNonSpace || (prevNonSpace.kind !== 'number' && prevNonSpace.kind !== 'rparen')) {
              continue;
            }
          }
          matchedUnit = m[0];
          break;
        }
      }
      if (matchedUnit) {
        tokens.push({ kind: 'unit', value: matchedUnit });
        i += matchedUnit.length;
        continue;
      }
    }

    // Символы Σ и √
    if (ch === 'Σ' || ch === '∑') {
      tokens.push({ kind: 'sigma', value: '∑' });
      i++;
      continue;
    }
    if (ch === '√') {
      tokens.push({ kind: 'sqrt', value: '√' });
      i++;
      continue;
    }

    // Скобки и модификаторы
    if (ch === '(') {
      tokens.push({ kind: 'lparen', value: '(' });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ kind: 'rparen', value: ')' });
      i++;
      continue;
    }
    if (ch === '[') {
      tokens.push({ kind: 'lbracket', value: '[' });
      i++;
      continue;
    }
    if (ch === ']') {
      tokens.push({ kind: 'rbracket', value: ']' });
      i++;
      continue;
    }
    if (ch === '{') {
      tokens.push({ kind: 'lbrace', value: '{' });
      i++;
      continue;
    }
    if (ch === '}') {
      tokens.push({ kind: 'rbrace', value: '}' });
      i++;
      continue;
    }
    if (ch === '_') {
      tokens.push({ kind: 'underscore', value: '_' });
      i++;
      continue;
    }
    if (ch === '^') {
      tokens.push({ kind: 'caret', value: '^' });
      i++;
      continue;
    }
    if (ch === '/') {
      tokens.push({ kind: 'slash', value: '/' });
      i++;
      continue;
    }

    // Разделители выражений (; ,)
    if (ch === ';' || ch === ',') {
      tokens.push({ kind: 'sep', value: ch });
      i++;
      continue;
    }

    // Операторы сравнения, стрелки, сложение/вычитание/умножение
    if (/[=<>≤≥≠≈⇔⇒→+−\-·*×:]/.test(ch)) {
      const normalized = ch === '-' ? '−' : ch === '*' ? '·' : ch;
      tokens.push({ kind: 'op', value: normalized });
      i++;
      continue;
    }

    // Числа (поддержка русской запятой и точки: 17,269 или 0.92)
    if (/[0-9]/.test(ch)) {
      let j = i;
      while (j < s.length && /[0-9]/.test(s[j])) j++;
      if (j < s.length && (s[j] === ',' || s[j] === '.') && j + 1 < s.length && /[0-9]/.test(s[j + 1])) {
        j++;
        while (j < s.length && /[0-9]/.test(s[j])) j++;
      }
      tokens.push({ kind: 'number', value: s.slice(i, j) });
      i = j;
      continue;
    }

    // Юникод-надстрочные и подстрочные символы (², ³, ⁵, ᵢ, ₀, ₁...)
    if (SUPERSCRIPT_MAP[ch]) {
      let val = '';
      let j = i;
      while (j < s.length && SUPERSCRIPT_MAP[s[j]]) {
        val += SUPERSCRIPT_MAP[s[j]];
        j++;
      }
      tokens.push({ kind: 'caret', value: '^' });
      tokens.push({ kind: 'number', value: val });
      i = j;
      continue;
    }
    if (SUBSCRIPT_MAP[ch]) {
      let val = '';
      let j = i;
      while (j < s.length && SUBSCRIPT_MAP[s[j]]) {
        val += SUBSCRIPT_MAP[s[j]];
        j++;
      }
      tokens.push({ kind: 'underscore', value: '_' });
      tokens.push({ kind: 'ident', value: val });
      i = j;
      continue;
    }

    // Идентификаторы, греческие буквы, русские слова, функции (exp, ln, max, min, Δt, φ, λ, α, τ, ρ, δ, μ)
    if (/[A-Za-zА-Яа-яЁёα-ωΑ-ΩΔ]/.test(ch)) {
      // Специальный двухсимвольный префикс Δt, Δp, Δc, Δρ
      if (ch === 'Δ' && i + 1 < s.length && /[A-Za-zА-Яа-яЁёα-ω]/.test(s[i + 1])) {
        tokens.push({ kind: 'ident', value: s.slice(i, i + 2) });
        i += 2;
        continue;
      }

      let j = i;
      while (j < s.length && /[A-Za-zА-Яа-яЁёα-ωΑ-Ω0-9.]/.test(s[j])) {
        // Не захватываем конечную точку, если за ней пробел и это не 'утепл.'
        if (s[j] === '.' && (j + 1 >= s.length || !/[A-Za-zА-Яа-яЁё0-9]/.test(s[j + 1]))) {
          const candidate = s.slice(i, j + 1).toLowerCase();
          if (candidate === 'утепл.' || candidate === 'норм.' || candidate === 'расч.' || candidate === 'прин.') {
            j++;
          }
          break;
        }
        j++;
      }
      const word = s.slice(i, j);
      const lower = word.toLowerCase();
      if (PROSE_WORDS.has(lower)) {
        tokens.push({ kind: 'word', value: word });
      } else {
        tokens.push({ kind: 'ident', value: word });
      }
      i = j;
      continue;
    }

    // Любой прочий символ
    tokens.push({ kind: 'word', value: ch });
    i++;
  }

  return tokens;
}

class OmmlParser {
  private readonly tokens: MathToken[];
  private pos = 0;

  constructor(tokens: MathToken[]) {
    this.tokens = tokens;
  }

  private peek(offset = 0): MathToken | undefined {
    return this.tokens[this.pos + offset];
  }

  private skipSpaces(): void {
    while (this.pos < this.tokens.length && this.tokens[this.pos].kind === 'space') {
      this.pos++;
    }
  }

  private peekNonSpace(): MathToken | undefined {
    let k = this.pos;
    while (k < this.tokens.length && this.tokens[k].kind === 'space') k++;
    return this.tokens[k];
  }

  /** Парсинг последовательности до стоп-токена (скобки или конца потока) */
  parseSequence(stopKinds?: Set<TokenKind>): MathComponent[] {
    const out: MathComponent[] = [];

    while (this.pos < this.tokens.length) {
      this.skipSpaces();
      const tok = this.peek();
      if (!tok) break;
      if (stopKinds && stopKinds.has(tok.kind)) break;

      // Разделители ; и ,
      if (tok.kind === 'sep') {
        this.pos++;
        out.push(new MathRun({ text: tok.value === ';' ? ';   ' : ',  ', normalText: true }));
        continue;
      }

      // Операторы (=, +, −, ·, ≥, ≤, →, ⇔, ⇒, <, >)
      if (tok.kind === 'op') {
        this.pos++;
        const op = tok.value;
        const spaced =
          op === '·'
            ? '·'
            : op === '⇔' || op === '⇒' || op === '→'
            ? ` ${op} `
            : ` ${op} `;
        out.push(new MathRun(spaced));
        continue;
      }

      // Единицы измерения и пояснительные слова (прямой текст)
      if (tok.kind === 'unit') {
        this.pos++;
        out.push(new MathRun({ text: ` ${tok.value}`, normalText: true }));
        continue;
      }
      if (tok.kind === 'word') {
        this.pos++;
        // Собираем подряд идущие текстовые слова (например «принято», «по ребрам», «без утепл.»)
        let text = tok.value;
        while (this.pos < this.tokens.length) {
          const next = this.peek();
          if (next?.kind === 'space') {
            const after = this.peek(1);
            if (after && after.kind === 'word') {
              text += ' ' + after.value;
              this.pos += 2;
              continue;
            }
          }
          break;
        }
        out.push(new MathRun({ text: ` ${text} `, normalText: true }));
        continue;
      }

      // Иначе — математический терм (возможная дробь A / B)
      const term = this.parseFractionOrPrimary();
      if (term) {
        out.push(term);
      } else {
        // Защита от зацикливания на неожиданных скобках
        const stray = this.tokens[this.pos++];
        out.push(new MathRun(stray.value));
      }
    }

    return out;
  }

  private parseFractionOrPrimary(): MathComponent | null {
    const left = this.parsePrimaryWithScripts();
    if (!left) return null;

    const next = this.peekNonSpace();
    if (next && next.kind === 'slash') {
      this.skipSpaces();
      this.pos++; // consume '/'
      this.skipSpaces();
      const right = this.parsePrimaryWithScripts();
      if (!right) {
        return left;
      }
      return new MathFraction({
        numerator: this.unwrapGroupForFraction(left),
        denominator: this.unwrapGroupForFraction(right),
      });
    }

    return left;
  }

  /** Снимает внешние (...) или [...] у числителя/знаменателя дроби для классического вида */
  private unwrapGroupForFraction(node: MathComponent): MathComponent[] {
    const wrapped = (node as unknown as { __innerGroup?: MathComponent[] }).__innerGroup;
    if (wrapped && wrapped.length > 0) {
      return wrapped;
    }
    return [node];
  }

  private parsePrimaryWithScripts(): MathComponent | null {
    this.skipSpaces();
    const base = this.parseAtom();
    if (!base) return null;

    let sub: MathComponent[] | undefined;
    let sup: MathComponent[] | undefined;

    // Не пропускаем пробелы перед _ или ^, чтобы не склеивать разные термы
    while (this.pos < this.tokens.length) {
      const tok = this.peek();
      if (tok?.kind === 'underscore') {
        this.pos++;
        sub = this.parseScriptArg();
      } else if (tok?.kind === 'caret') {
        this.pos++;
        sup = this.parseScriptArg();
      } else {
        break;
      }
    }

    // Если база была символом Σ с пределами (например Σ_{i=1}^x R_i)
    if ((base as unknown as { __isSigma?: boolean }).__isSigma) {
      if (sub || sup) {
        this.skipSpaces();
        const body = this.parsePrimaryWithScripts();
        return new MathSum({
          subScript: sub,
          superScript: sup,
          children: body ? [body] : [new MathRun('')],
        });
      }
      return new MathRun('∑');
    }

    if (sub && sup) {
      return new MathSubSuperScript({
        children: [base],
        subScript: sub,
        superScript: sup,
      });
    }
    if (sub) {
      return new MathSubScript({
        children: [base],
        subScript: sub,
      });
    }
    if (sup) {
      return new MathSuperScript({
        children: [base],
        superScript: sup,
      });
    }
    return base;
  }

  private parseScriptArg(): MathComponent[] {
    const tok = this.peek();
    if (!tok) return [new MathRun('')];

    if (tok.kind === 'lbrace') {
      this.pos++;
      const inner = this.parseSequence(new Set<TokenKind>(['rbrace']));
      if (this.peek()?.kind === 'rbrace') this.pos++;
      return inner.length > 0 ? inner : [new MathRun('')];
    }

    if (tok.kind === 'lparen') {
      this.pos++;
      const inner = this.parseSequence(new Set<TokenKind>(['rparen']));
      if (this.peek()?.kind === 'rparen') this.pos++;
      return inner.length > 0 ? inner : [new MathRun('')];
    }

    if (tok.kind === 'ident' || tok.kind === 'number' || tok.kind === 'word') {
      this.pos++;
      return [
        new MathRun({
          text: tok.value,
          style: /[А-Яа-яЁё]/.test(tok.value) ? 'plain' : undefined,
        }),
      ];
    }

    return [new MathRun('')];
  }

  private parseAtom(): MathComponent | null {
    const tok = this.peek();
    if (!tok) return null;

    if (tok.kind === 'sigma') {
      this.pos++;
      const marker = new MathRun('∑');
      (marker as unknown as { __isSigma?: boolean }).__isSigma = true;
      return marker;
    }

    if (tok.kind === 'sqrt') {
      this.pos++;
      this.skipSpaces();
      const next = this.peek();
      if (next?.kind === 'lparen') {
        this.pos++;
        const inner = this.parseSequence(new Set<TokenKind>(['rparen']));
        if (this.peek()?.kind === 'rparen') this.pos++;
        return new MathRadical({ children: inner.length > 0 ? inner : [new MathRun('')] });
      }
      const arg = this.parsePrimaryWithScripts();
      return new MathRadical({ children: arg ? [arg] : [new MathRun('')] });
    }

    if (tok.kind === 'lparen') {
      this.pos++;
      const inner = this.parseSequence(new Set<TokenKind>(['rparen']));
      if (this.peek()?.kind === 'rparen') this.pos++;
      const brackets = new MathRoundBrackets({
        children: inner.length > 0 ? inner : [new MathRun('')],
      });
      (brackets as unknown as { __innerGroup?: MathComponent[] }).__innerGroup = inner;
      return brackets;
    }

    if (tok.kind === 'lbracket') {
      this.pos++;
      const inner = this.parseSequence(new Set<TokenKind>(['rbracket']));
      if (this.peek()?.kind === 'rbracket') this.pos++;
      const brackets = new MathSquareBrackets({
        children: inner.length > 0 ? inner : [new MathRun('')],
      });
      (brackets as unknown as { __innerGroup?: MathComponent[] }).__innerGroup = inner;
      return brackets;
    }

    if (tok.kind === 'lbrace') {
      this.pos++;
      const inner = this.parseSequence(new Set<TokenKind>(['rbrace']));
      if (this.peek()?.kind === 'rbrace') this.pos++;
      const brackets = new MathRoundBrackets({
        children: inner.length > 0 ? inner : [new MathRun('')],
      });
      (brackets as unknown as { __innerGroup?: MathComponent[] }).__innerGroup = inner;
      return brackets;
    }

    if (tok.kind === 'number') {
      this.pos++;
      return new MathRun(tok.value);
    }

    if (tok.kind === 'ident') {
      this.pos++;
      // Математические функции: exp(...), ln(...), lg(...), max(...), min(...)
      if (
        (tok.value === 'exp' || tok.value === 'ln' || tok.value === 'lg' || tok.value === 'max' || tok.value === 'min') &&
        this.peek()?.kind === 'lparen'
      ) {
        this.pos++; // consume '('
        const inner = this.parseSequence(new Set<TokenKind>(['rparen']));
        if (this.peek()?.kind === 'rparen') this.pos++;
        return new MathFunction({
          name: [new MathRun({ text: tok.value, style: 'plain' })],
          children: [new MathRoundBrackets({ children: inner.length > 0 ? inner : [new MathRun('')] })],
        });
      }

      // Кириллические слова внутри скобок (например «без утепл.» или «по ребрам») рендерим прямо
      if (/^[А-Яа-яЁё]{2,}\.?$/.test(tok.value)) {
        return new MathRun({ text: tok.value, normalText: true });
      }
      return new MathRun(tok.value);
    }

    return null;
  }
}

/**
 * Преобразует строку с расчетной формулой в нативный объект Microsoft Word Equation (<m:oMath>).
 */
export function buildWordMathFromFormula(formulaText: string): WordMath {
  const tokens = tokenizeFormula(formulaText);
  const parser = new OmmlParser(tokens);
  const children = parser.parseSequence();
  return new WordMath({
    children: children.length > 0 ? children : [new MathRun(formulaText)],
  });
}
