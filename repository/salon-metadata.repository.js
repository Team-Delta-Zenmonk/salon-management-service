const BaseRepository = require("./base.repository");
const { SalonMetadata } = require("../models");

class SalonMetadataRepository extends BaseRepository {
  constructor() {
    super({ model: SalonMetadata });
  }
}

module.exports = new SalonMetadataRepository();

