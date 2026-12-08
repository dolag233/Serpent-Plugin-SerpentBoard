import { describe, expect, it } from 'vitest';

import { createZipBuffer, readZipEntries } from '../src/shared/zip';
import {
  attachmentExtensionFromMimeOrName,
  createEmptyBoardDocument,
  createFallbackBoardPng,
  extractSerpboardPreviewPng,
  packSerpboardArchive,
  sanitizeAttachmentId,
  unpackSerpboardArchive,
} from '../src/shared/serpboard-format';

describe('zip utilities', () => {
  it('round-trips Store and Deflate entries cleanly', () => {
    const small = Buffer.from('hi', 'utf8');
    const compressible = Buffer.from('SerpentBoard '.repeat(80), 'utf8');
    const binary = Buffer.from([1, 2, 3, 4, 5, 250, 251, 252]);

    const archive = createZipBuffer([
      { name: 'small.txt', data: small, compress: true },
      { name: 'notes/long.txt', data: compressible, compress: true },
      { name: 'raw.bin', data: binary, compress: false },
    ]);

    const entries = readZipEntries(archive);
    expect(entries.get('small.txt')?.equals(small)).toBe(true);
    expect(entries.get('notes/long.txt')?.equals(compressible)).toBe(true);
    expect(entries.get('raw.bin')?.equals(binary)).toBe(true);
  });

  it('rejects path traversal and corrupt CRC payloads', () => {
    expect(() =>
      createZipBuffer([{ name: '../escape.txt', data: Buffer.from('bad'), compress: false }]),
    ).toThrow(/Invalid ZIP entry name/);

    expect(() =>
      createZipBuffer([{ name: 'a/\0b.txt', data: Buffer.from('bad'), compress: false }]),
    ).toThrow(/Invalid ZIP entry name/);

    const archive = createZipBuffer([{ name: 'ok.txt', data: Buffer.from('payload-1234') }]);
    const tampered = Buffer.from(archive);
    // Flip a byte in the stored payload region right after local header + filename ('ok.txt' = 6 chars)
    const payloadIndex = 30 + 6 + 1;
    tampered[payloadIndex] = (tampered[payloadIndex]! ^ 0xff) & 0xff;
    expect(() => readZipEntries(tampered)).toThrow(/CRC-32 mismatch/);
  });

  it('rejects malformed central directory entries with traversal during read', () => {
    const archive = createZipBuffer([{ name: 'goodname.txt', data: Buffer.from('hello'), compress: false }]);
    const raw = Buffer.from(archive);
    const localIdx = raw.indexOf(Buffer.from('goodname.txt', 'utf8'));
    const centralIdx = raw.indexOf(Buffer.from('goodname.txt', 'utf8'), localIdx + 1);
    expect(centralIdx).toBeGreaterThan(localIdx);
    raw.write('../evil.txt\0'.slice(0, 12), centralIdx, 'utf8');
    expect(() => readZipEntries(raw)).toThrow(/Invalid ZIP entry name/);
  });
});

describe('serpboard format', () => {
  it('packs and unpacks a full .serpboard archive with attachments and preview.png', () => {
    const doc = createEmptyBoardDocument('Hero Moodboard', 'board-001');
    doc.items.push({
      id: 'img-1',
      kind: 'image',
      x: 120,
      y: 80,
      w: 320,
      h: 240,
      rotation: 0,
      opacity: 1,
      flipX: false,
      flipY: false,
      zIndex: 1,
      createdAt: '2026-12-06T00:00:00.000Z',
      source: {
        kind: 'embedded',
        attachmentId: 'att-hero',
        fileName: 'hero.png',
        mimeType: 'image/png',
        byteSize: 8,
      },
    });

    const fakeAttachment = Buffer.from([137, 80, 78, 71, 1, 2, 3, 4]);
    const previewPng = createFallbackBoardPng();
    expect(previewPng.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))).toBe(true);

    const packed = packSerpboardArchive({
      document: doc,
      attachments: {
        'att-hero': { data: fakeAttachment, extension: 'png' },
      },
      previewPng,
    });

    const unpacked = unpackSerpboardArchive(packed);
    expect(unpacked.document.id).toBe('board-001');
    expect(unpacked.document.title).toBe('Hero Moodboard');
    expect(unpacked.document.items).toHaveLength(1);
    expect(unpacked.attachments['att-hero']?.equals(fakeAttachment)).toBe(true);
    expect(unpacked.previewPng?.equals(previewPng)).toBe(true);
    expect(extractSerpboardPreviewPng(packed)?.equals(previewPng)).toBe(true);
  });

  it('extractSerpboardPreviewPng returns null gracefully on invalid buffers', () => {
    expect(extractSerpboardPreviewPng(Buffer.from('not a zip'))).toBeNull();
  });

  it('sanitizes attachment IDs and resolves extensions safely', () => {
    expect(sanitizeAttachmentId('img/01?abc')).toBe('img_01_abc');
    expect(() => sanitizeAttachmentId('..')).toThrow(/Invalid attachment id/);
    expect(attachmentExtensionFromMimeOrName('image/webp', 'photo')).toBe('webp');
    expect(attachmentExtensionFromMimeOrName('application/octet-stream', 'clip.MOV')).toBe('mov');
    expect(attachmentExtensionFromMimeOrName('audio/mpeg', 'track')).toBe('mp3');
    expect(attachmentExtensionFromMimeOrName('audio/wav', 'loop')).toBe('wav');
  });

  it('packs and unpacks audio waveform board items', () => {
    const doc = createEmptyBoardDocument('Audio Spec', 'board-audio');
    doc.items.push({
      id: 'audio-1',
      kind: 'audio',
      x: 40,
      y: 60,
      w: 360,
      h: 78,
      rotation: 0,
      opacity: 1,
      muted: false,
      loop: true,
      playbackRate: 1.25,
      durationMs: 4200,
      zIndex: 1,
      createdAt: '2026-12-07T00:00:00.000Z',
      source: {
        kind: 'embedded',
        attachmentId: 'att-audio',
        fileName: 'theme.wav',
        mimeType: 'audio/wav',
        byteSize: 4,
      },
    });

    const fakeWav = Buffer.from([82, 73, 70, 70]);
    const packed = packSerpboardArchive({
      document: doc,
      attachments: {
        'att-audio': { data: fakeWav, extension: 'wav' },
      },
    });
    const unpacked = unpackSerpboardArchive(packed);
    const node = unpacked.document.items[0];
    expect(node?.kind).toBe('audio');
    if (node?.kind === 'audio') {
      expect(node.w).toBe(360);
      expect(node.h).toBe(78);
      expect(node.loop).toBe(true);
      expect(node.playbackRate).toBe(1.25);
    }
    expect(unpacked.attachments['att-audio']?.equals(fakeWav)).toBe(true);
  });

  it('preserves unified line endpoints and dash styles across archive roundtrip', () => {
    const doc = createEmptyBoardDocument('Line Spec', 'board-line');
    doc.items.push({
      id: 'line-1',
      kind: 'shape',
      shape: 'line',
      x: 10,
      y: 20,
      w: 120,
      h: 40,
      strokeColor: '#3B82F6',
      fillColor: 'transparent',
      strokeWidth: 3,
      dashed: true,
      lineStyle: 'dashed',
      startHead: 'dot',
      endHead: 'diamond',
      zIndex: 1,
      createdAt: '2026-12-07T00:00:00.000Z',
    });

    const packed = packSerpboardArchive({ document: doc });
    const unpacked = unpackSerpboardArchive(packed);
    const line = unpacked.document.items[0];
    expect(line?.kind).toBe('shape');
    if (line?.kind === 'shape') {
      expect(line.shape).toBe('line');
      expect(line.lineStyle).toBe('dashed');
      expect(line.startHead).toBe('dot');
      expect(line.endHead).toBe('diamond');
    }
  });

  it('preserves text strokeColor, strokeWidth, and large fontSize across archive roundtrip', () => {
    const doc = createEmptyBoardDocument('Text Stroke Spec', 'board-text-stroke');
    doc.items.push({
      id: 'text-1',
      kind: 'text',
      x: 50,
      y: 60,
      w: 420,
      h: 240,
      text: 'Big Heading',
      fontSize: 160,
      fontWeight: 'bold',
      fontStyle: 'normal',
      textDecoration: 'none',
      fontFamily: 'display',
      align: 'center',
      color: '#FFFFFF',
      strokeColor: '#1E293B',
      strokeWidth: 4,
      showBackground: false,
      zIndex: 1,
      createdAt: '2026-12-08T00:00:00.000Z',
    });

    const packed = packSerpboardArchive({ document: doc });
    const unpacked = unpackSerpboardArchive(packed);
    const txt = unpacked.document.items[0];
    expect(txt?.kind).toBe('text');
    if (txt?.kind === 'text') {
      expect(txt.fontSize).toBe(160);
      expect(txt.strokeColor).toBe('#1E293B');
      expect(txt.strokeWidth).toBe(4);
    }
  });

  it('preserves frame opacity and custom title styling/position across archive roundtrip', () => {
    const doc = createEmptyBoardDocument('Frame Spec', 'board-frame');
    doc.items.push({
      id: 'frame-1',
      kind: 'frame',
      x: 100,
      y: 120,
      w: 500,
      h: 360,
      title: 'Character Sheet',
      backgroundColor: 'rgba(239, 68, 68, 0.1)',
      borderColor: '#EF4444',
      opacity: 0.75,
      titleFontSize: 22,
      titleColor: '#FFFFFF',
      titleFontWeight: 'bold',
      titleFontStyle: 'italic',
      titleTextDecoration: 'underline',
      titleFontFamily: 'display',
      titlePosition: 'bottom-right',
      zIndex: 1,
      createdAt: '2026-12-08T00:00:00.000Z',
    });

    const packed = packSerpboardArchive({ document: doc });
    const unpacked = unpackSerpboardArchive(packed);
    const frame = unpacked.document.items[0];
    expect(frame?.kind).toBe('frame');
    if (frame?.kind === 'frame') {
      expect(frame.opacity).toBe(0.75);
      expect(frame.titleFontSize).toBe(22);
      expect(frame.titleColor).toBe('#FFFFFF');
      expect(frame.titleFontWeight).toBe('bold');
      expect(frame.titleFontStyle).toBe('italic');
      expect(frame.titleTextDecoration).toBe('underline');
      expect(frame.titleFontFamily).toBe('display');
      expect(frame.titlePosition).toBe('bottom-right');
    }
  });
});
