const BaseRepository = require("./base.repository");
const { SalonSubscription } = require("../models");

class SalonSubscriptionRepository extends BaseRepository {
  constructor() {
    super({ model: SalonSubscription });
  }
}

module.exports = new SalonSubscriptionRepository();

