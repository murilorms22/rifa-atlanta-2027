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
    'Toda a arrecadação desta rifa será destinada a custear o transporte e a hospedagem dos atletas do Atlanta Voleibol (Pelotas/RS) na disputa do Campeonato Estadual em Santa Maria. Cada número custa R$ 10,00 e concorre a todos os 15 prêmios abaixo!',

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
  ],
};

// Soma a quantidade total de prêmios sorteados (15 prêmios no total)
export function getTotalPremios() {
  return RIFA_CONFIG.premios.reduce(
    (total, premio) => total + (premio.quantidade || 1),
    0
  );
}

// Formata todos os números sempre com 4 dígitos (0001 a 1160)
export function formatTicketNumber(num) {
  return String(num).padStart(4, '0');
}

// Formata valor monetário em Real brasileiro (R$ XX,XX)
export function formatCurrencyBRL(value) {
  return Number(value).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

// Extrai apenas dígitos do telefone para montar o link wa.me
export function cleanPhoneForWhatsApp(phone) {
  return String(phone || '').replace(/\D/g, '');
}
