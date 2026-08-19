/**
 * @NApiVersion 2.1
 * @NScriptType UserEventScript
 */
define(['N/ui/serverWidget', 'N/runtime'], function (ui, runtime) {
    function beforeLoad(context) {
        if (context.type === context.UserEventType.VIEW) {
            const nr = context.newRecord;
            const tms = parseInt(nr.getValue('ordertype'), 10)
            const tmq = parseInt(nr.getValue('class'), 10)
            const cu = runtime.getCurrentUser()
            const form = context.form
            const relOrd = nr.getValue('custbody_release_order')
            const relProd = nr.getValue('custbodyrelease_to_production')
            form.clientScriptFileId = 54208
            const uid = cu.id
            
            const allowed = {
              t: [13, 1],
              c: [8, 1],
              u: [13279, 6582, 5946]
            }
          if (allowed.u.includes(uid)) {
            if(relOrd && !relProd) {
                form.addButton({
                id: 'custpage_prod_rel',
                label: 'Prod. Release',
                functionName: 'prodRelease'
               })
            }
           
          }
          const { t, c } = allowed;
          if (!(t.includes(tms) || c.includes(tmq))) return
            form.addButton({
                id: 'custpage_estimate_skid',
                label: 'Estimate Skid',
                functionName: 'runSkidEstimation'
            })
          log.debug('Estimating', 'SO' + nr.id)
        }
    }

    return { beforeLoad };
});
