import { createTranslator } from '@skilldeck/core';
import { SlashIcon } from './icons.js';

export interface TriggerButtonProps {
  isOpen: boolean;
  activeSkillCount: number;
  locale?: string;
  onToggle: () => void;
}

export function TriggerButton({ isOpen, activeSkillCount, locale, onToggle }: TriggerButtonProps) {
  const t = createTranslator(locale);
  const tooltip =
    activeSkillCount > 0
      ? t('ui.trigger.tooltipActive', { count: activeSkillCount })
      : t('ui.trigger.tooltip');

  return (
    <button
      type="button"
      class="sd-trigger-btn"
      data-open={isOpen ? 'true' : 'false'}
      aria-label={t('ui.trigger.label')}
      aria-expanded={isOpen}
      aria-haspopup="listbox"
      title={tooltip}
      onMouseDown={(e) => {
        // Preserve composer selection / focus cleanly
        e.preventDefault();
      }}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onToggle();
      }}
    >
      <SlashIcon />
      {activeSkillCount > 0 && <span class="sd-trigger-dot" aria-hidden="true" />}
    </button>
  );
}
