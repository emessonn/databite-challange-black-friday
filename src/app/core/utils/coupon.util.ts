// Gera o cupom a partir do tel para que o restaurante receba sempre
// o mesmo código se tentar se cadastrar novamente, evitando gerar vários cupons
export function buildCouponCode(phoneId: string): string {
  const base = `DB-BF26:${phoneId}`;
  let hash = 2166136261;

  for (let i = 0; i < base.length; i++) {
    hash ^= base.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  const code = (hash >>> 0).toString(36).toUpperCase().padStart(4, '0').slice(0, 4);
  return `BF-DB-${phoneId.slice(0, 4)}-${code}`;
}
