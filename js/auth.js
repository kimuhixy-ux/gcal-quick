import { CLIENT_ID, SCOPES } from './config.js';

const TOKEN_KEY = 'gcal-quick-token';
const STATE_KEY = 'gcal-quick-oauth-state';
const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
// 期限ぎりぎりのトークンで送ると途中で切れるため、1分前から期限切れ扱いにする
const EXPIRY_MARGIN_MS = 60 * 1000;

// プライベートブラウズ等で localStorage が使えないと例外になるため、すべて包む
function safeGet(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // 保存できなくても、その場の操作は続けられる
  }
}

function safeRemove(key) {
  try {
    localStorage.removeItem(key);
  } catch {
    // 同上
  }
}

// Google に登録する「リダイレクト URI」と1文字でも違うと拒否されるため、index.html を落として揃える
function redirectUri() {
  return location.origin + location.pathname.replace(/index\.html$/, '');
}

export function hasClientId() {
  return CLIENT_ID !== '';
}

export function startLogin() {
  const state = crypto.randomUUID();
  safeSet(STATE_KEY, state);
  const params = new URLSearchParams({
    client_id: CLIENT_ID,
    redirect_uri: redirectUri(),
    response_type: 'token',
    scope: SCOPES,
    include_granted_scopes: 'true',
    state,
  });
  location.href = `${AUTH_URL}?${params}`;
}

// ログイン後、Google は URL の # の後ろにトークンを付けて戻してくる
export function handleRedirect() {
  if (!location.hash.includes('access_token') && !location.hash.includes('error')) return;
  const params = new URLSearchParams(location.hash.slice(1));
  history.replaceState(null, '', location.pathname + location.search);
  const expected = safeGet(STATE_KEY);
  safeRemove(STATE_KEY);
  // 自分が出したログイン要求の戻りか確かめる(他サイトから偽のトークンを渡される攻撃を防ぐ)
  if (!params.get('access_token') || !expected || params.get('state') !== expected) return;
  const expiresIn = Number(params.get('expires_in')) || 3600;
  safeSet(TOKEN_KEY, JSON.stringify({
    token: params.get('access_token'),
    expiresAt: Date.now() + expiresIn * 1000,
  }));
}

export function getAccessToken() {
  try {
    const saved = JSON.parse(safeGet(TOKEN_KEY));
    if (saved && saved.expiresAt - EXPIRY_MARGIN_MS > Date.now()) return saved.token;
  } catch {
    // 壊れた値は無いものとして扱う
  }
  return null;
}

export function clearToken() {
  safeRemove(TOKEN_KEY);
}
