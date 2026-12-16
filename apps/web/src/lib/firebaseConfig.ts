export const firebaseClientConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? "AIzaSyDWAEqXqRveGkfea50lL9ZEGi8F1w2XNHs",
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ?? "atithiflow-crm-26.firebaseapp.com",
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "atithiflow-crm-26",
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID ?? "1:349236342753:web:0be59a59d874286a26aca0",
  messagingSenderId: "349236342753",
} as const;
