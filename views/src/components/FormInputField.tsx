import { useId, type ClipboardEvent, type InputHTMLAttributes } from 'react';
import styles from '../styles/components-reusable/FormInputField.module.css';

type LeadingIconType = 'user' | 'email' | 'phone' | 'institution' | 'location';

function FieldLeadingIcon({ type }: { type: LeadingIconType }) {
  if (type === 'email') {
    return (
      <svg className={styles.leadingIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <path d="m4 7 8 6 8-6" />
      </svg>
    );
  }

  if (type === 'phone') {
    return (
      <svg className={styles.leadingIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M7 3.5h3l1.2 4-2 1.5a14 14 0 0 0 5.3 5.3l1.5-2 4 1.2v3c0 1.1-.9 2-2 2C10.3 18.5 5.5 13.7 5.5 7c0-1.9.6-3.5 1.5-3.5Z" />
      </svg>
    );
  }

  if (type === 'institution') {
    return (
      <svg className={styles.leadingIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 20.5H21M5 20.5V8.5L12 4L19 8.5V20.5M8 20.5V14.5H16V20.5M8 9.5H8.01M12 9.5H12.01M16 9.5H16.01" />
      </svg>
    );
  }

  if (type === 'location') {
    return (
      <svg className={styles.leadingIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 21s-6-5.2-6-10a6 6 0 1 1 12 0c0 4.8-6 10-6 10Z" />
        <circle cx="12" cy="11" r="2.2" />
      </svg>
    );
  }

  return (
    <svg className={styles.leadingIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="8" r="3.5" />
      <path d="M5 20a7 7 0 0 1 14 0" />
    </svg>
  );
}

export type FormInputFieldProps = {
  id?: string;
  label?: string;
  required?: boolean;
  helperText?: string;
  ariaLabel?: string;
  type?: 'text' | 'email' | 'tel' | 'number';
  value: string;
  onChange: (value: string) => void;
  onPaste?: (event: ClipboardEvent<HTMLInputElement>) => void;
  placeholder?: string;
  prefix?: string;
  leadingIcon?: LeadingIconType;
  autoComplete?: string;
  inputMode?: InputHTMLAttributes<HTMLInputElement>['inputMode'];
  minLength?: number;
  maxLength?: number;
  min?: number | string;
  max?: number | string;
  step?: number | string;
  error?: string;
  size?: 'sm' | 'md' | 'lg';
  disabled?: boolean;
  className?: string;
};

export default function FormInputField({
  id,
  label,
  required = false,
  helperText,
  ariaLabel,
  type = 'text',
  value,
  onChange,
  onPaste,
  placeholder,
  prefix,
  leadingIcon,
  autoComplete,
  inputMode,
  minLength,
  maxLength,
  min,
  max,
  step,
  error,
  size = 'lg',
  disabled = false,
  className = '',
}: FormInputFieldProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const sizeClass = size === 'sm' ? styles.sizeSm : size === 'md' ? styles.sizeMd : styles.sizeLg;

  return (
    <div className={`${styles.field} ${className}`.trim()}>
      {label && (
        <label htmlFor={inputId} className={`staff-form-label-row ${styles.fieldLabel}`}>
          {label}
          {required && <span className="staff-required-mark" aria-hidden="true">*</span>}
          {helperText && <small className="staff-field-helper">{helperText}</small>}
        </label>
      )}

      <div
        className={`${styles.shell} ${sizeClass} ${prefix ? styles.shellWithPrefix : ''} ${error ? styles.shellError : ''} ${disabled ? styles.shellDisabled : ''}`.trim()}
      >
        {prefix && <span className={styles.prefix} aria-hidden="true">{prefix}</span>}
        {!prefix && leadingIcon && <FieldLeadingIcon type={leadingIcon} />}

        <input
          id={inputId}
          type={type}
          required={required}
          disabled={disabled}
          aria-label={ariaLabel ?? label ?? placeholder}
          aria-invalid={Boolean(error)}
          inputMode={inputMode}
          autoComplete={autoComplete}
          minLength={minLength}
          maxLength={maxLength}
          min={min}
          max={max}
          step={step}
          placeholder={placeholder}
          value={value}
          className={styles.input}
          onChange={(event) => onChange(event.target.value)}
          onPaste={onPaste}
        />
      </div>

      {error && <small className={styles.errorText} role="alert">{error}</small>}
    </div>
  );
}
