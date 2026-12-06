// By DranxX Creative
/**
 * AI Rich Response builder for zapo — port of SAZA-Bot-JS lib/messageBuilder.js.
 * Builds the raw WhatsApp `botForwardedMessage → richResponseMessage` protobuf
 * and sends it through zapo's raw-proto send path.
 *
 * Scope vs the Baileys version: text/code/table/source/tip/suggest/image are
 * supported (URL-based media passthrough); video/reels/product/post builders and
 * native-flow buttons need a media-upload/native-flow backend and are omitted.
 */
import crypto from 'crypto';
import type { Plugin } from './types.ts';

interface InlineEntity { key: string; metadata: Record<string, any> }

function extractIE(text: string, { extract = true, hyperlink = true, citation = true, latex = true } = {}) {
  if (!extract) return { text, ie: [], inline_entities: [] as InlineEntity[] };

  const createIE = (type: string, ie: any): any => {
    if (type === 'hyperlink') {
      return {
        key: ie.key,
        metadata: {
          display_name: ie.text,
          is_trusted: ie.is_trusted,
          url: ie.url,
          __typename: 'GenAIInlineLinkItem',
        },
      };
    }
    if (type === 'citation') {
      return {
        key: ie.key,
        metadata: {
          reference_id: ie.reference_id,
          reference_url: ie.url,
          reference_title: ie.url,
          reference_display_name: ie.url,
          sources: [],
          __typename: 'GenAISearchCitationItem',
        },
      };
    }
    if (type === 'latex') {
      // Media dimensions come from the URL format "[expr|width|height]<url>"; no image probing here.
      return {
        key: ie.key,
        metadata: {
          latex_expression: ie.text,
          latex_image: {
            url: ie.url,
            width: Number(ie.width) || 400,
            height: Number(ie.height) || 120,
          },
          font_height: Number(ie.font_height) || 83.333333333333,
          padding: Number(ie.padding) || 15,
          __typename: 'GenAILatexItem',
        },
      };
    }
    return null;
  };

  let ie: any[] = [];
  let inline_entities: any[] = [];
  let result = '';
  let last = 0;
  let citation_index = 1;
  let hyperlink_index = 0;
  let latex_index = 0;
  const stack: number[] = [];

  for (let i = 0; i < text.length; i++) {
    if (text[i] === '[' && text[i - 1] !== '\\') {
      stack.push(i);
    } else if (text[i] === ']' && text[i - 1] !== '\\') {
      const start = stack.pop();
      if (start == null) continue;

      if (text[i + 1] === '(' || text[i + 1] === '<') {
        const open = text[i + 1];
        const close = open === '(' ? ')' : '>';
        const type = open === '(' ? 'link' : 'latex';
        let end = i + 2;
        let depth = 1;

        while (end < text.length && depth) {
          if (text[end] === open && text[end - 1] !== '\\') depth++;
          else if (text[end] === close && text[end - 1] !== '\\') depth--;
          end++;
        }
        if (depth) continue;

        const raw = text.slice(start + 1, i).trim();
        const url = text.slice(i + 2, end - 1).trim();

        let key: string;
        let tag: string;
        let data: any;

        if (type === 'latex') {
          if (!latex) continue;
          const [txt = '', width = null, height = null, font_height = null, padding = null] = raw.split('|');
          key = `WA_LATEX_${latex_index++}`;
          tag = `{{${key}}}${txt || 'image'}{{/${key}}}`;
          data = { type: 'latex', ie: { key, text: txt, url, width, height, font_height, padding } };
        } else if (raw) {
          if (!hyperlink) continue;
          const trusted = !url.startsWith('!');
          const cleanUrl = trusted ? url : url.slice(1);
          key = `WA_HYPERLINK_${hyperlink_index++}`;
          tag = `{{${key}}}${cleanUrl}{{/${key}}}`;
          data = { type: 'hyperlink', ie: { key, text: raw, url: cleanUrl, is_trusted: trusted } };
        } else {
          if (!citation) continue;
          key = `WA_CITATION_${citation_index - 1}`;
          tag = `{{${key}}}${url}{{/${key}}}`;
          data = { type: 'citation', ie: { reference_id: citation_index++, key, text: '', url } };
        }

        result += text.slice(last, start) + tag;
        last = end;
        ie.push(data);
        const entity = createIE(data.type, data.ie);
        if (entity) inline_entities.push(entity);
        i = end - 1;
      }
    }
  }

  result += text.slice(last);
  return { text: result, ie, inline_entities };
}

async function waitAllPromises(input: any): Promise<any> {
  const isPromise = (v: any) => v && typeof v.then === 'function';
  const isObject = (v: any) => v && typeof v === 'object';
  const deep = async (v: any): Promise<any> => {
    if (isPromise(v)) return deep(await v);
    if (Array.isArray(v)) return Promise.all(v.map(deep));
    if (isObject(v)) {
      const entries = await Promise.all(Object.entries(v).map(async ([k, val]) => [k, await deep(val)]));
      return Object.fromEntries(entries);
    }
    return v;
  };
  return deep(await input);
}

const KEYWORDS: Record<string, Set<string>> = {
  javascript: new Set(['break', 'case', 'catch', 'continue', 'debugger', 'delete', 'do', 'else', 'finally', 'for', 'function', 'if', 'in', 'instanceof', 'new', 'return', 'switch', 'this', 'throw', 'try', 'typeof', 'var', 'void', 'while', 'with', 'true', 'false', 'null', 'undefined', 'class', 'const', 'let', 'super', 'extends', 'export', 'import', 'yield', 'static', 'constructor', 'async', 'await', 'get', 'set']),
  typescript: new Set(['abstract', 'any', 'as', 'asserts', 'bigint', 'boolean', 'declare', 'enum', 'implements', 'infer', 'interface', 'is', 'keyof', 'module', 'namespace', 'never', 'readonly', 'require', 'number', 'object', 'override', 'private', 'protected', 'public', 'satisfies', 'string', 'symbol', 'type', 'unknown', 'using', 'from', 'break', 'case', 'catch', 'continue', 'do', 'else', 'finally', 'for', 'function', 'if', 'new', 'return', 'switch', 'this', 'throw', 'try', 'var', 'void', 'while', 'class', 'const', 'let', 'extends', 'import', 'export', 'async', 'await']),
  python: new Set(['False', 'None', 'True', 'and', 'as', 'assert', 'async', 'await', 'break', 'class', 'continue', 'def', 'del', 'elif', 'else', 'except', 'finally', 'for', 'from', 'global', 'if', 'import', 'in', 'is', 'lambda', 'nonlocal', 'not', 'or', 'pass', 'raise', 'return', 'try', 'while', 'with', 'yield']),
  java: new Set(['abstract', 'assert', 'boolean', 'break', 'byte', 'case', 'catch', 'char', 'class', 'const', 'continue', 'default', 'do', 'double', 'else', 'enum', 'extends', 'final', 'finally', 'float', 'for', 'goto', 'if', 'implements', 'import', 'instanceof', 'int', 'interface', 'long', 'native', 'new', 'package', 'private', 'protected', 'public', 'return', 'short', 'static', 'strictfp', 'super', 'switch', 'synchronized', 'this', 'throw', 'throws', 'transient', 'try', 'void', 'volatile', 'while']),
  golang: new Set(['break', 'case', 'chan', 'const', 'continue', 'default', 'defer', 'else', 'fallthrough', 'for', 'func', 'go', 'goto', 'if', 'import', 'interface', 'map', 'package', 'range', 'return', 'select', 'struct', 'switch', 'type', 'var']),
  c: new Set(['auto', 'break', 'case', 'char', 'const', 'continue', 'default', 'do', 'double', 'else', 'enum', 'extern', 'float', 'for', 'goto', 'if', 'int', 'long', 'register', 'return', 'short', 'signed', 'sizeof', 'static', 'struct', 'switch', 'typedef', 'union', 'unsigned', 'void', 'volatile', 'while']),
  cpp: new Set(['alignas', 'alignof', 'and', 'auto', 'bool', 'break', 'case', 'catch', 'class', 'const', 'constexpr', 'continue', 'delete', 'do', 'double', 'else', 'enum', 'explicit', 'export', 'extern', 'false', 'float', 'for', 'friend', 'if', 'inline', 'int', 'long', 'mutable', 'namespace', 'new', 'noexcept', 'nullptr', 'operator', 'private', 'protected', 'public', 'return', 'short', 'signed', 'sizeof', 'static', 'struct', 'switch', 'template', 'this', 'throw', 'true', 'try', 'typedef', 'typename', 'union', 'unsigned', 'using', 'virtual', 'void', 'while']),
  php: new Set(['abstract', 'and', 'array', 'as', 'break', 'callable', 'case', 'catch', 'class', 'clone', 'const', 'continue', 'declare', 'default', 'do', 'echo', 'else', 'elseif', 'empty', 'enddeclare', 'endfor', 'endforeach', 'endif', 'endswitch', 'endwhile', 'extends', 'final', 'finally', 'fn', 'for', 'foreach', 'function', 'global', 'goto', 'if', 'implements', 'include', 'include_once', 'instanceof', 'interface', 'match', 'namespace', 'new', 'null', 'or', 'private', 'protected', 'public', 'require', 'require_once', 'return', 'static', 'switch', 'throw', 'trait', 'try', 'use', 'var', 'while', 'yield']),
  rust: new Set(['as', 'break', 'const', 'continue', 'crate', 'else', 'enum', 'extern', 'false', 'fn', 'for', 'if', 'impl', 'in', 'let', 'loop', 'match', 'mod', 'move', 'mut', 'pub', 'ref', 'return', 'self', 'Self', 'static', 'struct', 'super', 'trait', 'true', 'type', 'unsafe', 'use', 'where', 'while']),
  bash: new Set(['if', 'then', 'else', 'elif', 'fi', 'for', 'while', 'do', 'done', 'case', 'esac', 'function', 'in', 'select', 'until', 'break', 'continue', 'return', 'export', 'readonly', 'local', 'declare']),
};

const TYPE_MAP: Record<number, string> = { 0: 'DEFAULT', 1: 'KEYWORD', 2: 'METHOD', 3: 'STR', 4: 'NUMBER', 5: 'COMMENT' };

function tokenizer(code: string, lang = 'javascript') {
  const lower = (lang || '').toLowerCase();
  if (!lang || lang === 'txt' || lang === 'text' || lang === 'plaintext') {
    return {
      codeBlock: [{ codeContent: code, highlightType: 0 }],
      unified_codeBlock: [{ content: code, type: 'DEFAULT' }],
    };
  }

  const keywords = KEYWORDS[lower] || new Set<string>();
  const tokens: Array<{ codeContent: string; highlightType: number }> = [];
  let i = 0;

  const push = (content: string, type: number) => {
    if (!content) return;
    const last = tokens[tokens.length - 1];
    if (last && last.highlightType === type) last.codeContent += content;
    else tokens.push({ codeContent: content, highlightType: type });
  };

  const isIdentifier = (char: string) => {
    if (lower === 'css') return /[a-zA-Z0-9_$-]/.test(char);
    if (lower === 'html') return /[a-zA-Z0-9_$:-]/.test(char);
    return /[a-zA-Z0-9_$]/.test(char);
  };

  while (i < code.length) {
    const c = code[i];

    if (/\s/.test(c)) {
      const s = i;
      while (i < code.length && /\s/.test(code[i])) i++;
      push(code.slice(s, i), 0);
      continue;
    }

    if ((c === '/' && code[i + 1] === '/') || (c === '#' && (lower === 'python' || lower === 'bash'))) {
      const s = i;
      while (i < code.length && code[i] !== '\n') i++;
      push(code.slice(s, i), 5);
      continue;
    }

    if (c === '"' || c === "'" || c === '`') {
      const s = i;
      const q = c;
      i++;
      while (i < code.length) {
        if (code[i] === '\\' && i + 1 < code.length) i += 2;
        else if (code[i] === q) { i++; break; }
        else i++;
      }
      push(code.slice(s, i), 3);
      continue;
    }

    if (/[0-9]/.test(c)) {
      const s = i;
      while (i < code.length && /[0-9._]/.test(code[i])) i++;
      push(code.slice(s, i), 4);
      continue;
    }

    if (/[a-zA-Z_$]/.test(c)) {
      const s = i;
      while (i < code.length && isIdentifier(code[i])) i++;
      const word = code.slice(s, i);

      let type = 0;
      if (keywords.has(word)) type = 1;
      else if (lower === 'css') {
        let j = i;
        while (j < code.length && /\s/.test(code[j])) j++;
        if (code[j] === ':') type = 1;
      } else if (lower === 'html') {
        let p = s - 1;
        while (p >= 0 && /\s/.test(code[p])) p--;
        if (code[p] === '<' || (code[p] === '/' && code[p - 1] === '<')) type = 1;
      }

      if (type === 0) {
        let j = i;
        while (j < code.length && /\s/.test(code[j])) j++;
        if (code[j] === '(') type = 2;
      }

      push(word, type);
      continue;
    }

    push(c, 0);
    i++;
  }

  return {
    codeBlock: tokens,
    unified_codeBlock: tokens.map((t) => ({ content: t.codeContent, type: TYPE_MAP[t.highlightType] })),
  };
}

function toTableMetadata(arr: string[][], opts: { hyperlink?: boolean; citation?: boolean; latex?: boolean } = {}) {
  if (!Array.isArray(arr) || !arr.every((row) => Array.isArray(row) && row.every((cell) => typeof cell === 'string'))) {
    throw new TypeError('Table must be a nested array of strings');
  }
  const { hyperlink = true, citation = true, latex = true } = opts;

  const [header = [], ...rows] = arr;
  const maxLen = Math.max(header.length, ...rows.map((r) => r.length));
  const normalize = (r: string[]) => [...r, ...Array(maxLen - r.length).fill('')];

  const unified_rows = [
    { is_header: true, cells: normalize(header) },
    ...rows.map((r) => ({ is_header: false, cells: normalize(r) })),
  ].map((row) => {
    const markdown_cells = row.cells.map((cell) => {
      const extracted = extractIE(cell, { hyperlink, citation, latex });
      return {
        text: extracted.text,
        ...(extracted.inline_entities.length ? { inline_entities: extracted.inline_entities } : {}),
      };
    });
    return {
      ...row,
      ...(markdown_cells.some((c) => c.inline_entities?.length) ? { markdown_cells } : {}),
    };
  });

  const rowsMeta = unified_rows.map((r) => ({
    items: r.cells,
    ...(r.is_header ? { isHeading: true } : {}),
  }));

  return { title: '', rows: rowsMeta, unified_rows };
}

function newLayout(name: string, data: any, extra: Record<string, any> = {}) {
  return {
    ...extra,
    view_model: {
      [Array.isArray(data) ? 'primitives' : 'primitive']: data,
      __typename: `GenAI${name}LayoutViewModel`,
    },
  };
}

// Media references pass through as plain URLs — no CDN upload in this port.
function passthroughUrl(v: any): string {
  if (typeof v === 'string') return v;
  if (v?.url) return String(v.url);
  return '';
}

export class AIRich {
  private _title = '';
  private _footer = '';
  private _submessages: any[] = [];
  private _sections: any[] = [];
  private _richResponseSources: any[] = [];

  setTitle(title: string): this {
    if (typeof title !== 'string') throw new TypeError('Title must be a string');
    this._title = title;
    return this;
  }

  setFooter(footer: string): this {
    if (typeof footer !== 'string') throw new TypeError('Footer must be a string');
    this._footer = footer;
    return this;
  }

  // Note: rendered as a text section (in the Baileys original, setBody on AIRich was silently unused).
  setBody(body: string): this {
    return this.addText(body);
  }

  addSubmessage(submessage: any): this {
    for (const item of Array.isArray(submessage) ? submessage : [submessage]) {
      if (typeof item !== 'object' || item === null || Array.isArray(item)) {
        throw new TypeError('Submessage must be a plain object or array of plain objects');
      }
      this._submessages.push(item);
    }
    return this;
  }

  addSection(section: any): this {
    for (const item of Array.isArray(section) ? section : [section]) {
      if (typeof item !== 'object' || item === null || Array.isArray(item)) {
        throw new TypeError('Section must be a plain object or array of plain objects');
      }
      this._sections.push(item);
    }
    return this;
  }

  addNewLayout(type: string, data: any, extra: Record<string, any> = {}): this {
    this._sections.push(newLayout(type, data, extra));
    return this;
  }

  addText(text: string, { hyperlink = true, citation = true, latex = true } = {}): this {
    if (typeof text !== 'string') throw new TypeError('Text must be a string');

    // WhatsApp GenAIMarkdownTextUXPrimitive has a ~1024 character limit per section.
    const MAX_LEN = 950;
    if (text.length > MAX_LEN) {
      const paragraphs = text.split('\n');
      let currentChunk = '';
      for (const p of paragraphs) {
        if (currentChunk.length + p.length > MAX_LEN) {
          if (currentChunk.trim()) this._addTextChunk(currentChunk.trimEnd(), { hyperlink, citation, latex });
          currentChunk = p + '\n';
        } else {
          currentChunk += p + '\n';
        }
      }
      if (currentChunk.trim()) this._addTextChunk(currentChunk.trimEnd(), { hyperlink, citation, latex });
      return this;
    }
    return this._addTextChunk(text, { hyperlink, citation, latex });
  }

  private _addTextChunk(text: string, { hyperlink = true, citation = true, latex = true } = {}): this {
    const { text: extractedText, inline_entities } = extractIE(text, { hyperlink, citation, latex });

    this._submessages.push({ messageType: 2, messageText: extractedText });
    this._sections.push(newLayout('Single', {
      text: extractedText,
      ...(inline_entities.length && { inline_entities }),
      __typename: 'GenAIMarkdownTextUXPrimitive',
    }));
    return this;
  }

  addCode(language: string, code: string): this {
    if (typeof language !== 'string' || typeof code !== 'string') {
      throw new TypeError('Language and code must be a string');
    }

    const meta = tokenizer(code, language);
    this._submessages.push({
      messageType: 5,
      codeMetadata: { codeLanguage: language, codeBlocks: meta.codeBlock },
    });
    this._sections.push(newLayout('Single', {
      language,
      code_blocks: meta.unified_codeBlock,
      __typename: 'GenAICodeUXPrimitive',
    }));
    return this;
  }

  addTable(table: string[][]): this {
    if (!Array.isArray(table)) throw new TypeError('Table must be an array');

    const meta = toTableMetadata(table);
    this._submessages.push({
      messageType: 4,
      tableMetadata: { title: meta.title, rows: meta.rows },
    });
    this._sections.push(newLayout('Single', {
      rows: meta.unified_rows,
      __typename: 'GenATableUXPrimitive',
    }));
    return this;
  }

  addSource(sources: any[] = []): this {
    const groups = sources.every((item) => typeof item === 'string') ? [sources] : sources;
    const mapped = (groups as any[][]).map(([icon, url, text]) => ({
      source_type: 'THIRD_PARTY',
      source_display_name: text ?? '',
      source_subtitle: 'AI',
      source_url: url ?? '',
      favicon: {
        url: passthroughUrl(icon ?? ''),
        mime_type: 'image/jpeg',
        width: 16,
        height: 16,
      },
    }));

    this._sections.push(newLayout('Single', {
      sources: mapped,
      __typename: 'GenAISearchResultPrimitive',
    }));
    return this;
  }

  addImage(imageUrl: string | string[]): this {
    const list = (Array.isArray(imageUrl) ? imageUrl : [imageUrl]).map((v) => {
      const url = passthroughUrl(v);
      return { imagePreviewUrl: url, imageHighResUrl: url, sourceUrl: url };
    });

    this._submessages.push({
      messageType: 1,
      gridImageMetadata: {
        gridImageUrl: { imagePreviewUrl: list[0]?.imagePreviewUrl },
        imageUrls: list,
      },
    });

    for (const { imagePreviewUrl } of list) {
      this._sections.push(newLayout('Single', {
        media: { url: imagePreviewUrl, mime_type: 'image/png' },
        imagine_type: 'IMAGE',
        status: { status: 'READY' },
        __typename: 'GenAIImaginePrimitive',
      }));
    }
    return this;
  }

  addTip(text: string): this {
    this._submessages.push({ messageType: 2, messageText: text });
    this._sections.push(newLayout('Single', { text, __typename: 'GenAIMetadataTextPrimitive' }));
    return this;
  }

  addSuggest(suggestion: string | string[], { scroll = true, layout }: { scroll?: boolean; layout?: string } = {}): this {
    const list = Array.isArray(suggestion) ? suggestion : [suggestion];
    const suggest = list.map((text) => ({
      prompt_text: text,
      prompt_type: 'SUGGESTED_PROMPT',
      __typename: 'GenAIFollowUpSuggestionPillPrimitive',
    }));

    const type = layout ?? (suggest.length === 1 ? 'Single' : scroll ? 'HScroll' : 'ActionRow');
    this._sections.push(newLayout(type, type === 'Single' ? suggest[0] : suggest, { __typename: 'GenAIUnifiedResponseSection' }));
    return this;
  }

  async build({ includesUnifiedResponse = true, includesSubmessages = true } = {}): Promise<any> {
    const sections = this._footer
      ? [
        ...(await waitAllPromises(this._sections)),
        newLayout('Single', { text: this._footer, __typename: 'GenAIMetadataTextPrimitive' }),
      ]
      : [...(await waitAllPromises(this._sections))];

    return {
      messageContextInfo: {
        deviceListMetadata: {},
        deviceListMetadataVersion: 2,
        botMetadata: {
          messageDisclaimerText: this._title,
          richResponseSourcesMetadata: { sources: this._richResponseSources },
        },
      },
      botForwardedMessage: {
        message: {
          richResponseMessage: {
            messageType: 1,
            submessages: includesSubmessages ? await waitAllPromises(this._submessages) : [],
            unifiedResponse: {
              data: includesUnifiedResponse
                ? new TextEncoder().encode(JSON.stringify({ response_id: crypto.randomUUID(), sections }))
                : new Uint8Array(),
            },
            contextInfo: {},
          },
        },
      },
    };
  }

  async send(sock: any, jid: string, options: any = {}): Promise<any> {
    const { quoted, includesUnifiedResponse, includesSubmessages, ...rest } = options;
    const msg = await this.build({ includesUnifiedResponse, includesSubmessages });
    const zapoOptions: any = { ...rest };
    if (quoted) zapoOptions.quote = quoted.event ?? quoted;
    return await sock.message.send(jid, msg, zapoOptions);
  }

  static tokenizer = tokenizer;
  static toTableMetadata = toTableMetadata;
  static newLayout = newLayout;
}

export { extractIE, tokenizer, toTableMetadata, newLayout };

/** Attach AIRich factories onto the client, mirroring the SAZA-Bot-JS `inject()`. */
export function inject(sock: any): void {
  try {
    (sock as any).MsgAIRich = () => new AIRich();
    (sock as any).MsgAIRich.AIRich = AIRich;
  } catch {}
}
