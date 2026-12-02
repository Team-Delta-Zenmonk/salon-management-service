const amqp = require("amqplib");
const config = require("../../config/rabbitmq");

class RabbitMQConfig {
  constructor(ora) {
    this.ora = ora;
    this.config = config;
    this.validateConfig(this.config);
  }

  validateConfig(cfg) {
    const spinner = this.ora ? this.ora("Checking RabbitMQ prerequisites...").start() : null;
    const required = [
      "username",
      "password",
      "host",
      "port",
      "topicExchange",
      "directExchange",
      "primaryQueue",
      "retryQueue",
      "errorQueue",
    ];
    const missing = required.filter((key) => !cfg[key]);
    if (missing.length === 0) {
      spinner?.succeed("All prerequisites are met for RabbitMQ.");
      return;
    }
    missing.forEach((key) => spinner?.fail(`Missing required RabbitMQ config: ${key}`));
    process.exit(1);
  }

  getConfig() {
    return this.config;
  }

  getConnectionString() {
    const encodedVhost = encodeURIComponent(this.config.vhost);
    return `amqp://${this.config.host}:${this.config.port}/${encodedVhost}`;
  }

  getConnectionParams() {
    return {
      credentials: amqp.credentials.plain(this.config.username, this.config.password),
      heartbeat: 30,
      frameMax: 0,
    };
  }
}

module.exports = { RabbitMQConfig };
