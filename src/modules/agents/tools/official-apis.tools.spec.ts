import { describe, expect, it, vi } from 'vitest';
import { createOfficialApiTools } from './official-apis.tools.js';

describe('createOfficialApiTools', () => {
  it('creates IBGE and Câmara tools by default and adds Portal da Transparência when API key is provided', () => {
    const baseTools = createOfficialApiTools();
    expect(baseTools.map((t) => t.name)).toEqual([
      'search_ibge_indicators',
      'search_camara_deputados',
    ]);

    const withKey = createOfficialApiTools({
      portalTransparenciaApiKey: 'secret-key',
    });
    expect(withKey.map((t) => t.name)).toEqual([
      'search_ibge_indicators',
      'search_camara_deputados',
      'search_portal_transparencia',
    ]);
  });

  it('parses IBGE API responses cleanly', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        items: [
          {
            id: 101,
            titulo: 'IPCA fecha 2024 em 4,83%',
            introducao: 'Inflação oficial acumulada no ano.',
            data_publicacao: '10/01/2025 09:00:00',
            link: 'https://agenciadenoticias.ibge.gov.br/ipca-2024',
          },
        ],
      }),
    }) as unknown as typeof fetch;

    const [ibgeTool] = createOfficialApiTools({ fetchImpl: fetchMock });
    const raw = (await ibgeTool.invoke({ query: 'IPCA 2024', limit: 3 })) as string;
    const parsed = JSON.parse(raw) as {
      source: string;
      ok: boolean;
      items: Array<{ title: string }>;
    };

    expect(parsed.source).toBe('IBGE');
    expect(parsed.ok).toBe(true);
    expect(parsed.items[0].title).toBe('IPCA fecha 2024 em 4,83%');
  });

  it('returns structured error without throwing when external API fails', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValue(new Error('network timeout')) as unknown as typeof fetch;

    const [, camaraTool] = createOfficialApiTools({ fetchImpl: fetchMock });
    const raw = (await camaraTool.invoke({
      query: 'saneamento',
      type: 'proposicoes',
      limit: 3,
    })) as string;
    const parsed = JSON.parse(raw) as { ok: boolean; error: string };

    expect(parsed.ok).toBe(false);
    expect(parsed.error).toContain('network timeout');
  });
});
