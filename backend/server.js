require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');

const { initDb } = require('./src/config/database');

const authRoutes = require('./src/routes/authRoutes');
const moviesRoutes = require('./src/routes/moviesRoutes');
const favoritesRoutes = require('./src/routes/favoritesRoutes');
const commentsRoutes = require('./src/routes/commentsRoutes');
const listsRoutes = require('./src/routes/listsRoutes');
const profileRoutes = require('./src/routes/profileRoutes');
const stripeRoutes = require('./src/routes/stripeRoutes');
const journalRoutes = require('./src/routes/journalRoutes');
const stickerRoutes = require('./src/routes/stickerRoutes');
const quickNotesRoutes = require('./src/routes/quickNotesRoutes');

let cookieParser;
try {
  cookieParser = require('cookie-parser');
} catch (e) {
  // Fallback nativo e leve caso cookie-parser ainda não tenha sido instalado no container
  cookieParser = () => (req, res, next) => {
    req.cookies = req.cookies || {};
    const cookieHeader = req.headers.cookie;
    if (cookieHeader) {
      cookieHeader.split(';').forEach(c => {
        const [k, ...v] = c.trim().split('=');
        if (k) req.cookies[k] = decodeURIComponent(v.join('='));
      });
    }
    next();
  };
}
const { securityHeaders, csrfProtection, getAllowedOrigins } = require('./src/middlewares/security');

const app = express();
const trustProxyRaw = String(process.env.TRUST_PROXY || '').trim().toLowerCase();
const trustProxyValue =
  !trustProxyRaw || trustProxyRaw === 'false' || trustProxyRaw === '0'
    ? false
    : trustProxyRaw === 'true'
    ? true
    : /^\d+$/.test(trustProxyRaw)
    ? Number(trustProxyRaw)
    : process.env.TRUST_PROXY.trim();
app.set('trust proxy', trustProxyValue);

// Headers de segurança e proteção HTTP
app.use(securityHeaders);

// Strict origin-allowlisted CORS (never reflects arbitrary Origin with credentials)
app.use(cors({
  origin(origin, callback) {
    if (!origin) return callback(null, true);
    const allowed = getAllowedOrigins();
    if (allowed.has(String(origin).toLowerCase())) {
      return callback(null, true);
    }
    return callback(null, false);
  },
  credentials: true
}));
app.use(cookieParser());
app.use(csrfProtection);

// ⚠️ IMPORTANTE: O webhook do Stripe DEVE ser registrado ANTES do express.json() global.
// A rota /api/stripe/webhook usa express.raw() internamente para preservar o corpo
// original da requisição, necessário para validação criptográfica da assinatura do Stripe.
app.use('/api/stripe', stripeRoutes);

app.use(express.json({ limit: '1mb' }));

// Rotas da API
app.use('/api/auth', authRoutes);
app.use('/api/movies', moviesRoutes);
app.use('/api/favorites', favoritesRoutes);
app.use('/api/comments', commentsRoutes);
app.use('/api/lists', listsRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/journal', journalRoutes);
app.use('/api/stickers', stickerRoutes);
app.use('/api/quick-notes', quickNotesRoutes);

// Rotas administrativas protegidas (acesso exclusivo para danielpgmarcal@gmail.com)
const adminController = require('./src/controllers/adminController');
const { authMiddleware, requireAdmin } = require('./src/middlewares/auth');
app.get('/api/admin/metrics', authMiddleware, requireAdmin, adminController.getMetrics);
app.get('/api/admin/users', authMiddleware, requireAdmin, adminController.listUsers);
app.get('/api/admin/users/:id', authMiddleware, requireAdmin, adminController.getUserDetail);
app.get('/api/admin/logs', authMiddleware, requireAdmin, adminController.getLogs);

// Authoritative read-only UTC time reference for global daily prompt synchronization
app.get('/api/time', (_req, res) => {
  const now = new Date();
  res.set('Cache-Control', 'no-store');
  res.json({
    utcTimestamp: now.toISOString(),
    utcDate: now.toISOString().slice(0, 10),
  });
});

// Health check para monitoramento e Portainer
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    app: 'Between Letters — Personal Digital Journal',
    discipline: 'Computação em Nuvem / Professor @siriani',
    timestamp: new Date().toISOString()
  });
});

// Servir frontend compilado em produção
const publicPath = path.join(__dirname, 'public');
const outPath = path.join(__dirname, '..', 'frontend', 'out');
const distPath = path.join(__dirname, '..', 'frontend', 'dist');

let staticPath = null;
if (fs.existsSync(path.join(publicPath, 'index.html'))) {
  staticPath = publicPath;
} else if (fs.existsSync(path.join(outPath, 'index.html'))) {
  staticPath = outPath;
} else if (fs.existsSync(path.join(distPath, 'index.html'))) {
  staticPath = distPath;
}

if (staticPath) {
  // Never expose predictable /admin or /admin.html path
  app.get(['/admin', '/admin.html', '/admin/*'], (req, res) => {
    const notFoundHtml = path.join(staticPath, '404.html');
    res.status(404);
    if (fs.existsSync(notFoundHtml)) {
      return res.sendFile(notFoundHtml);
    }
    return res.send('Not Found');
  });

  // Decommissioned Letters routes must return 404 instead of falling back to index.html
  app.get(['/letters', '/letters.html', '/letters/*'], (req, res) => {
    const notFoundHtml = path.join(staticPath, '404.html');
    res.status(404);
    if (fs.existsSync(notFoundHtml)) {
      return res.sendFile(notFoundHtml);
    }
    return res.send('Not Found');
  });

  app.use(express.static(staticPath, { redirect: false, extensions: ['html'] }));
  app.get('*', (req, res) => {
    // Se for rota da API, retorna 404 JSON
    if (req.path.startsWith('/api')) {
      return res.status(404).json({ error: 'API route not found' });
    }

    // Se existir arquivo HTML estático gerado para esta rota específica (ex: /discover.html, /clube-pro.html)
    const cleanPath = req.path.replace(/\/$/, '');
    const specificHtml = path.join(staticPath, `${cleanPath}.html`);
    if (cleanPath && fs.existsSync(specificHtml)) {
      return res.sendFile(specificHtml);
    }
    const indexInDir = path.join(staticPath, cleanPath, 'index.html');
    if (cleanPath && fs.existsSync(indexInDir)) {
      return res.sendFile(indexInDir);
    }

    // Fallback padrão para index.html
    res.sendFile(path.join(staticPath, 'index.html'));
  });
} else {
  app.get('/', (req, res) => {
    res.json({
      message: 'API do Between Letters está rodando!',
      endpoints: {
        journal: '/api/journal/notebooks',
        auth: '/api/auth',
        stripe: '/api/stripe',
        health: '/api/health'
      },
      note: 'Frontend disponível em ambiente de desenvolvimento via Next.js ou em produção após build.'
    });
  });
}

const PORT = process.env.PORT || process.env.RESERVED_PORT || 3000;

function startServer() {
  app.listen(PORT, () => {
    console.log('====================================================');
    console.log(`📓 Between Letters — Personal Digital Journal`);
    console.log(`👨‍🏫 Disciplina do Professor: @siriani`);
    console.log(`🚀 Servidor rodando na porta: ${PORT}`);
    console.log(`🌐 Acesse em: http://localhost:${PORT}`);
    console.log('====================================================');
    
    // Inicializa o banco e verifica tabelas
    initDb().catch(err => console.error('[Database] Inicializacao pendente:', err.message));

    // Garante que o bucket do MinIO existe (cria se necessario)
    const { ensureBucket, ensureJournalBucket } = require('./src/services/minioClient');
    ensureBucket().catch(err => console.warn('[MinIO] Bucket nao verificado:', err.message));
    ensureJournalBucket().catch(err => console.warn('[MinIO] Journal bucket not verified:', err.message));
  });
}

startServer();

