const invoiceService = require("../services/invoice.service");
const tenantContext = require("../libs/tenant-context");

class GenerateInvoiceProcessor {
  getHandlerName() {
    return "GenerateInvoiceProcessor";
  }

  async handleEvent({ body }) {
    const { invoiceId, schemaName } = body || {};
    if (!invoiceId) {
      throw new Error("Missing invoiceId in generate-invoice event");
    }
    if (schemaName) {
      await tenantContext.run(schemaName, () =>
        invoiceService.generateInvoice({ invoiceId }),
      );
      return;
    }
    await invoiceService.generateInvoice({ invoiceId });
  }
}

module.exports = GenerateInvoiceProcessor;
