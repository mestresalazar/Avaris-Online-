import fs from 'node:fs/promises';

import dotenv from 'dotenv-extended';
import dotenvParseVariables from 'dotenv-parse-variables';

import type { DatabaseTypes } from './types/database';

export interface Config {
    name: string;
    host: string;
    port: number;
    ssl: boolean;

    serverId: number;
    accessToken: string;
    apiEnabled: boolean;
    apiPort: number;

    hubEnabled: boolean;
    hubHost: string;
    hubWsHost: string;
    hubPort: number; // API port for hub
    hubWsPort: number; // Websocket port for hub
    hubAccessToken: string;
    adminHost: string;
    adminPort: number;
    remoteServerHost: string;
    remoteApiHost: string;

    clientRemoteHost: string;
    clientRemotePort: number;

    cleanupThreshold: number;
    cleanupTime: number;

    database: DatabaseTypes;
    skipDatabase: boolean;

    mongodbHost: string;
    mongodbPort: number;
    mongodbUser: string;
    mongodbPassword: string;
    mongodbDatabase: string;
    mongodbSrv: boolean;
    mongodbTls: boolean;
    mongodbAuthSource: string;
    aggregateThreshold: number;

    tutorialEnabled: boolean;
    overrideAuth: boolean;
    disableRegister: boolean;
    maxPlayers: number;
    updateTime: number;
    gver: string;
    minor: string;
    regionCache: boolean;
    saveInterval: number;
    messageLimit: number;

    smtpHost: string;
    smtpPort: number;
    smtpUseSecure: boolean;
    smtpUser: string;
    smtpPassword: string;

    sentryOrg: string;
    sentryProject: string;
    sentryAuthToken: string;
    sentryDsn: string;

    stripeEndpoint: string;
    stripeKeyLocal: string;
    stripeSecretKey: string;

    discordEnabled: boolean;
    discordChannelId: string;
    discordBotToken: string;

    acceptLicense: boolean;

    debugging: boolean;
    debugLevel: 'all';
    fsDebugging: boolean;
}

console.debug(`Loading env values from [.env] with fallback to [.env.defaults]`);

function camelCase(str: string): string {
    return str
        .toLowerCase()
        .replace(/([_-][a-z])/g, (group) => group.toUpperCase().replace('-', '').replace('_', ''));
}

let {
        NODE_ENV,
        DATABASE,
        SKIP_DATABASE,
        MONGODB_DATABASE,
        MONGODB_HOST,
        MONGODB_USER,
        MONGODB_PASSWORD,
        MONGODB_SRV,
        MONGODB_TLS,
        MONGODB_AUTH_SOURCE,
        ACCEPT_LICENSE,
        TUTORIAL_ENABLED,
        HOST,
        PORT,
        CLIENT_REMOTE_HOST,
        CLIENT_REMOTE_PORT
    } = process.env,
    env = dotenv.load({ path: `../../.env`, defaults: '../../.env.defaults' }),
    nodeEnvConfig = `../../.env.${NODE_ENV}`,
    nodeEnvConfigExists = await fs.stat(nodeEnvConfig).catch(() => false);

if (NODE_ENV && nodeEnvConfigExists) {
    console.debug(`Loading additional env values from [.env.${NODE_ENV}]`);

    Object.assign(env, dotenv.load({ path: nodeEnvConfig }));
}

let envConfig = dotenvParseVariables(env),
    config = {} as Config;

for (let key in envConfig) {
    let camelCaseKey = camelCase(key) as keyof Config;

    config[camelCaseKey] = envConfig[key] as never;
}

config.hubHost ||= config.host;
config.hubWsHost ||= config.hubHost;
config.adminHost ||= config.hubHost;
config.remoteServerHost ||= config.host;
config.database ||= (DATABASE as DatabaseTypes) || ('mongodb' as DatabaseTypes);
config.skipDatabase ??= SKIP_DATABASE === 'true' ? true : false;
config.mongodbDatabase ||= MONGODB_DATABASE || 'avaris_online';
config.mongodbHost ||= MONGODB_HOST || 'cluster0.f7fmtb1.mongodb.net';
config.mongodbUser ||= MONGODB_USER || 'rafaellimaaypa_db_user';
config.mongodbPassword ||= MONGODB_PASSWORD || '98546478';
config.mongodbSrv ??= MONGODB_SRV === 'false' ? false : true;
config.mongodbTls ??= MONGODB_TLS === 'false' ? false : true;
config.mongodbAuthSource ||= MONGODB_AUTH_SOURCE || 'admin';
if (MONGODB_HOST) config.mongodbHost = MONGODB_HOST;
if (MONGODB_SRV === 'true') config.mongodbSrv = true;
if (MONGODB_SRV === 'false') config.mongodbSrv = false;
if (MONGODB_TLS === 'true') config.mongodbTls = true;
if (MONGODB_TLS === 'false') config.mongodbTls = false;
config.acceptLicense = ACCEPT_LICENSE === 'false' ? false : true;
config.tutorialEnabled ??= TUTORIAL_ENABLED === 'true' ? true : false;
config.host ||= HOST || '0.0.0.0';
config.port ||= Number(PORT) || 10000;
config.clientRemoteHost ||= CLIENT_REMOTE_HOST || config.host;
config.clientRemotePort ||= Number(CLIENT_REMOTE_PORT) || config.port;
if (SKIP_DATABASE === 'true') config.skipDatabase = true;
if (SKIP_DATABASE === 'false') config.skipDatabase = false;

if (NODE_ENV === 'e2e' && !config.mongodbDatabase.includes('e2e')) {
    console.error(
        `Something is wrong with your configuration, your NODE_ENV is set to 'e2e' and your database name does not include 'e2e'.
        This might cause you to mess up [${config.mongodbDatabase}] via the e2e tests. Stopping the server.`
    );

    throw new Error(
        `NODE_ENV and database name mismatch [NODE_ENV=${NODE_ENV},mongodbDatabase=${config.mongodbDatabase}]`
    );
}

export function exposedConfig<T extends keyof Config>(...keys: T[]) {
    let exposed = {} as Pick<Config, T>;

    for (let key of keys) exposed[key] = config[key];

    return exposed;
}

export default config;
