import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { P2PNetworkManager } from '../src/net/p2pManager';
import { isNetPacket, type NetPacket } from '../src/net/protocol';

const hello = {
  type: 'hello', name: 'Tux', team: 'red', classId: 'assault', weaponId: 'ak_tux',
} as const;

const world: Extract<NetPacket, { type: 'world_state' }> = {
  type: 'world_state', blueScore: 123, redScore: 110, maxScore: 200, barrelMask: 3,
  flags: [{ id: 'flag_a', owner: null, progress: 0, contested: false, blueCount: 0, redCount: 0 }],
  entities: [{
    id: 'Tux', name: 'Tux', team: 'red', classId: 'assault', weaponId: 'ak_tux',
    isBot: false, x: 1, y: 0, z: 2, yaw: -1, pitch: 1, speed: 5, alive: true,
    crouching: false, reloading: false, hp: 100, kills: 1, deaths: 0, score: 100,
    spotted: false, firing: false,
  }],
};

describe('Wire validation', () => {
  it('rejects unknown identifiers and invalid nested fields before creating rigs', () => {
    expect(isNetPacket(hello)).toBe(true);
    expect(isNetPacket({ ...hello, classId: 'constructor' })).toBe(false);
    expect(isNetPacket({ ...hello, weaponId: 'unknown' })).toBe(false);
    expect(isNetPacket({ type: 'ping', t: NaN })).toBe(false);
    expect(isNetPacket({ type: 'invalid' })).toBe(false);
    expect(isNetPacket(world)).toBe(true);
    expect(isNetPacket({ ...world, entities: [{ ...world.entities[0], yaw: Infinity }] })).toBe(false);
    expect(isNetPacket({ ...world, entities: Array(100).fill(world.entities[0]) })).toBe(false);
    expect(isNetPacket({ ...world, flags: [null] })).toBe(false);
    expect(isNetPacket({ ...world, vehicles: [{}] })).toBe(false);
  });

  it('accepts optional values encoded by BinaryPack as null', () => {
    expect(isNetPacket({
      type: 'shot', shooterId: 'id', shooterName: 'Tux', team: 'red', weaponId: 'ak_tux',
      mx: 1, my: 2, mz: 3, ex: 4, ey: 5, ez: 6, hitTargetId: null, barrelTag: null, damage: null,
    })).toBe(true);
  });
});

const { FakeChannel, peers, FakePeer } = vi.hoisted(() => {
  class Emitter {
    callbacks = new Map<string, (value?: unknown) => void>();
    on(name: string, cb: (value?: unknown) => void) { this.callbacks.set(name, cb); }
    emit(name: string, value?: unknown) { this.callbacks.get(name)?.(value); }
  }
  class FakeChannel extends Emitter {
    open = true;
    dataChannel = { bufferedAmount: 0 };
    send = vi.fn();
    constructor(readonly peer: string) { super(); }
    close() {
      this.open = false;
      this.emit('close');
    }
  }
  const peers: FakePeer[] = [];
  class FakePeer extends Emitter {
    channel = new FakeChannel('host');
    constructor() { super(); peers.push(this); }
    connect() { return this.channel; }
    destroy() {}
  }
  return { FakeChannel, peers, FakePeer };
});
vi.mock('peerjs', () => ({ default: FakePeer }));

function session() {
  const callbacks = {
    onStatusChange: vi.fn(), onPeerConnected: vi.fn(), onPeerDisconnected: vi.fn(),
    onPacket: vi.fn(), onPingUpdate: vi.fn(),
  };
  return { net: new P2PNetworkManager(callbacks), callbacks };
}

describe('PeerJS lifecycle', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('window', globalThis);
    peers.length = 0;
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('ignores synchronous close and late callbacks when switching rooms', () => {
    const { net, callbacks } = session();
    net.joinRoom('TEST', hello);
    const old = peers[0];
    old.emit('open', 'friend');
    old.channel.emit('open');
    expect(old.channel.send).toHaveBeenCalledWith(hello);
    net.joinRoom('NEW1', hello);
    old.emit('error', { message: 'late' });
    old.channel.emit('data', world);
    old.channel.emit('error');
    expect(callbacks.onPeerDisconnected).not.toHaveBeenCalled();
    expect(callbacks.onPacket).not.toHaveBeenCalled();
    expect(net.roomCode).toBe('NEW1');
    peers[1].emit('open', 'friend');
    peers[1].channel.emit('open');
    peers[1].channel.close();
    expect(callbacks.onPeerDisconnected).toHaveBeenCalledTimes(1);
    expect(net.isOnline).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('preserves the host rejection reason when the connection closes', () => {
    const { net, callbacks } = session();
    net.joinRoom('TEST', hello);
    peers[0].emit('open', 'friend');
    peers[0].channel.emit('open');
    peers[0].channel.emit('data', { type: 'error', message: 'Room full' });
    peers[0].channel.close();
    expect(callbacks.onStatusChange).toHaveBeenLastCalledWith('Room full', 'offline', null, true);
  });

  it('limits concurrent joins at channel open and keeps events flowing during congestion', () => {
    const { net, callbacks } = session();
    net.hostRoom('TEST');
    const channels = Array.from({ length: 12 }, (_, i) => new FakeChannel('guest' + i));
    for (const conn of channels) peers[0].emit('connection', conn);
    for (const conn of channels) conn.emit('open');
    expect(callbacks.onPeerConnected).toHaveBeenCalledTimes(11);
    channels[11].emit('data', hello);
    expect(callbacks.onPacket).not.toHaveBeenCalled();
    channels[0].dataChannel.bufferedAmount = 80000;
    const final = { type: 'match_end', winner: 'blue', blueScore: 5, redScore: 0 } as const;
    const stats = { ...world, final: true };
    expect(isNetPacket(stats)).toBe(true);
    net.broadcast(world);
    net.broadcast(stats);
    net.broadcast(final);
    expect(channels[0].send.mock.calls).toEqual([[stats], [final]]);
    expect(channels[1].send.mock.calls).toEqual([[world], [stats], [final]]);
    vi.advanceTimersByTime(300);
    expect(channels[11].open).toBe(false);
    net.disconnect();
    expect(callbacks.onPeerDisconnected).not.toHaveBeenCalled();
  });
});
