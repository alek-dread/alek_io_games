import { describe, expect, it } from 'vitest';
import {
  buildInviteUrl,
  generateRoomCode,
  isNetPacket,
  normalizeRoomCode,
  parseRoomCodeFromUrl,
  roomCodeToPeerId,
  stepInterpolatedTransform,
} from '../src/net/protocol';

describe('WebRTC P2P Multiplayer Protocol & Helpers', () => {
  it('generates clean 4-char room codes, normalizes input, and builds GitHub Pages invite URLs', () => {
    const code = generateRoomCode();
    expect(code).toMatch(/^[A-Z2-9]{4}$/);

    expect(normalizeRoomCode(' k7-m4 ')).toBe('K7M4');
    expect(roomCodeToPeerId('k7m4')).toBe('tuxgun-room-K7M4');

    const pagesUrl = buildInviteUrl('k7m4', 'https://alek.github.io/tux_gun/');
    expect(pagesUrl).toBe('https://alek.github.io/tux_gun/?room=K7M4');

    const parsed = parseRoomCodeFromUrl(new URL(pagesUrl).search);
    expect(parsed).toBe('K7M4');
    expect(parseRoomCodeFromUrl('?foo=bar')).toBeNull();
  });

  it('validates network packet shapes safely', () => {
    expect(isNetPacket({ type: 'ping', t: 123 })).toBe(true);
    expect(isNetPacket(null)).toBe(false);
    expect(isNetPacket('raw')).toBe(false);
    expect(isNetPacket({ foo: 1 })).toBe(false);
  });

  it('interpolates remote Tux transforms smoothly, wraps yaw across PI, and snaps on respawn teleports', () => {
    const cur = { x: 0, y: 1, z: 0, yaw: Math.PI - 0.1, pitch: 0 };
    const tgt = { x: 2, y: 1, z: 0, yaw: -Math.PI + 0.1, pitch: 0.2 };

    stepInterpolatedTransform(cur, tgt, 0.05);
    expect(cur.x).toBeGreaterThan(0.5);
    expect(cur.x).toBeLessThan(2);
    // Shortest angular path crosses +PI rather than spinning 340 degrees backwards!
    expect(Math.abs(cur.yaw)).toBeGreaterThan(2.9);

    // Respawn teleport (>12m away) snaps cleanly without flying across the map
    const farTarget = { x: 0, y: 1, z: 96, yaw: 0, pitch: 0 };
    stepInterpolatedTransform(cur, farTarget, 0.05);
    expect(cur.z).toBe(96);
    expect(cur.yaw).toBe(0);
  });
});
