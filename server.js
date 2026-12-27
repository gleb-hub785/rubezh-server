const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const rooms = new Map();

app.get("/", (req, res) => {
  res.send("Rubezh Protocol server is online!");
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

io.on("connection", (socket) => {
  socket.on("createRoom", (name, callback) => {
    const code = makeCode();
    rooms.set(code, {
      host: socket.id,
      players: [{ id: socket.id, name: String(name).slice(0, 20) }],
      map: "Sandstone",
      mode: "5v5",
      started: false
    });
    socket.join(code);
    callback?.({ success: true, code });
    io.to(code).emit("roomUpdate", rooms.get(code));
  });

  socket.on("joinRoom", ({ code, name }, callback) => {
    code = String(code || "").toUpperCase().trim();
    const room = rooms.get(code);

    if (!room)
      return callback?.({ success: false, error: "Комната не найдена" });

    if (room.started || room.players.length >= 10)
      return callback?.({ success: false, error: "Комната заполнена" });

    room.players.push({
      id: socket.id,
      name: String(name || "Игрок").slice(0, 20)
    });

    socket.join(code);
    callback?.({ success: true, code });
    io.to(code).emit("roomUpdate", room);
  });

  socket.on("changeSettings", ({ code, map, mode }) => {
    const room = rooms.get(String(code || "").toUpperCase());
    if (!room || room.host !== socket.id || room.started) return;
    if (typeof map === "string") room.map = map.slice(0, 40);
    if (typeof mode === "string") room.mode = mode.slice(0, 20);
    io.to(code).emit("roomUpdate", room);
  });

  socket.on("startMatch", (code) => {
    code = String(code || "").toUpperCase();
    const room = rooms.get(code);
    if (!room || room.host !== socket.id || room.started) return;
    room.started = true;
    io.to(code).emit("matchStarted", {
      map: room.map,
      mode: room.mode
    });
  });

  socket.on("disconnect", () => {
    for (const [code, room] of rooms) {
      room.players = room.players.filter(p => p.id !== socket.id);
      if (room.players.length === 0) {
        rooms.delete(code);
        continue;
      }
      if (room.host === socket.id) room.host = room.players[0].id;
      io.to(code).emit("roomUpdate", room);
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, "0.0.0.0", () => {
  console.log("Server started on port " + PORT);
});
