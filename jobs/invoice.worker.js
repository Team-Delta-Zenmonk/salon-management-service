const crypto = require("crypto");
const { outboxMessageRepository } = require("../repository");
const { INVOICE_GENERATE } = require("../libs/outbox-events");
const { logger } = require("../libs/event-error");
const tenantContext = require("../libs/tenant-context");

async function enqueueInvoiceJob(data, { transaction = null } = {}) {
  const invoiceId = typeof data === "object" && data !== null ? data.invoiceId : data;
  const schemaName =
    (typeof data === "object" && data !== null ? data.schemaName : null) ||
    tenantContext.getSchema();

  if (!invoiceId) {
    throw new Error("enqueueInvoiceJob: invoiceId is required");
  }

  try {
    return await outboxMessageRepository.create(
      {
        message_id: crypto.randomUUID(),
        type: INVOICE_GENERATE.TYPE,
        exchange_type: INVOICE_GENERATE.EXCHANGE_TYPE,
        routing_key: INVOICE_GENERATE.ROUTING_KEY,
        body: {
          invoiceId,
          ...(schemaName ? { schemaName } : {}),
        },
      },
      transaction ? { transaction } : {},
    );
  } catch (err) {
    logger.error(`[InvoiceOutbox] Failed to enqueue invoice #${invoiceId}:`, err);
    throw err;
  }
}

module.exports = { enqueueInvoiceJob };
