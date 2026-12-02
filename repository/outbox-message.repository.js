const BaseRepository = require("./base.repository");
const { OutboxMessage } = require("../models");

class OutboxMessageRepository extends BaseRepository {
  constructor() {
    super({ model: OutboxMessage });
  }

  async getUnsentMessages(limit = 10) {
    return this.findAll({
      criteria: { status: "pending" },
      order: [["id", "ASC"]],
      limit,
    });
  }
}

module.exports = new OutboxMessageRepository();
