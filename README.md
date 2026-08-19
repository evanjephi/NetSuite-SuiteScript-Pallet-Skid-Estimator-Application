# NetSuite SuiteScript – Pallet / Skid Estimator Application

A NetSuite SuiteScript 2.1 application that **automatically estimates how many pallets (skids) are required** for the items on a **Sales Order** or **Estimate (Quote)** record.

---

## Features

| Feature | Detail |
|---------|--------|
| Real-time estimation | Client Script recalculates pallet count as lines are edited |
| Server-side enforcement | User Event Script recalculates and writes values on every save |
| REST API | RESTlet accepts line items and returns pallet estimates for external integrations |
| Weight & volume constraints | Uses the more restrictive of the two (volume-based or weight-based) |
| Fallback | When item dimensions are unavailable, falls back to a *units-per-pallet* value on the item |
| Configurable | Pallet dimensions and weight limits are overridable at call time |

---

## Repository Structure

```
src/
├── lib/
│   └── palletEstimator.js          # Core estimation logic (shared, no NetSuite APIs)
├── scripts/
│   ├── palletEstimator_ue.js       # User Event Script (Sales Order + Estimate)
│   ├── palletEstimator_cs.js       # Client Script (real-time form estimation)
│   └── palletEstimator_rl.js       # RESTlet (external API endpoint)
└── tests/
    └── palletEstimator.test.js     # Unit tests (plain Node.js, no framework needed)
```

---

## Estimation Algorithm

For each line item the estimator calculates:

1. **Volume-based pallets**
   - If item dimensions (`length × width × height` in inches) are provided:
     ```
     palletsByVolume = ceil( (qty × itemVolume) / palletVolume )
     ```
     where `palletVolume = palletLength × palletWidth × maxStackHeight`
   - If dimensions are absent but `unitsPerPallet` is set:
     ```
     palletsByVolume = ceil( qty / unitsPerPallet )
     ```
   - If neither is available: defaults to **1 pallet per line** (safe minimum).

2. **Weight-based pallets**
   ```
   palletsByWeight = ceil( qty × weightLbs / maxWeightLbs )
   ```
   Skipped if weight is unknown.

3. **Recommended pallets per line** = `max(palletsByVolume, palletsByWeight)`

The line estimates are then **summed** to produce the order total.

**Default pallet configuration (GMA standard):**
| Parameter | Default |
|-----------|---------|
| Pallet length | 48 in |
| Pallet width | 40 in |
| Max stack height | 60 in |
| Max weight per pallet | 2,000 lbs |

---

## NetSuite Setup

### 1. Custom Fields

#### On Transaction (Sales Order & Estimate)

| Field ID | Label | Type |
|----------|-------|------|
| `custbody_estimated_pallets` | Estimated Pallets | Integer Number |
| `custbody_pallet_estimate_details` | Pallet Estimate Details | Long Text |

#### On Item Sublist (column fields)

| Field ID | Label | Type |
|----------|-------|------|
| `custcol_length_in` | Length (in) | Decimal Number |
| `custcol_width_in` | Width (in) | Decimal Number |
| `custcol_height_in` | Height (in) | Decimal Number |
| `custcol_weight_lbs` | Weight (lbs) | Decimal Number |
| `custcol_units_per_pallet` | Units Per Pallet | Integer Number |

> You may pre-populate the column fields using a **Workflow** or **Formula** that pulls from
> `custitem_length_in`, `custitem_width_in`, `custitem_height_in`, `custitem_weight_lbs`,
> and `custitem_units_per_pallet` on the item record.

---

### 2. Upload Scripts

Upload the following files to **Documents → Files → SuiteScripts** (or a subfolder of your choice):

| File | NetSuite path (example) |
|------|------------------------|
| `src/lib/palletEstimator.js` | `/SuiteScripts/PalletEstimator/lib/palletEstimator.js` |
| `src/scripts/palletEstimator_ue.js` | `/SuiteScripts/PalletEstimator/palletEstimator_ue.js` |
| `src/scripts/palletEstimator_cs.js` | `/SuiteScripts/PalletEstimator/palletEstimator_cs.js` |
| `src/scripts/palletEstimator_rl.js` | `/SuiteScripts/PalletEstimator/palletEstimator_rl.js` |

> Update the `define([…])` paths in each script if you use a different folder structure.

---

### 3. Create Script Records

#### User Event Script

| Setting | Value |
|---------|-------|
| Script Type | User Event |
| Script File | `palletEstimator_ue.js` |
| Before Submit function | `beforeSubmit` |
| Applied To | Sales Order, Estimate |

#### Client Script

| Setting | Value |
|---------|-------|
| Script Type | Client |
| Script File | `palletEstimator_cs.js` |
| Page Init function | `pageInit` |
| Field Changed function | `fieldChanged` |
| Sublist Changed function | `sublistChanged` |
| Save Record function | `saveRecord` |
| Applied To | Sales Order, Estimate |

#### RESTlet

| Setting | Value |
|---------|-------|
| Script Type | RESTlet |
| Script File | `palletEstimator_rl.js` |
| POST function | `post` |

Deploy each script and note the RESTlet's **External URL** for API access.

---

## RESTlet API

### POST `/app/site/hosting/restlet.nl?script=<ID>&deploy=1`

**Request body:**
```json
{
  "lines": [
    {
      "quantity": 100,
      "lengthIn": 12,
      "widthIn": 10,
      "heightIn": 8,
      "weightLbs": 5,
      "unitsPerPallet": 0
    }
  ],
  "config": {
    "lengthIn": 48,
    "widthIn": 40,
    "maxHeightIn": 60,
    "maxWeightLbs": 2000
  }
}
```

The `config` object is optional; omit it to use the GMA standard defaults.

**Response:**
```json
{
  "success": true,
  "result": {
    "totalPallets": 3,
    "totalPalletsByWeight": 1,
    "recommendedPallets": 3,
    "lineEstimates": [
      {
        "lineIndex": 0,
        "quantity": 100,
        "palletsByVolume": 3,
        "palletsByWeight": 1,
        "recommended": 3
      }
    ]
  }
}
```

---

## Running Unit Tests

No external packages required – tests use Node.js built-in `assert`.

```bash
node src/tests/palletEstimator.test.js
```

Expected output: **27 passed, 0 failed**.

---

## License

MIT