import { formatCurrencyBRL } from '../constants';
import type { FidelityMonths, PlanModality, PlanTier } from '../types';
import { sanitizeAddressDisplay } from './documentValidator';

export interface ContractDataInput {
  contractId: string;
  createdAt: string;
  signedAt?: string;
  status:
    | 'Não Assinado - Pendente'
    | 'Não Assinado - Cancelado'
    | 'Assinado - Ativo'
    | 'Assinado - Pausado'
    | 'Assinado - Cancelado';
  personType: 'PF' | 'PJ';
  clientName: string;
  clientEmail: string;
  clientPhone?: string;
  cpf: string;
  cnpj?: string;
  companyName?: string;
  companyAddress?: string;
  serviceAddress: string;
  inspectionProtocol?: string;
  inspectionNotes?: string;
  planTier: PlanTier;
  planLabel: string;
  planModality: PlanModality;
  fidelityMonths: FidelityMonths;
  monthlyPrice: number;
  firstMonthPrice?: number;
  promoSummary?: string;
  servicesLimit: number;
  emergenciesLimit: number;
  plusClientMonthly?: number;
  plusBonusMonthly?: number;
  correctionRate?: number;
}

export function buildFabikContractHtml(data: ContractDataInput): string {
  const isPJ = data.personType === 'PJ';
  const isPlus = data.planModality === 'Plus Cashback';
  const cleanServiceAddress = sanitizeAddressDisplay(data.serviceAddress) || data.serviceAddress;
  const cleanCompanyAddress = sanitizeAddressDisplay(data.companyAddress || data.serviceAddress) || cleanServiceAddress;
  const dateStr = new Date(data.signedAt || data.createdAt).toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  const contratanteHtml = isPJ
    ? `
      <p><strong>CONTRATANTE (PESSOA JURÍDICA):</strong> <strong>${data.companyName || data.clientName}</strong>, inscrita no CNPJ sob o nº <strong>${data.cnpj || 'Não informado'}</strong>, com sede cadastral em <strong>${cleanCompanyAddress}</strong>, neste ato representada por seu responsável legal <strong>${data.clientName}</strong>, inscrito no CPF sob o nº <strong>${data.cpf}</strong>, e-mail <strong>${data.clientEmail}</strong>${data.clientPhone ? `, telefone <strong>${data.clientPhone}</strong>` : ''}.</p>
    `
    : `
      <p><strong>CONTRATANTE (PESSOA FÍSICA):</strong> <strong>${data.clientName}</strong>, inscrito(a) no CPF sob o nº <strong>${data.cpf}</strong>, e-mail <strong>${data.clientEmail}</strong>${data.clientPhone ? `, telefone <strong>${data.clientPhone}</strong>` : ''}.</p>
    `;

  const clausulaModalidade = isPlus
    ? `
      <p><strong>CLÁUSULA 4ª — DA MODALIDADE PLUS CASHBACK E DOS DOIS COFRES:</strong></p>
      <p>4.1. Na modalidade <strong>Plus Cashback</strong>, além dos serviços cobertos, o valor mensal contempla aporte destinado à reserva para materiais de manutenção, dividido rigorosamente em dois cofres:</p>
      <ul>
        <li><strong>1º Cofre do Cliente (Saldo Próprio):</strong> Recebe mensalmente <strong>${formatCurrencyBRL(data.plusClientMonthly || 0)}</strong> após a compensação de cada parcela paga, acrescido de correção monetária de <strong>${(data.correctionRate ?? 1).toFixed(2)}% ao mês</strong>. Este saldo é resgatável ao término integral e quitado da fidelidade, observada a regra de encontro de contas em caso de encerramento antecipado.</li>
        <li><strong>2º Cofre Cashback (Bônus +50%):</strong> Recebe bônus promocional da CONTRATADA no valor de <strong>${formatCurrencyBRL(data.plusBonusMonthly || 0)}/mês</strong> (sem incidência de juros), destinado exclusivamente ao abatimento de materiais após esgotado o 1º Cofre. O saldo de bônus não utilizado é <strong>estornado e cancelado automaticamente</strong> no momento do resgate final, encerramento antecipado ou inadimplência.</li>
      </ul>
    `
    : `
      <p><strong>CLÁUSULA 4ª — DA MODALIDADE STANDARD:</strong></p>
      <p>4.1. Na modalidade <strong>Standard</strong>, a assinatura cobre exclusivamente a mão de obra especializada dentro da franquia mensal do plano, sendo eventuais peças e materiais de reposição aplicados nos serviços orçados, conferidos e cobrados à parte mediante aprovação e assinatura digital do CONTRATANTE.</p>
    `;

  return `
    <div style="font-family: 'Segoe UI', Arial, sans-serif; color: #161918; line-height: 1.65; font-size: 13px; max-width: 800px; margin: 0 auto;">
      <div style="border-bottom: 2px solid #161918; padding-bottom: 14px; margin-bottom: 20px; display: flex; justify-content: space-between; align-items: center;">
        <div>
          <h1 style="margin: 0; color: #161918; font-size: 20px; letter-spacing: 0.5px;">FABIK PREMIUM</h1>
          <p style="margin: 2px 0 0; color: #5C6561; font-size: 11px;">CONTRATO DE PRESTAÇÃO DE SERVIÇOS DE MANUTENÇÃO E ASSISTÊNCIA PREDIAL</p>
        </div>
        <div style="text-align: right; font-size: 11px;">
          <span style="background: #161918; color: #10B981; border: 1px solid #10B981; font-weight: bold; padding: 3px 8px; border-radius: 4px;">${data.status.toUpperCase()}</span>
          <p style="margin: 4px 0 0; color: #262B29;">Contrato nº <strong>${data.contractId}</strong></p>
        </div>
      </div>

      <p><strong>CONTRATADA:</strong> <strong>FABIK PREMIUM ASSISTÊNCIA E MANUTENÇÃO</strong>, doravante denominada simplesmente CONTRATADA.</p>
      ${contratanteHtml}

      <div style="background: #F8FAF9; border: 1px solid #E2E7E4; border-top: 2px solid #10B981; padding: 10px 14px; margin: 14px 0;">
        <p style="margin: 0; font-size: 12px;"><strong>LOCAL DA ASSINATURA E EXECUÇÃO DOS SERVIÇOS (IMÓVEL COBERTO):</strong><br/>
        ${cleanServiceAddress}
        ${data.inspectionProtocol ? `<br/><span style="color: #047857;">Protocolo da Vistoria Inicial Vinculada: <strong>${data.inspectionProtocol}</strong></span>` : ''}</p>
      </div>

      <p><strong>CLÁUSULA 1ª — DO OBJETO E PLANO CONTRATADO:</strong></p>
      <p>1.1. O presente instrumento tem por objeto a prestação continuada de serviços de manutenção preventiva, corretiva e emergencial no imóvel indicado como Local da Execução, sob o plano <strong>${data.planLabel} (${data.planModality})</strong>, dimensionado conforme mapeamento técnico realizado na Vistoria Inicial.</p>
      ${data.inspectionNotes ? `<p>1.2. <strong>Condições Específicas da Vistoria/Proposta:</strong> ${data.inspectionNotes}</p>` : ''}

      <p><strong>CLÁUSULA 2ª — DA FRANQUIA DE CRÉDITOS MENSAIS (MODELO PRÉ-PAGO E NÃO ACUMULATIVOS):</strong></p>
      <p>2.1. A assinatura mensal da CONTRATADA opera estritamente no <strong>modelo pré-pago</strong>: o pagamento de cada parcela libera previamente a franquia mensal de até <strong>${data.servicesLimit} crédito(s) de serviços normais</strong> e até <strong>${data.emergenciesLimit} atendimento(s) de emergência</strong> para o ciclo de 30 (trinta) dias correspondente.</p>
      <p>2.2. Os créditos mensais <strong>não são acumulativos</strong> para os meses subsequentes e são liberados exclusivamente mediante a confirmação de pagamento da fatura correspondente ao ciclo vigente. Em caso de cancelamento do plano, cessam imediatamente os créditos e eventuais novas cobranças futuras da assinatura mensal.</p>

      <p><strong>CLÁUSULA 3ª — DO VALOR, FIDELIDADE E SEPARAÇÃO DO PARCELAMENTO DE MATERIAIS:</strong></p>
      <p>3.1. O presente contrato possui prazo de fidelidade de <strong>${data.fidelityMonths} (${data.fidelityMonths}) meses</strong>, com mensalidade regular pré-paga de <strong>${formatCurrencyBRL(data.monthlyPrice)}/mês</strong> (ciclos de 30 em 30 dias).</p>
      ${
        data.promoSummary && data.firstMonthPrice !== undefined && data.firstMonthPrice < data.monthlyPrice
          ? `<p>3.2. <strong>Condição Promocional Aplicada:</strong> ${data.promoSummary}, fixando o valor da parcela promocional inicial em <strong>${formatCurrencyBRL(data.firstMonthPrice)}</strong>.</p>`
          : ''
      }
      <p>3.3. <strong>Separação entre Assinatura Pré-Paga e Parcelamento de Materiais:</strong> Fica expressamente pactuado que o parcelamento de materiais refere-se exclusivamente às peças, componentes e insumos físicos já aplicados diretamente nos serviços e manutenções executados no imóvel do CONTRATANTE (conferidos na Vistoria de Serviço mediante evidências fotográficas e assinatura digital na conclusão do atendimento). Por se tratar de fornecimento já consumado e incorporado ao imóvel, <strong>o parcelamento de materiais permanece integralmente ativo, válido e exigível até a sua quitação total, mesmo após o cancelamento ou encerramento da assinatura do plano</strong>.</p>

      ${clausulaModalidade}

      <p><strong>CLÁUSULA 5ª — DO CANCELAMENTO, ENCONTRO DE CONTAS DOS COFRES E DECURSO DE PRAZO:</strong></p>
      <p>5.1. No cancelamento ou encerramento do plano, cessam os créditos mensais e as cobranças futuras da assinatura pré-paga, mantendo-se integralmente exigíveis os saldos de parcelamento de materiais já aplicados no imóvel.</p>
      <p>5.2. <strong>Regra de Compensação (Encontro de Contas):</strong> Havendo saldo positivo no <strong>1º Cofre (Cliente)</strong> e parcelas de materiais em aberto na data do encerramento, o saldo do 1º Cofre será obrigatoriamente utilizado para abater a dívida dos materiais, apurando-se o <strong>Saldo Final Líquido</strong> (a pagar pelo CONTRATANTE ou a devolver pela CONTRATADA). Em qualquer hipótese de encerramento antecipado ou inadimplência, o <strong>2º Cofre (Bônus +50%)</strong> é integralmente estornado/cancelado.</p>
      <p>5.3. Formalizado o pedido ou aviso de encerramento com envio do Dossiê Completo e Balanço de Encerramento, a ausência de contestação fundamentada pelo CONTRATANTE no prazo de <strong>5 (cinco) dias corridos</strong> autoriza o encerramento administrativo por <strong>Decurso de Prazo</strong>, preservando-se todas as comprovações, fotos, notas assinadas e registros de atendimento.</p>
      <p>5.4. O CONTRATANTE declara serem verdadeiros os dados cadastrais informados e legítimas as imagens do documento de identidade anexadas no ato da contratação eletrônica.</p>

      <div style="margin-top: 28px; padding-top: 14px; border-top: 1px solid #E2E7E4; font-size: 12px;">
        <p><strong>Local e Data:</strong> ${cleanServiceAddress} — ${dateStr}.</p>
        <p style="color: #047857; font-weight: bold;">
          ${data.signedAt ? `✔ Assinado eletronicamente em ${new Date(data.signedAt).toLocaleString('pt-BR')} · Documento de Identidade (Frente e Verso) anexado.` : '⏳ Documento gerado para conferência prévia (Aguardando aceite e assinatura digital).'}
        </p>
      </div>
    </div>
  `;
}

export function downloadContractPdf(data: ContractDataInput): void {
  const htmlContent = buildFabikContractHtml(data);
  const fullDocument = `
    <!DOCTYPE html>
    <html lang="pt-BR">
      <head>
        <meta charset="UTF-8" />
        <title>Contrato Fabik Premium - ${data.clientName}</title>
        <style>
          @media print {
            @page { margin: 18mm; size: A4; }
            body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          }
          body { margin: 24px; background: #ffffff; }
        </style>
      </head>
      <body>
        ${htmlContent}
        <script>
          window.onload = function() {
            setTimeout(function() {
              window.print();
            }, 300);
          };
        </script>
      </body>
    </html>
  `;

  const printWindow = window.open('', '_blank', 'width=900,height=700');
  if (printWindow) {
    printWindow.document.write(fullDocument);
    printWindow.document.close();
    return;
  }

  // Fallback para ambientes iframe onde popup é bloqueado
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);
  const doc = iframe.contentWindow?.document;
  if (doc) {
    doc.open();
    doc.write(fullDocument);
    doc.close();
    setTimeout(() => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } finally {
        setTimeout(() => {
          iframe.remove();
        }, 1500);
      }
    }, 350);
  } else {
    iframe.remove();
  }
}
