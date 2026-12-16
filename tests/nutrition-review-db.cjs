'use strict';
// Run with @electric-sql/pglite@0.6.3 in NODE_PATH. No hosted database connection.
const { nutritionDb } = require('./fixtures/nutrition-db.cjs');
const path = require('node:path');
const fs = require('node:fs');

(async () => {
  const db = await nutritionDb();
  try {
    await db.exec(fs.readFileSync(path.join(__dirname, 'nutrition-review.sql'), 'utf8'));
    console.log('Water, meal, nutrient and authorization assertions passed.');
  } finally {
    await db.close();
  }
})().catch(error => {
  console.error(error.message, error.where, error.detail);
  process.exitCode = 1;
});
