// By DranxX Creative
/**
 * AI Rich Response demo — zapo port.
 * Note vs the Baileys version: native-flow buttons/carousel are not available
 * through zapo's typed send path, so those demo modes are omitted here.
 */
import { AIRich } from '../src/lib/messageBuilder.ts';
import type { Plugin } from '../src/lib/types.ts';

const DEMOS: Record<string, { label: string; build: (ai: AIRich) => AIRich }> = {
  text: {
    label: 'Format Teks',
    build: (ai) => ai.setTitle('Format Teks').setBody('*Ini teks tebal*\n_Ini teks miring_\n*_Ini tebal + miring_*\n~Ini teks dicoret~\n\nGunakan *bold* untuk penekanan,\n_italic_ untuk istilah asing.'),
  },
  code: {
    label: 'Syntax Highlight',
    build: (ai) => ai.setTitle('Kode JavaScript').addCode('javascript', 'function formatUptime(detik) {\n  const jam = Math.floor(detik / 3600);\n  const menit = Math.floor((detik % 3600) / 60);\n  const sisa = detik % 60;\n  return `${jam}j ${menit}m ${sisa}d`;\n}\n\nconsole.log(formatUptime(3661));\n// → 1j 1m 1d'),
  },
  table: {
    label: 'Tabel',
    build: (ai) => ai.setTitle('Daftar Command').addTable([['Command', 'Kategori', 'Fungsi'], ['.menu', 'Info', 'Tampilkan menu'], ['.ping', 'Utility', 'Cek respon bot'], ['.ai', 'AI', 'Chat dengan AI']]),
  },
  combined: {
    label: 'Kombinasi',
    build: (ai) => ai.setTitle('Demo Kombinasi').addText('Pesan ini menggabungkan teks berformat dan code block:').addCode('javascript', 'const sapa = (nama) =>\n  `Halo, ${nama}!`;\n\nconsole.log(sapa("Dunia"));').addText('Semua dalam *satu* rich message.'),
  },
  latex: {
    label: 'LaTeX Formula',
    build: (ai) => ai.setTitle('LaTeX Rendering')
      .addText('AIRich mendukung render *LaTeX formula* via inline entity.\n\nContoh: [E=mc^{2}|400|100]<https://latex.codecogs.com/png.latex?\\dpi{150}\\bg{white}E%3Dmc^{2}>')
      .addTip('Format: [label|width|height]<url PNG image> — LaTeX dirender sebagai gambar via codecogs. URL harus valid PNG.'),
  },
};

const KEYS = Object.keys(DEMOS);
const FULL_MODES = ['airich', 'newlayout', 'all'];

export default {
  command: ['msgbuild', 'airich'],
  description: 'Demo AI Rich Response',
  category: 'info',
  parallel: true,

  handler: async (message, { sock, q, prefix, commandName }) => {
    const arg = (q || '').toLowerCase().trim();
    const chat = message.chat;

    if (FULL_MODES.includes(arg)) return runFullTest(message, sock, arg, chat);

    if (!arg || arg === 'help' || !KEYS.includes(arg)) {
      const ai = new AIRich();
      ai.setTitle('Message Builder');
      ai.addText('Demo fitur *AI Rich Response*.\n\n*Sub-perintah:*');
      for (const k of KEYS) ai.addText(`▸ ${prefix}${commandName} ${k} — ${DEMOS[k].label}`);
      ai.addText(`\n*Full test:* ${prefix}${commandName} [airich|newlayout|all]`);
      return ai.send(sock, chat, { quoted: message });
    }

    const demo = DEMOS[arg];
    const ai = new AIRich();
    demo.build(ai);
    await ai.send(sock, chat, { quoted: message });
  },
} satisfies Plugin;

// ── Full test runner ────────────────────────────────────────────────────

async function runFullTest(m: any, sock: any, mode: string, chat: string) {
  if (mode === 'airich' || mode === 'all') {
    await new AIRich()
      .setTitle('Message Builder (zapo TS)').setFooter('SazaBot Template')
      .addSuggest(['Bot Info', 'All Categories', 'Active Settings'], { scroll: true })
      .addTip('Pro Tip: Tap suggestions below to navigate quickly!')
      .addText('# Message Builder Showcase\n## Dynamic GenAI Layout\n* **Hyperlink**: Visit [Google](https://google.com)\n* **Citation**: [](https://www.rizzy.eu.org)')
      .addCode('typescript', 'class SazaBot {\n  static init(): void {\n    console.log("zapo + TypeScript active!");\n  }\n}')
      .addTable([['RUNTIME', 'LIBRARY', 'LANGUAGE'], ['Bun', 'zapo', 'TypeScript']])
      .addSource([['https://files.catbox.moe/5da9um.png', 'https://github.com', 'GitHub Source']])
      .addImage('https://files.catbox.moe/5da9um.png')
      .send(sock, chat, { quoted: m });
    if (mode !== 'all') return;
  }

  if (mode === 'newlayout' || mode === 'all') {
    const rich = new AIRich();
    rich.setTitle('newLayout() Demo').setFooter('SazaBot Template');
    rich.addSubmessage({ messageType: 2, messageText: 'Manual text via newLayout' });
    rich.addSection(AIRich.newLayout('Single', { text: '# Manual Text Section\nAdded via `AIRich.newLayout()`.', __typename: 'GenAIMarkdownTextUXPrimitive' }));
    const meta = AIRich.tokenizer('// newLayout code demo\nrich.addNewLayout("Single", data);', 'javascript');
    rich.addSubmessage({ messageType: 5, codeMetadata: { codeLanguage: 'javascript', codeBlocks: meta.codeBlock } });
    rich.addSection(AIRich.newLayout('Single', { language: 'javascript', code_blocks: meta.unified_codeBlock, __typename: 'GenAICodeUXPrimitive' }));
    const tMeta = AIRich.toTableMetadata([['METHOD', 'LAYOUT', 'USE CASE'], ['newLayout("Single")', 'Single', 'Text, Code'], ['newLayout("HScroll")', 'HScroll', 'Carousel'], ['newLayout("ActionRow")', 'ActionRow', 'Suggestions']]);
    rich.addSubmessage({ messageType: 4, tableMetadata: { title: '', rows: tMeta.rows } });
    rich.addSection(AIRich.newLayout('Single', { rows: tMeta.unified_rows, __typename: 'GenATableUXPrimitive' }));
    rich.addSection(AIRich.newLayout('ActionRow', [
      { prompt_text: 'Single', prompt_type: 'SUGGESTED_PROMPT', __typename: 'GenAIFollowUpSuggestionPillPrimitive' },
      { prompt_text: 'HScroll', prompt_type: 'SUGGESTED_PROMPT', __typename: 'GenAIFollowUpSuggestionPillPrimitive' },
      { prompt_text: 'ActionRow', prompt_type: 'SUGGESTED_PROMPT', __typename: 'GenAIFollowUpSuggestionPillPrimitive' },
    ]));
    await rich.send(sock, chat, { quoted: m });
  }
}
