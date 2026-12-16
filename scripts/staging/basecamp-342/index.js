'use strict';
exports.onSuccess = async () => {
  if (!process.env.RVA342_ACCEPTANCE) return;
  await require('./acceptance.cjs').run(process.env);
};
