'use strict';

/**
 * Unit tests for src/lib/palletEstimator.js
 *
 * Run with:  node src/tests/palletEstimator.test.js
 * (No external test framework required – plain Node.js assertions.)
 */

const assert = require('assert');
const { estimateLine, estimateOrder, DEFAULT_CONFIG, normalizeSublistRow } = require('../lib/palletEstimator');

let passed = 0;
let failed = 0;

function test(name, fn) {
    try {
        fn();
        console.log('  ✓  ' + name);
        passed++;
    } catch (e) {
        console.error('  ✗  ' + name);
        console.error('     ' + e.message);
        failed++;
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// DEFAULT_CONFIG
// ─────────────────────────────────────────────────────────────────────────────
console.log('\nDEFAULT_CONFIG');

test('default pallet length is 48 inches', () => {
    assert.strictEqual(DEFAULT_CONFIG.lengthIn, 48);
});
test('default pallet width is 40 inches', () => {
    assert.strictEqual(DEFAULT_CONFIG.widthIn, 40);
});
test('default max height is 60 inches', () => {
    assert.strictEqual(DEFAULT_CONFIG.maxHeightIn, 60);
});
test('default max weight is 2000 lbs', () => {
    assert.strictEqual(DEFAULT_CONFIG.maxWeightLbs, 2000);
});

// ─────────────────────────────────────────────────────────────────────────────
// estimateLine – zero / invalid quantity
// ─────────────────────────────────────────────────────────────────────────────
console.log('\nestimateLine – zero / invalid quantity');

test('zero quantity returns 0 pallets', () => {
    const r = estimateLine({ quantity: 0, lengthIn: 10, widthIn: 10, heightIn: 10 });
    assert.strictEqual(r.recommended, 0);
});

test('negative quantity returns 0 pallets', () => {
    const r = estimateLine({ quantity: -5, lengthIn: 10, widthIn: 10, heightIn: 10 });
    assert.strictEqual(r.recommended, 0);
});

// ─────────────────────────────────────────────────────────────────────────────
// estimateLine – volume-based (dimensions provided)
// ─────────────────────────────────────────────────────────────────────────────
console.log('\nestimateLine – volume-based');

test('single unit that exactly fills one pallet = 1 pallet', () => {
    // Item: 48 x 40 x 60 = exactly one pallet volume
    const r = estimateLine({ quantity: 1, lengthIn: 48, widthIn: 40, heightIn: 60 });
    assert.strictEqual(r.palletsByVolume, 1);
});

test('two units each half the pallet volume = 1 pallet', () => {
    // Item: 48 x 40 x 30. Two items = 48*40*60 = 1 pallet
    const r = estimateLine({ quantity: 2, lengthIn: 48, widthIn: 40, heightIn: 30 });
    assert.strictEqual(r.palletsByVolume, 1);
});

test('fractional pallet usage is rounded up', () => {
    // Item: 24 x 20 x 30 = 1/8 of pallet volume. 9 units = 9/8 → ceil → 2
    const r = estimateLine({ quantity: 9, lengthIn: 24, widthIn: 20, heightIn: 30 });
    assert.strictEqual(r.palletsByVolume, 2);
});

test('small item with large quantity = many pallets', () => {
    // Item: 1x1x1 inch. Pallet volume = 48*40*60 = 115200.
    // 115200 items = 1 pallet. 115201 = 2 pallets.
    const r = estimateLine({ quantity: 115201, lengthIn: 1, widthIn: 1, heightIn: 1 });
    assert.strictEqual(r.palletsByVolume, 2);
});

// ─────────────────────────────────────────────────────────────────────────────
// estimateLine – fallback: unitsPerPallet
// ─────────────────────────────────────────────────────────────────────────────
console.log('\nestimateLine – unitsPerPallet fallback');

test('10 units at 5 per pallet = 2 pallets', () => {
    const r = estimateLine({ quantity: 10, unitsPerPallet: 5 });
    assert.strictEqual(r.palletsByVolume, 2);
});

test('11 units at 5 per pallet = 3 pallets (rounded up)', () => {
    const r = estimateLine({ quantity: 11, unitsPerPallet: 5 });
    assert.strictEqual(r.palletsByVolume, 3);
});

test('no dimensions and no unitsPerPallet defaults to 1 pallet per line', () => {
    const r = estimateLine({ quantity: 100 });
    assert.strictEqual(r.palletsByVolume, 1);
});

// ─────────────────────────────────────────────────────────────────────────────
// estimateLine – weight-based
// ─────────────────────────────────────────────────────────────────────────────
console.log('\nestimateLine – weight-based');

test('total weight exactly at limit = 1 pallet by weight', () => {
    // 10 units × 200 lbs = 2000 lbs = exactly 1 pallet
    const r = estimateLine({ quantity: 10, weightLbs: 200, unitsPerPallet: 100 });
    assert.strictEqual(r.palletsByWeight, 1);
});

test('total weight over limit rounds up', () => {
    // 10 units × 201 lbs = 2010 lbs → ceil(2010/2000) = 2
    const r = estimateLine({ quantity: 10, weightLbs: 201, unitsPerPallet: 100 });
    assert.strictEqual(r.palletsByWeight, 2);
});

test('no weight provided = 0 weight pallets', () => {
    const r = estimateLine({ quantity: 5, unitsPerPallet: 10 });
    assert.strictEqual(r.palletsByWeight, 0);
});

// ─────────────────────────────────────────────────────────────────────────────
// estimateLine – recommended = max(volume, weight)
// ─────────────────────────────────────────────────────────────────────────────
console.log('\nestimateLine – recommended is max(volume, weight)');

test('weight constraint exceeds volume → recommended = weight', () => {
    // Volume: 1 unit × 1×1×1 = 1/115200 pallet → 1
    // Weight: 1 unit × 2000 lbs → 1 pallet (exactly)
    const r = estimateLine({ quantity: 1, lengthIn: 1, widthIn: 1, heightIn: 1, weightLbs: 2000 });
    assert.strictEqual(r.recommended, Math.max(r.palletsByVolume, r.palletsByWeight));
});

test('volume constraint exceeds weight → recommended = volume', () => {
    // Volume: 2 units × (48×40×60) = 2 pallets
    // Weight: 2 × 10 lbs = 20 lbs → 1 pallet
    const r = estimateLine({ quantity: 2, lengthIn: 48, widthIn: 40, heightIn: 60, weightLbs: 10 });
    assert.strictEqual(r.palletsByVolume, 2);
    assert.strictEqual(r.recommended, 2);
});

// ─────────────────────────────────────────────────────────────────────────────
// estimateLine – custom config
// ─────────────────────────────────────────────────────────────────────────────
console.log('\nestimateLine – custom pallet config');

test('custom max weight of 500 lbs – 10 × 100 lbs = 2 pallets', () => {
    const r = estimateLine(
        { quantity: 10, weightLbs: 100, unitsPerPallet: 100 },
        { maxWeightLbs: 500 }
    );
    assert.strictEqual(r.palletsByWeight, 2);
});

test('custom pallet dimensions change volume result', () => {
    // Custom pallet: 24×20×30 = 14400 in³
    // Item: 24×20×30 = 14400 in³ per unit, qty=2 → 2 pallets
    const r = estimateLine(
        { quantity: 2, lengthIn: 24, widthIn: 20, heightIn: 30 },
        { lengthIn: 24, widthIn: 20, maxHeightIn: 30 }
    );
    assert.strictEqual(r.palletsByVolume, 2);
});

// ─────────────────────────────────────────────────────────────────────────────
// estimateOrder – multiple lines
// ─────────────────────────────────────────────────────────────────────────────
console.log('\nestimateOrder – multiple lines');

test('empty lines array returns 0 pallets', () => {
    const r = estimateOrder([]);
    assert.strictEqual(r.recommendedPallets, 0);
    assert.deepStrictEqual(r.lineEstimates, []);
});

test('single line total matches estimateLine', () => {
    const line = { quantity: 10, unitsPerPallet: 5 };
    const r = estimateOrder([line]);
    assert.strictEqual(r.totalPallets, 2);
    assert.strictEqual(r.recommendedPallets, 2);
});

test('multiple lines – totals are summed', () => {
    const lines = [
        { quantity: 10, unitsPerPallet: 5 },  // 2 pallets by volume
        { quantity: 6,  unitsPerPallet: 3 }   // 2 pallets by volume
    ];
    const r = estimateOrder(lines);
    assert.strictEqual(r.totalPallets, 4);
});

test('line estimates array has correct length', () => {
    const lines = [
        { quantity: 1, unitsPerPallet: 1 },
        { quantity: 2, unitsPerPallet: 1 },
        { quantity: 3, unitsPerPallet: 1 }
    ];
    const r = estimateOrder(lines);
    assert.strictEqual(r.lineEstimates.length, 3);
});

test('line estimates have correct lineIndex', () => {
    const lines = [
        { quantity: 1, unitsPerPallet: 1 },
        { quantity: 2, unitsPerPallet: 1 }
    ];
    const r = estimateOrder(lines);
    assert.strictEqual(r.lineEstimates[0].lineIndex, 0);
    assert.strictEqual(r.lineEstimates[1].lineIndex, 1);
});

test('recommendedPallets = max(totalByVolume, totalByWeight) when weight is known', () => {
    const lines = [
        { quantity: 1, unitsPerPallet: 100, weightLbs: 2001 }  // weight forces 2 pallets
    ];
    const r = estimateOrder(lines);
    assert.strictEqual(r.recommendedPallets, 2);
});

test('when weight is unknown (0) recommendedPallets = totalByVolume', () => {
    const lines = [
        { quantity: 10, unitsPerPallet: 10 }  // no weight → 1 pallet by volume
    ];
    const r = estimateOrder(lines);
    assert.strictEqual(r.recommendedPallets, r.totalPallets);
});

test('mixed lines – one with weight, one without – uses volume total only', () => {
    // Line 0: 10 units, 5/pallet → 2 pallets by volume, weight unknown
    // Line 1: 10 units, 200 lbs each → 1 pallet by weight, unitsPerPallet=100 → 1 pallet by volume
    // Because not ALL lines have weight, weight constraint is skipped at order level.
    const lines = [
        { quantity: 10, unitsPerPallet: 5 },
        { quantity: 10, unitsPerPallet: 100, weightLbs: 200 }
    ];
    const r = estimateOrder(lines);
    // Volume total: 2 + 1 = 3. Weight comparison should be skipped.
    assert.strictEqual(r.recommendedPallets, r.totalPallets);
    assert.strictEqual(r.recommendedPallets, 3);
});

// ─────────────────────────────────────────────────────────────────────────────
// normalizeSublistRow
// ─────────────────────────────────────────────────────────────────────────────
console.log('\nnormalizeSublistRow');

test('converts string values to numbers', () => {
    const row = normalizeSublistRow({ quantity: '5', lengthIn: '12', widthIn: '10', heightIn: '8', weightLbs: '3', unitsPerPallet: '20' });
    assert.strictEqual(row.quantity, 5);
    assert.strictEqual(row.lengthIn, 12);
    assert.strictEqual(row.widthIn, 10);
    assert.strictEqual(row.heightIn, 8);
    assert.strictEqual(row.weightLbs, 3);
    assert.strictEqual(row.unitsPerPallet, 20);
});

test('null / undefined values default to 0', () => {
    const row = normalizeSublistRow({ quantity: null });
    assert.strictEqual(row.quantity, 0);
    assert.strictEqual(row.lengthIn, 0);
    assert.strictEqual(row.weightLbs, 0);
    assert.strictEqual(row.unitsPerPallet, 0);
});

test('empty string values default to 0', () => {
    const row = normalizeSublistRow({ quantity: '', lengthIn: '' });
    assert.strictEqual(row.quantity, 0);
    assert.strictEqual(row.lengthIn, 0);
});

// ─────────────────────────────────────────────────────────────────────────────
// Summary
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n──────────────────────────────────────────');
console.log('Results: ' + passed + ' passed, ' + failed + ' failed.');
if (failed > 0) {
    process.exit(1);
}
