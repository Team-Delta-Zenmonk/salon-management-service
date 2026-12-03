const BaseRepository = require("./base.repository");
const { PlatformInvoice } = require("../models");

class PlatformInvoiceRepository extends BaseRepository {
  constructor() {
    super({ model: PlatformInvoice });
  }
}

module.exports = new PlatformInvoiceRepository();

