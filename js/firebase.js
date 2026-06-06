import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-app.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-auth.js";
import { getStorage } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-storage.js";

const firebaseConfig = {
  apiKey: "AIzaSyCib_ZUhkieCZA3D1CBLDDTBsTIxv26bKI",
  authDomain: "bolao-da-copa-f5787.firebaseapp.com",
  projectId: "bolao-da-copa-f5787",
  storageBucket: "bolao-da-copa-f5787.firebasestorage.app",
  messagingSenderId: "530410273401",
  appId: "1:530410273401:web:e620a33718655c0f3f32a8"
};

let db = null;
let auth = null;
let storage = null;

try {
    if (firebaseConfig.apiKey) {
        const app = initializeApp(firebaseConfig);
        db = getFirestore(app);
        auth = getAuth(app);
        storage = getStorage(app);
        console.log("🔥 Firebase conectado!");
    } else {
        console.warn("⚠️ Firebase Config ausente.");
    }
} catch (e) {
    console.error("Erro ao iniciar Firebase:", e);
}

export { db, auth, storage };