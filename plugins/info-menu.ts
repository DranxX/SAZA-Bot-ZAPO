// By DranxX Creative
import config from '../src/lib/config.ts';
import { getAllPlugins, type LoadedPlugin } from '../src/lib/pluginLoader.ts';
import type { Plugin } from '../src/lib/types.ts';

const SECTIONS = [
  { title: 'AI', categories: ['ai'], order: ['ai', 'dai', 'sai', 'cai', 'mimo'] },
  { title: 'Information', categories: ['info'], order: ['profile', 'menu', 'msgbuild', 'tourl'] },
  { title: 'Utility', categories: ['utility'], order: ['ping', 'speed'] },
  { title: 'Downloader', categories: ['downloader'], order: ['ghdl', 'tiktok'] },
];
const OWNER_ORDER = ['$', 'ban', 'unban', 'listban', 'addprem', 'delprem', 'listprem', 'get', 'set', 'setp', 'del', 'say', 'resend'];
const SUFFIXES: Record<string, string> = { ai: ', @tag <prompt>' };

export default {
  command: ['menu', 'help'],
  description: 'Tampilkan daftar semua command',
  category: 'info',
  handler: async (message: any, { prefix, isOwner, args }: any) => {
    const arg = (args[0] || '').toLowerCase().trim();

    // `<prefix>help <command>` shows one command in detail, which is what a new
    // user needs for the longer commands (.tema, .rstc, .runraw).
    const target = getAllPlugins().find((p) =>
      [...(p.command || []), ...((p.aliases as string[]) || [])].map((c) => String(c).toLowerCase()).includes(arg),
    );
    if (target) {
      const names = target.command.map((c) => (c === '$' ? c : prefix + c)).join(', ');
      const lines = ['╭─── ' + config.name + ' ───', '│', '│ *' + names + '*'];
      if (target.aliases?.length) lines.push('│ Alias: ' + target.aliases.map((a) => prefix + a).join(', '));
      const category = String(target.category || '');
      lines.push('│ Kategori: ' + category.charAt(0).toUpperCase() + category.slice(1));
      if (target.description) lines.push('│', '│ ' + target.description);
      if (target.usage) {
        lines.push('│', '│ *Cara pakai*');
        for (const line of String(target.usage).replaceAll('{p}', prefix).split('\n')) lines.push('│ ' + line);
      }
      lines.push('╰────────────────');
      return message.reply(lines.join('\n'));
    }

    if (!['', 'all', 'ai', 'info', 'information', 'utility', 'downloader', 'owner'].includes(arg)) return;

    const plugins = getAllPlugins().filter(
      (p) => p.command.length && p.category !== 'hidden' && !(p.hidden && p.hidden()),
    );
    const used = new Set<LoadedPlugin>();
    const all: Array<{ title: string; key: string; plugins: LoadedPlugin[] }> = [];

    for (const def of SECTIONS) {
      const list = plugins.filter((p) => def.categories.includes(p.category!)).sort((a, b) => {
        const ai = def.order.indexOf(a.command[0]);
        const bi = def.order.indexOf(b.command[0]);
        const na = ai === -1 ? Number.MAX_SAFE_INTEGER : ai;
        const nb = bi === -1 ? Number.MAX_SAFE_INTEGER : bi;
        return na !== nb ? na - nb : a.command[0].localeCompare(b.command[0]);
      });
      if (list.length) { list.forEach((p) => used.add(p)); all.push({ title: def.title, key: def.title.toLowerCase(), plugins: list }); }
    }

    const extra = [...new Set(plugins.filter((p) => !used.has(p) && p.category !== 'owner').map((p) => p.category!))].sort();
    for (const cat of extra) {
      const list = plugins.filter((p) => !used.has(p) && p.category === cat).sort((a, b) => a.command[0].localeCompare(b.command[0]));
      if (list.length) all.push({ title: cat.charAt(0).toUpperCase() + cat.slice(1), key: cat.toLowerCase(), plugins: list });
    }

    if (isOwner) {
      const owner = plugins.filter((p) => p.category === 'owner').sort((a, b) => {
        const ai = OWNER_ORDER.indexOf(a.command[0]);
        const bi = OWNER_ORDER.indexOf(b.command[0]);
        const na = ai === -1 ? Number.MAX_SAFE_INTEGER : ai;
        const nb = bi === -1 ? Number.MAX_SAFE_INTEGER : bi;
        return na !== nb ? na - nb : a.command[0].localeCompare(b.command[0]);
      });
      if (owner.length) all.push({ title: 'Owner', key: 'owner', plugins: owner });
    }

    let visible = all;
    if (arg && arg !== 'all') {
      const map: Record<string, string> = { ai: 'ai', info: 'information', information: 'information', utility: 'utility', downloader: 'downloader', owner: 'owner' };
      visible = map[arg] ? all.filter((s) => s.key === map[arg]) : [];
    }
    if (!visible.length) return;

    const lines = ['╭─── ' + config.name + ' ───', '│', '│ Status: ' + config.status, '│ Prefix: ' + prefix];
    for (const s of visible) {
      lines.push('│', '│ *' + s.title + '*');
      for (const p of s.plugins) {
        const cmds = p.command.map((c) => (c === '$' ? c : prefix + c)).join(', ');
        lines.push('│ ▸ ' + cmds + (SUFFIXES[p.command[0]] || '') + (p.description ? ' — ' + p.description : ''));
      }
    }
    lines.push('│', '│ ' + prefix + 'help <command> — detail satu command', '│', '│ _Saza-Bot Template (zapo TS)_', '╰────────────────');
    await message.reply(lines.join('\n'));
  },
} satisfies Plugin;
