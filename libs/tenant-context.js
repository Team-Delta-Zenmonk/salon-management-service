const { AsyncLocalStorage } = require("async_hooks");

const tenantStorage = new AsyncLocalStorage();

function run(schemaName, fn) {
  return tenantStorage.run({ schemaName }, fn);
}

function getSchema() {
  return tenantStorage.getStore()?.schemaName || null;
}

module.exports = {
  run,
  getSchema,
};
