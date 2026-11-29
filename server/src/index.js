import express from 'express';
import cors from 'cors';
import { handleProxyRequest } from './proxy.js';

const app = express();
const PORT = process.env.PORT || 3001;

// Enable CORS so client can communicate freely
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));
app.use(express.raw({ type: '*/*', limit: '50mb' }));

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    message: 'OS Simulator Backend Server is running smoothly!',
    timestamp: new Date().toISOString()
  });
});

// The Unblocker Proxy route - supports GET, POST, PUT, DELETE, etc.
app.all('/api/proxy', handleProxyRequest);

app.listen(PORT, () => {
  console.log(`[OS Simulator Server] Running on http://localhost:${PORT}`);
});
