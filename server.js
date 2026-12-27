
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  },
  pingInterval: 25000,
  pingTimeout: 20000
});

const rooms = new Map();
const playerRooms = new Map();

const MAX_PLAYERS = 10;

app.get("/", (req, res) => {
  res.send("Rubezh Protocol server is online!");
});

app.get("/health", (req, res) => {
  res.json({
    online: true,
    rooms: rooms.size,
    players: playerRooms.size
  });
});

function makeCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code;

  do {
    code = "";
    for (let i = 0; i < 6; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
  } while (rooms.has(code));

  return code;
}

function cleanName(name) {
  return String(name || "Игрок").trim().slice(0, 20) || "Игрок";
}

function updateRoom(code) {
  const room = rooms.get(code);
  if (!room) return;

  io.to(code).emit("roomUpdate", {
    host: room.host,
    players: room.players,
    map: room.map,
    mode: room.mode,
    started: room.started
  });
}

function removePlayer(socket) {
  const code = playerRooms.get(socket.id);
  if (!code) return;

  const room = rooms.get(code);
  playerRooms.delete(socket.id);

  if (!room) return;

  room.players = room.players.filter(
    player => player.id !== socket.id
  );

  socket.leave(code);

  if (room.players.length === 0) {
    rooms.delete(code);
    return;
  }

  if (room.host === socket.id) {
    room.host = room.players[0].id;
  }

  updateRoom(code);
}

io.on("connection", socket => {

  socket.on("createRoom", (name, callback) => {
    if (playerRooms.has(socket.id)) {
      return callback?.({
        success: false,
        error: "Ты уже находишься в комнате"
      });
    }

    const code = makeCode();

    const room = {
      host: socket.id,
      players: [{
        id: socket.id,
        name: cleanName(name)
      }],
      map: "Sandstone",
      mode: "5v5",
      started: false
    };

    rooms.set(code, room);
    playerRooms.set(socket.id, code);

    socket.join(code);

    callback?.({ success: true, code });
    updateRoom(code);
  });

  socket.on("joinRoom", (data, callback) => {
    if (playerRooms.has(socket.id)) {
      return callback?.({
        success: false,
        error: "Сначала выйди из текущей комнаты"
      });
    }

    const code = String(data?.code || "")
      .toUpperCase()
      .trim();

    const room = rooms.get(code);

    if (!room) {
      return callback?.({
        success: false,
        error: "Комната не найдена"
      });
    }

    if (room.started || room.players.length >= MAX_PLAYERS) {
      return callback?.({
        success: false,
        error: "Комната заполнена или матч уже начался"
      });
    }

    room.players.push({
      id: socket.id,
      name: cleanName(data?.name)
    });

    playerRooms.set(socket.id, code);
    socket.join(code);

    callback?.({ success: true, code });
    updateRoom(code);
  });

  socket.on("changeSettings", data => {
    const code = String(data?.code || "")
      .toUpperCase()
      .trim();

    const room = rooms.get(code);

    if (!room || room.host !== socket.id || room.started) return;

    if (typeof data.map === "string") {
      room.map = data.map.slice(0, 40);
    }

    if (typeof data.mode === "string") {
      room.mode = data.mode.slice(0, 20);
    }

    updateRoom(code);
  });

  socket.on("startMatch", value => {
    const code = String(value || "").toUpperCase().trim();
    const room = rooms.get(code);

    if (!room || room.host !== socket.id || room.started) return;

    room.started = true;

    io.to(code).emit("matchStarted", {
      map: room.map,
      mode: room.mode,
      players: room.players
    });

    updateRoom(code);
  });

  socket.on("leaveRoom", callback => {
    removePlayer(socket);
    callback?.({ success: true });
  });

  socket.on("disconnect", () => {
    removePlayer(socket);
  });

});

const PORT = process.env.PORT || 10000;

server.listen(PORT, "0.0.0.0", () => {
  console.log("Rubezh Protocol server started on port " + PORT);
});
