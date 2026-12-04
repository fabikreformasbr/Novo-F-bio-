export interface CnpjQsaPartner {
  nome_socio: string;
  qualificacao_socio?: string;
}

export interface CnpjDetails {
  cnpj: string;
  razao_social: string;
  nome_fantasia: string;
  descricao_situacao_cadastral: string;
  endereco_completo: string;
  qsa: CnpjQsaPartner[];
}

export function onlyDigits(value: string): string {
  return value.replace(/\D/g, '');
}

export function formatCpf(value: string): string {
  const digits = onlyDigits(value).slice(0, 11);
  return digits
    .replace(/(\d{3})(\d)/, '$1.$2')
    .replace(/(\d{3})(\d)/, '$1.$2')
    .replace(/(\d{3})(\d{1,2})$/, '$1-$2');
}

export function formatCnpj(value: string): string {
  const digits = onlyDigits(value).slice(0, 14);
  return digits
    .replace(/^(\d{2})(\d)/, '$1.$2')
    .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1/$2')
    .replace(/(\d{4})(\d)/, '$1-$2');
}

export function isValidCpf(cpf: string): boolean {
  const clean = onlyDigits(cpf);
  if (clean.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(clean)) return false;

  let sum = 0;
  for (let i = 0; i < 9; i += 1) {
    sum += Number(clean[i]) * (10 - i);
  }
  let remainder = (sum * 10) % 11;
  if (remainder === 10 || remainder === 11) remainder = 0;
  if (remainder !== Number(clean[9])) return false;

  sum = 0;
  for (let i = 0; i < 10; i += 1) {
    sum += Number(clean[i]) * (11 - i);
  }
  remainder = (sum * 10) % 11;
  if (remainder === 10 || remainder === 11) remainder = 0;
  return remainder === Number(clean[10]);
}

export function isValidCnpj(cnpj: string): boolean {
  const clean = onlyDigits(cnpj);
  if (clean.length !== 14) return false;
  if (/^(\d)\1{13}$/.test(clean)) return false;

  const calcCheckDigit = (base: string, weights: number[]): number => {
    let sum = 0;
    for (let i = 0; i < weights.length; i += 1) {
      sum += Number(base[i]) * weights[i];
    }
    const mod = sum % 11;
    return mod < 2 ? 0 : 11 - mod;
  };

  const firstWeights = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const secondWeights = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];

  const digit1 = calcCheckDigit(clean.slice(0, 12), firstWeights);
  if (digit1 !== Number(clean[12])) return false;

  const digit2 = calcCheckDigit(clean.slice(0, 13), secondWeights);
  return digit2 === Number(clean[13]);
}

interface BrasilApiCnpjResponse {
  cnpj?: string;
  razao_social?: string;
  nome_fantasia?: string;
  descricao_situacao_cadastral?: string;
  descricao_tipo_de_logradouro?: string;
  logradouro?: string;
  numero?: string;
  complemento?: string;
  bairro?: string;
  municipio?: string;
  uf?: string;
  cep?: string;
  qsa?: Array<{
    nome_socio?: string;
    qualificacao_socio?: string;
  }>;
}

export function sanitizeAddressDisplay(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return '';
  return raw
    .replace(/\s*;\s*-+\s*(?=[,;—·]|$)/g, '')
    .replace(/\s*;\s*-\s*/g, ', ')
    .replace(/,\s*-\s*(?=[,—·]|$)/g, '')
    .replace(/\s+-\s*(?=[,—·]|$)/g, '')
    .replace(/\s*;\s*(?=$|—|·)/g, '')
    .replace(/\s*;\s*/g, ', ')
    .replace(/,\s*,+/g, ', ')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s,;.\-]+|[\s,;\-]+$/g, '')
    .trim();
}

function buildFullCompanyAddress(data: BrasilApiCnpjResponse): string {
  const streetPrefix = data.descricao_tipo_de_logradouro?.trim() || '';
  const streetName = data.logradouro?.trim() || '';
  const street = [streetPrefix, streetName].filter(Boolean).join(' ').trim();
  const number = data.numero?.trim() ? `, ${data.numero.trim()}` : '';
  const rawComp = data.complemento?.trim() || '';
  const complement = rawComp && rawComp !== '-' && rawComp !== ';' ? ` - ${rawComp}` : '';
  const neighborhood = data.bairro?.trim() ? `, ${data.bairro.trim()}` : '';
  const cityState =
    data.municipio?.trim() || data.uf?.trim()
      ? ` — ${[data.municipio?.trim(), data.uf?.trim()].filter(Boolean).join('/')}`
      : '';
  const rawCep = data.cep ? onlyDigits(String(data.cep)) : '';
  const cep =
    rawCep.length === 8
      ? ` · CEP ${rawCep.slice(0, 5)}-${rawCep.slice(5)}`
      : '';

  const full = sanitizeAddressDisplay(
    `${street}${number}${complement}${neighborhood}${cityState}${cep}`,
  );
  return full || 'Endereço não informado na Receita Federal';
}

export async function fetchCnpjDetails(cnpj: string): Promise<CnpjDetails | null> {
  const cleanCnpj = onlyDigits(cnpj);
  if (!isValidCnpj(cleanCnpj)) {
    return null;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8000);

  try {
    const response = await fetch(
      `https://brasilapi.com.br/api/cnpj/v1/${cleanCnpj}`,
      {
        method: 'GET',
        signal: controller.signal,
      },
    );

    if (!response.ok) {
      return null;
    }

    const data = (await response.json()) as BrasilApiCnpjResponse;
    const razaoSocial = (data.razao_social || '').trim();
    if (!razaoSocial) {
      return null;
    }

    const qsa: CnpjQsaPartner[] = Array.isArray(data.qsa)
      ? data.qsa
          .filter((item) => typeof item?.nome_socio === 'string' && item.nome_socio.trim() !== '')
          .map((item) => ({
            nome_socio: item.nome_socio!.trim(),
            qualificacao_socio: item.qualificacao_socio?.trim() || undefined,
          }))
      : [];

    return {
      cnpj: formatCnpj(cleanCnpj),
      razao_social: razaoSocial,
      nome_fantasia: (data.nome_fantasia || '').trim() || razaoSocial,
      descricao_situacao_cadastral:
        (data.descricao_situacao_cadastral || '').trim() || 'Não informada',
      endereco_completo: buildFullCompanyAddress(data),
      qsa,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}
