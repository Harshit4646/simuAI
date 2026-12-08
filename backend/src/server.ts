import http from 'http';
import { Server as SocketIOServer } from 'socket.io';
import { createApp } from './app';
import { env } from './config/env';

const app = createApp();
const server = http.createServer(app);

export const io = new SocketIOServer(server, {
  cors: {
    origin: [env.corsOrigin, 'http://localhost:5173', 'http://127.0.0.1:5173'],
    methods: ['GET', 'POST'],
    credentials: true,
  },
});

io.on('connection', (socket) => {
  socket.emit('system:connected', {
    message: 'Connected to SimuCity AI real-time gateway',
    timestamp: new Date().toISOString(),
  });
});

server.listen(env.port, () => {
  console.log(`[SimuCity Backend] Running on http://localhost:${env.port}`);
  console.log(`[SimuCity Backend] Simulation Service target: ${env.simulationServiceUrl}`);
});
