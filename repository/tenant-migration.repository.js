const BaseRepository = require("./base.repository");
const { TenantMigration } = require("../models");

class TenantMigrationRepository extends BaseRepository {
  constructor() {
    super({ model: TenantMigration });
  }
}

module.exports = new TenantMigrationRepository();
