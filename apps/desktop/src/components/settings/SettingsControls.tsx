import type { ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

interface SettingsSectionHeaderProps {
  title: string;
  subtitle?: string;
}

export function SettingsSectionHeader({ title, subtitle }: SettingsSectionHeaderProps) {
  return (
    <header className="mgs-section-header">
      <h2 className="mgs-section-title">{title}</h2>
      {subtitle && <p className="mgs-section-subtitle">{subtitle}</p>}
    </header>
  );
}

interface SettingsGroupProps {
  title: string;
  subtitle?: ReactNode;
  headerAction?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}

export function SettingsGroup({
  title,
  subtitle,
  headerAction,
  children,
  footer,
}: SettingsGroupProps) {
  return (
    <section className="mgs-group">
      <div className="mgs-group-header">
        <div>
          <h3 className="mgs-group-title">{title}</h3>
          {subtitle && <p className="mgs-group-subtitle">{subtitle}</p>}
        </div>
        {headerAction && <div className="mgs-group-action">{headerAction}</div>}
      </div>
      <div className="mgs-card-list">{children}</div>
      {footer && <div className="mgs-group-footer">{footer}</div>}
    </section>
  );
}

interface SettingsRowProps {
  title: ReactNode;
  description?: ReactNode;
  meta?: ReactNode;
  control: ReactNode;
  vertical?: boolean;
  htmlFor?: string;
}

export function SettingsRow({
  title,
  description,
  meta,
  control,
  vertical = false,
  htmlFor,
}: SettingsRowProps) {
  return (
    <div className={`mgs-row ${vertical ? 'mgs-row--vertical' : ''}`}>
      <div className="mgs-row-copy">
        {htmlFor ? (
          <label className="mgs-row-title" htmlFor={htmlFor}>
            {title}
          </label>
        ) : (
          <div className="mgs-row-title">{title}</div>
        )}
        {description && <div className="mgs-row-desc">{description}</div>}
        {meta && <div className="mgs-row-meta">{meta}</div>}
      </div>
      <div className="mgs-row-control">{control}</div>
    </div>
  );
}

interface SettingsToggleProps {
  id?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  ariaLabel: string;
  disabled?: boolean;
}

export function SettingsToggle({
  id,
  checked,
  onChange,
  ariaLabel,
  disabled = false,
}: SettingsToggleProps) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      className={`mgs-toggle ${checked ? 'mgs-toggle--on' : ''}`}
      onClick={() => onChange(!checked)}
    >
      <span className="mgs-toggle-thumb" />
    </button>
  );
}

export interface SegmentedOption<T extends string> {
  value: T;
  label: ReactNode;
  ariaLabel?: string;
}

interface SettingsSegmentedProps<T extends string> {
  value: T;
  options: readonly SegmentedOption<T>[];
  onChange: (value: T) => void;
  ariaLabel: string;
  compactIcons?: boolean;
}

export function SettingsSegmented<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  compactIcons = false,
}: SettingsSegmentedProps<T>) {
  return (
    <div
      className={`mgs-segmented ${compactIcons ? 'mgs-segmented--icons' : ''}`}
      role="radiogroup"
      aria-label={ariaLabel}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={opt.ariaLabel ?? (typeof opt.label === 'string' ? opt.label : opt.value)}
            className={`mgs-segmented-btn ${active ? 'mgs-segmented-btn--active' : ''}`}
            onClick={() => onChange(opt.value)}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export interface SelectOption {
  value: string;
  label: string;
}

interface SettingsSelectProps {
  id?: string;
  value: string;
  options: readonly SelectOption[];
  onChange: (value: string) => void;
  ariaLabel: string;
  disabled?: boolean;
}

export function SettingsSelect({
  id,
  value,
  options,
  onChange,
  ariaLabel,
  disabled = false,
}: SettingsSelectProps) {
  return (
    <div className="mgs-select-wrap">
      <select
        id={id}
        className="mgs-select"
        aria-label={ariaLabel}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
      <ChevronDown size={12} className="mgs-select-chevron" aria-hidden="true" />
    </div>
  );
}

interface SettingsActionButtonProps {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  ariaLabel?: string;
}

export function SettingsActionButton({
  label,
  onClick,
  disabled = false,
  ariaLabel,
}: SettingsActionButtonProps) {
  return (
    <button
      type="button"
      className="mgs-pill-btn"
      disabled={disabled}
      aria-label={ariaLabel ?? label}
      onClick={onClick}
    >
      {label}
    </button>
  );
}

interface SettingsSliderProps {
  id?: string;
  value: number;
  min?: number;
  max?: number;
  onChange: (value: number) => void;
  ariaLabel: string;
  suffix?: string;
}

export function SettingsSlider({
  id,
  value,
  min = 0,
  max = 100,
  onChange,
  ariaLabel,
  suffix = '%',
}: SettingsSliderProps) {
  const clamped = Math.max(min, Math.min(max, value));
  const pct = max > min ? ((clamped - min) / (max - min)) * 100 : 0;
  return (
    <div className="mgs-slider-wrap">
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        value={clamped}
        aria-label={ariaLabel}
        className="mgs-slider"
        style={{
          background: `linear-gradient(to right, var(--accent) 0%, var(--accent) ${pct}%, var(--border-strong) ${pct}%, var(--border-strong) 100%)`,
        }}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <span className="mgs-slider-value">
        {clamped}
        {suffix}
      </span>
    </div>
  );
}

interface SettingsColorInputProps {
  id?: string;
  value: string;
  onChange: (hex: string) => void;
  ariaLabel: string;
}

export function SettingsColorInput({ id, value, onChange, ariaLabel }: SettingsColorInputProps) {
  const normalized = /^#[0-9A-Fa-f]{6}$/.test(value) ? value.toUpperCase() : '#000000';
  return (
    <div className="mgs-color-pill">
      <label className="mgs-color-swatch" style={{ backgroundColor: normalized }}>
        <input
          type="color"
          aria-label={`${ariaLabel} color picker`}
          value={normalized}
          className="mgs-color-native"
          onChange={(e) => onChange(e.target.value.toUpperCase())}
        />
      </label>
      <input
        id={id}
        type="text"
        aria-label={ariaLabel}
        value={value}
        maxLength={7}
        className="mgs-color-hex"
        onChange={(e) => onChange(e.target.value.toUpperCase())}
      />
    </div>
  );
}
