import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { evaluatePasswordPolicy } from '../../shared/passwordPolicy';

export function PasswordInput({
  id,
  label,
  value,
  onChange,
  placeholder = 'Minimum 12 characters or passphrase',
  autoComplete = 'current-password',
  showStrength = false,
  error,
  accentColor = '#FF762E',
  contextHints = [],
  required = true,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  autoComplete?: string;
  showStrength?: boolean;
  error?: string;
  accentColor?: string;
  contextHints?: string[];
  required?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  const strength = showStrength ? evaluatePasswordPolicy(value, contextHints) : null;

  const barColors = ['#EF4444', '#F59E0B', '#438BFF', '#39D5D6', '#22C55E'];

  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-[#F5F7FA]">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          name={id}
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          autoComplete={autoComplete}
          required={required}
          className="w-full rounded-lg border border-[#293548] bg-[#0D1320] px-3.5 py-2.5 pr-11 text-sm text-[#F5F7FA] placeholder-[#6B7A90] transition-colors focus:border-[#438BFF] focus:outline-none"
          style={error ? { borderColor: '#EF4444' } : undefined}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? 'Hide password' : 'Show password'}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-[#A5B0C0] transition-colors hover:bg-[#192333] hover:text-[#F5F7FA]"
        >
          {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>

      {showStrength && value.length > 0 && strength && (
        <div className="space-y-1.5 pt-1" aria-live="polite">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#A5B0C0]">
              Strength:{' '}
              <strong style={{ color: barColors[strength.score] }}>{strength.label}</strong>
            </span>
            <span className="font-mono text-[#7C8AA0] tabular-nums">
              {strength.entropyBits} bits · {value.length}/128
            </span>
          </div>
          <div className="grid grid-cols-5 gap-1">
            {[0, 1, 2, 3, 4].map((step) => (
              <div
                key={step}
                className="h-1 rounded-full transition-colors"
                style={{
                  backgroundColor:
                    step <= strength.score ? barColors[strength.score] : '#192333',
                }}
              />
            ))}
          </div>
          {strength.issues.length > 0 && (
            <p className="text-xs text-[#F59E0B]">{strength.issues[0]}</p>
          )}
          {strength.isValid && (
            <p className="text-xs" style={{ color: accentColor }}>
              Meets passphrase policy requirements.
            </p>
          )}
        </div>
      )}

      {error && <p className="text-xs text-[#EF4444]">{error}</p>}
    </div>
  );
}
