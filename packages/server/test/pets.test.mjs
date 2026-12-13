import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const mobs = JSON.parse(
    fs.readFileSync(new URL('../data/mobs.json', import.meta.url), 'utf8')
);
const items = JSON.parse(
    fs.readFileSync(new URL('../data/items.json', import.meta.url), 'utf8')
);

test('creates one inventory pet item for every mob', () => {
    for (let [key, mob] of Object.entries(mobs)) {
        let item = key === 'rat' ? items.ratpet : items[`${key}pet`];

        assert.ok(item, `Missing pet item for mob ${key}`);
        assert.equal(item.type, 'pet');
        assert.equal(item.pet, key);
        assert.equal(item.name, `${mob.name || key} Pet`);
    }
});

test('keeps existing rat pet keys and mob sprite metadata', () => {
    assert.equal(items.ratpet.pet, 'rat');
    assert.ok(items.rathatpet.pet);
    assert.ok(items.ratballoonpet.pet);

    let sprites = JSON.parse(
        fs.readFileSync(
            new URL('../../client/data/sprites.json', import.meta.url),
            'utf8'
        )
    );
    assert.ok(sprites.some((sprite) => sprite.id === 'mobs/rat'));
    assert.ok(sprites.some((sprite) => sprite.id === 'pets/rat'));
});

test('uses every mob pet avatar as a 32-pixel single-frame PNG', async () => {
    const sharp = (await import('sharp')).default;

    for (let key of Object.keys(mobs)) {
        const itemKey = `${key}pet`;
        const metadata = await sharp(
            fileURLToPath(
                new URL(`../../client/public/img/sprites/items/${itemKey}.png`, import.meta.url)
            )
        ).metadata();

        assert.equal(metadata.width, 32, `Avatar width for ${itemKey}`);
        assert.equal(metadata.height, 32, `Avatar height for ${itemKey}`);
    }

    for (let itemKey of ['ratpet', 'rathatpet', 'ratballoonpet']) {
        const metadata = await sharp(
            fileURLToPath(
                new URL(`../../client/public/img/sprites/items/${itemKey}.png`, import.meta.url)
            )
        ).metadata();

        assert.equal(metadata.width, 32, `Rat avatar width for ${itemKey}`);
        assert.equal(metadata.height, 32, `Rat avatar height for ${itemKey}`);
    }
});

test('includes spectre and every mob sprite alias as a usable pet', () => {
    for (let [key, itemKey] of [
        ['spectre', 'spectrepet'],
        ['curseddjangseung', 'curseddjangseungpet'],
        ['flaredanceknight', 'flaredanceknightpet'],
        ['ghostrider', 'ghostriderpet'],
        ['scorpion', 'scorpionpet']
    ]) {
        assert.ok(mobs[key], `Mob ${key}`);
        assert.equal(items[itemKey]?.pet, key);
        assert.ok(
            fs.existsSync(
                fileURLToPath(
                    new URL(`../../client/public/img/sprites/items/${itemKey}.png`, import.meta.url)
                )
            ),
            `Pet icon ${itemKey}`
        );
    }
});
