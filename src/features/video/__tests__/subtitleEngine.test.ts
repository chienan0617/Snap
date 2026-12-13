import { describe, expect, it } from 'vitest';
import {
  formatCuesToSrt,
  formatSrtTimestamp,
  getActiveSubtitlesAtTime,
  parseSrtTimestamp,
  parseSrtToCues,
  sanitizeSubtitleStyle,
  splitScriptToCues,
} from '../engine/subtitleEngine';

describe('subtitleEngine', () => {
  it('formats and parses SRT timestamps accurately', () => {
    expect(formatSrtTimestamp(0)).toBe('00:00:00,000');
    expect(formatSrtTimestamp(3_723_456)).toBe('01:02:03,456');

    expect(parseSrtTimestamp('00:00:01,250')).toBe(1250);
    expect(parseSrtTimestamp('01:02:03.45')).toBe(3_723_450);
    expect(parseSrtTimestamp('invalid')).toBeNull();
  });

  it('round-trips multi-cue SRT files including multi-line Traditional Chinese captions', () => {
    const rawSrt = [
      '1',
      '00:00:00,500 --> 00:00:02,800',
      '歡迎來到 CA Studio',
      '影片剪輯工作室',
      '',
      '2',
      '00:00:03,000 --> 00:00:05,500',
      '支援即時字幕與 SRT 匯出入',
    ].join('\n');

    const cues = parseSrtToCues(rawSrt);
    expect(cues).toHaveLength(2);
    expect(cues[0].startMs).toBe(500);
    expect(cues[0].endMs).toBe(2800);
    expect(cues[0].text).toBe('歡迎來到 CA Studio\n影片剪輯工作室');
    expect(cues[1].startMs).toBe(3000);
    expect(cues[1].endMs).toBe(5500);

    const serialized = formatCuesToSrt(cues);
    const reparsed = parseSrtToCues(serialized);
    expect(reparsed).toHaveLength(2);
    expect(reparsed[0].text).toBe(cues[0].text);
    expect(reparsed[1].startMs).toBe(3000);
  });

  it('splits multi-line script evenly across remaining timeline duration', () => {
    const cues = splitScriptToCues('第一句\n\n第二句\n第三句\n', 1000, 10_000);
    expect(cues).toHaveLength(3);
    expect(cues[0]).toMatchObject({ text: '第一句', startMs: 1000, endMs: 4000 });
    expect(cues[1]).toMatchObject({ text: '第二句', startMs: 4000, endMs: 7000 });
    expect(cues[2]).toMatchObject({ text: '第三句', startMs: 7000, endMs: 10_000 });

    const activeAt4500 = getActiveSubtitlesAtTime(cues, 4500);
    expect(activeAt4500).toHaveLength(1);
    expect(activeAt4500[0].text).toBe('第二句');
  });

  it('sanitizes out-of-range subtitle style values safely', () => {
    const style = sanitizeSubtitleStyle({
      preset: 'glass-pill',
      fontSize: 999,
      bgOpacity: -5,
      yPosition: 2.5,
      bold: false,
    });
    expect(style.preset).toBe('glass-pill');
    expect(style.fontSize).toBe(72);
    expect(style.bgOpacity).toBe(0);
    expect(style.yPosition).toBe(0.95);
    expect(style.bold).toBe(false);
  });
});
