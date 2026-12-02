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
    const salonId = socket.handshake.auth?.salonId || socket.handshake.query?.salonId;
    if (!salonId) {
      socket.disconnect(true);
      return;
    }

    const room = `salon_${salonId}`;
    socket.join(room);
    socket.emit("CONNECTED", {
      salonId,
      message: "Connected to real-time notification stream",
    });
  }

  sendToSalon(salonId, payload) {
    if (!salonId || !payload || !this.io) return false;

    const room = `salon_${salonId}`;
    const event = payload.event || "NOTIFICATION_RECEIVED";
    const data = payload.data !== undefined ? payload.data : payload;
    const count = this.io.sockets.adapter.rooms.get(room)?.size || 0;

    this.io.to(room).emit(event, data);
    return count > 0;
  }

  close() {
    if (this.io) {
      this.io.close();
      this.io = null;
    }
  }
}

module.exports = new SocketManager();
