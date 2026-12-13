const http = require("http");
const path = require("path");
const express = require("express");
const { Server } = require("socket.io");

const PORT = process.env.PORT || 8080;
const app = express();
app.use(express.static(path.join(__dirname, "public")));

const webServer = http.createServer(app);
const io = new Server(webServer);

const rooms = {};

io.on("connection", (socket) => {
  let currentRoom = null;

  socket.on("joinRoom", (data) => {
    currentRoom = data.room;
    socket.join(currentRoom);

    if (!rooms[currentRoom]) rooms[currentRoom] = {};
    const joinedTime = Date.now();
    rooms[currentRoom][socket.id] = joinedTime;

    console.log(
      `✅ 入室: ID=${socket.id} / 部屋=${currentRoom} (現在 ${Object.keys(rooms[currentRoom]).length}人)`,
    );

    socket.emit("connectSuccess", { joinedTime });
    io.in(currentRoom).emit("occupantsChanged", {
      occupants: rooms[currentRoom],
    });
  });

  socket.on("send", (data) => {
    io.to(data.to).emit("send", {
      from: socket.id,
      type: data.type,
      data: data.data,
    });
  });

  socket.on("broadcast", (data) => {
    if (!currentRoom) return;
    socket.to(currentRoom).emit("broadcast", {
      from: socket.id,
      type: data.type,
      data: data.data,
    });
  });

  socket.on("disconnect", () => {
    if (currentRoom && rooms[currentRoom]) {
      delete rooms[currentRoom][socket.id];
      console.log(
        `👋 退室: ID=${socket.id} (残り ${Object.keys(rooms[currentRoom]).length}人)`,
      );
      io.in(currentRoom).emit("occupantsChanged", {
        occupants: rooms[currentRoom],
      });
    }
  });
});

webServer.listen(PORT, () => {
  console.log(`VR Station running at http://localhost:${PORT}`);
});
