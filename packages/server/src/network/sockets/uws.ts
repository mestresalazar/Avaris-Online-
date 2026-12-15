import http from 'node:http';

import WebSocketBase from '../websocket';
import Connection from '../connection';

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

    public constructor(socketHandler: SocketHandler) {
        super(config.host, config.port, socketHandler);

        this.httpServer = http.createServer((request, response) => {
            let { origin } = request.headers,
                allowedOrigin =
                    origin === 'https://incandescent-cat-283d87.netlify.app' ||
                    origin === 'https://avaris-online-game-7e8f91.netlify.app' ||
                    origin === 'https://avarisonline.com' ||
                    origin === 'http://localhost:9000' ||
                    origin === 'http://127.0.0.1:9000' ||
                    origin === 'http://localhost:4321' ||
                    origin === 'http://127.0.0.1:4321'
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
                        renderCommit: process.env.RENDER_GIT_COMMIT || 'unknown'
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
                origin === 'https://avaris-online-game-7e8f91.netlify.app' ||
                origin === 'https://avarisonline.com' ||
                origin === 'http://localhost:9000' ||
                origin === 'http://127.0.0.1:9000' ||
                origin === 'http://localhost:4321' ||
                origin === 'http://127.0.0.1:4321',
            remoteAddress =
                String(headers['cf-connecting-ip'] || '').trim() ||
                String(headers['x-forwarded-for'] || '')
                    .split(',')[0]
                    .trim() ||
                request.remoteAddress;

        if (!allowed) {
            request.reject(403, 'Origin not allowed');
            return;
        }

        let socket = request.accept(request.requestedProtocols[0] || '', request.origin),
            instance = Utils.createInstance(Modules.EntityType.Player),
            adapter = {
                remoteAddress,
                send: (message: string) => socket.sendUTF(message),
                end: (code = 1000, reason = '') => socket.drop(code, reason),
                getRemoteAddressAsText: () => remoteAddress
            } as unknown as HeaderWebSocket,
            connection = new Connection(instance, adapter);

        this.connections.set(socket, connection);
        this.addCallback?.(connection);

        socket.on('message', (message) => {
            if (message.type !== 'utf8') return;

            let payload = message.utf8Data;
            connection.messageRate++;
            if (connection.messageRate > config.messageLimit) return connection.reject('ratelimit');

            try {
                if (connection.isDuplicate(payload)) return;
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
