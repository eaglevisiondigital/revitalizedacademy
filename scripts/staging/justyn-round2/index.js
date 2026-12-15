'use strict';
exports.onSuccess = async () => {
  if (!process.env.RVA343_ACCEPTANCE) return;
  await require('./acceptance.cjs').run(process.env);
};
