import { BadRequestException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import {
  MAX_PDF_SIZE_BYTES,
  PdfParserService,
  type UploadedPdfFile,
} from './pdf-parser.service.js';

function makeFile(overrides: Partial<UploadedPdfFile> = {}): UploadedPdfFile {
  return {
    mimetype: 'application/pdf',
    originalname: 'release.pdf',
    size: 1024,
    buffer: Buffer.from('%PDF-1.4 mock content'),
    ...overrides,
  };
}

describe('PdfParserService', () => {
  it('extracts and normalizes text from a valid PDF', async () => {
    const extractor = vi
      .fn()
      .mockResolvedValue('  Texto oficial do release.\r\nSegunda linha do documento.  ');
    const service = new PdfParserService(extractor);

    const text = await service.extractTextFromPdf(makeFile());

    expect(text).toBe('Texto oficial do release.\nSegunda linha do documento.');
    expect(extractor).toHaveBeenCalledTimes(1);
  });

  it('rejects non-PDF files with BadRequestException', async () => {
    const service = new PdfParserService(vi.fn());

    await expect(
      service.extractTextFromPdf(
        makeFile({ mimetype: 'text/plain', originalname: 'notes.txt' }),
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects PDF files larger than 10 MB', async () => {
    const service = new PdfParserService(vi.fn());

    await expect(
      service.extractTextFromPdf(
        makeFile({ size: MAX_PDF_SIZE_BYTES + 1 }),
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects PDFs with insufficient extracted text', async () => {
    const service = new PdfParserService(vi.fn().mockResolvedValue('Curto'));

    await expect(service.extractTextFromPdf(makeFile())).rejects.toThrow(
      BadRequestException,
    );
  });
});
