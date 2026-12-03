const cron = require("node-cron");
const { reconciliationService } = require("../services");
const { salonRepository } = require("../repository");
const tenantContext = require("../libs/tenant-context");

cron.schedule("*/5 * * * *", async () => {
  console.log("Running reconciliation job...");
  try {
    const salons = await salonRepository.findAll({
      criteria: { schema_status: "success", is_active: true },
      attributes: ["id", "uuid", "schema_name"],
    });

    for (const salon of salons) {
      if (!salon.schema_name) continue;
      try {
        await tenantContext.run(salon.schema_name, () =>
          reconciliationService.reconcilePayments(),
        );
      } catch (err) {
        console.error(
          `[ReconciliationJob] Failed for schema ${salon.schema_name}:`,
          err.message,
        );
      }
    }
  } catch (err) {
    console.error("[ReconciliationJob] Failed to list salons:", err.message);
  }
});
