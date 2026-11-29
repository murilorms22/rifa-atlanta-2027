export const RIFA_CONFIG = {
  clube: 'Atlanta Voleibol',
  campanha: 'Rumo ao Estadual em Santa Maria',
  cidade: 'Pelotas/RS',
  valorCota: 10.0,
  totalAtletas: 29,
  cotasPorAtleta: 40,
  totalNumerosGeral: 1160,

  // Editar posteriormente com a data e o horário oficiais do sorteio:
  dataResultado: '20/12/2026',
  horarioResultado: '19h00',
  descricaoBreve:
    'Toda a arrecadação desta rifa será destinada a custear o transporte e a hospedagem dos atletas do Atlanta Voleibol (Pelotas/RS) na disputa do Campeonato Estadual em Santa Maria. Cada número custa R$ 10,00 e concorre a todos os 11 prêmios abaixo!',

  // Lista oficial de prêmios da rifa (basta reordenar os itens caso a ordem do sorteio mude)
  premios: [
    { posicao: '1º Prêmio', descricao: 'Mini Cooler ou Garrafa Térmica' },
    { posicao: '2º Prêmio', descricao: 'Phone Bag Artesanal em Crochê' },
    { posicao: '3º Prêmio', descricao: 'Bolsa Baguete Artesanal em Crochê' },
    { posicao: '4º Prêmio', descricao: 'Combo Corte de Cabelo + Barba' },
    { posicao: '5º Prêmio', descricao: 'Vale-Desconto em Consulta Nutricional' },
    { posicao: '6º Prêmio', descricao: 'Aplicação de Body Piercing' },
    { posicao: '7º Prêmio', descricao: 'Cesta de Café Colonial' },
    { posicao: '8º Prêmio', descricao: 'Bolsa Artesanal de Miçangas' },
    { posicao: '9º Prêmio', descricao: 'Cadeira de Praia' },
    { posicao: '10º Prêmio', descricao: 'Kit com 4 Biscoitos Natalinos Artesanais (@vanessadocesartes)' },
    { posicao: '11º Prêmio', descricao: 'Vale-Compras de R$ 50,00 na Benayá' },
  ],
};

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
