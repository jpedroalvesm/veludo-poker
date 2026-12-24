/** Cabeçalhos de segurança e limite de pedidos HTTP. */
import { clientIp } from '../services/address.js';
import { Limiter } from './limits.js';

/** @returns {import('express').RequestHandler} */
export function securityHeaders() {
  return (req, res, next) => {
    const host = /^[\w.:[\]-]+$/.test(req.headers.host || '') ? req.headers.host : '';
    res.setHeader('Content-Security-Policy', [
      "default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "font-src 'self'", "img-src 'self' data:",
      // Navegadores antigos não incluem WebSocket em 'self'.
      `connect-src 'self' ${host ? `ws://${host} wss://${host}` : ''}`.trim(),
      "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'",
    ].join('; '));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  };
}

/** @returns {import('express').RequestHandler} */
export function httpLimit() {
  const limiter = new Limiter(240, 8);
  return (req, res, next) => {
    if (limiter.take(clientIp(req))) return next();
    res.status(429).type('text').send('Muitos pedidos em pouco tempo. Espere alguns segundos.');
  };
}
