import { BadRequestException, Injectable, Optional } from '@nestjs/common';
import { extractText } from 'unpdf';

export const MAX_PDF_SIZE_BYTES = 10 * 1024 * 1024;
export const MAX_EXTRACTED_CHARS = 50_000;
export const MIN_EXTRACTED_CHARS = 20;

export interface UploadedPdfFile {
  mimetype: string;
  originalname: string;
  size: number;
  buffer: Buffer;
}

export type PdfTextExtractor = (data: Uint8Array) => Promise<string>;

async function defaultPdfExtractor(data: Uint8Array): Promise<string> {
  const result = await extractText(data, { mergePages: true });
  return Array.isArray(result.text) ? result.text.join('\n') : result.text;
}

@Injectable()
export class PdfParserService {
  private readonly extractor: PdfTextExtractor;

  constructor(@Optional() extractor?: PdfTextExtractor) {
    this.extractor = extractor ?? defaultPdfExtractor;
  }

  async extractTextFromPdf(file?: UploadedPdfFile): Promise<string> {
    if (!file || !file.buffer || file.size === 0) {
      throw new BadRequestException('A non-empty PDF file is required');
    }

    const isPdfMime = file.mimetype === 'application/pdf';
    const isPdfExt = file.originalname.toLowerCase().endsWith('.pdf');
    if (!isPdfMime && !isPdfExt) {
      throw new BadRequestException('Only PDF files are supported');
    }

    if (file.size > MAX_PDF_SIZE_BYTES) {
      throw new BadRequestException(
        'PDF file exceeds maximum allowed size of 10 MB',
      );
    }

    let rawText: string;
    try {
      rawText = await this.extractor(new Uint8Array(file.buffer));
    } catch (error) {
      throw new BadRequestException(
        `Failed to parse PDF file: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }

    const normalized = rawText.replace(/\r\n/g, '\n').trim();
    if (normalized.length < MIN_EXTRACTED_CHARS) {
      throw new BadRequestException(
        'PDF contains insufficient readable text (minimum 20 characters)',
      );
    }

    if (normalized.length > MAX_EXTRACTED_CHARS) {
      return normalized.slice(0, MAX_EXTRACTED_CHARS);
    }

    return normalized;
  }
}
