/**
 * @file palletEstimator.js
 * @description Core pallet/skid estimation logic shared across all script types.
 *
 * Estimation approach:
 *  - Each item line has a quantity and optional dimensions (length, width, height in inches)
 *    and weight (lbs).
 *  - A standard pallet footprint is 48" x 40" (GMA standard).
 *  - Maximum stack height per pallet is configurable (default 60 inches).
 *  - Maximum weight per pallet is configurable (default 2,000 lbs).
 *  - When item dimensions are not provided the estimator falls back to a
 *    "units-per-pallet" figure stored on the item record (field: custitem_units_per_pallet).
 *  - The result is always rounded up (Math.ceil).
 */

'use strict';

/**
 * Default pallet configuration (GMA standard).
 * @typedef {Object} PalletConfig
 * @property {number} lengthIn  - Pallet length in inches (default 48).
 * @property {number} widthIn   - Pallet width in inches (default 40).
 * @property {number} maxHeightIn - Max stack height in inches (default 60).
 * @property {number} maxWeightLbs - Max weight per pallet in lbs (default 2000).
 */
var DEFAULT_CONFIG = {
    lengthIn: 48,
    widthIn: 40,
    maxHeightIn: 60,
    maxWeightLbs: 2000
};

/**
 * @typedef {Object} LineItem
 * @property {number}  quantity         - Number of units on the line.
 * @property {number}  [lengthIn]       - Item length in inches.
 * @property {number}  [widthIn]        - Item width in inches.
 * @property {number}  [heightIn]       - Item height in inches (per unit).
 * @property {number}  [weightLbs]      - Item weight in lbs (per unit).
 * @property {number}  [unitsPerPallet] - Fallback: how many units fit on one pallet.
 */

/**
 * @typedef {Object} EstimationResult
 * @property {number} totalPallets    - Total pallets required (by volume).
 * @property {number} totalPalletsByWeight - Total pallets required (by weight).
 * @property {number} recommendedPallets  - The greater of volume-based and weight-based.
 * @property {Array<LineEstimate>} lineEstimates - Per-line breakdown.
 */

/**
 * @typedef {Object} LineEstimate
 * @property {number} lineIndex
 * @property {number} quantity
 * @property {number} palletsByVolume
 * @property {number} palletsByWeight
 * @property {number} recommended
 */

/**
 * Calculate the number of pallets/skids required for a single line item.
 *
 * @param {LineItem}     item   - Line item data.
 * @param {PalletConfig} [cfg]  - Optional pallet configuration overrides.
 * @returns {{ palletsByVolume: number, palletsByWeight: number, recommended: number }}
 */
function estimateLine(item, cfg) {
    var config = Object.assign({}, DEFAULT_CONFIG, cfg || {});
    var qty = Number(item.quantity) || 0;

    if (qty <= 0) {
        return { palletsByVolume: 0, palletsByWeight: 0, recommended: 0 };
    }

    // --- Volume-based estimation ---
    var palletsByVolume;
    var hasDimensions = item.lengthIn > 0 && item.widthIn > 0 && item.heightIn > 0;

    if (hasDimensions) {
        var itemVolume = Number(item.lengthIn) * Number(item.widthIn) * Number(item.heightIn);
        var palletVolume = config.lengthIn * config.widthIn * config.maxHeightIn;
        palletsByVolume = Math.ceil((qty * itemVolume) / palletVolume);
    } else if (item.unitsPerPallet > 0) {
        palletsByVolume = Math.ceil(qty / Number(item.unitsPerPallet));
    } else {
        // Cannot estimate by volume; assume 1 pallet per line as a safe default.
        palletsByVolume = 1;
    }

    // --- Weight-based estimation ---
    var palletsByWeight;
    if (item.weightLbs > 0) {
        var totalWeight = qty * Number(item.weightLbs);
        palletsByWeight = Math.ceil(totalWeight / config.maxWeightLbs);
    } else {
        palletsByWeight = 0; // Unknown – do not use weight constraint.
    }

    var recommended = Math.max(palletsByVolume, palletsByWeight);

    return {
        palletsByVolume: palletsByVolume,
        palletsByWeight: palletsByWeight,
        recommended: recommended
    };
}

/**
 * Calculate the total pallets/skids required for an array of line items.
 *
 * @param {LineItem[]}   lines  - Array of line items.
 * @param {PalletConfig} [cfg]  - Optional pallet configuration overrides.
 * @returns {EstimationResult}
 */
function estimateOrder(lines, cfg) {
    var lineEstimates = [];
    var totalByVolume = 0;
    var totalByWeight = 0;

    var allLinesHaveWeight = true;

    (lines || []).forEach(function (item, idx) {
        var est = estimateLine(item, cfg);
        lineEstimates.push({
            lineIndex: idx,
            quantity: Number(item.quantity) || 0,
            palletsByVolume: est.palletsByVolume,
            palletsByWeight: est.palletsByWeight,
            recommended: est.recommended
        });
        totalByVolume += est.palletsByVolume;
        totalByWeight += est.palletsByWeight;

        // Track whether every active line provided weight data.
        if ((Number(item.quantity) || 0) > 0 && !(Number(item.weightLbs) > 0)) {
            allLinesHaveWeight = false;
        }
    });

    // Only use weight-based total when every line has weight data; a partial
    // weight sum (some lines missing weight) cannot be fairly compared against
    // the full volume-based total.
    var recommendedPallets = (allLinesHaveWeight && totalByWeight > 0)
        ? Math.max(totalByVolume, totalByWeight)
        : totalByVolume;

    return {
        totalPallets: totalByVolume,
        totalPalletsByWeight: totalByWeight,
        recommendedPallets: recommendedPallets,
        lineEstimates: lineEstimates
    };
}

// CommonJS export for Node-based unit tests and SuiteScript require().
if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        estimateLine: estimateLine,
        estimateOrder: estimateOrder,
        DEFAULT_CONFIG: DEFAULT_CONFIG,
        normalizeSublistRow: normalizeSublistRow
    };
}

/**
 * Normalise raw sublist field values into a LineItem object.
 * This helper is shared by both the User Event Script and the Client Script
 * so that line-reading logic lives in one place.
 *
 * @param {{
 *   quantity:       string|number,
 *   lengthIn?:      string|number,
 *   widthIn?:       string|number,
 *   heightIn?:      string|number,
 *   weightLbs?:     string|number,
 *   unitsPerPallet?:string|number
 * }} raw - Raw values retrieved from the sublist.
 * @returns {import('./palletEstimator').LineItem}
 */
function normalizeSublistRow(raw) {
    return {
        quantity:       Number(raw.quantity)       || 0,
        lengthIn:       Number(raw.lengthIn)       || 0,
        widthIn:        Number(raw.widthIn)        || 0,
        heightIn:       Number(raw.heightIn)       || 0,
        weightLbs:      Number(raw.weightLbs)      || 0,
        unitsPerPallet: Number(raw.unitsPerPallet) || 0
    };
}
