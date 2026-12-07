// By DranxX Creative
import fs from 'fs';
import path from 'path';

const CONFIG_PATH = path.join(process.cwd(), 'config.json');

const STATUS_ALIASES: Record<string, string> = {
  public: 'public', ponly: 'ponly', pconly: 'ponly',
  gonly: 'gonly', gconly: 'gonly',
  self: 'self', selfonly: 'self',
};

export function normalizeStatus(s: string): string {
  return STATUS_ALIASES[s] || 'public';
}

export interface CallsConfig {
  mode: 'reject' | 'ignore';
  notifyOwner: boolean;
}

export interface AppConfig {
  name: string;
  owner: string;
  bot: string;
  prefix: string;
  status: string;
  autoread: string;
  loginMethod: string;
  pairClient: string;
  rvoEnabled?: boolean;
  passkeyHosts?: string[];
  markdown: boolean;
  antispam: Record<string, any>;
  commandGate: Record<string, any>;
  calls: CallsConfig;
  [key: string]: any;
}

export function saveConfig(cfg: AppConfig): void {
  try { fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2) + '\n', 'utf-8'); }
  catch (e: any) { console.error('[config] save failed:', e.message); }
}

export function reloadConfig(): AppConfig {
  return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf-8'));
}

let _config: AppConfig = (() => {
  try {
    return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf-8'));
  } catch {
    return {
      name: 'Template',
      owner: '', bot: '', prefix: '.', status: 'public',
      autoread: 'enable', loginMethod: 'qr', pairClient: 'web', markdown: true,
      antispam: {}, commandGate: {}, calls: { mode: 'reject', notifyOwner: true },
    } as AppConfig;
  }
})();

// Warning: config is a live singleton — owner plugins mutate it in place and persist via saveConfig.
export default _config;
