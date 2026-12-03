const fs = require("fs");
const path = require("path");
const { Sequelize, QueryTypes } = require("sequelize");
const { sequelize } = require("../config/db/db-connection");

const TENANT_MIGRATIONS_DIR = path.join(__dirname, "../migrations/tenant");
const SCHEMA_NAME_REGEX = /^(tenant|salon)_[a-z0-9_]+$/;

function validateSchemaName(schemaName) {
  if (!schemaName || typeof schemaName !== "string" || !SCHEMA_NAME_REGEX.test(schemaName)) {
    throw new Error(`Invalid tenant schema name: "${schemaName}"`);
  }
}

function createScopedQueryInterface(queryInterface, transaction) {
  const scopedSequelize = new Proxy(queryInterface.sequelize, {
    get(target, prop) {
      if (prop === "query") {
        return (sql, options = {}) => target.query(sql, { ...options, transaction });
      }
      const value = target[prop];
      return typeof value === "function" ? value.bind(target) : value;
    },
  });

  return {
    sequelize: scopedSequelize,
    createTable: (table, attributes, options = {}) =>
      queryInterface.createTable(table, attributes, { ...options, transaction }),
    dropTable: (table, options = {}) =>
      queryInterface.dropTable(table, { ...options, transaction }),
    addColumn: (table, key, attribute, options = {}) =>
      queryInterface.addColumn(table, key, attribute, { ...options, transaction }),
    removeColumn: (table, attribute, options = {}) =>
      queryInterface.removeColumn(table, attribute, { ...options, transaction }),
    changeColumn: (table, attributeName, dataTypeOrOptions, options = {}) =>
      queryInterface.changeColumn(table, attributeName, dataTypeOrOptions, { ...options, transaction }),
    addConstraint: (table, options = {}) =>
      queryInterface.addConstraint(table, { ...options, transaction }),
    removeConstraint: (table, constraintName, options = {}) =>
      queryInterface.removeConstraint(table, constraintName, { ...options, transaction }),
    addIndex: (table, attributes, options = {}, rawTablename) =>
      queryInterface.addIndex(table, attributes, { ...options, transaction }, rawTablename),
    removeIndex: (table, indexNameOrAttributes, options = {}) =>
      queryInterface.removeIndex(table, indexNameOrAttributes, { ...options, transaction }),
    describeTable: (table, options = {}) =>
      queryInterface.describeTable(table, { ...options, transaction }),
  };
}

async function provisionTenantSchema(schemaName) {
  validateSchemaName(schemaName);

  await sequelize.query(`CREATE SCHEMA IF NOT EXISTS "${schemaName}"`);
  await sequelize.query(`
    CREATE TABLE IF NOT EXISTS "${schemaName}"."migration_metadata" (
      "name" VARCHAR(255) NOT NULL PRIMARY KEY,
      "executed_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  const appliedRows = await sequelize.query(
    `SELECT "name" FROM "${schemaName}"."migration_metadata"`,
    { type: QueryTypes.SELECT },
  );
  const appliedSet = new Set(appliedRows.map((row) => row.name));

  if (!fs.existsSync(TENANT_MIGRATIONS_DIR)) {
    return { schemaName, appliedMigrations: [] };
  }

  const migrationFiles = fs
    .readdirSync(TENANT_MIGRATIONS_DIR)
    .filter((file) => file.endsWith(".js"))
    .sort();

  const pendingFiles = migrationFiles.filter((file) => !appliedSet.has(file));
  if (pendingFiles.length === 0) {
    return { schemaName, appliedMigrations: [] };
  }

  const queryInterface = sequelize.getQueryInterface();
  const appliedMigrations = [];

  for (const file of pendingFiles) {
    const migration = require(path.join(TENANT_MIGRATIONS_DIR, file));
    await sequelize.transaction(async (transaction) => {
      await sequelize.query(`SET LOCAL search_path TO "${schemaName}", public`, { transaction });
      const scopedQi = createScopedQueryInterface(queryInterface, transaction);
      await migration.up(scopedQi, Sequelize);
      await sequelize.query(
        `INSERT INTO "${schemaName}"."migration_metadata" ("name") VALUES (:name)`,
        { replacements: { name: file }, transaction },
      );
    });
    appliedMigrations.push(file);
  }

  return { schemaName, appliedMigrations };
}

async function dropTenantSchema(schemaName) {
  validateSchemaName(schemaName);
  await sequelize.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
}

module.exports = {
  validateSchemaName,
  provisionTenantSchema,
  dropTenantSchema,
};
