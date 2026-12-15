const rules = {
  email: { label: 'Email', max: 254, required: true },
  password: { label: 'Kata sandi', max: 128, required: true },
  username: { label: 'Nama pengguna', max: 50, required: true },
  full_name: { label: 'Nama lengkap', max: 100, required: true },
  phone: { label: 'Telepon', max: 20, required: false },
  student_id: { label: 'NIM', max: 32, required: false },
  purpose: { label: 'Keterangan reservasi', max: 300, required: true },
  reason: { label: 'Alasan', max: 300, required: true },
  name: { label: 'Nama ruangan', max: 100, required: true },
  location: { label: 'Lokasi', max: 160, required: true },
  description: { label: 'Keterangan ruangan', max: 300, required: false },
} as const;

export type InputField = keyof typeof rules;

export function inputLimit(field: InputField) {
  return rules[field].max;
}

export function readInput(field: InputField, value: string): string {
  const rule = rules[field];
  if (typeof value !== 'string' || value.length > rule.max) {
    throw new Error(`${rule.label} maksimal ${rule.max} karakter.`);
  }
  const text = field === 'password' ? value : value.trim();
  if (rule.required && !text) throw new Error(`${rule.label} wajib diisi.`);
  if (Array.from(text).some((character) => {
    const code = character.charCodeAt(0);
    return (code < 32 && ![9, 10, 13].includes(code)) || code === 127;
  })) {
    throw new Error(`${rule.label} mengandung karakter yang tidak diizinkan.`);
  }
  if (field === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(text)) {
    throw new Error('Format email belum benar.');
  }
  if (field === 'phone' && text && !/^[+0-9() .-]{7,20}$/u.test(text)) {
    throw new Error('Telepon harus berisi 7–20 karakter nomor telepon.');
  }
  if (field === 'student_id' && text && !/^[A-Za-z0-9._-]+$/u.test(text)) {
    throw new Error('NIM hanya boleh berisi huruf, angka, titik, garis bawah, atau tanda hubung.');
  }
  return text;
}

export function readNewPassword(value: string) {
  const password = readInput('password', value);
  if (password.length < 6) throw new Error('Kata sandi minimal 6 karakter.');
  return password;
}

export function readCapacity(value: number) {
  if (!Number.isInteger(value) || value < 1 || value > 500) {
    throw new Error('Kapasitas harus berupa bilangan bulat antara 1 dan 500.');
  }
  return value;
}
