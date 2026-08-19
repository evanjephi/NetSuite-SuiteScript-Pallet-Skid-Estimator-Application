/**
 * @NApiVersion 2.1
 * @NScriptType ClientScript
 * @NModuleScope SameAccount
 *
 * Pallet/Skid Estimator – Client Script
 * ======================================
 * Provides real-time pallet estimation on the Sales Order and Estimate (Quote)
 * forms as the user modifies line items.
 *
 * Triggers: fieldChanged, sublistChanged, saveRecord (recalculates before save).
 *
 * Relies on the same core estimator library: src/lib/palletEstimator.js
 */

define([
    'N/currentRecord',
    'N/ui/message',
    '../lib/palletEstimator'
], function (currentRecord, message, palletEstimator) {

    // Defined once at module scope to avoid repeated allocations on every fieldChanged call.
    var WATCH_FIELDS = {
        quantity: true,
        custcol_length_in: true,
        custcol_width_in: true,
        custcol_height_in: true,
        custcol_weight_lbs: true,
        custcol_units_per_pallet: true
    };

    /**
     * Page init – run initial estimation when the form first loads.
     * @param {Object} context
     */
    function pageInit(context) {
        recalculate(context.currentRecord);
    }

    /**
     * Recalculate whenever a relevant field changes.
     * @param {Object} context
     */
    function fieldChanged(context) {
        if (WATCH_FIELDS[context.fieldId]) {
            recalculate(context.currentRecord);
        }
    }

    /**
     * Recalculate whenever a line is added, removed, or reordered.
     * @param {Object} context
     */
    function sublistChanged(context) {
        if (context.sublistId === 'item') {
            recalculate(context.currentRecord);
        }
    }

    /**
     * Final recalculation before the record is saved from the client side.
     * @param {Object} context
     * @returns {boolean} Always true (allow save to proceed).
     */
    function saveRecord(context) {
        recalculate(context.currentRecord);
        return true;
    }

    // -------------------------------------------------------------------------
    // Helpers
    // -------------------------------------------------------------------------

    /**
     * Read all item lines from the current record, run the estimator, and
     * update the body-level pallet count field.
     * @param {currentRecord.CurrentRecord} rec
     */
    function recalculate(rec) {
        try {
            var lines = buildLineItems(rec);
            var result = palletEstimator.estimateOrder(lines);

            rec.setValue({
                fieldId: 'custbody_estimated_pallets',
                value: result.recommendedPallets,
                ignoreFieldChange: true
            });

            rec.setValue({
                fieldId: 'custbody_pallet_estimate_details',
                value: JSON.stringify({
                    totalPallets: result.totalPallets,
                    totalPalletsByWeight: result.totalPalletsByWeight,
                    recommendedPallets: result.recommendedPallets,
                    lines: result.lineEstimates
                }),
                ignoreFieldChange: true
            });
        } catch (e) {
            console.error('Pallet Estimator Client Script error: ' + (e.message || e));
        }
    }

    /**
     * Build LineItem array from the current record's item sublist.
     * Uses the shared normalizeSublistRow helper from palletEstimator.js.
     * @param {currentRecord.CurrentRecord} rec
     * @returns {import('../lib/palletEstimator').LineItem[]}
     */
    function buildLineItems(rec) {
        var lineCount = rec.getLineCount({ sublistId: 'item' });
        var lines = [];

        for (var i = 0; i < lineCount; i++) {
            lines.push(palletEstimator.normalizeSublistRow({
                quantity:       rec.getSublistValue({ sublistId: 'item', fieldId: 'quantity',                 line: i }),
                lengthIn:       rec.getSublistValue({ sublistId: 'item', fieldId: 'custcol_length_in',        line: i }),
                widthIn:        rec.getSublistValue({ sublistId: 'item', fieldId: 'custcol_width_in',         line: i }),
                heightIn:       rec.getSublistValue({ sublistId: 'item', fieldId: 'custcol_height_in',        line: i }),
                weightLbs:      rec.getSublistValue({ sublistId: 'item', fieldId: 'custcol_weight_lbs',       line: i }),
                unitsPerPallet: rec.getSublistValue({ sublistId: 'item', fieldId: 'custcol_units_per_pallet', line: i })
            }));
        }

        return lines;
    }

    return {
        pageInit: pageInit,
        fieldChanged: fieldChanged,
        sublistChanged: sublistChanged,
        saveRecord: saveRecord
    };
});
