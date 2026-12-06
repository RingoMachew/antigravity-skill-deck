import { createTranslator, type MessageKey } from './i18n/index.js';
import type { SkillItem } from './types.js';

interface BuiltinCommandDef {
  command: string;
  descriptionKey: MessageKey;
}

const BUILTIN_SLASH_COMMANDS: ReadonlyArray<BuiltinCommandDef> = [
  { command: 'plan', descriptionKey: 'builtin.plan' },
  { command: 'grill-me', descriptionKey: 'builtin.grillMe' },
  { command: 'btw', descriptionKey: 'builtin.btw' },
  { command: 'goal', descriptionKey: 'builtin.goal' },
  { command: 'compact', descriptionKey: 'builtin.compact' },
  { command: 'schedule', descriptionKey: 'builtin.schedule' },
  { command: 'browser', descriptionKey: 'builtin.browser' },
  { command: 'teamwork', descriptionKey: 'builtin.teamwork' },
  { command: 'swarm', descriptionKey: 'builtin.swarm' },
  { command: 'learn', descriptionKey: 'builtin.learn' },
  { command: 'boost', descriptionKey: 'builtin.boost' },
  { command: 'plugin', descriptionKey: 'builtin.plugin' },
  { command: 'automation', descriptionKey: 'builtin.automation' },
];

export function getBuiltinCommands(locale?: string): SkillItem[] {
  const t = createTranslator(locale);
  const sourceLabel = t('scanner.source.builtinCommand');

  return BUILTIN_SLASH_COMMANDS.map((def) => ({
    id: `builtin:${def.command}`,
    command: def.command,
    name: def.command,
    description: t(def.descriptionKey),
    descriptionKey: def.descriptionKey,
    sourceKind: 'builtin-command',
    category: 'builtin',
    sourceLabel,
    sourceLabelKey: 'scanner.source.builtinCommand',
    iconKind: 'builtin',
  }));
}
