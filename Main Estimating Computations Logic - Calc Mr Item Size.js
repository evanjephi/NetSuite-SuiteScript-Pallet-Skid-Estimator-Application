/**
 * @NApiVersion 2.1
 * @NScriptType MapReduceScript
 */

define(['N/record', 'N/log', 'N/runtime'], function (record, log, runtime) {

    function getInputData() {
        const rId = runtime.getCurrentScript().getParameter({
            name: 'custscriptcustscript_soid_skid_calc'
        });
        const rType = runtime.getCurrentScript().getParameter({
            name: 'custscriptcustscript_rt_skid_calc'
        });
        if (![rId && rType]) throw new Error('Missing Sales Order');
        return [{ rId, rType }];
    }

    function map(context) {
        const value = JSON.parse(context.value)
        const id = value.rId
        const type = value.rType

        try {
            const so = record.load({
                type: type,
                id: id,
                isDynamic: false
            })

            const lineCount = so.getLineCount({ sublistId: 'item' });

            for (let i = 0; i < lineCount; i++) {
                const iType = so.getSublistValue({
                    sublistId: 'item',
                    fieldId: 'itemtype',
                    line: i
                })

               if (iType !== 'InvtPart' && iType !== 'Assembly') continue

                const itemId = so.getSublistValue({
                    sublistId: 'item',
                    fieldId: 'item',
                    line: i
                })

                const qty = so.getSublistValue({
                    sublistId: 'item',
                    fieldId: 'quantity',
                    line: i
                })
                if (!itemId || qty <= 0) continue;

                context.write({
                    key: id,
                    value: JSON.stringify({ iType, itemId, qty, type })
                })
            }

        } catch (err) {
            log.error('Map Error', err);
        }
    }

    function reduce(context) {
        const soid = context.key
        const itemData = context.values.map(JSON.parse)
        const itemCache = {}
        const items = []
        const rectype = itemData[0].type;

        try {
            for (const { iType, itemId, qty } of itemData) {
              log.debug('iType', iType)
                if (!itemCache[itemId]) {
                    const inventoryItem = record.Type.INVENTORY_ITEM
                    const assemblyItem = record.Type.ASSEMBLY_ITEM
                    let typeOpt = null
                    typeOpt = (iType === 'Assembly') ? typeOpt = assemblyItem : typeOpt = inventoryItem
                    const inv = record.load({
                        type: typeOpt,
                        id: itemId,
                        isDynamic: false
                    });
                    itemCache[itemId] = {
                        length: parseFloat(inv.getValue('custitem_packship_itm_pack_length')),
                        width: parseFloat(inv.getValue('custitem_packship_itm_pack_width')),
                        height: parseFloat(inv.getValue('custitem_packship_itm_pack_height')),
                        weight: parseFloat(inv.getValue('custitem_packship_itm_pack_weight'))
                    };
                }
                const { length, width, height, weight } = itemCache[itemId];
                if (!length || !width || !height || !weight) continue;
                items.push({ length, width, height, weight, qty });
            }

            const palletSize = estimatePSize(items);
            let regHeight = 0
            const summaryText = `Total boxes: ${palletSize.totalItems}
                Estimated skids needed: ${palletSize.palletNeeded}
                ${palletSize.pallets.map((p, i) => {
                regHeight = p.height
                return `Skid ${i + 1}: 48\" x 40\" x ${(p.height + 5).toFixed(0)}\" ${(p.weight + 40).toFixed(1)}lbs = ${p.items.length} items`;
            }).join('\n')}`;
            if (regHeight == 0) return
            record.submitFields({
                type: rectype,
                id: soid,
                values: {
                    custbody_estimated_skids: summaryText
                }
            })

        } catch (err) {
            log.error(`Reduce Error on SO ${soid}`, err);
        }
    }

    function estimatePSize(items) {
        const PALLET_LENGTH = 55
        const PALLET_WIDTH = 55
        const PALLET_HEIGHT = 85

        const unitItems = []
        for (const item of items) {
            for (let i = 0; i < item.qty; i++) {
                unitItems.push({ ...item });
            }
        }

        unitItems.sort((a, b) => (b.length * b.width * b.height) - (a.length * a.width * a.height));

        const pallets = [];

        while (unitItems.length) {
            const pallet = {
                items: [],
                height: 0,
                weight: 0,
                spaceGrid: [],
                layers: []
            };

            let currentHeight = 0;

            while (unitItems.length) {
                const item = unitItems[0];

                if (currentHeight + item.height > PALLET_HEIGHT) break;

                let layer = pallet.layers.find(l => canFitInLayerDetailed(l, item, PALLET_LENGTH, PALLET_WIDTH));

                if (!layer) {
                    layer = [];
                    pallet.layers.push(layer);
                    currentHeight += item.height;
                }

                layer.push(item);
                pallet.items.push(item);
                pallet.weight += item.weight;
                unitItems.shift();
            }

            pallet.height = currentHeight;
            pallets.push(pallet);
        }
      
        return {

            totalItems: pallets.reduce((sum, p) => sum + p.items.length, 0),
            palletNeeded: pallets.length,
            heightPerPallet: pallets.map(p => p.height + 5),
            weightPerPallet: pallets.map(p => p.weight + 40),
            pallets
        };
    }

    function canFitInLayerDetailed(layer, newItem, maxLength, maxWidth) {
        let usedArea = 0;
        const totalArea = maxLength * maxWidth;

        for (const item of [...layer, newItem]) {
            usedArea += item.length * item.width;
        }

        return usedArea <= totalArea;
    }

    return {
        getInputData,
        map,
        reduce
    };
});
