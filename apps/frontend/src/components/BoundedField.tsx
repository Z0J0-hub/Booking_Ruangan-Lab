import type { InputHTMLAttributes, TextareaHTMLAttributes } from 'react';
import { inputLimit, type InputField } from '../lib/inputPolicy';

type FieldProps = {
  field: InputField;
  value: string;
  onValueChange: (value: string) => void;
};

export function BoundedInput({ field, value, onValueChange, ...props }: FieldProps & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'maxLength'>) {
  const limit = inputLimit(field);
  return <input {...props} value={value} maxLength={limit} onChange={(event) => onValueChange(event.target.value.slice(0, limit))} />;
}

export function BoundedTextarea({ field, value, onValueChange, ...props }: FieldProps & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange' | 'maxLength'>) {
  const limit = inputLimit(field);
  return (
    <>
      <textarea {...props} value={value} maxLength={limit} onChange={(event) => onValueChange(event.target.value.slice(0, limit))} />
      <span className="mt-1 block text-right text-xs font-normal text-slate-500">{value.length}/{limit} karakter</span>
    </>
  );
}
