// Modo demonstração: NÃO usa IA. Respostas roteirizadas, sempre com simulated: true (a interface sinaliza).
// Conteúdo da redação leva também a etiqueta no texto, porque pode sair do escritório (publicação).
import type { Adapter, AdapterContext } from './base.ts';
import { healthOk } from './base.ts';

const TAG = '[SIMULAÇÃO]';
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const CHAT = [
  'Estou em modo demonstração, então esta resposta é roteirizada. Conecte um provedor de IA para eu responder de verdade.',
  'Recebi sua mensagem. Sem uma IA conectada eu só consigo devolver frases prontas.',
  'Anotado! (resposta de demonstração — configure minha conexão para conversas reais.)',
];
const TALK = [
  'Concordo, vale colocar isso na pauta de hoje.',
  'Boa. Eu cuido da minha parte e te aviso quando terminar.',
  'Precisamos confirmar a fonte antes de seguir.',
  'Fechado. Depois do café eu retomo.',
];

export function demoAdapter(ctx: AdapterContext): Adapter {
  // começa em ponto diferente por agente para dois agentes não repetirem a mesma fala em sequência
  let n = Math.floor(Math.random() * TALK.length);
  return {
    async health() { return healthOk('Modo demonstração (sem IA real)'); },
    async chat(_system, _messages, hint) {
      await wait(1500 + Math.random() * 1500);
      const title = hint?.title || 'Pauta de demonstração';
      let text: string;
      switch (hint?.kind) {
        case 'research':
          text = `1\n${TAG} Pauta escolhida a partir do feed real. Resumo roteirizado: o assunto é relevante para o público e ainda não foi coberto.`; break;
        case 'verify':
          text = `${TAG} Verificação roteirizada: nenhuma checagem real foi feita. Pontos de atenção: confirmar dados e citações na fonte original.`; break;
        case 'write':
          text = `${title}\n\n${TAG} Texto de demonstração escrito por ${ctx.agentName}. Com uma IA conectada, aqui estaria a matéria completa baseada na fonte.\n\nEste parágrafo existe apenas para validar o fluxo da redação.`; break;
        case 'edit':
          text = `${title}\n\n${TAG} Versão revisada de demonstração por ${ctx.agentName}. Nenhuma edição real foi aplicada.\n\nEste parágrafo existe apenas para validar o fluxo da redação.`; break;
        case 'media':
          text = `${TAG} Briefing de imagem roteirizado: foto ilustrativa relacionada a "${title}". Texto alternativo: imagem de apoio da matéria.`; break;
        case 'prepare':
          text = `${TAG} ${title} — leia a matéria completa. #demo #noticias`; break;
        case 'summary':
          text = 'Resumo roteirizado da conversa.'; break;
        case 'talk':
          text = TALK[n++ % TALK.length]; break;
        default:
          text = CHAT[n++ % CHAT.length];
      }
      return { text, simulated: true };
    },
  };
}
