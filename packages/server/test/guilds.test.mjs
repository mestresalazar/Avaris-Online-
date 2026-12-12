import assert from 'node:assert/strict';
import test from 'node:test';

import Guilds from '../src/controllers/guilds.ts';
import { Modules, Opcodes } from '@kaetram/common/network';

await import('../src/game/entity/character/character.ts');
const { default: Character } = await import('../src/game/entity/character/character.ts');

function setup() {
    let records = new Map(),
        players = new Map(),
        database = {
            loader: {
                async loadGuild(identifier) {
                    let guild = records.get(identifier);
                    return guild && structuredClone(guild);
                }
            },
            creator: {
                async saveGuild(guild) {
                    records.set(guild.identifier, structuredClone(guild));
                },
                async addGuildMember(identifier, owner, member, maximum) {
                    let guild = records.get(identifier);
                    if (
                        !guild ||
                        guild.owner !== owner ||
                        guild.members.length >= maximum ||
                        guild.members.some((entry) => entry.username === member.username)
                    )
                        return null;
                    guild.members.push(structuredClone(member));
                    return structuredClone(guild);
                },
                async removeGuildMember(identifier, username, owner) {
                    let guild = records.get(identifier);
                    if (
                        !guild ||
                        guild.owner !== owner ||
                        !guild.members.some((entry) => entry.username === username)
                    )
                        return null;
                    guild.members = guild.members.filter((entry) => entry.username !== username);
                    return structuredClone(guild);
                },
                async updateGuildRank(identifier, actor, member, rank) {
                    let guild = records.get(identifier),
                        actualActor = guild?.members.find(
                            (entry) => entry.username === actor.username
                        ),
                        actualMember = guild?.members.find(
                            (entry) => entry.username === member.username
                        );
                    if (
                        !actualActor ||
                        !actualMember ||
                        actualActor.rank !== actor.rank ||
                        actualMember.rank !== member.rank
                    )
                        return null;
                    actualMember.rank = rank;
                    return structuredClone(guild);
                },
                async incrementGuildExperience(identifier, experience) {
                    let guild = records.get(identifier);
                    if (!guild) return null;
                    guild.experience += experience;
                    return structuredClone(guild);
                }
            },
            async deleteGuild(identifier, owner) {
                let guild = records.get(identifier);
                if (!guild || guild.owner !== owner) return null;
                records.delete(identifier);
                return structuredClone(guild);
            }
        },
        world = {
            database,
            client: { relay() {}, send() {} },
            getPlayerByName: (name) => players.get(name),
            isOnline: (name) => players.has(name)
        },
        guilds = new Guilds(world);

    function createPlayer(username) {
        let player = {
            username,
            guild: '',
            guildName: '',
            ready: true,
            isGuest: false,
            connection: { closed: false },
            quests: { isTutorialFinished: () => true },
            inventory: { hasItem: () => true, removeItem() {} },
            packets: [],
            notices: [],
            send(packet) {
                this.packets.push(packet);
            },
            notify(message) {
                this.notices.push(message);
            },
            guildNotify(message) {
                this.notices.push(message);
            },
            save() {},
            sendToRegions() {},
            serialize: () => ({})
        };
        players.set(username, player);
        return player;
    }

    return { guilds, createPlayer, records, database, world };
}

function hasChat(player, text) {
    return player.packets.some(
        (packet) => packet.opcode === Opcodes.Guild.Chat && packet.data?.message?.includes(text)
    );
}

test('requires invitations, creates a leader and announces membership and rank changes', async () => {
    let { guilds, createPlayer, records } = setup(),
        leader = createPlayer('leader'),
        member = createPlayer('member'),
        stranger = createPlayer('stranger');

    await guilds.create(
        leader,
        'Test Guild',
        Modules.BannerColour.Grey,
        Modules.BannerOutline.StyleOne,
        Modules.BannerColour.Grey,
        Modules.BannerCrests.None
    );
    assert.equal(records.get('test guild').owner, 'leader');
    assert.equal(records.get('test guild').members[0].rank, Modules.GuildRank.Landlord);
    assert.equal(leader.guildName, 'Test Guild');
    assert.ok(hasChat(leader, 'criou'));

    await guilds.join(member, 'test guild');
    assert.equal(member.guild, '');
    assert.equal(records.get('test guild').members.length, 1);

    await guilds.invite(leader, 'member');
    await guilds.accept(member);
    assert.equal(member.guild, 'test guild');
    assert.equal(member.guildName, 'Test Guild');
    assert.ok(hasChat(leader, 'convidou'));
    assert.ok(hasChat(member, 'entrou'));

    await guilds.promote(leader, 'member');
    assert.equal(records.get('test guild').members[1].rank, Modules.GuildRank.Emergent);
    assert.ok(hasChat(member, 'promoveu'));

    await guilds.demote(leader, 'member');
    assert.equal(records.get('test guild').members[1].rank, Modules.GuildRank.Fledgling);
    assert.ok(hasChat(member, 'rebaixou'));

    stranger.guild = 'another';
    await guilds.kick(leader, 'stranger');
    assert.equal(stranger.guild, 'another');
    await guilds.kick(leader, 'member');
    assert.equal(member.guild, '');
    assert.ok(hasChat(leader, 'expulsou'));
    assert.equal(records.get('test guild').members.length, 1);
});

test('announces leaving and dissolves a guild when its leader leaves', async () => {
    let { guilds, createPlayer, records } = setup(),
        leader = createPlayer('leader'),
        member = createPlayer('member');
    await guilds.create(
        leader,
        'Test Guild',
        Modules.BannerColour.Grey,
        Modules.BannerOutline.StyleOne,
        Modules.BannerColour.Grey,
        Modules.BannerCrests.None
    );
    await guilds.invite(leader, 'member');
    await guilds.accept(member);
    await guilds.leave(member);
    assert.equal(member.guild, '');
    assert.ok(hasChat(leader, 'saiu'));
    await guilds.invite(leader, 'member');
    await guilds.accept(member);
    await guilds.leave(leader);
    assert.equal(leader.guild, '');
    assert.equal(member.guild, '');
    assert.equal(records.has('test guild'), false);
    assert.ok(hasChat(member, 'dissolveu'));
});

test('preserves both members when invitations are accepted concurrently', async () => {
    let { guilds, createPlayer, records } = setup(),
        leader = createPlayer('leader'),
        first = createPlayer('first'),
        second = createPlayer('second');
    await guilds.create(
        leader,
        'Test Guild',
        Modules.BannerColour.Grey,
        Modules.BannerOutline.StyleOne,
        Modules.BannerColour.Grey,
        Modules.BannerCrests.None
    );
    await guilds.invite(leader, 'first');
    await guilds.invite(leader, 'second');
    await Promise.all([guilds.accept(first), guilds.accept(second)]);
    assert.deepEqual(
        records
            .get('test guild')
            .members.map((member) => member.username)
            .sort(),
        ['first', 'leader', 'second']
    );
});

test('accepts a relayed invitation without a local inviter', async () => {
    let { guilds, createPlayer, records, world } = setup(),
        leader = createPlayer('leader'),
        member = createPlayer('member');
    await guilds.create(
        leader,
        'Test Guild',
        Modules.BannerColour.Grey,
        Modules.BannerOutline.StyleOne,
        Modules.BannerColour.Grey,
        Modules.BannerCrests.None
    );
    let remote = new Guilds({
        ...world,
        getPlayerByName: (name) => (name === member.username ? member : undefined),
        isOnline: (name) => name === member.username
    });
    await remote.receiveInvite(member, 'test guild', 'leader');
    await remote.accept(member);
    assert.equal(member.guild, 'test guild');
    assert.equal(records.get('test guild').members.length, 2);
});

test('does not charge or assign a guild when creation cannot be saved', async () => {
    let { guilds, createPlayer, database } = setup(),
        leader = createPlayer('leader'),
        charged = false;
    leader.inventory.removeItem = () => {
        charged = true;
    };
    database.creator.saveGuild = async () => {
        throw new Error('database unavailable');
    };
    await assert.rejects(
        guilds.create(
            leader,
            'Test Guild',
            Modules.BannerColour.Grey,
            Modules.BannerOutline.StyleOne,
            Modules.BannerColour.Grey,
            Modules.BannerCrests.None
        ),
        /database unavailable/
    );
    assert.equal(charged, false);
    assert.equal(leader.guild, '');
});

test('blocks same-guild direct and area damage without blocking other players', () => {
    function player(guild) {
        let character = Object.create(Character.prototype);
        character.guild = guild;
        character.isPlayer = () => true;
        character.isDead = () => false;
        character.status = { has: () => false };
        character.hitPoints = {
            damage: 0,
            decrement(value) {
                this.damage += value;
            }
        };
        character.addToDamageTable = () => {};
        character.hasBloodsucking = () => false;
        character.isPoisonous = () => false;
        character.getDistance = () => 1;
        character.sendToRegions = () => {};
        return character;
    }

    let attacker = player('guild'),
        ally = player('guild'),
        enemy = player('other'),
        noGuild = player('');

    ally.hit(10, attacker);
    enemy.hit(10, attacker);
    noGuild.hit(10, attacker);
    assert.equal(ally.hitPoints.damage, 0);
    assert.equal(enemy.hitPoints.damage, 10);
    assert.equal(noGuild.hitPoints.damage, 10);

    let source = player('other');
    source.forEachNearbyCharacter = (callback) => {
        callback(ally);
        callback(enemy);
    };
    source.handleAoE(10, attacker, 1);
    assert.equal(ally.hitPoints.damage, 0);
    assert.equal(enemy.hitPoints.damage, 15);
});
