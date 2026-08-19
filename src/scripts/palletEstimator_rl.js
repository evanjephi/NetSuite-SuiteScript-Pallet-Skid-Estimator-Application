/**
 * @NApiVersion 2.1
 * @NScriptType Restlet
 * @NModuleScope SameAccount
 *
 * Pallet/Skid Estimator – RESTlet
 * =================================
 * Exposes the estimator logic as a RESTful endpoint so external systems
 * (e.g. portals, CPQ tools, third-party integrations) can call it.
 *
 * Method: POST
 * Request body (JSON):
 * {
 *   "lines": [
 *     {
 *       "quantity": 10,
 *       "lengthIn": 12,
 *       "widthIn": 10,
 *       "heightIn": 8,
 *       "weightLbs": 5,
 *       "unitsPerPallet": 0
 *     }
 *   ],
 *   "config": {
 *     "lengthIn": 48,
 *     "widthIn": 40,
 *     "maxHeightIn": 60,
 *     "maxWeightLbs": 2000
 *   }
 * }
 *
 * Response body (JSON):
 * {
 *   "success": true,
 *   "result": { … EstimationResult … }
 * }
 *
 * On error:
 * {
 *   "success": false,
 *   "error": "error message"
 * }
 */

define([
    'N/log',
    '../lib/palletEstimator'
], function (log, palletEstimator) {

    /**
     * POST handler – accepts an array of line items and optional config,
     * returns the estimation result.
     *
     * @param {Object} requestBody - Parsed JSON request body.
     * @returns {Object} JSON-serialisable response object.
     */
    function post(requestBody) {
        try {
            if (!requestBody || !Array.isArray(requestBody.lines)) {
                return {
                    success: false,
                    error: 'Request body must contain a "lines" array.'
                };
            }

            var lines = requestBody.lines.map(function (l) {
                return {
                    quantity: Number(l.quantity) || 0,
                    lengthIn: Number(l.lengthIn) || 0,
                    widthIn: Number(l.widthIn) || 0,
                    heightIn: Number(l.heightIn) || 0,
                    weightLbs: Number(l.weightLbs) || 0,
                    unitsPerPallet: Number(l.unitsPerPallet) || 0
                };
            });

            var result = palletEstimator.estimateOrder(lines, requestBody.config || {});

            log.audit({
                title: 'Pallet Estimator RESTlet',
                details: 'Recommended pallets: ' + result.recommendedPallets
            });

            return { success: true, result: result };
        } catch (e) {
            log.error({ title: 'Pallet Estimator RESTlet Error', details: e.message || e });
            return { success: false, error: e.message || String(e) };
        }
    }

    return { post: post };
});
