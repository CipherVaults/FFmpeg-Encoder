'use strict';

// Only this composition root knows both the Remux assessment and the store.
// The filesystem engine and carrier readers have no path back to the planner.
const { createStorageFamily, assertOwnedEvidenceReservation, LIMITS, REMUX_SANITY_BYTES } = require('./evidence-store.cjs');
const { deriveRemuxAssessmentBudget } = require('./remux-operation.cjs');
const { openEvidenceStorage, createRemuxStorageAllowance } = createStorageFamily(deriveRemuxAssessmentBudget);

module.exports = { openEvidenceStorage, assertOwnedEvidenceReservation, LIMITS, createRemuxStorageAllowance, REMUX_SANITY_BYTES };
