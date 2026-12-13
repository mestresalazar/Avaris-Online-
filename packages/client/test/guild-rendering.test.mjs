import assert from 'node:assert/strict';
import test from 'node:test';

import { Modules } from '@kaetram/common/network';

globalThis.navigator = { userAgent: 'test' };
globalThis.document = { createElement: () => ({ getContext: () => ({}) }) };

const { default: Renderer } = await import('../src/renderer/renderer.ts');

function render(guildId, guildName, viewerGuildId) {
    let text = [],
        renderer = {
            drawNames: true,
            drawLevels: true,
            game: { player: { instance: 'viewer', guildId: viewerGuildId } },
            drawText(...args) {
                text.push(args);
            }
        },
        player = {
            x: 100,
            y: 100,
            instance: 'other',
            name: 'Other',
            level: 10,
            rank: Modules.Ranks.None,
            nameColour: '',
            guildId,
            guildName,
            sprite: { offsetY: 0, height: 32 },
            offsetY: 0,
            hasCounter: () => false,
            isItem: () => false,
            isNPC: () => false,
            isPlayer: () => true,
            hasRank: () => false,
            hasCrown: () => false,
            drawNames: () => true
        };
    Renderer.prototype.drawName.call(renderer, player);
    return text;
}

test('draws the guild tag below unchanged name and level positions', () => {
    let withGuild = render('guild', 'Guild Name', 'guild'),
        withoutGuild = render('', '', 'guild');

    assert.deepEqual(withGuild[0].slice(0, 3), withoutGuild[0].slice(0, 3));
    assert.deepEqual(withGuild[1].slice(0, 3), withoutGuild[1].slice(0, 3));
    assert.equal(withGuild[2][0], '[Guild Name]');
    assert.ok(withGuild[2][2] > withGuild[1][2]);
    assert.equal(withoutGuild.length, 2);
});

test('keeps player names neutral and colors only guild names green or red', () => {
    let ally = render('guild', 'Guild Name', 'guild'),
        enemy = render('other', 'Other Guild', 'guild'),
        unguilded = render('', '', '');

    assert.equal(ally[0][5], 'white');
    assert.equal(ally[1][5], 'white');
    assert.equal(ally[2][5], '#00ff00');
    assert.equal(enemy[0][5], 'white');
    assert.equal(enemy[2][5], '#ff0000');
    assert.equal(unguilded[0][5], 'white');
});
