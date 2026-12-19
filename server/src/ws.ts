import type { Server as HttpServer } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import type {
  GroupMember,
  LiftWaitEstimate,
  MeetupPin,
  OpsStatus,
  WsClientEvent,
  WsServerEvent,
} from '@alpinesync/core';
import type { AlpineStore } from './db.js';
import {
  applyMemberTelemetry,
  buildGroupSnapshot,
  normalizeGroupCode,
} from './snapshot.js';

interface ClientSubscription {
  groupCode: string;
  resortId: string;
}

interface CompactTelemetryPacket {
  t: 'tel';
  g: string;
  m: string;
  x: number;
  y: number;
  z: number;
  s: number;
  b: number;
}

export class AlpineWsHub {
  readonly wss: WebSocketServer;
  private readonly subscriptions = new Map<WebSocket, ClientSubscription>();
  private readonly db: AlpineStore;

  constructor(httpServer: HttpServer, db: AlpineStore) {
    this.db = db;
    this.wss = new WebSocketServer({ server: httpServer, path: '/ws' });

    this.wss.on('connection', (socket) => {
      socket.on('message', (raw) => {
        this.handleMessage(socket, raw.toString('utf8'));
      });
      socket.on('close', () => {
        this.subscriptions.delete(socket);
      });
      socket.on('error', () => {
        this.subscriptions.delete(socket);
      });
    });
  }

  private handleMessage(socket: WebSocket, rawText: string): void {
    let parsed: WsClientEvent | CompactTelemetryPacket;
    try {
      parsed = JSON.parse(rawText) as WsClientEvent | CompactTelemetryPacket;
    } catch {
      return;
    }

    if ('type' in parsed && parsed.type === 'subscribe') {
      const groupCode =
        normalizeGroupCode(parsed.groupCode) || parsed.groupCode?.trim();
      const resortId = parsed.resortId?.trim();
      if (!groupCode || !resortId) return;

      this.subscriptions.set(socket, { groupCode, resortId });
      const snapshot = buildGroupSnapshot(this.db, groupCode, resortId);
      const event: WsServerEvent = {
        type: 'group_snapshot',
        groupCode: snapshot.groupCode,
        members: snapshot.members,
        meetupPins: snapshot.meetupPins,
        waitEstimates: snapshot.waitEstimates,
        opsOverrides: snapshot.opsOverrides,
        lastLiftAlerts: snapshot.lastLiftAlerts,
      };
      this.sendJson(socket, event);
      return;
    }

    const telemetry = this.normalizeTelemetry(parsed);
    if (!telemetry) return;

    const sub = this.subscriptions.get(socket);
    const normalizedGroup =
      normalizeGroupCode(telemetry.groupCode) || telemetry.groupCode;
    const member = applyMemberTelemetry(this.db, {
      ...telemetry,
      groupCode: normalizedGroup,
      resortId: sub?.resortId,
    });
    if (member.sharingActive) {
      this.broadcastMemberUpdate(normalizedGroup, member);
    }
  }

  private normalizeTelemetry(
    msg: WsClientEvent | CompactTelemetryPacket,
  ): {
    groupCode: string;
    memberId: string;
    lng: number;
    lat: number;
    elevationM: number;
    speedKmh: number;
    bearingDeg: number;
  } | null {
    if ('type' in msg && msg.type === 'telemetry') {
      if (
        typeof msg.groupCode !== 'string' ||
        typeof msg.memberId !== 'string' ||
        !Number.isFinite(msg.lng) ||
        !Number.isFinite(msg.lat) ||
        !Number.isFinite(msg.elevationM) ||
        !Number.isFinite(msg.speedKmh) ||
        !Number.isFinite(msg.bearingDeg)
      ) {
        return null;
      }
      return {
        groupCode: msg.groupCode,
        memberId: msg.memberId,
        lng: msg.lng,
        lat: msg.lat,
        elevationM: msg.elevationM,
        speedKmh: msg.speedKmh,
        bearingDeg: msg.bearingDeg,
      };
    }

    if ('t' in msg && msg.t === 'tel') {
      if (
        typeof msg.g !== 'string' ||
        typeof msg.m !== 'string' ||
        !Number.isFinite(msg.x) ||
        !Number.isFinite(msg.y) ||
        !Number.isFinite(msg.z) ||
        !Number.isFinite(msg.s) ||
        !Number.isFinite(msg.b)
      ) {
        return null;
      }
      return {
        groupCode: msg.g,
        memberId: msg.m,
        lng: msg.x,
        lat: msg.y,
        elevationM: msg.z,
        speedKmh: msg.s,
        bearingDeg: msg.b,
      };
    }

    return null;
  }

  broadcastMemberUpdate(groupCode: string, member: GroupMember): void {
    const event: WsServerEvent = { type: 'member_update', member };
    this.broadcastToGroup(groupCode, event);
  }

  broadcastMeetupPin(groupCode: string, pin: MeetupPin): void {
    const event: WsServerEvent = { type: 'meetup_pin', pin };
    this.broadcastToGroup(groupCode, event);
  }

  broadcastOpsUpdate(
    resortId: string,
    edgeId: string,
    status: OpsStatus,
  ): void {
    const event: WsServerEvent = {
      type: 'ops_update',
      resortId,
      edgeId,
      status,
    };
    this.broadcastToResort(resortId, event);
  }

  broadcastWaitUpdate(resortId: string, estimate: LiftWaitEstimate): void {
    const event: WsServerEvent = { type: 'wait_update', estimate };
    this.broadcastToResort(resortId, event);
  }

  private broadcastToGroup(groupCode: string, event: WsServerEvent): void {
    const payload = JSON.stringify(event);
    for (const [client, sub] of this.subscriptions.entries()) {
      if (sub.groupCode === groupCode && client.readyState === WebSocket.OPEN) {
        client.send(payload);
      }
    }
  }

  private broadcastToResort(resortId: string, event: WsServerEvent): void {
    const payload = JSON.stringify(event);
    for (const [client, sub] of this.subscriptions.entries()) {
      if (sub.resortId === resortId && client.readyState === WebSocket.OPEN) {
        client.send(payload);
      }
    }
  }

  private sendJson(socket: WebSocket, event: WsServerEvent): void {
    if (socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(event));
    }
  }

  close(): Promise<void> {
    return new Promise((resolve) => {
      for (const client of this.wss.clients) {
        client.terminate();
      }
      this.wss.close(() => resolve());
    });
  }
}
