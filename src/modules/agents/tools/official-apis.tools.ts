import { tool, type StructuredToolInterface } from '@langchain/core/tools';
import { z } from 'zod';

const HTTP_TIMEOUT_MS = 5_000;

export interface OfficialApiToolsOptions {
  portalTransparenciaApiKey?: string;
  fetchImpl?: typeof fetch;
}

interface IbgeNewsItem {
  id: number;
  titulo: string;
  introducao: string;
  data_publicacao: string;
  link: string;
}

interface CamaraDeputadoItem {
  id: number;
  nome: string;
  siglaPartido: string;
  siglaUf: string;
  email?: string;
}

interface CamaraProposicaoItem {
  id: number;
  siglaTipo: string;
  numero: number;
  ano: number;
  ementa: string;
}

async function fetchJsonWithTimeout<T>(
  fetchImpl: typeof fetch,
  url: string,
  headers: Record<string, string> = {},
): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  try {
    const response = await fetchImpl(url, {
      headers: { Accept: 'application/json', ...headers },
      signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
    });

    if (!response.ok) {
      return {
        ok: false,
        error: `HTTP ${response.status} ${response.statusText}`,
      };
    }

    const data = (await response.json()) as T;
    return { ok: true, data };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

export function createOfficialApiTools(
  options: OfficialApiToolsOptions = {},
): StructuredToolInterface[] {
  const fetchImpl = options.fetchImpl ?? fetch;

  const searchIbgeIndicators = tool(
    async ({ query, limit }) => {
      const url = new URL('https://servicodados.ibge.gov.br/api/v3/noticias/');
      url.searchParams.set('busca', query);
      url.searchParams.set('qtd', String(limit));

      const result = await fetchJsonWithTimeout<{ items?: IbgeNewsItem[] }>(
        fetchImpl,
        url.toString(),
      );

      if (!result.ok) {
        return JSON.stringify({
          source: 'IBGE',
          ok: false,
          error: result.error,
        });
      }

      const items = (result.data.items ?? []).map((item) => ({
        id: item.id,
        title: item.titulo,
        publishedAt: item.data_publicacao,
        summary: item.introducao,
        url: item.link,
      }));

      return JSON.stringify({ source: 'IBGE', ok: true, items });
    },
    {
      name: 'search_ibge_indicators',
      description:
        'Consulta notícias e divulgações oficiais do IBGE (IPCA, PIB, desemprego, censo, indicadores econômicos e sociais do Brasil).',
      schema: z.object({
        query: z
          .string()
          .min(2)
          .describe('Termo de busca, ex.: IPCA 2024, taxa de desemprego, PIB'),
        limit: z.number().int().min(1).max(10).default(5),
      }),
    },
  );

  const searchCamaraDeputados = tool(
    async ({ query, type, limit }) => {
      const endpoint =
        type === 'proposicoes'
          ? 'https://dadosabertos.camara.leg.br/api/v2/proposicoes'
          : 'https://dadosabertos.camara.leg.br/api/v2/deputados';

      const url = new URL(endpoint);
      url.searchParams.set(type === 'proposicoes' ? 'keywords' : 'nome', query);
      url.searchParams.set('itens', String(limit));

      const result = await fetchJsonWithTimeout<{
        dados?: Array<CamaraDeputadoItem | CamaraProposicaoItem>;
      }>(fetchImpl, url.toString());

      if (!result.ok) {
        return JSON.stringify({
          source: 'CAMARA_DOS_DEPUTADOS',
          ok: false,
          error: result.error,
        });
      }

      return JSON.stringify({
        source: 'CAMARA_DOS_DEPUTADOS',
        ok: true,
        type,
        items: result.data.dados ?? [],
      });
    },
    {
      name: 'search_camara_deputados',
      description:
        'Consulta Dados Abertos da Câmara dos Deputados do Brasil para verificar deputados federais ou projetos de lei/proposições.',
      schema: z.object({
        query: z
          .string()
          .min(2)
          .describe('Nome do deputado ou palavras-chave da proposição'),
        type: z.enum(['deputados', 'proposicoes']).default('proposicoes'),
        limit: z.number().int().min(1).max(10).default(5),
      }),
    },
  );

  const tools: StructuredToolInterface[] = [
    searchIbgeIndicators,
    searchCamaraDeputados,
  ];

  const transparenciaKey = options.portalTransparenciaApiKey?.trim();
  if (transparenciaKey) {
    const searchPortalTransparencia = tool(
      async ({ nome }) => {
        const url = new URL(
          'https://api.portaldatransparencia.gov.br/api-de-dados/servidores',
        );
        url.searchParams.set('nome', nome);
        url.searchParams.set('pagina', '1');

        const result = await fetchJsonWithTimeout<unknown[]>(
          fetchImpl,
          url.toString(),
          { 'chave-api-dados': transparenciaKey },
        );

        if (!result.ok) {
          return JSON.stringify({
            source: 'PORTAL_DA_TRANSPARENCIA',
            ok: false,
            error: result.error,
          });
        }

        return JSON.stringify({
          source: 'PORTAL_DA_TRANSPARENCIA',
          ok: true,
          items: Array.isArray(result.data) ? result.data.slice(0, 5) : [],
        });
      },
      {
        name: 'search_portal_transparencia',
        description:
          'Consulta servidores públicos federais no Portal da Transparência do Governo Federal.',
        schema: z.object({
          nome: z.string().min(3).describe('Nome do servidor público federal'),
        }),
      },
    );

    tools.push(searchPortalTransparencia);
  }

  return tools;
}
