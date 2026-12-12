import assert from 'node:assert/strict';
import test from 'node:test';

import Parties from '../src/controllers/parties.ts';
import Formulas from '../src/info/formulas.ts';
import { Modules } from '@kaetram/common/network';

// Initialize the character hierarchy before loading skills to avoid its circular import.
await import('../src/game/entity/character/character.ts');
const { default: Skills } = await import('../src/game/entity/character/player/skills.ts');

function setup() {
    let players = [],
        world = { entities: { getPlayer: (name) => players.find((p) => p.username === name) } };
    world.parties = new Parties(world);
    Formulas.LevelExp = [0, 1660, 4000, 10000];

    function create(name) {
        let player = {
            username: name,
            instance: name,
            ready: true,
            connection: { closed: false },
            x: 0,
            y: 0,
            minigame: undefined,
            packets: [],
            world,
            hitPoints: { setMaxHitPoints() {}, getHitPoints: () => 1, getMaxHitPoints: () => 1 },
            mana: { setMaxMana() {}, getMana: () => 1, getMaxMana: () => 1 },
            send(packet) {
                this.packets.push(packet);
            },
            getDistance(other) {
                return Math.abs(this.x - other.x) + Math.abs(this.y - other.y);
            },
            popup() {}
        };
        player.skills = new Skills(player);
        player.skills.load([]);
        players.push(player);
        return player;
    }

    function join(leader, member) {
        world.parties.handle(leader, { action: 'invite', username: member.username });
        world.parties.handle(member, { action: 'accept' });
    }

    return { world, create, join };
}

test('shares scaled experience with only nearby party members', () => {
    let { world, create, join } = setup(),
        members = [create('a'), create('b'), create('c'), create('d')],
        skill = (player) => player.skills.get(Modules.Skills.Accuracy);

    skill(members[0]).addExperience(400);
    assert.equal(skill(members[0]).experience, 20);
    world.parties.handle(members[0], { action: 'create' });

    for (let count = 2; count <= 4; count++) {
        join(members[0], members[count - 1]);
        let before = members.map((member) => skill(member).experience);
        skill(members[0]).addExperience(400);
        let expected = (20 * (1 + (count - 1) * 0.25)) / count;
        for (let i = 0; i < count; i++)
            assert.equal(skill(members[i]).experience - before[i], expected);
    }

    members[1].x = 16;
    members[2].minigame = 1;
    members[3].x = 15;
    let before = members.map((member) => skill(member).experience);
    skill(members[0]).addExperience(400);
    assert.equal(skill(members[0]).experience - before[0], 12.5);
    assert.equal(skill(members[1]).experience - before[1], 0);
    assert.equal(skill(members[2]).experience - before[2], 0);
    assert.equal(skill(members[3]).experience - before[3], 12.5);

    before = members.map((member) => skill(member).experience);
    skill(members[0]).setLevel(2);
    assert.equal(skill(members[0]).experience, 4000);
    assert.deepEqual(
        members.slice(1).map((member) => skill(member).experience),
        before.slice(1)
    );
});

test('limits membership, transfers leadership and rejects stale invitations', () => {
    let { world, create, join } = setup(),
        [leader, a, b, c, fifth] = ['leader', 'a', 'b', 'c', 'fifth'].map(create);

    world.parties.handle(leader, { action: 'create' });
    join(leader, a);
    join(leader, b);
    world.parties.handle(leader, { action: 'invite', username: fifth.username });
    join(leader, c);
    world.parties.handle(fifth, { action: 'accept' });
    assert.equal(leader.packets.at(-1).data.members.length, 4);
    assert.match(fifth.packets.at(-1).data.message, /cheia/);
    world.parties.disconnect(leader);
    assert.equal(a.packets.at(-1).data.isLeader, true);
    assert.deepEqual(a.packets.at(-1).data.members, ['a', 'b', 'c']);
    world.parties.handle(a, { action: 'kick', username: 'b' });
    assert.deepEqual(a.packets.at(-1).data.members, ['a', 'c']);
});
