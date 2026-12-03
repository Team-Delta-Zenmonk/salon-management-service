const { Server } = require("socket.io");

class SocketManager {
  constructor() {
    this.io = null;
  }

  init(server) {
    this.io = new Server(server, {
      cors: {
        origin: true,
        credentials: true,
      },
      pingTimeout: 30000,
      pingInterval: 25000,
    });

    this.io.on("connection", (socket) => this._handleConnection(socket));
    console.log("[SocketManager] Socket.IO server initialized");
  }

  _handleConnection(socket) {
    const salonId = socket.handshake.auth?.salonId;

    if (!salonId) {
      socket.disconnect(true);
      return;
    }

    socket.join(`salon:${salonId}`);
    socket.join(`salon_${salonId}`);

    socket.emit("CONNECTED", {
      salonId,
      message: "Connected to real-time notification stream",
    });
  }

  sendToSalon(salonKey, payload) {
    if (!salonKey || !payload || !this.io) return false;

    const event = payload.event || "NOTIFICATION_RECEIVED";
    const data = payload.data !== undefined ? payload.data : payload;
    const rooms = [`salon:${salonKey}`, `salon_${salonKey}`];
    let delivered = false;

    for (const room of rooms) {
      const count = this.io.sockets.adapter.rooms.get(room)?.size || 0;
      if (count > 0) {
        this.io.to(room).emit(event, data);
        delivered = true;
      }
    }

    return delivered;
  }

  close() {
    if (this.io) {
      this.io.close();
      this.io = null;
    }
  }
}

module.exports = new SocketManager();
