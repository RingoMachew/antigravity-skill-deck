import { useEffect, useRef, useState } from 'preact/hooks';
import type { PromptSkillRecord } from './types.js';

export interface VariableModalProps {
  skill: PromptSkillRecord | null;
  variables: readonly string[];
  locale: string;
  onConfirm: (values: Record<string, string>) => void;
  onCancel: () => void;
}

export function VariableModal({
  skill,
  variables,
  locale,
  onConfirm,
  onCancel,
}: VariableModalProps) {
  const [values, setValues] = useState<Record<string, string>>({});
  const firstInputRef = useRef<HTMLInputElement | null>(null);
  const isZh = locale.toLowerCase().startsWith('zh');

  useEffect(() => {
    if (!skill) return;
    const init: Record<string, string> = {};
    for (const v of variables) {
      init[v] = '';
    }
    setValues(init);
    requestAnimationFrame(() => {
      firstInputRef.current?.focus();
    });
  }, [skill?.id, variables.join('|')]);

  if (!skill || variables.length === 0) {
    return null;
  }

  const handleSubmit = (e: Event) => {
    e.preventDefault();
    onConfirm(values);
  };

  return (
    <div
      class="sd-var-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={skill.name}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          onCancel();
        }
      }}
    >
      <form class="sd-var-card" onSubmit={handleSubmit}>
        <div class="sd-var-header">
          <span class="sd-var-title">/{skill.command}</span>
          <span class="sd-var-subtitle">{isZh ? '填写模板参数' : 'Fill template parameters'}</span>
        </div>

        <div class="sd-var-fields">
          {variables.map((varName, index) => (
            <label key={varName} class="sd-var-field">
              <span class="sd-var-label">{`{{${varName}}}`}</span>
              <input
                ref={index === 0 ? firstInputRef : undefined}
                type="text"
                class="sd-var-input"
                value={values[varName] ?? ''}
                placeholder={isZh ? `输入 ${varName}...` : `Enter ${varName}...`}
                onInput={(e) => {
                  const val = (e.currentTarget as HTMLInputElement).value;
                  setValues((prev) => ({ ...prev, [varName]: val }));
                }}
              />
            </label>
          ))}
        </div>

        <div class="sd-var-actions">
          <button type="button" class="sd-var-btn" onClick={onCancel}>
            {isZh ? '取消' : 'Cancel'}
          </button>
          <button type="submit" class="sd-var-btn sd-var-btn-primary">
            {isZh ? '插入' : 'Insert'}
          </button>
        </div>
      </form>
    </div>
  );
}

export const VARIABLE_MODAL_STYLES = `
.sd-var-backdrop {
  position: fixed;
  inset: 0;
  z-index: 2147483647;
  background: rgba(0, 0, 0, 0.35);
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: auto;
}
.sd-var-card {
  width: min(420px, calc(100vw - 32px));
  background: var(--sd-bg);
  color: var(--sd-text-primary);
  border: 1px solid var(--sd-border);
  border-radius: 12px;
  box-shadow: var(--sd-shadow);
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
}
.sd-var-header {
  display: flex;
  align-items: baseline;
  gap: 8px;
}
.sd-var-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--sd-accent);
}
.sd-var-subtitle {
  font-size: 12px;
  color: var(--sd-text-secondary);
}
.sd-var-fields {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.sd-var-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.sd-var-label {
  font-size: 12px;
  font-weight: 500;
  color: var(--sd-text-secondary);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
.sd-var-input {
  height: 32px;
  padding: 0 10px;
  border-radius: 7px;
  border: 1px solid var(--sd-border);
  background: var(--sd-bg-elevated);
  color: var(--sd-text-primary);
  font-size: 13px;
  outline: none;
}
.sd-var-input:focus {
  border-color: var(--sd-accent);
}
.sd-var-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 4px;
}
.sd-var-btn {
  height: 30px;
  padding: 0 12px;
  border-radius: 7px;
  border: 1px solid var(--sd-border);
  background: transparent;
  color: var(--sd-text-primary);
  font-size: 12.5px;
  cursor: pointer;
}
.sd-var-btn:hover {
  background: var(--sd-bg-hover);
}
.sd-var-btn-primary {
  background: var(--sd-accent);
  border-color: var(--sd-accent);
  color: #ffffff;
  font-weight: 500;
}
.sd-var-btn-primary:hover {
  opacity: 0.92;
  background: var(--sd-accent);
}
`;
