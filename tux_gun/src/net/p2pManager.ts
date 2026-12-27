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

// A fresh pose or snapshot supersedes any unsent update. Keep room for reliable events.
const MAX_SNAPSHOT_QUEUE_BYTES = 64 * 1024;

function sendPacket(conn: DataConnection, packet: NetPacket): void {
  if (!conn.open) return;
  const replaceable = packet.type === 'client_pose' || packet.type === 'vehicle_pose'
    || (packet.type === 'world_state' && !packet.final);
  if (replaceable && conn.dataChannel.bufferedAmount >= MAX_SNAPSHOT_QUEUE_BYTES) return;
  conn.send(packet);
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
      if (this.peer !== peer) return;
      this.localPeerId = id;
      this.callbacks.onStatusChange(t('p2pHostActive', { code }), 'host', code);
    });

    peer.on('connection', (conn) => {
      if (this.peer !== peer) return;
      conn.on('open', () => {
        if (this.peer !== peer) return;
        // Check at open time: several concurrent joins can start before a single channel opens.
        if (this.clientConns.size >= 11 || this.clientConns.has(conn.peer)) {
          conn.send({ type: 'error', message: t('p2pRoomFull') } satisfies NetPacket);
          setTimeout(() => conn.close(), 250);
          return;
        }
        this.clientConns.set(conn.peer, conn);
        this.callbacks.onPeerConnected(conn.peer);
      });

      conn.on('data', (raw) => {
        if (this.clientConns.get(conn.peer) !== conn || !isNetPacket(raw)) return;
        if (raw.type === 'ping') {
          conn.send({ type: 'pong', t: raw.t } satisfies NetPacket);
          return;
        }
        this.callbacks.onPacket(conn.peer, raw);
      });

      const cleanup = () => {
        if (this.clientConns.get(conn.peer) === conn) {
          this.clientConns.delete(conn.peer);
          this.callbacks.onPeerDisconnected(conn.peer);
        }
      };
      conn.on('close', cleanup);
      conn.on('error', cleanup);
    });

    peer.on('disconnected', () => {
      if (this.peer !== peer || peer.destroyed) return;
      // Signaling server dropped while WebRTC DataChannels may still be healthy — attempt silent reconnect!
      try {
        peer.reconnect();
      } catch {
        // Ignore if already reconnecting
      }
    });

    peer.on('error', (err) => {
      if (this.peer !== peer) return;
      const errType = (err as { type?: string }).type ?? '';
      if (errType === 'unavailable-id' && !preferredCode && retryCount < 4) {
        // Collision on random 4-char code — retry cleanly with a new code
        this.hostRoom(undefined, retryCount + 1);
        return;
      }
      // Don't tear down an active room with open DataChannels on transient signaling network blips!
      if (this.clientConns.size > 0 && (errType === 'network' || errType === 'server-error' || errType === 'socket-error' || errType === 'disconnected')) {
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
    this.disconnect(false);
    const code = normalizeRoomCode(rawCode);
    if (code.length < 3) {
      this.callbacks.onStatusChange(t('p2pEnterCode'), 'offline', null, true);
      return;
    }

    this.role = 'client';
    this.roomCode = code;
    this.callbacks.onStatusChange(t('p2pConnecting', { code }), 'client', code);

    const peer = new Peer({
      debug: 0,
      config: RTC_CONFIG,
    });
    this.peer = peer;

    this.connectTimeoutId = window.setTimeout(() => {
      if (this.peer === peer && (!this.hostConn || !this.hostConn.open)) {
        this.disconnect(false);
        this.callbacks.onStatusChange(t('p2pTimeout', { code }), 'offline', null, true);
      }
    }, 11000);

    peer.on('open', (id) => {
      if (this.peer !== peer) return;
      this.localPeerId = id;
      const targetId = roomCodeToPeerId(code);
      const conn = peer.connect(targetId, { reliable: true });
      this.hostConn = conn;

      conn.on('open', () => {
        if (this.hostConn !== conn) return;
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

      // A full room sends its reason before closing the channel.
      let disconnectReason: string | undefined;
      conn.on('data', (raw) => {
        if (this.hostConn !== conn || !isNetPacket(raw)) return;
        if (raw.type === 'error') disconnectReason = raw.message;
        if (raw.type === 'pong') {
          this.pingMs = Math.max(1, Math.round(performance.now() - raw.t));
          this.callbacks.onPingUpdate(this.pingMs);
          return;
        }
        this.callbacks.onPacket(targetId, raw);
      });

      const onDrop = () => {
        if (this.hostConn !== conn) return;
        this.disconnect(false);
        this.callbacks.onPeerDisconnected(targetId);
        this.callbacks.onStatusChange(disconnectReason ?? t('p2pHostLost'), 'offline', null, true);
      };
      conn.on('close', onDrop);
      conn.on('error', onDrop);
    });

    peer.on('disconnected', () => {
      if (this.peer !== peer || peer.destroyed) return;
      try {
        peer.reconnect();
      } catch {
        // Ignore
      }
    });

    peer.on('error', (err) => {
      if (this.peer !== peer) return;
      const errType = (err as { type?: string }).type ?? '';
      // Keep live P2P session alive if DataChannel to Host is still open despite signaling drop
      if (this.hostConn?.open && (errType === 'network' || errType === 'server-error' || errType === 'socket-error' || errType === 'disconnected')) {
        return;
      }
      clearTimeout(this.connectTimeoutId);
      const msg =
        errType === 'peer-unavailable'
          ? t('p2pNotFound', { code })
          : t('p2pConnError', { msg: err.message || errType });
      const hadSession = this.hostConn?.open;
      this.disconnect(false);
      if (hadSession) this.callbacks.onPeerDisconnected(roomCodeToPeerId(code));
      this.callbacks.onStatusChange(msg, 'offline', null, true);
    });
  }

  sendToHost(packet: NetPacket): void {
    if (this.hostConn) sendPacket(this.hostConn, packet);
  }

  sendToPeer(peerId: string, packet: NetPacket): void {
    const conn = this.clientConns.get(peerId);
    if (conn) sendPacket(conn, packet);
  }

  broadcast(packet: NetPacket, excludePeerId?: string): void {
    for (const [id, conn] of this.clientConns.entries()) {
      if (id !== excludePeerId) sendPacket(conn, packet);
    }
  }

  disconnect(notify = true): void {
    clearTimeout(this.connectTimeoutId);
    clearInterval(this.pingIntervalId);
    // PeerJS emits close synchronously, and may still deliver late errors from a previous room.
    const peer = this.peer;
    const host = this.hostConn;
    const clients = [...this.clientConns.values()];
    this.peer = null;
    this.hostConn = null;
    this.clientConns.clear();
    this.role = 'offline';
    this.roomCode = null;
    this.localPeerId = 'local';
    this.pingMs = 0;
    if (host) clients.push(host);
    for (const conn of clients) {
      try {
        conn.close();
      } catch {
        // A channel may have closed concurrently.
      }
    }
    try {
      peer?.destroy();
    } catch {
      // Already destroyed.
    }
    if (notify) {
      this.callbacks.onStatusChange(t('mpOffline'), 'offline', null);
    }
  }
}
