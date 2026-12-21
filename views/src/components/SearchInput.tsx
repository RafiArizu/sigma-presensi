import { useId, useRef } from 'react';
import styles from '../styles/components-reusable/SearchInput.module.css';

export type SearchInputProps = {
  id?: string;
  label?: string;
  ariaLabel?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  size?: 'sm' | 'md';
  disabled?: boolean;
  className?: string;
};

export default function SearchInput({
  id,
  label,
  ariaLabel,
  value,
  onChange,
  placeholder = 'Cari...',
  size = 'md',
  disabled = false,
  className = '',
}: SearchInputProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const inputRef = useRef<HTMLInputElement | null>(null);
  const sizeClass = size === 'sm' ? styles.sizeSm : styles.sizeMd;

  return (
    <div className={`${styles.field} ${className}`.trim()}>
      {label && (
        <label htmlFor={inputId} className={styles.fieldLabel}>
          {label}
        </label>
      )}

      <div className={`${styles.shell} ${sizeClass} ${disabled ? styles.shellDisabled : ''}`.trim()}>
        <svg
          className={styles.icon}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>

        <input
          id={inputId}
          ref={inputRef}
          type="text"
          aria-label={ariaLabel ?? label ?? placeholder}
          value={value}
          disabled={disabled}
          placeholder={placeholder}
          className={styles.input}
          onChange={(event) => onChange(event.target.value)}
        />

        {value.length > 0 && !disabled && (
          <button
            type="button"
            className={styles.clearButton}
            aria-label="Hapus pencarian"
            onClick={() => {
              onChange('');
              inputRef.current?.focus();
            }}
          >
            <svg
              className={styles.clearIcon}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>
        )}
      </div>
    </div>
  );
}
