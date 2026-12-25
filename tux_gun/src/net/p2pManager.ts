import Peer, { type DataConnection } from 'peerjs';
import { t } from '../i18n';
import {
  generateRoomCode,
  isNetPacket,
  normalizeRoomCode,
  roomCodeToPeerId,
  type NetPacket,
  type NetRole,
} from './protocol';

export interface P2PCallbacks {
  onStatusChange: (status: string, role: NetRole, roomCode: string | null, error?: boolean) => void;
  onPeerConnected: (peerId: string) => void;
  onPeerDisconnected: (peerId: string) => void;
  onPacket: (fromPeerId: string, packet: NetPacket) => void;
  onPingUpdate: (pingMs: number) => void;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ],
};

/**
 * Zero-server WebRTC P2P Star Transport powered by PeerJS.
 * Works directly from static GitHub Pages HTTPS hosting without any custom backend!
 */
export class P2PNetworkManager {
  role: NetRole = 'offline';
  roomCode: string | null = null;
  localPeerId = 'local';
  pingMs = 0;

  private peer: Peer | null = null;
  private hostConn: DataConnection | null = null;
  private clientConns = new Map<string, DataConnection>();
  private callbacks: P2PCallbacks;
  private connectTimeoutId = 0;
  private pingIntervalId = 0;

  constructor(callbacks: P2PCallbacks) {
    this.callbacks = callbacks;
  }

  get isOnline(): boolean {
    return this.role !== 'offline';
  }

  get isHost(): boolean {
    return this.role === 'host';
  }

  get isClient(): boolean {
    return this.role === 'client';
  }

  getConnectedPeerIds(): string[] {
    return Array.from(this.clientConns.keys());
  }

  /**
   * Starts hosting a room under a short 4-char code (e.g. "K7M4").
   */
  hostRoom(preferredCode?: string, retryCount = 0): void {
    this.disconnect(false);
    const code = preferredCode ? normalizeRoomCode(preferredCode) : generateRoomCode();
    const peerId = roomCodeToPeerId(code);

    this.role = 'host';
    this.roomCode = code;
    this.localPeerId = peerId;
    this.callbacks.onStatusChange(t('p2pCreating', { code }), 'host', code);

    const peer = new Peer(peerId, {
      debug: 0,
      config: RTC_CONFIG,
    });
    this.peer = peer;

    peer.on('open', (id) => {
      this.localPeerId = id;
      this.callbacks.onStatusChange(t('p2pHostActive', { code }), 'host', code);
    });

    peer.on('connection', (conn) => {
      if (this.clientConns.size >= 11) {
        conn.on('open', () => {
          conn.send({ type: 'error', message: t('p2pRoomFull') } satisfies NetPacket);
          setTimeout(() => conn.close(), 250);
        });
        return;
      }

      conn.on('open', () => {
        this.clientConns.set(conn.peer, conn);
        this.callbacks.onPeerConnected(conn.peer);
      });

      conn.on('data', (raw) => {
        if (!isNetPacket(raw)) return;
        if (raw.type === 'ping') {
          conn.send({ type: 'pong', t: raw.t } satisfies NetPacket);
          return;
        }
        this.callbacks.onPacket(conn.peer, raw);
      });

      const cleanup = () => {
        if (this.clientConns.delete(conn.peer)) {
          this.callbacks.onPeerDisconnected(conn.peer);
        }
      };
      conn.on('close', cleanup);
      conn.on('error', cleanup);
    });

    peer.on('error', (err) => {
      const errType = (err as { type?: string }).type ?? '';
      if (errType === 'unavailable-id' && !preferredCode && retryCount < 4) {
        // Collision on random 4-char code — retry cleanly with a new code
        this.hostRoom(undefined, retryCount + 1);
        return;
      }
      this.disconnect(false);
      this.callbacks.onStatusChange(t('p2pErrorWebrtc', { msg: err.message || errType }), 'offline', null, true);
    });
  }

  /**
   * Connects as a client to a friend's room code.
   */
  joinRoom(rawCode: string, helloPacket: Extract<NetPacket, { type: 'hello' }>): void {
    const code = normalizeRoomCode(rawCode);
    if (code.length < 3) {
      this.callbacks.onStatusChange(t('p2pEnterCode'), 'offline', null, true);
      return;
    }

    this.disconnect(false);
    this.role = 'client';
    this.roomCode = code;
    this.callbacks.onStatusChange(t('p2pConnecting', { code }), 'client', code);

    const peer = new Peer({
      debug: 0,
      config: RTC_CONFIG,
    });
    this.peer = peer;

    this.connectTimeoutId = window.setTimeout(() => {
      if (this.role === 'client' && (!this.hostConn || !this.hostConn.open)) {
        this.disconnect(false);
        this.callbacks.onStatusChange(t('p2pTimeout', { code }), 'offline', null, true);
      }
    }, 11000);

    peer.on('open', (id) => {
      this.localPeerId = id;
      const targetId = roomCodeToPeerId(code);
      const conn = peer.connect(targetId, { reliable: true });
      this.hostConn = conn;

      conn.on('open', () => {
        clearTimeout(this.connectTimeoutId);
        conn.send(helloPacket);
        this.callbacks.onStatusChange(t('p2pConnected', { code }), 'client', code);

        // Start 2s RTT ping loop
        clearInterval(this.pingIntervalId);
        this.pingIntervalId = window.setInterval(() => {
          if (conn.open) {
            conn.send({ type: 'ping', t: performance.now() } satisfies NetPacket);
          }
        }, 2000);
      });

      conn.on('data', (raw) => {
        if (!isNetPacket(raw)) return;
        if (raw.type === 'pong') {
          this.pingMs = Math.max(1, Math.round(performance.now() - raw.t));
          this.callbacks.onPingUpdate(this.pingMs);
          return;
        }
        this.callbacks.onPacket(targetId, raw);
      });

      const onDrop = () => {
        clearTimeout(this.connectTimeoutId);
        clearInterval(this.pingIntervalId);
        if (this.role === 'client') {
          this.disconnect(false);
          this.callbacks.onPeerDisconnected(targetId);
          this.callbacks.onStatusChange(t('p2pHostLost'), 'offline', null, true);
        }
      };
      conn.on('close', onDrop);
      conn.on('error', onDrop);
    });

    peer.on('error', (err) => {
      clearTimeout(this.connectTimeoutId);
      const errType = (err as { type?: string }).type ?? '';
      const msg =
        errType === 'peer-unavailable'
          ? t('p2pNotFound', { code })
          : t('p2pConnError', { msg: err.message || errType });
      this.disconnect(false);
      this.callbacks.onStatusChange(msg, 'offline', null, true);
    });
  }

  sendToHost(packet: NetPacket): void {
    if (this.hostConn && this.hostConn.open) {
      this.hostConn.send(packet);
    }
  }

  sendToPeer(peerId: string, packet: NetPacket): void {
    const conn = this.clientConns.get(peerId);
    if (conn && conn.open) {
      conn.send(packet);
    }
  }

  broadcast(packet: NetPacket, excludePeerId?: string): void {
    for (const [id, conn] of this.clientConns.entries()) {
      if (id === excludePeerId || !conn.open) continue;
      conn.send(packet);
    }
  }

  disconnect(notify = true): void {
    clearTimeout(this.connectTimeoutId);
    clearInterval(this.pingIntervalId);
    if (this.hostConn) {
      try {
        this.hostConn.close();
      } catch {
        // ignore
      }
      this.hostConn = null;
    }
    for (const conn of this.clientConns.values()) {
      try {
        conn.close();
      } catch {
        // ignore
      }
    }
    this.clientConns.clear();
    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {
        // ignore
      }
      this.peer = null;
    }
    this.role = 'offline';
    this.roomCode = null;
    this.localPeerId = 'local';
    this.pingMs = 0;
    if (notify) {
      this.callbacks.onStatusChange(t('mpOffline'), 'offline', null);
    }
  }
}
