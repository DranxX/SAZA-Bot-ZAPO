// By DranxX Creative
/**
 * Plugin loader — scans plugins/ for .ts/.js files exporting a default Plugin.
 * Reloads are debounced (150 ms per file, last event wins) and syntax-checked
 * (Bun transpiler scan) before import — a broken file keeps the old version.
 */
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';
import type { Plugin } from './types.ts';

const PLUGINS_DIR = path.join(process.cwd(), 'plugins');

const commandMap = new Map<string, Plugin>();
const pluginFiles = new Map<string, LoadedPlugin>();
const plugins: LoadedPlugin[] = [];
let pluginVersion = 0;

// A loaded plugin has a normalized string[] command list (see loadPlugin).
export interface LoadedPlugin extends Plugin {
  command: string[];
}

function syntaxCheck(code: string, filePath: string): string | null {
  if (typeof Bun !== 'undefined') {
    try {
      const loader = filePath.endsWith('.tsx') ? 'tsx' : filePath.endsWith('.ts') ? 'ts' : 'js';
      new Bun.Transpiler({ loader: loader as any }).scan(code);
      return null;
    } catch (e: any) {
      return e.message;
    }
  }
  return null; // Node: import() failure acts as the check
}

async function loadPlugin(filePath: string): Promise<void> {
  try {
    const code = fs.readFileSync(filePath, 'utf-8');
    const syntaxErr = syntaxCheck(code, filePath);
    if (syntaxErr) {
      console.error('[plugin]', path.basename(filePath), 'syntax error:', String(syntaxErr).split('\n')[0]);
      return;
    }
    const mod = await import(pathToFileURL(filePath).href + '?t=' + Date.now());
    const p: Plugin | undefined = mod.default;
    if (!p?.command || !p?.handler) { console.log('[plugin] skip', path.basename(filePath)); return; }

    const old = pluginFiles.get(filePath);
    if (old) {
      plugins.splice(plugins.indexOf(old), 1);
      asArray(old.command).forEach((c) => commandMap.delete(c));
      asArray((old as any).aliases).forEach((a) => commandMap.delete(a));
    }

    const cmds = asArray(p.command);
    p.command = cmds;
    cmds.forEach((c) => commandMap.set(c, p));
    asArray((p as any).aliases).forEach((a) => commandMap.set(a, p));
    pluginFiles.set(filePath, p as LoadedPlugin);
    plugins.push(p as LoadedPlugin);
    pluginVersion++;
    console.log('[plugin]', path.basename(filePath), '→', cmds.join(', '));
  } catch (err: any) {
    console.error('[plugin]', path.basename(filePath), err.message);
  }
}

function unloadPlugin(filePath: string): void {
  const p = pluginFiles.get(filePath);
  if (!p) return;
  plugins.splice(plugins.indexOf(p), 1);
  asArray(p.command).forEach((c) => commandMap.delete(c));
  pluginFiles.delete(filePath);
  pluginVersion++;
}

function asArray(command: string | string[] | undefined): string[] {
  return Array.isArray(command) ? command : command ? [command] : [];
}

export async function loadAllPlugins(): Promise<void> {
  if (!fs.existsSync(PLUGINS_DIR)) fs.mkdirSync(PLUGINS_DIR, { recursive: true });
  const files = fs.readdirSync(PLUGINS_DIR).filter((f) => f.endsWith('.ts') || f.endsWith('.js'));
  for (const f of files) await loadPlugin(path.join(PLUGINS_DIR, f));
  console.log('[plugin]', plugins.length, 'plugins,', commandMap.size, 'commands');
}

export async function watchPlugins(): Promise<any | null> {
  let c: any;
  try { c = (await import('chokidar')).default; } catch { return null; }
  const w = c.watch('./plugins', { ignored: /(^|[/\\])\..*/, persistent: true, ignoreInitial: true });
  const ext = (fp: string) => fp.endsWith('.ts') || fp.endsWith('.js');
  const pending = new Map<string, any>();
  const schedule = (fp: string, action: 'load' | 'unload') => {
    const t = pending.get(fp);
    if (t) clearTimeout(t);
    pending.set(fp, setTimeout(() => {
      pending.delete(fp);
      if (action === 'load') loadPlugin(path.resolve(fp));
      else unloadPlugin(path.resolve(fp));
    }, 150));
  };
  w.on('add', (fp: string) => { if (ext(fp)) schedule(fp, 'load'); });
  w.on('change', (fp: string) => { if (ext(fp)) schedule(fp, 'load'); });
  w.on('unlink', (fp: string) => { if (ext(fp)) schedule(fp, 'unload'); });
  return w;
}

export function getPlugin(c: string): Plugin | undefined {
  return commandMap.get(c);
}

export function getAllPlugins(): LoadedPlugin[] {
  return plugins;
}

export function getPluginVersion(): number {
  return pluginVersion;
}
