export const RIFA_CONFIG = {
  clube: 'Atlanta Voleibol',
  campanha: 'Rumo ao Estadual em Santa Maria',
  cidade: 'Pelotas/RS',
  valorCota: 10.0,
  totalAtletas: 29,
  cotasPorAtleta: 40,
  totalNumerosGeral: 1160,

  // Data e horário oficiais do sorteio:
  dataResultado: '23/12/2026',
  horarioResultado: '19h00',
  descricaoBreve:
    'Toda a arrecadação desta rifa será destinada a custear o transporte e a hospedagem dos atletas do Atlanta Voleibol (Pelotas/RS) na disputa do Campeonato Estadual em Santa Maria. Cada número custa R$ 10,00 e concorre a todos os 23 prêmios abaixo!',

  // Lista oficial de prêmios da rifa (sem ordem de classificação — todos com o mesmo peso)
  premios: [
    { descricao: 'Garrafa Térmica', quantidade: 1 },
    { descricao: 'Phone Bag Artesanal em Crochê', quantidade: 1 },
    { descricao: 'Bolsa Baguete Artesanal em Crochê', quantidade: 1 },
    {
      descricao: 'Combo Corte de Cabelo + Barba',
      quantidade: 5,
      observacao: '5 prêmios individuais',
    },
    { descricao: 'Vale-Desconto em Consulta Nutricional', quantidade: 1 },
    { descricao: 'Aplicação de Body Piercing', quantidade: 1 },
    { descricao: 'Cesta de Café Colonial', quantidade: 1 },
    { descricao: 'Bolsa Artesanal de Miçangas', quantidade: 1 },
    { descricao: 'Cadeira de Praia', quantidade: 1 },
    { descricao: 'Kit com 4 Biscoitos Natalinos Artesanais (@vanessadocesartes)', quantidade: 1 },
    { descricao: 'Vale-Compras de R$ 50,00 na Benayá', quantidade: 1 },
    {
      descricao: 'Lavagem ou secagem na Lavup no Guanabara',
      quantidade: 2,
      observacao: '2 prêmios individuais',
    },
    { descricao: 'Cesta de Natal', quantidade: 1 },
    { descricao: '1 mês de academia - Atlanta Fitness Club', quantidade: 1 },
    { descricao: 'Torta de Bolacha para retirada dia 24/12 - Bielemann Restaurante e Confeitaria', quantidade: 1 },
    { descricao: '1 mês de Pilates - Centro de Treinamento Energym (1x na semana)', quantidade: 1 },
    { descricao: 'Sanduicheira', quantidade: 1 },
    { descricao: 'Massageador Elétrico', quantidade: 1 },
  ],
};

// Soma a quantidade total de prêmios sorteados (23 prêmios no total)
export function getTotalPremios() {
  return RIFA_CONFIG.premios.reduce(
    (total, premio) => total + (premio.quantidade || 1),
    0
  );
}

// Formata todos os números sempre com 4 dígitos (0001 a 1180+)
export function formatTicketNumber(num) {
  return String(num).padStart(4, '0');
}

// Retorna as faixas válidas do atleta a partir do JSONB `faixas` ou faz fallback para `inicio`/`fim`
export function getFaixasAtleta(vendedor) {
  if (!vendedor) return [];

  if (Array.isArray(vendedor.faixas) && vendedor.faixas.length > 0) {
    const validFaixas = vendedor.faixas
      .map((f) => ({
        inicio: Number(f?.inicio),
        fim: Number(f?.fim),
      }))
      .filter(
        (f) =>
          Number.isInteger(f.inicio) &&
          Number.isInteger(f.fim) &&
          f.fim >= f.inicio
      );

    if (validFaixas.length > 0) {
      return validFaixas;
    }
  }

  const inicio = Number(vendedor.inicio);
  const fim = Number(vendedor.fim);
  if (Number.isInteger(inicio) && Number.isInteger(fim) && fim >= inicio) {
    return [{ inicio, fim }];
  }

  return [];
}

// Percorre todas as faixas do atleta e retorna um único array ordenado de números inteiros
export function getNumerosAtleta(vendedor) {
  const faixas = getFaixasAtleta(vendedor);
  const numerosSet = new Set();

  for (const { inicio, fim } of faixas) {
    for (let n = inicio; n <= fim; n += 1) {
      numerosSet.add(n);
    }
  }

  return Array.from(numerosSet).sort((a, b) => a - b);
}

// Formata todas as faixas do atleta com 4 dígitos unidas por " e "
export function formatarFaixasTexto(vendedor) {
  return getFaixasAtleta(vendedor)
    .map(
      ({ inicio, fim }) =>
        `${formatTicketNumber(inicio)} a ${formatTicketNumber(fim)}`
    )
    .join(' e ');
}

// Formata valor monetário em Real brasileiro (R$ XX,XX)
export function formatCurrencyBRL(value) {
  return Number(value).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

export const PIN_SORTEADOR = '9999';

export const PREMIOS_SORTEIO = [
  "Kit com 4 Biscoitos Natalinos Artesanais (@vanessadocesartes)",
  "Combo Corte de Cabelo + Barba (1/5)",
  "1 mês de academia - Atlanta Fitness Club",
  "Aplicação de Body Piercing",
  "Sanduicheira",
  "Lavagem ou secagem na Lavup no Guanabara (1/2)",
  "Phone Bag Artesanal em Crochê",
  "Torta de Bolacha para retirada dia 24/12 - Bielemann Restaurante e Confeitaria",
  "Combo Corte de Cabelo + Barba (2/5)",
  "Cadeira de Praia",
  "Vale-Compras de R$ 50,00 na Benayá",
  "Cesta de Café Colonial",
  "Combo Corte de Cabelo + Barba (3/5)",
  "Massageador Elétrico",
  "Bolsa Artesanal de Miçangas",
  "Vale-Desconto em Consulta Nutricional",
  "Lavagem ou secagem na Lavup no Guanabara (2/2)",
  "Combo Corte de Cabelo + Barba (4/5)",
  "Bolsa Baguete Artesanal em Crochê",
  "1 mês de Pilates - Centro de Treinamento Energym (1x na semana)",
  "Garrafa Térmica",
  "Combo Corte de Cabelo + Barba (5/5)",
  "Cesta de Natal",
];

// Extrai apenas dígitos do telefone para montar o link wa.me
export function cleanPhoneForWhatsApp(phone) {
  return String(phone || '').replace(/\D/g, '');
}
