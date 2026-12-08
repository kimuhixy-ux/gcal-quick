// Google Cloud Console で作る「OAuth クライアント ID」。ブラウザに見える前提の値で秘密ではないため、ここに置いてよい
export const CLIENT_ID = '929218865034-phfh1iu2foneirhv9g6du3cca02hj0jn.apps.googleusercontent.com';

// 予定の読み書きにはcalendar.events、カレンダー一覧(色・書き込み可否)の取得にはcalendar.readonlyが要る
export const SCOPES = [
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.readonly',
].join(' ');
