const express = require('express');
const cors = require('cors');
const { createProxyMiddleware } = require('http-proxy-middleware');

const app = express();
app.use(cors());

// --- Backend VM addresses come ONLY from environment variables ---
const PORT = process.env.PORT || 8080;
const CATALOG_SERVICE_URL = process.env.CATALOG_SERVICE_URL; // e.g. http://<catalog-vm-internal-ip>:4000
const MEMBERSHIP_SERVICE_URL = process.env.MEMBERSHIP_SERVICE_URL; // e.g. http://<membership-vm-internal-ip>:5000

if (!CATALOG_SERVICE_URL || !MEMBERSHIP_SERVICE_URL) {
  console.warn('WARNING: CATALOG_SERVICE_URL or MEMBERSHIP_SERVICE_URL not set. Set them as env vars.');
}

app.get('/health', (req, res) => res.json({ status: 'ok', service: 'api-gateway' }));

// Route /api/books/* -> Catalog Service VM
app.use('/api/books', createProxyMiddleware({
  target: CATALOG_SERVICE_URL,
  changeOrigin: true,
  pathRewrite: { '^/api/books': '/books' }
}));

// Route /api/members/* -> Membership Service VM
app.use('/api/members', createProxyMiddleware({
  target: MEMBERSHIP_SERVICE_URL,
  changeOrigin: true,
  pathRewrite: { '^/api/members': '/members' }
}));

// Route /api/borrow/* -> Membership Service VM (borrow records)
app.use('/api/borrow', createProxyMiddleware({
  target: MEMBERSHIP_SERVICE_URL,
  changeOrigin: true,
  pathRewrite: { '^/api/borrow': '/borrow' }
}));

app.listen(PORT, () => {
  console.log(`API Gateway running on port ${PORT}`);
  console.log(`-> Books routed to:   ${CATALOG_SERVICE_URL}`);
  console.log(`-> Members/Borrow routed to: ${MEMBERSHIP_SERVICE_URL}`);
});
