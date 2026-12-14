import assert from 'node:assert/strict';
import test from 'node:test';

import { Modules } from '@kaetram/common/network';

await import('../src/game/entity/character/character.ts');
const { default: Item } = await import('../src/game/entity/objects/item.ts');
const { default: Inventory } =
    await import('../src/game/entity/character/player/containers/impl/inventory.ts');

test('moves an inventory item from page 1 to page 2 without duplicating it', () => {
    let inventory = new Inventory(Modules.Constants.INVENTORY_SIZE);

    inventory.unlockSecondPage();
    inventory.add(new Item('wings', -1, -1, true, 1));

    assert.equal(inventory.get(0).key, 'wings');
    inventory.swap(0, inventory, Modules.Constants.INVENTORY_PAGE_SIZE);

    assert.equal(inventory.get(0).isEmpty(), true);
    assert.equal(inventory.get(Modules.Constants.INVENTORY_PAGE_SIZE).key, 'wings');
    assert.equal(
        inventory
            .serialize(true)
            .slots.filter((slot) => slot.key === 'wings').length,
        1
    );
});

test('moves an inventory item from page 2 back to page 1 without duplicating it', () => {
    let inventory = new Inventory(Modules.Constants.INVENTORY_SIZE);

    inventory.unlockSecondPage();
    inventory.add(new Item('ratpet', -1, -1, true, 1));

    let source = inventory.getIndex('ratpet', 1);
    inventory.swap(source, inventory, Modules.Constants.INVENTORY_PAGE_SIZE);

    assert.equal(inventory.get(Modules.Constants.INVENTORY_PAGE_SIZE).isEmpty(), false);
    inventory.swap(Modules.Constants.INVENTORY_PAGE_SIZE, inventory, 0);

    assert.equal(inventory.get(0).key, 'ratpet');
    assert.equal(inventory.get(Modules.Constants.INVENTORY_PAGE_SIZE).isEmpty(), true);
    assert.equal(
        inventory
            .serialize(true)
            .slots.filter((slot) => slot.key === 'ratpet').length,
        1
    );
});
