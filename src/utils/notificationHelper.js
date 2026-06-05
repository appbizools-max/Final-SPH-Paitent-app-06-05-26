import { Platform } from 'react-native';

// ─── FALLBACK ENUMS ────────────────────────────────────────────────────────────
export const AndroidImportance = {
  UNKNOWN: 0,
  UNSPECIFIED: 1,
  NONE: 2,
  MIN: 3,
  LOW: 4,
  DEFAULT: 5,
  HIGH: 6,
  MAX: 7,
};

export const AndroidNotificationPriority = {
  MIN: 'min',
  LOW: 'low',
  DEFAULT: 'default',
  HIGH: 'high',
  MAX: 'max',
};

// ─── SAFE NOTIFICATIONS LOADER ─────────────────────────────────────────────────
let Notifications;
try {
  Notifications = require('expo-notifications');
} catch (error) {
  Notifications = {
    isFallback: true,
    setNotificationHandler: () => {},
    getPermissionsAsync: async () => ({ status: 'undetermined' }),
    requestPermissionsAsync: async () => ({ status: 'undetermined' }),
    setNotificationChannelAsync: async () => {},
    scheduleNotificationAsync: async () => {},
  };
}

try {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
    }),
  });
} catch (error) {
  console.error('[notificationHelper] Failed to set notification handler:', error);
}

// ─── ANDROID CHANNELS ──────────────────────────────────────────────────────────
async function setupNotificationChannels() {
  if (Platform.OS !== 'android') return;
  try {
    await Notifications.setNotificationChannelAsync('booking', {
      name: 'Appointment Bookings',
      importance: AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#0ea5e9',
    });
    await Notifications.setNotificationChannelAsync('payment', {
      name: 'Payments',
      importance: AndroidImportance.MAX,
      vibrationPattern: [0, 300, 150, 300],
      lightColor: '#10b981',
    });
    await Notifications.setNotificationChannelAsync('reminder', {
      name: 'Appointment Reminders',
      importance: AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#f59e0b',
    });
  } catch (e) {
    console.warn('[notificationHelper] Channel setup error:', e);
  }
}

// ─── PERMISSIONS ───────────────────────────────────────────────────────────────
export async function registerForPushNotificationsAsync() {
  if (Platform.OS === 'web') return null;
  try {
    await setupNotificationChannels();
    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;
    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }
    if (finalStatus !== 'granted') {
      console.log('[notificationHelper] Permission not granted');
      return null;
    }
  } catch (error) {
    console.warn('[notificationHelper] Permission error:', error);
  }
}

// ─── INTERNAL FIRE HELPER ──────────────────────────────────────────────────────
async function fire(title, body, channelId = 'booking', data = {}) {
  try {
    await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        sound: true,
        priority: AndroidNotificationPriority.MAX,
        data,
        ...(Platform.OS === 'android' ? { channelId } : {}),
      },
      trigger: null, // immediate
    });
  } catch (e) {
    console.warn('[notificationHelper] fire error:', e);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// PATIENT APP NOTIFICATIONS
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 1. BOOKING CONFIRMED — fired when patient books appointment via app
 */
export async function scheduleBookingSuccessNotification(doctorName, dateString, timeSlot) {
  await fire(
    '🎉 Appointment Booked!',
    `Your consultation with Dr. ${doctorName} is confirmed for ${dateString} at ${timeSlot}.`,
    'booking',
    { type: 'booking_confirmed' }
  );
}

/**
 * 2. APPOINTMENT REMINDER — scheduled 2 hours before appointment
 */
export async function scheduleAppointmentReminder(doctorName, dateString, timeSlot) {
  try {
    const timeRegex = /(\d+):(\d+)\s*(AM|PM)/i;
    const match = timeSlot.match(timeRegex);
    if (!match) return;

    let [_, hoursStr, minutesStr, ampm] = match;
    let hours = parseInt(hoursStr);
    const minutes = parseInt(minutesStr);

    if (ampm.toUpperCase() === 'PM' && hours < 12) hours += 12;
    else if (ampm.toUpperCase() === 'AM' && hours === 12) hours = 0;

    const appointmentDate = new Date(dateString);
    appointmentDate.setHours(hours, minutes, 0, 0);
    const reminderTime = new Date(appointmentDate.getTime() - 2 * 60 * 60 * 1000);
    const now = new Date();

    const secondsLeft = reminderTime > now
      ? Math.max(1, Math.floor((reminderTime.getTime() - Date.now()) / 1000))
      : Math.max(5, Math.floor((new Date(now.getTime() + 5 * 60 * 1000).getTime() - Date.now()) / 1000));

    await Notifications.scheduleNotificationAsync({
      content: {
        title: '⏰ Appointment Reminder',
        body: `You have a consultation with Dr. ${doctorName} ${reminderTime > now ? 'in 2 hours' : 'soon'} at ${timeSlot}.`,
        sound: true,
        priority: AndroidNotificationPriority.HIGH,
        ...(Platform.OS === 'android' ? { channelId: 'reminder' } : {}),
      },
      trigger: {
        type: 'timeInterval',
        seconds: secondsLeft,
        ...(Platform.OS === 'android' ? { channelId: 'reminder' } : {}),
      },
    });
  } catch (error) {
    console.error('[notificationHelper] Reminder error:', error);
  }
}

/**
 * 3. PAYMENT REQUESTED — fired when receptionist sends fee request to patient
 */
export async function schedulePaymentRequestNotification(doctorName, amount) {
  await fire(
    '💳 Payment Required',
    `₹${amount} consultation fee requested for Dr. ${doctorName}. Open the app to pay now.`,
    'payment',
    { type: 'payment_request' }
  );
}

/**
 * 4. SPLIT PAYMENT REQUESTED — when a split payment is sent to the patient
 */
export async function scheduleSplitPaymentRequestNotification(doctorName, upiAmount, counterAmount, counterMethod) {
  const method = (counterMethod || 'cash').toUpperCase();
  await fire(
    '💳 Split Payment Required',
    `Pay ₹${upiAmount} via UPI for Dr. ${doctorName}. ₹${counterAmount} already paid at counter via ${method}.`,
    'payment',
    { type: 'split_payment_request' }
  );
}

/**
 * 5. PAYMENT SUCCESS — fired after patient pays via Razorpay in the app
 */
export async function schedulePaymentSuccessNotification(doctorName, amount) {
  await fire(
    '✅ Payment Successful!',
    `₹${amount} paid for Dr. ${doctorName}. Reward points added to your wallet! 🎁`,
    'payment',
    { type: 'payment_success' }
  );
}

/**
 * 6. SPLIT PAYMENT SUCCESS — after patient completes the online part of split payment
 */
export async function scheduleSplitPaymentSuccessNotification(doctorName, totalAmount, counterAmount, counterMethod, upiAmount) {
  const method = (counterMethod || 'cash').toUpperCase();
  await fire(
    '✅ Split Payment Complete!',
    `Full payment done for Dr. ${doctorName}: ₹${upiAmount} online + ₹${counterAmount} via ${method} at counter.`,
    'payment',
    { type: 'split_payment_success' }
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// STAFF APP NOTIFICATIONS
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 7. WALK-IN BOOKING CONFIRMED — for receptionist after booking a walk-in
 */
export async function scheduleWalkInBookingNotification(patientName, doctorName, dateStr, timeSlot) {
  await fire(
    '📋 Walk-in Booked',
    `${patientName} booked with Dr. ${doctorName} on ${dateStr} at ${timeSlot}.`,
    'booking',
    { type: 'walkin_booking' }
  );
}

/**
 * 8. WALK-IN PAYMENT COLLECTED — for receptionist after confirming walk-in payment
 */
export async function scheduleWalkInPaymentNotification(patientName, amount, method) {
  await fire(
    '💰 Payment Collected',
    `₹${amount} received from ${patientName} via ${(method || 'cash').toUpperCase()}.`,
    'payment',
    { type: 'walkin_payment' }
  );
}
