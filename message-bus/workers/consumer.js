class Consumer {
  constructor({ logger = console, rabbitMQConnection, messageHandler, limit }) {
    this.connection = rabbitMQConnection;
    this.config = this.connection.getConnectionConfiguration();
    this.messageHandler = messageHandler;
    this.logger = logger;
    this.channel = null;
    this.prefetchLimit = limit || 10;
    this.signatureTypes = this.messageHandler.getSignatureType();

    this.connection.rabbitMqEvents.on("connected", () => {
      this._consume();
    });
  }

  async _consume() {
    this.channel = this.connection.getChannel();
    if (!this.channel) return;
    this.channel.prefetch(this.prefetchLimit);
    await this.startConsuming();
    this.logger.log(`[Consumer] Waiting for messages in ${this.config.primaryQueue}...`);
    this.logger.log(`[Consumer] Registered event types: ${this.signatureTypes.join(", ")}`);
  }

  init() {
    this._consume();
  }

  _hasExceededDelayedRetries(redeliveryCount) {
    return Number(redeliveryCount) >= Number(this.config.delayedRetriesNumber);
  }

  async _handleError(message, error, redeliveryCount) {
    if (this._hasExceededDelayedRetries(redeliveryCount)) {
      await this.connection.deadLetter(message, error);
    } else {
      await this.connection.retry(message, error);
    }
  }

  async startConsuming() {
    await this.channel.consume(this.config.primaryQueue, async (message) => {
      if (!message) return;

      const headers = message.properties?.headers || {};
      const redeliveryCount = Number(headers.redelivery_count || 0);
      const type = message.properties?.type || headers.type;
      const retryEndpoint = headers.retry_endpoint;

      if (!message.properties?.messageId) {
        this.channel.ack(message);
        return;
      }

      if (!type || !this.signatureTypes.includes(type)) {
        this.channel.ack(message);
        return;
      }

      if (redeliveryCount > 0 && retryEndpoint !== this.config.appName) {
        this.channel.ack(message);
        return;
      }

      try {
        await this.messageHandler.handleMessage(message, this.config.immediateRetriesNumber);
      } catch (error) {
        await this._handleError(message, error, redeliveryCount);
      } finally {
        this.channel.ack(message);
      }
    });
  }
}

module.exports = Consumer;
