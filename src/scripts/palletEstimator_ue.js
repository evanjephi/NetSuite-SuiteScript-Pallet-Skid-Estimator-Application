/**
 * @NApiVersion 2.1
 * @NScriptType UserEventScript
 * @NModuleScope SameAccount
 *
 * Pallet/Skid Estimator – User Event Script
 * ==========================================
 * Fires on beforeSubmit for Sales Orders (SO) and Estimates (Quotes).
 * Reads each item line, calculates the required number of pallets/skids,
 * and writes the result to:
 *   - A body-level custom field: custbody_estimated_pallets
 *   - A body-level custom field: custbody_pallet_estimate_details (JSON memo)
 *
 * Custom fields required on the transaction record:
 *   custbody_estimated_pallets        (Integer Number)
 *   custbody_pallet_estimate_details  (Long Text / Free-Form Text)
 *
 * Custom fields required on the item record (optional – used as fallback):
 *   custitem_units_per_pallet  (Integer Number)
 *   custitem_length_in         (Decimal Number – item length in inches)
 *   custitem_width_in          (Decimal Number – item width in inches)
 *   custitem_height_in         (Decimal Number – item height in inches)
 *   custitem_weight_lbs        (Decimal Number – weight per unit in lbs)
 */

define([
    'N/record',
    'N/log',
    '../lib/palletEstimator'
], function (record, log, palletEstimator) {

    /**
     * Runs before a Sales Order or Estimate is saved.
     * @param {Object} context
     * @param {record.Record} context.newRecord
     * @param {string}        context.type  (create | edit | copy | …)
     */
    function beforeSubmit(context) {
        var rec = context.newRecord;
        var recType = rec.type;

        // Only process Sales Orders and Estimates (Quotes).
        if (recType !== record.Type.SALES_ORDER && recType !== record.Type.ESTIMATE) {
            return;
        }

        try {
            var lines = buildLineItems(rec);
            var result = palletEstimator.estimateOrder(lines);

            rec.setValue({
                fieldId: 'custbody_estimated_pallets',
                value: result.recommendedPallets
            });

            rec.setValue({
                fieldId: 'custbody_pallet_estimate_details',
                value: JSON.stringify({
                    totalPallets: result.totalPallets,
                    totalPalletsByWeight: result.totalPalletsByWeight,
                    recommendedPallets: result.recommendedPallets,
                    lines: result.lineEstimates
                })
            });

            log.audit({
                title: 'Pallet Estimator',
                details: 'Record ' + rec.id + ' | Recommended pallets: ' + result.recommendedPallets
            });
        } catch (e) {
            log.error({
                title: 'Pallet Estimator – Error',
                details: e.message || e
            });
        }
    }

    /**
     * Build the array of LineItem objects from the transaction sublist.
     * @param {record.Record} rec
     * @returns {import('../lib/palletEstimator').LineItem[]}
     */
    function buildLineItems(rec) {
        var lineCount = rec.getLineCount({ sublistId: 'item' });
        var lines = [];

        for (var i = 0; i < lineCount; i++) {
            lines.push(palletEstimator.normalizeSublistRow({
                quantity:       rec.getSublistValue({ sublistId: 'item', fieldId: 'quantity',               line: i }),
                lengthIn:       rec.getSublistValue({ sublistId: 'item', fieldId: 'custcol_length_in',      line: i }),
                widthIn:        rec.getSublistValue({ sublistId: 'item', fieldId: 'custcol_width_in',       line: i }),
                heightIn:       rec.getSublistValue({ sublistId: 'item', fieldId: 'custcol_height_in',      line: i }),
                weightLbs:      rec.getSublistValue({ sublistId: 'item', fieldId: 'custcol_weight_lbs',     line: i }),
                unitsPerPallet: rec.getSublistValue({ sublistId: 'item', fieldId: 'custcol_units_per_pallet', line: i })
            }));
        }

        return lines;
    }

    return { beforeSubmit: beforeSubmit };
});
