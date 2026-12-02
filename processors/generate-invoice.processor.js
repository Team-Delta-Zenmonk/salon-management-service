const invoiceService = require("../services/invoice.service");

class GenerateInvoiceProcessor {
  getHandlerName() {
    return "GenerateInvoiceProcessor";
  }

  async handleEvent({ body }) {
    const { invoiceId } = body || {};
    if (!invoiceId) {
      throw new Error("Missing invoiceId in generate-invoice event");
    }
    await invoiceService.generateInvoice({ invoiceId });
  }
}

module.exports = GenerateInvoiceProcessor;
