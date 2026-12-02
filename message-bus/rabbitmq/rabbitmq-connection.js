const amqp = require("amqplib");
const ora = require("ora-classic");
const EventEmitter = require("events");

class RabbitMQConnection {
  constructor({ rabbitMQConfig, logger = console, reconnectPolicy = false, maxReconnectTries = 3 }) {
    this._rabbitMqConfig = rabbitMQConfig;
    this.config = this._rabbitMqConfig.getConfig();
    this.rabbitMqEvents = new EventEmitter();
    this._maxReconnectTries = reconnectPolicy ? maxReconnectTries : 0;
    this._reconnectTries = 0;
    this._isMaxReconnectPolicyApplied = reconnectPolicy;
    this.logger = logger;
    this.ora = ora;
    this.connection = null;
    this.channel = null;
    this.timeout = null;
  }

  async connect() {
    const spinner = this.ora("Connecting to RabbitMQ...").start();
    try {
      if (this.timeout) clearTimeout(this.timeout);
      this.connection = await amqp.connect(
        this._rabbitMqConfig.getConnectionString(),
        this._rabbitMqConfig.getConnectionParams(),
      );
      spinner.succeed("RabbitMQ is connected.");

      this.channel = await this.connection.createChannel();
      this.handleConnectionEvents();
      this._reconnectTries = 0;
      this.rabbitMqEvents.emit("connected");
    } catch (error) {
      spinner.fail(`Failed to connect to RabbitMQ: ${error.message || error}`);
      await this._reconnect();
    }
  }

  getConnectionConfiguration() {
    return this.config;
  }

  getChannel() {
    return this.channel;
  }

  async exchange(name, type) {
    await this.channel?.assertExchange(name, type, { durable: true });
  }

  async queue(exchange, queue, routingKey = "", options = {}, bindingArgs = {}) {
    await this.channel?.assertQueue(queue, options);
    await this.channel?.bindQueue(queue, exchange, routingKey, bindingArgs);
  }

  async closeChannel() {
    await this.channel?.close();
    this.channel = null;
  }

  async closeConnection() {
    await this.closeChannel();
    await this.connection?.close();
    this.connection = null;
  }

  async publish(exchange, routingKey, content, properties = {}) {
    if (!this.channel) throw new Error("RabbitMQ channel is not available.");
    return this.channel.publish(exchange, routingKey, Buffer.from(content), properties);
  }

  async retry(message, error) {
    const headers = { ...(message.properties?.headers || {}) };
    const redeliveryCount = Number(headers.redelivery_count || 0) + 1;
    headers.redelivery_count = redeliveryCount;
    headers.retry_endpoint = this.config.appName;

    const expiration = redeliveryCount * 2000;
    const properties = {
      ...message.properties,
      headers,
      expiration,
      persistent: true,
    };

    this.logger.warn(
      `[RabbitMQ] Scheduling retry #${redeliveryCount} for ${message.properties?.messageId} in ${expiration / 1000}s:`,
      error.message || error,
    );
    return this.publish(this.config.directExchange, this.config.retryBindingKey, message.content, properties);
  }

  async deadLetter(message, error) {
    const poisonMessage = {
      payload: JSON.parse(message.content?.toString() || "{}"),
      exception_details: (error.errors || [error]).map((err) => ({
        message: err.message,
        stack: err.stack,
        failed_at: new Date(),
      })),
      endpoint: {
        name: this.config.appName,
        delivery_metadata: {
          message_type: message?.properties?.type || message?.properties?.headers?.type,
          exchange: message.fields?.exchange,
          routing_key: message.fields?.routingKey,
        },
      },
    };

    this.logger.error(
      `[RabbitMQ] Moving message ${message?.properties?.messageId} to error queue:`,
      error.message || error,
    );
    return this.publish(
      this.config.directExchange,
      this.config.errorBindingKey,
      JSON.stringify(poisonMessage),
      { ...message.properties, persistent: true },
    );
  }

  handleConnectionEvents() {
    this.connection.on("close", () => this._reconnect());
    this.connection.on("error", (err) => {
      this.logger.error("[RabbitMQ] Connection error:", err.message || err);
    });
    this.channel.on("error", (err) => {
      this.logger.error("[RabbitMQ] Channel error:", err.message || err);
    });
  }

  async _reconnect() {
    return new Promise((resolve) => {
      this.timeout = setTimeout(async () => {
        this._reconnectTries += 1;
        if (this._isMaxReconnectPolicyApplied && this._reconnectTries > this._maxReconnectTries) {
          this.logger.error("[RabbitMQ] Max reconnect attempts reached. Exiting.");
          process.exit(1);
        }
        this.logger.log(`[RabbitMQ] Reconnecting (attempt ${this._reconnectTries})...`);
        await this.connect();
        resolve();
      }, 5000);
    });
  }
}

module.exports = { RabbitMQConnection };
