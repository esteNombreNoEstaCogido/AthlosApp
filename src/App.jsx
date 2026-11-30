import React, { useState, useEffect, useCallback, memo, useRef, useMemo } from "react";
import { validatePassword } from "./security/passwordManager.js";
import { 
  sanitizeInput, sanitizeUrl, safeJSONParse, escapeHtml 
} from "./security/sanitization.js";
import {
  safeParseSerries,
  validateWorkoutLogData as validateLogAJV
} from "./security/validationSchemas.js";
import { AthlosSplashScreen } from "./components/SplashScreen.jsx";
import { ClientHeaderCard } from "./components/ClientHeaderCard.jsx";
import { WeeklyProgress } from "./components/WeeklyProgress.jsx";
import { motion, useReducedMotion } from "framer-motion";
import { ClientQuestionnaire } from "./components/ClientQuestionnaire.jsx";
import { QuestionnaireAnswers } from "./components/QuestionnaireAnswers.jsx";
import { ColorPalettePicker } from "./components/ColorPalettePicker.jsx";
import { BackButtonExitHandler } from "./components/BackButtonExitHandler.jsx";
import { Toast, useToast } from "./components/Toast.jsx";
import { AdminMotivationalManager } from "./components/AdminMotivationalManager.jsx";
import { WorkoutTemplateLibrary } from "./components/WorkoutTemplateLibrary.jsx";
import { ClientRoutineCopier } from "./components/ClientRoutineCopier.jsx";
import { ExerciseImageManager } from "./components/ExerciseImageManager.jsx";
import { ProgressTracker } from "./components/ProgressTracker.jsx";
import { WorkoutAchievements } from "./components/WorkoutAchievements.jsx";
import { PhotoComparator } from "./components/PhotoComparator.jsx";
import { AdminExerciseFeedbackInbox, ClientExerciseFeedback } from "./components/ExerciseFeedback.jsx";
import { COLOR_PALETTES, getPaletteById } from "./utils/colorPalettes.js";
import { parseWorkoutLogDate as parseDateLog, toLocalDateKey, buildMonthCalendarDays, getWeeklyGoalProgress, getTrainingDateKeys, recordTrainingDay } from "./utils/workoutCalendar.js";
import { appendExerciseToWorkoutDay, removeExerciseFromWorkoutDay, setExerciseSuperset } from "./utils/workoutExercises.js";
import { getLatestWeightProgress } from "./utils/workoutProgress.js";
import { parseWorkoutSetInput } from "./utils/workoutLogInput.js";
import { getWorkoutAchievementAtCount } from "./utils/workoutAchievements.js";
import { cloneWorkoutDays } from "./utils/workoutTemplates.js";
import html2pdf from "html2pdf.js/dist/html2pdf.bundle.min.js";
// Importaciones de Firebase
import { initializeApp } from "firebase/app";
import {
  getAuth, onAuthStateChanged, setPersistence, browserLocalPersistence,
  browserSessionPersistence, signInWithEmailAndPassword, signInWithCustomToken,
  signOut, EmailAuthProvider, reauthenticateWithCredential, updatePassword
} from "firebase/auth";
import { getFunctions, httpsCallable } from "firebase/functions";
import { getStorage, ref as storageRef, uploadString, uploadBytes, getDownloadURL, deleteObject } from "firebase/storage";
import { 
  initializeFirestore, persistentLocalCache, persistentSingleTabManager,
  getFirestore, doc, setDoc, getDoc, getDocs, collection, onSnapshot,
  enableNetwork 
} from "firebase/firestore";
import {
  Dumbbell, Flame, Info, ChevronRight, ArrowLeft, User, Heart, Youtube, 
  PlusCircle, History, Trash2, Clock, MessageSquareHeart, X, Zap, Users, 
  Settings, Plus, Edit3, TrendingUp, Trophy, Crown, LayoutDashboard, ChevronLeft, ChevronDown, ChevronUp,
  PlayCircle, Calculator, Brain, Loader2, LogOut, Key, CheckCircle2, Sparkles,
  Camera, Eye, Download, TrendingDown, Scale, Image, RefreshCw, Database,
  Swords, Target, Shield, Bike, Footprints, Mountain, Timer, Activity,
  HeartPulse, GripVertical, Search, CalendarDays, LayoutGrid, List, BookOpen
} from "lucide-react";

// Iconos predefinidos para días de entrenamiento (admin puede elegir)
const DAY_ICON_OPTIONS = [
  { id: "dumbbell", label: "Mancuerna", icon: Dumbbell },
  { id: "flame", label: "Fuego", icon: Flame },
  { id: "zap", label: "Rayo", icon: Zap },
  { id: "trophy", label: "Trofeo", icon: Trophy },
  { id: "crown", label: "Corona", icon: Crown },
  { id: "target", label: "Diana", icon: Target },
  { id: "swords", label: "Espadas", icon: Swords },
  { id: "shield", label: "Escudo", icon: Shield },
  { id: "heart", label: "Corazón", icon: Heart },
  { id: "heartpulse", label: "Pulso", icon: HeartPulse },
  { id: "brain", label: "Cerebro", icon: Brain },
  { id: "bike", label: "Bici", icon: Bike },
  { id: "footprints", label: "Pasos", icon: Footprints },
  { id: "mountain", label: "Montaña", icon: Mountain },
  { id: "timer", label: "Cronómetro", icon: Timer },
  { id: "activity", label: "Actividad", icon: Activity },
  { id: "sparkles", label: "Estrellas", icon: Sparkles },
  { id: "calculator", label: "Calculadora", icon: Calculator },
];

const getDayIcon = (iconId) => {
  const found = DAY_ICON_OPTIONS.find(o => o.id === iconId);
  return found ? found.icon : Dumbbell;
};

// ==========================================
// CONFIGURACIÓN FIREBASE
// ==========================================
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || `${import.meta.env.VITE_FIREBASE_PROJECT_ID}.firebaseapp.com`,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || `${import.meta.env.VITE_FIREBASE_PROJECT_ID}.firebasestorage.app`,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

const APP_VERSION = "2.5.0";
const COLLECTION_NAME = "athlos_clients";
const ADMIN_FOLLOWUPS_COLLECTION = "athlos_admin_followups";
const PASSWORD_RECOVERY_COLLECTION = "athlos_password_recovery";
const __DEV__ = import.meta.env.MODE === 'development';
const log = (...args) => { if (__DEV__) console.log(...args); };
const warn = (...args) => { if (__DEV__) console.warn(...args); };
const err = (...args) => { console.error(...args); };

const compressImageFile = (file, maxDimension, quality) => new Promise((resolve, reject) => {
  const sourceUrl = URL.createObjectURL(file);
  const image = new window.Image();
  const releaseSource = () => URL.revokeObjectURL(sourceUrl);

  image.onload = () => {
    releaseSource();
    try {
      const ratio = Math.min(maxDimension / Math.max(image.width, image.height), 1);
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.width * ratio));
      canvas.height = Math.max(1, Math.round(image.height * ratio));
      const context = canvas.getContext('2d');
      if (!context) throw new Error('No se pudo procesar la imagen.');
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('No se pudo comprimir la imagen.')), 'image/jpeg', quality);
    } catch (imageError) {
      reject(imageError);
    }
  };
  image.onerror = () => {
    releaseSource();
    reject(new Error('No se pudo leer la imagen seleccionada.'));
  };
  image.src = sourceUrl;
});

let app, db_cloud, firebaseAuth, firebaseFunctions, firebaseStorage;
try {
  app = initializeApp(firebaseConfig);
  firebaseAuth = getAuth(app);
  firebaseFunctions = getFunctions(app);
  firebaseStorage = getStorage(app);
  // Usar persistentSingleTabManager (compatible con Android WebView)
  // persistentMultipleTabManager usa BroadcastChannel que no existe en WebViews
  try {
    db_cloud = initializeFirestore(app, {
      localCache: persistentLocalCache({ tabManager: persistentSingleTabManager({ forceOwnership: true }) })
    });
    log("✅ Firestore offline persistence enabled (singleTab)");
  } catch (persistErr) {
    warn("⚠️ Persistence init failed, trying without cache config:", persistErr.message);
    try {
      db_cloud = getFirestore(app);
      log("✅ Firestore initialized (memory cache)");
    } catch (fallbackErr) {
      err("❌ Firestore fallback also failed:", fallbackErr.message);
    }
  }
} catch (e) {
  err("Firebase init failed:", e.message);
}
if (!db_cloud) {
  err("⛔ Firestore not initialized — app will run in offline-only mode");
}

// Constantes de configuración
const LOGIN_MAX_ATTEMPTS = 5;
const LOGIN_LOCKOUT_BASE_MS = 5 * 60 * 1000; // 5 minutos base
const MAX_LOG_ENTRIES = 15;
const AUTH_EMAIL_DOMAIN = "@athlos.app";

// ==========================================
// UTILIDADES BLINDADAS
// ==========================================
// ✅ sanitizeInput, sanitizeUrl imported from src/security/sanitization.js
// Uses HTML entity escaping for XSS prevention
// Blocks data: URIs in URLs (prevents XSS via data URLs)

const callGeminiAPI = async (prompt) => {
  const geminiKey = import.meta.env.VITE_GEMINI_KEY;
  if (!geminiKey || geminiKey === "tu_api_key_aqui") {
    warn("⚠️ Gemini API key no configurada");
    return "Coach AI en descanso. ¡Sigue así! 💪";
  }
  try {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-09-2025:generateContent?key=${geminiKey}`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
    });
    const data = await response.json();
    return data.candidates?.[0]?.content?.parts?.[0]?.text || "Coach AI en descanso. ¡Sigue así! 💪";
  } catch { return "Coach AI en descanso. ¡Sigue así! 💪"; }
};

// ==========================================
// SEGURIDAD & UTILITIES
// ==========================================
// Password policy validation only; Firebase Authentication handles credentials.

const generatePDFReport = async (client, days = []) => {
  const esc = escapeHtml;
  const safeClient = client || {};
  const safeDays = Array.isArray(days) ? days : [];
  const rows = safeDays.flatMap((day, dayIdx) => (Array.isArray(day.exercises) ? day.exercises : []).map((ex, exIdx) => ({
    day: String(day.title || `Día ${dayIdx + 1}`),
    focus: String(day.focus || 'General'),
    exercise: String(ex.name || `Ejercicio ${exIdx + 1}`),
    series: String(ex.s || 3),
    reps: String(ex.r || '12'),
    tip: String(ex.tip || '—')
  })));

  const html = `
    <div style="font-family: 'Segoe UI', Arial, sans-serif; padding: 24px; background: #ffffff; color: #111111;">
      <div style="text-align: center; margin-bottom: 20px; padding-bottom: 12px; border-bottom: 3px solid #f59e0b;">
        <h1 style="margin: 0 0 4px 0; font-size: 22px; letter-spacing: 2px;">ATHLOS</h1>
        <p style="margin: 0; font-size: 10px; color: #999999; text-transform: uppercase; letter-spacing: 3px;">Plan de Entrenamiento Personal</p>
      </div>
      <div style="background: #fafafa; border: 1px solid #eeeeee; border-radius: 10px; padding: 12px 14px; margin-bottom: 16px;">
        <table style="width: 100%; border-collapse: collapse;">
          <tr>
            <td style="padding: 3px 0;"><strong>Cliente:</strong> ${esc(String(safeClient.name || 'Cliente'))}</td>
            <td style="padding: 3px 0; text-align: right;"><strong>Fecha:</strong> ${esc(new Date().toLocaleDateString('es-ES', { day: '2-digit', month: 'long', year: 'numeric' }))}</td>
          </tr>
          <tr>
            <td style="padding: 3px 0;"><strong>Programa:</strong> ${esc(String(safeClient.subtitle || 'General'))}</td>
            <td style="padding: 3px 0; text-align: right;"><strong>Días:</strong> ${esc(String(safeDays.length))}</td>
          </tr>
        </table>
      </div>
      <div style="margin-bottom: 16px;">
        <h2 style="margin: 0 0 8px 0; font-size: 14px; color: #111111;">Tabla del cliente</h2>
        <table style="width: 100%; border-collapse: collapse; font-size: 10px; border: 1px solid #e5e5e5;">
          <thead>
            <tr style="background: #f9f9f9;">
              <th style="padding: 6px 8px; text-align: left; border-bottom: 1px solid #eeeeee;">Día</th>
              <th style="padding: 6px 8px; text-align: left; border-bottom: 1px solid #eeeeee;">Ejercicio</th>
              <th style="padding: 6px 8px; text-align: center; border-bottom: 1px solid #eeeeee;">Series</th>
              <th style="padding: 6px 8px; text-align: center; border-bottom: 1px solid #eeeeee;">Reps</th>
              <th style="padding: 6px 8px; text-align: left; border-bottom: 1px solid #eeeeee;">Consejo</th>
            </tr>
          </thead>
          <tbody>
            ${rows.length ? rows.map((row) => `
              <tr style="border-bottom: 1px solid #f0f0f0;">
                <td style="padding: 6px 8px; vertical-align: top;"><div>${esc(row.day)}</div><div style="font-size: 9px; color: #999999;">${esc(row.focus)}</div></td>
                <td style="padding: 6px 8px; vertical-align: top;">${esc(row.exercise)}</td>
                <td style="padding: 6px 8px; text-align: center; vertical-align: top; color: #f59e0b; font-weight: 700;">${esc(row.series)}</td>
                <td style="padding: 6px 8px; text-align: center; vertical-align: top;">${esc(row.reps)}</td>
                <td style="padding: 6px 8px; vertical-align: top; color: #666666;">${esc(row.tip)}</td>
              </tr>
            `).join('') : '<tr><td colspan="5" style="padding: 8px; color: #999999;">No hay datos para exportar.</td></tr>'}
          </tbody>
        </table>
      </div>
      <div style="margin-top: 18px; padding: 12px 14px; background: #fffbeb; border: 1px solid #fde68a; border-radius: 10px; page-break-inside: avoid;">
        <p style="margin: 0; font-size: 10px; color: #92400e;"><strong>💡 Consejo del Coach:</strong> ${esc(String(safeClient.advice || 'Mantén la consistencia y disfruta el proceso.'))}</p>
      </div>
    </div>
  `;

  const opt = {
    margin: [8, 8, 8, 8],
    filename: `${String(safeClient.name || 'cliente').replace(/[<>:"/\\|?*\x00-\x1f]/g, '').trim().replace(/\s+/g, '_') || 'cliente'}_Plan_Entrenamiento_${new Date().toISOString().split('T')[0]}.pdf`,
    image: { type: 'jpeg', quality: 0.95 },
    html2canvas: { scale: 2, useCORS: true, allowTaint: true, logging: false },
    jsPDF: { orientation: 'portrait', unit: 'mm', format: 'a4' },
    pagebreak: { mode: ['avoid-all', 'css', 'legacy'] }
  };

  const container = document.createElement('div');
  container.innerHTML = html;
  container.style.width = '194mm';

  try {
    await html2pdf().set(opt).from(container).save(opt.filename);
  } catch (e) {
    console.error('Error generating PDF:', e);
    throw new Error('No se pudo generar o descargar el PDF.');
  }
};

// ==========================================
// DATOS INICIALES - EJERCICIOS
// ==========================================
const GRUPOS_MUSCULARES = ['Pecho', 'Espalda', 'Hombros', 'Brazos', 'Piernas', 'Glúteo', 'Core', 'Cuádriceps', 'Isquios', 'Cardio', 'Movilidad'];
const GRUPO_EMOJI = { Pecho: '🫁', Espalda: '🔙', Hombros: '🏋️', Brazos: '💪', Piernas: '🦵', 'Glúteo': '🍑', Core: '🎯', 'Cuádriceps': '🦿', Isquios: '🦵', Cardio: '❤️‍🔥', Movilidad: '🧘' };

const EJERCICIOS_PREDEFINIDOS = [
  // PECHO
  { name: "Press de Banca", mus: "Pecho", img: "https://images.unsplash.com/photo-1571019614242-c5c5dee9f50b?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=press+de+banca" },
  { name: "Flexiones", mus: "Pecho", img: "https://images.unsplash.com/photo-1608805622529-4f3cec3d7c5a?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=flexiones+perfectas" },
  { name: "Cruce de Poleas", mus: "Pecho", img: "https://images.unsplash.com/photo-1590239926044-23927693630f?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=cruce+poleas" },
  { name: "Floor Press (Suelo)", mus: "Pecho", img: "https://images.unsplash.com/photo-1571019613454-1cb2f99b2d8b?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=floor+press" },
  { name: "Press Inclinado", mus: "Pecho", img: "https://images.unsplash.com/photo-1534438327276-14e5300c3a48?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=press+inclinado" },
  { name: "Press Declinado", mus: "Pecho", img: "https://images.unsplash.com/photo-1571019614242-c5c5dee9f50b?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=press+declinado" },
  { name: "Aperturas con Mancuernas", mus: "Pecho", img: "https://images.unsplash.com/photo-1590239926044-23927693630f?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=aperturas+mancuernas+pecho" },
  { name: "Aperturas en Peck Deck", mus: "Pecho", img: "https://images.unsplash.com/photo-1590239926044-23927693630f?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=aperturas+peck+deck" },
  { name: "Press con Mancuernas", mus: "Pecho", img: "https://images.unsplash.com/photo-1534438327276-14e5300c3a48?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=press+mancuernas+pecho" },
  { name: "Press Convergente en Máquina", mus: "Pecho", img: "https://images.unsplash.com/photo-1571019613454-1cb2f99b2d8b?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=press+convergente+maquina+pecho" },
  { name: "Dips (Fondos en Paralelas)", mus: "Pecho", img: "https://images.unsplash.com/photo-1571019613454-1cb2f99b2d8b?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=fondos+paralelas+pecho" },
  
  // ESPALDA
  { name: "Remo", mus: "Espalda", img: "https://images.unsplash.com/photo-1574519338703-46cc396c01db?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=remo+tecnica" },
  { name: "Remo con goma", mus: "Espalda", img: "https://images.unsplash.com/photo-1551958219-acbc608c6377?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=remo+banda+elastica" },
  { name: "Dominadas", mus: "Espalda", img: "https://images.unsplash.com/photo-1597124514420-c6391dd34e97?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=dominadas+tecnica" },
  { name: "Pull-over", mus: "Espalda", img: "https://images.unsplash.com/photo-1591940742878-13aba4b7a35e?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=pullover" },
  { name: "Jalón al Pecho", mus: "Espalda", img: "https://images.unsplash.com/photo-1605296867304-46d5465a13f1?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=jalon+al+pecho" },
  { name: "Remo con Barra", mus: "Espalda", img: "https://images.unsplash.com/photo-1574519338703-46cc396c01db?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=remo+barra" },
  { name: "Remo con Mancuerna", mus: "Espalda", img: "https://images.unsplash.com/photo-1574519338703-46cc396c01db?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=remo+mancuerna+un+brazo" },
  { name: "Jalón Agarre Cerrado", mus: "Espalda", img: "https://images.unsplash.com/photo-1605296867304-46d5465a13f1?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=jalon+agarre+cerrado" },
  { name: "Remo en Polea Baja", mus: "Espalda", img: "https://images.unsplash.com/photo-1605296867304-46d5465a13f1?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=remo+polea+baja" },
  { name: "Peso Muerto Convencional", mus: "Espalda", img: "https://images.unsplash.com/photo-1633626773746-25284de532af?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=peso+muerto+convencional" },
  
  // HOMBROS
  { name: "Press Militar", mus: "Hombros", img: "https://images.unsplash.com/photo-1541534741688-6078c6bfb5c5?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=press+militar" },
  { name: "Abducción Hombro", mus: "Hombros", img: "https://images.unsplash.com/photo-1590239926044-23927693630f?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=abduccion+hombro" },
  { name: "Elevaciones Laterales", mus: "Hombros", img: "https://images.unsplash.com/photo-1530549387789-4c1017266635?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=elevaciones+laterales" },
  { name: "Face Pulls", mus: "Hombros", img: "https://images.unsplash.com/photo-1517836357463-d25dfeac3438?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=face+pulls" },
  { name: "Retracción Escapular", mus: "Hombros", img: "https://images.unsplash.com/photo-1549576528-b0f2f33aafc5?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=retraccion+escapular" },
  { name: "Pájaros (Rear Delt Fly)", mus: "Hombros", img: "https://images.unsplash.com/photo-1530549387789-4c1017266635?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=pajaros+hombro+posterior" },
  { name: "Press Arnold", mus: "Hombros", img: "https://images.unsplash.com/photo-1541534741688-6078c6bfb5c5?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=press+arnold" },
  { name: "Elevaciones Frontales", mus: "Hombros", img: "https://images.unsplash.com/photo-1530549387789-4c1017266635?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=elevaciones+frontales" },
  { name: "Encogimientos (Shrugs)", mus: "Hombros", img: "https://images.unsplash.com/photo-1517836357463-d25dfeac3438?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=encogimientos+trapecio" },
  
  // BRAZOS
  { name: "Curl de Bíceps", mus: "Brazos", img: "https://images.unsplash.com/photo-1567059884314-1812253f72c5?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=curl+biceps" },
  { name: "Extensiones Tríceps", mus: "Brazos", img: "https://images.unsplash.com/photo-1541534741688-6078c6bfb5c5?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=extensiones+triceps" },
  { name: "Curl Martillo", mus: "Brazos", img: "https://images.unsplash.com/photo-1530549387789-4c1017266635?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=curl+martillo" },
  { name: "Fondos en Banco", mus: "Brazos", img: "https://images.unsplash.com/photo-1534438327276-14e5300c3a48?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=fondos+en+banco" },
  { name: "Curl Concentrado", mus: "Brazos", img: "https://images.unsplash.com/photo-1567059884314-1812253f72c5?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=curl+concentrado" },
  { name: "Curl con Barra Z", mus: "Brazos", img: "https://images.unsplash.com/photo-1567059884314-1812253f72c5?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=curl+barra+z" },
  { name: "Press Francés", mus: "Brazos", img: "https://images.unsplash.com/photo-1541534741688-6078c6bfb5c5?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=press+frances+triceps" },
  { name: "Extensión Tríceps Polea", mus: "Brazos", img: "https://images.unsplash.com/photo-1541534741688-6078c6bfb5c5?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=extension+triceps+polea" },
  { name: "Curl Predicador", mus: "Brazos", img: "https://images.unsplash.com/photo-1567059884314-1812253f72c5?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=curl+predicador" },
  { name: "Patada de Tríceps", mus: "Brazos", img: "https://images.unsplash.com/photo-1541534741688-6078c6bfb5c5?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=patada+triceps" },
  
  // PIERNAS
  { name: "Sentadilla Normal", mus: "Piernas", img: "https://images.unsplash.com/photo-1595078519480-bc102f8aa565?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=sentadilla+tecnica" },
  { name: "Prensa de Piernas", mus: "Piernas", img: "https://images.unsplash.com/photo-1576556356529-3f0f8c9346d5?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=prensa+piernas" },
  { name: "Box Squat (Silla)", mus: "Piernas", img: "https://images.unsplash.com/photo-1534438327276-14e5300c3a48?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=box+squat" },
  { name: "Sentadilla Búlgara", mus: "Piernas", img: "https://images.unsplash.com/photo-1517836357463-d25dfeac3438?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=sentadilla+bulgara" },
  { name: "Zancada", mus: "Piernas", img: "https://images.unsplash.com/photo-1595078519480-bc102f8aa565?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=zancada" },
  { name: "Peso Muerto Sumo", mus: "Piernas", img: "https://images.unsplash.com/photo-1633626773746-25284de532af?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=peso+muerto+sumo" },
  { name: "Sentadilla Goblet", mus: "Piernas", img: "https://images.unsplash.com/photo-1534438327276-14e5300c3a48?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=sentadilla+goblet" },
  { name: "Step Up (Subida al Cajón)", mus: "Piernas", img: "https://images.unsplash.com/photo-1595078519480-bc102f8aa565?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=step+up+cajon" },
  { name: "Elevación de Gemelos", mus: "Piernas", img: "https://images.unsplash.com/photo-1576556356529-3f0f8c9346d5?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=elevacion+gemelos" },
  
  // GLÚTEO
  { name: "Hip Thrust", mus: "Glúteo", img: "https://images.unsplash.com/photo-1598103442097-8b74394b95c6?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=hip+thrust" },
  { name: "Glute Bridge", mus: "Glúteo", img: "https://images.unsplash.com/photo-1598103442097-8b74394b95c6?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=glute+bridge" },
  { name: "Patada de Glúteo", mus: "Glúteo", img: "https://images.unsplash.com/photo-1541534741688-6078c6bfb5c5?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=patada+gluteo" },
  { name: "Abducción Máquina", mus: "Glúteo", img: "https://images.unsplash.com/photo-1517836357463-d25dfeac3438?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=abduccion+gluteo" },
  { name: "Abducciones en Polea", mus: "Glúteo", img: "https://images.unsplash.com/photo-1517836357463-d25dfeac3438?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=abducciones+en+polea+gluteo" },
  { name: "Hiperextensiones", mus: "Glúteo", img: "https://images.unsplash.com/photo-1598103442097-8b74394b95c6?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=hiperextensiones+gluteo" },
  { name: "Step Up", mus: "Glúteo", img: "https://images.unsplash.com/photo-1595078519480-bc102f8aa565?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=step+up+gluteo" },
  { name: "Peso Muerto Rumano (Glúteo)", mus: "Glúteo", img: "https://images.unsplash.com/photo-1633626773746-25284de532af?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=peso+muerto+rumano+gluteo" },
  { name: "Zancada (Glúteo)", mus: "Glúteo", img: "https://images.unsplash.com/photo-1595078519480-bc102f8aa565?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=zancada+gluteo" },
  { name: "Prensa Alta", mus: "Glúteo", img: "https://images.unsplash.com/photo-1576556356529-3f0f8c9346d5?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=prensa+alta+gluteo" },
  { name: "Sentadilla Sumo", mus: "Glúteo", img: "https://images.unsplash.com/photo-1534438327276-14e5300c3a48?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=sentadilla+sumo+gluteo" },
  { name: "Kickback en Polea", mus: "Glúteo", img: "https://images.unsplash.com/photo-1541534741688-6078c6bfb5c5?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=kickback+polea+gluteo" },
  { name: "Buenos Días (Good Morning)", mus: "Glúteo", img: "https://images.unsplash.com/photo-1598103442097-8b74394b95c6?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=buenos+dias+ejercicio" },
  
  // CORE
  { name: "Plank (Plancha)", mus: "Core", img: "https://images.unsplash.com/photo-1608805755619-8d716c7ab49f?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=plank+perfecto" },
  { name: "Crunch", mus: "Core", img: "https://images.unsplash.com/photo-1571019613454-1cb2f99b2d8b?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=crunch" },
  { name: "Deadbug (Bicho Muerto)", mus: "Core", img: "https://images.unsplash.com/photo-1608805755619-8d716c7ab49f?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=deadbug" },
  { name: "Rueda Abdominal", mus: "Core", img: "https://images.unsplash.com/photo-1571019613454-1cb2f99b2d8b?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=rueda+abdominal" },
  { name: "Mountain Climbers", mus: "Core", img: "https://images.unsplash.com/photo-1608805755619-8d716c7ab49f?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=mountain+climbers" },
  { name: "Elevación de Piernas", mus: "Core", img: "https://images.unsplash.com/photo-1571019613454-1cb2f99b2d8b?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=elevacion+piernas+abdominales" },
  { name: "Pallof Press", mus: "Core", img: "https://images.unsplash.com/photo-1608805755619-8d716c7ab49f?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=pallof+press" },
  { name: "Plancha Lateral", mus: "Core", img: "https://images.unsplash.com/photo-1608805755619-8d716c7ab49f?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=plancha+lateral" },
  { name: "Russian Twist", mus: "Core", img: "https://images.unsplash.com/photo-1571019613454-1cb2f99b2d8b?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=russian+twist" },
  
  // CUÁDRICEPS
  { name: "Extensión Cuádriceps", mus: "Cuádriceps", img: "https://images.unsplash.com/photo-1584735175097-24340077ad18?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=extension+cuadriceps" },
  { name: "Leg Press", mus: "Cuádriceps", img: "https://images.unsplash.com/photo-1576556356529-3f0f8c9346d5?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=leg+press" },
  { name: "Sentadilla Frontal", mus: "Cuádriceps", img: "https://images.unsplash.com/photo-1534438327276-14e5300c3a48?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=sentadilla+frontal" },
  { name: "Hack Squat", mus: "Cuádriceps", img: "https://images.unsplash.com/photo-1576556356529-3f0f8c9346d5?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=hack+squat" },
  { name: "Sissy Squat", mus: "Cuádriceps", img: "https://images.unsplash.com/photo-1595078519480-bc102f8aa565?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=sissy+squat" },
  
  // ISQUIOS
  { name: "Peso Muerto Rumano", mus: "Isquios", img: "https://images.unsplash.com/photo-1633626773746-25284de532af?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=peso+muerto+rumano" },
  { name: "Leg Curl", mus: "Isquios", img: "https://images.unsplash.com/photo-1598971457747-9b61f4981e91?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=leg+curl" },
  { name: "Curl Femoral Sentado", mus: "Isquios", img: "https://images.unsplash.com/photo-1598971457747-9b61f4981e91?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=curl+femoral" },
  { name: "Peso Muerto con Barra", mus: "Isquios", img: "https://images.unsplash.com/photo-1633626773746-25284de532af?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=peso+muerto+barra+isquios" },
  { name: "Buenos Días con Barra", mus: "Isquios", img: "https://images.unsplash.com/photo-1598971457747-9b61f4981e91?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=good+morning+barra" },
  
  // CARDIO
  { name: "Burpees", mus: "Cardio", img: "https://images.unsplash.com/photo-1517836357463-d25dfeac3438?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=burpees+tecnica" },
  { name: "Jumping Jacks", mus: "Cardio", img: "https://images.unsplash.com/photo-1517836357463-d25dfeac3438?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=jumping+jacks" },
  { name: "Salto a Cajón (Box Jump)", mus: "Cardio", img: "https://images.unsplash.com/photo-1534438327276-14e5300c3a48?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=box+jump" },
  { name: "Sprint en Cinta", mus: "Cardio", img: "https://images.unsplash.com/photo-1576556356529-3f0f8c9346d5?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=sprint+cinta" },
  { name: "Saltar la Cuerda", mus: "Cardio", img: "https://images.unsplash.com/photo-1517836357463-d25dfeac3438?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=saltar+cuerda" },
  { name: "Remo en Máquina (Cardio)", mus: "Cardio", img: "https://images.unsplash.com/photo-1574519338703-46cc396c01db?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=remo+maquina+cardio" },
  { name: "Bicicleta Estática", mus: "Cardio", img: "https://images.unsplash.com/photo-1576556356529-3f0f8c9346d5?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=bicicleta+estatica" },
  
  // MOVILIDAD
  { name: "Cat-Cow (Gato-Camello)", mus: "Movilidad", img: "https://images.unsplash.com/photo-1544367567-0d5fccc6678d?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=cat+cow+movilidad" },
  { name: "Estiramiento de Cadera", mus: "Movilidad", img: "https://images.unsplash.com/photo-1544367567-0d5fccc6678d?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=estiramiento+cadera" },
  { name: "Rotación Torácica", mus: "Movilidad", img: "https://images.unsplash.com/photo-1544367567-0d5fccc6678d?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=rotacion+toracica" },
  { name: "Estiramiento de Hombro", mus: "Movilidad", img: "https://images.unsplash.com/photo-1544367567-0d5fccc6678d?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=estiramiento+hombro" },
  { name: "Foam Rolling", mus: "Movilidad", img: "https://images.unsplash.com/photo-1544367567-0d5fccc6678d?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=foam+rolling" },
  { name: "Sentadilla Profunda (Movilidad)", mus: "Movilidad", img: "https://images.unsplash.com/photo-1544367567-0d5fccc6678d?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=sentadilla+profunda+movilidad" },
];

const ATHLOS_FORGE_EXERCISES = [
  // CALENTAMIENTO Y ACTIVACIÓN
  { name: "Cat-Cow (Gato-Camello)", mus: "Movilidad", img: "https://images.unsplash.com/photo-1544367567-0d5fccc6678d?ixlib=rb-4.0.3&auto=format&fit=crop&w=500&q=60", yt: "https://www.youtube.com/results?search_query=cat+cow+yoga", coaching: "10 reps muy lentas" },
  { name: "Bird-Dog (Pajaro-Perro)", mus: "Core", img: "https://images.unsplash.com/photo-1609899753861-25c1a3a74324?ixlib=rb-4.0.3&auto=format&fit=crop&w=500&q=60", yt: "https://www.youtube.com/results?search_query=bird+dog+exercise", coaching: "3 series x 10 reps alternas" },
  { name: "Glute Bridge (Puente de gluteo)", mus: "Glúteo", img: "https://images.unsplash.com/photo-1598103442097-8b74394b95c6?ixlib=rb-4.0.3&auto=format&fit=crop&w=500&q=60", yt: "https://www.youtube.com/results?search_query=glute+bridge", coaching: "2 series x 12 reps (sin peso)" },
  // TABLA PRINCIPAL
  { name: "Box Squat (Silla)", mus: "Piernas", img: "https://images.unsplash.com/photo-1534438327276-14e5300c3a48?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=box+squat+form", coaching: "Bajar lento, tocar silla y subir" },
  { name: "Remo con goma", mus: "Espalda", img: "https://images.unsplash.com/photo-1574519338703-46cc396c01db?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=remo+banda+elastica", coaching: "Sentada/Pie. Juntar escapulas atras" },
  { name: "Floor Press (Suelo)", mus: "Pecho", img: "https://images.unsplash.com/photo-1571019614242-c5c5dee9f50b?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=floor+press+dumbbells", coaching: "Mancuernas. Protege hombro operado" },
  { name: "P. Muerto Rumano", mus: "Isquios", img: "https://images.unsplash.com/photo-1633626773746-25284de532af?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=peso+muerto+rumano", coaching: "Mancuernas ligeras. Espalda recta" },
  { name: "Deadbug (Bicho Muerto)", mus: "Core", img: "https://images.unsplash.com/photo-1608805755619-8d716c7ab49f?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=deadbug+core", coaching: "Espalda baja pegada al suelo" },
  // PECHO
  { name: "Press Inclinado Mancuernas", mus: "Pecho", img: "https://images.unsplash.com/photo-1534438327276-14e5300c3a48?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=press+inclinado+mancuernas", coaching: "RIR 1. Más seguro para hombro" },
  { name: "Press Pecho Máquina Convergente", mus: "Pecho", img: "https://images.unsplash.com/photo-1571019613454-1cb2f99b2d8b?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=press+maquina+pecho", coaching: "RIR 0 en última serie" },
  { name: "Cruce Poleas Pecho", mus: "Pecho", img: "https://images.unsplash.com/photo-1590239926044-23927693630f?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=cruce+poleas+pecho", coaching: "Abajo-Arriba. Máximo bombeo" },
  // ESPALDA
  { name: "Dominadas", mus: "Espalda", img: "https://images.unsplash.com/photo-1597124514420-c6391dd34e97?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=dominadas+tecnica", coaching: "Control en bajada. RIR 1" },
  { name: "Remo Polea Baja Neutro", mus: "Espalda", img: "https://images.unsplash.com/photo-1605296867304-46d5465a13f1?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=remo+polea+baja", coaching: "Contrae escápulas atrás" },
  { name: "Pull-over Polea Alta", mus: "Espalda", img: "https://images.unsplash.com/photo-1591940742878-13aba4b7a35e?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=pullover+polea", coaching: "Cuerda. Máximo estiramiento" },
  // HOMBROS
  { name: "Press Militar Sentado", mus: "Hombros", img: "https://images.unsplash.com/photo-1541534741688-6078c6bfb5c5?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=press+militar+sentado", coaching: "Espalda apoyada. Control" },
  { name: "Elevaciones Laterales", mus: "Hombros", img: "https://images.unsplash.com/photo-1590239926044-23927693630f?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=elevaciones+laterales", coaching: "Brazo atrás de espalda" },
  { name: "Face Pulls", mus: "Hombros", img: "https://images.unsplash.com/photo-1517836357463-d25dfeac3438?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=face+pulls", coaching: "Salud hombro. Squeeze posterior" },
  // BRAZOS
  { name: "Curl de Bíceps Barra Z", mus: "Brazos", img: "https://images.unsplash.com/photo-1567059884314-1812253f72c5?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=curl+barra+z", coaching: "Sin balanceos. Control" },
  { name: "Extensiones Tríceps Polea", mus: "Brazos", img: "https://images.unsplash.com/photo-1541534741688-6078c6bfb5c5?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=extensiones+triceps+polea", coaching: "Cuerda. Contracción máxima" },
  // PIERNAS
  { name: "Prensa de Piernas", mus: "Piernas", img: "https://images.unsplash.com/photo-1576556356529-3f0f8c9346d5?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=prensa+piernas", coaching: "Rango completo. Dropset final" },
  { name: "Extensión Cuádriceps", mus: "Piernas", img: "https://images.unsplash.com/photo-1584735175097-24340077ad18?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=extension+cuadriceps", coaching: "Pausa en contracción" },
  { name: "Curl Femoral Sentado", mus: "Piernas", img: "https://images.unsplash.com/photo-1591940742878-13aba4b7a35e?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=curl+femoral", coaching: "Aguanta 2s contracción" },
  // GLÚTEO
  { name: "Hip Thrust Pesado", mus: "Glúteo", img: "https://images.unsplash.com/photo-1598103442097-8b74394b95c6?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=hip+thrust", coaching: "Pausa 2s arriba. Máxima carga" },
  { name: "Abducción Máquina", mus: "Glúteo", img: "https://images.unsplash.com/photo-1517836357463-d25dfeac3438?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=abduccion+gluteo", coaching: "Rango completo. Control" },
  // CORE
  { name: "Plank (Plancha)", mus: "Core", img: "https://images.unsplash.com/photo-1608805755619-8d716c7ab49f?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=plank+perfecto", coaching: "Cuerpo recto. Glúteo contraído" },
];

const RUTINA_TAMARA_OFICIAL = [
  { id: 101, title: "DÍA 1: Glúteo Máximo & Cargas", focus: "Tensión Mecánica", warmupType: "warmupLower", icon: "flame", exercises: [
    { name: "Hip Thrust", s: 4, r: "8-10", tip: "Pausa de 2\" arriba. El ejercicio más importante.", mus: "Glúteo", img: "https://images.unsplash.com/photo-1598103442097-8b74394b95c6?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=hip+thrust+tecnica+gluteo" },
    { name: "Peso Muerto Rumano (DB)", s: 3, r: "10", tip: "Controla la bajada (3 seg). Siente el estiramiento.", mus: "Isquios", img: "https://images.unsplash.com/photo-1633626773746-25284de532af?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=peso+muerto+rumano+mancuernas" },
    { name: "Hiperextensiones", s: 3, r: "12", tip: "Barbilla al pecho, espalda alta curva para aislar glúteo.", mus: "Glúteo", img: "https://images.unsplash.com/photo-1598103442097-8b74394b95c6?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=hiperextensiones+gluteo" },
    { name: "Abducción en Máquina", s: 3, r: "15", tip: "Sin descanso o muy corto (30\"). Bombeo final.", mus: "Glúteo", img: "https://images.unsplash.com/photo-1598103442097-8b74394b95c6?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=abduccion+maquina+gluteo" }
  ]},
  { id: 102, title: "DÍA 2: Torso & Postura Anti-Oficina", focus: "Espalda & Hombros", warmupType: "warmupAthlos", icon: "shield", exercises: [
    { name: "Jalón al Pecho Agarre Neutro", s: 3, r: "12", tip: "Hombros abajo, no tires con el cuello.", mus: "Espalda", img: "https://images.unsplash.com/photo-1605296867304-46d5465a13f1?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=jalon+al+pecho+agarre+neutro" },
    { name: "Remo en Polea Baja", s: 3, r: "12", tip: "Aprieta las escápulas atrás como si sujetaras un boli.", mus: "Espalda", img: "https://images.unsplash.com/photo-1605296867304-46d5465a13f1?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=remo+polea+baja+tecnica" },
    { name: "Press Militar (DB)", s: 3, r: "12", tip: "Estabilidad de core. Fuerza para tus artes marciales.", mus: "Hombros", img: "https://images.unsplash.com/photo-1590239926044-23927693630f?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=press+militar+mancuernas+sentada" },
    { name: "Facepulls en Polea", s: 3, r: "20", tip: "Codos altos. Clave para corregir la postura.", mus: "Hombros", img: "https://images.unsplash.com/photo-1517836357463-d25dfeac3438?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=face+pulls+polea+tecnica" }
  ]},
  { id: 103, title: "DÍA 3: Glúteo Unilateral & Estabilidad", focus: "Asimetrías & Firmeza", warmupType: "warmupLower", icon: "target", exercises: [
    { name: "Zancada Búlgara", s: 3, r: "10", tip: "Torso inclinado adelante. Rodilla estable.", mus: "Glúteo", img: "https://images.unsplash.com/photo-1574680178050-55c6a6a96e0a?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=zancada+bulgara+gluteo" },
    { name: "Step-Up (Subida cajón)", s: 3, r: "12", tip: "No te impulses con el pie de abajo. Control en la bajada.", mus: "Glúteo", img: "https://images.unsplash.com/photo-1595910519046-61622f7a19cd?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=step+up+cajon+gluteo" },
    { name: "Curl Femoral Sentado", s: 3, r: "15", tip: "Aprieta fuerte abajo.", mus: "Isquios", img: "https://images.unsplash.com/photo-1584735175097-24340077ad18?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=curl+femoral+sentado" },
    { name: "Patada de Glúteo (Polea)", s: 3, r: "15", tip: "Mantén el abdomen duro. No arquees la espalda.", mus: "Glúteo", img: "https://images.unsplash.com/photo-1598103442097-8b74394b95c6?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=patada+gluteo+polea" }
  ]},
  { id: 104, title: "DÍA 4: Power Leg & Core", focus: "Fuerza & Faja Abdominal", warmupType: "warmupAthlos", icon: "zap", exercises: [
    { name: "Prensa Pies Altos", s: 3, r: "8-10", tip: "Pies arriba para más glúteo. O sentadilla.", mus: "Piernas", img: "https://images.unsplash.com/photo-1534438327276-14e5300c3a48?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=prensa+pies+altos+gluteo" },
    { name: "Hiperextensiones", s: 3, r: "12", tip: "Foco total en la mordida del glúteo.", mus: "Glúteo", img: "https://images.unsplash.com/photo-1598103442097-8b74394b95c6?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=hiperextensiones+gluteo" },
    { name: "Elevación de Piernas", s: 3, r: "12-15", tip: "En banco o colgada. Controla que no haya balanceo.", mus: "Core", img: "https://images.unsplash.com/photo-1571019613454-1cb2f99b2d8b?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=elevacion+de+piernas+abdominales" },
    { name: "Rueda Abdominal", s: 3, r: "10-12", tip: "Mantén la espalda protegida (no la hundas).", mus: "Core", img: "https://images.unsplash.com/photo-1571019613454-1cb2f99b2d8b?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=rueda+abdominal+tecnica" },
    { name: "Plancha (Plank)", s: 3, r: "60s", tip: "Máxima tensión global.", mus: "Core", img: "https://images.unsplash.com/photo-1608805755619-8d716c7ab49f?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=plancha+abdominal+tecnica" }
  ]}
];

const INITIAL_DB = {
  entrenador: { username: "coach", name: "Coach Jhon", color: "from-zinc-800 to-zinc-900", subtitle: "Panel de Control", advice: "Calidad técnica.", logs: {}, notes: [], templates: [{ id: "tmpl_tamara", name: "Plantilla Tamara", days: RUTINA_TAMARA_OFICIAL }], workoutData: { days: [] } },
  tamara: { username: "tamara", name: "Tamara", color: "from-blue-600 to-indigo-500", subtitle: "Plan Recomposición: Hipertrofia Glúteo + Salud Lumbar", advice: "Si las 10 reps salen fáciles, sube el peso. Cada hora sentada levántate 30s a estirar psoas. Proteína: 1.8-2g por kilo. Los días de estrés busca calidad, no récords.", logs: {}, notes: [], workoutData: { days: RUTINA_TAMARA_OFICIAL } },
  pivon: { username: "pivon", name: "Novia Pivón", color: "from-pink-500 to-rose-400", subtitle: "Glúteos de acero y espalda sana", advice: "Técnica perfecta por tu escoliosis.", logs: {}, notes: [], workoutData: { days: [
    { id: 201, title: "Día 1: Glúteos e Isquios", focus: "Fuerza", warmupType: "warmupLower", isCircuit: false, exercises: [
      { name: "Hip Thrust", s: 4, r: "6-8", tip: "Bajada 3s.", mus: "Glúteo", img: "https://images.unsplash.com/photo-1590239926044-23927693630f?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=tecnica+hip+thrust" },
      { name: "Peso Muerto Rumano", s: 3, r: "10-12", tip: "Barra pegada.", mus: "Isquios", img: "https://images.unsplash.com/photo-1594737625785-a2bad9931c60?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=peso+muerto+rumano" },
      { name: "Abducción en Polea", s: 3, r: "15", tip: "Torso inclinado.", mus: "Glúteo", img: "https://images.unsplash.com/photo-1541534741688-6078c6bfb5c5?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=abduccion+polea" },
      { name: "Curl Femoral", s: 3, r: "12", tip: "Espalda estable.", mus: "Isquios", img: "https://images.unsplash.com/photo-1591940742878-13aba4b7a35e?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=curl+femoral" }
    ]},
    { id: 202, title: "Día 2: Espalda y Core", focus: "Postura", warmupType: "warmupUpper", isCircuit: false, exercises: [
      { name: "Jalón Pecho Neutro", s: 3, r: "6-8", tip: "Hacia ombligo.", mus: "Dorsal", img: "https://images.unsplash.com/photo-1591940742878-13aba4b7a35e?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=jalon+pecho+neutro" },
      { name: "Remo Polea Baja", s: 3, r: "12", tip: "Control escapular.", mus: "Espalda", img: "https://images.unsplash.com/photo-1605296867304-46d5465a13f1?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=remo+polea+baja" },
      { name: "Facepulls", s: 3, r: "15", tip: "Salud hombro.", mus: "Hombro", img: "https://images.unsplash.com/photo-1517836357463-d25dfeac3438?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=facepull+polea" },
      { name: "Deadbug", s: 3, r: "1 min", tip: "Lumbar al suelo.", mus: "Core", img: "https://images.unsplash.com/photo-1571019613454-1cb2f99b2d8b?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=deadbug" }
    ]},
    { id: 203, title: "Día 3: Glúteo Unilateral", focus: "Hipertrofia", warmupType: "warmupLower", isCircuit: false, exercises: [
      { name: "Zancada Búlgara", s: 3, r: "10", tip: "Torso adelante.", mus: "Glúteo", img: "https://images.unsplash.com/photo-1517836357463-d25dfeac3438?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=zancada+bulgara" },
      { name: "Prensa (Pies altos)", s: 3, r: "12", tip: "Con talones.", mus: "Piernas", img: "https://images.unsplash.com/photo-1517836357463-d25dfeac3438?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=prensa+pies+altos" },
      { name: "Extensión Cuádriceps", s: 3, r: "10 Fallo", tip: "Stop arriba.", mus: "Cuádriceps", img: "https://images.unsplash.com/photo-1574673139055-520448d31705?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=extension+cuadriceps" },
      { name: "Step-Up (Cajón)", s: 3, r: "10", tip: "Sin impulso.", mus: "Glúteo", img: "https://images.unsplash.com/photo-1597452485669-2c7bb5fef90d?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=step+up+gluteo" },
      { name: "Patada Glúteo Polea", s: 3, r: "15", tip: "Bombeo final.", mus: "Glúteo", img: "https://images.unsplash.com/photo-1541534741688-6078c6bfb5c5?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=patada+gluteo" }
    ]},
    { id: 204, title: "Día 4: Tren Superior", focus: "Estabilidad", warmupType: "warmupUpper", isCircuit: false, exercises: [
      { name: "Press Militar Sentado", s: 3, r: "12", tip: "Espalda neutra.", mus: "Hombros", img: "https://images.unsplash.com/photo-1541534741688-6078c6bfb5c5?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=press+militar+sentado" },
      { name: "Press Pecho Máquina", s: 3, r: "12", tip: "Control total.", mus: "Pecho", img: "https://images.unsplash.com/photo-1605296867304-46d5465a13f1?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=press+pecho+maquina" },
      { name: "Monster Walk", s: 3, r: "20", tip: "Con banda.", mus: "Glúteo", img: "https://images.unsplash.com/photo-1517836357463-d25dfeac3438?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=monster+walk" }
    ]}
  ]} },
  sebas: { username: "sebas", name: "Sebas Coach", color: "from-blue-600 to-indigo-500", subtitle: "Nuevo Plan", advice: "A darlo todo.", logs: {}, notes: [], workoutData: { days: [
    { id: 11, title: "LUNES: PUSH", focus: "Pectoral Superior + Tríceps", warmupType: "warmupUpper", isCircuit: false, exercises: [
      { name: "Press Inclinado Mancuernas", s: 3, r: "8-10", tip: "RIR 1. Más seguro para el hombro.", mus: "Pecho Sup", img: "https://images.unsplash.com/photo-1534438327276-14e5300c3a48?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=press+inclinado+mancuernas+tecnica" },
      { name: "Press Pecho Máquina Convergente", s: 3, r: "10-12", tip: "RIR 0 en la última serie.", mus: "Pecho", img: "https://images.unsplash.com/photo-1571019613454-1cb2f99b2d8b?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=press+maquina+convergente+pecho" },
      { name: "Cruce Poleas (Abajo-Arriba)", s: 3, r: "15", tip: "Clave para 'cerrar' el pecho por arriba.", mus: "Pecho Sup", img: "https://images.unsplash.com/photo-1590239926044-23927693630f?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=cruce+poleas+ascendente" },
      { name: "Extensiones Tríceps Polea", s: 3, r: "12-15", tip: "Cuerda. Superserie con fondos.", mus: "Tríceps", img: "https://images.unsplash.com/photo-1541534741688-6078c6bfb5c5?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=extensiones+triceps+polea+cuerda" }
    ]},
    { id: 12, title: "MARTES: PULL", focus: "Espalda + Bíceps", warmupType: "warmupUpper", isCircuit: false, exercises: [
      { name: "Dominadas", s: 3, r: "Fallo", tip: "RIR 1. Controla el descenso.", mus: "Espalda", img: "https://images.unsplash.com/photo-1598971639058-aba3c72e9c73?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=tecnica+dominadas+espalda" },
      { name: "Remo Polea Baja (Neutro)", s: 3, r: "10", tip: "Aprieta escápulas al final.", mus: "Espalda Media", img: "https://images.unsplash.com/photo-1605296867304-46d5465a13f1?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=remo+polea+baja+neutro" },
      { name: "Pull-over Polea Alta", s: 3, r: "15", tip: "Cuerda. Máximo estiramiento.", mus: "Dorsal", img: "https://images.unsplash.com/photo-1591940742878-13aba4b7a35e?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=pullover+polea+alta+cuerda" },
      { name: "Facepulls", s: 3, r: "20", tip: "Crucial para postura y hombro.", mus: "Hombro Post", img: "https://images.unsplash.com/photo-1517836357463-d25dfeac3438?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=facepull+tecnica" },
      { name: "Curl Barra Z", s: 3, r: "12", tip: "Sin balanceos.", mus: "Bíceps", img: "https://images.unsplash.com/photo-1590239926044-23927693630f?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=curl+barra+z" }
    ]},
    { id: 13, title: "MIÉRCOLES: LEGS", focus: "Pierna Completa", warmupType: "warmupLower", isCircuit: false, exercises: [
      { name: "Prensa de Piernas", s: 4, r: "12-15", tip: "Dropset al fallo en la última.", mus: "Piernas", img: "https://images.unsplash.com/photo-1517836357463-d25dfeac3438?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=prensa+piernas+tecnica" },
      { name: "Extensiones Cuádriceps", s: 3, r: "10+10", tip: "10 lentas + 10 explosivas.", mus: "Cuádriceps", img: "https://images.unsplash.com/photo-1574673139055-520448d31705?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=extensiones+cuadriceps" },
      { name: "Curl Femoral Sentado", s: 3, r: "12", tip: "Aguanta 2s contracción.", mus: "Isquios", img: "https://images.unsplash.com/photo-1591940742878-13aba4b7a35e?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=curl+femoral+sentado" },
      { name: "Gemelo en Prensa", s: 4, r: "15", tip: "Estira 2s abajo.", mus: "Gemelos", img: "https://images.unsplash.com/photo-1534438327276-14e5300c3a48?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=gemelo+prensa" }
    ]},
    { id: 14, title: "JUEVES: PUSH B", focus: "Hombro + Pecho Sup", warmupType: "warmupUpper", isCircuit: false, exercises: [
      { name: "Press Militar Mancuernas", s: 3, r: "8-10", tip: "Sentado, espalda apoyada.", mus: "Hombros", img: "https://images.unsplash.com/photo-1541534741688-6078c6bfb5c5?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=press+militar+sentado+mancuernas" },
      { name: "Elevaciones Laterales Polea", s: 4, r: "15", tip: "Brazo por detrás de espalda.", mus: "Hombro Lat", img: "https://images.unsplash.com/photo-1590239926044-23927693630f?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=elevaciones+laterales+polea+detras" },
      { name: "Press Inclinado Multipower", s: 3, r: "12", tip: "Controla la bajada lenta.", mus: "Pecho Sup", img: "https://images.unsplash.com/photo-1571019613454-1cb2f99b2d8b?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=press+inclinado+multipower" },
      { name: "Cruces en Polea Media", s: 3, r: "15", tip: "Máximo bombeo.", mus: "Pecho", img: "https://images.unsplash.com/photo-1534438327276-14e5300c3a48?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=cruce+poleas+pecho+medio" }
    ]},
    { id: 15, title: "VIERNES: PULL B", focus: "Espalda + Abdomen", warmupType: "warmupUpper", isCircuit: false, exercises: [
      { name: "Jalón al Pecho", s: 3, r: "10-12", tip: "Agarre ancho.", mus: "Dorsales", img: "https://images.unsplash.com/photo-1591940742878-13aba4b7a35e?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=jalon+al+pecho+ancho" },
      { name: "Remo Mancuerna", s: 3, r: "12", tip: "A una mano.", mus: "Espalda", img: "https://images.unsplash.com/photo-1605296867304-46d5465a13f1?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=remo+mancuerna+una+mano" },
      { name: "Remo al Cuello Polea", s: 3, r: "15", tip: "Agarre ancho.", mus: "Hombro", img: "https://images.unsplash.com/photo-1517836357463-d25dfeac3438?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=remo+al+cuello+polea+ancho" },
      { name: "Rueda Abdominal", s: 4, r: "Fallo", tip: "Control lumbar.", mus: "Abdomen", img: "https://images.unsplash.com/photo-1571019613454-1cb2f99b2d8b?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=rueda+abdominal+tecnica" }
    ]}
  ]} },
  sebas2: { username: "sebas2", name: "Sebas 2", color: "from-cyan-600 to-blue-500", subtitle: "Strength", advice: "Sé consistente.", logs: {}, notes: [], workoutData: { days: [
    { id: 404, title: "Lower Strength", focus: "Fuerza", warmupType: "warmupLower", exercises: [
      { name: "Sentadilla Pesada", s: 5, r: "5", tip: "Máxima carga.", mus: "Glúteo", img: "https://images.unsplash.com/photo-1534438327276-14e5300c3a48?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/watch?v=yjhz0VwpJ8E" },
      { name: "Peso Muerto", s: 3, r: "5", tip: "Carga máxima.", mus: "Espalda", img: "https://images.unsplash.com/photo-1574680178050-55c6a6a96e0a?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/watch?v=op9kVnSso6Q" }
    ]}
  ]} },
  claudia: { username: "claudia", name: "Claudia", color: "from-rose-600 to-pink-500", subtitle: "Plan Completo 4 Días", advice: "Baja controlada, subida explosiva. Sé constante y disfruta el proceso.", logs: {}, notes: [], workoutData: { days: [
    { id: 405, title: "DÍA 1: Inferior A (Empuje/Máximo)", focus: "Piernas & Glúteo", warmupType: "warmupLower", icon: "dumbbell", exercises: [
      { name: "Hip Thrust", s: 3, r: "8", tip: "Pausa 2\" arriba", mus: "Glúteo", img: "https://images.unsplash.com/photo-1598103442097-8b74394b95c6?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=hip+thrust+tecnica" },
      { name: "Prensa Pies Altos", s: 3, r: "10", tip: "Empuje talones. Superserie con gemelo en prensa al fallo", mus: "Piernas", img: "https://images.unsplash.com/photo-1534438327276-14e5300c3a48?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=prensa+pies+altos", superset: true },
      { name: "Gemelo en Prensa", s: 3, r: "Fallo", tip: "Superserie con prensa pies altos", mus: "Piernas", img: "https://images.unsplash.com/photo-1534438327276-14e5300c3a48?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=gemelo+en+prensa" },
      { name: "RDL Mancuernas", s: 3, r: "10", tip: "Espalda neutra", mus: "Isquios", img: "https://images.unsplash.com/photo-1633626773746-25284de532af?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=rdl+mancuernas+tecnica" },
      { name: "Zancada Búlgara", s: 3, r: "12", tip: "Torso inclinado, aguantar 1s abajo", mus: "Piernas", img: "https://images.unsplash.com/photo-1574680178050-55c6a6a96e0a?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=zancada+bulgara+tecnica" }
    ]},
    { id: 406, title: "DÍA 2: Superior A (Tracción/Postura)", focus: "Espalda & Core", warmupType: "warmupAthlos", icon: "shield", exercises: [
      { name: "Jalón al Pecho Agarre Neutro", s: 3, r: "Fallo", tip: "Bajar con codos", mus: "Espalda", img: "https://images.unsplash.com/photo-1605296867304-46d5465a13f1?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=jalon+al+pecho+agarre+neutro" },
      { name: "Remo Polea Baja", s: 3, r: "10", tip: "Juntar escápulas", mus: "Espalda", img: "https://images.unsplash.com/photo-1605296867304-46d5465a13f1?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=remo+polea+baja+tecnica" },
      { name: "Facepulls", s: 3, r: "15", tip: "Codos altos", mus: "Hombros", img: "https://images.unsplash.com/photo-1517836357463-d25dfeac3438?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=face+pulls+tecnica" },
      { name: "Crunch en Máquina", s: 4, r: "Fallo", tip: "Espalda pegada. Si duele espalda: plancha abdominal", mus: "Core", img: "https://images.unsplash.com/photo-1571019613454-1cb2f99b2d8b?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=crunch+maquina+abdominal" }
    ]},
    { id: 407, title: "DÍA 3: Inferior B (Tracción/Medio)", focus: "Piernas & Glúteo", warmupType: "warmupLower", icon: "flame", exercises: [
      { name: "Peso Muerto Sumo DB", s: 3, r: "8", tip: "Pies anchos", mus: "Piernas", img: "https://images.unsplash.com/photo-1574680178050-55c6a6a96e0a?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=peso+muerto+sumo+mancuerna" },
      { name: "Curl Femoral", s: 3, r: "10+10", tip: "10 controladas + 10 explosivas. Control excéntrico", mus: "Isquios", img: "https://images.unsplash.com/photo-1584735175097-24340077ad18?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=curl+femoral+maquina" },
      { name: "Hiperextensiones", s: 3, r: "10", tip: "Foco glúteo", mus: "Glúteo", img: "https://images.unsplash.com/photo-1598103442097-8b74394b95c6?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=hiperextensiones+gluteo" },
      { name: "Abducción en Polea", s: 3, r: "Fallo + dropset", tip: "Cuerpo fijo", mus: "Glúteo", img: "https://images.unsplash.com/photo-1598103442097-8b74394b95c6?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=abduccion+polea+gluteo" }
    ]},
    { id: 408, title: "DÍA 4: Superior B (Empuje/Estabilidad)", focus: "Pecho, Hombros & Core", warmupType: "warmupAthlos", icon: "zap", exercises: [
      { name: "Press Banca Mancuernas", s: 3, r: "10", tip: "Retracción escapular. Superserie con flexiones al fallo", mus: "Pecho", img: "https://images.unsplash.com/photo-1571019614242-c5c5dee9f50b?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=press+banca+mancuernas+tecnica", superset: true },
      { name: "Flexiones", s: 3, r: "Fallo", tip: "Superserie con press banca", mus: "Pecho", img: "https://images.unsplash.com/photo-1608805622529-4f3cec3d7c5a?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=flexiones+perfectas" },
      { name: "Press Militar Sentada", s: 3, r: "10", tip: "Espalda apoyada", mus: "Hombros", img: "https://images.unsplash.com/photo-1590239926044-23927693630f?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=press+militar+sentado+mancuernas" },
      { name: "Remo al Mentón en Polea", s: 3, r: "10 + dropset al fallo", tip: "Agarre ancho, no subas más del pecho", mus: "Hombros", img: "https://images.unsplash.com/photo-1517836357463-d25dfeac3438?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=remo+al+menton+polea" },
      { name: "Crunch en Máquina", s: 4, r: "Fallo", tip: "No rotar cadera. Si duele espalda: plancha abdominal", mus: "Core", img: "https://images.unsplash.com/photo-1571019613454-1cb2f99b2d8b?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=crunch+maquina+abdominal" },
      { name: "Press Pallof", s: 4, r: "10", tip: "Espalda recta", mus: "Core", img: "https://images.unsplash.com/photo-1608805755619-8d716c7ab49f?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=press+pallof+polea" }
    ]}
  ]} },
  blanca: { username: "blanca", name: "Blanca Aguero", color: "from-purple-600 to-pink-500", subtitle: "PLAN DE ENTRENAMIENTO - BLANCA AGUERO (V2)", advice: "Respiración: No bloquees aire. Exhala al subir. Hombro: Sube sin dolor. Explosividad: Bajada controlada, subida rápida. Seguridad: Cerca de pared o silla. Calidad: Si dobla la espalda, serie termina.", logs: {}, notes: [], workoutData: { days: [
    { id: 501, title: "CALENTAMIENTO Y MOVILIDAD", focus: "Preparación (10 min)", warmupType: "warmupAthlos", exercises: [
      { name: "Cat-Cow", s: 1, r: "10", tip: "Lentas. Movilidad columna", mus: "Movilidad", img: "https://images.unsplash.com/photo-1544367567-0d5fccc6678d?ixlib=rb-4.0.3&auto=format&fit=crop&w=500&q=60", yt: "https://www.youtube.com/results?search_query=cat+cow" },
      { name: "Retracción Escapular", s: 1, r: "12", tip: "Juntar hombros atrás y abajo", mus: "Hombros", img: "https://images.unsplash.com/photo-1549576528-b0f2f33aafc5?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=retraccion+escapular" },
      { name: "Glute Bridge", s: 2, r: "12", tip: "Activar glúteos para proteger lumbar", mus: "Glúteo", img: "https://images.unsplash.com/photo-1598103442097-8b74394b95c6?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=glute+bridge" },
      { name: "Movilidad de Hombro", s: 1, r: "15", tip: "Círculos suaves adelante/atrás", mus: "Hombros", img: "https://images.unsplash.com/photo-1530549387789-4c1017266635?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=movilidad+hombro" }
    ]},
    { id: 502, title: "TABLA FULL BODY - FUERZA Y PROTECCION (DIA 1-2)", focus: "Salud, Masa Muscular y Espalda Protegida", warmupType: "warmupAthlos", exercises: [
      { name: "Sentadilla Normal", s: 3, r: "10-12", tip: "Bajar lento, pausa 1s abajo, subida explosiva", mus: "Piernas", img: "https://images.unsplash.com/photo-1595078519480-bc102f8aa565?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=sentadilla+tecnica" },
      { name: "Remo con goma", s: 3, r: "12", tip: "Codos pegados. Aprieta espalda", mus: "Espalda", img: "https://images.unsplash.com/photo-1551958219-acbc608c6377?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=remo+banda" },
      { name: "Floor Press (Suelo)", s: 3, r: "10-12", tip: "Mancuernas. Codos tocan suelo y suben", mus: "Pecho", img: "https://images.unsplash.com/photo-1571019614242-c5c5dee9f50b?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=floor+press" },
      { name: "P. Muerto Rumano", s: 3, r: "10", tip: "Bisagra de cadera. Espalda recta", mus: "Isquios", img: "https://images.unsplash.com/photo-1633626773746-25284de532af?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=peso+muerto+rumano" },
      { name: "Abducción Hombro", s: 3, r: "12", tip: "Codo 90 grados. Eleva hasta hombro", mus: "Hombros", img: "https://images.unsplash.com/photo-1590239926044-23927693630f?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=abduccion+hombro" },
      { name: "Deadbug (Bicho)", s: 3, r: "45s", tip: "Abdomen duro. Espalda baja al suelo", mus: "Core", img: "https://images.unsplash.com/photo-1608805755619-8d716c7ab49f?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=deadbug" }
    ]},
    { id: 503, title: "TABLA ALT - HIPERTROFIA Y ESTABILIDAD (DIA 3)", focus: "Complementario", warmupType: "warmupAthlos", exercises: [
      { name: "Hip Thrust", s: 3, r: "12", tip: "Pausa 1s arriba. Glúteo máximo", mus: "Glúteo", img: "https://images.unsplash.com/photo-1598103442097-8b74394b95c6?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=hip+thrust" },
      { name: "Remo Polea Baja", s: 3, r: "12", tip: "Contrae escápulas atrás", mus: "Espalda", img: "https://images.unsplash.com/photo-1605296867304-46d5465a13f1?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=remo+polea" },
      { name: "Flexiones", s: 3, r: "8-10", tip: "Cuerpo recto. Control", mus: "Pecho", img: "https://images.unsplash.com/photo-1608805622529-4f3cec3d7c5a?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=flexiones+perfectas" },
      { name: "Extensión Cuádriceps", s: 3, r: "12", tip: "Pausa en contracción", mus: "Cuádriceps", img: "https://images.unsplash.com/photo-1584735175097-24340077ad18?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=extension+cuadriceps" },
      { name: "Face Pulls", s: 3, r: "15", tip: "Salud hombro. Squeeze posterior", mus: "Hombros", img: "https://images.unsplash.com/photo-1517836357463-d25dfeac3438?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=face+pulls" },
      { name: "Plank (Plancha)", s: 3, r: "45s", tip: "Cuerpo recto. Glúteo contraído", mus: "Core", img: "https://images.unsplash.com/photo-1608805755619-8d716c7ab49f?auto=format&fit=crop&q=80&w=400", yt: "https://www.youtube.com/results?search_query=plank" }
    ]}
  ]} }
};

const warmupData = {
  warmupLower: { 
    title: "Calentamiento Inferior", 
    description: "Preparación para piernas, glúteos e isquios",
    steps: [
      { name: "Círculos de cadera", detail: "15 por cada lado" },
      { name: "Sentadilla sin peso", detail: "10 reps lentas" },
      { name: "Estiramiento de cuádriceps", detail: "20s por pierna" },
      { name: "Puente de glúteo", detail: "10 reps (activación)" },
      { name: "Zancada con giro", detail: "8 por lado" }
    ] 
  },
  warmupUpper: { 
    title: "Calentamiento Superior", 
    description: "Preparación para pecho, espalda, hombros y brazos",
    steps: [
      { name: "Rotaciones de hombro", detail: "10 por cada lado" },
      { name: "Retracción escapular", detail: "12 reps" },
      { name: "Círculos de muñeca", detail: "10 por lado" },
      { name: "Band pull-apart / Abrir brazos", detail: "12 reps" },
      { name: "Flexiones en pared", detail: "10 reps (activación)" }
    ] 
  },
  warmupAthlos: { 
    title: "Calentamiento Athlos", 
    description: "Calentamiento completo full-body con movilidad y core",
    steps: [
      { name: "Hip Flow (Movilidad cadera)", detail: "10 reps" },
      { name: "Cat-Cow (Gato-Camello)", detail: "10 reps lentas" },
      { name: "Sentadillas sin peso", detail: "15 reps" },
      { name: "Bird-Dog", detail: "8 por lado" },
      { name: "Rotaciones torácicas", detail: "8 por lado" },
      { name: "Jumping Jacks o Skip", detail: "30 segundos" }
    ] 
  }
};

// ==========================================
// COMPONENTES DE INTERFAZ
// ==========================================

const PlateDisplay = ({ weight }) => {
  const target = parseFloat(weight) || 0;
  if (target < 20) return <p className="text-[10px] text-zinc-500 mt-2 font-bold text-center italic">Mancuerna / Máquina</p>;
  const calculatePlates = (w) => {
    let side = (w - 20) / 2;
    let res = [];
    for (let p of [25, 20, 15, 10, 5, 2.5, 1.25]) { while (side >= p) { res.push(p); side = Math.round((side - p) * 100) / 100; } }
    return res;
  };
  const plates = calculatePlates(target);
  const colors = { 25: 'bg-red-500 text-white', 20: 'bg-blue-600 text-white', 15: 'bg-yellow-500 text-black', 10: 'bg-green-600 text-white', 5: 'bg-gray-100 text-black border', 2.5: 'bg-gray-800 text-white', 1.25: 'bg-zinc-400 text-black' };
  if (plates.length === 0) return <p className="text-[10px] text-zinc-500 mt-2 font-bold text-center">Barra olímpica (20kg)</p>;
  return (
    <div className="mt-3 bg-zinc-50 rounded-xl p-3 border border-zinc-100 flex flex-col items-center">
      <p className="text-[9px] font-black uppercase text-zinc-400 mb-2">Discos por lado (Barra 20kg)</p>
      <div className="flex items-center justify-center gap-0.5">
        <div className="w-10 h-1.5 bg-zinc-300 rounded-l-full" /><div className="w-1.5 h-3 bg-zinc-400 rounded-sm" />
        {plates.map((p, i) => <div key={i} className={`flex items-center justify-center font-black text-[8px] w-4 ${p >= 15 ? 'h-10' : 'h-7'} rounded-sm shadow-sm ${colors[p]}`}>{p}</div>)}
      </div>
    </div>
  );
};

const FALLBACK_IMG = 'https://images.unsplash.com/photo-1534438327276-14e5300c3a48?auto=format&fit=crop&q=80&w=400';
const imgError = (e) => { e.target.src = FALLBACK_IMG; };

const MiniProgressChart = memo(({ data, color, isAdmin, mode, exSets }) => {
  const safeData = Array.isArray(data) ? data : [];
  if (safeData.length < 2) return null;
  const getVal = (d) => {
    const w = parseFloat(d.weight) || 0;
    return mode === 'volume' ? w * (parseInt(d.reps) || 10) * (parseInt(exSets) || 3) : w;
  };
  const vals = safeData.map(getVal).reverse();
  const max = Math.max(...vals);
  const min = Math.min(...vals);
  const range = max - min || 10;
  const points = vals.map((v, i) => `${(i / (vals.length - 1)) * 100},${100 - ((v - (min - (range * 0.1))) / (range * 1.2)) * 100}`).join(" ");
  const strokeColor = isAdmin ? "#fbbf24" : String(color || "").includes("blue") ? "#3b82f6" : "#10b981";
  return (
    <div className="w-full h-16 mt-4 opacity-80">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="w-full h-full"><polyline fill="none" stroke={strokeColor} strokeWidth="3" points={points} /></svg>
    </div>
  );
});

const ProgressBar = ({ label, current, previous, color = "#f59e0b" }) => {
  const maxVal = Math.max(current, previous || 0, 1);
  const currentPercent = (current / maxVal) * 100;
  const prevPercent = ((previous || 0) / maxVal) * 100;
  const change = previous > 0 ? ((current - previous) / previous) * 100 : null;
  const isGain = change > 0;
  const isLoss = change < 0;
  const changeColor = isGain ? 'text-green-500' : isLoss ? 'text-red-500' : 'text-zinc-400';
  
  return (
    <div className="space-y-4 mb-4">
      <div className="flex justify-between items-center">
        <span className="text-[10px] font-black text-white uppercase">{label}</span>
        <span className={`text-[9px] font-bold ${changeColor}`}>
          {change === null ? '— Sin referencia' : change === 0 ? '— 0.0%' : `${isGain ? '↑' : '↓'} ${Math.abs(change).toFixed(1)}%`}
        </span>
      </div>
      <div className="relative h-6 bg-zinc-800 rounded-full overflow-hidden border border-zinc-700">
        <div style={{ width: `${prevPercent}%` }} className="absolute h-full bg-zinc-600 opacity-40"></div>
        <div style={{ width: `${currentPercent}%`, backgroundColor: color }} className="absolute h-full transition-all"></div>
        <div className="relative h-full flex items-center px-2">
          <span className="text-white text-[9px] font-black">{current}kg</span>
        </div>
      </div>
    </div>
  );
};

const GlobalRestTimer = ({ initialSeconds, onCancel }) => {
  const [timeLeft, setTimeLeft] = useState(initialSeconds);
  useEffect(() => {
    if (timeLeft <= 0) return;
    const interval = setInterval(() => setTimeLeft(t => t - 1), 1000);
    return () => clearInterval(interval);
  }, [timeLeft]);
  const m = Math.floor(timeLeft / 60); const s = timeLeft % 60;
  return (
    <div className="sticky top-2 z-50 flex justify-center pointer-events-none mb-4">
      <div className={`pointer-events-auto shadow-2xl flex items-center gap-3 px-6 py-3 rounded-full font-black text-sm transition-all transform scale-110 border-2 border-white ${timeLeft > 0 ? 'bg-orange-500 text-white animate-pulse' : 'bg-green-500 text-white'}`}>
        <Clock size={18} /> 
        <span>{timeLeft > 0 ? `DESCANSO: ${m}:${s.toString().padStart(2, '0')}` : "¡A POR OTRA! 🔥"}</span>
        <button onClick={onCancel} className="ml-2 bg-black/10 hover:bg-black/20 rounded-full p-1"><X size={14} /></button>
      </div>
    </div>
  );
};

const getTargetReps = (repString) => {
  const match = repString.toString().match(/\d+/g);
  if (!match) return 10;
  if (match.length > 1) return Math.floor((parseInt(match[0]) + parseInt(match[1])) / 2);
  return parseInt(match[0]);
};

const calculate1RM = (weight, reps) => {
  const w = parseFloat(weight);
  if (isNaN(w)) return 0;
  return w * (1 + (parseInt(reps) || 1) / 30);
};

// Date format helpers (dd/mm/yy with backward compat for dd/mm)
const formatDateLog = (d = new Date()) => {
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yy = String(d.getFullYear()).slice(-2);
  return `${dd}/${mm}/${yy}`;
};
const hasSubmittedQuestionnaire = profile => Boolean(profile?.questionnaireSubmittedAt || profile?.questionnaire?.submittedAt);
const getClientFollowUp = (client) => {
  const entries = Object.values(client?.logs || {}).flatMap(logs => Array.isArray(logs) ? logs : []);
  const dates = entries.map(entry => parseDateLog(entry?.date)).filter(Boolean);
  const activityDate = client?.lastActivityAt ? new Date(client.lastActivityAt) : null;
  if (activityDate && !Number.isNaN(activityDate.getTime())) dates.push(activityDate);
  (Array.isArray(client?.notes) ? client.notes : []).forEach(note => {
    const noteDate = parseDateLog(note?.date);
    if (noteDate) dates.push(noteDate);
  });
  const lastActivity = dates.length ? new Date(Math.max(...dates.map(date => date.getTime()))) : null;
  const daysSinceActivity = lastActivity ? Math.max(0, Math.floor((Date.now() - lastActivity.getTime()) / 86400000)) : null;
  const pendingActions = (Array.isArray(client?.followUpActions) ? client.followUpActions : [])
    .filter(action => action.status !== 'completed')
    .sort((a, b) => String(a.dueDate || '9999-12-31').localeCompare(String(b.dueDate || '9999-12-31')));
  const pendingFeedbackCount = (Array.isArray(client?.exerciseFeedback) ? client.exerciseFeedback : []).filter(item => item.status === 'new').length;
  const passwordRecoveryPending = client?.passwordRecoveryRequest?.status === 'pending';
  const nextAction = pendingActions[0] || null;
  const actionOverdue = !!nextAction?.dueDate && nextAction.dueDate < new Date().toISOString().slice(0, 10);

  if (!hasSubmittedQuestionnaire(client)) return { key: 'questionnaire', label: 'Cuestionario pendiente', daysSinceActivity, lastActivity, nextAction, actionOverdue, pendingFeedbackCount, passwordRecoveryPending };
  if (!entries.length) return { key: 'no-training', label: 'Sin entrenamientos', daysSinceActivity, lastActivity, nextAction, actionOverdue, pendingFeedbackCount, passwordRecoveryPending };
  if (daysSinceActivity > 14) return { key: 'inactive', label: `${daysSinceActivity} días sin actividad`, daysSinceActivity, lastActivity, nextAction, actionOverdue, pendingFeedbackCount, passwordRecoveryPending };
  return { key: 'active', label: 'Al día', daysSinceActivity, lastActivity, nextAction, actionOverdue, pendingFeedbackCount, passwordRecoveryPending };
};
const isSameDayStr = (logDate, refDate) => {
  if (!logDate) return false;
  const ref = formatDateLog(refDate);
  if (logDate === ref) return true;
  // Backward compat: dd/mm matches dd/mm/yy if same day/month
  if (logDate.length <= 5) return ref.startsWith(logDate);
  return false;
};

// Helper: check if a workout day has logs from today
const isDayCompletedToday = (day, workoutLogs) => {
  const today = new Date();
  const exercises = Array.isArray(day.exercises) ? day.exercises : [];
  return exercises.some(ex => {
    const logs = Array.isArray(workoutLogs[ex.name]) ? workoutLogs[ex.name] : [];
    return logs.some(l => isSameDayStr(l.date, today));
  });
};

// Helper: calculate consecutive training days (streak)
const calculateStreak = (workoutLogs, trainingDaysHistory = []) => {
  const allDates = new Set();
  Object.values(workoutLogs).forEach(logs => {
    if (!Array.isArray(logs)) return;
    logs.forEach(l => {
      if (!l.date) return;
      // Normalize old dd/mm to dd/mm/yy for proper comparison
      const parsed = parseDateLog(l.date);
      if (parsed) allDates.add(formatDateLog(parsed));
    });
  });
  (Array.isArray(trainingDaysHistory) ? trainingDaysHistory : []).forEach(dateKey => {
    if (typeof dateKey !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return;
    const parsed = new Date(`${dateKey}T00:00:00`);
    if (!Number.isNaN(parsed.getTime()) && toLocalDateKey(parsed) === dateKey) allDates.add(formatDateLog(parsed));
  });
  if (allDates.size === 0) return 0;
  let streak = 0;
  const check = new Date();
  for (let i = 0; i < 365; i++) {
    const dateStr = formatDateLog(check);
    if (allDates.has(dateStr)) { streak++; check.setDate(check.getDate() - 1); }
    else if (i === 0) { check.setDate(check.getDate() - 1); continue; }
    else break;
  }
  return streak;
};

// Helper: weekly summary stats
const getWeeklySummary = (workoutLogs, trainingDaysHistory = []) => {
  const now = new Date();
  const dayOfWeek = now.getDay() === 0 ? 7 : now.getDay();
  const monday = new Date(now);
  monday.setDate(now.getDate() - (dayOfWeek - 1));
  monday.setHours(0, 0, 0, 0);

  const prevMonday = new Date(monday);
  prevMonday.setDate(monday.getDate() - 7);

  let thisWeekDays = new Set();
  let thisWeekVolume = 0;
  let prevWeekDays = new Set();
  let prevWeekVolume = 0;
  let thisWeekSets = 0;

  Object.values(workoutLogs).forEach(logs => {
    if (!Array.isArray(logs)) return;
    logs.forEach(l => {
      if (!l.date) return;
      const logDate = parseDateLog(l.date);
      if (!logDate) return;

      const vol = (parseFloat(l.weight) || 0) * (parseInt(l.reps) || 0);
      if (logDate >= monday) {
        thisWeekDays.add(toLocalDateKey(logDate));
        thisWeekVolume += vol;
        thisWeekSets++;
      } else if (logDate >= prevMonday && logDate < monday) {
        prevWeekDays.add(toLocalDateKey(logDate));
        prevWeekVolume += vol;
      }
    });
  });

  (Array.isArray(trainingDaysHistory) ? trainingDaysHistory : []).forEach(dateKey => {
    if (typeof dateKey !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return;
    const trainingDate = new Date(`${dateKey}T00:00:00`);
    if (Number.isNaN(trainingDate.getTime()) || toLocalDateKey(trainingDate) !== dateKey) return;
    const normalized = toLocalDateKey(trainingDate);
    if (trainingDate >= monday) thisWeekDays.add(normalized);
    else if (trainingDate >= prevMonday && trainingDate < monday) prevWeekDays.add(normalized);
  });

  const volumeChange = prevWeekVolume > 0 ? Math.round(((thisWeekVolume - prevWeekVolume) / prevWeekVolume) * 100) : 0;
  return { daysThisWeek: thisWeekDays.size, totalVolume: Math.round(thisWeekVolume), totalSets: thisWeekSets, volumeChange, prevWeekDays: prevWeekDays.size };
};

// Confetti effect component
const ConfettiEffect = ({ active, onDone }) => {
  const canvasRef = useRef(null);
  useEffect(() => {
    if (!active) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    const colors = ['#f59e0b', '#10b981', '#3b82f6', '#ef4444', '#a855f7', '#ec4899', '#14b8a6', '#f97316'];
    const particles = Array.from({ length: 120 }, () => ({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height * -1,
      w: Math.random() * 8 + 4,
      h: Math.random() * 4 + 2,
      color: colors[Math.floor(Math.random() * colors.length)],
      vx: (Math.random() - 0.5) * 4,
      vy: Math.random() * 4 + 2,
      rot: Math.random() * 360,
      rotV: (Math.random() - 0.5) * 8,
      opacity: 1
    }));
    let frame = 0;
    const maxFrames = 180;
    const animate = () => {
      frame++;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (frame > maxFrames) { onDone?.(); return; }
      particles.forEach(p => {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.08;
        p.rot += p.rotV;
        if (frame > maxFrames * 0.6) p.opacity = Math.max(0, 1 - (frame - maxFrames * 0.6) / (maxFrames * 0.4));
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate((p.rot * Math.PI) / 180);
        ctx.globalAlpha = p.opacity;
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      });
      requestAnimationFrame(animate);
    };
    animate();
  }, [active, onDone]);
  if (!active) return null;
  return <canvas ref={canvasRef} className="fixed inset-0 z-[100] pointer-events-none" />;
};

// Expanded stats chart with full history
const ExpandedChart = ({ logs, exName, exSets, mode, color, isAdmin, onClose }) => {
  const safeData = Array.isArray(logs) ? logs : [];
  if (safeData.length < 2) return null;
  const getVal = (d) => {
    const w = parseFloat(d.weight) || 0;
    return mode === 'volume' ? w * (parseInt(d.reps) || 10) * (parseInt(exSets) || 3) : w;
  };
  const vals = safeData.map(getVal).reverse();
  const dates = safeData.map(d => d.date || '').reverse();
  const max = Math.max(...vals);
  const min = Math.min(...vals);
  const range = max - min || 10;
  const padMin = min - range * 0.1;
  const padRange = range * 1.2;
  const points = vals.map((v, i) => `${(i / (vals.length - 1)) * 280 + 10},${180 - ((v - padMin) / padRange) * 160}`).join(" ");
  const strokeColor = isAdmin ? "#fbbf24" : String(color || "").includes("blue") ? "#3b82f6" : "#10b981";
  const areaPoints = `10,180 ${points} ${280 + 10},180`;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200" onClick={onClose}>
      <div className="bg-zinc-900 rounded-3xl border border-zinc-700 p-5 w-full max-w-md" onClick={e => e.stopPropagation()}>
        <div className="flex justify-between items-center mb-4">
          <div>
            <h3 className="text-white font-black text-base">{exName}</h3>
            <p className="text-zinc-500 text-[10px] font-bold uppercase">{mode === 'volume' ? 'Volumen total' : 'Peso máximo'} · {safeData.length} registros</p>
          </div>
          <button onClick={onClose} className="text-zinc-500 hover:text-white p-1"><X size={18}/></button>
        </div>
        <svg viewBox="0 0 300 200" className="w-full" style={{ height: 200 }}>
          {/* Grid lines */}
          {[0, 0.25, 0.5, 0.75, 1].map((pct, i) => {
            const y = 180 - pct * 160;
            const val = Math.round(padMin + pct * padRange);
            return <g key={i}><line x1="10" y1={y} x2="290" y2={y} stroke="#27272a" strokeWidth="0.5" /><text x="4" y={y + 3} fill="#71717a" fontSize="7" textAnchor="end">{val}</text></g>;
          })}
          {/* Area fill */}
          <polygon points={areaPoints} fill={strokeColor} fillOpacity="0.1" />
          {/* Line */}
          <polyline fill="none" stroke={strokeColor} strokeWidth="2" points={points} strokeLinecap="round" strokeLinejoin="round" />
          {/* Data points */}
          {vals.map((v, i) => {
            const x = (i / (vals.length - 1)) * 280 + 10;
            const y = 180 - ((v - padMin) / padRange) * 160;
            return <circle key={i} cx={x} cy={y} r="3" fill={strokeColor} stroke="#18181b" strokeWidth="1.5" />;
          })}
          {/* Date labels (show some) */}
          {dates.map((d, i) => {
            if (vals.length <= 6 || i % Math.ceil(vals.length / 6) === 0 || i === vals.length - 1) {
              const x = (i / (vals.length - 1)) * 280 + 10;
              return <text key={i} x={x} y="196" fill="#71717a" fontSize="6.5" textAnchor="middle">{d}</text>;
            }
            return null;
          })}
        </svg>
        <div className="flex justify-between mt-3 px-1">
          <div className="text-center">
            <p className="text-[9px] text-zinc-500 font-bold">MÍN</p>
            <p className="text-sm font-black text-white">{Math.round(min)}{mode === 'volume' ? '' : 'kg'}</p>
          </div>
          <div className="text-center">
            <p className="text-[9px] text-zinc-500 font-bold">MÁX</p>
            <p className="text-sm font-black" style={{ color: strokeColor }}>{Math.round(max)}{mode === 'volume' ? '' : 'kg'}</p>
          </div>
          <div className="text-center">
            <p className="text-[9px] text-zinc-500 font-bold">ÚLTIMO</p>
            <p className="text-sm font-black text-white">{Math.round(vals[vals.length - 1])}{mode === 'volume' ? '' : 'kg'}</p>
          </div>
        </div>
      </div>
    </div>
  );
};

const ExerciseCard = memo(({ ex, workoutLogs, onAddLog, onUpdateLog, onDeleteLog, onStartTimer, isAdmin, onUpdateImage, onOpenImageManager, dayId, dayTitle, accentColor, onAddExerciseNote, exerciseNotes, exerciseFeedback, onAddExerciseFeedback, canSubmitFeedback, palette, customExerciseImages }) => {
  const [localW, setLocalW] = useState("");
  const [localR, setLocalR] = useState("");
  const [localRir, setLocalRir] = useState('');
  const [localRest, setLocalRest] = useState('90');
  const [editingLogId, setEditingLogId] = useState(null);
  const [editLogValues, setEditLogValues] = useState({ weight: '', reps: '', rir: '' });
  const [showCalc, setShowCalc] = useState(false);
  const [showNotes, setShowNotes] = useState(false);
  const [noteInput, setNoteInput] = useState("");
  const fileRef = useRef(null);

  const safeColor = String(accentColor || "from-blue-600 to-indigo-500");
  const bgAccent = isAdmin ? "bg-amber-500" : safeColor.includes("blue") ? "bg-blue-500" : safeColor.includes("emerald") ? "bg-emerald-500" : "bg-pink-500";
  const textAccent = isAdmin ? "text-amber-500" : safeColor.includes("blue") ? "text-blue-600" : safeColor.includes("emerald") ? "text-emerald-600" : "text-pink-600";

  // Palette-aware styles for client mode
  const p = !isAdmin && palette ? palette : null;
  const cardBg = p ? p.card : undefined;
  const cardBorder = p ? `${p.accent}25` : undefined;
  const accentHex = p ? p.accent : undefined;
  const textHex = p ? p.text : undefined;
  const secondaryBg = p ? p.secondary : undefined;
  const subtextHex = p ? `${p.text}99` : undefined;
  const dimTextHex = p ? `${p.text}60` : undefined;

  const safeName = String(ex?.name || "");
  const exerciseImage = customExerciseImages?.[safeName] || ex?.img || FALLBACK_IMG;
  const safeMus = String(ex?.mus || "Fuerza");
  const safeS = String(ex?.s || "-");
  const safeR = String(ex?.r || "-");
  const safeTip = String(ex?.tip || "");

  const logsRaw = workoutLogs[safeName];
  const logs = Array.isArray(logsRaw) ? logsRaw : [];
  const maxW = logs.length > 0 ? Math.max(...logs.map(l => parseFloat(l.weight) || 0)) : 0;

  const targetRepsCalc = getTargetReps(safeR);
  let suggestedWeight = 0;
  if (logs.length > 0) {
    const max1RM = logs.reduce((max, log) => {
      const rm = calculate1RM(log.weight, log.reps || 10);
      return rm > max ? rm : max;
    }, 0);
    suggestedWeight = Math.round((max1RM / (1 + targetRepsCalc / 30)) * 2) / 2;
  }
  const weightToCalc = parseFloat(localW) || suggestedWeight || 0;

  const handleAdd = () => {
    const recorded = onAddLog(safeName, localW, localR, { rir: localRir, restSeconds: Number(localRest) || 0 });
    if (recorded === false) return;
    if (Number(localRest) > 0) onStartTimer(Number(localRest));
    setLocalW(""); 
    setLocalR(""); 
    setLocalRir('');
    setShowCalc(false);
  };

  return (
    <div className={`${isAdmin ? "bg-zinc-900 border-zinc-800" : p ? "" : "bg-white border-gray-100"} rounded-[2.5rem] border shadow-sm overflow-hidden mb-6`} style={p ? { backgroundColor: cardBg, borderColor: cardBorder } : undefined}>
      <div className="relative h-52 bg-zinc-800 group">
        <img src={exerciseImage} alt="" className="w-full h-full object-cover" loading="lazy" decoding="async" onError={imgError} />
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent" />
        {isAdmin && <button onClick={() => onOpenImageManager ? onOpenImageManager(dayId, safeName) : fileRef.current.click()} className="absolute top-4 left-4 bg-black/60 p-2 rounded-xl text-white flex items-center gap-1"><Camera size={18} /><span className="text-[8px] font-bold">Modificar</span><input type="file" ref={fileRef} className="hidden" onChange={e => {
             const file = e.target.files[0];
             const reader = new FileReader();
             reader.onload = (ev) => onUpdateImage(dayId, safeName, ev.target.result);
             if(file) reader.readAsDataURL(file);
           }}/></button>}
        <div className="absolute bottom-4 left-6 text-white">
          <div className="flex items-center gap-2 mb-1">
             <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded ${isAdmin ? bgAccent + " text-black" : p ? "" : bgAccent + " text-white"} inline-block`} style={p ? { backgroundColor: accentHex, color: p.dark } : undefined}>{safeMus}</span>
             {maxW > 0 && <span className="bg-white/20 px-2 py-0.5 rounded text-[10px] font-bold"><Trophy size={10} className="inline mb-0.5 text-amber-400"/> {maxW}kg</span>}
          </div>
          <h4 className="text-xl font-black pr-10 leading-tight">{safeName}</h4>
        </div>
        {ex.yt && <a href={ex.yt} target="_blank" rel="noreferrer" className="absolute top-4 right-4 bg-white/20 p-3 rounded-2xl text-white hover:bg-red-500 transition-colors"><Youtube size={22} /></a>}
      </div>
      <div className="p-6">
        <div className="grid grid-cols-2 gap-3 mb-8 text-center">
          <div className={`${isAdmin ? 'bg-zinc-800' : p ? '' : 'bg-gray-50'} p-3 rounded-2xl`} style={p ? { backgroundColor: secondaryBg } : undefined}><p className={`text-[9px] font-bold uppercase ${isAdmin ? 'text-zinc-400' : p ? '' : 'text-gray-400'}`} style={p ? { color: subtextHex } : undefined}>Series</p><p className={`text-xl font-black ${isAdmin ? textAccent : p ? '' : textAccent}`} style={p ? { color: accentHex } : undefined}>{safeS}</p></div>
          <div className={`${isAdmin ? 'bg-zinc-800' : p ? '' : 'bg-gray-50'} p-3 rounded-2xl`} style={p ? { backgroundColor: secondaryBg } : undefined}><p className={`text-[9px] font-bold uppercase ${isAdmin ? 'text-zinc-400' : p ? '' : 'text-gray-400'}`} style={p ? { color: subtextHex } : undefined}>Reps</p><p className={`text-xl font-black ${isAdmin ? textAccent : p ? '' : textAccent}`} style={p ? { color: accentHex } : undefined}>{safeR}</p></div>
        </div>
        <div className="space-y-4">
          <div className="flex justify-between items-center mb-2">
            <h5 className={`text-[10px] font-black uppercase tracking-widest ${isAdmin ? 'text-zinc-500' : p ? '' : 'text-gray-400'} flex items-center gap-2`} style={p ? { color: dimTextHex } : undefined}><History size={14} /> Historial</h5>
            <div className="flex gap-2">
               <button onClick={() => onStartTimer(60)} className={`text-[9px] font-black uppercase px-2 py-1 rounded-lg border transition-all active:scale-90 ${isAdmin ? "bg-amber-500/10 text-amber-500 border-amber-500/20" : p ? "" : "bg-orange-50 text-orange-600 border-orange-100"}`} style={p ? { backgroundColor: `${accentHex}15`, color: accentHex, borderColor: `${accentHex}30` } : undefined}>60s</button>
               <button onClick={() => onStartTimer(120)} className={`text-[9px] font-black uppercase px-2 py-1 rounded-lg border transition-all active:scale-90 ${isAdmin ? "bg-amber-500/20 text-amber-500 border-amber-500/30" : p ? "" : "bg-orange-100 text-orange-700 border-orange-200"}`} style={p ? { backgroundColor: `${accentHex}25`, color: accentHex, borderColor: `${accentHex}40` } : undefined}>2min</button>
               <button onClick={() => onStartTimer(180)} className={`text-[9px] font-black uppercase px-2 py-1 rounded-lg border transition-all active:scale-90 ${isAdmin ? "bg-amber-500 text-black border-amber-600" : p ? "" : "bg-orange-200 text-orange-800 border-orange-300"}`} style={p ? { backgroundColor: accentHex, color: p.dark, borderColor: accentHex } : undefined}>3min</button>
            </div>
          </div>
          {suggestedWeight > 0 && (
            <div className={`flex items-center gap-2 text-[10px] font-bold p-2 rounded-xl border ${isAdmin ? "bg-amber-500/10 text-amber-500 border-amber-500/20" : p ? "" : "bg-indigo-50 text-indigo-600 border-indigo-100"}`} style={p ? { backgroundColor: `${accentHex}15`, color: accentHex, borderColor: `${accentHex}30` } : undefined}>
              <Brain size={14} className="shrink-0" />
              <span>Sugerencia: <strong>{suggestedWeight}kg</strong> (RM x {targetRepsCalc})</span>
            </div>
          )}
          <div className="flex flex-col gap-2">
            {logs.slice(0, 3).map(l => (
              <div key={String(l.id)} className={`flex justify-between items-center p-2 rounded-xl border animate-in zoom-in ${isAdmin ? 'bg-zinc-800/50 border-zinc-700' : p ? '' : 'bg-zinc-50 border-zinc-100'}`} style={p ? { backgroundColor: secondaryBg, borderColor: `${accentHex}20` } : undefined}>
                {editingLogId === l.id ? (
                  <div className="grid w-full grid-cols-[1fr_1fr_70px_auto_auto] gap-1.5 items-center">
                    <input aria-label="Peso de la serie" type="number" value={editLogValues.weight} onChange={event => setEditLogValues(prev => ({ ...prev, weight: event.target.value }))} className="min-w-0 rounded bg-zinc-900 px-2 py-1 text-xs text-white" />
                    <input aria-label="Repeticiones de la serie" type="number" value={editLogValues.reps} onChange={event => setEditLogValues(prev => ({ ...prev, reps: event.target.value }))} className="min-w-0 rounded bg-zinc-900 px-2 py-1 text-xs text-white" />
                    <input aria-label="RIR de la serie" type="number" min="0" max="10" placeholder="RIR" value={editLogValues.rir} onChange={event => setEditLogValues(prev => ({ ...prev, rir: event.target.value }))} className="min-w-0 rounded bg-zinc-900 px-2 py-1 text-xs text-white" />
                    <button aria-label="Guardar cambios" onClick={() => { if (onUpdateLog(safeName, l.id, editLogValues) !== false) setEditingLogId(null); }} className="text-emerald-400"><CheckCircle2 size={14}/></button>
                    <button aria-label="Cancelar edición" onClick={() => setEditingLogId(null)} className="text-zinc-400"><X size={14}/></button>
                  </div>
                ) : (
                  <>
                    <div>
                      <span className={`text-xs font-bold ${isAdmin ? textAccent : p ? '' : textAccent}`} style={p ? { color: accentHex } : undefined}>{String(l.weight)}kg x {String(l.reps)}</span>
                      <span className={`block text-[8px] ${isAdmin ? 'text-zinc-500' : 'text-zinc-400'}`}>{l.rir !== undefined && l.rir !== '' ? `RIR ${l.rir}` : 'RIR sin registrar'} · {l.restSeconds ? `${l.restSeconds}s descanso` : 'descanso sin registrar'}</span>
                    </div>
                    <div className="flex items-center gap-2"><span className={`text-[9px] ${isAdmin ? 'text-zinc-500' : p ? '' : 'text-zinc-400'}`} style={p ? { color: dimTextHex } : undefined}>{String(l.date)}</span><button aria-label="Editar serie" onClick={() => { setEditingLogId(l.id); setEditLogValues({ weight: String(l.weight), reps: String(l.reps), rir: String(l.rir ?? '') }); }} className="text-amber-500 opacity-70 hover:opacity-100"><Edit3 size={12}/></button><button aria-label="Borrar serie" onClick={() => { if(window.confirm('¿Borrar esta serie?')) onDeleteLog(safeName, l.id); }} className="text-red-400 opacity-60 hover:opacity-100"><Trash2 size={12}/></button></div>
                  </>
                )}
              </div>
            ))}
          </div>

          {!isAdmin && canSubmitFeedback && (
            <ClientExerciseFeedback
              exerciseName={safeName}
              dayId={dayId}
              dayTitle={dayTitle}
              feedback={Array.isArray(exerciseFeedback) ? exerciseFeedback : []}
              onSubmit={onAddExerciseFeedback}
              palette={palette}
            />
          )}

          {/* NOTAS DE LA MÁQUINA */}
          <div className="pt-4">
            <button onClick={() => setShowNotes(!showNotes)} className={`w-full flex items-center justify-between p-3 rounded-xl border text-[10px] font-black uppercase transition-all ${showNotes ? (isAdmin ? "bg-amber-500/20 border-amber-500/30 text-amber-500" : p ? "" : "bg-blue-50 border-blue-200 text-blue-600") : (isAdmin ? "bg-zinc-800/50 border-zinc-700 text-zinc-400" : p ? "" : "bg-gray-50 border-gray-100 text-gray-400")}`} style={p ? (showNotes ? { backgroundColor: `${accentHex}20`, borderColor: `${accentHex}30`, color: accentHex } : { backgroundColor: secondaryBg, borderColor: `${textHex}15`, color: subtextHex }) : undefined}>
              <div className="flex items-center gap-2"><MessageSquareHeart size={14}/> Notas Máquina</div>
              {(Array.isArray(exerciseNotes) ? exerciseNotes : []).length > 0 && <span className="bg-amber-500 text-black px-2 py-0.5 rounded-full text-[8px] font-bold">{(Array.isArray(exerciseNotes) ? exerciseNotes : []).length}</span>}
            </button>
            {showNotes && (
              <div className={`mt-2 p-4 rounded-xl border space-y-4 animate-in slide-in-from-top-4 ${isAdmin ? "bg-zinc-800/50 border-zinc-700" : p ? "" : "bg-gray-50 border-gray-100"}`} style={p ? { backgroundColor: secondaryBg, borderColor: `${textHex}15` } : undefined}>
                <div className="flex gap-2">
                  <input type="text" placeholder="Altura máquina, ajustes..." className={`flex-1 p-2 rounded-lg text-xs outline-none ${isAdmin ? "bg-zinc-900 border-zinc-700 text-white" : p ? "" : "bg-white border-gray-200 text-gray-900"} border`} style={p ? { backgroundColor: p.dark, borderColor: `${textHex}20`, color: textHex } : undefined} maxLength="100" value={noteInput} onChange={e => setNoteInput(e.target.value)} onKeyDown={e => e.key === 'Enter' && (noteInput.trim() && (onAddExerciseNote(safeName, noteInput), setNoteInput("")))} />
                  <button onClick={() => { if(noteInput.trim()) { onAddExerciseNote(safeName, noteInput); setNoteInput(""); } }} className={`px-3 rounded-lg font-bold text-[9px] ${isAdmin ? "bg-amber-500 text-black" : p ? "" : "bg-blue-500 text-white"}`} style={p ? { backgroundColor: accentHex, color: p.dark } : undefined}>+</button>
                </div>
                <div className="space-y-1">
                  {(Array.isArray(exerciseNotes) ? exerciseNotes : []).slice(0, 5).map((note, i) => (
                    <div key={i} className={`flex justify-between items-start p-2 rounded-lg text-[9px] ${isAdmin ? "bg-zinc-900/50" : p ? "" : "bg-white"}`} style={p ? { backgroundColor: `${p.dark}cc` } : undefined}>
                      <span className={isAdmin ? "text-zinc-300" : p ? "" : "text-gray-700"} style={p ? { color: subtextHex } : undefined}>{String((note.text || "")).slice(0, 100)}</span>
                      <span className={`text-[8px] ${isAdmin ? "text-zinc-500" : p ? "" : "text-gray-400"}`} style={p ? { color: dimTextHex } : undefined}>{String(note.date || "")}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="flex gap-2 mt-6">
            <input aria-label="Peso de la nueva serie en kilogramos" type="number" min="0" max="500" step="any" placeholder="Kg..." className={`flex-1 min-w-0 border rounded-xl p-3 text-sm font-bold outline-none ${isAdmin ? "bg-zinc-800 border-zinc-700 text-white placeholder:text-zinc-500" : p ? "" : "bg-white border-gray-200 text-gray-900 placeholder:text-gray-400"}`} style={p ? { backgroundColor: secondaryBg, borderColor: `${textHex}20`, color: textHex } : undefined} onKeyDown={(e) => e.key === 'Enter' && handleAdd()} value={localW} onChange={e => setLocalW(e.target.value)} />
            <input aria-label="Repeticiones de la nueva serie" type="number" min="1" max="100" step="1" placeholder="Reps" className={`w-16 shrink-0 border rounded-xl p-3 text-sm font-bold text-center outline-none ${isAdmin ? "bg-zinc-800 border-zinc-700 text-white placeholder:text-zinc-500" : p ? "" : "bg-white border-gray-200 text-gray-900 placeholder:text-gray-400"}`} style={p ? { backgroundColor: secondaryBg, borderColor: `${textHex}20`, color: textHex } : undefined} onKeyDown={(e) => e.key === 'Enter' && handleAdd()} value={localR} onChange={e => setLocalR(e.target.value)} />
            <button aria-label="Abrir calculadora de discos" aria-expanded={showCalc} onClick={() => setShowCalc(!showCalc)} className={`px-3 shrink-0 rounded-xl transition-all shadow-md border ${isAdmin ? (showCalc ? "bg-amber-500 text-black border-amber-500" : "bg-zinc-800 text-zinc-400 border-zinc-700") : p ? "" : (showCalc ? "bg-blue-500 text-white border-blue-500" : "bg-white text-gray-400 border-gray-200")}`} style={p ? (showCalc ? { backgroundColor: accentHex, color: p.dark, borderColor: accentHex } : { backgroundColor: secondaryBg, color: subtextHex, borderColor: `${textHex}20` }) : undefined}><Calculator size={20}/></button>
            <button aria-label="Registrar serie" onClick={handleAdd} className={`px-4 shrink-0 rounded-xl transition-all active:scale-95 shadow-md ${isAdmin ? "bg-amber-500 text-black" : p ? "" : "bg-gray-900 text-white"}`} style={p ? { backgroundColor: accentHex, color: p.dark } : undefined}><PlusCircle size={20}/></button>
          </div>
          <div className="grid grid-cols-2 gap-2 mt-2">
            <label className="text-[8px] font-bold uppercase text-zinc-500">RIR (reps en reserva)
              <select value={localRir} onChange={event => setLocalRir(event.target.value)} className="mt-1 w-full rounded-xl border border-zinc-700 bg-zinc-800 p-2 text-xs text-white">
                <option value="">No registrar</option>{Array.from({ length: 11 }, (_, index) => <option key={index} value={index}>{index === 0 ? '0 · fallo' : index}</option>)}
              </select>
            </label>
            <label className="text-[8px] font-bold uppercase text-zinc-500">Descanso tras serie
              <select value={localRest} onChange={event => setLocalRest(event.target.value)} className="mt-1 w-full rounded-xl border border-zinc-700 bg-zinc-800 p-2 text-xs text-white">
                {[30, 60, 90, 120, 180, 240].map(seconds => <option key={seconds} value={seconds}>{seconds < 60 ? `${seconds}s` : `${seconds / 60} min`}</option>)}
              </select>
            </label>
          </div>
          {showCalc && <PlateDisplay weight={weightToCalc} />}
        </div>
        {safeTip && (
          <div className={`mt-6 p-4 rounded-2xl border flex items-start gap-3 ${isAdmin ? "bg-amber-500/10 border-amber-500/20" : p ? "" : "bg-blue-50/80 border-blue-100"}`} style={p ? { backgroundColor: `${accentHex}10`, borderColor: `${accentHex}20` } : undefined}>
            <Info size={16} className={`${isAdmin ? textAccent : ''} shrink-0 mt-0.5`} style={p ? { color: accentHex } : undefined} />
            <p className={`text-xs italic leading-relaxed ${isAdmin ? 'text-zinc-400' : p ? '' : 'text-gray-600'}`} style={p ? { color: subtextHex } : undefined}>"{safeTip}"</p>
          </div>
        )}
      </div>
    </div>
  );
});

// ==========================================
// COMPONENTE APP
// ==========================================
export default function App() {
  const prefersReducedMotion = useReducedMotion();
  const [db, setDb] = useState({});
  const [dataLoaded, setDataLoaded] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [isFirebaseAdmin, setIsFirebaseAdmin] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isGeneratingClientPdf, setIsGeneratingClientPdf] = useState(false);
  const [isForceReloading, setIsForceReloading] = useState(false);
  const [isOnline, setIsOnline] = useState(navigator.onLine);

  const [loggedInUser, setLoggedInUser] = useState(null);
  const [loginUser, setLoginUser] = useState("");
  const [loginPass, setLoginPass] = useState("");
  const [loginError, setLoginError] = useState("");
  const [loginAttempts, setLoginAttempts] = useState(0);
  const [loginLockedUntil, setLoginLockedUntil] = useState(null);
  const [keepLoggedIn, setKeepLoggedIn] = useState(true);

  // NEW: Color palette and motivational phrases
  const [preferredPaletteId, setPreferredPaletteId] = useState('premium-dark');
  const [dailyMotivationalPhrase, setDailyMotivationalPhrase] = useState('La consistencia es la clave del éxito 💪');
  const [allMotivationalPhrases, setAllMotivationalPhrases] = useState([]);
  const { toasts, showSuccess, showError } = useToast();
  const showErrorRef = useRef(showError);
  showErrorRef.current = showError;
  const rewardedTrainingDaysRef = useRef(new Set());

  const [activeTab, setActiveTab] = useState("home");
  const [activeAdminNav, setActiveAdminNav] = useState('panel');
  const [currentClientId, setCurrentClientId] = useState(null);
  const [selectedDay, setSelectedDay] = useState(null);
  const [sessionStart, setSessionStart] = useState(() => {
    const saved = sessionStorage.getItem('athlos_session_start');
    return saved ? parseInt(saved) : null;
  });
  const [sessionElapsed, setSessionElapsed] = useState(0);
  const [isAdminMode, setIsAdminMode] = useState(false);
  const [exitAttemptTime, setExitAttemptTime] = useState(null);
  
  const [targetDayId, setTargetDayId] = useState("");
  const [editingClientId, setEditingClientId] = useState(null);
  const [editingDayId, setEditingDayId] = useState(null);
  const [draggedDayId, setDraggedDayId] = useState(null);
  const [dragOverDayId, setDragOverDayId] = useState(null);
  const [touchDragState, setTouchDragState] = useState(null);
  const touchTimerRef = useRef(null);
  const [selectedExerciseTemplate, setSelectedExerciseTemplate] = useState("");
  const [selectedMusculoGroup, setSelectedMusculoGroup] = useState("");
  const [newEx, setNewEx] = useState({ name: "", s: 3, r: "12", tip: "", mus: "", yt: "", img: "" });
  const [newDay, setNewDay] = useState({ title: "", focus: "", warmupType: "warmupLower", icon: "dumbbell" });
  const [allowUserCreation, setAllowUserCreation] = useState(false);
  const [registrationConfigLoaded, setRegistrationConfigLoaded] = useState(false);
  const [showRecoveryModal, setShowRecoveryModal] = useState(false);
  const [recoveryUsername, setRecoveryUsername] = useState('');
  const [isRequestingRecovery, setIsRequestingRecovery] = useState(false);
  const [recoveryRequestSent, setRecoveryRequestSent] = useState(false);
  const [recoveryRequestError, setRecoveryRequestError] = useState('');
  const [clientDetailOnly, setClientDetailOnly] = useState(false);
  const [adminClientDashboardView, setAdminClientDashboardView] = useState('summary');
  const [adminClientEditorView, setAdminClientEditorView] = useState('routine');
  const [showAddClientModal, setShowAddClientModal] = useState(false);
  const [newClient, setNewClient] = useState({ name: "", username: "", password: "", sourceTemplate: "", questionnaireRequired: true });
  const [showWorkoutTemplateLibrary, setShowWorkoutTemplateLibrary] = useState(false);
  const [templateLibraryClientId, setTemplateLibraryClientId] = useState('');
  const [registerMode, setRegisterMode] = useState(false);
  const [registerWantQuestionnaireNow, setRegisterWantQuestionnaireNow] = useState(true);
  const [registerStep, setRegisterStep] = useState("form");
  const [registerError, setRegisterError] = useState("");
  const [isEditingClientRoutine, setIsEditingClientRoutine] = useState(false);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [showDeleteConfirmModal, setShowDeleteConfirmModal] = useState(false);
  const [clientToDelete, setClientToDelete] = useState(null);
  const [pwdCurrent, setPwdCurrent] = useState("");
  const [pwdNew, setPwdNew] = useState("");
  const [pwdConfirm, setPwdConfirm] = useState("");
  const [pwdError, setPwdError] = useState("");
  const [pwdSuccess, setPwdSuccess] = useState("");
  const [loadingAiNoteId, setLoadingAiNoteId] = useState(null);
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [isCreatingProfile, setIsCreatingProfile] = useState(false);
  const [chartMode, setChartMode] = useState('weight');
  const [showMotivationalModal, setShowMotivationalModal] = useState(false);
  const [clientSearchQuery, setClientSearchQuery] = useState('');
  const [clientFollowUpFilter, setClientFollowUpFilter] = useState('all');
  const [showRoutineHistory, setShowRoutineHistory] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [isCalendarExpanded, setIsCalendarExpanded] = useState(true);
  const [workoutView, setWorkoutView] = useState('list');
  const [dayExerciseView, setDayExerciseView] = useState('list');
  const [selectedDayExerciseIndex, setSelectedDayExerciseIndex] = useState(null);
  const [followUpActionTitle, setFollowUpActionTitle] = useState('');
  const [followUpActionDueDate, setFollowUpActionDueDate] = useState('');

  // Biblioteca de ejercicios personalizados del entrenador
  const [customExercises, setCustomExercises] = useState([]);
  const [showCustomLibrary, setShowCustomLibrary] = useState(false);
  const [editingCustomExIdx, setEditingCustomExIdx] = useState(null);
  const [noteText, setNoteText] = useState("");
  const [timerDuration, setTimerDuration] = useState(null);
  const [timerKey, setTimerKey] = useState(0);

  // Admin: client info & password reset
  const [showClientInfoModal, setShowClientInfoModal] = useState(false);
  const [clientInfoTarget, setClientInfoTarget] = useState(null);
  const [adminResetPwd, setAdminResetPwd] = useState("");
  const [adminResetPwdConfirm, setAdminResetPwdConfirm] = useState("");
  const [adminResetError, setAdminResetError] = useState("");
  const [adminResetSuccess, setAdminResetSuccess] = useState("");

  // Client: settings panel
  const [showClientSettings, setShowClientSettings] = useState(false);

  // Image Manager modal
  const [imageManagerOpen, setImageManagerOpen] = useState(false);
  const [imageManagerTarget, setImageManagerTarget] = useState({ dayId: null, exName: '' });
  const [newExImageMode, setNewExImageMode] = useState(false);
  const [addingNewMusGroup, setAddingNewMusGroup] = useState(false);
  const [customExerciseImages, setCustomExerciseImages] = useState({});
  const [showConfetti, setShowConfetti] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [showQuestionnaire, setShowQuestionnaire] = useState(false);
  const [expandedStatsExercise, setExpandedStatsExercise] = useState(null);
  const [daySearchQuery, setDaySearchQuery] = useState("");

  const getClientSummary = (client) => {
    const questionnaire = client?.questionnaire || {};
    const activeDays = getTrainingDateKeys(client?.logs, client?.trainingDaysHistory).size;
    const feedback = Array.isArray(client?.exerciseFeedback) ? client.exerciseFeedback : [];
    return {
      completedSessions: Number(client?.completedSessionsTotal) || 0,
      activeDays,
      plannedDays: Array.isArray(client?.workoutData?.days) ? client.workoutData.days.length : 0,
      pendingFeedbackCount: feedback.filter(item => item.status === 'new').length,
      objective: String(questionnaire.mainObjective || '—'),
      injuries: String(questionnaire.injuries || '—')
    };
  };

  const selectedClientSummary = editingClientId && db[editingClientId] ? getClientSummary(db[editingClientId]) : null;
  const workoutTemplates = useMemo(() => {
    if (Array.isArray(db[loggedInUser]?.templates)) return db[loggedInUser].templates;
    if (Array.isArray(db.entrenador?.templates)) return db.entrenador.templates;
    return INITIAL_DB.entrenador.templates;
  }, [db, loggedInUser]);

  const handleClientSelect = (id) => {
    const client = db[id];
    if (!client) return;
    setEditingClientId(id);
    setShowRoutineHistory(false);
    setFollowUpActionTitle('');
    setFollowUpActionDueDate('');
    setEditingDayId(null);
    setCurrentClientId(id);
    setIsEditingClientRoutine(true);
    setClientDetailOnly(true);
    setAdminClientDashboardView('summary');
    setAdminClientEditorView('routine');
    setNewEx({ name: "", s: 3, r: "12", tip: "", mus: "", yt: "", img: "" });
    setSelectedExerciseTemplate("");
  };

  // Admin visual editor states
  const [adminEditingExIdx, setAdminEditingExIdx] = useState(null);
  const [showAddExercisePanel, setShowAddExercisePanel] = useState(false);
  const [iconDropdownOpen, setIconDropdownOpen] = useState(null);
  const [newDayIconDropdownOpen, setNewDayIconDropdownOpen] = useState(false);

  // AI Routine Generator
  const [showAiGenerator, setShowAiGenerator] = useState(false);
  const [aiPromptText, setAiPromptText] = useState("");
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiGeneratedRoutine, setAiGeneratedRoutine] = useState(null);

  // Sync preview: ver datos del servidor antes de restaurar
  const [showSyncPreview, setShowSyncPreview] = useState(false);
  const [syncPreviewData, setSyncPreviewData] = useState(null);
  const [syncPreviewLoading, setSyncPreviewLoading] = useState(false);
  const [aiError, setAiError] = useState("");

  const lastBackPress = useRef(0);
  const [showExitToast, setShowExitToast] = useState(false);
  const lastAppliedUpdateRef = useRef({});
  const pendingWritesRef = useRef({});
  const adminBlurTimerRef = useRef(null);
  const initialSetupDoneRef = useRef(false);
  const isFirebaseAdminRef = useRef(false);
  const loggedInUserRef = useRef(null);

  // RED Y FIREBASE
  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => { window.removeEventListener("online", handleOnline); window.removeEventListener("offline", handleOffline); };
  }, []);

  useEffect(() => {
    if (!db_cloud) {
      setRegistrationConfigLoaded(true);
      return undefined;
    }
    return onSnapshot(doc(db_cloud, 'athlos_public', 'registration'), snap => {
      setAllowUserCreation(snap.exists() ? snap.data().registrationEnabled !== false : true);
      setRegistrationConfigLoaded(true);
    }, configError => {
      warn('Could not read registration availability:', configError.message);
      setAllowUserCreation(false);
      setRegistrationConfigLoaded(true);
    });
  }, []);

  // 🔄 Forzar reconexión de Firestore cuando la app vuelve a primer plano (iOS Safari)
  useEffect(() => {
    if (!db_cloud) return;
    const forceReconnect = () => {
      if (document.visibilityState === 'visible' && loggedInUser) {
        enableNetwork(db_cloud).catch(() => {});
      }
    };
    const handleOnlineReconnect = () => {
      if (loggedInUser) {
        enableNetwork(db_cloud).catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', forceReconnect);
    window.addEventListener('online', handleOnlineReconnect);
    return () => {
      document.removeEventListener('visibilitychange', forceReconnect);
      window.removeEventListener('online', handleOnlineReconnect);
    };
  }, [loggedInUser]);

  // Firebase Authentication is the sole source of session identity and admin claims.
  useEffect(() => {
    if (!firebaseAuth) {
      setAuthReady(true);
      setDataLoaded(true);
      return undefined;
    }
    return onAuthStateChanged(firebaseAuth, async (user) => {
      if (!user) {
        isFirebaseAdminRef.current = false;
        loggedInUserRef.current = null;
        setLoggedInUser(null);
        setCurrentClientId(null);
        setIsFirebaseAdmin(false);
        setIsAdminMode(false);
        setDb({});
        setDataLoaded(true);
        setAuthReady(true);
        initialSetupDoneRef.current = false;
        return;
      }

      const username = String(user.email || '').split('@')[0].toLowerCase();
      try {
        let tokenResult;
        try {
          tokenResult = await user.getIdTokenResult(true);
        } catch (refreshError) {
          warn('Could not refresh Firebase auth token; checking cached claims:', refreshError.message);
          tokenResult = await user.getIdTokenResult();
        }
        isFirebaseAdminRef.current = tokenResult.claims.admin === true;
        loggedInUserRef.current = username;
        setIsFirebaseAdmin(tokenResult.claims.admin === true);
        setIsAdminMode(tokenResult.claims.admin === true);
        setLoggedInUser(username);
        setCurrentClientId(username);
        setDataLoaded(false);
      } catch (authError) {
        isFirebaseAdminRef.current = false;
        loggedInUserRef.current = username;
        warn('Could not read Firebase auth claims:', authError.message);
        setIsFirebaseAdmin(false);
        setIsAdminMode(false);
        setLoggedInUser(username);
        setCurrentClientId(username);
        setDataLoaded(true);
        showErrorRef.current('No se pudieron verificar los permisos de la cuenta. Comprueba la conexión e inicia sesión de nuevo.');
      } finally {
        setAuthReady(true);
      }
    });
  }, []);

  const updateUserInCloud = useCallback((userId, modifierFn) => {
    // Pre-marcar escritura pendiente INMEDIATAMENTE (antes de que React procese setDb)
    // Protege contra onSnapshot sobreescribiendo datos antes de que el callback de setDb se ejecute
    pendingWritesRef.current[userId] = Date.now();
    setDb(prev => {
      const current = prev[userId] || { username: userId, workoutData: { days: [] }, logs: {}, notes: [] };
      const cloned = structuredClone(current);
      let next = modifierFn(cloned);
      const routineChanged = JSON.stringify(current.workoutData) !== JSON.stringify(next.workoutData);
      if (routineChanged && isFirebaseAdminRef.current && userId !== loggedInUserRef.current && Array.isArray(current.workoutData?.days) && current.workoutData.days.length > 0) {
        const previousVersion = {
          id: Date.now(),
          savedAt: new Date().toISOString(),
          days: structuredClone(current.workoutData.days)
        };
        next = { ...next, routineHistory: [previousVersion, ...(Array.isArray(current.routineHistory) ? current.routineHistory : [])].slice(0, 10) };
      }
      
      // Crear hash simple para detectar si es la misma actualización
      const nextStr = JSON.stringify(next);
      const updateKey = `${userId}-${nextStr}`;
      
      if (lastAppliedUpdateRef.current[userId] !== updateKey) {
        lastAppliedUpdateRef.current[userId] = updateKey;
        // Refrescar timestamp de escritura pendiente
        pendingWritesRef.current[userId] = Date.now();
        // With Firestore persistence, setDoc queues locally offline and syncs when back online
        setIsSyncing(true);
        if (db_cloud) {
          setDoc(doc(db_cloud, COLLECTION_NAME, userId), next).then(() => {
            // Grace period: mantener protección 3s contra snapshots obsoletos
            setTimeout(() => {
              delete pendingWritesRef.current[userId];
              setIsSyncing(false);
            }, 3000);
          }).catch((writeErr) => {
            err('❌ Firestore write error for', userId, ':', writeErr.message);
            showErrorRef.current('No se pudieron guardar los cambios. Comprueba la conexión e inténtalo de nuevo.');
            setTimeout(() => {
              delete pendingWritesRef.current[userId];
            }, 3000);
            setIsSyncing(false);
          });
        } else {
          warn('⚠️ Firestore not initialized, data saved locally only');
          delete pendingWritesRef.current[userId];
          setIsSyncing(false);
        }
      }
      
      return { ...prev, [userId]: next };
    });
  }, []);

  const updateFollowUpActions = async (clientId, transform, successMessage) => {
    if (!isFirebaseAdmin || !clientId || !db_cloud) {
      showError('No se pudo guardar el seguimiento. Comprueba el acceso de administrador y la conexión.');
      return false;
    }
    const currentActions = Array.isArray(db[clientId]?.followUpActions) ? db[clientId].followUpActions : [];
    const nextActions = transform(currentActions);
    setIsSyncing(true);
    try {
      await setDoc(doc(db_cloud, ADMIN_FOLLOWUPS_COLLECTION, clientId), {
        actions: nextActions,
        updatedAt: new Date().toISOString()
      }, { merge: true });
      setDb(previous => ({
        ...previous,
        [clientId]: { ...previous[clientId], followUpActions: nextActions }
      }));
      showSuccess(successMessage);
      return true;
    } catch (error) {
      warn('Could not save admin follow-up actions:', error.message);
      showError('No se pudo guardar el seguimiento. Inténtalo de nuevo.');
      return false;
    } finally {
      setIsSyncing(false);
    }
  };

  const addFollowUpAction = async (clientId) => {
    const title = sanitizeInput(followUpActionTitle, 160).trim();
    if (!isFirebaseAdmin || !clientId || !title) {
      showError('Escribe una acción concreta antes de guardarla.');
      return;
    }
    const dueDate = followUpActionDueDate;
    if (dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
      showError('Selecciona una fecha válida.');
      return;
    }
    const action = { id: Date.now(), title, dueDate, status: 'pending', createdAt: new Date().toISOString() };
    const saved = await updateFollowUpActions(clientId, actions => [action, ...actions].slice(0, 50), 'Seguimiento añadido');
    if (saved) {
      setFollowUpActionTitle('');
      setFollowUpActionDueDate('');
    }
  };

  const toggleFollowUpAction = (clientId, actionId) => {
    if (!isFirebaseAdmin) return;
    updateFollowUpActions(clientId, actions => actions.map(action => action.id === actionId
        ? { ...action, status: action.status === 'completed' ? 'pending' : 'completed', completedAt: action.status === 'completed' ? null : new Date().toISOString() }
        : action), 'Estado del seguimiento actualizado');
  };

  const deleteFollowUpAction = (clientId, actionId) => {
    if (!isFirebaseAdmin) return;
    updateFollowUpActions(clientId, actions => actions.filter(action => action.id !== actionId), 'Seguimiento eliminado');
  };

  // NEW: Save color palette preference to user's profile
  const saveUserColorPreference = useCallback((userId, paletteId) => {
    updateUserInCloud(userId, u => ({
      ...u,
      preferredPaletteId: paletteId
    }));
    localStorage.setItem(`athlos_palette_${userId}`, paletteId);
  }, [updateUserInCloud]);

  // NEW: Save motivational phrase (admin only)
  const saveMotivationalPhrase = useCallback((phraseData) => {
    const newPhrase = {
      text: typeof phraseData === 'string' ? phraseData : (phraseData?.text || String(phraseData)),
      timestamp: new Date().toISOString(),
      active: true
    };
    
    const updated = [newPhrase, ...allMotivationalPhrases].slice(0, 20);
    setAllMotivationalPhrases(updated);
    setDailyMotivationalPhrase(newPhrase.text);
    
    // Save to localStorage and cloud
    localStorage.setItem('athlos_motivational_phrases', JSON.stringify(updated));
      if (isFirebaseAdmin) {
      updateUserInCloud(loggedInUser, u => ({
        ...u,
        motivationalPhrases: updated,
        currentMotivationalPhrase: newPhrase.text
      }));
        if (db_cloud) {
          setDoc(doc(db_cloud, 'athlos_public', 'config'), { currentMotivationalPhrase: newPhrase.text, updatedAt: new Date().toISOString() }, { merge: true })
            .catch(writeError => warn('Motivational phrase sync failed:', writeError.message));
        }
    }
    
    showSuccess('Frase motivadora guardada ✨');
  }, [allMotivationalPhrases, isFirebaseAdmin, loggedInUser, updateUserInCloud, showSuccess]);

  // NEW: Delete motivational phrase
  const deleteMotivationalPhrase = useCallback((idx) => {
    const updated = allMotivationalPhrases.filter((_, i) => i !== idx);
    setAllMotivationalPhrases(updated);
    localStorage.setItem('athlos_motivational_phrases', JSON.stringify(updated));
    showSuccess('Frase eliminada');
  }, [allMotivationalPhrases, showSuccess]);

  // Guardar ejercicio personalizado en la biblioteca del entrenador
  const saveCustomExercise = useCallback((exercise) => {
    const newExercise = {
      name: sanitizeInput(exercise.name || '', 50),
      s: parseInt(exercise.s) || 3,
      r: sanitizeInput(String(exercise.r || '12'), 20),
      tip: sanitizeInput(exercise.tip || '', 200),
      mus: sanitizeInput(exercise.mus || '', 30),
      yt: exercise.yt ? sanitizeUrl(exercise.yt) : '',
      img: exercise.img || '',
      createdAt: new Date().toISOString()
    };
    if (!newExercise.name) return;
    setCustomExercises(prev => {
      const exists = prev.findIndex(e => e.name.toLowerCase() === newExercise.name.toLowerCase());
      let updated;
      if (exists > -1) {
        updated = [...prev];
        updated[exists] = { ...updated[exists], ...newExercise };
      } else {
        updated = [newExercise, ...prev];
      }
      localStorage.setItem('athlos_custom_exercises', JSON.stringify(updated));
      if (isFirebaseAdmin) {
        updateUserInCloud(loggedInUser, u => ({ ...u, customExercises: updated }));
      }
      showSuccess(exists > -1 ? 'Ejercicio actualizado en tu biblioteca 📚' : 'Ejercicio guardado en tu biblioteca 📚');
      return updated;
    });
  }, [isFirebaseAdmin, loggedInUser, updateUserInCloud, showSuccess]);

  const deleteCustomExercise = useCallback((idx) => {
    setCustomExercises(prev => {
      const updated = prev.filter((_, i) => i !== idx);
      localStorage.setItem('athlos_custom_exercises', JSON.stringify(updated));
      if (isFirebaseAdmin) {
        updateUserInCloud(loggedInUser, u => ({ ...u, customExercises: updated }));
      }
      return updated;
    });
    showSuccess('Ejercicio eliminado de la biblioteca');
  }, [isFirebaseAdmin, loggedInUser, updateUserInCloud, showSuccess]);

  const saveQuestionnaire = useCallback(async (questionnaireData) => {
    if (!loggedInUser || !db_cloud) {
      throw new Error('No se pudo guardar el cuestionario. Comprueba la sesión y la conexión.');
    }

    const now = new Date().toISOString();
    const normalizeNumber = (value) => {
      const parsed = value === '' || value === null || value === undefined ? '' : Number(value);
      return Number.isFinite(parsed) ? parsed : '';
    };

    const payload = {
      ...questionnaireData,
      name: sanitizeInput(questionnaireData.name || '', 100),
      occupation: sanitizeInput(questionnaireData.occupation || '', 120),
      dailyActivityLevel: sanitizeInput(questionnaireData.dailyActivityLevel || '', 80),
      mainObjective: sanitizeInput(questionnaireData.mainObjective || '', 80),
      deadline: sanitizeInput(questionnaireData.deadline || '', 120),
      injuries: sanitizeInput(questionnaireData.injuries || '', 300),
      surgeries: sanitizeInput(questionnaireData.surgeries || '', 250),
      medicalConditions: sanitizeInput(questionnaireData.medicalConditions || '', 250),
      medication: sanitizeInput(questionnaireData.medication || '', 250),
      trainingPlace: sanitizeInput(questionnaireData.trainingPlace || '', 100),
      equipment: sanitizeInput(questionnaireData.equipment || '', 250),
      trainingExperience: sanitizeInput(questionnaireData.trainingExperience || '', 120),
      basicTechnique: sanitizeInput(questionnaireData.basicTechnique || '', 250),
      mobilityLimits: sanitizeInput(questionnaireData.mobilityLimits || '', 250),
      favoriteExercises: sanitizeInput(questionnaireData.favoriteExercises || '', 250),
      priorityMuscles: sanitizeInput(questionnaireData.priorityMuscles || '', 150),
      sleepQuality: sanitizeInput(questionnaireData.sleepQuality || '', 80),
      extraActivity: sanitizeInput(questionnaireData.extraActivity || '', 200),
      nutritionState: sanitizeInput(questionnaireData.nutritionState || '', 80),
      forbiddenExercises: sanitizeInput(questionnaireData.forbiddenExercises || '', 250),
      additionalNotes: sanitizeInput(questionnaireData.additionalNotes || '', 500),
      age: normalizeNumber(questionnaireData.age),
      weightKg: normalizeNumber(questionnaireData.weightKg),
      heightCm: normalizeNumber(questionnaireData.heightCm),
      commitmentLevel: normalizeNumber(questionnaireData.commitmentLevel),
      trainingDays: normalizeNumber(questionnaireData.trainingDays),
      sessionMinutes: normalizeNumber(questionnaireData.sessionMinutes),
      sleepHours: normalizeNumber(questionnaireData.sleepHours),
      stressLevel: normalizeNumber(questionnaireData.stressLevel),
      stepsDaily: normalizeNumber(questionnaireData.stepsDaily),
      submittedAt: now,
      updatedAt: now,
    };

    const questionnaireUpdate = {
      questionnaire: payload,
      lastActivityAt: now,
      questionnaireRequired: false,
      questionnaireSubmittedAt: now,
      questionnaireUpdatedAt: now,
      questionnaireVersion: 1,
    };

    setIsSyncing(true);
    pendingWritesRef.current[loggedInUser] = Date.now();
    try {
      await setDoc(doc(db_cloud, COLLECTION_NAME, loggedInUser), questionnaireUpdate, { merge: true });
      setDb(prev => ({
        ...prev,
        [loggedInUser]: { ...prev[loggedInUser], ...questionnaireUpdate }
      }));
      setShowQuestionnaire(false);
      setShowOnboarding(false);
      showSuccess('Cuestionario guardado correctamente');
    } catch (saveError) {
      err('❌ Error guardando cuestionario:', saveError.message);
      throw new Error('No se pudo guardar el cuestionario. Comprueba la conexión e inténtalo de nuevo.');
    } finally {
      delete pendingWritesRef.current[loggedInUser];
      setIsSyncing(false);
    }
  }, [loggedInUser, showSuccess]);

  const updateCustomExercise = useCallback((idx, updatedData) => {
    setCustomExercises(prev => {
      const updated = [...prev];
      updated[idx] = { ...updated[idx], ...updatedData, name: sanitizeInput(updatedData.name || updated[idx].name, 50) };
      localStorage.setItem('athlos_custom_exercises', JSON.stringify(updated));
      if (isFirebaseAdmin) {
        updateUserInCloud(loggedInUser, u => ({ ...u, customExercises: updated }));
      }
      return updated;
    });
  }, [isFirebaseAdmin, loggedInUser, updateUserInCloud]);

  // Liberar bloqueo de login cuando expira
  useEffect(() => {
    if (!loginLockedUntil) return;
    const timer = setInterval(() => {
      if (Date.now() >= loginLockedUntil) {
        setLoginLockedUntil(null);
        setLoginAttempts(0);
        setLoginError("Intenta de nuevo");
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [loginLockedUntil]);

  // Authenticated users only: admins may list profiles; clients may fetch only their own.
  useEffect(() => {
    if (!loggedInUser || !db_cloud) {
      setDb({});
      setDataLoaded(true);
      return undefined;
    }
    setDb({});
    setDataLoaded(false);

    if (isFirebaseAdmin) {
      let clientSnapshot = null;
      let followUpSnapshot = new Map();
      let recoverySnapshot = new Map();
      const publishAdminData = () => {
        if (!clientSnapshot) return;
        const cloud = {};
        clientSnapshot.forEach(item => { if (item.id !== '_deleted_users') cloud[item.id] = item.data(); });
        followUpSnapshot.forEach(item => {
          if (cloud[item.id]) cloud[item.id].followUpActions = Array.isArray(item.data().actions) ? item.data().actions : [];
        });
        recoverySnapshot.forEach(item => {
          if (cloud[item.id]) cloud[item.id].passwordRecoveryRequest = item.data();
        });
        setDb(cloud);
        setDataLoaded(true);
      };
      const handleClientSnapshotError = (snapshotError) => {
        warn('Admin Firestore snapshot denied or failed:', snapshotError.message);
        setDb({});
        setDataLoaded(true);
        showErrorRef.current('No se pudieron cargar los clientes. Verifica el rol de administrador en Firebase.');
      };
      const handleAuxSnapshotError = (collectionName, snapshotError) => {
        warn(`Admin Firestore ${collectionName} snapshot failed:`, snapshotError.message);
        showErrorRef.current('No se pudieron cargar algunos datos auxiliares del panel.');
      };
      const clientLoadTimeout = setTimeout(() => {
        if (!clientSnapshot) {
          setDataLoaded(true);
          showErrorRef.current('La carga de clientes está tardando demasiado. Comprueba la conexión e inténtalo de nuevo.');
        }
      }, 15000);
      const unsubClients = onSnapshot(collection(db_cloud, COLLECTION_NAME), snap => {
        clientSnapshot = snap;
        clearTimeout(clientLoadTimeout);
        publishAdminData();
      }, snapshotError => {
        clearTimeout(clientLoadTimeout);
        handleClientSnapshotError(snapshotError);
      });
      const unsubFollowUps = onSnapshot(collection(db_cloud, ADMIN_FOLLOWUPS_COLLECTION), snap => {
        followUpSnapshot = snap;
        publishAdminData();
      }, snapshotError => handleAuxSnapshotError(ADMIN_FOLLOWUPS_COLLECTION, snapshotError));
      const unsubRecoveryRequests = onSnapshot(collection(db_cloud, PASSWORD_RECOVERY_COLLECTION), snap => {
        recoverySnapshot = snap;
        publishAdminData();
      }, snapshotError => handleAuxSnapshotError(PASSWORD_RECOVERY_COLLECTION, snapshotError));
      const unsubPublicConfig = onSnapshot(doc(db_cloud, 'athlos_public', 'config'), snap => {
        setCustomExerciseImages(snap.data()?.customExerciseImages || {});
      }, (snapshotError) => {
        warn('Could not load shared exercise images:', snapshotError.message);
        showErrorRef.current('No se pudieron cargar las imágenes compartidas de ejercicios.');
      });
      return () => {
        clearTimeout(clientLoadTimeout);
        unsubClients();
        unsubFollowUps();
        unsubRecoveryRequests();
        unsubPublicConfig();
      };
    }

    const ownProfileRef = doc(db_cloud, COLLECTION_NAME, loggedInUser);
    const publicConfigRef = doc(db_cloud, 'athlos_public', 'config');
    const unsubUser = onSnapshot(ownProfileRef, (snap) => {
      const currentUid = firebaseAuth?.currentUser?.uid;
      if (!snap.exists() || (snap.data().authUid && snap.data().authUid !== currentUid)) {
        setDb({});
        setDataLoaded(true);
        showErrorRef.current('No se encontró un perfil asociado a esta cuenta. Contacta con el entrenador.');
        return;
      }
      setDb(prev => ({ ...prev, [loggedInUser]: snap.data() }));
      setDataLoaded(true);
    }, (snapshotError) => {
      warn('Client Firestore snapshot denied or failed:', snapshotError.message);
      setDb({});
      setDataLoaded(true);
      showErrorRef.current('No se pudieron cargar tus datos de forma segura.');
    });
    const unsubPublicConfig = onSnapshot(publicConfigRef, (snap) => {
      const config = snap.data() || {};
      const phrase = config.currentMotivationalPhrase;
      if (phrase) setDailyMotivationalPhrase(phrase);
      setCustomExerciseImages(config.customExerciseImages || {});
    }, (snapshotError) => {
      warn('Could not load shared exercise images:', snapshotError.message);
      showErrorRef.current('No se pudieron cargar las imágenes compartidas de ejercicios.');
    });
    return () => { unsubUser(); unsubPublicConfig(); };
  }, [isFirebaseAdmin, loggedInUser]);

  // Sync motivacional phrase in real-time for clients (handled inside onSnapshot for client mode)

  // Resetear estados cuando cambia el día que se edita
  useEffect(() => {
    setNewEx({ name: "", s: 3, r: "12", tip: "", mus: "", yt: "", img: "" });
    setSelectedExerciseTemplate("");
    setSelectedMusculoGroup("");
    setAdminEditingExIdx(null);
    setShowAddExercisePanel(false);
  }, [editingDayId]);

  useEffect(() => {
    if (loggedInUser && db[loggedInUser]) {
      // Solo resetear currentClientId y cargar datos iniciales en el primer load
      // para no sacar al admin del cliente que está editando
      if (!initialSetupDoneRef.current) {
        initialSetupDoneRef.current = true;
        setCurrentClientId(loggedInUser);
        setIsAdminMode(isFirebaseAdmin);
      
        // Load user's color preference
        const saved = localStorage.getItem(`athlos_palette_${loggedInUser}`);
        if (saved) {
          setPreferredPaletteId(saved);
        } else if (db[loggedInUser]?.preferredPaletteId) {
          setPreferredPaletteId(db[loggedInUser].preferredPaletteId);
        }
      
        // Load motivational phrases
        const isCoach = isFirebaseAdmin;
        if (isCoach) {
          const savedPhrases = localStorage.getItem('athlos_motivational_phrases');
          if (savedPhrases) {
            try {
              const phrases = JSON.parse(savedPhrases);
              setAllMotivationalPhrases(phrases);
              if (phrases.length > 0) {
                setDailyMotivationalPhrase(phrases[0].text || phrases[0]);
              }
            } catch (e) {
              warn('Failed to parse motivational phrases:', e.message);
            }
          } else if (db[loggedInUser]?.motivationalPhrases) {
            setAllMotivationalPhrases(db[loggedInUser].motivationalPhrases);
            setDailyMotivationalPhrase(db[loggedInUser].currentMotivationalPhrase || 'La consistencia es la clave del éxito 💪');
          }
        } else {
          // Clientes: leer frase del entrenador desde Firestore (tiempo real via onSnapshot)
          const coachData = db['entrenador'];
          if (coachData?.currentMotivationalPhrase) {
            setDailyMotivationalPhrase(coachData.currentMotivationalPhrase);
          }
        }

        // Cargar biblioteca de ejercicios personalizados del entrenador
        if (isFirebaseAdmin) {
          const savedCustomEx = localStorage.getItem('athlos_custom_exercises');
          if (savedCustomEx) {
            try {
              setCustomExercises(JSON.parse(savedCustomEx));
            } catch (e) {
              warn('Failed to parse custom exercises:', e.message);
            }
          } else if (db[loggedInUser]?.customExercises) {
            setCustomExercises(db[loggedInUser].customExercises);
          }
        }

        // Cuestionario para clientes nuevos y onboarding posterior
        if (!isFirebaseAdmin) {
                const currentUser = db[loggedInUser];
                const clientLogs = currentUser?.logs || {};
                const hasAnyLogs = Object.values(clientLogs).some(arr => Array.isArray(arr) && arr.length > 0);
                const onboardingSeen = localStorage.getItem(`athlos_onboarding_${loggedInUser}`);
                if (currentUser?.questionnaireRequired === true) {
                  setShowQuestionnaire(true);
                  setShowOnboarding(false);
                } else {
                  setShowQuestionnaire(false);
                  if (!hasAnyLogs && !onboardingSeen) {
                    setShowOnboarding(true);
                  }
                }
        }
      }
    }
  }, [loggedInUser, db, isFirebaseAdmin]);

  const authenticate = async () => {
    if (isAuthenticating) return;
    if (loginLockedUntil && Date.now() < loginLockedUntil) {
      const minutesLeft = Math.ceil((loginLockedUntil - Date.now()) / 60000);
      setLoginError(`Demasiados intentos. Intenta en ${minutesLeft} minuto(s)`);
      return;
    }
    setLoginError("");
    const input = loginUser.toLowerCase().trim();
    if (!/^[a-z0-9_-]{3,50}$/.test(input) || !firebaseAuth) {
      setLoginError('Introduce un usuario válido.');
      return;
    }
    setIsAuthenticating(true);
    try {
      await setPersistence(firebaseAuth, keepLoggedIn ? browserLocalPersistence : browserSessionPersistence);
      await signInWithEmailAndPassword(firebaseAuth, `${input}${AUTH_EMAIL_DOMAIN}`, loginPass);
      setLoginAttempts(0);
      setLoginLockedUntil(null);
      setLoginPass('');
    } catch (error) {
      const newAttempts = loginAttempts + 1;
      setLoginAttempts(newAttempts);
      if (newAttempts >= LOGIN_MAX_ATTEMPTS) {
        const lockDuration = LOGIN_LOCKOUT_BASE_MS * Math.min(2 ** Math.floor(newAttempts / LOGIN_MAX_ATTEMPTS - 1), 6);
        setLoginLockedUntil(Date.now() + lockDuration);
        setLoginError(`Demasiados intentos. Intenta de nuevo en ${Math.ceil(lockDuration / 60000)} minuto(s).`);
      } else if (['auth/user-not-found', 'auth/invalid-credential'].includes(error.code)) {
        setLoginError('Usuario o contraseña incorrectos. Si tu cuenta es anterior a esta actualización, solicita la migración al entrenador.');
      } else if (error.code === 'auth/wrong-password') {
        setLoginError(`Usuario o contraseña incorrectos (${newAttempts}/${LOGIN_MAX_ATTEMPTS})`);
      } else {
        setLoginError('No se pudo iniciar sesión. Comprueba la conexión e inténtalo de nuevo.');
      }
      warn('Firebase sign-in failed:', error.code || error.message);
    } finally {
      setIsAuthenticating(false);
    }
  };

  const changePassword = async () => {
    // Validar contraseña actual
    if (!pwdCurrent || !pwdNew || !pwdConfirm) {
      setPwdError("Todos los campos son obligatorios");
      return;
    }
    
    // Validar que la nueva contraseña sea fuerte
    if (!validatePassword(pwdNew)) {
      setPwdError("Mínimo 8 caracteres, al menos una letra y un número");
      return;
    }
    
    // Verificar que las contraseñas coincidan
    if (pwdNew !== pwdConfirm) {
      setPwdError("Las contraseñas no coinciden");
      return;
    }
    
    try {
      const user = firebaseAuth?.currentUser;
      if (!user?.email) throw new Error('Sesión no disponible');
      const credential = EmailAuthProvider.credential(user.email, pwdCurrent);
      await reauthenticateWithCredential(user, credential);
      await updatePassword(user, pwdNew);
      setPwdError("");
      setPwdSuccess("Contraseña actualizada correctamente ✓");
      setTimeout(() => {
        setPwdCurrent("");
        setPwdNew("");
        setPwdConfirm("");
        setPwdSuccess("");
        setShowPasswordModal(false);
      }, 2000);
    } catch (error) {
      warn('Password update failed:', error.code || error.message);
      setPwdError(error.code === 'auth/wrong-password' || error.code === 'auth/invalid-credential'
        ? 'La contraseña actual es incorrecta.'
        : error.code === 'auth/requires-recent-login'
          ? 'Vuelve a iniciar sesión y repite el cambio.'
          : 'Error al actualizar la contraseña. Intenta de nuevo.');
    }
  };

  // 🔐 Session inactivity timeout (30 min)
  const INACTIVITY_TIMEOUT_MS = 30 * 60 * 1000;
  const inactivityTimerRef = useRef(null);
  useEffect(() => {
    if (!loggedInUser || isAdminMode) return;
    const resetTimer = () => {
      if (inactivityTimerRef.current) clearTimeout(inactivityTimerRef.current);
      inactivityTimerRef.current = setTimeout(() => {
        initialSetupDoneRef.current = false;
        signOut(firebaseAuth).catch(() => {});
        sessionStorage.removeItem("athlos_session_start");
        setDataLoaded(false);
        showError('Sesión cerrada por inactividad');
      }, INACTIVITY_TIMEOUT_MS);
    };
    const events = ['click', 'keydown', 'scroll', 'touchstart', 'mousemove'];
    events.forEach(e => window.addEventListener(e, resetTimer, { passive: true }));
    resetTimer();
    return () => {
      events.forEach(e => window.removeEventListener(e, resetTimer));
      if (inactivityTimerRef.current) clearTimeout(inactivityTimerRef.current);
    };
  }, [loggedInUser, isAdminMode]);

  const signOutUser = () => {
    if (!window.confirm('¿Seguro que quieres cerrar sesión?')) return;
    initialSetupDoneRef.current = false;
    setIsEditingClientRoutine(false);
    setEditingClientId(null);
    setEditingDayId(null);
    setSelectedDay(null);
    setActiveTab("home");
    signOut(firebaseAuth).catch(error => showError('No se pudo cerrar sesión: ' + error.message));
    sessionStorage.removeItem("athlos_session_start");
    // Limpiar datos específicos del usuario
    const keysToRemove = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && (key.startsWith('athlos_palette_') || key.startsWith('athlos_custom_') || key.startsWith('athlos_motivational'))) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach(k => localStorage.removeItem(k));
    setDataLoaded(false);
  };

  const modifyDayData = (id, field, val) => {
    const targetClientId = editingClientId || currentClientId;
    updateUserInCloud(targetClientId, u => ({ ...u, workoutData: { ...u.workoutData, days: (Array.isArray(u.workoutData?.days) ? u.workoutData.days : []).map(d => d.id === id ? {...d, [field]: sanitizeInput(val)} : d) } }));
  };
  const modifyClientData = (field, val) => updateUserInCloud(currentClientId, u => ({ ...u, [field]: sanitizeInput(val) }));
  const addExerciseToDay = (exercise, saveToLibrary = false) => {
    const targetClientId = editingClientId || currentClientId;
    const safeExercise = {
      ...exercise,
      name: sanitizeInput(String(exercise?.name || '').trim(), 50),
      s: safeParseSerries(exercise?.s),
      mus: sanitizeInput(exercise?.mus || '', 30),
      tip: sanitizeInput(exercise?.tip || '', 200),
      yt: exercise?.yt ? sanitizeUrl(exercise.yt) : '',
      img: exercise?.img || ''
    };

    if (!safeExercise.name) {
      showError('Escribe el nombre del ejercicio antes de añadirlo.');
      return false;
    }
    if (!isFirebaseAdmin || !targetClientId || editingDayId === null) {
      showError('Selecciona un día de rutina válido antes de añadir el ejercicio.');
      return false;
    }
    if (!appendExerciseToWorkoutDay(db[targetClientId], editingDayId, safeExercise)) {
      showError('No se encontró el día seleccionado. Vuelve a abrir la rutina e inténtalo de nuevo.');
      return false;
    }

    updateUserInCloud(targetClientId, user => appendExerciseToWorkoutDay(user, editingDayId, safeExercise) || user);
    if (saveToLibrary) {
      saveCustomExercise(safeExercise);
    } else {
      showSuccess('Ejercicio agregado ✓');
    }
    return true;
  };
  const modifyExerciseData = (dayId, idx, field, val) => {
    const targetClientId = editingClientId || currentClientId;
    updateUserInCloud(targetClientId, u => { 
      const days = [...(Array.isArray(u.workoutData?.days) ? u.workoutData.days : [])]; 
      const dIdx = days.findIndex(d => d.id === dayId); 
      if(dIdx > -1 && Array.isArray(days[dIdx].exercises) && days[dIdx].exercises[idx]) { 
        let sanitized;
        
        // 🔐 Validated sanitization based on field type
        if (field === 'superset') {
          // Boolean field — don't sanitize as text
          sanitized = val === true || val === 'true';
        } else if (field === 'yt') {
          sanitized = sanitizeUrl(val);
        } else if (field === 'img') {
          // Images: validate URL or allow base64 data URLs
          sanitized = (val && (val.startsWith('data:image/') || val.startsWith('http://') || val.startsWith('https://') || val.startsWith('/'))) ? val : '';
        } else if (field === 's') {
          // Series: 1-10 range
          sanitized = safeParseSerries(val);
        } else if (field === 'r') {
          // Reps: validate format (can be "8-10", "12", "Fallo")
          sanitized = sanitizeInput(val, 50);
        } else {
          // Other fields: sanitize as text
          sanitized = sanitizeInput(val, 200);
        }
        
        days[dIdx].exercises[idx] = { ...days[dIdx].exercises[idx], [field]: sanitized }; 
      } 
      return { ...u, workoutData: { ...u.workoutData, days } }; 
    });
  };

  const createExerciseSuperset = (dayId, exerciseIndex) => {
    const targetClientId = editingClientId || currentClientId;
    const updatedProfile = setExerciseSuperset(db[targetClientId], dayId, exerciseIndex, true);
    if (!isFirebaseAdmin || !updatedProfile) {
      showError('No se pudo crear la superserie. Debe haber dos ejercicios consecutivos sin otra superserie.');
      return;
    }

    const exercises = updatedProfile.workoutData.days.find(day => String(day.id) === String(dayId)).exercises;
    const firstExercise = String(exercises[exerciseIndex]?.name || 'Ejercicio 1');
    const secondExercise = String(exercises[exerciseIndex + 1]?.name || 'Ejercicio 2');
    updateUserInCloud(targetClientId, user => setExerciseSuperset(user, dayId, exerciseIndex, true) || user);
    showSuccess(`Superserie creada: ${firstExercise} + ${secondExercise}`);
  };
  
  const removeExerciseFromDay = (dayId, exIdx) => {
    const targetClientId = editingClientId || currentClientId;
    const exercise = db[targetClientId]?.workoutData?.days
      ?.find(day => String(day.id) === String(dayId))
      ?.exercises?.[exIdx];
    if (!isFirebaseAdmin || !exercise) {
      showError('No se encontró el ejercicio seleccionado. Actualiza la rutina e inténtalo de nuevo.');
      return;
    }
    if (!window.confirm(`¿Eliminar "${exercise.name}" de este día?`)) return;
    const updatedProfile = removeExerciseFromWorkoutDay(db[targetClientId], dayId, exIdx);
    if (!updatedProfile) {
      showError('No se pudo eliminar el ejercicio. Actualiza la rutina e inténtalo de nuevo.');
      return;
    }

    updateUserInCloud(targetClientId, user => removeExerciseFromWorkoutDay(user, dayId, exIdx) || user);
    setAdminEditingExIdx(current => current === exIdx ? null : current > exIdx ? current - 1 : current);
    showSuccess('Ejercicio eliminado ✓');
  };

  const removeDayFromRoutine = (dayId) => {
    const targetClientId = editingClientId || currentClientId;
    updateUserInCloud(targetClientId, u => {
      const days = Array.isArray(u.workoutData?.days) ? u.workoutData.days : [];
      const filtered = days.filter(d => d.id !== dayId);
      return { ...u, workoutData: { ...u.workoutData, days: filtered } };
    });
    setEditingDayId(null);
    showSuccess("Día eliminado");
  };

  // Drag & Drop reorder days
  const reorderDays = useCallback((fromId, toId) => {
    if (fromId === toId) return;
    const targetClientId = editingClientId || currentClientId;
    updateUserInCloud(targetClientId, u => {
      const days = [...(Array.isArray(u.workoutData?.days) ? u.workoutData.days : [])];
      const fromIdx = days.findIndex(d => d.id === fromId);
      const toIdx = days.findIndex(d => d.id === toId);
      if (fromIdx === -1 || toIdx === -1) return u;
      const [moved] = days.splice(fromIdx, 1);
      days.splice(toIdx, 0, moved);
      return { ...u, workoutData: { ...u.workoutData, days } };
    });
  }, [editingClientId, currentClientId, updateUserInCloud]);

  const handleDayTouchStart = useCallback((e, dayId) => {
    touchTimerRef.current = setTimeout(() => {
      setTouchDragState(dayId);
      setDraggedDayId(dayId);
      if (navigator.vibrate) navigator.vibrate(30);
    }, 400);
  }, []);

  const handleDayTouchMove = useCallback((e) => {
    if (!touchDragState) return;
    e.preventDefault();
    const touch = e.touches[0];
    const el = document.elementFromPoint(touch.clientX, touch.clientY);
    const dayEl = el?.closest('[data-day-id]');
    if (dayEl) setDragOverDayId(Number(dayEl.dataset.dayId));
  }, [touchDragState]);

  const handleDayTouchEnd = useCallback(() => {
    clearTimeout(touchTimerRef.current);
    if (touchDragState && dragOverDayId && touchDragState !== dragOverDayId) {
      reorderDays(touchDragState, dragOverDayId);
    }
    setTouchDragState(null);
    setDraggedDayId(null);
    setDragOverDayId(null);
  }, [touchDragState, dragOverDayId, reorderDays]);

  const selectExerciseTemplate = (exName, fromAthlos = false) => {
    const source = fromAthlos ? ATHLOS_FORGE_EXERCISES : EJERCICIOS_PREDEFINIDOS;
    const template = source.find(e => e.name === exName);
    if (template) {
      const tip = template.coaching || template.tip || "";
      setNewEx({ name: template.name, s: 3, r: "12", tip: tip, mus: template.mus, yt: template.yt, img: customExerciseImages[template.name] || template.img });
      setSelectedExerciseTemplate(exName);
    }
  };
  
  const getExercisesByMuscleGroup = (group, source = EJERCICIOS_PREDEFINIDOS) => {
    return source.filter(e => e.mus === group).sort((a, b) => a.name.localeCompare(b.name));
  };

  const removeClientAccount = async () => {
    if (isFirebaseAdmin || !firebaseFunctions) return;
    setIsSyncing(true);
    try {
      await httpsCallable(firebaseFunctions, 'deleteOwnClientAccount')({});
      await signOut(firebaseAuth);
      setDb({});
      showSuccess('Cuenta eliminada');
    } catch (error) {
      setIsSyncing(false);
      showError('No se pudo eliminar la cuenta. Inténtalo de nuevo.');
      warn('Self account deletion failed:', error.message);
    }
  };

  const deleteClientFromAdmin = async (clientId) => {
    if (!isFirebaseAdmin || clientId === loggedInUser) {
      showError("No puedes eliminar el admin");
      return;
    }
    
    setIsSyncing(true);
    try {
      // Si el usuario actual era el eliminado, CAMBIAR PRIMERO a entrenador
      if (currentClientId === clientId) {
        setCurrentClientId('entrenador');
      }
      
      // Si estábamos editando ese cliente, volver al admin
      if (editingClientId === clientId) {
        setEditingClientId(null);
        setIsEditingClientRoutine(false);
      }
      
      if (!firebaseFunctions) throw new Error('Cloud Functions no está disponible');
      await httpsCallable(firebaseFunctions, 'adminDeleteClient')({ username: clientId });
      
      // FINALMENTE eliminar del estado local
      setDb(prev => { 
        const n = {...prev}; 
        delete n[clientId]; 
        return n; 
      });
      
      setIsSyncing(false);
      setShowDeleteConfirmModal(false);
      setClientToDelete(null);
      showSuccess(`${clientId} eliminado permanentemente`);
    } catch (e) {
      setIsSyncing(false);
      showError("Error al eliminar cliente");
    }
  };

  // PREVISUALIZAR DATOS DEL SERVIDOR antes de restaurar
  const fetchSyncPreview = async () => {
    if (!db_cloud) { showError("Firestore no disponible"); return; }
    setSyncPreviewLoading(true);
    setSyncPreviewData(null);
    try {
      await enableNetwork(db_cloud);
      const snap = await getDocs(collection(db_cloud, COLLECTION_NAME));
      const cloud = {};
      snap.forEach(d => { if (d.id !== '_deleted_users') cloud[d.id] = d.data(); });
      if (Object.keys(cloud).length > 0) {
        // Comparar local vs cloud para cada cliente
        const comparison = {};
        Object.keys(cloud).filter(k => k !== 'entrenador').forEach(k => {
          const cloudDays = Array.isArray(cloud[k].workoutData?.days) ? cloud[k].workoutData.days : [];
          const localDays = Array.isArray(db[k]?.workoutData?.days) ? db[k].workoutData.days : [];
          const cloudLogs = Object.values(cloud[k].logs || {}).flat().length;
          const localLogs = Object.values(db[k]?.logs || {}).flat().length;
          comparison[k] = {
            name: cloud[k].name || k,
            cloudDays: cloudDays.length,
            localDays: localDays.length,
            cloudDayTitles: cloudDays.map(d => d.title || 'Sin título'),
            localDayTitles: localDays.map(d => d.title || 'Sin título'),
            cloudExercises: cloudDays.reduce((sum, d) => sum + (Array.isArray(d.exercises) ? d.exercises.length : 0), 0),
            localExercises: localDays.reduce((sum, d) => sum + (Array.isArray(d.exercises) ? d.exercises.length : 0), 0),
            cloudLogs,
            localLogs,
            hasMoreDataInCloud: cloudDays.length > localDays.length || cloudLogs > localLogs,
            isDifferent: JSON.stringify(cloudDays) !== JSON.stringify(localDays)
          };
        });
        setSyncPreviewData({ cloud, comparison });
        setShowSyncPreview(true);
      } else {
        showError("No se encontraron datos en el servidor");
      }
    } catch (e) {
      err('Error al consultar servidor:', e);
      showError("Error de conexión con el servidor");
    }
    setSyncPreviewLoading(false);
  };

  // RESTAURAR DATOS DESDE FIRESTORE (confirmar después de preview)
  const forceReloadFromServer = async () => {
    if (!db_cloud) {
      showError("Firestore no disponible");
      return;
    }
    setIsForceReloading(true);
    try {
      // Forzar reconexión para obtener datos frescos del servidor
      await enableNetwork(db_cloud);
      const snap = await getDocs(collection(db_cloud, COLLECTION_NAME));
      const cloud = {};
      snap.forEach(d => { 
        if (d.id !== '_deleted_users') {
          cloud[d.id] = d.data(); 
        }
      });
      if (Object.keys(cloud).length > 0) {
        setDb(cloud);
        showSuccess(`Datos restaurados del servidor (${Object.keys(cloud).filter(k => k !== 'entrenador').length} clientes)`);
      } else {
        showError("No se encontraron datos en el servidor");
      }
    } catch (e) {
      err('Error al restaurar:', e);
      showError("Error de conexión con el servidor");
    }
    setIsForceReloading(false);
    setShowSyncPreview(false);
    setSyncPreviewData(null);
  };

  const addLogRecord = useCallback((exName, weight, reps, metadata = {}) => {
    const parsedSet = parseWorkoutSetInput(weight, reps);
    if (!parsedSet) {
      showError('Introduce un peso y unas repeticiones válidos.');
      return false;
    }
    const { weight: validatedWeight, reps: validatedReps } = parsedSet;
    
    const dateStr = formatDateLog();
    const sessionDayKey = toLocalDateKey(parseDateLog(dateStr));
    const existingTrainingDates = getTrainingDateKeys(db[currentClientId]?.logs, db[currentClientId]?.trainingDaysHistory);
    const rewardKey = `${currentClientId}:${sessionDayKey}`;
    const isNewTrainingDay = !isFirebaseAdmin
      && !existingTrainingDates.has(sessionDayKey)
      && !rewardedTrainingDaysRef.current.has(rewardKey);
    const rir = metadata.rir === '' || metadata.rir === undefined ? null : Number(metadata.rir);
    const restSeconds = Number(metadata.restSeconds) || 0;
    if ((rir !== null && (!Number.isInteger(rir) || rir < 0 || rir > 10)) || restSeconds < 0 || restSeconds > 600) {
      showError('RIR o descanso no válido');
      return false;
    }
    const logEntry = { weight: validatedWeight, reps: validatedReps, date: dateStr, id: Date.now(), rir, restSeconds };
    
    // Validate log structure with AJV
    const validation = validateLogAJV(logEntry);
    if (!validation.valid) {
      warn("⚠️ Log validation failed:", validation.errors);
      showError("Datos inválidos");
      return false;
    }
    
    updateUserInCloud(currentClientId, (u) => {
      const logs = u.logs || {};
      return {
        ...u,
        lastActivityAt: new Date().toISOString(),
        trainingDaysHistory: recordTrainingDay(u.trainingDaysHistory, sessionDayKey),
        logs: { ...logs, [sanitizeInput(exName)]: [logEntry, ...(Array.isArray(logs[exName]) ? logs[exName] : [])].slice(0, MAX_LOG_ENTRIES) }
      };
    });
    if (isNewTrainingDay) {
      rewardedTrainingDaysRef.current.add(rewardKey);
      const completedDays = existingTrainingDates.size + 1;
      const achievement = getWorkoutAchievementAtCount(completedDays);
      const dayLabel = completedDays === 1 ? 'día entrenado' : 'días entrenados';
      showSuccess(achievement
        ? `¡Medalla desbloqueada: ${achievement.title}! ${completedDays} ${dayLabel}.`
        : `¡Medalla del día! Ya llevas ${completedDays} ${dayLabel}.`);
    } else {
      showSuccess("Serie registrada");
    }
    return true;
  }, [currentClientId, db, isFirebaseAdmin, updateUserInCloud, showError, showSuccess]);

  const updateLogRecord = useCallback((exName, logId, values) => {
    const parsedSet = parseWorkoutSetInput(values.weight, values.reps);
    const rir = values.rir === '' ? null : Number(values.rir);
    if (!parsedSet || (rir !== null && (!Number.isInteger(rir) || rir < 0 || rir > 10))) {
      showError('Peso, repeticiones o RIR no válidos');
      return false;
    }
    const { weight, reps } = parsedSet;
    updateUserInCloud(currentClientId, user => ({
      ...user,
      logs: {
        ...user.logs,
        [exName]: (Array.isArray(user.logs?.[exName]) ? user.logs[exName] : []).map(entry => entry.id === logId
          ? { ...entry, weight, reps, rir }
          : entry)
      }
    }));
    showSuccess('Serie actualizada');
    return true;
  }, [currentClientId, updateUserInCloud, showError, showSuccess]);

  const deleteLogRecord = useCallback((exName, logId) => {
    updateUserInCloud(currentClientId, u => ({ ...u, logs: { ...u.logs, [exName]: (Array.isArray(u.logs?.[exName]) ? u.logs[exName] : []).filter(l => l.id !== logId) } }));
    showSuccess('Serie eliminada');
  }, [currentClientId, updateUserInCloud, showSuccess]);
  
  const addExerciseNote = useCallback((exName, noteText) => {
    const dateStr = formatDateLog();
    const sanitized = sanitizeInput(noteText);
    if (!sanitized.trim()) return;
    updateUserInCloud(currentClientId, (u) => {
      const exNotes = u.exerciseNotes || {};
      return { ...u, exerciseNotes: { ...exNotes, [exName]: [{ text: sanitized, date: dateStr, id: Date.now() }, ...(Array.isArray(exNotes[exName]) ? exNotes[exName] : [])].slice(0, 20) } };
    });
  }, [currentClientId, updateUserInCloud]);

  const addExerciseFeedback = useCallback((feedbackEntry) => {
    if (!currentClientId || isFirebaseAdmin || !feedbackEntry?.reaction) return;
    const days = db[currentClientId]?.workoutData?.days || [];
    const dayTitle = days.find(day => day.id === feedbackEntry.dayId)?.title || feedbackEntry.dayTitle || '';
    const feedback = {
      ...feedbackEntry,
      exerciseName: sanitizeInput(String(feedbackEntry.exerciseName || ''), 100),
      dayTitle: sanitizeInput(String(dayTitle), 120),
      comment: sanitizeInput(String(feedbackEntry.comment || ''), 240),
      createdAt: new Date().toISOString(),
      status: 'new'
    };
    updateUserInCloud(currentClientId, user => ({
      ...user,
      lastActivityAt: feedback.createdAt,
      exerciseFeedback: [feedback, ...(Array.isArray(user.exerciseFeedback) ? user.exerciseFeedback : [])].slice(0, 30)
    }));
    showSuccess('Opinión enviada al entrenador');
  }, [currentClientId, db, isFirebaseAdmin, updateUserInCloud, showSuccess]);

  const updateExerciseFeedbackStatus = (clientId, feedbackId, status) => {
    if (!isFirebaseAdmin || !['reviewed', 'resolved', 'new'].includes(status)) return;
    updateUserInCloud(clientId, user => ({
      ...user,
      exerciseFeedback: (Array.isArray(user.exerciseFeedback) ? user.exerciseFeedback : []).map(item => item.id === feedbackId
        ? { ...item, status, reviewedAt: status === 'new' ? null : new Date().toISOString() }
        : item)
    }));
    showSuccess(status === 'resolved' ? 'Feedback marcado como resuelto' : status === 'reviewed' ? 'Feedback marcado como revisado' : 'Feedback reabierto');
  };

  const openFeedbackExercise = (clientId, dayId, exerciseName) => {
    if (!isFirebaseAdmin || !dayId) return;
    const targetDay = (Array.isArray(db[clientId]?.workoutData?.days) ? db[clientId].workoutData.days : []).find(day => day.id === dayId);
    const targetExerciseIndex = (Array.isArray(targetDay?.exercises) ? targetDay.exercises : []).findIndex(exercise => exercise.name === exerciseName);
    setEditingClientId(clientId);
    setCurrentClientId(clientId);
    setEditingDayId(dayId);
    setClientDetailOnly(false);
    setIsEditingClientRoutine(true);
    window.setTimeout(() => {
      const target = targetExerciseIndex >= 0
        ? document.getElementById(`admin-exercise-${dayId}-${targetExerciseIndex}`)
        : document.getElementById('admin-client-routine-editor');
      target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 150);
  };
  
  const addNoteRecord = () => {
    if (!noteText || !noteText.trim()) {
      showError('Escribe una nota antes de guardarla.');
      return;
    }
    
    const sanitized = sanitizeInput(noteText, 500);
    if (!sanitized.trim()) {
      showError('La nota no contiene texto válido.');
      return;
    }
    
    const dateStr = formatDateLog();
    const noteEntry = { text: sanitized, date: dateStr, id: Date.now() };
    
    updateUserInCloud(currentClientId, (u) => ({ 
      ...u, 
      lastActivityAt: new Date().toISOString(),
      notes: [noteEntry, ...(Array.isArray(u.notes) ? u.notes : [])].slice(0, 50) 
    }));
    setNoteText("");
    showSuccess('Nota guardada');
  };

  const handleAiCoachReply = async (noteId, text) => {
    setLoadingAiNoteId(noteId);
    const clientName = db[currentClientId]?.name || "Cliente";
    const reply = await callGeminiAPI(`El cliente ${clientName} dice: "${text}". Responde como su entrenador con un mensaje motivador de 2 líneas con algún emoji.`);
    if (reply) {
      updateUserInCloud(currentClientId, (userData) => ({
        ...userData, notes: (Array.isArray(userData.notes) ? userData.notes : []).map(n => n.id === noteId ? { ...n, aiReply: reply.trim() } : n)
      }));
    }
    setLoadingAiNoteId(null);
  };

  const handleChangePassword = changePassword;

  const adminResetClientPassword = async () => {
    if (!clientInfoTarget || !isAdminMode) return;
    if (!adminResetPwd || !adminResetPwdConfirm) {
      setAdminResetError("Todos los campos son obligatorios");
      return;
    }
    if (!validatePassword(adminResetPwd)) {
      setAdminResetError("Mínimo 8 caracteres, al menos una letra y un número");
      return;
    }
    if (adminResetPwd !== adminResetPwdConfirm) {
      setAdminResetError("Las contraseñas no coinciden");
      return;
    }
    try {
      if (!firebaseFunctions) throw new Error('Cloud Functions no está disponible');
      await httpsCallable(firebaseFunctions, 'adminResetClientPassword')({ username: clientInfoTarget, password: adminResetPwd });
      setAdminResetError("");
      setAdminResetSuccess("Contraseña actualizada correctamente ✓");
      setTimeout(() => {
        setAdminResetPwd("");
        setAdminResetPwdConfirm("");
        setAdminResetSuccess("");
      }, 2000);
    } catch (error) {
      warn('Admin password reset failed:', error.message);
      setAdminResetError('No se pudo actualizar la contraseña. Comprueba la conexión y el despliegue de Functions.');
    }
  };

  const startTimerHook = useCallback((s) => { setTimerDuration(s); setTimerKey((k) => k + 1); }, []);
  const openImageManagerCb = useCallback((dayId, exName) => { setImageManagerTarget({ dayId, exName }); setImageManagerOpen(true); }, []);
  const renderAdminExerciseCard = (ex, idx, exercises) => (
    <>
      <div id={`admin-exercise-${editingDayId}-${idx}`} className="relative h-44 bg-zinc-800">
        <img src={ex.img || FALLBACK_IMG} alt="" className="w-full h-full object-cover" loading="lazy" decoding="async" onError={imgError} />
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent" />
        <div className="absolute top-3 left-3 flex gap-2">
          <button onClick={() => { setImageManagerTarget({ dayId: editingDayId, exName: ex.name }); setImageManagerOpen(true); }} className="bg-black/60 backdrop-blur-sm p-2 rounded-xl text-white flex items-center gap-1 active:scale-95"><Camera size={14}/><span className="text-[8px] font-bold">Imagen</span></button>
        </div>
        <div className="absolute top-3 right-3 flex gap-1.5">
          {idx > 0 && <button onClick={() => updateUserInCloud(editingClientId, u => { const days = [...(u.workoutData?.days || [])]; const dIdx = days.findIndex(d => d.id === editingDayId); if(dIdx > -1) { const exes = [...(days[dIdx].exercises || [])]; [exes[idx-1], exes[idx]] = [exes[idx], exes[idx-1]]; days[dIdx].exercises = exes; } return { ...u, workoutData: { ...u.workoutData, days } }; })} className="bg-black/60 backdrop-blur-sm p-2 rounded-xl text-amber-500 active:scale-90"><ArrowLeft size={14}/></button>}
          {idx < exercises.length - 1 && <button onClick={() => updateUserInCloud(editingClientId, u => { const days = [...(u.workoutData?.days || [])]; const dIdx = days.findIndex(d => d.id === editingDayId); if(dIdx > -1) { const exes = [...(days[dIdx].exercises || [])]; [exes[idx], exes[idx+1]] = [exes[idx+1], exes[idx]]; days[dIdx].exercises = exes; } return { ...u, workoutData: { ...u.workoutData, days } }; })} className="bg-black/60 backdrop-blur-sm p-2 rounded-xl text-amber-500 active:scale-90"><ChevronRight size={14}/></button>}
          <button onClick={() => setAdminEditingExIdx(adminEditingExIdx === idx ? null : idx)} className={`backdrop-blur-sm p-2 rounded-xl active:scale-90 ${adminEditingExIdx === idx ? 'bg-amber-500 text-black' : 'bg-black/60 text-white'}`}><Edit3 size={14}/></button>
          <button type="button" aria-label={`Eliminar ${String(ex.name || 'ejercicio')}`} title="Eliminar ejercicio" onClick={() => removeExerciseFromDay(editingDayId, idx)} className="bg-red-500/80 backdrop-blur-sm p-2 rounded-xl text-white active:scale-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300"><Trash2 size={14}/></button>
        </div>
        <div className="absolute bottom-3 left-4 text-white">
          <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded bg-amber-500 text-black inline-block mb-1">{String(ex.mus || "Fuerza")}</span>
          <h4 className="text-lg font-black leading-tight">{String(ex.name || "")}</h4>
        </div>
        {ex.yt && <a href={ex.yt} target="_blank" rel="noreferrer" className="absolute bottom-3 right-4 bg-white/20 p-2.5 rounded-xl text-white hover:bg-red-500 transition-colors"><Youtube size={18}/></a>}
      </div>
      <div className="p-5">
        <div className="grid grid-cols-2 gap-3 mb-4">
          <div className="bg-zinc-800 p-3 rounded-xl text-center">
            <p className="text-[9px] text-zinc-500 font-bold uppercase">Series</p>
            <p className="text-xl font-black text-amber-500">{String(ex.s || 3)}</p>
          </div>
          <div className="bg-zinc-800 p-3 rounded-xl text-center">
            <p className="text-[9px] text-zinc-500 font-bold uppercase">Reps</p>
            <p className="text-xl font-black text-amber-500">{String(ex.r || "12")}</p>
          </div>
        </div>
        {ex.tip && (
          <div className="bg-amber-500/10 border border-amber-500/20 p-4 rounded-2xl flex gap-3 mt-4">
            <Info size={16} className="text-amber-500 shrink-0 mt-0.5"/>
            <p className="text-xs italic text-zinc-400 leading-relaxed">"{String(ex.tip)}"</p>
          </div>
        )}
        {adminEditingExIdx === idx && (
          <div className="mt-4 pt-4 border-t border-zinc-700 space-y-3 animate-in slide-in-from-top-2 duration-200">
            <div>
              <label className="text-[8px] text-amber-500 uppercase font-black block mb-1">Nombre</label>
              <input key={`ex-name-${editingDayId}-${idx}`} defaultValue={String(ex.name || "")} onBlur={e => modifyExerciseData(editingDayId, idx, 'name', e.target.value)} className="w-full bg-zinc-800 p-3 rounded-xl font-bold text-white text-sm outline-none border border-zinc-700 focus:border-amber-500" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[8px] text-amber-500 uppercase font-black block mb-1">Series</label>
                <input type="number" key={`ex-s-${editingDayId}-${idx}`} defaultValue={String(ex.s || 3)} onBlur={e => modifyExerciseData(editingDayId, idx, 's', e.target.value)} className="w-full bg-zinc-800 p-3 rounded-xl text-white text-sm outline-none border border-zinc-700 focus:border-amber-500" />
              </div>
              <div>
                <label className="text-[8px] text-amber-500 uppercase font-black block mb-1">Reps</label>
                <input key={`ex-r-${editingDayId}-${idx}`} defaultValue={String(ex.r || "12")} onBlur={e => modifyExerciseData(editingDayId, idx, 'r', e.target.value)} className="w-full bg-zinc-800 p-3 rounded-xl text-white text-sm outline-none border border-zinc-700 focus:border-amber-500" />
              </div>
            </div>
            <div>
              <label className="text-[8px] text-amber-500 uppercase font-black block mb-1">Grupo muscular</label>
              <input key={`ex-mus-${editingDayId}-${idx}`} defaultValue={String(ex.mus || "")} onBlur={e => modifyExerciseData(editingDayId, idx, 'mus', e.target.value)} className="w-full bg-zinc-800 p-3 rounded-xl text-white text-xs outline-none border border-zinc-700 focus:border-amber-500" />
            </div>
            <div>
              <label className="text-[8px] text-amber-500 uppercase font-black block mb-1">Link YouTube</label>
              <input key={`ex-yt-${editingDayId}-${idx}`} defaultValue={String(ex.yt || "")} onBlur={e => modifyExerciseData(editingDayId, idx, 'yt', e.target.value)} placeholder="https://..." className="w-full bg-zinc-800 p-3 rounded-xl text-white text-xs outline-none border border-zinc-700 focus:border-amber-500" />
            </div>
            <div>
              <label className="text-[8px] text-amber-500 uppercase font-black block mb-1">Tip / Consejo</label>
              <textarea key={`ex-tip-${editingDayId}-${idx}`} defaultValue={String(ex.tip || "")} onBlur={e => modifyExerciseData(editingDayId, idx, 'tip', e.target.value)} className="w-full bg-zinc-800 p-3 rounded-xl text-white text-xs outline-none border border-zinc-700 focus:border-amber-500" rows="2" />
            </div>
            <button onClick={() => setAdminEditingExIdx(null)} className="w-full bg-amber-500 text-black font-black py-2.5 rounded-xl text-[10px] uppercase active:scale-95">✓ Listo</button>
          </div>
        )}
      </div>
    </>
  );

  const generateAiRoutine = async () => {
    if (!aiPromptText.trim()) return;
    setAiGenerating(true);
    setAiError("");
    setAiGeneratedRoutine(null);
    const knownExercises = [...EJERCICIOS_PREDEFINIDOS, ...ATHLOS_FORGE_EXERCISES].map(e => e.name);
    const knownGroups = GRUPOS_MUSCULARES.join(', ');
    const prompt = `Eres un entrenador personal experto. Genera una rutina de entrenamiento basada en estas indicaciones del coach:

"${aiPromptText.slice(0, 1000)}"

Responde SOLO con un JSON válido (sin markdown, sin backticks, sin explicaciones) con esta estructura exacta:
{
  "days": [
    {
      "title": "DÍA 1: Nombre descriptivo",
      "focus": "Hipertrofia/Fuerza/Cardio/etc",
      "exercises": [
        { "name": "Nombre del ejercicio", "s": 4, "r": "10-12", "mus": "Grupo muscular", "tip": "Consejo técnico breve" }
      ]
    }
  ]
}

Reglas:
- Grupos musculares válidos: ${knownGroups}
- Usa preferentemente estos ejercicios conocidos: ${knownExercises.slice(0, 80).join(', ')}
- "s" es número de series (entero), "r" es reps (string, puede ser "8-10", "12", "Fallo", "30seg")
- "tip" debe ser un consejo técnico útil y breve
- Genera entre 1 y 6 días según lo pedido
- Cada día entre 4 y 8 ejercicios
- Solo devuelve el JSON, nada más`;

    try {
      const raw = await callGeminiAPI(prompt);
      const cleaned = raw.replace(/```json\s*/gi, '').replace(/```\s*/gi, '').trim();
      const parsed = JSON.parse(cleaned);
      if (!parsed.days || !Array.isArray(parsed.days) || parsed.days.length === 0) {
        throw new Error("La IA no generó días válidos");
      }
      for (const day of parsed.days) {
        if (!day.title || !Array.isArray(day.exercises)) throw new Error("Formato de día inválido");
        day.exercises = day.exercises.map(ex => ({
          name: sanitizeInput(String(ex.name || "Ejercicio").slice(0, 50)),
          s: Math.max(1, Math.min(10, parseInt(ex.s) || 3)),
          r: sanitizeInput(String(ex.r || "12").slice(0, 20)),
          mus: sanitizeInput(String(ex.mus || "Fuerza").slice(0, 30)),
          tip: sanitizeInput(String(ex.tip || "").slice(0, 200)),
          yt: "",
          img: (() => { const match = [...EJERCICIOS_PREDEFINIDOS, ...ATHLOS_FORGE_EXERCISES].find(p => p.name.toLowerCase() === String(ex.name || "").toLowerCase()); return match?.img || ""; })()
        }));
      }
      setAiGeneratedRoutine(parsed);
    } catch (e) {
      setAiError(e.message === "La IA no generó días válidos" || e.message === "Formato de día inválido" ? e.message : "Error al procesar la respuesta de la IA. Intenta con otras indicaciones.");
    } finally {
      setAiGenerating(false);
    }
  };

  const applyAiRoutine = () => {
    if (!aiGeneratedRoutine || !editingClientId) return;
    updateUserInCloud(editingClientId, u => {
      const existingDays = Array.isArray(u.workoutData?.days) ? u.workoutData.days : [];
      const newDays = aiGeneratedRoutine.days.map(d => ({
        id: Date.now() + Math.random() * 1000,
        title: d.title,
        focus: d.focus || "",
        warmupType: "warmupLower",
        icon: "dumbbell",
        exercises: d.exercises
      }));
      return { ...u, workoutData: { ...u.workoutData, days: [...existingDays, ...newDays] } };
    });
    showSuccess(`${aiGeneratedRoutine.days.length} días añadidos ✨`);
    setAiGeneratedRoutine(null);
    setAiPromptText("");
    setShowAiGenerator(false);
  };

  const navigateTo = (tab, day = null) => {
    setActiveTab(tab);
    setSelectedDay(day);
    setDaySearchQuery("");
    setSelectedDayExerciseIndex(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const navigateAdminToClients = (filter = 'all', scrollToList = true) => {
    setActiveAdminNav(filter === 'exercise-feedback' ? 'feedback' : filter === 'attention' ? 'pending' : scrollToList ? 'clients' : 'panel');
    setClientDetailOnly(false);
    setIsEditingClientRoutine(false);
    setEditingClientId(null);
    setEditingDayId(null);
    setCurrentClientId(loggedInUser);
    setAdminClientDashboardView('summary');
    setAdminClientEditorView('routine');
    setClientSearchQuery('');
    setClientFollowUpFilter(filter);
    navigateTo('home');
    if (scrollToList) {
      window.setTimeout(() => {
        document.getElementById('admin-client-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 50);
    }
  };

  const updateImageHook = useCallback(async (_dayId, exName, imageData) => {
    if (!isFirebaseAdmin || !db_cloud || !firebaseStorage) {
      throw new Error('Solo el administrador puede actualizar imágenes compartidas.');
    }

    setIsSyncing(true);
    try {
      let imageUrl = imageData;
      if (imageData.startsWith('data:image/')) {
        const fileName = exName.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
          .toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-|-$/g, '').slice(0, 80) || 'exercise';
        const imageRef = storageRef(firebaseStorage, `exercise-images/${fileName}.jpg`);
        await uploadString(imageRef, imageData, 'data_url', { contentType: 'image/jpeg' });
        const downloadUrl = await getDownloadURL(imageRef);
        imageUrl = `${downloadUrl}${downloadUrl.includes('?') ? '&' : '?'}v=${Date.now()}`;
      }

      const updatedImages = { ...customExerciseImages, [exName]: imageUrl };
      await setDoc(doc(db_cloud, 'athlos_public', 'config'), { customExerciseImages: updatedImages }, { merge: true });
      setCustomExerciseImages(updatedImages);
      showSuccess(`Imagen de ${exName} actualizada para todos los clientes.`);
      return imageUrl;
    } catch (saveError) {
      err('❌ Error guardando imagen compartida:', saveError.code || saveError.message);
      showError(saveError.code?.startsWith('storage/')
        ? 'No se pudo subir la imagen. Comprueba que Firebase Storage esté habilitado y los permisos desplegados.'
        : 'No se pudo guardar la referencia de la imagen en Firestore. Inténtalo de nuevo.');
      throw saveError;
    } finally {
      setIsSyncing(false);
    }
  }, [isFirebaseAdmin, customExerciseImages, showError, showSuccess]);

  // Body metrics stats (weight, body fat, bone mass)
  const addUserStats = useCallback(async (entry) => {
    updateUserInCloud(currentClientId, u => ({
      ...u,
      lastActivityAt: new Date().toISOString(),
      userStats: [...(Array.isArray(u.userStats) ? u.userStats : []), entry]
    }));
  }, [currentClientId, updateUserInCloud]);

  const updateUserStats = useCallback(async (entryId, updatedEntry) => {
    updateUserInCloud(currentClientId, user => ({
      ...user,
      lastActivityAt: new Date().toISOString(),
      userStats: (Array.isArray(user.userStats) ? user.userStats : []).map(entry => entry.id === entryId ? updatedEntry : entry)
    }));
    showSuccess('Medición actualizada');
  }, [currentClientId, updateUserInCloud, showSuccess]);

  const deleteUserStats = useCallback(async (entryId) => {
    updateUserInCloud(currentClientId, user => ({
      ...user,
      lastActivityAt: new Date().toISOString(),
      userStats: (Array.isArray(user.userStats) ? user.userStats : []).filter(entry => entry.id !== entryId)
    }));
    showSuccess('Medición eliminada');
  }, [currentClientId, updateUserInCloud, showSuccess]);

  // Progress photos (before/after 3 angles)
  const addProgressPhotos = useCallback(async (entry) => {
    if (!firebaseStorage || !currentClientId || !entry?.id) {
      throw new Error('No se pudo iniciar la subida de las fotos.');
    }

    const uploadedEntry = { ...entry };
    const uploadedRefs = [];
    try {
      for (const angle of ['front', 'side', 'back']) {
        const imageData = entry[angle];
        if (!imageData) continue;
        if (typeof imageData !== 'string' || !imageData.startsWith('data:image/')) {
          throw new Error('El formato de una de las fotos no es válido.');
        }

        const photoRef = storageRef(firebaseStorage, `progress-photos/${currentClientId}/${entry.id}/${angle}.jpg`);
        await uploadString(photoRef, imageData, 'data_url', { contentType: 'image/jpeg' });
        uploadedRefs.push(photoRef);
        uploadedEntry[angle] = await getDownloadURL(photoRef);
      }

      updateUserInCloud(currentClientId, user => ({
        ...user,
        lastActivityAt: new Date().toISOString(),
        progressPhotos: [...(Array.isArray(user.progressPhotos) ? user.progressPhotos : []), uploadedEntry]
      }));
    } catch (uploadError) {
      await Promise.all(uploadedRefs.map(photoRef => deleteObject(photoRef).catch(cleanupError => {
        err('Could not clean up an incomplete progress photo upload:', cleanupError.code || cleanupError.message);
      })));
      err('Progress photo upload failed:', uploadError.code || uploadError.message);
      throw uploadError;
    }
  }, [currentClientId, updateUserInCloud]);

  const deleteProgressPhotos = useCallback(async (entryId) => {
    const entry = (Array.isArray(db[currentClientId]?.progressPhotos) ? db[currentClientId].progressPhotos : [])
      .find(photoEntry => photoEntry.id === entryId);
    if (!entry) return;

    const storedPhotoUrls = ['front', 'side', 'back']
      .map(angle => entry[angle])
      .filter(url => typeof url === 'string' && url.startsWith('https://firebasestorage.googleapis.com/'));

    try {
      if (storedPhotoUrls.length && !firebaseStorage) throw new Error('Firebase Storage no está disponible.');
      await Promise.all(storedPhotoUrls.map(url => deleteObject(storageRef(firebaseStorage, url))));
      updateUserInCloud(currentClientId, user => ({
        ...user,
        lastActivityAt: new Date().toISOString(),
        progressPhotos: (Array.isArray(user.progressPhotos) ? user.progressPhotos : []).filter(photoEntry => photoEntry.id !== entryId)
      }));
      showSuccess('Fotos eliminadas');
    } catch (deleteError) {
      err('Progress photo deletion failed:', deleteError.code || deleteError.message);
      showError('No se pudieron eliminar las fotos. Inténtalo de nuevo.');
    }
  }, [currentClientId, db, updateUserInCloud, showError, showSuccess]);

  const toggleUserCreation = async () => {
    if (!isFirebaseAdmin || !registrationConfigLoaded || !db_cloud) return;
    const nextEnabled = !allowUserCreation;
    setIsSyncing(true);
    try {
      await setDoc(doc(db_cloud, 'athlos_public', 'registration'), {
        registrationEnabled: nextEnabled,
        updatedAt: new Date().toISOString()
      }, { merge: true });
      showSuccess(nextEnabled ? 'Registro de clientes activado' : 'Registro de clientes desactivado');
    } catch (configError) {
      warn('Could not update registration availability:', configError.message);
      showError('No se pudo cambiar el registro. Comprueba permisos y conexión.');
    } finally {
      setIsSyncing(false);
    }
  };

  const submitPasswordRecoveryRequest = async () => {
    const username = sanitizeInput(recoveryUsername, 50).trim().toLowerCase();
    if (!/^[a-z0-9_-]{3,50}$/.test(username)) {
      setRecoveryRequestError('Escribe el nombre de usuario de tu cuenta.');
      return;
    }
    if (!firebaseFunctions) {
      setRecoveryRequestError('No se pudo enviar la solicitud ahora. Contacta con tu entrenador.');
      return;
    }
    setIsRequestingRecovery(true);
    setRecoveryRequestError('');
    try {
      await httpsCallable(firebaseFunctions, 'requestPasswordRecovery')({ username });
      setRecoveryRequestSent(true);
    } catch (recoveryError) {
      warn('Password recovery request failed:', recoveryError.code || recoveryError.message);
      setRecoveryRequestError('No se pudo enviar la solicitud ahora. Contacta con tu entrenador.');
    } finally {
      setIsRequestingRecovery(false);
    }
  };

  // Avatar images are uploaded to Storage; only their download URL is saved in the profile.
  const handleAvatarUpload = useCallback((targetUserId) => {
    if (!targetUserId || !firebaseStorage || !db_cloud) {
      showError('Firebase Storage no está disponible. Inténtalo de nuevo.');
      return;
    }

    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = async (event) => {
      const file = event.target.files?.[0];
      if (!file) return;
      if (file.size > 10 * 1024 * 1024) { showError('Imagen demasiado grande (máx. 10 MB).'); return; }
      if (file.type && !file.type.startsWith('image/')) { showError('Selecciona un archivo de imagen.'); return; }

      try {
        const imageBlob = await compressImageFile(file, 256, 0.8);
        const avatarRef = storageRef(firebaseStorage, `profile-avatars/${targetUserId}/avatar.jpg`);
        await uploadBytes(avatarRef, imageBlob, { contentType: 'image/jpeg' });
        const avatarUrl = await getDownloadURL(avatarRef);
        updateUserInCloud(targetUserId, user => ({ ...user, avatar: avatarUrl }));
      } catch (uploadError) {
        err('Avatar upload failed:', uploadError.code || uploadError.message);
        showError('No se pudo subir la imagen de perfil. Comprueba la conexión e inténtalo de nuevo.');
      }
    };
    input.click();
  }, [updateUserInCloud, showError]);

  const saveWorkoutTemplate = template => {
    if (!isFirebaseAdmin || !loggedInUser) {
      showError('Solo el entrenador puede guardar plantillas.');
      return;
    }
    const name = sanitizeInput(String(template.name || ''), 70).trim();
    if (!name || !Array.isArray(template.days) || template.days.length === 0) {
      showError('La plantilla necesita un nombre y al menos un día de entrenamiento.');
      return;
    }

    const savedTemplate = {
      ...template,
      id: sanitizeInput(String(template.id || `tmpl_${Date.now()}`), 100),
      name,
      objective: sanitizeInput(String(template.objective || ''), 80),
      trainingPlace: sanitizeInput(String(template.trainingPlace || ''), 60),
      equipment: sanitizeInput(String(template.equipment || ''), 120),
      days: structuredClone(template.days),
      updatedAt: new Date().toISOString(),
    };
    updateUserInCloud(loggedInUser, user => ({
      ...user,
      templates: [
        ...(Array.isArray(user.templates) ? user.templates : workoutTemplates)
          .filter(item => item.id !== savedTemplate.id),
        savedTemplate,
      ],
    }));
    showSuccess('Plantilla guardada correctamente.');
  };

  const deleteWorkoutTemplate = templateId => {
    if (!isFirebaseAdmin || !loggedInUser) {
      showError('Solo el entrenador puede eliminar plantillas.');
      return;
    }
    updateUserInCloud(loggedInUser, user => ({
      ...user,
      templates: (Array.isArray(user.templates) ? user.templates : workoutTemplates)
        .filter(template => template.id !== templateId),
    }));
    showSuccess('Plantilla eliminada. Las rutinas ya asignadas no cambian.');
  };

  const assignWorkoutTemplate = (clientId, template, mode) => {
    if (!isFirebaseAdmin || !db[clientId] || !Array.isArray(template?.days) || template.days.length === 0) {
      showError('No se pudo asignar la plantilla. Revisa el cliente y la plantilla seleccionados.');
      return;
    }

    const copiedDays = cloneWorkoutDays(template.days);
    updateUserInCloud(clientId, user => {
      const currentDays = Array.isArray(user.workoutData?.days) ? user.workoutData.days : [];
      const days = mode === 'append' ? [...currentDays, ...copiedDays] : copiedDays;
      return { ...user, workoutData: { ...user.workoutData, days } };
    });
    setShowWorkoutTemplateLibrary(false);
    setActiveAdminNav('clients');
    setEditingClientId(clientId);
    setCurrentClientId(clientId);
    setIsEditingClientRoutine(true);
    setClientDetailOnly(true);
    setAdminClientDashboardView('routine');
    setAdminClientEditorView('routine');
    setEditingDayId(null);
    navigateTo('home');
    showSuccess(mode === 'append' ? 'Días añadidos a la rutina del cliente.' : 'Rutina reemplazada desde la plantilla.');
  };

  const copyClientRoutine = (targetClientId, sourceClientId, mode) => {
    if (!isFirebaseAdmin || !db[targetClientId] || !db[sourceClientId] || targetClientId === sourceClientId) {
      showError('No se pudo copiar la rutina. Revisa los clientes seleccionados.');
      return;
    }
    if (mode !== 'replace' && mode !== 'append') {
      showError('Selecciona si quieres reemplazar la rutina o añadir sus días.');
      return;
    }

    const sourceDays = db[sourceClientId]?.workoutData?.days;
    if (!Array.isArray(sourceDays) || sourceDays.length === 0) {
      showError('El cliente seleccionado no tiene una rutina para copiar.');
      return;
    }

    const copiedDays = cloneWorkoutDays(sourceDays);
    updateUserInCloud(targetClientId, user => {
      const currentDays = Array.isArray(user.workoutData?.days) ? user.workoutData.days : [];
      const days = mode === 'append' ? [...currentDays, ...copiedDays] : copiedDays;
      return { ...user, workoutData: { ...user.workoutData, days } };
    });
    setEditingDayId(null);
    showSuccess(mode === 'append' ? `${copiedDays.length} días añadidos a la rutina.` : 'Rutina copiada correctamente.');
  };

  const runCreateProfile = async () => {
    if (isCreatingProfile) return;
    const isSelfRegistration = registerMode;
    const shouldOpenQuestionnaire = isSelfRegistration && registerWantQuestionnaireNow;
    const name = sanitizeInput(newClient.name, 100).trim();
    const username = sanitizeInput(newClient.username, 50).trim().toLowerCase();
    const password = newClient.password;

    const normalizedId = username.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9_-]/g, "");
    const usernameOk = /^[a-z0-9_-]{3,50}$/.test(normalizedId);

    if (!name || !usernameOk || !password || !validatePassword(password)) {
      const message = "Revisa el nombre, el usuario (3-50 caracteres) y la contraseña (mín. 8 caracteres, letra y número).";
      if (registerMode) setRegisterError(message);
      else showError(message);
      return;
    }
    const id = normalizedId;
    if (isSelfRegistration && !allowUserCreation) {
      const message = 'El registro de nuevas cuentas está cerrado por el entrenador.';
      if (registerMode) setRegisterError(message);
      else showError(message);
      return;
    }
    if (!registerMode && !isFirebaseAdmin) {
      showError('Solo el administrador puede crear clientes desde este panel.');
      return;
    }
    setRegisterError("");
    setIsCreatingProfile(true);
    let sourceDays = [];
    if (!registerMode && newClient.sourceTemplate.startsWith('template:')) {
      sourceDays = workoutTemplates.find(template => template.id === newClient.sourceTemplate.slice('template:'.length))?.days || [];
    } else if (!registerMode && newClient.sourceTemplate.startsWith('client:')) {
      sourceDays = db[newClient.sourceTemplate.slice('client:'.length)]?.workoutData?.days || [];
    } else if (!registerMode && newClient.sourceTemplate.startsWith('tmpl_')) {
      const legacyId = newClient.sourceTemplate.replace(/^tmpl_/, '');
      sourceDays = workoutTemplates.find(template => template.id === legacyId || template.id === newClient.sourceTemplate)?.days || [];
    } else if (!registerMode && newClient.sourceTemplate.startsWith('client_')) {
      sourceDays = db[newClient.sourceTemplate.replace(/^client_/, '')]?.workoutData?.days || [];
    }
    try {
      const newUserData = {
        username: id,
        name: name,
        color: "from-amber-600 to-yellow-500",
        subtitle: registerMode ? "Nuevo usuario" : "Nuevo Plan",
        advice: "A darlo todo.",
        logs: {},
        notes: [],
        questionnaire: {},
          questionnaireRequired: isSelfRegistration ? shouldOpenQuestionnaire : !!newClient.questionnaireRequired,
        questionnaireSubmittedAt: null,
        questionnaireUpdatedAt: null,
        createdAt: new Date().toISOString(),
        workoutData: { days: structuredClone(sourceDays) }
      };
      if (!firebaseFunctions) throw new Error('Cloud Functions no está disponible');
      setIsSyncing(true);
      const callableName = isSelfRegistration ? 'registerClient' : 'adminCreateClient';
      const result = await httpsCallable(firebaseFunctions, callableName)({
        username: id,
        password,
        name,
        profile: newUserData
      });
      setIsSyncing(false);
      newUserData.authUid = result.data?.uid || '';
      if (isSelfRegistration) {
        if (!result.data?.customToken) {
          setShowAddClientModal(false);
          setRegisterMode(false);
          setLoginError('La cuenta se creó, pero no se pudo iniciar sesión automáticamente. Accede con tu usuario y contraseña.');
          return;
        }
        try {
          await setPersistence(firebaseAuth, keepLoggedIn ? browserLocalPersistence : browserSessionPersistence);
          await signInWithCustomToken(firebaseAuth, result.data.customToken);
        } catch (signInError) {
          warn('Account created but automatic sign-in failed:', signInError.code || signInError.message);
          setShowAddClientModal(false);
          setRegisterMode(false);
          setLoginError('La cuenta se creó, pero no se pudo iniciar sesión automáticamente. Accede con tu usuario y contraseña.');
          return;
        }
      }

      setDb(prev => ({ ...prev, [id]: newUserData }));
      setCurrentClientId(id);
      setShowAddClientModal(false);
      setRegisterMode(false);
      setNewClient({ name: "", username: "", password: "", sourceTemplate: "", questionnaireRequired: true });
      if (isSelfRegistration) {
        isFirebaseAdminRef.current = false;
        loggedInUserRef.current = id;
        initialSetupDoneRef.current = false;
        setLoggedInUser(id);
        setIsFirebaseAdmin(false);
        setIsAdminMode(false);
        setDataLoaded(false);
        setShowQuestionnaire(shouldOpenQuestionnaire);
        showSuccess("Registro completado ✓");
      } else {
        showSuccess("Cliente " + name + " creado ✓");
      }
    } catch (error) {
      err("❌ Error creando cliente:", error.message);
      setIsSyncing(false);
      const message = error.code === 'functions/already-exists'
        ? 'Ese usuario ya existe. Elige otro nombre de usuario.'
        : error.code === 'functions/failed-precondition'
          ? error.message || 'El registro de nuevas cuentas está cerrado.'
        : error.code === 'functions/invalid-argument'
          ? error.message || 'El nombre, usuario o contraseña no son válidos.'
          : 'No se pudo crear la cuenta. Comprueba la conexión e inténtalo de nuevo.';
      if (registerMode) setRegisterError(message);
      else showError(message);
    } finally {
      setIsCreatingProfile(false);
    }
  };

  useEffect(() => {
    let interval;
    if (sessionStart) {
      sessionStorage.setItem('athlos_session_start', String(sessionStart));
      interval = setInterval(() => setSessionElapsed(Math.floor((Date.now() - sessionStart) / 1000)), 1000);
    } else {
      sessionStorage.removeItem('athlos_session_start');
      setSessionElapsed(0);
    }
    return () => clearInterval(interval);
  }, [sessionStart]);

  const finishSession = () => { 
    const h = Math.floor(sessionElapsed / 3600), m = Math.floor((sessionElapsed % 3600) / 60);
    const finishedAt = new Date();
    const sessionDayKey = toLocalDateKey(finishedAt);
    const rewardKey = `${currentClientId}:${sessionDayKey}`;
    const isNewTrainingDay = !isFirebaseAdmin
      && !!currentClientId
      && !trainingDateKeys.has(sessionDayKey)
      && !rewardedTrainingDaysRef.current.has(rewardKey);
    if (!isFirebaseAdmin && currentClientId) {
      const completedSession = {
        id: finishedAt.getTime(),
        dayId: selectedDay?.id ?? null,
        dayTitle: sanitizeInput(String(selectedDay?.title || 'Entrenamiento libre'), 120),
        startedAt: new Date(sessionStart || finishedAt.getTime()).toISOString(),
        finishedAt: finishedAt.toISOString(),
        durationSeconds: Math.max(0, Math.floor(sessionElapsed))
      };
      updateUserInCloud(currentClientId, profile => ({
        ...profile,
        lastActivityAt: finishedAt.toISOString(),
        trainingDaysHistory: recordTrainingDay(profile.trainingDaysHistory, sessionDayKey),
        completedSessionsTotal: (Number(profile.completedSessionsTotal) || 0) + 1,
        completedSessions: [completedSession, ...(Array.isArray(profile.completedSessions) ? profile.completedSessions : [])].slice(0, 200)
      }));
    }
    if (isNewTrainingDay) {
      rewardedTrainingDaysRef.current.add(rewardKey);
    }
    setShowConfetti(true);
    const completedDayCount = trainingDateKeys.size + 1;
    const newAchievement = isNewTrainingDay ? getWorkoutAchievementAtCount(completedDayCount) : null;
    const medalMessage = isNewTrainingDay
      ? newAchievement
        ? ` 🏅 ¡Medalla ${newAchievement.title} desbloqueada!`
        : ` 🏅 Medalla del día ganada (${completedDayCount} ${completedDayCount === 1 ? 'día' : 'días'}).`
      : '';
    showSuccess(`¡COMPLETADO EN ${h>0?h+'h ':''}${m}m! 🎉${medalMessage}`);
    setSessionStart(null); navigateTo("home"); 
  };

  // Manejo unificado del botón atrás (web only — native uses BackButtonExitHandler)
  useEffect(() => {
    const isNative = typeof window !== 'undefined' && window.Capacitor?.isNativePlatform?.();
    if (isNative) return;

    window.history.replaceState({ tab: "home" }, "");
    const handlePopState = (e) => {
      if (!loggedInUser) return;
      // Si estamos en la vista de un día, volver al home
      if (activeTab === "day") {
        setActiveTab("home");
        setSelectedDay(null);
        window.history.pushState({ tab: "home" }, "");
        return;
      }
      // En home: doble-tap para salir
      const now = Date.now();
      if (now - lastBackPress.current < 2000) {
        window.history.back();
      } else {
        lastBackPress.current = now;
        setShowExitToast(true); 
        setTimeout(() => setShowExitToast(false), 2000);
        window.history.pushState({ tab: "home" }, "");
        setActiveTab("home"); 
        setSelectedDay(null);
      }
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [loggedInUser, activeTab]);

  useEffect(() => {
    if (db[currentClientId]?.workoutData?.days?.length > 0) {
      if(!targetDayId || !db[currentClientId].workoutData.days.find(d=>d.id.toString() === targetDayId)) {
        setTargetDayId(db[currentClientId].workoutData.days[0].id.toString());
      }
    } else { setTargetDayId(""); }
  }, [currentClientId, db, targetDayId]);

  // Hooks must be called unconditionally (before any early returns)
  const client = db[currentClientId] || {};
  const workoutLogs = client.logs || {};
  const streakCount = useMemo(() => calculateStreak(workoutLogs, client.trainingDaysHistory), [workoutLogs, client.trainingDaysHistory]);
  const weeklySummary = useMemo(() => getWeeklySummary(workoutLogs, client.trainingDaysHistory), [workoutLogs, client.trainingDaysHistory]);
  const trainingDateKeys = useMemo(() => getTrainingDateKeys(workoutLogs, client.trainingDaysHistory), [workoutLogs, client.trainingDaysHistory]);
  const calendarCells = useMemo(() => {
    return buildMonthCalendarDays(calendarMonth.getFullYear(), calendarMonth.getMonth());
  }, [calendarMonth]);
  const weeklyWorkoutGoal = getWeeklyGoalProgress(weeklySummary.daysThisWeek, client.weeklyWorkoutGoal).goal;
  const adminClientEntries = useMemo(() => Object.entries(db)
    .filter(([id]) => id !== loggedInUser && id !== '_deleted_users')
    .map(([id, profile]) => ({ id, profile, followUp: getClientFollowUp(profile) })), [db, loggedInUser]);
  const filteredAdminClients = useMemo(() => {
    const query = clientSearchQuery.trim().toLocaleLowerCase('es');
    return adminClientEntries
      .filter(({ id, profile, followUp }) => {
        const matchesQuery = !query || `${id} ${profile.name || ''} ${profile.subtitle || ''}`.toLocaleLowerCase('es').includes(query);
        const matchesFilter = clientFollowUpFilter === 'all'
          || (clientFollowUpFilter === 'attention' && (followUp.key !== 'active' || followUp.actionOverdue || followUp.pendingFeedbackCount > 0 || followUp.passwordRecoveryPending))
          || (clientFollowUpFilter === 'follow-up-overdue' && followUp.actionOverdue)
          || (clientFollowUpFilter === 'exercise-feedback' && followUp.pendingFeedbackCount > 0)
          || (clientFollowUpFilter === 'password-recovery' && followUp.passwordRecoveryPending)
          || (clientFollowUpFilter === 'inactive' && followUp.key === 'inactive')
          || (clientFollowUpFilter === 'questionnaire' && followUp.key === 'questionnaire')
          || (clientFollowUpFilter === 'no-training' && followUp.key === 'no-training')
          || (clientFollowUpFilter === 'active' && followUp.key === 'active');
        return matchesQuery && matchesFilter;
      })
      .sort((a, b) => {
        if (a.followUp.actionOverdue !== b.followUp.actionOverdue) return a.followUp.actionOverdue ? -1 : 1;
        if (a.followUp.passwordRecoveryPending !== b.followUp.passwordRecoveryPending) return a.followUp.passwordRecoveryPending ? -1 : 1;
        if (a.followUp.pendingFeedbackCount !== b.followUp.pendingFeedbackCount) return b.followUp.pendingFeedbackCount - a.followUp.pendingFeedbackCount;
        const rank = { questionnaire: 0, inactive: 1, 'no-training': 2, active: 3 };
        return rank[a.followUp.key] - rank[b.followUp.key]
          || (a.followUp.lastActivity?.getTime() || 0) - (b.followUp.lastActivity?.getTime() || 0);
      });
  }, [adminClientEntries, clientFollowUpFilter, clientSearchQuery]);
  const adminFollowUpCounts = useMemo(() => adminClientEntries.reduce((counts, item) => {
    counts[item.followUp.key] = (counts[item.followUp.key] || 0) + 1;
    if (item.followUp.key !== 'active' || item.followUp.actionOverdue || item.followUp.pendingFeedbackCount > 0 || item.followUp.passwordRecoveryPending) counts.attention += 1;
    if (item.followUp.actionOverdue) counts.overdueActions += 1;
    counts.pendingFeedback += item.followUp.pendingFeedbackCount;
    if (item.followUp.passwordRecoveryPending) counts.passwordRecovery += 1;
    return counts;
  }, { attention: 0, overdueActions: 0, pendingFeedback: 0, passwordRecovery: 0, questionnaire: 0, inactive: 0, 'no-training': 0, active: 0 }), [adminClientEntries]);

  // --- UI RENDER ---

  if (!authReady) {
    return <AthlosSplashScreen />;
  }

  if (!loggedInUser) {
    return (
      <>
        <AthlosSplashScreen />
        <div className="min-h-screen bg-zinc-950 flex flex-col items-center justify-center p-6 text-white font-sans">
          <div className="w-full max-w-sm">
            <div className="relative overflow-hidden rounded-[2.5rem] border border-white/5 bg-[radial-gradient(circle_at_top,rgba(212,175,55,0.16),transparent_42%),linear-gradient(180deg,rgba(255,255,255,0.03),rgba(255,255,255,0.01))] px-6 py-8 mb-10 text-center shadow-[0_30px_120px_rgba(0,0,0,0.45)]">
              <div className="absolute inset-0 bg-[linear-gradient(120deg,transparent_0%,rgba(255,255,255,0.03)_18%,transparent_36%,transparent_64%,rgba(255,255,255,0.03)_82%,transparent_100%)] opacity-60" />
              <div className="absolute left-1/2 top-0 h-px w-3/4 -translate-x-1/2 bg-gradient-to-r from-transparent via-amber-400/70 to-transparent" />
              <div className="absolute -left-10 top-10 h-24 w-24 rounded-full bg-amber-500/12 blur-3xl" />
              <div className="absolute -right-10 bottom-10 h-24 w-24 rounded-full bg-white/10 blur-3xl" />
              <div className="relative mx-auto mb-5 flex h-52 w-52 items-center justify-center">
                <div className="absolute inset-2 rounded-full border border-amber-400/15" />
                <div className="absolute inset-8 rounded-full border border-white/5" />
                <div className="absolute inset-0 rounded-full bg-amber-500/10 blur-2xl" />
                <img src="/athlos-logo.png" alt="Athlos" className="relative z-10 h-48 w-48 object-contain drop-shadow-[0_0_28px_rgba(245,158,11,0.42)]" />
              </div>
              <div className="relative space-y-2">
                <div className="inline-flex items-center gap-2 rounded-full border border-amber-500/20 bg-black/40 px-3 py-1 text-[9px] font-black uppercase tracking-[0.3em] text-amber-200 backdrop-blur-sm">
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-400 shadow-[0_0_12px_rgba(245,158,11,0.8)]" /> Athlos Studio
                </div>
                <h2 className="text-2xl font-black tracking-[-0.03em] text-white sm:text-[1.95rem]">
                  <span className="bg-gradient-to-r from-amber-200 via-amber-500 to-white bg-clip-text text-transparent">Entrenamiento Premium</span>
                </h2>
                <p className="text-[10px] uppercase font-bold tracking-[0.35em] text-zinc-400">by Sebas</p>
                <p className="text-[8px] font-mono tracking-[0.28em] text-zinc-600">v{APP_VERSION}</p>
              </div>
              <div className="relative mt-5 grid grid-cols-3 gap-2">
                <div className="rounded-2xl border border-white/5 bg-white/[0.03] px-3 py-2 text-center backdrop-blur-sm">
                  <p className="text-[8px] font-black uppercase tracking-[0.24em] text-zinc-500">Seguimiento</p>
                </div>
                <div className="rounded-2xl border border-amber-500/15 bg-amber-500/8 px-3 py-2 text-center backdrop-blur-sm">
                  <p className="text-[8px] font-black uppercase tracking-[0.24em] text-amber-300">Control</p>
                </div>
                <div className="rounded-2xl border border-white/5 bg-white/[0.03] px-3 py-2 text-center backdrop-blur-sm">
                  <p className="text-[8px] font-black uppercase tracking-[0.24em] text-zinc-500">Progreso</p>
                </div>
              </div>
            </div>
          <div className="space-y-4">
            <input type="text" placeholder="Usuario" autoCapitalize="none" autoCorrect="off" className="w-full bg-zinc-900 border-2 border-zinc-800 rounded-2xl px-5 py-4 text-sm font-bold text-white focus:outline-none focus:border-amber-500 transition-colors placeholder:text-zinc-600" value={loginUser} onChange={(e) => setLoginUser(e.target.value)} />
            <input type="password" placeholder="Contraseña" className={`w-full bg-zinc-900 border-2 border-zinc-800 rounded-2xl px-5 py-4 text-left text-sm font-bold focus:outline-none focus:border-amber-500 transition-colors ${loginPass ? 'text-amber-500 tracking-[0.5em]' : 'text-zinc-600'}`} value={loginPass} onChange={(e) => setLoginPass(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && authenticate()} />
            <label className="flex items-center gap-2 text-zinc-400 text-xs font-bold pl-2 cursor-pointer mt-2"><input type="checkbox" checked={keepLoggedIn} onChange={(e) => setKeepLoggedIn(e.target.checked)} className="w-4 h-4 rounded bg-zinc-900 border-zinc-700 text-amber-500 accent-amber-500" />Mantener sesión iniciada</label>
            {loginError && <p className="text-red-500 text-xs font-bold text-center bg-red-500/10 p-2 rounded-lg">{String(loginError)}</p>}
            <button onClick={authenticate} disabled={isAuthenticating} className={`w-full bg-amber-500 hover:bg-amber-400 text-black font-black py-5 rounded-2xl uppercase text-xs shadow-lg shadow-amber-500/20 active:scale-95 transition-all mt-4 ${isAuthenticating ? 'opacity-60' : ''}`}>{isAuthenticating ? <Loader2 className="animate-spin mx-auto" size={20}/> : 'Acceder'}</button>
            {registrationConfigLoaded && allowUserCreation ? (
              <button onClick={() => { setRegisterError(""); setLoginError(""); setRegisterMode(true); setRegisterStep("choice"); setRegisterWantQuestionnaireNow(true); setShowAddClientModal(true); setNewClient({ name: '', username: '', password: '', sourceTemplate: '', questionnaireRequired: true }); }} className="w-full border border-amber-500/20 bg-amber-500/10 text-amber-300 font-black py-4 rounded-2xl uppercase text-[10px] shadow-lg shadow-amber-500/10 active:scale-95 transition-all">Registrarse</button>
            ) : (
              <p role="status" className="rounded-xl border border-white/5 bg-white/[0.03] p-3 text-center text-[10px] font-semibold text-zinc-500">{registrationConfigLoaded ? 'El registro está cerrado temporalmente.' : 'Comprobando disponibilidad de registro…'}</p>
            )}
            <button type="button" onClick={() => { setRecoveryUsername(loginUser); setRecoveryRequestError(''); setRecoveryRequestSent(false); setShowRecoveryModal(true); }} className="w-full py-2 text-center text-[10px] font-bold text-zinc-400 underline decoration-zinc-700 underline-offset-4 hover:text-amber-300">¿Olvidaste tu contraseña?</button>
          </div>
          {showRecoveryModal && (
            <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/90 p-6 backdrop-blur-sm">
              <div className="w-full max-w-sm space-y-4 rounded-3xl border border-amber-500/20 bg-zinc-950 p-6 text-white shadow-2xl">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-sm font-black uppercase text-amber-400">Recuperar acceso</h3>
                  <button type="button" aria-label="Cerrar" onClick={() => setShowRecoveryModal(false)} className="rounded-lg p-2 text-zinc-500 hover:text-white"><X size={18}/></button>
                </div>
                {recoveryRequestSent ? (
                  <>
                    <p role="status" className="text-xs leading-relaxed text-zinc-300">Si los datos corresponden a una cuenta, el entrenador recibirá la solicitud. Contacta con él por tu canal habitual para verificar tu identidad.</p>
                    <button type="button" onClick={() => setShowRecoveryModal(false)} className="w-full rounded-xl bg-amber-500 py-3 text-[10px] font-black uppercase text-black">Entendido</button>
                  </>
                ) : (
                  <>
                    <p className="text-xs leading-relaxed text-zinc-400">Las cuentas usan un usuario interno y no reciben correos de recuperación. Envía una solicitud al entrenador; no se revelará si el usuario existe.</p>
                    <label className="block text-[9px] font-black uppercase text-zinc-500">Nombre de usuario
                      <input value={recoveryUsername} onChange={event => { setRecoveryUsername(event.target.value); setRecoveryRequestError(''); }} maxLength={50} autoCapitalize="none" autoCorrect="off" autoComplete="username" className="mt-2 w-full rounded-xl border border-zinc-700 bg-black px-4 py-3 text-sm font-bold text-white outline-none focus:border-amber-500" />
                    </label>
                    {recoveryRequestError && <p role="alert" className="text-xs font-semibold text-red-300">{recoveryRequestError}</p>}
                    <button type="button" onClick={submitPasswordRecoveryRequest} disabled={isRequestingRecovery} className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 py-3 text-[10px] font-black uppercase text-black disabled:opacity-50">{isRequestingRecovery ? <Loader2 size={14} className="animate-spin"/> : <Key size={14}/>}Enviar solicitud</button>
                  </>
                )}
              </div>
            </div>
          )}
          {showAddClientModal && registerMode && (
            <div className="fixed inset-0 z-[100] flex items-center justify-center p-6 bg-black/90 backdrop-blur-sm">
              <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-[2rem] border border-amber-500/25 bg-black text-white shadow-[0_30px_120px_rgba(0,0,0,0.65)]">
                <div className="px-6 pt-6 pb-4 bg-gradient-to-br from-amber-500/18 via-black to-zinc-950 border-b border-amber-500/10 relative overflow-hidden">
                  <div className="absolute -right-12 -top-12 h-40 w-40 rounded-full bg-amber-500/15 blur-3xl" />
                  <div className="relative inline-flex items-center gap-2 rounded-full border border-amber-500/25 bg-amber-500/10 px-3 py-1 text-[10px] font-black uppercase tracking-[0.28em] text-amber-200">
                    <Sparkles size={12} /> Registro seguro
                  </div>
                  <h3 className="relative mt-4 text-2xl font-black tracking-tight text-white">Crea tu acceso</h3>
                  <p className="relative mt-2 text-sm leading-relaxed text-zinc-300">Una cuenta nueva puede abrir el cuestionario ahora mismo para dejar tus datos listos desde el primer minuto.</p>
                </div>

                <div className="space-y-4 px-6 py-6">
                  {registerStep === 'choice' && (
                    <div className="grid gap-3 rounded-[1.5rem] border border-amber-500/10 bg-zinc-950 p-4">
                      <p className="text-[10px] font-black uppercase tracking-[0.22em] text-zinc-300">¿Quieres hacer el cuestionario ahora mismo?</p>
                      <p className="text-xs text-zinc-400 leading-relaxed">Primero elegimos si lo completas ahora o más tarde. Después creamos tu acceso.</p>
                      <div className="grid grid-cols-2 gap-2">
                        <button type="button" onClick={() => { setRegisterWantQuestionnaireNow(true); setRegisterStep('form'); }} className={`rounded-2xl px-3 py-3 text-[10px] font-black uppercase transition-all ${registerWantQuestionnaireNow ? 'bg-amber-500 text-black shadow-lg shadow-amber-500/20' : 'bg-black text-white border border-amber-500/20'}`}>Sí, ahora</button>
                        <button type="button" onClick={() => { setRegisterWantQuestionnaireNow(false); setRegisterStep('form'); }} className={`rounded-2xl px-3 py-3 text-[10px] font-black uppercase transition-all ${!registerWantQuestionnaireNow ? 'bg-white text-black shadow-lg shadow-white/10' : 'bg-black text-white border border-white/10'}`}>Más tarde</button>
                      </div>
                    </div>
                  )}

                  {registerStep === 'form' && (
                    <>
                      <div className="grid gap-3 rounded-[1.5rem] border border-amber-500/10 bg-zinc-950 p-4">
                        <input type="text" placeholder="Usuario" autoCapitalize="none" autoCorrect="off" autoComplete="username" maxLength={50} className="w-full rounded-2xl border border-white/10 bg-black px-4 py-3 text-sm font-bold text-white outline-none placeholder:text-zinc-600 focus:border-amber-500" value={newClient.username} onChange={e=>{ setRegisterError(""); setNewClient({...newClient, username:e.target.value}); }} />
                        <input type="password" placeholder="Contraseña" autoComplete="new-password" maxLength={128} className="w-full rounded-2xl border border-white/10 bg-black px-4 py-3 text-sm font-bold text-white outline-none placeholder:text-zinc-600 focus:border-amber-500" value={newClient.password} onChange={e=>{ setRegisterError(""); setNewClient({...newClient, password:e.target.value}); }} />
                        <input type="text" placeholder="Nombre completo" autoComplete="name" maxLength={100} className="w-full rounded-2xl border border-white/10 bg-black px-4 py-3 text-sm font-bold text-white outline-none placeholder:text-zinc-600 focus:border-amber-500" value={newClient.name} onChange={e=>{ setRegisterError(""); setNewClient({...newClient, name:e.target.value}); }} />
                      </div>

                      {registerError && <p role="alert" className="rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-xs font-semibold text-red-300">{registerError}</p>}

                      <div className="grid gap-3 rounded-[1.5rem] border border-amber-500/10 bg-zinc-950 p-4">
                        <p className="text-[10px] font-black uppercase tracking-[0.22em] text-zinc-300">Resumen del registro</p>
                        <p className="text-xs text-zinc-400 leading-relaxed">{registerWantQuestionnaireNow ? 'Al crear tu cuenta se abrirá el cuestionario automáticamente.' : 'Podrás completar el cuestionario más adelante desde tu perfil.'}</p>
                      </div>

                      <div className="flex gap-3">
                        <button type="button" onClick={runCreateProfile} disabled={isCreatingProfile} className={`flex-1 rounded-2xl bg-amber-500 px-4 py-4 text-[10px] font-black uppercase text-black shadow-lg shadow-amber-500/20 active:scale-95 transition-all ${isCreatingProfile ? 'opacity-60' : ''}`}>{isCreatingProfile ? <><Loader2 className="animate-spin mx-auto" size={14}/> CREANDO...</> : 'Crear cuenta'}</button>
                        <button type="button" onClick={()=>{ setShowAddClientModal(false); setRegisterMode(false); setRegisterError(""); setRegisterStep('choice'); setRegisterWantQuestionnaireNow(true); }} className="rounded-2xl border border-white/10 bg-black px-4 py-4 text-[10px] font-black uppercase text-white">Cerrar</button>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}
          <p className="text-center text-zinc-700 text-[9px] mt-10">Desarrollado por Sebas &copy; {new Date().getFullYear()} · v{APP_VERSION}</p>
        </div>
      </div>
      </>
    );
  }

  if (!dataLoaded) {
    return <AthlosSplashScreen />;
  }

  if (!isFirebaseAdmin && !db[loggedInUser]) {
    return (
      <div className="min-h-screen bg-zinc-950 px-6 flex flex-col items-center justify-center text-center text-white">
        <div className="max-w-sm space-y-4">
          <Shield size={36} className="mx-auto text-amber-500" />
          <h1 className="text-xl font-black">Perfil no disponible</h1>
          <p className="text-sm leading-relaxed text-zinc-400">Esta cuenta no tiene un perfil Athlos asociado. Contacta con tu entrenador para vincularla.</p>
          <button onClick={() => signOut(firebaseAuth)} className="rounded-xl bg-amber-500 px-5 py-3 text-xs font-black uppercase text-black">Cerrar sesión</button>
        </div>
      </div>
    );
  }

  if (!dataLoaded || (!isFirebaseAdmin && !db[currentClientId])) return (
    <div className="min-h-screen bg-zinc-950 flex flex-col items-center justify-center text-white">
      <Loader2 className="animate-spin text-amber-500 mb-4" size={40} />
      <p className="text-sm text-zinc-400">Cargando datos...</p>
    </div>
  );

  const dailyNotes = client.notes || [];
  const validDays = Array.isArray(client.workoutData?.days) ? client.workoutData.days : [];
  const validNotes = Array.isArray(client.notes) ? client.notes : [];
  const palette = !isAdminMode ? getPaletteById(preferredPaletteId) : null;

  return (
    <div className="min-h-full font-sans transition-colors duration-500" style={!isAdminMode && palette ? { backgroundColor: palette.dark, color: palette.text } : undefined} >
      <ClientQuestionnaire
        isOpen={showQuestionnaire && !isFirebaseAdmin}
        clientName={String(client?.name || loggedInUser || '')}
        initialData={client?.questionnaire || {}}
        required={client.questionnaireRequired === true}
        onSubmit={saveQuestionnaire}
        onBack={() => setShowQuestionnaire(false)}
      />
      <BackButtonExitHandler
        isEnabled={!!loggedInUser}
        canGoBack={selectedDay !== null || activeTab !== "home" || isEditingClientRoutine || editingDayId !== null}
        onNavigateBack={() => {
          if (editingDayId !== null) { setEditingDayId(null); setNewEx({ name: "", s: 3, r: "12", tip: "", mus: "", yt: "", img: "" }); setAddingNewMusGroup(false); setSelectedMusculoGroup(""); }
          else if (isEditingClientRoutine) { setIsEditingClientRoutine(false); setEditingClientId(null); setCurrentClientId('entrenador'); setIsAdminMode(true); }
          else if (selectedDayExerciseIndex !== null) { setSelectedDayExerciseIndex(null); }
          else if (selectedDay !== null) { navigateTo("home"); }
          else { navigateTo("home"); }
        }}
        onExit={() => signOutUser()}
      />
      <div className={`max-w-md mx-auto px-6 pt-3 pb-40 ${isAdminMode ? 'bg-black text-white' : ''}`}>
        <div className="flex justify-between items-center mb-2">
           <div className={`flex items-center gap-2 rounded-full border px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider ${isOnline ? 'border-emerald-500/20 bg-emerald-500/10 text-emerald-400' : 'border-red-500/20 bg-red-500/10 text-red-400'}`}>
             <span className={`h-2 w-2 rounded-full ${isOnline ? 'bg-emerald-400 animate-pulse' : 'bg-red-400'}`} />
             <span>{isOnline ? 'Online' : 'Offline'}</span>
           </div>
           <div className="flex gap-2">
              {isAdminMode && <button onClick={() => setIsAdminMode(false)} className="bg-blue-500/10 text-blue-500 p-2 rounded-xl text-xs font-bold px-3">Ver como cliente</button>}
              {!isAdminMode && isFirebaseAdmin && <button onClick={() => setIsAdminMode(true)} className="bg-amber-500/10 text-amber-500 p-2 rounded-xl"><Crown size={18}/></button>}
              {!isAdminMode && !isFirebaseAdmin && <button onClick={() => setShowClientSettings(true)} className="p-2 rounded-xl transition-all" style={palette ? { backgroundColor: `${palette.accent}20`, color: palette.accent } : {}}><Settings size={18}/></button>}
              <button onClick={signOutUser} className="p-2 rounded-xl border" style={palette ? { backgroundColor: `${palette.card}`, borderColor: `${palette.accent}30`, color: '#ef4444' } : { backgroundColor: '#fef2f2', color: '#ef4444', borderColor: '#fee2e2' }}><LogOut size={18}/></button>
           </div>
        </div>

        {activeTab === "home" && (
          <div className="space-y-3 animate-in fade-in duration-500">
            
            {isAdminMode ? (
              <div className="relative overflow-hidden rounded-2xl border border-amber-500/20 bg-gradient-to-br from-zinc-900 via-zinc-900/90 to-black p-5 text-white shadow-xl">
                {!isEditingClientRoutine ? (
                  <div className="relative z-10 flex flex-col gap-1">
                    <input defaultValue={String(client.name || "Cliente")} onBlur={e => modifyClientData('name', e.target.value)} className="w-full bg-transparent text-3xl font-black uppercase outline-none" />
                    <input defaultValue={String(client.subtitle || "")} onBlur={e => modifyClientData('subtitle', e.target.value)} className="bg-transparent text-sm font-medium italic opacity-80 outline-none" />
                  </div>
                ) : (
                  <div className="relative z-10 flex items-center gap-4">
                    <button onClick={() => handleAvatarUpload(currentClientId)} className="group relative flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-amber-500/30 bg-amber-500/10 active:scale-95">
                      {client.avatar ? <img src={client.avatar} alt="" className="h-full w-full object-cover" /> : <User size={24} className="text-amber-400/70" />}
                      <span className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 transition-opacity group-hover:opacity-100"><Camera size={14} className="text-white" /></span>
                    </button>
                    <div className="min-w-0">
                      <h1 className="truncate text-2xl font-black uppercase tracking-tight">{String(client.name || "Cliente")}</h1>
                      <p className="line-clamp-2 text-sm font-medium italic text-zinc-400">{String(client.subtitle || "")}</p>
                    </div>
                  </div>
                )}
                {isEditingClientRoutine && (
                  <div className="absolute top-4 right-4 z-20">
                    <button onClick={() => { setIsEditingClientRoutine(false); setEditingClientId(null); setCurrentClientId('entrenador'); setIsAdminMode(true); }} className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-[9px] font-black uppercase text-amber-400 hover:bg-amber-500/20">← Volver Admin</button>
                  </div>
                )}
                <Zap className="pointer-events-none absolute -bottom-4 -right-4 h-32 w-32 rotate-12 text-amber-400 opacity-[0.06]" />
              </div>
            ) : (
              <ClientHeaderCard
                name={client.name}
                plan={client.subtitle}
                avatar={client.avatar}
                onAvatarClick={() => handleAvatarUpload(currentClientId)}
              />
            )}

            {!isFirebaseAdmin && !hasSubmittedQuestionnaire(client) && (
              <button
                type="button"
                onClick={() => setShowQuestionnaire(true)}
                aria-label="Rellenar cuestionario pendiente"
                className="flex w-full items-center justify-between gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-left transition-colors hover:border-amber-400/60"
              >
                <span className="min-w-0">
                  <span className="mb-1 inline-flex rounded-full border border-amber-500/25 bg-amber-500/10 px-2 py-0.5 text-[8px] font-black uppercase tracking-wide text-amber-300">Pendiente</span>
                  <span className="block text-sm font-black text-white">Cuestionario pendiente</span>
                  <span className="mt-1 block text-xs text-zinc-400">Rellena el formulario para que el entrenador conozca tus datos.</span>
                </span>
                <span className="flex shrink-0 items-center gap-1 text-[9px] font-black uppercase text-amber-300">Rellenar <ChevronRight size={16} /></span>
              </button>
            )}

            {isAdminMode && (
              <div className={clientDetailOnly ? 'space-y-3' : 'bg-zinc-900 p-6 rounded-[2rem] border border-zinc-800 shadow-2xl space-y-6 mt-8'}>
                {clientDetailOnly && (
                  <section className="space-y-2 rounded-2xl border border-zinc-800 bg-zinc-900/80 p-3 shadow-xl" aria-label="Todos los clientes">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[10px] font-black uppercase tracking-wider text-zinc-400">Todos los clientes</p>
                      <span className="rounded-full bg-zinc-800 px-2 py-1 text-[8px] font-bold text-zinc-400">{adminClientEntries.length}</span>
                    </div>
                    <div className="grid max-h-56 grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3">
                      {adminClientEntries.map(({ id, profile }) => {
                        const isSelected = editingClientId === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() => handleClientSelect(id)}
                            aria-current={isSelected ? 'true' : undefined}
                            className={`flex min-w-0 items-center gap-2 rounded-xl border p-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${isSelected ? 'border-amber-500/50 bg-amber-500/10' : 'border-zinc-800 bg-zinc-950/70 hover:border-zinc-700'}`}
                          >
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-zinc-800 text-[10px] font-black text-amber-300">
                              {profile.avatar ? <img src={profile.avatar} alt="" className="h-full w-full object-cover" /> : String(profile.name || id).charAt(0).toUpperCase()}
                            </span>
                            <span className="min-w-0">
                              <span className={`block truncate text-[9px] font-black ${isSelected ? 'text-amber-300' : 'text-white'}`}>{String(profile.name || id)}</span>
                              <span className="block truncate text-[8px] text-zinc-500">{id}</span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </section>
                )}
                {!clientDetailOnly && (
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-2 text-[10px] font-black uppercase text-zinc-500"><Users size={14} className="text-amber-500" /> Clientes ({Object.keys(db).filter(id => id !== 'entrenador' && id !== '_deleted_users').length})</div>
                  <div className="grid w-full grid-cols-3 gap-2 sm:w-64">
                    <button onClick={fetchSyncPreview} disabled={isForceReloading || syncPreviewLoading} className="flex h-10 w-full min-w-0 items-center justify-center gap-1 rounded-lg bg-zinc-800 px-1.5 text-center text-[8px] font-black uppercase leading-tight text-emerald-500 active:scale-95 disabled:opacity-50"><RefreshCw size={12} className={`shrink-0 ${(isForceReloading || syncPreviewLoading) ? 'animate-spin' : ''}`}/> {syncPreviewLoading ? '...' : 'Sync'}</button>
                    <button onClick={toggleUserCreation} disabled={!registrationConfigLoaded || isSyncing} className={`flex h-10 w-full min-w-0 items-center justify-center rounded-lg px-1.5 text-center text-[8px] font-black uppercase leading-tight active:scale-95 disabled:opacity-50 ${allowUserCreation ? 'border border-amber-500/20 bg-zinc-800 text-amber-300' : 'border border-amber-500/20 bg-amber-500 text-black'}`}>
                      {!registrationConfigLoaded ? 'Comprobando...' : allowUserCreation ? 'Desactivar creación' : 'Activar creación'}
                    </button>
                    <button onClick={() => { setRegisterMode(false); setNewClient(current => ({ ...current, sourceTemplate: '' })); setShowAddClientModal(true); }} disabled={!registrationConfigLoaded || isSyncing} className="flex h-10 w-full min-w-0 items-center justify-center gap-1 rounded-lg bg-amber-500 px-1.5 text-center text-[8px] font-black uppercase leading-tight text-black active:scale-95 disabled:opacity-50"><Plus size={12} className="shrink-0"/> Nuevo</button>
                  </div>
                  </div>
                )}
                {!clientDetailOnly && (
                  <button
                    type="button"
                    onClick={() => { setTemplateLibraryClientId(editingClientId || ''); setShowWorkoutTemplateLibrary(true); }}
                    className="flex w-full items-center justify-between rounded-xl border border-amber-500/20 bg-amber-500/[0.06] px-4 py-3 text-left hover:border-amber-500/40"
                  >
                    <span>
                      <span className="block text-[9px] font-black uppercase text-amber-300">Biblioteca de plantillas</span>
                      <span className="mt-1 block text-[8px] text-zinc-500">Gestiona, recomienda y asigna rutinas con vista previa</span>
                    </span>
                    <span className="rounded-full bg-amber-500/10 px-2 py-1 text-[8px] font-black text-amber-200">{workoutTemplates.length}</span>
                  </button>
                )}
                {!clientDetailOnly && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {[
                        { key: 'all', label: 'Todos los clientes', compactLabel: 'Todos clientes', value: adminClientEntries.length, color: 'text-amber-300' },
                        { key: 'attention', label: 'Revisar', value: adminFollowUpCounts.attention, color: 'text-amber-300' },
                        { key: 'password-recovery', label: 'Recuperar acceso', compactLabel: 'Recup. acceso', value: adminFollowUpCounts.passwordRecovery, color: 'text-cyan-300' },
                        { key: 'exercise-feedback', label: 'Opiniones nuevas', compactLabel: 'Opin. nuevas', value: adminFollowUpCounts.pendingFeedback, color: 'text-rose-300' },
                        { key: 'follow-up-overdue', label: 'Seguimientos vencidos', compactLabel: 'Seg. vencidos', value: adminFollowUpCounts.overdueActions, color: 'text-red-300' },
                        { key: 'questionnaire', label: 'Cuestionario', value: adminFollowUpCounts.questionnaire, color: 'text-red-300' },
                        { key: 'inactive', label: '+14 días', value: adminFollowUpCounts.inactive, color: 'text-orange-300' },
                        { key: 'no-training', label: 'Sin registros', value: adminFollowUpCounts['no-training'], color: 'text-zinc-300' }
                      ].map(item => (
                        <button
                          key={item.key}
                          onClick={() => {
                            setClientFollowUpFilter(item.key);
                            if (item.key === 'all') {
                              setClientSearchQuery('');
                              document.getElementById('admin-client-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                            }
                          }}
                          aria-pressed={clientFollowUpFilter === item.key}
                          aria-label={`${item.label}: ${item.value}`}
                          title={item.label}
                          className="min-h-[76px] min-w-0 rounded-xl border border-zinc-800 bg-zinc-950/70 p-2.5 text-left hover:border-amber-500/30"
                        >
                          <span className="block truncate whitespace-nowrap text-[7px] font-black uppercase leading-tight text-zinc-400 sm:text-[8px]">{item.compactLabel || item.label}</span>
                          <span className={`mt-1 block text-xl font-black ${item.color}`}>{item.value}</span>
                        </button>
                      ))}
                    </div>
                    <div className="grid gap-2 sm:grid-cols-[1fr_190px]">
                      <label className="relative block">
                        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
                        <input value={clientSearchQuery} onChange={event => setClientSearchQuery(event.target.value)} placeholder="Buscar cliente por nombre o usuario..." className="w-full rounded-xl border border-zinc-800 bg-zinc-950 py-3 pl-9 pr-3 text-xs text-white outline-none focus:border-amber-500/50" />
                      </label>
                      <select value={clientFollowUpFilter} onChange={event => setClientFollowUpFilter(event.target.value)} aria-label="Filtrar clientes por seguimiento" className="rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-3 text-xs font-bold text-zinc-200 outline-none focus:border-amber-500/50">
                        <option value="all">Todos los estados</option>
                        <option value="attention">Necesitan revisión</option>
                        <option value="password-recovery">Solicitudes de recuperación</option>
                        <option value="exercise-feedback">Feedback de ejercicios</option>
                        <option value="follow-up-overdue">Seguimiento vencido</option>
                        <option value="questionnaire">Cuestionario pendiente</option>
                        <option value="inactive">Inactivos +14 días</option>
                        <option value="no-training">Sin entrenamientos</option>
                        <option value="active">Al día</option>
                      </select>
                    </div>
                    <p id="admin-client-list" className="scroll-mt-4 text-[9px] font-bold uppercase tracking-wider text-zinc-600">{filteredAdminClients.length} de {adminClientEntries.length} clientes</p>
                    <div className="grid grid-cols-2 gap-3">
                    {filteredAdminClients.map(({ id, profile: c, followUp }) => {
                    const isSelected = editingClientId === id;
                    const dayCount = Array.isArray(c.workoutData?.days) ? c.workoutData.days.length : 0;
                    const logCount = Object.values(c.logs || {}).flat().length;
                    const sessionCount = Number(c.completedSessionsTotal) || 0;
                    const statusStyles = {
                      questionnaire: 'bg-red-500/15 text-red-300',
                      inactive: 'bg-orange-500/15 text-orange-300',
                      'no-training': 'bg-zinc-700 text-zinc-300',
                      active: 'bg-emerald-500/15 text-emerald-300'
                    };
                    return (
                      <div key={id} role="button" tabIndex={0}
                        onClick={() => handleClientSelect(id)}
                        onKeyDown={event => {
                          if (event.target !== event.currentTarget) return;
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            handleClientSelect(id);
                          }
                        }}
                        className={`relative p-4 rounded-2xl border text-left transition-all active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${isSelected ? 'border-amber-500 bg-amber-500/10 shadow-lg shadow-amber-500/10' : 'border-zinc-800 bg-zinc-800/50 hover:border-zinc-700 hover:bg-zinc-800'}`}>
                        <div className={`w-10 h-10 rounded-xl bg-gradient-to-br ${String(c.color || 'from-blue-600 to-indigo-500')} flex items-center justify-center text-white text-xs font-black mb-2 overflow-hidden`}>
                          {c.avatar ? <img src={c.avatar} alt="" className="w-full h-full object-cover" /> : String(c.name || id).charAt(0).toUpperCase()}
                        </div>
                        <p className={`text-sm font-black truncate ${isSelected ? 'text-amber-500' : 'text-white'}`}>{String(c.name || id)}</p>
                        <p className="text-[9px] text-zinc-500 truncate mt-0.5">{String(c.subtitle || '—')}</p>
                        <div className="flex items-center gap-3 mt-2 flex-wrap">
                          <span className="text-[8px] text-zinc-600 font-bold">{sessionCount} sesiones</span>
                          <span className="text-[8px] text-zinc-600 font-bold">Rutina: {dayCount} días</span>
                          <span className="text-[8px] text-zinc-600 font-bold">{logCount} logs</span>
                          {followUp.pendingFeedbackCount > 0 && <span className="rounded bg-rose-500/15 px-1.5 py-0.5 text-[8px] font-black uppercase text-rose-300">{followUp.pendingFeedbackCount} opiniones nuevas</span>}
                          <span className={`text-[8px] font-black uppercase px-1.5 py-0.5 rounded ${statusStyles[followUp.key]}`}>{followUp.label}</span>
                        </div>
                        <p className="mt-2 text-[8px] text-zinc-500">Última actividad: {followUp.lastActivity ? followUp.lastActivity.toLocaleDateString('es-ES') : 'Sin actividad registrada'}</p>
                        {followUp.passwordRecoveryPending && <p className="mt-1 text-[8px] font-black uppercase text-cyan-300">Solicita recuperar acceso</p>}
                        {followUp.nextAction && <p className={`mt-1 truncate text-[8px] font-bold ${followUp.actionOverdue ? 'text-red-300' : 'text-amber-300'}`}>{followUp.actionOverdue ? 'Seguimiento vencido: ' : 'Próximo seguimiento: '}{followUp.nextAction.title}</p>}
                        {followUp.passwordRecoveryPending && <p className="mt-1 text-[8px] font-black uppercase text-cyan-300">Solicitó recuperar contraseña</p>}
                        <div className="absolute top-3 right-3 flex items-center gap-2">
                          <button type="button" aria-label={`Ver detalles de ${String(c.name || id)}`} onClick={(e) => { e.stopPropagation(); setClientInfoTarget(id); setShowClientInfoModal(true); setAdminResetPwd(""); setAdminResetPwdConfirm(""); setAdminResetError(""); setAdminResetSuccess(""); }} className="text-zinc-600 transition-colors hover:text-amber-500"><Eye size={14}/></button>
                          <button
                            type="button"
                            aria-label={`Eliminar cliente ${String(c.name || id)}`}
                            onClick={event => {
                              event.stopPropagation();
                              setClientToDelete(id);
                              setShowDeleteConfirmModal(true);
                            }}
                            className="text-zinc-600 transition-colors hover:text-red-400"
                          >
                            <Trash2 size={14}/>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                  </div>
                  </div>
                )}
                
                {clientDetailOnly && adminClientDashboardView !== 'editor' && editingClientId && db[editingClientId] && (
                  <section className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900/80 p-3 shadow-xl" aria-label="Panel del cliente">
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-[10px] font-black uppercase tracking-wider text-zinc-400">Panel del cliente</p>
                      <button type="button" onClick={() => { setClientDetailOnly(false); setEditingClientId(null); setCurrentClientId('entrenador'); setIsEditingClientRoutine(false); }} className="rounded-lg px-2 py-1 text-[9px] font-bold text-amber-400 hover:bg-amber-500/10">← Clientes</button>
                    </div>
                    <div role="group" aria-label="Secciones de la ficha" className="grid grid-cols-3 gap-2">
                      {[
                        { id: 'summary', label: 'Resumen', value: `${selectedClientSummary?.completedSessions || 0} sesiones`, Icon: Activity },
                        { id: 'questionnaire', label: 'Cuestionario', value: hasSubmittedQuestionnaire(db[editingClientId]) ? 'Realizado' : 'Pendiente', Icon: CheckCircle2 },
                        { id: 'routine', label: 'Rutina', value: `${selectedClientSummary?.plannedDays || 0} días`, Icon: Dumbbell }
                      ].map(({ id, label, value, Icon }) => (
                        <button key={id} type="button" aria-pressed={adminClientDashboardView === id} onClick={() => setAdminClientDashboardView(id)}
                          className={`min-w-0 rounded-xl border p-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${adminClientDashboardView === id ? 'border-amber-500/40 bg-amber-500/10 text-amber-200' : 'border-zinc-800 bg-zinc-950/70 text-zinc-400 hover:border-zinc-700'}`}>
                          <span className="flex items-center gap-1.5 text-[9px] font-black uppercase"><Icon size={13} className="shrink-0"/> <span className="truncate">{label}</span></span>
                          <span className="mt-1 block truncate text-[8px] font-semibold opacity-70">{value}</span>
                        </button>
                      ))}
                    </div>
                    {adminClientDashboardView === 'summary' && selectedClientSummary && (
                      <div className="space-y-2">
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                          {[
                            { label: 'Sesiones', value: selectedClientSummary.completedSessions },
                            { label: 'Días activos', value: selectedClientSummary.activeDays },
                            { label: 'Días de rutina', value: selectedClientSummary.plannedDays },
                            { label: 'Opiniones nuevas', value: selectedClientSummary.pendingFeedbackCount }
                          ].map(item => (
                            <div key={item.label} className="rounded-xl border border-zinc-800 bg-zinc-950/80 p-2.5">
                              <p className="text-[8px] font-black uppercase text-zinc-500">{item.label}</p>
                              <p className={`mt-1 text-lg font-black tabular-nums ${item.label === 'Opiniones nuevas' && item.value > 0 ? 'text-rose-300' : 'text-white'}`}>{item.value}</p>
                            </div>
                          ))}
                        </div>
                        <div className="grid gap-2 sm:grid-cols-2">
                          <div className="rounded-xl border border-amber-500/15 bg-amber-500/5 p-3">
                            <p className="text-[8px] font-black uppercase text-amber-300">Objetivo</p>
                            <p className="mt-1 text-xs font-bold text-white">{selectedClientSummary.objective}</p>
                          </div>
                          <div className="rounded-xl border border-red-500/15 bg-red-500/5 p-3">
                            <p className="text-[8px] font-black uppercase text-red-300">Lesiones / alertas</p>
                            <p className="mt-1 line-clamp-2 text-xs text-zinc-200">{selectedClientSummary.injuries}</p>
                          </div>
                        </div>
                        {db[editingClientId].completedSessions?.[0] && (
                          <p className="rounded-xl border border-zinc-800 bg-zinc-950/70 px-3 py-2 text-[9px] text-zinc-400">
                            Última sesión: <span className="font-bold text-zinc-200">{db[editingClientId].completedSessions[0].dayTitle}</span> · {new Date(db[editingClientId].completedSessions[0].finishedAt).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' })}
                          </p>
                        )}
                      </div>
                    )}
                    {adminClientDashboardView === 'questionnaire' && (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-950/70 p-3">
                          <div>
                            <p className="text-[9px] font-black uppercase text-amber-300">Cuestionario</p>
                            <p className="mt-1 text-[9px] text-zinc-400">{hasSubmittedQuestionnaire(db[editingClientId]) ? 'El cliente ya lo ha enviado' : 'Aún no ha enviado sus respuestas'}</p>
                          </div>
                          <button type="button" onClick={() => updateUserInCloud(editingClientId, user => ({ ...user, questionnaireRequired: user.questionnaireRequired !== true }))}
                            aria-pressed={db[editingClientId].questionnaireRequired === true}
                            className="rounded-lg border border-amber-500/20 bg-amber-500/10 px-2.5 py-2 text-[8px] font-black uppercase text-amber-300">
                            {db[editingClientId].questionnaireRequired === true ? 'Dejar de pedir' : 'Solicitar'}
                          </button>
                        </div>
                        <QuestionnaireAnswers questionnaire={db[editingClientId].questionnaire || {}} defaultOpen />
                      </div>
                    )}
                    {adminClientDashboardView === 'routine' && (
                      <div className="space-y-2">
                        <button
                          type="button"
                          onClick={() => { setTemplateLibraryClientId(editingClientId); setShowWorkoutTemplateLibrary(true); }}
                          className="flex w-full items-center justify-between rounded-xl border border-amber-500/20 bg-amber-500/[0.06] px-3 py-3 text-left hover:border-amber-500/40"
                        >
                          <span>
                            <span className="block text-[9px] font-black uppercase text-amber-300">Aplicar plantilla</span>
                            <span className="mt-1 block text-[8px] text-zinc-500">Sugerencias según el cuestionario de este cliente</span>
                          </span>
                          <BookOpen size={15} className="text-amber-300" />
                        </button>
                        <ClientRoutineCopier
                          clients={adminClientEntries}
                          targetClientId={editingClientId}
                          targetDays={Array.isArray(db[editingClientId].workoutData?.days) ? db[editingClientId].workoutData.days : []}
                          onCopy={(sourceClientId, mode) => copyClientRoutine(editingClientId, sourceClientId, mode)}
                        />
                        {(Array.isArray(db[editingClientId].workoutData?.days) ? db[editingClientId].workoutData.days : []).map((day, index) => (
                          <button
                            key={day.id ?? index}
                            type="button"
                            onClick={() => { setEditingDayId(day.id); setAdminClientEditorView('routine'); setAdminClientDashboardView('editor'); }}
                            aria-label={`Ver información de ${String(day.title || `Día ${index + 1}`)}`}
                            className="flex w-full items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950/70 p-3 text-left transition-colors hover:border-amber-500/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
                          >
                            <div className="min-w-0">
                              <p className="truncate text-[10px] font-black text-white">{String(day.title || `Día ${index + 1}`)}</p>
                              <p className="mt-1 truncate text-[8px] text-zinc-500">{String(day.focus || 'Sin enfoque indicado')}</p>
                            </div>
                            <span className="flex shrink-0 items-center gap-2">
                              <span className="rounded-lg bg-zinc-800 px-2 py-1 text-[8px] font-bold text-zinc-300">{Array.isArray(day.exercises) ? day.exercises.length : 0} ejercicios</span>
                              <ChevronRight size={14} className="text-zinc-500"/>
                            </span>
                          </button>
                        ))}
                        {selectedClientSummary?.plannedDays === 0 && <p className="rounded-xl border border-dashed border-zinc-700 p-3 text-center text-[9px] text-zinc-500">Aún no hay días en la rutina.</p>}
                        <button type="button" onClick={() => { setAdminClientEditorView('routine'); setAdminClientDashboardView('editor'); }} className="w-full rounded-xl bg-amber-500 px-4 py-3 text-[9px] font-black uppercase text-black hover:bg-amber-400">Editar rutina completa</button>
                      </div>
                    )}
                  </section>
                )}

                {editingClientId && db[editingClientId] && (!clientDetailOnly || adminClientDashboardView === 'editor') && (
                  <div id="admin-client-routine-editor" className={`${clientDetailOnly ? 'space-y-5' : 'border-t border-zinc-800 pt-12 space-y-12 mt-8'} animate-in slide-in-from-top-4`}>
                    {clientDetailOnly && (
                      <button
                        type="button"
                        onClick={() => {
                          if (editingDayId !== null) {
                            setEditingDayId(null);
                            setNewEx({ name: "", s: 3, r: "12", tip: "", mus: "", yt: "", img: "" });
                            setAddingNewMusGroup(false);
                            setSelectedMusculoGroup("");
                            setAdminClientEditorView('routine');
                            setAdminClientDashboardView('routine');
                            return;
                          }
                          setAdminClientDashboardView('summary');
                        }}
                        className="rounded-lg px-2 py-1 text-[9px] font-bold text-amber-400 hover:bg-amber-500/10"
                      >
                        ← Volver {editingDayId !== null ? 'a la rutina' : 'al panel del cliente'}
                      </button>
                    )}
                    <div className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-3">
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-black text-white">{String(db[editingClientId].name || editingClientId)}</p>
                          <p className="truncate text-[9px] text-zinc-500">{String(db[editingClientId].subtitle || 'Ficha del cliente')}</p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <button
                            type="button"
                            disabled={isGeneratingClientPdf}
                            onClick={async () => {
                              const selectedClient = db[editingClientId];
                              if (!selectedClient || isGeneratingClientPdf) return;
                              setIsGeneratingClientPdf(true);
                              try {
                                await generatePDFReport(selectedClient, Array.isArray(selectedClient.workoutData?.days) ? selectedClient.workoutData.days : []);
                                showSuccess('PDF descargado correctamente.');
                              } catch (pdfError) {
                                err('❌ Error generando PDF del cliente:', pdfError.message);
                                showError('No se pudo generar el PDF. Inténtalo de nuevo.');
                              } finally {
                                setIsGeneratingClientPdf(false);
                              }
                            }}
                            className="flex items-center gap-1 rounded-lg bg-zinc-800 px-2.5 py-2 text-[8px] font-black uppercase text-zinc-200 disabled:cursor-wait disabled:opacity-60"
                          >
                            {isGeneratingClientPdf ? <Loader2 size={13} className="animate-spin" /> : <Download size={13}/>}
                            PDF
                          </button>
                          <button type="button" onClick={() => { setShowDeleteConfirmModal(true); setClientToDelete(editingClientId); }} className="flex items-center gap-1 rounded-lg border border-red-500/20 bg-red-500/10 px-2.5 py-2 text-[8px] font-black uppercase text-red-300"><Trash2 size={13}/> Eliminar</button>
                        </div>
                      </div>
                      <details className="mt-2 border-t border-zinc-800 pt-2">
                        <summary className="cursor-pointer text-[8px] font-black uppercase tracking-wide text-zinc-500">Editar perfil</summary>
                        <div className="mt-3 grid gap-2 sm:grid-cols-2">
                          <button type="button" onClick={() => handleAvatarUpload(editingClientId)} className="flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-950 p-2 text-left text-[9px] font-bold text-zinc-300">
                            {db[editingClientId].avatar ? <img src={db[editingClientId].avatar} alt="" className="h-8 w-8 rounded-lg object-cover" /> : <User size={18} className="text-zinc-500"/>}
                            Cambiar avatar <Camera size={12} className="text-amber-400"/>
                          </button>
                          <label className="text-[8px] font-black uppercase text-zinc-500">Nombre
                            <input key={`name-${editingClientId}`} defaultValue={String(db[editingClientId].name || "")} maxLength="50" onBlur={e => { const val = e.target.value; clearTimeout(adminBlurTimerRef.current); adminBlurTimerRef.current = setTimeout(() => updateUserInCloud(editingClientId, u => ({...u, name: sanitizeInput(val)})), 500); }} className="mt-1 w-full rounded-lg border border-zinc-800 bg-zinc-950 p-2 text-xs font-bold text-white outline-none focus:border-amber-500" />
                          </label>
                          <label className="text-[8px] font-black uppercase text-zinc-500">Subtítulo
                            <input key={`subtitle-${editingClientId}`} defaultValue={String(db[editingClientId].subtitle || "")} maxLength="60" onBlur={e => { const val = e.target.value; clearTimeout(adminBlurTimerRef.current); adminBlurTimerRef.current = setTimeout(() => updateUserInCloud(editingClientId, u => ({...u, subtitle: sanitizeInput(val)})), 500); }} className="mt-1 w-full rounded-lg border border-zinc-800 bg-zinc-950 p-2 text-xs text-white outline-none focus:border-amber-500" />
                          </label>
                          <label className="text-[8px] font-black uppercase text-zinc-500 sm:col-span-2">Consejo Coach
                            <textarea key={`advice-${editingClientId}`} defaultValue={String(db[editingClientId].advice || "")} maxLength="150" onBlur={e => { const val = e.target.value; clearTimeout(adminBlurTimerRef.current); adminBlurTimerRef.current = setTimeout(() => updateUserInCloud(editingClientId, u => ({...u, advice: sanitizeInput(val)})), 500); }} className="mt-1 w-full rounded-lg border border-zinc-800 bg-zinc-950 p-2 text-xs text-white outline-none focus:border-amber-500" />
                          </label>
                        </div>
                      </details>
                    </div>

                    {clientDetailOnly && (
                      <div role="group" aria-label="Accesos rápidos del cliente" className="grid grid-cols-4 gap-1.5">
                        {[
                          { id: 'routine', label: 'Rutina', count: Array.isArray(db[editingClientId].workoutData?.days) ? db[editingClientId].workoutData.days.length : 0, Icon: Dumbbell },
                          { id: 'feedback', label: 'Opiniones', count: (Array.isArray(db[editingClientId].exerciseFeedback) ? db[editingClientId].exerciseFeedback : []).filter(item => item.status === 'new').length, Icon: MessageSquareHeart },
                          { id: 'followup', label: 'Seguimiento', count: (Array.isArray(db[editingClientId].followUpActions) ? db[editingClientId].followUpActions : []).filter(action => action.status !== 'completed').length, Icon: CalendarDays },
                          { id: 'history', label: 'Historial', count: (Array.isArray(db[editingClientId].routineHistory) ? db[editingClientId].routineHistory : []).length, Icon: History }
                        ].map(({ id, label, count, Icon }) => (
                          <button key={id} type="button" aria-pressed={adminClientEditorView === id} onClick={() => { setAdminClientEditorView(id); if (id === 'history') setShowRoutineHistory(true); }} className={`min-w-0 rounded-xl border p-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${adminClientEditorView === id ? 'border-amber-500/40 bg-amber-500/10 text-amber-200' : 'border-zinc-800 bg-zinc-950/80 text-zinc-400 hover:border-zinc-700'}`}>
                            <span className="flex items-center gap-0.5 text-[7px] font-black uppercase"><Icon size={11} className="shrink-0"/><span className="truncate">{label}</span></span>
                            <span className="mt-1 block text-[7px] font-bold opacity-70">{count} {id === 'feedback' ? 'nuevas' : id === 'followup' ? 'pendientes' : id === 'history' ? 'versiones' : 'días'}</span>
                          </button>
                        ))}
                      </div>
                    )}

                    {(!clientDetailOnly || adminClientEditorView === 'feedback') && (
                    <section className="space-y-3 rounded-2xl border border-rose-500/20 bg-zinc-900/70 p-4" aria-labelledby="exercise-feedback-inbox-title">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <h4 id="exercise-feedback-inbox-title" className="flex items-center gap-2 text-[10px] font-black uppercase tracking-wider text-rose-300"><MessageSquareHeart size={14}/> Opiniones de ejercicios</h4>
                          <p className="mt-1 text-[9px] text-zinc-500">Feedback del cliente, separado de las notas técnicas de máquina.</p>
                        </div>
                        <span className="rounded-full bg-rose-500/10 px-2 py-1 text-[8px] font-black text-rose-300">{(Array.isArray(db[editingClientId].exerciseFeedback) ? db[editingClientId].exerciseFeedback : []).filter(item => item.status === 'new').length} nuevas</span>
                      </div>
                      {(!Array.isArray(db[editingClientId].exerciseFeedback) || db[editingClientId].exerciseFeedback.length === 0)
                        ? <p className="rounded-xl border border-dashed border-zinc-800 p-4 text-center text-[9px] text-zinc-500">Aún no hay opiniones de ejercicios para este cliente.</p>
                        : <AdminExerciseFeedbackInbox
                            items={[...db[editingClientId].exerciseFeedback].sort((a, b) => Number(a.status !== 'new') - Number(b.status !== 'new') || new Date(b.createdAt) - new Date(a.createdAt))}
                            onReview={feedbackId => updateExerciseFeedbackStatus(editingClientId, feedbackId, 'reviewed')}
                            onResolve={feedbackId => updateExerciseFeedbackStatus(editingClientId, feedbackId, 'resolved')}
                            onOpenExercise={(dayId, exerciseName) => openFeedbackExercise(editingClientId, dayId, exerciseName)}
                          />}
                    </section>
                    )}

                    {(!clientDetailOnly || adminClientEditorView === 'followup') && (
                    <section className="space-y-4 rounded-2xl border border-amber-500/20 bg-zinc-900/70 p-4" aria-labelledby="follow-up-actions-heading">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <h4 id="follow-up-actions-heading" className="flex items-center gap-2 text-[10px] font-black uppercase tracking-wider text-amber-400"><CalendarDays size={14}/> Plan de seguimiento</h4>
                          <p className="mt-1 text-[9px] text-zinc-500">Acciones privadas del entrenador para este cliente.</p>
                        </div>
                        <span className="text-[9px] font-bold text-zinc-500">{(Array.isArray(db[editingClientId].followUpActions) ? db[editingClientId].followUpActions : []).filter(action => action.status !== 'completed').length} pendientes</span>
                      </div>

                      <div className="grid gap-2 sm:grid-cols-[1fr_150px_auto]">
                        <input value={followUpActionTitle} onChange={event => setFollowUpActionTitle(event.target.value)} maxLength={160} placeholder="Ej. Revisar adherencia y ajustar cargas" aria-label="Acción de seguimiento" className="min-w-0 rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-3 text-xs text-white outline-none focus:border-amber-500" />
                        <input type="date" value={followUpActionDueDate} onChange={event => setFollowUpActionDueDate(event.target.value)} aria-label="Fecha de seguimiento" className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-3 text-xs text-white outline-none focus:border-amber-500" />
                        <button onClick={() => addFollowUpAction(editingClientId)} disabled={!followUpActionTitle.trim()} className="flex items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-3 text-[9px] font-black uppercase text-black disabled:opacity-40"><Plus size={14}/> Añadir</button>
                      </div>

                      <div className="space-y-2">
                        {[...(Array.isArray(db[editingClientId].followUpActions) ? db[editingClientId].followUpActions : [])]
                          .sort((a, b) => Number(a.status === 'completed') - Number(b.status === 'completed') || String(a.dueDate || '9999-12-31').localeCompare(String(b.dueDate || '9999-12-31')))
                          .map(action => {
                            const overdue = action.status !== 'completed' && action.dueDate && action.dueDate < new Date().toISOString().slice(0, 10);
                            return (
                              <div key={action.id} className={`flex items-center gap-3 rounded-xl border p-3 ${overdue ? 'border-red-500/30 bg-red-500/5' : 'border-zinc-800 bg-zinc-950/80'}`}>
                                <button onClick={() => toggleFollowUpAction(editingClientId, action.id)} aria-label={action.status === 'completed' ? 'Reabrir seguimiento' : 'Marcar seguimiento como completado'} className={`shrink-0 ${action.status === 'completed' ? 'text-emerald-400' : 'text-zinc-500 hover:text-amber-400'}`}>
                                  <CheckCircle2 size={18}/>
                                </button>
                                <div className="min-w-0 flex-1">
                                  <p className={`break-words text-xs font-bold ${action.status === 'completed' ? 'text-zinc-500 line-through' : 'text-zinc-200'}`}>{action.title}</p>
                                  <p className={`mt-1 text-[8px] font-black uppercase ${overdue ? 'text-red-300' : action.status === 'completed' ? 'text-emerald-400' : 'text-zinc-500'}`}>
                                    {action.status === 'completed' ? 'Completado' : overdue ? 'Vencido' : 'Pendiente'}{action.dueDate ? ` · ${new Date(`${action.dueDate}T00:00:00`).toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' })}` : ' · Sin fecha'}
                                  </p>
                                </div>
                                <button onClick={() => deleteFollowUpAction(editingClientId, action.id)} aria-label="Eliminar seguimiento" className="shrink-0 rounded-lg p-2 text-zinc-600 hover:bg-red-500/10 hover:text-red-400"><Trash2 size={14}/></button>
                              </div>
                            );
                          })}
                        {(Array.isArray(db[editingClientId].followUpActions) ? db[editingClientId].followUpActions : []).length === 0 && <p className="rounded-xl border border-dashed border-zinc-800 p-4 text-center text-[9px] text-zinc-500">Todavía no hay acciones de seguimiento.</p>}
                      </div>
                    </section>
                    )}

                    {(!clientDetailOnly || adminClientEditorView === 'history') && (
                    <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
                      <button onClick={() => setShowRoutineHistory(value => !value)} className="flex w-full items-center justify-between text-left">
                        <span className="flex items-center gap-2 text-[10px] font-black uppercase text-zinc-300"><History size={14} className="text-amber-500"/> Historial de rutina ({(Array.isArray(db[editingClientId].routineHistory) ? db[editingClientId].routineHistory : []).length})</span>
                        <ChevronRight size={14} className={`text-zinc-500 transition-transform ${showRoutineHistory ? 'rotate-90' : ''}`}/>
                      </button>
                      {showRoutineHistory && (
                        <div className="mt-3 space-y-2">
                          {(Array.isArray(db[editingClientId].routineHistory) ? db[editingClientId].routineHistory : []).length === 0 && <p className="text-[9px] text-zinc-500">Los cambios de rutina posteriores a esta mejora aparecerán aquí.</p>}
                          {(Array.isArray(db[editingClientId].routineHistory) ? db[editingClientId].routineHistory : []).map(version => (
                            <div key={version.id} className="flex items-center justify-between gap-3 rounded-xl bg-zinc-950 p-3">
                              <div>
                                <p className="text-[9px] font-bold text-zinc-300">{new Date(version.savedAt).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' })}</p>
                                <p className="mt-1 text-[8px] text-zinc-500">{Array.isArray(version.days) ? version.days.length : 0} días · versión anterior</p>
                              </div>
                              <button onClick={() => {
                                if (!window.confirm('¿Restaurar esta rutina? La actual se guardará como una nueva versión.')) return;
                                updateUserInCloud(editingClientId, user => ({ ...user, workoutData: { ...(user.workoutData || {}), days: structuredClone(version.days || []) } }));
                                setEditingDayId(null);
                                showSuccess('Rutina restaurada');
                              }} className="rounded-lg border border-amber-500/20 bg-amber-500/10 px-3 py-2 text-[8px] font-black uppercase text-amber-300">Restaurar</button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                    )}

                    {/* SELECTOR DE DÍAS */}
                    <div className="space-y-6">
                      <div className="flex justify-between items-center">
                        <h4 className="text-[10px] font-black uppercase text-zinc-400">Días de Entrenamiento ({(Array.isArray(db[editingClientId].workoutData?.days) ? db[editingClientId].workoutData.days : []).length})</h4>
                        {editingDayId && <button onClick={() => { setEditingDayId(null); setNewEx({ name: "", s: 3, r: "12", tip: "", mus: "", yt: "", img: "" }); setAddingNewMusGroup(false); setSelectedMusculoGroup(""); }} className="text-amber-500 text-[9px] font-bold">← Volver</button>}
                      </div>
                      
                      {!editingDayId ? (
                        <>
                          <p className="text-[9px] text-zinc-500 italic mb-2">Pulsa un día abajo para editarlo. Crea nuevos días aquí:</p>
                          <div className="space-y-4 bg-zinc-800/30 p-6 rounded-xl border border-zinc-700/50">
                            <input key={`newday-title-${editingClientId}`} type="text" placeholder="Nombre del día..." className="w-full bg-zinc-800 border border-zinc-700 rounded-xl p-3 text-white text-xs outline-none focus:border-amber-500" value={newDay.title} onChange={e => setNewDay({...newDay, title: e.target.value})} />
                            <input key={`newday-focus-${editingClientId}`} type="text" placeholder="Focus (ej: Fuerza, Hipertrofia)..." className="w-full bg-zinc-800 border border-zinc-700 rounded-xl p-3 text-white text-xs outline-none focus:border-amber-500" value={newDay.focus} onChange={e => setNewDay({...newDay, focus: e.target.value})} />
                            <div className="relative">
                              <button type="button" onClick={() => setNewDayIconDropdownOpen(!newDayIconDropdownOpen)} className="flex items-center gap-2 w-full text-left p-3 rounded-xl bg-zinc-800 border border-zinc-700 hover:border-zinc-600 transition-all">
                                {(() => { const SelIcon = getDayIcon(newDay.icon); return <SelIcon size={16} className="text-amber-500" />; })()}
                                <span className="text-[9px] text-zinc-400 font-bold uppercase flex-1">Icono: {DAY_ICON_OPTIONS.find(o => o.id === newDay.icon)?.label || 'Mancuerna'}</span>
                                <ChevronRight size={12} className={`text-zinc-500 transition-transform ${newDayIconDropdownOpen ? 'rotate-90' : ''}`} />
                              </button>
                              {newDayIconDropdownOpen && (
                                <div className="mt-2 p-2 bg-zinc-800 rounded-xl border border-zinc-700 animate-in slide-in-from-top-2 duration-200">
                                  <div className="grid grid-cols-6 gap-2">
                                    {DAY_ICON_OPTIONS.map(opt => {
                                      const NewDayOptIcon = opt.icon;
                                      const isSelected = newDay.icon === opt.id;
                                      return (
                                        <button key={opt.id} type="button" title={opt.label} onClick={() => { setNewDay({...newDay, icon: opt.id}); setNewDayIconDropdownOpen(false); }} className={`p-2 rounded-lg transition-all ${isSelected ? 'bg-amber-500 text-black scale-110' : 'bg-zinc-700/50 text-zinc-400 hover:bg-zinc-600 hover:text-white'}`}>
                                          <NewDayOptIcon size={16} />
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}
                            </div>
                            <div className="space-y-2">
                              <select key={`newday-warmup-${editingClientId}`} value={newDay.warmupType} onChange={e => setNewDay({...newDay, warmupType: e.target.value})} className="w-full bg-zinc-800 border border-zinc-700 rounded-xl p-3 text-white text-xs outline-none">
                                <option value="warmupLower">🦵 Inferior — Piernas, glúteos, isquios</option>
                                <option value="warmupUpper">💪 Superior — Pecho, espalda, hombros, brazos</option>
                                <option value="warmupAthlos">⚡ Athlos — Full-body, movilidad y core</option>
                              </select>
                              {newDay.warmupType && warmupData[newDay.warmupType] && (
                                <div className="bg-zinc-900/80 rounded-xl p-3 border border-zinc-700/50">
                                  <p className="text-[9px] text-amber-500 font-bold mb-1.5">{warmupData[newDay.warmupType].title}</p>
                                  <p className="text-[8px] text-zinc-400 mb-2">{warmupData[newDay.warmupType].description}</p>
                                  <div className="space-y-1">
                                    {warmupData[newDay.warmupType].steps.map((s, si) => (
                                      <div key={si} className="flex gap-2 text-[8px] text-zinc-500">
                                        <span className="text-amber-500/60">•</span>
                                        <span><strong className="text-zinc-300">{s.name}:</strong> {s.detail}</span>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>
                            <button onClick={() => { if(newDay.title?.trim()) { updateUserInCloud(editingClientId, u => ({ ...u, workoutData: { ...u.workoutData, days: [...(Array.isArray(u.workoutData?.days) ? u.workoutData.days : []), { id: Date.now(), title: sanitizeInput(newDay.title), focus: sanitizeInput(newDay.focus), warmupType: newDay.warmupType, icon: newDay.icon, exercises: [] }] } })); setNewDay({ title: "", focus: "", warmupType: "warmupLower", icon: "dumbbell" }); showSuccess("Día creado ✨"); } }} className="w-full bg-amber-500 text-black font-black py-3 rounded-xl text-[10px] uppercase active:scale-95">+ Crear Día</button>
                          </div>

                          {/* 🤖 AI ROUTINE GENERATOR */}
                          <div className="mt-4">
                            <button onClick={() => { setShowAiGenerator(!showAiGenerator); setAiGeneratedRoutine(null); setAiError(""); }} className={`w-full py-4 rounded-2xl text-[10px] font-black uppercase flex items-center justify-center gap-2 active:scale-95 transition-all border-2 ${showAiGenerator ? 'bg-purple-500 text-white border-purple-500 shadow-lg shadow-purple-500/20' : 'bg-zinc-900 text-purple-400 border-purple-500/30 hover:border-purple-500/60 border-dashed'}`}>
                              <Brain size={16}/> Generar Rutina con IA
                            </button>

                            {showAiGenerator && (
                              <div className="mt-3 bg-zinc-800/90 backdrop-blur-sm p-6 rounded-2xl border border-purple-500/30 space-y-4 animate-in slide-in-from-top-4 duration-300">
                                <div className="flex items-center gap-2 mb-2">
                                  <div className="p-2 rounded-xl bg-purple-500/20"><Brain size={16} className="text-purple-400"/></div>
                                  <div>
                                    <h4 className="text-sm font-black text-white">Asistente IA</h4>
                                    <p className="text-[9px] text-zinc-500">Describe la rutina que necesitas y la IA la creará</p>
                                  </div>
                                </div>

                                <textarea
                                  value={aiPromptText}
                                  onChange={e => setAiPromptText(e.target.value)}
                                  placeholder={"Ej: Rutina de 4 días para hipertrofia de tren superior.\nDía 1: Pecho y tríceps, Día 2: Espalda y bíceps...\n\nO simplemente: Rutina fullbody 3 días para principiante mujer"}
                                  className="w-full bg-zinc-900 border border-zinc-700 rounded-xl p-4 text-white text-xs outline-none focus:border-purple-500 transition-colors resize-none"
                                  rows="4"
                                  maxLength="1000"
                                />
                                <div className="flex items-center justify-between">
                                  <span className="text-[8px] text-zinc-600">{aiPromptText.length}/1000</span>
                                  <button
                                    onClick={generateAiRoutine}
                                    disabled={aiGenerating || !aiPromptText.trim()}
                                    className={`px-6 py-2.5 rounded-xl text-[10px] font-black uppercase flex items-center gap-2 transition-all active:scale-95 ${aiGenerating || !aiPromptText.trim() ? 'bg-zinc-700 text-zinc-500 cursor-not-allowed' : 'bg-purple-500 text-white shadow-lg shadow-purple-500/20 hover:bg-purple-400'}`}
                                  >
                                    {aiGenerating ? <><div className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin"/> Generando...</> : <><Zap size={14}/> Generar</>}
                                  </button>
                                </div>

                                {aiError && (
                                  <div className="bg-red-500/10 border border-red-500/20 p-3 rounded-xl flex items-start gap-2">
                                    <X size={14} className="text-red-400 shrink-0 mt-0.5"/>
                                    <p className="text-[10px] text-red-400">{aiError}</p>
                                  </div>
                                )}

                                {aiGeneratedRoutine && (
                                  <div className="space-y-4 animate-in slide-in-from-bottom-4 duration-300">
                                    <div className="flex items-center gap-2 py-2">
                                      <div className="h-px flex-1 bg-purple-500/30"/>
                                      <span className="text-[10px] font-black uppercase tracking-widest text-purple-400">Vista Previa</span>
                                      <div className="h-px flex-1 bg-purple-500/30"/>
                                    </div>

                                    <div className="space-y-3 max-h-[60vh] overflow-y-auto pr-1">
                                      {aiGeneratedRoutine.days.map((day, di) => (
                                        <div key={di} className="bg-zinc-900 rounded-2xl border border-zinc-700 overflow-hidden">
                                          <div className="bg-zinc-800 px-4 py-3 border-b border-zinc-700">
                                            <h5 className="text-sm font-black text-white">{day.title}</h5>
                                            {day.focus && <span className="text-[9px] text-amber-500 font-bold uppercase">{day.focus}</span>}
                                          </div>
                                          <div className="p-3 space-y-1.5">
                                            {day.exercises.map((ex, ei) => (
                                              <div key={ei} className="flex items-center gap-3 p-2.5 rounded-xl bg-zinc-800/50">
                                                {ex.img ? <img src={ex.img} alt="" className="w-10 h-10 rounded-lg object-cover shrink-0" onError={imgError}/> : <div className="w-10 h-10 rounded-lg bg-zinc-700 flex items-center justify-center shrink-0"><Dumbbell size={14} className="text-zinc-500"/></div>}
                                                <div className="flex-1 min-w-0">
                                                  <p className="text-xs font-bold text-white truncate">{ex.name}</p>
                                                  <div className="flex items-center gap-2">
                                                    <span className="text-[9px] text-purple-400 font-bold">{ex.s}×{ex.r}</span>
                                                    <span className="text-[8px] text-zinc-600">•</span>
                                                    <span className="text-[8px] text-zinc-500">{ex.mus}</span>
                                                  </div>
                                                  {ex.tip && <p className="text-[8px] text-zinc-600 truncate mt-0.5">💡 {ex.tip}</p>}
                                                </div>
                                              </div>
                                            ))}
                                          </div>
                                        </div>
                                      ))}
                                    </div>

                                    <div className="flex gap-2 pt-2">
                                      <button onClick={applyAiRoutine} className="flex-1 bg-purple-500 text-white font-black py-3 rounded-xl text-[10px] uppercase active:scale-95 flex items-center justify-center gap-2 shadow-lg shadow-purple-500/20"><Plus size={14}/> Aplicar Rutina ({aiGeneratedRoutine.days.length} días)</button>
                                      <button onClick={() => setAiGeneratedRoutine(null)} className="px-4 bg-zinc-700 text-zinc-300 font-bold py-3 rounded-xl text-[10px] uppercase active:scale-95"><Trash2 size={14}/></button>
                                    </div>
                                    <p className="text-[8px] text-zinc-600 text-center">Los días se añadirán a la rutina existente. Podrás editarlos después.</p>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        </>
                      ) : (
                        /* VISTA VISUAL DE EJERCICIOS DEL DÍA - Misma vista que el cliente */
                        <div className="space-y-6">
                          {(() => {
                            const day = db[editingClientId].workoutData?.days?.find(d => d.id === editingDayId);
                            const exercises = Array.isArray(day?.exercises) ? day.exercises : [];
                            return (
                              <>
                                {/* Header del día con edición inline */}
                                <div className="bg-zinc-800/80 p-5 rounded-2xl border border-zinc-700 space-y-3">
                                  <input key={`dayedit-title-${editingDayId}`} defaultValue={String(day?.title || "")} onBlur={e => modifyDayData(editingDayId, 'title', e.target.value)} className="w-full bg-transparent text-white text-lg font-black outline-none border-b border-zinc-600 pb-2 focus:border-amber-500 transition-colors" placeholder="Nombre del día..." />
                                  <div className="flex gap-3 items-center">
                                    <input key={`dayedit-focus-${editingDayId}`} defaultValue={String(day?.focus || "")} onBlur={e => modifyDayData(editingDayId, 'focus', e.target.value)} placeholder="Focus..." className="flex-1 bg-zinc-900 px-3 py-2 rounded-xl text-xs text-zinc-300 outline-none border border-zinc-700 focus:border-amber-500" />
                                    <button onClick={() => removeDayFromRoutine(editingDayId)} className="bg-red-500/10 text-red-400 px-3 py-2 rounded-xl text-[9px] font-bold active:scale-95 flex items-center gap-1 border border-red-500/20 hover:bg-red-500/20"><Trash2 size={12}/> Eliminar día</button>
                                  </div>
                                  {/* Icon dropdown */}
                                  <div>
                                    <button onClick={() => setIconDropdownOpen(iconDropdownOpen === editingDayId ? null : editingDayId)} className="flex items-center gap-2 w-full text-left p-2 rounded-lg bg-zinc-700/30 hover:bg-zinc-700/50 transition-all">
                                      {(() => { const EditDayIcon = getDayIcon(day?.icon); return <EditDayIcon size={14} className="text-amber-500" />; })()}
                                      <span className="text-[8px] text-zinc-400 font-bold uppercase flex-1">Cambiar icono</span>
                                      <ChevronRight size={12} className={`text-zinc-500 transition-transform ${iconDropdownOpen === editingDayId ? 'rotate-90' : ''}`} />
                                    </button>
                                    {iconDropdownOpen === editingDayId && (
                                      <div className="mt-2 p-2 bg-zinc-900 rounded-xl border border-zinc-700 animate-in slide-in-from-top-2 duration-200">
                                        <div className="grid grid-cols-6 gap-1.5">
                                          {DAY_ICON_OPTIONS.map(opt => {
                                            const OptIcon = opt.icon;
                                            const isSelected = (day?.icon || "dumbbell") === opt.id;
                                            return (
                                              <button key={opt.id} title={opt.label} onClick={() => { updateUserInCloud(editingClientId, u => { const days = [...(Array.isArray(u.workoutData?.days) ? u.workoutData.days : [])]; const di = days.findIndex(d => d.id === editingDayId); if(di > -1) days[di] = { ...days[di], icon: opt.id }; return { ...u, workoutData: { ...u.workoutData, days } }; }); setIconDropdownOpen(null); }} className={`p-1.5 rounded-lg transition-all ${isSelected ? 'bg-amber-500 text-black scale-110' : 'bg-zinc-700/50 text-zinc-400 hover:bg-zinc-600 hover:text-white'}`}>
                                                <OptIcon size={14} />
                                              </button>
                                            );
                                          })}
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                </div>

                                {/* Ejercicios en formato visual (como las ve el cliente) */}
                                <div className="space-y-6">
                                  {(() => {
                                    const rendered = [];
                                    let idx = 0;
                                    while (idx < exercises.length) {
                                      const ex = exercises[idx];
                                      const isSuperset = (ex.superset === true || ex.superset === 'true') && idx < exercises.length - 1;
                                      if (isSuperset) {
                                        const ex2 = exercises[idx + 1];
                                        rendered.push(
                                          <div key={idx} className="relative border-2 border-purple-500/60 rounded-[2.5rem] p-2 bg-purple-500/10 shadow-lg shadow-purple-950/30">
                                            <div className="flex flex-col items-center justify-center gap-1 py-3 mb-2">
                                              <span className="rounded-full border border-purple-400/30 bg-purple-500/20 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-purple-200 flex items-center gap-1.5"><Zap size={12}/> Superserie · 2 ejercicios</span>
                                              <span className="text-[9px] font-semibold text-purple-300/80">Realiza el segundo ejercicio seguido, sin descanso</span>
                                            </div>
                                            <div className="flex items-center justify-center gap-2 pb-2">
                                              <div className="h-px flex-1 bg-purple-500/30" />
                                              <span className="text-[9px] font-black uppercase tracking-widest text-purple-300">Bloque unido</span>
                                              <div className="h-px flex-1 bg-purple-500/30" />
                                            </div>
                                            {[ex, ex2].map((ssEx, ssI) => {
                                              const realIdx = idx + ssI;
                                              return (
                                                <div key={realIdx} className={`bg-zinc-900 rounded-[2rem] border border-purple-500/20 overflow-hidden shadow-lg ${ssI === 0 ? 'mb-2' : ''}`}>
                                                  <div className="bg-purple-500/10 px-4 py-2 text-[9px] font-black uppercase tracking-wider text-purple-200">Ejercicio {ssI + 1} de la superserie</div>
                                                  {renderAdminExerciseCard(ssEx, realIdx, exercises)}
                                                </div>
                                              );
                                            })}
                                            <button type="button" onClick={() => modifyExerciseData(editingDayId, idx, 'superset', false)} className="w-full mt-2 py-2 text-[9px] font-bold text-purple-300 hover:text-white uppercase flex items-center justify-center gap-1"><X size={12}/> Quitar superserie</button>
                                          </div>
                                        );
                                        idx += 2;
                                      } else {
                                        rendered.push(
                                          <div key={idx}>
                                            <div className="bg-zinc-900 rounded-[2rem] border border-zinc-800 overflow-hidden shadow-lg">
                                              {renderAdminExerciseCard(ex, idx, exercises)}
                                            </div>
                                            {idx < exercises.length - 1 && !(exercises[idx + 1]?.superset === true || exercises[idx + 1]?.superset === 'true') && !(idx > 0 && (exercises[idx - 1]?.superset === true || exercises[idx - 1]?.superset === 'true')) && (
                                              <button
                                                type="button"
                                                aria-label={`Crear superserie: ${String(ex.name || 'ejercicio')} y ${String(exercises[idx + 1]?.name || 'siguiente ejercicio')}`}
                                                onClick={() => createExerciseSuperset(editingDayId, idx)}
                                                className="w-full mt-2 rounded-xl border border-purple-500/30 bg-purple-500/10 py-2.5 text-[10px] font-black text-purple-300 hover:border-purple-400/70 hover:bg-purple-500/20 hover:text-white uppercase flex items-center justify-center gap-2 transition-colors"
                                              >
                                                <Zap size={12}/> Crear superserie con el siguiente ejercicio
                                              </button>
                                            )}
                                          </div>
                                        );
                                        idx++;
                                      }
                                    }
                                    return rendered;
                                  })()}

                                {/* BOTÓN AÑADIR EJERCICIO */}
                                <button onClick={() => setShowAddExercisePanel(!showAddExercisePanel)} className={`w-full py-4 rounded-2xl text-[10px] font-black uppercase flex items-center justify-center gap-2 active:scale-95 transition-all border-2 border-dashed ${showAddExercisePanel ? 'bg-amber-500 text-black border-amber-500' : 'bg-zinc-900 text-amber-500 border-amber-500/30 hover:border-amber-500/60'}`}>
                                  <Plus size={16}/> Añadir Ejercicio
                                </button>

                                {/* Panel de selección de ejercicio */}
                                {showAddExercisePanel && (
                                  <div className="bg-zinc-800/90 backdrop-blur-sm p-6 rounded-2xl border border-zinc-700 space-y-4 animate-in slide-in-from-bottom-4 duration-300">

                                    {/* Mis ejercicios guardados (biblioteca personal) */}
                                    {customExercises.length > 0 && (
                                      <div className="space-y-2">
                                        <button onClick={() => setShowCustomLibrary(!showCustomLibrary)} className="w-full flex items-center justify-between text-left">
                                          <p className="text-[9px] text-amber-500 font-black uppercase flex items-center gap-1.5">📚 Mi biblioteca ({customExercises.length})</p>
                                          <ChevronRight size={14} className={`text-amber-500 transition-transform ${showCustomLibrary ? 'rotate-90' : ''}`} />
                                        </button>
                                        {showCustomLibrary && (
                                          <div className="space-y-2 max-h-60 overflow-y-auto">
                                            {customExercises.map((ce, ceIdx) => (
                                              <div key={ceIdx} className="relative">
                                                {editingCustomExIdx === ceIdx ? (
                                                  <div className="bg-zinc-900 p-3 rounded-xl border border-amber-500/50 space-y-2">
                                                    <input defaultValue={ce.name} onBlur={e => { if(e.target.value.trim()) updateCustomExercise(ceIdx, { ...ce, name: e.target.value }); }} className="w-full bg-zinc-800 p-2 rounded-lg text-white text-xs outline-none border border-zinc-700" />
                                                    <div className="grid grid-cols-3 gap-1.5">
                                                      <input type="number" defaultValue={ce.s} onBlur={e => updateCustomExercise(ceIdx, { ...ce, s: parseInt(e.target.value) || 3 })} className="bg-zinc-800 p-1.5 rounded-lg text-white text-[10px] outline-none border border-zinc-700 text-center" placeholder="Series" />
                                                      <input defaultValue={ce.r} onBlur={e => updateCustomExercise(ceIdx, { ...ce, r: e.target.value })} className="bg-zinc-800 p-1.5 rounded-lg text-white text-[10px] outline-none border border-zinc-700 text-center" placeholder="Reps" />
                                                      <input defaultValue={ce.mus} onBlur={e => updateCustomExercise(ceIdx, { ...ce, mus: e.target.value })} className="bg-zinc-800 p-1.5 rounded-lg text-white text-[10px] outline-none border border-zinc-700 text-center" placeholder="Grupo" />
                                                    </div>
                                                    <input defaultValue={ce.tip} onBlur={e => updateCustomExercise(ceIdx, { ...ce, tip: e.target.value })} className="w-full bg-zinc-800 p-1.5 rounded-lg text-white text-[10px] outline-none border border-zinc-700" placeholder="Tip" />
                                                    <input defaultValue={ce.yt} onBlur={e => updateCustomExercise(ceIdx, { ...ce, yt: e.target.value })} className="w-full bg-zinc-800 p-1.5 rounded-lg text-white text-[10px] outline-none border border-zinc-700" placeholder="YouTube URL" />
                                                    <div className="flex gap-2">
                                                      <button onClick={() => setEditingCustomExIdx(null)} className="flex-1 bg-amber-500 text-black font-bold py-1.5 rounded-lg text-[9px] uppercase active:scale-95">✓ Listo</button>
                                                      <button onClick={() => { if (!window.confirm(`¿Eliminar "${ce.name}" de tu biblioteca?`)) return; deleteCustomExercise(ceIdx); setEditingCustomExIdx(null); }} className="bg-red-500/20 text-red-400 font-bold py-1.5 px-3 rounded-lg text-[9px] uppercase active:scale-95">🗑</button>
                                                    </div>
                                                  </div>
                                                ) : (
                                                  <div className="flex items-center gap-3 bg-zinc-900 p-3 rounded-xl border border-amber-500/20">
                                                    <img src={ce.img || FALLBACK_IMG} alt="" className="w-12 h-12 rounded-xl object-cover shrink-0" loading="lazy" onError={imgError} />
                                                    <button onClick={() => {
                                                      const exToAdd = { name: ce.name, s: ce.s || 3, r: ce.r || "12", tip: ce.tip || "", mus: ce.mus || "", yt: ce.yt || "", img: ce.img || "" };
                                                      addExerciseToDay(exToAdd);
                                                    }} className="flex-1 min-w-0 text-left">
                                                      <p className="text-sm font-bold text-white truncate">{ce.name}</p>
                                                      <p className="text-[9px] text-zinc-500">{ce.mus}{ce.tip ? ` · ${ce.tip}` : ''}</p>
                                                      <p className="text-[8px] text-zinc-600">{ce.s || 3}×{ce.r || '12'}</p>
                                                    </button>
                                                    <button onClick={() => setEditingCustomExIdx(ceIdx)} className="text-zinc-500 hover:text-amber-500 p-1 transition-colors"><Edit3 size={14}/></button>
                                                    <Plus size={18} className="text-amber-500 shrink-0"/>
                                                  </div>
                                                )}
                                              </div>
                                            ))}
                                          </div>
                                        )}
                                      </div>
                                    )}

                                    {/* Filtro por grupo muscular - visual con chips */}
                                    <div>
                                      <p className="text-[9px] text-zinc-500 font-bold uppercase mb-2">Ejercicios predefinidos:</p>
                                      <div className="flex flex-wrap gap-2">
                                        {GRUPOS_MUSCULARES.map(g => (
                                          <button key={g} onClick={() => { setSelectedMusculoGroup(g); setSelectedExerciseTemplate(""); }} className={`text-[9px] font-bold px-3 py-1.5 rounded-full transition-all active:scale-95 flex items-center gap-1 ${selectedMusculoGroup === g ? 'bg-amber-500 text-black shadow-lg shadow-amber-500/20' : 'bg-zinc-700 text-zinc-400 hover:bg-zinc-600'}`}><span>{GRUPO_EMOJI[g] || '•'}</span> {g}</button>
                                        ))}
                                      </div>
                                    </div>

                                    {/* Grid visual de ejercicios disponibles */}
                                    {selectedMusculoGroup && (
                                      <div className="space-y-3 max-h-80 overflow-y-auto">
                                        {[...EJERCICIOS_PREDEFINIDOS, ...ATHLOS_FORGE_EXERCISES, ...customExercises].filter(e => e.mus === selectedMusculoGroup).filter((e, i, arr) => arr.findIndex(x => x.name === e.name) === i).map(tmpl => {
                                          const isCustom = customExercises.some(c => c.name === tmpl.name);
                                          const resolvedImg = customExerciseImages[tmpl.name] || tmpl.img;
                                          return (
                                          <button key={tmpl.name} onClick={() => {
                                            const tip = tmpl.coaching || tmpl.tip || "";
                                            const exToAdd = { name: tmpl.name, s: tmpl.s || 3, r: tmpl.r || "12", tip: tip, mus: tmpl.mus, yt: tmpl.yt, img: resolvedImg };
                                            addExerciseToDay(exToAdd);
                                          }} className="w-full flex items-center gap-3 bg-zinc-900 p-3 rounded-xl border border-zinc-700 hover:border-amber-500/50 active:scale-[0.98] transition-all text-left">
                                            <img src={resolvedImg || FALLBACK_IMG} alt="" className="w-14 h-14 rounded-xl object-cover shrink-0" loading="lazy" onError={imgError} />
                                            <div className="flex-1 min-w-0">
                                              <p className="text-sm font-bold text-white truncate">{isCustom && <span className="text-amber-500 text-[8px] mr-1">📚</span>}{tmpl.name}</p>
                                              <p className="text-[9px] text-zinc-500">{tmpl.coaching || tmpl.tip || tmpl.mus}</p>
                                            </div>
                                            <Plus size={18} className="text-amber-500 shrink-0"/>
                                          </button>
                                        );})}
                                      </div>
                                    )}

                                    {/* Ejercicio personalizado */}
                                    <div className="border-t border-zinc-700 pt-4 space-y-3">
                                      <p className="text-[9px] text-zinc-500 font-bold uppercase">✏️ Crear ejercicio nuevo:</p>
                                      
                                      {/* Hero image area */}
                                      <button onClick={() => { setNewExImageMode(true); setImageManagerTarget({ dayId: null, exName: newEx.name || 'Nuevo ejercicio' }); setImageManagerOpen(true); }} className="w-full relative rounded-2xl overflow-hidden active:scale-[0.98] transition-all group">
                                        {newEx.img ? (
                                          <div className="relative">
                                            <img src={newEx.img} alt="" className="w-full h-32 object-cover" />
                                            <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
                                            <div className="absolute bottom-2 right-2 bg-black/60 backdrop-blur-sm px-2.5 py-1 rounded-lg flex items-center gap-1.5">
                                              <Camera size={12} className="text-amber-500"/>
                                              <span className="text-[9px] text-white font-bold">Cambiar</span>
                                            </div>
                                          </div>
                                        ) : (
                                          <div className="w-full h-28 border-2 border-dashed border-zinc-700 group-hover:border-amber-500/50 rounded-2xl flex flex-col items-center justify-center gap-2 bg-zinc-900/50 transition-colors">
                                            <div className="w-10 h-10 rounded-full bg-zinc-800 flex items-center justify-center">
                                              <Camera size={18} className="text-amber-500"/>
                                            </div>
                                            <span className="text-[10px] text-zinc-500 font-medium">Toca para añadir imagen</span>
                                          </div>
                                        )}
                                      </button>

                                      <input type="text" placeholder="Nombre del ejercicio..." maxLength="50" className="w-full bg-zinc-900 p-3 rounded-xl text-white text-sm outline-none border border-zinc-700 focus:border-amber-500" value={newEx.name} onChange={e => setNewEx({...newEx, name: e.target.value})} />
                                      
                                      {/* Muscle group visual chips */}
                                      <div>
                                        <label className="text-[7px] text-zinc-600 uppercase font-bold block mb-1.5 ml-1">Grupo muscular</label>
                                        {addingNewMusGroup ? (
                                          <div className="flex gap-2 items-center">
                                            <input type="text" placeholder="Nombre del nuevo grupo..." value={newEx.mus} onChange={e => setNewEx({...newEx, mus: e.target.value})} maxLength="30" className="flex-1 bg-zinc-900 p-2.5 rounded-xl text-white text-xs outline-none border border-amber-500 text-center" autoFocus />
                                            <button onClick={() => setAddingNewMusGroup(false)} className="bg-amber-500 text-black font-bold text-[10px] px-3 py-2.5 rounded-xl active:scale-95">✓</button>
                                            <button onClick={() => { setNewEx({...newEx, mus: ''}); setAddingNewMusGroup(false); }} className="text-zinc-500 text-[10px] font-bold px-2 py-2.5">✕</button>
                                          </div>
                                        ) : (
                                          <div className="flex flex-wrap gap-1.5">
                                            {GRUPOS_MUSCULARES.map(g => (
                                              <button key={g} onClick={() => setNewEx({...newEx, mus: g})} className={`text-[9px] font-bold px-2.5 py-1.5 rounded-full transition-all active:scale-95 flex items-center gap-1 ${newEx.mus === g ? 'bg-amber-500 text-black shadow-lg shadow-amber-500/20' : 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700'}`}>
                                                <span>{GRUPO_EMOJI[g] || '•'}</span> {g}
                                              </button>
                                            ))}
                                            <button onClick={() => { setNewEx({...newEx, mus: ''}); setAddingNewMusGroup(true); }} className="text-[9px] font-bold px-2.5 py-1.5 rounded-full bg-zinc-800 text-zinc-500 hover:bg-zinc-700 active:scale-95 border border-dashed border-zinc-600">+ Nuevo</button>
                                          </div>
                                        )}
                                      </div>

                                      <div className="grid grid-cols-2 gap-2">
                                        <div>
                                          <label className="text-[7px] text-zinc-600 uppercase font-bold block mb-0.5 ml-1">Series</label>
                                          <input type="number" placeholder="3" value={newEx.s} onChange={e => setNewEx({...newEx, s: parseInt(e.target.value) || 3})} className="w-full bg-zinc-900 p-2.5 rounded-xl text-white text-xs outline-none border border-zinc-700 text-center" />
                                        </div>
                                        <div>
                                          <label className="text-[7px] text-zinc-600 uppercase font-bold block mb-0.5 ml-1">Reps</label>
                                          <input type="text" placeholder="12" value={newEx.r} onChange={e => setNewEx({...newEx, r: e.target.value})} className="w-full bg-zinc-900 p-2.5 rounded-xl text-white text-xs outline-none border border-zinc-700 text-center" />
                                        </div>
                                      </div>
                                      <input type="text" placeholder="💡 Tip / Consejo (ej: RIR 1, no bloquear codos...)" value={newEx.tip} onChange={e => setNewEx({...newEx, tip: e.target.value})} maxLength="200" className="w-full bg-zinc-900 p-2.5 rounded-xl text-white text-xs outline-none border border-zinc-700" />
                                      <input type="url" placeholder="🎬 YouTube URL (opcional)" value={newEx.yt} onChange={e => setNewEx({...newEx, yt: e.target.value})} className="w-full bg-zinc-900 p-2.5 rounded-xl text-white text-xs outline-none border border-zinc-700" />
                                      
                                      {/* Live preview card */}
                                      {newEx.name?.trim() && (
                                        <div className="bg-zinc-900/80 rounded-2xl border border-amber-500/20 overflow-hidden">
                                          <div className="px-3 py-1.5 bg-amber-500/10 border-b border-amber-500/10">
                                            <p className="text-[8px] text-amber-500 font-bold uppercase">Vista previa</p>
                                          </div>
                                          <div className="flex items-center gap-3 p-3">
                                            <img src={newEx.img || FALLBACK_IMG} alt="" className="w-14 h-14 rounded-xl object-cover shrink-0 border border-zinc-700" onError={imgError} />
                                            <div className="flex-1 min-w-0">
                                              <p className="text-sm font-bold text-white truncate">{newEx.name}</p>
                                              <div className="flex items-center gap-2 mt-0.5">
                                                {newEx.mus && <span className="text-[9px] bg-amber-500/20 text-amber-400 px-1.5 py-0.5 rounded-md font-medium">{GRUPO_EMOJI[newEx.mus] || '•'} {newEx.mus}</span>}
                                                <span className="text-[9px] text-zinc-500 font-medium">{newEx.s}×{newEx.r}</span>
                                              </div>
                                              {newEx.tip && <p className="text-[8px] text-zinc-500 mt-0.5 truncate">💡 {newEx.tip}</p>}
                                            </div>
                                          </div>
                                        </div>
                                      )}

                                      <div className="flex gap-2">
                                        <button onClick={() => { if (addExerciseToDay(newEx)) setNewEx({ name: "", s: 3, r: "12", tip: "", mus: "", yt: "", img: "" }); }} className="flex-1 bg-amber-500 text-black font-black py-3 rounded-xl text-[10px] uppercase active:scale-95 flex items-center justify-center gap-1"><Plus size={14}/> Añadir</button>
                                        <button onClick={() => { if (addExerciseToDay(newEx, true)) setNewEx({ name: "", s: 3, r: "12", tip: "", mus: "", yt: "", img: "" }); }} className="bg-purple-500 text-white font-black py-3 px-4 rounded-xl text-[10px] uppercase active:scale-95 flex items-center gap-1" title="Añadir y guardar en tu biblioteca">📚 Guardar</button>
                                      </div>
                                      <p className="text-[8px] text-zinc-600 text-center">📚 = Añadir al día + guardar en tu biblioteca para reusar</p>
                                    </div>
                                  </div>
                                )}
                                </div>
                              </>
                            );
                          })()}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {!isAdminMode && (
              <section className="mt-6 space-y-3" aria-labelledby="consistency-title">
                <WeeklyProgress
                  currentSessions={weeklySummary.daysThisWeek}
                  targetSessions={weeklyWorkoutGoal}
                  onTargetChange={goal => updateUserInCloud(currentClientId, user => ({ ...user, weeklyWorkoutGoal: goal }))}
                  disabled={isFirebaseAdmin}
                  palette={palette}
                />
                {streakCount > 0 && <p className="px-2 text-[8px] font-bold opacity-40">Racha actual: {streakCount} {streakCount === 1 ? 'día' : 'días'} · las pausas también forman parte del progreso.</p>}
                <WorkoutAchievements completedDays={trainingDateKeys.size} palette={palette} />

                <div className="overflow-hidden rounded-2xl border border-zinc-800/80 bg-zinc-900/80 backdrop-blur-md" style={palette ? { backgroundColor: `${palette.card}ee`, borderColor: `${palette.accent}25`, color: palette.text } : undefined}>
                  <div className="space-y-5 p-4">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="text-[10px] font-black uppercase tracking-wider text-amber-400">Calendario de actividad</h3>
                        <p className="mt-0.5 text-[9px] capitalize opacity-50">{calendarMonth.toLocaleDateString('es-ES', { month: 'long', year: 'numeric' })}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setIsCalendarExpanded(expanded => !expanded)}
                        aria-expanded={isCalendarExpanded}
                        aria-controls="client-activity-calendar"
                        className="flex shrink-0 items-center gap-1.5 rounded-lg border border-amber-500/20 bg-amber-500/10 px-3 py-2 text-[9px] font-bold text-amber-300 transition-colors hover:bg-amber-500/15"
                      >
                        {isCalendarExpanded ? 'Minimizar' : 'Mostrar'}
                        {isCalendarExpanded ? <ChevronUp size={14}/> : <ChevronDown size={14}/>}
                      </button>
                    </div>
                    <motion.div
                      id="client-activity-calendar"
                      initial={false}
                      animate={{ height: isCalendarExpanded ? 'auto' : 0, opacity: isCalendarExpanded ? 1 : 0 }}
                      transition={{ duration: prefersReducedMotion ? 0 : 0.24, ease: 'easeInOut' }}
                      aria-hidden={!isCalendarExpanded}
                      className="overflow-hidden"
                    >
                    <div className="space-y-3">
                    <div>
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <button onClick={() => setCalendarMonth(month => new Date(month.getFullYear(), month.getMonth() - 1, 1))} aria-label="Mes anterior" className="rounded-lg p-2 opacity-60 transition-opacity hover:opacity-100"><ChevronLeft size={16}/></button>
                      <h4 className="text-xs font-black capitalize">{calendarMonth.toLocaleDateString('es-ES', { month: 'long', year: 'numeric' })}</h4>
                      <button onClick={() => setCalendarMonth(month => new Date(month.getFullYear(), month.getMonth() + 1, 1))} aria-label="Mes siguiente" disabled={calendarMonth.getFullYear() === new Date().getFullYear() && calendarMonth.getMonth() >= new Date().getMonth()} className="rounded-lg p-2 opacity-60 transition-opacity hover:opacity-100 disabled:opacity-20"><ChevronRight size={16}/></button>
                    </div>
                    <div className="grid grid-cols-7 gap-1.5 text-center">
                      {['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((weekday, index) => <span key={`${weekday}-${index}`} className="pb-1 text-[8px] font-black opacity-35">{weekday}</span>)}
                      {calendarCells.map((day, index) => {
                        if (!day) return <span key={`blank-${index}`} aria-hidden="true" className="aspect-square"/>;
                        const dateKey = `${calendarMonth.getFullYear()}-${String(calendarMonth.getMonth() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                        const trained = trainingDateKeys.has(dateKey);
                        const today = dateKey === toLocalDateKey(new Date());
                        return <span key={dateKey} title={trained ? 'Entrenamiento registrado' : undefined} aria-label={`${day} ${calendarMonth.toLocaleDateString('es-ES', { month: 'long' })}${trained ? ', entrenamiento registrado' : ''}`} className={`flex aspect-square items-center justify-center rounded-full text-[9px] font-bold ${trained ? 'text-black' : 'opacity-55'} ${today ? 'ring-1 ring-amber-400 ring-offset-1 ring-offset-zinc-900' : ''}`} style={trained ? { backgroundColor: palette?.accent || '#f59e0b' } : undefined}>{day}</span>;
                      })}
                    </div>
                    <p className="mt-2 text-center text-[8px] opacity-40">Los días marcados tienen entrenamientos registrados.</p>
                  </div>
                  </div>
                    </motion.div>

                    {(weeklySummary.totalSets > 0 || weeklySummary.totalVolume > 0) && (
                    <div className="grid grid-cols-2 gap-3 border-t border-zinc-700/70 pt-4 text-center">
                      <div><p className="text-lg font-black">{weeklySummary.totalSets}</p><p className="text-[8px] font-bold uppercase opacity-40">Series esta semana</p></div>
                      <div><p className="text-lg font-black">{weeklySummary.totalVolume > 1000 ? `${(weeklySummary.totalVolume / 1000).toFixed(1)}k` : weeklySummary.totalVolume}</p><p className="text-[8px] font-bold uppercase opacity-40">Kg registrados</p></div>
                    </div>
                    )}
                  </div>
                </div>
              </section>
            )}

            <div className="mt-6 flex items-center justify-between gap-3">
              <h2 className="text-sm font-black uppercase tracking-wider text-amber-400">Entrenamientos</h2>
              {!isAdminMode && (
                <div role="group" aria-label="Forma de ver los entrenamientos" className="flex items-center rounded-xl border border-zinc-800 bg-zinc-900/80 p-1">
                  <button
                    type="button"
                    onClick={() => setWorkoutView('list')}
                    aria-label="Ver entrenamientos en lista"
                    aria-pressed={workoutView === 'list'}
                    className={`flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-[9px] font-bold transition-colors ${workoutView === 'list' ? 'bg-amber-500/15 text-amber-300' : 'text-zinc-400 hover:text-white'}`}
                  >
                    <List size={14}/> Lista
                  </button>
                  <button
                    type="button"
                    onClick={() => setWorkoutView('grid')}
                    aria-label="Ver entrenamientos en mosaico"
                    aria-pressed={workoutView === 'grid'}
                    className={`flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-[9px] font-bold transition-colors ${workoutView === 'grid' ? 'bg-amber-500/15 text-amber-300' : 'text-zinc-400 hover:text-white'}`}
                  >
                    <LayoutGrid size={14}/> Mosaico
                  </button>
                </div>
              )}
            </div>

            <div className={`mt-3 grid ${!isAdminMode && workoutView === 'grid' ? 'grid-cols-2 gap-3' : 'grid-cols-1 gap-4'}`}>
              {validDays.length === 0 && !isAdminMode ? (
                <div className="text-center py-10 opacity-40 font-bold text-sm italic">Rutina en construcción...</div>
              ) : null}
              {validDays.map((day, index) => {
                const DayIcon = getDayIcon(day.icon);
                const isAdminEditing = isAdminMode && isEditingClientRoutine;
                const isDragging = draggedDayId === day.id;
                const isDragOver = dragOverDayId === day.id && draggedDayId !== day.id;
                const completedToday = !isAdminMode && isDayCompletedToday(day, workoutLogs);
                const isGridView = !isAdminMode && workoutView === 'grid';
                return (
                <motion.button key={day.id} data-day-id={day.id}
                  initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: prefersReducedMotion ? 0 : 0.28, delay: prefersReducedMotion ? 0 : Math.min(index, 4) * 0.045, ease: 'easeOut' }}
                  whileTap={!prefersReducedMotion && !isAdminEditing ? { scale: 0.985 } : undefined}
                  onClick={() => {
                    if (touchDragState) return;
                    if (isAdminEditing) {
                      setEditingDayId(day.id);
                      if (clientDetailOnly) {
                        setAdminClientEditorView('routine');
                        setAdminClientDashboardView('editor');
                      }
                      return;
                    }
                    navigateTo("day", day);
                  }}
                  draggable={isAdminEditing}
                  onDragStart={isAdminEditing ? (e) => { setDraggedDayId(day.id); e.dataTransfer.effectAllowed = 'move'; } : undefined}
                  onDragOver={isAdminEditing ? (e) => { e.preventDefault(); setDragOverDayId(day.id); } : undefined}
                  onDragEnd={isAdminEditing ? () => { if (draggedDayId && dragOverDayId && draggedDayId !== dragOverDayId) reorderDays(draggedDayId, dragOverDayId); setDraggedDayId(null); setDragOverDayId(null); } : undefined}
                  onTouchStart={isAdminEditing ? (e) => handleDayTouchStart(e, day.id) : undefined}
                  onTouchMove={isAdminEditing ? handleDayTouchMove : undefined}
                  onTouchEnd={isAdminEditing ? handleDayTouchEnd : undefined}
                  onTouchCancel={isAdminEditing ? () => { clearTimeout(touchTimerRef.current); setTouchDragState(null); setDraggedDayId(null); setDragOverDayId(null); } : undefined}
                  className={`flex ${isGridView ? 'min-h-[10rem] flex-col items-stretch justify-between gap-3 rounded-2xl p-4' : 'items-center justify-between rounded-[2rem] p-6'} border shadow-sm text-left transition-all ${isDragging ? 'opacity-40 scale-95' : ''} ${isDragOver ? 'ring-2 ring-amber-500 ring-offset-2 ring-offset-zinc-900' : ''} ${completedToday ? 'ring-2 ring-emerald-500/40' : ''}`}
                  style={palette ? { backgroundColor: palette.card, borderColor: completedToday ? '#10b98140' : isDragOver ? '#f59e0b' : `${palette.accent}20`, color: palette.text } : isAdminMode ? { backgroundColor: '#18181b', borderColor: isDragOver ? '#f59e0b' : '#27272a', color: 'white' } : {}}>
                  <div className={`flex min-w-0 ${isGridView ? 'w-full items-start gap-2' : 'items-center gap-4'}`}>
                    {isAdminEditing && <div className="text-zinc-600 touch-none"><GripVertical size={18}/></div>}
                    <div className={`relative shrink-0 ${isGridView ? 'rounded-2xl p-3' : 'rounded-3xl p-4'}`} style={palette ? { backgroundColor: completedToday ? '#10b98120' : `${palette.accent}15`, color: completedToday ? '#10b981' : palette.accent } : isAdminMode ? { backgroundColor: '#27272a', color: '#f59e0b' } : { backgroundColor: completedToday ? '#dcfce7' : '#f9fafb', color: completedToday ? '#16a34a' : '#6b7280' }}>
                      <DayIcon size={isGridView ? 20 : 28}/>
                      {completedToday && (
                        <div className="absolute -top-1 -right-1 w-5 h-5 bg-emerald-500 rounded-full flex items-center justify-center shadow-lg shadow-emerald-500/30">
                          <CheckCircle2 size={12} className="text-white"/>
                        </div>
                      )}
                    </div><div className="min-w-0 flex-1"><p className={`${isGridView ? 'text-[8px]' : 'text-[9px]'} font-black uppercase tracking-widest ${isGridView ? 'line-clamp-2' : ''}`} style={palette ? { color: `${palette.text}70` } : {}}>{String(day.focus || "")}</p><h3 className={`${isGridView ? 'text-sm leading-snug' : 'text-lg'} font-black tracking-tight ${isGridView ? 'line-clamp-3 break-words' : ''}`}>{String(day.title || "")}</h3>{completedToday && <p className="mt-0.5 text-[8px] font-bold text-emerald-500">✓ Hecho hoy</p>}{isAdminEditing && <p className="mt-0.5 flex items-center gap-1 text-[8px] font-bold text-cyan-500/70"><Database size={8}/> Guardado en servidor</p>}</div></div>
                  <ChevronRight className={isGridView ? 'self-end' : ''} size={isGridView ? 18 : 24} style={palette ? { color: `${palette.accent}60` } : {}}/>
                </motion.button>
              );})}
            </div>

            {/* Client Settings Modal is rendered at the bottom with other modals */}

            {/* NEW: Admin Motivational Phrase Button */}
            {isAdminMode && (
              <button onClick={() => setShowMotivationalModal(true)} className="w-full flex items-center justify-between p-4 rounded-2xl border border-zinc-700 bg-zinc-800/50 hover:bg-zinc-800 transition-all active:scale-[0.98]">
                <div className="flex items-center gap-3">
                  <span className="text-xl">📝</span>
                  <div className="text-left">
                    <p className="text-[10px] font-black uppercase text-amber-500">Frase Motivadora</p>
                    <p className="text-xs text-zinc-400 italic truncate max-w-[220px]">"{dailyMotivationalPhrase}"</p>
                  </div>
                </div>
                <ChevronRight size={18} className="text-zinc-600"/>
              </button>
            )}

            <div className="p-6 rounded-[2rem] border shadow-sm" style={palette ? { backgroundColor: `${palette.accent}10`, borderColor: `${palette.accent}25`, color: palette.text } : isAdminMode ? { backgroundColor: '#18181b', borderColor: '#27272a', color: 'white' } : {}}>
               <h3 className="text-[10px] font-black uppercase mb-2 flex items-center gap-2" style={palette ? { color: palette.accent } : { color: '#d97706' }}><LayoutDashboard size={14}/> Mensaje Coach</h3>
               <p className="text-sm italic font-medium leading-relaxed">"{String(client.advice || "")}"</p>
            </div>
          </div>
        )}

        {/* --- DÍA --- */}
        {activeTab === "day" && selectedDay && (
          <div className="space-y-8 animate-in slide-in-from-right-4 duration-500 relative pb-24 mt-4">
            {timerDuration && <GlobalRestTimer key={timerKey} initialSeconds={timerDuration} onCancel={() => setTimerDuration(null)} />}
            {sessionStart && (
               <div className="fixed top-0 left-0 w-full bg-zinc-900 text-white p-3 z-[70] flex justify-between items-center shadow-lg">
                  <div className="flex items-center gap-2 font-black text-sm tracking-widest text-green-400"><PlayCircle size={16} className="animate-pulse" /> {String(Math.floor(sessionElapsed/60))}:{(sessionElapsed%60).toString().padStart(2,'0')}</div>
                  <button onClick={() => { if (sessionElapsed > 60 && !window.confirm('¿Finalizar sesión?')) return; finishSession(); }} className="flex items-center gap-1 text-xs font-bold text-red-400 bg-white/10 px-3 py-1.5 rounded-full">FINALIZAR</button>
               </div>
            )}
            <div className="flex justify-between items-center mt-12">
               <button onClick={() => navigateTo("home")} className="text-zinc-400 font-bold text-sm uppercase flex items-center gap-2"><ArrowLeft size={16}/> Volver</button>
               {!sessionStart && <button onClick={() => { setSessionStart(Date.now()); setSessionElapsed(0); }} className="bg-amber-500 text-black text-[10px] font-black px-6 py-2 rounded-full uppercase shadow-lg">INICIAR CRONO</button>}
            </div>
            <h2 className="text-3xl font-black" style={palette ? { color: palette.text } : isAdminMode ? { color: 'white' } : { color: '#111827' }}>{String(selectedDay.title || "")}</h2>
            {selectedDay.warmupType && warmupData[selectedDay.warmupType] && (
              <div className="bg-zinc-900 text-white p-6 rounded-[2.5rem] shadow-xl border border-zinc-800">
                <h3 className="font-black text-xs uppercase tracking-widest flex items-center gap-2 mb-4"><Flame className="text-amber-500"/> {String(warmupData[selectedDay.warmupType].title || "Calentamiento")}</h3>
                <div className="space-y-3">
                   {(Array.isArray(warmupData[selectedDay.warmupType].steps) ? warmupData[selectedDay.warmupType].steps : []).map((s,i) => <div key={i} className="flex gap-3 text-[10px]"><div className="w-1 h-1 bg-amber-500 rounded-full mt-1.5 shrink-0" /><p><strong>{String(s.name || "")}:</strong> {String(s.detail || "")}</p></div>)}
                </div>
              </div>
            )}
            {/* Quick exercise search */}
            {(() => { const liveDay = validDays.find(d => d.id === selectedDay.id) || selectedDay; const allExercises = Array.isArray(liveDay.exercises) ? liveDay.exercises : []; return allExercises.length > 3 ? (
              <div className="relative">
                <Search size={16} className={`absolute left-4 top-1/2 -translate-y-1/2 ${palette ? '' : isAdminMode ? 'text-zinc-500' : 'text-gray-400'}`} style={palette ? { color: `${palette.text}50` } : {}}/>
                <input type="text" placeholder="Buscar ejercicio..." value={daySearchQuery} onChange={e => setDaySearchQuery(e.target.value)} className="w-full pl-11 pr-4 py-3 rounded-2xl border text-sm font-medium outline-none" style={palette ? { backgroundColor: palette.card, borderColor: `${palette.accent}20`, color: palette.text } : isAdminMode ? { backgroundColor: '#18181b', borderColor: '#27272a', color: 'white' } : { backgroundColor: '#f9fafb', borderColor: '#f3f4f6', color: '#111827' }} />
              </div>
            ) : null; })()}
            {!isAdminMode && (
              <div className="flex items-center justify-between gap-3">
                <p className="text-[10px] font-black uppercase tracking-wider text-amber-400">Ejercicios</p>
                <div role="group" aria-label="Forma de ver los ejercicios" className="flex items-center rounded-xl border border-zinc-800 bg-zinc-900/80 p-1">
                  <button
                    type="button"
                    onClick={() => { setDayExerciseView('list'); setSelectedDayExerciseIndex(null); }}
                    aria-label="Ver ejercicios en lista"
                    aria-pressed={dayExerciseView === 'list'}
                    className={`flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-[9px] font-bold transition-colors ${dayExerciseView === 'list' ? 'bg-amber-500/15 text-amber-300' : 'text-zinc-400 hover:text-white'}`}
                  >
                    <List size={14}/> Lista
                  </button>
                  <button
                    type="button"
                    onClick={() => { setDayExerciseView('grid'); setSelectedDayExerciseIndex(null); }}
                    aria-label="Ver ejercicios en mosaico"
                    aria-pressed={dayExerciseView === 'grid'}
                    className={`flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-[9px] font-bold transition-colors ${dayExerciseView === 'grid' ? 'bg-amber-500/15 text-amber-300' : 'text-zinc-400 hover:text-white'}`}
                  >
                    <LayoutGrid size={14}/> Mosaico
                  </button>
                </div>
              </div>
            )}
            <div className="space-y-4">
              {(() => { const liveDay = validDays.find(d => d.id === selectedDay.id) || selectedDay; const allExercises = Array.isArray(liveDay.exercises) ? liveDay.exercises : []; const filtered = daySearchQuery.trim() ? allExercises.filter(ex => (ex.name || '').toLowerCase().includes(daySearchQuery.toLowerCase()) || (ex.mus || '').toLowerCase().includes(daySearchQuery.toLowerCase())) : allExercises;
              if (!isAdminMode && dayExerciseView === 'grid') {
                if (selectedDayExerciseIndex !== null) {
                  const exercise = allExercises[selectedDayExerciseIndex];
                  if (exercise) {
                    return (
                      <div className="space-y-3">
                        <button
                          type="button"
                          onClick={() => setSelectedDayExerciseIndex(null)}
                          className="flex items-center gap-2 rounded-xl border border-amber-500/20 bg-amber-500/10 px-3 py-2 text-[10px] font-bold text-amber-300 transition-colors hover:bg-amber-500/15"
                        >
                          <ArrowLeft size={14}/> Volver al mosaico
                        </button>
                        <ExerciseCard
                          key={`${liveDay.id}-${selectedDayExerciseIndex}`}
                          ex={exercise}
                          customExerciseImages={customExerciseImages}
                          workoutLogs={workoutLogs}
                          isAdmin={isAdminMode}
                          onAddLog={addLogRecord}
                          onUpdateLog={updateLogRecord}
                          onDeleteLog={deleteLogRecord}
                          onStartTimer={startTimerHook}
                          accentColor={client.color}
                          onUpdateImage={updateImageHook}
                          onOpenImageManager={openImageManagerCb}
                          dayId={liveDay.id}
                          dayTitle={liveDay.title}
                          onAddExerciseNote={addExerciseNote}
                          exerciseNotes={client.exerciseNotes?.[exercise.name] || []}
                          exerciseFeedback={client.exerciseFeedback || []}
                          onAddExerciseFeedback={addExerciseFeedback}
                          canSubmitFeedback={!isFirebaseAdmin}
                          palette={palette}
                        />
                      </div>
                    );
                  }
                }

                return (
                  <div className="grid grid-cols-2 gap-3">
                    {filtered.map(exercise => {
                      const originalIndex = allExercises.indexOf(exercise);
                      const exerciseLogs = Array.isArray(workoutLogs[exercise.name]) ? workoutLogs[exercise.name] : [];
                      return (
                        <button
                          key={`${liveDay.id}-tile-${originalIndex}`}
                          type="button"
                          onClick={() => setSelectedDayExerciseIndex(originalIndex)}
                          className="group min-w-0 overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/80 text-left shadow-sm transition-all hover:border-amber-500/40 active:scale-[0.98]"
                          style={palette ? { backgroundColor: palette.card, borderColor: `${palette.accent}25`, color: palette.text } : undefined}
                        >
                          <div className="relative aspect-[4/3] overflow-hidden bg-zinc-800">
                            <img
                              src={customExerciseImages[exercise.name] || exercise.img || FALLBACK_IMG}
                              alt=""
                              loading="lazy"
                              decoding="async"
                              onError={imgError}
                              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                            />
                            <span className="absolute left-2 top-2 max-w-[calc(100%-1rem)] truncate rounded-md bg-black/70 px-2 py-1 text-[8px] font-black uppercase text-amber-300 backdrop-blur-sm">
                              {String(exercise.mus || 'Ejercicio')}
                            </span>
                            {exerciseLogs[0]?.weight && (
                              <span className="absolute bottom-2 right-2 rounded-md bg-black/70 px-2 py-1 text-[9px] font-bold text-white backdrop-blur-sm">
                                {exerciseLogs[0].weight} kg
                              </span>
                            )}
                          </div>
                          <div className="p-3">
                            <h3 className="line-clamp-2 min-h-9 break-words text-xs font-black leading-snug">{String(exercise.name || 'Ejercicio')}</h3>
                            <p className="mt-1 text-[9px] font-bold text-zinc-400">{String(exercise.s || '—')} series · {String(exercise.r || '—')} reps</p>
                            <p className="mt-2 text-[8px] font-bold uppercase tracking-wide text-amber-400">Toca para registrar</p>
                          </div>
                        </button>
                      );
                    })}
                    {filtered.length === 0 && <p className="col-span-2 py-8 text-center text-xs text-zinc-500">No hay ejercicios que coincidan.</p>}
                  </div>
                );
              }
              const items = [];
              let i = 0;
              while (i < filtered.length) {
                const ex = filtered[i];
                const originalIdx = allExercises.indexOf(ex);
                if ((ex.superset === true || ex.superset === 'true') && i < filtered.length - 1) {
                  const nextEx = filtered[i + 1];
                  const nextOriginalIdx = allExercises.indexOf(nextEx);
                  items.push(
                    <div key={`ss-${liveDay.id}-${originalIdx}`} className="rounded-[2rem] border-2 border-purple-500/50 bg-purple-500/10 p-3 space-y-3 shadow-lg shadow-purple-950/20">
                      <div className="flex flex-col items-center gap-1 py-2">
                        <span className="rounded-full border border-purple-400/30 bg-purple-500/20 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-purple-200 flex items-center gap-1.5"><Zap size={12}/> Superserie · 2 ejercicios</span>
                        <span className="text-[9px] font-semibold text-purple-300/80">Hazlos seguidos, sin descanso entre ellos</span>
                      </div>
                      <div className="flex items-center justify-center gap-2">
                        <div className="h-px flex-1 bg-purple-500/20" />
                        <span className="text-[9px] font-black uppercase tracking-widest text-purple-300">Bloque unido</span>
                        <div className="h-px flex-1 bg-purple-500/20" />
                      </div>
                      <div className="overflow-hidden rounded-[2rem] border border-purple-500/20 bg-zinc-900">
                        <div className="bg-purple-500/10 px-4 py-2 text-[9px] font-black uppercase tracking-wider text-purple-200">Ejercicio 1 de la superserie</div>
                      <ExerciseCard key={`${liveDay.id}-${originalIdx}`} ex={ex} customExerciseImages={customExerciseImages} workoutLogs={workoutLogs} isAdmin={isAdminMode} onAddLog={addLogRecord} onUpdateLog={updateLogRecord} onDeleteLog={deleteLogRecord} onStartTimer={startTimerHook} accentColor={client.color} onUpdateImage={updateImageHook} onOpenImageManager={openImageManagerCb} dayId={liveDay.id} dayTitle={liveDay.title} onAddExerciseNote={addExerciseNote} exerciseNotes={client.exerciseNotes?.[ex.name] || []} exerciseFeedback={client.exerciseFeedback || []} onAddExerciseFeedback={addExerciseFeedback} canSubmitFeedback={!isFirebaseAdmin} palette={palette} />
                      </div>
                      <div className="flex items-center justify-center"><div className="w-8 h-8 rounded-full bg-purple-500/20 flex items-center justify-center"><Zap size={14} className="text-purple-300"/></div></div>
                      <div className="overflow-hidden rounded-[2rem] border border-purple-500/20 bg-zinc-900">
                        <div className="bg-purple-500/10 px-4 py-2 text-[9px] font-black uppercase tracking-wider text-purple-200">Ejercicio 2 de la superserie</div>
                      <ExerciseCard key={`${liveDay.id}-${nextOriginalIdx}`} ex={nextEx} customExerciseImages={customExerciseImages} workoutLogs={workoutLogs} isAdmin={isAdminMode} onAddLog={addLogRecord} onUpdateLog={updateLogRecord} onDeleteLog={deleteLogRecord} onStartTimer={startTimerHook} accentColor={client.color} onUpdateImage={updateImageHook} onOpenImageManager={openImageManagerCb} dayId={liveDay.id} dayTitle={liveDay.title} onAddExerciseNote={addExerciseNote} exerciseNotes={client.exerciseNotes?.[nextEx.name] || []} exerciseFeedback={client.exerciseFeedback || []} onAddExerciseFeedback={addExerciseFeedback} canSubmitFeedback={!isFirebaseAdmin} palette={palette} />
                      </div>
                    </div>
                  );
                  i += 2;
                } else {
                  items.push(
                    <ExerciseCard key={`${liveDay.id}-${originalIdx}`} ex={ex} customExerciseImages={customExerciseImages} workoutLogs={workoutLogs} isAdmin={isAdminMode} onAddLog={addLogRecord} onUpdateLog={updateLogRecord} onDeleteLog={deleteLogRecord} onStartTimer={startTimerHook} accentColor={client.color} onUpdateImage={updateImageHook} onOpenImageManager={openImageManagerCb} dayId={liveDay.id} dayTitle={liveDay.title} onAddExerciseNote={addExerciseNote} exerciseNotes={client.exerciseNotes?.[ex.name] || []} exerciseFeedback={client.exerciseFeedback || []} onAddExerciseFeedback={addExerciseFeedback} canSubmitFeedback={!isFirebaseAdmin} palette={palette} />
                  );
                  i += 1;
                }
              }
              return items; })()}
            </div>
          </div>
        )}

        {/* --- STATS --- */}
        {activeTab === "stats" && (
          <div className="space-y-8 animate-in fade-in duration-500 mt-4">
            <h2 className="text-2xl font-black">Evolución</h2>
            <div className="flex gap-2 p-1 rounded-xl" style={palette ? { backgroundColor: palette.card, border: `1px solid ${palette.accent}20` } : isAdminMode ? { backgroundColor: '#18181b', border: '1px solid #27272a' } : { backgroundColor: '#f3f4f6' }}>
               <button onClick={() => setChartMode('weight')} className={`flex-1 py-2 text-[10px] font-bold rounded-lg`} style={chartMode==='weight' ? { backgroundColor: palette?.accent || (isAdminMode ? '#f59e0b' : '#ffffff'), color: palette ? palette.dark : (isAdminMode ? 'black' : '#18181b'), boxShadow: '0 1px 3px rgba(0,0,0,0.2)' } : { color: `${palette?.text || '#71717a'}80` }}>PESO MÁX</button>
               <button onClick={() => setChartMode('volume')} className={`flex-1 py-2 text-[10px] font-bold rounded-lg`} style={chartMode==='volume' ? { backgroundColor: palette?.accent || (isAdminMode ? '#f59e0b' : '#ffffff'), color: palette ? palette.dark : (isAdminMode ? 'black' : '#18181b'), boxShadow: '0 1px 3px rgba(0,0,0,0.2)' } : { color: `${palette?.text || '#71717a'}80` }}>VOLUMEN</button>
            </div>
            {Object.keys(workoutLogs).length === 0 && <div className="text-center py-20 opacity-30 italic">No hay datos registrados aún.</div>}
            {validDays.map(d => (Array.isArray(d.exercises) ? d.exercises : []).map((ex,i) => {
               const logsRaw = workoutLogs[ex.name];
               const l = Array.isArray(logsRaw) ? logsRaw : []; 
               if(l.length < 1) return null;
               const weightProgress = getLatestWeightProgress(l);
               const displayVal = chartMode === 'volume' ? (parseFloat(l[0]?.weight) || 0) * (parseInt(l[0]?.reps) || 10) * (parseInt(ex.s) || 3) : Math.max(...l.map(x=>parseFloat(x.weight) || 0));
               return (
                 <div key={`${d.id}-${i}`} className={`${isAdminMode ? "bg-zinc-900 border-zinc-800 text-white" : "bg-white border-gray-100 text-gray-900"} p-6 rounded-[2rem] shadow-sm border cursor-pointer active:scale-[0.98] transition-transform`} onClick={() => setExpandedStatsExercise({ name: ex.name, logs: l, sets: ex.s })}>
                    <div className="flex justify-between items-start mb-2"><div><span className="text-[8px] text-zinc-400 uppercase font-black">{String(d.title || "").split(":")[0]}</span><h4 className="text-lg font-black leading-tight">{String(ex.name || "")}</h4></div><div className="text-amber-500 font-black text-sm">{displayVal}kg</div></div>
                    <MiniProgressChart data={l} color={client.color} isAdmin={isAdminMode} mode={chartMode} exSets={ex.s} />
                    {weightProgress.hasComparison && (
                      <ProgressBar 
                        label={ex.name}
                        current={weightProgress.current}
                        previous={weightProgress.previous}
                        color={palette?.accent || (isAdminMode ? "#f59e0b" : "#3b82f6")}
                      />
                    )}
                    <p className="text-[8px] text-zinc-500 text-center mt-2 font-medium">Toca para ver gráfico completo</p>
                 </div>
               );
            }))}
          </div>
        )}

        {/* --- DIARIO --- */}
        {activeTab === "journal" && (
          <div className="space-y-8 animate-in fade-in duration-500 mt-4">
            <h2 className="text-2xl font-black">Diario</h2>
            <div className="p-6 rounded-[2rem] border shadow-sm space-y-3" style={palette ? { backgroundColor: palette.card, borderColor: `${palette.accent}20`, color: palette.text } : isAdminMode ? { backgroundColor: '#18181b', borderColor: '#27272a', color: 'white' } : { backgroundColor: 'white', borderColor: '#f3f4f6', color: '#111827' }}>
               <textarea placeholder="¿Cómo te has sentido hoy?..." className="w-full border rounded-xl p-4 text-xs font-medium outline-none h-24" style={palette ? { backgroundColor: palette.dark, borderColor: `${palette.accent}30`, color: palette.text } : isAdminMode ? { backgroundColor: '#09090b', borderColor: '#27272a', color: 'white' } : { backgroundColor: '#f9fafb', borderColor: '#f3f4f6', color: '#111827' }} value={noteText} onChange={e => setNoteText(e.target.value)} />
               <button onClick={addNoteRecord} className="w-full font-black py-4 rounded-xl text-[10px] uppercase" style={palette ? { backgroundColor: palette.accent, color: palette.dark } : isAdminMode ? { backgroundColor: '#f59e0b', color: 'black' } : { backgroundColor: '#2563eb', color: 'white' }}>Guardar Nota</button>
            </div>
            <div className="space-y-4">
              {validNotes.map(n => (
                <div key={n.id} className="p-5 rounded-[1.5rem] border shadow-sm flex flex-col gap-3" style={palette ? { backgroundColor: palette.card, borderColor: `${palette.accent}15`, color: palette.text } : isAdminMode ? { backgroundColor: '#18181b', borderColor: '#27272a', color: '#d4d4d8' } : { backgroundColor: 'white', borderColor: '#fafafa', color: '#374151' }}>
                   <div className="flex justify-between items-start w-full"><p className="text-sm leading-relaxed pr-4">{String(n.text || "")}</p><button onClick={() => updateUserInCloud(currentClientId, u => ({...u, notes: (Array.isArray(u.notes) ? u.notes : []).filter(x => x.id !== n.id)}))} className="text-red-400"><Trash2 size={14}/></button></div>
                   <div className="flex justify-between items-center"><span className="text-[9px] font-black" style={{ color: `${palette?.text || '#a1a1aa'}60` }}>{String(n.date || "")}</span></div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* --- MI PROGRESO --- */}
        {activeTab === "progress" && (
          <div className="space-y-8 animate-in fade-in duration-500 mt-4">
            <h2 className="text-2xl font-black">Mi Progreso</h2>
            <ProgressTracker
              stats={Array.isArray(client.userStats) ? client.userStats : []}
              onAddStats={addUserStats}
              onUpdateStats={updateUserStats}
              onDeleteStats={deleteUserStats}
              palette={palette}
              isAdmin={isAdminMode}
            />
            <div className="h-px" style={{ backgroundColor: `${palette?.text || '#fff'}10` }}/>
            <PhotoComparator
              progressPhotos={Array.isArray(client.progressPhotos) ? client.progressPhotos : []}
              onSavePhotos={addProgressPhotos}
              onDeletePhotos={deleteProgressPhotos}
              palette={palette}
            />
          </div>
        )}

      </div>

      <nav aria-label={isAdminMode && isFirebaseAdmin ? 'Navegación del entrenador' : 'Navegación principal'} className="fixed bottom-14 left-1/2 -translate-x-1/2 backdrop-blur-md border px-5 py-4 rounded-[2.5rem] shadow-2xl flex items-center gap-5 z-50" style={palette ? { backgroundColor: `${palette.card}ee`, borderColor: `${palette.accent}20` } : isAdminMode ? { backgroundColor: '#18181bee', borderColor: '#27272a' } : { backgroundColor: '#ffffffee', borderColor: '#f3f4f6' }}>
        {isAdminMode && isFirebaseAdmin ? (
          <>
            <button type="button" aria-current={activeAdminNav === 'panel' ? 'page' : undefined} onClick={() => navigateAdminToClients('all', false)} className={`flex flex-col items-center gap-0.5 transition-all ${activeAdminNav === 'panel' ? 'scale-110 text-amber-400' : 'text-zinc-500'}`}>
              <LayoutDashboard size={21} /><span className="text-[8px] font-bold leading-none">Panel</span>
            </button>
            <button type="button" aria-current={activeAdminNav === 'clients' ? 'page' : undefined} onClick={() => navigateAdminToClients('all')} className={`flex flex-col items-center gap-0.5 transition-all ${activeAdminNav === 'clients' ? 'scale-110 text-amber-400' : 'text-zinc-500'}`}>
              <Users size={21} /><span className="text-[8px] font-bold leading-none">Clientes</span>
            </button>
            <button
              type="button"
              aria-current={activeAdminNav === 'templates' ? 'page' : undefined}
              onClick={() => {
                setActiveAdminNav('templates');
                setTemplateLibraryClientId(editingClientId || '');
                setShowWorkoutTemplateLibrary(true);
                if (activeTab !== 'home') navigateTo('home');
              }}
              className={`flex flex-col items-center gap-0.5 transition-all ${activeAdminNav === 'templates' ? 'scale-110 text-amber-400' : 'text-zinc-500'}`}
            >
              <BookOpen size={21} /><span className="text-[8px] font-bold leading-none">Plantillas</span>
            </button>
            <button type="button" aria-current={activeAdminNav === 'feedback' ? 'page' : undefined} onClick={() => navigateAdminToClients('exercise-feedback')} className={`flex flex-col items-center gap-0.5 transition-all ${activeAdminNav === 'feedback' ? 'scale-110 text-amber-400' : 'text-zinc-500'}`}>
              <MessageSquareHeart size={21} /><span className="text-[8px] font-bold leading-none">Opiniones</span>
            </button>
            <button type="button" aria-current={activeAdminNav === 'pending' ? 'page' : undefined} onClick={() => navigateAdminToClients('attention')} className={`flex flex-col items-center gap-0.5 transition-all ${activeAdminNav === 'pending' ? 'scale-110 text-amber-400' : 'text-zinc-500'}`}>
              <CalendarDays size={21} /><span className="text-[8px] font-bold leading-none">Pendientes</span>
            </button>
          </>
        ) : (
          <>
            <button type="button" onClick={() => navigateTo("home")} className={`transition-all flex flex-col items-center gap-0.5 ${activeTab === 'home' ? 'scale-125' : ''}`} style={activeTab === "home" ? { color: palette?.accent || '#f59e0b' } : { color: `${palette?.text || '#a1a1aa'}60` }}><User size={22} /><span className="text-[8px] font-bold leading-none">Home</span></button>
            <button type="button" onClick={() => { if(selectedDay) navigateTo("day", selectedDay); else if(validDays.length>0) navigateTo("day", validDays[0]); }} disabled={!selectedDay && validDays.length === 0} className={`transition-all flex flex-col items-center gap-0.5 disabled:opacity-40 ${activeTab === 'day' ? 'scale-125' : ''}`} style={activeTab === "day" ? { color: palette?.accent || '#f59e0b' } : { color: `${palette?.text || '#a1a1aa'}60` }}><Dumbbell size={22} /><span className="text-[8px] font-bold leading-none">Rutina</span></button>
            <button type="button" onClick={() => navigateTo("stats")} className={`transition-all flex flex-col items-center gap-0.5 ${activeTab === 'stats' ? 'scale-125' : ''}`} style={activeTab === "stats" ? { color: palette?.accent || '#f59e0b' } : { color: `${palette?.text || '#a1a1aa'}60` }}><TrendingUp size={22} /><span className="text-[8px] font-bold leading-none">Stats</span></button>
            <button type="button" onClick={() => navigateTo("progress")} className={`transition-all flex flex-col items-center gap-0.5 ${activeTab === 'progress' ? 'scale-125' : ''}`} style={activeTab === "progress" ? { color: palette?.accent || '#f59e0b' } : { color: `${palette?.text || '#a1a1aa'}60` }}><Scale size={22} /><span className="text-[8px] font-bold leading-none">Cuerpo</span></button>
            <button type="button" onClick={() => navigateTo("journal")} className={`transition-all flex flex-col items-center gap-0.5 ${activeTab === 'journal' ? 'scale-125' : ''}`} style={activeTab === "journal" ? { color: palette?.accent || '#f59e0b' } : { color: `${palette?.text || '#a1a1aa'}60` }}><Heart size={22} /><span className="text-[8px] font-bold leading-none">Diario</span></button>
          </>
        )}
      </nav>

      {/* --- MODALES --- */}

      {/* Client Settings Modal */}
      {showClientSettings && !isAdminMode && (
        <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/80 backdrop-blur-sm" onClick={(e) => { if (e.target === e.currentTarget) setShowClientSettings(false); }}>
          <div className="w-full max-w-md rounded-t-[2.5rem] p-6 pb-10 space-y-6 shadow-2xl animate-in slide-in-from-bottom-10 duration-300 max-h-[85vh] overflow-y-auto" style={{ backgroundColor: palette?.card || '#1a1a1a', borderTop: `2px solid ${palette?.accent || '#D4AF37'}40` }}>
            {/* Header */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-xl" style={{ backgroundColor: `${palette?.accent || '#D4AF37'}20` }}>
                  <Settings size={18} style={{ color: palette?.accent || '#D4AF37' }}/>
                </div>
                <div>
                  <h3 className="font-black uppercase text-sm" style={{ color: palette?.accent || '#D4AF37' }}>Ajustes</h3>
                  <p className="text-[9px] opacity-60" style={{ color: palette?.text || '#fff' }}>Personaliza tu experiencia</p>
                </div>
              </div>
              <button onClick={() => setShowClientSettings(false)} className="p-2 rounded-full hover:opacity-70 transition-opacity" style={{ backgroundColor: `${palette?.text || '#fff'}10` }}><X size={18} style={{ color: `${palette?.text || '#fff'}80` }}/></button>
            </div>

            {/* Theme Selector */}
            <div className="space-y-4">
              <h4 className="text-[10px] font-black uppercase tracking-wider" style={{ color: `${palette?.text || '#fff'}60` }}>🎨 Tema de Color</h4>
              <div className="grid grid-cols-3 gap-3">
                {COLOR_PALETTES.map((p) => {
                  const isSelected = p.id === preferredPaletteId;
                  return (
                    <button
                      key={p.id}
                      onClick={() => {
                        setPreferredPaletteId(p.id);
                        saveUserColorPreference(loggedInUser, p.id);
                        showSuccess('Tema aplicado ✨');
                      }}
                      className="relative rounded-2xl p-3 transition-all active:scale-95"
                      style={{
                        backgroundColor: p.dark,
                        border: isSelected ? `2px solid ${p.accent}` : `1px solid ${p.accent}30`,
                        boxShadow: isSelected ? `0 0 20px ${p.accent}30` : 'none',
                      }}
                    >
                      {/* Color circles preview */}
                      <div className="flex justify-center gap-1.5 mb-2">
                        <div className="w-5 h-5 rounded-full" style={{ backgroundColor: p.dark, border: `1px solid ${p.text}30` }}/>
                        <div className="w-5 h-5 rounded-full" style={{ backgroundColor: p.card }}/>
                        <div className="w-5 h-5 rounded-full" style={{ backgroundColor: p.accent }}/>
                      </div>
                      <p className="text-[8px] font-bold text-center truncate" style={{ color: p.accent }}>{p.name}</p>
                      {isSelected && (
                        <div className="absolute -top-1 -right-1 w-5 h-5 rounded-full flex items-center justify-center" style={{ backgroundColor: p.accent }}>
                          <CheckCircle2 size={12} style={{ color: p.dark }} strokeWidth={3}/>
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Divider */}
            <div className="h-px" style={{ backgroundColor: `${palette?.text || '#fff'}10` }}/>

            {/* Password Change */}
            <button onClick={() => { setShowClientSettings(false); setShowPasswordModal(true); }} className="w-full flex items-center gap-4 p-4 rounded-2xl transition-all active:scale-95" style={{ backgroundColor: `${palette?.accent || '#D4AF37'}10`, border: `1px solid ${palette?.accent || '#D4AF37'}20` }}>
              <div className="p-2 rounded-xl" style={{ backgroundColor: `${palette?.accent || '#D4AF37'}20` }}>
                <Key size={16} style={{ color: palette?.accent || '#D4AF37' }}/>
              </div>
              <div className="text-left">
                <p className="text-xs font-bold" style={{ color: palette?.text || '#fff' }}>Cambiar contraseña</p>
                <p className="text-[9px]" style={{ color: `${palette?.text || '#fff'}50` }}>Actualizar tu contraseña de acceso</p>
              </div>
              <ChevronRight size={16} className="ml-auto" style={{ color: `${palette?.text || '#fff'}40` }}/>
            </button>
          </div>
        </div>
      )}
      {showPasswordModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-6 bg-black/90 backdrop-blur-sm">
           <div className="bg-zinc-900 border border-zinc-800 w-full max-w-sm rounded-[2rem] p-6 space-y-4 shadow-2xl">
              <div className="flex justify-between items-center"><h3 className="text-amber-500 font-black uppercase text-sm">Contraseña</h3><button onClick={()=>setShowPasswordModal(false)}><X size={20} className="text-zinc-500"/></button></div>
              <input type="password" placeholder="Contraseña actual" className="w-full bg-zinc-800 border border-zinc-700 outline-none text-white p-4 rounded-xl text-xs" value={pwdCurrent} onChange={e=>setPwdCurrent(e.target.value)} />
              <input type="password" placeholder="Nueva contraseña" className="w-full bg-zinc-800 border border-zinc-700 outline-none text-white p-4 rounded-xl text-xs" value={pwdNew} onChange={e=>setPwdNew(e.target.value)} />
              <input type="password" placeholder="Repite nueva contraseña" className="w-full bg-zinc-800 border border-zinc-700 outline-none text-white p-4 rounded-xl text-xs" value={pwdConfirm} onChange={e=>setPwdConfirm(e.target.value)} />
              {pwdError && <p className="text-red-500 text-[10px] text-center">{String(pwdError)}</p>}
              {pwdSuccess && <p className="text-green-500 text-[10px] font-bold text-center">{String(pwdSuccess)}</p>}
              <button onClick={handleChangePassword} className="w-full bg-amber-500 text-black font-black py-4 rounded-xl text-[10px] uppercase">ACTUALIZAR</button>
           </div>
        </div>
      )}

      {showDeleteConfirmModal && clientToDelete && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-6 bg-black/90 backdrop-blur-sm">
           <div className="bg-zinc-900 border border-red-800/50 w-full max-w-sm rounded-[2rem] p-6 space-y-4 shadow-2xl">
              <div className="flex justify-between items-center"><h3 className="text-red-500 font-black uppercase text-sm flex items-center gap-2"><Trash2 size={18}/> Eliminar Cliente</h3><button onClick={()=>{setShowDeleteConfirmModal(false); setClientToDelete(null);}}><X size={20} className="text-zinc-500"/></button></div>
              <p className="text-zinc-300 text-sm">¿Eliminar permanentemente a <strong className="text-red-400">{String(clientToDelete)}</strong>? Esta acción no se puede deshacer.</p>
              <div className="flex gap-2">
                <button onClick={() => deleteClientFromAdmin(clientToDelete)} disabled={isSyncing} className="flex-1 bg-red-600 hover:bg-red-700 text-white font-black py-3 rounded-xl text-[10px] uppercase active:scale-95 disabled:cursor-wait disabled:opacity-60">{isSyncing ? 'ELIMINANDO...' : 'SÍ, ELIMINAR'}</button>
                <button onClick={()=>{setShowDeleteConfirmModal(false); setClientToDelete(null);}} disabled={isSyncing} className="flex-1 bg-zinc-800 hover:bg-zinc-700 text-white font-black py-3 rounded-xl text-[10px] uppercase disabled:opacity-50">CANCELAR</button>
              </div>
           </div>
        </div>
      )}

      {/* Modal: Sync Preview - Ver datos del servidor antes de restaurar */}
      {showSyncPreview && syncPreviewData && (
        <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-black/90 backdrop-blur-sm">
          <div className="bg-zinc-900 border border-zinc-800 w-full max-w-md rounded-t-[2rem] sm:rounded-[2rem] p-6 space-y-4 shadow-2xl max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-emerald-500 font-black uppercase text-sm flex items-center gap-2"><Database size={18}/> Datos en Servidor</h3>
              <button onClick={() => { setShowSyncPreview(false); setSyncPreviewData(null); }}><X size={20} className="text-zinc-500"/></button>
            </div>
            <p className="text-zinc-400 text-[10px]">Comparación de datos locales vs servidor. Restaurar reemplazará TODOS los datos locales.</p>
            <div className="space-y-3">
              {Object.entries(syncPreviewData.comparison).map(([id, c]) => (
                <div key={id} className={`p-4 rounded-xl border ${c.isDifferent ? 'border-amber-500/30 bg-amber-500/5' : 'border-zinc-800 bg-zinc-800/30'}`}>
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-white font-black text-sm">{c.name}</p>
                    {c.isDifferent ? (
                      <span className="text-[8px] font-black uppercase px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-400">Diferente</span>
                    ) : (
                      <span className="text-[8px] font-black uppercase px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400">Igual</span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[9px]">
                    <div className="bg-zinc-800/50 rounded-lg p-2">
                      <p className="text-zinc-500 font-bold uppercase mb-1">Local</p>
                      <p className="text-white font-bold">{c.localDays} días · {c.localExercises} ejercicios</p>
                      <p className="text-zinc-500">{c.localLogs} registros</p>
                      {c.localDayTitles.length > 0 && (
                        <div className="mt-1 space-y-0.5">
                          {c.localDayTitles.map((t, i) => <p key={i} className="text-zinc-400 truncate text-[8px]">• {t}</p>)}
                        </div>
                      )}
                    </div>
                    <div className={`rounded-lg p-2 ${c.hasMoreDataInCloud ? 'bg-emerald-500/10' : 'bg-zinc-800/50'}`}>
                      <p className="text-zinc-500 font-bold uppercase mb-1">☁️ Servidor</p>
                      <p className={`font-bold ${c.hasMoreDataInCloud ? 'text-emerald-400' : 'text-white'}`}>{c.cloudDays} días · {c.cloudExercises} ejercicios</p>
                      <p className="text-zinc-500">{c.cloudLogs} registros</p>
                      {c.cloudDayTitles.length > 0 && (
                        <div className="mt-1 space-y-0.5">
                          {c.cloudDayTitles.map((t, i) => <p key={i} className="text-zinc-400 truncate text-[8px]">• {t}</p>)}
                        </div>
                      )}
                    </div>
                  </div>
                  {c.hasMoreDataInCloud && (
                    <p className="text-emerald-400 text-[8px] font-bold mt-2">✓ El servidor tiene más datos — restaurar podría recuperar información</p>
                  )}
                  {!c.hasMoreDataInCloud && c.isDifferent && c.localDays > c.cloudDays && (
                    <p className="text-amber-400 text-[8px] font-bold mt-2">⚠️ Local tiene más días — restaurar perdería datos locales</p>
                  )}
                </div>
              ))}
            </div>
            <div className="flex gap-2 pt-2">
              <button onClick={forceReloadFromServer} disabled={isForceReloading} className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-black py-3 rounded-xl text-[10px] uppercase active:scale-95 flex items-center justify-center gap-2 disabled:opacity-50">
                {isForceReloading ? <><Loader2 className="animate-spin" size={14}/> Restaurando...</> : <><RefreshCw size={14}/> Restaurar del Servidor</>}
              </button>
              <button onClick={() => { setShowSyncPreview(false); setSyncPreviewData(null); }} className="bg-zinc-800 hover:bg-zinc-700 text-white font-black py-3 px-4 rounded-xl text-[10px] uppercase">Cancelar</button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Frases Motivadoras (Admin) */}
      {showMotivationalModal && (
        <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-black/90 backdrop-blur-sm">
          <div className="bg-zinc-900 border border-zinc-800 w-full max-w-sm rounded-t-[2rem] sm:rounded-[2rem] p-6 space-y-4 shadow-2xl max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-amber-500 font-black uppercase text-sm flex items-center gap-2">📝 Frases Motivadoras</h3>
              <button onClick={() => setShowMotivationalModal(false)}><X size={20} className="text-zinc-500"/></button>
            </div>
            <AdminMotivationalManager
              currentPhrase={dailyMotivationalPhrase}
              allPhrases={allMotivationalPhrases}
              onSavePhrase={(data) => { saveMotivationalPhrase(data); }}
              onDeletePhrase={deleteMotivationalPhrase}
              colorPalette={getPaletteById(preferredPaletteId)}
            />
          </div>
        </div>
      )}

      {showWorkoutTemplateLibrary && isFirebaseAdmin && (
        <WorkoutTemplateLibrary
          templates={workoutTemplates}
          clients={adminClientEntries}
          initialClientId={templateLibraryClientId || editingClientId || ''}
          onClose={() => {
            setShowWorkoutTemplateLibrary(false);
            setActiveAdminNav(editingClientId ? 'clients' : 'panel');
          }}
          onSave={saveWorkoutTemplate}
          onDelete={deleteWorkoutTemplate}
          onAssign={assignWorkoutTemplate}
        />
      )}

      {showAddClientModal && !registerMode && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-6 bg-black/90 backdrop-blur-sm">
           <div className="bg-zinc-900 border border-zinc-800 w-full max-w-md rounded-[2rem] p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto">
              <h3 className="text-amber-500 font-black uppercase text-sm text-center">{registerMode ? 'Registrarse' : 'Nuevo Cliente'}</h3>
              {registerMode && registerStep === 'form' && (
                <div className="rounded-[1.5rem] border border-amber-500/20 bg-gradient-to-br from-amber-500/10 to-white/5 p-4 space-y-3">
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5 flex h-10 w-10 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-300">
                      <Sparkles size={18} />
                    </div>
                    <div>
                      <p className="text-white font-black text-sm">Cuenta nueva</p>
                      <p className="text-zinc-400 text-xs leading-relaxed">Crea tu acceso y decide después si quieres completar el cuestionario ahora mismo para que el entrenador te lo tenga ya registrado.</p>
                    </div>
                  </div>
                </div>
              )}
              <input type="text" placeholder="Usuario" className="w-full bg-zinc-800 p-4 rounded-xl text-xs text-white outline-none" value={newClient.username} onChange={e=>setNewClient({...newClient, username:e.target.value})} />
              <input type="password" placeholder="Contraseña" className="w-full bg-zinc-800 p-4 rounded-xl text-xs text-white outline-none" value={newClient.password} onChange={e=>setNewClient({...newClient, password:e.target.value})} />
              <input type="text" placeholder="Nombre completo" className="w-full bg-zinc-800 p-4 rounded-xl text-xs text-white outline-none" value={newClient.name} onChange={e=>setNewClient({...newClient, name:e.target.value})} />
              {!registerMode && (
                <div className="space-y-2 rounded-xl border border-zinc-800 bg-black/40 p-3">
                  <label className="block text-[8px] font-black uppercase text-amber-300">
                    Rutina inicial (opcional)
                    <select value={newClient.sourceTemplate} onChange={event => setNewClient(current => ({ ...current, sourceTemplate: event.target.value }))} className="mt-1 w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-3 text-xs font-medium normal-case text-white outline-none focus:border-amber-500">
                      <option value="">Crear cliente sin rutina</option>
                      <optgroup label="Biblioteca de plantillas">
                        {workoutTemplates.map(template => (
                          <option key={template.id} value={`template:${template.id}`}>
                            {template.name} · {template.level ? ({ beginner: 'principiante', intermediate: 'intermedio', advanced: 'avanzado', all: 'todos' }[template.level] || '') : 'sin nivel'}
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label="Copiar rutina de un cliente">
                        {adminClientEntries.filter(({ profile }) => Array.isArray(profile.workoutData?.days) && profile.workoutData.days.length > 0).map(({ id, profile }) => (
                          <option key={id} value={`client:${id}`}>{profile.name || id} · {profile.workoutData.days.length} días</option>
                        ))}
                      </optgroup>
                    </select>
                  </label>
                  {newClient.sourceTemplate && (() => {
                    const selectedDaysValue = newClient.sourceTemplate.startsWith('template:')
                      ? workoutTemplates.find(template => template.id === newClient.sourceTemplate.slice('template:'.length))?.days || []
                      : db[newClient.sourceTemplate.slice('client:'.length)]?.workoutData?.days || [];
                    const selectedDays = Array.isArray(selectedDaysValue) ? selectedDaysValue : [];
                    const exerciseCount = selectedDays.reduce((total, day) => total + (Array.isArray(day.exercises) ? day.exercises.length : 0), 0);
                    return (
                      <div className="rounded-lg border border-amber-500/15 bg-amber-500/[0.04] p-2.5">
                        <p className="text-[8px] font-bold text-zinc-400">Vista previa: {selectedDays.length} días · {exerciseCount} ejercicios</p>
                        <div className="mt-1 space-y-0.5">
                          {selectedDays.map((day, index) => <p key={`${day.id ?? index}-${index}`} className="truncate text-[8px] text-zinc-500">• {day.title || `Día ${index + 1}`}</p>)}
                        </div>
                        <p className="mt-1 text-[8px] text-zinc-600">El perfil del cliente se recomienda después de completar su cuestionario.</p>
                      </div>
                    );
                  })()}
                </div>
              )}
              {!registerMode && (
                <label className="flex items-center gap-2 text-xs font-bold text-zinc-400 cursor-pointer">
                  <input type="checkbox" checked={newClient.questionnaireRequired} onChange={e=>setNewClient({...newClient, questionnaireRequired: e.target.checked})} className="h-4 w-4 rounded border-zinc-700 bg-zinc-900 accent-amber-500" />
                  Pedir cuestionario al iniciar sesión
                </label>
              )}
              {registerMode && registerStep === 'form' && (
                <div className="rounded-[1.5rem] border border-white/10 bg-white/[0.03] p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-white font-black text-sm">¿Quieres hacer el cuestionario ahora mismo?</p>
                      <p className="text-zinc-400 text-xs leading-relaxed mt-1">Si lo haces ahora, el entrenador verá tus datos desde el primer acceso.</p>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" onClick={() => setRegisterWantQuestionnaireNow(true)} className={`rounded-2xl px-3 py-3 text-[10px] font-black uppercase transition-all ${registerWantQuestionnaireNow ? 'bg-emerald-500 text-black' : 'bg-zinc-800 text-zinc-300 border border-zinc-700'}`}>Sí, ahora</button>
                    <button type="button" onClick={() => setRegisterWantQuestionnaireNow(false)} className={`rounded-2xl px-3 py-3 text-[10px] font-black uppercase transition-all ${!registerWantQuestionnaireNow ? 'bg-zinc-200 text-black' : 'bg-zinc-800 text-zinc-300 border border-zinc-700'}`}>Más tarde</button>
                  </div>
                </div>
              )}
              {registerMode && registerStep === 'questionnaire' && (
                <div className="rounded-[1.5rem] border border-emerald-500/20 bg-emerald-500/10 p-4 space-y-2">
                  <p className="text-emerald-200 font-black text-sm uppercase">Cuestionario inmediato activado</p>
                  <p className="text-zinc-300 text-xs leading-relaxed">Al crear la cuenta, se abrirá el cuestionario automáticamente para que lo completes en ese momento.</p>
                </div>
              )}
              <button
                onClick={() => {
                  if (registerMode && registerStep === 'form') {
                    setRegisterStep('questionnaire');
                    return;
                  }
                  runCreateProfile();
                }}
                disabled={isCreatingProfile}
                className={`w-full bg-amber-500 text-black font-black py-4 rounded-xl text-[10px] uppercase flex items-center justify-center gap-2 ${isCreatingProfile ? 'opacity-60' : ''}`}
              >{isCreatingProfile ? <><Loader2 className="animate-spin" size={14}/> CREANDO...</> : registerMode && registerStep === 'form' ? 'CONTINUAR' : 'CREAR CUENTA'}</button>
              {registerMode && registerStep === 'questionnaire' && (
                <button type="button" onClick={runCreateProfile} disabled={isCreatingProfile} className="w-full bg-emerald-500 text-black font-black py-4 rounded-xl text-[10px] uppercase flex items-center justify-center gap-2">
                  {isCreatingProfile ? <><Loader2 className="animate-spin" size={14}/> CREANDO...</> : 'CREAR Y EMPEZAR'}
                </button>
              )}
              <button onClick={()=>{ setShowAddClientModal(false); setRegisterMode(false); setRegisterStep('form'); setRegisterWantQuestionnaireNow(true); }} className="w-full text-zinc-500 text-[10px] font-bold">CANCELAR</button>
           </div>
        </div>
      )}

      {/* Admin: Client Info & Password Reset Modal */}
      {showClientInfoModal && clientInfoTarget && db[clientInfoTarget] && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-6 bg-black/90 backdrop-blur-sm">
          <div className="bg-zinc-950 border border-amber-500/15 w-full max-w-2xl rounded-[2rem] p-6 space-y-5 shadow-[0_30px_120px_rgba(0,0,0,0.65)] max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center">
              <h3 className="text-amber-500 font-black uppercase text-sm flex items-center gap-2"><User size={18}/> Datos Cliente</h3>
              <button onClick={() => { setShowClientInfoModal(false); setClientInfoTarget(null); }}><X size={20} className="text-zinc-500"/></button>
            </div>

            <div className="space-y-5">
              {(() => {
                const clientData = db[clientInfoTarget];
                const questionnaire = clientData.questionnaire || {};
                const hasQuestionnaire = Object.keys(questionnaire).length > 0;
                const questionnaireSubmitted = hasSubmittedQuestionnaire(clientData);
                const objective = String(questionnaire.mainObjective || '—');
                const injuries = String(questionnaire.injuries || '—');
                const trainingPlan = `${String(questionnaire.trainingDays || '—')} días · ${String(questionnaire.sessionMinutes || '—')} min`;
                const recovery = `${String(questionnaire.sleepHours || '—')} h · ${String(questionnaire.stressLevel || '—')}/10`;
                const checklist = [
                  { label: 'Nombre', value: String(clientData.name || clientInfoTarget) },
                  { label: 'Usuario', value: String(clientData.username || clientInfoTarget) },
                  { label: 'Subtítulo', value: String(clientData.subtitle || '—') },
                  { label: 'Días rutina', value: String((Array.isArray(clientData.workoutData?.days) ? clientData.workoutData.days : []).length) },
                  { label: 'Registros', value: String(Object.values(clientData.logs || {}).flat().length) },
                ];

                return (
                  <>
                    {clientData.passwordRecoveryRequest?.status === 'pending' && (
                      <div className="rounded-2xl border border-cyan-500/25 bg-cyan-500/10 p-4">
                        <p className="flex items-center gap-2 text-[10px] font-black uppercase text-cyan-300"><Key size={14}/> Solicitud de recuperación</p>
                        <p className="mt-1 text-[10px] leading-relaxed text-zinc-300">Recibida {clientData.passwordRecoveryRequest.requestedAt ? new Date(clientData.passwordRecoveryRequest.requestedAt).toLocaleString('es-ES') : ''}. Verifica la identidad por un canal conocido antes de restablecer y entregar la nueva contraseña.</p>
                      </div>
                    )}
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      {checklist.map(item => (
                        <div key={item.label} className="rounded-2xl border border-white/8 bg-white/[0.03] p-4">
                          <p className="text-[9px] font-black uppercase tracking-[0.22em] text-zinc-500">{item.label}</p>
                          <p className="mt-2 text-sm font-bold text-white break-words">{item.value}</p>
                        </div>
                      ))}
                      <div className={`rounded-2xl border p-4 ${questionnaireSubmitted ? 'border-emerald-500/20 bg-emerald-500/10' : 'border-red-500/20 bg-red-500/10'}`}>
                        <p className="text-[9px] font-black uppercase tracking-[0.22em] text-zinc-500">Cuestionario</p>
                        <p className={`mt-2 text-sm font-bold ${questionnaireSubmitted ? 'text-emerald-300' : 'text-red-300'}`}>{questionnaireSubmitted ? 'Cuestionario realizado' : 'Pendiente'}</p>
                        {questionnaireSubmitted && (
                          <p className="mt-1 text-[10px] text-zinc-400">Última respuesta: {new Date(clientData.questionnaireSubmittedAt || questionnaire.submittedAt).toLocaleDateString('es-ES')}</p>
                        )}
                      </div>
                    </div>

                    <div className="border-t border-zinc-800 pt-4 space-y-3">
                      <div className="flex items-center justify-between gap-3 flex-wrap">
                        <h4 className="text-amber-500 text-[10px] font-black uppercase flex items-center gap-2"><Sparkles size={12}/> Cuestionario</h4>
                        <button
                          onClick={() => updateUserInCloud(clientInfoTarget, u => ({ ...u, questionnaireRequired: !(u.questionnaireRequired === true) }))}
                          aria-pressed={clientData.questionnaireRequired === true}
                          className={`rounded-xl border px-3 py-2 text-[10px] font-black uppercase ${clientData.questionnaireRequired === true ? 'border-amber-500/20 bg-amber-500/15 text-amber-300' : 'border-red-500/20 bg-red-500/15 text-red-300'}`}
                        >
                          {clientData.questionnaireRequired === true
                            ? 'Dejar de solicitar'
                            : questionnaireSubmitted
                              ? 'Solicitar de nuevo'
                              : 'Pedir cuestionario'}
                        </button>
                      </div>

                      {hasQuestionnaire ? (
                        <div className="space-y-4">
                          <div className="grid gap-3 sm:grid-cols-2">
                            <div className="rounded-2xl border border-amber-500/15 bg-amber-500/8 p-4">
                              <p className="text-[9px] font-black uppercase tracking-[0.22em] text-amber-300">Objetivo principal</p>
                              <p className="mt-2 text-lg font-black text-white">{objective}</p>
                              <p className="mt-1 text-[10px] text-zinc-400">{String(questionnaire.deadline || 'Sin fecha objetivo definida')}</p>
                            </div>
                            <div className="rounded-2xl border border-red-500/15 bg-red-500/8 p-4">
                              <p className="text-[9px] font-black uppercase tracking-[0.22em] text-red-300">Lesiones / alertas</p>
                              <p className="mt-2 text-sm font-bold text-white leading-relaxed line-clamp-4">{injuries}</p>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[9px]">
                            <div className="rounded-xl bg-zinc-900 p-3 border border-zinc-800">
                              <p className="text-zinc-500 uppercase font-black">Entrenamiento</p>
                              <p className="text-zinc-200 mt-1">{trainingPlan}</p>
                              <p className="text-zinc-400 mt-1 line-clamp-2">{String(questionnaire.trainingPlace || '—')} · {String(questionnaire.equipment || '—')}</p>
                            </div>
                            <div className="rounded-xl bg-zinc-900 p-3 border border-zinc-800">
                              <p className="text-zinc-500 uppercase font-black">Recuperación</p>
                              <p className="text-zinc-200 mt-1">{recovery}</p>
                              <p className="text-zinc-400 mt-1 line-clamp-2">{String(questionnaire.sleepQuality || '—')} · {String(questionnaire.extraActivity || '—')}</p>
                            </div>
                            <div className="rounded-xl bg-zinc-900 p-3 border border-zinc-800 sm:col-span-2">
                              <p className="text-zinc-500 uppercase font-black">Resumen rápido</p>
                              <p className="text-zinc-200 mt-1 leading-relaxed line-clamp-4">{String(questionnaire.additionalNotes || questionnaire.favoriteExercises || questionnaire.priorityMuscles || 'Sin notas adicionales')}</p>
                            </div>
                          </div>

                          <QuestionnaireAnswers questionnaire={questionnaire} />
                        </div>
                      ) : (
                        <div className="rounded-2xl border border-dashed border-zinc-700 bg-zinc-900/50 p-4 text-sm text-zinc-400">
                          Todavía no hay cuestionario guardado para este cliente.
                        </div>
                      )}
                    </div>

                    <div className="border-t border-zinc-800 pt-4 space-y-3">
                      <h4 className="text-amber-500 text-[10px] font-black uppercase flex items-center gap-2"><Key size={12}/> Resetear Contraseña</h4>
                      <p className="text-[9px] leading-relaxed text-zinc-500">Usa una contraseña temporal fuerte y entrégala al cliente por un canal verificado, no por una notificación pública.</p>
                      <p className="text-[9px] leading-relaxed text-zinc-500">Usa una contraseña temporal fuerte y entrégala al cliente por un canal verificado, nunca en un aviso público.</p>
                      <input type="password" placeholder="Nueva contraseña" className="w-full bg-zinc-800 border border-zinc-700 outline-none text-white p-3 rounded-xl text-xs" value={adminResetPwd} onChange={e => setAdminResetPwd(e.target.value)} />
                      <input type="password" placeholder="Confirmar contraseña" className="w-full bg-zinc-800 border border-zinc-700 outline-none text-white p-3 rounded-xl text-xs" value={adminResetPwdConfirm} onChange={e => setAdminResetPwdConfirm(e.target.value)} />
                      {adminResetError && <p className="text-red-500 text-[10px] text-center">{String(adminResetError)}</p>}
                      {adminResetSuccess && <p className="text-green-500 text-[10px] font-bold text-center">{String(adminResetSuccess)}</p>}
                      <button onClick={adminResetClientPassword} className="w-full bg-amber-500 text-black font-black py-3 rounded-xl text-[10px] uppercase active:scale-95">CAMBIAR CONTRASEÑA</button>
                    </div>
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* Exercise Image Manager Modal (Admin) */}
      <ExerciseImageManager
        isOpen={imageManagerOpen}
        onClose={() => { setImageManagerOpen(false); setNewExImageMode(false); }}
        exerciseName={imageManagerTarget.exName}
        onSelectImage={async (imgData) => {
          if (newExImageMode) {
            const exerciseName = newEx.name.trim();
            if (!exerciseName) {
              showError('Escribe primero el nombre del ejercicio para asociar la imagen.');
              throw new Error('Exercise name is required');
            }
            const imageUrl = await updateImageHook(null, exerciseName, imgData);
            setNewEx(prev => ({...prev, img: imageUrl}));
            setNewExImageMode(false);
          } else {
            await updateImageHook(imageManagerTarget.dayId, imageManagerTarget.exName, imgData);
          }
        }}
      />

      {/* Confetti celebration effect */}
      <ConfettiEffect active={showConfetti} onDone={() => setShowConfetti(false)} />

      {/* Expanded stats chart modal */}
      {expandedStatsExercise && (
        <ExpandedChart
          logs={expandedStatsExercise.logs}
          exName={expandedStatsExercise.name}
          exSets={expandedStatsExercise.sets}
          mode={chartMode}
          color={client.color}
          isAdmin={isAdminMode}
          onClose={() => setExpandedStatsExercise(null)}
        />
      )}

      {/* Onboarding welcome modal for new clients */}
      {showOnboarding && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-6 bg-black/90 backdrop-blur-md animate-in fade-in duration-500">
          <div className="bg-zinc-900 border border-zinc-800 w-full max-w-sm rounded-[2rem] p-8 space-y-5 shadow-2xl text-center animate-in slide-in-from-bottom-10 duration-500">
            <div className="text-5xl mb-2">🏋️</div>
            <h2 className="text-white font-black text-xl">¡Bienvenido a Athlos!</h2>
            <p className="text-zinc-400 text-sm leading-relaxed">Tu entrenador ha preparado tu rutina personalizada. Aquí podrás:</p>
            <div className="space-y-3 text-left">
              <div className="flex items-center gap-3 bg-zinc-800/50 p-3 rounded-xl">
                <span className="text-lg">📋</span>
                <p className="text-xs text-zinc-300"><b className="text-white">Ver tus días</b> — Toca un día para ver los ejercicios</p>
              </div>
              <div className="flex items-center gap-3 bg-zinc-800/50 p-3 rounded-xl">
                <span className="text-lg">💪</span>
                <p className="text-xs text-zinc-300"><b className="text-white">Registrar series</b> — Apunta peso y reps de cada serie</p>
              </div>
              <div className="flex items-center gap-3 bg-zinc-800/50 p-3 rounded-xl">
                <span className="text-lg">📈</span>
                <p className="text-xs text-zinc-300"><b className="text-white">Ver tu progreso</b> — En la pestaña Evolución verás tus gráficos</p>
              </div>
              <div className="flex items-center gap-3 bg-zinc-800/50 p-3 rounded-xl">
                <span className="text-lg">⏱️</span>
                <p className="text-xs text-zinc-300"><b className="text-white">Cronómetro</b> — Inicia el crono al empezar a entrenar</p>
              </div>
            </div>
            <button onClick={() => { setShowOnboarding(false); localStorage.setItem(`athlos_onboarding_${loggedInUser}`, 'true'); }} className="w-full bg-amber-500 text-black font-black py-4 rounded-xl text-sm uppercase active:scale-95 transition-transform shadow-lg shadow-amber-500/20">¡Vamos! 💪</button>
          </div>
        </div>
      )}

      {/* NEW: Toast notification container */}
      <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[9999] flex flex-col items-center gap-2 pointer-events-none">
        {toasts.map((toast, idx) => (
          <div key={toast.id || idx} className="pointer-events-auto">
            <Toast
              message={toast.message}
              type={toast.type}
              duration={toast.duration}
              onClose={toast.onClose}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
