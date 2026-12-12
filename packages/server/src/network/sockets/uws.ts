import http from 'node:http';

import WebSocketBase from '../websocket';
import Connection from '../connection';
import { networkStatus } from '../status';

import WebSocket from 'websocket';
import log from '@kaetram/common/util/log';
import config from '@kaetram/common/config';
import Utils from '@kaetram/common/util/utils';
import { Modules } from '@kaetram/common/network';

import type SocketHandler from '../sockethandler';
import type { HeaderWebSocket } from '../connection';
import type {
    connection as NativeConnection,
    request as WebSocketRequest,
    server as WebSocketServer
} from 'websocket';

export default class UWS extends WebSocketBase {
    private httpServer: http.Server;
    private webSocketServer: WebSocketServer;
    private connections = new Map<NativeConnection, Connection>();
    private connectionCount = 0;
    private handshakeCount = 0;
    private guestLoginCount = 0;

    public constructor(socketHandler: SocketHandler) {
        super(config.host, config.port, socketHandler);

        this.httpServer = http.createServer((request, response) => {
            let { origin } = request.headers,
                allowedOrigin =
                    origin === 'https://incandescent-cat-283d87.netlify.app' ||
                    origin === 'http://localhost:9000' ||
                    origin === 'http://127.0.0.1:9000'
                        ? origin
                        : undefined;

            if (allowedOrigin) {
                response.setHeader('Access-Control-Allow-Origin', allowedOrigin);
                response.setHeader('Vary', 'Origin');
            }
            response.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
            response.setHeader('Access-Control-Allow-Headers', 'Content-Type');

            if (request.method === 'OPTIONS') {
                response.writeHead(204);
                return response.end();
            }

            if (request.url === '/health') {
                response.writeHead(200, { 'Content-Type': 'application/json' });
                return response.end(
                    JSON.stringify({
                        status: 'ok',
                        service: 'avaris-game-server',
                        ws: true,
                        renderCommit: process.env.RENDER_GIT_COMMIT || 'unknown',
                        connections: this.connectionCount,
                        handshakes: this.handshakeCount,
                        guestLogins: this.guestLoginCount,
                        guestLoadStarted: networkStatus.guestLoadStarted,
                        guestLoadCompleted: networkStatus.guestLoadCompleted,
                        guestWelcomeSent: networkStatus.guestWelcomeSent
                    })
                );
            }

            response.writeHead(200, { 'Content-Type': 'text/plain' });
            response.end('Avaris Online game server');
        });

        this.webSocketServer = new WebSocket.server({
            httpServer: this.httpServer,
            autoAcceptConnections: false,
            keepalive: true,
            keepaliveInterval: 15_000
        });

        this.webSocketServer.on('request', this.handleRequest.bind(this));

        let port = Number(process.env.PORT || config.port || 10_000);
        this.httpServer.listen(port, '0.0.0.0', () => {
            log.info(`Server is listening for WebSocket connections on port: ${port}.`);
            this.initializedCallback?.();
        });
        this.httpServer.on('error', (error) => {
            throw error;
        });
    }

    private handleRequest(request: WebSocketRequest): void {
        let { headers } = request.httpRequest,
            origin = String(request.origin || ''),
            allowed =
                origin === '' ||
                origin === 'https://incandescent-cat-283d87.netlify.app' ||
                origin === 'http://localhost:9000' ||
                origin === 'http://127.0.0.1:9000',
            remoteAddress =
                String(headers['cf-connecting-ip'] || '').trim() ||
                String(headers['x-forwarded-for'] || '')
                    .split(',')[0]
                    .trim() ||
                request.remoteAddress,
            socket = allowed
                ? request.accept(request.requestedProtocols[0] || '', request.origin)
                : undefined,
            instance = Utils.createInstance(Modules.EntityType.Player),
            adapter = socket
                ? ({
                      remoteAddress,
                      send: (message: string) => socket.sendUTF(message),
                      end: (code = 1000, reason = '') => socket.drop(code, reason),
                      getRemoteAddressAsText: () => remoteAddress
                  } as unknown as HeaderWebSocket)
                : undefined,
            connection = socket && adapter ? new Connection(instance, adapter) : undefined;

        if (!socket || !connection) {
            request.reject(403, 'Origin not allowed');
            return;
        }

        this.connectionCount++;
        this.connections.set(socket, connection);
        this.addCallback?.(connection);

        socket.on('message', (message) => {
            if (message.type !== 'utf8') return;

            let payload = message.utf8Data;
            connection.messageRate++;
            if (connection.messageRate > config.messageLimit) return connection.reject('ratelimit');

            try {
                if (connection.isDuplicate(payload)) return;
                if (payload.includes('"opcode":2')) this.guestLoginCount++;
                if (payload.includes('"gVer"')) this.handshakeCount++;
                connection.messageCallback?.(JSON.parse(payload));
            } catch (error) {
                log.error(`Message could not be parsed: ${payload}.`);
                log.error(error);
            }
        });

        socket.on('close', () => {
            connection.closed = true;
            this.connections.delete(socket);
            this.socketHandler.remove(connection.instance);
            connection.handleClose();
        });
    }
}
