const axios = require('axios');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { pool } = require('../config/database');
const { sendLog, getAuditLogs } = require('../services/logClient');
const { isAuthorizedAdminEmail } = require('../utils/entitlement');
const { getDefaultUiPreferences, parseUiPreferences } = require('../utils/uiPreferences');

const PRIMARY_AUTH_URL = process.env.AUTH_SERVICE_URL || 'http://auth-service:3000';
const FALLBACK_LOCAL_AUTH_URL = 'http://127.0.0.1:3001';
const JWT_SECRET = process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length >= 32
  ? process.env.JWT_SECRET.trim()
  : '';
const INTERNAL_AUTH_SECRET = JWT_SECRET
  ? crypto.createHmac('sha256', JWT_SECRET).update('internal-auth-service').digest('hex')
  : '';

async function requestAuthService(config) {
  try {
    return await axios({
      ...config,
      url: `${PRIMARY_AUTH_URL}${config.path}`
    });
  } catch (err) {
    // Only allow localhost fallback outside production
    if (
      process.env.NODE_ENV !== 'production' &&
      !err.response &&
      PRIMARY_AUTH_URL !== FALLBACK_LOCAL_AUTH_URL &&
      (err.code === 'ENOTFOUND' || err.code === 'ECONNREFUSED' || err.code === 'EAI_AGAIN')
    ) {
      return await axios({
        ...config,
        url: `${FALLBACK_LOCAL_AUTH_URL}${config.path}`
      });
    }
    throw err;
  }
}

function isSecureConnection(req) {
  const appUrl = (process.env.APP_URL || '').toLowerCase();
  if (appUrl.startsWith('https://')) return true;
  if (req && req.secure) return true;
  return false;
}

function setAuthCookie(res, token, _rememberMe = false, req = null) {
  const isHttps = isSecureConnection(req);
  res.cookie('access_token', token, {
    httpOnly: true,
    secure: Boolean(isHttps),
    sameSite: 'lax',
    path: '/',
    maxAge: 30 * 60 * 1000 // 30 minutes (paired with rotating refresh_token cookie)
  });
}

function setRefreshCookie(res, refreshToken, rememberMe = false, req = null) {
  if (!refreshToken) return;
  const isHttps = isSecureConnection(req);
  res.cookie('refresh_token', refreshToken, {
    httpOnly: true,
    secure: Boolean(isHttps),
    sameSite: 'lax',
    path: '/api/auth',
    maxAge: (rememberMe ? 30 : 7) * 24 * 60 * 60 * 1000
  });
}

function clearAuthCookie(res, req = null) {
  const isHttps = isSecureConnection(req);
  res.clearCookie('access_token', {
    httpOnly: true,
    secure: Boolean(isHttps),
    sameSite: 'lax',
    path: '/'
  });
  res.clearCookie('refresh_token', {
    httpOnly: true,
    secure: Boolean(isHttps),
    sameSite: 'lax',
    path: '/api/auth'
  });
}

function getBearerToken(req) {
  if (req.token) return req.token;
  if (req.cookies && req.cookies.access_token) return req.cookies.access_token;
  if (req.headers && req.headers.authorization) {
    const parts = req.headers.authorization.split(' ');
    if (parts.length === 2 && parts[0] === 'Bearer') return parts[1];
  }
  return null;
}

function getAllAuthTokens(req) {
  const tokens = new Set();
  if (req.token && typeof req.token === 'string') tokens.add(req.token.trim());
  if (req.cookies && req.cookies.access_token && typeof req.cookies.access_token === 'string') {
    tokens.add(req.cookies.access_token.trim());
  }
  if (req.headers && req.headers.authorization) {
    const parts = req.headers.authorization.split(' ');
    if (parts.length === 2 && parts[0] === 'Bearer' && parts[1]) {
      tokens.add(parts[1].trim());
    }
  }
  if (req.body && typeof req.body.token === 'string' && req.body.token.trim()) {
    tokens.add(req.body.token.trim());
  }
  return Array.from(tokens).filter(Boolean);
}

function isGoogleConfigured() {
  const clientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
  const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || '').trim();
  if (!clientId || !clientSecret) return false;
  if (clientId.startsWith('your_') || clientId.startsWith('sua_') || clientId.includes('placeholder')) return false;
  if (clientSecret.startsWith('your_') || clientSecret.startsWith('sua_') || clientSecret.includes('placeholder')) return false;
  return true;
}

function resolveGoogleCallbackUrl(req) {
  const configured = (process.env.GOOGLE_CALLBACK_URL || '').trim();
  if (configured && !configured.includes('seu-subdominio') && !configured.includes('your-domain')) {
    return configured;
  }
  const appUrl = (process.env.APP_URL || '').trim().replace(/\/$/, '');
  if (appUrl && !appUrl.includes('seu-subdominio')) {
    return `${appUrl}/api/auth/google/callback`;
  }
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000';
  return `${proto}://${host}/api/auth/google/callback`;
}

async function register(req, res) {
  try {
    const { nome, email, senha } = req.body;
    const safePayload = {
      nome,
      email,
      senha,
      papel: 'usuario'
    };
    const response = await requestAuthService({
      method: 'POST',
      path: '/register',
      data: safePayload
    });

    if (response.data && response.data.token) {
      setAuthCookie(res, response.data.token, true, req);
      if (response.data.refreshToken) {
        setRefreshCookie(res, response.data.refreshToken, true, req);
      }
      if (response.data.usuario) {
        const effectiveRole = isAuthorizedAdminEmail(response.data.usuario.email)
          ? 'admin'
          : response.data.usuario.papel === 'admin'
          ? 'usuario'
          : response.data.usuario.papel || 'usuario';
        response.data.usuario.papel = effectiveRole;
        response.data.usuario.role = effectiveRole;
        response.data.usuario.ui_preferences = getDefaultUiPreferences();
      }
    }

    const { token: _t, refreshToken: _rt, ...safeResponse } = response.data || {};
    return res.status(response.status).json(safeResponse);
  } catch (error) {
    if (error.response) {
      return res.status(error.response.status).json(error.response.data);
    }
    return res.status(500).json({ error: 'Unable to reach the authentication service. Please try again shortly.' });
  }
}

async function login(req, res) {
  try {
    const response = await requestAuthService({
      method: 'POST',
      path: '/login',
      data: req.body
    });

    if (response.data && response.data.token) {
      const remember = Boolean(req.body?.rememberMe);
      setAuthCookie(res, response.data.token, remember, req);
      if (response.data.refreshToken) {
        setRefreshCookie(res, response.data.refreshToken, remember, req);
      }
      if (response.data.usuario) {
        const effectiveRole = isAuthorizedAdminEmail(response.data.usuario.email)
          ? 'admin'
          : response.data.usuario.papel === 'admin'
          ? 'usuario'
          : response.data.usuario.papel || 'usuario';
        response.data.usuario.papel = effectiveRole;
        response.data.usuario.role = effectiveRole;
        try {
          const [rows] = await pool.query(
            'SELECT foto_url, bio, ui_preferences_json FROM usuarios WHERE id = ?',
            [response.data.usuario.id]
          );
          if (rows.length > 0) {
            if (!response.data.usuario.foto_url) {
              response.data.usuario.foto_url = rows[0].foto_url || null;
            }
            if (!response.data.usuario.bio) {
              response.data.usuario.bio = rows[0].bio || null;
            }
            response.data.usuario.ui_preferences = parseUiPreferences(rows[0].ui_preferences_json);
          } else {
            response.data.usuario.ui_preferences = getDefaultUiPreferences();
          }
        } catch (e) {
          response.data.usuario.ui_preferences = getDefaultUiPreferences();
        }
      }
      sendLog('LOGIN_SUCESSO', req, {
        usuario_id: response.data.usuario?.id,
        email: typeof req.body?.email === 'string' ? req.body.email : undefined
      });
    }
    const { token: _t, refreshToken: _rt, ...safeResponse } = response.data || {};
    return res.status(response.status).json(safeResponse);
  } catch (error) {
    if (error.response) {
      sendLog('LOGIN_FALHA', req, {
        email: req.body?.email,
        status: error.response.status,
        motivo: error.response.data?.error || 'Authentication failed'
      });
      return res.status(error.response.status).json(error.response.data);
    }
    return res.status(500).json({ error: 'Unable to reach the authentication service. Please try again shortly.' });
  }
}

async function logout(req, res) {
  const motivo = req.body?.motivo || 'user_action';
  const tokens = getAllAuthTokens(req);
  const primaryToken = tokens[0] || null;
  const refreshToken = req.cookies && typeof req.cookies.refresh_token === 'string'
    ? req.cookies.refresh_token.trim()
    : '';

  try {
    if (tokens.length > 0 || refreshToken) {
      let revokedOk = false;
      try {
        await requestAuthService({
          method: 'POST',
          path: '/logout',
          data: { token: primaryToken, tokens, refreshToken, motivo },
          headers: primaryToken ? { Authorization: `Bearer ${primaryToken}` } : {}
        });
        revokedOk = true;
      } catch (svcErr) {
        // Fallback: verify each JWT cryptographically before revoking in MariaDB
        for (const t of tokens) {
          let decoded = null;
          try {
            decoded = JWT_SECRET ? jwt.verify(t, JWT_SECRET, { ignoreExpiration: true }) : null;
          } catch {
            continue;
          }
          if (!decoded || !decoded.id) continue;
          const expDate = decoded.exp
            ? new Date(decoded.exp * 1000)
            : new Date(Date.now() + 30 * 60 * 1000);
          const tokenHash = crypto.createHash('sha256').update(t).digest('hex');
          await pool.query(
            `INSERT IGNORE INTO revoked_tokens (token_hash, usuario_id, expira_em) VALUES (?, ?, ?)`,
            [tokenHash, Number(decoded.id), expDate]
          );
        }
        if (refreshToken) {
          const rtHash = crypto.createHash('sha256').update(refreshToken).digest('hex');
          const [rtRows] = await pool.query('SELECT family_id FROM refresh_tokens WHERE token_hash = ? LIMIT 1', [rtHash]).catch(() => [[]]);
          if (rtRows.length > 0) {
            await pool.query('UPDATE refresh_tokens SET revogado = TRUE WHERE family_id = ?', [rtRows[0].family_id]).catch(() => {});
          }
        }
        revokedOk = true;
      }

      if (!revokedOk) {
        clearAuthCookie(res, req);
        return res.status(500).json({ error: 'Unable to complete server-side session invalidation.' });
      }
    }

    sendLog('LOGOUT', req, {
      usuario_id: req.usuarioId || req.usuario?.id || 'session_ended',
      motivo
    });
    clearAuthCookie(res, req);
    return res.json({ message: 'Signed out and session invalidated successfully.' });
  } catch (err) {
    console.error('[authController] logout error:', err.message);
    clearAuthCookie(res, req);
    return res.status(500).json({ error: 'Server session invalidation failed during logout.' });
  }
}

async function refreshSession(req, res) {
  const refreshToken = req.cookies && typeof req.cookies.refresh_token === 'string'
    ? req.cookies.refresh_token.trim()
    : '';
  if (!refreshToken) {
    return res.status(401).json({ error: 'No active refresh session.' });
  }
  try {
    const response = await requestAuthService({
      method: 'POST',
      path: '/refresh',
      headers: { 'X-Internal-Auth-Secret': INTERNAL_AUTH_SECRET },
      data: { refreshToken }
    });
    const { token, refreshToken: rotatedRefresh, rememberMe, usuario } = response.data || {};
    if (!token || !rotatedRefresh) {
      clearAuthCookie(res, req);
      return res.status(401).json({ error: 'Unable to refresh session.' });
    }
    setAuthCookie(res, token, Boolean(rememberMe), req);
    setRefreshCookie(res, rotatedRefresh, Boolean(rememberMe), req);
    return res.json({ usuario });
  } catch (error) {
    clearAuthCookie(res, req);
    if (error.response) {
      return res.status(error.response.status).json(error.response.data);
    }
    return res.status(401).json({ error: 'Session expired. Please sign in again.' });
  }
}

async function me(req, res) {
  try {
    const token = getBearerToken(req);
    const response = await requestAuthService({
      method: 'GET',
      path: '/me',
      headers: {
        Authorization: token ? `Bearer ${token}` : req.headers.authorization
      }
    });
    if (response.data && response.data.usuario) {
      const effectiveRole = req.usuarioPapel || response.data.usuario.papel || 'usuario';
      response.data.usuario.papel = effectiveRole;
      response.data.usuario.role = effectiveRole;
      response.data.usuario.foto_url = response.data.usuario.foto_url || req.usuario?.foto_url || null;
      response.data.usuario.bio = response.data.usuario.bio || req.usuario?.bio || null;
      response.data.usuario.ui_preferences = req.usuario?.ui_preferences || getDefaultUiPreferences();
      if (req.entitlement?.subscription) {
        response.data.usuario.subscriptionStatus = req.entitlement.subscription.status || null;
        response.data.usuario.isPastDue = Boolean(req.entitlement.isPastDue);
      }
    }
    return res.status(response.status).json(response.data);
  } catch (error) {
    if (req.usuario) {
      return res.json({
        usuario: {
          ...req.usuario,
          subscriptionStatus: req.entitlement?.subscription?.status || null,
          isPastDue: Boolean(req.entitlement?.isPastDue),
        }
      });
    }
    if (error.response) {
      return res.status(error.response.status).json(error.response.data);
    }
    return res.status(500).json({ error: 'Unable to verify session with the authentication service.' });
  }
}

async function forgotPassword(req, res) {
  try {
    const response = await requestAuthService({
      method: 'POST',
      path: '/forgot-password',
      data: req.body
    });
    return res.status(response.status).json(response.data);
  } catch (error) {
    if (error.response) {
      return res.status(error.response.status).json(error.response.data);
    }
    return res.status(500).json({ error: 'Unable to process password recovery request.' });
  }
}

async function validateResetToken(req, res) {
  try {
    const token = req.query.token || '';
    const response = await requestAuthService({
      method: 'GET',
      path: `/validate-reset-token?token=${encodeURIComponent(String(token))}`
    });
    return res.status(response.status).json(response.data);
  } catch (error) {
    if (error.response) {
      return res.status(error.response.status).json(error.response.data);
    }
    return res.status(500).json({ valid: false, error: 'Unable to validate recovery token.' });
  }
}

async function resetPassword(req, res) {
  try {
    const response = await requestAuthService({
      method: 'POST',
      path: '/reset-password',
      data: req.body
    });
    clearAuthCookie(res, req);
    return res.status(response.status).json(response.data);
  } catch (error) {
    if (error.response) {
      return res.status(error.response.status).json(error.response.data);
    }
    return res.status(500).json({ error: 'Unable to reset password at this moment.' });
  }
}

/**
 * Google OAuth 2.0 Status check
 */
function googleAuthStatus(req, res) {
  return res.json({
    configured: isGoogleConfigured()
  });
}

/**
 * Step 1: Initiate Google OAuth 2.0 Flow
 */
function googleAuthRedirect(req, res) {
  if (!isGoogleConfigured()) {
    return res.redirect('/login?error=google_not_configured');
  }

  const clientId = process.env.GOOGLE_CLIENT_ID.trim();
  const redirectUri = resolveGoogleCallbackUrl(req);
  const state = crypto.randomBytes(24).toString('hex');
  const isHttps = isSecureConnection(req);

  res.cookie('oauth_state', state, {
    httpOnly: true,
    secure: Boolean(isHttps),
    sameSite: 'lax',
    path: '/',
    maxAge: 10 * 60 * 1000 // 10 minutes
  });

  sendLog('GOOGLE_OAUTH_START', req, { redirectUri });

  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authUrl.searchParams.set('client_id', clientId);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('scope', 'openid email profile');
  authUrl.searchParams.set('state', state);
  authUrl.searchParams.set('access_type', 'online');
  authUrl.searchParams.set('prompt', 'select_account');

  return res.redirect(authUrl.toString());
}

/**
 * Step 2: Handle Google OAuth 2.0 Callback
 */
async function googleAuthCallback(req, res) {
  try {
    const { code, state, error: oauthError } = req.query;

    if (oauthError) {
      return res.redirect('/login?error=google_cancelled');
    }

    if (!code) {
      return res.redirect('/login?error=google_missing_code');
    }

    if (!isGoogleConfigured()) {
      return res.redirect('/login?error=google_not_configured');
    }

    const storedState = req.cookies ? req.cookies.oauth_state : null;
    res.clearCookie('oauth_state');

    if (!storedState || !state || storedState !== state) {
      return res.redirect('/login?error=google_state_mismatch');
    }

    const clientId = process.env.GOOGLE_CLIENT_ID.trim();
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET.trim();
    const redirectUri = resolveGoogleCallbackUrl(req);

    // Exchange authorization code for tokens
    const tokenParams = new URLSearchParams({
      code: String(code),
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code'
    });

    const tokenRes = await axios.post('https://oauth2.googleapis.com/token', tokenParams.toString(), {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
    });

    const googleAccessToken = tokenRes.data?.access_token;
    if (!googleAccessToken) {
      return res.redirect('/login?error=google_token_exchange_failed');
    }

    // Fetch verified user profile from Google
    const profileRes = await axios.get('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${googleAccessToken}` }
    });

    const profile = profileRes.data;
    if (!profile || !profile.sub || !profile.email) {
      return res.redirect('/login?error=google_profile_incomplete');
    }

    if (profile.email_verified !== true) {
      return res.redirect('/login?error=google_email_unverified');
    }

    // Authenticate or create/link user in auth-service
    const authRes = await requestAuthService({
      method: 'POST',
      path: '/oauth/google',
      headers: {
        'X-Internal-Auth-Secret': INTERNAL_AUTH_SECRET
      },
      data: {
        googleId: profile.sub,
        email: profile.email,
        nome: profile.name || profile.given_name || profile.email.split('@')[0],
        fotoUrl: profile.picture || null,
        emailVerified: Boolean(profile.email_verified)
      }
    });

    const { token, refreshToken, usuario } = authRes.data;
    if (!token) {
      return res.redirect('/login?error=google_session_failed');
    }

    setAuthCookie(res, token, true, req);
    if (refreshToken) {
      setRefreshCookie(res, refreshToken, true, req);
    }
    sendLog('LOGIN_GOOGLE_SUCESSO', req, {
      usuario_id: usuario?.id,
      email: usuario?.email
    });

    return res.redirect('/login?oauth=success');
  } catch (error) {
    console.error('[GOOGLE CALLBACK ERROR]:', error.response?.data || error.message);
    return res.redirect('/login?error=google_auth_failed');
  }
}

async function listUsers(req, res) {
  try {
    const token = getBearerToken(req);
    const response = await requestAuthService({
      method: 'GET',
      path: '/users',
      headers: {
        Authorization: token ? `Bearer ${token}` : req.headers.authorization
      }
    });
    return res.status(response.status).json(response.data);
  } catch (error) {
    if (error.response) {
      return res.status(error.response.status).json(error.response.data);
    }
    return res.status(500).json({ error: 'Internal error contacting authentication service.' });
  }
}

async function updateUserRole(req, res) {
  try {
    const token = getBearerToken(req);
    const response = await requestAuthService({
      method: 'PATCH',
      path: `/users/${req.params.id}/role`,
      data: req.body,
      headers: {
        Authorization: token ? `Bearer ${token}` : req.headers.authorization
      }
    });
    return res.status(response.status).json(response.data);
  } catch (error) {
    if (error.response) {
      return res.status(error.response.status).json(error.response.data);
    }
    return res.status(500).json({ error: 'Internal error contacting authentication service.' });
  }
}

async function verifyCode(req, res) {
  try {
    const response = await requestAuthService({
      method: 'POST',
      path: '/verify-code',
      data: req.body
    });
    if (response.data && response.data.token) {
      setAuthCookie(res, response.data.token, true, req);
      if (response.data.refreshToken) {
        setRefreshCookie(res, response.data.refreshToken, true, req);
      }
      if (response.data.usuario) {
        const effectiveRole = isAuthorizedAdminEmail(response.data.usuario.email)
          ? 'admin'
          : response.data.usuario.papel === 'admin'
          ? 'usuario'
          : response.data.usuario.papel || 'usuario';
        response.data.usuario.papel = effectiveRole;
        response.data.usuario.role = effectiveRole;
        response.data.usuario.ui_preferences = getDefaultUiPreferences();
      }
    }
    const { token: _t, refreshToken: _rt, ...safeResponse } = response.data || {};
    return res.status(response.status).json(safeResponse);
  } catch (error) {
    if (error.response) {
      return res.status(error.response.status).json(error.response.data);
    }
    return res.status(500).json({ error: 'Internal error contacting authentication service.' });
  }
}

async function resendCode(req, res) {
  try {
    const response = await requestAuthService({
      method: 'POST',
      path: '/resend-code',
      data: req.body
    });
    return res.status(response.status).json(response.data);
  } catch (error) {
    if (error.response) {
      return res.status(error.response.status).json(error.response.data);
    }
    return res.status(500).json({ error: 'Internal error contacting authentication service.' });
  }
}

async function deleteUser(req, res) {
  try {
    const token = getBearerToken(req);
    const response = await requestAuthService({
      method: 'DELETE',
      path: `/users/${req.params.id}`,
      headers: {
        Authorization: token ? `Bearer ${token}` : req.headers.authorization
      }
    });
    return res.status(response.status).json(response.data);
  } catch (error) {
    if (error.response) {
      return res.status(error.response.status).json(error.response.data);
    }
    return res.status(500).json({ error: 'Internal error contacting authentication service.' });
  }
}

async function getAuditLogsController(req, res) {
  try {
    const { limit, acao, usuario_id } = req.query;
    const logs = await getAuditLogs({ limit, acao, usuario_id });
    return res.json(logs);
  } catch (error) {
    console.error('[getAuditLogsController Error]:', error.message);
    return res.status(500).json({ error: 'Error querying audit logs.' });
  }
}

module.exports = {
  register,
  verifyCode,
  resendCode,
  login,
  refreshSession,
  logout,
  me,
  forgotPassword,
  validateResetToken,
  resetPassword,
  googleAuthStatus,
  googleAuthRedirect,
  googleAuthCallback,
  listUsers,
  updateUserRole,
  deleteUser,
  getAuditLogs: getAuditLogsController
};
