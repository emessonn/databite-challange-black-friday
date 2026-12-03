// Deixa só números e tira o 55 da frente caso o usuário cole o número com DDI,
// assim o ID no Firestore fica padronizado em 10 ou 11 dígitos
export function cleanPhone(value: string): string {
  const onlyNumbers = value.replace(/\D/g, '');
  if (onlyNumbers.length >= 12 && onlyNumbers.startsWith('55')) {
    return onlyNumbers.slice(2, 13);
  }
  return onlyNumbers.slice(0, 11);
}

export function isValidPhone(value: string): boolean {
  const digits = cleanPhone(value);
  return /^[1-9]{2}(?:9[0-9]{8}|[2-8][0-9]{7})$/.test(digits);
}

export function maskPhone(value: string): string {
  const digits = cleanPhone(value);
  if (!digits) return '';
  if (digits.length <= 2) return `(${digits}`;
  if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  if (digits.length <= 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7, 11)}`;
}
