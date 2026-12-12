import type {
  ButtonHTMLAttributes,
  HTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
} from 'react';

/**
 * Basis-Komponenten (React-Primitives) — siehe DESIGN_SYSTEM.md §6.
 *
 * In TSX nur diese Komponenten für Cards, Buttons, 3D-Buttons, Chips und
 * Eingabefelder verwenden — keine rohen `card border border-base-300 …`-Klassen
 * und keine `btn-3d btn-primary`-Kombinationen mehr. Alle visuellen Tokens
 * (Farben, Radius, Schatten, Glow) kommen aus design-mci/components.css.
 */

/* ── Card ─────────────────────────────────────────────────────── */

export type CardVariant = 'default' | 'flat' | 'elevated' | 'tinted' | 'accent-bar' | 'active';

type CardProps = {
  as?: 'section' | 'div';
  variant?: CardVariant;
  /** kompakte Karte: p-4 statt p-6 (Default) */
  compact?: boolean;
  className?: string;
  children?: ReactNode;
} & HTMLAttributes<HTMLElement>;

export function Card({ as, variant = 'default', compact = false, className = '', children, ...rest }: CardProps) {
  const Tag = as ?? 'section';
  const cls = ['card', variant !== 'default' ? `card--${variant}` : '', compact ? 'p-4' : '', className]
    .filter(Boolean)
    .join(' ');
  return (
    <Tag className={cls} {...rest}>
      {children}
    </Tag>
  );
}

/* ── Button (flach: daisyUI-Varianten) ────────────────────────── */

export type BtnVariant = 'primary' | 'outline' | 'ghost' | 'error' | 'success' | 'accent' | 'secondary';
export type BtnSize = 'xs' | 'sm' | 'md' | 'lg';

type BtnProps = {
  variant?: BtnVariant;
  size?: BtnSize;
  /** Icon-Button (rund) */
  circle?: boolean;
  className?: string;
  children?: ReactNode;
} & ButtonHTMLAttributes<HTMLButtonElement>;

export function Btn({ variant, size, circle = false, className = '', children, ...rest }: BtnProps) {
  const cls = ['btn', variant ? `btn-${variant}` : '', size ? `btn-${size}` : '', circle ? 'btn-circle' : '', className]
    .filter(Boolean)
    .join(' ');
  return (
    <button type="button" className={cls} {...rest}>
      {children}
    </button>
  );
}

/* ── 3D-Button („Clay“ — primäre CTAs) ────────────────────────── */

export type Btn3dVariant = 'primary' | 'accent' | 'paper' | 'outline' | 'icon';
export type Btn3dSize = 'sm' | 'md' | 'lg';

type Btn3dProps = {
  /** primary ist Default — nie zusätzlich btn-primary setzen */
  variant?: Btn3dVariant;
  size?: Btn3dSize;
  className?: string;
  children?: ReactNode;
} & ButtonHTMLAttributes<HTMLButtonElement>;

export function Btn3d({ variant = 'primary', size = 'md', className = '', children, ...rest }: Btn3dProps) {
  const cls = [
    'btn',
    'btn-3d',
    variant !== 'primary' ? `btn-3d--${variant}` : '',
    size !== 'md' ? `btn-3d--${size}` : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <button type="button" className={cls} {...rest}>
      {children}
    </button>
  );
}

/* ── Chip (Toggle mit Check-Kreis — Auswahl nur über aria-pressed) ── */

type Chip3dProps = {
  pressed: boolean;
  className?: string;
  children?: ReactNode;
} & ButtonHTMLAttributes<HTMLButtonElement>;

export function Chip3d({ pressed, className = '', children, ...rest }: Chip3dProps) {
  return (
    <button type="button" aria-pressed={pressed} className={`chip-3d ${className}`} {...rest}>
      <span className="chip-dot" aria-hidden="true">
        ✓
      </span>
      {children}
    </button>
  );
}

/* ── Eingabefelder (3D-Feld: 1px Rand + 3px Unterkante) ───────── */

export function Input3d({ className = '', ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={`input field-3d ${className}`} {...rest} />;
}

export function Select3d({ className = '', children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={`select field-3d ${className}`} {...rest}>
      {children}
    </select>
  );
}
