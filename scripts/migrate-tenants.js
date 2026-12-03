require("dotenv").config();
const { QueryTypes } = require("sequelize");
const { sequelize } = require("../config/db/db-connection");
const { provisionTenantSchema } = require("../libs/tenant-migrator");

const CONCURRENCY = Number(process.env.TENANT_MIGRATION_CONCURRENCY) || 5;

async function runWithConcurrency(items, limit, worker) {
  const results = [];
  let index = 0;

  async function next() {
    while (index < items.length) {
      const currentIndex = index++;
      results[currentIndex] = await worker(items[currentIndex]);
    }
  }

  const workers = Array.from({ length: Math.min(limit, items.length) }, () => next());
  await Promise.all(workers);
  return results;
}

async function main() {
  const schemaArg = process.argv.find((arg) => arg.startsWith("--schema="));
  let schemas = [];

  if (schemaArg) {
    schemas = [schemaArg.split("=")[1].trim()];
  } else {
    const rows = await sequelize.query(
      `SELECT schema_name FROM public.salons WHERE schema_name IS NOT NULL AND deleted_at IS NULL`,
      { type: QueryTypes.SELECT },
    );
    schemas = rows.map((r) => r.schema_name);
  }

  if (schemas.length === 0) {
    console.log("[migrate-tenants] No tenant schemas found to migrate.");
    await sequelize.close();
    return;
  }

  console.log(`[migrate-tenants] Migrating ${schemas.length} tenant schema(s) (concurrency: ${CONCURRENCY})...`);

  const failures = [];
  await runWithConcurrency(schemas, CONCURRENCY, async (schemaName) => {
    try {
      const { appliedMigrations } = await provisionTenantSchema(schemaName);
      if (appliedMigrations.length > 0) {
        console.log(`[migrate-tenants] ${schemaName}: applied ${appliedMigrations.join(", ")}`);
      } else {
        console.log(`[migrate-tenants] ${schemaName}: up to date`);
      }
    } catch (err) {
      console.error(`[migrate-tenants] ${schemaName}: FAILED - ${err.message}`);
      failures.push({ schemaName, error: err.message });
    }
  });

  await sequelize.close();

  if (failures.length > 0) {
    console.error(`[migrate-tenants] Completed with ${failures.length} failure(s).`);
    process.exit(1);
  }

  console.log("[migrate-tenants] All tenant schemas migrated successfully.");
}

main().catch(async (err) => {
  console.error("[migrate-tenants] Fatal error:", err);
  await sequelize.close().catch(() => {});
  process.exit(1);
});
