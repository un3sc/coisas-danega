import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import { getStorage } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-storage.js";
export * from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

// COLE AQUI o firebaseConfig do seu projeto.
export const app = initializeApp({
  apiKey: "AIzaSyDRnGHsc2ZfLgAQf5ooph1h-XqbTi4Ynz0",
  authDomain: "coisas-da-nega.firebaseapp.com",
  projectId: "coisas-da-nega",
  storageBucket: "coisas-da-nega.firebasestorage.app",
  appId: "1:75983884727:web:fab540eef8867483419832"
});

export const db = getFirestore(app);
export const storage = getStorage(app);