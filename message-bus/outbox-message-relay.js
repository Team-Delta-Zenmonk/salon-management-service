class OutboxMessageRelay {
  constructor({ producer, outboxMessageRepository }) {
    this.producer = producer;
    this.outbox = outboxMessageRepository;
  }

  async execute(maxMessages = 10) {
    const messages = await this.outbox.getUnsentMessages(maxMessages);
    if (!messages.length) {
      console.log("[OutboxRelay] No pending messages to dispatch.");
      return;
    }

    await this.producer.publishMessages(messages);
    console.log(`[OutboxRelay] Dispatched ${messages.length} message(s).`);
  }
}

module.exports = OutboxMessageRelay;
