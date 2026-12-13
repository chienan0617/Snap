import { describe, expect, it, vi } from 'vitest';
import { buildExportFileName as buildPhotoExportFileName } from '../../engine/exportPipeline';
import { buildAudioExportFileName } from '../../features/audio/engine/audioExportEngine';
import { sanitizeExportFilename as buildSlidesExportFileName } from '../../features/slides/exporters/slideRasterizer';
import { buildExportFileName as buildVideoExportFileName } from '../../features/video/engine/videoExportEngine';
import { formatExportFileNameWithHex, generateHexSuffix } from '../exportFileName';

describe('exportFileName 4-char hex suffix utility & studio exporters', () => {
  it('generates exact 4-character lowercase hexadecimal suffixes including leading zeros', () => {
    const samples = new Set<string>();
    for (let i = 0; i < 64; i += 1) {
      const hex = generateHexSuffix();
      expect(hex).toMatch(/^[0-9a-f]{4}$/);
      samples.add(hex);
    }
    expect(samples.size).toBeGreaterThan(1);

    const spy = vi.spyOn(globalThis.crypto, 'getRandomValues').mockImplementation((arr) => {
      if (arr instanceof Uint8Array) {
        arr[0] = 0x00;
        arr[1] = 0x0a;
      }
      return arr;
    });
    try {
      expect(generateHexSuffix()).toBe('000a');
    } finally {
      spy.mockRestore();
    }
  });

  it('formats filenames with -<4-hex> before the extension and avoids duplicate extensions', () => {
    expect(formatExportFileNameWithHex('my-photo', 'png', 'a3f9')).toBe('my-photo-a3f9.png');
    expect(formatExportFileNameWithHex('my-deck.PPTX', '.pptx', '04c2')).toBe('my-deck-04c2.pptx');
    expect(formatExportFileNameWithHex('report-v2.1', 'pdf', '7e1b')).toBe('report-v2.1-7e1b.pdf');
    expect(formatExportFileNameWithHex('   ', 'mp4', 'ffff')).toBe('ca-studio-ffff.mp4');
    expect(formatExportFileNameWithHex('ca-studio-123', '', '12ab')).toBe('ca-studio-123-12ab');
  });

  it('appends 4-char hex suffix to Photo Studio export filenames', () => {
    expect(buildPhotoExportFileName('sunset.jpg', 'png')).toMatch(
      /^sunset-ca-\d{8}-[0-9a-f]{4}\.png$/,
    );
    expect(buildPhotoExportFileName(null, 'jpeg')).toMatch(
      /^ca-studio-ca-\d{8}-[0-9a-f]{4}\.jpg$/,
    );
  });

  it('appends 4-char hex suffix to Video Studio export filenames', () => {
    expect(buildVideoExportFileName('mp4')).toMatch(
      /^ca-studio-video-\d{8}-\d{6}-[0-9a-f]{4}\.mp4$/,
    );
    expect(buildVideoExportFileName('webm')).toMatch(
      /^ca-studio-video-\d{8}-\d{6}-[0-9a-f]{4}\.webm$/,
    );
  });

  it('appends 4-char hex suffix to Audio Studio export filenames', () => {
    expect(buildAudioExportFileName('podcast-ep1.mp3', 'mp3')).toMatch(
      /^podcast-ep1-[0-9a-f]{4}\.mp3$/,
    );
    expect(buildAudioExportFileName('', 'wav')).toMatch(/^ca-studio-audio-[0-9a-f]{4}\.wav$/);
  });

  it('appends 4-char hex suffix to Slides Studio export filenames (pptx, pdf, zip)', () => {
    expect(buildSlidesExportFileName('CA Studio 簡報', 'pptx')).toMatch(
      /^CA Studio 簡報-[0-9a-f]{4}\.pptx$/,
    );
    expect(buildSlidesExportFileName('Q3簡報.pdf', 'pdf')).toMatch(/^Q3簡報-[0-9a-f]{4}\.pdf$/);
    expect(buildSlidesExportFileName('', 'zip')).toMatch(/^ca-studio-slides-[0-9a-f]{4}\.zip$/);
  });
});
